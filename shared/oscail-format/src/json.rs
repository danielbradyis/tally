//! Strict JSON, for files that must mean one thing to every reader
//! (tally/docs/jobs/file-formats/SPEC.md 1.5, rules 1, 2 and 8).
//!
//! Refused: bytes that are not UTF-8, a byte order mark, anything but one value with nothing
//! after it, a repeated field name in one object, damaged text (an unpaired surrogate) and
//! nesting deeper than 64 (counted as the Tally seal module counts it: the top value is at
//! depth 0 and no value may sit deeper than 64). The size is checked before anything is parsed.
//!
//! Copyright (c) 2026 Daniel Brady. MIT License.

use serde::de::{DeserializeSeed, Deserializer, Error as _, MapAccess, SeqAccess, Visitor};
use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;
use std::collections::BTreeMap;
use std::fmt;

/// The deepest a value may sit (SPEC 1.5 rule 8; tally/seal record.mjs MAX_DEPTH).
pub const MAX_DEPTH: usize = 64;

/// A JSON number, held as the text it was read as and written back as that text, so that a
/// value this library does not know is never rounded or respelt (SPEC 1.5 rule 6: "kept
/// unchanged on save"). Two spellings of one number are two different values.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Num(String);

impl Num {
    /// The number as written.
    pub fn text(&self) -> &str {
        &self.0
    }
    /// A whole number from 0 up, written as plain digits.
    pub fn as_u64(&self) -> Option<u64> {
        if self.0.bytes().all(|b| b.is_ascii_digit()) {
            self.0.parse().ok()
        } else {
            None
        }
    }
    /// A whole number written plainly (digits, with a minus sign only before a number that
    /// is not zero).
    fn as_i64(&self) -> Option<i64> {
        let digits = self.0.strip_prefix('-').unwrap_or(&self.0);
        if digits.bytes().all(|b| b.is_ascii_digit()) && self.0 != "-0" {
            self.0.parse().ok()
        } else {
            None
        }
    }
}

impl From<u64> for Num {
    fn from(n: u64) -> Num {
        Num(n.to_string())
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum Json {
    Null,
    Bool(bool),
    Num(Num),
    Text(String),
    List(Vec<Json>),
    Obj(BTreeMap<String, Json>),
}

impl Json {
    pub fn get(&self, field: &str) -> Option<&Json> {
        match self {
            Json::Obj(m) => m.get(field),
            _ => None,
        }
    }
    pub fn as_obj(&self) -> Option<&BTreeMap<String, Json>> {
        match self {
            Json::Obj(m) => Some(m),
            _ => None,
        }
    }
    pub fn as_list(&self) -> Option<&[Json]> {
        match self {
            Json::List(l) => Some(l),
            _ => None,
        }
    }
    pub fn as_text(&self) -> Option<&str> {
        match self {
            Json::Text(s) => Some(s),
            _ => None,
        }
    }
    pub fn as_bool(&self) -> Option<bool> {
        match self {
            Json::Bool(b) => Some(*b),
            _ => None,
        }
    }
    /// A whole number from 0 up; `None` for a negative number, a fraction or an exponent form.
    pub fn as_u64(&self) -> Option<u64> {
        match self {
            Json::Num(n) => n.as_u64(),
            _ => None,
        }
    }
    pub fn is_null(&self) -> bool {
        matches!(self, Json::Null)
    }
}

/// Why bytes were refused. `code()` is fixed; the page translates by it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum JsonError {
    TooLarge,
    NotUtf8,
    ByteOrderMark,
    RepeatedField,
    TooDeep,
    Syntax,
    NotOneObject,
}

impl JsonError {
    pub const fn code(self) -> &'static str {
        match self {
            JsonError::TooLarge => "too-large",
            JsonError::NotUtf8 => "not-utf8",
            JsonError::ByteOrderMark => "byte-order-mark",
            JsonError::RepeatedField => "repeated-field",
            JsonError::TooDeep => "too-deep",
            JsonError::Syntax => "syntax",
            JsonError::NotOneObject => "not-one-object",
        }
    }
}

const REPEATED: &str = "oscail-json:repeated-field";
const DEEP: &str = "oscail-json:too-deep";

fn error_of(e: serde_json::Error) -> JsonError {
    let msg = e.to_string();
    if msg.starts_with(REPEATED) {
        JsonError::RepeatedField
    } else if msg.starts_with(DEEP) || msg.starts_with("recursion limit exceeded") {
        JsonError::TooDeep
    } else {
        JsonError::Syntax
    }
}

/// True if the text opens more lists and objects inside one another than any allowed value
/// could: one linear pass, made before anything is parsed, so that a deeply nested file
/// costs nothing more. The exact depth rule is applied by `value`.
fn far_too_deep(text: &str) -> bool {
    let (mut depth, mut in_text, mut escaped) = (0usize, false, false);
    for b in text.bytes() {
        if in_text {
            match b {
                _ if escaped => escaped = false,
                b'\\' => escaped = true,
                b'"' => in_text = false,
                _ => {}
            }
        } else {
            match b {
                b'"' => in_text = true,
                b'[' | b'{' => {
                    depth += 1;
                    // The outermost value is at depth 0, so container number 66 would sit at 65.
                    if depth > MAX_DEPTH + 1 {
                        return true;
                    }
                }
                b']' | b'}' => depth = depth.saturating_sub(1),
                _ => {}
            }
        }
    }
    false
}

/// Parses one JSON value from `bytes`, which may be at most `max_bytes` long.
///
/// The syntax is serde_json's throughout. Each value is first taken as its own text and
/// then read by its first character, which is how a number keeps the text it was written as.
pub fn parse(bytes: &[u8], max_bytes: usize) -> Result<Json, JsonError> {
    if bytes.len() > max_bytes {
        return Err(JsonError::TooLarge);
    }
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return Err(JsonError::ByteOrderMark);
    }
    let text = std::str::from_utf8(bytes).map_err(|_| JsonError::NotUtf8)?;
    if far_too_deep(text) {
        return Err(JsonError::TooDeep);
    }
    // One value, with nothing but white space after it.
    let raw: &RawValue = serde_json::from_str(text).map_err(error_of)?;
    value(raw.get(), 0).map_err(error_of)
}

/// `parse`, and the value must be an object (SPEC 1.5 rule 1).
pub fn parse_object(bytes: &[u8], max_bytes: usize) -> Result<Json, JsonError> {
    match parse(bytes, max_bytes)? {
        v @ Json::Obj(_) => Ok(v),
        _ => Err(JsonError::NotOneObject),
    }
}

/// Reads the text of one value (no white space around it), which sits at `depth`.
fn value(raw: &str, depth: usize) -> Result<Json, serde_json::Error> {
    if depth > MAX_DEPTH {
        return Err(serde_json::Error::custom(DEEP));
    }
    match raw.as_bytes().first() {
        Some(b'{') | Some(b'[') => Inside(depth).deserialize(&mut serde_json::Deserializer::from_str(raw)),
        Some(b'"') => serde_json::from_str::<String>(raw).map(Json::Text),
        Some(b't') | Some(b'f') => serde_json::from_str::<bool>(raw).map(Json::Bool),
        Some(b'n') => serde_json::from_str::<()>(raw).map(|()| Json::Null),
        // Checked as a number (its form, and that it is finite), kept as written.
        _ => serde_json::from_str::<serde_json::Number>(raw).map(|_| Json::Num(Num(raw.to_string()))),
    }
}

/// A list or an object at the depth given; what it holds sits one deeper.
struct Inside(usize);

impl<'de> DeserializeSeed<'de> for Inside {
    type Value = Json;
    fn deserialize<D: Deserializer<'de>>(self, d: D) -> Result<Json, D::Error> {
        d.deserialize_any(self)
    }
}

impl<'de> Visitor<'de> for Inside {
    type Value = Json;
    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("a JSON list or object")
    }
    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Json, A::Error> {
        let mut list = Vec::new();
        while let Some(raw) = seq.next_element::<&RawValue>()? {
            list.push(value(raw.get(), self.0 + 1).map_err(A::Error::custom)?);
        }
        Ok(Json::List(list))
    }
    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Json, A::Error> {
        let mut obj = BTreeMap::new();
        while let Some(key) = map.next_key::<String>()? {
            let raw = map.next_value::<&RawValue>()?;
            let v = value(raw.get(), self.0 + 1).map_err(A::Error::custom)?;
            if obj.insert(key, v).is_some() {
                return Err(A::Error::custom(REPEATED));
            }
        }
        Ok(Json::Obj(obj))
    }
}

/// One JSON value held as the text it was read as: a field this version does not name
/// (SPEC 1.2, C3; 1.5 rule 6). It is written back as that same text, so no number is
/// rounded, no text respelt and no key reordered. Equal means the same text.
#[derive(Clone, PartialEq, Eq)]
pub struct Raw(String);

impl Raw {
    /// `None` if the text is not one JSON value.
    pub fn new(text: &str) -> Option<Raw> {
        serde_json::from_str::<&RawValue>(text).ok().map(|r| Raw(r.get().to_string()))
    }
    /// The value as written.
    pub fn text(&self) -> &str {
        &self.0
    }
    /// The value as serde_json reads it (numbers as machine numbers), for comparing.
    pub fn to_value(&self) -> Option<serde_json::Value> {
        serde_json::from_str(&self.0).ok()
    }
}

impl fmt::Debug for Raw {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(&self.0)
    }
}

impl Serialize for Raw {
    fn serialize<S: serde::Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let raw: &RawValue = serde_json::from_str(&self.0).map_err(serde::ser::Error::custom)?;
        raw.serialize(s)
    }
}

impl<'de> Deserialize<'de> for Raw {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Raw, D::Error> {
        Box::<RawValue>::deserialize(d).map(|r| Raw(r.get().to_string()))
    }
}

impl PartialEq<serde_json::Value> for Raw {
    fn eq(&self, other: &serde_json::Value) -> bool {
        self.to_value().as_ref() == Some(other)
    }
}
impl PartialEq<&str> for Raw {
    fn eq(&self, other: &&str) -> bool {
        self.to_value().is_some_and(|v| v == *other)
    }
}
impl PartialEq<i32> for Raw {
    fn eq(&self, other: &i32) -> bool {
        self.to_value().is_some_and(|v| v == *other)
    }
}

/// The fields of one JSON object, each as its own text; a name given twice is refused.
/// For a record whose unknown fields must be kept (the manifest).
pub(crate) struct Fields(pub BTreeMap<String, Raw>);

impl<'de> Deserialize<'de> for Fields {
    fn deserialize<D: Deserializer<'de>>(d: D) -> Result<Fields, D::Error> {
        struct V;
        impl<'de> Visitor<'de> for V {
            type Value = Fields;
            fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
                f.write_str("a JSON object")
            }
            fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Fields, A::Error> {
                let mut fields = BTreeMap::new();
                while let Some(key) = map.next_key::<String>()? {
                    let v = map.next_value::<Raw>()?;
                    if fields.contains_key(&key) {
                        return Err(A::Error::custom(format!("duplicate field `{key}`")));
                    }
                    fields.insert(key, v);
                }
                Ok(Fields(fields))
            }
        }
        d.deserialize_map(V)
    }
}

impl Fields {
    /// Takes a field this version names and reads it as `T`.
    pub(crate) fn take<T: serde::de::DeserializeOwned, E: serde::de::Error>(&mut self, name: &'static str) -> Result<T, E> {
        match self.0.remove(name) {
            Some(raw) => serde_json::from_str(raw.text()).map_err(|e| E::custom(format!("{name}: {e}"))),
            None => Err(E::missing_field(name)),
        }
    }
    /// The same, with the type's default where the field is absent.
    pub(crate) fn take_or_default<T: serde::de::DeserializeOwned + Default, E: serde::de::Error>(&mut self, name: &'static str) -> Result<T, E> {
        if self.0.contains_key(name) {
            self.take(name)
        } else {
            Ok(T::default())
        }
    }
}

/// Writes text as `JSON.stringify` does (RFC 8785, as the Tally seal's canonical form).
fn write_text(s: &str, out: &mut Vec<u8>) {
    out.push(b'"');
    for c in s.chars() {
        match c {
            '"' => out.extend_from_slice(b"\\\""),
            '\\' => out.extend_from_slice(b"\\\\"),
            '\u{8}' => out.extend_from_slice(b"\\b"),
            '\u{c}' => out.extend_from_slice(b"\\f"),
            '\n' => out.extend_from_slice(b"\\n"),
            '\r' => out.extend_from_slice(b"\\r"),
            '\t' => out.extend_from_slice(b"\\t"),
            c if (c as u32) < 0x20 => out.extend_from_slice(format!("\\u{:04x}", c as u32).as_bytes()),
            c => out.extend_from_slice(c.encode_utf8(&mut [0; 4]).as_bytes()),
        }
    }
    out.push(b'"');
}

/// The canonical bytes of a value (RFC 8785: no white space, keys sorted by UTF-16 code
/// unit, text escaped as `JSON.stringify` does), or `None` if it holds a number that is not
/// a whole number of at most 2^53 in size: how ECMAScript writes other numbers is not
/// implemented here, so such a value is not judged.
pub fn canonical(v: &Json) -> Option<Vec<u8>> {
    let mut out = Vec::new();
    write(v, &mut out, true)?;
    Some(out)
}

/// Compact JSON with keys in sorted order, numbers as they were read. For files this
/// library writes itself (`checks.json`).
pub fn to_bytes(v: &Json) -> Vec<u8> {
    let mut out = Vec::new();
    write(v, &mut out, false).expect("only the canonical form refuses a number");
    out
}

fn write(v: &Json, out: &mut Vec<u8>, canonical: bool) -> Option<()> {
    match v {
        Json::Null => out.extend_from_slice(b"null"),
        Json::Bool(b) => out.extend_from_slice(if *b { b"true" } else { b"false" }),
        Json::Num(n) => {
            if canonical {
                const SAFE: u64 = 1 << 53;
                if !n.as_i64().is_some_and(|i| i.unsigned_abs() <= SAFE) {
                    return None;
                }
            }
            out.extend_from_slice(n.text().as_bytes());
        }
        Json::Text(s) => write_text(s, out),
        Json::List(l) => {
            out.push(b'[');
            for (i, x) in l.iter().enumerate() {
                if i > 0 {
                    out.push(b',');
                }
                write(x, out, canonical)?;
            }
            out.push(b']');
        }
        Json::Obj(m) => {
            let mut keys: Vec<&String> = m.keys().collect();
            if canonical {
                keys.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
            }
            out.push(b'{');
            for (i, k) in keys.into_iter().enumerate() {
                if i > 0 {
                    out.push(b',');
                }
                write_text(k, out);
                out.push(b':');
                write(&m[k], out, canonical)?;
            }
            out.push(b'}');
        }
    }
    Some(())
}
