// Ties on paper with a large offset (rule 1 of "Ties" in permutation.mjs): decimals typed with
// offsets 1e3 to 1e9 and 1 to 4 places, against brute-force counts in Python fractions
// (test/decimal-ties.py, refs-decimal-ties.json). The rounding-bound rule alone missed ties here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { twoSample, pairedSignFlip, differences, decimalScale } from '../permutation.mjs';

const refs = JSON.parse(readFileSync(new URL('refs-decimal-ties.json', import.meta.url), 'utf8')).cases;
const ALT = ['two-sided', 'greater', 'less'];
const num = (a) => a.map(Number);

test('perm.dec.1: two samples, offsets 1e3 to 1e9, 1 to 4 decimals, exact counts (Python fractions)', () => {
  const cs = refs.filter(c => c.kind === 'two');
  assert.equal(cs.length, 32); // 28 offsets by places, 4 with negatives and mixed places
  for (const c of cs) for (const alternative of ALT) {
    const r = twoSample(num(c.x), num(c.y), { alternative });
    assert.equal(r.permutations, c.total, c.id); assert.equal(r.tieRule, 'exact-decimal', c.id);
    assert.equal(r.count, c.counts[alternative], c.id + ' ' + alternative);
  }
});

test('perm.dec.2: paired, differences(x, y) exact on the decimals, then sign flips (Python fractions)', () => {
  const cs = refs.filter(c => c.kind === 'pair');
  assert.equal(cs.length, 28);
  for (const c of cs) {
    const d = differences(num(c.x), num(c.y));
    for (const alternative of ALT) assert.equal(pairedSignFlip(d, { alternative }).count, c.counts[alternative], c.id + ' ' + alternative);
  }
  // 1000.7 - 1000.6 is 0.1 on paper; in doubles 0.10000000000002274.
  assert.deepEqual(differences([1000.7, 2.5], [1000.6, 1]), [0.1, 1.5]);
  assert.notEqual(1000.7 - 1000.6, 0.1);
  assert.throws(() => differences([1, 2], [1]), /same number/);
});

test('perm.dec.3: sign flips on large differences typed with 1 to 4 decimals (Python fractions)', () => {
  const cs = refs.filter(c => c.kind === 'sign');
  assert.equal(cs.length, 32); // 28 offsets by places, 4 with negatives and mixed places
  for (const c of cs) for (const alternative of ALT) assert.equal(pairedSignFlip(num(c.d), { alternative }).count, c.counts[alternative], c.id + ' ' + alternative);
});

test('perm.dec.4: Monte Carlo draws count as the same draws on the whole numbers 10^k v', () => {
  for (const id of ['two.1e9.k4', 'two.1e6.k2', 'two.1e3.k1']) {
    const c = refs.find(r => r.id === id), x = num(c.x), y = num(c.y);
    const { k, z } = decimalScale([...x, ...y]);
    assert.ok(k >= 1 && k <= 4, id);
    for (const alternative of ALT) {
      const opts = { alternative, exactLimit: 0, draws: 2000, seed: 7 };
      const whole = twoSample(Array.from(z.subarray(0, x.length)), Array.from(z.subarray(x.length)), opts);
      assert.equal(twoSample(x, y, opts).count, whole.count, id + ' ' + alternative);
    }
  }
  const c = refs.find(r => r.id === 'sign.1e8.k3'), d = num(c.d), { z } = decimalScale(d);
  for (const alternative of ALT) {
    const opts = { alternative, exactLimit: 0, draws: 2000, seed: 11 };
    assert.equal(pairedSignFlip(d, opts).count, pairedSignFlip(Array.from(z), opts).count, alternative);
  }
});

test('perm.dec.5: decimal places found, and when the rule does not apply', () => {
  assert.equal(decimalScale([1000.7, 1000.65, 3]).k, 2);
  assert.deepEqual(Array.from(decimalScale([1000.7, 1000.65, 3]).z), [100070, 100065, 300]);
  assert.equal(decimalScale([0.1 + 0.2]), null); // 0.30000000000000004 is not a short decimal
  assert.equal(decimalScale([1 / 3]), null); // 16 places
  assert.equal(decimalScale([Math.PI]).k, 15); // 3.141592653589793: its shortest form has 15 places
  assert.equal(decimalScale([1e17]), null); // above 2^52
  // Which rule ran is in the result.
  assert.equal(twoSample([0.1 + 0.2, 1], [0.3, 2]).tieRule, 'rounding-bound');
  assert.equal(twoSample([1, 2], [3, 4], { statistic: (p, q) => p[0] - q[0] }).tieRule, 'relative');
  assert.equal(pairedSignFlip([1000.7, -2]).tieRule, 'exact-decimal');
  assert.equal(pairedSignFlip([Math.sqrt(2), 1]).tieRule, 'rounding-bound');
  assert.equal(twoSample(Array.from({ length: 10 }, (_, i) => i + 0.123456789012345), [1.5, 2.25]).tieRule, 'rounding-bound'); // 2 N^2 max|z| past 2^52
  // A small difference beside a large one is still not a tie (exact): 1e9 + 1e-4 typed.
  assert.equal(pairedSignFlip([1000000000.0001, 0.0001]).count, 2);
  // The statistic shown is still the mean difference.
  const r = twoSample([1000.7, 1000.9], [1000.6, 1000.5]);
  assert.ok(Math.abs(r.statistic - 0.25) < 1e-9);
  assert.ok(Math.abs(pairedSignFlip([1000.5, -0.25]).statistic - 500.125) < 1e-12);
});
