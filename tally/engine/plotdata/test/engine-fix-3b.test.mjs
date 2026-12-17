// Fault confirmed in docs/jobs/engine-review-2026-11-29 (re-checked in verify-out-recheck2) and fixed in job engine-fix-3b.
// verify-out-edge6/f02-ols.mjs: R lm on a near-exact line (data and R's sigma and SE in engine-fix-3b-ols.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
const P = await load(), d = JSON.parse(readFileSync(new URL('engine-fix-3b-ols.json', import.meta.url), 'utf8'));
test('plotdata ols: residual SD and slope SE on a near-exact line (R lm)', () => {
  const s = P.scatterFit(d.x, d.y, { grid: 3 }), f = s.fit ?? s, R = (v) => (Array.isArray(v) ? v[0] : v);
  assert.ok(Math.abs((s.sigma ?? f.sigma) / R(d.sigma) - 1) < 1e-6, 'sigma ' + (s.sigma ?? f.sigma));     // was 1.19209e-7 for 1.10096e-7
  assert.ok(Math.abs((s.seSlope ?? f.seSlope) / R(d.seSlope) - 1) < 1e-6, 'seSlope ' + (s.seSlope ?? f.seSlope)); // was 1.31245e-8 for 1.21212e-8
});
