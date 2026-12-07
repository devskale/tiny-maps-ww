// How names and what is typed become comparable words. fold() and koeln() are site/match.mjs's (the voice search's
// matcher on the device), ported letter for letter, so a name the phone matches by its sound the server matches too;
// tests/match_fixture.json, written from match.mjs by scripts/geocoder_fixture.mjs, keeps the two the same.
// On top of them, here only: umlauts written out ("oe" as "o", both in the names and in what is typed), the usual
// abbreviations ("Str." is "Straße", "St." is "Sankt"), and long street names split before their last part.
use unicode_normalization::UnicodeNormalization;

/// match.mjs fold(): lower case, accents off, ß as ss, anything but a-z and 0-9 a space, spaces single
pub fn fold(t: &str) -> String {
    let lower = t.to_lowercase();
    let mut out = String::with_capacity(lower.len());
    for c in lower.nfd() {
        match c {
            '\u{0300}'..='\u{036f}' => {}
            'ß' => out.push_str("ss"),
            'ı' => out.push('i'),
            'đ' => out.push_str("dj"),
            'a'..='z' | '0'..='9' => out.push(c),
            _ => out.push(' '),
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// match.mjs koeln(): Kölner Phonetik (Postel 1969), German sounds as digits
pub fn koeln(word: &str) -> String {
    let lower = word.to_lowercase();
    let mut s: Vec<u8> = Vec::with_capacity(lower.len());
    for c in lower.replace('ä', "a").replace('ö', "o").replace('ü', "u").replace('ß', "s").nfd() {
        if c.is_ascii_lowercase() { s.push(c as u8); }
    }
    let mut out: Vec<u8> = Vec::with_capacity(s.len() + 2);
    for i in 0..s.len() {
        let c = s[i];
        let p = if i > 0 { s[i - 1] } else { 0 };
        let n = if i + 1 < s.len() { s[i + 1] } else { 0 };
        // (as in match.mjs, where "csz".includes("") is true: no letter before or after counts as any of them, so a
        // word ending in d or t ends in 8 there, and here too)
        let has = |set: &[u8], x: u8| x == 0 || set.contains(&x);
        match c {
            b'a' | b'e' | b'i' | b'j' | b'o' | b'u' | b'y' => out.push(b'0'),
            b'h' => {}
            b'b' => out.push(b'1'),
            b'p' => out.push(if n == b'h' { b'3' } else { b'1' }),
            b'd' | b't' => out.push(if has(b"csz", n) { b'8' } else { b'2' }),
            b'f' | b'v' | b'w' => out.push(b'3'),
            b'g' | b'k' | b'q' => out.push(b'4'),
            b'c' => out.push(if i == 0 {
                if has(b"ahkloqrux", n) { b'4' } else { b'8' }
            } else if has(b"sz", p) { b'8' } else if has(b"ahkoqux", n) { b'4' } else { b'8' }),
            b'x' => { if has(b"ckq", p) { out.push(b'8') } else { out.push(b'4'); out.push(b'8') } }
            b'l' => out.push(b'5'),
            b'm' | b'n' => out.push(b'6'),
            b'r' => out.push(b'7'),
            b's' | b'z' => out.push(b'8'),
            _ => {}
        }
    }
    let mut r: Vec<u8> = Vec::with_capacity(out.len());
    for (i, &d) in out.iter().enumerate() {
        if i == 0 || out[i - 1] != d { r.push(d); }
    }
    if r.is_empty() { return String::new(); }
    let mut res = String::with_capacity(r.len());
    res.push(r[0] as char);
    for &d in &r[1..] { if d != b'0' { res.push(d as char); } }
    res
}

/// "oe" written for "ö": both sides the same way, so Schoenbrunn, Schönbrunn and Schonbrunn are one word
fn umlaut(w: &str) -> String {
    if !(w.contains("ae") || w.contains("oe") || w.contains("ue")) { return w.to_string(); }
    w.replace("ae", "a").replace("oe", "o").replace("ue", "u")
}

/// a word as the index keeps it: abbreviations written out, umlauts as single letters
pub fn canon(w: &str) -> String {
    let w = match w {
        "str" => "strasse",
        "st" => "sankt",
        "hbf" => "hauptbahnhof",
        "bhf" => "bahnhof",
        "pl" => "platz",
        "dr" => "doktor",
        "prof" => "professor",
        _ => w,
    };
    // "Hauptstr" is "Hauptstraße"
    if w.len() > 5 && w.ends_with("str") && !w.ends_with("strasse") { return umlaut(&format!("{w}asse")); }
    umlaut(w)
}

/// the words of a name or a question, in the index's form
pub fn words(t: &str) -> Vec<String> {
    fold(t).split(' ').filter(|w| !w.is_empty()).map(canon).collect()
}

// the last part of a long street or place name, split off as a word of its own as well: "Mariahilferstraße" is found
// as "Mariahilfer Straße" and the other way round (the joined name is a word of the index too)
const SUFFIXES: [&str; 24] = ["strasse", "gasse", "platz", "weg", "allee", "ring", "gurtel", "kai", "ufer", "markt",
    "berg", "hof", "bahnhof", "brucke", "steig", "zeile", "promenade", "park", "siedlung", "kirche", "graben", "steg",
    "stiege", "kogel"];
pub fn split_suffix(w: &str) -> Option<(&str, &'static str)> {
    for s in SUFFIXES {
        if w.len() >= s.len() + 3 && w.ends_with(s) { return Some((&w[..w.len() - s.len()], s)); }
    }
    None
}

/// the letters a word has, one bit each (flea's sieve: a word missing more letters than the typos allowed is no match)
pub fn mask(w: &str) -> u64 {
    let mut m = 0u64;
    for b in w.bytes() {
        m |= match b {
            b'a'..=b'z' => 1 << (b - b'a'),
            b'0'..=b'9' => 1 << (26 + b - b'0'),
            _ => 1 << 40,
        };
    }
    m
}

/// optimal string alignment distance (a swapped pair of letters is one typo), or None beyond `max`
pub fn osa(a: &[u8], b: &[u8], max: usize) -> Option<usize> {
    let (n, m) = (a.len(), b.len());
    if n.abs_diff(m) > max { return None; }
    if n == 0 || m == 0 { return if n.max(m) <= max { Some(n.max(m)) } else { None }; }
    // three rows: two back for the swap (on the stack: this runs thousands of times a search)
    const W: usize = 64;
    if m + 1 > W { return osa_heap(a, b, max); }
    let mut pp = [0usize; W];
    let mut p = [0usize; W];
    for (j, x) in p.iter_mut().enumerate().take(m + 1) { *x = j; }
    let mut c = [0usize; W];
    for i in 1..=n {
        c[0] = i;
        let mut row_min = c[0];
        for j in 1..=m {
            let cost = usize::from(a[i - 1] != b[j - 1]);
            let mut v = (p[j] + 1).min(c[j - 1] + 1).min(p[j - 1] + cost);
            if i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1] { v = v.min(pp[j - 2] + 1); }
            c[j] = v;
            row_min = row_min.min(v);
        }
        if row_min > max { return None; }
        std::mem::swap(&mut pp, &mut p);
        std::mem::swap(&mut p, &mut c);
    }
    if p[m] <= max { Some(p[m]) } else { None }
}
fn osa_heap(a: &[u8], b: &[u8], max: usize) -> Option<usize> {
    let (n, m) = (a.len(), b.len());
    let mut pp = vec![0usize; m + 1];
    let mut p: Vec<usize> = (0..=m).collect();
    let mut c = vec![0usize; m + 1];
    for i in 1..=n {
        c[0] = i;
        for j in 1..=m {
            let cost = usize::from(a[i - 1] != b[j - 1]);
            let mut v = (p[j] + 1).min(c[j - 1] + 1).min(p[j - 1] + cost);
            if i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1] { v = v.min(pp[j - 2] + 1); }
            c[j] = v;
        }
        std::mem::swap(&mut pp, &mut p);
        std::mem::swap(&mut p, &mut c);
    }
    if p[m] <= max { Some(p[m]) } else { None }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn folds_like_match_mjs() {
        assert_eq!(fold("Mariahilfer Straße 12"), "mariahilfer strasse 12");
        assert_eq!(fold("  Café  Central!"), "cafe central");
        assert_eq!(fold("Maria-Theresien-Straße"), "maria theresien strasse");
    }
    #[test]
    fn canon_words() {
        assert_eq!(words("Mariahilfer Str. 12"), vec!["mariahilfer", "strasse", "12"]);
        assert_eq!(words("Schoenbrunn"), words("Schönbrunn"));
        assert_eq!(words("St. Pölten"), vec!["sankt", "polten"]);
        assert_eq!(words("Hauptstr"), vec!["hauptstrasse"]);
    }
    #[test]
    fn koeln_codes() {
        assert_eq!(koeln("Thalia"), koeln("Dalia"));
        assert_eq!(koeln("Weyringer"), koeln("Weiringer"));
        assert_eq!(koeln("Müller-Lüdenscheidt"), "657526828");
    }
    #[test]
    fn osa_distance() {
        assert_eq!(osa(b"salzbrug", b"salzburg", 1), Some(1));
        assert_eq!(osa(b"innsbruk", b"innsbruck", 1), Some(1));
        assert_eq!(osa(b"stefansplatz", b"stephansplatz", 2), Some(2));
        assert_eq!(osa(b"abc", b"xyz", 1), None);
    }
    // the same results as site/match.mjs for the names in the fixture (scripts/geocoder_fixture.mjs writes it)
    #[test]
    fn same_as_match_mjs() {
        let Ok(f) = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/match_fixture.json")) else { return };
        let rows: Vec<(String, String, Vec<String>)> = serde_json::from_str(&f).unwrap();
        for (name, folded, codes) in rows {
            assert_eq!(fold(&name), folded, "fold {name}");
            let mine: Vec<String> = folded.split(' ').filter(|w| !w.is_empty()).map(koeln).collect();
            assert_eq!(mine, codes, "koeln {name}");
        }
    }
}
