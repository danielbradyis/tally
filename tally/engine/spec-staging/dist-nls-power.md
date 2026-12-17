# Specification staging: distributions, curve fits (NLS) and power (19 November 2026)

Proposed requirements for the statistics manager to merge into `docs/projects/tally-v1/MASTER_SPEC.md`, one at a time. Nothing here edits the specification. Format as section 4: `**ID (M) \`Proposal\` Title.**`, then Given/When/Then lines with a `Check:`. Status of all: `Proposal`, 19 November 2026. IDs carry a letter after the requirement they extend (for example TA-E-7a) so none collides with a number another session adds; the merger may renumber. Only built behaviour is proposed. Built code: `tally/engine/distributions/`, `nls/`, `power/` (notes files there). Where a case id is quoted it is in the stored reference files named in the notes.

Read for this: MASTER_SPEC TA-E-2, -3 (head), -5, -7, -9, -10 (head), -11 (head), TA-G1-1, TA-G3-1 to -7, TA-G7-1 to -5, TA-R-6, TA-S-3, TA-PL-7 (head); catalogue rows 10.1 to 10.25, 26.1 to 26.9, step 1 of 36.2; `distributions/NOTES.md`, `NOTES-EDGES.md`, `NOTES-MVT.md`; `nls/NOTES.md`; `power/NOTES.md`; test names in `distributions/test/`, `nls/test/nls.test.mjs`, `power/test/power.test.mjs`; `pipeline/tally-v1/QUESTIONS.md` entries "5PL several minima" (18 Nov), "two engine conventions" (19 Nov, Lachin-Foulkes) and the Bayes entries (nothing in these three folders implements them; TA-E-11 already holds the default).

## A. Distributions (extend TA-E-7; sources `distributions/NOTES*.md`)

**TA-E-7a (M) `Proposal` Accuracy standard for the distribution functions.** Thirteen families (normal, t, F, chi-squared, beta, gamma, noncentral t, chi-squared and F, binomial, Poisson, negative binomial, hypergeometric), each with `cdf`, `sf` (upper tail computed by complement, so a tail near 1e-300 keeps its digits), `quantile` and `isf`, from Boost.Math 1.92.0 in WebAssembly (TA-E-3, TA-E-7). Every function agrees with mpmath at 60 digits to 1e-13 relative (beta 1e-12, noncentral t 1e-11, noncentral F 1e-12); R is the third reference and is the weaker tool for the noncentral families, so a difference above 1e-9 from R counts only where R, not the module, is far from mpmath. Extends TA-E-7, TA-E-2.
- Given the 436 stored cases (20 to 55 per family, tails to 1e-300), When run, Then all 436 are inside the tolerances above. Check: engine test `distributions/test/dist.test.mjs`.
- Given a wrong tail or a first parameter off by one, When run against the same cases, Then each family catches the error in at least 75% of its judged cases. Check: same test (deliberate-error section).

**TA-E-7b (M) `Proposal` Domain limits and reasons.** Bad input, or an argument outside a stated limit, gives NaN and a reason code from `why(family, ...args)` (never a best guess, never a throw, never a hang); the module returns NaN and the code for the caller to turn into the TA-E-9 status `{ ok: false, status, message }` (the module is not wired into Tally yet; that wiring is not built). Limits: noncentral families df in (0, 10,000], |delta| at most 100, lambda in [0, 10,000] (reasons `df_outside_domain`, `noncentrality_outside_domain`; these are what the references could confirm, and above them the central or normal limit is used by the caller, as TA-G7-4g); binomial trials whole and at most 2^31 - 1; Poisson mean in (0, 1e9]; negative binomial successes in (0, 1e5] and p in [0.001, 1]; hypergeometric counts whole, total at most 1,000,000. Extends TA-E-9, TA-E-7.
- Given 1,344 extreme discrete quantile calls, When run, Then every call returns (slowest 220 ms). Given a noncentral argument beyond a limit, Then NaN and the matching reason. Check: engine tests in `dist.test.mjs` (bad-input and sweep sections) and `edge.test.mjs` (35 bad-input checks).

**TA-E-7c (M) `Proposal` Discrete quantile convention.** `k` is floored; `quantile(p)` is the smallest k with cdf >= p and `isf(q)` the smallest k with sf <= q, as R. Extends TA-E-7 (hypergeometric, binomial, Poisson).
- Given a discrete family, When the quantile is asked at a p equal to a cdf value, Then the answer is that k, as R `qbinom`, `qpois`. Check: `distributions/test/dist.test.mjs`, the R comparison of the discrete families (`test/r_reference` output); no separate test title exists.

**TA-E-7d (M) `Proposal` Zero noncentrality is the central distribution.** A noncentrality of exactly 0 is handed to the central family for all twelve noncentral functions, so the results are bit-identical to the central ones; power at no effect equals alpha. Source: edge fix, `NOTES-EDGES.md` (Boost's `ncf_sf(x, df1, df2, 0)` returned minus the cdf). Extends TA-E-7, TA-G7-4.
- Given 120 zero-noncentrality cases, When compared with the central functions, Then identical bit for bit; and a noncentral F power at lambda 0 equals alpha. Check: `distributions/test/edge.test.mjs`; `power.test.mjs` "noncentral F at lambda = 0: power equals alpha".

**TA-E-7e (M) `Proposal` Edge cases that Boost gets wrong are fixed and kept fixed.** (1) t with 1 df, F with 1 and 1 df and beta(1/2, 1/2) use the closed form by `atan2` near zero (Boost's shortcut lost 2.8e-11 at x = 1e-6); (2) far upper quantiles of F and noncentral F (x df1/df2 above 100) are polished by the secant method on the log upper tail, so `f_isf(1e-17, 2, 2)` is 1e17, not a false Infinity; an answer above the largest double stays Infinity. Extends TA-E-7a.
- Given the 804 edge cases against mpmath (60 and 110 digits), When run, Then all agree within 1e-13; the pre-fix build fails 128 of them. Check: `edge.test.mjs`.

**TA-E-7f (M) `Proposal` Studentized range.** `tukey_cdf | tukey_sf (q, k, df, nranges)`, `tukey_quantile | tukey_isf`: k in [2, 2000], nranges in [1, 100], df from 1 to Infinity; the upper tail is integrated directly so small p keep their digits (Copenhaver and Holland 1988). Extends TA-E-7 (studentized range), TA-G1-3 (Tukey).
- Given 20 points against mpmath at 34 digits (df 1 to 100,000 and Infinity, k 2 to 100, nranges 1 to 3), When run, Then worst relative difference 5.7e-15 (limit 2e-12). Given k = 2, Then the range of 2 equals sqrt(2)|t|. Given `G1.tukey.1`, Then 3.8e-12. Check: `distributions/test/mvt.test.mjs`.

**TA-E-7g (M) `Proposal` Dunnett critical value and p for equal or unequal groups.** `dunnett_lambdas(n0, [n])` gives l_i = sqrt(n_i / (n0 + n_i)); two-sided, greater, less. The engine accepts up to 200 comparisons; the product limit of 10 comparisons stays TA-R-6's decision. Extends TA-E-7.
- Given the fly example, When the 95% critical value is asked, Then 2.616533 (2.6165325843); given `G1.dunnett.k3` to `k10`, Then critical value and p at 2.5 agree with NumPy to 1.5e-12 and R `integrate` to 8.5e-14; given 6 points against mpmath at 34 digits, worst 5.0e-15. Check: `mvt.test.mjs`.

**TA-E-7h (M) `Proposal` Contrasts with any correlation: max-t by quasi-Monte Carlo, seeded, with its stated error.** Where the correlation is not one-factor, `maxt_cdf` and `maxt_quantile` use the Genz and Bretz randomised lattice (12 shifts, fixed seed 20261118, so the same answer every run); the result carries `value`, `error` (3.5 standard errors, an estimate, not a proof), `method` and `converged` (false when the error is above the default 1e-6); an integral that does not settle gives NaN, never a guess. The module returns the method and the stated error for the report to print beside the result (TA-E-8; the report is not built). Extends TA-E-7, TA-E-8.
- Given 3 and 5 variables against R mvtnorm, When run, Then difference at most 1.2e-6, inside the stated error (2.9e-6 or less), and the critical value within 9.3e-6; the same call twice is identical. Check: `mvt.test.mjs`.

**TA-S-3a (M) `Proposal (Design: Daniel to decide)` WebAssembly under the content security policy.** The distribution module loads from a hand-written loader with no `eval` and no glue code. Chromium refuses it under `script-src 'self'` and loads it with `'wasm-unsafe-eval'` added; `'unsafe-eval'` is never needed. TA-S-3's "no `unsafe-eval`" therefore stands, and the CSP may carry `'wasm-unsafe-eval'` for this module only. Extends TA-S-3. **Status Design, not for batch merge:** a change to the security model that needs Daniel's decision; TA-S-3's check `security.csp` would have to allow this one token.
- Given the loader and `tally_dist.wasm` under a CSP with `'wasm-unsafe-eval'` and without `'unsafe-eval'`, When loaded in Chromium, Then it loads and a cdf call returns. Check: `distributions/test/measure.mjs` (CSP section; Chromium only; WebKit and WebKitGTK not run).

## B. Curve fits (extend TA-E-5, TA-G3-1 to -6; sources `nls/NOTES.md`, `QUESTIONS.md` 18 Nov)

**TA-E-5a (M) `Proposal` Bounds by transformation.** Positive parameters (EC50, Km, scale) are fitted on the log scale; a parameter given a range is fitted through a logistic map, so the estimate never leaves its bound and there is no projection. One branch of a model is chosen only by a stated bound (5PL `bounds: { b: { lower: 0 } }`). Extends TA-E-5 (log scale), TA-G3-1.
- Given a slack range, When fitted, Then the estimate is unchanged; given a binding range, Then the estimate stays inside it. Given `G3.fit5pl.1` with b bounded to above 0, Then its stored estimates, SEs and covariance at 1e-5. Check: engine tests "bounds by transformation" and the 5PL cases (`nls/test/nls.test.mjs`).

**TA-E-5b (M) `Proposal` The fixed model list and what is checked.** LL4, LL3, LL5 (drc forms, both slope signs, dose 0 kept), Michaelis-Menten (MM), exponential decay or growth (EXP), exponential to a plateau (EXP3), rise to a plateau (RISE) and Gompertz, each with analytic derivatives and self-starts; nothing else is fitted (TA-S-2). Every result carries `validated`: `reference` (checked against R `nls` or SciPy) or `selfOnly`, and the interface is to label a `selfOnly` model (TA-R-6; the interface is not built, and no built model is `selfOnly` now). Extends TA-G3-1, TA-G3-5, TA-G3-6, TA-E-2.
- Given `G3.fit4pl.1`, `G3.fit5pl.1`, `G3.puromycin.profile.1`, `G3.ll3.1`, `G3.ll5.edp.1`, `G3.expdecay.1`, `G3.expgrowth.1`, `G3.exp3.1`, `G3.rise.1`, `G3.gompertz.1` (simulated data: arithmetic checked, not a published answer), When fitted, Then estimates, SEs, covariance, RSS and every profile limit match R `nls` and SciPy at the stored tolerances. Given exact constructed data for each of the 8 models, Then known parameters recover to 1e-7 from the model's own starts. Check: `nls/test/nls.test.mjs` ("validated flag": MM, Gompertz and LL5 are `reference`; the nine reference cases), `refs-nls.json`.

**TA-E-5c (M) `Proposal` Profile limits report a state, never a guess.** `profile(fit, name)` returns each limit as `{ state, value }`: `value` (found), `open` (stays under the cutoff to the search bound; the screen's wording is "not bounded by the data", not built) or `notComputed` (refits failed); no limit is filled in by a Wald interval. Extends TA-E-5 (interval rule, 18 November).
- Given `G3.fit4pl.fly.1`, Then the slope's upper limit is `open`; given `G3.bod.open.1`, Then A upper and k lower are `open` and A lower and k upper found. Check: engine tests of those ids.

**TA-E-5d (M) `Proposal` Several minima: the alternative and its region.** The lowest RSS wins whatever the sign of the slope (`severalMinima` when two runs end more than 1e-6 apart). The next minimum is returned as `alternative`, a full fit with `deltaRss`, marked `indistinguishable` when RSS_alt <= RSS_min (1 + F(0.95; 1, df) / df); the region then has two pieces: `profile` cuts at the lowest RSS and says `otherPiece`, and `profile(fit.alternative, name)` gives the other piece. A minimum outside the region is no piece. Source: `QUESTIONS.md`, "5PL several minima (`G3.fit5pl.1`) decided" (two reviewers, agreed, 18 November). Extends TA-G3-1, TA-E-5.
- Given the 5PL data of `G3.fit5pl.2` (global RSS 47.9262, b < 0), When fitted, Then `severalMinima`, the alternative has RSS 51.0779 (`G3.fit5pl.1`), `indistinguishable` is true (51.08 <= 54.36), estimates, SEs, covariance and absIC50 4.621515 at 1e-5, both pieces' profile limits at 1e-5, the alternative at 1e-3 (R `nls` 1.1e-5, 20 R profile refits 2e-13). Given data with one minimum, Then no alternative. Check: engine tests "several minima..." and the 5PL cases.

**TA-E-5e (M) `Proposal` Weights and fixed parameters.** A weight multiplies the squared residual (weight 2 is the row entered twice); a parameter may be held fixed (LL4 with c fixed at 0 equals LL3). Whether a plan may fix top or bottom stays TA-G3-2. Extends TA-E-5.
- Given weight 2 on a row, Then fit equals the row entered twice; given LL4 with c = 0, Then equals the LL3 fit. Check: engine tests "weights", "fixed parameter".

**TA-E-5f (M) `Proposal` Fits fail with a reason; hostile input never throws.** A failed fit returns `{ status: 'failed', reason }` and no estimate; reasons are codes, not words (the words file is not written). Hostile input (inherited keys, wrong option types, sparse starts, bad bounds, a forged fit, n <= p, negative doses, 200,000 rows) fails with a reason; 200,000 rows fit from the self-starts without overflowing the stack. Extends TA-E-5 (non-convergence shows only the reason), TA-E-9, TA-S-1.
- Given each hostile case, Then a reason and no throw. Check: engine tests "failures show no estimate", "hostile input fails safely", "large data".

**TA-E-5g (M) `Proposal` EDp for LL3 and LL4 from both slope signs.** `ed(fit, p)` gives the estimate, delta-method SE, Wald (information), profile limits and `countedFrom` ('d' when b > 0, 'c' when b < 0), by refitting with EDp as a parameter (e replaced by e (p/(100 - p))^(1/|b|)). Extends TA-E-5 (interval rule, ED10/ED90), TA-G3-1.
- Given `G3.ryegrass.1` and `G3.ryegrass.bneg.1`, `G3.ll3.1`, Then ED10, ED50, ED90, delta SE and both Wald scales at 1e-6, profile limits at 1e-5; the observed-Hessian covariance fails all three 4PL cases by more than 1e-3. Check: engine tests of those ids.

## C. Power and sample size (extend TA-G7-4, TA-PL-7; sources `power/NOTES.md`, `QUESTIONS.md` 19 Nov)

**TA-G7-4a (M) `Proposal` Power results are codes, never words; no throw.** Bad input gives NaN fields and a reason (`why`); nothing throws; assumptions come back as codes (`proportional_hazards`, `all_followed_to_end`, `welch_satterthwaite_approx`) for the words file. Extends TA-E-9, TA-G7-4.
- Given bad, null and extreme input, Then NaN with a reason, never a throw, and extremes stay finite. Check: `power/test/power.test.mjs` "bad input gives NaN and a reason...".

**TA-G7-4b (M) `Proposal` Sample size is the smallest whole n that reaches the target.** Each N function returns the exact (real) n and the smallest whole n whose power is at least the target, per group for unequal allocation. Extends TA-G7-4.
- Given d 0.5, alpha 0.05, power 0.8, two-sided two-sample, Then 64 per group (`G7.power.1`); given two controls, d 1, 1, Then 21 per group (power 0.8187; 20 gives 0.7953). Check: `power.test.mjs` stored cases and "differs from each of the controls".

**TA-G7-4c (M) `Proposal` t-test power: one-sample, paired, two-sample, Welch, unequal n.** Noncentral t; two-sided power counts both rejection tails (as R pwr and statsmodels). Welch uses the planning-SD Satterthwaite df, labelled `welch_satterthwaite_approx`. Extends TA-G7-4.
- Given 5 points against mpmath (noncentral t by integration), Then 1e-11; against R pwr power 1e-9 and n 1e-6; Welch against 2,000,000 simulated trials absolute 0.002 (n 30 and 60) and 0.006 (three small-n cases). Check: `power.test.mjs` t-test tests.

**TA-G7-4d (M) `Proposal` Two proportions and correlation.** Two proportions by the pooled z test (the chi-squared test Tally runs, TA-G7-1), not Cohen's h; correlation by Fisher z with the bias term, not the exact distribution of r. Extends TA-G7-4.
- Given R `power.prop.test` and `pwr.r.test`, Then power 1e-9, n 1e-6; unequal proportions against exact enumeration absolute 0.01. Check: `power.test.mjs` "two proportions", "correlation".

**TA-G7-4e (M) `Proposal` One-way ANOVA from f or from means; general F; the two-by-two interaction.** Noncentral F with lambda from Cohen's f or from the means and SD (unequal cells and extra model terms allowed); interaction n is about 3.9 times a main effect's (catalogue 26.2). Extends TA-G7-4 (`G7.powerAnova.1`), catalogue 26.1, 26.2.
- Given `C26.2.interaction.1` (2 x 2, 20 per cell, delta 0.8, SD 1), Then interaction power 0.4232943, main-effect power 0.9420455, n per cell 49.545 for the interaction and 12.783 for a main effect. Given 4 F points against mpmath, Then 1e-12; interaction lambda from `lm` on the cell means 1e-12. Check: `power.test.mjs` "ANOVA, general F and the two-by-two interaction".

**TA-G7-4f (M) `Proposal` Regression power (Cohen f2).** lambda = f2 (u + v + 1), noncentral F. Extends catalogue 26.2.
- Given `C26.2.regression.1` (u 3, v 96, f2 0.15, alpha 0.05), Then power 0.9049629 and lambda 15 at 1e-8. Check: `power.test.mjs` "regression R-squared power".

**TA-G7-4g (M) `Proposal` Beyond the noncentral guard.** Where df exceeds 10,000, |delta| 100 or lambda 10,000, the normal or chi-squared limit is used; power is given as 1 or 0 only when certain (a 9 SD margin), otherwise NaN with `noncentrality_outside_domain` (conservative). Extends TA-E-7b.
- Given df 1, delta 101 at tiny alpha, Then NaN with that reason, not a wrong 1. Check: `power.test.mjs` bad-input test (round 1 review fix).

**TA-G7-4h (M) `Proposal` Log-rank sizing by events.** `survivalHazardRatio` turns "share of controls dead by the end" and "how many more out of 100" into HR = ln(1 - treated share) / ln(1 - control share) (controls 50% dead, 20 more per 100: 1.737 in dying); `survivalEvents` by Schoenfeld (default) or Freedman with an allocation ratio (treated / control); `survivalN` gives deaths, expected deaths per group and n per group; `survivalPower` inverts it. Assumptions as codes (TA-G7-4a). Extends TA-G7-4 (log-rank), catalogue 26.1.
- Given HR 0.5, power 0.8, alpha 0.05 two-sided, equal allocation, Then 66 events (65.346 exact). Given powerSurvEpi Freedman and Schoenfeld cases, Then whole n equal and power 1e-9. Check: `power.test.mjs` "survival by events". Closed forms in the normal distribution, one tail, so events and power invert each other. **Amend TA-G7-4:** replace "by the noncentral distributions (TA-E-7)" with "by the noncentral distributions (TA-E-7), and for log-rank by the closed forms of TA-G7-4h".

**TA-G7-4i (M) `Proposal` Total n for log-rank: Lachin-Foulkes, log hazard ratio scale by default.** Exponential survival, uniform accrual, loss to follow-up; the default scale is the log hazard ratio (the scale of the log-rank and Cox tests and of Tally's Schoenfeld default); `scale: 'difference'` is the 1986 paper's hazard-difference test; the result also returns the other scale's N so a report can state both (not built). The formula is asymptotic (at about 100 events simulated power 0.825 against 0.802); the result's assumptions are to be shown. Source: `QUESTIONS.md`, "two engine conventions found by the R cross-checks" (2026-11-19, two reviewers; round 1 split, round 2 both chose log). Extends TA-G7-4h, catalogue 26.1.
- Given control hazard 0.1, HR 0.6, accrual 2, duration 5, dropout 0.02, Then log scale 465.50 (n 466) equal to a recorded gsDesign `nSurv` 3.11.0 value (`r_check.json`; gsDesign was not re-run here) at 1e-4, and difference scale 479.19 (n 480) equal to a base R recomputation at 1e-9 and to mpmath (event chance integrated over entry) at 1e-11; a seeded log-rank simulation at the log-scale N stays within absolute 0.025 of the formula's power (0.801 against 0.800 at N 466; 0.791 against 0.804 at N 182). Check: `power.test.mjs` "Lachin-Foulkes ..." (three tests), `r_check.test.mjs`.

**TA-G7-4j (M) `Proposal` Differs from each of the controls (catalogue row 9).** Power that every contrast with a control is significant in the same direction, each at the unadjusted alpha (intersection-union), by the noncentral multivariate t with the shared-line correlation; `eachControlN` the smallest whole n. A second control costs power; with one control it is the two-sample t test. Extends TA-E-7g, TA-G7-4, analysis TA-G1-4.
- Given d (1, 1), line n 20, controls 20 and 20, Then power 0.795273, equal to mpmath at 1e-9 and R mvtnorm `pmvt` at 2e-6; two further cases (unequal n; three controls) likewise; one control equals `tPower` at 1e-11; no effect equals twice the central `mvt_cdf`. Check: `power.test.mjs` "differs from each of the controls".

**TA-G7-4k (M) `Proposal` Equivalence power and n (TOST).** Exact (Phillips 1990) for parallel, paired and 2 x 2 crossover designs, raw or log scale; default level a 95% interval (0.025 per side), `purpose: 'bioequivalence'` 90%. Extends catalogue 26.2 (MASTER_SPEC has no requirement for the TOST analysis itself: that analysis-side requirement is missing and is not proposed here, because it is not built in this folder).
- Given `C26.2.equivalence.1` (true difference 0.1, margin 0.5, SD 1, 50 and 50), Then power 0.5425179; `C26.2.equivalence.2` (0, margin 1, SD 1.2, 6 and 9) Then 0.0554967 at 1e-7; crossover, paired, asymmetric and large-df points against mpmath 1e-9 to 1e-11. Check: `power.test.mjs` "TOST equivalence power".

**TA-G7-4l (M) `Proposal` Cluster design effect.** 1 + (m - 1) ICC for equal sizes; Eldridge's CV form for unequal sizes; a three-level form. Extends catalogue 26.3.
- Given `C26.3.deff.equal.1` (m 20, ICC 0.05, n 400), Then 1.95 and effective n 205.128; `C26.3.deff.eldridge.1` Then 2.295; `C26.3.deff.threelevel.1` Then 3.85, at 1e-8. Check: `power.test.mjs` "26.3, 26.7, 26.8, 26.9".

**TA-G7-4m (M) `Proposal` Pilot SD upper limit and safeguard power.** Browne's one-sided upper limit of a pilot SD (factor from chi-squared) at 80% and 95%; safeguard effect from the lower limit of the observed d's noncentrality; never size from the pilot effect. Extends catalogue 26.7.
- Given `C26.7.pilotsd.1` (SD 12, n 15), Then factors 1.2160468 and 1.4596894, limits 14.59256 and 17.51627; `C26.7.safeguard.1` (d 0.6, 20 and 20, 60% interval) Then safeguard d 0.3237151, 150.77 per group against 44.59 naive. Check: `power.test.mjs` "26.3, 26.7, 26.8, 26.9".

**TA-G7-4n (M) `Proposal` Minimum detectable effect in cluster designs.** MDES from J clusters, n per cluster, ICC, proportion treated and pretest R-squared at both levels (Bloom). Extends catalogue 26.8.
- Given `C26.8.mdes.1` (J 40, n 60, ICC 0.15, R2 0.5 and 0.3), Then MDES 0.2651749, multiplier 2.877636, df 37; `C26.8.mdes.2` Then 0.9164914, df 10, at 1e-8; swapping the two R-squared values is caught. Check: same test.

**TA-G7-4o (M) `Proposal` ICC with a range from few groups (equal group sizes).** ICC from a one-way layout with its F interval, standard error and the design effects at the planned cluster size. Extends catalogue 26.9.
- Given `C26.9.icc.1` (6 groups of 5), Then ICC 0.3635366 (0.0425546 to 0.8227426), SE 0.2208965, at 1e-8. Check: same test.

## D. Built but not specifiable yet

- **Grid start (TA-E-5):** the specification says a grid over log EC50 and slope with the best 5 refined; built is multi-start from the self-starts (and 5PL f starts 0.5, 1, 2 on both signs), no grid. Needs a decision.
- **Jacobian check:** TA-E-5 requires complex-step derivatives at 1e-10; built is differences at 1e-8 on every model (`nls.jacobian`). Needs a decision: relax the specification or build complex step.
- **Misra1d constructed problem** from both starting values (TA-E-5): not built; only exact-data recovery from each model's own starts is tested. `G3.misra1d` stays unwired.
- **`severalMinima` fires on the fly data** because one self-start ends in a flat fit: the caution is true to the rule but not a second minimum a user should see. Needs a rule.
- **LL5 ED, EDp, profile limits** (`ed` has no LL5), ED ratios, shared parameters across data sets, inequality constraints, bootstrap SEs, diagnostics of row 10.23, binomial and count dose-response by likelihood (budworm case; that engine is `glm`), Deming and York: not built. A binding bound ends as a failure or boundary fit with no message of its own.
- **Slow or failing far refits** (fly slope held near 0.4 hits the 500-iteration limit): the profile walk shortens its step; no stated limit.
- **Reason and state codes** of NLS and power are not yet words in a words file.
- **Quasi-Monte Carlo reach:** about 1e-6 to 3e-6 in 3 million points, so `converged: false` is common and a tail below about 1e-5 gives NaN from `maxt_quantile` (about 5 s). Singular correlations and k above 100, nranges above 3, more than 10 lambdas and non-integer k are not compared with a second tool.
- **Distribution gaps:** `f_isf` with q below 2.2e-308 can give NaN; lower-tail quantiles within 1e-16 of 1 are limited by p; far noncentral t and beta quantiles and shortcuts at a = 1 or b = 1 not swept; noncentral accuracy between tested points not swept; noncentral F with both df above 5,000 and lambda above 2 not checked.
- **Power:** whole n can be one too high about once in 100,000 near n = 300,000; Welch power is an approximation (labelled); each-control with unequal variances or general correlations, non-proportional hazards, unequal-size ICC, Spearman, partial correlation, variances, Poisson rates, factorials and kappa are not built; the interaction formula was not run through `engine/lm` on simulated data; gsDesign and PowerTOST numbers were recorded, not re-run, for Lachin-Foulkes difference scale and the crossover example.
- **Platforms:** nothing here ran in WebKit, WebKitGTK, Firefox or Tauri (TA-N cross-platform items stay open); none of the three folders is covered by `npm test` in `tally/`.
- **Bayes default:** nothing in these folders; TA-E-11 and `G1.bfda.4` already hold it, so nothing is added.


## Merge record (19 November 2026)

Merged into `docs/projects/tally-v1/MASTER_SPEC.md` as `Proposal, 19 November 2026` on `claude/tally-spec-merge-engine`.

| Staged id | Final id | Result |
|---|---|---|
| TA-E-7a | TA-E-19 | merged after TA-E-7 |
| TA-E-7b | TA-E-20 | merged after TA-E-7 |
| TA-E-7c | TA-E-21 | merged after TA-E-7 |
| TA-E-7d | TA-E-22 | merged after TA-E-7 |
| TA-E-7e | TA-E-23 | merged after TA-E-7 |
| TA-E-7f | TA-E-24 | merged after TA-E-7 |
| TA-E-7g | TA-E-25 | merged after TA-E-7 |
| TA-E-7h | TA-E-26 | merged after TA-E-7 |
| TA-E-5a | TA-E-27 | merged after TA-E-5 |
| TA-E-5b | TA-E-28 | merged after TA-E-5 |
| TA-E-5c | TA-E-29 | merged after TA-E-5 |
| TA-E-5d | TA-E-30 | merged after TA-E-5 |
| TA-E-5e | TA-E-31 | merged after TA-E-5 |
| TA-E-5f | TA-E-32 | merged after TA-E-5 |
| TA-E-5g | TA-E-33 | merged after TA-E-5 |
| TA-G7-4a | TA-G7-6 | merged after TA-G7-4 |
| TA-G7-4b | TA-G7-7 | merged after TA-G7-4 |
| TA-G7-4c | TA-G7-8 | merged after TA-G7-4 |
| TA-G7-4d | TA-G7-9 | merged after TA-G7-4 |
| TA-G7-4e | TA-G7-10 | merged after TA-G7-4 |
| TA-G7-4f | TA-G7-11 | merged after TA-G7-4 |
| TA-G7-4g | TA-G7-12 | merged after TA-G7-4 |
| TA-G7-4h | TA-G7-13 | merged after TA-G7-4 |
| TA-G7-4i | TA-G7-14 | merged after TA-G7-4 |
| TA-G7-4j | TA-G7-15 | merged after TA-G7-4 |
| TA-G7-4k | TA-G7-16 | merged after TA-G7-4 |
| TA-G7-4l | TA-G7-17 | merged after TA-G7-4 |
| TA-G7-4m | TA-G7-18 | merged after TA-G7-4 |
| TA-G7-4n | TA-G7-19 | merged after TA-G7-4 |
| TA-G7-4o | TA-G7-20 | merged after TA-G7-4 |
| TA-S-3a | none | held: awaits Daniel (content security policy) |

Update (19 November 2026): TA-S-3a is no longer held. The high manager allowed `'wasm-unsafe-eval'` (WebAssembly compilation only; `'unsafe-eval'` stays forbidden), relayed by the statistics manager. Merged as **TA-S-7**, after TA-S-3, with an added criterion that `security.csp` proves `'unsafe-eval'` is still forbidden (by whole tokens). The policy change in code is a separate task.
