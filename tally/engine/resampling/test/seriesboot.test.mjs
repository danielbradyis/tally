// Series bootstrap: automatic block length against R np b.star; stationary resamples against the exact
// mean and variance of the resampling distribution (Politis and Romano 1994, Lemma 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createRng } from '../rng.mjs';
import { blockLength, autocov, resampleStationary, createSeriesBootstrap } from '../seriesboot.mjs';

const ref = JSON.parse(readFileSync(new URL('./refs-blocklength.json', import.meta.url)));
const dist = await loadDist(), sb = createSeriesBootstrap({ dist });
const rel = (a, b) => Math.abs(a / b - 1);
const mean = a => { let s = 0; for (const v of a) s += v; return s / a.length; };

test('block length matches R np b.star at 1e-12 (6 series: AR(1) 0 to 0.95, MA(1); n 100 to 1,000)', () => {
  for (const c of ref.cases) {
    const b = blockLength(c.x);
    assert.ok(rel(b.raw.stationary, c.npStationary) < 1e-12, c.name + ' SB');
    assert.ok(rel(b.raw.circular, c.npCircular) < 1e-12, c.name + ' CB');
    assert.ok(rel(b.stationary, Math.max(1, c.npStationary)) < 1e-12);
  }
  // the no-run branch (largest significant lag) is exercised by the AR(0.95) series
  assert.equal(blockLength(ref.cases.find(c => c.name === 'ar0.95_n1000').x).run, false);
  // deliberate error: D_CB in place of D_SB is caught
  const b = blockLength(ref.cases[0].x);
  assert.ok(rel(b.raw.circular, ref.cases[0].npStationary) > 0.1);
  assert.throws(() => blockLength([1, 1, 1, 1]), /constant/);
});

// Exact moments of the stationary bootstrap mean (Politis and Romano 1994, Lemma 1):
// E* = mean(x); n Var* = C(0) + 2 sum_{i=1}^{n-1} [(1 - i/n) q^i + (i/n) q^(n-i)] C(i), q = 1 - 1/b.
function exactVar(x, b) {
  const n = x.length, C = autocov(x, n - 1), q = 1 - 1 / b;
  let s = C[0];
  for (let i = 1; i < n; i++) s += 2 * ((1 - i / n) * q ** i + (i / n) * q ** (n - i)) * C[i];
  return s / n;
}

test('stationary resamples: mean and variance of the bootstrap mean within 4 Monte Carlo SE of exact (3 block lengths)', () => {
  const x = ref.cases[0].x.slice(0, 60), n = x.length, R = 40000, xbar = mean(x);
  for (const b of [1, 4.5, 12]) {
    const rng = createRng(11), m = new Float64Array(R), buf = new Float64Array(n);
    for (let r = 0; r < R; r++) m[r] = mean(resampleStationary(x, b, rng, buf));
    const mu = mean(m), v = m.reduce((s, y) => s + (y - mu) ** 2, 0) / (R - 1);
    const ev = exactVar(x, b), m4 = m.reduce((s, y) => s + (y - mu) ** 4, 0) / R;
    assert.ok(Math.abs(mu - xbar) <= 4 * Math.sqrt(ev / R), `mean b=${b}`);
    assert.ok(Math.abs(v - ev) <= 4 * Math.sqrt((m4 - v * v) / R), `var b=${b}: ${v} vs ${ev}`);
    // deliberate error: the variance for the wrong block length (2b) lies outside
    if (b > 1) assert.ok(Math.abs(v - exactVar(x, 2 * b)) > 4 * Math.sqrt((m4 - v * v) / R), 'wrong b caught');
  }
});

test('run: automatic block length, three schemes, BCa refused, seeded, refusals', () => {
  const x = ref.cases[0].x;
  for (const type of ['stationary', 'moving', 'circular']) {
    const r = sb.run({ x, statistic: mean, type, R: 499, seed: 5, types: ['percentile', 'bca'] });
    assert.equal(r.reason, null);
    assert.equal(r.blockLengthChosen, 'auto');
    assert.equal(r.bca.reason, 'bca-not-valid-for-series');
    assert.ok(r.percentile.lower < r.estimate && r.estimate < r.percentile.upper);
    assert.equal(r.blockLength, type === 'stationary' ? r.blockLengthEstimate.stationary : Math.round(r.blockLengthEstimate[type]));
    assert.deepEqual(sb.run({ x, statistic: mean, type, R: 499, seed: 5 }).replicates, r.replicates);
  }
  // with dependence the block se exceeds the iid se (blocks of 1)
  const iid = sb.run({ x, statistic: mean, type: 'stationary', blockLength: 1, R: 2000, seed: 2 });
  const blk = sb.run({ x, statistic: mean, type: 'stationary', R: 2000, seed: 2 });
  assert.ok(blk.se > 1.3 * iid.se, `${blk.se} vs ${iid.se}`);
  let calls = 0;
  assert.equal(sb.run({ x, statistic: s => (calls++ === 5 ? NaN : mean(s)), type: 'stationary', R: 50 }).reason, 'nonfinite-resamples');
  assert.equal(sb.run({ x, statistic: () => NaN, R: 50 }).reason, 'nonfinite-estimate');
  assert.throws(() => sb.run({ x, statistic: mean, type: 'stationary', blockLength: 0.5 }), /blockLength/);
  assert.throws(() => sb.run({ x: [1, NaN, 2], statistic: mean }), /finite/);
});
