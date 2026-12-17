Daniel's fly study gave no test (19 November 2026): cause, fix, check

Cause. The fly pack has Climbing as a yes or no for each fly. Daniel pooled readings from 10 flies, so
choice.js refused it as "group testing" (any yes in the pool). Climbing was a main result, and one main result
with no test stops the whole family, so Activity got nothing either. The trial page showed only "No test was
chosen"; the reason never reached the screen.

Fix (choice.js, analyse.js, dummy.js; 3 small engine.js changes, listed below).
- A pooled yes or no is taken as scored for each fly inside its pool (a climbing vial: how many of the 10 pass
  the line). The pool is the unit and its value is the share with a yes (C38). The other results are taken per
  pool too (the mean of the pool). The assumption is stated in the plan's assumed list.
- Two things varied within blocks (coverage row 33): sex (kept apart) and the 3 repeats are further terms of the
  two-way model, no interaction. Before, they were dropped with a caution.
- dummy.js: holders kept one sex apart put every female in strain 2 and every male in strain 1; fixed.
- Analysis chosen: per pool, two-way ANOVA (B. subtilis x stock) plus sex and repeat; Activity also allows for
  the start value (two-way ANCOVA); Holm across the 2 main results ("one change is enough").
- engine.js: line 1345 (number of repeats typed at s_runs as the block's levels), 1502 (pool size m and U in
  rowUnit), 1563 to 1566 (a pooled yes or no is made as one row per fly with a pool column).

Checked. check.py refits every F, p, estimate, interval and the Holm p with statsmodels 0.15 OLS (Type III,
sum-to-zero codes; contrasts from a separate cell-means fit): 0 mismatches (output.txt). R not installed here.

Not accounted for (say so on the result):
- Climbing should be a binomial or quasi-binomial model, the pool as unit (catalogue 8.12). The tester has no
  such model, so it uses ANOVA on the shares. On the made-up data the quasi-binomial fit agrees in direction and
  conclusion (output.txt, last block; dispersion 1.97).
- Climbing's start value is not allowed for (no method for a yes or no); only the last of the 14 daily readings
  is used for both results (Activity also its first).
- The cultures, the day and person measuring are not in the model.
For the statistics manager: quasi-binomial or binomial GLMM for shares (8.12, 7.13), two factors with a yes or no
(logistic), the start value with a yes or no, group testing.

Part 3: choice.choose() now adds blockers { reason, answers: [{ screen, what, instead, test, together? }] }
whenever no test is chosen. The trial must show the reason and each named answer (its question) on the check
screen, before Seal the plan, with a way back to that question. test/blockers.test.mjs.

Part 4: no-test-count.mjs (grid of chooser facts) and walks-no-test.sh (every scripted walk).

How to test, from tally/: npm run test:tester; node --test tools/session-tester/test/blockers.test.mjs;
node tools/session-tester/build.mjs && node tools/session-tester/test/walk.mjs flies tools/session-tester/test/flies-5-daniel.json;
node tools/session-tester/checks/2026-11-19-flies-5-daniel/make.mjs && python3 -I tools/session-tester/checks/2026-11-19-flies-5-daniel/check.py

Update (19 November, after the trial 6 port): pooling is now asked only for a typed measure, so Daniel's walk counts each fly: climbing by Fisher's exact test, activity by two-way ANCOVA with sex. check.py still checks the pooled path (reached from the facts in test/blockers.test.mjs).
