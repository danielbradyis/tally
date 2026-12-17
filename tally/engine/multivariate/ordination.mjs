// Tally correspondence analysis, Procrustes rotation with its permutation test (PROTEST), and
// Box's M test of equal covariance matrices. Plain JavaScript, no page, no dependency.
//
// Written from formulas only (no code read from any package; vegan, ca and heplots are GPL,
// their numbers are used in the tests, never their code):
//   Greenacre (2017) Correspondence Analysis in Practice, 3rd ed., ch. 4 to 6 and Appendix A
//     (the SVD of the standardised residuals S = Dr^-1/2 (P - r c') Dc^-1/2).
//   Gower (1975) Psychometrika 40:33 and Schonemann (1966) Psychometrika 31:1 (orthogonal
//     Procrustes by the SVD of X'Y); Jackson (1995) Ecoscience 2:297 and Peres-Neto and
//     Jackson (2001) Oecologia 129:169 (PROTEST: r = sum of singular values after both
//     configurations are centred and scaled to unit sum of squares).
//   Box (1949) Biometrika 36:317; Rencher (2002) 7.3.2 (M, its chi-square and F forms).
//
// Usage: const od = createOrdination({ la, dist });   // dist: { fSf, chi2Sf } from ../lm/boost-dist.mjs
// Bad input is refused with a TypeError that starts 'ordination: '.

import { GENERATOR } from '../resampling/rng.mjs';
import { shape, transpose, mul, crossprod, colMeans, centred, fixSigns, createMat, accuracyReport } from './mat.mjs';
import { permutationSet, TIE_TOL } from './distance-tests.mjs';

const bad = message => { throw new TypeError('ordination: ' + message); };
const MAX_ELEMENTS = 2 ** 21;

function matrix(X, what) {
  let size;
  try { size = shape(X, what); } catch (e) { return bad(e.message.replace(/^mat: /, '')); }
  if (size[0] * size[1] > MAX_ELEMENTS) bad(what + ': the matrix is too large (at most ' + MAX_ELEMENTS + ' entries)');
  return size;
}

export function createOrdination({ la, dist } = {}) {
  if (!la || typeof la.svd !== 'function') bad('createOrdination needs the linear algebra module (loadLinalg)');
  const mat = createMat(la);

  /**
   * Correspondence analysis of a table of counts (or other non-negative values) N, r by c.
   * Returns { n (grand total), eigenvalues (principal inertias, k = min(r, c) - 1, the zero ones
   * kept), singularValues, totalInertia, proportion, chi2, df, p (chi-square test of
   * independence), rowMass, colMass, rowInertia, colInertia, rowStandard, colStandard (standard
   * coordinates), rowPrincipal, colPrincipal (standard times the singular value) }.
   * Sign rule: the column of the left singular vectors has its entry of largest absolute value
   * positive; the right vectors follow.
   */
  function ca(N) {
    const [r, c] = matrix(N, 'ca');
    if (r < 2 || c < 2) bad('ca: the table needs at least two rows and two columns');
    let n = 0;
    N.forEach((row, i) => row.forEach(v => { if (v < 0) bad('ca: values must not be negative (row ' + (i + 1) + ')'); n += v; }));
    const rowMass = N.map(row => row.reduce((s, v) => s + v, 0) / n);
    const colMass = new Array(c).fill(0);
    N.forEach(row => row.forEach((v, j) => { colMass[j] += v / n; }));
    rowMass.forEach((m, i) => { if (!(m > 0)) bad('ca: row ' + (i + 1) + ' sums to 0'); });
    colMass.forEach((m, j) => { if (!(m > 0)) bad('ca: column ' + (j + 1) + ' sums to 0'); });
    const S = N.map((row, i) => row.map((v, j) => (v / n - rowMass[i] * colMass[j]) / Math.sqrt(rowMass[i] * colMass[j])));
    const k = Math.min(r, c) - 1;
    const sv = la.svd(S);
    const U = sv.U.map(row => row.slice(0, k)), V = sv.V.map(row => row.slice(0, k));
    const { V: Uf, signs } = fixSigns(U);
    const Vf = V.map(row => row.map((u, j) => u * signs[j]));
    const singularValues = sv.s.slice(0, k);
    const eigenvalues = singularValues.map(s => s * s);
    let totalInertia = 0;
    S.forEach(row => row.forEach(v => { totalInertia += v * v; }));
    const rowStandard = Uf.map((row, i) => row.map(u => u / Math.sqrt(rowMass[i])));
    const colStandard = Vf.map((row, j) => row.map(u => u / Math.sqrt(colMass[j])));
    const chi2 = n * totalInertia, df = (r - 1) * (c - 1);
    return {
      n, eigenvalues, singularValues, totalInertia, proportion: eigenvalues.map(e => e / totalInertia),
      chi2, df, p: dist ? dist.chi2Sf(chi2, df) : NaN, rowMass, colMass,
      rowInertia: S.map(row => row.reduce((s, v) => s + v * v, 0)),
      colInertia: colMass.map((_, j) => S.reduce((s, row) => s + row[j] * row[j], 0)),
      rowStandard, colStandard,
      rowPrincipal: rowStandard.map(row => row.map((u, a) => u * singularValues[a])),
      colPrincipal: colStandard.map(row => row.map((u, a) => u * singularValues[a])),
    };
  }

  // Both configurations as n by q (Y padded with zero columns when it has fewer, as is usual).
  function pair(X, Y, what) {
    const [n, p] = matrix(X, what), [m, q] = matrix(Y, what);
    if (n !== m) bad(what + ': the two configurations must have the same number of rows');
    if (n < 3) bad(what + ': at least three rows are needed');
    if (q > p) bad(what + ': the second configuration has more columns than the first (swap them)');
    const Yp = Y.map(row => row.concat(new Array(p - q).fill(0)));
    const Xc = centred(X), Yc = centred(Yp);
    const ss = M => M.reduce((s, row) => s + row.reduce((t, v) => t + v * v, 0), 0);
    const sx = ss(Xc), sy = ss(Yc);
    if (!(sx > 0) || !(sy > 0)) bad(what + ': a configuration has every row the same');
    return { n, p, Xc, Yc, sx, sy, meanX: colMeans(X), meanY: colMeans(Yp) };
  }

  /**
   * Procrustes rotation of Y to the target X (rows matched). options: scale (default true),
   * symmetric (default false; both centred and scaled to unit sum of squares, then ss is
   * symmetric in X and Y and the scale is not used). Reflections are allowed.
   * Returns { ss (residual sum of squares), rmse (sqrt(ss / n)), rotation (p by p after Y is padded with zero columns to p; its first q rows are R for the unpadded Y),
   * scale, translation (X mean minus scale times rotated Y mean; zeros in the symmetric form), fitted (rotated Y), residuals
   * (per row distance), correlation (sqrt(1 - ss) in the symmetric form) }.
   */
  function procrustes(X, Y, options = {}) {
    const P = pair(X, Y, 'procrustes'), symmetric = options.symmetric ?? false;
    const useScale = symmetric ? true : (options.scale ?? true);
    let Xc = P.Xc, Yc = P.Yc, sx = P.sx, sy = P.sy;
    if (symmetric) {
      Xc = Xc.map(row => row.map(v => v / Math.sqrt(P.sx))); Yc = Yc.map(row => row.map(v => v / Math.sqrt(P.sy)));
      sx = 1; sy = 1;
    }
    const sv = la.svd(crossprod(Xc, Yc)); // X'Y = U S V'
    const R = mul(sv.V, transpose(sv.U)); // Y R best matches X
    const trace = sv.s.reduce((s, v) => s + v, 0);
    const scale = useScale ? trace / sy : 1;
    const ss = Math.max(sx + scale * scale * sy - 2 * scale * trace, 0);
    const fitted = mul(Yc, R).map(row => row.map(v => v * scale));
    const rotMean = mul([P.meanY], R)[0];
    // symmetric: both sets are centred and scaled first, so their means are 0 and so is the translation (as vegan)
    const translation = symmetric ? P.meanX.map(() => 0) : P.meanX.map((v, j) => v - scale * rotMean[j]);
    const residuals = fitted.map((row, i) => Math.sqrt(row.reduce((s, v, j) => s + (Xc[i][j] - v) ** 2, 0)));
    return {
      ss, rmse: Math.sqrt(ss / P.n), rotation: R, scale, translation, fitted, residuals, symmetric,
      correlation: symmetric ? Math.sqrt(Math.max(1 - ss, 0)) : NaN,
    };
  }

  /**
   * PROTEST: the symmetric Procrustes correlation r = sqrt(1 - ss) and its permutation P (rows
   * of Y permuted: Y*[i] = Y[p[i]]; P = (count(r* >= r) + 1) / (B + 1)). options: permutations
   * (default 9,999), seed (default 1), strata, permutationMatrix (0-based index arrays).
   * Returns { statistic (r), ss, p, permutations, seed, source, generator, strata, fit }.
   */
  function protest(X, Y, options = {}) {
    const P = pair(X, Y, 'protest');
    const Xs = P.Xc.map(row => row.map(v => v / Math.sqrt(P.sx))), Ys = P.Yc.map(row => row.map(v => v / Math.sqrt(P.sy)));
    const r0 = la.svd(crossprod(Xs, Ys)).s.reduce((s, v) => s + v, 0);
    let set;
    try { set = permutationSet(P.n, options, 'protest'); } catch (e) { return bad(e.message.replace(/^distance: /, '')); }
    const perms = set.perms;
    let count = 0;
    const tol = TIE_TOL * Math.max(r0, 1);
    for (const p of perms) {
      const Yp = Array.from(p, i => Ys[i]);
      if (la.svd(crossprod(Xs, Yp)).s.reduce((s, v) => s + v, 0) >= r0 - tol) count++;
    }
    return {
      statistic: r0, ss: 1 - r0 * r0, p: (count + 1) / (perms.length + 1),
      permutations: perms.length, seed: set.seed, source: set.source, generator: set.source === 'seeded' ? GENERATOR : null, strata: options.strata != null,
      fit: procrustes(X, Y, { symmetric: true }),
    };
  }

  /**
   * Box's M test that g groups share one covariance matrix. X: n by p; groups: one label per row.
   * M = (N - g) ln|S| - sum (n_i - 1) ln|S_i| (S_i with divisor n_i - 1, S pooled).
   * Returns { M, chi2: { statistic, df, p }, F: { statistic, df1, df2, p }, groups, counts, logDet,
   * pooledLogDet, accuracy, warnings }. Log-determinants come from the pivoted QR factor of each
   * group's centred rows (and of all of them stacked, for the pooled matrix; set 9), not from the
   * cross-products, so accuracy follows the condition of the data; 'near_collinear_accuracy' when
   * the estimated error passes 1e-8 (kappa the largest over the factors; the estimate is per
   * log-determinant, and M multiplies them by up to N - g, so M's absolute error can be about N times
   * larger). Sensitive to non-normality (Rencher 7.3.2): a small p can mean heavy tails.
   * Data the test cannot be worked out on are refused, not thrown: { ok: false, status: 'not_computable', reason,
   * group, rows, columns, groups, counts } with M and every statistic NaN. reason 'group_too_small' (a group with no
   * more rows than columns: its covariance matrix cannot be of full rank) or 'covariance_singular' (group null for
   * the pooled matrix). A result that was computed carries ok: true.
   */
  function boxM(X, groups) {
    const [n, p] = matrix(X, 'boxM');
    if (!groups || groups.length !== n) bad('boxM: one group label per row is needed');
    const keys = Array.from(groups, (u, i) => {
      if (u == null || u === '' || (typeof u === 'number' && !Number.isFinite(u))) bad('boxM: a group label is missing (row ' + (i + 1) + ')');
      return typeof u === 'number' ? 'n' + u : 's' + u;
    });
    const levels = Array.from(new Set(keys)), g = levels.length;
    if (g < 2) bad('boxM: at least two groups are needed');
    const rows = levels.map(l => X.filter((_, i) => keys[i] === l));
    const counts = rows.map(r => r.length);
    const labels = levels.map(l => (l[0] === 'n' ? Number(l.slice(1)) : l.slice(1)));
    const refuse = (reason, k) => ({
      ok: false, status: 'not_computable', reason, group: k == null ? null : labels[k], rows: k == null ? null : counts[k], columns: p,
      M: NaN, chi2: { statistic: NaN, df: p * (p + 1) * (g - 1) / 2, p: NaN }, F: { statistic: NaN, df1: p * (p + 1) * (g - 1) / 2, df2: NaN, p: NaN },
      groups: labels, counts, logDet: [], pooledLogDet: NaN, accuracy: null, warnings: [],
    });
    const tooSmall = counts.findIndex(m => m <= p);
    if (tooSmall >= 0) return refuse('group_too_small', tooSmall);
    // Gate: Cholesky of S in correlation form (as before set 9); value: ln|S| from the QR factor.
    let kappa = 0;
    const logDet = (S, C, div) => {
      const F = mat.chol(S) ? mat.covFactor(C, div) : null;
      if (!F) return null;
      kappa = Math.max(kappa, F.kappa);
      return mat.logDetOf(F);
    };
    const Cs = rows.map(r => centred(r)), sscps = Cs.map(C => crossprod(C));
    const covs = sscps.map((W, k) => W.map(row => row.map(v => v / (counts[k] - 1))));
    const ld = covs.map((S, k) => logDet(S, Cs[k], counts[k] - 1));
    if (ld.some(v => v == null)) return refuse('covariance_singular', ld.findIndex(v => v == null));
    const N = n, v = N - g;
    const pooled = sscps.reduce((A, W) => A.map((row, i) => row.map((u, j) => u + W[i][j])), sscps[0].map(row => row.map(() => 0))).map(row => row.map(u => u / v));
    const pooledLogDet = logDet(pooled, [].concat(...Cs), v);
    if (pooledLogDet == null) return refuse('covariance_singular', null);
    const M = v * pooledLogDet - counts.reduce((s, m, k) => s + (m - 1) * ld[k], 0);
    const sInv = counts.reduce((s, m) => s + 1 / (m - 1), 0), sInv2 = counts.reduce((s, m) => s + 1 / (m - 1) ** 2, 0);
    const c1 = (sInv - 1 / v) * (2 * p * p + 3 * p - 1) / (6 * (p + 1) * (g - 1));
    const c2 = (p - 1) * (p + 2) / (6 * (g - 1)) * (sInv2 - 1 / (v * v));
    const df1 = p * (p + 1) * (g - 1) / 2;
    const chi = M * (1 - c1);
    let F, df2;
    if (c2 > c1 * c1) { df2 = (df1 + 2) / (c2 - c1 * c1); F = M / (df1 / (1 - c1 - df1 / df2)); }
    else { df2 = (df1 + 2) / (c1 * c1 - c2); const b = df2 / (1 - c1 + 2 / df2); F = df2 * M / (df1 * (b - M)); }
    return {
      ok: true, M, chi2: { statistic: chi, df: df1, p: dist ? dist.chi2Sf(chi, df1) : NaN },
      F: { statistic: F, df1, df2, p: dist ? dist.fSf(F, df1, df2) : NaN },
      groups: labels, counts, logDet: ld, pooledLogDet, ...accuracyReport(kappa),
    };
  }

  return { ca, procrustes, protest, boxM };
}
