// Third interval-censoring block: ph speed, ph with numeric covariates, permutation tests (exact and
// Monte Carlo), the two-group z convention. References from interval3-r.R (icenReg ic_sp, interval
// ictest; GPL, numbers only). Run: node --test test/interval3-r.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createInterval } from '../interval.mjs';

const J = JSON.parse(readFileSync(new URL('./interval3-r.json', import.meta.url), 'utf8'));
const cases = new Map(J.cases.map((c) => [c.id, c]));
const ic = createInterval({ dist: await loadDist() });
const near = (label, got, want, rel, abs = 0) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);
const dataOf = (a) => ({ left: a.left, right: a.right.map((v) => (v === null ? Infinity : v)), ...(a.group ? { group: a.group } : {}), ...(a.x ? { x: a.x } : {}) });

test('ph at 1,500 irregular rows: a few seconds at most, same estimates as before, as icenReg ic_sp', () => {
  const c = cases.get('ic3.ph.speed1500');
  const t0 = performance.now(), r = ic.ph(dataOf(c.args[0])), ms = performance.now() - t0;
  assert.ok(r.ok, r.reason);
  assert.ok(ms < 3000, `ph took ${ms.toFixed(0)} ms`);
  // the interval-2 code (finite-difference support search, 9 to 14 s) on the same rows
  const old = { coef: [-0.4701392963537768, -0.752540928223992], se: [0.06742126831490113, 0.0687054114125073], ll: -2656.661095237052 };
  r.coefficients.forEach((x, i) => { near(`coef ${i} vs old`, x.coef, old.coef[i], 1e-9); near(`se ${i} vs old`, x.se, old.se[i], 1e-9); });
  near('logLik vs old', r.logLik, old.ll, 1e-12);
  assert.deepEqual(r.coefficients.map((x) => 'group' + x.term), c.expect.terms);
  r.coefficients.forEach((x, i) => near(`coef ${i} vs ic_sp`, x.coef, c.expect.coef[i], 0, 1e-6));
  near('logLik vs ic_sp', r.logLik, c.expect.llk, 0, 1e-8);
  assert.ok(r.logLik >= c.expect.llk - 1e-10, 'not below ic_sp');
});

for (const id of ['ic3.ph.cov400', 'ic3.ph.xonly250']) {
  test(`ph with numeric covariates (${id}) agrees with icenReg ic_sp`, () => {
    const c = cases.get(id), r = ic.ph(dataOf(c.args[0]));
    assert.ok(r.ok, r.reason);
    assert.deepEqual(r.coefficients.map((x) => (x.vs ? 'group' + x.term : x.term)), c.expect.terms);
    r.coefficients.forEach((x, i) => near(`${c.expect.terms[i]}`, x.coef, c.expect.coef[i], 0, 2e-6));
    near('logLik', r.logLik, c.expect.llk, 0, 1e-8);
    assert.ok(r.logLik >= c.expect.llk - 1e-10);
    assert.equal(r.vcov.length, r.coefficients.length);
    r.coefficients.forEach((x, i) => near(`se ${i} = sqrt vcov`, x.se, Math.sqrt(r.vcov[i][i]), 1e-14));
  });
}

test('ph: a group and the same indicators given as x columns fit the same model', () => {
  const a = cases.get('ic3.ph.cov400').args[0], d = dataOf(a);
  const viaGroup = ic.ph({ left: d.left, right: d.right, group: d.group });
  const viaX = ic.ph({ left: d.left, right: d.right, x: { b: d.group.map((v) => +(v === 'b')), c: d.group.map((v) => +(v === 'c')) } });
  viaGroup.coefficients.forEach((x, i) => { near('coef', viaX.coefficients[i].coef, x.coef, 1e-9); near('se', viaX.coefficients[i].se, x.se, 1e-7); });
  near('logLik', viaX.logLik, viaGroup.logLik, 1e-12);
  assert.equal(viaX.coefficients[0].vs, undefined);
  assert.equal(viaGroup.coefficients[0].vs, 'a');
});

for (const sc of ['logrank2', 'logrank1', 'wmw', 'normal']) {
  test(`exact.network, ${sc} scores, agrees with ictest; tails named for the first sorted level`, () => {
    const c = cases.get(`ic3.exact.${sc}`), d = dataOf(c.args[0]), e = c.expect.pvalues;
    const r = ic.test(d, { scores: sc, method: 'exact.network' });
    assert.ok(r.ok, r.reason);
    near('p two-sided', r.p, e['p.twosided'], 1e-9);
    near('p abs', r.pAbs, e['p.twosidedAbs'], 1e-9);
    // R's tails are for group b (first row); ours for a (first sorted level): swapped
    assert.deepEqual(c.expect.Ugroups, ['b', 'a']);
    near('pLte = R p.gte', r.pLte, e['p.gte'], 1e-9);
    near('pGte = R p.lte', r.pGte, e['p.lte'], 1e-9);
    assert.equal(r.zGroup, 'a');
    near('U of b', r.groups.find((x) => x.group === 'b').U, c.expect.U[0], 1e-9);
    const rb = ic.test(d, { scores: sc, method: 'exact.network', reference: 'b' });
    assert.equal(rb.zGroup, 'b');
    near('z flips with the reference', rb.z, -r.z, 1e-12);
    near('pLte with reference b = R p.lte', rb.pLte, e['p.lte'], 1e-9);
    near('same two-sided p', rb.p, r.p, 1e-12);
    // z does not depend on row order
    const rev = { left: d.left.slice().reverse(), right: d.right.slice().reverse(), group: d.group.slice().reverse() };
    near('z after reversing rows', ic.test(rev, { scores: sc, method: 'exact.network' }).z, r.z, 1e-10);
  });
}

test('exact.network with 40 rows and many ties agrees with ictest', () => {
  const c = cases.get('ic3.exact.logrank2.n40'), r = ic.test(dataOf(c.args[0]), { method: 'exact.network' });
  near('p', r.p, c.expect.pvalues['p.twosided'], 1e-9);
  near('pGte', r.pGte, c.expect.pvalues['p.lte'], 1e-9);
});

test('exact.mc: within Monte Carlo error of the exact p (2 groups) and of R (3 groups); reproducible by seed', () => {
  const c2 = cases.get('ic3.exact.logrank2'), d2 = dataOf(c2.args[0]);
  for (const seed of [1, 2, 3]) {
    const r = ic.test(d2, { method: 'exact.mc', nmc: 99999, seed }), pe = c2.expect.pvalues['p.gte'];
    assert.ok(Math.abs(r.pLte - pe) <= 4 * Math.sqrt(pe * (1 - pe) / 99999), `seed ${seed}: ${r.pLte} vs ${pe}`);
    assert.equal(r.mc.seed, seed);
  }
  const a = ic.test(d2, { method: 'exact.mc', nmc: 999, seed: 5 }), b = ic.test(d2, { method: 'exact.mc', nmc: 999, seed: 5 });
  assert.equal(a.p, b.p);
  const c3 = cases.get('ic3.mc3.logrank2'), r3 = ic.test(dataOf(c3.args[0]), { method: 'exact.mc', nmc: 199999, seed: 11 });
  assert.ok(r3.ok, r3.reason);
  const pR = c3.expect.p, se = Math.sqrt(pR * (1 - pR) / 999999 + pR * (1 - pR) / 199999);
  assert.ok(Math.abs(r3.p - pR) <= 4 * se, `${r3.p} vs ${pR}`);
  near('chi-squared statistic as R', r3.statistic, c3.expect.statistic, 1e-8);
  assert.equal(r3.z, undefined);
});

test('permutation refusals and argument errors', () => {
  const d3 = dataOf(cases.get('ic3.mc3.logrank2').args[0]), d2 = dataOf(cases.get('ic3.exact.logrank2.n40').args[0]);
  assert.deepEqual(ic.test(d3, { method: 'exact.network' }), { ok: false, reason: 'exact-two-groups-only' });
  assert.deepEqual(ic.test(d2, { method: 'exact.network', maxStates: 100 }), { ok: false, reason: 'too-large' });
  assert.throws(() => ic.test(d2, { method: 'exact.mc', nmc: 0 }), TypeError);
  assert.throws(() => ic.test(d2, { method: 'exact.mc', seed: 1.5 }), TypeError);
  assert.throws(() => ic.test(d2, { method: 'exact' }), TypeError);
  assert.throws(() => ic.test(d2, { reference: 'q' }), TypeError);
  assert.throws(() => ic.test({ ...d2, x: { v: d2.left } }), TypeError);
  assert.ok(ic.test(d2, { scores: 'normal', method: 'exact.mc', nmc: 99 }).ok);
});

test('ph argument errors', () => {
  const d = dataOf(cases.get('ic3.ph.xonly250').args[0]);
  assert.throws(() => ic.ph({ left: d.left, right: d.right }), TypeError);
  assert.throws(() => ic.ph({ ...d, x: { age: d.x.age.slice(1) } }), TypeError);
  assert.throws(() => ic.ph({ ...d, x: { age: d.x.age.map((v, i) => (i === 3 ? NaN : v)) } }), TypeError);
  assert.throws(() => ic.ph({ ...d, x: [] }), TypeError);
  assert.throws(() => ic.ph({ ...d, group: d.left.map((v, i) => (i % 2 ? 'age' : 'a')) }), TypeError); // level named as an x column
});

test('exact.mc, 3 unequal groups: within Monte Carlo error of the full permutation distribution', () => {
  // 11 fixed rows; groups 5/4/2. The pooled NPMLE (so the scores) ignores the labels, so the pclt
  // statistic of every relabelling is the permutation distribution: 11! / (5! 4! 2!) = 6,930 labellings.
  const left = [0, 1, 2, 2, 3, 0, 4, 5, 1, 3, 6], right = [2, 3, 4, 5, 6, 1, Infinity, 7, 2, Infinity, 8];
  const obs = ['x', 'x', 'x', 'y', 'x', 'x', 'z', 'y', 'y', 'z', 'y'];
  const q0 = ic.test({ left, right, group: obs }, { method: 'pclt' }).statistic;
  let ge = 0, tot = 0;
  const lab = new Array(11);
  const place = (i, nx, ny, nz) => {
    if (i === 11) { tot++; if (ic.test({ left, right, group: lab }, { method: 'pclt' }).statistic >= q0 - 1e-9 * Math.max(1, q0)) ge++; return; }
    if (nx) { lab[i] = 'x'; place(i + 1, nx - 1, ny, nz); }
    if (ny) { lab[i] = 'y'; place(i + 1, nx, ny - 1, nz); }
    if (nz) { lab[i] = 'z'; place(i + 1, nx, ny, nz - 1); }
  };
  place(0, 5, 4, 2);
  assert.equal(tot, 6930);
  const pe = ge / tot, nmc = 99999;
  for (const seed of [1, 2]) {
    const r = ic.test({ left, right, group: obs }, { method: 'exact.mc', nmc, seed });
    assert.ok(Math.abs(r.p - pe) <= 4 * Math.sqrt(pe * (1 - pe) / nmc) + 1 / nmc, `seed ${seed}: ${r.p} vs exact ${pe}`);
  }
});

test('ph refuses collinear design columns; one-level group with x; x: null ignored by test', () => {
  const d = dataOf(cases.get('ic3.ph.xonly250').args[0]);
  assert.deepEqual(ic.ph({ ...d, x: { ...d.x, one: d.left.map(() => 3) } }), { ok: false, reason: 'collinear', term: 'one' });
  assert.deepEqual(ic.ph({ ...d, x: { ...d.x, age2: d.x.age.map((v, i) => 2 * v - d.x.sex[i]) } }), { ok: false, reason: 'collinear', term: 'age2' });
  const g = d.left.map((_, i) => (i % 2 ? 'p' : 'q'));
  assert.equal(ic.ph({ ...d, group: g, x: { q2: g.map((v) => +(v === 'q')) } }).reason, 'collinear');
  const r1 = ic.ph({ ...d, group: d.left.map(() => 'only') }), r2 = ic.ph(d);
  assert.ok(r1.ok && r2.ok);
  near('one-level group adds nothing', r1.logLik, r2.logLik, 1e-12);
  const d2 = dataOf(cases.get('ic3.exact.logrank2').args[0]);
  assert.ok(ic.test({ ...d2, x: null }).ok);
});
