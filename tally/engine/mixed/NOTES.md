# Tally linear mixed model (`tally/engine/mixed/`)
Built 19 November 2026 on `claude/tally-engine-mixed` (TA-E-6; catalogue step 9, rows 7.5 to 7.7, 7.9, 7.10); repeated measures with
covariance patterns (rows 7.8, 7.18) added on `claude/tally-engine-mixed-2`; ante-dependence, covariances by group, empirical SEs and the
size flag on `claude/tally-engine-mixed-3`; block-diagonal algebra for one grouping on `claude/tally-engine-mixed-4`; sparse (supernodal) Cholesky for crossed and nested
terms on `claude/tally-engine-mixed-5`. Not loaded by Tally yet.
## How to test (from this folder)
    npm test                        # 124 tests (14 confound), about 25 s (adds 15 sparse, about 14,000 values; 3 sparse-r, 236 values); needs only Node
    node test/bench-sparse.mjs [c200 c1000 c1000s n50-20 n50-20-5]   # supernodal timing table below (dense runs take minutes)
    Rscript test/make-sparse-refs.R # remakes test/sparse-refs.json (lme4 1.1-35.1, lmerTest 3.1-3, Ubuntu apt r-cran-lme4)
    node test/bench-block.mjs 100 500 2000   # timing table below (block against dense)
    Rscript test/make-confound-refs.R  # remakes test/confound-refs.json (from test/confound-data.json; node test/confound-data.mjs writes it)
    Rscript test/make-r-refs.R      # remakes test/r-refs.json (R 4.3.3, lme4 1.1-35.1, lmerTest 3.1-3, pbkrtest 0.5.2; Ubuntu apt)
    R_LIBS=<lib> Rscript test/make-repeated3-refs.R  # remakes test/repeated3-refs.json (mmrm 0.3.19, CRAN source, 19 Nov; reads sets A, B from repeated-refs.json)
    Rscript test/make-repeated-refs.R  # remakes test/repeated-refs.json (mmrm 0.3.19 from CRAN source, Apache 2.0; nlme 3.1-164; TMB 1.9.10 warns it is older than mmrm wants)
## Layout
`mixed.mjs` (`createMixed({ la, dist })`: `fit`, `test`, `anova`, `profile`, `ranef`, `compare`, `containmentDf`; the header lists the model) ·
`test/mixed.test.mjs` · `test/make-r-refs.R` and `test/r-refs.json` (R numbers only) ·
`sparse.mjs` (symbolic factor on the elimination tree, supernodal factor, scalar left-looking factor, Takahashi selected inverse, solves) ·
`test/sparse.test.mjs` (supernodal = dense), `test/sparse-r.test.mjs`, `test/sparse-data.mjs` (seeded generators), `test/make-sparse-refs.R`, `test/sparse-refs.json` ·
`repeated.mjs` (`createRepeated({ la, dist })`: `fit`, `test`, `anova`, `criterionAt`; header lists the patterns) · `test/repeated.test.mjs` ·
`test/make-repeated-refs.R` and `test/repeated-refs.json` (simulated data and R numbers); `test/repeated3.test.mjs`, `test/make-repeated3-refs.R`,
`test/repeated3-refs.json` (set D simulated, two arms with different covariances). Libraries: `linalg` (Cholesky, QR, eigen), `lm` (design matrix), `distributions`.
## What it does
- REML (default) and ML; random intercepts, nested (`group: ['block', 'forage']`), crossed, random slopes with unstructured or diagonal covariance.
- Works on cross-products of [Z X y] and one q-by-q Cholesky factor (q = columns of Z): never an n-by-n matrix.
- One grouping factor (every random term on the same levels: intercepts, slopes unstructured or diagonal, several entries on one
  grouping, a combined grouping such as `['g', 'h']`): block-diagonal algebra, one Q-by-Q factor per level (Q = effects per level),
  so the cost grows with the levels, not their square. Z'PZ off the diagonal is never formed: its traces are expanded through
  A_i = W'D_iW and R_ij = W'D_i S D_j W (W = Z'V^-1 X), which are also Kenward-Roger's P_i and Q_ij. `algebra: 'auto'` (default) | `'block'` | `'supernodal'` | `'dense'`; `fit.size = { q, levels, algebra, slow }`, block `slow` when
  levels x Q x (Q + p + 1)^2 > 2e5 (roughly a fit over 2.5 s here); `fit.convergence.evaluations`.
- Crossed or nested terms (mixed-5): sparse Cholesky of M = sigma^2 I + G'Z'ZG on node blocks (node = one level of one term;
  scalar left-looking when every term has one effect, supernodal otherwise). Order: terms with more levels first (nested: finest
  first, no fill; crossed: fill in the smaller term), no AMD. Criterion and gradient use only the factor and the selected inverse on
  the pattern of A = Z'Z (Z'V^-1 Z G = A G M^-1, G'Z'V^-1 X = M^-1 G'Z'X); the Hessian forms Z'V^-1 Z one column per solve, with the
  REML terms as rank-p corrections (as the block path). `auto`: supernodal above 1,448 columns, or from 200 when 3 x (factor plus
  selected-inverse multiply-adds) < q^3, else dense. No path (over 1,448 columns and a factor over 2^24 entries; or a forced path
  that cannot): `{ ok: false, reason: 'too-many-random-columns', detail: { q, denseMax, factorEntries, factorMax } }` (factorEntries:
  null if no plan was built, a lower bound once over the cap). `fit.size = { q, levels: null, algebra: 'supernodal', factorEntries,
  work, slow }`, work = 100 x factor flops + 10 x q x (2 nnz(L) + nnz(A) + 20 q), slow above 4e8 (about 2.5 s; 5 to 8 ns per unit).
- Tests of fixed effects from the REML fit only: Kenward-Roger by default (adjusted SE, scale, df); Satterthwaite (Fai-Cornelius for several df) only
  when Kenward-Roger fails or the table is over `krLimit`, with `fallback: { from, reason }`; if both fail, `ok: false` with both reasons. Never silent.
- A variance at zero stays in the model: `singular`, `varcomp[k].zeroVariance`; Kenward-Roger is computed at the boundary (decision of 17 November).
- Identification (mixed-7): before fitting, H_ij = tr(M D_i M D_j) over the variance parameters and the residual (M = projection
  off X, D_i = dV/dpsi_i; the REML information at any value has the same null space, so the check is exact and does not depend on
  the optimiser). The dependence test runs in a whitened basis (each partition's effect columns made orthonormal; the parameters as
  coordinates in it, same span; range built structurally per term from an orthonormal basis of its effects' columns), so a slope on
  an uncentred covariate (a year, a genome position) is not refused: min eigenvalue 0.466 at shifts 0 to 1e7 (raw basis: 1.5e-12 at
  1000, refused; coordinates orthonormalised directly: refused at 1e6; both found by the review). Refused, REML and ML, every path: `{ ok: false, reason: 'random-term-not-identified', term, detail: { cause, parameters:
  [{ term, label, effects }], drop } }`, cause `confounded-with-fixed` (H_ii / tr(D_i D_i) < IDENT_TOL = 1e-10: every column of that
  effect is in the fixed columns) or `dependent-random-terms` (correlation-scaled H has an eigenvalue < 1e-10); `drop` names the random
  term to remove (or the confounded fixed term). `mixed.identify(model, data)` returns `{ ratio, minEigen, problem }`. Decided by two
  independent reviewers (data-quality tier, two rounds; QUESTIONS.md). lme4 1.1-35.1 fits these designs: the same REML criterion from
  two starts with theta moved, at most "Model may not have converged" (none when two random terms share a partition), Kenward-Roger
  SEs from pbkrtest. Measured margins: confounded ratio <= 2e-30 or eigenvalue 6e-17; controls >= 1e-2. Cost O(q^2 p): 0.45 s at q 6,050
  (nested 50 / 20 / 5, fit 96 s), 0.08 s at q 1,760. Tests: `test/confound.test.mjs` (4 confounded, 4 controls equal to lme4 and
  pbkrtest at 1e-6 on three paths, 2 uncentred-slope controls, absorption ratio equal to a dense R computation at 1e-9), `test/confound-data.mjs`, `test/make-confound-refs.R`, `test/confound-refs.json`.
- Profile-likelihood limits of every variance (the fitted criterion; lower limit 0 flagged), BLUPs with two SDs, likelihood-ratio test of ML fits.
- Repeated measures (`repeated.mjs`, MMRM): y = X b + e, one covariance matrix per subject from a pattern over the visits; missed visits
  allowed (each subject uses its visits' rows and columns). Patterns: unstructured, Toeplitz, AR(1), compound symmetry (each of the last
  three also heterogeneous: one SD per visit), exponential over numeric times. REML (default) or ML; Newton with the exact Hessian;
  subjects with the same visits share one factor, sums over cross-products of [X y]: no n-by-n matrix. No random terms with a pattern.
- Ante-dependence (`antedependence`, `antedependence-heterogeneous`; mmrm `ad`, `adh`): corr(i, j) = product of the T-1 consecutive-visit
  correlations between them; needs visits in time order (`levels` for text labels).
- Covariances separate by group: `repeated.group: 'arm'` (mmrm `us(visit | arm / id)`), the same pattern in each group, theta = each
  group's parameters in turn (`thetaNames` 'A:logScale1', ...; groups in sorted order). Every visit must be seen in every group
  (`visit-not-observed` with `group`); a subject in two groups is refused (`group-varies-within-subject`). Output: `groups: [{ group,
  covariance, sd, corr }]`; `covariance`, `sd`, `corr` are the one matrix without a group and null with one.
- Empirical (sandwich) covariance: `vcov: 'empirical'` (CR0) or `'empirical-bias-reduced'` (CR2, Bell and McCaffrey 2002); default
  `'model'`. Gives `vcovEmpirical`, `seEmpirical`; all tests then use it with Bell-McCaffrey Satterthwaite df (`method:
  'satterthwaite-empirical'`; several df: Fai-Cornelius on the orthonormalised rows, as mmrm); Kenward-Roger is refused with it.
  `empiricalFailed: 'leverage-one'` when I - H_ii is singular (bias-reduced only; refuses every test, where mmrm gives numbers, presumably by
  a pseudo-inverse). ML fits give the empirical covariance but no tests (as for model-based). Jackknife (CR3) not built: the specification names none.
- Size: `fit.size = { work, patterns, slow }` and `rep.size(model, data)` before fitting; work = multiply-adds of one Newton step
  (per visit pattern K^2 t^2 + K t^2 (p+1)^2 + K t^3, plus K^2 p^2); `slow` above 1e7, about 2.5 s here (measured 25 ns per unit
  per step, 6 to 16 steps; 10 visits, 300 subjects, unstructured, 20% gaps: 2.8e7 and 6 s). mixed: `fit.size = { q, slow: q > 300 }`.
  These replace a default `krLimit` (decision below); the caller shows the warning, the engine never refuses on size.
- Tests: Kenward-Roger by default, W = inverse observed information, `kenwardRoger: 'linear'` (default: no second-derivative term, so
  free of the parametrisation; SAS DDFM=KR for TYPE=UN, mmrm "Kenward-Roger-Linear") or `'second-order'` (mmrm "Kenward-Roger");
  Satterthwaite only where Kenward-Roger fails, with `fallback`; a failed adjustment gives `kenwardRogerFailed` and no `seAdj`.
  Refusals: `duplicate-visit`, `one-visit`, `visit-not-observed`, `too-few-rows`, `boundary` (judged on the fitted covariance, not theta:
  correlation-matrix eigenvalue under 1e-10 or a visit variance under 1e-10 of the pooled residual variance; 1e-6 for both when not
  converged), `no-convergence` (Newton decrement over 1e-6). Results do not depend on the units of y (tested at 1e-7 and 1e6) or of
  time for the exponential at finer units (start at correlation 0.5 over the median distance; tested x32, x168, x3600; times
  under about 1e-3 apart, e.g. hours recorded in years, still fail: rescale them). Text visit labels with no
  `levels`: refused for AR(1) and Toeplitz (order of first appearance would set the lags), allowed for unstructured and compound symmetry.
## Checked (independent source in brackets)
- Stored cases to their stated tolerance: `G2.lmm.kr.1`, `G2.lmm.kr.singular`, `G1.nested.kr.1` (mixed route), `G1.nested.mixed.kr` (1e-6);
  `G1.rcbd.1`, `G1.splitPlot.1`, `G1.latinSquare.1` mixed forms (1e-10, equal to the classical ANOVA). [NumPy from the papers, R, statsmodels]
- Random slopes, crossed with a 2-df F, three levels, diagonal slopes: estimates, criterion, SE, adjusted SE, Kenward-Roger F, df, scale, P to 1e-6;
  Satterthwaite df to 1e-4; BLUPs and conditional SDs; ML deviance, AIC, BIC, likelihood-ratio test. [lme4, lmerTest, pbkrtest]
- Profile limits: REML and ML to 1e-6 [dense-matrix profile coded in R]; ML on the SD scale to 1e-3 or 2e-3 [lme4 `confint`; 1e-2 for a parameter at zero].
- Exact gradient and Hessian against Richardson finite differences (REML and ML). Speed: 2,000 rows, 100 subjects: about 0.1 s in Node.
- Repeated: 8 patterns x 3 simulated sets (60 subjects 4 visits with drop-out, 2-df interaction; 30 subjects 6 visits, 5-df test;
  40 subjects 5 visits like weekly body weight, correlations near 0.999): estimates, SE, both Kenward-Roger adjusted covariances,
  covariance matrix, theta, REML and ML criterion, Kenward-Roger SE, df, F (both variants), several-df F, df, P; Satterthwaite df and
  several-df test, all to 1e-6 (1e-4 for unstructured and heterogeneous Toeplitz on the near-0.999 set, where both programs stop at
  the criterion's rounding) [mmrm, each fit polished by nlminb from mmrm's own answer]; log-likelihoods 1e-9, ML AIC, coefficients 1e-5,
  covariance 2e-4 (2e-3 near 0.999) [nlme gls, own looser stop]; exact gradient and Hessian against Richardson differences; row order;
  numeric visit order; units of y; boundary refusals.
- Repeated3: ante-dependence (both) on sets A and B, us, ar1h, cs, adh by arm and us on set D: estimates, SE, both Kenward-Roger
  adjusted covariances, covariance matrices per group, REML and ML criteria, ML estimates, every 1-df KR (both), Satterthwaite df and t,
  several-df F, df and P; empirical and bias-reduced covariance, SE, df, t and several-df test on four cases: 4,122 values to 1e-6 [mmrm
  0.3.19, polished by nlminb]. Gradient and Hessian with groups and ante-dependence against Richardson differences; one group equals
  the ungrouped fit to 1e-9.
- Review of mixed-3 (Opus, one round): PASS; own seeded data (3 unbalanced groups 50/25/9, gaps, adh/csh/us/ad, CR0 and CR2, REML
  and ML) within 1e-8 to 1e-12 of mmrm. Noted: near-collinear column leaves the REML criterion 7e-7 above mmrm's (df 5e-6 rel);
  us or adh per group with 2 or 3 subjects stops at `no-convergence` after 200 steps (about 1.4 s; mmrm fails too).
- Review round 1 (Opus): FAIL, algebra confirmed (own data with intermittent gaps and an aliased column to 1e-9 of mmrm; own dense R
  code); fixed: boundary rule depended on the units of y and fired at correlation 0.9965; Kenward-Roger default changed to linear.
  Round 2: FAIL (exponential start underflowed for times in hours); fixed with the points above (pooled variance, visit order,
  `kenwardRoger` checked first, a non-converged fit near singular now says `no-convergence`).
  Round 3: PASS (time units x32 to x1e6, all stored structures within 7e-9 of mmrm's criterion); two polish points applied.
- Block path (mixed-4): equals the dense path to 1e-10 relative on seeded synthetic data (37 unbalanced levels, 2 to 8 rows; intercepts,
  slopes unstructured and diagonal, two slopes, two entries on one grouping, combined grouping; REML and ML): every fit field, criterion,
  gradient, Hessian, information, BLUPs and SDs, KR, Satterthwaite, anova; profile limits 1e-8. The 53 earlier tests pass unchanged with
  the block path taken wherever eligible (so it is also checked against lme4, lmerTest, pbkrtest directly).
- Supernodal path (mixed-5): equals dense to 1e-10 relative on 12 seeded cases (2 and 3 crossed factors, unbalanced; slope on g
  unstructured and diagonal; nested 2 and 3 levels with a slope on the top; REML and ML): every fit field, evaluate at a fixed point
  (levels 0, 1, 2: criterion, gradient, Hessian, information, T, U), BLUPs and SDs, KR, Satterthwaite, anova; a variance at zero;
  profile limits 1e-8. One crossed design past the dense limit (1,700 x 60 levels, 1,694 seen, 10,000 rows, q 1,754; intercepts):
  estimates, SE, variances, REML criterion, ML deviance, AIC, BIC, 110 BLUPs and conditional SDs, Satterthwaite t to 1e-6; Satterthwaite
  df to 1e-4 (lmerTest's numerical Hessian) [lme4 1.1-35.1, lmerTest 3.1-3; data regenerated in R from the same generator].
  The 70 earlier tests pass unchanged (all their crossed and nested designs have q under 200, so stay dense).
- Review of mixed-5 (Opus, one round): PASS; derived levels 1 and 2 independently; 300 random SPD matrices (node sizes 1 to 3)
  selected inverse and solves to 5.6e-16 of Gauss-Jordan; edge cases supernodal = dense within 1e-12 (two terms on one grouping
  forced supernodal, two crossed q = 2 terms, slope zero across whole levels, G singular and all zero, nested plus crossed).
  Applied: forced dense over the limit no longer builds the sparse plan. Noted (not changed): `mixed.evaluate(f, psi, 1)` gives
  a, b, gphi null on this path (Ja, Jb instead); lme4 check covers intercepts only (q > 1 past the dense limit rests on equality
  with dense at small q).
- Timing, supernodal against dense (cloud container, Node 22, one REML fit, `test/bench-sparse.mjs`, same criterion to 1e-6 printed):

  | design | rows | q | factor entries | supernodal | dense |
  |---|---|---|---|---|---|
  | crossed 200 x 200, intercepts | 40,000 (random cells) | 400 | 45,556 | 5.4 s | 17 s |
  | crossed 1,000 x 50, intercepts | 10,000 | 1,049 | 11,323 | 2.4 s | 356 s |
  | crossed 1,000 x 50, slope on g | 10,000 | 2,050 | 23,307 | 9.2 s | refused (over 1,448) |
  | nested 50 / 20 | 5,000 | 1,050 | 2,050 | 1.0 s | 536 s |
  | nested 50 / 20 / 5 | 10,000 | 6,050 | 17,050 | 96 s | refused (over 1,448) |

  Further checks of `auto` (crossed, intercepts): q 220 0.5 s against 5.0 s dense; q 300 with a dense 150-front 3.9 s against 10 s;
  q 400 3.3 s against 21 s; q 500 3.5 s against 39 s. Supernodal was faster in every case measured, so the rule is conservative.
- Review of mixed-4 (Opus, one round): PASS; derived the algebra independently; own seeded edge cases (zero variances REML and ML,
  slope on the boundary, aliased columns, covariate constant within levels, same split under two names, no fixed intercept, 3 diagonal
  effects ML, profile with a 3x3 term) block against dense within 1e-13. Applied: the test walk now covers the union of keys. Not
  applied (noted): block builds every R_ij also for ML and in every Hessian (wasted work; SLOW_BLOCK omits it, conservative at p = 27);
  `mixed.evaluate` output fields differ by path (S, Pm dense; Sb, Pb, Sxx, krP, krQ block); `krLimit` counts all levels on both paths.
- Timing, block against dense (cloud container, Node 22, one fit, 8 rows per level, fixed seed; `test/bench-block.mjs`):

  | levels | rows | intercepts: block | dense | intercepts and slopes: block | dense |
  |---|---|---|---|---|---|
  | 100 | 800 | 0.05 s | 0.17 s | 0.07 s | 2.4 s |
  | 250 | 2,000 | 0.11 s | 1.1 s | 0.16 s | 16 s |
  | 500 | 4,000 | 0.21 s | 7.2 s | 0.54 s | 109 s |
  | 2,000 | 16,000 | 1.8 s | fails (a); about 35 min (estimate) | 2.4 s | fails (a); about 5 h (estimate) |
  | 5,000 | 40,000 | 2.2 s | not run | 4.2 s | not run |

  (a) Measured: the dense path cannot fit above 1,448 random columns: the linalg module caps a matrix at 2^21 elements, `chol`
  catches the throw and the fit says `no-convergence` after 1 s (pre-existing; open point below). Estimates: mean time per evaluation at 500 levels x (q ratio)^3 x the block fit's evaluation count. Per evaluation the block path is
  linear (2.5, 8.6, 18.7 ms at 500, 2,000, 5,000 levels, intercepts); totals vary with the optimiser's evaluation count (39 to 243).
- Review (Opus, one round): PASS; 184 values on six data sets of its own within 1e-5 of R; three polish points applied (duplicate term refused, `criterion` and `conservative` fields).
## Choices (reason)
- Optimiser (two advisers, one round, agreed): profile sigma out, bounded BFGS over the relative factor from three starts, then Newton polish with the exact
  Hessian; the zero candidate always tried. The specification's "Brent for one ratio" is not a separate path (one code path; same optimum to 1e-10).
- Intervals (two advisers, agreed): profile the REML criterion for a REML fit (matches the reported estimates), not an ML refit as lme4 does.
- Random slopes are built now (catalogue step 9, rows 7.7); TA-E-6's text still says "wait for 1.x": the specification needs that line updated.
- Several-df Satterthwaite: rows made orthonormal first, since Fai-Cornelius depends on the basis. Agrees with lmerTest `contestMD` and pbkrtest
  `SATmodcomp`; lmerTest's `anova` table uses another basis and gave 6.005 against 5.990 in the crossed case.
- Satterthwaite uses the observed Hessian in (Cholesky factor, sigma), which gives lmerTest's residual df (22) at a zero variance.
## Not done, not checked
- `krLimit` measured (cloud container, Node 22; full table in `tally/docs/log.md`, 19 November): Kenward-Roger is never the slow part.
  mixed: KR pieces 1 to 39 ms against fits of 0.03 to 6 s (n 200 to 3,200, 25 to 400 levels; under 1%); the dense q-by-q fit is the
  limit (400 levels: 4 to 6 s). Repeated: KR 3 to 518 ms against fits of 0.04 to 6.4 s (unstructured, 4 to 12 visits, 100 to 1,000
  subjects, few gaps; under 10%). With 20% intermittent gaps (visit as a factor, p = 2T): unstructured 0.2 to 0.3 s at 6 visits,
  1.2 to 1.5 s at 8, 8 s (300 subjects) and 11 to 13 s (1,000 subjects, 182 to 198 visit patterns) at 10, KR 239 ms of the 11 s;
  AR(1) under 1.6 s. Decision: no default `krLimit` (falling back to Satterthwaite saves almost nothing); the option stays in mixed for
  a caller who wants it; the size warning is built (`fit.size`, above). A natural Kenward-Roger failure is not in the tests (only the forced one, mixed).
- Weights, offsets, intervals for correlations, REML AIC, SAS `DDFM=KR` numbers. Repeated: random terms together with a pattern (nlme lme with
  corAR1: not built, needs the random part inside each subject's V; next block), ARMA(1,1), factor-analytic, jackknife SE, weights in the
  sandwich, the 7.18 fallback ladder (unsourced), fits with every visit correlation at 0.9999 or more (unstructured and heterogeneous
  Toeplitz stop with `no-convergence` where mmrm converges; AR(1) and Toeplitz at 0.999999 say `boundary`), whether SAS DDFM=KR uses observed or expected information (not checked: no SAS), missing responses inside fit (the caller drops them). Dense q-by-q algebra: now only below 200 random columns or when forced.
- The report wording, the unit-summary rule beside a zero variance and the session tester's REPLACES and SENSITIVITY routes are the results layer's job.
- Supernodal Hessian is O(q^2) per evaluation (one solve and O(q) work per random column; about 10 per fit): nested 50 / 20 / 5
  (q 6,050) takes 96 s, almost all of it there. A level-by-level Hessian for nested designs (or a sparse T from the selected inverse)
  would cut it; a nested design with q near 1e5 would pass the 2^24 cap and run for hours with only `slow` set.
- Fixed on mixed-8 (was open from mixed-7, slopes on x + 1000): cause was conditioning, not the model. The optimiser and
  the KR pieces worked on raw columns, so with a slope column near 1000 the BFGS stage stopped early (unstructured: Newton
  then ended with gradient 7e-3, which gave KR SEs 1e-3 off; diagonal: stopped at the slope variance 0, 149.637).
  Now fit() builds a second copy on standardised columns (build `standardise`): each random slope beside its term's
  intercept becomes (x - mean) / SD (exact: Sigma = Ainv Sigma* Ainv'), without one x / RMS (only scaling is exact
  for a diagonal or slope-only term); each fixed column beside a column of ones likewise (beta = T beta*, covariances
  T C T', REML criterion + 2 sum log d, test rows L T). Fit, KR, Satterthwaite and BLUPs run there and are mapped back;
  identification, evaluate() and profile() keep the caller's columns. Tests: shift.test.mjs, shifts 0, 1e3, 1e5, 1e7.
- Not done (mixed-8): diagonal intercept + slope at a shift of 1e5 or more. x / RMS then varies by 3e-5 or less, so
  the two variances are separated only below double precision: the same point evaluated in two parametrisations
  differs by 3e-4 (1e5) and 2 (1e7) criterion units, and lme4's two starts disagree too. Exact centring would need
  the diagonal pair carried as one constrained 2 x 2 block (Sigma* = A diag(s0, s1) A'). Unstructured is exact at
  every shift. profile() runs on the standardised columns where its target is one parameter there (residual, slopes,
  any effect of a term without centring; tested invariant at 1e-6 over the shifts); the intercept of a term with
  centred slopes was profiled on the caller's columns until 25 Nov 2026 (wrong: see "Profile of a centred intercept"
  below) and still carries `caution: 'covariate-far-from-zero'` when |mean| > 1e3 SD.
  Not checked: Satterthwaite df at a zero intercept variance with centred slopes (the active bound moves to another
  factor entry, so the pseudo-inverse Hessian differs; lmerTest on raw x is parametrisation-dependent there too);
  `singular` and `theta` follow lme4 on the caller's columns, so un_1e5 reports singular while un_0 does not.
- Cancellation in Z'V^-1 Z when a variance is over about 1e8 times the residual; not run in a browser, WebKit or Tauri.
## Calls the results module needs (results/ is not written here)
- MMRM (7.18): `rep.fit({ response, terms: [arm, visit, 'arm:visit', baseline], repeated: { subject, time: visit, structure:
  'unstructured', levels }, }, rows)` on rows with a response; the plan fixes the structure. If `ok: false` with `no-convergence` or
  `boundary`, the sealed ladder (once sourced) refits with the next structure and the report names it. Then `rep.test(fit, rows)` for
  the treatment difference at the last visit (one row of weights), `rep.anova(fit)` for terms; `fit.tests[j]` already holds estimate,
  adjusted SE, df, P and 95% limits; `fit.covariance` and `fit.corr` for the covariance table; `method` and `fallback` printed.
- Model comparison of patterns is not offered (structure fixed in the plan, row 7.8); ML fits (`method: 'ML'`) give `aic`, `bic` only.
## Rounding floor of the criterion (2026-11-19, mixed-4 fix)
- The criterion carries rounding of about 1e-12 relative (cross-products scaled by 1/sigma^2; worst on logs). The
  optimiser therefore (a) takes a Newton step that halves the free gradient and rises by at most 1e-11 relative,
  (b) treats a free SD below 1e-7 sigma as zero when a profile nudges starts off the boundary, and (c) refuses a
  value with y'Py not positive (sigma at its floor). Without these the stop depended on the order of sums (block
  or dense) and the last bit of Math.log (Node or Chromium). Tests: `test/block-regress.test.mjs`.
## Profile of a centred intercept (2026-11-25, job profile-rewrite)
- Fault (review of mixed-offset, row 9; on main d3db5c8f5): for a random intercept beside a random slope whose covariate
  is centred for the fit, `profile()` refitted on the caller's columns and used every inner fit, settled or not. The SD
  was right; the upper limit was up to 8.8% low against R (covariate + 20, REML: 14.11 for 15.47) and moved by up to
  9.6% with y x 7. Lower limits were right but one (2.4e-5).
- Method now. Profile-likelihood limits do not depend on how the model is parametrised, so a function of the parameters
  is profiled by making it one coordinate and holding it while the rest are refitted (Pawitan 2001, In All Likelihood,
  on the invariance of likelihood intervals; Venzon and Moolgavkar 1988, Appl Stat 37:87, the constrained refit; Bates,
  Maechler, Bolker and Walker 2015, J Stat Softw 67(1), the profile of variance parameters on the SD scale; Pinheiro and
  Bates 2000). On the fitted columns the caller's intercept is a'u*, a = (1, -c_e / d_e). `turned()` turns the term's
  effects by an orthogonal Q with first column a / |a| (Householder): the columns Z*Q are as well conditioned as the
  fitted ones, the criterion is the same, and the SD of the intercept is |a| times the first diagonal of the factor of
  Cov(Q'u*). Holding that entry is exactly the constraint a'Sigma*a = s^2. `settled()`: an inner fit is a point of the
  profile only if the Newton step would lower the criterion by at most 1e-9 (or the free gradient is zero to rounding
  where the Hessian is not positive definite); otherwise one retry from the estimate, then no point. A limit that
  cannot be found from settled fits is NaN with `lowerNotFound` or `upperNotFound`: never a doubtful number.
- References (tally/docs/jobs/profile-rewrite/): `make-profile-refs.R` -> `profile-refs.json` (R 4.3.3, lme4 1.1-35.1;
  command inside): three data sets (slopes; shift; covariate, unbalanced), covariate moved by 0, 20, 100, 1000. `dense`:
  a constrained profile coded in R with dense matrices and another parametrisation (the constraint removed by an
  angle), ML and REML. `lme4`: `confint(profile)`, which profiles the ML deviance for a REML fit too, and fails itself
  at + 100 (REML fit) and + 1000. `make-pins.mjs` -> `profile-pins.json`: rows of main that must not move.
- Checked (`test/profile-centred.test.mjs`, 11 tests): against dense R 8.8e-8 (ML), 1.1e-7 (REML) [before 7.3e-2,
  8.8e-2]; against lme4 ML 5e-4, one value 2.5e-3 where lme4's own two runs disagree by as much; y x 3, x 7, x 1e100
  at day + 0 to 1000: 1.4e-13 [before 1.2e-2 ML, 9.6e-2 REML]; + 1e5 and + 1e7 steady, limit / shift tends to the
  slope's limit; slope, residual and intercept-only rows unchanged at 1e-8; two random slopes against the same model
  written with a column of ones. Time for the 8 demonstration profiles: 2.2 s on main, 0.48 s now.
- Still doubtful or not done: (1) `caution`, `limitsCaution` and the withholding in results/ are untouched: giving the
  limits back is a second job, after review. (2) The review's lme4 figures for ML at + 20 (3.65883 to 12.69760) were
  not reproduced: lme4 here gives 4.41688 to 13.20199, the dense profile 4.41660 to 13.20206. (3) The dense reference
  was written in this job; the outside tool (lme4) confirms ML only, to 3 or 4 digits, and not at + 1000. (4) An inner
  problem can have two minima (seen: ML, two slopes, z variance at zero; the two routes differ by 0.2% in a lower
  limit near zero): the profile takes the warm start and one retry only, not several starts. (5) `settled()` guards
  the centred intercept only; the other rows use inner fits as before. (6) Two random slopes have no R reference.
  (7) Not run in a browser.
## Profile limits at the boundary (2026-11-25, job profile-rewrite, fix round; replaces items 4 and 5 just above)
- Faults (tally/docs/jobs/profile-rewrite/REVIEW.md 4a, 4b, 4c; all rare, all on fits with a variance at 0 or a
  correlation at +1 or -1, or close to one). 4a: an inner fit of the profile can have several minima (the correlation
  near +1, near -1, the edges); `rise()` took the one the warm start fell into: a limit too narrow with no flag
  (sim9, ML: upper 1.20619 for 1.32590; the same model with a column of ones 12.31117 for 12.63028; a slope 0.544634
  for 0.545223; and, found in this round, the slope of an ordinary fit, F_rhoMinus ML: 0.81982 for 0.82676, on main
  too). 4b: a right limit was withheld (H_int0, REML: `upperNotFound` for 0.78657723). 4c: an estimate of 1e-37 was
  not taken as zero and the search for the upper limit, multiplying up from it, never arrived: Infinity with
  `upperUnbounded` for 1.18448 (on main too; 7 of the 13 boundary data sets, intercept and slope rows).
- Now, for every row but the residual. (1) An SD estimate below 1e-7 sigma is zero (the rule `optimise` already
  uses): reported as 0, lower limit 0 with `lowerAtZero`, upper limit searched from 0.05 sigma. (2) Every point of
  the profile is fitted from the last point and again with the signs of the target's correlations turned (the first
  column of the term's factor); the lowest settled fit is the profile, which is its definition: the minimum over
  the other parameters (Pawitan 2001; Venzon and Moolgavkar 1988). If no fit settled, or one that did
  not settle lies lower than the best that did, four more starts follow: the two edges (correlation exactly +1 and
  -1) and the two from the estimate. If the lowest fit found is still not a settled one the point is not given, and
  the limit that needed it is NaN with `lowerNotFound` or `upperNotFound`, now on slope rows too. (3) Each inner fit
  is taken to the boundary where it belongs: a free SD that ends below 1e-7 sigma is put at 0 and the rest refitted;
  an SD at 0 where the criterion curves downwards is moved off; a stalled fit is restarted while that helps.
- What "settled" means at a boundary. The inner problem is a minimisation with bounds (SDs >= 0), so a minimum is
  judged by the Karush-Kuhn-Tucker conditions for bounds (Nocedal and Wright 2006, Numerical Optimization, 2nd ed.,
  theorems 12.1 and 12.6, section 16.7): a parameter on its bound needs a gradient that does not point inside, and
  is then left out of the test; on the free parameters the Newton decrement (half g'H^-1 g) is at most 1e-9 with the
  reduced Hessian positive definite, or the gradient is zero to rounding where it is not. A variance at 0, and a
  correlation at +1 or -1 (the last diagonal of the factor at 0), are such minima and legitimate estimates, not
  failures (Bates, Maechler, Bolker and Walker 2015, J Stat Softw 67(1), on the bounded factor and
  singular fits; Self and Liang 1987, JASA 82:605, on estimates at the boundary). "On the bound" means below 1e-7
  sigma: the criterion is even in the last diagonal, so its gradient vanishes at 0 and a point a hair inside can
  have neither a small gradient nor a positive definite Hessian; that is what withheld the limit in 4b.
- Not changed: the cut-off (chi-square, 1 df, as lme4's profile; at a boundary the true reference distribution is
  a mixture and this cut-off is on the wide side, Self and Liang 1987), `caution`, `limitsCaution`, the withholding
  in results/, and the residual row (one warm start, as before).
- References (tally/docs/jobs/profile-rewrite/): `make-boundary-data.mjs` -> `boundary-data.json` (13 sets: the
  reviewer's simulated sets regenerated from its seed, G_none, H_int0), `boundary-data-fresh.json` (the reviewer's
  fresh sets A to F), `boundary-review-refs.json` (the reviewer's own dense numbers). `make-boundary-refs.R` (R 4.3.3,
  lme4 1.1-35.1) -> `boundary-refs.json`, `boundary-refs-fresh.json`: a dense profile coded in R (the other SD on a
  log scale, the correlation by tanh, many starts, and the three boundary fits always fitted on their own and
  compared), ML and REML; it equals the reviewer's dense profile to 1e-7. lme4's `confint` runs without a warning
  on 8 of the 38 ML fits only and is wrong where it warns (G_none: 0.41479 for 1.18448): compared where clean.
  `make-boundary-pins.mjs` -> `boundary-pins.json`: the rows before the fix.
- Checked (`test/profile-boundary.test.mjs`, 21 tests; 13 of the first 15 and 5 of the last 6 fail on the code
  before the fix): intercept and slope limits of all 19 sets, + 0 and + 20, ML and REML, both ways of writing the
  model, equal the dense profile at 1e-6; none withheld, none infinite; the two ways agree at 1e-7; lme4 where clean
  at 2e-3; y x 3 and y x 7 move no limit (1e-6) and no flag; the covariate + 20 and + 100 moves no slope or residual
  limit; residual rows, intercept-only models and the slope rows that were right are where they were (1e-8; 280
  rows). Also run, not a test: all 54 simulated sets of the reviewer, 216 fits: the two ways agree at 1e-7, nothing
  withheld or infinite. Time for the 8 demonstration profiles: 0.54 s before the fix, 1.4 s now (main 2.2 s);
  the zero-variance fits that took 5 to 23 s take under 1 s.
- Still doubtful or not done. (1) NEW FAULT, not fixed (outside this round), also before the fix and on main: the
  residual row's lower limit on a fit with every variance at zero can sit in a local minimum and moves with the
  unit of y: sim10 REML gives 0.880479, the dense profile in R 0.879022 (0.17% narrow; y x 3 gives the right one);
  sim1 REML is right at y x 1 (0.734713) and 1.1% narrow at y x 3 (0.743132). The same remedy (more than one start)
  would apply; the invariance test leaves those two residual rows out and says so. (2) Two starts and four in
  reserve are evidence, not proof, that the lowest minimum is found: no global search is made. (3) Terms with three
  or more effects turn all the target's correlations at once; only the 2 x 2 case has a reference. (4) The
  stop-gap (`caution`, `limitsCaution`, the withholding) is untouched: a second look decides.
## Profile limits of the residual row (2026-11-25, job residual-limits; closes item (1) of "Still doubtful" just above)
- Was (second look F1, `tally/docs/jobs/profile-rewrite/REVIEW-second-look.md`; on main too): the residual row took each
  inner fit from one warm start. With the residual SD held away from its estimate the variance it cannot hold goes to
  the random effects, and a term with two effects can take it with the correlation near +1 or near -1: two minima. The
  limit was whichever the start fell into: up to 1.15% too narrow, different for y x 3 or for the model written with a
  column of ones, and no flag. Wider than first noted: not only fits with every variance at zero and not only the lower
  limit (11 of 182 referenced limits; 13 of 38 fits moved with the unit or the way of writing; sim22 upper 1.2%).
- Now the residual row is profiled as the others are: only settled inner fits count (`settled`, the conditions for a
  minimum with bounds), each fit is taken to the boundary where it belongs (`inner`), and every point is fitted from
  the last point and again with the correlation signs of each term of two or more effects turned, one term at a time.
  Where a start has no sign to turn (correlations exactly zero, as on a fit with every variance at zero, where turning
  changes nothing) two signed starts stand in: the zero SDs moved off zero and each later effect put wholly on the
  first, once with + and once with -. If the lowest fit found is not a settled one, the same from the estimate, then
  the two edges, follow. The lowest settled fit is the profile (its definition: the minimum over the other parameters;
  Pawitan 2001; Venzon and Moolgavkar 1988). If none settles the limit is NaN with `lowerNotFound` or `upperNotFound`,
  which the residual row could not carry before; `results/mixed.mjs` now gives such a row, and any row with a NaN
  limit, `limits: null` with reason `limit_not_found` (`limit_outside_number_range` for `outsideNumberRange`): F2.
- Tried and not kept: the estimate start at every point as well (the review's wording). Same limits on every test and
  twice the time (266 profiles: 121 s for 78 s); it stays in reserve, as for the other rows.
- References (`tally/docs/jobs/residual-limits/`): `residual-refs.json` from `make-residual-refs.mjs`: the second
  reviewer's independent dense profile (`profile-rewrite/second-look/ref2.mjs`: its own likelihood and Nelder-Mead from
  many starts, no Tally code; it reproduces the dense R profile of the first review), 25 data sets, 49 fits; R is not
  installed here, so no fresh lme4 run.
- Checked (`test/profile-residual.test.mjs`, 11 tests, 10 fail on the code before; `results/test/mixed-limits-withheld
  .test.mjs`, 8 tests, 7 fail before): the review's six inputs; 182 residual limits (13 simulated sets, 12 own sets,
  3 sets of larvae in cages; ML and REML; both ways of writing) equal the reference at 1e-6, none flagged; y x 1000,
  y x 0.003 and the column of ones move no residual limit on 19 sets (1e-6); the two rows the older invariance test
  leaves out (sim1 REML, sim10 REML, y x 3 and x 7, + 0 and + 20); cages: n 40, 8 cages, 6 df. Also run, not a test:
  the reviewer's 54 simulated sets, 108 fits x 7 variants: no residual limit moves (1e-6), none withheld.
- Time: 266 profiles of one-slope fits 59.9 s before, 77.7 s now (0.23 to 0.29 s each; slowest 1.8 to 3.2 s); 36
  profiles of two-slope fits 63.4 s before, 71.4 s now (slowest 9.3 to 9.7 s; their residual limits did not move).
- Still doubtful or not done. (1) `test/profile-boundary.test.mjs`, "no drift", pins sim10 REML residual `sdLower` at
  the faulty 0.8804785285 (`boundary-pins.json`, + 0 and + 20; reference 0.8790215820) and fails on those two lines
  since this fix. A test changes only on Daniel's words: left as it is and reported. (2) Several starts are evidence,
  not proof, of the lowest minimum: no global search. (3) Terms of three or more effects: all the signs of the first
  column are turned at once; invariance only, no true reference. (4) More than one random-slope term, levels other
  than 0.95 and the browser are not checked. (5) No input is known that makes the engine set `lowerNotFound` or
  `upperNotFound`: the F2 test marks the engine's rows by hand. (6) The stop-gap (`caution`, `limitsCaution`, the
  withholding) is untouched.
## Next, in order
1. Wrappers in `results/`: MMRM; nested and split-plot routes, blocks and Latin squares as random, variance components and ICC with intervals, gauge R&R.
2. GLMM (TA-E-10) on this fit. 3. Random terms with a residual pattern (lme with correlation). 4. Faster supernodal Hessian
(above). 5. Times on the reference PC (expected slower than the cloud figures above).

## engine-fix-2 (29 Nov 2026)
- Satterthwaite F test with several numerator df (Fai and Cornelius): the rows of the hypothesis are made orthonormal on the caller's coefficients (before: on the internal, rescaled columns, so the df depended on the column scaling). The result equals `lmerTest::contestMD` on unit rows (1e-6; `test/engine-fix-2.test.mjs`, `test/engine-fix-2-satterthwaite.R`) and is the same for every set of rows that states the hypothesis. **Deliberate convention (round 1, 29 Nov 2026):** the denominator df is Fai and Cornelius on orthonormal rows, which is `lmerTest::contestMD` given orthonormal rows (41.8929 in the test's case 2). lmerTest's `anova()` hands contestMD its own raw, non-orthonormal rows (`show_tests`) and so gives 41.6441 there; that value changes with the rows chosen and is not reproduced. The result says so: `dfConvention: 'fai_cornelius_orthonormal_rows'` on every Satterthwaite test with several rows (`mixed.test`, `mixed.anova`).
