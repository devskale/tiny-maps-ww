// The index: every place, street and named object of Austria as one entry, its words in one sorted dictionary,
// a posting list per word (the entries that carry it in their name), the house numbers of each street beside it.
// Built once by `geocoder build` from
//   - the Austrian address register (BEV, "Adresse Relationale Tabellen", CC BY 4.0): every street of every
//     municipality with its house numbers and their points, the same source as the map's own address files
//     (scripts/addresses.py),
//   - OpenStreetMap as Photon exports it (GraphHopper's weekly "photon-dump-austria", ODbL): places, named objects,
//     their categories and Nominatim's importance, and the streets' names as on the map.
// Entries are numbered by their rank (importance first), so every posting list is in rank order: the first entries of
// a list are its most important ones.
use crate::text::{fold, split_suffix, words};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read};

pub const NONE: u32 = u32::MAX;
/// 2: entries carry their country (places beyond the border); format 1 still loads (as Austria throughout)
pub const FORMAT: u32 = 2;

#[derive(Serialize, Deserialize, Default, Clone)]
pub struct Meta {
    pub format: u32,
    pub built: String,
    pub bev_date: String,
    pub osm_date: String,
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum Kind { Place, Street, Poi }

#[derive(Serialize, Deserialize, Clone)]
pub struct Ent {
    pub kind: Kind,
    pub key: u32,
    pub value: u32,
    pub name: u32,
    pub name_en: u32,
    pub street: u32,
    pub hnr: u32,
    pub postcode: u32,
    pub city: u32,
    pub district: u32,
    pub county: u32,
    pub state: u32,
    pub lon: i32,
    pub lat: i32,
    /// Photon's extent: west, north, east, south (micro-degrees); [0; 4] when none
    pub ext: [i32; 4],
    pub imp: f32,
    pub osm_type: u8,
    pub osm_id: u64,
    /// its words in `toks`: names (the display name's words first, nw of them), extras (joined and split names),
    /// categories, context (place, district, postcode, street)
    pub tok: u32,
    pub nw: u8,
    pub n_n: u8,
    pub n_x: u8,
    pub n_k: u8,
    pub n_c: u8,
    /// the first extra is the display name's words joined ("mariahilferstrasse")
    pub joined: bool,
    pub num: u32,
    pub nnum: u32,
    /// the country's ISO code beyond the border ("DE"), NONE in Austria
    pub cc: u32,
}

// format 1, without the country: read and turned into format 2
#[derive(Deserialize)]
struct EntV1 {
    kind: Kind, key: u32, value: u32, name: u32, name_en: u32, street: u32, hnr: u32, postcode: u32, city: u32,
    district: u32, county: u32, state: u32, lon: i32, lat: i32, ext: [i32; 4], imp: f32, osm_type: u8, osm_id: u64,
    tok: u32, nw: u8, n_n: u8, n_x: u8, n_k: u8, n_c: u8, joined: bool, num: u32, nnum: u32,
}
#[derive(Deserialize)]
struct IndexV1 { meta: Meta, strs: Vec<String>, ents: Vec<EntV1>, toks: Vec<u32>, dict: Vec<String>, post_off: Vec<u32>, post: Vec<u32>, nums: Vec<Num> }

/// an index file of format 1 or 2
pub fn read(path: &std::path::Path) -> Result<Index, String> {
    let open = || std::fs::File::open(path).map(|f| BufReader::with_capacity(1 << 20, f)).map_err(|e| e.to_string());
    let meta: Meta = bincode::deserialize_from(open()?).map_err(|e| e.to_string())?;
    match meta.format {
        FORMAT => bincode::deserialize_from(open()?).map_err(|e| e.to_string()),
        1 => {
            let o: IndexV1 = bincode::deserialize_from(open()?).map_err(|e| e.to_string())?;
            let ents = o.ents.into_iter().map(|e| Ent {
                kind: e.kind, key: e.key, value: e.value, name: e.name, name_en: e.name_en, street: e.street, hnr: e.hnr,
                postcode: e.postcode, city: e.city, district: e.district, county: e.county, state: e.state, lon: e.lon, lat: e.lat,
                ext: e.ext, imp: e.imp, osm_type: e.osm_type, osm_id: e.osm_id, tok: e.tok, nw: e.nw, n_n: e.n_n, n_x: e.n_x,
                n_k: e.n_k, n_c: e.n_c, joined: e.joined, num: e.num, nnum: e.nnum, cc: NONE,
            }).collect();
            Ok(Index { meta: o.meta, strs: o.strs, ents, toks: o.toks, dict: o.dict, post_off: o.post_off, post: o.post, nums: o.nums })
        }
        f => Err(format!("format {f} (this program reads 1 and {FORMAT})")),
    }
}

#[derive(Serialize, Deserialize, Clone, Copy)]
pub struct Num {
    /// the leading number ("12" of "12-16"), for sorting and for a number typed without its letter
    pub n: u32,
    pub s: u32,
    pub lon: i32,
    pub lat: i32,
}

#[derive(Serialize, Deserialize)]
pub struct Index {
    pub meta: Meta,
    pub strs: Vec<String>,
    pub ents: Vec<Ent>,
    pub toks: Vec<u32>,
    pub dict: Vec<String>,
    pub post_off: Vec<u32>,
    pub post: Vec<u32>,
    pub nums: Vec<Num>,
}

impl Index {
    pub fn str(&self, id: u32) -> Option<&str> { if id == NONE { None } else { Some(&self.strs[id as usize]) } }
}

/* ---------------------------------------------------------------------------------------------- the build */

// what people call a category in German and English, for named and unnamed objects alike ("Apotheke", "Tankstelle")
fn category_words(key: &str, value: &str) -> &'static [&'static str] {
    match (key, value) {
        ("shop", "supermarket") => &["supermarkt", "supermarket", "lebensmittel"],
        ("shop", "convenience") => &["nahversorger", "greissler", "lebensmittel"],
        ("amenity", "pharmacy") => &["apotheke", "pharmacy"],
        ("amenity", "fuel") => &["tankstelle", "fuel"],
        ("amenity", "hospital") => &["krankenhaus", "spital", "klinik", "hospital"],
        ("amenity", "clinic") => &["klinik", "ambulanz", "clinic"],
        ("shop", "bakery") => &["backerei", "backer", "bakery"],
        ("amenity", "restaurant") => &["restaurant", "gasthaus", "lokal"],
        ("amenity", "cafe") => &["cafe", "kaffeehaus", "kaffee"],
        ("amenity", "bar") => &["bar", "lokal"],
        ("amenity", "pub") => &["pub", "beisl", "lokal"],
        ("amenity", "biergarten") => &["biergarten", "gastgarten"],
        ("amenity", "fast_food") => &["imbiss", "fastfood"],
        ("amenity", "ice_cream") | ("shop", "ice_cream") => &["eis", "eissalon", "gelato"],
        ("amenity", "bank") => &["bank"],
        ("amenity", "atm") => &["bankomat", "geldautomat", "atm"],
        ("amenity", "post_office") => &["post", "postamt", "postfiliale"],
        ("amenity", "police") => &["polizei", "police"],
        ("amenity", "fire_station") => &["feuerwehr"],
        ("amenity", "townhall") => &["rathaus", "gemeindeamt"],
        ("amenity", "parking") => &["parkplatz", "parkhaus", "parking", "garage"],
        ("amenity", "toilets") => &["wc", "toilette", "toilets"],
        ("amenity", "place_of_worship") => &["kirche", "church"],
        ("amenity", "school") => &["schule", "school"],
        ("amenity", "kindergarten") => &["kindergarten"],
        ("amenity", "university") => &["universitat", "uni", "university"],
        ("amenity", "library") => &["bibliothek", "bucherei", "library"],
        ("amenity", "cinema") => &["kino", "cinema"],
        ("amenity", "theatre") => &["theater", "theatre"],
        ("amenity", "doctors") => &["arzt", "doctor"],
        ("amenity", "dentist") => &["zahnarzt", "dentist"],
        ("amenity", "veterinary") => &["tierarzt"],
        ("amenity", "charging_station") => &["ladestation", "e tankstelle"],
        ("amenity", "bicycle_rental") => &["leihrad", "citybike", "radverleih"],
        ("amenity", "car_wash") => &["waschanlage", "autowasch"],
        ("amenity", "taxi") => &["taxi", "taxistand"],
        ("amenity", "marketplace") => &["markt", "marketplace"],
        ("amenity", "embassy") | ("office", "diplomatic") => &["botschaft", "embassy"],
        ("amenity", "drinking_water") => &["trinkbrunnen", "trinkwasser"],
        ("tourism", "hotel") => &["hotel"],
        ("tourism", "hostel") => &["hostel", "jugendherberge"],
        ("tourism", "guest_house") => &["pension", "gasthof"],
        ("tourism", "museum") => &["museum"],
        ("tourism", "zoo") => &["zoo", "tiergarten"],
        ("tourism", "viewpoint") => &["aussicht", "aussichtspunkt", "viewpoint"],
        ("tourism", "camp_site") => &["campingplatz", "camping"],
        ("shop", "hairdresser") => &["friseur", "frisor"],
        ("shop", "chemist") => &["drogerie"],
        ("shop", "doityourself") | ("shop", "hardware") => &["baumarkt"],
        ("shop", "butcher") => &["fleischer", "fleischhauer", "metzger"],
        ("shop", "kiosk") | ("shop", "tobacco") => &["trafik", "tabak", "kiosk"],
        ("shop", "florist") => &["blumen", "florist"],
        ("shop", "books") => &["buchhandlung", "bucher"],
        ("shop", "optician") => &["optiker"],
        ("shop", "mall") => &["einkaufszentrum", "mall"],
        ("shop", "bicycle") => &["fahrradgeschaft", "radgeschaft"],
        ("leisure", "playground") => &["spielplatz"],
        ("leisure", "swimming_pool") | ("leisure", "water_park") | ("amenity", "public_bath") => &["bad", "schwimmbad", "hallenbad", "freibad"],
        ("leisure", "park") => &["park"],
        ("leisure", "fitness_centre") => &["fitness", "fitnessstudio"],
        ("railway", "station") | ("railway", "halt") => &["bahnhof", "station"],
        ("public_transport", "station") => &["station"],
        ("highway", "bus_stop") | ("railway", "tram_stop") | ("public_transport", "platform") | ("public_transport", "stop_position") => &["haltestelle", "station"],
        ("aeroway", "aerodrome") => &["flughafen", "flugplatz", "airport"],
        ("natural", "peak") => &["gipfel", "berg"],
        _ => &[],
    }
}

// the districts of Vienna by their postcode (1010 Innere Stadt ... 1230 Liesing): the register names only "Wien"
const WIEN: [&str; 23] = ["Innere Stadt", "Leopoldstadt", "Landstraße", "Wieden", "Margareten", "Mariahilf", "Neubau",
    "Josefstadt", "Alsergrund", "Favoriten", "Simmering", "Meidling", "Hietzing", "Penzing", "Rudolfsheim-Fünfhaus",
    "Ottakring", "Hernals", "Währing", "Döbling", "Brigittenau", "Floridsdorf", "Donaustadt", "Liesing"];
pub fn wien_district(postcode: &str) -> Option<&'static str> {
    let n: usize = postcode.parse().ok()?;
    if !(1010..=1239).contains(&n) { return None; }
    WIEN.get(n / 10 % 100 - 1).copied()
}

// Gauss-Krüger on MGI (the register's EPSG:31254-31256) to WGS 84: scripts/addresses.py to_wgs84, the same series
mod gk {
    const BESSEL_A: f64 = 6377397.155;
    const BESSEL_F: f64 = 1.0 / 299.1528128;
    const WGS_A: f64 = 6378137.0;
    const WGS_F: f64 = 1.0 / 298.257223563;
    const SHIFT: [f64; 7] = [577.326, 90.129, 463.919, 5.137, 1.474, 5.297, 2.4232];
    pub fn to_wgs84(rw: f64, hw: f64, epsg: u32) -> Option<(f64, f64)> {
        let meridian: f64 = match epsg { 31254 => 10.0 + 20.0 / 60.0, 31255 => 13.0 + 20.0 / 60.0, 31256 => 16.0 + 20.0 / 60.0, _ => return None };
        let n = BESSEL_F / (2.0 - BESSEL_F);
        let a = BESSEL_A / (1.0 + n) * (1.0 + n * n / 4.0 + n.powi(4) / 64.0);
        let beta = [n / 2.0 - 2.0 * n * n / 3.0 + 37.0 * n.powi(3) / 96.0, n * n / 48.0 + n.powi(3) / 15.0, 17.0 * n.powi(3) / 480.0];
        let delta = [2.0 * n - 2.0 * n * n / 3.0 - 2.0 * n.powi(3), 7.0 * n * n / 3.0 - 8.0 * n.powi(3) / 5.0, 56.0 * n.powi(3) / 15.0];
        let e2b = BESSEL_F * (2.0 - BESSEL_F);
        let e2w = WGS_F * (2.0 - WGS_F);
        let (xi, eta) = ((hw + 5000000.0) / a, rw / a);
        let (mut xi2, mut eta2) = (xi, eta);
        for (j, b) in beta.iter().enumerate() {
            let j = (j + 1) as f64;
            xi2 -= b * (2.0 * j * xi).sin() * (2.0 * j * eta).cosh();
            eta2 -= b * (2.0 * j * xi).cos() * (2.0 * j * eta).sinh();
        }
        let chi = (xi2.sin() / eta2.cosh()).asin();
        let mut lat = chi;
        for (j, d) in delta.iter().enumerate() { lat += d * (2.0 * (j + 1) as f64 * chi).sin(); }
        let lon = meridian.to_radians() + eta2.sinh().atan2(xi2.cos());
        let nb = BESSEL_A / (1.0 - e2b * lat.sin().powi(2)).sqrt();
        let (x, y, z) = (nb * lat.cos() * lon.cos(), nb * lat.cos() * lon.sin(), nb * (1.0 - e2b) * lat.sin());
        let (tx, ty, tz) = (SHIFT[0], SHIFT[1], SHIFT[2]);
        let (rx, ry, rz) = ((SHIFT[3] / 3600.0).to_radians(), (SHIFT[4] / 3600.0).to_radians(), (SHIFT[5] / 3600.0).to_radians());
        let s = 1.0 + SHIFT[6] * 1e-6;
        let xx = tx + s * (x - rz * y + ry * z);
        let yy = ty + s * (rz * x + y - rx * z);
        let zz = tz + s * (-ry * x + rx * y + z);
        let p = xx.hypot(yy);
        let mut la = zz.atan2(p * (1.0 - e2w));
        for _ in 0..4 {
            let nw = WGS_A / (1.0 - e2w * la.sin().powi(2)).sqrt();
            let h = p / la.cos() - nw;
            la = zz.atan2(p * (1.0 - e2w * nw / (nw + h)));
        }
        Some((yy.atan2(xx).to_degrees(), la.to_degrees()))
    }
}

/// one line of the register's CSV files: semicolons, values in quotes
fn csv_fields(line: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut quoted = false;
    let mut chars = line.trim_end_matches(['\r', '\n']).chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '"' if quoted && chars.peek() == Some(&'"') => { cur.push('"'); chars.next(); }
            '"' => quoted = !quoted,
            ';' if !quoted => out.push(std::mem::take(&mut cur)),
            _ => cur.push(c),
        }
    }
    out.push(cur);
    out
}
fn csv_rows(path: &std::path::Path, mut each: impl FnMut(&HashMap<String, usize>, &[String])) -> std::io::Result<usize> {
    let f = BufReader::with_capacity(1 << 20, std::fs::File::open(path)?);
    let mut head: HashMap<String, usize> = HashMap::new();
    let mut n = 0;
    for (i, line) in f.lines().enumerate() {
        let line = line?;
        let fields = csv_fields(&line);
        if i == 0 {
            for (j, h) in fields.iter().enumerate() { head.insert(h.trim_start_matches('\u{feff}').to_string(), j); }
            continue;
        }
        each(&head, &fields);
        n += 1;
    }
    Ok(n)
}
fn col<'a>(head: &HashMap<String, usize>, row: &'a [String], name: &str) -> &'a str {
    head.get(name).and_then(|&i| row.get(i)).map(|s| s.as_str()).unwrap_or("")
}

/// the number as written on the house (scripts/addresses.py house_number): none for a plot number or a bare word
fn house_number(gnr: &str, text: &str) -> Option<String> {
    if gnr == "1" { return None; }
    let mut h = String::new();
    for part in text.trim().split('-') {
        if !h.is_empty() { h.push('-'); }
        h.push_str(part.trim());
    }
    if !h.bytes().any(|b| b.is_ascii_digit()) && h.len() > 1 && !h.contains('-') { return None; }
    if h.is_empty() { None } else { Some(h) }
}
fn leading(h: &str) -> u32 {
    let d: String = h.chars().skip_while(|c| !c.is_ascii_digit()).take_while(|c| c.is_ascii_digit()).collect();
    d.parse().unwrap_or(u32::MAX)
}

// an entry while building: strings still as strings
#[derive(Default, Clone)]
struct Draft {
    kind: Option<Kind>,
    key: String,
    value: String,
    names: Vec<String>,
    name_en: String,
    street: String,
    hnr: String,
    postcode: String,
    city: String,
    district: String,
    county: String,
    state: String,
    lon: f64,
    lat: f64,
    ext: Option<[f64; 4]>,
    imp: f32,
    osm_type: u8,
    osm_id: u64,
    nums: Vec<(String, f64, f64)>,
    /// OpenStreetMap's numbers on this street, kept where the register lacks that spelling
    osm_nums: Vec<(String, f64, f64)>,
    /// the street's length on the map, for the point of the longest piece
    span: f64,
    /// beyond the border: the country's ISO code
    cc: String,
}

/// the places beyond the border (relay/geocoder/border_places.tsv, scripts/geocoder_border.py): name, other names,
/// kind, population, lon, lat, country code, country
fn border_places(path: &std::path::Path) -> std::io::Result<Vec<Draft>> {
    let mut out = Vec::new();
    for line in BufReader::new(std::fs::File::open(path)?).lines() {
        let line = line?;
        if line.starts_with('#') || line.trim().is_empty() { continue; }
        let f: Vec<&str> = line.split('\t').collect();
        if f.len() < 8 { continue; }
        let (Ok(lon), Ok(lat)) = (f[4].parse::<f64>(), f[5].parse::<f64>()) else { continue };
        let mut names = vec![f[0].to_string()];
        names.extend(f[1].split('|').filter(|s| !s.is_empty()).map(String::from));
        let pop: f32 = f[3].parse().unwrap_or(0.0);
        // (importance as Nominatim gives it in Austria, roughly: by kind, a little more for more people)
        let base = match f[2] { "city" => 0.45, "town" => 0.3, "suburb" => 0.15, _ => 0.12 };
        let imp = base + (0.05 * (pop + 1.0).log10()).min(0.3);
        out.push(Draft { kind: Some(Kind::Place), key: "place".into(), value: f[2].into(), names, county: f[7].into(),
            lon, lat, imp, cc: f[6].into(), ..Default::default() });
    }
    Ok(out)
}

#[derive(Deserialize)]
struct DumpLine { #[serde(rename = "type")] kind: String, content: serde_json::Value }
#[derive(Deserialize)]
struct DumpPlace {
    object_type: Option<String>,
    object_id: Option<u64>,
    osm_key: String,
    osm_value: String,
    address_type: Option<String>,
    importance: Option<f64>,
    #[serde(default)]
    name: HashMap<String, String>,
    housenumber: Option<String>,
    #[serde(default)]
    address: HashMap<String, serde_json::Value>,
    #[serde(default)]
    extra: HashMap<String, serde_json::Value>,
    postcode: Option<String>,
    country_code: Option<String>,
    centroid: Option<[f64; 2]>,
    bbox: Option<[f64; 4]>,
}
fn addr(a: &HashMap<String, serde_json::Value>, k: &str) -> String {
    match a.get(k) { Some(serde_json::Value::String(s)) => s.clone(), _ => String::new() }
}

const PLACE_VALUES: [&str; 14] = ["city", "town", "village", "hamlet", "suburb", "quarter", "neighbourhood", "locality",
    "isolated_dwelling", "farm", "island", "islet", "municipality", "borough"];

pub struct BuildStats { pub bev_streets: usize, pub bev_numbers: usize, pub osm_numbers: usize, pub border: usize, pub osm_named: usize, pub osm_streets_merged: usize, pub entries: usize, pub words: usize }

pub fn build(bev_dir: Option<&std::path::Path>, dump: Option<Box<dyn Read>>, border: Option<&std::path::Path>, log: &mut dyn FnMut(String)) -> std::io::Result<(Index, BuildStats)> {
    let mut drafts: Vec<Draft> = Vec::new();
    let mut meta = Meta { format: FORMAT, ..Default::default() };
    let mut stats = BuildStats { bev_streets: 0, bev_numbers: 0, osm_numbers: 0, border: 0, osm_named: 0, osm_streets_merged: 0, entries: 0, words: 0 };

    // ---- the register: a street of a municipality and a postcode is one entry, with its house numbers
    let mut street_at: HashMap<(String, String), usize> = HashMap::new(); // (canonical name, postcode) -> draft
    if let Some(dir) = bev_dir {
        if let Ok(s) = std::fs::read(dir.join("Aktualitaetsstand.txt")) {
            let t: String = s.iter().map(|&b| b as char).collect();
            if let Some(i) = t.find(|c: char| c.is_ascii_digit()) { meta.bev_date = t[i..].chars().take(10).collect(); }
        }
        let mut towns: HashMap<String, String> = HashMap::new();
        csv_rows(&dir.join("GEMEINDE.csv"), |h, r| { towns.insert(col(h, r, "GKZ").into(), col(h, r, "GEMEINDENAME").trim().into()); })?;
        // SKZ -> name, place, municipality, name with its addition
        let mut streets: HashMap<String, (String, String, String, String)> = HashMap::new();
        csv_rows(&dir.join("STRASSE.csv"), |h, r| {
            // (an addition that belongs to the name, "Kirchengasse" "Neubau" where Wien has two: the name as on the
            // sign, the name with its addition as one more name)
            let name = col(h, r, "STRASSENNAME").trim().to_string();
            let extra = col(h, r, "STRASSENNAMENZUSATZ").trim();
            let full = if !extra.is_empty() && col(h, r, "SZUSADRBEST") == "1" { format!("{name} {extra}") } else { String::new() };
            let town = towns.get(col(h, r, "GKZ")).cloned().unwrap_or_default();
            let place = { let z = col(h, r, "ZUSTELLORT").trim(); if z.is_empty() { town.clone() } else { z.to_string() } };
            streets.insert(col(h, r, "SKZ").into(), (name, place, town, full));
        })?;
        let mut groups: HashMap<(String, String), Draft> = HashMap::new(); // (SKZ, PLZ)
        let n = csv_rows(&dir.join("ADRESSE.csv"), |h, r| {
            let (rw, hw) = (col(h, r, "RW"), col(h, r, "HW"));
            if rw.contains('#') { return; }
            let Some((name, place, town, full)) = streets.get(col(h, r, "SKZ")) else { return };
            let (Ok(rw), Ok(hw), Ok(epsg)) = (rw.parse::<f64>(), hw.parse::<f64>(), col(h, r, "EPSG").parse::<u32>()) else { return };
            let Some((lon, lat)) = gk::to_wgs84(rw, hw, epsg) else { return };
            let plz = col(h, r, "PLZ").to_string();
            let d = groups.entry((col(h, r, "SKZ").to_string(), plz.clone())).or_insert_with(|| Draft {
                kind: Some(Kind::Street), key: "highway".into(), value: "residential".into(),
                names: if full.is_empty() { vec![name.clone()] } else { vec![name.clone(), full.clone()] },
                postcode: plz.clone(), city: place.clone(),
                district: if place == "Wien" { wien_district(&plz).unwrap_or("").to_string() } else if town != place { town.clone() } else { String::new() },
                imp: 0.0, ..Default::default()
            });
            if let Some(hn) = house_number(col(h, r, "GNRADRESSE"), col(h, r, "HNR_ADR_ZUSAMMEN")) { d.nums.push((hn, lon, lat)); }
            else { d.nums.push((String::new(), lon, lat)); }
        })?;
        log(format!("register: {n} addresses, {} streets by postcode", groups.len()));
        let mut keys: Vec<_> = groups.into_iter().collect();
        keys.sort_by(|a, b| a.0.cmp(&b.0));
        for (_, mut d) in keys {
            // the street's point: its address nearest the middle of its addresses; its extent: all of them
            let mut xs: Vec<f64> = d.nums.iter().map(|n| n.1).collect();
            let mut ys: Vec<f64> = d.nums.iter().map(|n| n.2).collect();
            xs.sort_by(|a, b| a.total_cmp(b)); ys.sort_by(|a, b| a.total_cmp(b));
            let (mx, my) = (xs[xs.len() / 2], ys[ys.len() / 2]);
            let best = d.nums.iter().min_by(|a, b| ((a.1 - mx).powi(2) + (a.2 - my).powi(2)).total_cmp(&((b.1 - mx).powi(2) + (b.2 - my).powi(2)))).unwrap();
            d.lon = best.1; d.lat = best.2;
            if d.nums.len() > 1 { d.ext = Some([xs[0], *ys.last().unwrap(), *xs.last().unwrap(), ys[0]]); }
            // (a street's weight before OpenStreetMap's importance joins it: how many houses it has)
            d.imp = 0.05 + 0.01 * (d.nums.len() as f32).ln_1p().min(5.0);
            d.nums.retain(|n| !n.0.is_empty());
            stats.bev_numbers += d.nums.len();
            let k = (words(&d.names[0]).join(" "), d.postcode.clone());
            street_at.insert(k, drafts.len());
            drafts.push(d);
        }
        stats.bev_streets = drafts.len();
    }

    // ---- OpenStreetMap through Photon's export
    let mut by_name: HashMap<String, Vec<usize>> = HashMap::new(); // a street's canonical name -> its drafts
    for (i, d) in drafts.iter().enumerate() { by_name.entry(words(&d.names[0]).join(" ")).or_default().push(i); }
    if let Some(dump) = dump {
        let rd = BufReader::with_capacity(1 << 22, dump);
        let mut lines = 0usize;
        for line in rd.lines() {
            let line = line?;
            lines += 1;
            if !line.contains("\"Place\"") {
                if line.contains("NominatimDumpFile") {
                    if let Ok(v) = serde_json::from_str::<serde_json::Value>(&line) {
                        meta.osm_date = v["content"]["data_timestamp"].as_str().unwrap_or("").chars().take(10).collect();
                    }
                }
                continue;
            }
            let Ok(dl) = serde_json::from_str::<DumpLine>(&line) else { continue };
            if dl.kind != "Place" { continue; }
            let items: Vec<DumpPlace> = match dl.content {
                serde_json::Value::Array(a) => a.into_iter().filter_map(|v| serde_json::from_value(v).ok()).collect(),
                v => serde_json::from_value(v).ok().into_iter().collect(),
            };
            for p in items {
                if p.country_code.as_deref().is_some_and(|c| c != "at") { continue; }
                let Some([lon, lat]) = p.centroid else { continue };
                let es = |k: &str| match p.extra.get(k) { Some(serde_json::Value::String(s)) => s.clone(), _ => String::new() };
                let mut names: Vec<String> = Vec::new();
                let display = p.name.get("name:de").or(p.name.get("name")).cloned().unwrap_or_default();
                if display.is_empty() {
                    // an address without a name: its number on the register's street, where the register lacks that
                    // spelling ("12-16" where the register has "16"); added at the end, after the register's own
                    let (Some(h), Some(pc)) = (p.housenumber.as_deref(), p.postcode.as_deref()) else { continue };
                    let st = addr(&p.address, "street");
                    if st.is_empty() || h.len() > 12 { continue; }
                    if let Some(&i) = street_at.get(&(words(&st).join(" "), pc.to_string())) {
                        if drafts[i].nums.len() + drafts[i].osm_nums.len() < 20_000 { drafts[i].osm_nums.push((h.trim().to_string(), lon, lat)); }
                    }
                    continue;
                }
                names.push(display.clone());
                for k in ["name", "alt_name", "old_name", "loc_name", "short_name", "official_name", "name:en", "int_name"] {
                    let v = p.name.get(k).cloned().unwrap_or_else(|| es(k));
                    for v in v.split(';') {
                        let v = v.trim();
                        if !v.is_empty() && !names.iter().any(|n| n == v) { names.push(v.to_string()); }
                    }
                }
                stats.osm_named += 1;
                let a = &p.address;
                let is_street = p.osm_key == "highway" && p.address_type.as_deref() == Some("street");
                let is_place = (p.osm_key == "place" && PLACE_VALUES.contains(&p.osm_value.as_str()))
                    || (p.osm_key == "boundary" && p.osm_value == "administrative");
                let kind = if is_street { Kind::Street } else if is_place { Kind::Place } else { Kind::Poi };
                let postcode = p.postcode.clone().unwrap_or_default();
                let city = addr(a, "city");
                let span = p.bbox.map(|b| (b[2] - b[0]).abs() + (b[1] - b[3]).abs()).unwrap_or(0.0);
                let ext = p.bbox.map(|b| [b[0], b[1], b[2], b[3]]);
                let imp = p.importance.unwrap_or(0.05) as f32;
                if kind == Kind::Street {
                    // a piece of a street: joined to the register's street of that name (same postcode, else the
                    // nearest within 2 km), else to the pieces of the same name in the same place
                    let key = words(&display).join(" ");
                    let mut target = street_at.get(&(key.clone(), postcode.clone())).copied();
                    if target.is_none() {
                        let mut best = (f64::MAX, usize::MAX);
                        for &i in by_name.get(&key).map(|v| v.as_slice()).unwrap_or(&[]) {
                            let d = &drafts[i];
                            let m = ((d.lon - lon) * 74.0).hypot((d.lat - lat) * 111.0);
                            if m < best.0 { best = (m, i); }
                        }
                        if best.0 < 2.0 { target = Some(best.1); }
                    }
                    if let Some(i) = target {
                        let d = &mut drafts[i];
                        stats.osm_streets_merged += 1;
                        if d.osm_id == 0 || span > d.span {
                            d.osm_type = p.object_type.as_deref().unwrap_or("W").as_bytes()[0];
                            d.osm_id = p.object_id.unwrap_or(0);
                            d.value = p.osm_value.clone();
                            if d.nums.is_empty() { d.lon = lon; d.lat = lat; }
                            d.span = span;
                        }
                        d.imp = d.imp.max(imp);
                        if let (Some(e), Some(o)) = (d.ext.as_mut(), ext) { *e = [e[0].min(o[0]), e[1].max(o[1]), e[2].max(o[2]), e[3].min(o[3])]; }
                        else if d.ext.is_none() { d.ext = ext; }
                        for n in &names[1..] { if !d.names.contains(n) { d.names.push(n.clone()); } }
                        if d.district.is_empty() { d.district = addr(a, "suburb"); }
                        continue;
                    }
                    let k2 = (key.clone(), if postcode.is_empty() { format!("@{}", fold(&city)) } else { postcode.clone() });
                    if let Some(&i) = street_at.get(&k2) {
                        let d = &mut drafts[i];
                        d.imp = d.imp.max(imp);
                        if span > d.span { d.lon = lon; d.lat = lat; d.span = span; d.osm_id = p.object_id.unwrap_or(0); }
                        if let (Some(e), Some(o)) = (d.ext.as_mut(), ext) { *e = [e[0].min(o[0]), e[1].max(o[1]), e[2].max(o[2]), e[3].min(o[3])]; }
                        continue;
                    }
                    street_at.insert(k2, drafts.len());
                    by_name.entry(key).or_default().push(drafts.len());
                }
                drafts.push(Draft {
                    kind: Some(kind), key: p.osm_key.clone(), value: p.osm_value.clone(), names,
                    name_en: p.name.get("name:en").cloned().unwrap_or_default(),
                    street: if kind == Kind::Poi { addr(a, "street") } else { String::new() },
                    hnr: if kind == Kind::Poi { p.housenumber.clone().unwrap_or_default() } else { String::new() },
                    postcode: postcode.clone(),
                    city: if kind == Kind::Place && (city.is_empty() || fold(&city) == fold(&display)) { String::new() } else { city.clone() },
                    district: if city == "Wien" { wien_district(&postcode).map(String::from).unwrap_or_else(|| addr(a, "suburb")) } else { addr(a, "suburb") },
                    county: addr(a, "county"),
                    state: addr(a, "state"),
                    lon, lat, ext, imp,
                    osm_type: p.object_type.as_deref().unwrap_or("N").as_bytes()[0],
                    osm_id: p.object_id.unwrap_or(0),
                    span, ..Default::default()
                });
            }
            if lines % 500_000 == 0 { log(format!("dump: {lines} lines")); }
        }
    }

    // ---- the towns and villages beyond the border in the search box
    if let Some(p) = border {
        let more = border_places(p)?;
        log(format!("beyond the border: {} places", more.len()));
        stats.border = more.len();
        drafts.extend(more);
    }

    // ---- ranks: importance, places a little before streets before objects
    let rank = |d: &Draft| d.imp + match (d.kind, d.value.as_str()) {
        (Some(Kind::Place), "city") => 0.3,
        (Some(Kind::Place), "town") => 0.2,
        (Some(Kind::Place), "village" | "suburb" | "borough") => 0.1,
        (Some(Kind::Place), _) => 0.02,
        (Some(Kind::Street), _) => 0.03,
        _ => 0.0,
    };
    drafts.sort_by(|a, b| rank(b).total_cmp(&rank(a)));

    // ---- strings, words, postings
    let mut strs: Vec<String> = Vec::new();
    let mut str_id: HashMap<String, u32> = HashMap::new();
    let mut s = |v: &str| -> u32 {
        if v.is_empty() { return NONE; }
        if let Some(&i) = str_id.get(v) { return i; }
        let i = strs.len() as u32; strs.push(v.to_string()); str_id.insert(v.to_string(), i); i
    };
    let mut word_id: HashMap<String, u32> = HashMap::new();
    let mut word_list: Vec<String> = Vec::new();
    let mut w = |v: &str| -> u32 {
        if let Some(&i) = word_id.get(v) { return i; }
        let i = word_list.len() as u32; word_list.push(v.to_string()); word_id.insert(v.to_string(), i); i
    };
    let mut ents: Vec<Ent> = Vec::with_capacity(drafts.len());
    let mut toks: Vec<u32> = Vec::new();
    let mut nums: Vec<Num> = Vec::new();
    for d in drafts.iter_mut() {
        let tok = toks.len() as u32;
        let push = |t: u32, list: &mut Vec<u32>| { if !list.contains(&t) { list.push(t) } };
        let (mut nn, mut xx, mut kk, mut cc) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
        let disp = words(&d.names[0]);
        for x in &disp { push(w(x), &mut nn); }
        let nw = nn.len().min(255) as u8;
        let joined = disp.len() > 1;
        if joined { push(w(&disp.concat()), &mut xx); }
        for n in &d.names[1..] {
            let ws = words(n);
            for x in &ws { push(w(x), &mut nn); }
            if ws.len() > 1 { push(w(&ws.concat()), &mut xx); }
        }
        for x in disp.iter() {
            if let Some((stem, suffix)) = split_suffix(x) { push(w(stem), &mut xx); push(w(suffix), &mut xx); }
        }
        for c in category_words(&d.key, &d.value) { for x in words(c) { push(w(&x), &mut kk); } }
        let mut ctx_words: Vec<String> = Vec::new();
        for v in [&d.city, &d.district, &d.street] { ctx_words.extend(words(v)); }
        if !d.postcode.is_empty() { ctx_words.push(fold(&d.postcode)); }
        if d.kind == Some(Kind::Place) && d.cc.is_empty() { ctx_words.extend(words(&d.county.replace("Bezirk ", ""))); ctx_words.extend(words(&d.state)); }
        // (beyond the border: its country, "Freilassing Deutschland")
        if !d.cc.is_empty() { ctx_words.extend(words(&d.county)); }
        for x in &ctx_words { push(w(x), &mut cc); }
        // (a name word is never also a context word: "Wiener Straße" in Wien)
        cc.retain(|t| !nn.contains(t) && !xx.contains(t));
        for list in [&nn, &xx, &kk, &cc] { toks.extend_from_slice(list); }
        let num = nums.len() as u32;
        if !d.osm_nums.is_empty() {
            let key = |h: &str| h.to_lowercase().replace(' ', "");
            let mut have: std::collections::HashSet<String> = d.nums.iter().map(|n| key(&n.0)).collect();
            for n in std::mem::take(&mut d.osm_nums) { if have.insert(key(&n.0)) { d.nums.push(n); stats.osm_numbers += 1; } }
        }
        d.nums.sort_by(|a, b| (leading(&a.0), a.0.len(), &a.0).cmp(&(leading(&b.0), b.0.len(), &b.0)));
        d.nums.dedup_by(|a, b| a.0 == b.0);
        for (h, lon, lat) in &d.nums { nums.push(Num { n: leading(h), s: s(h), lon: e6(*lon), lat: e6(*lat) }); }
        let ext = d.ext.map(|e| [e6(e[0]), e6(e[1]), e6(e[2]), e6(e[3])]).unwrap_or([0; 4]);
        ents.push(Ent {
            kind: d.kind.unwrap_or(Kind::Poi), key: s(&d.key), value: s(&d.value), name: s(&d.names[0]), name_en: s(&d.name_en),
            street: s(&d.street), hnr: s(&d.hnr), postcode: s(&d.postcode), city: s(&d.city), district: s(&d.district),
            county: s(&d.county), state: s(&d.state), lon: e6(d.lon), lat: e6(d.lat), ext, imp: d.imp,
            osm_type: d.osm_type, osm_id: d.osm_id, tok, nw, n_n: nn.len().min(255) as u8, n_x: xx.len().min(255) as u8,
            n_k: kk.len().min(255) as u8, n_c: cc.len().min(255) as u8, joined, num, nnum: d.nums.len() as u32, cc: s(&d.cc),
        });
        d.nums = Vec::new();
    }
    drop(drafts);
    // the dictionary sorted (prefixes are ranges), ids rewritten
    let mut order: Vec<u32> = (0..word_list.len() as u32).collect();
    order.sort_by(|&a, &b| word_list[a as usize].cmp(&word_list[b as usize]));
    let mut new_id = vec![0u32; word_list.len()];
    for (i, &o) in order.iter().enumerate() { new_id[o as usize] = i as u32; }
    for t in toks.iter_mut() { *t = new_id[*t as usize]; }
    let dict: Vec<String> = order.iter().map(|&o| std::mem::take(&mut word_list[o as usize])).collect();
    // postings: names, extras and categories (never the context), in entry order = rank order
    let mut counts = vec![0u32; dict.len() + 1];
    for e in &ents { for &t in &toks[e.tok as usize..(e.tok + (e.n_n + e.n_x + e.n_k) as u32) as usize] { counts[t as usize] += 1; } }
    let mut post_off = vec![0u32; dict.len() + 1];
    for i in 0..dict.len() { post_off[i + 1] = post_off[i] + counts[i]; }
    let mut fill = post_off.clone();
    let mut post = vec![0u32; post_off[dict.len()] as usize];
    for (i, e) in ents.iter().enumerate() {
        for &t in &toks[e.tok as usize..(e.tok + (e.n_n + e.n_x + e.n_k) as u32) as usize] {
            post[fill[t as usize] as usize] = i as u32; fill[t as usize] += 1;
        }
    }
    stats.entries = ents.len();
    stats.words = dict.len();
    Ok((Index { meta, strs, ents, toks, dict, post_off, post, nums }, stats))
}

fn e6(v: f64) -> i32 { (v * 1e6).round() as i32 }
