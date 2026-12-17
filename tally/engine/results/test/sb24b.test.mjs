// Statistics batch 24b (9 and 10 Dec 2026): conjoint AMCE with respondent-clustered SEs, restricted pairs and marginal means
// (9.14); serial and second-stage moderated mediation (8.23). The engine's answers were saved first (engine-answers-sb24b.json,
// 9 Dec), then the references (refs-sb24b.json, made by make_refs_sb24b.py with statsmodels 0.15.0, NumPy 2.5.5, SciPy 1.18.1
// from the published formulas) on the same data (data-sb24b.json).
// MIT, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { bootMediationMore } from '../mediation.mjs';

const J = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const D = J('./data-sb24b.json'), REF = J('./refs-sb24b.json'), ENG = J('./engine-answers-sb24b.json');
// closed form: 1e-8 relative (the floor 1e-300 only guards a zero reference)
const rel = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(Math.abs(want), 1e-300), `${what}: ${got} vs ${want}`);
const A = await load();
const OPT = { choice: D.choiceOptions, choiceUnrestricted: { baselines: D.choiceOptions.baselines }, rating: {} };
const run = k => A.conjoint_amce(k === 'choiceUnrestricted' ? D.choice : D[k], OPT[k]);

// ---------------------------------------------------------------- 9.14
test('9.14 AMCE: estimates, CR1 respondent-clustered SEs, t, P and intervals on G - 1 df equal statsmodels', () => {
  for (const k of ['choice', 'choiceUnrestricted', 'rating']) {
    const r = run(k), w = REF[k];
    assert.equal(r.ok, true, `${k}: ${r.reason}`);
    for (const f of ['n', 'respondents', 'parameters', 'df']) assert.equal(r[f], w[f], `${k} ${f}`);
    rel(r.rSquared, w.rSquared, 1e-8, k + ' R2'); rel(r.intercept, w.intercept, 1e-8, k + ' intercept');
    assert.equal(r.amce.length, w.amce.length, k + ' rows');
    r.amce.forEach((g, i) => {
      const e = w.amce[i], what = `${k} ${g.attribute}=${g.level}`;
      assert.equal(g.attribute, e.attribute, what); assert.equal(String(g.level), String(e.level), what);
      assert.equal(g.restrictedBy, e.restrictedBy ?? null, what + ' restrictedBy');
      if (e.sharedLevels) assert.deepEqual(g.sharedLevels.map(String), e.sharedLevels.map(String), what + ' shared levels');
      for (const f of ['estimate', 'se', 't', 'p']) rel(g[f], e[f], 1e-8, `${what} ${f}`);
      g.interval.forEach((v, j) => rel(v, e.interval[j], 1e-8, `${what} interval`));
    });
  }
});
test('9.14 marginal means and their clustered SEs equal statsmodels (no-intercept regression per attribute)', () => {
  for (const k of ['choice', 'rating']) {
    const r = run(k), w = REF[k];
    assert.equal(r.marginalMeans.length, w.marginalMeans.length, k);
    r.marginalMeans.forEach((g, i) => {
      const e = w.marginalMeans[i], what = `${k} mm ${g.attribute}=${g.level}`;
      assert.equal(String(g.level), String(e.level), what); assert.equal(g.n, e.n, what + ' n');
      rel(g.estimate, e.estimate, 1e-8, what); rel(g.se, e.se, 1e-8, what + ' se');
      g.interval.forEach((v, j) => rel(v, e.interval[j], 1e-8, `${what} interval`));
    });
  }
});
test('9.14 restricted pairs: AMCE averaged only over shared levels; missing combinations listed', () => {
  const r = run('choice');
  assert.deepEqual(r.restricted[0].missingCombinations, [['none', 'doctor'], ['none', 'teacher'], ['school', 'doctor']]);
  assert.deepEqual(r.amce.find(a => a.level === 'doctor').sharedLevels, ['college', 'degree']);
  assert.deepEqual(run('rating').warnings, ['few_respondents']);
});

// ---------------------------------------------------------------- 8.23
// Bootstrap: the engine's generator differs from NumPy's, so (1) per-resample quantities for NumPy's row indexes must agree
// exactly (1e-10 relative), and (2) seeded intervals from 20000 resamples each side must agree within 0.1 bootstrap SE (the
// Monte Carlo SD of a 2.5% or 97.5% percentile from 20000 resamples is about 0.03 SE for each side) and the bootstrap SEs
// within 3% (each about 0.5% Monte Carlo SD).
function bootClose(got, w, what) {
  assert.equal(got.length, w.point.length, what + ' count');
  got.forEach((g, j) => {
    rel(g.estimate, w.point[j], 1e-8, `${what} point ${j}`);
    const tol = 0.1 * w.bootSe[j];
    assert.ok(Math.abs(g.interval[0] - w.lo[j]) <= tol && Math.abs(g.interval[1] - w.hi[j]) <= tol, `${what} interval ${j}: ${g.interval} vs ${w.lo[j]}, ${w.hi[j]}`);
    rel(g.bootstrapSe, w.bootSe[j], 0.03, `${what} bootstrap SE ${j}`);
  });
}
const pe = (g, e, what) => { rel(g.estimate, e[0], 1e-8, what); rel(g.se, e[1], 1e-8, what + ' se'); };
test('8.23 serial mediation (model 6): paths equal statsmodels OLS; indirect effects, total and contrasts; bootstrap', () => {
  const r = A.mediation_serial(D.serial, { seed: 7, B: 20000 }), w = REF.serial;
  assert.equal(r.ok, true, r.reason);
  for (const p of ['a1', 'a2', 'd21', 'b1', 'b2']) pe(r.paths[p], w.paths[p], p);
  pe(r.direct, w.paths.direct, 'direct'); pe(r.total, w.paths.total, 'total');
  bootClose([...r.indirect, r.totalIndirect, ...r.contrasts], w, 'serial');
  const c = D.serial, cols = { x: c.x, m: Object.values(c.m), y: c.y, covariates: Object.values(c.covariates) };
  bootMediationMore('serial', cols, w.checkRows).forEach((v, i) => v.forEach((u, j) => rel(u, w.checkValues[i][j], 1e-10, `serial boot ${i}.${j}`)));
});
test('8.23 second-stage moderated mediation (model 14): paths, index a b3, conditional indirect effects; bootstrap', () => {
  for (const [k, opt] of [['second', { at: [-1, 0, 1.5] }], ['second1', {}]]) {
    const r = A.moderated_mediation_second(D[k], { seed: 7, B: 20000, ...opt }), w = REF[k];
    assert.equal(r.ok, true, `${k}: ${r.reason}`);
    r.at.forEach((v, j) => rel(v, w.at[j], 1e-12, k + ' at')); rel(r.meanW, w.meanW, 1e-12, k + ' mean W');
    r.a.forEach((a, j) => pe(a, w.a[j], `${k} a${j}`));
    r.b.forEach((b, j) => { pe(b.mAtMeanW, w.b[j].mAtMeanW, `${k} b${j}`); pe(b.mw, w.b[j].mw, `${k} b3_${j}`); });
    pe(r.wAtMeanM, w.wAtMeanM, k + ' W'); pe(r.direct, w.direct, k + ' direct');
    bootClose(r.index.flatMap((ix, j) => [ix, ...r.conditional[j].effects]), w, k);
    const c = D[k], cols = { x: c.x, w: c.w, m: Array.isArray(c.m) ? [c.m] : Object.values(c.m), y: c.y, covariates: Object.values(c.covariates || {}) };
    bootMediationMore('second', cols, w.checkRows, r.at).forEach((v, i) => v.forEach((u, j) => rel(u, w.checkValues[i][j], 1e-10, `${k} boot ${i}.${j}`)));
  }
});

// ---------------------------------------------------------------- record
test('batch 24b: the engine still gives the answers saved before the references (seed 7, B 2000)', () => {
  for (const k of ['choice', 'choiceUnrestricted', 'rating']) assert.deepEqual(run(k), ENG[k], k);
  assert.deepEqual(A.mediation_serial(D.serial, { seed: 7, B: 2000 }), ENG.serial, 'serial');
  assert.deepEqual(A.moderated_mediation_second(D.second, { seed: 7, B: 2000, at: [-1, 0, 1.5] }), ENG.second, 'second');
  assert.deepEqual(A.moderated_mediation_second(D.second1, { seed: 7, B: 2000 }), ENG.second1, 'second1');
});

// ---------------------------------------------------------------- labelling points of the screen batch g9-s2 (STATS-DECISIONS 10 Dec 2026, batch 24b)
test('8.23 serial mediation with exactly collinear mediators refuses as mediators_collinear, not perfect_fit', () => {
  const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], y = [1, 3, 2, 5, 4, 7, 6, 9, 8, 11, 10, 13];
  const m1 = [2.1, 3.9, 6.2, 8.1, 9.7, 12.4, 13.8, 16.1, 18.3, 19.7, 22.4, 23.9], m2 = m1.map(v => 2 * v + 1);
  const r = A.mediation_serial({ x, m: [m1, m2], y }, { seed: 1, B: 200 });
  assert.equal(r.ok, false); assert.equal(r.reason, 'mediators_collinear');
});
test('8.23 the second stage refuses m given as a list of lists with values_not_numbers (one mediator is one list of numbers)', () => {
  const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], w = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8], y = [1, 3, 2, 5, 4, 7, 6, 9, 8, 11, 10, 13];
  const m1 = [2.1, 3.9, 6.2, 8.1, 9.7, 12.4, 13.8, 16.1, 18.3, 19.7, 22.4, 23.9];
  const r = A.moderated_mediation_second({ x, w, m: [m1, m1.map(v => v * v)], y }, { seed: 1, B: 200 });
  assert.equal(r.ok, false); assert.equal(r.reason, 'values_not_numbers');
});
