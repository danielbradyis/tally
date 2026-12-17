//! Step 0 (Daniel, 24 Nov, "test what exists first"): what the container did on 28 Nov 2026,
//! before the Tally project file was built on it. Every test here must stay true.
//! The tests named `gap_` record what the plain `read` lets through (SPEC 1.2, C1, C2, C8);
//! the strict reading a `.tally` file uses refuses each of them (tests/strict.rs).

mod common;

use common::{dir, done, manifest, zip_bytes, Bend, MIME};
use oscail_format::{Error, Project, FORMAT_VERSION, MANIFEST_PATH, MIMETYPE};
use std::fs;

const OCTET: &str = "application/octet-stream";

fn simple() -> Project {
    let mut p = Project::new("x");
    p.add_file("folio", "a", "folio/a.bin", OCTET, (0..=255u8).collect()).unwrap();
    p
}

#[test]
fn names_that_can_never_change() {
    assert_eq!(MIMETYPE, "application/x-oscail+zip");
    assert_eq!(MANIFEST_PATH, "manifest.json");
    assert_eq!(FORMAT_VERSION, 1);
    assert_eq!(oscail_format::TALLY_SEAL_MEDIA_TYPE, "application/vnd.oscail.tally-seal+json");
    assert_eq!(oscail_format::TALLY_TRAIL_MEDIA_TYPE, "application/vnd.oscail.tally-trail");
    assert_eq!(oscail_format::TALLY_PEOPLE_MEDIA_TYPE, "application/vnd.oscail.tally-keys+json");
}

#[test]
fn a_saved_file_starts_with_the_stored_mimetype_and_has_no_stray_bytes() {
    let d = dir("s0-first");
    let out = d.join("p.oscail");
    simple().write(&out).unwrap();
    let b = fs::read(&out).unwrap();
    assert_eq!(&b[0..4], b"PK\x03\x04", "first entry at byte 0");
    assert_eq!(u16::from_le_bytes([b[8], b[9]]), 0, "mimetype is stored, not packed");
    let (n, x) = (u16::from_le_bytes([b[26], b[27]]) as usize, u16::from_le_bytes([b[28], b[29]]) as usize);
    assert_eq!(&b[30..30 + n], b"mimetype");
    assert_eq!(&b[30 + n + x..30 + n + x + MIME.len()], MIME);
    // The end record is the last 22 bytes, with an empty comment.
    let e = b.len() - 22;
    assert_eq!(&b[e..e + 4], b"PK\x05\x06");
    assert_eq!(&b[e + 20..], &[0, 0]);
    done(&d);
}

#[test]
fn every_byte_value_comes_back_and_ids_and_order_are_kept() {
    let d = dir("s0-bytes");
    let out = d.join("p.oscail");
    let mut p = simple();
    p.add_file("folio", "b", "folio/b.bin", OCTET, Vec::new()).unwrap();
    p.write(&out).unwrap();
    let back = Project::read(&out).unwrap();
    assert_eq!(back, p);
    assert_eq!(back.file("a").unwrap(), (0..=255u8).collect::<Vec<u8>>());
    assert_eq!(back.file("b").unwrap(), b"");
    assert_eq!(back.files().map(|f| f.id.as_str()).collect::<Vec<_>>(), ["a", "b"]);
    done(&d);
}

#[test]
fn bad_paths_are_refused_when_added() {
    let mut p = Project::new("x");
    for bad in [
        "", "/abs", "a\\b", "c:/x", "a//b", "a/./b", "a/../b", "..", ".", "a/", "mimetype", "manifest.json",
    ] {
        assert!(p.add_file("folio", "i", bad, OCTET, vec![]).is_err(), "accepted path {bad:?}");
    }
    assert_eq!(p.files().count(), 0);
}

#[test]
fn bad_paths_are_refused_when_read() {
    let d = dir("s0-paths");
    for (i, bad) in ["../up", "/abs", "a//b", "c:/x", "mimetype", "manifest.json"].iter().enumerate() {
        let m = manifest("folio", "x", &[("i", bad, OCTET)]);
        let out = d.join(format!("{i}.oscail"));
        fs::write(&out, zip_bytes(&[("mimetype", MIME), ("manifest.json", &m), (bad, b"x")], &Bend::default())).unwrap();
        assert!(matches!(Project::read(&out), Err(Error::Invalid(_))), "read accepted path {bad:?}");
    }
    done(&d);
}

#[test]
fn an_id_or_path_used_twice_is_refused() {
    let mut p = simple();
    assert!(p.add_file("folio", "a", "folio/other.bin", OCTET, vec![]).is_err());
    assert!(p.add_file("plate", "z", "folio/a.bin", OCTET, vec![]).is_err());
    let d = dir("s0-twice");
    let out = d.join("p.oscail");
    let m = manifest("folio", "x", &[("a", "folio/a", OCTET), ("a", "folio/b", OCTET)]);
    fs::write(&out, zip_bytes(&[("mimetype", MIME), ("manifest.json", &m), ("folio/a", b"1"), ("folio/b", b"2")], &Bend::default()))
        .unwrap();
    assert!(matches!(Project::read(&out), Err(Error::Invalid(_))));
    done(&d);
}

#[test]
fn a_newer_container_is_told_apart_from_a_damaged_one() {
    let d = dir("s0-newer");
    let out = d.join("p.oscail");
    let m = br#"{"format_version":2,"project_name":"x","something_new":true}"#;
    fs::write(&out, zip_bytes(&[("mimetype", MIME), ("manifest.json", m)], &Bend::default())).unwrap();
    assert!(matches!(Project::read(&out), Err(Error::UnsupportedVersion(2))));
    done(&d);
}

#[test]
fn a_listed_file_that_is_missing_is_refused() {
    let d = dir("s0-missing");
    let out = d.join("p.oscail");
    let m = manifest("folio", "x", &[("a", "folio/a", OCTET)]);
    fs::write(&out, zip_bytes(&[("mimetype", MIME), ("manifest.json", &m)], &Bend::default())).unwrap();
    assert!(matches!(Project::read(&out), Err(Error::Invalid(_))));
    done(&d);
}

#[test]
fn not_a_zip_and_a_cut_off_zip_are_refused() {
    let d = dir("s0-notzip");
    let out = d.join("p.oscail");
    fs::write(&out, b"hello, not a zip").unwrap();
    assert!(Project::read(&out).is_err());
    fs::write(&out, b"").unwrap();
    assert!(Project::read(&out).is_err());
    let good = d.join("good.oscail");
    simple().write(&good).unwrap();
    let b = fs::read(&good).unwrap();
    for cut in [1, 10, 22, b.len() / 2] {
        fs::write(&out, &b[..b.len() - cut]).unwrap();
        assert!(Project::read(&out).is_err(), "read accepted a file cut by {cut} bytes");
    }
    done(&d);
}

#[test]
fn a_save_leaves_no_temporary_file_and_a_refused_save_leaves_the_old_file() {
    let d = dir("s0-tmp");
    let out = d.join("p.oscail");
    simple().write(&out).unwrap();
    let before = fs::read(&out).unwrap();
    assert_eq!(fs::read_dir(&d).unwrap().count(), 1, "only the project file is left");
    // A project that cannot be saved (a link to nothing) must not disturb the file on disk.
    let mut bad = simple();
    bad.manifest.links.push(oscail_format::Link { from: "a".into(), to: "nowhere".into(), relation: "r".into() });
    assert!(bad.write(&out).is_err());
    assert_eq!(fs::read(&out).unwrap(), before);
    assert_eq!(fs::read_dir(&d).unwrap().count(), 1);
    done(&d);
}

#[test]
fn update_file_needs_a_known_id() {
    let mut p = simple();
    assert!(p.update_file("nope", vec![1]).is_err());
    p.update_file("a", vec![9]).unwrap();
    assert_eq!(p.file("a"), Some(&[9u8][..]));
}

// ---- gaps found at step 0: what the plain `read` lets through (SPEC 1.2)

#[test]
fn gap_c1_plain_read_never_looks_at_the_mimetype_entry() {
    let d = dir("s0-c1");
    let out = d.join("p.oscail");
    let m = manifest("folio", "x", &[("a", "folio/a", OCTET)]);
    fs::write(&out, zip_bytes(&[("manifest.json", &m), ("folio/a", b"1")], &Bend::default())).unwrap();
    assert!(Project::read(&out).is_ok(), "the plain read opens a ZIP with no mimetype entry");
    fs::write(&out, zip_bytes(&[("manifest.json", &m), ("mimetype", b"text/plain"), ("folio/a", b"1")], &Bend::default())).unwrap();
    assert!(Project::read(&out).is_ok(), "the plain read opens a ZIP with a wrong, misplaced mimetype");
    done(&d);
}

#[test]
fn gap_c2_plain_read_drops_an_entry_the_manifest_does_not_list() {
    let d = dir("s0-c2");
    let (out, again) = (d.join("p.oscail"), d.join("again.oscail"));
    let m = manifest("folio", "x", &[("a", "folio/a", OCTET)]);
    fs::write(&out, zip_bytes(&[("mimetype", MIME), ("manifest.json", &m), ("folio/a", b"1"), ("hidden/b", b"SECRET")], &Bend::default()))
        .unwrap();
    let p = Project::read(&out).unwrap();
    p.write(&again).unwrap();
    let saved = fs::read(&again).unwrap();
    assert!(!saved.windows(8).any(|w| w == b"hidden/b"), "the unlisted entry is silently lost on save");
    done(&d);
}

#[test]
fn gap_c8_plain_read_accepts_stray_bytes_and_a_comment() {
    let d = dir("s0-c8");
    let out = d.join("p.oscail");
    let m = manifest("folio", "x", &[("a", "folio/a", OCTET)]);
    let entries: [(&str, &[u8]); 3] = [("mimetype", MIME), ("manifest.json", &m), ("folio/a", b"1")];
    let bend = Bend { comment: b"a note carried in the end record".to_vec(), ..Bend::default() };
    fs::write(&out, zip_bytes(&entries, &bend)).unwrap();
    assert!(Project::read(&out).is_ok(), "the plain read opens an archive with a comment");
    let bend = Bend { gap_after: Some((1, b"bytes between entries".to_vec())), ..Bend::default() };
    fs::write(&out, zip_bytes(&entries, &bend)).unwrap();
    assert!(Project::read(&out).is_ok(), "the plain read opens an archive with bytes between entries");
    done(&d);
}

/// SPEC 1.2 C3. Found at step 0: a manifest field this version does not name was lost on save
/// (the test was ignored until step 2 fixed it).
#[test]
fn c3_unknown_manifest_fields_are_kept_on_save() {
    let d = dir("s0-c3");
    let (out, again) = (d.join("p.oscail"), d.join("again.oscail"));
    let m = br#"{"format_version":1,"project_name":"x","added_later":{"k":[1,"two",null]},"modules":[{"module":"folio","module_note":"m","files":[{"id":"a","path":"folio/a","media_type":"application/octet-stream","file_note":7}]}],"links":[],"external":[]}"#;
    fs::write(&out, zip_bytes(&[("mimetype", MIME), ("manifest.json", m), ("folio/a", b"1")], &Bend::default())).unwrap();
    Project::read(&out).unwrap().write(&again).unwrap();
    let f = fs::File::open(&again).unwrap();
    let mut z = zip::ZipArchive::new(f).unwrap();
    let mut s = String::new();
    std::io::Read::read_to_string(&mut z.by_name("manifest.json").unwrap(), &mut s).unwrap();
    let v: serde_json::Value = serde_json::from_str(&s).unwrap();
    assert_eq!(v["added_later"], serde_json::json!({"k":[1,"two",null]}));
    assert_eq!(v["modules"][0]["module_note"], "m");
    assert_eq!(v["modules"][0]["files"][0]["file_note"], 7);
    done(&d);
}
