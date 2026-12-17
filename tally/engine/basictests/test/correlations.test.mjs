// 8.34 comparing two correlations (independent: Fisher z; dependent overlapping: Steiger 1980; intervals: Zou 2007).
// Run: node --test engine/basictests/test/correlations.test.mjs. Reference: reference_correlations.json (make_reference_correlations.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { misses } from './check.mjs';

const ref = JSON.parse(readFileSync(new URL('reference_correlations.json', import.meta.url), 'utf8'));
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
test('report the largest difference', () => { console.log(`# correlations: largest difference ${worst.toExponential(2)}`); });

test('invariants: p in [0,1], interval holds the difference, swapping the two correlations flips the sign only', () => {
  const a = T.compareCorrelations({ r1: 0.7, n1: 50, r2: 0.3, n2: 80 }), b = T.compareCorrelations({ r1: 0.3, n1: 80, r2: 0.7, n2: 50 });
  const c = T.compareCorrelations({ r12: 0.6, r13: 0.3, r23: 0.4, n: 60 }), d = T.compareCorrelations({ r12: 0.3, r13: 0.6, r23: 0.4, n: 60 });
  for (const [u, v] of [[a, b], [c, d]]) {
    assert.ok(u.p >= 0 && u.p <= 1 && u.ci[0] < u.difference && u.difference < u.ci[1]);
    assert.ok(Math.abs(u.statistic + v.statistic) < 1e-12 && Math.abs(u.p - v.p) < 1e-12);
    assert.ok(Math.abs(u.ci[0] + v.ci[1]) < 1e-12 && Math.abs(u.ci[1] + v.ci[0]) < 1e-12);
  }
  const e = T.compareCorrelations({ r1: 0.4, n1: 30, r2: 0.4, n2: 30 });
  assert.equal(e.statistic, 0); assert.equal(e.p, 1);
});
test('dependent with r23 = 0 and r12 = r13 = 0 reduces to the independent variance 2 / (n - 3)', () => {
  const r = T.compareCorrelations({ r12: 0.2, r13: -0.2, r23: 0, n: 40 });
  // rbar = 0 so the pooled covariance is r23 = 0: Z = (z12 - z13) sqrt((n - 3) / 2)
  assert.ok(Math.abs(r.statistic - (Math.atanh(0.2) - Math.atanh(-0.2)) * Math.sqrt(37 / 2)) < 1e-12);
});
test('raw data and its summary give the same answer', () => {
  const c = ref.cases.find(q => q.id.startsWith('dep.raw.0.two-sided'));
  const raw = T.compareCorrelations(c.args[0]);
  const sum = T.compareCorrelations({ r12: raw.r12, r13: raw.r13, r23: raw.r23, n: raw.n });
  assert.ok(Math.abs(raw.p - sum.p) < 1e-15 && Math.abs(raw.ci[0] - sum.ci[0]) < 1e-15);
});
test('refusals never throw', () => {
  const cases = [
    [() => T.compareCorrelations({ r1: 1, n1: 30, r2: 0.2, n2: 30 }), 'correlation_not_inside_minus_1_to_1'],
    [() => T.compareCorrelations({ r1: -1.2, n1: 30, r2: 0.2, n2: 30 }), 'correlation_not_inside_minus_1_to_1'],
    [() => T.compareCorrelations({ r1: NaN, n1: 30, r2: 0.2, n2: 30 }), 'not_a_number'],
    [() => T.compareCorrelations({ r1: 0.1, n1: 3, r2: 0.2, n2: 30 }), 'too_few_pairs'],
    [() => T.compareCorrelations({ r1: 0.1, n1: 10.5, r2: 0.2, n2: 30 }), 'too_few_pairs'],
    [() => T.compareCorrelations({ r1: 0.1, n1: NaN, r2: 0.2, n2: 30 }), 'bad_n'],
    [() => T.compareCorrelations({ r12: 0.9, r13: -0.9, r23: 0.9, n: 50 }), 'correlations_impossible_together'],
    [() => T.compareCorrelations({ r12: 0.5, r13: 0.5, r23: -0.6, n: 50 }), 'correlations_impossible_together'],
    [() => T.compareCorrelations({ r12: 0.5, r13: 0.4, r23: 1, n: 50 }), 'correlation_not_inside_minus_1_to_1'],
    [() => T.compareCorrelations({ r12: 0.5, r13: 0.4, n: 50 }), 'input_not_recognised'],
    [() => T.compareCorrelations(null), 'no_input'],
    [() => T.compareCorrelations({ r1: 0.1, n1: 30, r2: 0.2, n2: 30 }, { level: 2 }), 'bad_level'],
    [() => T.compareCorrelations({ x1: [1, 2, 3, 4], y1: [1, 2, 3], x2: [1, 2, 3, 4], y2: [4, 3, 2, 2] }), 'columns_differ_in_length'],
    [() => T.compareCorrelations({ x1: [1, 2, NaN, 4, 5], y1: [1, 2, 3, 4, 6], x2: [1, 2, 3, 4, 5], y2: [4, 3, 2, 2, 1] }), 'not_a_number'],
    [() => T.compareCorrelations({ x1: [1, 2, 3, 4, 5], y1: [1, 1, 1, 1, 1], x2: [1, 2, 3, 4, 5], y2: [4, 3, 2, 2, 1] }), 'no_spread'],
    [() => T.compareCorrelations({ x1: [1, 2, 3], y1: [1, 3, 2], x2: [1, 2, 3, 4, 5], y2: [4, 3, 2, 2, 1] }), 'too_few_pairs'],
    [() => T.compareCorrelations({ j: [1, 2, 3, 4, 5], k: [2, 1, 4, 3, 6], h: [5, 3, 4, 1, 2], holders: ['a', 'b', 'c', 'a', 'd'] }), 'repeated_units'],
    [() => T.compareCorrelations({ x1: [1, 2, 3, 4, 5], y1: [2, 1, 4, 3, 6], holders1: [1, 2, 3, 4, 5], x2: [1, 2, 3, 4, 5], y2: [4, 3, 2, 2, 1], holders2: [5, 6, 7, 8, 9] }), 'same_unit_in_both_groups'],
  ];
  for (const [f, reason] of cases) {
    let r;
    assert.doesNotThrow(() => { r = f(); });
    assert.equal(r.ok, false); assert.equal(r.reason, reason);
  }
});
test('blank rows are dropped and counted; the warning names the normality assumption', () => {
  const r = T.compareCorrelations({ j: [1, 2, 3, null, 5, 6], k: [2, 1, 4, 3, 6, 5], h: [5, 3, 4, 1, 2, 2], });
  assert.equal(r.ok, true); assert.equal(r.n, 5); assert.equal(r.nMissing, 1);
  assert.ok(r.warnings[0].includes('normal'));
});
