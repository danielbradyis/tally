//! The strict reading a one-program file uses (tally/docs/jobs/file-formats/SPEC.md 1.2,
//! C1 to C10; checks K1 to K4 of 3.1). Each test names the rule it holds.

mod common;

use common::{dir, done, manifest, zip_bytes, Bend, MIME};
use oscail_format::{Check, Error, Limits, Project, Rule};
use std::collections::HashSet;
use std::fs;
use std::path::Path;

const OCTET: &str = "application/octet-stream";

/// The rule a strict read of these bytes is refused by.
fn refused(d: &Path, bytes: &[u8]) -> Rule {
    let out = d.join("case.tally");
    fs::write(&out, bytes).unwrap();
    match Project::read_strict(&out, "tally") {
        Err(Error::Refused(r)) => r.rule,
        other => panic!("expected a refusal with a rule, got {other:?}"),
    }
}

fn two_files() -> Vec<u8> {
    manifest("tally", "x", &[("a", "tally/a", OCTET), ("b", "tally/b", OCTET)])
}

fn clean(m: &[u8]) -> Vec<(&str, &[u8])> {
    vec![("mimetype", MIME), ("manifest.json", m), ("tally/a", b"AAAA"), ("tally/b", b"BBBB")]
}

#[test]
fn a_clean_hand_built_archive_reads() {
    // Proves the archives below are valid apart from the one thing each bends.
    let d = dir("st-clean");
    let m = two_files();
    let out = d.join("p.tally");
    fs::write(&out, zip_bytes(&clean(&m), &Bend::default())).unwrap();
    let p = Project::read_strict(&out, "tally").unwrap();
    assert_eq!(p.file("a"), Some(&b"AAAA"[..]));
    assert_eq!(p.file("b"), Some(&b"BBBB"[..]));
    done(&d);
}

#[test]
fn what_this_library_writes_passes_the_strict_read() {
    let d = dir("st-own");
    let out = d.join("p.tally");
    let mut p = Project::new("x");
    p.add_file("tally", "small", "tally/small", OCTET, b"abc".to_vec()).unwrap();
    p.add_file("tally", "empty", "tally/empty", OCTET, Vec::new()).unwrap();
    // Large and repetitive: packed, and stored again where the ratio guard would trip.
    p.add_file("tally", "big", "tally/big.csv", "text/csv", b"1,2,3\n".repeat(400_000)).unwrap();
    p.add_file("tally", "zeros", "tally/zeros", OCTET, vec![0u8; 3 << 20]).unwrap();
    p.add_file("tally", "pic", "tally/p.png", "image/png", (0..=255u8).cycle().take(5000).collect()).unwrap();
    p.add_tally_seal("R-1", b"{}".to_vec()).unwrap();
    p.write_pending_strict(&out, "tally", &Limits::DEFAULT).unwrap().commit().unwrap();
    assert_eq!(Project::read_strict(&out, "tally").unwrap(), p);
    // The plain write gives the same layout.
    p.write(&out).unwrap();
    assert_eq!(Project::read_strict(&out, "tally").unwrap(), p);
    done(&d);
}

// ---- C1 (K1): the first entry is `mimetype`, stored, with exactly the expected bytes

#[test]
fn c1_mimetype_must_be_first_stored_and_exact() {
    let d = dir("st-c1");
    let m = two_files();
    let none = [("manifest.json", &m[..]), ("tally/a", b"AAAA"), ("tally/b", b"BBBB")];
    assert_eq!(refused(&d, &zip_bytes(&none, &Bend::default())), Rule::MimetypeNotFirst);
    let second = [("manifest.json", &m[..]), ("mimetype", MIME), ("tally/a", b"AAAA"), ("tally/b", b"BBBB")];
    assert_eq!(refused(&d, &zip_bytes(&second, &Bend::default())), Rule::MimetypeNotFirst);
    let packed = Bend { method: Some((0, 8)), ..Bend::default() };
    assert_eq!(refused(&d, &zip_bytes(&clean(&m), &packed)), Rule::MimetypeNotStored);
    for wrong in [&b"application/x-oscail+zip "[..], b"application/zip", b"", b"APPLICATION/X-OSCAIL+ZIP"] {
        let mut e = clean(&m);
        e[0] = ("mimetype", wrong);
        assert_eq!(refused(&d, &zip_bytes(&e, &Bend::default())), Rule::MimetypeWrong, "{wrong:?}");
    }
    for r in [Rule::MimetypeNotFirst, Rule::MimetypeNotStored, Rule::MimetypeWrong] {
        assert_eq!(r.check(), Check::K1);
    }
    done(&d);
}

// ---- C8 (K1): no byte of the file is outside an entry, the directory and the end record

#[test]
fn c8_no_stray_bytes_and_no_comment() {
    let d = dir("st-c8");
    let m = two_files();
    let e = clean(&m);
    let cases: Vec<(&str, Bend, Vec<Rule>)> = vec![
        ("bytes before the first entry", Bend { before: b"JUNK".to_vec(), ..Bend::default() }, vec![Rule::FirstEntryOffset, Rule::StrayBytes]),
        ("bytes between entries", Bend { gap_after: Some((1, b"HIDDEN".to_vec())), ..Bend::default() }, vec![Rule::StrayBytes]),
        ("bytes before the directory", Bend { gap_after: Some((3, b"HIDDEN".to_vec())), ..Bend::default() }, vec![Rule::StrayBytes]),
        ("an archive comment", Bend { comment: b"a note".to_vec(), ..Bend::default() }, vec![Rule::ArchiveComment]),
        ("bytes after the end record", Bend { after: b"TAIL".to_vec(), ..Bend::default() }, vec![Rule::EndRecord]),
        ("an extra field on an entry", Bend { local_extra: Some((2, vec![0x99, 0x99, 2, 0, 7, 7])), ..Bend::default() }, vec![Rule::EntryForm]),
        ("an encrypted entry", Bend { flags: Some((2, 1)), ..Bend::default() }, vec![Rule::EntryForm]),
        ("a data descriptor flag", Bend { flags: Some((2, 8)), ..Bend::default() }, vec![Rule::EntryForm]),
        ("an unknown method", Bend { method: Some((2, 99)), ..Bend::default() }, vec![Rule::EntryForm]),
    ];
    for (what, bend, rules) in cases {
        let got = refused(&d, &zip_bytes(&e, &bend));
        assert!(rules.contains(&got), "{what}: got {got:?}");
        assert_eq!(got.check(), Check::K1, "{what}");
    }
    done(&d);
}

#[test]
fn c8_a_directory_that_disagrees_with_its_entry_is_refused() {
    // Two readers must not be able to see two archives: every directory record repeats its
    // entry's own header. Here one byte of a header field is changed in one place only.
    let d = dir("st-c8b");
    let m = two_files();
    let good = zip_bytes(&clean(&m), &Bend::default());
    let name_at = |hay: &[u8], from: usize| (from..hay.len()).find(|&i| hay[i..].starts_with(b"tally/a")).unwrap();
    // The name is first met inside the manifest's own text, then in the entry, then in the directory.
    let in_manifest = name_at(&good, 0);
    let local_name = name_at(&good, in_manifest + 1);
    let central_name = name_at(&good, local_name + 1);
    assert_eq!(&good[local_name - 30..local_name - 26], b"PK\x03\x04");
    assert_eq!(&good[central_name - 46..central_name - 42], b"PK\x01\x02");
    // (offset from the name back into the fixed header, what it is)
    for (back, what) in [(20usize, "time in the entry"), (16, "checksum in the entry"), (8, "unpacked size in the entry")] {
        let mut b = good.clone();
        b[local_name - back] ^= 0x01;
        let got = refused(&d, &b);
        assert!(matches!(got, Rule::EntryForm | Rule::ClaimedSize | Rule::StrayBytes), "{what}: {got:?}");
    }
    let mut b = good.clone();
    b[central_name] = b'T';
    assert_eq!(refused(&d, &b), Rule::EntryForm, "a directory record naming another entry");
    done(&d);
}

// ---- C2 (K3): every entry is listed, every listed file is an entry, no name twice

#[test]
fn c2_entries_and_manifest_must_agree() {
    let d = dir("st-c2");
    let m = two_files();
    let mut extra = clean(&m);
    extra.push(("tally/hidden", b"SECRET"));
    assert_eq!(refused(&d, &zip_bytes(&extra, &Bend::default())), Rule::UnlistedEntry);
    let mut folder = clean(&m);
    folder.push(("tally/dir/", b""));
    assert_eq!(refused(&d, &zip_bytes(&folder, &Bend::default())), Rule::UnlistedEntry);
    let missing = &clean(&m)[..3];
    assert_eq!(refused(&d, &zip_bytes(missing, &Bend::default())), Rule::ListedMissing);
    let mut twice = clean(&m);
    twice.push(("tally/a", b"OTHER"));
    assert_eq!(refused(&d, &zip_bytes(&twice, &Bend::default())), Rule::NameTwice);
    let mut two_manifests = clean(&m);
    two_manifests.push(("manifest.json", b"{}"));
    assert_eq!(refused(&d, &zip_bytes(&two_manifests, &Bend::default())), Rule::NameTwice);
    for r in [Rule::UnlistedEntry, Rule::ListedMissing, Rule::NameTwice] {
        assert_eq!(r.check(), Check::K3);
    }
    done(&d);
}

// ---- C9 and K4: a one-program file

#[test]
fn c9_only_the_named_module_no_links_no_external() {
    let d = dir("st-c9");
    let build = |m: &str| zip_bytes(&[("mimetype", MIME), ("manifest.json", m.as_bytes()), ("tally/a", b"AAAA")], &Bend::default());
    let file = r#"{"id":"a","path":"tally/a","media_type":"application/octet-stream"}"#;
    let other = format!(r#"{{"format_version":1,"project_name":"x","modules":[{{"module":"folio","files":[{file}]}}]}}"#);
    assert_eq!(refused(&d, &build(&other)), Rule::OtherModule);
    let second = format!(
        r#"{{"format_version":1,"project_name":"x","modules":[{{"module":"tally","files":[{file}]}},{{"module":"plate","files":[]}}]}}"#
    );
    assert_eq!(refused(&d, &build(&second)), Rule::OtherModule);
    let links = format!(
        r#"{{"format_version":1,"project_name":"x","modules":[{{"module":"tally","files":[{file}]}}],"links":[{{"from":"a","to":"a","relation":"r"}}]}}"#
    );
    assert_eq!(refused(&d, &build(&links)), Rule::LinksNotEmpty);
    // An external dataset holds a path on the reader's own computer; it is never followed.
    let external = format!(
        r#"{{"format_version":1,"project_name":"x","modules":[{{"module":"tally","files":[{file}]}}],"external":[{{"id":"e","path":"/etc/passwd","sha256":"00","size_bytes":1}}]}}"#
    );
    assert_eq!(refused(&d, &build(&external)), Rule::ExternalNotEmpty);
    done(&d);
}

#[test]
fn k4_a_manifest_that_is_not_valid_is_refused() {
    let d = dir("st-k4");
    let build = |m: &[u8], path: &str| zip_bytes(&[("mimetype", MIME), ("manifest.json", m), (path, b"AAAA")], &Bend::default());
    let with = |id: &str, path: &str, media: &str| manifest("tally", "x", &[(id, path, media)]);
    assert_eq!(refused(&d, &build(b"not json", "tally/a")), Rule::ManifestJson);
    assert_eq!(refused(&d, &build(b"[1,2]", "tally/a")), Rule::ManifestJson);
    assert_eq!(refused(&d, &build(br#"{"project_name":"x"}"#, "tally/a")), Rule::ManifestJson);
    // A repeated field would let two readers see two manifests.
    let twice = br#"{"format_version":1,"project_name":"x","modules":[],"modules":[{"module":"tally","files":[{"id":"a","path":"tally/a","media_type":"m"}]}]}"#;
    assert_eq!(refused(&d, &build(twice, "tally/a")), Rule::ManifestJson);
    let deep = format!(r#"{{"format_version":1,"project_name":"x","modules":[],"later":{}{}}}"#, "[".repeat(70), "]".repeat(70));
    assert_eq!(refused(&d, &zip_bytes(&[("mimetype", MIME), ("manifest.json", deep.as_bytes())], &Bend::default())), Rule::ManifestJson);
    assert_eq!(refused(&d, &build(&with("a", "../a", OCTET), "../a")), Rule::BadPath);
    assert_eq!(refused(&d, &build(&with("a", "c:/a", OCTET), "c:/a")), Rule::BadPath);
    let seal = with("tally-seal:R-1", "tally/elsewhere.json", oscail_format::TALLY_SEAL_MEDIA_TYPE);
    assert_eq!(refused(&d, &build(&seal, "tally/elsewhere.json")), Rule::SealEntry);
    let trail = with("x", "tally/trails/not-a-key.jsonl", OCTET);
    assert_eq!(refused(&d, &build(&trail, "tally/trails/not-a-key.jsonl")), Rule::KeyNamedEntry);
    let ids = manifest("tally", "x", &[("a", "tally/a", OCTET), ("a", "tally/b", OCTET)]);
    assert_eq!(refused(&d, &zip_bytes(&clean(&ids), &Bend::default())), Rule::IdTwice);
    for r in [Rule::ManifestJson, Rule::BadPath, Rule::SealEntry, Rule::KeyNamedEntry, Rule::IdTwice, Rule::PathTwice, Rule::OtherModule] {
        assert_eq!(r.check(), Check::K4);
    }
    done(&d);
}

// ---- C4: a newer container is not damage

#[test]
fn c4_a_newer_container_is_newer_whatever_shape_its_manifest_has() {
    let d = dir("st-c4");
    let out = d.join("p.tally");
    for m in [
        &br#"{"format_version":2,"project_name":"x"}"#[..],
        br#"{"format_version":7,"modules":"a new shape","project":{"name":"x"}}"#,
    ] {
        fs::write(&out, zip_bytes(&[("mimetype", MIME), ("manifest.json", m)], &Bend::default())).unwrap();
        assert!(matches!(Project::read_strict(&out, "tally"), Err(Error::UnsupportedVersion(v)) if v >= 2));
    }
    done(&d);
}

// ---- C5: read a named few without unpacking the rest

#[test]
fn c5_reading_some_files_does_not_unpack_the_others() {
    let d = dir("st-c5");
    let out = d.join("p.tally");
    let m = two_files();
    let mut bytes = zip_bytes(&clean(&m), &Bend::default());
    // Damage the data of `b` (its checksum no longer fits).
    let at = bytes.windows(4).position(|w| w == b"BBBB").unwrap();
    bytes[at] = b'X';
    fs::write(&out, &bytes).unwrap();
    assert!(matches!(Project::read_strict(&out, "tally"), Err(Error::Refused(r)) if r.rule == Rule::EntryData));
    let (manifest, some) = Project::read_strict_some(&out, "tally", &["a", "not-listed"], &Limits::DEFAULT).unwrap();
    assert_eq!(manifest.modules[0].files.len(), 2);
    assert_eq!(some.keys().collect::<Vec<_>>(), ["a"]);
    assert_eq!(some["a"], b"AAAA");
    // The checks that need no unpacking still run.
    let mut extra = clean(&m);
    extra.push(("tally/hidden", b"SECRET"));
    fs::write(&out, zip_bytes(&extra, &Bend::default())).unwrap();
    assert!(matches!(
        Project::read_strict_some(&out, "tally", &["a"], &Limits::DEFAULT),
        Err(Error::Refused(r)) if r.rule == Rule::UnlistedEntry
    ));
    done(&d);
}

// ---- C6: fixed codes

#[test]
fn c6_every_rule_has_its_own_fixed_code_and_a_check() {
    let codes: HashSet<&str> = Rule::ALL.iter().map(|r| r.code()).collect();
    assert_eq!(codes.len(), Rule::ALL.len(), "two rules share a code");
    for r in Rule::ALL {
        assert!(r.code().bytes().all(|c| c.is_ascii_lowercase() || c == b'-'), "{}", r.code());
        assert!(matches!(r.check(), Check::K1 | Check::K2 | Check::K3 | Check::K4));
    }
}

// ---- K2: the limits, with their codes

#[test]
fn k2_limits_are_refused_with_their_codes() {
    let d = dir("st-k2");
    let out = d.join("p.tally");
    let m = two_files();
    fs::write(&out, zip_bytes(&clean(&m), &Bend::default())).unwrap();
    let limits = |entries, entry, total| Limits { max_entries: entries, max_entry_bytes: entry, max_total_bytes: total, max_ratio: 500, ratio_grace_bytes: 1 << 20 };
    let rule = |l: Limits| match Project::read_strict_with_limits(&out, "tally", &l) {
        Err(Error::Refused(r)) => r.rule,
        other => panic!("{other:?}"),
    };
    assert_eq!(rule(limits(3, 1 << 20, 1 << 20)), Rule::EntryCount);
    assert_eq!(rule(limits(100, 3, 1 << 20)), Rule::EntrySize);
    assert_eq!(rule(limits(100, 1 << 20, m.len() as u64 + 6)), Rule::TotalSize);
    assert!(Project::read_strict_with_limits(&out, "tally", &limits(100, 1 << 20, 1 << 20)).is_ok());
    for r in [Rule::EntryCount, Rule::EntrySize, Rule::TotalSize, Rule::Ratio, Rule::FileSize, Rule::ClaimedSize] {
        assert_eq!(r.check(), Check::K2);
    }
    // Saving refuses what reading would refuse, with the same code.
    let mut p = Project::new("x");
    p.add_file("tally", "a", "tally/a", OCTET, vec![1; 10]).unwrap();
    let small = limits(100, 3, 1 << 20);
    assert!(matches!(p.write_pending_strict(d.join("s.tally"), "tally", &small), Err(Error::Refused(r)) if r.rule == Rule::EntrySize));
    assert!(!d.join("s.tally").exists() && !d.join("s.tally.tmp").exists());
    done(&d);
}

#[test]
fn k2_a_bomb_is_refused_by_the_strict_read_too() {
    let d = dir("st-bomb");
    let out = d.join("p.tally");
    let mut p = Project::new("x");
    p.add_file("tally", "z", "tally/z", OCTET, vec![0u8; 4 << 20]).unwrap();
    // Written under a limit that lets it be packed 1000:1, read under the usual 500:1.
    let loose = Limits { max_ratio: 5000, ..Limits::DEFAULT };
    p.write_with_limits(&out, &loose).unwrap();
    assert!(fs::metadata(&out).unwrap().len() < 100_000, "the test archive is not packed");
    assert!(matches!(Project::read_strict(&out, "tally"), Err(Error::Refused(r)) if r.rule == Rule::Ratio));
    done(&d);
}

// ---- C9 on saving, C10: the pending save

#[test]
fn saving_strictly_refuses_what_the_strict_read_would_refuse() {
    let d = dir("st-save");
    let out = d.join("p.tally");
    let mut p = Project::new("x");
    p.add_file("folio", "a", "folio/a", OCTET, vec![1]).unwrap();
    assert!(matches!(p.write_pending_strict(&out, "tally", &Limits::DEFAULT), Err(Error::Refused(r)) if r.rule == Rule::OtherModule));
    let mut p = Project::new("x");
    p.add_file("tally", "a", "tally/a", OCTET, vec![1]).unwrap();
    p.add_link("a", "a", "self").unwrap();
    assert!(matches!(p.write_pending_strict(&out, "tally", &Limits::DEFAULT), Err(Error::Refused(r)) if r.rule == Rule::LinksNotEmpty));
    let mut p = Project::new("x");
    p.add_file("tally", "a", &format!("tally/{}", "n".repeat(1100)), OCTET, vec![1]).unwrap();
    assert!(matches!(p.write_pending_strict(&out, "tally", &Limits::DEFAULT), Err(Error::Refused(r)) if r.rule == Rule::EntryForm));
    assert_eq!(fs::read_dir(&d).unwrap().count(), 0, "a refused save leaves nothing behind");
    done(&d);
}

#[test]
fn c10_a_pending_save_can_be_read_back_before_it_replaces_the_old_file() {
    let d = dir("st-c10");
    let out = d.join("p.tally");
    let mut old = Project::new("x");
    old.add_file("tally", "a", "tally/a", OCTET, b"old".to_vec()).unwrap();
    old.write(&out).unwrap();
    let before = fs::read(&out).unwrap();

    let mut new = old.clone();
    new.update_file("a", b"new".to_vec()).unwrap();
    // Dropped without a commit: the old file is untouched and the temporary file is gone.
    {
        let pending = new.write_pending(&out).unwrap();
        assert_ne!(pending.temp_path(), out.as_path());
        assert_eq!(Project::read_strict(pending.temp_path(), "tally").unwrap(), new, "the new file can be read back");
        assert_eq!(fs::read(&out).unwrap(), before, "the old file is still in place");
    }
    assert_eq!(fs::read(&out).unwrap(), before);
    assert_eq!(fs::read_dir(&d).unwrap().count(), 1);
    // Committed: the new file is in place and nothing else is left.
    let pending = new.write_pending_strict(&out, "tally", &Limits::DEFAULT).unwrap();
    pending.commit().unwrap();
    assert_eq!(Project::read_strict(&out, "tally").unwrap(), new);
    assert_eq!(fs::read_dir(&d).unwrap().count(), 1);
    done(&d);
}

// ---- C3 in the strict mode, and remove_file

#[test]
fn c3_unknown_manifest_fields_survive_a_strict_round_trip() {
    let d = dir("st-c3");
    let (out, again) = (d.join("p.tally"), d.join("again.tally"));
    let m = br#"{"format_version":1,"project_name":"x","added_later":{"k":[1,"two",null]},"modules":[{"module":"tally","note":"m","files":[{"id":"a","path":"tally/a","media_type":"application/octet-stream","file_note":7}]}],"links":[],"external":[]}"#;
    fs::write(&out, zip_bytes(&[("mimetype", MIME), ("manifest.json", m), ("tally/a", b"1")], &Bend::default())).unwrap();
    let p = Project::read_strict(&out, "tally").unwrap();
    assert_eq!(p.manifest.extra["added_later"], serde_json::json!({"k":[1,"two",null]}));
    p.write_pending_strict(&again, "tally", &Limits::DEFAULT).unwrap().commit().unwrap();
    let back = Project::read_strict(&again, "tally").unwrap();
    assert_eq!(back, p);
    assert_eq!(back.manifest.modules[0].extra["note"], "m");
    assert_eq!(back.manifest.modules[0].files[0].extra["file_note"], 7);
    done(&d);
}

#[test]
fn remove_file_takes_the_entry_and_the_bytes() {
    let mut p = Project::new("x");
    p.add_file("tally", "a", "tally/a", OCTET, b"1".to_vec()).unwrap();
    p.add_file("tally", "b", "tally/b", OCTET, b"2".to_vec()).unwrap();
    assert_eq!(p.remove_file("a"), Some(b"1".to_vec()));
    assert_eq!(p.remove_file("a"), None);
    assert_eq!(p.files().map(|f| f.id.as_str()).collect::<Vec<_>>(), ["b"]);
    assert_eq!(p.file("a"), None);
    // The path and the id are free again.
    p.add_file("tally", "a", "tally/a", OCTET, b"3".to_vec()).unwrap();
}

// ---- hostile input: never a panic, never a silent change

#[test]
fn every_cut_of_a_file_is_refused() {
    let d = dir("st-cut");
    let out = d.join("p.tally");
    let m = two_files();
    let good = zip_bytes(&clean(&m), &Bend::default());
    for len in 0..good.len() {
        fs::write(&out, &good[..len]).unwrap();
        assert!(Project::read_strict(&out, "tally").is_err(), "a file cut to {len} bytes was read");
    }
    done(&d);
}

#[test]
fn a_changed_byte_is_refused_or_changes_nothing_that_is_read() {
    // Every single byte of a small archive, changed in turn. The read must never panic, and
    // if it succeeds the project must be exactly the original. (The bytes that can change
    // without any effect are the two "made by" bytes and the six attribute bytes of each
    // directory record, and time fields changed alike in both places; nothing reads them.)
    let d = dir("st-flip");
    let out = d.join("p.tally");
    let m = two_files();
    let good = zip_bytes(&clean(&m), &Bend::default());
    fs::write(&out, &good).unwrap();
    let original = Project::read_strict(&out, "tally").unwrap();
    let mut unread = 0;
    for i in 0..good.len() {
        let mut b = good.clone();
        b[i] ^= 0x41;
        fs::write(&out, &b).unwrap();
        match Project::read_strict(&out, "tally") {
            Ok(p) => {
                assert_eq!(p, original, "byte {i} changed what was read without a refusal");
                unread += 1;
            }
            Err(Error::Refused(_)) | Err(Error::UnsupportedVersion(_)) => {}
            Err(e) => panic!("byte {i}: {e:?}"),
        }
    }
    // 4 entries, 8 bytes each that nothing reads.
    assert!(unread <= 4 * 8, "{unread} bytes can change without a refusal");
    done(&d);
}

// ---- C8 (K1): a packed entry uses exactly its packed bytes (fix round 1, finding 4)

/// The archive with `junk` put after the packed bytes of the entry `name`, and every size
/// and offset set to fit, so that only the unused bytes inside the entry are wrong.
fn junk_inside(bytes: &[u8], name: &str, junk: &[u8]) -> Vec<u8> {
    let u16_at = |d: &[u8], i: usize| u16::from_le_bytes([d[i], d[i + 1]]) as usize;
    let u32_at = |d: &[u8], i: usize| u32::from_le_bytes([d[i], d[i + 1], d[i + 2], d[i + 3]]) as usize;
    let end = bytes.len() - 22;
    let (count, cd_at) = (u16_at(bytes, end + 10), u32_at(bytes, end + 16));
    let (mut out, mut offsets, mut pos, mut hit) = (Vec::new(), Vec::new(), 0, None);
    for i in 0..count {
        let (method, packed, name_len) = (u16_at(bytes, pos + 8), u32_at(bytes, pos + 18), u16_at(bytes, pos + 26));
        let next = pos + 30 + name_len + packed;
        offsets.push(out.len() as u32);
        let at = out.len();
        out.extend_from_slice(&bytes[pos..next]);
        if &bytes[pos + 30..pos + 30 + name_len] == name.as_bytes() {
            assert_eq!(method, 8, "\"{name}\" is not packed");
            out[at + 18..at + 22].copy_from_slice(&((packed + junk.len()) as u32).to_le_bytes());
            out.extend_from_slice(junk);
            hit = Some((i, packed + junk.len()));
        }
        pos = next;
    }
    assert_eq!(pos, cd_at);
    let (hit, new_packed) = hit.unwrap_or_else(|| panic!("no entry \"{name}\""));
    let new_cd_at = out.len() as u32;
    for (i, offset) in offsets.iter().enumerate() {
        let name_len = u16_at(bytes, pos + 28);
        let at = out.len();
        out.extend_from_slice(&bytes[pos..pos + 46 + name_len]);
        out[at + 42..at + 46].copy_from_slice(&offset.to_le_bytes());
        if i == hit {
            out[at + 20..at + 24].copy_from_slice(&(new_packed as u32).to_le_bytes());
        }
        pos += 46 + name_len;
    }
    assert_eq!(pos, end);
    let at = out.len();
    out.extend_from_slice(&bytes[end..]);
    out[at + 16..at + 20].copy_from_slice(&new_cd_at.to_le_bytes());
    out
}

#[test]
fn c8_bytes_after_the_final_packed_block_of_an_entry_are_refused() {
    let d = dir("st-junk");
    let out = d.join("p.tally");
    let mut p = Project::new("x");
    p.add_file("tally", "big", "tally/big.csv", "text/csv", b"1,2,3\n".repeat(4_000)).unwrap();
    p.add_file("tally", "small", "tally/small.json", OCTET, b"{\"a\":1}".to_vec()).unwrap();
    p.write_pending_strict(&out, "tally", &Limits::DEFAULT).unwrap().commit().unwrap();
    let good = fs::read(&out).unwrap();
    // The helper itself changes nothing when it adds nothing.
    assert_eq!(junk_inside(&good, "tally/big.csv", b""), good);
    assert_eq!(Project::read_strict(&out, "tally").unwrap(), p);
    for name in ["manifest.json", "tally/big.csv", "tally/small.json"] {
        for junk in [&b"X"[..], &[0u8; 1], &[0xA5u8; 420], &b"PK\x03\x04 a hidden message"[..]] {
            let bad = junk_inside(&good, name, junk);
            assert_eq!(refused(&d, &bad), Rule::StrayBytes, "{} bytes after the packed data of \"{name}\" were accepted", junk.len());
        }
    }
    // The plain read is as it was: it does not judge the layout.
    fs::write(&out, junk_inside(&good, "tally/big.csv", b"X")).unwrap();
    assert!(Project::read(&out).is_ok());
    done(&d);
}

// ---- C3: an unknown value is kept as its own text, never rewritten (fix round 1, finding 3)

#[test]
fn c3_unknown_manifest_values_are_kept_as_their_own_text() {
    let d = dir("st-c3-raw");
    let (out, again) = (d.join("p.tally"), d.join("again.tally"));
    // A whole number too large for any machine number, a fraction with a last zero, an
    // exponent form, text written with an escape: each must come back as it was written.
    let unknown = [r#"12345678901234567890123"#, r#"1.10"#, r#"{"k":[1.0,1E+2,-0,"A\/"],  "deep":{"n":0.1e-7}}"#];
    let m = format!(
        r#"{{"format_version":1,"project_name":"x","big":{0},"frac":{1},"nest":{2},"modules":[{{"module":"tally","big":{0},"frac":{1},"nest":{2},"files":[{{"id":"a","path":"tally/a","media_type":"application/octet-stream","big":{0},"frac":{1},"nest":{2}}}]}}],"links":[],"external":[]}}"#,
        unknown[0], unknown[1], unknown[2]
    );
    fs::write(&out, zip_bytes(&[("mimetype", MIME), ("manifest.json", m.as_bytes()), ("tally/a", b"1")], &Bend::default())).unwrap();
    let written = |from: &Path, to: &Path, strict: bool| -> String {
        if strict {
            Project::read_strict(from, "tally").unwrap().write_pending_strict(to, "tally", &Limits::DEFAULT).unwrap().commit().unwrap();
        } else {
            Project::read(from).unwrap().write(to).unwrap();
        }
        let mut z = zip::ZipArchive::new(fs::File::open(to).unwrap()).unwrap();
        let mut s = String::new();
        std::io::Read::read_to_string(&mut z.by_name("manifest.json").unwrap(), &mut s).unwrap();
        s
    };
    for strict in [true, false] {
        let once = written(&out, &again, strict);
        for u in unknown {
            assert_eq!(once.matches(u).count(), 3, "strict {strict}: {u} was rewritten in\n{once}");
        }
        // And a second round changes nothing at all.
        let twice = written(&again, &d.join("third.tally"), strict);
        assert_eq!(once, twice);
    }
    // The same field twice in one manifest object is refused by the plain read too.
    let twice = br#"{"format_version":1,"project_name":"x","later":1,"later":2,"modules":[],"links":[],"external":[]}"#;
    fs::write(&out, zip_bytes(&[("mimetype", MIME), ("manifest.json", twice)], &Bend::default())).unwrap();
    assert!(Project::read(&out).is_err());
    assert!(Project::read_strict(&out, "tally").is_err());
    done(&d);
}

#[test]
fn a_file_shorter_than_an_end_record_is_refused_without_a_panic() {
    // Fuzz R1 (29 Nov 2026): four bytes "PK\x05\x06" made the end-record search subtract past zero.
    let d = dir("short-end-record");
    let out = d.join("case.tally");
    for bytes in [&b"PK\x05\x06"[..], b"PK\x05\x06\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0"] {
        fs::write(&out, bytes).unwrap();
        assert!(Project::read(&out).is_err());
        assert!(Project::read_strict(&out, "tally").is_err());
    }
    done(&d);
}
