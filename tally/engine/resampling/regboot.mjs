// Residual and wild (unclustered) bootstrap for a linear model (catalogue 27.2). Written from:
// Davison and Hinkley (1997) sec. 6.2-6.3, Algorithm 6.1 (resample modified residuals
// r_i = e_i / sqrt(1 - h_i), centred); Wu (1986) Ann Stat 14:1261, Liu (1988) and Mammen (1993)
// Ann Stat 21:255 (wild bootstrap; Mammen's two-point weights); Davidson and Flachaire (2008)
// J Econometrics 146:162 and MacKinnon (2013) "Thirty years of heteroskedasticity-robust inference"
// (Rademacher weights, transformed residuals, studentising with an HC standard error).
// The design X is fixed; y* = X b + e*; each refit is b* = b + A X' e* (A = (X'X)^-1) with refit
// residuals u* = e* - X A X' e*. Nothing is refitted from scratch.
//   regressionBootCore({ X, residuals, coefficients, xtxInv, scheme, R, seed, weights, transform, hc })
//   scheme 'residual': e*_i drawn with replacement from r_i - mean(r); studentised with the classical
//     variance s*^2 A_jj, s*^2 = u*'u* / (n - p).
//   scheme 'wild': e*_i = v_i f(e_i), v Rademacher (+-1, default) or Mammen ((1 - sqrt5)/2 with
//     probability (sqrt5 + 1)/(2 sqrt5), else (1 + sqrt5)/2); f: 'none' (e_i), 'HC2' (default,
//     e_i / sqrt(1 - h_i)) or 'HC3' (e_i / (1 - h_i)); studentised with the HC variance of the refit
//     (hc 'HC0' to 'HC3', default 'HC3', the engine's default, ../lm/robust.mjs):
//     A X' diag(w_i u*_i^2) X A, w = 1, n / (n - p), 1 / (1 - h), 1 / (1 - h)^2.
//   Result per coefficient: estimate, se (classical or HC of the data), bias, bootstrap se,
//   percentile, basic and studentised intervals (bootstrap.mjs rules; BCa is not offered: its
//   jackknife is for independent rows). Replicates kept (t, v) for the caller.
//   createRegressionBootstrap({ lm, dist }).run(fit, options) takes a fit of ../lm/lm.mjs (no case
//   weights, no aliased columns); .wildTest(fit, { param, nullValue, draws, seed }) is the restricted
//   wild bootstrap test of one coefficient with every row its own cluster (wildcluster.mjs: CR1 with
//   N clusters is HC1, so this is the unclustered restricted wild bootstrap with HC1, Rademacher).
// Refusals: leverage-one (a row with h = 1 cannot be transformed or studentised), too-few-rows (n <= p).
import { createRng } from './rng.mjs';
import { createBootstrap } from './bootstrap.mjs';
import { wildClusterCore } from './wildcluster.mjs';

const bad = m => { throw new Error('regression bootstrap: ' + m); };
const SQ5 = Math.sqrt(5), MAMMEN_P = (SQ5 + 1) / (2 * SQ5), MAMMEN_LO = (1 - SQ5) / 2, MAMMEN_HI = (1 + SQ5) / 2;

/** One Mammen weight: E v = 0, E v^2 = 1, E v^3 = 1. */
export const mammen = rng => (rng.uniform() < MAMMEN_P ? MAMMEN_LO : MAMMEN_HI);

export function prepare({ X, residuals, coefficients, xtxInv }) {
  const n = X.length, p = coefficients.length;
  if (n <= p) bad('more rows than coefficients are needed');
  const A = xtxInv, h = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let a = 0; a < p; a++) { let r = 0; for (let b = 0; b < p; b++) r += A[a][b] * X[i][b]; s += X[i][a] * r; } h[i] = s; }
  // AX[a][i] = (A X')_{a i}
  const AX = Array.from({ length: p }, (_, a) => Float64Array.from({ length: n }, (_, i) => { let s = 0; for (let b = 0; b < p; b++) s += A[a][b] * X[i][b]; return s; }));
  return { X, e: Float64Array.from(residuals), b: Float64Array.from(coefficients), A, h, AX, n, p };
}

/** One refit from e*: { delta (b* - b), u (refit residuals) }. */
export function refit(ctx, eStar) {
  const { X, AX, n, p } = ctx, delta = new Float64Array(p), u = Float64Array.from(eStar);
  for (let a = 0; a < p; a++) { let s = 0; for (let i = 0; i < n; i++) s += AX[a][i] * eStar[i]; delta[a] = s; }
  for (let i = 0; i < n; i++) { let s = 0; for (let a = 0; a < p; a++) s += X[i][a] * delta[a]; u[i] -= s; }
  return { delta, u };
}

/** HC variance diagonal of a fit with residuals u (types HC0 to HC3). */
export function hcDiag(ctx, u, type) {
  const { AX, h, n, p } = ctx, out = new Float64Array(p);
  const w = i => (type === 'HC0' ? 1 : type === 'HC1' ? n / (n - p) : type === 'HC2' ? 1 / (1 - h[i]) : 1 / ((1 - h[i]) * (1 - h[i])));
  for (let a = 0; a < p; a++) { let s = 0; for (let i = 0; i < n; i++) s += AX[a][i] * AX[a][i] * w(i) * u[i] * u[i]; out[a] = s; }
  return out;
}

export function regressionBootCore(input, { dist } = {}) {
  const scheme = input.scheme ?? 'wild', R = input.R ?? 9999, seed = input.seed ?? 1, level = input.level ?? 0.95;
  const weights = input.weights ?? 'rademacher', transform = input.transform ?? 'HC2', hc = input.hc ?? 'HC3';
  if (!['residual', 'wild'].includes(scheme)) bad('scheme must be "residual" or "wild"');
  if (!['rademacher', 'mammen'].includes(weights)) bad('weights must be "rademacher" or "mammen"');
  if (!['none', 'HC2', 'HC3'].includes(transform)) bad('transform must be "none", "HC2" or "HC3"');
  if (!['HC0', 'HC1', 'HC2', 'HC3'].includes(hc)) bad('hc must be HC0 to HC3');
  if (!Number.isInteger(R) || R < 2) bad('R must be a whole number of at least 2');
  const ctx = prepare(input), { n, p, e, h, b, A } = ctx;
  const base = { scheme, R, seed, level, n, p };
  if (h.some(v => 1 - v <= 1e-10)) return { ...base, reason: 'leverage-one' };
  const rng = createRng(seed);
  const boot = createBootstrap({ dist });
  const t = Array.from({ length: p }, () => new Float64Array(R)), v = Array.from({ length: p }, () => new Float64Array(R));
  const eStar = new Float64Array(n);
  let v0, pool, f;
  if (scheme === 'residual') {
    const r = Array.from(e, (x, i) => x / Math.sqrt(1 - h[i])), m = r.reduce((s, x) => s + x, 0) / n;
    pool = Float64Array.from(r, x => x - m);
    const s2 = e.reduce((s, x) => s + x * x, 0) / (n - p);
    v0 = A.map((row, j) => s2 * row[j]);
  } else {
    f = Float64Array.from(e, (x, i) => (transform === 'none' ? x : transform === 'HC2' ? x / Math.sqrt(1 - h[i]) : x / (1 - h[i])));
    v0 = Array.from(hcDiag(ctx, e, hc));
  }
  for (let k = 0; k < R; k++) {
    if (scheme === 'residual') for (let i = 0; i < n; i++) eStar[i] = pool[rng.below(n)];
    else if (weights === 'rademacher') for (let i = 0; i < n; i++) eStar[i] = (rng.below(2) ? 1 : -1) * f[i];
    else for (let i = 0; i < n; i++) eStar[i] = mammen(rng) * f[i];
    const { delta, u } = refit(ctx, eStar);
    let vv;
    if (scheme === 'residual') { let s = 0; for (let i = 0; i < n; i++) s += u[i] * u[i]; vv = A.map((row, j) => (s / (n - p)) * row[j]); } else vv = hcDiag(ctx, u, hc);
    for (let j = 0; j < p; j++) { t[j][k] = b[j] + delta[j]; v[j][k] = vv[j]; }
  }
  const bs = boot.fromReplicates({ t0: Array.from(b), t, v0, v });
  const iv = boot.intervals(bs, { level, types: ['percentile', 'basic', 'studentised'] });
  return {
    ...base, generator: rng.generator, weights: scheme === 'wild' ? weights : null, transform: scheme === 'wild' ? transform : null,
    hc: scheme === 'wild' ? hc : 'classical', reason: null,
    coefficients: iv.map((x, j) => ({ estimate: b[j], se: Math.sqrt(v0[j]), bias: x.bias, bootSe: x.se, percentile: x.percentile, basic: x.basic, studentised: x.studentised })),
    replicates: { t, v },
  };
}

export function createRegressionBootstrap({ lm, dist } = {}) {
  if (!lm || typeof lm.designMatrix !== 'function') bad('lm (from createLm) is needed');
  const parts = fit => {
    if (!fit || !fit.model) bad('a fit from lm.fit is needed');
    if (fit.weights) bad('case weights are not supported');
    if (fit.aliased && fit.aliased.length) bad('the model has aliased columns; remove them first');
    return { X: lm.designMatrix(fit.model, fit.data).X, residuals: fit.residuals, coefficients: fit.coefficients, xtxInv: fit.unscaledCov };
  };
  function run(fit, options = {}) {
    const out = regressionBootCore({ ...parts(fit), ...options }, { dist });
    if (out.coefficients) out.coefficients.forEach((c, j) => { c.name = fit.names[j]; });
    return out;
  }
  function wildTest(fit, options = {}) {
    const P = parts(fit), K = P.coefficients.length;
    const j = typeof options.param === 'string' ? fit.names.indexOf(options.param) : options.param;
    if (!Number.isInteger(j) || j < 0 || j >= K) bad('param must be a coefficient name or position');
    const groups = P.X.map((_, i) => [i]);
    return wildClusterCore({ ...P, groups, c: P.coefficients.map((_, i) => (i === j ? 1 : 0)), nullValue: options.nullValue, weights: options.weights ?? 'rademacher', draws: options.draws ?? 9999, seed: options.seed, level: options.level });
  }
  return { run, wildTest };
}
