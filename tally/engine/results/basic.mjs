// Tally engine, results (basic): student, anova, onesample, logonesample, wilcoxon1, binomial, chisqgof, outliers.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas cited beside each part.
// Same conventions as results.mjs (welch): plain objects of numbers and keys, no visible words; P to 2
// significant figures (pDisplay), the class from the interval (resultClass, policy 4.2), Shapiro-Wilk on
// residuals as information only (TA-R-5), one sensitivity analysis fixed in advance. Interface: README.md.
//
//   const B = await load();
//   B.student(groups, { sesoi, missing, planned })        two groups [{name, values}], pooled-variance t
//   B.anova(groups, { sesoi, planned })                   3+ groups, classic one-way F, Tukey-Kramer pairs
//   B.onesample(input, { value, log, sesoi, missing })    one group against a fixed value (input: [{name, values}] or a list)
//   B.wilcoxon1(input, { value, sesoi })                  one group against a fixed value, signed ranks
//   B.binomial({ successes, trials }, { p0, sesoi })      exact one-sample proportion
//   B.chisqgof({ counts }, { expected })                  goodness of fit to expected shares
//   B.outliers(input, { method, alpha, k })               outlier flags per group, nothing removed (input: [{name, values}] or a list)
import { oneSampleRule, pooledRule } from './normrule.mjs';
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import { load as loadMvt } from '../distributions/module/tally_mvt.mjs';
import * as ranks from '../ranks/index.mjs';
import { load as loadResults, pDisplay, resultClass } from './results.mjs';
import { etaSquaredInterval } from './effectci.mjs';
import { rateOverdispersed } from './ratedisp.mjs';
import { createNct } from './nct.mjs';

const ALPHA = 0.05, LEVEL = 0.95;
export const PAIRS_LISTED_MAX = 10;   // groups up to which a table of all pairs is listed (crash-fix-1; engine/results/index.mjs holds the group caps)
const EXACT_MAX = 2e6;   // largest number of outcomes the exact multinomial test enumerates
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
// Values that are all the same have no spread, exactly (R var(c(.1, .1, .1)) is 0; t.test: "data are essentially constant"): the
// mean of equal values can round away from them, which left a variance near 1e-34 and a t near 1e16 instead of the refusal.
const allEqual = a => { for (let i = 1; i < a.length; i++) if (a[i] !== a[0]) return false; return true; };
const sumSq = a => { if (allEqual(a)) return 0; const m = mean(a); return sum(a.map(v => (v - m) * (v - m))); };
const variance = a => sumSq(a) / (a.length - 1);
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);
const isCount = v => Number.isInteger(v) && v >= 0;
// Outlier flags. Hampel: k and the MAD scale (1 / qnorm(0.75)).
const HAMPEL_K = 3, MAD_SCALE = 1.4826, DIXON_N_MAX = 30;
// Dixon's Q (r10), two-sided critical values for n = 3 to 30 at alpha 0.10, 0.05, 0.01 (each end at alpha / 2), computed from Dixon's
// (1951) distribution of r10 for normal samples by numerical integration (test/make_refs_outliers.py, to 5 places) and confirmed in
// review on another grid and by Monte Carlo (10^7 samples per n). Printed tables differ from these by up to 0.006: Rorabacher (1991)
// Anal. Chem. 63, 139-146, Table I, as transcribed by Raschka (2014), has 0.926 for n = 4 at 0.01 where the distribution gives 0.92066;
// that transcription is kept only in the reference script, as a rough cross-check.
const DIXON_SOURCE = 'numerical_integration_of_dixon_1951_r10_distribution_checked_by_monte_carlo';
const DIXON_Q = {
  0.1: [0.94126, 0.76553, 0.64236, 0.56242, 0.50733, 0.46707, 0.43627, 0.41186, 0.39195, 0.37536, 0.36128, 0.34913, 0.33854, 0.32919, 0.32087, 0.3134, 0.30664, 0.3005, 0.29488, 0.28972, 0.28495, 0.28053, 0.27642, 0.27258, 0.26899, 0.26562, 0.26244, 0.25945],
  0.05: [0.97021, 0.82975, 0.71024, 0.62751, 0.56895, 0.5256, 0.4922, 0.46559, 0.44384, 0.42567, 0.41022, 0.39689, 0.38524, 0.37496, 0.36579, 0.35756, 0.35011, 0.34334, 0.33714, 0.33144, 0.32617, 0.32129, 0.31674, 0.3125, 0.30852, 0.30479, 0.30128, 0.29796],
  0.01: [0.99397, 0.92066, 0.8232, 0.7427, 0.68108, 0.63363, 0.59627, 0.56613, 0.54129, 0.52043, 0.50262, 0.48721, 0.47372, 0.46179, 0.45115, 0.44158, 0.43291, 0.42502, 0.4178, 0.41115, 0.405, 0.3993, 0.394, 0.38904, 0.38439, 0.38003, 0.37592, 0.37204] };

export function createBasic({ B, mvt, Stats, R }) {
  const tQ = (p, df) => B.t_quantile(p, df);
  const tP2 = (t, df) => Math.min(1, 2 * B.t_sf(Math.abs(t), df));
  const J = df => Math.exp(Stats.lnGamma(df / 2) - Math.log(Math.sqrt(df / 2)) - Stats.lnGamma((df - 1) / 2));
  // Interval of a standardised difference by inverting the noncentral t (Steiger and Fouladi 1997; nct.mjs):
  // { ci: [lo, hi] } or { ci: null, ciReason } when the noncentral t cannot be computed there. Never a wrong interval.
  const nct = createNct({ B, Stats });
  const nctCi = (t, df, k, j) => { const q = nct.interval(t, df, LEVEL); return q.limits ? { ci: [q.limits[0] * k * j, q.limits[1] * k * j] } : { ci: null, ciReason: q.ciReason }; };

  // Shapiro-Wilk on the residuals of the model these tests fit, value minus its group's mean, on the measured scale: R
  // shapiro.test(residuals(lm(y ~ g))). The tests here pool one variance, so the residuals share one scale. (Dividing each group's
  // residuals by that group's own SD, as before, gave the same W for any two groups of 2 and rejected every normal data set of
  // 10 groups of 3: engine-review-2026-11-29/verify-out-eng2, residualCheck.)
  // Not run below the sizes of normrule.mjs: one sample n >= 12; groups: smallest >= 4 and residual df >= max(24, 12 + k).
  function residualCheck(lists, oneSample = false) {
    const res = [], on = 'residuals_from_group_means';
    const gate = oneSample ? oneSampleRule(on, lists[0].length) : pooledRule(on, lists.map(g => g.length), sum(lists.map(g => g.length)) - lists.length);
    if (gate) return gate;
    for (const g of lists) { const m = allEqual(g) ? g[0] : mean(g); for (const v of g) res.push(v - m); }
    const sw = Stats.shapiroWilk(res);
    if (!sw.ok) return { id: 'residual_shape', method: 'shapiro_wilk', on, outcome: 'not_computable', reason: sw.status || 'not_computable', n: res.length, switchesTest: false };
    return { id: 'residual_shape', method: 'shapiro_wilk', on, statistic: 'W', value: sw.W, p: sw.p, threshold: ALPHA, outcome: sw.state, n: res.length, switchesTest: false };
  }
  const describe = (g, log) => ({ name: g.name, n: g.values.length, mean: mean(g.values), sd: g.values.length > 1 ? Math.sqrt(variance(g.values)) : null, median: median(g.values),
    ...(log ? { geometricMean: Math.exp(mean(g.values.map(Math.log))) } : {}) });
  const badValues = (gs, log) => gs.some(g => !g || !Array.isArray(g.values) || g.values.some(v => typeof v !== 'number' || !Number.isFinite(v))) ? 'values_not_numbers'
    : log && gs.some(g => g.values.some(v => v <= 0)) ? 'log_needs_positive_values' : null;
  const badMissing = (m, k) => m && (!Array.isArray(m.counts) || m.counts.length !== k || m.counts.some(c => !isCount(c)) || !['unrelated', 'possibly_related', 'died'].includes(m.reason));
  const badOptions = (groups, o) => badMissing(o.missing, groups.length) ? 'bad_missing_counts'
    : o.planned && (!Array.isArray(o.planned) || o.planned.length !== groups.length) ? 'bad_planned_counts' : null;
  const counts = (groups, o) => ({ byGroup: groups.map(g => g.values.length), total: sum(groups.map(g => g.values.length)),
    ...(o.planned ? { planned: o.planned.slice() } : {}), ...(o.missing ? { missing: o.missing.counts.slice(), missingReason: o.missing.reason } : {}) });

  // ------------------------------------------------------------------ student (pooled t)
  /** Two independent groups, Student's t on the pooled variance. Effect: group 2 minus group 1 with its t interval;
   *  Hedges' g with its noncentral-t interval. Fixed sensitivity: Welch's t (unequal spreads), with sameClass;
   *  with missing units 'died' or 'possibly_related' the sensitivity of welch() is used instead (worst rank, tipping point). */
  // Pooled t from each group's mean, variance and n (student() and the route from summary numbers, summary.mjs); null when no spread.
  function studentTest(ma, s2a, n1, mb, s2b, n2) {
    const df = n1 + n2 - 2;
    const sp2 = ((n1 - 1) * s2a + (n2 - 1) * s2b) / df;
    if (!(sp2 > 0)) return null;
    const se = Math.sqrt(sp2 * (1 / n1 + 1 / n2)), diff = mb - ma, t = diff / se;
    return { df, sp2, se, diff, t, p: tP2(t, df) };
  }
  // Lean entry (job learn-engine, 2 Dec 2026): Student's t, df, SE and p of two lists of finite numbers, from the same studentTest
  // lines as student(); no effect sizes, checks or sensitivity. null where student() refuses (fewer than 2 values, no spread).
  function studentLean(a, b) {
    if (a.length < 2 || b.length < 2) return null;
    const r = studentTest(mean(a), variance(a), a.length, mean(b), variance(b), b.length);
    return r && { t: r.t, df: r.df, se: r.se, p: r.p };
  }
  function studentMoments(ma, s2a, n1, mb, s2b, n2) {
    const c = studentTest(ma, s2a, n1, mb, s2b, n2);
    if (!c) return null;
    const { df, sp2, se, diff, t } = c, q = tQ(1 - (1 - LEVEL) / 2, df);
    const effect = { kind: 'difference', estimate: diff, ci: [diff - q * se, diff + q * se], level: LEVEL, of: [1, 0], method: 'student_t_pooled' };
    const k = Math.sqrt(1 / n1 + 1 / n2), d = diff / Math.sqrt(sp2), j = J(df);
    const standardised = { kind: 'hedges_g', estimate: d * j, ...nctCi(t, df, k, j), level: LEVEL, sd: 'pooled', method: 'nct_inversion', correction: 'exact_J' };
    return { df, sp2, se, t, p: c.p, effect, standardised };
  }
  function student(groups, options = {}) {
    if (!Array.isArray(groups) || groups.length !== 2) return refuse('student', 'wrong_number_of_groups');
    const bv = badValues(groups) || badOptions(groups, options); if (bv) return refuse('student', bv);
    if (groups.some(g => g.values.length < 2)) return refuse('student', 'fewer_than_2_units', { resultClass: 'C7', counts: counts(groups, options), groups: groups.map(g => describe(g)) });
    const [a, b] = groups.map(g => g.values);
    const sm = studentMoments(mean(a), variance(a), a.length, mean(b), variance(b), b.length);
    if (!sm) return refuse('student', 'no_spread', { counts: counts(groups, options) });
    const { df, se, t, effect, standardised } = sm;
    const cls = resultClass(effect.ci, 'difference', options.sesoi);
    const out = { ok: true, analysis: 'student', scale: 'raw', groups: groups.map(g => describe(g)), effect, standardised,
      test: { statistic: 't', value: t, df, se, sided: 'two', alpha: ALPHA, ...pDisplay(tP2(t, df)) },
      resultClass: cls, checks: [residualCheck([a, b]), { id: 'spread_ratio', statistic: 'larger_sd_over_smaller', value: Math.min(variance(a), variance(b)) > 0 ? Math.sqrt(Math.max(variance(a), variance(b)) / Math.min(variance(a), variance(b))) : null, ...(Math.min(variance(a), variance(b)) > 0 ? {} : { valueReason: 'a_group_has_no_spread' }), threshold: 2, outcome: Math.max(variance(a), variance(b)) > 4 * Math.min(variance(a), variance(b)) ? 'above_threshold' : 'at_or_below_threshold', switchesTest: false }],
      counts: counts(groups, options) };
    const m = options.missing;
    if (m && (m.reason === 'died' || (m.reason === 'possibly_related' && sum(m.counts) > 0))) out.sensitivity = R.welch(groups, options).sensitivity;
    else {
      const w = R.welch(groups, { sesoi: options.sesoi });
      out.sensitivity = { id: 'welch_t', basis: 'unequal_spread', result: { effect: w.effect, test: w.test, resultClass: w.resultClass }, sameClass: broad(w.resultClass) === broad(cls) };
    }
    return out;
  }

  // ------------------------------------------------------------------ anova (classic one-way, Tukey-Kramer)
  /** Three or more independent groups: one-way ANOVA F on the pooled within-group variance, eta and omega squared
   *  (points; one 95% interval on the population value by noncentral F inversion, effectci.mjs), then all pairs by Tukey-Kramer (Tukey 1953, Kramer 1956): adjusted p from the studentised range and
   *  simultaneous intervals, which decide the class. Empty groups are left out (`leftOut`). Fixed sensitivity:
   *  Welch's ANOVA with Games-Howell pairs (unequal spreads), sameClass per pair. */
  // Omega squared reported clamped at 0 (raw value kept), so the point never sits below an interval starting at 0.
  const omegaOf = raw => ({ omegaSquared: Math.max(0, raw), omegaSquaredRaw: raw, ...(raw < 0 ? { clampedAtZero: true } : {}) });
  // One-way ANOVA table, Tukey-Kramer pairs and eta squared from each group's n and mean and the two sums of squares
  // (anova() and the route from summary numbers, summary.mjs). kept: the indices of the groups in the test.
  function anovaMoments(ns, means, kept, ssB, ssW, sesoi) {
    const k = kept.length, N = sum(kept.map(i => ns[i])), df2 = N - k, df1 = k - 1;
    const mse = ssW / df2, F = (ssB / df1) / mse, p = B.f_sf(F, df1, df2);
    // All-pairs table only up to PAIRS_LISTED_MAX groups: each pair costs a studentised-range tail (0.1 to 0.2 s), so the table is left out above it (the test above is not).
    const listed = ns.length <= PAIRS_LISTED_MAX, qc = listed ? mvt.tukey_quantile(LEVEL, k, df2) / Math.SQRT2 : NaN;
    const pairs = [];
    for (let x = 0; listed && x < ns.length; x++) for (let y = x + 1; y < ns.length; y++) {
      if (!kept.includes(x) || !kept.includes(y)) { pairs.push({ of: [y, x], reason: 'group_left_out', p: NaN }); continue; }
      const se = Math.sqrt(mse * (1 / ns[x] + 1 / ns[y])), diff = means[y] - means[x], qs = Math.abs(diff) / (se / Math.SQRT2);
      const ci = [diff - qc * se, diff + qc * se], pt = tP2(diff / se, df2), padj = Math.min(1, mvt.tukey_sf(qs, k, df2));
      /* the pair's Hedges' g (report-figures, 5 Dec 2026, Q190): the difference over the ANOVA's pooled SD (root MSE, df N - k), interval by
         inverting the noncentral t of the pair's t on df N - k, both times J(N - k); for this pair alone (not adjusted) */
      const kk = Math.sqrt(1 / ns[x] + 1 / ns[y]), jj = J(df2), standardised = { kind: 'hedges_g', estimate: diff / Math.sqrt(mse) * jj, ...nctCi(diff / se, df2, kk, jj), level: LEVEL, sd: 'pooled_all_groups', method: 'nct_inversion', correction: 'exact_J' };
      pairs.push({ of: [y, x], estimate: diff, se, ci, simultaneous: 'tukey_kramer', q: qs, df: df2, pUnadjusted: pt, ...pDisplay(padj), pAdjusted: padj, resultClass: resultClass(ci, 'difference', sesoi), standardised });
    }
    const ssT = ssB + ssW;
    return { test: { statistic: 'F', value: F, df: [df1, df2], mse, sided: 'two', alpha: ALPHA, ...pDisplay(p) },
      effect: { kind: 'difference', level: LEVEL, family: { adjustment: 'tukey_kramer', size: k * (k - 1) / 2, of: 'all_pairs', ...(listed ? {} : { listed: false, reason: 'pairs_not_listed_above_10_groups', groups: ns.length, pairCount: ns.length * (ns.length - 1) / 2 }) }, pairs },   // the pairs among the groups in the test (R TukeyHSD), not the placeholders of a left-out group
      variance: { etaSquared: ssB / ssT, ...omegaOf((ssB - df1 * mse) / (ssT + mse)), of: 'population_eta_squared', ...etaSquaredInterval(B, F, df1, df2, LEVEL, N) } };
  }
  function anova(groups, options = {}) {
    if (!Array.isArray(groups) || groups.length < 3) return refuse('anova', 'wrong_number_of_groups');
    const bv = badValues(groups) || badOptions(groups, options); if (bv) return refuse('anova', bv);
    const kept = groups.map((g, i) => i).filter(i => groups[i].values.length >= 1), leftOut = groups.map((g, i) => i).filter(i => !kept.includes(i));
    const L = groups.map(g => g.values), k = kept.length, N = sum(kept.map(i => L[i].length)), df2 = N - k, df1 = k - 1;
    if (k < 2 || df2 < 1) return refuse('anova', 'fewer_than_2_groups_with_2_units', { resultClass: 'C7', counts: counts(groups, options) });
    const grand = mean(kept.flatMap(i => L[i]));
    const ssB = sum(kept.map(i => L[i].length * (mean(L[i]) - grand) ** 2)), ssW = sum(kept.map(i => sumSq(L[i])));
    if (!(ssW > 0)) return refuse('anova', 'no_spread', { counts: counts(groups, options) });
    const { test, effect, variance: varianceOut } = anovaMoments(L.map(v => v.length), L.map(v => (v.length ? mean(v) : NaN)), kept, ssB, ssW, options.sesoi), pairs = effect.pairs;
    const out = { ok: true, analysis: 'anova', scale: 'raw', groups: groups.map(g => describe(g)), leftOut,
      test, effect, variance: varianceOut,
      checks: [residualCheck(kept.filter(i => L[i].length >= 2).map(i => L[i])),
        { id: 'units_per_group', statistic: 'smallest_n', value: Math.min(...kept.map(i => L[i].length)), threshold: 2, outcome: kept.some(i => L[i].length < 2) ? 'caution_below_threshold' : 'at_or_above_threshold', switchesTest: false }],
      counts: counts(groups, options) };
    const wa = groups.length > PAIRS_LISTED_MAX ? null : R.welchAnova(groups, { sesoi: options.sesoi, planned: options.planned });
    if (!wa) out.sensitivity = { id: 'welch_anova_games_howell', basis: 'unequal_spread', result: null, reason: 'pairs_not_listed_above_10_groups' };
    else if (!wa.ok) out.sensitivity = { id: 'welch_anova_games_howell', basis: 'unequal_spread', result: null, reason: wa.reason };
    else {
      const byOf = new Map(pairs.map(q => [q.of[0] + ',' + q.of[1], q]));   // one lookup a pair, not a scan of all pairs (crash sweep B5)
      const gh = wa.sensitivity.result.pairs.map(g => { const t = byOf.get(g.of[0] + ',' + g.of[1]); return { ...g, sameClass: !!t && !t.reason && broad(t.resultClass) === broad(g.resultClass) }; });
      out.sensitivity = { id: 'welch_anova_games_howell', basis: 'unequal_spread', result: { test: wa.test, pairs: gh }, sameClass: gh.every(g => g.sameClass) };
    }
    return out;
  }

  // ------------------------------------------------------------------ one group against a fixed value
  const asGroup = input => (Array.isArray(input) && input.length === 1 && input[0] && Array.isArray(input[0].values) ? input[0]
    : Array.isArray(input) && input.every(v => typeof v === 'number') ? { name: 'values', values: input }
    : input && Array.isArray(input.values) ? input : null);
  const fixedOf = o => (o.value !== undefined ? o.value : o.fixed !== undefined ? o.fixed : o.mu);

  /** One group against a fixed value set before the data: one-sample t (mean minus value, t interval) and Hedges'
   *  standardised difference ((mean - value) / sd, exact J, noncentral-t interval). With `log`: the t test on the
   *  natural logs against log(value); the effect is the ratio geometric mean / value. Fixed sensitivity: none for
   *  complete data; with `log`, the same test on the raw scale (policy 9.2). options: { value, log, sesoi, missing } */
  // One-sample t from the mean, SD (above 0) and n (onesample() and the route from summary numbers, summary.mjs).
  // m0: the fixed value on the scale of the mean (its log with `log`); mu: the fixed value as given.
  function onesampleMoments(m, sd, n, m0, mu, log) {
    const df = n - 1;
    const se = sd / Math.sqrt(n), diff = m - m0, t = diff / se, q = tQ(1 - (1 - LEVEL) / 2, df), ci = [diff - q * se, diff + q * se];
    const effect = log ? { kind: 'ratio', estimate: Math.exp(diff), ci: ci.map(Math.exp), level: LEVEL, of: ['mean', 'fixed_value'], fixedValue: mu, method: 'one_sample_t_on_natural_logs' }
      : { kind: 'difference', estimate: diff, ci, level: LEVEL, of: ['mean', 'fixed_value'], fixedValue: mu, method: 'one_sample_t' };
    const k = 1 / Math.sqrt(n), j = n >= 3 ? J(df) : NaN;
    const standardised = n < 3 ? { kind: 'hedges_d_one_sample', estimate: null, ci: null, reason: 'needs_3_units', level: LEVEL }
      : { kind: 'hedges_d_one_sample', estimate: diff / sd * j, ...nctCi(t, df, k, j), level: LEVEL, sd: 'sample', method: 'nct_inversion', correction: 'exact_J' };
    return { df, se, t, p: tP2(t, df), effect, standardised };
  }
  function onesample(input, options = {}) {
    const log = !!options.log, name = log ? 'logonesample' : 'onesample', g = asGroup(input), mu = fixedOf(options);
    if (!g) return refuse(name, 'wrong_number_of_groups');
    const bv = badValues([g], log); if (bv) return refuse(name, bv);
    if (typeof mu !== 'number' || !Number.isFinite(mu)) return refuse(name, 'no_fixed_value');
    if (log && !(mu > 0)) return refuse(name, 'log_needs_positive_fixed_value');
    if (badMissing(options.missing, 1)) return refuse(name, 'bad_missing_counts');
    const cnt = counts([g], options);
    if (g.values.length < 2) return refuse(name, 'fewer_than_2_units', { resultClass: 'C7', counts: cnt, groups: [describe(g, log)] });
    const x = log ? g.values.map(Math.log) : g.values, m0 = log ? Math.log(mu) : mu, n = x.length, df = n - 1, sd = Math.sqrt(variance(x));
    if (!(sd > 0)) return refuse(name, 'no_spread', { counts: cnt });
    const { se, t, effect, standardised } = onesampleMoments(mean(x), sd, n, m0, mu, log);
    const cls = resultClass(effect.ci, effect.kind, options.sesoi);
    const out = { ok: true, analysis: name, scale: log ? 'log' : 'raw', groups: [describe(g, log)], effect, standardised,
      test: { statistic: 't', value: t, df, se, sided: 'two', alpha: ALPHA, ...pDisplay(tP2(t, df)) },
      resultClass: cls, checks: [residualCheck([x], true)], counts: cnt };
    const ms = options.missing;
    if (log) {
      const raw = onesample([{ name: g.name, values: g.values }], { value: mu });
      if (!raw.ok) { out.sensitivity = { id: 'raw_scale', basis: 'policy_9_2', result: null, reason: 'raw_scale_not_computable', rawReason: raw.reason }; return out; }
      const c = resultClass(raw.effect.ci, 'difference', null);
      out.sensitivity = { id: 'raw_scale', basis: 'policy_9_2', result: { effect: raw.effect, test: raw.test, resultClass: c }, sameClass: broad(c) === broad(resultClass(effect.ci, 'ratio', null)) };
    } else out.sensitivity = { id: null, reason: ms && ms.reason !== 'unrelated' && ms.counts[0] > 0 ? 'one_group_sensitivity_not_built' : ms ? 'unrelated_missing_counts_only' : 'none_named_for_complete_data' };
    return out;
  }
  const logonesample = (input, options = {}) => onesample(input, { ...options, log: true });

  /** One group against a fixed value by signed ranks (Wilcoxon 1945): differences from the value, zeros dropped
   *  (Wilcoxon's rule, as R), exact distribution with ties when it fits (engine/ranks), else the normal one; the
   *  Hodges-Lehmann estimate (median of Walsh averages of the differences) with its order-statistic interval,
   *  exact or normal, achieved level reported (R wilcox.test convention). Fixed sensitivity: none (counts only). */
  function wilcoxon1(input, options = {}) {
    const g = asGroup(input), mu = fixedOf(options);
    if (!g) return refuse('wilcoxon1', 'wrong_number_of_groups');
    const bv = badValues([g]); if (bv) return refuse('wilcoxon1', bv);
    if (typeof mu !== 'number' || !Number.isFinite(mu)) return refuse('wilcoxon1', 'no_fixed_value');
    if (badMissing(options.missing, 1)) return refuse('wilcoxon1', 'bad_missing_counts');
    const cnt = counts([g], options);
    if (!g.values.length) return refuse('wilcoxon1', 'empty_group', { resultClass: 'C7', counts: cnt });
    const d = g.values.map(v => v - mu), nz = d.filter(v => v !== 0);
    if (!nz.length) return refuse('wilcoxon1', 'all_values_equal_the_fixed_value', { counts: cnt });
    try {
      const sr = ranks.signedRank(d), hl = ranks.hodgesLehmann(nz), smallest = 2 / 2 ** nz.length, has = hl.achievedConf > 0;
      return { ok: true, analysis: 'wilcoxon1', scale: 'raw', groups: [describe(g)],
        effect: { kind: 'shift', estimate: hl.estimate, ci: has ? hl.ci : null, ...(has ? {} : { reason: 'too_few_differences_for_an_interval' }), level: LEVEL, achievedLevel: hl.achievedConf,
          of: ['pseudomedian', 'fixed_value'], fixedValue: mu, pseudomedian: mu + hl.estimate, method: 'hodges_lehmann_one_sample_' + (hl.ties ? 'approximate' : hl.method), ties: hl.ties, zerosDropped: sr.zeros },
        test: { statistic: 'V', value: sr.statistic, n: sr.n, zeros: sr.zeros, method: sr.method, ties: sr.ties, sided: 'two', alpha: ALPHA, ...pDisplay(sr.p),
          ...(sr.normal ? { normal: { z: sr.normal.z, p: sr.normal.p } } : {}) },
        resultClass: has ? resultClass(hl.ci, 'difference', options.sesoi) : 'C0_inconclusive',
        checks: [{ id: 'smallest_possible_p', statistic: 'p_min_two_sided', value: Math.min(1, smallest), threshold: ALPHA, outcome: smallest >= ALPHA ? 'cannot_reach_alpha' : 'can_reach_alpha', switchesTest: false },
          { id: 'ties_or_zeros', outcome: sr.ties || sr.zeros ? 'present' : 'none', note: sr.ties ? 'interval_confidence_approximate' : null, switchesTest: false }],
        sensitivity: { id: null, reason: 'counts_only' }, counts: cnt };
    } catch (e) { return refuse('wilcoxon1', e && e.message ? String(e.message) : 'ranks_failed'); }
  }

  // ------------------------------------------------------------------ binomial
  // log of the binomial probability by Loader's saddle-point form (Loader 2000, "Fast and accurate computation of binomial
  // probabilities"): stirlerr(n) - stirlerr(i) - stirlerr(n - i) - bd0(i, n p) - bd0(n - i, n q) - log(2 pi i (n - i) / n) / 2.
  // The lgamma differences it replaces lose digits above about 1e6 trials, which is more than the 1e-7 relative tolerance of the
  // "no more likely than the observed outcome" comparison (R binom.test) can bear (crash-fix-1, review of 29 Nov 2026).
  const LN_SQRT_2PI = 0.918938533204672741780329736406;
  const STIR = [0]; { let lf = 0; for (let n = 1; n <= 14; n++) { lf += Math.log(n); STIR.push(lf - (n + 0.5) * Math.log(n) + n - LN_SQRT_2PI); } }   // n = 1 .. 14 from log(n!) as a sum of logs
  // Stirling series for the error of Stirling's formula, sum of B(2k) / (2k (2k - 1) n^(2k - 1)) with B the Bernoulli numbers: 1/12 n, -1/360 n^3, 1/1260 n^5, -1/1680 n^7, 1/1188 n^9;
  // the cut-offs 500, 80, 35 are where the next term is under 1e-17 of the value (my own choice). n = 0 .. 14: log(n!) summed directly.
  function stirlerr(n) {   // log(n!) - log(sqrt(2 pi n) (n / e)^n)
    if (n <= 14 && Number.isInteger(n)) return STIR[n];   // n = 0 .. 14 (n = 0: the term is never used)
    const n2 = n * n;
    if (n > 500) return (1 / 12 - 1 / (360 * n2)) / n;
    if (n > 80) return (1 / 12 - (1 / 360 - 1 / (1260 * n2)) / n2) / n;
    if (n > 35) return (1 / 12 - (1 / 360 - (1 / 1260 - 1 / (1680 * n2)) / n2) / n2) / n;
    return (1 / 12 - (1 / 360 - (1 / 1260 - (1 / 1680 - 1 / (1188 * n2)) / n2) / n2) / n2) / n;
  }
  // The deviance term bd0(x, np) = x log(x / np) + np - x (Loader 2000, "Fast and accurate computation of binomial probabilities").
  // Written here from the mathematics, not from a code listing: with v = (x - np) / (x + np), x / np = (1 + v) / (1 - v), so
  // log(x / np) = 2 atanh v = 2 (v + v^3 / 3 + v^5 / 5 + ...), and x = (x + np) (1 + v) / 2 gives
  //   bd0 = (x + np) * sum over m >= 1 of ( v^(2m) / (2m - 1) + v^(2m + 1) / (2m + 1) ),
  // whose first term v^2 is the quadratic (x - np)^2 / (2 np) and which has no cancellation. Used where |v| < 0.1 (terms fall
  // by v^2 or more each step: the sum stops once a term no longer changes it, at most about 8 terms); elsewhere the direct form.
  function bd0(x, np) {
    const t = x + np, v = (x - np) / t;
    if (Math.abs(v) < 0.1) {
      let sum = 0, pw = v * v;   // pw = v^(2m)
      for (let m = 1; m <= 60; m++) {
        const term = pw / (2 * m - 1) + pw * v / (2 * m + 1), next = sum + term;
        if (next === sum) break;
        sum = next; pw *= v * v;
      }
      return t * sum;
    }
    return x * Math.log(x / np) + np - x;
  }
  function lnBinom(i, n, p) {
    const q = 1 - p;
    if (i === 0) return n * Math.log1p(-p);
    if (i === n) return n * Math.log(p);
    return stirlerr(n) - stirlerr(i) - stirlerr(n - i) - bd0(i, n * p) - bd0(n - i, n * q) - 0.5 * Math.log(2 * Math.PI * i * (n - i) / n);
  }
  // Two-sided exact P as R binom.test and SciPy binomtest: outcomes no more likely than the observed one (relative tolerance 1e-7).
  // Crash sweep B2: up to BINOM_LOOP_MAX trials the sums below run as before (same numbers); above it the tails come from the
  // regularised incomplete beta (B.binom_cdf, B.binom_sf) and the count of outcomes no more likely than the observed one from a
  // bisection on the unimodal pmf, so the work does not grow with the trials.
  const BINOM_LOOP_MAX = 1e5;
  // P(X <= i) = P(Beta(i + 1, n - i) > p) and P(X > i) = P(Beta(i + 1, n - i) <= p): the incomplete beta, which unlike B.binom_cdf
  // stays finite for n of 1e10 and more. upper = true gives P(X > i).
  const binomCdfLarge = (i, n, p, upper) => (i < 0 ? (upper ? 1 : 0) : i >= n ? (upper ? 0 : 1) : upper ? B.beta_cdf(p, i + 1, n - i) : B.beta_sf(p, i + 1, n - i));
  function binomPLarge(k, n, p0) {
    const pmf = i => Math.exp(lnBinom(i, n, p0)), dk = pmf(k) * (1 + 1e-7), m = n * p0, mode = Math.min(n, Math.floor((n + 1) * p0));
    const cdf = i => binomCdfLarge(i, n, p0), sf = i => binomCdfLarge(i, n, p0, true);   // P(X <= i), P(X > i), each its own beta tail (never 1 - the other)
    if (k === m) return 1;
    // first i in [lo, hi] with pmf(i) <= dk on the falling side (pmf falls from lo to hi); hi + 1 when none
    const firstBelow = (lo, hi) => { let a = lo, b = hi + 1; while (a < b) { const c = Math.floor((a + b) / 2); if (pmf(c) <= dk) b = c; else a = c + 1; } return a; };
    // last i in [lo, hi] with pmf(i) <= dk on the rising side; lo - 1 when none
    const lastBelow = (lo, hi) => { let a = lo - 1, b = hi; while (a < b) { const c = Math.ceil((a + b) / 2); if (pmf(c) <= dk) a = c; else b = c - 1; } return a; };
    if (k < m) {
      const from = Math.ceil(m); let y = 0;
      for (let i = from; i <= Math.min(mode, n); i++) if (pmf(i) <= dk) y++;
      const start = Math.max(from, mode + 1);
      if (start <= n) y += n - firstBelow(start, n) + 1;
      return Math.min(1, cdf(k) + (y ? sf(n - y) : 0));
    }
    const to = Math.floor(m); let y = 0;
    for (let i = Math.max(mode + 1, 0); i <= to; i++) if (pmf(i) <= dk) y++;
    const top = Math.min(mode, to);
    if (top >= 0) y += lastBelow(0, top) + 1;
    return Math.min(1, (y ? cdf(y - 1) : 0) + sf(k - 1));
  }
  function binomP(k, n, p0) {
    if (n > BINOM_LOOP_MAX) return binomPLarge(k, n, p0);
    const pmf = i => Math.exp(lnBinom(i, n, p0)), dk = pmf(k) * (1 + 1e-7), m = n * p0;
    const tail = (i, j) => { let s = 0; for (let q = i; q <= j; q++) s += pmf(q); return s; };
    if (k === m) return 1;
    let y = 0;
    if (k < m) { for (let i = Math.ceil(m); i <= n; i++) if (pmf(i) <= dk) y++; return Math.min(1, tail(0, k) + tail(n - y + 1, n)); }
    for (let i = 0; i <= Math.floor(m); i++) if (pmf(i) <= dk) y++;
    return Math.min(1, tail(0, y - 1) + tail(k, n));
  }
  const clopperPearson = (k, n, level) => { const a = (1 - level) / 2; return [k === 0 ? 0 : B.beta_quantile(a, k, n - k + 1), k === n ? 1 : B.beta_quantile(1 - a, k + 1, n - k)]; };
  function wilsonCi(k, n, level) {
    const z = B.norm_quantile(1 - (1 - level) / 2), ph = k / n, den = 1 + z * z / n, c = (ph + z * z / (2 * n)) / den, h = z * Math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n)) / den;
    return [Math.max(0, c - h), Math.min(1, c + h)];
  }

  // Central two-sided exact P (twice the smaller one-sided tail, capped at 1): the exact dual of Clopper-Pearson, so
  // P < alpha exactly when the interval excludes p0 (review 2026-11-19, QUESTIONS.md).
  function binomCentralP(k, n, p0) {
    if (n > BINOM_LOOP_MAX) return Math.min(1, 2 * Math.min(binomCdfLarge(k, n, p0), binomCdfLarge(k - 1, n, p0, true)));
    const pmf = i => Math.exp(lnBinom(i, n, p0)); let lo = 0, hi = 0;
    for (let i = 0; i <= k; i++) lo += pmf(i);
    for (let i = k; i <= n; i++) hi += pmf(i);
    return Math.min(1, 2 * Math.min(lo, hi));
  }

  /** Exact one-sample test of a proportion: k successes in n against the expected share p0. Main P: the central exact P,
   *  dual to the Clopper-Pearson interval, so P, interval and class agree; R binom.test's 'minlike' P is beside it (`pMinlike`)
   *  and can be smaller when p0 is far from 0.5. Effect: the share minus p0, with the Clopper-Pearson interval deciding the class;
   *  the Wilson interval beside it. Fixed sensitivity: none (exact test, no model assumption beyond independence). */
  function binomial(input, options = {}) {
    const k = input && input.successes, n = input && input.trials, p0 = options.p0 !== undefined ? options.p0 : options.expected;
    if (!isCount(k) || !isCount(n) || k > n) return refuse('binomial', 'bad_counts');
    if (n === 0) return refuse('binomial', 'no_units', { resultClass: 'C7' });
    if (n > Number.MAX_SAFE_INTEGER) return refuse('binomial', 'counts_too_large', { limit: Number.MAX_SAFE_INTEGER });   // beyond 2^53 whole numbers are no longer exact
    if (typeof p0 !== 'number' || !(p0 > 0 && p0 < 1)) return refuse('binomial', 'bad_expected_share');
    const cp = clopperPearson(k, n, LEVEL), wi = wilsonCi(k, n, LEVEL), p = binomCentralP(k, n, p0), pMin = binomP(k, n, p0), est = k / n;
    const smallest = Math.min(binomCentralP(0, n, p0), binomCentralP(n, n, p0));
    return { ok: true, analysis: 'binomial', scale: 'raw', groups: [{ name: 'yes', n: k }, { name: 'no', n: n - k }],
      proportion: { estimate: est, ci: cp, level: LEVEL, method: 'clopper_pearson', wilson: { ci: wi, level: LEVEL } },
      effect: { kind: 'difference', estimate: est - p0, ci: cp.map(v => v - p0), level: LEVEL, of: ['share', 'expected_share'], expected: p0, method: 'clopper_pearson' },
      test: { statistic: 'k', value: k, n, method: 'exact_central', sided: 'two', alpha: ALPHA, ...pDisplay(p), pMinlike: pMin, pMinlikeShown: pDisplay(pMin).shown },
      resultClass: resultClass(cp.map(v => v - p0), 'difference', options.sesoi),
      checks: [{ id: 'smallest_possible_p', statistic: 'p_min_two_sided', value: smallest, threshold: ALPHA, outcome: smallest >= ALPHA ? 'cannot_reach_alpha' : 'can_reach_alpha', switchesTest: false }],
      sensitivity: { id: null, reason: 'none_named_for_exact_test' }, counts: { byGroup: [k, n - k], total: n } };
  }

  // ------------------------------------------------------------------ exact Poisson: a count, a rate, a ratio of two rates
  const levelOf = o => { const l = o && o.level !== undefined && o.level !== null ? o.level : LEVEL; return typeof l === 'number' && l > 0 && l < 1 ? l : null; };
  const POISSON_MAX = 1e8;      // largest count: the chi-squared quantile is checked against R to here (test/poisson.test.mjs)
  const RATIO_EXACT_MAX = 2e6;  // largest total of two counts the exact P sums over
  // Garwood (1936) limits of a Poisson mean from x events: chi-squared quantiles, lower exactly 0 for x = 0 (the upper
  // limit keeps the two-sided tail (1 - level) / 2 there, as R poisson.test).
  const garwood = (x, level) => { const a = (1 - level) / 2; return [x === 0 ? 0 : B.chi2_quantile(a, 2 * x) / 2, B.chi2_quantile(1 - a, 2 * x + 2) / 2]; };

  /** Exact (Garwood 1936) interval for a count of events and for the rate events / time (R poisson.test(x, T)).
   *  input { events, time }: events a whole number of 0 or more; time (person-time, area, volume: the amount observed)
   *  above 0, default 1 (then the rate is the count). options { level } (default 0.95).
   *  Result: count { estimate, ci }, rate { estimate, ci } with rate limits = count limits / time. The events are
   *  taken as independent with one constant rate (`assumes`); events that cluster within units (overdispersion) make
   *  the interval too narrow, which a single count cannot show. No test: nothing is compared. */
  function poissonrate(input, options = {}) {
    const an = 'poissonrate', level = levelOf(options);
    // units (G13-E1, A): events and time as lists, one entry per unit; the exact interval is of the totals, the quasi-Poisson and
    // negative binomial intervals (ratedisp.mjs) allow for variation between units
    let units = null, x = input && input.events, T = input && input.time !== undefined && input.time !== null ? input.time : 1;
    if (Array.isArray(x)) {
      const tm = Array.isArray(input.time) ? input.time : input.time === undefined || input.time === null ? x.map(() => 1) : null;
      if (!x.length || !x.every(isCount)) return refuse(an, 'bad_counts');
      if (!tm || tm.length !== x.length || !tm.every(v => typeof v === 'number' && Number.isFinite(v) && v > 0)) return refuse(an, 'bad_time');
      units = { x: x.slice(), t: tm.slice() }; x = sum(x); T = sum(tm);
      if (!Number.isSafeInteger(x) || !Number.isFinite(T)) return refuse(an, 'bad_counts');
    }
    if (!isCount(x)) return refuse(an, 'bad_counts');
    if (typeof T !== 'number' || !Number.isFinite(T) || !(T > 0)) return refuse(an, 'bad_time');
    if (level === null) return refuse(an, 'bad_level');
    if (x > POISSON_MAX) return refuse(an, 'count_too_large_for_exact', { limit: POISSON_MAX });
    const ci = garwood(x, level);
    return { ok: true, analysis: an, scale: 'raw', events: x, time: T,
      count: { estimate: x, ci, level, method: 'garwood_exact' },
      rate: { estimate: x / T, ci: ci.map(v => v / T), level, method: 'garwood_exact', per: 'unit_of_time_given' },
      assumes: 'independent_events_constant_rate', test: null, sensitivity: { id: null, reason: 'none_named_for_exact_interval' }, counts: { events: x, time: T },
      ...(units ? rateOverdispersed(units.x, units.t, level, { normInv: p => B.norm_quantile(p), tInv: (p, df) => B.t_quantile(p, df) }) : {}) };
  }

  /** Do units share one Poisson rate? Pearson's dispersion test (Cochran 1954): with k units, unit i having x_i events over
   *  t_i observed, the common rate is r = sum x / sum t, the expected count e_i = r t_i and X2 = sum (x_i - e_i)^2 / e_i on
   *  k - 1 df, P its upper chi-squared tail. X2 / (k - 1) well above 1 says the units differ more than one rate allows
   *  (overdispersion), so an interval that assumes one rate (poissonrate) is too narrow. Equal to the Pearson chi-squared of a
   *  Poisson GLM with an intercept and offset log t (statsmodels pearson_chi2, df_resid; test/poissondispersion.test.mjs).
   *  input { events: [x_1..x_k], time: [t_1..t_k] } (time default 1 each); k from 2 to 1e6; events whole numbers of 0 or
   *  more, times above 0. Warning small_expected when any expected count is below 1 (the chi-squared reference is rough).
   *  Refusals: bad_counts, bad_time (also when the summed time overflows or X2 or P is not finite), too_few_units, too_many_units, no_events. */
  const DISPERSION_UNITS_MAX = 1e6;
  function poissondispersion(input, options = {}) {
    const an = 'poissondispersion', ev = input && input.events, tm0 = input && input.time;
    if (!Array.isArray(ev) || !ev.every(isCount)) return refuse(an, 'bad_counts');
    const tm = tm0 === undefined || tm0 === null ? ev.map(() => 1) : tm0;
    if (!Array.isArray(tm) || tm.length !== ev.length || !tm.every(t => typeof t === 'number' && Number.isFinite(t) && t > 0)) return refuse(an, 'bad_time');
    const k = ev.length;
    if (k < 2) return refuse(an, 'too_few_units', { counts: { units: k } });
    if (k > DISPERSION_UNITS_MAX) return refuse(an, 'too_many_units', { limit: DISPERSION_UNITS_MAX });
    const X = sum(ev), T = sum(tm);
    if (!Number.isSafeInteger(X)) return refuse(an, 'bad_counts');
    /* the summed time overflowing, or times so far apart that an expected count or X2 is not finite (1e-300 and 1e300): refused, never a null P */
    if (!Number.isFinite(T)) return refuse(an, 'bad_time');
    if (X === 0) return refuse(an, 'no_events', { counts: { units: k, events: 0, time: T } });
    const r = X / T, exp = tm.map(t => r * t);
    let chi2 = 0; for (let i = 0; i < k; i++) chi2 += (ev[i] - exp[i]) ** 2 / exp[i];
    const df = k - 1, p = B.chi2_sf(chi2, df);
    if (!Number.isFinite(chi2) || !Number.isFinite(p)) return refuse(an, 'bad_time');
    const warnings = exp.some(e => e < 1) ? ['small_expected'] : [];
    return { ok: true, analysis: an, scale: 'raw', units: k, rate: r, expected: exp,
      test: { statistic: 'pearson_chi2', value: chi2, df, method: 'pearson_dispersion', sided: 'upper', ...pDisplay(p) },
      dispersion: chi2 / df, assumes: 'independent_units', warnings, counts: { units: k, events: X, time: T } };
  }

  /** Ratio of two rates, exact and conditional on the total count (R poisson.test(c(x1, x2), c(T1, T2))): given
   *  x1 + x2, x1 is binomial with share r T1 / (r T1 + T2) for a rate ratio r. Limits: Clopper-Pearson on that share
   *  carried to the ratio; P: every split of the total no more likely than the observed one under options.ratio0
   *  (default 1), R binom.test's rule with its 1e-7 relative allowance (it does not double the smaller tail; it does
   *  not depend on the level). input { events: [x1, x2], time: [T1, T2] }. The ratio is rate 1 over rate 2
   *  (`effect.of` [0, 1]); options.control 0 gives rate 2 over rate 1 (`of` [1, 0]). options { level, ratio0, control, sesoi }.
   *  No events in the reference group: no estimate (estimateReason) and no upper limit (effect.open 'upper'; see OPEN below), a
   *  warning, the class from the lower limit; no events in the first group: ratio 0, lower limit 0 (effect.open 'lower').
   *  No events at all: refused; times so far apart that the null share rounds to 0 or 1: refused (times_too_far_apart). */
  function rateratio(input, options = {}) {
    const an = 'rateratio', ev = input && input.events, tm = input && input.time, level = levelOf(options), r0 = options.ratio0 !== undefined && options.ratio0 !== null ? options.ratio0 : 1;
    if (!Array.isArray(ev) || ev.length !== 2 || !ev.every(isCount)) return refuse(an, 'bad_counts');
    if (!Array.isArray(tm) || tm.length !== 2 || !tm.every(t => typeof t === 'number' && Number.isFinite(t) && t > 0)) return refuse(an, 'bad_time');
    if (level === null) return refuse(an, 'bad_level');
    if (typeof r0 !== 'number' || !Number.isFinite(r0) || !(r0 > 0)) return refuse(an, 'bad_null_ratio');
    if (options.control !== undefined && options.control !== null && options.control !== 0 && options.control !== 1) return refuse(an, 'bad_control');
    const ctl = options.control === 0 ? 0 : 1, top = 1 - ctl, x = ev[top], y = ev[ctl], Tx = tm[top], Ty = tm[ctl], n = x + y;
    const groups = ev.map((e, i) => ({ name: (input.names && input.names[i]) ?? 'group ' + (i + 1), events: e, time: tm[i], rate: e / tm[i] }));
    if (n === 0) return refuse(an, 'no_events', { resultClass: 'C7', groups, counts: { byGroup: ev.slice(), total: 0 } });
    if (n > RATIO_EXACT_MAX) return refuse(an, 'counts_too_large_for_exact', { limit: RATIO_EXACT_MAX, counts: { byGroup: ev.slice(), total: n } });
    const p0 = r0 * Tx / (r0 * Tx + Ty), k = Ty / Tx;
    // the times so far apart that the null share is 0 or 1 in floating point, or their ratio overflows: no number here would be right
    if (!(p0 > 0 && p0 < 1) || !Number.isFinite(k) || !(k > 0)) return refuse(an, 'times_too_far_apart', { counts: { byGroup: ev.slice(), total: n } });
    const cp = clopperPearson(x, n, level), toRatio = q => q / (1 - q) * k;
    // No events in the reference group: the ratio has no finite estimate and no upper limit: estimateReason and
    // effect.open say so. No events in the first group: ratio 0, lower limit 0 (open: no lower limit above 0).
    const open = y === 0 ? 'upper' : x === 0 ? 'lower' : null;
    // OPEN: the value written for the estimate and the upper limit that do not exist: null, never Infinity
    // (effect.open and estimateReason say why); test/rateratio-open.test.mjs holds this behaviour.
    const OPEN = null;
    const ci = [toRatio(cp[0]), y === 0 ? OPEN : toRatio(cp[1])], estimate = y === 0 ? OPEN : (x / Tx) / (y / Ty);
    if (![ci[0], ...(y === 0 ? [] : [ci[1], estimate])].every(Number.isFinite)) return refuse(an, 'times_too_far_apart', { counts: { byGroup: ev.slice(), total: n } });
    // Two exact P: R poisson.test's (outcomes no more likely than the observed one) and the central one (twice the
    // smaller tail), which is the one that agrees with the Clopper-Pearson interval. MAIN_P is the central P, as
    // `binomial` above (test/rateratio-p.test.mjs); R's value stays in test.pMinlike, where the tests compare it with R.
    const p = binomP(x, n, p0), pCentral = binomCentralP(x, n, p0), MAIN_P = 'central';
    return { ok: true, analysis: an, scale: 'raw', groups,
      effect: { kind: 'ratio', estimate, ...(y === 0 ? { estimateReason: 'no_events_in_reference_group' } : {}), ci, ...(open ? { open } : {}), level, of: [top, ctl], method: 'conditional_exact_clopper_pearson' },
      test: { statistic: 'k', value: x, n, nullShare: p0, nullRatio: r0, method: MAIN_P === 'central' ? 'exact_conditional_central' : 'exact_conditional_binomial_minlike', sided: 'two', alpha: ALPHA, ...pDisplay(MAIN_P === 'central' ? pCentral : p), pMinlike: p, pMinlikeShown: pDisplay(p).shown, pCentral, pCentralShown: pDisplay(pCentral).shown, agreesWithInterval: 'pCentral' },
      // the class from the limits that exist: with no upper limit the interval reaches as far as numbers go
      resultClass: resultClass([ci[0], y === 0 ? Number.MAX_VALUE : ci[1]], 'ratio', options.sesoi), assumes: 'independent_events_constant_rate',
      warnings: y === 0 ? ['no_events_in_reference_group_ratio_has_no_upper_limit'] : x === 0 ? ['no_events_in_first_group_ratio_has_no_lower_limit_above_0'] : [],
      sensitivity: { id: null, reason: 'none_named_for_exact_test' }, counts: { byGroup: ev.slice(), total: n } };
  }

  // ------------------------------------------------------------------ chi-square goodness of fit
  // Exact multinomial test (probability ordering, as R's EMT and XNomial): P of every outcome no more likely than the observed one.
  function exactMultinomial(obs, probs) {
    const n = sum(obs), K = obs.length, lp = probs.map(Math.log), lf = Stats.lnGamma(n + 1);
    const lpmf = c => { let s = lf; for (let i = 0; i < K; i++) s += c[i] * lp[i] - Stats.lnGamma(c[i] + 1); return s; };
    const lobs = lpmf(obs), tol = 1e-7, c = new Array(K).fill(0);
    let p = 0;
    const walk = (i, left, acc) => {
      if (i === K - 1) { c[i] = left; const l = acc + left * lp[i] - Stats.lnGamma(left + 1); if (l <= lobs + tol) p += Math.exp(l); return; }
      for (let v = 0; v <= left; v++) { c[i] = v; walk(i + 1, left - v, acc + v * lp[i] - Stats.lnGamma(v + 1)); }
    };
    walk(0, n, lf);
    return Math.min(1, p);
  }
  // Number of outcomes C(n + K - 1, K - 1). At least n + 1 for K >= 2, so from n = EXACT_MAX it is over the cap without computing it
  // (lnChoose loses every digit for huge n: crash sweep B3 walked 1e300 outcomes).
  const outcomes = (n, K) => (n >= EXACT_MAX ? Infinity : Math.round(Math.exp(Stats.lnChoose(n + K - 1, K - 1))));

  /** Goodness of fit of counts in K categories to expected shares: Pearson's chi-square (df K - 1), and the exact
   *  multinomial test when an expected count is under 5 and the outcomes number at most EXACT_MAX (then it is the
   *  test reported; the chi-square stays beside it). Effect: Cohen's w = sqrt(chi2 / n) with an interval from
   *  inverting the noncentral chi-square; per category the observed minus expected count and the adjusted residual.
   *  No null effect on an interval scale, so the class comes from P (C0_difference or C0_inconclusive).
   *  Fixed sensitivity: the other of the two tests (exact or chi-square), with sameClass. */
  function chisqgof(input, options = {}) {
    const obs = input && (Array.isArray(input) ? input : input.counts), sh = options.expected || options.probs || options.shares;
    if (!Array.isArray(obs) || obs.length < 2 || !obs.every(isCount)) return refuse('chisqgof', 'bad_counts');
    if (!Array.isArray(sh) || sh.length !== obs.length || !sh.every(v => typeof v === 'number' && v > 0 && Number.isFinite(v))) return refuse('chisqgof', 'bad_expected_shares');
    const n = sum(obs), K = obs.length, tot = sum(sh), probs = sh.map(v => v / tot);
    if (!n) return refuse('chisqgof', 'no_units', { resultClass: 'C7' });
    if (!(n <= 1e150) || !(tot <= 1e150)) return refuse('chisqgof', 'values_too_large', { limit: 1e150 });   // squares of the counts would overflow
    const exp = probs.map(p => n * p), chi2 = sum(obs.map((o, i) => (o - exp[i]) ** 2 / exp[i])), df = K - 1, pChi = B.chi2_sf(chi2, df);
    const minE = Math.min(...exp), small = exp.filter(e => e < 5).length, size = outcomes(n, K), canExact = size <= EXACT_MAX;
    const pExact = canExact ? exactMultinomial(obs, probs) : NaN, useExact = small > 0 && canExact;
    // Cohen's w interval: lambda with P(X <= chi2 | df, lambda) = 0.975 and 0.025 (0 when not reached); w = sqrt(lambda / n).
    const lam = target => {
      if (B.chi2_cdf(chi2, df) <= target) return 0;
      let lo = 0, hi = Math.max(10, 2 * chi2);
      while (B.ncchi2_cdf(chi2, df, hi) > target) hi *= 2;
      for (let i = 0; i < 200 && hi - lo > 1e-12 * (1 + hi); i++) { const m = (lo + hi) / 2; if (B.ncchi2_cdf(chi2, df, m) > target) lo = m; else hi = m; }
      return (lo + hi) / 2;
    };
    const wCi = [Math.sqrt(lam(1 - (1 - LEVEL) / 2) / n), Math.sqrt(lam((1 - LEVEL) / 2) / n)];
    const chiTest = { statistic: 'chi2', value: chi2, df, method: 'chi_square', sided: 'two', alpha: ALPHA, ...pDisplay(pChi) };
    const exTest = canExact ? { statistic: 'multinomial_probability', method: 'exact_multinomial', sided: 'two', alpha: ALPHA, outcomes: size, ...pDisplay(pExact) } : null;
    const test = useExact ? { ...exTest, chi2, df } : chiTest, cls = test.p < ALPHA ? 'C0_difference' : 'C0_inconclusive';
    const other = useExact ? chiTest : exTest;
    return { ok: true, analysis: 'chisqgof', scale: 'raw',
      groups: obs.map((o, i) => ({ name: 'category_' + (i + 1), n: o, share: o / n, expectedShare: probs[i], expected: exp[i], difference: o - exp[i],
        adjustedResidual: (o - exp[i]) / Math.sqrt(exp[i] * (1 - probs[i])) })),
      effect: { kind: 'cohens_w', estimate: Math.sqrt(chi2 / n), ci: wCi, level: LEVEL, method: 'noncentral_chi2_inversion' },
      test, resultClass: cls, classBasis: 'p_value',
      checks: [{ id: 'expected_counts', statistic: 'smallest_expected', value: minE, threshold: 5, cellsBelow: small, outcome: small ? 'below_threshold' : 'at_or_above_threshold', exactUsed: useExact, switchesTest: true,
        ...(small && !canExact ? { note: 'too_many_outcomes_for_exact' } : {}) }],
      sensitivity: other ? { id: other.method, basis: 'other_test', result: other, sameClass: (other.p < ALPHA) === (test.p < ALPHA) } : { id: null, reason: 'too_many_outcomes_for_exact' },
      counts: { byGroup: obs.slice(), total: n } };
  }

  // ------------------------------------------------------------------ outliers (flags only, never removal)
  // Catalogue row 1.13 and Q1 of the four-questions DECISION: a flag marks a value to look at and changes no number. Every group
  // is examined on its own; `row` is the position in the group's `values` as given (from 0), missing values counted in `lost`.
  //   hampel            (default) |x - median| > k * 1.4826 * MAD, k = 3 (Hampel 1974; 1.4826 = 1 / qnorm(0.75), as R mad())
  //   grubbs            Grubbs (1969), two-sided, one suspect: G = max |x - mean| / s against
  //                     (n - 1) / sqrt(n) * sqrt(t^2 / (n - 2 + t^2)), t the upper alpha / (2n) point of t on n - 2 df;
  //                     p = min(1, 2 n P(T > sqrt(n (n - 2) G^2 / ((n - 1)^2 - n G^2)))), a bound, named in the result (rule.p
  //                     'bound_min_1_2n_tail'). R outliers::grubbs.test(two.sided = TRUE) gives the same number while 2 n P <= 1; above 1 it
  //                     reports 2 - 2 n P (min(1, n P) doubled, then reflected), e.g. 0.3094 for -1, -1, 1, 1 where the bound is 1.
  //   grubbs_iterative  the same test again on what is left after setting each flagged value aside (inside the procedure only);
  //                     alpha is not adjusted across the steps and two or more outliers can hide each other (masking)
  //   dixon             Dixon's Q = r10 = gap / range at each end, n 3 to 30, against the two-sided critical values DIXON_Q
  function outliers(input, options = {}) {
    const an = 'outliers', o = options || {};
    const groups = Array.isArray(input) && input.length && input.every(g => g && typeof g === 'object' && !Array.isArray(g)) ? input
      : Array.isArray(input) ? [{ name: null, values: input }] : null;
    if (!groups || groups.some(g => !Array.isArray(g.values))) return refuse(an, 'values_not_numbers');
    const method = o.method === undefined || o.method === null ? 'hampel' : o.method;
    if (!['hampel', 'grubbs', 'grubbs_iterative', 'dixon'].includes(method)) return refuse(an, 'bad_method', { allowed: ['hampel', 'grubbs', 'grubbs_iterative', 'dixon'] });
    const alpha = o.alpha === undefined || o.alpha === null ? ALPHA : o.alpha;
    const k = o.k === undefined || o.k === null ? HAMPEL_K : o.k;
    if (method === 'hampel' ? !(typeof k === 'number' && Number.isFinite(k) && k > 0) : false) return refuse(an, 'bad_k');
    if (method === 'dixon' ? !(alpha in DIXON_Q) || typeof alpha !== 'number' : method !== 'hampel' && !(typeof alpha === 'number' && alpha > 0 && alpha < 1))
      return refuse(an, 'bad_alpha', method === 'dixon' ? { allowed: [0.1, 0.05, 0.01] } : {});
    const kept = [];
    for (const g of groups) {
      const rows = []; let lost = 0;
      for (let i = 0; i < g.values.length; i++) {
        const v = g.values[i];
        if (v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v))) { lost++; continue; }
        if (typeof v !== 'number' || !Number.isFinite(v)) return refuse(an, 'values_not_numbers');
        rows.push({ row: i, value: v });
      }
      kept.push({ name: g.name === undefined ? null : g.name, rows, lost });
    }
    const spread = rows => { let lo = Infinity, hi = -Infinity; for (const r of rows) { if (r.value < lo) lo = r.value; if (r.value > hi) hi = r.value; } return hi - lo; };
    const TOO_LARGE = 'values_too_large_to_compute';   // a range, sum or square beyond the largest number: refused, never a made-up statistic
    const untestable = rows => rows.length < 3 ? 'too_few_values' : !(spread(rows) > 0) ? 'a_group_has_no_spread' : !Number.isFinite(spread(rows)) ? TOO_LARGE : null;
    // one Grubbs test on rows (3+ values with spread)
    const grubbsOnce = rows => {
      const n = rows.length, x = rows.map(r => r.value), m = mean(x), s = Math.sqrt(variance(x));
      if (!Number.isFinite(m) || !Number.isFinite(s) || !(s > 0)) return null;
      // values equally far from the mean (to 1e-12 of the distance, so rounding in the mean does not pick between them): the first row is the suspect
      const dev = x.map(v => Math.abs(v - m)), far = dev.reduce((a, d) => (d > a ? d : a), 0);
      const at = dev.findIndex(d => d >= far * (1 - 1e-12)), tied = dev.filter(d => d >= far * (1 - 1e-12)).length;
      const G = dev[at] / s, t = B.t_quantile(1 - alpha / (2 * n), n - 2);
      const critical = (n - 1) / Math.sqrt(n) * Math.sqrt(t * t / (n - 2 + t * t));
      const den = (n - 1) * (n - 1) - n * G * G;
      const p = den <= 0 ? 0 : Math.min(1, 2 * n * B.t_sf(Math.sqrt(n * (n - 2) * G * G / den), n - 2));
      return { n, mean: m, sd: s, row: rows[at].row, value: rows[at].value, G, critical, p, flagged: G > critical, ...(tied > 1 ? { tiedForFarthest: tied } : {}) };
    };
    const warn = new Set(), flagged = [];
    const out = kept.map((g, gi) => {
      const base = { name: g.name, n: g.rows.length, lost: g.lost }, why = untestable(g.rows);
      const flag = (row, value, statistic, statisticValue, more = {}) => { const f = { row, value, statistic, statisticValue, ...more }; flagged.push({ group: g.name, groupIndex: gi, ...f, rule: method }); return f; };
      if (why) return { ...base, tested: false, reason: why, flags: [] };
      if (method === 'hampel') {
        const x = g.rows.map(r => r.value), med = median(x), mad = median(x.map(v => Math.abs(v - med))), scaled = MAD_SCALE * mad;
        if (![med, mad, med - k * scaled, med + k * scaled].every(Number.isFinite)) return { ...base, tested: false, reason: TOO_LARGE, flags: [] };
        if (!(mad > 0)) return { ...base, tested: false, reason: 'mad_is_zero', median: med, mad, flags: [] };   // more than half the values are the same
        return { ...base, tested: true, median: med, mad, scaledMad: scaled, lower: med - k * scaled, upper: med + k * scaled,
          flags: g.rows.filter(r => Math.abs(r.value - med) / scaled > k).map(r => flag(r.row, r.value, 'robust_z', Math.abs(r.value - med) / scaled)) };
      }
      if (method === 'grubbs') {
        const t = grubbsOnce(g.rows);
        if (!t) return { ...base, tested: false, reason: TOO_LARGE, flags: [] };
        return { ...base, tested: true, mean: t.mean, sd: t.sd, suspect: { row: t.row, value: t.value }, G: t.G, critical: t.critical, p: t.p, df: t.n - 2,
          ...(t.tiedForFarthest ? { tiedForFarthest: t.tiedForFarthest } : {}), flags: t.flagged ? [flag(t.row, t.value, 'G', t.G, { critical: t.critical, p: t.p })] : [] };
      }
      if (method === 'grubbs_iterative') {
        let left = g.rows.slice(), stopped = null; const steps = [], flags = [];
        for (;;) {
          const stop = untestable(left);
          if (stop) { stopped = stop === 'too_few_values' ? 'fewer_than_3_left' : 'no_spread_left'; break; }
          const t = grubbsOnce(left);
          if (!t) { if (!steps.length) return { ...base, tested: false, reason: TOO_LARGE, flags: [] }; stopped = TOO_LARGE; break; }
          steps.push({ step: steps.length + 1, n: t.n, row: t.row, value: t.value, G: t.G, critical: t.critical, p: t.p, flagged: t.flagged });
          if (!t.flagged) { stopped = 'not_flagged'; break; }
          flags.push(flag(t.row, t.value, 'G', t.G, { critical: t.critical, p: t.p, step: steps.length }));
          left = left.filter(r => r.row !== t.row);
        }
        return { ...base, tested: true, steps, stopped, flags };
      }
      // dixon
      if (g.rows.length > DIXON_N_MAX) return { ...base, tested: false, reason: 'dixon_needs_3_to_30_values', flags: [] };
      const s = g.rows.slice().sort((a, b) => a.value - b.value || a.row - b.row), n = s.length, range = s[n - 1].value - s[0].value;
      const qLow = (s[1].value - s[0].value) / range, qHigh = (s[n - 1].value - s[n - 2].value) / range;
      const critical = DIXON_Q[alpha][n - 3], high = s.find(r => r.value === s[n - 1].value);
      const flags = [];
      if (qLow > critical) flags.push(flag(s[0].row, s[0].value, 'Q', qLow, { critical, end: 'low' }));
      if (qHigh > critical) flags.push(flag(high.row, high.value, 'Q', qHigh, { critical, end: 'high' }));
      return { ...base, tested: true, Q: Math.max(qLow, qHigh), qLow, qHigh, low: { row: s[0].row, value: s[0].value }, high: { row: high.row, value: high.value }, critical, p: null, pReason: 'table_only', flags };
    });
    const tested = out.filter(g => g.tested);
    const rule = method === 'hampel' ? { id: 'hampel', centre: 'median', k, madScale: MAD_SCALE, flagIf: 'abs(value - median) > k * madScale * MAD' }
      : method === 'dixon' ? { id: 'dixon_q', ratio: 'r10', sides: 'two', alpha, n: [3, DIXON_N_MAX], flagIf: 'gap / range > critical, at each end', criticalSource: DIXON_SOURCE }
      : { id: method, sides: 'two', alpha, flagIf: 'G > critical', critical: 't_distribution_alpha_over_2n', p: 'bound_min_1_2n_tail', ...(method === 'grubbs_iterative' ? { alphaAdjustedAcrossSteps: false } : {}) };
    if (!tested.length) return refuse(an, out[0].reason, { method, rule, groups: out, removed: 0 });
    for (const g of out) if (!g.tested) warn.add('group_not_tested_' + g.reason);
    if (method === 'grubbs_iterative') warn.add('iterative_grubbs_can_mask');
    const notes = method === 'hampel' ? [] : method === 'dixon' ? ['assumes_normal_values', 'two_outliers_at_one_end_can_mask']
      : ['assumes_normal_values', method === 'grubbs' ? 'tests_one_suspect_two_or_more_can_mask' : 'alpha_not_adjusted_across_steps'];
    return { ok: true, analysis: an, method, action: 'flag_only', removed: 0, rule, flagged, groups: out,
      counts: { byGroup: out.map(g => g.n), total: sum(out.map(g => g.n)), lost: out.map(g => g.lost), flagged: flagged.length }, warnings: [...warn], notes };
  }

  return { student, studentLean, anova, onesample, logonesample, wilcoxon1, binomial, chisqgof, outliers, poissonrate, poissondispersion, rateratio, garwood, studentMoments, onesampleMoments, anovaMoments, exactMultinomial, binomP, binomCentralP, clopperPearson, wilsonCi,
    ANALYSES: ['student', 'anova', 'onesample', 'logonesample', 'wilcoxon1', 'binomial', 'chisqgof', 'outliers', 'poissonrate', 'poissondispersion', 'rateratio'] };
}

let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const [B, mvt, R] = await Promise.all([loadBoost(options.distBytes), loadMvt(options.distBytes), loadResults(options)]);
    await ranks.load(options.distBytes);
    if (!globalThis.Stats) await import('../../source/web/stats.js');
    return createBasic({ B, mvt, Stats: globalThis.Stats, R });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
