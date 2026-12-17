// Power-7: kappa with 3+ categories and 3+ raters (power), and the confidence-interval sample size kappaCIN.
// MIT, Copyright (c) 2026 Daniel Brady.
// References (test/make_r_check5.R, R 4.3.3): own R code for the agreement model (S, N); seeded simulation of the 1-df
// likelihood-ratio test on synthetic data; kappaSize 1.2 CIBinary / CI3Cats..CI5Cats n (run as a reference only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPower } from '../power.mjs';

const P = await loadPower();
const R5 = JSON.parse(readFileSync(new URL('./r_check5.json', import.meta.url), 'utf8'));
const within = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tol ${tol})`);
const big = (c) => c.props.length > 2 && c.raters > 2;

test('kappa, 3+ categories x 3+ raters: analytic N equals the independent R code (1e-6); engine simulation within 4 combined SE of the R LR-test simulation', () => {
  const rows = R5.filter((r) => r.kind === 'power');
  assert.equal(rows.length, 7);
  let worst = 0;
  for (const c of rows) {
    const o = { kappa0: c.kappa0, kappa1: c.kappa1, props: c.props, raters: c.raters };
    const a = P.kappaN({ ...o, method: 'analytic' });
    within(a.nExact, c.nExact, 1e-6 * c.nExact, `N ${c.props} R ${c.raters}`);
    assert.equal(a.n, c.n);
    within(P.kappaPower({ ...o, n: c.n, method: 'analytic' }).power, c.power, 1e-9, 'analytic power at n');
    const sim = P.kappaPower({ ...o, n: c.n, reps: 20000 });   // default method here is the simulation
    assert.equal(sim.method, 'simulation');
    const se = Math.hypot(sim.mcse, Math.sqrt(c.simKnown * (1 - c.simKnown) / c.simKnownTrials));
    within(sim.power, c.simKnown, 4 * se, `simulation ${c.props} R ${c.raters} n ${c.n}`);
    worst = Math.max(worst, Math.abs(c.power - c.simKnown));
    assert.ok(c.kappaSizeN < c.nExact || c.kappa0 === 0.1, 'kappaSize differs (model not identified)');
  }
  // the asymptotic form misses the real test by up to 0.21 at these n (why simulation is the default here); engine: n 32 gap > 0.1
  assert.ok(worst > 0.15 && worst < 0.22, `worst ${worst}`);
  const o32 = { kappa0: 0.2, kappa1: 0.4, props: [0.25, 0.25, 0.25, 0.25], raters: 6, n: 32 };
  assert.ok(P.kappaPower({ ...o32, method: 'analytic' }).power - P.kappaPower(o32).power > 0.1, 'engine analytic vs simulation at n 32');
  const big321 = rows.find((r) => r.n === 321);
  within(big321.power, big321.simKnown, 2 * Math.sqrt(big321.simKnown * (1 - big321.simKnown) / 20000), 'n 321 analytic');
});

test('kappa simulation: size at kappa1 = kappa0 + 1e-7 within 4 combined SE of R (sparse 84-pattern case 0.067); kappaN by simulation reaches the target', () => {
  for (const c of R5.filter((r) => r.kind === 'size')) {
    const sim = P.kappaPower({ kappa0: c.kappa0, kappa1: c.kappa0 + 1e-7, props: c.props, raters: c.raters, n: c.n, reps: 20000, seed: 2 });
    const se = Math.hypot(sim.mcse, Math.sqrt(c.simKnown * (1 - c.simKnown) / c.simKnownTrials));
    within(sim.power, c.simKnown, 4 * se, `size ${c.props} R ${c.raters}`);
  }
  const o = { kappa0: 0.2, kappa1: 0.4, props: [0.25, 0.25, 0.25, 0.25], raters: 6 };
  const r = P.kappaN(o);
  assert.ok(r.method === 'simulation' && r.power >= 0.8 && r.n > r.nExact + 5, `n ${r.n} vs analytic ${r.nExact}`);
  // power is not monotone in n (36..39: 0.741, 0.780, 0.817, 0.749): the first n reaching 0.8 is returned (review round 1)
  assert.equal(r.n, 38);
  for (let k = 20; k < r.n; k++) assert.ok(P.kappaPower({ ...o, n: k }).power < 0.8, `n ${k} falls short (same seed)`);
  assert.ok(P.kappaPower({ ...o, n: 39 }).power < 0.8, 'n 39 dips below again');
  // review round 2: a shallow curve at n near 540 is answered (coarse then fine scan), not refused
  const w = P.kappaN({ ...o, kappa1: 0.25 });
  assert.ok(w.n > 450 && w.n < 650 && w.power >= 0.8, `n ${w.n} ${w.why}`);
});

// 'kappaN by simulation, coarse scan' (review round 3) moved to power7_scan_{1,2,3}.test.mjs, one case per file so the
// three run in parallel (power-8).

test('kappa simulation: method checks and work caps', () => {
  const o = { kappa0: 0.2, kappa1: 0.4, props: [0.25, 0.25, 0.25, 0.25], raters: 6 };
  // 2 raters keep the analytic default (kappaSize reproduced); method checks
  assert.equal(P.kappaN({ kappa0: 0.4, kappa1: 0.6, props: [0.2, 0.3, 0.5] }).method, 'analytic');
  assert.equal(P.kappaN({ ...o, method: 'exact' }).why, 'method');
  assert.equal(P.kappaPower({ ...o, n: 30, reps: 5 }).why, 'reps');
  assert.equal(P.kappaPower({ ...o, n: 30, seed: 2 ** 40 }).why, 'seed');
  assert.equal(P.kappaPower({ ...o, n: 0.3 }).why, 'n');
  assert.equal(P.kappaPower({ ...o, n: 3000, reps: 1e6 }).why, 'simulation_too_large');
  // occupied cells only: 10 categories x 11 raters (167,960 patterns) stays fast
  const t0 = Date.now();
  assert.ok(P.kappaPower({ kappa0: 0.2, kappa1: 0.4, props: new Array(10).fill(0.1), raters: 11, n: 50, reps: 500 }).power >= 0);
  assert.ok(Date.now() - t0 < 5000);
});

test('kappaCIN: kappaSize CI* n exactly for every shape; 3+ x 3+ median simulated limits near kappaL / kappaU', () => {
  const rows = R5.filter((r) => r.kind === 'ci');
  assert.equal(rows.length, 9);
  for (const c of rows) {
    const r = P.kappaCIN({ kappa0: c.kappa0, kappaL: c.kappaL, kappaU: c.kappaU, props: c.props, raters: c.raters });
    within(r.nExact, c.nExact, 1e-6 * c.nExact, `nExact ${c.props} R ${c.raters}`);
    assert.equal(r.n, c.n);
    if (!big(c)) assert.equal(r.n, c.kappaSizeN, `kappaSize CI n ${c.props} R ${c.raters}`);
    else {
      within(c.simMedianLower, c.kappaL, 0.03, 'median lower limit');
      if (c.kappaU !== null) within(c.simMedianUpper, c.kappaU, 0.03, 'median upper limit');
    }
  }
  // prevalence form equals props [p, 1 - p]
  assert.deepEqual(P.kappaCIN({ kappa0: 0.6, kappaL: 0.4, prevalence: 0.3, raters: 3 }).n, P.kappaCIN({ kappa0: 0.6, kappaL: 0.4, props: [0.3, 0.7], raters: 3 }).n);
  // deliberate error: the denominator at kappa0 instead of the limit gives 31 against kappaSize 37 (yes/no, 3 raters)
  assert.notEqual(31, P.kappaCIN({ kappa0: 0.6, kappaL: 0.4, prevalence: 0.3, raters: 3 }).n);
});

test('kappa refusals: limits out of order, too many rating patterns', () => {
  assert.equal(P.kappaCIN({ kappa0: 0.4, kappaL: 0.5, prevalence: 0.3 }).why, 'effect');
  assert.equal(P.kappaCIN({ kappa0: 0.4, kappaL: 0.2, kappaU: 0.3, prevalence: 0.3 }).why, 'effect');
  assert.equal(P.kappaCIN({ kappa0: 0.4, kappaL: 0.2, prevalence: 0.3, alpha: 0.6 }).why, 'alpha_or_sides');
  assert.equal(P.kappaN({ kappa0: 0.4, kappa1: 0.6, props: new Array(10).fill(0.1), raters: 50 }).why, 'too_many_rating_patterns');
  assert.equal(P.kappaCIN({ kappa0: 0.4, kappaL: 0.2, props: new Array(10).fill(0.1), raters: 50 }).why, 'too_many_rating_patterns');
});
