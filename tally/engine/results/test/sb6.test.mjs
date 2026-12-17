// Statistics batch 6 (8 Dec 2026): log-linear models (8.26), LOWESS and natural cubic regression splines (8.22), mediation
// (8.23), quantile regression (8.16), beta regression (8.14). References: refs-sb6.json, made by make_refs_sb6.py (NumPy 2.5, SciPy 1.18.1, statsmodels
// 0.15.0). Tolerances: log-linear G2, X2, P and fitted counts 1e-8 relative (two IRLS fits to 1e-10 to 1e-13); LOWESS and splines
// 1e-10; mediation paths and SEs 1e-10, the bootstrap refit from given indices 1e-10, the seeded interval within 0.15 bootstrap
// SE of a NumPy bootstrap of 20000 (different generators: Monte Carlo SD of each end about 0.03 SE); quantile regression estimate
// and objective 1e-8 (exact vertex both sides), kernel SEs 1e-8, statsmodels QuantReg (iterative) 1e-5;
// beta regression estimates and log-likelihood 1e-9 (statsmodels Newton to a score of 1e-13), expected-information SEs 1e-9.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { bootIndirect } from '../mediation.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb6.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearAll = (got, want, tol, what) => { assert.equal(got.length, want.length, what + ' length'); want.forEach((w, i) => near(got[i], w, tol, `${what} ${i}`)); };
const A = await load();

test('8.26 log-linear models: G2, X2, df, P, fitted counts and the nested likelihood-ratio test equal statsmodels GLM Poisson', () => {
  for (const r of REF.loglin) {
    const g = A.log_linear({ table: r.table, names: r.names }, { model: r.model, ...(r.compare ? { compare: r.compare } : {}) });
    assert.equal(g.ok, true, JSON.stringify(g).slice(0, 200));
    near(g.model.g2, r.fit.g2, 1e-8, 'G2'); near(g.model.x2, r.fit.x2, 1e-8, 'X2'); assert.equal(g.model.df, r.fit.df);
    near(g.model.pG2, r.fit.p, 1e-8, 'P'); near(g.model.pX2, r.fit.pX2, 1e-8, 'P X2'); near(g.model.logLik, r.fit.llf, 1e-8, 'llf'); near(g.model.aic, r.fit.aic, 1e-8, 'aic');
    nearAll(g.table.map(c => c.expected), r.fit.fitted, 1e-8, 'fitted');
    if (r.compare) { near(g.comparison.g2, r.lr.g2, 1e-8, 'LR'); assert.equal(g.comparison.df, r.lr.df); near(g.comparison.p, r.lr.p, 1e-8, 'LR P'); near(g.comparison.compare.g2, r.cfit.g2, 1e-8, 'G2 compare'); }
  }
  // long form gives the same as the table
  const r = REF.loglin[1], f = { X: [], Y: [], Z: [] }, counts = [];
  r.table.forEach((a, i) => a.forEach((b, j) => b.forEach((v, k) => { f.X.push('x' + i); f.Y.push('y' + j); f.Z.push(k); counts.push(v); })));
  const h = A.log_linear({ factors: f, counts }, { model: r.model });
  near(h.model.g2, r.fit.g2, 1e-8, 'long G2');
  assert.equal(A.log_linear({ table: [[1, 2], [3]] }).reason, 'table_not_rectangular');
  assert.equal(A.log_linear({ table: [[1, 2], [3, 4]] }, { model: ['A:Q'] }).reason, 'unknown_factor');
  assert.equal(A.log_linear({ table: [[0, 0], [3, 4]] }, { model: ['A', 'B'] }).reason, 'estimate_at_boundary');
  assert.equal(A.log_linear({ factors: { __proto__: null, a: ['x', 'y'] } }).reason, 'too_few_factors');
  assert.equal(A.log_linear({ table: [[[1, 2], [3, 4]], [[5, 6], [7, 8]]] }, { model: ['A:B'], compare: ['A:C'] }).reason, 'not_nested');
  assert.equal(A.log_linear({ table: [[1, 2], [3, 4]] }, { modl: ['A'] }).reason, 'option_not_taken');
  assert.equal(A.log_linear({ table: [[1, 2], [3, 4]], names: ['__proto__', 'B'] }).reason, 'bad_factor_name');
  const big = Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => Array.from({ length: 4 }, () => [3, 4, 5, 6, 7])));
  assert.equal(A.log_linear({ table: big }, { model: ['A:B:C', 'D'] }).reason, 'too_large');
});

test('8.22 LOWESS equals statsmodels lowess (delta 0) except where every x in a window is tied (the tied mean, as R clowess); natural cubic regression spline equals a SciPy natural-spline basis fit', () => {
  for (const r of REF.lowess) {
    const g = A.lowess({ x: r.x, y: r.y }, { frac: r.frac, it: r.it });
    assert.equal(g.ok, true); nearAll(g.x, r.sx, 0, 'x'); nearAll(g.smoothed, r.sy, 1e-10, `lowess frac ${r.frac} it ${r.it}`);
  }
  for (const r of REF.spline) {
    const g = A.natural_spline({ x: r.x, y: r.y }, r.K ? { df: r.K } : { knots: r.knots });
    assert.equal(g.ok, true); nearAll(g.knots, r.knots, 1e-12, 'knots'); nearAll(g.fitted, r.fitted, 1e-10, 'fitted'); near(g.rss, r.rss, 1e-10, 'rss'); nearAll(g.curve.y, r.grid, 1e-10, 'curve');
  }
  assert.equal(A.lowess({ x: [1, 2, 3], y: [1, 2, 3] }, { frac: 0.2 }).reason, 'span_too_small');
  assert.equal(A.lowess({ x: [1, 2, 3], y: [1, 2, 3] }, { it: 1.5 }).reason, 'bad_it');
  assert.equal(A.lowess({ x: [1, 1, 1], y: [1, 2, 3] }).reason, 'no_spread_x');
  assert.equal(A.natural_spline({ x: [1, 1, 1, 1, 2, 3], y: [1, 2, 3, 4, 5, 6] }, { df: 4 }).reason, 'knots_not_distinct');
  assert.equal(A.lowess({ x: new Array(20000).fill(0).map((_, i) => i), y: new Array(20000).fill(1) }, { frac: 1 }).reason, 'too_large');
});

test('8.23 mediation: paths and SEs equal statsmodels OLS; the bootstrap refit equals NumPy on the same resamples; the seeded interval agrees with a NumPy bootstrap', () => {
  for (const r of REF.mediation) {
    const covariates = Object.fromEntries(r.cov.map((c, i) => ['c' + i, c]));
    const g = A.mediation({ x: r.x, m: r.m, y: r.y, covariates }, { seed: 20261208, B: 20000 });
    assert.equal(g.ok, true, JSON.stringify(g).slice(0, 200));
    near(g.a.estimate, r.a, 1e-10, 'a'); near(g.a.se, r.sa, 1e-10, 'se a'); near(g.a.p, r.pa, 1e-9, 'p a');
    near(g.b.estimate, r.b, 1e-10, 'b'); near(g.b.se, r.sb, 1e-10, 'se b'); near(g.b.p, r.pb, 1e-9, 'p b');
    near(g.direct.estimate, r.direct, 1e-10, "c'"); near(g.direct.se, r.sdirect, 1e-10, "se c'"); near(g.total.estimate, r.total, 1e-10, 'c'); near(g.total.se, r.stotal, 1e-10, 'se c');
    near(g.indirect.estimate, r.a * r.b, 1e-10, 'ab'); near(g.sobel.se, r.sobelSe, 1e-10, 'Sobel se');
    nearAll(bootIndirect({ x: r.x, m: r.m, y: r.y, covariates: r.cov }, r.indices), r.boot, 1e-10, 'boot ab');
    g.indirect.interval.forEach((v, i) => assert.ok(Math.abs(v - r.ci[i]) < 0.15 * r.bootSe, `interval end ${i}: ${v} vs ${r.ci[i]}`));
    assert.ok(Math.abs(g.indirect.bootstrapSe - r.bootSe) < 0.05 * r.bootSe, 'bootstrap SE');
    assert.deepEqual(A.mediation({ x: r.x, m: r.m, y: r.y }, { seed: 5, B: 500 }).indirect, A.mediation({ x: r.x, m: r.m, y: r.y }, { seed: 5, B: 500 }).indirect);
    assert.ok(g.warnings.includes('mediator_not_randomised'));
  }
  const r = REF.mediation[0];
  assert.equal(A.mediation({ x: r.x, m: r.m, y: r.y }).reason, 'seed_needed');
  assert.equal(A.mediation({ x: r.x, m: r.m, y: r.y }, { seed: -1 }).reason, 'bad_seed');
  assert.equal(A.mediation({ x: r.x, m: r.m, y: r.y }, { seed: 2 ** 32 }).reason, 'bad_seed');
  assert.equal(A.mediation({ x: r.x, m: r.m, y: r.y }, { seed: 1, B: 50 }).reason, 'bad_b');
  assert.equal(A.mediation({ x: r.x, m: r.m, y: r.y, covariates: JSON.parse('{"__proto__": [1]}') }, { seed: 1 }).reason, 'bad_covariate_name');
  assert.equal(A.mediation({ x: r.x.map(() => 1), m: r.m, y: r.y }, { seed: 1 }).reason, 'no_spread');
  const n = 5000, big = Array.from({ length: n }, (_, i) => i % 7);
  assert.equal(A.mediation({ x: big, m: big, y: big }, { seed: 1, B: 100000 }).reason, 'too_large');
});

test('8.16 quantile regression: the exact solution equals SciPy linprog (HiGHS); Powell kernel SEs equal the NumPy sandwich', () => {
  for (const r of REF.quantreg) {
    const g = A.quantile_regression({ y: r.y, x: Object.fromEntries(r.X.map((c, i) => ['x' + i, c])) }, { tau: r.tau });
    assert.equal(g.ok, true, JSON.stringify(g).slice(0, 200)); assert.equal(g.unique, true);
    near(g.objective, r.objective, 1e-8, 'objective');
    nearAll(g.coefficients.map(c => c.estimate), r.beta, 1e-8, `beta tau ${r.tau}`);
    nearAll(g.coefficients.map(c => c.estimate), r.smBeta, 1e-5, 'statsmodels QuantReg');
    near(g.bandwidth, r.bandwidth, 1e-8, 'bandwidth');
    nearAll(g.coefficients.map(c => c.se), r.se, 1e-8, 'se'); nearAll(g.coefficients.map(c => c.p), r.p, 1e-8, 'p');
    nearAll(g.coefficients.map(c => c.interval[0]), r.ci[0], 1e-8, 'lower'); nearAll(g.coefficients.map(c => c.interval[1]), r.ci[1], 1e-8, 'upper');
  }
  for (const r of REF.quantregTies) {   // degenerate: the objective is the check (the minimiser may be a set)
    const g = A.quantile_regression({ y: r.y, x: Object.fromEntries(r.X.map((c, i) => ['x' + i, c])) }, { tau: r.tau });
    assert.equal(g.ok, true); near(g.objective, r.objective, 1e-8, `objective ties tau ${r.tau}`);
  }
  assert.equal(A.quantile_regression({ y: [1, 2, 3, 4, 5], x: [1, 2, 3, 4, 5] }, { tau: 1 }).reason, 'bad_tau');
  const flat = A.quantile_regression({ y: [1, 1, 1, 1, 1, 1], x: [1, 2, 3, 4, 5, 6] });   // every residual 0: degenerate everywhere
  assert.equal(flat.ok, true); near(flat.objective, 0, 1e-12, 'flat objective'); assert.equal(flat.seReason, 'no_spread_in_residuals');
  assert.equal(A.quantile_regression({ y: [1, 2, 3, 4, 5], x: { a: [1, 2, 3, 4, 5], b: [2, 4, 6, 8, 10] } }).reason, 'rank_deficient');
  assert.equal(A.quantile_regression({ y: [1, 2, 3, 4, 5], x: JSON.parse('{"__proto__": [1, 2, 3, 4, 5]}') }).reason, 'bad_column_name');
  assert.equal(A.quantile_regression({ y: new Array(300000).fill(1), x: new Array(300000).fill(2) }).reason, 'too_large');
});

test('8.14 beta regression: estimates and log-likelihood equal statsmodels BetaModel; SEs equal the expected information in NumPy', () => {
  for (const r of REF.betareg) {
    const g = A.beta_regression({ y: r.y, x: Object.fromEntries(r.X.map((c, i) => ['x' + i, c])) });
    assert.equal(g.ok, true, JSON.stringify(g).slice(0, 200));
    nearAll(g.coefficients.map(c => c.estimate), r.beta, 1e-9, 'beta'); near(g.precision.phi, r.phi, 1e-9, 'phi'); near(g.logLik, r.llf, 1e-9, 'llf');
    nearAll(g.coefficients.map(c => c.se), r.se, 1e-9, 'se'); near(g.precision.se, r.sePhi, 1e-9, 'se phi');
  }
  assert.equal(A.beta_regression({ y: [0.1, 0.2, 1, 0.4, 0.5], x: [1, 2, 3, 4, 5] }).reason, 'values_outside_0_1');
  assert.equal(A.beta_regression({ y: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6], x: { a: [1, 2, 3, 4, 5, 6], b: [2, 4, 6, 8, 10, 12] } }).reason, 'rank_deficient');
  assert.equal(A.beta_regression({ y: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6], x: [1, 2, 3, 4, 5, 6] }, { level: 2 }).reason, 'bad_level');
  assert.equal(A.beta_regression({ y: new Array(1e6).fill(0.5), x: new Array(1e6).fill(1) }).reason, 'too_large');
});

test('batch 6 fix round (science review): tied integer quantile regression, LOWESS on an exact fit, boundary reason', () => {
  const r = A.quantile_regression({ y: [0, 2, 2, 5, 4, 4, 5, 2, 2, 0, 5, 1, 1, 1, 3], x: { x1: [0, 0, 1, 1, 2, 2, 2, 2, 1, 0, 2, 0, 1, 0, 2], x2: [0, 2, 0, 2, 2, 2, 1, 0, 0, 0, 2, 1, 0, 0, 1] } }, { tau: 0.333 });
  assert.equal(r.ok, true, r.reason);
  const l = A.lowess({ x: [3.57, 4.26, 7.52, 7.99, 8.02, 8.48], y: [2.1, -0.6, 1.0, 1.3, -0.1, -1.2] }, { frac: 0.5, it: 2 });
  assert.ok(Math.abs(l.fitted[3] - 1.3) < 1e-9, String(l.fitted[3]));
  assert.equal(A.log_linear({ table: [[[0, 5], [6, 7]], [[4, 8], [9, 0]]] }, { model: ['A:B', 'A:C', 'B:C'] }).reason, 'estimate_at_boundary');
});
