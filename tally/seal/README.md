# Tally seal (tasks 1 to 4 of the real seal)

A self-contained module, `seal.mjs`: plain JavaScript, no dependency, the same file in a browser and in Node 20+.
It makes **no network call** and reads no file. Nothing else in the repository uses it yet (requirements TA-ST-1 to
TA-ST-4 of the master specification; method from `tally/docs/research/2026-11-10 timestamps/REPORT.md`).

## Test
From `tally/seal`: `node --test` (75 tests: `test/seal.test.mjs`, `test/chain.test.mjs`, `test/record.test.mjs`). No install step. Four tests use
OpenSSL if it is installed and are skipped without it; one reads DigiCert's root from `/etc/ssl/certs` and is skipped
without it. `test/forge.mjs` (tests only) makes throwaway authorities and tokens with WebCrypto at test time.

## What it does
| Function | Does |
|---|---|
| `canonicalText(record)`, `canonicalBytes(record)` | The one fixed text (and UTF-8 bytes) of a record |
| `fingerprint(record)` | `{ sha256, sha512, bytes }` of the canonical bytes (WebCrypto) |
| `buildRequest({ hash, alg, nonce, certReq })` | An RFC 3161 request (DER) for that hash; returns `{ der, nonce, alg }` |
| `readResponse(der, { hash, alg, nonce, roots })` | Reads a timestamp reply and refuses it unless the checks below pass |
| `checkStamp(record, der, { alg, nonce, roots })` | The same, starting from the record itself |
| `certificatesIn(der)` | The certificates a reply carries (DER, common names, dates) |
| `recordCode(sha256)` | The 8-character record code from a SHA-256 fingerprint |
| `recordId(date, serial, code)`, `parseRecordId(id)`, `normaliseRecordId(text)` | The record ID of TA-ST-2: `TLY-20261118-0001-G8DWK-35SXX-GT5G8-NW5VT-M6S6J-ZA` |
| `recordIdFor(record, date, serial)`, `checkRecordId(id, record)` | The same from the record; does the ID's code belong to this record |
| `newInstallationCode()`, `isInstallationCode(s)` | A new random installation code (24 characters); is this one |

Every refusal throws a `SealError` with a stable `code` (the page will translate by code through `tr()`).

## Canonical form
RFC 8785 (JSON Canonicalization Scheme), with a stricter input:
- object keys sorted by UTF-16 code unit; no spaces or line breaks; UTF-8 output;
- text escaped exactly as `JSON.stringify` does; numbers written as ECMAScript writes them (`-0` as `0`);
- lists keep their order (order in a list is part of the record);
- **refused**: `undefined`, NaN, Infinity, BigInt, dates, functions, Maps, class instances, lists with gaps, damaged
  text (unpaired surrogates), nesting deeper than 64 and records that refer to themselves.

Text is not Unicode-normalised: the bytes typed are the bytes sealed. Whoever builds a record must store dates as
text and decide what goes in it; this module only fixes the bytes.

## Fingerprint
SHA-256 is the short fingerprint shown to people; SHA-512 of the same bytes is what is sent for stamping (report,
section 4). SHA-256 and SHA-384 requests are also supported.

## What a request contains
Version 1, the hash algorithm name, the hash, a random 8-byte nonce and "send your certificate". 101 bytes for
SHA-512. Nothing about the record, the person or the computer.

## What `readResponse` checks
1. **Status**: granted (0 or 1); anything else is refused.
2. **Imprint**: the reply's hash algorithm and hash equal the ones sent, so the stamp is for this record.
3. **Nonce**: if one was sent, the same one comes back, so the reply answers this request.
4. **Time**: read from the reply and returned as UTC; an impossible or badly formed time is refused.
5. **Signed-attributes digest**: the signed part names a timestamp and holds the hash of the timestamp details, so a
   change to the details alone (time, hash, serial, nonce) is refused.
6. **Signature**: the signature over the signed attributes is checked (WebCrypto) with the key of a certificate
   carried inside the token. RSA (PKCS#1 v1.5) and ECDSA (P-256, P-384, P-521), with SHA-256, SHA-384 or SHA-512.
   RSA-PSS, SHA-1 signatures and other curves are refused as `unsupported-signature`. ECDSA numbers must be in their
   one DER form (no needless leading zero), else `bad-signature`.
7. **Signer's certificate link**: the signed attributes must name that same certificate by its hash (ESS
   signing-certificate: version 2, or version 1, which is SHA-1 by definition; if both are present both must
   agree), and the signer's issuer and serial number must be that certificate's. A token with no certificate, no
   link, or a swapped certificate (even one with the same key) is refused. The signer must be named by issuer and
   serial number (SignerInfo version 1); a signer named by key identifier is refused (`unsupported-signer`).
8. **Key strength** (`key-strength`): every key used, the signer's and (with roots) every issuer's, is RSA of at
   least 2048 bits with a public exponent of at least 65537 and odd, or ECDSA on P-256, P-384 or P-521; else `weak-key`.
9. Structure: DER lengths in their shortest form, definite lengths only, exactly one signer, version 1 details, no
   repeated nonce or accuracy, no bytes left over, at most 1 MB, at most 16 certificates.

With trusted roots (`roots`, below), also:

10. **Certificate chain** (`certificate-chain`): a path from the signer's certificate to one of the given roots,
    through the other certificates in the token. Each link: the issuer's name equals, byte for byte, the name the
    certificate below names as its issuer, and the issuer's key verifies that certificate's signature (same
    algorithms as in 6; the algorithm named inside and outside the certificate must agree). Every issuer must be a
    certificate authority (basic constraints, CA true), may sign certificates if it states key usage, must not be
    past its path length, and, if it limits its purposes, must allow timestamping. Any certificate in the path with a
    critical extension other than basic constraints, key usage or extended key usage is refused. At most 6
    certificates in a path and 64 signature checks per token.
11. **Validity at the stated time** (`validity-at-time`): every certificate in the path, the trusted root included,
    was in date at the time the token states (start and end inclusive; the token's accuracy is not added).
12. **Timestamping purpose** (`timestamping-purpose`): the signer's certificate has extended key usage, marked
    critical, with timestamping as its only purpose (RFC 3161 section 2.3), and, if it states key usage, allows
    signing (digital signature or non-repudiation).

The result holds `signer: { certificate, index, key, hash, link }`; `link` is `ess-v2` or `ess-v1-sha1` (Sectigo's
qualified service sends version 1 only, so version 1 is accepted and reported, not hidden). Why the SHA-1 link is
acceptable once the chain is checked: the certificate is also bound by issuer and serial number, its key must verify
the token, and it must chain to a trusted root; to swap it, an attacker would need the authority to sign a second
certificate made to collide with the first. With roots it also holds `trusted: true`, `chain` (the certificates of
the path as DER, signer first, root last: what the app stores with the stamp, report section 4) and `anchorIndex`
(which of the given roots). `certificatesIn(reply)` lists the certificates a reply carries, with common names and
dates, so the app can store them and show them (the names come from the file: escape them before showing).

## Error codes
`refused`, `no-token`, `bad-der`, `bad-reply`, `bad-bytes`, `bad-hash`, `bad-hash-name`, `bad-nonce`, `bad-time`,
`not-a-timestamp`, `content-mismatch`, `imprint-mismatch`, `nonce-mismatch`, `no-certificate`, `no-signer-link`,
`signer-mismatch`, `unsupported-signer`, `unsupported-hash`, `unsupported-signature`, `bad-certificate`,
`bad-signature`, `weak-key`, `no-webcrypto`. With roots: `no-trust-anchors` (roots missing or not a list of
certificates; pass `roots: false` to skip the chain on purpose), `bad-trust-anchor` (a given root cannot be read),
`untrusted` (no path reaches a given root), `chain-broken` (an issuer with the right name did not sign the
certificate below it), `not-a-ca`, `path-too-long`, `not-valid-at-time`, `not-for-timestamping`,
`unsupported-critical-extension`. If several paths fail, the first specific reason is given.

## Trust: where the roots come from
This module holds **no trust list of its own**: the caller passes the trusted roots (`roots`, a list of DER
certificates). A trusted root is a name and a key; it need not be self-signed, and the signer's own certificate may be
one (an EU trusted list can name a timestamp unit's certificate directly). The app will take them from **the service
list** (report, "Decided by Daniel": Sectigo qualified, then BOSA, DigiCert, FreeTSA; editable, and updated with
Tally): each service on the list carries the root certificate(s) its tokens chain to, shipped with Tally as data and
updated with it; a service the user adds needs its root added too. The operating system's store is not used: it is
built for web sites, differs between Windows, Mac and Linux, and does not hold Sectigo's timestamping root. Checking
qualified status against the EU trusted list on the stamp date is a later task (`trusted-list` in notChecked).
Without roots, `readResponse` refuses (`no-trust-anchors`); `roots: false` checks the token's own signature only.

## What a pass means, and what is NOT checked
**With roots** (`trusted: true`): this token is for this fingerprint, and it was signed by a certificate made for
timestamping, in date at the stated time, that chains through certificate authorities to one of the roots the caller
trusts. A screen may say "verified against <the service's root>", naming the root. Still **not checked**
(`notChecked: ['revocation', 'trusted-list', 'policy']`):
- **Revocation** (OCSP, CRL) in `readResponse`: nothing is fetched. Revocation data stored with a seal are checked by
  `verifyFile` (task 7, "Revocation", below).
- **The EU trusted list** (qualified or not, on the stamp date).
- **The policy** identifier and the TSA name field.
- Name constraints, certificate policies and policy constraints in the chain are not processed; a certificate that
  marks any of them critical is refused, so they cannot be silently ignored. Names are compared byte for byte (no
  RFC 5280 name normalisation), which can refuse a valid chain but never accepts a wrong one.
- The time is not compared with today: a token stating a future time passes if the certificates were valid then.
- The time is the one the service states. A service whose key was later stolen could state a past date; only
  revocation data (above) would catch that.
- A signer certificate that is also a certificate authority is accepted (RFC 3161 does not forbid it); it must still
  chain to a trusted root and carry timestamping as its only purpose.
- Certificate dates before 1970 (UTCTime years 50 to 69) are refused as `bad-certificate`: over-strict, never unsafe.
- The outer status (0 or 1) and anything outside the signed part, other than the certificates, can be changed
  without being noticed; nothing relies on them.
- If the caller gives no nonce, the nonce is not compared (`nonceChecked: false`).

**With `roots: false`** (`trusted: false`): only that the token was signed by the key of the certificate inside it
and is for this fingerprint. Anyone can make a certificate (a made-up authority's token passes this way), so such a
result must never be shown as "verified"; `notChecked` then also lists `certificate-chain`, `timestamping-purpose` and
`validity-at-time`.

## Record ID and installation code (Daniel, 18 November 2026; ID made unique across users the same day)
**Record ID (sealed-file version 2):** `TLY-YYYYMMDD-NNNN-CCCCC-CCCCC-CCCCC-CCCCC-CCCCC-CK`, for example
`TLY-20261118-0001-G8DWK-35SXX-GT5G8-NW5VT-M6S6J-ZA`.
- `YYYYMMDD`: the UTC day (to agree with the timestamp). `NNNN`: the serial, 1 to 999999, at least 4 digits,
  counted by the app (not by this module). `C` (26): the record code. `K`: a check character.
- **Record code:** the first 130 bits of the SHA-256 fingerprint of the record's canonical bytes, as 26 characters of
  Crockford base 32 (`0-9` and `A-Z` without `I L O U`), most significant bit first. Only capitals.
- **Check character:** Luhn mod 32 over the date digits, the serial digits and the code. It catches every single
  wrong character (tested on all 837) and most swaps; it is for typing mistakes only. Mod 32 keeps the symbols
  `* ~ $ =` of Crockford's own mod-37 check out of the ID.
- The ID is made from the sealed bytes, so it is **not inside them**: it is stored beside the record and its stamp.
  `checkRecordId` recomputes the code and compares the ID's date and serial with the record's.
  `normaliseRecordId(text)` reads an ID as typed from paper (any case, spaces or dashes, O for 0, I or L for 1).
  `verifyFile(file, { expectId })` compares a typed ID with the ID this record makes.

**Why this length (requirement: every stamped code unique across all users; no registry, rule 1).** The record
holds the installation's random code, so two users' records differ in their bytes and so in their fingerprints;
the ID shows part of the fingerprint. With 40 bits (version 1), among a billion records about one pair would share
an ID by chance (records cluster on the same days and low serials), and anyone could make a record with a chosen
40-bit code in about an hour of hashing. With 130 bits: chance of any repeat among a billion records about 4 in
10^22 (worst case: all on one day with one serial); making a record that matches a given ID takes about 2^130 tries;
making two records of one's own that share an ID about 2^65. Chosen by two independent reviewers (one round; 125 or
130 bits, the safer kept): `pipeline/tally-v1/QUESTIONS.md`, 18 November 2026. The date and serial add no
uniqueness (anyone can choose them); they are kept for reading and order.

**Version 1 files** (8-character code, `TLY-YYYYMMDD-NNNN-CCCCCCCC`) are still read and verified; a version 1 file
must carry a short ID and a version 2 file a long one, never mixed. New seals are always version 2. A short ID counts
only for a record dated on or before `LAST_SHORT_ID_DAY` (18 November 2026, the only day short IDs were made), so a
later version 2 file cannot be relabelled version 1 to be checked against 40 bits; a version 1 file that verifies
carries the message `short-id`. Left open: a record dated 18 November could still be relabelled (shown by `short-id`).

**Installation code:** 24 characters of the same alphabet, from 120 bits of the system's secure random source
(`crypto.getRandomValues`). The function takes no input, so nothing personal can go in it. The app makes it once
per installation, keeps it, and puts it inside every record it seals; it is sent nowhere else. Lost or reinstalled:
a new code, which is safe. It tells installations apart; it does not say who anyone is and is not proof of
authorship (anyone holding a record can copy it, and then has the same record, whose timestamp is the earlier one).

## Fixtures (`test/fixtures/`)
- `sample-plan.json`: an invented plan.
- `sectigo.tsq`, `sectigo.tsr`: the request this module built and the **real reply** from Sectigo's qualified
  service (`http://timestamp.sectigo.com/qualified`), 18 November 2026, 17:16:41 UTC. Only the 101-byte request
  was sent. `digicert.tsq`, `digicert.tsr`: the same from `http://timestamp.digicert.com`, same second.
- `local-ecdsa.tsr`: an ECDSA P-256 reply made on the build machine, offline, by `openssl ts -reply` with a
  throwaway test authority (`local-ecdsa-ca.der`; its private keys were not kept). It answers
  `openssl-no-nonce.tsq`. `local-ecdsa-other-cert.der`: a second certificate with the same key, issuer and serial
  number, for the swapped-certificate test. Neither is a real authority.
- `openssl-no-nonce.tsq`: a request for the same hash made by OpenSSL 3.0.13 (`openssl ts -query -digest <hash>
  -sha512 -cert -no_nonce`); the module's output is compared with it byte for byte.
Second route for the signature (in the tests): `openssl cms -verify -noverify` accepts both real tokens and refuses
them with one changed signature byte; `openssl ts -verify` accepts the local ECDSA reply against its test authority.
Browsers (task 3, 18 November): the whole test file, in headless Chromium 157 through Playwright, with the Node
modules replaced by small shims (fixtures preloaded; Node's own hashes precomputed as the second route): 38 pass,
0 fail, 2 skipped (the OpenSSL ones). **WebKit was not run**: it is not installed on the build machine. Node 22:
40 pass. Security reviews of tasks 1 and 2 (both PASS): `checks/`.
**Roots used in the tests (task 4), no network call:** Sectigo: "Sectigo Qualified Time Stamping CA R35", taken
from the token's own chain. Sectigo's root above it (Root R45) is neither in the token nor in the Ubuntu store of the
build machine, so the test anchors one level lower; R35 is the authority that issued the signer. DigiCert: "DigiCert
Trusted Root G4", taken from the token's own chain (a copy cross-signed by an older DigiCert root; same name and key),
and, in a second test, the self-signed G4 from the operating system's store (`/etc/ssl/certs/DigiCert_Trusted_Root_G4.pem`,
Ubuntu's `ca-certificates`), read at test time, not copied into the repository.
**Second route for the chain:** `openssl ts -verify -digest <hash> -CAfile <root>` (OpenSSL 3.0.13; `-partial_chain` for
the two roots that are not self-signed) accepts both real tokens with their roots and refuses each with the other's
root, as the module does. On made-up chains (with `-attime` at the token's time) OpenSSL accepts the good one and
refuses an expired signer, a signer without the timestamping purpose, a non-CA intermediate and a path-length breach,
as the module does. The browser run was not repeated for task 4.
Independent checks at the time of writing (task 1): `openssl ts -query -text` and `openssl ts -reply -text` read the
request and both replies and gave the same hash, nonce, time, serial and policy; the module was also run once in
Chromium (same fingerprint, same result). WebCrypto needs a secure context (https, localhost, the desktop app).

## Licence
MIT, Copyright (c) 2026 Daniel Brady. No third-party code; the approach follows Gloss's `sign.js` (same project).

## The seal record (task 5, `record.mjs`, 18 November 2026)
No screen, no network. Tests: `test/record.test.mjs` (20). Review: `checks/2026-11-18 security review task 5.md`.

| Function | Does |
|---|---|
| `planRecord(input)` | The plan record: `kind` `tally-plan`, `format` 1, `program` {name Tally, version}, `questionSet` {id, version}, `installation`, `date` (UTC day), `serial`, `answers`, `derived`. Nothing else |
| `dataFingerprint(data)` | SHA-256, SHA-512 and size of the data (a plain object's canonical bytes, or a file's bytes) |
| `dataRecord(input)` | Refuses a fingerprint `dataFingerprint` marked simulated (`simulated-data`). The data seal's manifest: `kind` `tally-data`, `format` 2, program, installation, date, serial, `data` (its fingerprint), `plan` {id, sha256, sha512, token (base64 or null)}, `values` (below). Checks the plan file first |
| `sealFile(record, stamp?)` | The sealed file. `stamp`: `{ reply, nonce, roots }` (roots `false`: keep the token without a verified root). A reply that fails is refused, never stored |
| `fileText(file)` | The text to save (keys sorted, indented) |
| `verifyFile(file, { roots, plan, expectSha256, expectId })` | Recomputes everything; never throws on a bad file |
| `statementFor`, `parseFileText`, `toBase64`, `fromBase64` | Parts of the above |

**Value statuses (record format 2, 19 November 2026).** A data record lists each value that had a status at the seal,
inside the signed bytes (the record's fingerprint, the stamp and the person's signature all cover it):
`values: [{ value, status, reason, entry }]`. `value`: the value's place in the sealed data as the datasheet names it
(1 to 64 printable ASCII characters). `status`: `questioned` (checked at entry and kept; `reason` is the person's
answer; TA-DS-5), `excluded` (TA-DS-3, TA-R-7), `corrected` (through the correction box; the old value is in the trail
entry; TA-SH-4), `missing` (no value: died, lost, missed, no value possible, or a declared missing code, as the reason;
TA-D-4). `reason`: required, 1 to 500 characters, trimmed, at least one letter or digit, none of the hidden characters
keys.mjs refuses in names (written out as code points, the same in every engine) nor private use. `entry`: the trail
entry that recorded it, as `audit.mjs` `entryHash` (SHA-256 hex); required for questioned, excluded and corrected
(TA-SH-10: the action waits for its entry; for a correction the old value is only there), null allowed for missing.
One form only: sorted by value, then by status in that order; a value may carry more than one status, never the same one
twice, and a missing value is never also questioned or corrected; at most 100 000 entries. `values` is a required input:
an empty list says no value had a status, and leaving it out is refused, never read as "none". A restored value has no
status. Exclusions made after the data seal (the Result screen) are in the trail only. **Blocking** (`BLOCKING_CODES`,
words `seal.refused.<code>`): `question-open` (a value questioned with no answer, or one with no letter or digit) and
`simulated-data`. Other refusals: `bad-values`, `bad-status`, `status-needs-reason`, `status-needs-entry`. verifyFile
re-checks the list's form (anything else is `unreadable`) and, only when the record matches its fingerprint, says
`values-with-status` {questioned, excluded, corrected, missing} (counts), `no-value-status`, or, for a format 1 data
record, `value-status-not-recorded`. **Format 1** data records (no `values`) still verify unchanged when dated on or
before `LAST_FORMAT1_DATA_DAY` (2026-11-19); a later one is `unreadable`, and `sealFile` and `signSeal` no longer write
format 1 data records (`unsupported-format`), so new data cannot be sealed in the old form to leave statuses out
(security review, 19 November 2026). `test/fixtures/format1-data.json` and `format1-plan.json` were made by the code
before this change. Plan records stay format 1. The value place has no fixed grammar here: the datasheet's own cell
name is used, and a checker maps it with the datasheet. Not checked: that a value place exists in the data (the data are not in the seal, only their
fingerprint), that an `entry` is in any trail (check with the trail), and that a reason names no person (as for answers).
Tests: `test/record-statuses.test.mjs` (9) and two Chromium cases in `test/browser.test.mjs`.

**Sealed file:** `{ format: "tally-seal", version: 1, id, record, fingerprint {sha256, sha512, bytes}, stamp, statement }`.
`stamp` is null or `{ alg: "SHA-512", token, time, root, rootSha256 }` (root: the DER root it was verified against, or
null). `statement`: codes with values: no token gives exactly `sealed-locally`, `no-outside-timestamp`,
`does-not-prove-science`. With a token: `timestamped` {time}, then `verified-against-root` {root: its SHA-256} or
`root-not-verified`, then `not-checked` {items}; a data seal adds `data-under-plan` {plan, planTimestamped}.

**verifyFile checks:** shape (exact fields at every fixed level; a repeated JSON field refused); record against its
stored fingerprint; ID (code from the recomputed fingerprint, date and serial from the record); token against the
recomputed SHA-512 (`matches`, `other-record`, `invalid`; stored time equals the token's; not before the record's
day); root (`verified` against a caller's root, `not-given`, `untrusted`); the root the file names really ends the
token's chain (`storedRoot`, a check of the claim, never trusted); the statement equals what the fields support; a
data seal's embedded plan token is for the plan it names (a version 1 or 2 plan's record SHA-512; a version 3 plan's
body, `stampImprint`, which only the plan file gives: without it such a token reads `planToken` `not-checked`,
message `plan-token-needs-plan`), and with `plan` given, that plan file verifies and its fingerprint, ID and token are
the ones named; the data stamp is not earlier than the plan stamp (`planOrder`, else `data-stamped-before-plan`, a
failure). A data seal whose plan token is `none` or `not-checked` is never `verified`: it is capped at `stamped` and
the report's headline says the plan's time is not shown to come first (security round 2, 19 November 2026). Levels: `unreadable`, `changed`, `local`, `stamped`, `verified`.
Messages: `{ code, values }` only.

**What it does not prove:**
- `local`: the fingerprint is the file's own; a forger can recompute it and the ID (`self-consistent-only`). Only a
  token, or a fingerprint held elsewhere (`expectSha256`), shows it was not.
- `stamped`: who signed the token is not checked; never show as "verified".
- A data seal checked without its plan file is `ok` with `checks.plan` `not-given`: a screen must show the plan check
  beside the level (review finding 4).
- `answers` and `derived` are free in shape; a guard refuses field names like name, email, ORCID, but an answer's text
  could still name a person: the question set must not ask for names.
- Revocation, trusted list, policy: as for tokens (above).
**Fixtures:** the two real tokens were made for `sample-plan.json`, which is not a record in this format, so token
paths are tested with a made-up authority (`test/forge.mjs`); the real Sectigo token is used as "a token from another
record". Browser and WebKit runs: not done for task 5.

## EU trusted list (task 6, `trustlist.mjs` and `qualified.mjs`, 18 November 2026)
No screen, no network. Tests: `test/trustlist.test.mjs` (21). Where it lives: `docs/DECISIONS.md`, 2026-11-18 (here
until a second program uses it, then `shared/`; it imports nothing from Tally).
**What `trustlist.mjs` checks** (bytes in, codes and values out; the caller fetches every list):
- The EU list's XML signature (enveloped, exclusive canonicalisation, XAdES) against the six certificates of Official
  Journal notice C/2026/1944, copied from Gloss (a test checks each SHA-256 against the notice and against Gloss's copy).
- Key changes: the pivot lists the EU list names above the notice, oldest first, each signed by the keys the one before
  named, at the Commission's pivot address only; a missing, broken or moved one is refused. A newer notice gives
  `newer: true` (the anchor then needs updating, as Gloss's comment says).
- Each national list against the certificates the checked EU list names for that address; its territory must match.
  A list at an address the EU list does not name is refused (`not-named`).
- Data are read only from the signed part, by namespace and path: never from inside the signature element (an
  unsigned `ds:Object` there could otherwise add services). A reference to an identifier used twice is refused.
- Its own XML reader: UTF-8 only, no DOCTYPE (so no entity expansion), the five predefined entities, depth and size
  limits. Canonical form identical to `xmllint --exc-c14n` on the real lists and a tricky sample (test), and to lxml.
- Returns every service that is or was of type QTST: provider, name, certificates, status, start, history, list date.
**What `qualified.mjs` checks:** `qualifiedStamp(services, reply, { hash, nonce })` runs the token's own checks
(`readResponse`, roots false: these throw as before), then the chain with the qualified services' certificates as the
only roots, then the status of that service at the token's stated time: qualified only if that entry was of type QTST
and **granted** then. Withdrawn before the date: `not-granted-at-time`; listed after: `not-yet-listed`; no chain to a
listed service: `not-on-list` (with the seal's chain code). Another path is tried if the first anchor was not granted.
`qualifiedStatement(result)` gives the code `qualified-eu-trusted-list` (service, provider, country, time, list date)
only when qualified; otherwise null and the seal's own statement stays as it is. `record.mjs` is unchanged.
**Not checked:** revocation (OCSP, CRL) of the service's certificates; the lists' freshness (`nextUpdate` is returned,
not enforced: status on a date after the list was issued is read from that list); the policy; SHA-1 list signatures
are accepted, as in Gloss. Statuses other than granted (pre-2016 "accredited") never count as qualified.
**Fixtures (`test/fixtures/trust-lists/`):** `EU-lotl-2026-10-15.xml` copied from Gloss
(`gloss/test-samples/trust-lists/`); `EU-lotl-2026-11-09.xml` fetched once from https://ec.europa.eu/tools/lotl/eu-lotl.xml
on 18 November 2026 (sequence 398; © European Union, CC BY 4.0 under Decision 2011/833/EU). `ES-2026-11-04.xml`:
Spain's list (https://tsl.digital.gob.es/TSL.xml, sequence 190, issued 4 November 2026, 3.5 MB), fetched 18 November
2026 and committed (task 7) under Spain's general reuse conditions (attribution; credits and the pages read:
`tally/THIRD_PARTY_LICENSES.md`, "Trusted lists"). With it, today's real Sectigo token is a qualified stamp: ES,
Sectigo (Europe) SL, "Sectigo Qualified Time Stamping CA R35", QTST granted since 2021-05-05; with the EU list
only, it is `not-on-list`. Iceland's list was removed on 20 November 2026 (no reuse terms found). DigiCert's
token is `not-on-list` (not an EU qualified service).
**Second route:** lxml exclusive canonical form and `openssl dgst -verify` accept the signatures of the real lists
(against the certificate inside each list; the binding to the Official Journal and EU list is this module's own).
**Security review (task 6):** FAIL on two points, both fixed with tests (memory use of the XML reader on hostile
lists; a certificate counted only if it was the service's identity in the entry in force at the token's time). Verdict
word for word and the fixes: `checks/2026-11-18 security review task 6.md`. `node --test` now reports 99 (seal 40,
chain 14, record 20, trusted list 24, plus `forge.mjs` counted as a file); Spain's list is committed since task 7.

## Revocation (task 7, `revocation.mjs`, 18 November 2026)
No screen, no network: the caller fetches OCSP responses or CRLs just after stamping and passes them to `sealFile`
(`stamp.revocation: [{ kind: 'ocsp' | 'crl', der }]`, needs `roots`). Tests: `test/revocation.test.mjs` (22).
**File format:** `stamp` may gain `revocation: [{ kind, data (base64) }]` (1 to 32 items) beside a root; the statement then
adds `revocation-data-stored` {items}. A file without it is unchanged and verifies as before.
**`checkRevocation(chain, items, t)`** (chain as `readResponse` returns it; t the token's time):
- OCSP (RFC 6960): status successful, basic type; the answer must name the certificate (serial, issuer name hash, issuer
  key hash; SHA-1 or SHA-2 identifiers); signed by the issuer's key, or by a responder certificate the issuer signed,
  marked for OCSP signing, in date when the response was produced, carrying id-pkix-ocsp-nocheck; status good.
- CRL (RFC 5280): v2 or v1; signed by the issuer (cRLSign if key usage is present); must not list the serial. Delta
  CRLs, CRLs limited to some reasons, indirect and attribute CRLs are refused; a CRL limited to distribution points
  covers a certificate only if one name matches its own CRL distribution points (6.3.3 b.2.i); only-CA and only-user
  scopes are honoured. Any critical extension not read here is refused.
- Current at t: issued while the certificate was in date, and either in force at t (thisUpdate <= t <= nextUpdate) or
  issued after t but within 24 hours (so a revocation before t would show).
- Expired certificates (19 November 2026): data issued after a certificate's notAfter speak for it only when they say
  they still report on it: a CRL's ExpiredCertsOnCRL (X.509, 2.5.29.60) or an OCSP single answer's archiveCutoff
  (RFC 6960 4.4.4; only in `singleExtensions`, as the RFC requires; elsewhere it is ignored) at or before notAfter.
  Each is read strictly: one DER GeneralizedTime in whole seconds, nothing after it, a critical flag only as DER TRUE
  (either flag value is accepted, since the extension is understood), not later than the CRL's thisUpdate or the
  response's producedAt; anything else makes the whole item unreadable (`revocation-bad-data`, never good). A date
  after notAfter, or no extension, leaves the old rule. `checkRevocation` reports `retained: true` per certificate (and
  in the details of `certificate-revoked`) when every item covering it carries such a date. Data issued after the
  certificate expired must also be issued while its issuer was in date.
- Refused: unreadable (`revocation-bad-data`), wrong key (`revocation-wrong-signature`), about no certificate of the
  chain (`revocation-other-certificate`), not current (`revocation-stale`), OCSP "unknown"; `certificate-revoked`
  (with index, name, time, reason) wins over all and is reported whatever the revocation time (safe side).
- Coverage: every certificate except the trusted root. The root is the caller's choice; its own revocation is not
  checked (for Sectigo the tests anchor at CA R35, whose revocation by Root R45 is therefore not checked).
**`verifyFile`** gives `checks.revocation`: `not-revoked` with message `not-revoked-by-stored-data` (words: "not revoked,
by data stored with the seal") only when every certificate below the root is covered; `not-covered` with message
`revocation-not-covered` {certificates: names}; `not-checked` (`revocation-not-checked` {reason: no-data,
chain-not-verified, only-trusted-root}); `revoked` and `invalid` are failures (level `changed`). `notChecked` drops
`revocation` only for `not-revoked`. Names come from certificates: escape before showing.
**Not checked:** a delegated responder's own revocation (it must carry no-check instead); the trusted root's
revocation; OCSP nonces (stored data are not fresh requests); the qualified path (`qualifiedStamp`) does not use
stored data yet; nothing re-checks status after sealing (renewal, RFC 4998, is later work).
**Fixtures:** `test/fixtures/revocation/`, made offline by `tools/make-revocation-fixtures.mjs` (OpenSSL 3.0.13; made-up
root, intermediate, signer, responders; keys not kept). `test/fixtures/real-revocation/`: real OCSP responses and CRLs
fetched 18 November 2026 at 21:09 UTC: Sectigo's OCSP for "Time Stamping Signer #3" and CA R35's CRL; DigiCert's OCSP
for the 2026 signer and for CA1, CA1's CRL and Trusted Root G4's CRL. Only the OCSP requests were sent (made with
`openssl ocsp -reqout -no_nonce`: the certificate's serial and SHA-1 hashes of its issuer's public name and key); the
CRLs are public files fetched with a plain GET. All show the real tokens' certificates not revoked.
**Second route:** `openssl ocsp -respin` and `openssl verify -crl_check -attime` agree with the module on every local
case and give the expected reason (good, revoked, no status, wrong signer, missing OCSP signing, different CRL scope,
CRL expired, CRL signature failure); for CRLs issued just after the token both are asked at the CRL's own date, as
OpenSSL has no 24-hour allowance. On the real data `openssl ocsp -respin` and `openssl crl -verify` agree.
**Review:** PASS, four pieces of advice, all taken with tests: `checks/2026-11-18 security review task 7.md`.
`node --test`: 121 pass (seal 40, chain 14, record 20, trusted list 24, revocation 22, forge counted).

## One verdict and the report (task 9, `verdict.mjs`, 18 November 2026)
`qualifiedFile(services, file, { plan })`: one verdict for a sealed file, with five parts, each `{ status, reason, values }`:
`file` (verifyFile: record, ID, statement), `plan` (data seals only: plan given, matching, stamped at the data seal,
itself qualified), `timestamp` (the token is for this record), `qualified` (qualifiedStamp: chain to a QTST granted at
the token's time), `revocation` (checkRevocation on the stored data, over the chain that ends at the listed
certificate). Verdict `qualified` only when every part passes; revocation may instead be `not-applicable` when the
signer is itself the listed certificate (its list status at that time is the check; EU lists usually list the
timestamp unit's own certificate). `not-qualified` when a part failed; `incomplete` when nothing failed but something
was not checked or not covered. `not-checked`, `not-covered` never count as passed. Never throws on a bad file.
`verificationReport(result, tr, { file, qualified })`: verifyFile's result as report lines (summary with record ID,
kind, date, SHA-256 fingerprint, time; failed; checked; not checked; messages; the qualified parts; the limit line).
A check is listed as checked only when it passed. Every value reaches `tr` HTML-escaped; keys are `REPORT_KEYS` and
`seal.<message code>`; the page's words file supplies the text. The verdict shown is recomputed from the parts.
Not checked: the report has no words file yet (the verification page task brings it); no browser run.
Review: `checks/2026-11-18 security review task 9.md` (FAIL, fixed once). `node --test`: 131 pass.

### Check lines (NOTES.md, "Seal verification...", Part 1: V1 to V8; 19 November 2026)
`checkLines(file, opts, tr)` reads the file once, runs `verifyFile` and `qualifiedFile` on the same text and returns
`{ headline: { text, detail }, summary, lines: [{ n, status, statusText, text }], notChecked: { heading, items: [{ id,
text, button, action }] }, text }`. One line per check that applies (V2, V6): 1 file readable, 2 record unchanged,
3 record ID and statement (a typed ID or fingerprint from elsewhere is compared here too), 4 to 6 signature, key list
and key in date (version 3 only), 7 timestamp, 8 timestamp service (the caller's `roots` only: a root stored in the
file is never trusted by being there), 9 EU trusted list, 10 revocation by stored data (on the chain to the caller's
root; left out when the signer is itself the root or the listed certificate), 11 plan (data seals), 12 online
revocation once run. Each line is `passed`, `failed` or `notChecked`; a line whose dependency (`LINE_DEPENDS`, V4)
failed or was not checked says so instead, but an own failure is never hidden by a dependency that was only not
checked. `headlineOf(statuses, m)` counts lines only (V3) and gives "All {n} checks passed." only when every line
passed; never "verified", "valid", "trusted", "authentic" or "genuine" (`words.test.mjs`, V2). A safety net: if
`verifyFile` found anything that does not hold and no line failed, the result is "This file could not be checked."
The "Not checked" list N1 to N5 (V7) always shows; N3 offers "Check online" (`action: 'revocation'`), N4 the Zenodo
check (`opts.deposit`, `opts.depositChecked`; V14 itself is not built here).

Online revocation (V8): `onlineRevocationPlan(file, { roots }, tr)` gives the question to ask, the hosts, and per
certificate below the root one request: an OCSP request (one CertID, SHA-1, no nonce) to the responder its Authority
Information Access names, or else the CRL its distribution point names (http or https only). Nothing is sent here.
After the person agrees, the caller fetches (Tauri HTTP plugin limited to those hosts) and passes
`opts.online = { nowMs, answers: [{ index, der } | { index, error }] }` to `checkLines`; line 12 is read with
`checkRevocation` at `nowMs`, per certificate: revoked before the stamp, or for key compromise, CA or AA compromise,
unspecified, no reason or any reason other than superseded, cessation of operation and affiliation changed: failed;
withdrawn after the stamp for one of those three: passed; on hold, expired, stale (`producedAt` over 24 hours, or
outside `thisUpdate` to `nextUpdate`, asked of a withdrawn-after answer too), unreadable, about another certificate or no answer: not checked. Line 11 shows a plan that is not qualified (or not fully checked) as not checked: the plan's own stamp is shown by checking the plan file itself (V6). An expired certificate is "not checked" unless its answer is `retained` (ExpiredCertsOnCRL or archiveCutoff at or
before its notAfter, above); then it reads passed, withdrawn or failed like any other. Tests: `test/revocation-expired.test.mjs` (expired certificates), `test/verdict-lines.test.mjs` (one per V1 to V8, plus escaping), `test/browser.test.mjs`
(Chromium equals Node).

## Personal keys (identity task 2, `keys.mjs` and tally-seal version 3, 19 November 2026)
Built from NOTES.md, "Seal identity specification" (S2 to S8). Rust only signs (task 1); everything here is JavaScript, the same in Node and Chromium. Ed25519 checks use `vendor/noble-ed25519-3.2.0.mjs` (@noble/ed25519 3.2.0, MIT, unchanged) with `{ zip215: false }`: non-canonical S, non-canonical point encodings and small-order keys are refused. Tests: `test/keys.test.mjs` (20, one skipped until task 1's Rust fixtures are pushed) and `test/keys-browser.test.mjs` (Chromium equal to Node).

| Function | Does |
|---|---|
| `keys.mjs`: `newKeyList`, `joinRequest`, `addKey`, `revokeKey`, `revocationNote`, `withStamp` | The writer side. Each takes `sign(kind, payloadBytes)`, the page's call to Rust's `seal_sign`, and checks the signature it gets back before returning |
| `keys.mjs`: `checkKeyList`, `checkJoin`, `checkNote`, `continues` | Check 7 (and 8, with a stamp checker passed in) on a whole list; checks 1 to 4 on a join request or note; S2 continuation (stamps ignored) |
| `record.mjs`: `signSeal(record, { keys, key, sign })` then `sealFile(record, stamp, signed)` | A version 3 file. `signSeal` returns `{ body, sha512 }`: the outside timestamp dates the signed body (S7), so it is requested after signing |
| `record.mjs`: `verifyFile(file, { ..., keyList, revocations })` | S8 in order. `checks.signature` (checks 1 to 5; failing makes the level `changed`) and `checks.signer` (6 to 14; `refused` makes the level `changed`, with its own headline, sets `ok` false and refuses question 1); check 12 is a warning. Versions 1 and 2 verify as before, with "names no signer" |

Choices: `sealFile` without `signed` still writes version 2, so callers not yet moved to personal keys (the trial screens, task 4) keep working; the screens are to pass a signature once task 1 is merged. Check 5 (the key list swapped) cannot be told apart from check 4: the seal signs the list's hash and the file does not store it, so both read `sig-invalid`. Stripping the signature from an unstamped version 3 file gives what it then is, a local version 2 seal that names no signer; from a stamped one, the stamp no longer fits. An event stamp is checked as a seal stamp (against the caller's roots when given). `record.mjs` loads `keys.mjs` on first use (dynamic import), so its static imports stay the two the trial build (`tally/prototype/build.mjs`) inlines; where it cannot be loaded (the trial page's rules), a version 3 file reads unreadable, never a throw. The trial build will need `keys.mjs` and the vendored library added before its screens can sign (task 4). Review: `checks/2026-11-19 security review identity task 2.md`.
After review round 1 (19 November): a seal's time and an event stamp's time are relied on only when the token's signer chains to a root the caller gave; without roots, checks 11, 13 and 14 treat the seal as undated. Event dates never go backwards.

## Network side (desktop program, `tally/src-tauri/src/seal_net.rs`, 19 November 2026)
This module still makes no network call. The desktop program fetches for it with two commands, each refused unless
the page passes the person's consent and the person has allowed that service in the system dialog Rust shows
(`src/net_consent.rs`, once per service per run of Tally; `seal_net_consents()` lists the answers and
`seal_net_revoke(key?)` forgets one or all, for Settings): `tsa_request(url, derRequest, consent)` (base64 TimeStampReq of the shape
`buildRequest` makes, to `https://timestamp.sectigo.com/qualified` only) and `trust_list_fetch(which, consent)`
(`"eu"`, `"eu-pivot-<n>"`, `"ES"`; https only). Each returns `{ url, finalUrl, status, size, ms, started, body }`
(body base64, unchecked): pass the bytes to `readResponse` or `trustlist.mjs`. Errors are codes `seal-net-*`.
Limits and choices: the module header and `pipeline/tally-v1/QUESTIONS.md`, 19 November 2026. Tests: 23 Rust
(local servers) plus one opt-in live test (`TALLY_LIVE_NET=1 cargo test seal_net -- --ignored`), and
`test/net-reply.test.mjs` (6).

## Zenodo witness (`zenodo.mjs`, 19 November 2026)
NOTES.md, "Seal verification, independent check and Zenodo witness specification", Part 3 (V11 to V16). The person
deposits by hand in their own browser and Zenodo account; this module makes no network call, reads no clock and holds
no token. `depositSteps(info, tr)`: the offer and steps 1 to 7 (V11, V12, V15), every word escaped. `parseDoi(text)`:
the DOI box (`10.5281/zenodo.<digits>` or its `https://doi.org/` link). `depositNote({ seal, sealedFile, doi, nowMs })`
and `readDepositNote(text, sealedFile, sealId)`: the unsigned note of V13 (`tally-zenodo-deposit`, version 1), accepted
only byte for byte as written and only for this sealed file's bytes and ID. `zenodoPlan(note, tr)`: the consent question
and the two GETs (zenodo.org record, api.datacite.org DOI); `zenodoFilePlan(note, recordAnswer)`: the file list and the
deposited `<id>.tally-seal.json` (open files, at most 16 MB), its address built from the record number, never taken
from the answer. Every request is a GET with no body and no credentials. The caller fetches and passes each answer back
as `{ status, url (final, after redirects), text }` (or `bytes` for the file) or `{ error: true }`.
`zenodoLines(input, tr)` (async): lines Z1 to Z5 and the deposit's own headline; it recomputes the sealed file's SHA-256 and refuses a note that is not this file's. Answers are untrusted: at most 2 MB of JSON
each, only the fields used are read and type-checked, a prototype key changes nothing, an answer from any other host or
port is not read, and only server dates (`created`, `updated`, the file dates, `registered`; ISO 8601 with a zone, from
2013, not in the future) are used; the typed publication date never is. In `checkLines`, `opts.zenodo: [{ note,
online? }]` gives one N4 per note (a note that is not this file's: "This Zenodo note does not belong to this sealed
file.", no button) and, once checked online, `result.zenodo` with one headline per deposit, shown directly under the V3
headline; Zenodo lines never change lines 1 to 11 or the V3 headline.
**Daniel's three open questions, each one constant in `zenodo.mjs`:** `ZENODO_HEADLINE_PLACEMENT` (`'under-headline'`,
or `'after-lines'`); `ZENODO_INSTALLATION_CODE_PUBLIC` (`true`; `false` offers restricted access only);
`ZENODO_DEFAULT_LICENCE` (`'cc-by-4.0'`, or `'cc0-1.0'`). **One reading beyond the spec:** Z5 also accepts DataCite's
older `https://zenodo.org/record/{id}` address, which DataCite still holds for records made before October 2023 (the
saved real answer for 7347925 has it; the spec's form alone would fail its own example). Tests: `test/zenodo.test.mjs`,
`test/zenodo-browser.test.mjs` (Chromium equals Node); fixture `test/fixtures/zenodo/datacite-7347925.json` saved from
api.datacite.org. Not yet built: the V9 check folder, carrying the note in `shared/oscail-format`, the Tauri HTTP scope
and the screens (build plan steps 2 to 4).

## Timestamp services and the waiting list (28 November 2026)

Daniel, 28 November 2026: "the stamp must ship". Research: `tally/docs/research/2026-11-28-stamp-v1/REPORT.md`.

**`services.mjs`.** The three services of version 1, tried in this order: Sectigo qualified
(`https://timestamp.sectigo.com/qualified`), DigiCert (`http://timestamp.digicert.com`, plain http: it has no https
address), FreeTSA (`https://freetsa.org/tsr`). BOSA is not on the list (non-commercial terms). The certificate that
verifies each service's replies is in the file as data, with its source, date and SHA-256; `anchorsOf` hashes it again
before use. `requestStamp` goes on to the next service only when one cannot be reached or refuses (`triesNext`); a reply
that fails `readResponse` stops with its code and no other service is asked; so does the person's "no". Every call is
returned and logged as an attempt (service, address, time, size, outcome). The Rust allow-list
(`tally/src-tauri/src/seal_net.rs`, `TSA`) holds the same three addresses; a test compares the two.

| Service | Certificate shipped | Where it came from (28 Nov 2026) | Also checked against |
|---|---|---|---|
| Sectigo | Sectigo Qualified Time Stamping CA R35 | `http://crt.sectigo.com/SectigoQualifiedTimeStampingCAR35.crt` | Same bytes in the Spanish trusted list and in real replies |
| Sectigo | Sectigo Qualified Time Stamping Root R45 (self-signed, above R35) | `http://crt.sectigo.com/SectigoQualifiedTimeStampingRootR45.crt` (the address R35 names) | Chains the real reply on its own; no second source |
| DigiCert | DigiCert Trusted Root G4 (self-signed) | `https://cacerts.digicert.com/DigiCertTrustedRootG4.crt` | Chains the real replies of 18 and 28 Nov |
| FreeTSA | FreeTSA's own root (private: no public authority vouches for it) | `https://freetsa.org/files/cacert.pem` | SHA-256 of the PEM printed on freetsa.org; same bytes in a real reply |

**`stamp-queue.mjs`.** The waiting list: a file sealed offline goes on it as its ID and the SHA-512 its stamp must
carry, nothing else. `run()` sends nothing unless `online()` and `agreed()` are both true, keeps 15 seconds between
sends to one service (counted from the end of the call before, kept across restarts), stores a good reply before
handing it to `attach`, and keeps every item that did not get attached. A bad reply holds its item (shown with the
code) until `retry`. `itemFor` and `attachStamp` join the list to sealed files (`sealFile` checks the reply again).
Storage is the host's: `store.load` / `store.save` of one JSON text; no desktop command for a file in the app's data
folder exists yet, so that belongs to the job that joins the seal to the screens.

**Fixtures:** `freetsa.tsr` and `digicert-2026-11-28.tsr` are real replies fetched on 28 November 2026 to the request
`sectigo.tsq` (the SHA-512 of `sample-plan.json`, test data). Tests: `test/services.test.mjs` (16),
`test/stamp-queue.test.mjs` (15), `test/stamp-fixes.test.mjs` (7: the fix round, see NOTES.md, "Stamp build, fix round").

**Not done here:** screens and wording (the stamp dates the stamp, not the seal); withdrawal data fetched after a
queued stamp (`sealFile` takes it, the list does not fetch it); the courtesy emails to Sectigo and FreeTSA
(`TERMS.md`; only Daniel can send them); the Rust tests were not run where this was written (no GTK libraries).
