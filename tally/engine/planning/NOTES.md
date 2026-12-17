# Tally engine: planning numbers (19 November 2026, branch `claude/tally-engine-planning`)
`planning.mjs` on `../power` and `../distributions`. `const E = await loadPlanning()`. Codes, never words. Nothing throws. Test: `npm test` here (5 tests, about 1 s). Read before building: Problem questions rows 1, 2, 26, 28, 29; tester `engine.js` canDoOwn/detectD, `numbers.js`, `power.js`; `../power/NOTES.md`.

## What the tester should call (not edited by this session)
- **Rows 1 and 2:** build ONE input `o = { design: 'two-sample'|'paired', n, sd, delta, scale, extraDf, n1, n2, centreSd }` and pass the same `o` to `E.rNumber(o)` (r_number) and `E.rCheck(o)` (r_check). Print only `changeAt80` (units; `ratioAt80` on the log scale: "twice as high"), `changeAt90` and `nFor90` (More details), never "n in 10". `finds` says whether n reaches 8 in 10. `sd` is the plan SD (the tester keeps Browne's upper limit, `spreadPlan`); no `sd`: `why:'sd'`, print no line (never "times the spread"). `delta` is the smallest change (log scale: a ratio). `n1` and `n2` (two-sample only) need no `n`; an `n` beside them is replaced by `n1`.
- **Why they differed:** r_number (`canDoOwn`) printed the power at the user's change rounded to a tenth ("about 8 in 10" for 0.75) beside the n for 80% (7), and r_check (`detectD`) used the unit spread with no Browne limit and no model terms. Now both come from `planningNumbers`; test: 108 cases, `finds` agrees with `changeAt80 <= delta` and `n >= nFor80`.
- **Row 26:** `E.clusterPlan({ holdersPerSide, m, icc, iccSource, sd, delta, iccRange })`: holder means t, df 2H - 2, DE = 1 + (m - 1) icc, `nFor80` holders, `warnings` `few_holders` (under 6), `two_holders_df2`; one holder a side: `why:'one_holder_a_side'`, analysis `describe_only`. ICC defaults stay the tester's `defaults()` (0.20; education 0.25; range 0.05 to 0.50).
- **Row 28:** `E.sdFromSummary({ form, n, ... })`: `sd`, `se` (SE x sqrt n), `ci` (lower, upper, level; sqrt(n) width / 2 t), `pm_unmarked` (read as SE, `ifSd` returned), `median_iqr` (Wan C3: q1, median, q3), `median_range` (Wan S1; `method:'hozo'` for Hozo 2005), `median_range_iqr` (Wan C2: the five-number summary). Returns `mean`, `sd`, `method`, `quality`, `assumes`, `warnings`.
- **Row 29:** `E.defaultRange({ n })`: no SD in units; changes of 0.5, 0.8, 1.0, 1.5 times the usual spread, units per side at 80% (64, 26, 17, 9), and `changeAt80InSd` at n. Status `standardised_only`; no power figure for the measure.

## Conditions (row 28)
SE and CI need n as subjects, not holders; a CI must be a symmetric t interval of a mean (log or bootstrap intervals: `interval_not_symmetric`). Wan: roughly normal readings; S1 for small n (range grows with n: `range_poor_for_large_n` above 50); C2 and C3 sample size any n (eta by Blom). Hozo is older and rougher (about 20% off); Wan preferred. Cochrane: ranges give rough SDs.

## Checked
SciPy 1.18: power 1e-9 (16 points), n (two-sample, paired), t quantiles, holders needed (24 points, includes the 11 November table 114, 20, 9, 93), two holders power; quadrature of E(range) and E(order statistic): Wan Table 1 (as extracted by a fetch tool) 5e-4, eta by Blom within 1.2%; seeded simulation (4000 normal samples of 25): S1, C2, C3 means within 3% of true SD. Deliberate errors caught (normal quantile for t, subjects as independent).
## Not checked
Wan and Hozo equations were images in the sources reached; formulas are from memory of the papers (Wan 2014 BMC MRMethodol 14:135; Hozo 2005 5:13) and the simulation. Unequal holder sizes. Non-normal data (S1 about 5% biased). Tester not rewired.

## engine-fix-2 (29 Nov 2026)
- `powerAtDelta` and `powerAtCentreSd` count both rejection tails (R `power.t.test(strict = TRUE)`; the choice recorded in `../power/NOTES.md`). R's default, `strict = FALSE`, is lower at low power only (n 10, change 0.2 SD: 0.0623 against 0.0708). Kept; pinned in `test/edge-confirm.test.mjs`.
- Above df 1e4 the power is the noncentral t (see `../power/NOTES.md`, engine-fix-2), so `nFor80` and `nFor90` agree with R there (change 0.05 SD: 6281 and 8407; before 6280 and 8406).

## Plan-novice L2 (10 Dec 2026): papers, "Not sure" tables, losses
Files: `papers.mjs` (forms papers print), `novice.mjs` (the "Not sure" tables), front-door ids `planpaper` and `plannovice` (`../results/samplesize.mjs`); dispatch, unit of the experiment and loss allowance are in `../results/samplesize.mjs`. References: `test/papers-ref.py`, `test/novice-ref.py`, `../results/test/samplesize-l2-ref.py` (SciPy 1.18; each engine answer was committed before its reference was run; the correlation reference was first written with a plain normal critical value and corrected to R pwr's t-based critical r, the engine's documented reference, with no engine number changed).

### Planning values for every "Not sure" (a convention, not the field's evidence; Lenth 2001, Am Stat 55:187)
The marked value is returned, never preselected on screen; the target is the smallest effect that matters, never an earlier study's observed effect (Kraemer 2006; Albers and Lakens 2018). Each awaits science-reviewer confirmation (the reason is written here when confirmed).
| Design | Planning value | Reference |
|---|---|---|
| two groups, holders (individual scale, design effect after), one group | d 0.5 | Cohen 1988 medium d |
| paired | dz 0.5 (SD of the differences, never d) | Cohen 1988 |
| several groups, main effect | f 0.25 | Cohen 1988 medium f |
| interaction (2 x 2) | difference of differences 0.5 SD; about 4 times the n of a main effect (127 per cell against 64) | Gelman 2018; Lenth 2001 |
| proportions | Cohen's h 0.5, p1 from the plan else 0.5 | Cohen 1988 |
| counts | rate ratio 1.5 | a convention |
| survival | hazard ratio 0.5, control event share from the plan else 0.5 | a convention |
| correlation, Spearman | r 0.3 | Cohen 1988; Bonett and Wright 2000 |
| regression | f2 0.15 (share explained 0.13) | Cohen 1988 |
| equivalence | no convention: the margin is the user's; 0.5 SD as a worked example | Lakens 2017 |
| SD as a pure guess | n at three SDs (difference x 1, 2, 3 on the page); the MIDDLE one marked (SD twice the difference is d 0.5, the same convention as the d table); the science reviewer may prefer the high one | Cohen 1988 |
| ICC | 0.05, 0.2, 0.5; 0.2 marked | Donner and Klar 2000; Adams 2004 |
| holder size variation | cv 0.4 (Eldridge DE = 1 + ((cv^2 + 1) m - 1) icc) | Eldridge, Ashby and Kerry 2006 |
| paired r | 0.3, 0.5, 0.7; 0.5 marked (a higher true r needs fewer) | sd_d = sd sqrt(2 (1 - r)) |
| holders per group | at least 4 (`minHolders`; warning `few_holders` under 6) | proposal 11 Nov; two holders give 2 df |
| losses | 10% when "Not sure"; n_final = ceil(n / (1 - loss)) per group (per holder for holders) | standard |
| spread from data | Browne upper 80% one-sided limit s sqrt((n - 1) / q), q the lower 0.20 chi-squared quantile on n - 1 df, used by default beside the plain SD | Browne 1995; Statistics policy line 124 |

Paper forms (papers.mjs): difference CI `SE_diff = width / (2 t)`, `SD = SE_diff / sqrt(1/n1 + 1/n2)` (Cochrane 6.5.2.3); pooled SD, the larger SD when groups differ by more than 2x; paired `sd_d` from r (0.5 when unknown) and from t; a paper n counted in wells, cells or readings warns that its SD is too small and asks for the per-unit n; shares, rates and survival (exponential: hazard ln 2 / median).
