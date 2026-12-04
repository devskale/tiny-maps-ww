//! The map server: local/serve.mjs compiled with Deno, bundled by Tauri as the sidecar `tiny-maps-server`
//! (externalBin), and started here with PORT, NO_BROWSER, LIVE_EVERY, LIVE_FRESH and TINY_MAPS_LAUNCHER.
//!
//! It never outlives the launcher, also when the launcher crashes or is killed: its stdin is a pipe that only the
//! launcher holds. The system closes that pipe however the launcher ends, and serve.mjs ends as soon as it reads the
//! end of it, on every system. The same pipe carries a new pace ("pace 60 20"), so the server never has to start
//! again for it. On Windows every server also goes into a job object that the system closes with the launcher.
//!
//! The server listens on 127.0.0.1 only (serve.mjs), so no firewall asks about it.

use std::io::{self, BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Austria on the first port of a pair, the world on the one above: 8787/8788, then 8789/8790 ... 8805/8806; when
/// all of these are taken, pairs the system says are free.
pub const FIRST_PORT: u16 = 8787;
pub const LAST_PORT: u16 = 8805;

/// Tauri puts the sidecar next to the app's own binary, without the target triple.
pub fn sidecar_path() -> PathBuf {
    let exe = std::env::current_exe().unwrap_or_default();
    let dir = exe.parent().map(Path::to_path_buf).unwrap_or_default();
    dir.join(if cfg!(windows) { "tiny-maps-server.exe" } else { "tiny-maps-server" })
}

/// Why a pair could not be used: which port, and whether another program has it or the system does not allow it.
pub struct Skip {
    pub port: u16,
    pub in_use: bool,
    pub error: io::Error,
}

fn bind(addr: SocketAddr) -> Result<TcpListener, Skip> {
    TcpListener::bind(addr).map_err(|error| Skip { port: addr.port(), in_use: error.kind() == io::ErrorKind::AddrInUse, error })
}

/// Whether this computer lets a server listen on the pair. Also [::1]: a browser asks "localhost" there first, and
/// another program listening on it would get the map's requests.
pub fn probe(port: u16) -> Result<(), Skip> {
    let a = bind(SocketAddr::from(([127, 0, 0, 1], port)))?;
    let b = bind(SocketAddr::from(([127, 0, 0, 1], port + 1)))?;
    for p in [port, port + 1] {
        if let Err(skip) = bind(SocketAddr::from((std::net::Ipv6Addr::LOCALHOST, p))) {
            // (no IPv6 on this computer is fine)
            if skip.in_use {
                return Err(skip);
            }
        }
    }
    drop((a, b));
    Ok(())
}

/// A pair the system says is free, for when 8787 to 8806 are all taken.
pub fn any_free_pair() -> Option<u16> {
    for _ in 0..8 {
        let port = TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0))).ok()?.local_addr().ok()?.port();
        if port < 65535 && probe(port).is_ok() {
            return Some(port);
        }
    }
    None
}

/// One plain HTTP/1.0 request (no chunks, the server closes when done), with the Host serve.mjs accepts.
pub fn get(port: u16, path: &str, timeout: Duration) -> io::Result<(u16, Vec<u8>)> {
    let (status, _, body) = request(port, path, timeout)?;
    Ok((status, body))
}

fn request(port: u16, path: &str, timeout: Duration) -> io::Result<(u16, String, Vec<u8>)> {
    let mut s = TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], port)), Duration::from_millis(500))?;
    s.set_read_timeout(Some(timeout))?;
    s.set_write_timeout(Some(timeout))?;
    write!(s, "GET {path} HTTP/1.0\r\nHost: localhost:{port}\r\nUser-Agent: tiny-maps-launcher\r\nAccept: text/html\r\n\r\n")?;
    let mut all = Vec::new();
    s.read_to_end(&mut all)?;
    let end = all.windows(4).position(|w| w == b"\r\n\r\n").ok_or_else(|| io::Error::other("no HTTP answer"))?;
    let head = String::from_utf8_lossy(&all[..end]).to_string();
    let status = head.split_whitespace().nth(1).and_then(|s| s.parse().ok()).ok_or_else(|| io::Error::other("no HTTP status"))?;
    Ok((status, head, all[end + 4..].to_vec()))
}

/// The server serves the map (a small file, nothing that counts against the interfaces' limits).
pub fn answers(port: u16, timeout: Duration) -> bool {
    matches!(get(port, "/favicon.ico", timeout), Ok((200, _)))
}

/// Whether what listens on this port is tiny maps itself (a second copy, the zip, another person on this computer).
pub fn is_tiny_maps(port: u16) -> bool {
    matches!(get(port, "/", Duration::from_secs(2)), Ok((200, body)) if String::from_utf8_lossy(&body).contains("data-city="))
}

/// The pace the server runs with, as worker.js paced() tells the open maps with every /api/live2 answer (asked
/// without stops it answers 400 at once, without asking the Wiener Linien): (LIVE_EVERY, LIVE_FRESH).
pub fn pace(port: u16) -> Option<(u32, u32)> {
    let (_, head, _) = request(port, "/api/live2", Duration::from_secs(10)).ok()?;
    let head = head.to_lowercase();
    let header = |name: &str| head.lines().find_map(|l| l.strip_prefix(name)).and_then(|v| v.trim().parse().ok());
    Some((header("x-live-every:")?, header("x-live-fresh:")?))
}

pub struct Running {
    child: Child,
    /// the pipe: a pace line goes in, and closing it stops the server
    input: Option<ChildStdin>,
    /// what the server wrote to stderr, the last lines
    log: Arc<Mutex<Vec<String>>>,
}

pub fn spawn(sidecar: &Path, port: u16, every: u32, fresh: u32) -> io::Result<Running> {
    let mut cmd = Command::new(sidecar);
    cmd.env("PORT", port.to_string())
        .env("NO_BROWSER", "1")
        .env("LIVE_EVERY", every.to_string())
        .env("LIVE_FRESH", fresh.to_string())
        .env("TINY_MAPS_LAUNCHER", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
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
                if l.len() > 40 {
                    l.remove(0);
                }
            }
        });
    }
    let input = child.stdin.take();
    Ok(Running { child, input, log })
}

impl Running {
    pub fn pid(&self) -> u32 {
        self.child.id()
    }

    pub fn exited(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(Some(_)))
    }

    /// The new pace, taken by the running server at once.
    pub fn set_pace(&mut self, every: u32, fresh: u32) -> io::Result<()> {
        let input = self.input.as_mut().ok_or_else(|| io::Error::other("no pipe"))?;
        writeln!(input, "pace {every} {fresh}")?;
        input.flush()
    }

    /// serve.mjs says so in both languages when a port of the pair is taken
    pub fn port_taken(&self) -> bool {
        self.log.lock().unwrap().iter().any(|l| l.contains("schon belegt") || l.contains("is taken"))
    }

    /// The last thing the server said: on a taken port the system's own error text.
    pub fn last_line(&self) -> String {
        let log = self.log.lock().unwrap();
        log.iter().rev().map(|l| l.trim()).find(|l| !l.is_empty() && !l.starts_with("pace ")).unwrap_or_default().to_string()
    }

    /// For the smoke test: the server ends as if something else had stopped it.
    pub fn kill(&mut self) {
        let _ = self.child.kill();
    }

    /// Close the pipe and wait for the server to end by itself; it is killed only if it has not after 3 s.
    /// Returns whether it ended by itself.
    pub fn stop(mut self) -> bool {
        self.finish()
    }

    fn finish(&mut self) -> bool {
        drop(self.input.take());
        let until = Instant::now() + Duration::from_secs(3);
        while Instant::now() < until {
            if let Ok(Some(_)) = self.child.try_wait() {
                return true;
            }
            std::thread::sleep(Duration::from_millis(25));
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
        false
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        if self.input.is_some() || matches!(self.child.try_wait(), Ok(None)) {
            self.finish();
        }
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
