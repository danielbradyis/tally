// permutation and power through the front door (index.mjs -> permpower.mjs). MIT, Copyright (c) 2026 Daniel Brady.
// Wiring only, so every number is checked against the reference the wired module's own test uses:
//   perm.two.1: brute force in base R, every relabelling (resampling/test/refs.json, made by refs.R; as permutation.test.mjs);
//   G7.power.1 and G7.powerAnova.1: statsmodels (docs/research/2026-11-16 R reference values/refs-2.json; as power/test/power.test.mjs);
//   detectable: power/power.mjs tDetectable itself (checked in power/test/detectable.test.mjs) on the pooled SD.
// Holm: the step-down rule of Holm (1979), written out here for three P values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { loadPower } from '../../power/power.mjs';

const A = await load(), P = await loadPower();
const RP = JSON.parse(readFileSync(new URL('../../resampling/test/refs.json', import.meta.url), 'utf8')).cases.find(c => c.id === 'perm.two.1');
const G7 = Object.fromEntries(JSON.parse(readFileSync(new URL('../../../docs/research/2026-11-16 R reference values/refs-2.json', import.meta.url), 'utf8'))
  .cases.filter(c => /^G7\.power/.test(c.id)).map(c => [c.id, c.expect]));
const close = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${label}: ${got} vs ${want}`);
const X = { name: 'x', values: RP.x }, Y = { name: 'y', values: RP.y };

test('permutation, two groups: group 2 minus group 1, exact count as base R', () => {
  const r = A.permutation([Y, X]);
  assert.equal(r.ok, true); assert.equal(r.analysis, 'permutation');
  assert.equal(r.test.method, 'exact'); assert.equal(r.test.permutations, RP.total);
  assert.equal(r.test.count, RP.countTwoSided); assert.equal(r.test.p, RP.countTwoSided / RP.total);
  close(r.effect.estimate, RP.statistic, 1e-12, 'mean difference');
  assert.deepEqual(r.effect.of, ['x', 'y']); assert.equal(r.effect.ci, null);
  assert.equal(r.seed, 1); assert.equal(r.test.seed, null);   // exact: no draws, the default seed still recorded
  assert.equal(A.permutation([Y, X], { alternative: 'greater' }).test.count, RP.countGreater);
});

test('permutation, Monte Carlo: the seed is recorded and repeats the result', () => {
  const o = { exactLimit: 0, draws: 999, seed: 11 };
  const r = A.permutation([Y, X], o);
  assert.equal(r.test.method, 'monte-carlo'); assert.equal(r.seed, 11); assert.equal(r.test.seed, 11);
  assert.deepEqual(A.permutation([Y, X], o), r);
  assert.ok(Math.abs(r.test.count / 999 - RP.countTwoSided / RP.total) < 4 * r.test.mcSe + 1e-12);
});

test('permutation, three groups: every pair, Holm over the pairs', () => {
  const Z = { name: 'z', values: RP.x.map(v => v + 1) };
  const r = A.permutation([Y, X, Z]);
  assert.equal(r.ok, true); assert.equal(r.test, null); assert.equal(r.testReason, 'pairs_only_no_overall_permutation_statistic');
  assert.deepEqual(r.effect.family, { adjustment: 'holm', size: 3, of: 'all_pairs' });
  assert.deepEqual(r.effect.pairs.map(q => q.of), [['x', 'y'], ['z', 'y'], ['z', 'x']]);
  assert.equal(r.effect.pairs[0].count, RP.countTwoSided);   // pair x - y is the base R case
  const p = r.effect.pairs.map(q => q.p), order = [0, 1, 2].sort((a, b) => p[a] - p[b]), want = [];
  let run = 0;
  order.forEach((i, rank) => { run = Math.max(run, Math.min(1, (3 - rank) * p[i])); want[i] = run; });
  r.effect.pairs.forEach((q, i) => close(q.pHolm, want[i], 1e-15, 'Holm ' + i));
});

test('power, two groups: planned difference as statsmodels G7.power.1 (two-sample t, d 0.5)', () => {
  const g = [{ name: 'a', values: Array.from({ length: 64 }, (_, i) => i % 7) }, { name: 'b', values: Array.from({ length: 64 }, (_, i) => i % 5) }];
  const r = A.power(g, { difference: 0.5, sd: 1 }), e = G7['G7.power.1'];
  assert.equal(r.ok, true); assert.equal(r.planning.pairs, 1); assert.equal(r.planning.n, 64);
  close(r.planned.nNeededExact, e['nPerGroup.exact'], 1e-6, 'n exact'); assert.equal(r.planned.nNeeded, e.nPerGroup);
  close(r.planned.powerAtN, e['power.at64'], 1e-6, 'power at 64');
  assert.equal(r.observedPower, null);
});

test('power, four groups: planned means as statsmodels G7.powerAnova.1 (k 4, f 0.25); detectable is tDetectable on the pooled SD', () => {
  const g = ['a', 'b', 'c', 'd'].map((name, j) => ({ name, values: [1, 2, 3, 4, 5, 6].map(v => v * (1 + j / 10)) }));
  const r = A.power(g, { means: [-0.25, -0.25, 0.25, 0.25], sd: 1 }), e = G7['G7.powerAnova.1'];
  close(r.overall.f, 0.25, 1e-12, 'f');
  close(r.overall.nNeededExact, e['nPerGroup.exact'], 1e-6, 'n exact'); assert.equal(r.overall.nNeeded, e.nPerGroup);
  close(r.overall.powerAtNNeeded, e['power.atN'], 1e-6, 'power at n');
  const ss = g.reduce((s, x) => { const m = x.values.reduce((a, v) => a + v, 0) / 6; return s + x.values.reduce((a, v) => a + (v - m) ** 2, 0); }, 0);
  const sd = Math.sqrt(ss / 20);
  close(r.planning.sd, sd, 1e-14, 'pooled SD'); assert.equal(r.planning.sdDf, 20); assert.equal(r.planning.pairs, 6);
  assert.deepEqual(r.detectable, P.tDetectable({ n: 6, sd: r.planning.sd, sdDf: 20, alpha: 0.05, comparisons: 6, power: 0.8 }));
  assert.equal(r.planned, null); assert.equal(r.plannedReason, 'no_planned_difference');
});

test('refusals, never throws', () => {
  for (const id of ['permutation', 'power']) {
    assert.equal(A[id]([X]).reason, 'wrong_number_of_groups', id);
    assert.equal(A[id]([X, { name: 'm', values: [1, null, 3] }]).reason, 'missing_values', id);
    assert.equal(A[id]([X, { name: 'm', values: [1, 'a', 3] }]).reason, 'values_not_numbers', id);
    assert.equal(A[id]([X, { name: 'm', values: [1] }]).reason, 'fewer_than_2_units', id);
  }
  assert.equal(A.power([{ name: 'a', values: [2, 2] }, { name: 'b', values: [3, 3] }]).reason, 'no_spread');
});
