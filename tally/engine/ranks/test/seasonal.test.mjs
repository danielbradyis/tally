// Seasonal Kendall test and seasonal Sen slope (seasonal.mjs), partly-b1-ranks. References: hand-worked cases and
// the invariant below; b1_seasonal.json (pymannkendall) is checked in b1_reference.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';
import { seasonalKendall, seasonalSen } from '../seasonal.mjs';

const R = await load();
const near = (g, w, tol, what) => assert.ok(Math.abs(g - w) <= tol * Math.max(1, Math.abs(w)), `${what}: ${g} vs ${w}`);

test('seasonal: by hand, two seasons rising over 3 cycles: S = 6, exact P = 2/36, slope 1 per cycle', () => {
  const y = [1, 10, 2, 11, 3, 12]; // season 1: 1, 2, 3; season 2: 10, 11, 12
  const o = seasonalKendall(y, { period: 2 });
  assert.equal(o.S, 6); assert.equal(o.method, 'exact'); near(o.p, 2 / 36, 1e-14, 'p'); near(o.pGreater, 1 / 36, 1e-14, 'pGreater');
  assert.equal(o.varS, 2 * 11 / 3); assert.equal(o.tau, 1);
  assert.deepEqual(o.seasons.map((q) => q.S), [3, 3]);
  const s = seasonalSen(y, { period: 2 });
  assert.equal(s.slope, 1); near(s.intercept, 6.5 - 2.5 / 2, 1e-14, 'intercept');
});

test('seasonal: with one season it equals the plain Mann-Kendall (exact, tied exact and normal)', () => {
  const cases = [[3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8], [5, 2, 7, 1, 9, 3, 8, 10, 4, 6], Array.from({ length: 70 }, (_, i) => Math.sin(i * 1.7) * 5 + i / 20)];
  for (const y of cases) for (const method of ['auto', 'normal']) {
    const a = seasonalKendall(y, { period: 1, method }), b = R.mannKendall(y, { method });
    assert.equal(a.S, b.S); assert.equal(a.method, b.method);
    near(a.p, b.p, 1e-12, `p ${method}`); near(a.pLess, b.pLess, 1e-12, 'pLess'); near(a.pGreater, b.pGreater, 1e-12, 'pGreater');
    near(a.varS, b.varS, 1e-12, 'varS');
  }
});

test('seasonal: a constant series (12 x 5, period 4) gives p 1 with note no_variation in every method (review note 7)', () => {
  const y = new Array(60).fill(5);
  for (const o of [{}, { method: 'exact' }, { method: 'normal' }, { dependence: true }, { method: 'normal', correct: false }]) {
    const r = seasonalKendall(y, { period: 4, ...o });
    assert.equal(r.S, 0); assert.equal(r.varS, 0);
    assert.equal(r.p, 1, JSON.stringify(o)); assert.equal(r.pLess, 1); assert.equal(r.pGreater, 1);
    assert.equal(r.note, 'no_variation');
  }
});
