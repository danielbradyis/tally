// Batch 4, group 2 (24 Nov 2026): skewness and kurtosis with standard errors, D'Agostino's skewness test and the
// Anscombe-Glynn kurtosis test against R 4.3.3 (e1071 types 1, 2, 3; moments; refs-batch4.json cases 1.3.skew.*; the
// tests equal SciPy skewtest and kurtosistest, asserted in refs_batch4_check.py). Run: node --test engine/results/test/shape.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, anscombeZ, dagostinoZ } from '../describe.mjs';

const D = await load();
const REF = new Map(JSON.parse(readFileSync(new URL('./refs-batch4.json', import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const T = { rel: 1e-9, abs: 1e-12 };
const sound = (r, what) => {
  const scan = (v, path) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}${path} = ${v}`); else if (v && typeof v === 'object') for (const k of Object.keys(v)) scan(v[k], path + '.' + k); };
  scan(r, ''); assert.deepEqual(JSON.parse(JSON.stringify(r)), r, what + ': JSON round trip');
};

for (const id of ['1.3.skew.n8', '1.3.skew.n20', '1.3.skew.n200']) test(id + ': G1, G2 with exact SEs and z; g1, b1, g2, b2; the two tests where n allows', () => {
  const c = REF.get(id), e = c.expect, r = D.skewKurt(c.args.x);
  assert.equal(r.ok, true, r.reason); assert.equal(r.n, e.n); assert.equal(r.skewness.main, 'G1_type_2'); assert.equal(r.kurtosis.main, 'G2_type_2_excess');
  near(r.skewness.G1, e.G1, c.tol, 'G1'); near(r.skewness.se, e.seG1, c.tol, 'SE G1'); near(r.skewness.z, e.zG1, c.tol, 'z G1'); near(r.skewness.g1, e.g1, c.tol, 'g1'); near(r.skewness.b1, e.b1, c.tol, 'b1');
  near(r.kurtosis.G2, e.G2, c.tol, 'G2'); near(r.kurtosis.se, e.seG2, c.tol, 'SE G2'); near(r.kurtosis.z, e.zG2, c.tol, 'z G2'); near(r.kurtosis.g2, e.g2, c.tol, 'g2'); near(r.kurtosis.b2, e.b2, c.tol, 'b2');
  // the large-sample forms sqrt(6/n), sqrt(24/n) are not the ones returned
  assert.ok(Math.abs(r.skewness.se - e.seG1large) > 1e-4 * e.seG1large); assert.ok(Math.abs(r.kurtosis.se - e.seG2large) > 1e-4 * e.seG2large);
  assert.equal(r.tests.skewness.method, 'dagostino_1970'); near(r.tests.skewness.value, e.agostinoZ, c.tol, 'D\'Agostino z'); near(r.tests.skewness.p, e.agostinoP, c.tol, 'D\'Agostino p');
  if (e.n >= 20) { assert.equal(r.tests.kurtosis.method, 'anscombe_glynn_1983'); near(r.tests.kurtosis.value, e.anscombeZ, c.tol, 'Anscombe z'); near(r.tests.kurtosis.p, e.anscombeP, c.tol, 'Anscombe p'); }
  else { assert.equal(r.tests.kurtosis, null); assert.equal(r.tests.kurtosisReason, 'fewer_than_20_values'); }
  // the formulas themselves (not a result route) also at n = 8, where moments and SciPy still compute
  near(anscombeZ(e.anscombeB2, e.n), e.anscombeZ, c.tol, 'Anscombe formula'); near(dagostinoZ(e.agostinoSkewB1, e.n), e.agostinoZ, c.tol, 'D\'Agostino formula');
  assert.deepEqual(r.notes, ['se_assumes_normal_population', 'se_ratio_is_not_a_normality_test']); sound(r, id);
});

test('1.3.skew.n3: skewness given, kurtosis and both tests refused with their reasons (moments gives z = 5.0 there)', () => {
  const c = REF.get('1.3.skew.n3'), e = c.expect, r = D.skewKurt(c.args.x);
  assert.equal(r.ok, true); near(r.skewness.G1, e.G1, c.tol, 'G1'); near(r.skewness.se, e.seG1, c.tol, 'SE'); near(r.skewness.z, e.zG1, c.tol, 'z'); near(r.skewness.g1, e.g1, c.tol, 'g1'); near(r.skewness.b1, e.b1, c.tol, 'b1');
  assert.equal(r.kurtosis, null); assert.equal(r.kurtosisReason, 'fewer_than_4_values');
  assert.equal(r.tests.skewness, null); assert.equal(r.tests.skewnessReason, 'fewer_than_8_values'); assert.equal(r.tests.kurtosis, null); assert.equal(r.tests.kurtosisReason, 'fewer_than_20_values'); sound(r, 'n3');
});
test('constant data, and fewer than 3 values: refused with a reason', () => {
  const r = D.skewKurt(REF.get('1.3.skew.constant').args.x);
  assert.equal(r.ok, false); assert.equal(r.reason, 'no_spread'); assert.equal(r.skewness, undefined);
  assert.equal(D.skewKurt([1e9 + 0.1, 1e9 + 0.1, 1e9 + 0.1, 1e9 + 0.1]).reason, 'no_spread');
  assert.equal(D.skewKurt([1, 2]).reason, 'fewer_than_3_values'); assert.equal(D.skewKurt([4]).reason, 'fewer_than_3_values');
});
test('minimum n of each test: skewness test from 8 values, kurtosis test from 20, kurtosis SE from 4', () => {
  const x = REF.get('1.3.skew.n200').args.x;
  for (const n of [3, 4, 7, 8, 19, 20, 21]) {
    const r = D.skewKurt(x.slice(0, n));
    assert.equal(r.kurtosis === null, n < 4, 'kurtosis at n ' + n); assert.equal(r.tests.skewness === null, n < 8, 'skewness test at n ' + n); assert.equal(r.tests.kurtosis === null, n < 20, 'kurtosis test at n ' + n);
    if (n < 8) assert.equal(r.tests.skewnessReason, 'fewer_than_8_values'); if (n < 20) assert.equal(r.tests.kurtosisReason, 'fewer_than_20_values');
    sound(r, 'n ' + n);
  }
});
test('rules that always hold: negating the data flips skewness and leaves kurtosis; shift, factor and row order change neither', () => {
  const x = REF.get('1.3.skew.n200').args.x, r = D.skewKurt(x), neg = D.skewKurt(x.map(v => -v)), moved = D.skewKurt(x.map(v => 12.5 * v - 300)), rev = D.skewKurt([...x].reverse());
  for (const k of ['G1', 'z', 'g1', 'b1']) { near(neg.skewness[k], -r.skewness[k], T, 'negated ' + k); near(moved.skewness[k], r.skewness[k], T, 'moved ' + k); near(rev.skewness[k], r.skewness[k], T, 'order ' + k); }
  for (const k of ['G2', 'z', 'g2', 'b2']) { near(neg.kurtosis[k], r.kurtosis[k], T, 'negated ' + k); near(moved.kurtosis[k], r.kurtosis[k], T, 'moved ' + k); near(rev.kurtosis[k], r.kurtosis[k], T, 'order ' + k); }
  near(neg.skewness.se, r.skewness.se, T, 'SE depends on n only'); near(neg.tests.skewness.value, -r.tests.skewness.value, T, 'test z flips'); near(neg.tests.skewness.p, r.tests.skewness.p, T, 'p stays');
  near(neg.tests.kurtosis.value, r.tests.kurtosis.value, T, 'kurtosis test stays');
  // a symmetric sample has skewness 0 and a two-sided P of 1
  const s = D.skewKurt([-5, -3, -2, -1, 0, 1, 2, 3, 5]);
  assert.ok(Math.abs(s.skewness.G1) < 1e-12); near(s.tests.skewness.p, 1, T, 'p'); sound(s, 'symmetric');
});
test('awkward inputs: no NaN or Infinity; P inside 0 to 1', () => {
  const sets = [[1, 1, 1, 2], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], [1e-300, 2e-300, 4e-300, 9e-300], [1e70, -1e70, 3e70, 2e69, 0, 1, 2, 3], [1, 2, 3, 4, 5, 6, 7, 1e9],
    Array.from({ length: 25 }, (_, i) => (i < 24 ? 1 : 2)), Array.from({ length: 40 }, (_, i) => i % 2), Array.from({ length: 30 }, (_, i) => i)];
  for (const x of sets) {
    const r = D.skewKurt(x); assert.equal(r.ok, true, r.reason); sound(r, 'n ' + x.length);
    for (const t of [r.tests.skewness, r.tests.kurtosis]) if (t) assert.ok(t.p >= 0 && t.p <= 1);
    assert.ok(r.skewness.se > 0); if (r.kurtosis) assert.ok(r.kurtosis.se > 0);
  }
});

// Review fix 4 (24 Nov 2026): values with a large offset and a small spread. The offsets here are whole multiples of
// 2^-10, so every value is exact in floating point and the exact answer is that of the small whole numbers.
test('skewness and kurtosis of values near 1e6 (and 1e9) with a spread near 1e-3 equal those of the same values without the offset, to 1e-9', () => {
  const k = [0, 1, 1, 2, 3, 5, 8], small = D.skewKurt(k), R9 = { rel: 1e-9, abs: 0 };
  // the small case by plain arithmetic: mean 20/7, moments about it
  const m = 20 / 7, m2 = k.reduce((s, v) => s + (v - m) ** 2, 0) / 7, m3 = k.reduce((s, v) => s + (v - m) ** 3, 0) / 7, m4 = k.reduce((s, v) => s + (v - m) ** 4, 0) / 7;
  near(small.skewness.g1, m3 / m2 ** 1.5, R9, 'g1 of the whole numbers'); near(small.kurtosis.g2, m4 / (m2 * m2) - 3, R9, 'g2 of the whole numbers');
  for (const offset of [1e6, 1e9, -1e9]) {
    const x = k.map(v => offset + v / 1024); x.forEach((v, i) => assert.equal((v - offset) * 1024, k[i], 'exact in floating point'));
    const r = D.skewKurt(x);
    assert.equal(r.ok, true, r.reason);
    for (const f of ['G1', 'g1', 'b1', 'z']) near(r.skewness[f], small.skewness[f], R9, `${f} at offset ${offset}`);
    for (const f of ['G2', 'g2', 'b2', 'z']) near(r.kurtosis[f], small.kurtosis[f], R9, `${f} at offset ${offset}`);
  }
});
