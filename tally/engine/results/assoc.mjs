// Tally engine, results for two measures on the same units: correlation and agreement. The numbers behind
// one result screen each for the tester ids pearson, spearman, blandaltman, kappa, wkappa, icc and regression.
// Also the engine ids deming and wdeming (a line with error in both measures; wiring of ../nls/deming.mjs).
// Also the engine id roc (a score against a two-level outcome: ROC curve, AUC with DeLong's SE, cut-off results).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas cited beside each part.
// Same result-object contract as README.md (keys, numbers and reason codes only, no visible words).
//
//   const A = await load();
//   A.pearson(groups, { sesoi, missing, planned })        r, Fisher-z interval, exact t test on n - 2 df
//   A.spearman(groups, { sesoi, missing, planned })       rho, Bonett-Wright (2000) interval from 10 pairs, P from stats.js
//   A.blandAltman(groups, { sesoi, missing, planned })    bias and limits of agreement with intervals (engine/plotdata)
//   A.kappa(groups, { sesoi, levels, missing, planned })  Cohen's kappa, Fleiss-Cohen-Everitt (1969) standard errors
//   A.wkappa(groups, { weights, sesoi, levels, ... })     weighted kappa, 'linear' (default, as the tester) or 'quadratic'
//   A.icc(groups, { sesoi, missing, planned })            ICC(A,1) two-way random, absolute agreement (McGraw and Wong 1996),
//                                                         with ICC(A,k), ICC(C,1), ICC(C,k) under forms; k >= 2 columns
//   A.regression(groups, { sesoi, log, missing, planned }) least-squares line of the second on the first; log: 'both' on natural logs
//   A.deming(groups, { errorRatio, weighted, sesoi, missing, planned }) Deming line of the second (test method) on the first
//                                                         (reference method), error in both; weighted: Linnet's constant-CV form
//   A.roc(groups, { positive, direction, cutoff, sesoi, missing, planned }) groups = [score, outcome]; ROC points, AUC (DeLong), cut-off table
//
// Input: groups = [{ name, values }], two groups ALIGNED BY UNIT (value i of each group is unit i: the first and
// second measure, method or rater). A pair with either value lost (null, undefined, '', NaN) leaves, and is
// counted in counts.lostPairs (icc takes k >= 2 columns; a unit with any cell lost leaves, counted in counts.lostUnits). The effect is about the second against the first: Bland-Altman bias is
// second minus first. kappa takes any labels (numbers or strings); wkappa takes numeric scores.
// sesoi is in the effect's own units (r, rho, kappa, or the measure for the bias); the class uses the
// 'difference' rule of results.mjs (null 0, bounds -sesoi..+sesoi).
import { oneSampleRule, lineRule, tableRule } from './normrule.mjs';
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import { create as createPlot } from '../plotdata/index.mjs';
import { load as loadBase, resultClass, pDisplay } from './results.mjs';
import { createDeming } from '../nls/deming.mjs';
import { fleissCore, krippendorffCore } from './agreement.mjs';

const ALPHA = 0.05, LEVEL = 0.95, MIN_PAIRS_RHO_INTERVAL = 10;
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const broad = c => (/^C[123]$|C0_difference/.test(c) ? 'difference' : /^C[45]$|C0_inconclusive/.test(c) ? 'inconclusive' : c);
const lost = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
const isNum = v => typeof v === 'number' && Number.isFinite(v);
// min and max by loop: spreading a data-sized array into Math.max overflows the stack past about 125,000 values
const minOf = a => { let m = Infinity; for (const v of a) if (v < m) m = v; return m; };
const maxOf = a => { let m = -Infinity; for (const v of a) if (v > m) m = v; return m; };
const pClass = p => (p < ALPHA ? 'C0_difference' : 'C0_inconclusive');
// Exact two-sided Mann-Whitney P for U (no ties), as R wilcox.test: twice the smaller tail, at most 1.
// The null distribution of U by counting: the items in ascending order, each a positive (adding the negatives
// below it) or a negative; ways[k][u] = orderings so far with k positives and statistic u.
function mannWhitneyExactP(U, m, n) {
  const top = m * n;
  let ways = Array.from({ length: m + 1 }, () => new Float64Array(top + 1)); ways[0][0] = 1;
  for (let i = 0; i < m + n; i++) {
    const next = Array.from({ length: m + 1 }, () => new Float64Array(top + 1));
    for (let k = Math.max(0, i - n); k <= Math.min(i, m); k++) {
      const row = ways[k], below = i - k; // negatives so far
      for (let u = 0; u <= top; u++) {
        const c = row[u]; if (c === 0) continue;
        if (below < n) next[k][u] += c;                       // this item is a negative
        if (k < m && u + below <= top) next[k + 1][u + below] += c; // a positive: above `below` negatives
      }
    }
    ways = next;
  }
  const d = ways[m]; let total = 0, lower = 0, upper = 0;
  for (let u = 0; u <= top; u++) { total += d[u]; if (u <= U) lower += d[u]; if (u >= U) upper += d[u]; }
  return Math.min(1, 2 * (U > top / 2 ? upper : lower) / total);
}

export function createAssoc({ B, Stats, P }) {
  const Z = B.norm_quantile(1 - (1 - LEVEL) / 2);

  // ---------- input ----------
  // Returns { a, b, lostPairs, n0 } or a refusal. numeric: values must be finite numbers.
  function pairs(analysis, groups, options, numeric) {
    if (!Array.isArray(groups) || groups.length !== 2) return refuse(analysis, 'wrong_number_of_groups');
    if (groups.some(g => !g || !Array.isArray(g.values))) return refuse(analysis, 'values_not_numbers');
    const [g1, g2] = groups;
    if (g1.values.length !== g2.values.length) return refuse(analysis, 'unaligned_pairs');
    const a = [], b = [];
    let lostPairs = 0;
    for (let i = 0; i < g1.values.length; i++) {
      const x = g1.values[i], y = g2.values[i];
      if (lost(x) || lost(y)) { lostPairs++; continue; }
      if (numeric && (!isNum(x) || !isNum(y))) return refuse(analysis, 'values_not_numbers');
      if (!numeric && !(isNum(x) || typeof x === 'string') || !numeric && !(isNum(y) || typeof y === 'string')) return refuse(analysis, 'values_not_categories');
      a.push(x); b.push(y);
    }
    const bad = badOptions(analysis, options); if (bad) return bad;
    return { a, b, lostPairs };
  }
  function badOptions(analysis, options) {
    const m = options.missing;
    if (m && (!Array.isArray(m.counts) || m.counts.length !== 1 || !Number.isInteger(m.counts[0]) || m.counts[0] < 0
      || !['unrelated', 'possibly_related', 'died'].includes(m.reason))) return refuse(analysis, 'bad_missing_counts');
    if (options.planned !== undefined && options.planned !== null && !(Number.isInteger(options.planned) && options.planned >= 0)
      && !(Array.isArray(options.planned) && options.planned.length === 1 && Number.isInteger(options.planned[0]))) return refuse(analysis, 'bad_planned_counts');
    return null;
  }
  const counts = (n, lostPairs, opt) => ({ pairs: n, lostPairs, total: n,
    ...(opt.planned !== undefined && opt.planned !== null ? { planned: Array.isArray(opt.planned) ? opt.planned[0] : opt.planned } : {}),
    ...(opt.missing ? { missing: opt.missing.counts[0], missingReason: opt.missing.reason } : {}) });
  const describe = (g, v) => ({ name: g.name, n: v.length, mean: mean(v), sd: v.length > 1 ? Math.sqrt(variance(v)) : NaN, median: median(v) });
  function shapiroCheck(id, on, values) {
    const sw = Stats.shapiroWilk(values);
    if (!sw.ok) return { id, method: 'shapiro_wilk', on, outcome: 'not_computable', reason: sw.status || 'not_computable', n: values.length, switchesTest: false };
    return { id, method: 'shapiro_wilk', on, statistic: 'W', value: sw.W, p: sw.p, threshold: ALPHA, outcome: sw.state, n: values.length, switchesTest: false };
  }
  // Residuals of the least-squares line of the second measure on the first (the shape Pearson's interval assumes).
  function lineResiduals(x, y) {
    const mx = mean(x), my = mean(y), kx = sizeOf(x, mx), ky = sizeOf(y, my);
    let sxy = 0, sxx = 0;
    for (let i = 0; i < x.length; i++) { const dx = (x[i] - mx) / kx; sxy += dx * ((y[i] - my) / ky); sxx += dx * dx; }
    const s = sxy / sxx;
    return y.map((v, i) => (v - my) / ky - s * ((x[i] - mx) / kx));   // in units of ky: Shapiro-Wilk does not depend on the unit
  }
  const noSpread = v => !(maxOf(v) > minOf(v));
  // The largest distance of a value from m: deviations are divided by it before any product, so that sums of squares of
  // values near 1e-90 or 1e80 neither underflow to 0 nor overflow (R cor: 0.9827076 at every scale).
  const sizeOf = (v, m) => { let k = 0; for (let i = 0; i < v.length; i++) { const d = Math.abs(v[i] - m); if (d > k) k = d; } return k > 0 && Number.isFinite(k) ? k : 1; };

  // ---------- Pearson ----------
  // r = Sxy / sqrt(Sxx Syy); t = r sqrt((n - 2)/(1 - r^2)) on n - 2 df, P from Boost's t (exact under bivariate
  // normality); interval tanh(atanh r +- z / sqrt(n - 3)) (Fisher 1921), as R's cor.test. Needs n >= 4 for the interval.
  function pearsonCore(x, y) {
    const n = x.length, mx = mean(x), my = mean(y), kx = sizeOf(x, mx), ky = sizeOf(y, my);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { const dx = (x[i] - mx) / kx, dy = (y[i] - my) / ky; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    const r = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy))), df = n - 2;
    const t = Math.abs(r) < 1 ? r * Math.sqrt(df / (1 - r * r)) : Math.sign(r) * Infinity;
    const p = Math.abs(r) < 1 ? Math.min(1, 2 * B.t_sf(Math.abs(t), df)) : 0;
    let ci = [NaN, NaN];
    if (n > 3) ci = Math.abs(r) < 1 ? [Math.tanh(Math.atanh(r) - Z / Math.sqrt(n - 3)), Math.tanh(Math.atanh(r) + Z / Math.sqrt(n - 3))] : [r, r];
    return { r, t, df, p, ci, n };
  }

  /** Pearson's correlation of the second measure with the first. Sensitivity fixed in advance: Spearman's rho. */
  function pearson(groups, options = {}) {
    const q = pairs('pearson', groups, options, true); if (q.ok === false) return q;
    const { a, b, lostPairs } = q, n = a.length;
    if (n < 3) return refuse('pearson', 'fewer_than_3_pairs', { resultClass: 'C7', counts: counts(n, lostPairs, options) });
    if (noSpread(a) || noSpread(b)) return refuse('pearson', 'a_group_has_no_spread', { counts: counts(n, lostPairs, options) });
    const c = pearsonCore(a, b);
    const effect = { kind: 'correlation', estimate: c.r, ci: c.ci, level: LEVEL, of: [1, 0], method: 'pearson_fisher_z' };
    const cls = n > 3 ? resultClass(c.ci, 'difference', options.sesoi) : pClass(c.p);
    const out = { ok: true, analysis: 'pearson', scale: 'raw', groups: groups.map((g, i) => describe(g, i ? b : a)), effect,
      standardised: { kind: 'r_squared', estimate: c.r * c.r },
      test: { statistic: 't', value: Number.isFinite(c.t) ? c.t : null, ...(Number.isFinite(c.t) ? {} : { valueReason: 'correlation_is_plus_or_minus_1' }), df: c.df, sided: 'two', alpha: ALPHA, method: 'exact_t', ...pDisplay(c.p) },
      resultClass: cls, ...(n > 3 ? {} : { intervalReason: 'interval_needs_4_pairs' }),
      checks: [lineRule('residuals_of_line_of_second_on_first', n) || shapiroCheck('residual_shape', 'residuals_of_line_of_second_on_first', lineResiduals(a, b))], counts: counts(n, lostPairs, options) };
    const s = spearman(groups, { sesoi: null });
    out.sensitivity = s.ok
      ? { id: 'spearman', basis: 'ranks_fixed_in_advance', result: { effect: s.effect, test: s.test, resultClass: s.resultClass, ...(s.intervalReason ? { intervalReason: s.intervalReason } : {}) }, sameClass: broad(s.resultClass) === broad(n > 3 ? resultClass(c.ci, 'difference', null) : pClass(c.p)) }
      : { id: null, reason: s.reason };
    return out;
  }

  // ---------- Spearman ----------
  // rho = Pearson's r of the mid-ranks (as R and SciPy). P from stats.js (exact for n <= 20 without ties, exact
  // over every ordering with ties and n <= 9, AS 89 Edgeworth for 21..1290 without ties, else t on n - 2 df).
  // Interval: Bonett and Wright (2000), tanh(atanh rho +- z sqrt((1 + rho^2/2)/(n - 3))), shown from 10 pairs
  // (QUESTIONS.md, 19 November 2026: two agents, both Bonett-Wright and both a 10-pair minimum). Below 10 the
  // class is from P alone (C0_*), never against the SESOI.
  function spearman(groups, options = {}) {
    const q = pairs('spearman', groups, options, true); if (q.ok === false) return q;
    const { a, b, lostPairs } = q, n = a.length;
    if (n < 3) return refuse('spearman', 'fewer_than_3_pairs', { resultClass: 'C7', counts: counts(n, lostPairs, options) });
    if (noSpread(a) || noSpread(b)) return refuse('spearman', 'a_group_has_no_spread', { counts: counts(n, lostPairs, options) });
    const s = Stats.spearman(a, b);
    if (!s.ok) return refuse('spearman', s.status || 'not_computable', { counts: counts(n, lostPairs, options) });
    const rho = s.rho, method = { 'spearman/exact': 'exact', 'spearman/permutation': 'exact_permutation_with_ties', 'spearman/edgeworth': 'edgeworth_as89',
      'spearman/t-approximation': 't_approximation' }[s.method] || s.method;
    let ci = [NaN, NaN], intervalReason;
    if (n < MIN_PAIRS_RHO_INTERVAL) intervalReason = 'interval_needs_10_pairs';
    else if (Math.abs(rho) >= 1) intervalReason = 'rho_is_plus_or_minus_1';
    else { const h = Z * Math.sqrt((1 + rho * rho / 2) / (n - 3)), z = Math.atanh(rho); ci = [Math.tanh(z - h), Math.tanh(z + h)]; }
    const effect = { kind: 'correlation', estimate: rho, ci, level: LEVEL, of: [1, 0], method: 'spearman_bonett_wright' };
    const cls = intervalReason ? pClass(s.p) : resultClass(ci, 'difference', options.sesoi);
    const ties = new Set(a).size < n || new Set(b).size < n;
    return { ok: true, analysis: 'spearman', scale: 'ranks', groups: groups.map((g, i) => describe(g, i ? b : a)), effect,
      test: { statistic: s.S !== undefined ? 'S' : 'rho', value: s.S !== undefined ? s.S : rho, df: method === 't_approximation' ? s.df : null, sided: 'two', alpha: ALPHA, method,
        ...pDisplay(s.p), ...(s.pBound ? { pBound: 'below_0_001' } : {}) },
      resultClass: cls, ...(intervalReason ? { intervalReason } : {}),
      checks: [{ id: 'ties', on: 'either_measure', outcome: ties ? 'ties_present' : 'no_ties', switchesTest: false }],
      counts: counts(n, lostPairs, options), sensitivity: { id: null, reason: 'none_named_for_ranks' } };
  }

  // ---------- Bland-Altman ----------
  // Numbers from engine/plotdata blandAltman (Bland and Altman 1986, 1999) with a = second, b = first, so the
  // difference is second minus first. Bias interval t on n - 1 df; limits bias +- z s; their intervals use the
  // approximate SE s sqrt(1/n + z^2/(2(n - 1))) with t. limitsWithinSesoi: the outer interval ends of both limits
  // lie inside -sesoi..+sesoi (the agreement question); the class is from the bias interval (policy 4.2).
  // Sensitivity fixed in advance: the analysis on natural logs (ratios), when every value is positive.
  function blandAltman(groups, options = {}) {
    const q = pairs('blandaltman', groups, options, true); if (q.ok === false) return q;
    const { a, b, lostPairs } = q, n = a.length;
    if (n < 3) return refuse('blandaltman', 'fewer_than_3_pairs', { resultClass: 'C7', counts: counts(n, lostPairs, options) });
    const d = b.map((v, i) => v - a[i]);
    if (noSpread(d)) return refuse('blandaltman', 'no_spread', { counts: counts(n, lostPairs, options) });
    const ba = P.blandAltman(b, a, { level: LEVEL });
    if (!(ba.seMeanDiff > 0)) return refuse('blandaltman', 'no_spread', { counts: counts(n, lostPairs, options) });   // spread so small its square underflows (crash sweep C2)
    const effect = { kind: 'difference', estimate: ba.meanDiff, ci: ba.ciMeanDiff, level: LEVEL, of: [1, 0], method: 'bland_altman_bias' };
    const t = ba.meanDiff / ba.seMeanDiff, p = Math.min(1, 2 * B.t_sf(Math.abs(t), ba.df));
    const sesoi = options.sesoi, has = isNum(sesoi) && sesoi > 0;
    const pb = ba.proportionalBias;
    const out = { ok: true, analysis: 'blandaltman', scale: 'raw', groups: groups.map((g, i) => describe(g, i ? b : a)), effect,
      limits: { k: ba.k, sd: ba.sd, se: ba.seLimit, lower: { estimate: ba.limits[0], ci: ba.ciLowerLimit }, upper: { estimate: ba.limits[1], ci: ba.ciUpperLimit } },
      limitsWithinSesoi: has ? (ba.ciLowerLimit[0] > -sesoi && ba.ciUpperLimit[1] < sesoi) : null,
      test: { statistic: 't', value: t, df: ba.df, se: ba.seMeanDiff, sided: 'two', alpha: ALPHA, method: 'one_sample_t_on_differences', ...pDisplay(p) },
      resultClass: resultClass(ba.ciMeanDiff, 'difference', sesoi),
      checks: [oneSampleRule('differences', n, 'pairs') ? { ...oneSampleRule('differences', n, 'pairs'), id: 'difference_shape' } : shapiroCheck('difference_shape', 'differences', d),
        pb && pb.slope !== undefined
          ? { id: 'proportional_bias', method: 'regression_of_difference_on_mean', statistic: 'slope', value: pb.slope, ci: pb.ciSlope, p: pb.p, threshold: ALPHA, outcome: pb.p < ALPHA ? 'trend' : 'no_trend', switchesTest: false }
          : { id: 'proportional_bias', method: 'regression_of_difference_on_mean', outcome: 'not_computable', reason: pb && pb.reason, switchesTest: false }],
      points: ba.points, counts: counts(n, lostPairs, options) };
    if (a.every(v => v > 0) && b.every(v => v > 0)) {
      const L = P.blandAltman(b, a, { level: LEVEL, log: true });
      const c = resultClass(L.ratio.ci, 'ratio', null);
      out.sensitivity = { id: 'log_scale', basis: 'ratio_fixed_in_advance', result: { effect: { kind: 'ratio', estimate: L.ratio.mean, ci: L.ratio.ci, level: LEVEL, of: [1, 0], method: 'bland_altman_on_natural_logs' },
        limits: { lower: { estimate: L.ratio.limits[0], ci: L.ratio.ciLowerLimit }, upper: { estimate: L.ratio.limits[1], ci: L.ratio.ciUpperLimit } }, resultClass: c },
      sameClass: broad(c) === broad(resultClass(ba.ciMeanDiff, 'difference', null)) };
    } else out.sensitivity = { id: null, reason: 'log_needs_positive_values' };
    return out;
  }

  // ---------- Lin's concordance correlation ----------
  // Lin (1989, Biometrics 45: 255-268, with n - 2 as in its published correction): rho_c = 2 s_xy / (s_x^2 + s_y^2 + (m_x - m_y)^2), the
  // variances and covariance divided by n. rho_c = r C_b: r Pearson's correlation (precision), C_b = 2 / (v + 1/v + u^2)
  // the bias correction (accuracy), v = s_y / s_x (scale shift), u = (m_y - m_x) / sqrt(s_x s_y) (location shift).
  // Interval as DescTools::CCC(ci = "z-transform") and epiR::epi.ccc: on Fisher's z = atanh(rho_c), with Lin's asymptotic
  // variance of rho_c, [(1 - r^2) p^2 (1 - p^2) / r^2 + 2 p^3 (1 - p) u^2 / r - p^4 u^4 / (2 r^2)] / (n - 2), p = rho_c,
  // written with p = r C_b so that r = 0 divides nothing; se(z) = se(rho_c) / (1 - p^2); back by tanh.
  // Perfect agreement or its mirror (|rho_c| = 1): the interval is the point. Symmetric in the two measures.
  /** Lin's concordance correlation coefficient of two measures of the same units, with its 95% interval. */
  function ccc(groups, options = {}) {
    const q = pairs('ccc', groups, options, true); if (q.ok === false) return q;
    const { a, b, lostPairs } = q, n = a.length, cnt = counts(n, lostPairs, options);
    if (n < 3) return refuse('ccc', 'fewer_than_3_pairs', { resultClass: 'C7', counts: cnt });
    if (noSpread(a) || noSpread(b)) return refuse('ccc', 'a_group_has_no_spread', { counts: cnt });
    // one unit for both measures (rho_c does not change when both are multiplied by the same number): the larger of the two
    // spreads and the distance between the means, so that no square underflows or overflows
    const mx = mean(a), my = mean(b), k0 = Math.max(sizeOf(a, mx), sizeOf(b, my), Math.abs(my - mx)), k = Number.isFinite(k0) ? k0 : 1, gap = (my - mx) / k;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { const dx = (a[i] - mx) / k, dy = (b[i] - my) / k; sxy += dx * dy / n; sxx += dx * dx / n; syy += dy * dy / n; }
    const den = sxx + syy + gap ** 2, sxsy = Math.sqrt(sxx * syy) || Math.sqrt(sxx) * Math.sqrt(syy);
    if (!(sxsy > 0) || !Number.isFinite(den)) return refuse('ccc', 'a_group_has_no_spread', { counts: cnt });
    const clip = v => Math.max(-1, Math.min(1, v));
    const p = clip(2 * sxy / den), r = clip(sxy / sxsy), cb = 2 * sxsy / den, u = gap / Math.sqrt(sxsy), u2 = u * u;
    const varP = ((1 - r * r) * cb * cb * (1 - p * p) + 2 * cb ** 3 * r * r * (1 - p) * u2 - cb ** 4 * r * r * u2 * u2 / 2) / (n - 2);
    let ci, seZ = null;
    if (Math.abs(p) === 1) ci = [p, p];
    else if (!(varP >= 0)) ci = [NaN, NaN];
    else { seZ = Math.sqrt(varP) / (1 - p * p); ci = [Math.tanh(Math.atanh(p) - Z * seZ), Math.tanh(Math.atanh(p) + Z * seZ)]; }
    return { ok: true, analysis: 'ccc', scale: 'raw', groups: groups.map((g, i) => describe(g, i ? b : a)),
      effect: { kind: 'concordance', estimate: p, ci, level: LEVEL, of: [1, 0], method: 'lin_1989_fisher_z', seZ },
      pearson: r, biasCorrection: cb, locationShift: u, scaleShift: Math.sqrt(syy / sxx), counts: cnt };
  }

  // ---------- kappa ----------
  // Cohen (1960, 1968) kappa with agreement weights w_ij: none (identity), linear 1 - |s_i - s_j| / span,
  // quadratic 1 - (s_i - s_j)^2 / span^2, s the category scores. Standard errors of Fleiss, Cohen and Everitt
  // (1969): the interval kappa +- z SE uses the variance at the estimate, the z test the variance under no
  // agreement beyond chance (as statsmodels cohens_kappa and stats.js cohenKappa, whose unweighted and linear
  // numbers the tests match). Edge cases as stats.js: expected agreement 1 gives no kappa; one rater using a
  // single category gives kappa 0 with no test and no interval. The Wald interval is not clipped to -1..1 (as statsmodels).
  function kappaCore(t, sc, weights) {
    const k = t.length, n = sum(t.map(sum)), span = maxOf(sc) - minOf(sc);
    const w = (i, j) => (weights === 'linear' ? 1 - Math.abs(sc[i] - sc[j]) / span : weights === 'quadratic' ? 1 - ((sc[i] - sc[j]) / span) ** 2 : i === j ? 1 : 0);
    const p = t.map(r => r.map(v => v / n)), pr = p.map(sum), pc = p[0].map((_, j) => sum(p.map(r => r[j])));
    let po = 0, pe = 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { po += w(i, j) * p[i][j]; pe += w(i, j) * pr[i] * pc[j]; }
    const base = { observed: po, expected: pe, n };
    if (!(pe < 1 - 1e-15)) return { ...base, kappa: NaN, reason: 'expected_agreement_is_1' };
    const used = a => a.filter(v => v > 0).length;
    if (used(pr) === 1 || used(pc) === 1) return { ...base, kappa: 0, se: 0, se0: 0, reason: 'one_rater_used_one_category' };
    const kappa = (po - pe) / (1 - pe);
    const wr = pr.map((_, i) => sum(pc.map((c, j) => c * w(i, j)))), wc = pc.map((_, j) => sum(pr.map((r, i) => r * w(i, j))));
    let a1 = 0, a0 = 0;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
      const u = w(i, j) - (wr[i] + wc[j]) * (1 - kappa), v = w(i, j) - (wr[i] + wc[j]);
      a1 += p[i][j] * u * u; a0 += pr[i] * pc[j] * v * v;
    }
    const den = n * (1 - pe) ** 2;
    const se = Math.sqrt(Math.max(0, (a1 - (kappa - pe * (1 - kappa)) ** 2) / den)), se0 = Math.sqrt(Math.max(0, (a0 - pe * pe) / den));
    return { ...base, kappa, se, se0 };
  }

  function kappaAny(analysis, groups, options, weights) {
    const q = pairs(analysis, groups, options, weights !== 'none'); if (q.ok === false) return q;
    const { a, b, lostPairs } = q, n = a.length;
    if (n < 2) return refuse(analysis, 'fewer_than_2_pairs', { resultClass: 'C7', counts: counts(n, lostPairs, options) });
    // `scores` (weighted kappa): what the weights measure distance on. Cohen (1968) weights the categories of the
    // rating scale, so a category no rater used still counts as a step: the whole integer scale between the lowest and
    // highest score seen, or the levels given, or (non-integer scores) the distinct scores. R irr::kappa2 weights by
    // the rank of the categories that occur, so it differs when a category in between is unused.
    let levels = options.levels, scores = weights === 'none' ? null : 'levels_given';
    if (levels !== undefined) {
      if (!Array.isArray(levels) || levels.length < 2 || new Set(levels).size !== levels.length || (weights !== 'none' && !levels.every(isNum))) return refuse(analysis, 'bad_levels');
      if (a.concat(b).some(v => !levels.includes(v))) return refuse(analysis, 'value_not_in_levels');
    } else if (weights === 'none') {
      scores = null;
      levels = [...new Set(a.concat(b))].sort((x, y) => (String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0));
    } else {   // the whole integer scale from the lowest to the highest score seen (as the tester); else the distinct scores
      const all = a.concat(b), lo = minOf(all), hi = maxOf(all);
      const whole = all.every(Number.isInteger) && hi - lo <= 100;
      levels = whole ? Array.from({ length: hi - lo + 1 }, (_, i) => lo + i) : [...new Set(all)].sort((x, y) => x - y);
      scores = whole ? 'whole_integer_scale' : 'distinct_scores';
    }
    const idx = new Map(levels.map((v, i) => [v, i])), table = levels.map(() => levels.map(() => 0));
    for (let i = 0; i < n; i++) table[idx.get(a[i])][idx.get(b[i])]++;
    const sc = weights === 'none' ? levels.map((_, i) => i) : levels;
    const c = kappaCore(table, sc, weights);
    const method = weights === 'none' ? 'cohen_kappa_fce' : `weighted_kappa_${weights}_fce`;
    const shared = { table: { levels, counts: table, rows: 'first', columns: 'second' },
      agreement: { observed: c.observed, expected: c.expected }, counts: counts(n, lostPairs, options) };
    if (c.reason) return { ok: true, analysis, scale: 'categories', weights, effect: { kind: 'kappa', estimate: c.kappa, ci: [NaN, NaN], level: LEVEL, of: [1, 0], method },
      test: null, resultClass: 'not_computable', reason: c.reason, ...shared, checks: [], sensitivity: { id: null, reason: c.reason } };
    const ci = [c.kappa - Z * c.se, c.kappa + Z * c.se], z = c.se0 > 0 ? c.kappa / c.se0 : NaN, p = Number.isFinite(z) ? Math.min(1, 2 * B.norm_sf(Math.abs(z))) : NaN;
    const out = { ok: true, analysis, scale: 'categories', weights, effect: { kind: 'kappa', estimate: c.kappa, ci, level: LEVEL, of: [1, 0], method, se: c.se, ...(scores ? { scores } : {}) },
      test: Number.isFinite(z) ? { statistic: 'z', value: z, df: null, se0: c.se0, sided: 'two', alpha: ALPHA, method: 'z_under_no_agreement_beyond_chance', ...pDisplay(p) } : null,
      ...(Number.isFinite(z) ? {} : { testReason: 'z_not_defined_no_shared_category' }),
      resultClass: resultClass(ci, 'difference', options.sesoi), ...shared,
      checks: [{ id: 'pairs', on: 'units', value: n, threshold: 30, outcome: n < 30 ? 'few_pairs_interval_approximate' : 'enough_pairs', switchesTest: false }] };
    if (weights === 'none') out.sensitivity = { id: null, reason: 'none_named_for_kappa' };
    else if (options.noSensitivity) out.sensitivity = null;
    else {
      const other = weights === 'linear' ? 'quadratic' : 'linear', s = kappaAny(analysis, groups, { levels, noSensitivity: true }, other);
      out.sensitivity = s.ok && s.test ? { id: `${other}_weights`, basis: 'other_weights_fixed_in_advance', result: { effect: s.effect, test: s.test, resultClass: s.resultClass },
        sameClass: broad(s.resultClass) === broad(resultClass(ci, 'difference', null)) } : { id: null, reason: s.reason || 'not_computable' };
    }
    return out;
  }
  const kappa = (groups, options = {}) => kappaAny('kappa', groups, options, 'none');
  function wkappa(groups, options = {}) {
    const w = options.weights === undefined ? 'linear' : options.weights;
    if (w !== 'linear' && w !== 'quadratic') return refuse('wkappa', 'bad_weights');
    return kappaAny('wkappa', groups, options, w);
  }

  // ---------- ICC ----------
  // Two-way random effects, n units by k methods or raters (McGraw and Wong 1996, Psychol Methods 1:30-46, with the
  // correction, Psychol Methods 1:390; Shrout and Fleiss 1979, ICC(2,1) and ICC(2,k) for the agreement forms).
  // Mean squares MSR (units), MSC (methods), MSE (residual) from the two-way table without interaction.
  //   ICC(A,1) = (MSR - MSE) / (MSR + (k - 1) MSE + k (MSC - MSE) / n)   main result (QUESTIONS.md, 19 November 2026)
  //   ICC(A,k) = (MSR - MSE) / (MSR + (MSC - MSE) / n),  ICC(C,1) = (MSR - MSE) / (MSR + (k - 1) MSE),  ICC(C,k) = 1 - MSE / MSR
  // Intervals: agreement forms McGraw and Wong Table 7 (case 2A) with Satterthwaite v from ICC(A,1); the average form is
  // the Spearman-Brown step of the single bounds (algebraically McGraw-Wong's average bounds with that v; as psych::ICC).
  // Consistency forms from F0 = MSR / MSE on n - 1, (n - 1)(k - 1) df. F tests of rho = 0 for every form: F0 on those df.
  // Missing cells: a unit with any cell lost leaves (complete cases, as irr::icc), counted in counts.lostUnits.
  function icc(groups, options = {}) {
    const an = 'icc';
    if (!Array.isArray(groups) || groups.length < 2) return refuse(an, 'wrong_number_of_groups');
    if (groups.some(g => !g || !Array.isArray(g.values))) return refuse(an, 'values_not_numbers');
    const len = groups[0].values.length;
    if (groups.some(g => g.values.length !== len)) return refuse(an, 'unaligned_pairs');
    const k = groups.length, cols = groups.map(() => []);
    let lostUnits = 0;
    for (let i = 0; i < len; i++) {
      const row = groups.map(g => g.values[i]);
      if (row.some(lost)) { lostUnits++; continue; }
      if (!row.every(isNum)) return refuse(an, 'values_not_numbers');
      row.forEach((v, j) => cols[j].push(v));
    }
    const bad = badOptions(an, options); if (bad) return bad;
    const n = cols[0].length;
    const cnt = { units: n, lostUnits, raters: k, total: n,
      ...(options.planned !== undefined && options.planned !== null ? { planned: Array.isArray(options.planned) ? options.planned[0] : options.planned } : {}),
      ...(options.missing ? { missing: options.missing.counts[0], missingReason: options.missing.reason } : {}) };
    if (n < 3) return refuse(an, 'fewer_than_3_units', { resultClass: 'C7', counts: cnt });
    const all = cols.flat();
    if (noSpread(all)) return refuse(an, 'no_spread', { counts: cnt });
    const gm = mean(all), cm = cols.map(mean), rm = cols[0].map((_, i) => mean(cols.map(c => c[i])));
    const res = [];
    let sse = 0;
    for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) { const e = cols[j][i] - rm[i] - cm[j] + gm; res.push(e); sse += e * e; }
    const df1 = n - 1, dfc = k - 1, dfe = (n - 1) * (k - 1);
    const MSR = k * sum(rm.map(v => (v - gm) ** 2)) / df1, MSC = n * sum(cm.map(v => (v - gm) ** 2)) / dfc, MSE = sse / dfe;
    const a1 = (MSR - MSE) / (MSR + (k - 1) * MSE + k * (MSC - MSE) / n), ak = (MSR - MSE) / (MSR + (MSC - MSE) / n);
    const c1 = (MSR - MSE) / (MSR + (k - 1) * MSE), ck = (MSR - MSE) / MSR;
    const F0 = MSR / MSE, h = (1 - LEVEL) / 2;
    const okF = MSE > 0 && Number.isFinite(F0);
    const p0 = okF ? Math.min(1, B.f_sf(F0, df1, dfe)) : NaN;
    let ciA1 = [NaN, NaN], ciAk = [NaN, NaN], ciC1 = [NaN, NaN], ciCk = [NaN, NaN], v = NaN;
    if (okF) {
      // McGraw-Wong a and b both multiplied by n (1 - a1): v is unchanged by a common factor and stays finite as a1 -> 1
      const ac = k * a1, bc = n * (1 - a1) + k * a1 * (n - 1);
      v = (ac * MSC + bc * MSE) ** 2 / ((ac * MSC) ** 2 / dfc + (bc * MSE) ** 2 / dfe);
      if (Number.isFinite(v) && v > 0) {
        const FL = B.f_quantile(1 - h, df1, v), FU = B.f_quantile(1 - h, v, df1), D = k * MSC + (k * n - k - n) * MSE;
        ciA1 = [n * (MSR - FL * MSE) / (FL * D + n * MSR), n * (FU * MSR - MSE) / (D + n * FU * MSR)];
        // Spearman-Brown has a pole at -1/(k - 1): a single bound at or below it has no average counterpart (NaN, akNote)
        ciAk = ciA1.map(x => (x > -1 / (k - 1) ? k * x / (1 + (k - 1) * x) : NaN));
      }
      const FLc = F0 / B.f_quantile(1 - h, df1, dfe), FUc = F0 * B.f_quantile(1 - h, dfe, df1);
      ciC1 = [(FLc - 1) / (FLc + k - 1), (FUc - 1) / (FUc + k - 1)]; ciCk = [1 - 1 / FLc, 1 - 1 / FUc];
    }
    // Two conditions: the check is run on the n differences (n >= 12); three or more: on the residuals of the table when (n - 1)(k - 1) >= 40.
    const iccShape = r => { const on = k === 2 ? 'differences' : 'residuals_of_two_way_table', gate = tableRule(on, n, k);
      return gate || (k === 2 ? shapiroCheck('residual_shape', on, cols[1].map((v, i) => v - cols[0][i])) : { ...shapiroCheck('residual_shape', on, r), note: 'weak_at_small_n' }); };
    const test = okF ? { statistic: 'F', value: F0, df: [df1, dfe], sided: 'one', alpha: ALPHA, method: 'f_test_icc_0', ...pDisplay(p0) } : null;
    const form = (estimate, ci, method, extra = {}) => ({ estimate, ci, level: LEVEL, method, ...extra, ...(test ? { test } : {}) });
    const pole = -1 / (k - 1), akNote = !(a1 > pole) ? { note: 'single_estimate_below_minus_1_over_k_minus_1' }
      : Number.isNaN(ciAk[0]) && Number.isFinite(ciA1[0]) ? { note: 'lower_bound_below_minus_1_over_k_minus_1' } : {};
    const intervalReason = !okF ? 'no_residual_variation' : !(Number.isFinite(ciA1[0]) && Number.isFinite(ciA1[1])) ? 'interval_not_computable' : null;
    const pc = okF ? Math.min(1, B.f_sf(MSC / MSE, dfc, dfe)) : NaN;
    const out = { ok: true, analysis: an, scale: 'raw', groups: groups.map((g, j) => describe(g, cols[j])),
      effect: { kind: 'icc', estimate: a1, ci: ciA1, level: LEVEL, of: groups.map((_, j) => j).reverse(), method: 'icc_a1_two_way_random_absolute_single' },
      forms: { agreement_single: form(a1, ciA1, 'icc_a1_shrout_fleiss_2_1'), agreement_average: form(ak, ciAk, 'icc_ak_shrout_fleiss_2_k', akNote),
        consistency_single: form(c1, ciC1, 'icc_c1_shrout_fleiss_3_1'), consistency_average: form(ck, ciCk, 'icc_ck_shrout_fleiss_3_k') },
      anova: { msUnits: MSR, msRaters: MSC, msResidual: MSE, df: { units: df1, raters: dfc, residual: dfe }, satterthwaiteDf: v },
      test, resultClass: resultClass(ciA1, 'difference', options.sesoi), classNote: 'class_tests_icc_against_0_not_acceptable_agreement',
      ...(intervalReason ? { intervalReason } : {}),
      checks: [iccShape(res),
        okF ? { id: 'rater_effect', method: 'f_test_methods', statistic: 'F', value: MSC / MSE, df: [dfc, dfe], p: pc, threshold: ALPHA, outcome: pc < ALPHA ? 'systematic_difference' : 'no_systematic_difference', switchesTest: false }
          : { id: 'rater_effect', method: 'f_test_methods', outcome: 'not_computable', reason: 'no_residual_variation', switchesTest: false }],
      counts: cnt, sensitivity: { id: null, reason: 'none_named_for_icc' } };
    return out;
  }

  // ---------- regression ----------
  // Least squares of the second measure on the first (as R lm(y ~ x)): slope Sxy / Sxx, intercept, both with t
  // intervals on n - 2 df; R^2; t test of slope 0. log: 'both' fits ln(second) on ln(first) (slope = scaling exponent).
  // Ordinary least squares ignores error in the first measure (slope pulled towards 0), so it is not a method-comparison
  // tool; the check ols_ignores_error_in_first_measure says so. Sensitivity fixed in advance: Spearman's rho (as pearson),
  // sameClass comparing sign and significance only (both classes with sesoi null).
  function regression(groups, options = {}) {
    const an = 'regression';
    const lg = options.log === undefined || options.log === null || options.log === false ? null : options.log;
    if (lg !== null && lg !== 'both') return refuse(an, 'bad_log');
    const q = pairs(an, groups, options, true); if (q.ok === false) return q;
    const { lostPairs } = q, n = q.a.length;
    if (n < 3) return refuse(an, 'fewer_than_3_pairs', { resultClass: 'C7', counts: counts(n, lostPairs, options) });
    if (lg && (q.a.some(v => !(v > 0)) || q.b.some(v => !(v > 0)))) return refuse(an, 'log_needs_positive_values', { counts: counts(n, lostPairs, options) });
    const x = lg ? q.a.map(Math.log) : q.a, y = lg ? q.b.map(Math.log) : q.b;
    if (noSpread(x) || noSpread(y)) return refuse(an, 'a_group_has_no_spread', { counts: counts(n, lostPairs, options) });
    const mx = mean(x), my = mean(y);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    const slope = sxy / sxx, icpt = my - slope * mx, res = y.map((v, i) => v - icpt - slope * x[i]);
    const sse = sum(res.map(e => e * e)), df = n - 2, s2 = sse / df;
    const seS = Math.sqrt(s2 / sxx), seI = Math.sqrt(s2 * (1 / n + mx * mx / sxx)), tq = B.t_quantile(1 - (1 - LEVEL) / 2, df);
    const ci = [slope - tq * seS, slope + tq * seS], t = seS > 0 ? slope / seS : Math.sign(slope) * Infinity;
    const p = seS > 0 ? Math.min(1, 2 * B.t_sf(Math.abs(t), df)) : 0;
    const tI = seI > 0 ? icpt / seI : (icpt === 0 ? 0 : Math.sign(icpt) * Infinity);
    const pI = seI > 0 ? Math.min(1, 2 * B.t_sf(Math.abs(tI), df)) : (icpt === 0 ? 1 : 0);
    const out = { ok: true, analysis: an, scale: lg ? 'log' : 'raw', groups: groups.map((g, i) => describe(g, i ? q.b : q.a)),
      effect: { kind: 'slope', estimate: slope, ci, level: LEVEL, of: [1, 0], se: seS, method: lg ? 'least_squares_slope_log_log' : 'least_squares_slope' },
      intercept: { estimate: icpt, ci: [icpt - tq * seI, icpt + tq * seI], se: seI, t: tI, ...pDisplay(pI) },
      standardised: { kind: 'r_squared', estimate: 1 - sse / syy }, residualSd: Math.sqrt(s2),
      test: { statistic: 't', value: t, df, sided: 'two', alpha: ALPHA, method: 't_test_slope_0', ...pDisplay(p) },
      resultClass: resultClass(ci, 'difference', options.sesoi),
      checks: [lineRule('residuals_of_line_of_second_on_first', n) || shapiroCheck('residual_shape', 'residuals_of_line_of_second_on_first', res),
        { id: 'ols_ignores_error_in_first_measure', outcome: 'slope_biased_towards_0_if_first_has_error', switchesTest: false }],
      counts: counts(n, lostPairs, options) };
    const sp = spearman(groups, { sesoi: null });
    out.sensitivity = sp.ok
      ? { id: 'spearman', basis: 'ranks_fixed_in_advance_sign_and_significance_only', result: { effect: sp.effect, test: sp.test, resultClass: sp.resultClass, ...(sp.intervalReason ? { intervalReason: sp.intervalReason } : {}) }, sameClass: broad(sp.resultClass) === broad(resultClass(ci, 'difference', null)) }
      : { id: null, reason: sp.reason };
    return out;
  }

  // ---------- Deming and weighted Deming ----------
  // Wiring of ../nls/deming.mjs (maths and references there: R mcr 1.3.3.1). Straight line of the second measure (test
  // method, y) on the first (reference method, x) when both carry error. options.errorRatio = Var(error in first) /
  // Var(error in second) (R mcr's error.ratio; 1 = orthogonal regression); not given, 1 is used and the result warns
  // 'error_ratio_assumed_1'. weighted: true is Linnet's (1993) weighted Deming for a constant CV (positive values only).
  // Primary SEs and intervals: leave-one-out jackknife on n - 2 df (the default of R mcr), for slope and intercept.
  // Deming also returns Strike's analytic SEs under `analytic` (they do not use the error ratio: approximate). Where the
  // jackknife is skipped (more than 20 000 pairs; weighted more than 2 000) Deming falls back to the analytic interval with
  // a warning and weighted Deming returns the estimates with no interval (intervalReason); the same, worded 'failed', when a
  // leave-one-out fit has no slope.
  // No p-value: the reference (mcr) gives none. The comparison is made on the intervals: `agreement` says whether the slope
  // interval holds 1 and the intercept interval holds 0. resultClass: slope against 1, the 'ratio' rule (sesoi > 1 is the
  // largest proportional difference that does not matter; bounds 1/sesoi..sesoi). The class sees the slope only: when the
  // intercept interval leaves out 0 the result warns 'intercept_excludes_0_class_is_slope_only' and C5 becomes C4.
  // `notes` carries the standing gaps of the engine (OPEN-ITEMS.md, nls): no bootstrap SEs, no bias-corrected jackknife.
  const dm = createDeming({ tInv: (p, df) => (df === Infinity ? B.norm_quantile(p) : B.t_quantile(p, df)) });
  const DEMING_REASON = { tooFewPoints: 'fewer_than_3_pairs', tooManyPoints: 'too_many_pairs', noSlope: 'no_linear_association', badErrorRatio: 'bad_error_ratio',
    nonPositiveData: 'weighted_needs_positive_values', nonPositiveTrueValue: 'weighted_needs_positive_fitted_values', notConverged: 'not_converged' };
  const pair2 = c => [c.lo, c.hi];
  function deming(groups, options = {}) {
    const weighted = options.weighted === true, an = weighted ? 'wdeming' : 'deming';
    if (options.weighted !== undefined && options.weighted !== null && typeof options.weighted !== 'boolean') return refuse(an, 'bad_weighted');
    const q = pairs(an, groups, options, true); if (q.ok === false) return q;
    const { lostPairs } = q, n = q.a.length, cnt = counts(n, lostPairs, options);
    if (n < 3) return refuse(an, 'fewer_than_3_pairs', { resultClass: 'C7', counts: cnt });
    const given = options.errorRatio !== undefined && options.errorRatio !== null;
    if (given && !(isNum(options.errorRatio) && options.errorRatio > 0)) return refuse(an, 'bad_error_ratio', { counts: cnt });
    if (noSpread(q.a) || noSpread(q.b)) return refuse(an, 'a_group_has_no_spread', { counts: cnt });
    const lambda = given ? options.errorRatio : 1;
    const f = (weighted ? dm.wdeming : dm.deming)(q.a, q.b, { errorRatio: lambda, level: LEVEL });
    if (f.status !== 'ok') return refuse(an, DEMING_REASON[f.reason] || String(f.reason), { counts: cnt });
    const jk = f.jackknife && f.jackknife.se ? f.jackknife : null, warnings = [];
    if (!given) warnings.push('error_ratio_assumed_1');
    // the source of the primary SE and interval: jackknife, else (Deming only) Strike's analytic, else none
    const src = jk ? { se: jk.se, ci: jk.ci, name: 'jackknife' } : f.se ? { se: f.se, ci: f.ci, name: 'analytic' } : null;
    const jkWhy = jk ? null : f.jackknife && f.jackknife.reason === 'tooManyForJackknife' ? 'skipped' : 'failed';
    if (!jk && f.se) warnings.push('jackknife_' + jkWhy + '_analytic_interval_ignores_error_ratio');
    if (!src) warnings.push('jackknife_' + jkWhy + '_no_interval');
    const ciS = src ? pair2(src.ci.slope) : [NaN, NaN], ciI = src ? pair2(src.ci.intercept) : [NaN, NaN];
    const holds = (ci, v) => (isNum(ci[0]) && isNum(ci[1]) ? ci[0] <= v && v <= ci[1] : null);
    // The class is read from the slope interval only. An intercept interval that leaves out 0 is a constant bias the slope
    // does not see: the result warns, and C5 (inside the margins, "equivalent") is never given then; C4 instead.
    const agreement = { slopeIncludes1: holds(ciS, 1), interceptIncludes0: holds(ciI, 0) };
    let cls = resultClass(ciS, 'ratio', options.sesoi);
    if (agreement.interceptIncludes0 === false) { warnings.push('intercept_excludes_0_class_is_slope_only'); if (cls === 'C5') cls = 'C4'; }
    const out = { ok: true, analysis: an, scale: 'raw', groups: groups.map((g, i) => describe(g, i ? q.b : q.a)),
      effect: { kind: 'slope', estimate: f.estimates.slope, ci: ciS, level: LEVEL, of: [1, 0], se: src ? src.se.slope : NaN, null: 1,
        method: f.method, interval: src ? src.name : null, df: f.df },
      intercept: { estimate: f.estimates.intercept, ci: ciI, se: src ? src.se.intercept : NaN, null: 0 },
      errorRatio: f.errorRatio, errorRatioGiven: given,
      ...(src ? {} : { intervalReason: jkWhy === 'skipped' ? 'jackknife_needs_at_most_2000_pairs' : 'jackknife_failed' }),
      ...(weighted ? { iterations: f.iterations } : {}),
      ...(!weighted && f.se ? { analytic: { method: 'strike_1991', ignoresErrorRatio: true,
        slope: { se: f.se.slope, ci: pair2(f.ci.slope) }, intercept: { se: f.se.intercept, ci: pair2(f.ci.intercept) } } } : {}),
      ...(jk ? { jackknife: { mean: { slope: jk.mean.slope, intercept: jk.mean.intercept }, biasCorrected: false } } : {}),
      agreement, resultClass: cls,
      checks: [],
      notes: ['no_bootstrap_se', 'jackknife_not_bias_corrected', weighted ? 'no_analytic_se_for_weighted' : 'analytic_se_ignores_error_ratio'],
      ...(warnings.length ? { warnings } : {}),
      counts: cnt, sensitivity: { id: null, reason: 'none_named_for_deming' } };
    return out;
  }

  // ---------- ROC curve and AUC (engine id roc; catalogue row 13.12, the core) ----------
  // groups = [{ name, values: the score }, { name, values: the outcome }], aligned by unit. The outcome has exactly two
  // levels (numbers, strings or booleans, compared with ===); options.positive names the level that is the condition
  // (required: no guess is made). options.direction: 'higher' (default: a higher score points to positive; R pROC
  // direction = "<") or 'lower'. The direction is never chosen from the data (pROC's "auto" does, and biases the AUC
  // upwards), so an AUC below 0.5 is reported as it is.
  // AUC: the Mann-Whitney U of the positive scores over (n positive x n negative), a tie between a positive and a negative
  // counting one half (the trapezoidal area, as pROC). SE: DeLong, DeLong and Clarke-Pearson (1988) from the placement
  // values, computed with the midranks of Sun and Xu (2014): var = var(V10)/m + var(V01)/n, sample variances. Interval:
  // AUC -/+ z x SE cut at 0 and 1 (what pROC's ci.auc reports; not logit-transformed). `test`: Wald z = (AUC - 0.5) / SE.
  // `rankTest`: with no ties and both classes under 50, the exact Mann-Whitney P (as R wilcox.test; method
  // 'mann_whitney_exact'; the normal z stays the statistic and its P is kept as pNormal); otherwise the Mann-Whitney normal approximation
  // with the tie correction and no continuity correction (its variance holds under the null, where the Wald SE is estimated). SE of 0 (perfect separation, or every tie the same) or a class
  // of one unit: no Wald test, a warning or intervalReason, and the class is read from the rank test.
  // sesoi: the largest distance of the AUC from 0.5 that does not matter.
  // curve: one point per threshold, from (1, 1) to (0, 0); thresholds are -Infinity, the midpoints between neighbouring
  // distinct scores, +Infinity (pROC's), and a unit tests positive when score >= threshold ('lower': <=, list reversed).
  // options.cutoff (from the plan): the 2 x 2 table at "score >= cutoff" ('lower': <=) with sensitivity, specificity, PPV,
  // NPV (Clopper-Pearson intervals; PPV and NPV at the sample's own share of positives) and both likelihood ratios with
  // the log-method interval (Simel, Samsa and Matchar 1991); a ratio with an empty cell has no interval.
  // youden: the threshold(s) with the largest sensitivity + specificity - 1, chosen from the data: information only.
  const midranks = v => { const idx = v.map((_, i) => i).sort((i, j) => v[i] - v[j]), r = new Array(v.length);
    for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && v[idx[j + 1]] === v[idx[i]]) j++;
      for (let k = i; k <= j; k++) r[idx[k]] = (i + j) / 2 + 1; i = j + 1; } return r; };
  const cpShare = (k, n) => (n > 0 ? { estimate: k / n, ci: [k === 0 ? 0 : B.beta_quantile((1 - LEVEL) / 2, k, n - k + 1), k === n ? 1 : B.beta_quantile(1 - (1 - LEVEL) / 2, k + 1, n - k)],
    level: LEVEL, method: 'clopper_pearson', count: k, of: n } : { estimate: null, ci: null, count: k, of: n, reason: 'no_units' });
  // ratio (a/A) / (b/B) with the log-method interval; an empty cell (a or b of 0): no interval
  const lrLog = (a, A, b, Bn) => { const est = (a / A) / (b / Bn);
    if (a === 0 || b === 0) return { estimate: Number.isFinite(est) ? est : null, ci: null, reason: 'zero_cell', ...(b === 0 && a > 0 ? { infinite: true } : {}) };
    const se = Math.sqrt(1 / a - 1 / A + 1 / b - 1 / Bn);
    return { estimate: est, ci: [Math.exp(Math.log(est) - Z * se), Math.exp(Math.log(est) + Z * se)], level: LEVEL, method: 'log_method', seLog: se }; };
  function roc(groups, options = {}) {
    const an = 'roc';
    if (!Array.isArray(groups) || groups.length !== 2) return refuse(an, 'wrong_number_of_groups');
    if (groups.some(g => !g || !Array.isArray(g.values))) return refuse(an, 'values_not_numbers');
    const [gs, go] = groups;
    if (gs.values.length !== go.values.length) return refuse(an, 'unaligned_pairs');
    const bad = badOptions(an, options); if (bad) return bad;
    const pos = options.positive, isLevel = v => isNum(v) || typeof v === 'string' || typeof v === 'boolean';
    if (lost(pos)) return refuse(an, 'positive_level_not_given');
    if (!isLevel(pos)) return refuse(an, 'bad_positive_level');
    const direction = options.direction === undefined || options.direction === null ? 'higher' : options.direction;
    if (direction !== 'higher' && direction !== 'lower') return refuse(an, 'bad_direction');
    const hasCut = options.cutoff !== undefined && options.cutoff !== null;
    if (hasCut && !isNum(options.cutoff)) return refuse(an, 'bad_cutoff');
    const sgn = direction === 'higher' ? 1 : -1, x = [], y = [], levels = new Set();   // x, y: positive and negative scores, signed so that higher points to positive
    let lostScore = 0, lostOutcome = 0, lostPairs = 0;
    for (let i = 0; i < gs.values.length; i++) {
      const s = gs.values[i], o = go.values[i];
      if (lost(s) || lost(o)) { lostPairs++; if (lost(s)) lostScore++; if (lost(o)) lostOutcome++; continue; }
      if (!isNum(s)) return refuse(an, 'values_not_numbers');
      if (!isLevel(o)) return refuse(an, 'values_not_categories');
      levels.add(o); (o === pos ? x : y).push(sgn * s);
    }
    const m = x.length, n = y.length, N = m + n;
    const cnt = { ...counts(N, lostPairs, options), positive: m, negative: n, lostScore, lostOutcome };
    if (levels.size > 2) return refuse(an, 'outcome_needs_two_levels', { levels: levels.size, counts: cnt });
    if (N > 0 && !levels.has(pos)) return refuse(an, 'positive_level_not_present', { counts: cnt });
    if (m === 0 || n === 0) return refuse(an, 'a_class_is_empty', { resultClass: 'C7', empty: N === 0 ? 'both' : 'negative', counts: cnt });
    const all = x.concat(y);
    if (noSpread(all)) return refuse(an, 'a_group_has_no_spread', { counts: cnt });
    const negative = [...levels].find(l => l !== pos);
    // AUC and DeLong placements from midranks
    const tz = midranks(all), tx = midranks(x), ty = midranks(y);
    let rs = 0; for (let i = 0; i < m; i++) rs += tz[i];
    const U = rs - m * (m + 1) / 2, auc = U / (m * n);
    const v10 = x.map((_, i) => (tz[i] - tx[i]) / n), v01 = y.map((_, j) => 1 - (tz[m + j] - ty[j]) / m);
    const s10 = m > 1 ? sum(v10.map(v => (v - auc) * (v - auc))) / (m - 1) : NaN, s01 = n > 1 ? sum(v01.map(v => (v - auc) * (v - auc))) / (n - 1) : NaN;
    const se = Math.sqrt(s10 / m + s01 / n), warnings = [];
    // rank test: tie-corrected normal approximation of the Mann-Whitney U
    const srt = [...all].sort((p, q) => p - q); let T = 0;
    for (let i = 0; i < N;) { let j = i; while (j + 1 < N && srt[j + 1] === srt[i]) j++; const t = j - i + 1; T += t * t * t - t; i = j + 1; }
    const zr = (U - m * n / 2) / Math.sqrt(m * n / 12 * (N + 1 - T / (N * (N - 1)))), prNormal = Math.min(1, 2 * B.norm_sf(Math.abs(zr)));
    // no ties and both classes under 50: the exact P (R wilcox.test's rule); the normal P is anti-conservative there
    const exactRank = T === 0 && m < 50 && n < 50, pr = exactRank ? mannWhitneyExactP(U, m, n) : prNormal;
    const wald = Number.isFinite(se) && se > 0;
    let ci = [NaN, NaN], truncated = false, intervalReason = null;
    if (Number.isFinite(se)) { const lo = auc - Z * se, hi = auc + Z * se; truncated = lo < 0 || hi > 1; ci = [Math.max(0, lo), Math.min(1, hi)]; }
    else intervalReason = 'interval_needs_2_units_per_class';
    if (Number.isFinite(se) && !wald) warnings.push('delong_se_zero_interval_has_no_width');
    const cls = wald ? resultClass(ci.map(v => v - 0.5), 'difference', options.sesoi) : pClass(pr);
    const zw = wald ? (auc - 0.5) / se : NaN;
    // curve: distinct signed scores ascending, with the positives and negatives at each
    const u = [], cp = [], cn = [];
    { const order = all.map((_, i) => i).sort((i, j) => all[i] - all[j]);
      for (const i of order) { if (!u.length || all[i] !== u[u.length - 1]) { u.push(all[i]); cp.push(0); cn.push(0); } (i < m ? cp : cn)[u.length - 1]++; } }
    const K = u.length, thr = [-Infinity], sens = [1], fpr = [1];
    let ap = m, an0 = n;   // positives and negatives at or above the threshold
    for (let k = 1; k <= K; k++) {
      ap -= cp[k - 1]; an0 -= cn[k - 1];
      let t = Infinity; if (k < K) { t = (u[k - 1] + u[k]) / 2; if (!Number.isFinite(t)) t = u[k - 1] + (u[k] - u[k - 1]) / 2;   // the sum of two very large scores overflows; same sign then, so the difference cannot
        if (!(t > u[k - 1])) t = u[k]; }
      thr.push(t); sens.push(ap / m); fpr.push(an0 / n);
    }
    const curve = { rule: direction === 'higher' ? 'positive_when_score_at_least_threshold' : 'positive_when_score_at_most_threshold',
      thresholds: thr.map(t => sgn * t), sensitivity: sens, specificity: fpr.map(f => 1 - f), fpr };
    let jBest = -Infinity; for (let k = 0; k <= K; k++) jBest = Math.max(jBest, sens[k] - fpr[k]);
    const at = []; for (let k = 0; k <= K; k++) if (sens[k] - fpr[k] === jBest) at.push({ threshold: sgn * thr[k], sensitivity: sens[k], specificity: 1 - fpr[k] });
    const youden = { j: jBest, at, chosenFromData: true, use: 'information_only' };
    let cutoff = null;
    if (hasCut) {
      const c = sgn * options.cutoff; let tp = 0, fp = 0;
      for (const v of x) if (v >= c) tp++;
      for (const v of y) if (v >= c) fp++;
      const fn = m - tp, tn = n - fp;
      cutoff = { value: options.cutoff, rule: direction === 'higher' ? 'positive_when_score_at_least_cutoff' : 'positive_when_score_at_most_cutoff', source: 'plan',
        table: { tp, fn, fp, tn }, sensitivity: cpShare(tp, m), specificity: cpShare(tn, n),
        ppv: cpShare(tp, tp + fp), npv: cpShare(tn, tn + fn), prevalence: m / N, predictiveValuesAt: 'sample_prevalence',
        lrPositive: lrLog(tp, m, fp, n), lrNegative: lrLog(fn, m, tn, n) };
    }
    return { ok: true, analysis: an, scale: 'raw', positive: pos, negative, direction,
      groups: [{ ...describe({ name: String(pos) }, x.map(v => sgn * v)), level: pos, role: 'positive' }, { ...describe({ name: String(negative) }, y.map(v => sgn * v)), level: negative, role: 'negative' }],
      effect: { kind: 'auc', estimate: auc, ci, level: LEVEL, se, null: 0.5, of: ['positive', 'negative'], method: 'delong_1988', interval: 'wald_cut_at_0_and_1', truncated, u: U },
      test: wald ? { statistic: 'z', value: zw, df: null, sided: 'two', alpha: ALPHA, method: 'wald_delong', null: 0.5, ...pDisplay(Math.min(1, 2 * B.norm_sf(Math.abs(zw)))) }
        : { statistic: 'z', value: null, df: null, sided: 'two', alpha: ALPHA, method: 'wald_delong', null: 0.5, p: null, shown: null, belowFloor: false, reason: Number.isFinite(se) ? 'se_zero' : 'no_se' },
      rankTest: { statistic: 'z', value: zr, sided: 'two', alpha: ALPHA, method: exactRank ? 'mann_whitney_exact' : 'mann_whitney_normal_tie_corrected', ...pDisplay(pr),
        ...(exactRank ? { pNormal: prNormal } : {}) },
      resultClass: cls, classFrom: wald ? 'interval' : 'rank_test', ...(intervalReason ? { intervalReason } : {}),
      curve, cutoff, youden,
      checks: [{ id: 'ties', on: 'score_between_classes', outcome: u.some((_, k) => cp[k] > 0 && cn[k] > 0) ? 'ties_present' : 'no_ties', switchesTest: false }],
      notes: [hasCut ? 'cutoff_from_plan' : 'no_cutoff_in_plan', 'youden_is_information_only', 'direction_not_chosen_from_data'],
      ...(warnings.length ? { warnings } : {}),
      counts: cnt, sensitivity: { id: null, reason: 'none_named_for_roc' } };
  }

  // ---------- agreement of several raters: Fleiss' kappa, Krippendorff's alpha (numbers: agreement.mjs) ----------
  // groups = [{ name, values }], one group per rater, ALIGNED BY UNIT (value i of every rater is unit i); a lost rating
  // is null, undefined, '' or NaN. Categories: options.levels (the full list, in order), else the values seen, numbers
  // ascending, otherwise by name.
  function ratings(an, groups, options, needOrder, needNumbers) {
    if (!Array.isArray(groups) || groups.length < 2) return refuse(an, 'wrong_number_of_groups');
    if (groups.some(g => !g || !Array.isArray(g.values))) return refuse(an, 'bad_values');
    const len = groups[0].values.length;
    if (groups.some(g => g.values.length !== len)) return refuse(an, 'unaligned_pairs');
    const rows = Array.from({ length: len }, (_, i) => groups.map(g => g.values[i]));
    const all = rows.flat().filter(v => !lost(v));
    if (all.some(v => typeof v !== 'number' && typeof v !== 'string' && typeof v !== 'boolean') || all.some(v => typeof v === 'number' && !Number.isFinite(v))) return refuse(an, 'bad_values');
    const seen = [...new Set(all)], numeric = seen.every(isNum);
    let levels = options.levels;
    if (levels !== undefined && levels !== null) {
      if (!Array.isArray(levels) || levels.length < 1 || new Set(levels).size !== levels.length) return refuse(an, 'bad_levels');
      if (seen.some(v => !levels.includes(v))) return refuse(an, 'value_not_in_levels');
      levels = levels.filter(v => seen.includes(v));   // a category nobody used carries no rating: left out, order kept
    } else {
      if (needOrder && !numeric) return refuse(an, 'levels_needed_for_order');
      levels = numeric ? seen.sort((x, y) => x - y) : seen.sort((x, y) => (String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0));
    }
    if (needNumbers && !levels.every(isNum)) return refuse(an, 'values_not_numbers');
    const idx = new Map(levels.map((v, i) => [v, i]));
    return { rows, levels, idx, raters: groups.length, units: len };
  }

  /** Fleiss' kappa (Fleiss 1971): agreement beyond chance of m raters placing units into categories, each unit rated by
   *  every rater. Units with a lost rating are LEFT OUT and counted (`counts.leftOut`, warning
   *  'units_with_a_missing_rating_left_out'; nothing is filled in; Krippendorff's alpha keeps them). Only categories
   *  that were used count. test: z = kappa / SE under no agreement beyond chance (Fleiss, Nee and Landis 1979, as R
   *  irr::kappam.fleiss), two-sided normal P. categories: kappa of each category against all others, with the same
   *  kind of SE, z and P. No interval (`effect.ci` null): the standard error here holds only under no agreement.
   *  With 2 raters this is not Cohen's kappa (it pools the raters' category shares). options: { levels }. */
  function fleiss(groups, options = {}) {
    const an = 'fleiss', q = ratings(an, groups, options, false, false); if (q.ok === false) return q;
    const full = q.rows.filter(r => !r.some(lost)), leftOut = q.units - full.length;
    const cnt = { units: full.length, raters: q.raters, leftOut, total: q.units };
    if (full.length < 2) return refuse(an, 'fewer_than_2_complete_units', { resultClass: 'C7', counts: cnt });
    // categories in use among the complete units only
    const usedIdx = [...new Set(full.flat().map(v => q.idx.get(v)))].sort((a, b) => a - b), levels = usedIdx.map(i => q.levels[i]), re = new Map(usedIdx.map((i, j) => [i, j]));
    const c = fleissCore(full.map(r => r.map(v => re.get(q.idx.get(v)))), levels.length);
    if (c.kappa === null) return refuse(an, 'one_category_used', { counts: cnt, agreement: { observed: c.observed, expected: c.expected } });
    const p2 = z => Math.min(1, 2 * B.norm_sf(Math.abs(z))), p = p2(c.z);
    return { ok: true, analysis: an, scale: 'categories',
      effect: { kind: 'kappa', estimate: c.kappa, ci: null, ciReason: 'interval_not_built', method: 'fleiss_kappa_1971' },
      test: { statistic: 'z', value: c.z, df: null, se0: c.se0, sided: 'two', alpha: ALPHA, method: 'z_under_no_agreement_beyond_chance_fleiss_nee_landis_1979', ...pDisplay(p) },
      resultClass: pClass(p),
      categories: levels.map((level, j) => { const z = c.kappaByCategory[j] / c.seCategory; return { level, share: c.share[j], kappa: c.kappaByCategory[j], se0: c.seCategory, z, ...pDisplay(p2(z)) }; }),
      agreement: { observed: c.observed, expected: c.expected }, counts: cnt,
      warnings: leftOut ? ['units_with_a_missing_rating_left_out'] : [], checks: [], sensitivity: { id: null, reason: 'none_named_for_kappa' } };
  }

  /** Krippendorff's alpha (Krippendorff 2011): 1 - observed / expected disagreement from the coincidence matrix; any
   *  number of raters, lost ratings allowed. Units with fewer than 2 ratings carry no pair and are left out, counted
   *  (`counts.leftOut`). options.level (set by the kind of category, before the data): 'nominal' (default), 'ordinal'
   *  (ranks; order = numbers ascending, or options.levels), 'interval', 'ratio' (numbers; ratio needs 0 or more).
   *  The values follow the 2011 formula; R irr::kripp.alpha 0.85 differs for complete data with more than 2 raters.
   *  No interval and no test (`effect.ci` null, `test` null): a bootstrap interval is not built in the engine. */
  function krippendorff(groups, options = {}) {
    const an = 'krippendorff', level = options.level === undefined || options.level === null ? 'nominal' : options.level;
    if (!['nominal', 'ordinal', 'interval', 'ratio'].includes(level)) return refuse(an, 'bad_level');
    const q = ratings(an, groups, options, level !== 'nominal', level === 'interval' || level === 'ratio'); if (q.ok === false) return q;
    if (level === 'ratio' && q.levels.some(v => v < 0)) return refuse(an, 'ratio_needs_values_of_0_or_more');
    const sheet = q.rows.map(r => r.filter(v => !lost(v)).map(v => q.idx.get(v)));
    const c = krippendorffCore(sheet, q.levels.length, level, q.levels);
    const cnt = { units: c.units, raters: q.raters, leftOut: q.units - c.units, total: q.units, ratings: c.values, missingRatings: q.units * q.raters - sum(sheet.map(r => r.length)) };
    if (c.units === 0) return refuse(an, 'no_unit_with_2_ratings', { resultClass: 'C7', counts: cnt });
    if (c.alpha === null) return refuse(an, 'no_variation', { counts: cnt });
    return { ok: true, analysis: an, scale: 'categories', level,
      effect: { kind: 'alpha', estimate: c.alpha, ci: null, ciReason: 'interval_not_built', method: 'krippendorff_2011_coincidence_matrix' },
      disagreement: { observed: c.observed, expected: c.expected }, test: null, levels: q.levels, counts: cnt,
      warnings: cnt.leftOut ? ['units_with_fewer_than_2_ratings_left_out'] : [], checks: [], sensitivity: { id: null, reason: 'none_named_for_alpha' } };
  }

  return { pearson, spearman, blandAltman, ccc, kappa, wkappa, icc, regression, deming, roc, fleiss, krippendorff, ANALYSES: ['pearson', 'spearman', 'blandaltman', 'kappa', 'wkappa', 'icc', 'regression', 'deming', 'wdeming', 'roc', 'fleiss', 'krippendorff'] };
}

let pending = null;
export function load(options = {}) {
  if (!pending) pending = (async () => {
    await loadBase(options);   // puts stats.js on globalThis.Stats in Node
    const B = await loadBoost(options.distBytes);
    return createAssoc({ B, Stats: globalThis.Stats, P: createPlot(B) });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
