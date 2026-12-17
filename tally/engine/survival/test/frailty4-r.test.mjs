// Frailty part 4 (frailty.mjs): log-normal (gaussian) frailty, as R survival frailty(cl, distribution =
// 'gaussian') with method 'reml' (R's default) or 'aic', and coxme's Laplace ML ('ml'). R's numbers and
// the simulated data are in test/frailty4-r.json, made by test/frailty4-r.R (R 4.3.3, survival 3.5.8,
// coxme 2.2.22; R a reference only, no code copied). References for theta are brute force on R's own
// fixed-theta fits (REML: root of R's equation; AIC and ML: root of a central-difference slope of R's
// criterion), since R's outer searches stop at a relative 1e-5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createFrailty } from '../frailty.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('frailty4-r.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const fr = createFrailty({ la, dist: await loadDist() });
const close = (got, want, rel, abs = 0) => Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want);
const near = (label, got, want, rel, abs) => assert.ok(close(got, want, rel, abs), `${label}: got ${got}, expected ${want} (rel ${rel}, abs ${abs ?? 0})`);
const nearAll = (label, got, want, rel, abs) => want.forEach((v, k) => near(`${label}[${k}]`, got[k], v, rel, abs));
const toSet = (d) => ({ time: d.time, event: d.status, cluster: d.cl, x: { trt: d.trt, z: d.z } });
const gauss = (data, opts) => fr.fit(data, { distribution: 'gaussian', ...opts });
const TOL = 1e-6;

// against R's fixed-theta fit at the reference theta: theta, coefficients, R's se (sparse) and se2, df, logLik
function checkR(label, r, ref, tol = TOL) {
  assert.ok(r.ok, `${label}: ${r.reason}`);
  near(`${label} theta`, r.theta, ref.theta, tol);
  nearAll(`${label} coefficients`, r.coefficients, ref.coefficients, tol);
  nearAll(`${label} se`, r.seSparse, ref.se, tol);
  nearAll(`${label} se2`, r.se2Sparse, ref.se2, tol);
  near(`${label} df frailty`, r.df.frailty, ref.dfFrailty, tol);
  nearAll(`${label} df coefficients`, r.df.coefficients, ref.dfCoef, tol);
  // R's full-Newton loglik (its sparse iteration stops short at many clusters; frailty4-r.R); at 1e-7 since
  // theta differs by up to 1e-6 (the fixed-theta test below checks 1e-10 at the same theta)
  near(`${label} logLik`, r.logLikR, ref.logLikDense, 1e-7);
  near(`${label} trace`, r.trace.value, ref.trH, tol);
}
// against coxme (brute-force maximum of its Integrated loglik): theta, coefficients, coxme's SEs (the full
// inverse information), the Laplace log-likelihood
function checkCoxme(label, r, ref, tol = TOL) {
  assert.ok(r.ok, `${label}: ${r.reason}`);
  near(`${label} theta`, r.theta, ref.theta, tol);
  nearAll(`${label} coefficients`, r.coefficients, ref.coefficients, tol);
  nearAll(`${label} se`, r.se, ref.se, tol);
  near(`${label} logLikIntegrated`, r.logLikIntegrated, ref.logLikIntegrated, 1e-11);
  near(`${label} logLikPenalised`, r.logLikPenalised, ref.logLikPenalised, 1e-10);
}

test('REML, AIC and coxme ML on 40 clusters, Efron and Breslow', () => {
  const set = toSet(R.a.data);
  for (const ties of ['efron', 'breslow']) {
    const ref = R.a[ties];
    checkR(`reml ${ties}`, gauss(set, { ties }), ref.reml);
    checkR(`aic ${ties}`, gauss(set, { ties, method: 'aic' }), ref.aic);
    checkCoxme(`ml ${ties}`, gauss(set, { ties, method: 'ml' }), ref.ml);
    // R's own outer searches (eps 1e-5): REML theta within 1e-5; coxme's BFGS within 1e-5
    near(`reml ${ties} vs R default`, gauss(set, { ties }).theta, ref.remlR.theta, 1e-5);
    near(`ml ${ties} vs coxme own`, gauss(set, { ties, method: 'ml' }).theta, ref.ml.own.theta, 1e-5);
  }
});

test('more than 200 clusters (300): sparse solver vs R sparse REML and AIC, and coxme (dense)', () => {
  const set = toSet(R.big.data);
  const reml = gauss(set);
  assert.equal(reml.solver, 'sparse');
  checkR('big reml', reml, R.big.reml);
  checkR('big aic', gauss(set, { method: 'aic' }), R.big.aic);
  checkCoxme('big ml', gauss(set, { method: 'ml' }), R.big.ml);
});

test('5 clusters: the full trace, as R (non-sparse at 5 clusters or fewer)', () => {
  const set = toSet(R.five.data), r = gauss(set);
  assert.equal(r.trace.form, 'full');
  near('five theta', r.theta, R.five.reml.theta, TOL);
  nearAll('five coefficients', r.coefficients, R.five.reml.coefficients, TOL);
  nearAll('five se (R non-sparse = full)', r.se, R.five.reml.se, TOL);
  near('five trace', r.trace.value, R.five.reml.trH, TOL);
  near('five df frailty (R non-sparse)', r.df.frailty, R.five.reml.dfFrailty, TOL);
  nearAll('five df coefficients (R non-sparse)', r.df.coefficients, R.five.reml.dfCoef, TOL);
  checkCoxme('five ml', gauss(set, { method: 'ml' }), R.five.ml);
  // review finding: solver 'sparse' at 5 clusters used the sparse trace (theta 0.145 against R's 0.184 on
  // another set); it now takes the dense path there
  const s = gauss(set, { solver: 'sparse' });
  assert.equal(s.solver, 'dense');
  near('five sparse-asked theta', s.theta, R.five.reml.theta, TOL);
  near('five sparse-asked df frailty', s.df.frailty, R.five.reml.dfFrailty, TOL);
});

test('non-whole weights carry the weights-not-whole warning (no reference exists for them)', () => {
  const set = { ...toSet(R.a.data), weights: R.a.data.time.map((_, i) => (i % 2 ? 1.5 : 1)) };
  for (const method of ['reml', 'ml']) assert.ok(gauss(set, { method }).warnings.includes('weights-not-whole'), method);
  assert.ok(!gauss({ ...set, weights: R.weights.w }).warnings.includes('weights-not-whole'));
});

test('counting process with strata (REML Efron, AIC Breslow)', () => {
  const c = R.cp.data, set = { start: c.start, stop: c.stop, event: c.status, cluster: c.cl, strata: c.s, x: { trt: c.trt, z: c.z } };
  checkR('cp reml', gauss(set), R.cp.reml);
  checkR('cp aic', gauss(set, { ties: 'breslow', method: 'aic' }), R.cp.aic);
});

// Frequency weights (a weight-k row = k rows), the definition kept for gamma (NOTES-FRAILTY-2.md): equal to
// R on the replicated rows. R coxph(weights =) + gaussian frailty gives another theta (stored, not matched).
test('integer case weights equal R on the replicated rows (Breslow)', () => {
  const set = { ...toSet(R.a.data), weights: R.weights.w };
  const r = gauss(set, { ties: 'breslow' }), ref = R.weights.remlRep;
  assert.ok(r.ok, r.reason);
  near('weights theta', r.theta, ref.theta, TOL);
  nearAll('weights coefficients', r.coefficients, ref.coefficients, TOL);
  near('weights logLik', r.logLikR, ref.logLikDense, 1e-9);
  nearAll('weights se2', r.se2Sparse, ref.se2, TOL);
  assert.ok(Math.abs(r.theta - R.weights.reml.theta) > 0.1, 'R weighted fit differs from replication');
});

test('sparse solver equals dense, all methods', () => {
  const set = toSet(R.a.data);
  for (const method of ['reml', 'aic', 'ml']) {
    const d = gauss(set, { method, solver: 'dense' }), s = gauss(set, { method, solver: 'sparse' });
    near(`${method} theta`, s.theta, d.theta, 1e-9);
    nearAll(`${method} coefficients`, s.coefficients, d.coefficients, 1e-9);
    nearAll(`${method} se (CG)`, s.se, d.se, 1e-9);
  }
});

test('no frailty in the data: REML follows the sign of R\'s equation at small theta', () => {
  const set = toSet(R.nofrailty.data), r = gauss(set);
  assert.ok(r.ok, r.reason);
  if (R.nofrailty.g1e4 <= 0) {
    assert.equal(r.boundary, true); assert.equal(r.theta, 0);
    nearAll('nofrailty Cox coefficients', r.coefficients, R.nofrailty.cox.coefficients, 1e-8);
  } else assert.ok(r.theta > 0 && r.theta < 0.05, `theta ${r.theta}`);
});

// At R's theta (method 'fixed', as R theta =): no outer search, so the inner fit, SEs, df and trace are
// compared at 1e-8. Observed (19 November 2026): 3e-9 at most (300 clusters).
test('fixed theta equals R frailty(theta =) at 1e-8', () => {
  const c = R.cp.data, cp = { start: c.start, stop: c.stop, event: c.status, cluster: c.cl, strata: c.s, x: { trt: c.trt, z: c.z } };
  const cases = [['a efron', toSet(R.a.data), 'efron', R.a.efron.aic], ['a breslow', toSet(R.a.data), 'breslow', R.a.breslow.reml],
    ['big', toSet(R.big.data), 'efron', R.big.aic], ['big reml', toSet(R.big.data), 'efron', R.big.reml], ['cp', cp, 'breslow', R.cp.aic], ['five', toSet(R.five.data), 'efron', R.five.reml]];
  for (const [label, set, ties, ref] of cases) {
    const r = gauss(set, { ties, theta: ref.theta });
    assert.ok(r.ok, `${label}: ${r.reason}`);
    assert.equal(r.theta, ref.theta);
    nearAll(`${label} coefficients`, r.coefficients, ref.coefficients, 1e-8);
    // R's sparse iteration converges linearly: its frailties at 300 clusters stop about 4e-8 short (observed)
    nearAll(`${label} frailty`, r.frailty, ref.frailty, 1e-6, 2e-7);
    nearAll(`${label} se`, label === 'five' ? r.se : r.seSparse, ref.se, 1e-8);
    nearAll(`${label} se2`, label === 'five' ? r.se2 : r.se2Sparse, ref.se2, 1e-8);
    near(`${label} df frailty`, r.df.frailty, ref.dfFrailty, 1e-8);
    near(`${label} trace`, r.trace.value, ref.trH, 1e-8);
    near(`${label} logLik`, r.logLikR, ref.logLikDense, 1e-10);
  }
});

test('options are checked', () => {
  assert.throws(() => fr.fit(toSet(R.a.data), { theta: 0.5 }), TypeError);   // gamma: no fixed theta
  assert.throws(() => gauss(toSet(R.a.data), { method: 'fixed' }), TypeError);
  assert.throws(() => gauss(toSet(R.a.data), { method: 'aic', theta: 0.5 }), TypeError);
  assert.throws(() => gauss(toSet(R.a.data), { theta: -1 }), TypeError);
  const set = toSet(R.a.data);
  assert.throws(() => fr.fit(set, { distribution: 'lognormal' }), TypeError);
  assert.throws(() => fr.fit(set, { method: 'reml' }), TypeError);   // gamma takes no method
  assert.throws(() => gauss(set, { method: 'em' }), TypeError);
  assert.equal(gauss(set).method.startsWith('REML'), true);
});
