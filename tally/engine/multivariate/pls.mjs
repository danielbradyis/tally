// Tally partial least squares regression (PLS1 and PLS2) by NIPALS with orthogonal scores, and
// its cross-validation (RMSEP by segments, the adjusted CV estimate, the one-standard-error
// choice of the number of components). Plain JavaScript, no page, no dependency.
//
// Written from formulas only (the R package pls is GPL: its numbers are used in the tests,
// never its code):
//   Wold, Sjostrom and Eriksson (2001) Chemom. Intell. Lab. Syst. 58:109 (NIPALS PLS2: weights
//     w = X'u / |X'u|, scores t = Xw, loadings p = X't / t't, q = Y't / t't, deflation);
//   Martens and Naes (1989) Multivariate Calibration, 3.5 (B = W (P'W)^-1 Q');
//   Mevik and Cederkvist (2004) J. Chemom. 18:422 (the bias-adjusted CV estimate);
//   Hastie, Tibshirani and Friedman (2009) 7.10 (the one-standard-error rule).
//
// Usage: const pl = createPls({ la });  pl.plsr(X, Y, options)
// Bad input is refused with a TypeError that starts 'pls: '.

import { shape, zeros } from './mat.mjs';
import { createRng, GENERATOR } from '../resampling/rng.mjs';

const bad = message => { throw new TypeError('pls: ' + message); };
const MAX_ELEMENTS = 2 ** 21;
const MAX_ITER = 500, ITER_TOL = 1e-12; // NIPALS inner loop (PLS2): relative change of t

function matrix(M, what) {
  let s;
  try { s = shape(M, what); } catch (e) { return bad(e.message.replace(/^mat: /, '')); }
  if (s[0] * s[1] > MAX_ELEMENTS) bad(what + ': the matrix is too large (at most ' + MAX_ELEMENTS + ' entries)');
  return s;
}
const asRows = Y => (Array.isArray(Y) && Y.length && !Array.isArray(Y[0]) ? Y.map(v => [v]) : Y);

/** Segments for cross-validation: k groups of row indices (0-based). */
export function cvSegments(n, k, type = 'random', seed = 1) {
  if (!Number.isInteger(k) || k < 2 || k > n) bad('segments must be a whole number from 2 to the number of rows');
  const order = Array.from({ length: n }, (_, i) => i);
  if (type === 'random') createRng(seed).shuffle(order);
  else if (type !== 'consecutive' && type !== 'interleaved') bad('segmentType must be "random", "consecutive" or "interleaved"');
  const seg = Array.from({ length: k }, () => []);
  if (type === 'consecutive') {
    // sizes differ by at most one, the larger first
    const base = Math.floor(n / k), extra = n % k;
    let at = 0;
    for (let s = 0; s < k; s++) { const m = base + (s < extra ? 1 : 0); for (let t = 0; t < m; t++) seg[s].push(order[at++]); }
  } else order.forEach((i, pos) => seg[pos % k].push(i));
  return seg.map(s => s.sort((a, b) => a - b));
}

export function createPls({ la } = {}) {
  if (!la || typeof la.svd !== 'function') bad('createPls needs the linear algebra module (loadLinalg)');

  // Means and (if scaling) standard deviations of the columns.
  function moments(M, scale) {
    const n = M.length, p = M[0].length, m = new Array(p).fill(0), s = new Array(p).fill(1);
    M.forEach(r => r.forEach((v, j) => { m[j] += v; }));
    for (let j = 0; j < p; j++) m[j] /= n;
    if (scale) for (let j = 0; j < p; j++) {
      s[j] = Math.sqrt(M.reduce((t, r) => t + (r[j] - m[j]) ** 2, 0) / (n - 1));
      const big = M.reduce((t, r) => Math.max(t, Math.abs(r[j])), 0);
      if (!(s[j] > 1e-12 * big)) return null; // constant to rounding
    }
    return { m, s };
  }

  // NIPALS on centred (and scaled) X, Y. Returns W, P, Q (columns per component), T.
  function nipals(X, Y, A) {
    const n = X.length, p = X[0].length, r = Y[0].length;
    const E = X.map(row => row.slice()), F = Y.map(row => row.slice());
    const W = zeros(p, A), P = zeros(p, A), Qm = zeros(r, A), T = zeros(n, A);
    let made = 0;
    const ssX = () => E.reduce((s, row) => s + row.reduce((z, v) => z + v * v, 0), 0), ss0 = ssX();
    for (let a = 0; a < A; a++) {
      if (!(ssX() > 1e-20 * ss0)) break; // X exhausted (its rank is below A)
      let u;
      if (r === 1) u = F.map(row => row[0]);
      else {
        let best = -1, at = 0;
        for (let j = 0; j < r; j++) { const s = F.reduce((t, row) => t + row[j] * row[j], 0); if (s > best * (1 + 1e-12)) { best = s; at = j; } }
        u = F.map(row => row[at]);
      }
      let w, t, tOld = null;
      if (r > 1) {
        // Several responses: the weight NIPALS converges to is the leading left singular vector of E'F (Hoskuldsson
        // 1988), taken here from the SVD directly. The iteration below needs thousands of rounds when the two largest
        // singular values are close and stopped at its cap with a wrong weight and no sign. The sign is that of the
        // iteration's start (w'E'u > 0).
        const M = Array.from({ length: p }, () => new Array(r).fill(0)), w0 = new Array(p).fill(0);
        for (let i = 0; i < n; i++) for (let j = 0; j < p; j++) { const e = E[i][j]; if (e !== 0) { w0[j] += e * u[i]; for (let c = 0; c < r; c++) M[j][c] += e * F[i][c]; } }
        let sv = null; try { sv = la.svd(M); } catch { sv = null; }
        if (sv && sv.s[0] > 0) {
          w = sv.U.map(row => row[0]);
          const nw = Math.sqrt(w.reduce((t0, v) => t0 + v * v, 0)), sign = w.reduce((t0, v, j) => t0 + v * w0[j], 0) < 0 ? -1 : 1;
          w = w.map(v => sign * v / nw);
          t = E.map(row => row.reduce((t0, v, j) => t0 + v * w[j], 0));
        }
      }
      for (let it = 0; it < MAX_ITER && !t; it++) {
        w = new Array(p).fill(0);
        for (let i = 0; i < n; i++) { const ui = u[i]; if (ui !== 0) for (let j = 0; j < p; j++) w[j] += E[i][j] * ui; }
        const nw = Math.sqrt(w.reduce((s, v) => s + v * v, 0));
        if (!(nw > 0)) break;
        for (let j = 0; j < p; j++) w[j] /= nw;
        t = E.map(row => row.reduce((s, v, j) => s + v * w[j], 0));
        if (r === 1) break;
        const tt = t.reduce((s, v) => s + v * v, 0);
        const q = new Array(r).fill(0);
        for (let i = 0; i < n; i++) for (let j = 0; j < r; j++) q[j] += F[i][j] * t[i] / tt;
        const qq = q.reduce((s, v) => s + v * v, 0);
        u = F.map(row => row.reduce((s, v, j) => s + v * q[j], 0) / qq);
        if (tOld) {
          let d = 0, s = 0;
          for (let i = 0; i < n; i++) { d += (t[i] - tOld[i]) ** 2; s += t[i] * t[i]; }
          if (d <= ITER_TOL * ITER_TOL * s) break;
        }
        tOld = t;
      }
      if (!t) break;
      const tt = t.reduce((s, v) => s + v * v, 0);
      if (!(tt > 0)) break;
      for (let j = 0; j < p; j++) { W[j][a] = w[j]; let s = 0; for (let i = 0; i < n; i++) s += E[i][j] * t[i]; P[j][a] = s / tt; }
      for (let j = 0; j < r; j++) { let s = 0; for (let i = 0; i < n; i++) s += F[i][j] * t[i]; Qm[j][a] = s / tt; }
      for (let i = 0; i < n; i++) {
        T[i][a] = t[i];
        for (let j = 0; j < p; j++) E[i][j] -= t[i] * P[j][a];
        for (let j = 0; j < r; j++) F[i][j] -= t[i] * Qm[j][a];
      }
      made++;
    }
    const cut = M => M.map(row => row.slice(0, made));
    return { W: cut(W), P: cut(P), Q: cut(Qm), T: cut(T), made };
  }

  // Coefficients on the centred scale for 1..A components: B_a = W_a (P_a' W_a)^-1 Q_a'.
  // P'W is upper triangular with unit diagonal (orthogonal scores), so R = W (P'W)^-1 is
  // built column by column; B_a = B_{a-1} + r_a q_a'.
  function coefficients(f) {
    const p = f.W.length, r = f.Q.length, A = f.made, Rm = zeros(p, A), out = [];
    let B = zeros(p, r);
    for (let a = 0; a < A; a++) {
      const ra = f.W.map(row => row[a]);
      for (let b = 0; b < a; b++) {
        let pw = 0;
        for (let j = 0; j < p; j++) pw += f.P[j][b] * f.W[j][a];
        for (let j = 0; j < p; j++) ra[j] -= Rm[j][b] * pw;
      }
      for (let j = 0; j < p; j++) Rm[j][a] = ra[j];
      B = B.map((row, j) => row.map((v, k) => v + ra[j] * f.Q[k][a]));
      out.push(B);
    }
    return { B: out, R: Rm };
  }

  // Fit on rows `rows`; returns predict(Xnew rows) for 0..A components.
  function fitRows(X, Y, rows, A, scale) {
    const Xs = rows.map(i => X[i]), Ys = rows.map(i => Y[i]);
    const mx = moments(Xs, scale), my = moments(Ys, false);
    if (!mx) return null;
    const Xc = Xs.map(row => row.map((v, j) => (v - mx.m[j]) / mx.s[j]));
    const Yc = Ys.map(row => row.map((v, j) => v - my.m[j]));
    const f = nipals(Xc, Yc, A);
    const { B, R } = coefficients(f);
    // Coefficients and intercepts on the original scale.
    const Borig = B.map(Ba => Ba.map((row, j) => row.map(v => v / mx.s[j])));
    const b0 = Borig.map(Ba => my.m.map((m, k) => m - mx.m.reduce((s, xm, j) => s + xm * Ba[j][k], 0)));
    const predict = (Xn, a) => Xn.map(row => (a === 0 ? my.m.slice() : my.m.map((_, k) => b0[a - 1][k] + row.reduce((s, v, j) => s + v * Borig[a - 1][j][k], 0))));
    return { f, B: Borig, b0, R, mx, my, Xc, Yc, predict, made: f.made };
  }

  /**
   * PLS regression. X: n by p predictors (rows); Y: n by r responses (rows), or one array for a
   * single response. options: ncomp (default min(n - 1, p, 10)), scale (default false: X columns
   * divided by their standard deviation when true, re-estimated inside each CV segment),
   * validation 'none' (default), 'CV' or 'LOO'; segments (number, default 10, or a list of
   * lists of 0-based row indices), segmentType 'random' (default, seeded), 'consecutive' or
   * 'interleaved'; seed (default 1).
   * Returns { n, p, r, ncomp, coefficients [a][p][r] (original scale, a = 1..ncomp at index
   * a - 1), intercepts [a][r], scores T, loadings P, loadingWeights W, Yloadings Q, projection
   * R (scores = centred X times R), Xvariance (percentage explained per component),
   * Yvariance (per response, cumulative R^2 percentages), fitted (for ncomp), RMSEP { train,
   * CV, adjCV } (per response, 0..ncomp components), selected (one-SE rule on the first
   * response's CV, when validated), segments }.
   */
  function plsr(X, Yin, options = {}) {
    const [n, p] = matrix(X, 'X');
    const Y = asRows(Yin);
    const [m, r] = matrix(Y, 'Y');
    if (m !== n) bad('X and Y must have the same number of rows');
    if (n < 3) bad('at least three rows are needed');
    const scale = options.scale ?? false;
    const ncomp = options.ncomp ?? Math.min(n - 1, p, 10);
    if (!Number.isInteger(ncomp) || ncomp < 1 || ncomp > Math.min(n - 1, p)) bad('ncomp must be a whole number from 1 to min(n - 1, number of predictors)');
    const all = Array.from({ length: n }, (_, i) => i);
    const full = fitRows(X, Y, all, ncomp, scale);
    if (!full) bad('a column of X is constant and cannot be scaled');
    if (full.made < ncomp) bad('only ' + full.made + ' components can be extracted (X has lower rank, or Y is constant or already fitted exactly)');
    const f = full.f;
    let totX = 0;
    full.Xc.forEach(row => row.forEach(v => { totX += v * v; }));
    const Xvariance = Array.from({ length: ncomp }, (_, a) => {
      const pp = f.P.reduce((s, row) => s + row[a] * row[a], 0), tt = f.T.reduce((s, row) => s + row[a] * row[a], 0);
      return 100 * pp * tt / totX;
    });
    const yss = Array.from({ length: r }, (_, k) => full.Yc.reduce((s, row) => s + row[k] * row[k], 0));
    const msep = pred => Array.from({ length: r }, (_, k) => pred.reduce((s, row, i) => s + (Y[i][k] - row[k]) ** 2, 0) / n);
    const train = [];
    for (let a = 0; a <= ncomp; a++) train.push(msep(full.predict(X, a)));
    const Yvariance = Array.from({ length: ncomp }, (_, a) => Array.from({ length: r }, (_, k) => 100 * (1 - train[a + 1][k] * n / yss[k])));
    const out = {
      n, p, r, ncomp, scale, coefficients: full.B, intercepts: full.b0, scores: f.T, loadings: f.P, loadingWeights: f.W,
      Yloadings: f.Q, projection: full.R, Xvariance, Yvariance, fitted: full.predict(X, ncomp),
      RMSEP: { train: train.map(v => v.map(Math.sqrt)) }, selected: null, segments: null,
    };
    const validation = options.validation ?? 'none';
    if (validation === 'none') return out;
    if (validation !== 'CV' && validation !== 'LOO') bad('validation must be "none", "CV" or "LOO"');
    let segs;
    if (validation === 'LOO') segs = all.map(i => [i]);
    else if (Array.isArray(options.segments)) {
      const seen = new Uint8Array(n);
      segs = options.segments.map(s => {
        if (!Array.isArray(s) || s.length === 0) bad('each segment must be a non-empty list of row indices');
        return s.map(i => { if (!Number.isInteger(i) || i < 0 || i >= n || seen[i]) bad('segments must split the rows 0 to ' + (n - 1) + ' with no repeats'); seen[i] = 1; return i; });
      });
      if (seen.some(v => !v)) bad('segments must cover every row');
      if (segs.length < 2) bad('at least two segments are needed');
    } else segs = cvSegments(n, options.segments ?? Math.min(10, n), options.segmentType ?? 'random', options.seed ?? 1);
    const pred = Array.from({ length: ncomp + 1 }, () => zeros(n, r));
    const allMsep = Array.from({ length: ncomp + 1 }, () => new Array(r).fill(0)); // weighted mean over segments of MSEP on all rows
    for (const s of segs) {
      const inS = new Set(s), rows = all.filter(i => !inS.has(i));
      if (rows.length < 2) bad('a segment leaves fewer than two rows for fitting');
      const fs = fitRows(X, Y, rows, ncomp, scale);
      if (!fs) bad('a column of X is constant inside a cross-validation segment and cannot be scaled');
      if (fs.made < ncomp) bad('a cross-validation segment leaves X with too low a rank for ' + ncomp + ' components');
      for (let a = 0; a <= ncomp; a++) {
        const Pa = fs.predict(X, a), ms = msep(Pa);
        s.forEach(i => { pred[a][i] = Pa[i]; });
        for (let k = 0; k < r; k++) allMsep[a][k] += (s.length / n) * ms[k];
      }
    }
    const cv = pred.map(Pa => msep(Pa));
    // 0 components (the mean alone): R pls uses var(y) n / (n - 1), the leave-one-out value, whatever the segments,
    // and gives the same number as adjCV
    cv[0] = train[0].map(v => v * n * n / ((n - 1) * (n - 1)));
    out.RMSEP.CV = cv.map(v => v.map(Math.sqrt));
    out.RMSEP.adjCV = cv.map((v, a) => v.map((x, k) => Math.sqrt(a === 0 ? x : Math.max(x + train[a][k] - allMsep[a][k], 0))));
    // One-SE rule on the first response: the fewest components whose CV error is below the
    // minimum plus one standard error of that minimum (SE from the squared residuals per row).
    const sq = pred.map(Pa => Pa.map((row, i) => (Y[i][0] - row[0]) ** 2));
    const mean = v => v.reduce((s, x) => s + x, 0) / v.length;
    const rm = sq.map(v => Math.sqrt(mean(v)));
    let best = 0;
    rm.forEach((v, a) => { if (v < rm[best]) best = a; });
    const sd = v => { const m0 = mean(v); return Math.sqrt(v.reduce((s, x) => s + (x - m0) ** 2, 0) / (v.length - 1)); };
    const resid = pred.map(Pa => Pa.map((row, i) => Y[i][0] - row[0]));
    const se = sd(resid[best]) / Math.sqrt(n);
    out.selected = rm.findIndex(v => v < rm[best] + se);
    out.segments = segs;
    out.segmentSeed = validation === 'CV' && !Array.isArray(options.segments) && (options.segmentType ?? 'random') === 'random' ? (options.seed ?? 1) : null;
    out.generator = out.segmentSeed != null ? GENERATOR : null;
    return out;
  }
  return Object.freeze({ plsr });
}
