// Parametric survival for ordinary (right) censoring, catalogue 12.9: Weibull, exponential, log-normal and
// log-logistic accelerated-failure-time models, and the smallest-extreme-value, normal and logistic location-scale
// families on the time as measured. MIT, Copyright (c) 2026 Daniel Brady. No code from R survival (LGPL): its numbers
// are used in the tests only. (Interval- and left-censored times: interval.mjs.)
//
// Model (Kalbfleisch and Prentice 2002, The Statistical Analysis of Failure Time Data, 2nd ed., ch. 3; Meeker,
// Escobar and Pascual 2022, Statistical Methods for Reliability Data, 2nd ed., ch. 8 and 17; Lawless 2003,
// Statistical Models and Methods for Lifetime Data, ch. 5 and 6):
//   y = x'beta + sigma W,   y = ln(time) for the four log families, y = time for the other three,
//   W standard smallest extreme value (Weibull, exponential, extreme), standard normal (log-normal, gaussian) or
//   standard logistic (log-logistic, logistic). The exponential is the Weibull with sigma fixed at 1.
// Log-likelihood: an event gives ln f0(z) - ln sigma (and - ln time for a log family), a right-censored time
// gives ln S0(z), z = (y - x'beta) / sigma. Maximum likelihood by Newton's method with step halving on
// (beta, ln sigma), exact first and second derivatives; covariance = inverse of the observed information.
//
// Intervals. Wald limits (normal) are given for information; the likelihood-ratio limits are the ones to report:
// the set of values whose profile log-likelihood is within chi-square(1, level) / 2 of the maximum, found by
// refitting with the value held fixed. The same for a quantile ("Bp life", B10 = the time by which 10% have
// failed) at stated covariate values: t_p = x0'beta + sigma w_p (exp of it for a log family), profiled by writing
// one coefficient in terms of the quantile (Meeker et al. 2022, section 8.4).
//
// Columns. With an intercept in the model every other column is centred and scaled inside the fit (and the answer
// carried back exactly), so a covariate far from zero (a calendar year, a Julian day) fits as well as one near zero.
// A coefficient with no finite estimate: when a group has no failures, or a covariate separates the failures from
// the rest, the likelihood keeps rising as the coefficient grows and there is no maximum. Then the coefficient, its
// SE, z, P and Wald limits are null, the warning coefficient_has_no_finite_estimate is given, and the one
// likelihood-ratio limit that exists is reported (the other is null: open). Everything that is still estimable
// (the scale, the other coefficients, a quantile for a group that has failures) is then taken from the limit model:
// the rows that still carry information, on the columns that remain independent there (the likelihood's own limit
// as the coefficient grows). A limit of null means open, unless the warning likelihood_ratio_limit_not_found is given.
//
// Few failures (NIST/SEMATECH e-Handbook 8.4.1.2; Meeker et al. 2022): fewer than 2 failures is refused, fewer than
// 5 carries the warning fewer_than_5_failures. One row per unit: with `unit` given, a unit on several rows is refused.
//
// Probability-plot positions (display only): (i - 0.3) / (n + 0.4), Benard's median-rank approximation
// (NIST e-Handbook 8.2.2.1), for complete data. Positions for censored data are not built (no reference tool at
// hand to match the modified Kaplan-Meier positions against).
// Not built: median-rank regression, threshold (three-parameter) forms.
//
//   const ps = createParametric({ dist });              // dist: chi2Sf, normInv, normSf (../lm/boost-dist.mjs)
//   ps.fit(data, { time, event, terms, family, level, unit, factors, intercept, scale })
//   ps.quantile(fit, p, at)                             // at: { covariate: value } when the model has covariates
//   ps.plotPositions(times, events)
// Bad input gives { ok: false, analysis, reason }; nothing here throws or returns NaN.

import { designMatrix } from '../lm/lm.mjs';

const FIT = 'parametric-survival', QUANT = 'parametric-survival-quantile', PLOT = 'probability-plot-positions';
const FAMILIES = Object.freeze({
  weibull: { log: true, d: 'extreme' }, exponential: { log: true, d: 'extreme', scale: 1 }, lognormal: { log: true, d: 'normal' }, loglogistic: { log: true, d: 'logistic' },
  extreme: { log: false, d: 'extreme' }, gaussian: { log: false, d: 'normal' }, logistic: { log: false, d: 'logistic' },
});
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isMissing = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
const log1pexp = t => (t > 35 ? t : Math.log1p(Math.exp(t)));
const LN_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);

// Solves A s = b for symmetric positive definite A (Cholesky); null when A is not positive definite.
function cholSolve(A, b) {
  const n = b.length, L = A.map(r => r.slice());
  for (let j = 0; j < n; j++) {
    let d = L[j][j];
    for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k];
    if (!(d > 0) || !Number.isFinite(d)) return null;
    L[j][j] = Math.sqrt(d);
    for (let i = j + 1; i < n; i++) { let s = L[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = s / L[j][j]; }
  }
  const solve = rhs => {
    const y = rhs.slice();
    for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) y[i] -= L[i][k] * y[k]; y[i] /= L[i][i]; }
    for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) y[i] -= L[k][i] * y[k]; y[i] /= L[i][i]; }
    return y;
  };
  return { x: solve(b), solve };
}
const inverse = A => { const c = cholSolve(A, A.map(() => 0)); if (!c) return null; const cols = A.map((_, j) => c.solve(A.map((_, i) => (i === j ? 1 : 0)))); return A.map((_, i) => cols.map(col => col[i])); };

export function createParametric({ dist } = {}) {
  if (!dist || typeof dist.chi2Sf !== 'function' || typeof dist.normInv !== 'function' || typeof dist.normSf !== 'function') throw new Error('createParametric needs the distributions: createParametric({ dist })');
  const STORE = new WeakMap();

  // For one standardised residual: the log-likelihood term and its first two derivatives in z.
  function piece(d, z, event) {
    if (d === 'extreme') { const e = Math.exp(z); return event ? [z - e, 1 - e, -e] : [-e, -e, -e]; }
    if (d === 'logistic') { const p = z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)), l = log1pexp(z); return event ? [z - 2 * l, 1 - 2 * p, -2 * p * (1 - p)] : [-l, -p, -p * (1 - p)]; }
    if (event) return [-0.5 * z * z - LN_SQRT_2PI, -z, -1];
    const S = dist.normSf(z);
    if (S > 1e-290) { const lam = Math.exp(-0.5 * z * z - LN_SQRT_2PI) / S; return [Math.log(S), -lam, -lam * (lam - z)]; }
    // far right tail: the hazard of the normal by its asymptotic series
    const z2 = z * z, lam = z + 1 / z - 2 / (z * z2) + 10 / (z2 * z2 * z);
    return [-0.5 * z2 - LN_SQRT_2PI - Math.log(z) + Math.log1p(-1 / z2 + 3 / (z2 * z2)), -lam, -lam * (lam - z)];
  }

  // Log-likelihood, gradient and Hessian in theta = (beta, tau), tau = ln sigma.
  function evaluate(pr, theta) {
    const { y, delta, X, n, p, fam, jac } = pr, tau = theta[p], sigma = Math.exp(tau), m = p + 1;
    const g = new Array(m).fill(0), H = Array.from({ length: m }, () => new Array(m).fill(0));
    let ll = -jac;
    for (let i = 0; i < n; i++) {
      const x = X[i]; let eta = 0;
      for (let j = 0; j < p; j++) eta += x[j] * theta[j];
      const z = (y[i] - eta) / sigma, [l, d1, d2] = piece(fam.d, z, delta[i]);
      ll += l - (delta[i] ? tau : 0);
      const a = -d1 / sigma, bb = d2 / (sigma * sigma), cc = (d2 * z + d1) / sigma;
      for (let j = 0; j < p; j++) {
        g[j] += a * x[j];
        const hj = H[j], xb = bb * x[j];
        for (let k = 0; k <= j; k++) hj[k] += xb * x[k];
        H[p][j] += cc * x[j];
      }
      g[p] += -d1 * z - (delta[i] ? 1 : 0);
      H[p][p] += d2 * z * z + d1 * z;
    }
    for (let j = 0; j < m; j++) for (let k = 0; k < j; k++) H[k][j] = H[j][k];
    return { ll, g, H };
  }

  // Maximises over the free part of theta. `link` maps a free vector to theta:
  //   { size, toTheta(phi), pull(e) -> { g, H } in phi } ; returns { phi, theta, ll, H (in phi), iterations } or null.
  function maximise(pr, link, phi0) {
    let phi = phi0.slice(), cur = evaluate(pr, link.toTheta(phi));
    if (!Number.isFinite(cur.ll)) return null;
    for (let it = 0; it < 200; it++) {
      const { g, H } = link.pull(cur, phi), k = phi.length;
      if (k === 0) return { phi, theta: link.toTheta(phi), ll: cur.ll, H, iterations: it };
      let step = null, ridge = 0;
      const scale = Math.max(...H.map((r, i) => Math.abs(r[i])), 1e-300);
      for (let tries = 0; tries < 40 && !step; tries++) {
        const c = cholSolve(H.map((r, i) => r.map((v, j) => -v + (i === j ? ridge : 0))), g);
        if (c && c.x.every(Number.isFinite)) step = c.x; else ridge = ridge === 0 ? 1e-8 * scale : ridge * 10;
      }
      if (!step) return null;
      const dec = step.reduce((s, v, i) => s + v * g[i], 0);
      let t = 1, next = null, cand = null;
      for (let h = 0; h < 60; h++, t /= 2) {
        cand = phi.map((v, i) => v + t * step[i]);
        const e = evaluate(pr, link.toTheta(cand));
        if (Number.isFinite(e.ll) && e.ll >= cur.ll - 1e-12 * (1 + Math.abs(cur.ll)) && e.g.every(Number.isFinite)) { next = e; break; }
      }
      if (!next) return dec < 1e-9 ? { phi, theta: link.toTheta(phi), ll: cur.ll, H, iterations: it } : null;
      const moved = Math.max(...step.map((v, i) => Math.abs(t * v) / (Math.abs(phi[i]) + 1e-6)));
      phi = cand; cur = next;
      if (ridge === 0 && t === 1 && (dec < 1e-13 * (1 + Math.abs(cur.ll)) || moved < 1e-12)) {
        const end = link.pull(cur, phi);
        return { phi, theta: link.toTheta(phi), ll: cur.ll, H: end.H, g: end.g, iterations: it + 1 };
      }
    }
    return null;
  }
  // theta with some components held fixed (fixed: Map index -> value)
  function fixedLink(m, fixed) {
    const free = []; for (let j = 0; j < m; j++) if (!fixed.has(j)) free.push(j);
    return {
      free,
      toTheta(phi) { const th = new Array(m); for (const [j, v] of fixed) th[j] = v; free.forEach((j, a) => { th[j] = phi[a]; }); return th; },
      pull(e) { return { g: free.map(j => e.g[j]), H: free.map(i => free.map(j => e.H[i][j])) }; },
    };
  }
  // the quantile psi = x0'beta + exp(tau) w held fixed: beta_k = (psi - sum_{j != k} x0_j beta_j - exp(tau) w) / x0_k
  function quantileLink(p, x0, k, w, psi, tauFixed) {
    const free = []; for (let j = 0; j < p; j++) if (j !== k) free.push(j);
    const withTau = tauFixed === null; if (withTau) free.push(p);
    return {
      free,
      toTheta(phi) {
        const th = new Array(p + 1); free.forEach((j, a) => { th[j] = phi[a]; }); if (!withTau) th[p] = tauFixed;
        let s = psi - Math.exp(th[p]) * w; for (let j = 0; j < p; j++) if (j !== k) s -= x0[j] * th[j];
        th[k] = s / x0[k]; return th;
      },
      pull(e, phi) {
        const tau = withTau ? phi[phi.length - 1] : tauFixed, a = free.map(j => (j === p ? -Math.exp(tau) * w / x0[k] : -x0[j] / x0[k]));
        const g = free.map((j, i) => e.g[j] + e.g[k] * a[i]);
        const H = free.map((ji, i) => free.map((jj, j2) => e.H[ji][jj] + e.H[ji][k] * a[j2] + a[i] * e.H[k][jj] + a[i] * a[j2] * e.H[k][k] + (ji === p && jj === p ? e.g[k] * a[i] : 0)));
        return { g, H };
      },
    };
  }

  // Root of f on a bracket [a, b] with f(a) < 0 < f(b) or the reverse (Illinois variant of false position).
  function root(f, a, fa, b, fb, tol) {
    let side = 0;
    for (let it = 0; it < 200; it++) {
      let c = (a * fb - b * fa) / (fb - fa);
      if (!Number.isFinite(c) || c === a || c === b) c = (a + b) / 2;
      const fc = f(c);
      if (!Number.isFinite(fc)) return null;
      if (fc === 0 || Math.abs(b - a) <= tol) return c;
      if (fc * fb > 0) { b = c; fb = fc; if (side === -1) fa /= 2; side = -1; } else { a = c; fa = fc; if (side === 1) fb /= 2; side = 1; }
    }
    return (a + b) / 2;
  }
  // Likelihood-ratio limits of a scalar: profile(v) -> maximised log-likelihood with the scalar held at v (or null).
  // `unit` is a change of the scalar that moves the linear predictor by about one scale unit of the error
  // distribution (for a coefficient: scale times the length of its row of T).
  // Each side returns its limit, or null when the profile never drops by the cut within reach (open); `flat` says
  // the profile was still at its maximum five units out, which means the estimate itself is at infinity that way.
  function lrLimits(profile, est, se, top, crit, unit, maxSteps = 120) {
    const D = v => { const l = profile(v); return l === null ? NaN : 2 * (top - l) - crit; };
    const first = Math.min(Number.isFinite(se) && se > 0 ? se : 2 * unit, 2 * unit);
    const side = sign => {
      let a = est, fa = -crit, step = first, halved = 0, flatSteps = 0;
      for (let k = 0; k < maxSteps; k++) {
        const b = a + sign * step, fb = D(b);
        if (!Number.isFinite(fb)) { step /= 2; if (++halved > 60) return { value: null, flat: false, failed: true }; continue; } // out of reach: come back towards the last good point
        if (fb > 0) { const v = root(D, a, fa, b, fb, 1e-10 * first); return { value: v, flat: false, failed: v === null }; }
        a = b; fa = fb;
        const level = fa + crit < 1e-6; // the profile is still at its maximum here
        if (level && ++flatSteps > 30) break; // thirty steps, each four times the last, and still level: open
        if (!halved) step *= level ? 4 : 1.6;
      }
      return { value: null, flat: Math.abs(a - est) >= 5 * unit && fa + crit < 1e-6, failed: false };
    };
    const lo = side(-1), hi = side(1);
    return { lower: lo.value, upper: hi.value, flat: lo.flat || hi.flat, failed: lo.failed || hi.failed };
  }
  const expOrNull = v => { if (v === null) return null; const e = Math.exp(v); return Number.isFinite(e) ? e : null; };

  function fit(data, options) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return refuse(FIT, 'bad-data');
    if (!options || typeof options !== 'object' || Array.isArray(options)) return refuse(FIT, 'bad-option');
    const family = options.family == null ? 'weibull' : options.family;
    if (typeof family !== 'string' || !Object.hasOwn(FAMILIES, family)) return refuse(FIT, 'unknown-family', { families: Object.keys(FAMILIES) });
    const fam = FAMILIES[family], terms = options.terms == null ? [] : options.terms, level = options.level == null ? 0.95 : options.level;
    if (!Array.isArray(terms) || terms.some(t => typeof t !== 'string') || typeof options.time !== 'string' || typeof options.event !== 'string') return refuse(FIT, 'bad-option');
    if (!(fin(level) && level > 0 && level < 1)) return refuse(FIT, 'bad-level');
    if (options.scale != null && (!(fin(options.scale) && options.scale > 0) || (fam.scale && options.scale !== fam.scale))) return refuse(FIT, 'bad-option', { option: 'scale' });
    const vars = [...new Set(terms.flatMap(t => t.split(':')))], used = [options.time, options.event, ...vars, ...(options.unit != null ? [options.unit] : [])];
    if (used.some(name => typeof name === 'string' && ArrayBuffer.isView(data[name]) && !(data[name] instanceof DataView))) { // typed arrays are read as plain arrays
      const plainData = { ...data }; for (const name of used) if (typeof name === 'string' && ArrayBuffer.isView(data[name]) && !(data[name] instanceof DataView)) plainData[name] = Array.from(data[name]);
      data = plainData;
    }
    const time = data[options.time], n = Array.isArray(time) ? time.length : -1;
    for (const name of used) if (typeof name !== 'string' || !Array.isArray(data[name]) || data[name].length !== n) return refuse(FIT, 'missing-column', { column: name });
    if (n === 0) return refuse(FIT, 'too-few-values', { n });
    for (const name of used) { const row = data[name].findIndex(isMissing); if (row >= 0) return refuse(FIT, 'missing-values', { column: name, row }); }
    const badT = time.findIndex(v => !fin(v)); if (badT >= 0) return refuse(FIT, 'time-not-numeric', { row: badT });
    const ev = data[options.event], badE = ev.findIndex(v => !(v === 0 || v === 1 || v === true || v === false)); if (badE >= 0) return refuse(FIT, 'event-not-0-or-1', { row: badE });
    for (const v of vars) if (data[v].some(x => !['string', 'number', 'boolean'].includes(typeof x) || (typeof x === 'number' && !Number.isFinite(x)))) return refuse(FIT, 'bad-data', { column: v });
    if (fam.log) { const row = time.findIndex(v => !(v > 0)); if (row >= 0) return refuse(FIT, 'time-not-positive', { row }); }
    const warnings = [];
    if (options.unit != null) {
      const units = new Set(data[options.unit].map(String));
      if (units.size < n) return refuse(FIT, 'several-rows-per-unit', { units: units.size, rows: n });
    } else warnings.push('assumes_each_row_is_a_separate_unit');
    const delta = ev.map(v => v === 1 || v === true), events = delta.filter(Boolean).length;
    if (events < 2) return refuse(FIT, 'too-few-failures', { events, needed: 2 });
    if (events < 5) warnings.push('fewer_than_5_failures');
    let dm;
    const dmModel = { response: options.time, terms, ...(options.intercept === false ? { intercept: false } : {}), ...(options.factors ? { factors: options.factors } : {}) };
    try { dm = designMatrix(dmModel, data); } catch (e) { return refuse(FIT, 'bad-option', { detail: String(e && e.message || e) }); }
    const p = dm.p, tauFixed = fam.scale ? 0 : options.scale != null ? Math.log(options.scale) : null, nPar = p + (tauFixed === null ? 1 : 0);
    // As many rows as parameters can still have a finite maximum (survreg fits Weibull and log-normal on 2 failures);
    // equal times have none only when the scale is estimated (it goes to 0), so a fixed scale is fitted.
    if (n < nPar) return refuse(FIT, 'too-few-values', { n, parameters: nPar });
    if (tauFixed === null && time.every(v => v === time[0])) return refuse(FIT, 'times-all-equal');
    // Working columns: with an intercept, every other column minus its mean, over its SD; without one, over its
    // root mean square. beta (the caller's columns) = T beta* (the working columns).
    const j0 = dm.names.indexOf('(Intercept)'), T = dm.names.map((_, i) => dm.names.map((_, j) => (i === j ? 1 : 0))), shift = new Array(p).fill(0), size = new Array(p).fill(1);
    for (let c = 0; c < p; c++) {
      if (c === j0) continue;
      const col = dm.X.map(r => r[c]), c0 = col[0], m = j0 >= 0 ? c0 + col.reduce((a, v) => a + (v - c0), 0) / n : 0, sd = Math.sqrt(col.reduce((a, v) => a + (v - m) * (v - m), 0) / n);
      if (!(sd > 0) || !Number.isFinite(sd)) return refuse(FIT, 'effects-not-estimable', { column: dm.names[c] });
      shift[c] = m; size[c] = sd; T[c][c] = 1 / sd; if (j0 >= 0) T[j0][c] = -m / sd;
    }
    const X = dm.X.map(r => r.map((v, c) => (c === j0 ? v : (v - shift[c]) / size[c])));
    // rank of the design: Cholesky of the cross-products of unit-length working columns
    const norm = dm.names.map((_, j) => Math.sqrt(X.reduce((a, r) => a + r[j] * r[j], 0)));
    if (norm.some(v => !(v > 0))) return refuse(FIT, 'effects-not-estimable');
    const G = dm.names.map((_, i) => dm.names.map((_, j) => X.reduce((a, r) => a + r[i] * r[j], 0) / (norm[i] * norm[j])));
    { const L = G.map(r => r.slice()); for (let j = 0; j < p; j++) { let d = L[j][j]; for (let k = 0; k < j; k++) d -= L[j][k] * L[j][k]; if (!(d > 1e-10)) return refuse(FIT, 'effects-not-estimable', { column: dm.names[j] }); L[j][j] = Math.sqrt(d); for (let i = j + 1; i < p; i++) { let t = L[i][j]; for (let k = 0; k < j; k++) t -= L[i][k] * L[j][k]; L[i][j] = t / L[j][j]; } } }

    const y = fam.log ? time.map(Math.log) : time.slice();
    let jac = 0; if (fam.log) for (let i = 0; i < n; i++) if (delta[i]) jac += y[i];
    const pr = { y, delta, X, n, p, fam, jac };
    // start: least squares of y on X, sigma from its residuals
    const start = Xm => {
      const q = Xm[0].length, A = Array.from({ length: q }, (_, i) => Array.from({ length: q }, (_, j) => Xm.reduce((s, r) => s + r[i] * r[j], 0))), b = Array.from({ length: q }, (_, i) => Xm.reduce((s, r, k) => s + r[i] * y[k], 0));
      const c = cholSolve(A, b), beta = c ? c.x : new Array(q).fill(0);
      let rss = 0; for (let i = 0; i < n; i++) { let e = y[i]; for (let j = 0; j < q; j++) e -= Xm[i][j] * beta[j]; rss += e * e; }
      return { beta, tau: Math.log(Math.sqrt(rss / n) || 1) };
    };
    const fixed = new Map(); if (tauFixed !== null) fixed.set(p, tauFixed);
    const link = fixedLink(p + 1, fixed), s0 = start(X);
    const best = maximise(pr, link, link.free.map(j => (j === p ? s0.tau : s0.beta[j])));
    if (!best) return refuse(FIT, 'not-converged');
    const covW = inverse(best.H.map(r => r.map(v => -v)));
    if (!covW || covW.some((r, i) => !(r[i] > 0))) return refuse(FIT, 'information-not-positive-definite');
    const thetaW = best.theta, sigma = Math.exp(thetaW[p]), zq = dist.normInv((1 + level) / 2), crit = zq * zq;
    // back to the caller's columns: beta = T beta*, covariance Tf C Tf' over the free parameters (ln scale unchanged)
    const beta = T.map(row => row.reduce((a, v, c) => a + v * thetaW[c], 0));
    const Tf = link.free.map(i => link.free.map(j => (i === p || j === p ? (i === j ? 1 : 0) : T[i][j])));
    const cov = Tf.map(ri => Tf.map(rj => { let a = 0; for (let c = 0; c < ri.length; c++) if (ri[c] !== 0) for (let d = 0; d < rj.length; d++) if (rj[d] !== 0) a += ri[c] * covW[c][d] * rj[d]; return a; }));
    const se = link.free.map((_, a) => Math.sqrt(cov[a][a]));
    // the null model: intercept only (when the model has an intercept and at least one other column)
    let logLikNull = null, lrTest = null;
    if (j0 >= 0 && p > 1) {
      const prN = { ...pr, X: X.map(() => [1]), p: 1 }, fN = new Map(); if (tauFixed !== null) fN.set(1, tauFixed);
      const lN = fixedLink(2, fN), sN = start(prN.X), bN = maximise(prN, lN, lN.free.map(j => (j === 1 ? sN.tau : sN.beta[0])));
      if (bN) { logLikNull = bN.ll; const chi2 = Math.max(0, 2 * (best.ll - bN.ll)); lrTest = { chi2, df: p - 1, p: dist.chi2Sf(chi2, p - 1) }; }
    } else if (j0 >= 0) logLikNull = best.ll;
    // likelihood-ratio limits. A coefficient in the caller's columns is a linear combination of the working ones
    // (row j of T), so it is profiled as a linear constraint; the scale by holding ln(scale).
    const profileCoef = j => { let warm = null; const row = T[j]; let k = 0; for (let c = 1; c < p; c++) if (Math.abs(row[c]) > Math.abs(row[k])) k = c; return v => {
      const lk = quantileLink(p, row, k, 0, v, tauFixed), base = lk.free.map(i => thetaW[i]);
      const r = maximise(pr, lk, warm && warm.length === base.length ? warm : base) || maximise(pr, lk, base);
      if (!r) return null; warm = r.phi; return r.ll;
    }; };
    const profileTau = () => { let warm = null; return v => {
      const fx = new Map(fixed); fx.set(p, v); const lk = fixedLink(p + 1, fx), base = lk.free.map(i => thetaW[i]);
      const r = maximise(pr, lk, warm && warm.length === base.length ? warm : base) || maximise(pr, lk, base);
      if (!r) return null; warm = r.phi; return r.ll;
    }; };
    const buildLimit = () => {
      const keepRows = []; for (let i = 0; i < n; i++) { let eta = 0; for (let j = 0; j < p; j++) eta += X[i][j] * thetaW[j]; if (delta[i] || piece(fam.d, (y[i] - eta) / sigma, false)[0] < -1e-7) keepRows.push(i); }
      const Xr = keepRows.map(i => X[i]), K = [], bOf = new Map();
      const dotc = (a, b) => Xr.reduce((t, r) => t + r[a] * r[b], 0);
      for (let c = 0; c < p; c++) { // keep a column unless the kept ones already give it on these rows
        const nn = dotc(c, c); let b = [], res = nn;
        if (K.length && nn > 0) { const sol = cholSolve(K.map(a => K.map(b2 => dotc(a, b2))), K.map(a => dotc(a, c))); if (sol) { b = sol.x; res = nn - b.reduce((t, v, i) => t + v * dotc(K[i], c), 0); } }
        if (nn > 0 && res > 1e-9 * nn) K.push(c); else bOf.set(c, b);
      }
      const pR = K.length, nR = keepRows.length;
      limitNeeds = { informative: nR, parameters: pR + (tauFixed === null ? 1 : 0) };
      if (nR < n && pR >= 1 && nR > pR + (tauFixed === null ? 1 : 0)) {
        const yR = keepRows.map(i => y[i]), prR = { y: yR, delta: keepRows.map(i => delta[i]), X: Xr.map(r => K.map(c => r[c])), n: nR, p: pR, fam, jac };
        const fR = new Map(); if (tauFixed !== null) fR.set(pR, tauFixed);
        const lkR = fixedLink(pR + 1, fR), gamma0 = K.map((c, ki) => { let v = thetaW[c]; for (const [j, b] of bOf) v += (b[ki] ?? 0) * thetaW[j]; return v; });
        const bR = maximise(prR, lkR, lkR.free.map(j => (j === pR ? thetaW[p] : gamma0[j])));
        const cR = bR ? inverse(bR.H.map(r => r.map(v => -v))) : null;
        if (bR && cR && cR.every((r, i) => r[i] > 0)) {
          // a row of weights on the working coefficients is estimable when the dropped columns' weights follow from the kept ones
          const rowOf = w => { const big = Math.max(...w.map(Math.abs), 1); for (const [j, b] of bOf) { let v = w[j]; b.forEach((bk, i) => { v -= w[K[i]] * bk; }); if (Math.abs(v) > 1e-7 * big) return null; } return K.map(c => w[c]); };
          return { pr: prR, theta: bR.theta, cov: cR, link: lkR, ll: bR.ll, rowOf };
        }
      }
      return null;
    };
    const notEstimable = []; let searchFailedEarly = false, limit = null, limitTried = false, limitNeeds = null;
    const coefficients = dm.names.map((term, j) => {
      if (limitTried && !limit) return null; // no limit model: the fit is refused just below
      const s = se[link.free.indexOf(j)], lr = lrLimits(profileCoef(j), beta[j], s, best.ll, crit, sigma * Math.hypot(...T[j]), limit && !limit.rowOf(T[j]) ? 12 : 120);
      if (limit && !limit.rowOf(T[j])) lr.flat = true; // the limit model cannot give this coefficient: no finite estimate
      if (lr.flat && !limitTried) { limitTried = true; limit = buildLimit(); } // the first coefficient at infinity: build the limit model once
      if (lr.failed && !lr.flat) searchFailedEarly = true;
      const ratio = fam.log && term !== '(Intercept)';
      if (lr.flat) { // the likelihood is still at its maximum far out: the estimate is at infinity
        notEstimable.push(term);
        return { term, coef: null, se: null, z: null, p: null, wald: null, lr: { lower: lr.lower, upper: lr.upper }, estimable: false, ...(ratio ? { timeRatio: { value: null, lower: expOrNull(lr.lower), upper: expOrNull(lr.upper) } } : {}) };
      }
      const z = beta[j] / s, row = { term, coef: beta[j], se: s, z, p: 2 * dist.normSf(Math.abs(z)), wald: { lower: beta[j] - zq * s, upper: beta[j] + zq * s }, lr: { lower: lr.lower, upper: lr.upper }, estimable: true };
      if (ratio) row.timeRatio = { value: expOrNull(beta[j]), lower: expOrNull(lr.lower), upper: expOrNull(lr.upper) };
      return row;
    });
    // A coefficient at infinity and no limit model: the full model's numbers for the rest (scale, its limits, quantiles)
    // are not the limit's, so nothing is reported. As a group fitted alone is refused when its rows do not exceed its
    // parameters, so is this fit when the rows that still carry information do not exceed the limit model's parameters.
    if (limitTried && !limit) {
      const short = limitNeeds && limitNeeds.informative <= limitNeeds.parameters;
      return refuse(FIT, short ? 'too-few-values' : 'not-converged', { ...(short ? { n: limitNeeds.informative, parameters: limitNeeds.parameters } : {}), detail: 'coefficient_has_no_finite_estimate' });
    }
    let searchFailed = false;
    // The limit model, when a coefficient has no finite estimate: censored rows whose survival probability has
    // gone to 1 add nothing any more; the rest are fitted on the working columns that stay independent among them.
    if (notEstimable.length) warnings.push('coefficient_has_no_finite_estimate');
    const linear = (M, row, wq) => { // value, SE and profile of row'beta + scale * wq in a model M (the full fit or the limit model)
      const pm = M.pr.p, sg = Math.exp(M.theta[pm]); let val = sg * wq; for (let j = 0; j < pm; j++) val += row[j] * M.theta[j];
      const grad = M.link.free.map(j => (j === pm ? sg * wq : row[j])); let v = 0; for (let a = 0; a < grad.length; a++) for (let b = 0; b < grad.length; b++) v += grad[a] * M.cov[a][b] * grad[b];
      let k = 0; for (let j = 1; j < pm; j++) if (Math.abs(row[j]) > Math.abs(row[k])) k = j;
      let warm = null;
      const profile = u => { const lk = quantileLink(pm, row, k, wq, u, tauFixed), base = lk.free.map(j => M.theta[j]); const r = maximise(M.pr, lk, warm && warm.length === base.length ? warm : base) || maximise(M.pr, lk, base); if (!r) return null; warm = r.phi; return r.ll; };
      return { value: val, se: Math.sqrt(Math.max(0, v)), profile, usable: Math.abs(row[k]) > 0 && Number.isFinite(val) && Number.isFinite(v) };
    };
    if (limit) coefficients.forEach((c, j) => { // the coefficients that stay estimable, from the limit model
      if (!c.estimable) return;
      const row = limit.rowOf(T[j]), L = row ? linear(limit, row, 0) : null;
      if (!L || !L.usable || !(L.se > 0)) return;
      const lr = lrLimits(L.profile, L.value, L.se, limit.ll, crit, sigma * Math.hypot(...T[j])), z = L.value / L.se;
      if (lr.failed) searchFailed = true;
      Object.assign(c, { coef: L.value, se: L.se, z, p: 2 * dist.normSf(Math.abs(z)), wald: { lower: L.value - zq * L.se, upper: L.value + zq * L.se }, lr: { lower: lr.lower, upper: lr.upper } });
      if (c.timeRatio) c.timeRatio = { value: expOrNull(L.value), lower: expOrNull(lr.lower), upper: expOrNull(lr.upper) };
    });
    let scale;
    if (tauFixed !== null) scale = { value: sigma, fixed: true };
    else if (limit) {
      const pm = limit.pr.p, ti = limit.link.free.indexOf(pm), tauR = limit.theta[pm], sT = Math.sqrt(limit.cov[ti][ti]); let warm = null;
      const prof = v => { const fx = new Map([[pm, v]]), lk = fixedLink(pm + 1, fx), base = lk.free.map(i => limit.theta[i]); const r = maximise(limit.pr, lk, warm && warm.length === base.length ? warm : base) || maximise(limit.pr, lk, base); if (!r) return null; warm = r.phi; return r.ll; };
      const lr = lrLimits(prof, tauR, sT, limit.ll, crit, 1); if (lr.failed) searchFailed = true;
      scale = { value: Math.exp(tauR), fixed: false, logSe: sT, wald: { lower: Math.exp(tauR - zq * sT), upper: Math.exp(tauR + zq * sT) }, lr: { lower: expOrNull(lr.lower), upper: expOrNull(lr.upper) } };
    } else {
      const sT = se[link.free.indexOf(p)], lr = lrLimits(profileTau(), thetaW[p], sT, best.ll, crit, 1); if (lr.failed) searchFailed = true;
      scale = { value: sigma, fixed: false, logSe: sT, wald: { lower: Math.exp(thetaW[p] - zq * sT), upper: Math.exp(thetaW[p] + zq * sT) }, lr: { lower: expOrNull(lr.lower), upper: expOrNull(lr.upper) } };
    }
    if (searchFailed || (searchFailedEarly && !limit)) warnings.push('likelihood_ratio_limit_not_found');
    const out = { ok: true, analysis: FIT, family, n, events, censored: n - events, level, coefficients, notEstimable, scale, logLik: best.ll, logLikNull, lrTest, aic: -2 * best.ll + 2 * nPar, npar: nPar,
      vcov: notEstimable.length ? null : cov, vcovNames: [...dm.names, ...(tauFixed === null ? ['Log(scale)'] : [])], iterations: best.iterations, warnings,
      conventions: { scale: 'y = x\'beta + scale W; for the Weibull, shape = 1 / scale and exp(intercept) is the characteristic life', intervals: 'lr: likelihood-ratio (profile) limits, the ones to report; wald: normal limits, for information', covariance: 'inverse of the observed information, coefficients then ln(scale)', logLik: 'on the scale of the time as measured (as R survreg)', units: 'one row per unit' } };
    if (family === 'weibull' || family === 'exponential') { out.shape = 1 / scale.value; if (p === 1 && j0 === 0) out.characteristicLife = Math.exp(beta[0]); }
    const numbers = [best.ll, sigma, ...beta, ...se, ...cov.flat()];
    if (!numbers.every(Number.isFinite)) return refuse(FIT, 'estimate-not-finite');
    STORE.set(out, { pr, theta: thetaW, covW, T, link, fixed, tauFixed, dm, dmModel, vars, data, ll: best.ll, crit, zq, fam, notEstimable, limit, linear });
    return out;
  }

  function quantile(f, pq, at) {
    const I = f && typeof f === 'object' ? STORE.get(f) : null;
    if (!I) return refuse(QUANT, 'not-a-fit');
    if (!(fin(pq) && pq > 0 && pq < 1)) return refuse(QUANT, 'bad-p');
    const { pr, theta, covW: cov, T, link, tauFixed, dm, dmModel, vars, fam } = I, p = pr.p;
    let x0;
    if (!vars.length) x0 = dm.names.map(() => 1);
    else {
      if (!at || typeof at !== 'object' || Array.isArray(at) || vars.some(v => !(v in at) || isMissing(at[v]))) return refuse(QUANT, 'covariate-values-needed', { covariates: vars });
      const one = { [dmModel.response]: [0] }, factors = {};
      for (const v of vars) {
        if (v in dm.factors) { const lev = dm.factors[v].find(l => String(l) === String(at[v])); if (lev === undefined) return refuse(QUANT, 'unknown-level', { covariate: v, levels: dm.factors[v].map(String) }); one[v] = [lev]; factors[v] = dm.factors[v]; }
        else { if (!fin(at[v])) return refuse(QUANT, 'bad-covariate-value', { covariate: v }); one[v] = [at[v]]; }
      }
      try { x0 = designMatrix({ ...dmModel, factors }, one).X[0]; } catch (e) { return refuse(QUANT, 'bad-covariate-value', { detail: String(e && e.message || e) }); }
      if (x0.length !== p) return refuse(QUANT, 'bad-covariate-value');
    }
    x0 = dm.names.map((_, c) => x0.reduce((a, v, j) => a + v * T[j][c], 0)); // the same row on the working columns
    const w = fam.d === 'extreme' ? Math.log(-Math.log1p(-pq)) : fam.d === 'normal' ? dist.normInv(pq) : Math.log(pq / (1 - pq));
    // With a coefficient that has no finite estimate, the quantile exists only where the limit model can give it
    // (a group that has failures); elsewhere it has no finite estimate either.
    let M = { pr, theta, cov, link, ll: I.ll }, row = x0;
    if (I.notEstimable.length) {
      if (!I.limit) return refuse(QUANT, 'not-converged'); // fit() refuses such a fit; never 'no-finite-estimate' for a quantity that may be finite
      row = I.limit.rowOf(x0);
      if (!row) return refuse(QUANT, 'no-finite-estimate', { coefficients: I.notEstimable });
      M = I.limit;
    }
    const Lq = I.linear(M, row, w), psi = Lq.value, sePsi = Lq.se, sigma = Math.exp(M.theta[M.pr.p]);
    if (!Lq.usable) return refuse(QUANT, 'estimate-not-finite');
    const lr = sePsi > 0 ? lrLimits(Lq.profile, psi, sePsi, M.ll, I.crit, sigma) : { lower: null, upper: null, flat: false, failed: false };
    if (lr.flat) return refuse(QUANT, 'no-finite-estimate', { coefficients: I.notEstimable });
    const back = u => (u === null ? null : fam.log ? expOrNull(u) : u);
    const out = { ok: true, analysis: QUANT, family: f.family, p: pq, at: vars.length ? Object.fromEntries(vars.map(n2 => [n2, at[n2]])) : {}, estimate: back(psi), seLog: fam.log ? sePsi : null, se: fam.log ? Math.exp(psi) * sePsi : sePsi, level: f.level,
      lr: { lower: back(lr.lower), upper: back(lr.upper) }, wald: { lower: back(psi - I.zq * sePsi), upper: back(psi + I.zq * sePsi) }, warnings: lr.failed ? [...new Set([...f.warnings, 'likelihood_ratio_limit_not_found'])] : f.warnings.slice(),
      conventions: { quantile: 'the time by which a share p have failed (B10: p = 0.1)', intervals: 'lr: likelihood-ratio limits, the ones to report; wald: normal limits' + (fam.log ? ' on the log scale' : '') + ', for information' } };
    if (!Number.isFinite(out.estimate) || !Number.isFinite(out.se)) return refuse(QUANT, 'estimate-not-finite');
    return out;
  }

  function plotPositions(times, events) {
    if (!Array.isArray(times) || (events != null && (!Array.isArray(events) || events.length !== times.length))) return refuse(PLOT, 'bad-data');
    if (!times.length) return refuse(PLOT, 'too-few-values');
    if (times.some(isMissing) || (events || []).some(isMissing)) return refuse(PLOT, 'missing-values');
    if (times.some(v => !fin(v))) return refuse(PLOT, 'time-not-numeric');
    if (events && events.some(v => !(v === 0 || v === 1 || v === true || v === false))) return refuse(PLOT, 'event-not-0-or-1');
    if (events && events.some(v => v === 0 || v === false)) return refuse(PLOT, 'censored-positions-not-built');
    const n = times.length, sorted = times.slice().sort((a, b) => a - b), points = [];
    for (let i = 0; i < n;) {
      let j = i; while (j + 1 < n && sorted[j + 1] === sorted[i]) j++;
      let s = 0; for (let k = i; k <= j; k++) s += (k + 1 - 0.3) / (n + 0.4);
      for (let k = i; k <= j; k++) points.push({ time: sorted[i], position: s / (j - i + 1) });
      i = j + 1;
    }
    return { ok: true, analysis: PLOT, role: 'display-only', n, points, conventions: { position: '(i - 0.3) / (n + 0.4), the median-rank approximation; tied times share the mean of their positions', use: 'for the probability plot only; the fit is by maximum likelihood' } };
  }

  return Object.freeze({ fit, quantile, plotPositions, families: Object.keys(FAMILIES) });
}
