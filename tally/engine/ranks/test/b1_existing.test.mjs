// Step 0 of partly-b1-ranks (26 Nov 2026): tests of the existing mannKendall and pettitt (series.mjs) that the
// seasonal Kendall test and PELT build on. References: b1_s0.json (pymannkendall 1.4.3 original_test, made by
// tally/docs/jobs/partly-b1-ranks/make_b1_s0.py) and hand-worked cases below.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const R = await load();
const ref = JSON.parse(readFileSync(new URL('./b1_s0.json', import.meta.url), 'utf8'));
const near = (g, w, tol, what) => assert.ok(Math.abs(g - w) <= tol * Math.max(1, Math.abs(w)), `${what}: ${g} vs ${w}`);

test('b1 S0: mannKendall normal path equals pymannkendall original_test', () => {
  for (const c of ref.cases) {
    const o = R.mannKendall(c.y, { method: 'normal' });
    assert.equal(o.S, c.expect.S, c.name);
    near(o.varS, c.expect.varS, 1e-12, c.name + ' varS');
    near(o.z, c.expect.z, 1e-12, c.name + ' z');
    near(o.p, c.expect.p, 1e-10, c.name + ' p');
    near(o.tau, c.expect.tau, 1e-12, c.name + ' tau');
  }
});

test('b1 S0: mannKendall exact by hand (n = 4, increasing: S = 6, P = 2/24)', () => {
  const o = R.mannKendall([1, 2, 3, 4]);
  assert.equal(o.S, 6); assert.equal(o.method, 'exact'); near(o.p, 2 / 24, 1e-14, 'p');
});

test('b1 S0: pettitt by hand (1,2,3,10,11,12: K = 9 at t = 3, exact P = 72/720)', () => {
  const o = R.pettitt([1, 2, 3, 10, 11, 12]);
  assert.equal(o.K, 9); assert.equal(o.changePoint, 3); assert.deepEqual(o.U, [-5, -8, -9, -8, -5]);
  near(o.p, 0.1, 1e-14, 'p'); near(o.pApprox, 2 * Math.exp(-486 / 252), 1e-14, 'pApprox');
});

test('b1 S0: bad input refused by the existing functions', () => {
  for (const f of [R.mannKendall, R.pettitt]) {
    assert.throws(() => f([1, NaN, 3, 4]), (e) => e.code === 'bad_input');
    assert.throws(() => f([1, 2]), (e) => e.code === 'too_few');
  }
});
