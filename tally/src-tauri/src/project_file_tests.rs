//! Tests of the project file commands (project_file.rs; job project-d-3-b, 29 Nov 2026). Written before the code.
//! All data are invented. Run from tally/src-tauri: cargo test --lib project_file
//! Copyright (c) 2026 Daniel Brady. MIT License.

use super::*;
use oscail_format::tally::{self as fmt, Opened, Slot};
use std::fs;
use std::path::{Path, PathBuf};

const E1: &str = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const E2: &str = "bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb";
const LINE_1: &str = r#"{"at":"2026-11-28T09:15:02Z","test":"welchanova","name":"Welch","alpha":"0.05","control":"Leaf","pairs":3,"p":"0.0123","shown":"0.012","dataSha":null,"planSha":null,"reason":null}"#;
const LINE_2: &str = r#"{"at":"2026-11-28T10:00:00Z","test":"welchanova","name":"Welch","alpha":"0.05","control":"Leaf","pairs":3,"p":"0.0124","shown":"0.012","dataSha":null,"planSha":null,"reason":"new data"}"#;

fn tmp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("tally-pf-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    crate::strip_unc(fs::canonicalize(d).unwrap())
}

fn exp(id: &str, name: &str, runs: &str) -> PageExperiment {
    PageExperiment { id: id.into(), name: name.into(), runs: runs.into(), held: None }
}

fn page(name: &str, experiments: Vec<PageExperiment>) -> PageProject {
    PageProject { name: name.into(), experiments }
}

/// A new project saved to `dir/name`, as Save As then Save do it.
fn saved(st: &ProjectState, dir: &Path, name: &str, p: PageProject) -> String {
    let key = st.target(&dir.join(name), None).unwrap();
    st.save_at(&key, p).unwrap();
    key
}

fn report_of(path: &Path) -> fmt::Report {
    match fmt::open(path).unwrap() {
        Opened::Read { work, .. } => work.at_open().clone(),
        other => panic!("not read: {other:?}"),
    }
}

// ---- where a path may come from, and what it may be

#[test]
fn an_existing_file_must_be_a_tally_file_and_is_canonicalised() {
    let d = tmp("existing");
    let f = d.join("Mice.tally");
    fs::write(&f, b"x").unwrap();
    assert_eq!(chosen_existing(&d.join(".").join("Mice.tally")).unwrap(), f, "the canonical path is kept");
    assert!(chosen_existing(&d.join("Mice.csv")).is_err(), "missing");
    fs::write(d.join("table.csv"), b"a\n").unwrap();
    assert!(chosen_existing(&d.join("table.csv")).is_err(), "not a .tally name");
    fs::create_dir(d.join("folder.tally")).unwrap();
    assert!(chosen_existing(&d.join("folder.tally")).is_err(), "a folder is not a file");
    fs::remove_dir_all(&d).unwrap();
}

#[cfg(unix)]
#[test]
fn a_link_to_another_type_of_file_is_refused() {
    let d = tmp("links");
    fs::write(d.join("secret.csv"), b"a\n").unwrap();
    std::os::unix::fs::symlink(d.join("secret.csv"), d.join("looks.tally")).unwrap();
    assert!(chosen_existing(&d.join("looks.tally")).is_err(), "a .tally link to a .csv");
    assert!(chosen_new(&d.join("looks.tally")).is_err(), "nor may it be saved over");
    fs::write(d.join("real.tally"), b"x").unwrap();
    std::os::unix::fs::symlink(d.join("real.tally"), d.join("other.tally")).unwrap();
    assert_eq!(chosen_existing(&d.join("other.tally")).unwrap(), d.join("real.tally"), "a link to a .tally file gives its target");
    std::os::unix::fs::symlink(d.join("gone.tally"), d.join("dangling.tally")).unwrap();
    assert!(chosen_new(&d.join("dangling.tally")).is_err(), "a link to nothing");
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn a_new_file_needs_a_tally_name_in_an_existing_folder() {
    let d = tmp("new");
    assert_eq!(chosen_new(&d.join("New.tally")).unwrap(), d.join("New.tally"));
    assert!(chosen_new(&d.join("New.csv")).is_err());
    assert!(chosen_new(&d.join("no-folder").join("New.tally")).is_err());
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn only_a_path_chosen_this_session_is_saved_and_the_table_scope_is_not_touched() {
    let d = tmp("scope");
    let st = ProjectState::default();
    let f = d.join("Mice.tally");
    let err = st.save_at(&f.to_string_lossy(), page("Mice", vec![exp(E1, "Weights", "")]));
    assert!(err.is_err() && !f.exists(), "a path the page names itself is refused");
    let tables = crate::Tally::default();
    let key = st.target(&f, None).unwrap();
    assert!(!tables.allowed(Path::new(&key)), "read_file and write_file never gain a project file");
    fs::remove_dir_all(&d).unwrap();
}

// ---- saving and opening

#[test]
fn a_new_project_saves_as_a_sound_file_and_opens_again() {
    let d = tmp("round");
    let st = ProjectState::default();
    let runs = format!("{LINE_1}\n");
    let key = saved(&st, &d, "Mice.tally", page("Mice", vec![exp(E1, "Weights", &runs), exp(E2, "Counts", "")]));
    let f = d.join("Mice.tally");
    assert_eq!(key, f.to_string_lossy());
    let r = report_of(&f);
    assert!(r.sound(), "{:?}", r.failures);
    assert_eq!(r.experiments, vec![E1.to_string(), E2.to_string()]);
    assert!(fmt::last_good_path(&f).is_file(), "a sound save is also the last good save");
    let other = ProjectState::default();
    let opened = other.open_at(f.clone()).unwrap();
    assert_eq!(opened.path, key);
    assert_eq!(opened.name, "Mice");
    assert_eq!(opened.experiments.len(), 2);
    assert_eq!((opened.experiments[0].id.as_str(), opened.experiments[0].name.as_str(), opened.experiments[0].runs.as_str()), (E1, "Weights", runs.as_str()));
    assert_eq!((opened.experiments[1].id.as_str(), opened.experiments[1].runs.as_str()), (E2, ""));
    // no runs.jsonl is written for an experiment without runs (the file is optional)
    match fmt::open(&f).unwrap() {
        Opened::Read { work, .. } => assert!(work.project.file(&Slot::Runs(E2.into()).id()).is_none()),
        _ => unreachable!(),
    }
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn runs_are_appended_and_an_earlier_line_cannot_change() {
    let d = tmp("append");
    let st = ProjectState::default();
    let key = saved(&st, &d, "Mice.tally", page("Mice", vec![exp(E1, "Weights", &format!("{LINE_1}\n"))]));
    let f = d.join("Mice.tally");
    st.save_at(&key, page("Mice", vec![exp(E1, "Weights", &format!("{LINE_1}\n{LINE_2}\n"))])).unwrap();
    let st2 = ProjectState::default();
    st2.open_at(f.clone()).unwrap();
    let before = fs::read(&f).unwrap();
    let changed = LINE_1.replace("0.0123", "0.0001");
    assert!(st2.save_at(&key, page("Mice", vec![exp(E1, "Weights", &format!("{changed}\n{LINE_2}\n"))])).is_err());
    assert!(st2.save_at(&key, page("Mice", vec![exp(E1, "Weights", "")])).is_err(), "nor can the runs be dropped");
    assert_eq!(fs::read(&f).unwrap(), before, "the file is untouched by a refused save");
    // the refused change is not kept in memory either: the next good save still works
    st2.save_at(&key, page("Mice", vec![exp(E1, "Weights", &format!("{LINE_1}\n{LINE_2}\n"))])).unwrap();
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn what_the_page_does_not_send_is_kept_byte_for_byte() {
    let d = tmp("keep");
    let st = ProjectState::default();
    saved(&st, &d, "Mice.tally", page("Mice", vec![exp(E1, "Weights", "")]));
    let f = d.join("Mice.tally");
    // another Tally added a field this one does not know, with a number written its own way
    let Opened::Read { mut work, .. } = fmt::open(&f).unwrap() else { unreachable!() };
    let pj = String::from_utf8(work.project.file(fmt::PROJECT_ID).unwrap().to_vec()).unwrap();
    let pj = pj.replacen('{', r#"{"zz_later":1.50,"#, 1);
    work.project.update_file(fmt::PROJECT_ID, pj.into_bytes()).unwrap();
    fmt::save(&mut work, &f).unwrap();
    let e1_id = Slot::Experiment(E1.into()).id();
    let e1_before = work.project.file(&e1_id).unwrap().to_vec();

    let st2 = ProjectState::default();
    let key = st2.open_at(f.clone()).unwrap().path;
    st2.save_at(&key, page("Mice and rats", vec![exp(E1, "Weights", ""), exp(E2, "Counts", "")])).unwrap();
    let Opened::Read { work, .. } = fmt::open(&f).unwrap() else { unreachable!() };
    let pj = String::from_utf8(work.project.file(fmt::PROJECT_ID).unwrap().to_vec()).unwrap();
    assert!(pj.contains(r#""zz_later":1.50"#), "unknown field kept as written: {pj}");
    assert!(pj.contains("Mice and rats"));
    assert_eq!(work.project.file(&e1_id).unwrap(), &e1_before[..], "an unchanged experiment keeps its bytes");
    assert_eq!(work.project.manifest.project_name, "Mice and rats");
    assert!(work.at_open().sound());
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn the_page_project_is_checked_before_anything_is_written() {
    let d = tmp("checked");
    let st = ProjectState::default();
    let key = st.target(&d.join("Mice.tally"), None).unwrap();
    let bad = [
        page("", vec![exp(E1, "W", "")]),
        page(&"n".repeat(201), vec![exp(E1, "W", "")]),
        page("Mice", vec![]),
        page("Mice", vec![exp("p-123", "W", "")]),
        page("Mice", vec![exp(&E1.to_uppercase(), "W", "")]),
        page("Mice", vec![exp(E1, "W", ""), exp(E1, "V", "")]),
        page("Mice", vec![exp(E1, "", "")]),
        page("Mice", vec![exp(E1, "W", "not a runs line\n")]),
        page("Mice", (0..201).map(|i| exp(&format!("aaaaaaaa-aaaa-4aaa-8aaa-{i:012}"), "W", "")).collect()),
    ];
    for (i, p) in bad.into_iter().enumerate() {
        assert!(st.save_at(&key, p).is_err(), "case {i} saved");
        assert!(!d.join("Mice.tally").exists(), "case {i} wrote a file");
    }
    assert_eq!(fs::read_dir(&d).unwrap().count(), 0, "no temporary file left behind");
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn only_a_sound_file_opens() {
    let d = tmp("sound");
    let st = ProjectState::default();
    fs::write(d.join("text.tally"), b"just text").unwrap();
    assert!(st.open_at(d.join("text.tally")).is_err(), "not a Tally file");
    fs::write(d.join("broken.tally"), b"PK\x03\x04 broken").unwrap();
    assert!(st.open_at(d.join("broken.tally")).is_err(), "a dead file");
    // a sound file whose checks.json no longer matches (a byte changed by hand)
    saved(&st, &d, "Mice.tally", page("Mice", vec![exp(E1, "Weights", "")]));
    let f = d.join("Mice.tally");
    let Opened::Read { mut work, .. } = fmt::open(&f).unwrap() else { unreachable!() };
    let id = Slot::Experiment(E1.into()).id();
    let e = String::from_utf8(work.project.file(&id).unwrap().to_vec()).unwrap().replace("Weights", "Weighed");
    work.project.update_file(&id, e.into_bytes()).unwrap();
    let pending = work.project.write_pending_strict(&f, fmt::MODULE, &oscail_format::Limits::DEFAULT).unwrap();
    pending.commit().unwrap();
    let st2 = ProjectState::default();
    assert!(st2.open_at(f.clone()).is_err(), "an altered file does not open yet");
    assert!(st2.save_at(&f.to_string_lossy(), page("Mice", vec![exp(E1, "W", "")])).is_err(), "and is not held for saving");
    fs::remove_dir_all(&d).unwrap();
}

#[cfg(unix)]
#[test]
fn a_file_swapped_for_a_link_after_opening_is_not_saved_through() {
    let d = tmp("swap");
    let st = ProjectState::default();
    let key = saved(&st, &d, "Mice.tally", page("Mice", vec![exp(E1, "Weights", "")]));
    let f = d.join("Mice.tally");
    fs::write(d.join("elsewhere.tally"), b"keep me").unwrap();
    fs::remove_file(&f).unwrap();
    std::os::unix::fs::symlink(d.join("elsewhere.tally"), &f).unwrap();
    assert!(st.save_at(&key, page("Mice", vec![exp(E1, "Weights", "")])).is_err());
    assert_eq!(fs::read(d.join("elsewhere.tally")).unwrap(), b"keep me");
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn a_hard_link_is_not_written_through() {
    let d = tmp("hard");
    let st = ProjectState::default();
    let key = saved(&st, &d, "Mice.tally", page("Mice", vec![exp(E1, "Weights", "")]));
    let f = d.join("Mice.tally");
    fs::hard_link(&f, d.join("other.tally")).unwrap();
    let other = fs::read(d.join("other.tally")).unwrap();
    st.save_at(&key, page("Mice", vec![exp(E1, "Weights", &format!("{LINE_1}\n"))])).unwrap();
    assert_eq!(fs::read(d.join("other.tally")).unwrap(), other, "the save replaced the name, never wrote into the shared file");
    assert_ne!(fs::read(&f).unwrap(), other);
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn save_as_from_an_open_project_keeps_its_files() {
    let d = tmp("saveas");
    let st = ProjectState::default();
    let first = saved(&st, &d, "Mice.tally", page("Mice", vec![exp(E1, "Weights", &format!("{LINE_1}\n"))]));
    let copy = st.target(&d.join("Copy.tally"), Some(&first)).unwrap();
    st.save_at(&copy, page("Mice", vec![exp(E1, "Weights", &format!("{LINE_1}\n{LINE_2}\n"))])).unwrap();
    assert!(report_of(&d.join("Copy.tally")).sound());
    assert!(st.target(&d.join("Other.tally"), Some("/not/held.tally")).is_err(), "only from a project held here");
    fs::remove_dir_all(&d).unwrap();
}

// ---- small parts

#[test]
fn moments_and_ids_have_the_file_form() {
    assert_eq!(moment(0), "1970-01-01T00:00:00Z");
    assert_eq!(moment(951_782_400), "2000-02-29T00:00:00Z");
    assert_eq!(moment(1_795_857_302), "2026-11-28T09:15:02Z");
    assert!(fmt::is_moment(&moment(4_102_444_799)));
    let a = new_uuid().unwrap();
    assert!(fmt::is_uuid(&a) && a != new_uuid().unwrap());
}

// ---- fix round 1 (security review, 29 Nov 2026)

#[test]
fn a_name_typed_without_tally_never_replaces_a_file_unasked() {
    let d = tmp("typed");
    fs::write(d.join("results.tally"), b"theirs").unwrap();
    let err = dialog_target(d.join("results")).unwrap_err();
    assert!(err.contains("results.tally"), "says which file is there: {err}");
    assert_eq!(dialog_target(d.join("fresh")).unwrap(), d.join("fresh.tally"));
    assert_eq!(dialog_target(d.join("results.tally")).unwrap(), d.join("results.tally"), "chosen by its whole name: the dialog asked");
    assert_eq!(fs::read(d.join("results.tally")).unwrap(), b"theirs");
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn a_file_changed_outside_tally_since_it_was_opened_is_not_saved_over() {
    let d = tmp("outside");
    let st = ProjectState::default();
    saved(&st, &d, "Mice.tally", page("Mice", vec![exp(E1, "Weights", "")]));
    let f = d.join("Mice.tally");
    let st2 = ProjectState::default();
    let key = st2.open_at(f.clone()).unwrap().path;
    // another Tally (or person) saves the file meanwhile
    st.save_at(&key, page("Mice", vec![exp(E1, "Weights", &format!("{LINE_1}\n"))])).unwrap();
    let theirs = fs::read(&f).unwrap();
    let err = st2.save_at(&key, page("Mice", vec![exp(E1, "Weighed", "")])).unwrap_err();
    assert!(err.contains("changed"), "{err}");
    assert_eq!(fs::read(&f).unwrap(), theirs, "their save is kept");
    // Save As stays open: the work goes to another file
    let copy = st2.target(&d.join("Mine.tally"), Some(&key)).unwrap();
    st2.save_at(&copy, page("Mice", vec![exp(E1, "Weighed", "")])).unwrap();
    // and the first session, whose save was last, saves on as before
    st.save_at(&key, page("Mice", vec![exp(E1, "Weights", &format!("{LINE_1}\n"))])).unwrap();
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn a_file_put_at_a_chosen_place_before_the_save_is_not_saved_over() {
    let d = tmp("between");
    let st = ProjectState::default();
    let key = st.target(&d.join("New.tally"), None).unwrap();
    fs::write(d.join("New.tally"), b"arrived meanwhile").unwrap();
    assert!(st.save_at(&key, page("New", vec![exp(E1, "W", "")])).is_err());
    assert_eq!(fs::read(d.join("New.tally")).unwrap(), b"arrived meanwhile");
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn a_failed_first_save_leaves_nothing_held() {
    let d = tmp("dropped");
    let st = ProjectState::default();
    let key = st.target(&d.join("New.tally"), None).unwrap();
    assert!(st.save_at(&key, page("", vec![exp(E1, "W", "")])).is_err());
    assert!(st.held.lock().unwrap().is_empty(), "the unused place is dropped");
    assert!(st.save_at(&key, page("New", vec![exp(E1, "W", "")])).is_err(), "a new Save As is needed");
    // a held project whose later save fails stays held
    let key = saved(&st, &d, "Mice.tally", page("Mice", vec![exp(E1, "W", "")]));
    assert!(st.save_at(&key, page("", vec![exp(E1, "W", "")])).is_err());
    st.save_at(&key, page("Mice", vec![exp(E1, "W", "")])).unwrap();
    fs::remove_dir_all(&d).unwrap();
}

// ---- job project-file-2 (open findings of the security reviews, 29 Nov 2026)

#[test]
fn a_project_with_more_runs_than_the_page_keeps_opens_without_them_and_keeps_them() {
    let d = tmp("many-runs");
    let st = ProjectState::default();
    let many = format!("{LINE_1}\n").repeat(OPEN_RUNS_MOST + 1);
    saved(&st, &d, "Mice.tally", page("Mice", vec![exp(E1, "Weights", &many), exp(E2, "Counts", &format!("{LINE_1}\n"))]));
    let f = d.join("Mice.tally");
    let other = ProjectState::default();
    let opened = other.open_at(f.clone()).unwrap();
    assert_eq!(opened.name, "Mice", "the project opens");
    let (e1, e2) = (&opened.experiments[0], &opened.experiments[1]);
    assert_eq!((e1.name.as_str(), e1.runs.as_str(), e1.held.as_deref()), ("Weights", "", Some("too-many-runs")));
    assert_eq!((e2.runs.as_str(), e2.held.as_deref()), (format!("{LINE_1}\n").as_str(), None), "the other experiment as usual");
    // saved back: the runs in the file are kept, and a new run from the page is added after them
    let mut back = e1.clone();
    back.runs = format!("{LINE_2}\n");
    other.save_at(&opened.path, page("Mice", vec![back, e2.clone()])).unwrap();
    let Opened::Read { work, .. } = fmt::open(&f).unwrap() else { unreachable!() };
    assert_eq!(work.project.file(&Slot::Runs(E1.into()).id()).unwrap(), format!("{many}{LINE_2}\n").as_bytes());
    // nothing new: the file's runs stay as they are
    let mut same = e1.clone();
    same.runs = String::new();
    other.save_at(&opened.path, page("Mice", vec![same, e2.clone()])).unwrap();
    assert!(report_of(&f).sound());
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn runs_are_counted_as_runs_and_held_back_by_size_or_bad_text() {
    let d = tmp("runs-count");
    let st = ProjectState::default();
    let runs = format!("{LINE_1}\n{LINE_2}\n");
    saved(&st, &d, "Mice.tally", page("Mice", vec![exp(E1, "Weights", &runs), exp(E2, "Counts", &runs)]));
    let Opened::Read { mut work, .. } = fmt::open(d.join("Mice.tally")).unwrap() else { unreachable!() };
    let ids = vec![E1.to_string(), E2.to_string()];
    let held = |w: &Work, most: usize| page_experiments(w, &ids, most).into_iter().map(|e| e.held).collect::<Vec<_>>();
    assert_eq!(held(&work, 2 * runs.len()), vec![None, None]);
    assert_eq!(held(&work, 2 * runs.len() - 1), vec![None, Some("too-large".into())], "the runs that pass the cap are held back");
    // 1,000 runs and one more with no line feed after it: 1,001 runs
    let id = Slot::Runs(E1.into()).id();
    work.project.update_file(&id, format!("{}{LINE_1}", format!("{LINE_1}\n").repeat(OPEN_RUNS_MOST)).into_bytes()).unwrap();
    assert_eq!(held(&work, usize::MAX)[0].as_deref(), Some("too-many-runs"));
    work.project.update_file(&id, format!("{LINE_1}\n").repeat(OPEN_RUNS_MOST).into_bytes()).unwrap();
    assert_eq!(held(&work, usize::MAX)[0], None, "exactly 1,000");
    // bytes that are not UTF-8 text are never sent (from_utf8_lossy could make them three times larger)
    work.project.update_file(&id, vec![0xff; 64]).unwrap();
    assert_eq!(held(&work, usize::MAX)[0].as_deref(), Some("not-text"));
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn an_open_refused_gives_the_page_a_code_not_words() {
    let d = tmp("open-codes");
    let st = ProjectState::default();
    fs::write(d.join("text.tally"), b"just text").unwrap();
    assert_eq!(st.open_at(d.join("text.tally")).unwrap_err(), "not-a-project");
    fs::write(d.join("broken.tally"), b"PK\x03\x04 broken").unwrap();
    assert_eq!(st.open_at(d.join("broken.tally")).unwrap_err(), "damaged");
    assert_eq!(st.open_at(d.join("missing.tally")).unwrap_err(), "not-a-project");
    assert!(st.held.lock().unwrap().is_empty());
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn closing_a_project_frees_what_is_held_for_it() {
    let d = tmp("close");
    let st = ProjectState::default();
    let key = saved(&st, &d, "Mice.tally", page("Mice", vec![exp(E1, "Weights", "")]));
    st.close(&key);
    assert!(st.held.lock().unwrap().is_empty());
    assert!(st.save_at(&key, page("Mice", vec![exp(E1, "Weights", "")])).is_err(), "a closed project is chosen again before a save");
    st.close("/never/held.tally");
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn a_refused_save_gives_the_page_plain_words_and_no_detail() {
    use oscail_format::{Error, Refusal, Rule};
    let secret = "C:\\Users\\someone\\entry \"<script>\"";
    let refused = save_error(SaveError::Container(Error::Refused(Refusal { rule: Rule::NotZip, detail: secret.into() })));
    assert!(refused.contains("not-zip") && !refused.contains("someone") && !refused.contains("script"), "{refused}");
    let invalid = save_error(SaveError::Container(Error::Invalid(secret.into())));
    assert!(!invalid.contains("someone") && invalid.starts_with("Nothing was saved"), "{invalid}");
    let io = save_error(SaveError::Container(Error::Io(std::io::Error::other(secret))));
    assert!(!io.contains("someone"), "{io}");
}

/// The folder swapped between the check and the rename (item 4, and the test gap of item 10): the guard asked
/// just before the rename sees it. On Windows the folder is held open without delete sharing, so it cannot be
/// moved at all while the guard lives.
#[test]
fn a_folder_swapped_between_the_check_and_the_rename_is_seen() {
    let d = tmp("folder-swap");
    let inner = d.join("data");
    fs::create_dir(&inner).unwrap();
    let f = inner.join("Mice.tally");
    fs::write(&f, b"x").unwrap();
    let ok = guard(&f).unwrap();
    assert!(ok(), "nothing changed yet");
    match fs::rename(&inner, d.join("data-old")) {
        Ok(()) => {
            fs::create_dir(&inner).unwrap();
            fs::write(&f, b"x").unwrap();
            assert!(!ok(), "another folder of the same name");
        }
        Err(_) => assert!(cfg!(windows), "only Windows refuses to move a folder held open"),
    }
    drop(ok);
    fs::remove_dir_all(&d).unwrap();
}

/// Names Windows would read as another name once `\\?\` is taken off (item 5): a trailing dot or space, a device.
#[test]
fn names_windows_would_change_are_found() {
    for bad in [r"C:\Data.\Mice.tally", r"C:\Data \Mice.tally", r"C:\Data\Mice.tally.", r"C:\Data\Mice.tally ", r"C:\Data\NUL.tally", r"C:\com1\a.tally", r"C:\Data\lpt9.x.tally"] {
        assert!(!win32_exact(Path::new(bad)), "{bad}");
    }
    for good in [r"C:\Data\Mice.tally", r"C:\.hidden\Mice.tally", r"C:\Data\nullity.tally", r"C:\com10\a.tally", r"\\server\share\a.tally"] {
        assert!(win32_exact(Path::new(good)), "{good}");
    }
}

#[cfg(windows)]
#[test]
fn a_folder_ending_in_a_dot_is_refused_on_windows() {
    let d = tmp("dot");
    let odd = format!(r"\\?\{}\Data.", d.display());
    fs::create_dir(&odd).unwrap();
    fs::write(format!(r"{odd}\Mice.tally"), b"x").unwrap();
    assert!(chosen_existing(Path::new(&format!(r"{odd}\Mice.tally"))).is_err());
    let _ = fs::remove_dir_all(format!(r"\\?\{}", d.display()));
}

/// Windows: a `.tally` link to another kind of file is refused (the Unix test above). Needs Developer Mode or an
/// administrator to make the link; without it there is nothing to check.
#[cfg(windows)]
#[test]
fn windows_a_tally_link_to_another_kind_of_file_is_refused() {
    let d = tmp("win-links");
    fs::write(d.join("secret.csv"), b"a\n").unwrap();
    if std::os::windows::fs::symlink_file(d.join("secret.csv"), d.join("looks.tally")).is_err() {
        return;
    }
    assert!(chosen_existing(&d.join("looks.tally")).is_err());
    assert!(chosen_new(&d.join("looks.tally")).is_err());
    let _ = fs::remove_dir_all(&d);
}

/// Every refused save says what to do next (fix round 1, 3).
#[test]
fn every_refused_save_gives_a_next_step() {
    use oscail_format::{Error, Refusal, Rule};
    let all = [
        save_error(SaveError::NotAllowed("newer-tally")),
        save_error(SaveError::NotAllowed("dead-changed")),
        save_error(SaveError::Check { new: vec![], gone: vec![], moved: vec![] }),
        save_error(SaveError::Container(Error::Refused(Refusal { rule: Rule::NotZip, detail: String::new() }))),
        save_error(SaveError::Container(Error::Io(std::io::Error::from_raw_os_error(5)))),
        save_error(SaveError::Container(Error::Invalid(String::new()))),
    ];
    for m in all {
        assert!(m.contains("Save As") || m.contains("Update Tally"), "no next step: {m}");
    }
}

/// Round 2: a held runs file whose last run has no line feed gets one before the new runs, so no run is joined.
#[test]
fn new_runs_after_held_runs_without_a_last_line_feed_start_on_their_own_line() {
    let d = tmp("held-feed");
    let st = ProjectState::default();
    saved(&st, &d, "Mice.tally", page("Mice", vec![exp(E1, "Weights", "")]));
    let Opened::Read { mut work, .. } = fmt::open(d.join("Mice.tally")).unwrap() else { unreachable!() };
    let mut back = exp(E1, "Weights", &format!("{LINE_2}\n"));
    back.held = Some("too-many-runs".into());
    let id = Slot::Runs(E1.into()).id();
    work.project.add_file(fmt::MODULE, &id, &Slot::Runs(E1.into()).path(), Slot::Runs(E1.into()).media_type(), LINE_1.as_bytes().to_vec()).unwrap();
    apply(&mut work, &page("Mice", vec![back]), "2026-11-29T00:00:00Z").unwrap();
    assert_eq!(work.project.file(&id).unwrap(), format!("{LINE_1}\n{LINE_2}\n").as_bytes());
    fs::remove_dir_all(&d).unwrap();
}
