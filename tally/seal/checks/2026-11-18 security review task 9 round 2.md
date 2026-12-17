# Security review, seal task 9, round 2 (after the round 1 FAIL), 18 November 2026

Reviewer: code-security-reviewer agent, one round, on `git diff 14ccb0d..8de2b5e -- tally/seal/verdict.mjs tally/seal/test/verdict.test.mjs`.
Brief: "try to get a bad, unchecked or plan-less stamp reported as qualified" (round 1 finding given; no conclusion given).

## Verdict: PASS (no harmful or wrong finding; `node --test` 131 pass)
- Round 1 finding fixed: the plan part passes only when `checks.plan` is `matches`, the data record names a plan token, and
  `qualifiedFile` on the plan says qualified. `tokenSame` in record.mjs forces the plan's token to equal the one named in
  the data record, so a later re-stamp cannot pass. Recursion is one level deep (a plan gets `not-a-data-seal`).
- Revocation: stored data `[]`, `{}`, `'x'`, `[null]` all give file fail and not qualified; missing gives incomplete;
  partial gives not-covered and incomplete; length-1 chain is not-applicable only for the listed signer.
- Report: verdict recomputed from the parts; service shown only when qualified; every value and key escaped; level whitelisted.

## Polish (not blocking)
1. `qualifiedFile(services, file, null)` threw (the default covers only undefined). **Fixed** (null or non-object opts
   read as `{}`), test added (task 10).
2. Malformed `services` entries (`[null]`, `[{}]`) throw. They come from the caller and readTrustLists, not from the file,
   and a throw is never a pass. **Not changed**; the comment already limits "never throws" to a bad file or stored data.

## Advice (for the report screen)
- Pass one qualifiedFile call's output for both the result (`q.file`) and `opts.qualified`; the report does not tie them together.
- The report's `text` is HTML-escaped; show `sections` as HTML, or unescape for plain text. Document which on the screen.
