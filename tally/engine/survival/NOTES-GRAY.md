# Gray's test: state and checks (TA-G6-7, catalogue row 12.12)

Worker claude/tally-engine-gray, 19 November 2026. Engine: `cif.mjs` (`gray`, and inside `cuminc`); result object:
`../results/survival2.mjs` (`competing`).

## Built
- `cif.mjs` `gray(data, { cause, censored })`: Gray's K-sample test (Gray 1988), rho = 0, K - 1 df, strata add scores
  and variances. Unchanged by this worker: every new R case matched on the first run.
- `survival2.mjs` `competing`, added here:
  - optional `strata` column: the stratified test (`test.method` `gray_stratified`, `stratified: true`). Strata change
    only the test; the curves are by group and Fine-Gray and the cause-specific Cox stay unstratified (cmprsk `crr` has no
    strata either). Refusals: `columns_differ_in_length`, `missing_label`.
  - `gray`: the scores (observed minus expected, in `order`) and their covariance, also when the test is refused.
    Singular K - 1 block (cmprsk prints stat -1, P 1): `test` null, `testReason` `variance_singular`, `gray` kept.
  - `groups[i].curve`: the cause's cumulative incidence step curve (time, estimate, se, log(-log) limits) for the figure.

## Checks against R cmprsk 2.2.11 `cuminc` (numbers only; GPL, run as a reference)
`test/gray-r.R` makes `test/gray-r.json`; `test/gray-r.test.mjs` compares statistic and df (1e-8 relative) and P (1e-7)
for every cause, through both `cr.gray` and `V.competing`. Cases: heavy ties (times on a grid of 5), 4 groups with 3
causes, 5 groups, a group with no events of the cause (3 groups and 2 groups), strata with 3 groups, a stratum holding
one group only, 3 strata with ties, a group whose all-cause curve reaches 0 (no censoring), ties at every time, and the
singular case (refused here, stat -1 in R). Also: row order and group labels change nothing; refusals one-group,
no-events, missing values in time, group and strata. Earlier checks (`cif.test.mjs`, cmprsk 2.2.12): G6.cif.1 and 5
random cases, plain and stratified.

cuminc returns the statistic, P and df only; its scores and covariance come from compiled code with no R-level
function, so they are not compared (reading the source to call it would mean reading GPL code). The scores are checked
to sum to zero.

## Not built
- (Built since by worker cif-4: `rho` option, NOTES.md competing risks.) rho other than 0: TA-G6-7 asks for "Gray's test to compare groups" with no weight, and cuminc's default is rho = 0.
  Recorded in `pipeline/tally-v1/QUESTIONS.md` (19 November, Gray's test).
- Outside the engine (for the Tally manager): no tester id for `competing` (`results/index.mjs` line 40 says "no tester
  id yet"; `source/web/wizard.js` has no competing route); `plotdata/index.mjs` `survivalCurve` is a Kaplan-Meier stub
  with no cumulative incidence figure, which can now read `groups[i].curve`; `results/README.md` row `competing` should
  name the optional `strata` and the `gray` and `curve` fields.

# Fine-Gray extras: censoring groups, time-varying covariates, prediction (worker claude/tally-engine-cif-2)

19 November 2026. Engine: `cif.mjs` `crr`. Tests: `test/cif2-r.test.mjs` (12 tests) on `test/cif2-r.json`, made by
`test/cif2-r.R` (R 4.3, cmprsk 2.2.11, survival 3.5.8; numbers only, both run as references).

## Built
- `data.cengroup` (crr `cengroup`): censoring Kaplan-Meier per level; a competing row's weight uses its own level's
  G; G is 0 after the level's last time (crr does this: found on designed cases, without reading its source; the
  coefficients differ otherwise). The term for estimating G is summed within each level.
- `data.x2` with `tf(t)` (crr `cov2`, `tf`): covariate x2_j * tf_j(t), tf called at each event time of the cause;
  names `x2name*tf<j>` as crr. Fixed covariates with one group keep the prefix-sum path; otherwise risk sets are
  summed directly (O(n E p^2) per iteration; n 2000: about 0.5 s). With tf = 1 both paths agree to 1e-10.
- `newdata: [{ name: value }]` gives `predicted[]`: time (event times of the cause), estimate
  1 - exp(-sum exp(z'b) dL0) (predict.crr), `cumhaz`, se from each row's influence (counting process, coefficients,
  estimating G) and limits on the log cumulative subdistribution hazard scale, F = 1 - exp(-L exp(+-z se_L / L)),
  the scale on which the model is linear; within [0, 1] (0 or 1 only when se/L is huge).
- `halvings`: the number of step halvings taken.

## Checks
- cengroup (two string levels, three numeric levels, ties, both causes): coefficients and log pseudo-likelihoods
  match crr to 1e-8; one level equals no groups; row order changes nothing.
- cov2/tf (log t; two columns t and t > 5; with cengroup for cause 2): coefficients 1e-8.
- predict.crr: three rows, plain and with cengroup, and time-varying: 1e-8.
- se of the prediction: against the infinitesimal jackknife computed numerically in R (derivative of the Breslow
  cumulative hazard with respect to each row's case weight, on a coxph rebuild of the Fine-Gray fit whose censoring
  Kaplan-Meier also takes the case weights; it reproduces crr's coefficient). No censoring: 1e-6. With censoring
  (one group, two groups): within 0.3% (the Kaplan-Meier's exact derivative has n(n - c) where the influence formula
  has n^2); without the G term the se would be 1.6% off, so the check sees that term. Also within 10% of a
  2000-replicate bootstrap of predict.crr.
- Step halving: a 12-row case with a covariate up to 40 takes 1 halving (asserted) and matches crr (gtol 1e-9).

## Difference from cmprsk (recorded in pipeline/tally-v1/QUESTIONS.md, 19 November, crr cengroup variance)
With several censoring groups crr's variance uses, in each group's G term, only that group's events in dL (pinned
on designed cases: exactly 1/2 on a case with one event in each group at the last time). The derivation (dL is the
common baseline) and the numerical jackknife support all events: on the two-group check the engine is 4e-4 from the
jackknife, crr 1.3e-3. The engine keeps all events; tests compare variances with crr to 1% there. In typical data the
two differ by 0.01% to 0.1%. One group: identical to crr (1e-8, earlier tests).

## Not built
- Gray's test for rho other than 0 (not asked; QUESTIONS.md). Limits on other scales for the prediction.
- While checking, a few lines of predict.crr's R body were printed by mistake (grep-filtered); nothing was copied,
  and the prediction formula is the published one (Fine and Gray 1999, section 5).

# Fine-Gray: tied-time prediction se and the cengroup variance pin (worker claude/tally-engine-cif-3)

19 November 2026. No engine change. Tests: `test/cif3-r.test.mjs` (3 tests) on `test/cif3-r.json`, made by
`test/cif3-r.R` (R 4.3, cmprsk 2.2.11, survival 3.5.8 from Debian/Ubuntu apt; numbers only, both run as references).

## Checks
- Tied times (n 300, times rounded to 0.5: 24 distinct times, ties among both causes and censoring, one censoring
  group): coefficient and variance equal crr to 1e-8; coefficient variance within 0.1% (measured 0.007%) and the
  prediction se within 0.3% of the numerical infinitesimal jackknife (cif2's coxph rebuild with G moving). At n 100
  the same design was 0.19% off the jackknife on the variance (the Kaplan-Meier derivative term, larger with tied
  censoring); in a separate exploratory run (not stored) at n 400 the G terms of crr and the jackknife agree to a few per cent, so n 300 is stored.
- Censoring groups that are identical copies of one 40-row set ("copy 1", "copy 2"): each group's G equals the
  pooled G, so an all-events variance must equal the one-group variance on the same 80 rows. The engine's does
  (1e-10 against its own one-group fit, 1e-6 against crr's one-group fit at gtol 1e-9; at 1e-12 crr does not
  converge here). crr's cengroup variance keeps 0.51 of the G term (variance minus the sandwich without the G term,
  that sandwich from coxph's robust variance on the weighted rebuild); the test asserts 0.4 to 0.65. The G term is
  small (0.56% of the variance; crr and the engine differ by 0.27% in total). Across eight seeds of this design
  during the search (not stored) the share was 0.40 to 0.52; the engine is pinned by the 1e-10 equality, not the band. The jackknife's G term has the engine's sign
  and the engine is closer to it than crr. This pins the QUESTIONS.md 19 November decision (all events).
- Also seen while designing (not stored): a censoring group with no events of the cause gives crr a G term of
  exactly 0 for that group, while the engine and the jackknife give a non-zero one of the same sign.

## Not built (checked against the specification)
- Limits for the prediction on the cloglog or logit scale: TA-G6-7 and TA-G6-12 to 18 name none for crr's
  prediction (TA-G6-12's log(-log F) limits are for cuminc), so the log cumulative hazard scale stays.
- Fine-Gray cluster-robust variance: no requirement asks for it; TA-G6-16 refuses a cluster column
  (`clusters_not_supported`).
