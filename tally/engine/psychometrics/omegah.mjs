// Omega hierarchical by the Schmid-Leiman transformation, STATS-LIST row 15.1. MIT, Copyright (c) 2026 Daniel Brady.
// Written from the published mathematics (McDonald 1999, Test Theory, chapter 6; Schmid and Leiman 1957,
// Psychometrika 22:53; Zinbarg, Revelle, Yovel and Li 2005, Psychometrika 70:123; Revelle and Zinbarg 2009,
// Psychometrika 74:145). R's psych package (GPL) is a reference for numbers only; no code was read.
//   1. First-order factors: m correlated factors are fitted by maximum likelihood to the Pearson correlations of
//      the complete rows (mlfactor.mjs) and rotated by oblimin (rotation.mjs): pattern loadings L (p x m), factor
//      correlations Phi, uniquenesses u.
//   2. Second-order factor: one general factor is fitted to Phi, giving the loading g_k of each first-order
//      factor on it. Three factors: maximum likelihood, which reproduces Phi exactly when a proper solution exists
//      (g_1 = sqrt(phi_12 phi_13 / phi_23) and so on). More than three: maximum likelihood. Two: the single
//      correlation cannot fix two loadings, so both are set to sqrt(phi_12) (a stated convention, with a warning).
//      A general factor needs three group factors that load on it (0.1 or more in size); otherwise it is refused.
//      It is also refused when no pair of group factors is positively correlated. When some pairs are and some
//      are not, one general factor cannot reproduce the correlations (it implies a positive correlation where the
//      data hold a zero or negative one): the result is given with the warning factor_correlations_not_all_positive.
//   3. Schmid-Leiman: general loading of item i  c_i = sum_k L_ik g_k;  group loading  f_ik = L_ik sqrt(1 - g_k^2).
//      The general factor and the m group factors are uncorrelated.
//   4. With every loading and uniqueness put on the scale used for the sum (the items' own scale: times the item
//      standard deviation; standardised: as they are), the variance of the sum score that the model implies is
//        V = (sum_i c_i)^2 + sum_k (sum_i f_ik)^2 + sum_i u_i
//      omega hierarchical = (sum_i c_i)^2 / V                          (the share due to the general factor)
//      omega total        = ((sum_i c_i)^2 + sum_k (sum_i f_ik)^2) / V (the share due to all common factors)
//      explained common variance = sum c_i^2 / (sum c_i^2 + sum f_ik^2) (standardised loadings; Reise 2012).
//      `observed` holds the same two coefficients with the observed variance of the sum (the sum of the covariance
//      or correlation matrix) in place of V, which is how psych::omega divides; the two agree when the factor
//      model fits.
//   itemsPerGroupFactor counts, for each group factor, the items whose largest group loading is on it and is
//   salient (0.2 or more in size, the cut by which psych::omega prints loadings). Fewer than three items of any size
//   on a group factor is refused; fewer than three salient ones is warned
//   (group_factor_with_fewer_than_three_salient_items).
//   psych::omega extracts by minimum residual by default, Tally by maximum likelihood: loadings differ in the second
//   decimal (test/omegah.test.mjs, the published Thurstone example).
//   By construction omega hierarchical <= omega total, and with one factor (no group factors) the two are equal
//   and equal the one-factor omega of reliability.mjs.
// createOmegaHierarchical() -> { omegaHierarchical(rows, options), fromCorrelation(R, options) }; options.factors is
// the number of group factors (3 by default; 1 gives the one-factor omega), with the options of common.mjs readTable.
// schmidLeiman(L, Phi) is the transformation alone.
// Refusals { ok: false, analysis, reason }: those of common.mjs readTable, and too_few_items_for_factor_model,
// too_many_items, bad_factor_count, too_many_factors, fewer_than_three_items_per_group_factor,
// too_few_complete_rows, item_without_variation, correlation_matrix_singular, bad_correlation_matrix,
// not_converged, eigen_failed, rotation_not_converged, factor_correlations_singular,
// factors_not_positively_correlated_no_general_factor, general_factor_not_identified, second_order_not_converged, numbers_out_of_range.
// Nothing here throws or returns NaN or Infinity.
import { refuse, readTable, completeRows, covariance, correlation, allFinite } from './common.mjs';
import { mlFactor, MAX_ITEMS } from './mlfactor.mjs';
import { oblimin } from './rotation.mjs';

const A = 'omega_hierarchical';
const CONVENTIONS = Object.freeze({
  model: 'correlated group factors by maximum likelihood on Pearson correlations (uniquenesses kept at or above 0.005), oblimin rotation (direct quartimin, no Kaiser normalisation; psych::omega extracts by minimum residual by default, so its loadings differ slightly), one general factor fitted to the factor correlations, then the Schmid-Leiman transformation; exploratory: no item is assigned to a factor beforehand',
  omega: 'omegaHierarchical and omegaTotal are for the plain sum of the items on their own scale; the Standardized pair is for the sum after every item is given standard deviation 1',
  variance: 'the coefficients divide by the variance of the sum that the fitted model implies (as the one-factor omega does); observed holds them divided by the observed variance of the sum, as psych::omega prints them',
  groupFactors: 'at least three items per group factor are needed, both in number and in the solution found (an item belongs to the group factor it loads on most); itemsPerGroupFactor counts only the items whose loading there is 0.2 or more in size, and fewer than three of those is warned',
  identified: 'refused when no pair of group factors is positively correlated, or when fewer than three of them load 0.1 or more on the general factor (two when there are two): their correlations then do not determine a general factor; warned when some pairs are positively correlated and others are not: one general factor then cannot reproduce their correlations',
  secondOrder: 'with three group factors the general factor reproduces their correlations exactly when all are positive and a proper solution exists; with two, both general loadings are set equal (their product is the factor correlation); with more than three, maximum likelihood',
  total: 'omegaTotal here is the reliability under the general-plus-group-factor model; the one-factor omega (mcdonald_omega) is lower when group factors are present',
  missing: 'complete rows only: a respondent with any unanswered item is left out and counted in rowsDropped',
  units: 'one row per respondent; several rows for one respondent are refused',
});
const sum = a => a.reduce((s, v) => s + v, 0);
const SALIENT = 0.2; // a loading of this size or more is counted (the cut by which psych::omega prints loadings)

// The Schmid-Leiman transformation of a first-order pattern L (p rows, m columns) with factor correlations Phi.
// Returns { general: [p], group: [p][m], secondOrder: [m], secondOrderAtBound, warnings } or { error }.
export function schmidLeiman(L, Phi) {
  const ok = Array.isArray(L) && L.length > 0 && L.every(r => Array.isArray(r) && r.length === L[0].length && r.every(Number.isFinite)) && L[0].length >= 1
    && Array.isArray(Phi) && Phi.length === L[0].length && Phi.every(r => Array.isArray(r) && r.length === Phi.length && r.every(Number.isFinite));
  if (!ok) return { error: 'bad_loadings' };
  const m = L[0].length, warnings = [];
  let g, atBound = false;
  if (m === 1) g = [1];
  else if (m === 2) {
    if (!(Phi[0][1] > 0)) return { error: 'factors_not_positively_correlated_no_general_factor' };
    g = [Math.sqrt(Math.min(1, Phi[0][1])), Math.sqrt(Math.min(1, Phi[0][1]))];
    // the stated rule (CONVENTIONS.identified): with two group factors both must load 0.1 or more on the general factor
    if (g[0] < 0.1) return { error: 'general_factor_not_identified', extra: { secondOrderLoadings: g } };
    warnings.push('two_group_factors_general_loadings_set_equal');
  } else {
    // uncorrelated (or only negatively correlated) factors have nothing in common: there is no general factor to measure
    let largest = -Infinity, smallest = Infinity;
    for (let i = 0; i < m; i++) for (let j = 0; j < i; j++) { largest = Math.max(largest, Phi[i][j]); smallest = Math.min(smallest, Phi[i][j]); }
    if (!(largest > 1e-8)) return { error: 'factors_not_positively_correlated_no_general_factor' };
    // some pairs positively correlated, some not: the general factor found implies a positive correlation for every
    // pair it loads on, which the zero or negative pairs contradict. The answer is given, and this is said.
    if (!(smallest > 1e-8)) warnings.push('factor_correlations_not_all_positive');
    const fit = mlFactor(Phi, 1);
    if (fit.error) return { error: fit.error === 'correlation_matrix_singular' ? 'factor_correlations_singular' : fit.error };
    if (!fit.converged) return { error: 'second_order_not_converged' };
    g = fit.loadings.map(r => r[0]);
    if (!(sum(g) > 1e-12)) return { error: 'factors_not_positively_correlated_no_general_factor' };
    // a general factor that fewer than three group factors load on is not determined by their correlations: any
    // split of one correlation between two loadings fits as well, so the answer would be arbitrary
    if (g.filter(v => Math.abs(v) >= 0.1).length < 3) return { error: 'general_factor_not_identified', extra: { secondOrderLoadings: g } };
    if (fit.atBound.length > 0) { atBound = true; warnings.push('second_order_uniqueness_at_lower_bound'); }
    if (g.some(v => v < -1e-12)) warnings.push('negative_second_order_loading');
  }
  const rest = g.map(v => (m === 1 ? 0 : Math.sqrt(Math.max(0, 1 - v * v))));
  return { general: L.map(row => sum(row.map((v, k) => v * g[k]))), group: m === 1 ? L.map(() => []) : L.map(row => row.map((v, k) => v * rest[k])),
    secondOrder: g, secondOrderAtBound: atBound, warnings };
}

// omega hierarchical, omega total and the model-implied variance of the sum for loadings and uniquenesses on one scale
function coefficients(general, group, u, scale) {
  const big = Math.max(...scale), w = scale.map(v => v / big); // divided by the largest scale, so large values do not overflow
  const G = sum(general.map((v, i) => v * w[i])) ** 2;
  const m = group[0].length;
  let groups = 0;
  for (let k = 0; k < m; k++) groups += sum(group.map((row, i) => row[k] * w[i])) ** 2;
  const E = sum(u.map((v, i) => v * w[i] * w[i]));
  return { h: G / (G + groups + E), t: (G + groups) / (G + groups + E), G, E, big };
}

// The whole analysis on a correlation matrix R (checked by the callers). Returns the standardised solution or { error }.
function core(R, m) {
  const p = R.length;
  if (p < 3) return { error: 'too_few_items_for_factor_model' };
  if (p > MAX_ITEMS) return { error: 'too_many_items' };
  if (!Number.isInteger(m) || m < 1) return { error: 'bad_factor_count' };
  if (m > 1 && p < 3 * m) return { error: 'fewer_than_three_items_per_group_factor', extra: { items: p, needed: 3 * m } };
  const df = ((p - m) * (p - m) - p - m) / 2;
  if (df < 0) return { error: 'too_many_factors' };
  const fit = mlFactor(R, m);
  if (fit.error) return { error: fit.error };
  if (!fit.converged) return { error: 'not_converged' };
  const rot = oblimin(fit.loadings);
  if (rot.error || !rot.converged) return { error: 'rotation_not_converged' };
  // factors ordered by their sum of squared loadings, each turned so that its loadings sum to a positive number
  const size = Array.from({ length: m }, (_, k) => sum(rot.loadings.map(row => row[k] * row[k])));
  const order = size.map((_, k) => k).sort((a, b) => size[b] - size[a]);
  const sign = order.map(k => (sum(rot.loadings.map(row => row[k])) < 0 ? -1 : 1));
  const L = rot.loadings.map(row => order.map((k, q) => sign[q] * row[k]));
  const Phi = order.map((a, i) => order.map((b, j) => (i === j ? 1 : sign[i] * sign[j] * rot.phi[a][b])));
  const sl = schmidLeiman(L, Phi);
  if (sl.error) return { error: sl.error, extra: sl.extra };
  const warnings = sl.warnings.slice();
  let itemsPerGroupFactor = [];
  if (m > 1) {
    itemsPerGroupFactor = new Array(m).fill(0);
    const assigned = new Array(m).fill(0); // items by the group factor they load on most, whatever the size of the loading
    for (const row of sl.group) { let best = 0; for (let k = 1; k < m; k++) if (Math.abs(row[k]) > Math.abs(row[best])) best = k; assigned[best]++; if (Math.abs(row[best]) >= SALIENT) itemsPerGroupFactor[best]++; }
    if (assigned.some(c => c < 3)) return { error: 'fewer_than_three_items_per_group_factor', extra: { itemsPerGroupFactor } };
    if (itemsPerGroupFactor.some(c => c < 3)) warnings.push('group_factor_with_fewer_than_three_salient_items');
  } else warnings.push('no_group_factors_omega_hierarchical_equals_omega_total');
  if (fit.atBound.length > 0) warnings.push('uniqueness_at_lower_bound');
  if (sl.general.some(v => v < -1e-12)) warnings.push('negative_general_loading_check_reverse_keys');
  for (let i = 0; i < m; i++) for (let j = 0; j < i; j++) if (Math.abs(Phi[i][j]) > 0.95 && !warnings.includes('factor_correlation_near_one')) warnings.push('factor_correlation_near_one');
  const c2 = sum(sl.general.map(v => v * v)), f2 = sum(sl.group.map(row => sum(row.map(v => v * v))));
  return { m, df, fit, L, Phi, sl, itemsPerGroupFactor, warnings, explainedCommonVariance: c2 / (c2 + f2) };
}

const total = M => sum(M.map(sum));

export function createOmegaHierarchical() {
  function shared(c, extra) {
    return { factors: c.m, ...extra, explainedCommonVariance: c.explainedCommonVariance,
      generalLoadings: c.sl.general, groupLoadings: c.sl.group, uniquenesses: c.fit.uniquenesses.slice(), secondOrderLoadings: c.sl.secondOrder,
      firstOrder: { loadings: c.L, factorCorrelations: c.Phi }, itemsPerGroupFactor: c.itemsPerGroupFactor,
      fit: { objective: c.fit.objective, df: c.df }, itemsAtLowerBound: c.fit.atBound, conventions: CONVENTIONS, warnings: c.warnings };
  }

  function omegaHierarchical(rows, options = {}) {
    const t = readTable(rows, options);
    if (t.error) return refuse(A, t.error, t.extra);
    const k = t.k, c = completeRows(t.x), n = c.length, m = options.factors === undefined ? 3 : options.factors;
    if (k < 3) return refuse(A, 'too_few_items_for_factor_model');
    if (!Number.isInteger(m) || m < 1) return refuse(A, 'bad_factor_count');
    if (n < k + 2) return refuse(A, 'too_few_complete_rows', { rowsGiven: t.x.length, complete: n, needed: k + 2 });
    const { S, unit } = covariance(c);
    const R = correlation(S);
    if (!R) return refuse(A, 'item_without_variation');
    const r = core(R, m);
    if (r.error) return refuse(A, r.error, r.extra);
    const sd = S.map((row, i) => Math.sqrt(row[i]) * unit), ones = sd.map(() => 1);
    const raw = coefficients(r.sl.general, r.sl.group, r.fit.uniquenesses, sd), std = coefficients(r.sl.general, r.sl.group, r.fit.uniquenesses, ones);
    // observed variance of the sum, in the same reduced units as the model sums (sd / largest sd)
    const Vraw = total(S.map((row, i) => row.map((v, j) => (v / (Math.sqrt(S[i][i] * S[j][j]))) * (sd[i] / raw.big) * (sd[j] / raw.big)))), Vstd = total(R);
    const out = { ok: true, analysis: A, n, k, units: t.units === null ? null : n, rowsGiven: t.x.length, rowsDropped: t.x.length - n, reversed: t.reversed,
      ...shared(r, { omegaHierarchical: raw.h, omegaTotal: raw.t, omegaHierarchicalStandardized: std.h, omegaTotalStandardized: std.t }),
      observed: { omegaHierarchical: raw.G / Vraw, omegaTotal: 1 - raw.E / Vraw, omegaHierarchicalStandardized: std.G / Vstd, omegaTotalStandardized: 1 - std.E / Vstd } };
    return allFinite(out) ? out : refuse(A, 'numbers_out_of_range');
  }

  // The same analysis from a correlation matrix (a published matrix, for example): standardised coefficients only.
  function fromCorrelation(R, options = {}) {
    if (options === null || typeof options !== 'object') return refuse(A, 'options_not_an_object');
    const good = Array.isArray(R) && R.length >= 2 && R.every(row => Array.isArray(row) && row.length === R.length && row.every(v => typeof v === 'number' && Number.isFinite(v)))
      && R.every((row, i) => Math.abs(row[i] - 1) <= 1e-9 && row.every((v, j) => Math.abs(v) <= 1 + 1e-9 && Math.abs(v - R[j][i]) <= 1e-9));
    if (!good) return refuse(A, 'bad_correlation_matrix');
    const m = options.factors === undefined ? 3 : options.factors;
    const r = core(R.map((row, i) => row.map((v, j) => (i === j ? 1 : (v + R[j][i]) / 2))), m);
    if (r.error) return refuse(A, r.error, r.extra);
    const std = coefficients(r.sl.general, r.sl.group, r.fit.uniquenesses, R.map(() => 1)), V = total(R);
    const out = { ok: true, analysis: A, k: R.length,
      ...shared(r, { omegaHierarchicalStandardized: std.h, omegaTotalStandardized: std.t }),
      observed: { omegaHierarchicalStandardized: std.G / V, omegaTotalStandardized: 1 - std.E / V } };
    return allFinite(out) ? out : refuse(A, 'numbers_out_of_range');
  }

  return Object.freeze({ omegaHierarchical, fromCorrelation });
}
