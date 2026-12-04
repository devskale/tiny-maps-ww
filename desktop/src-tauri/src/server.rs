//! The map server: local/serve.mjs compiled with Deno, bundled by Tauri as the sidecar `tiny-maps-server`
//! (externalBin), and started here with PORT, NO_BROWSER, LIVE_EVERY and LIVE_FRESH.
//!
//! It never outlives the launcher, also when the launcher crashes or is killed. Tauri itself only ends sidecars
//! when the app quits normally, so this file does it with what each system offers:
//! - Windows: every server goes into a job object that kills its processes when the last handle to it closes. The
//!   launcher holds that handle until it ends, and the system closes it however it ends.
//! - macOS and Linux: the server runs under a small guard, this same program started with TINY_MAPS_GUARD. The guard
//!   stops the server when its stdin closes (the launcher closes it to stop the server, and the system closes it
//!   when the launcher ends in any way) or when its parent changes. On Linux the server also gets PR_SET_PDEATHSIG,
//!   for the case that the guard itself is killed.

use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;
#[cfg(unix)]
use std::time::Instant;

/// Austria on the first port of a pair, the world on the one above: 8787/8788, then 8789/8790 ... 8805/8806.
pub const FIRST_PORT: u16 = 8787;
pub const LAST_PORT: u16 = 8805;

/// Tauri puts the sidecar next to the app's own binary, without the target triple.
pub fn sidecar_path() -> PathBuf {
    let exe = std::env::current_exe().unwrap_or_default();
    let dir = exe.parent().map(Path::to_path_buf).unwrap_or_default();
    dir.join(if cfg!(windows) { "tiny-maps-server.exe" } else { "tiny-maps-server" })
}

/// Whether this computer lets a server listen on the pair: the error is the system's own words.
pub fn probe(port: u16) -> io::Result<()> {
    let a = TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], port)))?;
    let b = TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], port + 1)))?;
    drop((a, b));
    Ok(())
}

/// One plain HTTP/1.0 request (no chunks, the server closes when done), with the Host serve.mjs accepts.
pub fn get(port: u16, path: &str, timeout: Duration) -> io::Result<(u16, Vec<u8>)> {
    let mut s = TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], port)), Duration::from_millis(500))?;
    s.set_read_timeout(Some(timeout))?;
    s.set_write_timeout(Some(timeout))?;
    write!(s, "GET {path} HTTP/1.0\r\nHost: localhost:{port}\r\nUser-Agent: tiny-maps-launcher\r\nAccept: text/html\r\n\r\n")?;
    let mut all = Vec::new();
    s.read_to_end(&mut all)?;
    let end = all.windows(4).position(|w| w == b"\r\n\r\n").ok_or_else(|| io::Error::other("no HTTP answer"))?;
    let head = String::from_utf8_lossy(&all[..end]);
    let status = head.split_whitespace().nth(1).and_then(|s| s.parse().ok()).ok_or_else(|| io::Error::other("no HTTP status"))?;
    Ok((status, all[end + 4..].to_vec()))
}

pub fn answers(port: u16) -> bool {
    matches!(get(port, "/", Duration::from_secs(10)), Ok((200, _)))
}

/// The pace the server runs with, as worker.js paced() tells the open maps with every /api/live2 answer (asked
/// without stops it answers 400 at once, without asking the Wiener Linien): (LIVE_EVERY, LIVE_FRESH).
pub fn pace(port: u16) -> Option<(u32, u32)> {
    let mut s = TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], port)), Duration::from_millis(500)).ok()?;
    s.set_read_timeout(Some(Duration::from_secs(10))).ok()?;
    write!(s, "GET /api/live2 HTTP/1.0\r\nHost: localhost:{port}\r\nUser-Agent: tiny-maps-launcher\r\n\r\n").ok()?;
    let mut all = Vec::new();
    s.read_to_end(&mut all).ok()?;
    let text = String::from_utf8_lossy(&all).to_lowercase();
    let header = |name: &str| text.lines().find_map(|l| l.strip_prefix(name)).and_then(|v| v.trim().parse().ok());
    Some((header("x-live-every:")?, header("x-live-fresh:")?))
}

pub struct Running {
    /// the guard (macOS, Linux) or the server itself (Windows)
    child: Child,
    #[cfg(unix)]
    guard_in: Option<std::process::ChildStdin>,
    #[cfg(unix)]
    server_pid: Option<i32>,
    /// what the server wrote to stderr, the last lines
    log: Arc<Mutex<Vec<String>>>,
}

pub fn spawn(sidecar: &Path, port: u16, every: u32, fresh: u32) -> io::Result<Running> {
    if !sidecar.is_file() {
        return Err(io::Error::new(io::ErrorKind::NotFound, format!("{} not found", sidecar.display())));
    }
    #[cfg(unix)]
    let mut cmd = {
        let mut c = Command::new(std::env::current_exe()?);
        c.env("TINY_MAPS_GUARD", sidecar).stdin(Stdio::piped()).stdout(Stdio::piped());
        c
    };
    #[cfg(windows)]
    let mut cmd = {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let mut c = Command::new(sidecar);
        c.creation_flags(CREATE_NO_WINDOW).stdin(Stdio::null()).stdout(Stdio::null());
        c
    };
    cmd.env("PORT", port.to_string())
        .env("NO_BROWSER", "1")
        .env("LIVE_EVERY", every.to_string())
        .env("LIVE_FRESH", fresh.to_string())
        .stderr(Stdio::piped());
    #[cfg_attr(windows, allow(unused_mut))]
    let mut child = cmd.spawn()?;
    #[cfg(windows)]
    if let Err(e) = job::assign(&child) {
        let _ = child.kill();
        let _ = child.wait();
        return Err(e);
    }

    // read stderr all the time: a full pipe would stop the server
    let log = Arc::new(Mutex::new(Vec::new()));
    if let Some(err) = child.stderr.take() {
        let log = log.clone();
        std::thread::spawn(move || {
            for line in BufReader::new(err).lines().map_while(Result::ok) {
                let mut l = log.lock().unwrap();
                l.push(line);
                if l.len() > 20 {
                    l.remove(0);
                }
            }
        });
    }

    #[cfg(unix)]
    {
        // the guard's first line is the server's process id
        let mut server_pid = None;
        if let Some(out) = child.stdout.take() {
            let mut line = String::new();
            let _ = BufReader::new(out).read_line(&mut line);
            server_pid = line.trim().parse().ok();
        }
        let guard_in = child.stdin.take();
        Ok(Running { child, guard_in, server_pid, log })
    }
    #[cfg(windows)]
    Ok(Running { child, log })
}

impl Running {
    pub fn exited(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(Some(_)))
    }

    /// serve.mjs says so in both languages when a port of the pair is taken
    pub fn port_taken(&self) -> bool {
        self.log.lock().unwrap().iter().any(|l| l.contains("schon belegt") || l.contains("is taken"))
    }

    /// The last thing the server said: on a taken port the system's own error text.
    pub fn last_line(&self) -> String {
        self.log.lock().unwrap().iter().rev().map(|l| l.trim()).find(|l| !l.is_empty()).unwrap_or_default().to_string()
    }

    pub fn stop(self) {
        drop(self)
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        #[cfg(unix)]
        {
            // closing the guard's stdin asks it to stop the server; it ends when the server has
            drop(self.guard_in.take());
            let until = Instant::now() + Duration::from_secs(4);
            while Instant::now() < until {
                if let Ok(Some(_)) = self.child.try_wait() {
                    return;
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            if let Some(pid) = self.server_pid {
                unsafe { libc::kill(pid, libc::SIGKILL) };
            }
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// The guard (macOS, Linux): starts the server, prints its process id and stops it when the launcher is gone.
#[cfg(unix)]
pub fn guard(sidecar: std::ffi::OsString) -> ! {
    use std::sync::atomic::{AtomicBool, Ordering};
    static STOP: AtomicBool = AtomicBool::new(false);
    extern "C" fn on_signal(_: libc::c_int) {
        STOP.store(true, Ordering::SeqCst);
    }
    unsafe {
        for s in [libc::SIGTERM, libc::SIGINT, libc::SIGHUP] {
            libc::signal(s, on_signal as *const () as libc::sighandler_t);
        }
    }
    let parent = unsafe { libc::getppid() };

    let mut cmd = Command::new(&sidecar);
    cmd.env_remove("TINY_MAPS_GUARD").stdin(Stdio::null()).stdout(Stdio::null());
    #[cfg(target_os = "linux")]
    unsafe {
        use std::os::unix::process::CommandExt;
        cmd.pre_exec(|| {
            libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL);
            Ok(())
        });
    }
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(2);
        }
    };
    let mut out = io::stdout();
    let _ = writeln!(out, "{}", child.id());
    let _ = out.flush();

    std::thread::spawn(|| {
        let mut buf = [0u8; 64];
        let mut input = io::stdin();
        while let Ok(n) = input.read(&mut buf) {
            if n == 0 {
                break;
            }
        }
        STOP.store(true, Ordering::SeqCst);
    });

    loop {
        if let Ok(Some(status)) = child.try_wait() {
            std::process::exit(status.code().unwrap_or(1));
        }
        if STOP.load(Ordering::SeqCst) || unsafe { libc::getppid() } != parent {
            unsafe { libc::kill(child.id() as i32, libc::SIGTERM) };
            let until = Instant::now() + Duration::from_secs(2);
            while Instant::now() < until {
                if let Ok(Some(_)) = child.try_wait() {
                    std::process::exit(0);
                }
                std::thread::sleep(Duration::from_millis(20));
            }
            let _ = child.kill();
            let _ = child.wait();
            std::process::exit(0);
        }
        std::thread::sleep(Duration::from_millis(100));
    }
}

#[cfg(windows)]
mod job {
    use std::io;
    use std::os::windows::io::AsRawHandle;
    use std::process::Child;
    use std::sync::OnceLock;
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    // the handle stays open for as long as the launcher runs, on purpose: the system closes it when the launcher ends
    static JOB: OnceLock<usize> = OnceLock::new();

    fn job() -> io::Result<*mut core::ffi::c_void> {
        let h = *JOB.get_or_init(|| unsafe {
            let h = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if h.is_null() {
                return 0;
            }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let ok = SetInformationJobObject(
                h,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const core::ffi::c_void,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            if ok == 0 {
                return 0;
            }
            h as usize
        });
        if h == 0 {
            Err(io::Error::last_os_error())
        } else {
            Ok(h as *mut core::ffi::c_void)
        }
    }

    pub fn assign(child: &Child) -> io::Result<()> {
        let job = job()?;
        if unsafe { AssignProcessToJobObject(job, child.as_raw_handle() as _) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok(())
    }
}
