//! The Tally project file against tally/docs/jobs/file-formats/SPEC.md: checks K4 to K8 and
//! the part of K9 judged in this library, what each failure makes dead (3.1), the version
//! numbers (1.9), and a round trip. Each test names the SPEC rule it holds.

mod common;

use common::fixture::*;
use common::{dir, done};
use oscail_format::tally::{self, check, sha256_hex, Access, Doubt, Failure, Opened, Place, Report, Slot};
use oscail_format::{Check, Project};
use serde_json::{json, Value};
use std::collections::BTreeSet;
use std::fs;

fn has(r: &Report, check: Check, rule: &str) -> bool {
    r.failures.iter().any(|f| f.check == check && f.rule == rule)
}

fn has_in(r: &Report, check: Check, rule: &str, file: &str) -> bool {
    r.failures.iter().any(|f| f.check == check && f.rule == rule && f.file == file)
}

fn show(r: &Report) -> Vec<String> {
    r.failures.iter().map(|f| format!("{} {} {:?} {} [{}]", f.check.code(), f.rule, f.place, f.file, f.detail)).collect()
}

fn dead(r: &Report) -> Vec<&str> {
    r.dead_experiments.iter().map(String::as_str).collect()
}

fn e1() -> Slot {
    Slot::Experiment(E1.into())
}
fn labels1() -> Slot {
    Slot::Labels(E1.into())
}
fn list1() -> Slot {
    Slot::SealedList(E1.into(), SEAL.into())
}

/// Sets or removes the value at a JSON pointer.
fn set(v: &mut Value, pointer: &str, new: Option<Value>) {
    let (parent, key) = pointer.rsplit_once('/').unwrap();
    let parent = if parent.is_empty() { v } else { v.pointer_mut(parent).unwrap_or_else(|| panic!("no {parent}")) };
    match (parent, new) {
        (Value::Object(m), Some(x)) => {
            m.insert(key.to_string(), x);
        }
        (Value::Object(m), None) => {
            assert!(m.remove(key).is_some(), "no field {pointer}");
        }
        (Value::Array(a), Some(x)) => a[key.parse::<usize>().unwrap()] = x,
        _ => panic!("cannot set {pointer}"),
    }
}

// ------------------------------------------------------------------ the sound file

#[test]
fn the_sound_project_passes_every_check() {
    let r = sound().report();
    assert!(r.sound(), "{:#?}", show(&r));
    assert_eq!(r.access, Access::Full);
    assert!(!r.newer);
    assert_eq!(r.project_id.as_deref(), Some(P));
    assert_eq!(r.study, Some(false));
    assert_eq!(r.experiments, [E1, E2]);
    assert_eq!(r.sheets, [S1, S2]);
    assert_eq!(r.uses[E2], [S1, S2]);
    assert_eq!(r.seals[E1], [SEAL]);
    assert!(r.sealed_sheets[E1].contains(S1));
    // The seal, and the trail, are for their own verifiers; this library says so.
    assert_eq!(r.not_judged, [Check::K9, Check::K11]);
    assert!(r.reasons().is_empty());
}

#[test]
fn round_trip_every_file_comes_back_byte_for_byte() {
    let d = dir("tf-round");
    let out = d.join("Larvae.tally");
    let fx = sound();
    let p = fx.project();
    tally::save(&mut new_work(p.clone()), &out).unwrap();
    let Opened::Read { work, file_sha256 } = tally::open(&out).unwrap() else { panic!("not read") };
    let (project, report) = (work.project.clone(), work.at_open().clone());
    assert!(report.sound(), "{:#?}", show(&report));
    assert_eq!(project, p);
    assert_eq!(file_sha256, sha256_hex(&fs::read(&out).unwrap()));
    for (id, (_, _, data)) in &fx.files {
        assert_eq!(project.file(id), Some(&data[..]), "{id}");
    }
    assert_eq!(project.tally_seal(SEAL), Some(&fx.files[&seal_file_id()].2[..]));
    assert_eq!(project.files().count(), fx.files.len() + 1, "every file, and checks.json");
    // Saved again unchanged, the file is the same bytes: nothing depends on the time or the run.
    let first = fs::read(&out).unwrap();
    let mut again = work.clone();
    tally::save(&mut again, &out).unwrap();
    assert_eq!(fs::read(&out).unwrap(), first);
    done(&d);
}

#[test]
fn layout_1_3_ids_and_paths_are_the_table_both_ways() {
    for (id, (path, media, _)) in &sound().project().files().map(|f| (f.id.clone(), (f.path.clone(), f.media_type.clone(), ()))).collect::<Vec<_>>() {
        if id.starts_with("tally-") {
            continue;
        }
        let slot = Slot::of_path(path).unwrap_or_else(|| panic!("{path} is not in the table"));
        assert_eq!(Slot::of_id(id).as_ref(), Some(&slot));
        assert_eq!((slot.id(), slot.path(), slot.media_type().to_string()), (id.clone(), path.clone(), media.clone()));
    }
    // No path holds a name typed by a person: fixed words and ids only.
    assert_eq!(Slot::of_path("tally/sheets/My data.json"), None);
    assert_eq!(Slot::of_path(&format!("tally/experiments/{E1}/analyses/first test.json")), None);
    assert_eq!(Slot::of_path(&format!("tally/raw/{}/table.csv", E1.to_uppercase())), None);
}

// ------------------------------------------------------------------ K4, the Tally part

#[test]
fn k4_media_type_id_and_path_project_name_withdrawn_path() {
    // A media type other than the fixed one (1.3).
    let mut fx = sound();
    fx.files.get_mut(&labels1().id()).unwrap().1 = "text/plain".into();
    let r = fx.report();
    assert!(has(&r, Check::K4, "1.3-media-type") && r.dead_file, "{:?}", show(&r));

    // A table path under another id, and a table id at another path.
    let mut fx = sound();
    let entry = fx.files.remove(&labels1().id()).unwrap();
    fx.files.insert("something-else".into(), entry);
    let r = fx.report();
    assert!(has(&r, Check::K4, "1.3-id-and-path") && r.dead_file);
    let mut fx = sound();
    fx.files.get_mut(&labels1().id()).unwrap().0 = "tally/elsewhere/labels.json".into();
    let r = fx.report();
    assert!(has(&r, Check::K4, "1.3-id-and-path") && r.dead_file);
    // Two experiments' files swapped by id: found by id, placed by path, so refused.
    let mut fx = sound();
    let (a, b) = (labels1().id(), Slot::Labels(E2.into()).id());
    let (pa, pb) = (fx.files[&a].0.clone(), fx.files[&b].0.clone());
    fx.files.get_mut(&a).unwrap().0 = pb;
    fx.files.get_mut(&b).unwrap().0 = pa;
    assert!(has(&fx.report(), Check::K4, "1.3-id-and-path"));

    // The manifest's project name is the project's name (K4).
    let mut fx = sound();
    fx.name = "Another name".into();
    let r = fx.report();
    assert!(has(&r, Check::K4, "3.1-project-name") && r.dead_file);

    // The withdrawn place of the original spreadsheet is never used (1.3, 4 item 9).
    for name in ["original.xlsx", "original"] {
        let mut fx = sound();
        fx.files.insert("tally:x:original".into(), (format!("tally/raw/{S1}/{name}"), "application/octet-stream".into(), b"PK".to_vec()));
        let r = fx.report();
        assert!(has(&r, Check::K4, "1.3-withdrawn-path") && r.dead_file, "{name}");
    }
}

#[test]
fn layout_1_3_an_unknown_file_is_kept_and_listed_and_fails_nothing() {
    let d = dir("tf-unknown");
    let out = d.join("p.tally");
    let mut fx = sound();
    let later = format!("tally/experiments/{E1}/notes/later.bin");
    fx.files.insert("tally:exp:later-kind".into(), (later, "application/x-later".into(), vec![0, 159, 146, 150]));
    fx.files.insert("tally:top-later".into(), ("tally/later.json".into(), "application/json".into(), b"not even json".to_vec()));
    let p = fx.project();
    assert!(check(&p).sound(), "{:?}", show(&check(&p)));
    tally::save(&mut new_work(p), &out).unwrap();
    let Opened::Read { work, .. } = tally::open(&out).unwrap() else { panic!() };
    assert!(work.at_open().sound());
    let project = &work.project;
    assert_eq!(project.file("tally:exp:later-kind"), Some(&[0u8, 159, 146, 150][..]));
    let checks: Value = serde_json::from_slice(project.file(tally::CHECKS_ID).unwrap()).unwrap();
    assert!(checks["files"].as_array().unwrap().iter().any(|f| f["id"] == "tally:top-later"));
    done(&d);
}

// ------------------------------------------------------------------ K5: every JSON file

fn json_slots() -> Vec<Slot> {
    vec![
        Slot::Project,
        Slot::SheetSettings(S1.into()),
        Slot::Source(S1.into()),
        e1(),
        Slot::Plan(E1.into()),
        labels1(),
        Slot::Analysis(E1.into(), A1.into()),
        Slot::Result(E1.into(), R1.into()),
        Slot::FigureRecipe(E1.into(), F1.into()),
        Slot::Report(E1.into()),
        list1(),
    ]
}

#[test]
fn k5_rules_1_2_8_and_the_size_hold_for_every_json_file() {
    let deep = format!("{{\"a\":{}1{}}}", "[".repeat(64), "]".repeat(64));
    let mut large = b"{\"a\":\"".to_vec();
    large.resize(tally::MAX_JSON_BYTES, b'x');
    large.extend_from_slice(b"\"}");
    let cases: Vec<(&str, Vec<u8>)> = vec![
        ("1.5.1-utf8", b"{\"a\":\"\xC3\x28\"}".to_vec()),
        ("1.5.1-byte-order-mark", b"\xEF\xBB\xBF{}".to_vec()),
        ("1.5.1-one-object", b"[]".to_vec()),
        ("1.5.1-json", b"{\"a\":}".to_vec()),
        ("1.5.2-repeated-field", b"{\"format\":\"x\",\"format\":\"y\"}".to_vec()),
        ("1.5.8-depth", deep.into_bytes()),
        ("1.3-json-size", large),
    ];
    for slot in json_slots() {
        for (rule, bytes) in &cases {
            let mut fx = sound();
            fx.put(&slot, bytes.clone());
            let r = fx.report();
            assert!(has_in(&r, Check::K5, rule, &slot.id()), "{} {rule}: {:?}", slot.id(), show(&r));
            assert!(!r.sound());
        }
    }
    // A repeated field hidden at depth, in a file that otherwise reads.
    let mut fx = sound();
    let text = String::from_utf8(fx.get(&labels1()).to_vec()).unwrap().replacen("\"roles\":", "\"roles\":[],\"roles\":", 1);
    fx.put(&labels1(), text.into_bytes());
    assert!(has_in(&fx.report(), Check::K5, "1.5.2-repeated-field", &labels1().id()));
}

/// Every required field of every schema of SPEC 1.6, as a JSON pointer.
fn required() -> Vec<(Slot, Vec<&'static str>)> {
    vec![
        (Slot::Project, vec!["/format", "/id", "/layout", "/needs", "/needs_to_write", "/written_by", "/written_by/program", "/written_by/version",
            "/name", "/created", "/experiments", "/experiments/0/id", "/experiments/0/archived", "/sheets", "/study"]),
        (Slot::Source(S1.into()), vec!["/format", "/id", "/kind", "/read_at", "/original", "/original/name", "/original/bytes", "/original/modified",
            "/original/sha256", "/reader", "/reader/name", "/reader/version", "/reader/settings", "/table_sha256", "/recovered_from"]),
        (Slot::SheetSettings(S1.into()), vec!["/format", "/id", "/name", "/columns", "/columns/0/id", "/columns/0/name", "/columns/0/unit", "/columns/0/type",
            "/columns/0/decimal_mark", "/columns/0/date_form", "/columns/0/missing_codes", "/calculated", "/calculated/0/id", "/calculated/0/name",
            "/calculated/0/unit", "/calculated/0/formula", "/calculated/0/grammar"]),
        (e1(), vec!["/format", "/id", "/layout", "/name", "/way_in", "/created", "/uses", "/uses/0/sheet", "/uses/0/table_sha256", "/uses/0/settings_sha256",
            "/uses/0/pinned_at", "/seals", "/trails", "/state", "/copied_from", "/recovered_from"]),
        (Slot::Plan(E1.into()), vec!["/format", "/id", "/question_set", "/question_set/id", "/question_set/version", "/answers", "/derived", "/status",
            "/written_on", "/seal", "/main_organism", "/main_organism/pack", "/main_organism/organism", "/main_organism/words_used", "/other_organisms",
            "/other_organisms/0/organism", "/other_organisms/0/strain", "/other_organisms/0/role", "/other_organisms/0/source"]),
        (labels1(), vec!["/format", "/id", "/by_sheet", "/by_sheet/0/sheet", "/by_sheet/0/roles", "/by_sheet/0/roles/0/column", "/by_sheet/0/roles/0/role",
            "/by_sheet/0/levels", "/by_sheet/0/levels/0/key", "/by_sheet/0/levels/0/columns", "/by_sheet/0/levels/0/word", "/by_sheet/0/levels/0/kind",
            "/by_sheet/0/unit_set_by", "/by_sheet/0/treatments", "/by_sheet/0/treatments/0/column", "/by_sheet/0/treatments/0/given_to",
            "/by_sheet/0/treatments/0/varies", "/exclusions", "/exclusions/0/target", "/exclusions/0/reason", "/exclusions/0/at", "/exclusions/0/trail_entry"]),
        (Slot::Analysis(E1.into(), A1.into()), vec!["/format", "/id", "/name", "/test", "/test/id", "/test/source", "/test/version", "/sheet", "/inputs",
            "/inputs/0/role", "/inputs/0/column", "/options", "/created"]),
        (Slot::Result(E1.into(), R1.into()), vec!["/format", "/id", "/analysis", "/at", "/engine", "/engine/name", "/engine/version", "/written_by",
            "/written_by/program", "/written_by/version", "/test", "/test/id", "/analysis_sha256", "/labels_sha256", "/used", "/used/0/sheet",
            "/used/0/table_sha256", "/used/0/at_edit", "/used/0/settings_sha256", "/n", "/n/counted_by", "/n/per_group", "/n/per_group/0/group",
            "/n/per_group/0/group/0/column", "/n/per_group/0/group/0/value", "/n/per_group/0/units", "/n/per_group/0/rows", "/n/per_level",
            "/n/per_level/0/level", "/n/per_level/0/members", "/warnings", "/simulated", "/values"]),
        (Slot::FigureRecipe(E1.into(), F1.into()), vec!["/format", "/id", "/result"]),
        (Slot::Report(E1.into()), vec!["/format", "/id"]),
        (list1(), vec!["/format", "/experiment", "/simulated", "/recovered", "/labels_sha256", "/sheets", "/sheets/0/sheet", "/sheets/0/table_sha256",
            "/sheets/0/at_edit", "/sheets/0/edits_sha256", "/sheets/0/settings_sha256"]),
    ]
}

#[test]
fn k5_rule_6_a_missing_required_field_fails_in_every_schema() {
    let mut count = 0;
    for (slot, fields) in required() {
        for pointer in fields {
            let mut fx = sound();
            fx.edit(&slot, |v| set(v, pointer, None));
            let r = fx.report();
            let field = pointer.rsplit('/').next().unwrap();
            let found = r.failures.iter().any(|f| f.check == Check::K5 && f.rule == "1.5.6-required" && f.file == slot.id() && f.detail.ends_with(field));
            assert!(found, "{} {pointer}: {:?}", slot.id(), show(&r));
            count += 1;
        }
    }
    assert_eq!(count, 166, "the number of required fields tested");
}

#[test]
fn k5_rule_6_a_field_of_the_wrong_type_fails_in_every_schema() {
    // These two may hold any JSON value (SPEC gives them no type).
    let untyped = ["/question_set/id", "/question_set/version"];
    for (slot, fields) in required() {
        for pointer in fields.into_iter().filter(|p| !untyped.contains(p)) {
            let mut fx = sound();
            let now = fx.json(&slot).pointer(pointer).cloned().unwrap();
            // A number where text is, a list where null may be, text everywhere else.
            let wrong = match now {
                Value::String(_) => json!(7),
                Value::Null => json!([1]),
                _ => json!("x"),
            };
            fx.edit(&slot, |v| set(v, pointer, Some(wrong)));
            let r = fx.report();
            let found = r.failures.iter().any(|f| f.file == slot.id() && matches!(f.check, Check::K5 | Check::K6));
            assert!(found, "{} {pointer}: {:?}", slot.id(), show(&r));
        }
    }
}

#[test]
fn k5_rule_6_an_unnamed_field_is_kept_and_never_fails() {
    let mut fx = sound();
    for slot in json_slots() {
        fx.edit(&slot, |v| set(v, "/added_by_a_later_tally", Some(json!({"anything": [1, 2, {"deep": null}]}))));
    }
    fx.edit(&labels1(), |v| set(v, "/by_sheet/0/levels/0/colour", Some(json!("green"))));
    // The sealed copy is a byte copy of the labels, so it follows them here.
    let (copy, list_sha) = (fx.get(&labels1()).to_vec(), sha256_hex(fx.get(&labels1())));
    fx.put(&Slot::SealedLabels(E1.into(), SEAL.into()), copy);
    fx.edit(&list1(), |v| v["labels_sha256"] = json!(list_sha));
    let r = fx.report();
    assert!(r.sound(), "{:?}", show(&r));
}

#[test]
fn k5_format_words_dates_fingerprints_and_lengths() {
    for slot in json_slots() {
        let mut fx = sound();
        fx.edit(&slot, |v| v["format"] = json!("tally-something"));
        assert!(has_in(&fx.report(), Check::K5, "1.5.6-format-word", &slot.id()), "{}", slot.id());
    }
    // Rule 4: a moment is YYYY-MM-DDThh:mm:ssZ, a day YYYY-MM-DD, and both are real.
    for bad in ["2026-11-28", "2026-11-28T10:00:00", "2026-11-28T10:00:00+01:00", "2026-11-28 10:00:00Z", "2026-02-30T10:00:00Z", "2026-11-28T24:00:00Z", "2026-11-28T10:00:00.5Z", ""] {
        let mut fx = sound();
        fx.edit(&e1(), |v| v["created"] = json!(bad));
        assert!(has_in(&fx.report(), Check::K5, "1.5.4-moment", &e1().id()), "{bad:?}");
    }
    for (day, ok) in [("2024-02-29", true), ("2026-02-29", false), ("2026-13-01", false), ("2026-1-01", false), ("28/11/2026", false)] {
        assert_eq!(tally::is_day(day), ok, "{day}");
    }
    let mut fx = sound();
    fx.edit(&Slot::Plan(E1.into()), |v| v["written_on"] = json!("20 Nov 2026"));
    assert!(has(&fx.report(), Check::K5, "1.5.4-day"));
    // A fingerprint is 64 lower-case hexadecimal characters.
    for bad in ["abc", &"A".repeat(64), &"g".repeat(64), &"0".repeat(63)] {
        let mut fx = sound();
        fx.edit(&e1(), |v| v["uses"][0]["settings_sha256"] = json!(bad));
        assert!(has_in(&fx.report(), Check::K5, "1.5.6-fingerprint", &e1().id()), "{bad}");
    }
    // The project name is 1 to 200 characters; a reason 1 to 500.
    for name in ["".to_string(), "x".repeat(201)] {
        let mut fx = sound();
        fx.name = name.clone();
        fx.edit(&Slot::Project, |v| v["name"] = json!(name));
        assert!(has(&fx.report(), Check::K5, "1.5.6-length"));
    }
    let mut fx = sound();
    fx.edit(&labels1(), |v| v["exclusions"][0]["reason"] = json!("r".repeat(501)));
    assert!(has(&fx.report(), Check::K5, "1.5.6-length"));
}

#[test]
fn k5_rule_6_an_unknown_listed_value_is_dead_in_layout_1_and_newer_in_a_newer_layout() {
    let listed: Vec<(Slot, &str)> = vec![
        (Slot::Source(S1.into()), "/kind"),
        (Slot::SheetSettings(S1.into()), "/columns/0/type"),
        (e1(), "/way_in"),
        (e1(), "/state"),
        (Slot::Plan(E1.into()), "/status"),
        (Slot::Plan(E1.into()), "/other_organisms/0/role"),
        (Slot::Plan(E1.into()), "/other_organisms/0/source"),
        (labels1(), "/by_sheet/0/roles/0/role"),
        (labels1(), "/by_sheet/0/levels/0/kind"),
        (labels1(), "/by_sheet/0/unit_set_by"),
        (labels1(), "/by_sheet/0/treatments/0/varies"),
        (Slot::Result(E1.into(), R1.into()), "/n/counted_by"),
    ];
    for (slot, pointer) in listed {
        let mut fx = sound();
        fx.edit(&slot, |v| set(v, pointer, Some(json!("a-value-from-the-future"))));
        let r = fx.report();
        assert!(has_in(&r, Check::K5, "1.5.6-listed-value", &slot.id()), "{} {pointer}: {:?}", slot.id(), show(&r));
        // The same file in a layout this library does not know: made by a newer Tally, not dead.
        fx.edit(&Slot::Project, |v| v["layout"] = json!(2));
        fx.edit(&e1(), |v| v["layout"] = json!(2));
        let r = fx.report();
        assert!(!has(&r, Check::K5, "1.5.6-listed-value"), "{} {pointer}: {:?}", slot.id(), show(&r));
        assert!(r.newer);
    }
}

#[test]
fn k5_rule_6a_two_fields_that_state_one_fact_must_agree() {
    // 1.6.6: `view-only` with an empty `seals`.
    let mut fx = sound();
    fx.edit(&Slot::Experiment(E2.into()), |v| v["state"] = json!("view-only"));
    let r = fx.report();
    assert!(has_in(&r, Check::K5, "1.5.6a-agree", &Slot::Experiment(E2.into()).id()));
    assert_eq!(dead(&r), [E2]);
    // `open` with seals is allowed (a sealed plan does not lock the experiment).
    let mut fx = sound();
    fx.edit(&e1(), |v| v["state"] = json!("open"));
    assert!(fx.report().sound());
    // 1.6.7: `sealed` if and only if `seal` is not null.
    let mut fx = sound();
    fx.edit(&Slot::Plan(E1.into()), |v| v["status"] = json!("sealed"));
    assert!(has(&fx.report(), Check::K5, "1.5.6a-agree"));
    let mut fx = sound();
    fx.edit(&Slot::Plan(E1.into()), |v| v["seal"] = json!(SEAL));
    assert!(has(&fx.report(), Check::K5, "1.5.6a-agree"));
    let mut fx = sound();
    fx.edit(&Slot::Plan(E1.into()), |v| {
        v["seal"] = json!(SEAL);
        v["status"] = json!("sealed");
    });
    assert!(fx.report().sound());
    // 1.6.3: `original` is null unless `kind` is `file`.
    let mut fx = sound();
    fx.edit(&Slot::Source(S1.into()), |v| v["kind"] = json!("pasted"));
    assert!(has(&fx.report(), Check::K5, "1.6.3-original"));
    let mut fx = sound();
    fx.edit(&Slot::Source(S2.into()), |v| v["kind"] = json!("file"));
    assert!(has(&fx.report(), Check::K5, "1.6.3-original"));
    // 1.6.6 and 1.6.3: a table is never rewritten, so the experiment's link holds its fingerprint.
    let mut fx = sound();
    fx.edit(&Slot::Experiment(E2.into()), |v| v["uses"][1]["table_sha256"] = json!(sha256_hex(b"another table")));
    let r = fx.report();
    assert!(has(&r, Check::K5, "1.5.6a-agree"));
    assert_eq!(dead(&r), [E2]);
}

#[test]
fn k5_plan_1_6_7_no_personal_field_at_any_depth_of_answers_and_derived() {
    for (pointer, field) in [("/answers", "name"), ("/answers", "Email"), ("/derived", "AUTHOR"), ("/answers/organisms/0", "user_name"), ("/derived/unit", "ip")] {
        let mut fx = sound();
        fx.edit(&Slot::Plan(E1.into()), |v| set(v, &format!("{pointer}/{field}"), Some(json!("x"))));
        assert!(has(&fx.report(), Check::K5, "1.6.7-personal-field"), "{pointer}/{field}");
    }
    // `organism` and `strain` are allowed there: that is why the field is not called `name`.
    assert!(sound().report().sound());
    // The list is the seal module's own, word for word.
    let record = fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../tally/seal/record.mjs")).unwrap();
    assert!(record.contains("/^(name|names|full_?name|first_?name|last_?name|surname|e-?mail|orcid|person|people|author|authors|user|user_?name|phone|telephone|address|ip|ip_?address|hostname|machine|computer)$/i"),
        "tally/seal/record.mjs changed its list of personal field names; tally::PERSONAL_FIELDS must follow it");
    assert_eq!(tally::PERSONAL_FIELDS.len(), 28);
}

// ------------------------------------------------------------------ the experimental unit (1.6.8; checking rule 4)

fn with_levels(kinds: &[&str], set_by: &str) -> Report {
    let mut fx = sound();
    let levels: Vec<Value> = kinds.iter().enumerate().map(|(i, k)| json!({"key":format!("l{i}"),"columns":["c2"],"word":"holder","kind":k})).collect();
    let given_to = if kinds.is_empty() { Value::Null } else { json!("l0") };
    fx.edit(&Slot::Labels(E2.into()), |v| {
        v["by_sheet"][0]["levels"] = json!(levels);
        v["by_sheet"][0]["unit_set_by"] = json!(set_by);
        if !given_to.is_null() {
            v["by_sheet"][0]["treatments"] = json!([{"column":"c1","given_to":given_to,"varies":"between"}]);
        }
    });
    fx.report()
}

#[test]
fn unit_1_6_8_nested_data_states_the_unit_once_or_fails() {
    // Larvae inside cages, the diet given per cage: the fixture's E1. One `unit` level (cage,
    // told apart by diet and cage), then `sample` (larva).
    assert!(sound().report().sound());
    let good: [(&[&str], &str); 7] = [
        (&["unit"], "person"),
        (&["above", "unit"], "person"),
        (&["above", "above", "unit", "sample", "repeat"], "accepted-suggestion"),
        (&["unit", "repeat"], "person"),
        (&[], "not-set"),
        (&["above", "sample"], "not-set"),
        (&["repeat"], "not-set"),
    ];
    for (kinds, set_by) in good {
        let r = with_levels(kinds, set_by);
        assert!(r.sound(), "{kinds:?} {set_by}: {:?}", show(&r));
    }
    let bad: [(&[&str], &str, &str); 9] = [
        (&["unit", "unit"], "person", "two units"),
        (&["sample", "unit"], "person", "a sample outside the unit"),
        (&["unit", "above"], "person", "a block inside the unit"),
        (&["repeat", "unit", "sample"], "person", "a repeat outside the unit"),
        (&["above", "sample"], "person", "set, and no unit"),
        (&[], "person", "set, and no level"),
        (&[], "accepted-suggestion", "accepted, and no level"),
        (&["unit"], "not-set", "not set, with a unit"),
        (&["above", "unit", "sample"], "not-set", "not set, with a unit among levels"),
    ];
    for (kinds, set_by, why) in bad {
        let r = with_levels(kinds, set_by);
        assert!(has_in(&r, Check::K5, "1.6.8-unit", &Slot::Labels(E2.into()).id()), "{why}: {:?}", show(&r));
        // Wrong units kill that experiment and no other.
        assert_eq!(dead(&r), [E2], "{why}");
    }
}

#[test]
fn unit_1_6_8_levels_treatments_and_sheets_must_fit_together() {
    // A treatment given to a level that is not there (K6).
    let mut fx = sound();
    fx.edit(&labels1(), |v| v["by_sheet"][0]["treatments"][0]["given_to"] = json!("pen"));
    assert!(has(&fx.report(), Check::K6, "3.1-reference"));
    // Two levels with one key.
    let mut fx = sound();
    fx.edit(&labels1(), |v| v["by_sheet"][0]["levels"][1]["key"] = json!("cage"));
    assert!(has(&fx.report(), Check::K5, "1.6.8-level-key"));
    // A level column, a role column and a treatment column that the sheet does not have.
    for pointer in ["/by_sheet/0/levels/0/columns/1", "/by_sheet/0/roles/0/column", "/by_sheet/0/treatments/0/column"] {
        let mut fx = sound();
        fx.edit(&labels1(), |v| set(v, pointer, Some(json!("c77"))));
        assert!(has_in(&fx.report(), Check::K6, "3.1-reference", &labels1().id()), "{pointer}");
        let mut fx = sound();
        fx.edit(&labels1(), |v| set(v, pointer, Some(json!("Cage"))));
        assert!(has_in(&fx.report(), Check::K6, "1.4-id-form", &labels1().id()), "{pointer}");
    }
    // A calculated column is a column like any other.
    let mut fx = sound();
    fx.edit(&Slot::Labels(E2.into()), |v| v["by_sheet"][0]["roles"] = json!([{"column":"c5","role":"measure"}]));
    assert!(fx.report().sound());
    // One entry per sheet the experiment uses: none missing, none twice, none for another sheet.
    let mut fx = sound();
    fx.edit(&Slot::Labels(E2.into()), |v| {
        v["by_sheet"].as_array_mut().unwrap().pop();
    });
    assert!(has(&fx.report(), Check::K5, "1.6.8-by-sheet"));
    let mut fx = sound();
    fx.edit(&Slot::Labels(E2.into()), |v| v["by_sheet"][1]["sheet"] = json!(S1));
    assert!(has(&fx.report(), Check::K5, "1.6.8-by-sheet"));
    let mut fx = sound();
    fx.edit(&labels1(), |v| v["by_sheet"][0]["sheet"] = json!(S2));
    assert!(has(&fx.report(), Check::K6, "3.1-reference"));
    // Exclusions: a value id or a whole row, of a sheet the experiment uses, that exists.
    for (target, rule) in [
        (format!("{S1}/r99"), "3.1-reference"),
        (format!("{S1}/c9/r1"), "3.1-reference"),
        (format!("{S2}/r1"), "3.1-reference"),
        (format!("{S1}/r1/c1"), "1.4-id-form"),
        (S1.to_string(), "1.4-id-form"),
        ("r1".to_string(), "1.4-id-form"),
        (format!("{S1}/c01/r1"), "1.4-id-form"),
    ] {
        let mut fx = sound();
        fx.edit(&labels1(), |v| v["exclusions"][0]["target"] = json!(target));
        assert!(has_in(&fx.report(), Check::K6, rule, &labels1().id()), "{target}");
    }
    // A row the edit log added exists.
    let mut fx = sound();
    fx.edit(&labels1(), |v| v["exclusions"][0]["target"] = json!(format!("{S1}/r5")));
    let (copy, sha) = (fx.get(&labels1()).to_vec(), sha256_hex(fx.get(&labels1())));
    fx.put(&Slot::SealedLabels(E1.into(), SEAL.into()), copy);
    fx.edit(&list1(), |v| v["labels_sha256"] = json!(sha));
    assert!(fx.report().sound());
}

// ------------------------------------------------------------------ K6: ids and references

#[test]
fn k6_id_forms() {
    assert!(tally::is_uuid(E1));
    for bad in ["", "not-an-id", &E1.to_uppercase(), &E1.replace("-4", "-1"), &E1.replace("-8", "-c"), &format!("{E1}0"), &E1.replace('-', "_")] {
        assert!(!tally::is_uuid(bad), "{bad}");
    }
    for (id, n) in [("c1", Some(1)), ("c999999", Some(999_999)), ("c0", None), ("c01", None), ("c1000000", None), ("C1", None), ("c", None), ("c1a", None), ("c-1", None), ("c+1", None)] {
        assert_eq!(tally::column_number(id), n, "{id}");
    }
    for (id, n) in [("r1", Some(1)), ("r99999999", Some(99_999_999)), ("r100000000", None), ("r0", None), ("1", None)] {
        assert_eq!(tally::row_number(id), n, "{id}");
    }
    // The longest value id is 54 characters (1.4).
    assert_eq!(format!("{S1}/c999999/r99999999").len(), 54);
    for (slot, pointer) in [(Slot::Project, "/id"), (Slot::Project, "/sheets/0"), (Slot::Project, "/experiments/0/id"), (e1(), "/uses/0/sheet"),
        (e1(), "/seals/0"), (e1(), "/trails/0"), (Slot::Analysis(E1.into(), A1.into()), "/sheet"), (Slot::Result(E1.into(), R1.into()), "/analysis"),
        (Slot::FigureRecipe(E1.into(), F1.into()), "/result"), (list1(), "/experiment"), (list1(), "/sheets/0/sheet")] {
        let mut fx = sound();
        fx.edit(&slot, |v| set(v, pointer, Some(json!("Not An Id!"))));
        let r = fx.report();
        assert!(has_in(&r, Check::K6, "1.4-id-form", &slot.id()), "{} {pointer}: {:?}", slot.id(), show(&r));
    }
}

#[test]
fn k6_the_inner_id_is_the_last_id_in_the_path() {
    let other = "99999999-9999-4999-8999-999999999999";
    for slot in [Slot::SheetSettings(S1.into()), Slot::Source(S1.into()), e1(), Slot::Plan(E1.into()), labels1(), Slot::Analysis(E1.into(), A1.into()),
        Slot::Result(E1.into(), R1.into()), Slot::FigureRecipe(E1.into(), F1.into()), Slot::Report(E1.into())] {
        let mut fx = sound();
        fx.edit(&slot, |v| v["id"] = json!(other));
        assert!(has_in(&fx.report(), Check::K6, "1.4-inner-id", &slot.id()), "{}", slot.id());
    }
    // Two experiments' plans swapped: each still a good plan, each now in the wrong folder.
    let mut fx = sound();
    let (a, b) = (fx.get(&Slot::Plan(E1.into())).to_vec(), fx.get(&Slot::Plan(E2.into())).to_vec());
    fx.put(&Slot::Plan(E1.into()), b);
    fx.put(&Slot::Plan(E2.into()), a);
    let r = fx.report();
    assert!(has(&r, Check::K6, "1.4-inner-id"));
    assert!(r.dead_file, "both experiments are dead, so the file is");
    // `sealed/` copies are exempt: the copy of the labels keeps the id it had.
    assert!(sound().report().sound());
}

#[test]
fn k6_every_reference_within_the_file_must_be_present_or_left_out() {
    let gone = "99999999-9999-4999-8999-999999999999";
    // project.json: experiments[].id and sheets[] (a shared file: the whole file).
    let mut fx = sound();
    fx.edit(&Slot::Project, |v| v["experiments"].as_array_mut().unwrap().push(json!({"id":gone,"archived":false})));
    let r = fx.report();
    assert!(has_in(&r, Check::K6, "3.1-reference", tally::PROJECT_ID) && r.dead_file);
    let mut fx = sound();
    fx.edit(&Slot::Project, |v| v["sheets"].as_array_mut().unwrap().push(json!(gone)));
    let r = fx.report();
    assert!(has_in(&r, Check::K6, "3.1-reference", tally::PROJECT_ID) && r.dead_file);
    // Listed twice.
    let mut fx = sound();
    fx.edit(&Slot::Project, |v| v["sheets"].as_array_mut().unwrap().push(json!(S1)));
    assert!(has(&fx.report(), Check::K6, "1.6.2-listed-twice"));

    // From one experiment's own file: that experiment.
    let cases: Vec<(Slot, &str, Value)> = vec![
        (e1(), "/uses/0/sheet", json!(gone)),
        (Slot::Plan(E2.into()), "/seal", json!("R-not-in-seals")),
        (Slot::Analysis(E1.into(), A1.into()), "/sheet", json!(S2)),
        (Slot::Analysis(E1.into(), A1.into()), "/inputs/0/column", json!("c9")),
        (Slot::Result(E1.into(), R1.into()), "/analysis", json!(gone)),
        (Slot::Result(E1.into(), R1.into()), "/used/0/sheet", json!(gone)),
        (Slot::FigureRecipe(E1.into(), F1.into()), "/result", json!(gone)),
        (list1(), "/sheets/0/sheet", json!(gone)),
    ];
    for (slot, pointer, value) in cases {
        let mut fx = sound();
        fx.edit(&slot, |v| set(v, pointer, Some(value)));
        if pointer == "/seal" {
            fx.edit(&slot, |v| v["status"] = json!("sealed"));
        }
        let r = fx.report();
        assert!(has_in(&r, Check::K6, "3.1-reference", &slot.id()), "{} {pointer}: {:?}", slot.id(), show(&r));
        assert!(!r.dead_file, "{} {pointer}", slot.id());
    }
    // Never references: copied_from, question_set, trail_entry, trails, anything in study.
    let mut fx = sound();
    fx.edit(&Slot::Experiment(E2.into()), |v| {
        v["copied_from"] = json!({"kind":"replication","project":gone,"experiment":gone,"file_name":"Paper.tally","file_sha256":sha256_hex(b"x"),
            "study":null,"at":T,"cite":{"paper":"","record":""}});
        v["trails"] = json!(["ed25519-ffffffffffffffffffffffffffffffff"]);
    });
    fx.edit(&Slot::Plan(E2.into()), |v| v["question_set"] = json!({"id":"a set this file does not hold","version":9}));
    fx.edit(&Slot::Project, |v| v["study"] = json!({"title":"t","version":"1","credits":{"authors":[],"licence":"CC0"},"includes_data":true,"published":"","replaces":""}));
    let r = fx.report();
    assert!(r.sound(), "{:?}", show(&r));
    assert_eq!(r.study, Some(true));
}

// ------------------------------------------------------------------ K7: checks.json

/// The sound project with one file changed after `checks.json` was made.
fn stale(id: &str, data: &[u8]) -> Report {
    let mut p = sound().project();
    p.update_file(id, data.to_vec()).unwrap();
    check(&p)
}

#[test]
fn k7_checks_json_absent_or_unreadable_makes_the_file_dead() {
    let r = check(&sound().bare());
    assert!(has(&r, Check::K7, "3.1-checks-absent") && r.dead_file);
    let r = stale(tally::CHECKS_ID, b"{\"format\":\"tally-checks\"");
    assert!(has_in(&r, Check::K5, "1.5.1-json", tally::CHECKS_ID) && r.dead_file);
    for field in ["format", "version", "files", "left_out"] {
        let mut p = sound().project();
        let mut v: Value = serde_json::from_slice(p.file(tally::CHECKS_ID).unwrap()).unwrap();
        v.as_object_mut().unwrap().remove(field);
        p.update_file(tally::CHECKS_ID, serde_json::to_vec(&v).unwrap()).unwrap();
        let r = check(&p);
        assert!(has_in(&r, Check::K5, "1.5.6-required", tally::CHECKS_ID) && r.dead_file, "{field}");
    }
}

#[test]
fn k7_checks_json_is_by_id_sorted_with_sizes_and_fingerprints() {
    let p = sound().project();
    let v: Value = serde_json::from_slice(p.file(tally::CHECKS_ID).unwrap()).unwrap();
    assert_eq!(v["format"], "tally-checks");
    assert_eq!(v["version"], 1);
    assert_eq!(v["left_out"], json!([]));
    let files = v["files"].as_array().unwrap();
    let ids: Vec<&str> = files.iter().map(|f| f["id"].as_str().unwrap()).collect();
    let mut sorted = ids.clone();
    sorted.sort();
    assert_eq!(ids, sorted);
    // One entry per file in module `tally`, except checks.json and signature.json.
    let expected: BTreeSet<&str> = p.files().map(|f| f.id.as_str()).filter(|id| *id != tally::CHECKS_ID).collect();
    assert_eq!(ids.iter().copied().collect::<BTreeSet<_>>(), expected);
    assert!(ids.contains(&seal_file_id().as_str()) && ids.contains(&trail_file_id().as_str()));
    for f in files {
        let bytes = p.file(f["id"].as_str().unwrap()).unwrap();
        assert_eq!(f["sha256"], sha256_hex(bytes));
        assert_eq!(f["bytes"], bytes.len());
        assert!(f.get("path").is_none(), "it lists ids, not paths");
    }
    // Entries out of order are refused.
    let mut p = sound().project();
    let mut v: Value = serde_json::from_slice(p.file(tally::CHECKS_ID).unwrap()).unwrap();
    v["files"].as_array_mut().unwrap().reverse();
    p.update_file(tally::CHECKS_ID, serde_json::to_vec(&v).unwrap()).unwrap();
    assert!(has(&check(&p), Check::K5, "1.6.1-sorted"));
}

#[test]
fn k7_a_changed_file_is_placed_by_where_it_is() {
    // One experiment's own file: that experiment, no other (3.1, table).
    let mut labels = sound().get(&Slot::Labels(E2.into())).to_vec();
    labels.push(b' ');
    let r = stale(&Slot::Labels(E2.into()).id(), &labels);
    assert_eq!(show(&r).len(), 1, "{:?}", show(&r));
    let f = &r.failures[0];
    assert_eq!((f.check, f.rule, &f.place), (Check::K7, "3.1-fingerprint", &Place::Experiment(E2.into())));
    assert_eq!(f.expected.as_deref(), Some(sha256_hex(&labels[..labels.len() - 1]).as_str()));
    assert_eq!(f.found.as_deref(), Some(sha256_hex(&labels).as_str()));
    assert_eq!(dead(&r), [E2]);
    assert!(!r.dead_file && r.failed_sheets.is_empty() && r.doubt_sheets.is_empty());
    assert_eq!(r.reasons(), ["fingerprints"]);

    // A figure picture: one flipped byte kills that experiment only.
    let r = stale(&Slot::FigurePicture(E1.into(), F1.into()).id(), b"<svg/>");
    assert_eq!(dead(&r), [E1]);
    assert!(!r.dead_file);

    // One sheet's file: every experiment whose `uses` names the sheet.
    let mut settings = sound().get(&Slot::SheetSettings(S2.into())).to_vec();
    settings.push(b'\n');
    let r = stale(&Slot::SheetSettings(S2.into()).id(), &settings);
    assert_eq!(r.failed_sheets.iter().collect::<Vec<_>>(), [S2]);
    assert_eq!(dead(&r), [E2], "E1 does not use S2");
    assert!(!r.dead_file && r.doubt_sheets.is_empty());
    let mut settings = sound().get(&Slot::SheetSettings(S1.into())).to_vec();
    settings.push(b'\n');
    let r = stale(&Slot::SheetSettings(S1.into()).id(), &settings);
    assert!(r.dead_file, "both experiments use S1, so every experiment is dead");

    // A shared file: the whole file.
    let mut project = sound().get(&Slot::Project).to_vec();
    project.push(b' ');
    assert!(stale(tally::PROJECT_ID, &project).dead_file);
    assert!(stale(&trail_file_id(), b"{\"entry\":2}\n").dead_file);
    // A seal belongs to the experiment that names it.
    let r = stale(&seal_file_id(), b"{}");
    assert_eq!(dead(&r), [E1]);
    assert!(!r.dead_file);
}

#[test]
fn k7_present_not_listed_listed_not_present_and_left_out() {
    // A file present but not listed: the whole file.
    let mut p = sound().project();
    p.add_file("tally", "tally:smuggled", "tally/smuggled.bin", "application/octet-stream", b"hello".to_vec()).unwrap();
    let r = check(&p);
    assert!(has_in(&r, Check::K7, "3.1-present-not-listed", "tally:smuggled") && r.dead_file);
    // Even inside one experiment's folder, it is the list that is wrong.
    let mut p = sound().project();
    p.add_file("tally", "tally:x", &format!("tally/experiments/{E2}/extra.bin"), "application/octet-stream", b"hello".to_vec()).unwrap();
    assert!(check(&p).dead_file);

    // A listed file that is gone, and not named in `left_out`: placed where it was.
    let mut p = sound().project();
    p.remove_file(&Slot::Report(E1.into()).id()).unwrap();
    let r = check(&p);
    assert!(has_in(&r, Check::K7, "3.1-listed-not-present", &Slot::Report(E1.into()).id()));
    assert_eq!(dead(&r), [E1]);

    // A file both present and in `left_out`: the whole file.
    let mut p = sound().project();
    let table = Slot::Table(S2.into()).id();
    let left = [tally::LeftOut { id: table.clone(), sha256: sha256_hex(TABLE_2.as_bytes()), bytes: TABLE_2.len() as u64 }];
    tally::write_checks(&mut p, None, Some(&left)).unwrap();
    let r = check(&p);
    assert!(has_in(&r, Check::K7, "3.1-present-and-left-out", &table) && r.dead_file);
}

#[test]
fn export_1_11_a_file_named_in_left_out_and_absent_is_never_a_failed_check() {
    // "Include the data" unticked: raw data, results, figure pictures and the report stay behind.
    let fx = sound();
    let mut p = fx.bare();
    let mut left = Vec::new();
    for slot in [Slot::Source(S1.into()), Slot::Table(S1.into()), Slot::Edits(S1.into()), Slot::Source(S2.into()), Slot::Table(S2.into()),
        Slot::Result(E1.into(), R1.into()), Slot::FigurePicture(E1.into(), F1.into()), Slot::Report(E1.into())] {
        let bytes = p.remove_file(&slot.id()).unwrap();
        left.push(tally::LeftOut { id: slot.id(), sha256: sha256_hex(&bytes), bytes: bytes.len() as u64 });
    }
    tally::write_checks(&mut p, None, Some(&left)).unwrap();
    let r = check(&p);
    assert!(r.sound(), "{:?}", show(&r));
    // The figure recipe still names its result, which is in `left_out`; the sealed list still
    // names the sheet, whose data are not checked and not in doubt (3.1 rule 2).
    let v: Value = serde_json::from_slice(p.file(tally::CHECKS_ID).unwrap()).unwrap();
    assert_eq!(v["left_out"].as_array().unwrap().len(), 8);
    assert_eq!(v["left_out"][0]["sha256"].as_str().unwrap().len(), 64);
    // Left out without being named: the references fail.
    tally::write_checks(&mut p, None, Some(&[])).unwrap();
    let r = check(&p);
    assert!(has(&r, Check::K6, "3.1-reference"), "{:?}", show(&r));
}

// ------------------------------------------------------------------ K8: raw data

#[test]
fn k8_the_table_must_have_the_fingerprint_its_source_holds() {
    let mut fx = sound();
    fx.put(&Slot::Table(S2.into()), b",c1\nr1,6\n".to_vec());
    let r = fx.report();
    assert!(has_in(&r, Check::K8, "1.6.3-table-sha256", &Slot::Table(S2.into()).id()), "{:?}", show(&r));
    assert_eq!(r.failed_sheets.iter().collect::<Vec<_>>(), [S2]);
    assert_eq!(dead(&r), [E2]);
    assert!(r.reasons().contains(&"raw-data"));
    // A table with no source file has no fingerprint to answer to.
    let mut fx = sound();
    fx.remove(&Slot::Source(S2.into()).id());
    assert!(has(&fx.report(), Check::K8, "1.6.3-source-absent"));
}

#[test]
fn k8_table_form_1_6_4() {
    let ids = tally::table_ids(TABLE_1.as_bytes()).unwrap();
    assert_eq!(ids.columns, [1, 2, 3, 4]);
    assert_eq!(ids.rows.len(), 4);
    assert_eq!(tally::table_ids(b",c1\n").unwrap().rows.len(), 0);
    assert_eq!(tally::table_ids(b"\n").unwrap().columns.len(), 0);
    assert!(tally::table_ids(b"\"\",\"c1\"\n\"r1\",\"a \"\"b\"\",\nc\"\n").is_ok(), "quoted cells, a quote and a line feed inside");
    assert!(tally::table_ids(",c1\nr1,\u{e9}\u{20ac}\n".as_bytes()).is_ok());
    let bad: [(&[u8], &str); 16] = [
        (b"", "last-line"),
        (b",c1\nr1,5", "last-line"),
        (b",c1\r\nr1,5\r\n", "bare-character"),
        (b"x,c1\nr1,5\n", "first-cell"),
        (b",Weight\nr1,5\n", "column-id"),
        (b",c1,c1\nr1,5,6\n", "column-twice"),
        (b",c1\n1,5\n", "row-id"),
        (b",c1\nr1,5\nr1,6\n", "row-twice"),
        (b",c1\nr1,5,6\n", "cell-count"),
        (b",c1\nr1\n", "cell-count"),
        (b",c1\nr1,5\n\n", "row-id"),
        (b",c1\nr1,a\"b\n", "bare-character"),
        (b",c1\nr1,\"a\"b\n", "quote"),
        (b",c1\nr1,\"abc\n", "quote"),
        (b",c1\nr1,\xFF\n", "not-utf8"),
        (b",c0\nr1,5\n", "column-id"),
    ];
    for (bytes, why) in bad {
        assert_eq!(tally::table_ids(bytes), Err(why), "{:?}", String::from_utf8_lossy(bytes));
    }
    // In a file: the table and its source agree, and the form still fails.
    let mut fx = sound();
    let table = b",c1\nr1,5\nr1,6\n";
    fx.put(&Slot::Table(S2.into()), table.to_vec());
    fx.edit(&Slot::Source(S2.into()), |v| v["table_sha256"] = json!(sha256_hex(table)));
    fx.edit(&Slot::Experiment(E2.into()), |v| v["uses"][1]["table_sha256"] = json!(sha256_hex(table)));
    let r = fx.report();
    assert_eq!(show(&r).len(), 1, "{:?}", show(&r));
    assert!(has(&r, Check::K8, "1.6.4-table-form"));
    // shown.csv has the same form.
    let mut fx = sound();
    fx.put(&Slot::Shown(S2.into()), b",c1\nr1,\"5.00\"\n".to_vec());
    assert!(fx.report().sound());
    fx.put(&Slot::Shown(S2.into()), b"c1\n5\n".to_vec());
    assert!(has(&fx.report(), Check::K8, "1.6.4-table-form"));
}

/// The sound project with S1's edit log replaced. The sealed list covers line 1 only.
fn with_edits(log: &str) -> Report {
    let mut fx = sound();
    fx.put(&Slot::Edits(S1.into()), log.as_bytes().to_vec());
    fx.report()
}

#[test]
fn k8_the_edit_log_is_a_chain_with_no_gap() {
    let (one, two) = edit_lines();
    let edits = Slot::Edits(S1.into()).id();
    assert!(with_edits(&format!("{one}\n{two}\n")).sound());
    assert!(with_edits(&format!("{one}\n")).sound(), "a shorter log that still holds the sealed line");
    let line = |n: u64, prev: &str| {
        edit_line(&json!({"n":n,"prev":prev,"at":T,"kind":"set","value":format!("{S1}/c4/r3"),"row":null,"column":null,"old":"","new":"1","reason":null,"trail_entry":null}))
    };
    // A gap in n.
    let three = line(3, &sha256_hex(one.as_bytes()));
    let r = with_edits(&format!("{one}\n{three}\n"));
    assert!(has_in(&r, Check::K8, "1.6.4-n", &edits), "{:?}", show(&r));
    // A line removed from the middle: the next `prev` does not fit.
    let third = line(3, &sha256_hex(two.as_bytes()));
    assert!(with_edits(&format!("{one}\n{two}\n{third}\n")).sound());
    let r = with_edits(&format!("{one}\n{third}\n"));
    assert!(has(&r, Check::K8, "1.6.4-n") && has(&r, Check::K8, "1.6.4-prev"));
    // Line 1's `prev` is the table's fingerprint.
    let wrong_first = one.replace(&sha256_hex(TABLE_1.as_bytes()), &sha256_hex(b"another table"));
    let r = with_edits(&format!("{wrong_first}\n"));
    assert!(has(&r, Check::K8, "1.6.4-prev"));
    // A value changed inside a line: the line after it no longer fits.
    let altered = one.replace("10.2", "99.9");
    let r = with_edits(&format!("{altered}\n{two}\n"));
    assert!(has(&r, Check::K8, "1.6.4-prev"));
    let f = r.failures.iter().find(|f| f.rule == "1.6.4-prev").unwrap();
    assert_eq!(f.expected.as_deref(), Some(sha256_hex(altered.as_bytes()).as_str()));
    // Any of these makes the sheet fail, and every experiment that uses it dead.
    assert!(r.failed_sheets.contains(S1) && r.dead_file);
}

#[test]
fn k8_edit_log_bytes_and_ids_1_6_4() {
    let (one, two) = edit_lines();
    // The bytes are fixed: canonical form and exactly one line feed per line.
    let spaced = one.replace("\"n\":1", "\"n\": 1");
    for (log, why) in [
        (format!("{one}\n{two}"), "no line feed at the end"),
        (format!("{spaced}\n"), "white space in a line"),
        (format!("{one}\r\n"), "a carriage return"),
        (format!("{one}\n\n"), "an empty line"),
        (format!("\u{feff}{one}\n"), "a byte order mark"),
    ] {
        let r = with_edits(&log);
        assert!(r.failures.iter().any(|f| f.check == Check::K5 && f.file == Slot::Edits(S1.into()).id()), "{why}: {:?}", show(&r));
    }
    let next = |v: Value| {
        let mut v = v;
        v["n"] = json!(3);
        v["prev"] = json!(sha256_hex(two.as_bytes()));
        v["at"] = json!(T);
        for f in ["value", "row", "column", "old", "new", "reason", "trail_entry"] {
            if v.get(f).is_none() {
                v[f] = Value::Null;
            }
        }
        with_edits(&format!("{one}\n{two}\n{}\n", edit_line(&v)))
    };
    // Sound third lines.
    assert!(next(json!({"kind":"set","value":format!("{S1}/c4/r5"),"old":"","new":"7"})).sound(), "a value in the row line 2 added");
    assert!(next(json!({"kind":"add-column","column":"c6"})).sound());
    assert!(next(json!({"kind":"restore","value":format!("{S1}/c4/r1"),"old":"10.2","new":"10.1","reason":"was right"})).sound());
    // `correct` and `restore` need a reason.
    assert!(has(&next(json!({"kind":"correct","value":format!("{S1}/c4/r1"),"old":"1","new":"2"})), Check::K5, "1.6.4-reason"));
    // The value, row and column ids are references (K6).
    assert!(has(&next(json!({"kind":"set","value":format!("{S1}/c4/r6"),"new":"7"})), Check::K6, "3.1-reference"), "a row that does not exist");
    assert!(has(&next(json!({"kind":"set","value":format!("{S1}/c9/r1"),"new":"7"})), Check::K6, "3.1-reference"), "a column that does not exist");
    assert!(has(&next(json!({"kind":"set","value":format!("{S2}/c1/r1"),"new":"7"})), Check::K6, "1.4-id-form"), "a value of another sheet");
    assert!(has(&next(json!({"kind":"set","value":"c4/r1","new":"7"})), Check::K6, "1.4-id-form"));
    assert!(has(&next(json!({"kind":"set","new":"7"})), Check::K6, "1.4-id-form"), "no value id");
    // A number is never reused in the sheet (1.4).
    assert!(has(&next(json!({"kind":"add-row","row":"r5"})), Check::K6, "1.4-id-reused"));
    assert!(has(&next(json!({"kind":"add-row","row":"r2"})), Check::K6, "1.4-id-reused"));
    assert!(has(&next(json!({"kind":"add-column","column":"c4"})), Check::K6, "1.4-id-reused"));
    assert!(has(&next(json!({"kind":"add-row","row":"row 6"})), Check::K6, "1.4-id-form"));
    assert!(has(&next(json!({"kind":"add-row"})), Check::K6, "1.4-id-form"));
    // An unknown kind follows 1.5 rule 6.
    assert!(has(&next(json!({"kind":"delete-row","row":"r1"})), Check::K5, "1.5.6-listed-value"));
}

// ------------------------------------------------------------------ K9, the part judged here

#[test]
fn k9_a_sealed_list_against_the_files_it_names() {
    // Another file of the seal fails (its labels copy): the experiment, and no sheet in doubt.
    let mut fx = sound();
    fx.put(&Slot::SealedLabels(E1.into(), SEAL.into()), b"{\"format\":\"tally-labels\"}".to_vec());
    let r = fx.report();
    assert!(has_in(&r, Check::K9, "1.6.12-labels-copy", &list1().id()), "{:?}", show(&r));
    assert_eq!(dead(&r), [E1]);
    assert!(r.doubt_sheets.is_empty() && !r.dead_file, "E2 stays usable");
    assert_eq!(r.reasons(), ["seal"]);
    let mut fx = sound();
    fx.remove(&Slot::SealedLabels(E1.into(), SEAL.into()).id());
    assert!(has(&fx.report(), Check::K9, "1.6.12-labels-copy"));

    // A sheet's own entry fails: that sheet is in doubt, and every experiment that uses it is dead.
    let entries: [(&str, Value, &str); 4] = [
        ("settings_sha256", json!(sha256_hex(b"other settings")), "1.6.12-settings-copy"),
        ("table_sha256", json!(sha256_hex(b"other table")), "1.6.12-table"),
        ("edits_sha256", json!(sha256_hex(b"other edits")), "1.6.12-edits"),
        ("at_edit", json!(2), "1.6.12-edits"),
    ];
    for (field, value, rule) in entries {
        let mut fx = sound();
        fx.edit(&list1(), |v| v["sheets"][0][field] = value);
        let r = fx.report();
        assert!(has_in(&r, Check::K9, rule, &list1().id()), "{field}: {:?}", show(&r));
        let f = r.failures.iter().find(|f| f.rule == rule).unwrap();
        assert_eq!((&f.place, &f.doubt), (&Place::Experiment(E1.into()), &Doubt::Sheet(S1.into())), "{field}");
        assert_eq!(r.doubt_sheets.iter().collect::<Vec<_>>(), [S1], "{field}");
        assert!(r.dead_file, "{field}: E2 uses S1 too, so every experiment is dead");
    }
    // More lines sealed than the log holds.
    let mut fx = sound();
    fx.edit(&list1(), |v| v["sheets"][0]["at_edit"] = json!(3));
    assert!(has(&fx.report(), Check::K9, "1.6.12-edits"));
    // Sealed at edit 0: the fingerprint of no bytes.
    let mut fx = sound();
    fx.edit(&list1(), |v| {
        v["sheets"][0]["at_edit"] = json!(0);
        v["sheets"][0]["edits_sha256"] = json!(sha256_hex(b""));
    });
    assert!(fx.report().sound());

    // A list that cannot be read cannot be trusted: every sheet in the file is in doubt.
    let mut fx = sound();
    fx.put(&list1(), b"{}".to_vec());
    let r = fx.report();
    assert_eq!(r.doubt_sheets.iter().collect::<Vec<_>>(), [S1, S2]);
    assert!(r.failures.iter().all(|f| f.doubt == Doubt::EverySheet));
    // A list made for another experiment.
    let mut fx = sound();
    fx.edit(&list1(), |v| v["experiment"] = json!(E2));
    let r = fx.report();
    assert!(has(&r, Check::K9, "1.6.12-experiment") && r.doubt_sheets.len() == 2);
    // Sheets out of order in the list.
    let mut fx = sound();
    fx.edit(&list1(), |v| {
        let first = v["sheets"][0].clone();
        v["sheets"].as_array_mut().unwrap().push(first);
    });
    assert!(has(&fx.report(), Check::K5, "1.6.12-sorted"));
}

#[test]
fn k9_a_seal_an_experiment_names_must_be_in_the_file() {
    // E1's seal is a data seal (a `sealed/` folder, a pinned sheet): absent, its list cannot
    // be trusted and every sheet is in doubt (3.1 rules 1 and 2).
    let mut fx = sound();
    fx.remove(&seal_file_id());
    let r = fx.report();
    let f = r.failures.iter().find(|f| f.rule == "3.1-seal-absent").unwrap();
    assert_eq!((f.check, &f.place, &f.doubt), (Check::K9, &Place::Experiment(E1.into()), &Doubt::EverySheet));
    assert!(r.dead_file);
    // A plan seal by the fallback: the plan names it, no `sealed/` folder, nothing pinned.
    // Only that experiment is dead and no sheet is in doubt.
    let mut fx = sound();
    fx.edit(&Slot::Experiment(E2.into()), |v| v["seals"] = json!(["R-0002-plan"]));
    fx.edit(&Slot::Plan(E2.into()), |v| {
        v["seal"] = json!("R-0002-plan");
        v["status"] = json!("sealed");
    });
    let r = fx.report();
    let f = r.failures.iter().find(|f| f.rule == "3.1-seal-absent").unwrap();
    assert_eq!((&f.place, &f.doubt), (&Place::Experiment(E2.into()), &Doubt::None));
    assert_eq!(dead(&r), [E2]);
    assert!(r.doubt_sheets.is_empty() && !r.dead_file);
    // Named by the experiment but not by the plan: not shown to be a plan seal.
    let mut fx = sound();
    fx.edit(&Slot::Experiment(E2.into()), |v| v["seals"] = json!(["R-0003"]));
    let r = fx.report();
    assert_eq!(r.failures.iter().find(|f| f.rule == "3.1-seal-absent").unwrap().doubt, Doubt::EverySheet);
    // With the seal present nothing fails here: its record is the seal verifier's.
    fx.files.insert("tally-seal:R-0003".into(), (String::new(), String::new(), b"{}".to_vec()));
    assert!(fx.report().sound());
}

// ------------------------------------------------------------------ what a failure makes dead (3.1)

fn outside(check: Check, place: Place, doubt: Doubt, file: &str) -> Failure {
    Failure { check, rule: "from-the-seal-verifier", place, file: file.into(), doubt, expected: None, found: None, detail: String::new() }
}

#[test]
fn verdict_3_1_rules_2_to_5() {
    let none = BTreeSet::new();
    // A plan seal failing (found by the seal verifier): the experiment that names it, nothing else.
    let mut r = sound().report();
    r.add(outside(Check::K9, Place::Experiment(E2.into()), Doubt::None, "tally-seal:x"));
    r.judge(&none);
    assert_eq!(dead(&r), [E2]);
    assert!(!r.dead_file && r.doubt_sheets.is_empty());

    // A data seal of E2 whose list verifies, with S2's own entry failing: S2 is in doubt.
    // E1 does not use S2 and stays usable (rule 4: one step, through sheets in doubt only).
    let mut r = sound().report();
    r.add(outside(Check::K9, Place::Experiment(E2.into()), Doubt::Sheet(S2.into()), "tally-seal:x"));
    r.judge(&none);
    assert_eq!(dead(&r), [E2]);
    assert_eq!(r.doubt_sheets.iter().collect::<Vec<_>>(), [S2]);
    assert!(!r.dead_file);

    // The same with S1, which E1 uses: E1 is dead too, unless E1's own data seal passes K9 in
    // full and its list names S1 (rule 3).
    let mut r = sound().report();
    r.add(outside(Check::K9, Place::Experiment(E2.into()), Doubt::Sheet(S1.into()), "tally-seal:x"));
    r.judge(&none);
    assert!(r.dead_experiments.contains(E1) && r.dead_file, "every experiment is dead (rule 5)");
    r.judge(&[E1.to_string()].into());
    assert_eq!(dead(&r), [E2], "E1 is spared by its own passing data seal");
    assert!(!r.dead_file);
    // The exception is only for a sheet the passing list names.
    r.judge(&[E2.to_string()].into());
    assert!(r.dead_experiments.contains(E1));

    // A list that cannot be trusted: every sheet in doubt; E1 is spared only for sheets its
    // own passing seal covers, which here is all it uses.
    let mut r = sound().report();
    r.add(outside(Check::K9, Place::Experiment(E2.into()), Doubt::EverySheet, "tally-seal:x"));
    r.judge(&[E1.to_string()].into());
    assert_eq!(dead(&r), [E2]);
    assert_eq!(r.doubt_sheets.len(), 2);

    // A failing seal no experiment names, a signature, a trail: the whole file.
    for check in [Check::K9, Check::K10, Check::K11] {
        let mut r = sound().report();
        r.add(outside(check, Place::File, Doubt::None, "x"));
        r.judge(&none);
        assert!(r.dead_file && !r.sound());
    }
    // A sheet that failed its own check is not "in doubt"; the two are kept apart (3.5).
    let mut r = sound().report();
    r.add(outside(Check::K8, Place::Sheet(S2.into()), Doubt::None, "x"));
    r.judge(&[E1.to_string(), E2.to_string()].into());
    assert_eq!(r.failed_sheets.iter().collect::<Vec<_>>(), [S2]);
    assert!(r.doubt_sheets.is_empty());
    assert_eq!(dead(&r), [E2], "a passing seal does not spare an experiment from a sheet that failed");
}

#[test]
fn verdict_3_1_rule_5_every_check_runs_and_every_failure_is_recorded() {
    let mut fx = sound();
    fx.edit(&Slot::Plan(E2.into()), |v| v["status"] = json!("nonsense"));
    fx.edit(&labels1(), |v| v["by_sheet"][0]["unit_set_by"] = json!("not-set"));
    fx.put(&Slot::Table(S2.into()), b"broken".to_vec());
    fx.name = "Other".into();
    let mut p = fx.project();
    p.update_file(&Slot::Report(E1.into()).id(), b"{}".to_vec()).unwrap();
    let r = check(&p);
    for (check, rule) in [(Check::K4, "3.1-project-name"), (Check::K5, "1.5.6-listed-value"), (Check::K5, "1.6.8-unit"), (Check::K7, "3.1-fingerprint"),
        (Check::K8, "1.6.3-table-sha256"), (Check::K8, "1.6.4-table-form")] {
        assert!(has(&r, check, rule), "{rule}: {:?}", show(&r));
    }
    assert_eq!(r.reasons(), ["manifest", "file-form", "fingerprints", "raw-data"]);
    assert!(r.dead_file);
}

// ------------------------------------------------------------------ the version numbers (1.9)

#[test]
fn versions_1_9_newer_layout_needs_and_needs_to_write() {
    // A newer layout that needs nothing more: opens normally.
    let mut fx = sound();
    fx.edit(&Slot::Project, |v| v["layout"] = json!(5));
    let r = fx.report();
    assert!(r.sound() && r.newer);
    assert_eq!(r.access, Access::Full);

    // `needs_to_write` higher: everything to look at, nothing saved into it. Not dead.
    let mut fx = sound();
    fx.edit(&Slot::Project, |v| {
        v["layout"] = json!(2);
        v["needs_to_write"] = json!(2);
    });
    let r = fx.report();
    assert!(r.sound() && r.newer, "{:?}", show(&r));
    assert_eq!(r.access, Access::LookOnly);
    // Such a file on disk, opened, cannot be saved into.
    let d = dir("tf-ntw");
    let out = d.join("p.tally");
    fx.project().write(&out).unwrap();
    let before = fs::read(&out).unwrap();
    let Opened::Read { mut work, .. } = tally::open(&out).unwrap() else { panic!() };
    assert_eq!(work.at_open().access, Access::LookOnly);
    assert!(matches!(tally::save(&mut work, &out), Err(tally::SaveError::NotAllowed("newer-tally"))));
    assert_eq!(fs::read(&out).unwrap(), before);
    assert_eq!(fs::read_dir(&d).unwrap().count(), 1);
    done(&d);

    // `needs` higher: the raw tables only. Files this Tally would misread are not judged, so a
    // shape it does not know is not dead; the raw data checks still run in full.
    let mut fx = sound();
    fx.edit(&Slot::Project, |v| {
        v["layout"] = json!(3);
        v["needs"] = json!(2);
        v["needs_to_write"] = json!(3);
        v["experiments"] = json!([{"id":E1,"archived":false,"shape":"new"},{"id":E2,"archived":false}]);
    });
    fx.put(&labels1(), b"{\"format\":\"tally-labels\",\"a wholly new shape\":true}".to_vec());
    fx.put(&Slot::Labels(E2.into()), b"[\"not even an object\"]".to_vec());
    let r = fx.report();
    assert_eq!(r.access, Access::RawOnly);
    assert!(r.sound() && r.newer, "{:?}", show(&r));
    fx.put(&Slot::Table(S2.into()), b",c1\nr1,6\n".to_vec());
    let r = fx.report();
    assert!(has(&r, Check::K8, "1.6.3-table-sha256"), "K8 still runs in full");
    let mut p = fx.project();
    p.update_file(&Slot::Table(S1.into()).id(), b",c1\n".to_vec()).unwrap();
    assert!(has(&check(&p), Check::K7, "3.1-fingerprint"), "K7 still runs in full");

    // A higher `checks.json` version: newer in a newer layout, dead in layout 1.
    for (layout, dead_file) in [(2, false), (1, true)] {
        let mut fx = sound();
        fx.edit(&Slot::Project, |v| v["layout"] = json!(layout));
        let mut p = fx.project();
        let mut v: Value = serde_json::from_slice(p.file(tally::CHECKS_ID).unwrap()).unwrap();
        v["version"] = json!(2);
        p.update_file(tally::CHECKS_ID, serde_json::to_vec(&v).unwrap()).unwrap();
        let r = check(&p);
        assert_eq!(r.dead_file, dead_file, "layout {layout}: {:?}", show(&r));
        // The version is never lowered by a save.
        tally::write_checks(&mut p, None, None).unwrap();
        let v: Value = serde_json::from_slice(p.file(tally::CHECKS_ID).unwrap()).unwrap();
        assert_eq!(v["version"], 2);
    }
    assert_eq!((tally::LAYOUT, tally::NEEDS, tally::NEEDS_TO_WRITE), (1, 1, 1));
}

#[test]
fn versions_1_9_each_experiment_keeps_its_own_layout() {
    // E2 was written by a newer Tally; E1 was not. An unknown value is newer in E2 and dead in E1.
    let mut fx = sound();
    fx.edit(&Slot::Project, |v| v["layout"] = json!(2));
    fx.edit(&Slot::Experiment(E2.into()), |v| {
        v["layout"] = json!(2);
        v["way_in"] = json!("a-new-way");
    });
    let r = fx.report();
    assert!(r.sound() && r.newer, "{:?}", show(&r));
    fx.edit(&Slot::Plan(E1.into()), |v| v["status"] = json!("a-new-status"));
    let r = fx.report();
    assert!(has_in(&r, Check::K5, "1.5.6-listed-value", &Slot::Plan(E1.into()).id()));
    assert_eq!(dead(&r), [E1]);
}

// ------------------------------------------------------------------ opening

#[test]
fn open_tells_apart_not_a_tally_file_newer_dead_and_read() {
    let d = dir("tf-open");
    let out = d.join("p.tally");
    // Not dead: a file that is simply not a Tally file.
    for bytes in [&b"just some text"[..], b"", b"PK", b"%PDF-1.7"] {
        fs::write(&out, bytes).unwrap();
        assert!(matches!(tally::open(&out).unwrap(), Opened::NotATallyFile));
    }
    assert!(tally::open(d.join("missing.tally")).is_err());
    // Not dead: a newer container.
    let newer = common::zip_bytes(&[("mimetype", common::MIME), ("manifest.json", br#"{"format_version":2,"project_name":"x"}"#)], &common::Bend::default());
    fs::write(&out, newer).unwrap();
    assert!(matches!(tally::open(&out).unwrap(), Opened::NewerContainer));
    // Dead: the container fails. One failure, with the check's code and the rule's code.
    tally::save(&mut sound().work(), &out).unwrap();
    let mut bytes = fs::read(&out).unwrap();
    bytes.extend_from_slice(b"appended");
    fs::write(&out, &bytes).unwrap();
    let Opened::Dead { report, file_sha256 } = tally::open(&out).unwrap() else { panic!("not dead") };
    assert!(report.dead_file && !report.sound());
    assert_eq!(report.reasons(), ["not-a-container"]);
    assert_eq!(report.failures[0].rule, "end-record");
    assert_eq!(file_sha256, Some(sha256_hex(&bytes)));
    // Another program's file in the same container is not a Tally project.
    let mut other = Project::new("x");
    other.add_file("folio", "a", "folio/a.json", "application/json", b"{}".to_vec()).unwrap();
    other.write(&out).unwrap();
    let Opened::Dead { report, .. } = tally::open(&out).unwrap() else { panic!("not dead") };
    assert_eq!((report.reasons(), report.failures[0].rule), (vec!["manifest"], "other-module"));
    // An empty Tally container has no project.json: dead by K5 and K7, never a panic.
    Project::new("x").write(&out).unwrap();
    let Opened::Read { work, .. } = tally::open(&out).unwrap() else { panic!("not read") };
    assert!(work.at_open().dead_file);
    done(&d);
}

// ------------------------------------------------------------------ fix round 1

#[test]
fn fix_6_a_sheet_whose_source_or_table_is_absent_and_not_left_out_fails_k6() {
    // S2 is used by E2 only and no seal covers it: nothing else in the file would notice.
    for gone in [vec![Slot::Table(S2.into())], vec![Slot::Source(S2.into()), Slot::Table(S2.into())]] {
        let mut fx = sound();
        for slot in &gone {
            fx.remove(&slot.id());
        }
        let r = fx.report();
        for slot in &gone {
            assert!(
                r.failures.iter().any(|f| f.check == Check::K6 && f.rule == "3.1-raw-absent" && f.file == slot.id() && f.place == Place::Sheet(S2.into())),
                "{} absent: {:?}",
                slot.id(),
                show(&r)
            );
        }
        // The sheet has failed its own check: every experiment that uses it is dead, no other.
        assert!(r.failed_sheets.contains(S2) && !r.dead_file);
        assert_eq!(dead(&r), [E2]);
    }
    // Only the source absent.
    let mut fx = sound();
    fx.remove(&Slot::Source(S2.into()).id());
    assert!(has_in(&fx.report(), Check::K6, "3.1-raw-absent", &Slot::Source(S2.into()).id()));
    // The same for a sheet that a seal covers.
    let mut fx = sound();
    fx.remove(&Slot::Source(S1.into()).id());
    let r = fx.report();
    assert!(has_in(&r, Check::K6, "3.1-raw-absent", &Slot::Source(S1.into()).id()) && r.failed_sheets.contains(S1));
    // Left out on purpose and named (an export without the data, 1.11): never a failed check.
    let mut p = sound().bare();
    let mut left = Vec::new();
    for slot in [Slot::Source(S2.into()), Slot::Table(S2.into())] {
        let bytes = p.remove_file(&slot.id()).unwrap();
        left.push(tally::LeftOut { id: slot.id(), sha256: sha256_hex(&bytes), bytes: bytes.len() as u64 });
    }
    tally::write_checks(&mut p, None, Some(&left)).unwrap();
    let r = check(&p);
    assert!(r.sound(), "{:?}", show(&r));
    // The optional files of a sheet may be absent: `shown.csv` always, `edits.jsonl` while nothing was changed.
    let r = sound().report();
    assert!(r.sound() && !sound().files.contains_key(&Slot::Edits(S2.into()).id()) && !sound().files.contains_key(&Slot::Shown(S1.into()).id()));
}

fn run_line(change: impl FnOnce(&mut Value)) -> String {
    let mut v = json!({"at":T,"test":"t-test","name":"Welch t test","alpha":"0.05","control":"A","pairs":3,"p":"0.0123","shown":"0.012",
        "dataSha":sha256_hex(b"data"),"planSha":sha256_hex(b"plan"),"reason":"a typing slip was put right"});
    change(&mut v);
    serde_json::to_string(&v).unwrap()
}

fn with_runs(text: &str) -> Report {
    let mut fx = sound();
    fx.put(&Slot::Runs(E2.into()), text.as_bytes().to_vec());
    fx.report()
}

#[test]
fn fix_7_runs_jsonl_1_6_13_one_strict_json_object_per_line() {
    let runs = Slot::Runs(E2.into());
    // Two runs; in the second nothing but the moment and the test was recorded: nulls, never made up.
    let nulls = run_line(|v| {
        for f in ["name", "alpha", "control", "pairs", "p", "shown", "dataSha", "planSha", "reason"] {
            v[f] = Value::Null;
        }
    });
    let good = format!("{}\n{nulls}\n", run_line(|_| {}));
    let r = with_runs(&good);
    assert!(r.sound(), "{:?}", show(&r));
    // The file is optional, and may be empty.
    assert!(sound().report().sound() && with_runs("").sound());
    // A field this version does not name is kept and never fails (1.5 rule 6).
    assert!(with_runs(&format!("{}\n", run_line(|v| v["later"] = json!({"x":1.10})))).sound());

    // Each of these fails K5, in the experiment that holds the file, and nowhere else.
    let bad: Vec<(&str, String)> = vec![
        ("1.6.13-runs-bytes", good.trim_end().to_string()),
        ("1.6.13-runs-bytes", format!("{good}\n")),
        ("1.6.13-runs-bytes", format!("\n{good}")),
        ("1.6.13-runs-bytes", good.replace('\n', "\r\n")),
        ("1.6.13-runs-bytes", "not json\n".to_string()),
        ("1.6.13-runs-bytes", "[1]\n".to_string()),
        ("1.6.13-runs-bytes", format!(" {}\n", run_line(|_| {}))),
        ("1.5.1-json", "{not json}\n".to_string()),
        ("1.5.2-repeated-field", format!("{}\n", run_line(|_| {}).replacen("{", "{\"at\":\"x\",", 1))),
        ("1.5.4-moment", format!("{}\n", run_line(|v| v["at"] = json!("2026-11-28T10:00:00.123Z")))),
        ("1.5.6-type", format!("{}\n", run_line(|v| v["at"] = Value::Null))),
        ("1.5.6-type", format!("{}\n", run_line(|v| v["test"] = Value::Null))),
        ("1.5.6-type", format!("{}\n", run_line(|v| v["alpha"] = json!(0.05)))),
        ("1.5.6-type", format!("{}\n", run_line(|v| v["p"] = json!(0.0123)))),
        ("1.5.6-type", format!("{}\n", run_line(|v| v["pairs"] = json!("3")))),
        ("1.5.6-type", format!("{}\n", run_line(|v| v["pairs"] = json!(-1)))),
        ("1.5.6-type", format!("{}\n", run_line(|v| v["shown"] = json!(true)))),
        ("1.5.6-fingerprint", format!("{}\n", run_line(|v| v["dataSha"] = json!("abc")))),
        ("1.5.6-fingerprint", format!("{}\n", run_line(|v| v["planSha"] = json!(sha256_hex(b"x").to_uppercase())))),
        ("1.5.6-length", format!("{}\n", run_line(|v| v["reason"] = json!("x".repeat(501))))),
        ("1.5.6-length", format!("{}\n", run_line(|v| v["test"] = json!("")))),
    ];
    for (rule, text) in bad {
        let r = with_runs(&text);
        assert!(
            r.failures.iter().any(|f| f.check == Check::K5 && f.rule == rule && f.file == runs.id() && f.place == Place::Experiment(E2.into())),
            "{rule} {text:?}: {:?}",
            show(&r)
        );
        assert_eq!(dead(&r), [E2], "{rule}");
        assert!(!r.dead_file);
    }
    // Every one of the eleven fields is required on every line.
    for field in tally::RUN_FIELDS {
        let r = with_runs(&format!("{}\n", run_line(|v| {
            v.as_object_mut().unwrap().remove(field);
        })));
        assert!(r.failures.iter().any(|f| f.rule == "1.5.6-required" && f.detail.ends_with(field)), "{field}: {:?}", show(&r));
    }
    // The second line is judged as well as the first, and named by its number.
    let r = with_runs(&format!("{}\n{}\n", run_line(|_| {}), run_line(|v| v["at"] = json!("soon"))));
    assert!(r.failures.iter().any(|f| f.rule == "1.5.4-moment" && f.detail.starts_with("line 2: ")), "{:?}", show(&r));
    // The wrong media type on this path fails K4 like any other place of the table.
    let mut fx = sound();
    fx.files.insert(runs.id(), (runs.path(), tally::JSON_MEDIA_TYPE.to_string(), good.clone().into_bytes()));
    assert!(fx.report().failures.iter().any(|f| f.check == Check::K4));
    // It is fingerprinted like every other file (K7).
    let mut p = sound().project();
    p.add_file("tally", &runs.id(), &runs.path(), runs.media_type(), good.into_bytes()).unwrap();
    assert!(has(&check(&p), Check::K7, "3.1-present-not-listed"));
}

#[test]
fn fix2_1_runs_jsonl_left_out_of_an_export_and_named_is_never_a_failed_check() {
    // SPEC 1.11 (fix round 2): with "Include the data" unticked the runs stay behind with the results.
    let mut fx = sound();
    fx.put(&Slot::Runs(E1.into()), format!("{}\n", run_line(|_| {})).into_bytes());
    let mut p = fx.bare();
    let slot = Slot::Runs(E1.into());
    let bytes = p.remove_file(&slot.id()).unwrap();
    let left = [tally::LeftOut { id: slot.id(), sha256: sha256_hex(&bytes), bytes: bytes.len() as u64 }];
    tally::write_checks(&mut p, None, Some(&left)).unwrap();
    let r = check(&p);
    assert!(r.sound(), "{:?}", show(&r));
}

#[test]
fn a_file_over_the_size_limit_is_refused_before_it_is_fingerprinted() {
    // Fuzz note (29 Nov 2026): the whole file was hashed before its size was checked.
    // A sparse file costs no disk; reading it to hash would take seconds.
    let d = dir("open-too-large");
    let out = d.join("big.tally");
    let mut f = fs::File::create(&out).unwrap();
    std::io::Write::write_all(&mut f, b"PK\x03\x04").unwrap();
    f.set_len((1u64 << 30) + (64 << 20) + 1).unwrap();
    drop(f);
    let started = std::time::Instant::now();
    let Opened::Dead { report, file_sha256 } = tally::open(&out).unwrap() else { panic!("not dead") };
    assert_eq!(report.failures[0].rule, "file-size");
    assert_eq!(file_sha256, None);
    assert!(started.elapsed() < std::time::Duration::from_millis(500), "took {:?}", started.elapsed());
    done(&d);
}

#[cfg(unix)]
#[test]
fn something_that_is_not_a_plain_file_is_not_opened() {
    // Fix round 1 (29 Nov 2026): a FIFO blocked the open, and a device could be read without end.
    let d = dir("open-not-a-file");
    let fifo = d.join("pipe.tally");
    assert!(std::process::Command::new("mkfifo").arg(&fifo).status().unwrap().success());
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || tx.send(matches!(tally::open(&fifo), Ok(Opened::NotATallyFile))).unwrap());
    assert_eq!(rx.recv_timeout(std::time::Duration::from_secs(3)), Ok(true), "a FIFO is not a Tally file, and opening it must not wait");
    assert!(matches!(tally::open("/dev/zero").unwrap(), Opened::NotATallyFile));
    assert!(matches!(tally::open(&d).unwrap(), Opened::NotATallyFile), "a folder");
    done(&d);
}
