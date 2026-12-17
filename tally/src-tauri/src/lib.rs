//! Tally desktop host (Tauri v2). Tally is part of Oscail Institute. Follows the shared host
//! (ori/src-tauri/src/lib.rs, itself from Gloss); the page talks to it through app.js, and only when
//! `inTauri` is true. Under a plain browser the page does its own opening and saving.
//!
//! Copyright (c) 2026 Daniel Brady. MIT License.

use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Serialize;
use tauri::webview::{NewWindowResponse, WebviewWindowBuilder};
use tauri::{AppHandle, DragDropEvent, Emitter, Manager, State, WebviewUrl, WebviewWindow, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_opener::OpenerExt;

mod seal_key;
mod trail;
mod net_consent;
mod seal_net;
mod project_file;

const EV_OPEN: &str = "tally://open";
const EV_REQUEST_CLOSE: &str = "tally://request-close";
const EV_DRAG: &str = "tally://drag";

/// The file types Tally reads (the same list as the page's own Open button): Excel workbooks, and the CSV and TSV
/// files Tally saves (29 Nov 2026: data come in by paste or .xlsx; .txt is no longer read). Every file is handed to the
/// page as bytes; the page reads a workbook with its own reader (excel-xlsx.js), never as text.
const READ_EXT: &[&str] = &["xlsx", "csv", "tsv"];
/// What the Open box offers: Excel workbooks only (Daniel, 29 Nov 2026: "paste and .xlsx only").
const OPEN_EXT: &[&str] = &["xlsx"];
/// Larger tables are refused before reading (the research reports' import limit).
const MAX_READ: u64 = 100 * 1024 * 1024;

/// Shared state. `scope` holds the files the page may write: files the user chose this session (Open, drag and
/// drop, the command line, Open with) and files picked in a Save dialog. `known` holds the tables the user chose,
/// kept between sessions so the recent list keeps working; only those can be read (block 7 of 2026-10-23: before,
/// any CSV, TSV or TXT on the computer could be read, and reading made it writable).
///
/// Each choice is kept twice: the name as given and the canonical path it led to then (every link followed). A
/// path from the page must match a name as given before Tally touches the disk for it (so the page cannot make
/// Tally reach a network share it names); then it is resolved again, and the canonical path it leads to now must be
/// one chosen too, with the name's own extension (engine review 29 Nov 2026, 1(b) caveats 2 and 3).
#[derive(Default)]
struct Tally {
    pending: Mutex<Vec<String>>,
    ready: AtomicBool,
    allow_close: AtomicBool,
    scope: Mutex<HashSet<PathBuf>>,
    /// The canonical paths chosen, exactly as the system gave them (not folded by `norm`): a save goes only to one
    /// of these, never to a file whose name differs only in case in a case-sensitive folder (sec4a review, C).
    exact: Mutex<HashSet<PathBuf>>,
    known: Mutex<Known>,
}

impl Tally {
    /// A file the user chose: writable this session and, for a table, readable from now on. Not taken when the name
    /// leads nowhere, to a folder, or to a file of another kind than its name says.
    fn allow(&self, p: &Path) -> bool {
        let Some(c) = resolve(p).filter(|c| ext_of(c) == ext_of(p)) else { return false };
        let mut scope = self.scope.lock().unwrap();
        scope.insert(norm(p));
        scope.insert(norm(&c));
        drop(scope);
        self.exact.lock().unwrap().insert(c.clone());
        if is_readable(&c) {
            self.known.lock().unwrap().add(&[p, &c]);
        }
        true
    }
    /// The canonical path the page may write to now for `p`, if any.
    fn writable(&self, p: &Path) -> Option<PathBuf> {
        if !self.scope.lock().unwrap().contains(&norm(p)) {
            return None;
        }
        let c = resolve(p).filter(|c| ext_of(c) == ext_of(p))?;
        self.exact.lock().unwrap().contains(&c).then_some(c)
    }
    /// The canonical path the page may read now for `p`, if any: a table chosen this session or known from before.
    fn read_target(&self, p: &Path) -> Option<PathBuf> {
        let chosen = |q: &Path| self.scope.lock().unwrap().contains(&norm(q)) || self.known.lock().unwrap().contains(q);
        if !is_readable(p) || !chosen(p) {
            return None;
        }
        let c = resolve(p).filter(|c| is_readable(c))?;
        chosen(&c).then_some(c)
    }
    fn allowed(&self, p: &Path) -> bool {
        self.writable(p).is_some()
    }
    fn readable(&self, p: &Path) -> bool {
        self.read_target(p).is_some()
    }
}

/// Where a path leads now: for an existing name, its canonical path (every link followed), which must be a file; for
/// a new name, the canonical path of its folder, which must exist, and the name. None otherwise.
fn resolve(p: &Path) -> Option<PathBuf> {
    if fs::symlink_metadata(p).is_ok() {
        let c = project_file::canonical(p).ok()?;
        return fs::metadata(&c).ok().filter(|m| m.is_file()).map(|_| c);
    }
    let name = p.file_name()?;
    let dir = p.parent().filter(|d| !d.as_os_str().is_empty())?;
    let dir = project_file::canonical(dir).ok().filter(|d| d.is_dir())?;
    Some(dir.join(name))
}

/// A file's identity from an open handle: its disk, its number on that disk and how many names it has.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) struct FileId {
    pub disk: u64,
    /// 128 bits: a file number on ReFS does not fit in 64 (job project-file-2, item 8).
    pub index: u128,
    pub links: u64,
}

#[cfg(unix)]
pub(crate) fn file_id(f: &File) -> io::Result<FileId> {
    use std::os::unix::fs::MetadataExt;
    let m = f.metadata()?;
    Ok(FileId { disk: m.dev(), index: u128::from(m.ino()), links: m.nlink() })
}

/// The volume and 128-bit file id from GetFileInformationByHandleEx(FileIdInfo), which ReFS needs (job
/// project-file-2, item 8), and the name count from GetFileInformationByHandle (engine review 29 Nov 2026, 1(b)
/// caveat 5). Where FileIdInfo is not offered (before Windows 8, some network file systems) the 64-bit number of
/// GetFileInformationByHandle is used.
#[cfg(windows)]
pub(crate) fn file_id(f: &File) -> io::Result<FileId> {
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::Storage::FileSystem::{BY_HANDLE_FILE_INFORMATION, FILE_ID_INFO, FileIdInfo, GetFileInformationByHandle, GetFileInformationByHandleEx};
    let h = HANDLE(f.as_raw_handle());
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: the handle is the open file's own and lives as long as `f`; `info` is a valid place for the answer.
    unsafe { GetFileInformationByHandle(h, &mut info) }.map_err(|e| io::Error::other(e.to_string()))?;
    let mut id = FILE_ID_INFO::default();
    // SAFETY: as above; the buffer is a FILE_ID_INFO and its size is given.
    let ex = unsafe { GetFileInformationByHandleEx(h, FileIdInfo, (&mut id as *mut FILE_ID_INFO).cast(), std::mem::size_of::<FILE_ID_INFO>() as u32) };
    let (disk, index) = match ex {
        Ok(()) => (id.VolumeSerialNumber, u128::from_le_bytes(id.FileId.Identifier)),
        Err(_) => (u64::from(info.dwVolumeSerialNumber), (u128::from(info.nFileIndexHigh) << 32) | u128::from(info.nFileIndexLow)),
    };
    Ok(FileId { disk, index, links: u64::from(info.nNumberOfLinks) })
}

#[cfg(not(any(unix, windows)))]
pub(crate) fn file_id(_: &File) -> io::Result<FileId> {
    Err(io::Error::other("Tally cannot check files on this system."))
}

/// True when the open file `f` is the file now at `path`, so nothing was swapped in between a check and the open.
pub(crate) fn is_file_at(f: &File, path: &Path) -> bool {
    #[cfg(unix)]
    let now = fs::metadata(path).map(|m| {
        use std::os::unix::fs::MetadataExt;
        (m.dev(), u128::from(m.ino()))
    });
    #[cfg(unix)]
    return matches!((file_id(f), now), (Ok(a), Ok(b)) if (a.disk, a.index) == b);
    // Windows: the one handle's own path, as the system names it now (the same call canonicalize makes), must be
    // `path`; no second open, which would follow a link put there meanwhile (sec4a review of file-scope, D).
    #[cfg(windows)]
    return final_path(f).is_some_and(|p| norm(&p) == norm(path));
    #[cfg(not(any(unix, windows)))]
    return false;
}

/// The path of an open file or folder from its handle, without `\\?\` (GetFinalPathNameByHandleW, normalised, with
/// the drive letter), as `canonical` gives it.
#[cfg(windows)]
pub(crate) fn final_path(f: &File) -> Option<PathBuf> {
    use std::os::windows::ffi::OsStringExt;
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::Storage::FileSystem::{FILE_NAME_NORMALIZED, GETFINALPATHNAMEBYHANDLE_FLAGS, GetFinalPathNameByHandleW, VOLUME_NAME_DOS};
    let mut buf = vec![0u16; 32_768];
    // SAFETY: the handle is the open file's own and lives as long as `f`; the buffer and its length are given.
    let n = unsafe { GetFinalPathNameByHandleW(HANDLE(f.as_raw_handle()), &mut buf, GETFINALPATHNAMEBYHANDLE_FLAGS(FILE_NAME_NORMALIZED.0 | VOLUME_NAME_DOS.0)) } as usize;
    if n == 0 || n >= buf.len() {
        return None;
    }
    Some(strip_unc(PathBuf::from(std::ffi::OsString::from_wide(&buf[..n]))))
}

/// A folder held open while a save is made in it, so its rename can be checked to land in that same folder
/// (job project-file-2, item 4: a parent folder swapped for a junction or link between the check and the rename).
/// On Windows it is opened without delete sharing, so the folder cannot be moved or replaced while held; on Unix
/// it can, and `still_at` sees it, leaving only the moment between that check and the rename itself (Rust's
/// standard library has no renameat).
pub(crate) struct HeldDir(File);

impl HeldDir {
    fn open_dir(dir: &Path) -> io::Result<File> {
        let mut o = fs::OpenOptions::new();
        o.read(true);
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            // FILE_FLAG_BACKUP_SEMANTICS (needed to open a folder); FILE_SHARE_READ | FILE_SHARE_WRITE, no DELETE
            o.custom_flags(0x0200_0000).share_mode(0x1 | 0x2);
        }
        o.open(dir)
    }
    pub(crate) fn open(dir: &Path) -> io::Result<Self> {
        // a folder before it is opened: never an open that waits on a named pipe (only a swap in this instant could)
        if !fs::metadata(dir)?.is_dir() {
            return Err(io::Error::other("not a folder"));
        }
        let f = Self::open_dir(dir)?;
        if !f.metadata()?.is_dir() {
            return Err(io::Error::other("not a folder"));
        }
        Ok(Self(f))
    }
    /// True when the folder now at `dir` is the folder held. On Windows from the held handle alone (its path now).
    pub(crate) fn still_at(&self, dir: &Path) -> bool {
        #[cfg(windows)]
        return final_path(&self.0).is_some_and(|p| norm(&p) == norm(dir));
        // Unix: stat, never a second open, which would wait for ever on a named pipe put there (fix round 1, 6)
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            let now = fs::symlink_metadata(dir).ok().filter(|m| m.is_dir()).map(|m| (m.dev(), u128::from(m.ino())));
            matches!((file_id(&self.0), now), (Ok(a), Some(b)) if (a.disk, a.index) == b)
        }
        #[cfg(not(any(unix, windows)))]
        {
            let _ = dir;
            false
        }
    }
}

const KNOWN_MAX: usize = 200;
/// The most `known-files.json` is read at: 200 names of at most 32 767 characters is under 27 MB in the worst case, but
/// real paths are short, so a file over 1 MiB is not one Tally wrote and is treated as an empty list.
const KNOWN_FILE_MAX: u64 = 1024 * 1024;

/// The text of a file of at most `max` bytes (UTF-8); `None` if it is missing, unreadable, bigger or not text.
fn read_capped(file: &Path, max: u64) -> Option<String> {
    use std::io::Read;
    let f = fs::File::open(file).ok()?;
    let mut s = String::new();
    f.take(max + 1).read_to_string(&mut s).ok()?;
    (s.len() as u64 <= max).then_some(s)
}

/// The tables the user chose, newest last, as `known-files.json` in Tally's data folder (as Gloss's).
#[derive(Default)]
struct Known {
    file: Option<PathBuf>,
    list: Vec<String>,
}

impl Known {
    fn load(&mut self, file: PathBuf) {
        match read_capped(&file, KNOWN_FILE_MAX) {
            Some(s) => {
                self.list = serde_json::from_str(&s).unwrap_or_default();
                // newest last: keep the newest KNOWN_MAX, as `add` does
                let extra = self.list.len().saturating_sub(KNOWN_MAX);
                self.list.drain(..extra);
            }
            // missing or unreadable: no table is known yet. Nothing the page sends can add one (19 November
            // 2026: the one-time migration that accepted the page's own recent list let a changed localStorage
            // make any table on the computer readable and writable).
            // too large (fuzz review 29 Nov 2026: 48 MB loaded whole), unreadable or missing
            None => {
                // an oversized file is kept as .bak, never silently overwritten by the next add
                if fs::metadata(&file).is_ok_and(|m| m.len() > KNOWN_FILE_MAX) {
                    // never replace an earlier backup: the first free name (.bak, .bak.1, .bak.2 ...)
                    let mut to = file.with_extension("json.bak");
                    let mut n = 0;
                    while to.exists() && n < 1000 {
                        n += 1;
                        to = file.with_extension(format!("json.bak.{n}"));
                    }
                    if !to.exists() {
                        let _ = fs::rename(&file, to);
                    }
                }
            }
        }
        self.file = Some(file);
    }
    fn contains(&self, p: &Path) -> bool {
        self.list.contains(&norm(p).to_string_lossy().into_owned())
    }
    /// Adds the names of one choice (the name as given and its canonical path), newest last.
    fn add(&mut self, names: &[&Path]) {
        for p in names {
            let k = norm(p).to_string_lossy().into_owned();
            self.list.retain(|x| *x != k);
            self.list.push(k);
        }
        let extra = self.list.len().saturating_sub(KNOWN_MAX);
        self.list.drain(..extra);
        if let Some(f) = &self.file {
            if let Some(dir) = f.parent() {
                let _ = fs::create_dir_all(dir);
            }
            let _ = atomic_write(f, serde_json::to_string(&self.list).unwrap_or_default().as_bytes());
        }
    }
}

/// A name the Save dialog may suggest, on any system: no path separators, characters Windows forbids, control
/// or text-direction characters (which can disguise an extension), no trailing dot or space, at most 120
/// characters before the extension, and never a Windows device name (CON, NUL, COM1, LPT1 and the like).
fn safe_file_name(name: &str) -> String {
    const BIDI: &[char] = &['\u{061c}', '\u{200e}', '\u{200f}', '\u{202a}', '\u{202b}', '\u{202c}', '\u{202d}', '\u{202e}', '\u{2066}', '\u{2067}', '\u{2068}', '\u{2069}'];
    let clean: String = name.chars().map(|c| if r#"<>:"/\|?*"#.contains(c) || c.is_control() || BIDI.contains(&c) { '_' } else { c }).collect();
    let (stem, ext) = match clean.rfind('.') {
        Some(i) if clean.len() - i <= 6 => (&clean[..i], &clean[i..]),
        _ => (clean.as_str(), ""),
    };
    let mut stem: String = stem.chars().take(120).collect::<String>().trim_end_matches(['.', ' ']).to_string();
    if stem.is_empty() {
        stem = "Table".into();
    }
    let first = stem.split('.').next().unwrap_or("").trim().to_ascii_lowercase();
    let reserved = matches!(first.as_str(), "con" | "prn" | "aux" | "nul")
        || (first.len() == 4 && (first.starts_with("com") || first.starts_with("lpt")) && first.as_bytes()[3].is_ascii_digit())
        || ((first.starts_with("com") || first.starts_with("lpt")) && ["\u{b9}", "\u{b2}", "\u{b3}"].iter().any(|d| first.len() == 3 + d.len() && first.ends_with(d)));
    if reserved {
        stem.insert(0, '_');
    }
    stem + ext.trim_end_matches(['.', ' '])
}

/// Case-insensitive on Windows, where paths are.
fn norm(p: &Path) -> PathBuf {
    if cfg!(windows) { PathBuf::from(p.to_string_lossy().to_lowercase()) } else { p.to_path_buf() }
}

fn ext_of(p: &Path) -> String {
    p.extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default()
}

fn is_readable(p: &Path) -> bool {
    READ_EXT.contains(&ext_of(p).as_str())
}

#[derive(Serialize, Clone)]
struct OpenPayload {
    paths: Vec<String>,
}

#[derive(Serialize)]
struct ReadyInfo {
    paths: Vec<String>,
    version: String,
    platform: &'static str,
}

/* ---------- opening files from the command line, a second launch, drag and drop ---------- */

fn open_paths(app: &AppHandle, paths: Vec<PathBuf>) {
    let st = app.state::<Tally>();
    let files: Vec<String> = paths
        .into_iter()
        .filter(|p| is_readable(p) && p.is_file())
        // the page is given the canonical path; a link to a file of another kind is not taken (1(b) caveat 3)
        .filter_map(|p| project_file::canonical(&p).ok().filter(|c| ext_of(c) == ext_of(&p)))
        .inspect(|p| {
            st.allow(p);
        })
        .map(|p| p.to_string_lossy().into_owned())
        .collect();
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
    if files.is_empty() {
        return;
    }
    if st.ready.load(Ordering::SeqCst) {
        let _ = app.emit(EV_OPEN, OpenPayload { paths: files });
    } else {
        st.pending.lock().unwrap().extend(files);
    }
}

/// `canonicalize` on Windows returns `\\?\C:\...`; the page expects `C:\...`.
fn strip_unc(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy();
    match s.strip_prefix(r"\\?\") {
        Some(rest) if !rest.starts_with("UNC\\") => PathBuf::from(rest),
        _ => p,
    }
}

fn args_to_paths(args: &[String], cwd: &Path) -> Vec<PathBuf> {
    args.iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .map(|a| {
            let p = PathBuf::from(a);
            if p.is_absolute() { p } else { cwd.join(p) }
        })
        .collect()
}

/* ---------- commands called by the page ---------- */

#[tauri::command]
/// Takes nothing from the page: which tables may be read is decided here only (known-files.json and the user's
/// own choices), never by a list the page sends.
fn ready(window: WebviewWindow, st: State<Tally>) -> ReadyInfo {
    st.ready.store(true, Ordering::SeqCst);
    let _ = window.show();
    let _ = window.set_focus();
    let paths = std::mem::take(&mut *st.pending.lock().unwrap());
    ReadyInfo {
        paths,
        version: env!("CARGO_PKG_VERSION").into(),
        platform: if cfg!(windows) { "windows" } else if cfg!(target_os = "macos") { "macos" } else { "linux" },
    }
}

#[tauri::command]
async fn open_dialog(window: WebviewWindow, st: State<'_, Tally>) -> Result<Vec<String>, String> {
    let picked = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_title("Open a table")
        // the Open box offers Excel workbooks only (Daniel, 29 Nov 2026: "paste and .xlsx only"); READ_EXT still reads a
        // .csv or .tsv that Tally saved, opened from the command line or Open with (trial-gaps g, 5 Dec 2026)
        .add_filter("Spreadsheets (Excel, CSV, TSV)", READ_EXT)
        .add_filter("Excel workbook", OPEN_EXT)
        .blocking_pick_files();
    Ok(picked
        .unwrap_or_default()
        .into_iter()
        .filter_map(|f| f.into_path().ok())
        .inspect(|p| {
            st.allow(p);
        })
        .map(|p| p.to_string_lossy().into_owned())
        .collect())
}

/// Filters offered for a file name's extension. CSV and TSV are offered together, so Save As can
/// switch format; the page writes whichever format the chosen name ends in.
fn save_filters(ext: &str) -> Vec<(&'static str, &'static [&'static str])> {
    const CSV: (&str, &[&str]) = ("CSV (opens in Excel)", &["csv"]);
    const TSV: (&str, &[&str]) = ("Tab-separated text", &["tsv"]);
    match ext {
        "csv" => vec![CSV, TSV],
        "tsv" => vec![TSV, CSV],
        "svg" => vec![("SVG image (editable, for figures)", &["svg"])],
        "png" => vec![("PNG image", &["png"])],
        "docx" => vec![("Word document", &["docx"])],
        "json" => vec![("JSON", &["json"])],
        "tsr" => vec![("Proof of time", &["tsr"])],
        _ => vec![CSV, TSV],   // no kind of its own: a table (.txt is no longer saved, 29 Nov 2026)
    }
}

/// The kinds of file the page saves through the Save dialog and write_file: tables, figures (SVG, PNG), the report
/// (DOCX, report-page.js), the sealed plan (JSON, plan-seal.js) and the Word file's proof of time (TSR, the trusted
/// time's reply, trusted-time.js; job stamp-trial, 30 Nov 2026). Any other name is refused, so the page cannot
/// write a program or script (sec4a review of file-scope, 29 Nov 2026: "Tally update.cmd" in the Startup folder).
const SAVE_EXT: &[&str] = &["csv", "tsv", "svg", "png", "docx", "json", "tsr"];

fn save_kind_ok(name: &str) -> bool {
    SAVE_EXT.contains(&ext_of(Path::new(name)).as_str())
}

/// The folder the Save dialog opens in: that of `near` only when `near` is a path chosen this session (matched
/// before the disk is touched), and never a network path (sec4a review: Windows would contact the share).
fn near_dir(st: &Tally, near: Option<&str>) -> Option<PathBuf> {
    let near = near?;
    if near.starts_with(r"\\") || near.starts_with("//") || !Path::new(near).is_absolute() {
        return None;
    }
    if !st.scope.lock().unwrap().contains(&norm(Path::new(near))) {
        return None;
    }
    Path::new(near).parent().filter(|d| d.is_dir()).map(Path::to_path_buf)
}

/// The path the Save dialog gave for a file of kind `ext`: without an extension it gets the filter's own; with
/// one, it must be among the kinds offered for this save.
fn dialog_choice(ext: &str, path: PathBuf) -> Result<PathBuf, String> {
    let filters = save_filters(ext);
    if path.extension().is_none() {
        return Ok(path.with_extension(filters[0].1[0]));
    }
    let got = ext_of(&path);
    if filters.iter().any(|(_, exts)| exts.contains(&got.as_str())) {
        Ok(path)
    } else {
        Err(format!("Tally saves this as {}. Nothing was saved; choose a name ending in .{}.", filters[0].1[0].to_uppercase(), filters[0].1[0]))
    }
}

#[tauri::command]
async fn save_dialog(window: WebviewWindow, st: State<'_, Tally>, name: String, near: Option<String>) -> Result<Option<String>, String> {
    let safe = safe_file_name(&name);
    if !save_kind_ok(&safe) {
        return Err("Tally does not save files of this kind.".into());
    }
    let ext = ext_of(Path::new(&safe));
    let filters = save_filters(&ext);
    let mut d = window.dialog().file().set_parent(&window).set_title("Save as").set_file_name(&safe);
    for (label, exts) in &filters {
        d = d.add_filter(*label, exts);
    }
    if let Some(dir) = near_dir(&st, near.as_deref()) {
        d = d.set_directory(dir);
    }
    let Some(path) = d.blocking_save_file().and_then(|f| f.into_path().ok()) else { return Ok(None) };
    // Some dialogs return the name without the extension the filter implies; another kind is refused.
    let path = dialog_choice(&ext, path)?;
    save_target(&st, path).map(Some)
}

/// The place chosen in a Save dialog becomes writable; a name leading to a file of another kind (a link), or to
/// nothing, is refused in words, not dropped without one (job project-file-2, item 7).
fn save_target(st: &Tally, path: PathBuf) -> Result<String, String> {
    if !st.allow(&path) {
        return Err("This name leads to a file of another kind, or to nothing, so Tally does not save there. Nothing was saved; choose another name.".into());
    }
    Ok(path.to_string_lossy().into_owned())
}

/// Reads a table (CSV, TSV or text, up to 100 MB) and returns its raw bytes: a table chosen this session or one
/// known from an earlier session, so the Recent list works after a restart. A read gives read only: a known table
/// is saved over only once the person chooses it in a Save dialog (engine review 29 Nov 2026, 1(b) caveat 1).
#[tauri::command]
async fn read_file(st: State<'_, Tally>, path: String) -> Result<tauri::ipc::Response, String> {
    read_chosen(&st, Path::new(&path)).map(tauri::ipc::Response::new)
}

fn read_chosen(st: &Tally, p: &Path) -> Result<Vec<u8>, String> {
    if !is_readable(p) {
        return Err("Tally opens Excel workbooks (.xlsx), and CSV and TSV tables.".into());
    }
    let Some(c) = st.read_target(p) else {
        return Err("Tally can only open tables you chose with Open, dragged in or opened with Tally. Use Open to choose it.".into());
    };
    let mut f = File::open(&c).map_err(|e| friendly(&e, true))?;
    // checked again after opening: the name still leads to the file chosen, and the open file is that file
    if st.read_target(p).as_ref() != Some(&c) || !is_file_at(&f, &c) {
        return Err(MOVED.into());
    }
    let size = f.metadata().map_err(|e| friendly(&e, true))?.len();
    if size > MAX_READ {
        return Err(format!("This file is {} MB; Tally opens tables up to 100 MB.", size / (1024 * 1024)));
    }
    let mut bytes = Vec::new();
    // at most one byte past the limit, so a file that grows while read is refused, never loaded whole
    (&mut f).take(MAX_READ + 1).read_to_end(&mut bytes).map_err(|e| friendly(&e, true))?;
    if bytes.len() as u64 > MAX_READ {
        return Err("This file is larger than 100 MB; Tally opens tables up to 100 MB.".into());
    }
    Ok(bytes)
}

const MOVED: &str = "This file was moved or replaced since it was chosen. Nothing was done; use Open or Save As to choose it again.";

/// Writes the raw request body to the path in the `x-path` header (percent-encoded).
/// Writes to a temporary file first, then swaps it in, so a crash never leaves a half-written file.
#[tauri::command]
async fn write_file(st: State<'_, Tally>, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(data) = request.body() else { return Err("No data to write.".into()) };
    let path = request
        .headers()
        .get("x-path")
        .and_then(|v| v.to_str().ok())
        .and_then(pct_decode)
        .map(PathBuf::from)
        .ok_or("No file name given.")?;
    write_chosen(&st, &path, data)
}

fn write_chosen(st: &Tally, path: &Path, data: &[u8]) -> Result<(), String> {
    if !save_kind_ok(&path.to_string_lossy()) {
        return Err("Tally does not save files of this kind.".into());
    }
    let Some(c) = st.writable(path) else {
        return Err("Tally can only save to files you opened or chose in a Save dialog.".into());
    };
    // its folder is held open and checked again just before the rename (item 4 of job project-file-2)
    let dir = c.parent().ok_or("No folder given.")?;
    let held = HeldDir::open(dir).map_err(|e| friendly(&e, false))?;
    if st.writable(path).as_ref() != Some(&c) {
        return Err(MOVED.into());
    }
    atomic_write_checked(&c, data, || st.writable(path).as_ref() == Some(&c) && held.still_at(dir)).map_err(|e| friendly(&e, false))
}

/// The title of a dialog the page asks for: always "Tally asks: ...", on one line, so the page cannot draw a dialog
/// that looks like the ones Rust words itself (the seal network consent, net_consent.rs, titled "Tally: ...").
fn ask_title(page: &str) -> String {
    format!("Tally asks: {}", one_line(page, 120))
}

/// Text from the page made fit for a title bar: control characters and line or paragraph separators become spaces;
/// every format character (Unicode category Cf: direction overrides, bidi marks, zero-width characters, soft hyphen,
/// tags, interlinear marks), variation selectors and the joiner mark go; fillers that draw as blank (Hangul and
/// Braille blanks) count as spaces; runs of white space shrink to one space. So a file name reads as written, cannot
/// display reversed and cannot be padded to push the rest of the title out of sight.
fn one_line(page: &str, max: usize) -> String {
    // Category Cf, as listed in the Unicode Character Database (16.0), and the marks that only change how the
    // character before them looks (U+034F, U+FE00 to U+FE0F, U+E0100 to U+E01EF).
    let hidden = |c: char| {
        matches!(c as u32,
            0x00AD | 0x034F | 0x0600..=0x0605 | 0x061C | 0x06DD | 0x070F | 0x0890..=0x0891 | 0x08E2 | 0x17B4..=0x17B5 | 0x180B..=0x180F
            | 0x200B..=0x200F | 0x202A..=0x202E | 0x2060..=0x206F | 0xFE00..=0xFE0F | 0xFEFF | 0xFFF9..=0xFFFB
            | 0x110BD | 0x110CD | 0x13430..=0x1343F | 0x1BCA0..=0x1BCA3 | 0x1D173..=0x1D17A | 0xE0001 | 0xE0020..=0xE007F | 0xE0100..=0xE01EF)
    };
    let blank = |c: char| c.is_whitespace() || c.is_control() || matches!(c as u32, 0x115F | 0x1160 | 0x2800 | 0x3164 | 0xFFA0);
    let mut line = String::new();
    for c in page.chars().filter(|&c| !hidden(c)) {
        if blank(c) {
            if !line.is_empty() && !line.ends_with(' ') {
                line.push(' ');
            }
        } else {
            line.push(c);
        }
    }
    line.trim_end().chars().take(max).collect::<String>().trim_end().to_string()
}

/// A question with two buttons in the system's own dialog (block 7 of 2026-10-23: replaces the page's confirm()).
#[tauri::command]
async fn ask(window: WebviewWindow, title: String, message: String, ok: String, cancel: String) -> bool {
    window
        .dialog()
        .message(message)
        .title(ask_title(&title))
        .kind(MessageDialogKind::Warning)
        .parent(&window)
        .buttons(MessageDialogButtons::OkCancelCustom(ok, cancel))
        .blocking_show()
}

#[tauri::command]
fn set_title(window: WebviewWindow, text: String) {
    let _ = window.set_title(&one_line(&text, 300));
}

#[tauri::command]
fn close_app(window: WebviewWindow, st: State<Tally>) {
    st.allow_close.store(true, Ordering::SeqCst);
    let _ = window.close();
}

/* ---------- helpers ---------- */

fn atomic_write(path: &Path, data: &[u8]) -> io::Result<()> {
    atomic_write_checked(path, data, || true)
}

/// As project_file.rs saves (PR 1138): a new temporary file under a name no one can guess (a random UUID), made
/// with create_new so never an existing file or a link; `still_ok` is asked again before the swap.
fn atomic_write_checked(path: &Path, data: &[u8], still_ok: impl Fn() -> bool) -> io::Result<()> {
    let name = path.file_name().ok_or_else(|| io::Error::other("no file name"))?.to_string_lossy();
    let id = project_file::new_uuid().map_err(io::Error::other)?;
    let tmp = path.with_file_name(format!("{name}.{id}.saving"));
    let f = File::create_new(&tmp)?;
    let result = (|| {
        let mut f = f;
        f.write_all(data)?;
        // a file saved over keeps its permissions (Unix; job project-file-2)
        #[cfg(unix)]
        if let Some(m) = fs::symlink_metadata(path).ok().filter(|m| m.is_file()) {
            f.set_permissions(m.permissions())?;
        }
        f.sync_all()?;
        drop(f);
        let moved = || io::Error::other(MOVED);
        if !still_ok() {
            return Err(moved());
        }
        // Replaces the target in one step. If another program holds the file open in a way
        // that blocks replacing (Excel does), fall back to copying over it.
        fs::rename(&tmp, path).or_else(|_| copy_over(&tmp, path, &still_ok))
    })();
    let _ = fs::remove_file(&tmp);
    result
}

/// Copies `tmp` over `path` when the rename is blocked: never through a link or into a file with another name
/// too, whose other name would change with it (job project-file-2, item 6), and only while `still_ok`.
fn copy_over(tmp: &Path, path: &Path, still_ok: impl Fn() -> bool) -> io::Result<()> {
    let moved = || io::Error::other(MOVED);
    let m = fs::symlink_metadata(path)?;
    if !m.is_file() {
        return Err(moved());
    }
    let links = File::open(path).and_then(|f| file_id(&f)).map(|i| i.links)?;
    if links != 1 || !still_ok() {
        return Err(moved());
    }
    fs::copy(tmp, path).map(|_| ())
}

fn friendly(e: &io::Error, reading: bool) -> String {
    if e.raw_os_error() == Some(32) {
        return "The file is open in another program (Excel?). Close it there and try again.".into();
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
fn pct_decode(s: &str) -> Option<String> {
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

/// Portable mode: a file named portable.txt beside the program keeps all settings (theme, recent
/// files, unsaved-work recovery, window size) in a "Tally data" folder next to it, so Tally can run
/// from a USB stick.
fn portable_data_dir() -> Option<PathBuf> {
    let dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    dir.join("portable.txt").is_file().then(|| dir.join("Tally data"))
}

/// Tally's own page only: tauri://localhost (macOS, Linux), http(s)://tauri.localhost on the default port
/// (Windows) and about:blank. Never another server on localhost (any port) or a data: or blob: page (security
/// test of 19 November 2026). Compares the parsed, normalised URL, so user names, ports and look-alike hosts fail.
fn is_app_url(url: &tauri::Url) -> bool {
    let u = url.as_str();
    u == "about:blank" || ["tauri://localhost/", "http://tauri.localhost/", "https://tauri.localhost/"].iter().any(|p| u.starts_with(p))
}

fn build_main_window(app: &AppHandle) -> tauri::Result<()> {
    let nav = app.clone();
    let popup = app.clone();
    let mut b = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Tally")
        .visible(false)
        .inner_size(1440.0, 900.0)
        .min_inner_size(960.0, 600.0)
        .maximized(true)
        .on_navigation(move |url| {
            // Links never replace Tally itself: web links open in the normal browser.
            if is_app_url(url) {
                return true;
            }
            if matches!(url.scheme(), "http" | "https" | "mailto") {
                let _ = nav.opener().open_url(url.as_str(), None::<&str>);
            }
            false
        })
        .on_new_window(move |url, _| {
            if !is_app_url(&url) && matches!(url.scheme(), "http" | "https" | "mailto") {
                let _ = popup.opener().open_url(url.as_str(), None::<&str>);
            }
            NewWindowResponse::Deny
        });
    if let Some(dir) = portable_data_dir() {
        b = b.data_directory(dir);
    }
    let window = b.build()?;
    let fallback_win = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(2500));
        let _ = fallback_win.show();
    });
    let handle = app.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            let st = handle.state::<Tally>();
            // The page asks about unsaved changes, then calls close_app.
            if st.ready.load(Ordering::SeqCst) && !st.allow_close.load(Ordering::SeqCst) {
                api.prevent_close();
                let _ = handle.emit(EV_REQUEST_CLOSE, ());
            } else {
                // The window is closing: Rust ends the entry session itself (A2), whatever the page did.
                handle.state::<seal_key::SealState>().end_session();
            }
        }
        WindowEvent::Destroyed => handle.state::<seal_key::SealState>().end_session(),
        WindowEvent::DragDrop(DragDropEvent::Enter { paths, .. }) => {
            let _ = handle.emit(EV_DRAG, paths.iter().any(|p| is_readable(p)));
        }
        WindowEvent::DragDrop(DragDropEvent::Leave) => {
            let _ = handle.emit(EV_DRAG, false);
        }
        WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => {
            let _ = handle.emit(EV_DRAG, false);
            open_paths(&handle, paths.clone());
        }
        _ => {}
    });
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        // Must be registered first: a second launch hands its files to this window and exits.
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            open_paths(app, args_to_paths(&argv, Path::new(&cwd)));
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(Tally::default())
        .manage(seal_key::SealState::default())
        .manage(trail::TrailState::default())
        .manage(project_file::ProjectState::default())
        .invoke_handler(tauri::generate_handler![ready, open_dialog, save_dialog, read_file, write_file, ask, set_title, close_app,
            seal_key::seal_key_status, seal_key::seal_key_create, seal_key::seal_join_request, seal_key::seal_sign,
            seal_key::seal_key_rotate, seal_key::seal_key_import_list, seal_key::entry_session_start, seal_key::entry_session_end,
            seal_key::entry_session_touch, trail::project_folder_choose, trail::trail_read, trail::trail_append,
            seal_net::tsa_request, seal_net::trust_list_fetch, net_consent::seal_net_consents, net_consent::seal_net_revoke,
            project_file::project_open, project_file::project_save_as, project_file::project_save,
            project_file::project_export, project_file::project_close])
        .setup(|app| {
            app.manage(net_consent::NetConsentState::native(app.handle().clone()));
            if cfg!(debug_assertions) {
                app.handle().plugin(tauri_plugin_log::Builder::default().level(log::LevelFilter::Info).build())?;
            }
            let data = portable_data_dir().or_else(|| app.path().app_data_dir().ok());
            if let Some(dir) = data {
                app.state::<Tally>().known.lock().unwrap().load(dir.join("known-files.json"));
                *app.state::<seal_key::SealState>().dir.lock().unwrap() = Some(dir);
            }
            build_main_window(app.handle())?;
            let cwd = std::env::current_dir().unwrap_or_default();
            open_paths(app.handle(), args_to_paths(&std::env::args().collect::<Vec<_>>(), &cwd));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Tally");

    app.run(|_app, _event| {
        // macOS delivers "Open with" and double-clicked files as an event, not as arguments.
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let tauri::RunEvent::Opened { urls } = _event {
            let paths = urls.into_iter().filter_map(|u| u.to_file_path().ok()).collect();
            open_paths(_app, paths);
        }
    });
}

#[cfg(test)]
mod security_tests;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_files_read_is_capped() {
        let dir = std::env::temp_dir().join(format!("tally-known-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let f = dir.join("known-files.json");
        let mut k = Known::default();
        fs::write(&f, serde_json::to_string(&vec!["/a"; 3]).unwrap()).unwrap();
        k.load(f.clone());
        assert_eq!(k.list.len(), 3);
        // too many names: the newest KNOWN_MAX are kept
        let many: Vec<String> = (0..KNOWN_MAX + 50).map(|i| format!("/p{i}")).collect();
        fs::write(&f, serde_json::to_string(&many).unwrap()).unwrap();
        k.load(f.clone());
        assert_eq!(k.list.len(), KNOWN_MAX);
        assert_eq!(k.list.last().map(String::as_str), Some(format!("/p{}", KNOWN_MAX + 49).as_str()));
        // a file over the cap is not read: empty list, no panic
        let big = format!("[{}\"/z\"]", "\"/aaaaaaaaaaaaaaaa\",".repeat(70_000));
        assert!(big.len() as u64 > KNOWN_FILE_MAX);
        fs::write(&f, big).unwrap();
        let mut k2 = Known::default();
        k2.load(f.clone());
        assert!(k2.list.is_empty());
        assert!(read_capped(&f, KNOWN_FILE_MAX).is_none());
        assert!(!f.exists() && dir.join("known-files.json.bak").exists(), "kept as .bak");
        k2.add(&[Path::new("/new")]);
        assert!(dir.join("known-files.json.bak").metadata().unwrap().len() > KNOWN_FILE_MAX, "the old list is untouched");
        // a second oversized file does not replace the first backup
        fs::write(&f, vec![b' '; KNOWN_FILE_MAX as usize + 5]).unwrap();
        Known::default().load(f.clone());
        assert!(dir.join("known-files.json.bak.1").exists() && dir.join("known-files.json.bak").exists());
        assert!(dir.join("known-files.json.bak").metadata().unwrap().len() > KNOWN_FILE_MAX + 100, "first backup kept");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn page_dialog_titles_are_marked() {
        assert_eq!(ask_title("Close without saving?"), "Tally asks: Close without saving?");
        // a page cannot start its title the way Rust's own consent dialog does
        let spoof = ask_title("\rTally: connect to a timestamp service?");
        assert!(spoof.starts_with("Tally asks: ") && !spoof.starts_with("Tally: "));
        assert_eq!(ask_title("a\nb\u{202e}c\u{200f}\u{2028}d\u{061c}"), "Tally asks: a bc d");
        // the window title: a name with bidi controls cannot display reversed
        assert_eq!(one_line("report\u{202e}fdp.csv \u{00b7} Tally", 300), "reportfdp.csv \u{00b7} Tally");
        let all = "a\u{202a}\u{202b}\u{202c}\u{202d}\u{202e}\u{2066}\u{2067}\u{2068}\u{2069}\u{200e}\u{200f}b";
        assert_eq!(one_line(all, 300), "ab");
        // padding and invisible format characters (sec-c review 29 Nov 2026)
        let padded = format!("Windows Security{}x.csv", " ".repeat(250));
        assert_eq!(one_line(&padded, 300), "Windows Security x.csv");
        assert_eq!(one_line("  a\u{3000}\u{3000}b\u{3164}\u{115F}\u{FFA0}c\t\n d  ", 300), "a b c d");
        assert_eq!(one_line("a\u{00ad}\u{034f}\u{180e}\u{fe0f}\u{e0001}\u{e0041}\u{fff9}\u{2064}b", 300), "ab");
        assert_eq!(one_line("a\u{2028}\u{2029}b", 300), "a b");
        assert_eq!(one_line(&"ab ".repeat(200), 5), "ab ab");
        assert_eq!(one_line("\u{2022} data \u{00b7} Tally", 300), "\u{2022} data \u{00b7} Tally");
        assert!(ask_title(&"x".repeat(1000)).chars().count() <= 12 + 120);
        let consent = net_consent::prompt_for(net_consent::Kind::Timestamp, "timestamp.sectigo.com", true);
        assert!(consent.title.starts_with("Tally: ") && !consent.title.starts_with("Tally asks: "));
    }

    #[test]
    fn reads_only_tables() {
        assert!(is_readable(Path::new("weights.CSV")));
        assert!(is_readable(Path::new("a.tsv")));
        assert!(is_readable(Path::new("Body weights.xlsx")), "a workbook is opened by the desktop too");
        assert!(!is_readable(Path::new("notes.txt")), ".txt is no longer read (29 Nov 2026)");
        assert!(!is_readable(Path::new("old.xls")));
        assert!(!is_readable(Path::new("notes.pdf")));
        assert!(!is_readable(Path::new("run.exe")));
    }

    #[test]
    fn reads_only_tables_the_user_chose() {
        let dir = strip_unc(fs::canonicalize(std::env::temp_dir()).unwrap()).join(format!("tally-chose-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let st = Tally::default();
        let t = dir.join("larvae.csv");
        fs::write(&t, "a\n").unwrap();
        assert!(!st.readable(&t), "a table the user never chose cannot be read");
        st.allow(&t);
        assert!(st.readable(&t) && st.allowed(&t));
        let upper = dir.join("LARVAE.csv");
        assert_eq!(st.readable(&upper), cfg!(windows), "case-insensitive on Windows only");
        let exe = dir.join("run.exe");
        fs::write(&exe, "x").unwrap();
        st.allow(&exe);
        assert!(!st.readable(&exe), "only tables are ever read");
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn suggests_only_safe_save_names() {
        assert_eq!(safe_file_name("CON.csv"), "_CON.csv");
        assert_eq!(safe_file_name("nul.tsv"), "_nul.tsv");
        assert_eq!(safe_file_name("LPT1.foo.csv"), "_LPT1.foo.csv");
        assert_eq!(safe_file_name("COM\u{b9}.csv"), "_COM\u{b9}.csv");
        assert_eq!(safe_file_name("console.csv"), "console.csv");
        assert_eq!(safe_file_name("../../etc/passwd.csv"), ".._.._etc_passwd.csv");
        assert_eq!(safe_file_name("report\u{202e}fdp.csv"), "report_fdp.csv");
        assert_eq!(safe_file_name("x. .csv"), "x.csv");
        assert_eq!(safe_file_name("a.csv "), "a.csv");
        assert_eq!(safe_file_name(".csv"), "Table.csv");
        assert_eq!(safe_file_name(&("a".repeat(300) + ".csv")).len(), 124);
        assert_eq!(safe_file_name("Tally figure.svg"), "Tally figure.svg");
    }

    #[test]
    fn decodes_page_paths() {
        assert_eq!(pct_decode("C%3A%5CData%5Clarvae%20day%2012.csv").as_deref(), Some(r"C:\Data\larvae day 12.csv"));
        assert_eq!(pct_decode("%ZZ"), None);
    }

    #[test]
    fn writes_atomically() {
        let dir = std::env::temp_dir().join(format!("tally-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let f = dir.join("t.csv");
        atomic_write(&f, b"a,b\r\n1,2\r\n").unwrap();
        atomic_write(&f, b"a,b\r\n3,4\r\n").unwrap();
        assert_eq!(fs::read(&f).unwrap(), b"a,b\r\n3,4\r\n");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1, "no temporary file left behind");
        fs::remove_dir_all(&dir).unwrap();
    }
}
