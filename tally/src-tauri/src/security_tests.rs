//! Desktop security checks (2026-11-19, security tester). The three faults it found are fixed (same day).
//! Copyright (c) 2026 Daniel Brady. MIT License.

use super::*;

/// A link to a file: on Unix always; on Windows only with Developer Mode or as an administrator.
fn symlink(target: &Path, link: &Path) -> io::Result<()> {
    #[cfg(unix)]
    return std::os::unix::fs::symlink(target, link);
    #[cfg(windows)]
    return std::os::windows::fs::symlink_file(target, link);
}

fn tmp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("tally-sec-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    d
}

#[test]
fn missing_known_files_gives_an_empty_list() {
    let d = tmp("seed");
    let mut k = Known::default();
    k.load(d.join("known-files.json"));
    assert!(k.list.is_empty(), "nothing is known before the user chooses a table");
    fs::remove_dir_all(&d).unwrap();
}

/// `ready` takes nothing from the page (lib.rs), so with known-files.json missing the only way a table becomes
/// readable is a user choice through `allow`.
#[test]
fn page_cannot_widen_its_own_file_scope() {
    let d = tmp("widen");
    let secret = d.join("not-chosen.csv");
    fs::write(&secret, "private").unwrap();
    let st = Tally::default();
    st.known.lock().unwrap().load(d.join("known-files.json"));
    let readable = st.readable(&secret);
    let writable = st.allowed(&secret);
    fs::remove_dir_all(&d).unwrap();
    assert!(!readable && !writable, "a file the user never chose became readable or writable");
}

/// A path with ".." or (Windows) a \\server\share UNC path the user never chose cannot be read, so the page
/// cannot make Tally touch a network share (which can leak the user's NTLM hash).
#[test]
fn seed_rejects_traversal_and_network_paths() {
    let st = Tally::default();
    let chosen = if cfg!(windows) { Path::new(r"C:\Users\me\x.csv") } else { Path::new("/home/me/x.csv") };
    st.scope.lock().unwrap().insert(norm(chosen));
    let up = if cfg!(windows) { r"C:\Users\me\..\me\x.csv" } else { "/home/me/../me/x.csv" };
    assert!(!st.readable(Path::new(up)), "path with .. accepted");
    for unc in [r"\\attacker.example\share\x.csv", r"\\?\UNC\attacker.example\share\x.csv", "//attacker.example/share/x.csv"] {
        assert!(!st.readable(Path::new(unc)), "{unc} accepted");
    }
}

#[test]
fn write_needs_an_exact_user_chosen_path() {
    let d = crate::strip_unc(fs::canonicalize(tmp("exact")).unwrap());
    let chosen = d.join("larvae.csv");
    fs::write(&chosen, "a\n").unwrap();
    fs::write(d.join("other.csv"), "b\n").unwrap();
    let st = Tally::default();
    st.allow(&chosen);
    assert!(st.allowed(&chosen));
    let not_chosen = [d.join("x").join("..").join("larvae.csv"), d.join("larvae.csv.exe"), d.join("other.csv")];
    let system = if cfg!(windows) { PathBuf::from(r"C:\Windows\win.ini") } else { PathBuf::from("/etc/passwd") };
    for p in not_chosen.iter().chain([&system]) {
        assert!(!st.allowed(p), "{} writable without being chosen", p.display());
        assert!(!st.readable(p), "{} readable without being chosen", p.display());
    }
    fs::remove_dir_all(&d).unwrap();
}

#[test]
fn write_path_header_rejects_bad_encoding() {
    assert_eq!(pct_decode("%"), None);
    assert_eq!(pct_decode("%2"), None);
    assert_eq!(pct_decode("%FF%FE"), None, "invalid UTF-8 refused");
    assert_eq!(pct_decode("a%00b").as_deref(), Some("a\0b"), "NUL decodes but cannot match a chosen path");
}

#[test]
fn only_http_https_mailto_leave_the_app() {
    // on_navigation and on_new_window in lib.rs pass a URL to the system only for these schemes.
    let leaves = |s: &str| matches!(s, "http" | "https" | "mailto");
    for bad in ["file", "javascript", "ms-msdt", "search-ms", "smb", "ftp", "vbscript", "tel", "ms-settings"] {
        assert!(!leaves(bad), "{bad}");
    }
    assert!(!is_app_url(&tauri::Url::parse("https://example.com/").unwrap()));
    assert!(!is_app_url(&tauri::Url::parse("file:///etc/passwd").unwrap()));
}

#[test]
fn main_window_stays_on_tally_own_pages() {
    for u in ["http://127.0.0.1:8080/", "http://localhost:3000/x", "https://localhost/", "data:text/html,<p>x</p>", "http://tauri.localhost:8080/", "blob:tauri://localhost/1", "about:srcdoc"] {
        assert!(!is_app_url(&tauri::Url::parse(u).unwrap()), "{u} accepted as Tally's own page");
    }
    for u in ["tauri://localhost/index.html", "http://tauri.localhost/", "https://tauri.localhost/index.html", "about:blank"] {
        assert!(is_app_url(&tauri::Url::parse(u).unwrap()), "{u} refused");
    }
}

#[test]
fn read_limit_and_types() {
    assert_eq!(MAX_READ, 100 * 1024 * 1024);
    for p in ["a.csv.lnk", "a.CsV ", "a", "a.svg", "a.png", "a.json", "a.txt"] {
        assert!(!is_readable(Path::new(p)), "{p}");
    }
}

#[test]
fn known_list_is_capped_and_survives_bad_json() {
    let d = tmp("known");
    let f = d.join("known-files.json");
    fs::write(&f, "{not json").unwrap();
    let mut k = Known::default();
    k.load(f.clone());
    assert!(k.list.is_empty(), "corrupt file gives an empty list");
    for i in 0..(KNOWN_MAX + 20) {
        k.add(&[&d.join(format!("t{i}.csv"))]);
    }
    assert_eq!(k.list.len(), KNOWN_MAX);
    fs::remove_dir_all(&d).unwrap();
}

/* ---------- file scope (engine review 29 Nov 2026, 1(b) caveats) ---------- */

/// Caveat 1: reading a table gives read only. A table known from an earlier session (the Recent list) can be read
/// again, but not saved over until the person chooses it in a Save dialog.
#[test]
fn reading_a_known_table_does_not_make_it_writable() {
    let d = crate::strip_unc(fs::canonicalize(tmp("readonly")).unwrap());
    let t = d.join("larvae.csv");
    fs::write(&t, "a\n1\n").unwrap();
    let st = Tally::default();
    st.known.lock().unwrap().load(d.join("known-files.json"));
    st.known.lock().unwrap().add(&[&t]);
    assert_eq!(read_chosen(&st, &t).unwrap(), b"a\n1\n");
    assert!(!st.allowed(&t), "a read made the table writable");
    assert!(write_chosen(&st, &t, b"changed").is_err());
    assert_eq!(fs::read(&t).unwrap(), b"a\n1\n");
    st.allow(&t);
    write_chosen(&st, &t, b"b\n2\n").unwrap();
    assert_eq!(fs::read(&t).unwrap(), b"b\n2\n");
    fs::remove_dir_all(&d).unwrap();
}

/// Caveat 2: paths are compared canonical, at the choice and at each use. A link chosen by the person that is
/// later pointed elsewhere can no longer be read or written.
/// Runs on Windows too (sec4a review, D), where making the link needs Developer Mode; without it nothing is checked.
#[test]
fn a_chosen_link_pointed_elsewhere_is_refused() {
    let d = crate::strip_unc(fs::canonicalize(tmp("repoint")).unwrap());
    let (real, other, link) = (d.join("real.csv"), d.join("other.csv"), d.join("link.csv"));
    fs::write(&real, "r\n").unwrap();
    fs::write(&other, "o\n").unwrap();
    if symlink(&real, &link).is_err() {
        return;
    }
    let st = Tally::default();
    st.allow(&link);
    assert!(st.allowed(&link) && st.readable(&link));
    assert_eq!(read_chosen(&st, &link).unwrap(), b"r\n");
    fs::remove_file(&link).unwrap();
    symlink(&other, &link).unwrap();
    assert!(!st.allowed(&link) && !st.readable(&link), "the link now leads to a file never chosen");
    assert!(read_chosen(&st, &link).is_err());
    assert!(write_chosen(&st, &link, b"x").is_err());
    assert_eq!(fs::read(&other).unwrap(), b"o\n");
    assert!(!st.allowed(&other), "the other file was never chosen");
    fs::remove_dir_all(&d).unwrap();
}

/// Caveat 3: a link named like a table whose target is not one never enters the scope, for reading or writing.
#[test]
fn a_link_to_another_kind_of_file_is_refused() {
    let d = crate::strip_unc(fs::canonicalize(tmp("linkext")).unwrap());
    let secret = d.join("id_key");
    fs::write(&secret, "private").unwrap();
    let csv = d.join("table.csv");
    if symlink(&secret, &csv).is_err() {
        return;
    }
    let st = Tally::default();
    st.allow(&csv);
    assert!(!st.allowed(&csv) && !st.readable(&csv));
    assert!(read_chosen(&st, &csv).is_err());
    assert!(write_chosen(&st, &csv, b"x").is_err());
    assert!(!st.allowed(&secret), "the link's target entered the scope");
    // a figure saved through a link to a file of another kind (Save dialog) is refused too
    let rc = d.join(".bashrc");
    fs::write(&rc, "keep").unwrap();
    let svg = d.join("figure.svg");
    symlink(&rc, &svg).unwrap();
    st.allow(&svg);
    assert!(write_chosen(&st, &svg, b"<svg/>").is_err());
    assert_eq!(fs::read(&rc).unwrap(), b"keep");
    fs::remove_dir_all(&d).unwrap();
}

/// A new file chosen in a Save dialog is writable; saving makes no file but the target, under no guessable name.
#[test]
fn saves_to_a_new_chosen_file() {
    let d = crate::strip_unc(fs::canonicalize(tmp("newsave")).unwrap());
    let f = d.join("new.csv");
    let st = Tally::default();
    st.allow(&f);
    write_chosen(&st, &f, b"a\n").unwrap();
    write_chosen(&st, &f, b"b\n").unwrap();
    assert_eq!(fs::read(&f).unwrap(), b"b\n");
    assert_eq!(fs::read_dir(&d).unwrap().count(), 1, "no temporary file left behind");
    fs::remove_dir_all(&d).unwrap();
}

// ---- job project-file-2 (open findings of the security reviews, 29 Nov 2026)

/// A table saved over keeps its own permissions (item 3).
#[cfg(unix)]
#[test]
fn a_saved_table_keeps_its_mode() {
    use std::os::unix::fs::PermissionsExt;
    let d = crate::strip_unc(fs::canonicalize(tmp("mode")).unwrap());
    let f = d.join("t.csv");
    fs::write(&f, b"a\n").unwrap();
    fs::set_permissions(&f, fs::Permissions::from_mode(0o600)).unwrap();
    let st = Tally::default();
    st.allow(&f);
    write_chosen(&st, &f, b"b\n").unwrap();
    assert_eq!(fs::metadata(&f).unwrap().permissions().mode() & 0o777, 0o600);
    fs::remove_dir_all(&d).unwrap();
}

/// A folder held open is the same folder until it is moved (item 4).
#[test]
fn a_held_folder_knows_when_it_was_swapped() {
    let d = crate::strip_unc(fs::canonicalize(tmp("held-dir")).unwrap());
    let inner = d.join("t");
    fs::create_dir(&inner).unwrap();
    let held = HeldDir::open(&inner).unwrap();
    assert!(held.still_at(&inner));
    assert!(!held.still_at(&d), "another folder");
    if fs::rename(&inner, d.join("t-old")).is_ok() {
        fs::create_dir(&inner).unwrap();
        assert!(!held.still_at(&inner));
    }
    drop(held);
    fs::remove_dir_all(&d).unwrap();
}

/// The copy used when a rename is blocked (Excel holds the file) never writes through a link (item 6).
#[cfg(unix)]
#[test]
fn the_copy_fallback_refuses_a_link() {
    let d = crate::strip_unc(fs::canonicalize(tmp("copy-link")).unwrap());
    let victim = d.join("victim.txt");
    fs::write(&victim, b"keep").unwrap();
    let tmpf = d.join("new.saving");
    fs::write(&tmpf, b"new").unwrap();
    let link = d.join("t.csv");
    std::os::unix::fs::symlink(&victim, &link).unwrap();
    assert!(copy_over(&tmpf, &link, || true).is_err());
    fs::remove_file(&link).unwrap();
    fs::hard_link(&victim, &link).unwrap();
    assert!(copy_over(&tmpf, &link, || true).is_err(), "nor through a second name of another file");
    assert_eq!(fs::read(&victim).unwrap(), b"keep");
    fs::remove_file(&link).unwrap();
    fs::write(&link, b"old").unwrap();
    assert!(copy_over(&tmpf, &link, || false).is_err(), "nor once the check fails");
    copy_over(&tmpf, &link, || true).unwrap();
    assert_eq!(fs::read(&link).unwrap(), b"new");
    fs::remove_dir_all(&d).unwrap();
}

/// A name from the Save dialog that leads to a file of another kind gives a plain refusal, not a silent one (item 7).
#[cfg(unix)]
#[test]
fn a_save_dialog_link_to_another_kind_is_refused_in_words() {
    let d = crate::strip_unc(fs::canonicalize(tmp("save-link")).unwrap());
    fs::write(d.join("secret.txt"), b"keep").unwrap();
    std::os::unix::fs::symlink(d.join("secret.txt"), d.join("t.csv")).unwrap();
    let st = Tally::default();
    let err = save_target(&st, d.join("t.csv")).unwrap_err();
    assert!(err.contains("Nothing was saved"), "{err}");
    assert!(!st.allowed(&d.join("t.csv")));
    assert_eq!(save_target(&st, d.join("new.csv")).unwrap(), d.join("new.csv").to_string_lossy());
    assert!(st.allowed(&d.join("new.csv")));
    fs::remove_dir_all(&d).unwrap();
}

/// Windows: a file's identity is its volume and 128-bit file id (FileIdInfo, which ReFS needs: its ids do not fit
/// the 64 bits of GetFileInformationByHandle), and its count of names (item 8; the link tests above are Unix only).
#[cfg(windows)]
#[test]
fn windows_file_ids_tell_files_apart_and_count_names() {
    let d = crate::strip_unc(fs::canonicalize(tmp("win-id")).unwrap());
    let (a, b, c) = (d.join("a.csv"), d.join("b.csv"), d.join("c.csv"));
    fs::write(&a, b"1").unwrap();
    fs::write(&c, b"2").unwrap();
    fs::hard_link(&a, &b).unwrap();
    let id = |p: &Path| file_id(&File::open(p).unwrap()).unwrap();
    assert_eq!((id(&a).disk, id(&a).index), (id(&b).disk, id(&b).index), "two names of one file");
    assert_ne!(id(&a).index, id(&c).index, "two files");
    assert_eq!(id(&a).links, 2);
    assert!(is_file_at(&File::open(&a).unwrap(), &a) && !is_file_at(&File::open(&a).unwrap(), &c));
    // NTFS names a handle by the name it was opened with, so the other hard-link name is not the file there (win-fix, T1)
    assert!(!is_file_at(&File::open(&a).unwrap(), &b));
    let st = Tally::default();
    st.allow(&b);
    assert!(write_chosen(&st, &b, b"x").is_ok(), "a save renames over the name, so it may");
    assert_eq!(fs::read(&a).unwrap(), b"1", "and the other name keeps its bytes");
    fs::remove_dir_all(&d).unwrap();
}

#[cfg(windows)]
#[test]
fn windows_a_held_folder_cannot_be_moved() {
    let d = crate::strip_unc(fs::canonicalize(tmp("win-held")).unwrap());
    let inner = d.join("t");
    fs::create_dir(&inner).unwrap();
    let held = HeldDir::open(&inner).unwrap();
    assert!(fs::rename(&inner, d.join("t-old")).is_err(), "held without delete sharing");
    fs::write(inner.join("x.csv"), b"1").unwrap();
    fs::rename(inner.join("x.csv"), inner.join("y.csv")).unwrap();
    assert!(held.still_at(&inner), "files inside may still be made and renamed");
    drop(held);
    fs::remove_dir_all(&d).unwrap();
}

// ---- item 10: test gaps

/// A table save whose check fails just before the rename changes nothing and leaves no temporary file.
#[test]
fn a_table_save_refused_before_the_rename_changes_nothing() {
    let d = crate::strip_unc(fs::canonicalize(tmp("refused-rename")).unwrap());
    let f = d.join("t.csv");
    fs::write(&f, b"old").unwrap();
    let err = atomic_write_checked(&f, b"new", || false).unwrap_err();
    assert!(err.to_string().contains("moved or replaced"), "{err}");
    assert_eq!(fs::read(&f).unwrap(), b"old");
    assert_eq!(fs::read_dir(&d).unwrap().count(), 1, "no temporary file left behind");
    fs::remove_dir_all(&d).unwrap();
}

/// The read is refused for a table over 100 MB, and an open file swapped at its name since is told apart.
#[test]
fn the_read_limit_and_the_read_recheck() {
    let d = crate::strip_unc(fs::canonicalize(tmp("read-limit")).unwrap());
    let big = d.join("big.csv");
    File::create(&big).unwrap().set_len(MAX_READ + 1).unwrap();
    let st = Tally::default();
    st.allow(&big);
    let err = read_chosen(&st, &big).unwrap_err();
    assert!(err.contains("100 MB"), "{err}");
    let at = d.join("at.csv");
    File::create(&at).unwrap().set_len(MAX_READ).unwrap();
    st.allow(&at);
    assert_eq!(read_chosen(&st, &at).unwrap().len() as u64, MAX_READ, "exactly 100 MB is read");
    // the re-check after opening: the open file is no longer the one at the name
    let f = d.join("t.csv");
    fs::write(&f, b"a\n").unwrap();
    let open = File::open(&f).unwrap();
    assert!(is_file_at(&open, &f));
    fs::write(d.join("other.csv"), b"b\n").unwrap();
    drop(open);
    let open = File::open(&f).unwrap();
    fs::rename(d.join("other.csv"), &f).unwrap();
    assert!(!is_file_at(&open, &f), "a file renamed over the name since it was opened");
    drop(open);
    fs::remove_dir_all(&d).unwrap();
}

/// A Recent entry kept by an older Tally in a form that is not canonical no longer opens by itself: the table is
/// chosen with Open once (decision of job file-scope, 29 Nov 2026), after which it opens from Recent again.
#[test]
fn an_old_non_canonical_recent_entry_needs_open_once() {
    let d = crate::strip_unc(fs::canonicalize(tmp("old-recent")).unwrap());
    fs::create_dir(d.join("sub")).unwrap();
    let f = d.join("t.csv");
    fs::write(&f, b"a\n").unwrap();
    let old = d.join("sub").join("..").join("t.csv");
    let known = d.join("known-files.json");
    fs::write(&known, serde_json::to_string(&vec![old.to_string_lossy()]).unwrap()).unwrap();
    let st = Tally::default();
    st.known.lock().unwrap().load(known);
    let err = read_chosen(&st, &old).unwrap_err();
    assert!(err.contains("Use Open"), "{err}");
    st.allow(&old);
    assert_eq!(read_chosen(&st, &old).unwrap(), b"a\n");
    assert!(st.known.lock().unwrap().contains(&f), "kept in its canonical form from now on");
    fs::remove_dir_all(&d).unwrap();
}

/// Windows: a symbolic link to a file of another kind is refused, as on Unix. Making a link needs Developer Mode
/// or an administrator; without it the test has nothing to check and passes.
#[cfg(windows)]
#[test]
fn windows_a_link_to_another_kind_of_file_is_refused() {
    let d = crate::strip_unc(fs::canonicalize(tmp("win-link")).unwrap());
    let secret = d.join("secret.txt.bak");
    fs::write(&secret, b"keep").unwrap();
    let csv = d.join("t.csv");
    if std::os::windows::fs::symlink_file(&secret, &csv).is_err() {
        return;
    }
    let st = Tally::default();
    assert!(!st.allow(&csv) && !st.allowed(&csv) && !st.readable(&csv));
    assert!(write_chosen(&st, &csv, b"x").is_err());
    assert!(save_target(&st, csv.clone()).is_err());
    assert_eq!(fs::read(&secret).unwrap(), b"keep");
    fs::remove_dir_all(&d).unwrap();
}

// ---- additions from the sec4a review of file-scope (RESULTS-SEC4A.md)

/// A: the Save dialog opens near a path only if that path was chosen; a network path from the page is never
/// touched (Windows would contact the share and send the user's credentials).
#[test]
fn the_save_dialog_opens_only_near_a_chosen_path() {
    let d = crate::strip_unc(fs::canonicalize(tmp("near")).unwrap());
    let f = d.join("t.csv");
    fs::write(&f, b"a\n").unwrap();
    let st = Tally::default();
    assert_eq!(near_dir(&st, Some(&f.to_string_lossy())), None, "not chosen");
    st.allow(&f);
    assert_eq!(near_dir(&st, Some(&f.to_string_lossy())), Some(d.clone()));
    for unc in [r"\\attacker\share\t.csv", "//attacker/share/t.csv", r"\\?\UNC\attacker\share\t.csv"] {
        st.scope.lock().unwrap().insert(norm(Path::new(unc)));
        assert_eq!(near_dir(&st, Some(unc)), None, "{unc}");
    }
    assert_eq!(near_dir(&st, None), None);
    fs::remove_dir_all(&d).unwrap();
}

/// B: the Save dialog saves only the kinds the page makes; any other name is refused, before and after the dialog.
#[test]
fn the_save_dialog_saves_only_the_kinds_the_page_makes() {
    for ok in ["t.csv", "t.tsv", "Tally figure.svg", "Tally figure.png", "Mice - Report.docx", "Mice plan.json"] {
        assert!(save_kind_ok(ok), "{ok}");
    }
    for bad in ["t.txt", "Tally update.cmd", "a.exe", "a.bat", "a.ps1", "a.lnk", "a.html", "a.js", "a.vbs", "a.docm", "a", "a.csv.exe"] {
        assert!(!save_kind_ok(bad), "{bad}");
    }
    let d = Path::new("/x");
    assert_eq!(dialog_choice("csv", d.join("t.tsv")).unwrap(), d.join("t.tsv"), "csv and tsv are offered together");
    assert_eq!(dialog_choice("csv", d.join("t")).unwrap(), d.join("t.csv"), "no extension: the filter's");
    assert!(dialog_choice("svg", d.join("t.cmd")).is_err());
    assert!(dialog_choice("csv", d.join("t.svg")).is_err(), "only the kinds offered for this save");
    let st = Tally::default();
    let dd = crate::strip_unc(fs::canonicalize(tmp("kinds")).unwrap());
    let cmd = dd.join("Tally update.cmd");
    st.allow(&cmd);
    assert!(write_chosen(&st, &cmd, b"calc").is_err() && !cmd.exists(), "write_file never writes such a name");
    fs::remove_dir_all(&dd).unwrap();
}

/// C: a save goes only to the canonical path chosen, compared exactly: never to another file whose name differs
/// only in case or by a Kelvin sign (norm lowercases on Windows, where a folder may be case sensitive).
#[test]
fn a_save_goes_only_to_the_exact_canonical_path_chosen() {
    let d = crate::strip_unc(fs::canonicalize(tmp("exact")).unwrap());
    let f = d.join("t.csv");
    fs::write(&f, b"a\n").unwrap();
    let st = Tally::default();
    // a name in the scope only in its folded form, as norm makes it on Windows, is not enough
    st.scope.lock().unwrap().insert(norm(&f));
    assert!(st.writable(&f).is_none(), "the canonical path itself was never chosen");
    st.allow(&f);
    assert_eq!(st.writable(&f), Some(f.clone()));
    fs::remove_dir_all(&d).unwrap();
}

/// Fix round 1, 6: a folder swapped for a named pipe is told apart without opening it (an open would wait for ever).
#[cfg(unix)]
#[test]
fn a_held_folder_swapped_for_a_pipe_does_not_hang() {
    let d = crate::strip_unc(fs::canonicalize(tmp("held-fifo")).unwrap());
    let inner = d.join("t");
    fs::create_dir(&inner).unwrap();
    let held = HeldDir::open(&inner).unwrap();
    fs::rename(&inner, d.join("t-old")).unwrap();
    if !std::process::Command::new("mkfifo").arg(&inner).status().is_ok_and(|s| s.success()) {
        return;
    }
    let (tx, rx) = std::sync::mpsc::channel();
    let at = inner.clone();
    std::thread::spawn(move || {
        let _ = tx.send(held.still_at(&at));
    });
    assert_eq!(rx.recv_timeout(std::time::Duration::from_secs(5)), Ok(false), "answered at once, and no");
    let _ = fs::remove_dir_all(&d);
}

/// B (job stamp-trial, 30 Nov 2026): the Word file's proof of time (.tsr) is one more kind the Save dialog saves, and
/// only as itself; programs and scripts stay refused.
#[test]
fn the_save_dialog_saves_the_proof_of_time_and_nothing_more() {
    assert!(save_kind_ok("Mice - Report.tsr"));
    for bad in ["Mice - Report.tsr.exe", "a.tsq", "a.cmd"] {
        assert!(!save_kind_ok(bad), "{bad}");
    }
    let d = Path::new("/x");
    assert_eq!(dialog_choice("tsr", d.join("Mice - Report.tsr")).unwrap(), d.join("Mice - Report.tsr"));
    assert_eq!(dialog_choice("tsr", d.join("Mice - Report")).unwrap(), d.join("Mice - Report.tsr"), "no extension: the filter's");
    assert!(dialog_choice("tsr", d.join("Mice - Report.docx")).is_err(), "only the kind offered for this save");
}
