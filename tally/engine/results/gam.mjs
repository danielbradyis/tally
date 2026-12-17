// Tally engine, results: generalised additive model with one penalised regression spline smooth plus linear terms,
// Gaussian, identity link (catalogue row 8.21, partly).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Wood (2017) Generalized Additive Models, 2nd ed., section 5.3.1
// (the cubic regression spline parametrised by its values at the knots, with second derivatives F = B^-1 D and penalty
// S = D' B^-1 D, the integral of f''^2), section 1.8.1 and 5.4.1 (sum-to-zero constraint by a QR null space), 4.6 and
// 6.2 (GCV, n RSS / (n - tau)^2) and Wood (2011) JRSS B 73:3 (the Laplace REML criterion with the scale profiled out:
// (n - Mp)/2 (1 + log(2 pi Dp / (n - Mp))) + log|X'X + S_lambda| / 2 - log|S_lambda|+ / 2, Dp = RSS + beta' S_lambda beta).
//
// gam({ y, x, linear: [{ name, values }] }, { k, method, level })
//   y: the response; x: the smooth's covariate; linear: further covariates entered as straight lines (up to 20).
//   k: basis size (default the smallest of 10, the number of distinct x and n - 2 - linear terms, at least 3; 3 to 50), knots at evenly spaced quantiles of
//   the distinct x (first and last at the extremes). method 'REML' (default) or 'GCV': the smoothing parameter lambda
//   minimises it over log lambda (a 60-point grid over 50 log units around tr(X'X) / tr(S), then Brent's method).
//   Returns: lambda, the smooth's effective df (its part of the trace of the hat matrix), the total edf tau, scale
//   sigma^2 = RSS / (n - tau), the criterion, R^2 and adjusted R^2 (n - 1 over the residual df n - tau), the deviance
//   explained, the intercept and linear coefficients with Bayesian SEs (Wood's Vp = (X'X + S_lambda)^-1 sigma^2) and
//   intervals (normal, at level, default 0.95), the fitted values, and the centred smooth on 100 points with SEs from Vp.
//   No P value for the smooth (Wood's 2013 test is not built). Not built: several smooths, tensor products,
//   non-Gaussian families, CAR(1) errors, simultaneous intervals and derivatives.
// Work: n x p^2 at most 2e8, p = 1 + linear terms + k - 1 (too_large); up to 1,000,000 rows.
// Reference: test/refs-sb14.json (make_refs_sb14.py: a natural cubic spline in the truncated-power basis of Hastie,
// Tibshirani and Friedman (2009) eq. 5.4 to 5.5, its penalty integrated exactly, SciPy minimize_scalar).
// Refusals { ok: false, analysis: 'gam', reason }: y_missing, x_missing, lengths_differ, missing_values, values_not_numbers,
// values_too_large, bad_linear (index), too_many_linear, bad_name, duplicate_names, too_few_distinct_x, bad_k, bad_method,
// bad_level, too_few_rows, collinear, too_large, no_spread, exact_fit.
import { refuse, isList, plain, fin } from './sbkit.mjs';
import { isConstant, ssIsZero, rssIsZero, sumSquares } from './zerotest.mjs';
import { cholesky, cholSolve, cholLogDet, gridBrent, symEigen } from './sb10kit.mjs';

const ID = 'gam';

function readNum(v, field) {
  if (!isList(v)) return refuse(ID, field + '_missing');
  for (let i = 0; i < v.length; i++) {
    const x = v[i];
    if (x === null || x === undefined || (typeof x === 'number' && Number.isNaN(x))) return refuse(ID, 'missing_values', { field, row: i });
    if (!fin(x)) return refuse(ID, 'values_not_numbers', { field, row: i });
    if (Math.abs(x) > 1e100) return refuse(ID, 'values_too_large', { field, row: i });
  }
  return { v: Float64Array.from(v) };
}
// the cubic regression spline of Wood (2017) 5.3.1 on knots xk -> { row(x) (k basis values), S (k x k) }
export function crSpline(xk) {
  const k = xk.length, h = Array.from({ length: k - 1 }, (_, j) => xk[j + 1] - xk[j]);
  const D = Array.from({ length: k - 2 }, () => new Float64Array(k)), B = Array.from({ length: k - 2 }, () => new Float64Array(k - 2));
  for (let i = 0; i < k - 2; i++) {
    D[i][i] = 1 / h[i]; D[i][i + 1] = -1 / h[i] - 1 / h[i + 1]; D[i][i + 2] = 1 / h[i + 1];
    B[i][i] = (h[i] + h[i + 1]) / 3;
    if (i < k - 3) { B[i][i + 1] = h[i + 1] / 6; B[i + 1][i] = h[i + 1] / 6; }
  }
  const L = cholesky(B);
  // F+ (k x k): rows 0 and k-1 zero, rows 1..k-2 = B^-1 D
  const Fp = Array.from({ length: k }, () => new Float64Array(k));
  for (let j = 0; j < k; j++) { const col = cholSolve(L, Float64Array.from(D, r => r[j])); for (let i = 0; i < k - 2; i++) Fp[i + 1][j] = col[i]; }
  const S = Array.from({ length: k }, (_, a) => Float64Array.from({ length: k }, (_, b) => { let s = 0; for (let i = 0; i < k - 2; i++) s += D[i][a] * Fp[i + 1][b]; return s; }));
  const row = x => {
    let lo = 0, hi = k - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (xk[m] <= x) lo = m; else hi = m - 1; }
    const j = lo, hj = h[j], am = (xk[j + 1] - x) / hj, ap = (x - xk[j]) / hj;
    const cm = ((xk[j + 1] - x) ** 3 / hj - hj * (xk[j + 1] - x)) / 6, cp = ((x - xk[j]) ** 3 / hj - hj * (x - xk[j])) / 6;
    const r = new Float64Array(k);
    for (let a = 0; a < k; a++) r[a] = cm * Fp[j][a] + cp * Fp[j + 1][a];
    r[j] += am; r[j + 1] += ap;
    return r;
  };
  return { row, S };
}
// Householder QR of X (n x p, column-major Float64Arrays) and of y alongside -> { R (p x p), f (Q'y, p), r0 (||y - QQ'y||^2) }
function qr(cols, y, n) {
  const p = cols.length, A = cols.map(c => Float64Array.from(c)), b = Float64Array.from(y);
  const R = Array.from({ length: p }, () => new Float64Array(p));
  for (let k = 0; k < p; k++) {
    const a = A[k]; let nrm = 0; for (let i = k; i < n; i++) nrm += a[i] * a[i]; nrm = Math.sqrt(nrm);
    if (nrm === 0) return null;
    const alpha = a[k] > 0 ? -nrm : nrm;
    a[k] -= alpha;
    let vv = 0; for (let i = k; i < n; i++) vv += a[i] * a[i];
    for (let j = k + 1; j < p; j++) { const c = A[j]; let d = 0; for (let i = k; i < n; i++) d += a[i] * c[i]; d = 2 * d / vv; for (let i = k; i < n; i++) c[i] -= d * a[i]; }
    { let d = 0; for (let i = k; i < n; i++) d += a[i] * b[i]; d = 2 * d / vv; for (let i = k; i < n; i++) b[i] -= d * a[i]; }
    R[k][k] = alpha; for (let j = k + 1; j < p; j++) R[k][j] = A[j][k];
  }
  let r0 = 0; for (let i = p; i < n; i++) r0 += b[i] * b[i];
  return { R, f: b.slice(0, p), r0 };
}

export function createGam({ dist }) {
  function gam(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const method = o.method ?? 'REML';
    if (method !== 'REML' && method !== 'GCV') return refuse(ID, 'bad_method');
    const level = o.level ?? 0.95;
    if (!fin(level) || level <= 0.5 || level >= 1) return refuse(ID, 'bad_level');
    const Y = readNum(q.y, 'y'); if (!Y.v) return Y;
    const X = readNum(q.x, 'x'); if (!X.v) return X;
    const n = Y.v.length;
    if (n > 1e6) return refuse(ID, 'too_large');
    if (X.v.length !== n) return refuse(ID, 'lengths_differ', { field: 'x' });
    if (isConstant(Y.v)) return refuse(ID, 'no_spread');
    const lin = [], names = new Set();
    if (q.linear !== undefined && q.linear !== null) {
      if (!isList(q.linear)) return refuse(ID, 'bad_linear');
      if (q.linear.length > 20) return refuse(ID, 'too_many_linear', { max: 20 });
      for (let j = 0; j < q.linear.length; j++) {
        const it = q.linear[j];
        if (!plain(it)) return refuse(ID, 'bad_linear', { index: j });
        const name = it.name ?? 'x' + (j + 1);
        if (typeof name !== 'string' || !name.length || name === '__proto__') return refuse(ID, 'bad_name', { index: j });
        if (names.has(name)) return refuse(ID, 'duplicate_names', { name });
        names.add(name);
        const v = readNum(it.values, 'linear'); if (!v.v) return v;
        if (v.v.length !== n) return refuse(ID, 'lengths_differ', { field: name });
        lin.push({ name, v: v.v });
      }
    }
    const u = Float64Array.from(X.v).sort(), uniq = [];
    for (const v of u) if (!uniq.length || v !== uniq[uniq.length - 1]) uniq.push(v);
    if (uniq.length < 3) return refuse(ID, 'too_few_distinct_x', { min: 3 });
    const k = o.k ?? Math.max(3, Math.min(10, uniq.length, n - 2 - lin.length));
    if (!Number.isInteger(k) || k < 3 || k > 50 || k > uniq.length) return refuse(ID, 'bad_k', { min: 3, max: Math.min(50, uniq.length) });
    const L = lin.length, p = 1 + L + k - 1;
    if (n * p * p > 2e8) return refuse(ID, 'too_large');
    if (n <= p) return refuse(ID, 'too_few_rows', { min: p + 1 });
    const xk = Float64Array.from({ length: k }, (_, i) => { const pos = i * (uniq.length - 1) / (k - 1), a = Math.floor(pos), fr = pos - a; return a + 1 < uniq.length ? uniq[a] + fr * (uniq[a + 1] - uniq[a]) : uniq[a]; });
    const cr = crSpline(xk);
    // basis columns and their means; Z: a Householder null space of the column means (sum-to-zero)
    const Bcols = Array.from({ length: k }, () => new Float64Array(n));
    const cm = new Float64Array(k);
    for (let i = 0; i < n; i++) { const r = cr.row(X.v[i]); for (let a = 0; a < k; a++) { Bcols[a][i] = r[a]; cm[a] += r[a] / n; } }
    let cn = 0; for (const v of cm) cn += v * v; cn = Math.sqrt(cn);
    const v0 = Float64Array.from(cm); v0[0] += cm[0] >= 0 ? cn : -cn;
    let vv = 0; for (const v of v0) vv += v * v;
    // H = I - 2 v v' / v'v; Z = columns 2..k of H
    const Z = Array.from({ length: k }, (_, a) => Float64Array.from({ length: k - 1 }, (_, b) => (a === b + 1 ? 1 : 0) - 2 * v0[a] * v0[b + 1] / vv));
    const zrow = r => Float64Array.from({ length: k - 1 }, (_, b) => { let s = 0; for (let a = 0; a < k; a++) s += r[a] * Z[a][b]; return s; });
    const cols = [new Float64Array(n).fill(1), ...lin.map(l => l.v)];
    for (let b = 0; b < k - 1; b++) { const c = new Float64Array(n); for (let a = 0; a < k; a++) { const z = Z[a][b]; if (z !== 0) for (let i = 0; i < n; i++) c[i] += Bcols[a][i] * z; } cols.push(c); }
    // the penalty on the constrained coefficients, placed in the full p x p
    const Sc = Array.from({ length: k - 1 }, (_, a) => Float64Array.from({ length: k - 1 }, (_, b) => { let s = 0; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) s += Z[i][a] * cr.S[i][j] * Z[j][b]; return s; }));
    // the penalty diagonalised (Sc = U diag(eS) U'), so that lambda S adds only to the diagonal: stable at any lambda
    const eig = symEigen(Sc.map(r => Array.from(r)), true), sTop = eig.values[0];
    const eS = eig.values.map(v => (v > 1e-10 * sTop ? v : 0)), U = eig.vectors;
    const rankS = eS.filter(v => v > 1e-10 * sTop).length;
    let logDetS = 0; for (const v of eS) if (v > 1e-10 * sTop) logDetS += Math.log(v);
    const Q = qr(cols, Y.v, n);
    if (!Q) return refuse(ID, 'collinear');
    let rmax = 0; for (let j = 0; j < p; j++) rmax = Math.max(rmax, Math.abs(Q.R[j][j]));
    for (let j = 0; j < p; j++) if (Math.abs(Q.R[j][j]) < 1e-9 * rmax) return refuse(ID, 'collinear');
    const off = 1 + L;   // R T, T = blockdiag(I, U)
    const RT = Q.R.map(row => Float64Array.from({ length: p }, (_, b) => { if (b < off) return row[b]; let s = 0; for (let a = off; a < p; a++) s += row[a] * U[a - off][b - off]; return s; }));
    const RtR = Array.from({ length: p }, (_, a) => Float64Array.from({ length: p }, (_, b) => { let s = 0; for (let i = 0; i < p; i++) s += RT[i][a] * RT[i][b]; return s; }));
    const Rtf = Float64Array.from({ length: p }, (_, a) => { let s = 0; for (let i = 0; i < p; i++) s += RT[i][a] * Q.f[i]; return s; });
    const Mp = p - rankS;
    const fitAt = lam => {
      const M = RtR.map((r, a) => Float64Array.from(r, (v, b) => (a === b && a >= off ? v + lam * eS[a - off] : v)));
      const C = cholesky(M); if (!C) return null;
      const beta = cholSolve(C, Rtf);
      let rss = Q.r0; for (let i = 0; i < p; i++) { let s = Q.f[i]; for (let j = 0; j < p; j++) s -= RT[i][j] * beta[j]; rss += s * s; }
      let pen = 0; for (let a = off; a < p; a++) pen += lam * eS[a - off] * beta[a] * beta[a];
      // trace of (X'X + S)^-1 X'X, column by column
      const inv = Array.from({ length: p }, (_, j) => { const e = new Float64Array(p); e[j] = 1; return cholSolve(C, e); });
      let tau = 0, tauS = 0;
      for (let j = 0; j < p; j++) { let d = 0; for (let i = 0; i < p; i++) d += inv[j][i] * RtR[i][j]; tau += d; if (j >= off) tauS += d; }
      return { beta, rss, pen, tau, tauS, inv, logDetM: cholLogDet(C) };
    };
    let my = 0; for (const v of Y.v) my += v / n;
    let tss = 0; for (const v of Y.v) tss += (v - my) ** 2;
    if (ssIsZero(tss, Y.v)) return refuse(ID, 'no_spread');
    const yy = sumSquares(Y.v);   // magnitude floor (zerotest.mjs): storage rounding scales with sum(y^2)
    const crit = r => {
      const lam = Math.exp(r), f = fitAt(lam); if (!f) return Infinity;
      if (method === 'GCV') return n * f.rss / (n - f.tau) ** 2;
      const Dp = f.rss + f.pen;
      if (rssIsZero(Dp, tss, yy)) return Infinity;   // relative test: an exact fit leaves only rounding
      return (n - Mp) / 2 * (1 + Math.log(2 * Math.PI * Dp / (n - Mp))) + f.logDetM / 2 - (rankS * r + logDetS) / 2;
    };
    let trX = 0, trS = 0; for (let a = off; a < p; a++) { trX += RtR[a][a]; trS += eS[a - off]; }
    const mid = Math.log(trX / trS), best = gridBrent(crit, mid - 25, mid + 25, 60);
    if (!Number.isFinite(best.f)) return refuse(ID, 'exact_fit');   // REML: every smoothing level leaves only rounding
    const lam = Math.exp(best.x), F = fitAt(lam);
    if (rssIsZero(F.rss, tss, yy)) return refuse(ID, 'exact_fit');   // GCV (and REML): the chosen fit leaves only rounding, so no scale or edf can be estimated
    {
      const Tm = (v, a) => (a < off ? v[a] : (() => { let s = 0; for (let b = off; b < p; b++) s += U[a - off][b - off] * v[b]; return s; })());
      const g = F.beta; F.beta = Float64Array.from({ length: p }, (_, a) => Tm(g, a));
      const half = F.inv.map(row => Float64Array.from({ length: p }, (_, a) => Tm(row, a)));   // rows: inv T' (inv symmetric)
      F.inv = Array.from({ length: p }, (_, a) => Float64Array.from({ length: p }, (_, b) => Tm(Float64Array.from({ length: p }, (_, c) => half[c][b]), a)));
    }
    const sigma2 = F.rss / (n - F.tau);
    const z = dist.normInv(1 - (1 - level) / 2);
    const coef = ['(intercept)', ...lin.map(l => l.name)].map((name, j) => {
      const se = Math.sqrt(F.inv[j][j] * sigma2);
      return { name, estimate: F.beta[j], se, lower: F.beta[j] - z * se, upper: F.beta[j] + z * se };
    });
    const fitted = new Float64Array(n);
    for (let j = 0; j < p; j++) { const c = cols[j], bj = F.beta[j]; for (let i = 0; i < n; i++) fitted[i] += c[i] * bj; }
    const lo = uniq[0], hi = uniq[uniq.length - 1];
    const smooth = Array.from({ length: 100 }, (_, g) => {
      const x = lo + (hi - lo) * g / 99, zr = zrow(cr.row(x));
      let f = 0, v = 0;
      for (let a = 0; a < k - 1; a++) { f += zr[a] * F.beta[off + a]; for (let b = 0; b < k - 1; b++) v += zr[a] * F.inv[off + a][off + b] * zr[b]; }
      return { x, f, se: Math.sqrt(Math.max(0, v * sigma2)) };
    });
    return {
      method, lambda: lam, k, knots: Array.from(xk), edf: F.tauS, totalEdf: F.tau, residualDf: n - F.tau, scale: sigma2, criterion: best.f,
      r2: 1 - F.rss / tss, adjR2: 1 - (F.rss / (n - F.tau)) / (tss / (n - 1)), devianceExplained: 1 - F.rss / tss,
      coefficients: coef, fitted: Array.from(fitted), smooth, level, n,
      note: 'one smooth, Gaussian; Bayesian (Vp) standard errors; no P value for the smooth',
    };
  }
  return { gam };
}
