//! Seal keys: one Ed25519 signing key per person on each computer (tally/seal/NOTES.md, "Seal identity
//! specification (19 November 2026)", S1 to S6 with the audit trail additions, build plan task 1). Kinds `seal` and
//! `meaning` pass the operating system's presence check (`presence.rs`) immediately before each signature.
//!
//! The 32-byte seed lives only in the operating system's key store (`keyring`), service
//! `io.github.danielbradyis.oscail.tally.seal`, accounts `current` and `previous`. It never leaves this module: no
//! command returns it, it never goes in a file, and every copy is wiped after use (`zeroize`). A non-secret pointer
//! file, `seal-key.json` in Tally's data folder, holds the public side so `seal_key_status` never opens the key store.
//!
//! The page builds every payload as canonical bytes (RFC 8785) with `tally/seal`; Rust only checks and signs it
//! (S6). The two objects Rust makes itself at creation (the first add event and the revocation note, S1) and the
//! join request use the small canonical writer below, which covers the JSON these objects contain (objects, arrays,
//! strings, null, booleans and whole numbers); task 2's cross-check of `tally/seal/test/fixtures/rust-keys/` proves
//! it gives the same bytes as `tally/seal`'s `canonicalBytes`.
//!
//! Copyright (c) 2026 Daniel Brady. MIT License.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::collections::HashMap;
use std::time::{Duration, Instant, SystemTime};

use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use ed25519_dalek::{Signer, SigningKey, VerifyingKey};
use icu_normalizer::ComposingNormalizerBorrowed;
use serde::Serialize;
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

#[path = "presence.rs"]
pub mod presence;
use presence::PresenceCheck;

pub const SERVICE: &str = "io.github.danielbradyis.oscail.tally.seal";
const CURRENT: &str = "current";
const PREVIOUS: &str = "previous";
const POINTER: &str = "seal-key.json";
const ALG: &str = "Ed25519";
const LABEL_SEAL: &str = "oscail-tally-seal-v1";
const LABEL_KEYLIST: &str = "oscail-tally-keylist-v1";
const LABEL_JOIN: &str = "oscail-tally-join-v1";
const LABEL_REVOKE: &str = "oscail-tally-revoke-v1";
const LABEL_ENTRY: &str = "oscail-tally-audit-entry-v2";
const LABEL_MEANING: &str = "oscail-tally-meaning-v1";
/// Payloads are small objects (a key list goes in as a hash); anything larger is refused unread.
const MAX_PAYLOAD: usize = 64 * 1024;
const MAX_LIST: usize = 1024 * 1024;
const MAX_NAME: usize = 200;
const MAX_LABEL: usize = 100;
const GRACE_DAYS: i64 = 90;
const OFFER_DAYS: i64 = 30;
/// Whole numbers beyond this are not exact in JavaScript, so RFC 8785 bytes for them could differ.
const MAX_SAFE_INT: i64 = (1 << 53) - 1;

/* ---------- errors: a stable code for the page's tr(), with English words as a fallback ---------- */

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct SealError {
    pub code: &'static str,
    pub message: String,
}

fn err(code: &'static str, message: impl Into<String>) -> SealError {
    SealError { code, message: message.into() }
}

fn no_store() -> SealError {
    err(
        "seal-no-key-store",
        "This computer has no unlocked key store, so Tally cannot keep a signing key here. Sign in to a desktop session and try again.",
    )
}

fn mismatch() -> SealError {
    err("seal-key-mismatch", "Tally's record of your key does not match the key on this computer.")
}

fn no_key() -> SealError {
    err("seal-no-key", "This computer has no seal key yet.")
}

type Res<T> = Result<T, SealError>;

/* ---------- UTC days (Common rules: `YYYY-MM-DD`; plus two years keeps month and day, 29 February -> 28) ---------- */

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Day(i64);

fn is_leap(y: i64) -> bool {
    (y % 4 == 0 && y % 100 != 0) || y % 400 == 0
}

fn days_in_month(y: i64, m: u32) -> u32 {
    match m {
        2 if is_leap(y) => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    }
}

impl Day {
    /// Days since 1970-01-01 from a civil date (H. Hinnant's public-domain algorithm).
    pub fn from_ymd(y: i64, m: u32, d: u32) -> Option<Day> {
        if !(1..=12).contains(&m) || d == 0 || d > days_in_month(y, m) || !(1..=9999).contains(&y) {
            return None;
        }
        let y = if m <= 2 { y - 1 } else { y };
        let era = if y >= 0 { y } else { y - 399 } / 400;
        let yoe = y - era * 400;
        let mp = ((m + 9) % 12) as i64;
        let doy = (153 * mp + 2) / 5 + d as i64 - 1;
        let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
        Some(Day(era * 146097 + doe - 719468))
    }

    pub fn ymd(self) -> (i64, u32, u32) {
        let z = self.0 + 719468;
        let era = if z >= 0 { z } else { z - 146096 } / 146097;
        let doe = z - era * 146097;
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
        let y = yoe + era * 400;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
        let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
        (if m <= 2 { y + 1 } else { y }, m, d)
    }

    pub fn parse(s: &str) -> Option<Day> {
        let b = s.as_bytes();
        if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
            return None;
        }
        let digits = |r: std::ops::Range<usize>| -> Option<i64> {
            b[r].iter().try_fold(0i64, |n, c| c.is_ascii_digit().then(|| n * 10 + (c - b'0') as i64))
        };
        Day::from_ymd(digits(0..4)?, digits(5..7)? as u32, digits(8..10)? as u32)
    }

    pub fn today() -> Day {
        let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        Day((secs / 86_400) as i64)
    }

    pub fn plus_days(self, n: i64) -> Day {
        Day(self.0 + n)
    }

    pub fn plus_two_years(self) -> Day {
        let (y, m, d) = self.ymd();
        let d = d.min(days_in_month(y + 2, m));
        Day::from_ymd(y + 2, m, d).unwrap_or(self)
    }
}

impl std::fmt::Display for Day {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let (y, m, d) = self.ymd();
        write!(f, "{y:04}-{m:02}-{d:02}")
    }
}

/// A key signs seals up to and including `expires`, and add and revoke events for 90 days after it (S3).
pub fn expires_of(created: Day) -> Day {
    created.plus_two_years()
}

pub fn grace_end_of(created: Day) -> Day {
    expires_of(created).plus_days(GRACE_DAYS)
}

/* ---------- canonical JSON (RFC 8785, for the values these objects hold) ---------- */

pub fn canonical(v: &Value) -> Result<String, String> {
    let mut out = String::new();
    write_canonical(v, &mut out)?;
    Ok(out)
}

fn write_canonical(v: &Value, out: &mut String) -> Result<(), String> {
    match v {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => match n.as_i64() {
            Some(i) if (-MAX_SAFE_INT..=MAX_SAFE_INT).contains(&i) => out.push_str(&i.to_string()),
            _ => return Err("only whole numbers up to 2^53 - 1 are allowed".into()),
        },
        Value::String(s) => write_string(s, out),
        Value::Array(a) => {
            out.push('[');
            for (i, x) in a.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_canonical(x, out)?;
            }
            out.push(']');
        }
        Value::Object(o) => {
            // RFC 8785 3.2.3: members sorted by their names as UTF-16 code units.
            let mut keys: Vec<&String> = o.keys().collect();
            keys.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
            out.push('{');
            for (i, k) in keys.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_string(k, out);
                out.push(':');
                write_canonical(&o[k.as_str()], out)?;
            }
            out.push('}');
        }
    }
    Ok(())
}

/// The string form of ECMAScript's JSON.stringify, which RFC 8785 3.2.2.2 uses.
fn write_string(s: &str, out: &mut String) {
    out.push('"');
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{8}' => out.push_str("\\b"),
            '\u{c}' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

/* ---------- hashing, encoding, key IDs ---------- */

pub fn sha256_hex(bytes: &[u8]) -> String {
    hex(&Sha256::digest(bytes))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// `ed25519:` plus the first 16 bytes of SHA-256 of the 32-byte public key, as 32 lowercase hex characters (S1).
pub fn key_id(public: &[u8; 32]) -> String {
    format!("ed25519:{}", hex(&Sha256::digest(public)[..16]))
}

/// The bytes Rust signs: label, one 0x00 byte, payload (S6). Never bare payload bytes.
pub fn signed_message(label: &str, payload: &[u8]) -> Zeroizing<Vec<u8>> {
    let mut m = Vec::with_capacity(label.len() + 1 + payload.len());
    m.extend_from_slice(label.as_bytes());
    m.push(0);
    m.extend_from_slice(payload);
    Zeroizing::new(m)
}

pub fn label_for(kind: &str) -> Option<&'static str> {
    match kind {
        "seal" => Some(LABEL_SEAL),
        "keylist" => Some(LABEL_KEYLIST),
        "join" => Some(LABEL_JOIN),
        "revoke" => Some(LABEL_REVOKE),
        "entry" => Some(LABEL_ENTRY),
        "meaning" => Some(LABEL_MEANING),
        _ => None,
    }
}

/* ---------- the key store, behind a trait so tests use keyring-core's mock store ---------- */

pub trait SecretStore: Send + Sync {
    fn get(&self, account: &str) -> Res<Option<Zeroizing<Vec<u8>>>>;
    fn set(&self, account: &str, secret: &[u8]) -> Res<()>;
    fn delete(&self, account: &str) -> Res<()>;
}

/// Any keyring-core store: the operating system's (Windows Credential Manager, macOS Keychain, Linux Secret
/// Service, chosen by `keyring`) in the app, the in-memory mock store in tests.
pub struct KeyringStore(pub Arc<keyring_core::CredentialStore>);

/// Errors from the key store are mapped to fixed words and never formatted: some carry raw stored bytes.
fn store_error(e: keyring_core::Error) -> SealError {
    use keyring_core::Error as E;
    match e {
        E::NoStorageAccess(_) | E::PlatformFailure(_) | E::NoDefaultStore => no_store(),
        _ => err("seal-key-store-failed", "The key store on this computer refused the request."),
    }
}

impl KeyringStore {
    fn entry(&self, account: &str) -> Res<keyring_core::Entry> {
        self.0.build(SERVICE, account, None).map_err(store_error)
    }
}

impl SecretStore for KeyringStore {
    fn get(&self, account: &str) -> Res<Option<Zeroizing<Vec<u8>>>> {
        match self.entry(account)?.get_secret() {
            Ok(v) => Ok(Some(Zeroizing::new(v))),
            Err(keyring_core::Error::NoEntry) => Ok(None),
            Err(e) => Err(store_error(e)),
        }
    }
    fn set(&self, account: &str, secret: &[u8]) -> Res<()> {
        self.entry(account)?.set_secret(secret).map_err(store_error)
    }
    fn delete(&self, account: &str) -> Res<()> {
        match self.entry(account)?.delete_credential() {
            Ok(()) | Err(keyring_core::Error::NoEntry) => Ok(()),
            Err(e) => Err(store_error(e)),
        }
    }
}

/// The operating system's key store, or the "no unlocked key store" refusal (S1).
pub fn native_store() -> Res<KeyringStore> {
    if keyring::Entry::store_status().is_err() {
        return Err(no_store());
    }
    keyring_core::get_default_store().map(KeyringStore).ok_or_else(no_store)
}

/* ---------- the stored secret: 32-byte seed, then the creation day as 10 ASCII bytes ---------- */

fn encode_secret(seed: &[u8; 32], created: Day) -> Zeroizing<Vec<u8>> {
    let mut v = Zeroizing::new(Vec::with_capacity(42));
    v.extend_from_slice(seed);
    v.extend_from_slice(created.to_string().as_bytes());
    v
}

/// A key taken from the store. `SigningKey` wipes itself when dropped.
struct Held {
    signing: SigningKey,
    created: Day,
}

fn decode_secret(secret: &[u8]) -> Option<Held> {
    if secret.len() != 42 {
        return None;
    }
    let mut seed = Zeroizing::new([0u8; 32]);
    seed.copy_from_slice(&secret[..32]);
    let created = Day::parse(std::str::from_utf8(&secret[32..]).ok()?)?;
    Some(Held { signing: SigningKey::from_bytes(&seed), created })
}

/* ---------- the pointer file (non-secret) ---------- */

#[derive(Debug, Clone, Serialize, serde::Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct KeyInfo {
    pub key: String,
    pub key_id: String,
    pub created: String,
    pub expires: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, serde::Deserialize)]
pub struct Pointer {
    pub format: String,
    pub version: u32,
    pub owner: String,
    pub current: KeyInfo,
    pub previous: Option<KeyInfo>,
    /// The person's current key list (S2), as the page last gave it.
    pub list: Value,
}

fn read_pointer(dir: &Path) -> Res<Option<Pointer>> {
    let path = dir.join(POINTER);
    match std::fs::read(&path) {
        Ok(bytes) => serde_json::from_slice::<Pointer>(&bytes)
            .ok()
            .filter(|p| p.format == "tally-seal-key" && p.version == 1)
            .map(Some)
            .ok_or_else(mismatch),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err(err("seal-pointer-unreadable", "Tally could not read its record of your key.")),
    }
}

fn write_pointer(dir: &Path, p: &Pointer) -> Res<()> {
    let fail = || err("seal-pointer-unwritable", "Tally could not save its record of your key.");
    std::fs::create_dir_all(dir).map_err(|_| fail())?;
    let bytes = serde_json::to_vec_pretty(p).map_err(|_| fail())?;
    crate::atomic_write(&dir.join(POINTER), &bytes).map_err(|_| fail())
}

fn info_of(signing: &SigningKey, created: Day, label: &str) -> KeyInfo {
    let public = signing.verifying_key().to_bytes();
    KeyInfo {
        key: B64.encode(public),
        key_id: key_id(&public),
        created: created.to_string(),
        expires: expires_of(created).to_string(),
        label: label.to_string(),
    }
}

fn day_of(s: &str) -> Res<Day> {
    Day::parse(s).ok_or_else(mismatch)
}

/* ---------- names and labels (stored in NFC; Rust normalises them itself, whatever the page sent; S1, Common rules) ---------- */

/// Exactly the characters `tally/seal`'s `isName` refuses, so Rust never makes a name the verifier rejects: the list in
/// `tally/seal/test/fixtures/hidden-name-chars.txt` (controls, every Unicode format character, line and paragraph
/// separators, and filler characters that show as nothing; security round 2, finding 4). Both tests scan every code
/// point against that file.
fn hidden_char(c: char) -> bool {
    matches!(c, '\u{0}'..='\u{1f}' | '\u{7f}'..='\u{9f}' | '\u{ad}' | '\u{34f}' | '\u{600}'..='\u{605}' | '\u{61c}' | '\u{6dd}' | '\u{70f}'
        | '\u{890}'..='\u{891}' | '\u{8e2}' | '\u{115f}'..='\u{1160}' | '\u{17b4}'..='\u{17b5}' | '\u{180b}'..='\u{180f}' | '\u{200b}'..='\u{200f}'
        | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{2800}' | '\u{3164}' | '\u{fe00}'..='\u{fe0f}' | '\u{feff}' | '\u{ffa0}'
        | '\u{fff9}'..='\u{fffb}' | '\u{110bd}' | '\u{110cd}' | '\u{13430}'..='\u{1343f}' | '\u{1bca0}'..='\u{1bca3}' | '\u{1d173}'..='\u{1d17a}'
        | '\u{e0000}'..='\u{e0fff}')
}

/// Trimmed text of at most `max` UTF-16 units (the length `tally/seal` counts) with no hidden character.
fn clean_text(s: &str, max: usize, allow_empty: bool, what: &str) -> Res<String> {
    let t = s.trim();
    if (!allow_empty && t.is_empty()) || t.encode_utf16().count() > max || t.chars().any(hidden_char) {
        return Err(err("seal-bad-text", format!("The {what} is empty, too long or contains control characters.")));
    }
    Ok(t.to_string())
}

/// A name (owner, computer label) as it is signed: trimmed, then in Unicode NFC (the spec's Common rules; the
/// verifier refuses a name that is not NFC with `name-not-nfc`), then checked as `clean_text` checks it. A name in
/// another form is normalised, not refused, so a decomposed and a composed name give the same signed bytes, the bytes
/// `tally/seal` makes from the same NFC text. The length is counted after normalising, as the verifier counts it
/// (`nameIn` in `tally/seal/keys.mjs` counts before normalising and does not trim; that is the JS side's to align).
fn clean_name(s: &str, max: usize, allow_empty: bool, what: &str) -> Res<String> {
    let nfc = ComposingNormalizerBorrowed::new_nfc().normalize(s.trim()).into_owned();
    clean_text(&nfc, max, allow_empty, what)
}

/* ---------- the operations, with the store, folder, today and random source passed in ---------- */

pub struct SealKeys<'a> {
    pub store: &'a dyn SecretStore,
    pub dir: &'a Path,
    pub today: Day,
    /// Fills a new seed. The app passes the operating system's random source; tests pass fixed seeds.
    pub random: &'a dyn Fn(&mut [u8; 32]) -> Res<()>,
    /// Asks the operating system to confirm the person is present, before each signature but `entry` and before a
    /// rotation (S1, S6).
    pub presence: &'a dyn PresenceCheck,
    /// The project whose entry session is open, if any: kind `entry` signs only for it (A2, S6).
    pub entry_session: Option<&'a str>,
}

/// Kinds that need the presence check immediately before each signature (S6 addition; TA-SH-11; making a key and
/// importing a key list also ask, in `create` and `import_list`): seals,
/// signatures with meaning, and everything that changes who is trusted (key list events, revocation notes, join
/// requests; engine review 29 November 2026). `entry` asks once, when its session opens (`SealState::start_session`).
pub fn needs_presence(kind: &str) -> bool {
    matches!(kind, "seal" | "meaning" | "keylist" | "revoke" | "join")
}

const ENTRY_FIELDS: [&str; 15] =
    ["alg", "device", "domain", "new", "old", "prev", "project", "seq", "type", "v", "what", "when", "who", "why", "zone"];
const ENTRY_OPTIONAL: [&str; 3] = ["new", "old", "why"];

fn is_hex64(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

/// `2026-11-18T10:00:00.000Z`, the form `tally/audit` writes.
fn is_when(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 24
        && b.iter().enumerate().all(|(i, c)| match i {
            4 | 7 => *c == b'-',
            10 => *c == b'T',
            13 | 16 => *c == b':',
            19 => *c == b'.',
            23 => *c == b'Z',
            _ => c.is_ascii_digit(),
        })
}

/// A version 2 trail entry without `sig`, with `project` added (tally/audit/NOTES.md A1, A2): the fields, their
/// kinds, and `who` naming this computer's current key and key list. The chain and the event table stay
/// `tally/audit`'s job.
fn entry_ok(o: &Map<String, Value>, p: &Pointer) -> bool {
    let text = |k: &str, max: usize| str_field(o, k).is_some_and(|s| !s.is_empty() && s.chars().count() <= max);
    let fields_ok = o.keys().all(|k| ENTRY_FIELDS.contains(&k.as_str()))
        && ENTRY_FIELDS.iter().all(|k| ENTRY_OPTIONAL.contains(k) || o.contains_key(*k));
    let who_ok = o.get("who").and_then(Value::as_object).is_some_and(|w| {
        w.len() == 3
            && str_field(w, "name") == Some(p.owner.as_str())
            && str_field(w, "keyId") == Some(p.current.key_id.as_str())
            && str_field(w, "userId").is_some()
            && str_field(w, "userId") == p.list.get("listId").and_then(Value::as_str)
    });
    fields_ok
        && who_ok
        && o.get("v").and_then(Value::as_i64) == Some(2)
        && o.get("seq").and_then(Value::as_i64).is_some_and(|n| (1..=MAX_SAFE_INT).contains(&n))
        && str_field(o, "prev").is_some_and(is_hex64)
        && str_field(o, "when").is_some_and(is_when)
        && text("device", MAX_NAME)
        && text("type", MAX_NAME)
        && text("zone", 64)
        && text("project", MAX_NAME)
}

pub fn os_random(seed: &mut [u8; 32]) -> Res<()> {
    getrandom::fill(seed).map_err(|_| err("seal-no-random", "This computer's random source failed, so no key was made."))
}

fn sign_object(signing: &SigningKey, label: &str, obj: &Map<String, Value>) -> Res<String> {
    let bytes = canonical(&Value::Object(obj.clone())).map_err(|m| err("seal-payload-bad", m))?;
    Ok(B64.encode(signing.sign(&signed_message(label, bytes.as_bytes())).to_bytes()))
}

fn obj(v: Value) -> Map<String, Value> {
    match v {
        Value::Object(m) => m,
        _ => Map::new(),
    }
}

/// The revocation note for a key, signed by that key over the note without `sig` (S4).
fn make_note(signing: &SigningKey, today: Day) -> Res<Value> {
    let public = signing.verifying_key().to_bytes();
    let mut note = obj(json!({
        "alg": ALG, "domain": LABEL_REVOKE, "format": "tally-key-revocation", "version": 1,
        "key": B64.encode(public), "keyId": key_id(&public), "made": today.to_string(), "reason": "unspecified",
    }));
    let sig = sign_object(signing, LABEL_REVOKE, &note)?;
    note.insert("sig".into(), Value::String(sig));
    Ok(Value::Object(note))
}

/// A join request, signed by the key it offers over the request without `sig` (S2).
fn make_join(signing: &SigningKey, label: &str, owner: &str, today: Day) -> Res<Value> {
    let public = signing.verifying_key().to_bytes();
    let mut req = obj(json!({
        "alg": ALG, "domain": LABEL_JOIN, "key": B64.encode(public), "keyId": key_id(&public),
        "label": label, "date": today.to_string(), "owner": owner,
    }));
    let sig = sign_object(signing, LABEL_JOIN, &req)?;
    req.insert("sig".into(), Value::String(sig));
    Ok(Value::Object(req))
}

/// A new key list whose first event adds `signing`, signed by itself, with `proof` null (S2).
fn make_first_list(signing: &SigningKey, created: Day, owner: &str, label: &str) -> Res<Value> {
    let public = signing.verifying_key().to_bytes();
    let id = key_id(&public);
    let header = json!({ "format": "tally-keys", "version": 1, "listId": id, "owner": owner });
    let prev = sha256_hex(canonical(&header).map_err(|m| err("seal-payload-bad", m))?.as_bytes());
    let mut event = obj(json!({
        "alg": ALG, "domain": LABEL_KEYLIST, "type": "add", "key": B64.encode(public), "keyId": id,
        "date": created.to_string(), "label": label, "expires": expires_of(created).to_string(), "proof": null,
        "prev": prev, "by": id,
    }));
    let sig = sign_object(signing, LABEL_KEYLIST, &event)?;
    event.insert("sig".into(), Value::String(sig));
    event.insert("stamp".into(), Value::Null);
    let mut list = obj(header);
    list.insert("events".into(), Value::Array(vec![Value::Object(event)]));
    Ok(Value::Object(list))
}

fn str_field<'v>(o: &'v Map<String, Value>, k: &str) -> Option<&'v str> {
    o.get(k).and_then(Value::as_str)
}

impl SealKeys<'_> {
    /// S1: asked again for every signature, never cached; anything but a clear yes signs nothing.
    fn confirm(&self, kind: &str) -> Res<()> {
        match presence::refusal(self.presence.confirm(presence_words(kind))) {
            Some(refused) => Err(refusal_for(kind, refused)),
            None => Ok(()),
        }
    }

    fn new_key(&self) -> Res<SigningKey> {
        let mut seed = Zeroizing::new([0u8; 32]);
        (self.random)(&mut seed)?;
        Ok(SigningKey::from_bytes(&seed))
    }

    /// Takes a key from the store and checks it against the pointer; any difference is refused (S1).
    fn load(&self, account: &str, info: &KeyInfo) -> Res<Held> {
        let secret = self.store.get(account)?.ok_or_else(mismatch)?;
        let held = decode_secret(&secret).ok_or_else(mismatch)?;
        let public = held.signing.verifying_key().to_bytes();
        if B64.encode(public) != info.key || key_id(&public) != info.key_id || held.created.to_string() != info.created {
            return Err(mismatch());
        }
        Ok(held)
    }

    fn store_key(&self, account: &str, signing: &SigningKey, created: Day) -> Res<()> {
        let seed = Zeroizing::new(signing.to_bytes());
        self.store.set(account, &encode_secret(&seed, created))
    }

    /// Removes the previous key once its grace has ended (S1: it stays "until its grace ends").
    fn drop_old_previous(&self, p: &mut Pointer) -> Res<()> {
        if let Some(prev) = &p.previous
            && self.today > grace_end_of(day_of(&prev.created)?)
        {
            self.store.delete(PREVIOUS)?;
            p.previous = None;
            write_pointer(self.dir, p)?;
        }
        Ok(())
    }

    /// Undoes a rotation that stopped before its pointer was written (review round 1): `previous` then holds the
    /// key the pointer still calls current, and the pointer has no previous key. The half-made new key was never
    /// shown to the page, so the old key goes back to `current`.
    fn repair(&self, p: &Pointer) -> Res<()> {
        if p.previous.is_some() {
            return Ok(());
        }
        if let Some(secret) = self.store.get(PREVIOUS)?
            && let Some(held) = decode_secret(&secret)
            && B64.encode(held.signing.verifying_key().to_bytes()) == p.current.key
        {
            self.store.set(CURRENT, &secret)?;
            self.store.delete(PREVIOUS)?;
        }
        Ok(())
    }

    /// What the page needs to know, from the pointer file only: the key store is not opened.
    pub fn status(&self) -> Res<Value> {
        let Some(p) = read_pointer(self.dir)? else {
            return Ok(json!({ "exists": false, "today": self.today.to_string() }));
        };
        let created = day_of(&p.current.created)?;
        let expires = expires_of(created);
        Ok(json!({
            "exists": true,
            "today": self.today.to_string(),
            "owner": p.owner,
            "current": p.current,
            "previous": p.previous,
            "list": p.list,
            "canSeal": self.today <= expires,
            "canSignEvents": self.today <= grace_end_of(created),
            "offerRotation": self.today >= expires.plus_days(-OFFER_DAYS) && p.previous.is_none(),
        }))
    }

    /// S1: makes the first key, its key list (one add event) and its revocation note.
    pub fn create(&self, name: &str, label: &str) -> Res<Value> {
        let owner = clean_name(name, MAX_NAME, false, "name")?;
        let label = clean_name(label, MAX_LABEL, true, "computer label")?;
        match read_pointer(self.dir)? {
            // A key past its grace can sign nothing, so a new one (and a new list) may replace it (S3).
            Some(p) if self.today <= grace_end_of(day_of(&p.current.created)?) => {
                return Err(err("seal-key-exists", "This computer already has a seal key."));
            }
            // With no pointer, a stored key cannot be used (its owner and list are unknown), so it is replaced: this
            // also recovers from a first creation that stopped before its pointer was written (review round 1). A
            // key that was in use is withdrawn with its revocation note.
            _ => {}
        }
        // Before any key is made or stored: a refusal leaves the store and the pointer as they were.
        self.confirm("create")?;
        let signing = self.new_key()?;
        let created = self.today;
        let list = make_first_list(&signing, created, &owner, &label)?;
        let note = make_note(&signing, created)?;
        let info = info_of(&signing, created, &label);
        self.store_key(CURRENT, &signing, created)?;
        write_pointer(
            self.dir,
            &Pointer { format: "tally-seal-key".into(), version: 1, owner: owner.clone(), current: info.clone(), previous: None, list: list.clone() },
        )?;
        // Only now, with the new pointer saved: a key left from before can sign nothing more.
        self.store.delete(PREVIOUS)?;
        Ok(json!({
            "key": info.key, "keyId": info.key_id, "created": info.created, "expires": info.expires,
            "owner": owner, "label": label, "list": list, "note": note,
        }))
    }

    /// S2: a join request for this computer's key, to carry to a computer that already holds a listed key.
    pub fn join_request(&self) -> Res<Value> {
        let p = read_pointer(self.dir)?.ok_or_else(no_key)?;
        self.repair(&p)?;
        let held = self.load(CURRENT, &p.current)?;
        if self.today > grace_end_of(held.created) {
            return Err(expired_events());
        }
        self.confirm("join")?;
        make_join(&held.signing, &p.current.label, &p.owner, self.today)
    }

    /// S6: signs `label, 0x00, payload` for one of the six kinds, after checking the payload names that label, is
    /// canonical, names this computer's key and is dated today. Returns the 64-byte signature as base64.
    pub fn sign(&self, kind: &str, payload: &str) -> Res<String> {
        let label = label_for(kind).ok_or_else(|| err("seal-kind-unknown", "Tally does not sign this kind of object."))?;
        if payload.len() > MAX_PAYLOAD {
            return Err(err("seal-payload-bad", "The object to sign is too large."));
        }
        let value: Value = serde_json::from_str(payload).map_err(|_| err("seal-payload-bad", "The object to sign is not valid JSON."))?;
        let Value::Object(o) = &value else {
            return Err(err("seal-payload-bad", "The object to sign is not a JSON object."));
        };
        // Canonical bytes only: this also refuses repeated fields, which the parser would have merged.
        if canonical(&value).ok().as_deref() != Some(payload) {
            return Err(err("seal-payload-bad", "The object to sign is not in canonical form."));
        }
        if str_field(o, "alg") != Some(ALG) {
            return Err(err("seal-alg-wrong", "The object to sign does not name the Ed25519 signing method."));
        }
        if str_field(o, "domain") != Some(label) {
            return Err(err("seal-domain-wrong", "The object to sign is labelled for a different use."));
        }
        let mut p = read_pointer(self.dir)?.ok_or_else(no_key)?;
        self.repair(&p)?;
        self.drop_old_previous(&mut p)?;
        // A seal names its signer, which must be the owner of this computer's key list (S8 check 6).
        if kind == "seal" && str_field(o, "signer") != Some(p.owner.as_str()) {
            return Err(err("seal-signer-wrong", "The name in the object to sign differs from the name on your key list."));
        }
        if kind == "entry" && !entry_ok(o, &p) {
            return Err(err("seal-entry-bad", "The trail entry to sign is not a version 2 entry by this computer's key."));
        }
        if kind == "entry" && (self.entry_session.is_none() || str_field(o, "project") != self.entry_session) {
            return Err(err("seal-entry-locked", "This project is locked, so Tally cannot record your change. Unlock it to enter data."));
        }
        // Which key signs: the one the payload names. Only a key list event may use the previous key (rotation, S3).
        let (named_id, named_key) = match kind {
            "keylist" => (str_field(o, "by"), None),
            "entry" => (o.get("who").and_then(Value::as_object).and_then(|w| str_field(w, "keyId")), None),
            _ => (str_field(o, "keyId"), Some(str_field(o, "key"))),
        };
        let date_field = match kind {
            "keylist" | "join" => Some("date"),
            "revoke" => Some("made"),
            _ => None,
        };
        let (account, info) = if named_id == Some(p.current.key_id.as_str()) {
            (CURRENT, &p.current)
        } else if matches!(kind, "keylist" | "revoke") && p.previous.as_ref().is_some_and(|k| named_id == Some(k.key_id.as_str())) {
            (PREVIOUS, p.previous.as_ref().unwrap_or(&p.current))
        } else {
            return Err(err("seal-key-not-here", "The object to sign names a key that is not on this computer."));
        };
        if let Some(k) = named_key
            && k != Some(info.key.as_str())
        {
            return Err(err("seal-key-not-here", "The object to sign names a key that is not on this computer."));
        }
        if let Some(f) = date_field
            && str_field(o, f) != Some(self.today.to_string().as_str())
        {
            return Err(err("seal-date-wrong", "The object to sign is not dated today."));
        }
        let held = self.load(account, info)?;
        if matches!(kind, "seal" | "entry" | "meaning") && self.today > expires_of(held.created) {
            return Err(err("seal-key-expired", "This key is past its two-year limit and can no longer seal. Make a new key."));
        }
        if self.today > grace_end_of(held.created) {
            return Err(expired_events());
        }
        if needs_presence(kind) {
            self.confirm(kind)?;
        }
        Ok(B64.encode(held.signing.sign(&signed_message(label, payload.as_bytes())).to_bytes()))
    }

    /// S3: makes a new key; the old one moves to `previous`, where it can still sign the new key's add event.
    pub fn rotate(&self) -> Res<Value> {
        let mut p = read_pointer(self.dir)?.ok_or_else(no_key)?;
        self.repair(&p)?;
        self.drop_old_previous(&mut p)?;
        if p.previous.is_some() {
            return Err(err("seal-rotate-busy", "Your previous key is still in its 90 days after expiry, so Tally cannot make another new key yet."));
        }
        let old = self.load(CURRENT, &p.current)?;
        if self.today > grace_end_of(old.created) {
            return Err(expired_events());
        }
        // Before any key is made or stored: a refusal leaves the store and the pointer as they were.
        self.confirm("rotate")?;
        let signing = self.new_key()?;
        let label = p.current.label.clone();
        let join = make_join(&signing, &label, &p.owner, self.today)?;
        let note = make_note(&signing, self.today)?;
        let info = info_of(&signing, self.today, &label);
        // Order: previous first, then current, then the pointer. A stop part way is undone by `repair`.
        self.store_key(PREVIOUS, &old.signing, old.created)?;
        self.store_key(CURRENT, &signing, self.today)?;
        p.previous = Some(p.current.clone());
        p.current = info.clone();
        write_pointer(self.dir, &p)?;
        Ok(json!({
            "key": info.key, "keyId": info.key_id, "created": info.created, "expires": info.expires,
            "previousKeyId": p.previous.as_ref().map(|k| k.key_id.clone()),
            "joinRequest": join, "note": note,
        }))
    }

    /// Keeps a key list the page has already verified (task 2's chain check), if it lists this computer's key,
    /// does not withdraw it, and belongs to the same person.
    pub fn import_list(&self, list: &str) -> Res<Value> {
        let bad = |m: &str| err("seal-list-refused", m.to_string());
        if list.len() > MAX_LIST {
            return Err(bad("This key list is too large."));
        }
        let mut p = read_pointer(self.dir)?.ok_or_else(no_key)?;
        let value: Value = serde_json::from_str(list).map_err(|_| bad("This is not a Tally key list."))?;
        let o = value.as_object().ok_or_else(|| bad("This is not a Tally key list."))?;
        let events = o.get("events").and_then(Value::as_array);
        if str_field(o, "format") != Some("tally-keys") || o.get("version") != Some(&json!(1)) || str_field(o, "listId").is_none() || events.is_none() {
            return Err(bad("This is not a Tally key list."));
        }
        if str_field(o, "owner") != Some(p.owner.as_str()) {
            return Err(bad("This key list belongs to someone else."));
        }
        let events = events.unwrap_or(&Vec::new()).clone();
        let mine = |e: &Value, ty: &str| {
            e.as_object().is_some_and(|e| str_field(e, "type") == Some(ty) && str_field(e, "keyId") == Some(p.current.key_id.as_str()))
        };
        let added = events.iter().any(|e| mine(e, "add") && e.get("key").and_then(Value::as_str) == Some(p.current.key.as_str()));
        if !added {
            return Err(bad("This key list does not contain this computer's key."));
        }
        if events.iter().any(|e| mine(e, "revoke")) {
            return Err(bad("This key list withdraws this computer's key."));
        }
        verify_chain(o).map_err(|m| bad(&format!("This key list is not intact: {m}.")))?;
        // A list adds trusted keys: asked after every check, before the pointer is written.
        self.confirm("import")?;
        p.list = value;
        write_pointer(self.dir, &p)?;
        self.status()
    }
}

/* ---------- the key-list check: the same rules as tally/seal/keys.mjs checkKeyList, checkJoin and checkNote ---------- */

const HEADER_FIELDS: [&str; 5] = ["format", "version", "listId", "owner", "events"];
const ADD_FIELDS: [&str; 13] = ["alg", "domain", "type", "key", "keyId", "date", "label", "expires", "proof", "prev", "by", "sig", "stamp"];
const REVOKE_FIELDS: [&str; 12] = ["alg", "domain", "type", "key", "keyId", "date", "reason", "note", "prev", "by", "sig", "stamp"];
const JOIN_FIELDS: [&str; 8] = ["alg", "domain", "key", "keyId", "label", "date", "owner", "sig"];
const NOTE_FIELDS: [&str; 9] = ["alg", "domain", "format", "version", "key", "keyId", "made", "reason", "sig"];
const REASONS: [&str; 3] = ["lost", "replaced", "unspecified"];

/// Exactly these fields, no more (keys.mjs `keysAre`).
fn fields_are(o: &Map<String, Value>, names: &[&str]) -> bool {
    o.len() == names.len() && names.iter().all(|n| o.contains_key(*n))
}

/// The number 1, however the text wrote it (`1`, `1.0`, `1e0`), as `JSON.parse` reads it.
fn is_one(v: Option<&Value>) -> bool {
    v.and_then(Value::as_f64) == Some(1.0)
}

/// Base64 in its one form (record.mjs `fromBase64`): it decodes, and encodes back to the same text.
fn b64_strict(s: &str) -> Option<Vec<u8>> {
    let b = B64.decode(s).ok()?;
    (B64.encode(&b) == s).then_some(b)
}

/// A public key as keys.mjs `keyBytes` takes it: 32 bytes in base64, a point in its one encoding, not of small order.
fn strict_key(v: Option<&Value>) -> Option<VerifyingKey> {
    let public: [u8; 32] = b64_strict(v?.as_str()?)?.try_into().ok()?;
    let vk = VerifyingKey::from_bytes(&public).ok()?;
    (vk.to_edwards().compress().to_bytes() == public && !vk.is_weak()).then_some(vk)
}

fn key_id_ok(s: &str) -> bool {
    s.strip_prefix("ed25519:").is_some_and(|h| h.len() == 32 && h.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)))
}

/// keys.mjs `isName`: text of 1 (or 0, where allowed) to `max` UTF-16 units with no hidden character; not trimmed.
fn is_name(v: Option<&Value>, allow_empty: bool, max: usize) -> bool {
    v.and_then(Value::as_str).is_some_and(|s| (allow_empty || !s.is_empty()) && s.encode_utf16().count() <= max && !s.chars().any(hidden_char))
}

fn is_nfc(v: Option<&Value>) -> bool {
    v.and_then(Value::as_str).is_some_and(|s| ComposingNormalizerBorrowed::new_nfc().normalize(s) == s)
}

/// keys.mjs `isDay`: `YYYY-MM-DD`, a real day (years 0000 to 9999, as JavaScript's Date reads them).
fn chain_day(s: &str) -> Option<Day> {
    match s.strip_prefix("0000") {
        // year 0 is a leap year; 400 years later the calendar repeats, 146,097 days on
        Some(rest) => Day::parse(&format!("0400{rest}")).map(|d| d.plus_days(-146_097)),
        None => Day::parse(s),
    }
}

fn day_field(v: Option<&Value>) -> Option<&str> {
    v.and_then(Value::as_str).filter(|s| chain_day(s).is_some())
}

/// keys.mjs `plusTwoYears` on a valid day, as text: the same month and day two years on, else 28 February.
fn two_years_on(day: &str) -> String {
    let y = day[..4].parse::<u32>().unwrap_or(0) + 2;
    let out = format!("{y:04}{}", &day[4..]);
    if chain_day(&out).is_some() { out } else { format!("{y:04}-02-28") }
}

/// The last day a key signs list events: its expiry plus the 90-day grace (None past the year 9999, which no day reaches).
fn grace_end(expires: &str) -> Option<String> {
    let d = chain_day(expires)?.plus_days(GRACE_DAYS);
    (d.ymd().0 <= 9999).then(|| d.to_string())
}

fn sig_ok(k: &VerifyingKey, label: &str, payload: &Value, sig: Option<&Value>) -> bool {
    let Some(sig) = sig.and_then(Value::as_str).and_then(b64_strict).and_then(|b| <[u8; 64]>::try_from(b).ok()) else { return false };
    let Ok(c) = canonical(payload) else { return false };
    k.verify_strict(&signed_message(label, c.as_bytes()), &ed25519_dalek::Signature::from_bytes(&sig)).is_ok()
}

/// keys.mjs `firstChecks`: alg, domain, a sound key whose key name is `keyId`, the named fields in NFC.
fn first_checks(o: &Map<String, Value>, label: &str, names: &[&str]) -> Option<VerifyingKey> {
    if str_field(o, "alg") != Some(ALG) || str_field(o, "domain") != Some(label) {
        return None;
    }
    let vk = strict_key(o.get("key"))?;
    (str_field(o, "keyId") == Some(key_id(vk.as_bytes()).as_str()) && names.iter().all(|n| is_nfc(o.get(*n)))).then_some(vk)
}

/// The fields without `sig`, with a `version` written `1.0` read as 1 (what the page signs and checks).
fn payload_without_sig(o: &Map<String, Value>) -> Value {
    let mut c = o.clone();
    c.remove("sig");
    if c.contains_key("version") {
        c.insert("version".into(), json!(1));
    }
    Value::Object(c)
}

/// keys.mjs `checkJoin`: a join request with its own signature.
fn join_ok(v: &Value) -> bool {
    let Some(o) = v.as_object() else { return false };
    if !fields_are(o, &JOIN_FIELDS) {
        return false;
    }
    let Some(vk) = first_checks(o, LABEL_JOIN, &["label", "owner"]) else { return false };
    is_name(o.get("label"), true, MAX_LABEL) && is_name(o.get("owner"), false, MAX_NAME) && day_field(o.get("date")).is_some()
        && sig_ok(&vk, LABEL_JOIN, &payload_without_sig(o), o.get("sig"))
}

/// keys.mjs `checkNote`: a revocation note signed by the key it withdraws.
fn note_ok(v: &Value) -> bool {
    let Some(o) = v.as_object() else { return false };
    if !fields_are(o, &NOTE_FIELDS) {
        return false;
    }
    let Some(vk) = first_checks(o, LABEL_REVOKE, &[]) else { return false };
    str_field(o, "format") == Some("tally-key-revocation") && is_one(o.get("version")) && str_field(o, "reason") == Some("unspecified")
        && day_field(o.get("made")).is_some() && sig_ok(&vk, LABEL_REVOKE, &payload_without_sig(o), o.get("sig"))
}

/// One key the list has added so far.
struct Listed {
    vk: VerifyingKey,
    b64: String,
    created: String,
    expires: String,
    revoked: bool,
}

/// Checks a key list as tally/seal/keys.mjs `checkKeyList` does, so a list the page wrongly passed is still refused
/// (fuzz review 29 Nov 2026, F1; fuzz-confirm 29 Nov 2026, F3: Rust refused less than the page). The same rules:
/// exactly the header, event, join-request and note fields; format, version, alg, domains; `listId` and every key name
/// `ed25519:` plus 32 lowercase hex characters, each the name of its key; keys in their one base64 and point encoding,
/// not of small order; names in NFC, at most 200 (labels 100) UTF-16 units, none of the hidden characters; real days,
/// never going back (a key withdrawing itself excepted), expiry two years after creation; each `prev` the SHA-256 of
/// the header or of the event before without `sig` and `stamp`; the first event the list's own key, self-signed,
/// with no proof; a later add proved by its key's join request and signed by a listed key, unwithdrawn and within its
/// two years plus 90 days; a withdrawal of a listed key, for a known reason, any note signed by that key, signed by
/// another usable key or by none (a key withdrawing itself, through its note). A stamp is null or base64; the page
/// checks the token itself (Rust has no time-stamp checker here).
fn verify_chain(o: &Map<String, Value>) -> Result<(), &'static str> {
    if !fields_are(o, &HEADER_FIELDS) || str_field(o, "format") != Some("tally-keys") || !is_one(o.get("version")) {
        return Err("its header is not a key list's");
    }
    let list_id = str_field(o, "listId").filter(|s| key_id_ok(s)).ok_or("its list name is not valid")?;
    if !is_nfc(o.get("owner")) || !is_name(o.get("owner"), false, MAX_NAME) {
        return Err("its owner's name is not valid");
    }
    let owner = str_field(o, "owner").unwrap_or("");
    let events = o.get("events").and_then(Value::as_array).ok_or("it has no events")?;
    if events.is_empty() || events.len() > 256 {
        return Err("it has no events or too many");
    }
    let header = json!({ "format": "tally-keys", "version": 1, "listId": list_id, "owner": owner });
    let hash = |v: &Value| canonical(v).map(|c| sha256_hex(c.as_bytes())).map_err(|_| "an event cannot be read");
    let mut prev = hash(&header)?;
    let mut last_date = String::from("0000-00-00");
    let mut keys: HashMap<String, Listed> = HashMap::new();
    let usable = |k: &Listed, date: &str| !k.revoked && date >= k.created.as_str() && grace_end(&k.expires).is_some_and(|g| date <= g.as_str());
    for (i, e) in events.iter().enumerate() {
        let e = e.as_object().ok_or("an event is not an object")?;
        let ty = str_field(e, "type").filter(|t| *t == "add" || *t == "revoke").ok_or("an event has no valid type")?;
        if !fields_are(e, if ty == "add" { &ADD_FIELDS } else { &REVOKE_FIELDS }) {
            return Err("an event has the wrong fields");
        }
        let vk = first_checks(e, LABEL_KEYLIST, if ty == "add" { &["label"] } else { &[] }).ok_or("an event's alg, domain, key or key name is not valid")?;
        let key_b64 = str_field(e, "key").unwrap_or("");
        let key_id_s = str_field(e, "keyId").unwrap_or("");
        let date = day_field(e.get("date")).ok_or("an event's date is not a day")?;
        if str_field(e, "prev") != Some(prev.as_str()) {
            return Err("the events do not follow each other");
        }
        let by = str_field(e, "by").filter(|s| key_id_ok(s)).ok_or("an event has no valid signer")?;
        let self_revoke = ty == "revoke" && by == key_id_s;
        if !self_revoke {
            if date < last_date.as_str() {
                return Err("the events' dates go backwards");
            }
            last_date = date.to_string();
        }
        let mut core = e.clone();
        core.remove("sig");
        core.remove("stamp");
        if let Some(Value::Object(n)) = core.get_mut("note") {
            if is_one(n.get("version")) {
                n.insert("version".into(), json!(1)); // as JSON.parse reads 1.0
            }
        }
        let core = Value::Object(core);
        prev = hash(&core)?;
        let sig = e.get("sig");
        if ty == "add" {
            if !is_name(e.get("label"), true, MAX_LABEL) {
                return Err("a key's label is not valid");
            }
            if keys.contains_key(key_id_s) || keys.values().any(|k| k.b64 == key_b64) {
                return Err("a key is listed twice");
            }
            let created = if i == 0 {
                if !e.get("proof").is_some_and(Value::is_null) || by != key_id_s || key_id_s != list_id {
                    return Err("the first event is not the list's own key");
                }
                if str_field(e, "expires") != Some(two_years_on(date).as_str()) || !sig_ok(&vk, LABEL_KEYLIST, &core, sig) {
                    return Err("a signature or expiry does not verify");
                }
                date.to_string()
            } else {
                let p = e.get("proof").filter(|p| join_ok(p)).and_then(Value::as_object).ok_or("an added key's join request does not verify")?;
                let p_date = str_field(p, "date").unwrap_or("");
                if p.get("key") != e.get("key") || p.get("keyId") != e.get("keyId") || p.get("label") != e.get("label")
                    || str_field(p, "owner") != Some(owner) || p_date > date {
                    return Err("an added key's join request is for another key");
                }
                let signer = keys.get(by).ok_or("an event is signed by a key not listed before it")?;
                if signer.revoked {
                    return Err("an event is signed by a withdrawn key");
                }
                if str_field(e, "expires") != Some(two_years_on(p_date).as_str()) || !usable(signer, date) || !sig_ok(&signer.vk, LABEL_KEYLIST, &core, sig) {
                    return Err("a signature, signing date or expiry does not verify");
                }
                p_date.to_string()
            };
            let expires = str_field(e, "expires").unwrap_or("").to_string();
            keys.insert(key_id_s.to_string(), Listed { vk, b64: key_b64.to_string(), created, expires, revoked: false });
        } else {
            let target = keys.get(key_id_s).ok_or("a withdrawal names a key not listed before it")?;
            if target.revoked {
                return Err("a key is withdrawn twice");
            }
            if target.b64 != key_b64 {
                return Err("a withdrawal's key does not match the listed key");
            }
            if !str_field(e, "reason").is_some_and(|r| REASONS.contains(&r)) {
                return Err("a withdrawal's reason is not valid");
            }
            let note = e.get("note").unwrap_or(&Value::Null);
            if !note.is_null() && (!note_ok(note) || note.get("key") != e.get("key") || note.get("keyId") != e.get("keyId")) {
                return Err("a withdrawal's note does not verify");
            }
            if self_revoke {
                // Only through the key's own signed note.
                if !sig.is_some_and(Value::is_null) || note.is_null() {
                    return Err("a withdrawal's note does not verify");
                }
            } else {
                let signer = keys.get(by).ok_or("an event is signed by a key not listed before it")?;
                if signer.revoked {
                    return Err("an event is signed by a withdrawn key");
                }
                if !usable(signer, date) || !sig_ok(&signer.vk, LABEL_KEYLIST, &core, sig) {
                    return Err("a signature or signing date does not verify");
                }
            }
            if let Some(t) = keys.get_mut(key_id_s) {
                t.revoked = true;
            }
        }
        match e.get("stamp") {
            Some(Value::Null) => {}
            Some(Value::String(s)) if !s.is_empty() && b64_strict(s).is_some() => {}
            _ => return Err("an event's stamp is not valid"),
        }
    }
    Ok(())
}

/// The phrase the system's own dialog shows, where the system lets Tally word it (Windows, macOS).
fn presence_words(kind: &str) -> &'static str {
    match kind {
        "seal" => "Confirm it is you to seal this file in Tally.",
        "create" => "Confirm it is you to make a seal key in Tally.",
        "import" => "Confirm it is you to import a key list in Tally.",
        _ => "Confirm it is you to sign in Tally.",
    }
}

/// A refusal's words say what did not happen: making a key and importing a key list sign nothing the person sees,
/// so "Nothing was signed." becomes what was left undone. The code is unchanged.
fn refusal_for(kind: &str, mut refused: SealError) -> SealError {
    let (sentence, clause) = match kind {
        "create" => ("No key was made.", "so no key was made"),
        "import" => ("No key list was imported.", "so no key list was imported"),
        _ => return refused,
    };
    refused.message = refused
        .message
        .replace("Signing cancelled. Nothing was signed.", &format!("Cancelled. {sentence}"))
        .replace("Nothing was signed.", sentence)
        .replace("so nothing was signed", clause);
    refused
}

fn expired_events() -> SealError {
    err("seal-key-past-grace", "This key is more than 90 days past its two-year limit and can sign nothing. Start a new key list.")
}

/* ---------- Tauri commands ---------- */

/// The longest inactivity lock the owner may set, in minutes (TA-SH-12: 1 to 15, or off).
pub const LOCK_MAX_MINUTES: u32 = 15;

/// The opened project's entry session (A2). `idle` is the inactivity lock (TA-SH-12): the page's timer calls
/// `entry_session_end` and covers the project; Rust also ends the session itself once `idle` has passed since the
/// last activity (`entry_session_touch`, or an entry signed), so a page that misses its timer still cannot sign.
/// Time is measured twice, by the monotonic clock and by the wall clock, and the session ends when either says
/// `idle` has passed or the wall clock went back: the monotonic clock stops while a Mac or Linux computer sleeps.
#[derive(Debug, Clone)]
pub struct EntrySession {
    pub project: String,
    pub idle: Option<Duration>,
    pub last: Instant,
    pub last_wall: SystemTime,
}

/// The two clocks at one moment.
#[derive(Debug, Clone, Copy)]
pub struct Now {
    pub mono: Instant,
    pub wall: SystemTime,
}

impl Now {
    pub fn current() -> Now {
        Now { mono: Instant::now(), wall: SystemTime::now() }
    }
}

/// `lock_minutes`: None or 0 for no lock, 1 to 15 for a lock; anything else is refused.
pub fn lock_of(lock_minutes: Option<u32>) -> Res<Option<u32>> {
    match lock_minutes {
        None | Some(0) => Ok(None),
        Some(m) if m <= LOCK_MAX_MINUTES => Ok(Some(m)),
        Some(_) => Err(err("seal-lock-bad", "The inactivity lock can be set from 1 to 15 minutes, or switched off.")),
    }
}

impl EntrySession {
    pub fn new(project: &str, lock_minutes: Option<u32>, now: Now) -> Res<EntrySession> {
        let project = clean_text(project, MAX_NAME, false, "project")?;
        let idle = lock_of(lock_minutes)?.map(|m| Duration::from_secs(u64::from(m) * 60));
        Ok(EntrySession { project, idle, last: now.mono, last_wall: now.wall })
    }
    pub fn timed_out(&self, now: Now) -> bool {
        let Some(d) = self.idle else { return false };
        let wall = now.wall.duration_since(self.last_wall);
        now.mono.saturating_duration_since(self.last) >= d || !wall.is_ok_and(|w| w < d)
    }
}

/// The project whose session is open at `now`, ending it first if the inactivity lock has passed.
pub fn live_session(slot: &mut Option<EntrySession>, now: Now) -> Option<String> {
    if slot.as_ref().is_some_and(|s| s.timed_out(now)) {
        *slot = None;
    }
    slot.as_ref().map(|s| s.project.clone())
}

/// What Rust remembers of a project opened in this run of Tally, so a page cannot undo the lock by itself: once
/// opened, reopening it needs the presence check (TA-SH-12: the person re-authenticates to continue), and its lock
/// can be shortened or switched on but never lengthened or switched off until Tally restarts.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Opened {
    pub lock: Option<u32>,
}

/// The lock a new start may set, given what was set before in this run: the shorter of the two; off only if it
/// was always off.
pub fn tighter(before: Option<u32>, asked: Option<u32>) -> Option<u32> {
    match (before, asked) {
        (Some(b), Some(a)) => Some(b.min(a)),
        (Some(b), None) => Some(b),
        (None, a) => a,
    }
}

/// One operation at a time, so a rotation and a signature never interleave.
pub struct SealState {
    pub lock: Mutex<()>,
    pub dir: Mutex<Option<PathBuf>>,
    /// This computer's presence check, one for the life of the process (S1).
    pub presence: Box<dyn PresenceCheck>,
    /// Set by `entry_session_start`, cleared by `entry_session_end` (closing the project or the inactivity lock),
    /// by the lock itself, and when the window closes. It lives only in memory, so it ends when Tally closes.
    pub entry_session: Mutex<Option<EntrySession>>,
    /// Projects opened in this run, with their strictest lock (`Opened`).
    pub opened: Mutex<HashMap<String, Opened>>,
}

impl Default for SealState {
    fn default() -> Self {
        SealState::with_presence(presence::native())
    }
}

impl SealState {
    pub fn with_presence(presence: Box<dyn PresenceCheck>) -> SealState {
        SealState { lock: Mutex::new(()), dir: Mutex::new(None), presence, entry_session: Mutex::new(None), opened: Mutex::new(HashMap::new()) }
    }

    /// Opens `project`'s entry session (A2). The first opening in this run needs nothing more than the key store;
    /// any later one, after the lock, closing the project or a reload of the page, needs the presence check first,
    /// unless the same project's session is still open (then only its lock may tighten).
    pub fn start_session(&self, project: &str, lock_minutes: Option<u32>, now: Now) -> Res<()> {
        let asked = lock_of(lock_minutes)?;
        let mut session = EntrySession::new(project, asked, now)?;
        let before = self.opened.lock().unwrap_or_else(|e| e.into_inner()).get(&session.project).copied();
        let still_open = live_session(&mut self.entry_session.lock().unwrap_or_else(|e| e.into_inner()), now).as_deref() == Some(session.project.as_str());
        if before.is_some() && !still_open {
            // One presence check at a time, as for seals (S1); the words are the same.
            let _guard = match self.lock.try_lock() {
                Ok(g) => g,
                Err(std::sync::TryLockError::WouldBlock) => return Err(presence_busy()),
                Err(_) => return Err(err("seal-busy", "Tally's seal keys are busy. Try again.")),
            };
            if let Some(refused) = presence::refusal(self.presence.confirm("Unlock the project to enter data")) {
                return Err(refused);
            }
        }
        let lock = tighter(before.and_then(|o| o.lock), asked);
        session = EntrySession::new(project, lock, now)?;
        self.opened.lock().unwrap_or_else(|e| e.into_inner()).insert(session.project.clone(), Opened { lock });
        *self.entry_session.lock().unwrap_or_else(|e| e.into_inner()) = Some(session);
        Ok(())
    }

    /// The project whose entry session is open now, if any (the inactivity lock applied first).
    pub fn session_project(&self) -> Option<String> {
        live_session(&mut self.entry_session.lock().unwrap_or_else(|e| e.into_inner()), Now::current())
    }
    /// Ends the entry session; never fails, even if a panic poisoned the lock.
    pub fn end_session(&self) {
        *self.entry_session.lock().unwrap_or_else(|e| e.into_inner()) = None;
    }
    /// Counts as activity for the inactivity lock, if `project`'s session is still open.
    pub fn touch(&self, project: &str) {
        let mut slot = self.entry_session.lock().unwrap_or_else(|e| e.into_inner());
        let now = Now::current();
        if live_session(&mut slot, now).as_deref() == Some(project) && let Some(s) = slot.as_mut() {
            s.last = now.mono;
            s.last_wall = now.wall;
        }
    }
    /// The listId of this computer's key list, the name of the person's own trail file (A1: `who.userId`).
    pub fn own_list_id(&self) -> Res<String> {
        let dir = self.dir.lock().ok().and_then(|d| d.clone()).ok_or_else(|| err("seal-no-folder", "Tally has no data folder for its key record."))?;
        let p = read_pointer(&dir)?.ok_or_else(no_key)?;
        p.list.get("listId").and_then(Value::as_str).map(str::to_owned).ok_or_else(mismatch)
    }
}

fn with_keys<T>(st: &SealState, f: impl FnOnce(&SealKeys) -> Res<T>) -> Res<T> {
    let _guard = st.lock.lock().map_err(|_| err("seal-busy", "Tally's seal keys are busy. Try again."))?;
    keys_locked(st, f)
}

/// For an operation that asks the presence check: a second one while the system's dialog is open is refused,
/// never queued (S1).
fn with_presence_keys<T>(st: &SealState, f: impl FnOnce(&SealKeys) -> Res<T>) -> Res<T> {
    let _guard = match st.lock.try_lock() {
        Ok(g) => g,
        Err(std::sync::TryLockError::WouldBlock) => return Err(presence_busy()),
        Err(_) => return Err(err("seal-busy", "Tally's seal keys are busy. Try again.")),
    };
    keys_locked(st, f)
}

fn keys_locked<T>(st: &SealState, f: impl FnOnce(&SealKeys) -> Res<T>) -> Res<T> {
    let dir = st.dir.lock().ok().and_then(|d| d.clone()).ok_or_else(|| err("seal-no-folder", "Tally has no data folder for its key record."))?;
    let store = native_store()?;
    let session = st.session_project();
    f(&SealKeys {
        store: &store,
        dir: &dir,
        today: Day::today(),
        random: &os_random,
        presence: st.presence.as_ref(),
        entry_session: session.as_deref(),
    })
}

fn presence_busy() -> SealError {
    presence::refusal(presence::PresenceOutcome::Busy).expect("Busy is a refusal")
}

#[tauri::command]
pub async fn seal_key_status(st: tauri::State<'_, SealState>) -> Res<Value> {
    // Reads the pointer only; the store handle is made but not used.
    let _guard = st.lock.lock().map_err(|_| err("seal-busy", "Tally's seal keys are busy. Try again."))?;
    let dir = st.dir.lock().ok().and_then(|d| d.clone()).ok_or_else(|| err("seal-no-folder", "Tally has no data folder for its key record."))?;
    struct NoStore;
    impl SecretStore for NoStore {
        fn get(&self, _: &str) -> Res<Option<Zeroizing<Vec<u8>>>> {
            Err(no_store())
        }
        fn set(&self, _: &str, _: &[u8]) -> Res<()> {
            Err(no_store())
        }
        fn delete(&self, _: &str) -> Res<()> {
            Err(no_store())
        }
    }
    SealKeys { store: &NoStore, dir: &dir, today: Day::today(), random: &os_random, presence: st.presence.as_ref(), entry_session: None }
        .status()
}

#[tauri::command]
pub async fn seal_key_create(st: tauri::State<'_, SealState>, name: String, label: String) -> Res<Value> {
    with_presence_keys(&st, |k| k.create(&name, &label))
}

#[tauri::command]
pub async fn seal_join_request(st: tauri::State<'_, SealState>) -> Res<Value> {
    with_presence_keys(&st, |k| k.join_request())
}

#[tauri::command]
pub async fn seal_sign(st: tauri::State<'_, SealState>, kind: String, payload: String) -> Res<String> {
    if needs_presence(&kind) {
        return with_presence_keys(&st, |k| k.sign(&kind, &payload));
    }
    let signed = with_keys(&st, |k| k.sign(&kind, &payload))?;
    // An entry signed is the person at work: it restarts the inactivity lock's count (sign checked the project).
    if kind == "entry" && let Some(project) = st.session_project() {
        st.touch(&project);
    }
    Ok(signed)
}

/// Opens the entry session for one project: kind `entry` then signs for that project only (A2). `lock_minutes` is
/// the project's inactivity lock (TA-SH-12): omitted or 0 for none, else 1 to 15. Reopening a project in the same
/// run asks the presence check first (`SealState::start_session`).
#[tauri::command]
pub async fn entry_session_start(st: tauri::State<'_, SealState>, project: String, lock_minutes: Option<u32>) -> Res<()> {
    st.start_session(&project, lock_minutes, Now::current())
}

/// Ends the entry session (closing the project, the inactivity lock): kind `entry` is refused until it opens again.
#[tauri::command]
pub async fn entry_session_end(st: tauri::State<'_, SealState>) -> Res<()> {
    st.end_session();
    Ok(())
}

/// The person is active in `project` (the page calls this at most about once a minute while they type or click):
/// restarts the inactivity lock's count. Does nothing once the session has ended; it never reopens one.
#[tauri::command]
pub async fn entry_session_touch(st: tauri::State<'_, SealState>, project: String) -> Res<()> {
    st.touch(&project);
    Ok(())
}

#[tauri::command]
pub async fn seal_key_rotate(st: tauri::State<'_, SealState>) -> Res<Value> {
    with_presence_keys(&st, |k| k.rotate())
}

#[tauri::command]
pub async fn seal_key_import_list(st: tauri::State<'_, SealState>, list: String) -> Res<Value> {
    with_presence_keys(&st, |k| k.import_list(&list))
}

#[cfg(test)]
#[path = "seal_key_tests.rs"]
mod tests;
