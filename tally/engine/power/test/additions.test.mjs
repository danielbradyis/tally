// Tests for the 19 November additions (branch claude/tally-engine-power-4): each control with unequal variances,
// all contrasts beyond the critical value for any correlation, ICC with unequal group sizes.
// References: welch_sim_reference.json (numpy Monte Carlo, 4,000,000 trials, make_welch_sim_reference.py);
// r_check2.json (R 4.3.3, mvtnorm 1.4.2 pmvt Kshirsagar noncentral t, ICC 2.4.0 ICCest; make_r_check2.R).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPower } from '../power.mjs';

const here = (f) => new URL(f, import.meta.url);
const P = await loadPower();
const W = JSON.parse(readFileSync(here('./welch_sim_reference.json'), 'utf8')).cases;
const R2 = JSON.parse(readFileSync(here('./r_check2.json'), 'utf8'));
const within = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, want ${want}, tolerance ${tol}`);

test('each control, unequal variances: the integral against Monte Carlo of the same test (4 SE) and of the real Welch test (0.01)', () => {
  for (const c of W) {
    const r = P.eachControlPower({ ...c, criticalDf: 'planning' });
    assert.equal(r.method, 'welch_planning_df_approx');
    within(r.power, c.planned, 4 * c.se + 2e-5, `${c.id} planned-df test`);
    within(r.power, c.welch, 0.01, `${c.id} Welch test with sample df`);
  }
  // Deliberate error: treating the contrasts as independent (dropping the shared line mean) falls outside the tolerance.
  const c = W[0], one = (i) => P.eachControlPower({ ...c, criticalDf: 'planning', diff: [c.diff[i]], sds: [c.sds[0], c.sds[i + 1]], nControls: [c.nControls[i]], sides: 1 }).power;
  const indep = one(0) * one(1);
  assert.ok(Math.abs(indep - c.planned) > 4 * c.se + 2e-5, `independence ${indep} not caught`);
});

test('each control, unequal variances: whole n is the smallest reaching the power; bad input refused', () => {
  const o = { diff: [1, 1.2], sds: [1, 1.5, 0.8], power: 0.8 };
  const r = P.eachControlN(o);
  assert.ok(r.power >= 0.8);
  assert.ok(P.eachControlPower({ ...o, nLine: r.n - 1, nControls: [r.n - 1, r.n - 1] }).power < 0.8);
  assert.ok(P.eachControlPower({ diff: [1], sds: [1], nLine: 5, nControls: [5] }).why);
  assert.equal(P.eachControlN({ diff: [1], sds: [1, 1, 1] }).why, 'sds');
  // Line SE 80 times a control SE (science review round 1: 8.6e-4 off with 12 fixed panels): against the same integral
  // with 4 times the panels in Z0 (0.1248311917, computed once), absolute 1e-6.
  within(P.eachControlPower({ diff: [3, 3], sds: [4, 0.05, 0.05], nLine: 3, nControls: [60, 60], criticalDf: 'planning' }).power, 0.1248311917, 1e-6, 'narrow step');
  assert.ok(P.eachControlPower({ diff: [1], sds: [1, 1], nLine: 1, nControls: [5] }).why);
});

test('all contrasts, any correlation: R mvtnorm pmvt (QMC error + 2e-5), the shared-group integral (1e-5), k = 1 the t test (1e-12)', () => {
  for (const c of R2.allContrasts) {
    const r = P.allContrastsPower({ ...c, df: c.df === 'Infinity' ? Infinity : c.df });
    within(r.power, c.power, r.error + 2e-5, `pmvt ncp ${c.ncp}`);
  }
  const nl = 10, nc = [10, 12, 8], d = [1, 1.2, 0.8];
  const lam = nc.map((n) => Math.sqrt((1 / nl) / (1 / nl + 1 / n)));
  const corr = lam.map((a, i) => lam.map((b, j) => (i === j ? 1 : a * b)));
  const e = P.eachControlPower({ d, nLine: nl, nControls: nc });
  const g = P.allContrastsPower({ ncp: d.map((v, i) => v / Math.sqrt(1 / nl + 1 / nc[i])), corr, df: e.df });
  within(g.power, e.power, 1e-5, 'one-factor correlation equals the each-control integral');
  within(P.allContrastsPower({ ncp: [2.1], corr: [[1]], df: 15 }).power, P.tPower({ design: 'one-sample', d: 2.1 / 4, n: 16 }).power, 1e-12, 'k = 1');
  // Deliberate error: ignoring the correlation (identity matrix) falls outside the tolerance.
  const c = R2.allContrasts[0], wrong = P.allContrastsPower({ ...c, corr: c.corr.map((row, i) => row.map((_, j) => +(i === j))) });
  assert.ok(Math.abs(wrong.power - c.power) > 0.01, `identity correlation ${wrong.power} not caught`);
  assert.ok(P.allContrastsPower({ ncp: [1, 1], corr: [[1, 1], [1, 1]], df: 10 }).why);
  assert.ok(P.allContrastsPower({ ncp: [1, 1], corr: [[1, 0.5], [0.4, 1]], df: 10 }).why);
});

test('ICC with unequal group sizes: R ICC::ICCest estimate, n0, interval and Smith SE (1e-12; SE scaled by sqrt(N/(N-1)) since power-10)', () => {
  const zq = 1.959963984540054;
  for (const c of R2.icc) {
    const r = P.iccRange({ y: c.groups, interval: 'searle_n0' });
    assert.equal(r.method, 'searle_n0_approx');
    within(r.icc, c.icc, 1e-12, 'icc'); within(r.groupSize, c.n0, 1e-12, 'n0');
    within(r.lower, c.lower, 1e-12, 'lower'); within(r.upper, c.upper, 1e-12, 'upper');
    // Since power-10 the SE is Smith's times sqrt(N / (N - 1)) (no jump at equal sizes); R's Smith limits are checked on the unscaled SE.
    const N = c.groups.flat().length, smith = r.se / Math.sqrt(N / (N - 1));
    within(r.icc - zq * smith, c.smithLower, 1e-12, 'Smith lower'); within(r.icc + zq * smith, c.smithUpper, 1e-12, 'Smith upper');
  }
  // Deliberate error: the arithmetic mean group size in place of n0 moves the estimate beyond the tolerance.
  const g = R2.icc[0].groups, r = P.iccRange({ y: g, interval: 'searle_n0' }), mbar = g.flat().length / g.length;
  const wrong = (r.F - 1) / (r.F + mbar - 1);
  assert.ok(Math.abs(wrong - R2.icc[0].icc) > 1e-3, 'mean size not caught');
  assert.ok(P.iccRange({ y: [[1], [3]] }).why);
});
