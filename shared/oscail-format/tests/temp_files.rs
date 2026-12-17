//! The temporary files of a save (SPEC 1.1, C10): a fresh name each time, made only if
//! nothing is there, so a file or link planted beside the project is never written through
//! (security review of project-d-3-b, 29 Nov 2026).

mod common;

#[cfg(unix)]
use common::fixture::*;
use common::{dir, done};
#[cfg(unix)]
use oscail_format::tally;
#[cfg(unix)]
use oscail_format::Check;
use oscail_format::Project;
use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

fn names(d: &Path) -> BTreeSet<String> {
    fs::read_dir(d).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect()
}

#[test]
fn each_save_has_its_own_temporary_name_and_leaves_none_behind() {
    let d = dir("temp-names");
    let mut p = Project::new("x");
    p.add_file("tally", "a", "tally/a", "application/octet-stream", vec![1; 10]).unwrap();
    let f = d.join("x.tally");
    let one = p.write_pending(&f).unwrap();
    let two = p.write_pending(&f).unwrap();
    assert_ne!(one.temp_path(), two.temp_path(), "two saves at once never share a temporary file");
    assert_ne!(one.temp_path(), d.join("x.tally.tmp"), "the name cannot be guessed");
    assert_eq!(one.temp_path().parent(), Some(d.as_path()), "beside the target, so the rename stays on one drive");
    drop(two);
    one.commit().unwrap();
    assert_eq!(names(&d), BTreeSet::from(["x.tally".to_string()]));
    done(&d);
}

#[cfg(unix)]
#[test]
fn a_planted_link_at_the_old_temporary_names_is_not_written_through() {
    let d = dir("temp-planted");
    let victim = d.join("victim.txt");
    fs::write(&victim, b"keep me").unwrap();
    let f = d.join("x.tally");
    std::os::unix::fs::symlink(&victim, d.join("x.tally.tmp")).unwrap();
    std::os::unix::fs::symlink(&victim, d.join("x.tally.lastgood.tmp")).unwrap();
    let mut work = sound().work();
    // the seal and trail verifiers are named as run, so the last good save is replaced too
    let ran = [Check::K9, Check::K10, Check::K11];
    assert!(tally::begin_save(&work, &f).unwrap().finish(&mut work, &ran, &[]).unwrap().last_good_replaced);
    // a second save replaces the last good save again, through a fresh name
    assert!(tally::begin_save(&work, &f).unwrap().finish(&mut work, &ran, &[]).unwrap().last_good_replaced);
    assert_eq!(fs::read(&victim).unwrap(), b"keep me");
    assert_eq!(fs::read(tally::last_good_path(&f)).unwrap(), fs::read(&f).unwrap());
    let left: BTreeSet<String> = ["victim.txt", "x.tally", "x.tally.lastgood", "x.tally.tmp", "x.tally.lastgood.tmp"].map(String::from).into();
    assert_eq!(names(&d), left, "no temporary file of its own left behind; the planted links untouched");
    done(&d);
}

/// A replace keeps the file's own permissions, and the last good save gets the project file's (project-file-2).
#[cfg(unix)]
#[test]
fn a_save_keeps_the_mode_of_the_file_it_replaces() {
    use std::os::unix::fs::PermissionsExt;
    let d = dir("temp-mode");
    let f = d.join("x.tally");
    let mut work = sound().work();
    let ran = [Check::K9, Check::K10, Check::K11];
    tally::begin_save(&work, &f).unwrap().finish(&mut work, &ran, &[]).unwrap();
    fs::set_permissions(&f, fs::Permissions::from_mode(0o600)).unwrap();
    fs::set_permissions(tally::last_good_path(&f), fs::Permissions::from_mode(0o644)).unwrap();
    assert!(tally::begin_save(&work, &f).unwrap().finish(&mut work, &ran, &[]).unwrap().last_good_replaced);
    let mode = |p: &Path| fs::metadata(p).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode(&f), 0o600, "the project file keeps its mode");
    assert_eq!(mode(&tally::last_good_path(&f)), 0o600, "its last good copy is no more open than it");
    done(&d);
}
