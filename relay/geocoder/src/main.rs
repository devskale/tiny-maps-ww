// geocoder: tiny maps' own address search for Austria, answering as Photon does (docs/geocoder.md).
//
//   geocoder build --bev <dir with the register's CSV files> --dump <photon-dump-austria.jsonl, or - for stdin> --out <file>
//   geocoder serve --data <file, or a link to it> [--listen 127.0.0.1:8789] [--threads 4]
//   geocoder query --data <file> [--at lon,lat] <words...>
//   geocoder check --data <file>      loads an index and asks it the smoke questions: exit 1 when one fails
mod index;
mod search;
mod serve;
mod text;

use std::io::{BufWriter, Write};
use std::path::Path;

fn arg(args: &[String], k: &str) -> Option<String> { args.iter().position(|a| a == k).and_then(|i| args.get(i + 1).cloned()) }

pub fn load(path: &Path) -> Result<search::Loaded, String> {
    let real = std::fs::canonicalize(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let f = std::fs::File::open(&real).map_err(|e| format!("{}: {e}", real.display()))?;
    let ix: index::Index = bincode::deserialize_from(std::io::BufReader::with_capacity(1 << 20, f)).map_err(|e| format!("{}: {e}", real.display()))?;
    if ix.meta.format != index::FORMAT { return Err(format!("{}: format {} (this program reads {})", real.display(), ix.meta.format, index::FORMAT)); }
    Ok(search::Loaded::new(ix, real.display().to_string()))
}

// the smoke questions of `check` (and of the update job before it switches): what must come first
pub const SMOKE: [(&str, f64, f64, &str); 8] = [
    ("Stephansplatz", 16.37, 48.21, "Stephansplatz"),
    ("Mariahilfer Straße 120", 16.37, 48.21, "Mariahilfer Straße"),
    ("Graz", 16.37, 48.21, "Graz"),
    ("Hauptplatz 1 Linz", 16.37, 48.21, "Hauptplatz"),
    ("Getreidegasse", 13.04, 47.80, "Getreidegasse"),
    ("Schönbrunn", 16.37, 48.21, "Schönbrunn"),
    ("Innsbruk", 16.37, 48.21, "Innsbruck"),
    ("Apotheke", 16.37, 48.21, "Apotheke"),
];

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let cmd = args.get(1).map(String::as_str).unwrap_or("");
    match cmd {
        "build" => {
            let out = arg(&args, "--out").expect("--out");
            let bev = arg(&args, "--bev");
            let dump: Option<Box<dyn std::io::Read>> = match arg(&args, "--dump").as_deref() {
                None => None,
                Some("-") => Some(Box::new(std::io::stdin())),
                Some(p) => Some(Box::new(std::fs::File::open(p).expect("dump"))),
            };
            let t = std::time::Instant::now();
            let (mut ix, st) = index::build(bev.as_deref().map(Path::new), dump, &mut |m| eprintln!("{m}")).expect("build");
            ix.meta.built = arg(&args, "--stamp").unwrap_or_default();
            eprintln!("register streets {}, house numbers {} (+{} from OSM), OSM named {}, OSM street pieces joined {}, entries {}, words {}, postings {} ({:.1} s)",
                st.bev_streets, st.bev_numbers, st.osm_numbers, st.osm_named, st.osm_streets_merged, st.entries, st.words, ix.post.len(), t.elapsed().as_secs_f64());
            let tmp = format!("{out}.part");
            {
                let f = std::fs::File::create(&tmp).expect("create");
                let mut w = BufWriter::with_capacity(1 << 20, f);
                bincode::serialize_into(&mut w, &ix).expect("write");
                w.flush().expect("flush");
                w.get_ref().sync_all().expect("sync");
            }
            std::fs::rename(&tmp, &out).expect("rename");
            eprintln!("written {out} ({} MB)", std::fs::metadata(&out).map(|m| m.len() >> 20).unwrap_or(0));
        }
        "serve" => {
            let data = arg(&args, "--data").expect("--data");
            let listen = arg(&args, "--listen").unwrap_or_else(|| "127.0.0.1:8789".into());
            let threads: usize = arg(&args, "--threads").and_then(|t| t.parse().ok()).unwrap_or(4);
            serve::run(&data, &listen, threads);
        }
        "query" | "check" => {
            let data = arg(&args, "--data").expect("--data");
            let t = std::time::Instant::now();
            let l = match load(Path::new(&data)) { Ok(l) => l, Err(e) => { eprintln!("{e}"); std::process::exit(1) } };
            eprintln!("loaded in {:.2} s: {} entries, {} words, {} house numbers", t.elapsed().as_secs_f64(), l.ix.ents.len(), l.ix.dict.len(), l.ix.nums.len());
            if cmd == "check" {
                let mut bad = 0;
                if l.ix.ents.len() < 300_000 || l.ix.nums.len() < 1_500_000 { eprintln!("too small"); bad += 1; }
                for (q, lon, lat, want) in SMOKE {
                    let p = search::Params { q: q.into(), lon: Some(lon), lat: Some(lat), limit: 5, en: false, bbox: None };
                    let hits = search::search(&l, &p);
                    let first = hits.first().and_then(|h| l.ix.str(l.ix.ents[h.ent as usize].name)).unwrap_or("");
                    let ok = first.contains(want);
                    if !ok { bad += 1; }
                    println!("{} {q:?} -> {first:?}", if ok { "ok  " } else { "FAIL" });
                }
                std::process::exit(if bad > 0 { 1 } else { 0 });
            }
            let at = arg(&args, "--at").map(|s| s.split(',').map(|v| v.parse::<f64>().unwrap()).collect::<Vec<_>>());
            let skip = |a: &String| a == "--data" || a == "--at";
            let mut q = Vec::new();
            let mut i = 2;
            while i < args.len() { if skip(&args[i]) { i += 2; continue; } q.push(args[i].clone()); i += 1; }
            let p = search::Params { q: q.join(" "), lon: at.as_ref().map(|v| v[0]), lat: at.as_ref().map(|v| v[1]), limit: 10, en: false, bbox: None };
            let t = std::time::Instant::now();
            let hits = search::search(&l, &p);
            let took = t.elapsed();
            for h in &hits {
                let e = &l.ix.ents[h.ent as usize];
                let n = if h.num != index::NONE { l.ix.str(l.ix.nums[h.num as usize].s).unwrap_or("") } else { "" };
                println!("{:6.2} {:?} {} {} | {} {} {} | {}={}", h.score, e.kind, l.ix.str(e.name).unwrap_or(""), n, l.ix.str(e.postcode).unwrap_or(""),
                    l.ix.str(e.city).unwrap_or(""), l.ix.str(e.district).unwrap_or(""), l.ix.str(e.key).unwrap_or(""), l.ix.str(e.value).unwrap_or(""));
            }
            eprintln!("{} µs", took.as_micros());
        }
        _ => { eprintln!("geocoder build|serve|query|check (see the top of src/main.rs)"); std::process::exit(2); }
    }
}
