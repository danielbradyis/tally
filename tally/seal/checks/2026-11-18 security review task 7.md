# Security review, seal task 7 (revocation), 18 November 2026
Reviewer: the `code-security-reviewer` agent, one round, on `git diff 189e30d..bd94889 -- tally/seal ':!tally/seal/test/fixtures'`. Briefed with the requirements and asked to try to get a revoked or uncovered certificate reported as not revoked; not told what to conclude.

## Verdict, word for word
PASS

I found nothing that gets a revoked or uncovered certificate reported as not revoked, and nothing that crashes or hangs the checker. `cd tally/seal && node --test` gives 120 pass, 0 fail. Besides reading the diff, I ran one timing check: a 4.4 MB CRL with 200,000 entries parses in about 0.5 s. I did not build forged chains or signed responses, so the refusal paths are reasoned from the code and the existing tests, not attacked with new inputs.

Why the main paths hold (revocation.mjs, checkRevocation, about lines 255-306):
- **Coverage:** `by[i]` is filled only after the signature check, the status check and the `current()` check have all passed. A revoked answer is thrown only after its signature is verified, and a revoked certificate wins over every other error. 'not-revoked' needs every certificate below the root covered, and the chain does end in the caller's anchor (seal.mjs `checkChain`, line 466).
- **Refusals:** a response for another certificate, a wrong signer, a stale response and an 'unknown' status are each refused. An OCSP answer matches only on serial plus name hash plus key hash. A malformed item throws before the loop, so the whole check fails; it is never accepted.
- **Hostile input:** `readNode` limits nesting to 32 levels and 'MAX_FILE' limits the sealed file to 8 MB, so total item size is bounded. Signature algorithms with no hash (bare rsaEncryption) and SHA-1 signatures are refused. The cRLSign bit 0x02 is correct. IDP and delta CRLs are refused or scoped safely.
- **verifyFile:** the 'revoked' and 'invalid' results are in `FAILS`. With no stored data or no verified root the result is 'not-checked'. Old files produce the same statement as before.

Design choices:
- **Trusted root not required to be covered:** sound, because the caller chose that root.
- **Data issued up to 24 hours after the token's time:** sound. It can only add revocations, and the 'current' test also requires `thisUpdate <= c.notAfter`.
- **Any revoked status reported regardless of revocation time:** sound and conservative. Data issued at or before t cannot carry a later revocation, so this only bites inside the 24-hour window.
- **CertID with SHA-1:** sound. It is only an identifier inside a signed response, so a second preimage would be needed.
- **Delegated responder's own revocation not checked:** acceptable but the weakest choice (advice 1).

Advice (none blocks):
1. **revocation.mjs, `ocspAuthorised` (about line 229), `O.ocspNoCheck` (line 17):** the constant is defined and never used. A delegated responder certificate without id-pkix-ocsp-nocheck can never be checked for revocation here. A stolen, revoked responder key could sign 'good' for a revoked certificate, with `producedAt` inside the responder's validity. Fix: require `r.ext[O.ocspNoCheck]` to be present on the responder certificate, otherwise skip it (the certificate then counts as not covered); or delete the unused constant.
2. **revocation.mjs, `current()` (about line 217):** a CRL or OCSP answer with `thisUpdate` before `c.notBefore` but `nextUpdate >= t` is accepted. Example: an old CRL from before the certificate existed, still within its `nextUpdate`, with the certificate revoked after it was issued. This follows RFC 5280's `nextUpdate` rule, but it says nothing about a certificate that did not yet exist when the CRL was made. Fix: also require `thisUpdate >= c.notBefore`. Alternatively, word the result as "not revoked as at the stored data's date".
3. **revocation.mjs, `items.map` parse (about line 266):** a malformed item makes the whole check fail with 'revocation-bad-data', which hides a 'revoked' result from another item. Both are failures, so this is only a diagnostic loss. Fix: catch per item in the parse loop and call `note`.
4. **tally/seal/README.md line 119:** still says revocation data are "not accepted yet" (stale wording).

## What was done with the advice (this session)
All four taken, each with a test; suite 121 pass.
1. A delegated OCSP responder must carry id-pkix-ocsp-nocheck, else its answer is refused as wrongly signed (fixture `ocsp-tsa-responder-no-nocheck`). The real Sectigo and DigiCert responses still pass.
2. `current()` also requires the data to be issued on or after the certificate's start (the `crl-inter-earlier` fixture was re-dated to the signer's start; `crl-inter-old` now fails both ways).
3. Items are parsed one by one; an unreadable item beside a revoked one still reports `certificate-revoked` (test).
4. README updated.
