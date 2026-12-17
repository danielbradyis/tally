//! The presence check: immediately before each `seal` and each `meaning` signature, Rust asks the operating system
//! to confirm the person is at the computer (tally/seal/NOTES.md S1 addition, S6 addition; tally/audit/NOTES.md A2;
//! TA-SH-11). Windows: `UserConsentVerifier` (Windows Hello, PIN or password). macOS: LocalAuthentication (Touch ID
//! or the account password). Linux: polkit `CheckAuthorization` on the system bus for the action below, whose
//! `allow_active` is `auth_self` (never a `_keep` form, so nothing is cached and every signature asks again).
//!
//! It is a gate in Rust, not a cryptographic binding: any program running as the same user can read the key store.
//! Only the outcome and its words reach the page. Never a silent pass: every path that is not a clear yes from the
//! operating system is a refusal.
//!
//! Copyright (c) 2026 Daniel Brady. MIT License.

use super::{SealError, err};

/// The polkit action Tally's .deb and .rpm install in `/usr/share/polkit-1/actions/`
/// (`tally/src-tauri/polkit/io.github.danielbradyis.oscail.tally.sign.policy`).
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub const ACTION: &str = "io.github.danielbradyis.oscail.tally.sign";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub enum PresenceOutcome {
    /// The operating system confirmed the person: sign.
    Confirmed,
    /// The person dismissed the dialog, or no answer came within the time limit.
    Cancelled,
    /// The system refused (a wrong password, a session that is not active, an administrator's rule).
    Failed,
    /// Linux: polkit could ask but this session has no authentication agent (SSH, a desktop without one).
    NoAgent,
    /// Linux: the polkit action is not registered (a copy not installed from its package).
    NotInstalled,
    /// The check could not run at all (no system bus, no polkit, Windows Hello not set up, any system error).
    Unavailable,
    /// Linux: Tally runs as root (effective user id 0), which polkit authorises for every action without asking.
    Root,
    /// A check is already open; a second request is refused at once, never queued.
    Busy,
}

/// One implementation per operating system, and a test double. `meaning` is a short English phrase for the
/// system's own dialog where the system lets Tally word it (Windows, macOS).
pub trait PresenceCheck: Send + Sync {
    fn confirm(&self, meaning: &str) -> PresenceOutcome;
}

/// The worded refusal for every outcome other than `Confirmed` (S1). `None` for `Confirmed`.
pub fn refusal(outcome: PresenceOutcome) -> Option<SealError> {
    use PresenceOutcome::*;
    let (code, message) = match outcome {
        Confirmed => return None,
        Cancelled => ("seal-presence-cancelled", "Signing cancelled. Nothing was signed."),
        NoAgent => (
            "seal-presence-no-agent",
            "Tally cannot ask for your password here, because this session has no authentication agent. Sign in to a desktop session to seal or sign.",
        ),
        Failed => ("seal-presence-failed", FAILED_WORDS),
        NotInstalled => (
            "seal-presence-not-installed",
            "This copy of Tally was not installed from its package, so it cannot check that you are present. Install Tally's .deb or .rpm package to seal or sign.",
        ),
        Unavailable => ("seal-presence-unavailable", UNAVAILABLE_WORDS),
        Root => (
            "seal-presence-root",
            "Tally does not seal or sign as the administrator (root) account. Run Tally as yourself. Nothing was signed.",
        ),
        Busy => ("seal-presence-busy", BUSY_WORDS),
    };
    Some(err(code, message))
}

/// The one set of busy words, for the command layer's lock and the check's own guard alike (S1).
pub const BUSY_WORDS: &str = "Tally is already asking you to confirm a signature. Answer that first. Nothing was signed.";

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
const FAILED_WORDS: &str = "The system did not confirm that you are present, so nothing was signed. Tally can check this only in an active desktop session, with your account password.";
#[cfg(not(any(target_os = "windows", target_os = "macos")))]
const UNAVAILABLE_WORDS: &str = "Tally cannot reach the system's sign-in check (polkit), so it cannot check that you are present. Nothing was signed.";
#[cfg(target_os = "windows")]
const FAILED_WORDS: &str = "Windows did not confirm that you are present, so nothing was signed.";
#[cfg(target_os = "windows")]
const UNAVAILABLE_WORDS: &str = "Windows cannot check that you are present, because Windows Hello (a PIN, fingerprint or face) is not set up or is turned off. Set it up in Windows Settings to seal or sign. Nothing was signed.";
#[cfg(target_os = "macos")]
const FAILED_WORDS: &str = "macOS did not confirm that you are present, so nothing was signed.";
#[cfg(target_os = "macos")]
const UNAVAILABLE_WORDS: &str = "This Mac cannot check that you are present, because it has no account password or Touch ID to ask for. Nothing was signed.";

/// The check this computer uses. Linux: polkit. Windows: Windows Hello. macOS: LocalAuthentication. Any other
/// system: always `Unavailable`, so nothing with meaning is ever signed there.
pub fn native() -> Box<dyn PresenceCheck> {
    #[cfg(target_os = "linux")]
    return Box::new(linux::Polkit::new(linux::ZbusPolkit::default(), linux::TIME_LIMIT));
    #[cfg(target_os = "windows")]
    return Box::new(windows_hello::WindowsHello);
    #[cfg(target_os = "macos")]
    return Box::new(mac::LocalAuth);
    #[cfg(not(any(target_os = "linux", target_os = "windows", target_os = "macos")))]
    return Box::new(Never);
}

#[cfg(not(any(target_os = "linux", target_os = "windows", target_os = "macos")))]
struct Never;
#[cfg(not(any(target_os = "linux", target_os = "windows", target_os = "macos")))]
impl PresenceCheck for Never {
    fn confirm(&self, _: &str) -> PresenceOutcome {
        PresenceOutcome::Unavailable
    }
}

/* ---------- Linux: polkit over the system bus ---------- */

#[cfg(any(target_os = "linux", test))]
pub mod linux {
    use super::{ACTION, PresenceCheck, PresenceOutcome};
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::sync::{Arc, mpsc};
    use std::time::Duration;

    /// After this long Tally cancels the check; the outcome is `Cancelled` whatever the bus then replies (S1).
    pub const TIME_LIMIT: Duration = Duration::from_secs(120);

    /// What `CheckAuthorization` replied, reduced to what the mapping needs.
    #[derive(Debug, Clone, Copy, PartialEq, Eq)]
    pub struct Reply {
        pub authorised: bool,
        pub challenge: bool,
        /// `polkit.dismissed` present and not empty in the details.
        pub dismissed: bool,
    }

    /// The bus, behind a trait so the tests use a fake one. Every method blocks the calling thread and is safe to call
    /// from any thread; `Err(())` is any D-Bus error (no system bus, no polkit, a refused call).
    pub trait PolkitBus: Send + Sync + 'static {
        /// `EnumerateActions` holds `action`.
        fn registered(&self, action: &str) -> Result<bool, ()>;
        /// `CheckAuthorization` for this process's own system bus name, with AllowUserInteraction.
        fn check(&self, action: &str, cancel_id: &str) -> Result<Reply, ()>;
        /// `CancelCheckAuthorization`.
        fn cancel(&self, cancel_id: &str);
    }

    /// The reply mapping (S1).
    pub fn outcome_of(reply: Result<Reply, ()>) -> PresenceOutcome {
        match reply {
            Err(()) => PresenceOutcome::Unavailable,
            Ok(r) if r.authorised => PresenceOutcome::Confirmed,
            Ok(r) if r.dismissed => PresenceOutcome::Cancelled,
            Ok(r) if r.challenge => PresenceOutcome::NoAgent,
            Ok(_) => PresenceOutcome::Failed,
        }
    }

    pub struct Polkit<B: PolkitBus> {
        bus: Arc<B>,
        limit: Duration,
        open: AtomicBool,
        counter: AtomicU64,
        /// This process's effective user id, read before every check (a test passes its own).
        euid: fn() -> u32,
    }

    /// The effective user id from the C library std already links (`uid_t` is 32 bits on Linux).
    #[cfg(target_os = "linux")]
    pub fn effective_uid() -> u32 {
        unsafe extern "C" {
            fn geteuid() -> u32;
        }
        // SAFETY: geteuid takes no arguments, cannot fail and touches no memory of ours.
        unsafe { geteuid() }
    }

    impl<B: PolkitBus> Polkit<B> {
        /// The only production constructor: always the real effective user id.
        #[cfg(target_os = "linux")]
        pub fn new(bus: B, limit: Duration) -> Self {
            Polkit { bus: Arc::new(bus), limit, open: AtomicBool::new(false), counter: AtomicU64::new(0), euid: effective_uid }
        }

        /// Tests only: a chosen effective user id.
        #[cfg(test)]
        pub fn with_euid(bus: B, limit: Duration, euid: fn() -> u32) -> Self {
            Polkit { bus: Arc::new(bus), limit, open: AtomicBool::new(false), counter: AtomicU64::new(0), euid }
        }

        fn run(&self) -> PresenceOutcome {
            // Root first, before the bus is touched: polkit authorises uid 0 for every action without asking (S1).
            if (self.euid)() == 0 {
                return PresenceOutcome::Root;
            }
            match self.bus.registered(ACTION) {
                Ok(true) => {}
                Ok(false) => return PresenceOutcome::NotInstalled,
                Err(()) => return PresenceOutcome::Unavailable,
            }
            let id = format!("tally-{}-{}", std::process::id(), self.counter.fetch_add(1, Ordering::SeqCst));
            let (tx, rx) = mpsc::channel();
            let bus = Arc::clone(&self.bus);
            let check_id = id.clone();
            let spawned = std::thread::Builder::new().name("tally-presence".into()).spawn(move || {
                // A reply after the deadline goes to a dropped receiver and is discarded: it signs nothing.
                let _ = tx.send(bus.check(ACTION, &check_id));
            });
            if spawned.is_err() {
                return PresenceOutcome::Unavailable;
            }
            match rx.recv_timeout(self.limit) {
                Ok(reply) => outcome_of(reply),
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    self.bus.cancel(&id);
                    PresenceOutcome::Cancelled
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => PresenceOutcome::Unavailable,
            }
        }
    }

    impl<B: PolkitBus> PresenceCheck for Polkit<B> {
        /// `meaning` is not sent: polkit refuses `details` from a caller that is neither root nor the action's owner,
        /// so the dialog shows the policy file's fixed message and the page shows what is being signed.
        fn confirm(&self, _meaning: &str) -> PresenceOutcome {
            // Only one check at a time; a second request while one is open is refused, never queued.
            if self.open.swap(true, Ordering::SeqCst) {
                return PresenceOutcome::Busy;
            }
            // Released on every exit, a panic included, so one failed check never leaves the rest refused.
            struct Release<'a>(&'a AtomicBool);
            impl Drop for Release<'_> {
                fn drop(&mut self) {
                    self.0.store(false, Ordering::SeqCst);
                }
            }
            let _release = Release(&self.open);
            self.run()
        }
    }

    /// The subject polkit checks: this process's own unique name on the system bus, never a bare pid (a pid can be
    /// reused by another process before polkit looks it up).
    #[cfg(target_os = "linux")]
    pub fn subject_for(unique_name: &str) -> Result<zbus_polkit::policykit1::Subject, ()> {
        let msg = zbus::Message::method_call("/", "CheckAuthorization")
            .sender(unique_name)
            .build(&())
            .map_err(|_| ())?;
        zbus_polkit::policykit1::Subject::new_for_message_header(&msg.header()).map_err(|_| ())
    }

    /// The real system bus. One connection for the life of the process (so `CancelCheckAuthorization` comes from the
    /// same caller as `CheckAuthorization`), made on first use and dropped after any error.
    #[cfg(target_os = "linux")]
    #[derive(Default)]
    pub struct ZbusPolkit {
        conn: std::sync::Mutex<Option<zbus::Connection>>,
    }

    #[cfg(target_os = "linux")]
    impl ZbusPolkit {
        /// Runs `f` on a fresh thread with zbus's own runtime: the caller may be on Tauri's async runtime, where
        /// blocking on another runtime is not allowed.
        fn on_thread<T: Send + 'static>(
            &self,
            limit: std::time::Duration,
            f: impl FnOnce(zbus::Connection) -> std::pin::Pin<Box<dyn std::future::Future<Output = zbus::Result<T>> + Send>>
            + Send
            + 'static,
        ) -> Result<T, ()> {
            let conn = {
                let mut held = self.conn.lock().map_err(|_| ())?;
                if held.is_none() {
                    let (tx, rx) = std::sync::mpsc::channel();
                    std::thread::spawn(move || {
                        let _ = tx.send(zruntime::block_on(zbus::Connection::system()));
                    });
                    *held = Some(rx.recv_timeout(BUS_LIMIT).map_err(|_| ())?.map_err(|_| ())?);
                }
                held.clone().ok_or(())?
            };
            let (tx, rx) = std::sync::mpsc::channel();
            std::thread::spawn(move || {
                let _ = tx.send(zruntime::block_on(f(conn)));
            });
            // Bounded: a hung bus never holds the seal lock for ever. `check` is bounded by its caller instead.
            let result = rx.recv_timeout(limit).map_err(|_| ())?;
            // Drop the connection only when the bus itself failed, not when polkit answered with an error (a
            // cancelled check), so a later check's cancel still comes from the same caller.
            if let Err(e) = &result
                && !matches!(e, zbus::Error::MethodError(..) | zbus::Error::FDO(_))
                && let Ok(mut held) = self.conn.lock()
            {
                *held = None;
            }
            result.map_err(|_| ())
        }
    }

    /// The longest Tally waits for the bus on anything but the check itself.
    #[cfg(target_os = "linux")]
    const BUS_LIMIT: Duration = Duration::from_secs(10);

    #[cfg(target_os = "linux")]
    impl PolkitBus for ZbusPolkit {
        fn registered(&self, action: &str) -> Result<bool, ()> {
            let action = action.to_string();
            self.on_thread(BUS_LIMIT, move |conn| {
                Box::pin(async move {
                    let authority = zbus_polkit::policykit1::AuthorityProxy::new(&conn).await?;
                    let actions = authority.enumerate_actions("").await?;
                    Ok(actions.iter().any(|a| a.action_id == action))
                })
            })
        }

        fn check(&self, action: &str, cancel_id: &str) -> Result<Reply, ()> {
            let (action, cancel_id) = (action.to_string(), cancel_id.to_string());
            // The caller's own time limit cancels it; this bound only keeps the thread from waiting for ever.
            self.on_thread(TIME_LIMIT + BUS_LIMIT, move |conn| {
                Box::pin(async move {
                    let name = conn.unique_name().map(|n| n.to_string()).ok_or(zbus::Error::NameTaken)?;
                    let subject = subject_for(&name).map_err(|_| zbus::Error::NameTaken)?;
                    let authority = zbus_polkit::policykit1::AuthorityProxy::new(&conn).await?;
                    let details = std::collections::HashMap::new();
                    let flags = zbus_polkit::policykit1::CheckAuthorizationFlags::ALLOW_USER_INTERACTION;
                    let r = authority.check_authorization(&subject, &action, &details, flags, &cancel_id).await?;
                    Ok(Reply {
                        authorised: r.is_authorized,
                        challenge: r.is_challenge,
                        dismissed: r.details.get("polkit.dismissed").is_some_and(|v| !v.is_empty()),
                    })
                })
            })
        }

        fn cancel(&self, cancel_id: &str) {
            let cancel_id = cancel_id.to_string();
            let _ = self.on_thread(BUS_LIMIT, move |conn| {
                Box::pin(async move {
                    let authority = zbus_polkit::policykit1::AuthorityProxy::new(&conn).await?;
                    authority.cancel_check_authorization(&cancel_id).await
                })
            });
        }
    }
}

/* ---------- Windows: Windows Hello (UserConsentVerifier). Compile-checked only; hand-tested on Daniel's PC. ---------- */

#[cfg(target_os = "windows")]
mod windows_hello {
    use super::{PresenceCheck, PresenceOutcome};
    use windows::Security::Credentials::UI::{
        UserConsentVerificationResult, UserConsentVerifier, UserConsentVerifierAvailability,
    };
    use windows::Win32::System::WinRT::IUserConsentVerifierInterop;
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    use windows::core::{HSTRING, factory};
    use windows_future::IAsyncOperation;

    pub struct WindowsHello;

    fn ask(meaning: &str) -> windows::core::Result<PresenceOutcome> {
        let available = UserConsentVerifier::CheckAvailabilityAsync()?.join()?;
        if available != UserConsentVerifierAvailability::Available {
            return Ok(if available == UserConsentVerifierAvailability::DeviceBusy {
                PresenceOutcome::Failed
            } else {
                PresenceOutcome::Unavailable
            });
        }
        // A desktop app must name its window, or the dialog can open behind it.
        let interop: IUserConsentVerifierInterop = factory::<UserConsentVerifier, IUserConsentVerifierInterop>()?;
        let window = unsafe { GetForegroundWindow() };
        let op: IAsyncOperation<UserConsentVerificationResult> =
            unsafe { interop.RequestVerificationForWindowAsync(window, &HSTRING::from(meaning))? };
        Ok(match op.join()? {
            UserConsentVerificationResult::Verified => PresenceOutcome::Confirmed,
            UserConsentVerificationResult::Canceled => PresenceOutcome::Cancelled,
            UserConsentVerificationResult::DeviceNotPresent
            | UserConsentVerificationResult::NotConfiguredForUser
            | UserConsentVerificationResult::DisabledByPolicy => PresenceOutcome::Unavailable,
            _ => PresenceOutcome::Failed,
        })
    }

    impl PresenceCheck for WindowsHello {
        fn confirm(&self, meaning: &str) -> PresenceOutcome {
            // Its own thread: the WinRT wait must not block Tauri's async runtime or the window's thread.
            // The same 120-second limit as Linux: after it the outcome is `Cancelled` and a late yes is discarded.
            let meaning = meaning.to_string();
            let (tx, rx) = std::sync::mpsc::channel();
            std::thread::spawn(move || {
                let _ = tx.send(ask(&meaning).unwrap_or(PresenceOutcome::Unavailable));
            });
            match rx.recv_timeout(std::time::Duration::from_secs(120)) {
                Ok(o) => o,
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => PresenceOutcome::Cancelled,
                Err(_) => PresenceOutcome::Unavailable,
            }
        }
    }
}

/* ---------- macOS: LocalAuthentication. Compile-checked only; hand-tested on a Mac. ---------- */

#[cfg(target_os = "macos")]
mod mac {
    use super::{PresenceCheck, PresenceOutcome};
    use block2::RcBlock;
    use objc2::runtime::Bool;
    use objc2_foundation::{NSError, NSString};
    use objc2_local_authentication::{LAContext, LAError, LAPolicy};
    use std::sync::mpsc;
    use std::time::Duration;

    pub struct LocalAuth;

    /// The same limit as Linux: after it the outcome is `Cancelled` and a late yes is discarded.
    const TIME_LIMIT: Duration = Duration::from_secs(120);

    impl PresenceCheck for LocalAuth {
        fn confirm(&self, meaning: &str) -> PresenceOutcome {
            // DeviceOwnerAuthentication: Touch ID, a paired watch or the account password.
            let policy = LAPolicy::DeviceOwnerAuthentication;
            let context = unsafe { LAContext::new() };
            if unsafe { context.canEvaluatePolicy_error(policy) }.is_err() {
                return PresenceOutcome::Unavailable;
            }
            let (tx, rx) = mpsc::channel();
            let reply = RcBlock::new(move |ok: Bool, error: *mut NSError| {
                let outcome = if ok.as_bool() {
                    PresenceOutcome::Confirmed
                } else {
                    match unsafe { error.as_ref() }.map(|e| e.code()) {
                        Some(c) if c == LAError::UserCancel.0 || c == LAError::SystemCancel.0 || c == LAError::AppCancel.0 => {
                            PresenceOutcome::Cancelled
                        }
                        Some(c) if c == LAError::PasscodeNotSet.0 || c == LAError::NotInteractive.0 => PresenceOutcome::Unavailable,
                        _ => PresenceOutcome::Failed,
                    }
                };
                let _ = tx.send(outcome);
            });
            unsafe { context.evaluatePolicy_localizedReason_reply(policy, &NSString::from_str(meaning), &reply) };
            match rx.recv_timeout(TIME_LIMIT) {
                Ok(o) => o,
                Err(_) => {
                    unsafe { context.invalidate() };
                    PresenceOutcome::Cancelled
                }
            }
        }
    }
}

#[cfg(test)]
#[path = "presence_tests.rs"]
mod tests;
