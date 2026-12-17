//! Reading refuses archives built to fill memory, counted on real bytes (audit build task 4).
use oscail_format::{Limits, Project, TALLY_SEAL_MEDIA_TYPE};
use std::alloc::{GlobalAlloc, Layout, System};
use std::fs::{self, File};
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

/// Counts live heap bytes and their peak, so a test can show what a read allocated.
struct Counting;
static LIVE: AtomicUsize = AtomicUsize::new(0);
static PEAK: AtomicUsize = AtomicUsize::new(0);
static LARGEST: AtomicUsize = AtomicUsize::new(0);
unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        let p = System.alloc(l);
        if !p.is_null() {
            let now = LIVE.fetch_add(l.size(), Ordering::SeqCst) + l.size();
            PEAK.fetch_max(now, Ordering::SeqCst);
            LARGEST.fetch_max(l.size(), Ordering::SeqCst);
        }
        p
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        System.dealloc(p, l);
        LIVE.fetch_sub(l.size(), Ordering::SeqCst);
    }
}
#[global_allocator]
static A: Counting = Counting;
/// Tests in this file run one at a time, so the peak belongs to one of them.
static ONE: Mutex<()> = Mutex::new(());

const MIB: u64 = 1 << 20;

fn tmp(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("oscail-limits-{}-{name}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    dir.join("p.oscail")
}

fn done(p: &std::path::Path) {
    fs::remove_dir_all(p.parent().unwrap()).unwrap();
}

fn manifest(files: &[(&str, &str)]) -> String {
    let list: Vec<String> = files
        .iter()
        .map(|(id, path)| format!(r#"{{"id":"{id}","path":"{path}","media_type":"application/octet-stream"}}"#))
        .collect();
    format!(r#"{{"format_version":1,"project_name":"x","modules":[{{"module":"folio","files":[{}]}}]}}"#, list.join(","))
}

/// An archive with the given (path, bytes) entries, deflated, listed in the manifest.
fn archive(name: &str, entries: &[(&str, Vec<u8>)]) -> PathBuf {
    let out = tmp(name);
    let ids: Vec<(String, &str)> = entries.iter().enumerate().map(|(i, (p, _))| (format!("f{i}"), *p)).collect();
    let pairs: Vec<(&str, &str)> = ids.iter().map(|(i, p)| (i.as_str(), *p)).collect();
    let mut zip = zip::ZipWriter::new(File::create(&out).unwrap());
    let opts = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    zip.start_file("mimetype", opts).unwrap();
    zip.write_all(b"application/x-oscail+zip").unwrap();
    zip.start_file("manifest.json", opts).unwrap();
    zip.write_all(manifest(&pairs).as_bytes()).unwrap();
    for (p, data) in entries {
        zip.start_file(*p, opts).unwrap();
        zip.write_all(data).unwrap();
    }
    zip.finish().unwrap();
    out
}

/// Rewrites the unpacked size of `name` in both its local and central headers.
fn lie_about_size(path: &PathBuf, name: &str, claimed: u32) {
    let mut d = fs::read(path).unwrap();
    let n = name.as_bytes();
    let mut i = 0;
    while i + 4 <= d.len() {
        let sig = u32::from_le_bytes(d[i..i + 4].try_into().unwrap());
        let (name_at, size_at) = match sig {
            0x0403_4b50 => (i + 30, i + 22),
            0x0201_4b50 => (i + 46, i + 24),
            _ => {
                i += 1;
                continue;
            }
        };
        if d.get(name_at..name_at + n.len()) == Some(n) {
            d[size_at..size_at + 4].copy_from_slice(&claimed.to_le_bytes());
        }
        i += 1;
    }
    fs::write(path, d).unwrap();
}

/// The largest single allocation during `f`, and the peak heap above what was live at the
/// start. The peak can reach about 1.5 times the largest: growing a buffer copies it.
fn peak_during<T>(f: impl FnOnce() -> T) -> (T, u64, u64) {
    let base = LIVE.load(Ordering::SeqCst);
    PEAK.store(base, Ordering::SeqCst);
    LARGEST.store(0, Ordering::SeqCst);
    let r = f();
    (r, LARGEST.load(Ordering::SeqCst) as u64, (PEAK.load(Ordering::SeqCst) - base) as u64)
}

fn small(entry: u64, total: u64, ratio: u64) -> Limits {
    Limits { max_entries: 100, max_entry_bytes: entry, max_total_bytes: total, max_ratio: ratio, ratio_grace_bytes: MIB }
}

fn refusal(r: oscail_format::Result<Project>) -> String {
    r.expect_err("read accepted the archive").to_string()
}

#[test]
fn a_header_that_lies_about_size_is_refused_on_real_bytes() {
    let _g = ONE.lock().unwrap_or_else(|e| e.into_inner());
    // 64 MiB of zeros packs to about 64 KiB; the header claims 10 bytes.
    let f = archive("lie", &[("folio/bomb.bin", vec![0; 64 << 20])]);
    lie_about_size(&f, "folio/bomb.bin", 10);
    let limits = small(4 * MIB, 64 * MIB, 10_000);
    let (r, largest, peak) = peak_during(|| Project::read_with_limits(&f, &limits));
    let msg = refusal(r);
    assert!(msg.contains("limit for one file"), "{msg}");
    assert!(largest <= 4 * MIB, "one allocation of {largest} bytes, past the 4 MiB limit");
    assert!(peak < 7 * MIB, "peak heap {peak} bytes");
    done(&f);
}

#[test]
fn a_header_that_lies_is_refused_with_the_default_limits() {
    let _g = ONE.lock().unwrap_or_else(|e| e.into_inner());
    // 300 MiB of zeros (packs to about 300 KiB) under the real limits: refused by the ratio
    // guard at 500 times the packed size, before the 256 MiB entry limit.
    let f = archive("lie-default", &[("folio/bomb.bin", vec![0; 300 << 20])]);
    lie_about_size(&f, "folio/bomb.bin", 10);
    let packed = zip::ZipArchive::new(File::open(&f).unwrap()).unwrap().by_name("folio/bomb.bin").unwrap().compressed_size();
    let (r, largest, _) = peak_during(|| Project::read(&f));
    let msg = refusal(r);
    assert!(msg.contains("times its packed size"), "{msg}");
    assert!(largest <= packed * 500 + (64 << 10), "one allocation of {largest} bytes; packed {packed}");
    done(&f);
}

/// Rewrites the packed size of `name` in its central header only (the one the zip crate uses).
fn lie_about_packed_size(path: &PathBuf, name: &str, claimed: u32) {
    let mut d = fs::read(path).unwrap();
    let n = name.as_bytes();
    let i = (0..d.len() - 46)
        .find(|&i| d[i..i + 4] == 0x0201_4b50u32.to_le_bytes() && d.get(i + 46..i + 46 + n.len()) == Some(n))
        .unwrap();
    d[i + 20..i + 24].copy_from_slice(&claimed.to_le_bytes());
    fs::write(path, d).unwrap();
}

#[test]
fn a_header_that_claims_a_larger_packed_size_does_not_soften_the_ratio() {
    let _g = ONE.lock().unwrap_or_else(|e| e.into_inner());
    // A bomb of 200 MiB of zeros (about 200 KiB packed), then 4 MiB of noise. The bomb's header
    // claims the noise as packed bytes too, so by its header the ratio is only about 50:1.
    let noise: Vec<u8> = (0..4 << 20).map(|i: u32| (i.wrapping_mul(2_654_435_761) >> 13) as u8).collect();
    let f = archive("packed-lie", &[("folio/bomb.bin", vec![0; 200 << 20]), ("folio/noise.bin", noise)]);
    let len = fs::metadata(&f).unwrap().len() as u32;
    lie_about_packed_size(&f, "folio/bomb.bin", len - 200_000);
    let (r, largest, _) = peak_during(|| Project::read(&f));
    let msg = refusal(r);
    assert!(msg.contains("times its packed size"), "{msg}");
    assert!(largest <= 128 * MIB, "one allocation of {largest} bytes");
    done(&f);
}

#[test]
fn ratio_over_the_guard_is_refused_early() {
    let _g = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let f = archive("ratio", &[("folio/zeros.bin", vec![0; 16 << 20])]);
    let limits = small(256 * MIB, 1024 * MIB, 100);
    let (r, largest, peak) = peak_during(|| Project::read_with_limits(&f, &limits));
    let msg = refusal(r);
    assert!(msg.contains("times its packed size"), "{msg}");
    assert!(largest <= 2 * MIB && peak < 4 * MIB, "read allocated {largest} at once, {peak} at peak");
    // Under the grace size a high ratio is fine: small files of one repeated byte are normal.
    let g = archive("ratio-grace", &[("folio/zeros.bin", vec![0; 512 << 10])]);
    assert!(Project::read_with_limits(&g, &limits).is_ok());
    done(&f);
    done(&g);
}

#[test]
fn many_entries_together_past_the_total_are_refused() {
    let _g = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let noise = |seed: u8| (0..3 * MIB as usize).map(|i| (i as u8).wrapping_mul(31).wrapping_add(seed)).collect();
    let f = archive("total", &[("folio/a.bin", noise(1)), ("folio/b.bin", noise(2)), ("folio/c.bin", noise(3))]);
    let msg = refusal(Project::read_with_limits(&f, &small(4 * MIB, 8 * MIB, 10_000)));
    assert!(msg.contains("limit for a project"), "{msg}");
    assert!(Project::read_with_limits(&f, &small(4 * MIB, 10 * MIB, 10_000)).is_ok());
    done(&f);
}

#[test]
fn too_many_entries_are_refused_before_listing() {
    let _g = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let names: Vec<String> = (0..30).map(|i| format!("folio/{i}.txt")).collect();
    let entries: Vec<(&str, Vec<u8>)> = names.iter().map(|n| (n.as_str(), b"x".to_vec())).collect();
    let f = archive("count", &entries);
    let limits = Limits { max_entries: 20, ..Limits::DEFAULT };
    let msg = refusal(Project::read_with_limits(&f, &limits));
    assert!(msg.contains("more than 20 entries"), "{msg}");
    assert!(Project::read_with_limits(&f, &Limits { max_entries: 32, ..Limits::DEFAULT }).is_ok());
    // An end record that claims 65,000 entries is refused before the zip crate lists them.
    let mut d = fs::read(&f).unwrap();
    let eocd = (0..d.len() - 21).rev().find(|&i| d[i..i + 4] == 0x0605_4b50u32.to_le_bytes()).unwrap();
    d[eocd + 8..eocd + 12].copy_from_slice(&[0xE8, 0xFD, 0xE8, 0xFD]);
    fs::write(&f, d).unwrap();
    let msg = refusal(Project::read(&f));
    assert!(msg.contains("more than 10000 entries"), "{msg}");
    done(&f);
}

#[test]
fn a_large_but_valid_project_is_accepted_with_the_default_limits() {
    let _g = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let path = tmp("large");
    let mut p = Project::new("a big real project");
    // A 20-column numeric datasheet of 100,000 rows (about 15 MiB of JSON, packs 2:1 to 3:1).
    let mut sheet = String::from("[");
    for r in 0..100_000u64 {
        let row: Vec<String> = (0..20u64).map(|c| format!("{:.3}", ((r * 7919 + c * 104_729) % 100_000) as f64 / 7.0)).collect();
        sheet.push_str(&format!("[{}],", row.join(",")));
    }
    sheet.push_str("[]]");
    p.add_file("tally", "sheet", "tally/sheet.json", "application/json", sheet.into_bytes()).unwrap();
    // An all-empty datasheet, about 330:1 (measured), and a blank image that packs about 1000:1
    // and so must be stored as-is when saved.
    p.add_file("tally", "empty", "tally/empty.json", "application/json", format!("{{\"cells\":[{}]}}", vec![format!("[{}]", vec!["null"; 200].join(", ")); 20_000].join(", ")).into_bytes()).unwrap();
    p.add_file("plate", "blank", "plate/blank.bmp", "image/bmp", vec![0; 8 << 20]).unwrap();
    // 2,000 seals.
    for i in 0..2000 {
        let id = format!("TLY-20261119-{i:04}-G8DWK");
        p.add_tally_seal(&id, format!(r#"{{"format":"tally-seal","id":"{id}"}}"#).into_bytes()).unwrap();
    }
    p.write(&path).unwrap();
    let back = Project::read(&path).unwrap();
    assert_eq!(back.file("blank").map(<[u8]>::len), Some(8 << 20));
    assert_eq!(back, p);
    assert!(back.tally_seal("TLY-20261119-1999-G8DWK").is_some());
    // The blank image was stored, the datasheets packed.
    let mut zip = zip::ZipArchive::new(File::open(&path).unwrap()).unwrap();
    assert_eq!(zip.by_name("plate/blank.bmp").unwrap().compression(), zip::CompressionMethod::Stored);
    assert_eq!(zip.by_name("tally/empty.json").unwrap().compression(), zip::CompressionMethod::Deflated);
    drop(zip);
    done(&path);
}

#[test]
fn saving_refuses_what_reading_would_refuse() {
    let _g = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let path = tmp("save");
    let limits = small(MIB, 3 * MIB, 500);
    let mut p = Project::new("x");
    p.add_file("folio", "a", "folio/a.bin", "application/octet-stream", vec![1; 2 * MIB as usize]).unwrap();
    assert!(p.write_with_limits(&path, &limits).unwrap_err().to_string().contains("limit for one file"));
    let mut q = Project::new("x");
    for i in 0..4 {
        q.add_file("folio", &format!("f{i}"), &format!("folio/{i}.bin"), "x", vec![1; MIB as usize - 1]).unwrap();
    }
    assert!(q.write_with_limits(&path, &limits).unwrap_err().to_string().contains("limit for a project"));
    let few = Limits { max_entries: 4, ..limits };
    assert!(q.write_with_limits(&path, &few).unwrap_err().to_string().contains("limit for a project"));
    assert!(!path.exists());
    done(&path);
}

fn seal_crafted(name: &str, module: &str, id: &str, path: &str, media: &str) -> PathBuf {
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
    zip.write_all(b"{}").unwrap();
    zip.finish().unwrap();
    out
}

#[test]
fn refuses_misused_seal_entries() {
    let _g = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let sm = TALLY_SEAL_MEDIA_TYPE;
    let cases: Vec<(&str, &str, &str, &str, &str)> = vec![
        ("s-module", "folio", "tally-seal:TLY-1", "tally/seals/TLY-1.json", sm),
        ("s-mismatch", "tally", "tally-seal:TLY-1", "tally/seals/TLY-2.json", sm),
        ("s-folder", "tally", "tally-seal:TLY-1", "tally/other/TLY-1.json", sm),
        ("s-subfolder", "tally", "tally-seal:a/b", "tally/seals/a/b.json", sm),
        ("s-badid", "tally", "tally-seal:TLY_1", "tally/seals/TLY_1.json", sm),
        ("s-empty", "tally", "tally-seal:", "tally/seals/.json", sm),
        ("s-ext", "tally", "tally-seal:TLY-1", "tally/seals/TLY-1.jsonl", sm),
        ("s-noid", "tally", "plain", "tally/seals/TLY-1.json", sm),
        ("s-media", "tally", "tally-seal:TLY-1", "tally/seals/TLY-1.json", "text/plain"),
    ];
    for (name, module, id, path, media) in cases {
        let f = seal_crafted(name, module, id, path, media);
        assert!(Project::read(&f).is_err(), "read accepted {name}");
        done(&f);
    }
    let f = seal_crafted("s-valid", "tally", "tally-seal:TLY-1", "tally/seals/TLY-1.json", sm);
    let p = Project::read(&f).unwrap();
    assert_eq!(p.tally_seal("TLY-1"), Some(&b"{}"[..]));
    assert_eq!(p.tally_seal("../TLY-1"), None);
    done(&f);
}
