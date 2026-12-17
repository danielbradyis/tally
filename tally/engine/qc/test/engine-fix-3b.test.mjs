// Faults confirmed in docs/jobs/engine-review-2026-11-29/verify-out-edge5 (qc3, qc5, qc6, qc8; re-checked in
// verify-out-recheck2) and fixed in job engine-fix-3b. Reference values are those of that folder's REPORT.md
// (R bootf2 for f2, R lm for the interval and the poolability F).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createOot } from '../oot.mjs';
import { dissolution } from '../dissolution.mjs';
import { multiVari } from '../multivari.mjs';
import * as RU from '../rules.mjs';

const near = (got, want, label, rel = 1e-6) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, reference ${want}`);
const pert = [1, -1, 0.5, -0.5, 0.8, -0.8, 0.3, -0.3, 0.6, -0.6, 0.2, -0.2];
const mk = (means, zeroFirst) => pert.map((p) => means.map((m, j) => (zeroFirst && j === 0 ? 0 : m + p)));

test('dissolution.mjs: a time point where every unit is 0 has CV 0, and f2 is given (R bootf2: 69.367)', () => {
  const z = dissolution(mk([0, 30, 55, 75, 80], true), mk([0, 25, 50, 70, 78], true), {});
  assert.deepEqual(z.cv[0], { ref: 0, test: 0 }); near(z.f2, 69.367, 'f2', 1e-5); // was CV NaN, f2 null
});
test('dissolution.mjs 85 % cut: kept, the point where BOTH means reach 85 % (dissolution.mjs header "above85"); the result names the rule', () => {
  const b = dissolution(mk([30, 55, 75, 88, 93, 96, 98]), mk([20, 40, 58, 72, 84, 90, 95]), { truncateAt85: true });
  assert.equal(b.pointsUsed, 6); near(b.f2, 44.530, 'f2', 1e-5); assert.equal(b.rule85, 'both_means_at_or_above_limit'); // bootf2 (either product): 4 points, 41.514
});
test('multivari.mjs: 500,000 values run (was RangeError: call stack)', () => {
  const n = 500000, y = Array.from({ length: n }, (_, i) => Math.sin(i)), f = Array.from({ length: n }, (_, i) => (i % 2 ? 'a' : 'b'));
  const cells = multiVari(y, [f]).levels[0];
  for (const c of cells) { assert.equal(c.n, 250000); near(c.min, -1, 'min', 1e-9); near(c.max, 1, 'max', 1e-9); }
});
test('rules.mjs kOfM at the start of the chart: kept, a window counts once it is full (the R chains of the run-rule ARL tests use the same rule)', () => {
  // the review asked for WE2 at point 2 of 2.5, 2.6, ...; that shortens the zero-state run-rule ARL (9.4515 in the independent R chain of
  // arl tests "run-rule ARL ... against separate R chains (zero state)") to 9.2219, so the full-window rule stays
  assert.deepEqual(RU.runRules([2.5, 2.6, 0.1, 0.2, 0.0], { center: 0, sigma: 1 }, { ruleSet: 'westernElectric' }).rules.WE2, []);
  assert.deepEqual(RU.runRules([0, 2.5, 2.6, 0.1, 0.2, 0.0], { center: 0, sigma: 1 }, { ruleSet: 'westernElectric' }).rules.WE2, [2]);
});
test('oot.mjs: the interval scales with the values (R lm predict: 4.659552, 6.240448 at any scale); exact lines give no poolability F', async () => {
  const O = createOot({ dist: await load() }), t = [0, 3, 6, 9, 12, 18], y = [5.0, 5.2, 5.1, 5.4, 5.3, 5.6];
  for (const s of [1, 1e-13]) { const p = O.withinBatch(t.map((tt, i) => ({ time: tt, value: y[i] * s }))).points[4]; near(p.lo / s, 4.659552, 'lo at ' + s); near(p.hi / s, 6.240448, 'hi at ' + s); } // 1e-13: was null, no_scatter
  const rows = [];
  for (const batch of ['A', 'B', 'C']) for (const tt of [0, 3, 6, 9, 12]) rows.push({ batch, time: tt, value: 99.7 - 0.13 * tt });
  rows.push({ batch: 'N', time: 0, value: 99.7 }, { batch: 'N', time: 3, value: 99.7 - 0.39 });
  const pl = O.pooled(rows, { newBatch: 'N', model: 'common_line' }).poolability;
  assert.ok(JSON.stringify(pl).includes('"F":null') && !/"F":\d/.test(JSON.stringify(pl)), JSON.stringify(pl).slice(0, 300)); // was F 5, p 0.0217 on some exact-line sets
});
