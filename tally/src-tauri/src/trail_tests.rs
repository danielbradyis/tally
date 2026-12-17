//! Tests for trail.rs and the entry session's inactivity lock (tally/audit/NOTES.md, D task 1).
//! Copyright (c) 2026 Daniel Brady. MIT License.

use super::*;
use crate::seal_key::presence::{PresenceCheck, PresenceOutcome};
use crate::seal_key::{EntrySession, LOCK_MAX_MINUTES, Now, live_session, tighter};
use std::time::SystemTime;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

const ID: &str = "ed25519:0123456789abcdef0123456789abcdef";
const LINE: &str = "{\"seq\":1}\n";

fn temp_dir() -> PathBuf {
    static N: AtomicUsize = AtomicUsize::new(0);
    let d = std::env::temp_dir().join(format!("tally-trail-test-{}-{}", std::process::id(), N.fetch_add(1, Ordering::SeqCst)));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    crate::strip_unc(fs::canonicalize(d).unwrap())
}

fn project_dir() -> PathBuf {
    let d = temp_dir().join("project");
    fs::create_dir(&d).unwrap();
    d
}

fn file_of(folder: &Path) -> PathBuf {
    folder.join(TRAIL_DIR).join("ed25519-0123456789abcdef0123456789abcdef.jsonl")
}

/// A SealState whose data folder holds a key pointer naming list ID (only its non-secret fields are read here).
fn seal_with_key() -> SealState {
    let data = temp_dir();
    let info = serde_json::json!({ "key": "", "keyId": ID, "created": "2026-01-10", "expires": "2028-01-10", "label": "" });
    let pointer = serde_json::json!({ "format": "tally-seal-key", "version": 1, "owner": "Aoife", "current": info,
        "previous": null, "list": { "format": "tally-keys", "version": 1, "listId": ID, "owner": "Aoife", "events": [] } });
    fs::write(data.join("seal-key.json"), serde_json::to_vec(&pointer).unwrap()).unwrap();
    let st = SealState::default();
    *st.dir.lock().unwrap() = Some(data);
    st
}

fn open(seal: &SealState, project: &str, minutes: Option<u32>) {
    *seal.entry_session.lock().unwrap() = Some(EntrySession::new(project, minutes, Now::current()).unwrap());
}

#[test]
fn file_names_come_only_from_a_key_id() {
    assert_eq!(file_name(ID).unwrap(), "ed25519-0123456789abcdef0123456789abcdef.jsonl");
    for bad in ["", "ed25519:", "ed25519:0123456789ABCDEF0123456789abcdef", "ed25519:../../../../etc/passwd000000000",
        "ed25519:0123456789abcdef0123456789abcde", "ed25519:0123456789abcdef0123456789abcdef0", "p256:0123456789abcdef0123456789abcdef",
        "ed25519:0123456789abcdef/123456789abcdef"] {
        assert_eq!(file_name(bad).unwrap_err().code, "trail-person-bad", "{bad}");
    }
}

#[test]
fn append_adds_at_the_end_and_never_truncates() {
    let folder = project_dir();
    assert_eq!(read(&folder, ID).unwrap(), b"", "no file yet reads as empty");
    append(&folder, ID, LINE).unwrap();
    append(&folder, ID, "{\"seq\":2}\n").unwrap();
    assert_eq!(fs::read(file_of(&folder)).unwrap(), b"{\"seq\":1}\n{\"seq\":2}\n");
    // Bytes already there (even a torn last line) stay exactly as they were; the closing line feed comes first.
    fs::write(file_of(&folder), b"old\n{\"torn\"").unwrap();
    append(&folder, ID, "\n{\"seq\":3}\n").unwrap();
    assert_eq!(read(&folder, ID).unwrap(), b"old\n{\"torn\"\n{\"seq\":3}\n");
    // A refused line changes nothing.
    assert!(append(&folder, ID, "{\"a\":1}").is_err());
    assert_eq!(read(&folder, ID).unwrap(), b"old\n{\"torn\"\n{\"seq\":3}\n");
}

#[test]
fn append_returns_only_after_flushing_and_opens_for_append_only() {
    // What is returned is readable through a separate handle at once; the code flushes before it returns.
    let folder = project_dir();
    append(&folder, ID, LINE).unwrap();
    assert_eq!(fs::read(file_of(&folder)).unwrap(), LINE.as_bytes());
    let src = include_str!("trail.rs");
    let body = &src[src.find("pub fn append(").unwrap()..src.find("/* ---------- Tauri commands").unwrap()];
    let write = body.find("write_all").unwrap();
    let sync = body.find("file.sync_all().map_err").unwrap();
    assert!(write < sync && sync < body.rfind("Ok(())").unwrap(), "sync_all after the write and before Ok");
    assert!(body.contains(".append(true)"));
    for banned in ["truncate(", "File::create(", "set_len(", "fs::write(", "rename("] {
        assert!(!src.contains(banned), "trail.rs must not use {banned}");
    }
}

#[test]
fn lines_are_checked() {
    assert!(check_line(LINE).is_ok());
    assert!(check_line("\n{\"seq\":1}\n").is_ok(), "closing a torn line first");
    for bad in ["{\"seq\":1}", "", "\n", "\n\n", "a\nb\n", "a\r\n", "\n\na\n", "a\n\n"] {
        assert_eq!(check_line(bad).unwrap_err().code, "trail-line-bad", "{bad:?}");
    }
    let long = format!("{}\n", "x".repeat(MAX_LINE - 1));
    assert!(check_line(&long).is_ok());
    let too_long = format!("{}\n", "x".repeat(MAX_LINE));
    assert!(check_line(&too_long).is_err());
}

/// Runs on Windows too (sec4a review, D), where making links needs Developer Mode; without it nothing is checked.
#[test]
fn refuses_paths_outside_the_project() {
    let symlink = |t: &Path, l: &Path| -> io::Result<()> {
        #[cfg(unix)]
        return std::os::unix::fs::symlink(t, l);
        #[cfg(windows)]
        return if t.is_dir() { std::os::windows::fs::symlink_dir(t, l) } else { std::os::windows::fs::symlink_file(t, l) };
    };
    // trail/ as a link to a folder outside the project.
    let folder = project_dir();
    let outside = temp_dir();
    if symlink(&outside, &folder.join(TRAIL_DIR)).is_err() {
        return;
    }
    assert_eq!(append(&folder, ID, LINE).unwrap_err().code, "trail-not-a-file");
    assert_eq!(read(&folder, ID).unwrap_err().code, "trail-not-a-file");
    assert_eq!(fs::read_dir(&outside).unwrap().count(), 0, "nothing written outside");

    // The trail file as a link to a file outside the project.
    let folder = project_dir();
    let target = temp_dir().join("victim.txt");
    fs::write(&target, b"keep").unwrap();
    fs::create_dir(folder.join(TRAIL_DIR)).unwrap();
    symlink(&target, &file_of(&folder)).unwrap();
    assert_eq!(append(&folder, ID, LINE).unwrap_err().code, "trail-not-a-file");
    assert_eq!(read(&folder, ID).unwrap_err().code, "trail-not-a-file");
    assert_eq!(fs::read(&target).unwrap(), b"keep");

    // A dangling link is refused too (append would otherwise create its target).
    let folder = project_dir();
    let gone = temp_dir().join("made-by-append.txt");
    fs::create_dir(folder.join(TRAIL_DIR)).unwrap();
    symlink(&gone, &file_of(&folder)).unwrap();
    assert!(append(&folder, ID, LINE).is_err());
    assert!(!gone.exists());

    // The chosen folder replaced by a link after it was chosen.
    let base = temp_dir();
    let folder = base.join("chosen");
    fs::create_dir(&folder).unwrap();
    let real = resolve_folder(&folder).unwrap();
    fs::remove_dir(&folder).unwrap();
    let elsewhere = temp_dir();
    symlink(&elsewhere, &folder).unwrap();
    assert_eq!(append(&real, ID, LINE).unwrap_err().code, "trail-folder-moved");
    assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0);

    // A hard link to a file elsewhere (same disk) is refused: the append would land in that file.
    let folder = project_dir();
    let victim = folder.join("victim.txt");
    fs::write(&victim, b"keep").unwrap();
    fs::create_dir(folder.join(TRAIL_DIR)).unwrap();
    fs::hard_link(&victim, file_of(&folder)).unwrap();
    assert_eq!(append(&folder, ID, LINE).unwrap_err().code, "trail-not-a-file");
    assert_eq!(fs::read(&victim).unwrap(), b"keep");
}

#[test]
fn appends_from_many_threads_each_land_whole() {
    let seal = std::sync::Arc::new(seal_with_key());
    let st = std::sync::Arc::new(TrailState::default());
    let folder = project_dir();
    st.set_folder("p-1", folder.clone());
    open(&seal, "p-1", None);
    let threads: Vec<_> = (0..8)
        .map(|t| {
            let (seal, st) = (seal.clone(), st.clone());
            std::thread::spawn(move || {
                for i in 0..25 {
                    append_for(&st, &seal, "p-1", &format!("{{\"t\":{t},\"i\":{i}}}\n")).unwrap();
                }
            })
        })
        .collect();
    threads.into_iter().for_each(|h| h.join().unwrap());
    let text = String::from_utf8(read(&folder, ID).unwrap()).unwrap();
    let mut lines: Vec<&str> = text.lines().collect();
    assert_eq!(lines.len(), 200);
    lines.sort();
    lines.dedup();
    assert_eq!(lines.len(), 200, "no line lost, doubled or interleaved");
}

#[test]
fn trail_folder_or_file_that_is_not_a_plain_file_is_refused() {
    let folder = project_dir();
    fs::write(folder.join(TRAIL_DIR), b"a file").unwrap();
    assert_eq!(append(&folder, ID, LINE).unwrap_err().code, "trail-not-a-file");
    let folder = project_dir();
    fs::create_dir_all(file_of(&folder)).unwrap();
    assert_eq!(append(&folder, ID, LINE).unwrap_err().code, "trail-not-a-file");
    assert_eq!(read(&folder, ID).unwrap_err().code, "trail-not-a-file");
}

#[test]
fn append_needs_the_projects_open_session_and_a_chosen_folder() {
    let seal = seal_with_key();
    let st = TrailState::default();
    let folder = project_dir();
    let code = |seal: &SealState, project: &str| append_for(&st, seal, project, LINE).map_err(|e| e.code);
    assert_eq!(code(&seal, "p-1"), Err("trail-locked"), "never unlocked");
    open(&seal, "p-2", None);
    assert_eq!(code(&seal, "p-1"), Err("trail-locked"), "another project's session");
    open(&seal, "p-1", None);
    assert_eq!(code(&seal, "p-1"), Err("trail-no-folder"));
    st.set_folder("p-1", folder.clone());
    assert_eq!(code(&seal, "p-1"), Ok(()));
    assert_eq!(code(&seal, " p-1"), Err("trail-project-bad"));
    seal.end_session();
    assert_eq!(code(&seal, "p-1"), Err("trail-locked"), "after entry_session_end");
    assert_eq!(fs::read(file_of(&folder)).unwrap(), LINE.as_bytes(), "only the unlocked append landed");
    // Without a key on this computer there is no trail file to name.
    let keyless = SealState::default();
    *keyless.dir.lock().unwrap() = Some(temp_dir());
    open(&keyless, "p-1", None);
    assert_eq!(code(&keyless, "p-1"), Err("trail-no-key"));
}

fn at(t0: Now, secs: u64) -> Now {
    Now { mono: t0.mono + Duration::from_secs(secs), wall: t0.wall + Duration::from_secs(secs) }
}

#[test]
fn inactivity_lock_ends_the_session() {
    let t0 = Now::current();
    let mut slot = Some(EntrySession::new("p-1", Some(1), t0).unwrap());
    assert_eq!(live_session(&mut slot, at(t0, 59)).as_deref(), Some("p-1"));
    assert_eq!(live_session(&mut slot, at(t0, 60)), None, "locked at the limit");
    assert!(slot.is_none(), "the lock ends the session; it does not come back");
    assert_eq!(live_session(&mut slot, t0), None);
    // No lock (off, or a project that is not shared): the session stays until it is ended.
    for off in [None, Some(0)] {
        let mut slot = Some(EntrySession::new("p-1", off, t0).unwrap());
        assert_eq!(live_session(&mut slot, at(t0, 86_400)).as_deref(), Some("p-1"));
    }
    // 1 to 15 minutes only (TA-SH-12).
    assert!(EntrySession::new("p-1", Some(LOCK_MAX_MINUTES), t0).is_ok());
    assert_eq!(EntrySession::new("p-1", Some(16), t0).unwrap_err().code, "seal-lock-bad");
    assert!(EntrySession::new("", Some(5), t0).is_err(), "an empty project id");
}

#[test]
fn sleep_and_clock_changes_end_the_session() {
    let t0 = Now::current();
    // A laptop asleep for 8 hours: the monotonic clock barely moved, the wall clock did.
    let mut slot = Some(EntrySession::new("p-1", Some(5), t0).unwrap());
    let woke = Now { mono: t0.mono + Duration::from_secs(10), wall: t0.wall + Duration::from_secs(8 * 3600) };
    assert_eq!(live_session(&mut slot, woke), None);
    // The wall clock set back: the session ends rather than counting from a time that never came.
    let mut slot = Some(EntrySession::new("p-1", Some(5), t0).unwrap());
    let back = Now { mono: t0.mono + Duration::from_secs(10), wall: t0.wall.checked_sub(Duration::from_secs(60)).unwrap_or(SystemTime::UNIX_EPOCH) };
    assert_eq!(live_session(&mut slot, back), None);
    // The wall clock set forward a little within the lock: still open.
    let mut slot = Some(EntrySession::new("p-1", Some(5), t0).unwrap());
    assert_eq!(live_session(&mut slot, at(t0, 120)).as_deref(), Some("p-1"));
}

/// Presence double: answers from a list, counting the questions.
struct Answers(std::sync::Mutex<Vec<PresenceOutcome>>, AtomicUsize);
impl PresenceCheck for Answers {
    fn confirm(&self, _: &str) -> PresenceOutcome {
        self.1.fetch_add(1, Ordering::SeqCst);
        self.0.lock().unwrap().pop().unwrap_or(PresenceOutcome::Unavailable)
    }
}

fn state_answering(answers: &[PresenceOutcome]) -> (SealState, &'static Answers) {
    let a: &'static Answers = Box::leak(Box::new(Answers(std::sync::Mutex::new(answers.iter().rev().copied().collect()), AtomicUsize::new(0))));
    struct Ref(&'static Answers);
    impl PresenceCheck for Ref {
        fn confirm(&self, m: &str) -> PresenceOutcome { self.0.confirm(m) }
    }
    (SealState::with_presence(Box::new(Ref(a))), a)
}

#[test]
fn reopening_a_project_needs_the_presence_check() {
    use PresenceOutcome::*;
    let (seal, asked) = state_answering(&[Cancelled, Failed, NotInstalled, Confirmed]);
    let t0 = Now::current();
    seal.start_session("p-1", Some(5), t0).unwrap();
    assert_eq!(asked.1.load(Ordering::SeqCst), 0, "the first opening in this run asks nothing more than the key store");
    seal.start_session("p-1", Some(5), t0).unwrap();
    assert_eq!(asked.1.load(Ordering::SeqCst), 0, "calling start again while the same session is open asks nothing");
    seal.end_session();
    for code in ["seal-presence-cancelled", "seal-presence-failed", "seal-presence-not-installed"] {
        assert_eq!(seal.start_session("p-1", Some(5), t0).unwrap_err().code, code);
        assert_eq!(seal.session_project(), None, "a refused unlock opens nothing");
    }
    seal.start_session("p-1", Some(5), t0).unwrap();
    assert_eq!(seal.session_project().as_deref(), Some("p-1"));
    assert_eq!(asked.1.load(Ordering::SeqCst), 4);
    // After the lock, too.
    *seal.entry_session.lock().unwrap() = None;
    assert!(seal.start_session("p-1", Some(5), t0).is_err(), "no answers left: unavailable");
    // Another project opened for the first time in this run asks nothing.
    seal.start_session("p-2", None, t0).unwrap();
    assert_eq!(asked.1.load(Ordering::SeqCst), 5);
}

#[test]
fn the_page_cannot_lengthen_or_switch_off_the_lock() {
    assert_eq!(tighter(None, None), None);
    assert_eq!(tighter(None, Some(10)), Some(10));
    assert_eq!(tighter(Some(10), None), Some(10));
    assert_eq!(tighter(Some(10), Some(15)), Some(10));
    assert_eq!(tighter(Some(10), Some(3)), Some(3));
    let (seal, _) = state_answering(&[]);
    let t0 = Now::current();
    seal.start_session("p-1", Some(5), t0).unwrap();
    seal.start_session("p-1", None, t0).unwrap();
    assert_eq!(seal.entry_session.lock().unwrap().as_ref().unwrap().idle, Some(Duration::from_secs(300)));
    seal.start_session("p-1", Some(15), t0).unwrap();
    assert_eq!(seal.entry_session.lock().unwrap().as_ref().unwrap().idle, Some(Duration::from_secs(300)));
    assert_eq!(seal.start_session("p-1", Some(99), t0).unwrap_err().code, "seal-lock-bad");
}

#[test]
fn a_session_past_its_lock_signs_and_appends_nothing() {
    let seal = seal_with_key();
    let st = TrailState::default();
    let folder = project_dir();
    st.set_folder("p-1", folder.clone());
    let past = Instant::now().checked_sub(Duration::from_secs(61)).expect("the clock has run a minute");
    let wall = SystemTime::now() - Duration::from_secs(61);
    *seal.entry_session.lock().unwrap() = Some(EntrySession { project: "p-1".into(), idle: Some(Duration::from_secs(60)), last: past, last_wall: wall });
    assert_eq!(append_for(&st, &seal, "p-1", LINE).unwrap_err().code, "trail-locked");
    assert!(seal.entry_session.lock().unwrap().is_none(), "Rust ended the session itself");
    assert_eq!(seal.session_project(), None, "kind entry is refused too: keys_locked passes this to sign");
    // Touching never reopens an ended session.
    seal.touch("p-1");
    assert!(seal.entry_session.lock().unwrap().is_none());
    assert!(!file_of(&folder).exists());
}

#[test]
fn activity_restarts_the_lock_count() {
    let seal = seal_with_key();
    let past = Instant::now().checked_sub(Duration::from_secs(50)).expect("the clock has run a minute");
    let wall = SystemTime::now() - Duration::from_secs(50);
    *seal.entry_session.lock().unwrap() = Some(EntrySession { project: "p-1".into(), idle: Some(Duration::from_secs(60)), last: past, last_wall: wall });
    seal.touch("p-2");
    assert_eq!(seal.entry_session.lock().unwrap().as_ref().unwrap().last, past, "another project's activity does not count");
    seal.touch("p-1");
    assert!(seal.entry_session.lock().unwrap().as_ref().unwrap().last > past);
}

/// Caveat 4 (engine review 29 Nov 2026): the check after opening compares the open file itself with the file now at
/// the canonical path, so a file swapped in between the open and the check is refused.
#[test]
fn a_file_swapped_after_opening_is_refused() {
    let folder = project_dir();
    fs::create_dir(folder.join(TRAIL_DIR)).unwrap();
    let path = file_of(&folder);
    fs::write(&path, LINE).unwrap();
    let opened = fs::File::open(&path).unwrap();
    assert!(still_inside(&folder, &path, &opened).is_ok());
    // the opened file moved away (it keeps its one name) and another file put in its place
    fs::rename(&path, folder.join("moved.jsonl")).unwrap();
    fs::write(&path, b"other").unwrap();
    assert_eq!(still_inside(&folder, &path, &opened).unwrap_err().code, "trail-not-a-file");
}

/// Caveat 5: a trail file with a second name (hard link) is refused on Windows as on Unix.
#[test]
fn a_trail_file_with_two_names_is_refused() {
    let folder = project_dir();
    fs::create_dir(folder.join(TRAIL_DIR)).unwrap();
    let path = file_of(&folder);
    fs::write(&path, LINE).unwrap();
    fs::hard_link(&path, folder.join("second-name.jsonl")).unwrap();
    // the refusal must come from the name count, not from an id that cannot be read (sec4a review)
    assert_eq!(crate::file_id(&fs::File::open(&path).unwrap()).unwrap().links, 2);
    assert_eq!(append(&folder, ID, LINE).unwrap_err().code, "trail-not-a-file");
    assert_eq!(read(&folder, ID).unwrap_err().code, "trail-not-a-file");
    assert_eq!(fs::read(&path).unwrap(), LINE.as_bytes());
}

/// The trail folder swapped for a link to a folder elsewhere between the checks and the file's creation: nothing is
/// made outside (sec4a review of file-scope, C). On Windows the folder is held open without delete sharing, so the
/// swap itself fails.
#[test]
fn a_trail_folder_swapped_before_the_file_is_made_leaves_nothing_outside() {
    let folder = project_dir();
    let dir = folder.join(TRAIL_DIR);
    fs::create_dir(&dir).unwrap();
    let outside = temp_dir();
    let swapped = std::cell::Cell::new(false);
    let r = append_hooked(&folder, ID, LINE, || {
        if fs::rename(&dir, folder.join("old-trail")).is_ok() && link_dir(&outside, &dir) {
            swapped.set(true);
        }
    });
    if swapped.get() {
        assert_eq!(r.unwrap_err().code, "trail-not-a-file");
        assert_eq!(fs::read_dir(&outside).unwrap().count(), 0, "nothing made outside");
    }
}

/// A link to a folder; false where the system will not make one (Windows without Developer Mode).
fn link_dir(target: &Path, link: &Path) -> bool {
    #[cfg(unix)]
    return std::os::unix::fs::symlink(target, link).is_ok();
    #[cfg(windows)]
    return std::os::windows::fs::symlink_dir(target, link).is_ok();
}

/// F1 (job win-fix, 29 Nov 2026): every path trail.rs compares is in the one canonical form, `project_file::canonical`
/// (no `\\?\`), the form `is_file_at` and `HeldDir::still_at` compare with. A bare `fs::canonicalize` gives
/// `\\?\C:\...` on Windows, so every append was refused there as "moved". Checked on every system from the source.
#[test]
fn the_trail_uses_the_one_canonical_form() {
    let src = include_str!("trail.rs");
    assert!(!src.contains("fs::canonicalize("), "trail.rs must use project_file::canonical, never fs::canonicalize");
    assert_eq!(crate::strip_unc(PathBuf::from(r"\\?\C:\p\trail")), PathBuf::from(r"C:\p\trail"));
}

/// F1 on Windows: the folder resolves without `\\?\`, and an append and a read succeed.
#[cfg(windows)]
#[test]
fn windows_a_trail_is_written_and_read() {
    let folder = resolve_folder(&project_dir()).unwrap();
    assert!(!folder.to_string_lossy().starts_with(r"\\?\"), "{}", folder.display());
    append(&folder, ID, LINE).unwrap();
    assert_eq!(read(&folder, ID).unwrap(), LINE.as_bytes());
}

/// resolve_folder passes on canonical's own words (a name Windows reads as another), and keeps its own when the
/// folder is not there (win-fix round 1).
#[test]
fn a_refused_folder_says_why() {
    let why = "A folder or file name here ends in a dot or a space, or is a name Windows keeps for itself, so Tally does not use it.";
    let e = folder_err(&io::Error::new(io::ErrorKind::InvalidInput, why));
    assert_eq!((e.code, e.message.as_str()), ("trail-folder-name", why));
    let e = folder_err(&io::Error::from(io::ErrorKind::NotFound));
    assert_eq!((e.code, e.message.as_str()), ("trail-folder-missing", "The project folder could not be found."));
    assert_eq!(resolve_folder(&temp_dir().join("absent")).unwrap_err().code, "trail-folder-missing");
}
