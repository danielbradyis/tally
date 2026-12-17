// Tally's Mardia tests of multivariate normality (catalogue row 1.24; batch 6, 25 November 2026).
//
// Written from the published mathematics:
//   Mardia KV (1970) Measures of multivariate skewness and kurtosis with applications.
//     Biometrika 57: 519-530 (b1p, b2p, n b1p / 6 as chi-square on p(p+1)(p+2)/6 degrees of
//     freedom, the kurtosis as a normal deviate with mean p(p+2) and variance 8p(p+2)/n).
//   Mardia KV (1974) Applications of some measures of multivariate skewness and kurtosis in
//     testing normality and robustness studies. Sankhya B 36: 115-128 (the small-sample factor
//     for the skewness statistic and the exact mean and variance of b2p under normality).
//
// With m_ij = (x_i - mean)' S^-1 (x_j - mean), S the covariance matrix with DIVISOR n:
//   b1p = (1 / n^2) sum_i sum_j m_ij^3            (skewness)
//   b2p = (1 / n) sum_i m_ii^2                    (kurtosis)
//   skewness, asymptotic:    n b1p / 6                      chi-square, df = p(p+1)(p+2)/6
//   skewness, small-sample:  k n b1p / 6, k = (p+1)(n+1)(n+3) / (n ((n+1)(p+1) - 6)), same df
//   kurtosis, asymptotic:    z = (b2p - p(p+2)) / sqrt(8p(p+2)/n)
//   kurtosis, small-sample:  z = (b2p - p(p+2)(n-1)/(n+1)) / sqrt(exact variance),
//                            exact variance = 8p(p+2)(n-3)(n-p-1)(n-p+1) / ((n+1)^2 (n+3)(n+5))
// Kurtosis p-values are two-sided.
//
// Where tools differ (docs/jobs/batch6/REFS-NOTES.md): the covariance divisor. Mardia's own is n
// (used here and by R's MVN); R's psych::mardia uses n - 1, which multiplies b1p by ((n-1)/n)^3
// and b2p by ((n-1)/n)^2. The n - 1 forms are returned beside the main ones, named, so either
// tool's printout can be checked. MVN prints the small-sample skewness statistic below n = 20.
//
// S is never inverted: m_ij comes from the pivoted QR factor of the centred data (./mat.mjs), so
// accuracy follows the condition of the data; 'near_collinear_accuracy' when the estimate passes 1e-8.
// Each column is first divided by a power of two near its largest absolute value. The statistics
// do not depend on the unit of a column, a power of two changes no digit of an ordinary number,
// and squares of very large or very small values (1e200, 1e-200) then neither overflow nor vanish.
//
// The unit: each row must be one independent unit. When a unit label is given and a unit has
// several rows (animals in a cage, repeated measurements), its rows are averaged first and n is
// the number of units.
//
// No dependency beyond ../linalg and the distributions module. All code MIT, written for Tally.

import { createMat, accuracyReport } from './mat.mjs';

const bad = m => { throw new Error('mardia: ' + m); };
const isMissing = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));

export const MARDIA_SMALL_N = 20; // below this many units the small-sample skewness statistic is the one to read (the rule of R's MVN)
export const MARDIA_MAX_ROWS = 5000; // the sum over pairs of rows is quadratic

export function createMardia({ la, dist } = {}) {
  if (!la) bad('the linear algebra module is needed');
  if (!dist || typeof dist.chi2Sf !== 'function' || typeof dist.normSf !== 'function') bad('the distributions module is needed');
  const mat = createMat(la);

  // f: the factor (n - 1) / n of the n - 1 covariance form (1 for Mardia's divisor n). b2p of that form is f^2 times
  // Mardia's, so its exact mean and variance under normality are f^2 and f^4 times his.
  function tests(n, p, b1p, b2p, f = 1) {
    const df = p * (p + 1) * (p + 2) / 6, stat = n * b1p / 6;
    const k = (p + 1) * (n + 1) * (n + 3) / (n * ((n + 1) * (p + 1) - 6));
    const z = (b2p - p * (p + 2)) / Math.sqrt(8 * p * (p + 2) / n);
    const mean = f * f * p * (p + 2) * (n - 1) / (n + 1);
    const variance = f ** 4 * 8 * p * (p + 2) * (n - 3) * (n - p - 1) * (n - p + 1) / ((n + 1) ** 2 * (n + 3) * (n + 5));
    // variance 0 (n = 3, or n = p + 1): b2p takes one value whatever the data, so there is no test (not z = -Infinity, P = 0)
    const zs = variance > 0 ? (b2p - mean) / Math.sqrt(variance) : NaN;
    return {
      b1p, b2p,
      skewness: {
        df,
        asymptotic: { statistic: stat, p: dist.chi2Sf(stat, df) },
        smallSample: { factor: k, statistic: k * stat, p: dist.chi2Sf(k * stat, df) },
      },
      kurtosis: {
        asymptotic: { z, p: 2 * dist.normSf(Math.abs(z)), mean: p * (p + 2), variance: 8 * p * (p + 2) / n },
        smallSample: { z: zs, p: variance > 0 ? 2 * dist.normSf(Math.abs(zs)) : NaN, mean, variance },
      },
    };
  }

  /**
   * Mardia's multivariate skewness and kurtosis tests. X: rows by p columns of numbers.
   * options.unit: one label for each row; rows of the same unit are averaged first.
   * Rows with a missing value (null, undefined, '', NaN) are left out and counted.
   * Returns { n, p, rows, rowsLeftOut, units, b1p, b2p,
   *   skewness: { df, asymptotic: { statistic, p }, smallSample: { factor, statistic, p } },
   *   kurtosis: { asymptotic: { z, p, mean, variance }, smallSample: { z, p, mean, variance } },
   *   covarianceDivisorNMinus1: { b1p, b2p, skewness, kurtosis } (the same tests on the n - 1 forms),
   *   recommended: { skewness: 'smallSample' | 'asymptotic', kurtosis: 'asymptotic' },
   *   conventions, accuracy: { kappa, estimatedError }, warnings }.
   * warnings: 'rows_with_missing_values_left_out', 'rows_averaged_within_units',
   * 'few_units_read_small_sample_skewness' (n below 20), 'near_collinear_accuracy',
   * 'small_sample_kurtosis_not_defined' (n = 3 or n = p + 1: the exact variance of b2p is 0; z and P are NaN).
   * Refused, with a message: too few units (n < p + 2), a constant column, a column that is an
   * exact combination of the others, text in a cell, an infinite value, a missing unit label.
   */
  function mardia(X, options = {}) {
    if (!Array.isArray(X) || !X.length || !X.every(r => Array.isArray(r))) bad('the data must be a table: one row for each unit, one column for each variable');
    const p = X[0].length;
    if (!p) bad('at least one column is needed');
    if (X.length > MARDIA_MAX_ROWS) bad('at most ' + MARDIA_MAX_ROWS + ' rows');
    const unit = options.unit;
    if (unit !== undefined && (!Array.isArray(unit) || unit.length !== X.length)) bad('one unit label for each row is needed');
    const warnings = [];
    let kept = [], keptUnit = [], rowsLeftOut = 0;
    X.forEach((r, i) => {
      if (r.length !== p) bad('row ' + (i + 1) + ' has ' + r.length + ' values; every row needs ' + p);
      if (r.some(isMissing)) { rowsLeftOut++; return; }
      r.forEach((v, j) => { if (typeof v !== 'number' || !Number.isFinite(v)) bad('row ' + (i + 1) + ', column ' + (j + 1) + ' is not a finite number'); });
      if (unit) {
        // a label is read by its trimmed text: the number 1 and the text "1", and "A" and "A ", are one unit
        const key = isMissing(unit[i]) ? '' : String(unit[i]).trim();
        if (key === '') bad('the unit label of row ' + (i + 1) + ' is missing');
        keptUnit.push(key);
      }
      kept.push(r);
    });
    const rows = kept.length;
    if (rowsLeftOut) warnings.push('rows_with_missing_values_left_out');
    const scale = new Array(p).fill(1);
    for (let j = 0; j < p; j++) { const big = kept.reduce((m, r) => Math.max(m, Math.abs(r[j])), 0); if (big > 0) scale[j] = 2 ** Math.floor(Math.log2(big)); }
    kept = kept.map(r => r.map((v, j) => v / scale[j]));
    let units = null;
    if (unit) {
      const at = new Map(), sums = [], counts = [];
      kept.forEach((r, i) => {
        let u = at.get(keptUnit[i]);
        if (u === undefined) { u = sums.length; at.set(keptUnit[i], u); sums.push(new Array(p).fill(0)); counts.push(0); }
        for (let j = 0; j < p; j++) sums[u][j] += r[j];
        counts[u]++;
      });
      units = sums.length;
      if (units < rows) { kept = sums.map((s, u) => s.map(v => v / counts[u])); warnings.push('rows_averaged_within_units'); }
    }
    const n = kept.length;
    if (n < p + 2) bad('too few ' + (unit ? 'units' : 'complete rows') + ': ' + n + ' for ' + p + ' columns; at least ' + (p + 2) + ' are needed');
    const centre = new Array(p).fill(0);
    for (const r of kept) for (let j = 0; j < p; j++) centre[j] += r[j] / n;
    const C = kept.map(r => r.map((v, j) => v - centre[j]));
    const S = Array.from({ length: p }, () => new Array(p).fill(0));
    for (const r of C) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) S[a][b] += r[a] * r[b] / n;
    for (let j = 0; j < p; j++) {
      const size = kept.reduce((m, r) => Math.max(m, Math.abs(r[j])), 0);
      if (!(S[j][j] > 1e-24 * size * size)) bad('column ' + (j + 1) + ' is constant, so the test is not defined');
    }
    const F = mat.chol(S) ? mat.covFactor(C, n) : null;
    if (!F || !Number.isFinite(F.kappa)) bad('the covariance matrix is singular: one column is an exact combination of the others; leave one out');
    const W = mat.whiten(C, F); // rows w_i with w_i . w_j = m_ij
    let s3 = 0, s4 = 0;
    for (let i = 0; i < n; i++) {
      const wi = W[i];
      let mii = 0;
      for (let a = 0; a < p; a++) mii += wi[a] * wi[a];
      s3 += mii ** 3; s4 += mii * mii;
      for (let j = i + 1; j < n; j++) {
        let m = 0;
        for (let a = 0; a < p; a++) m += wi[a] * W[j][a];
        s3 += 2 * m ** 3;
      }
    }
    const b1p = s3 / (n * n), b2p = s4 / n, f = (n - 1) / n;
    if (n < MARDIA_SMALL_N) warnings.push('few_units_read_small_sample_skewness');
    if (!((n - 3) * (n - p - 1) * (n - p + 1) > 0)) warnings.push('small_sample_kurtosis_not_defined');
    const acc = accuracyReport(F.kappa, warnings);
    return {
      n, p, rows, rowsLeftOut, units,
      ...tests(n, p, b1p, b2p),
      covarianceDivisorNMinus1: tests(n, p, b1p * f ** 3, b2p * f * f, f),
      recommended: { skewness: n < MARDIA_SMALL_N ? 'smallSample' : 'asymptotic', kurtosis: 'asymptotic' },
      conventions: {
        covarianceDivisor: 'n (Mardia 1970; as R MVN). The n - 1 forms (as R psych::mardia) are in covarianceDivisorNMinus1',
        skewness: 'asymptotic: n b1p / 6; smallSample: the same times (p+1)(n+1)(n+3) / (n ((n+1)(p+1) - 6)) (Mardia 1974); both chi-square on p(p+1)(p+2)/6 degrees of freedom',
        kurtosis: 'asymptotic: mean p(p+2), variance 8p(p+2)/n (Mardia 1970); smallSample: the exact mean and variance of b2p under normality (Mardia 1974); p-values two-sided',
        recommended: 'below ' + MARDIA_SMALL_N + ' units the small-sample skewness statistic (the rule of R MVN); the kurtosis as MVN prints it (asymptotic)',
        missing: 'rows with a missing value are left out (complete rows only)',
        unit: 'each row is one independent unit; with unit labels, rows of one unit are averaged first and n is the number of units; a label is read by its trimmed text (1 and "1" are the same unit)',
      },
      accuracy: acc.accuracy, warnings: acc.warnings,
    };
  }

  return { mardia };
}
