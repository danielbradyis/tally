// Circular mean, mean resultant length and the Rayleigh test against R 4.3.3 with circular 0.5-0
// (mean.circular, rho.circular, weighted.mean.circular, rayleigh.test; run for numbers only):
// docs/jobs/circadian-core/refs-circadian-core.json, made by refs-circadian-core.R beside it.
// Tolerances: resultant length 1e-12 absolute; mean 1e-10 of one period, round the circle;
// Rayleigh p 1e-9 relative (below n = 50 only: from n = 50 the package switches to exp(-z), which
// Tally does not follow; review of 25 Nov 2026 row 7).
// Where the package's p is below 0.9 of Tally's bound (0.02, 0.01 or 0.001 by n; this includes the
// cases where R prints p = 0 because its series has gone below 0) Tally gives null, the bound in
// pBelow and a warning: the formula is not within 5 percent of the exact p there (review of 25 Nov
// 2026 row 6; test/rayleigh-exact.test.mjs). Where n is below 5 Tally gives no p. Both are
// checked here as such.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { circularMean, rayleigh, rayleighP, rayleighPBound, RAYLEIGH_GIVEN_FROM } from '../circular.mjs';

const refs = JSON.parse(readFileSync(new URL('../../../docs/jobs/circadian-core/refs-circadian-core.json', import.meta.url), 'utf8'));
const units = n => Array.from({ length: n }, (_, i) => 'u' + i);
const plain = refs.circular.filter(c => !c.weights), weighted = refs.circular.filter(c => c.weights);
let compared = 0;
function nearTime(got, want, period, label, tol = 1e-10) {
  assert.ok(Number.isFinite(got) && got >= 0 && got < period, label + ': got ' + got);
  let d = Math.abs(got - want) % period; d = Math.min(d, period - d);
  assert.ok(d <= tol * period, `${label}: got ${got}, expected ${want}`);
  compared += 1;
}
function near(got, want, label, tol = 1e-9) {
  assert.ok(Number.isFinite(got), label + ': got ' + got);
  assert.ok(Math.abs(got - want) <= tol * Math.abs(want), `${label}: got ${got}, expected ${want}`);
  compared += 1;
}
// a small seeded generator for the rule tests (not the engine's; only to make varied inputs)
function lcg(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

test('reference file: at least 8 circular cases of the kinds the brief names', () => {
  assert.ok(refs.circular.length >= 8);
  assert.ok(plain.some(c => c.expect.n === 5) && plain.some(c => c.expect.n >= 500) && weighted.length >= 1);
  for (const id of ['circ-uniform', 'circ-concentrated', 'circ-binned-4h', 'circ-wrap']) assert.ok(refs.circular.some(c => c.id === id), id);
});

for (const c of plain) {
  test('R reference: ' + c.id + ' (' + c.note + ')', () => {
    const e = c.expect, n = c.t.length;
    const m = circularMean(c.t, { period: c.period, unit: units(n) }), r = rayleigh(c.t, { period: c.period, unit: units(n) });
    assert.equal(m.n, e.n); assert.equal(m.units, e.n); assert.equal(r.n, e.n); assert.deepEqual(m.warnings.filter(w => w !== 'resultant_length_zero_mean_not_defined'), []);
    assert.ok(Math.abs(m.resultantLength - e.resultantLength) <= 1e-12, `R: got ${m.resultantLength}, expected ${e.resultantLength}`); compared += 1;
    assert.equal(r.resultantLength, m.resultantLength); assert.equal(r.mean, m.mean);
    if (e.mean === null) {
      assert.equal(m.mean, null); assert.equal(m.resultantLength, 0);
      assert.ok(m.warnings.includes('resultant_length_zero_mean_not_defined'));
    } else nearTime(m.mean, e.mean, c.period, 'mean');
    near(r.z, e.rayleighZ, 'z', 1e-9 + (e.rayleighZ < 1e-20 ? Infinity : 0));
    if (n < 5) {
      assert.equal(r.p, null); assert.ok(r.warnings.includes('n_below_5_rayleigh_p_not_given'));
    } else if (e.rayleighP < RAYLEIGH_GIVEN_FROM * rayleighPBound(n)) {
      // the formula is not to be trusted this far out (R even prints 0 where its series is below 0)
      assert.equal(r.p, null, 'no p where the formula fails');
      assert.equal(r.pBelow, rayleighPBound(n), 'the bound is given');
      assert.ok(r.warnings.includes('rayleigh_p_formula_fails_here_p_is_very_small'));
      assert.ok(!r.warnings.includes('n_below_10_rayleigh_p_is_an_approximation'));
    } else {
      assert.equal(r.pBelow, null);
      near(r.p, e.rayleighP, 'Rayleigh p');
      assert.ok(r.p > 0 && r.p <= 1);
      assert.ok(n < 50, 'the package uses another formula from n = 50; no such case is compared here');
      assert.ok(r.pMethod.includes('at every n'));
      assert.equal(r.warnings.includes('n_below_10_rayleigh_p_is_an_approximation'), n < 10);
    }
  });
}

for (const c of weighted) {
  test('R reference: ' + c.id + ' (' + c.note + ')', () => {
    const e = c.expect, m = circularMean(c.t, { period: c.period, weights: c.weights });
    assert.equal(m.weighted, true); assert.equal(m.n, e.n); assert.deepEqual(m.warnings, []);
    near(m.sumWeights, e.sumWeights, 'sum of weights', 1e-12);
    assert.ok(Math.abs(m.resultantLength - e.resultantLength) <= 1e-12, `R: got ${m.resultantLength}, expected ${e.resultantLength}`); compared += 1;
    nearTime(m.mean, e.mean, c.period, 'mean');
  });
}

test('the Rayleigh test uses the uncorrected R on binned times', () => {
  const c = refs.circular.find(k => k.id === 'circ-binned-4h'), r = rayleigh(c.t, { unit: units(c.t.length) });
  near(r.z, c.t.length * c.expect.resultantLength ** 2, 'z from the uncorrected R', 1e-12);
  const corrected = c.expect.resultantLength * (Math.PI / 6) / Math.sin(Math.PI / 6); // 4 h bins: d = pi / 3
  assert.ok(Math.abs(r.z - c.t.length * corrected ** 2) > 0.1, 'not the corrected R');
});

test('rule: turning every time by s shifts the mean by s and leaves R, z and p unchanged', () => {
  const rnd = lcg(11);
  for (const c of plain) for (let k = 0; k < 4; k++) {
    const s = (rnd() - 0.5) * 5 * c.period, n = c.t.length, o = { period: c.period, unit: units(n) };
    const a = rayleigh(c.t, o), b = rayleigh(c.t.map(v => v + s), o);
    assert.ok(Math.abs(a.resultantLength - b.resultantLength) <= 1e-12, c.id + ' R'); compared += 1;
    if (a.mean === null) assert.equal(b.mean, null);
    else nearTime(b.mean, (((a.mean + s) % c.period) + c.period) % c.period, c.period, c.id + ' mean', 1e-9);
    assert.equal(a.p === null, b.p === null, c.id + ' p given or not');
    if (a.p !== null && a.p > 1e-300) near(b.p, a.p, c.id + ' p', 1e-8);
    if (a.z > 1e-20) near(b.z, a.z, c.id + ' z', 1e-9);
  }
  for (const c of weighted) {
    const a = circularMean(c.t, { period: c.period, weights: c.weights }), b = circularMean(c.t.map(v => v + 5.5), { period: c.period, weights: c.weights });
    assert.ok(Math.abs(a.resultantLength - b.resultantLength) <= 1e-12);
    nearTime(b.mean, (a.mean + 5.5) % c.period, c.period, c.id + ' mean', 1e-9);
  }
});

test('rule: R is between 0 and 1, the mean is in [0, period), p is between 0 and 1', () => {
  const rnd = lcg(7);
  for (let k = 0; k < 400; k++) {
    const n = 1 + Math.floor(rnd() * 60), period = [24, 12, 1, 360, 27.5][k % 5], spread = rnd() ** 3;
    const t = Array.from({ length: n }, () => (rnd() * spread + 3 * (rnd() < 0.5 ? 0 : 1) * (k % 3 === 0 ? 1 : 0)) * period - period);
    const w = t.map(() => (rnd() < 0.2 ? 0 : rnd() * 10)); w[0] = 1;
    for (const m of [rayleigh(t, { period }), circularMean(t, { period, weights: w })]) {
      assert.ok(m.resultantLength >= 0 && m.resultantLength <= 1, 'R ' + m.resultantLength);
      assert.ok(m.mean === null || (m.mean >= 0 && m.mean < period), 'mean ' + m.mean);
      if (m.p !== undefined && m.p !== null) assert.ok(m.p >= 0 && m.p <= 1, 'p ' + m.p);
      if (m.p === null && n >= 5) assert.ok(m.warnings.includes('rayleigh_p_formula_fails_here_p_is_very_small'));
      compared += 1;
    }
  }
  const one = circularMean([7, 7, 7, 31, -17], { unit: units(5) }).resultantLength;
  assert.ok(one <= 1 && one >= 1 - 1e-15, 'every time the same: R is 1, got ' + one);
  nearTime(circularMean([7, 7, 7, 31, -17]).mean, 7, 24, 'all at 7');
});

test('rule: the Rayleigh p never rises as R rises (n fixed), and is never 0 or negative', () => {
  for (const n of [5, 6, 7, 8, 9, 10, 12, 20, 49, 50, 200]) {
    let last = 1.0000001, failedFrom = null;
    for (let i = 0; i <= 1000; i++) {
      const R = i / 1000, { p } = rayleighP(n, R);
      if (p === null) { failedFrom ??= R; continue; }
      assert.equal(failedFrom, null, `n ${n}: p comes back after failing at R ${failedFrom}`);
      assert.ok(p > 0 && p <= last, `n ${n}, R ${R}: p ${p} after ${last}`);
      last = p;
    }
    // a number is given down to 0.9 of the bound of that n and no further
    const from = RAYLEIGH_GIVEN_FROM * rayleighPBound(n);
    assert.ok(failedFrom !== null && last >= from && last < 1.35 * from, `n ${n}: the last p given is ${last} (R below ${failedFrom})`);
  }
});

test('wrong numbers found 25 Nov 2026: at n = 12 the package p falls to 0 and then rises as R rises; Tally gives no p there', () => {
  const H = refs.rayleighHighR;
  let zeroSeen = false, risingSeen = false, nulls = 0;
  H.forEach((h, i) => {
    const r = rayleigh(h.t, { unit: units(h.n) });
    assert.ok(Math.abs(r.resultantLength - h.resultantLength) <= 1e-12); compared += 1;
    if (h.packageP === 0) zeroSeen = true;
    if (i > 0 && h.packageP > H[i - 1].packageP) risingSeen = true;
    // every one of these R (0.81 and above at n = 12) is past the point where the formula can be
    // trusted, also the ones before it reaches 0: no number, the bound instead
    assert.ok(h.packageP < RAYLEIGH_GIVEN_FROM * 0.001);
    assert.equal(r.p, null, 'R ' + h.resultantLength + ': no p (the package prints ' + h.packageP + ')');
    assert.equal(r.pBelow, 0.001);
    assert.ok(r.warnings.includes('rayleigh_p_formula_fails_here_p_is_very_small'));
    near(r.z, 12 * h.resultantLength ** 2, 'z is still given', 1e-12);
    nulls += 1;
  });
  assert.ok(zeroSeen && risingSeen && nulls === H.length && nulls >= 10, 'the reference file shows the fall to 0 and the rise');
});

test('rule: whole-number weights are the same as repeating each time; equal weights are the plain mean', () => {
  const c = refs.circular.find(k => k.id === 'circ-weighted-counts');
  const rep = c.t.flatMap((v, i) => Array(c.weights[i]).fill(v));
  const a = circularMean(c.t, { weights: c.weights }), b = circularMean(rep);
  assert.ok(Math.abs(a.resultantLength - b.resultantLength) <= 1e-12); nearTime(a.mean, b.mean, 24, 'mean');
  const t = [1, 3, 4, 6, 7], p = circularMean(t), q = circularMean(t, { weights: [0.3, 0.3, 0.3, 0.3, 0.3] });
  assert.ok(Math.abs(p.resultantLength - q.resultantLength) <= 1e-12); nearTime(q.mean, p.mean, 24, 'mean');
  // scaling the weights changes nothing; a weight of 0 is the same as leaving the row out
  const s = circularMean(c.t, { weights: c.weights.map(v => v * 1e6) });
  assert.ok(Math.abs(a.resultantLength - s.resultantLength) <= 1e-12); nearTime(s.mean, a.mean, 24, 'scaled');
  const keep = c.t.map((_, i) => i).filter(i => c.weights[i] > 0);
  const z = circularMean(keep.map(i => c.t[i]), { weights: keep.map(i => c.weights[i]) });
  assert.ok(Math.abs(a.resultantLength - z.resultantLength) <= 1e-12); nearTime(z.mean, a.mean, 24, 'zeros dropped');
});

test('rule: a harmonic curve over one full cycle has its centre of gravity at the acrophase of the 24 h term', () => {
  // research 2c item 1: weights 10 + 4 cos(2 pi (t - 15.5) / 24) + 2 cos(4 pi (t - 3) / 24) at 48 equal steps
  const t = Array.from({ length: 48 }, (_, i) => i / 2);
  const w = t.map(v => 10 + 4 * Math.cos(2 * Math.PI * (v - 15.5) / 24) + 2 * Math.cos(4 * Math.PI * (v - 3) / 24));
  const m = circularMean(t, { weights: w });
  nearTime(m.mean, 15.5, 24, 'centre of gravity', 1e-12);
  near(m.resultantLength, 4 / (2 * 10), 'R = A / (2 M)', 1e-12);
});

test('counted: values compared', () => { assert.ok(compared > 900, 'compared ' + compared); console.log('circular values compared: ' + compared); });
