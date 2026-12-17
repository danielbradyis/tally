//! Strict JSON (tally/docs/jobs/file-formats/SPEC.md 1.5 rules 1, 2 and 8; 1.3 size; the
//! canonical form of 1.6.4, which is the Tally seal's: RFC 8785).

use oscail_format::json::{canonical, parse, parse_object, to_bytes, Json, JsonError, MAX_DEPTH};

const MAX: usize = 8 << 20;

fn nested(open: &str, close: &str, n: usize, inner: &str) -> String {
    format!("{}{inner}{}", open.repeat(n), close.repeat(n))
}

#[test]
fn rule_1_utf8_no_byte_order_mark_one_object() {
    assert!(parse_object(br#"{"a":1}"#, MAX).is_ok());
    assert!(parse_object(b" \n{\"a\":1}\n ", MAX).is_ok(), "white space around the object is JSON");
    assert_eq!(parse_object(b"\xEF\xBB\xBF{}", MAX), Err(JsonError::ByteOrderMark));
    assert_eq!(parse_object(b"{\"a\":\"\xFF\"}", MAX), Err(JsonError::NotUtf8));
    assert_eq!(parse_object(b"\xFF\xFE{\x00}\x00", MAX), Err(JsonError::NotUtf8), "UTF-16");
    assert_eq!(parse_object(b"[1]", MAX), Err(JsonError::NotOneObject));
    assert_eq!(parse_object(b"\"text\"", MAX), Err(JsonError::NotOneObject));
    assert_eq!(parse_object(b"null", MAX), Err(JsonError::NotOneObject));
    assert_eq!(parse_object(b"{} {}", MAX), Err(JsonError::Syntax), "two objects");
    assert_eq!(parse_object(b"{}x", MAX), Err(JsonError::Syntax));
    assert_eq!(parse_object(b"", MAX), Err(JsonError::Syntax));
    for bad in [&b"{a:1}"[..], b"{'a':1}", b"{\"a\":1,}", b"{\"a\":01}", b"{\"a\":NaN}", b"{\"a\":Infinity}", b"{\"a\":1e999}", b"{\"a\"}", b"{\"a\":\"\x01\"}"] {
        assert_eq!(parse_object(bad, MAX), Err(JsonError::Syntax), "{:?}", String::from_utf8_lossy(bad));
    }
}

#[test]
fn rule_1_text_is_kept_as_typed_and_damaged_text_is_refused() {
    // Not normalised: "e" plus a combining accent stays two characters.
    let v = parse_object("{\"a\":\"e\u{301}\"}".as_bytes(), MAX).unwrap();
    assert_eq!(v.get("a").unwrap().as_text().unwrap().chars().count(), 2);
    // A surrogate pair written as escapes is one character; half of one is damage.
    let v = parse_object(br#"{"a":"\ud83d\ude00"}"#, MAX).unwrap();
    assert_eq!(v.get("a").unwrap().as_text(), Some("\u{1F600}"));
    assert_eq!(parse_object(br#"{"a":"\ud83d"}"#, MAX), Err(JsonError::Syntax));
    assert_eq!(parse_object(br#"{"a":"\ude00 x"}"#, MAX), Err(JsonError::Syntax));
}

#[test]
fn rule_2_a_repeated_field_is_refused_at_any_depth() {
    assert_eq!(parse_object(br#"{"a":1,"a":2}"#, MAX), Err(JsonError::RepeatedField));
    assert_eq!(parse_object(br#"{"a":1,"b":[{"c":{"d":1,"e":2,"d":1}}]}"#, MAX), Err(JsonError::RepeatedField));
    // The same name written with an escape is the same name.
    assert_eq!(parse_object(br#"{"a":1,"\u0061":2}"#, MAX), Err(JsonError::RepeatedField));
    // The same name in two different objects is fine.
    assert!(parse_object(br#"{"a":{"a":1},"b":{"a":2}}"#, MAX).is_ok());
}

#[test]
fn rule_8_nesting_is_at_most_64_deep_counted_as_the_seal_counts() {
    // tally/seal record.mjs: the top value is at depth 0; a value deeper than 64 is refused.
    assert_eq!(MAX_DEPTH, 64);
    // 64 lists around a number: the number sits at depth 64.
    assert!(parse(nested("[", "]", 64, "1").as_bytes(), MAX).is_ok());
    assert_eq!(parse(nested("[", "]", 65, "1").as_bytes(), MAX), Err(JsonError::TooDeep));
    // An empty list at depth 64 holds nothing deeper.
    assert!(parse(nested("[", "]", 64, "[]").as_bytes(), MAX).is_ok());
    assert_eq!(parse(nested("[", "]", 64, "[[]]").as_bytes(), MAX), Err(JsonError::TooDeep));
    assert!(parse_object(nested("{\"a\":", "}", 64, "1").as_bytes(), MAX).is_ok());
    assert_eq!(parse_object(nested("{\"a\":", "}", 65, "1").as_bytes(), MAX), Err(JsonError::TooDeep));
    // Far deeper: refused, and no stack is exhausted.
    assert_eq!(parse(nested("[", "]", 200_000, "").as_bytes(), MAX), Err(JsonError::TooDeep));
    assert_eq!(parse("[".repeat(200_000).as_bytes(), MAX), Err(JsonError::TooDeep));
}

#[test]
fn the_size_is_checked_before_anything_is_parsed() {
    assert_eq!(parse_object(b"{}", 1), Err(JsonError::TooLarge));
    // Not even valid JSON: the size is what is reported.
    assert_eq!(parse_object(&[b'['; 100], 99), Err(JsonError::TooLarge));
    let mut big = b"{\"a\":\"".to_vec();
    big.resize(MAX - 2, b'x');
    big.extend_from_slice(b"\"}");
    assert_eq!(big.len(), MAX);
    assert!(parse_object(&big, MAX).is_ok(), "exactly 8 MiB is allowed");
    big.insert(10, b'x');
    assert_eq!(parse_object(&big, MAX), Err(JsonError::TooLarge));
}

#[test]
fn numbers_for_counts() {
    let v = parse_object(br#"{"n":3,"neg":-1,"frac":1.5,"exp":1e2,"big":18446744073709551615}"#, MAX).unwrap();
    assert_eq!(v.get("n").unwrap().as_u64(), Some(3));
    assert_eq!(v.get("neg").unwrap().as_u64(), None);
    assert_eq!(v.get("frac").unwrap().as_u64(), None);
    assert_eq!(v.get("exp").unwrap().as_u64(), None, "a count is written as digits");
    assert_eq!(v.get("big").unwrap().as_u64(), Some(u64::MAX));
}

#[test]
fn canonical_form_is_rfc_8785_for_what_tally_writes() {
    let c = |s: &str| canonical(&parse(s.as_bytes(), MAX).unwrap()).map(|b| String::from_utf8(b).unwrap());
    assert_eq!(c(r#" { "b" : 1 , "a" : [ true , null , "x" ] } "#).unwrap(), r#"{"a":[true,null,"x"],"b":1}"#);
    // Text escaped exactly as JSON.stringify does.
    assert_eq!(c(r#"{"a":"\u0022\\\/\b\f\n\r\t\u0001\u001f\u007f\u00e9\u20ac"}"#).unwrap(), "{\"a\":\"\\\"\\\\/\\b\\f\\n\\r\\t\\u0001\\u001f\u{7f}\u{e9}\u{20ac}\"}");
    // Keys sorted by UTF-16 code unit: U+10000 (a surrogate pair, D800...) before U+FFFF.
    assert_eq!(c("{\"\u{FFFF}\":1,\"\u{10000}\":2,\"a\":3}").unwrap(), "{\"a\":3,\"\u{10000}\":2,\"\u{FFFF}\":1}");
    assert_eq!(c(r#"{"n":9007199254740992,"m":-5,"z":0}"#).unwrap(), r#"{"m":-5,"n":9007199254740992,"z":0}"#);
    // Numbers ECMAScript would write another way are not judged.
    assert_eq!(c(r#"{"n":1.5}"#), None);
    assert_eq!(c(r#"{"n":9007199254740993}"#), None);
    assert_eq!(c(r#"{"n":-0.0}"#), None);
}

#[test]
fn to_bytes_reads_back_the_same() {
    let text = r#"{"a":[1,2.5,-3,"x\ny",null,true,{"k":"\u0000"}],"b":{}}"#;
    let v = parse(text.as_bytes(), MAX).unwrap();
    let again = parse(&to_bytes(&v), MAX).unwrap();
    assert_eq!(v, again);
    assert!(matches!(again, Json::Obj(_)));
}

#[test]
fn a_number_is_kept_as_its_own_text() {
    // Fix round 1, finding 3: a value this library does not know is written back as read.
    let text = r#"{"a":1.10,"b":12345678901234567890123,"c":1E+2,"d":-0,"e":0.0,"f":[1e2,0.1e-7,-12.50],"g":18446744073709551616}"#;
    let v = parse_object(text.as_bytes(), MAX).unwrap();
    assert_eq!(String::from_utf8(to_bytes(&v)).unwrap(), text);
    // Two spellings of one number are two values: nothing is rounded to compare them.
    assert_ne!(parse(b"1.10", MAX).unwrap(), parse(b"1.1", MAX).unwrap());
    assert_eq!(parse(b" 1.10 ", MAX).unwrap(), parse(b"1.10", MAX).unwrap());
    // A count is still read as a count, and nothing else is.
    assert_eq!(v.get("g").unwrap().as_u64(), None, "past the largest count");
    assert_eq!(v.get("d").unwrap().as_u64(), None);
    assert_eq!(v.get("e").unwrap().as_u64(), None);
    assert_eq!(parse(b"7", MAX).unwrap().as_u64(), Some(7));
    // The canonical form judges only whole numbers written plainly.
    for not_judged in ["-0", "1.0", "1e2", "9007199254740993", "-9007199254740993"] {
        assert_eq!(canonical(&parse(not_judged.as_bytes(), MAX).unwrap()), None, "{not_judged}");
    }
    assert_eq!(canonical(&parse(b"-9007199254740992", MAX).unwrap()).unwrap(), b"-9007199254740992");
    // What is not a JSON number is still refused.
    for bad in ["01", "1.", ".5", "+1", "1e", "0x10", "1e999", "-", "--1", "1 2", "NaN"] {
        assert!(parse(bad.as_bytes(), MAX).is_err(), "{bad}");
    }
}
