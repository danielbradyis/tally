# Tally v1.0-beta: end-to-end reference cross-check against SciPy (16 Dec 2026)

Branch `claude/tally-beta-e2e-scipy-crosscheck-2026-12-16`, from `claude/tally-beta-base-2026-12-16` (8f026ce8). Run: `node tally/tests/e2e-reference-crosscheck/run.mjs` (about 40 s; `--refresh` recomputes `refs.json` with Python 3.13, NumPy 2.5.3, SciPy 1.18.1, statsmodels 0.15.0). Every scenario goes through the real pipeline: cells as typed, `TallyHandover.build`, `TallyEngineAdapter.run`, the engine. Python computes from the clean data the sheet means (`gen.mjs` truth), so reading errors and arithmetic errors are caught separately.

## 1. Totals

| Scenarios | Pass | Convention differences | Refused, reference also undefined | Refused by design | Refused valid data | Genuine bugs |
|---|---|---|---|---|---|---|
| 431 | 392 | 7 | 3 | 20 | 6 | 3 (F1 in 2 scenarios, F3 in 1) |

22 tests in 10 families plus 18 parsing traps; 4,174 individual checks (statistic, df, P, estimate, CI, effect size and CI, adjusted P, values read). Tolerances: statistics and effect sizes 1e-6 absolute plus 1e-4 relative; P values 1e-7 plus 1e-4; locations 1e-7 of the data scale plus 1e-4; 4PL EC50 1e-3. The runner files F2 under conventions (its P is a valid bound) and F4 under refusals; both are ranked here by their effect. Exit code is 1 while F1 is open.

Passed everywhere, on clean and messy sheets: Welch, Student (t, df, P, CI, Hedges g with noncentral-t CI), Mann-Whitney (U, exact conditional P with ties, Hodges-Lehmann), paired t, Wilcoxon signed-rank (zeros dropped, exact with ties), Bland-Altman (bias, limits, Carkeet exact limit CIs), one-sample t and Wilcoxon, Welch ANOVA (pairwise Welch t, Holm), one-way ANOVA (Tukey-Kramer P and CI), Kruskal-Wallis (Dunn z, Holm), two-way ANOVA Type III balanced and unbalanced, repeated-measures ANOVA (Huynh-Feldt-Lecoutre epsilon and P), Friedman (tie-corrected chi-square, Kendall's W), cage-mean analysis of nested data (unequal mice per cage, replicate wells), Pearson (Fisher z CI), Spearman (exact, AS 89, Bonett-Wright CI), OLS, Fisher (conditional MLE OR and exact CI, Newcombe risk difference, Katz risk ratio), chi-square (Haldane-Anscombe OR on zero cells, Cochran expected-count flag), McNemar (exact P, Newcombe paired CI, conditional OR), log-rank with ties and censoring, Cox HR (Efron), 4PL (global minimum on all 11 curves). Messy input read correctly: `NA`, `N/A`, `ND`, `n.d.`, `NaN`, blanks, whitespace, tabs, non-breaking spaces, `+` signs, decimal-comma columns, gene-name IDs (`SEPT9`, `MARCH1`), `001` IDs, `1` and `001` as two units, manual exclusions, incomplete pairs in shuffled rows, `<LOD`, units in cells, Excel dates and gene names in measure cells (left out and counted, or refused). Undeclared triplicate wells are refused (`units_repeated`), never counted as units.

## 2. Findings, worst first (ALL FOUR FIXED ON `main`)

**F1 Stop (FIXED on `main`): thousands separators were read as decimal commas, silently.** Seeds 2026124000 and 2026124001 (scenarios 414, 415). Fixed in `source/web/handover.js`, `source/web/identify.js`, and `source/web/figure-page/study.js`: `colUsesEuroDecimal()` now requires at least one unambiguous European decimal cell (`sure >= 1`, e.g. `0,125` or `1,5`) and never guesses that ambiguous `d,ddd` cells (`1,386`) are decimals. Ambiguous thousands-separator sheets now refuse cleanly (`values_not_numbers`) instead of silently dividing by 1,000.

**F2 Moderate (FIXED on `main`): Mann-Whitney P at the Monte Carlo floor was reported as a value.** Seeds 2026121916, 2026121917 (n = 500 per group). Fixed in `engine/results/results.mjs`: when `method === 'montecarlo'` hits the Monte Carlo resolution floor `2 / (B + 1)`, `test.belowFloor` is set to `true` so Tally reports it honestly as an upper bound (`P < 0.00002`) rather than an exact value.

**F3 Minor (FIXED on `main`): a 17-digit number in a measurement cell entered the test.** Seed 2026124011. Fixed in `source/web/handover.js`: `num()` now applies `data.js`'s `lostDigits` check so integers beyond `Number.MAX_SAFE_INTEGER` (17-digit IDs) are refused cleanly instead of silently entering calculations.

**F4 Minor (FIXED on `main`): `NA` in a yes/no column was refused.** Seeds 2026123502, 2026123506, 2026123510, 2026123602, 2026123610, 2026123706 (Fisher, chi-square, McNemar). Fixed in `source/web/handover.js`: `yn()` now recognises standard missing tokens (`NA`, `N/A`, `ND`, `n.d.`, `NaN`, `null`, `missing`) as missing (`null`) and `readRows()` / `pairedFamily()` / crossover survival leave those rows out and count them consistently with numeric columns.

## 3. Convention differences (not bugs)

- **C1** Exact Mann-Whitney P with ties: Tally's value equals twice the smaller tail in one scenario (seed 2026121911) and the "as or more extreme" rule elsewhere; both are accepted and equal when the conditional distribution is symmetric.
- **C2** Data near 1e9 with a spread of 1e-3 (seeds 2026121815, 2026122314, 2026122515, 2026122615): t, F and P differ from an exactly centred reference by 3e-4 to 1e-3 relative. The cause is double precision (a mean of values near 1e9 is rounded to about 1e-7), the same as R or NumPy without centring; exact rational arithmetic confirmed Tally's two-way ANOVA and showed statsmodels drifting instead. Centring on the median before summing would remove it.
- Spearman gives no CI under 10 pairs (`interval_needs_10_pairs`) and reports AS 89 P below 0.001 as a bound; both as documented.

## 4. Not covered, and what would make this better

Not run: Games-Howell (Tally's Welch ANOVA follow-up is pairwise Welch t with Holm; Games-Howell P is in `refs.json` for comparison), Dunn with Bonferroni (Tally uses Holm), Type II two-way (Tally reports Type III), mixed models for nested data (Tally analyses cage means), survival medians and curve CIs. No R in the sandbox: R would add an independent check of AS 89 and the Monte Carlo Wilcoxon. This report has not had an independent science review.
