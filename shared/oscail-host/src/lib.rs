//! The desktop host code that Oscail Office programs share (block O4, 2026-10-24): the files a program may read
//! and write (`Scope`), atomic saves, plain-language file errors, paths from the command line and from the page,
//! portable mode, and which links may leave a program. Made from the first hardened host (block O3), with no
//! change in behaviour; each program adopts it as its own work moves it onto it
//! (`docs/architecture-notes.md`, part C). No Tauri here: the programs pass in what they need.
//!
//! Copyright (c) 2026 Daniel Brady. MIT License.

use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// The files the user chose this session (an Open or Save dialog, drag and drop, the command line, Open with). Only
/// these may be read or written; nothing becomes readable or writable any other way.
#[derive(Default)]
pub struct Scope(Mutex<HashSet<PathBuf>>);

impl Scope {
    pub fn allow(&self, p: &Path) {
        self.0.lock().unwrap().insert(norm(p));
    }
    pub fn allowed(&self, p: &Path) -> bool {
        self.0.lock().unwrap().contains(&norm(p))
    }
}

/// Case-insensitive on Windows, where paths are.
pub fn norm(p: &Path) -> PathBuf {
    if cfg!(windows) { PathBuf::from(p.to_string_lossy().to_lowercase()) } else { p.to_path_buf() }
}

/// A file's extension in lower case, or "".
pub fn ext_of(p: &Path) -> String {
    p.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default()
}

/// `canonicalize` on Windows returns `\\?\C:\...`; the page expects `C:\...`.
pub fn strip_unc(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy();
    match s.strip_prefix(r"\\?\") {
        Some(rest) if !rest.starts_with("UNC\\") => PathBuf::from(rest),
        _ => p,
    }
}

/// The files named on a command line (the first argument is the program itself; options start with "-").
pub fn args_to_paths(args: &[String], cwd: &Path) -> Vec<PathBuf> {
    args.iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .map(|a| {
            let p = PathBuf::from(a);
            if p.is_absolute() { p } else { cwd.join(p) }
        })
        .collect()
}

/// Writes to a temporary file beside the target first, then swaps it in, so a crash never leaves a half-written
/// file. If another program holds the file open in a way that blocks replacing, it falls back to copying over it.
pub fn atomic_write(path: &Path, data: &[u8]) -> io::Result<()> {
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let name = path.file_name().ok_or_else(|| io::Error::other("no file name"))?.to_string_lossy();
    let tmp = path.with_file_name(format!("{name}.{:08x}.saving", stamp as u32));
    let result = (|| {
        let mut f = File::create_new(&tmp)?;
        f.write_all(data)?;
        f.sync_all()?;
        drop(f);
        fs::rename(&tmp, path).or_else(|_| fs::copy(&tmp, path).map(|_| ()))
    })();
    let _ = fs::remove_file(&tmp);
    result
}

/// A file error in plain words.
pub fn friendly(e: &io::Error, reading: bool) -> String {
    if e.raw_os_error() == Some(32) {
        return "The file is open in another program. Close it there and try again.".into();
    }
    match e.kind() {
        io::ErrorKind::NotFound if reading => "The file no longer exists at that location.".into(),
        io::ErrorKind::PermissionDenied if !reading => {
            "Your computer did not allow writing here. The folder may be protected or the file read-only.".into()
        }
        _ => e.to_string(),
    }
}

/// Decodes the page's `encodeURIComponent` output.
pub fn pct_decode(s: &str) -> Option<String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            let hex = std::str::from_utf8(b.get(i + 1..i + 3)?).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// Portable mode: a file named portable.txt beside the program keeps all its settings in `<folder>` next to it
/// (for example "<Program> data"), so the program can run from a USB stick.
pub fn portable_data_dir(folder: &str) -> Option<PathBuf> {
    let dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    portable_dir_in(&dir, folder)
}

fn portable_dir_in(dir: &Path, folder: &str) -> Option<PathBuf> {
    dir.join("portable.txt").is_file().then(|| dir.join(folder))
}

/// Links leave a program only for web pages and e-mail, in the user's own browser or mail program; never file: or
/// other programs' links. Pass the link's scheme.
pub fn external_ok(scheme: &str) -> bool {
    matches!(scheme, "http" | "https" | "mailto")
}

/// The program's own page, which may load inside the window: tauri://localhost (macOS, Linux),
/// http(s)://tauri.localhost on the default port (Windows) and about:blank. Never another server on localhost (any
/// port) or a data: or blob: page. Pass the parsed link's normalised text (`url.as_str()`), so user names, ports and
/// look-alike hosts fail.
pub fn is_app_url(url: &str) -> bool {
    url == "about:blank" || ["tauri://localhost/", "http://tauri.localhost/", "https://tauri.localhost/"].iter().any(|p| url.starts_with(p))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scope_holds_only_what_was_chosen() {
        let s = Scope::default();
        let p = Path::new(r"C:\Clones\pUC19.gb");
        assert!(!s.allowed(p));
        s.allow(p);
        assert!(s.allowed(p));
        assert_eq!(s.allowed(Path::new(r"c:\clones\PUC19.GB")), cfg!(windows), "case-insensitive on Windows only");
        assert!(!s.allowed(Path::new(r"C:\Clones\other.gb")));
    }

    #[test]
    fn paths_and_names() {
        assert_eq!(ext_of(Path::new("a.FASTA")), "fasta");
        assert_eq!(ext_of(Path::new("noext")), "");
        assert_eq!(strip_unc(PathBuf::from(r"\\?\C:\x\y.gb")), PathBuf::from(r"C:\x\y.gb"));
        assert_eq!(strip_unc(PathBuf::from(r"\\?\UNC\server\share\y.gb")), PathBuf::from(r"\\?\UNC\server\share\y.gb"));
        let cwd = std::env::temp_dir();
        let got = args_to_paths(&["prog".into(), "--flag".into(), "a.gb".into()], &cwd);
        assert_eq!(got, vec![cwd.join("a.gb")]);
        assert_eq!(pct_decode("C%3A%5CData%5Cplasmid%20map.gb").as_deref(), Some(r"C:\Data\plasmid map.gb"));
        assert_eq!(pct_decode("%ZZ"), None);
        assert_eq!(pct_decode("%E2%80%A6").as_deref(), Some("…"));
    }

    #[test]
    fn links_and_app_pages() {
        for ok in ["http", "https", "mailto"] {
            assert!(external_ok(ok));
        }
        for bad in ["file", "javascript", "ms-settings", "smb", "ftp", ""] {
            assert!(!external_ok(bad), "{bad}");
        }
        for ok in ["tauri://localhost/", "tauri://localhost/index.html", "http://tauri.localhost/", "https://tauri.localhost/x", "about:blank"] {
            assert!(is_app_url(ok), "{ok}");
        }
        for bad in [
            "https://example.com/", "http://localhost:3000/x", "http://127.0.0.1:8080/", "https://localhost/", "http://tauri.localhost:8080/",
            "http://tauri.localhost.example.com/", "http://tauri.localhost@example.com/", "data:text/html,x", "blob:tauri://localhost/1",
            "about:srcdoc", "file:///etc/passwd",
        ] {
            assert!(!is_app_url(bad), "{bad}");
        }
    }

    #[test]
    fn saving_replaces_in_one_step_and_portable_mode() {
        let dir = std::env::temp_dir().join(format!("oscail-host-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let f = dir.join("t.gb");
        atomic_write(&f, b"LOCUS 1").unwrap();
        atomic_write(&f, b"LOCUS 2").unwrap();
        assert_eq!(fs::read(&f).unwrap(), b"LOCUS 2");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1, "no temporary file left behind");
        assert_eq!(portable_dir_in(&dir, "Demo data"), None);
        fs::write(dir.join("portable.txt"), "x").unwrap();
        assert_eq!(portable_dir_in(&dir, "Demo data"), Some(dir.join("Demo data")));
        fs::remove_dir_all(&dir).unwrap();
        let e = io::Error::from(io::ErrorKind::NotFound);
        assert_eq!(friendly(&e, true), "The file no longer exists at that location.");
    }
}
