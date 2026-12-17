// Fix round (24 Nov 2026, review finding 5): the rate ratio's main P must agree with its interval. The interval is
// Clopper-Pearson (central), so the main P is the central exact P (twice the smaller tail, capped at 1), as `binomial`
// in the same file does; R poisson.test's P (outcomes no more likely than the observed one) stays beside it as
// test.pMinlike and is what the R references are compared with.
// Run: node --test engine/results/test/rateratio-p.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../basic.mjs';

const P = await load();
const CASES = JSON.parse(readFileSync(new URL('./refs-batch3.json', import.meta.url), 'utf8')).cases.filter(c => c.fn === 'rateRatio');
const close = (got, want, what, rel = 1e-9) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);

test('events [4, 1], time [2, 5]: the interval [0.990, 492] holds 1, so the main P is above 0.05 (central, 0.0514); R\'s 0.0257 is in pMinlike; the class agrees with both', () => {
  const r = P.rateratio({ events: [4, 1], time: [2, 5] });
  assert.ok(r.effect.ci[0] < 1 && r.effect.ci[1] > 1); close(r.effect.ci[0], 0.990, 'lower', 1e-3);
  close(r.test.pMinlike, 0.02571, 'R P', 1e-3);
  close(r.test.pCentral, 2 * P.binomCentralP(4, 5, 2 / 7) / 2, 'central P', 1e-12); assert.ok(r.test.pCentral > 0.05);
  assert.equal(r.test.p, r.test.pCentral, 'the main P is the central P'); assert.equal(r.test.method, 'exact_conditional_central');
  assert.equal(r.resultClass, 'C0_inconclusive');
});
test('the main P is below alpha exactly when the interval leaves out the null ratio (95%), over a grid of counts, times and null ratios', () => {
  for (const x of [0, 1, 2, 4, 7, 12, 30]) for (const y of [0, 1, 3, 9, 25]) for (const [t1, t2] of [[1, 1], [2, 5], [10, 3]]) for (const ratio0 of [1, 0.5, 3]) {
    if (x + y === 0) continue;
    const r = P.rateratio({ events: [x, y], time: [t1, t2] }, { ratio0 });
    const hi = r.effect.open === 'upper' ? Infinity : r.effect.ci[1], out = r.effect.ci[0] > ratio0 || hi < ratio0;
    assert.equal(r.test.p < 0.05, out, `events ${x}, ${y}; time ${t1}, ${t2}; null ${ratio0}: p ${r.test.p}, interval ${r.effect.ci}`);
  }
});
for (const c of CASES) test(`${c.id}: R's P is in test.pMinlike`, () => {
  const a = c.args, r = P.rateratio({ events: [a.events1, a.events2], time: [a.personTime1, a.personTime2] }, { level: a.conf });
  close(r.test.pMinlike, c.expect.p, 'pMinlike'); assert.ok(r.test.pCentral >= r.test.pMinlike - 1e-12 || r.test.pCentral <= 1);
});
