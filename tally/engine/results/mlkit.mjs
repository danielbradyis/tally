// Tally engine, results: maximum likelihood helpers for the population ecology files of statistics batch 9 (8 Dec 2026):
// a BFGS minimiser run from several starts with a stated convergence check, finite-difference gradients and Hessians,
// a Cholesky inverse, and the link functions. Plain JavaScript, no dependency.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room: BFGS as Nocedal and Wright (2006) Numerical Optimization, algorithm 6.1,
// with a backtracking (Armijo) line search; central differences as their section 8.1.
//
// minimise(f, starts, { grad, maxIter }) -> { x, value, converged, starts: { run, converged, agree }, iterations }
//   f: negative log-likelihood of a parameter vector (Infinity or NaN where not defined); grad: its gradient, or central
//   differences when left out. Convergence (stated in every result that uses it): the largest gradient component below
//   1e-6 (1 + |f|) at the best point. `agree` counts the converged starts whose value is within 1e-6 (1 + |f|) of the best;
//   starts are run in order until two converged runs agree (`run` says how many were run).
export const logit = p => Math.log(p / (1 - p));
export const expit = x => (x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x)));
export const GTOL = 1e-6;

export function numGrad(f, x) {
  const g = new Array(x.length), y = x.slice();
  for (let i = 0; i < x.length; i++) {
    const h = 1e-5 * (1 + Math.abs(x[i]));
    y[i] = x[i] + h; const a = f(y); y[i] = x[i] - h; const b = f(y); y[i] = x[i];
    g[i] = (a - b) / (2 * h);
  }
  return g;
}

function bfgs(f, grad, x0, maxIter) {
  const n = x0.length;
  let x = x0.slice(), fx = f(x);
  if (!Number.isFinite(fx)) return { x, value: Infinity, converged: false, iterations: 0 };
  let g = grad(x), H = eye(n), it = 0;
  const small = (gg, v) => gg.every(Number.isFinite) && Math.max(...gg.map(Math.abs)) < GTOL * (1 + Math.abs(v));
  // iterate past the stated rule (to 1e-10) so the estimates are polished; the rule decides convergence at the end
  const tight = (gg, v) => gg.every(Number.isFinite) && Math.max(...gg.map(Math.abs)) < 1e-10 * (1 + Math.abs(v));
  for (; it < maxIter && !tight(g, fx); it++) {
    let d = H.map(r => -dot(r, g));
    if (!(dot(d, g) < 0)) { H = eye(n); d = g.map(v => -v); }
    let a = 1, xn, fn, k = 0;
    const slope = dot(d, g);
    for (; k < 80; k++) {
      xn = x.map((v, i) => v + a * d[i]); fn = f(xn);
      if (Number.isFinite(fn) && fn <= fx + 1e-4 * a * slope) break;
      a *= 0.5;
    }
    if (k === 80) break;   // no decrease: the convergence check below decides
    const gn = grad(xn), s = xn.map((v, i) => v - x[i]), yv = gn.map((v, i) => v - g[i]), sy = dot(s, yv);
    if (sy > 1e-12 * Math.sqrt(dot(s, s) * dot(yv, yv))) {
      const Hy = H.map(r => dot(r, yv)), yHy = dot(yv, Hy), r = 1 / sy;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++)
        H[i][j] += (1 + yHy * r) * r * s[i] * s[j] - r * (Hy[i] * s[j] + s[i] * Hy[j]);
    }
    // stop when the step no longer changes the value: once the stated rule is met, a change below 1e-13 (1 + |f|) ends the
    // polishing (an estimate drifting to a boundary would otherwise run to maxIter)
    const stall = (Math.abs(fx - fn) <= 1e-15 * (1 + Math.abs(fx)) && a < 1e-10) || (small(gn, fn) && fx - fn <= 1e-13 * (1 + Math.abs(fx)));
    x = xn; fx = fn; g = gn;
    if (stall) break;
  }
  return { x, value: fx, converged: small(g, fx), iterations: it };
}

export function minimise(f, starts, { grad, maxIter = 1000 } = {}) {
  const G = grad || (x => numGrad(f, x));
  // starts are run in order; once two converged runs agree with the best so far, the rest are not run
  const runs = [];
  for (const s of starts) {
    runs.push(bfgs(f, G, s, maxIter));
    const conv = runs.filter(r => r.converged && Number.isFinite(r.value));
    if (conv.length >= 2) { const b = Math.min(...conv.map(r => r.value)); if (conv.filter(r => r.value - b <= 1e-6 * (1 + Math.abs(b))).length >= 2) break; }
  }
  let best = null;
  for (const r of runs) if (Number.isFinite(r.value) && (!best || r.value < best.value)) best = r;
  if (!best) return { converged: false, starts: { run: runs.length, converged: 0, agree: 0 } };
  const tol = 1e-6 * (1 + Math.abs(best.value));
  const conv = runs.filter(r => r.converged);
  return { x: best.x, value: best.value, converged: best.converged, iterations: best.iterations,
    starts: { run: runs.length, converged: conv.length, agree: conv.filter(r => r.value - best.value <= tol).length } };
}

// Hessian of f at x: from the gradient by central differences (symmetrised) when grad is given, else second differences of f
export function hessian(f, x, grad) {
  const n = x.length, H = Array.from({ length: n }, () => new Array(n).fill(0)), y = x.slice();
  const h = x.map(v => 1e-4 * (1 + Math.abs(v)));
  if (grad) {
    for (let i = 0; i < n; i++) {
      y[i] = x[i] + h[i]; const a = grad(y); y[i] = x[i] - h[i]; const b = grad(y); y[i] = x[i];
      for (let j = 0; j < n; j++) H[i][j] = (a[j] - b[j]) / (2 * h[i]);
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) H[i][j] = H[j][i] = (H[i][j] + H[j][i]) / 2;
    return H;
  }
  const f0 = f(x);
  for (let i = 0; i < n; i++) {
    y[i] = x[i] + h[i]; const a = f(y); y[i] = x[i] - h[i]; const b = f(y); y[i] = x[i];
    H[i][i] = (a - 2 * f0 + b) / (h[i] * h[i]);
    for (let j = 0; j < i; j++) {
      const v = (s, t) => { y[i] = x[i] + s * h[i]; y[j] = x[j] + t * h[j]; const r = f(y); y[i] = x[i]; y[j] = x[j]; return r; };
      H[i][j] = H[j][i] = (v(1, 1) - v(1, -1) - v(-1, 1) + v(-1, -1)) / (4 * h[i] * h[j]);
    }
  }
  return H;
}

// inverse of a symmetric positive definite matrix by Cholesky; null when not positive definite
export function invertSpd(A) {
  const n = A.length, L = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let j = 0; j < n; j++) {
    let s = A[j][j];
    for (let k = 0; k < j; k++) s -= L[j][k] * L[j][k];
    if (!(s > 0) || !Number.isFinite(s)) return null;
    L[j][j] = Math.sqrt(s);
    for (let i = j + 1; i < n; i++) { let t = A[i][j]; for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k]; L[i][j] = t / L[j][j]; }
  }
  const Li = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    Li[i][i] = 1 / L[i][i];
    for (let j = 0; j < i; j++) { let s = 0; for (let k = j; k < i; k++) s -= L[i][k] * Li[k][j]; Li[i][j] = s / L[i][i]; }
  }
  const V = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = 0; for (let k = i; k < n; k++) s += Li[k][i] * Li[k][j]; V[i][j] = V[j][i] = s; }
  return V;
}

// covariance of the estimates on the fitted scale (inverse Hessian of the negative log-likelihood), or null
export function covariance(f, x, grad) {
  const V = invertSpd(hessian(f, x, grad));
  return V && V.every(r => r.every(Number.isFinite)) ? V : null;
}
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
export const eye = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
// the stated convergence rule, for the results
export const CONVERGENCE = 'BFGS from up to four starts, stopping when two converged starts agree to 1e-6 (1 + |negative log-likelihood|); converged when the largest gradient component is below 1e-6 (1 + |negative log-likelihood|)';
