// Fixed effects absorbed by the within transformation (absorb.mjs) against (1) the dummy path
// (lm.fit with the fixed-effect factors as terms, robust.vcov with fixedEffects) at 1e-10 on
// seeded synthetic panels, and (2) R fixest feols at 1e-8 on 10,000 units x 10 periods
// (lm6-refs.json, made by lm6-refs.R on the data of lm6-panel.mjs). Run: node --test test/lm6.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createAbsorb, AUTO_ELEMENTS } from '../absorb.mjs';
import { createRobust } from '../robust.mjs';
import { loadDist } from '../boost-dist.mjs';
import { panel } from './lm6-panel.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const ab = createAbsorb({ la, dist }), robust = createRobust({ la, dist });

function near(got, want, what, rel, floor = 0) {
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want) + floor, `${what}: got ${got}, expected ${want}`);
}
function nearAll(got, want, what, rel) {
  assert.equal(got.length, want.length, what + ': length');
  const floor = 1e-12 * Math.max(...want.map(Math.abs));
  got.forEach((v, i) => near(v, want[i], `${what}[${i}]`, rel, floor));
}
// A small unbalanced panel with a factor regressor, a coarse cluster and a unit-constant covariate.
function small(U, T, seed) {
  const d = panel(U, T, seed);
  d.g = d.grp.map(g => ['a', 'b', 'c'][+g.slice(1) % 3]);
  d.reg = d.unit.map(u => 'R' + (+u.slice(1) % 6));
  d.z = d.unit.map(u => (+u.slice(1) % 7) * 0.25);
  d.q = d.x1.map((v, i) => v - 2 * d.z[i]);
  d.y = d.y.map((v, i) => v + (d.g[i] === 'b' ? 0.7 : 0));
  return d;
}
const reported = f => f.names.filter((_, j) => Number.isFinite(f.coefficients[j]));
// Within against dummies: coefficients, classical se, residuals, robust cov block, K, df.
function same(model, d, fe, vopts, what) {
  const fd = ab.fit(model, d, { fixedEffects: fe, method: 'dummies' }), fw = ab.fit(model, d, { fixedEffects: fe, method: 'within' });
  assert.equal(fd.absorption.method, 'dummies'); assert.equal(fw.absorption.method, 'within');
  const names = reported(fw), at = (f, n) => f.names.indexOf(n);
  assert.ok(names.length > 0, what + ': no column reported');
  nearAll(names.map(n => fw.coefficients[at(fw, n)]), names.map(n => fd.coefficients[at(fd, n)]), what + ' coef', 1e-10);
  nearAll(names.map(n => fw.se[at(fw, n)]), names.map(n => fd.se[at(fd, n)]), what + ' classical se', 1e-10);
  const used = fd.usedRows;
  nearAll(used.map(i => fw.residuals[i]), used.map(i => fd.residuals[i]), what + ' residuals', 1e-10);
  assert.equal(fw.dfResidual, fd.dfResidual, what + ' residual df'); assert.equal(fw.rank, fd.rank, what + ' rank');
  near(fw.r2, fd.r2, what + ' r2', 1e-10);
  assert.deepEqual(fw.names.filter((_, j) => fw.aliased.some(a => a.column === fw.names[j] && a.status === 'aliased')), fw.names.filter(n => fd.aliased.some(a => a.column === n)), what + ' aliased columns');
  for (const o of vopts) {
    const vd = robust.vcov(fd, o), vw = robust.vcov(fw, o), tag = what + ' ' + JSON.stringify(o);
    assert.ok(vd.defined && vw.defined, tag + ': defined');
    assert.equal(vw.K, vd.K, tag + ' K');
    assert.equal(vw.nClusters, vd.nClusters, tag + ' clusters');
    nearAll(names.flatMap(a => names.map(b => vw.cov[at(fw, a)][at(fw, b)])), names.flatMap(a => names.map(b => vd.cov[at(fd, a)][at(fd, b)])), tag + ' cov', 1e-10);
    const cw = robust.coefficients(fw, o), cd = robust.coefficients(fd, o);
    for (const n of names) {
      const rw = cw.row(n), rd = cd.row(n);
      assert.equal(rw.pReason, rd.pReason, tag + ' pReason ' + n);
      if (rd.pAvailable) { near(rw.p, rd.p, tag + ' p ' + n, 1e-9, 1e-15); near(rw.lower, rd.lower, tag + ' lower ' + n, 1e-10, 1e-14); }
      assert.equal(rw.df, rd.df);
    }
  }
  return { fd, fw };
}

test('within = dummies: two-way fixed effects, one-way, two-way and coarse clusters, K nested and full', () => {
  for (const seed of [11, 12]) {
    const d = small(40, 8, seed);
    same({ response: 'y', terms: ['x1', 'x2', 'g', 'unit', 'time'] }, d, ['unit', 'time'], [
      { cluster: 'unit' }, { cluster: 'unit', type: 'CR0' }, { cluster: 'unit', kCount: 'full' }, { cluster: 'reg' },
      { clusters: ['unit', 'time'] }, { clusters: ['unit', 'time'], adjust: 'min' }, { clusters: ['reg', 'time'], multi0: true },
      { clusters: ['unit', 'time'], kCount: 'full' }, { clusters: ['unit', 'time', 'g'] }], 'seed ' + seed);
  }
});

test('within = dummies: fixed effects first, no intercept, case weights, one factor (one pass), three factors, missing dropped', () => {
  const d = small(35, 7, 21);
  same({ response: 'y', terms: ['unit', 'time', 'x1', 'x2', 'g'] }, d, ['unit', 'time'], [{ cluster: 'unit' }, { clusters: ['unit', 'time'] }], 'fe first');
  same({ response: 'y', terms: ['unit', 'x1', 'g', 'x2', 'time'], intercept: false }, d, ['unit', 'time'], [{ cluster: 'unit' }, { clusters: ['reg', 'time'] }], 'no intercept');
  same({ response: 'y', terms: ['x1', 'x2', 'unit', 'time'], weights: 'w' }, d, ['unit', 'time'], [{ cluster: 'unit' }, { clusters: ['unit', 'time'], adjust: 'min' }], 'weights');
  const dz = { ...d, w: d.w.map((v, i) => (i % 17 === 3 ? 0 : v)) };
  const z = same({ response: 'y', terms: ['x1', 'x2', 'unit', 'time'], weights: 'w' }, dz, ['unit', 'time'], [{ cluster: 'unit' }], 'zero weights');
  assert.ok(Number.isNaN(z.fw.residuals[3]), 'zero-weight row: residual NaN');
  const one = same({ response: 'y', terms: ['x1', 'x2', 'unit'] }, d, ['unit'], [{ cluster: 'unit' }, { cluster: 'reg', type: 'CR0' }, { clusters: ['reg', 'time'] }], 'one factor');
  assert.equal(one.fw.absorption.algorithm, 'one-pass'); assert.equal(one.fw.absorption.iterations, 1);
  const three = same({ response: 'y', terms: ['x1', 'x2', 'unit', 'time', 'g'] }, d, ['unit', 'time', 'g'], [{ cluster: 'unit' }, { clusters: ['unit', 'time'] }, { cluster: 'unit', kCount: 'full' }], 'three factors');
  assert.equal(three.fw.absorption.rankExact, true);
  const dm = { ...d, x1: d.x1.map((v, i) => (i % 23 === 5 ? NaN : v)) };
  const m = same({ response: 'y', terms: ['x1', 'x2', 'unit', 'time'], missing: 'drop' }, dm, ['unit', 'time'], [{ cluster: 'unit' }], 'missing');
  assert.equal(m.fw.missing.nDropped, m.fd.missing.nDropped);
});

test('collinear columns, refusals and the hint, the same on both paths', () => {
  const d = small(30, 6, 31);
  // A unit-constant covariate before the fixed effects: reported as absorbed on both paths.
  const zb = same({ response: 'y', terms: ['x1', 'z', 'x2', 'unit', 'time'] }, d, ['unit', 'time'], [{ cluster: 'unit' }], 'z before');
  for (const f of [zb.fd, zb.fw]) {
    const v = robust.vcov(f, { cluster: 'unit' });
    assert.deepEqual(v.collinearWithFixedEffects, ['z']);
    assert.equal(robust.coefficients(f, { cluster: 'unit' }).row('z').pReason, 'absorbed');
  }
  // After them: aliased on both.
  const za = same({ response: 'y', terms: ['unit', 'time', 'x1', 'z', 'x2'] }, d, ['unit', 'time'], [{ cluster: 'unit' }], 'z after');
  assert.ok(Number.isNaN(za.fw.coef('z').estimate) && Number.isNaN(za.fd.coef('z').estimate));
  // In the span of the fixed effects and an earlier column: refused on both, no hint.
  for (const method of ['dummies', 'within']) {
    const f = ab.fit({ response: 'y', terms: ['x1', 'q', 'x2', 'unit', 'time'] }, d, { fixedEffects: ['unit', 'time'], method });
    const v = robust.vcov(f, { cluster: 'unit' });
    assert.equal(v.defined, false); assert.equal(v.reason, 'collinear-with-fixed-effects'); assert.deepEqual(v.collinearJointly, ['q']);
    assert.equal(v.reasonDetail, undefined);
  }
  // A factor first without an intercept: refused with the hint on both paths, one-way and multiway.
  // engine-fix-3b: method 'within' used to fit this model (coefficients: differences from the last level and NaN, not
  // the level means of the dummy fit) and be refused at robust.vcov; it is now refused at the fit, naming 'dummies'.
  assert.throws(() => ab.fit({ response: 'y', terms: ['g', 'x1', 'x2', 'unit', 'time'], intercept: false }, d, { fixedEffects: ['unit', 'time'], method: 'within' }), /dummies/);
  for (const method of ['dummies', 'auto']) for (const o of [{ cluster: 'unit' }, { clusters: ['unit', 'time'] }]) {
    const f = ab.fit({ response: 'y', terms: ['g', 'x1', 'x2', 'unit', 'time'], intercept: false }, d, { fixedEffects: ['unit', 'time'], method });
    const v = robust.vcov(f, o);
    assert.equal(v.defined, false); assert.equal(v.reason, 'collinear-with-fixed-effects');
    assert.equal(v.reasonDetail, 'enter-factor-after-fixed-effects', method + ' ' + JSON.stringify(o));
    assert.equal(v.collinearJointly.length, 1); assert.ok(v.collinearJointly[0].startsWith('g'));
  }
  // The same factor entered after the fixed effects is identified, and equal on both paths.
  same({ response: 'y', terms: ['unit', 'g', 'x1', 'x2', 'time'], intercept: false }, d, ['unit', 'time'], [{ cluster: 'unit' }], 'factor after');
});

test('automatic choice, forcing, and what is refused', () => {
  const sm = small(20, 5, 41), big = small(200, 10, 42);
  const fe = ['unit', 'time'], model = { response: 'y', terms: ['x1', 'x2', 'unit', 'time'] };
  const a = ab.fit(model, sm, { fixedEffects: fe }), b = ab.fit(model, big, { fixedEffects: fe });
  assert.ok(sm.y.length * (3 + 20 + 5) <= AUTO_ELEMENTS && big.y.length * (3 + 200 + 10) > AUTO_ELEMENTS);
  assert.equal(a.absorption.method, 'dummies'); assert.equal(a.absorption.chosenBy, 'auto');
  assert.equal(b.absorption.method, 'within'); assert.equal(b.absorption.chosenBy, 'auto');
  assert.equal(ab.fit(model, sm, { fixedEffects: fe, method: 'within' }).absorption.method, 'within');
  // Forced dummies above the linear algebra cap: refused before building the design.
  const huge = panel(1000, 10, 43);
  assert.throws(() => ab.fit(model, huge, { fixedEffects: fe, method: 'dummies' }), /linear algebra cap/);
  assert.throws(() => ab.fit(model, sm, { fixedEffects: ['unit', 'time'], method: 'lsdv' }), /method/);
  assert.throws(() => ab.fit(model, sm, { fixedEffects: ['firm'] }), /not a term/);
  assert.throws(() => ab.fit({ response: 'y', terms: ['x1', 'unit', 'time', 'unit:x2'] }, sm, { fixedEffects: fe }), /contains a fixed effect/);
  const fw = ab.fit(model, sm, { fixedEffects: fe, method: 'within' });
  // lm-7: HC and CR2 are offered on absorbed fits (equal to the dummy fit: lm7.test.mjs); they were refused here.
  assert.equal(robust.vcov(fw, { type: 'HC3' }).defined, true);
  assert.equal(robust.vcov(fw, { cluster: 'unit', type: 'CR2' }).defined, true);
  assert.throws(() => robust.vcov(fw, { cluster: 'unit', fixedEffects: ['unit'] }), /differ/);
  assert.deepEqual(robust.anova(fw, { type: 3, cluster: 'unit' }).rows.map(r => r.term), ['x1', 'x2']); // lm-7: type 3 offered
  const an = robust.anova(fw, { type: 2, cluster: 'unit' });
  assert.deepEqual(an.rows.map(r => r.term), ['x1', 'x2']);
  // Stopped before convergence: flagged, se withheld, vcov refused; 'auto' falls back to dummies under the cap.
  const stopped = ab.fit(model, big, { fixedEffects: fe, method: 'within', maxIter: 2 });
  assert.equal(stopped.absorption.converged, false); assert.ok(stopped.se.every(Number.isNaN)); assert.ok(stopped.cov.flat().every(Number.isNaN));
  const vs = robust.vcov(stopped, { cluster: 'unit' });
  assert.equal(vs.defined, false); assert.equal(vs.reason, 'not-converged');
  assert.equal(robust.coefficients(stopped, { cluster: 'unit' }).row('x1').pAvailable, false);
  const back = ab.fit(model, big, { fixedEffects: fe, maxIter: 2 });
  assert.equal(back.absorption.method, 'dummies'); assert.equal(back.absorption.fallback, 'not-converged');
});

test('weakly connected chain (review round 1): conjugate gradients converge to the dummy answer', () => {
  // 300 units, each seen in periods u and u + 1, every second unit also in period u + 2 (reviewer's case).
  let s = 99; const u01 = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const d = { unit: [], time: [], x1: [], x2: [], y: [] };
  for (let u = 0; u < 300; u++) for (const t of u % 2 === 0 ? [u, u + 1, u + 2] : [u, u + 1]) {
    const x1 = u01() + 0.01 * u, x2 = u01() + 0.02 * t;
    d.unit.push('u' + u); d.time.push('t' + t); d.x1.push(x1); d.x2.push(x2); d.y.push(0.5 * x1 + 0.2 * x2 + 0.03 * u - 0.01 * t + u01());
  }
  const r = same({ response: 'y', terms: ['x1', 'x2', 'unit', 'time'] }, d, ['unit', 'time'], [{ cluster: 'unit' }, { clusters: ['unit', 'time'] }], 'chain');
  assert.ok(r.fw.absorption.converged && r.fw.absorption.iterations < 10000, 'converged in ' + r.fw.absorption.iterations);
  assert.equal(ab.fit({ response: 'y', terms: ['x1', 'x2', 'unit', 'time'] }, d, { fixedEffects: ['unit', 'time'] }).absorption.method, 'within');
});

test('columns between two fixed effects (review round 1) and no intercept with a fixed effect first', () => {
  const d = small(30, 6, 51);
  for (const terms of [['x1', 'unit', 'q', 'time'], ['x1', 'unit', 'z', 'time', 'x2'], ['x1', 'time', 'z', 'unit'], ['x1', 'unit', 'g', 'x2', 'time']]) {
    const r = same({ response: 'y', terms }, d, ['unit', 'time'], [{ cluster: 'unit' }, { clusters: ['unit', 'time'] }], terms.join(' '));
    assert.deepEqual(robust.vcov(r.fw, { cluster: 'unit' }).collinearWithFixedEffects, robust.vcov(r.fd, { cluster: 'unit' }).collinearWithFixedEffects, terms.join(' '));
  }
  same({ response: 'y', terms: ['unit', 'x1', 'time'], intercept: false }, d, ['unit', 'time'], [{ cluster: 'unit' }], 'uncentred r2');
});

const refFile = here('lm6-refs.json');
test('within against R fixest feols, 10,000 units x 10 periods (1e-8)', { skip: !existsSync(refFile) && 'lm6-refs.json missing' }, () => {
  const R = JSON.parse(readFileSync(refFile, 'utf8')), c = R.cases;
  const d = panel(R.units, R.periods, R.seed);
  assert.equal(d.y.length, c.n_rows); near(d.y.reduce((s, v) => s + v, 0), c.y_sum, 'sum of y', 1e-12); nearAll(d.x1.slice(0, 3), c.x1_head, 'x1', 1e-15);
  const TOL = 1e-8;
  const check = (fe, weights, ref, vs, what) => {
    const f = ab.fit({ response: 'y', terms: ['x1', 'x2', ...fe], ...(weights ? { weights: 'w' } : {}) }, d, { fixedEffects: fe });
    assert.equal(f.absorption.method, 'within'); assert.ok(f.absorption.converged);
    nearAll(f.coefficients, ref.coef, what + ' coef', TOL);
    assert.equal(f.nUsed, ref.n);
    near(f.usedRows.reduce((s, i) => s + f.residuals[i] ** 2, 0), ref.ssr, what + ' sum of squared residuals (unweighted, as R stores it)', TOL);
    nearAll(f.residuals.slice(0, 5), ref.resid_head, what + ' residuals head', TOL);
    nearAll(f.residuals.slice(-5), ref.resid_tail, what + ' residuals tail', TOL);
    nearAll(f.cov.flat(), ref.iid, what + ' iid vcov', TOL);
    for (const [key, o] of vs) nearAll(robust.vcov(f, o).cov.flat(), ref[key], what + ' ' + key, TOL);
  };
  check(['unit', 'time'], false, c.twoway, [
    ['unit', { cluster: 'unit' }], ['unit_full', { cluster: 'unit', kCount: 'full' }],
    ['ut_min', { clusters: ['unit', 'time'], adjust: 'min' }], ['ut_conv', { clusters: ['unit', 'time'] }],
    ['ut_full', { clusters: ['unit', 'time'], adjust: 'min', kCount: 'full' }],
    ['region', { cluster: 'region' }], ['region_time', { clusters: ['region', 'time'], adjust: 'min' }]], 'two-way');
  check(['unit', 'time'], true, c.weighted, [['unit', { cluster: 'unit' }], ['ut_min', { clusters: ['unit', 'time'], adjust: 'min' }]], 'weighted');
  check(['unit', 'time', 'grp'], false, c.threeway, [['unit', { cluster: 'unit' }], ['ut_min', { clusters: ['unit', 'time'], adjust: 'min' }],
    ['unit_full', { cluster: 'unit', kCount: 'full' }]], 'three-way');
  check(['unit'], false, c.oneway, [['unit', { cluster: 'unit' }], ['region', { cluster: 'region' }], ['region_full', { cluster: 'region', kCount: 'full' }]], 'one-way');
});
