# Tally engine: distributions module (18 November 2026)
Branch `claude/tally-engine-dist`. Boost.Math 1.92.0 (BSL-1.0) compiled to one WebAssembly file. Nothing in Tally loads it yet.
Folder renamed from `tally/engine/dist/` on 18 November (the root `.gitignore` rule `dist/` hid it from git and from search); nothing is force-added now.

## Layout
- `src/tally_dist.cpp`: 13 families x `cdf | sf | quantile | isf` (sf = upper tail by Boost's complement, isf = quantile of the upper tail) and three `_check` exports: 55 in all. `src/BOOST_LICENSE_1_0.txt`, `src/NOTICES.md` (licences of everything compiled in).
- `module/tally_dist.wasm`, `module/tally_dist.mjs`: hand-written loader, no eval, no emscripten glue; `load()` gives the functions, `why()`, and `DOMAIN`. `build.sh`: `BOOST_MATH=<checkout of tag boost-1.92.0> ./build.sh` with emscripten 7.0.0.
- `test/`: `dist.test.mjs`; reference makers `make_reference.py` (mpmath), `make_r_reference.R`, `make_scipy_reference.py` and their outputs; `measure.mjs`. `results/`: `measure.json`, `compiled-headers.txt`.

## Families and arguments
norm(x) | t(x, df) | f(x, df1, df2) | chi2(x, df) | beta(x, a, b) | gamma(x, shape, scale) | nct(x, df, delta) | ncchi2(x, df, lambda) | ncf(x, df1, df2, lambda) | binom(k, trials, p) | pois(k, mean) | nbinom(k, successes, p) | hyper(k, marked, sample, total).
- **Studentized range: left out. Boost.Math 1.92.0 has no such distribution** (no file, no mention in its headers). Tukey and the other range tests need another source.
- Bad input gives NaN; nothing throws; a series that does not converge gives NaN, never a best guess. Discrete: k is floored; quantile = smallest k with cdf >= p, isf = smallest k with sf <= q (as R).
- Discrete limits (Boost's quantile search hangs or takes seconds past them; found in review): trials whole and <= 2^31 - 1; Poisson mean in (0, 1e9] (mean 0 refused, R allows it); negative binomial successes in (0, 1e5], p in [0.001, 1]; hypergeometric counts whole, total <= 1,000,000. A sweep of 1,344 extreme quantile calls all return; slowest 220 ms (Poisson, mean 1e9, far tail).
- Noncentral guard: every df in (0, 10,000], |delta| <= 100, lambda in [0, 10,000]. Outside: NaN, and `why(family, ...parameters)` gives `df_outside_domain` or `noncentrality_outside_domain`. The limits are what the references could confirm (mpmath's incomplete beta stalls near df = 1,000,000), not Boost's limits. Above them use the central or normal limit.

## How to test
`node test/dist.test.mjs` (under 1 s; `--quiet` for the summary) and `node test/measure.mjs` (needs Playwright's Chromium). References are stored; to remake: `python3 test/make_reference.py` (15 minutes), `Rscript test/make_r_reference.R`, `python3 test/make_scipy_reference.py`.

## Checked (this container: Node 22, Chromium 157, mpmath 1.4.1, R 4.3.3, SciPy 1.18.1)
- **436 of 436 cases within tolerance of mpmath at 60 digits**, 20 to 55 per family, far tails to 1e-300; each argument is an exact double. Tolerance 1e-13 relative, except beta 1e-12 (worst 2.6e-13: sf at x = 1e-10, a = b = 0.5), noncentral t 1e-11 (worst 5.5e-12: cdf(-3; 10, 2)), noncentral F 1e-12 (worst 2.4e-13: quantile at df1 = 10,000). Worst elsewhere 3.5e-14.
- Noncentral t reference by two methods (integral over the chi variable; Lenth's series at 120 digits): they agree to 2e-57; the generator stops if they differ. One edge case (df 10,000, delta 100) has the integral only.
- R (third reference): central and discrete families agree to 1e-11 or better. **R is the weaker tool for the noncentral families** (up to 24% off mpmath for noncentral t at delta 40 and 100, 7e-4 for noncentral chi-squared and F far tails, and one hypergeometric upper quantile); every R difference above 1e-9 is a case where R, not the module, is far from mpmath (the test enforces this). SciPy calls Boost itself, so it is not independent; it differs from mpmath by 6e-5 in three far F upper quantiles where the module is right.
- Deliberate errors: wrong tail caught by 418 of 436 cases (the 18 misses are discrete quantiles at the median step, the same k from both tails); first parameter off by one caught by 349 of 416 (misses: probabilities that are 1 to 16 digits, whole-number quantiles, 22 that leave the noncentral domain and give NaN). Every family catches each error in at least 75% of its judged cases.
- Size: wasm 205,574 bytes (gzip 89,066), loader 3,030 (1,452); total 208,604 (90,518). Trial with 5 families: 107,170 (49,047).
- Cold load (median of 9): Node 5.0 ms, Chromium 6.9 ms. Per 10,000 calls: cdf 0.4 to 18 ms; quantile 0.5 to 29 ms, noncentral quantiles 37 to 111 ms.
- Content security policy: Chromium refuses the module under `script-src 'self'`, loads it with `'wasm-unsafe-eval'` added; `'unsafe-eval'` never needed.
- Review (Sonnet, three rounds): rounds 1 and 2 FAIL on discrete quantiles that did not return for bad or extreme parameters (Poisson, then negative binomial); fixed and swept as above; round 3, a fresh reviewer on the fixes and the rename: PASS, no findings.
- Licences: all 130 Boost headers compiled carry the BSL-1.0 notice (grep); see `src/NOTICES.md`.

## Not checked
WebKit, WebKitGTK, Firefox, inside Tauri. Both noncentral F df above 5,000 with lambda above 2. Noncentral accuracy between the tested points (no random sweep). Nothing wired to `stats.js`; `npm test` does not cover this folder (untouched, not rerun).

## Next, in order
1. Multivariate t for Dunnett (Boost has none: Genz-Bretz from the paper, checked against R's mvtnorm numbers).
2. Optimisers: BFGS and Brent (Boost has Brent minimisation and root finders; BFGS to write).
3. Quadrature (Boost: Gauss-Kronrod, tanh-sinh), then the studentized range on top of it; then FFT, linear and quadratic programming.
