// Exact two-group Welch power (added 19 November 2026, branch claude/tally-engine-power-9).
// Reference: r_welch_exact.json from make_r_welch_exact.R (R 4.3.3, base R): an independent double integral over the two
// sample variances (integrate, rel.tol 1e-12) and a seeded simulation of 1e7 trials per case.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPower } from '../power.mjs';
import { load as loadDist } from '../../distributions/module/tally_dist.mjs';

const P = await loadPower(), B = await loadDist();
const R = JSON.parse(readFileSync(new URL('./r_welch_exact.json', import.meta.url), 'utf8'));
const within = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, want ${want}, tolerance ${tol}`);
const pw = (c, extra = {}) => P.tPower({ design: 'welch', d: c.d, n1: c.n1, n2: c.n2, sdRatio: c.sdRatio, alpha: c.alpha, sides: c.sides, ...extra });

test('Welch power, exact: R numerical integration absolute 1e-6 (16 cases); 1e7-trial simulation within 3 SE (6 cases)', () => {
  for (const c of R.power) {
    const r = pw(c);
    assert.equal(r.method, 'welch_exact', c.id);
    within(r.power, c.power, 1e-6, `${c.id} R integral`);
    if (c.sim !== undefined) within(r.power, c.sim, 3 * c.simSe, `${c.id} simulation`);
  }
  // Deliberate errors: the planning-SD Satterthwaite approximation (the old method), and the groups swapped, both miss the integral.
  const s = R.power.find((x) => x.id === 'w5_15');
  for (const c of R.power.filter((x) => x.sides === 2 && x.n1 + x.n2 < 100)) {
    const v1 = 1 / c.n1, v2 = c.sdRatio ** 2 / c.n2, df = (v1 + v2) ** 2 / (v1 * v1 / (c.n1 - 1) + v2 * v2 / (c.n2 - 1));
    const ncp = c.d / Math.sqrt(v1 + v2), crit = B.t_isf(c.alpha / 2, df), approx = B.nct_sf(crit, df, ncp) + B.nct_sf(crit, df, -ncp);
    assert.ok(Math.abs(approx - c.power) > 1e-5, `${c.id} approximation not caught (${approx})`);
  }
  assert.ok(Math.abs(pw({ ...s, n1: s.n2, n2: s.n1 }).power - s.power) > 1e-3, 'groups swapped not caught');
});

test('Welch power, exact: equals the each-control Welch integral with one control (sample df), 1e-6', () => {
  for (const c of R.power.filter((x) => x.n1 + x.n2 < 1000)) {
    const e = P.eachControlPower({ diff: [c.d], sds: [1, c.sdRatio], nLine: c.n1, nControls: [c.n2], alpha: c.alpha, sides: c.sides, criticalDf: 'sample' });
    within(pw(c).power, e.power, 1e-6, `${c.id} each-control integral`);
  }
});

test('Welch sample size from the exact power: R uniroot nExact relative 1e-6; whole n is the smallest reaching the power', () => {
  for (const c of R.n) {
    const r = P.tN({ design: 'welch', d: c.d, sdRatio: c.sdRatio, ratio: c.ratio, power: c.power });
    within(r.nExact, c.nExact, 1e-6 * c.nExact, `${c.id} nExact`);
    assert.equal(r.n1, Math.ceil(c.nExact));
    assert.ok(r.power >= c.power, `${c.id} power at n`);
    const below = P.tPower({ design: 'welch', d: c.d, sdRatio: c.sdRatio, n1: r.n1 - 1, n2: Math.ceil((r.n1 - 1) * c.ratio - 1e-9) }).power;
    assert.ok(below < c.power, `${c.id} n - 1 reaches the power`);
  }
});

test('Welch power, exact: no effect gives the size of the test; bad input refused', () => {
  // with d = 0 the power is the true size of the Welch test (not exactly alpha); it must stay near 0.05 here
  const size = P.tPower({ design: 'welch', d: 0, n1: 10, n2: 10, sdRatio: 1 }).power;
  assert.ok(size > 0.04 && size < 0.06, `size ${size}`);
  assert.equal(P.tPower({ design: 'welch', d: 1, n1: 1, n2: 5 }).why, 'n');
  assert.equal(P.tPower({ design: 'welch', d: 1, n: 5, sdRatio: -1 }).why, 'sd_ratio');
  assert.equal(P.tPower({ design: 'welch', d: NaN, n: 5 }).why, 'effect');
});
