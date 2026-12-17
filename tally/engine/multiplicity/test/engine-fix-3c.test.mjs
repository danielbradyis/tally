// Job engine-fix-3c: row left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md), found in
// docs/jobs/engine-review-2026-11-29/verify-out-edge4/m1-partial-offset.mjs. R 4.3.3 (cor.test; residuals of lm).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDist, partialCorrelation } from '../partial.mjs';

await loadDist();
const near = (got, want, label, rel = 1e-9) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, R ${want}`);
const y = [2, 1, 4, 3, 6, 5, 8, 7, 10, 9], seq = (o) => y.map((_, i) => o + i + 1);

test('partial.mjs: a column on a large offset correlates as the same column at 0 (cor.test: r 0.939393939394, t 7.75, p 5.48405299851e-05)', () => {
  for (const o of [0, 1.7e9, 1e11, 1e14]) { // 1e11 was refused x_explained_by_covariates; 1.7e9 gave r 0.9393939449
    const r = partialCorrelation({ x: seq(o), y }); assert.equal(r.ok, true, 'x + ' + o + ': ' + r.reason);
    near(r.partial.r, 0.939393939394, 'r at ' + o); near(r.partial.t, 7.75, 't at ' + o, 1e-8); near(r.partial.p, 5.48405299851e-05, 'p at ' + o, 1e-7);
  }
  for (const o of [0, 1e11]) { // the covariate on an offset was refused covariates_collinear; partial r by lm residuals: 0.0167225015523
    const r = partialCorrelation({ x: [3, 1, 4, 1, 5, 9, 2, 6, 5, 3], y, z: [seq(o)] }); assert.equal(r.ok, true, 'z + ' + o + ': ' + r.reason);
    near(r.partial.r, 0.0167225015523, 'partial r at ' + o); near(r.partial.p, 0.965941137338, 'partial p at ' + o, 1e-7);
  }
  // a constant column is still refused, at any level
  assert.equal(partialCorrelation({ x: y.map(() => 0.1), y }).ok, false); assert.equal(partialCorrelation({ x: y.map(() => 1e11 + 0.1), y }).ok, false);
  assert.equal(partialCorrelation({ x: [3, 1, 4, 1, 5, 9, 2, 6, 5, 3], y, z: [y.map(() => 7.3)] }).reason, 'covariates_collinear');
});

test('partial.mjs: values near the largest double do not overflow in the centring (fix round 1; R on x / 1e308: partial r -0.0297809874584, p 0.9393754927)', () => {
  const x = [1.7e308, 1.6e308, 1.5e308, 1.4e308, 1.3e308, 1.2e308, 1.1e308, 1.0e308, 0.9e308, -1.7e308], yy = [1, 9, 7, 2, 5, 6, 4, 6, 6, 5], z = [[3, 1, 4, 1, 5, 9, 2, 6, 5, 3]];
  for (const k of [1, 0.1, 1e-308, 1e-320]) { // k = 1 was refused (x - mean overflowed); main gave -0.02978
    const r = partialCorrelation({ x: x.map((v) => v * k), y: yy, z }); assert.equal(r.ok, true, 'x times ' + k + ': ' + r.reason);
    near(r.partial.r, -0.0297809874584, 'partial r, x times ' + k); near(r.partial.p, 0.9393754927, 'p', 1e-7);
  }
  near(partialCorrelation({ x: x.map((v) => v * 1e-308 * 1e-310), y: yy, z }).partial.r, -0.0297809874584, 'subnormal x', 1e-9);
  const s = partialCorrelation({ x: yy, y: x, z: [x.map((v) => -v / 3)] }); assert.equal(s.ok, false); // y and the covariate both huge and proportional: refused, not NaN
});
