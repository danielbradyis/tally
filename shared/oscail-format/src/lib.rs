//! Read and write .oscail project files.
//!
//! An .oscail file is a ZIP archive:
//!
//! ```text
//! mimetype                  "application/x-oscail+zip", stored uncompressed
//! manifest.json             format version, project name, modules, links, external data
//! folio/manuscript.json     module files, at the paths the manifest gives
//! plate/fig1.svg
//! ...
//! ```
//!
//! Files are referred to by a stable `id`, never by path, so links survive renames.
//! Large external datasets (whole genomes, for example) are recorded as a path plus SHA-256
//! checksum and size. They are never copied into the archive.
//!
//! Tally carries three kinds of file it alone reads, as opaque module files: stored and
//! returned byte for byte, never parsed or re-serialised here (judging them is the
//! verifier's job):
//!
//! ```text
//! tally/seals/<record ID>.json                 sealed files (tally/seal NOTES.md, S7)
//! tally/trails/ed25519-<32 lowercase hex>.jsonl audit trails (tally/audit NOTES.md, D4)
//! tally/people/ed25519-<32 lowercase hex>.json  people key lists (tally/audit NOTES.md, A3)
//! ```
//!
//! The live trail is a plain file in the project folder, because an archive cannot be
//! appended to and flushed; a project carries a copy of it as of the last save.
//! The carried copy can be older than the live file (a crash after an append, before a
//! save): on open, never write a carried trail over an existing live file; write it only
//! where none exists, and leave any difference to the verifier. This library does not
//! check that a new copy extends the old one.
//!
//! Every opened file is untrusted. Reading refuses an archive that breaks any of [`Limits`]
//! (entry count, bytes per file, bytes in all, packing ratio), counted on the bytes actually
//! unpacked, never on the sizes the archive claims; saving refuses a project that could not be
//! read back under the same limits.
//!
//! A file that holds one program's work only (Tally's `.tally`) is read with
//! [`Project::read_strict`], which also refuses what the plain read lets through: a missing or
//! wrong `mimetype` entry, bytes no entry accounts for, an archive comment, an entry the
//! manifest does not list, another program's module, links and external datasets
//! (tally/docs/jobs/file-formats/SPEC.md 1.2, C1, C2, C8, C9). Every refusal of a file carries a
//! fixed [`Rule`] code (C6); the English beside it is for logs and is never shown to a person.
//!
//! Copyright (c) 2026 Daniel Brady. MIT License.

pub mod json;
pub mod tally;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::cell::Cell;
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::fmt;
use std::fs::{self, File};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use zip::result::ZipError;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

/// Version written into new files. Bump when the manifest layout changes.
pub const FORMAT_VERSION: u32 = 1;
pub const MANIFEST_PATH: &str = "manifest.json";
pub const MIMETYPE: &str = "application/x-oscail+zip";
const MIMETYPE_PATH: &str = "mimetype";

/// A Tally sealed file (tally/seal NOTES.md, S7) is standalone JSON carried as an opaque
/// module file: stored and returned byte for byte, never parsed or re-serialised here.
/// Judging it (repeated fields, damage, signatures) is the verifier's job.
pub const TALLY_SEAL_MEDIA_TYPE: &str = "application/vnd.oscail.tally-seal+json";
const TALLY_MODULE: &str = "tally";
const TALLY_SEAL_DIR: &str = "tally/seals/";
const TALLY_SEAL_ID_PREFIX: &str = "tally-seal:";

/// What a project may hold. A small archive can claim, or unpack to, far more than it holds
/// (a "zip bomb"), so reading counts real bytes against these and stops at the first excess.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Limits {
    /// Entries in the archive, including `mimetype` and `manifest.json`.
    pub max_entries: u64,
    /// Unpacked bytes of any one entry.
    pub max_entry_bytes: u64,
    /// Unpacked bytes of every entry read, together; also caps the archive file's own size.
    pub max_total_bytes: u64,
    /// Unpacked bytes per packed byte actually read, checked as an entry unpacks, once it
    /// passes `ratio_grace_bytes`.
    pub max_ratio: u64,
    pub ratio_grace_bytes: u64,
}

impl Limits {
    /// The limits `read` and `write` use (chosen 2026-11-19, audit build task 4).
    /// One entry 256 MiB: a 1,000,000-row by 20-column numeric datasheet is about 150 MiB as
    /// JSON. In all 1 GiB: the whole project is held in memory, then passed to the window.
    /// 10,000 entries: one per seal, trail and people file plus figures, far above any lab's
    /// project. Ratio 500:1 after 1 MiB: deflate tops out near 1032:1 (runs of one byte, the
    /// usual bomb); real repetitive data measured 331:1 to 343:1 (an all-empty datasheet, a
    /// repeated SVG path), numbers and trails 2:1 to 3:1. Saving stores any entry that would
    /// pass 500:1 instead of packing it, so Oscail's own files always open again.
    pub const DEFAULT: Limits = Limits {
        max_entries: 10_000,
        max_entry_bytes: 256 << 20,
        max_total_bytes: 1 << 30,
        max_ratio: 500,
        ratio_grace_bytes: 1 << 20,
    };

    /// The archive file itself may be this large: the unpacked total plus room for headers.
    fn max_archive_bytes(&self) -> u64 {
        self.max_total_bytes.saturating_add(64 << 20)
    }

    fn over_ratio(&self, unpacked: u64, packed: u64) -> bool {
        unpacked > self.ratio_grace_bytes && unpacked > packed.saturating_mul(self.max_ratio)
    }
}

impl Default for Limits {
    fn default() -> Self {
        Limits::DEFAULT
    }
}

/// Media type of an audit trail (one canonical JSON entry per line, tally/audit).
pub const TALLY_TRAIL_MEDIA_TYPE: &str = "application/vnd.oscail.tally-trail";
/// Media type of a people file: one person's key list (`tally-keys`, tally/seal S2).
pub const TALLY_PEOPLE_MEDIA_TYPE: &str = "application/vnd.oscail.tally-keys+json";

/// One kind of opaque Tally file named after a key ID: `<dir><ed25519-32 hex><ext>`.
struct KeyNamed {
    dir: &'static str,
    ext: &'static str,
    id_prefix: &'static str,
    media_type: &'static str,
    what: &'static str,
}

const TRAIL: KeyNamed = KeyNamed {
    dir: "tally/trails/",
    ext: ".jsonl",
    id_prefix: "tally-trail:",
    media_type: TALLY_TRAIL_MEDIA_TYPE,
    what: "trail",
};
const PEOPLE: KeyNamed = KeyNamed {
    dir: "tally/people/",
    ext: ".json",
    id_prefix: "tally-people:",
    media_type: TALLY_PEOPLE_MEDIA_TYPE,
    what: "people",
};
const KEY_NAMED: [&KeyNamed; 2] = [&TRAIL, &PEOPLE];

impl KeyNamed {
    /// True if `name` is exactly `ed25519-` plus 32 lowercase hex digits plus the extension.
    fn name_ok(&self, name: &str) -> bool {
        let Some(hex) = name.strip_prefix("ed25519-").and_then(|r| r.strip_suffix(self.ext)) else {
            return false;
        };
        hex.len() == 32 && hex.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
    }

    fn check_name(&self, name: &str) -> Result<()> {
        if !self.name_ok(name) {
            return invalid(format!("\"{name}\" is not a valid {} file name", self.what));
        }
        Ok(())
    }

    fn file_id(&self, name: &str) -> String {
        format!("{}{name}", self.id_prefix)
    }

    /// A manifest entry of this kind must be in the tally module, with a valid name, the
    /// matching id, path and media type; anything in its folder must be such an entry.
    fn check_entry(&self, module: &str, f: &FileEntry) -> Result<()> {
        let by_id = f.id.strip_prefix(self.id_prefix);
        let by_path = f.path.strip_prefix(self.dir);
        if by_id.is_none() && by_path.is_none() {
            return Ok(());
        }
        let ok = module == TALLY_MODULE
            && by_id.is_some()
            && by_id == by_path
            && self.name_ok(by_id.unwrap_or(""))
            && f.media_type == self.media_type;
        if !ok {
            return fault(Rule::KeyNamedEntry, format!("\"{}\" at \"{}\" is not a valid {} file entry", f.id, f.path, self.what));
        }
        Ok(())
    }
}

// ---------------------------------------------------------------- manifest

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Manifest {
    pub format_version: u32,
    pub project_name: String,
    pub modules: Vec<ModuleEntry>,
    pub links: Vec<Link>,
    pub external: Vec<ExternalDataset>,
    /// Fields this version does not name, kept on save as the text they were read as
    /// (SPEC 1.2, C3).
    #[serde(flatten)]
    pub extra: BTreeMap<String, json::Raw>,
}

/// One module's files. `module` is the short lower-case id ("folio", "plate", ...),
/// kept as a string so new modules can be added without changing the format.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ModuleEntry {
    pub module: String,
    pub files: Vec<FileEntry>,
    /// Fields this version does not name, kept on save as the text they were read as (C3).
    #[serde(flatten)]
    pub extra: BTreeMap<String, json::Raw>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct FileEntry {
    /// Unique across the whole project (files and external datasets).
    pub id: String,
    /// Path inside the archive, forward slashes, e.g. "plate/fig1.svg".
    pub path: String,
    pub media_type: String,
    /// Fields this version does not name, kept on save as the text they were read as (C3).
    #[serde(flatten)]
    pub extra: BTreeMap<String, json::Raw>,
}

// Read by hand, field by field, so that an unknown field stays the text it was: serde's
// own way of gathering the remaining fields reads every number into a machine number first.
// These three are read from JSON text only (serde_json), never from another form.
impl<'de> Deserialize<'de> for Manifest {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Self, D::Error> {
        let mut f = json::Fields::deserialize(d)?;
        Ok(Manifest {
            format_version: f.take("format_version")?,
            project_name: f.take("project_name")?,
            modules: f.take_or_default("modules")?,
            links: f.take_or_default("links")?,
            external: f.take_or_default("external")?,
            extra: f.0,
        })
    }
}

impl<'de> Deserialize<'de> for ModuleEntry {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Self, D::Error> {
        let mut f = json::Fields::deserialize(d)?;
        Ok(ModuleEntry { module: f.take("module")?, files: f.take("files")?, extra: f.0 })
    }
}

impl<'de> Deserialize<'de> for FileEntry {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> std::result::Result<Self, D::Error> {
        let mut f = json::Fields::deserialize(d)?;
        Ok(FileEntry { id: f.take("id")?, path: f.take("path")?, media_type: f.take("media_type")?, extra: f.0 })
    }
}

/// A directed link between two items, e.g. a document (`from`) using a
/// figure (`to`) with relation "figure-source". `from` must be a file;
/// `to` may be a file or an external dataset.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Link {
    pub from: String,
    pub to: String,
    pub relation: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ExternalDataset {
    pub id: String,
    pub path: String,
    pub sha256: String,
    pub size_bytes: u64,
    #[serde(default)]
    pub description: String,
}

// ---------------------------------------------------------------- errors

#[derive(Debug)]
pub enum Error {
    Io(io::Error),
    Zip(ZipError),
    Json(serde_json::Error),
    /// The file was written by a newer Oscail than this one.
    UnsupportedVersion(u32),
    Invalid(String),
    /// A file refused by a named rule (strict reading and saving only; SPEC 1.2, C6).
    Refused(Refusal),
}

/// A check of the Tally file specification (SPEC 3.1). The container judges K1 to K4.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Check {
    K1,
    K2,
    K3,
    K4,
    K5,
    K6,
    K7,
    K8,
    K9,
    K10,
    K11,
    K12,
}

impl Check {
    pub const ALL: [Check; 12] = [
        Check::K1,
        Check::K2,
        Check::K3,
        Check::K4,
        Check::K5,
        Check::K6,
        Check::K7,
        Check::K8,
        Check::K9,
        Check::K10,
        Check::K11,
        Check::K12,
    ];

    /// The code of SPEC 3.1. Codes may be added, never changed or reused (SPEC 4, item 22).
    pub const fn code(self) -> &'static str {
        match self {
            Check::K1 => "not-a-container",
            Check::K2 => "over-limit",
            Check::K3 => "entries",
            Check::K4 => "manifest",
            Check::K5 => "file-form",
            Check::K6 => "ids",
            Check::K7 => "fingerprints",
            Check::K8 => "raw-data",
            Check::K9 => "seal",
            Check::K10 => "signature",
            Check::K11 => "trail",
            Check::K12 => "pack",
        }
    }
}

/// Which container rule a file broke (SPEC 1.2, C6). The page translates by `code()`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Rule {
    // K1: it is a container
    NotZip,
    EndRecord,
    MimetypeNotFirst,
    MimetypeNotStored,
    MimetypeWrong,
    FirstEntryOffset,
    StrayBytes,
    ArchiveComment,
    EntryForm,
    EntryData,
    // K2: container limits
    FileSize,
    EntryCount,
    EntrySize,
    TotalSize,
    Ratio,
    ClaimedSize,
    // K3: entries
    NameTwice,
    UnlistedEntry,
    ListedMissing,
    // K4: manifest
    ManifestJson,
    BadPath,
    IdTwice,
    PathTwice,
    SealEntry,
    KeyNamedEntry,
    BadLink,
    OtherModule,
    LinksNotEmpty,
    ExternalNotEmpty,
}

impl Rule {
    pub const ALL: [Rule; 29] = [
        Rule::NotZip,
        Rule::EndRecord,
        Rule::MimetypeNotFirst,
        Rule::MimetypeNotStored,
        Rule::MimetypeWrong,
        Rule::FirstEntryOffset,
        Rule::StrayBytes,
        Rule::ArchiveComment,
        Rule::EntryForm,
        Rule::EntryData,
        Rule::FileSize,
        Rule::EntryCount,
        Rule::EntrySize,
        Rule::TotalSize,
        Rule::Ratio,
        Rule::ClaimedSize,
        Rule::NameTwice,
        Rule::UnlistedEntry,
        Rule::ListedMissing,
        Rule::ManifestJson,
        Rule::BadPath,
        Rule::IdTwice,
        Rule::PathTwice,
        Rule::SealEntry,
        Rule::KeyNamedEntry,
        Rule::BadLink,
        Rule::OtherModule,
        Rule::LinksNotEmpty,
        Rule::ExternalNotEmpty,
    ];

    /// A fixed code, never changed or reused.
    pub const fn code(self) -> &'static str {
        match self {
            Rule::NotZip => "not-zip",
            Rule::EndRecord => "end-record",
            Rule::MimetypeNotFirst => "mimetype-not-first",
            Rule::MimetypeNotStored => "mimetype-not-stored",
            Rule::MimetypeWrong => "mimetype-wrong",
            Rule::FirstEntryOffset => "first-entry-offset",
            Rule::StrayBytes => "stray-bytes",
            Rule::ArchiveComment => "archive-comment",
            Rule::EntryForm => "entry-form",
            Rule::EntryData => "entry-data",
            Rule::FileSize => "file-size",
            Rule::EntryCount => "entry-count",
            Rule::EntrySize => "entry-size",
            Rule::TotalSize => "total-size",
            Rule::Ratio => "ratio",
            Rule::ClaimedSize => "claimed-size",
            Rule::NameTwice => "name-twice",
            Rule::UnlistedEntry => "unlisted-entry",
            Rule::ListedMissing => "listed-missing",
            Rule::ManifestJson => "manifest-json",
            Rule::BadPath => "bad-path",
            Rule::IdTwice => "id-twice",
            Rule::PathTwice => "path-twice",
            Rule::SealEntry => "seal-entry",
            Rule::KeyNamedEntry => "key-named-entry",
            Rule::BadLink => "bad-link",
            Rule::OtherModule => "other-module",
            Rule::LinksNotEmpty => "links-not-empty",
            Rule::ExternalNotEmpty => "external-not-empty",
        }
    }

    /// The check of SPEC 3.1 this rule belongs to.
    pub const fn check(self) -> Check {
        match self {
            Rule::NotZip
            | Rule::EndRecord
            | Rule::MimetypeNotFirst
            | Rule::MimetypeNotStored
            | Rule::MimetypeWrong
            | Rule::FirstEntryOffset
            | Rule::StrayBytes
            | Rule::ArchiveComment
            | Rule::EntryForm
            | Rule::EntryData => Check::K1,
            Rule::FileSize | Rule::EntryCount | Rule::EntrySize | Rule::TotalSize | Rule::Ratio | Rule::ClaimedSize => {
                Check::K2
            }
            Rule::NameTwice | Rule::UnlistedEntry | Rule::ListedMissing => Check::K3,
            Rule::ManifestJson
            | Rule::BadPath
            | Rule::IdTwice
            | Rule::PathTwice
            | Rule::SealEntry
            | Rule::KeyNamedEntry
            | Rule::BadLink
            | Rule::OtherModule
            | Rule::LinksNotEmpty
            | Rule::ExternalNotEmpty => Check::K4,
        }
    }
}

/// Why a file was refused. `detail` is English for logs; it may quote text from the file, so
/// it is never shown to a person unescaped, and the page's words come from `rule.code()`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Refusal {
    pub rule: Rule,
    pub detail: String,
}

pub type Result<T> = std::result::Result<T, Error>;

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Io(e) => write!(f, "file error: {e}"),
            Error::Zip(e) => write!(f, "archive error: {e}"),
            Error::Json(e) => write!(f, "manifest error: {e}"),
            Error::UnsupportedVersion(v) => write!(
                f,
                "project uses format version {v}, this program reads up to {FORMAT_VERSION}; please update Oscail"
            ),
            Error::Invalid(msg) => write!(f, "invalid project: {msg}"),
            Error::Refused(r) => write!(f, "invalid project ({}): {}", r.rule.code(), r.detail),
        }
    }
}

impl std::error::Error for Error {}

impl From<io::Error> for Error {
    fn from(e: io::Error) -> Self {
        Error::Io(e)
    }
}
impl From<ZipError> for Error {
    fn from(e: ZipError) -> Self {
        Error::Zip(e)
    }
}
impl From<serde_json::Error> for Error {
    fn from(e: serde_json::Error) -> Self {
        Error::Json(e)
    }
}

fn invalid<T>(msg: String) -> Result<T> {
    Err(Error::Invalid(msg))
}

fn fault<T>(rule: Rule, detail: String) -> Result<T> {
    Err(Error::Refused(Refusal { rule, detail }))
}

/// The plain read and write report a broken rule as they always did, as `Error::Invalid`.
fn lenient(e: Error) -> Error {
    match e {
        Error::Refused(r) => Error::Invalid(r.detail),
        e => e,
    }
}

/// The strict read gives every failure of the file itself a rule code.
fn strict_error(e: Error) -> Error {
    let refused = |rule, detail: String| Error::Refused(Refusal { rule, detail });
    match e {
        Error::Zip(e) => refused(Rule::NotZip, e.to_string()),
        Error::Json(e) => refused(Rule::ManifestJson, e.to_string()),
        // The file was opened already, so a read that fails is the archive's data failing
        // (a wrong checksum, packed bytes that do not unpack).
        Error::Io(e) => refused(Rule::EntryData, e.to_string()),
        Error::Invalid(msg) => refused(Rule::NotZip, msg),
        e => e,
    }
}

/// A file written to a temporary name beside its target, not yet renamed over it, so the
/// caller can read it back and check it first (SPEC 1.2, C10; the last good save of 1.1).
/// Dropping it without `commit` removes the temporary file and leaves the target untouched.
#[derive(Debug)]
pub struct PendingSave {
    tmp: PathBuf,
    target: PathBuf,
    armed: bool,
}

impl PendingSave {
    /// The temporary file, complete and synced, for reading back.
    pub fn temp_path(&self) -> &Path {
        &self.tmp
    }

    /// Renames the temporary file over the target.
    pub fn commit(mut self) -> Result<()> {
        fs::rename(&self.tmp, &self.target)?;
        self.armed = false;
        Ok(())
    }
}

impl Drop for PendingSave {
    fn drop(&mut self) {
        if self.armed {
            let _ = fs::remove_file(&self.tmp);
        }
    }
}

// ---------------------------------------------------------------- project

/// A whole project in memory: the manifest plus the bytes of every file, keyed by id.
#[derive(Debug, Clone, PartialEq)]
pub struct Project {
    pub manifest: Manifest,
    contents: BTreeMap<String, Vec<u8>>,
}

impl Project {
    pub fn new(project_name: &str) -> Self {
        Project {
            manifest: Manifest {
                format_version: FORMAT_VERSION,
                project_name: project_name.to_string(),
                modules: Vec::new(),
                links: Vec::new(),
                external: Vec::new(),
                extra: BTreeMap::new(),
            },
            contents: BTreeMap::new(),
        }
    }

    /// Adds a file to a module, creating the module entry if needed.
    pub fn add_file(&mut self, module: &str, id: &str, path: &str, media_type: &str, data: Vec<u8>) -> Result<()> {
        if self.id_exists(id) {
            return invalid(format!("id \"{id}\" is already used"));
        }
        check_path(path).map_err(lenient)?;
        if self.files().any(|f| f.path == path) {
            return invalid(format!("path \"{path}\" is already used"));
        }
        let entry = FileEntry {
            id: id.to_string(),
            path: path.to_string(),
            media_type: media_type.to_string(),
            extra: BTreeMap::new(),
        };
        match self.manifest.modules.iter_mut().find(|m| m.module == module) {
            Some(m) => m.files.push(entry),
            None => self.manifest.modules.push(ModuleEntry {
                module: module.to_string(),
                files: vec![entry],
                extra: BTreeMap::new(),
            }),
        }
        self.contents.insert(id.to_string(), data);
        Ok(())
    }

    /// Replaces the contents of an existing file.
    pub fn update_file(&mut self, id: &str, data: Vec<u8>) -> Result<()> {
        match self.contents.get_mut(id) {
            Some(slot) => {
                *slot = data;
                Ok(())
            }
            None => invalid(format!("no file with id \"{id}\"")),
        }
    }

    /// Removes a file and its manifest entry; returns its bytes, or `None` if there was none.
    pub fn remove_file(&mut self, id: &str) -> Option<Vec<u8>> {
        for m in &mut self.manifest.modules {
            m.files.retain(|f| f.id != id);
        }
        self.contents.remove(id)
    }

    pub fn file(&self, id: &str) -> Option<&[u8]> {
        self.contents.get(id).map(Vec::as_slice)
    }

    /// Adds a sealed file at `tally/seals/<seal_id>.json`, kept exactly as given.
    /// `seal_id` is the record ID (letters, digits and hyphens, 1 to 64 characters).
    pub fn add_tally_seal(&mut self, seal_id: &str, sealed: Vec<u8>) -> Result<()> {
        check_seal_id(seal_id)?;
        let path = format!("{TALLY_SEAL_DIR}{seal_id}.json");
        self.add_file(TALLY_MODULE, &tally_seal_file_id(seal_id), &path, TALLY_SEAL_MEDIA_TYPE, sealed)
    }

    /// The exact bytes of a sealed file, as they were added.
    pub fn tally_seal(&self, seal_id: &str) -> Option<&[u8]> {
        seal_id_ok(seal_id).then_some(())?;
        self.file(&tally_seal_file_id(seal_id))
    }

    /// Stores an audit trail file (`ed25519-<32 lowercase hex>.jsonl`) exactly as given,
    /// adding it or replacing the copy already carried. The bytes are never looked at:
    /// a torn last line, non-ASCII text or bytes that are not JSON are kept unchanged.
    pub fn put_tally_trail(&mut self, name: &str, trail: Vec<u8>) -> Result<()> {
        self.put_key_named(&TRAIL, name, trail)
    }

    /// The exact bytes of a carried trail file.
    pub fn tally_trail(&self, name: &str) -> Option<&[u8]> {
        TRAIL.name_ok(name).then_some(())?;
        self.file(&TRAIL.file_id(name))
    }

    /// Every carried trail file, as (file name, exact bytes).
    pub fn tally_trails(&self) -> impl Iterator<Item = (&str, &[u8])> {
        self.key_named(&TRAIL)
    }

    /// Stores a people file (one key list, `ed25519-<32 lowercase hex>.json`) exactly as
    /// given, adding it or replacing the copy already carried.
    pub fn put_tally_people(&mut self, name: &str, key_list: Vec<u8>) -> Result<()> {
        self.put_key_named(&PEOPLE, name, key_list)
    }

    /// The exact bytes of a carried people file.
    pub fn tally_people(&self, name: &str) -> Option<&[u8]> {
        PEOPLE.name_ok(name).then_some(())?;
        self.file(&PEOPLE.file_id(name))
    }

    /// Every carried people file, as (file name, exact bytes).
    pub fn tally_people_files(&self) -> impl Iterator<Item = (&str, &[u8])> {
        self.key_named(&PEOPLE)
    }

    fn put_key_named(&mut self, kind: &KeyNamed, name: &str, data: Vec<u8>) -> Result<()> {
        kind.check_name(name)?;
        let id = kind.file_id(name);
        if self.contents.contains_key(&id) {
            return self.update_file(&id, data);
        }
        let path = format!("{}{name}", kind.dir);
        self.add_file(TALLY_MODULE, &id, &path, kind.media_type, data)
    }

    fn key_named<'a>(&'a self, kind: &'a KeyNamed) -> impl Iterator<Item = (&'a str, &'a [u8])> + 'a {
        self.manifest.modules.iter().filter(|m| m.module == TALLY_MODULE).flat_map(|m| m.files.iter()).filter_map(
            move |f| {
                let name = f.id.strip_prefix(kind.id_prefix)?;
                kind.name_ok(name).then_some(())?;
                Some((name, self.contents.get(&f.id)?.as_slice()))
            },
        )
    }

    pub fn add_link(&mut self, from: &str, to: &str, relation: &str) -> Result<()> {
        if !self.files().any(|f| f.id == from) {
            return invalid(format!("link source \"{from}\" is not a file in this project"));
        }
        if !self.id_exists(to) {
            return invalid(format!("link target \"{to}\" does not exist"));
        }
        self.manifest.links.push(Link { from: from.to_string(), to: to.to_string(), relation: relation.to_string() });
        Ok(())
    }

    /// Records a large dataset by path, SHA-256 checksum and size. The file is not copied.
    pub fn add_external(&mut self, id: &str, path: impl AsRef<Path>, description: &str) -> Result<()> {
        if self.id_exists(id) {
            return invalid(format!("id \"{id}\" is already used"));
        }
        let path = path.as_ref();
        self.manifest.external.push(ExternalDataset {
            id: id.to_string(),
            path: path.to_string_lossy().into_owned(),
            sha256: sha256_file(path)?,
            size_bytes: fs::metadata(path)?.len(),
            description: description.to_string(),
        });
        Ok(())
    }

    /// True if the external dataset still matches its recorded checksum.
    /// Returns an error if the dataset cannot be found at its recorded path.
    pub fn verify_external(&self, id: &str) -> Result<bool> {
        let Some(ext) = self.manifest.external.iter().find(|e| e.id == id) else {
            return invalid(format!("no external dataset with id \"{id}\""));
        };
        Ok(sha256_file(Path::new(&ext.path))? == ext.sha256)
    }

    pub fn files(&self) -> impl Iterator<Item = &FileEntry> {
        self.manifest.modules.iter().flat_map(|m| m.files.iter())
    }

    fn id_exists(&self, id: &str) -> bool {
        self.files().any(|f| f.id == id) || self.manifest.external.iter().any(|e| e.id == id)
    }

    // ------------------------------------------------------------ read / write

    pub fn read(path: impl AsRef<Path>) -> Result<Self> {
        Self::read_with_limits(path, &Limits::DEFAULT)
    }

    /// `read` with other limits (for tests and tools; programs use `read`).
    pub fn read_with_limits(path: impl AsRef<Path>, limits: &Limits) -> Result<Self> {
        let file = File::open(path.as_ref())?;
        let (manifest, contents) = read_impl(file, limits, None, None).map_err(lenient)?;
        Ok(Project { manifest, contents })
    }

    /// Reads a file that holds the work of one program only, `module` (SPEC 1.2, C9), under
    /// every container rule: checks K1 to K4 of SPEC 3.1. A refusal is `Error::Refused` with
    /// its rule code; a container newer than this program is `Error::UnsupportedVersion`,
    /// which is not damage (C4); `Error::Io` means the file could not be opened at all.
    pub fn read_strict(path: impl AsRef<Path>, module: &str) -> Result<Self> {
        Self::read_strict_with_limits(path, module, &Limits::DEFAULT)
    }

    /// `read_strict` with other limits (for tests and tools).
    pub fn read_strict_with_limits(path: impl AsRef<Path>, module: &str, limits: &Limits) -> Result<Self> {
        let file = File::open(path.as_ref())?;
        let (manifest, contents) = read_impl(file, limits, Some(module), None).map_err(strict_error)?;
        Ok(Project { manifest, contents })
    }

    /// The manifest and only the files with the given ids, under the same checks as
    /// `read_strict` (which need no unpacking), without unpacking any other file (C5).
    /// An id the manifest does not list is simply absent from the result.
    pub fn read_strict_some(
        path: impl AsRef<Path>,
        module: &str,
        ids: &[&str],
        limits: &Limits,
    ) -> Result<(Manifest, BTreeMap<String, Vec<u8>>)> {
        let file = File::open(path.as_ref())?;
        read_impl(file, limits, Some(module), Some(ids)).map_err(strict_error)
    }

    /// Writes to a temporary file first, then swaps it into place, so a crash
    /// mid-save never leaves a half-written project.
    pub fn write(&self, path: impl AsRef<Path>) -> Result<()> {
        self.write_with_limits(path, &Limits::DEFAULT)
    }

    /// `write` with other limits (for tests and tools; programs use `write`).
    pub fn write_with_limits(&self, path: impl AsRef<Path>, limits: &Limits) -> Result<()> {
        self.write_pending_impl(path.as_ref(), limits, None).map_err(lenient)?.commit()
    }

    /// Writes the temporary file and stops before the rename (C10): read it back through
    /// `PendingSave::temp_path`, then `commit` it or drop it.
    pub fn write_pending(&self, path: impl AsRef<Path>) -> Result<PendingSave> {
        self.write_pending_impl(path.as_ref(), &Limits::DEFAULT, None).map_err(lenient)
    }

    /// `write_pending` for a one-program file: refuses, before and after writing, anything
    /// `read_strict` would refuse for its container (refusals carry their rule code).
    pub fn write_pending_strict(&self, path: impl AsRef<Path>, module: &str, limits: &Limits) -> Result<PendingSave> {
        self.write_pending_impl(path.as_ref(), limits, Some(module))
    }

    fn write_pending_impl(&self, path: &Path, limits: &Limits, strict: Option<&str>) -> Result<PendingSave> {
        validate_manifest(&self.manifest)?;
        if let Some(module) = strict {
            validate_strict(&self.manifest, module)?;
            if let Some(f) = self.files().find(|f| f.path.len() > MAX_NAME_BYTES) {
                return fault(Rule::EntryForm, format!("the path of \"{}\" is longer than {MAX_NAME_BYTES} bytes", f.id));
            }
        }
        let manifest = serde_json::to_vec_pretty(&self.manifest)?;
        self.check_limits(&manifest, limits)?;
        // From here on, dropping `pending` removes the temporary file.
        let (tmp, file) = fresh_temp(path)?;
        let pending = PendingSave { tmp, target: path.to_path_buf(), armed: true };
        self.write_checked(&pending.tmp, &file, &manifest, limits)?;
        keep_mode(path, &file)?;
        drop(file);
        if strict.is_some() {
            let mut file = File::open(&pending.tmp)?;
            let len = file.metadata()?.len();
            walk(&mut file, len, limits)?;
        }
        Ok(pending)
    }

    /// Refuses, before anything is written, a project `read` would refuse for its size.
    fn check_limits(&self, manifest: &[u8], limits: &Limits) -> Result<()> {
        let entries = self.files().count() as u64 + 2;
        if entries > limits.max_entries {
            return fault(Rule::EntryCount, format!("{entries} files is more than {}, the limit for a project", limits.max_entries));
        }
        let mut total = manifest.len() as u64;
        for (name, bytes) in std::iter::once((MANIFEST_PATH, manifest))
            .chain(self.files().filter_map(|f| Some((f.path.as_str(), self.contents.get(&f.id)?.as_slice()))))
        {
            if bytes.len() as u64 > limits.max_entry_bytes {
                return fault(Rule::EntrySize, format!("\"{name}\" is larger than {}, the limit for one file", size(limits.max_entry_bytes)));
            }
            if name != MANIFEST_PATH {
                total += bytes.len() as u64;
            }
        }
        if total > limits.max_total_bytes {
            return fault(Rule::TotalSize, format!("the project is larger than {}, the limit for a project", size(limits.max_total_bytes)));
        }
        Ok(())
    }

    /// Writes the archive, unpacks each entry again exactly as `read` does, and rewrites it
    /// with any entry that tripped the ratio guard stored as-is (1:1), so the file always
    /// passes `read`. Checks the file's own size last.
    fn write_checked(&self, path: &Path, file: &File, manifest: &[u8], limits: &Limits) -> Result<()> {
        self.write_zip(file, manifest, &HashSet::new())?;
        let len = fs::metadata(path)?.len();
        let (counted, packed_read) = Counted::new(File::open(path)?);
        let mut zip = ZipArchive::new(counted)?;
        let mut store = HashSet::new();
        for name in std::iter::once(MANIFEST_PATH).chain(self.files().map(|f| f.path.as_str())) {
            // Sizes were checked already; only the ratio matters here.
            let mut budget = Budget { limits, archive_len: len, left: u64::MAX, over_ratio: false, packed_read: packed_read.clone() };
            if read_entry(&mut zip, name, &mut budget, None).is_err() {
                if !budget.over_ratio {
                    return invalid(format!("\"{name}\" could not be read back after saving"));
                }
                store.insert(name.to_string());
            }
        }
        drop(zip);
        if !store.is_empty() {
            self.write_zip(file, manifest, &store)?;
        }
        if fs::metadata(path)?.len() > limits.max_archive_bytes() {
            return fault(Rule::FileSize, format!("the saved file would be larger than {}, the limit for a project", size(limits.max_archive_bytes())));
        }
        Ok(())
    }

    /// Writes the archive into `file` (the temporary file this save made new), from its start,
    /// replacing whatever an earlier pass wrote: never by opening a path again.
    fn write_zip(&self, mut file: &File, manifest: &[u8], store: &HashSet<String>) -> Result<()> {
        file.set_len(0)?;
        file.seek(SeekFrom::Start(0))?;
        let method = |p: &str| {
            if store.contains(p) || already_compressed(p) { CompressionMethod::Stored } else { CompressionMethod::Deflated }
        };
        let mut zip = ZipWriter::new(file);
        zip.start_file(MIMETYPE_PATH, options(CompressionMethod::Stored))?;
        zip.write_all(MIMETYPE.as_bytes())?;
        zip.start_file(MANIFEST_PATH, options(method(MANIFEST_PATH)))?;
        zip.write_all(manifest)?;
        for f in self.files() {
            let Some(data) = self.contents.get(&f.id) else {
                return invalid(format!("file \"{}\" has no contents", f.id));
            };
            zip.start_file(f.path.as_str(), options(method(&f.path)))?;
            zip.write_all(data)?;
        }
        zip.finish()?.sync_all()?;
        Ok(())
    }
}

// ---------------------------------------------------------------- helpers

pub fn sha256_file(path: &Path) -> Result<String> {
    let mut hasher = Sha256::new();
    io::copy(&mut File::open(path)?, &mut hasher)?;
    Ok(format!("{:x}", hasher.finalize()))
}

fn validate_manifest(m: &Manifest) -> Result<()> {
    let mut ids = HashSet::new();
    let mut paths = HashSet::new();
    let mut file_ids = HashSet::new();
    for (module, f) in m.modules.iter().flat_map(|m| m.files.iter().map(move |f| (m.module.as_str(), f))) {
        check_path(&f.path)?;
        for kind in KEY_NAMED {
            kind.check_entry(module, f)?;
        }
        check_seal_entry(module, f)?;
        if !ids.insert(f.id.as_str()) {
            return fault(Rule::IdTwice, format!("id \"{}\" is used twice", f.id));
        }
        if !paths.insert(f.path.as_str()) {
            return fault(Rule::PathTwice, format!("path \"{}\" is used twice", f.path));
        }
        file_ids.insert(f.id.as_str());
    }
    for e in &m.external {
        if !ids.insert(e.id.as_str()) {
            return fault(Rule::IdTwice, format!("id \"{}\" is used twice", e.id));
        }
    }
    for l in &m.links {
        if !file_ids.contains(l.from.as_str()) {
            return fault(Rule::BadLink, format!("link source \"{}\" is not a file in this project", l.from));
        }
        if !ids.contains(l.to.as_str()) {
            return fault(Rule::BadLink, format!("link target \"{}\" does not exist", l.to));
        }
    }
    Ok(())
}

/// The rules of a one-program file (SPEC 1.2, C9): only `module`, no links, and no external
/// datasets, which would hold paths on the reader's own computer.
fn validate_strict(m: &Manifest, module: &str) -> Result<()> {
    if let Some(other) = m.modules.iter().find(|e| e.module != module) {
        return fault(Rule::OtherModule, format!("module \"{}\" is not \"{module}\"", other.module));
    }
    if !m.links.is_empty() {
        return fault(Rule::LinksNotEmpty, "the manifest holds links".into());
    }
    if !m.external.is_empty() {
        return fault(Rule::ExternalNotEmpty, "the manifest names external datasets".into());
    }
    Ok(())
}

/// The one reading routine. `strict` names the only module allowed and switches on the rules
/// of `read_strict`; `only` limits which listed files are unpacked.
fn read_impl(
    mut file: File,
    limits: &Limits,
    strict: Option<&str>,
    only: Option<&[&str]>,
) -> Result<(Manifest, BTreeMap<String, Vec<u8>>)> {
    let len = file.metadata()?.len();
    if len > limits.max_archive_bytes() {
        return fault(Rule::FileSize, format!("the file is larger than {}, the limit for a project", size(limits.max_archive_bytes())));
    }
    // Strict: the archive's own layout, byte by byte, before the zip crate sees it (C1, C8).
    let names = match strict {
        Some(_) => Some(walk(&mut file, len, limits)?),
        None => None,
    };
    // Counted from the end record before the zip crate lists the entries, so a claimed
    // count never drives its work or memory.
    let declared = declared_entries(&mut file, len)?;
    if declared > limits.max_entries {
        return fault(Rule::EntryCount, format!("the archive has more than {} entries, the limit for a project", limits.max_entries));
    }
    // Strict: a second handle on the same file, to count the packed bytes each entry uses.
    let mut exact = match strict {
        Some(_) => Some(file.try_clone()?),
        None => None,
    };
    let (counted, packed_read) = Counted::new(file);
    let mut zip = ZipArchive::new(counted)?;
    // Two entries with one name would let another tool see other bytes than Oscail does.
    // The zip crate keeps only one of them, so compare its count with the archive's own.
    if declared != zip.len() as u64 {
        return fault(Rule::NameTwice, "the archive stores a name twice, or its entry count is damaged".into());
    }
    let mut budget = Budget { limits, archive_len: len, left: limits.max_total_bytes, over_ratio: false, packed_read };
    let manifest_bytes = read_entry(&mut zip, MANIFEST_PATH, &mut budget, exact.as_mut())?;
    if strict.is_some() {
        // A repeated field would let two readers see two manifests; nesting is bounded.
        let tree = json::parse(&manifest_bytes, usize::MAX)
            .map_err(|e| Error::Refused(Refusal { rule: Rule::ManifestJson, detail: e.code().into() }))?;
        // Read the version before the typed parse, so a newer manifest of another shape is
        // reported as newer and never as damaged (C4).
        if let Some(v) = tree.get("format_version").and_then(json::Json::as_u64) {
            if v > FORMAT_VERSION as u64 {
                return Err(Error::UnsupportedVersion(v.min(u32::MAX as u64) as u32));
            }
        }
    }
    let manifest: Manifest = serde_json::from_slice(&manifest_bytes)?;
    if manifest.format_version > FORMAT_VERSION {
        return Err(Error::UnsupportedVersion(manifest.format_version));
    }
    validate_manifest(&manifest)?;
    if let (Some(module), Some(names)) = (strict, &names) {
        validate_strict(&manifest, module)?;
        // Every entry is listed, and every listed file is an entry (C2).
        let mut listed: BTreeSet<&str> = [MIMETYPE_PATH, MANIFEST_PATH].into();
        listed.extend(manifest.modules.iter().flat_map(|m| m.files.iter()).map(|f| f.path.as_str()));
        if let Some(extra) = names.iter().find(|n| !listed.contains(n.as_str())) {
            return fault(Rule::UnlistedEntry, format!("the archive holds \"{extra}\", which the manifest does not list"));
        }
        if let Some(gone) = listed.iter().find(|p| !names.contains(**p)) {
            return fault(Rule::ListedMissing, format!("\"{gone}\" is listed but missing from the archive"));
        }
    }
    let mut contents = BTreeMap::new();
    for f in manifest.modules.iter().flat_map(|m| m.files.iter()) {
        if only.is_none_or(|ids| ids.contains(&f.id.as_str())) {
            contents.insert(f.id.clone(), read_entry(&mut zip, &f.path, &mut budget, exact.as_mut())?);
        }
    }
    Ok((manifest, contents))
}

/// The longest entry name the strict read accepts. The longest path the Tally layout can
/// form is under 200 bytes.
const MAX_NAME_BYTES: usize = 1024;

/// Walks a whole archive by its own bytes and returns the entry names, in order. It accepts
/// exactly the plain layout this library writes, so that no byte of the file is outside what
/// the other checks judge (SPEC 1.2, C1 and C8):
///
/// - the first entry starts at byte 0, is named `mimetype`, is stored and holds [`MIMETYPE`];
/// - each entry starts where the one before ends; the directory starts where the last entry
///   ends; the end record starts where the directory ends and is the last 22 bytes;
/// - no archive comment, no entry comment, no extra field, no data descriptor, no
///   encryption, no zip64, one disk, methods stored and deflate only;
/// - each directory record repeats its entry's own header exactly (name, sizes, checksum,
///   method, flags, time), in the same order, so two readers cannot see two archives;
/// - no name twice.
///
/// What it does not judge, because nothing reads it: in each directory record the two
/// "made by" bytes and the six attribute bytes, the time fields where both copies are changed
/// alike, and the unused last bits of a packed entry. None is content; a whole-file
/// fingerprint covers them all.
fn walk(file: &mut File, len: u64, limits: &Limits) -> Result<BTreeSet<String>> {
    let u16_at = |d: &[u8], i: usize| u16::from_le_bytes([d[i], d[i + 1]]);
    let u32_at = |d: &[u8], i: usize| u32::from_le_bytes([d[i], d[i + 1], d[i + 2], d[i + 3]]);
    let cut = |what: &str| Error::Refused(Refusal { rule: Rule::NotZip, detail: format!("the archive ends inside {what}") });
    if len < 22 {
        return fault(Rule::NotZip, "the file is too short to be an archive".into());
    }
    let end_at = len - 22;
    let end = read_at(file, len, end_at, 22)?.ok_or_else(|| cut("its end record"))?;
    if u32_at(&end, 0) != 0x0605_4b50 || u16_at(&end, 20) != 0 {
        // Tell a comment apart from other damage where the looser search can find the record.
        return match declared_entries(file, len) {
            Ok(_) => fault(Rule::ArchiveComment, "the archive carries a comment".into()),
            Err(_) => match read_at(file, len, 0, 4)? {
                Some(sig) if sig == [0x50, 0x4b, 0x03, 0x04] => {
                    fault(Rule::EndRecord, "the end record is missing, damaged or followed by other bytes".into())
                }
                _ => fault(Rule::NotZip, "the file is not a ZIP archive".into()),
            },
        };
    }
    let (disk, cd_disk, here, count) = (u16_at(&end, 4), u16_at(&end, 6), u16_at(&end, 8), u16_at(&end, 10));
    let (cd_size, cd_at) = (u32_at(&end, 12) as u64, u32_at(&end, 16) as u64);
    if disk != 0 || cd_disk != 0 || here != count || count == 0xFFFF || cd_size == 0xFFFF_FFFF || cd_at == 0xFFFF_FFFF {
        return fault(Rule::EndRecord, "the end record is split over disks or is zip64".into());
    }
    if count as u64 > limits.max_entries {
        return fault(Rule::EntryCount, format!("the archive has more than {} entries, the limit for a project", limits.max_entries));
    }
    if cd_at.checked_add(cd_size) != Some(end_at) {
        return fault(Rule::StrayBytes, "the directory does not end where the end record starts".into());
    }
    // The entries, from byte 0.
    struct Local {
        at: u64,
        head: [u8; 26],
        name: Vec<u8>,
    }
    let mut locals: Vec<Local> = Vec::with_capacity(count as usize);
    let mut pos = 0u64;
    for i in 0..count {
        let h = match read_at(file, len, pos, 30)? {
            Some(h) if u32_at(&h, 0) == 0x0403_4b50 => h,
            _ if i == 0 => return fault(Rule::FirstEntryOffset, "the first entry does not start at byte 0".into()),
            _ => return fault(Rule::StrayBytes, format!("no entry starts at byte {pos}, where the one before ends")),
        };
        let (flags, method) = (u16_at(&h, 6), u16_at(&h, 8));
        let (packed, unpacked) = (u32_at(&h, 18) as u64, u32_at(&h, 22) as u64);
        let (name_len, extra_len) = (u16_at(&h, 26) as usize, u16_at(&h, 28));
        // Flag bit 11 (the name is UTF-8) is the only one allowed.
        let plain = flags & !0x0800 == 0
            && (method == 0 || method == 8)
            && extra_len == 0
            && (1..=MAX_NAME_BYTES).contains(&name_len)
            && packed != 0xFFFF_FFFF
            && unpacked != 0xFFFF_FFFF
            && (method != 0 || packed == unpacked);
        if !plain {
            return fault(Rule::EntryForm, format!("the entry at byte {pos} is not in the plain form"));
        }
        let name = read_at(file, len, pos + 30, name_len)?.ok_or_else(|| cut("an entry name"))?;
        let next = pos + 30 + name_len as u64 + packed;
        if next > cd_at {
            return fault(Rule::ClaimedSize, format!("the entry at byte {pos} runs past the directory"));
        }
        if i == 0 {
            if name != MIMETYPE_PATH.as_bytes() {
                return fault(Rule::MimetypeNotFirst, "the first entry is not \"mimetype\"".into());
            }
            if method != 0 {
                return fault(Rule::MimetypeNotStored, "\"mimetype\" is packed, not stored".into());
            }
            let body = if packed == MIMETYPE.len() as u64 { read_at(file, len, pos + 30 + name_len as u64, MIMETYPE.len())? } else { None };
            if body.as_deref() != Some(MIMETYPE.as_bytes()) {
                return fault(Rule::MimetypeWrong, "\"mimetype\" does not hold the expected text".into());
            }
        }
        let mut head = [0u8; 26];
        head.copy_from_slice(&h[4..30]);
        locals.push(Local { at: pos, head, name });
        pos = next;
    }
    if pos != cd_at {
        return fault(Rule::StrayBytes, "there are bytes between the last entry and the directory".into());
    }
    // The directory: one record per entry, in the same order, repeating its header.
    let mut names = BTreeSet::new();
    for local in &locals {
        let c = match read_at(file, len, pos, 46)? {
            Some(c) if u32_at(&c, 0) == 0x0201_4b50 => c,
            _ => return fault(Rule::StrayBytes, format!("no directory record starts at byte {pos}")),
        };
        let (name_len, extra_len, comment_len) = (u16_at(&c, 28) as usize, u16_at(&c, 30), u16_at(&c, 32));
        // Bytes 6..32 of a directory record are bytes 4..30 of the entry's own header, apart
        // from the extra length, which is checked to be zero in both.
        let same = c[6..30] == local.head[0..24]
            && name_len == local.name.len()
            && extra_len == 0
            && comment_len == 0
            && u16_at(&c, 34) == 0
            && u32_at(&c, 42) as u64 == local.at;
        if !same {
            return fault(Rule::EntryForm, format!("the directory record at byte {pos} does not match its entry"));
        }
        let name = read_at(file, len, pos + 46, name_len)?.ok_or_else(|| cut("the directory"))?;
        if name != local.name {
            return fault(Rule::EntryForm, format!("the directory record at byte {pos} names another entry"));
        }
        let Ok(name) = String::from_utf8(name) else {
            return fault(Rule::EntryForm, format!("the name at byte {pos} is not UTF-8"));
        };
        if !names.insert(name) {
            return fault(Rule::NameTwice, "the archive stores a name twice".into());
        }
        pos += 46 + name_len as u64;
    }
    if pos != end_at {
        return fault(Rule::StrayBytes, "there are bytes between the directory and the end record".into());
    }
    Ok(names)
}

fn tally_seal_file_id(seal_id: &str) -> String {
    format!("{TALLY_SEAL_ID_PREFIX}{seal_id}")
}

fn seal_id_ok(seal_id: &str) -> bool {
    !seal_id.is_empty() && seal_id.len() <= 64 && seal_id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

/// A seal entry (by id or by folder) must be in the tally module at exactly
/// `tally/seals/<record ID>.json`, with id `tally-seal:<record ID>` and the seal media type.
fn check_seal_entry(module: &str, f: &FileEntry) -> Result<()> {
    let by_id = f.id.strip_prefix(TALLY_SEAL_ID_PREFIX);
    let by_path = f.path.strip_prefix(TALLY_SEAL_DIR);
    if by_id.is_none() && by_path.is_none() {
        return Ok(());
    }
    let ok = module == TALLY_MODULE
        && by_id.is_some_and(|id| seal_id_ok(id) && by_path.and_then(|p| p.strip_suffix(".json")) == Some(id))
        && f.media_type == TALLY_SEAL_MEDIA_TYPE;
    if !ok {
        return fault(Rule::SealEntry, format!("\"{}\" at \"{}\" is not a valid seal file entry", f.id, f.path));
    }
    Ok(())
}

fn check_seal_id(seal_id: &str) -> Result<()> {
    if !seal_id_ok(seal_id) {
        return invalid(format!("\"{seal_id}\" is not a valid seal ID"));
    }
    Ok(())
}

/// Archive paths must be relative, use forward slashes and stay inside the archive.
fn check_path(path: &str) -> Result<()> {
    let bad = path.is_empty()
        || path == MANIFEST_PATH
        || path == MIMETYPE_PATH
        || path.starts_with('/')
        || path.contains('\\')
        || path.contains(':')
        || path.split('/').any(|seg| seg.is_empty() || seg == "." || seg == "..");
    if bad {
        return fault(Rule::BadPath, format!("\"{path}\" is not a valid path inside a project"));
    }
    Ok(())
}

/// The number of entries the archive's end record declares (zip64 included). Reads only the
/// end of the file (at most 64 KiB plus 22 bytes) and, for zip64, two small records.
fn declared_entries(file: &mut File, len: u64) -> Result<u64> {
    let damaged =
        || Error::Refused(Refusal { rule: Rule::EndRecord, detail: "the archive's end record is missing or damaged".into() });
    // The end record is the last 22 bytes plus a comment of up to 65535 bytes.
    let start = len.saturating_sub(22 + 65535);
    let tail = read_at(file, len, start, (len - start) as usize)?.ok_or_else(damaged)?;
    let u32_in = |d: &[u8], i: usize| d.get(i..i + 4).map(|b| u32::from_le_bytes(b.try_into().unwrap()));
    let u64_in = |d: &[u8], i: usize| d.get(i..i + 8).map(|b| u64::from_le_bytes(b.try_into().unwrap()));
    let eocd = (0..=tail.len().saturating_sub(22))
        .rev()
        .find(|&i| {
            // A real end record's comment runs exactly to the end of the file; a signature
            // inside a comment does not, so it is skipped.
            let comment = tail.get(i + 20..i + 22).map(|b| u16::from_le_bytes([b[0], b[1]]) as usize);
            u32_in(&tail, i) == Some(0x0605_4b50) && comment.is_some() && comment == tail.len().checked_sub(i + 22)
        })
        .ok_or_else(damaged)?;
    let count = tail.get(eocd + 10..eocd + 12).map(|b| u16::from_le_bytes([b[0], b[1]])).ok_or_else(damaged)?;
    if count != 0xFFFF {
        return Ok(count as u64);
    }
    // Zip64: the locator sits just before the end record and points to the zip64 end record.
    let loc_at = (start + eocd as u64).checked_sub(20).ok_or_else(damaged)?;
    let loc = read_at(file, len, loc_at, 20)?.ok_or_else(damaged)?;
    if u32_in(&loc, 0) != Some(0x0706_4b50) {
        return Err(damaged());
    }
    let rec = read_at(file, len, u64_in(&loc, 8).ok_or_else(damaged)?, 56)?.ok_or_else(damaged)?;
    if u32_in(&rec, 0) != Some(0x0606_4b50) {
        return Err(damaged());
    }
    u64_in(&rec, 32).ok_or_else(damaged)
}

/// `n` bytes at `pos`, or `None` if they run past the end of the file.
fn read_at(file: &mut File, len: u64, pos: u64, n: usize) -> Result<Option<Vec<u8>>> {
    if pos.checked_add(n as u64).is_none_or(|end| end > len) {
        return Ok(None);
    }
    file.seek(SeekFrom::Start(pos))?;
    let mut buf = vec![0; n];
    file.read_exact(&mut buf)?;
    Ok(Some(buf))
}

/// The limits for one read and the unpacked bytes still allowed.
struct Budget<'a> {
    limits: &'a Limits,
    archive_len: u64,
    left: u64,
    /// Set when `read_entry` refuses an entry for its ratio.
    over_ratio: bool,
    /// Bytes read from the archive file so far (shared with its `Counted` reader).
    packed_read: Rc<Cell<u64>>,
}

/// A file that counts the bytes read from it, so the ratio guard divides by the packed bytes
/// really consumed, not by the packed size the archive claims.
struct Counted {
    file: File,
    read: Rc<Cell<u64>>,
}

impl Counted {
    fn new(file: File) -> (Self, Rc<Cell<u64>>) {
        let read = Rc::new(Cell::new(0));
        (Counted { file, read: read.clone() }, read)
    }
}

impl Read for Counted {
    fn read(&mut self, buf: &mut [u8]) -> io::Result<usize> {
        let n = self.file.read(buf)?;
        self.read.set(self.read.get() + n as u64);
        Ok(n)
    }
}

impl Seek for Counted {
    fn seek(&mut self, pos: SeekFrom) -> io::Result<u64> {
        self.file.seek(pos)
    }
}

/// Reads one entry, counting the bytes it really unpacks to and the packed bytes it really
/// consumes: the sizes in its headers are never trusted. The ratio is checked as it unpacks,
/// so an entry stops at about 500 times the packed bytes read so far (plus the decoder's
/// read-ahead of a few tens of KiB). Its buffer never grows past the smaller of the entry
/// limit, the bytes left in the total, and the claimed packed size times the ratio limit.
///
/// `exact` is given by the strict read: a second handle on the file, with which a packed
/// entry is refused unless its packed data end exactly where the entry ends (C8).
fn read_entry(zip: &mut ZipArchive<Counted>, name: &str, budget: &mut Budget, exact: Option<&mut File>) -> Result<Vec<u8>> {
    const CHUNK: usize = 64 << 10;
    let limits = budget.limits;
    let mut entry = zip.by_name(name).map_err(|e| match e {
        ZipError::FileNotFound => Error::Refused(Refusal {
            rule: Rule::ListedMissing,
            detail: format!("\"{name}\" is listed but missing from the archive"),
        }),
        e => Error::Zip(e),
    })?;
    let packed = entry.compressed_size();
    let (data_at, deflated) = (entry.data_start(), entry.compression() == CompressionMethod::Deflated);
    // Counted from here: any header bytes the zip crate still reads only make it more lenient.
    let start = budget.packed_read.get();
    if packed > budget.archive_len {
        return fault(Rule::ClaimedSize, format!("\"{name}\" claims to be larger than the whole file"));
    }
    let cap = limits.max_entry_bytes.min(budget.left);
    // The ratio guard refuses past this, so never reserve beyond it either.
    let ratio_cap = packed.saturating_mul(limits.max_ratio).max(limits.ratio_grace_bytes);
    let reserve_cap = cap.min(ratio_cap) as usize;
    let mut buf: Vec<u8> = Vec::new();
    let mut chunk = vec![0u8; CHUNK];
    loop {
        let n = match entry.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => n,
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e.into()),
        };
        let got = (buf.len() + n) as u64;
        if got > cap {
            return if cap == limits.max_entry_bytes {
                fault(Rule::EntrySize, format!("\"{name}\" unpacks to more than {}, the limit for one file", size(cap)))
            } else {
                fault(
                    Rule::TotalSize,
                    format!("the project unpacks to more than {}, the limit for a project", size(limits.max_total_bytes)),
                )
            };
        }
        let consumed = (budget.packed_read.get() - start).min(packed);
        if limits.over_ratio(got, consumed) {
            budget.over_ratio = true;
            return fault(
                Rule::Ratio,
                format!(
                    "\"{name}\" unpacks to more than {} times its packed size, the limit; it may be built to fill memory",
                    limits.max_ratio
                ),
            );
        }
        if buf.len() + n > buf.capacity() {
            // Double as usual, but never reserve past what the limits allow.
            let want = (buf.capacity() * 2).max(CHUNK).min(reserve_cap).max(buf.len() + n);
            buf.reserve_exact(want - buf.len());
        }
        buf.extend_from_slice(&chunk[..n]);
    }
    drop(entry);
    if let (Some(file), true) = (exact, deflated) {
        packed_bytes_all_used(file, name, data_at, packed, buf.len() as u64)?;
    }
    budget.left -= buf.len() as u64;
    Ok(buf)
}

/// Refuses a packed entry whose packed data do not end exactly at the end of the entry
/// (SPEC 1.2, C8): the unpacker stops at the final block, so bytes after it would be in the
/// file, inside an entry, and read by nothing. The entry was unpacked once already and found
/// to be `unpacked` bytes long, so this second pass can never produce more than that; its
/// output is thrown away.
fn packed_bytes_all_used(file: &mut File, name: &str, at: u64, packed: u64, unpacked: u64) -> Result<()> {
    const CHUNK: usize = 64 << 10;
    let bad = || Error::Refused(Refusal { rule: Rule::EntryData, detail: format!("the packed bytes of \"{name}\" do not unpack") });
    file.seek(SeekFrom::Start(at))?;
    let mut inflate = flate2::Decompress::new(false);
    let (mut input, mut output) = (vec![0u8; CHUNK], vec![0u8; CHUNK]);
    let (mut left, mut have, mut pos) = (packed, 0usize, 0usize);
    loop {
        if pos == have && left > 0 {
            have = left.min(CHUNK as u64) as usize;
            file.read_exact(&mut input[..have])?;
            left -= have as u64;
            pos = 0;
        }
        let (in_before, out_before) = (inflate.total_in(), inflate.total_out());
        let status = inflate.decompress(&input[pos..have], &mut output, flate2::FlushDecompress::None).map_err(|_| bad())?;
        pos += (inflate.total_in() - in_before) as usize;
        if inflate.total_out() > unpacked {
            return Err(bad());
        }
        if status == flate2::Status::StreamEnd {
            break;
        }
        if inflate.total_in() == in_before && inflate.total_out() == out_before {
            // Nothing more can be done: the packed data end before their final block.
            return Err(bad());
        }
    }
    if inflate.total_in() != packed {
        return fault(
            Rule::StrayBytes,
            format!("\"{name}\" holds {} bytes after the end of its packed data", packed - inflate.total_in()),
        );
    }
    if inflate.total_out() != unpacked {
        return Err(bad());
    }
    Ok(())
}

/// A byte count in words, e.g. "256 MiB".
fn size(bytes: u64) -> String {
    match bytes {
        b if b >= 1 << 30 && b % (1 << 30) == 0 => format!("{} GiB", b >> 30),
        b if b >= 1 << 20 => format!("{} MiB", b >> 20),
        b if b >= 1 << 10 => format!("{} KiB", b >> 10),
        b => format!("{b} bytes"),
    }
}

fn options(method: CompressionMethod) -> SimpleFileOptions {
    SimpleFileOptions::default().compression_method(method)
}

/// Formats that are already compressed gain nothing from deflate, so they are stored as-is.
fn already_compressed(path: &str) -> bool {
    let ext = path.rsplit('.').next().unwrap_or("").to_ascii_lowercase();
    matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "zip" | "gz")
}

/// Gives the open file `to` the permissions of the regular file at `from`, if there is one, so a replace by
/// rename keeps them (job project-file-2: a project made private with `chmod 600` stayed private only until its
/// first save). Unix only: on Windows a new file takes its folder's access list, which only `ReplaceFileW` would
/// keep (not used yet; see tally/docs/jobs/project-file-2/LOG-writer.md).
pub(crate) fn keep_mode(from: &Path, to: &File) -> io::Result<()> {
    #[cfg(unix)]
    if let Ok(m) = fs::symlink_metadata(from) {
        if m.is_file() {
            to.set_permissions(m.permissions())?;
        }
    }
    #[cfg(not(unix))]
    let _ = (from, to);
    Ok(())
}

/// A new, empty temporary file beside `path` (so a rename stays on one drive), under a name
/// no one can guess (`<name>.<16 hex>.tmp`, from the process's secret hashing keys, the time
/// and the process id), made only if nothing is at that name: never an existing file, never
/// through a link (security review of project-d-3-b, 29 Nov 2026).
pub(crate) fn fresh_temp(path: &Path) -> io::Result<(PathBuf, File)> {
    use std::hash::{BuildHasher, Hasher};
    for _ in 0..16 {
        let mut h = std::collections::hash_map::RandomState::new().build_hasher();
        h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0));
        h.write_u32(std::process::id());
        let mut s = path.as_os_str().to_owned();
        s.push(format!(".{:016x}.tmp", h.finish()));
        let tmp = PathBuf::from(s);
        match fs::OpenOptions::new().read(true).write(true).create_new(true).open(&tmp) {
            Ok(f) => return Ok((tmp, f)),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(io::Error::new(io::ErrorKind::AlreadyExists, "no free name for a temporary file"))
}
