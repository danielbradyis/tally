// 2.13 Yuen trimmed-means t test and 2.14 one-sample Z test (known sigma): SciPy references, invariants, refusals.
// Run: node --test engine/basictests/test/means.test.mjs. Reference: reference_means.json (make_reference_means.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { misses } from './check.mjs';

const ref = JSON.parse(readFileSync(new URL('reference_means.json', import.meta.url), 'utf8'));
const T = await load();
const TOL = 1e-9;
let worst = 0;
for (const c of ref.cases) {
  test(`${c.id} (${ref.made_by})`, () => {
    const out = T[c.fn](...c.args, c.options);
    assert.equal(out.ok, true, out.reason);
    const m = misses(out, c.expect, TOL);
    worst = Math.max(worst, m.worst);
    assert.deepEqual(m.bad, []);
  });
}
test('report the largest difference', () => { console.log(`# means: largest difference ${worst.toExponential(2)}`); });

const x = ref.cases[0].args[0], y = ref.cases[0].args[1];
test('Yuen invariants: p in [0,1], interval holds the difference, swapping samples flips the sign only', () => {
  for (const trim of [0, 0.1, 0.2, 0.4]) {
    const a = T.yuen(x, y, { trim }), b = T.yuen(y, x, { trim });
    assert.ok(a.p >= 0 && a.p <= 1 && a.ci[0] < a.difference && a.difference < a.ci[1]);
    assert.ok(Math.abs(a.statistic + b.statistic) < 1e-12 && Math.abs(a.p - b.p) < 1e-12 && Math.abs(a.df - b.df) < 1e-9);
    assert.ok(Math.abs(a.ci[0] + b.ci[1]) < 1e-12);
  }
  const lo = T.yuen(x, y, { alternative: 'less' }), hi = T.yuen(x, y, { alternative: 'greater' });
  assert.ok(Math.abs(lo.p + hi.p - 1) < 1e-12);
});
test('Yuen agrees with the one-sample trimmed-mean convention of engine/results/describe.mjs (g = floor(n trim))', () => {
  const r = T.yuen([1, 2, 3, 4, 5, 6, 7, 8, 9, 30, 2, 3, 4], [2, 3, 5, 6, 8], { trim: 0.2 });
  assert.equal(r.sample1.trimmed, 2); assert.equal(r.sample1.kept, 9); assert.equal(r.sample2.trimmed, 1);
});
test('Yuen: one outlier moves the trimmed difference little but the Welch difference a lot', () => {
  const xo = [...x.slice(0, -1), 1000];
  const t0 = T.yuen(x, y, { trim: 0.2 }), t1 = T.yuen(xo, y, { trim: 0.2 }), w0 = T.yuen(x, y, { trim: 0 }), w1 = T.yuen(xo, y, { trim: 0 });
  assert.ok(Math.abs(t1.difference - t0.difference) < 1 && Math.abs(w1.difference - w0.difference) > 50);
});
test('Z invariants: p in [0,1], interval holds the mean, z test at mu = mean gives p = 1', () => {
  const r = T.zTest(x, { sigma: 1, mu: 5 });
  assert.ok(r.p >= 0 && r.p <= 1 && r.ci[0] < r.mean && r.mean < r.ci[1]);
  assert.ok(Math.abs(T.zTest(x, { sigma: 1, mu: r.mean }).p - 1) < 1e-12);
  assert.equal(T.zTest([3.2], { sigma: 1, mu: 3 }).ok, true);
});
test('Z warns when sigma is the sample SD (then the t test is the right one)', () => {
  const m = x.reduce((s, v) => s + v, 0) / x.length, sd = Math.sqrt(x.reduce((s, v) => s + (v - m) ** 2, 0) / (x.length - 1));
  assert.deepEqual(T.zTest(x, { sigma: sd }).warnings, ['sigma_equals_sample_sd_use_t_test']);
  assert.deepEqual(T.zTest(x, { sigma: 1 }).warnings, []);
});
test('refusals never throw', () => {
  const cases = [
    [() => T.yuen([1, NaN, 3, 4], y), 'not_a_number'],
    [() => T.yuen(x, 7), 'not_a_list'],
    [() => T.yuen([1], y), 'too_few_values'],
    [() => T.yuen([1, 2, 3], y, { trim: 0.4 }), 'too_few_values_after_trimming'],
    [() => T.yuen(x, y, { trim: 0.5 }), 'bad_trim'],
    [() => T.yuen(x, y, { trim: -0.1 }), 'bad_trim'],
    [() => T.yuen(x, y, { delta: NaN }), 'bad_delta'],
    [() => T.yuen([4, 4, 4, 4], [2, 2, 2]), 'no_spread_after_winsorising'],
    [() => T.yuen(x, y, { level: 0 }), 'bad_level'],
    [() => T.yuen({ values: [1, 2, 3, 4], holders: [1, 2, 2, 3] }, y), 'repeated_units'],
    [() => T.yuen({ values: [1, 2, 3], holders: [1, 2, 3] }, { values: [4, 5, 6], holders: [3, 4, 5] }), 'same_unit_in_both_groups'],
    [() => T.zTest(x, {}), 'no_sigma'],
    [() => T.zTest(x, { sigma: 0 }), 'sigma_not_positive'],
    [() => T.zTest(x, { sigma: -2 }), 'sigma_not_positive'],
    [() => T.zTest(x, { sigma: NaN }), 'sigma_not_positive'],
    [() => T.zTest(x, { sigma: 1, mu: Infinity }), 'bad_mu'],
    [() => T.zTest([], { sigma: 1 }), 'too_few_values'],
    [() => T.zTest([null, ''], { sigma: 1 }), 'too_few_values'],
    [() => T.zTest([1, 'a'], { sigma: 1 }), 'not_a_number'],
    [() => T.zTest({ values: [1, 2], holders: ['m1', 'm1'] }, { sigma: 1 }), 'repeated_units'],
  ];
  for (const [f, reason] of cases) {
    let r;
    assert.doesNotThrow(() => { r = f(); });
    assert.equal(r.ok, false); assert.equal(r.reason, reason);
  }
});
