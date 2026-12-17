//! Tests for seal_net.rs. Every test talks to a local server on 127.0.0.1 (plain or TLS with a certificate made
//! here); none reaches the real network except `live_sectigo`, which is ignored unless asked for:
//!   TALLY_LIVE_NET=1 cargo test seal_net -- --ignored

use super::*;
use crate::net_consent::{Answer, Script};
use std::io::Write;
use std::net::TcpListener;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::thread;

const FIXTURE_TSQ: &[u8] = include_bytes!("../../seal/test/fixtures/sectigo.tsq");
const FIXTURE_TSR: &[u8] = include_bytes!("../../seal/test/fixtures/sectigo.tsr");

/// What the local server does with a request (given the request head and body).
type Handler = Arc<dyn Fn(&str, &[u8]) -> Reply + Send + Sync>;
enum Reply {
    Bytes(Vec<u8>),
    /// Hold the connection open without answering.
    Hang(Duration),
}

fn response(status: &str, headers: &[(&str, String)], body: &[u8]) -> Vec<u8> {
    let mut out = format!("HTTP/1.1 {status}\r\nConnection: close\r\n");
    for (k, v) in headers {
        out.push_str(&format!("{k}: {v}\r\n"));
    }
    out.push_str("\r\n");
    let mut out = out.into_bytes();
    out.extend_from_slice(body);
    out
}
fn ok(body: &[u8], ctype: &str) -> Reply {
    Reply::Bytes(response("200 OK", &[("Content-Type", ctype.into()), ("Content-Length", body.len().to_string())], body))
}

fn read_request<S: Read>(s: &mut S) -> Option<(String, Vec<u8>)> {
    let mut buf = Vec::new();
    let mut one = [0u8; 1];
    while !buf.ends_with(b"\r\n\r\n") {
        if s.read(&mut one).ok()? == 0 || buf.len() > 64 * 1024 {
            return None;
        }
        buf.push(one[0]);
    }
    let head = String::from_utf8_lossy(&buf).to_string();
    let len = head
        .lines()
        .find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse::<usize>().unwrap_or(0)))
        .unwrap_or(0);
    let mut body = vec![0u8; len];
    s.read_exact(&mut body).ok()?;
    Some((head, body))
}

fn serve_one<S: Read + Write>(mut s: S, h: &Handler) {
    if let Some((head, body)) = read_request(&mut s) {
        match h(&head, &body) {
            Reply::Bytes(b) => {
                let _ = s.write_all(&b);
                let _ = s.flush();
            }
            Reply::Hang(d) => thread::sleep(d),
        }
    }
}

struct Server {
    port: u16,
    hits: Arc<AtomicUsize>,
}

fn plain(h: Handler) -> Server {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = l.local_addr().unwrap().port();
    let hits = Arc::new(AtomicUsize::new(0));
    let c = hits.clone();
    thread::spawn(move || {
        for s in l.incoming().flatten() {
            c.fetch_add(1, Ordering::SeqCst);
            let h = h.clone();
            thread::spawn(move || serve_one(s, &h));
        }
    });
    Server { port, hits }
}

/// A self-signed certificate for 127.0.0.1: (certificate DER, PKCS#8 key DER).
fn cert() -> (Vec<u8>, Vec<u8>) {
    let ck = rcgen::generate_simple_self_signed(vec!["127.0.0.1".to_string()]).unwrap();
    (ck.cert.der().to_vec(), ck.signing_key.serialize_der())
}

fn tls(h: Handler, cert_der: Vec<u8>, key_der: Vec<u8>) -> Server {
    use rustls::pki_types::{CertificateDer, PrivateKeyDer, PrivatePkcs8KeyDer};
    let cfg = rustls::ServerConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
        .with_safe_default_protocol_versions()
        .unwrap()
        .with_no_client_auth()
        .with_single_cert(vec![CertificateDer::from(cert_der)], PrivateKeyDer::Pkcs8(PrivatePkcs8KeyDer::from(key_der)))
        .unwrap();
    let cfg = Arc::new(cfg);
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = l.local_addr().unwrap().port();
    let hits = Arc::new(AtomicUsize::new(0));
    let c = hits.clone();
    thread::spawn(move || {
        for s in l.incoming().flatten() {
            c.fetch_add(1, Ordering::SeqCst);
            let (h, cfg) = (h.clone(), cfg.clone());
            thread::spawn(move || {
                let conn = rustls::ServerConnection::new(cfg).unwrap();
                serve_one(rustls::StreamOwned::new(conn, s), &h);
            });
        }
    });
    Server { port, hits }
}

/// A policy that allows only the given local addresses, trusts only `roots`, and ignores the environment's proxy.
fn policy(tsa: Vec<String>, lotl: String, roots: Vec<Vec<u8>>) -> Policy {
    Policy {
        roots: Roots::Only(roots),
        env_proxy: false,
        connect: Duration::from_secs(2),
        tsa_total: Duration::from_secs(5),
        list_total: Duration::from_secs(5),
        tsa_cap: MAX_TSA_REPLY,
        list_cap: MAX_LIST,
        tsa,
        lotl,
        pivot_prefix: "https://127.0.0.1:1/eu-lotl-pivot-".into(),
        national: vec![],
        max_in_flight: MAX_IN_FLIGHT,
        slots: Arc::new(AtomicUsize::new(0)),
        consent: Arc::new(NetConsent::new(Box::new(Script::allow()), Duration::ZERO)),
    }
}

fn tsr_handler() -> Handler {
    Arc::new(|head: &str, body: &[u8]| {
        let lower = head.to_ascii_lowercase();
        if !head.starts_with("POST /tsa ") || !lower.contains("content-type: application/timestamp-query") || body != FIXTURE_TSQ {
            return Reply::Bytes(response("400 Bad Request", &[("Content-Length", "0".into())], b""));
        }
        ok(FIXTURE_TSR, "application/timestamp-reply")
    })
}

fn b64(b: &[u8]) -> String {
    B64.encode(b)
}

// ---- the fixed policy ----

#[test]
fn fixed_allow_list() {
    let p = Policy::fixed();
    // Exactly the three services of version 1, in order (Daniel, 28 November 2026: "the stamp must ship"). Before
    // that date this list held Sectigo alone and every address was https.
    assert_eq!(p.tsa, vec!["https://timestamp.sectigo.com/qualified", "http://timestamp.digicert.com", "https://freetsa.org/tsr"]);
    // https everywhere but DigiCert, whose public service has no https address.
    let clear: Vec<&String> = p.tsa.iter().filter(|u| !u.starts_with("https://")).collect();
    assert_eq!(clear, vec!["http://timestamp.digicert.com"]);
    assert_eq!(p.list_url("eu").unwrap(), "https://ec.europa.eu/tools/lotl/eu-lotl.xml");
    assert_eq!(p.list_url("eu-pivot-341").unwrap(), "https://ec.europa.eu/tools/lotl/eu-lotl-pivot-341.xml");
    assert_eq!(p.list_url("ES").unwrap(), "https://tsl.digital.gob.es/TSL.xml");
    for bad in ["", "EU", "es", "XX", "eu-pivot-", "eu-pivot-1234567", "eu-pivot-1/../x", "eu-pivot-12a", "https://evil.example/x.xml"] {
        assert!(p.list_url(bad).is_none(), "{bad}");
    }
    assert!(p.env_proxy && matches!(p.roots, Roots::System));
    assert_eq!((p.tsa_cap, p.list_cap), (1024 * 1024, 16 * 1024 * 1024));
    for (_, u) in &p.national {
        assert!(u.starts_with("https://"));
    }
}

#[test]
fn request_shape() {
    assert!(check_tsq(FIXTURE_TSQ).is_ok());
    assert!(check_tsq(b"").is_err());
    assert!(check_tsq(&[0x30, 0x00, 0x00]).is_err()); // trailing byte
    assert!(check_tsq(&[0x31, 0x00]).is_err()); // not a SEQUENCE
    assert!(check_tsq(&[0x30, 0x81, 0x05, 1, 2, 3, 4, 5]).is_err()); // long form for a short length
    assert!(check_tsq(&[0x30, 0x03, 0x02, 0x01, 0x01]).is_err()); // no imprint
    assert!(check_tsq(&FIXTURE_TSQ[..FIXTURE_TSQ.len() - 1]).is_err());
    let big = vec![0u8; MAX_REQUEST + 1];
    assert!(check_tsq(&big).is_err());
    // what buildRequest makes: SHA-256/384/512, with or without nonce and certReq
    let req = |oid_last: u8, hash_len: usize, tail: &[u8]| {
        let mut alg = vec![0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, oid_last, 0x05, 0x00];
        let mut mi = alg.clone();
        mi.extend([0x04, hash_len as u8]);
        mi.extend(vec![0xab; hash_len]);
        alg = vec![0x30, mi.len() as u8];
        alg.extend(mi);
        let mut body = vec![0x02, 0x01, 0x01];
        body.extend(alg);
        body.extend(tail);
        let mut out = vec![0x30];
        if body.len() >= 0x80 { out.push(0x81); }
        out.push(body.len() as u8);
        out.extend(body);
        out
    };
    let nonce = [0x02, 0x08, 0x61, 0x9e, 0x4f, 0x24, 0xe9, 0x55, 0x9e, 0x53];
    let cert = [0x01, 0x01, 0xff];
    for (o, n) in [(1, 32), (2, 48), (3, 64)] {
        assert!(check_tsq(&req(o, n, &[])).is_ok());
        assert!(check_tsq(&req(o, n, &[&nonce[..], &cert[..]].concat())).is_ok());
        assert!(check_tsq(&req(o, n - 1, &[])).is_err()); // hash of the wrong length
    }
    assert!(check_tsq(&req(4, 28, &[])).is_err()); // SHA-224: not offered
    assert!(check_tsq(&req(1, 32, &[0x04, 0x05, 1, 2, 3, 4, 5])).is_err()); // smuggled data after the imprint
    assert!(check_tsq(&req(1, 32, &[0x06, 0x03, 0x2a, 0x03, 0x04])).is_err()); // a policy
    assert!(check_tsq(&req(1, 32, &[0x01, 0x01, 0x00])).is_err()); // certReq FALSE written out
    assert!(check_tsq(&req(1, 32, &[0x02, 0x01, 0x80])).is_err()); // negative nonce
    assert!(check_tsq(&req(1, 32, &[0x02, 0x21, 0x01].iter().copied().chain([0u8; 32]).collect::<Vec<_>>())).is_err()); // 33-byte nonce
    assert!(check_tsq(&req(1, 32, &[&cert[..], &nonce[..]].concat())).is_err()); // wrong order
    // fuzz review 29 Nov 2026, F2: a nonce with its top bit set is written with a leading 0x00 and is valid; zero is not
    assert!(check_tsq(&req(1, 32, &[0x02, 0x02, 0x00, 0x80])).is_ok());
    assert!(check_tsq(&req(1, 32, &[0x02, 0x02, 0x00, 0xff])).is_ok());
    let mut full = vec![0x02, 0x21, 0x00, 0x80];
    full.extend([0x11u8; 31]);
    assert!(check_tsq(&req(1, 32, &full)).is_ok()); // 32 value bytes, top bit set
    assert!(check_tsq(&req(1, 32, &[0x02, 0x01, 0x00])).is_err()); // zero
    assert!(check_tsq(&req(1, 32, &[0x02, 0x02, 0x00, 0x7f])).is_err()); // padding not needed
    assert!(check_tsq(&req(1, 32, &[0x02, 0x02, 0x00, 0x00])).is_err());
    assert!(check_tsq(&req(1, 32, &[0x02, 0x02, 0x80, 0x01])).is_err()); // negative
    assert!(check_tsq(&req(1, 32, &[0x02, 0x00])).is_err()); // empty
}

// ---- consent and allow-list: refused before any connection ----

#[test]
fn no_consent_no_call() {
    let s = plain(tsr_handler());
    let url = format!("http://127.0.0.1:{}/tsa", s.port);
    let p = policy(vec![url.clone()], format!("https://127.0.0.1:{}/l.xml", s.port), vec![]);
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), false).unwrap_err(), "seal-net-no-consent");
    assert_eq!(list_with(&p, "eu", false).unwrap_err(), "seal-net-no-consent");
    assert_eq!(s.hits.load(Ordering::SeqCst), 0);
}

/// A policy whose dialog gives these answers, and the dialogs it showed.
fn asking(mut p: Policy, answers: Vec<Answer>) -> (Policy, Arc<std::sync::Mutex<Vec<net_consent::Prompt>>>) {
    let s = Script::new(answers);
    let asked = s.asked.clone();
    p.consent = Arc::new(NetConsent::new(Box::new(s), Duration::ZERO));
    (p, asked)
}

#[test]
fn page_consent_alone_is_not_enough() {
    let s = plain(tsr_handler());
    let url = format!("http://127.0.0.1:{}/tsa", s.port);
    // the fixed policy's consent has no dialog: refused even with consent=true from the page
    let p = Policy { tsa: vec![url.clone()], ..Policy::fixed() };
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-consent-unavailable");
    // the person declines: refused, and not asked again
    let (p, asked) = asking(policy(vec![url.clone()], String::new(), vec![]), vec![Answer::Declined]);
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-declined");
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-declined");
    assert_eq!(asked.lock().unwrap().len(), 1);
    assert_eq!(s.hits.load(Ordering::SeqCst), 0);
}

#[test]
fn rust_consent_then_call() {
    let s = plain(tsr_handler());
    let url = format!("http://127.0.0.1:{}/tsa", s.port);
    let (p, asked) = asking(policy(vec![url.clone()], String::new(), vec![]), vec![Answer::Allowed]);
    // the page's false still refuses before any dialog
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), false).unwrap_err(), "seal-net-no-consent");
    assert_eq!(asked.lock().unwrap().len(), 0);
    // a bad request or an address off the list never shows a dialog
    assert_eq!(tsa_with(&p, &url, "not base64!", true).unwrap_err(), "seal-net-bad-request");
    assert_eq!(tsa_with(&p, "http://127.0.0.1:1/tsa", &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-not-allowed");
    assert_eq!(asked.lock().unwrap().len(), 0);
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap().status, 200);
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap().status, 200);
    assert_eq!(asked.lock().unwrap().len(), 1);
    assert_eq!(s.hits.load(Ordering::SeqCst), 2);
    assert!(asked.lock().unwrap()[0].message.contains(&format!("127.0.0.1:{}", s.port)));
}

#[test]
fn list_declined_no_call() {
    let s = plain(Arc::new(|_: &str, _: &[u8]| ok(b"<?xml?>", "text/xml")));
    let (p, _) = asking(policy(vec![], format!("https://127.0.0.1:{}/l.xml", s.port), vec![]), vec![Answer::Declined]);
    assert_eq!(list_with(&p, "eu", true).unwrap_err(), "seal-net-declined");
    assert_eq!(s.hits.load(Ordering::SeqCst), 0);
}

#[test]
fn host_not_on_allow_list_refused() {
    let s = plain(tsr_handler());
    let url = format!("http://127.0.0.1:{}/tsa", s.port);
    let p = policy(vec!["http://127.0.0.1:1/tsa".into()], "https://127.0.0.1:1/l.xml".into(), vec![]);
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-not-allowed");
    // a lookalike of an allowed address is refused too (exact match only)
    let fixed = Policy::fixed();
    for u in [
        "https://timestamp.sectigo.com/qualified/",
        "https://timestamp.sectigo.com.evil.example/qualified",
        "HTTPS://timestamp.sectigo.com/qualified",
        "http://timestamp.sectigo.com/qualified",
        "https://timestamp.digicert.com",
        "http://timestamp.digicert.com/",
        "http://timestamp.digicert.com.evil.example",
        "http://freetsa.org/tsr",
        "https://freetsa.org/tsr/",
        "https://freetsa.org/",
        "https://tsa.belgium.be/connect",
    ] {
        assert_eq!(tsa_with(&fixed, u, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-not-allowed");
    }
    assert_eq!(list_with(&fixed, "FR", true).unwrap_err(), "seal-net-not-allowed");
    assert_eq!(s.hits.load(Ordering::SeqCst), 0);
}

#[test]
fn bad_request_refused_before_sending() {
    let s = plain(tsr_handler());
    let url = format!("http://127.0.0.1:{}/tsa", s.port);
    let p = policy(vec![url.clone()], String::new(), vec![]);
    assert_eq!(tsa_with(&p, &url, "not base64!", true).unwrap_err(), "seal-net-bad-request");
    assert_eq!(tsa_with(&p, &url, &b64(b"<html>"), true).unwrap_err(), "seal-net-bad-request");
    assert_eq!(s.hits.load(Ordering::SeqCst), 0);
}

// ---- a good call: the reply comes back byte for byte, with what the screen shows ----

#[test]
fn tsa_reply_passed_back_untouched() {
    let s = plain(tsr_handler());
    let url = format!("http://127.0.0.1:{}/tsa", s.port);
    let p = policy(vec![url.clone()], String::new(), vec![]);
    let r = tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap();
    assert_eq!(B64.decode(&r.body).unwrap(), FIXTURE_TSR);
    assert_eq!((r.url.as_str(), r.final_url.as_str(), r.status, r.size), (url.as_str(), url.as_str(), 200, FIXTURE_TSR.len() as u64));
    assert!(r.started > 1_700_000_000_000 && r.ms < 5000);
}

#[test]
fn tsa_over_tls_with_trusted_root() {
    let (c, k) = cert();
    let s = tls(tsr_handler(), c.clone(), k);
    let url = format!("https://127.0.0.1:{}/tsa", s.port);
    let p = policy(vec![url.clone()], String::new(), vec![c]);
    let r = tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap();
    assert_eq!(B64.decode(&r.body).unwrap(), FIXTURE_TSR);
}

#[test]
fn trust_list_over_tls() {
    let (c, k) = cert();
    let xml = b"<?xml version=\"1.0\"?><TrustServiceStatusList/>".to_vec();
    let x2 = xml.clone();
    let s = tls(Arc::new(move |h: &str, _: &[u8]| if h.starts_with("GET /eu-lotl.xml ") { ok(&x2, "application/xml") } else { Reply::Bytes(response("404 Not Found", &[("Content-Length", "0".into())], b"")) }), c.clone(), k);
    let p = policy(vec![], format!("https://127.0.0.1:{}/eu-lotl.xml", s.port), vec![c]);
    let r = list_with(&p, "eu", true).unwrap();
    assert_eq!(B64.decode(&r.body).unwrap(), xml);
}

// ---- refusals ----

#[test]
fn tls_failure_refused() {
    let (c, k) = cert();
    let (other, _) = cert();
    let s = tls(tsr_handler(), c, k);
    let url = format!("https://127.0.0.1:{}/tsa", s.port);
    // an untrusted certificate: refused with the test's own roots and with the system's roots
    let p = policy(vec![url.clone()], format!("https://127.0.0.1:{}/l.xml", s.port), vec![other]);
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-tls");
    assert_eq!(list_with(&p, "eu", true).unwrap_err(), "seal-net-tls");
    let mut sys = p.clone();
    sys.roots = Roots::System;
    let e = tsa_with(&sys, &url, &b64(FIXTURE_TSQ), true).unwrap_err();
    assert!(e == "seal-net-tls" || e == "seal-net-no-roots", "{e}"); // no-roots only on a machine with an empty store
}

#[test]
fn tls_wrong_name_refused() {
    // trusted certificate, but for another name than the address
    let ck = rcgen::generate_simple_self_signed(vec!["example.org".to_string()]).unwrap();
    let c = ck.cert.der().to_vec();
    let s = tls(tsr_handler(), c.clone(), ck.signing_key.serialize_der());
    let url = format!("https://127.0.0.1:{}/tsa", s.port);
    let p = policy(vec![url.clone()], String::new(), vec![c]);
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-tls");
}

#[test]
fn trust_list_https_only() {
    let s = plain(Arc::new(|_: &str, _: &[u8]| ok(b"<x/>", "application/xml")));
    let p = policy(vec![], format!("http://127.0.0.1:{}/eu-lotl.xml", s.port), vec![]);
    assert_eq!(list_with(&p, "eu", true).unwrap_err(), "seal-net-https-only");
    assert_eq!(s.hits.load(Ordering::SeqCst), 0);
}

#[test]
fn reply_over_cap_refused() {
    // declared too large
    let big = vec![0x30u8; (MAX_TSA_REPLY + 1) as usize];
    let b1 = big.clone();
    let s = plain(Arc::new(move |_: &str, _: &[u8]| ok(&b1, "application/timestamp-reply")));
    let url = format!("http://127.0.0.1:{}/tsa", s.port);
    let p = policy(vec![url.clone()], String::new(), vec![]);
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-too-large");
    // no length given, body runs past the cap until the server closes
    let b2 = big.clone();
    let s2 = plain(Arc::new(move |_: &str, _: &[u8]| Reply::Bytes(response("200 OK", &[], &b2))));
    let url2 = format!("http://127.0.0.1:{}/tsa", s2.port);
    let p2 = policy(vec![url2.clone()], String::new(), vec![]);
    assert_eq!(tsa_with(&p2, &url2, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-too-large");
    // a length that understates the body: only the declared bytes are read, never more than the cap
    let b3 = big.clone();
    let s3 = plain(Arc::new(move |_: &str, _: &[u8]| Reply::Bytes(response("200 OK", &[("Content-Length", "10".into())], &b3))));
    let url3 = format!("http://127.0.0.1:{}/tsa", s3.port);
    let p3 = policy(vec![url3.clone()], String::new(), vec![]);
    assert_eq!(tsa_with(&p3, &url3, &b64(FIXTURE_TSQ), true).unwrap().size, 10);
}

#[test]
fn list_over_cap_refused() {
    let (c, k) = cert();
    let s = tls(Arc::new(|_: &str, _: &[u8]| ok(&vec![b' '; 4096], "application/xml")), c.clone(), k);
    let mut p = policy(vec![], format!("https://127.0.0.1:{}/l.xml", s.port), vec![c]);
    p.list_cap = 4095;
    assert_eq!(list_with(&p, "eu", true).unwrap_err(), "seal-net-too-large");
    p.list_cap = 4096;
    assert_eq!(list_with(&p, "eu", true).unwrap().size, 4096);
}

#[test]
fn timeout() {
    let s = plain(Arc::new(|_: &str, _: &[u8]| Reply::Hang(Duration::from_secs(5))));
    let url = format!("http://127.0.0.1:{}/tsa", s.port);
    let mut p = policy(vec![url.clone()], String::new(), vec![]);
    p.tsa_total = Duration::from_millis(500);
    let t = Instant::now();
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-timeout");
    assert!(t.elapsed() < Duration::from_secs(3));
}

#[test]
fn timeout_on_slow_body() {
    // headers at once, then the body trickles slower than the whole-call limit allows
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = l.local_addr().unwrap().port();
    thread::spawn(move || {
        for mut s in l.incoming().flatten() {
            thread::spawn(move || {
                let _ = read_request(&mut s);
                let _ = s.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 1000\r\n\r\n");
                for _ in 0..1000 {
                    if s.write_all(b"0").is_err() {
                        return;
                    }
                    thread::sleep(Duration::from_millis(20));
                }
            });
        }
    });
    let url = format!("http://127.0.0.1:{port}/tsa");
    let mut p = policy(vec![url.clone()], String::new(), vec![]);
    p.tsa_total = Duration::from_millis(500);
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-timeout");
}

#[test]
fn status_other_than_200_refused() {
    let s = plain(Arc::new(|_: &str, _: &[u8]| Reply::Bytes(response("500 Internal Server Error", &[("Content-Length", "2".into())], b"no"))));
    let url = format!("http://127.0.0.1:{}/tsa", s.port);
    let p = policy(vec![url.clone()], String::new(), vec![]);
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-status-500");
}

#[test]
fn redirect_to_other_host_refused() {
    let other = plain(tsr_handler());
    let to = format!("http://127.0.0.2:{}/tsa", other.port);
    let s = plain(Arc::new(move |_: &str, _: &[u8]| Reply::Bytes(response("302 Found", &[("Location", to.clone()), ("Content-Length", "0".into())], b""))));
    let url = format!("http://127.0.0.1:{}/tsa", s.port);
    let p = policy(vec![url.clone()], String::new(), vec![]);
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-redirect-other-host");
    assert_eq!(other.hits.load(Ordering::SeqCst), 0);
    // a protocol-relative address to another host, and another port on the same host
    for loc in [format!("//127.0.0.2:{}/tsa", other.port), format!("http://127.0.0.1:{}/tsa", other.port)] {
        let s = plain(Arc::new(move |_: &str, _: &[u8]| Reply::Bytes(response("301 Moved", &[("Location", loc.clone()), ("Content-Length", "0".into())], b""))));
        let url = format!("http://127.0.0.1:{}/tsa", s.port);
        let p = policy(vec![url.clone()], String::new(), vec![]);
        assert!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err().starts_with("seal-net-redirect"));
    }
    assert_eq!(other.hits.load(Ordering::SeqCst), 0);
}

#[test]
fn redirect_same_host_followed_downgrade_refused() {
    // same host, new path: followed, and the screen sees where the answer came from
    let s = plain(Arc::new(|h: &str, b: &[u8]| {
        if h.starts_with("POST /old ") {
            Reply::Bytes(response("307 Temporary Redirect", &[("Location", "/tsa".into()), ("Content-Length", "0".into())], b""))
        } else {
            (tsr_handler())(h, b)
        }
    }));
    let url = format!("http://127.0.0.1:{}/old", s.port);
    let p = policy(vec![url.clone()], String::new(), vec![]);
    let r = tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap();
    assert_eq!(r.final_url, format!("http://127.0.0.1:{}/tsa", s.port));
    assert_eq!(B64.decode(&r.body).unwrap(), FIXTURE_TSR);
    // https to http on the same host: refused
    let (c, k) = cert();
    let t = tls(Arc::new(|_: &str, _: &[u8]| Reply::Bytes(response("302 Found", &[("Location", "http://127.0.0.1/l.xml".into()), ("Content-Length", "0".into())], b""))), c.clone(), k);
    let p = policy(vec![], format!("https://127.0.0.1:{}/l.xml", t.port), vec![c]);
    assert!(list_with(&p, "eu", true).unwrap_err().starts_with("seal-net-redirect"));
    // a loop ends
    let l = plain(Arc::new(|_: &str, _: &[u8]| Reply::Bytes(response("302 Found", &[("Location", "/again".into()), ("Content-Length", "0".into())], b""))));
    let url = format!("http://127.0.0.1:{}/tsa", l.port);
    let p = policy(vec![url.clone()], String::new(), vec![]);
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-too-many-redirects");
}

#[test]
fn one_time_budget_across_redirects() {
    // a same-host redirect, then a stall on the next hop: the whole call still ends at the one limit
    let s = plain(Arc::new(|h: &str, _: &[u8]| {
        if h.starts_with("POST /old ") {
            thread::sleep(Duration::from_millis(300));
            Reply::Bytes(response("307 Temporary Redirect", &[("Location", "/tsa".into()), ("Content-Length", "0".into())], b""))
        } else {
            Reply::Hang(Duration::from_secs(5))
        }
    }));
    let url = format!("http://127.0.0.1:{}/old", s.port);
    let mut p = policy(vec![url.clone()], String::new(), vec![]);
    p.tsa_total = Duration::from_millis(600);
    let t = Instant::now();
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-timeout");
    assert!(t.elapsed() < Duration::from_millis(1200), "{:?}", t.elapsed());
}

#[test]
fn chunked_over_cap_refused() {
    let mut body = Vec::new();
    for _ in 0..3 {
        body.extend(b"800\r\n");
        body.extend(vec![b'0'; 0x800]);
        body.extend(b"\r\n");
    }
    body.extend(b"0\r\n\r\n");
    let s = plain(Arc::new(move |_: &str, _: &[u8]| Reply::Bytes(response("200 OK", &[("Transfer-Encoding", "chunked".into())], &body))));
    let url = format!("http://127.0.0.1:{}/tsa", s.port);
    let mut p = policy(vec![url.clone()], String::new(), vec![]);
    p.tsa_cap = 4096;
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-too-large");
    p.tsa_cap = 3 * 0x800;
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap().size, 3 * 0x800);
}

#[test]
fn list_over_cap_without_length_refused() {
    let (c, k) = cert();
    let s = tls(Arc::new(|_: &str, _: &[u8]| Reply::Bytes(response("200 OK", &[], &vec![b' '; 8192]))), c.clone(), k);
    let mut p = policy(vec![], format!("https://127.0.0.1:{}/l.xml", s.port), vec![c]);
    p.list_cap = 4096;
    assert_eq!(list_with(&p, "eu", true).unwrap_err(), "seal-net-too-large");
}

#[test]
fn at_most_two_calls_at_once() {
    let s = plain(Arc::new(|_: &str, _: &[u8]| Reply::Hang(Duration::from_millis(800))));
    let url = format!("http://127.0.0.1:{}/tsa", s.port);
    let p = policy(vec![url.clone()], String::new(), vec![]);
    let running: Vec<_> = (0..2)
        .map(|_| {
            let (p, url) = (p.clone(), url.clone());
            thread::spawn(move || tsa_with(&p, &url, &b64(FIXTURE_TSQ), true))
        })
        .collect();
    thread::sleep(Duration::from_millis(200));
    assert_eq!(tsa_with(&p, &url, &b64(FIXTURE_TSQ), true).unwrap_err(), "seal-net-busy");
    for r in running {
        let _ = r.join();
    }
    assert_eq!(p.slots.load(Ordering::SeqCst), 0); // places given back, on errors too
}

#[test]
fn redirect_rules() {
    assert_eq!(redirect_target("http://a.example/x", "/y").unwrap(), "http://a.example/y");
    assert_eq!(redirect_target("http://a.example/x", "https://a.example/y").unwrap(), "https://a.example/y");
    assert_eq!(redirect_target("https://a.example/x", "http://a.example/y").unwrap_err(), "seal-net-redirect-downgrade");
    assert_eq!(redirect_target("https://a.example/x", "https://b.example/y").unwrap_err(), "seal-net-redirect-other-host");
    assert_eq!(redirect_target("https://a.example/x", "https://a.example.b.example/y").unwrap_err(), "seal-net-redirect-other-host");
    assert_eq!(redirect_target("https://a.example/x", "https://a.example:8443/y").unwrap_err(), "seal-net-redirect-other-host");
    assert_eq!(redirect_target("https://a.example/x", "//b.example/y").unwrap_err(), "seal-net-redirect-other-host");
    assert!(redirect_target("https://a.example/x", "https://user@b.example/y").is_err());
    assert_eq!(redirect_target("https://a.example/x", "https://user:pw@a.example/y").unwrap_err(), "seal-net-redirect-refused");
    assert!(redirect_target("https://a.example/x", "y").is_err());
    assert!(redirect_target("https://a.example/x", "ftp://a.example/y").is_err());
}

// ---- opt-in: real calls to Sectigo (sends the fixture's request: a fingerprint of the sample plan) and the EU list ----

#[test]
#[ignore]
fn live_sectigo() {
    if std::env::var("TALLY_LIVE_NET").as_deref() != Ok("1") {
        eprintln!("skipped: set TALLY_LIVE_NET=1");
        return;
    }
    let p = Policy { consent: Arc::new(NetConsent::new(Box::new(Script::allow()), Duration::ZERO)), ..Policy::fixed() };
    let r = tsa_with(&p, TSA[0], &b64(FIXTURE_TSQ), true).expect("Sectigo over https");
    let body = B64.decode(&r.body).unwrap();
    assert!(r.status == 200 && body.first() == Some(&0x30) && body.len() < 64 * 1024);
    eprintln!("{} -> {} bytes in {} ms", r.final_url, r.size, r.ms);
    let l = list_with(&p, "eu", true).expect("EU list over https");
    assert!(B64.decode(&l.body).unwrap().starts_with(b"<?xml"));
    eprintln!("{} -> {} bytes in {} ms", l.final_url, l.size, l.ms);
}
