# Staging: requirements for the built ranks, resampling, multivariate and QC blocks (19 November 2026)

Written for the statistics manager to merge into `docs/projects/tally-v1/MASTER_SPEC.md`, one requirement at a time. Format as in section 4: id, priority, status, title, text, then "Given / When / Then" lines with the check named. **Ids are provisional** (`-R<n>` suffix): the manager gives the real number in each group. Status `Proposal`, 19 November 2026. Only behaviour the code and its tests already have is written here. Source for the build: `tally/engine/{ranks,resampling,multivariate,qc}/NOTES.md`; decisions: `pipeline/tally-v1/QUESTIONS.md` (dated entries named below).

Read for this file (passages only): MASTER_SPEC TA-G1-1, -2, -3, -8, TA-G2-2, TA-G7-1, TA-G7-4, TA-G9-10, TA-G10-1, -3, TA-G11-3, TA-G13 titles, TA-G14-1 to -11, TA-E-8; the four NOTES files and `qc/REFERENCES.md`; the test names of the four `test/` folders; the stored cases `ranks/test/{reference,r_reference}.json`, `multivariate/test/{refs,r_check}.json`, `qc/test/refs-qc-3.json`; QUESTIONS 2026-11-18 (Lenth, Mann-Whitney, kappa) and 2026-11-19 (LDA axes); `tally/docs/log.md` 2026-11-18 (lack-of-fit).

## A. Rank and exact tests (`tally/engine/ranks/`)

**TA-G1-R1 (M) `Proposal` One rule for the two-sided P of every rank test.** The two-sided P of Mann-Whitney, signed-rank, Jonckheere, Page and the Cochran-Armitage exact test is twice the smaller one-sided P, capped at 1, on the exact, the permutation and the Monte Carlo path alike (never the absolute-deviation rule of `coin`). Exact tests on tables (TA-G10-R6) keep Fisher's "as or less likely" rule, named there; the Mantel-Haenszel exact test returns both and prints the doubled P (TA-G7-R2). Source: QUESTIONS 2026-11-18 "Mann-Whitney two-sided rule with ties" (two rounds, both agents for doubling). Extends TA-G1-1 and TA-G1-2, whose "exact or normal with ties" says nothing about the two-sided rule.
- Given `mw.ties.1` (x 1, 2, 2, 5; y 2, 3, 6, 7, 8), When Mann-Whitney runs exactly, Then U 3, one-sided P 0.0555556 and 0.968254, two-sided P 0.111111 (R `exactRankTests::wilcox.exact`, 1e-10). Check: ranks test `mw.ties.1`; deliberate-error test `the absolute-deviation two-sided rule differs from the doubling rule`; the 1,994 tied cases against R 4.6.2 are in the QUESTIONS entry.

**TA-G1-R2 (M) `Proposal` Size ladder for exact rank tests, with ties and zeros.** Exact distribution with ties (ranks doubled to whole numbers) up to 2e8 operations; beyond that, Monte Carlo with P = (hits + 1)/(B + 1), its standard error and a 99% Wilson interval, the seed and B printed (TA-E-8); beyond that the normal approximation with tie and continuity corrections. `method: "exact"` on too large an input is refused with a code, never run for minutes. The signed-rank test drops zero differences (Wilcoxon's rule, as R and SciPy; Pratt's rule is not offered). The method used is named in the report. Extends TA-G1-1, TA-G1-2.
- Given `sr.zeros.2` and `sr.ties.1`, When run, Then exact P to 1e-12 against brute force on every sign pattern. Given a very large input, When run, Then a large-sample result or a refusal comes back within seconds. Check: ranks tests `size guards`, `very large input returns the large-sample result or refuses, quickly`, `Monte Carlo: the stated 99% interval covers the exact P`. Note: SciPy `wilcoxon(method="exact")` uses the untied distribution on tied data, so tied cases are checked by brute force only, named.

**TA-G1-R3 (M) `Proposal` Jonckheere-Terpstra trend test for ordered groups.** For three or more groups in a declared order: exact only without ties; with ties, Monte Carlo (seeded) or the tie-corrected normal approximation, named. Offered beside Kruskal-Wallis only when the plan declares the order of the groups. Extends TA-G1-3.
- Given `jt.3g` (groups of 3, 4 and 3), When exact, Then statistic 31, one-sided P 0.00190476, two-sided 0.00380952 (R `clinfun::jonckheere.test`, 1e-9). Given `jt.ties.enum`, When Monte Carlo with B = 200,000, Then P within 5 standard errors of the full enumeration (0.0214286). Check: ranks tests `jt.brute.*`, `jt.ties.*`, `jt.3g`, `jt.ties.enum`.

**TA-G2-R4 (M) `Proposal` Page's trend test and Kendall's W.** Page's L for ordered conditions in a block design (exact permutation of within-block ranks; normal with ties), and Kendall's coefficient of concordance W = chi-squared / (n(k - 1)) with the tie-corrected Friedman chi-squared. Extends TA-G2-2 (Friedman).
- Given `page.noties` (4 blocks, 3 conditions), Then L 55, two-sided P 0.0138889 (exact enumeration in base R, 1e-9). Given `kendallW.1` (6 raters, 4 items), Then W 0.1, chi-squared 1.8, P 0.614935 (SciPy `friedmanchisquare`, 1e-10). Check: ranks tests `page.*`, `kendallW.*`.

**TA-G7-R1 (M) `Proposal` Cochran-Armitage trend in proportions.** Doses or ordered groups with scores: chi-squared with the binomial variance (as R `prop.trend.test`), the normal P, and the exact conditional test (whole-number scores only). Extends TA-G7-1.
- Given `ca.1` (events 2, 5, 9 of 20, 20, 20; scores 0, 1, 2), Then chi-squared 6.264205, z 2.502839, normal P 0.0123201, exact two-sided P 0.0194781 (SciPy `pearsonr` on unit records; brute force over the multivariate hypergeometric, 1e-10). Check: ranks tests `ca.1` to `ca.4`.

**TA-G7-R2 (M) `Proposal` Mantel-Haenszel for 2 x 2 x K tables, and exact Hardy-Weinberg.** Mantel-Haenszel chi-squared (with continuity correction, and without), pooled odds ratio with the Robins-Breslow-Greenland interval, and the exact conditional test with its conditional estimate and exact interval; both the "as or less likely" and the doubled P are returned and the report names which it prints (doubled, as TA-G1-R1). Hardy-Weinberg exact test for two alleles with the mid-P beside the P (Wigginton, Cutler and Abecasis 2005). Extends TA-G7-1.
- Given `cmh.2strata`, Then chi-squared 2.078446, P 0.149392, odds ratio 6.155556, exact doubled P 0.139028, conditional estimate 5.065334 with interval 0.677317 to 48.7163 (R `mantelhaen.test`, 1e-6). Given `hw.deficit` (30, 8, 22), Then P 5.74847e-9 and mid-P 3.09905e-9 (R `HardyWeinberg::HWExact`, 1e-9). Check: ranks tests `cmh.*`, `hwe.*`.

**TA-G10-R6 (M) `Proposal` Exact test for r x c tables.** Freeman-Halton exact P with Fisher's "as or less likely" rule (relative allowance 1e-7); a work budget of 5e7, then seeded Monte Carlo (TA-E-8); a table too large for both is refused with a code and the chi-squared route is offered. The result does not depend on row or column order or on transposing. Extends TA-G10-3 (which sets the switch by 2 s; the engine sets it by work done, so the same table gives the same method on every machine: the manager decides which wording stays).
- Given `rc.3x2` (3, 1 / 1, 4 / 2, 2), Then P 0.324009 (R `fisher.test`, 1e-9). Given the same table transposed and with rows permuted, Then the same P. Check: ranks tests `rc.*`, `r x c: the answer does not depend on the order`, `closing whole branches by the bounds gives the same P as visiting every table`.

## B. Resampling (`tally/engine/resampling/`)

**TA-E-R8 (M) `Proposal` The seeded generator.** xoshiro128** with SplitMix32 seeding, a whole-number seed from 0 to 2^32 - 1, independent streams by 2^64 jumps, 32-bit integer arithmetic only, so Node, Chromium, WebKit and Tauri give identical numbers; a bad seed is refused. Extends TA-E-8.
- Given the published xoshiro128** outputs from states 1, 2, 3, 4, and SplitMix32 for four seeds (Python), Then equal exactly; given the jump, Then it equals 2^64 steps; given stored case `G8.sem.1`, Then its first 10, last 10 and sum. Check: resampling tests `rng.*`; `test/browser-check.mjs` (6,106 numbers identical in Node and Chromium).

**TA-E-R9 (M) `Proposal` Bootstrap intervals and refusals.** Percentile, basic, studentised and BCa (jackknife acceleration; delete-one-cluster with clusters; the stratified acceleration formula with strata); resampling within strata and whole clusters. Where an interval cannot be formed the engine returns a reason code and no number: nonfinite-estimate, nonfinite-resamples, constant-resamples, no-variance, zero-variance-resample, all-on-one-side, acceleration-too-large, jackknife-failed; `extreme: true` when a limit is the smallest or largest resample (the report says B is too small). A non-finite resample refuses every interval; none are dropped. Extends TA-E-8, TA-G8-5.
- Given `boot.mean.1` and `boot.cor.1` with R's own resamples fed in, Then all four types at 90, 95 and 99% match R `boot.ci` to 1e-9; given `boot.strata.equal` and `boot.cluster.1`, the same; given own seeded draws (B = 10,000), Then the SE and percentile limits lie within 4 Monte Carlo SE of R's 199,999-resample run and the same seed repeats exactly. Check: resampling tests `bootstrap.test.mjs`. Not checked, label on screen: BCa with unequal strata has no R reference (R uses the one-sample acceleration); the studentised interval is checked on one case.

**TA-E-R10 (M) `Proposal` Permutation tests.** Two-sample (any of three alternatives, any statistic) and paired sign-flip; exact up to 1,000,000 rearrangements (sign flips: up to 19 pairs, since 2^20 exceeds the limit; 30 is only the bit-mask ceiling), else Monte Carlo with P = (count + 1)/(draws + 1), `mcSe` and a 99% interval; observed data count as one rearrangement; ties in the statistic count as extreme, with a rounding bound on centred data. Extends TA-G1-1, TA-E-8.
- Given `perm.two.1` (1,716 relabellings) and `perm.sign.1` (1,024 sign patterns with a zero and a tie), Then exact counts equal R `combn` and `expand.grid`; given a Monte Carlo run, Then P within 4 `mcSe` of the exact P. Check: resampling tests `permutation.test.mjs`.

**TA-E-R11 (M) `Proposal` Simulation-based power.** A runner that draws data from a stated generator, applies the planned analysis and reports power, its Monte Carlo SE, a Wilson interval, the number of simulations, failed analyses (counted, never counted as rejections), the stopping rule used and the seed. Stopping at a target SE uses (rejections + 2)/(N + 4), so a rate of 0 or 1 never stops early; a power for the report is published from a fixed N, as sequential stopping leans. Extends TA-G7-4.
- Given a two-sample t design, Then the simulated power lies within 4 Monte Carlo SE of the noncentral-t power in 3 designs, and at d = 0 the rejection rate equals alpha; given a one-way ANOVA, the same against noncentral F. Check: resampling tests `power.test.mjs` (deliberate errors: wrong effect, halved P, wrong alpha, wrong scale all caught).

**TA-G13-R6 (S) `Proposal` Block bootstrap for series.** Moving and circular blocks with a block length given by the plan; percentile and basic intervals only; at l = 1 the ordinary bootstrap. Not offered: automatic block length, stationary bootstrap, BCa for series (see section F). Extends TA-G13 (series).
- Given n = k l, Then the mean and variance of the resampling distribution equal the exact values (2 types, 3 lengths, 40,000 resamples); given positively correlated data, Then the SE exceeds that at l = 1. Check: resampling tests `blockbootstrap.test.mjs`.

**TA-G9-R11 (M) `Proposal` What the robust-SE hook returns for few clusters.** With fewer than 50 clusters each tested coefficient carries `bootstrap` { p, mcSe, lower, upper, seed, draws, enumerated, warning }; the Wald P and interval stay as they were and the report prints the bootstrap ones when due; the seed is null when all draws were enumerated (12 or 13 clusters); the wild-bootstrap P counts strictly greater and is symmetric two-tailed (as `fwildclusterboot::boottest`, matching TA-G9-10), unlike the permutation P; with fewer than 5 clusters no P is given (TA-G9-10 wording kept). Extends TA-G9-10; does not change it.
- Given 12 clusters, Then rows carry the bootstrap P and interval and a null seed; given 20 clusters, Then the seed and draws are reported; given 50 or more clusters, no clusters, or no engine, Then not due. Check: resampling tests `robust-hook.test.mjs`, `wildcluster.test.mjs` (`G9.wcb.1`, `G9.wcb.12enum.1`, `G9.wcb.2` and its 60,466,176-vector enumeration with `SLOW=1`).

## C. Multivariate (`tally/engine/multivariate/`)

**TA-G11-R5 (M) `Proposal` Hotelling's T-squared.** One-sample and two-sample (pooled covariance) with the F form, df and P; with one response it equals the t test squared. Extends TA-G11-3 (ordination only) as the first multivariate group test.
- Given `hotelling.two.1`, Then F 1.306678 on 3 and 30 df, P 0.290445 (R `ICSNP::HotellingsT2`, 1e-9); `MV.hotelling.one` and `.two` against statsmodels `test_mvmean` and `test_mvmean_2indep` (1e-10). Check: multivariate tests `MV.hotelling.*`, `hotelling.*`, `Hotelling with one column is the t test squared`.

**TA-G11-R6 (M) `Proposal` MANOVA.** Wilks, Pillai, Roy and Hotelling-Lawley (default: Pillai and Samson's F, as R and the textbooks; the McKeon form on request, as SAS and statsmodels), type 2 by default (reductions in the residual SSCP; the same default as the linear model, TA-E-3), type 1 and type 3 on request, named. Roy's F is an upper bound when s > 1 and is labelled `bound: "upper"`. A term that loses df (empty cell, aliased column) is flagged `reduced`. With two groups all four equal the Hotelling test; with one response it is the univariate F. Not offered: weights, repeated-measures MANOVA (section F).
- Given `manova.oneway.s3` (3 groups, 3 responses, type 1), Then Wilks 0.552925, F 2.091829 on 9 and 68.2952 df, P 0.0420970; Pillai 0.477062, P 0.0632484; Hotelling-Lawley 0.755238, P 0.0276289; Roy 0.680138, F 6.801377 on 3 and 30, P 0.00123978 (R `manova`, 1e-8). Check: multivariate tests `R manova.*`, `MV.manova.*` (statsmodels, 1e-8), `MANOVA marks terms that lose df`.

**TA-G11-R7 (M) `Proposal` Linear discriminant analysis: which axes.** Default axes are Fisher's canonical variates with the between-group scatter weighted by group sizes, scaled a'Sa = 1 with S = W/(n - g); the priors change classification (posteriors) only. `axes: "priors"` weights the scatter by the priors, as `MASS::lda`. The report says: "Discriminant axes: canonical variates weighted by group sizes; priors affect classification only." With two groups both conventions agree. Source: QUESTIONS 2026-11-19 "two engine conventions found by the R cross-checks" (two agents, round 1). Extends TA-G11-3 (ordination).
- Given `lda.3g.proportional`, `lda.3g.equal`, `lda.2g`, Then scaling, proportion of trace and posteriors match R `MASS::lda` at the stored tolerance; given `lda.3g.priors` with the default, Then axes equal the group-size result and posteriors use the priors; with `axes: "priors"` they equal `MASS::lda` to 1e-13. Check: multivariate tests `R ... discriminant axes (default, group sizes)` and `(axes: 'priors', as MASS::lda)`; scikit-learn for `covariance: "ml"` with default priors only.

**TA-G11-R8 (S) `Proposal` PCA, classical scaling and hierarchical clustering: stated conventions.** PCA by SVD of the centred data with divisor n - 1 (as `prcomp`), k = min(n - 1, p); the sign of each axis makes its largest absolute entry positive (first on a tie) so a result never flips between runs; classical scaling keeps eigenvalues above 1e-9 of the largest and reports two goodness-of-fit values; hierarchical clustering Ward on distances is Ward.D2, with the tie rule "the pair holding the lowest-numbered observation first". Results do not change when columns are rescaled by 1e9. Limits: a matrix of at most 2^21 entries, clustering at most 2,000 objects; beyond them a refusal. Extends TA-G11-3 (PCA eigenvalues).
- Given `MV.pca.cov`, `.cor`, `.wide`, Then eigenvalues match scikit-learn and NumPy `eigh` to 1e-9 (vectors 1e-7); `MV.hclust.*` match SciPy `linkage`, `fcluster`, `cophenet` to 1e-9; `MV.cmdscale.*` match NumPy and scikit-learn. Check: multivariate tests `MV.*`, `hclust tie rule`, `results do not depend on the units of the columns`.

## D. Quality control (`tally/engine/qc/`)

**TA-G14-R12 (M) `Proposal` Constants beyond n = 25.** d2 and d3 for n = 26 to 50 are checked against mpmath (worst relative difference 1.6e-13; tolerance 1e-10); n = 51 to 200 are computed but have no second tool and are labelled "not checked against a second tool" on screen. Extends TA-G14-1 (n = 2 to 25) and `G14.constants.1`.
- Given `refs-d2d3-26-50.json`, Then every value within 1e-10. Check: qc test `d2 and d3 for n = 26 to 50 against mpmath` (needs the stored file).

**TA-G14-R13 (S) `Proposal` Short-run charts.** For products made in short runs on one chart: deviation from nominal I-MR, and Z-MR (limits 0 ± 3; MR centre d2(2), UCL d2 + 3 d3), sigma per product from MR-bar/d2 or given. Extends TA-G14-1.
- Given `shortrun` (products A and B, nominals 10.3 and 25.5), Then deviations, Z values and limits match R. Check: qc2 test `short run: deviation from nominal and Z-MR against R`, `short run: input checks`. Label: a second implementation by the same author only.

**TA-G14-R14 (S) `Proposal` Multi-vari chart statistics.** Cell statistics per level of nested factors and the range-based spread of each family, with the largest named; no variance components (Gauge R&R, TA-G14-7, is the route for those). Extends TA-G14-1.
- Given `multivari` and `multivari_rep`, Then cell means, family spreads and the largest equal R. Check: qc2 test `multi-vari against R, and a hand-worked case`.

**TA-G14-R15 (M) `Proposal` Out-of-trend checks for stability data.** (a) Regression prediction chart: fit from earlier results, prediction interval for new points; (b) time-point tolerance interval from the history by Howe's approximation of k (a closed form, called an approximation on screen; the exact factor is TA-G14-11); (c) slope chart across batches. Default levels (coverage 0.99, confidence 0.95; and 0.95 with 0.90) are labelled provisional (PhRMA source not read). Extends TA-G14-8, TA-G14-11.
- Given the NIST e-Handbook 7.2.6.3 example (coverage 0.90, confidence 0.99, N 43), Then k2 2.217. Given `oot_timepoint_0.99` (10 earlier values), Then k 4.444588, limits 96.835881 to 99.684119; `oot_regression`, `oot_slope` match R `lm`, `predict`, `qt` (1e-9). Check: qc2 tests `out of trend: ...` and `published.test.mjs` `Howe k`. Label: NIST case is the only published check.

**TA-G14-R16 (M) `Proposal` Dissolution profile comparison: f1 and f2 with their preconditions.** f1 and f2 (FDA/EMA similarity; Appendix I) are computed only when all four preconditions hold: 12 units per product, at least 3 time points, at most one time point at which both product means are at or above 85% (f2 then uses the points up to and including the first such point) (a `truncateAt85` option the plan must set, never a default), and CV limits on the early and later points. A failed check withholds f2, names the failed check(s) (`units`, `points`, `above85`, `cv`) and points to the next step (bootstrap f2 or MSD, not yet built); the unchecked value is shown as information only. Similar: f2 at least 50. Extends nothing in section 4 (no dissolution requirement exists).
- Given the Athens 2019 slide (n = 3: R 83, 85, 90; T 78, 83, 87), Then f1 3.9 and f2 71.6; given 10 hourly points, Then f1 8.7 on all points and f2 55.3 with `truncateAt85` set (8 points used; published values); given 12 identical profiles 10 points apart at 3 points, Then f2 = 50 log10(100/sqrt(101)) = 49.89; given `dissolution` (R), Then f1, f2, means and CVs to 1e-10 with and without truncation; given 11 units, Then `units` alone. Check: qc2 tests `dissolution f1 and f2 against R...`, `dissolution: each precondition refuses on its own`; `published.test.mjs`.

**TA-G14-R17 (M) `Proposal` Content uniformity: USP <905> acceptance value.** Stage 1 (10 units) and stage 2 (30 units: 10 + 20 more) acceptance value; both printed; stage 1 decides if it passes; when stage 1 fails the report says 20 more units are tested. Extends nothing in section 4.
- Given the USP FAQ example (mean 105.9, SD 5.0, n 10), Then AV 16.4, stage 1 fails and stage 2 is needed; given the case formulas of the USP table, Then AV equal; given `cu` (R), Then both stages to 1e-10. Check: qc2 test `content uniformity: both stages against R, and hand cases`; `published.test.mjs` (two tests).

**TA-G14-R18 (S) `Proposal` Proficiency-test scores.** z, z', zeta and En; z' is recommended when the uncertainty of the assigned value exceeds 0.3 of the target SD (ISO 13528 rule); the score and the rule that chose it are printed. Robust assigned values are not built. Extends nothing in section 4.
- Given `pt` and `pt_small`, Then all four scores match R and the z' rule fires at a ratio of 0.4 and not at 0.2. Not tested: the boundary at exactly 0.3. Check: qc2 test `proficiency scores against R and the z-prime rule`. Label: a second implementation by the same author; no published worked example read.

## E. Decisions recorded for built behaviour outside the four folders

**TA-G1-R5 (M) `Proposal` Lenth's pseudo standard error when the median effect is zero.** When more than half the effects are exactly zero, s0 = 1.5 median|effect| is 0 and the strict filter keeps nothing; the result is pse, me and sme = NaN with `reason: "zero-median"` and no effect flagged active, never PSE = 0 and no invented fallback. The screen says (words file): more than half the effects are exactly zero, so Lenth's error cannot be formed; check for aliased or constant columns. Source: QUESTIONS 2026-11-18 "Lenth's pseudo standard error" (Opus and Fable agreed; Lenth 1989, Dong 1993, Haaland and O'Connell 1995 give none). Extends TA-G1-8. Note: R `unrepx::PSE(c(0,0,0,1,2))` silently returns 0; Tally differs on purpose.
- Given `[0, 0, 0, 0, 1]`, When Lenth runs, Then `reason` is `zero-median`; given `C3.11.effects.1` (2^4), Then s0, PSE, df, ME, SME match the R values. Check: `tally/engine/lm/test/doe.test.mjs`.

**TA-G10-R7 (M) `Proposal` Cohen's kappa when one coder used a single category.** Kappa 0 and se and se0 exactly 0; z, P and the interval NaN, with the reason "kappa is 0 by construction; it cannot be tested and has no confidence interval"; never P = 1 and never a zero-width interval; unweighted and linear weights alike; detected from the whole-number margins, not a tolerance; both coders in the same single category stays NaN (0/0). Source: QUESTIONS 2026-11-18 "Cohen's kappa when one coder used a single category" (two agents, one round). Extends TA-G10-1.
- Given a table with one coder's whole margin in one category (k = 4, n = 5), Then kappa 0, se 0, P NaN, the reason present (statsmodels agrees on se0 0, z and P NaN). Check: `tally/tests/stats-fixes.test.mjs` `cohenKappa is defined when one coder used a single category, as statsmodels`.

## F. Built but not specifiable yet

- **Lack-of-fit zero rule in designed experiments** (`lm/doe.mjs`): pure error is exactly 0 only when each replicate group's values are identical, otherwise from deviations about the group's first value; lack-of-fit SS is zeroed only below delta^2 + 2 delta sqrt(rss), delta = 8 sqrt(n) eps ||y||. It rests on a science-review round (log 2026-11-18, round 5) and no QUESTIONS entry; the threshold is the author's. A decision record by two agents is needed first.
- **Cp interval degrees of freedom and Cpm's sigma** (`qc/capability.mjs`): Cp interval df N - 1 by default (qcc, a stored decision), `cpDf: "patnaik"` also tested; Cpm uses the within-subgroup sigma (as qcc; Montgomery uses the total). TA-G14-5 names neither. Needs a decision on the printed convention; the Cpk interval uses N, as qcc.
- **Rule outputs of `rules.mjs`** (Western Electric, Nelson, Westgard): checked on stored cases only, with no second tool (qcc covers rule 1 and runs only); TA-G14-4 exists, so nothing new is written, but the check wording there overstates.
- **Not built, so not written:** Quade, Nemenyi, ordinal association (gamma, Somers' d, tau-b), Mann-Kendall, Breslow-Day, exact Friedman, multi-allele Hardy-Weinberg; Politis-White block length, stationary bootstrap, BCa for series, bootstrap f2 (10,000 resamples), MSD; MANOVA with weights or repeated measures, Box's M, quadratic discriminant, cross-validated classification, single linkage, CA, MCA, CCA, PERMANOVA, Mantel, Procrustes, PLS; Phase II, stages, exclusions with reasons, CUSUM, EWMA, ARL, gauge R&R in `qc/`.
- **Stronger exact bounds:** r x c tables much beyond 3 x 4 with n about 50 go to Monte Carlo (Mehta and Patel bounds not built); the exact conditional odds ratio for K > 1 is checked only against the same formula coded separately.
- **R numbers owed** by the multivariate and rank modules where NOTES say none were computed (stored R cases now cover most; `coin`, `exactRankTests`, `clinfun` comparisons remain).


## Merge record (19 November 2026)

Merged into `docs/projects/tally-v1/MASTER_SPEC.md` as `Proposal, 19 November 2026` on `claude/tally-spec-merge-engine`.

| Staged id | Final id | Result |
|---|---|---|
| TA-G1-R1 | TA-G1-16 | merged after TA-G1-1 |
| TA-G1-R2 | TA-G1-17 | merged after TA-G1-1 |
| TA-G1-R3 | TA-G1-18 | merged after TA-G1-3 |
| TA-G2-R4 | TA-G2-7 | merged after TA-G2-2 |
| TA-G7-R1 | TA-G7-21 | merged after TA-G7-1 |
| TA-G7-R2 | TA-G7-22 | merged after TA-G7-1 |
| TA-G10-R6 | TA-G10-7 | merged after TA-G10-3 |
| TA-E-R8 | TA-E-34 | merged after TA-E-8 |
| TA-E-R9 | TA-E-35 | merged after TA-E-8 |
| TA-E-R10 | TA-E-36 | merged after TA-E-8 |
| TA-E-R11 | TA-G7-23 | merged after TA-G7-4 |
| TA-G13-R6 | TA-G13-6 | merged after TA-G13-5 |
| TA-G9-R11 | TA-G9-15 | merged after TA-G9-10 |
| TA-G11-R5 | TA-G11-6 | merged after TA-G11-3 |
| TA-G11-R6 | TA-G11-7 | merged after TA-G11-3 |
| TA-G11-R7 | TA-G11-8 | merged after TA-G11-3 |
| TA-G11-R8 | TA-G11-9 | merged after TA-G11-3 |
| TA-G14-R12 | TA-G14-12 | merged after TA-G14-1 |
| TA-G14-R13 | TA-G14-13 | merged after TA-G14-1 |
| TA-G14-R14 | TA-G14-14 | merged after TA-G14-1 |
| TA-G14-R15 | TA-G14-15 | merged after TA-G14-8 |
| TA-G14-R16 | TA-G14-16 | merged after TA-G14-11 |
| TA-G14-R17 | TA-G14-17 | merged after TA-G14-11 |
| TA-G14-R18 | TA-G14-18 | merged after TA-G14-11 |
| TA-G1-R5 | TA-G1-19 | merged after TA-G1-8 |
| TA-G10-R7 | TA-G10-8 | merged after TA-G10-1 |
