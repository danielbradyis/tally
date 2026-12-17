// Faults confirmed against R in docs/jobs/engine-review-2026-11-29 (re-checked in verify-out-recheck2) and fixed in job engine-fix-3b.
// verify-out-edge5/cal1-dfmax.mjs and cal1-dfmax.R (R lm, summary and confint).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createCalibration } from '../weighted.mjs';
test('weighted.mjs: t, not the normal limit, above 1e4 df (lm: p 0.04644516035, slope lower limit 0.000156796359903)', async () => {
  const C = createCalibration({ dist: await load() }), n = 10010, x = [], y = [];
  for (let i = 0; i < n; i++) { const xv = 1 + (i % 5); x.push(xv); y.push(0.01 * xv + 0.02 * (xv === 3 ? 1 : 0) + Math.sin(i * 1.7)); }
  const r = C.fit(x, y, {});
  assert.ok(Math.abs(r.pSlope - 0.04644516035) < 1e-9, 'p ' + r.pSlope);                       // was 0.0464180
  assert.ok(Math.abs(r.slopeCi[0] - 0.000156796359903) < 1e-11, 'lower ' + r.slopeCi[0]);      // was 1.57981e-4
  assert.ok(Math.abs(r.slopeCi[1] - 0.019751447253834) < 1e-11, 'upper ' + r.slopeCi[1]);
});
