// Block bootstrap: exact moments of the resampling distribution, and deliberate errors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createBlockBootstrap, resampleBlocks } from '../blockbootstrap.mjs';
import { createRng } from '../rng.mjs';

const dist = await loadDist(), bb = createBlockBootstrap({ dist });
const mean = v => v.reduce((s, x) => s + x, 0) / v.length;
// An AR(1)-like series, fixed (own generator, no RNG module involved).
const series = (n, phi) => { let s = 7, e = 0, out = []; const u = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648; for (let i = 0; i < n; i++) { e = phi * e + (u() - 0.5); out.push(e); } return out; };
const sd = v => { const m = mean(v); return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)); };

// Exact: with n = k l, the bootstrap mean is the mean of k independent block means, each uniform over
// the block-mean population M (n values circular, n - l + 1 values moving). So
// Var*(mean) = Var_pop(M) / k, and E*(mean) = mean(M) (= the sample mean for circular blocks).
function exactMoments(x, l, circular) {
  const n = x.length, S = circular ? n : n - l + 1, M = [];
  for (let s = 0; s < S; s++) { let a = 0; for (let j = 0; j < l; j++) a += x[circular ? (s + j) % n : s + j]; M.push(a / l); }
  const mu = mean(M); return { mean: mu, variance: M.reduce((a, m) => a + (m - mu) ** 2, 0) / S / (n / l) };
}

test('resampling distribution of the mean matches its exact mean and variance (both types, 3 block lengths)', () => {
  const x = series(60, 0.6);
  for (const type of ['circular', 'moving']) for (const l of [1, 5, 12]) {
    const ex = exactMoments(x, l, type === 'circular'), R = 40000;
    const r = bb.run({ x, statistic: mean, blockLength: l, type, R, seed: 5 + l });
    const seMean = Math.sqrt(ex.variance / R), seVar = ex.variance * Math.sqrt(2 / (R - 1)) * 1.1; // normal-theory SE of a variance, with slack for kurtosis
    const m = mean(r.replicates), v = sd(r.replicates) ** 2;
    assert.ok(Math.abs(m - ex.mean) <= 4 * seMean, `${type} l ${l}: mean ${m} vs ${ex.mean}`);
    assert.ok(Math.abs(v - ex.variance) <= 4 * seVar, `${type} l ${l}: variance ${v} vs ${ex.variance}`);
    assert.equal(r.n, 60); assert.equal(r.seed, 5 + l); assert.ok(r.generator);
  }
});
test('l = 1 is the ordinary bootstrap: se of the mean is about sd / sqrt(n) * sqrt((n - 1) / n)', () => {
  const x = series(80, 0), r = bb.run({ x, statistic: mean, blockLength: 1, R: 40000, seed: 3 });
  const want = Math.sqrt((x.reduce((s, v) => s + (v - mean(x)) ** 2, 0) / 80) / 80);
  assert.ok(Math.abs(r.se - want) <= 4 * want / Math.sqrt(2 * 40000), `${r.se} vs ${want}`);
});
test('blocks: circular wraps to the front, moving never does; every resample is built from whole blocks', () => {
  const x = Array.from({ length: 10 }, (_, i) => i), rng = createRng(9);
  let wrapped = false;
  for (let r = 0; r < 500; r++) {
    const c = Array.from(resampleBlocks(x, 4, true, rng)), m = Array.from(resampleBlocks(x, 4, false, rng));
    for (let b = 0; b < 10; b += 4) { // within a block, steps are +1 (mod 10 for circular)
      for (let j = 1; j < Math.min(4, 10 - b); j++) { assert.equal(c[b + j], (c[b + j - 1] + 1) % 10); assert.equal(m[b + j], m[b + j - 1] + 1); }
      if (c[b] > 6 && Math.min(4, 10 - b) === 4 && c[b + 3] < c[b]) wrapped = true;
    }
    assert.ok(m.every(v => v >= 0 && v <= 9));
  }
  assert.ok(wrapped, 'a circular block wrapped');
});
test('blocks give a clearly larger se than l = 1 for positively correlated data (the point of the method)', () => {
  const x = series(200, 0.7), se = l => bb.run({ x, statistic: mean, blockLength: l, R: 4000, seed: 2 }).se;
  assert.ok(se(1) * 1.4 < se(10) && se(1) * 1.4 < se(30), `${se(1)} ${se(10)} ${se(30)}`);
});
test('intervals contain the estimate; percentile limits equal the sorted replicates; same seed same result', () => {
  const x = series(50, 0.5), a = bb.run({ x, statistic: mean, blockLength: 6, R: 999, seed: 8 }), b = bb.run({ x, statistic: mean, blockLength: 6, R: 999, seed: 8 });
  assert.deepEqual(Array.from(a.replicates), Array.from(b.replicates));
  const s = Array.from(a.replicates).sort((p, q) => p - q); // R = 999: 0.025 * 1000 = 25th and 975th
  assert.equal(a.percentile.lower, s[24]); assert.equal(a.percentile.upper, s[974]);
  assert.ok(a.percentile.lower < a.estimate && a.estimate < a.percentile.upper);
  assert.ok(a.basic.lower < a.estimate && a.estimate < a.basic.upper);
});
test('refusals and deliberate errors', () => {
  const x = series(30, 0.5);
  assert.throws(() => bb.run({ x, statistic: mean, blockLength: 31 }), /blockLength/);
  assert.throws(() => bb.run({ x, statistic: mean, blockLength: 0 }), /blockLength/);
  assert.throws(() => bb.run({ x, statistic: mean, blockLength: 3, type: 'stationary' }), /type/);
  assert.throws(() => bb.run({ x: [1], statistic: mean, blockLength: 1 }), /at least 2/);
  assert.throws(() => bb.run({ x: [1, NaN, 3], statistic: mean, blockLength: 1 }), /finite/);
  assert.equal(bb.run({ x, statistic: () => NaN, blockLength: 3 }).reason, 'nonfinite-estimate');
  let c = 0; assert.equal(bb.run({ x, statistic: v => (c++ === 5 ? NaN : mean(v)), blockLength: 3, R: 50 }).reason, 'nonfinite-resamples');
  // Deliberate error: a circular run that does not wrap (moving blocks) has a different exact mean for a trending series.
  const trend = Array.from({ length: 40 }, (_, i) => i * i / 10), c1 = exactMoments(trend, 8, true), m1 = exactMoments(trend, 8, false);
  assert.ok(Math.abs(c1.mean - mean(trend)) < 1e-12 && Math.abs(m1.mean - mean(trend)) > 0.3, 'moving blocks are biased at the ends; circular are not');
  const r = bb.run({ x: trend, statistic: mean, blockLength: 8, type: 'moving', R: 20000, seed: 4 });
  assert.ok(Math.abs(mean(r.replicates) - m1.mean) < 0.2 && Math.abs(mean(r.replicates) - mean(trend)) > 0.3);
});
