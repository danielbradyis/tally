// Tally canonical correlation analysis of two sets of variables (STATS-LIST 17.6). Plain
// JavaScript, no page, no dependency.
//
// Written from formulas only:
//   Hotelling (1936) Biometrika 28:321 (canonical correlations); Bjorck and Golub (1973) Math
//     Comp 27:579 (by the SVD of Qx'Qy, Qx and Qy orthonormal bases of the centred sets).
//   Bartlett (1938, 1947): -(n - 1 - (p + q + 1) / 2) ln(Lambda_k), chi-square on
//     (p - k + 1)(q - k + 1) df, for the sequential test that correlations k to s are all 0.
//   Rao (1951; 1973, 8c.5) F approximation of Wilks' lambda, as Rencher (2002) 6.1.3 and 11.6
//     and SAS PROC CANCORR: w = n - 1 - (p + q + 1) / 2 with the full p and q, and for row k,
//     a = p - k + 1, b = q - k + 1, t = sqrt((a^2 b^2 - 4) / (a^2 + b^2 - 5)) (1 when that is
//     not positive), df1 = a b, df2 = w t - a b / 2 + 1, F = (1 - L^(1/t)) / L^(1/t) df2 / df1.
//     Exact for row 1 when min(p, q) <= 2.
//   Stewart and Love (1968) Psychol Bull 70:160 (redundancy index: the mean squared loading of a
//     set on its own variate times the squared canonical correlation).
// Note (26 Nov 2026): statsmodels CanCorr.corr_test uses w = n - q - 1 - (q - p + 1) / 2 (q the
// endog count), which is not symmetric in the two sets: swapping them changes its den df. Its
// own multivariate_stats (Wilks, MANOVA form) gives the symmetric Rao value used here.
//
// Usage: const cc = createCancor({ la, dist });   cc.cancor(X, Y, options)
// Bad input is refused with a TypeError that starts 'cancor: '.

import { shape } from './mat.mjs';

const bad = message => { throw new TypeError('cancor: ' + message); };
const MAX_ELEMENTS = 2 ** 21;
const RANK_TOL = 1e-10; // a set is collinear when a singular value is below 1e-10 of the largest

export const CANCOR_METHOD = 'Canonical correlation analysis (Hotelling 1936); sequential tests: Wilks lambda with Bartlett chi-square and Rao F';

const isMissing = u => u === null || u === undefined || (typeof u === 'string' && u.trim() === '') || (typeof u === 'number' && Number.isNaN(u));

export function createCancor({ la, dist } = {}) {
  if (!la || typeof la.svd !== 'function') bad('createCancor needs the linear algebra module (loadLinalg)');
  const chi2Sf = (x, df) => (dist && typeof dist.chi2Sf === 'function' ? dist.chi2Sf(x, df) : NaN);
  const fSf = (f, d1, d2) => (dist && d1 > 0 && d2 > 0 && Number.isFinite(f) ? dist.fSf(f, d1, d2) : NaN);

  function table(M, what) {
    let size;
    try { size = shape(M, what); } catch (e) { return bad(e.message.replace(/^mat: /, '')); }
    if (size[0] * size[1] > MAX_ELEMENTS) bad(what + ' is too large (at most ' + MAX_ELEMENTS + ' entries)');
    return size;
  }

  // Rows of the same unit are averaged (their mean is the unit's value).
  function byUnit(X, Y, unit) {
    if (!Array.isArray(unit) || unit.length !== X.length) bad('one unit label for each row is needed');
    const order = [], rows = new Map();
    unit.forEach((u, i) => {
      if (isMissing(u) || !(typeof u === 'string' || typeof u === 'number' || typeof u === 'boolean')) bad('the unit label of row ' + (i + 1) + ' is missing');
      const key = String(u).trim();
      if (!rows.has(key)) { rows.set(key, []); order.push(key); }
      rows.get(key).push(i);
    });
    const mean = (M, idx) => M[0].map((_, j) => idx.reduce((s, i) => s + M[i][j], 0) / idx.length);
    return {
      X: order.map(k => mean(X, rows.get(k))), Y: order.map(k => mean(Y, rows.get(k))),
      units: order.length, averaged: order.some(k => rows.get(k).length > 1), labels: order,
    };
  }

  function centre(M) {
    const n = M.length, m = M[0].map((_, j) => M.reduce((s, r) => s + r[j], 0) / n);
    return { C: M.map(r => r.map((v, j) => v - m[j])), mean: m };
  }

  function orthonormal(C, what, mean = []) {
    // The rank test is made on columns of unit length, so it does not depend on their units (as given, one column
    // in millionths beside one in millions looked collinear). C = U S V' D with D the column lengths; V is returned
    // as D^-1 V, so that C (V S^-1) is the same orthonormal basis in the units given.
    const collinear = () => bad(what + ': a column is constant or an exact combination of the others (collinear), so the set has no full rank');
    const len = C[0].map((_, j) => Math.sqrt(C.reduce((t, r) => t + r[j] * r[j], 0)));
    // a column that does not vary beyond the rounding of its own level is constant
    if (len.some((v, j) => !(v > 64 * Number.EPSILON * Math.sqrt(C.length) * Math.abs(mean[j] ?? 0)) || !Number.isFinite(v))) collinear();
    const sv = la.svd(C.map(r => r.map((v, j) => v / len[j]))), top = sv.s[0] || 0;
    sv.s.forEach((s) => { if (!(top > 0) || !(s > RANK_TOL * top)) collinear(); });
    return { ...sv, V: sv.V.map((r, j) => r.map(v => v / len[j])) };
  }

  const corr = (a, b) => {
    let sab = 0, saa = 0, sbb = 0;
    for (let i = 0; i < a.length; i++) { sab += a[i] * b[i]; saa += a[i] * a[i]; sbb += b[i] * b[i]; }
    return sab / Math.sqrt(saa * sbb);
  };
  const col = (M, j) => M.map(r => r[j]);

  /**
   * Canonical correlation analysis of X (n by p) with Y (n by q), each row one experimental unit.
   * options.unit: one label per row; rows of the same unit are averaged first, with the warning
   * 'rows_averaged_within_units' (n is then the number of units). options.xNames, yNames: labels.
   * Returns { method, n, p, q, k (= min(p, q)), correlations, squared, xCoefficients and
   * yCoefficients (raw: centred data times them give variates of variance 1), xStandardised and
   * yStandardised (the same for variables scaled to variance 1), xScores, yScores, xLoadings and
   * yLoadings (structure correlations of each variable with its own set's variates),
   * xCrossLoadings and yCrossLoadings (with the other set's variates), redundancy { xOwn, yOwn
   * (proportion of a set's standardised variance its own variate holds), xGivenY, yGivenX
   * (Stewart-Love redundancy: own times r^2), totals }, tests [{ from (k), correlations tested
   * (k to s), wilks, chi2, df, pChi2 (Bartlett), F, df1, df2, pF (Rao), exact }], warnings,
   * units (labels, when options.unit) }. Signs: in each pair the X variable with the largest
   * absolute loading loads positively; the Y variate follows, so every correlation is positive.
   * Refused: not tables of finite numbers, different row counts, fewer than p + q + 2 units, a
   * constant or collinear column in either set.
   */
  function cancor(X0, Y0, options = {}) {
    if (options == null || typeof options !== 'object') bad('options must be an object');
    const [nx, p] = table(X0, 'X'), [ny, q] = table(Y0, 'Y');
    if (nx !== ny) bad('X has ' + nx + ' rows and Y has ' + ny + '; each row must be the same unit in both sets');
    let X = X0, Y = Y0, units = null;
    const warnings = [];
    // Each column is first multiplied by a power of two that brings its largest value into (0.25, 0.5]: exact, and
    // then neither a mean, a centred value nor a sum of squares can overflow for values near the largest double
    // (or vanish near the smallest). The correlations do not depend on it; the raw coefficients are moved back.
    const pow2 = (M) => M[0].map((_, j) => { const big = M.reduce((t, r) => Math.max(t, Math.abs(r[j])), 0); if (!(big > 0)) return [1, 1]; const e = Math.ceil(Math.log2(big)) + 1, h = Math.floor(e / 2); return [Math.pow(2, -h), Math.pow(2, -(e - h))]; });
    const fx = pow2(X), fy = pow2(Y);
    X = X.map(r => r.map((v, j) => v * fx[j][0] * fx[j][1])); Y = Y.map(r => r.map((v, j) => v * fy[j][0] * fy[j][1]));
    if (options.unit !== undefined) {
      const u = byUnit(X, Y, options.unit);
      X = u.X; Y = u.Y; units = u.labels;
      if (u.averaged) warnings.push('rows_averaged_within_units');
    }
    const n = X.length;
    if (n < p + q + 2) bad('at least ' + (p + q + 2) + ' units are needed for ' + p + ' and ' + q + ' variables (there are ' + n + ')');
    const cx = centre(X), cy = centre(Y);
    const sx = orthonormal(cx.C, 'X', cx.mean), sy = orthonormal(cy.C, 'Y', cy.mean);
    // M = Ux' Uy (p by q); its singular values are the canonical correlations.
    const M = Array.from({ length: p }, (_, a) => Array.from({ length: q }, (_, b) => {
      let s = 0;
      for (let i = 0; i < n; i++) s += sx.U[i][a] * sy.U[i][b];
      return s;
    }));
    const m = la.svd(M), k = Math.min(p, q);
    const r = m.s.slice(0, k).map(v => Math.min(1, Math.max(0, v)));
    if (r[0] >= 1 - 1e-12) bad('a combination of X equals a combination of Y exactly (a canonical correlation of 1); nothing can be tested');
    const f = Math.sqrt(n - 1);
    // Raw coefficients: A = Vx Sx^-1 U sqrt(n - 1), so (centred X) A has unit variance.
    let A = Array.from({ length: p }, (_, j) => Array.from({ length: k }, (_, c) => {
      let s = 0;
      for (let a = 0; a < p; a++) s += sx.V[j][a] / sx.s[a] * m.U[a][c];
      return s * f;
    }));
    let B = Array.from({ length: q }, (_, j) => Array.from({ length: k }, (_, c) => {
      let s = 0;
      for (let b = 0; b < q; b++) s += sy.V[j][b] / sy.s[b] * m.V[b][c];
      return s * f;
    }));
    const scores = (C, W) => C.map(row => W[0].map((_, c) => row.reduce((s, v, j) => s + v * W[j][c], 0)));
    let U = scores(cx.C, A), V = scores(cy.C, B);
    let xl = Array.from({ length: p }, (_, j) => U[0].map((_, c) => corr(col(cx.C, j), col(U, c))));
    // Sign rule.
    const sign = Array.from({ length: k }, (_, c) => {
      let big = 0, at = 0;
      xl.forEach((row, j) => { if (Math.abs(row[c]) > big * (1 + 1e-12)) { big = Math.abs(row[c]); at = j; } });
      return xl[at][c] < 0 ? -1 : 1;
    });
    const flip = W => W.map(row => row.map((v, c) => v * sign[c]));
    A = flip(A); B = flip(B); U = flip(U); V = flip(V); xl = flip(xl);
    const yl = Array.from({ length: q }, (_, j) => V[0].map((_, c) => corr(col(cy.C, j), col(V, c))));
    const xc = Array.from({ length: p }, (_, j) => V[0].map((_, c) => corr(col(cx.C, j), col(V, c))));
    const yc = Array.from({ length: q }, (_, j) => U[0].map((_, c) => corr(col(cy.C, j), col(U, c))));
    const sd = C => C[0].map((_, j) => Math.sqrt(C.reduce((s, row) => s + row[j] * row[j], 0) / (n - 1)));
    const sdx = sd(cx.C), sdy = sd(cy.C);
    const own = L => L[0].map((_, c) => L.reduce((s, row) => s + row[c] * row[c], 0) / L.length);
    const xOwn = own(xl), yOwn = own(yl), r2 = r.map(v => v * v);
    const xGivenY = xOwn.map((v, c) => v * r2[c]), yGivenX = yOwn.map((v, c) => v * r2[c]);
    const sum = v => v.reduce((s, u) => s + u, 0);
    // Sequential tests.
    const w = n - 1 - (p + q + 1) / 2;
    const tests = r.map((_, i) => {
      let L = 1;
      for (let j = i; j < k; j++) L *= 1 - r2[j];
      const a = p - i, b = q - i, df = a * b;
      const chi2 = -w * Math.log(L);
      const t = a * a + b * b - 5 > 0 ? Math.sqrt((a * a * b * b - 4) / (a * a + b * b - 5)) : 1;
      const df2 = w * t - df / 2 + 1, root = Math.pow(L, 1 / t);
      const F = (1 - root) / root * df2 / df;
      return { from: i + 1, wilks: L, chi2, df, pChi2: chi2Sf(chi2, df), F, df1: df, df2, pF: fSf(F, df, df2), exact: i === 0 && Math.min(p, q) <= 2 };
    });
    const names = (v, len, pre) => (Array.isArray(v) && v.length === len ? v.map(String) : Array.from({ length: len }, (_, j) => pre + (j + 1)));
    return {
      method: CANCOR_METHOD, n, p, q, k, units,
      xNames: names(options.xNames, p, 'X'), yNames: names(options.yNames, q, 'Y'),
      correlations: r, squared: r2,
      xCoefficients: A.map((row, j) => row.map(v => v * fx[j][0] * fx[j][1])), yCoefficients: B.map((row, j) => row.map(v => v * fy[j][0] * fy[j][1])),
      xStandardised: A.map((row, j) => row.map(v => v * sdx[j])), yStandardised: B.map((row, j) => row.map(v => v * sdy[j])),
      xScores: U, yScores: V, xLoadings: xl, yLoadings: yl, xCrossLoadings: xc, yCrossLoadings: yc,
      redundancy: { xOwn, yOwn, xGivenY, yGivenX, totals: { xOwn: sum(xOwn), yOwn: sum(yOwn), xGivenY: sum(xGivenY), yGivenX: sum(yGivenX) } },
      tests, warnings,
    };
  }

  return Object.freeze({ cancor });
}
