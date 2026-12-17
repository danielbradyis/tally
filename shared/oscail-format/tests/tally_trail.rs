//! Audit trails and people key lists are carried as opaque module files
//! (tally/audit NOTES.md, D. Build plan, task 4), byte for byte, as seals are (S7).
use oscail_format::{Project, TALLY_PEOPLE_MEDIA_TYPE, TALLY_TRAIL_MEDIA_TYPE};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::PathBuf;

const KEY: &str = "ed25519-0123456789abcdef0123456789abcdef";

fn trail_name() -> String {
    format!("{KEY}.jsonl")
}
fn people_name() -> String {
    format!("{KEY}.json")
}

fn tmp(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("oscail-trail-{}-{name}", std::process::id()));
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

fn carry(name: &str, trail: &[u8], people: &[u8]) {
    let path = tmp(name);
    let mut p = Project::new("trail test");
    p.put_tally_trail(&trail_name(), trail.to_vec()).unwrap();
    p.put_tally_people(&people_name(), people.to_vec()).unwrap();
    p.write(&path).unwrap();
    let back = Project::read(&path).unwrap();
    assert_eq!(back.tally_trail(&trail_name()), Some(trail), "trail read gives different bytes");
    assert_eq!(back.tally_people(&people_name()), Some(people), "people read gives different bytes");
    assert_eq!(raw_entry(&path, &format!("tally/trails/{}", trail_name())), trail, "archive trail differs");
    assert_eq!(raw_entry(&path, &format!("tally/people/{}", people_name())), people, "archive people differs");
    let t: Vec<_> = back.tally_trails().collect();
    assert_eq!(t, vec![(trail_name().as_str(), trail)]);
    let k: Vec<_> = back.tally_people_files().collect();
    assert_eq!(k, vec![(people_name().as_str(), people)]);
    let media = |p: &str| back.files().find(|f| f.path == p).unwrap().media_type.clone();
    assert_eq!(media(&format!("tally/trails/{}", trail_name())), TALLY_TRAIL_MEDIA_TYPE);
    assert_eq!(media(&format!("tally/people/{}", people_name())), TALLY_PEOPLE_MEDIA_TYPE);
    // Saving again changes nothing.
    back.write(&path).unwrap();
    let again = Project::read(&path).unwrap();
    assert_eq!(again.tally_trail(&trail_name()), Some(trail));
    assert_eq!(again.tally_people(&people_name()), Some(people));
    fs::remove_dir_all(path.parent().unwrap()).unwrap();
}

#[test]
fn write_then_read_gives_identical_bytes() {
    let trail = "{\"v\":2,\"who\":\"Siobhán Ní Bhriain\",\"note\":\"µg ✓ 試験\"}\n{\"v\":2,\"seq\":2}\n{\"v\":2,\"se";
    carry("same", trail.as_bytes(), "{\"format\":\"tally-keys\",\"owner\":\"Éanna Ó Dálaigh\"}".as_bytes());
}

#[test]
fn never_parsed_or_reserialised() {
    // Not JSON at all, a BOM, CRLF, a repeated field, invalid UTF-8, NUL and empty files:
    // any parse would fail and any re-serialise would change these bytes.
    carry("odd", b"\xEF\xBB\xBF{ \"a\" :1,\r\n\"a\":2 }\r\n\xff\x00garbage\n", b"{\"owner\":\"x\",\"owner\":\"y\"");
    carry("binary", &[0xff, 0x00, 0xfe, b'{', 0x80], &[0xc3, 0x28, 0x00]);
    carry("empty", b"", b"");
}

#[test]
fn putting_again_replaces_the_carried_copy() {
    let path = tmp("replace");
    let mut p = Project::new("x");
    p.put_tally_trail(&trail_name(), b"{\"seq\":1}\n".to_vec()).unwrap();
    p.put_tally_trail(&trail_name(), b"{\"seq\":1}\n{\"seq\":2}\n".to_vec()).unwrap();
    assert_eq!(p.files().count(), 1);
    p.write(&path).unwrap();
    assert_eq!(Project::read(&path).unwrap().tally_trail(&trail_name()), Some(&b"{\"seq\":1}\n{\"seq\":2}\n"[..]));
    fs::remove_dir_all(path.parent().unwrap()).unwrap();
}

#[test]
fn refuses_names_that_do_not_match_exactly() {
    let hex = "0123456789abcdef0123456789abcdef";
    let bad_stems = [
        String::new(),
        hex.to_string(),
        format!("ed25519:{hex}"),
        format!("ed25519-{}", &hex[..31]),
        format!("ed25519-{hex}0"),
        format!("ed25519-{}", hex.to_uppercase()),
        format!("ed25519-{}g", &hex[..31]),
        format!("p256-{hex}"),
        format!("../ed25519-{hex}"),
        format!("x/ed25519-{hex}"),
        format!("ed25519-{hex}/.."),
        format!("ed25519-{hex}\0"),
        format!(" ed25519-{hex}"),
    ];
    let mut p = Project::new("x");
    for stem in &bad_stems {
        for name in [format!("{stem}.jsonl"), format!("{stem}.json"), stem.clone()] {
            assert!(p.put_tally_trail(&name, b"x".to_vec()).is_err(), "trail accepted {name:?}");
            assert!(p.put_tally_people(&name, b"x".to_vec()).is_err(), "people accepted {name:?}");
        }
    }
    // Each kind takes only its own extension.
    assert!(p.put_tally_trail(&people_name(), b"x".to_vec()).is_err());
    assert!(p.put_tally_people(&trail_name(), b"x".to_vec()).is_err());
    assert!(p.put_tally_trail(&format!("{KEY}.jsonl.tmp"), b"x".to_vec()).is_err());
    assert_eq!(p.files().count(), 0);
}

/// A crafted project whose manifest misuses the trail or people folder is refused on read.
fn crafted(name: &str, module: &str, id: &str, path: &str, media: &str) -> PathBuf {
    let out = tmp(name);
    let manifest = format!(
        r#"{{"format_version":1,"project_name":"x","modules":[{{"module":"{module}","files":[{{"id":"{id}","path":"{path}","media_type":"{media}"}}]}}]}}"#
    );
    let mut zip = zip::ZipWriter::new(File::create(&out).unwrap());
    let opts = zip::write::SimpleFileOptions::default();
    zip.start_file("mimetype", opts).unwrap();
    zip.write_all(b"application/x-oscail+zip").unwrap();
    zip.start_file("manifest.json", opts).unwrap();
    zip.write_all(manifest.as_bytes()).unwrap();
    zip.start_file(path, opts).unwrap();
    zip.write_all(b"x").unwrap();
    zip.finish().unwrap();
    out
}

#[test]
fn refuses_a_manifest_that_misuses_the_folders() {
    let t = trail_name();
    let tm = TALLY_TRAIL_MEDIA_TYPE;
    let good_id = format!("tally-trail:{t}");
    let good_path = format!("tally/trails/{t}");
    let cases: Vec<(&str, &str, String, String, &str)> = vec![
        ("wrongmodule", "folio", good_id.clone(), good_path.clone(), tm),
        ("pathmismatch", "tally", good_id.clone(), format!("tally/trails/{KEY}x.jsonl"), tm),
        ("otherfolder", "tally", good_id.clone(), format!("tally/other/{t}"), tm),
        ("badname", "tally", "tally-trail:evil.jsonl".into(), "tally/trails/evil.jsonl".into(), tm),
        ("noid", "tally", "plain".into(), good_path.clone(), tm),
        ("media", "tally", good_id.clone(), good_path.clone(), "text/plain"),
        ("peopleastrail", "tally", format!("tally-people:{t}"), good_path.clone(), TALLY_PEOPLE_MEDIA_TYPE),
    ];
    for (name, module, id, path, media) in cases {
        let f = crafted(name, module, &id, &path, media);
        assert!(Project::read(&f).is_err(), "read accepted {name}");
        fs::remove_dir_all(f.parent().unwrap()).unwrap();
    }
    // The same builder with a valid entry reads, so the refusals above are about the entry.
    let f = crafted("valid", "tally", &good_id, &good_path, tm);
    assert_eq!(Project::read(&f).unwrap().tally_trail(&t), Some(&b"x"[..]));
    fs::remove_dir_all(f.parent().unwrap()).unwrap();
}

#[test]
fn add_file_cannot_bypass_the_name_check_on_write() {
    let path = tmp("bypass");
    let mut p = Project::new("x");
    p.add_file("tally", "tally-trail:evil.jsonl", "tally/trails/evil.jsonl", TALLY_TRAIL_MEDIA_TYPE, b"x".to_vec())
        .unwrap();
    assert!(p.write(&path).is_err());
    assert!(!path.exists());
    fs::remove_dir_all(path.parent().unwrap()).unwrap();
}

#[test]
fn refuses_misused_people_entries() {
    let k = people_name();
    let pm = TALLY_PEOPLE_MEDIA_TYPE;
    let cases: Vec<(&str, &str, String, String, &str)> = vec![
        ("p-wrongmodule", "plate", format!("tally-people:{k}"), format!("tally/people/{k}"), pm),
        ("p-pathmismatch", "tally", format!("tally-people:{k}"), format!("tally/seals/{k}"), pm),
        ("p-jsonl", "tally", format!("tally-people:{}", trail_name()), format!("tally/people/{}", trail_name()), pm),
        ("p-media", "tally", format!("tally-people:{k}"), format!("tally/people/{k}"), TALLY_TRAIL_MEDIA_TYPE),
    ];
    for (name, module, id, path, media) in cases {
        let f = crafted(name, module, &id, &path, media);
        assert!(Project::read(&f).is_err(), "read accepted {name}");
        fs::remove_dir_all(f.parent().unwrap()).unwrap();
    }
}

#[test]
fn refuses_an_archive_with_a_name_stored_twice() {
    let out = tmp("dup");
    let t = trail_name();
    let manifest = format!(
        r#"{{"format_version":1,"project_name":"x","modules":[{{"module":"tally","files":[{{"id":"tally-trail:{t}","path":"tally/trails/{t}","media_type":"{TALLY_TRAIL_MEDIA_TYPE}"}}]}}]}}"#
    );
    // Written by hand: the zip crate refuses a repeated name, so build the bytes directly.
    let entries: Vec<(String, Vec<u8>)> = vec![
        ("mimetype".into(), b"application/x-oscail+zip".to_vec()),
        ("manifest.json".into(), manifest.into_bytes()),
        (format!("tally/trails/{t}"), b"FIRST".to_vec()),
        (format!("tally/trails/{t}"), b"SECOND".to_vec()),
    ];
    fs::write(&out, stored_zip(&entries)).unwrap();
    assert!(Project::read(&out).is_err(), "read accepted a repeated entry name");
    fs::remove_dir_all(out.parent().unwrap()).unwrap();
}

/// A minimal ZIP of stored entries, allowing repeated names.
fn stored_zip(entries: &[(String, Vec<u8>)]) -> Vec<u8> {
    fn crc32(d: &[u8]) -> u32 {
        let mut c = !0u32;
        for &b in d {
            c ^= b as u32;
            for _ in 0..8 {
                c = if c & 1 != 0 { (c >> 1) ^ 0xEDB8_8320 } else { c >> 1 };
            }
        }
        !c
    }
    let (mut out, mut central) = (Vec::new(), Vec::new());
    for (name, data) in entries {
        let (off, crc, n, len) = (out.len() as u32, crc32(data), name.len() as u16, data.len() as u32);
        out.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
        out.extend_from_slice(&[20, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        out.extend_from_slice(&crc.to_le_bytes());
        out.extend_from_slice(&len.to_le_bytes());
        out.extend_from_slice(&len.to_le_bytes());
        out.extend_from_slice(&n.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(name.as_bytes());
        out.extend_from_slice(data);
        central.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
        central.extend_from_slice(&[20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        central.extend_from_slice(&crc.to_le_bytes());
        central.extend_from_slice(&len.to_le_bytes());
        central.extend_from_slice(&len.to_le_bytes());
        central.extend_from_slice(&n.to_le_bytes());
        central.extend_from_slice(&[0u8; 12]);
        central.extend_from_slice(&off.to_le_bytes());
        central.extend_from_slice(name.as_bytes());
    }
    let (cd_off, cd_len, count) = (out.len() as u32, central.len() as u32, entries.len() as u16);
    out.extend_from_slice(&central);
    out.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
    out.extend_from_slice(&[0, 0, 0, 0]);
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&cd_len.to_le_bytes());
    out.extend_from_slice(&cd_off.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());
    out
}

#[test]
fn a_stored_zip_without_repeats_reads() {
    // Proves the hand-built archive above is valid, so its refusal is about the repeat.
    let out = tmp("nodup");
    let t = trail_name();
    let manifest = format!(
        r#"{{"format_version":1,"project_name":"x","modules":[{{"module":"tally","files":[{{"id":"tally-trail:{t}","path":"tally/trails/{t}","media_type":"{TALLY_TRAIL_MEDIA_TYPE}"}}]}}]}}"#
    );
    let entries: Vec<(String, Vec<u8>)> = vec![
        ("mimetype".into(), b"application/x-oscail+zip".to_vec()),
        ("manifest.json".into(), manifest.into_bytes()),
        (format!("tally/trails/{t}"), b"ONLY".to_vec()),
    ];
    fs::write(&out, stored_zip(&entries)).unwrap();
    assert_eq!(Project::read(&out).unwrap().tally_trail(&t), Some(&b"ONLY"[..]));
    fs::remove_dir_all(out.parent().unwrap()).unwrap();
}
