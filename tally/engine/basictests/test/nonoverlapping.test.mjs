// 8.34 two dependent correlations with no variable in common (r12 against r34, same subjects): nonoverlapping.mjs through
// compareCorrelations. Run: node --test engine/basictests/test/nonoverlapping.test.mjs
// Published reference: Diedenhofen B, Musch J (2015) cocor. PLoS ONE 10(4): e0121945 (CC BY), section "Examples",
// "Comparison of Two Nonoverlapping Correlations Based on Dependent Groups" (aptitude data, n = 291):
// r.jk = 0.1038, r.hm = 0.2679, r.jh = 0.0257, r.jm = 0.1713, r.kh = 0.3213, r.km = 0.4731;
// pearson1898 z = -2.0998, p = 0.0357; raghunathan1996 z = -2.0811, p = 0.0374; steiger1980 z = -2.0755, p = 0.0379;
// zou2007 95% interval -0.3162 to -0.0095.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';
import { readFileSync } from 'node:fs';
import { published, misses } from './check.mjs';

const T = await load();
const ex = { r12: 0.1038, r34: 0.2679, r13: 0.0257, r14: 0.1713, r23: 0.3213, r24: 0.4731, n: 291 };
const rs = ['r12', 'r34', 'r13', 'r14', 'r23', 'r24'];

test('z tests: cocor published example (steiger1980, raghunathan1996, pearson1898)', () => {
  const r = published(T.compareCorrelations, ex, rs, {
    statistic: -2.0755, p: 0.0379,
    'tests.steiger_1980_pooled.statistic': -2.0755, 'tests.steiger_1980_pooled.p': 0.0379,
    'tests.raghunathan_1996.statistic': -2.0811, 'tests.raghunathan_1996.p': 0.0374,
    'tests.pearson_filon_1898.statistic': -2.0998, 'tests.pearson_filon_1898.p': 0.0357,
  });
  assert.equal(r.ok, true); assert.equal(r.kind, 'dependent_nonoverlapping'); assert.equal(r.method, 'steiger_1980_pooled');
  assert.ok(Math.abs(r.difference - (0.1038 - 0.2679)) < 1e-15);
});

test('Zou (2007) interval: cocor published example -0.3162 to -0.0095', () => {
  const r = published(T.compareCorrelations, ex, rs, { 'ci.0': -0.3162, 'ci.1': -0.0095 });
  assert.equal(r.ciMethod, 'zou_2007'); assert.ok(r.ci[0] < r.difference && r.difference < r.ci[1]);
});
test('Zou interval: a one-sided bound is the two-sided bound at level 1 - 2 alpha; the other end is the limit', () => {
  const two = T.compareCorrelations(ex, { level: 0.9 });
  const g = T.compareCorrelations(ex, { alternative: 'greater', level: 0.95 }), l = T.compareCorrelations(ex, { alternative: 'less', level: 0.95 });
  assert.ok(Math.abs(g.ci[0] - two.ci[0]) < 1e-15 && g.ci[1] === 2);
  assert.ok(Math.abs(l.ci[1] - two.ci[1]) < 1e-15 && l.ci[0] === -2);
  assert.ok(Math.abs(g.p + l.p - 1) < 1e-12 && Math.abs(Math.min(g.p, l.p) * 2 - T.compareCorrelations(ex).p) < 1e-12);
});
test('Zou interval: a stronger dependence between r12 and r34 gives a narrower interval', () => {
  const w = c => { const r = T.compareCorrelations({ ...ex, r13: c, r24: c }); return r.ci[1] - r.ci[0]; };
  assert.ok(w(0.6) < w(0.3) && w(0.3) < w(0));
});

// NumPy hand computation (tally/docs/jobs/partly-b11-basictests/make_reference_nonoverlapping.py)
const ref = JSON.parse(readFileSync(new URL('reference_nonoverlapping.json', import.meta.url), 'utf8'));
let worst = 0;
for (const c of ref.cases) {
  test(`${c.id} (${ref.made_by})`, () => {
    const out = T.compareCorrelations(...c.args, c.options);
    assert.equal(out.ok, true, out.reason);
    const m = misses(out, c.expect, 1e-9); worst = Math.max(worst, m.worst);
    assert.deepEqual(m.bad, []);
  });
}
test('report the largest difference', () => { console.log(`# nonoverlapping: largest difference ${worst.toExponential(2)}`); });

test('invariant: all cross correlations 0 gives the independent-samples Fisher z test with n1 = n2 = n', () => {
  for (const [a, b, n] of [[0.6, 0.2, 40], [-0.3, 0.45, 12], [0.9, 0.85, 300]]) {
    for (const o of [{}, { alternative: 'less', level: 0.9 }]) {
      const d = T.compareCorrelations({ r12: a, r34: b, r13: 0, r14: 0, r23: 0, r24: 0, n }, o);
      const i = T.compareCorrelations({ r1: a, n1: n, r2: b, n2: n }, o);
      for (const k of ['statistic', 'p']) assert.ok(Math.abs(d[k] - i[k]) < 1e-12, k);
      assert.ok(Math.abs(d.tests.raghunathan_1996.statistic - i.statistic) < 1e-12);
      assert.ok(Math.abs(d.ci[0] - i.ci[0]) < 1e-12 && Math.abs(d.ci[1] - i.ci[1]) < 1e-12);
    }
  }
});
test('invariant: swapping the two pairs flips the sign of every statistic and of the interval', () => {
  const s = { r12: ex.r34, r34: ex.r12, r13: ex.r13, r14: ex.r23, r23: ex.r14, r24: ex.r24, n: ex.n };
  const a = T.compareCorrelations(ex), b = T.compareCorrelations(s);
  for (const t of ['steiger_1980_pooled', 'raghunathan_1996', 'pearson_filon_1898']) {
    assert.ok(Math.abs(a.tests[t].statistic + b.tests[t].statistic) < 1e-12 && Math.abs(a.tests[t].p - b.tests[t].p) < 1e-12, t);
  }
  assert.ok(Math.abs(a.ci[0] + b.ci[1]) < 1e-12 && Math.abs(a.ci[1] + b.ci[0]) < 1e-12);
  const e = T.compareCorrelations({ ...ex, r34: ex.r12 });
  assert.equal(e.statistic, 0); assert.equal(e.p, 1);
});
test('raw data and its six correlations give the same answer; blank rows dropped and counted', () => {
  const c = ref.cases.find(q => q.id === 'non.raw.0.two-sided.0.95'), raw = T.compareCorrelations(c.args[0]);
  const sum = T.compareCorrelations({ r12: raw.r12, r34: raw.r34, r13: raw.r13, r14: raw.r14, r23: raw.r23, r24: raw.r24, n: raw.n });
  assert.ok(Math.abs(raw.p - sum.p) < 1e-15 && Math.abs(raw.ci[0] - sum.ci[0]) < 1e-15);
  const { j, k, h, m } = c.args[0];
  const b = T.compareCorrelations({ j: [...j, null], k: [...k, 1], h: [...h, 2], m: [...m, ''] });
  assert.equal(b.nMissing, 1); assert.equal(b.n, raw.n); assert.equal(b.p, raw.p);
  assert.ok(raw.warnings[0].includes('normal'));
});
// Experimental units (TALLY-RULES 4): larvae inside cages, several larvae per cage, four measures on each larva
const cages = ['c1', 'c1', 'c1', 'c2', 'c2', 'c2', 'c3', 'c3', 'c3', 'c4', 'c4', 'c4', 'c5', 'c5', 'c5'];
const L = { j: [3.1, 3.4, 2.9, 4.0, 4.2, 3.8, 2.5, 2.7, 2.6, 3.6, 3.3, 3.9, 3.0, 3.2, 2.8],
  k: [11, 12, 10, 15, 16, 14, 9, 10, 9, 13, 12, 14, 11, 10, 12], h: [5, 6, 5, 7, 7, 6, 4, 4, 5, 6, 6, 7, 5, 6, 5],
  m: [21, 22, 21, 24, 23, 24, 20, 20, 21, 22, 23, 23, 22, 21, 21] };
test('nested data (larvae in cages): repeated cages are refused; one row per cage (the cage means) is accepted with n = 5', () => {
  const r = T.compareCorrelations({ ...L, holders: cages });
  assert.equal(r.ok, false); assert.equal(r.reason, 'repeated_units');
  const mean = v => [0, 3, 6, 9, 12].map(i => (v[i] + v[i + 1] + v[i + 2]) / 3);
  const ok = T.compareCorrelations({ j: mean(L.j), k: mean(L.k), h: mean(L.h), m: mean(L.m), holders: ['c1', 'c2', 'c3', 'c4', 'c5'] });
  assert.equal(ok.ok, true, ok.reason); assert.equal(ok.n, 5);
});
test('bad input is refused and never throws', () => {
  const cases = [
    [{ ...ex, r34: 1 }, 'correlation_not_inside_minus_1_to_1'],
    [{ ...ex, r13: -1 }, 'correlation_not_inside_minus_1_to_1'],
    [{ ...ex, r24: 1.3 }, 'correlation_not_inside_minus_1_to_1'],
    [{ ...ex, r14: NaN }, 'not_a_number'],
    [{ ...ex, r23: '0.3' }, 'not_a_number'],
    // each |r| < 1 but no data could give them together (4 x 4 matrix not positive definite)
    [{ r12: 0.9, r34: 0.9, r13: 0.9, r14: -0.9, r23: 0.9, r24: 0.9, n: 50 }, 'correlations_impossible_together'],
    [{ r12: 0.5, r34: 0.5, r13: 0.5, r14: 0.5, r23: -0.5, r24: 0.5, n: 50 }, 'correlations_impossible_together'],
    [{ r12: 0.99, r34: 0.99, r13: 0.99, r14: 0, r23: 0, r24: 0.99, n: 50 }, 'correlations_impossible_together'],
    [{ ...ex, n: 3 }, 'too_few_pairs'],
    [{ ...ex, n: 20.5 }, 'too_few_pairs'],
    [{ ...ex, n: Infinity }, 'bad_n'],
    [{ r12: 0.1, r34: 0.2, r13: 0.1, r23: 0.1, n: 30 }, 'input_not_recognised'],
    [{ r12: 0.1, r13: 0.1, r23: 0.1, r24: 0.1, n: 30 }, 'input_not_recognised'],
    [{ j: [1, 2, 3, 4], k: [2, 1, 4, 3], h: [4, 3, 1, 2] , m: [1, 2, 3] }, 'columns_differ_in_length'],
    [{ j: [1, 2, 3], k: [2, 1, 4], h: [4, 3, 1], m: [1, 3, 2] }, 'too_few_pairs'],
    [{ j: [1, 2, 3, 4, 5], k: [2, 1, 4, 3, 6], h: [5, 3, 4, 1, 2], m: [7, 7, 7, 7, 7] }, 'no_spread'],
    [{ j: [1, 2, 3, 4, 5], k: [2, 1, 4, 3, 6], h: [5, 3, 4, 1, 2], m: [1, 3, 2, Infinity, 4] }, 'not_a_number'],
    [{ j: [1, 2, 3, 4, 5], k: [2, 1, 4, 3, 6], h: [5, 3, 4, 1, 2] }, 'repeated_units', { holders: ['a', 'b', 'a', 'c', 'd'], m: [1, 3, 2, 5, 4] }],
    [{ j: [1e200, -1e200, 1e200, 3, 5], k: [2, 1, 4, 3, 6], h: [5, 3, 4, 1, 2], m: [1, 3, 2, 5, 4] }, 'values_too_large'],
  ];
  for (const [input, reason, more] of cases) {
    let r;
    assert.doesNotThrow(() => { r = T.compareCorrelations({ ...input, ...more }); });
    assert.equal(r.ok, false, JSON.stringify(input)); assert.equal(r.reason, reason, JSON.stringify(input));
  }
});
