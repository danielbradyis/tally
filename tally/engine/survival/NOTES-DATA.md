# Survival test data: the synthetic two-group set (2026-11-19)

R survival's `aml` data (Miller 1981) has no licence on the allowed list (`docs/reference/licences.md`; `tally/engine/DATA-AUDIT.md` row 1), so every use of it in `test/` is gone: `rcheck.test.mjs`, `rcheck.R`, `rcheck.json`, `survival.test.mjs`, `interval.test.mjs`.

In its place `test/rcheck.R` makes a synthetic set of the same shape from a fixed seed (`set.seed(75)`, R 4.3.3 default generator): 23 subjects, 11 in group 0 and 12 in group 1, integer times `ceiling(rexp(...))` (means 35 and 22), 5 of 23 (22%) censored, chosen with `sample`. Seed 75 is the first seed meeting the conditions the script checks with `stopifnot`: tied event times in each group, a censored time equal to an event time, a group 0 time tied with a group 1 event, group 0 ending censored (median with no upper limit) and group 1 ending with an event (S = 0, Greenwood SE not defined). The data are written into `rcheck.json` (`syn`) with all R output (`coef.syn`, `zph.syn`, `profile.syn`, `km.syn.group0`, `km.syn.group1`, and `two`: survfit medians with log(-log) limits, S(20) and numbers at risk, survdiff, coxph Efron and Breslow). The three test files read the set and the numbers from `rcheck.json`; nothing is hard-coded or fetched.

Regenerate: from `tally/engine/survival`, `Rscript test/rcheck.R > test/rcheck.json` (R 4.3.3, survival 3.5.8, Ubuntu 24.04 apt); the output is byte-identical. Tolerances are unchanged.

One new path: group 1 has S(t) = 0.5 exactly from 22 to 28. R reports the median as the midpoint 25; the module reports 22 with `medianFlatTo` 28 (NOTES.md, "Median"). The test checks the midpoint against R and both ends directly.

Later the same day: `tally/engine/results/test/survival.test.mjs` replaced `aml` with a seeded synthetic set (249bec70), and the `G6.*.aml` cases in `docs/research/2026-11-followup/reference-values.json` lost their raw inputs (3f1cd838): they are reference values only (DATA-AUDIT.md items 2 and 4).
