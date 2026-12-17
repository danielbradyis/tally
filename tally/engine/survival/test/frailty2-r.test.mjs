// Shared gamma frailty (frailty.mjs), part 2, against R survival 3.5.8 (R 4.3.3): profile-likelihood
// limits for theta, counting-process (start, stop] data, case weights, R's df / logLik / AIC, and the
// sparse solver at 1,000 clusters. R's numbers and the simulated data are in test/frailty2-r.json,
// made by `Rscript test/frailty2-r.R` (from tally/engine/survival); the two smaller sets are the
// ones in test/frailty-r.json (same seeds). R is a reference only (LGPL; no code copied).
// Run: npm test (from tally/engine/survival).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createFrailty } from '../frailty.mjs';

const here = (p) => new URL(p, import.meta.url);
const json = (p) => JSON.parse(readFileSync(here(p), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const fr = createFrailty({ la, dist: await loadDist() });
const close = (got, want, rel, abs = 0) => Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want);
const near = (label, got, want, rel, abs) => assert.ok(close(got, want, rel, abs), `${label}: got ${got}, expected ${want} (rel ${rel}, abs ${abs ?? 0})`);

const R1 = json('frailty-r.json'), R = json('frailty2-r.json');
const kd = R1.kidlike.data, kid = { time: kd.time, event: kd.event, cluster: kd.cluster, x: { age: kd.age, sexmale: kd.sexmale } };
const sd = R1.sim.data, sim = { time: sd.time, event: sd.event, cluster: sd.cluster, x: { trt: sd.trt, z: sd.z } };
const sets = { kid, sim };

// Observed (19 November 2026): limits rel <= 1e-9 (R by uniroot on its fixed-theta fits to 1e-12).
test('profile-likelihood limits for theta: R brute force on fixed-theta fits (5 cases and a boundary case)', () => {
  for (const [name, set, ties, level] of [['kidEfron', 'kid', 'efron', 0.95], ['kidBreslow', 'kid', 'breslow', 0.95],
    ['simEfron', 'sim', 'efron', 0.95], ['simBreslow', 'sim', 'breslow', 0.95], ['sim90', 'sim', 'efron', 0.90]]) {
    const r = R.profile[name], f = fr.fit(sets[set], { ties, level }), ci = f.thetaInterval;
    assert.equal(ci.reason, null); assert.equal(ci.level, level);
    near(name + ' theta', f.theta, r.theta, 1e-5);
    near(name + ' lower', ci.lower, r.lower, 1e-7);
    near(name + ' upper', ci.upper, r.upper, 1e-7);
    assert.ok(ci.lower < f.theta && f.theta < ci.upper);
  }
  // boundary: no frailty left (row i in cluster i mod 40); lower 0, upper from IL(0) = the Cox value
  const b = fr.fit({ ...sim, cluster: sim.time.map((_, i) => i % 40) }), r = R.profile.simBoundary;
  assert.equal(b.boundary, true); assert.equal(b.thetaInterval.lower, 0);
  near('boundary upper', b.thetaInterval.upper, r.upper, 1e-7);
  near('boundary Cox', b.logLikCox, r.logLikCox, 1e-12);
  // the limits widen with the level; profile: false gives none
  assert.ok(fr.fit(sim).thetaInterval.upper > fr.fit(sim, { level: 0.9 }).thetaInterval.upper);
  assert.equal(fr.fit(sim, { profile: false }).thetaInterval, null);
});

// Observed: theta rel 3e-7, coefficients abs 4e-7, IL rel 1e-12, SEs rel 1e-6, df frailty rel 2e-3
// (R's df at its own theta; the df moves fast with theta), AIC rel 1e-4.
test('counting-process data (start, stop]: left truncation and a time-varying covariate, against R', () => {
  const c = R.counting.data, cp = { start: c.start, stop: c.stop, event: c.status, cluster: c.cl, x: { x0: c.x0, xt: c.xt } };
  assert.ok(c.start.some((v) => v > 0)); assert.ok(c.cl.length > 120); // truncated entries and split rows present
  for (const ties of ['efron', 'breslow']) {
    const f = fr.fit(cp, { ties }), r = R.counting[ties], nm = 'counting ' + ties;
    assert.equal(f.ok, true); assert.equal(f.boundary, false);
    near(nm + ' theta', f.theta, r.theta, 1e-5);
    r.coefficients.forEach((b, a) => near(nm + ' coef ' + a, f.coefficients[a], b, 1e-5, 1e-6));
    near(nm + ' IL', f.logLikIntegrated, r.logLikIntegrated, 1e-9);
    near(nm + ' Cox', f.logLikCox, r.logLikCox, 1e-12);
    r.se.forEach((s, a) => near(nm + ' seSparse ' + a, f.seSparse[a], s, 1e-5));
    r.se2.forEach((s, a) => near(nm + ' se2Sparse ' + a, f.se2Sparse[a], s, 1e-5));
    r.frailty.forEach((w, k) => near(nm + ' frailty ' + k, f.frailty[k], w, 0, 1e-4));
    near(nm + ' df frailty', f.df.frailty, r.df[2], 5e-3);
    near(nm + ' AIC', f.aicR, r.aic, 1e-3);
    // the sparse path on (start, stop] rows (remove sweep) and with strata (per-stratum flush)
    const s = fr.fit(cp, { ties, solver: 'sparse', profile: false });
    near(nm + ' sparse theta', s.theta, f.theta, 1e-6); near(nm + ' sparse IL', s.logLikIntegrated, f.logLikIntegrated, 1e-10);
    s.seSparse.forEach((v, a) => near(nm + ' sparse seSparse', v, f.seSparse[a], 1e-6));
    const strata = c.cl.map((g) => g % 2), d2 = fr.fit({ ...cp, strata }, { ties, profile: false }), s2 = fr.fit({ ...cp, strata }, { ties, solver: 'sparse', profile: false });
    near(nm + ' strata sparse theta', s2.theta, d2.theta, 1e-6); near(nm + ' strata sparse IL', s2.logLikIntegrated, d2.logLikIntegrated, 1e-10);
    assert.ok(Math.abs(d2.logLikCox - f.logLikCox) > 1e-3);   // strata reach the fit
  }
});

// Observed: df rel <= 2e-5 (coefficients) and 1e-5 (frailty), logLik rel 3e-7, AIC rel 7e-7, LR rel 1e-5.
test("R's degrees of freedom, logLik, AIC and printed likelihood-ratio test", () => {
  for (const [name, set, ties] of [['kidEfron', 'kid', 'efron'], ['kidBreslow', 'kid', 'breslow'], ['simEfron', 'sim', 'efron'], ['simBreslow', 'sim', 'breslow']]) {
    const r = R.dfaic[name], f = fr.fit(sets[set], { ties, profile: false });
    near(name + ' df coef 0', f.df.coefficients[0], r.df[0], 1e-4);
    near(name + ' df coef 1', f.df.coefficients[1], r.df[1], 1e-4);
    near(name + ' df frailty', f.df.frailty, r.df[2], 1e-4);
    near(name + ' df total', f.df.total, r.dfTotal, 1e-4);
    near(name + ' logLik', f.logLikR, r.logLik, 1e-5);   // the partial likelihood at the penalised fit moves fast with theta
    near(name + ' AIC', f.aicR, r.aic, 1e-5);
    near(name + ' LR statistic', f.testR.statistic, r.lrStatistic, 1e-5);
    near(name + ' LR p', f.testR.p, r.lrP, 1e-3);
    assert.equal(f.testR.df, f.df.total);
  }
});

test('case weights: frequency weights, R on the replicated rows; R weighted fit differs (recorded)', () => {
  const W = R.weights, wi = W.wInt, wr = W.wReal;
  // integer weights, Breslow: equal to R's fit on the replicated rows
  const f = fr.fit({ ...sim, weights: wi }, { ties: 'breslow' }), r = W.intBreslowReplicated;
  assert.equal(f.weighted, true); assert.deepEqual(f.warnings, []);
  // R's outer search on the 600 replicated rows stops at theta rel 3e-5 from the engine's; the engine's
  // integrated likelihood is not below R's (the engine's theta is the better maximum)
  near('weights theta', f.theta, r.theta, 1e-4);
  assert.ok(f.logLikIntegrated >= r.logLikIntegrated - 1e-9, `IL ${f.logLikIntegrated} below R ${r.logLikIntegrated}`);
  r.coefficients.forEach((b, a) => near('weights coef ' + a, f.coefficients[a], b, 1e-4, 1e-6));
  near('weights IL', f.logLikIntegrated, r.logLikIntegrated, 1e-10);
  near('weights Cox', f.logLikCox, r.logLikCox, 1e-12);
  // the weighted Cox fit (theta = 0) against R coxph(weights =), Efron and Breslow, whole and non-whole
  for (const [nm, w, ties] of [['intEfron', wi, 'efron'], ['realEfron', wr, 'efron'], ['realBreslow', wr, 'breslow']])
    near(nm + ' weighted Cox', fr.fit({ ...sim, weights: w }, { ties, profile: false }).logLikCox, W[nm].logLikCox, 1e-12);
  // ... and to the engine on the replicated rows
  const rep = (d, w) => { const idx = []; w.forEach((k, i) => { for (let j = 0; j < k; j++) idx.push(i); }); const pick = (a) => idx.map((i) => a[i]); return { time: pick(d.time), event: pick(d.event), cluster: pick(d.cluster), x: { trt: pick(d.x.trt), z: pick(d.x.z) } }; };
  const g = fr.fit(rep(sim, wi), { ties: 'breslow' });
  near('engine replicated theta', f.theta, g.theta, 1e-6);
  f.coefficients.forEach((b, a) => near('engine replicated coef ' + a, b, g.coefficients[a], 0, 1e-7));
  near('engine replicated IL', f.logLikIntegrated, g.logLikIntegrated, 1e-11);
  // R's own weighted frailty fit is not the replicated-row fit: theta differs by more than 10 %
  assert.ok(Math.abs(W.intBreslow.theta / r.theta - 1) > 0.1);
  // non-whole weights: weights 2w equal the rows twice with weights w (exercises the lgamma form)
  const two = fr.fit({ ...sim, weights: wr.map((v) => 2 * v) }, { ties: 'breslow', profile: false });
  const dup = { time: [...sim.time, ...sim.time], event: [...sim.event, ...sim.event], cluster: [...sim.cluster, ...sim.cluster], x: { trt: [...sim.x.trt, ...sim.x.trt], z: [...sim.x.z, ...sim.x.z] }, weights: [...wr, ...wr] };
  const twice = fr.fit(dup, { ties: 'breslow', profile: false });
  assert.deepEqual(two.warnings, ['weights-not-whole']);
  near('2w theta', two.theta, twice.theta, 1e-6);
  near('2w IL', two.logLikIntegrated, twice.logLikIntegrated, 1e-11);
  // all weights 1 equal no weights (Efron and Breslow)
  for (const ties of ['efron', 'breslow']) {
    const a = fr.fit(sim, { ties, profile: false }), b = fr.fit({ ...sim, weights: sim.time.map(() => 1) }, { ties, profile: false });
    near(ties + ' weights 1 theta', b.theta, a.theta, 1e-6);   // golden-section tolerance (1e-7 on log theta); the warm starts differ
    near(ties + ' weights 1 IL', b.logLikIntegrated, a.logLikIntegrated, 1e-11);
    near(ties + ' weights 1 Cox', b.logLikCox, a.logLikCox, 1e-13);
    near(ties + ' weights 1 seSparse', b.seSparse[0], a.seSparse[0], 1e-7);
  }
  assert.throws(() => fr.fit({ ...sim, weights: sim.time.map(() => 0) }), TypeError);
  assert.throws(() => fr.fit({ ...sim, weights: [1, 2] }), TypeError);
  assert.throws(() => fr.fit({ ...sim, weights: sim.time.map((_, i) => (i ? 1 : NaN)) }), TypeError);
});

test('lgamma (Lanczos) and the integrated likelihood at whole and non-whole weighted counts', () => {
  const { lgamma, prepare, penalised } = fr._internal;
  near('lgamma 0.5', lgamma(0.5), 0.5 * Math.log(Math.PI), 1e-14);
  near('lgamma 10', lgamma(10), Math.log(362880), 1e-14);
  assert.ok(Math.abs(lgamma(1)) < 1e-14 && Math.abs(lgamma(2)) < 1e-14);
  near('lgamma 100.5', lgamma(100.5), 361.4355404677776, 1e-13);   // R 4.3.3: sprintf('%.16g', lgamma(100.5))
  // the Stirling difference for large nu against the exact sum at whole d (nu = 1e3 to 1e9)
  const { gammaTerm } = fr._internal;
  for (const nu of [1e3, 1e6, 1e9]) for (const d of [1, 4, 9]) {
    let s = 0; for (let k = 1; k < d; k++) s += Math.log1p(k / nu);
    assert.ok(Math.abs(gammaTerm(nu, d) - s) < 1e-12, `gammaTerm ${nu} ${d}: ${gammaTerm(nu, d)} vs ${s}`);
  }
  near('gammaTerm at nu 100 matches both forms', gammaTerm(100.000001, 2.5), lgamma(102.500001) - lgamma(100.000001) - 2.5 * Math.log(100.000001), 1e-9);
  // sum_{k < d} log(1 + k theta) = lgamma(nu + d) - lgamma(nu) + d log theta
  for (const [th, d] of [[0.3, 5], [2, 3], [0.01, 12]]) {
    let s = 0; for (let k = 1; k < d; k++) s += Math.log1p(k * th);
    near(`identity ${th} ${d}`, lgamma(1 / th + d) - lgamma(1 / th) + d * Math.log(th), s, 1e-11, 1e-12);
  }
  // IL continuous in one weight across 2 (the sum at 2, lgamma at 2 +- 1e-7)
  const W = R.weights.wInt, il = (v) => {
    const w = W.slice(); w[sim.event.indexOf(1)] = v;
    const S = prepare({ ...sim, weights: w }, 'breslow'), r = penalised(S, 0.5, [0.6, -0.4], new Array(S.G).fill(0));
    return r.il;
  };
  const a = il(2 - 1e-7), b = il(2), c = il(2 + 1e-7);
  assert.ok(Math.abs(a - b) < 1e-5 && Math.abs(c - b) < 1e-5 && Math.abs((a + c) / 2 - b) < 1e-9, `${a} ${b} ${c}`);
});

test('sparse solver equals the dense solver on the smaller sets', () => {
  for (const [nm, set] of Object.entries(sets)) for (const ties of ['efron', 'breslow']) {
    const d = fr.fit(set, { ties, profile: false }), s = fr.fit(set, { ties, solver: 'sparse', profile: false });
    assert.equal(s.solver, 'sparse'); assert.equal(s.seUsed, 'full'); assert.equal(d.seUsed, 'full');   // full se by CG since frailty-3
    near(nm + ties + ' theta', s.theta, d.theta, 1e-6);
    d.coefficients.forEach((b, a) => near(nm + ties + ' coef', s.coefficients[a], b, 0, 1e-7));
    d.seSparse.forEach((v, a) => near(nm + ties + ' seSparse', s.seSparse[a], v, 1e-6));
    d.se2Sparse.forEach((v, a) => near(nm + ties + ' se2Sparse', s.se2Sparse[a], v, 1e-6));
    near(nm + ties + ' IL', s.logLikIntegrated, d.logLikIntegrated, 1e-10);
    near(nm + ties + ' df', s.df.frailty, d.df.frailty, 1e-5);
  }
  assert.throws(() => fr.fit(sim, { solver: 'fast' }), TypeError);
});

// Observed: theta rel 4e-8, coefficients abs 4e-7, IL rel 5e-14, SEs rel 3e-7, df rel 2e-6; about 10 s
// here with the profile limits (R 0.5 s; the old dense solver refused above 200 clusters).
test('1,000 clusters of 3: sparse solver against R (default sparse frailty), timed', () => {
  const b = R.big.data, big = { time: b.time, event: b.status, cluster: b.cl, x: { trt: b.trt, z: b.z } }, r = R.big.efron;
  const t0 = Date.now(), f = fr.fit(big), sec = (Date.now() - t0) / 1000;
  console.log(`# 1,000 clusters, 3,000 rows: ${sec.toFixed(1)} s (R ${R.big.rSeconds} s)`);
  assert.equal(f.ok, true); assert.equal(f.G, 1000); assert.equal(f.solver, 'sparse'); assert.equal(f.seUsed, 'full');
  near('big theta', f.theta, r.theta, 1e-5);
  r.coefficients.forEach((v, a) => near('big coef ' + a, f.coefficients[a], v, 1e-5, 1e-6));
  near('big IL', f.logLikIntegrated, r.logLikIntegrated, 1e-9);
  near('big Cox', f.logLikCox, r.logLikCox, 1e-12);
  r.se.forEach((v, a) => near('big seSparse ' + a, f.seSparse[a], v, 1e-5));
  r.se2.forEach((v, a) => near('big se2Sparse ' + a, f.se2Sparse[a], v, 1e-5));
  near('big df frailty', f.df.frailty, r.df[2], 1e-4);
  near('big AIC', f.aicR, r.aic, 1e-6);
  assert.ok(f.thetaInterval.lower < f.theta && f.theta < f.thetaInterval.upper);
  assert.ok(sec < 120, `took ${sec} s`);
});
