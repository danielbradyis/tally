# Specification staging 4d: linear model part 2 and multivariate part 2 (19 November 2026)

Proposed requirements for the statistics manager to merge into `docs/projects/tally-v1/MASTER_SPEC.md`, one at a time. Nothing here edits the specification. Format as section 4: `**ID (M) \`Proposal\` Title.**`, then Given/When/Then lines with a `Check:`. Status of all: `Proposal, 19 November 2026`. IDs carry a letter after the requirement they extend so none collides with a number another session adds; the merger renumbers. The ids were checked by grep against `MASTER_SPEC.md` on `origin/claude/tally-consolidated` (which holds the merge-engine branch) and against every file in this folder (TA-E-3a to -3c and TA-G9-1a are taken). Only built behaviour is proposed; tolerances are relative unless stated, and are those asserted in the named test. Refusals in both folders are thrown `TypeError`s whose message starts with the module name (`lm:`, `slopes:`, `splitplot:`), not reason codes; the results layer turns them into codes.

Read for this: MASTER_SPEC TA-E-3, TA-E-12, TA-E-13, TA-G1-7, TA-G9-1, TA-G9-6, TA-G9-13, TA-G11-3, TA-G11-7 (heads); `lm/NOTES.md` section "Added 19 November 2026", `OPEN-ITEMS.md` (lm section), `multivariate/NOTES.md`; test titles in `lm/test/lm2.test.mjs` and `multivariate/test/distance.test.mjs`; `pipeline/tally-v1/QUESTIONS.md` entry "missing values in lm" (19 Nov). Commits: lm bdea1f40 to 6aaac7eb, multivariate e8a43194 to 266d7699.

## A. Linear model, part 2 (`tally/engine/lm/`; extends TA-E-3, TA-E-12, TA-E-13, TA-G1-7, TA-G9-6)

**TA-G9-6a (M) `Proposal` Simple slopes and the Johnson-Neyman region.** `slopes.trends(fit, specs, x, { at, weights, level })` gives the slope of a numeric covariate per level of `specs` (or overall), with SE, df, interval and P, in the shape of `emm.emmeans` so `emm.contrast` compares slopes (pairwise, Tukey, by a second factor); the derivative is exact (each column c x^m), so with `x:x` it is the slope at the stated x. `johnsonNeyman(fit, x, m)` for `x + m + x:m` gives the limits of m where the slope of x is significant and whether it is significant inside or outside them. An inestimable slope in one row leaves the other rows their intervals. Refused: a factor as x, a variable not in the model, a factor as moderator. Extends TA-G9-6.
- Given models with g:x, a three-way term, x:z and x:x, When `trends` runs, Then estimates, SEs, df and P match R emmeans 1.10.0 `emtrends` (1e-9; Tukey P 1e-6; with x:x 1e-6 against R's step 1e-7). Check: `simple slopes: emtrends by group, overall, pairwise, proportional, by a second factor, at a value`.
- Given stored case C8.28, Then slopes at the moderator's mean minus SD, mean and mean plus SD and the Johnson-Neyman limits match at 1e-8. Check: `simple slopes: C8.28 (slope at mean - sd, mean, mean + sd of the moderator; Johnson-Neyman)`. Given the slope taken as the coefficient of x alone, Then the reference fails (deliberate error). Check: `simple slopes: refusals and a deliberate error`; `simple slopes: an inestimable first slope leaves the others their intervals (review round 1)`.

**TA-E-12a (M) `Proposal` Marginal means over a subset of levels.** `emm.emmeans(fit, specs, { levels: { g: [...] } })` (emmeans `at = list(g = ...)`) gives fewer means, or an average over only the named levels; with proportional weights only rows in the kept levels count. In `by` groups where an empty cell leaves one estimable mean, that group has nothing to compare and the other groups keep their Holm and Tukey adjustments. Refused: a level that does not exist, a variable that is not a factor, an empty list. Extends TA-E-12.
- Given a two-factor model with a covariate, When means are taken over a subset, equal and proportional, Then they match emmeans (1e-9). Check: `means over a subset of levels (emmeans at = list(...)), equal and proportional`.
- Given an empty cell, Then Holm P within 1e-9 and Tukey P within 1e-6 of emmeans. Check: `by groups with one estimable mean beside groups with several (empty cell), Holm and Tukey`.

**TA-E-3d (M) `Proposal` Missing values: refused by default, complete cases only when asked.** `model.missing` is `'refuse'` (default) or `'drop'`; any other value is refused. With `'drop'`, rows missing the response, a term variable or the weight are left out and `fit.missing` reports the rows kept, the rows dropped and any factor level lost; a cluster array of the original length is aligned to the kept rows. Other engines still refuse missing values. Default by two agents (QUESTIONS.md, 19 November: lab data are rarely missing at random; silent dropping changes n, df and balance). Extends TA-E-3, TA-E-9.
- Given data with missing values, When fitted by default, Then refused; When fitted with `'drop'`, Then coefficients, SEs, Type I table and marginal means equal R `na.omit` (1e-9), and with weights equal the fit on the kept rows (1e-12). Check: `missing values: refused by default; drop gives complete cases (R na.omit), rows reported`; `missing drop: a cluster array of the original length follows the kept rows (review round 1)` (1e-14).

**TA-G1-7a (M) `Proposal` Split plots by error strata.** `splitplot.aov({ response, terms, error: 'block/A/B' }, data)` equals R `aov` with `Error()`: strata by projection, Type I sums of squares within each stratum, each F on its own stratum residual; split-split plots (four strata) and a covariate accepted; `balanced: false` when a term falls in two strata. Refused: a malformed error term, case weights, an error variable missing or of the wrong length or with a missing value. Extends TA-G1-7 (the fixed-strata route; the mixed-model route stays with TA-E-6).
- Given `G1.splitPlot.1`, When analysed, Then strata F and mean squares within 1e-10 and P within 1e-8. Check: `split plot: G1.splitPlot.1 (strata F, mean squares, P) to its stated 1e-10`.
- Given a split-split plot, an unbalanced plot (two sub-plots lost) and a covariate, Then R `aov` with Error() at 1e-9 (unbalanced and covariate 1e-8); given the main plot tested on the within-plot residual, Then the reference fails. Check: `split plot: R aov with Error() (split-split plot; unbalanced; covariate)`.

**TA-E-13a (M) `Proposal` CR2 with case weights.** With case weights, CR2 follows clubSandwich's default (identity working covariance on the original scale): covariance, Satterthwaite df and P per coefficient, and the HTZ Wald test. Unit weights give the unweighted result. Extends TA-E-13, TA-G9-13.
- Given a weighted fit with clusters, Then the covariance, df and P match clubSandwich 0.5.10 (df and P 1e-8; HTZ F, df2 and P 1e-8) and the stored 0.7.0 CR2 matrices in `weights-refs.json` at 1e-8; unit weights equal the plain fit (1e-10). Check: `CR2 with case weights: clubSandwich vcovCR, Satterthwaite df and p, HTZ Wald test`; `weights ${key}: HC0 to HC4 and CR0, CR1, CR2 (clubSandwich 0.7.0)` (`weights.test.mjs`).

## B. Multivariate, part 2 (`tally/engine/multivariate/`; extends TA-G11-3, TA-G11-7)

**TA-G11-3a (M) `Proposal` PERMANOVA, PERMDISP and Mantel with seeded permutations.** `permanova(D, { terms }, data, { by, permutations, seed, strata })` with `by` sequential (`terms`), marginal or overall, as vegan: objects permuted for every term, denominator the full-model residual; an aliased term is a row with df 0 and `reduced: true`. `permdisp` (centroid, with or without bias adjustment) permutes residuals from the group means. `mantel` (Pearson or Spearman) permutes the objects of the first matrix. P = (count + 1) / (B + 1); a permuted statistic within 1e-9 of the observed (relative to max(|obs|, 1)) counts; strata shuffle within strata only; every result reports `permutations`, `seed`, `source`, `generator`. Bray-Curtis and Euclidean distances built in. Refused: fewer than 3 objects, a matrix not symmetric, a non-zero diagonal, negative or non-finite entries, no residual df, no term, `by` other than the three, a permutation count or seed that is not a whole number, a supplied permutation that is not a rearrangement or moves an object out of its stratum, Kendall, a matrix whose distances are all equal. Extends TA-G11-3.
- Given the 10 R cases for these three (vegan 2.6.4), When run, Then statistics within 1e-9 (PERMDISP F and distances 1e-8, its F-test P 1e-7) and P equal to vegan's to 1e-12 when vegan is given Tally's permutations. Check: `R permanova.bray.terms` and the other `R <id>` tests (`permanova.*`, `permdisp.*`, `mantel.*`).
- Given Euclidean distances, Then PERMANOVA sums of squares equal the ANOVA and MANOVA trace; Mantel of a matrix with itself is 1; seeded permutations repeat exactly. Check: `PERMANOVA with Euclidean distances equals the univariate and MANOVA sums of squares`, `Mantel: identical matrices give r = 1; Spearman is invariant to a monotone transform`, `seeded permutations reproduce exactly and are reported`, `permutations within strata never move an object out of its stratum`, `deliberate errors are refused`.

**TA-G11-3b (S) `Proposal` Correspondence analysis, Procrustes and PROTEST.** `ca` gives singular values, masses, inertias and standard coordinates (columns up to sign); `procrustes` (scaled or not) gives ss, scale, rotation, translation and rmse; `protest` permutes the rows of Y, within strata when given. Refused: a table that sums to 0, negative entries, fewer than two rows; Procrustes with unequal rows, more columns in X than Y, or every row the same. Extends TA-G11-3.
- Given the R cases, Then `ca::ca` 0.71.1 and `vegan::cca` eigenvalues, vegan `procrustes` and `protest` within 1e-9. Check: `R ca`, `R procrustes.scaleTRUE`, `R procrustes.scaleFALSE`, `R protest`; `correspondence analysis: eigenvalues sum to the inertia, chi2 = n inertia`; `Procrustes: a rotated, scaled, shifted copy fits exactly; PROTEST r = 1`.

**TA-G11-7a (M) `Proposal` Box's M for equal covariance matrices.** `boxM(Y, groups)` gives M with its chi-square and F forms (Box 1949). Refused: a group with no more rows than columns, a singular group covariance, fewer than two groups. Extends TA-G11-7.
- Given iris and a small two-group case, Then M, chi-square and F match base R code written from Box (1949) within 1e-9. Check: `R boxM.iris`, `R boxM.small`; `Box's M: equal samples give M = 0`.

## C. Built but not specifiable yet

- **PERMANOVA default permutations:** TA-G11-3 says 9,999; built default is 999 (`multivariate/NOTES.md`). Needs a decision before TA-G11-3a states a default; the requirement above states none.
- **Box's M second F branch** (c1^2 > c2, e.g. one column) and **Mantel `less` and `two-sided`:** no reference case. Box's M iris against SPSS (M 146.663) and heplots was recalled by a reviewer, not fetched.
- **Tie gap:** Tally counts ties within 1e-9 relative, vegan within 1.5e-8 absolute; P can differ when a permuted statistic falls between.
- **Not built:** PERMANOVA distance corrections (`sqrt.dist`, Lingoes, Cailliez), PERMDISP by spatial median, SAS-style Type III under an interaction, MCA, CCA, PLS; more than 1448 objects (PERMANOVA 999 permutations about 5 s at 300). lm: 'cells' and 'outer' weights, slopes of log x, split-plot marginal means and their errors, variance components, inverse-variance CR2, random blocks, TOST on paired data, crossover with missing periods, a Type III intercept row.
- **Platforms:** Node only; nothing ran in WebKit, Firefox or Tauri.


## Merge record (19 November 2026)

Merged into `docs/projects/tally-v1/MASTER_SPEC.md` as `Proposal, 19 November 2026` on `claude/tally-spec-merge-4`; staged ids in the text renumbered.

| Staged id | Final id | Result |
|---|---|---|
| TA-G9-6a | TA-G9-20 | merged after TA-G9-6 |
| TA-E-12a | TA-E-42 | merged after TA-E-12 |
| TA-E-3d | TA-E-43 | merged after TA-E-3 |
| TA-G1-7a | TA-G1-21 | merged after TA-G1-7 |
| TA-E-13a | TA-E-44 | merged after TA-E-13 |
| TA-G11-3a | TA-G11-10 | merged after TA-G11-3 |
| TA-G11-3b | TA-G11-12 | merged after TA-G11-10 |
| TA-G11-7a | TA-G11-11 | merged after TA-G11-7 |

Held items (section D), decided 19 November 2026 (QUESTIONS.md, "Spec merge 4: five held items"): PERMANOVA default 9,999 as TA-G11-3, stated in TA-G11-10, engine change owed; the rest of section C stays unmerged.
