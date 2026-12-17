//! The project file, `.tally` (tally/docs/jobs/file-formats/SPEC.md, Part 1), on the desktop: opened and saved only
//! through shared/oscail-format (AGENTS.md rule 10), which checks every file it reads and writes a save under a
//! temporary name, reads it back and renames it into place (SPEC 1.1, C10).
//!
//! Where a path may come from (AGENTS.md rule 6): only the system's own Open or Save dialog shown here. The page
//! never names a path of its own: it gets back the path the dialog gave and may only hand that same path back.
//! Each path is canonicalised; its own name and the file it leads to must both end in `.tally`, so a link to any
//! other type of file is refused; it is checked again, the same way, just before every save, so a file swapped for a
//! link since it was chosen is not saved through. The file's size, time and fingerprint at open and after each save
//! are kept: a save is refused if the file changed outside Tally meanwhile (Save As stays open). A name typed in the
//! Save dialog without `.tally` never replaces a file that has the name with `.tally`. A save replaces the file by renaming (never by writing into it),
//! so a hard link to the project file keeps its old bytes. These paths are held here only: they never enter the
//! table scope of read_file and write_file in lib.rs, and those commands never reach a project file.
//!
//! What the page sends (PageProject) is checked before anything is written. This step carries the project's name,
//! each experiment's id and name, and its runs (runs.jsonl, SPEC 1.6.13; append only, refused by the library
//! otherwise). Every other file of an opened project is kept byte for byte; a JSON file is written again only when
//! a value the page sends changes it, keeping every field it does not set, numbers as they were written.
//!
//! Copyright (c) 2026 Daniel Brady. MIT License.

use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use oscail_format::json::{self, Json, Num};
use oscail_format::tally::{self as fmt, Access, Opened, SaveError, Slot, Work};
use serde::{Deserialize, Serialize};
use tauri::{State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const EXT: &str = "tally";
/// The longest project or experiment name (SPEC 1.6.2: 1 to 200 characters; the experiment's name likewise).
const NAME_MOST: usize = 200;
/// The longest runs.jsonl the page may send: the container's limit for one entry.
const RUNS_MOST_BYTES: usize = 256 << 20;
/// The most runs one experiment may hold when it is opened: the most the page keeps (project.js RUNS_MOST).
const OPEN_RUNS_MOST: usize = 1000;
/// The most bytes of runs.jsonl sent to the page at open, all experiments together (job project-file-2: a crafted
/// file may unpack to 1 GiB, and the page would get it all before refusing it).
const OPEN_RUNS_MOST_BYTES: usize = 64 << 20;

/// What the page sends to be saved.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PageProject {
    pub name: String,
    pub experiments: Vec<PageExperiment>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
#[serde(deny_unknown_fields)]
pub struct PageExperiment {
    /// UUID version 4, lower case (SPEC 1.4).
    pub id: String,
    pub name: String,
    /// The bytes of runs.jsonl as text, "" for none (TallyProjects.runsToJsonl). With `held`, only the runs to add.
    pub runs: String,
    /// At open: why the runs were not sent (`too-many-runs`, `too-large`, `not-text`); they stay in the file. Sent
    /// back as it came, `runs` then holds only the runs added since, which are saved after the file's own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub held: Option<String>,
}

/// The codes an open is refused with (`ProjectState::open_at`); project.js words each.
pub(crate) const OPEN_REFUSED: &[&str] = &["not-a-project", "cannot-read", "newer-tally", "damaged", "checks-fail", "cannot-check-yet"];

/// The reasons runs are held back at open (see `PageExperiment::held`).
const HELD: &[&str] = &["too-many-runs", "too-large", "not-text"];

/// What opening gives the page.
#[derive(Debug, Serialize)]
pub struct OpenedPage {
    /// The canonical path: the only one the page may save to.
    pub path: String,
    pub name: String,
    pub experiments: Vec<PageExperiment>,
    /// True for a file exported with "Include the data" unticked: the page says "Data not included" (SPEC 1.11).
    pub data_not_included: bool,
}

#[derive(Debug, Serialize)]
pub struct SavedPage {
    pub path: String,
    /// False when the last good save stays as it was (SPEC 1.1 step 5).
    pub last_good_replaced: bool,
}

/// The file on disk as Tally last saw it: size, modified time and fingerprint; None for no file there.
type Seen = Option<(u64, Option<std::time::SystemTime>, String)>;

fn seen(path: &Path) -> Result<Seen, String> {
    let m = match fs::metadata(path) {
        Ok(m) => m,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(super::friendly(&e, true)),
    };
    let sha = oscail_format::sha256_file(path).map_err(|_| "Tally could not read this file.".to_string())?;
    Ok(Some((m.len(), m.modified().ok(), sha)))
}

/// A project held for saving: the project as opened or last saved, the file as it was then, and whether this
/// session has saved to it yet (a place chosen in Save As and never saved to is dropped when its save fails).
#[derive(Clone)]
struct Held {
    work: Work,
    seen: Seen,
    saved: bool,
}

/// The project files chosen this session, by canonical path.
#[derive(Default)]
pub struct ProjectState {
    held: Mutex<HashMap<PathBuf, Held>>,
}

fn ext_is_tally(p: &Path) -> bool {
    p.extension().is_some_and(|e| e.to_string_lossy().eq_ignore_ascii_case(EXT))
}

/// The canonical path, every link followed, without Windows's `\\?\`. On Windows it is refused when a part of it
/// ends in a dot or a space or is a device name: without `\\?\` Windows reads such a name as another one
/// (`Data.` as `Data`), so the file checked would not be the file used (job project-file-2, item 5).
pub(crate) fn canonical(p: &Path) -> std::io::Result<PathBuf> {
    let c = fs::canonicalize(p).map(super::strip_unc)?;
    if cfg!(windows) && !win32_exact(&c) {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "A folder or file name here ends in a dot or a space, or is a name Windows keeps for itself, so Tally does not use it.",
        ));
    }
    Ok(c)
}

/// True when no part of the path ends in a dot or a space or is a Windows device name (CON, NUL, COM1, LPT1 and
/// the like, with or without an extension). Both separators count, so it reads a Windows path on any system.
pub(crate) fn win32_exact(p: &Path) -> bool {
    let s = p.to_string_lossy();
    s.split(['\\', '/']).filter(|c| !c.is_empty() && *c != "?" && *c != ".").all(|c| {
        let first = c.split('.').next().unwrap_or("").trim_end().to_ascii_lowercase();
        let device = matches!(first.as_str(), "con" | "prn" | "aux" | "nul" | "conin$" | "conout$")
            || (first.len() == 4 && (first.starts_with("com") || first.starts_with("lpt")) && first.as_bytes()[3].is_ascii_digit());
        !c.ends_with('.') && !c.ends_with(' ') && !device
    })
}

/// An existing project file chosen in the Open dialog: a `.tally` name leading, after every link, to a regular file
/// whose own name ends in `.tally`. Gives the canonical path.
pub(crate) fn chosen_existing(p: &Path) -> Result<PathBuf, String> {
    if !ext_is_tally(p) {
        return Err("Tally opens project files ending in .tally.".into());
    }
    let c = canonical(p).map_err(|e| super::friendly(&e, true))?;
    if !ext_is_tally(&c) {
        return Err("This name leads to a file that is not a Tally project, so Tally does not open it.".into());
    }
    if !fs::metadata(&c).map(|m| m.is_file()).unwrap_or(false) {
        return Err("This is not a file.".into());
    }
    Ok(c)
}

/// A place chosen in the Save dialog: an existing file there is held to the rules of `chosen_existing` (a link
/// included, even one leading nowhere); otherwise the folder must exist, and the path is its canonical path plus
/// the name.
pub(crate) fn chosen_new(p: &Path) -> Result<PathBuf, String> {
    if !ext_is_tally(p) {
        return Err("A Tally project file ends in .tally.".into());
    }
    if fs::symlink_metadata(p).is_ok() {
        return chosen_existing(p);
    }
    let name = p.file_name().ok_or("No file name given.")?;
    let dir = p.parent().filter(|d| !d.as_os_str().is_empty()).ok_or("No folder given.")?;
    let dir = canonical(dir).map_err(|_| "That folder does not exist.".to_string())?;
    if !dir.is_dir() {
        return Err("That folder does not exist.".into());
    }
    Ok(dir.join(name))
}

/// What must still hold just before a save's rename: the name leads to the place chosen, and its folder is the
/// folder held open since the guard was made (job project-file-2, item 4; `HeldDir` in lib.rs says what is left).
pub(crate) fn guard(path: &Path) -> Result<impl Fn() -> bool + '_, String> {
    let dir = path.parent().ok_or("No folder given.")?;
    let held = super::HeldDir::open(dir).map_err(|_| "That folder does not exist.".to_string())?;
    Ok(move || chosen_new(path).ok().as_deref() == Some(path) && held.still_at(dir))
}

/// The path from the Save dialog. Some dialogs (GTK) give the name as typed, without `.tally`: it is added, and if a
/// file already has the name so made, the save is refused, since the dialog asked about replacing only the name typed.
pub(crate) fn dialog_target(picked: PathBuf) -> Result<PathBuf, String> {
    if picked.extension().is_some() {
        return Ok(picked);
    }
    let p = picked.with_extension(EXT);
    if fs::symlink_metadata(&p).is_ok() {
        let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        return Err(format!("A file named {name} is already there. Nothing was saved; choose another name, or choose that file itself to replace it."));
    }
    Ok(p)
}

/// A moment in the file's form (SPEC 1.5 rule 4), from seconds since 1970 (UTC).
pub(crate) fn moment(secs: u64) -> String {
    let (days, rest) = ((secs / 86_400) as i64, secs % 86_400);
    // days to a civil date (Howard Hinnant's algorithm, public domain description)
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", rest / 3600, rest % 3600 / 60, rest % 60)
}

fn now() -> String {
    moment(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0))
}

/// A random UUID version 4, lower case (SPEC 1.4).
pub(crate) fn new_uuid() -> Result<String, String> {
    let mut b = [0u8; 16];
    getrandom::fill(&mut b).map_err(|_| "This computer's random source failed, so the project was not saved.".to_string())?;
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    let h: String = b.iter().map(|x| format!("{x:02x}")).collect();
    Ok(format!("{}-{}-{}-{}-{}", &h[..8], &h[8..12], &h[12..16], &h[16..20], &h[20..]))
}

fn name_ok(s: &str) -> bool {
    let n = s.chars().count();
    (1..=NAME_MOST).contains(&n) && !s.trim().is_empty()
}

fn check_page(p: &PageProject) -> Result<(), String> {
    if !name_ok(&p.name) {
        return Err("A project name has 1 to 200 characters.".into());
    }
    if p.experiments.is_empty() || p.experiments.len() > fmt::MAX_EXPERIMENTS {
        return Err("A project holds 1 to 200 experiments.".into());
    }
    let mut seen = std::collections::BTreeSet::new();
    for e in &p.experiments {
        if !fmt::is_uuid(&e.id) || !seen.insert(e.id.as_str()) {
            return Err("An experiment has no proper id of its own.".into());
        }
        if !name_ok(&e.name) {
            return Err("An experiment name has 1 to 200 characters.".into());
        }
        if e.runs.len() > RUNS_MOST_BYTES {
            return Err("The list of runs is too long to save.".into());
        }
    }
    Ok(())
}

type Obj = BTreeMap<String, Json>;

fn text(s: &str) -> Json {
    Json::Text(s.into())
}

fn read_obj(work: &Work, id: &str) -> Result<Option<Obj>, String> {
    let Some(b) = work.project.file(id) else { return Ok(None) };
    match json::parse_object(b, fmt::MAX_JSON_BYTES) {
        Ok(Json::Obj(o)) => Ok(Some(o)),
        _ => Err("A file inside the project cannot be read, so nothing was saved.".into()),
    }
}

/// Puts a file in place; an existing file is written again only if its bytes change.
fn put(work: &mut Work, slot: &Slot, bytes: Vec<u8>) -> Result<(), String> {
    let id = slot.id();
    let r = match work.project.file(&id) {
        Some(old) if old == &bytes[..] => return Ok(()),
        Some(_) => work.project.update_file(&id, bytes),
        None => work.project.add_file(fmt::MODULE, &id, &slot.path(), slot.media_type(), bytes),
    };
    r.map_err(|e| save_error(SaveError::Container(e)))
}

/// A JSON file with the fields the page sets: written again only if one of them changes, so its bytes stay as they
/// were otherwise (a numbers' spelling, field order).
fn put_obj(work: &mut Work, slot: &Slot, old: Option<Obj>, fresh: impl FnOnce() -> Obj, set: &[(&str, Json)]) -> Result<(), String> {
    let mut o = old.clone().unwrap_or_else(fresh);
    for (k, v) in set {
        o.insert((*k).into(), v.clone());
    }
    if old.as_ref() == Some(&o) {
        return Ok(());
    }
    put(work, slot, json::to_bytes(&Json::Obj(o)))
}

/// The page's project into the held one. Experiments the page does not send stay as they are.
fn apply(work: &mut Work, p: &PageProject, at: &str) -> Result<(), String> {
    check_page(p)?;
    work.project.manifest.project_name = p.name.clone();
    let old = read_obj(work, fmt::PROJECT_ID)?;
    let mut list: Vec<Json> = match old.as_ref().and_then(|o| o.get("experiments")) {
        Some(Json::List(l)) => l.clone(),
        Some(_) => return Err("A file inside the project cannot be read, so nothing was saved.".into()),
        None => Vec::new(),
    };
    for e in &p.experiments {
        if !list.iter().any(|x| x.get("id").and_then(Json::as_text) == Some(e.id.as_str())) {
            list.push(Json::Obj(Obj::from([("id".into(), text(&e.id)), ("archived".into(), Json::Bool(false))])));
        }
    }
    let project_id = if old.is_none() { new_uuid()? } else { String::new() };
    let num = |n: u64| Json::Num(Num::from(n));
    let fresh = || {
        Obj::from([
            ("format".into(), text(fmt::word::PROJECT)),
            ("id".into(), text(&project_id)),
            ("layout".into(), num(fmt::LAYOUT)),
            ("needs".into(), num(fmt::NEEDS)),
            ("needs_to_write".into(), num(fmt::NEEDS_TO_WRITE)),
            ("created".into(), text(at)),
            ("sheets".into(), Json::List(Vec::new())),
            ("study".into(), Json::Null),
        ])
    };
    let written_by = Json::Obj(Obj::from([("program".into(), text(fmt::PROGRAM)), ("version".into(), text(env!("CARGO_PKG_VERSION")))]));
    put_obj(work, &Slot::Project, old, fresh, &[("name", text(&p.name)), ("written_by", written_by), ("experiments", Json::List(list))])?;

    for e in &p.experiments {
        let slot = Slot::Experiment(e.id.clone());
        let old = read_obj(work, &slot.id())?;
        let fresh = || {
            Obj::from([
                ("format".into(), text(fmt::word::EXPERIMENT)),
                ("id".into(), text(&e.id)),
                ("layout".into(), num(fmt::LAYOUT)),
                // every experiment the page makes today begins at its Plan (decision of this job; see the log)
                ("way_in".into(), text("design")),
                ("created".into(), text(at)),
                ("uses".into(), Json::List(Vec::new())),
                ("seals".into(), Json::List(Vec::new())),
                ("trails".into(), Json::List(Vec::new())),
                ("state".into(), text("open")),
                ("copied_from".into(), Json::Null),
                ("recovered_from".into(), Json::Null),
            ])
        };
        put_obj(work, &slot, old, fresh, &[("name", text(&e.name))])?;
        let runs = Slot::Runs(e.id.clone());
        // runs.jsonl is optional: none is written for an experiment without runs; one that is there is never dropped
        match e.held.as_deref() {
            // held back at open: the file's runs stay, and the page's new runs go after them
            Some(why) if HELD.contains(&why) => {
                if !e.runs.is_empty() {
                    let mut all = work.project.file(&runs.id()).map(<[u8]>::to_vec).unwrap_or_default();
                    // a last run with no line feed gets one, so the first new run is never joined onto it
                    if all.last().is_some_and(|&b| b != b'\n') {
                        all.push(b'\n');
                    }
                    all.extend_from_slice(e.runs.as_bytes());
                    put(work, &runs, all)?;
                }
            }
            Some(_) => return Err("An experiment was sent back in a form Tally does not know, so nothing was saved.".into()),
            None if !e.runs.is_empty() || work.project.file(&runs.id()).is_some() => put(work, &runs, e.runs.clone().into_bytes())?,
            None => {}
        }
    }
    Ok(())
}

fn save_error(e: SaveError) -> String {
    // each ends in a next step; the work stays open here whatever happened (fix round 1 of job project-file-2)
    const AS: &str = "Your work is still open here: use Save As to save it under another name.";
    match e {
        SaveError::NotAllowed("newer-tally") => "This project was made by a newer Tally, so this one does not save into it. Update Tally, or use Save As to save your work under another name.".into(),
        SaveError::NotAllowed("moved") => "This file or its folder was moved or replaced since it was chosen. Nothing was saved; use Save As to save your work.".into(),
        SaveError::NotAllowed(code) => format!("This project cannot be saved ({code}). {AS}"),
        SaveError::Check { new, gone, .. } => {
            let mut codes: Vec<&str> = new.iter().chain(&gone).map(|f| f.rule).collect();
            codes.dedup();
            format!("Nothing was saved: the file would not pass its own checks ({}). {AS}", codes.join(", "))
        }
        // Never the detail of a refusal or of other errors: it may quote the file (oscail-format, `Refusal`).
        SaveError::Container(oscail_format::Error::Refused(r)) => format!("Nothing was saved: the file would not pass its own checks ({}). {AS}", r.rule.code()),
        // the system's own words (no path in them), or fixed ones
        SaveError::Container(oscail_format::Error::Io(e)) if e.raw_os_error().is_some() => {
            format!("Nothing was saved: {} Try again, or use Save As to save your work in another folder.", super::friendly(&e, false))
        }
        SaveError::Container(_) => format!("Nothing was saved: the file could not be written. {AS}"),
    }
}

fn text_field(work: &Work, id: &str, k: &str) -> Option<String> {
    read_obj(work, id).ok().flatten().and_then(|o| o.get(k).and_then(Json::as_text).map(str::to_string))
}

/// What the page is sent of each experiment at open: its id, name and runs. Runs the page could not keep (more than
/// it keeps, past `most_bytes` all together, or not UTF-8 text) are not sent: `held` says why, and the project opens
/// all the same (fix round 1 of job project-file-2: never refuse the whole project for its runs).
pub(crate) fn page_experiments(work: &Work, ids: &[String], most_bytes: usize) -> Vec<PageExperiment> {
    let mut total = 0usize;
    ids.iter()
        .map(|e| {
            let bytes = work.project.file(&Slot::Runs(e.clone()).id()).unwrap_or(&[]);
            // runs, not line feeds: a last line without one is a run too
            let count = bytes.split(|&b| b == b'\n').filter(|l| !l.is_empty()).count();
            let (runs, held) = match std::str::from_utf8(bytes) {
                Err(_) => (String::new(), Some("not-text")),
                Ok(_) if count > OPEN_RUNS_MOST => (String::new(), Some("too-many-runs")),
                Ok(_) if total.saturating_add(bytes.len()) > most_bytes => (String::new(), Some("too-large")),
                Ok(t) => {
                    total += t.len();
                    (t.to_string(), None)
                }
            };
            PageExperiment {
                id: e.clone(),
                name: text_field(work, &Slot::Experiment(e.clone()).id(), "name").unwrap_or_default(),
                runs,
                held: held.map(str::to_string),
            }
        })
        .collect()
}

impl ProjectState {
    /// Frees what is held for a project file: its project is no longer kept here, and it is chosen again (Open or
    /// Save As) before another save. A path not held is passed over.
    pub(crate) fn close(&self, path: &str) {
        self.held.lock().unwrap().remove(Path::new(path));
    }

    /// Opens a project file chosen by the person. Only a sound file opens for now: nothing failing, nothing the
    /// library leaves to other verifiers (seals, signature, trail), written by a Tally that this one may write for.
    pub(crate) fn open_at(&self, path: PathBuf) -> Result<OpenedPage, String> {
        // a refusal is a code (OPEN_REFUSED); the page words it through tr() (fix round 1 of job project-file-2)
        let code = |c: &str| {
            debug_assert!(OPEN_REFUSED.contains(&c));
            c.to_string()
        };
        let path = chosen_existing(&path).map_err(|_| code("not-a-project"))?;
        let meta = fs::metadata(&path).map_err(|_| code("cannot-read"))?;
        let (work, sha) = match fmt::open(&path).map_err(|_| code("cannot-read"))? {
            Opened::NotATallyFile => return Err(code("not-a-project")),
            Opened::NewerContainer => return Err(code("newer-tally")),
            Opened::Dead { .. } => return Err(code("damaged")),
            Opened::Read { work, file_sha256 } => (work, file_sha256),
        };
        // the size and time taken before the fingerprint: a change while opening shows as a change at the next save
        let seen = Some((meta.len(), meta.modified().ok(), sha));
        let r = work.at_open();
        if r.access != Access::Full {
            return Err(code("newer-tally"));
        }
        if !r.sound() {
            return Err(code("checks-fail"));
        }
        if !r.not_judged.is_empty() {
            return Err(code("cannot-check-yet"));
        }
        let name = text_field(&work, fmt::PROJECT_ID, "name").unwrap_or_else(|| work.project.manifest.project_name.clone());
        let experiments = page_experiments(&work, &r.experiments, OPEN_RUNS_MOST_BYTES);
        let key = path.to_string_lossy().into_owned();
        let data_not_included = fmt::data_not_included(&work);
        self.held.lock().unwrap().insert(path, Held { work, seen, saved: true });
        Ok(OpenedPage { path: key, name, experiments, data_not_included })
    }

    /// A place chosen in the Save dialog becomes a place this session may save to. `from` (a path held here) gives
    /// the project to save there, with every file it holds; otherwise the project is new.
    pub(crate) fn target(&self, path: &Path, from: Option<&str>) -> Result<String, String> {
        let path = chosen_new(path)?;
        let mut held = self.held.lock().unwrap();
        let work = match from {
            Some(f) => held.get(Path::new(f)).map(|h| h.work.clone()).ok_or("Tally can only copy a project you opened or saved.")?,
            None => Work::new(""),
        };
        // what is there now, if anything (the person agreed in the dialog to replace it): a later change is refused
        let seen = seen(&path)?;
        let key = path.to_string_lossy().into_owned();
        held.insert(path, Held { work, seen, saved: false });
        Ok(key)
    }

    /// Writes one experiment of a project held here (opened or saved this session) to a new place chosen in the Save dialog,
    /// as a file of its own with a new project id (`fmt::export_experiment`, SPEC 1.11): other experiments, history and
    /// people files never go; with `include_data` false the data go no more, and each is named in `left_out`. The copy is not held: it is never a place the page may save to, and the
    /// project it came from is not changed. An export never replaces a file that was not chosen by name in the dialog.
    pub(crate) fn export_at(&self, to: &Path, from: &str, experiment: &str, include_data: bool) -> Result<String, String> {
        let to = chosen_new(to)?;
        let work = {
            let held = self.held.lock().unwrap();
            match held.get(Path::new(from)) {
                Some(h) if h.saved => h.work.clone(),
                _ => return Err("Tally can only export a project you opened or saved. Save it first.".into()),
            }
        };
        if to == Path::new(from) {
            return Err("Choose a different file: an export never replaces the project it comes from.".into());
        }
        let still_ok = guard(&to)?;
        let new_id = new_uuid()?;
        let mut copy = fmt::export_experiment(&work, experiment, include_data, &new_id).map_err(|_| "Tally could not prepare the export. Nothing was written.".to_string())?;
        fmt::save_checked(&mut copy, &to, still_ok).map_err(save_error)?;
        Ok(to.to_string_lossy().into_owned())
    }

    /// Saves the page's project to a path held here, through the library's checked save. A refused save changes
    /// nothing: not the file, not the last good save, not the project held here.
    pub(crate) fn save_at(&self, path: &str, page: PageProject) -> Result<SavedPage, String> {
        let path = PathBuf::from(path);
        let mut held = self.held.lock().unwrap();
        let Some(h) = held.get(&path) else {
            return Err("Tally can only save a project to a file you opened or chose in a Save dialog.".into());
        };
        let (h_seen, h_saved) = (h.seen.clone(), h.saved);
        let attempt = (|| {
            let still_ok = guard(&path)?;
            if !still_ok() {
                return Err("This file was moved or replaced since it was chosen. Nothing was saved; use Save As to save your work.".to_string());
            }
            if seen(&path)? != h_seen {
                return Err("This file was changed outside Tally since it was opened or last saved. Nothing was saved, so that change is kept; use Save As to save your work under another name.".to_string());
            }
            let mut next = held.get(&path).map(|h| h.work.clone()).ok_or("Tally can only save a project to a file you opened or chose in a Save dialog.")?;
            apply(&mut next, &page, &now())?;
            let saved = fmt::save_checked(&mut next, &path, still_ok).map_err(save_error)?;
            Ok((next, saved))
        })();
        match attempt {
            Ok((work, saved)) => {
                let seen = seen(&path).ok().flatten().filter(|s| s.2 == saved.file_sha256);
                held.insert(path.clone(), Held { work, seen, saved: true });
                Ok(SavedPage { path: path.to_string_lossy().into_owned(), last_good_replaced: saved.last_good_replaced })
            }
            Err(e) => {
                if !h_saved {
                    held.remove(&path);
                }
                Err(e)
            }
        }
    }
}

/* ---------- commands called by the page ---------- */

/// The system's Open dialog for a project file, then opening it. None when the person cancels.
#[tauri::command]
pub async fn project_open(window: WebviewWindow, st: State<'_, ProjectState>) -> Result<Option<OpenedPage>, String> {
    let picked = window.dialog().file().set_parent(&window).set_title("Open a project").add_filter("Tally project", &[EXT]).blocking_pick_file();
    let Some(path) = picked.and_then(|f| f.into_path().ok()) else { return Ok(None) };
    st.open_at(path).map(Some)
}

/// The system's Save dialog for a project file. `from` is a project file opened or saved this session whose files
/// go with it (Save As); none for a new project. Gives the path to save to, or None when the person cancels.
#[tauri::command]
pub async fn project_save_as(window: WebviewWindow, st: State<'_, ProjectState>, name: String, from: Option<String>) -> Result<Option<String>, String> {
    let safe = super::safe_file_name(&format!("{name}.{EXT}"));
    let picked = window.dialog().file().set_parent(&window).set_title("Save the project").set_file_name(&safe).add_filter("Tally project", &[EXT]).blocking_save_file();
    let Some(path) = picked.and_then(|f| f.into_path().ok()) else { return Ok(None) };
    st.target(&dialog_target(path)?, from.as_deref()).map(Some)
}

/// The system's Save dialog for an export of a project held here, then the export. `include_data` is the page's tick
/// "Include the data" (the page's default is TallyProjects.DEFAULT_INCLUDE_DATA; a missing value is read as unticked, the
/// safe side). `experiment` is the one experiment exported. None when the person cancels.
#[tauri::command]
pub async fn project_export(window: WebviewWindow, st: State<'_, ProjectState>, name: String, from: String, experiment: String, include_data: Option<bool>) -> Result<Option<String>, String> {
    let safe = super::safe_file_name(&format!("{name}.{EXT}"));
    let picked = window.dialog().file().set_parent(&window).set_title("Export experiment").set_file_name(&safe).add_filter("Tally project", &[EXT]).blocking_save_file();
    let Some(path) = picked.and_then(|f| f.into_path().ok()) else { return Ok(None) };
    st.export_at(&dialog_target(path)?, &from, &experiment, include_data.unwrap_or(false)).map(Some)
}

/// Frees what is held for a project the page has closed (job project-file-2).
#[tauri::command]
pub async fn project_close(st: State<'_, ProjectState>, path: String) -> Result<(), String> {
    st.close(&path);
    Ok(())
}

/// Saves the page's project to a path the dialogs above gave.
#[tauri::command]
pub async fn project_save(st: State<'_, ProjectState>, path: String, project: PageProject) -> Result<SavedPage, String> {
    st.save_at(&path, project)
}

#[cfg(test)]
#[path = "project_file_tests.rs"]
mod tests;
