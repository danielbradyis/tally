// partly-b1-ranks references (b1_reference.json, made by tally/docs/jobs/partly-b1-ranks/make_b1_reference.py):
// pymannkendall 1.4.3 seasonal_test, seasonal_sens_slope and correlated_seasonal_test; brute-force exact P with
// exact fractions; ruptures 1.1.10 Pelt (l2, jump 1). Also invariants and refused input.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { seasonalKendall, seasonalSen } from '../seasonal.mjs';
import { pelt } from '../pelt.mjs';

const R = await load();
const ref = JSON.parse(readFileSync(new URL('./b1_reference.json', import.meta.url), 'utf8')).cases;
const near = (g, w, tol, what) => assert.ok(Math.abs(g - w) <= tol * Math.max(1, Math.abs(w)), `${what}: ${g} vs ${w}`);

test('b1 ref: seasonal Kendall (normal) and seasonal Sen slope equal pymannkendall', () => {
  for (const c of ref.seasonal) {
    const o = seasonalKendall(c.y, { period: c.period, method: 'normal' }), e = c.expect;
    assert.equal(o.S, e.S, c.name);
    near(o.varS, e.varS, 1e-12, c.name + ' varS'); near(o.z, e.z, 1e-12, c.name + ' z'); near(o.p, e.p, 1e-10, c.name + ' p');
    near(o.tau, e.tau, 1e-12, c.name + ' tau'); near(o.slope, e.slope, 1e-12, c.name + ' slope'); near(o.intercept, e.intercept, 1e-12, c.name + ' intercept');
    const s = seasonalSen(c.y, { period: c.period });
    assert.equal(s.slope, o.slope); assert.equal(s.intercept, o.intercept);
  }
});

test('b1 ref: Hirsch-Slack covariance equals pymannkendall correlated_seasonal_test (no continuity correction)', () => {
  for (const c of ref.correlated) {
    const o = seasonalKendall(c.y, { period: c.period, dependence: true, correct: false }), e = c.expect;
    assert.equal(o.S, e.S, c.name); assert.equal(o.method, 'normal');
    near(o.varS, e.varS, 1e-10, c.name + ' varS'); near(o.z, e.z, 1e-10, c.name + ' z'); near(o.p, e.p, 1e-9, c.name + ' p');
    assert.equal(o.fewYears, c.y.length / c.period < 10);
  }
});

test('b1 ref: exact seasonal P equals brute force over every ordering (exact fractions)', () => {
  for (const c of ref.exact) {
    const o = seasonalKendall(c.y, { period: c.period, method: 'exact' }), e = c.expect;
    assert.equal(o.S, e.S, c.name); assert.equal(o.method, 'exact');
    near(o.p, e.p, 1e-12, c.name + ' p'); near(o.pLess, e.pLess, 1e-12, c.name + ' pLess'); near(o.pGreater, e.pGreater, 1e-12, c.name + ' pGreater');
    assert.equal(seasonalKendall(c.y, { period: c.period }).method, 'exact'); // auto
  }
});

test('b1 ref: PELT change points and noise scale equal ruptures Pelt (l2, jump 1, penalty 2 log n sigma^2)', () => {
  for (const c of ref.pelt) {
    const o = pelt(c.y, { minSize: c.minSize });
    near(o.sigma, c.expect.sigma, 1e-12, c.name + ' sigma');
    assert.deepEqual(o.changePoints, c.expect.changePoints, `${c.name} minSize ${c.minSize}`);
  }
});

test('b1 invariants: one season = Mann-Kendall on the reference series; PELT on constants finds none', () => {
  for (const c of ref.seasonal) {
    const a = seasonalKendall(c.y, { period: 1, method: 'normal' }), b = R.mannKendall(c.y, { method: 'normal' });
    assert.equal(a.S, b.S); near(a.p, b.p, 1e-12, c.name); near(a.varS, b.varS, 1e-12, c.name);
  }
  for (const v of [0, -3.25, 1e9]) for (const m of [1, 2, 5]) assert.deepEqual(pelt(new Array(50).fill(v), { minSize: m }).changePoints, []);
  // seasonal sums: S is the sum of the season S, Var S (independent) the sum of the season variances
  const c = ref.seasonal[0], o = seasonalKendall(c.y, { period: c.period });
  assert.equal(o.S, o.seasons.reduce((a, q) => a + q.S, 0)); near(o.varS, o.seasons.reduce((a, q) => a + q.varS, 0), 1e-12, 'varS');
});

test('b1 bad input: seasonal Kendall refuses missing seasons, NaN, too few cycles, bad options', () => {
  const bad = (y, o, code) => assert.throws(() => seasonalKendall(y, o), (e) => e.code === code, code);
  const y = Array.from({ length: 24 }, (_, i) => i % 5);
  bad(y.slice(0, 23), { period: 12 }, 'missing_seasons');
  bad([...y.slice(0, 5), NaN, ...y.slice(6)], { period: 12 }, 'bad_input');
  bad(y, { period: 12 }, 'too_few'); // 2 cycles
  bad(y, {}, 'bad_period'); bad(y, { period: 0 }, 'bad_period'); bad(y, { period: 2.5 }, 'bad_period');
  bad(y, { period: 4, method: 'fast' }, 'bad_method'); bad(y, { period: 4, method: 'exact', dependence: true }, 'bad_method');
  assert.throws(() => seasonalSen(y.slice(0, 23), { period: 12 }), (e) => e.code === 'missing_seasons');
  assert.throws(() => seasonalKendall(Array.from({ length: 600 }, (_, i) => i), { period: 12, method: 'exact', budget: 1e3 }), (e) => e.code === 'too_large_for_exact');
  assert.equal(seasonalKendall(Array.from({ length: 600 }, (_, i) => i), { period: 12 }).method, 'normal'); // 50 cycles: normal
});
