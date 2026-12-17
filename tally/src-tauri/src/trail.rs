//! Trail files (tally/audit/NOTES.md, D task 1; TA-SH-10): the person's own audit trail in the project folder they
//! chose, one canonical entry per line (tally/audit/trailfile.mjs). Rust only reads the file and appends to it:
//! - the folder is one the person picked in the system's folder dialog this session (`project_folder_choose`); the
//!   page never names a path;
//! - the file is `trail/<listId>.jsonl` inside it, named from this computer's own key list, so a person writes only
//!   their own trail (A1: `who.userId` is the listId);
//! - an append is one line, refused unless the project's entry session is open (A2, so a locked project writes
//!   nothing); the file is opened for appending only, never truncated or rewritten, and the call returns only after
//!   the bytes are flushed to disk;
//! - neither the folder nor the file may be a link that leads outside the folder.
//!
//! Checking what the lines say (signatures, chain, torn lines) is `tally/audit`'s work, not this module's.
//!
//! Copyright (c) 2026 Daniel Brady. MIT License.

use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use tauri::WebviewWindow;
use tauri_plugin_dialog::DialogExt;

use crate::seal_key::SealState;

/// The sub-folder of the project folder that holds the trail files.
pub const TRAIL_DIR: &str = "trail";
/// As `tally/audit/trailfile.mjs` LIMITS: the largest file read, and the longest line (its line feed included).
pub const MAX_FILE: u64 = 256 * 1024 * 1024;
pub const MAX_LINE: usize = 1024 * 1024 + 1;
const MAX_PROJECT: usize = 200;

#[derive(Debug, Serialize, PartialEq)]
pub struct TrailError {
    pub code: &'static str,
    pub message: String,
}

pub type Res<T> = Result<T, TrailError>;

fn err(code: &'static str, message: impl Into<String>) -> TrailError {
    TrailError { code, message: message.into() }
}

fn io_err(e: &io::Error, reading: bool) -> TrailError {
    match e.kind() {
        io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem => err(
            "trail-read-only",
            "Your computer did not allow Tally to write to the project folder, so your change was not recorded. The folder may be read-only.",
        ),
        _ if reading => err("trail-unreadable", "Tally could not read the audit trail in the project folder."),
        _ => err("trail-unwritable", "Tally could not record your change in the project folder's audit trail."),
    }
}

/// The trail file name for a key list id: `ed25519:` and 32 lower-case hex characters (S1) become
/// `ed25519-<hex>.jsonl` (a colon cannot be in a Windows file name). Anything else is refused.
pub fn file_name(list_id: &str) -> Res<String> {
    let hex = list_id.strip_prefix("ed25519:").unwrap_or("");
    if hex.len() == 32 && hex.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) {
        Ok(format!("ed25519-{hex}.jsonl"))
    } else {
        Err(err("trail-person-bad", "Tally cannot name a trail file for this key list."))
    }
}

/// Why a chosen folder cannot be used: canonical's own words for a name it refuses (on Windows, one ending in a dot or
/// a space, or a device name), otherwise "could not be found" (win-fix round 1).
fn folder_err(e: &io::Error) -> TrailError {
    if e.kind() == io::ErrorKind::InvalidInput {
        err("trail-folder-name", e.to_string())
    } else {
        err("trail-folder-missing", "The project folder could not be found.")
    }
}

/// The project folder the person chose, as the system resolves it (links followed once, at the choice), in the one
/// canonical form `is_file_at` and `HeldDir::still_at` compare with (no `\\?\` on Windows; job win-fix, F1).
pub fn resolve_folder(chosen: &Path) -> Res<PathBuf> {
    let real = crate::project_file::canonical(chosen).map_err(|e| folder_err(&e))?;
    if !real.is_dir() {
        return Err(err("trail-folder-missing", "The project folder could not be found."));
    }
    Ok(real)
}

/// The trail file's path, after checking the chosen folder still resolves to itself and that neither `trail/` nor
/// the file is a link (a link could lead the append outside the folder). `create` makes `trail/` when missing.
fn trail_path(folder: &Path, list_id: &str, create: bool) -> Res<PathBuf> {
    let name = file_name(list_id)?;
    if crate::project_file::canonical(folder).ok().as_deref() != Some(folder) {
        return Err(err("trail-folder-moved", "The project folder has moved or changed. Choose it again."));
    }
    let dir = folder.join(TRAIL_DIR);
    match fs::symlink_metadata(&dir) {
        Ok(m) if m.is_dir() => {}
        Ok(_) => return Err(err("trail-not-a-file", "The project folder's trail folder is a link or a file, so Tally will not use it.")),
        Err(e) if e.kind() == io::ErrorKind::NotFound && create => fs::create_dir(&dir).map_err(|e| io_err(&e, false))?,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(dir.join(name)),
        Err(e) => return Err(io_err(&e, !create)),
    }
    let path = dir.join(name);
    match fs::symlink_metadata(&path) {
        Ok(m) if m.is_file() => Ok(path),
        Ok(_) => Err(err("trail-not-a-file", "The trail file is a link or a folder, so Tally will not use it.")),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(path),
        Err(e) => Err(io_err(&e, !create)),
    }
}

/// After opening: the open file must be the file now at the path checked, that path still inside the folder, a plain
/// file with no other name (a hard link would carry the append to a file elsewhere). The canonical path is taken
/// again and the open handle compared with the file at it, so a file swapped in after the open is refused (engine
/// review 29 Nov 2026, 1(b) caveat 4); the name count comes from the handle on Windows as on Unix (caveat 5).
fn still_inside(folder: &Path, path: &Path, file: &fs::File) -> Res<()> {
    let refused = || err("trail-not-a-file", "The trail file is a link or a folder, so Tally will not use it.");
    let real = crate::project_file::canonical(path).map_err(|_| refused())?;
    let inside = real.parent() == Some(&folder.join(TRAIL_DIR));
    let meta = file.metadata().map_err(|_| refused())?;
    let id = crate::file_id(file).map_err(|_| refused())?;
    if !inside || !meta.is_file() || id.links != 1 || !crate::is_file_at(file, &real) {
        return Err(refused());
    }
    Ok(())
}

/// The whole trail file as bytes; empty when there is none yet. Larger than MAX_FILE is refused.
pub fn read(folder: &Path, list_id: &str) -> Res<Vec<u8>> {
    let path = trail_path(folder, list_id, false)?;
    let mut file = match fs::File::open(&path) {
        Ok(f) => f,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(io_err(&e, true)),
    };
    still_inside(folder, &path, &file)?;
    let mut bytes = Vec::new();
    // Reads at most one byte past the limit, so a file that grows while read is still refused, never loaded whole.
    (&mut file).take(MAX_FILE + 1).read_to_end(&mut bytes).map_err(|e| io_err(&e, true))?;
    if bytes.len() as u64 > MAX_FILE {
        return Err(err("trail-too-large", "The audit trail file is larger than Tally reads (256 MB)."));
    }
    Ok(bytes)
}

/// Checks one line for appending: text ending in exactly one line feed, no other line feed or carriage return,
/// at most MAX_LINE bytes. One extra line feed may come first: tally/audit closes a torn last line with it
/// (trailfile.mjs, openTrail), so a torn line stays in the file as its own line and is reported on every read.
pub fn check_line(text: &str) -> Res<()> {
    let line = text.strip_prefix('\n').unwrap_or(text);
    let body = line.strip_suffix('\n').ok_or_else(|| err("trail-line-bad", "A trail line must end with a line feed."))?;
    if body.is_empty() || body.contains(['\n', '\r']) {
        return Err(err("trail-line-bad", "A trail line must be one entry on one line."));
    }
    if line.len() > MAX_LINE {
        return Err(err("trail-line-bad", "The trail line is longer than Tally writes (1 MB)."));
    }
    Ok(())
}

/// Appends `line` to the end of the person's trail file, creating it if needed, and returns only once it is
/// flushed to disk. Opened for appending only: the file is never truncated, and every write lands at its end.
pub fn append(folder: &Path, list_id: &str, line: &str) -> Res<()> {
    append_hooked(folder, list_id, line, || {})
}

/// `append`, with `between` run after the checks and before the file is made (for tests of a swap there).
pub(crate) fn append_hooked(folder: &Path, list_id: &str, line: &str, between: impl Fn()) -> Res<()> {
    check_line(line)?;
    let path = trail_path(folder, list_id, true)?;
    let refused = || err("trail-not-a-file", "The trail folder is a link or was moved, so Tally will not use it.");
    // The trail folder is held open and checked again just before the file is made, so a folder swapped for a
    // junction or link meanwhile gets no file (sec4a review of file-scope, C; HeldDir in lib.rs says what is left).
    let dir = folder.join(TRAIL_DIR);
    let held = crate::HeldDir::open(&dir).map_err(|_| refused())?;
    between();
    if fs::symlink_metadata(&dir).map(|m| !m.is_dir()).unwrap_or(true) || !held.still_at(&dir) {
        return Err(refused());
    }
    // A new file is made with create_new, which never follows a link (not even one put there after the check);
    // an existing one is opened without create, so a link swapped in can never make a file elsewhere.
    let (mut file, made) = match OpenOptions::new().append(true).create_new(true).open(&path) {
        Ok(f) => (f, true),
        Err(e) if e.kind() == io::ErrorKind::AlreadyExists => (OpenOptions::new().append(true).open(&path).map_err(|e| io_err(&e, false))?, false),
        Err(e) => return Err(io_err(&e, false)),
    };
    if let Err(e) = still_inside(folder, &path, &file) {
        // a file this call made, empty, where it should not be: taken away again (best effort)
        if made && file.metadata().map(|m| m.len() == 0).unwrap_or(false) {
            drop(file);
            let _ = fs::remove_file(&path);
        }
        return Err(e);
    }
    file.write_all(line.as_bytes()).map_err(|e| io_err(&e, false))?;
    file.sync_all().map_err(|e| io_err(&e, false))?;
    // The file's name is on disk only once its folders are flushed too (Unix; Windows does not open folders so).
    // Done on every append, so a flush that failed once is made again by the next.
    #[cfg(unix)]
    for dir in [folder.join(TRAIL_DIR), folder.to_path_buf()] {
        fs::File::open(&dir).and_then(|d| d.sync_all()).map_err(|e| io_err(&e, false))?;
    }
    Ok(())
}

/* ---------- Tauri commands ---------- */

/// The project folders the person chose this session, by project id, and one append at a time.
#[derive(Default)]
pub struct TrailState {
    folders: Mutex<HashMap<String, PathBuf>>,
    write: Mutex<()>,
}

impl TrailState {
    pub fn set_folder(&self, project: &str, folder: PathBuf) {
        self.folders.lock().unwrap_or_else(|e| e.into_inner()).insert(project.to_owned(), folder);
    }
    pub fn folder(&self, project: &str) -> Res<PathBuf> {
        self.folders
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(project)
            .cloned()
            .ok_or_else(|| err("trail-no-folder", "Choose the project folder first."))
    }
}

fn check_project(project: &str) -> Res<()> {
    let ok = !project.is_empty() && project.len() <= MAX_PROJECT && project.trim() == project && !project.chars().any(char::is_control);
    if ok { Ok(()) } else { Err(err("trail-project-bad", "The project id cannot be used.")) }
}

fn own_list_id(seal: &SealState) -> Res<String> {
    seal.own_list_id().map_err(|e| err("trail-no-key", e.message))
}

/// The person picks the project's folder in the system's dialog; only that folder is used for `project`'s trail.
/// Returns the folder's path, or None when the dialog is cancelled.
#[tauri::command]
pub async fn project_folder_choose(window: WebviewWindow, st: tauri::State<'_, TrailState>, project: String) -> Res<Option<String>> {
    check_project(&project)?;
    let Some(picked) = window.dialog().file().set_parent(&window).blocking_pick_folder() else { return Ok(None) };
    let chosen = picked.into_path().map_err(|_| err("trail-folder-missing", "The project folder could not be found."))?;
    let real = resolve_folder(&chosen)?;
    st.set_folder(&project, real.clone());
    Ok(Some(real.to_string_lossy().into_owned()))
}

/// The person's own trail file for `project`, as bytes (empty when there is none yet).
#[tauri::command]
pub async fn trail_read(st: tauri::State<'_, TrailState>, seal: tauri::State<'_, SealState>, project: String) -> Result<tauri::ipc::Response, TrailError> {
    check_project(&project)?;
    let folder = st.folder(&project)?;
    let id = own_list_id(&seal)?;
    read(&folder, &id).map(tauri::ipc::Response::new)
}

/// Appends one line to the person's own trail file for `project` and returns once it is on disk. Refused while the
/// project's entry session is closed (locked, closed or never unlocked).
#[tauri::command]
pub async fn trail_append(st: tauri::State<'_, TrailState>, seal: tauri::State<'_, SealState>, project: String, line: String) -> Res<()> {
    append_for(&st, &seal, &project, &line)
}

pub fn append_for(st: &TrailState, seal: &SealState, project: &str, line: &str) -> Res<()> {
    check_project(project)?;
    if seal.session_project().as_deref() != Some(project) {
        return Err(err("trail-locked", "This project is locked, so Tally cannot record your change. Unlock it to enter data."));
    }
    let folder = st.folder(project)?;
    let id = own_list_id(seal)?;
    let _one = st.write.lock().unwrap_or_else(|e| e.into_inner());
    append(&folder, &id, line)
}

#[cfg(test)]
#[path = "trail_tests.rs"]
mod tests;
