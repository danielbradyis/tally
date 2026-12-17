// Faults confirmed against R in docs/jobs/engine-review-2026-11-29 (verify-out-edge4, -eng2; re-checked in
// verify-out-recheck1 and -recheck2) and fixed in job engine-fix-3b. R values (R 4.3.3, BayesFactor 0.9.12.4.7,
// mvtnorm 1.2.4) are those recorded in verify-out-edge4/r1-anova-bf.R.out, r1-resampling.R.out and r2-resampling.R.out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { anova } from '../bayesfactors.mjs';
import { logBfPrior } from '../bfdaprior.mjs';
import { blockLength } from '../seriesboot.mjs';
import { twoSample, pairedSignFlip } from '../permutation.mjs';
import { createStudentisedBlock } from '../studentblock.mjs';
import { createWildCluster } from '../wildcluster.mjs';
import { createRegressionBootstrap } from '../regboot.mjs';
import { createMultiwayWild } from '../multiway.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { createRobust } from '../../lm/robust.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';

const G = await (await import('../generate.mjs')).load(), C = await (await import('../generatecorrelated.mjs')).load();
const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist = await loadDist();
const lm = createLm({ la, dist });
const near = (got, want, label, rel = 1e-9) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, R ${want}`);

test('bayesfactors.mjs anova, balanced, nearly separated groups (R integral of the same marginal; r1-anova-bf.R)', () => {
  near(anova([[0, 1e-9], [1, 1 + 1e-9]], { rscale: 0.5 }).logBf10, 2.01509008535e+01, '1a', 1e-9); // was BF10 1.2655e15
  near(anova([[0, 1e-5], [1, 1 + 1e-5]], { rscale: 0.5 }).logBf10, 1.09405693842e+01, '1b', 1e-9);
  near(anova([[0, 1e-5, 2e-5], [1, 1 + 1e-5, 1 + 2e-5], [3, 3 + 1e-5, 3 + 2e-5]], { rscale: 0.5 }).logBf10, 5.69922335702e+01, '1c', 1e-9);
  near(anova([[1, 2, 4], [3, 5, 6]], { rscale: 0.5 }).bf10, 1.17979181896, 'ordinary data (BayesFactor oneWayAOV.Fstat)', 1e-8);
});
test('bfdaprior.mjs logBfPrior with few df (R integrate; r1-resampling.R)', () => {
  const o = { family: 'cauchy', scale: Math.SQRT1_2 };
  near(logBfPrior(0, 2, 2, o), -0.485011129837085, 't 0 n 2', 1e-10);   // was -0.4850117022
  near(logBfPrior(0, 3, 3, o), -0.575684911497183, 't 0 n 3', 1e-10);
  near(logBfPrior(1.5, 2, 2, o), -0.0465520406025798, 't 1.5 n 2', 1e-10); // was -0.0465533207
  near(logBfPrior(0, 10, 10, o), -0.922906003411616, 't 0 n 10', 1e-10);
});
test('generate.mjs negBinParams with a mean far below the size (r1-resampling.R)', () => {
  near(G.negBinParams({ mean: 1e-9, size: 1e5 }).meanBack, 1e-9, 'mean 1e-9', 1e-24);   // was 9.992007e-10
  near(G.negBinParams({ mean: 5e-12, size: 1e5 }).meanBack, 5e-12, 'mean 5e-12', 1e-26); // was 0
  near(G.negBinParams({ mean: 5e-12, size: 1e5 }).varBack, 5e-12, 'var 5e-12', 1e-24);
  near(1 - G.negBinParams({ mean: 1e-3, size: 1e5 }).p0, 0.0009995002, 'P(X > 0)', 1e-10);
});
test('generatecorrelated.mjs binormalCdf near r = 1 and -1 (mvtnorm pmvnorm and R integrate; r1-resampling.R)', () => {
  for (const [h, k, r, R] of [[0, 0.01, 0.999999, 0.5], [-0.5244, -0.5241, 0.99999975, 0.2999455482296788], [0, 0.001, 0.9999999, 0.4999992135559018],
    [0.3, 0.3001, 0.99999, 0.6172498876851572], [0.5, -0.5, -0.999999, 0.0001986316025071887]]) near(C.binormalCdf(h, k, r), R, [h, k, r].join(), 1e-10);
  near(C.binormalCdf(0.3, -0.2, 0.75), C.binormalCdf(-0.2, 0.3, 0.75), 'symmetric', 1e-13);
  near(C.binormalCdf(0.3, -0.2, 0.7000001), C.binormalCdf(0.3, -0.2, 0.6999999), 'the two branches join at 0.7', 1e-6);
});
test('seriesboot.mjs and studentblock.mjs: a constant series of 0.1 is constant (variance 0; r2-resampling.R)', () => {
  for (const c of [0.1, 0.3, 5]) assert.throws(() => blockLength(new Array(10).fill(c)), /constant/);
  const sb = createStudentisedBlock({ dist });
  for (const type of ['moving', 'circular', 'stationary']) {
    const r = sb.run({ x: new Array(10).fill(0.1), type, blockLength: 2, R: 999 });
    assert.equal(r.se, 0); assert.equal(r.reason, 'zero-variance'); // was se 6.2e-18, reason infinite-quantile
  }
});
test('permutation.mjs: a statistic that is not a number on some rearrangements gives no P (R: NA; r2-resampling.R)', () => {
  const v = (u) => { const m = u.reduce((s, x) => s + x, 0) / u.length; return u.reduce((s, x) => s + (x - m) ** 2, 0) / (u.length - 1); };
  const r = twoSample([1, 2], [1, 2], { statistic: (a, b) => v(a) / v(b), alternative: 'greater' });
  assert.ok(Number.isNaN(r.p)); assert.equal(r.undefinedStatistics, 2); assert.equal(r.warning, 'statistic_not_a_number_on_some_rearrangements'); // was p 0.6667
});
test('permutation.mjs, wildcluster.mjs, regboot.mjs: seed 1 when none is given, as the other modules', () => {
  const x = Array.from({ length: 12 }, (_, i) => i + 1), y = Array.from({ length: 12 }, (_, i) => i + 1.5);
  const a = twoSample(x, y), b = twoSample(x, y, { seed: 1 }); assert.equal(a.p, b.p); assert.equal(a.seed, 1); // was a throw
  const d = Array.from({ length: 25 }, (_, i) => i - 10); assert.equal(pairedSignFlip(d).p, pairedSignFlip(d, { seed: 1 }).p);
  const cl = [], xx = [], yy = [], ce = [0.3, -0.5, 0.8, -0.2, 0.1, -0.6];
  for (let g = 0; g < 6; g++) for (let i = 0; i < 5; i++) { const xi = Math.sin(7 * g + 3 * i + 1); cl.push('c' + g); xx.push(xi); yy.push(0.25 * xi + ce[g] + 0.7 * Math.cos(11 * g + 5 * i)); }
  const fit = lm.fit({ response: 'y', terms: ['x'] }, { y: yy, x: xx, cluster: cl });
  const wcb = createWildCluster({ lm, dist }), rb = createRegressionBootstrap({ lm, dist });
  const o = { param: 'x', cluster: 'cluster', weights: 'rademacher' };
  assert.equal(wcb.test(fit, o).p, wcb.test(fit, { ...o, seed: 1 }).p);
  assert.equal(rb.wildTest(fit, { param: 1 }).p, rb.wildTest(fit, { param: 1, seed: 1 }).p);
});
test('multiway.mjs interval: one rule at every level, a null value is rejected when p <= alpha (r3-multiway-limit.R)', () => {
  const robust = createRobust({ la, dist }), mw = createMultiwayWild({ lm, robust, la, dist });
  const g1 = [], g2 = [], x = [], y = [];
  for (let i = 0; i < 200; i++) { g1.push(i % 20); g2.push((i * 7 + Math.floor(i / 13)) % 15); const xi = Math.sin(1.3 * i + 0.4); x.push(xi);
    y.push(0.3 * xi + 0.5 * Math.cos(2.1 * g1[i]) + 0.4 * Math.sin(1.7 * g2[i]) + 0.6 * Math.cos(3.7 * i)); }
  const fit = lm.fit({ response: 'y', terms: ['x'] }, { y, x, g1, g2 });
  const opt = { param: 'x', clusters: ['g1', 'g2'], bootCluster: 'g1', weights: 'rademacher', draws: 200, seed: 1 };
  for (const [level, pOut, pIn] of [[0.90, 0.1, 0.105], [0.95, 0.05, 0.055]]) { // 0.90 used to keep nulls with p = 0.100
    const { lower, upper } = mw.test(fit, { ...opt, level }).interval, e = 1e-9 * (upper - lower), p = (r) => mw.test(fit, { ...opt, level, nullValue: r }).p;
    near(p(lower - e), pOut, 'outside lower', 1e-12); near(p(upper + e), pOut, 'outside upper', 1e-12); near(p(lower + e), pIn, 'inside lower', 1e-12); near(p(upper - e), pIn, 'inside upper', 1e-12);
  }
  // kept: bootCluster default 'min' (multiway.mjs header "Bootstrap dimension"; boottest's default is every dimension crossed): the result names it
  assert.equal(mw.test(fit, { param: 'x', clusters: ['g1', 'g2'], weights: 'rademacher', draws: 99, seed: 1 }).bootCluster, 1);
});
