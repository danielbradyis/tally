//! Saving a Tally project (tally/docs/jobs/file-formats/SPEC.md 1.1: the order of a save
//! and the last good save; 3.2: what a save does with a dead experiment; 1.3: the entry
//! budget), and hostile files through the whole open.

mod common;

use common::fixture::*;
use common::{dir, done};
use oscail_format::tally::{self, sha256_hex, Doubt, Failure, Opened, Place, SaveError, Slot, Work};
use oscail_format::{Check, Project};
use serde_json::{json, Value};
use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

fn names(d: &Path) -> BTreeSet<String> {
    fs::read_dir(d).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect()
}

fn read(path: &Path) -> Work {
    match tally::open(path).unwrap() {
        Opened::Read { work, .. } => work,
        other => panic!("not read: {other:?}"),
    }
}

/// A save after which every verifier the file needs has run on the new file and found
/// nothing: the sound project of the tests holds a seal and a trail (fix round 1, finding 2).
fn save_judged(w: &mut Work, path: &Path) -> Result<tally::Saved, SaveError> {
    tally::begin_save(w, path)?.finish(w, &[Check::K9, Check::K10, Check::K11], &[])
}

/// The failures found at open together with the records a save makes of them (SPEC 3.2,
/// added 29 Nov): what the next open finds.
fn with_records(at_open: &tally::Report) -> Vec<Failure> {
    let mut all: Vec<Failure> = at_open.failures.iter().cloned().chain(at_open.failures.iter().map(Failure::frozen)).collect();
    all.sort();
    all.dedup();
    all
}

fn set_json(p: &mut Project, slot: &Slot, change: impl FnOnce(&mut Value)) {
    let mut v: Value = serde_json::from_slice(p.file(&slot.id()).unwrap()).unwrap();
    change(&mut v);
    p.update_file(&slot.id(), serde_json::to_vec(&v).unwrap()).unwrap();
}

/// A file on disk in which E2's labels were changed after the fingerprints were made, with
/// the last good save from before the damage beside it.
fn damaged(d: &Path) -> PathBuf {
    let out = d.join("Larvae.tally");
    let mut w = sound().work();
    save_judged(&mut w, &out).unwrap();
    let mut labels = w.project.file(&Slot::Labels(E2.into()).id()).unwrap().to_vec();
    labels.push(b' ');
    w.project.update_file(&Slot::Labels(E2.into()).id(), labels).unwrap();
    // Written past the checks, as a failing disk or another program would.
    w.project.write(&out).unwrap();
    out
}

#[test]
fn the_last_good_save_is_named_as_the_project_file_plus_lastgood() {
    assert_eq!(tally::last_good_path("Mice.tally"), Path::new("Mice.tally.lastgood"));
    assert_eq!(tally::last_good_path("/a folder/Mice v2.tally"), Path::new("/a folder/Mice v2.tally.lastgood"));
}

#[test]
fn save_1_1_a_sound_save_writes_the_file_and_then_the_same_bytes_as_the_last_good_save() {
    let d = dir("ts-sound");
    let out = d.join("Larvae.tally");
    let mut w = sound().work();
    let saved = save_judged(&mut w, &out).unwrap();
    assert!(saved.last_good_replaced);
    assert_eq!(names(&d), ["Larvae.tally".to_string(), "Larvae.tally.lastgood".to_string()].into(), "no temporary file is left");
    let bytes = fs::read(&out).unwrap();
    assert_eq!(saved.file_sha256, sha256_hex(&bytes));
    assert_eq!(fs::read(tally::last_good_path(&out)).unwrap(), bytes);
    // The last good save passes every check like any other file.
    let last = read(&tally::last_good_path(&out));
    assert!(last.at_open().sound());
    assert_eq!(last.project, w.project);

    // A second save: both are replaced, and again equal.
    let mut w = read(&out);
    set_json(&mut w.project, &Slot::Project, |v| v["experiments"][1]["archived"] = json!(true));
    let saved = save_judged(&mut w, &out).unwrap();
    assert!(saved.last_good_replaced);
    let again = fs::read(&out).unwrap();
    assert_ne!(again, bytes);
    assert_eq!(fs::read(tally::last_good_path(&out)).unwrap(), again);
    // The same work can be saved again and again.
    set_json(&mut w.project, &Slot::Project, |v| v["experiments"][1]["archived"] = json!(false));
    assert!(save_judged(&mut w, &out).unwrap().last_good_replaced);
    assert_eq!(fs::read(&out).unwrap(), bytes, "back to the first content, the same bytes");
    assert_eq!(names(&d).len(), 2);
    done(&d);
}

#[test]
fn save_1_1_step_3_a_new_failure_stops_the_save_and_touches_nothing() {
    let d = dir("ts-new");
    let out = d.join("Larvae.tally");
    save_judged(&mut sound().work(), &out).unwrap();
    let (before, last_before) = (fs::read(&out).unwrap(), fs::read(tally::last_good_path(&out)).unwrap());
    let mut w = read(&out);
    // The program hands over labels with two units: read back, the new file fails K5.
    set_json(&mut w.project, &Slot::Labels(E2.into()), |v| {
        v["by_sheet"][0]["levels"] = json!([{"key":"a","columns":["c1"],"word":"holder","kind":"unit"},{"key":"b","columns":["c2"],"word":"holder","kind":"unit"}]);
        v["by_sheet"][0]["unit_set_by"] = json!("person");
    });
    match tally::save(&mut w, &out) {
        Err(SaveError::Check { new, gone, .. }) => {
            assert!(gone.is_empty());
            assert!(new.iter().any(|f| f.check == Check::K5 && f.rule == "1.6.8-unit" && f.place == Place::Experiment(E2.into())), "{new:?}");
        }
        other => panic!("{other:?}"),
    }
    assert_eq!(fs::read(&out).unwrap(), before, "the project file is untouched");
    assert_eq!(fs::read(tally::last_good_path(&out)).unwrap(), last_before, "the last good save is untouched");
    assert_eq!(names(&d).len(), 2, "the temporary file is removed");
    // The same for a first save of a new project: nothing is written at all.
    let mut bad = sound();
    bad.edit(&Slot::Experiment(E1.into()), |v| v["created"] = json!("yesterday"));
    let fresh = d.join("Fresh.tally");
    assert!(matches!(tally::save(&mut bad.work(), &fresh), Err(SaveError::Check { .. })));
    assert_eq!(names(&d).len(), 2);
    done(&d);
}

#[test]
fn save_3_2_a_dead_experiment_is_carried_byte_for_byte_and_found_again() {
    let d = dir("ts-dead");
    let out = damaged(&d);
    let last_good = fs::read(tally::last_good_path(&out)).unwrap();
    let mut w = read(&out);
    let at_open = w.at_open().clone();
    assert_eq!(at_open.dead_experiments.iter().collect::<Vec<_>>(), [E2]);
    assert!(!at_open.dead_file);
    let dead_labels = w.project.file(&Slot::Labels(E2.into()).id()).unwrap().to_vec();
    let entry = |p: &Project, id: &str| -> Value {
        let v: Value = serde_json::from_slice(p.file(tally::CHECKS_ID).unwrap()).unwrap();
        v["files"].as_array().unwrap().iter().find(|f| f["id"] == id).cloned().unwrap()
    };
    let carried = entry(&w.project, &Slot::Labels(E2.into()).id());

    // Work on the other experiment is kept: the save is allowed.
    set_json(&mut w.project, &Slot::Report(E1.into()), |v| v["parts"] = json!(["a new part"]));
    let saved = tally::save(&mut w, &out).unwrap();
    // While a dead experiment remains, the last good save is not replaced.
    assert!(!saved.last_good_replaced);
    assert_eq!(fs::read(tally::last_good_path(&out)).unwrap(), last_good);

    // Every failure is found again at the next open: saving never turns dead into sound.
    let mut again = read(&out);
    assert_eq!(again.at_open().failures, with_records(&at_open), "each failure found again, and its record beside it");
    assert_eq!(again.at_open().dead_experiments, at_open.dead_experiments);
    assert_eq!(again.project.file(&Slot::Labels(E2.into()).id()), Some(&dead_labels[..]), "its bytes as read");
    assert_eq!(entry(&again.project, &Slot::Labels(E2.into()).id()), carried, "its entry carried as read, never recomputed");
    assert_ne!(carried["sha256"], sha256_hex(&dead_labels));
    // The sound experiment's changed file has a fresh entry.
    let report_id = Slot::Report(E1.into()).id();
    assert_eq!(entry(&again.project, &report_id)["sha256"], sha256_hex(again.project.file(&report_id).unwrap()));
    // And a second save behaves the same.
    assert!(!tally::save(&mut again, &out).unwrap().last_good_replaced);
    assert_eq!(read(&out).at_open().failures, with_records(&at_open));
    done(&d);
}

#[test]
fn save_3_2_a_dead_experiment_cannot_be_mended_or_removed_by_a_save() {
    let d = dir("ts-launder");
    let out = damaged(&d);
    let before = fs::read(&out).unwrap();
    let opened = read(&out);
    let id = Slot::Labels(E2.into()).id();

    // Saved with nothing changed: allowed, and still dead afterwards.
    let mut w = opened.clone();
    tally::save(&mut w, &out).unwrap();
    assert_eq!(read(&out).at_open().failures, with_records(opened.at_open()));
    fs::write(&out, &before).unwrap();

    // Its bytes put back to what the fingerprint says.
    let mut w = opened.clone();
    let mut labels = w.project.file(&id).unwrap().to_vec();
    labels.pop();
    w.project.update_file(&id, labels).unwrap();
    assert!(matches!(tally::save(&mut w, &out), Err(SaveError::Check { new, gone, .. }) if new.is_empty() && gone.len() == 1));

    // Its bytes changed to something else.
    let mut w = opened.clone();
    w.project.update_file(&id, b"{}".to_vec()).unwrap();
    assert!(matches!(tally::save(&mut w, &out), Err(SaveError::Check { new, .. }) if !new.is_empty()));

    // The dead experiment taken out of the project on its own (3.2, "Removing it").
    let mut w = opened.clone();
    let its: Vec<String> = w.project.files().filter(|f| f.path.starts_with(&format!("tally/experiments/{E2}/"))).map(|f| f.id.clone()).collect();
    for id in its {
        w.project.remove_file(&id).unwrap();
    }
    set_json(&mut w.project, &Slot::Project, |v| {
        v["experiments"].as_array_mut().unwrap().pop();
    });
    assert!(matches!(tally::save(&mut w, &out), Err(SaveError::Check { gone, .. }) if !gone.is_empty()));

    // A fresh fingerprint list written by the caller, so that the changed bytes fit it.
    // (Before fix round 1 this save was refused because the failure was gone. Now the list
    // in the project is not what a dead part answers to: its entry is carried from the file
    // as it was opened, so the failure is found again and the experiment is as dead as before.)
    let mut w = opened.clone();
    tally::write_checks(&mut w.project, None, None).unwrap();
    assert!(!tally::save(&mut w, &out).unwrap().last_good_replaced);
    assert_eq!(read(&out).at_open().failures, with_records(opened.at_open()));
    fs::write(&out, &before).unwrap();

    // Its fingerprint entry dropped from the list by the caller: the same, for the same reason.
    let mut w = opened.clone();
    let mut v: Value = serde_json::from_slice(w.project.file(tally::CHECKS_ID).unwrap()).unwrap();
    v["files"].as_array_mut().unwrap().retain(|f| f["id"] != id.as_str());
    w.project.update_file(tally::CHECKS_ID, serde_json::to_vec(&v).unwrap()).unwrap();
    assert!(!tally::save(&mut w, &out).unwrap().last_good_replaced);
    assert_eq!(read(&out).at_open().failures, with_records(opened.at_open()));
    fs::write(&out, &before).unwrap();

    // Saved under another name ("save as"): the copy is as dead as the original.
    let mut w = opened.clone();
    let copy = d.join("Copy.tally");
    assert!(!tally::save(&mut w, &copy).unwrap().last_good_replaced);
    assert_eq!(read(&copy).at_open().failures, with_records(opened.at_open()));
    assert!(!tally::last_good_path(&copy).exists(), "no last good save is made from a file with a dead part");

    assert_eq!(fs::read(&out).unwrap().len(), before.len());
    assert_eq!(names(&d), ["Copy.tally".to_string(), "Larvae.tally".to_string(), "Larvae.tally.lastgood".to_string()].into());
    done(&d);
}

#[test]
fn save_3_2_a_failed_sheet_is_carried_too() {
    let d = dir("ts-sheet");
    let out = d.join("p.tally");
    let mut w = sound().work();
    tally::save(&mut w, &out).unwrap();
    w.project.update_file(&Slot::Table(S2.into()).id(), b",c1\nr1,6\n".to_vec()).unwrap();
    w.project.write(&out).unwrap();
    let mut w = read(&out);
    let at_open = w.at_open().clone();
    assert!(at_open.failed_sheets.contains(S2) && !at_open.dead_file);
    set_json(&mut w.project, &Slot::Report(E1.into()), |v| v["parts"] = json!(["x"]));
    assert!(!tally::save(&mut w, &out).unwrap().last_good_replaced);
    let again = read(&out);
    assert_eq!(again.at_open().failures, with_records(&at_open));
    assert_eq!(again.project.file(&Slot::Table(S2.into()).id()), Some(&b",c1\nr1,6\n"[..]));
    done(&d);
}

#[test]
fn save_3_2_point_3_from_a_dead_file_nothing_is_written() {
    let d = dir("ts-deadfile");
    let out = d.join("p.tally");
    let mut p = sound().project();
    // A shared file changed after the fingerprints: the whole file is dead.
    let mut project = p.file(tally::PROJECT_ID).unwrap().to_vec();
    project.push(b' ');
    p.update_file(tally::PROJECT_ID, project).unwrap();
    p.write(&out).unwrap();
    let before = fs::read(&out).unwrap();
    let mut w = read(&out);
    assert!(w.at_open().dead_file);
    for target in [out.clone(), d.join("a copy.tally")] {
        assert!(matches!(tally::save(&mut w, &target), Err(SaveError::NotAllowed("dead-file"))));
        assert!(matches!(tally::begin_save(&w, &target), Err(SaveError::NotAllowed("dead-file"))));
    }
    assert_eq!(fs::read(&out).unwrap(), before);
    assert_eq!(names(&d), ["p.tally".to_string()].into(), "no save, no save as, no last good save");
    done(&d);
}

#[test]
fn save_1_3_the_entry_budget() {
    let d = dir("ts-budget");
    let out = d.join("p.tally");
    let mut w = sound().work();
    for i in 0..199 {
        let slot = Slot::SheetSettings(format!("{i:08x}-0000-4000-8000-000000000000"));
        w.project.add_file("tally", &slot.id(), &slot.path(), slot.media_type(), b"{}".to_vec()).unwrap();
    }
    assert!(matches!(tally::save(&mut w, &out), Err(SaveError::NotAllowed("over-budget"))), "201 sheets");
    let mut w = sound().work();
    for i in 0..199 {
        let slot = Slot::Experiment(format!("{i:08x}-0000-4000-8000-000000000000"));
        w.project.add_file("tally", &slot.id(), &slot.path(), slot.media_type(), b"{}".to_vec()).unwrap();
    }
    assert!(matches!(tally::save(&mut w, &out), Err(SaveError::NotAllowed("over-budget"))), "201 experiments");
    let mut w = sound().work();
    for i in 0..9_000 {
        w.project.add_file("tally", &format!("tally:later:{i}"), &format!("tally/later/{i}"), "application/octet-stream", Vec::new()).unwrap();
    }
    assert!(matches!(tally::save(&mut w, &out), Err(SaveError::NotAllowed("over-budget"))), "over 9,000 entries");
    assert_eq!(names(&d).len(), 0);
    assert_eq!((tally::MAX_EXPERIMENTS, tally::MAX_SHEETS, tally::MAX_ENTRIES), (200, 200, 9_000));
    done(&d);
}

#[test]
fn save_2_6_a_signature_is_never_left_over_a_changed_fingerprint_list() {
    let d = dir("ts-signed");
    let out = d.join("p.tally");
    let mut w = sound().work();
    w.project.add_file("tally", tally::SIGNATURE_ID, &Slot::Signature.path(), tally::JSON_MEDIA_TYPE, b"{\"alg\":\"Ed25519\"}".to_vec()).unwrap();
    // Unchanged since it was signed: checks.json comes out the same, so it may be written.
    tally::save(&mut w, &out).unwrap();
    let mut w = read(&out);
    assert!(w.at_open().not_judged.contains(&Check::K10), "the signature itself is for its verifier");
    set_json(&mut w.project, &Slot::Report(E1.into()), |v| v["parts"] = json!(["changed"]));
    assert!(matches!(tally::save(&mut w, &out), Err(SaveError::NotAllowed("signed"))));
    // With the signature taken off first, the save goes through.
    w.project.remove_file(tally::SIGNATURE_ID).unwrap();
    tally::save(&mut w, &out).unwrap();
    done(&d);
}

fn seal_failure() -> Failure {
    Failure {
        check: Check::K9,
        rule: "from-the-seal-verifier",
        place: Place::Experiment(E1.into()),
        file: seal_file_id(),
        doubt: Doubt::None,
        expected: None,
        found: None,
        detail: String::new(),
    }
}

#[test]
fn save_1_1_other_verifiers_judge_the_temporary_file_before_the_rename() {
    let d = dir("ts-pending");
    let out = d.join("p.tally");
    save_judged(&mut sound().work(), &out).unwrap();
    let before = fs::read(&out).unwrap();
    let mut w = read(&out);
    set_json(&mut w.project, &Slot::Report(E1.into()), |v| v["parts"] = json!(["changed"]));

    // Dropped (a crash, a cancel): nothing changed.
    {
        let pending = tally::begin_save(&w, &out).unwrap();
        assert!(pending.temp_path().exists() && pending.report.sound());
        assert_eq!(sha256_hex(&fs::read(pending.temp_path()).unwrap()), pending.file_sha256);
        assert_eq!(fs::read(&out).unwrap(), before);
    }
    assert_eq!(names(&d).len(), 2);
    assert_eq!(fs::read(&out).unwrap(), before);

    // The seal verifier finds a failure in the new file that was not there at open: no save.
    let pending = tally::begin_save(&w, &out).unwrap();
    assert!(matches!(pending.finish(&mut w, &[Check::K9], &[seal_failure()]), Err(SaveError::Check { new, .. }) if new == [seal_failure()]));
    assert_eq!(fs::read(&out).unwrap(), before);
    assert_eq!(names(&d).len(), 2);

    // It was failing at open already: the save goes through, and the last good save stays.
    // (Fix round 1: the verifier's finding is handed over before anything is changed, and
    // the change is made elsewhere; a dead experiment is written as read.)
    let mut known = read(&out);
    known.found_at_open([seal_failure()], &BTreeSet::new());
    assert_eq!(known.at_open().dead_experiments.iter().collect::<Vec<_>>(), [E1]);
    set_json(&mut known.project, &Slot::Project, |v| v["experiments"][1]["archived"] = json!(true));
    let last_before = fs::read(tally::last_good_path(&out)).unwrap();
    let pending = tally::begin_save(&known, &out).unwrap();
    let saved = pending.finish(&mut known, &[Check::K9, Check::K11], &[seal_failure()]).unwrap();
    assert!(!saved.last_good_replaced);
    assert_ne!(fs::read(&out).unwrap(), before);
    assert_eq!(fs::read(tally::last_good_path(&out)).unwrap(), last_before);
    // ...and it is on record in the file now: the next open finds it with no seal verifier.
    let again = read(&out);
    assert_eq!(again.at_open().failures, [seal_failure().frozen()]);
    assert_eq!(again.at_open().dead_experiments.iter().collect::<Vec<_>>(), [E1]);
    // (Before fix round 1 a seal failure that was gone at the next save was refused. Now it
    // stays on record, so a save in which the verifier no longer finds it goes through and
    // the experiment is still dead; SPEC 3.2, added 29 Nov.)
    let pending = tally::begin_save(&known, &out).unwrap();
    assert!(!pending.finish(&mut known, &[Check::K9, Check::K11], &[]).unwrap().last_good_replaced);
    assert_eq!(read(&out).at_open().dead_experiments.iter().collect::<Vec<_>>(), [E1]);
    // A record itself can never be dropped: a file whose record is gone is refused.
    let mut again = read(&out);
    let mut v: Value = serde_json::from_slice(again.project.file(tally::CHECKS_ID).unwrap()).unwrap();
    assert_eq!(v["failed"].as_array().unwrap().len(), 1);
    v.as_object_mut().unwrap().remove("failed");
    again.project.update_file(tally::CHECKS_ID, serde_json::to_vec(&v).unwrap()).unwrap();
    assert!(!tally::save(&mut again, &out).unwrap().last_good_replaced, "the record is written again from what was found at open");
    assert_eq!(read(&out).at_open().failures, [seal_failure().frozen()]);
    done(&d);
}

// ------------------------------------------------------------------ hostile files, through the whole open

#[test]
fn hostile_every_changed_byte_of_a_project_file_is_caught_or_changes_nothing() {
    // A whole `.tally` file with one byte changed, at every position in turn. Opening must
    // never panic. If the file still opens with every check passing, then every file in it
    // is byte for byte the original: no change to the data gets through unseen.
    let d = dir("ts-flip");
    let out = d.join("p.tally");
    tally::save(&mut sound().work(), &out).unwrap();
    let good = fs::read(&out).unwrap();
    let original = read(&out).project;
    let (mut sound_reads, mut dead, mut partly) = (0, 0, 0);
    for i in 0..good.len() {
        let mut b = good.clone();
        b[i] ^= 0x20;
        fs::write(&out, &b).unwrap();
        match tally::open(&out).unwrap() {
            Opened::Read { work, .. } => {
                if work.at_open().sound() {
                    assert_eq!(work.project, original, "byte {i} changed the content and every check passed");
                    sound_reads += 1;
                } else if work.at_open().dead_file {
                    dead += 1;
                } else {
                    partly += 1;
                }
            }
            Opened::Dead { report, .. } => {
                assert!(report.dead_file && report.failures.len() == 1);
                dead += 1;
            }
            Opened::NotATallyFile | Opened::NewerContainer => dead += 1,
        }
    }
    assert_eq!(sound_reads + dead + partly, good.len());
    // The only bytes that can change unseen are those nothing reads: in each directory record
    // the two "made by" bytes and the six attribute bytes, and the unused last bits of a
    // packed entry. None of them is content, and the whole-file fingerprint covers them.
    assert!(sound_reads <= 9 * (original.files().count() + 2), "{sound_reads} of {} bytes", good.len());
    assert!(dead > good.len() / 2);
    done(&d);
}

#[test]
fn hostile_every_cut_of_a_project_file_is_refused() {
    let d = dir("ts-cut");
    let out = d.join("p.tally");
    tally::save(&mut sound().work(), &out).unwrap();
    let good = fs::read(&out).unwrap();
    for len in (0..good.len()).step_by(7) {
        fs::write(&out, &good[..len]).unwrap();
        match tally::open(&out).unwrap() {
            Opened::Dead { .. } | Opened::NotATallyFile => {}
            other => panic!("a file cut to {len} bytes: {other:?}"),
        }
    }
    done(&d);
}

#[test]
fn hostile_text_from_a_file_never_becomes_a_path_or_a_command() {
    // Names typed by a person live only inside JSON text; an id that tries to leave its
    // folder is not an id of the layout, and the container refuses the path itself.
    for evil in ["../../etc/passwd", "..", "a/b", "C:\\x", "<script>alert(1)</script>", "$(rm -rf ~)", ""] {
        assert!(!tally::is_uuid(evil));
        assert_eq!(Slot::of_path(&format!("tally/experiments/{evil}/experiment.json")), None);
        assert_eq!(Slot::of_id(&format!("tally:exp:{evil}:experiment")), None);
    }
    let mut p = Project::new("x");
    for path in ["tally/../outside.json", "/tally/project.json", "tally\\project.json", "tally/experiments/../../x"] {
        assert!(p.add_file("tally", "evil", path, tally::JSON_MEDIA_TYPE, b"{}".to_vec()).is_err(), "{path}");
    }
    // A hostile name in a file is only ever data: it fails nothing and is returned as bytes.
    let mut fx = sound();
    let name = "<img src=x onerror=alert(1)>'; DROP TABLE x; --";
    fx.name = name.into();
    fx.edit(&Slot::Project, |v| v["name"] = json!(name));
    fx.edit(&Slot::SheetSettings(S1.into()), |v| v["columns"][0]["name"] = json!("=HYPERLINK(\"http://x\")"));
    // (The sealed copy of the settings follows, as it is a byte copy.)
    let (copy, sha) = (fx.get(&Slot::SheetSettings(S1.into())).to_vec(), sha256_hex(fx.get(&Slot::SheetSettings(S1.into()))));
    fx.put(&Slot::SealedSheet(E1.into(), SEAL.into(), S1.into()), copy);
    fx.edit(&Slot::SealedList(E1.into(), SEAL.into()), |v| v["sheets"][0]["settings_sha256"] = json!(sha));
    let r = fx.report();
    assert!(r.sound(), "{:?}", r.failures);
    // The words of a failure are codes; what quotes the file is only in `detail`.
    let mut fx = sound();
    fx.edit(&Slot::Experiment(E1.into()), |v| v["way_in"] = json!("<script>"));
    for f in fx.report().failures {
        assert!(!f.rule.contains('<') && !f.check.code().contains('<'));
    }
}

// ------------------------------------------------------------------ fix round 1

#[test]
fn fix_3_unknown_values_in_checks_json_are_kept_as_their_own_text() {
    let d = dir("ts-raw");
    let out = d.join("p.tally");
    let mut w = sound().work();
    // A newer Tally added fields to the list and to one entry.
    let text = String::from_utf8(w.project.file(tally::CHECKS_ID).unwrap().to_vec()).unwrap();
    let id = Slot::Report(E1.into()).id();
    let entry = r#"{"bytes":"#;
    let at = text.find(&format!(r#""id":"{id}""#)).unwrap();
    let start = text[..at].rfind(entry).unwrap();
    let mut changed = text.clone();
    changed.insert_str(start + 1, r#""added":12345678901234567890123,"#);
    let changed = changed.replacen(r#"{"files":"#, r#"{"extra":{"ratio":1.10,"list":[1.0,1E+2]},"files":"#, 1);
    assert_ne!(changed, text);
    w.project.update_file(tally::CHECKS_ID, changed.into_bytes()).unwrap();
    tally::save(&mut w, &out).unwrap();
    let mut w = read(&out);
    assert!(w.at_open().sound(), "{:?}", w.at_open().failures);
    // A save after a change rewrites the list; the unknown values come through as written.
    set_json(&mut w.project, &Slot::Report(E1.into()), |v| v["parts"] = json!(["changed"]));
    tally::save(&mut w, &out).unwrap();
    let after = String::from_utf8(read(&out).project.file(tally::CHECKS_ID).unwrap().to_vec()).unwrap();
    assert!(after.contains(r#""added":12345678901234567890123"#), "{after}");
    assert!(after.contains(r#""extra":{"list":[1.0,1E+2],"ratio":1.10}"#), "{after}");
    done(&d);
}

#[test]
fn fix_1_a_refused_save_changes_nothing_in_memory_and_is_refused_again() {
    let d = dir("ts-fix1");
    let out = d.join("p.tally");
    let mut w = sound().work();
    w.project.add_file("tally", tally::SIGNATURE_ID, &Slot::Signature.path(), tally::JSON_MEDIA_TYPE, b"{\"alg\":\"Ed25519\"}".to_vec()).unwrap();
    tally::save(&mut w, &out).unwrap();
    let on_disk = fs::read(&out).unwrap();
    let mut w = read(&out);
    set_json(&mut w.project, &Slot::Report(E1.into()), |v| v["parts"] = json!(["changed"]));
    // Refused once, refused every time: the fingerprint list in memory is as it was read.
    let before = w.clone();
    for _ in 0..3 {
        assert!(matches!(tally::save(&mut w, &out), Err(SaveError::NotAllowed("signed"))));
        assert!(matches!(tally::begin_save(&w, &out), Err(SaveError::NotAllowed("signed"))));
        assert_eq!(w, before);
    }
    // The caller writing the new list into the project itself does not get past it either:
    // the signature was taken over the list in the file on disk.
    let mut sly = w.clone();
    tally::write_checks(&mut sly.project, None, None).unwrap();
    assert_ne!(sly.project.file(tally::CHECKS_ID), w.project.file(tally::CHECKS_ID));
    assert!(matches!(tally::save(&mut sly, &out), Err(SaveError::NotAllowed("signed"))));
    assert_eq!(fs::read(&out).unwrap(), on_disk, "nothing was written");
    assert_eq!(names(&d).len(), 1, "a file with a signature and no signature verifier run has no last good save");

    // Every other way a save can stop leaves the project in memory as it was, too.
    w.project.remove_file(tally::SIGNATURE_ID).unwrap();
    // Over the budget.
    let mut big = w.clone();
    for i in 0..199 {
        let slot = Slot::SheetSettings(format!("{i:08x}-0000-4000-8000-000000000000"));
        big.project.add_file("tally", &slot.id(), &slot.path(), slot.media_type(), b"{}".to_vec()).unwrap();
    }
    let before = big.clone();
    assert!(matches!(tally::save(&mut big, &out), Err(SaveError::NotAllowed("over-budget"))));
    assert_eq!(big, before);
    // The container cannot write (no such folder).
    let before = w.clone();
    assert!(matches!(tally::save(&mut w, d.join("no such folder").join("p.tally")), Err(SaveError::Container(_))));
    assert_eq!(w, before);
    // A new failure, found on reading back.
    let mut bad = w.clone();
    set_json(&mut bad.project, &Slot::Experiment(E2.into()), |v| v["created"] = json!("yesterday"));
    let before = bad.clone();
    assert!(matches!(tally::save(&mut bad, &out), Err(SaveError::Check { .. })));
    assert_eq!(bad, before);
    // Stopped by another verifier, or dropped before `finish`.
    let before = w.clone();
    let pending = tally::begin_save(&w, &out).unwrap();
    assert!(matches!(pending.finish(&mut w, &[Check::K9], &[seal_failure()]), Err(SaveError::Check { .. })));
    drop(tally::begin_save(&w, &out).unwrap());
    assert_eq!(w, before);
    assert_eq!(fs::read(&out).unwrap(), on_disk);
    // Only a finished save gives the project its new list, and it is the one in the file.
    tally::save(&mut w, &out).unwrap();
    assert_ne!(w.project.file(tally::CHECKS_ID), before.project.file(tally::CHECKS_ID));
    assert_eq!(read(&out).project, w.project);
    done(&d);
}

/// The sound project with nothing in it that another verifier must judge: no seal, no trail.
fn unsealed() -> Fx {
    let mut fx = sound();
    fx.remove(&seal_file_id());
    fx.remove(&trail_file_id());
    for slot in [Slot::SealedList(E1.into(), SEAL.into()), Slot::SealedLabels(E1.into(), SEAL.into()), Slot::SealedSheet(E1.into(), SEAL.into(), S1.into())] {
        fx.remove(&slot.id());
    }
    fx.edit(&Slot::Experiment(E1.into()), |v| {
        v["seals"] = json!([]);
        v["state"] = json!("open");
        v["uses"][0]["pinned_at"] = Value::Null;
    });
    fx
}

#[test]
fn fix_2_the_last_good_save_is_replaced_only_when_every_check_the_file_needs_has_run() {
    let d = dir("ts-fix2");
    let out = d.join("p.tally");
    // A seal and a trail are in the file, and no verifier of either ran on the new file.
    let mut w = sound().work();
    let pending = tally::begin_save(&w, &out).unwrap();
    assert_eq!(pending.report.not_judged, [Check::K9, Check::K11]);
    drop(pending);
    assert!(!tally::save(&mut w, &out).unwrap().last_good_replaced);
    assert!(!tally::last_good_path(&out).exists());
    // Only one of the two ran; the wrong one ran; found nothing but named nothing.
    for ran in [&[Check::K9][..], &[Check::K11], &[Check::K10], &[]] {
        let pending = tally::begin_save(&w, &out).unwrap();
        assert!(!pending.finish(&mut w, ran, &[]).unwrap().last_good_replaced, "{ran:?}");
        assert!(!tally::last_good_path(&out).exists(), "{ran:?}");
    }
    // Both ran and found nothing.
    let pending = tally::begin_save(&w, &out).unwrap();
    assert!(pending.finish(&mut w, &[Check::K11, Check::K9], &[]).unwrap().last_good_replaced);
    assert_eq!(fs::read(tally::last_good_path(&out)).unwrap(), fs::read(&out).unwrap());
    let last = fs::read(tally::last_good_path(&out)).unwrap();
    // With a signature there are three, and the plain save still names none.
    w.project.add_file("tally", tally::SIGNATURE_ID, &Slot::Signature.path(), tally::JSON_MEDIA_TYPE, b"{\"alg\":\"Ed25519\"}".to_vec()).unwrap();
    let pending = tally::begin_save(&w, &out).unwrap();
    assert_eq!(pending.report.not_judged, [Check::K9, Check::K10, Check::K11]);
    assert!(!pending.finish(&mut w, &[Check::K9, Check::K11], &[]).unwrap().last_good_replaced);
    assert_eq!(fs::read(tally::last_good_path(&out)).unwrap(), last, "the earlier last good save stays");
    assert!(save_judged(&mut w, &out).unwrap().last_good_replaced);

    // A file with nothing for another verifier: the plain save replaces it, as before.
    let plain = d.join("plain.tally");
    let mut w = unsealed().work();
    assert!(tally::begin_save(&w, &plain).unwrap().report.not_judged.is_empty());
    assert!(tally::save(&mut w, &plain).unwrap().last_good_replaced);
    assert_eq!(fs::read(tally::last_good_path(&plain)).unwrap(), fs::read(&plain).unwrap());
    done(&d);
}

/// A file in which E2's labels name a column the shared sheet S1 does not have: E2 is dead
/// at open (K6, a reference), E1 is sound.
fn dangling(d: &Path) -> PathBuf {
    let out = d.join("p.tally");
    let mut fx = sound();
    fx.edit(&Slot::Labels(E2.into()), |v| v["by_sheet"][0]["roles"] = json!([{"column":"c9","role":"measure"}]));
    fx.project().write(&out).unwrap();
    out
}

fn add_column(p: &mut Project, sheet: &str, id: &str) {
    set_json(p, &Slot::SheetSettings(sheet.into()), |v| {
        v["calculated"].as_array_mut().unwrap().push(json!({"id":id,"name":"Half","unit":"mg","formula":"c4/2","grammar":1}))
    });
}

#[test]
fn fix_5_a_failure_that_work_elsewhere_makes_gone_does_not_stop_the_save_and_the_part_stays_dead() {
    let d = dir("ts-fix5-gone");
    let out = dangling(&d);
    let mut w = read(&out);
    let at_open = w.at_open().clone();
    assert_eq!(at_open.dead_experiments.iter().collect::<Vec<_>>(), [E2]);
    assert_eq!(at_open.failures.len(), 1);
    let failure = at_open.failures[0].clone();
    assert_eq!((failure.check, failure.rule, &failure.place), (Check::K6, "3.1-reference", &Place::Experiment(E2.into())));
    let dead: Vec<(String, Vec<u8>)> = w.project.files().filter(|f| f.path.contains(E2)).map(|f| (f.id.clone(), w.project.file(&f.id).unwrap().to_vec())).collect();

    // Work on the sound experiment gives the shared sheet a column c9: the reference that
    // failed would now be found. The save goes through.
    add_column(&mut w.project, S1, "c9");
    let saved = tally::save(&mut w, &out).unwrap();
    assert!(!saved.last_good_replaced, "a dead experiment remains");
    assert!(!tally::last_good_path(&out).exists());

    // The dead experiment is dead at the next open, by the record alone, and byte for byte as read.
    let mut again = read(&out);
    assert_eq!(again.at_open().failures, [failure.frozen()], "{:?}", again.at_open().failures);
    let recorded = &again.at_open().failures[0];
    assert_eq!((recorded.check, recorded.rule, recorded.detail.as_str(), &recorded.place, &recorded.file), (Check::K6, tally::FROZEN, "3.1-reference", &failure.place, &failure.file));
    assert_eq!(again.at_open().dead_experiments, at_open.dead_experiments);
    assert!(!again.at_open().dead_file);
    for (id, bytes) in &dead {
        assert_eq!(again.project.file(id), Some(&bytes[..]), "{id}");
    }
    // The sound experiment's work is in the file.
    assert_eq!(again.project.file(&Slot::SheetSettings(S1.into()).id()), w.project.file(&Slot::SheetSettings(S1.into()).id()));
    // What the record looks like (SPEC 1.6.1).
    let v: Value = serde_json::from_slice(again.project.file(tally::CHECKS_ID).unwrap()).unwrap();
    assert_eq!(v["failed"], json!([{"check":"ids","rule":"3.1-reference","place":"experiment","part":E2,"file":failure.file,"doubt":null,"expected":null,"found":null}]));

    // Saved again and again: the record stays, one copy of it, and so does the verdict.
    for _ in 0..2 {
        set_json(&mut again.project, &Slot::Report(E1.into()), |v| v["parts"].as_array_mut().unwrap().push(json!("more")));
        assert!(!tally::save(&mut again, &out).unwrap().last_good_replaced);
        again = read(&out);
        assert_eq!(again.at_open().failures, [failure.frozen()]);
        assert_eq!(again.at_open().dead_experiments, at_open.dead_experiments);
    }
    // The record cannot be taken out by a save: it is written again from what was found at open.
    let mut v: Value = serde_json::from_slice(again.project.file(tally::CHECKS_ID).unwrap()).unwrap();
    v.as_object_mut().unwrap().remove("failed");
    again.project.update_file(tally::CHECKS_ID, serde_json::to_vec(&v).unwrap()).unwrap();
    tally::save(&mut again, &out).unwrap();
    assert_eq!(read(&out).at_open().failures, [failure.frozen()]);
    // Nor can the dead experiment be changed or taken out now that only the record holds it.
    let mut again = read(&out);
    let labels = Slot::Labels(E2.into()).id();
    let mut bytes = again.project.file(&labels).unwrap().to_vec();
    bytes.push(b' ');
    again.project.update_file(&labels, bytes).unwrap();
    assert!(tally::save(&mut again, &out).is_err());
    let mut again = read(&out);
    let its: Vec<String> = again.project.files().filter(|f| f.path.contains(E2)).map(|f| f.id.clone()).collect();
    for id in its {
        again.project.remove_file(&id).unwrap();
    }
    set_json(&mut again.project, &Slot::Project, |v| {
        v["experiments"].as_array_mut().unwrap().pop();
    });
    assert!(tally::save(&mut again, &out).is_err(), "a dead experiment cannot be removed on its own (3.2)");
    assert_eq!(read(&out).at_open().dead_experiments, at_open.dead_experiments);
    done(&d);
}

#[test]
fn fix_5_a_record_that_cannot_be_read_makes_the_whole_file_dead() {
    let d = dir("ts-fix5-record");
    let out = dangling(&d);
    let mut w = read(&out);
    tally::save(&mut w, &out).unwrap();
    let good = read(&out).project;
    let cases: Vec<(&str, Value)> = vec![
        ("/failed", json!("none")),
        ("/failed/0", json!("gone")),
        ("/failed/0/check", json!("no-such-check")),
        ("/failed/0/place", json!("nowhere")),
        ("/failed/0/part", json!("not an id")),
        ("/failed/0/part", Value::Null),
        ("/failed/0/doubt", json!("some")),
        ("/failed/0/rule", json!(7)),
        ("/failed/0/file", Value::Null),
        ("/failed/0/expected", json!(1)),
    ];
    for (pointer, value) in cases {
        let mut p = good.clone();
        let mut v: Value = serde_json::from_slice(p.file(tally::CHECKS_ID).unwrap()).unwrap();
        *v.pointer_mut(pointer).unwrap() = value.clone();
        p.update_file(tally::CHECKS_ID, serde_json::to_vec(&v).unwrap()).unwrap();
        let r = tally::check(&p);
        assert!(r.dead_file && r.failures.iter().any(|f| f.check == Check::K5 && f.place == Place::File && f.file == tally::CHECKS_ID), "{pointer} {value}: {:?}", r.failures);
    }
    // A record with a field left out.
    let mut p = good.clone();
    let mut v: Value = serde_json::from_slice(p.file(tally::CHECKS_ID).unwrap()).unwrap();
    v["failed"][0].as_object_mut().unwrap().remove("doubt");
    p.update_file(tally::CHECKS_ID, serde_json::to_vec(&v).unwrap()).unwrap();
    assert!(tally::check(&p).dead_file);
    // A record of a failing data seal keeps the doubt it put on the sheets.
    let mut p = good.clone();
    let mut v: Value = serde_json::from_slice(p.file(tally::CHECKS_ID).unwrap()).unwrap();
    v["failed"][0]["doubt"] = json!("every-sheet");
    p.update_file(tally::CHECKS_ID, serde_json::to_vec(&v).unwrap()).unwrap();
    let r = tally::check(&p);
    assert_eq!(r.doubt_sheets.iter().collect::<Vec<_>>(), [S1, S2]);
    assert!(r.failures.iter().any(|f| f.rule == tally::FROZEN && f.doubt == Doubt::EverySheet));
    done(&d);
}

#[test]
fn fix_5_a_new_failure_in_an_untouched_dead_experiment_is_a_moved_reference() {
    let d = dir("ts-fix5-moved");
    let out = d.join("p.tally");
    // E2's labels use column c5 of S1 (a calculated column); then its labels are damaged on disk.
    let mut fx = sound();
    fx.edit(&Slot::Labels(E2.into()), |v| v["by_sheet"][0]["roles"] = json!([{"column":"c5","role":"measure"}]));
    assert!(fx.report().sound(), "{:?}", fx.report().failures);
    let mut p = fx.project();
    let labels = Slot::Labels(E2.into()).id();
    let mut bytes = p.file(&labels).unwrap().to_vec();
    bytes.push(b' ');
    p.update_file(&labels, bytes).unwrap();
    p.write(&out).unwrap();
    let opened = read(&out);
    assert_eq!(opened.at_open().dead_experiments.iter().collect::<Vec<_>>(), [E2]);
    assert!(opened.at_open().failures.iter().all(|f| f.check == Check::K7));

    // Work elsewhere takes column c5 away: the dead experiment, untouched, now also fails a
    // reference. That does not stop the save, and nothing else becomes dead.
    let mut w = opened.clone();
    set_json(&mut w.project, &Slot::SheetSettings(S1.into()), |v| v["calculated"] = json!([]));
    assert!(!tally::save(&mut w, &out).unwrap().last_good_replaced);
    let again = read(&out);
    assert_eq!(again.at_open().dead_experiments.iter().collect::<Vec<_>>(), [E2]);
    let moved: Vec<&Failure> = again.at_open().failures.iter().filter(|f| f.check == Check::K6 && f.rule == "3.1-reference").collect();
    assert_eq!(moved.len(), 1);
    assert_eq!(moved[0].place, Place::Experiment(E2.into()));
    assert_eq!(again.project.file(&labels), opened.project.file(&labels), "written as read");

    // When something else stops the save, the error names the reference that moved.
    fs::remove_file(&out).unwrap();
    opened.project.write(&out).unwrap();
    let mut w = read(&out);
    set_json(&mut w.project, &Slot::SheetSettings(S1.into()), |v| v["calculated"] = json!([]));
    set_json(&mut w.project, &Slot::Experiment(E1.into()), |v| v["created"] = json!("yesterday"));
    match tally::save(&mut w, &out) {
        Err(SaveError::Check { new, gone, moved }) => {
            assert!(gone.is_empty());
            assert!(new.iter().all(|f| f.place == Place::Experiment(E1.into())) && !new.is_empty(), "{new:?}");
            assert_eq!(moved.len(), 1, "{moved:?}");
            assert_eq!((moved[0].check, moved[0].rule, &moved[0].place, &moved[0].file), (Check::K6, "3.1-reference", &Place::Experiment(E2.into()), &labels));
            assert!(!moved[0].detail.is_empty(), "the field that names the column");
        }
        other => panic!("{other:?}"),
    }
    // The same new failure with the dead experiment's own bytes changed is no moved reference.
    let mut w = read(&out);
    let mut v: Value = serde_json::from_slice(&w.project.file(&labels).unwrap()[..w.project.file(&labels).unwrap().len() - 1]).unwrap();
    v["by_sheet"][0]["roles"] = json!([{"column":"c9","role":"measure"}]);
    let mut bytes = serde_json::to_vec(&v).unwrap();
    bytes.push(b' ');
    w.project.update_file(&labels, bytes).unwrap();
    assert!(matches!(tally::save(&mut w, &out), Err(SaveError::Check { new, moved, .. }) if !new.is_empty() && moved.is_empty()));
    done(&d);
}

#[test]
fn fix_5_what_was_dead_at_open_is_saved_byte_for_byte_or_not_at_all() {
    let d = dir("ts-fix5-bytes");
    let out = damaged(&d);
    let before = fs::read(&out).unwrap();
    let opened = read(&out);
    // A file of the dead experiment taken out, one that had no failure of its own.
    let mut w = opened.clone();
    w.project.remove_file(&Slot::Plan(E2.into()).id()).unwrap();
    let stopped = tally::save(&mut w, &out);
    assert!(matches!(stopped, Err(SaveError::NotAllowed("dead-changed"))), "{stopped:?}");
    // A file added to it.
    let mut w = opened.clone();
    let slot = Slot::Report(E2.into());
    w.project.add_file("tally", &slot.id(), &slot.path(), slot.media_type(), serde_json::to_vec(&json!({"format":"tally-report","id":E2,"parts":[]})).unwrap()).unwrap();
    let stopped = tally::save(&mut w, &out);
    assert!(matches!(&stopped, Err(SaveError::Check { new, .. }) if new.len() == 1 && new[0].rule == "3.1-present-not-listed" && new[0].file == slot.id()), "{stopped:?}");
    assert_eq!(fs::read(&out).unwrap(), before);
    assert_eq!(names(&d).len(), 2);
    done(&d);
}

fn run(p: &str) -> String {
    format!("{}\n", json!({"at":T,"test":"t-test","name":null,"alpha":null,"control":null,"pairs":null,"p":p,"shown":null,"dataSha":null,"planSha":null,"reason":null}))
}

#[test]
fn fix_7_runs_jsonl_is_append_only_at_every_save() {
    let d = dir("ts-fix7");
    let out = d.join("p.tally");
    let id = Slot::Runs(E2.into()).id();
    let mut fx = sound();
    fx.put(&Slot::Runs(E2.into()), run("0.20").into_bytes());
    tally::save(&mut fx.work(), &out).unwrap();
    let on_disk = fs::read(&out).unwrap();
    let opened = read(&out);
    assert!(opened.at_open().sound());
    let refused = |w: &mut Work| match tally::save(w, &out) {
        Err(SaveError::Check { new, gone, moved }) => {
            assert!(gone.is_empty() && moved.is_empty());
            assert_eq!(new.len(), 1);
            assert_eq!((new[0].check, new[0].rule, &new[0].place, &new[0].file), (Check::K8, "1.6.13-append-only", &Place::Experiment(E2.into()), &id));
        }
        other => panic!("{other:?}"),
    };
    // The earlier run rewritten (a p-value made smaller), in a line of the same length.
    let mut w = opened.clone();
    w.project.update_file(&id, run("0.04").into_bytes()).unwrap();
    refused(&mut w);
    // The earlier run rewritten and a line added after it.
    let mut w = opened.clone();
    w.project.update_file(&id, format!("{}{}", run("0.04"), run("0.03")).into_bytes()).unwrap();
    refused(&mut w);
    // The earlier run dropped: a shorter file, an empty file, no file.
    let mut w = opened.clone();
    w.project.update_file(&id, Vec::new()).unwrap();
    refused(&mut w);
    let mut w = opened.clone();
    w.project.remove_file(&id).unwrap();
    refused(&mut w);
    // A line put before it.
    let mut w = opened.clone();
    w.project.update_file(&id, format!("{}{}", run("0.03"), run("0.20")).into_bytes()).unwrap();
    refused(&mut w);
    assert_eq!(fs::read(&out).unwrap(), on_disk, "nothing was written by any of them");

    // A run added after it: saved.
    let mut w = opened.clone();
    w.project.update_file(&id, format!("{}{}", run("0.20"), run("0.04")).into_bytes()).unwrap();
    tally::save(&mut w, &out).unwrap();
    // From then on the line just saved is an earlier line too, in the same session...
    let mut again = w.clone();
    again.project.update_file(&id, format!("{}{}", run("0.20"), run("0.01")).into_bytes()).unwrap();
    refused(&mut again);
    w.project.update_file(&id, format!("{}{}{}", run("0.20"), run("0.04"), run("0.01")).into_bytes()).unwrap();
    tally::save(&mut w, &out).unwrap();
    // ...and after the next open.
    let mut w = read(&out);
    assert!(w.at_open().sound());
    assert_eq!(w.project.file(&id).unwrap(), format!("{}{}{}", run("0.20"), run("0.04"), run("0.01")).as_bytes());
    w.project.update_file(&id, format!("{}{}", run("0.20"), run("0.04")).into_bytes()).unwrap();
    refused(&mut w);
    // An experiment that had no runs file gets one.
    let mut w = read(&out);
    let other = Slot::Runs(E1.into());
    w.project.add_file("tally", &other.id(), &other.path(), other.media_type(), run("0.5").into_bytes()).unwrap();
    tally::save(&mut w, &out).unwrap();
    assert!(read(&out).at_open().sound());
    done(&d);
}

// ------------------------------------------------------------------ fix round 2

#[test]
fn fix2_1_a_sound_experiment_removed_whole_takes_its_runs_with_it() {
    let d = dir("ts-fix2-1");
    let out = d.join("p.tally");
    let id = Slot::Runs(E2.into()).id();
    let mut fx = sound();
    fx.put(&Slot::Runs(E2.into()), run("0.20").into_bytes());
    tally::save(&mut fx.work(), &out).unwrap();
    let opened = read(&out);
    // The whole of E2 taken out of the project, and out of project.json.
    let mut w = opened.clone();
    let its: Vec<String> = w.project.files().filter(|f| f.path.contains(E2)).map(|f| f.id.clone()).collect();
    assert!(its.contains(&id));
    for file in its {
        w.project.remove_file(&file).unwrap();
    }
    set_json(&mut w.project, &Slot::Project, |v| {
        v["experiments"].as_array_mut().unwrap().pop();
    });
    tally::save(&mut w, &out).unwrap();
    let again = read(&out);
    assert!(again.at_open().sound(), "{:?}", again.at_open().failures);
    assert!(again.project.file(&id).is_none() && !again.at_open().experiments.iter().any(|e| e == E2));
    // While the experiment is in the project its runs cannot go, whatever else of it does.
    let mut w = opened.clone();
    w.project.remove_file(&id).unwrap();
    assert!(matches!(tally::save(&mut w, &out), Err(SaveError::Check { new, .. }) if new.len() == 1 && new[0].rule == "1.6.13-append-only"));
    let mut w = opened.clone();
    for slot in [Slot::Runs(E2.into()), Slot::Plan(E2.into()), Slot::Labels(E2.into())] {
        w.project.remove_file(&slot.id()).unwrap();
    }
    assert!(tally::save(&mut w, &out).is_err());
    done(&d);
}

#[test]
fn fix2_3_a_finished_save_reports_the_references_that_moved() {
    let d = dir("ts-fix2-3");
    let out = damaged(&d);
    // Nothing moved: the list is empty.
    let mut w = read(&out);
    assert!(tally::save(&mut w, &out).unwrap().moved.is_empty());
    let out = d.join("m.tally");
    let mut fx = sound();
    fx.edit(&Slot::Labels(E2.into()), |v| v["by_sheet"][0]["roles"] = json!([{"column":"c5","role":"measure"}]));
    let mut p = fx.project();
    let labels = Slot::Labels(E2.into()).id();
    let mut bytes = p.file(&labels).unwrap().to_vec();
    bytes.push(b' ');
    p.update_file(&labels, bytes).unwrap();
    p.write(&out).unwrap();
    let mut w = read(&out);
    set_json(&mut w.project, &Slot::SheetSettings(S1.into()), |v| v["calculated"] = json!([]));
    let saved = tally::save(&mut w, &out).unwrap();
    assert_eq!(saved.moved.len(), 1, "{:?}", saved.moved);
    assert_eq!((saved.moved[0].check, saved.moved[0].rule, &saved.moved[0].place, &saved.moved[0].file), (Check::K6, "3.1-reference", &Place::Experiment(E2.into()), &labels));
    done(&d);
}

/// A save whose place no longer holds just before the rename (a folder swapped meanwhile) changes nothing
/// (job project-file-2, item 4).
#[test]
fn a_save_refused_just_before_the_rename_changes_nothing() {
    let d = dir("save-checked");
    let f = d.join("x.tally");
    let mut work = sound().work();
    // the seal and trail verifiers are named as run, so the last good save is replaced too
    let ran = [Check::K9, Check::K10, Check::K11];
    assert!(tally::begin_save(&work, &f).unwrap().finish(&mut work, &ran, &[]).unwrap().last_good_replaced);
    let before = fs::read(&f).unwrap();
    let last = fs::read(tally::last_good_path(&f)).unwrap();
    let names_before = names(&d);
    let calls = std::cell::Cell::new(0);
    let r = tally::save_checked(&mut work, &f, || {
        calls.set(calls.get() + 1);
        false
    });
    assert!(matches!(r, Err(SaveError::NotAllowed("moved"))), "{r:?}");
    assert_eq!(calls.get(), 1);
    assert_eq!(fs::read(&f).unwrap(), before);
    assert_eq!(fs::read(tally::last_good_path(&f)).unwrap(), last);
    assert_eq!(names(&d), names_before, "no temporary file left");
    // asked again before the last good save is replaced
    let calls = std::cell::Cell::new(0);
    let saved = tally::begin_save(&work, &f)
        .unwrap()
        .finish_checked(&mut work, &ran, &[], || {
            calls.set(calls.get() + 1);
            calls.get() == 1
        })
        .unwrap();
    assert!(!saved.last_good_replaced && calls.get() == 2);
    done(&d);
}
