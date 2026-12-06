// tiny maps, the launcher: a small window that runs the maps on this computer (the server compiled from
// local/serve.mjs, see server.rs), opens them in the default browser and sets how often the Öffis update.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod server;
mod updates;

use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};
use tauri_plugin_opener::OpenerExt;

/// How often the open maps read the Öffis' live times, in seconds: LIVE_EVERY for the vehicles already on the map,
/// LIVE_FRESH for vehicles new in view (worker.js paced() tells every open tab with each answer).
#[derive(Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Pace {
    Live,
    Normal,
    Saver,
}

impl Pace {
    fn seconds(self) -> (u32, u32) {
        match self {
            Pace::Live => (30, 10),
            Pace::Normal => (60, 20),
            Pace::Saver => (120, 25),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Settings {
    pace: Pace,
    open_at_start: bool,
    /// ask the GitHub releases for a newer version at the start and every 6 hours (only in settings.json)
    auto_update: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings { pace: Pace::Live, open_at_start: true, auto_update: true }
    }
}

/// The languages of the map (site/i18n.js LANGS); the window has the same words in desktop/ui/i18n.
const LANGS: [&str; 51] = [
    "de", "en", "sq", "ar", "bn", "bg", "ca", "zh-CN", "zh-TW", "hr", "cs", "da", "nl", "et", "fil", "fi", "fr", "el", "he",
    "hi", "hu", "is", "id", "ga", "it", "ja", "ko", "lv", "lt", "ms", "no", "fa", "pl", "pt-BR", "pt", "ro", "ru", "sr",
    "si", "sk", "sl", "es-MX", "sw", "sv", "ta", "th", "tr", "uk", "ur", "uz", "vi",
];

/// A system language to one of ours, as site/i18n.js match() does: exact first, then by its first part
/// (de-AT is de, es-AR es-MX, nb no, zh-Hant zh-TW).
fn match_lang(tag: &str) -> Option<&'static str> {
    let t = tag.split(['.', '@']).next().unwrap_or("").to_lowercase().replace('_', "-");
    if let Some(l) = LANGS.iter().find(|l| l.to_lowercase() == t) {
        return Some(l);
    }
    if t.starts_with("zh-") && ["-tw", "-hk", "-mo", "-hant"].iter().any(|s| t.contains(s)) {
        return Some("zh-TW");
    }
    let base = t.split('-').next().unwrap_or("");
    let alias = match base {
        "zh" => Some("zh-CN"),
        "pt" => Some(if t == "pt" || t == "pt-pt" { "pt" } else { "pt-BR" }),
        "es" => Some("es-MX"),
        "nb" | "nn" => Some("no"),
        "tl" => Some("fil"),
        "iw" => Some("he"),
        "in" => Some("id"),
        _ => None,
    };
    alias.or_else(|| LANGS.iter().find(|l| **l == base).copied())
}

/// TINY_MAPS_LANG (for tests), else the first of the system's languages that the map speaks, else English.
fn system_lang() -> &'static str {
    if let Some(l) = std::env::var("TINY_MAPS_LANG").ok().as_deref().and_then(match_lang) {
        return l;
    }
    sys_locale::get_locales().find_map(|l| match_lang(&l)).unwrap_or("en")
}

/// Why the maps are not on the first pair: "taken" (another program), "blocked" (the system does not allow it) or
/// "own" (another tiny maps), and which port it was.
#[derive(Clone, Copy, PartialEq, Serialize)]
struct Moved {
    why: &'static str,
    port: u16,
}

/// What the window shows.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct View {
    /// "starting", "running" or "failed"
    phase: &'static str,
    port: u16,
    /// one of LANGS
    lang: &'static str,
    pace: Pace,
    open_at_start: bool,
    /// the map is open in the browser, or opens there once the server runs
    browser: bool,
    /// starting takes longer than usual (often the first start, while an antivirus program checks the server)
    slow: bool,
    /// the server had stopped by itself: "starting" it again, then "running" again
    recovering: bool,
    /// why the maps are not on 8787/8788
    moved: Option<Moved>,
    /// why it failed: "port" (no free pair), "start" (the server did not start), "slow" (it never answered),
    /// "stopped" (it stopped twice in a short time), "moved" (the app was moved while it ran)
    failure: &'static str,
    /// the failure came after the maps had run (the server stopped and did not come back)
    after_run: bool,
    /// the system's own error text
    system: String,
    /// the settings could not be saved (no write access to the config folder): they apply until quitting
    unsaved: bool,
    /// a newer version: there, loading, installing or failed (updates.rs)
    update: Option<updates::Line>,
    /// counts every change: the window ignores a state older than the one it drew
    seq: u64,
}

enum Job {
    /// start the server, on `prefer` if it can (the pair it had); `recover`: it had stopped by itself
    Start { prefer: Option<u16>, recover: bool },
}

struct Core {
    view: Mutex<View>,
    settings: Mutex<Settings>,
    settings_file: Option<PathBuf>,
    /// where the server is, found once at the start (the app may be moved while it runs)
    sidecar: PathBuf,
    server: Mutex<Option<server::Running>>,
    jobs: Mutex<Sender<Job>>,
    /// the server ran once since the launch (the browser opens only then)
    started: AtomicBool,
    opened: AtomicBool,
    quitting: AtomicBool,
    /// when the server last started again by itself: a second stop soon after shows the error instead
    recovered_at: Mutex<Option<Instant>>,
    /// what the window drew last: (phase, language, every text filled in); the smoke test waits for it
    drawn: Mutex<(String, String, bool)>,
    smoke: bool,
    /// the newest version found, for "Aktualisieren"
    pending: Mutex<Option<tauri_plugin_updater::Update>>,
    /// an update is loading or installing (one at a time)
    updating: AtomicBool,
    /// an update is being installed: no start of the map server, and no quitting halfway through
    installing: AtomicBool,
}

fn update(app: &AppHandle, f: impl FnOnce(&mut View)) {
    let core = app.state::<Core>();
    let v = {
        let mut v = core.view.lock().unwrap();
        f(&mut v);
        v.browser = core.opened.load(SeqCst) || (!core.started.load(SeqCst) && v.open_at_start);
        v.seq += 1;
        v.clone()
    };
    let _ = app.emit("view", v);
}

fn url(port: u16, map: &str) -> String {
    match map {
        "vienna" => format!("http://localhost:{port}/wien"),
        "world" => format!("http://localhost:{port}/welt"),
        _ => format!("http://localhost:{port}"),
    }
}

/// Written to a new file first, then put in place: a crash in between never leaves half a file.
fn save(app: &AppHandle) {
    let core = app.state::<Core>();
    let Some(file) = &core.settings_file else { return };
    let s = core.settings.lock().unwrap().clone();
    let ok = (|| -> std::io::Result<()> {
        if let Some(dir) = file.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let json = serde_json::to_string_pretty(&s).map_err(std::io::Error::other)?;
        let tmp = file.with_extension("json.new");
        std::fs::write(&tmp, json)?;
        std::fs::rename(&tmp, file)
    })()
    .is_ok();
    if core.view.lock().unwrap().unsaved != !ok {
        update(app, |v| v.unsaved = !ok);
    }
}

fn shutdown(core: &Core) -> bool {
    core.quitting.store(true, SeqCst);
    let run = core.server.lock().unwrap().take();
    run.map(|r| r.stop()).unwrap_or(true)
}

// one start at a time, on its own thread; wishes that pile up meanwhile count as one (the newest)
fn worker(app: AppHandle, jobs: Receiver<Job>) {
    while let Ok(mut job) = jobs.recv() {
        while let Ok(newer) = jobs.try_recv() {
            job = newer;
        }
        if app.state::<Core>().quitting.load(SeqCst) {
            return;
        }
        // (an install replaces the server: the update starts it again itself if the install fails)
        if app.state::<Core>().installing.load(SeqCst) {
            continue;
        }
        let Job::Start { prefer, recover } = job;
        start(&app, prefer, recover);
    }
}

fn fail(app: &AppHandle, failure: &'static str, system: String, after_run: bool) {
    if app.state::<Core>().quitting.load(SeqCst) {
        return;
    }
    update(app, |v| {
        v.phase = "failed";
        v.failure = failure;
        v.system = system;
        v.after_run = after_run;
        v.slow = false;
        v.recovering = false;
    });
}

/// Start the server on the first free pair (or on `prefer`, the pair it had).
fn start(app: &AppHandle, prefer: Option<u16>, recover: bool) {
    let core = app.state::<Core>();
    let (before_port, before_moved) = {
        let v = core.view.lock().unwrap();
        (v.port, v.moved)
    };
    update(app, |v| {
        v.phase = "starting";
        v.slow = false;
        v.recovering = recover;
    });
    // (taken out first: the lock is not held while it ends)
    let old = core.server.lock().unwrap().take();
    if let Some(old) = old {
        old.stop();
    }
    let sidecar = core.sidecar.clone();
    if !sidecar.is_file() {
        // it was there when the launcher started: the app was moved or replaced while it ran
        if core.started.load(SeqCst) || recover {
            return fail(app, "moved", String::new(), recover);
        }
        return fail(app, "start", format!("{} not found", sidecar.display()), false);
    }

    let mut ports: Vec<u16> = prefer.into_iter().collect();
    ports.extend((server::FIRST_PORT..=server::LAST_PORT).step_by(2).filter(|p| Some(*p) != prefer));
    let mut first_skip: Option<Moved> = None;
    let mut failure: (&'static str, String) = ("port", String::new());
    let mut i = 0;
    loop {
        let port = if i < ports.len() {
            ports[i]
        } else if i < ports.len() + 4 {
            // all of 8787 to 8806 taken: a pair the system says is free
            match server::any_free_pair() {
                Some(p) => p,
                None => break,
            }
        } else {
            break;
        };
        i += 1;
        if core.quitting.load(SeqCst) {
            return;
        }
        // the server that had these ports may need a moment to let go of them
        let mut free = server::probe(port);
        if Some(port) == prefer {
            for _ in 0..30 {
                if free.is_ok() {
                    break;
                }
                std::thread::sleep(Duration::from_millis(100));
                free = server::probe(port);
            }
        }
        if let Err(skip) = free {
            if first_skip.is_none() {
                let why = if !skip.in_use {
                    "blocked"
                } else if server::is_tiny_maps(skip.port) {
                    "own"
                } else {
                    "taken"
                };
                first_skip = Some(Moved { why, port: skip.port });
            }
            failure = ("port", skip.error.to_string());
            continue;
        }
        let (every, fresh) = core.settings.lock().unwrap().pace.seconds();
        match server::spawn(&sidecar, port, every, fresh) {
            Ok(mut run) => {
                // a pace chosen while it was being started
                let now = core.settings.lock().unwrap().pace.seconds();
                if now != (every, fresh) {
                    let _ = run.set_pace(now.0, now.1);
                }
                *core.server.lock().unwrap() = Some(run)
            }
            Err(e) => {
                let what = if sidecar.is_file() { "start" } else { "moved" };
                return fail(app, what, e.to_string(), recover);
            }
        }
        // the first start can be slow (an antivirus program checks the server first): wait while it lives
        let begun = Instant::now();
        let mut said_slow = false;
        loop {
            {
                let mut slot = core.server.lock().unwrap();
                let Some(run) = slot.as_mut() else { return };
                if run.exited() {
                    let (taken, line) = (run.port_taken(), run.last_line());
                    let gone = slot.take();
                    drop(slot);
                    drop(gone);
                    if taken {
                        if first_skip.is_none() {
                            first_skip = Some(Moved { why: "taken", port });
                        }
                        failure = ("port", line);
                        break;
                    }
                    return fail(app, "start", line, recover);
                }
            }
            if server::answers(port, Duration::from_secs(10)) && server::answers(port + 1, Duration::from_secs(10)) {
                let moved = if port == server::FIRST_PORT {
                    None
                } else {
                    first_skip.or(if port == before_port { before_moved } else { None })
                };
                running(app, port, moved, recover);
                return;
            }
            if !said_slow && begun.elapsed() > Duration::from_secs(8) {
                said_slow = true;
                update(app, |v| v.slow = true);
            }
            if begun.elapsed() > Duration::from_secs(180) {
                let late = core.server.lock().unwrap().take();
                drop(late);
                return fail(app, "slow", String::new(), recover);
            }
            std::thread::sleep(Duration::from_millis(150));
        }
    }
    fail(app, failure.0, failure.1, recover);
}

fn running(app: &AppHandle, port: u16, moved: Option<Moved>, recover: bool) {
    let core = app.state::<Core>();
    let launch = !core.started.swap(true, SeqCst);
    if launch && !core.smoke && core.settings.lock().unwrap().open_at_start {
        core.opened.store(true, SeqCst);
        let _ = app.opener().open_url(url(port, "austria"), None::<&str>);
    }
    update(app, |v| {
        v.phase = "running";
        v.port = port;
        v.moved = moved;
        v.slow = false;
        v.recovering = recover;
        v.after_run = false;
        v.system.clear();
    });
}

/// Watches the server while the maps run. Its process ending is a stop at once; not answering counts only after
/// three misses in a row, and never right after the computer slept (the clock jumps, the server needs a moment).
fn watchdog(app: AppHandle) {
    let core = app.state::<Core>();
    let mut misses = 0;
    let mut last_ask = Instant::now();
    loop {
        let wall = SystemTime::now();
        std::thread::sleep(Duration::from_secs(1));
        if core.quitting.load(SeqCst) {
            return;
        }
        let slept = SystemTime::now().duration_since(wall).map_or(true, |d| d > Duration::from_secs(10));
        if slept {
            misses = 0;
            last_ask = Instant::now();
            continue;
        }
        let (phase, port) = {
            let v = core.view.lock().unwrap();
            (v.phase, v.port)
        };
        if phase != "running" {
            misses = 0;
            continue;
        }
        let gone = match core.server.lock().unwrap().as_mut() {
            Some(run) => run.exited(),
            None => continue,
        };
        let mut stopped = gone;
        if !gone && last_ask.elapsed() >= Duration::from_secs(5) {
            last_ask = Instant::now();
            if server::answers(port, Duration::from_secs(5)) {
                misses = 0;
            } else {
                misses += 1;
                stopped = misses >= 3;
            }
        }
        if stopped {
            misses = 0;
            on_stopped(&app, port);
        }
    }
}

/// The server stopped while the maps ran (an antivirus program, a crash): started again once by itself, on the same
/// ports so open map tabs keep working; a second stop soon after shows the error with "Nochmal starten".
fn on_stopped(app: &AppHandle, port: u16) {
    let core = app.state::<Core>();
    let run = core.server.lock().unwrap().take();
    let line = run.map(|run| {
        let line = run.last_line();
        run.stop();
        line
    });
    if core.quitting.load(SeqCst) {
        return;
    }
    let mut at = core.recovered_at.lock().unwrap();
    if at.is_some_and(|t| t.elapsed() < Duration::from_secs(120)) {
        drop(at);
        return fail(app, "stopped", line.unwrap_or_default(), true);
    }
    *at = Some(Instant::now());
    drop(at);
    let _ = core.jobs.lock().unwrap().send(Job::Start { prefer: Some(port), recover: true });
}

#[tauri::command]
fn view(core: State<Core>) -> View {
    core.view.lock().unwrap().clone()
}

#[tauri::command]
fn set_pace(app: AppHandle, pace: Pace) {
    change_pace(&app, pace);
}

/// The running server takes the new pace at once (a line through its pipe): it keeps running, open maps keep their
/// server and read with the new pace from their next reading on.
fn change_pace(app: &AppHandle, pace: Pace) {
    let core = app.state::<Core>();
    {
        let mut s = core.settings.lock().unwrap();
        if s.pace == pace {
            return;
        }
        s.pace = pace;
    }
    update(app, |v| v.pace = pace);
    let (every, fresh) = pace.seconds();
    if let Some(run) = core.server.lock().unwrap().as_mut() {
        let _ = run.set_pace(every, fresh);
    }
    save(app);
}

#[tauri::command]
fn set_open_at_start(app: AppHandle, core: State<Core>, on: bool) {
    core.settings.lock().unwrap().open_at_start = on;
    update(&app, |v| v.open_at_start = on);
    save(&app);
}

#[tauri::command]
fn open_map(app: AppHandle, core: State<Core>, map: String) {
    let (phase, port) = {
        let v = core.view.lock().unwrap();
        (v.phase, v.port)
    };
    if phase == "running" {
        let _ = app.opener().open_url(url(port, &map), None::<&str>);
    }
}

/// "Nochmal starten": on the pair it had, so open map tabs find it again; one more stop is started again by itself.
#[tauri::command]
fn retry(core: State<Core>) {
    *core.recovered_at.lock().unwrap() = None;
    let port = core.view.lock().unwrap().port;
    let _ = core.jobs.lock().unwrap().send(Job::Start { prefer: Some(port), recover: false });
}

#[tauri::command]
fn quit(app: AppHandle, core: State<Core>) {
    // (an install writes the new version: quitting waits for it, the app starts again by itself)
    if core.installing.load(SeqCst) {
        return;
    }
    shutdown(&core);
    app.exit(0);
}

/// "Aktualisieren"
#[tauri::command]
fn update_now(app: AppHandle) {
    updates::start(app);
}

#[tauri::command]
fn ui_error(text: String) {
    eprintln!("window: {text}");
    say(&format!("window error: {text}"));
}

#[tauri::command]
fn drawn(core: State<Core>, phase: String, lang: String, filled: bool) {
    *core.drawn.lock().unwrap() = (phase, lang, filled);
}

pub(crate) fn say(line: &str) {
    let mut out = std::io::stdout();
    let _ = writeln!(out, "{line}");
    let _ = out.flush();
}

fn wait_for(secs: u64, mut ok: impl FnMut() -> bool) -> bool {
    let until = Instant::now() + Duration::from_secs(secs);
    while Instant::now() < until {
        if ok() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    ok()
}

/// TINY_MAPS_SMOKE=1: start, ask for Austria, Vienna and the world, check the window, change the pace, stop the server
/// from outside twice (it must come back once, then show the error), start again, quit; exit 0 or 1.
/// TINY_MAPS_SMOKE=hold: the first checks, then keep running (to test that killing the launcher ends the server).
/// TINY_MAPS_SMOKE=hold-failed: the same up to the error after the second stop, then keep running (for a picture).
/// TINY_MAPS_SMOKE=update: start, ask the update endpoint and install what it offers as the click would; the new
/// version starts again with the same variable, finds nothing newer and exits 0 (for the end-to-end test of updates).
#[derive(Clone, Copy, PartialEq)]
enum Smoke {
    Full,
    Hold,
    HoldFailed,
    Update,
}

fn smoke(app: AppHandle, mode: Smoke) {
    let core = app.state::<Core>();
    say(&format!("launcher pid {}", std::process::id()));
    let ok = std::cell::Cell::new(true);
    let check = |good: bool, line: String| {
        say(&format!("{} {line}", if good { "ok" } else { "FAILED" }));
        ok.set(ok.get() && good);
    };
    let phase = || core.view.lock().unwrap().phase;
    let pid = || core.server.lock().unwrap().as_ref().map(|r| r.pid());

    wait_for(200, || phase() != "starting");
    let v = core.view.lock().unwrap().clone();
    if v.phase != "running" {
        say(&format!("FAILED: not running ({}, {}: {})", v.phase, v.failure, v.system));
        shutdown(&core);
        std::process::exit(1);
    }
    say(&format!("server on {} and {}", v.port, v.port + 1));
    // why it is not on 8787/8788, as the window says it
    match v.moved {
        Some(m) => say(&format!("moved: port {} {}", m.port, m.why)),
        None => say("moved: no"),
    }
    for (name, port, path, mark) in [
        // (the world is the start page since 2026-12-06; Austria is one of its islands, /welt only moves on to /)
        ("World", v.port, "/", "data-city=\"welt\""),
        ("Austria", v.port, "/oesterreich", "data-land=\"AUT\""),
        ("Vienna", v.port, "/wien", "data-city=\"wien\""),
    ] {
        match server::get(port, path, Duration::from_secs(20)) {
            Ok((200, body)) if String::from_utf8_lossy(&body).contains(mark) => {
                check(true, format!("{name}: http://localhost:{port}{path} 200, {} bytes", body.len()))
            }
            Ok((status, body)) => check(false, format!("{name}: http://localhost:{port}{path} {status}, {} bytes, no {mark}", body.len())),
            Err(e) => check(false, format!("{name}: http://localhost:{port}{path} {e}")),
        }
    }

    // only this computer can reach it: nothing listens on the computer's network address (no firewall question)
    let lan = std::net::UdpSocket::bind("0.0.0.0:0").and_then(|s| s.connect("192.0.2.1:9").and(s.local_addr()));
    match lan {
        Ok(a) if !a.ip().is_loopback() && !a.ip().is_unspecified() => {
            let reach = std::net::TcpStream::connect_timeout(&std::net::SocketAddr::new(a.ip(), v.port), Duration::from_secs(2));
            check(reach.is_err(), format!("listens on 127.0.0.1 only: {}:{} {}", a.ip(), v.port, if reach.is_err() { "refused" } else { "ANSWERS" }));
        }
        _ => say("(no network address to check 127.0.0.1-only against)"),
    }

    if mode == Smoke::Update {
        return smoke_update(&app);
    }

    let filled = wait_for(30, || {
        let d = core.drawn.lock().unwrap();
        d.0 == "running" && d.1 == v.lang && d.2
    });
    let d = core.drawn.lock().unwrap().clone();
    check(filled, format!("window: shows the running state in {} ({d:?})", v.lang));

    // the pace reaches the running server through its pipe: same process, same ports
    check(server::pace(v.port) == Some((30, 10)), format!("pace Live: {:?}", server::pace(v.port)));
    let before = pid();
    change_pace(&app, Pace::Normal);
    let paced = wait_for(10, || server::pace(v.port) == Some((60, 20)));
    let same = pid() == before && phase() == "running" && core.view.lock().unwrap().port == v.port;
    check(paced && same, format!("pace Normal without a restart: {:?}, server {:?} then {:?}", server::pace(v.port), before, pid()));

    if mode == Smoke::Hold {
        say(if ok.get() { "holding" } else { "holding, with failures" });
        return;
    }

    // stopped from outside (as an antivirus program might): it comes back by itself on the same ports
    if let Some(run) = core.server.lock().unwrap().as_mut() {
        run.kill();
    }
    let back = wait_for(60, || {
        let v2 = core.view.lock().unwrap();
        v2.phase == "running" && v2.recovering && pid() != before
    });
    let v2 = core.view.lock().unwrap().clone();
    check(
        back && v2.port == v.port && server::answers(v.port, Duration::from_secs(5)) && server::pace(v.port) == Some((60, 20)),
        format!("stopped once: started again by itself on {} ({}), pace kept", v2.port, v2.phase),
    );
    // stopped again soon after: the error, with "Nochmal starten"
    if let Some(run) = core.server.lock().unwrap().as_mut() {
        run.kill();
    }
    let failed = wait_for(30, || phase() == "failed");
    let v3 = core.view.lock().unwrap().clone();
    check(failed && v3.failure == "stopped" && v3.after_run, format!("stopped twice: shows the error ({}, {})", v3.phase, v3.failure));
    let drew = wait_for(10, || core.drawn.lock().unwrap().0 == "failed");
    check(drew, "window: shows the error state".into());
    if mode == Smoke::HoldFailed {
        say(if ok.get() { "holding" } else { "holding, with failures" });
        return;
    }
    retry(app.state::<Core>());
    let again = wait_for(60, || phase() == "running");
    check(again && core.view.lock().unwrap().port == v.port, "Nochmal starten: running again on the same ports".into());

    let by_itself = shutdown(&core);
    check(by_itself, "stop: the server ended by itself when its pipe closed".into());
    let gone = server::get(v.port, "/", Duration::from_secs(2)).is_err() && server::get(v.port + 1, "/", Duration::from_secs(2)).is_err();
    check(gone, "stop: the server is gone".into());
    say(if ok.get() { "smoke test passed" } else { "smoke test FAILED" });
    std::process::exit(if ok.get() { 0 } else { 1 });
}

fn smoke_update(app: &AppHandle) {
    let core = app.state::<Core>();
    let this = app.package_info().version.to_string();
    let Some(newer) = updates::check(app) else {
        say(&format!("update: nothing newer than {this}"));
        shutdown(&core);
        std::process::exit(0);
    };
    let shown = wait_for(10, || core.drawn.lock().unwrap().0 == "running");
    say(&format!("update: {this} found {newer} (window drawn: {shown}), installing"));
    updates::start(app.clone());
    // (a success restarts the app before this ends)
    let failed = wait_for(300, || core.view.lock().unwrap().update.as_ref().is_some_and(|u| u.state == "failed"));
    say(if failed { "update: FAILED" } else { "update: FAILED, no restart after 5 minutes" });
    shutdown(&core);
    std::process::exit(1);
}

fn main() {
    let smoke_mode = match std::env::var("TINY_MAPS_SMOKE").unwrap_or_default().as_str() {
        "" | "0" => None,
        "hold" => Some(Smoke::Hold),
        "hold-failed" => Some(Smoke::HoldFailed),
        "update" => Some(Smoke::Update),
        _ => Some(Smoke::Full),
    };
    let lang = system_lang();
    let (jobs, inbox) = channel::<Job>();

    let mut builder = tauri::Builder::default();
    if smoke_mode.is_none() {
        // a second double-click brings this window to the front instead of a second launcher, and opens the map only
        // when "Karte beim Start öffnen" is on
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
            let core = app.state::<Core>();
            let (phase, port) = {
                let v = core.view.lock().unwrap();
                (v.phase, v.port)
            };
            if phase == "running" && core.settings.lock().unwrap().open_at_start {
                let _ = app.opener().open_url(url(port, "austria"), None::<&str>);
            }
        }));
    }
    let app = builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(move |app| {
            // the smoke test neither reads nor writes the person's settings and never opens a browser
            let settings_file = if smoke_mode.is_some() {
                None
            } else {
                app.path().app_config_dir().ok().map(|d| d.join("settings.json"))
            };
            let settings: Settings = settings_file
                .as_ref()
                .and_then(|f| std::fs::read_to_string(f).ok())
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default();
            let view = View {
                phase: "starting",
                port: server::FIRST_PORT,
                lang,
                pace: settings.pace,
                open_at_start: settings.open_at_start,
                browser: settings.open_at_start,
                slow: false,
                recovering: false,
                moved: None,
                failure: "port",
                after_run: false,
                system: String::new(),
                unsaved: false,
                update: None,
                seq: 0,
            };
            app.manage(Core {
                view: Mutex::new(view),
                settings: Mutex::new(settings),
                settings_file,
                sidecar: server::sidecar_path(),
                server: Mutex::new(None),
                jobs: Mutex::new(jobs.clone()),
                started: AtomicBool::new(false),
                opened: AtomicBool::new(false),
                quitting: AtomicBool::new(false),
                recovered_at: Mutex::new(None),
                drawn: Mutex::new((String::new(), String::new(), false)),
                smoke: smoke_mode.is_some(),
                pending: Mutex::new(None),
                updating: AtomicBool::new(false),
                installing: AtomicBool::new(false),
            });
            let handle = app.handle().clone();
            std::thread::spawn(move || worker(handle, inbox));
            let handle = app.handle().clone();
            std::thread::spawn(move || watchdog(handle));
            let _ = jobs.send(Job::Start { prefer: None, recover: false });
            // (the smoke tests never ask GitHub; TINY_MAPS_SMOKE=update asks once, itself)
            if smoke_mode.is_none() {
                let handle = app.handle().clone();
                std::thread::spawn(move || updates::checks(handle));
            }
            if let Some(mode) = smoke_mode {
                let handle = app.handle().clone();
                std::thread::spawn(move || smoke(handle, mode));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![view, set_pace, set_open_at_start, open_map, retry, quit, update_now, drawn, ui_error])
        .build(tauri::generate_context!())
        .expect("tiny maps could not open its window");
    app.run(|app, event| match event {
        // (closing the window while an update is written waits for it: the app starts again by itself)
        RunEvent::WindowEvent { event: tauri::WindowEvent::CloseRequested { api, .. }, .. }
            if app.state::<Core>().installing.load(SeqCst) =>
        {
            api.prevent_close();
        }
        RunEvent::Exit => {
            shutdown(&app.state::<Core>());
        }
        _ => {}
    });
}
