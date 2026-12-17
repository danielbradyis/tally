# Seal identity specification (19 November 2026)
Specification only; nothing here is built. Daniel, 19 November 2026: "Yes, key per person". Evidence and options:
`tally/docs/research/2026-11-19 Seal best practice.md`. Timestamps: the 10 November decision (Sectigo qualified first,
then BOSA, DigiCert, FreeTSA; `tally/docs/research/2026-11-10 timestamps/REPORT.md`). Replaces the one-code-per-installation
reading of "every user has their own seal" (STATE.md, 18 November); the installation code stays in the record only to
keep record IDs unique (since the second set of 19 November, V15: a per-seal random stand-in in the signed
record, the code itself only on this computer). Two subagents (one round, agreed): the identity fields live in `tally/seal` as tally-seal
version 3, Rust only signs, and the browser verifier always uses `@noble/ed25519` (`pipeline/tally-v1/QUESTIONS.md`, 19 November).

**Common rules.** Dates are UTC days (`YYYY-MM-DD`). "Plus two years" is the same month and day two years on; 29 February
becomes 28 February. A key may sign seals on days up to and including `expires`; the 90-day grace (S3) is the 90 days
after `expires`, inclusive. Every name (`owner`, `signer`, `label`) is stored in Unicode NFC, at most 200 UTF-16 units (a label 100, as Rust counts); Tally normalises it before
signing and the verifier refuses a name that is not NFC (code `name-not-nfc`). Every signed object carries
`"alg": "Ed25519"` and its own `"domain"` (S5, S6), both inside the signed bytes. "Canonical bytes" means RFC 8785
bytes from `tally/seal`'s `canonicalBytes`.

**S1. Key creation (Rust, `tally/src-tauri`).** On the first seal, Tally asks for a name (free text; initials are
fine; it is stored in every seal and key list and becomes public if the person deposits a seal) and an optional label for
the computer ("lab PC"). Rust makes an Ed25519 key from the operating system's random source (`getrandom`) and stores the
32-byte seed and its creation date in the OS key store through `keyring` (Windows Credential Manager, macOS Keychain,
Linux Secret Service), service `io.github.danielbradyis.oscail.tally.seal`, account `current` (a fixed name, because a
key store cannot be listed). On rotation the old key moves to account `previous` until its grace ends. A non-secret
pointer file in Tally's app data folder (`seal-key.json`: key ID, public key, creation date, and the person's current
key list) lets `seal_key_status` answer without opening the key store; if the pointer and the stored key disagree,
Tally refuses to seal and says "Tally's record of your key does not match the key on this computer." The seed never
leaves Rust, never reaches the page, never goes in a file, and is wiped from memory after use (`zeroize`). The key
belongs to the operating system user account: the screen says "Anyone who signs in to this computer as you can seal as
you." The key ID is `ed25519:` plus the first 16 bytes of SHA-256 of the 32-byte public key, as 32 lowercase hex
characters; screens show it in groups of four. If no key store is available (for example Linux without a desktop
session), Tally does not seal and says "This computer has no unlocked key store, so Tally cannot keep a signing key
here. Sign in to a desktop session and try again." In the same step Rust makes the first add event (S2) and the
revocation note (S4), and Tally asks the person to save the note somewhere safe (a save dialog; rule 6, the file is
the one they choose).


**S1, addition for the audit trail (decided by agents 19 November; Daniel to check (Waiting file: `tally/docs/2026-11-12 Waiting for Daniel.md`); from `tally/audit/NOTES.md` A2 and A5; TA-SH-11).** The same key also signs trail entries (kind `entry`) and signatures with meaning (kind `meaning`), S6; the key is made on a first entry as on a first seal. **Presence check:** immediately before each `seal`, `meaning`, `keylist`, `revoke` and `join` signature (`join_request` too), before a key is made (`seal_key_create`, after its name checks) or a key rotation makes its new key, and before an imported key list is kept (`seal_key_import_list`, after the list's checks), Rust asks the operating system to confirm the person is present (Windows `UserConsentVerifier`: Windows Hello, PIN or password; macOS LocalAuthentication: Touch ID or the account password; Linux polkit, below). Cancelled, failed or unavailable: nothing is signed and nothing applied. There is no "remember me". On Linux the presence check is polkit (decided by agents 19 November, two independent security agents agreeing; Daniel to check; `pipeline/tally-v1/QUESTIONS.md`). Tally's .deb and .rpm install one action, `io.github.danielbradyis.oscail.tally.sign`, in `/usr/share/polkit-1/actions/`, with defaults `allow_any` no, `allow_inactive` no, `allow_active` `auth_self` (never a `_keep` form, so nothing is cached), and the packages depend on polkit (.deb `polkitd | policykit-1`, .rpm `polkit`). The policy file's own message is what the password dialog shows: "Tally needs your password to confirm that you are signing." Before each signature Rust refuses if it runs as root (effective user id 0: polkit authorises root for every action without asking, a silent pass) with "Tally does not seal or sign as the administrator (root) account. Run Tally as yourself. Nothing was signed."; then checks the action is registered (`EnumerateActions`: absent, `NotInstalled`, even if the bus would authorise; an error, `Unavailable`), then calls `CheckAuthorization` on the system bus (`zbus_polkit`) with subject Tally's own unique system bus name (never a bare pid, which another process could take over), the flag AllowUserInteraction, empty details, and a cancellation id. The meaning is not sent: polkit refuses details from a caller that is neither root nor the action's owner, so the dialog cannot say what is being signed; Tally's own window says it while the dialog is open. Connecting to the bus and `EnumerateActions` wait at most 10 seconds each (then `Unavailable`), and `CancelCheckAuthorization` at most 10 seconds; after 120 seconds it calls `CancelCheckAuthorization` and the outcome is `Cancelled` whatever the bus then replies (a late authorisation is discarded and signs nothing); only one presence check runs at a time, and a second request while one is open is refused at once with "Tally is already asking you to confirm a signature. Answer that first. Nothing was signed." (`seal-presence-busy`), never queued; a trail entry waits for the same lock while the dialog is open, at most about 130 seconds. The page receives only the outcome and its words. The desktop's own authentication agent (built into GNOME and KDE; shipped by the other common desktops) asks for the person's account password, or a fingerprint where the computer's PAM allows it; Tally draws no dialog and never sees the password. Then the reply, tested in this order: authorised, sign (`Confirmed`); `polkit.dismissed` present and not empty, or the timeout (`Cancelled`): "Signing cancelled. Nothing was signed."; not authorised with `is_challenge` (`NoAgent`; a local desktop session with no authentication agent running): "Tally cannot ask for your password here, because this session has no authentication agent. Sign in to a desktop session to seal or sign."; any other refusal (`Failed`; a wrong password, a session that is not local and active, such as SSH or a user switched away from, where polkit applies `allow_any` no without a challenge, or an administrator's rule): "The system did not confirm that you are present, so nothing was signed. Tally can check this only in an active desktop session, with your account password."; action not registered (`NotInstalled`; a copy not installed from its package, AppImage or Flatpak): "This copy of Tally was not installed from its package, so it cannot check that you are present. Install Tally's .deb or .rpm package to seal or sign."; no system bus, no polkit or any D-Bus error (`Unavailable`): "Tally cannot reach the system's sign-in check (polkit), so it cannot check that you are present. Nothing was signed." Never a silent pass: nothing is sealed or signed without `Confirmed`, and every other outcome signs nothing, applies nothing and changes no state. Stated to the person (TA-SH-9): an administrator's polkit rule or a passwordless account can also let a signature through without a prompt, and Tally cannot tell; the check asks for the password only, the user id coming from the login session. **Hand test on a real Linux desktop** (a person at the machine, or a virtual machine with a desktop; once on GNOME, Ubuntu 24.04 LTS, and once on KDE Plasma, Fedora KDE; after a build with the polkit code): install the .deb or .rpm; `pkaction --action-id io.github.danielbradyis.oscail.tally.sign --verbose` lists the action with implicit active `auth_self`; seal a file: the desktop's password dialog opens with the policy message, and the right password seals it; seal again: the dialog asks again (nothing cached); press Cancel: "Signing cancelled. Nothing was signed."; leave the dialog over 2 minutes: the same words and the dialog closes; a wrong password: the dialog says so and asks again (KDE stops after a few tries: the `Failed` words; GNOME asks until Cancel: the `Cancelled` words; where pam_faillock is on, 3 failures can lock the account, so use a test account); then, for `Failed` on both desktops, a test rule `/etc/polkit-1/rules.d/10-tally-test.rules` returning `polkit.Result.NO` for the action (deleted afterwards): the `Failed` words; run Tally as root (`sudo -E`): the root words, never a seal; a signature with meaning asks the same way, and data entry never asks; remove the package, check `pkaction --action-id io.github.danielbradyis.oscail.tally.sign` reports no such action, then run the AppImage: the `NotInstalled` words (reinstall afterwards); with polkit stopped and masked (`sudo systemctl mask --now polkit`, unmasked afterwards): the `Unavailable` words; over `ssh -X` from another computer: the `Failed` words, never a seal; then, in that SSH session, run `pkttyagent --process <Tally's pid>` and seal again: expected the `Failed` words, and a password prompt in the terminal that seals is a defect to report; on a local desktop with its agent stopped: the `NoAgent` words. Each refusal leaves no seal file and no trail entry. Report each step's words, and whether the dialog opened behind Tally's window. FIDO2 security keys are a later opt-in option (S9). The check sits behind one Rust trait, `PresenceCheck` (`confirm(meaning) -> PresenceOutcome`: `Confirmed`, `Cancelled`, `Failed`, `NoAgent`, `NotInstalled`, `Unavailable`, `Root` (`seal-presence-root`: running as root is refused before the check), `Busy` (`seal-presence-busy`)), one implementation per system and a test double. The check is a gate in Rust, not a cryptographic binding (any program running as the same user can read the key store; the screen sentence above already says who can seal as the person). **No key store:** a project opens read-only (every screen read, checked and exported, no entry written) and Tally says "This computer has no unlocked key store, so Tally cannot sign your changes. Sign in to a desktop session to enter data." No passphrase key file is made; it stays a later option for seal and trail together (`tally/audit/NOTES.md` A5).
**S2. Several computers: the signed key list.** A key list is `{ "format": "tally-keys", "version": 1,
"listId": <key ID of the first key>, "owner": <name>, "events": [...] }`; the header is exactly the first four fields.
Each event is `{ "alg": "Ed25519", "domain": "oscail-tally-keylist-v1", "type": "add" | "revoke", "key": <public key,
base64>, "keyId", "date", "label" (add only; may be ""), "expires" (add only), "reason" (revoke only: "lost",
"replaced" or "unspecified"), "proof" (add only: see joining), "note" (revoke only: the revocation note, or null),
"prev", "by", "sig", "stamp" }`.
- The **event core** is the event without `sig` and `stamp`. `sig` is the signature of key `by` over the core (S6).
- `prev` is the SHA-256 hex of the previous event's core canonical bytes; for the first event, of the header's canonical
  bytes. Stamps are therefore outside the chain: stamping an event later never changes a hash.
- `stamp` is an RFC 3161 token, base64, or null. Its imprint is SHA-512 of the canonical bytes of the core plus `sig`
  (the event without `stamp`), so the stamp dates the signature. Stamped when online and the person agrees; an
  unstamped event is dated by the person's clock only.
- The first event adds the first key, is signed by that key, and has `proof` null. Every later event is signed by a key
  already in the list, not revoked, and usable on the event's date (within `expires` for any event, or within the grace
  for add and revoke events).
- **Joining a second computer, with no server.** Tally on computer B makes key B and a join request
  `{ "alg", "domain": "oscail-tally-join-v1", "key", "keyId", "label", "date", "owner", "sig" }`, signed by key B over
  the request without `sig` (proof that B holds the key). The person carries it to computer A (USB stick or email to
  themselves). Tally on A checks the request and that `owner` equals the list's owner, then makes an add event for key B
  with the request, whole, as `proof`, and its own `prev`, `by` (key A) and `sig`. The add event's `key`, `keyId` and
`label` must equal the request's, and the request's `owner` the list's (checked in check 7). The person carries the new list back to
  B, which accepts it only if the chain verifies and contains key B. Until then B seals under a new list of its own,
  which a verifier shows as a separate signer.
- A **newer list continues** an older one when it has the same header and the older list's events, compared by core
  and `sig` (stamps ignored, since a stamp may be added later), as its first events.

**S3. Rotation.** A key signs seals for two years from its creation (`expires`). From 30 days before, Tally offers a new
key; the new key signs a join request and the old key signs the new key's add event with that request as `proof`,
exactly as for joining, so every added key after the first has a `proof`. After `expires`, Rust refuses to sign
seals with that key but still signs add and revoke events with it during the grace, so a late rotation keeps the list
joined. If no listed key is still usable, the person starts a new list, and the verifier shows the old and new lists as
separate signers. The public key stays in the list for checking old seals.

**S4. Revocation.** At creation Rust signs a revocation note for the new key: `{ "alg": "Ed25519", "domain":
"oscail-tally-revoke-v1", "format": "tally-key-revocation", "version": 1, "key", "keyId", "made", "reason":
"unspecified", "sig" }`, signed by that key itself over the note without `sig`. To use it, the person opens it in
Tally on any computer that holds a listed key: Tally adds a revoke event for that key, signed by the computer's own
listed key (`by`), with the note as `note`, and stamps it. On a computer with no listed key left (all lost), Tally
adds a revoke event signed by the revoked key's own note: `by` is the revoked key, `sig` is null and `note` carries the
proof; this is the only event where a key revokes itself, and only through its note. Such an event is covered by no
signature of its own, so its `date` is ignored: it takes effect only at its stamp time, an unstamped one counts as
undated (check 14), and it is exempt from the usable-key test in check 7. The stamp time is when the
revocation takes effect. A person who still has another listed key may also revoke without a note. A note for a key
that is not in the list is refused ("This note is for a key that is not in your key list."). A lost key never makes
past seals invalid: a seal whose RFC 3161 time is earlier than the revocation's stamp time still verifies. **Risk,
stated:** a note never expires and works for whoever holds it, so whoever holds it chooses when the key is withdrawn;
the screen says "Keep this note private. Anyone who has it can withdraw your key." Publishing a revocation (Zenodo or
elsewhere) is the person's choice; Tally sends nothing.

**S5. Algorithm field.** Every signed object (seal signature, event, join request, note) names its algorithm:
`"alg": "Ed25519"` (pure Ed25519, RFC 8032, not Ed25519ph). A verifier refuses any other value (no fallback, no
downgrade). A later post-quantum key (ML-DSA, FIPS 204) or a P-256 hardware key adds a new value and new domain labels;
it never reuses these.

**S6. Domain label.** Rust signs `label bytes, one 0x00 byte, payload bytes`, never bare payload bytes. Labels:
`oscail-tally-seal-v1` (a seal), `oscail-tally-keylist-v1` (an event), `oscail-tally-join-v1` (a join request),
`oscail-tally-revoke-v1` (a note). The page passes Rust a kind (`seal`, `keylist`, `join`, `revoke`) and the payload;
Rust chooses the label from the kind, checks that the payload's `domain` field equals it, and refuses otherwise, so the
page can never get a signature without one. Payloads are canonical bytes made by `tally/seal`, never by Rust: for a
seal, of `{ "format", "version", "alg", "domain", "key", "keyId", "signer", "id", "fingerprint", "keys" }`, where `keys`
is the SHA-256 hex of the embedded key list with every `stamp` set to null (stamps may be added later); for an event,
its core; for a join request or a note, the object without `sig`.


**S6, addition for the audit trail (decided by agents 19 November; Daniel to check (Waiting file: `tally/docs/2026-11-12 Waiting for Daniel.md`); from `tally/audit/NOTES.md` A2 and A5; TA-SH-10, TA-SH-11).** Two more kinds and labels: `entry` (`oscail-tally-audit-entry-v2`, a trail entry) and `meaning` (`oscail-tally-meaning-v1`, a signature with meaning: author, reviewed, approved, the lab check report). For `entry`, Rust also refuses a payload whose `alg` is not `Ed25519` or that does not parse as a version 2 entry, and signs only inside an open entry session (`entry_session_start`, ended by `entry_session_end`, closing the project, the inactivity lock or closing the window). The `meaning` payload is canonical bytes made by `tally/seal`, with `domain` equal to its label; its fields are defined with the signature task (TA-SH-11). A separate kind means an entry signature can never stand for a seal or a signature with meaning. Before every `seal`, `meaning`, `keylist`, `revoke` and `join` signature, before a key is made or rotated, and before an imported key list is kept, Rust runs the presence check of S1 (on Linux, polkit `auth_self`, asked again for each signature; engine review 29 November 2026, REPORT.md 1a: anything that changes who is trusted or the key itself asks; job seal-key-presence, 29 November 2026: making a key and importing a key list too). `entry` does not ask per entry: it signs only inside an entry session, and reopening a project in the same run asks the check (`SealState::start_session`); the first opening in a run does not.
**S7. New fields in the sealed file (tally-seal version 3).** Defined, written and read by `tally/seal`
(`record.mjs`); Rust only signs. The sealed file is standalone JSON, not an .oscail file; inside an .oscail project
it is carried by `shared/oscail-format` (rule 10) as an opaque module file, stored byte for byte, never re-serialised,
at `tally/seals/<id>.json`, media type `application/vnd.oscail.tally-seal+json`. Version 3 is
`{ format: "tally-seal", version: 3, id, record, fingerprint, signature, keys, stamp, statement }`; `record` and
`fingerprint` are unchanged from version 2 (long record ID).
- `signature`: `{ alg: "Ed25519", domain: "oscail-tally-seal-v1", key: <32 bytes, base64>, keyId, signer: <the name>,
  value: <64 bytes, base64> }`.
- `keys`: the signer's key list as it was at sealing, whole.
- `stamp`: as version 2, except the token's imprint is SHA-512 of the canonical bytes of
  `{ format, version, id, record, fingerprint, signature, keys }`, so the timestamp also dates the signature.
- `statement`: adds `signed-by-key` {keyId, signer} and `identity-not-checked`; it must still equal what the fields support.
Version 1 and 2 files keep verifying exactly as now, with "This seal was made before personal keys and names no signer."
Tally writes only version 3 once this is built. The exact-fields check and the repeated-field refusal apply at every level.

**S8. What the verifier checks, in order, and its words.** `verifyFile` and `checkFile` gain options `keyList` (a newer
key list) and `revocations` (notes) and never throw. Ed25519 checks use `@noble/ed25519` bundled in `tally/seal`, strict
RFC 8032 (non-canonical S and small-order keys refused). Each failure is a code with words in `words.json` through
`tr()`; an unknown code reads "not recognised". The same checks 1 to 3 run on every event, join request and note, with
the prefixes `event-`, `join-` and `note-` (same words, naming the key list or note).
| # | Check | Code | Words shown |
|---|---|---|---|
| 1 | `alg` is `Ed25519` | `sig-alg-unknown` | "This seal uses a signing method this verifier does not know ({alg}), so it cannot be checked." |
| 2 | `domain` is the label for its kind | `sig-domain-wrong` | "This signature was made for something other than a Tally seal." |
| 3 | key is 32 bytes and a valid point; keyId matches it; names are NFC | `sig-key-bad`, `name-not-nfc` | "The signer's key in this seal is damaged." / "A name in this seal is stored in an unusual form, so it cannot be compared safely." |
| 4 | signature verifies over S6 | `sig-invalid` | "The signature does not match this record: the record or the signature was changed after sealing." |
| 5 | the embedded key list (stamps nulled) has the SHA-256 that was signed | `keys-swapped` | "The key list in this seal is not the one that was signed." |
| 6 | `signer` equals the list's `owner` | `signer-not-owner` | "The name in this seal differs from the name on the signer's key list." |
| 7 | key list chain: header, every `prev`, every event and `proof` and `note` signature, every `by` listed and usable on the event's date | `keys-broken` | "The signer's key list has been changed or is damaged." |
| 8 | every event stamp, where present, verifies (as for seal stamps) and its imprint matches | `event-stamp-bad` | "A date on the signer's key list does not match its timestamp." |
| 9 | the signing key is in the list | `key-not-listed` | "The key that signed this seal is not in the signer's key list." |
| 10 | the given `keyList` continues the embedded one (S2) | `keys-fork` | "The key list you gave does not continue the one in this seal, so they cannot both be right." |
| 11 | the key was within its two years at the seal's stamp time | `key-expired` | "The key was past its two-year limit when this seal was made." |
| 12 | no stamp on the seal: the record's day is within the key's two years | `key-expiry-undated` | "This seal has no outside timestamp, so nothing shows the key was still in date when it was made." |
| 13 | revoked with a stamp earlier than the seal's stamp | `key-revoked` | "The signer withdrew this key on {date}, before this seal was made." |
| 14 | revoked, but the seal or the revocation has no stamp | `key-revoked-undated` | "The signer withdrew this key, and nothing shows this seal was made before that." |
Checks 1 to 5 failing make the level `changed`; 6 to 11, 13 and 14 also make the level `changed` (review of seal build 2,
finding 1: a refused signer never gives a positive headline), with the headline `seal.report.level.signer-refused`, and refuse question 1 ("unchanged
since sealing"), shown beside it; check 12 is only a warning: question 1 may still say yes, with the warning beside it. In check 7,
an unstamped event's date is the person's own claim; the report says "Dates on the key list without a timestamp are
the signer's own." On success the report says "Signed with key {keyId}. The person who made this key typed the name
{signer}. Tally does not check who that person is." Under "not checked": "Whether the signer withdrew this key in a note
you have not given." A note given in `revocations` is checked with checks 1 to 4 (`note-` codes) and as an event of
the list (checks 7, 13, 14); a note for a key not in the list reads "This note is for a key that is not in this
signer's key list."

**S9. Out of scope (later options).** Institution X.509 certificates (GÉANT TCS via HARICA) for the person's key;
ORCID binding (sign-in with the key ID in the nonce; untested for desktop apps); eIDAS wallet signatures; hardware keys
(TPM, Secure Enclave, P-256); post-quantum keys; a passphrase-encrypted key file for computers without a key store;
OpenTimestamps as a second anchor (the Rust `opentimestamps` crate is MIT OR Apache-2.0; the Python client is LGPL and
barred); publishing revocations anywhere; any Oscail server. Sigstore keyless is rejected: it publishes the email address
permanently. RFC 3161 stays in JavaScript in `tally/seal` (built and reviewed); no Rust RFC 3161 crate is added.

**S10. Licences (rule 3; crates.io API and npm registry, read 19 November 2026).** `ed25519-dalek` 3.0.0 BSD-3-Clause
(and `curve25519-dalek` 5.0.0 BSD-3-Clause); `keyring` 4.2.0 MIT OR Apache-2.0, with `keyring-core` 1.0.1 and the
Windows, Apple, dbus and zbus store crates, each MIT OR Apache-2.0; `getrandom` 0.4.3 MIT OR Apache-2.0; `zeroize` 1.9.2
Apache-2.0 OR MIT; `@noble/ed25519` 3.2.0 MIT; for the Linux presence check `zbus` 6.3.0 MIT and `zbus_polkit` 6.0.0 MIT (polkit itself is a system service reached over D-Bus, not linked). All allowed. Each build task runs `cargo deny` or
`tools/check-licences.mjs` on the full tree and records every new entry in `tally/THIRD_PARTY_LICENSES.md`.

**Build plan (one task per folder; each verified by independent reviewers as `docs/PIPELINE.md` section 5 requires:
security for all three).**
1. `tally/src-tauri` (Rust): module `seal_key.rs` with commands `seal_key_status`, `seal_key_create(name, label)`
   (returns public key, key ID, first add event core, revocation note), `seal_join_request()`, `seal_sign(kind,
   payload)` (S6; refuses an expired key for `seal`, and for events after the grace), `seal_key_rotate()`,
   `seal_key_import_list(list)` (accepts only a list whose chain contains this computer's key; the chain check is
   called from task 2's code through the page, and Rust checks the key is present); per-command permissions in
   `tally/src-tauri/permissions` and the capability file. Dependencies `ed25519-dalek`, `keyring`, `getrandom`,
   `zeroize`. Tests: RFC 8032 test vectors; the label is always prefixed and a payload whose `domain` differs is refused;
   expiry and grace edges (the day of `expires`, the day after, grace day 90 and 91, a key made on 29 February); the
   pointer and key-store mismatch is refused; the seed never appears in any command's output (grep the serialised
   results); the key store replaced by a test double (`keyring-core`'s mock store if it has one, otherwise an in-memory
   store behind the same trait); committed fixtures (a key list with a join, a rotation and a revoke, a note, seal
   signatures) for task 2's cross-check. Presence check (S1), with the `PresenceCheck` test double: two `seal` or `meaning` signatures in a row call it twice (no caching); each outcome other than `Confirmed` returns its worded refusal, signs nothing and changes no state; `entry`, `keylist`, `join` and `revoke` never call it; a key-store failure or an expired key refuses before the check, which is never asked. Linux, through a fake bus behind the same trait: the reply mapping (authorised to `Confirmed`; `polkit.dismissed` to `Cancelled`; `is_challenge` to `NoAgent`; other refusals to `Failed`; action not in `EnumerateActions` to `NotInstalled` even when the bus would authorise; bus error to `Unavailable`; 120 seconds to `Cancelled` with `CancelCheckAuthorization` sent, and an authorised reply after the deadline still `Cancelled`; not authorised without a challenge to `Failed` with the active-session words; a second check while one is open refused); the subject is a system bus name, never a bare pid; the shipped policy file parses, holds one action, and its defaults are `allow_any` no, `allow_inactive` no, `allow_active` `auth_self` (no `_keep`, no `yes`); the deb and rpm bundle settings install it in `/usr/share/polkit-1/actions/` and depend on polkit. Dependencies add `zbus` and `zbus_polkit` (Linux only).
2. `tally/seal` (JavaScript, writer and verifier): `keys.mjs` (key list, events, join requests, notes, chain and
   continuation checks), version 3 in `record.mjs` (S7), checks and words in `verdict.mjs` and `words.json` (S8),
   `@noble/ed25519` vendored with its notice. Tests: every row of the S8 table, and each `event-`, `join-` and `note-`
   variant, has a failing fixture and its words; RFC 8032 vectors including non-canonical S and small-order keys;
   join flow (a request with the wrong owner, a request not signed by its key, an add event without `proof`, an add
   event whose key differs from its `proof`, a note-only revoke without a stamp); rotation
   and grace edges; a newer list that drops, reorders or alters an event (`keys-fork`) and one that only adds stamps
   (passes); a non-NFC name; Rust-made fixtures from task 1 verify; version 1 and 2 fixtures give the same results as
   today; a version 3 file edited to version 2 fails; `words.test.mjs` finds no code without words; Chromium run equal
   to Node.
   **Built 19 November 2026** (branch `claude/tally-seal-keys-js`; README, "Personal keys"): check 5 reads `sig-invalid` (not stored, so not separable from check 4); the Rust cross-check is skipped until task 1 pushes its fixtures.
3. `shared/oscail-format` (Rust): carry a sealed file as an opaque module file (S7). Tests: write then read gives
   identical bytes; the library never parses or re-serialises the file; a file with a repeated JSON field or a damaged
   one is carried unchanged (judging it is the verifier's job).
4. Screens (the trial's seal screens in `tally/prototype`, after tasks 1 and 2): the name prompt, the save dialog for
   the note with its warning, the rotation offer, joining a computer, using a note, and the verifier's new lines.
   Every word through `tr()`; UI review at both window sizes.

# Seal: notes for the next session (18 November 2026, after task 11: the report in words)
**Test:** in `tally/seal`, `node --test` (150 pass; verdict 13, words 6, browser 1 now with real words and the typed number).
**Task 11:** `verificationReport` answers five questions in order (unchanged; when sealed and who confirms the time;
qualified service; not checked and why; what it does not prove); every part, status, reason, check, result, kind and
item goes through `tr()` as words; error names are never shown; unknown codes read "not recognised". Question 1 says
"yes" only with a confirmed timestamp or a matching typed number or fingerprint; a local or unconfirmed seal says so.
Review: `checks/2026-11-18 security review task 11.md` (round 1 FAIL, fixed; round 2 PASS).

**How a screen should call this (verification screen, built in the trial):**
`const { result, qualified, report } = await checkFile(fileText, { services, roots, plan, expectId }, tr)` (verdict.mjs).
`services`: from `readTrustLists` (empty array if none: question 3 then says not checked); `roots`: DER of Tally's
service list; `plan`: the plan file, for a data seal; `expectId`: the record number the person types from the stamp
(any case, spaces). `tr`: the page's translator over `words.json` (merge into the page's words). Show `report.sections`
in order: each `heading`, then its `lines` as list items; lines are HTML-escaped, so set them as HTML or as text after
decoding entities, never mix. Use `report.answers` (`unchanged`, `time`, `qualified`) for the mark beside questions 1
to 3: only `yes`, `verified` and `qualified` are green. Offer a box for the typed number before checking. All async.

# Seal: notes for the next session (18 November 2026, after task 10, review round 2, words, Chromium)
**Test:** in `tally/seal`, `node --test` (137 pass: seal 40, chain 14, record 20, trustlist 24, revocation 22, verdict 11, words 4, browser 1, forge counted).
Seven use OpenSSL, one DigiCert's root in `/etc/ssl/certs`, one xmllint; each skipped without it. Spain's list is committed. Browser: `test/browser.test.mjs` serves the folder on 127.0.0.1 and runs qualifiedFile and verificationReport
in Chromium on 8 stored-fixture cases (all three verdicts), equal to Node; skipped without Playwright. WebKit and Firefox never run (not installed).
# Seal: notes for the next session (18 November 2026, after task 9 and the unique record ID)
**Test:** in `tally/seal`, `node --test` (140 pass: seal 42, chain 14, record 20, unique 7, trustlist 24, revocation 22, verdict 10, forge counted).
Seven use OpenSSL, one DigiCert's root in `/etc/ssl/certs`, one xmllint; each skipped without it. Spain's list is committed. Browser: Chromium for task 3 only; WebKit never run.
Clock: every OpenSSL check is asked at the token's time (`-attime`); OpenSSL's OCSP date check uses the clock, so those dates are checked from its output. Proof: `faketime '2037-11-18' node --test` gave the same 121 pass (task 7; faketime not installed for task 9, whose tests use fixed dates only).
**Layout:** `seal.mjs` (canonical form, fingerprint, RFC 3161 request and check, chain, record ID), `record.mjs` (plan
record, data record, sealed file, `verifyFile`), `trustlist.mjs` (EU and national lists, pure, own XML reader),
`qualified.mjs` (`qualifiedStamp`, `qualifiedStatement`), `revocation.mjs` (`checkRevocation`, OCSP and CRL), `verdict.mjs` (task 9: `qualifiedFile`, one verdict
from the stored revocation data, plan included for a data seal; `verificationReport`, escaped lines through `tr()`),
`words.json` (task 10: English for every report key, message, part, status, reason, check, result, item; 129;
`test/words.test.mjs` reads the codes from the sources, so a code without words or a word without a code fails), `tools/make-revocation-fixtures.mjs`, `README.md` (what is checked, codes), `test/` (`forge.mjs`), `test/fixtures/`, `checks/` (reviews 1, 2, 4 to 7, 9, 9 round 2: PASS).

**Task 7 choices:** revocation data passed in by the caller at sealing, stored beside the token, checked in `verifyFile`
only on a chain to the caller's root; the root itself is not covered; data issued up to 24 h after the token count;
any revoked status refuses; delegated responders need no-check. Spain's list committed (`tally/THIRD_PARTY_LICENSES.md`).
**Task 6 choices:** here, not `shared/` (`docs/DECISIONS.md`). Own XML reader; data read only from the signed part. Qualified =
chain to a listed QTST certificate that was the service's identity, granted, at the token's time.
only on a chain to the caller's root; the root itself is not covered; data issued up to 24 h after the token count; any revoked status refuses; delegated responders need no-check. Review PASS.
Spain's list committed (reuse terms checked; `tally/THIRD_PARTY_LICENSES.md`, "Trusted lists").
**Task 6 choices:** here, not `shared/` (`docs/DECISIONS.md`); own XML reader; data read only from the signed part.

**For the trial (replace the pretend seal with a local real one), in `tally/prototype/app.js`, by its owner:**
1. Once per installation: `newInstallationCode()` (seal.mjs), kept in the trial's storage.
2. "Seal the plan": `rec = planRecord({ program: { version }, questionSet: { id, version }, installation, date:
   at.slice(0, 10), serial, answers, derived })` with answers from the engine state and, until real derived fields
   exist, `derived: { parts: planParts() }`; then `file = await sealFile(rec)`; store `file`; show `file.id` where
   `codeOf()` is shown now. No stamp, so the statement says "no outside timestamp".
3. "Seal the data": `rec = await dataRecord({ program, installation, date, serial: serial + 1, data: await
   dataFingerprint({ rows }), plan: planFile })`; `file = await sealFile(rec)`.
4. Checking: `verifyFile(file)` and, for the data, `verifyFile(dataFile, { plan: planFile })`; show `level` and
   `checks.plan` together; translate `messages[].code` through `tr()`. All async; WebCrypto needs a secure context.

**Next tasks, in order:**
1. The desktop program fetches the EU list, its pivots and the national lists (Tauri, with the user's consent, as Gloss
   does), caches them, refreshes when `nextUpdate` passes, and calls `readTrustLists`; warn when the cache is stale.
2. Wire the local seal into the trial (above), by the session that owns `tally/prototype/`; show `qualifiedStatement`.
3. The desktop program fetches OCSP (or the CRL) for each certificate of the chain right after stamping, with consent,
   and passes it to `sealFile` (`qualifiedFile` already checks stored data: done, task 9). Iceland's list: reuse terms.
4. Service list as data (URLs; non-EU roots such as DigiCert, FreeTSA, fingerprints checked by hand); EU ones now come
   from the trusted list. 5. Verification page of TA-ST-4: report in words, verdict and `checkFile` ready (task 11); the screen itself is
   still to build (above, "How a screen should call this"). 6. The other test files in Chromium, and all in WebKit (verdict path done in Chromium, task 10).
7. When Gloss adopts this checker: move it to `shared/` (one copy only).
**Unique record ID (18 November):** form 2, 130-bit code plus a check character, sealed-file version 2; version 1
read only. `test/unique.test.mjs` holds the uniqueness tests. README, "Record ID", has the collision figures.
For the trial's owner: `prototype/test/walk.mjs` line 128 expects the 8-character form; it needs the form 2 pattern
(`/^TLY-\d{8}-\d{4}-(?:[0-9A-HJKMNP-TV-Z]{5}-){5}[0-9A-HJKMNP-TV-Z]{2}$/`), and `words.json` needs `sv_expected-id-differs`.
Closed (Daniel, 19 November, second set, item 2): one random code per installation, kept on this computer; public deposits carry a per-seal stand-in (V15).

# Seal verification, independent check and Zenodo witness specification (19 November 2026)
Specification only; nothing here is built. Daniel, 19 November 2026: "the files should be logged on zenodo by the user
(time stamped upload) as a reference" (Waiting file, section "Sealed files on Zenodo"). Builds on S1 to S10 above,
`verifyFile`, `qualifiedFile` and `verificationReport` (README, tasks 5 to 9) and the 10 November timestamp report
(`tally/docs/research/2026-11-10 timestamps/REPORT.md`, sections 3 and 4; notes C for Zenodo facts). Choices are marked
**[Cn]** and recorded in `pipeline/tally-v1/QUESTIONS.md` (19 November, "Seal verification and Zenodo"). Every word below
goes through `tr()` under `seal.verify.*`, `seal.check.*` or `seal.zenodo.*`; values from files are escaped (rule 6).
"Short fingerprint" means the first 16 hex characters of a SHA-256, in groups of four.
**Changed 19 November 2026 by Daniel's answers C and D** (Waiting file, "Answered by Daniel, 19 November 2026"): every
check is a named line in one ordered list, with a tick, a large red X, or "Not checked" (V17; marks of 1 to 3 words,
Daniel, 19 November, second set, item 1); the Zenodo comparison is its own checks in that list and counts in the one summary line (V3, V14; this
replaces C3's separate Zenodo headline); every discrepancy is logged and the analysis carries on (V18); a reviewer sees
the same list (V19); the deposit licence default is CC BY 4.0 and the deposit is the person's own (V12). Choices made
for C and D are **[C7]** to **[C10]** (`pipeline/tally-v1/QUESTIONS.md`, 19 November, "Seal checks: Daniel's C and D").

## Part 1. Verification in any copy of Tally

**V1. Free, offline, no key.** Opening and verifying a sealed file needs no seal key, no account, no sign-in and no
network, on Windows, Mac and Linux, in a project or as a loose file. Roots and the EU trusted list come from what the
seal stores or what this copy of Tally ships (V6, line 9). The only network calls are the two optional checks of V8 and
V14, each run only when the person presses its button. *Test:* with the network off (Tauri build with a CSP that allows
no connection, and the browser build under Playwright with all requests blocked) every fixture in
`tally/seal/test/fixtures/` gives the same lines as with the network on; no request is made (Playwright request log
empty) until a V8 or V14 button is pressed; a computer with no key store verifies every fixture.

**V2. One line per check; no single word of approval.** The report is one ordered list of named checks (V17), one line
per check, in the order of V17, each with a mark and a status: passed (tick), failed (large red X, no status
sentence), or not checked (with the reason). No overall verdict exists apart from the V3 summary line, which
counts the lines and names every check that did not pass. A check that does not apply to this file (a plan line
for a plan seal; signature, key list and key date lines for a version 1 or 2 file) is left out, not shown as passed. The words "verified",
"valid", "trusted", "authentic" and "genuine" are never used in a line or headline Tally writes (proper names such as
"EU trusted list" are allowed) **[C1]**. *Test:* `words.test.mjs` scans every `seal.verify.*` and `seal.check.*` string
for the five words (whole words, any case) outside the allowed proper names and fails on any hit (the `CHECK.txt`
text is keyed `seal.checkfolder.*`, outside this scan, because it quotes OpenSSL's own output); each fixture's report
has exactly the lines its kind and version call for.

**V3. The summary line counts lines and names every failure** **[C1] [C7]**. One summary line sits above the list. It
always starts with the number of checks that did not pass, including zero, and counts every line in the list: lines
1 to 13, and line 12 and the Zenodo lines Z1 to Z5 when they are shown (V17), whether run yet or not. Exact words:
- "Failed: {k} of {n} ({names}). Passed: {p}. Not checked: {q}." when k is 1 or more; {names} is every
  failed check's name (V17) in list order, joined by ", ". Nothing is shortened or folded away, however many fail.
- "Failed: 0 of {n}. Passed: {p}. Not checked: {q}." otherwise ("Not checked: 0." is shown too).
- The file could not be read: the list holds line 1 only (dependents are not listed, so n is 1): "Failed: 1 of 1 (Tally
  sealed file). Nothing else could be checked."
When one or more note-only deposits are not compared (V14, V17), the line ends with " Not compared: {c} Zenodo
deposits ({dois})." ("1 Zenodo deposit" when {c} is 1; {dois} every such DOI, in list order). They are not checks: they are counted in none of {k},
{n}, {p} or {q}. In {names} and in saved text, a Z line's name carries its DOI, for example "Zenodo file is this file (10.5281/zenodo.N)".
Under it, always: "Also not checked: {m} things (see the end of the list)." (V7; never zero in Part 1).
There is no second headline: the Zenodo lines count here (V14). The summary is computed only from the lines, never from
a stored level, the `statement` or `verificationReport`'s level; the level words of `verificationReport`
(`seal.report.level.*`, which include "verified") are not shown on the check screen. *Test:* a table test feeds every
combination of passed, failed and not-checked lines (zero, one, all; with and without Z lines and line 12) and checks
the exact words, including that {names} lists every failed line in order; a fixture whose `statement` claims more than
its fields support gives "Failed: 1 of {n} (Record ID and statement)..."; a fixture with a mocked Z2
mismatch and lines 1 to 11 passing gives "Failed: 1 of {n} (Zenodo file is this file)...".

**V4. All checks run; a failure does not hide later ones.** Every check runs, except one that depends on a failed one,
which shows ({i} is the list position, V17) "Not checked, because check {i} failed: {name}." or, when check {i} was itself not checked, "Not
checked, because check {i} ({name}) was not checked." Lines show their list numbers and names (V17); 13 depends on 2. Dependencies: every line depends on 1; 3, 4, 7 and 11 on 2; 5 on
4; 6 on 5, and for a stamped seal also on 8 (without a known root the stamp's time is not relied on, as S8); 8 on 7; 9,
10 and 12 (V8) on 8. **[C1]** *Test:* fixtures with a changed record, a broken signature, a
damaged token and a wrong plan each show their own failure and the exact dependent lines as "Not checked, because...".

**V5. A summary block above the lines** (from `verificationReport`, unchanged): record ID, kind (plan, data, report),
the record's date, the short fingerprint, the timestamp's time in UTC with its service, and for version 3 and later "Key
{keyId}". *Test:* existing `verdict` tests, plus version 3 and version 4 fixtures showing the key ID.

**V6. The check lines, in this order, with their exact words.** Codes are those of `verifyFile`, `qualifiedFile` and
S8; one line may stand for several codes (the failure words are the S8 or README words for the code that failed).

| # | Check | Passed | Failed | Not checked |
|---|---|---|---|---|
| 1 | File readable | "This is a Tally sealed file, version {v}." | "This is not a Tally sealed file, or it is damaged." | (never) |
| 2 | Record unchanged | "The record matches its fingerprint {short}." | "The record was changed after sealing." | (only as V4) |
| 3 | Record ID and statement | "The record ID and the seal's statement belong to this record." | "The record ID does not belong to this record." / "The seal's statement claims more than this record supports." | (only as V4) |
| 4 | Signature (version 3 and later) | "The signature matches the record." | S8 checks 1 to 4 words | (only as V4) |
| 5 | Signer's key | "The key is on the signer's key list, and the list is intact." | S8 checks 5 to 10 words | (only as V4) |
| 6 | Key in date | "The key was in date and not withdrawn when the seal was made." | S8 checks 11, 13, 14 words | S8 check 12 words |
| 7 | Timestamp | "The timestamp is for this record." | "The timestamp is for a different record, or it is damaged." | "This seal has no outside timestamp." |
| 8 | Timestamp service | "The timestamp was signed by {service}, with certificates that lead to {root}." | "The timestamp's certificates do not lead to a timestamp service this copy of Tally knows." | "No root was stored with the seal, and this copy of Tally has none for {service}." |
| 9 | Qualified service | "{service} was a qualified timestamp service on the EU trusted list on {date}." | "{service} was not a qualified timestamp service on {date}." | "Not compared with the EU trusted list: this copy of Tally has no list covering {date}." |
| 10 | Certificates not revoked (stored data) | "The timestamp's certificates were not revoked, by data stored with the seal." | "A certificate of the timestamp was revoked: {name}, on {date}." | "No revocation data were stored with the seal." |
| 11 | Plan (data seals) | "This data seal names plan {planId}, and the plan you gave matches it." | "The plan you gave is not the plan this data seal names." | "The plan this data seal names was not given, so it was not compared." |
Line 10 is left out (V2) when `qualifiedFile` gives revocation `not-applicable` (the signer is itself the listed
certificate). Line 11 passes only when `qualifiedFile`'s plan part passes (plan given and matching, and the plan
stamped before the data seal); whether the plan's own stamp is qualified is shown by checking the plan file itself.
Line 9 uses only trusted lists that `trustlist.mjs` has checked: a list stored with the seal, or the dated copy shipped
with this Tally release (each release ships the lists current at build time) **[C5]**. V8 adds line 12 once run;
V14 adds the Z lines (V14). Line 13, "Data file matches its seal" (data seals; V17 gives its words), checks that the
data file given has the SHA-256 the data seal records **[C8]**. *Test:* every row has a passing, failing and (where shown) not-checked fixture whose line text matches
the table word for word (`words.json` keys `seal.check.<n>.passed|failed|notChecked`); order is asserted.

**V7. The "Not checked" list, always shown, in this order.** Under the heading "Not checked":
- N1 (version 3): "Who the signer is. Whoever made key {keyId} typed the name {signer}; Tally does not check names."
  Version 1 or 2: "This seal was made before personal keys and names no signer."
- N2 (version 3): "Whether the signer withdrew this key in a note you have not given."
- N3: for a seal with no outside timestamp only: "This seal has no outside timestamp, so there is nothing to check for
  revocation." (For a stamped seal the online revocation check is line 12 in the list from the start, not an N line.)
- N4: only when no deposit is recorded and none was typed (V19): "No Zenodo deposit is recorded for this seal on this
  computer." with the box "Compare with a Zenodo deposit: paste its DOI". (With a deposit, Z1 to Z5 are in the list.)
- N5: "Whether what the record says is true. A seal shows what was recorded, when and by which key; it does not show
  that the work was done as described."
A not-checked line never counts as passed. **[C7]** Online checks are list lines from the start: line 12 shows "Not
checked yet: press Check online." with the V8 button, and each Z line shows "Not checked yet: press Check online to
compare with Zenodo." with the V14 button, until run.
*Test:* each fixture's report ends with exactly these N lines; before a mocked V8 or V14 run, line 12 and the Z lines
show as not checked yet and count in V3; after it, they show the run's result.

**V8. Optional online revocation check (N3)** **[C5]**. On "Check online" Tally shows: "Tally will ask {hosts} whether
the timestamp's certificates are revoked. It sends each certificate's serial number and its issuer's fingerprint,
nothing about your record. Continue?" On yes it sends one OCSP request (no nonce) per certificate below the root to the
responder named in that certificate, or fetches the named CRL, through Tauri's HTTP plugin limited to those hosts, and
checks the answers with `checkRevocation` at the current time. Lines:
- passed: "Checked online on {date}: none of the timestamp's certificates is revoked."
- failed, revoked before the timestamp's time, or revoked at any time with reason key compromise, CA compromise, AA
  compromise, unspecified or no reason: "Checked online on {date}: {name} was revoked on {rdate} ({reason}), so this
  timestamp cannot be relied on."
- revoked after the timestamp's time for another reason (superseded, cessation of operation, affiliation changed):
  passed, with "{name} was withdrawn on {rdate} ({reason}), after this timestamp; the timestamp still stands."
- on hold (certificateHold): not checked, "{name} is on hold at its issuer: not checked. Try again later."
- certificate already expired and the answer has no ExpiredCertsOnCRL or archiveCutoff covering it: not checked,
  "{name} has expired, so its issuer may no longer report on it: not checked."
- no answer, or an answer that is not current (thisUpdate after now, or nextUpdate before now; an OCSP producedAt more
  than 24 hours old): not checked, "Could not get a current answer from {host}: not checked."
Nothing is stored in the sealed file. *Test:* with mocked responders (fixtures from `test/fixtures/revocation/`): good,
revoked before, revoked after with reason superseded, revoked after with key compromise, CA compromise and no reason,
on hold, expired certificate without archiveCutoff, a stale answer, unreachable; each gives its
line; the request bodies contain only the OCSP request; no request without the "Continue" answer.

## Part 2. Independent check without Tally

**V9. The check folder.** Beside "Save sealed file", Tally offers "Save a folder for checking without Tally", which
writes `<id>-check/` **[C6]**:
| File | Contents |
|---|---|
| `<id>.tally-seal.json` | The sealed file, byte for byte |
| `record.json` | The record's canonical bytes (its SHA-256 is `fingerprint.sha256`) |
| `stamped.json` | The canonical bytes the timestamp covers (version 3: S7; versions 1 and 2: the same as `record.json`) |
| `token.tst` | The RFC 3161 token, DER (from `stamp.token`) |
| `tsa-chain.pem` | The certificates inside the token |
| `tsa-root.pem` | The root stored with the seal, if any |
| `signed.bin`, `signature.bin`, `signer-key.pem` | Version 3 only: label, one 0x00 byte and payload (S6); the 64-byte signature; the public key as an Ed25519 SubjectPublicKeyInfo |
| `SHA256SUMS` | SHA-256 of every file above, `sha256sum` format |
| `CHECK.txt` | The commands of V10 with this record's values filled in |
No data file is written unless the person ticks "Also include the data file" (off by default). *Test:* for a version 2
and a version 3 fixture the folder's files equal the expected bytes; every file is derivable from the sealed file alone
(a test rebuilds each from the JSON and compares).

**V10. The commands (`CHECK.txt`).** For Linux and Mac (bash, OpenSSL 3.0 or later, `jq`); Windows: run `CHECK.txt` unchanged
in Git Bash (Git for Windows brings bash, openssl, sha256sum, head, tail, cmp and diff), with jq installed separately.
jq 1.7 or later is required (1.6 rounds integers above 2^53, which could hide a changed number in a `diff`). Each step names what it shows.
```
# 1. The folder is complete and undamaged (this does not show who wrote it)
sha256sum -c SHA256SUMS
# 2. record.json is the record the fingerprint names, and is the record in the sealed file
sha256sum record.json
jq -r .fingerprint.sha256 <id>.tally-seal.json
diff <(jq -S . record.json) <(jq -S .record <id>.tally-seal.json) && echo same
# 3. Data seals: the data file is the one sealed
sha256sum <data file>
jq -r .data.sha256 record.json
# 4. The timestamp covers stamped.json, and stamped.json is the sealed file's content.
#    First get the service's root certificate yourself (service website or EU trusted list) as root.pem;
#    tsa-root.pem, when present, is only a convenience. Compare before verifying:
openssl x509 -in root.pem -noout -subject -fingerprint -sha256
openssl ts -reply -token_in -in token.tst -token_out -text
openssl ts -verify -token_in -in token.tst -data stamped.json -CAfile root.pem -untrusted tsa-chain.pem -attime <unix time of the token>
diff <(jq -S . stamped.json) <(jq -S '{format,version,id,record,fingerprint,signature,keys}' <id>.tally-seal.json) && echo same
# 5. Version 3: the signature
openssl pkeyutl -verify -pubin -inkey signer-key.pem -rawin -in signed.bin -sigfile signature.bin
openssl pkey -pubin -in signer-key.pem -outform DER | tail -c 32 | base64
jq -r .signature.key <id>.tally-seal.json
cmp <(printf 'oscail-tally-seal-v1\0') <(head -c 21 signed.bin) && echo label ok
diff <(tail -c +22 signed.bin | jq -S '{domain,id,fingerprint,keyId,key}') <(jq -S '{domain:.signature.domain,id,fingerprint,keyId:.signature.keyId,key:.signature.key}' <id>.tally-seal.json) && echo same
```
Expected: step 1 "OK" for every file; the two hashes of steps 2 and 3 equal and "same"; step 4 shows the root's
SHA-256 (to compare with the one you fetched), the hash algorithm and the time, then "Verification: OK" and "same"; step 5
"Signature Verified Successfully", the two keys equal, "label ok" and "same". For a deposited copy, also compare
`sha256sum <id>.tally-seal.json` with the SHA-256 in the Zenodo description. For versions 1 and 2, step 4's `diff` uses
`jq -S .record` and step 5 is left out. `CHECK.txt` says: "Get the timestamp service's root certificate from the
service's own website or the EU trusted list, and compare its SHA-256 with the first line of step 4's output; the copy in this
folder is only a convenience." and "Standard tools do not check the signer's key list, key dates or withdrawals (Tally
checks 5 and 6); this folder shows only that this key signed this record and that the timestamp covers it." *Test:* CI
runs every command of a generated `CHECK.txt` (bash, OpenSSL 3.0, jq) on the real Sectigo fixture and a version 3
fixture and gets the expected output; changing one byte in each of `record.json`, `stamped.json`, `token.tst` and
`signed.bin` (label and payload) makes the matching step fail; a folder without `tsa-root.pem` still passes step 4 with
a fetched root.

## Part 3. Zenodo deposit by the person, as a public witness

**V11. What and why.** After a seal, and later from the seal's menu, Tally offers "Deposit on Zenodo (optional)", with:
"Zenodo is a free public archive run by CERN. A deposit there gives your seal a second, public date that Tally does not
control. You use your own Zenodo account; Tally sends nothing to Zenodo." No Oscail server, account or key is involved
(rule 1); Zenodo is free; nothing is in Daniel's name. *Test:* UI test: the offer appears after sealing and in the menu;
no network request is made at any step of V12.

**V12. The steps Tally shows (deposit by hand in the browser)** **[C2]**.
1. "Save the files to deposit." Tally saves the check folder of V9 (the sealed file is in it). The data file is
   included only if the person ticks "Also include the data file" (off), with: "Your data will be public unless you
   choose restricted access on Zenodo."
2. "Open Zenodo." The default browser opens `https://zenodo.org/uploads/new` (a link, rule 6). "Sign in or make a free
   account there (email, GitHub or ORCID)."
3. "Upload the files you saved one by one (do not zip the folder)."
4. "Copy this title and description into Zenodo." Title: "Tally sealed record {id}". Description: "Sealed with Tally
   on {date}. SHA-256 of the sealed file: {sealSha256}. Record fingerprint (SHA-256): {sha256}. To check: open the
   sealed file in Tally, or follow CHECK.txt." Each has a Copy button.
5. "Choose who can see the files." Open: "anyone can download the files." Restricted: "only the title, description,
   your name and the dates are public; the SHA-256 in the description is still public."
6. "Answer the other questions: 'Do you already have a DOI?' No; resource type: Other; publication date: leave as
   today; your name as Zenodo asks; licence (open files only): Creative Commons Attribution 4.0 (CC BY 4.0), unless you
   choose another. Then press Publish." **[C9]** CC BY 4.0 is the default Tally names (Daniel, D); the person may pick
   another licence on Zenodo, and Tally records nothing about it.
7. "Paste the DOI Zenodo shows for this version here (for example 10.5281/zenodo.1234567), not the one for all
   versions." Tally accepts only
   `10.5281/zenodo.<digits>` (also when pasted as a `https://doi.org/` link) and records it twice: the deposit note
   (V13) and, when the seal belongs to the open project (V18), the signed audit trail event `deposit.recorded` (`what`
   `{ record, doi }`, V14), written at this step (pending until signed when the key store is locked or the project
   read-only, V18) and never removed. A loose sealed file gets the note only.
Shown with the steps: "The deposit is yours. Tally and Oscail claim no rights in it and are not named on it."
"Zenodo shows your name, and your ORCID if you add one, to everyone, and passes them to DataCite."
"For 30 days after publishing you can still change or delete the files; after that only Zenodo can." "Never deposit
your key withdrawal note." *Test:* each step's text and buttons; the DOI box accepts the two forms and refuses others
(`10.5281/zenodo.`, other prefixes, spaces, script text); the description contains the right two fingerprints.

**V13. What Tally records** **[C4]**. A deposit note
`{ "format": "tally-zenodo-deposit", "version": 1, "seal": <record ID>, "sealSha256": <SHA-256 of the sealed file's
bytes>, "doi": "10.5281/zenodo.<n>", "recordId": "<n>", "recorded": <UTC date and time> }`, never inside the sealed
file (it is signed and stamped and must not change). In a project it is carried by `shared/oscail-format` (rule 10) as
an opaque module file at `tally/seals/<id>.zenodo.json`; for a loose sealed file it is saved as `<id>.zenodo.json`
beside it. It is not signed: it is a pointer that only V14 can confirm, and its contents are never shown as checked.
Several notes may exist for one seal (new Zenodo versions); each gets its own N4 line. *Test:* round trip byte for byte
through `shared/oscail-format`; a note with a repeated or unknown field, a bad DOI or a `sealSha256` that is not this
file's is refused with "This Zenodo note does not belong to this sealed file." and no N4 button is shown for it.

**V14. How verification uses it** **[C3]**. Offline, the deposit is N4 only. On "Check online" Tally shows: "Tally will
ask zenodo.org for public record {recordId} and api.datacite.org for DOI {doi}. Nothing about your record is sent;
both see your computer's address. Continue?" On yes: GET `https://zenodo.org/api/records/{recordId}`, GET
`https://api.datacite.org/dois/{doi}`, and, if the files are open, GET the deposited sealed file (the file whose name is
`<id>.tally-seal.json`, at most 16 MB). Tauri's HTTP plugin allows only these two hosts for this check. Lines:
| # | Passed | Failed | Not checked |
|---|---|---|---|
| Z1 | "Zenodo record {doi} exists; Zenodo's clock dated it {created} UTC." | "The deposit named in the note beside this file: Zenodo has no public record {doi}." / "... Zenodo record {doi} was deleted." / "... Zenodo record {recordId} has a different DOI." | "Could not reach zenodo.org: not checked." |
| Z2 | "The deposited sealed file is this file, byte for byte, as of {fileDate} UTC." (open files) | "The deposit named in the note beside this file holds a different sealed file." | "The files are restricted, so they were not compared." |
| Z3 | "The record's description gives this sealed file's SHA-256, as of {metaDate} UTC." | "The description of the deposit named in the note beside this file does not give this sealed file's SHA-256." | (with Z1) |
| Z4 | "Zenodo's date ({witnessDate} UTC) is after the timestamp, as it should be." | "Zenodo's date is before the timestamp, so this deposit cannot hold this sealed file." | "This seal has no outside timestamp to compare with." |
| Z5 | "DataCite, a second organisation, registered the DOI on {registered} UTC." | "DataCite's record for {doi} points to a different Zenodo record." | "Could not reach api.datacite.org: not checked." |
Z1 fails unless the record's own `doi` equals the note's; Z5 fails unless DataCite's `url` is
`https://zenodo.org/records/{recordId}` or the older `https://zenodo.org/record/{recordId}` (same host only; DataCite records such as 7347925 still carry the older form); a download that redirects away from zenodo.org is refused. Dates are the
latest that could have changed what is compared: `fileDate` is the deposited file's own `created` or `updated` (from
`/api/records/{recordId}/files`), whichever is later; `metaDate` is the record's `updated`, the time of its latest
metadata change (a description can be edited after `created`); `witnessDate` is the date of the line that passed (Z2's
`fileDate`, or else Z3's `metaDate`), and the report quotes it, not `created`, whenever it is later. Z1 quotes `created`;
Z4 quotes `witnessDate`. Dependencies (V4 words, with "check Z{i}"): Z2, Z3 and Z4 depend on Z1; Z4 also on line 7
and on Z2 or Z3 passing (when both fail, the words name Z2 if the files are open, otherwise Z3); Z5 depends on nothing. A failed Z2 is a failed line even when Z3 passes. Only dates set by
Zenodo's and DataCite's servers (`created`, `updated`, the file dates, `registered`) are used; the publication date the person typed is never used, and when its day differs from
`created` the report adds "The publication date typed on Zenodo ({pd}) is not used." Zenodo's MD5 checksums are not
used. When `created` is under 30 days ago the report adds "Deposited less than 30 days ago: the owner can still change
or delete the files." Zenodo results never change lines 1 to 13 (they are separate checks). **[C7]** (Daniel, C; replaces C3's separate
headline): the Z lines are in the one list (V17), under the subheading "Zenodo deposit {doi}", and they count in the
V3 summary like any other line; a Z line that did not pass gets the red X and is named in the summary. Blocks per check
**[C11]**: every DOI recorded for this seal by `deposit.recorded` (two or more when the person recorded new versions)
gets its own Z block, in the order recorded, each shown and counted in V3; none can be hidden, replaced or swapped out.
Besides these: at most one current typed DOI (V19) and at most one current accepted note DOI. Every other note-only DOI shows as one
"Not compared" row (V17) and can be accepted in place of the current note block, one at a time; swapping touches the
note block only, never a recorded or typed block. A note or typed DOI that has any recorded result (V18) never
returns to "Not compared": once swapped or replaced it stays listed as its own block showing its latest result "as of
{date} UTC", counted in V3. A DOI both recorded and in a note gets one block (recorded). **Which DOI counts** (security and data quality reviews, 19 November): the note is
unsigned and its `sealSha256` may be public, so a planted note can name any DOI. A block counts in V3, the log and the
report only when its DOI is (a) recorded in this project's audit trail by V12 step 7 (event `deposit.recorded`, `what`
`{ record, doi }`), or (b) typed by the person (V19), or (c) shown by name in the V14 consent ("Compare with Zenodo
deposit {doi}, named in a note beside this file?") and accepted. Consent is asked per DOI. A note-only block not yet
accepted shows as "Not compared" and does not count. Every Z failure word names its source ("the deposit named in the
note beside this file", "the deposit {doi} you typed", or "the deposit recorded in this project"); a Z failure is never
a failure of lines 1 to 13. A project whose trail records a deposit with no note beside the seal shows the Z block for
that DOI anyway, so deleting the note cannot hide a deposit. *Test:* a record whose description was edited after `created` quotes `updated` in Z3 and Z4; a record
whose `doi` differs from the note fails Z1; a DataCite `url` for another record fails Z5; a failed Z line leaves lines
1 to 13 unchanged, shows the red X and is counted and named in the V3 summary; no second headline exists; mocked Zenodo and DataCite answers (saved from real public records, e.g. 7347925 with publication date
2019 and `created` 2022): each row's three outcomes; a typed publication date earlier than the timestamp still passes
Z4 when `created` is later; a tombstone gives the deleted words; a file over 16 MB is not downloaded; no request leaves
for any other host.

**V15. Privacy (rule 5) and no server (rule 1).** Tally never uploads to Zenodo, never holds a Zenodo token and never
contacts Zenodo or DataCite except in V14 after "Continue". The deposit holds the sealed file and the check folder;
these contain the record (plan answers, or for data seals the data's fingerprint only), the signer's typed name and key
list (version 3 and later), and no installation code (below); Tally lists this in step 1: version 4, "These files hold your
record and the name on your key. They hold your data only if you tick the box."; versions 1 to 3 cannot be deposited
(below). Step 1 says nothing about the installation code.
**Installation code (Daniel, 19 November, second set, item 2; closes question 2 of "Seal checks and Zenodo"):** kept
on this computer and in Tally's own record of each seal, never in a public Zenodo deposit. *Decided (high manager 3, 19 November): matches Daniel's intent, kept in the system,
never visible in public; a technical choice, not put to Daniel.* a signed, hashed sealed file cannot drop a field for the deposit (line 2 and Z2/Z3 compare its
bytes), so "the seal record" is read as Tally's local record of the seal, not the signed file. From the sealed-file
version that ships this change (version 4, planned and data records alike), the record's `installation` field holds a
fresh 120-bit random value per seal from `crypto.getRandomValues`, in the installation-code form (24 characters, so
`isInstallationCode` is unchanged); it is drawn before the record is hashed. `recordId(date, serial, code)` takes, as `code`, `recordCode` of the
record's fingerprint; that record holds the stand-in, so the installation code never enters the record ID, directly
or through the hash. The serial counts within one project (plan 1, data seals after it), never across the installation,
so it links a plan to its own data seals (which name the plan anyway) and nothing else; a new project starts at 1. The pair (stand-in, installation code) is kept in Tally's storage and in the project's
`record.sealed` trail event; the trail is never written into the deposit or the check folder. The deposit carries the
stand-in and nothing else in its place. This stops the installation field linking deposits; a version 4 deposit's
signer name, key and key list still link that person's deposits, as step 1 already says ("the name on your key").
Sealed files of versions 1 to 3 hold the raw code: Tally does not offer a deposit for them and says "This seal holds
this computer's code. Seal it again to deposit it." A deposit made before this change still passes or fails V14 as
before. A data seal of version 4 whose plan seal is older may be deposited only with the plan sealed again first; the
deposit flow says "Seal the plan again first: it holds this computer's code." `ZENODO_INSTALLATION_CODE_PUBLIC` is
removed. *Test:* a deposit made from a version 4 seal contains no installation code: a byte search for the code (and its
normalised form) finds nothing in the record ID, the file names (including `<id>-check-report.txt`), the files or the
deposit description; a deposit with "include data" ticked carries no project file and no trail; two projects from one
installation on one day both start at serial 1; two seals from one installation carry different stand-ins; versions 1 to 3 are refused for deposit
with those words; a version 4 data seal over a version 3 plan is held at the plan step.
No Oscail server, account or analytics is used at any step.
*Test:* network log of a full deposit flow is empty; a V14 run sends exactly the listed GETs with no cookie, no body and
a generic User-Agent; the step 1 text lists the contents per seal kind.

**V16. Out of scope (later options).** Upload through the Zenodo API with a personal token (the 10 November design);
OAuth; depositing through an institution's repository instead of Zenodo; a Zenodo community for Tally seals; publishing
key withdrawal notes; checking the key list with standard tools.

## Part 4. Every check shown, every discrepancy logged (Daniel, C, 19 November 2026)

Aim (Daniel): stop data fudging and cherry-picking, and make the result clear to an outside reviewer (thesis or
journal) checking the file in their own copy of Tally.

**V17. The list of named checks, its marks and its words** **[C7] [C8]**. The check screen shows, in this order: the V5
summary block, the V3 summary line, the list, then the "Not checked" items (V7). The list holds every check that applies
to this file (V2), numbered by position (1, 2, 3 ...; ids such as 12 or Z2 are internal keys and never shown), each
line in one row: mark, name, then the line's own words (V6, V8, V14); "Not checked" and "Not compared" are the only status words shown.
Marks are 1 to 3 words at most (Daniel, 19 November, second set, item 1); no status sentence is shown.
- **Passed:** a tick, the name, the passed words.
- **Failed:** a large red X, the name, the failure words. The X is drawn in the
  `shared/icons` style (rule 4), at least twice the line's text height, in the theme's danger colour with at least 3:1
  contrast in light and dark themes; the failure words carry the meaning on their own (no colour-only signal); the tick's and the X's
  accessible names are "Passed" and "Failed", so a screen reader reads "Failed: {name}".
- **Not checked:** a grey dash (never a tick, never green), the name, "Not checked", the reason (V4, V6, V8, V14).
- **Not compared** (Zenodo only, **[C19]**): a note-only deposit not yet accepted (V14) shows one row in place of its
  five Z lines: a grey open circle (never a tick, never green, not the dash), "Zenodo deposit {doi}", "Not compared",
  and "A note beside this file names this deposit. It has not been compared: press Compare to ask Zenodo." It is not
  a check: it counts in none of {k}, {n}, {p}, {q}, and the summary names it separately (V3). A recorded or typed
  deposit is never shown this way.
Failed lines stay in list order (never moved, sorted or collapsed), so two people's lists for one file line up.
The checks, their names and when each shows:

| Id | Name | Shown for | Passed / failed / not checked words |
|---|---|---|---|
| 1 | Tally sealed file | every file | V6 row 1 |
| 2 | Record unchanged | every file | V6 row 2 |
| 3 | Record ID and statement | every file | V6 row 3 |
| 4 | Signature | version 3 and later | V6 row 4 |
| 5 | Signer's key list | version 3 and later | V6 row 5 |
| 6 | Key in date | version 3 and later | V6 row 6 |
| 7 | Timestamp matches the record | every file (not checked when unstamped) | V6 row 7 |
| 8 | Timestamp service known | stamped | V6 row 8 |
| 9 | Qualified service (EU trusted list) | stamped | V6 row 9 |
| 10 | Not revoked (data stored with the seal) | stamped, unless V6 leaves it out | V6 row 10 |
| 11 | Plan matches | data seals | V6 row 11 |
| 13 | Data file matches its seal | data seals | passed "The data file {name} is the one this seal records (SHA-256 {short})."; failed "The data file {name} is not the one this seal records: its SHA-256 is {short2}, the seal records {short}."; not checked "The data file was not given, so it was not compared." |
| 12 | Not revoked (checked online) | stamped | V8 words; before running "Not checked yet: press Check online." |
| Z1 | Zenodo record exists | each deposit | V14 Z1 |
| Z2 | Zenodo file is this file | each deposit | V14 Z2 |
| Z3 | Zenodo description gives this file's SHA-256 | each deposit | V14 Z3 |
| Z4 | Zenodo date after the timestamp | each deposit | V14 Z4 |
| Z5 | DataCite registration matches | each deposit | V14 Z5 |
Before V14 runs, each Z line reads "Not checked yet: press Check online to compare with Zenodo." Names are `tr()` keys
`seal.check.<id>.name` and `seal.zenodo.z<n>.name`; the status words are `seal.verify.status.passed` "Passed",
`seal.verify.status.failed` "Failed" (accessible names and saved text only; not shown beside the marks) and
`seal.verify.status.notChecked` "Not checked". *Test:* each
fixture's list has exactly the lines this table calls for, in this order, with the mark and name, and status words only on not-checked and not-compared lines; the
words scan of V2 covers the names; an accessibility test reads each failed row as "Failed: {name}"; no row shows "Did not pass";
a screenshot test in both themes shows the X at twice the text height and no tick on a not-checked line.

**V18. Every discrepancy is logged; the analysis carries on** **[C10]**. A discrepancy is any line that did not pass
(lines 1 to 13, 12 once run, Z1 to Z5 once run), and a deposit note or plan file Tally refused for this sealed file
(V13). Not-checked and not-compared rows are not discrepancies. Each discrepancy is written once, when the check that
found it runs. **[C17]** Line 12 and Z1 to Z5 cannot be re-run offline, so their passes are written too, with their
dates (event `check.passed`, log `"outcome": "passed"`); offline lines' passes are not written (they are re-run).
**[C14]** Every entry and line for a Z line carries `source`: `recorded` (a DOI recorded by `deposit.recorded`),
`typed` (typed by the person, V19) or `note` (from an accepted deposit note, V14); absent for lines 1 to 13.
- **A seal belonging to the open project** **[C15]**: the open project's audit trail holds a `record.sealed` event
  whose `recordId` equals the record ID read from this sealed file (matching `parseRecordId`), whatever line 2's
  result; the file's folder or path is never used. Then one audit trail entry per discrepancy
  (`tally/audit/NOTES.md` A1, entry version 2, signed through `seal_sign` as A2), new event types `check.failed` and
  `check.passed` (`EVENTS` in `tally/audit/audit.mjs`; ids never change once added, rule 8): `what` `{ record: <that
  record ID>, check: <id>, result: <words key>, doi: <Z lines, else absent>, source: <Z lines, else absent> }`, `new`
  the SHA-256 of the checked sealed file's bytes, no `why`. It shows in Activity (C1), escaped, as "Failed: {name},
  record {id}." and, for a Z line, "Failed: {name}, record {id}, Zenodo deposit
  {doi} ({source words})." where {source words} is "recorded in this project", "typed for this check" or "named in a
  note beside the file"; a pass of line 12 or a Z line shows as "Seal check passed online: {name}, record {id}" with
  the same Z ending.
- **Pending (locked key store or read-only project)** **[C13]**: the entry cannot be signed yet. It is written
  unsigned to `tally/audit/pending.jsonl` inside the project (an opaque module file carried by `shared/oscail-format`)
  when the project can be written, and always to this computer's seal check log with `"pending": true` and the
  project's id; a read-only project gets the log copy only. Lines 1 to 13, 12 and Z1 to Z5 (`check.failed` and `check.passed`)
  and `deposit.recorded` (V12 step 7) all take this path, so an online result survives exactly as an offline one does,
  and a pending recorded DOI counts as recorded (V14) at once. Each pending entry carries `seq` (1, 2, 3 ... per project,
  continuing after the highest `seq` already signed) and `prev` (SHA-256 of the previous pending entry's canonical
  JSON, or of the latest signed trail entry for the first). At the next unlock Tally merges both copies by `seq`,
  signs each into the trail with its original time and with `seq` and `prev` as fields of `what` (so they are signed), and the next pending `seq` starts after the
  highest signed. A missing `seq`, a broken `prev` link or a copy that disagrees is itself signed as a discrepancy
  (`check: "pending"`, result `seal.check.pending.missing`) and shown in Activity as "Seal check results were removed
  before they were signed: numbers {seqs}." Until signed, the report's first page says "Seal check results not yet
  signed into the activity record: {k} (numbers {a} to {b})." Stated limit: removing the newest pending entries from
  both copies before the next unlock leaves no gap; a report or saved check made meanwhile shows the highest number,
  which the signed trail must later reach.
- **Anything else** (no project, a sealed file whose record ID has no `record.sealed` event in the open project's
  trail, a loose file, a reviewer's copy, the browser build): one line per discrepancy (and per online pass)
  appended to this computer's seal check log, `seal-check-log.jsonl` in Tally's own data folder (Tauri; file name
  fixed under rule 8) or the IndexedDB store `tally.sealCheckLog` (browser): `{ "format": "tally-seal-check-log",
  "version": 1, "when": <UTC>, "file": <base name only, no folder>, "sealSha256", "record": <record ID, or null
  unless line 2 passed and the ID matches `parseRecordId`>, "check": <id>, "outcome": "failed" | "passed", "result":
  <key>, "doi": <Z lines only>, "source": <Z lines only>, "tally": <Tally version> }` (pending lines add `"pending":
  true`, `"project"`, `"seq"`, `"prev"`), canonical JSON, one per line. It is unsigned, stays on this computer and is
  never sent anywhere. It is advisory: the person can delete it, so it is shown as "what this copy of Tally found",
  never as proof; the safeguards against cherry-picking are the signed trail and the report rules below. Tally never
  trims it silently: at 5 MB it stops adding and the check shows "The seal check log is full, so this was not
  written. Save or clear the log." **[C18]** The same words go into the "Save this check" text (V19) and the report.
  "Clear the log" is the person's own action, after "Save a copy first?".
Dedupe: a failure is not written again when one for the same (`record`, `sealSha256`, `check`, `result`, `doi`,
`source`) already exists in the same place; a pass of line 12 or a Z line is written only when the latest entry for
(`record`, `sealSha256`, `check`, `doi`, `source`) in that place is not a pass. A failed write is not counted as written and
is tried at the next check.
Under the summary line the screen says where: "Written to the project's activity record.", "Waiting to be signed into
the project's activity record." or "Written to this computer's seal check log." with "Show the log" (file names and
every value escaped, rule 6; control and bidirectional characters removed). If writing fails: "Could not write this to
the log: {reason}." and the list still shows; nothing waits on the log.
**Carrying on.** A failed check never blocks opening, reading, the datasheet, results, figures or export. The analysis
carries the checks with it **[C10]** (data quality review, 19 November):
- Every Tally report (screen 9) and Word export built on a sealed file carries the full list and V3 summary line,
  always, including "Failed: 0" and every not-checked line; it cannot be turned off or edited.
- Lines 1 to 11 and 13 are run again when the report is built, offline, and line 13 runs on the exact bytes analysed;
  "Not checked" is not allowed for line 13 in a report on a data seal.
- **[C12]** Line 12 and the Z lines are not re-run: each shows its latest recorded result with "as of {date} UTC". For
  every deposit recorded for this seal, each Z line with no recorded result reads "Not checked: recorded in this
  project but never compared with Zenodo." and the first page says "Zenodo deposit {doi} recorded but not
  compared."; a report never shows a recorded deposit's Z line as a plain "Not checked".
- **[C16]** A section "Failed checks" lists every discrepancy ever recorded for this seal, with its
  date and source: in the project, every `check.failed` entry signed or pending whose `record` is this record ID
  (whatever its `new` hash, so a failure found on a changed copy is listed) or whose `new` is this `sealSha256`;
  outside a project, the local log's lines for this `sealSha256`. A later "not checked" or pass never removes an
  earlier failure; both are shown, with dates. The first page says "Seal checks: {k} did not pass (see section {s})."
*Test:* a fixture with a changed record in its own project writes one `check.failed` entry, a repeat writes none, a
changed byte writes another; a crafted file that is not the project's writes only to the local log; a file whose
line 2 failed logs `record: null`; the same fixture as a loose file writes one log line and none on repeat; a log write
that throws shows "Could not write" and is written at the next check; a full log shows its notice; a report on a data
seal analysed from a changed file shows line 13 failed; a report after a failure and a later check without the data
file still lists the failure; a report with all lines passing shows the list and "Failed: 0"; a planted note with
an unknown DOI shows "Not compared" and changes no count until accepted; deleting the note of a recorded deposit
still shows its Z block; no network request is made by logging; a crafted file in the project folder whose record ID
has no `record.sealed` event writes only to the local log; a locked project writes pending entries numbered in order
to both copies, a deleted middle entry is signed as "removed" at unlock, and a pending Z1 failure survives to the
trail; two recorded DOIs give two counted Z blocks and neither can be swapped; a Z pass is recorded with its date and
a report shows it "as of" that date; a report on a recorded deposit never compared says so on its first page; a
failure on a changed copy of the project's seal is listed under its record ID; every Z entry, log line and Activity
line names its source; a full log's notice appears in the saved check text.

**V19. The reviewer's view** **[C7]**. Someone opening another person's sealed file (screen 12, "Sealed-file check", or
opening the file in any copy of Tally, with no key and no project) sees the same summary line, the same list in the
same order with the same marks and words, and the same "Not checked" items. Nothing differs between the author's view
and the reviewer's except what was given and where it is logged: the reviewer may add the data file (line 13), the plan file (line 11) and a
deposit, either the note or by pasting the DOI from the thesis or paper into "Compare with a Zenodo deposit: paste its
DOI" (`parseDoi` rules of V12 step 7; the record number is the DOI's digits; one typed DOI per check). A typed DOI is used for this check only
and is not saved as a deposit note. Discrepancies go to the reviewer's own seal check log (V18). "Save this check"
writes a text file through the save dialog only, suggested name `<id>-check-report.txt` when the record ID matches
`parseRecordId` and line 2 passed, else `check-report-<short fingerprint without spaces>.txt`: the V5 block, the summary line, every line as "{position}. {name}: PASSED |
FAILED | NOT CHECKED: {words}", the "Not checked" items, the "Not compared" rows, any V18
notice for this check ("The seal check log is full, so this was not written. Save or clear the log." or "Could not
write this to the log: {reason}."), the Tally version, the UTC time of the check and the line "This text is not proof: check the sealed file again in your own copy of Tally."; nothing from the
data file. *Test:* the author's and the reviewer's lists for one fixture are identical text;
with no key store the reviewer's view works fully and logs locally; a typed DOI runs Z1 to Z5 and writes no note; the
saved text holds every line and no data value.

**V20. What Daniel's answers do not change.** Lines 1 to 13 stay independent of the Zenodo lines; V1's offline and
no-key rules, V8 and V14's consent before any network call, and V2's banned words all stand. Open: question 2 (V15).

**Build plan.** (1) `tally/seal`: `checkReport(file, options)` giving V3 to V7 and V17 lines, the V18 log writer, V9 folder builder, V13 note
reader, V14 line builder from fetched JSON (no network in the module), words; (2) `tally/src-tauri`: HTTP plugin scopes
for V8 and V14 hosts, opener for the Zenodo link; (3) `shared/oscail-format`: carry `tally/seals/<id>.zenodo.json`
opaquely; (4) screens in `tally/prototype`: the report and the reviewer view (V17, V19), the two consent dialogs, the deposit steps; (5) CI job for V10.
Each verified as `docs/PIPELINE.md` section 5 requires (security review for 1 to 3).

### Code changes owed (spec of 19 November, answers C and D and the second set, against code at 565dd7d7)
1. `verdict.mjs` `headlineOf` and `seal.verify.headline.*`: replace with the V3 words (failed count first, always; names
   of failed checks; counts line 12, 13 and Z lines; no "All {n} checks passed.").
2. `zenodo.mjs`: remove the separate Zenodo headline (`zenodoHeadline`, `seal.zenodo.headline.*`,
   `ZENODO_HEADLINE_PLACEMENT`); Z lines join the one list and the V3 count.
3. `seal.verify.status.failed` stays "Failed" (accessible name and saved text only); V4 dependency words become
   "check {i} failed: {name}"; lines carry a mark (tick, large red X, grey dash with "Not checked"); no status sentence.
4. Check names: new keys `seal.check.<id>.name` (1 to 13) and `seal.zenodo.z<n>.name` (none exist today).
5. New line 13 "Data file matches its seal" in `checkLines` and `LINE_DEPENDS` (13 on 2), with its three words.
6. Line 12 and Z1 to Z5 shown before running as "Not checked yet"; N3 (stamped) and N4 (with a deposit) leave the
   "Not checked" list; N4 gains the DOI box.
7. `tally/audit/audit.mjs` `EVENTS`: new events `check.failed`, `check.passed` and `deposit.recorded`; `tally/audit/NOTES.md` section B row 12 ("checking writes
   nothing") is superseded by V18 and needs its owner's update.
8. New seal check log (`seal-check-log.jsonl`, IndexedDB `tally.sealCheckLog`): writer, reader, Tauri file scope.
9. Report and Word export: the "Failed checks" section and first-page line.
10. Reviewer view: "Save this check" text file and the typed-DOI comparison (no note written).
11. `verificationReport` level words (`seal.report.level.*`, including "verified"): not shown on the check screen.
12. `seal.zenodo.step.6` words: "(CC BY 4.0), unless you choose another"; new words for "The deposit is yours..."
    (`ZENODO_DEFAULT_LICENCE` is already `cc-by-4.0`: no change).
13. Review fixes: `deposit.recorded` event at V12 step 7; Z blocks count only for a recorded, typed or accepted DOI,
    consent per DOI; pending trail entries for a locked or read-only project; log size cap,
    "Clear the log", base names only; report re-runs lines 1 to 11 and 13 on the analysed bytes and lists every
    recorded discrepancy; `zenodo.mjs` currently has no per-DOI consent or block limit.
14. Round 2 fixes (C11 to C19): every recorded DOI its own counted block, swapping for note blocks only; new
    `check.passed` event and log `"outcome"` for line 12 and Z passes, shown "as of {date}" in reports; `source`
    (`recorded` | `typed` | `note`) in `check.failed`/`check.passed` `what`, log lines and Activity words;
    "belongs to the project" read from the trail's `record.sealed` events, not the folder; pending entries in
    `tally/audit/pending.jsonl` and the log with `seq` and `prev`, merged and gap-checked at unlock (new result key
    `seal.check.pending.missing`); report history keyed by record ID and `sealSha256`; "recorded but not compared"
    first-page line; log-full and write-failed notices in the saved check text; the "Not compared" row (grey open
    circle, new `seal.verify.status.notCompared` "Not compared", new icon in `shared/icons`) and its separate count in
    the V3 summary; `deposit.recorded` added to `EVENTS` with `check.failed` and `check.passed`.
15. Daniel, 19 November, second set: no "Did not pass this check" anywhere (marks of 1 to 3 words; summary line starts
    "Failed: {k} of {n}"; saved text "FAILED"); installation code out of deposits: `installation` in new records becomes
    a per-seal random stand-in (V15), sealed-file version 4 (`record.mjs`, `seal.mjs` version check, README "Record
    ID" and file versions), the pair kept in storage and the `record.sealed` trail event, versions 1 to 3 refused for
    deposit, `ZENODO_INSTALLATION_CODE_PUBLIC` removed, step 1 words (version 4) drop the installation-code sentence;
    `recordId` sees only the stand-in's record; serials count per project; signature, key list and key date lines
    apply to version 3 and later; trail words "Failed: {name}, record {id}". The trial
    (above, steps 1 to 3) passes the stand-in, not the code, to `planRecord`/`dataRecord`.

### Check list for the screens (one line per check: name, then its status words)
1. Tally sealed file: tick / X / (always runs)
2. Record unchanged: tick / X / Not checked
3. Record ID and statement: tick / X / Not checked
4. Signature (version 3 and later): tick / X / Not checked
5. Signer's key list (version 3 and later): tick / X / Not checked
6. Key in date (version 3 and later): tick / X / Not checked
7. Timestamp matches the record: tick / X / Not checked
8. Timestamp service known: tick / X / Not checked
9. Qualified service (EU trusted list): tick / X / Not checked
10. Not revoked (data stored with the seal): tick / X / Not checked
11. Plan matches (data seals): tick / X / Not checked
13. Data file matches its seal (data seals): tick / X / Not checked
12. Not revoked (checked online): tick / X / Not checked yet: press Check online.
Z1. Zenodo record exists: tick / X / Not checked yet: press Check online to compare with Zenodo.
Z2. Zenodo file is this file: same three
Z3. Zenodo description gives this file's SHA-256: same three
Z4. Zenodo date after the timestamp: same three
Z5. DataCite registration matches: same three
Zenodo deposit {doi} (a note-only deposit not accepted; one row instead of Z1 to Z5): Not compared
Marks (1 to 3 words): tick (Passed), large red X (Failed), grey dash with "Not checked", grey open circle with "Not compared".
Summary line: "Failed: {k} of {n} ({names}). Passed: {p}. Not checked: {q}." and, when any deposit is not
compared, " Not compared: {c} Zenodo deposits ({dois})."; not-compared rows count in none of {k}, {n}, {p}, {q}. In a
report, a recorded deposit's Z lines show their latest result "as of {date}" or "Not checked: recorded in this project
but never compared with Zenodo." Shown in position order 1, 2, 3 ...; ids above are internal.


## Stamp build, fix round (28 November 2026)

- **Sectigo goes over https, though the research says plain http.** `tally/docs/research/2026-11-28-stamp-v1/REPORT.md`, open risk 5, lists Sectigo with DigiCert as a plain-http service. Tally uses `https://timestamp.sectigo.com/qualified` (it answered over https on 28 November 2026, and was already the only address on the Rust allow-list); Sectigo's http address is not on the list. Only DigiCert is plain http. The research file is left as written.
- **Sectigo's anchors.** Two: the qualified CA R35 (the certificate the Spanish trusted list names) and the root R45 above it. R45 was fetched over plain http from the address R35 names as its issuer's and has no second source; it could be compared with the EU trusted-list material or the operating system's store later.
- **Damaged certificates in a reply.** `readResponse` used to skip a carried certificate it could not read. It now refuses the reply (`bad-reply`), reads every certificate strictly (every part well formed, names and key included) and checks the reply's other unsigned parts (SignedData version, the hash list, DER encodings). Check used: one bit changed at every third byte of the three real replies, 5,105 copies, each given to Tally and to `openssl ts -verify` (OpenSSL 3.0.13): Tally accepted none that OpenSSL refused. OpenSSL accepted 74 that Tally refused (Tally is stricter). A sample of the same check runs in `test/stamp-fixes.test.mjs`.
- **Tests-only nonce.** `requestStamp` and `createQueue` take a fixed nonce only as 8 to 32 bytes together with `testNonce: true`; `false` or `null` is refused, so the option cannot switch the nonce off.
