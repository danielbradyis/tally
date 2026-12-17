# Survival engine, part Cox-2: notes

Branch `claude/tally-engine-cox-2`. Closes the Cox items of `tally/engine/OPEN-ITEMS.md` "## survival" (row 12.4 and the C1 "Not done" list) except those under "Not done" below. Code: `survival.mjs`; tests: `test/cox2-r.test.mjs`, references `test/cox2-r.json` from `test/cox2-r.R` (R 4.3.3, survival 3.5.8, coxphf 1.13.4; data simulated in the script from fixed seeds and stored with the numbers). R and coxphf are LGPL/GPL: run as references only, no code copied.

## What was built and how it was checked

| Item | API | Reference | Agreement |
|---|---|---|---|
| Case weights, offset | `data.weights`, `data.offset` | coxph(weights, offset(), strata, robust = FALSE), Efron and Breslow, tied times | coef, SE, log-likelihoods, score test: 1e-8 or better |
| Robust score test | `fit.cluster.score` | coxph `rscore` (no offset); with offset: u'(S'S)^-1 u from R's own score residuals at beta = 0 | 1e-9 |
| Firth (row 12.4) | `cox(data, { firth: true })` | coxphf, pl = TRUE (tolerances 1e-12), 1 and 2 columns, monotone and ordinary data | coef 1e-8; variance, profile limits 1e-7; penalised LR P 1e-6 |
| Concordance | `concordance(fit)` | survival::concordance, its SE sqrt(var); weights, strata, (start, stop] | C 1e-12, SE 1e-9 |
| Residuals | `residuals(fit, { type })` | residuals.coxph: martingale, deviance, score, schoenfeld, dfbeta, dfbetas | 1e-8 |
| Predicted curves | `survfit(fit, { x, offset })` | survfit.coxph(newdata): cumhaz, surv, std.err, log limits, n.risk, n.event; baseline at zero | 1e-8 |
| Kaplan-Meier median at 0.5 | `km` | survfit summary table, 5 synthetic sets | exact |
| Failed profile refit | `profile` | R's refit at the same trial value also does not converge | flags checked |

## Conventions and choices (each tested)

- Weights are case weights: tied deaths share their mean weight at each Efron step; the model SE is the inverse information. **R switches to the robust variance by default when weights are not integers; Tally does not** (references made with `robust = FALSE`). Robust SEs need a cluster column (each row its own id for sampling weights). Recorded in QUESTIONS.md.
- Residuals are per row and unweighted, dfbeta and dfbetas weighted (R's defaults). Schoenfeld rows carry time, row and stratum.
- Concordance: pairs compared only inside a stratum and inside the risk set at the death time; tied death times not compared; tied predictor counts one half. SE: infinitesimal jackknife, sum over rows of (w dC/dw)^2 (unchanged when all weights are scaled, as R). The SE ignores a cluster column.
- Robust score test includes the offset (the null model contains it). R's `rscore` leaves it out; R's own residual route agrees with Tally.
- Firth: Breslow ties only; refused with weights, offset, strata or cluster (coxphf has none of these, so nothing to check against). `logLik` is the penalised value, `p`, `lower`, `upper` are the penalised profile (as coxphf); Wald values are in `fit.wald`, marked information. Residuals, curves and `zph` are refused for Firth fits.
- Firth log-likelihoods follow coxphf: the determinant is taken on columns divided by their SD (n - 1), a constant - sum log sd_j; estimates, tests and limits do not depend on it. A Firth P that cannot be computed is NaN with `pReason: 'profile-refit-failed'`.
- `fit.weightsNonInteger` flags non-integer weights (often sampling weights, where the model SE is too small): give a cluster column then.
- Kaplan-Meier median (manager request, 19 Nov): at an exact S = 0.5 stretch that ends in a drop, the median and each limit are its midpoint, as R's print/summary.survfit median (survmean; quantile.survfit differs: for a stretch running to the end it gives the midpoint to the last time); a stretch running to the end gives its start. Equality to 0.5 uses 1e-12 (R: sqrt(eps)); the midpoint branch for a limit is not checked against R (no set puts a limit exactly on 0.5). One assertion in `test/survival.test.mjs` changed from 2 to 3 accordingly.
- Curves: `x` is required (R's default reference puts 0/1 columns at 0, not at their mean). The SE uses the model covariance (`variance: 'model'`), also for cluster fits, where R uses the robust one; an `offset` given for a model without one is refused. At-risk and event counts are weighted.
- New refusal `overflow`: weight x exp(offset) not a finite number at beta = 0. Previously such data crashed (found while building the failed-refit test).

## Not done

- Weights with `zph` (refused), with frailty, with Firth. `pReason` has no test (no Firth case found where a profile refit fails).
- Robust variance per row without a cluster column; concordance SE by cluster.
- Firth with Efron ties, strata or offsets (no free reference); Firth residuals and curves.
- Multi-column terms tested together in `zph`; per-transfer entry (TA-G6-4, TA-G6-5); row 12.1 reporting set (median ratio, reverse Kaplan-Meier, Tarone-Ware).

## Part Cox-3 (branch `claude/tally-engine-cox-3`)

Code: `survival.mjs`; tests `test/cox3-r.test.mjs`; references `test/cox3-r.json` from `test/cox3-r.R` (R 4.3.3, survival 3.5.8, coxph eps 1e-12) and `test/cox3-lifelines.json` from `test/cox3-lifelines.py` (lifelines 0.30.3, MIT). Data simulated from fixed seeds, stored.

| Item | API | Reference | Agreement |
|---|---|---|---|
| Multi-column terms in zph | `zph(fit, { terms: { g: ['b', 'c'] } })`, result `terms` | cox.zph terms = TRUE and FALSE; Efron, Breslow, strata; km, rank, identity | 1e-7 |
| zph with case weights | `zph` on a weighted fit (`weighted: true`) | cox.zph on coxph(weights, robust = FALSE), integer and non-integer: tests, Schoenfeld, scaled residuals, g(t) | 1e-7 |
| Robust variance per row | `cox(data, { robust: true })`, `cluster.perRow` | coxph(robust = TRUE) without cluster, with and without weights: SE, covariance, Wald, rscore | 1e-8 |
| Concordance SE by cluster | `concordance(fit, { cluster })` | concordance(fit, cluster =), weights, strata | C 1e-12, SE 1e-9 |
| KM median limit on the midpoint branch | `km` | survfit log-log, level solved so the upper limit is exactly 0.5 over a flat stretch (R UCL 28 = (24 + 32)/2) | exact |
| Tarone-Ware | `logrank(data, { weights: 'tarone-ware' })` | lifelines multivariate_logrank_test, 2 and 3 groups | 1e-8 |
| Hazard ratio from the log-rank | `logrank(...).hazardRatio` (2 groups) | Mantel-Haenszel and O/E from R survdiff O, E, V | 1e-9 |
| Ratio of medians | `medianRatio(data)` | R survfit medians and deaths, exponential limits | 1e-12 |
| Median follow-up | `followUp(data)` | survfit(Surv(t, 1 - status)) median and log-log limits | exact |
| Per-transfer entry (TA-G6-4) | `fromTransfers({ vials })` | R rep() expansion; Kaplan-Meier of both against survfit | exact, 1e-12 |
| G6 warnings (TA-G6-5) | `warnings(data)` | codes only | tests |

Choices (science reviewer, one round, AGREE on 1 to 5; 6 changed after DISAGREE): 1. ratio-of-medians limits assume exponential survival, information; 2. log-rank hazard ratio: Mantel-Haenszel primary, O/E information, O/E refused (`zero-events-in-group`) when a group has no deaths; 3. reverse Kaplan-Meier is the status flip; 4. robust per row uses the cluster path, so `cluster.scaled` (sqrt(n/(n-1)), t on n - 1 df) is the inference, `cluster.se` equals R's robust SE; 5. transfer deaths take the transfer time, animals alive after the last transfer are censored then (`end-of-study`); 6. `experiments-pooled` unless every stratum holds one experiment. Firth with Efron ties, strata, offset or weights stays refused: coxphf 1.13.4 has Breslow only and none of these (tested). `test/cox2-r.test.mjs` line 156 changed: zph with weights no longer refused.

### Not done (Cox-3)

- Tarone-Ware with strata: no test against a reference (lifelines has no stratified form; hand check only).
- `robust: true` with several (start, stop] rows per subject treats rows as independent (as R without id); no id option or warning.
- Better limits for the ratio of medians (bootstrap, Su and Wei 1993); an interval-censored route or a "schedules differ" warning for transfer data.
- Plot side of TA-G6-5 (step curves, ticks, at-risk table; page test `charts.unitsShown`): not engine work.
- Weights with frailty or Firth; Firth residuals and curves; `pReason` test.

## Part Cox-4 (branch `claude/tally-engine-cox-4`)

Code: `survival.mjs`; tests `test/cox4-r.test.mjs`; references `test/cox4-r.json` from `test/cox4-r.R` (R 4.3.3, survival 3.5.8, coxph eps 1e-12). Data simulated from fixed seeds, stored.

| Item | API | Reference | Agreement |
|---|---|---|---|
| Stratified Tarone-Ware and log-rank | `logrank(data, { weights, strata })` (unchanged code) | base-R loop from the published formula (weight sqrt(n at risk in the stratum)), itself equal to survdiff's stratified log-rank to 1e-9; 3 and 2 groups, 3 strata, ties | statistic, variance 1e-10 |
| Robust variance by subject | `cox({ ..., id }, { robust: true })`, `cluster.byId` | coxph cluster(id) on (start, stop] rows (equal in R to id = with robust = TRUE, checked), Efron, Breslow, case weights | robust SE, covariance, score and Wald 1e-8 |
| Bootstrap limits for the ratio of medians | `medianRatio(data, { bootstrap: { B, seed } })` or `{ resamples }` | R survfit medians on 1000 resamples drawn by R within each group (indices stored), percentile rule written in R from Davison and Hinkley eq. 5.8; 95% and 90% | every resample ratio and the limits 1e-12 |

Choices (one science-review subagent):
1. `robust: true` on rows with start times and no id or cluster is refused (`needs id`), as coxph refuses it; one row per subject with delayed entry passes `id` = row number. Before, such rows were treated as independent.
2. Bootstrap: resampled within each group (sizes kept), Tally's seeded generator (`resampling/rng.mjs`), default B 2000, seed 1, off unless asked. A median not reached in a resample is beyond follow-up (ratio Infinity or 0; a limit there is open); both not reached gives no ratio and the limits are refused with the count (conservative; dropping those resamples is the other option). Infinity is a conservative stand-in: an unreached median only says the ratio is above (longest follow-up)/(other median), so an open upper limit is conservative. Times must be above 0. `open.lower` has no reference case yet. Information, like the exponential limits.
3. `id` without `robust` is not used; a cluster column wins over id (as coxph).

### Not done (Cox-4)

- Su and Wei (1993) limits for the ratio of medians: no free reference implementation found in this session; not built (reference rule).
- Weights with frailty: closed in frailty part 2 (QUESTIONS.md, 19 November, frailty part 2, item 1; frequency weights, R's weighted frailty not reproduced). Nothing to change here.
- Weights with Firth; Firth residuals and curves; `pReason` test; interval-censored route for transfer data; the plot side of TA-G6-5.

## Part Cox-5 (branch `claude/tally-engine-cox-5`)

Code: `survival.mjs`; tests `test/cox5-r.test.mjs`; references `test/cox5-r.json` from `test/cox5-r.R` (R 4.3.3, survival 3.5.8, coxph eps 1e-12). Data simulated from fixed seeds (sets a, b, c), stored. Baseline hazard, curves, residuals and concordance were built in Cox-2; this part adds the options below and re-checks all of them on new data.

| Item | API | Reference | Agreement |
|---|---|---|---|
| Curve limits | `survfit(fit, { interval: 'log' \| 'log-log' \| 'plain', level })` | survfit.coxph conf.type, 0.95 and 0.90, Efron and Breslow, 3 strata; S = 1 rows NA in R, NaN here | cumhaz, surv, SE, limits 1e-8 |
| Robust curve SE | `survfit(fit, { variance: 'robust' })` | survfit.coxph on coxph(cluster(id)), (start, stop], recurrent events | 1e-8 |
| Baseline cumulative hazard | `basehaz(fit, { centered, x })` | basehaz centered FALSE and TRUE; weights, offset, strata labels 'zz','b','a' | 1e-8 |
| Collapsed residuals | `residuals(fit, { type, collapse })` | residuals.coxph(collapse = id): martingale, deviance, score, dfbeta, dfbetas | 1e-8 |
| Residuals, concordance re-checked | `residuals`, `concordance` | set a, 3 strata | 1e-8; C 1e-12, SE 1e-9 |

Choices (one independent subagent, AGREE on all three; QUESTIONS.md, 19 November, Cox-5):
1. Collapsed deviance for a subject with d >= 2 events is the Poisson deviance sign(m) sqrt(-2 (m + d log((d - m)/d))); R's d log(d - m) gives NaN or a shifted value. Equal to R for d <= 1 (tested); for d >= 2 tested against that formula on R's own collapsed martingale.
2. `basehaz(centered: true)` evaluates at R's fit$means: weighted column means, a 0/1 column at 0 (so not its sample mean), and the weighted mean offset. The default here is `centered: false` (R's default is TRUE); `false` also uses the mean offset, as R.
3. `concordance(fit)` now uses the fit's own cluster (or id) for the SE by default, as R; `cluster: false` gives the unclustered SE. **Changed default** from Cox-2 (where the fit's cluster was ignored).
- Decided alone: curves and basehaz list strata in sorted label order (numbers numerically, else string order), as R; collapse labels sorted the same way (JavaScript string order, not R's locale collation; mixed numbers and strings refused).

Review: round 1 (Opus, diff and R evidence) FAIL: centred basehaz used unweighted means. Fixed with the mean offset, sorted strata, a tested NaN path and the Firth refusal message (set c). Round 2 (Opus, fix diff only): PASS, no new defect; noted: string strata and collapse labels sort by code unit (R in the C locale; en_US R orders mixed case a, A, b, B).

### Not done (Cox-5)
- Curves for several covariate profiles in one call (call once per profile); `se.fit` for the linear predictor; residuals of type `scaledsch` collapsed; R's `ctype` 1 (Nelson-Aalen with Efron fits) is not offered (the hazard follows the ties method, as R's default).

## Firth fallback (branch `claude/tally-engine-firth-fallback`)

Code: `survival.mjs` (`coxLadder`, `scoreTest`); tests `test/ladder-r.test.mjs`; references `test/ladder-r.json` from `test/ladder-r.R` (R 4.3.3, survival 3.5.8, coxphf 1.13.4). Proposal TA-G6-3z in `spec-staging/stage-6.md`; choice in `pipeline/tally-v1/QUESTIONS.md`, 19 November "Cox ladder: the rung after Firth".

| Rung | When | Reference | Agreement |
|---|---|---|---|
| 2 Firth (Breslow) | planned fit `monotone-likelihood` or `not-converged`; no weights, offset, strata, cluster, robust | coxphf pl = TRUE, tied and untied, 1 and 2 columns | coef 1e-8; variance, limits 1e-7; P 1e-6 |
| 3 score test at 0 | Firth refused or failed | coxph iter.max = 0 `$score`, `$rscore`; Efron and Breslow; strata, weights, offset, cluster | statistic 1e-9, P 1e-8 |

Review: one round (science reviewer, Opus) PASS; it re-ran the R script (byte-identical JSON) and matched two extra cases (all roles together; robust by id on (start, stop] rows) at 1e-9. Rung 3 refuses more columns than clusters - 1, where R computes the robust score test anyway (the decided cluster rule; safer).

### Not done (Firth fallback)
- The one-column P substitution after `profile-refit-failed`, and the ladder's `not-converged` entry, have no test (no case found; the reviewer suggested a forced failure, not built). A retry of a `not-converged` fit before Firth (suggested by the checker) is not built: the Newton step already halves 30 times.
- `results/survival.mjs` does not call `coxLadder` yet: its Cox failure still gives the reason and the log-rank P.
