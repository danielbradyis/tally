// Tally Hotelling T-squared control chart (catalogue row 22.13): Phase I (limits from the data
// themselves, for a retrospective look) and Phase II (new observations against limits from Phase I
// data). Individual observations or subgroups of equal size. Plain JavaScript, no page.
//
// Written from formulas only (no code read from any package):
//   Montgomery (2013) Introduction to Statistical Quality Control, 7th ed., 11.3: (11.19) and
//     (11.20) subgroup limits, (11.33) to (11.35) individual observations.
//   Tracy, Young and Mason (1992) Journal of Quality Technology 24, 88-95 (the beta limit for
//     individuals in Phase I).
//   Alt (1985) in Encyclopedia of Statistical Sciences 6 (Phase I and II limits for subgroups).
//
// T-squared for subgroup i (size n, m subgroups, p variables): n (xbar_i - xbarbar)' Sbar^-1
// (xbar_i - xbarbar), Sbar the mean of the subgroup covariance matrices. Individuals (n = 1):
// (x_i - xbar)' S^-1 (x_i - xbar), S the sample covariance (divisor m - 1).
// Upper limits at false-alarm probability alpha per point (LCL 0):
//   subgroups, Phase I:  p (m - 1)(n - 1) / (mn - m - p + 1) F(1 - alpha; p, mn - m - p + 1)
//   subgroups, Phase II: p (m + 1)(n - 1) / (mn - m - p + 1) F(1 - alpha; p, mn - m - p + 1)
//   individuals, Phase I:  (m - 1)^2 / m Beta(1 - alpha; p / 2, (m - p - 1) / 2)
//   individuals, Phase II: p (m + 1)(m - 1) / (m (m - p)) F(1 - alpha; p, m - p)
// The beta quantile comes from the F quantile: B = a F / (b + a F), F = F(1 - alpha; 2a, 2b).
// S is never inverted (set 9, 19 Nov 2026): T-squared is |R^-T P' d|^2 from the pivoted QR factor
// of the centred rows (triangular solves), so accuracy follows the condition of the data;
// warnings: 'near_collinear_accuracy' when the estimated error 20 kappa u passes 1e-8.

import { createMat, shape, crossprod, colMeans, accuracyReport } from './mat.mjs';

const bad = message => { throw new TypeError('chart: ' + message); };

export function createChart({ la, dist } = {}) {
  if (!la) bad('the linear algebra module is needed');
  const mat = createMat(la);
  const fInv = (q, d1, d2) => (dist && dist.fInv && d1 > 0 && d2 > 0 ? dist.fInv(q, d1, d2) : NaN);

  function matrix(X, what) {
    let size;
    try { size = shape(X, what); } catch (e) { return bad(e.message.replace(/^mat: /, '')); }
    return size;
  }

  /**
   * Hotelling T-squared chart.
   * X: the Phase I data, rows in time order (m n rows by p columns).
   * options.size: subgroup size n (default 1: individual observations); consecutive blocks of n rows
   *   form the subgroups. options.alpha: false-alarm probability per point (default 0.0027, the
   *   three-sigma rate of a Shewhart chart). options.newData: Phase II rows (a multiple of n),
   *   charted against the Phase II limit from the Phase I mean and covariance.
   * Returns { p, m, n, alpha, centre, covariance, phase1: { T2, ucl, lcl, signals (0-based
   *   subgroup numbers above the limit) }, phase2: { T2, ucl, lcl, signals } or null, accuracy,
   *   warnings }.
   */
  function hotellingChart(X, options = {}) {
    const [rows, p] = matrix(X, 'hotellingChart');
    const n = options.size ?? 1, alpha = options.alpha ?? 0.0027;
    if (!Number.isInteger(n) || n < 1) bad('size must be a whole number of at least 1');
    if (!(alpha > 0 && alpha < 1)) bad('alpha must be between 0 and 1');
    if (rows % n !== 0) bad('the number of rows (' + rows + ') is not a multiple of the subgroup size (' + n + ')');
    const m = rows / n;
    const groups = Array.from({ length: m }, (_, k) => X.slice(k * n, (k + 1) * n));
    const means = groups.map(gr => colMeans(gr));
    const centre = colMeans(means);
    let C, div;
    if (n === 1) {
      if (m - p - 1 <= 0) bad('individual observations need more than p + 1 rows (' + (p + 1) + ')');
      C = X.map(x => x.map((u, j) => u - centre[j])); div = m - 1;
    } else {
      if (m * n - m - p + 1 <= 0) bad('too few subgroups for this many variables: m (n - 1) must be at least p');
      C = [].concat(...groups.map((gr, k) => gr.map(x => x.map((u, j) => u - means[k][j])))); div = (n - 1) * m;
    }
    const S = crossprod(C).map(r => r.map(u => u / div));
    // Gate: Cholesky of S in correlation form (as before set 9); T-squared from the QR factor of C.
    const F = mat.chol(S) ? mat.covFactor(C, div) : null;
    if (!F) bad('the covariance matrix is singular (a column is constant or a combination of the others)');
    const stat = mu => n * mat.mahalanobis(F, mu.map((u, j) => u - centre[j]));
    let ucl1, ucl2;
    if (n === 1) {
      const a = p / 2, b = (m - p - 1) / 2, F = fInv(1 - alpha, 2 * a, 2 * b);
      ucl1 = (m - 1) ** 2 / m * (a * F / (b + a * F));
      ucl2 = p * (m + 1) * (m - 1) / (m * (m - p)) * fInv(1 - alpha, p, m - p);
    } else {
      const d2 = m * n - m - p + 1, F = fInv(1 - alpha, p, d2);
      ucl1 = p * (m - 1) * (n - 1) / d2 * F;
      ucl2 = p * (m + 1) * (n - 1) / d2 * F;
    }
    const T1 = means.map(stat);
    const signals = (T, ucl) => T.flatMap((t, i) => (t > ucl ? [i] : []));
    let phase2 = null;
    if (options.newData != null) {
      const [r2, p2] = matrix(options.newData, 'hotellingChart newData');
      if (p2 !== p) bad('newData must have ' + p + ' columns');
      if (r2 % n !== 0) bad('the rows of newData are not a multiple of the subgroup size');
      const T2 = Array.from({ length: r2 / n }, (_, k) => stat(colMeans(options.newData.slice(k * n, (k + 1) * n))));
      phase2 = { T2, ucl: ucl2, lcl: 0, signals: signals(T2, ucl2) };
    }
    return { p, m, n, alpha, centre, covariance: S, phase1: { T2: T1, ucl: ucl1, lcl: 0, signals: signals(T1, ucl1) }, phase2, ...accuracyReport(F.kappa) };
  }

  return Object.freeze({ hotellingChart });
}
