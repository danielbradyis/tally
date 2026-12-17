// Simulated data generators, catalogue 26.5, part (b): correlated outcomes (26 Nov 2026). MIT, Copyright (c) 2026
// Daniel Brady. Clean-room, written from the published methods named below; tested in test/generatecorrelated.test.mjs
// against NumPy and SciPy (docs/jobs/generators/refs_correlated.py). For planning and simulation only.
//
//   const C = await load();             // or createGenerateCorrelated({ dist }) with the loaded distributions module
//   C.generateCorrelated({ variables: [{ name, mean, sd }], correlation, n, seed })       multivariate normal
//   C.generateCorrelatedBinary({ variables: [{ name, p }], correlation, n, seed })        correlated yes/no outcomes
//   C.binormalCdf(h, k, r)              P(Z1 <= h, Z2 <= k) of two standard normals with correlation r
//   C.latentCorrelation(p1, p2, r)      the normal correlation that gives two yes/no outcomes the correlation r
//
// generateCorrelated: x = mean + sd (L z), L the lower Cholesky factor of the correlation matrix (L L' = R), z
//   independent standard normals (Gentle 2003, Random Number Generation and Monte Carlo Methods, 2nd ed., section
//   5.3.1). The matrix must be symmetric with 1 on the diagonal and positive definite (every Cholesky pivot above
//   1e-10); a matrix that is not is refused, never repaired.
// generateCorrelatedBinary: Emrich and Piedmonte 1991 (Am Stat 45:302), the method of the R package bindata
//   (Leisch, Weingessel and Hornik 1998): outcome j is 1 when a standard normal Z_j falls at or below
//   z_j = inverse normal CDF of p_j; for every pair the normal correlation d_ij solves
//     Phi2(z_i, z_j; d_ij) = p_i p_j + r_ij sqrt(p_i (1 - p_i) p_j (1 - p_j)),
//   so the outcomes have exactly the proportions p and the correlations r. Two yes/no outcomes cannot have every
//   correlation: P(both 1) must lie strictly between max(0, p_i + p_j - 1) and min(p_i, p_j); outside that the pair is
//   refused with the range that is possible. The matrix of d_ij must be positive definite, else the request is
//   refused (the known limit of the method). Phi2 is Plackett's (1954, Biometrika 41:351) identity
//     Phi2(h, k; r) = Phi(h) Phi(k) + (1 / 2 pi) integral from 0 to asin r of exp(-(h^2 + k^2 - 2 h k sin t) / (2 cos^2 t)) dt
//   by Gauss-Legendre quadrature (8 panels of 32 points), within 1e-13 of SciPy; d is found by bisection with Newton
//   steps (the derivative of Phi2 in r is the bivariate normal density).
//
// Method of drawing: inversion, as generate.mjs: z = inverse normal CDF of one 53-bit uniform of rng.mjs (u = 0 is
// taken as 2^-54). Variable j (from 0) uses stream 1000 + j (normal) or 1100 + j (yes/no), row by row, and L is
// lower triangular, so a variable added at the end never changes the earlier ones and the same seed gives the same
// values in every engine. Every generator of 26.5 has its own block of streams (generate and generateGroups 0 upward,
// correlated 1000, yes/no 1100, survival 2000, repeated 4000, nested 6000; generatestreams.mjs), so one seed used in two generators
// gives unrelated values (review 26 Nov 2026, finding 8); generate() called with a stream of 1000 or more can meet them.
// The experimental unit is the row: n rows are n independent units, each with one value of every variable.
// Refusals { ok: false, analysis, reason }; nothing here throws on bad input or returns NaN or Infinity.
import { load as loadDist } from '../distributions/module/tally_dist.mjs';
import { GENERATOR } from './rng.mjs';
import { streamWalker, STREAM_BASE_CORRELATED, STREAM_BASE_BINARY } from './generatestreams.mjs';
export { STREAM_BASE_CORRELATED, STREAM_BASE_BINARY };

const N_MAX = 1000000, VARS_MAX = 50, U_MIN = 2 ** -54, TWO32 = 4294967296, PIVOT_MIN = 1e-10, SYM_TOL = 1e-12;
const CONVENTIONS = Object.freeze({
  method: 'inverse normal CDF of one seeded uniform per value, then the Cholesky factor of the correlation matrix',
  unit: 'one row per experimental unit, one value of every variable in a row',
  binary: 'Emrich and Piedmonte 1991: normal values cut at the inverse normal CDF of each proportion',
  sameEverywhere: 'the same seed gives the same values in every engine',
  streams: 'normal outcomes use streams 1000 upward and yes/no outcomes 1100 upward of the seed, apart from every other generator, so one seed used in two generators gives unrelated values; generate called with a stream of 1000 or more can meet them',
  use: 'for planning and simulation only',
  limits: 'at most 50 variables and 1,000,000 values; the correlation matrix must be positive definite; a pair of yes/no outcomes only within its possible range of correlation',
});
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const label = v => {
  if (isNum(v)) return String(v);
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFC').replace(/[​-‍⁠﻿­]/g, '').replace(/\s+/g, ' ').trim();
  return t === '' ? null : t;
};
const seedOk = s => Number.isInteger(s) && s >= 0 && s < TWO32;

// Gauss-Legendre nodes and weights on [-1, 1] by Newton's method on the Legendre polynomial (Press et al. 2007,
// Numerical Recipes 3rd ed., section 4.6, written from the recurrence).
function gaussLegendre(n) {
  const x = new Array(n), w = new Array(n);
  for (let i = 0; i < (n + 1) >> 1; i++) {
    let t = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), dp = 1;
    for (let it = 0; it < 100; it++) {
      let p0 = 1, p1 = t;
      for (let k = 2; k <= n; k++) { const p2 = ((2 * k - 1) * t * p1 - (k - 1) * p0) / k; p0 = p1; p1 = p2; }
      dp = n * (t * p1 - p0) / (t * t - 1);
      const step = p1 / dp; t -= step;
      if (Math.abs(step) < 1e-16) break;
    }
    x[i] = -t; x[n - 1 - i] = t; w[i] = w[n - 1 - i] = 2 / ((1 - t * t) * dp * dp);
  }
  return { x, w };
}
const GL = gaussLegendre(32), PANELS = 8;

// lower Cholesky factor of a symmetric matrix, or null when a pivot is at or below PIVOT_MIN
function cholesky(R) {
  const p = R.length, L = Array.from({ length: p }, () => new Array(p).fill(0));
  for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) {
    let s = R[i][j];
    for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
    if (i === j) { if (!(s > PIVOT_MIN)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
  }
  return L;
}

export function createGenerateCorrelated({ dist }) {
  const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
  const fail = (reason, extra = {}) => ({ ok: false, reason, ...extra });

  // P(Z1 <= h, Z2 <= k), correlation r, by Plackett's identity; null on bad input
  function binormalCdf(h, k, r) {
    if (!isNum(h) || !isNum(k) || !isNum(r) || Math.abs(r) > 1) return null;
    if (r === 1) return dist.norm_cdf(Math.min(h, k));
    if (r === -1) return Math.max(0, dist.norm_cdf(h) + dist.norm_cdf(k) - 1);
    const a = Math.asin(r), hk = h * k, hh = (h * h + k * k) / 2;
    // Near r = 1 or -1 the integral from 0 to asin(r) has a sharp peak at its end that the fixed panels miss, so the
    // short remaining stretch is integrated instead and taken from the value at r = +-1: there the integrand
    // exp(-(hh - hk sin t) / cos^2 t) falls smoothly to its limit (0, or exp(-h^2 / 4) when h = +-k).
    if (Math.abs(r) > 0.7) {
      // u = distance from the end (pi/2 for r > 0, -pi/2 for r < 0): sin t = +-cos u, cos^2 t = sin^2 u, and
      // hh -+ hk cos u = (h -+ k)^2 / 2 +- 2 hk sin^2(u / 2), with nothing subtracted near the end
      const sg = r > 0 ? 1 : -1, uMax = Math.acos(Math.abs(r)), w = uMax / PANELS, d2 = (h - sg * k) * (h - sg * k) / 2;
      let tail = 0;
      for (let pnl = 0; pnl < PANELS; pnl++) {
        const mid = (pnl + 0.5) * w, half = w / 2;
        for (let i = 0; i < GL.x.length; i++) {
          const u = mid + half * GL.x[i], su = Math.sin(u), sh = Math.sin(u / 2);
          const e = Math.exp(-(d2 + sg * 2 * hk * sh * sh) / (su * su));
          if (Number.isFinite(e)) tail += GL.w[i] * half * e;
        }
      }
      const edge = r > 0 ? dist.norm_cdf(Math.min(h, k)) : Math.max(0, dist.norm_cdf(h) + dist.norm_cdf(k) - 1);
      return Math.min(1, Math.max(0, edge - sg * tail / (2 * Math.PI)));
    }
    const width = a / PANELS;
    let sum = 0;
    for (let pnl = 0; pnl < PANELS; pnl++) {
      const mid = (pnl + 0.5) * width, half = width / 2;
      for (let i = 0; i < GL.x.length; i++) { const t = mid + half * GL.x[i], c = Math.cos(t); sum += GL.w[i] * half * Math.exp(-(hh - hk * Math.sin(t)) / (c * c)); }
    }
    return Math.min(1, Math.max(0, dist.norm_cdf(h) * dist.norm_cdf(k) + sum / (2 * Math.PI)));
  }
  const density = (h, k, r) => Math.exp(-(h * h - 2 * r * h * k + k * k) / (2 * (1 - r * r))) / (2 * Math.PI * Math.sqrt(1 - r * r));

  // The normal correlation d with Phi2(z1, z2; d) = p1 p2 + r sqrt(p1 q1 p2 q2), and the range of r that is possible.
  function latentCorrelation(p1, p2, r) {
    if (![p1, p2].every(v => isNum(v) && v > 0 && v < 1) || !isNum(r) || Math.abs(r) > 1) return fail('bad_parameters');
    const s = Math.sqrt(p1 * (1 - p1) * p2 * (1 - p2)), lo = (Math.max(0, p1 + p2 - 1) - p1 * p2) / s, hi = (Math.min(p1, p2) - p1 * p2) / s;
    const target = p1 * p2 + r * s;
    if (!(r > lo + 1e-12 && r < hi - 1e-12)) return fail('correlation_outside_possible_range', { detail: { possible: [lo, hi] } });
    const h = dist.norm_quantile(p1), k = dist.norm_quantile(p2);
    if (r === 0) return { ok: true, latent: 0, joint: target, possible: [lo, hi] };
    let a = -1, b = 1, d = Math.max(-0.99, Math.min(0.99, r));   // Phi2 rises with d from the lower to the upper bound
    for (let it = 0; it < 200; it++) {
      const f = binormalCdf(h, k, d) - target;
      if (f > 0) b = d; else a = d;
      if (b - a < 1e-15 || f === 0) break;
      const next = d - f / density(h, k, d);
      d = isNum(next) && next > a && next < b ? next : (a + b) / 2;
    }
    if (!isNum(d) || !(Math.abs(d) < 1)) return fail('correlation_outside_possible_range', { detail: { possible: [lo, hi] } });
    return { ok: true, latent: d, joint: target, possible: [lo, hi] };
  }

  // names, the matrix and n, common to both generators
  function shape(A, input, checkVariable) {
    if (!input || typeof input !== 'object') return refuse(A, 'input_missing');
    const { variables, correlation, n, seed } = input;
    if (!Array.isArray(variables) || variables.length < 2) return refuse(A, 'variables_missing', { detail: 'at least two variables' });
    if (variables.length > VARS_MAX) return refuse(A, 'too_many_variables', { detail: { allowed: VARS_MAX } });
    const p = variables.length, names = [];
    for (const v of variables) {
      if (!v || typeof v !== 'object') return refuse(A, 'bad_variable');
      const name = label(v.name);
      if (name === null) return refuse(A, 'variable_without_name');
      if (names.includes(name)) return refuse(A, 'variable_named_twice', { detail: { variable: name } });
      const bad = checkVariable(v, name); if (bad) return bad;
      names.push(name);
    }
    if (!Array.isArray(correlation) || correlation.length !== p || !correlation.every(row => Array.isArray(row) && row.length === p)) return refuse(A, 'correlation_matrix_wrong_size', { detail: { size: p } });
    const R = Array.from({ length: p }, () => new Array(p));
    for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) {
      const a = correlation[i][j], b = correlation[j][i], at = { variables: [names[j], names[i]] };
      if (!isNum(a) || !isNum(b) || Math.abs(a) > 1 || Math.abs(b) > 1) return refuse(A, 'bad_correlation', { detail: at });
      if (Math.abs(a - b) > SYM_TOL) return refuse(A, 'correlation_matrix_not_symmetric', { detail: at });
      if (i === j && Math.abs(a - 1) > SYM_TOL) return refuse(A, 'correlation_diagonal_not_1', { detail: { variable: names[i] } });
      R[i][j] = R[j][i] = i === j ? 1 : (a + b) / 2;
    }
    if (!Number.isInteger(n) || n < 1 || n * p > N_MAX) return refuse(A, 'bad_n', { detail: { allowed: [1, Math.floor(N_MAX / p)] } });
    if (!seedOk(seed)) return refuse(A, 'bad_seed');
    return { ok: true, p, names, R, n, seed };
  }
  // n rows of correlated standard normals, variable j on stream base + j: rows[j][i]
  function draw(L, n, seed, base) {
    const p = L.length, z = [], nextStream = streamWalker(seed, base);
    for (let j = 0; j < p; j++) {
      const rng = nextStream(), col = new Array(n);
      for (let i = 0; i < n; i++) { const u = rng.uniform(); col[i] = dist.norm_quantile(u > 0 ? u : U_MIN); }
      z.push(col);
    }
    return z.map((_, j) => { const col = new Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k <= j; k++) s += L[j][k] * z[k][i]; col[i] = s; } return col; });
  }

  function generateCorrelated(input) {
    const A = 'generate_correlated';
    const s = shape(A, input, (v, name) => (isNum(v.mean) && isNum(v.sd) && v.sd > 0 ? null : refuse(A, 'bad_parameters', { detail: { variable: name } })));
    if (!s.ok) return s;
    const L = cholesky(s.R);
    if (!L) return refuse(A, 'correlation_not_positive_definite');
    const means = input.variables.map(v => v.mean), sds = input.variables.map(v => v.sd), x = draw(L, s.n, s.seed, STREAM_BASE_CORRELATED), columns = {};
    for (let j = 0; j < s.p; j++) { const col = x[j]; for (let i = 0; i < s.n; i++) col[i] = means[j] + sds[j] * col[i]; if (!col.every(isNum)) return refuse(A, 'value_out_of_range'); columns[s.names[j]] = col; }
    const covariance = s.R.map((row, i) => row.map((r, j) => r * sds[i] * sds[j]));
    if (!covariance.every(row => row.every(isNum))) return refuse(A, 'value_out_of_range');
    return { ok: true, analysis: A, n: s.n, seed: s.seed, generator: GENERATOR, method: 'inverse_cdf_cholesky', variables: s.names,
      expected: { means, sds, correlation: s.R, covariance }, cholesky: L, unit: 'one_row_per_experimental_unit', columns, conventions: CONVENTIONS };
  }

  function generateCorrelatedBinary(input) {
    const A = 'generate_correlated_binary';
    const s = shape(A, input, (v, name) => (isNum(v.p) && v.p > 0 && v.p < 1 ? null : refuse(A, 'bad_parameters', { detail: { variable: name, allowed: 'p above 0 and below 1' } })));
    if (!s.ok) return s;
    const ps = input.variables.map(v => v.p), p = s.p;
    const latent = Array.from({ length: p }, (_, i) => { const row = new Array(p).fill(0); row[i] = 1; return row; }), joint = latent.map((row, i) => row.map((_, j) => (i === j ? ps[i] : 0)));
    for (let i = 0; i < p; i++) for (let j = 0; j < i; j++) {
      const r = latentCorrelation(ps[i], ps[j], s.R[i][j]);
      if (!r.ok) return refuse(A, r.reason, { detail: { variables: [s.names[j], s.names[i]], ...(r.detail || {}) } });
      latent[i][j] = latent[j][i] = r.latent; joint[i][j] = joint[j][i] = r.joint;
    }
    const L = cholesky(latent);
    if (!L) return refuse(A, 'latent_correlation_not_positive_definite', { detail: 'these proportions and correlations cannot be made by cutting normal values (Emrich and Piedmonte 1991)' });
    const thresholds = ps.map(v => dist.norm_quantile(v)), x = draw(L, s.n, s.seed, STREAM_BASE_BINARY), columns = {};
    for (let j = 0; j < p; j++) { const col = x[j]; for (let i = 0; i < s.n; i++) col[i] = col[i] <= thresholds[j] ? 1 : 0; columns[s.names[j]] = col; }
    return { ok: true, analysis: A, n: s.n, seed: s.seed, generator: GENERATOR, method: 'emrich_piedmonte_1991', variables: s.names,
      expected: { p: ps, correlation: s.R, bothOne: joint }, latentCorrelation: latent, thresholds, unit: 'one_row_per_experimental_unit', columns, conventions: CONVENTIONS };
  }

  // an input object that throws when it is read (a getter, a proxy) is a refusal like any other bad input
  const safe = (f, onThrow) => (...args) => { try { return f(...args); } catch { return onThrow(); } };
  return { generateCorrelated: safe(generateCorrelated, () => refuse('generate_correlated', 'bad_input')), generateCorrelatedBinary: safe(generateCorrelatedBinary, () => refuse('generate_correlated_binary', 'bad_input')),
    binormalCdf: safe(binormalCdf, () => null), latentCorrelation: safe(latentCorrelation, () => fail('bad_input')) };
}

let cached = null;
export function load() {
  if (!cached) cached = loadDist().then(dist => createGenerateCorrelated({ dist }));
  return cached;
}
