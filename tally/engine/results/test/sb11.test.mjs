// Statistics batch 11 (8 Dec 2026): regression and causal models. References: refs-sb11.json, made by make_refs_sb11.py
// (statsmodels 0.15.0, scikit-learn 1.9.1, linearmodels 7.1, NumPy, SciPy 1.18.1); tolerances are stated per test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb11.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearAll = (got, want, tol, what) => { assert.equal(got.length, want.length, what); want.forEach((w, i) => near(got[i], w, tol, `${what} ${i}`)); };
const A = await load();
// a small seeded generator for synthetic data (Park-Miller)
const lcg = (seed) => { let z = seed; return () => (z = (z * 48271) % 2147483647) / 2147483647; };
const timed = (f) => { const t = Date.now(); const r = f(); return { r, ms: Date.now() - t }; };

test('8.10 conditional logistic: exact equals statsmodels ConditionalLogit, Breslow equals PHReg (1e-6)', () => {
  const r = REF.clogit, input = { outcome: r.y, strata: r.strata, x: { a: r.x1, b: r.x2 } };
  const g = A.conditional_logistic(input);
  assert.equal(g.ok, true, JSON.stringify(g));
  assert.equal(g.method, 'exact'); assert.equal(g.setsDropped, 1);
  nearAll(g.coefficients.map(c => c.estimate), r.coef, 1e-6, 'coef'); nearAll(g.coefficients.map(c => c.se), r.se, 1e-6, 'se');
  near(g.logLikelihood, r.llf, 1e-8, 'llf'); near(g.coefficients[0].oddsRatio, Math.exp(r.coef[0]), 1e-6, 'OR');
  const b = A.conditional_logistic(input, { method: 'breslow' });
  nearAll(b.coefficients.map(c => c.estimate), r.breslowCoef, 1e-6, 'breslow coef'); nearAll(b.coefficients.map(c => c.se), r.breslowSe, 1e-6, 'breslow se');
  near(b.logLikelihood, r.breslowLlf, 1e-8, 'breslow llf');
  // refusals
  assert.equal(A.conditional_logistic({ ...input, outcome: r.y.map(v => v * 2) }).reason, 'outcome_not_0_or_1');
  assert.equal(A.conditional_logistic(input, { method: 'nope' }).reason, 'bad_method');
  assert.equal(A.conditional_logistic({ ...input, x: JSON.parse('{"__proto__": [1, 2]}') }).reason, 'bad_name');
  assert.equal(A.conditional_logistic({ ...input, x: { c: r.strata.map(s => s) } }).reason, 'constant_within_sets');
  assert.equal(A.conditional_logistic({ outcome: [1, 0, 1, 0], strata: [1, 1, 2, 2], x: { a: [1, 0, 1, 0] } }).reason, 'separation');
  assert.equal(A.conditional_logistic(input, { level: 2 }).reason, 'bad_level');
});

test('8.10 conditional logistic at the work cap finishes within about 5 s (exact and the automatic Breslow)', () => {
  // 1000 sets of 60 rows, 30 cases each, five predictors, discrete values: above the exact cap, so Breslow by default
  const u = lcg(7), n = 60000, y = [], s = [], x = { a: [], b: [], c: [], d: [], e: [] };
  for (let i = 0; i < n; i++) { s.push(Math.floor(i / 60)); y.push(i % 2); for (const k of Object.keys(x)) x[k].push(Math.floor(u() * 5)); }
  const big = timed(() => A.conditional_logistic({ outcome: y, strata: s, x }));
  assert.equal(big.r.ok, true, JSON.stringify(big.r).slice(0, 200)); assert.equal(big.r.method, 'breslow'); assert.ok(big.ms < 5000, `${big.ms} ms`);
  assert.equal(A.conditional_logistic({ outcome: y, strata: s, x }, { method: 'exact' }).reason, 'too_large');
  // largest exact work under the cap: 160 sets of 40 rows with 20 cases, five predictors (160 x 40 x 20 x 36 = 4.6e6)
  const m = 6400, y2 = [], s2 = [], x2 = { a: [], b: [], c: [], d: [], e: [] };
  for (let i = 0; i < m; i++) { s2.push(Math.floor(i / 40)); y2.push((i * 13) % 40 < 20 ? 1 : 0); for (const k of Object.keys(x2)) x2[k].push(Math.floor(u() * 5)); }
  const ex = timed(() => A.conditional_logistic({ outcome: y2, strata: s2, x: x2 }));
  assert.equal(ex.r.method, 'exact', JSON.stringify(ex.r).slice(0, 200)); assert.ok(ex.ms < 5000, `${ex.ms} ms`);
});

test('8.15 zero-inflated Poisson and NB2 equal statsmodels; hurdle Poisson equals Logit plus TruncatedLFPoisson (1e-5)', () => {
  const r = REF.zeroinfl, x = { x1: r.x1, x2: r.x2 }, xZero = { z1: r.z1 };
  const flat = g => [...g.zero.map(c => c.estimate), ...g.count.map(c => c.estimate)], flatSe = g => [...g.zero.map(c => c.se), ...g.count.map(c => c.se)];
  const p = A.zero_inflated({ y: r.yzip, x, xZero });
  assert.equal(p.ok, true, JSON.stringify(p));
  nearAll(flat(p), r.zip.params, 1e-5, 'zip'); nearAll(flatSe(p), r.zip.bse, 1e-5, 'zip se'); near(p.logLikelihood, r.zip.llf, 1e-8, 'zip llf');
  assert.equal(p.zerosObserved, r.yzip.filter(v => v === 0).length);
  const b = A.zero_inflated({ y: r.yzinb, x, xZero }, { model: 'negative_binomial' });
  assert.equal(b.ok, true, JSON.stringify(b));
  nearAll([...flat(b), b.alpha.estimate], r.zinb.params, 1e-5, 'zinb'); nearAll([...flatSe(b), b.alpha.se], r.zinb.bse, 1e-5, 'zinb se');
  near(b.logLikelihood, r.zinb.llf, 1e-8, 'zinb llf'); assert.ok(b.startsAgreeing >= 1);
  const h = A.hurdle_poisson({ y: r.yzip, x, xZero });
  assert.equal(h.ok, true, JSON.stringify(h));
  nearAll(h.zero.map(c => c.estimate), r.hurdle.zero, 1e-6, 'hurdle zero'); nearAll(h.zero.map(c => c.se), r.hurdle.zeroSe, 1e-6, 'hurdle zero se');
  nearAll(h.count.map(c => c.estimate), r.hurdle.count, 1e-6, 'hurdle count'); nearAll(h.count.map(c => c.se), r.hurdle.countSe, 1e-5, 'hurdle count se');
  near(h.logLikelihood, r.hurdle.llf, 1e-8, 'hurdle llf');
  assert.equal(A.zero_inflated({ y: [1, 2, 3, 4], x }).reason, 'lengths_differ');
  assert.equal(A.zero_inflated({ y: [1, 2, 3, 4] }).reason, 'no_zeros');
  assert.equal(A.zero_inflated({ y: [0, 1.5, 3, 0] }).reason, 'y_not_counts');
  assert.equal(A.zero_inflated({ y: r.yzip }, { model: 'gamma' }).reason, 'bad_model');
  assert.equal(A.hurdle_poisson({ y: r.yzip, x: JSON.parse('{"__proto__": [1]}') }).reason, 'bad_name');
});

test('8.15 zero-inflated fits at the size cap finish within about 5 s', () => {
  const u = lcg(11), n = 11000, y = [], x = { a: [], b: [], c: [] }, xZero = { d: [] };
  for (let i = 0; i < n; i++) {
    for (const k of Object.keys(x)) x[k].push(Math.floor(u() * 4)); xZero.d.push(Math.floor(u() * 3));
    const mu = Math.exp(0.5 + 0.2 * x.a[i]); let k = 0, t = Math.exp(-mu), s = t; const v = u(); while (v > s && k < 50) { k++; t *= mu / k; s += t; }
    y.push(u() < 0.3 ? 0 : k);
  }
  for (const model of ['poisson', 'negative_binomial']) {
    const g = timed(() => A.zero_inflated({ y, x, xZero }, { model }));
    assert.ok(g.r.ok || g.r.reason === 'at_boundary', JSON.stringify(g.r).slice(0, 200)); assert.ok(g.ms < 5000, `${model} ${g.ms} ms`);
  }
  assert.equal(A.zero_inflated({ y: new Array(100001).fill(0) }).reason, 'too_large');
});

const xOf = cols => Object.fromEntries(cols.map((c, j) => ['x' + (j + 1), c]));
test('8.17 lasso, elastic net and ridge paths equal scikit-learn on scaled predictors; CV with the same folds equals it (1e-6)', () => {
  const r = REF.penal, x = xOf(r.X);
  for (const c of r.cases) {
    const g = A.penalised_regression({ y: r.y, x }, { alpha: c.alpha, nLambda: 20, lambdaMinRatio: 1e-3, foldIds: r.folds });
    assert.equal(g.ok, true, JSON.stringify(g).slice(0, 300));
    nearAll(g.path.map(s => s.lambda), c.lambdas, 1e-10, `alpha ${c.alpha} lambdas`);
    g.path.forEach((s, l) => { near(s.intercept, c.intercepts[l], 1e-6, `alpha ${c.alpha} b0 ${l}`); nearAll(s.coefficients, c.coefs[l], 1e-6, `alpha ${c.alpha} coef ${l}`); });
    nearAll(g.cv.cvm, c.cvm, 1e-6, `alpha ${c.alpha} cvm`); nearAll(g.cv.cvsd, c.cvsd, 1e-6, `alpha ${c.alpha} cvsd`);
    near(g.cv.lambdaMin, c.lambdaMin, 1e-10, 'lambda min'); near(g.cv.lambda1se, c.lambda1se, 1e-10, 'lambda 1se');
  }
  // one given lambda; seeded folds reproduce and are balanced
  const one = A.penalised_regression({ y: r.y, x }, { alpha: 1, lambda: r.cases[0].lambdas[5] });
  nearAll(one.path[0].coefficients, r.cases[0].coefs[5], 1e-6, 'given lambda');
  const s1 = A.penalised_regression({ y: r.y, x }, { folds: 5, seed: 42, nLambda: 10 }), s2 = A.penalised_regression({ y: r.y, x }, { folds: 5, seed: 42, nLambda: 10 });
  assert.deepEqual(s1.cv, s2.cv); assert.equal(s1.cv.seed, 42);
  assert.equal(A.penalised_regression({ y: r.y, x }, { folds: 5 }).reason, 'seed_needed');
  assert.equal(A.penalised_regression({ y: r.y, x }, { folds: 5, seed: -1 }).reason, 'bad_seed');
  assert.equal(A.penalised_regression({ y: r.y, x }, { folds: 5, seed: 2 ** 32 }).reason, 'bad_seed');
  assert.equal(A.penalised_regression({ y: r.y, x }, { alpha: 1.5 }).reason, 'bad_alpha');
  assert.equal(A.penalised_regression({ y: r.y, x }, { lambda: -1 }).reason, 'bad_lambda');
  assert.equal(A.penalised_regression({ y: r.y, x }, { nLambda: 1 }).reason, 'bad_n_lambda');
  assert.equal(A.penalised_regression({ y: r.y, x }, { foldIds: r.folds.map(() => 1) }).reason, 'bad_fold_ids');
  assert.equal(A.penalised_regression({ y: r.y, x: { ...x, k: r.y.map(() => 3) } }).reason, 'constant_column');
  assert.equal(A.penalised_regression({ y: r.y, x: JSON.parse('{"__proto__": [1]}') }).reason, 'bad_name');
});

test('8.19 principal component regression equals scikit-learn StandardScaler + PCA + LinearRegression; CV picks its k (1e-8)', () => {
  const r = REF.pcr, x = xOf(REF.penal.X), y = REF.penal.y;
  for (const [k, f] of Object.entries(r.fits)) {
    const g = A.pc_regression({ y, x }, { components: Number(k) });
    assert.equal(g.ok, true, JSON.stringify(g).slice(0, 300));
    near(g.intercept, f.intercept, 1e-8, `k ${k} b0`); nearAll(g.coefficients.map(c => c.estimate), f.coefs, 1e-8, `k ${k} coef`);
    near(g.rSquared, f.r2, 1e-10, `k ${k} r2`); nearAll(g.varianceExplained, f.varExplained, 1e-10, 'var explained');
  }
  const c = A.pc_regression({ y, x }, { foldIds: REF.penal.folds });
  nearAll(c.cv.cvm, r.cvm, 1e-8, 'cvm'); nearAll(c.cv.cvsd, r.cvsd, 1e-8, 'cvsd'); assert.equal(c.components, r.kBest); assert.equal(c.chosenBy, 'cross_validation');
  assert.equal(A.pc_regression({ y, x }).reason, 'components_needed');
  assert.equal(A.pc_regression({ y, x }, { components: 9 }).reason, 'bad_components');
  assert.equal(A.pc_regression({ y, x }, { folds: 3 }).reason, 'seed_needed');
});

test('8.17 and 8.19 at the size cap finish within about 5 s', () => {
  const u = lcg(17), n = 10000, p = 100, cols = Array.from({ length: p }, () => []), y = [];
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < p; j++) { const v = Math.floor(u() * 3) + (j % 2 ? cols[0][i] || 0 : 0); cols[j].push(v); s += j < 5 ? v : 0; } y.push(s + u()); }
  const x = xOf(cols);
  for (const alpha of [1, 0.5, 0]) {
    const g = timed(() => A.penalised_regression({ y, x }, { alpha, folds: 10, seed: 3 }));
    assert.ok(g.r.ok || g.r.reason === 'too_large', JSON.stringify(g.r).slice(0, 200)); assert.ok(g.ms < 5000, `alpha ${alpha}: ${g.ms} ms`);
  }
  const h = timed(() => A.pc_regression({ y, x }, { folds: 10, seed: 3 }));
  assert.equal(h.r.ok, true); assert.ok(h.ms < 5000, `pcr ${h.ms} ms`);
  assert.equal(A.penalised_regression({ y: y.concat([1]), x: xOf(cols.map(c => c.concat([1]))) }).reason, 'too_large');
});

test('9.7 two-stage least squares equals linearmodels IV2SLS (classical and HC1), Sargan, first-stage F by statsmodels (1e-8)', () => {
  const r = REF.iv, g = A.iv_2sls({ y: r.y, exogenous: { w: r.w }, endogenous: { d1: r.d1, d2: r.d2 }, instruments: { z1: r.z1, z2: r.z2, z3: r.z3 } });
  assert.equal(g.ok, true, JSON.stringify(g).slice(0, 300));
  nearAll(g.coefficients.map(c => c.estimate), r.coef, 1e-8, 'coef'); nearAll(g.coefficients.map(c => c.se), r.se, 1e-8, 'se');
  nearAll(g.coefficients.map(c => c.p), r.p, 1e-8, 'p'); nearAll(g.robust.coefficients.map(c => c.se), r.seRobust, 1e-8, 'robust se');
  near(g.sargan.statistic, r.sargan, 1e-8, 'sargan'); near(g.sargan.p, r.sarganP, 1e-8, 'sargan p');
  g.firstStage.forEach((f, e) => { near(f.partialF, r.firstStage[e].F, 1e-8, 'F'); near(f.rSquared, r.firstStage[e].r2, 1e-10, 'r2'); });
  assert.equal(A.iv_2sls({ y: r.y, endogenous: { d1: r.d1, d2: r.d2 }, instruments: { z1: r.z1 } }).reason, 'under_identified');
  assert.equal(A.iv_2sls({ y: r.y, endogenous: { d1: r.d1 }, instruments: { z1: r.z1, z1b: r.z1 } }).reason, 'collinear');
  assert.equal(A.iv_2sls({ y: r.y, endogenous: { d1: r.d1 }, instruments: { d1: r.z1 } }).reason, 'name_repeated');
  const just = A.iv_2sls({ y: r.y, endogenous: { d1: r.d1 }, instruments: { z1: r.z1 } });
  assert.equal(just.ok, true); assert.equal(just.sargan, null);
  const n = 2e5, big = { y: new Array(n).fill(0).map((_, i) => i % 7), endogenous: { d: new Array(n).fill(0).map((_, i) => i % 5) }, instruments: { z: new Array(n).fill(0).map((_, i) => (i % 5) + (i % 3)) } };
  const t = timed(() => A.iv_2sls(big)); assert.equal(t.r.ok, true, JSON.stringify(t.r)); assert.ok(t.ms < 5000, `${t.ms} ms`);
});

test('9.6 sharp regression discontinuity equals statsmodels WLS (triangular weights, HC1) on each side (1e-9)', () => {
  const r = REF.rdd, g = A.regression_discontinuity({ x: r.x, y: r.y }, { cutoff: r.cutoff, bandwidth: r.bandwidth });
  assert.equal(g.ok, true, JSON.stringify(g));
  near(g.estimate, r.estimate, 1e-9, 'estimate'); near(g.se, r.se, 1e-9, 'se'); near(g.seConventional, r.seC, 1e-9, 'se conventional');
  assert.equal(g.left.n, r.sides.left.n); assert.equal(g.right.n, r.sides.right.n);
  near(g.left.slope, r.sides.left.b[1], 1e-9, 'left slope'); near(g.right.intercept, r.sides.right.b[0], 1e-9, 'right b0');
  assert.equal(A.regression_discontinuity({ x: r.x, y: r.y }).reason, 'bandwidth_needed');
  assert.equal(A.regression_discontinuity({ x: r.x, y: r.y }, { bandwidth: -1 }).reason, 'bad_bandwidth');
  assert.equal(A.regression_discontinuity({ x: r.x, y: r.y }, { bandwidth: 0.5, cutoff: 5 }).reason, 'too_few_rows');
  const n = 1e6, x = new Array(n).fill(0).map((_, i) => (i % 2001) / 1000 - 1), t = timed(() => A.regression_discontinuity({ x, y: x.map(v => v + (v >= 0)) }, { bandwidth: 0.5 }));
  assert.equal(t.r.ok, true); assert.ok(t.ms < 5000, `${t.ms} ms`);
});

test('13.15 prediction performance: c (sklearn), DeLong SE (pairwise NumPy), Brier, calibration (statsmodels GLM) (1e-8)', () => {
  const r = REF.predperf, g = A.prediction_performance({ outcome: r.y, risk: r.p });
  assert.equal(g.ok, true, JSON.stringify(g).slice(0, 300));
  near(g.cStatistic.estimate, r.auc, 1e-12, 'c'); near(g.cStatistic.se, r.aucSe, 1e-10, 'c se'); near(g.brier.score, r.brier, 1e-12, 'brier');
  near(g.calibrationInTheLarge.estimate, r.citl, 1e-8, 'citl'); near(g.calibrationInTheLarge.se, r.citlSe, 1e-8, 'citl se');
  near(g.calibrationSlope.estimate, r.slope, 1e-8, 'slope'); near(g.calibrationSlope.se, r.slopeSe, 1e-8, 'slope se');
  near(g.calibrationInTheLarge.observedExpected, r.oe, 1e-12, 'O/E');
  assert.equal(g.groups.reduce((s, x) => s + x.n, 0), r.y.length);
  assert.equal(A.prediction_performance({ outcome: r.y, risk: r.p.map(() => 1) }).reason, 'risk_not_probability');
  assert.equal(A.prediction_performance({ outcome: r.y.map(() => 1), risk: r.p }).reason, 'one_outcome_only');
  assert.equal(A.prediction_performance({ outcome: r.y, risk: r.p }, { groups: 1 }).reason, 'bad_groups');
  const u = lcg(13), n = 1e6, p = [], y = [];
  for (let i = 0; i < n; i++) { const v = Math.round(u() * 1000) / 1001 + 0.0005; p.push(v); y.push(u() < v ? 1 : 0); }
  const t = timed(() => A.prediction_performance({ outcome: y, risk: p })); assert.equal(t.r.ok, true, JSON.stringify(t.r)); assert.ok(t.ms < 5000, `${t.ms} ms`);
});

test('13.15 fix round (science review): fewer than 10 rows, every risk equal', () => {
  const r = A.prediction_performance({ outcome: [0, 1, 0, 1, 1, 0, 1, 0], risk: [0.1, 0.8, 0.3, 0.6, 0.2, 0.7, 0.9, 0.4] });
  assert.equal(r.ok, true, r.reason);
  const e = A.prediction_performance({ outcome: [0, 1, 0, 1], risk: [0.3, 0.3, 0.3, 0.3] }, { groups: 2 });
  assert.equal(e.ok, true, e.reason); assert.equal(e.calibrationSlope.reason, 'every_risk_equal');
});
