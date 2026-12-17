# Security review of seal task 4 (18 November 2026)
Reviewer: code-security-reviewer agent (`.claude/agents/`), one round, independent. Briefed with the diff
`git diff 4da375b..41f7dea -- tally/seal/`, what the task should deliver, and the job of getting a forged or
mis-issued token accepted with `trusted: true`; not told what to conclude. No FAIL, so one round. What was done about
the polish notes: note 3 fixed in code (`readResponse` copies the reply first); notes 1, 2 and 4 now stated in README,
"What a pass means". Verdict word for word:

---

VERDICT: PASS. I could not get a forged or mis-issued token accepted with `trusted: true`, and I found no README claim the code contradicts.

`node --test` in tally/seal: 55 pass, 0 fail.

I read the diff `4da375b..41f7dea` and `seal.mjs` lines 186-642 (the chain code: `parseCert`, `checkChain`, key and signature helpers, `readResponse`). I did not read the test files, which `node --test` ran.

Probes (throwaway script at /tmp/claude-0/-home-user-Oscail/030c12b9-6c7e-5b51-a4d1-62e3dce5f06d/scratchpad/p.mjs, built on `test/forge.mjs`). Each run used `readResponse` with `roots` given and a token built by `forge.mjs`:
- Baseline three-level chain (root, intermediate, signer) against its root: accepted, as it should be.
- A different authority's certificates carried as helpers, with the real root passed: refused, `chain-broken`. The helper with the root's name but a different key does not stand in for a root.
- Extended key usage on the signer not marked critical: refused, `not-for-timestamping`.
- Root expired at the token's time: refused, `not-valid-at-time`.
- Signer that is itself a CA (CA true, certificate-signing key usage, timestamping as its only purpose): accepted. RFC 3161 does not forbid it, and it needs a chain to a trusted root anyway.
- Signer itself passed as the trusted root: accepted. That is by design and the README says so.

Reading the code against the rest of your list, I found no way through:
- **Roots are anchors only through name and signature.** A helper certificate is never an end of the path, and the search never reuses a certificate or an anchor as a helper (line 485).
- **Name and key confusion.** A root is used only if its name matches the issuer byte for byte and its key verifies the signature. A cross-certificate or a self-issued certificate gets no special trust.
- **Path length.** Counting starts at 0 for the first issuer, skips self-issued certificates and applies to the root as well. Maximum 6 certificates per path.
- **Critical flags.** Only an explicit 0xFF counts as critical. A false value written out in full is read as not critical, which the signer check then refuses. Any critical extension other than the three it processes is refused. A duplicate extension is refused, and an extension appearing in a second [3] block is still parsed.
- **Dates.** Times must end in Z, with no offsets or fractions in certificates. Impossible dates and leap seconds are refused. Validity is inclusive and includes the root.
- **Algorithms.** Parameters must be absent or NULL. The algorithm named inside and outside a certificate must agree. RSA-PSS, SHA-1 and unknown algorithms are refused.
- **RSA keys.** Bit length, exponent of at least 65537 and odd, DER integer form. The key WebCrypto imports is the same bytes that were checked.
- **ECDSA integers.** Non-minimal or zero integers are refused.
- **Resource use.** At most 16 certificates per token, 6 per path, 64 signature checks, 1000 roots, 1 MB per input.
- **Error handling.** A failure on one path never turns into acceptance. Non-`SealError` exceptions are re-thrown, not swallowed.
- **README against code.** The `checked` and `notChecked` lists, the error codes and the revocation, trusted-list and policy caveats match what the code does.

Findings (all Polish, none blocks):
1. Polish, line 347: a certificate date in UTCTime years 50-69 is read as 1950-1969, and then refused as `bad-certificate` because `generalizedTime` rejects years before 1970. Over-strict and safe. Reproduction: any certificate with notBefore such as `500101000000Z`. Smallest fix: one README sentence.
2. Polish, lines 460-463 and 454: nothing refuses a signer that is a CA. This is legal under RFC 3161, but the README could say it is accepted.
3. Polish, lines 626 and 631: `certNodes` and `token` are copied from `der` after several `await`s. If the caller changes the buffer while the check is running, the returned token could differ from the one verified. Smallest fix: copy `der` once at the start.
4. Polish, README: it says a revoked certificate would still pass. It could add that the time is the one the service itself states, so a service whose key was later compromised could state a past date. This is the same limit as revocation.

Not checked:
- WebKit and browsers; the README says the browser run was not repeated for task 4.
- The real Sectigo and DigiCert tokens (only through `node --test`), and the OpenSSL cross-checks beyond the fact that those tests pass.
- DER parser behaviour on `readNode` and `kids` beyond reading them.
- Sub-lines such as the SubjectPublicKeyInfo ignoring a third child. I judged it harmless because WebCrypto re-parses the same bytes.
- Fuzzing.
- Differences between Node and browser WebCrypto on malformed RSA or ECDSA signatures.
