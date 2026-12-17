# Security review, task 11 (the report in words; checkFile), 18 November 2026
Reviewer: code-security-reviewer agent. Brief: "try to make the report read as good, or omit a failure, for a bad,
unchecked or plan-less record".

## Round 1 (diff 8ef768c..ca10b6f): FAIL
1. Wrong: qualifiedFile gives no time once its file part failed, so the same-file check in verificationReport compared
   null with the result's time; checkFile(data seal, plan 'junk') said "not the same file" and answered incomplete
   instead of not qualified. (The failure itself still showed under question 1.)
2. Polish: a forged result object is trusted (checkFile builds both itself). 3. Polish: a forged qualified result with
   matching checks and time passes the same-file test. 4. Polish: a throwing getter on the result threw.
5. Polish: nested objects printed [object Object]. 6. Polish: a revocation line shown as not checked where the list
   is the check; the list item filter keyed on the verdict; question 1 said the source was unconfirmed when revocation failed.
7. Behaved: changed record, resealed local copy, wrong typed number, no roots, no list, revoked, unrelated CRL, partly
   covered, data seal without plan, plan unlisted, plan without timestamp, qualified result of another file.
Fixes (6508336): 1 (time compared only when the file part passed; test), 4 (catch-all reads as unreadable; test),
5, 6 (words "the timestamp was not confirmed"). 2 and 3 left: the screen calls checkFile, which makes both results.

## Round 2 (diff 64109aa..6508336, fix only): PASS
The skip cannot make a result qualified (verdictOf needs the file part passed, and then the time is still compared);
the catch-all only makes the answer worse. Polish: a duplicate `return ''` and a misplaced comment, both fixed.
`node --test`: 150 pass.
