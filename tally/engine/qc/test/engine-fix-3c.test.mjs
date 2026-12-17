// Job engine-fix-3c: rows left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md). Each test names its reference.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createArl } from '../arl.mjs';

const dist = await load(), A = createArl({ dist });
const near = (got, want, label, rel = 1e-6) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, reference ${want}`);

test('arl.mjs cusum with a very long in-control run length: never negative, and in step with Siegmund (1985) as at small h', () => {
  // R spc 0.7.2 xcusum.arl(0.5, 10, 0, r = 60): 140264.9795 (spc itself loses digits from h = 25: 4.587e11 at r = 60, 4.585e11 at r = 100,
  // and gives -5.8e13 at h = 40). Siegmund: (exp(2k(h + 1.166)) - 2k(h + 1.166) - 1) / (2 k^2); the chain is 0.9922 to 0.9924 of it at h 10 to 25.
  const siegmund = (k, h) => (Math.exp(2 * k * (h + 1.166)) - 2 * k * (h + 1.166) - 1) / (2 * k * k);
  near(A.cusum({ k: 0.5, h: 10 }).arl, 140264.9795, 'h 10, spc', 1e-6);
  near(A.cusum({ k: 0.5, h: 25 }).arl, 4.586e11, 'h 25, spc', 1e-3);
  let before = 0;
  for (const h of [10, 20, 25, 30, 35, 40, 50]) { // h 35 was 1.75 of Siegmund, h 40 was -1.33e16, h 50 was 1e-6 of Siegmund
    const r = A.cusum({ k: 0.5, h, states: h > 30 ? 400 : 200 }), ratio = r.arl / siegmund(0.5, h); // a wider interval needs a finer grid (200 states at h 50: 0.985)
    assert.ok(r.arl > before, 'rises with h at ' + h); before = r.arl;
    assert.ok(ratio > 0.9915 && ratio < 0.9930, `h ${h}: ratio to Siegmund ${ratio}`);
    assert.ok(r.markov.every((v) => v > 0));
  }
  for (const L of [6, 7, 8, 9]) { const r = A.ewma({ lambda: 0.1, L }); assert.ok(r.arl > 0 && r.markov[0] < r.markov[1] && r.markov[0] > 0.9 * r.markov[1], 'ewma L ' + L + ': the finer grid a little above the coarser'); } // L 8: 7.75e14 against 6.20e14
});

test('arl.mjs ewma with exact limits: too few nodes for the lambda is refused or warned, never a wrong run length without a sign', () => {
  // R spc 0.7.2 xewma.arl(0.05, 3, 0, sided = "two", limits = "vacl", r = 80): 1347.162538; lambda 0.1: 828.6255325
  const ok = A.ewma({ lambda: 0.05, L: 3, limits: 'exact' }); near(ok.arl, 1347.162538, 'lambda 0.05, 160 nodes', 1e-9); assert.equal(ok.approximate, false); assert.equal(ok.warning, undefined);
  near(A.ewma({ lambda: 0.1, L: 3, limits: 'exact' }).arl, 828.6255325, 'lambda 0.1', 1e-9);
  const coarse = A.ewma({ lambda: 0.05, L: 3, limits: 'exact', nodes: 30 }); // the check grid is 2.5e-6 away: was approximate false, no warning
  near(coarse.arl, 1347.162538, '30 nodes', 1e-8); assert.equal(coarse.approximate, true); assert.equal(coarse.warning, 'check_grid_disagrees');
  assert.deepEqual(A.ewma({ lambda: 0.05, L: 3, limits: 'exact', nodes: 20 }), { error: 'nodes_too_few', nodesNeeded: 26, nodesMax: 1000 }); // was 1347.1659 (2.5e-6 off), approximate false
  assert.deepEqual(A.ewma({ lambda: 1e-3, L: 3, limits: 'exact' }), { error: 'nodes_too_few', nodesNeeded: 176, nodesMax: 1000 }); // was 42487.7 (check 85664.7) after 30 s
  assert.equal(A.ewma({ lambda: 2e-4, L: 3, limits: 'exact' }).error, 'nodes_too_few'); // was NaN after 110 s
});
