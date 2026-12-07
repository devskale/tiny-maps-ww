// A question answered: its words, each expanded to the words of the dictionary it may mean (the word itself, words it
// begins when it is the last one typed, words one or two typos away, words that sound the same), the entries those
// words name gathered from the posting lists, each entry then checked against every word of the question and scored.
//
// Speed, after flea's file search (github.com/thisisgm/flea, src/backend/search*.rs): a word's letters as one 64-bit
// mask, so a dictionary word missing more letters than the typos allowed is passed over without an edit distance; the
// question's words marked in one array by the dictionary's numbering, stamped per question (nothing is cleared between
// questions), and every entry checked by its word numbers alone, never by its text; entries numbered by rank, so a
// word too common to gather in full ("Straße", a prefix of two letters) gives its first, most important entries, and
// the entries around the map's middle cell by cell. Every structure is built once when the index loads.
use crate::index::{Ent, Index, Kind, NONE};
use crate::text::{koeln, mask, osa, words};
use std::collections::HashMap;
use std::sync::Mutex;

pub struct Loaded {
    pub ix: Index,
    masks: Vec<u64>,
    lens: Vec<u8>,
    /// the dictionary's range per first letter (a-z, then 0-9)
    first: Vec<(u32, u32)>,
    phon: HashMap<String, Vec<u32>>,
    grid: HashMap<(i32, i32), Vec<u32>>,
    /// words that are the name of a town or city beyond the border and of no place in Austria ("munchen", "passau")
    abroad_words: std::collections::HashSet<u32>,
    pub loaded_at: std::time::SystemTime,
    pub source: String,
}

const CELL: f64 = 0.01; // degrees: about 1.1 km north-south, 0.75 km east-west
const MAX_WORDS: usize = 8;
const CAP: usize = 10_000; // a word's entries gathered in full up to this many

fn cell(lon: f64, lat: f64) -> (i32, i32) { ((lon / CELL).floor() as i32, (lat / CELL).floor() as i32) }

impl Loaded {
    pub fn new(ix: Index, source: String) -> Loaded {
        let masks: Vec<u64> = ix.dict.iter().map(|w| mask(w)).collect();
        let lens: Vec<u8> = ix.dict.iter().map(|w| w.len().min(255) as u8).collect();
        let mut first = vec![(0u32, 0u32); 36];
        for (k, f) in first.iter_mut().enumerate() {
            let c = if k < 26 { (b'a' + k as u8) as char } else { (b'0' + (k - 26) as u8) as char };
            let lo = ix.dict.partition_point(|w| w.as_bytes()[0] < c as u8);
            let hi = ix.dict.partition_point(|w| w.as_bytes()[0] <= c as u8);
            *f = (lo as u32, hi as u32);
        }
        let mut phon: HashMap<String, Vec<u32>> = HashMap::new();
        for (i, w) in ix.dict.iter().enumerate() {
            if w.len() >= 4 && w.bytes().all(|b| b.is_ascii_lowercase()) {
                let c = koeln(w);
                if c.len() >= 3 { phon.entry(c).or_default().push(i as u32); }
            }
        }
        let mut grid: HashMap<(i32, i32), Vec<u32>> = HashMap::new();
        for (i, e) in ix.ents.iter().enumerate() { grid.entry(cell(e.lon as f64 / 1e6, e.lat as f64 / 1e6)).or_default().push(i as u32); }
        // a place's name as one word: its only word, or its words joined
        let name_word = |e: &Ent| -> Option<u32> {
            if e.joined { Some(ix.toks[(e.tok + e.n_n as u32) as usize]) } else if e.nw == 1 { Some(ix.toks[e.tok as usize]) } else { None }
        };
        let mut abroad_words = std::collections::HashSet::new();
        let mut home = std::collections::HashSet::new();
        for e in &ix.ents {
            if e.kind != Kind::Place { continue; }
            let Some(w) = name_word(e) else { continue };
            if e.cc == NONE { home.insert(w); } else if matches!(ix.str(e.value), Some("city" | "town")) { abroad_words.insert(w); }
        }
        abroad_words.retain(|w| !home.contains(w));
        Loaded { ix, masks, lens, first, phon, grid, abroad_words, loaded_at: std::time::SystemTime::now(), source }
    }
    fn bucket(&self, b: u8) -> (usize, usize) {
        let k = match b { b'a'..=b'z' => (b - b'a') as usize, b'0'..=b'9' => 26 + (b - b'0') as usize, _ => return (0, 0) };
        (self.first[k].0 as usize, self.first[k].1 as usize)
    }
    fn postings(&self, w: u32) -> &[u32] { &self.ix.post[self.ix.post_off[w as usize] as usize..self.ix.post_off[w as usize + 1] as usize] }
    fn ent_toks(&self, e: &Ent) -> &[u32] { &self.ix.toks[e.tok as usize..e.tok as usize + (e.n_n + e.n_x + e.n_k + e.n_c) as usize] }
}

pub struct Params { pub q: String, pub lon: Option<f64>, pub lat: Option<f64>, pub limit: usize, pub en: bool, pub bbox: Option<[f64; 4]> }

#[derive(Clone, Copy, Debug)]
pub struct Hit { pub ent: u32, pub num: u32, pub score: f32 }

// kept between questions (a few of them, one per search running at once): marks by dictionary word and by entry, valid
// only with this question's stamp
#[derive(Default)]
struct Scratch { stamp: Vec<u32>, slot: Vec<u32>, seen: Vec<u32>, epoch: u32, scores: Vec<[f32; MAX_WORDS]> }
static POOL: Mutex<Vec<Scratch>> = Mutex::new(Vec::new());

/// the dictionary words a typed word may mean, with how well (1 the same word ... 0.5 a typo in a beginning)
fn expand(l: &Loaded, w: &str, prefix: bool, out: &mut Vec<(u32, f32)>) {
    let d = &l.ix.dict;
    let wb = w.as_bytes();
    if let Ok(i) = d.binary_search_by(|x| x.as_str().cmp(w)) { out.push((i as u32, 1.0)); }
    if prefix {
        let lo = d.partition_point(|x| x.as_str() < w);
        let n = d[lo..].partition_point(|x| x.starts_with(w));
        for i in lo..lo + n {
            if d[i].len() > w.len() { out.push((i as u32, 0.55 + 0.4 * w.len() as f32 / d[i].len() as f32)); }
        }
    }
    // (a common word typed in full, "Straße", "Gasse", "Wien": its typos would add only other common words, and the
    // scan over its letter costs the most of all; a rarer word, even one that exists, "Stefansplatz", still gets them)
    let common = out.first().is_some_and(|x| x.1 >= 1.0 && l.postings(x.0).len() > 2000);
    if wb.len() >= 4 && wb[0].is_ascii_lowercase() && !common {
        let maxd = if wb.len() <= 7 { 1 } else { 2 };
        let qm = mask(w);
        let (lo, hi) = l.bucket(wb[0]);
        for i in lo..hi {
            let len = l.lens[i] as usize;
            let missing = (qm & !l.masks[i]).count_ones() as usize;
            if len.abs_diff(wb.len()) <= maxd && missing <= maxd {
                if let Some(dist) = osa(wb, d[i].as_bytes(), maxd) { if dist > 0 { out.push((i as u32, 0.85 - 0.15 * dist as f32)); } }
            }
            // a typo in what is still being typed: the word's beginning one typo away
            if prefix && wb.len() >= 5 && len > wb.len() && missing <= 1 && d[i].as_bytes()[1] == wb[1] {
                let x = &d[i].as_bytes()[..wb.len()];
                if x != wb && osa(wb, x, 1).is_some() { out.push((i as u32, 0.5)); }
            }
        }
        // the same sound (Kölner Phonetik, as the voice search on the phone), only for a word that is not itself in
        // the dictionary: "Weiringergasse" is the Weyringergasse, "Daliastraße" the Thaliastraße (a first letter
        // wrong, which the typos above never reach), but "Mödling" stays Mödling and not Meidling
        if wb.iter().all(|b| b.is_ascii_lowercase()) && !out.iter().any(|x| x.1 >= 1.0) {
            let c = koeln(w);
            if c.len() >= 3 {
                if let Some(ids) = l.phon.get(&c) { if ids.len() <= 400 { for &i in ids { out.push((i, 0.55)); } } }
            }
        }
    }
    out.sort_by(|a, b| a.0.cmp(&b.0).then(b.1.total_cmp(&a.1)));
    out.dedup_by_key(|x| x.0);
}

/// whether the question is about a place beyond the border: its first answer is one, or one of its words is the name
/// of a town abroad and of no place in Austria ("Marienplatz München"). The API relay then asks komoot's Photon, which
/// knows the streets and objects there (this index has only the places)
pub fn abroad(l: &Loaded, q: &str, hits: &[Hit]) -> bool {
    if hits.first().is_some_and(|h| l.ix.ents[h.ent as usize].cc != NONE) { return true; }
    words(q).iter().any(|w| l.ix.dict.binary_search_by(|x| x.as_str().cmp(w)).is_ok_and(|i| l.abroad_words.contains(&(i as u32))))
}

fn in_range(s: &str, n: u32) -> bool {
    let Some((a, b)) = s.split_once('-') else { return false };
    let num = |t: &str| t.trim().chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse::<u32>().ok();
    match (num(a), num(b)) { (Some(a), Some(b)) => a <= n && n <= b && ((n - a) % 2 == 0 || n == b), _ => false }
}
fn norm_num(s: &str) -> String { s.chars().filter(|c| c.is_ascii_alphanumeric()).flat_map(|c| c.to_lowercase()).collect() }

fn metres(lon1: f64, lat1: f64, lon2: f64, lat2: f64) -> f64 {
    ((lon1 - lon2) * 111_320.0 * lat1.to_radians().cos()).hypot((lat1 - lat2) * 110_540.0)
}

pub fn search(l: &Loaded, p: &Params) -> Vec<Hit> {
    let all = words(&p.q);
    if all.is_empty() { return vec![]; }
    let last_text = !all.last().unwrap().as_bytes()[0].is_ascii_digit();
    let mut text: Vec<&str> = Vec::new();
    let mut nums: Vec<String> = Vec::new();
    for w in &all { if w.as_bytes()[0].is_ascii_digit() { nums.push(norm_num(w)) } else if text.len() < MAX_WORDS { text.push(w) } }
    if text.is_empty() { return vec![]; }
    let mut scratch = POOL.lock().unwrap().pop().unwrap_or_default();
    let out = run(l, p, &text, &nums, last_text, &mut scratch);
    let mut pool = POOL.lock().unwrap();
    if pool.len() < 16 { pool.push(scratch); }
    out
}

fn run(l: &Loaded, p: &Params, text: &[&str], nums: &[String], last_text: bool, s: &mut Scratch) -> Vec<Hit> {
    let nt = text.len();
    let ix = &l.ix;
    {
        if s.stamp.len() != ix.dict.len() { s.stamp = vec![0; ix.dict.len()]; s.slot = vec![0; ix.dict.len()]; s.epoch = 0; }
        if s.seen.len() != ix.ents.len() { s.seen = vec![0; ix.ents.len()]; s.epoch = 0; }
        s.epoch = s.epoch.wrapping_add(1);
        if s.epoch == 0 { s.stamp.iter_mut().for_each(|x| *x = 0); s.seen.iter_mut().for_each(|x| *x = 0); s.epoch = 1; }
        let ep = s.epoch;
        s.scores.clear();
        // every question word's dictionary words, marked: scores[slot[word]][i] is how well word i of the question means it
        let mut exp: Vec<Vec<(u32, f32)>> = Vec::with_capacity(nt);
        let mut totals = Vec::with_capacity(nt);
        for (i, w) in text.iter().enumerate() {
            let mut out = Vec::new();
            expand(l, w, last_text && i == nt - 1, &mut out);
            let mut total = 0usize;
            for &(id, sc) in &out {
                total += l.postings(id).len();
                let id = id as usize;
                if s.stamp[id] != ep { s.stamp[id] = ep; s.slot[id] = s.scores.len() as u32; s.scores.push([0.0; MAX_WORDS]); }
                let row = &mut s.scores[s.slot[id] as usize];
                row[i] = row[i].max(sc);
            }
            totals.push(total);
            exp.push(out);
        }
        // the entries to check: every entry named by a word that is not too common; else the most important ones of
        // the rarest word and those around the middle of the map
        let mut cands: Vec<u32> = Vec::new();
        let take = |e: u32, seen: &mut Vec<u32>, cands: &mut Vec<u32>| { if seen[e as usize] != ep { seen[e as usize] = ep; cands.push(e); } };
        let gens: Vec<usize> = (0..nt).filter(|&i| totals[i] <= CAP).collect();
        if !gens.is_empty() {
            for &i in &gens { for &(id, _) in &exp[i] { for &e in l.postings(id) { take(e, &mut s.seen, &mut cands); } } }
        } else {
            let i = (0..nt).min_by_key(|&i| totals[i]).unwrap();
            let mut ids = exp[i].clone();
            ids.sort_by(|a, b| b.1.total_cmp(&a.1).then(l.postings(a.0).first().cmp(&l.postings(b.0).first())));
            for &(id, _) in ids.iter().take(3000) {
                for &e in l.postings(id).iter().take(40) { take(e, &mut s.seen, &mut cands); }
                if cands.len() >= 4000 { break; }
            }
            if let (Some(lon), Some(lat)) = (p.lon, p.lat) {
                let (cx, cy) = cell(lon, lat);
                let mut found = 0usize;
                for r in 0..=15i32 {
                    for dx in -r..=r {
                        for dy in -r..=r {
                            if dx.abs() != r && dy.abs() != r { continue; }
                            let Some(list) = l.grid.get(&(cx + dx, cy + dy)) else { continue };
                            for &e in list {
                                let ent = &ix.ents[e as usize];
                                let named = &ix.toks[ent.tok as usize..ent.tok as usize + (ent.n_n + ent.n_x + ent.n_k) as usize];
                                if named.iter().any(|&t| s.stamp[t as usize] == ep && s.scores[s.slot[t as usize] as usize][i] > 0.0) {
                                    take(e, &mut s.seen, &mut cands); found += 1;
                                }
                            }
                        }
                    }
                    if found >= 300 { break; }
                }
            }
        }
        // each entry checked against every word of the question
        let mut hits: Vec<Hit> = Vec::with_capacity(64);
        for &e in &cands {
            let ent = &ix.ents[e as usize];
            if let Some(b) = p.bbox {
                let (x, y) = (ent.lon as f64 / 1e6, ent.lat as f64 / 1e6);
                if x < b[0] || x > b[2] || y < b[1] || y > b[3] { continue; }
            }
            let toks = l.ent_toks(ent);
            let (nn, nx, nk) = (ent.n_n as usize, ent.n_x as usize, ent.n_k as usize);
            let mut best = [0f32; MAX_WORDS];
            let mut by_name = false;
            let mut covered = 0u32;
            let mut exact = 0u32;
            let mut split_part = false;
            for (j, &t) in toks.iter().enumerate() {
                if s.stamp[t as usize] != ep { continue; }
                let row = &s.scores[s.slot[t as usize] as usize];
                let role = if j < nn { 1.0 } else if j < nn + nx { 0.95 } else if j < nn + nx + nk { 0.8 } else { 0.7 };
                for i in 0..nt {
                    let v = row[i] * role;
                    if v <= 0.0 { continue; }
                    if j < nn + nx + nk { by_name = true; }
                    if j < ent.nw as usize && j < 32 { covered |= 1 << j; if row[i] >= 0.999 { exact |= 1 << j; } }
                    if j == nn && ent.joined { covered = u32::MAX; if row[i] >= 0.999 { exact = u32::MAX; } }
                    else if j >= nn && j < nn + nx { split_part = true; }
                    if v > best[i] { best[i] = v; }
                }
            }
            if !by_name { continue; }
            let unmatched = best[..nt].iter().filter(|&&b| b <= 0.0).count();
            if unmatched > 0 && !(nt >= 3 && unmatched == 1) { continue; }
            let nw = (ent.nw as u32).clamp(1, 32);
            let all_words = if nw >= 32 { u32::MAX } else { (1u32 << nw) - 1 };
            let mut cov = (covered & all_words).count_ones() as f32 / nw as f32;
            if cov == 0.0 && split_part { cov = 0.6; }
            let full_exact = exact & all_words == all_words && nt as u32 <= nw + 1;
            let text_avg = best[..nt].iter().sum::<f32>() / nt as f32;
            let mut score = 3.0 * text_avg + 1.2 * cov + 2.5 * ent.imp - 1.2 * unmatched as f32;
            if full_exact { score += 0.6; }
            let value = ix.str(ent.value).unwrap_or("");
            score += match ent.kind {
                Kind::Place => match value { "city" => 0.6, "town" => 0.45, "village" => 0.25, "suburb" | "borough" | "quarter" => 0.3, "administrative" => 0.1, _ => 0.05 },
                Kind::Street => 0.25,
                Kind::Poi => 0.0,
            };
            // house numbers and postcodes
            let mut num = NONE;
            let postcode = ix.str(ent.postcode).unwrap_or("");
            let mut num_missing = 0;
            for (k, n) in nums.iter().enumerate() {
                let is_last = !last_text && k == nums.len() - 1;
                if !postcode.is_empty() && postcode == n { score += 0.3; continue; }
                if num == NONE && ent.nnum > 0 {
                    let list = &ix.nums[ent.num as usize..(ent.num + ent.nnum) as usize];
                    let lead: u32 = n.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse().unwrap_or(u32::MAX);
                    // the number itself, else one that begins with it ("12-16", "12a"), else a range on the house
                    // that holds it ("5" of "3 - 5", "7" of "3 - 9" on the same side), else, while it is still being
                    // typed, the first that begins so ("12" of "121")
                    let found = list.iter().position(|x| norm_num(ix.str(x.s).unwrap_or("")) == *n).map(|i| (i, 1.2))
                        .or_else(|| list.iter().position(|x| x.n == lead).map(|i| (i, 0.8)))
                        .or_else(|| list.iter().position(|x| in_range(ix.str(x.s).unwrap_or(""), lead)).map(|i| (i, 0.8)))
                        .or_else(|| if is_last { list.iter().position(|x| norm_num(ix.str(x.s).unwrap_or("")).starts_with(n.as_str())).map(|i| (i, 0.6)) } else { None });
                    if let Some((i, b)) = found { num = ent.num + i as u32; score += b; continue; }
                }
                if ent.hnr != NONE && norm_num(ix.str(ent.hnr).unwrap_or("")) == *n { score += 0.8; continue; }
                num_missing += 1;
            }
            if num_missing > 0 {
                // a number the street does not have: the street itself, behind
                score -= if num != NONE { 0.2 } else if ent.nnum > 0 { 0.5 } else { 0.8 } * num_missing as f32;
            }
            if let (Some(lon), Some(lat)) = (p.lon, p.lat) {
                // near the middle of the map first: the street of this city before the one of the same name 50 km away
                let km = metres(lon, lat, ent.lon as f64 / 1e6, ent.lat as f64 / 1e6) / 1000.0;
                score += 2.0 / (1.0 + km as f32 / 3.0);
            }
            hits.push(Hit { ent: e, num, score });
        }
        hits.sort_by(|a, b| b.score.total_cmp(&a.score));
        // the same thing twice (a building and its point, two pieces of one street): once
        let mut out: Vec<Hit> = Vec::with_capacity(p.limit);
        let mut kept: Vec<(u32, u32, i32, i32)> = Vec::new();
        for h in hits {
            let e = &ix.ents[h.ent as usize];
            let (n, x, y) = if h.num != NONE { let n = &ix.nums[h.num as usize]; (n.s, n.lon, n.lat) } else { (NONE, e.lon, e.lat) };
            // (the same name within 400 m: one thing, a station's building and its platform, two pieces of a street)
            if kept.iter().any(|k| k.0 == e.name && k.1 == n && metres(k.2 as f64 / 1e6, k.3 as f64 / 1e6, x as f64 / 1e6, y as f64 / 1e6) < 400.0) { continue; }
            kept.push((e.name, n, x, y));
            out.push(h);
            if out.len() >= p.limit { break; }
        }
        out
    }
}

/// Photon's answer: a GeoJSON FeatureCollection with Photon's properties
pub fn photon_json(l: &Loaded, hits: &[Hit], en: bool) -> String {
    let ix = &l.ix;
    let mut feats = Vec::with_capacity(hits.len());
    for h in hits {
        let e = &ix.ents[h.ent as usize];
        let mut pr = serde_json::Map::new();
        let mut put = |k: &str, v: Option<&str>| { if let Some(v) = v { if !v.is_empty() { pr.insert(k.into(), serde_json::Value::String(v.into())); } } };
        let (lon, lat);
        let name = if en && e.name_en != NONE { ix.str(e.name_en) } else { ix.str(e.name) };
        if h.num != NONE {
            let n = &ix.nums[h.num as usize];
            lon = n.lon; lat = n.lat;
            put("osm_key", Some("place")); put("osm_value", Some("house")); put("type", Some("house"));
            put("street", name); put("housenumber", ix.str(n.s));
        } else {
            lon = e.lon; lat = e.lat;
            put("osm_key", ix.str(e.key)); put("osm_value", ix.str(e.value));
            let value = ix.str(e.value).unwrap_or("");
            put("type", Some(match e.kind {
                Kind::Street => "street",
                Kind::Place => match value { "city" | "town" | "village" => "city", "suburb" | "borough" | "quarter" | "neighbourhood" => "district", _ => "locality" },
                Kind::Poi => "house",
            }));
            put("name", name);
            put("street", ix.str(e.street)); put("housenumber", ix.str(e.hnr));
        }
        put("postcode", ix.str(e.postcode)); put("city", ix.str(e.city)); put("district", ix.str(e.district));
        put("county", ix.str(e.county)); put("state", ix.str(e.state));
        if e.cc == NONE { put("country", Some(if en { "Austria" } else { "Österreich" })); put("countrycode", Some("AT")); }
        else { put("countrycode", ix.str(e.cc)); }
        if e.osm_id > 0 {
            pr.insert("osm_type".into(), serde_json::Value::String((e.osm_type as char).to_string()));
            pr.insert("osm_id".into(), serde_json::Value::from(e.osm_id));
        }
        if h.num == NONE && e.ext != [0; 4] {
            pr.insert("extent".into(), serde_json::json!(e.ext.iter().map(|&v| v as f64 / 1e6).collect::<Vec<_>>()));
        }
        feats.push(serde_json::json!({ "type": "Feature", "properties": pr, "geometry": { "type": "Point", "coordinates": [lon as f64 / 1e6, lat as f64 / 1e6] } }));
    }
    serde_json::json!({ "type": "FeatureCollection", "features": feats }).to_string()
}
