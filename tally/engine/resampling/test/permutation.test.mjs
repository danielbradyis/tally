// Permutation tests against brute force in base R (combn and expand.grid; refs.json), exact
// counts; the Monte Carlo path against the exact P within its stated error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { twoSample, pairedSignFlip, choose } from '../permutation.mjs';

const refs = new Map(JSON.parse(readFileSync(new URL('refs.json', import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const median = (a) => { const s = Float64Array.from(a).sort(), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

test('perm.two.1: exact two-sample test, 1,716 relabellings, three alternatives (R combn)', () => {
  const c = refs.get('perm.two.1');
  const two = twoSample(c.x, c.y);
  assert.equal(two.method, 'exact'); assert.equal(two.permutations, c.total); assert.equal(two.mcSe, 0);
  assert.ok(Math.abs(two.statistic - c.statistic) < 1e-12);
  assert.equal(two.count, c.countTwoSided); assert.equal(two.p, c.countTwoSided / c.total);
  assert.equal(twoSample(c.x, c.y, { alternative: 'greater' }).count, c.countGreater);
  assert.equal(twoSample(c.x, c.y, { alternative: 'less' }).count, c.countLess);
  // A function as the statistic: difference of medians.
  const med = twoSample(c.x, c.y, { statistic: (a, b) => median(a) - median(b) });
  assert.ok(Math.abs(med.statistic - c.median.statistic) < 1e-12);
  assert.equal(med.count, c.median.countTwoSided);
  // Swapping the samples keeps the two-sided count and swaps the one-sided ones.
  assert.equal(twoSample(c.y, c.x).count, c.countTwoSided);
  assert.equal(twoSample(c.y, c.x, { alternative: 'less' }).count, c.countGreater);
  // Deliberate error: the one-sided count is not the two-sided one.
  assert.notEqual(c.countGreater, c.countTwoSided);
});

test('perm.sign.1: exact paired sign-flip test, 1,024 patterns, a zero and a tie (R expand.grid)', () => {
  const c = refs.get('perm.sign.1');
  const two = pairedSignFlip(c.d);
  assert.equal(two.method, 'exact'); assert.equal(two.permutations, c.total);
  assert.equal(two.count, c.countTwoSided); assert.equal(two.p, c.countTwoSided / c.total);
  assert.equal(pairedSignFlip(c.d, { alternative: 'greater' }).count, c.countGreater);
  assert.equal(pairedSignFlip(c.d, { alternative: 'less' }).count, c.countLess);
});

test('Monte Carlo: reproducible, P = (count + 1)/(draws + 1), within the stated error of the exact P', () => {
  const c = refs.get('perm.two.1'), exact = c.countTwoSided / c.total;
  const mc = twoSample(c.x, c.y, { exactLimit: 0, draws: 99999, seed: 11 });
  assert.equal(mc.method, 'monte-carlo'); assert.equal(mc.seed, 11);
  assert.equal(mc.p, (mc.count + 1) / 100000);
  assert.ok(mc.mcSe > 0 && Math.abs(mc.count / 99999 - exact) < 4 * mc.mcSe, `P ${mc.count / 99999} against exact ${exact}, SE ${mc.mcSe}`);
  assert.ok(mc.interval99[0] <= exact && exact <= mc.interval99[1]);
  assert.deepEqual(twoSample(c.x, c.y, { exactLimit: 0, draws: 999, seed: 11 }), twoSample(c.x, c.y, { exactLimit: 0, draws: 999, seed: 11 }));
  assert.notEqual(twoSample(c.x, c.y, { exactLimit: 0, draws: 9999, seed: 11 }).count, twoSample(c.x, c.y, { exactLimit: 0, draws: 9999, seed: 12 }).count);
  const s = refs.get('perm.sign.1'), se = s.countTwoSided / s.total;
  const ms = pairedSignFlip(s.d, { exactLimit: 0, draws: 99999, seed: 5 });
  assert.ok(Math.abs(ms.count / 99999 - se) < 4 * ms.mcSe, `sign flip ${ms.count / 99999} against ${se}`);
  // The function statistic on the Monte Carlo path.
  const med = twoSample(c.x, c.y, { exactLimit: 0, draws: 99999, seed: 3, statistic: (a, b) => median(a) - median(b) });
  assert.ok(Math.abs(med.count / 99999 - c.median.countTwoSided / c.total) < 4 * med.mcSe);
  // A separated sample never gives P = 0 by Monte Carlo.
  const far = twoSample([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10.5, 2.5, 3.5], { exactLimit: 0, draws: 999, seed: 1 });
  assert.ok(far.p >= 1 / 1000);
});

test('small cases by hand, the switch to Monte Carlo, and refusals', () => {
  // 2 against 2: 6 relabellings; the observed and its mirror are the most extreme: P = 2/6.
  const tiny = twoSample([1, 2], [5, 9]);
  assert.equal(tiny.permutations, 6); assert.equal(tiny.count, 2);
  assert.equal(twoSample([1, 2], [5, 9], { alternative: 'less' }).count, 1);
  // Three positive differences: 8 patterns, all + and all - : P = 2/8; one-sided 1/8.
  assert.equal(pairedSignFlip([1, 2, 3]).p, 0.25);
  assert.equal(pairedSignFlip([1, 2, 3], { alternative: 'greater' }).p, 0.125);
  // Ties in the last digit: 0.1 + 0.2 and 0.3 are the same value to the test.
  assert.equal(pairedSignFlip([0.1 + 0.2, -0.3]).count, 4);
  // Reviewer, round 1: a statistic that is 0 only up to rounding (8e-17) ties with every exact 0: P = 1.
  assert.equal(twoSample([0.1, 0.2, 0.3], [0.2, 0.1, 0.3]).p, 1);
  assert.equal(twoSample([0.1, 0.2, 0.3], [0.2, 0.1, 0.3], { alternative: 'greater' }).count, twoSample([1, 2, 3], [2, 1, 3], { alternative: 'greater' }).count);
  assert.equal(pairedSignFlip([0.7, 0.1, 0.2, -1.0, 0.3, -0.3]).p, 1);
  assert.equal(pairedSignFlip([0.3, -0.1, -0.2]).p, pairedSignFlip([3, -1, -2]).p);
  assert.equal(pairedSignFlip(Array.from({ length: 31 }, (_, i) => i - 3), { exactLimit: Infinity, seed: 1, draws: 99 }).method, 'monte-carlo');
  assert.equal(twoSample(Array.from({ length: 100 }, (_, i) => i), Array.from({ length: 100 }, (_, i) => i + 0.5), { exactLimit: Infinity, seed: 1, draws: 99 }).method, 'monte-carlo');
  // Reviewer, round 2: a large offset with a small spread; exact fractions give 70/70, 35/70 and 36/70.
  const ox = [1e6 + 1e-4, 1e6 + 3e-4, 1e6 + 5e-4, 1e6 + 7e-4], oy = [1e6, 1e6 + 2e-4, 1e6 + 4e-4, 1e6 + 9e-4];
  assert.equal(twoSample(ox, oy).count, 70);
  assert.equal(twoSample(ox, oy, { alternative: 'greater' }).count, 35);
  // On paper these are 1 3 5 7 against 0 2 4 9 times 1e-4: the 6 ties of the whole-number version count (41). The stored
  // doubles near 1e6 are not evenly spaced, and the rounding bound alone gave 36 (fixed by the exact-decimal rule, 2026-11-19).
  assert.equal(twoSample(ox, oy, { alternative: 'less' }).count, 41);
  // In whole numbers a function as the statistic gives the built-in counts.
  assert.equal(twoSample([1, 3, 5, 7], [0, 2, 4, 9], { alternative: 'less' }).count, 41);
  for (const alternative of ['two-sided', 'greater', 'less']) {
    const whole = twoSample([1, 3, 5, 7], [0, 2, 4, 9], { alternative }).count;
    assert.equal(twoSample([1, 3, 5, 7], [0, 2, 4, 9], { alternative, statistic: (p, q) => (p[0] + p[1] + p[2] + p[3] - q[0] - q[1] - q[2] - q[3]) / 4 }).count, whole, alternative + ' function');
  }
  // A small difference beside a large one is not a tie: flipping 1e-4 changes the mean.
  assert.equal(pairedSignFlip([1e6, 1e-4]).count, 2);
  assert.equal(pairedSignFlip([1e6, 1e-4], { alternative: 'greater' }).count, 1);
  assert.equal(choose(13, 6), 1716); assert.equal(choose(30, 15), 155117520); assert.equal(choose(200, 100), Infinity);
  const x = Array.from({ length: 15 }, (_, i) => i * 1.1), y = Array.from({ length: 15 }, (_, i) => i * 0.9 + 2);
  assert.equal(twoSample(x, y, { seed: 1, draws: 199 }).method, 'monte-carlo'); // 155,117,520 relabellings
  assert.equal(pairedSignFlip(Array.from({ length: 25 }, (_, i) => i - 9.5), { seed: 1, draws: 199 }).method, 'monte-carlo');
  assert.equal(twoSample(x, y).seed, 1); // engine-fix-3b: no seed used to throw /seed/; now seed 1, as the other resampling modules
  assert.throws(() => twoSample([1, NaN], [2, 3]), /finite/);
  assert.throws(() => twoSample([], [2, 3]), /empty/);
  assert.throws(() => twoSample([1, 2], [2, 3], { alternative: 'both' }), /alternative/);
  assert.throws(() => twoSample([1, 2], [2, 3], { statistic: 'median' }), /statistic/);
  assert.throws(() => pairedSignFlip(['1', 2]), /finite/);
  assert.throws(() => twoSample(x, y, { seed: 1, draws: 0 }), /draws/);
});
