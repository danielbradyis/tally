# Security review, task 6 (EU trusted list), 18 November 2026
Reviewer: code-security-reviewer agent, one round, on `git diff 64ab27f..a8cc735 -- tally/seal/trustlist.mjs tally/seal/qualified.mjs tally/seal/test/trustlist.test.mjs`.
Verdict saved word for word below. Fixes and their tests: see the end of this file.

VERDICT: FAIL

Scope: `trustlist.mjs` (475 lines), `qualified.mjs` (63 lines), and `checkChain` in `seal.mjs`. I ran `node --test` in `tally/seal` (96 of 96 pass) and a throwaway DoS script in the scratchpad (not the repo).

| # | Area | Result | Evidence | Severity | Smallest fix |
|---|---|---|---|---|---|
| 1 | Hostile XML freezes or crashes the page | FAIL | `trustlist.mjs:156` runs `new Map(scopeOf(cur))` for every element, and `:176` keeps the copy on the node. A root with N `xmlns:pK="u"` declarations plus M `<a/>` children stores N×M map entries. Measured: 110 KB (N=2000, M=20000) took 3.3 s and 1.17 GB heap. Growth is linear in N×M, so about 600 KB (N=10000, M=100000) is roughly 1e9 entries, which is tens of GB and an out-of-memory crash. Parsing runs before any signature check, so a network attacker serving the EU, pivot or national list bytes triggers it without any key. | Leak or harm (freeze or crash) | Reuse the parent's `scope` Map when the element declares no namespace (`declared.size === 0`), and copy only when it does. Also cap declarations per document or per element (for example 64) and fail with `bad-xml`. The sibling `excC14n` reads `n.scope`, so it needs no change. |
| 2 | Service matched by certificate but not by time | FAIL (low likelihood) | `qualified.mjs:47` calls `statusAt(s, stamp.timeMs)` on the whole service. It never checks that the anchor certificate belonged to the service identity at that time. Scenario: a service was granted with cert A (2018 to 2020), withdrawn in 2020, and re-granted in 2022 with cert B (cert A sits only in a history instance). A token signed by cert A and stamped in 2023 gets `qualified: true`, although the list no longer named cert A at that date. `statusAt` also returns the instance's status, but it does not return that instance's certificates, so the check cannot be made today. | Wrong | Have `statusAt` return the selected instance's `certs` (current or history, which `timestampServices` already copies). Then in `qualified.mjs` require that the anchor's `certificateKey` is among those certs, or that no cert is listed for that instance. The same pattern applies to the 'not-granted' branch. |
| 3 | Forged or altered EU or national list; signing key not named | PASS | I could not break these. `checkListSignature` (`:308`) requires exactly one top-level `ds:Signature`, and every reference must carry only the enveloped or exclusive-c14n transforms. It needs a whole-document enveloped reference (`:339`), and duplicate IDs are refused (`:331`). The signature is verified against the pinned or pointer certificates only; `KeyInfo` is ignored. Every field read comes from the signed tree, never from inside the signature element. The signed bytes are `excC14n` of that same parsed tree, so no trees differ with equal c14n output (comments, unused namespace declarations and entities do not reach the readers). Pivot keys chain correctly. The national list must match the pointer's country, and duplicate pointer URLs are refused. | none | none |
| 4 | Untrusted, non-QTST, withdrawn or not-yet-listed service reported as qualified | PASS (apart from #2) | `qualified.mjs:47` requires type QTST and status granted at the token's time. The candidate roots are only certs from services the caller passes. The chain is checked by `readResponse` with those as the only roots, and a failure of its own gives not-qualified. `startMs` is null for times without a Z or offset, which fails safe. The retry loop is bounded by `MAX_TRIES`. | none | none |
| 5 | Crash on hostile certificates, DER or tokens | PASS | `readCertificate` (`:233`) bounds the length bytes, rejects non-minimal and indefinite lengths and multi-byte tags, and caps the size at 64 KB. `kidsOf` always advances. Depth is capped at 64. The regexes are linear. `qualifiedStamp` turns any SealError into a not-qualified result. | none | none |
| 6 | Rule 6 compliance | PASS | No `eval`, no network call, no DOCTYPE or entity expansion, and no dynamic import in the diff. | none | none |
| 7 | Stale or replayed list | Noted, not a defect | `nextUpdate` and the sequence number are not enforced, and `README.md:262` says so. A caller that does not check `nextUpdate` would accept a stale, validly signed list. | Polish | Have the seal connection warn when `nextUpdate` is in the past. |
| 8 | Anchor selection by key | Polish | `qualified.mjs:34` keeps one DER per subject+SPKI key (the first seen). A renewed CA certificate with the same key but a different validity period can make a valid token fail with `not-valid-at-time`. It fails safe. | Polish | Keep every distinct DER per key. |

Summary: the signature verification and canonicalisation hold up; I found no forgery or wrapping path. One blocking defect (#1): the XML parser lets a roughly 100 KB hostile list exhaust memory before any signature check. One Wrong finding (#2): qualified status ignores which certificate belonged to the service at the token's time. Fix #1 and #2 and re-test.

## Fixes (builder, same day)
- **1 (FAIL, fixed):** the namespace scope is shared with the parent unless an element declares a namespace; at most 64
  declarations per element and 4096 per list (`bad-xml`). Test "review 1": 64 declarations and 100,000 elements parse
  in well under 5 s with less than 200 MB heap growth; 65 on one element, or over 4096 in all, are refused.
- **2 (FAIL, fixed):** `statusAt` returns the certificates of the entry in force; `qualifiedStamp` requires the anchor's
  name and key among them (or among the current ones when that entry lists none). Test "review 2".
- **8 (polish, fixed):** one root per distinct certificate, so a renewed certificate with the same key is found. Test
  "review 8".
- **7 (polish, not changed):** list freshness stays a documented gap (README, "EU trusted list"); the caller has `nextUpdate`.
Each of the three new tests fails on the code before the fixes (a8cc735) and passes after. `node --test`: 99 pass.
No second review round (one round unless a FAIL; the FAILs are fixed with tests, as the brief asks).
