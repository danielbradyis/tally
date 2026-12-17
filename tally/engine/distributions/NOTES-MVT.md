# Tally engine: studentized range, Dunnett and multivariate t (18 November 2026)
Branch `claude/tally-engine-mvt`, on top of `claude/tally-engine-dist`. Plain JavaScript over the Boost module; no C++ change, no new dependency. Nothing in Tally loads it yet. `NOTES.md` (the distributions module) is unchanged; this file adds to it.

## Layout
- `module/tally_mvt.mjs`: `create(dist)` or `load()`. `tukey_cdf | tukey_sf (q, k, df, nranges = 1)`, `tukey_quantile | tukey_isf (p, k, df, nranges)`; `dunnett_lambdas(n0, [n])`; `dunnett_cdf | dunnett_sf (c, lambdas, df, sides)`, `dunnett_quantile | dunnett_isf`, `dunnett_adjust(t, lambdas, df, 'two-sided' | 'greater' | 'less')`; `one_factor(corr)`; `mvt_cdf(lower, upper, corr, df, options)`, `maxt_cdf`, `maxt_quantile` (results with `value`, `error`, `method`).
- `test/mvt.test.mjs`; reference makers `make_mvt_reference.py` (mpmath, development only) and `make_mvt_r_reference.R`, and their outputs `mvt_reference.json`, `mvt_r_reference.tsv`.

## Method (from the papers, no program read)
- Studentized range: Copenhaver and Holland 1988; the range of k normals inside an integral over the scale, both by adaptive Gauss-Kronrod 7 and 15 points. The upper tail is integrated directly, so small p values keep their digits.
- Dunnett: with a shared control every correlation is l_i l_j, l_i = sqrt(n_i / (n0 + n_i)), for equal and unequal group sizes; the probability is a two-dimensional integral (Dunnett 1955), done exactly by the same quadrature. `maxt_*` use it whenever `one_factor(corr)` finds such l_i (signs allowed).
- Any other correlation: Genz and Bretz, sequential conditioning with a randomised Richtmyer lattice, 12 shifts, fixed seed 20261118: the same answer every run. Stated error = 3.5 standard errors (an estimate, not a proof). Default abseps 1e-6, point limit min(4e6, 1.2e7 / k).
- Domain: k in [2, 2000], nranges in [1, 100], at most 200 lambdas each below 1 in size, df from 1 to Infinity, at most 1000 variables in `mvt_cdf`. Bad input gives NaN; nothing throws; an integral that does not settle gives NaN.

## How to test
`node test/mvt.test.mjs` (about 50 s; `--quiet` for the summary): 361 pass, 0 fail. `node test/dist.test.mjs` still passes. To remake references: `python3 test/make_mvt_reference.py` (about 40 minutes on 4 cores) and `Rscript test/make_mvt_r_reference.R > test/mvt_r_reference.tsv` (needs mvtnorm; about 10 minutes).

## Checked (Node 22, mpmath 1.4.1, R 4.3.3, mvtnorm 1.2.4)
- **mpmath, 34 digits, 20 studentized range and 6 Dunnett points** (both tails; df 1 to 100,000 and Infinity; k 2 to 100; nranges 1 to 3; each value computed twice, agreeing to 5e-31): worst relative difference 5.7e-15 (range), 5.0e-15 (Dunnett). Test limit 2e-12.
- **Stored cases `G1.dunnett.k3` to `k10`**: critical value and p at 2.5 agree to 1.5e-12 with the NumPy 600 x 600 values and 8.5e-14 with R `integrate`. `G1.dunnett.1` and its adjusted p values, and `G1.tukey.1` (p values and intervals from raw data, SciPy): 3.8e-12.
- **Fly example**: critical value 2.616533 (2.6165325843); the four coverages in `SETTLED.md` agree to 2e-15.
- **R as third reference**: `ptukey` agrees to 1e-9 on 24 of 36 values; on the rest R is the one far from mpmath (worst 3.2e-3, upper tail at q 15, k 3, df 3) and it gives nothing at df 1. `qtukey` agrees to 1.5e-5 (it stops at 1e-4). mvtnorm's exact TVPACK for one-sided cases with correlations of both signs: 1.1e-14.
- **Any correlation** (3 and 5 variables against mvtnorm): difference 1.2e-6 or less, inside the stated error (2.9e-6 or less); critical value within 9.3e-6. Against the quadrature where both apply: inside the stated error.
- Identities: range of 2 is sqrt(2) |t|; one comparison is t; independent normals; df 9,999 to 1e100 against t to 1e-12; far tails to 1e-300 round-trip to 1e-9.
- Deliberate errors (wrong tail, one group too many, df off by one, nranges ignored, t scale for the range, sides swapped, correlation ignored, rho for lambda, a comparison dropped): every one caught by every mpmath case it applies to.
- Time: `tukey_sf` 20 ms, `tukey_quantile` 90 ms, `dunnett_sf` (5 comparisons) 65 ms, `dunnett_quantile` 0.3 to 0.4 s (3 comparisons) to 0.8 s (10); `maxt_quantile` on a general correlation about 5 s.
- Review (Sonnet, three rounds): round 1 FAIL (out of memory on extreme arguments; a wrong far-tail critical value from quasi-Monte Carlo reported as converged), round 2 FAIL (overflow above 1e154; df above 1e12), all fixed with tests; round 3 PASS.

## Not checked, and known limits
- Quasi-Monte Carlo reaches about 1e-6 to 3e-6 in 3 million points, so its stated error is often just above the default 1e-6 (`converged: false`) and a tail below about 1e-5 gives NaN from `maxt_quantile`. A proper lattice rule would be faster. No singular correlation (redundant contrasts), no variable reordering.
- Not compared independently: k above 100, nranges above 3, more than 10 lambdas (200 run in 1 s), non-integer k. Browsers and Tauri not run (plain JavaScript, same loader).
- `npm test` in `tally/` does not cover this folder (untouched, not rerun).
- Found in the existing module, not changed: `t_sf(1e-6, 1)` and `t_cdf` there are off by 2.8e-11 relative (exact value 0.5 - atan(x) / pi); fine from x = 1e-4.

## Next, in order
1. Wire into LM (another session): Tukey p = `tukey_sf(|diff| / se, k, df)` with se = sqrt(MSE / 2 (1/n_i + 1/n_j)); Dunnett p = `dunnett_adjust`, critical value = `dunnett_quantile(0.95, dunnett_lambdas(n0, n), df)`; for other contrasts pass the correlation to `maxt_*`.
2. Faster general correlation (lattice rule), then singular correlations.
3. Step-down Dunnett and the other range tests (Games-Howell uses `tukey_sf` as it is).
