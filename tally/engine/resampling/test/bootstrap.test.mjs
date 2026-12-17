// Bootstrap intervals against R boot 1.3-30 (numbers in refs.json, made by refs.R). R's own
// resamples are fed to the interval code, so the formulas are compared at 1e-9; our own seeded
// draws are then compared with R's inside a stated Monte Carlo error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBootstrap, plan } from '../bootstrap.mjs';
import { createRng } from '../rng.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';

const refs = new Map(JSON.parse(readFileSync(new URL('refs.json', import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const dist = await loadDist();
const boot = createBootstrap({ dist });
const TOL = 1e-9;
function near(got, want, what, rel = TOL) {
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
}
function nearPair(got, want, what, rel = TOL) { near(got.lower, want[0], what + ' lower', rel); near(got.upper, want[1], what + ' upper', rel); }
const mean = (v, idx) => { let s = 0; for (const i of idx) s += v[i]; return s / idx.length; };
const variance = (v, idx) => { const m = mean(v, idx); let s = 0; for (const i of idx) s += (v[i] - m) ** 2; return s / (idx.length - 1); };

test('boot.mean.1: percentile, basic, studentised and BCa at 90, 95 and 99% (R boot.ci)', () => {
  const c = refs.get('boot.mean.1');
  const stat = (idx) => mean(c.x, idx);
  const b = boot.fromReplicates({ t0: c.t0[0], t: c.t, v0: c.t0[1], v: c.v, n: c.x.length, statistic: stat });
  near(boot.jackknife(b).acc[0], c.acc, 'acceleration');
  for (const [level, key] of [[0.95, 'ci95'], [0.9, 'ci90'], [0.99, 'ci99']]) {
    const ci = boot.intervals(b, { level, types: ['percentile', 'basic', 'studentised', 'bca'] })[0];
    for (const type of ['percentile', 'basic', 'studentised', 'bca']) nearPair(ci[type], c[key][type], `${key} ${type}`);
  }
});

test('boot.cor.1: correlation, BCa with jackknife acceleration (R boot.ci)', () => {
  const c = refs.get('boot.cor.1');
  const cor = (idx) => {
    const mu = mean(c.u, idx), mw = mean(c.w, idx); let a = 0, bq = 0, d = 0;
    for (const i of idx) { a += (c.u[i] - mu) * (c.w[i] - mw); bq += (c.u[i] - mu) ** 2; d += (c.w[i] - mw) ** 2; }
    return a / Math.sqrt(bq * d);
  };
  const b = boot.fromReplicates({ t0: c.t0, t: c.t, n: c.u.length, statistic: cor });
  near(b.t0[0], cor(Int32Array.from(c.u.keys())), 'estimate');
  near(boot.jackknife(b).acc[0], c.acc, 'acceleration');
  for (const [level, key] of [[0.95, 'ci95'], [0.9, 'ci90']]) {
    const ci = boot.intervals(b, { level })[0];
    for (const type of ['percentile', 'basic', 'bca']) nearPair(ci[type], c[key][type], `${key} ${type}`);
  }
  // Deliberate errors: no acceleration, no bias correction, and the percentile given as basic all miss R's BCa.
  const flat = boot.intervals(b, { acceleration: 0, types: ['bca'] })[0].bca;
  assert.ok(Math.abs(flat.lower - c.ci95.bca[0]) > 1e-4 * Math.abs(c.ci95.bca[0]), 'acceleration 0 must not match');
  const ci = boot.intervals(b)[0];
  assert.ok(Math.abs(ci.percentile.lower - c.ci95.bca[0]) > 1e-4 && Math.abs(ci.percentile.lower - c.ci95.basic[0]) > 1e-4);
});

const diff = (c) => (idx) => {
  let sa = 0, na = 0, sb = 0, nb = 0;
  for (const i of idx) { if (c.g[i] === 'a') { sa += c.y[i]; na++; } else { sb += c.y[i]; nb++; } }
  return sb / nb - sa / na;
};

test('boot.strata.equal: stratified difference of means (R boot with strata)', () => {
  const c = refs.get('boot.strata.equal');
  const b = boot.fromReplicates({ t0: c.t0, t: c.t, n: c.y.length, strata: c.g, statistic: diff(c) });
  assert.equal(b.scheme, 'stratified rows');
  near(boot.jackknife(b).acc[0], c.acc, 'acceleration');
  const ci = boot.intervals(b)[0];
  for (const type of ['percentile', 'basic', 'bca']) nearPair(ci[type], c.ci95[type], type);
});

test('boot.strata.unequal: the stratified acceleration (formula by hand in R), not the one-sample one', () => {
  const c = refs.get('boot.strata.unequal');
  const b = boot.fromReplicates({ t0: c.t0, t: c.t, n: c.y.length, strata: c.g, statistic: diff(c) });
  const acc = boot.jackknife(b).acc[0];
  near(acc, c.accStratified, 'stratified acceleration');
  assert.ok(Math.abs(acc - c.accBootOneSample) > 1e-3 * Math.abs(acc), 'differs from the one-sample formula');
  const ci = boot.intervals(b)[0];
  for (const type of ['percentile', 'basic']) nearPair(ci[type], c.ci95[type], type);
  assert.ok(ci.bca.lower < ci.bca.upper);
});

test('boot.cluster.1: whole clusters resampled; jackknife leaves one cluster out (R boot on cluster sums)', () => {
  const c = refs.get('boot.cluster.1');
  const ratio = (idx) => { let sa = 0, sb = 0; for (const i of idx) { sa += c.a[i]; sb += c.b[i]; } return sa / sb; };
  const b = boot.fromReplicates({ t0: c.t0, t: c.t, n: c.a.length, cluster: c.cluster, statistic: ratio });
  near(boot.jackknife(b).acc[0], c.acc, 'acceleration');
  const ci = boot.intervals(b)[0];
  for (const type of ['percentile', 'basic', 'bca']) nearPair(ci[type], c.ci95[type], type);
  // Deliberate error: treating rows as the units gives another acceleration.
  const rows = boot.fromReplicates({ t0: c.t0, t: c.t, n: c.a.length, statistic: ratio });
  assert.ok(Math.abs(boot.jackknife(rows).acc[0] - c.acc) > 1e-3 * Math.abs(c.acc));
});

test('own seeded draws: reproducible, and within the stated Monte Carlo error of R (199,999 resamples)', () => {
  const c = refs.get('boot.mean.mc'), n = c.x.length, R = 9999;
  const run = (seed) => boot.run({ n, statistic: (idx) => mean(c.x, idx), variance: (idx) => variance(c.x, idx) / idx.length, R, seed });
  const b = run(20261118), again = run(20261118), other = run(20261119);
  assert.deepEqual(Array.from(b.t[0]), Array.from(again.t[0]));
  assert.notDeepEqual(Array.from(b.t[0].slice(0, 20)), Array.from(other.t[0].slice(0, 20)));
  assert.equal(b.seed, 20261118); assert.equal(b.R, R); assert.equal(b.scheme, 'simple'); assert.equal(b.failed, 0);
  // Bootstrap SE of a mean tends to sqrt((n-1)/n) s / sqrt(n); its Monte Carlo SE is about se sqrt((kurtosis - 1) / 4R),
  // below se / sqrt(R) here: 4 of those is 4%.
  near(b.se[0], c.seExact, 'bootstrap se', 4 / Math.sqrt(R));
  assert.ok(Math.abs(b.bias[0]) < 4 * c.seExact / Math.sqrt(R), 'bias of a mean is 0 within 4 Monte Carlo SE');
  // Percentile limits: Monte Carlo SE of a quantile = sqrt(p(1-p)/R) / density; R's own error (199,999) added.
  const ci = boot.intervals(b, { types: ['percentile', 'basic', 'studentised', 'bca'] })[0];
  [0.025, 0.975].forEach((p, i) => {
    const se = Math.sqrt(p * (1 - p)) / c.densityAt[i] * Math.sqrt(1 / R + 1 / c.R);
    const got = i === 0 ? ci.percentile.lower : ci.percentile.upper;
    assert.ok(Math.abs(got - c.percentile[i]) < 4 * se, `percentile limit ${i}: ${got} against ${c.percentile[i]}, 4 SE = ${4 * se}`);
  });
  // The skewed sample: BCa and studentised limits sit to the right of the percentile ones.
  assert.ok(ci.bca.lower > ci.percentile.lower && ci.bca.upper > ci.percentile.upper);
  assert.ok(ci.studentised.upper > ci.percentile.upper);
});

test('schemes: stratified keeps stratum sizes, cluster keeps clusters whole, strata of clusters', () => {
  const g = ['a', 'a', 'a', 'b', 'b', 'b', 'b', 'b'], cl = [1, 1, 2, 2, 3, 3, 3, 4];
  const seen = [];
  boot.run({ n: 8, strata: g, R: 200, seed: 1, statistic: (idx) => { seen.push(Array.from(idx)); return idx.length; } });
  for (const idx of seen) assert.equal(idx.filter(i => g[i] === 'a').length, 3);
  seen.length = 0;
  boot.run({ n: 8, cluster: cl, R: 200, seed: 1, statistic: (idx) => { seen.push(Array.from(idx)); return 0; } });
  for (const idx of seen.slice(1)) {
    let k = 0, clusters = 0;
    while (k < idx.length) { const id = cl[idx[k]], rows = cl.map((v, i) => (v === id ? i : -1)).filter(i => i >= 0); assert.deepEqual(idx.slice(k, k + rows.length), rows); k += rows.length; clusters++; }
    assert.equal(clusters, 4);
  }
  const st = ['s', 's', 's', 's', 's', 't', 't', 't'], cl2 = [1, 1, 2, 2, 2, 3, 4, 4];
  assert.equal(plan(8, st, cl2).scheme, 'stratified cluster');
  assert.deepEqual(plan(8, st, cl2).strata, [[0, 1], [2, 3]]);
  assert.throws(() => plan(8, g, cl), /more than one stratum/);
  assert.deepEqual(plan(4, null, [1, '1', 2, 2]).units, [[0, 1], [2, 3]]); // 1 and "1" are one cluster
});

test('refusals: reason codes, never a wrong number', () => {
  const x = [1, 2, 3, 4, 5, 6];
  assert.throws(() => createBootstrap({}), /dist/);
  assert.throws(() => boot.run({ n: 6, statistic: 5, seed: 1 }), /function/);
  assert.throws(() => boot.run({ n: 6, statistic: () => 1, R: 0, seed: 1 }), /R must/);
  assert.throws(() => boot.run({ n: 6, statistic: () => 1 }), /seed/);
  assert.throws(() => boot.run({ n: 6, statistic: () => 1, seed: 1, strata: [1, 2] }), /one value per row/);
  assert.throws(() => boot.run({ n: 6, statistic: () => 1, seed: 1, cluster: [1, 1, null, 2, 2, 2] }), /missing/);
  const constant = boot.intervals(boot.run({ n: 6, statistic: () => 1, R: 99, seed: 1 }))[0];
  assert.equal(constant.percentile.reason, 'constant-resamples'); assert.equal(constant.bca.reason, 'constant-resamples');
  let call = 0;
  const holes = boot.run({ n: 6, statistic: (idx) => (++call === 5 ? NaN : mean(x, idx)), R: 99, seed: 1 });
  assert.equal(holes.failed, 1);
  assert.equal(boot.intervals(holes)[0].percentile.reason, 'nonfinite-resamples');
  const b = boot.run({ n: 6, statistic: (idx) => mean(x, idx), R: 99, seed: 1 });
  assert.equal(boot.intervals(b, { types: ['studentised'] })[0].studentised.reason, 'no-variance');
  assert.throws(() => boot.intervals(b, { types: ['bc'] }), /unknown interval/);
  assert.throws(() => boot.intervals(b, { level: 1 }), /level/);
  // The smallest value: no resample falls below it, so z0 is not finite.
  const mx = boot.run({ n: 6, statistic: (idx) => Math.min(...Array.from(idx, i => x[i])), R: 99, seed: 1 });
  assert.equal(boot.intervals(mx, { types: ['bca'] })[0].bca.reason, 'all-on-one-side');
  // 19 resamples cannot give a 99% limit: flagged as extreme.
  const few = boot.run({ n: 6, statistic: (idx) => mean(x, idx), R: 19, seed: 1 });
  assert.equal(boot.intervals(few, { level: 0.99, types: ['percentile'] })[0].percentile.extreme, true);
  // Reviewer, round 1: an acceleration past the pole of the BCa adjustment is refused, not returned inverted.
  const even = boot.fromReplicates({ t0: 5, t: Array.from({ length: 999 }, (_, i) => 0.01 + (9.99 * i) / 998) });
  assert.equal(boot.intervals(even, { level: 0.99, types: ['bca'], acceleration: 0.5 })[0].bca.reason, 'acceleration-too-large');
  const fine = boot.intervals(even, { level: 0.99, types: ['bca'], acceleration: 0.05 })[0].bca;
  assert.ok(fine.lower < fine.upper);
  const nan = boot.intervals(boot.fromReplicates({ t0: NaN, t: [1, 2, 3, 4, 5] }), { types: ['percentile', 'basic'] })[0];
  assert.equal(nan.percentile.reason, 'nonfinite-estimate'); assert.equal(nan.basic.reason, 'nonfinite-estimate');
  // Two statistics at once.
  const two = boot.run({ n: 6, statistic: (idx) => [mean(x, idx), variance(x, idx)], R: 199, seed: 2 });
  const out = boot.intervals(two);
  assert.equal(out.length, 2); assert.ok(out[1].bca.lower < out[1].bca.upper);
});
