// Default Bayes factors beyond the two-group t test, catalogue 28.1. MIT, Copyright (c) 2026 Daniel Brady.
// The two-sample JZS factor is in bfda.mjs / bfdaprior.mjs and is not rebuilt here; its adaptive quadrature
// (`integrate`) and `lgamma` are imported. Each method is written from the published mathematics:
//   One-way ANOVA:  Rouder, Morey, Speckman and Province 2012 (J Math Psych 56:356). Fixed effects of J groups, reduced to
//                   J - 1 sum-to-zero effects in units of the error SD, one common g with g ~ inverse-gamma(1/2, r^2/2)
//                   (a Cauchy-type prior of scale r on the standardised effects). With the centred design the marginal is
//                     BF10 = integral  prod_i (1 + g l_i)^(-1/2) * [1 - sum_i b_i^2 / ((l_i + 1/g) SST)]^(-(N-1)/2)  p(g) dg,
//                   l_i the J - 1 non-zero eigenvalues of diag(n_j) - n n'/N and b_i the matching projections of the
//                   group sums of the centred outcome. Equal groups of size m: l_i = m and this is
//                     integral (1 + m g)^((N-J)/2) [1 + m g (1 - R^2)]^(-(N-1)/2) p(g) dg.
//   Regression:     Liang, Paulo, Molina, Clyde and Berger 2008 (JASA 103:410), Zellner-Siow form used by
//                   Rouder and Morey 2012 (Multivar Behav Res 47:877): g ~ inverse-gamma(1/2, r^2/2),
//                     BF10 = integral (1 + N g)^((N-1-p)/2) [1 + N g (1 - R^2)]^(-(N-1)/2) p(g) dg, against intercept only.
//   Correlation:    Ly, Verhagen and Wagenmakers 2016 (J Math Psych 72:19), after Jeffreys: stretched beta prior
//                   (rho + 1)/2 ~ Beta(1/k, 1/k); integrating the reduced likelihood term by term gives
//                     BF10 = 2^((k-2)/k) sqrt(pi) / B(1/k, 1/k) * G((2+(n-1)k)/(2k)) / G((2+nk)/(2k))
//                            * 2F1((n-1)/2, (n-1)/2; (2+nk)/(2k); r^2).
//   Proportion:     logit(p) ~ Logistic(logit(p0), r) (the prior REFS-NOTES.md names; r = 1 is uniform on p when p0 = 1/2):
//                     BF10 = integral Binomial(y; N, p(t)) Logistic(t) dt / Binomial(y; N, p0).
// Bad input gives { error: code }; no result holds NaN or Infinity (a factor too large for a number is given as its log).
import { integrate } from './bfda.mjs';
import { lgamma } from './bfdaprior.mjs';

export const PRIOR_SCALES = Object.freeze({
  anova: Object.freeze({ medium: 0.5, wide: Math.SQRT1_2, ultrawide: 1 }),
  regression: Object.freeze({ medium: Math.SQRT2 / 4, wide: 0.5, ultrawide: Math.SQRT1_2 }),
  correlation: Object.freeze({ 'medium.narrow': 1 / Math.sqrt(27), medium: 1 / 3, wide: 1 / Math.sqrt(3), ultrawide: 1 }),
  proportion: Object.freeze({ medium: 0.5, wide: Math.SQRT1_2, ultrawide: 1 }),
});

const err = (code, extra = {}) => ({ error: code, ...extra });
const isMissing = e => e === null || e === undefined || e === '' || (typeof e === 'number' && Number.isNaN(e));
const isNum = e => typeof e === 'number' && Number.isFinite(e);
const LOG_MAX = Math.log(Number.MAX_VALUE);

function scaleOf(kind, rscale) {
  const table = PRIOR_SCALES[kind];
  if (rscale === undefined) return { r: table.medium, name: 'medium' };
  if (typeof rscale === 'string') return Object.hasOwn(table, rscale) ? { r: table[rscale], name: rscale } : null;
  if (!isNum(rscale) || !(rscale > 0)) return null;
  const hit = Object.keys(table).find(k => Math.abs(table[k] - rscale) <= 1e-12 * rscale);
  return { r: rscale, name: hit || 'custom' };
}

// A power of two close to the largest absolute value. Dividing by it is exact, and keeps squares of very large or very
// small values from becoming Infinity or 0.
function unitOf(values) {
  let big = 0;
  for (const e of values) big = Math.max(big, Math.abs(e));
  return big > 0 ? 2 ** Math.max(-1074, Math.min(1023, Math.floor(Math.log2(big)))) : 1;
}

// A finished result: the factor both ways and its log; a factor beyond the largest number is given as null with a warning.
function finish(logBf, body, warnings) {
  const w = [...warnings];
  let bf10 = null, bf01 = null;
  if (logBf < LOG_MAX && -logBf < LOG_MAX) { bf10 = Math.exp(logBf); bf01 = Math.exp(-logBf); }
  if (bf10 === null || bf10 === 0 || bf01 === 0) { bf10 = bf10 === 0 ? null : bf10; bf01 = bf01 === 0 ? null : bf01; w.push('bayes_factor_too_extreme_to_show_use_the_log'); }
  return { ...body, bf10, bf01, logBf10: logBf, warnings: w };
}

// log of integral over g > 0 of exp(logLik(g)) * inverse-gamma(g; 1/2, r^2/2), in u = log g, scaled by its peak.
function logIntegralOverG(logLik, r) {
  const c0 = 0.5 * Math.log(r * r / 2) - lgamma(0.5);
  const lf = u => { const g = Math.exp(u); return logLik(g) + c0 - 0.5 * u - r * r / (2 * g); };
  let peak = -Infinity;
  for (let i = 0; i <= 1400; i++) peak = Math.max(peak, lf(-70 + i * 0.1));
  return peak + Math.log(integrate(u => Math.exp(lf(u) - peak), -70, 70));
}

// Eigenvalues and eigenvectors of a small symmetric matrix by cyclic Jacobi rotations.
function symEig(A) {
  const n = A.length, a = A.map(r => r.slice()), v = a.map((_, i) => a.map((__, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0, diag = 0;
    for (let i = 0; i < n; i++) { diag += a[i][i] * a[i][i]; for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j]; }
    if (off <= 1e-32 * (diag + off)) break;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
      if (a[p][q] === 0) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
    }
  }
  return { values: a.map((r, i) => r[i]), vectors: v }; // column k of vectors belongs to values[k]
}

// Units: one label per value; a label used twice means the values are not independent. Labels are compared as trimmed
// text: 1, "1" and " 1 " are one unit.
const unitKey = label => String(label).trim();
function unitCheck(labels, count) {
  if (labels === undefined) return { given: false };
  if (!Array.isArray(labels) || labels.length !== count) return err('unit_list_must_match_the_values');
  if (labels.some(e => isMissing(e) || unitKey(e) === '')) return err('unit_missing_for_a_value');
  return { given: true, labels };
}

const ANOVA_CONVENTIONS = Object.freeze({
  prior: 'one g for all group effects, g ~ inverse-gamma(1/2, r^2/2), on effects in units of the error standard deviation (Rouder et al. 2012); r is priorScale',
  scaleNames: 'medium 1/2, wide sqrt(2)/2, ultrawide 1',
  twoGroups: 'with two groups this is NOT the t-test Bayes factor of the same scale: the prior here is on each group\'s effect, not on the difference between the groups',
  null: 'compared with one common mean',
  unequalGroups: 'unequal group sizes use the same prior with the centred design (eigenvalues of the group-size matrix in place of the common group size)',
  units: 'every value must come from a different experimental unit; several values per unit are refused',
});

// anova(groups, { rscale, units }): groups is an array of arrays (or an object of named arrays).
export function anova(groups, options = {}) {
  const { rscale, units } = options || {};
  const sc = scaleOf('anova', rscale);
  if (!sc) return err('prior_scale_must_be_a_positive_number_or_a_known_name');
  const named = groups && !Array.isArray(groups) && typeof groups === 'object';
  const names = named ? Object.keys(groups) : null, list = named ? Object.values(groups) : groups;
  if (!Array.isArray(list) || !list.every(Array.isArray)) return err('groups_must_be_lists_of_numbers');
  const unitLists = units === undefined ? null : (named && units && !Array.isArray(units) ? names.map(k => units[k]) : units);
  if (unitLists !== null && (!Array.isArray(unitLists) || unitLists.length !== list.length)) return err('unit_list_must_match_the_values');
  const warnings = [], kept = [], seen = new Map();
  let missing = 0, emptyGroups = 0, rows = 0;
  for (let j = 0; j < list.length; j++) {
    const u = unitLists === null ? { given: false } : unitCheck(unitLists[j], list[j].length);
    if (u.error) return u;
    const g = [];
    for (let i = 0; i < list[j].length; i++) {
      const e = list[j][i];
      if (isMissing(e)) { missing++; continue; }
      if (!isNum(e)) return err('values_must_be_numbers');
      if (u.given) { const key = unitKey(u.labels[i]); seen.set(key, (seen.get(key) || 0) + 1); }
      g.push(e); rows++;
    }
    if (g.length === 0) emptyGroups++; else kept.push({ name: names ? names[j] : String(j + 1), y: g });
  }
  if (unitLists !== null && seen.size < rows) return err('several_values_per_unit_values_are_not_independent', { values: rows, units: seen.size });
  const J = kept.length, N = rows;
  if (J < 2) return err('needs_at_least_two_groups', { groups: J });
  if (N - J < 1) return err('needs_more_values_than_groups', { n: N, groups: J });
  // the factor does not depend on the unit of the values: work in a unit that keeps sums and squares in range
  { const unit = unitOf(kept.flatMap(g => g.y)); for (const g of kept) g.y = g.y.map(e => e / unit); }
  const grand = kept.reduce((s, g) => s + g.y.reduce((a, b) => a + b, 0), 0) / N;
  let sst = 0, ssw = 0;
  const nj = kept.map(g => g.y.length), sums = [];
  for (const g of kept) {
    const m = g.y.reduce((a, b) => a + b, 0) / g.y.length;
    let s = 0;
    for (const e of g.y) { sst += (e - grand) ** 2; ssw += (e - m) ** 2; s += e - grand; }
    sums.push(s);
  }
  const allEqual = kept.every(g => g.y.every(e => e === kept[0].y[0]));
  if (allEqual || !(sst > 0)) return err('all_values_equal_nothing_to_compare');
  if (kept.every(g => g.y.every(e => e === g.y[0])) || !(ssw > 0)) return err('no_spread_inside_the_groups_bayes_factor_not_finite');
  const ssb = Math.max(0, sst - ssw), R2 = ssb / sst, F = (ssb / (J - 1)) / (ssw / (N - J));
  // centred design: M = diag(n) - n n'/N; its J - 1 non-zero eigenvalues and the projections of the group sums
  const balanced = nj.every(m => m === nj[0]);
  let lam, b2;
  if (balanced) { lam = new Array(J - 1).fill(nj[0]); b2 = null; } else {
    const M = nj.map((a, i) => nj.map((c, k) => (i === k ? a : 0) - a * c / N));
    const e = symEig(M), order = e.values.map((v, i) => i).sort((p, q) => e.values[q] - e.values[p]).slice(0, J - 1);
    lam = order.map(i => e.values[i]);
    b2 = order.map(i => { let s = 0; for (let k = 0; k < J; k++) s += e.vectors[k][i] * sums[k]; return s * s; });
  }
  const half = (N - 1) / 2;
  const logLik = balanced
    // SSW / SST, not 1 - R2: R2 is 1 to the last digit when the groups are almost perfectly separated
    ? g => { const m = nj[0]; return 0.5 * (N - J) * Math.log1p(m * g) - half * Math.log1p(m * g * (ssw / sst)); }
    // 1 - q/SST with q = sum b_i^2 g / (1 + g l_i): since the between-group sum of squares is sum b_i^2 / l_i, this is
    // [SSW + sum b_i^2 / (l_i (1 + g l_i))] / SST, a sum of positive terms (nothing is subtracted, so no digits are
    // lost when the groups are almost perfectly separated)
    : g => { let ld = 0, left = ssw; for (let i = 0; i < lam.length; i++) { ld += Math.log1p(g * lam[i]); left += b2[i] / (lam[i] * (1 + g * lam[i])); } return -0.5 * ld - half * Math.log(Math.min(1, left / sst)); };
  const logBf = logIntegralOverG(logLik, sc.r);
  if (!Number.isFinite(logBf)) return err('bayes_factor_could_not_be_worked_out');
  if (missing > 0) warnings.push('missing_values_left_out');
  if (emptyGroups > 0) warnings.push('empty_groups_left_out');
  if (unitLists === null) warnings.push('assumes_each_value_is_a_separate_unit');
  if (J === 2) warnings.push('two_groups_this_is_not_the_t_test_bayes_factor');
  if (nj.some(m => m < 2)) warnings.push('a_group_has_one_value');
  return finish(logBf, {
    method: 'bayes_factor_one_way_anova', n: N, units: N, groups: J, groupSizes: nj, groupNames: kept.map(g => g.name), missing, F, R2,
    df1: J - 1, df2: N - J, prior: { family: 'Cauchy-type (g-prior, inverse-gamma g)', on: 'standardised group effects', priorScale: sc.r, priorScaleName: sc.name },
    conventions: ANOVA_CONVENTIONS,
  }, warnings);
}

const REG_CONVENTIONS = Object.freeze({
  prior: 'Zellner-Siow: g-prior on the slopes of the centred predictors with g ~ inverse-gamma(1/2, r^2/2) (Liang et al. 2008; Rouder and Morey 2012); r is priorScale',
  scaleNames: 'medium sqrt(2)/4, wide 1/2, ultrawide sqrt(2)/2',
  null: 'all predictors together compared with the intercept-only model',
  collinear: 'predictors that repeat each other are refused by name (a reference program returns a number for them)',
  missing: 'a row with any missing value is left out',
  units: 'every row must come from a different experimental unit; several rows per unit are refused',
});

// regression(y, X, { rscale, unit }): X is an object of named columns or an array of columns.
export function regression(y, X, options = {}) {
  const { rscale, unit } = options || {};
  const sc = scaleOf('regression', rscale);
  if (!sc) return err('prior_scale_must_be_a_positive_number_or_a_known_name');
  if (!Array.isArray(y) || !X || typeof X !== 'object') return err('outcome_and_predictors_must_be_lists_of_numbers');
  const names = Array.isArray(X) ? X.map((_, i) => 'x' + (i + 1)) : Object.keys(X), cols = Array.isArray(X) ? X : Object.values(X);
  const p = cols.length;
  if (p < 1) return err('needs_at_least_one_predictor');
  if (!cols.every(c => Array.isArray(c) && c.length === y.length)) return err('predictors_must_be_as_long_as_the_outcome');
  const u = unitCheck(unit, y.length);
  if (u.error) return u;
  const rowsKept = [];
  let missing = 0;
  for (let i = 0; i < y.length; i++) {
    const row = [y[i], ...cols.map(c => c[i])];
    if (row.some(isMissing)) { missing++; continue; }
    if (!row.every(isNum)) return err('values_must_be_numbers');
    rowsKept.push(i);
  }
  const N = rowsKept.length;
  if (u.given) {
    const s = new Set(rowsKept.map(i => unitKey(u.labels[i])));
    if (s.size < N) return err('several_values_per_unit_values_are_not_independent', { values: N, units: s.size });
  }
  if (N < p + 2) return err('needs_more_rows_than_predictors', { n: N, predictors: p, needed: p + 2 });
  const centre = v => { const m = v.reduce((a, b) => a + b, 0) / v.length; return v.map(e => e - m); };
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  // neither the factor nor R2 depends on the unit of a column: each is divided by a power of two near its largest
  // absolute value, so that sums and squares stay in range
  const rescaled = v => { const unit = unitOf(v); return v.map(e => e / unit); };
  const yv = rescaled(rowsKept.map(i => y[i]));
  if (yv.every(e => e === yv[0])) return err('outcome_has_no_variation');
  const yc = centre(yv), sst = dot(yc, yc);
  // orthonormal basis of the centred predictors (Gram-Schmidt, each column swept twice); a column with nothing
  // left after the earlier ones is refused by name
  const basis = [];
  for (let j = 0; j < p; j++) {
    const raw = rescaled(rowsKept.map(i => cols[j][i]));
    if (raw.every(e => e === raw[0])) return err('predictor_has_no_variation', { predictor: names[j] });
    let v = centre(raw);
    const norm0 = Math.sqrt(dot(v, v));
    v = v.map(e => e / norm0);
    for (let pass = 0; pass < 2; pass++) for (const q of basis) { const c = dot(q, v); for (let i = 0; i < N; i++) v[i] -= c * q[i]; }
    const left = Math.sqrt(dot(v, v));
    if (!(left > 1e-8)) {
      // which earlier predictors it repeats: those with a non-zero share in its projection
      return err('predictors_repeat_each_other', { predictor: names[j], repeats: names.slice(0, j) });
    }
    basis.push(v.map(e => e / left));
  }
  let explained = 0;
  for (const q of basis) explained += dot(q, yc) ** 2;
  const R2 = Math.min(1, explained / sst);
  let rss = 0;
  { const res = yc.slice(); for (let pass = 0; pass < 2; pass++) for (const q of basis) { const c = dot(q, res); for (let i = 0; i < N; i++) res[i] -= c * q[i]; } rss = dot(res, res); }
  if (!(rss > 1e-20 * sst)) return err('perfect_fit_bayes_factor_not_finite');
  const oneMinus = rss / sst;
  const logLik = g => 0.5 * (N - 1 - p) * Math.log1p(N * g) - 0.5 * (N - 1) * Math.log1p(N * g * oneMinus);
  const logBf = logIntegralOverG(logLik, sc.r);
  if (!Number.isFinite(logBf)) return err('bayes_factor_could_not_be_worked_out');
  const warnings = [];
  if (missing > 0) warnings.push('rows_with_missing_values_left_out');
  if (!u.given) warnings.push('assumes_each_row_is_a_separate_unit');
  return finish(logBf, {
    method: 'bayes_factor_linear_regression', n: N, units: N, predictors: p, predictorNames: names, missing, R2: 1 - oneMinus,
    prior: { family: 'Zellner-Siow (g-prior, inverse-gamma g)', on: 'slopes of the centred predictors', priorScale: sc.r, priorScaleName: sc.name },
    conventions: REG_CONVENTIONS,
  }, warnings);
}

const COR_CONVENTIONS = Object.freeze({
  prior: 'stretched beta: (rho + 1)/2 ~ Beta(1/k, 1/k), k = priorScale (Ly, Verhagen and Wagenmakers 2016, after Jeffreys); k = 1 is uniform on rho',
  scaleNames: 'medium.narrow 1/sqrt(27), medium 1/3, wide 1/sqrt(3), ultrawide 1',
  coefficient: 'Pearson correlation of the raw values (ties are not ranked); two-sided',
  perfect: 'a correlation of exactly 1 or -1 is refused',
  missing: 'a pair with a missing value is left out',
  units: 'every pair must come from a different experimental unit; several pairs per unit are refused',
});

// log of 2F1(a, a; c; z), 0 <= z < 1, a > 0, c > a. method 'series': the power series, all terms positive, rescaled so
// it cannot overflow; it is slow when z is very near 1, so after 20000 terms (or with method 'integral') Euler's integral
//   2F1(a, b; c; z) = G(c) / (G(b) G(c-b)) integral_0^1 t^(b-1) (1-t)^(c-b-1) (1 - z t)^(-a) dt   (c > b > 0)
// is used instead, in s = logit(t), scaled by its peak.
export function logHyp2F1aa(a, c, z, method) {
  if (method !== 'integral') {
    let term = 1, sum = 1, shift = 0;
    const cap = method === 'series' ? 5e6 : 20000;
    for (let k = 0; k < cap; k++) {
      term *= (a + k) * (a + k) / ((c + k) * (k + 1)) * z;
      sum += term;
      if (sum > 1e200) { sum *= 1e-200; term *= 1e-200; shift += Math.log(1e200); }
      if (term <= 1e-17 * sum && (a + k + 1) * (a + k + 1) * z < (c + k + 1) * (k + 2)) return shift + Math.log(sum);
    }
    if (method === 'series') return null;
  }
  const d = c - a;
  if (!(d > 0)) return null;
  const sp = t => (t > 35 ? t + Math.exp(-t) : Math.log1p(Math.exp(t))); // log(1 + e^t)
  // t = 1 / (1 + e^-s): log t = -sp(-s), log(1 - t) = -sp(s), 1 - z t = ((1 - z) e^s + 1) / (1 + e^s)
  const lf = s => -a * sp(-s) - d * sp(s) - a * (sp(s + Math.log1p(-z)) - sp(s));
  let peak = -Infinity, at = 0;
  for (let s = -800; s <= 800; s += 0.25) { const v = lf(s); if (v > peak) { peak = v; at = s; } }
  let lo = at, hi = at;
  while (lo > -5000 && lf(lo) > peak - 50) lo -= 1;
  while (hi < 5000 && lf(hi) > peak - 50) hi += 1;
  const v = integrate(s => Math.exp(lf(s) - peak), lo, hi, 1e-13, 480);
  if (!(v > 0) || !Number.isFinite(v)) return null;
  return peak + Math.log(v) + lgamma(c) - lgamma(a) - lgamma(d);
}

// correlation(x, y, { rscale, unit })
export function correlation(x, y, options = {}) {
  const { rscale, unit } = options || {};
  const sc = scaleOf('correlation', rscale);
  if (!sc) return err('prior_scale_must_be_a_positive_number_or_a_known_name');
  if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length) return err('needs_two_lists_of_the_same_length');
  const u = unitCheck(unit, x.length);
  if (u.error) return u;
  const a = [], b = [], labels = new Set();
  let missing = 0;
  for (let i = 0; i < x.length; i++) {
    if (isMissing(x[i]) || isMissing(y[i])) { missing++; continue; }
    if (!isNum(x[i]) || !isNum(y[i])) return err('values_must_be_numbers');
    a.push(x[i]); b.push(y[i]);
    if (u.given) labels.add(unitKey(u.labels[i]));
  }
  const n = a.length;
  if (u.given && labels.size < n) return err('several_values_per_unit_values_are_not_independent', { values: n, units: labels.size });
  if (n < 3) return err('needs_at_least_three_pairs', { n });
  if (a.every(e => e === a[0]) || b.every(e => e === b[0])) return err('a_variable_has_no_variation');
  { const ua = unitOf(a), ub = unitOf(b); for (let i = 0; i < n; i++) { a[i] /= ua; b[i] /= ub; } } // r does not depend on the units
  const ma = a.reduce((s, e) => s + e, 0) / n, mb = b.reduce((s, e) => s + e, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sxx += (a[i] - ma) ** 2; syy += (b[i] - mb) ** 2; sxy += (a[i] - ma) * (b[i] - mb); }
  const r = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)));
  // perfect line: the points leave nothing off the line (checked on the residual, not on r rounding to 1)
  if (!(1 - r * r > 1e-14)) return err('perfect_correlation_bayes_factor_not_finite', { r: Math.sign(r) });
  const k = sc.r, c = (2 + n * k) / (2 * k);
  const lh = logHyp2F1aa((n - 1) / 2, c, r * r);
  if (lh === null) return err('correlation_too_close_to_perfect_to_work_out');
  const logBf = ((k - 2) / k) * Math.LN2 + 0.5 * Math.log(Math.PI) - (2 * lgamma(1 / k) - lgamma(2 / k))
    + lgamma((2 + (n - 1) * k) / (2 * k)) - lgamma(c) + lh;
  if (!Number.isFinite(logBf)) return err('bayes_factor_could_not_be_worked_out');
  const warnings = [];
  if (missing > 0) warnings.push('pairs_with_missing_values_left_out');
  if (!u.given) warnings.push('assumes_each_pair_is_a_separate_unit');
  if (new Set(a).size < n || new Set(b).size < n) warnings.push('tied_values_present');
  return finish(logBf, {
    method: 'bayes_factor_pearson_correlation', n, units: n, missing, r,
    prior: { family: 'stretched beta', on: 'the correlation', priorScale: k, priorScaleName: sc.name },
    conventions: COR_CONVENTIONS,
  }, warnings);
}

const PROP_CONVENTIONS = Object.freeze({
  prior: 'logit(p) ~ Logistic(logit(p0), r), r = priorScale; with p0 = 1/2, r = 1 is the uniform prior on p',
  scaleNames: 'medium 1/2, wide sqrt(2)/2, ultrawide 1',
  null: 'the share equals p0 exactly; two-sided',
  units: 'the trials must be independent (one per experimental unit); counts of repeated trials on the same unit do not qualify',
});

// proportion(successes, trials, { p0, rscale })
export function proportion(successes, trials, options = {}) {
  const { p0 = 0.5, rscale } = options || {};
  const sc = scaleOf('proportion', rscale);
  if (!sc) return err('prior_scale_must_be_a_positive_number_or_a_known_name');
  if (!Number.isInteger(successes) || !Number.isInteger(trials) || successes < 0 || trials < 0) return err('counts_must_be_whole_numbers');
  if (trials === 0) return err('no_trials');
  if (successes > trials) return err('more_successes_than_trials');
  if (!isNum(p0) || !(p0 > 0 && p0 < 1)) return err('null_share_must_be_between_0_and_1');
  const y = successes, f = trials - successes, r = sc.r, mu = Math.log(p0 / (1 - p0));
  // log(1 + e^t) without overflow
  const softplus = t => (t > 35 ? t + Math.exp(-t) : Math.log1p(Math.exp(t)));
  const l0 = y * Math.log(p0) + f * Math.log1p(-p0);
  const lf = t => {
    const z = (t - mu) / r;
    return -y * softplus(-t) - f * softplus(t) - l0 - Math.abs(z) - 2 * softplus(-Math.abs(z)) - Math.log(r);
  };
  const lo = mu - 120 * r - 40, hi = mu + 120 * r + 40;
  let peak = -Infinity;
  for (let i = 0; i <= 4000; i++) peak = Math.max(peak, lf(lo + (hi - lo) * i / 4000));
  const logBf = peak + Math.log(integrate(t => Math.exp(lf(t) - peak), lo, hi, 1e-13, 960));
  if (!Number.isFinite(logBf)) return err('bayes_factor_could_not_be_worked_out');
  const warnings = ['assumes_each_trial_is_a_separate_unit'];
  if (y === 0 || f === 0) warnings.push('all_trials_gave_the_same_result');
  return finish(logBf, {
    method: 'bayes_factor_one_proportion', successes: y, trials, n: trials, share: y / trials, p0,
    prior: { family: 'logistic', on: 'the log-odds, centred on the null share', priorScale: r, priorScaleName: sc.name },
    conventions: PROP_CONVENTIONS,
  }, warnings);
}
