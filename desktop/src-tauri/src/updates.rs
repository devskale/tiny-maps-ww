//! Updates from the GitHub releases (tauri-plugin-updater): latest.json of the newest release names the installer
//! for each system and its signature, made with the project's key (plugins.updater in tauri.conf.json). The launcher
//! asks a few seconds after the start and then every 6 hours while it is open; a newer version shows a line with
//! "Aktualisieren" in the window's footer. Nothing found, no internet: nothing is shown.
//!
//! The click downloads it while the maps keep running, then stops the map server (the installer replaces it), installs
//! and starts the launcher again. A failed download or install says so in one line, starts the server again on the
//! same ports and offers the button again. On Windows the plugin hands over to the setup (passive: a small progress
//! window, no questions), which ends the launcher and starts the new one itself.

use crate::{say, update, Core, Job};
use serde::Serialize;
use std::sync::atomic::Ordering::SeqCst;
use std::time::{Duration, SystemTime};
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

/// What the footer shows about an update.
#[derive(Clone, PartialEq, Serialize)]
pub struct Line {
    /// "available", "loading", "installing" or "failed"
    pub state: &'static str,
    pub version: String,
    /// while loading, when the size is known: 0 to 100
    pub percent: Option<u8>,
}

const EVERY: Duration = Duration::from_secs(6 * 60 * 60);

/// Asks at the start and every 6 hours, by the wall clock (a computer that slept through it asks when it wakes).
pub fn checks(app: AppHandle) {
    // (the map server starts first)
    std::thread::sleep(Duration::from_secs(5));
    let mut last: Option<SystemTime> = None;
    loop {
        let core = app.state::<Core>();
        if core.quitting.load(SeqCst) {
            return;
        }
        let due = last.is_none_or(|t| SystemTime::now().duration_since(t).map_or(true, |d| d >= EVERY));
        if due && core.settings.lock().unwrap().auto_update && !core.updating.load(SeqCst) {
            last = Some(SystemTime::now());
            check(&app);
        }
        std::thread::sleep(Duration::from_secs(60));
    }
}

/// One question to the release: the newer version, if there is one (and it is shown). Errors (no internet, GitHub
/// not answering, a release without this system) stay out of the window.
pub fn check(app: &AppHandle) -> Option<String> {
    let found = match app.updater() {
        Ok(updater) => tauri::async_runtime::block_on(updater.check()),
        Err(e) => Err(e),
    };
    let found = found.unwrap_or_else(|e| {
        eprintln!("update check: {e}");
        None
    })?;
    let core = app.state::<Core>();
    if core.updating.load(SeqCst) {
        return None;
    }
    let version = found.version.clone();
    *core.pending.lock().unwrap() = Some(found);
    let line = Line { state: "available", version: version.clone(), percent: None };
    if core.view.lock().unwrap().update.as_ref() != Some(&line) {
        update(app, |v| v.update = Some(line));
    }
    Some(version)
}

/// "Aktualisieren": once at a time, on its own thread.
pub fn start(app: AppHandle) {
    let core = app.state::<Core>();
    let Some(found) = core.pending.lock().unwrap().clone() else { return };
    if core.updating.swap(true, SeqCst) {
        return;
    }
    std::thread::spawn(move || install(&app, found));
}

fn install(app: &AppHandle, found: Update) {
    let core = app.state::<Core>();
    let version = found.version.clone();
    let line = |state, percent| Some(Line { state, version: version.clone(), percent });
    update(app, |v| v.update = line("loading", Some(0)));

    // the maps keep running while it loads (and the watchdog may start a stopped server again meanwhile)
    let (mut got, mut shown) = (0u64, Some(0u8));
    let loaded = tauri::async_runtime::block_on(found.download(
        |chunk, total| {
            got += chunk as u64;
            // (a new state only when the whole percent changes; without a size once, without a percentage)
            let percent = total.filter(|t| *t > 0).map(|t| (got * 100 / t).min(100) as u8);
            if percent != shown {
                shown = percent;
                update(app, |v| v.update = line("loading", percent));
            }
        },
        || {},
    ));
    let bytes = match loaded {
        Ok(bytes) => bytes,
        Err(e) => return failed(app, &version, e.to_string(), None),
    };

    // the installer replaces the map server too: it ends first (cleanly, through its pipe); the watchdog leaves an
    // empty slot alone, no start runs and quitting waits while `installing` is set
    core.installing.store(true, SeqCst);
    update(app, |v| v.update = line("installing", None));
    let port = core.view.lock().unwrap().port;
    let running = core.server.lock().unwrap().take();
    let had_server = running.is_some();
    if let Some(run) = running {
        run.stop();
    }
    // (Windows: the setup takes over here, this process ends and the setup starts the new version)
    match found.install(&bytes) {
        Ok(()) => {
            say(&format!("update: {version} installed, starting again"));
            core.installing.store(false, SeqCst);
            app.request_restart();
        }
        Err(e) => failed(app, &version, e.to_string(), had_server.then_some(port)),
    }
}

/// One short line and the button again; the map server comes back on its ports if it was stopped for the install.
fn failed(app: &AppHandle, version: &str, error: String, restart_on: Option<u16>) {
    eprintln!("update {version}: {error}");
    say(&format!("update failed: {error}"));
    let core = app.state::<Core>();
    core.installing.store(false, SeqCst);
    core.updating.store(false, SeqCst);
    update(app, |v| v.update = Some(Line { state: "failed", version: version.to_string(), percent: None }));
    if let Some(port) = restart_on {
        let _ = core.jobs.lock().unwrap().send(Job::Start { prefer: Some(port), recover: false });
    }
}
