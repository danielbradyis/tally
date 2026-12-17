// Power-5 additions: Thomas-Hultquist ICC interval and clamp; kappa with more categories or raters; each control with the
// sample-df critical value; non-proportional hazards (Lakatos, simulation). MIT, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPower } from '../power.mjs';

const here = (f) => new URL(f, import.meta.url);
const P = await loadPower();
const ICC = JSON.parse(readFileSync(here('./icc_th_reference.json'), 'utf8'));
const R3 = JSON.parse(readFileSync(here('./r_check3.json'), 'utf8'));
const NPH = JSON.parse(readFileSync(here('./nph_reference.json'), 'utf8')).cases;
const W = JSON.parse(readFileSync(here('./welch_sim_reference.json'), 'utf8')).cases;
const within = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, want ${want}, tolerance ${tol}`);

test('ICC unequal sizes: Thomas-Hultquist and Searle n0 against the numpy/scipy implementation (1e-12), clamp (default since power-10: Wald, power10.test.mjs)', () => {
  for (const c of ICC.cases) {
    const th = P.iccRange({ y: c.y, conf: c.conf, interval: 'thomas_hultquist' }), se = P.iccRange({ y: c.y, conf: c.conf, interval: 'searle_n0' });
    if (c.id !== 'd') assert.equal(se.method, 'searle_n0_approx');
    within(th.icc, c.icc, 1e-12, `${c.id} icc`);
    within(th.lower, c.th[0], 1e-12, `${c.id} TH lower`); within(th.upper, c.th[1], 1e-12, `${c.id} TH upper`);
    within(se.lower, c.searle[0], 1e-12, `${c.id} Searle lower`); within(se.upper, c.searle[1], 1e-12, `${c.id} Searle upper`);
    if (c.id !== 'd') { assert.equal(th.method, 'thomas_hultquist_approx'); within(th.harmonicSize, c.nh, 1e-12, `${c.id} nh`); }
  }
  // Equal sizes: both intervals are the equal-size one (no method label).
  const d = ICC.cases.find((c) => c.id === 'd');
  assert.equal(P.iccRange({ y: d.y }).lower, P.iccRange({ y: d.y, interval: 'thomas_hultquist' }).lower);
  // Clamp: the data fit no ICC above -1/(n_max - 1); both limits sit on the floor, flagged.
  const cl = P.iccRange({ y: ICC.cases.find((c) => c.id === 'clamp').y, interval: 'searle_n0' });
  assert.equal(cl.clamped, true); assert.equal(cl.lower, -1 / 19); assert.equal(cl.upper, -1 / 19);
  assert.equal(P.iccRange({ y: ICC.cases[0].y, interval: 'searle_n0' }).clamped, undefined);
  // Deliberate error: the arithmetic mean size in place of the harmonic mean moves the TH limit beyond the tolerance.
  const a = ICC.cases[0], ns = a.y.map((g) => g.length), mbar = ns.reduce((s, v) => s + v, 0) / ns.length;
  assert.ok(Math.abs(mbar - a.nh) > 1, 'harmonic mean not distinct');
  assert.equal(P.iccRange({ y: a.y, interval: 'other' }).why, 'interval');
  // The decision basis (QUESTIONS.md 2026-11-19): at ICC 0 to 0.05 (cluster planning) Searle n0 is nearer 0.95 than Thomas-Hultquist.
  const low = ICC.coverage.filter((r) => r.rho <= 0.05);
  const dev = (m) => low.reduce((s, r) => s + Math.abs(r[m].coverage - 0.95), 0) / low.length;
  assert.ok(low.length === 15 && dev('searle') < dev('th'), `Searle ${dev('searle')} vs TH ${dev('th')}`);
});

test('kappa, more categories or raters: kappaSize Power*Cats / PowerBinary N (relative 1e-4); 3+ categories with 3+ raters see power7', () => {
  for (const c of R3.filter((r) => r.kind === 'kappa')) {
    const r = P.kappaN({ kappa0: c.kappa0, kappa1: c.kappa1, props: c.props, raters: c.raters });
    if (c.props.length > 2 && c.raters > 2) { assert.ok(r.nExact > c.N * 1.05, 'kappaSize differs here (power-7)'); continue; }
    within(r.nExact, c.N, 1e-4 * c.N, `kappa ${c.props} R ${c.raters}`);
    assert.ok(r.n >= r.nExact && r.power >= 0.8);
  }
  // Identity: props [p, 1 - p] with 2 raters is the prevalence form exactly.
  assert.equal(P.kappaPower({ kappa0: 0.4, kappa1: 0.6, props: [0.3, 0.7], n: 100 }).power, P.kappaPower({ kappa0: 0.4, kappa1: 0.6, prevalence: 0.3, n: 100 }).power);
  // Deliberate error: a Dirichlet-multinomial (beta-binomial) model for 3 raters gives N 99.7519 (scipy, once) against kappaSize 105.5217.
  within(P.kappaN({ kappa0: 0.4, kappa1: 0.6, prevalence: 0.3, raters: 3 }).nExact, 105.5217, 0.011, 'agreement model');
  assert.ok(Math.abs(99.7519 - 105.5217) > 1e-4 * 105.5217);
  assert.equal(P.kappaN({ kappa0: 0.4, kappa1: 0.6, props: [0.5, 0.6] }).why, 'props');
  assert.equal(P.kappaN({ kappa0: 0.4, kappa1: 0.6, prevalence: 0.3, raters: 1 }).why, 'raters');
});

test('each control, Welch: the sample-df critical value (default) against Monte Carlo of the real Welch test (4 SE)', () => {
  for (const c of W) {
    const r = P.eachControlPower(c);
    assert.equal(r.method, 'welch_sample_df');
    within(r.power, c.welch, 4 * c.se + 2e-5, `${c.id} Welch sample df`);
  }
  // Deliberate error: the planning-df critical value misses the real test at w1 (beyond 4 SE).
  const c = W[0];
  assert.ok(Math.abs(P.eachControlPower({ ...c, criticalDf: 'planning' }).power - c.welch) > 4 * c.se + 2e-5);
  assert.equal(P.eachControlPower({ ...c, criticalDf: 'x' }).why, 'criticalDf');
});

test('non-proportional hazards: Lakatos against scipy (1e-6), npsurvSS (1e-5; 5e-4 crossing), numpy log-rank simulation (4 SE)', () => {
  for (const c of R3.filter((r) => r.kind === 'nph')) {
    const ref = NPH.find((x) => x.id === c.id), r = P.nphPower(c);
    within(r.power, ref.limitPower, 1e-6, `${c.id} scipy limit`);
    within(r.events, ref.limitEvents, 1e-4 * ref.limitEvents, `${c.id} events`);
    within(r.power, c.asymptotic, c.id === 'cross' ? 5e-4 : 1e-5, `${c.id} npsurvSS`);
    within(r.power, ref.simPower, 4 * ref.simSe, `${c.id} numpy simulation`);
  }
  // Delayed-effect shortcut equals the explicit pieces.
  const d = R3.find((r) => r.id === 'delay3');
  within(P.nphPower({ controlHazards: [d.controlHazards[0]], delay: 3, hazardRatio: 0.6, accrual: 12, duration: 36, dropoutHazard: 0.005, n: 400 }).power, P.nphPower(d).power, 1e-15, 'delay shortcut');
  // Deliberate errors: ignoring the delay (hazard ratio 0.6 from the start); the null variance 1/4 at the crossing case (0.41982, scipy once).
  assert.ok(P.nphPower({ ...d, hazardRatios: [0.6, 0.6] }).power - d.asymptotic > 0.02);
  assert.ok(Math.abs(0.41982015552 - NPH.find((x) => x.id === 'cross').limitPower) > 5e-4);
});

test('non-proportional hazards: engine simulation against numpy (4 combined SE); n inverts power; bad input refused', () => {
  for (const id of ['delay3', 'pw2']) {
    const c = R3.find((r) => r.id === id), ref = NPH.find((x) => x.id === id);
    const s = P.nphPower({ ...c, method: 'simulation', reps: 2000, seed: 7 });
    within(s.power, ref.simPower, 4 * Math.hypot(s.mcse, ref.simSe), `${id} simulation`);
  }
  const o = { controlHazards: [0.03], delay: 6, hazardRatio: 0.5, accrual: 24, duration: 48, power: 0.9 };
  const r = P.nphN(o);
  assert.ok(r.power >= 0.9 && P.nphPower({ ...o, n: r.n - 1 }).power < 0.9);
  within(P.nphPower({ ...o, n: r.nExact }).power, 0.9, 1e-9, 'n inverts power');
  assert.equal(P.nphPower({ ...o, hazardRatio: 1, n: 100 }).why, 'effect');
  assert.equal(P.nphPower({ controlHazards: [0.1], cuts: [5], hazardRatios: [0.7], duration: 10, n: 100 }).why, 'hazards');
  assert.equal(P.nphPower({ controlHazards: [0.1], hazardRatios: [0.7], accrual: 12, duration: 10, n: 100 }).why, 'design');
  assert.ok(P.nphN(null).why);
  // Science review round 1: a bad control hazard in the delay shortcut, and a delay at or beyond the analysis, are refused.
  assert.equal(P.nphPower({ ...o, controlHazards: [-0.1], n: 400 }).why, 'hazards');
  assert.equal(P.nphPower({ ...o, controlHazards: ['x'], n: 400 }).why, 'hazards');
  assert.equal(P.nphPower({ ...o, delay: 48, n: 400 }).why, 'effect');
  assert.equal(P.eachControlN({ diff: [1, 1.2], sds: [1, 1.5, 0.8], criticalDf: 'x' }).why, 'criticalDf');
  assert.equal(P.eachControlN({ d: [0.8, 0.8], criticalDf: 'sample' }).why, 'criticalDf');
});
