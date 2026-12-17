//! Consent for the seal's network calls, held in Rust (AGENTS.md rule 5; pipeline/tally-v1/QUESTIONS.md,
//! 19 November 2026, "Seal network consent in Rust").
//!
//! The page's `consent` flag records what the person chose on the screen, but a script in the page could set it.
//! So before `seal_net` connects anywhere, it asks here. The first call to a service asks the person in the
//! system's own dialog, with words fixed in this file (never text from the page): who is contacted and what is sent.
//! The answer is kept for this run of Tally, per service, in memory only (never on disk), until the person
//! revokes it in Settings (`seal_net_revoke`). No command grants consent: only the dialog does.
//!
//! - Key: kind and origin of the address on the fixed allow-list (`timestamp:https://timestamp.sectigo.com:443`,
//!   `list:https://ec.europa.eu:443`), built by Rust after the allow-list check. The EU list and its pivot lists
//!   share one host and one answer; Spain's list is another host and is asked separately.
//! - A "Don't allow" is kept too: later calls refuse at once (`seal-net-declined`) until it is revoked.
//! - One dialog at a time. A second call for the same service waits for that answer; a call for another service
//!   while a dialog is open is refused (`seal-net-consent-busy`).
//! - The same service is asked at most once per `gap` (30 s), even across revokes, and the gap doubles with each
//!   "Don't allow" in this run (30 s, 1 min, 2 min, up to 1 hour), so a page cannot loop revoke-and-ask to wear the
//!   person down (`seal-net-consent-later`). At most four calls wait on an open dialog; more are refused
//!   (`seal-net-consent-busy`), so a page cannot park threads.
//! - Revoking stops later calls; a call already under way finishes.
//! - No dialog (no main window, or the consent state was never registered) refuses (`seal-net-consent-unavailable`)
//!   and is not remembered.
//! - The dialog blocks its thread; callers run on `spawn_blocking`, never the main thread.
//!
//! Copyright (c) 2026 Daniel Brady. MIT License.

use std::collections::HashMap;
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde::Serialize;

/// What the call sends, which decides the dialog's words.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    /// A POST of a timestamp request: a fingerprint and a random number.
    Timestamp,
    /// A GET of a public trusted list: nothing but the request.
    List,
}

impl Kind {
    fn word(self) -> &'static str {
        match self {
            Kind::Timestamp => "timestamp",
            Kind::List => "list",
        }
    }
}

/// The dialog, every word built here.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Prompt {
    pub kind: Kind,
    /// The host as shown (with the port when it is not the scheme's default).
    pub host: String,
    pub title: String,
    pub message: String,
    pub allow: String,
    pub deny: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Answer {
    Allowed,
    Declined,
    /// No dialog could be shown.
    Unavailable,
}

/// Shows the dialog and waits for the person. The native one uses the system dialog; tests use a double.
pub trait ConsentAsk: Send + Sync {
    fn ask(&self, prompt: &Prompt) -> Answer;
}

/// Fails closed: no dialog, no call. The default until the app registers its native dialog.
pub struct NoDialog;
impl ConsentAsk for NoDialog {
    fn ask(&self, _: &Prompt) -> Answer {
        Answer::Unavailable
    }
}

/// One remembered answer, as Settings lists it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConsentEntry {
    /// Pass to `seal_net_revoke`.
    pub key: String,
    pub kind: Kind,
    pub host: String,
    pub allowed: bool,
}

#[derive(Clone)]
struct Choice {
    kind: Kind,
    host: String,
    allowed: bool,
}

#[derive(Default)]
struct Inner {
    choices: HashMap<String, Choice>,
    last_asked: HashMap<String, Instant>,
    /// "Don't allow" answers per service in this run; kept across revokes.
    declines: HashMap<String, u32>,
    asking: Option<String>,
    waiting: usize,
}

pub struct NetConsent {
    ask: Box<dyn ConsentAsk>,
    inner: Mutex<Inner>,
    done: Condvar,
    gap: Duration,
}

pub(crate) const GAP: Duration = Duration::from_secs(30);
const MAX_GAP: Duration = Duration::from_secs(3600);
const MAX_WAITING: usize = 4;

/// The key and the host as shown, from the origin of an address on the allow-list (parsed by seal_net.rs, the
/// only file that uses the HTTP client).
fn key_of(kind: Kind, scheme: &str, host: &str, port: u16) -> Option<(String, String)> {
    let scheme = scheme.to_ascii_lowercase();
    let host = host.to_ascii_lowercase();
    if host.is_empty() {
        return None;
    }
    let default = match scheme.as_str() {
        "https" => 443,
        "http" => 80,
        _ => return None,
    };
    let shown = if port == default { host.clone() } else { format!("{host}:{port}") };
    Some((format!("{}:{scheme}://{host}:{port}", kind.word()), shown))
}

/// The dialog's words. Only the host comes from outside this function, and it comes from the fixed allow-list.
pub fn prompt_for(kind: Kind, host: &str, https: bool) -> Prompt {
    let clear = if https { "" } else { "\n\nThis connection is not encrypted." };
    let (title, what) = match kind {
        Kind::Timestamp => (
            "Tally: connect to a timestamp service?",
            format!(
                "Tally will connect to {host} to timestamp a seal, only if you allow it. If you did not just ask to seal a record, choose \
                 Don't allow.\n\nSent: a fingerprint of the record (a 32-byte hash) and a \
                 random number. Never the record or any of your data. The service also sees your computer's internet address."
            ),
        ),
        Kind::List => (
            "Tally: download a trusted list?",
            format!(
                "Tally will download a public trusted list from {host}, to check which services may issue timestamps, only if you allow it. \
                 If you did not just ask to seal or check a record, choose Don't allow.\n\nSent: \
                 only the request for the list. Nothing from your records. The site also sees your computer's internet address."
            ),
        ),
    };
    Prompt {
        kind,
        host: host.to_string(),
        title: title.to_string(),
        message: format!("{what}{clear}\n\nYour answer holds until you close Tally or change it in Settings."),
        allow: "Allow until Tally closes".to_string(),
        deny: "Don't allow".to_string(),
    }
}

/// Records the answer (if any), clears `asking` and wakes the waiters, in one step, even if the dialog panics.
struct Asking<'a> {
    c: &'a NetConsent,
    key: String,
    kind: Kind,
    host: String,
    answer: Option<Answer>,
}
impl Drop for Asking<'_> {
    fn drop(&mut self) {
        let mut g = self.c.lock();
        match self.answer {
            Some(Answer::Allowed) => {
                g.choices.insert(self.key.clone(), Choice { kind: self.kind, host: self.host.clone(), allowed: true });
            }
            Some(Answer::Declined) => {
                g.choices.insert(self.key.clone(), Choice { kind: self.kind, host: self.host.clone(), allowed: false });
                *g.declines.entry(self.key.clone()).or_insert(0) += 1;
            }
            _ => {}
        }
        g.asking = None;
        drop(g);
        self.c.done.notify_all();
    }
}

impl NetConsent {
    pub fn new(ask: Box<dyn ConsentAsk>, gap: Duration) -> NetConsent {
        NetConsent { ask, inner: Mutex::new(Inner::default()), done: Condvar::new(), gap }
    }

    /// Fails closed.
    pub fn closed() -> NetConsent {
        NetConsent::new(Box::new(NoDialog), GAP)
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Ok only when the person allowed this service in this run of Tally, now or earlier. Call after the
    /// allow-list check, with the origin (scheme, host, port) of the allow-listed address, and before any connection.
    pub fn check(&self, kind: Kind, scheme: &str, host: &str, port: u16) -> Result<(), String> {
        let (key, host) = key_of(kind, scheme, host, port).ok_or("seal-net-not-allowed")?;
        let mut g = self.lock();
        loop {
            if let Some(c) = g.choices.get(&key) {
                return if c.allowed { Ok(()) } else { Err("seal-net-declined".into()) };
            }
            match &g.asking {
                None => break,
                Some(k) if *k == key => {
                    if g.waiting >= MAX_WAITING {
                        return Err("seal-net-consent-busy".into());
                    }
                    g.waiting += 1;
                    g = self.done.wait(g).unwrap_or_else(|e| e.into_inner());
                    g.waiting -= 1;
                }
                Some(_) => return Err("seal-net-consent-busy".into()),
            }
        }
        let n = g.declines.get(&key).copied().unwrap_or(0).min(16);
        let gap = if n == 0 { self.gap } else { (self.gap * 2u32.pow(n - 1)).min(MAX_GAP.max(self.gap)) };
        if g.last_asked.get(&key).is_some_and(|t| t.elapsed() < gap) {
            return Err("seal-net-consent-later".into());
        }
        g.asking = Some(key.clone());
        g.last_asked.insert(key.clone(), Instant::now());
        drop(g);
        let prompt = prompt_for(kind, &host, scheme.eq_ignore_ascii_case("https"));
        let mut asking = Asking { c: self, key, kind, host, answer: None };
        let answer = self.ask.ask(&prompt);
        asking.answer = Some(answer);
        drop(asking);
        match answer {
            Answer::Allowed => Ok(()),
            Answer::Declined => Err("seal-net-declined".into()),
            Answer::Unavailable => Err("seal-net-consent-unavailable".into()),
        }
    }

    /// Every remembered answer, by key.
    pub fn list(&self) -> Vec<ConsentEntry> {
        let g = self.lock();
        let mut v: Vec<_> = g
            .choices
            .iter()
            .map(|(k, c)| ConsentEntry { key: k.clone(), kind: c.kind, host: c.host.clone(), allowed: c.allowed })
            .collect();
        v.sort_by(|a, b| a.key.cmp(&b.key));
        v
    }

    /// Forget one answer (`Some(key)`) or all (`None`); the next call asks again. Only ever removes permission.
    pub fn revoke(&self, key: Option<&str>) {
        let mut g = self.lock();
        match key {
            Some(k) => {
                g.choices.remove(k);
            }
            None => g.choices.clear(),
        }
    }
}

/// The app's consent, registered with `.manage()` in lib.rs.
pub struct NetConsentState(pub Arc<NetConsent>);

/// The system's own dialog, over the main window.
pub struct NativeAsk(pub tauri::AppHandle);
impl ConsentAsk for NativeAsk {
    fn ask(&self, p: &Prompt) -> Answer {
        use tauri::Manager;
        use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
        let Some(w) = self.0.get_webview_window("main") else { return Answer::Unavailable };
        let yes = self
            .0
            .dialog()
            .message(p.message.clone())
            .title(p.title.clone())
            .kind(MessageDialogKind::Info)
            .parent(&w)
            .buttons(MessageDialogButtons::OkCancelCustom(p.allow.clone(), p.deny.clone()))
            .blocking_show();
        if yes { Answer::Allowed } else { Answer::Declined }
    }
}

impl NetConsentState {
    pub fn native(app: tauri::AppHandle) -> NetConsentState {
        NetConsentState(Arc::new(NetConsent::new(Box::new(NativeAsk(app)), GAP)))
    }
}

/// The app's consent, or one that refuses every call when none was registered.
pub(crate) fn of(app: &tauri::AppHandle) -> Arc<NetConsent> {
    use tauri::Manager;
    app.try_state::<NetConsentState>().map(|s| s.0.clone()).unwrap_or_else(|| Arc::new(NetConsent::closed()))
}

/// The remembered answers, for Settings.
#[tauri::command]
pub fn seal_net_consents(app: tauri::AppHandle) -> Vec<ConsentEntry> {
    of(&app).list()
}

/// Forget one remembered answer (its `key` from `seal_net_consents`) or, with no key, all of them.
#[tauri::command]
pub fn seal_net_revoke(app: tauri::AppHandle, key: Option<String>) {
    of(&app).revoke(key.as_deref())
}

/// The test double: answers from a script (the last answer repeats), counts the dialogs and keeps their words.
#[cfg(test)]
pub(crate) struct Script {
    pub answers: Mutex<Vec<Answer>>,
    pub asked: Arc<Mutex<Vec<Prompt>>>,
    pub wait: Duration,
}

#[cfg(test)]
impl Script {
    pub fn new(answers: Vec<Answer>) -> Script {
        Script { answers: Mutex::new(answers), asked: Arc::new(Mutex::new(vec![])), wait: Duration::ZERO }
    }
    pub fn allow() -> Script {
        Script::new(vec![Answer::Allowed])
    }
}

#[cfg(test)]
impl ConsentAsk for Script {
    fn ask(&self, p: &Prompt) -> Answer {
        self.asked.lock().unwrap().push(p.clone());
        std::thread::sleep(self.wait);
        let mut a = self.answers.lock().unwrap();
        if a.len() > 1 { a.remove(0) } else { a[0] }
    }
}

#[cfg(test)]
#[path = "net_consent_tests.rs"]
mod tests;
