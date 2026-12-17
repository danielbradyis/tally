//! A whole, sound Tally project for the tests: two experiments that share one sheet.
//!
//! Experiment E1 is the worked example of SPEC 1.6.8: larvae in cages, the diet given per
//! cage, cage numbers that restart under each diet. It holds a data seal over sheet S1 at
//! edit 1. Experiment E2 uses S1 and S2, has no seal and its unit is not set.
#![allow(dead_code)]

use oscail_format::tally::{self, sha256_hex, Slot};
use oscail_format::Project;
use serde_json::{json, Value};
use std::collections::BTreeMap;

pub const P: &str = "ffffffff-ffff-4fff-8fff-ffffffffffff";
pub const S1: &str = "11111111-1111-4111-8111-111111111111";
pub const S2: &str = "22222222-2222-4222-8222-222222222222";
pub const E1: &str = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
pub const E2: &str = "bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb";
pub const A1: &str = "cccccccc-cccc-4ccc-accc-cccccccccccc";
pub const R1: &str = "dddddddd-dddd-4ddd-bddd-dddddddddddd";
pub const F1: &str = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
/// The record ID of E1's data seal.
pub const SEAL: &str = "R-0001-data";
pub const KEY: &str = "ed25519-0123456789abcdef0123456789abcdef";
pub const T: &str = "2026-11-28T10:00:00Z";
pub const NAME: &str = "Larvae";

pub const TABLE_1: &str = ",c1,c2,c3,c4\nr1,A,1,1,10.1\nr2,A,1,2,\"10,3\"\nr3,B,1,1,12.0\nr4,B,1,2,\"say \"\"hi\"\"\nthere\"\n";
pub const TABLE_2: &str = ",c1\nr1,5\n";

pub fn seal_file_id() -> String {
    format!("tally-seal:{SEAL}")
}
pub fn trail_file_id() -> String {
    format!("tally-trail:{KEY}.jsonl")
}

fn bytes(v: &Value) -> Vec<u8> {
    serde_json::to_vec(v).unwrap()
}

/// One line of an edit log, in canonical form, without its line feed.
pub fn edit_line(v: &Value) -> String {
    // serde_json writes a map's keys in sorted order and no white space: canonical for
    // the plain ASCII used here.
    serde_json::to_string(v).unwrap()
}

/// The two lines of S1's edit log.
pub fn edit_lines() -> (String, String) {
    let one = edit_line(&json!({"n":1,"prev":sha256_hex(TABLE_1.as_bytes()),"at":T,"kind":"correct","value":format!("{S1}/c4/r1"),
        "row":null,"column":null,"old":"10.1","new":"10.2","reason":"typing slip","trail_entry":null}));
    let two = edit_line(&json!({"n":2,"prev":sha256_hex(one.as_bytes()),"at":T,"kind":"add-row","value":null,
        "row":"r5","column":null,"old":null,"new":null,"reason":null,"trail_entry":null}));
    (one, two)
}

/// The files of a project, by manifest id, before `checks.json` is made.
#[derive(Clone)]
pub struct Fx {
    pub name: String,
    /// id to (path, media type, bytes); seals, trails and people files by their container ids.
    pub files: BTreeMap<String, (String, String, Vec<u8>)>,
}

impl Fx {
    pub fn put(&mut self, slot: &Slot, data: Vec<u8>) {
        self.files.insert(slot.id(), (slot.path(), slot.media_type().to_string(), data));
    }
    pub fn put_json(&mut self, slot: &Slot, v: &Value) {
        self.put(slot, bytes(v));
    }
    pub fn get(&self, slot: &Slot) -> &[u8] {
        &self.files[&slot.id()].2
    }
    pub fn json(&self, slot: &Slot) -> Value {
        serde_json::from_slice(self.get(slot)).unwrap()
    }
    /// Changes one JSON file in place.
    pub fn edit(&mut self, slot: &Slot, change: impl FnOnce(&mut Value)) -> &mut Self {
        let mut v = self.json(slot);
        change(&mut v);
        self.put_json(slot, &v);
        self
    }
    pub fn remove(&mut self, id: &str) -> &mut Self {
        assert!(self.files.remove(id).is_some(), "no file {id}");
        self
    }

    /// The project without `checks.json`.
    pub fn bare(&self) -> Project {
        let mut p = Project::new(&self.name);
        for (id, (path, media, data)) in &self.files {
            if let Some(record) = id.strip_prefix("tally-seal:") {
                p.add_tally_seal(record, data.clone()).unwrap();
            } else if let Some(name) = id.strip_prefix("tally-trail:") {
                p.put_tally_trail(name, data.clone()).unwrap();
            } else if let Some(name) = id.strip_prefix("tally-people:") {
                p.put_tally_people(name, data.clone()).unwrap();
            } else {
                p.add_file(tally::MODULE, id, path, media, data.clone()).unwrap();
            }
        }
        p
    }

    /// The project with a fresh `checks.json`.
    pub fn project(&self) -> Project {
        let mut p = self.bare();
        tally::write_checks(&mut p, None, None).unwrap();
        p
    }

    /// The project as new work, ready for a first save.
    pub fn work(&self) -> tally::Work {
        new_work(self.project())
    }

    /// The report of the project with a fresh `checks.json`.
    pub fn report(&self) -> tally::Report {
        tally::check(&self.project())
    }
}

/// A project the program built itself, as new work.
pub fn new_work(project: Project) -> tally::Work {
    let mut w = tally::Work::new(&project.manifest.project_name);
    w.project = project;
    w
}

pub fn source(sheet: &str, table: &str, kind: &str) -> Value {
    let original = if kind == "file" {
        json!({"name":"weights.xlsx","bytes":20480,"modified":"2026-11-01T09:00:00Z","sha256":sha256_hex(b"the original file")})
    } else {
        Value::Null
    };
    json!({"format":"tally-source","id":sheet,"kind":kind,"read_at":T,"original":original,
        "reader":{"name":"xlsx","version":"1","settings":{"sheet":"Sheet1","date_system":1900}},
        "table_sha256":sha256_hex(table.as_bytes()),"recovered_from":null})
}

pub fn column(id: &str, name: &str, kind: &str) -> Value {
    json!({"id":id,"name":name,"unit":"","type":kind,"decimal_mark":".","date_form":null,"missing_codes":["NA"]})
}

pub fn experiment(id: &str, name: &str, uses: Value, seals: Value, state: &str) -> Value {
    json!({"format":"tally-experiment","id":id,"layout":1,"name":name,"way_in":"design","created":T,"uses":uses,
        "seals":seals,"trails":[KEY],"state":state,"copied_from":null,"recovered_from":null})
}

pub fn plan(id: &str) -> Value {
    json!({"format":"tally-plan-file","id":id,"question_set":{"id":"core","version":"3"},
        "answers":{"q1":"weight","organisms":[{"organism":"Plasmodium berghei","strain":"ANKA"}]},
        "derived":{"unit":{"word":"holder"}},"status":"written","written_on":"2026-11-20","seal":null,
        "main_organism":{"pack":null,"organism":null,"words_used":{}},
        "other_organisms":[{"organism":"Plasmodium berghei","strain":"ANKA","role":"given","source":"shared"}]})
}

/// Labels with the unit not set and nothing labelled, for the sheets given.
pub fn bare_labels(id: &str, sheets: &[&str]) -> Value {
    let by: Vec<Value> = sheets.iter().map(|s| json!({"sheet":s,"roles":[],"levels":[],"unit_set_by":"not-set","treatments":[]})).collect();
    json!({"format":"tally-labels","id":id,"by_sheet":by,"exclusions":[]})
}

/// The sound project.
pub fn sound() -> Fx {
    let mut fx = Fx { name: NAME.to_string(), files: BTreeMap::new() };
    let (one, two) = edit_lines();
    let edits = format!("{one}\n{two}\n");

    // The sheets.
    let settings_1 = json!({"format":"tally-sheet","id":S1,"name":"Weights","columns":[
        column("c1","Diet","category"), column("c2","Cage","category"), column("c3","Larva","category"), column("c4","Weight","number")],
        "calculated":[{"id":"c5","name":"Double","unit":"mg","formula":"c4*2","grammar":1}]});
    fx.put_json(&Slot::SheetSettings(S1.into()), &settings_1);
    fx.put_json(&Slot::Source(S1.into()), &source(S1, TABLE_1, "file"));
    fx.put(&Slot::Table(S1.into()), TABLE_1.as_bytes().to_vec());
    fx.put(&Slot::Edits(S1.into()), edits.clone().into_bytes());
    fx.put_json(&Slot::SheetSettings(S2.into()), &json!({"format":"tally-sheet","id":S2,"name":"Counts","columns":[column("c1","Count","number")],"calculated":[]}));
    fx.put_json(&Slot::Source(S2.into()), &source(S2, TABLE_2, "typed"));
    fx.put(&Slot::Table(S2.into()), TABLE_2.as_bytes().to_vec());
    let sha = |fx: &Fx, slot: Slot| sha256_hex(fx.get(&slot));
    let (table_1, settings_1_sha) = (sha256_hex(TABLE_1.as_bytes()), sha(&fx, Slot::SheetSettings(S1.into())));
    let settings_2_sha = sha(&fx, Slot::SheetSettings(S2.into()));

    // Experiment E1: larvae in cages.
    let uses_1 = json!([{"sheet":S1,"table_sha256":table_1,"settings_sha256":settings_1_sha,"pinned_at":1}]);
    fx.put_json(&Slot::Experiment(E1.into()), &experiment(E1, "Diet and weight", uses_1, json!([SEAL]), "view-only"));
    fx.put_json(&Slot::Plan(E1.into()), &plan(E1));
    let labels_1 = json!({"format":"tally-labels","id":E1,"by_sheet":[{"sheet":S1,
        "roles":[{"column":"c4","role":"measure"},{"column":"c1","role":"group"},{"column":"c2","role":"identifier"},{"column":"c3","role":"identifier"}],
        "levels":[{"key":"cage","columns":["c1","c2"],"word":"holder","kind":"unit"},{"key":"larva","columns":["c3"],"word":"subject","kind":"sample"}],
        "unit_set_by":"person","treatments":[{"column":"c1","given_to":"cage","varies":"between"}]}],
        "exclusions":[{"target":format!("{S1}/r4"),"reason":"escaped","at":T,"trail_entry":null},
                      {"target":format!("{S1}/c4/r2"),"reason":"scale not zeroed","at":T,"trail_entry":"t-9"}]});
    fx.put_json(&Slot::Labels(E1.into()), &labels_1);
    fx.put_json(&Slot::Analysis(E1.into(), A1.into()), &json!({"format":"tally-analysis","id":A1,"name":"Weight by diet",
        "test":{"id":"t-test","source":"built-in","version":"1"},"sheet":S1,
        "inputs":[{"role":"measure","column":"c4"},{"role":"group","column":"c1"}],"options":{"paired":false},"created":T}));
    let (analysis_sha, labels_sha) = (sha(&fx, Slot::Analysis(E1.into(), A1.into())), sha(&fx, Slot::Labels(E1.into())));
    fx.put_json(&Slot::Result(E1.into(), R1.into()), &json!({"format":"tally-result","id":R1,"analysis":A1,"at":T,
        "engine":{"name":"tally-engine","version":"1"},"written_by":{"program":"Tally","version":"1.0.0"},
        "test":{"id":"t-test","source":"built-in","version":"1"},"analysis_sha256":analysis_sha,"labels_sha256":labels_sha,
        "used":[{"sheet":S1,"table_sha256":table_1,"at_edit":1,"settings_sha256":settings_1_sha}],
        "n":{"counted_by":"unit","per_group":[{"group":[{"column":"c1","value":"A"}],"units":1,"rows":2},{"group":[{"column":"c1","value":"B"}],"units":1,"rows":1}],
             "per_level":[{"level":"cage","members":2},{"level":"larva","members":3}]},
        "warnings":["shared-source"],"simulated":false,"values":{"t":"1.23"}}));
    fx.put_json(&Slot::FigureRecipe(E1.into(), F1.into()), &json!({"format":"tally-figure","id":F1,"result":R1,"settings":{}}));
    fx.put(&Slot::FigurePicture(E1.into(), F1.into()), b"<svg xmlns=\"http://www.w3.org/2000/svg\"/>".to_vec());
    fx.put_json(&Slot::Report(E1.into()), &json!({"format":"tally-report","id":E1,"parts":[]}));
    // What E1's data seal covers: the sheet at edit 1, with byte copies of the labels and settings.
    fx.put_json(&Slot::SealedList(E1.into(), SEAL.into()), &json!({"format":"tally-sealed-list","experiment":E1,"simulated":false,"recovered":false,
        "labels_sha256":labels_sha,"sheets":[{"sheet":S1,"table_sha256":table_1,"at_edit":1,
        "edits_sha256":sha256_hex(format!("{one}\n").as_bytes()),"settings_sha256":settings_1_sha}]}));
    let labels_copy = fx.get(&Slot::Labels(E1.into())).to_vec();
    fx.put(&Slot::SealedLabels(E1.into(), SEAL.into()), labels_copy);
    let settings_copy = fx.get(&Slot::SheetSettings(S1.into())).to_vec();
    fx.put(&Slot::SealedSheet(E1.into(), SEAL.into(), S1.into()), settings_copy);

    // Experiment E2: follows S1, and has S2 to itself.
    let uses_2 = json!([{"sheet":S1,"table_sha256":table_1,"settings_sha256":settings_1_sha,"pinned_at":null},
                        {"sheet":S2,"table_sha256":sha256_hex(TABLE_2.as_bytes()),"settings_sha256":settings_2_sha,"pinned_at":null}]);
    fx.put_json(&Slot::Experiment(E2.into()), &experiment(E2, "Counts", uses_2, json!([]), "open"));
    let mut plan_2 = plan(E2);
    plan_2["status"] = json!("draft");
    plan_2["written_on"] = Value::Null;
    fx.put_json(&Slot::Plan(E2.into()), &plan_2);
    fx.put_json(&Slot::Labels(E2.into()), &bare_labels(E2, &[S1, S2]));

    // The project, and the container's three opaque slots.
    fx.put_json(&Slot::Project, &json!({"format":"tally-project","id":P,"layout":1,"needs":1,"needs_to_write":1,
        "written_by":{"program":"Tally","version":"1.0.0"},"name":NAME,"created":T,
        "experiments":[{"id":E1,"archived":false},{"id":E2,"archived":false}],"sheets":[S1,S2],"study":null}));
    fx.files.insert(seal_file_id(), (String::new(), String::new(), b"{\"an opaque\":\"sealed file\"}".to_vec()));
    fx.files.insert(trail_file_id(), (String::new(), String::new(), b"{\"entry\":1}\n".to_vec()));
    fx.files.insert(format!("tally-people:{KEY}.json"), (String::new(), String::new(), b"{\"keys\":[]}".to_vec()));
    fx
}
