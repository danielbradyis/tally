# Staging: requirements for the built linear-model and GLM modules (proposals, 19 November 2026)

For the statistics manager to merge into `docs/projects/tally-v1/MASTER_SPEC.md` one at a time. Format as TA-E-3, TA-G1-5 and TA-G9-1: bold id, `(M|S)`, status in backticks, bold name, one paragraph, then Given/When/Then bullets with a `Check:`. Read: MASTER_SPEC TA-E-3 to TA-E-9, TA-G1-3, -5, -6, -12, TA-G7-2, TA-G9-1, -4, -7, -10, TA-G11-1; `tally/engine/lm/NOTES.md`; `tally/engine/glm/NOTES.md`; exported names and test titles of `lm/*.mjs`, `glm/glm.mjs`; QUESTIONS.md entries of 18 November (few clusters) and 19 November (separation); catalogue rows 5.3, 5.20, 8.2, 8.6, 8.7, 8.9, 8.12, 8.13, 9.8. The HC3 default is not in QUESTIONS.md: it is a code comment in `lm/robust.mjs` (Long and Ervin 2000), so it is proposed here for the first time. Tukey and Dunnett exactness: the decision is in TA-G1-3 and TA-E-7 already. Numbers in a criterion are those the tests compare; where none is stored in this file the case id is named, not its values.

## Requirements

**TA-E-3a (M) `Proposal, 19 November 2026` Linear model: marginal means and contrasts.** Extends TA-E-3 and TA-G1-5. Estimated marginal means of one or more factors from the fitted model (`emm.emmeans`): other factors averaged with equal weight (default) or in proportion to their rows; covariates held at their mean or at a stated value; each row carries estimate, SE, df, interval and an `estimable` flag. A mean that cannot be estimated (an empty cell) is shown as not estimable, never a number. Contrasts (`emm.contrast`): pairwise, against a named control, polynomial trend (orthonormal scores), or user coefficients, each optionally by another factor, with the adjustment named in the report.
- Given the unbalanced 3 x 2 designs of `lm/test/emm-refs.json` (R 4.3.3, emmeans 1.10.0), When means and contrasts are computed, Then estimates, SEs, df, intervals and P values match to 1e-9 relative, equal and proportional weighting match their own references and differ from each other when unbalanced. Check: engine tests `unbalanced 3 x 2 with a covariate against R emmeans`, `deliberate error: equal and proportional weights differ`.
- Given a design with an empty cell, When the means are computed, Then the unreachable mean is flagged not estimable, as R's NA. Check: engine test `an empty cell`.
- Given `C3.18.trend.1` and `C3.18.trend.2`, When a polynomial contrast is asked, Then coefficients, estimate, SE, t, P and sum of squares match the reference. Check: engine test `polynomial trend contrasts`. Given `G7.ancova`, Then adjusted means and SEs match. Check: engine test `adjusted means at the covariate mean`. Given `C4.3` (crossover), Then T minus R is estimable though the formulation means are not. Check: engine test `C4.3 crossover`.

**TA-G1-3a (M) `Proposal, 19 November 2026` Simultaneous adjustments in the engine (Tukey, Dunnett, Scheffe, Holm, Bonferroni).** Extends TA-G1-3, TA-E-7 and catalogue rows 5.3 and 5.20 (they stay as routes only where policy has no Welch form). `adjust` takes none, Bonferroni, Sidak, Holm, Scheffe, Tukey (differences of two means, unequal n by Tukey-Kramer; only estimable means counted) and Dunnett (two-sided or one-sided; exact quadrature when every contrast shares one control, seeded quasi-Monte Carlo with its stated error otherwise). Singular contrast sets and a Tukey request on a contrast that is not a difference of two means are refused with an error message (thrown, not a reason code).
- Given `G1.tukey.1` and `G1.dunnett.1`, When adjusted, Then P and simultaneous limits agree with TA-G1-3's figures. Check: engine tests `Tukey-Kramer, G1.tukey.1` and `Dunnett, G1.dunnett.1`.
- Given the fly example (five doses against a control, df 41), When Dunnett critical value is formed, Then it is 2.616533. Check: engine test `Dunnett, the fly example`. Given `C5.14`, Then the Scheffe critical value, limits, F and P match. Check: engine test `custom contrasts with the Scheffe adjustment`.
- Given the unbalanced design U1, Then Tukey P agrees with SciPy (using R's t and df) and Dunnett with SciPy's multivariate t, the unadjusted P unchanged. Check: engine tests `unbalanced 3 x 2 with a covariate (R emmeans design U1)`, `U1 Dunnett`.
- Given a singular Dunnett set, When asked, Then refused. Check: engine test `review fixes: singular Dunnett sets are refused`.
- Not R-checked: no R emmeans or multcomp number is stored for Tukey and Dunnett; the checks are SciPy and the stored cases. The report must not say "verified against R" for these two.

**TA-E-3b (M) `Proposal, 19 November 2026` Linear model: weights.** Extends TA-E-3 ("weights") and TA-G12-1. Case weights (analytic/precision weights) enter coefficients, SEs, t, P, sigma, R squared, df, residuals, the three sums-of-squares types, marginal means and HC0 to HC4 and CR0, CR1. A weight that is negative, missing or infinite, or all zero, is refused; a level whose rows all have weight zero is aliased and named. CR2 with weights is refused (clubSandwich assumes an identity working covariance, a difference of about 1 percent from the transformed fit).
- Given the stored cases `positive` and `zeros` of `lm/test/weights-refs.json` (R 4.3.3, sandwich 3.1.0, clubSandwich 0.5.10), When fitted, Then every listed quantity matches to the stored tolerance. Check: engine tests `weights ${key}: ...`.
- Given weights all 1, Then the fit is unchanged; a constant weight changes sigma only. Check: engine test `weights: equal weights of 1 change nothing`. Given a request of CR2 with weights, Then refused. Check: engine test `HC0 to HC4 and CR0, CR1 (CR2 refused)`.
- Whether "frequency" and "probability" weights (TA-G9-4) use this route is not settled here: only analytic weights are built.

**TA-G9-1a (M) `Proposal, 19 November 2026` Robust covariance family and the default.** Extends TA-G9-1. HC0 to HC4 and CR0, CR1, CR2 (Bell-McCaffrey adjustment with Satterthwaite df) are available; HC3 is the default heteroskedasticity-robust form (Long and Ervin 2000; TA-G9-1 names HC1 and HC3 and no default), CR1 the default cluster form, both stated in the report with the form's name. The other forms are sealed sensitivity analyses (catalogue row 8.2). Wald tests of several coefficients and of whole terms (Type II and III) use the same covariance. A row with leverage one makes HC2, HC3 and HC4 undefined and flagged, while HC0, HC1 and the cluster forms are still given. Aliased columns stay NaN.
- Given three datasets of `lm/test/robust-refs.json` (R sandwich 3.1.3, clubSandwich 0.7.0, car 3.1.2), When each form is computed, Then covariances, P and Satterthwaite df match to 1e-9 relative. Check: engine tests `R sandwich: HC0 to HC4 covariance and p on three datasets`, `CR0, CR1, CR2 with unequal clusters`, `Wald tests of several coefficients`.
- Given `G9.ols.HC1`, `G9.ols.HC3`, `G9.ols.CR1`, `G9.fixedEffects.1` (classical part), `C9.3` did and event study, Then TA-G9-1 and TA-G9-2 values. Check: engine test `stored reference cases`.
- Given deliberate errors (HC2 without leverage, CR1 without (N - 1)/(N - K), CR2 as CR0), Then the references fail. Check: engine test `deliberate errors are caught`.
- Given a row with leverage one, Then HC2 to HC4 undefined with the row named. Check: engine test `a leverage-one row`.

**TA-G9-7a (M) `Proposal, 19 November 2026` Few clusters in the linear-model engine.** Extends TA-G9-7 and TA-G9-10 (decision 18 November, QUESTIONS.md, "Curve-fit covariance and few-cluster intervals"). With fewer than 5 clusters the cluster-robust SEs are returned but no P and no interval, with a reason code (the words are TA-G9-10's); a joint test of more than G - 1 coefficients is refused (rank at most G - 1). With fewer than 50 clusters the result carries the hook for the wild cluster bootstrap (TA-G9-10, threshold `BOOTSTRAP_BELOW = 50`); the hook reports `due` and `built: false` (asserted in `robust.test.mjs`): no bootstrap is connected.
- Given 4 clusters, When a coefficient is tested, Then SEs are given, P is not, and the reason code is returned. Check: engine test `fewer than 5 clusters: SEs but no P`. Given a joint test above G - 1, Then refused. Same test.
- The bootstrap itself, two-way clustering (`G9.cr2way.1`) and the TA-G9-2 CR1 convention are not built in `lm/` (see below).

**TA-E-3c (M) `Proposal, 19 November 2026` Designed-experiment analyses in the linear model.** Extends TA-G1-8, TA-G1-12 and TA-G1-7. Two-level factorial effects with SE, t, P on the residual df, half-normal scores and Lenth's s0, PSE, ME, SME (reason code zero-median); lack-of-fit reason codes no-replicates, zero-pure-error, no-lack-of-fit-df; `aliased` from the effects; curvature check; fractional factorials with resolution, alias chains with signs and the alias matrix; Plackett-Burman; lack of fit by pure error; second-order response surfaces (stationary point, eigenvalues, nature, inside the design region or not) and first-order steepest ascent; design criteria D, A, I, G and per-run D comparison.
- Given `C3.11` (effects and curvature), `C3.12` (fractional factorial and Plackett-Burman), `C3.13` (CCD and Box-Behnken with lack of fit), `C3.14` (mixture, no intercept), When analysed, Then values match the refs-step2 cases to 1e-8 relative. Check: engine tests `C3.11 ...`, `C3.12 ...`, `C3.13 ...`, `C3.14 ...` and `doe.test.mjs` (18 tests).
- Given a stationary point outside the region, Then the flag `insideDesign` is false (TA-G1-12's warning rests on it). Only the true case (the rotatable CCD saddle, `R: saddle-point surface from a rotatable CCD (rsm)` in `doe.test.mjs`) is tested; the false case has no test yet, so this criterion is not yet proven (see "Built but not specifiable yet").
- Lenth is checked against BsMD and unrepx (test `R: Lenth on an unreplicated 2^3`).

**TA-G1-5a (M) `Proposal, 19 November 2026` Linear-model wrappers for common designs.** Extends TA-G1-5 and TA-G1-7. One-way ANOVA from arrays of groups; factorial ANOVA Type II and III; randomised complete block with block fixed; Latin square; ANCOVA with slopes and adjusted means; TOST equivalence (Welch; margins; interval level 0.95 clinical, 0.90 bioequivalence or other); 2 x 2 crossover with subjects fixed, on the log scale. Refused with a reason: not a Latin square, an incomplete block, a bad margin, one value per group, non-positive values on the log scale; missing values are refused, never dropped.
- Given `G1.anova.1`, `G1.twoWay`, `G1.rcbd.1`, `G1.latinSquare.1`, `G7.ancova.1`, `G1.tost.1` (margins -0.5, 0.5), `G1.crossover.1`, When run, Then values match the stored references. Check: engine tests in `lm/test/wrappers.test.mjs`.
- Given a wrong margin, Type II given as Type III, or swapped crossover labels, Then the reference fails. Check: engine test `deliberate errors fail`.
- Random blocks and split plots as mixed fits are not built (TA-G1-7 stays open for them).

**TA-E-4a (M) `Proposal, 19 November 2026` GLM: families, links, dispersion and information.** Extends TA-E-4, TA-G7-2, TA-G11-1. Beyond TA-E-4's list the engine fits gamma (log, inverse) and inverse Gaussian (inverse squared, log) and the quasi-binomial and quasi-Poisson families (`dispersion: 'estimate'`). Dispersion is 1 for binomial, Poisson, negative binomial and Pearson chi-squared / residual df for gamma, inverse Gaussian and quasi families, with t (and F for model comparison) on the residual df, never z. Non-canonical links use Newton steps on the observed information after the third iteration. Prior weights, offsets and grouped (trials) data are allowed; whole-number outcomes are only warned (`non-integer-response`). The gamma and inverse Gaussian log-likelihood and AIC are at the Pearson dispersion (as statsmodels), so such models are compared by `glm.compare`, not by AIC against R.
- Given the 19 cases of `glm/test/refs.json` (statsmodels 0.15.0, SciPy 1.18.1, 1e-8 relative), When fitted, Then estimates, SEs, deviance, Pearson chi-squared, leverage, log-likelihood, AIC and null deviance match. Check: engine test `every reference case`.
- Given the fly climbing data fitted quasi-binomial, Then R `glm` gives dispersion 1.6958 and t(41) P 0.459 and 0.0115 (1e-5). Check: engine test `quasi-binomial fly data`. Given a normal reference used for t, Then the reference fails. Same test (deliberate error).
- Given probit with expected instead of observed information, Then the reference fails. Check: engine test `expected against observed information`.
- Given a cloglog fit that creeps under Fisher scoring (`glm/test/slow-case.json`), Then it converges and is not refused at 100 iterations. Check: engine test `convergence is reported`.

**TA-E-4b (M) `Proposal, 19 November 2026` GLM: negative binomial theta and both SEs.** Extends TA-G11-1. Theta is estimated by maximum likelihood (Newton on its score, alternated with IRLS); `se` is conditional on theta and `seJoint` comes from the joint observed information, both returned and both shown when they differ (TA-G11-1). When theta has no finite maximum the fit returns `no-overdispersion` (the Poisson offer is for the words, not built).
- Given `G11.negbin.1`, Then SE of b1 0.4327567 (conditional) and 0.4757758 (joint), theta 28.66859, log-likelihood -46.11881 (TA-G11-1). Check: engine test `stored cases G7.logistic.1 (TA-E-4), G11.poisson.1, G11.negbin.1`. Given the statsmodels `NegativeBinomial` case and SciPy numerical second derivative for theta's SE, Then 1e-7 and 1e-6. Check: engine test `every reference case`. A conditional SE given as joint fails (deliberate error).
- Given data with no excess over Poisson, Then `no-overdispersion`. Check: engine test `convergence is reported`.

**TA-E-4c (M) `Proposal, 19 November 2026` GLM: profile-likelihood intervals and likelihood-ratio tests.** Extends TA-E-4 and catalogue row 8.6. Intervals for logistic, Poisson and the other families are profile-likelihood by default (`glm.profile`), never Wald, with chi-squared(1) cutoff, or t squared where the dispersion is estimated; negative binomial limits re-estimate theta at every point; a limit not reached is reported open, never NaN. `glm.compare` gives the likelihood-ratio test (F with an estimated dispersion) and `glm.wald` the joint Wald test. This resolves for GLM only the interval rule left open in QUESTIONS.md, 18 November, round 2 (profile or Wald); NLS stays with TA-E-5.
- Given 33 coefficients of the stored refits, When profiled, Then limits and LR tests match SciPy `brentq` on statsmodels refits to 1e-7 (negative binomial 2e-6; Firth 1e-6). Check: engine test `profile-likelihood limits and likelihood-ratio tests match SciPy profiles`.
- Given Wald limits offered as profile (deliberate error), Then the test fails; given an unreached cutoff, Then the limit is open. Check: engine test `profile limits differ from Wald limits`.
- Given nested fits, Then chi-squared, F with an estimated dispersion and the joint Wald agree. Check: engine test `nested-model tests`.

**TA-E-4d (M) `Proposal, 19 November 2026` GLM: separation detection and the sealed Firth step.** Extends the two TA-E-4 bullets (refusal; Firth proposal of 19 November) with the detection rule. Separation is the exact condition of Albert and Anderson (1984), judged by a certificate on the diverging fit (never a P value or a size of coefficient); complete and quasi separation are both named, predictors that separate alone first. A finite fit is never refused. Grouped binomial data are included. `SEPARATION_PLAN_DEFAULT = 'firth'`.
- Given 269 random datasets x 3 links (`glm/test/separation-refs.json`, labelled by linear programming), When tested, Then none, quasi and complete agree in every case. Check: engine test `separation against linear programming`.
- Given one overlapping point, a very strong effect, or one far row beside a real overlap, Then fitted, no refusal. Check: engine tests `no false alarm: ...` (two).
- Given a separated binary outcome with the sealed default, Then Firth is fitted and flagged; without it, refused. Check: engine test `glm.separation.plannedFirth`.
- Given a Poisson log model with a group of zeros, Then reason `estimate-at-boundary` and Firth fits it on request (`glm.firth.poisson.zeroGroup`); this is not covered by the sealed step (open item of 19 November). Check: engine test `count models: a group of zeros ...`.
- Given the two Firth closed forms (a 2 x 2 table with a half added to each cell; one Poisson mean (sum + 1/2)/n), Then the fit equals them. Check: engine test `Firth closed forms`. Given Firth substituted for maximum likelihood, Then the reference fails.

## Built but not specifiable yet

0. **insideDesign false case**: no test; add one before TA-E-3c's second criterion is merged.
1. **Firth predicted probabilities** (FLIC or withheld): the engine has no predictions; open in QUESTIONS.md 19 November.
2. **Wild cluster bootstrap, two-way clustering, TA-G9-2 CR1 convention**: not in `lm/`; stay in TA-G9-1, -2, -10.
3. **Robust (sandwich) errors for GLMs and the Cameron-Miller scaling** (TA-G9-10, 18 November): not built in `glm/`; no requirement to add.
4. **Whether HC3 stays the default**: first stated in code; the statistics manager should confirm or give it the two-reviewer round before merging TA-G9-1a.
5. **Type II/III with no intercept or broken marginality**: the engine follows the literal reductions with no reference case; no criterion possible.
6. **Tukey and Dunnett against R**: no R value stored, so the criterion rests on SciPy and the stored cases.
7. **Light spots**: levels sort by code point (R by locale); Node 22 only, not a browser or Tauri; no time check for large tables. Not requirements yet.
8. **Wrappers and DOE not built** (split plot, mixed forms, desirability, Taguchi, definitive screening): TA-G1-7, TA-G1-12 stay open for them. **Words** ("the outcome is perfectly predicted by ...", sentences) are not tested here (no words file).


## Merge record (19 November 2026)

Merged into `docs/projects/tally-v1/MASTER_SPEC.md` as `Proposal, 19 November 2026` on `claude/tally-spec-merge-engine`.

| Staged id | Final id | Result |
|---|---|---|
| TA-E-3a | TA-E-12 | merged after TA-E-3 |
| TA-G1-3a | TA-G1-13 | merged after TA-G1-3 |
| TA-E-3b | TA-E-13 | merged after TA-E-3 |
| TA-G9-1a | TA-G9-13 | merged after TA-G9-1 |
| TA-G9-7a | TA-G9-14 | merged after TA-G9-7 |
| TA-E-3c | TA-G1-14 | merged after TA-G1-8 |
| TA-G1-5a | TA-G1-15 | merged after TA-G1-5 |
| TA-E-4a | TA-E-15 | merged after TA-E-4 |
| TA-E-4b | TA-E-16 | merged after TA-E-4 |
| TA-E-4c | TA-E-17 | merged after TA-E-4 |
| TA-E-4d | TA-E-18 | merged after TA-E-4 |

Held from TA-G1-14 (was TA-E-3c), second criterion only (spec review round 2, 19 November 2026): the `insideDesign` false case has no test, so the bullet is not merged; merge it when `doe.test.mjs` tests a stationary point outside the region. Note: id TA-E-14 is unused (TA-E-3c was placed in G1 as TA-G1-14); ids are never reused, so the gap stays.
