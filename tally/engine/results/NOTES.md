# Tally engine, results: working notes

## Probability of superiority interval (2026-11-19)
Target: theta = P(Y_b > Y_a) + 0.5 P(tie), the `superiority` of `mannWhitney` (results.mjs) and of each `kruskal` pair (groups.mjs).

**Simulation** (`node test/sim_superiority.mjs 4000`; seed 20261119, `makeRng` from `../ranks/core.mjs`; output `test/sim-superiority.json`). 20 scenarios x 8 sizes = 160 cells, 4000 data sets each (Monte Carlo SE of a coverage near 0.95 about 0.0034), nominal 95%:
- no ties: normal shift with equal SD, with SD ratio 1.5 and with SD ratio 3 (y SD larger), theta 0.5, 0.7, 0.85, 0.95 (true theta from the normal formula);
- ties: five-point scale (latent normal cut at -1.2, -0.4, 0.4, 1.2; shifts 0, 0.6, 1.4, 2.4) and Poisson counts (means 1, 2, 4, 6 against 1); true theta exact from the probabilities;
- sizes (n_y, n_x): (5,5), (10,10), (20,20), (30,30), (5,15), (15,5), (10,30), (30,10).
A data set without an interval counts as a miss. Candidates: Brunner-Munzel t (BM; variance equal to DeLong's), BM on the logit scale (Pauly, Asendorf and Konietschke 2016), Hanley-McNeil variance on the logit scale, Newcombe (2006) method 5, and `auto` (BM logit, Newcombe 5 where the logit interval does not exist: estimate 0 or 1 or no placement spread). Fay and Malinovsky (2018) was not simulated (proportional-odds model, larger build).

| method | mean | min | cells < 0.93 | ties mean (min) | no ties mean (min) | n=5 mean (min) | theta 0.95 mean (min) | mean width |
|---|---|---|---|---|---|---|---|---|
| auto | 0.9709 | 0.8605 | 5 | 0.9672 (0.8605) | 0.9733 (0.9015) | 0.9825 (0.9248) | 0.9716 (0.8605) | 0.4007 |
| newcombe_5 | 0.955 | 0.8505 | 15 | 0.9648 (0.9393) | 0.9485 (0.8505) | 0.9543 (0.8505) | 0.9608 (0.8765) | 0.3432 |
| brunner_munzel_t | 0.8581 | 0.3538 | 110 | 0.8561 (0.3538) | 0.8595 (0.3825) | 0.8104 (0.3538) | 0.7279 (0.3538) | 0.38 |
| brunner_munzel_logit | 0.9111 | 0.3458 | 44 | 0.9135 (0.3458) | 0.9095 (0.3772) | 0.8601 (0.3458) | 0.8016 (0.3458) | 0.4126 |
| hanley_mcneil_logit | 0.9049 | 0.3263 | 49 | 0.9181 (0.3263) | 0.8962 (0.3415) | 0.8465 (0.3263) | 0.8009 (0.3263) | 0.3855 |

Columns: mean and minimum coverage over cells; cells below 0.93; the same over tied and untied scenarios, cells with a group of 5, and cells with true theta above 0.9 (column "theta 0.95"); mean width (clipped to [0, 1]).

Findings. BM t and the logit forms fail mostly where the sample is separated (estimate 0 or 1 means no placement spread, so no interval); BM t also leaves [0, 1]. Newcombe 5 is the narrowest and near nominal with ties (minimum 0.939) and equal spread, but falls to 0.85 to 0.88 with SD ratio 3 and 0.92 with SD ratio 1.5 when the small group has the larger spread (n 5 v 15, 10 v 30): its variance assumes a common shape. All 15 of its cells below 0.93 are unequal-spread cells; its misses near the ceiling are low (it understates the effect). `auto` keeps the BM variance (valid under unequal spread) and is below 0.93 in 5 cells: five-point shift 2.4, n 30 v 10 (0.861), SD ratio 3 with theta 0.85 at 10 v 30 (0.901) and theta 0.95 at 30 v 30 (0.902), Poisson 6 v 1 at 30 v 30, SD ratio 3 theta 0.7 at 5 v 15. Its misses there are high (near-separated samples, estimate close to but not 1, where the BM variance is too small): the interval overstates the effect. It is conservative at n = 5 (0.986 to 0.998, widths 0.64 to 0.80 against Newcombe's 0.47 to 0.56, close to uninformative) and 17% wider on average.

**Choice (tier 2, rule 5): `auto`.** Rule: fewest cells below 0.93 and highest minimum (an interval that covers too rarely misleads; one too wide only loses precision), width second. Newcombe 5 stays available (`method: 'newcombe_5'`) and is the better choice if equal spread can be assumed. Independent check (one Opus subagent, one round): AGREE, with the reservations above (narrow margin from one scenario family; high misses near the ceiling; wide at n = 5); its suggested gaps (SD ratio 1.5, size 30 v 10) were added and the ranking held. Open: a fallback (or the wider of the two) also when the estimate is near 0 or 1 might remove the ceiling misses; not simulated.

**Bug found by the reference:** the first Newcombe 5 bisection for the upper root never ran (interval reversed), so the first simulation (Newcombe mean 0.937) was wrong; fixed before the run above, and the R check (`test/make_refs_superiority.R`, independent `uniroot`) agrees to 1e-15.

**Reference independence:** the BM t interval, df and DeLong SE come from separate R packages (brunnermunzel 2.0, pROC 1.19.1); the R logit step and Newcombe 5 variance are a second hand-written copy of the published formulas (checked against Newcombe 2006 by the reviewer), with independent root finding (`uniroot`). `hanley_mcneil_logit` is simulation-only, without an R case. `test/sim-superiority.json` is the script's output rounded to 4 decimals and stored as `columns` plus `rows`; a rerun reproduces it.

**Second round (19 November, results-19): new default `newcombe_5_bm`.** The table above is the first-round grid; `test/sim-superiority.json` now holds the second. Grid widened to 44 scenarios x 8 sizes = 352 cells (same seed, 4000 reps): true theta 0.99 added; x as the more variable group (SD 3); spread ratio 5 both ways; theta 0.3 and 0.1; lognormal (log SD 2 v 1); binary data. Candidates (prototyped, then two independent reviewers, one round): `auto`, Newcombe 5, the union of the two, and Newcombe 5 with variance factor kappa = max(1, V_BM / V_N5(theta-hat)) using the t quantile at the BM df only when kappa > 1, or always (df at least 1), or at min(df, min(n) - 1).

| method (352 cells) | mean | min | cells < 0.943 | n=5 mean | mean width |
|---|---|---|---|---|---|
| newcombe_5_bm | 0.9756 | 0.9185 | 10 | 0.9817 | 0.381 |
| auto | 0.9715 | 0.8595 | 25 | 0.9823 | 0.385 |
| newcombe_5 | 0.9468 | 0.7893 | 118 | 0.9469 | 0.326 |
| brunner_munzel_logit | 0.8275 | 0.0768 | 155 | 0.7563 | 0.411 |

Why the old default failed: near-separated samples (estimate near 1, placements nearly constant) give a BM variance that is too small, so the logit interval sits above theta (high misses); Newcombe 5 fails under unequal spread because its variance assumes a common shape. The score form of Newcombe 5 handles the ceiling, and the BM variance (with Welch-type df) handles unequal spread. All 10 cells below 0.943 are spread ratio 5 (small group the more variable) or theta 0.99 with unequal spread; every candidate fails there (union 0.89 to 0.91, `auto` 0.87 to 0.91; reviewer stress runs). The min(n) - 1 df variant passes more of that corner but is 20% wider at n = 5 (coverage 0.993) and still fails two theta-0.99 cells: rejected. A studentised permutation interval (Pauly, Asendorf and Konietschke 2016), prototyped by a reviewer, did worse almost everywhere. Not built: Fay and Malinovsky (2018; proportional odds, expected to fail under unequal spread), Halperin, Hamdy and Thall (1989; conservative bound, wider).

**Choice (tier 3, data quality): `newcombe_5_bm`.** Two independent reviewers: both chose it (PASS on the 184-cell grid, minimum 0.9475; both flagged the spread-ratio-5 corner as a known limit and asked that kappa be labelled Oscail's own, validated by simulation only). Reference: `test/make_refs_superiority.py` (SciPy 1.18.1; BM variance in rank form, asserted equal to the R brunnermunzel values; `brentq` roots) agrees with the JavaScript to 7e-16; at the bounds it reproduces the R Newcombe 5 values. R could not be installed (no route to CRAN or the Ubuntu archive), so `newcombe_5_bm` has no R case yet.
- R checks (19 November, `claude/tally-engine-r-checks-2`). Superiority `newcombe_5_bm`: `test/make_refs_superiority_bm.R` (Newcombe 2006 method 5 and the Brunner-Munzel rank-form variance written in R, checked against brunnermunzel 2.0 and pROC DeLong to about 1e-15), `superiority-r.test.mjs`, 12 cases at 95% and 90%: limits within 3e-15, kappa 4e-15, df 5e-14. icluster CR2: `make_refs_icluster_cr2.R` run (glm now started and polished as `make_refs_icluster.R`; without that R's glm diverged on one_bin_8vials), `icluster-r.test.mjs`: clubSandwich's lm method on the working-weighted rows equals the engine's CR2 (covariance 1.4e-9 relative), Bell-McCaffrey df (3e-11) and design df (1e-8 tolerance). clubSandwich's own glm method differs: SE by up to 8% (daily_20vials, mixed_checks_12vials) and 43% (one_bin_8vials), df by up to 0.5%, because it takes the symmetric root of Theta^(1/2)(I - H_gg)Theta Theta^(1/2) with Theta = V(mu) rather than of (I - H_gg) on the weighted rows; both meet the Bell-McCaffrey unbiasedness condition and agree when V(mu) is constant within a vial. Pinned as a known difference; which root the rule should use is open (QUESTIONS.md, "r-checks-2: icluster CR2 against clubSandwich"). Engine unchanged.

## nbreg when theta has no finite maximum (19 November 2026, `claude/tally-engine-results-28`)

Chooser audit B (`groups.mjs:137`) reported that `nbreg` fell back to Poisson for both models. Confirmed. When the full model's theta ran to infinity (the sample is not overdispersed within the sides), the smaller model and every profile point were fitted as Poisson too. On 400 such invented data sets the full model's theta was truly infinite in all 400 (R: likelihood maximised over theta; `MASS::glm.nb` warned in all 400), but the smaller model had a finite theta in 161, and there the LR was overstated by up to 17.

Now: the Poisson fit is reported only as the limit of the negative binomial and is stated (`family: 'poisson'`, `dispersion.thetaInfinite`, check `alpha_at_zero`). Each fit finds its own theta: the smaller model and each profile point are negative binomial and take the Poisson limit only if their own theta has no finite maximum (`test.smallerModel`, `test.smallerTheta`, `dispersion.poissonPathCiChecked: true`). The same holds the other way (full model negative binomial, smaller model at the limit; was refused as `no-overdispersion`). A refit whose theta search stalls (very large finite theta) is settled by a bounded search on log theta. Refusal `profile_failed` if a limit still cannot be found (0 in 16,000 simulated data sets). Engine (`glm.mjs`): the negative binomial log-likelihood, theta score and information are written so that they do not cancel at a large theta (was about 1e-6 off near 1e8).

Reference: `test/make_refs_nbreg_limit.R` (R 4.3.3, MASS 7.3-60.0.1), five invented cases, LR, P, theta, ratios and profile limits to 1e-6.

Type I error, seeded null simulation (true theta 3 unless said, rate 3, exposure uniform 0.5 to 3, 4,000 data sets a row, nominal 5%; MC SE in brackets). "On the limit path" is conditional on a sample that shows no overdispersion, which is a selection effect: the same figure from R's exact likelihood is 22%.

| Per side | Share on the limit path | Rejects on the limit path | Rejects overall |
|---|---|---|---|
| 4 | 23.9% | 19.9% (1.3) | 9.3% (0.5) |
| 4, theta 1 | 7.7% | 36.4% (2.7) | 11.2% (0.5) |
| 6 | 11.2% | 21.5% (1.9) | 7.9% (0.4) |
| 10 | 2.5% | 25.3% (4.4) | 6.5% (0.4) |

Before the fix (2,000 data sets, another seed): 25.2% (2.0), 32.6% (3.9) and 25.9% (2.9) on the limit path for the first three rows. So the fix removes the overstated LR but the path stays too optimistic: with this few units the sample cannot estimate the overdispersion. The check therefore carries `caution: 'overdispersion_not_estimable', anticonservative: true` for the screen to show.

**Choice (behaviour tier): report the limit, stated, with the caution; do not refuse.** One independent check chose it: a refusal moves the user to a plain Poisson or t test, which is worse and unlabelled, and the finite-theta path is itself above 5% at 4 a side. Its condition not applied: flooring the quasi-Poisson dispersion at 1 on this path (the sensitivity analysis is fixed in advance, TA-G11-1; a floor would show the plain Poisson result). Left for the statistics manager.

Diff review (one independent subagent, PASS, two findings fixed): the df of the model test is the rank difference, not sides minus 1 (a covariate may already span a side; refusal `sides_not_separable_from_covariates` at df 0); the `stalled` reference case now really runs the bounded search (`dispersion.thetaSearchBounded > 0` is asserted).

## nbreg: size at small samples, step 1: P and intervals withheld (19 November 2026, `claude/tally-engine-nbreg-size`)

Fault (statistics manager 8, from results-28): the chi-squared likelihood ratio of `nbreg` rejects a true null too often at small samples. Measured again here on the merged code, two sides, rate 3, exposure uniform 0.5 to 3, 4,000 seeded data sets a cell, nominal 5% (Monte Carlo SE about 0.35 points; "limit" = share of data sets on the Poisson-limit path and the rejection among them):

| Per side | theta 0.5 | theta 3 | theta 20 | Poisson | on the limit path (theta 3) |
|---|---|---|---|---|---|
| 3, 3 | 10.9% | 11.8% | 6.4% | 3.7% | 21.6% (37% of sets) |
| 4, 4 | 9.7% | 9.4% | 5.6% | 3.8% | 21.9% (25%) |
| 6, 6 | 8.1% | 8.8% | 5.1% | 4.0% | 23.2% (10%) |
| 10, 10 | 7.3% | 6.8% | 6.0% | 4.2% | 21.2% (2.5%) |
| 20, 20 | 5.8% | 6.4% | 5.7% | 4.5% | (0.1%) |
| 3, 6 | 8.5% | 8.8% | 5.3% | 4.0% | 20.9% (21%) |
| 4, 10 | 7.7% | 9.0% | 5.5% | 3.8% | 25.2% (8%) |
| 6, 20 | 6.4% | 6.0% | 5.7% | | 10.3% (0.7%) |
| 10, 20 | 6.2% | 6.2% | 5.1% | | 15.8% (0.5%) |
| 30, 30 | 5.8% | 5.2% | | | |
| 50, 50 | 4.8% | 5.9% | 5.4% | | |

Above 0.055 at every size from 3 to 20 a side for theta 0.5 or 3; at 30 and 50 a side 4.8% to 5.9%, which 4,000 data sets cannot tell from 5.5%. On the limit path about 20% at every size. The quasi-Poisson F (the sensitivity) is itself 7% to 9% at theta 0.5 at every size up to 50 a side, so it is not a replacement.

**Step 1 (rule given by the manager).** `nbreg` gives no P and no interval where the measured rejection is above 0.055: (a) the full model is the Poisson limit (`testReason: 'overdispersion_not_estimable'`, any size), (b) fewer than 30 units in the smallest side (`'lr_liberal_small_samples'`). Then `test: null`, `testReason`, `cautions: [{ id, on: 'test' }]`, `resultClass: 'C7'`, `effect.ci: null`; each ratio keeps `estimate`, `logEstimate`, `seConditional`, `seJoint` and has `ci`, `open`, `waldCi`, `p`, `pShown` null with `reason`; no `pHolm`; `sensitivity.sameClass: null`. The withheld numbers stay under `unadjusted` (`basis: 'information'`, `reference: 'chi_squared'`, `anticonservative: true`, `test`, `ratios`), so the R and statsmodels references still check them; a screen must not show them as the result. The threshold 30 is the first measured size whose rejection is not clearly above 0.055; it is provisional until step 2.

**Dispersion floor (the independent check's condition from results-28, now applied).** On the limit path the quasi-Poisson sensitivity's dispersion is the larger of the Pearson estimate and 1 (`sensitivity.result.dispersionFloor: 1`, `dispersionUnfloored`): a sample that shows no overdispersion is no evidence of underdispersion. New engine option `dispersionFloor` in `glm.fit` (quasi families only; the fit carries `dispersionFloor`, `dispersionUnfloored`, `dispersionFloored`); standard errors, F and profile limits follow the floored value. Off the limit path the sensitivity is unchanged.

## nbreg: size at small samples, step 2: Pearson-scaled F on the reference df (19 November 2026, `claude/tally-engine-nbreg-size`)

**Route.** Every likelihood-ratio statistic of `nbreg` is divided by `scale` = max(1, X2 / reference df), X2 the Pearson chi-squared of the full fit at its fitted theta (variance mu + mu^2/theta; mu on the Poisson limit), and referred to F on the reference df: the model test to F(df, reference df), each side to F(1, reference df). Reference df = residual df, less 1 when a finite theta was estimated (theta is a fitted parameter); nothing is taken off on the Poisson limit. The profile-likelihood limits use the same cutoff (LR(b)/scale = t(0.975, reference df)^2, theta re-estimated at each b), so an interval excludes 1 exactly when its P is under 0.05 (0 disagreements in the simulation); the Wald limits are t x root(scale) x se. Why it works: theta by maximum likelihood understates the overdispersion because it does not pay for the mean coefficients; the Pearson ratio of the fitted model is then above 1 on average and corrects the statistic, and the floor at 1 never makes the test less strict than the plain F reference. Step 1's withholding in `nbreg` by size and on the limit path is gone; one narrower rule remained (a fitted theta under 0.3, below), replaced on 20 November by step 3.

**Candidates, by evidence** (same simulated data sets, 8,000 to 10,000 a cell; rate 3, exposure uniform 0.5 to 3; cells 3 to 20 a side, unequal sides, theta 0.5, 3, 20, Poisson, rate 0.5 and 30, three sides, one covariate, exposure 4 times larger in one side):
- LR on chi-squared (before): 3.7% to 14.5%.
- LR/df on F(df, n - p): up to 5.8% (6, 20, theta 0.5) and 6.0% to 6.6% with a covariate. Not enough.
- Quasi-Poisson F (the sensitivity), dispersion floored or not: 7% to 9% at theta 0.5 at every size to 50 a side. Not a candidate.
- Wald on t(n - p): up to 7.6%.
- Pearson-scaled F on n - p: at most 5.2% (10,000 a cell); one covariate cell 5.7% in the 8,000 run and 5.1% in the 10,000 run (pooled 5.4%).
- Pearson-scaled F on n - p - 1 always: at most 5.3%, but about half the power at 4 a side.
- **Chosen: Pearson-scaled F on the reference df above** (n - p - 1 with a finite theta, n - p on the limit): at most 5.0% in the same cells.
- Permutation test of the LR between sides (199 relabellings; exact for exchangeable sides): power 9.0%, 21.0%, 39.4% at 4 a side and 20.4%, 46.5%, 77.3% at 6 a side (theta 0.5 ratio 4; theta 3 ratio 2.5; Poisson ratio 2; 3,000 data sets), against 11.7%, 20.7%, 40.0% and 23.2%, 43.0%, 72.7% for the scaled F on n - p. Not chosen: no P under 0.1 at 3 a side, a seeded Monte Carlo above about 10 a side, no interval, not exact with covariates or when exposure differs by side, and no power gain at 4 a side.
- Parametric bootstrap LR: not simulated; on the limit path the fitted null is Poisson, so it cannot repair the path where the excess is, at 200 or more refits a result.

**Choice (tier 3, data quality): two independent subagents, one round.** Route: one chose the scaled F on n - p on condition of a 40,000-set rerun of the covariate cells, the other the reference-df rule above (a covariate costs about 0.5 points on n - p; a second covariate or a smaller theta could cross 5.5%); the first named the same rule as its fallback, so the safer one is taken. Limit path: both chose to give the P and interval there with a stated caution (the requirement is on all data sets; the path is not ancillary; withholding would drop 63% to 85% of truly Poisson results). Their conditions, run below (two of them found limits, stated after the tables): 14 and 30 a side, theta 0.2, two covariates, theta differing by side with unequal sides, interval coverage at a rate ratio other than 1.

**Final simulation through `nbreg` itself** (`test/nbreg-size-sim.mjs`, seed 5151, 4,000 data sets a cell, results in `test/nbreg-size-sim.json`; Monte Carlo SE about 0.35 points at 5%). Null rejection at nominal 5%, before (LR on chi-squared) to after:

| Per side | theta 0.2 | theta 0.5 | theta 3 | theta 20 | Poisson |
|---|---|---|---|---|---|
| 3, 3 | 7.5% to 0.3% | 11.7% to 0.9% | 10.9% to 0.9% | 5.9% to 0.4% | 4.2% to 0.3% |
| 4, 4 | 7.9% to 0.8% | 11.2% to 1.8% | 9.4% to 2.1% | 5.7% to 1.5% | 4.2% to 0.9% |
| 6, 6 | 8.6% to 3.3% | 8.3% to 3.3% | 7.9% to 2.1% | 5.8% to 2.5% | 4.4% to 2.0% |
| 10, 10 | 7.6% to 5.2% | 6.2% to 4.0% | 7.2% to 3.8% | 6.1% to 3.5% | 3.7% to 2.0% |
| 14, 14 | 7.7% to 6.2% | 6.6% to 4.7% | 6.2% to 4.0% | 5.6% to 3.8% | 4.5% to 3.0% |
| 20, 20 | 7.1% to 5.7% | 7.0% to 5.4% | 5.9% to 4.3% | 5.6% to 4.2% | 4.7% to 3.5% |
| 30, 30 | 5.5% to 4.6% | 6.0% to 4.8% | 5.4% to 4.3% | 5.3% to 4.3% | 3.9% to 3.5% |
| 3, 6 | 5.7% to 1.1% | 8.9% to 1.2% | 9.7% to 2.4% | 5.6% to 1.6% | 4.0% to 1.2% |
| 4, 10 | 6.6% to 2.8% | 6.9% to 3.0% | 7.0% to 2.5% | 5.8% to 2.6% | 4.2% to 2.1% |
| 6, 20 | 6.7% to 4.3% | 6.4% to 4.5% | 6.5% to 4.4% | 6.4% to 4.1% | 3.8% to 2.6% |
| 10, 20 | 7.1% to 5.3% | 6.1% to 4.2% | 6.0% to 4.2% | 5.7% to 3.8% | 4.2% to 3.2% |

Other settings (same columns: before to after):

| Setting | Sides | theta | Before | After |
|---|---|---|---|---|
| one covariate | 4, 4 | 0.2 | 12.6% | 1.9% |
| one covariate | 4, 4 | 0.5 | 14.6% | 2.2% |
| one covariate | 4, 4 | 3 | 12.3% | 2.2% |
| one covariate | 4, 4 | 20 | 6.9% | 0.9% |
| one covariate | 6, 6 | 0.2 | 10.8% | 4.3% |
| one covariate | 6, 6 | 0.5 | 10.2% | 3.7% |
| one covariate | 6, 6 | 3 | 10.0% | 3.0% |
| one covariate | 6, 6 | 20 | 7.1% | 2.9% |
| one covariate | 10, 10 | 0.2 | 8.4% | 5.8% |
| one covariate | 10, 10 | 0.5 | 7.7% | 4.1% |
| one covariate | 10, 10 | 3 | 8.1% | 3.6% |
| one covariate | 10, 10 | 20 | 6.3% | 3.5% |
| one covariate | 20, 20 | 0.2 | 7.0% | 5.8% |
| one covariate | 20, 20 | 0.5 | 6.4% | 4.7% |
| one covariate | 20, 20 | 3 | 5.7% | 3.6% |
| one covariate | 20, 20 | 20 | 6.2% | 4.7% |
| one covariate | 6, 20 | 0.2 | 7.5% | 5.3% |
| one covariate | 6, 20 | 0.5 | 6.6% | 4.5% |
| one covariate | 6, 20 | 3 | 6.9% | 4.0% |
| one covariate | 6, 20 | 20 | 6.3% | 3.8% |
| two covariates | 6, 6 | 0.2 | 12.4% | 5.0% |
| two covariates | 6, 6 | 0.5 | 12.9% | 3.3% |
| two covariates | 6, 6 | 3 | 12.6% | 3.1% |
| two covariates | 10, 10 | 0.2 | 10.0% | 6.7% |
| two covariates | 10, 10 | 0.5 | 9.2% | 5.1% |
| two covariates | 10, 10 | 3 | 8.7% | 3.4% |
| two covariates | 20, 20 | 0.2 | 6.8% | 5.4% |
| two covariates | 20, 20 | 0.5 | 6.6% | 4.8% |
| two covariates | 20, 20 | 3 | 6.8% | 4.8% |
| two covariates | 6, 20 | 0.2 | 8.3% | 5.8% |
| two covariates | 6, 20 | 0.5 | 7.6% | 5.2% |
| two covariates | 6, 20 | 3 | 7.8% | 4.1% |
| theta differs by side | 4, 10 | 0.5 and 3 | 22.5% | 12.5% |
| theta differs by side | 4, 10 | 3 and 0.5 | 4.8% | 1.9% |
| theta differs by side | 10, 4 | 0.5 and 3 | 4.2% | 1.6% |
| theta differs by side | 10, 4 | 3 and 0.5 | 20.6% | 11.6% |
| theta differs by side | 6, 20 | 0.5 and 3 | 23.1% | 17.9% |
| theta differs by side | 6, 20 | 3 and 0.5 | 1.7% | 0.9% |
| theta differs by side | 20, 6 | 0.5 and 3 | 2.1% | 1.3% |
| theta differs by side | 20, 6 | 3 and 0.5 | 22.9% | 17.3% |
| theta differs by side | 10, 10 | 0.5 and 3 | 9.6% | 5.5% |
| theta differs by side | 10, 10 | 3 and 0.5 | 10.1% | 6.0% |
| three sides | 3, 3, 3 | 0.5 | 11.4% | 0.7% |
| three sides | 3, 3, 3 | 3 | 13.1% | 1.3% |
| three sides | 3, 3, 3 | Poisson | 3.5% | 0.2% |
| three sides | 6, 6, 6 | 0.5 | 9.6% | 4.0% |
| three sides | 6, 6, 6 | 3 | 9.3% | 3.1% |
| three sides | 6, 6, 6 | Poisson | 3.5% | 1.4% |
| three sides | 3, 6, 10 | 0.5 | 8.1% | 2.7% |
| three sides | 3, 6, 10 | 3 | 8.7% | 2.6% |
| three sides | 3, 6, 10 | Poisson | 4.2% | 2.0% |
| three sides | 10, 10, 10 | 0.5 | 7.7% | 5.1% |
| three sides | 10, 10, 10 | 3 | 6.6% | 3.2% |
| three sides | 10, 10, 10 | Poisson | 4.5% | 2.5% |

Power and coverage (a true rate ratio; "misses" = the 95% interval does not hold it):

| Sides | theta | Rate ratio | Power before (not size-controlled) | Power after | Interval misses |
|---|---|---|---|---|---|
| 4, 4 | 0.5 | 4 | 28.5% | 6.3% | 1.7% |
| 4, 4 | 3 | 2.5 | 49.3% | 13.1% | 1.6% |
| 4, 4 | Poisson | 2 | 68.6% | 37.9% | 0.7% |
| 6, 6 | 0.5 | 4 | 35.4% | 19.6% | 4.0% |
| 6, 6 | 3 | 2.5 | 64.6% | 39.1% | 2.9% |
| 6, 6 | Poisson | 2 | 85.9% | 71.5% | 1.5% |
| 10, 10 | 0.5 | 4 | 53.9% | 43.4% | 4.7% |
| 10, 10 | 3 | 2.5 | 83.0% | 74.0% | 3.4% |
| 10, 10 | Poisson | 2 | 98.0% | 95.8% | 2.5% |
| 20, 20 | 0.5 | 4 | 83.3% | 78.8% | 4.8% |
| 20, 20 | 3 | 2.5 | 98.7% | 97.9% | 4.7% |
| 20, 20 | Poisson | 2 | 100.0% | 100.0% | 3.4% |
| 4, 10 | 0.5 | 4 | 31.8% | 19.0% | 2.9% |
| 4, 10 | 3 | 2.5 | 59.2% | 38.8% | 2.9% |
| 4, 10 | Poisson | 2 | 83.8% | 71.8% | 2.2% |

Summary, theta 0.5 to Poisson with one theta for all sides: 79 null cells; largest rejection after 5.4% (20,20, theta 0.5); cells above 5.5% after: none. P and interval disagreed in 0 data sets. Among data sets on the Poisson-limit path (cells with 200 or more such sets): 0.2% to 17.1% (largest: 6,6,6, theta 3). Refused: {"estimate-at-boundary":5748,"profile_failed":943,"not-converged":25,"fit_failed":1,"sides_not_separable_from_covariates":5} of 496000.

**Two limits found by the settings the checks asked for.**
1. Theta 0.2 (variance mu + 5 mu^2; outside the manager's grid): 4.6% to 6.7% (14, 14: 6.2%; 10, 10 with two covariates: 6.7%; a direct-fit rerun at 10,000 data sets: 4.9% to 5.6%, with two covariates 5.8% and 6.2%). Rule added, as the manager's step 1 rule asks: with a fitted theta under 0.3 (`NB_THETA_MIN`) `nbreg` gives no P and no interval (`test: null`, `testReason: 'overdispersion_extreme'`, caution, `resultClass: 'C7'`, ratios with `ci`, `waldCi`, `value`, `p` null and `reason`; estimates kept; `lr` holds the statistic without a P). Through `nbreg` with the rule (seed 7171, 4,000 a cell; a withheld result counted as not rejected): theta 0.2 at 6, 10, 14, 20, 30 a side and 10 with 20: 3.1%, 3.6%, 2.4%, 1.4%, 0.8%, 2.5% (withheld in 53% to 93%); with two covariates 4.8% and 2.2%; theta 0.5 at 10 and 20 a side 4.3% and 4.4% (withheld in 5% and 2%); nothing is withheld at theta 3. The threshold was chosen from 0.25, 0.3, 0.35, 0.4, 0.5 on 10,000 direct fits a cell as the smallest loss at theta 0.5 that brings every theta 0.2 cell under 5%. **Replaced on 20 November 2026 (step 3, below): the rule failed among the released results.**
2. Theta differing by side with unequal sides: when the smaller side is the more dispersed one (theta 0.5 against 3) the route rejects a true null in 11.6% to 17.9% (the chi-squared LR in 20.6% to 23.1%); the other way round it is 0.9% to 1.9%; equal sides 5.5% and 6.0%. This is the model's own assumption (one theta for all sides) failing, as a pooled-variance t test fails with unequal variances; no reference distribution for a common-theta statistic repairs it, and a permutation test is not valid either. NOT FIXED here: it needs a check of dispersion by side, or a model with a theta per side. Reported to the statistics manager.

The route is conservative at 3 to 6 a side (rejection 0% to 3%) and has little power there; that is the price of holding size, and the exact permutation test does no better at 4 a side. Among data sets that land on the Poisson limit the rejection is above 5% when the counts are in truth overdispersed (a selection on the data, not an error rate of the procedure); the result therefore carries `cautions: [{ id: 'overdispersion_not_estimable', on: 'test' }]` on that path, beside the check `alpha_at_zero`: the sample showed no overdispersion, which is not evidence that there is none.

**R reference.** `test/make_refs_nbreg_size.R` (R 4.3.3, MASS 7.3-60.0.1), the route written out from its definition (theta by direct maximisation for each model, Pearson chi-squared, uniroot for the limits), 11 cases (the five limit cases, nb2 and nb3 with a covariate, a case where the bounded theta search runs, 3 a side, three unequal sides, a scale of 1.9): F, P, scale, each side's F and P, profile and Wald limits agree to 1e-6 (`refs-nbreg-size.json`, `test/groups.test.mjs`). The older references still check the estimates, theta, the standard errors and the LR itself (`test.lr`).

**Diff review** (one independent subagent, one round): PASS, no wrong number, no leaked P, no crash; it re-ran two R cases digit for digit and about 400 random small samples. Applied: with 1 or 2 reference df (2 a side) a profile limit can be out of reach; that was a refusal (`profile_failed`, 14 of 134 random samples at 2 a side) and is now a ratio with its estimate and P and `ci: null`, `ciReason: 'interval_not_computed'`, `resultClass: 'not_computable'`; the three-way low-power caution is kept in the withheld `nbthreeway` headline; `glm.profile` refuses `reference` on a Firth fit. Left open, stated: the tests' `near` is absolute below 1 (about 3e-4 relative on the smallest limit); no R case has a Poisson-limit fit with scale above 1 or a covariate spanning a side (both were checked by the reviewer by formula); in the wrappers the extra run for the simple effects can refuse on a profile it does not use (0 in 274 random samples); the withheld wrapper headline keeps `interaction.value` and each `se`, from which a P could be worked out.

Not covered: more than three sides, more than two covariates, theta below 0.2, rates under 0.5, exposure spread wider than 6 to 1.

## nbreg: small theta, step 3: test at the lower limit of theta (20 November 2026, `claude/tally-engine-nbreg-fix`)

**Replaces** the rule of step 2, limit 1 (no P when the fitted theta is under 0.3). That rule held the rejection rate over all data sets, but not among the results that were released: a data set is released exactly when its theta was fitted too high, and those are the sets whose P is too small. In exploratory runs at true theta 0.2 to 0.5 the released results rejected a true null in 11% to 27%. Any rule that withholds on the fitted theta, or on a lower bound of it, selects the same way; a floor on theta of 0.1 did too (6.6% to 8.8% among released at true theta 0.1).

**Rule.** When the fitted theta is finite and under 1 (`NB_THETA_LOW`), the full model, the smaller model and every profile point are refitted with theta HELD at `thetaLow` = theta x exp(-se(theta) / theta), one standard error down on the log scale. The LR, the Pearson scale, F, P, the profile limits and the Wald limits all come from those fits; the reference df is unchanged; the rate ratios shown stay the maximum-likelihood estimates. Nothing is selected, so there is no released subset to go wrong. No floor on theta. Output: `test.thetaBasis: 'lower_limit'` (else `'estimate'`), `test.thetaUsed`, `test.smallerTheta`, `dispersion.thetaLower`, `dispersion.seLogTheta`, each ratio's `seUsed`. Withheld (`testReason: 'overdispersion_extreme'`, `test: null`, every P, Holm P, statistic, df and interval null with `reason`, `sensitivity.result: null` with the same reason) only when se(theta) is not positive or a fit at `thetaLow` fails. A NaN profile P on a withheld result no longer turns it into a refusal. The idea is that of Berger and Boos (1994, P over a confidence set of the nuisance parameter), but with one fixed point and no added penalty: it is calibrated by the simulation below, not exact.

**Simulation through `nbreg`** (`node test/nbreg-size-sim.mjs`, the 125 cells of `--low-grid`, 4,000 data sets a cell, seeds 8181 and 9292 separately, results in `test/nbreg-low-sim.json`; Monte Carlo SE 0.3 points at 5%). Cells: true theta 0.2, 0.3, 0.35, 0.4, 0.5 at 3, 6, 10, 20, 30 a side, unequal sides (6+14, 10+30), three sides of 10, 0, 1 and 2 covariates, one cell at rate 50; theta 0.05, 0.1, 0.7, 1, 3 as checks outside the range; three cells with a true effect. Null rejection at nominal 5%, largest cell of either seed:

| true theta | cell runs | largest, among released | largest, all fitted | most withheld in a cell |
|---|---|---|---|---|
| 0.05 | 4 | 4.4% | 4.4% | 1.2% |
| 0.1 | 4 | 4.2% | 4.2% | 0.0% |
| 0.2 | 46 | 4.6% | 4.6% | 0.1% |
| 0.3 | 44 | 4.3% | 4.3% | 0.0% |
| 0.35 | 42 | 5.2% | 5.2% | 0.0% |
| 0.4 | 42 | 4.8% | 4.8% | 0.0% |
| 0.5 | 46 | 4.4% | 4.4% | 0.0% |
| 0.7 | 8 | 4.2% | 4.2% | 0.0% |
| 1 | 4 | 4.3% | 4.3% | 0.0% |
| 3 | 4 | 4.8% | 4.8% | 0.0% |

No cell of either seed is above 5.5%; the largest is 5.2% (theta 0.35, 6+14, two covariates, seed 9292, 3,986 released; 4.6% on seed 8181). Withheld: 76 of 966,671 fitted data sets (under 0.01%), so the rate among released and the rate over all agree to the digit shown. Refused: 33,329 of 1,000,000, nearly all `estimate-at-boundary` at 3 a side. On the lower-limit route alone (the runs that counted it): 2.9% rejected, so the route is conservative on average.

**Cost.** Power with a true effect (seeds 8181, 9292): theta 0.5, 20+20, ratio 2.5: 37.4%, 39.1% (about 44% before the rule, exploratory); theta 1, 10+10, ratio 2.5: 34.7%, 33.9% (about 37%); theta 3, 20+20, ratio 1.8: 70.4%, 69.2% (unchanged, about 70%).

**Limits, stated.** (1) Calibrated on this grid only: one theta for all sides, 3 to 30 a side, up to three sides and two covariates, rate 3 (one cell at 50). Theta differing by side is still not handled (step 2, limit 2). (2) The interval is built at `thetaLow` while the estimate is at the fitted theta, so the interval is not centred as a plain profile interval would be; in 16 of 966,671 sets the estimate lay outside its interval and in 46 a P under 0.05 came without an interval (limit not found), all at 3 a side with covariates (1 or 2 reference df). (3) There is a step at a fitted theta of 1: just under it the test is at the lower limit, just over it at the estimate. (4) The simulation was run on the rule as of commit de273e2c; later commits do not change the P (reference tests unchanged).

**Reference.** `test/make_refs_nbreg_low.py` (statsmodels 0.15.0, SciPy 1.18.1; R was not available): four cases (two sides, three sides, a covariate, a rejection at P 0.0049) with theta, se, `thetaLow`, LR, scale, F, P, each side's F and P, profile and Wald limits and Holm P to 1e-6 (`refs-nbreg-low.json`, `test/groups.test.mjs`).

**Checks.** Rule choice: one independent subagent, PASS (it asked for the theta 0.7 cells, a large-mean cell and the count of estimates outside their interval; all in the table above). Diff review: one independent subagent, one round, PASS, no must-fix. Deliberate errors: four planted faults each failed the tests.

## nbtwoway and nbthreeway: size at small samples: P and intervals withheld at every size (19 November 2026, `claude/tally-engine-nbreg-size`)

Seeded null simulation (`test/nbwrappers-size-sim.mjs`, results `test/nbwrappers-size-sim.json`; 2 levels a factor, rate 3, exposure uniform 0.5 to 3; 4,000 data sets a cell, three-way at 4 or more a cell 1,000; rates are among fits that returned a result: at 3 a cell and theta 0.5 a cell of zeros refuses 12% to 23%).

| Wrapper | Per cell | Interaction LR, chi-squared (theta 0.5, 3, 20, Poisson) | Scaled F as nbreg | Any contrast, Holm under 0.05 |
|---|---|---|---|---|
| nbtwoway | 3 | 11.2%, 11.8%, 7.1%, 5.0% | 3.2%, 4.2%, 3.1%, 1.7% | 16.2%, 17.4%, 10.0%, 6.8% |
| nbtwoway | 4 | 11.2%, 9.9%, 6.3%, 5.4% | 6.5%, 4.6%, 3.2%, 2.6% | 14.8%, 14.7%, 9.3%, 6.6% |
| nbtwoway | 6 | 9.6%, 8.5%, 6.7%, 5.1% | 6.9%, 4.7%, 4.0%, 3.2% | 13.2%, 12.1%, 9.1%, 6.7% |
| nbtwoway | 10 | 7.8%, 6.8%, 5.9%, 5.0% | 6.6%, 4.7%, 4.6%, 3.7% | 10.5%, 9.6%, 8.3%, 6.2% |
| nbtwoway | 20 | 6.0%, 6.0%, 5.6%, 4.4% | 5.2%, 5.2%, 4.9%, 3.8% | 7.3%, 8.6%, 7.9%, 6.2% |
| nbtwoway | 30 | 6.2%, 5.8% (theta 0.5, 3) | 5.3%, 5.0% | 8.6%, 8.0% |
| nbtwoway | 50 | 5.7%, 5.3% (theta 0.5, 3) | 5.1%, 4.8% | 7.7%, 7.8% |
| nbthreeway | 3 | 12.7%, 13.0% (theta 0.5, 3) | 8.7%, 5.5% | 24.3%, 27.1% |
| nbthreeway | 4 | 11.8%, 10.6% | 8.4%, 5.5% | 24.2%, 20.3% |
| nbthreeway | 6 | 11.0%, 9.1% | 9.1%, 6.3% | 18.6%, 18.1% |
| nbthreeway | 10 | 6.7%, 7.7% | 6.0%, 5.3% | 13.9%, 14.0% |

No candidate holds 5.5%: the interaction LR is above it to 30 a cell at least, the scaled F fails at theta 0.5 at 4 to 10 a cell and in the three-way, the quasi-Poisson interaction F is 5.0% to 8.8%, and the family of contrasts is 6% to 27% on every reference, still 7.7% at 50 a cell. Part of the contrast figure is the rule itself (simple effects when the interaction test rejects, the averaged effect otherwise: under a global null the two are not independent), which the Gaussian `twoway` shares; that is outside this task and is reported to the statistics manager.

**Rule (manager's step 1 rule; both independent checks agreed, and asked that no size be released on this evidence).** `nbtwoway` and `nbthreeway` give no P, no interval and no interaction verdict at any size (`LR_MIN_CELL`, `NB_LR_MIN_CELL` = Infinity, the one place to change when a route is shown to hold). The result is `ok: true` with `test: null`, `testReason: 'lr_liberal_small_samples'`, `interaction: { term, statistic, value, df, p: null, shown: null, present: null, reason }` (three-way also `twoWay: null`, no `thetaHeld`), `effect.report: 'simple_effects'` at every level of `by` (every combination in the three-way; `effect.reason: 'interaction_test_withheld'` or `'asked_each_level'`), each contrast with `estimate`, `logEstimate`, `se` and `ci`, `ciOpen`, `waldCi`, `interval`, `p`, `shown`, `pHolm`, `pHolmShown` null, `reason`, `resultClass: 'C7'`; `cautions` on `interaction_test` and `effect`; `sensitivity.result: null` (and `sensitivityFamily.result: null`) with `reason`. What the chi-squared route gives is kept whole under `unadjusted` (`basis: 'information'`, `reference: 'chi_squared'`, `anticonservative: true`), where the R references still check it; a screen must not show it as the result. `model.pearsonRatio` is new (the Pearson ratio of the full fit).

## nbreg: theta by side, step 4: the larger P of the common-theta test and a test with theta per side (20 November 2026, `claude/tally-engine-nbreg-sides`)

**Problem.** `nbreg` fits one theta for all sides. When the side with the smaller theta (more overdispersion) has fewer units, that theta understates its variance and the side test is liberal. Re-measured on the code after step 3 (`test/nbreg-sides-sim.json`, 23 cells, 4,000 data sets a cell, seeds 5151 and 6262): 6+20 with theta 0.5 on the 6 and 3 on the 20: 17.5% and 17.0%; 20+6 mirrored 18.2%; 10+30: 16%; 3+10: 13%; 6+20+20: 17.7%; 10+10: 5.7%; 20+20: 6.5%; 30+30 with 0.2 vs 3: 7.7%. It is misspecification, not a small-sample effect: it does not shrink with size, and step 3 does not touch it. The opposite arrangement is conservative (about 1%).

**Rule.** A second test fits a theta per side. Each side's theta is held at its one-sided profile-likelihood lower limit, the theta under the maximum where 2 x (l(max) - l(theta)) = 1, with the means fixed at those of the fit the common-theta test uses. The limit is finite even when a side's maximum-likelihood theta is infinite. The model with a theta per observation is fitted by Fisher scoring (`nbFitObs`). Its LR / max(1, X2 / (n - p - K)) is referred to F(df, n - p - K), where df is the same rank difference as the common-theta test, and 1 per side. Its profile limits use the cutoff t(0.975, n - p - K)^2 with theta and scale held. Every P given (`test.p`, each ratio's `p`, Holm) is the larger of the two P values. Each interval is the union of the two profile intervals, so an interval excludes 1 exactly when its P is under 0.05. When the two do not touch: `ci: null`, `ciReason: 'interval_not_connected'`. Both parts are kept: `test.pParts`, `test.thetaBySide`, `ratio.pParts`, `ratio.ciParts`, `ratio.thetaBySideEstimate`, `dispersion.thetaBySide`. `value`, `lr`, `scale` and `waldCi` stay those of the common-theta test. Withheld (`testReason: 'theta_by_side_not_fitted'`, as `overdispersion_extreme` in step 3) when the per-side model cannot be fitted or has no residual df (two units a side). The aliased columns of the glm fits are left out.

**Choice (tier 3, data quality): two independent subagents, two rounds** (`pipeline/tally-v1/QUESTIONS.md`, 20 November). Prototype: `test/nbreg-sides-proto.mjs` with `test/nbreg-sides-nbk.mjs`; data in `test/nbreg-sides-proto*.json` and `test/nbreg-sides-round2.json`.
- Round 1: both chose the larger P of three: the common-theta test, an HC3 sandwich Wald (Satterthwaite df), and theta per side 2 se down. A cell they required failed it: 6+20 with 0.2 vs 3, 7.5%.
- Round 2: one chose the per-side test alone, the other the larger P of the common-theta and per-side tests. They split, so the safer was taken.
- Rejected, by evidence:
  - The sandwich, alone or with the common-theta test: 6% to 10.6% in unequal-theta cells, and 7.7% at equal theta 0.5 at 6+20.
  - A Pearson scale per side (Rao-Scott): about 7%.
  - A robust score test: 11%.
  - A Satterthwaite df with fourth cumulants: valid, but power 2%.
  - Theta per side 2 se down: 8.5% to 12%.
  - A caution only.
  - A switch on side sizes alone: the common-theta test is liberal at balanced sizes too.

**Final simulation through `nbreg`** (`node test/nbreg-size-sim.mjs`, the 85 cells of `--sides-grid`, 4,000 data sets a cell, fresh seeds 1357 and 2468, results in `test/nbreg-sides-final.json`; Monte Carlo SE 0.35 points at 5%). Cells: the 23 cells above; stress cells; the 30 small-theta grid cells of step 3 with unequal sides; 7 power cells. The stress cells were theta 0.1 and 0.2 vs 3, and 0.2 vs Poisson; 0.8 and 1.3 vs 3; sizes 6+60, 50+50, 20+30, 30+30 and 10+10; rate 0.5; exposure U(0.1, 5); a covariate tied to side; and K = 3 and 4 with one or two small overdispersed sides. Equal-theta checks were 0.2, 0.5, 3 and 10. Null rejection at nominal 5% among released results (overall P; any side's Holm P is no higher):

| cells | runs | largest, seed 1357 / 2468 | smallest |
|---|---|---|---|
| theta by side, cells of step 2 and S2 | 23 | 4.4% / 3.9% (20+6, 3 and 0.5) | 0.5% |
| stress and equal-theta checks | 24 | 5.6% / 4.9% (6+20, 0.1 and 3); 5.6% / 5.2% (6+20, 0.2 and Poisson) | 0.7% |
| small-theta grid, unequal sides | 31 | 3.0% / 2.6% | 1.0% |

Two cells were over 5.5% on one seed. Rerun at 10,000 data sets on seeds 3579 and 4680 (`test/nbreg-sides-final-check.json`), they gave 5.04% and 5.14% (0.1 vs 3) and 5.04% and 5.23% (0.2 vs Poisson). Pooled over all four seeds (rule fixed by the manager before the rerun: accept at 5.5% or under, else tighten the limit to 1.5): 1,298 of 25,241 released, 5.14% (MC SE 0.14), and 1,425 of 27,382, 5.20% (MC SE 0.13). Both accepted. Every other cell was at most 5.4% on each seed. The interval and the P disagreed in no ratio of any data set. Withheld: 462 of 674,925 fitted data sets (0.07%, all `theta_by_side_not_fitted`). Refused: 5,075, mostly at 3 a side.

**Cost.** Power (both seeds; the common-theta test before this step in brackets, from `test/nbreg-sides-round2.json`):
- 6+20, theta 0.5, ratio 3: 9.5% and 10.8% (about 20%).
- 10+10, theta 3, ratio 2: 36.2% and 34.9% (47%).
- 20+20, theta 0.5, ratio 2.5: 31.8% and 31.7% (38.5%).
- 6+20, theta 3, ratio 2.5: 49.9% and 49.7% (70%).
- 30+30, theta 1, ratio 1.8: 42.9% and 41.4% (47%).
- 10+10+10, theta 1, ratio 2.5: 27%.

At equal theta the null rejection is now 1.4% to 3%. The test is deliberately conservative when sides are small: a theta from 6 units cannot be known well, and a valid test has to allow for that.

**Reference.** `test/make_refs_nbreg_sides.py` (SciPy 1.14.1, statsmodels 0.15.0) writes the per-side test from its definition without Tally code: the common fit by statsmodels' NegativeBinomial, the per-side lower limits by Brent's method on `scipy.stats.nbinom.logpmf`, the per-observation-theta model by BFGS with a Newton polish, and the limits by Brent's method. Three cases (two sides, three sides, a covariate) agree to 1e-6 (`test/groups.test.mjs`).

**Open.** A parametric bootstrap with per-side theta (both reviewers' suggestion) might recover power. It is not built: a Monte Carlo P, and costly limits. Cells with true theta under 0.1 on a small side were not simulated.

## engine-fix-2 (29 Nov 2026), tests in `test/engine-fix-2.test.mjs`
- `roc` rank test: with no ties and both classes under 50 the P is the exact Mann-Whitney one (R `wilcox.test`), method `mann_whitney_exact`; the normal z stays `value` and its P is kept as `pNormal`. With ties the tie-corrected normal P stays.
- `threeWay` type 2 sensitivity: `sameClass` is true only when A:B:C and the two two-way terms holding the factor all agree with type 3 (`differs` lists those that do not).
- `kaplanmeier` with a cluster column: curve and median limits from the cluster-robust variance (`curveVariance: 'cluster_robust'`). The RMST sensitivity still assumes independent rows (`assumesIndependence`).
- RMST horizon as `survRM2::rmst2`: a curve whose last observation is a death sets no limit; the default is the largest horizon allowed (`horizonFrom: 'largest_horizon_allowed_survrm2'` when that is past the smallest last follow-up).
- Weighted kappa keeps its weights on the whole scale (Cohen 1968: the categories of the scale, used or not); `effect.scores` says which (`whole_integer_scale`, `levels_given`, `distinct_scores`). R `irr::kappa2` weights by the rank of the categories that occur and differs when a category in between is unused.

## Walk references at power 0.90 (10 Dec 2026, plan-novice L3c)
`test/walk-refs.py` (SciPy) now computes every novice-walk reference at power 0.90, the Plan's default; `walk-refs.json` and `walk-refs.txt` are regenerated (Spearman simulation range 104 to 123, seed 20261210, power 0.9 first reached at 114). `survival_nph` (260 total) and `kappa` (165) are fixed values at power 0.80 from QUESTIONS.md (10 Dec 2026, "Not sure" values; simulation power 0.8015; Donner-Eliasziw 164.83), marked `power: 0.80` in the json. The engine at 0.90 for the same planning values gives 348 and 221 (no independent reference yet).

### 2026-12-10 (L3d): survival_nph and kappa references recomputed at power 0.90
Closed the open line above. `test/walk-refs.py` computes both: kappa 221 (Donner-Eliasziw 1992 closed form, 220.66, kappa 0.4 to 0.6, prevalence 0.5, tol 0) and survival_nph 348 total (log-rank simulation, seed 20261210, 20000 reps, N 340/348/356 power 0.8932/0.8979/0.9072, nearest 0.90, tol 8). Both agree with the engine. The `power: 0.80` entries are gone. Not checked: max-combo / nph6 (216) has no entry in walk-refs.py and no independent 0.90 reference yet. The Plan page's own "Not sure" values do not reproduce these two numbers (QUESTIONS.md, L3d).

## Survival defaults, staggered entry and the loss rule (10 Dec 2026, plan-novice l3h)
Decided by two independent reviewers (QUESTIONS.md, 2026-12-10 "survival defaults"); `test/walk-refs.py` changed to match the decision, each number from the published formula, not from Tally.
- `survival` (two groups): "event share 0.5" is the comparison group's share; the treated share is 1 - 0.5^HR = 0.2929 (proportional hazards); N = Schoenfeld events (87.48) / mean share (0.3964): 111 per group, 124 with 10% losses (was 88 with an overall share of 0.5). Sources: Schoenfeld 1983; Freedman 1982; Collett, ch. 10.
- `survival_k` (HR 1, 0.5, 0.5): the same rule, mean share 0.3619, 119 events: 110 per group (tol 3). The engine's "Not sure" now sends the control share 0.5 (`controlDead`); a plan's own `eventShare` keeps its meaning, the overall share.
- `survival_accrual`: replaced the Schoenfeld-events reference (85 per group, which met the page's 95 only through n / (1 - loss)) by Lachin and Foulkes 1986 as published (hazard-difference test, phi(l) = l^2 / P(event), H0 at the mean hazard), with P(event) integrated numerically over entry and event time (`scipy.integrate.dblquad`), not the paper's closed form. Uniform entry 12, end 24, control median 12, HR 0.5, dropout hazard -ln(0.9) / 12: N 191.88, 96 per group (tol 1); without dropout N 179.22, 90 per group (`survival_accrual_nodrop`). The dropout is modelled, so `perGroupFinal` = `perGroup`. On the log hazard ratio scale (the engine default since 2026-11-19, gsDesign) the same plan gives 91 and 85: the Plan's route sends `scale: 'difference'` to meet the decided reference; flagged for the manager.
- The loss rule (engine `samplesize-other.mjs`, survival_accrual and survival_nph): a loss share is reached by the shortest follow-up, duration - accrual (the whole duration when all start together): 10%, accrual 12, end 24 gives -ln(0.9) / 12, as decided. `survival_nph`'s simulation reference re-run with that rule (dropout 10% by t 1 of 2): N 360 / 368 / 376 power 0.8982 / 0.9024 / 0.9072, nearest 0.90 is 360, 180 per group, tol 8; the engine gives 184 (367 in all). No n / (1 - loss) after a modelled dropout (`perGroupFinal` = `perGroup`; the earlier 194 counted the losses twice).
- `cluster_prop`, `cluster_counts`, `nested`: references unchanged (22, 7, 35); the Plan now routes to them (QUESTIONS.md, l3h). `cluster_counts`: the reference rounds the individual n up before the design effect (22 x 2.8 / 10 = 6.2, 7), the engine does not (21.3 x 2.8 / 10 = 5.96, 6); both inside tol 1.
- Round 2 (two science reviewers, 10 Dec 2026): staggered entry uses the log hazard ratio scale, the engine default. `walk-refs.py` now gives Lachin-Foulkes from the paper with Var(log l-hat) = 1 / (n P(event)) and lbar under H0: N 180.65, 91 per group with dropout; N 168.58, 85 without. The hazard-difference form is kept as `survival_accrual_difference` (96). Sibling check in `samplesize-other.test.mjs`: accrual 0, control share 0.5 by the end, HR 0.5 gives 112 against the two-group Schoenfeld 111 (tol 1; Lachin-Foulkes N 223.98 against 220.66).
- Round 2: cluster_prop and cluster_counts use a t test on holder-level values (df 2c - 2, exact noncentral t), the rule of holders and nested. Holder-level variance: p (1 - p) DE / m or rate DE / m, the mean of the arms. Classroom (p 0.5 to 0.7397, m 25, ICC 0.2): 20 classes per arm, power 0.903 (0.929 at 22). Counts (5 to 7.5, m 10, ICC 0.2): 8 per arm (0.89998 at 7, 0.84 at 6, 0.94 at 8). `samplesize-other.ref.py` rewritten the same way (SciPy nct): classroom case 16, m1 32, cluster_prop 24, cv 26, cluster_counts 16. The engine answers were committed first (93ea6c161).
- survival_nph: tol 8 is per group, which is two steps of the 8-subject grid in total (the grid is in total N).

## partial_cor walk reference: exact power (11 Dec 2026, plan-novice l3i)
`test/walk-refs.py` now sizes partial_cor (partial r 0.3, q = 1) from the exact density of r with n - q pairs (Fisher 1924), the same `r_pdf` as the plain correlation, and the t test with df N - 2 - q. Power: N 112 0.8982, 113 0.9008, 114 0.9033, so 113 (was 114, the Fisher z approximation, kept in the note). It agrees with the engine (113) and with an independent reviewer's numbers to 4 decimals. The plain correlation reference computed the same way is unchanged at 112.
