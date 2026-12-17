# Security review, seal task 5 (the seal record), 18 November 2026

Reviewer: code-security-reviewer agent, one round, on commit 5ed5ee0 only (`record.mjs`, `test/record.test.mjs`).
Verdict and findings below are its report, word for word. What was done about each: at the end.

---

VERDICT: FAIL

Scope: commit 5ed5ee0 (tally/seal/record.mjs, test file not reviewed in depth). Method: read the diff, ran one throwaway script in the scratchpad against the current code. Did not run `node --test`; did not build a file with a real timestamp token, so the token, root and plan checks are from reading only.

Findings

1. FAIL (crash on a hostile file). record.mjs, the statement check near the end of verifyFile (`canonicalText(f.statement)`, just before `/* a data seal */`). checkFileShape checks only the shape of each statement entry, not that `values` can be written in canonical form. `canonicalText(f.statement)` then runs outside any try, so a SealError escapes and verifyFile throws.
   Reproduction: seal a valid plan, take `fileText(f)`, insert `{"code":"x","values":{"n":1e999}}` into the "statement" array, call `verifyFile(text)`. Result: throws "A record cannot hold NaN or Infinity." It should return level 'unreadable'. Other values `canonicalText` rejects (for example an unpaired-surrogate string) should behave the same way; I ran only 1e999.
   Fix (class, not instance): validate `canonicalText(f.statement)` inside checkFileShape so it fails as 'file-unreadable'. Also guard every later await-ed call that can throw SealError: `fingerprint(pf.record)` in the plan branch, and the opts.plan handling. A single catch returning 'unreadable' around the whole post-shape body would cover all of them.

2. POLISH. record.mjs, the `opts = {}` default in verifyFile. `verifyFile(f, null)` throws "Cannot read properties of null (reading 'expectSha256')". A default value covers undefined only. Fix: `opts = opts || {}`.

3. POLISH. record.mjs, `plain(file)` in verifyFile. A caller-supplied object with a throwing getter makes verifyFile throw the raw Error, because only SealError is caught. Parsed file text cannot trigger this. Fix: catch any error in that try and treat it as unreadable.

4. POLISH. record.mjs, the plan branch. A data seal with no opts.plan returns ok:true at level 'verified' or 'stamped', with checks.plan 'not-given' and a 'plan-not-given' message. This is honest, but a caller reading only ok and level could take it as the plan being proven. Suggest the app show the plan check beside the level.

Could not break
- Duplicate keys: parseFileText refuses them.
- `__proto__` keys: handled through defineProperty and `has`.
- Unpaired-surrogate swap (\ud800 to �): canonString refuses it, so a swap cannot go unnoticed.
- Base64: must be in one canonical form.
- Overclaiming statement: it is recomputed from the file's own fields and compared, so it cannot claim more than the fields support.
- Token and fingerprint: the token is checked against the recomputed fingerprint, not the stored one.
- Dates: a stamp dated before the record's date is rejected.
- Stored root: never trusted without a root check.
- English text: returned messages are all { code, values }; English appears only in thrown SealError messages.

Token use: roughly 25k.

---

## Done about each (this session)
1. FAIL, fixed: `checkFileShape` now requires every value in the file to have a canonical form, and `verifyFile` wraps
   everything after the shape check, so any SealError a hostile file reaches gives level `unreadable` (only
   `no-webcrypto` still throws: that is the page, not the file). Test "review 1" (1e999 and a broken surrogate in the
   statement, also inside a plan file given to check a data seal).
2. POLISH, fixed: `opts = opts || {}`. Test "review 2 and 3".
3. POLISH, fixed: any error while reading the file (a throwing getter) gives `unreadable`, reason `bad-file`. Same test.
4. POLISH, stated in README ("The seal record") and NOTES: a screen shows `checks.plan` beside the level for a data seal.
No second round (the rules: a second only after a FAIL is disputed; this one was fixed with a test). Suite: 75 pass.
