// Fault confirmed against R in docs/jobs/engine-review-2026-11-29/verify-out-edge3 (glm2.mjs, glm2.R; re-checked in
// verify-out-recheck2) and fixed in job engine-fix-3b.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createLrTest } from '../lrtest.mjs';
test('lrtest.mjs: a model with no free parameter is accepted (Poisson, mean fixed at 1 against the fitted mean; R: 10.82934, p 0.00099904)', async () => {
  const lr = createLrTest({ dist: await loadDist() }), x = [3, 1, 4, 1, 5], mx = 14 / 5;
  const lfact = (k) => { let s = 0; for (let i = 2; i <= k; i++) s += Math.log(i); return s; };
  let l0 = 0, l1 = 0; for (const v of x) { l0 += -1 - lfact(v); l1 += v * Math.log(mx) - mx - lfact(v); }
  const r = lr.test({ logLik: l0, npar: 0 }, { logLik: l1, npar: 1 });
  assert.equal(r.ok, true); assert.ok(Math.abs(r.statistic - 10.82934) < 1e-5); assert.ok(Math.abs(r.p - 0.00099904) < 1e-8); // was refused bad-model
  assert.equal(lr.test({ logLik: l0, npar: -1 }, { logLik: l1, npar: 1 }).ok, false);
});
