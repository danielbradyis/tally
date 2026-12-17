// 1.18 two variances (F, Bonett) and 1.19 one variance: SciPy references, invariants, refusals.
// Run: node --test engine/basictests/test/variances.test.mjs. Reference: reference_variances.json (make_reference_variances.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { misses } from './check.mjs';

const ref = JSON.parse(readFileSync(new URL('reference_variances.json', import.meta.url), 'utf8'));
const T = await load();
const TOL = 1e-9; // abs for values below 1, relative above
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
test('report the largest difference', () => { console.log(`# variances: largest difference ${worst.toExponential(2)}`); });

const x = ref.cases[0].args[0], y = ref.cases[0].args[1];
test('invariants: p in [0,1], interval holds the estimate, swapping samples inverts the ratio and its interval', () => {
  for (const alt of ['two-sided', 'less', 'greater']) {
    const a = T.twoVariances(x, y, { alternative: alt }), b = T.twoVariances(y, x, { alternative: alt === 'less' ? 'greater' : alt === 'greater' ? 'less' : alt });
    for (const r of [a, b]) {
      for (const p of [r.f.p, r.bonett.p]) assert.ok(p >= 0 && p <= 1);
      assert.ok(r.f.ci[0] <= r.ratio && r.ratio <= r.f.ci[1]);
    }
    assert.ok(Math.abs(a.ratio * b.ratio - 1) < 1e-12);
    assert.ok(Math.abs(a.f.p - b.f.p) < 1e-12);
    assert.ok(Math.abs(a.bonett.p - b.bonett.p) < 1e-9);
    if (alt === 'two-sided') {
      assert.ok(Math.abs(a.f.ci[0] * b.f.ci[1] - 1) < 1e-12);
      assert.ok(Math.abs(a.bonett.ci[0] * b.bonett.ci[1] - 1) < 1e-12);
    }
  }
  const o = T.oneVariance(x, { variance: 3 });
  assert.ok(o.p >= 0 && o.p <= 1 && o.ci[0] < o.variance && o.variance < o.ci[1]);
  assert.ok(Math.abs(o.ciSD[0] ** 2 - o.ci[0]) < 1e-12);
  assert.deepEqual(T.oneVariance(x, { sd: 2 }).p, T.oneVariance(x, { variance: 4 }).p);
});
test('Bonett P inverts its interval: at level 1 - p an interval end is the null ratio', () => {
  const r = T.twoVariances(x, y, {});
  const at = T.twoVariances(x, y, { level: 1 - r.bonett.p });
  const ends = at.bonett.ci;
  assert.ok(Math.min(Math.abs(ends[0] - 1), Math.abs(ends[1] - 1)) < 1e-9, String(ends));
});
test('scale: multiplying both samples by 7 leaves both tests unchanged', () => {
  const a = T.twoVariances(x, y, {}), b = T.twoVariances(x.map(v => 7 * v), y.map(v => 7 * v), {});
  assert.ok(Math.abs(a.f.p - b.f.p) < 1e-12 && Math.abs(a.bonett.p - b.bonett.p) < 1e-9);
});
test('warnings: the F and chi-square tests say they need normal data and point to Bonett', () => {
  assert.ok(T.twoVariances(x, y).warnings.some(w => w.includes('use_bonett')));
  assert.ok(T.oneVariance(x, { variance: 1 }).warnings.some(w => w.includes('normal_data')));
});
test('refusals never throw', () => {
  const cases = [
    [() => T.twoVariances([1, NaN, 3], y), 'not_a_number'],
    [() => T.twoVariances([1, Infinity, 3], y), 'not_a_number'],
    [() => T.twoVariances('abc', y), 'not_a_list'],
    [() => T.twoVariances([1], y), 'too_few_values'],
    [() => T.twoVariances([2, 2, 2], y), 'no_spread'],
    [() => T.twoVariances(x, y, { ratio: 0 }), 'bad_ratio'],
    [() => T.twoVariances(x, y, { ratio: NaN }), 'bad_ratio'],
    [() => T.twoVariances(x, y, { level: 1 }), 'bad_level'],
    [() => T.twoVariances(x, y, { alternative: 'both' }), 'bad_alternative'],
    [() => T.twoVariances({ values: [1, 2, 3], holders: ['a', 'a', 'b'] }, y), 'repeated_units'],
    [() => T.twoVariances({ values: [1, 2, 3], holders: ['a', 'b', 'c'] }, { values: [1, 5, 9], holders: ['c', 'd', 'e'] }), 'same_unit_in_both_groups'],
    [() => T.twoVariances({ values: [1, 2, 3], holders: ['a'] }, y), 'holders_length_differs'],
    [() => T.oneVariance(x, {}), 'no_claimed_value'],
    [() => T.oneVariance(x, { variance: 1, sd: 1 }), 'give_variance_or_sd_not_both'],
    [() => T.oneVariance(x, { sd: 0 }), 'claimed_value_not_positive'],
    [() => T.oneVariance(x, { sd: -1 }), 'claimed_value_not_positive'],
    [() => T.oneVariance([3], { sd: 1 }), 'too_few_values'],
    [() => T.oneVariance([3, NaN], { sd: 1 }), 'not_a_number'],
    [() => T.oneVariance(null, { sd: 1 }), 'not_a_list'],
  ];
  for (const [f, reason] of cases) {
    let r;
    assert.doesNotThrow(() => { r = f(); });
    assert.equal(r.ok, false); assert.equal(r.reason, reason);
  }
});
test('missing values are dropped and counted; Bonett needs 5 per sample', () => {
  const r = T.twoVariances([1, null, 2, 4, undefined, 7], [3, 4, 8, 1], {});
  assert.equal(r.ok, true); assert.equal(r.n1, 4); assert.equal(r.nMissing1, 2);
  assert.equal(r.bonett, null); assert.equal(r.bonettReason, 'needs_5_values_per_sample');
});
