//! Tests for seal_key.rs (tally/seal/NOTES.md, build plan task 1). The key store is keyring-core's in-memory mock
//! store throughout. `TALLY_WRITE_FIXTURES=1 cargo test fixtures` rewrites tally/seal/test/fixtures/rust-keys/;
//! without it the test fails if the committed fixtures differ from what this code makes.

use super::*;
use ed25519_dalek::{Signature, VerifyingKey};
use presence::PresenceOutcome;
use std::sync::atomic::{AtomicUsize, Ordering};

fn unhex(s: &str) -> Vec<u8> {
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect()
}

fn day(s: &str) -> Day {
    Day::parse(s).unwrap()
}

fn temp_dir() -> PathBuf {
    static N: AtomicUsize = AtomicUsize::new(0);
    let d = std::env::temp_dir().join(format!("tally-seal-key-test-{}-{}", std::process::id(), N.fetch_add(1, Ordering::SeqCst)));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

fn mock_store() -> KeyringStore {
    KeyringStore(keyring_core::mock::Store::new().unwrap())
}

/// A fixed seed per name, for repeatable tests and fixtures (never used outside tests).
fn seed_for(name: &str) -> [u8; 32] {
    let mut s = [0u8; 32];
    s.copy_from_slice(&Sha256::digest(format!("tally seal fixture seed {name}").as_bytes()));
    s
}

/// One computer: its own store and data folder, a settable day and a queue of seeds.
struct Computer {
    store: KeyringStore,
    dir: PathBuf,
    seeds: Mutex<Vec<[u8; 32]>>,
    presence: Scripted,
}

/// The presence check's test double: answers with a set outcome and counts its calls.
struct Scripted {
    outcome: Mutex<PresenceOutcome>,
    calls: AtomicUsize,
}

impl Scripted {
    fn new() -> Scripted {
        Scripted { outcome: Mutex::new(PresenceOutcome::Confirmed), calls: AtomicUsize::new(0) }
    }
}

impl PresenceCheck for Scripted {
    fn confirm(&self, _meaning: &str) -> PresenceOutcome {
        self.calls.fetch_add(1, Ordering::SeqCst);
        *self.outcome.lock().unwrap()
    }
}

impl Computer {
    fn new(seeds: &[&str]) -> Computer {
        Computer { store: mock_store(), dir: temp_dir(), seeds: Mutex::new(seeds.iter().rev().map(|s| seed_for(s)).collect()), presence: Scripted::new() }
    }
    fn on<T>(&self, today: &str, f: impl FnOnce(&SealKeys) -> T) -> T {
        self.on_session(today, Some("p-1"), f)
    }
    fn on_session<T>(&self, today: &str, session: Option<&str>, f: impl FnOnce(&SealKeys) -> T) -> T {
        let random = |out: &mut [u8; 32]| -> Res<()> {
            *out = self.seeds.lock().unwrap().pop().expect("a seed for this test");
            Ok(())
        };
        f(&SealKeys { store: &self.store, dir: &self.dir, today: day(today), random: &random, presence: &self.presence, entry_session: session })
    }
}

fn b64(s: &str) -> Vec<u8> {
    B64.decode(s).unwrap()
}

fn verifies(key_b64: &str, label: &str, payload: &str, sig_b64: &str) -> bool {
    let vk = VerifyingKey::from_bytes(&b64(key_b64).try_into().unwrap()).unwrap();
    let sig = Signature::from_bytes(&b64(sig_b64).try_into().unwrap());
    vk.verify_strict(&signed_message(label, payload.as_bytes()), &sig).is_ok()
}

fn without(v: &Value, fields: &[&str]) -> Value {
    let mut o = v.as_object().unwrap().clone();
    for f in fields {
        o.remove(*f);
    }
    Value::Object(o)
}

fn canon(v: &Value) -> String {
    canonical(v).unwrap()
}

/* ---------- RFC 8032 section 7.1, tests 1 to 3 ---------- */

#[test]
fn rfc8032_vectors() {
    let vectors = [
        (
            "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60",
            "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a",
            "",
            "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b",
        ),
        (
            "4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb",
            "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c",
            "72",
            "92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00",
        ),
        (
            "c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7",
            "fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025",
            "af82",
            "6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a",
        ),
    ];
    for (secret, public, msg, sig) in vectors {
        let sk = SigningKey::from_bytes(&unhex(secret).try_into().unwrap());
        assert_eq!(hex(&sk.verifying_key().to_bytes()), public);
        assert_eq!(hex(&sk.sign(&unhex(msg)).to_bytes()), sig);
    }
}

/* ---------- dates ---------- */

#[test]
fn dates_round_trip_and_two_years() {
    for s in ["1970-01-01", "2000-02-29", "2026-11-19", "2028-02-29", "9999-12-31"] {
        assert_eq!(day(s).to_string(), s);
    }
    assert_eq!(day("1970-01-02").0, 1);
    for bad in ["2026-02-29", "2026-13-01", "2026-1-01", "2026-01-00", "20260101", "2026-01-01 "] {
        assert!(Day::parse(bad).is_none(), "{bad}");
    }
    assert_eq!(expires_of(day("2026-03-10")).to_string(), "2028-03-10");
    assert_eq!(expires_of(day("2028-02-29")).to_string(), "2030-02-28");
    assert_eq!(grace_end_of(day("2026-03-10")).to_string(), "2028-06-08");
}

/* ---------- canonical JSON ---------- */

#[test]
fn canonical_matches_rfc8785_rules() {
    let v = json!({ "b": [true, null, -5, "x"], "a": { "\u{20ac}": 1, "\r": 2, "1": 3 }, "": "\u{1}\"\\\n\t/é" });
    assert_eq!(canon(&v), "{\"\":\"\\u0001\\\"\\\\\\n\\t/é\",\"a\":{\"\\r\":2,\"1\":3,\"€\":1},\"b\":[true,null,-5,\"x\"]}");
    // UTF-16 order: U+1F600 (surrogates D83D...) sorts before U+FB01 although its scalar value is higher.
    assert_eq!(canon(&json!({ "\u{fb01}": 1, "\u{1f600}": 2 })), "{\"\u{1f600}\":2,\"\u{fb01}\":1}");
    assert!(canonical(&json!(1.5)).is_err());
    assert!(canonical(&json!(9007199254740992i64)).is_err());
}

/* ---------- creation ---------- */

#[test]
fn create_makes_list_and_note_that_verify() {
    let c = Computer::new(&["a"]);
    let out = c.on("2026-01-10", |k| k.create("  Aoife  ", "lab PC")).unwrap();
    let key = out["key"].as_str().unwrap();
    assert_eq!(out["owner"], "Aoife");
    assert_eq!(out["expires"], "2028-01-10");
    assert_eq!(out["keyId"].as_str().unwrap().len(), "ed25519:".len() + 32);
    let list = &out["list"];
    let header = json!({ "format": "tally-keys", "version": 1, "listId": out["keyId"], "owner": "Aoife" });
    let ev = &list["events"][0];
    assert_eq!(ev["prev"], sha256_hex(canon(&header).as_bytes()));
    assert_eq!(ev["by"], out["keyId"]);
    assert_eq!(ev["proof"], Value::Null);
    assert_eq!(ev["stamp"], Value::Null);
    assert!(verifies(key, LABEL_KEYLIST, &canon(&without(ev, &["sig", "stamp"])), ev["sig"].as_str().unwrap()));
    let note = &out["note"];
    assert_eq!(note["domain"], LABEL_REVOKE);
    assert!(verifies(key, LABEL_REVOKE, &canon(&without(note, &["sig"])), note["sig"].as_str().unwrap()));
    // A second create on the same computer is refused while the key is usable.
    assert_eq!(c.on("2026-01-11", |k| k.create("Aoife", "")).unwrap_err().code, "seal-key-exists");
    let st = c.on("2026-01-11", |k| k.status()).unwrap();
    assert_eq!(st["canSeal"], true);
    assert_eq!(st["current"]["key"], key);
}

#[test]
fn create_refuses_bad_names() {
    let c = Computer::new(&["a"]);
    assert_eq!(c.on("2026-01-10", |k| k.create("   ", "")).unwrap_err().code, "seal-bad-text");
    assert_eq!(c.on("2026-01-10", |k| k.create("A\u{7}", "")).unwrap_err().code, "seal-bad-text");
    assert_eq!(c.on("2026-01-10", |k| k.create("A", &"x".repeat(101))).unwrap_err().code, "seal-bad-text");
    assert_eq!(c.on("2026-01-10", |k| k.create("Ann\u{202e}eM", "")).unwrap_err().code, "seal-bad-text");
}

/* ---------- signing: the label, the payload checks ---------- */

fn seal_payload(info: &Value, signer: &str) -> String {
    canon(&json!({
        "format": "tally-seal", "version": 3, "alg": "Ed25519", "domain": LABEL_SEAL, "key": info["key"],
        "keyId": info["keyId"], "signer": signer, "id": "rec-1", "fingerprint": "00", "keys": "11",
    }))
}

#[test]
fn signature_always_covers_the_label() {
    let c = Computer::new(&["a"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    let payload = seal_payload(&out, "Aoife");
    let sig = c.on("2026-01-10", |k| k.sign("seal", &payload)).unwrap();
    let key = out["key"].as_str().unwrap();
    assert!(verifies(key, LABEL_SEAL, &payload, &sig));
    let vk = VerifyingKey::from_bytes(&b64(key).try_into().unwrap()).unwrap();
    assert!(vk.verify_strict(payload.as_bytes(), &Signature::from_bytes(&b64(&sig).try_into().unwrap())).is_err(), "bare payload must not verify");
    assert!(!verifies(key, LABEL_KEYLIST, &payload, &sig));
}

#[test]
fn payload_checks_refuse() {
    let c = Computer::new(&["a"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    let sign = |kind: &str, p: &str| c.on("2026-01-10", |k| k.sign(kind, p)).unwrap_err().code;
    let good = seal_payload(&out, "Aoife");
    // The payload's domain differs from the kind's label.
    assert_eq!(sign("keylist", &good), "seal-domain-wrong");
    assert_eq!(sign("join", &good), "seal-domain-wrong");
    assert_eq!(sign("revoke", &good), "seal-domain-wrong");
    let swap = |from: &str, to: &str| good.replace(from, to);
    assert_eq!(sign("seal", &swap(LABEL_SEAL, LABEL_KEYLIST)), "seal-domain-wrong");
    assert_eq!(sign("seal", &swap("\"Ed25519\"", "\"Ed25519ph\"")), "seal-alg-wrong");
    assert_eq!(sign("stamp", &good), "seal-kind-unknown");
    // Not canonical: spaces, reordered, or a repeated field.
    assert_eq!(sign("seal", &good.replacen(',', ", ", 1)), "seal-payload-bad");
    assert_eq!(sign("seal", &good.replacen("{", "{\"id\":\"x\",", 1)), "seal-payload-bad");
    assert_eq!(sign("seal", "[1]"), "seal-payload-bad");
    assert_eq!(sign("seal", &"a".repeat(MAX_PAYLOAD + 1)), "seal-payload-bad");
    // A key that is not this computer's.
    let other = json!({ "key": B64.encode([9u8; 32]), "keyId": "ed25519:00000000000000000000000000000000" });
    assert_eq!(sign("seal", &seal_payload(&other, "Aoife")), "seal-key-not-here");
    let wrong_key = json!({ "key": B64.encode([9u8; 32]), "keyId": out["keyId"] });
    assert_eq!(sign("seal", &seal_payload(&wrong_key, "Aoife")), "seal-key-not-here");
    // Events must be dated today.
    let ev = canon(&json!({ "alg": "Ed25519", "domain": LABEL_KEYLIST, "type": "revoke", "by": out["keyId"], "date": "2026-01-09" }));
    assert_eq!(sign("keylist", &ev), "seal-date-wrong");
}

/* ---------- expiry and grace edges ---------- */

fn event_on(by: &Value, date: &str) -> String {
    canon(&json!({ "alg": "Ed25519", "domain": LABEL_KEYLIST, "type": "revoke", "by": by, "date": date }))
}

#[test]
fn expiry_and_grace_edges() {
    let c = Computer::new(&["a"]);
    let out = c.on("2026-03-10", |k| k.create("Aoife", "")).unwrap();
    let seal = seal_payload(&out, "Aoife");
    // The day of `expires` seals; the day after does not.
    assert!(c.on("2028-03-10", |k| k.sign("seal", &seal)).is_ok());
    assert_eq!(c.on("2028-03-11", |k| k.sign("seal", &seal)).unwrap_err().code, "seal-key-expired");
    // Events: grace day 90 signs, day 91 does not.
    assert_eq!(c.on("2028-03-10", |k| k.status()).unwrap()["canSeal"], true);
    let d90 = "2028-06-08";
    assert!(c.on(d90, |k| k.sign("keylist", &event_on(&out["keyId"], d90))).is_ok());
    let d91 = "2028-06-09";
    assert_eq!(c.on(d91, |k| k.sign("keylist", &event_on(&out["keyId"], d91))).unwrap_err().code, "seal-key-past-grace");
    assert_eq!(c.on(d91, |k| k.join_request()).unwrap_err().code, "seal-key-past-grace");
    assert_eq!(c.on(d91, |k| k.rotate()).unwrap_err().code, "seal-key-past-grace");
    let st = c.on(d91, |k| k.status()).unwrap();
    assert_eq!((st["canSeal"].clone(), st["canSignEvents"].clone()), (json!(false), json!(false)));
    // Past its grace, the key may be replaced by a new one (a new list).
    let c2 = Computer { seeds: Mutex::new(vec![seed_for("a2")]), ..c };
    assert!(c2.on(d91, |k| k.create("Aoife", "")).is_ok());
}

#[test]
fn key_made_on_29_february() {
    let c = Computer::new(&["leap"]);
    let out = c.on("2028-02-29", |k| k.create("Aoife", "")).unwrap();
    assert_eq!(out["expires"], "2030-02-28");
    assert_eq!(out["list"]["events"][0]["expires"], "2030-02-28");
    let seal = seal_payload(&out, "Aoife");
    assert!(c.on("2030-02-28", |k| k.sign("seal", &seal)).is_ok());
    assert_eq!(c.on("2030-03-01", |k| k.sign("seal", &seal)).unwrap_err().code, "seal-key-expired");
    // 2030-02-28 plus 90 days is 2030-05-29.
    assert!(c.on("2030-05-29", |k| k.sign("keylist", &event_on(&out["keyId"], "2030-05-29"))).is_ok());
    assert!(c.on("2030-05-30", |k| k.sign("keylist", &event_on(&out["keyId"], "2030-05-30"))).is_err());
}

#[test]
fn rotation_offer_starts_30_days_before() {
    let c = Computer::new(&["a"]);
    c.on("2026-03-10", |k| k.create("Aoife", "")).unwrap();
    assert_eq!(c.on("2028-02-08", |k| k.status()).unwrap()["offerRotation"], false);
    assert_eq!(c.on("2028-02-09", |k| k.status()).unwrap()["offerRotation"], true);
}

/* ---------- the pointer and the key store must agree ---------- */

#[test]
fn pointer_and_store_mismatch_is_refused() {
    let c = Computer::new(&["a", "b"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    let seal = seal_payload(&out, "Aoife");
    let msg = "Tally's record of your key does not match the key on this computer.";
    // A different key in the store.
    let saved = c.store.get(CURRENT).unwrap().unwrap();
    c.store.set(CURRENT, &encode_secret(&seed_for("b"), day("2026-01-10"))).unwrap();
    let e = c.on("2026-01-10", |k| k.sign("seal", &seal)).unwrap_err();
    assert_eq!((e.code, e.message.as_str()), ("seal-key-mismatch", msg));
    // The right key with another creation date.
    c.store.set(CURRENT, &encode_secret(&saved[..32].try_into().unwrap(), day("2026-01-11"))).unwrap();
    assert_eq!(c.on("2026-01-10", |k| k.sign("seal", &seal)).unwrap_err().code, "seal-key-mismatch");
    // No key in the store at all.
    c.store.delete(CURRENT).unwrap();
    assert_eq!(c.on("2026-01-10", |k| k.sign("seal", &seal)).unwrap_err().code, "seal-key-mismatch");
    assert_eq!(c.on("2026-01-10", |k| k.join_request()).unwrap_err().code, "seal-key-mismatch");
    // A pointer edited to name another key.
    c.store.set(CURRENT, &saved).unwrap();
    let path = c.dir.join(POINTER);
    let text = std::fs::read_to_string(&path).unwrap();
    std::fs::write(&path, text.replace(out["key"].as_str().unwrap(), &B64.encode([9u8; 32]))).unwrap();
    assert_eq!(c.on("2026-01-10", |k| k.rotate()).unwrap_err().code, "seal-key-mismatch");
    // A damaged pointer.
    std::fs::write(&path, "{").unwrap();
    assert_eq!(c.on("2026-01-10", |k| k.status()).unwrap_err().code, "seal-key-mismatch");
    // No pointer, but a key in the store (a first creation that stopped part way): create replaces it.
    std::fs::remove_file(&path).unwrap();
    let c = Computer { seeds: Mutex::new(vec![seed_for("c")]), ..c };
    let again = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    assert!(c.on("2026-01-10", |k| k.sign("seal", &seal_payload(&again, "Aoife"))).is_ok());
}

/// A rotation that stopped after storing the new key but before saving the pointer is undone (review round 1).
#[test]
fn interrupted_rotation_is_undone() {
    let c = Computer::new(&["a", "a2"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    let pointer = std::fs::read(c.dir.join(POINTER)).unwrap();
    c.on("2027-12-20", |k| k.rotate()).unwrap();
    std::fs::write(c.dir.join(POINTER), &pointer).unwrap();
    let seal = seal_payload(&out, "Aoife");
    let sig = c.on("2027-12-21", |k| k.sign("seal", &seal)).unwrap();
    assert!(verifies(out["key"].as_str().unwrap(), LABEL_SEAL, &seal, &sig));
    assert!(c.store.get(PREVIOUS).unwrap().is_none());
    // Stopped after storing only `previous`: also undone.
    c.store.set(PREVIOUS, &c.store.get(CURRENT).unwrap().unwrap()).unwrap();
    assert!(c.on("2027-12-21", |k| k.join_request()).is_ok());
    assert!(c.store.get(PREVIOUS).unwrap().is_none());
}

#[test]
fn seal_signer_must_be_the_owner() {
    let c = Computer::new(&["a"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    assert_eq!(c.on("2026-01-10", |k| k.sign("seal", &seal_payload(&out, "Bríd"))).unwrap_err().code, "seal-signer-wrong");
}

#[test]
fn store_errors_say_no_key_store() {
    let e = store_error(keyring_core::Error::NoStorageAccess(Box::new(std::io::Error::other("locked"))));
    assert_eq!(e.code, "seal-no-key-store");
    assert!(e.message.starts_with("This computer has no unlocked key store"));
    assert_eq!(store_error(keyring_core::Error::BadEncoding(vec![1, 2, 3])).message, "The key store on this computer refused the request.");
}

/* ---------- import ---------- */

#[test]
fn import_list_checks_this_computers_key() {
    let a = Computer::new(&["a"]);
    let b = Computer::new(&["b"]);
    let la = a.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    b.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    let refuse = |c: &Computer, l: &Value| c.on("2026-01-10", |k| k.import_list(&l.to_string())).unwrap_err().message;
    assert_eq!(refuse(&b, &la["list"]), "This key list does not contain this computer's key.");
    assert_eq!(refuse(&b, &json!({ "format": "x" })), "This is not a Tally key list.");
    let mut other_owner = la["list"].clone();
    other_owner["owner"] = json!("Bríd");
    assert_eq!(refuse(&a, &other_owner), "This key list belongs to someone else.");
    let mut revoked = la["list"].clone();
    revoked["events"].as_array_mut().unwrap().push(json!({ "type": "revoke", "keyId": la["keyId"] }));
    assert_eq!(refuse(&a, &revoked), "This key list withdraws this computer's key.");
    assert!(a.on("2026-01-10", |k| k.import_list(&la["list"].to_string())).is_ok());
}

/* ---------- the full flow (join, rotation, revoke), which also makes task 2's fixtures ---------- */

const OWNER: &str = "Aoife N\u{ed} Bhriain";

fn append_event(list: &mut Value, mut core: Map<String, Value>, sig: String) {
    let events = list["events"].as_array_mut().unwrap();
    let _ = &core;
    core.insert("sig".into(), json!(sig));
    core.insert("stamp".into(), Value::Null);
    events.push(Value::Object(core));
}

fn prev_of(list: &Value) -> String {
    let last = list["events"].as_array().unwrap().last().unwrap();
    sha256_hex(canon(&without(last, &["sig", "stamp"])).as_bytes())
}

fn keys_hash(list: &Value) -> String {
    let mut l = list.clone();
    for e in l["events"].as_array_mut().unwrap() {
        e["stamp"] = Value::Null;
    }
    sha256_hex(canon(&l).as_bytes())
}

struct Flow {
    outputs: Vec<Value>,
    seeds: Vec<[u8; 32]>,
    files: Vec<(&'static str, Value)>,
}

fn run_flow() -> Flow {
    let a = Computer::new(&["a", "a2"]);
    let b = Computer::new(&["b"]);
    let mut outputs = Vec::new();

    // A: first key and list.
    let ka = a.on("2026-01-10", |k| k.create(OWNER, "lab PC")).unwrap();
    let first = ka["list"].clone();
    let seal_a = canon(&json!({
        "format": "tally-seal", "version": 3, "alg": "Ed25519", "domain": LABEL_SEAL, "key": ka["key"],
        "keyId": ka["keyId"], "signer": OWNER, "id": "fixture-record-1", "fingerprint": sha256_hex(b"record 1"),
        "keys": keys_hash(&first),
    }));
    let sig_seal_a = a.on("2026-01-15", |k| k.sign("seal", &seal_a)).unwrap();

    // B: its own key and list, then a join request carried to A.
    let kb = b.on("2026-02-01", |k| k.create(OWNER, "laptop")).unwrap();
    let join_b = b.on("2026-02-01", |k| k.join_request()).unwrap();
    let mut list = first.clone();
    let core = obj(json!({
        "alg": "Ed25519", "domain": LABEL_KEYLIST, "type": "add", "key": join_b["key"], "keyId": join_b["keyId"],
        "date": "2026-02-01", "label": join_b["label"], "expires": kb["expires"], "proof": join_b, "prev": prev_of(&list),
        "by": ka["keyId"],
    }));
    let sig = a.on("2026-02-01", |k| k.sign("keylist", &canon(&Value::Object(core.clone())))).unwrap();
    append_event(&mut list, core, sig);
    let after_join = list.clone();
    b.on("2026-02-01", |k| k.import_list(&after_join.to_string())).unwrap();
    a.on("2026-02-01", |k| k.import_list(&after_join.to_string())).unwrap();
    let seal_b = canon(&json!({
        "format": "tally-seal", "version": 3, "alg": "Ed25519", "domain": LABEL_SEAL, "key": kb["key"],
        "keyId": kb["keyId"], "signer": OWNER, "id": "fixture-record-2", "fingerprint": sha256_hex(b"record 2"),
        "keys": keys_hash(&after_join),
    }));
    let sig_seal_b = b.on("2026-02-02", |k| k.sign("seal", &seal_b)).unwrap();

    // A rotates 21 days before its key expires; the old key signs the new key's add event.
    let ra = a.on("2027-12-20", |k| k.rotate()).unwrap();
    let core = obj(json!({
        "alg": "Ed25519", "domain": LABEL_KEYLIST, "type": "add", "key": ra["key"], "keyId": ra["keyId"],
        "date": "2027-12-20", "label": "lab PC", "expires": ra["expires"], "proof": ra["joinRequest"],
        "prev": prev_of(&list), "by": ka["keyId"],
    }));
    let sig = a.on("2027-12-20", |k| k.sign("keylist", &canon(&Value::Object(core.clone())))).unwrap();
    append_event(&mut list, core, sig);
    let after_rotation = list.clone();
    a.on("2027-12-20", |k| k.import_list(&after_rotation.to_string())).unwrap();

    // B's laptop is lost: A's new key revokes B with B's note.
    let core = obj(json!({
        "alg": "Ed25519", "domain": LABEL_KEYLIST, "type": "revoke", "key": kb["key"], "keyId": kb["keyId"],
        "date": "2028-03-01", "reason": "lost", "note": kb["note"], "prev": prev_of(&list), "by": ra["keyId"],
    }));
    let sig = a.on("2028-03-01", |k| k.sign("keylist", &canon(&Value::Object(core.clone())))).unwrap();
    append_event(&mut list, core, sig);
    a.on("2028-03-01", |k| k.import_list(&list.to_string())).unwrap();
    let seal_a2 = canon(&json!({
        "format": "tally-seal", "version": 3, "alg": "Ed25519", "domain": LABEL_SEAL, "key": ra["key"],
        "keyId": ra["keyId"], "signer": OWNER, "id": "fixture-record-3", "fingerprint": sha256_hex(b"record 3"),
        "keys": keys_hash(&list),
    }));
    let sig_seal_a2 = a.on("2028-03-02", |k| k.sign("seal", &seal_a2)).unwrap();
    // The old key could no longer seal on that day.
    assert_eq!(a.on("2028-03-02", |k| k.status()).unwrap()["previous"]["keyId"], ka["keyId"]);
    // After its grace (2028-01-10 + 90 = 2028-04-09) the previous key is removed from the store.
    a.on("2028-04-10", |k| k.sign("seal", &seal_a2.clone())).unwrap();
    assert!(a.store.get(PREVIOUS).unwrap().is_none());
    assert_eq!(a.on("2028-04-10", |k| k.status()).unwrap()["previous"], Value::Null);

    for (who, out) in [("a", &ka), ("b", &kb), ("a2", &ra)] {
        let _ = who;
        outputs.push(out.clone());
    }
    outputs.extend([join_b.clone(), json!([sig_seal_a, sig_seal_b, sig_seal_a2])]);
    for c in [&a, &b] {
        outputs.push(c.on("2028-04-10", |k| k.status()).unwrap());
        outputs.push(json!(std::fs::read_to_string(c.dir.join(POINTER)).unwrap()));
    }

    let seal = |what: &str, payload: &str, key: &Value, sig: &str| {
        json!({ "what": what, "kind": "seal", "label": LABEL_SEAL, "payload": payload, "key": key, "signature": sig })
    };
    let mut canonical_list = Vec::new();
    let header = without(&first, &["events"]);
    canonical_list.push(json!({ "what": "key list header", "canonical": canon(&header), "sha256": sha256_hex(canon(&header).as_bytes()) }));
    for (i, e) in list["events"].as_array().unwrap().iter().enumerate() {
        let c = canon(&without(e, &["sig", "stamp"]));
        canonical_list.push(json!({ "what": format!("event {i} core"), "canonical": c, "sha256": sha256_hex(c.as_bytes()) }));
    }
    for (n, x) in [("join request B", &join_b), ("join request A2", &ra["joinRequest"]), ("note A", &ka["note"]), ("note B", &kb["note"]), ("note A2", &ra["note"])] {
        let c = canon(&without(x, &["sig"]));
        canonical_list.push(json!({ "what": format!("{n} without sig"), "canonical": c, "sha256": sha256_hex(c.as_bytes()) }));
    }
    for (n, l) in [("first", &first), ("afterJoin", &after_join), ("afterRotation", &after_rotation), ("final", &list)] {
        canonical_list.push(json!({ "what": format!("keys hash of list {n} (stamps null)"), "sha256": keys_hash(l) }));
    }
    let files = vec![
        ("lists.json", json!({ "first": first, "bAlone": kb["list"], "afterJoin": after_join, "afterRotation": after_rotation, "final": list })),
        ("requests.json", json!({ "joinB": join_b, "joinA2": ra["joinRequest"] })),
        ("notes.json", json!({ "a": ka["note"], "b": kb["note"], "a2": ra["note"] })),
        (
            "seals.json",
            json!([
                seal("key A, first list, 2026-01-15", &seal_a, &ka["key"], &sig_seal_a),
                seal("key B, after the join, 2026-02-02", &seal_b, &kb["key"], &sig_seal_b),
                seal("key A2, final list, 2028-03-02", &seal_a2, &ra["key"], &sig_seal_a2),
            ]),
        ),
        ("canonical.json", Value::Array(canonical_list)),
    ];
    Flow { outputs, seeds: ["a", "a2", "b"].iter().map(|s| seed_for(s)).collect(), files }
}

#[test]
fn full_flow_signatures_verify() {
    let flow = run_flow();
    let lists = &flow.files[0].1;
    let list = &lists["final"];
    let events = list["events"].as_array().unwrap();
    assert_eq!(events.len(), 4);
    let header = without(list, &["events"]);
    let mut prev = sha256_hex(canon(&header).as_bytes());
    let mut keys = std::collections::HashMap::new();
    for e in events {
        assert_eq!(e["prev"], prev.as_str());
        let core = canon(&without(e, &["sig", "stamp"]));
        if e["type"] == "add" {
            keys.insert(e["keyId"].as_str().unwrap().to_string(), e["key"].as_str().unwrap().to_string());
        }
        let by_key = keys[e["by"].as_str().unwrap()].clone();
        assert!(verifies(&by_key, LABEL_KEYLIST, &core, e["sig"].as_str().unwrap()));
        prev = sha256_hex(core.as_bytes());
    }
    for s in flow.files[3].1.as_array().unwrap() {
        assert!(verifies(s["key"].as_str().unwrap(), LABEL_SEAL, s["payload"].as_str().unwrap(), s["signature"].as_str().unwrap()));
    }
}

/// The seed appears in no command's output, in any encoding (S1).
#[test]
fn seed_never_in_output() {
    let flow = run_flow();
    let mut all = String::new();
    for o in &flow.outputs {
        all.push_str(&serde_json::to_string(o).unwrap());
    }
    for (_, f) in &flow.files {
        all.push_str(&serde_json::to_string(f).unwrap());
    }
    assert!(all.len() > 5000);
    let lower = all.to_lowercase();
    for seed in &flow.seeds {
        let as_array = serde_json::to_string(&seed.to_vec()).unwrap();
        let encodings = [hex(seed), B64.encode(seed), B64.encode(seed).trim_end_matches('=').to_string(), as_array, hex(&seed[..12])];
        for enc in encodings {
            assert!(!lower.contains(&enc.to_lowercase()), "seed found in output");
        }
        // No 8-byte run of the seed in any base64 field either.
        assert!(!all.contains(&B64.encode(&seed[..9])), "seed found in output");
    }
}

#[test]
fn fixtures_for_task_2() {
    let flow = run_flow();
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../seal/test/fixtures/rust-keys");
    let write = std::env::var("TALLY_WRITE_FIXTURES").is_ok_and(|v| v == "1");
    for (name, value) in &flow.files {
        let text = serde_json::to_string_pretty(value).unwrap() + "\n";
        let path = dir.join(name);
        if write {
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(&path, &text).unwrap();
        } else {
            let committed = std::fs::read_to_string(&path).unwrap_or_default().replace("\r\n", "\n");
            assert_eq!(committed, text, "{name} differs: run TALLY_WRITE_FIXTURES=1 cargo test fixtures and commit");
        }
    }
}

/* ---------- the presence check (S1, S6 additions for the audit trail; TA-SH-11) ---------- */

fn meaning_payload(info: &Value) -> String {
    canon(&json!({ "alg": "Ed25519", "domain": LABEL_MEANING, "key": info["key"], "keyId": info["keyId"], "role": "approved" }))
}

fn entry_value(info: &Value, owner: &str) -> Value {
    json!({
        "v": 2, "seq": 1, "prev": "0".repeat(64), "who": { "name": owner, "userId": info["keyId"], "keyId": info["keyId"] },
        "device": "lab PC", "type": "cell-edit", "when": "2026-01-10T10:00:00.000Z", "zone": "Europe/Dublin",
        "what": { "sheet": "Data", "cell": "A1" }, "new": "1.5", "alg": "Ed25519", "domain": LABEL_ENTRY, "project": "p-1",
    })
}

fn calls(c: &Computer) -> usize {
    c.presence.calls.load(Ordering::SeqCst)
}

fn set_outcome(c: &Computer, o: PresenceOutcome) {
    *c.presence.outcome.lock().unwrap() = o;
}

#[test]
fn presence_asked_for_every_seal_and_meaning() {
    let c = Computer::new(&["a"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    let key = out["key"].as_str().unwrap().to_string();
    let (seal, meaning) = (seal_payload(&out, "Aoife"), meaning_payload(&out));
    // Making the key asked once (call 1).
    for n in 2..=3 {
        let sig = c.on("2026-01-10", |k| k.sign("seal", &seal)).unwrap();
        assert!(verifies(&key, LABEL_SEAL, &seal, &sig));
        assert_eq!(calls(&c), n, "no caching: every seal asks again");
    }
    for n in 4..=5 {
        let sig = c.on("2026-01-10", |k| k.sign("meaning", &meaning)).unwrap();
        assert!(verifies(&key, LABEL_MEANING, &meaning, &sig));
        assert!(!verifies(&key, LABEL_ENTRY, &meaning, &sig) && !verifies(&key, LABEL_SEAL, &meaning, &sig));
        assert_eq!(calls(&c), n);
    }
    assert_eq!(c.on("2026-01-10", |k| k.sign("meaning", &seal)).unwrap_err().code, "seal-domain-wrong");
}

/// The two refusals worded for each system (presence.rs); the other words are the same everywhere (job win-fix, T1).
#[cfg(not(any(target_os = "windows", target_os = "macos")))]
const FAILED: &str = "The system did not confirm that you are present, so nothing was signed. Tally can check this only in an active desktop session, with your account password.";
#[cfg(not(any(target_os = "windows", target_os = "macos")))]
const UNAVAILABLE: &str = "Tally cannot reach the system's sign-in check (polkit), so it cannot check that you are present. Nothing was signed.";
#[cfg(target_os = "windows")]
const FAILED: &str = "Windows did not confirm that you are present, so nothing was signed.";
#[cfg(target_os = "windows")]
const UNAVAILABLE: &str = "Windows cannot check that you are present, because Windows Hello (a PIN, fingerprint or face) is not set up or is turned off. Set it up in Windows Settings to seal or sign. Nothing was signed.";
#[cfg(target_os = "macos")]
const FAILED: &str = "macOS did not confirm that you are present, so nothing was signed.";
#[cfg(target_os = "macos")]
const UNAVAILABLE: &str = "This Mac cannot check that you are present, because it has no account password or Touch ID to ask for. Nothing was signed.";

#[test]
fn presence_refusals_sign_nothing_and_change_nothing() {
    use PresenceOutcome::*;
    let c = Computer::new(&["a"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    let (seal, meaning) = (seal_payload(&out, "Aoife"), meaning_payload(&out));
    let pointer = std::fs::read(c.dir.join(POINTER)).unwrap();
    let stored = c.store.get(CURRENT).unwrap().unwrap();
    let cases = [
        (Cancelled, "seal-presence-cancelled", "Signing cancelled. Nothing was signed."),
        (Failed, "seal-presence-failed", FAILED),
        (NoAgent, "seal-presence-no-agent", "Tally cannot ask for your password here, because this session has no authentication agent. Sign in to a desktop session to seal or sign."),
        (NotInstalled, "seal-presence-not-installed", "This copy of Tally was not installed from its package, so it cannot check that you are present. Install Tally's .deb or .rpm package to seal or sign."),
        (Unavailable, "seal-presence-unavailable", UNAVAILABLE),
        (Root, "seal-presence-root", "Tally does not seal or sign as the administrator (root) account. Run Tally as yourself. Nothing was signed."),
        (Busy, "seal-presence-busy", "Tally is already asking you to confirm a signature. Answer that first. Nothing was signed."),
    ];
    let mut n = calls(&c);
    for (outcome, code, words) in cases {
        set_outcome(&c, outcome);
        for (kind, payload) in [("seal", &seal), ("meaning", &meaning)] {
            let e = c.on("2026-01-10", |k| k.sign(kind, payload)).unwrap_err();
            n += 1;
            assert_eq!((e.code, e.message.as_str()), (code, words), "{kind} {outcome:?}");
            assert_eq!(calls(&c), n);
        }
    }
    assert_eq!(std::fs::read(c.dir.join(POINTER)).unwrap(), pointer);
    assert_eq!(c.store.get(CURRENT).unwrap().unwrap(), stored);
    assert!(presence::refusal(Confirmed).is_none());
}

/// `entry` never asks per record; keylist, join and revoke each ask once (Daniel's yes of 29 November 2026,
/// "Make the app ask before key changes").
#[test]
fn entry_never_asks_keylist_join_revoke_ask_once() {
    let c = Computer::new(&["a"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    set_outcome(&c, PresenceOutcome::Failed);
    let key = out["key"].as_str().unwrap();
    let entry = canon(&entry_value(&out, "Aoife"));
    let sig = c.on("2026-01-10", |k| k.sign("entry", &entry)).unwrap();
    assert!(verifies(key, LABEL_ENTRY, &entry, &sig));
    assert!(!verifies(key, LABEL_MEANING, &entry, &sig));
    assert_eq!(calls(&c), 1, "only the create asked");
    let note = &out["note"];
    assert_eq!(c.on("2026-01-10", |k| k.sign("revoke", &canon(&without(note, &["sig"])))).unwrap_err().code, "seal-presence-failed");
    assert_eq!(calls(&c), 2);
    assert_eq!(c.on("2026-01-10", |k| k.join_request()).unwrap_err().code, "seal-presence-failed");
    assert_eq!(calls(&c), 3);
    assert_eq!(c.on("2026-01-10", |k| k.sign("keylist", &event_on(&out["keyId"], "2026-01-10"))).unwrap_err().code, "seal-presence-failed");
    assert_eq!(calls(&c), 4);
}

#[test]
fn entry_must_be_a_version_2_entry_by_this_key() {
    let c = Computer::new(&["a"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    let good = entry_value(&out, "Aoife");
    let sign = |v: &Value| c.on("2026-01-10", |k| k.sign("entry", &canon(v))).map_err(|e| e.code);
    assert!(sign(&good).is_ok());
    let edit = |f: &dyn Fn(&mut Map<String, Value>)| {
        let mut v = good.clone();
        f(v.as_object_mut().unwrap());
        sign(&v).unwrap_err()
    };
    assert_eq!(edit(&|o| { o.insert("v".into(), json!(1)); }), "seal-entry-bad");
    assert_eq!(edit(&|o| { o.remove("project"); }), "seal-entry-bad");
    assert_eq!(edit(&|o| { o.remove("seq"); }), "seal-entry-bad");
    assert_eq!(edit(&|o| { o.insert("seq".into(), json!(0)); }), "seal-entry-bad");
    assert_eq!(edit(&|o| { o.insert("sig".into(), json!("x")); }), "seal-entry-bad");
    assert_eq!(edit(&|o| { o.insert("extra".into(), json!(1)); }), "seal-entry-bad");
    assert_eq!(edit(&|o| { o.insert("prev".into(), json!("0".repeat(63))); }), "seal-entry-bad");
    assert_eq!(edit(&|o| { o.insert("when".into(), json!("2026-01-10T10:00:00Z")); }), "seal-entry-bad");
    assert_eq!(edit(&|o| { o["who"]["name"] = json!("Bríd"); }), "seal-entry-bad");
    assert_eq!(edit(&|o| { o["who"]["userId"] = json!("ed25519:00"); }), "seal-entry-bad");
    assert_eq!(edit(&|o| { o["who"]["keyId"] = json!("ed25519:00"); }), "seal-entry-bad");
    assert_eq!(edit(&|o| { o["who"]["extra"] = json!(1); }), "seal-entry-bad");
    assert_eq!(edit(&|o| { o.insert("alg".into(), json!("ES256")); }), "seal-alg-wrong");
    assert_eq!(edit(&|o| { o.insert("domain".into(), json!(LABEL_MEANING)); }), "seal-domain-wrong");
    // A key past `expires` signs no entry (A2).
    assert_eq!(c.on("2028-01-11", |k| k.sign("entry", &canon(&good))).unwrap_err().code, "seal-key-expired");
}

#[test]
/// The real order (decided by agents 19 November, both KEEP): the key store is read and the key's dates checked
/// before the presence check, so a store failure, an expired key or a key past grace refuses without asking, and
/// after a yes nothing is left that can fail but the signature in memory.
fn store_failure_or_expired_key_refuses_before_the_check() {
    let c = Computer::new(&["a"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    c.store.delete(CURRENT).unwrap();
    assert_eq!(c.on("2026-01-10", |k| k.sign("seal", &seal_payload(&out, "Aoife"))).unwrap_err().code, "seal-key-mismatch");
    assert_eq!(c.on("2026-01-10", |k| k.sign("meaning", &meaning_payload(&out))).unwrap_err().code, "seal-key-mismatch");
    // The key is loaded first, so a store failure never asks the person for nothing (call 1 was the create).
    assert_eq!(calls(&c), 1);
    // An expired key is refused before the check too.
    let c = Computer::new(&["a"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    assert_eq!(c.on("2028-01-11", |k| k.sign("meaning", &meaning_payload(&out))).unwrap_err().code, "seal-key-expired");
    assert_eq!(calls(&c), 1);
    // Later still, past grace (2028-01-10 + 90 days): the expiry check refuses first, and still nothing is asked.
    assert_eq!(c.on("2028-04-10", |k| k.sign("seal", &seal_payload(&out, "Aoife"))).unwrap_err().code, "seal-key-expired");
    assert_eq!(c.on("2028-04-10", |k| k.sign("meaning", &meaning_payload(&out))).unwrap_err().code, "seal-key-expired");
    assert_eq!(calls(&c), 1);
    // Confirmed: asked exactly once, and the signature is the loaded key's.
    let meaning = meaning_payload(&out);
    let sig = c.on("2026-01-10", |k| k.sign("meaning", &meaning)).unwrap();
    assert_eq!(calls(&c), 2);
    assert!(verifies(out["key"].as_str().unwrap(), LABEL_MEANING, &meaning, &sig));
}

#[test]
fn seed_not_in_presence_outputs() {
    use PresenceOutcome::*;
    let c = Computer::new(&["a"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    let mut all = String::new();
    for o in [Confirmed, Cancelled, Failed, NoAgent, NotInstalled, Unavailable, Root, Busy] {
        set_outcome(&c, o);
        for (kind, p) in [("seal", seal_payload(&out, "Aoife")), ("meaning", meaning_payload(&out)), ("entry", canon(&entry_value(&out, "Aoife")))] {
            all.push_str(&serde_json::to_string(&c.on("2026-01-10", |k| k.sign(kind, &p))).unwrap());
        }
    }
    let seed = seed_for("a");
    for enc in [hex(&seed), B64.encode(seed), B64.encode(&seed[..9]), hex(&seed[..12])] {
        assert!(!all.to_lowercase().contains(&enc.to_lowercase()), "seed found in output");
    }
}

#[test]
fn entry_signs_only_inside_its_projects_session() {
    let c = Computer::new(&["a"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    let entry = canon(&entry_value(&out, "Aoife"));
    let locked = |s: Option<&str>| c.on_session("2026-01-10", s, |k| k.sign("entry", &entry)).map_err(|e| e.code);
    assert_eq!(locked(None), Err("seal-entry-locked"));
    assert_eq!(locked(Some("p-2")), Err("seal-entry-locked"));
    assert!(locked(Some("p-1")).is_ok());
    // Seals and signatures with meaning do not depend on the entry session.
    assert!(c.on_session("2026-01-10", None, |k| k.sign("meaning", &meaning_payload(&out))).is_ok());
}

/// The same characters `tally/seal/test/keys.test.mjs` refuses in `isName`, and the same names it accepts.
#[test]
fn names_refused_exactly_as_the_verifier_does() {
    let c = Computer::new(&["a", "b", "c", "d", "e"]);
    let bad = ['\u{80}', '\u{85}', '\u{9f}', '\u{200b}', '\u{200c}', '\u{200d}', '\u{200e}', '\u{200f}', '\u{202a}', '\u{202d}', '\u{202e}', '\u{2060}', '\u{2066}', '\u{2069}', '\u{feff}'];
    for ch in bad {
        let name = format!("Daniel{ch} Brady");
        assert_eq!(c.on("2026-01-10", |k| k.create(&name, "")).unwrap_err().code, "seal-bad-text", "U+{:04x}", ch as u32);
        assert_eq!(c.on("2026-01-10", |k| k.create("Daniel", &format!("P{ch}C"))).unwrap_err().code, "seal-bad-text");
    }
    // the same list as the JavaScript check, read from the one fixture both tests use (security round 2, finding 4)
    let ranges: Vec<(u32, u32)> = include_str!("../../seal/test/fixtures/hidden-name-chars.txt").lines().map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .map(|l| { let (a, b) = l.split_once('-').unwrap_or((l, l)); (u32::from_str_radix(a, 16).unwrap(), u32::from_str_radix(b, 16).unwrap()) })
        .collect();
    for ch in (0..=0x10ffffu32).filter_map(char::from_u32) {
        let listed = ranges.iter().any(|&(a, b)| (a..=b).contains(&(ch as u32)));
        assert_eq!(hidden_char(ch), listed, "U+{:04X}", ch as u32);
    }
    // the characters security round 2 found (JS test security-seal-2.test.mjs, 5h), each refused in a name and a label
    for ch in ['\u{61c}', '\u{2028}', '\u{2029}', '\u{ad}', '\u{34f}', '\u{180e}', '\u{3164}', '\u{e0041}', '\u{fe0f}'] {
        assert_eq!(c.on("2026-01-10", |k| k.create(&format!("Dan{ch}iel"), "")).unwrap_err().code, "seal-bad-text", "U+{:04x}", ch as u32);
        assert_eq!(c.on("2026-01-10", |k| k.create("Daniel", &format!("P{ch}C"))).unwrap_err().code, "seal-bad-text");
    }
    // 200 UTF-16 units, as the verifier counts: 100 astral characters pass, 101 do not.
    assert!(clean_text(&"\u{1f600}".repeat(100), MAX_NAME, false, "name").is_ok());
    assert!(clean_text(&"\u{1f600}".repeat(101), MAX_NAME, false, "name").is_err());
    for ok in ["Daniel Brady", "Aoife N\u{ed} Bhriain", "Zo\u{eb} \u{a0}O\u{2019}Neill", "\u{674e}\u{534e}"] {
        let d = Computer::new(&["a"]);
        assert_eq!(d.on("2026-01-10", |k| k.create(ok, "")).unwrap()["owner"], ok);
    }
}

/* ---------- names in NFC (tally/seal/NOTES.md, Common rules): Rust normalises, so it never signs a name the verifier refuses ---------- */

/// The same name typed composed or decomposed gives the same key list, byte for byte, and the stored name is NFC.
#[test]
fn decomposed_and_composed_names_sign_the_same_bytes() {
    let composed = Computer::new(&["nfc"]);
    let decomposed = Computer::new(&["nfc"]);
    let a = composed.on("2026-01-10", |k| k.create("Caf\u{e9} N\u{ed} Bhriain", "Caf\u{e9} PC")).unwrap();
    let b = decomposed.on("2026-01-10", |k| k.create(" Cafe\u{301} Ni\u{301} Bhriain ", "Cafe\u{301} PC")).unwrap();
    assert_eq!(b["owner"], "Caf\u{e9} N\u{ed} Bhriain");
    assert_eq!(b["label"], "Caf\u{e9} PC");
    assert_eq!(canon(&a["list"]), canon(&b["list"]));
    assert_eq!(a["list"]["events"][0]["sig"], b["list"]["events"][0]["sig"]);
    let ja = composed.on("2026-01-11", |k| k.join_request()).unwrap();
    let jb = decomposed.on("2026-01-11", |k| k.join_request()).unwrap();
    assert_eq!(canon(&ja), canon(&jb));
    // A seal names its signer in NFC: the page's NFC signer matches the owner Rust stored from a decomposed name.
    let info = decomposed.on("2026-01-11", |k| k.status()).unwrap()["current"].clone();
    assert!(decomposed.on("2026-01-11", |k| k.sign("seal", &seal_payload(&info, "Caf\u{e9} N\u{ed} Bhriain"))).is_ok());
    // Normalising can lengthen text (U+0958 becomes two characters): the length is counted afterwards, as the verifier does.
    assert!(clean_name(&"\u{958}".repeat(100), MAX_NAME, false, "name").is_ok());
    assert!(clean_name(&"\u{958}".repeat(101), MAX_NAME, false, "name").is_err());
    assert!(clean_text(&"\u{958}".repeat(101), MAX_NAME, false, "name").is_ok());
}

/// `tally/seal/test/fixtures/rust-keys/nfc.json`: a key list, revocation note and join request Rust made from a
/// decomposed name, for `tally/seal/test/keys.test.mjs` to verify. Rewritten with TALLY_WRITE_FIXTURES=1.
#[test]
fn fixtures_nfc_names() {
    let c = Computer::new(&["nfc"]);
    let made = c.on("2026-01-10", |k| k.create("Cafe\u{301} Ni\u{301} Bhriain", "Cafe\u{301} PC")).unwrap();
    let join = c.on("2026-01-11", |k| k.join_request()).unwrap();
    let value = json!({
        "typed": { "owner": "Cafe\u{301} Ni\u{301} Bhriain", "label": "Cafe\u{301} PC" },
        "key": made["key"], "list": made["list"], "note": made["note"], "join": join,
    });
    let text = serde_json::to_string_pretty(&value).unwrap() + "\n";
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../seal/test/fixtures/rust-keys/nfc.json");
    if std::env::var("TALLY_WRITE_FIXTURES").is_ok_and(|v| v == "1") {
        std::fs::write(&path, &text).unwrap();
    } else {
        let committed = std::fs::read_to_string(&path).unwrap_or_default().replace("\r\n", "\n");
        assert_eq!(committed, text, "nfc.json differs: run TALLY_WRITE_FIXTURES=1 cargo test fixtures and commit");
    }
}

/* ---------- presence for trust changes and the key itself (engine review 29 November, REPORT.md 1a) ---------- */

/// Every signature that changes who is trusted, or the key itself, asks the presence check once: key list events,
/// revocation notes, join requests (made by `join_request` or signed as kind `join`) and key rotation.
#[test]
fn keylist_revoke_join_rotate_each_ask_presence_once() {
    let c = Computer::new(&["a", "a2"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    assert_eq!(calls(&c), 1, "making the first key asks (job seal-key-presence)");
    let key = out["key"].as_str().unwrap();
    let event = event_on(&out["keyId"], "2026-01-10");
    let sig = c.on("2026-01-10", |k| k.sign("keylist", &event)).unwrap();
    assert!(verifies(key, LABEL_KEYLIST, &event, &sig));
    assert_eq!(calls(&c), 2, "keylist");
    let note = canon(&without(&out["note"], &["sig"]));
    assert!(c.on("2026-01-10", |k| k.sign("revoke", &note)).is_ok());
    assert_eq!(calls(&c), 3, "revoke");
    let join = c.on("2026-01-10", |k| k.join_request()).unwrap();
    assert_eq!(calls(&c), 4, "join request");
    let join_core = canon(&without(&join, &["sig"]));
    assert!(c.on("2026-01-10", |k| k.sign("join", &join_core)).is_ok());
    assert_eq!(calls(&c), 5, "join");
    assert!(c.on("2027-12-20", |k| k.rotate()).is_ok());
    assert_eq!(calls(&c), 6, "rotate");
    // Data entry still asks only when its session opens (SealState::start_session), never per entry.
    let c2 = Computer::new(&["b"]);
    let out2 = c2.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    assert!(c2.on("2026-01-10", |k| k.sign("entry", &canon(&entry_value(&out2, "Aoife")))).is_ok());
    assert_eq!(calls(&c2), 1, "entry asks nothing; the one call was the create");
}

/// Anything but a clear yes signs nothing, makes no key and writes nothing: the pointer file, both store entries
/// and the random source are untouched.
#[test]
fn trust_change_refusals_sign_nothing_and_write_nothing() {
    use PresenceOutcome::*;
    let c = Computer::new(&["a", "a2"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    let event = event_on(&out["keyId"], "2027-12-20");
    let note = canon(&without(&out["note"], &["sig"]));
    let join = c.on("2026-01-10", |k| k.join_request()).unwrap();
    let join_core = canon(&without(&join, &["sig"]));
    let pointer = std::fs::read(c.dir.join(POINTER)).unwrap();
    let stored = c.store.get(CURRENT).unwrap().unwrap();
    let seeds = c.seeds.lock().unwrap().len();
    let mut n = calls(&c);
    for outcome in [Cancelled, Failed, NoAgent, NotInstalled, Unavailable, Root, Busy] {
        set_outcome(&c, outcome);
        let code = presence::refusal(outcome).unwrap().code;
        let results: [(&str, Result<Value, SealError>); 5] = [
            ("keylist", c.on("2027-12-20", |k| k.sign("keylist", &event)).map(Value::String)),
            // The note is dated the day the key was made; sign it on that day.
            ("revoke", c.on("2026-01-10", |k| k.sign("revoke", &note)).map(Value::String)),
            ("join", c.on("2026-01-10", |k| k.sign("join", &join_core)).map(Value::String)),
            ("join request", c.on("2027-12-20", |k| k.join_request())),
            ("rotate", c.on("2027-12-20", |k| k.rotate())),
        ];
        for (what, r) in results {
            n += 1;
            assert_eq!(r.map_err(|e| e.code).unwrap_err(), code, "{what} {outcome:?}");
        }
        assert_eq!(calls(&c), n, "each asks exactly once ({outcome:?})");
    }
    assert_eq!(std::fs::read(c.dir.join(POINTER)).unwrap(), pointer);
    assert_eq!(c.store.get(CURRENT).unwrap().unwrap(), stored);
    assert!(c.store.get(PREVIOUS).unwrap().is_none());
    assert_eq!(c.seeds.lock().unwrap().len(), seeds, "no new key was made");
}

/* ---------- presence for making a key and importing a key list (job seal-key-presence) ---------- */

/// Making a key and keeping an imported key list each ask the presence check once.
#[test]
fn create_and_import_each_ask_presence_once() {
    let c = Computer::new(&["a"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    assert_eq!(calls(&c), 1, "create");
    assert!(c.on("2026-01-10", |k| k.import_list(&out["list"].to_string())).is_ok());
    assert_eq!(calls(&c), 2, "import");
    // A list refused by its own checks asks nothing.
    assert!(c.on("2026-01-10", |k| k.import_list("{}")).is_err());
    assert_eq!(calls(&c), 2, "a refused list does not ask");
}

/// Anything but a clear yes makes no key, writes no pointer and keeps no list.
#[test]
fn create_and_import_refusals_change_nothing() {
    use PresenceOutcome::*;
    for outcome in [Cancelled, Failed, NoAgent, NotInstalled, Unavailable, Root, Busy] {
        let code = presence::refusal(outcome).unwrap().code;
        let c = Computer::new(&["a"]);
        set_outcome(&c, outcome);
        assert_eq!(c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap_err().code, code, "create {outcome:?}");
        assert_eq!(calls(&c), 1);
        assert!(!c.dir.join(POINTER).exists(), "no pointer ({outcome:?})");
        assert!(c.store.get(CURRENT).unwrap().is_none(), "no key stored ({outcome:?})");
        assert_eq!(c.seeds.lock().unwrap().len(), 1, "no key made ({outcome:?})");
    }
    let c = Computer::new(&["a", "a2"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    // a real chain: a second computer's key joins, signed by this one (the page's check is repeated in Rust)
    let b = Computer::new(&["b"]);
    let kb = b.on("2026-01-10", |k| k.create("Aoife", "laptop")).unwrap();
    let join_b = b.on("2026-01-10", |k| k.join_request()).unwrap();
    let mut longer = out["list"].clone();
    let core = obj(json!({
        "alg": "Ed25519", "domain": LABEL_KEYLIST, "type": "add", "key": join_b["key"], "keyId": join_b["keyId"],
        "date": "2026-01-10", "label": join_b["label"], "expires": kb["expires"], "proof": join_b, "prev": prev_of(&longer),
        "by": out["keyId"],
    }));
    let sig = c.on("2026-01-10", |k| k.sign("keylist", &canon(&Value::Object(core.clone())))).unwrap();
    append_event(&mut longer, core, sig);
    let pointer = std::fs::read(c.dir.join(POINTER)).unwrap();
    let mut n = calls(&c);
    for outcome in [Cancelled, Failed, NoAgent, NotInstalled, Unavailable, Root, Busy] {
        set_outcome(&c, outcome);
        let code = presence::refusal(outcome).unwrap().code;
        assert_eq!(c.on("2026-01-10", |k| k.import_list(&longer.to_string())).unwrap_err().code, code, "import {outcome:?}");
        n += 1;
        assert_eq!(calls(&c), n);
    }
    assert_eq!(std::fs::read(c.dir.join(POINTER)).unwrap(), pointer, "the list kept is unchanged");
}

/// Making a key and importing a key list have their own words, in the dialog and in every refusal.
#[test]
fn create_and_import_have_their_own_words() {
    use PresenceOutcome::*;
    assert_eq!(presence_words("create"), "Confirm it is you to make a seal key in Tally.");
    assert_eq!(presence_words("import"), "Confirm it is you to import a key list in Tally.");
    assert_eq!(presence_words("seal"), "Confirm it is you to seal this file in Tally.");
    assert_eq!(presence_words("keylist"), "Confirm it is you to sign in Tally.");
    for (kind, sentence) in [("create", "No key was made."), ("import", "No key list was imported.")] {
        for outcome in [Cancelled, Failed, NoAgent, NotInstalled, Unavailable, Root, Busy] {
            let plain = presence::refusal(outcome).unwrap();
            let e = refusal_for(kind, presence::refusal(outcome).unwrap());
            assert_eq!(e.code, plain.code, "{kind} {outcome:?}");
            assert!(!e.message.to_lowercase().contains("nothing was signed"), "{kind} {outcome:?}: {}", e.message);
            if plain.message.to_lowercase().contains("nothing was signed") {
                assert!(e.message.to_lowercase().contains(&sentence[..sentence.len() - 1].to_lowercase()), "{kind} {outcome:?}: {}", e.message);
            }
        }
    }
    assert_eq!(refusal_for("create", presence::refusal(Cancelled).unwrap()).message, "Cancelled. No key was made.");
    assert_eq!(refusal_for("import", presence::refusal(Cancelled).unwrap()).message, "Cancelled. No key list was imported.");
    assert_eq!(refusal_for("create", presence::refusal(Busy).unwrap()).message, "Tally is already asking you to confirm a signature. Answer that first. No key was made.");
    assert_eq!(refusal_for("import", presence::refusal(Root).unwrap()).message, "Tally does not seal or sign as the administrator (root) account. Run Tally as yourself. No key list was imported.");
    // Through the real path: the dialog is asked with the create words, and the refusal carries them.
    let c = Computer::new(&["a"]);
    set_outcome(&c, Cancelled);
    assert_eq!(c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap_err().message, "Cancelled. No key was made.");
    // Other kinds keep their words.
    assert_eq!(refusal_for("seal", presence::refusal(Cancelled).unwrap()).message, "Signing cancelled. Nothing was signed.");
}

/// Refusals by create's and import's own checks come before the presence check, which is never asked.
#[test]
fn create_and_import_own_refusals_ask_nothing() {
    let c = Computer::new(&["a", "a2"]);
    for name in ["   ", "A\u{7}", "Ann\u{202e}eM"] {
        assert_eq!(c.on("2026-01-10", |k| k.create(name, "")).unwrap_err().code, "seal-bad-text");
    }
    assert_eq!(c.on("2026-01-10", |k| k.create("A", &"x".repeat(101))).unwrap_err().code, "seal-bad-text");
    assert_eq!(calls(&c), 0, "invalid names ask nothing");
    let la = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    assert_eq!(calls(&c), 1);
    assert_eq!(c.on("2026-01-11", |k| k.create("Aoife", "")).unwrap_err().code, "seal-key-exists");
    assert_eq!(calls(&c), 1, "an existing key asks nothing");
    let mut other_owner = la["list"].clone();
    other_owner["owner"] = json!("Bríd");
    assert_eq!(c.on("2026-01-10", |k| k.import_list(&other_owner.to_string())).unwrap_err().message, "This key list belongs to someone else.");
    let b = Computer::new(&["b"]);
    b.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    assert_eq!(calls(&b), 1);
    assert_eq!(b.on("2026-01-10", |k| k.import_list(&la["list"].to_string())).unwrap_err().message, "This key list does not contain this computer's key.");
    assert_eq!(calls(&c), 1, "a wrong owner asks nothing");
    assert_eq!(calls(&b), 1, "a list missing this computer's key asks nothing");
}

/* ---------- import: Rust checks the chain itself (fuzz review 29 Nov 2026, F1) ---------- */

#[test]
fn import_list_refuses_a_broken_chain() {
    let c = Computer::new(&["a", "a2"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    let good = out["list"].clone();
    let refuse = |l: &Value| c.on("2026-01-10", |k| k.import_list(&l.to_string())).unwrap_err();
    let mut v = good.clone();
    v["events"][0]["sig"] = json!(B64.encode([0u8; 3]));
    assert!(refuse(&v).message.contains("not intact"));
    v["events"][0]["sig"] = json!(B64.encode([0u8; 64]));
    assert!(refuse(&v).message.contains("not intact"));
    v["events"][0]["sig"] = Value::Null;
    assert!(refuse(&v).message.contains("not intact"));
    let mut v = good.clone();
    v["events"][0]["prev"] = json!("0".repeat(64));
    assert!(refuse(&v).message.contains("not intact"));
    // an extra unsigned add of another key
    let mut v = good.clone();
    let mut extra = v["events"][0].clone();
    extra["sig"] = Value::Null;
    v["events"].as_array_mut().unwrap().push(extra);
    assert!(refuse(&v).message.contains("not intact"));
    // a listId of another kind
    let mut v = good.clone();
    v["listId"] = json!("rsa:abc");
    assert!(refuse(&v).message.contains("not intact"));
    let mut v = good.clone();
    v["listId"] = json!(format!("ed25519:{}", "A".repeat(32)));
    assert!(refuse(&v).message.contains("not intact"));
    // refusals asked nothing and kept nothing new; the good list still imports
    assert!(c.on("2026-01-10", |k| k.import_list(&good.to_string())).is_ok());
}

/* ---------- import: revoked and duplicate keys (review of 29 Nov 2026, as tally/seal/keys.mjs :156, :173, :192) ---------- */

#[test]
fn import_list_refuses_revoked_signers_duplicates_and_double_revokes() {
    let a = Computer::new(&["a", "a2"]);
    let b = Computer::new(&["b"]);
    let c = Computer::new(&["c"]);
    let ka = a.on("2026-01-10", |k| k.create("Aoife", "A")).unwrap();
    let kb = b.on("2026-01-10", |k| k.create("Aoife", "B")).unwrap();
    let kc = c.on("2026-01-10", |k| k.create("Aoife", "C")).unwrap();
    let (jb, jc) = (b.on("2026-01-10", |k| k.join_request()).unwrap(), c.on("2026-01-10", |k| k.join_request()).unwrap());
    let add = |who: &Computer, signer_id: &Value, j: &Value, exp: &Value, list: &mut Value| {
        let core = obj(json!({
            "alg": "Ed25519", "domain": LABEL_KEYLIST, "type": "add", "key": j["key"], "keyId": j["keyId"],
            "date": "2026-01-10", "label": j["label"], "expires": exp, "proof": j, "prev": prev_of(list), "by": signer_id,
        }));
        let sig = who.on("2026-01-10", |k| k.sign("keylist", &canon(&Value::Object(core.clone())))).unwrap();
        append_event(list, core, sig);
    };
    let mut list = ka["list"].clone();
    add(&a, &ka["keyId"], &jb, &kb["expires"], &mut list);
    let revoke = |who: &Computer, signer_id: &Value, target: &Value, list: &mut Value| {
        let core = obj(json!({
            "alg": "Ed25519", "domain": LABEL_KEYLIST, "type": "revoke", "key": target["key"], "keyId": target["keyId"],
            "date": "2026-01-10", "reason": "lost", "note": target["note"], "prev": prev_of(list), "by": signer_id,
        }));
        let sig = who.on("2026-01-10", |k| k.sign("keylist", &canon(&Value::Object(core.clone())))).unwrap();
        append_event(list, core, sig);
    };
    let importer = |l: &Value| a.on("2026-01-10", |k| k.import_list(&l.to_string()));
    assert!(importer(&list).is_ok(), "A adds B");
    let mut dup = list.clone();
    add(&a, &ka["keyId"], &jb, &kb["expires"], &mut dup);
    assert!(importer(&dup).unwrap_err().message.contains("listed twice"));
    revoke(&a, &ka["keyId"], &kb, &mut list);
    assert!(importer(&list).is_ok(), "A revokes B");
    let mut twice = list.clone();
    revoke(&a, &ka["keyId"], &kb, &mut twice);
    assert!(importer(&twice).unwrap_err().message.contains("withdrawn twice"));
    let mut by_revoked = list.clone();
    add(&b, &kb["keyId"], &jc, &kc["expires"], &mut by_revoked);
    assert!(importer(&by_revoked).unwrap_err().message.contains("withdrawn key"));
    add(&a, &ka["keyId"], &jc, &kc["expires"], &mut list);
    assert!(importer(&list).is_ok());
    // JS agreement: with TALLY_DUMP_LISTS=<file>, the cases are written for tally/seal/keys.mjs checkKeyList
    if let Ok(f) = std::env::var("TALLY_DUMP_LISTS") {
        std::fs::write(f, json!({ "ok": [list], "refused": [dup, twice, by_revoked] }).to_string()).unwrap();
    }
}

#[test]
fn import_list_refuses_more_than_256_events() {
    let c = Computer::new(&["a", "a2"]);
    let out = c.on("2026-01-10", |k| k.create("Aoife", "")).unwrap();
    let mut v = out["list"].clone();
    let first = v["events"][0].clone();
    v["events"] = Value::Array(vec![first; 257]);
    assert!(c.on("2026-01-10", |k| k.import_list(&v.to_string())).unwrap_err().message.contains("too many"));
}

/* ---------- import: Rust refuses what tally/seal/keys.mjs checkKeyList refuses (fuzz-confirm 29 Nov 2026, F3) ---------- */

/// A list's verdict without a computer: the text as `import_list` reads it, then `verify_chain`.
fn chain_verdict(text: &str) -> Result<(), &'static str> {
    let v: Value = serde_json::from_str(text).map_err(|_| "not JSON")?;
    let o = v.as_object().ok_or("not an object")?;
    verify_chain(o)
}

fn parity_fixture(name: &str) -> String {
    std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("../seal/test/fixtures/keylist-parity").join(name)).unwrap()
}

#[test]
fn verify_chain_refuses_what_the_page_refuses() {
    for name in ["extra-header-field", "no-stamp-field", "selfrevoke-no-domain", "selfrevoke-reason", "signed-add-label-rlo",
        "signed-add-proof-null", "signed-add-small-order-key", "signed-alg-domain-wrong", "signed-extra-event-field",
        "signed-revoke-note-other-key"] {
        assert!(chain_verdict(&parity_fixture(&format!("keylist-rust-only-{name}.json"))).is_err(), "{name} is accepted");
    }
    for name in ["bad-selfrevoke-wrong-note", "bad-signed-by-revoked"] {
        assert!(chain_verdict(&parity_fixture(&format!("{name}.json"))).is_err(), "{name} is accepted");
    }
    for name in ["create", "join", "rotate", "revoke-b", "revoke-old", "selfrevoke-b"] {
        assert_eq!(chain_verdict(&parity_fixture(&format!("valid-{name}.json"))), Ok(()), "valid-{name}");
    }
}

/// Every list in `keylist-parity/cases.json` (the folder's inputs, 22 validly signed but wrong lists, and a sample of
/// mutations; made by its make.mjs with the page's checkKeyList verdict) gets the same verdict from Rust.
#[test]
fn verify_chain_agrees_with_the_page() {
    let cases: Vec<Value> = serde_json::from_str(&parity_fixture("cases.json")).unwrap();
    assert!(cases.len() > 250, "the fixture has its cases");
    let differ: Vec<String> = cases.iter().filter_map(|c| {
        let rust = chain_verdict(c["text"].as_str().unwrap());
        (rust.is_ok() != c["js"].as_bool().unwrap()).then(|| format!("{}: page {}, Rust {rust:?}", c["name"], c["js"]))
    }).collect();
    assert!(differ.is_empty(), "{} differ:\n{}", differ.len(), differ.join("\n"));
}
