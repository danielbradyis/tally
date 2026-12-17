// Tally engine, results: linear quantile regression (catalogue row 8.16).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Koenker and Bassett (1978) Econometrica 46:33-50, Barrodale and Roberts
// (1973) SIAM J Numer Anal 10:839-848 (the descent along edges with a line search past several breakpoints), Koenker (2005)
// sections 3.4 and 6.2, Powell (1991) and Hall and Sheather (1988); formulas only.
// Estimate: beta minimising sum rho_tau(y_i - x_i'beta), rho_tau(u) = u (tau - [u < 0]), found exactly: the minimum lies at a
//   vertex where p observations have residual 0. From the vertex nearest the least-squares fit, each step leaves one of those
//   p observations along the edge with the most negative directional derivative and walks to the minimum of the (convex,
//   piecewise linear) objective on that edge, where a new observation enters. Each step lowers the objective strictly, so the
//   walk ends; at the end no edge descends (the optimality condition). unique: false when an edge is flat at the optimum
//   (the minimiser is then a set; the vertex found is one end of it).
// Standard errors: the Powell kernel sandwich, as R quantreg summary.rq(se = 'ker'): Hall-Sheather bandwidth
//   h = n^(-1/3) z_{0.975}^(2/3) (1.5 phi(z_tau)^2 / (2 z_tau^2 + 1))^(1/3) (halved until tau -/+ h lie in (0, 1)), scaled to
//   residual units by (z_{tau+h} - z_{tau-h}) min(sd(e), IQR(e) / 1.34) (quantile rule 7); f_i = phi(e_i / h) / h;
//   J = sum f_i x_i x_i'; cov = tau (1 - tau) J^-1 X'X J^-1; t tests and intervals on n - p df.
// Reference: test/refs-sb6.json (SciPy linprog HiGHS for the estimate and objective; the sandwich written in NumPy from the
// formula above; statsmodels 0.15 QuantReg as a second check of the coefficients).
//   createQuantReg({ dist }).quantReg({ y, x: list or { name: list } }, { tau, level })
// Refusals { ok: false, analysis: 'quantile_regression', reason }: (numbers() reasons, with column), lengths_differ,
// x_not_columns, bad_column_name ('__proto__'), too_many_predictors (above 20), too_few_rows (below p + 2), bad_tau (0 < tau < 1),
// bad_level, rank_deficient, too_large (rows x columns^2 above 1e5), not_converged (step limit).
import { refuse, numbers, plain, isList, fin, leastSquares } from './sbkit.mjs';

const ID = 'quantile_regression', MAX_WORK = 1e5;
function invert(M) {   // Gauss-Jordan with partial pivoting; null when singular
  const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (!(Math.abs(A[p][c]) > 1e-300)) return null;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c];
    for (let k = 0; k < 2 * n; k++) A[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let k = 0; k < 2 * n; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map(r => r.slice(n));
}
const rho = (u, tau) => u * (tau - (u < 0 ? 1 : 0));
const q7 = (s, p) => { const h = (s.length - 1) * p, lo = Math.floor(h), hi = Math.min(lo + 1, s.length - 1); return s[lo] + (h - lo) * (s[hi] - s[lo]); };

// the exact solution: { beta, basis, unique, steps } or { reason }
function descend(X, y, tau) {
  const n = X.length, p = X[0].length;
  let ymax = 0; for (const v of y) ymax = Math.max(ymax, Math.abs(v));
  const zt = 1e-11 * Math.max(1, ymax), dot = (a, b) => { let s = 0; for (let j = 0; j < p; j++) s += a[j] * b[j]; return s; };
  // starting vertex: the observations nearest the least-squares fit that are linearly independent (Gram-Schmidt on rows)
  const ls = leastSquares(X, y);
  if (ls.rank < p) return { reason: 'rank_deficient' };
  const near = ls.residuals.map((e, i) => i).sort((a, b) => Math.abs(ls.residuals[a]) - Math.abs(ls.residuals[b]) || a - b);
  const h = [], Q = [];
  for (const i of near) {
    let v = X[i].slice(); const nv = Math.sqrt(dot(v, v));
    for (const q of Q) { const c = dot(v, q); for (let j = 0; j < p; j++) v[j] -= c * q[j]; }
    const nr = Math.sqrt(dot(v, v));
    if (nr > 1e-8 * nv) { h.push(i); Q.push(v.map(t => t / nr)); if (h.length === p) break; }
  }
  if (h.length < p) return { reason: 'rank_deficient' };
  const inH = new Uint8Array(n), r = new Float64Array(n), U = new Float64Array(n);
  const maxSteps = 20 * n + 1000;   // timed at the size cap with tied discrete data (code review of batch 6)
  let steps = 0, beta, unique = true;
  for (;;) {
    const Bi = invert(h.map(i => X[i]));
    if (!Bi) return { reason: 'rank_deficient' };
    beta = Bi.map(row => row.reduce((s, v, k) => s + v * y[h[k]], 0));
    inH.fill(0); for (const i of h) inH[i] = 1;
    for (let i = 0; i < n; i++) r[i] = inH[i] ? 0 : y[i] - dot(X[i], beta);
    // directional derivatives along each edge: column k of Bi is delta_k (X_h delta_k = e_k)
    let best = -1e-10, bk = -1, bs = 0, flat = false;
    for (let k = 0; k < p; k++) {
      let dPlus = 1 - tau, dMinus = tau;
      for (let i = 0; i < n; i++) {
        if (inH[i]) continue;
        let u = 0; for (let j = 0; j < p; j++) u += X[i][j] * Bi[j][k];
        U[i] = u;
        // residual rate -s u along +delta (s = 1) and +u along -delta (s = -1)
        const ri = r[i];
        if (ri > zt) { dPlus += tau * -u; dMinus += tau * u; }
        else if (ri < -zt) { dPlus += (tau - 1) * -u; dMinus += (tau - 1) * u; }
        else { dPlus += -u > 0 ? tau * -u : (tau - 1) * -u; dMinus += u > 0 ? tau * u : (tau - 1) * u; }
      }
      if (dPlus < best) { best = dPlus; bk = k; bs = 1; }
      if (dMinus < best) { best = dMinus; bk = k; bs = -1; }
      if (Math.min(dPlus, dMinus) < 1e-9) flat = true;
    }
    if (bk < 0) { unique = !flat; break; }
    if (++steps > maxSteps) return { reason: 'not_converged' };
    // the edge chosen: rates v_i = -s u_i; recompute u for that edge
    const bp = [];
    for (let i = 0; i < n; i++) {
      if (inH[i]) continue;
      let u = 0; for (let j = 0; j < p; j++) u += X[i][j] * Bi[j][bk];
      const v = -bs * u, ri = r[i];
      if ((ri > zt && v < 0) || (ri < -zt && v > 0)) bp.push([-ri / v, Math.abs(v), i]);
    }
    bp.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
    let slope = best, enter = -1;
    for (const [, w, i] of bp) { slope += w; if (slope >= 0) { enter = i; break; } }
    if (enter < 0) return { reason: 'not_converged' };
    h[bk] = enter;
  }
  return { beta, basis: h.slice(), steps, r: Float64Array.from(r) };
}
// Ties make vertices degenerate (more than p residuals 0), where no descending edge does not prove the minimum. So the walk runs
// on y plus a tiny fixed perturbation (1e-7 of the spread of y times a golden-ratio sequence), whose vertices are not degenerate;
// the final basis is then solved with the real y and the optimality condition checked on the real data: weights psi_i = tau
// (residual above 0) or tau - 1 (below 0; a residual 0 takes the sign it had under the perturbation) and basis weights a with
// X_h' a = -sum psi_i x_i must lie in [tau - 1, tau]. If the check fails the walk is redone with a perturbation 1000 times smaller
// (twice). unique: true when no residual outside the basis is 0 and every a lies strictly inside; false when one lies on a bound
// (a flat edge: a set of minimisers); null when ties leave it undecided.
export function solveQuantile(X, y, tau) {
  const n = X.length, p = X[0].length;
  const ys = y.slice().sort((a, b) => a - b), spread = ys[n - 1] > ys[0] ? ys[n - 1] - ys[0] : Math.max(1, Math.abs(ys[0]));
  let ymax = 0; for (const v of y) ymax = Math.max(ymax, Math.abs(v));
  const zt = 1e-11 * Math.max(1, ymax), PHI = 0.6180339887498949;
  let steps = 0;
  // perturbation of y: a fixed pseudo-random sequence (mulberry32, seed per pass), generic for integer data where the
  // golden-ratio sequence left vertices degenerate (science review of batch 6); five passes, each re-checked on the real y
  const mul = seed => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  void PHI;
  for (const [eps, seed] of [[1e-7, 1], [1e-9, 2], [1e-7, 3], [1e-11, 4], [1e-8, 5]]) {
    const rnd = mul(seed), yp = y.map(v => v + eps * spread * (rnd() - 0.5));
    const d = descend(X, yp, tau);
    if (d.reason === 'not_converged') continue;   // this perturbation stalled: try the next
    if (d.reason) return d;
    steps += d.steps;
    const h = d.basis, Bi = invert(h.map(i => X[i]));
    if (!Bi) return { reason: 'rank_deficient' };
    const beta = Bi.map(row => row.reduce((s, v, k) => s + v * y[h[k]], 0));
    const inH = new Uint8Array(n); for (const i of h) inH[i] = 1;
    const g = new Array(p).fill(0);
    let degenerate = false;
    for (let i = 0; i < n; i++) {
      if (inH[i]) continue;
      let f = 0; for (let j = 0; j < p; j++) f += X[i][j] * beta[j];
      const ri = y[i] - f, zero = Math.abs(ri) <= zt;
      if (zero) degenerate = true;
      const psi = (zero ? d.r[i] > 0 : ri > 0) ? tau : tau - 1;
      for (let j = 0; j < p; j++) g[j] -= psi * X[i][j];
    }
    // X_h' a = g, so a = Bi' g
    const a = Array.from({ length: p }, (_, k) => { let s = 0; for (let j = 0; j < p; j++) s += Bi[j][k] * g[j]; return s; });
    const tol = 1e-9 * Math.max(1, n);
    if (a.every(v => v >= tau - 1 - tol && v <= tau + tol)) {
      const onBound = a.some(v => v <= tau - 1 + tol || v >= tau - tol);
      return { beta, basis: h.slice().sort((u, w) => u - w), unique: degenerate ? (onBound ? false : null) : !onBound, steps };
    }
  }
  return { reason: 'not_converged' };
}

export function createQuantReg({ dist }) {
  function quantReg(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const tau = o.tau === undefined ? 0.5 : o.tau, level = o.level === undefined ? 0.95 : o.level;
    if (!(fin(tau) && tau > 0 && tau < 1)) return refuse(ID, 'bad_tau');
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const yv = numbers(q.y);
    if (yv.reason) return refuse(ID, yv.reason, { column: 'y' });
    const y = yv.values, n = y.length;
    let names, cols;
    if (isList(q.x)) { names = ['x']; cols = [q.x]; }
    else if (plain(q.x)) { names = Object.keys(q.x); cols = names.map(k => q.x[k]); }
    else if (q.x === undefined) { names = []; cols = []; }
    else return refuse(ID, 'x_not_columns');
    if (names.includes('__proto__')) return refuse(ID, 'bad_column_name');
    if (names.length > 20) return refuse(ID, 'too_many_predictors');
    const xs = [];
    for (let k = 0; k < cols.length; k++) {
      const v = numbers(cols[k]); if (v.reason) return refuse(ID, v.reason, { column: names[k].slice(0, 80) });
      if (v.values.length !== n) return refuse(ID, 'lengths_differ'); xs.push(v.values);
    }
    const p = xs.length + 1;
    if (n < p + 2) return refuse(ID, 'too_few_rows');
    if (n * p * p > MAX_WORK) return refuse(ID, 'too_large');
    const X = y.map((_, i) => [1, ...xs.map(c => c[i])]);
    const s = solveQuantile(X, y, tau);
    if (s.reason) return refuse(ID, s.reason);
    const beta = s.beta, e = y.map((v, i) => v - X[i].reduce((a, x, j) => a + x * beta[j], 0));
    for (const i of s.basis) e[i] = 0;
    let objective = 0; for (const v of e) objective += rho(v, tau);
    // Powell kernel sandwich
    const z975 = dist.normInv(0.975), zt = dist.normInv(tau), phi = u => Math.exp(-0.5 * u * u) / Math.sqrt(2 * Math.PI);
    let bw = n ** (-1 / 3) * z975 ** (2 / 3) * ((1.5 * phi(zt) ** 2) / (2 * zt * zt + 1)) ** (1 / 3);
    while (tau - bw <= 0 || tau + bw >= 1) bw /= 2;
    const se = e.slice().sort((a, b) => a - b), mean = e.reduce((a, v) => a + v, 0) / n, sd = Math.sqrt(e.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1));
    const scale = Math.min(sd, (q7(se, 0.75) - q7(se, 0.25)) / 1.34), hh = (dist.normInv(tau + bw) - dist.normInv(tau - bw)) * scale;
    let cov = null, seReason;
    if (hh > 0) {
      const J = Array.from({ length: p }, () => new Array(p).fill(0)), XX = Array.from({ length: p }, () => new Array(p).fill(0));
      for (let i = 0; i < n; i++) { const f = phi(e[i] / hh) / hh; for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) { J[a][b] += f * X[i][a] * X[i][b]; XX[a][b] += X[i][a] * X[i][b]; } }
      const Ji = invert(J);
      if (Ji) {
        const mul = (A, B) => A.map(row => B[0].map((_, j) => row.reduce((t, v, k) => t + v * B[k][j], 0)));
        cov = mul(mul(Ji, XX), Ji).map(row => row.map(v => tau * (1 - tau) * v));
        if (cov.some((row, j) => !(row[j] > 0) || !row.every(Number.isFinite))) { cov = null; seReason = 'density_not_estimable'; }
      } else seReason = 'density_not_estimable';
    } else seReason = 'no_spread_in_residuals';
    const df = n - p, tq = dist.tInv((1 + level) / 2, df);
    const coefficients = ['(intercept)', ...names].map((name, j) => {
      const c = { name, estimate: beta[j] };
      if (cov) { const sj = Math.sqrt(cov[j][j]), t = beta[j] / sj; Object.assign(c, { se: sj, t, p: dist.tTwoSided(t, df), interval: [beta[j] - tq * sj, beta[j] + tq * sj] }); }
      return c;
    });
    const warnings = [];
    if (!s.unique) warnings.push('solution_not_unique');
    return { ok: true, analysis: ID, n, tau, level, coefficients, objective, unique: s.unique, steps: s.steps, df,
      seMethod: 'powell_kernel', ...(cov ? { bandwidth: hh, covariance: cov } : { seReason }), warnings };
  }
  return { quantReg };
}
