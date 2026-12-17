# Frailty part 2 (`frailty.mjs`; 19 November 2026, branch `claude/tally-engine-frailty-2`)
Closes these items from OPEN-ITEMS "## survival" (frailty): profile limits for theta, frailty with `start`, case weights, frailty df and R's AIC/df, the 200-cluster cap. Log-normal frailty (coxme) not done. Tests: `test/frailty2-r.test.mjs` (7 tests), references `test/frailty2-r.json` made by `test/frailty2-r.R` (R 4.3.3, survival 3.5.8, Ubuntu archive; simulated data from fixed seeds). The 200-cluster refusal test in `test/frailty.test.mjs` now uses 5,001 clusters (one line).

## New output and options
- `thetaInterval { level, lower, upper, method, reason }`: profile-likelihood limits, 2 (IL_max - IL(theta)) <= chi2_1(level) (z^2); lower 0 when the Cox log partial likelihood (IL at 0) is above the cut, also at the boundary. Bracketing (factors of 10 down, doubling up to `thetaMax`), then the Illinois method on log theta to IL within 1e-10 of the cut (or a bracket of 1e-9); 200 steps without that gives `null` and `reason: 'not-converged'`. `upper: null, reason: 'upper-not-found'` when IL is still above the cut at thetaMax; `lower: null, reason: 'lower-not-found'` likewise below. Option `profile: false` skips it.
- `weights`: frequency weights (a weight-k row = k rows); weighted partial likelihood as R coxph (Efron with the mean death weight); d_g the weighted event count, the gamma term in lgamma form when d_g is not whole (local Lanczos lgamma, checked to 1e-14 against R; above nu = 100 a Stirling difference, checked against the exact sum to 1e-12 up to nu = 1e9). Warning `weights-not-whole`. With weights the theta = 0 fit is the engine's own weighted Cox (`survival.mjs` has no weights).
- `df { coefficients, frailty, total }`, `logLikR`, `aicR`, `testR`: R's printed df (coefficients var2_aa / var_aa on the sparse matrices; frailty sum_k (1 - P_k (Hs^-1)_kk)), logLik (partial likelihood at the penalised fit, no penalty), AIC = -2 logLik + 2 df, and R's printed LR test (against beta = 0, w = 0 on df total; not the test of theta = 0, which stays `test`). The df formula was found by matching R's numbers (three candidates tried; the other two missed by 0.1 % to 10 %).
- `solver: 'auto' | 'dense' | 'sparse'`, reported as `solver`. Auto: dense up to 200 clusters (unchanged), sparse above (Newton on the sparse matrix, the same maximum; Schur complement; information built in time linear in clusters by running totals between a cluster's risk-set changes). Sparse: `se`, `se2` null, `seUsed: 'sparse'` (z, p, intervals from `seSparse`, R's default printed se). Cap now 5,000 clusters.

## Checked (max differences observed; test tolerances leave a margin)
- Profile limits vs R brute force (R's fixed-theta `c.loglik`, `optimize` and `uniroot` to 1e-12): kidney-shaped and simulated sets, Efron and Breslow, 95 % and 90 %, and a boundary case: rel 1e-9.
- Counting process (30 clusters, left truncation, a time-varying covariate splitting rows; Efron, Breslow): theta 3e-7, coefficients 4e-7, IL 1e-12, seSparse and se2Sparse 1e-6, log frailties 1e-6.
- df, logLik, AIC, LR test vs R on 4 fits: df 2e-5, logLik 3e-6, AIC 7e-7.
- Weights: integer weights (Breslow) vs R on the replicated rows: theta 3e-5 (R's outer search stops early there; the engine's IL is higher), IL 1e-10; equal to the engine on replicated rows (1e-11); weights 2w = rows twice with weights w (non-whole, 1e-11); weights all 1 = no weights; IL continuous across a whole count.
- Sparse = dense on both small sets and on the counting-process set, also with strata (theta 1e-7, IL 1e-10).
- 1,000 clusters of 3 (3,000 rows): vs R's default sparse fit theta 4e-8, coefficients 4e-7, IL 5e-14, SEs 3e-7, df 2e-6. Time: 8 s fit, 10 s with profile limits (R 0.5 s). Before: refused above 200 (300 clusters took 21 s dense).

## Differences from R, not done
- **R's weighted frailty differs from replication**: R coxph(weights = wi) + frailty gamma gives theta 0.989 where R on the replicated rows gives 0.861 (Breslow; the engine 0.861). R's numbers are stored (`weights.intBreslow` etc.) for the record. Two advisers agreed to keep the frequency definition (QUESTIONS.md, 19 November).
- Efron with weights: the weighted Cox part (theta = 0) matches R coxph(weights =) to 1e-12 (whole and non-whole weights); the frailty fit has no external reference (replication is not the same likelihood under Efron).
- Not done: log-normal frailty (coxme); a fixed-theta option; the boundary-corrected (mixture) cut for the lower limit; speed (the sparse outer search takes about 50 inner fits of about 30 quasi-Newton steps).

## Review (19 November)
Round 1 (independent science reviewer, the diff): PASS; it re-derived the sparse sums (1e-14 against dense with start, 3 strata, non-whole weights) and the weighted Cox against R. Minor findings fixed: Stirling form of the gamma term at large nu (was about 5e-6 per cluster at theta 1e-9); `lower: null` when not found; root finding no longer returns a midpoint silently (it had hit the 200-step limit, which the new IL criterion fixes); sparse path tested on (start, stop] rows and strata; weighted Efron Cox tested against R. Left: the sparse quasi-Newton stops on step size only; the timing test is loose (under 120 s).

# Frailty part 4: log-normal frailty (`frailty.mjs`; 19 November 2026, branch `claude/tally-engine-frailty-4`)
Closes "log-normal frailty (coxme)" and "fixed-theta option" (gaussian only) from OPEN-ITEMS. Tests: `test/frailty4-r.test.mjs` (9 tests), references `test/frailty4-r.json` made by `test/frailty4-r.R` (R 4.3.3, survival 3.5.8, coxme 2.2.22 and bdsmatrix from CRAN; simulated data from fixed seeds; about 20 min, parts cached with `FRAILTY4_CACHE=<dir>`).

## New options and output
- `distribution: 'gaussian'` (w_g ~ N(0, theta), penalty sum w^2 / (2 theta)); `method`: `'reml'` (default, R coxph's), `'aic'` (R's: maximise loglik - df_frailty, the `aic` column of R's history), `'ml'` (coxme's Laplace integrated partial likelihood, `logLikIntegrated`, test of theta = 0 by the half-and-half mixture; at most 500 clusters, dense log det: 13 s measured at 500 clusters of 3, 49 s at 1,000), `'fixed'` with `theta` (as R `theta =`, coxme `vfixed`). Gamma unchanged and takes neither option.
- `trace { value, form }`: the trace of the w block of the inverse penalised information, sparse above 5 clusters and full at 5 or fewer, as R (the dense solver at 5 or fewer, whatever `solver` asks); at 5 or fewer R's df also come from the full inverse (frailty G - trace / theta, coefficients var2 / var), matched. `thetaInterval` and `test` are null for 'reml', 'aic', 'fixed' (no likelihood).
- REML: root of (sum w^2 + trace) / (G theta) - 1, first sign change from + to - on the grid, then the Illinois method to 1e-13; theta = 0 (Cox fit, `boundary: true`) when it is <= 0 already at 1e-4 (R's own search then ends near 1e-6). AIC and ML: grid, golden section to 1e-6 on log theta, secant on a five-point slope (h = 5e-3).

## Checked (max differences observed; tests at 1e-6 unless said)
- REML vs the root of R's own equation over R's fixed-theta fits: 40 clusters (Efron, Breslow), 300 clusters (sparse solver), 5 clusters (full trace), (start, stop] rows with strata: theta about 1e-8, coefficients, se, se2, df 1e-8 or better. R's default outer search (eps 1e-5) within 5e-7.
- AIC vs the root of the five-point slope of R's criterion: theta 9e-7 (40 clusters, Breslow; the criterion is flat), 2e-7 (300 clusters), 4e-9 (counting process).
- ML vs coxme (dense, `sparse = c(1e5, 0)`): Laplace loglik equal to 1e-11, theta 3e-7 against the brute-force maximum of coxme's Integrated loglik, coxme's SEs (full inverse) 1e-9.
- Fixed theta at R's theta: coefficients, se, se2, df, trace 3e-9 or better; loglik 1e-10 (R's full-Newton fit).
- Sparse solver = dense for all methods at 1e-9. Non-whole weights carry `weights-not-whole` (no reference). Integer case weights = R on the replicated rows (Breslow).
- Time: 300 clusters of 3: REML 0.3 s, AIC 0.4 s, ML 2.6 s (R REML 0.04 s).

## Differences from R, not done
- **R's sparse inner iteration converges linearly** and stops on the loglik change: at 300 clusters and eps 1e-12 its frailties were 4e-7 from the maximum, and after 2,000 steps at eps 1e-16 its loglik was still 8e-6 below (its `sparse = FALSE` fit agrees with the engine to 1e-10). The references use eps 1e-16 and R's full-Newton loglik for the AIC criterion; the engine's Newton step is exact (conjugate gradients).
- R's `aic` method prints a theta that is its next proposal, not the theta of the returned fit (40 clusters: printed 0.5192, fit at 0.5215).
- R coxph(weights =) + gaussian frailty gives theta 0.813 where R on the replicated rows gives 0.593 (the engine): the frequency definition kept, as for gamma.
- coxme's default (`sparse = c(50, 0.02)`, above 50 levels) drops small w-w terms: theta 0.2031 against 0.2042 dense at 300 clusters; the engine matches the dense fit.
- Not done: profile limits for theta under 'ml'; 'ml' above 500 clusters; R's 'df' method and the t frailty; gamma at 5 clusters still uses the sparse df (R uses the full one there).

## Review, part 4 (19 November)
Round 1 (independent science reviewer, the diff; new seeded sets of 25, 6 and 5 clusters against R and coxme, 1e-9; gamma bit-identical before and after on 14 fits, 4,932 numbers): FAIL on two findings, fixed with tests: `solver: 'sparse'` at 5 clusters used the sparse trace (theta 0.145 against R's 0.184), now the dense path; non-whole weights lacked `weights-not-whole` on the gaussian path. Also: comment on 'ml' limits corrected, 'ml' cap 1,000 -> 500. Short re-review: PASS.
