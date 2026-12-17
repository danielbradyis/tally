// engine-fix-1 job D (item 7 of tally/docs/jobs/engine-confirm-1/CONFIRM.md). Permanent tests, written before the fix.
// predict() with no `at` averages over the fit's own rows. With no predictor (terms: []) it took n = 1 but still
// divided by the fit's 8 rows: 0.0469, 0.0313, 0.0469. References (intercept-only-refs.R, R 4.3.3): nnet::multinom
// 0.3750001 0.25 0.3749999; MASS::polr 0.3750003 0.2499997 0.375; ordinal::clm 0.375 0.25 0.375 (CONFIRM.md);
// SE of an observed proportion sqrt(p(1 - p)/n) = 0.1711632992, 0.1530931089, 0.1711632992.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createOrdinal } from '../ordinal.mjs';
const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url)));
const ord = createOrdinal({ la, dist: await loadDist() });
const near = (got, want, tol, label) => got.forEach((g, k) => assert.ok(Math.abs(g - want[k]) <= tol, `${label}[${k}]: got ${g}, expected ${want[k]}`));
const data = { y: ['a', 'a', 'a', 'b', 'b', 'c', 'c', 'c'] };
const P = [0.375, 0.25, 0.375], SE = [0.1711632992, 0.1530931089, 0.1711632992];

test('item 7: intercept-only multinomial, predict averages over the 8 rows (nnet 0.375, 0.25, 0.375)', () => {
  const f = ord.multinomial({ response: 'y', terms: [] }, data);
  assert.equal(f.ok, true);
  const p = ord.predict(f);
  assert.equal(p.ok, true);
  assert.equal(p.n, 8);
  near(p.average.estimate, P, 1e-6, 'estimate');
  near(p.average.se, SE, 1e-6, 'se');
  assert.ok(Math.abs(p.average.estimate.reduce((s, v) => s + v, 0) - 1) < 1e-9);
});
test('item 7: intercept-only cumulative logit, predict averages over the 8 rows (polr, clm 0.375, 0.25, 0.375)', () => {
  const f = ord.fit({ response: 'y', terms: [], link: 'logit', levels: ['a', 'b', 'c'] }, data);
  assert.equal(f.ok, true);
  const p = ord.predict(f);
  assert.equal(p.ok, true);
  assert.equal(p.n, 8);
  near(p.average.estimate, P, 1e-6, 'estimate');
  near(p.average.se, SE, 1e-6, 'se');
});
test('item 7: case weights still count: weighted rows give the weighted proportions', () => {
  // 3 rows a (weight 1 each), 1 row b (weight 2), 1 row c (weight 3): proportions 3/8, 2/8, 3/8 by arithmetic
  const f = ord.multinomial({ response: 'y', terms: [], weights: 'w' }, { y: ['a', 'a', 'a', 'b', 'c'], w: [1, 1, 1, 2, 3] });
  assert.equal(f.ok, true);
  const p = ord.predict(f);
  assert.equal(p.n, 5);
  near(p.average.estimate, P, 1e-6, 'estimate');
});
// Experimental units (TALLY-RULES 4): 18 larvae inside 6 cages. The rows averaged are larvae (n = 18); the units are the
// cages, named on the fit (clusters 6, df 5), and the clustered SE must be the cage-level one, not the larva-level one.
// R base arithmetic (intercept-only-refs.R): p = 7/18, 4/18, 7/18; model SE 0.1149043856, 0.0979907893, 0.1149043856;
// cluster SE sqrt(G/(G - 1) sum over cages of (sum of residuals)^2)/n = 0.1659793785, 0.09021642423, 0.1313814608.
test('item 7, nested data: larvae inside cages: n counts larvae, the fit names 6 cages, cluster SE is the cage-level one', () => {
  const cage = [1, 1, 1, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 6, 6, 6, 6].map((c) => 'cage' + c);
  const y = ['a', 'a', 'b', 'a', 'c', 'b', 'b', 'c', 'c', 'a', 'a', 'a', 'c', 'c', 'a', 'b', 'c', 'c'];
  const f = ord.multinomial({ response: 'y', terms: [], cluster: 'cage' }, { y, cage });
  assert.equal(f.ok, true);
  assert.equal(f.cluster.clusters, 6); assert.equal(f.cluster.df, 5);
  const pm = ord.predict(f), pc = ord.predict(f, { vcov: 'cluster', interval: 'wald' });
  assert.equal(pm.n, 18); assert.equal(pc.n, 18);
  // every predict result on a clustered fit names the cages beside n; the model SE (each larva taken as independent)
  // is only given with a warning, the cage-level SE without one
  assert.equal(pm.clusters, 6); assert.equal(pc.clusters, 6);
  assert.equal(pm.vcov, 'model'); assert.deepEqual(pm.warnings, ['model-se-ignores-clusters']);
  assert.equal(pc.vcov, 'cluster'); assert.deepEqual(pc.warnings ?? [], []);
  const asked = ord.predict(f, { vcov: 'model' }), atRow = ord.predict(f, { at: {} });
  assert.deepEqual(asked.warnings, ['model-se-ignores-clusters']); assert.equal(asked.clusters, 6);
  assert.equal(atRow.clusters, 6); assert.deepEqual(atRow.warnings, ['model-se-ignores-clusters']);
  // a fit without clusters carries neither
  const plain = ord.predict(ord.multinomial({ response: 'y', terms: [] }, { y }));
  assert.equal(plain.clusters, undefined); assert.equal(plain.warnings, undefined);
  near(pm.average.estimate, [7 / 18, 4 / 18, 7 / 18], 1e-6, 'estimate');
  near(pm.average.se, [0.1149043856, 0.0979907893, 0.1149043856], 1e-6, 'model se');
  near(pc.average.estimate, [7 / 18, 4 / 18, 7 / 18], 1e-6, 'estimate (cluster)');
  near(pc.average.se, [0.1659793785, 0.09021642423, 0.1313814608], 1e-6, 'cluster se');
  // fewer than 5 cages: refused, never analysed as 18 independent larvae
  const few = ord.multinomial({ response: 'y', terms: [], cluster: 'cage' }, { y, cage: cage.map((c) => (c > 'cage4' ? 'cage4' : c)) });
  assert.equal(few.ok, false); assert.equal(few.reason, 'too-few-clusters');
});
