//! The network side of sealing (tally/seal makes no network call; this file is the only place Tally's seal goes
//! online). Two commands, each run only with the person's consent, which Rust holds (`net_consent.rs`):
//!
//! - `tsa_request(url, der_request, consent)`: POSTs an RFC 3161 request (application/timestamp-query) to a
//!   timestamp service on the fixed allow-list and returns the reply bytes untouched, for `tally/seal`
//!   `readResponse` to check (signature, nonce, hash). Nothing here trusts the reply.
//! - `trust_list_fetch(which, consent)`: downloads the EU list of trusted lists (`"eu"`), a pivot list it names
//!   (`"eu-pivot-<n>"`) or a member state's list (`"ES"`), over https only, for `tally/seal/trustlist.mjs` to check.
//!
//! Rules (AGENTS.md rules 5 and 6; choices in QUESTIONS.md, "Seal network"):
//! - No call without consent, checked twice before any connection: the page's `consent: true` (what the screen
//!   recorded; `false` refuses with `seal-net-no-consent`) and then Rust's own answer for that service
//!   (`net_consent.rs`: the system dialog, worded in Rust, asked once per service per run of Tally; refusals
//!   `seal-net-declined`, `-consent-busy`, `-consent-later`, `-consent-unavailable`). A script in the page can set
//!   the flag but cannot answer the dialog. Once the person has allowed a service, such a script can call it for
//!   the rest of the run; what bounds it then is the rest of this list (fixed services, request shape, caps, two
//!   calls at once). Consent is asked after the allow-list and request checks, and before a place is taken.
//! - Every call returns what the screen shows: the address asked, the address answered, status, size, time taken
//!   and when it started. Nothing is sent but the request bytes (a fingerprint, never the data).
//! - TLS always verified, against the operating system's root store (rustls-native-certs, read once); never
//!   disabled. An empty store refuses every call (`seal-net-no-roots`).
//! - Size caps: request 256 bytes (and only the shape of a TimeStampReq, `check_tsq`), timestamp reply 1 MiB, trusted list 16 MiB (the largest national lists are a few MB;
//!   trustlist.mjs refuses above 32 MiB). A larger declared or actual body is refused.
//! - Timeouts: connect 10 s; whole call 30 s for a timestamp, 120 s for a list.
//! - Trusted lists over https only. Redirects: followed (at most 2) only to the same host and port, never to
//!   another host and never from https to http; everything else is refused.
//! - The allow-list is fixed in this file (`Policy::fixed`); the page cannot add to it.
//! - No compression is asked for (no gzip feature), so no decompression bombs; no cookies.
//! - At most two calls at once (`seal-net-busy` otherwise), so a page cannot pile up downloads.
//! - The environment is trusted as the person's own: HTTPS_PROXY / HTTP_PROXY / ALL_PROXY / NO_PROXY are honoured
//!   (TLS stays end to end through CONNECT; the plain-http timestamp path goes through the proxy in the clear, as
//!   it would go direct), and rustls-native-certs also reads SSL_CERT_FILE / SSL_CERT_DIR. Neither can forge a
//!   result: tally/seal checks every reply's signature against its own anchors.
//! - On a refusal the page gets a code only; it shows the address it asked for and the time it waited itself.

use std::io::Read;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use serde::Serialize;
use ureq::Agent;
use ureq::http::Uri;
use ureq::tls::{RootCerts, TlsConfig, TlsProvider};

use crate::net_consent::{self, Kind, NetConsent};

/// The EU list of trusted lists (the same address as `tally/seal/trustlist.mjs` LOTL_URL).
const LOTL: &str = "https://ec.europa.eu/tools/lotl/eu-lotl.xml";
/// Pivot lists live here only (trustlist.mjs PIVOT): `<prefix><digits>.xml`.
const PIVOT_PREFIX: &str = "https://ec.europa.eu/tools/lotl/eu-lotl-pivot-";
/// Timestamp services, in the order `tally/seal/services.mjs` tries them (Daniel, 28 November 2026; the same three
/// addresses, which `seal/test/services.test.mjs` compares with this line): Sectigo qualified, DigiCert, FreeTSA.
/// https wherever the service offers it. DigiCert's public service answers on plain http only, so its address is the
/// one exception: the fingerprint and nonce travel in the clear (they reveal nothing about the record), the consent
/// dialog says the connection is not encrypted, and the reply is signed, so a changed reply fails `readResponse`.
/// Sectigo's plain http address stays off the list.
const TSA: &[&str] = &["https://timestamp.sectigo.com/qualified", "http://timestamp.digicert.com", "https://freetsa.org/tsr"];
/// Member state lists, by territory code. Spain's carries Sectigo's qualified timestamp service. trustlist.mjs
/// separately refuses a national list at an address the signed EU list does not name.
const NATIONAL: &[(&str, &str)] = &[("ES", "https://tsl.digital.gob.es/TSL.xml")];

pub(crate) const MAX_REQUEST: usize = 256;
const MAX_TSA_REPLY: u64 = 1024 * 1024;
const MAX_LIST: u64 = 16 * 1024 * 1024;
const MAX_REDIRECTS: usize = 2;

/// What the page shows for each call (and the bytes, base64, for tally/seal to check).
#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct NetReply {
    /// The address asked.
    pub url: String,
    /// The address that answered (differs only after a same-host redirect).
    pub final_url: String,
    pub status: u16,
    /// Bytes received.
    pub size: u64,
    /// Time the whole call took, in milliseconds.
    pub ms: u64,
    /// When the call started, milliseconds since 1970 (UTC).
    pub started: u64,
    /// The reply bytes, base64.
    pub body: String,
}

#[derive(Clone)]
pub(crate) enum Roots {
    /// The operating system's root store (production).
    System,
    /// Only these certificates (DER), for tests with a local server.
    #[cfg(test)]
    Only(Vec<Vec<u8>>),
}

/// Everything that limits a call. Production uses `Policy::fixed()` only; tests build their own to point at a
/// local server (no real network in tests).
#[derive(Clone)]
pub(crate) struct Policy {
    pub roots: Roots,
    /// Use HTTPS_PROXY / HTTP_PROXY / NO_PROXY from the environment (institution proxies). TLS stays end to end.
    pub env_proxy: bool,
    pub connect: Duration,
    pub tsa_total: Duration,
    pub list_total: Duration,
    pub tsa_cap: u64,
    pub list_cap: u64,
    pub tsa: Vec<String>,
    pub lotl: String,
    pub pivot_prefix: String,
    pub national: Vec<(String, String)>,
    pub max_in_flight: usize,
    pub slots: Arc<AtomicUsize>,
    /// The person's answers. `fixed()` refuses every call until the command gives it the app's own.
    pub consent: Arc<NetConsent>,
}

impl Policy {
    pub(crate) fn fixed() -> Policy {
        Policy {
            roots: Roots::System,
            env_proxy: true,
            connect: Duration::from_secs(10),
            tsa_total: Duration::from_secs(30),
            list_total: Duration::from_secs(120),
            tsa_cap: MAX_TSA_REPLY,
            list_cap: MAX_LIST,
            tsa: TSA.iter().map(|s| s.to_string()).collect(),
            lotl: LOTL.to_string(),
            pivot_prefix: PIVOT_PREFIX.to_string(),
            national: NATIONAL.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect(),
            max_in_flight: MAX_IN_FLIGHT,
            slots: shared_slots(),
            consent: Arc::new(NetConsent::closed()),
        }
    }

    /// The address for `which`, or None when it is not on the list.
    pub(crate) fn list_url(&self, which: &str) -> Option<String> {
        if which == "eu" {
            return Some(self.lotl.clone());
        }
        if let Some(n) = which.strip_prefix("eu-pivot-") {
            if (1..=6).contains(&n.len()) && n.bytes().all(|b| b.is_ascii_digit()) {
                return Some(format!("{}{}.xml", self.pivot_prefix, n));
            }
            return None;
        }
        self.national.iter().find(|(k, _)| k == which).map(|(_, v)| v.clone())
    }
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// The system's roots, read once per run.
fn system_roots() -> Result<Arc<Vec<ureq::tls::Certificate<'static>>>, String> {
    static ROOTS: OnceLock<Arc<Vec<ureq::tls::Certificate<'static>>>> = OnceLock::new();
    let r = ROOTS.get_or_init(|| {
        let found = rustls_native_certs::load_native_certs();
        Arc::new(found.certs.iter().map(|c| ureq::tls::Certificate::from_der(c.as_ref()).to_owned()).collect())
    });
    if r.is_empty() { Err("seal-net-no-roots".into()) } else { Ok(r.clone()) }
}

fn agent(p: &Policy, total: Duration, https_only: bool) -> Result<Agent, String> {
    let provider = Arc::new(rustls::crypto::ring::default_provider());
    let roots = match &p.roots {
        Roots::System => RootCerts::Specific(system_roots()?),
        #[cfg(test)]
        Roots::Only(list) => RootCerts::Specific(Arc::new(
            list.iter().map(|d| ureq::tls::Certificate::from_der(d).to_owned()).collect(),
        )),
    };
    let tls = TlsConfig::builder()
        .provider(TlsProvider::Rustls)
        .root_certs(roots)
        .disable_verification(false)
        .unversioned_rustls_crypto_provider(provider)
        .build();
    let proxy = if p.env_proxy { ureq::Proxy::try_from_env() } else { None };
    Ok(Agent::config_builder()
        .tls_config(tls)
        .proxy(proxy)
        .https_only(https_only)
        .timeout_connect(Some(p.connect))
        .timeout_global(Some(total))
        .max_redirects(0)
        .max_redirects_will_error(false)
        .http_status_as_error(false)
        .user_agent("Tally")
        .build()
        .into())
}

/// scheme, host (lower case), port
fn origin(u: &Uri) -> Option<(String, String, u16)> {
    let scheme = u.scheme_str()?.to_ascii_lowercase();
    let port = match (u.port_u16(), scheme.as_str()) {
        (Some(p), _) => p,
        (None, "https") => 443,
        (None, "http") => 80,
        _ => return None,
    };
    Some((scheme, u.host()?.to_ascii_lowercase(), port))
}

/// Where a redirect may go: same host, same port (or the scheme's default port on an http to https upgrade),
/// never https to http, never another host. Returns the next address or an error code.
fn redirect_target(from: &str, location: &str) -> Result<String, String> {
    let f: Uri = from.parse().map_err(|_| "seal-net-bad-url".to_string())?;
    let (fs, fh, fp) = origin(&f).ok_or("seal-net-bad-url")?;
    let next = if let Some(rest) = location.strip_prefix("//") {
        format!("{fs}://{rest}")
    } else if location.starts_with('/') {
        format!("{}://{}{}", fs, f.authority().ok_or("seal-net-bad-url")?, location)
    } else {
        location.to_string()
    };
    let n: Uri = next.parse().map_err(|_| "seal-net-redirect-refused".to_string())?;
    if n.authority().is_some_and(|a| a.as_str().contains('@')) {
        return Err("seal-net-redirect-refused".into());
    }
    let (ns, nh, np) = origin(&n).ok_or("seal-net-redirect-refused")?;
    if nh != fh {
        return Err("seal-net-redirect-other-host".into());
    }
    let same = ns == fs && np == fp;
    let upgrade = fs == "http" && ns == "https" && fp == 80 && np == 443;
    if fs == "https" && ns == "http" {
        return Err("seal-net-redirect-downgrade".into());
    }
    if !(same || upgrade) {
        return Err("seal-net-redirect-other-host".into());
    }
    Ok(next)
}

/// Maps a ureq error to a short code the page translates. TLS failures are told apart from other connection
/// failures by walking the error chain for a rustls error.
fn code(e: &ureq::Error) -> String {
    use ureq::Error as E;
    match e {
        E::Timeout(_) => "seal-net-timeout".into(),
        E::BodyExceedsLimit(_) => "seal-net-too-large".into(),
        E::Rustls(_) | E::Tls(_) => "seal-net-tls".into(),
        E::RequireHttpsOnly(_) => "seal-net-https-only".into(),
        E::HostNotFound => "seal-net-host-not-found".into(),
        E::Io(io) => {
            if io.kind() == std::io::ErrorKind::TimedOut || io.kind() == std::io::ErrorKind::WouldBlock {
                return "seal-net-timeout".into();
            }
            let mut src: Option<&(dyn std::error::Error + 'static)> = io.get_ref().map(|r| r as _);
            while let Some(s) = src {
                // ureq hands its own errors (a timeout while reading the body) back wrapped in io::Error
                if let Some(inner) = s.downcast_ref::<ureq::Error>() {
                    return code(inner);
                }
                if s.downcast_ref::<rustls::Error>().is_some() {
                    return "seal-net-tls".into();
                }
                src = s.source();
            }
            "seal-net-connect".into()
        }
        _ => "seal-net-connect".into(),
    }
}

enum Method<'a> {
    Get,
    PostTsq(&'a [u8]),
}

fn call(p: &Policy, url: &str, method: Method, total: Duration, cap: u64, https_only: bool) -> Result<NetReply, String> {
    let started = now_ms();
    let t0 = Instant::now();
    let a = agent(p, total, https_only)?;
    let mut at = url.to_string();
    for hop in 0..=MAX_REDIRECTS {
        if https_only && !at.get(..8).is_some_and(|s| s.eq_ignore_ascii_case("https://")) {
            return Err("seal-net-https-only".into());
        }
        // One budget for the whole call, redirects included: each hop gets only what is left.
        let left = total.checked_sub(t0.elapsed()).filter(|d| !d.is_zero()).ok_or("seal-net-timeout")?;
        let resp = match method {
            Method::Get => a.get(&at).header("Accept", "application/xml, text/xml").config().timeout_global(Some(left)).build().call(),
            Method::PostTsq(der) => {
                a.post(&at).header("Content-Type", "application/timestamp-query").config().timeout_global(Some(left)).build().send(der)
            }
        }
        .map_err(|e| code(&e))?;
        let status = resp.status().as_u16();
        if (300..400).contains(&status) {
            let loc = resp.headers().get("location").and_then(|v| v.to_str().ok()).ok_or("seal-net-redirect-refused")?;
            if hop == MAX_REDIRECTS {
                return Err("seal-net-too-many-redirects".into());
            }
            at = redirect_target(&at, loc)?;
            continue;
        }
        if status != 200 {
            return Err(format!("seal-net-status-{status}"));
        }
        let declared = resp.headers().get("content-length").and_then(|v| v.to_str().ok()).and_then(|s| s.parse::<u64>().ok());
        if declared.is_some_and(|n| n > cap) {
            return Err("seal-net-too-large".into());
        }
        // Read at most cap + 1 bytes, so the cap holds whatever the header says (or when it says nothing).
        let mut body = Vec::new();
        let mut reader = resp.into_body().into_with_config().limit(cap + 1).reader().take(cap + 1);
        reader.read_to_end(&mut body).map_err(|e| code(&ureq::Error::Io(e)))?;
        if body.len() as u64 > cap {
            return Err("seal-net-too-large".into());
        }
        if t0.elapsed() > total {
            return Err("seal-net-timeout".into());
        }
        return Ok(NetReply {
            url: url.to_string(),
            final_url: at,
            status,
            size: body.len() as u64,
            ms: t0.elapsed().as_millis() as u64,
            started,
            body: B64.encode(&body),
        });
    }
    Err("seal-net-too-many-redirects".into())
}

/// One DER element at the start of `d`: (tag, content, rest). Short and one- or two-byte long lengths only.
fn tlv(d: &[u8]) -> Option<(u8, &[u8], &[u8])> {
    let (&tag, d) = d.split_first()?;
    let (&l0, d) = d.split_first()?;
    let (len, d) = match l0 {
        n if n < 0x80 => (n as usize, d),
        0x81 => {
            let (&n, d) = d.split_first()?;
            if n < 0x80 { return None; }
            (n as usize, d)
        }
        _ => return None,
    };
    (d.len() >= len).then(|| (tag, &d[..len], &d[len..]))
}

/// Checks the request is a TimeStampReq of exactly the shape tally/seal `buildRequest` makes, so nothing but a
/// fingerprint can be sent: version 1; messageImprint with SHA-256, SHA-384 or SHA-512 (parameters NULL or absent)
/// and a hash of that length; optional nonce (a positive INTEGER of 1 to 32 bytes, plus a leading zero); optional
/// certReq TRUE; no policy, no extensions, nothing after.
pub(crate) fn check_tsq(der: &[u8]) -> Result<(), String> {
    const SHA2: [u8; 8] = [0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02];
    let ok = (|| {
        if der.len() > MAX_REQUEST { return None; }
        let (t, req, rest) = tlv(der)?;
        if t != 0x30 || !rest.is_empty() { return None; }
        let (t, v, req) = tlv(req)?;
        if t != 0x02 || v != [1] { return None; }
        let (t, mi, mut req) = tlv(req)?;
        if t != 0x30 { return None; }
        let (t, alg, mi) = tlv(mi)?;
        let (t2, hash, mi) = tlv(mi)?;
        if t != 0x30 || t2 != 0x04 || !mi.is_empty() { return None; }
        let (t, oid, params) = tlv(alg)?;
        if t != 0x06 || oid.len() != 9 || oid[..8] != SHA2 || !(params.is_empty() || params == [0x05, 0x00]) { return None; }
        let want = match oid[8] { 1 => 32, 2 => 48, 3 => 64, _ => return None };
        if hash.len() != want { return None; }
        if let Some((0x02, n, r)) = tlv(req) {
            // A positive DER INTEGER: top bit of the raw first byte clear (negative otherwise); a single leading 0x00
            // only before a byte of 0x80 or more (shortest form); never zero. Then 1 to 32 value bytes.
            if n.is_empty() || n.len() > 33 || n[0] >= 0x80 { return None; }
            let v = if n[0] == 0 {
                if n.len() < 2 || n[1] < 0x80 { return None; }
                &n[1..]
            } else {
                n
            };
            if v.len() > 32 { return None; }
            req = r;
        }
        if let Some((0x01, b, r)) = tlv(req) {
            if b != [0xff] { return None; }
            req = r;
        }
        req.is_empty().then_some(())
    })();
    ok.ok_or_else(|| "seal-net-bad-request".to_string())
}

const MAX_IN_FLIGHT: usize = 2;

/// The calls running now, shared by every call of the fixed policy.
fn shared_slots() -> Arc<AtomicUsize> {
    static S: OnceLock<Arc<AtomicUsize>> = OnceLock::new();
    S.get_or_init(|| Arc::new(AtomicUsize::new(0))).clone()
}

/// Holds one of the policy's places until dropped.
struct Slot(Arc<AtomicUsize>);
impl Slot {
    fn take(p: &Policy) -> Result<Slot, String> {
        p.slots
            .fetch_update(Ordering::SeqCst, Ordering::SeqCst, |n| (n < p.max_in_flight).then_some(n + 1))
            .map(|_| Slot(p.slots.clone()))
            .map_err(|_| "seal-net-busy".to_string())
    }
}
impl Drop for Slot {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

/// The person's answer for the origin of an allow-listed address (net_consent.rs).
fn ask_consent(p: &Policy, kind: Kind, url: &str) -> Result<(), String> {
    let u: Uri = url.parse().map_err(|_| "seal-net-not-allowed".to_string())?;
    let (scheme, host, port) = origin(&u).ok_or("seal-net-not-allowed")?;
    p.consent.check(kind, &scheme, &host, port)
}

pub(crate) fn tsa_with(p: &Policy, url: &str, der_b64: &str, consent: bool) -> Result<NetReply, String> {
    if !consent {
        return Err("seal-net-no-consent".into());
    }
    if !p.tsa.iter().any(|u| u == url) {
        return Err("seal-net-not-allowed".into());
    }
    if der_b64.len() > MAX_REQUEST * 2 {
        return Err("seal-net-bad-request".into());
    }
    let der = B64.decode(der_b64).map_err(|_| "seal-net-bad-request".to_string())?;
    check_tsq(&der)?;
    ask_consent(p, Kind::Timestamp, url)?;
    let _slot = Slot::take(p)?;
    call(p, url, Method::PostTsq(&der), p.tsa_total, p.tsa_cap, false)
}

pub(crate) fn list_with(p: &Policy, which: &str, consent: bool) -> Result<NetReply, String> {
    if !consent {
        return Err("seal-net-no-consent".into());
    }
    let url = p.list_url(which).ok_or("seal-net-not-allowed")?;
    if !url.starts_with("https://") {
        return Err("seal-net-https-only".into());
    }
    ask_consent(p, Kind::List, &url)?;
    let _slot = Slot::take(p)?;
    call(p, &url, Method::Get, p.list_total, p.list_cap, true)
}

/// POST an RFC 3161 request to an allow-listed timestamp service. `der_request` is base64. The reply is returned
/// unchecked: the page must pass it to tally/seal `readResponse` with the request's hash and nonce.
#[tauri::command]
pub async fn tsa_request(app: tauri::AppHandle, url: String, der_request: String, consent: bool) -> Result<NetReply, String> {
    let p = Policy { consent: net_consent::of(&app), ..Policy::fixed() };
    tauri::async_runtime::spawn_blocking(move || tsa_with(&p, &url, &der_request, consent))
        .await
        .map_err(|_| "seal-net-failed".to_string())?
}

/// Download a trusted list: `"eu"`, `"eu-pivot-<n>"` or a member state code on the fixed list (`"ES"`). Returned
/// unchecked: the page must pass it to tally/seal/trustlist.mjs.
#[tauri::command]
pub async fn trust_list_fetch(app: tauri::AppHandle, which: String, consent: bool) -> Result<NetReply, String> {
    let p = Policy { consent: net_consent::of(&app), ..Policy::fixed() };
    tauri::async_runtime::spawn_blocking(move || list_with(&p, &which, consent))
        .await
        .map_err(|_| "seal-net-failed".to_string())?
}

#[cfg(test)]
#[path = "seal_net_tests.rs"]
mod tests;
