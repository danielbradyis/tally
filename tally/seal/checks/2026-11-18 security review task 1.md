# Security review of seal task 1 (18 November 2026)

Reviewer: the `code-security-reviewer` agent, one round, on `git diff 79522ca5..1b65dc5 -- tally/seal/`. It was told
what to check, not what to conclude. Its report follows word for word. What was done about the notes is in
`NOTES.md`.

---

Overall verdict: PASS. No item fails. Nine advisory notes are listed below, none of which let a wrong-record reply through. The 23 existing tests pass (`node --test`). My probe scripts are in /tmp/claude-0/-home-user-Oscail/22c23552-21b2-58fa-81d8-d7b076b69888/scratchpad (p1.mjs, p2.mjs, p3.mjs).

1. DER reader: PASS.
- I ran 18,252 mutated copies of the Sectigo reply: every one of 4 byte-changes at all 4,563 offsets. I also tried every truncation length and 20,000 random byte strings built from DER tag and length bytes. Every refusal was a SealError (no other exception type).
- Hostile shapes all refused with a SealError code in 0 to 71 ms: empty input, a 4 GB length claim, a 5-byte length field, 100 KB of nested sequences, 500,000 child nodes, and a 1 MiB+1 input (limit at line 190, check at line 204).
- Bounds are checked at lines 132, 139 and 143. Nothing recurses beyond the fixed shape. The `depth > 32` guard at line 131 is never reached in practice.

2. Wrong fingerprint, hash algorithm, nonce or refusal: PASS.
- I built a forged but self-consistent reply with a hand-written DER builder (my own code, unsigned). Results:
  - Right hash and nonce: accepted, as expected because the signature is not checked.
  - Different hash, SHA-256 expected against a SHA-512 reply, a SHA-256 imprint OID over the same bytes, wrong nonce, and a reply with no nonce: all refused (`imprint-mismatch` or `nonce-mismatch`).
  - Status 2 (rejection): refused with code `refused`.
- On the real Sectigo reply, flipping a byte in the time, hash, serial or policy always failed. The only mutations that still passed changed the unsigned outer status (0 to 1) or the certificate count, or hit the signature and certificate bytes. That matches the README.

3. Only a hash is sent: PASS.
- `buildRequest` (lines 113 to 127) takes a hash of exactly the right length, an optional nonce of 1 to 32 bytes and a certReq flag, and nothing else. The 101-byte output has no other field.
- grep found no `fetch`, `import(`, `require`, file-read call or WebSocket in seal.mjs.

4. Claims versus checks: PASS, with notes 1, 2 and 6 below.
- The `NOT_CHECKED` list and the README's "NOT checked" section are honest.
- The `checked` list drops `nonce` when none was sent, which is accurate.

5. No eval, Function constructor, remote code or dynamic import: PASS. grep found none.

6. Licences: PASS. The only import is none; there is no dependency, and README says no third-party code.

Findings (all NOTE, advisory):
1. README line 47 says "strict DER", but non-minimal lengths are accepted. Reproduce: re-encode the outer length as `30 84 00 00 xx xx`; `readResponse` still passes (my forged reply). Fix: reject a long-form length that fits the short form, or say "definite-length BER".
2. Duplicate nonce fields are accepted and the last one wins (line 273). A TSTInfo with nonces `[99]` then `[11 22]` passes when `11 22` was sent. Fix: refuse more than one nonce, accuracy or other optional field.
3. A time far in the future (`29991231235959Z`) passes. The module only checks the time's format (listed as `time-format`), and README says so. A later task should compare the time to now and to the certificate's validity.
4. If the caller omits `expect.nonce` or `opts.nonce`, any nonce, or none, passes. `nonceChecked:false` and `checked` report this, but `checkStamp` with no options gives no warning. Fix: make nonce an explicit choice (a nonce, or `false`).
5. A `nonce` given as a hex string or a plain array throws a TypeError at line 105, not a SealError. Fix: apply the `isBytes` check to `expect.nonce` in `readResponse`.
6. Checked but not listed in `CHECKED`: TSTInfo version equals 1, exactly one signer, the content-type OIDs, and the DER structure. This is harmless; listing them would be tidier.
7. `digest('constructor', ...)` or `'__proto__'` passes `hashInfo`, because the lookup at lines 70 and 71 reads inherited object keys. It then throws a DOMException from WebCrypto, not a SealError. `readResponse` and `buildRequest` still refuse it with `bad-hash`. Fix: use `Object.hasOwn`.
8. The status 0 or 1 and the certificate count are outside the signed part, so tampering with them is not detected. This is inherent, and the README already says the signature is unchecked.
9. A time such as `...171641.123456789Z` is truncated to milliseconds. This is fine.

Not checked: browser behaviour (I ran Node 22 only), the canonical-form and record-ID functions beyond reading them, correctness against a real signature (none is verified), any network or timing side channels, and the contents of NOTES.md.
