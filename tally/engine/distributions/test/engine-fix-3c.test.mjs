// Job engine-fix-3c: rows left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md), found in
// docs/jobs/engine-review-2026-11-29/verify-out-edge5/dist2-mvt.mjs. R 4.3.3, mvtnorm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../module/tally_dist.mjs';
import { create } from '../module/tally_mvt.mjs';

const M = create(await load());
const eye = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, k) => (i === k ? 1 : 0)));
const half = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, k) => (i === k ? 1 : 0.5)));
const pairs = (g) => { const C = []; for (let a = 0; a < g; a++) for (let b = a + 1; b < g; b++) C.push(Array.from({ length: g }, (_, i) => (i === a ? 1 : i === b ? -1 : 0))); const S0 = C.map((u) => C.map((v) => u.reduce((s, x, i) => s + x * v[i], 0))); return S0.map((r, i) => r.map((v, k) => v / Math.sqrt(S0[i][i] * S0[k][k]))); };

test('mvt_cdf, one variable with lower above upper: 0, not a negative probability (pmvnorm refuses the limits)', () => {
  assert.equal(M.mvt_cdf([1], [-1], [[1]], Infinity).value, 0); // was -0.682689
  assert.ok(Math.abs(M.mvt_cdf([-1], [1], [[1]], Infinity).value - 0.6826894921370859) < 1e-15);
});
test('maxt_cdf and maxt_quantile above 200 variables with one-factor correlation: (2 pnorm(3) - 1)^201 = 0.580774; pmvt equicorrelated 0.5, df 20: 0.74911 (error 1e-4)', () => {
  assert.ok(Math.abs(M.maxt_cdf(3, eye(201), Infinity, 2).value - 0.580774) < 1e-6); // was NaN
  const v = M.maxt_cdf(3, half(201), 20, 2).value; assert.ok(Math.abs(v - 0.74911) < 5e-4, 'equicorrelated ' + v); // was NaN
  const q = M.maxt_quantile(0.95, half(201), 20, 2).value; assert.ok(Math.abs(M.maxt_cdf(q, half(201), 20, 2).value - 0.95) < 1e-8, 'quantile ' + q); // was NaN
});
test('mvt_cdf with a singular correlation (all pairwise differences): as ptukey(c sqrt 2, groups, df)', () => {
  // ptukey(2.5 * sqrt(2), 3, 20) 0.9468683; ptukey(3 * sqrt(2), 4, Inf) 0.9856422; ptukey(2.8 * sqrt(2), 4, 12) 0.9331920
  for (const [c, g, df, R] of [[2.5, 3, 20, 0.9468683], [3, 4, Infinity, 0.9856422], [2.8, 4, 12, 0.9331920]]) {
    const S = pairs(g), k = S.length, r = M.mvt_cdf(new Array(k).fill(-c), new Array(k).fill(c), S, df, { abseps: 1e-4 }); // was NaN, converged false
    assert.ok(r.converged && r.error <= 1e-4 && Math.abs(r.value - R) < 1e-4, `groups ${g} df ${df}: ${r.value} (error ${r.error}) against ${R}`);
    assert.ok(Math.abs(M.maxt_cdf(c, S, df, 2, { abseps: 1e-4 }).value - R) < 1e-4);
  }
  assert.ok(Number.isNaN(M.mvt_cdf([-1, -1], [1, 1], [[1, 2], [2, 1]], 5).value)); // not a correlation matrix: still refused
});
