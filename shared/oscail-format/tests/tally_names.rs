//! Names that can never change once files are public (AGENTS.md rule 8;
//! tally/docs/jobs/file-formats/SPEC.md section 4). This test fails if any of them changes.
//!
//! A name may be ADDED (a new code, a new listed value, a new place): then add it here.
//! A name here must never be edited or removed: files already written use it.

use oscail_format::tally::{self, values, word, Slot};
use oscail_format::{Check, Rule};
use std::collections::BTreeSet;

const E: &str = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const S: &str = "11111111-1111-4111-8111-111111111111";
const X: &str = "cccccccc-cccc-4ccc-accc-cccccccccccc";

#[test]
fn the_program_name_the_extension_and_the_container() {
    // SPEC 4 items 1, 3, 27.
    assert_eq!(tally::PROGRAM, "Tally");
    assert_eq!(tally::EXTENSION, "tally");
    assert_eq!(tally::LAST_GOOD_SUFFIX, ".lastgood");
    assert_eq!(tally::MODULE, "tally");
    assert_eq!(oscail_format::MIMETYPE, "application/x-oscail+zip");
    assert_eq!(oscail_format::MANIFEST_PATH, "manifest.json");
    assert_eq!(oscail_format::FORMAT_VERSION, 1);
}

#[test]
fn the_media_types() {
    // SPEC 1.3.
    assert_eq!(tally::JSON_MEDIA_TYPE, "application/vnd.oscail.tally+json");
    assert_eq!(tally::CSV_MEDIA_TYPE, "text/csv");
    assert_eq!(tally::JSONL_MEDIA_TYPE, "application/jsonl");
    assert_eq!(tally::SVG_MEDIA_TYPE, "image/svg+xml");
    assert_eq!(oscail_format::TALLY_SEAL_MEDIA_TYPE, "application/vnd.oscail.tally-seal+json");
    assert_eq!(oscail_format::TALLY_TRAIL_MEDIA_TYPE, "application/vnd.oscail.tally-trail");
    assert_eq!(oscail_format::TALLY_PEOPLE_MEDIA_TYPE, "application/vnd.oscail.tally-keys+json");
}

#[test]
fn every_path_and_manifest_id_of_the_layout() {
    // SPEC 1.3, 4 items 3 and 4: (place, path, manifest id, media type).
    let (e, s, x, r) = (E.to_string(), S.to_string(), X.to_string(), "R-1".to_string());
    let json = "application/vnd.oscail.tally+json";
    let table: Vec<(Slot, String, String, &str)> = vec![
        (Slot::Project, "tally/project.json".into(), "tally:project".into(), json),
        (Slot::Checks, "tally/checks.json".into(), "tally:checks".into(), json),
        (Slot::Signature, "tally/signature.json".into(), "tally:signature".into(), json),
        (Slot::SheetSettings(s.clone()), format!("tally/sheets/{S}.json"), format!("tally:sheet:{S}:settings"), json),
        (Slot::Source(s.clone()), format!("tally/raw/{S}/source.json"), format!("tally:sheet:{S}:source"), json),
        (Slot::Table(s.clone()), format!("tally/raw/{S}/table.csv"), format!("tally:sheet:{S}:table"), "text/csv"),
        (Slot::Shown(s.clone()), format!("tally/raw/{S}/shown.csv"), format!("tally:sheet:{S}:shown"), "text/csv"),
        (Slot::Edits(s.clone()), format!("tally/raw/{S}/edits.jsonl"), format!("tally:sheet:{S}:edits"), "application/jsonl"),
        (Slot::Experiment(e.clone()), format!("tally/experiments/{E}/experiment.json"), format!("tally:exp:{E}:experiment"), json),
        (Slot::Plan(e.clone()), format!("tally/experiments/{E}/plan.json"), format!("tally:exp:{E}:plan"), json),
        (Slot::Labels(e.clone()), format!("tally/experiments/{E}/labels.json"), format!("tally:exp:{E}:labels"), json),
        (Slot::Analysis(e.clone(), x.clone()), format!("tally/experiments/{E}/analyses/{X}.json"), format!("tally:exp:{E}:analysis:{X}"), json),
        (Slot::Result(e.clone(), x.clone()), format!("tally/experiments/{E}/results/{X}.json"), format!("tally:exp:{E}:result:{X}"), json),
        (Slot::FigureRecipe(e.clone(), x.clone()), format!("tally/experiments/{E}/figures/{X}.json"), format!("tally:exp:{E}:figure:{X}:recipe"), json),
        (Slot::FigurePicture(e.clone(), x.clone()), format!("tally/experiments/{E}/figures/{X}.svg"), format!("tally:exp:{E}:figure:{X}:picture"), "image/svg+xml"),
        (Slot::Report(e.clone()), format!("tally/experiments/{E}/report/report.json"), format!("tally:exp:{E}:report"), json),
        (Slot::SealedList(e.clone(), r.clone()), format!("tally/experiments/{E}/sealed/R-1/list.json"), format!("tally:exp:{E}:sealed:R-1:list"), json),
        (Slot::SealedLabels(e.clone(), r.clone()), format!("tally/experiments/{E}/sealed/R-1/labels.json"), format!("tally:exp:{E}:sealed:R-1:labels"), json),
        (Slot::SealedSheet(e.clone(), r.clone(), s.clone()), format!("tally/experiments/{E}/sealed/R-1/sheet-{S}.json"), format!("tally:exp:{E}:sealed:R-1:sheet:{S}"), json),
    ];
    for (slot, path, id, media) in table {
        assert_eq!(slot.path(), path);
        assert_eq!(slot.id(), id);
        assert_eq!(slot.media_type(), media, "{path}");
        assert_eq!(Slot::of_path(&path), Some(slot.clone()), "{path}");
        assert_eq!(Slot::of_id(&id), Some(slot), "{id}");
    }
    assert_eq!((tally::PROJECT_ID, tally::CHECKS_ID, tally::SIGNATURE_ID), ("tally:project", "tally:checks", "tally:signature"));
    // No Tally id begins with the container's three prefixes (SPEC 1.3).
    for prefix in ["tally-seal:", "tally-trail:", "tally-people:"] {
        assert_eq!(Slot::of_id(&format!("{prefix}x")), None);
    }
    // The container's own three slots (SPEC 1.1, rows 6 and 7).
    let mut p = oscail_format::Project::new("x");
    let key = "ed25519-0123456789abcdef0123456789abcdef";
    p.add_tally_seal("R-1", vec![]).unwrap();
    p.put_tally_trail(&format!("{key}.jsonl"), vec![]).unwrap();
    p.put_tally_people(&format!("{key}.json"), vec![]).unwrap();
    let got: Vec<(String, String)> = p.files().map(|f| (f.id.clone(), f.path.clone())).collect();
    assert_eq!(got, [
        ("tally-seal:R-1".to_string(), "tally/seals/R-1.json".to_string()),
        (format!("tally-trail:{key}.jsonl"), format!("tally/trails/{key}.jsonl")),
        (format!("tally-people:{key}.json"), format!("tally/people/{key}.json")),
    ]);
}

#[test]
fn the_format_words_and_listed_values() {
    // SPEC 1.6; 4 item 24: values are only ever added.
    assert_eq!(
        [word::CHECKS, word::PROJECT, word::SOURCE, word::SHEET, word::EXPERIMENT, word::PLAN, word::LABELS, word::ANALYSIS, word::RESULT, word::FIGURE, word::REPORT, word::SEALED_LIST],
        ["tally-checks", "tally-project", "tally-source", "tally-sheet", "tally-experiment", "tally-plan-file", "tally-labels", "tally-analysis", "tally-result", "tally-figure", "tally-report", "tally-sealed-list"]
    );
    let starts = |now: &[&str], frozen: &[&str]| assert_eq!(&now[..frozen.len()], frozen, "a listed value was changed, removed or moved");
    starts(values::SOURCE_KIND, &["file", "pasted", "typed", "simulated"]);
    starts(values::EDIT_KIND, &["set", "correct", "restore", "add-row", "add-column"]);
    starts(values::COLUMN_TYPE, &["number", "text", "category", "date"]);
    starts(values::DECIMAL_MARK, &[".", ","]);
    starts(values::WAY_IN, &["design", "analyse", "stats"]);
    starts(values::STATE, &["open", "view-only"]);
    starts(values::COPY_KIND, &["copy", "replication"]);
    starts(values::PLAN_STATUS, &["draft", "written", "sealed"]);
    starts(values::ORGANISM_ROLE, &["given", "measured", "main"]);
    starts(values::ORGANISM_SOURCE, &["own", "shared", "not-known"]);
    starts(values::COLUMN_ROLE, &["measure", "group", "time", "covariate", "identifier", "ignore"]);
    starts(values::LEVEL_KIND, &["unit", "above", "sample", "repeat"]);
    starts(values::UNIT_SET_BY, &["person", "accepted-suggestion", "not-set"]);
    starts(values::VARIES, &["between", "within"]);
    starts(values::COUNTED_BY, &["unit", "rows"]);
}

#[test]
fn the_version_numbers_and_limits() {
    // SPEC 1.9: this is layout 1, needs 1, needs_to_write 1. Limits may rise, never fall (2.7).
    assert_eq!((tally::LAYOUT, tally::NEEDS, tally::NEEDS_TO_WRITE, tally::CHECKS_VERSION), (1, 1, 1, 1));
    let (json, experiments, sheets, entries) = (tally::MAX_JSON_BYTES, tally::MAX_EXPERIMENTS, tally::MAX_SHEETS, tally::MAX_ENTRIES);
    assert!(json >= 8 << 20 && experiments >= 200 && sheets >= 200 && entries >= 9_000);
    assert_eq!(oscail_format::json::MAX_DEPTH, 64);
    let l = oscail_format::Limits::DEFAULT;
    assert!(l.max_entries >= 10_000 && l.max_entry_bytes >= 256 << 20 && l.max_total_bytes >= 1 << 30 && l.max_ratio >= 500);
    assert!(tally::MAX_ENTRIES as u64 <= l.max_entries, "the Tally budget stays under the container's limit");
}

#[test]
fn the_check_codes() {
    // SPEC 3.1; 4 item 22: codes may be added, never reused.
    let codes: Vec<&str> = Check::ALL.iter().map(|c| c.code()).collect();
    assert_eq!(codes, ["not-a-container", "over-limit", "entries", "manifest", "file-form", "ids", "fingerprints", "raw-data", "seal", "signature", "trail", "pack"]);
}

#[test]
fn the_container_rule_codes() {
    let now: BTreeSet<&str> = Rule::ALL.iter().map(|r| r.code()).collect();
    let frozen = [
        "not-zip", "end-record", "mimetype-not-first", "mimetype-not-stored", "mimetype-wrong", "first-entry-offset", "stray-bytes",
        "archive-comment", "entry-form", "entry-data", "file-size", "entry-count", "entry-size", "total-size", "ratio", "claimed-size",
        "name-twice", "unlisted-entry", "listed-missing", "manifest-json", "bad-path", "id-twice", "path-twice", "seal-entry",
        "key-named-entry", "bad-link", "other-module", "links-not-empty", "external-not-empty",
    ];
    for code in frozen {
        assert!(now.contains(code), "the rule code \"{code}\" was changed or removed");
    }
}

/// Every rule code the Tally checks can give: a text in src/tally.rs that starts with its
/// SPEC section number.
fn rule_codes_in_source() -> BTreeSet<String> {
    let source = include_str!("../src/tally.rs");
    let mut found = BTreeSet::new();
    for (i, piece) in source.split('"').enumerate() {
        // Odd pieces are inside quotes.
        let code = piece.as_bytes();
        let shaped = i % 2 == 1
            && code.first().is_some_and(u8::is_ascii_digit)
            && piece.contains('-')
            && code.iter().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || *c == b'.' || *c == b'-');
        if shaped {
            found.insert(piece.to_string());
        }
    }
    found
}

#[test]
fn the_tally_rule_codes() {
    let frozen = [
        "1.3-id-and-path", "1.3-json-size", "1.3-media-type", "1.3-project-absent", "1.3-withdrawn-path",
        "1.4-id-form", "1.4-id-reused", "1.4-inner-id",
        "1.5.1-byte-order-mark", "1.5.1-json", "1.5.1-one-object", "1.5.1-utf8", "1.5.2-repeated-field",
        "1.5.4-day", "1.5.4-moment",
        "1.5.6-fingerprint", "1.5.6-format-word", "1.5.6-length", "1.5.6-listed-value", "1.5.6-required", "1.5.6-type", "1.5.6a-agree",
        "1.5.8-depth",
        "1.6.1-sorted", "1.6.2-listed-twice", "1.6.3-original", "1.6.3-source-absent", "1.6.3-table-sha256",
        "1.6.4-edits-bytes", "1.6.4-n", "1.6.4-prev", "1.6.4-reason", "1.6.4-table-form",
        "1.6.5-column-twice", "1.6.6-sheet-twice", "1.6.7-personal-field",
        "1.6.8-by-sheet", "1.6.8-level-key", "1.6.8-unit",
        "1.6.12-edits", "1.6.12-experiment", "1.6.12-labels-copy", "1.6.12-settings-copy", "1.6.12-sorted", "1.6.12-table",
        "3.1-checks-absent", "3.1-fingerprint", "3.1-listed-not-present", "3.1-present-and-left-out", "3.1-present-not-listed",
        "3.1-project-name", "3.1-reference", "3.1-seal-absent",
        // Added in fix round 1 (29 Nov).
        "1.6.13-runs-bytes", "3.1-raw-absent", "1.6.1-failed", "1.6.13-append-only", "3.2-frozen",
    ];
    let now = rule_codes_in_source();
    for code in frozen {
        assert!(now.contains(code), "the rule code \"{code}\" was changed or removed");
    }
    // A new code must be added to the list above, so that it is frozen from its first release.
    let frozen: BTreeSet<String> = frozen.iter().map(|s| s.to_string()).collect();
    let unlisted: Vec<&String> = now.difference(&frozen).collect();
    assert!(unlisted.is_empty(), "new rule codes not yet frozen in this test: {unlisted:?}");
}

#[test]
fn the_save_refusal_codes_and_the_table_error_words() {
    let source = include_str!("../src/tally.rs");
    for code in ["dead-file", "newer-tally", "over-budget", "signed"] {
        assert!(source.contains(&format!("NotAllowed(\"{code}\")")), "{code}");
    }
    for word in ["not-utf8", "last-line", "quote", "bare-character", "first-cell", "column-id", "column-twice", "row-id", "row-twice", "cell-count"] {
        assert!(source.contains(&format!("\"{word}\"")), "{word}");
    }
}

#[test]
fn the_runs_file_of_an_experiment() {
    // Added in fix round 1 (SPEC 1.3, 1.6.13, 4 item 3): every run of a test, append only.
    let slot = Slot::Runs(E.to_string());
    let (path, id) = (format!("tally/experiments/{E}/runs.jsonl"), format!("tally:exp:{E}:runs"));
    assert_eq!(slot.path(), path);
    assert_eq!(slot.id(), id);
    assert_eq!(slot.media_type(), "application/jsonl");
    assert_eq!(Slot::of_path(&path), Some(slot.clone()));
    assert_eq!(Slot::of_id(&id), Some(slot));
    // The eleven field names of one line, in the order SPEC 1.6.13 gives them.
    assert_eq!(tally::RUN_FIELDS, ["at", "test", "name", "alpha", "control", "pairs", "p", "shown", "dataSha", "planSha", "reason"]);
    // The id of a sealed settings copy, written into SPEC 1.3 and 4 in the same round.
    assert_eq!(Slot::SealedSheet(E.to_string(), "R-1".to_string(), S.to_string()).id(), format!("tally:exp:{E}:sealed:R-1:sheet:{S}"));
}

#[test]
fn the_names_added_with_the_record_of_failures() {
    // Fix round 1 (SPEC 1.6.1 `failed`, 3.2): the rule code of a recorded failure, the save
    // refusal for a dead part that was changed, and the words of a record.
    assert_eq!(tally::FROZEN, "3.2-frozen");
    let source = include_str!("../src/tally.rs");
    assert!(source.contains("NotAllowed(\"dead-changed\")"));
    for word in ["failed", "check", "rule", "place", "part", "file", "doubt", "expected", "found", "experiment", "sheet", "every-sheet"] {
        assert!(source.contains(&format!("\"{word}\"")), "{word}");
    }
}
