// The service: Photon's /api for the API relay (relay/api.mjs asks it before komoot's Photon), /health and /metrics.
// Bound to 127.0.0.1 only; no question is logged (the relay's rule: no search text anywhere). The index is the file
// --data names, usually a link: when the link is pointed at another file (the update job's switch, or a rollback), the
// new index is loaded beside the old one and takes over when it is ready, without a restart.
//
// HTTP/1.1 by hand, GET only, keep-alive, each answer in one write with TCP_NODELAY: a library that wrote the head and
// the body apart made every answer wait 40 ms for the client's delayed ACK.
use crate::search::{self, Loaded, Params};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering::Relaxed};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

// upper bounds of the time buckets, in microseconds
const BUCKETS: [u64; 10] = [250, 500, 1_000, 2_000, 5_000, 10_000, 25_000, 50_000, 100_000, 250_000];
const MAX_CONNECTIONS: usize = 64;

struct Stats {
    requests: AtomicU64,
    answered: AtomicU64,
    empty: AtomicU64,
    abroad: AtomicU64,
    bad: AtomicU64,
    errors: AtomicU64,
    micros: AtomicU64,
    buckets: [AtomicU64; BUCKETS.len() + 1],
    recent: Mutex<Vec<u32>>,
    reloads: AtomicU64,
    reload_failed: AtomicU64,
    connections: AtomicUsize,
    refused: AtomicU64,
}

fn decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < b.len() => match std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()) {
                Some(v) => { out.push(v); i += 2; }
                None => out.push(b'%'),
            },
            c => out.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}
fn params(query: &str) -> Vec<(String, String)> {
    query.split('&').filter(|x| !x.is_empty()).map(|kv| {
        let (k, v) = kv.split_once('=').unwrap_or((kv, ""));
        (decode(k), decode(v))
    }).collect()
}

struct Answer { status: u16, ctype: &'static str, body: String, extra: String }
fn answer(status: u16, ctype: &'static str, body: String) -> Answer { Answer { status, ctype, body, extra: String::new() } }

struct Shared { current: RwLock<Arc<Loaded>>, stats: Stats, started: Instant }

fn handle(sh: &Shared, target: &str) -> Answer {
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    let st = &sh.stats;
    match path {
        "/api" | "/api/" => {
            st.requests.fetch_add(1, Relaxed);
            let ps = params(query);
            let get = |k: &str| ps.iter().find(|(x, _)| x == k).map(|(_, v)| v.as_str());
            let q: String = get("q").unwrap_or("").chars().take(200).collect();
            let f = |k: &str| get(k).and_then(|v| v.parse::<f64>().ok()).filter(|v| v.is_finite());
            let bbox = get("bbox").map(|b| b.split(',').filter_map(|v| v.parse::<f64>().ok()).collect::<Vec<_>>()).filter(|v| v.len() == 4).map(|v| [v[0], v[1], v[2], v[3]]);
            if q.trim().is_empty() { st.bad.fetch_add(1, Relaxed); return answer(400, "application/json", r#"{"message":"missing q"}"#.into()); }
            let p = Params { q, lon: f("lon"), lat: f("lat"), limit: get("limit").and_then(|v| v.parse().ok()).unwrap_or(10).clamp(1, 50), en: get("lang") == Some("en"), bbox };
            let l = sh.current.read().unwrap().clone();
            let t = Instant::now();
            let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| { let hits = search::search(&l, &p); (hits.len(), search::photon_json(&l, &hits, p.en), search::abroad(&l, &p.q, &hits)) }));
            let us = t.elapsed().as_micros() as u64;
            match res {
                Ok((n, body, ab)) => {
                    if ab { st.abroad.fetch_add(1, Relaxed); }
                    st.answered.fetch_add(1, Relaxed);
                    if n == 0 { st.empty.fetch_add(1, Relaxed); }
                    st.micros.fetch_add(us, Relaxed);
                    st.buckets[BUCKETS.iter().position(|&x| us <= x).unwrap_or(BUCKETS.len())].fetch_add(1, Relaxed);
                    { let mut r = st.recent.lock().unwrap(); if r.len() >= 1024 { r.remove(0); } r.push(us.min(u32::MAX as u64) as u32); }
                    // (a place beyond the border: the relay asks komoot for this one, see search::abroad)
                    Answer { status: 200, ctype: "application/json; charset=utf-8", body, extra: format!("X-Geocoder-Micros: {us}\r\n{}", if ab { "X-Geocoder-Abroad: 1\r\n" } else { "" }) }
                }
                Err(_) => { st.errors.fetch_add(1, Relaxed); eprintln!("geocoder: a search failed"); answer(500, "application/json", r#"{"message":"error"}"#.into()) }
            }
        }
        "/health" => {
            let l = sh.current.read().unwrap().clone();
            let mut r = st.recent.lock().unwrap().clone();
            r.sort_unstable();
            let pct = |p: f64| if r.is_empty() { 0.0 } else { r[((r.len() as f64 * p) as usize).min(r.len() - 1)] as f64 / 1000.0 };
            let age = SystemTime::now().duration_since(l.loaded_at).map(|d| d.as_secs()).unwrap_or(0);
            let body = serde_json::json!({
                "ok": true, "uptime": sh.started.elapsed().as_secs(),
                "index": { "file": l.source, "built": l.ix.meta.built, "register": l.ix.meta.bev_date, "osm": l.ix.meta.osm_date,
                           "entries": l.ix.ents.len(), "words": l.ix.dict.len(), "numbers": l.ix.nums.len(), "loadedSecondsAgo": age },
                "requests": st.requests.load(Relaxed), "answered": st.answered.load(Relaxed), "empty": st.empty.load(Relaxed), "abroad": st.abroad.load(Relaxed),
                "bad": st.bad.load(Relaxed), "errors": st.errors.load(Relaxed), "reloads": st.reloads.load(Relaxed),
                "reloadFailed": st.reload_failed.load(Relaxed), "connections": st.connections.load(Relaxed), "refused": st.refused.load(Relaxed),
                "ms": { "p50": pct(0.5), "p95": pct(0.95), "p99": pct(0.99), "of": r.len() },
            });
            answer(200, "application/json", body.to_string())
        }
        "/metrics" => {
            let l = sh.current.read().unwrap().clone();
            let mut m = String::new();
            let c = |m: &mut String, name: &str, help: &str, kind: &str, v: String| { m.push_str(&format!("# HELP {name} {help}\n# TYPE {name} {kind}\n{name} {v}\n")); };
            c(&mut m, "geocoder_requests_total", "Searches asked.", "counter", st.requests.load(Relaxed).to_string());
            c(&mut m, "geocoder_empty_total", "Searches answered with nothing found.", "counter", st.empty.load(Relaxed).to_string());
            c(&mut m, "geocoder_abroad_total", "Searches about a place beyond the border (the relay asks komoot).", "counter", st.abroad.load(Relaxed).to_string());
            c(&mut m, "geocoder_errors_total", "Searches that failed.", "counter", st.errors.load(Relaxed).to_string());
            c(&mut m, "geocoder_reload_failed_total", "New indexes that failed to load.", "counter", st.reload_failed.load(Relaxed).to_string());
            c(&mut m, "geocoder_index_entries", "Entries in the index in use.", "gauge", l.ix.ents.len().to_string());
            c(&mut m, "geocoder_index_numbers", "House numbers in the index in use.", "gauge", l.ix.nums.len().to_string());
            let loaded = l.loaded_at.duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
            c(&mut m, "geocoder_index_loaded_timestamp_seconds", "When the index in use was loaded.", "gauge", loaded.to_string());
            m.push_str("# HELP geocoder_search_seconds Time to answer a search, in this process.\n# TYPE geocoder_search_seconds histogram\n");
            let mut cum = 0;
            for (i, b) in BUCKETS.iter().enumerate() {
                cum += st.buckets[i].load(Relaxed);
                m.push_str(&format!("geocoder_search_seconds_bucket{{le=\"{}\"}} {cum}\n", *b as f64 / 1e6));
            }
            cum += st.buckets[BUCKETS.len()].load(Relaxed);
            m.push_str(&format!("geocoder_search_seconds_bucket{{le=\"+Inf\"}} {cum}\ngeocoder_search_seconds_sum {}\ngeocoder_search_seconds_count {cum}\n", st.micros.load(Relaxed) as f64 / 1e6));
            answer(200, "text/plain; version=0.0.4", m)
        }
        _ => answer(404, "application/json", r#"{"message":"not here"}"#.into()),
    }
}

fn reason(s: u16) -> &'static str { match s { 200 => "OK", 400 => "Bad Request", 404 => "Not Found", 405 => "Method Not Allowed", 431 => "Request Header Fields Too Large", _ => "Internal Server Error" } }

fn connection(sh: &Shared, stream: TcpStream) {
    let _ = stream.set_nodelay(true);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(30)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));
    let Ok(mut out) = stream.try_clone() else { return };
    let mut rd = BufReader::with_capacity(8192, stream);
    let mut line = String::new();
    loop {
        line.clear();
        match rd.read_line(&mut line) { Ok(0) | Err(_) => return, Ok(_) => {} }
        if line.trim().is_empty() { continue; }
        let mut parts = line.split_whitespace();
        let (method, target, version) = (parts.next().unwrap_or("").to_string(), parts.next().unwrap_or("").to_string(), parts.next().unwrap_or("").to_string());
        // the headers: only their size and Connection matter here
        let mut size = line.len();
        let mut close = version != "HTTP/1.1";
        let mut head = String::new();
        loop {
            head.clear();
            match rd.read_line(&mut head) { Ok(0) | Err(_) => return, Ok(_) => {} }
            size += head.len();
            if size > 16384 { let _ = out.write_all(b"HTTP/1.1 431 Request Header Fields Too Large\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"); return; }
            let h = head.trim_end();
            if h.is_empty() { break; }
            if let Some((k, v)) = h.split_once(':') {
                if k.eq_ignore_ascii_case("connection") { let v = v.trim().to_ascii_lowercase(); if v == "close" { close = true } else if v == "keep-alive" { close = false } }
                // (a body is never expected: a request with one is refused and the connection closed)
                if k.eq_ignore_ascii_case("content-length") && v.trim() != "0" { close = true; }
            }
        }
        let a = if method == "GET" || method == "HEAD" { handle(sh, &target) } else { answer(405, "text/plain", "GET only".into()) };
        let body = if method == "HEAD" { "" } else { a.body.as_str() };
        let msg = format!("HTTP/1.1 {} {}\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n{}Connection: {}\r\n\r\n{}",
            a.status, reason(a.status), a.ctype, a.body.len(), a.extra, if close { "close" } else { "keep-alive" }, body);
        if out.write_all(msg.as_bytes()).is_err() || close { return; }
    }
}

pub fn run(data: &str, listen: &str, _threads: usize) {
    let path = std::path::PathBuf::from(data);
    let t = Instant::now();
    let first = match crate::load(&path) { Ok(l) => l, Err(e) => { eprintln!("geocoder: cannot load the index: {e}"); std::process::exit(1) } };
    eprintln!("geocoder: index {} loaded in {:.2} s ({} entries, {} house numbers)", first.source, t.elapsed().as_secs_f64(), first.ix.ents.len(), first.ix.nums.len());
    let sh = Arc::new(Shared {
        current: RwLock::new(Arc::new(first)),
        started: Instant::now(),
        stats: Stats {
            requests: AtomicU64::new(0), answered: AtomicU64::new(0), empty: AtomicU64::new(0), abroad: AtomicU64::new(0), bad: AtomicU64::new(0),
            errors: AtomicU64::new(0), micros: AtomicU64::new(0), buckets: Default::default(), recent: Mutex::new(Vec::with_capacity(1024)),
            reloads: AtomicU64::new(0), reload_failed: AtomicU64::new(0), connections: AtomicUsize::new(0), refused: AtomicU64::new(0),
        },
    });

    // the link watched: a new target is loaded, then swapped in
    {
        let sh = sh.clone();
        // (a file is known by its path, inode and time: a slot written anew counts as new)
        let key = |p: &std::path::Path| -> Option<String> {
            use std::os::unix::fs::MetadataExt;
            let real = std::fs::canonicalize(p).ok()?;
            let m = std::fs::metadata(&real).ok()?;
            Some(format!("{}:{}:{}", real.display(), m.ino(), m.mtime()))
        };
        let mut loaded = key(&path).unwrap_or_default();
        std::thread::spawn(move || {
            let mut tried = String::new();
            loop {
                std::thread::sleep(Duration::from_secs(30));
                let Some(k) = key(&path) else { continue };
                if k == loaded || k == tried { continue; }
                tried = k.clone();
                let t = Instant::now();
                match crate::load(&path) {
                    Ok(l) => {
                        eprintln!("geocoder: switched to {} ({:.2} s)", l.source, t.elapsed().as_secs_f64());
                        *sh.current.write().unwrap() = Arc::new(l);
                        sh.stats.reloads.fetch_add(1, Relaxed);
                        loaded = k;
                        tried.clear();
                    }
                    Err(e) => { eprintln!("geocoder: kept the index in use, the new one failed: {e}"); sh.stats.reload_failed.fetch_add(1, Relaxed); }
                }
            }
        });
    }

    let listener = match TcpListener::bind(listen) { Ok(s) => s, Err(e) => { eprintln!("geocoder: cannot listen on {listen}: {e}"); std::process::exit(1) } };
    eprintln!("geocoder on http://{listen}");
    for stream in listener.incoming() {
        let Ok(stream) = stream else { continue };
        // one thread a connection (the relay keeps a few open), a cap on how many
        if sh.stats.connections.fetch_add(1, Relaxed) >= MAX_CONNECTIONS {
            sh.stats.connections.fetch_sub(1, Relaxed);
            sh.stats.refused.fetch_add(1, Relaxed);
            let mut s = stream;
            let _ = s.write_all(b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
            continue;
        }
        let mine = sh.clone();
        let spawned = std::thread::Builder::new().stack_size(512 * 1024).spawn(move || {
            connection(&mine, stream);
            mine.stats.connections.fetch_sub(1, Relaxed);
        });
        if spawned.is_err() { sh.stats.connections.fetch_sub(1, Relaxed); }
    }
}
