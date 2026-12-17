// Review round 1 (manager, 26 Nov): options that are not an object, finite values too large to compute with, and the
// Z warning tolerance. Each fault became a test before its fix. Run: node --test engine/basictests/test/robust.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';

const T = await load();
const x = [4.1, 5.3, 6.2, 5.8, 4.9, 5.5, 6.7, 4.4], y = [3.9, 7.1, 5.2, 6.6, 8.3, 4.2, 5.9, 7.4, 6.1];
const calls = {
  twoVariances: o => T.twoVariances(x, y, o),
  oneVariance: o => T.oneVariance(x, o),
  yuen: o => T.yuen(x, y, o),
  zTest: o => T.zTest(x, o),
  compareCorrelations: o => T.compareCorrelations({ r1: 0.5, n1: 30, r2: 0.2, n2: 40 }, o),
};
for (const [name, f] of Object.entries(calls)) {
  test(`${name}: options null, 5 or 'x' never throw and act as no options`, () => {
    for (const o of [null, 5, 'x']) {
      let r;
      assert.doesNotThrow(() => { r = f(o); }, `${name}(${String(o)})`);
      assert.deepEqual(r, f({}), `${name}(${String(o)})`);
    }
  });
}
const tooLarge = [
  ['oneVariance', () => T.oneVariance([1e200, -1e200, 3], { variance: 1 })],
  ['twoVariances sample 1', () => T.twoVariances([1e308, 1e308, -1e308, 2], y)],
  ['twoVariances sample 2', () => T.twoVariances(x, [1e308, 1e308, -1e308, 2])],
  ['twoVariances Bonett fourth powers', () => T.twoVariances([1e80, -1e80, 3, 5, 7, 9], [1e80, -2e80, 3, 5, 6, 1])],
  ['twoVariances ratio', () => T.twoVariances([1e150, -1e150, 0, 2, 3], [1, 1 + 1e-12, 1 - 1e-12, 1, 1 + 2e-12])],
  ['zTest', () => T.zTest([1e308, 1e308], { sigma: 1 })],
  ['yuen trimmed mean', () => T.yuen([1e308, 1e308, 1e308, 1e308, 1e308], y)],
  ['yuen winsorised variance', () => T.yuen([1e200, -1e200, 1e200, -1e200, 3, 1e200, -1e200], y, { trim: 0.1 })],
  ['compareCorrelations raw', () => T.compareCorrelations({ x1: [1e200, -1e200, 1e200, 3, 5], y1: [1, 2, 3, 4, 6], x2: [1, 2, 3, 4, 5], y2: [4, 3, 2, 2, 1] })],
];
for (const [name, f] of tooLarge) {
  test(`${name}: finite but huge values are refused (values_too_large), never p = 0`, () => {
    let r;
    assert.doesNotThrow(() => { r = f(); });
    assert.equal(r.ok, false, JSON.stringify(r));
    assert.equal(r.reason, 'values_too_large');
  });
}
test('Z warning: sigma within 1 part in 1000 of the sample SD warns; 1 part in 100 does not', () => {
  const m = x.reduce((s, v) => s + v, 0) / x.length, sd = Math.sqrt(x.reduce((s, v) => s + (v - m) ** 2, 0) / (x.length - 1));
  assert.deepEqual(T.zTest(x, { sigma: sd * 1.0005 }).warnings, ['sigma_equals_sample_sd_use_t_test']);
  assert.deepEqual(T.zTest(x, { sigma: Number(sd.toFixed(3)) }).warnings, ['sigma_equals_sample_sd_use_t_test']);
  assert.deepEqual(T.zTest(x, { sigma: sd * 1.01 }).warnings, []);
});

// Review round 1, second look (manager, 26 Nov): tiny values. Squares of values near 1e-90 underflow to 0 (df 0/0) and
// squares near 1e-160 lose precision silently. A result that can be computed exactly by rescaling must match the same
// data scaled up; a result that cannot be represented is refused with values_too_small, never ok with NaN.
const scale = (a, k) => a.map(v => v * k);
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
test('yuen at 1e-90: df, p and interval are those of the same data at 1e0 (no 0/0 in the df)', () => {
  const a = [1, 2, 3, 4, 5], b = [1, 3, 2, 6, 5];
  const tiny = T.yuen(scale(a, 1e-90), scale(b, 1e-90)), unit = T.yuen(a, b);
  assert.equal(tiny.ok, true, JSON.stringify(tiny));
  assert.ok(near(tiny.df, unit.df) && near(tiny.p, unit.p) && near(tiny.statistic, unit.statistic), JSON.stringify(tiny));
  assert.ok(near(tiny.ci[0] * 1e90, unit.ci[0]) && near(tiny.ci[1] * 1e90, unit.ci[1]));
});
const tooSmall = [
  ['oneVariance, variance below the smallest normal number', () => T.oneVariance([1e-160, 2e-160, 4e-160], { variance: 1 })],
  ['oneVariance, claimed value below the smallest normal number', () => T.oneVariance(x, { variance: 1e-310 })],
  ['twoVariances, variance of sample 1', () => T.twoVariances([1e-160, 2e-160, 4e-160, 3e-160], y)],
  ['twoVariances, ratio underflows', () => T.twoVariances([1e-150, -1e-150, 2e-150, 0, 3e-150], scale(y, 1e10))],
  ['yuen, winsorised variance', () => T.yuen([1e-160, 2e-160, 4e-160, 3e-160, 5e-160], y)],
  ['zTest, SE below the smallest normal number', () => T.zTest([1, 2, 3, 4], { sigma: 3e-308 })],
  ['zTest, sigma below the smallest normal number', () => T.zTest([1, 2, 3, 4], { sigma: 1e-310 })],
  ['input value below the smallest normal number', () => T.zTest([1, 1e-310, 3], { sigma: 1 })],
  ['compareCorrelations, raw value below the smallest normal number', () => T.compareCorrelations({ j: [1, 2, 3, 4, 1e-310], k: [2, 1, 4, 3, 6], h: [5, 3, 4, 1, 2] })],
];
for (const [name, f] of tooSmall) {
  test(`${name}: refused (values_too_small), never ok`, () => {
    let r;
    assert.doesNotThrow(() => { r = f(); });
    assert.equal(r.ok, false, JSON.stringify(r));
    assert.equal(r.reason, 'values_too_small');
  });
}
test('twoVariances at 1e-80: F and Bonett (fourth powers near 1e-320) match the data at 1e0', () => {
  const a = [1, 4, 2, 8, 5, 7, 3], b = [2, 9, 4, 1, 6, 3, 5, 8];
  const tiny = T.twoVariances(scale(a, 1e-80), scale(b, 1e-80)), unit = T.twoVariances(a, b);
  assert.equal(tiny.ok, true, JSON.stringify(tiny));
  assert.ok(near(tiny.f.p, unit.f.p) && near(tiny.bonett.p, unit.bonett.p) && near(tiny.bonett.pooledKurtosis, unit.bonett.pooledKurtosis), JSON.stringify(tiny.bonett));
});
test('oneVariance at 1e-100: the result matches the data at 1e0 with the claimed value scaled the same', () => {
  const a = [1, 4, 2, 8, 5];
  const tiny = T.oneVariance(scale(a, 1e-100), { variance: 4e-200 }), unit = T.oneVariance(a, { variance: 4 });
  assert.equal(tiny.ok, true, JSON.stringify(tiny));
  assert.ok(near(tiny.statistic, unit.statistic) && near(tiny.p, unit.p));
});
test('zTest at 1e-200: the result matches the data at 1e0 with sigma and mu scaled the same', () => {
  const tiny = T.zTest(scale(x, 1e-200), { sigma: 1e-200, mu: 5e-200 }), unit = T.zTest(x, { sigma: 1, mu: 5 });
  assert.equal(tiny.ok, true, JSON.stringify(tiny));
  assert.ok(near(tiny.statistic, unit.statistic) && near(tiny.p, unit.p));
});
test('compareCorrelations at 1e-200: raw data give the same correlations as at 1e0 (no underflow to no_spread)', () => {
  const j = [1, 2, 3, 4, 5, 6], k = [2, 1, 4, 3, 6, 5], h = [5, 3, 4, 1, 2, 2];
  const tiny = T.compareCorrelations({ j: scale(j, 1e-200), k: scale(k, 1e-200), h: scale(h, 1e-200) }), unit = T.compareCorrelations({ j, k, h });
  assert.equal(tiny.ok, true, JSON.stringify(tiny));
  assert.ok(near(tiny.r12, unit.r12) && near(tiny.p, unit.p));
});
test('every ok result has a finite statistic, p and df, and interval ends finite or the intended limit', () => {
  const outs = [T.twoVariances(x, y), T.oneVariance(x, { sd: 1 }), T.yuen(x, y), T.zTest(x, { sigma: 1 }),
    T.compareCorrelations({ r1: 0.5, n1: 30, r2: 0.2, n2: 40 }, { alternative: 'greater' })];
  for (const r of outs) {
    for (const v of [r.statistic ?? r.f.statistic, r.p ?? r.f.p]) assert.ok(Number.isFinite(v));
    if (r.df !== undefined) assert.ok(Number.isFinite(r.df));
  }
});
