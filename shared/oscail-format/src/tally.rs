//! The Tally project file, `.tally`: one file per project, holding several experiments,
//! inside the `.oscail` container (AGENTS.md rule 10).
//!
//! Built to tally/docs/jobs/file-formats/SPEC.md (called SPEC below). This module judges the
//! bytes of a file; the only file it writes itself is `checks.json`. Every other Tally file
//! is made by the program, handed over as bytes and kept byte for byte.
//!
//! What is judged here, by check of SPEC 3.1:
//!
//! - K1 to K3 and the container part of K4: [`Project::read_strict`];
//! - the Tally part of K4 (media types, ids against paths, the project name), K5, K6, K7, K8;
//! - of K9, only what needs no seal verifier: a seal an experiment names being absent, and
//!   a sealed list against the files it names.
//!
//! Not judged here, and named in [`Report::not_judged`] when the file holds such a part:
//! the seal records themselves (K9), a signature (K10), a trail (K11). Their verifiers are
//! `tally/seal` and `tally/audit`; the caller adds what they find with [`Report::add`].
//! A pack (K12) is not a container and is not read here.
//!
//! A save ([`begin_save`], [`PendingTally::finish`]) records every failure found at open in
//! `checks.json` `failed`; at the next open each record is a failure again, with the rule
//! code [`FROZEN`] (SPEC 3.2, added 29 Nov). Nothing in the project in memory changes
//! unless the save finishes.
//!
//! Every failure carries the check, a fixed rule code that starts with the SPEC section it
//! comes from, and the place it was found (3.1: the whole file, one experiment, one sheet).
//! No text of a failure is for a person: the page translates by code and escapes the rest.
//!
//! Copyright (c) 2026 Daniel Brady. MIT License.

use crate::json::{self, Json, JsonError};
use crate::{seal_id_ok, sha256_file, Check, Error, Limits, PendingSave, Project, Rule, TRAIL};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::fs::{self, File};
use std::io::{self, Read, Seek};
use std::path::{Path, PathBuf};

// ------------------------------------------------------------------ names that never change
// (SPEC 4; AGENTS.md rule 8). tests/tally_names.rs fails if any of them changes.

/// The program's name as written into `written_by.program` (SPEC 1.6.2).
pub const PROGRAM: &str = "Tally";
/// The file extension, without the dot (SPEC 4 item 1).
pub const EXTENSION: &str = "tally";
/// Added to the project file's whole name for the last good save (SPEC 1.1, 4 item 27).
pub const LAST_GOOD_SUFFIX: &str = ".lastgood";
/// The manifest module every Tally file is in (SPEC 4 item 3).
pub const MODULE: &str = "tally";
pub const JSON_MEDIA_TYPE: &str = "application/vnd.oscail.tally+json";
pub const CSV_MEDIA_TYPE: &str = "text/csv";
pub const JSONL_MEDIA_TYPE: &str = "application/jsonl";
pub const SVG_MEDIA_TYPE: &str = "image/svg+xml";
pub const PROJECT_ID: &str = "tally:project";
pub const CHECKS_ID: &str = "tally:checks";
pub const SIGNATURE_ID: &str = "tally:signature";

/// The three numbers this library knows (SPEC 1.9).
pub const LAYOUT: u64 = 1;
pub const NEEDS: u64 = 1;
pub const NEEDS_TO_WRITE: u64 = 1;
/// The highest `version` of `checks.json` this library knows (SPEC 1.6.1).
pub const CHECKS_VERSION: u64 = 1;

/// Every JSON file of the layout is at most this large (SPEC 1.3).
pub const MAX_JSON_BYTES: usize = 8 << 20;
/// Saving refuses a project past these (SPEC 1.3, entry budget).
pub const MAX_EXPERIMENTS: usize = 200;
pub const MAX_SHEETS: usize = 200;
pub const MAX_ENTRIES: usize = 9_000;

/// The `format` word of each kind of JSON file (SPEC 1.6; 4 item 24).
pub mod word {
    pub const CHECKS: &str = "tally-checks";
    pub const PROJECT: &str = "tally-project";
    pub const SOURCE: &str = "tally-source";
    pub const SHEET: &str = "tally-sheet";
    pub const EXPERIMENT: &str = "tally-experiment";
    pub const PLAN: &str = "tally-plan-file";
    pub const LABELS: &str = "tally-labels";
    pub const ANALYSIS: &str = "tally-analysis";
    pub const RESULT: &str = "tally-result";
    pub const FIGURE: &str = "tally-figure";
    pub const REPORT: &str = "tally-report";
    pub const SEALED_LIST: &str = "tally-sealed-list";
}

/// The listed values of SPEC 1.6 (4 item 24: values are only ever added).
pub mod values {
    pub const SOURCE_KIND: &[&str] = &["file", "pasted", "typed", "simulated"];
    pub const EDIT_KIND: &[&str] = &["set", "correct", "restore", "add-row", "add-column"];
    pub const COLUMN_TYPE: &[&str] = &["number", "text", "category", "date"];
    pub const DECIMAL_MARK: &[&str] = &[".", ","];
    pub const WAY_IN: &[&str] = &["design", "analyse", "stats"];
    pub const STATE: &[&str] = &["open", "view-only"];
    pub const COPY_KIND: &[&str] = &["copy", "replication"];
    pub const PLAN_STATUS: &[&str] = &["draft", "written", "sealed"];
    pub const ORGANISM_ROLE: &[&str] = &["given", "measured", "main"];
    pub const ORGANISM_SOURCE: &[&str] = &["own", "shared", "not-known"];
    pub const COLUMN_ROLE: &[&str] = &["measure", "group", "time", "covariate", "identifier", "ignore"];
    pub const LEVEL_KIND: &[&str] = &["unit", "above", "sample", "repeat"];
    pub const UNIT_SET_BY: &[&str] = &["person", "accepted-suggestion", "not-set"];
    pub const VARIES: &[&str] = &["between", "within"];
    pub const COUNTED_BY: &[&str] = &["unit", "rows"];
}

/// Field names a plan's `answers` and `derived` may not hold at any depth (SPEC 1.6.7;
/// the list of tally/seal record.mjs, PERSONAL, compared without regard to case).
pub const PERSONAL_FIELDS: &[&str] = &[
    "name", "names", "fullname", "full_name", "firstname", "first_name", "lastname", "last_name", "surname", "email",
    "e-mail", "orcid", "person", "people", "author", "authors", "user", "username", "user_name", "phone", "telephone",
    "address", "ip", "ipaddress", "ip_address", "hostname", "machine", "computer",
];

/// The fields of one line of `runs.jsonl`, in the order SPEC 1.6.13 gives them. `dataSha`
/// and `planSha` keep the names the page has used since the list of runs began.
pub const RUN_FIELDS: [&str; 11] = ["at", "test", "name", "alpha", "control", "pairs", "p", "shown", "dataSha", "planSha", "reason"];

// ------------------------------------------------------------------ the layout (SPEC 1.3)

/// One place of the layout table of SPEC 1.3. Seals, trails and people files are the
/// container's own three slots and are not listed here.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Slot {
    Project,
    Checks,
    Signature,
    SheetSettings(String),
    Source(String),
    Table(String),
    Shown(String),
    Edits(String),
    Experiment(String),
    Plan(String),
    Labels(String),
    Analysis(String, String),
    Result(String, String),
    FigureRecipe(String, String),
    FigurePicture(String, String),
    Report(String),
    /// Every run of a test in this experiment, one line each, append only (SPEC 1.6.13).
    Runs(String),
    SealedList(String, String),
    SealedLabels(String, String),
    SealedSheet(String, String, String),
}

impl Slot {
    /// The path inside the archive.
    pub fn path(&self) -> String {
        use Slot::*;
        match self {
            Project => "tally/project.json".into(),
            Checks => "tally/checks.json".into(),
            Signature => "tally/signature.json".into(),
            SheetSettings(s) => format!("tally/sheets/{s}.json"),
            Source(s) => format!("tally/raw/{s}/source.json"),
            Table(s) => format!("tally/raw/{s}/table.csv"),
            Shown(s) => format!("tally/raw/{s}/shown.csv"),
            Edits(s) => format!("tally/raw/{s}/edits.jsonl"),
            Experiment(e) => format!("tally/experiments/{e}/experiment.json"),
            Plan(e) => format!("tally/experiments/{e}/plan.json"),
            Labels(e) => format!("tally/experiments/{e}/labels.json"),
            Analysis(e, a) => format!("tally/experiments/{e}/analyses/{a}.json"),
            Result(e, r) => format!("tally/experiments/{e}/results/{r}.json"),
            FigureRecipe(e, f) => format!("tally/experiments/{e}/figures/{f}.json"),
            FigurePicture(e, f) => format!("tally/experiments/{e}/figures/{f}.svg"),
            Report(e) => format!("tally/experiments/{e}/report/report.json"),
            Runs(e) => format!("tally/experiments/{e}/runs.jsonl"),
            SealedList(e, r) => format!("tally/experiments/{e}/sealed/{r}/list.json"),
            SealedLabels(e, r) => format!("tally/experiments/{e}/sealed/{r}/labels.json"),
            SealedSheet(e, r, s) => format!("tally/experiments/{e}/sealed/{r}/sheet-{s}.json"),
        }
    }

    /// The manifest id. Files are referred to by it, never by path.
    pub fn id(&self) -> String {
        use Slot::*;
        match self {
            Project => PROJECT_ID.into(),
            Checks => CHECKS_ID.into(),
            Signature => SIGNATURE_ID.into(),
            SheetSettings(s) => format!("tally:sheet:{s}:settings"),
            Source(s) => format!("tally:sheet:{s}:source"),
            Table(s) => format!("tally:sheet:{s}:table"),
            Shown(s) => format!("tally:sheet:{s}:shown"),
            Edits(s) => format!("tally:sheet:{s}:edits"),
            Experiment(e) => format!("tally:exp:{e}:experiment"),
            Plan(e) => format!("tally:exp:{e}:plan"),
            Labels(e) => format!("tally:exp:{e}:labels"),
            Analysis(e, a) => format!("tally:exp:{e}:analysis:{a}"),
            Result(e, r) => format!("tally:exp:{e}:result:{r}"),
            FigureRecipe(e, f) => format!("tally:exp:{e}:figure:{f}:recipe"),
            FigurePicture(e, f) => format!("tally:exp:{e}:figure:{f}:picture"),
            Report(e) => format!("tally:exp:{e}:report"),
            Runs(e) => format!("tally:exp:{e}:runs"),
            SealedList(e, r) => format!("tally:exp:{e}:sealed:{r}:list"),
            SealedLabels(e, r) => format!("tally:exp:{e}:sealed:{r}:labels"),
            // Written into SPEC 1.3 and 4 item 3 on 29 Nov.
            SealedSheet(e, r, s) => format!("tally:exp:{e}:sealed:{r}:sheet:{s}"),
        }
    }

    /// The one media type allowed at this place (SPEC 1.3).
    pub fn media_type(&self) -> &'static str {
        match self {
            Slot::Table(_) | Slot::Shown(_) => CSV_MEDIA_TYPE,
            Slot::Edits(_) | Slot::Runs(_) => JSONL_MEDIA_TYPE,
            Slot::FigurePicture(..) => SVG_MEDIA_TYPE,
            _ => JSON_MEDIA_TYPE,
        }
    }

    /// The place a path names, if it is one of the table.
    pub fn of_path(path: &str) -> Option<Slot> {
        use Slot::*;
        let parts: Vec<&str> = path.strip_prefix("tally/")?.split('/').collect();
        let uuid = |s: &str| is_uuid(s).then(|| s.to_string());
        let stem = |f: &str, ext: &str| f.strip_suffix(ext).and_then(uuid);
        Some(match parts.as_slice() {
            ["project.json"] => Project,
            ["checks.json"] => Checks,
            ["signature.json"] => Signature,
            ["sheets", f] => SheetSettings(stem(f, ".json")?),
            ["raw", s, "source.json"] => Source(uuid(s)?),
            ["raw", s, "table.csv"] => Table(uuid(s)?),
            ["raw", s, "shown.csv"] => Shown(uuid(s)?),
            ["raw", s, "edits.jsonl"] => Edits(uuid(s)?),
            ["experiments", e, "experiment.json"] => Experiment(uuid(e)?),
            ["experiments", e, "plan.json"] => Plan(uuid(e)?),
            ["experiments", e, "labels.json"] => Labels(uuid(e)?),
            ["experiments", e, "analyses", f] => Analysis(uuid(e)?, stem(f, ".json")?),
            ["experiments", e, "results", f] => Result(uuid(e)?, stem(f, ".json")?),
            ["experiments", e, "figures", f] if f.ends_with(".json") => FigureRecipe(uuid(e)?, stem(f, ".json")?),
            ["experiments", e, "figures", f] => FigurePicture(uuid(e)?, stem(f, ".svg")?),
            ["experiments", e, "report", "report.json"] => Report(uuid(e)?),
            ["experiments", e, "runs.jsonl"] => Runs(uuid(e)?),
            ["experiments", e, "sealed", r, f] if seal_id_ok(r) => {
                let (e, r) = (uuid(e)?, r.to_string());
                match *f {
                    "list.json" => SealedList(e, r),
                    "labels.json" => SealedLabels(e, r),
                    f => SealedSheet(e, r, f.strip_prefix("sheet-").and_then(|f| stem(f, ".json"))?),
                }
            }
            _ => return None,
        })
    }

    /// The place a manifest id names, if it is one of the table.
    pub fn of_id(id: &str) -> Option<Slot> {
        use Slot::*;
        let parts: Vec<&str> = id.split(':').collect();
        let uuid = |s: &str| is_uuid(s).then(|| s.to_string());
        Some(match parts.as_slice() {
            ["tally", "project"] => Project,
            ["tally", "checks"] => Checks,
            ["tally", "signature"] => Signature,
            ["tally", "sheet", s, "settings"] => SheetSettings(uuid(s)?),
            ["tally", "sheet", s, "source"] => Source(uuid(s)?),
            ["tally", "sheet", s, "table"] => Table(uuid(s)?),
            ["tally", "sheet", s, "shown"] => Shown(uuid(s)?),
            ["tally", "sheet", s, "edits"] => Edits(uuid(s)?),
            ["tally", "exp", e, "experiment"] => Experiment(uuid(e)?),
            ["tally", "exp", e, "plan"] => Plan(uuid(e)?),
            ["tally", "exp", e, "labels"] => Labels(uuid(e)?),
            ["tally", "exp", e, "report"] => Report(uuid(e)?),
            ["tally", "exp", e, "runs"] => Runs(uuid(e)?),
            ["tally", "exp", e, "analysis", a] => Analysis(uuid(e)?, uuid(a)?),
            ["tally", "exp", e, "result", r] => Result(uuid(e)?, uuid(r)?),
            ["tally", "exp", e, "figure", f, "recipe"] => FigureRecipe(uuid(e)?, uuid(f)?),
            ["tally", "exp", e, "figure", f, "picture"] => FigurePicture(uuid(e)?, uuid(f)?),
            ["tally", "exp", e, "sealed", r, "list"] if seal_id_ok(r) => SealedList(uuid(e)?, r.to_string()),
            ["tally", "exp", e, "sealed", r, "labels"] if seal_id_ok(r) => SealedLabels(uuid(e)?, r.to_string()),
            ["tally", "exp", e, "sealed", r, "sheet", s] if seal_id_ok(r) => SealedSheet(uuid(e)?, r.to_string(), uuid(s)?),
            _ => return None,
        })
    }
}

/// A random UUID, version 4, lower case, 36 characters (SPEC 1.4).
pub fn is_uuid(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 36
        && b.iter().enumerate().all(|(i, &c)| match i {
            8 | 13 | 18 | 23 => c == b'-',
            14 => c == b'4',
            19 => matches!(c, b'8' | b'9' | b'a' | b'b'),
            _ => c.is_ascii_digit() || (b'a'..=b'f').contains(&c),
        })
}

/// A letter plus a whole number from 1 with at most `digits` digits (SPEC 1.4).
fn numbered(s: &str, letter: u8, digits: usize) -> Option<u32> {
    let d = s.as_bytes().strip_prefix(&[letter])?;
    let ok = (1..=digits).contains(&d.len()) && d[0] != b'0' && d.iter().all(u8::is_ascii_digit);
    if ok {
        s[1..].parse().ok()
    } else {
        None
    }
}

/// A column id, `c1` to `c999999`.
pub fn column_number(s: &str) -> Option<u32> {
    numbered(s, b'c', 6)
}

/// A row id, `r1` to `r99999999`.
pub fn row_number(s: &str) -> Option<u32> {
    numbered(s, b'r', 8)
}

/// SHA-256 as 64 lower-case hexadecimal characters (SPEC, "Fingerprint").
pub fn is_fingerprint(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

/// `YYYY-MM-DD`, a real day (SPEC 1.5 rule 4).
pub fn is_day(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' || !b.iter().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit()) {
        return false;
    }
    let (y, m, d): (u32, u32, u32) = (s[0..4].parse().unwrap(), s[5..7].parse().unwrap(), s[8..10].parse().unwrap());
    let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
    let last = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => 28 + leap as u32,
        _ => return false,
    };
    (1..=last).contains(&d)
}

/// `YYYY-MM-DDThh:mm:ssZ` (UTC), a real moment (SPEC 1.5 rule 4).
pub fn is_moment(s: &str) -> bool {
    let b = s.as_bytes();
    if b.len() != 20 || !s.is_ascii() || !is_day(&s[0..10]) || b[10] != b'T' || b[13] != b':' || b[16] != b':' || b[19] != b'Z' {
        return false;
    }
    let two = |i: usize| -> Option<u32> { s[i..i + 2].bytes().all(|c| c.is_ascii_digit()).then(|| s[i..i + 2].parse().unwrap()) };
    matches!((two(11), two(14), two(17)), (Some(h), Some(m), Some(sec)) if h < 24 && m < 60 && sec < 60)
}

/// A trail's key ID: `ed25519-` plus 32 lower-case hexadecimal characters (SPEC 1.6.6).
fn is_key_id(s: &str) -> bool {
    TRAIL.name_ok(&format!("{s}.jsonl"))
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

// ------------------------------------------------------------------ the report

/// Where a failure was found, which decides what it makes dead (SPEC 3.1, second table).
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub enum Place {
    /// The container, the manifest, or a file that belongs to no experiment and no sheet.
    File,
    Experiment(String),
    Sheet(String),
}

/// Which sheets a failing data seal puts in doubt (SPEC 3.1 rule 2).
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub enum Doubt {
    None,
    Sheet(String),
    /// The seal's list cannot be trusted: every sheet in the file.
    EverySheet,
}

/// One failed check (SPEC 3.2 point 5: the code, the part of the file, and the expected and
/// found fingerprints where there are any).
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Failure {
    pub check: Check,
    /// A fixed code; it starts with the SPEC section the rule is in.
    pub rule: &'static str,
    pub place: Place,
    /// The manifest id of the file it was found in; empty for the container itself.
    pub file: String,
    pub doubt: Doubt,
    pub expected: Option<String>,
    pub found: Option<String>,
    /// Where inside the file (a field path), for logs. May quote the file: escape before showing.
    pub detail: String,
}

/// The rule code of a failure read back from `checks.json`, where a save recorded it
/// (SPEC 3.2, line added 29 Nov). Its `detail` holds the rule code it was first found under.
pub const FROZEN: &str = "3.2-frozen";

impl Failure {
    /// This failure as it is read back once a save has recorded it in `checks.json`.
    /// A failure that was itself read from there stays as it is.
    pub fn frozen(&self) -> Failure {
        if self.rule == FROZEN {
            return self.clone();
        }
        Failure { rule: FROZEN, detail: self.rule.to_string(), ..self.clone() }
    }

    /// The record of this failure in `checks.json` `failed` (SPEC 1.6.1).
    fn record(&self) -> Json {
        let text = |s: &str| Json::Text(s.to_string());
        let or_null = |s: &Option<String>| s.as_deref().map_or(Json::Null, text);
        let (place, part) = match &self.place {
            Place::File => ("file", Json::Null),
            Place::Experiment(e) => ("experiment", text(e)),
            Place::Sheet(s) => ("sheet", text(s)),
        };
        let doubt = match &self.doubt {
            Doubt::None => Json::Null,
            Doubt::Sheet(s) => text(s),
            Doubt::EverySheet => text(EVERY_SHEET),
        };
        let rule = if self.rule == FROZEN { self.detail.as_str() } else { self.rule };
        let mut o = Obj::new();
        o.insert("check".into(), text(self.check.code()));
        o.insert("rule".into(), text(rule));
        o.insert("place".into(), text(place));
        o.insert("part".into(), part);
        o.insert("file".into(), text(&self.file));
        o.insert("doubt".into(), doubt);
        o.insert("expected".into(), or_null(&self.expected));
        o.insert("found".into(), or_null(&self.found));
        Json::Obj(o)
    }
}

/// `doubt` of a recorded failure whose seal's list cannot be trusted (SPEC 3.1 rule 2).
const EVERY_SHEET: &str = "every-sheet";

/// How much of the file this library may open (SPEC 1.9).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Access {
    /// Opens normally.
    Full,
    /// `needs_to_write` is higher than known: all screens, nothing saved into it.
    LookOnly,
    /// `needs` is higher than known: the sheets' tables and nothing else.
    RawOnly,
}

/// What the checks found in one file.
#[derive(Debug, Clone, PartialEq)]
pub struct Report {
    /// Every failure, sorted. Empty means every check judged here passed.
    pub failures: Vec<Failure>,
    pub access: Access,
    /// Something in the file was read as "made by a newer Tally" (SPEC 1.9); never a failure.
    pub newer: bool,
    /// From `project.json`, where it could be read.
    pub project_id: Option<String>,
    /// Whether `study` is filled (an exported file; SPEC 3.5 "own and shared").
    pub study: Option<bool>,
    /// Experiment ids: those `project.json` lists, in its order, then any other found in the file.
    pub experiments: Vec<String>,
    /// Sheet ids, likewise.
    pub sheets: Vec<String>,
    /// For each experiment whose `experiment.json` could be read, the sheets its `uses` names.
    pub uses: BTreeMap<String, Vec<String>>,
    /// For each such experiment, the record IDs its `seals` names.
    pub seals: BTreeMap<String, Vec<String>>,
    /// For each experiment, the sheets its sealed lists name (SPEC 3.1 rule 3).
    pub sealed_sheets: BTreeMap<String, BTreeSet<String>>,
    /// Checks the file needs that this library does not run; the caller must (K9, K10, K11).
    pub not_judged: Vec<Check>,
    /// The verdict (SPEC 3.1), worked out by [`Report::judge`].
    pub dead_file: bool,
    pub dead_experiments: BTreeSet<String>,
    /// Sheets that failed their own check (K5 to K8).
    pub failed_sheets: BTreeSet<String>,
    /// Sheets in doubt through a failing data seal.
    pub doubt_sheets: BTreeSet<String>,
}

impl Report {
    fn empty() -> Report {
        Report {
            failures: Vec::new(),
            access: Access::Full,
            newer: false,
            project_id: None,
            study: None,
            experiments: Vec::new(),
            sheets: Vec::new(),
            uses: BTreeMap::new(),
            seals: BTreeMap::new(),
            sealed_sheets: BTreeMap::new(),
            not_judged: Vec::new(),
            dead_file: false,
            dead_experiments: BTreeSet::new(),
            failed_sheets: BTreeSet::new(),
            doubt_sheets: BTreeSet::new(),
        }
    }

    /// A report for a file the container refused (K1 to K4): the whole file is dead.
    pub fn refused(rule: Rule, detail: String) -> Report {
        let mut r = Report::empty();
        r.failures.push(Failure {
            check: rule.check(),
            rule: rule.code(),
            place: Place::File,
            file: String::new(),
            doubt: Doubt::None,
            expected: None,
            found: None,
            detail,
        });
        r.dead_file = true;
        r
    }

    /// Adds a failure found by another verifier (a seal, a signature, a trail). Call `judge` after.
    pub fn add(&mut self, failure: Failure) {
        self.failures.push(failure);
        self.failures.sort();
        self.failures.dedup();
    }

    /// Works out what is dead (SPEC 3.1, second table and rules 2 to 5).
    /// `data_seal_passes` names the experiments whose own data seal passed K9 in full, as the
    /// seal verifier found; only those are spared by rule 3. With an empty set none is.
    pub fn judge(&mut self, data_seal_passes: &BTreeSet<String>) {
        self.dead_file = false;
        self.dead_experiments.clear();
        self.failed_sheets.clear();
        self.doubt_sheets.clear();
        for f in &self.failures {
            match &f.place {
                Place::File => self.dead_file = true,
                Place::Experiment(e) => {
                    self.dead_experiments.insert(e.clone());
                }
                Place::Sheet(s) => {
                    self.failed_sheets.insert(s.clone());
                }
            }
            match &f.doubt {
                Doubt::None => {}
                Doubt::Sheet(s) => {
                    self.doubt_sheets.insert(s.clone());
                }
                Doubt::EverySheet => self.doubt_sheets.extend(self.sheets.iter().cloned()),
            }
        }
        // One step, through sheets only (rule 4).
        for (e, sheets) in &self.uses {
            let failed = sheets.iter().any(|s| self.failed_sheets.contains(s));
            let spared = |s: &String| data_seal_passes.contains(e) && self.sealed_sheets.get(e).is_some_and(|l| l.contains(s));
            let doubted = sheets.iter().any(|s| self.doubt_sheets.contains(s) && !spared(s));
            if failed || doubted {
                self.dead_experiments.insert(e.clone());
            }
        }
        // Rule 5: if every experiment is dead, the file is treated as a dead file.
        if !self.experiments.is_empty() && self.experiments.iter().all(|e| self.dead_experiments.contains(e)) {
            self.dead_file = true;
        }
    }

    /// True if nothing failed and nothing is dead.
    pub fn sound(&self) -> bool {
        self.failures.is_empty() && !self.dead_file
    }

    /// The codes of SPEC 3.1 that failed, each once, in order (the `reasons` of 3.4 and 3.5).
    pub fn reasons(&self) -> Vec<&'static str> {
        let set: BTreeSet<Check> = self.failures.iter().map(|f| f.check).collect();
        set.into_iter().map(Check::code).collect()
    }
}

// ------------------------------------------------------------------ checking one document

type Obj = BTreeMap<String, Json>;

/// The failures of one file as it is read, and where they are placed.
struct Doc {
    file: String,
    place: Place,
    doubt: Doubt,
    /// The file's layout is higher than known: an unknown listed value is "newer", not dead.
    newer_layout: bool,
    saw_newer: bool,
    fails: Vec<Failure>,
}

impl Doc {
    fn new(file: &str, place: Place, newer_layout: bool) -> Doc {
        Doc { file: file.to_string(), place, doubt: Doubt::None, newer_layout, saw_newer: false, fails: Vec::new() }
    }

    fn fail(&mut self, check: Check, rule: &'static str, detail: impl Into<String>) {
        self.fail_with(check, rule, detail, None, None);
    }

    fn fail_with(&mut self, check: Check, rule: &'static str, detail: impl Into<String>, expected: Option<String>, found: Option<String>) {
        self.fails.push(Failure {
            check,
            rule,
            place: self.place.clone(),
            file: self.file.clone(),
            doubt: self.doubt.clone(),
            expected,
            found,
            detail: detail.into(),
        });
    }

    /// Parses the bytes as one JSON object under SPEC 1.5 rules 1, 2, 8 and the size of 1.3.
    fn parse(&mut self, bytes: &[u8]) -> Option<Json> {
        match json::parse_object(bytes, MAX_JSON_BYTES) {
            Ok(v) => Some(v),
            Err(e) => {
                let rule = match e {
                    JsonError::TooLarge => "1.3-json-size",
                    JsonError::NotUtf8 => "1.5.1-utf8",
                    JsonError::ByteOrderMark => "1.5.1-byte-order-mark",
                    JsonError::RepeatedField => "1.5.2-repeated-field",
                    JsonError::TooDeep => "1.5.8-depth",
                    JsonError::Syntax => "1.5.1-json",
                    JsonError::NotOneObject => "1.5.1-one-object",
                };
                self.fail(Check::K5, rule, "");
                None
            }
        }
    }

    /// A required field (SPEC 1.5 rule 6).
    fn req<'j>(&mut self, o: &'j Obj, at: &str, field: &str) -> Option<&'j Json> {
        let v = o.get(field);
        if v.is_none() {
            self.fail(Check::K5, "1.5.6-required", format!("{at}{field}"));
        }
        v
    }

    fn typed<'j, T>(&mut self, o: &'j Obj, at: &str, field: &str, get: impl Fn(&'j Json) -> Option<T>) -> Option<T> {
        let v = self.req(o, at, field)?;
        let t = get(v);
        if t.is_none() {
            self.fail(Check::K5, "1.5.6-type", format!("{at}{field}"));
        }
        t
    }

    fn text<'j>(&mut self, o: &'j Obj, at: &str, field: &str) -> Option<&'j str> {
        self.typed(o, at, field, Json::as_text)
    }
    fn num(&mut self, o: &Obj, at: &str, field: &str) -> Option<u64> {
        self.typed(o, at, field, Json::as_u64)
    }
    fn flag(&mut self, o: &Obj, at: &str, field: &str) -> Option<bool> {
        self.typed(o, at, field, Json::as_bool)
    }
    fn obj<'j>(&mut self, o: &'j Obj, at: &str, field: &str) -> Option<&'j Obj> {
        self.typed(o, at, field, Json::as_obj)
    }
    fn list<'j>(&mut self, o: &'j Obj, at: &str, field: &str) -> Option<&'j [Json]> {
        self.typed(o, at, field, Json::as_list)
    }
    /// Text or null: `Some(None)` for null.
    fn text_or_null<'j>(&mut self, o: &'j Obj, at: &str, field: &str) -> Option<Option<&'j str>> {
        self.typed(o, at, field, |v: &'j Json| if v.is_null() { Some(None) } else { v.as_text().map(Some) })
    }
    fn num_or_null(&mut self, o: &Obj, at: &str, field: &str) -> Option<Option<u64>> {
        self.typed(o, at, field, |v: &Json| if v.is_null() { Some(None) } else { v.as_u64().map(Some) })
    }
    fn obj_or_null<'j>(&mut self, o: &'j Obj, at: &str, field: &str) -> Option<Option<&'j Obj>> {
        self.typed(o, at, field, |v: &'j Json| if v.is_null() { Some(None) } else { v.as_obj().map(Some) })
    }
    /// A list whose every element is an object; each comes with its path.
    fn objs<'j>(&mut self, o: &'j Obj, at: &str, field: &str) -> Vec<(String, &'j Obj)> {
        let mut out = Vec::new();
        for (i, v) in self.list(o, at, field).unwrap_or(&[]).iter().enumerate() {
            match v.as_obj() {
                Some(x) => out.push((format!("{at}{field}[{i}]."), x)),
                None => self.fail(Check::K5, "1.5.6-type", format!("{at}{field}[{i}]")),
            }
        }
        out
    }
    /// A list whose every element is text.
    fn texts<'j>(&mut self, o: &'j Obj, at: &str, field: &str) -> Vec<&'j str> {
        let mut out = Vec::new();
        for (i, v) in self.list(o, at, field).unwrap_or(&[]).iter().enumerate() {
            match v.as_text() {
                Some(x) => out.push(x),
                None => self.fail(Check::K5, "1.5.6-type", format!("{at}{field}[{i}]")),
            }
        }
        out
    }
    /// The `format` word.
    fn word(&mut self, o: &Obj, word: &str) {
        if let Some(w) = self.text(o, "", "format") {
            if w != word {
                self.fail(Check::K5, "1.5.6-format-word", "format");
            }
        }
    }
    /// A field whose values are listed (SPEC 1.5 rule 6): unknown is dead in a known layout,
    /// "made by a newer Tally" in a newer one. Returns the value only if it is a known one.
    fn one_of<'j>(&mut self, o: &'j Obj, at: &str, field: &str, known: &[&str]) -> Option<&'j str> {
        let v = self.text(o, at, field)?;
        if known.contains(&v) {
            return Some(v);
        }
        if self.newer_layout {
            self.saw_newer = true;
        } else {
            self.fail(Check::K5, "1.5.6-listed-value", format!("{at}{field}"));
        }
        None
    }
    fn moment(&mut self, o: &Obj, at: &str, field: &str) {
        if let Some(v) = self.text(o, at, field) {
            if !is_moment(v) {
                self.fail(Check::K5, "1.5.4-moment", format!("{at}{field}"));
            }
        }
    }
    fn fingerprint<'j>(&mut self, o: &'j Obj, at: &str, field: &str) -> Option<&'j str> {
        let v = self.text(o, at, field)?;
        if !is_fingerprint(v) {
            self.fail(Check::K5, "1.5.6-fingerprint", format!("{at}{field}"));
            return None;
        }
        Some(v)
    }
    /// An id field that must be a UUID (SPEC 1.4); a wrong form fails K6.
    fn uuid<'j>(&mut self, o: &'j Obj, at: &str, field: &str) -> Option<&'j str> {
        let v = self.text(o, at, field)?;
        if !is_uuid(v) {
            self.fail(Check::K6, "1.4-id-form", format!("{at}{field}"));
            return None;
        }
        Some(v)
    }
    fn column(&mut self, o: &Obj, at: &str, field: &str) -> Option<u32> {
        let v = self.text(o, at, field)?;
        let n = column_number(v);
        if n.is_none() {
            self.fail(Check::K6, "1.4-id-form", format!("{at}{field}"));
        }
        n
    }
    /// The inner `id` must be the last id in the path (SPEC 1.4).
    fn inner_id(&mut self, o: &Obj, expected: &str) {
        if let Some(v) = self.text(o, "", "id") {
            if v != expected {
                self.fail(Check::K6, "1.4-inner-id", "id");
            }
        }
    }
    fn length(&mut self, v: &str, at: &str, min: usize, max: usize) {
        if !(min..=max).contains(&v.chars().count()) {
            self.fail(Check::K5, "1.5.6-length", at);
        }
    }
    /// `runs.jsonl` (SPEC 1.6.13): one JSON object and one line feed per line and no other
    /// byte; the eleven fields on every line, each of its type or, where nothing was
    /// recorded, null. Whether earlier lines are unchanged is judged at each save.
    fn runs(&mut self, bytes: &[u8]) {
        if !bytes.is_empty() && bytes.last() != Some(&b'\n') {
            self.fail(Check::K5, "1.6.13-runs-bytes", "the last line has no line feed");
        }
        let (mut start, mut n) = (0usize, 0u64);
        while let Some(len) = bytes[start..].iter().position(|&c| c == b'\n') {
            let line = &bytes[start..start + len];
            start += len + 1;
            n += 1;
            let at = format!("line {n}: ");
            // The object itself, with nothing before or after it on its line.
            if line.first() != Some(&b'{') || line.last() != Some(&b'}') {
                self.fail(Check::K5, "1.6.13-runs-bytes", format!("{at}not one object and nothing else"));
                continue;
            }
            let before = self.fails.len();
            let Some(v) = self.parse(line) else {
                for f in &mut self.fails[before..] {
                    f.detail = at.clone();
                }
                continue;
            };
            let o = v.as_obj().expect("object");
            self.moment(o, &at, "at");
            if let Some(t) = self.text(o, &at, "test") {
                self.length(t, &format!("{at}test"), 1, 64);
            }
            for field in ["name", "alpha", "control", "p", "shown"] {
                self.text_or_null(o, &at, field);
            }
            self.num_or_null(o, &at, "pairs");
            for field in ["dataSha", "planSha"] {
                if let Some(Some(v)) = self.text_or_null(o, &at, field) {
                    if !is_fingerprint(v) {
                        self.fail(Check::K5, "1.5.6-fingerprint", format!("{at}{field}"));
                    }
                }
            }
            if let Some(Some(r)) = self.text_or_null(o, &at, "reason") {
                self.length(r, &format!("{at}reason"), 0, 500);
            }
        }
    }
    /// `{ file_sha256, at, reasons }` or null (SPEC 1.6.3, 1.6.6, 3.5 rule 6).
    fn recovered_from(&mut self, o: &Obj) {
        if let Some(Some(r)) = self.obj_or_null(o, "", "recovered_from") {
            self.fingerprint(r, "recovered_from.", "file_sha256");
            self.moment(r, "recovered_from.", "at");
            self.texts(r, "recovered_from.", "reasons");
        }
    }
    /// `{ program, version }` (SPEC 1.6.2).
    fn written_by(&mut self, o: &Obj) {
        if let Some(w) = self.obj(o, "", "written_by") {
            self.text(w, "written_by.", "program");
            self.text(w, "written_by.", "version");
        }
    }
    /// `test`: `{ id, source, version }`, three texts (SPEC 1.6.9).
    fn test(&mut self, o: &Obj) {
        if let Some(t) = self.obj(o, "", "test") {
            for f in ["id", "source", "version"] {
                self.text(t, "test.", f);
            }
        }
    }
}

// ------------------------------------------------------------------ the raw data (SPEC 1.6.4)

/// The ids of a `table.csv`.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct TableIds {
    pub columns: Vec<u32>,
    pub rows: HashSet<u32>,
}

/// Reads the ids of a `table.csv` and checks its form (SPEC 1.6.4): UTF-8, commas, quoting as
/// RFC 4180, every line ending in a line feed; row 1 an empty cell then the column ids; each
/// later row a row id then one cell per column; no id twice. The error is a fixed word.
pub fn table_ids(b: &[u8]) -> Result<TableIds, &'static str> {
    if std::str::from_utf8(b).is_err() {
        return Err("not-utf8");
    }
    if b.last() != Some(&b'\n') {
        return Err("last-line");
    }
    let mut t = TableIds::default();
    let (mut i, mut record) = (0usize, 0usize);
    let mut seen_columns = HashSet::new();
    while i < b.len() {
        let mut cells = 0usize;
        loop {
            // One cell. Only ids are kept: every cell of row 1 and the first cell of the others.
            let keep = record == 0 || cells == 0;
            let mut cell: Vec<u8> = Vec::new();
            if b[i] == b'"' {
                i += 1;
                loop {
                    match (b.get(i), b.get(i + 1)) {
                        (Some(b'"'), Some(b'"')) => {
                            if keep {
                                cell.push(b'"');
                            }
                            i += 2;
                        }
                        (Some(b'"'), _) => {
                            i += 1;
                            break;
                        }
                        (Some(c), _) => {
                            if keep {
                                cell.push(*c);
                            }
                            i += 1;
                        }
                        (None, _) => return Err("quote"),
                    }
                }
            } else {
                while i < b.len() && b[i] != b',' && b[i] != b'\n' {
                    if b[i] == b'"' || b[i] == b'\r' {
                        return Err("bare-character");
                    }
                    if keep {
                        cell.push(b[i]);
                    }
                    i += 1;
                }
            }
            let Some(&after) = b.get(i) else { return Err("last-line") };
            if after != b',' && after != b'\n' {
                return Err("quote");
            }
            let cell = std::str::from_utf8(&cell).map_err(|_| "not-utf8")?;
            if record == 0 && cells == 0 {
                if !cell.is_empty() {
                    return Err("first-cell");
                }
            } else if record == 0 {
                let n = column_number(cell).ok_or("column-id")?;
                if !seen_columns.insert(n) {
                    return Err("column-twice");
                }
                t.columns.push(n);
            } else if cells == 0 {
                let n = row_number(cell).ok_or("row-id")?;
                if !t.rows.insert(n) {
                    return Err("row-twice");
                }
            }
            cells += 1;
            i += 1;
            if after == b'\n' {
                break;
            }
        }
        if record > 0 && cells != t.columns.len() + 1 {
            return Err("cell-count");
        }
        record += 1;
    }
    Ok(t)
}

/// What is known about one sheet after its own checks, for the checks that refer to it.
#[derive(Default)]
struct SheetFacts {
    /// The settings file is in the archive.
    settings: bool,
    /// Column ids from every source that could be read (the settings file, the table, the
    /// edit log). `None` if none could, so that references to columns are then not judged.
    columns: Option<BTreeSet<u32>>,
    /// Row ids, if the table is in the file and could be read (with the rows the log adds).
    rows: Option<HashSet<u32>>,
    table_sha: Option<String>,
    /// The end of each line of `edits.jsonl` (one past its line feed), if the log is in the file.
    edit_ends: Option<Vec<usize>>,
}

// ------------------------------------------------------------------ the run

struct Run<'a> {
    p: &'a Project,
    /// id to (path, media type) of every file in module `tally`.
    files: BTreeMap<&'a str, (&'a str, &'a str)>,
    left_out: BTreeSet<String>,
    out: Report,
    project_newer: bool,
    listed_experiments: Vec<String>,
    listed_sheets: Vec<String>,
    sheets: BTreeMap<String, SheetFacts>,
}

/// Checks a project already read by [`Project::read_strict`]: the Tally part of K4, then K5
/// to K8 and the part of K9 that needs no seal verifier. Every check runs on the whole file
/// and every failure is recorded (SPEC 3.1 rule 5). The verdict is worked out with no
/// experiment's data seal taken as passing; call [`Report::judge`] again once a verifier has.
pub fn check(project: &Project) -> Report {
    let mut run = Run {
        p: project,
        files: BTreeMap::new(),
        left_out: BTreeSet::new(),
        out: Report::empty(),
        project_newer: false,
        listed_experiments: Vec::new(),
        listed_sheets: Vec::new(),
        sheets: BTreeMap::new(),
    };
    for m in project.manifest.modules.iter().filter(|m| m.module == MODULE) {
        for f in &m.files {
            run.files.insert(&f.id, (&f.path, &f.media_type));
        }
    }
    run.manifest_rules();
    run.project_file();
    run.gather();
    run.checks_file();
    for s in run.out.sheets.clone() {
        run.sheet(&s);
    }
    if run.out.access != Access::RawOnly {
        for e in run.out.experiments.clone() {
            run.experiment(&e);
        }
        run.project_references();
    }
    let has = |prefix: &str| run.files.keys().any(|id| id.starts_with(prefix));
    let mut not_judged = Vec::new();
    if has("tally-seal:") {
        not_judged.push(Check::K9);
    }
    if run.files.contains_key(SIGNATURE_ID) {
        not_judged.push(Check::K10);
    }
    if has("tally-trail:") {
        not_judged.push(Check::K11);
    }
    let mut out = run.out;
    out.not_judged = not_judged;
    out.failures.sort();
    out.failures.dedup();
    out.judge(&BTreeSet::new());
    out
}

/// The experiment or sheet a path belongs to, by its folder (SPEC 3.1: "a failure is placed
/// by the file it is found in").
fn place_of_path(path: &str) -> Place {
    let parts: Vec<&str> = path.split('/').collect();
    match parts.as_slice() {
        ["tally", "experiments", e, _, ..] if is_uuid(e) => Place::Experiment(e.to_string()),
        ["tally", "raw", s, _, ..] if is_uuid(s) => Place::Sheet(s.to_string()),
        ["tally", "sheets", f] if f.strip_suffix(".json").is_some_and(is_uuid) => {
            Place::Sheet(f.trim_end_matches(".json").to_string())
        }
        _ => Place::File,
    }
}

/// `{ id, sha256, bytes }` of `checks.json` (SPEC 1.6.1).
fn checks_entry(d: &mut Doc, at: &str, x: &Obj) -> Option<(String, String, u64)> {
    let (id, sha, bytes) = (d.text(x, at, "id"), d.fingerprint(x, at, "sha256"), d.num(x, at, "bytes"));
    Some((id?.to_string(), sha?.to_string(), bytes?))
}

impl<'a> Run<'a> {
    fn bytes(&self, id: &str) -> Option<&'a [u8]> {
        if self.files.contains_key(id) {
            self.p.file(id)
        } else {
            None
        }
    }

    fn absorb(&mut self, doc: Doc) {
        self.out.newer |= doc.saw_newer;
        self.out.failures.extend(doc.fails);
    }

    fn file_fail(&mut self, check: Check, rule: &'static str, file: &str, detail: impl Into<String>) {
        let mut d = Doc::new(file, Place::File, false);
        d.fail(check, rule, detail);
        self.absorb(d);
    }

    /// Where the failures of a file go: its own experiment or sheet; a seal goes to the
    /// experiments that name it, or to the whole file if none does (SPEC 3.1).
    fn places_of(&self, id: &str) -> Vec<Place> {
        if let Some(record) = id.strip_prefix("tally-seal:") {
            let named: Vec<Place> = self
                .out
                .seals
                .iter()
                .filter(|(_, seals)| seals.iter().any(|s| s == record))
                .map(|(e, _)| Place::Experiment(e.clone()))
                .collect();
            return if named.is_empty() { vec![Place::File] } else { named };
        }
        let path = self.files.get(id).map(|f| f.0.to_string()).or_else(|| Slot::of_id(id).map(|s| s.path()));
        vec![path.map_or(Place::File, |p| place_of_path(&p))]
    }

    /// True if a file is in the archive or was left out on purpose (SPEC K6).
    fn present_or_left_out(&self, id: &str) -> bool {
        self.files.contains_key(id) || self.left_out.contains(id)
    }

    /// False only if the sheet's columns are known and this one is not among them.
    fn column_exists(&self, sheet: &str, column: u32) -> bool {
        self.sheets.get(sheet).and_then(|f| f.columns.as_ref()).is_none_or(|c| c.contains(&column))
    }

    /// A field holding a column id of `sheet`: its form, and that the column exists (K6).
    fn column_ref(&self, d: &mut Doc, sheet: &str, x: &Obj, at: &str, field: &str) {
        if let Some(c) = d.column(x, at, field) {
            if !sheet.is_empty() && !self.column_exists(sheet, c) {
                d.fail(Check::K6, "3.1-reference", format!("{at}{field}"));
            }
        }
    }

    // ---- K4, the Tally part (SPEC 1.3, 3.1 K4)

    fn manifest_rules(&mut self) {
        let files: Vec<(&str, &str, &str)> = self.files.iter().map(|(id, (p, m))| (*id, *p, *m)).collect();
        for (id, path, media) in files {
            // The three opaque slots are the container's own (SPEC 1.2, C7).
            if ["tally-seal:", "tally-trail:", "tally-people:"].iter().any(|p| id.starts_with(p)) {
                continue;
            }
            let by_path = Slot::of_path(path);
            // A table path and a table id go together, both ways: files are found by id and
            // failures are placed by path, so the two must name one place.
            if by_path != Slot::of_id(id) {
                self.file_fail(Check::K4, "1.3-id-and-path", id, path);
            }
            if let Some(slot) = &by_path {
                if media != slot.media_type() {
                    self.file_fail(Check::K4, "1.3-media-type", id, path);
                }
            }
            // The withdrawn place of the original spreadsheet is never used (SPEC 1.3, 4 item 9).
            let parts: Vec<&str> = path.split('/').collect();
            if let ["tally", "raw", _, f] = parts.as_slice() {
                if *f == "original" || f.starts_with("original.") {
                    self.file_fail(Check::K4, "1.3-withdrawn-path", id, path);
                }
            }
        }
    }

    // ---- project.json (SPEC 1.6.2, 1.9)

    fn project_file(&mut self) {
        let mut d = Doc::new(PROJECT_ID, Place::File, false);
        let Some(bytes) = self.bytes(PROJECT_ID) else {
            d.fail(Check::K5, "1.3-project-absent", "");
            return self.absorb(d);
        };
        let Some(v) = d.parse(bytes) else { return self.absorb(d) };
        let o = v.as_obj().expect("parse gives an object");
        let (layout, needs, needs_to_write) = (d.num(o, "", "layout"), d.num(o, "", "needs"), d.num(o, "", "needs_to_write"));
        if needs.is_some_and(|n| n > NEEDS) {
            // An older Tally would misread this file: only the raw tables are opened (SPEC 1.9).
            self.out.access = Access::RawOnly;
            self.out.newer = true;
        } else if needs_to_write.is_some_and(|n| n > NEEDS_TO_WRITE) {
            self.out.access = Access::LookOnly;
            self.out.newer = true;
        }
        if layout.is_some_and(|n| n > LAYOUT) {
            self.project_newer = true;
            self.out.newer = true;
        }
        d.newer_layout = self.project_newer;
        // What follows is read in any layout: later layouts only add (SPEC 4 items 4, 24).
        d.word(o, word::PROJECT);
        if let Some(id) = d.uuid(o, "", "id") {
            self.out.project_id = Some(id.to_string());
        }
        for (at, e) in d.objs(o, "", "experiments") {
            if let Some(id) = d.uuid(e, &at, "id") {
                if self.listed_experiments.iter().any(|x| x == id) {
                    d.fail(Check::K6, "1.6.2-listed-twice", format!("{at}id"));
                } else {
                    self.listed_experiments.push(id.to_string());
                }
            }
            d.flag(e, &at, "archived");
        }
        for (i, s) in d.texts(o, "", "sheets").into_iter().enumerate() {
            if !is_uuid(s) {
                d.fail(Check::K6, "1.4-id-form", format!("sheets[{i}]"));
            } else if self.listed_sheets.iter().any(|x| x == s) {
                d.fail(Check::K6, "1.6.2-listed-twice", format!("sheets[{i}]"));
            } else {
                self.listed_sheets.push(s.to_string());
            }
        }
        if let Some(name) = d.text(o, "", "name") {
            d.length(name, "name", 1, 200);
            // K4: the manifest's project name is the project's name.
            if name != self.p.manifest.project_name {
                d.fail(Check::K4, "3.1-project-name", "name");
            }
        }
        if let Some(study) = d.obj_or_null(o, "", "study") {
            self.out.study = Some(study.is_some());
            if let (Some(s), false) = (study, self.out.access == Access::RawOnly) {
                d.text(s, "study.", "title");
                d.text(s, "study.", "version");
                if let Some(c) = d.obj(s, "study.", "credits") {
                    d.req(c, "study.credits.", "authors");
                    d.req(c, "study.credits.", "licence");
                }
                d.flag(s, "study.", "includes_data");
                d.text(s, "study.", "published");
                d.text(s, "study.", "replaces");
            }
        }
        if self.out.access != Access::RawOnly {
            d.written_by(o);
            d.moment(o, "", "created");
        }
        self.absorb(d);
    }

    /// Lists the experiments and sheets, and reads loosely what places a failure:
    /// each experiment's `uses` and `seals`, and `left_out`.
    fn gather(&mut self) {
        let mut experiments = self.listed_experiments.clone();
        let mut sheets = self.listed_sheets.clone();
        for (path, _) in self.files.values() {
            match place_of_path(path) {
                Place::Experiment(e) if !experiments.contains(&e) => experiments.push(e),
                Place::Sheet(s) if !sheets.contains(&s) => sheets.push(s),
                _ => {}
            }
        }
        for e in &experiments {
            let parsed = self.bytes(&Slot::Experiment(e.clone()).id()).and_then(|b| json::parse_object(b, MAX_JSON_BYTES).ok());
            let Some(v) = parsed else { continue };
            let seals = v.get("seals").and_then(Json::as_list).unwrap_or(&[]);
            self.out.seals.insert(e.clone(), seals.iter().filter_map(Json::as_text).map(str::to_string).collect());
            if let Some(uses) = v.get("uses").and_then(Json::as_list) {
                let named = uses.iter().filter_map(|u| u.get("sheet").and_then(Json::as_text)).map(str::to_string).collect();
                self.out.uses.insert(e.clone(), named);
            }
        }
        if let Some(v) = self.bytes(CHECKS_ID).and_then(|b| json::parse_object(b, MAX_JSON_BYTES).ok()) {
            for x in v.get("left_out").and_then(Json::as_list).unwrap_or(&[]) {
                if let Some(id) = x.get("id").and_then(Json::as_text) {
                    self.left_out.insert(id.to_string());
                }
            }
        }
        self.out.experiments = experiments;
        self.out.sheets = sheets;
    }

    // ---- checks.json and K7 (SPEC 1.6.1, 3.1 K7)

    fn checks_file(&mut self) {
        let mut d = Doc::new(CHECKS_ID, Place::File, self.project_newer);
        let Some(bytes) = self.bytes(CHECKS_ID) else {
            d.fail(Check::K7, "3.1-checks-absent", "");
            return self.absorb(d);
        };
        let Some(v) = d.parse(bytes) else { return self.absorb(d) };
        let o = v.as_obj().expect("parse gives an object");
        d.word(o, word::CHECKS);
        if d.num(o, "", "version").is_some_and(|n| n > CHECKS_VERSION) {
            // A higher version in a newer layout is "made by a newer Tally" (SPEC 1.9); the
            // fingerprints below are still checked in full.
            if self.project_newer {
                d.saw_newer = true;
            } else {
                d.fail(Check::K5, "1.5.6-listed-value", "version");
            }
        }
        let mut listed: BTreeMap<String, (String, u64)> = BTreeMap::new();
        let mut last: Option<String> = None;
        for (at, x) in d.objs(o, "", "files") {
            let Some((id, sha, n)) = checks_entry(&mut d, &at, x) else { continue };
            // Sorted by id, so no id twice either.
            if last.as_ref().is_some_and(|l| *l >= id) {
                d.fail(Check::K5, "1.6.1-sorted", format!("{at}id"));
            }
            last = Some(id.clone());
            listed.insert(id, (sha, n));
        }
        let mut left_out = BTreeSet::new();
        for (at, x) in d.objs(o, "", "left_out") {
            if let Some((id, _, _)) = checks_entry(&mut d, &at, x) {
                left_out.insert(id);
            }
        }
        // Failures an earlier save recorded (SPEC 3.2, added 29 Nov): each is a failure of this
        // file again, at the place it was first found, whatever the files say now.
        let mut frozen = Vec::new();
        if o.contains_key("failed") {
            for (at, x) in d.objs(o, "", "failed") {
                let check = d.text(x, &at, "check").and_then(|c| Check::ALL.into_iter().find(|k| k.code() == c));
                let rule = d.text(x, &at, "rule");
                let part = d.text_or_null(x, &at, "part");
                let place = match (d.text(x, &at, "place"), part) {
                    (Some("file"), Some(None)) => Some(Place::File),
                    (Some("experiment"), Some(Some(e))) if is_uuid(e) => Some(Place::Experiment(e.to_string())),
                    (Some("sheet"), Some(Some(s))) if is_uuid(s) => Some(Place::Sheet(s.to_string())),
                    _ => None,
                };
                let doubt = match d.text_or_null(x, &at, "doubt") {
                    Some(None) => Some(Doubt::None),
                    Some(Some(EVERY_SHEET)) => Some(Doubt::EverySheet),
                    Some(Some(s)) if is_uuid(s) => Some(Doubt::Sheet(s.to_string())),
                    _ => None,
                };
                let file = d.text(x, &at, "file");
                let expected = d.text_or_null(x, &at, "expected");
                let found = d.text_or_null(x, &at, "found");
                match (check, rule, place, doubt, file, expected, found) {
                    (Some(check), Some(rule), Some(place), Some(doubt), Some(file), Some(expected), Some(found)) => frozen.push(Failure {
                        check,
                        rule: FROZEN,
                        place,
                        file: file.to_string(),
                        doubt,
                        expected: expected.map(str::to_string),
                        found: found.map(str::to_string),
                        detail: rule.to_string(),
                    }),
                    // A record that cannot be read says a failure was hidden: the whole file.
                    _ => d.fail(Check::K5, "1.6.1-failed", at),
                }
            }
        }
        self.absorb(d);
        self.out.failures.extend(frozen);
        // Every file of the module, except these two, is listed with its size and fingerprint.
        let ids: Vec<&str> = self.files.keys().copied().filter(|id| *id != CHECKS_ID && *id != SIGNATURE_ID).collect();
        for id in ids {
            let bytes = self.p.file(id).unwrap_or(&[]);
            match listed.get(id) {
                None => self.file_fail(Check::K7, "3.1-present-not-listed", id, ""),
                Some((sha, n)) => {
                    let found = sha256_hex(bytes);
                    if *sha != found || *n != bytes.len() as u64 {
                        for place in self.places_of(id) {
                            let mut d = Doc::new(id, place, false);
                            let detail = format!("{n} bytes listed, {} found", bytes.len());
                            d.fail_with(Check::K7, "3.1-fingerprint", detail, Some(sha.clone()), Some(found.clone()));
                            self.absorb(d);
                        }
                    }
                }
            }
            if left_out.contains(id) {
                self.file_fail(Check::K7, "3.1-present-and-left-out", id, "");
            }
        }
        // A file listed as present that is not there (or one of the two that are never
        // listed). A file named in `left_out` instead is never a failed check (SPEC 1.11).
        for id in listed.keys() {
            if !self.files.contains_key(id.as_str()) || id == CHECKS_ID || id == SIGNATURE_ID {
                for place in self.places_of(id) {
                    let mut d = Doc::new(id, place, false);
                    d.fail(Check::K7, "3.1-listed-not-present", "");
                    self.absorb(d);
                }
            }
        }
    }

    // ---- one sheet: settings, source, table, edits (SPEC 1.6.3 to 1.6.5; K5, K6, K8)

    fn sheet(&mut self, s: &str) {
        let place = Place::Sheet(s.to_string());
        let newer = self.project_newer;
        let raw_only = self.out.access == Access::RawOnly;
        let mut facts = SheetFacts::default();
        // Columns the settings file names (with calculated ones), if it reads well.
        let mut settings_columns: Option<BTreeSet<u32>> = None;
        // Columns of the raw data: the table's, then those the edit log adds.
        let mut raw_columns: Option<BTreeSet<u32>> = None;

        // sheets/<sheet-id>.json
        let id = Slot::SheetSettings(s.to_string()).id();
        if let Some(bytes) = self.bytes(&id) {
            facts.settings = true;
            let mut d = Doc::new(&id, place.clone(), newer);
            if let (Some(v), false) = (d.parse(bytes), raw_only) {
                let o = v.as_obj().expect("object");
                d.word(o, word::SHEET);
                d.inner_id(o, s);
                d.text(o, "", "name");
                let mut seen = BTreeSet::new();
                for (at, c) in d.objs(o, "", "columns") {
                    if d.column(c, &at, "id").is_some_and(|n| !seen.insert(n)) {
                        d.fail(Check::K6, "1.6.5-column-twice", format!("{at}id"));
                    }
                    d.text(c, &at, "name");
                    d.text(c, &at, "unit");
                    d.one_of(c, &at, "type", values::COLUMN_TYPE);
                    d.one_of(c, &at, "decimal_mark", values::DECIMAL_MARK);
                    d.text_or_null(c, &at, "date_form");
                    d.texts(c, &at, "missing_codes");
                }
                for (at, c) in d.objs(o, "", "calculated") {
                    // A calculated column's id is from the sheet's own `c` sequence.
                    if d.column(c, &at, "id").is_some_and(|n| !seen.insert(n)) {
                        d.fail(Check::K6, "1.6.5-column-twice", format!("{at}id"));
                    }
                    for f in ["name", "unit", "formula"] {
                        d.text(c, &at, f);
                    }
                    d.num(c, &at, "grammar");
                }
                if d.fails.is_empty() {
                    settings_columns = Some(seen);
                }
            }
            self.absorb(d);
        }

        // raw/<sheet-id>/source.json
        let source_id = Slot::Source(s.to_string()).id();
        let mut source_table_sha: Option<String> = None;
        if let Some(bytes) = self.bytes(&source_id) {
            let mut d = Doc::new(&source_id, place.clone(), newer);
            if let Some(v) = d.parse(bytes) {
                let o = v.as_obj().expect("object");
                d.word(o, word::SOURCE);
                d.inner_id(o, s);
                let kind = d.one_of(o, "", "kind", values::SOURCE_KIND);
                d.moment(o, "", "read_at");
                if let Some(original) = d.obj_or_null(o, "", "original") {
                    // Null unless `kind` is `file` (SPEC 1.6.3).
                    if kind.is_some_and(|k| (k == "file") != original.is_some()) {
                        d.fail(Check::K5, "1.6.3-original", "original");
                    }
                    if let Some(x) = original {
                        d.text(x, "original.", "name");
                        d.num(x, "original.", "bytes");
                        d.text_or_null(x, "original.", "modified");
                        d.fingerprint(x, "original.", "sha256");
                    }
                }
                if let Some(r) = d.obj(o, "", "reader") {
                    d.text(r, "reader.", "name");
                    d.text(r, "reader.", "version");
                    d.obj(r, "reader.", "settings");
                }
                source_table_sha = d.fingerprint(o, "", "table_sha256").map(str::to_string);
                d.recovered_from(o);
            }
            self.absorb(d);
        }

        // raw/<sheet-id>/table.csv (K8)
        let table_id = Slot::Table(s.to_string()).id();
        if let Some(bytes) = self.bytes(&table_id) {
            let mut d = Doc::new(&table_id, place.clone(), false);
            let found = sha256_hex(bytes);
            if let Some(expected) = source_table_sha.as_ref().filter(|e| **e != found) {
                d.fail_with(Check::K8, "1.6.3-table-sha256", "", Some(expected.clone()), Some(found.clone()));
            }
            // The table's fingerprint is held by `source.json`; without it there is none.
            if !self.files.contains_key(source_id.as_str()) {
                d.fail(Check::K8, "1.6.3-source-absent", "");
            }
            facts.table_sha = Some(found);
            match table_ids(bytes) {
                Ok(t) => {
                    raw_columns = Some(t.columns.iter().copied().collect());
                    facts.rows = Some(t.rows);
                }
                Err(why) => d.fail(Check::K8, "1.6.4-table-form", why),
            }
            self.absorb(d);
        }
        let shown_id = Slot::Shown(s.to_string()).id();
        if let Some(Err(why)) = self.bytes(&shown_id).map(table_ids) {
            let mut d = Doc::new(&shown_id, place.clone(), false);
            d.fail(Check::K8, "1.6.4-table-form", why);
            self.absorb(d);
        }

        // raw/<sheet-id>/edits.jsonl (K5 form, K6 ids, K8 chain)
        let id = Slot::Edits(s.to_string()).id();
        if let Some(bytes) = self.bytes(&id) {
            let mut d = Doc::new(&id, place.clone(), newer);
            let mut ends = Vec::new();
            // The fingerprint line n must carry in `prev`; for line 1, the table's.
            let mut prev = source_table_sha.clone();
            let (mut start, mut n) = (0usize, 0u64);
            // No other byte is in the file than each line and its one line feed.
            if !bytes.is_empty() && bytes.last() != Some(&b'\n') {
                d.fail(Check::K5, "1.6.4-edits-bytes", "the last line has no line feed");
            }
            while let Some(len) = bytes[start..].iter().position(|&c| c == b'\n') {
                let line = &bytes[start..start + len];
                start += len + 1;
                ends.push(start);
                n += 1;
                let at = format!("line {n}: ");
                let this = sha256_hex(line);
                let Some(v) = d.parse(line) else {
                    prev = Some(this);
                    continue;
                };
                let o = v.as_obj().expect("object");
                // The bytes are fixed: the object in the seal's canonical form (SPEC 1.6.4).
                if json::canonical(&v).is_some_and(|c| c != line) {
                    d.fail(Check::K5, "1.6.4-edits-bytes", format!("{at}not in canonical form"));
                }
                // 1, 2, 3 and so on, no gaps (K8).
                if d.num(o, &at, "n").is_some_and(|x| x != n) {
                    d.fail(Check::K8, "1.6.4-n", format!("{at}n"));
                }
                if let Some(p) = d.fingerprint(o, &at, "prev") {
                    if prev.as_deref().is_some_and(|expected| expected != p) {
                        d.fail_with(Check::K8, "1.6.4-prev", format!("{at}prev"), prev.clone(), Some(p.to_string()));
                    }
                }
                prev = Some(this);
                d.moment(o, &at, "at");
                let kind = d.one_of(o, &at, "kind", values::EDIT_KIND);
                let value = d.text_or_null(o, &at, "value").flatten();
                let row = d.text_or_null(o, &at, "row").flatten();
                let column = d.text_or_null(o, &at, "column").flatten();
                d.text_or_null(o, &at, "old");
                d.text_or_null(o, &at, "new");
                let reason = d.text_or_null(o, &at, "reason").flatten();
                d.text_or_null(o, &at, "trail_entry");
                if let Some(r) = reason {
                    d.length(r, &format!("{at}reason"), 1, 500);
                }
                match kind {
                    Some("set" | "correct" | "restore") => {
                        if kind != Some("set") && reason.is_none() {
                            d.fail(Check::K5, "1.6.4-reason", format!("{at}reason"));
                        }
                        // The value id names this sheet, and a column and a row that exist by now.
                        let parts: Vec<&str> = value.unwrap_or("").split('/').collect();
                        let ids = match parts.as_slice() {
                            [sheet, c, r] if *sheet == s => column_number(c).zip(row_number(r)),
                            _ => None,
                        };
                        match ids {
                            None => d.fail(Check::K6, "1.4-id-form", format!("{at}value")),
                            Some((c, r)) => {
                                let no_column = raw_columns.as_ref().is_some_and(|cols| !cols.contains(&c));
                                let no_row = facts.rows.as_ref().is_some_and(|rows| !rows.contains(&r));
                                if no_column || no_row {
                                    d.fail(Check::K6, "3.1-reference", format!("{at}value"));
                                }
                            }
                        }
                    }
                    // The new id; a number is never reused in the sheet (SPEC 1.4).
                    Some("add-row") => match row.and_then(row_number) {
                        None => d.fail(Check::K6, "1.4-id-form", format!("{at}row")),
                        Some(r) => {
                            if facts.rows.as_mut().is_some_and(|rows| !rows.insert(r)) {
                                d.fail(Check::K6, "1.4-id-reused", format!("{at}row"));
                            }
                        }
                    },
                    Some("add-column") => match column.and_then(column_number) {
                        None => d.fail(Check::K6, "1.4-id-form", format!("{at}column")),
                        Some(c) => {
                            if raw_columns.as_mut().is_some_and(|cols| !cols.insert(c)) {
                                d.fail(Check::K6, "1.4-id-reused", format!("{at}column"));
                            }
                        }
                    },
                    _ => {}
                }
            }
            facts.edit_ends = Some(ends);
            self.absorb(d);
        }
        // The two files every sheet has are in the file or were left out on purpose (K6;
        // SPEC 3.1, line added 29 Nov). Without this a sheet stripped of its data, used by
        // no sealed experiment, would open as sound.
        for id in [&source_id, &table_id] {
            if !self.present_or_left_out(id) {
                let mut d = Doc::new(id, place.clone(), false);
                d.fail(Check::K6, "3.1-raw-absent", "");
                self.absorb(d);
            }
        }
        facts.columns = match (settings_columns, raw_columns) {
            (None, None) => None,
            (a, b) => Some(a.into_iter().chain(b).flatten().collect()),
        };
        self.sheets.insert(s.to_string(), facts);
    }

    // ---- one experiment (SPEC 1.6.6 to 1.6.12; K5, K6, part of K9)

    fn experiment(&mut self, e: &str) {
        let place = Place::Experiment(e.to_string());
        let mut newer = self.project_newer;
        let mut uses: Vec<String> = Vec::new();
        let mut seals: Vec<String> = Vec::new();
        let mut any_pinned = false;

        // experiment.json
        let id = Slot::Experiment(e.to_string()).id();
        if let Some(bytes) = self.bytes(&id) {
            let mut d = Doc::new(&id, place.clone(), newer);
            if let Some(v) = d.parse(bytes) {
                let o = v.as_obj().expect("object");
                // Each experiment keeps its own layout (SPEC 1.9).
                newer = d.num(o, "", "layout").is_some_and(|n| n > LAYOUT);
                d.newer_layout = newer;
                d.saw_newer |= newer;
                d.word(o, word::EXPERIMENT);
                d.inner_id(o, e);
                d.text(o, "", "name");
                d.one_of(o, "", "way_in", values::WAY_IN);
                d.moment(o, "", "created");
                for (at, u) in d.objs(o, "", "uses") {
                    d.fingerprint(u, &at, "settings_sha256");
                    let table = d.fingerprint(u, &at, "table_sha256");
                    any_pinned |= d.num_or_null(u, &at, "pinned_at").flatten().is_some();
                    let Some(sheet) = d.uuid(u, &at, "sheet") else { continue };
                    if uses.iter().any(|x| x == sheet) {
                        d.fail(Check::K5, "1.6.6-sheet-twice", format!("{at}sheet"));
                        continue;
                    }
                    uses.push(sheet.to_string());
                    match self.sheets.get(sheet) {
                        // The link is to a sheet whose settings file is in this file (K6).
                        Some(f) if f.settings => {
                            // A table is never rewritten, so the two fingerprints state one fact.
                            if let Some((a, b)) = table.zip(f.table_sha.as_ref()).filter(|(a, b)| a != b) {
                                d.fail_with(Check::K5, "1.5.6a-agree", format!("{at}table_sha256"), Some(a.to_string()), Some(b.clone()));
                            }
                        }
                        _ => d.fail(Check::K6, "3.1-reference", format!("{at}sheet")),
                    }
                }
                for (i, s) in d.texts(o, "", "seals").into_iter().enumerate() {
                    if seal_id_ok(s) {
                        seals.push(s.to_string());
                    } else {
                        d.fail(Check::K6, "1.4-id-form", format!("seals[{i}]"));
                    }
                }
                for (i, t) in d.texts(o, "", "trails").into_iter().enumerate() {
                    if !is_key_id(t) {
                        d.fail(Check::K6, "1.4-id-form", format!("trails[{i}]"));
                    }
                }
                let state = d.one_of(o, "", "state", values::STATE);
                // `view-only` with no seal is a disagreement (SPEC 1.5 rule 6a, 1.6.6).
                if state == Some("view-only") && o.get("seals").and_then(Json::as_list).is_some_and(|l| l.is_empty()) {
                    d.fail(Check::K5, "1.5.6a-agree", "state");
                }
                if let Some(Some(c)) = d.obj_or_null(o, "", "copied_from") {
                    let at = "copied_from.";
                    d.one_of(c, at, "kind", values::COPY_KIND);
                    for f in ["project", "experiment", "file_name"] {
                        d.text(c, at, f);
                    }
                    d.fingerprint(c, at, "file_sha256");
                    d.obj_or_null(c, at, "study");
                    d.moment(c, at, "at");
                    if let Some(cite) = d.obj(c, at, "cite") {
                        d.text(cite, "copied_from.cite.", "paper");
                        d.text(cite, "copied_from.cite.", "record");
                    }
                }
                d.recovered_from(o);
            }
            self.absorb(d);
        }

        // plan.json
        let id = Slot::Plan(e.to_string()).id();
        let mut plan_seal: Option<String> = None;
        if let Some(bytes) = self.bytes(&id) {
            let mut d = Doc::new(&id, place.clone(), newer);
            if let Some(v) = d.parse(bytes) {
                let o = v.as_obj().expect("object");
                d.word(o, word::PLAN);
                d.inner_id(o, e);
                if let Some(q) = d.obj(o, "", "question_set") {
                    d.req(q, "question_set.", "id");
                    d.req(q, "question_set.", "version");
                }
                for f in ["answers", "derived"] {
                    if d.obj(o, "", f).is_some() {
                        if let Some(at) = personal_field(&o[f], f) {
                            d.fail(Check::K5, "1.6.7-personal-field", at);
                        }
                    }
                }
                let status = d.one_of(o, "", "status", values::PLAN_STATUS);
                if let Some(Some(day)) = d.text_or_null(o, "", "written_on") {
                    if !is_day(day) {
                        d.fail(Check::K5, "1.5.4-day", "written_on");
                    }
                }
                if let Some(seal) = d.text_or_null(o, "", "seal") {
                    // `sealed` if and only if `seal` is not null (SPEC 1.5 rule 6a, 1.6.7).
                    if status.is_some_and(|s| (s == "sealed") != seal.is_some()) {
                        d.fail(Check::K5, "1.5.6a-agree", "status");
                    }
                    if let Some(s) = seal {
                        if !seal_id_ok(s) {
                            d.fail(Check::K6, "1.4-id-form", "seal");
                        } else if !seals.iter().any(|x| x == s) {
                            // It MUST also be in the experiment's `seals` (K6).
                            d.fail(Check::K6, "3.1-reference", "seal");
                        }
                        plan_seal = Some(s.to_string());
                    }
                }
                if let Some(m) = d.obj(o, "", "main_organism") {
                    let at = "main_organism.";
                    if let Some(Some(pack)) = d.obj_or_null(m, at, "pack") {
                        d.text(pack, "main_organism.pack.", "id");
                        d.text(pack, "main_organism.pack.", "version");
                        d.fingerprint(pack, "main_organism.pack.", "sha256");
                    }
                    d.text_or_null(m, at, "organism");
                    d.obj(m, at, "words_used");
                }
                for (at, x) in d.objs(o, "", "other_organisms") {
                    d.text(x, &at, "organism");
                    d.text(x, &at, "strain");
                    d.one_of(x, &at, "role", values::ORGANISM_ROLE);
                    d.one_of(x, &at, "source", values::ORGANISM_SOURCE);
                }
            }
            self.absorb(d);
        }

        // labels.json: roles, the experimental unit and nesting (SPEC 1.6.8)
        let id = Slot::Labels(e.to_string()).id();
        if let Some(bytes) = self.bytes(&id) {
            let mut d = Doc::new(&id, place.clone(), newer);
            if let Some(v) = d.parse(bytes) {
                let o = v.as_obj().expect("object");
                d.word(o, word::LABELS);
                d.inner_id(o, e);
                let mut seen = BTreeSet::new();
                for (at, b) in d.objs(o, "", "by_sheet") {
                    let sheet = d.uuid(b, &at, "sheet").unwrap_or("");
                    if !sheet.is_empty() {
                        if !seen.insert(sheet.to_string()) {
                            d.fail(Check::K5, "1.6.8-by-sheet", format!("{at}sheet"));
                        }
                        // Every sheet id in the labels is a sheet the experiment uses (K6).
                        if !uses.iter().any(|x| x == sheet) {
                            d.fail(Check::K6, "3.1-reference", format!("{at}sheet"));
                        }
                    }
                    for (at, r) in d.objs(b, &at, "roles") {
                        self.column_ref(&mut d, sheet, r, &at, "column");
                        d.one_of(r, &at, "role", values::COLUMN_ROLE);
                    }
                    // The nesting, outermost first.
                    let mut keys: Vec<&str> = Vec::new();
                    let mut kinds: Vec<Option<&str>> = Vec::new();
                    for (at, l) in d.objs(b, &at, "levels") {
                        if let Some(k) = d.text(l, &at, "key") {
                            if keys.contains(&k) {
                                d.fail(Check::K5, "1.6.8-level-key", format!("{at}key"));
                            }
                            keys.push(k);
                        }
                        for (i, c) in d.texts(l, &at, "columns").into_iter().enumerate() {
                            match column_number(c) {
                                None => d.fail(Check::K6, "1.4-id-form", format!("{at}columns[{i}]")),
                                Some(n) if !sheet.is_empty() && !self.column_exists(sheet, n) => {
                                    d.fail(Check::K6, "3.1-reference", format!("{at}columns[{i}]"))
                                }
                                _ => {}
                            }
                        }
                        d.text(l, &at, "word");
                        kinds.push(d.one_of(l, &at, "kind", values::LEVEL_KIND));
                    }
                    let set_by = d.one_of(b, &at, "unit_set_by", values::UNIT_SET_BY);
                    // The experimental unit is stated once, as at most one level of kind `unit`:
                    // set, exactly one, every level before it `above`, every level after it
                    // `sample` or `repeat`; not set, none. Judged only when every kind is known.
                    if let (Some(set_by), true) = (set_by, kinds.iter().all(Option::is_some)) {
                        let kinds: Vec<&str> = kinds.iter().flatten().copied().collect();
                        let units: Vec<usize> = (0..kinds.len()).filter(|&i| kinds[i] == "unit").collect();
                        let ok = if set_by == "not-set" {
                            units.is_empty()
                        } else {
                            units.len() == 1
                                && kinds[..units[0]].iter().all(|k| *k == "above")
                                && kinds[units[0] + 1..].iter().all(|k| *k == "sample" || *k == "repeat")
                        };
                        if !ok {
                            d.fail(Check::K5, "1.6.8-unit", format!("{at}levels"));
                        }
                    }
                    for (at, t) in d.objs(b, &at, "treatments") {
                        self.column_ref(&mut d, sheet, t, &at, "column");
                        // The level the treatment was given to is a level of this entry (K6).
                        if d.text(t, &at, "given_to").is_some_and(|g| !keys.contains(&g)) {
                            d.fail(Check::K6, "3.1-reference", format!("{at}given_to"));
                        }
                        d.one_of(t, &at, "varies", values::VARIES);
                    }
                }
                // One entry per sheet the experiment uses.
                if let Some(missing) = uses.iter().find(|u| !seen.contains(*u)) {
                    d.fail(Check::K5, "1.6.8-by-sheet", format!("no entry for sheet {missing}"));
                }
                for (at, x) in d.objs(o, "", "exclusions") {
                    if let Some(r) = d.text(x, &at, "reason") {
                        d.length(r, &format!("{at}reason"), 1, 500);
                    }
                    d.moment(x, &at, "at");
                    d.text_or_null(x, &at, "trail_entry");
                    let Some(target) = d.text(x, &at, "target") else { continue };
                    // A value id, or a whole row as `<sheet-id>/<row id>`.
                    let parts: Vec<&str> = target.split('/').collect();
                    let ids = match parts.as_slice() {
                        [s, c, r] if is_uuid(s) => column_number(c).zip(row_number(r)).map(|(c, r)| (*s, Some(c), r)),
                        [s, r] if is_uuid(s) => row_number(r).map(|r| (*s, None, r)),
                        _ => None,
                    };
                    let Some((sheet, c, r)) = ids else {
                        d.fail(Check::K6, "1.4-id-form", format!("{at}target"));
                        continue;
                    };
                    let no_row = self.sheets.get(sheet).and_then(|f| f.rows.as_ref()).is_some_and(|rows| !rows.contains(&r));
                    let no_column = c.is_some_and(|c| !self.column_exists(sheet, c));
                    if !uses.iter().any(|x| x == sheet) || no_row || no_column {
                        d.fail(Check::K6, "3.1-reference", format!("{at}target"));
                    }
                }
            }
            self.absorb(d);
        }

        // The other files of the experiment, by the place each path names.
        let mine: Vec<(String, Slot)> = self
            .files
            .iter()
            .filter(|(_, (path, _))| place_of_path(path) == place)
            .filter_map(|(id, (path, _))| Slot::of_path(path).map(|s| (id.to_string(), s)))
            .collect();
        let mut sealed_records: BTreeSet<String> = BTreeSet::new();
        for (id, slot) in &mine {
            let bytes = self.p.file(id).unwrap_or(&[]);
            let mut d = Doc::new(id, place.clone(), newer);
            match slot {
                Slot::Analysis(_, a) => {
                    if let Some(v) = d.parse(bytes) {
                        let o = v.as_obj().expect("object");
                        d.word(o, word::ANALYSIS);
                        d.inner_id(o, a);
                        d.text(o, "", "name");
                        d.test(o);
                        // The one sheet it reads is a sheet the experiment uses (K6).
                        let sheet = d.uuid(o, "", "sheet").unwrap_or("");
                        if !sheet.is_empty() && !uses.iter().any(|x| x == sheet) {
                            d.fail(Check::K6, "3.1-reference", "sheet");
                        }
                        for (at, x) in d.objs(o, "", "inputs") {
                            d.text(x, &at, "role");
                            self.column_ref(&mut d, sheet, x, &at, "column");
                        }
                        d.obj(o, "", "options");
                        d.moment(o, "", "created");
                    }
                }
                Slot::Result(_, r) => {
                    if let Some(v) = d.parse(bytes) {
                        let o = v.as_obj().expect("object");
                        d.word(o, word::RESULT);
                        d.inner_id(o, r);
                        if let Some(a) = d.uuid(o, "", "analysis") {
                            if !self.present_or_left_out(&Slot::Analysis(e.to_string(), a.to_string()).id()) {
                                d.fail(Check::K6, "3.1-reference", "analysis");
                            }
                        }
                        d.moment(o, "", "at");
                        if let Some(x) = d.obj(o, "", "engine") {
                            d.text(x, "engine.", "name");
                            d.text(x, "engine.", "version");
                        }
                        d.written_by(o);
                        d.test(o);
                        d.fingerprint(o, "", "analysis_sha256");
                        d.fingerprint(o, "", "labels_sha256");
                        for (at, u) in d.objs(o, "", "used") {
                            if d.uuid(u, &at, "sheet").is_some_and(|s| !self.sheets.get(s).is_some_and(|f| f.settings)) {
                                d.fail(Check::K6, "3.1-reference", format!("{at}sheet"));
                            }
                            d.fingerprint(u, &at, "table_sha256");
                            d.num(u, &at, "at_edit");
                            d.fingerprint(u, &at, "settings_sha256");
                        }
                        if let Some(n) = d.obj(o, "", "n") {
                            d.one_of(n, "n.", "counted_by", values::COUNTED_BY);
                            for (at, g) in d.objs(n, "n.", "per_group") {
                                for (at, x) in d.objs(g, &at, "group") {
                                    d.column(x, &at, "column");
                                    d.text(x, &at, "value");
                                }
                                d.num(g, &at, "units");
                                d.num(g, &at, "rows");
                            }
                            for (at, l) in d.objs(n, "n.", "per_level") {
                                d.text(l, &at, "level");
                                d.num(l, &at, "members");
                            }
                        }
                        d.texts(o, "", "warnings");
                        d.flag(o, "", "simulated");
                        d.obj(o, "", "values");
                    }
                }
                Slot::FigureRecipe(_, f) => {
                    if let Some(v) = d.parse(bytes) {
                        let o = v.as_obj().expect("object");
                        d.word(o, word::FIGURE);
                        d.inner_id(o, f);
                        if let Some(r) = d.uuid(o, "", "result") {
                            if !self.present_or_left_out(&Slot::Result(e.to_string(), r.to_string()).id()) {
                                d.fail(Check::K6, "3.1-reference", "result");
                            }
                        }
                    }
                }
                Slot::Report(_) => {
                    if let Some(v) = d.parse(bytes) {
                        let o = v.as_obj().expect("object");
                        d.word(o, word::REPORT);
                        d.inner_id(o, e);
                    }
                }
                Slot::Runs(_) => d.runs(bytes),
                // Byte copies: they keep the ids they had and are bound by the list (SPEC 1.4).
                Slot::SealedLabels(..) | Slot::SealedSheet(..) => {
                    d.parse(bytes);
                }
                Slot::SealedList(_, record) => {
                    sealed_records.insert(record.clone());
                    self.sealed_list(&mut d, e, record, bytes);
                }
                _ => {}
            }
            self.absorb(d);
        }

        // A seal an experiment names must be in the file (K9). With the record absent its
        // kind comes from the files around it (SPEC 3.1 rule 1): a plan seal only if the plan
        // names it, there is no `sealed/` folder for it and nothing is pinned; otherwise a
        // data seal whose list cannot be trusted, which puts every sheet in doubt (rule 2).
        for s in &seals {
            let id = format!("tally-seal:{s}");
            if self.files.contains_key(id.as_str()) {
                continue;
            }
            let plan = plan_seal.as_deref() == Some(s.as_str()) && !sealed_records.contains(s) && !any_pinned;
            let mut d = Doc::new(&id, place.clone(), false);
            d.doubt = if plan { Doubt::None } else { Doubt::EverySheet };
            d.fail(Check::K9, "3.1-seal-absent", "");
            self.absorb(d);
        }
    }

    /// `sealed/<record ID>/list.json` against the files it names (SPEC 1.6.12; the part of
    /// K9 that needs no seal verifier). Whether the seal's record holds this list's
    /// fingerprint is the seal verifier's to say.
    fn sealed_list(&mut self, d: &mut Doc, e: &str, record: &str, bytes: &[u8]) {
        // A list that cannot be read cannot be trusted: every sheet is in doubt (rule 2).
        d.doubt = Doubt::EverySheet;
        let Some(v) = d.parse(bytes) else { return };
        let o = v.as_obj().expect("object");
        d.word(o, word::SEALED_LIST);
        d.flag(o, "", "simulated");
        d.flag(o, "", "recovered");
        if d.uuid(o, "", "experiment").is_some_and(|x| x != e) {
            // A list made for another experiment says nothing about this one's sheets.
            d.fail(Check::K9, "1.6.12-experiment", "experiment");
        }
        let labels = d.fingerprint(o, "", "labels_sha256").map(str::to_string);
        let mut entries: Vec<(String, &Obj)> = Vec::new();
        let mut last: Option<&str> = None;
        for (at, x) in d.objs(o, "", "sheets") {
            for f in ["table_sha256", "edits_sha256", "settings_sha256"] {
                d.fingerprint(x, &at, f);
            }
            d.num(x, &at, "at_edit");
            let Some(s) = d.uuid(x, &at, "sheet") else { continue };
            // Sorted by sheet, so no sheet twice either.
            if last.is_some_and(|l| l >= s) {
                d.fail(Check::K5, "1.6.12-sorted", format!("{at}sheet"));
            }
            last = Some(s);
            entries.push((s.to_string(), x));
        }
        if !d.fails.is_empty() {
            return;
        }
        // From here the list reads well. A failure in another file of the seal puts no sheet
        // in doubt; a failure of a sheet's own entry puts that sheet in doubt (rule 2).
        d.doubt = Doubt::None;
        let copy = Slot::SealedLabels(e.to_string(), record.to_string()).id();
        match self.bytes(&copy).map(sha256_hex) {
            Some(found) if Some(&found) == labels.as_ref() => {}
            found => d.fail_with(Check::K9, "1.6.12-labels-copy", "", labels.clone(), found),
        }
        self.out.sealed_sheets.entry(e.to_string()).or_default().extend(entries.iter().map(|(s, _)| s.clone()));
        for (s, x) in entries {
            let text = |f: &str| x[f].as_text().unwrap_or("").to_string();
            d.doubt = Doubt::Sheet(s.clone());
            // The sheet ids in a sealed list are references (K6).
            if !self.sheets.get(&s).is_some_and(|f| f.settings) {
                d.fail(Check::K6, "3.1-reference", format!("sheet {s}"));
                continue;
            }
            let copy = Slot::SealedSheet(e.to_string(), record.to_string(), s.clone()).id();
            match self.bytes(&copy).map(sha256_hex) {
                Some(found) if found == text("settings_sha256") => {}
                found => d.fail_with(Check::K9, "1.6.12-settings-copy", format!("sheet {s}"), Some(text("settings_sha256")), found),
            }
            // The data are checked where present. A sheet whose data were left out of an
            // export is not checked and not in doubt (rule 2); its table is then named in
            // `left_out`, and if it is in neither place the reference fails (K6).
            let (table, edits) = (Slot::Table(s.clone()).id(), Slot::Edits(s.clone()).id());
            match self.bytes(&table).map(sha256_hex) {
                Some(found) if found != text("table_sha256") => {
                    d.fail_with(Check::K9, "1.6.12-table", format!("sheet {s}"), Some(text("table_sha256")), Some(found));
                }
                Some(_) => {}
                None if self.left_out.contains(&table) => continue,
                None => {
                    d.fail(Check::K6, "3.1-reference", format!("table of sheet {s}"));
                    continue;
                }
            }
            // The first `at_edit` lines, line feeds included; for 0, no bytes. A sheet with
            // no log in the file has no lines.
            let at_edit = x["at_edit"].as_u64().unwrap_or(0) as usize;
            let log = self.bytes(&edits).unwrap_or(&[]);
            let none = Vec::new();
            let ends = self.sheets.get(&s).and_then(|f| f.edit_ends.as_ref()).unwrap_or(&none);
            let upto = if at_edit == 0 { Some(0) } else { ends.get(at_edit - 1).copied() };
            let found = upto.map(|n| sha256_hex(&log[..n]));
            if found.as_deref() != Some(text("edits_sha256").as_str()) {
                d.fail_with(Check::K9, "1.6.12-edits", format!("sheet {s}"), Some(text("edits_sha256")), found);
            }
        }
        d.doubt = Doubt::None;
    }

    /// `project.json`'s own references (K6): every experiment and sheet it lists is in the
    /// file, or was left out on purpose. A failure here is in a shared file.
    fn project_references(&mut self) {
        for e in self.listed_experiments.clone() {
            if !self.present_or_left_out(&Slot::Experiment(e.clone()).id()) {
                self.file_fail(Check::K6, "3.1-reference", PROJECT_ID, format!("experiment {e}"));
            }
        }
        for s in self.listed_sheets.clone() {
            if !self.present_or_left_out(&Slot::SheetSettings(s.clone()).id()) {
                self.file_fail(Check::K6, "3.1-reference", PROJECT_ID, format!("sheet {s}"));
            }
        }
    }
}

/// The path of the first field, at any depth, whose name would hold who someone is.
fn personal_field(v: &Json, at: &str) -> Option<String> {
    match v {
        Json::List(l) => l.iter().enumerate().find_map(|(i, x)| personal_field(x, &format!("{at}[{i}]"))),
        Json::Obj(m) => m.iter().find_map(|(k, x)| {
            let here = format!("{at}.{k}");
            if PERSONAL_FIELDS.contains(&k.to_ascii_lowercase().as_str()) {
                Some(here)
            } else {
                personal_field(x, &here)
            }
        }),
        _ => None,
    }
}

// ------------------------------------------------------------------ opening a file

/// What opening a file gave.
#[derive(Debug)]
pub enum Opened {
    /// No ZIP signature: simply not a Tally file. Not dead (SPEC 3.1, "Not dead").
    NotATallyFile,
    /// The container is newer than this program: nothing can be read. Not dead (SPEC 1.9, C4).
    NewerContainer,
    /// The container or the manifest failed (K1 to K4): the whole file is dead and nothing
    /// of it was read (SPEC 3.1). The report holds the one failure, with its rule code.
    /// `file_sha256` is `None` only for a file larger than a project may be: it is refused
    /// on its size, before it is read to be fingerprinted.
    Dead { report: Report, file_sha256: Option<String> },
    /// The container read. `work.at_open()` says what else failed and what is dead; the
    /// caller still owes the checks in its `not_judged` before anything is shown, and hands
    /// what they find to [`Work::found_at_open`].
    Read { work: Work, file_sha256: String },
}

/// A project being worked on, together with what the checks found when it was opened.
/// The two are kept in one value so that a save always knows what was failing at open:
/// a dead experiment's fingerprints are then carried as read, and a save can never turn a
/// dead part into a sound one (SPEC 3.2). A new project starts with nothing failing.
///
/// The limit of this: the bytes are the caller's to change, so a program that copies a dead
/// experiment's bytes into a new project by hand is not stopped here. SPEC 3.2 forbids that
/// copy; the program must not offer it.
#[derive(Debug, Clone, PartialEq)]
pub struct Work {
    pub project: Project,
    at_open: Report,
    /// `checks.json` as it is in the file on disk: as read at open, then as last saved.
    /// `None` for a project never opened or saved. A save answers to these bytes, never to
    /// the copy in `project`, which is the caller's to change.
    checks_on_disk: Option<Vec<u8>>,
    /// The size and fingerprint of every file as it is on disk, likewise.
    on_disk: Prints,
}

/// Manifest id to (path, size, fingerprint).
type Prints = BTreeMap<String, (String, u64, String)>;

fn prints(project: &Project) -> Prints {
    project
        .files()
        .map(|f| {
            let bytes = project.file(&f.id).unwrap_or(&[]);
            (f.id.clone(), (f.path.clone(), bytes.len() as u64, sha256_hex(bytes)))
        })
        .collect()
}

/// The files of one part, as SPEC 3.1 places them: those under an experiment's or a sheet's
/// folder, and for an experiment the seals it named when the file was opened.
fn part<'a>(prints: &'a Prints, at_open: &Report, place: &Place) -> BTreeMap<&'a str, (u64, &'a str)> {
    let seals = match place {
        Place::Experiment(e) => at_open.seals.get(e).map(Vec::as_slice).unwrap_or(&[]),
        _ => &[],
    };
    prints
        .iter()
        .filter(|(id, (path, _, _))| match id.strip_prefix("tally-seal:") {
            Some(record) => seals.iter().any(|s| s == record),
            None => *place != Place::File && place_of_path(path) == *place,
        })
        .map(|(id, (_, n, sha))| (id.as_str(), (*n, sha.as_str())))
        .collect()
}

impl Work {
    /// A new, empty project. Nothing was failing when it was "opened".
    pub fn new(project_name: &str) -> Work {
        Work { project: Project::new(project_name), at_open: Report::empty(), checks_on_disk: None, on_disk: Prints::new() }
    }

    /// What the checks found when the file was opened.
    pub fn at_open(&self) -> &Report {
        &self.at_open
    }

    /// Records what the other verifiers (seals, signature, trail) found when the file was
    /// opened, and works out the verdict again. `data_seal_passes` is as for [`Report::judge`].
    pub fn found_at_open(&mut self, failures: impl IntoIterator<Item = Failure>, data_seal_passes: &BTreeSet<String>) {
        for f in failures {
            self.at_open.add(f);
        }
        self.at_open.judge(data_seal_passes);
    }
}

/// Opens a `.tally` file under checks K1 to K8 and the part of K9 judged here, in that
/// order, before anything from it can be shown (SPEC 3.1). `file_sha256` is the fingerprint
/// of the file as opened (SPEC 3.4, 3.5). An `Err` means the file could not be read from disk.
pub fn open(path: impl AsRef<Path>) -> io::Result<Opened> {
    let path = path.as_ref();
    // Only a plain file is opened: a FIFO would block the open and a device could be read without end. The
    // path is checked before it is opened, and the open handle again.
    if !fs::metadata(path)?.is_file() {
        return Ok(Opened::NotATallyFile);
    }
    let mut file = File::open(path)?;
    let meta = file.metadata()?;
    if !meta.is_file() {
        return Ok(Opened::NotATallyFile);
    }
    let len = meta.len();
    let mut head = Vec::new();
    (&mut file).take(4).read_to_end(&mut head)?;
    if head != b"PK\x03\x04" {
        return Ok(Opened::NotATallyFile);
    }
    // The size first: a file too large to be a project is not read, not even to hash it.
    let max = Limits::DEFAULT.max_archive_bytes();
    if len > max {
        let detail = format!("the file is larger than {}, the limit for a project", crate::size(max));
        return Ok(Opened::Dead { report: Report::refused(Rule::FileSize, detail), file_sha256: None });
    }
    // The fingerprint of the handle already open, read no further than the limit (a file that grew after the
    // size check is then refused by the reader on its size).
    file.seek(io::SeekFrom::Start(0))?;
    let mut hasher = Sha256::new();
    io::copy(&mut (&mut file).take(max + 1), &mut hasher)?;
    let file_sha256 = format!("{:x}", hasher.finalize());
    match Project::read_strict(path, MODULE) {
        Ok(project) => {
            let at_open = check(&project);
            let checks_on_disk = Some(project.file(CHECKS_ID).unwrap_or(&[]).to_vec());
            let on_disk = prints(&project);
            Ok(Opened::Read { work: Work { project, at_open, checks_on_disk, on_disk }, file_sha256 })
        }
        Err(Error::UnsupportedVersion(_)) => Ok(Opened::NewerContainer),
        Err(Error::Refused(r)) => Ok(Opened::Dead { report: Report::refused(r.rule, r.detail), file_sha256: Some(file_sha256) }),
        Err(Error::Io(e)) => Err(e),
        Err(e) => Err(io::Error::other(e.to_string())),
    }
}

// ------------------------------------------------------------------ checks.json (SPEC 1.6.1)

/// A file deliberately absent (an export without data, SPEC 1.11), as it was.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LeftOut {
    pub id: String,
    pub sha256: String,
    pub bytes: u64,
}

fn checks_item(id: &str, sha256: &str, bytes: u64, base: Option<&Obj>) -> Json {
    // Fields this version does not name are kept (SPEC 1.5 rule 6).
    let mut o = base.cloned().unwrap_or_default();
    o.insert("id".into(), Json::Text(id.into()));
    o.insert("sha256".into(), Json::Text(sha256.into()));
    o.insert("bytes".into(), Json::Num(bytes.into()));
    Json::Obj(o)
}

/// Writes `tally/checks.json` into the project from the bytes it holds now: one entry per
/// file of module `tally` except `checks.json` and `signature.json`, sorted by id.
///
/// `at_open` is the report from when the file was opened ([`save`] passes it by itself).
/// For every file of an experiment it found dead, of a seal such an experiment names, and of a sheet that failed or is in
/// doubt, the entry is carried as it was read and never recomputed, so that every failure is
/// found again at the next open (SPEC 3.2, "Saving the file"). Every failure of `at_open` is
/// also recorded in `failed` (SPEC 3.2, added 29 Nov), so that the part stays dead whatever
/// is changed elsewhere in the file. `left_out` replaces the list of files left out; `None`
/// keeps the list as read.
pub fn write_checks(project: &mut Project, at_open: Option<&Report>, left_out: Option<&[LeftOut]>) -> crate::Result<()> {
    let bytes = checks_bytes(project, at_open, left_out, None);
    put_checks(project, bytes)
}

fn put_checks(project: &mut Project, bytes: Vec<u8>) -> crate::Result<()> {
    if project.file(CHECKS_ID).is_some() {
        project.update_file(CHECKS_ID, bytes)
    } else {
        project.add_file(MODULE, CHECKS_ID, &Slot::Checks.path(), JSON_MEDIA_TYPE, bytes)
    }
}

/// The bytes of a new `checks.json` for the project; the project is not changed.
/// `as_read` is `checks.json` as the file on disk has it: the entries carried for a dead
/// part come from there, so that a list the caller rewrote in the project cannot mend one.
fn checks_bytes(project: &Project, at_open: Option<&Report>, left_out: Option<&[LeftOut]>, as_read: Option<&[u8]>) -> Vec<u8> {
    let parse = |b: &[u8]| json::parse_object(b, MAX_JSON_BYTES).ok();
    let entries = |v: &Option<Json>| -> BTreeMap<String, Obj> {
        let list = v.as_ref().and_then(|v| v.get("files")).and_then(Json::as_list).unwrap_or(&[]);
        list.iter().filter_map(|x| Some((x.get("id")?.as_text()?.to_string(), x.as_obj()?.clone()))).collect()
    };
    let old = project.file(CHECKS_ID).and_then(parse);
    let mut top: Obj = old.as_ref().and_then(Json::as_obj).cloned().unwrap_or_default();
    let old_entries = entries(&old);
    let read_entries = match as_read {
        Some(b) => entries(&parse(b)),
        None => old_entries.clone(),
    };
    let carried = |id: &str, path: &str| -> bool {
        let Some(r) = at_open else { return false };
        if let Some(record) = id.strip_prefix("tally-seal:") {
            return r.dead_experiments.iter().any(|e| r.seals.get(e).is_some_and(|s| s.iter().any(|x| x == record)));
        }
        match place_of_path(path) {
            Place::Experiment(e) => r.dead_experiments.contains(&e),
            Place::Sheet(s) => r.failed_sheets.contains(&s) || r.doubt_sheets.contains(&s),
            Place::File => false,
        }
    };
    let mut files: BTreeMap<String, Json> = BTreeMap::new();
    for m in project.manifest.modules.iter().filter(|m| m.module == MODULE) {
        for f in m.files.iter().filter(|f| f.id != CHECKS_ID && f.id != SIGNATURE_ID) {
            if carried(&f.id, &f.path) {
                // Carried as read; a file that had no entry gets none, and fails again.
                if let Some(entry) = read_entries.get(f.id.as_str()) {
                    files.insert(f.id.clone(), Json::Obj(entry.clone()));
                }
            } else {
                let bytes = project.file(&f.id).unwrap_or(&[]);
                let base = old_entries.get(f.id.as_str());
                files.insert(f.id.clone(), checks_item(&f.id, &sha256_hex(bytes), bytes.len() as u64, base));
            }
        }
    }
    top.insert("format".into(), Json::Text(word::CHECKS.into()));
    // The version is never lowered (SPEC 1.9).
    let version = top.get("version").and_then(Json::as_u64).unwrap_or(0).max(CHECKS_VERSION);
    top.insert("version".into(), Json::Num(version.into()));
    top.insert("files".into(), Json::List(files.into_values().collect()));
    match left_out {
        Some(list) => {
            let mut sorted: Vec<&LeftOut> = list.iter().collect();
            sorted.sort_by(|a, b| a.id.cmp(&b.id));
            let items = sorted.into_iter().map(|l| checks_item(&l.id, &l.sha256, l.bytes, None)).collect();
            top.insert("left_out".into(), Json::List(items));
        }
        None => {
            top.entry("left_out".into()).or_insert_with(|| Json::List(Vec::new()));
        }
    }
    // Every failure found at open, recorded (SPEC 3.2 point 5). With no report the list
    // stays as read; with a report and nothing failing there is no list.
    if let Some(r) = at_open {
        let records: BTreeMap<Vec<u8>, Json> = r
            .failures
            .iter()
            .map(|f| {
                let record = f.record();
                (json::to_bytes(&record), record)
            })
            .collect();
        if records.is_empty() {
            top.remove("failed");
        } else {
            top.insert("failed".into(), Json::List(records.into_values().collect()));
        }
    }
    json::to_bytes(&Json::Obj(top))
}

// ------------------------------------------------------------------ saving (SPEC 1.1)

/// The last good save of a project file: its whole name plus `.lastgood` (SPEC 1.1).
pub fn last_good_path(path: impl AsRef<Path>) -> PathBuf {
    let mut s = path.as_ref().as_os_str().to_owned();
    s.push(LAST_GOOD_SUFFIX);
    PathBuf::from(s)
}

/// The files a project export leaves out when "Include the data" is unticked (SPEC 1.11, item 23): the raw data and their
/// history, results, `runs.jsonl`, figure pictures and the report. The rule is here, once, so a page cannot widen it.
pub fn is_data_file(id: &str) -> bool {
    matches!(
        Slot::of_id(id),
        Some(Slot::Source(_) | Slot::Table(_) | Slot::Shown(_) | Slot::Edits(_) | Slot::Result(..) | Slot::FigurePicture(..) | Slot::Report(_) | Slot::Runs(_))
    )
}

/// What an export of one experiment keeps (SPEC 1.11, 2.5, item 23). The rule is a KEEP list: a file not named here is not
/// in the copy. It is here, once, so a page cannot widen it.
///
/// - Kept always: the project and checks files, the experiment's own files (experiment, plan, labels, analyses, figure
///   recipes), its seals and `sealed/` folders, and the settings of the sheets it uses.
/// - Kept only with the data ticked: raw data of the sheets it uses, its results, `runs.jsonl`, figure pictures and report.
///   With `source.json` the original's name is written as empty text (SPEC 1.11).
/// - Dropped without a word: other experiments and everything of theirs, sheets it does not use, seals it does not name,
///   and every people file (names; SPEC 1.11, item 23).
/// - Dropped and named in `left_out` with its fingerprint: the data the tick leaves out; history files (a trail holds
///   values and other experiments' steps, and stubs are not built yet, so no trail travels, ticked or not); a signature (it
///   covers a file this is not); and anything this version does not know.
///
/// `new_project_id` is the new project's id (a UUID version 4 from the caller's random source). The project in `work` is not
/// changed. The copy is saved by [`save`] to the place chosen for the export.
pub fn export_experiment(work: &Work, experiment: &str, include_data: bool, new_project_id: &str) -> crate::Result<Work> {
    let bad = |m: &str| crate::Error::Invalid(m.to_string());
    if !is_uuid(experiment) || !is_uuid(new_project_id) {
        return Err(bad("an id is not a UUID"));
    }
    let src = &work.project;
    let parse = |id: &str| src.file(id).and_then(|b| json::parse_object(b, MAX_JSON_BYTES).ok());
    let exp = parse(&Slot::Experiment(experiment.into()).id()).ok_or_else(|| bad("the experiment is not in the project"))?;
    let seals: BTreeSet<String> = exp.get("seals").and_then(Json::as_list).unwrap_or(&[]).iter().filter_map(Json::as_text).map(str::to_string).collect();
    let used: BTreeSet<String> = exp
        .get("uses")
        .and_then(Json::as_list)
        .unwrap_or(&[])
        .iter()
        .filter_map(|u| u.get("sheet").and_then(Json::as_text))
        .map(str::to_string)
        .collect();
    let title = exp.get("name").and_then(Json::as_text).unwrap_or("").to_string();

    let mut out = work.clone();
    let mut left: Vec<LeftOut> = Vec::new();
    let ids: Vec<String> = src.files().map(|f| f.id.clone()).collect();
    for id in ids {
        if id == PROJECT_ID || id == CHECKS_ID {
            continue;
        }
        // 0 keep, 1 keep with the data tick, 2 drop and say so, 3 drop without a word
        let verdict = match Slot::of_id(&id) {
            Some(Slot::Project | Slot::Checks) => 0,
            Some(Slot::Signature) => 2,
            Some(Slot::SheetSettings(s)) => if used.contains(&s) { 0 } else { 3 },
            Some(Slot::Source(s) | Slot::Table(s) | Slot::Shown(s) | Slot::Edits(s)) => if used.contains(&s) { 1 } else { 3 },
            Some(Slot::Experiment(e) | Slot::Plan(e) | Slot::Labels(e) | Slot::Analysis(e, _) | Slot::FigureRecipe(e, _)) => if e == experiment { 0 } else { 3 },
            Some(Slot::SealedList(e, _) | Slot::SealedLabels(e, _) | Slot::SealedSheet(e, ..)) => if e == experiment { 0 } else { 3 },
            Some(Slot::Result(e, _) | Slot::FigurePicture(e, _) | Slot::Report(e) | Slot::Runs(e)) => if e == experiment { 1 } else { 3 },
            None => match id.strip_prefix("tally-seal:") {
                Some(r) => if seals.contains(r) { 0 } else { 3 },
                None if id.starts_with("tally-people:") => 3,
                None => 2,
            },
        };
        let drop_it = match verdict {
            0 => false,
            1 => !include_data,
            _ => true,
        };
        if !drop_it {
            continue;
        }
        if let Some(bytes) = out.project.remove_file(&id) {
            if verdict == 1 || verdict == 2 {
                left.push(LeftOut { sha256: sha256_hex(&bytes), bytes: bytes.len() as u64, id });
            }
        }
    }
    // the original's name is the person's file name and may hold a name: written as empty text (SPEC 1.11)
    if include_data {
        for s in &used {
            let id = Slot::Source(s.clone()).id();
            let Some(Json::Obj(mut top)) = parse(&id) else { continue };
            if let Some(Json::Obj(o)) = top.get_mut("original") {
                o.insert("name".into(), Json::Text(String::new()));
                out.project.update_file(&id, json::to_bytes(&Json::Obj(top)))?;
            }
        }
    }
    // project.json: a new id, this experiment alone, the sheets it uses, the study block (SPEC 2.5)
    let Some(Json::Obj(mut top)) = parse(PROJECT_ID) else { return Err(bad("project.json cannot be read")) };
    top.insert("id".into(), Json::Text(new_project_id.into()));
    let mut e = BTreeMap::new();
    e.insert("id".to_string(), Json::Text(experiment.into()));
    e.insert("archived".to_string(), Json::Bool(false));
    top.insert("experiments".into(), Json::List(vec![Json::Obj(e)]));
    let kept_sheets: Vec<Json> = top.get("sheets").and_then(Json::as_list).unwrap_or(&[]).iter().filter(|s| s.as_text().is_some_and(|t| used.contains(t))).cloned().collect();
    top.insert("sheets".into(), Json::List(kept_sheets));
    let mut credits = BTreeMap::new();
    credits.insert("authors".to_string(), Json::List(Vec::new()));
    credits.insert("licence".to_string(), Json::Text(String::new()));
    let mut study = BTreeMap::new();
    study.insert("title".to_string(), Json::Text(title));
    study.insert("version".to_string(), Json::Text("1".into()));
    study.insert("credits".to_string(), Json::Obj(credits));
    study.insert("includes_data".to_string(), Json::Bool(include_data));
    study.insert("published".to_string(), Json::Text(String::new()));
    study.insert("replaces".to_string(), Json::Text(String::new()));
    top.insert("study".into(), Json::Obj(study));
    out.project.update_file(PROJECT_ID, json::to_bytes(&Json::Obj(top)))?;
    write_checks(&mut out.project, None, Some(&left))?;
    Ok(out)
}

/// True for a file made by an export with "Include the data" unticked (`study.includes_data` is false): the person is told
/// "Data not included" when it is opened and on its report (SPEC 1.11, 2.5).
pub fn data_not_included(work: &Work) -> bool {
    work.project
        .file(PROJECT_ID)
        .and_then(|b| json::parse_object(b, MAX_JSON_BYTES).ok())
        .and_then(|v| v.get("study").and_then(|s| s.get("includes_data")).and_then(Json::as_bool))
        == Some(false)
}

/// Why nothing was saved. The project file, the last good save and the project in memory
/// are untouched.
#[derive(Debug)]
pub enum SaveError {
    /// Nothing may be written from this file. The code says why: `dead-file` (SPEC 3.2
    /// point 3), `newer-tally` (SPEC 1.9), `over-budget` (SPEC 1.3), `signed` (the file
    /// carries a signature this save would break; SPEC 2.6, 3.2), `dead-changed` (a file of
    /// a dead experiment, of a seal it names, or of a sheet that failed or is in doubt is
    /// not byte for byte as it was read; SPEC 3.2, "Saving the file" and "Removing it"),
    /// `moved` (the caller's check just before the rename failed; [`save_checked`]).
    NotAllowed(&'static str),
    /// Read back before the rename (SPEC 1.1 step 3), the new file would hide or add a
    /// failure: a save can never turn a dead part into a sound one (SPEC 3.2).
    ///
    /// - `new`: failing now and not at open. A changed or dropped earlier line of a
    ///   `runs.jsonl` is reported here too (K8, `1.6.13-append-only`).
    /// - `gone`: found at open, no longer found, in a part whose own files were changed. (A
    ///   failure that is gone only because another part changed is recorded in `checks.json`
    ///   and does not stop a save; SPEC 3.2, added 29 Nov.)
    /// - `moved`: new failures inside an experiment that was dead at open and whose own
    ///   files are byte for byte as read: a reference of it moved because something it
    ///   names was changed elsewhere. They never stop a save by themselves; they are listed
    ///   so that the person can be told which reference moved.
    Check { new: Vec<Failure>, gone: Vec<Failure>, moved: Vec<Failure> },
    /// The container refused the project, or the file read back differs from what was written.
    Container(Error),
}

impl From<Error> for SaveError {
    fn from(e: Error) -> Self {
        SaveError::Container(e)
    }
}

/// A save that has been written under a temporary name and read back, and not yet renamed
/// over the project file (SPEC 1.1 steps 1 and 2). Dropping it removes the temporary file.
#[derive(Debug)]
pub struct PendingTally {
    pending: PendingSave,
    target: PathBuf,
    /// What reading the temporary file back under K1 to K8 found.
    pub report: Report,
    /// The fingerprint of the new file.
    pub file_sha256: String,
    /// `checks.json` as written into the temporary file.
    checks: Vec<u8>,
    /// Every file as written into the temporary file.
    written: Prints,
}

/// What a finished save did.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Saved {
    pub file_sha256: String,
    /// True if the last good save was replaced with the same bytes. False while anything in
    /// the file fails a check (SPEC 1.1 step 5), while a check the file needs was not run on
    /// the new file (a seal, a signature, a trail; see [`PendingTally::finish`]), or if
    /// writing it failed; the person is then told the date of the one that stays.
    pub last_good_replaced: bool,
    /// New failures inside an experiment that was dead at open and is byte for byte as read
    /// (a reference of it moved; see [`SaveError::Check`]). They did not stop the save; the
    /// page can tell the person which reference moved.
    pub moved: Vec<Failure>,
}

/// Steps 1 and 2 of a save (SPEC 1.1): works out `checks.json`, writes the new file under a
/// temporary name beside `path`, and reads it back under the checks judged here.
/// The caller may then run the other verifiers on [`PendingTally::temp_path`] and must call
/// [`PendingTally::finish`].
///
/// Nothing in `work` is changed here, whatever the outcome: the new `checks.json` is made on
/// a copy and reaches `work.project` only when `finish` has renamed the file into place.
pub fn begin_save(work: &Work, path: impl AsRef<Path>) -> Result<PendingTally, SaveError> {
    let path = path.as_ref();
    // From a dead file Tally writes nothing (SPEC 3.2 point 3).
    if work.at_open.dead_file {
        return Err(SaveError::NotAllowed("dead-file"));
    }
    // Nothing is saved into a file a newer Tally must write (SPEC 1.9).
    if work.at_open.access != Access::Full {
        return Err(SaveError::NotAllowed("newer-tally"));
    }
    let checks = checks_bytes(&work.project, Some(&work.at_open), None, work.checks_on_disk.as_deref());
    // A signature is taken over `checks.json` (SPEC 2.6): a save that changes it would
    // leave a signature that no longer holds. The caller removes the signature first.
    // The list is compared with the one in the file on disk; for a project never saved,
    // with the one it holds.
    if work.project.file(SIGNATURE_ID).is_some() {
        let signed_over = work.checks_on_disk.as_deref().or_else(|| work.project.file(CHECKS_ID));
        if signed_over != Some(&checks[..]) {
            return Err(SaveError::NotAllowed("signed"));
        }
    }
    // The entry budget (SPEC 1.3).
    let slots: Vec<Slot> = work.project.files().filter_map(|f| Slot::of_path(&f.path)).collect();
    let experiments = slots.iter().filter(|s| matches!(s, Slot::Experiment(_))).count();
    let sheets = slots.iter().filter(|s| matches!(s, Slot::SheetSettings(_))).count();
    if experiments > MAX_EXPERIMENTS || sheets > MAX_SHEETS || work.project.files().count() + 2 > MAX_ENTRIES {
        return Err(SaveError::NotAllowed("over-budget"));
    }
    // `runs.jsonl` is append only (SPEC 1.6.13): what the file on disk holds must be the
    // first bytes of what is saved now. That holds while the experiment is in the project:
    // an experiment removed whole (no file of it is left) takes its runs with it. A dead
    // experiment cannot be removed (`finish`).
    let mut rewritten = Vec::new();
    for (id, (path, len, sha)) in &work.on_disk {
        let Some(Slot::Runs(e)) = Slot::of_id(id) else { continue };
        let here = Place::Experiment(e.clone());
        if !work.project.files().any(|f| place_of_path(&f.path) == here) {
            continue;
        }
        let start = work.project.file(id).and_then(|b| b.get(..*len as usize)).map(sha256_hex);
        if start.as_ref() != Some(sha) {
            rewritten.push(Failure {
                check: Check::K8,
                rule: "1.6.13-append-only",
                place: Place::Experiment(e),
                file: id.clone(),
                doubt: Doubt::None,
                expected: Some(sha.clone()),
                found: start,
                detail: path.clone(),
            });
        }
    }
    if !rewritten.is_empty() {
        return Err(SaveError::Check { new: rewritten, gone: Vec::new(), moved: Vec::new() });
    }
    // The copy that is written; `work.project` keeps the list it had.
    let mut project = work.project.clone();
    put_checks(&mut project, checks.clone())?;
    let pending = project.write_pending_strict(path, MODULE, &Limits::DEFAULT)?;
    let file_sha256 = sha256_file(pending.temp_path())?;
    let back = Project::read_strict(pending.temp_path(), MODULE)?;
    if back != project {
        return Err(SaveError::Container(Error::Invalid("the file read back differs from the project".into())));
    }
    Ok(PendingTally { pending, target: path.to_path_buf(), report: check(&back), file_sha256, checks, written: prints(&back) })
}

impl PendingTally {
    /// The new file under its temporary name, complete, for the other verifiers.
    pub fn temp_path(&self) -> &Path {
        self.pending.temp_path()
    }

    /// Steps 3 to 5 of a save (SPEC 1.1). `ran` names the checks of [`Report::not_judged`]
    /// whose verifiers the caller has run on the temporary file (K9 seals, K10 signature,
    /// K11 trail), and `found_elsewhere` holds what they found there; what they found at
    /// open is already in `work` ([`Work::found_at_open`]).
    ///
    /// The save is refused if the new file fails a check that was not failing at open, or
    /// if a part that was dead at open is not byte for byte as it was read (see
    /// [`SaveError`]). Otherwise the temporary file is renamed over the project file and
    /// `work.project` is given the new `checks.json`. Then, only if nothing at all fails
    /// and every check the new file needs was run on it (`not_judged` of its report is
    /// empty or wholly named in `ran`), the last good save is replaced with the same bytes,
    /// again through a temporary file and a rename. `work` is for the project `begin_save`
    /// was given, unchanged since.
    pub fn finish(self, work: &mut Work, ran: &[Check], found_elsewhere: &[Failure]) -> Result<Saved, SaveError> {
        self.finish_checked(work, ran, found_elsewhere, || true)
    }

    /// [`finish`](Self::finish), with `still_ok` asked just before the rename and again just before the last good
    /// save is replaced: the caller checks there that the place is still the one it chose (its folder not swapped
    /// for a link meanwhile; job project-file-2). Refused before the rename with `NotAllowed("moved")`, changing
    /// nothing; refused after it, the last good save stays as it was.
    pub fn finish_checked(self, work: &mut Work, ran: &[Check], found_elsewhere: &[Failure], still_ok: impl Fn() -> bool) -> Result<Saved, SaveError> {
        let at_open = &work.at_open;
        let now: BTreeSet<&Failure> = self.report.failures.iter().chain(found_elsewhere).collect();
        let before: BTreeSet<&Failure> = at_open.failures.iter().collect();
        // Every failure found at open is recorded in the new file and comes back from it.
        let recorded: BTreeSet<Failure> = at_open.failures.iter().map(Failure::frozen).collect();
        let unchanged = |place: &Place| part(&work.on_disk, at_open, place) == part(&self.written, at_open, place);
        let (mut new, mut moved, mut gone) = (Vec::new(), Vec::new(), Vec::new());
        for f in now.difference(&before).filter(|f| !recorded.contains(**f)) {
            // A new failure in an experiment that was dead already and is as it was read:
            // a reference of it moved. Nothing becomes dead that was not.
            let in_dead = matches!(&f.place, Place::Experiment(e) if at_open.dead_experiments.contains(e));
            if in_dead && f.doubt == Doubt::None && unchanged(&f.place) {
                moved.push((*f).clone());
            } else {
                new.push((*f).clone());
            }
        }
        for f in before.difference(&now) {
            // Gone because another part changed: it stays on record, and the part stays dead.
            // Gone with its own part changed, or with no record of it: a failure hidden.
            let kept = f.rule != FROZEN && now.contains(&f.frozen()) && unchanged(&f.place);
            if !kept {
                gone.push((*f).clone());
            }
        }
        if !new.is_empty() || !gone.is_empty() {
            // `self` is dropped here: the temporary file is removed.
            return Err(SaveError::Check { new, gone, moved });
        }
        // What was dead at open is written byte for byte as read, and is still there.
        let dead = at_open.dead_experiments.iter().cloned().map(Place::Experiment);
        let sheets = at_open.failed_sheets.iter().chain(&at_open.doubt_sheets).cloned().map(Place::Sheet);
        if dead.chain(sheets).any(|place| !unchanged(&place)) {
            return Err(SaveError::NotAllowed("dead-changed"));
        }
        let nothing_fails = now.is_empty();
        let all_judged = self.report.not_judged.iter().all(|k| ran.contains(k));
        let PendingTally { pending, target, file_sha256, checks, written, .. } = self;
        if !still_ok() {
            return Err(SaveError::NotAllowed("moved"));
        }
        pending.commit()?;
        // The file is in place: from here the project in memory follows it.
        let _ = put_checks(&mut work.project, checks.clone());
        work.checks_on_disk = Some(checks);
        work.on_disk = written;
        let last_good_replaced = nothing_fails && all_judged && still_ok() && replace_last_good(&target, &file_sha256).is_ok();
        Ok(Saved { file_sha256, last_good_replaced, moved })
    }
}

/// A whole save with no other verifier: [`begin_save`] then [`PendingTally::finish`] with
/// no check named as run. If the file holds a seal, a signature or a trail, the last good
/// save is therefore left as it is.
pub fn save(work: &mut Work, path: impl AsRef<Path>) -> Result<Saved, SaveError> {
    begin_save(work, path)?.finish(work, &[], &[])
}

/// [`save`] with `still_ok` asked before the rename and before the last good save (see
/// [`PendingTally::finish_checked`]).
pub fn save_checked(work: &mut Work, path: impl AsRef<Path>, still_ok: impl Fn() -> bool) -> Result<Saved, SaveError> {
    begin_save(work, path)?.finish_checked(work, &[], &[], still_ok)
}

/// Copies the project file to its last good save through a temporary file and a rename,
/// and only if the copy has the expected fingerprint.
fn replace_last_good(path: &Path, sha256: &str) -> crate::Result<()> {
    let last = last_good_path(path);
    // a fresh name, made new (never through a link or into an existing file)
    let (tmp, out) = crate::fresh_temp(&last)?;
    let copied = (|| -> crate::Result<()> {
        let mut out = out;
        io::copy(&mut File::open(path)?, &mut out)?;
        // no more open than the project file it copies
        crate::keep_mode(path, &out)?;
        out.sync_all()?;
        // closed before the rename, which Windows refuses for an open file
        drop(out);
        if sha256_file(&tmp)? != sha256 {
            return Err(Error::Invalid("the copy for the last good save differs".into()));
        }
        fs::rename(&tmp, &last)?;
        Ok(())
    })();
    if copied.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    copied
}
