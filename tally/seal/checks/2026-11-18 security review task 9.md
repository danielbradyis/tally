# Security review, seal task 9 (qualifiedFile and verificationReport), 18 November 2026

Reviewer: code-security-reviewer agent, one round, on `git diff 2ae4356..a5dd912 -- tally/seal`.
Brief: "try to get a bad or unchecked stamp reported as good".

## Verdict: FAIL (one finding), fixed once

1. **Wrong: a data seal was reported as qualified without its plan.** `parts.file` passed whenever verifyFile was ok,
   and verifyFile stays ok with `checks.plan` `not-given`; the plan's own stamp was never checked against the trusted
   list. **Fixed:** a `plan` part. It passes only when the plan file is given, matches the plan the data seal names,
   was stamped when the data were sealed, and is itself `qualified` (qualifiedFile run on it). Otherwise `not-checked`
   (no plan, plan not stamped at the data seal: verdict incomplete) or `fail` (plan not qualified: not qualified).
   Test: "data seal: qualified only when its plan is given, stamped and qualified".
2. PASS: hash recomputed from the record, token time checked against the file's, file read once.
3. PASS: revocation branching (not covered and no data give incomplete; revoked or invalid data fail).
4. PASS: escaping in verificationReport, nested values and message codes included.

## Advice
- Recompute the verdict in the report instead of trusting the caller's: **done** (`verdictOf` exported, test added).
- Tests for data seals with and without a plan, and for partly covered data: **done** (partly covered was already tested).
- A test with a signer that is not the listed certificate but has the same key: **not done**; qualifiedStamp already
  matches anchors by subject and key and readResponse returns the chain ending at the anchor (tested in task 6).

After the fix: `node --test` 131 pass.
