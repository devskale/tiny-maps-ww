// tiny maps, the launcher: a small window that runs the maps on this computer (the server compiled from
// local/serve.mjs, see server.rs), opens them in the default browser and sets how often the Öffis update.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod server;

use serde::{Deserialize, Serialize};
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant};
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
}

impl Default for Settings {
    fn default() -> Self {
        Settings { pace: Pace::Live, open_at_start: true }
    }
}

/// What the window shows.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct View {
    /// "starting", "running" or "failed"
    phase: &'static str,
    port: u16,
    /// "de" when the system speaks German, else "en"
    lang: &'static str,
    pace: Pace,
    open_at_start: bool,
    /// the map is open in the browser, or opens there once the server runs
    browser: bool,
    /// why it failed: "port" (no free pair) or "start" (the server itself did not start)
    failure: &'static str,
    /// the system's own error text
    system: String,
    /// counts every change: the window ignores a state older than the one it drew
    seq: u64,
}

struct Core {
    view: Mutex<View>,
    settings: Mutex<Settings>,
    settings_file: Option<PathBuf>,
    server: Mutex<Option<server::Running>>,
    jobs: Mutex<Sender<Option<u16>>>,
    /// the server ran once since the launch (the browser opens only then)
    started: AtomicBool,
    opened: AtomicBool,
    quitting: AtomicBool,
    /// the phase the window drew last (the smoke test waits for "running")
    drawn: Mutex<String>,
    smoke: bool,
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
        "world" => format!("http://localhost:{}", port + 1),
        _ => format!("http://localhost:{port}"),
    }
}

fn save(core: &Core) {
    let Some(file) = &core.settings_file else { return };
    let s = core.settings.lock().unwrap().clone();
    if let Some(dir) = file.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(json) = serde_json::to_string_pretty(&s) {
        let _ = std::fs::write(file, json);
    }
}

fn shutdown(core: &Core) {
    core.quitting.store(true, SeqCst);
    if let Some(run) = core.server.lock().unwrap().take() {
        run.stop();
    }
}

// one start at a time, on its own thread; wishes that pile up meanwhile count as one (the newest)
fn worker(app: AppHandle, jobs: Receiver<Option<u16>>) {
    while let Ok(mut prefer) = jobs.recv() {
        while let Ok(newer) = jobs.try_recv() {
            prefer = newer;
        }
        if app.state::<Core>().quitting.load(SeqCst) {
            return;
        }
        start(&app, prefer);
    }
}

/// Start the server on the first free pair (or on `prefer`, the pair it had, when it starts again with a new pace).
fn start(app: &AppHandle, prefer: Option<u16>) {
    let core = app.state::<Core>();
    update(app, |v| v.phase = "starting");
    if let Some(old) = core.server.lock().unwrap().take() {
        old.stop();
    }
    let (every, fresh) = core.settings.lock().unwrap().pace.seconds();
    let mut ports: Vec<u16> = prefer.into_iter().collect();
    ports.extend((server::FIRST_PORT..=server::LAST_PORT).step_by(2).filter(|p| Some(*p) != prefer));
    let sidecar = server::sidecar_path();
    let mut failure: (&'static str, String) = ("port", String::new());

    'ports: for port in ports {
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
        if let Err(e) = free {
            failure = ("port", e.to_string());
            continue;
        }
        if core.quitting.load(SeqCst) {
            return;
        }
        match server::spawn(&sidecar, port, every, fresh) {
            Ok(run) => *core.server.lock().unwrap() = Some(run),
            Err(e) => {
                failure = ("start", e.to_string());
                break;
            }
        }
        let until = Instant::now() + Duration::from_secs(30);
        loop {
            {
                let mut slot = core.server.lock().unwrap();
                let Some(run) = slot.as_mut() else { return };
                if run.exited() {
                    let (taken, line) = (run.port_taken(), run.last_line());
                    drop(slot.take());
                    if taken {
                        failure = ("port", line);
                        continue 'ports;
                    }
                    failure = ("start", line);
                    break 'ports;
                }
            }
            if server::answers(port) && server::answers(port + 1) {
                running(app, port);
                return;
            }
            if Instant::now() > until {
                drop(core.server.lock().unwrap().take());
                failure = ("start", String::new());
                break 'ports;
            }
            std::thread::sleep(Duration::from_millis(150));
        }
    }
    if core.quitting.load(SeqCst) {
        return;
    }
    update(app, |v| {
        v.phase = "failed";
        v.failure = failure.0;
        v.system = failure.1;
    });
}

fn running(app: &AppHandle, port: u16) {
    let core = app.state::<Core>();
    let launch = !core.started.swap(true, SeqCst);
    if launch && !core.smoke && core.settings.lock().unwrap().open_at_start {
        core.opened.store(true, SeqCst);
        let _ = app.opener().open_url(url(port, "austria"), None::<&str>);
    }
    update(app, |v| {
        v.phase = "running";
        v.port = port;
        v.system.clear();
    });
}

#[tauri::command]
fn view(core: State<Core>) -> View {
    core.view.lock().unwrap().clone()
}

#[tauri::command]
fn set_pace(app: AppHandle, pace: Pace) {
    change_pace(&app, pace);
}

fn change_pace(app: &AppHandle, pace: Pace) {
    let core = app.state::<Core>();
    {
        let mut s = core.settings.lock().unwrap();
        if s.pace == pace {
            return;
        }
        s.pace = pace;
    }
    save(&core);
    let (phase, port) = {
        let v = core.view.lock().unwrap();
        (v.phase, v.port)
    };
    update(app, |v| v.pace = pace);
    // the server reads the pace when it starts: start it again, on the same ports
    if phase != "failed" {
        let _ = core.jobs.lock().unwrap().send(Some(port));
    }
}

#[tauri::command]
fn set_open_at_start(app: AppHandle, core: State<Core>, on: bool) {
    core.settings.lock().unwrap().open_at_start = on;
    save(&core);
    update(&app, |v| v.open_at_start = on);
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

#[tauri::command]
fn retry(core: State<Core>) {
    let _ = core.jobs.lock().unwrap().send(None);
}

#[tauri::command]
fn quit(app: AppHandle, core: State<Core>) {
    shutdown(&core);
    app.exit(0);
}

#[tauri::command]
fn drawn(core: State<Core>, phase: String) {
    *core.drawn.lock().unwrap() = phase;
}

fn say(line: &str) {
    let mut out = std::io::stdout();
    let _ = writeln!(out, "{line}");
    let _ = out.flush();
}

/// TINY_MAPS_SMOKE=1: start, ask for Austria, Vienna and the world, check the window, stop, exit 0 or 1.
/// TINY_MAPS_SMOKE=hold: the same checks, then keep running (to test that killing the launcher ends the server).
fn smoke(app: AppHandle, hold: bool) {
    let core = app.state::<Core>();
    say(&format!("launcher pid {}", std::process::id()));
    let until = Instant::now() + Duration::from_secs(90);
    let v = loop {
        let v = core.view.lock().unwrap().clone();
        if v.phase != "starting" || Instant::now() > until {
            break v;
        }
        std::thread::sleep(Duration::from_millis(100));
    };
    if v.phase != "running" {
        say(&format!("FAILED: not running ({}, {}: {})", v.phase, v.failure, v.system));
        shutdown(&core);
        std::process::exit(1);
    }
    say(&format!("server on {} and {}", v.port, v.port + 1));
    let mut ok = true;
    for (name, port, path, mark) in [
        ("Austria", v.port, "/", "data-city=\"oesterreich\""),
        ("Vienna", v.port, "/wien", "data-city=\"wien\""),
        ("World", v.port + 1, "/", "data-city=\"welt\""),
    ] {
        match server::get(port, path, Duration::from_secs(20)) {
            Ok((200, body)) if String::from_utf8_lossy(&body).contains(mark) => {
                say(&format!("ok {name}: http://localhost:{port}{path} 200, {} bytes", body.len()))
            }
            Ok((status, body)) => {
                ok = false;
                say(&format!("FAILED {name}: http://localhost:{port}{path} {status}, {} bytes, no {mark}", body.len()));
            }
            Err(e) => {
                ok = false;
                say(&format!("FAILED {name}: http://localhost:{port}{path} {e}"));
            }
        }
    }
    let until = Instant::now() + Duration::from_secs(30);
    while core.drawn.lock().unwrap().as_str() != "running" && Instant::now() < until {
        std::thread::sleep(Duration::from_millis(100));
    }
    let drawn = core.drawn.lock().unwrap().clone();
    if drawn == "running" {
        say("ok window: shows the running state");
    } else {
        ok = false;
        say(&format!("FAILED window: drew {:?}", drawn));
    }
    // the pace reaches the server, and a new one starts it again on the same ports
    match server::pace(v.port) {
        Some((30, 10)) => say("ok pace Live: every 30 s, new vehicles after 10 s"),
        other => {
            ok = false;
            say(&format!("FAILED pace Live: {other:?}"));
        }
    }
    change_pace(&app, Pace::Normal);
    let until = Instant::now() + Duration::from_secs(60);
    let mut now = None;
    while Instant::now() < until {
        std::thread::sleep(Duration::from_millis(200));
        let phase = core.view.lock().unwrap().phase;
        now = server::pace(v.port);
        if phase == "running" && now == Some((60, 20)) {
            break;
        }
    }
    let port = core.view.lock().unwrap().port;
    if now == Some((60, 20)) && port == v.port {
        say(&format!("ok pace Normal: the server started again on {port}, every 60 s, new vehicles after 20 s"));
    } else {
        ok = false;
        say(&format!("FAILED pace Normal: {now:?} on {port}"));
    }
    if hold {
        say(if ok { "holding" } else { "holding, with failures" });
        return;
    }
    shutdown(&core);
    if server::get(v.port, "/", Duration::from_secs(2)).is_ok() || server::get(v.port + 1, "/", Duration::from_secs(2)).is_ok() {
        ok = false;
        say("FAILED stop: the server still answers");
    } else {
        say("ok stop: the server is gone");
    }
    say(if ok { "smoke test passed" } else { "smoke test FAILED" });
    std::process::exit(if ok { 0 } else { 1 });
}

fn main() {
    #[cfg(unix)]
    if let Some(sidecar) = std::env::var_os("TINY_MAPS_GUARD") {
        server::guard(sidecar);
    }
    let smoke_mode = match std::env::var("TINY_MAPS_SMOKE").unwrap_or_default().as_str() {
        "" | "0" => None,
        "hold" => Some(true),
        _ => Some(false),
    };
    let lang = if sys_locale::get_locale().is_some_and(|l| l.to_lowercase().starts_with("de")) { "de" } else { "en" };
    let (jobs, inbox) = channel::<Option<u16>>();

    let mut builder = tauri::Builder::default();
    if smoke_mode.is_none() {
        // a second double-click brings this window to the front and opens the map again, instead of a second launcher
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
            let (phase, port) = {
                let v = app.state::<Core>().view.lock().unwrap().clone();
                (v.phase, v.port)
            };
            if phase == "running" {
                let _ = app.opener().open_url(url(port, "austria"), None::<&str>);
            }
        }));
    }
    let app = builder
        .plugin(tauri_plugin_opener::init())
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
                failure: "port",
                system: String::new(),
                seq: 0,
            };
            app.manage(Core {
                view: Mutex::new(view),
                settings: Mutex::new(settings),
                settings_file,
                server: Mutex::new(None),
                jobs: Mutex::new(jobs.clone()),
                started: AtomicBool::new(false),
                opened: AtomicBool::new(false),
                quitting: AtomicBool::new(false),
                drawn: Mutex::new(String::new()),
                smoke: smoke_mode.is_some(),
            });
            let handle = app.handle().clone();
            std::thread::spawn(move || worker(handle, inbox));
            let _ = jobs.send(None);
            if let Some(hold) = smoke_mode {
                let handle = app.handle().clone();
                std::thread::spawn(move || smoke(handle, hold));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![view, set_pace, set_open_at_start, open_map, retry, quit, drawn])
        .build(tauri::generate_context!())
        .expect("tiny maps could not open its window");
    app.run(|app, event| {
        if let RunEvent::Exit = event {
            shutdown(&app.state::<Core>());
        }
    });
}
