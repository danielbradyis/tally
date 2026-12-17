// Batch 4, step 0 (24 Nov 2026): tests of the existing code that batch 4 builds on, written before any new code
// ("test what exists first, then build"). Basic descriptives (basic.mjs describe, through student), Levene and
// Bartlett at equal spreads and with 2 values per group. Run: node --test engine/results/test/batch4-existing.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load as loadBasic } from '../basic.mjs';
import { load as loadResults } from '../results.mjs';

const B = await loadBasic(), R = await loadResults();
const G = lists => lists.map((values, i) => ({ name: 'g' + (i + 1), values }));
const near = (got, want, what, tol = 1e-12) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);

test('basic descriptives of each group: n, mean, SD (divisor n - 1) and median, odd and even n', () => {
  // by hand: [2, 4, 4, 4, 5, 5, 7, 9] mean 5, sum of squares 32, SD sqrt(32/7), median 4.5; [1, 3, 8] mean 4, SD sqrt(13), median 3
  const r = B.student(G([[2, 4, 4, 4, 5, 5, 7, 9], [8, 1, 3]]));
  assert.equal(r.ok, true, r.reason);
  const [a, b] = r.groups;
  assert.equal(a.n, 8); near(a.mean, 5, 'mean'); near(a.sd, Math.sqrt(32 / 7), 'sd'); near(a.median, 4.5, 'median, even n');
  assert.equal(b.n, 3); near(b.mean, 4, 'mean'); near(b.sd, Math.sqrt(13), 'sd'); near(b.median, 3, 'median, odd n, unsorted input');
  // shift and scale: mean and median move with the data, the SD only with the factor
  const m = B.student(G([[2, 4, 4, 4, 5, 5, 7, 9].map(v => 3 * v + 7), [8, 1, 3].map(v => 3 * v + 7)])).groups[0];
  near(m.mean, 22, 'mean 3x + 7'); near(m.median, 20.5, 'median 3x + 7'); near(m.sd, 3 * Math.sqrt(32 / 7), 'sd 3x + 7');
  // the log scale adds the geometric mean
  near(B.onesample([1, 10, 100], { value: 1, log: true }).groups[0].geometricMean, 10, 'geometric mean', 1e-12);
});

test('basic descriptives never reach a result with one value in a group (SD not defined): refused', () => {
  const r = B.student(G([[1, 2, 3], [4]]));
  assert.equal(r.ok, false); assert.equal(r.reason, 'fewer_than_2_units');
});

test('Levene and Bartlett at exactly equal spreads: statistic 0, P 1', () => {
  const same = G([[1, 2, 3, 4, 6], [11, 12, 13, 14, 16], [-5, -4, -3, -2, 0]]);
  for (const opt of [{}, { center: 'median' }]) {
    const l = R.levene(same, opt);
    assert.equal(l.ok, true, l.reason); assert.ok(Math.abs(l.test.value) < 1e-12, 'F ' + l.test.value); near(l.test.p, 1, 'p');
  }
  const b = R.bartlett(same);
  assert.equal(b.ok, true); assert.ok(Math.abs(b.test.value) < 1e-12); near(b.test.p, 1, 'p');
});

test('Levene with 2 values per group: no spread of the deviations is left, refused with the reason; Bartlett still defined', () => {
  const two = G([[1, 2], [3, 7], [10, 30]]);
  for (const opt of [{}, { center: 'median' }]) {
    const l = R.levene(two, opt);
    assert.equal(l.ok, false); assert.equal(l.reason, 'no_spread');
  }
  // Bartlett by hand: variances 0.5, 8, 200, each on 1 df
  const s2 = [0.5, 8, 200], pooled = (0.5 + 8 + 200) / 3;
  const K2 = (3 * Math.log(pooled) - s2.reduce((s, v) => s + Math.log(v), 0)) / (1 + (3 - 1 / 3) / 6);
  const b = R.bartlett(two);
  assert.equal(b.ok, true); near(b.test.value, K2, 'K2'); assert.equal(b.test.df, 2); assert.ok(b.test.p > 0 && b.test.p < 1);
  // one value in a group: refused
  assert.equal(R.levene(G([[1, 2, 3], [4]])).reason, 'fewer_than_2_per_group');
  assert.equal(R.bartlett(G([[1, 2, 3], [4]])).reason, 'fewer_than_2_per_group');
  // a group with no spread at all: Bartlett refuses (ln 0), never Infinity
  assert.equal(R.bartlett(G([[1, 2, 3], [4, 4, 4]])).reason, 'a_group_has_no_spread');
});

test('no result of these carries NaN or Infinity (JSON round trip loses no number)', () => {
  const scan = (v, path) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), path + ' = ' + v); else if (v && typeof v === 'object') for (const k of Object.keys(v)) scan(v[k], path + '.' + k); };
  scan(R.levene(G([[1, 2, 3, 4, 6], [11, 12, 13, 14, 19]])), 'levene');
  scan(R.bartlett(G([[1, 2, 3, 4, 6], [11, 12, 13, 14, 19]])), 'bartlett');
  scan(R.levene(G([[1, 2, 3, 4, 6], [11, 12, 13, 14, 16]])), 'levene, equal spreads');
});
