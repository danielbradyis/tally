// nct.mjs: the noncentral t integrated from its definition (used only where the distribution module gives no answer:
// df above 10,000 or |noncentrality| above 100) against the module itself inside its domain (the module is checked
// against mpmath, ../../distributions/NOTES-EDGES.md), and the checks that turn a failed search into "no interval".
// Run: node --test engine/results/test/nct.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load as loadBoost } from '../../distributions/module/tally_dist.mjs';
import { createNct } from '../nct.mjs';
import '../../../source/web/stats.js';

const B = await loadBoost(), Stats = globalThis.Stats;
const N = createNct({ B, Stats }), integralOnly = createNct({ B: { ...B, nct_cdf: () => NaN }, Stats });

test('cdf by integration = the module\'s noncentral t, to 1e-10 absolute, df 2 to 10,000', () => {
  for (const df of [2, 3, 4.5, 9, 18, 100, 2000, 10000]) for (const t of [-5, 0.3, 2, 10, 30, 60]) for (const delta of [-3, 0, 1.5, t, t + 2, t - 2]) {
    if (Math.abs(delta) > 100) continue;
    const a = B.nct_cdf(t, df, delta), b = N.cdfIntegral(t, df, delta);
    assert.ok(Math.abs(a - b) <= 1e-10, `t ${t}, df ${df}, delta ${delta}: module ${a}, integral ${b}`);
  }
});
test('interval limits from the integral alone = those from the module, to 1e-9 relative', () => {
  for (const df of [2, 3, 4, 9, 18, 100, 2000, 10000]) for (const t of [0.3, 2, 10, 30, 60]) {
    const a = N.interval(t, df, 0.95).limits, b = integralOnly.interval(t, df, 0.95).limits;
    assert.ok(a && b, `t ${t}, df ${df}`);
    for (const i of [0, 1]) assert.ok(Math.abs(a[i] - b[i]) <= 1e-9 * Math.max(1, Math.abs(a[i])), `t ${t}, df ${df}: ${a} against ${b}`);
    assert.ok(a[0] < t && t < a[1]);
  }
});
test('outside the module\'s domain the cdf is a probability that falls as the noncentrality rises; at df 1e6 it is close to the normal value', () => {
  let last = 1;
  for (let delta = 150; delta <= 300; delta += 10) { const v = N.cdf(223.6, 18, delta); assert.ok(v >= 0 && v <= 1 && v <= last, `delta ${delta}: ${v}`); last = v; }
  assert.ok(Math.abs(N.cdf(1.2, 1e6, 0.7) - B.norm_cdf(0.5)) < 1e-6);
});
test('no interval rather than a wrong one: a cdf that is not finite, or an integral too fine to compute, gives limits null with a reason', () => {
  const broken = createNct({ B: { ...B, nct_cdf: () => NaN, norm_cdf: () => NaN }, Stats });
  assert.deepEqual(broken.interval(3, 20, 0.95), { limits: null, ciReason: 'noncentral_t_not_computable' });
  assert.ok(Number.isNaN(N.cdfIntegral(1e9, 5, 1e9)), 'too many panels');
  assert.deepEqual(N.interval(1e9, 5, 0.95), { limits: null, ciReason: 'noncentral_t_not_computable' });
  for (const bad of [[NaN, 5, 1], [1, 0, 1], [1, 5, Infinity], [1, Infinity, 1]]) assert.ok(Number.isNaN(N.cdfIntegral(...bad)));
});
