# Security review, identity task 2 (keys.mjs, tally-seal version 3), 19 November 2026
Independent code-security-reviewer subagent, diff only (commit e7924dc).

**Round 1: FAIL.**
1. Wrong: with no `roots`, a token that is only sound (anyone can make one) dated the seal and the event stamps, so a withdrawn or expired key could pass checks 11, 13 and 14 with a self-made timestamp. Fixed: the seal's time counts only when its signer chains to a caller's root (`checks.root === 'verified'`); an event stamp's time is relied on only then (`dated`); otherwise checks 12 and 14 apply (undated). Tests: a seal stamped by an untrusted authority before the withdrawal reads `key-revoked-undated`; without roots no time is relied on.
2. Wrong (low): event dates could go backwards into a grace window. Fixed: event dates never go backwards (a self-revoking event's date is ignored, S4), and a dated stamp on a signed event must fall within the signer's grace. Test: an event dated before the one it follows is refused, the same list in order holds. Not done: a bound on how long before its add event a join request may be dated (the specification sets none).
3. Polish: object inputs had no size limit. Fixed: a given key list is held to the file size limit, a note to 64 KiB.

Consequence, stated: `qualifiedFile` calls `verifyFile` without roots, so a stamped seal whose key was later withdrawn reads undated there (not qualified) unless checked with roots; this errs on the safe side.

**Round 2 (diff of c3471cf only): PASS.** All three fixes correct, siblings covered, no new defect. Polish left: the size cap on an object input is applied after one canonical pass over it; no test exercises the two size caps.
