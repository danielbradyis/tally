// Power-6 additions: Fleming-Harrington weighted log-rank, RMST difference and max-combo under non-proportional hazards
// (asymptotic and simulation), the tests on data, and Lakatos at small event counts. MIT, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPower } from '../power.mjs';

const here = (f) => new URL(f, import.meta.url);
const P = await loadPower();
const R4 = JSON.parse(readFileSync(here('./r_check4.json'), 'utf8'));
const REF = JSON.parse(readFileSync(here('./nph6_reference.json'), 'utf8'));
const within = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, want ${want}, tolerance ${tol}`);
const design = (c) => ({ controlHazards: c.controlHazards, cuts: c.cuts, hazardRatios: c.hazardRatios, accrual: c.accrual, duration: c.duration, dropoutHazard: c.dropoutHazard, n: c.n, ratio: c.ratio });
const NPH = R4.filter((c) => c.kind === 'nph'), DATA = R4.filter((c) => c.kind === 'data');

test('weighted log-rank: against the scipy continuous limit (1e-6) and npsurvSS (labels p and q reversed; 3e-4, 2.5e-3 crossing)', () => {
  for (const c of NPH) {
    const L = REF.limits.find((x) => x.id === c.id);
    REF.weights.forEach((w, k) => {
      const r = P.nphPower({ ...design(c), test: 'fh', rho: w[0], gamma: w[1] });
      assert.equal(r.method, 'weighted_lakatos');
      within(r.power, L.fh[k], 1e-6, `${c.id} FH(${w}) scipy`);
    });
    // npsurvSS "FH_p[a]_q[b]" gives the power of the weight S^b (1 - S)^a in Fleming and Harrington's notation (as nphRCT).
    c.fh.forEach((w, k) => {
      const r = P.nphPower({ ...design(c), test: 'fh', rho: w[1], gamma: w[0] });
      within(r.power, c.fhPower[k], c.id === 'cross' ? 2.5e-3 : 3.5e-4, `${c.id} npsurvSS FH_p${w[0]}_q${w[1]}`);
    });
  }
  // FH(0, 0) is the log-rank test.
  const c = NPH[0];
  within(P.nphPower({ ...design(c), test: 'fh' }).power, P.nphPower(design(c)).power, 1e-15, 'FH(0,0) = log-rank');
});

test('RMST difference: asymptotic against npsurvSS (1e-5); on data against survRM2 rmst2 (1e-10)', () => {
  for (const c of NPH) {
    const r = P.nphPower({ ...design(c), test: 'rmst', tau: c.tau });
    assert.equal(r.method, 'rmst_asymptotic');
    within(r.power, c.rmstPower, 1e-5, `${c.id} rmst`);
  }
  for (const d of DATA) {
    const r = P.nphStatistic({ time: d.time, event: d.event, group: d.group, test: 'rmst', tau: d.tau });
    within(r.rmst[0], d.rmst[0], 1e-10, `${d.id} rmst control`); within(r.rmst[1], d.rmst[1], 1e-10, `${d.id} rmst treated`);
    within(r.difference, d.rmstDiff, 1e-10, `${d.id} difference`); within(r.p, d.rmstP, 1e-10, `${d.id} p`);
    within(r.difference - 1.959963984540054 * r.se, d.rmstLower, 1e-9, `${d.id} lower limit`);
  }
});

test('weighted log-rank on data: equals nphRCT wlrt (its z has the opposite sign) at 1e-10', () => {
  for (const d of DATA) d.fhW.forEach((w, k) => {
    const r = P.nphStatistic({ time: d.time, event: d.event, group: d.group, test: 'fh', rho: w[0], gamma: w[1] });
    within(r.z, -d.fhZ[k], 1e-10, `${d.id} FH(${w})`);
  });
});

test('max-combo: asymptotic against scipy (critical 5e-4, power 1e-4); p on data against mvtnorm pmvnorm (3e-5)', () => {
  for (const c of NPH) {
    const L = REF.limits.find((x) => x.id === c.id), r = P.nphPower({ ...design(c), test: 'maxcombo' });
    assert.equal(r.method, 'maxcombo_asymptotic');
    within(r.critical, L.maxcomboCritical, 5e-4, `${c.id} critical`);
    within(r.power, L.maxcomboPower, 1e-4, `${c.id} power`);
  }
  for (const d of DATA) {
    const r = P.nphStatistic({ time: d.time, event: d.event, group: d.group, test: 'maxcombo' });
    r.statistics.forEach((v, k) => within(v, d.maxcomboZ[k], 1e-10, `${d.id} Z${k}`));
    within(r.p, d.maxcomboP, 3e-5, `${d.id} p`);
  }
});

test('simulation agrees with the asymptotic forms at about 260 events (4 SE); n inverts power', () => {
  const b = { controlHazards: [Math.log(2) / 12], delay: 4, hazardRatio: 0.6, accrual: 12, duration: 30, dropoutHazard: 0.002, n: 400 };
  for (const t of [{ test: 'fh', rho: 0, gamma: 1 }, { test: 'fh', rho: 1, gamma: 1 }, { test: 'rmst', tau: 24 }, { test: 'maxcombo' }]) {
    const a = P.nphPower({ ...b, ...t }), s = P.nphPower({ ...b, ...t, method: 'simulation', reps: 2000, seed: 7 });
    assert.equal(s.method, 'simulation');
    within(s.power, a.power, 4 * s.mcse, `${t.test} simulation`);
  }
  for (const t of [{ test: 'fh', rho: 0, gamma: 1 }, { test: 'rmst', tau: 24 }, { test: 'maxcombo' }]) {
    const N = P.nphN({ ...b, ...t, power: 0.85 });
    assert.ok(N.power >= 0.85 && P.nphPower({ ...b, ...t, n: N.n - 1 }).power < 0.85, `${t.test} whole n`);
  }
});

test('Lakatos at 15 to 60 events against 40,000-trial numpy simulations: recorded gap', () => {
  for (const c of REF.small) {
    const r = P.nphPower(design(c));
    within(r.events, c.simEvents, 0.01 * c.simEvents + 0.1, `${c.id} events`);
    // Lakatos is asymptotic: at 18 to 62 events it ran 0.002 below to 0.008 above the simulated power (NOTES.md).
    within(r.power, c.simPower, 0.012, `${c.id} power`);
  }
});

test('refusals and deliberate errors', () => {
  const b = { controlHazards: [0.05], delay: 3, hazardRatio: 0.6, accrual: 12, duration: 30, n: 300 };
  assert.equal(P.nphPower({ ...b, test: 'rmst' }).why, 'tau');
  assert.equal(P.nphPower({ ...b, test: 'rmst', tau: 31 }).why, 'tau');
  assert.equal(P.nphPower({ ...b, test: 'fh', rho: -1 }).why, 'weights');
  assert.equal(P.nphPower({ ...b, test: 'maxcombo', weights: [[0, 0]] }).why, 'weights');
  assert.equal(P.nphPower({ ...b, test: 'wilcoxon' }).why, 'test');
  assert.equal(P.nphStatistic({ time: [1, 2], event: [1, 1], group: [1, 1] }).why, 'data');
  assert.equal(P.nphStatistic(null).why, 'data');
  assert.equal(P.nphStatistic({ time: [1, , 2], event: [1, 1, 1], group: [0, 1, 1] }).why, 'data'); // sparse array: no hang
  assert.equal(P.nphStatistic({ time: [1, NaN, 2], event: [1, 1, 1], group: [0, 1, 1] }).why, 'data');
  assert.equal(P.nphStatistic({ time: [1, 2, 3, 4], event: [1, 0, 1, 0], group: [0, 0, 1, 1], test: 'rmst', tau: 100 }).why, 'tau_beyond_follow_up');
  assert.equal(P.nphStatistic({ time: [1, 2], event: [1, 1], group: [0, 1], test: 'rmst', tau: 2 }).why, 'no_variance');
  // Deliberate errors fall outside the tolerance the right value meets: npsurvSS's labels taken at face value (FH(1,0) for
  // FH(0,1)), and max-combo over two weights instead of four. (The 1e-9 correlation shrink is checked by the scipy limit only.)
  const c = NPH[0], L = REF.limits.find((x) => x.id === c.id);
  const swapped = P.nphPower({ ...design(c), test: 'fh', rho: 1, gamma: 0 }).power;
  assert.ok(Math.abs(swapped - L.fh[1]) > 0.1, 'FH(1,0) differs from FH(0,1) for a delayed effect');
  const twoWeights = P.nphPower({ ...design(c), test: 'maxcombo', weights: [[0, 0], [0, 1]] }).power;
  assert.ok(Math.abs(twoWeights - L.maxcomboPower) > 1e-4, 'two weights differ from four');
});

test('max-combo nphN (power-8 search): same n, power and events as the old bisection; knife-edge root takes the old search', () => {
  // old values from nFrom's bisection at claude/tally-consolidated be30ce01 (NOTES.md, power-8)
  const w = { test: 'maxcombo', power: 0.85, weights: [[0, 0], [0, 1]] };
  const fast = P.nphN({ controlHazards: [0.05], delay: 3, hazardRatio: 0.6, accrual: 12, duration: 30, ...w });
  assert.equal(fast.n, 336); assert.equal(fast.power, 0.8505123534943797); assert.equal(fast.events, 207.20818816791817);
  within(fast.nExact, 335.50941802590444, 0.01, 'interpolated nExact');
  const edge = P.nphN({ controlHazards: [Math.log(2) / 12], delay: 4, hazardRatio: 0.6, accrual: 12, duration: 30, dropoutHazard: 0.002, ...w });
  assert.equal(edge.n, 360); assert.equal(edge.power, 0.850010379493147); assert.equal(edge.nExact, 359.98942813481233);
});
