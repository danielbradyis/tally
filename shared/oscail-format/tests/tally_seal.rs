//! A Tally sealed file is carried as an opaque module file (tally/seal NOTES.md, S7, build plan task 3).
use oscail_format::{Project, TALLY_SEAL_MEDIA_TYPE};
use std::fs::{self, File};
use std::io::Read;
use std::path::PathBuf;

const ID: &str = "TLY-20261118-0001-G8DWK-35SXX-GT5G8-NW5VT-M6S6J-ZA";

fn tmp(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("oscail-seal-{}-{name}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    dir.join("p.oscail")
}

/// The bytes stored in the archive itself, read without the library.
fn raw_entry(path: &PathBuf, name: &str) -> Vec<u8> {
    let mut zip = zip::ZipArchive::new(File::open(path).unwrap()).unwrap();
    let mut buf = Vec::new();
    zip.by_name(name).unwrap().read_to_end(&mut buf).unwrap();
    buf
}

fn carry(name: &str, sealed: &[u8]) {
    let path = tmp(name);
    let mut p = Project::new("seal test");
    p.add_tally_seal(ID, sealed.to_vec()).unwrap();
    p.write(&path).unwrap();
    let back = Project::read(&path).unwrap();
    assert_eq!(back.tally_seal(ID), Some(sealed), "read gives different bytes");
    assert_eq!(raw_entry(&path, &format!("tally/seals/{ID}.json")), sealed, "archive holds different bytes");
    let f = back.files().find(|f| f.path == format!("tally/seals/{ID}.json")).unwrap();
    assert_eq!(f.media_type, TALLY_SEAL_MEDIA_TYPE);
    // Saving again changes nothing.
    back.write(&path).unwrap();
    assert_eq!(Project::read(&path).unwrap().tally_seal(ID), Some(sealed));
    fs::remove_dir_all(path.parent().unwrap()).unwrap();
}

#[test]
fn write_then_read_gives_identical_bytes() {
    carry("same", br#"{"format":"tally-seal","version":3,"id":"TLY-20261118-0001-G8DWK-35SXX-GT5G8-NW5VT-M6S6J-ZA"}"#);
}

#[test]
fn never_parses_or_reserialises() {
    // Odd spacing, key order, a trailing newline, CRLF, a BOM and an escaped character: any parse
    // and re-serialise would change at least one of these.
    let sealed = b"\xEF\xBB\xBF{ \"version\" :3,\r\n\t\"format\":\"tally-seal\", \"x\":\"\\u00e9\", \"n\":1.50 }\n\n";
    carry("odd", sealed);
}

#[test]
fn repeated_field_or_damaged_file_is_carried_unchanged() {
    carry("repeat", br#"{"format":"tally-seal","version":3,"version":2}"#);
    carry("cut", br#"{"format":"tally-seal","vers"#);
    carry("binary", &[0xff, 0x00, 0xfe, b'{', 0x80, 0x00]);
    carry("empty", b"");
}

#[test]
fn refuses_a_seal_id_that_could_leave_the_folder() {
    let mut p = Project::new("x");
    for bad in ["", "../x", "a/b", "a.json", "a b", "a:b", &"A".repeat(65)] {
        assert!(p.add_tally_seal(bad, b"{}".to_vec()).is_err(), "accepted {bad:?}");
    }
    p.add_tally_seal(ID, b"{}".to_vec()).unwrap();
    assert!(p.add_tally_seal(ID, b"{}".to_vec()).is_err(), "accepted the same seal twice");
}
