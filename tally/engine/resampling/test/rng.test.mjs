// The seeded generator: known answers (from an independent Python version with whole-number
// arithmetic), the jump against the 2^64th power of the step matrix, and the helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRng, createLcg32, GENERATOR } from '../rng.mjs';

test('xoshiro128**: the published first outputs from state 1, 2, 3, 4', () => {
  const r = createRng(0); r.setState([1, 2, 3, 4]);
  assert.deepEqual(Array.from({ length: 6 }, () => r.nextU32()), [11520, 0, 5927040, 70819200, 2031721883, 1637235492]);
});

test('seeding: SplitMix32 state and first five outputs, four seeds (Python reference)', () => {
  const want = {
    0: [[1684164658, 3653269916, 2939563536, 2141751570], [1789933344, 44971166, 2521387044, 3848737593, 1138324114]],
    1: [[1580013426, 350525680, 3524174333, 3011703609], [393288148, 2174103013, 3814759091, 2092745082, 1865176206]],
    20261118: [[3112683718, 10094613, 1657453822, 3862943336], [2310396041, 1885992397, 1218530165, 685767829, 3089359509]],
    4294967295: [[3950124170, 4293442868, 1302505678, 2762329221], [4104197751, 1825856343, 1152209388, 2427537429, 3685145430]],
  };
  for (const [seed, [state, outs]] of Object.entries(want)) {
    const r = createRng(Number(seed));
    assert.deepEqual(r.state(), state, 'state, seed ' + seed);
    assert.deepEqual(Array.from({ length: 5 }, () => r.nextU32()), outs, 'outputs, seed ' + seed);
  }
});

test('rng.reproducible: the same seed gives the same draws; another seed or stream does not', () => {
  const draw = (seed, stream) => { const r = createRng(seed, stream); return [r.uniform(), r.below(1000), r.uniform(), ...r.shuffle([1, 2, 3, 4, 5, 6, 7, 8])]; };
  assert.deepEqual(draw(1, 0), draw(1, 0));
  assert.notDeepEqual(draw(1, 0), draw(2, 0));
  assert.notDeepEqual(draw(1, 0), draw(1, 1));
  assert.equal(createRng(1).generator, GENERATOR);
});

test('jump: equals 2^64 steps (step matrix over GF(2), squared 64 times)', () => {
  // Column j of the step matrix = the state after one step from the state with only bit j set.
  const toBig = (w) => BigInt(w[0]) | (BigInt(w[1]) << 32n) | (BigInt(w[2]) << 64n) | (BigInt(w[3]) << 96n);
  const fromBig = (b) => [0, 1, 2, 3].map(i => Number((b >> BigInt(32 * i)) & 0xffffffffn));
  const r = createRng(0);
  let cols = [];
  for (let j = 0; j < 128; j++) { r.setState(fromBig(1n << BigInt(j))); r.nextU32(); cols.push(toBig(r.state())); }
  const apply = (m, v) => { let o = 0n; for (let j = 0; j < 128; j++) if ((v >> BigInt(j)) & 1n) o ^= m[j]; return o; };
  for (let k = 0; k < 64; k++) cols = cols.map(c => apply(cols, c));
  for (const seed of [1, 20261118]) {
    const a = createRng(seed); const start = toBig(a.state()); a.jump();
    assert.equal(toBig(a.state()), apply(cols, start), 'seed ' + seed);
    assert.deepEqual(createRng(seed, 1).state(), a.state());
  }
  // Deliberate error: one step short of 2^64 is not the jump.
  const a = createRng(1); const start = toBig(a.state()); a.jump(); a.nextU32();
  assert.notEqual(toBig(a.state()), apply(cols, start));
});

test('uniform lies in [0, 1) with 53 bits; below(n) is in range and close to uniform', () => {
  const r = createRng(7);
  let sum = 0;
  for (let i = 0; i < 100000; i++) { const u = r.uniform(); assert.ok(u >= 0 && u < 1); sum += u; }
  assert.ok(Math.abs(sum / 100000 - 0.5) < 4 * Math.sqrt(1 / 12 / 100000), 'mean within 4 standard errors');
  const counts = new Array(7).fill(0);
  for (let i = 0; i < 70000; i++) counts[r.below(7)]++;
  const chi2 = counts.reduce((s, c) => s + (c - 10000) ** 2 / 10000, 0);
  assert.ok(chi2 < 22.46, 'chi-square on 6 df below its 0.999 point, got ' + chi2); // qchisq(0.999, 6)
  assert.equal(createRng(3).below(1), 0);
  const big = createRng(3).below(4294967296); assert.ok(Number.isInteger(big) && big >= 0);
  const s = createRng(5).shuffle(Array.from({ length: 50 }, (_, i) => i));
  assert.deepEqual([...s].sort((x, y) => x - y), Array.from({ length: 50 }, (_, i) => i));
});

test('bad seeds and arguments are refused', () => {
  for (const s of [-1, 1.5, 4294967296, NaN, '1', undefined]) assert.throws(() => createRng(s), /seed/);
  assert.throws(() => createRng(1, -1), /stream/);
  assert.throws(() => createRng(1).below(0), /below/);
  assert.throws(() => createRng(1).below(2.5), /below/);
});

test('stored case G8.sem.1: the index rule gives the stored first 10, last 10 and sum', () => {
  const cases = JSON.parse(readFileSync(new URL('../../../docs/research/2026-11-16 R reference values/refs-latent-omics.json', import.meta.url), 'utf8')).cases;
  const c = cases.find(k => k.id === 'G8.sem.1'), b = c.args[1].bootstrap, n = c.args[0].length;
  assert.equal(n, 300);
  const r = createLcg32(b.seed), total = b.resamples * n;
  const first = [], last = []; let sum = 0;
  for (let i = 0; i < total; i++) { const k = r.below(n); sum += k; if (i < 10) first.push(k); if (i >= total - 10) last.push(k); }
  assert.deepEqual(first, b.indexCheck.first10);
  assert.deepEqual(last, b.indexCheck.last10);
  assert.equal(sum, b.indexCheck.sum);
});
