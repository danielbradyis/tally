//! Tests for presence.rs: the polkit reply mapping through a fake bus, the time limit, one check at a time, the
//! subject, and the shipped policy file and bundle settings (tally/seal/NOTES.md, build plan task 1).

use super::linux::{Polkit, PolkitBus, Reply, outcome_of};
use super::{ACTION, PresenceCheck, PresenceOutcome};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::time::Duration;

/// A fake system bus: scripted answers, a delay before the reply, and a record of the calls.
#[derive(Default)]
struct FakeBus {
    registered: Option<Result<bool, ()>>,
    reply: Option<Result<Reply, ()>>,
    delay: Duration,
    checks: AtomicUsize,
    cancels: Mutex<Vec<String>>,
    ids: Mutex<Vec<String>>,
    /// Told when a check starts, then the check waits for `release`.
    started: Option<Mutex<mpsc::Sender<()>>>,
    release: Option<Mutex<mpsc::Receiver<()>>>,
}

impl PolkitBus for Arc<FakeBus> {
    fn registered(&self, action: &str) -> Result<bool, ()> {
        assert_eq!(action, ACTION);
        self.registered.unwrap_or(Ok(true))
    }
    fn check(&self, action: &str, cancel_id: &str) -> Result<Reply, ()> {
        assert_eq!(action, ACTION);
        self.checks.fetch_add(1, Ordering::SeqCst);
        self.ids.lock().unwrap().push(cancel_id.to_string());
        if let Some(s) = &self.started {
            s.lock().unwrap().send(()).unwrap();
        }
        if let Some(r) = &self.release {
            r.lock().unwrap().recv().unwrap();
        }
        std::thread::sleep(self.delay);
        self.reply.unwrap_or(Ok(YES))
    }
    fn cancel(&self, cancel_id: &str) {
        self.cancels.lock().unwrap().push(cancel_id.to_string());
    }
}

const YES: Reply = Reply { authorised: true, challenge: false, dismissed: false };
const NO: Reply = Reply { authorised: false, challenge: false, dismissed: false };

/// An ordinary user's effective id, for the fake-bus tests.
fn user() -> u32 {
    1000
}

fn run(bus: FakeBus, limit: Duration) -> (PresenceOutcome, Arc<FakeBus>) {
    let bus = Arc::new(bus);
    let check = Polkit::with_euid(Arc::clone(&bus), limit, user);
    (check.confirm("Confirm it is you to seal this file in Tally."), bus)
}

fn with_reply(r: Result<Reply, ()>) -> PresenceOutcome {
    run(FakeBus { reply: Some(r), ..Default::default() }, Duration::from_secs(5)).0
}

#[test]
fn reply_mapping() {
    use PresenceOutcome::*;
    assert_eq!(with_reply(Ok(YES)), Confirmed);
    assert_eq!(with_reply(Ok(Reply { dismissed: true, ..NO })), Cancelled);
    assert_eq!(with_reply(Ok(Reply { challenge: true, ..NO })), NoAgent);
    // Not authorised without a challenge (wrong password, an inactive session such as SSH, an administrator's rule).
    assert_eq!(with_reply(Ok(NO)), Failed);
    assert_eq!(with_reply(Err(())), Unavailable);
    // A dismissal wins over a challenge flag; only `is_authorized` ever confirms.
    assert_eq!(outcome_of(Ok(Reply { authorised: false, challenge: true, dismissed: true })), Cancelled);
    // the words for this system; seal_key_tests pins each system's text (job win-fix, T1)
    assert_eq!(super::refusal(Failed).unwrap().message, super::FAILED_WORDS);
}

#[test]
fn action_not_registered_is_not_installed_even_when_the_bus_would_authorise() {
    let (o, bus) = run(FakeBus { registered: Some(Ok(false)), reply: Some(Ok(YES)), ..Default::default() }, Duration::from_secs(5));
    assert_eq!(o, PresenceOutcome::NotInstalled);
    assert_eq!(bus.checks.load(Ordering::SeqCst), 0);
    let (o, bus) = run(FakeBus { registered: Some(Err(())), reply: Some(Ok(YES)), ..Default::default() }, Duration::from_secs(5));
    assert_eq!(o, PresenceOutcome::Unavailable);
    assert_eq!(bus.checks.load(Ordering::SeqCst), 0);
}

#[test]
fn time_limit_cancels_and_a_late_yes_is_discarded() {
    assert_eq!(super::linux::TIME_LIMIT, Duration::from_secs(120));
    let (o, bus) = run(FakeBus { reply: Some(Ok(YES)), delay: Duration::from_millis(400), ..Default::default() }, Duration::from_millis(50));
    assert_eq!(o, PresenceOutcome::Cancelled);
    // Let the late reply arrive: it goes nowhere.
    std::thread::sleep(Duration::from_millis(500));
    let ids = bus.ids.lock().unwrap().clone();
    assert_eq!(*bus.cancels.lock().unwrap(), ids, "CancelCheckAuthorization sent with the check's own id");
    assert_eq!(ids.len(), 1);
}

#[test]
fn each_check_has_its_own_cancellation_id() {
    let bus = Arc::new(FakeBus::default());
    let check = Polkit::with_euid(Arc::clone(&bus), Duration::from_secs(5), user);
    assert_eq!(check.confirm("a"), PresenceOutcome::Confirmed);
    assert_eq!(check.confirm("b"), PresenceOutcome::Confirmed);
    let ids = bus.ids.lock().unwrap().clone();
    assert_eq!(ids.len(), 2, "asked again, never cached");
    assert_ne!(ids[0], ids[1]);
}

#[test]
fn a_second_check_while_one_is_open_is_refused() {
    let (started_tx, started_rx) = mpsc::channel();
    let (release_tx, release_rx) = mpsc::channel();
    let bus = Arc::new(FakeBus { started: Some(Mutex::new(started_tx)), release: Some(Mutex::new(release_rx)), ..Default::default() });
    let check = Arc::new(Polkit::with_euid(Arc::clone(&bus), Duration::from_secs(5), user));
    let first = {
        let check = Arc::clone(&check);
        std::thread::spawn(move || check.confirm("first"))
    };
    started_rx.recv_timeout(Duration::from_secs(5)).unwrap();
    assert_eq!(check.confirm("second"), PresenceOutcome::Busy);
    // The check's own guard and the command layer's lock give the same code and words.
    let busy = super::refusal(PresenceOutcome::Busy).unwrap();
    assert_eq!((busy.code, busy.message.as_str()), ("seal-presence-busy", super::BUSY_WORDS));
    assert_eq!(super::BUSY_WORDS, "Tally is already asking you to confirm a signature. Answer that first. Nothing was signed.");
    release_tx.send(()).unwrap();
    assert_eq!(first.join().unwrap(), PresenceOutcome::Confirmed);
    assert_eq!(bus.checks.load(Ordering::SeqCst), 1);
}

#[cfg(target_os = "linux")]
#[test]
fn subject_is_a_system_bus_name_never_a_pid() {
    let s = super::linux::subject_for(":1.42").unwrap();
    assert_eq!(s.kind(), "system-bus-name");
    assert!(super::linux::subject_for("not a bus name").is_err());
}

const POLICY: &str = include_str!("../polkit/io.github.danielbradyis.oscail.tally.sign.policy");

/// The text between `<tag>` and `</tag>`, each found exactly once.
fn only(xml: &str, tag: &str) -> String {
    let (open, close) = (format!("<{tag}>"), format!("</{tag}>"));
    assert_eq!(xml.matches(&open).count(), 1, "{tag}");
    assert_eq!(xml.matches(&close).count(), 1, "{tag}");
    let start = xml.find(&open).unwrap() + open.len();
    xml[start..xml.find(&close).unwrap()].trim().to_string()
}

#[test]
fn shipped_policy_file_holds_one_action_asking_every_time() {
    assert!(POLICY.starts_with("<?xml version=\"1.0\" encoding=\"UTF-8\"?>"));
    assert_eq!(POLICY.matches("<action ").count(), 1);
    assert!(POLICY.contains(&format!("<action id=\"{ACTION}\">")));
    let body = POLICY.split("-->").nth(1).expect("the comment comes first");
    assert_eq!(only(body, "allow_any"), "no");
    assert_eq!(only(body, "allow_inactive"), "no");
    assert_eq!(only(body, "allow_active"), "auth_self");
    assert!(!body.contains("_keep") && !body.contains(">yes<"));
    assert!(!body.contains("annotate"), "no implicit or owner annotations");
    // Well formed: every opened element is closed, in order.
    let mut stack: Vec<String> = Vec::new();
    for part in body.split('<').skip(1) {
        let tag = part.split(['>', ' ']).next().unwrap();
        if let Some(name) = tag.strip_prefix('/') {
            assert_eq!(stack.pop().as_deref(), Some(name));
        } else if !tag.starts_with('!') && !part.split('>').next().unwrap().ends_with('/') {
            stack.push(tag.to_string());
        }
    }
    assert!(stack.is_empty());
}

#[test]
fn deb_and_rpm_install_the_policy_and_depend_on_polkit() {
    let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
    let dest = format!("/usr/share/polkit-1/actions/{ACTION}.policy");
    let src = format!("polkit/{ACTION}.policy");
    for (fmt, dep) in [("deb", "polkitd | policykit-1"), ("rpm", "polkit")] {
        let b = &conf["bundle"]["linux"][fmt];
        assert_eq!(b["files"][&dest], serde_json::Value::String(src.clone()), "{fmt}");
        assert_eq!(b["files"].as_object().unwrap().len(), 1);
        assert!(b["depends"].as_array().unwrap().iter().any(|d| d == dep), "{fmt}");
    }
}

/// The real bus code with no system bus to reach: `Unavailable`, never a pass, never a hang.
#[cfg(target_os = "linux")]
#[test]
fn real_bus_unreachable_is_unavailable() {
    // Only this test reads the variable; it points zbus at a socket that does not exist.
    unsafe { std::env::set_var("DBUS_SYSTEM_BUS_ADDRESS", "unix:path=/nonexistent/tally-test-bus") };
    let check = Polkit::with_euid(super::linux::ZbusPolkit::default(), Duration::from_secs(5), user);
    assert_eq!(check.confirm("x"), PresenceOutcome::Unavailable);
}

/// Against a real system bus and polkitd with the policy installed (run by hand: `cargo test --lib -- --ignored
/// real_polkit`). In a process with no login session polkit refuses without a challenge, so the outcome is `Failed`;
/// it also shows polkit refuses `details` from an ordinary caller, which is why Tally sends none. Run it as an
/// ordinary user: polkit authorises uid 0 for every action.
#[cfg(target_os = "linux")]
#[test]
#[ignore]
fn real_polkit_end_to_end() {
    use super::linux::ZbusPolkit;
    let bus = ZbusPolkit::default();
    assert_eq!(bus.registered(ACTION), Ok(true));
    assert_eq!(bus.registered("io.github.danielbradyis.oscail.tally.absent"), Ok(false));
    let check = Polkit::new(ZbusPolkit::default(), Duration::from_secs(10));
    assert_eq!(check.confirm("x"), PresenceOutcome::Failed);
    let with_details = zruntime::block_on(async {
        let conn = zbus::Connection::system().await.unwrap();
        let subject = super::linux::subject_for(conn.unique_name().unwrap().as_str()).unwrap();
        let authority = zbus_polkit::policykit1::AuthorityProxy::new(&conn).await.unwrap();
        let details = std::collections::HashMap::from([("meaning", "seal")]);
        let flags = zbus_polkit::policykit1::CheckAuthorizationFlags::ALLOW_USER_INTERACTION;
        authority.check_authorization(&subject, ACTION, &details, flags, "").await.map(|r| r.is_authorized)
    });
    eprintln!("with details: {with_details:?}");
}

/// Root is refused before the bus is touched, even when the bus would authorise (S1: polkit passes uid 0 silently).
#[test]
fn root_is_refused_before_the_bus() {
    let bus = Arc::new(FakeBus { registered: Some(Err(())), ..Default::default() });
    let check = Polkit::with_euid(Arc::clone(&bus), Duration::from_secs(5), || 0);
    assert_eq!(check.confirm("x"), PresenceOutcome::Root);
    assert_eq!(check.confirm("x"), PresenceOutcome::Root, "asked again, still refused");
    assert_eq!(bus.checks.load(Ordering::SeqCst), 0);
    let e = super::refusal(PresenceOutcome::Root).unwrap();
    assert_eq!(
        (e.code, e.message.as_str()),
        ("seal-presence-root", "Tally does not seal or sign as the administrator (root) account. Run Tally as yourself. Nothing was signed.")
    );
    // Any other id goes on to the bus as before.
    let (outcome, bus) = run(FakeBus::default(), Duration::from_secs(5));
    assert_eq!((outcome, bus.checks.load(Ordering::SeqCst)), (PresenceOutcome::Confirmed, 1));
}

/// The real effective id agrees with the kernel's record of this process.
#[cfg(target_os = "linux")]
#[test]
fn effective_uid_matches_proc() {
    let status = std::fs::read_to_string("/proc/self/status").unwrap();
    let uid = status.lines().find_map(|l| l.strip_prefix("Uid:")).unwrap();
    let effective: u32 = uid.split_whitespace().nth(1).unwrap().parse().unwrap();
    assert_eq!(super::linux::effective_uid(), effective);
}
