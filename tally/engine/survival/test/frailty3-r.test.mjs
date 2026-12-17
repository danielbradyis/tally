// Frailty part 3 (frailty.mjs): the exact Newton step for the sparse solver (conjugate gradients on
// exact products with the penalised information, the sparse Schur matrix as preconditioner), the theta
// refinement on the exact slope of IL, full-information SEs without the dense matrix, and theta = 0 by
// the boundary mixture. R's numbers and the simulated data are in test/frailty3-r.json, made by
// test/frailty3-r.R (R 4.3.3, survival 3.5.8; R a reference only, no code copied). The smaller sets are
// those of frailty-r.json and frailty2-r.json.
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

const R1 = json('frailty-r.json'), R2 = json('frailty2-r.json'), R = json('frailty3-r.json');
const kd = R1.kidlike.data, kid = { time: kd.time, event: kd.event, cluster: kd.cluster, x: { age: kd.age, sexmale: kd.sexmale } };
const sd = R1.sim.data, sim = { time: sd.time, event: sd.event, cluster: sd.cluster, x: { trt: sd.trt, z: sd.z } };
const c = R2.counting.data, cp = { start: c.start, stop: c.stop, event: c.status, cluster: c.cl, x: { x0: c.x0, xt: c.xt } };
const toSet = (d) => ({ time: d.time, event: d.status, cluster: d.cl, x: { trt: d.trt, z: d.z } });
const { prepare, evaluate, penalised, hessVec, ilSlope } = fr._internal;

// Observed (19 November 2026): 1e-14 (efron), 9e-14 (breslow), 2e-13 (start, strata, weights).
test('hessVec equals the dense penalised information times a vector', () => {
  const cases = [[sim, 'efron'], [sim, 'breslow'], [{ ...cp, strata: cp.stop.map((_, i) => i % 3), weights: cp.stop.map((_, i) => 0.5 + (i % 4) * 0.7) }, 'efron']];
  for (const [set, ties] of cases) {
    const S = prepare(set, ties), w = S.d.map((_, k) => 0.3 * Math.sin(k)), b = S.names.map((_, a) => 0.2 - 0.3 * a), nu = 2;
    const evd = evaluate(S, b, w, 'dense'), evs = evaluate(S, b, w, 'sparse');
    const v = Array.from({ length: S.p + S.G }, (_, k) => Math.cos(3 * k)), hv = hessVec(S, evs, w, nu, v);
    for (let a = 0; a < v.length; a++) {
      let s = 0; for (let k = 0; k < v.length; k++) s += evd.I[a][k] * v[k];
      if (a >= S.p) s += nu * Math.exp(w[a - S.p]) * v[a];
      near(`${ties} Hv[${a}]`, hv[a], s, 1e-11, 1e-11);
    }
  }
});

// Observed: rel 1e-7 against a central difference with h = 1e-4 (its own error is about h^2).
test('exact slope d IL / d theta against differences of refitted IL, dense and sparse', () => {
  for (const mode of ['dense', 'sparse']) for (const [set, ties, t] of [[sim, 'efron', 0.4], [kid, 'breslow', 1.5]]) {
    const S = prepare(set, ties), il = (th) => penalised(S, th, S.names.map(() => 0), new Array(S.G).fill(0), mode);
    const h = 1e-4 * t, fd = (il(t + h).il - il(t - h).il) / (2 * h);
    near(`${mode} ${ties} slope`, ilSlope(S, il(t), mode), fd, 1e-6);
  }
});

// The task's bar: the sparse path gives the dense path's numbers to 1e-10 where both run.
// Observed: max 3e-13 relative over theta, coefficients, IL, se, se2, seSparse, theta limits.
test('sparse solver equals the dense solver to 1e-10 (theta, coefficients, IL, SEs, theta limits)', () => {
  const sets = [['kid', kid, {}], ['sim', sim, {}], ['counting', cp, {}], ['counting strata', { ...cp, strata: cp.stop.map((_, i) => i % 2) }, {}],
    ['sim weights', { ...sim, weights: R2.weights.wInt }, {}], ['sim 90', sim, { level: 0.9 }]];
  for (const [nm, set, opt] of sets) for (const ties of ['efron', 'breslow']) {
    const d = fr.fit(set, { ties, ...opt }), s = fr.fit(set, { ties, solver: 'sparse', ...opt }), L = `${nm} ${ties}`;
    assert.equal(d.solver, 'dense'); assert.equal(s.solver, 'sparse'); assert.equal(s.seUsed, 'full');
    near(L + ' theta', s.theta, d.theta, 1e-10);
    d.coefficients.forEach((v, a) => near(L + ' coef', s.coefficients[a], v, 1e-10, 1e-12));
    near(L + ' IL', s.logLikIntegrated, d.logLikIntegrated, 1e-12);
    for (const k of ['se', 'se2', 'seSparse', 'se2Sparse']) d[k].forEach((v, a) => near(`${L} ${k}`, s[k][a], v, 1e-10));
    near(L + ' lower', s.thetaInterval.lower, d.thetaInterval.lower, 1e-10, 1e-14);
    near(L + ' upper', s.thetaInterval.upper, d.thetaInterval.upper, 1e-10);
    d.frailty.forEach((v, k) => near(L + ' w', s.frailty[k], v, 0, 1e-10));
  }
});

// R: theta from optimize on R's fixed-theta IL (tol 1e-10 on log theta), limits by uniroot (1e-13).
// Coefficients and SEs against R's fixed-theta fit at R's profile maximum.
function againstR(label, f, r) {
  const pe = r.profileEfron;
  near(label + ' theta (R profile)', f.theta, pe.theta, 1e-6);
  near(label + ' IL max', f.logLikIntegrated, pe.ilMax, 1e-11);
  near(label + ' Cox', f.logLikCox, pe.logLikCox, 1e-12);
  near(label + ' lower', f.thetaInterval.lower, pe.lower, 1e-6);
  near(label + ' upper', f.thetaInterval.upper, pe.upper, 1e-6);
  near(label + ' zero statistic', f.thetaInterval.zeroStatistic, pe.stat0, 1e-8);
  assert.equal(f.thetaInterval.includesZero, false);
  // R's default outer search stops short of the maximum (g5000: 0.26842 against 0.26992), so the
  // coefficients and SEs are compared with R's fixed-theta fit at the profile maximum
  near(label + ' theta (R default)', f.theta, r.efron.theta, 1e-2);
  pe.atTheta.coefficients.forEach((v, a) => near(label + ' coef', f.coefficients[a], v, 1e-6, 1e-8));
  pe.atTheta.se.forEach((v, a) => near(label + ' seSparse', f.seSparse[a], v, 1e-6));
  pe.atTheta.se2.forEach((v, a) => near(label + ' se2Sparse', f.se2Sparse[a], v, 1e-6));
}

test('2,000 clusters of 3: against R (fit, profile limits Efron 95 % and Breslow 90 %), timed', () => {
  const set = toSet(R.g2000.data);
  let t0 = Date.now(); const f = fr.fit(set); const sec = (Date.now() - t0) / 1000;
  console.log(`# 2,000 clusters, 6,000 rows, efron with limits: ${sec.toFixed(1)} s (R default fit ${R.g2000.efron.rSeconds} s)`);
  assert.equal(f.ok, true); assert.equal(f.solver, 'sparse');
  againstR('g2000', f, R.g2000);
  const b = fr.fit(set, { ties: 'breslow', level: 0.9 }), pb = R.g2000.profileBreslow90;
  near('g2000 breslow theta', b.theta, pb.theta, 1e-6);
  near('g2000 breslow lower', b.thetaInterval.lower, pb.lower, 1e-6);
  near('g2000 breslow upper', b.thetaInterval.upper, pb.upper, 1e-6);
  assert.ok(sec < 120, `took ${sec} s`);
});

test('5,000 clusters of 2 (the cap): against R, timed', () => {
  const set = toSet(R.g5000.data);
  let t0 = Date.now(); const f = fr.fit(set); const sec = (Date.now() - t0) / 1000;
  console.log(`# 5,000 clusters, 10,000 rows, efron with limits: ${sec.toFixed(1)} s (R default fit ${R.g5000.efron.rSeconds} s)`);
  assert.equal(f.ok, true); assert.equal(f.G, 5000);
  againstR('g5000', f, R.g5000);
  assert.ok(sec < 300, `took ${sec} s`);
});

test('theta = 0 by the boundary mixture: statistic between 2.706 and 3.841 gives (0, upper]', () => {
  const r = R.mixture.profileEfron, f = fr.fit(toSet(R.mixture.data)), ci = f.thetaInterval;
  near('mixture theta', f.theta, r.theta, 1e-6);
  near('mixture statistic', ci.zeroStatistic, r.stat0, 1e-6);
  assert.ok(ci.zeroStatistic > 2.706 && ci.zeroStatistic < 3.841);
  near('mixture cut', ci.zeroCut, 2.705543454095404, 1e-12);
  assert.equal(ci.lower, 0); assert.equal(r.lower, 0); assert.equal(ci.includesZero, false);
  near('mixture upper', ci.upper, r.upper, 1e-6);
  assert.ok(f.test.p < 0.05);   // the test of theta = 0 and the set agree
  // the boundary (no frailty left) includes 0; so does a fit whose statistic is below the cut
  const b = fr.fit({ ...sim, cluster: sim.time.map((_, i) => i % 40) });
  assert.equal(b.boundary, true); assert.equal(b.thetaInterval.includesZero, true); assert.equal(b.thetaInterval.zeroStatistic, 0);
  const k = fr.fit(kid, { level: 0.99 });
  near('99 % cut', k.thetaInterval.zeroCut, 2.3263478740408408 ** 2, 1e-12);   // qnorm(0.99)^2 = chi2_1 at 0.98
  assert.equal(k.thetaInterval.includesZero, k.thetaInterval.zeroStatistic <= k.thetaInterval.zeroCut);
});
