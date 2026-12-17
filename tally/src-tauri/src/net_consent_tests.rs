//! Tests for net_consent.rs: the dialog is a scripted double; no window, no network.

use super::*;
use std::thread;

/// Checks an address as seal_net.rs does: its origin, parsed by the HTTP client's URI type (tests only).
fn chk(c: &NetConsent, kind: Kind, url: &str) -> Result<(), String> {
    let u: ureq::http::Uri = url.parse().unwrap();
    let scheme = u.scheme_str().unwrap();
    let port = u.port_u16().unwrap_or(if scheme.eq_ignore_ascii_case("https") { 443 } else { 80 });
    c.check(kind, scheme, u.host().unwrap(), port)
}

const SECTIGO: &str = "https://timestamp.sectigo.com/qualified";
const LOTL: &str = "https://ec.europa.eu/tools/lotl/eu-lotl.xml";
const PIVOT: &str = "https://ec.europa.eu/tools/lotl/eu-lotl-pivot-341.xml";
const SPAIN: &str = "https://tsl.digital.gob.es/TSL.xml";

fn with(answers: Vec<Answer>, gap: Duration) -> (NetConsent, Arc<Mutex<Vec<Prompt>>>) {
    let s = Script::new(answers);
    let asked = s.asked.clone();
    (NetConsent::new(Box::new(s), gap), asked)
}

#[test]
fn asked_once_then_remembered() {
    let (c, asked) = with(vec![Answer::Allowed], Duration::ZERO);
    assert_eq!(chk(&c, Kind::Timestamp, SECTIGO), Ok(()));
    assert_eq!(chk(&c, Kind::Timestamp, SECTIGO), Ok(()));
    assert_eq!(asked.lock().unwrap().len(), 1);
}

#[test]
fn declined_refuses_and_is_remembered() {
    let (c, asked) = with(vec![Answer::Declined], Duration::ZERO);
    assert_eq!(chk(&c, Kind::Timestamp, SECTIGO).unwrap_err(), "seal-net-declined");
    assert_eq!(chk(&c, Kind::Timestamp, SECTIGO).unwrap_err(), "seal-net-declined");
    assert_eq!(asked.lock().unwrap().len(), 1);
    assert_eq!(c.list(), vec![ConsentEntry {
        key: "timestamp:https://timestamp.sectigo.com:443".into(),
        kind: Kind::Timestamp,
        host: "timestamp.sectigo.com".into(),
        allowed: false
    }]);
}

#[test]
fn per_host_and_per_kind() {
    let (c, asked) = with(vec![Answer::Allowed, Answer::Declined, Answer::Declined], Duration::ZERO);
    assert_eq!(chk(&c, Kind::List, LOTL), Ok(()));
    // the pivot lists are on the same host: no new dialog
    assert_eq!(chk(&c, Kind::List, PIVOT), Ok(()));
    // another host is asked on its own
    assert_eq!(chk(&c, Kind::List, SPAIN).unwrap_err(), "seal-net-declined");
    // the same host for another kind of call is asked on its own
    assert_eq!(chk(&c, Kind::Timestamp, "https://ec.europa.eu/tsa").unwrap_err(), "seal-net-declined");
    assert_eq!(asked.lock().unwrap().len(), 3);
    assert_eq!(chk(&c, Kind::List, LOTL), Ok(()));
    assert_eq!(c.list().iter().filter(|e| e.allowed).count(), 1);
}

#[test]
fn revoke_one_and_all() {
    let (c, asked) = with(vec![Answer::Allowed, Answer::Allowed, Answer::Declined], Duration::ZERO);
    chk(&c, Kind::Timestamp, SECTIGO).unwrap();
    chk(&c, Kind::List, LOTL).unwrap();
    c.revoke(Some("list:https://ec.europa.eu:443"));
    assert_eq!(c.list().len(), 1);
    assert_eq!(chk(&c, Kind::Timestamp, SECTIGO), Ok(())); // untouched
    assert_eq!(chk(&c, Kind::List, LOTL).unwrap_err(), "seal-net-declined"); // asked again
    c.revoke(None);
    assert!(c.list().is_empty());
    assert_eq!(asked.lock().unwrap().len(), 3);
    c.revoke(Some("no-such-key")); // harmless
}

#[test]
fn revoke_cannot_loop_dialogs() {
    let (c, asked) = with(vec![Answer::Declined], Duration::from_secs(60));
    assert_eq!(chk(&c, Kind::Timestamp, SECTIGO).unwrap_err(), "seal-net-declined");
    c.revoke(None);
    assert_eq!(chk(&c, Kind::Timestamp, SECTIGO).unwrap_err(), "seal-net-consent-later");
    assert_eq!(asked.lock().unwrap().len(), 1);
    // the gap is per service
    assert_eq!(chk(&c, Kind::List, LOTL).unwrap_err(), "seal-net-declined");
}

#[test]
fn no_dialog_refuses_and_is_not_remembered() {
    let c = NetConsent::closed();
    assert_eq!(chk(&c, Kind::Timestamp, SECTIGO).unwrap_err(), "seal-net-consent-unavailable");
    assert!(c.list().is_empty());
    let (c, _) = with(vec![Answer::Unavailable, Answer::Allowed], Duration::ZERO);
    assert_eq!(chk(&c, Kind::List, LOTL).unwrap_err(), "seal-net-consent-unavailable");
    assert_eq!(chk(&c, Kind::List, LOTL), Ok(()));
}

#[test]
fn one_dialog_at_a_time() {
    let mut s = Script::new(vec![Answer::Allowed]);
    s.wait = Duration::from_millis(400);
    let asked = s.asked.clone();
    let c = Arc::new(NetConsent::new(Box::new(s), Duration::ZERO));
    let first = {
        let c = c.clone();
        thread::spawn(move || chk(&c, Kind::Timestamp, SECTIGO))
    };
    thread::sleep(Duration::from_millis(100));
    // another service while the dialog is open: refused, no second dialog
    assert_eq!(chk(&c, Kind::List, LOTL).unwrap_err(), "seal-net-consent-busy");
    // the same service waits for the open dialog's answer
    let second = {
        let c = c.clone();
        thread::spawn(move || chk(&c, Kind::Timestamp, SECTIGO))
    };
    assert_eq!(first.join().unwrap(), Ok(()));
    assert_eq!(second.join().unwrap(), Ok(()));
    assert_eq!(asked.lock().unwrap().len(), 1);
}

#[test]
fn panicking_dialog_releases_the_lock() {
    struct Boom;
    impl ConsentAsk for Boom {
        fn ask(&self, _: &Prompt) -> Answer {
            panic!("dialog failed")
        }
    }
    let c = Arc::new(NetConsent::new(Box::new(Boom), Duration::ZERO));
    let c2 = c.clone();
    assert!(thread::spawn(move || chk(&c2, Kind::Timestamp, SECTIGO)).join().is_err());
    assert!(c.lock().asking.is_none());
}

#[test]
fn words_fixed_in_rust() {
    let (c, asked) = with(vec![Answer::Allowed], Duration::ZERO);
    chk(&c, Kind::Timestamp, SECTIGO).unwrap();
    let p = asked.lock().unwrap()[0].clone();
    assert_eq!(p, prompt_for(Kind::Timestamp, "timestamp.sectigo.com", true));
    assert!(p.message.contains("timestamp.sectigo.com") && p.message.contains("fingerprint"));
    assert!(p.message.contains("Never the record") && p.message.contains("If you did not just ask"));
    assert!(!p.message.contains("not encrypted"));
    assert!(prompt_for(Kind::Timestamp, "x.example", false).message.contains("not encrypted"));
    let l = prompt_for(Kind::List, "ec.europa.eu", true);
    assert!(l.message.contains("ec.europa.eu") && l.message.contains("only the request"));
    assert_eq!((l.allow.as_str(), l.deny.as_str()), ("Allow until Tally closes", "Don't allow"));
}

#[test]
fn key_from_the_address() {
    assert_eq!(key_of(Kind::Timestamp, "http", "127.0.0.1", 8080).unwrap(), ("timestamp:http://127.0.0.1:8080".into(), "127.0.0.1:8080".into()));
    assert_eq!(key_of(Kind::List, "HTTPS", "EC.Europa.EU", 443).unwrap(), ("list:https://ec.europa.eu:443".into(), "ec.europa.eu".into()));
    assert!(key_of(Kind::List, "ftp", "a.example", 21).is_none());
    assert!(key_of(Kind::List, "https", "", 443).is_none());
}

#[test]
fn each_decline_doubles_the_gap() {
    let (c, asked) = with(vec![Answer::Declined], Duration::from_millis(300));
    assert_eq!(chk(&c, Kind::Timestamp, SECTIGO).unwrap_err(), "seal-net-declined");
    c.revoke(None);
    thread::sleep(Duration::from_millis(350));
    assert_eq!(chk(&c, Kind::Timestamp, SECTIGO).unwrap_err(), "seal-net-declined"); // asked again: second decline
    c.revoke(None);
    thread::sleep(Duration::from_millis(350));
    assert_eq!(chk(&c, Kind::Timestamp, SECTIGO).unwrap_err(), "seal-net-consent-later"); // now 600 ms
    thread::sleep(Duration::from_millis(350));
    assert_eq!(chk(&c, Kind::Timestamp, SECTIGO).unwrap_err(), "seal-net-declined");
    assert_eq!(asked.lock().unwrap().len(), 3);
}

#[test]
fn few_calls_may_wait_on_a_dialog() {
    let mut s = Script::new(vec![Answer::Allowed]);
    s.wait = Duration::from_millis(600);
    let c = Arc::new(NetConsent::new(Box::new(s), Duration::ZERO));
    let run = |c: &Arc<NetConsent>| {
        let c = c.clone();
        thread::spawn(move || chk(&c, Kind::Timestamp, SECTIGO))
    };
    let first = run(&c);
    thread::sleep(Duration::from_millis(100));
    let waiting: Vec<_> = (0..MAX_WAITING).map(|_| run(&c)).collect();
    thread::sleep(Duration::from_millis(150));
    assert_eq!(chk(&c, Kind::Timestamp, SECTIGO).unwrap_err(), "seal-net-consent-busy");
    assert_eq!(first.join().unwrap(), Ok(()));
    for w in waiting {
        assert_eq!(w.join().unwrap(), Ok(()));
    }
    assert_eq!(c.lock().waiting, 0);
}
