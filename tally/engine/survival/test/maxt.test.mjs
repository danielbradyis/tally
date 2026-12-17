// maxt.mjs (the singular-capable Genz-Bretz integrator) against independent quadratures in this
// repository: Tukey's studentized range (all pairs of k equal, independent means: a singular
// correlation of rank k - 1) and Dunnett's one-factor correlation, both by Gauss-Kronrod in
// ../distributions/module/tally_mvt.mjs, at fractional and infinite df. Tolerance: 1e-4 on
// critical values and 2e-5 on probabilities (the integration error).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMaxT, pivotedFactor } from '../maxt.mjs';
import { load } from '../../distributions/module/tally_mvt.mjs';

const M = await loadMaxT(), T = await load();
const pairCorr = (k) => {
  const pr = []; for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) pr.push([i, j]);
  return pr.map(([a, b]) => pr.map(([c, d]) => ((a === c) + (b === d) - (a === d) - (b === c)) / 2));
};
const oneFactor = (lam) => lam.map((a, i) => lam.map((b, j) => (i === j ? 1 : a * b)));

test('pivoted factor: rank of all pairwise differences is k - 1; dependent rows grouped', () => {
  const F = pivotedFactor(pairCorr(4));
  assert.equal(F.rank, 3);
  assert.equal(F.groups.flat().length, 6);
  assert.equal(pivotedFactor([[1, 2], [2, 1]]), null); // not a correlation
});

test('all pairs (singular): P(max) and critical value against the Tukey quadrature', () => {
  for (const [k, df] of [[3, 9.4], [4, 12], [4, Infinity]]) {
    const R = pairCorr(k), c = 2.6;
    const got = M.maxtCdf(c, R, df, 2), want = T.tukey_cdf(c * Math.SQRT2, k, df);
    assert.ok(got.converged && Math.abs(got.value - want) < 2e-5, `k ${k} df ${df}: ${got.value} vs ${want}`);
    const q = M.maxtQuantile(0.95, R, df, 2), qw = T.tukey_quantile(0.95, k, df) / Math.SQRT2;
    assert.ok(Math.abs(q.value - qw) < 1e-4 && q.error < 1e-3, `k ${k} df ${df}: crit ${q.value} vs ${qw}`);
  }
});

test('one-factor correlation: against the Dunnett quadrature, two- and one-sided', () => {
  const lam = [0.5, 0.6, 0.7], R = oneFactor(lam);
  assert.ok(Math.abs(M.maxtQuantile(0.95, R, 7.3, 2).value - T.dunnett_quantile(0.95, lam, 7.3, 2)) < 1e-4);
  assert.ok(Math.abs(M.maxtCdf(2.2, R, Infinity, 1).value - T.dunnett_cdf(2.2, lam, Infinity, 1)) < 2e-5);
  assert.ok(Math.abs(M.maxtCdf(2.2, R, 4.5, 2).value - T.dunnett_cdf(2.2, lam, 4.5, 2)) < 2e-5);
});

test('seeded: same seed, same answer; one variable is the t distribution', () => {
  const R = pairCorr(3);
  assert.equal(M.maxtCdf(2.1, R, 6.5, 2).value, M.maxtCdf(2.1, R, 6.5, 2).value);
  const one = M.maxtCdf(2.1, [[1]], 6.5, 2).value;
  assert.ok(Math.abs(one - (1 - 2 * T.dunnett_sf(2.1, [0], 6.5, 1) / 1)) < 1e-6 || Math.abs(one - T.dunnett_cdf(2.1, [0], 6.5, 2)) < 1e-6);
});

test('bad input gives NaN, never a guess', () => {
  assert.ok(Number.isNaN(M.maxtCdf(2, [[1, 0.5], [0.4, 1]], 5, 2).value)); // not symmetric
  assert.ok(Number.isNaN(M.maxtCdf(2, pairCorr(3), -1, 2).value));
  assert.ok(Number.isNaN(M.maxtQuantile(0.3, pairCorr(3), 5, 2).value));
  assert.ok(Number.isNaN(M.mvtCdf([0, NaN], [1, 1], [[1, 0], [0, 1]], 5).value));
});

// sv.clusterMaxT: refusals and input checks (the numbers are checked against R in maxt-r.test.mjs)
const { engine, dataset, SETTINGS } = await import('./fewcluster-sim.mjs');
const { sv, dist } = await engine();
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

test('clusterMaxT: refusals and bad options', () => {
  const d = dataset(rng(7), SETTINGS.frailty, 'vial', 2, 12);
  const plain = sv.cox({ time: d.time, event: d.event, x: d.x });
  assert.deepEqual(sv.clusterMaxT(plain, { maxt: M }), { ok: false, reason: 'no-cluster' });
  // 3 groups on 6 vials: 2 vials per group, design df under 3, the family is refused
  const few = sv.cox(dataset(rng(8), SETTINGS.frailty, 'vial', 2, 6)), r = sv.clusterMaxT(few, { maxt: M });
  assert.equal(r.ok, false); assert.equal(r.reason, 'too-few-effective-clusters');
  assert.ok(r.rows.some((x) => x.designDf < 3));
  const f = sv.cox(d);
  assert.throws(() => sv.clusterMaxT(f, {}), /max-t functions/);
  assert.throws(() => sv.clusterMaxT(f, { maxt: M, family: 'all' }), /family/);
  assert.throws(() => sv.clusterMaxT(f, { maxt: M, control: 3 }), /control/);
  assert.throws(() => sv.clusterMaxT(f, { maxt: M, terms: [0, 0] }), /terms/);
  assert.throws(() => sv.clusterMaxT(f, { maxt: M, level: 0.3 }), /level/);
});

test('clusterMaxT: another control level and its contrasts; seeded and repeatable', () => {
  const f = sv.cox(dataset(rng(9), SETTINGS.frailty, 'vial', 2, 12));
  const a = sv.clusterMaxT(f, { maxt: M, control: 1 }), b = sv.clusterMaxT(f, { maxt: M, control: 1 });
  assert.equal(a.ok, true);
  assert.deepEqual(a.rows.map((x) => x.levels), [[0, 1], [2, 1]]);
  const [b1, b2] = f.coefficients;
  assert.ok(Math.abs(a.rows[0].estimate + b1) < 1e-12 && Math.abs(a.rows[1].estimate - (b2 - b1)) < 1e-12);
  assert.deepEqual(a.rows, b.rows);
  // simultaneous limits are wider than each contrast's own t limits; adjusted P not below the unadjusted
  a.rows.forEach((x) => { assert.ok(x.critical > M.maxtQuantile(0.95, [[1]], x.jointDf, 2).value - 1e-4); assert.ok(x.pAdjusted >= dist.tTwoSided(x.t, x.jointDf) - 1e-4); });
});

test('clusterMaxT rule: Bonferroni below 8 df (warned), max-t on the smallest df from 8', () => {
  const small = sv.cox(dataset(rng(9), SETTINGS.frailty, 'vial', 2, 12)), a = sv.clusterMaxT(small, { maxt: M, family: 'pairs' });
  assert.equal(a.ok, true); assert.ok(a.smallestDf < 8);
  assert.equal(a.method, 'bonferroni'); assert.ok(a.warnings.includes('few-effective-clusters'));
  a.rows.forEach((x) => { assert.equal(x.pAdjusted, Math.min(1, 3 * x.p)); assert.ok(Math.abs(x.critical - dist.tInv(1 - 0.05 / 6, x.df)) < 1e-12); });
  const big = sv.cox(dataset(rng(11), SETTINGS.frailty, 'vial', 2, 30)), b = sv.clusterMaxT(big, { maxt: M, family: 'pairs' });
  assert.equal(b.ok, true); assert.ok(b.smallestDf >= 8, String(b.smallestDf));
  assert.equal(b.method, 'max-t'); assert.equal(b.df, b.smallestDf); assert.deepEqual(b.warnings, []);
  assert.deepEqual(b.rows, sv.clusterMaxT(big, { maxt: M, family: 'pairs', dfRule: 'min' }).rows);
  // max-t limits are narrower than Bonferroni's at the same df
  b.rows.forEach((x) => assert.ok(x.critical < dist.tInv(1 - 0.05 / 6, b.df)));
});
