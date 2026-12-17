//! "Include the data" on an export (SPEC 1.11, item 23; job include-data, 1 Dec 2026): with the tick off no data value is
//! in the exported file, read back from the file's own bytes; with it on they are; the project exported from is not changed.

mod common;

/// The export under test: experiment E1, a new project id.
const NEW: &str = "99999999-9999-4999-8999-999999999999";
fn export_copy(w: &oscail_format::tally::Work, include: bool) -> oscail_format::Result<oscail_format::tally::Work> {
    export_experiment(w, E1, include, NEW)
}

use common::fixture::*;
use common::{dir, done};
use oscail_format::tally::{self, data_not_included, export_experiment, is_data_file, sha256_hex, Opened, Slot};
use std::fs;
use std::io::Read;

const RUN: &str = "{\"at\":\"2026-11-28T09:15:02Z\",\"test\":\"welchanova\",\"name\":\"Welch\",\"alpha\":\"0.050\",\"control\":\"Leaf\",\"pairs\":3,\"p\":\"0.04719\",\"shown\":\"0.047\",\"dataSha\":null,\"planSha\":null,\"reason\":null}\n";

/// Every byte of every entry of the file, unpacked, as one text (a ZIP packs, so the raw bytes alone prove nothing).
fn unpacked(path: &std::path::Path) -> String {
    let mut z = zip::ZipArchive::new(fs::File::open(path).unwrap()).unwrap();
    let mut all = String::new();
    for i in 0..z.len() {
        let mut b = Vec::new();
        z.by_index(i).unwrap().read_to_end(&mut b).unwrap();
        all.push_str(&String::from_utf8_lossy(&b));
        all.push('\n');
    }
    all
}

fn with_runs() -> oscail_format::tally::Work {
    let fx = sound();
    let mut p = fx.bare();
    p.add_file(tally::MODULE, &Slot::Runs(E1.into()).id(), &Slot::Runs(E1.into()).path(), Slot::Runs(E1.into()).media_type(), RUN.as_bytes().to_vec()).unwrap();
    tally::write_checks(&mut p, None, None).unwrap();
    new_work(p)
}

#[test]
fn ticked_the_values_are_in_the_file_unticked_none_is() {
    let d = dir("ex-tick");
    let w = with_runs();
    let (on, off) = (d.join("on.tally"), d.join("off.tally"));
    tally::save(&mut export_copy(&w, true).unwrap(), &on).unwrap();
    tally::save(&mut export_copy(&w, false).unwrap(), &off).unwrap();
    let (a, b) = (unpacked(&on), unpacked(&off));
    for v in ["10.1", "12.0", "say \"\"hi\"\"", "0.04719"] {
        assert!(a.contains(v), "ticked: {v} missing");
        assert!(!b.contains(v), "unticked: {v} is in the file");
    }
    // the raw file bytes too, in case anything is stored unpacked
    assert!(!fs::read(&off).unwrap().windows(7).any(|w| w == b"0.04719"));
    // what stays: names and structure; what is left out is named with its fingerprint
    assert!(b.contains("\"left_out\""), "left_out is named");
    assert!(b.contains(&sha256_hex(TABLE_1.as_bytes())), "the fingerprint of the table stays");
    // the unticked file opens and is sound: a file named in left_out and absent is never a failed check
    let Opened::Read { work, .. } = tally::open(&off).unwrap() else { panic!("not read") };
    assert!(work.at_open().sound(), "{:?}", work.at_open().failures.iter().map(|f| f.rule).collect::<Vec<_>>());
    assert!(work.project.files().all(|f| !is_data_file(&f.id)));
    // ticked, the file is the project as it is
    let Opened::Read { work: w2, .. } = tally::open(&on).unwrap() else { panic!("not read") };
    assert!(w2.at_open().sound());
    assert_eq!(w2.project.file(&Slot::Table(S1.into()).id()), Some(TABLE_1.as_bytes()));
    done(&d);
}

#[test]
fn the_project_exported_from_is_not_changed() {
    let w = with_runs();
    let before = w.project.clone();
    let _ = export_copy(&w, false).unwrap();
    assert_eq!(w.project, before);
}

#[test]
fn only_the_listed_kinds_are_data_and_the_names_stay() {
    for slot in [Slot::Source(S1.into()), Slot::Table(S1.into()), Slot::Shown(S1.into()), Slot::Edits(S1.into()), Slot::Result(E1.into(), R1.into()),
        Slot::FigurePicture(E1.into(), F1.into()), Slot::Report(E1.into()), Slot::Runs(E1.into())] {
        assert!(is_data_file(&slot.id()), "{}", slot.id());
    }
    for slot in [Slot::Project, Slot::Checks, Slot::SheetSettings(S1.into()), Slot::Experiment(E1.into()), Slot::Plan(E1.into()), Slot::Labels(E1.into())] {
        assert!(!is_data_file(&slot.id()), "{}", slot.id());
    }
    assert!(!is_data_file("tally-seal:R-0001-data") && !is_data_file("nonsense"));
}

/// A project with the leaks a reviewer proved (1 Dec): a trail holding a value, a people file holding a name, a seal of the
/// other experiment, a signature and a slot this version does not know.
fn leaky() -> oscail_format::tally::Work {
    let mut fx = sound();
    fx.files.insert(trail_file_id(), (String::new(), String::new(), b"{\"entry\":1,\"new\":\"SECRET-42.7\"}\n".to_vec()));
    fx.files.insert(format!("tally-people:{KEY}.json"), (String::new(), String::new(), b"{\"keys\":[{\"name\":\"Jane Doe\"}]}".to_vec()));
    fx.files.insert("tally-seal:R-0002-other".into(), (String::new(), String::new(), b"{\"other\":\"SEAL-OF-E2\"}".to_vec()));
    let mut p = fx.bare();
    p.add_file(tally::MODULE, "tally:signature", "tally/signature.json", "application/json", b"{\"SIGNED\":1}".to_vec()).unwrap();
    p.add_file(tally::MODULE, "tally:mystery", "tally/mystery.txt", "text/plain", b"MYSTERY-VALUE".to_vec()).unwrap();
    tally::write_checks(&mut p, None, None).unwrap();
    new_work(p)
}

#[test]
fn history_people_seals_signature_and_unknown_files_never_leak() {
    let d = dir("ex-leak");
    for include in [true, false] {
        let out = d.join(format!("out-{include}.tally"));
        tally::save(&mut export_copy(&leaky(), include).unwrap(), &out).unwrap();
        let all = unpacked(&out);
        for secret in ["SECRET-42.7", "Jane Doe", "SEAL-OF-E2", "SIGNED", "MYSTERY-VALUE"] {
            assert!(!all.contains(secret), "include={include}: {secret} is in the file");
        }
        // the history, the signature and the unknown file are named; the people file is not (nothing refers to it)
        assert!(all.contains("tally-trail:") && all.contains("tally:mystery"), "include={include}: left_out names them");
        assert!(!all.contains("tally-people:"), "include={include}: people file is named");
        let Opened::Read { work, .. } = tally::open(&out).unwrap() else { panic!("not read") };
        assert!(work.at_open().sound(), "include={include}: {:?}", work.at_open().failures.iter().map(|f| f.rule).collect::<Vec<_>>());
    }
    done(&d);
}

#[test]
fn the_seal_of_the_exported_experiment_stays_and_the_others_do_not() {
    let w = export_copy(&leaky(), true).unwrap();
    assert!(w.project.file(&seal_file_id()).is_some());
    assert!(w.project.file("tally-seal:R-0002-other").is_none());
}

#[test]
fn an_export_is_one_experiment_with_a_new_project_id() {
    let d = dir("ex-one");
    let out = d.join("one.tally");
    tally::save(&mut export_copy(&with_runs(), true).unwrap(), &out).unwrap();
    let all = unpacked(&out);
    // the other experiment, its name, its sheet and its settings are not in the file
    assert!(!all.contains(E2) && !all.contains("\"Counts\"") && !all.contains(S2), "the other experiment travelled");
    assert!(all.contains(NEW) && !all.contains(&format!("\"id\":\"{P}\"")), "new project id");
    let Opened::Read { work, .. } = tally::open(&out).unwrap() else { panic!("not read") };
    let r = work.at_open();
    assert!(r.sound());
    assert_eq!(r.experiments, vec![E1.to_string()]);
    assert_eq!(r.study, Some(true));
    done(&d);
}

#[test]
fn includes_data_is_written_and_the_unticked_export_says_so() {
    for include in [true, false] {
        let w = export_copy(&with_runs(), include).unwrap();
        let text = String::from_utf8_lossy(w.project.file("tally:project").unwrap()).into_owned();
        assert!(text.contains(&format!("\"includes_data\":{include}")), "{text}");
    }
}

#[test]
fn the_ticked_export_blanks_the_originals_name_and_the_fingerprint_follows() {
    let d = dir("ex-orig");
    let out = d.join("orig.tally");
    let mut w = export_copy(&with_runs(), true).unwrap();
    tally::save(&mut w, &out).unwrap();
    let all = unpacked(&out);
    assert!(!all.contains("weights.xlsx"), "the original's name travelled");
    assert!(all.contains(&sha256_hex(b"the original file")), "the original's own fingerprint stays");
    let src = w.project.file(&Slot::Source(S1.into()).id()).unwrap().to_vec();
    assert!(String::from_utf8_lossy(&src).contains("\"name\":\"\""));
    assert!(all.contains(&sha256_hex(&src)), "checks.json holds the new fingerprint of source.json");
    let Opened::Read { work, .. } = tally::open(&out).unwrap() else { panic!("not read") };
    assert!(work.at_open().sound());
    done(&d);
}

#[test]
fn an_opened_unticked_export_is_known_as_data_not_included() {
    let d = dir("ex-notice");
    for (include, expect) in [(true, false), (false, true)] {
        let out = d.join(format!("n-{include}.tally"));
        tally::save(&mut export_copy(&with_runs(), include).unwrap(), &out).unwrap();
        let Opened::Read { work, .. } = tally::open(&out).unwrap() else { panic!("not read") };
        assert_eq!(data_not_included(&work), expect, "include={include}");
    }
    assert!(!data_not_included(&with_runs()), "an ordinary project");
    done(&d);
}
