// Row 2.15 (job stats-g2-s2, 10 Dec 2026): the engine's Brunner-Munzel test (superiority.mjs brunnerMunzelTest, front door
// brunnermunzel) against R 4.3.3 brunnermunzel 2.0 (estimate, se, df: refs-superiority-bm-r.json; interval: refs-superiority.json bm_t)
// and the P of refs-brunnermunzel-p.json (mpmath 50 digits from R's statistic and df, make_refs_brunnermunzel_p.py); then statistic, df and P against
// SciPy 1.18.1 stats.brunnermunzel (refs-brunnermunzel-scipy.json, make_refs_brunnermunzel_scipy.py, made after the engine's answers were committed).
// Run: node --test test/brunnermunzel.test.mjs (from tally/engine/results). MIT, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const json = n => JSON.parse(readFileSync(new URL('./' + n, import.meta.url), 'utf8'));
const DATA = json('refs-superiority.json'), RB = json('refs-superiority-bm-r.json').cases, P = json('refs-brunnermunzel-p.json').cases, SP = json('refs-brunnermunzel-scipy.json');
const A = await load();
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol + 1e-9 * Math.abs(want), `${what}: ${got} vs ${want}`);
const two = c => [{ name: 'first', values: c.a }, { name: 'second', values: c.b }];

for (const [id, c] of Object.entries(DATA)) test(`brunnermunzel, ${id}: as R brunnermunzel 2.0`, () => {
  const r = A.brunnermunzel(two(c), {}), ref = P[id];
  if (!ref || ref.test === null) { assert.equal(r.ok, false); assert.equal(r.reason, 'no_placement_spread'); return; }
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'brunner_munzel'); assert.deepEqual(r.effect.of, [1, 0]);
  near(r.effect.estimate, RB[id].bm_package_estimate, 1e-12, 'estimate');
  near(r.effect.se, RB[id].bm_package_se, 1e-10, 'se'); near(r.effect.df, RB[id].bm_package_df, 1e-8, 'df');
  near(r.effect.ci[0], c.bm_t[0], 1e-8, 'lower'); near(r.effect.ci[1], c.bm_t[1], 1e-8, 'upper');
  near(r.test.value, ref.statistic, 1e-8, 'statistic'); near(r.test.p, ref.p, 1e-8, 'P');
  assert.equal(r.test.sided, 'two'); assert.deepEqual(r.counts.byGroup, [c.a.length, c.b.length]);
});

test('brunnermunzel: groups swapped give 1 - estimate and the same P; refusals in codes', () => {
  const c = DATA.ties_poisson, r = A.brunnermunzel(two(c), {}), s = A.brunnermunzel([{ name: 's', values: c.b }, { name: 'f', values: c.a }], {});
  near(s.effect.estimate, 1 - r.effect.estimate, 1e-12, 'swapped estimate'); near(s.test.p, r.test.p, 1e-12, 'swapped P');
  assert.equal(A.brunnermunzel([{ name: 'a', values: [1] }, { name: 'b', values: [2, 3] }], {}).reason, 'fewer_than_2_units');
  assert.equal(A.brunnermunzel([{ name: 'a', values: [1, 2] }], {}).reason, 'wrong_number_of_groups');
  assert.equal(A.brunnermunzel(two(c), { trim: 0.2 }).reason, 'bad-option');
  assert.equal(A.brunner_munzel, A.brunnermunzel);
});

for (const [id, c] of Object.entries(DATA)) test(`brunnermunzel, ${id}: as SciPy ${SP.scipy} stats.brunnermunzel`, () => {
  const r = A.brunnermunzel(two(c), {}), ref = SP.cases[id];
  if (ref.test === null) { assert.equal(r.ok, false); assert.equal(r.reason, 'no_placement_spread'); return; }
  assert.equal(r.ok, true, r.reason);
  near(r.test.value, ref.statistic, 1e-10, 'statistic'); near(r.test.df, ref.df, 1e-10, 'df'); near(r.test.p, ref.p, 1e-10, 'P');
});
