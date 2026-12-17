//! Helpers shared by the test files: a scratch folder and a hand-built ZIP, so a test can
//! make archives the zip crate would refuse to write (repeated names, stray bytes, comments).
#![allow(dead_code)]

use std::fs;
use std::path::PathBuf;

pub const MIME: &[u8] = b"application/x-oscail+zip";

/// A fresh, empty folder for one test; `done` removes it.
pub fn dir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("oscail-format-{}-{name}", std::process::id()));
    let _ = fs::remove_dir_all(&d);
    fs::create_dir_all(&d).unwrap();
    d
}

pub fn done(d: &PathBuf) {
    let _ = fs::remove_dir_all(d);
}

pub fn crc32(d: &[u8]) -> u32 {
    let mut c = !0u32;
    for &b in d {
        c ^= b as u32;
        for _ in 0..8 {
            c = if c & 1 != 0 { (c >> 1) ^ 0xEDB8_8320 } else { c >> 1 };
        }
    }
    !c
}

/// How to bend a hand-built archive away from a clean one. All zero or empty gives a clean one.
#[derive(Default, Clone)]
pub struct Bend {
    /// Bytes before the first entry.
    pub before: Vec<u8>,
    /// Bytes after the entry with this index (between entries, or before the directory).
    pub gap_after: Option<(usize, Vec<u8>)>,
    /// The archive comment.
    pub comment: Vec<u8>,
    /// Bytes after the end record.
    pub after: Vec<u8>,
    /// Method number written for the entry with this index (data still stored as-is).
    pub method: Option<(usize, u16)>,
    /// General purpose flags for the entry with this index.
    pub flags: Option<(usize, u16)>,
    /// An extra field on the local header of the entry with this index.
    pub local_extra: Option<(usize, Vec<u8>)>,
}

/// A ZIP of stored entries, in the order given, allowing repeated names.
pub fn zip_bytes(entries: &[(&str, &[u8])], bend: &Bend) -> Vec<u8> {
    let (mut out, mut central) = (bend.before.clone(), Vec::new());
    for (i, (name, data)) in entries.iter().enumerate() {
        let method = bend.method.as_ref().filter(|m| m.0 == i).map_or(0, |m| m.1);
        let flags = bend.flags.as_ref().filter(|m| m.0 == i).map_or(0, |m| m.1);
        let extra: &[u8] = bend.local_extra.as_ref().filter(|m| m.0 == i).map_or(&[], |m| &m.1);
        let (off, crc, n, len) = (out.len() as u32, crc32(data), name.len() as u16, data.len() as u32);
        out.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
        out.extend_from_slice(&20u16.to_le_bytes());
        out.extend_from_slice(&flags.to_le_bytes());
        out.extend_from_slice(&method.to_le_bytes());
        out.extend_from_slice(&[0u8; 4]);
        out.extend_from_slice(&crc.to_le_bytes());
        out.extend_from_slice(&len.to_le_bytes());
        out.extend_from_slice(&len.to_le_bytes());
        out.extend_from_slice(&n.to_le_bytes());
        out.extend_from_slice(&(extra.len() as u16).to_le_bytes());
        out.extend_from_slice(name.as_bytes());
        out.extend_from_slice(extra);
        out.extend_from_slice(data);
        if let Some((at, junk)) = &bend.gap_after {
            if *at == i {
                out.extend_from_slice(junk);
            }
        }
        central.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
        central.extend_from_slice(&[20, 0, 20, 0]);
        central.extend_from_slice(&flags.to_le_bytes());
        central.extend_from_slice(&method.to_le_bytes());
        central.extend_from_slice(&[0u8; 4]);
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
    out.extend_from_slice(&(bend.comment.len() as u16).to_le_bytes());
    out.extend_from_slice(&bend.comment);
    out.extend_from_slice(&bend.after);
    out
}

/// A manifest with one module and the given (id, path, media type) files.
pub fn manifest(module: &str, name: &str, files: &[(&str, &str, &str)]) -> Vec<u8> {
    let list: Vec<String> = files
        .iter()
        .map(|(id, path, media)| format!(r#"{{"id":"{id}","path":"{path}","media_type":"{media}"}}"#))
        .collect();
    format!(
        r#"{{"format_version":1,"project_name":"{name}","modules":[{{"module":"{module}","files":[{}]}}],"links":[],"external":[]}}"#,
        list.join(",")
    )
    .into_bytes()
}
pub mod fixture;
