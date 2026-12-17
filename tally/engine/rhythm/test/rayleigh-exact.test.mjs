// The Rayleigh p against an exact reference (review of 25 Nov 2026, docs/jobs/circadian-core/
// REVIEW.md rows 6 and 7). The reference is docs/jobs/circadian-core/refs-rayleigh-exact.json, made
// by refs-rayleigh-exact.py beside it: p = P(Rbar >= R) under uniformity by importance sampling
// (1,000,000 draws or more for each point, seeds fixed; standard error about 0.1 to 0.25 percent),
// checked there against plain Monte Carlo. Numbers only.
//
// The rule under test: a p is a number only where the formula is within 5 percent of exact.
// Outside that p is null, pBelow is a bound that is TRUE (the exact p is below it), the warning
// names it, and z and R are still returned.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rayleigh, rayleighP, rayleighPBound, RAYLEIGH_GIVEN_FROM } from '../circular.mjs';

const exact = JSON.parse(readFileSync(new URL('../../../docs/jobs/circadian-core/refs-rayleigh-exact.json', import.meta.url), 'utf8')).points;
const BRIEF_N = [5, 6, 8, 10, 12, 20, 49, 50, 51, 200];
const WARNING = 'rayleigh_p_formula_fails_here_p_is_very_small';
const units = n => Array.from({ length: n }, (_, i) => 'u' + i);
const of = n => exact.filter(e => e.n === n);

test('the exact table: every n of the brief, 1,000,000 draws or more, p from 0.5 down to 1e-6, small standard errors', () => {
  for (const n of BRIEF_N) {
    const ps = of(n).map(e => e.exactP);
    assert.ok(ps.length >= 20, 'n ' + n + ': ' + ps.length + ' points');
    assert.ok(Math.max(...ps) > 0.45 && Math.min(...ps) <= 1.5e-6, `n ${n}: p from ${Math.max(...ps)} to ${Math.min(...ps)}`);
  }
  for (const e of exact) {
    assert.ok(e.draws >= 1e6 && e.exactP > 0 && e.exactP < 1 && e.R > 0 && e.R < 1);
    assert.ok(e.se <= 0.004 * e.exactP, `n ${e.n}, R ${e.R}: standard error ${e.se} of ${e.exactP}`);
    // the plain Monte Carlo of the same file agrees wherever it saw at least 400 samples in the tail
    if (e.mcP * e.mcDraws >= 400) assert.ok(Math.abs(e.mcP - e.exactP) <= 4.5 * Math.hypot(e.mcSe, e.se), `n ${e.n}, R ${e.R}: Monte Carlo ${e.mcP} against ${e.exactP}`);
  }
});

test('the bound: 0.02 at n = 5, 0.01 at n of 6 to 9, 0.001 from n = 10; a number is given from 0.9 of the bound', () => {
  assert.equal(rayleighPBound(5), 0.02);
  for (const n of [6, 7, 8, 9]) assert.equal(rayleighPBound(n), 0.01);
  for (const n of [10, 11, 20, 49, 50, 51, 200, 100000]) assert.equal(rayleighPBound(n), 0.001);
  assert.equal(RAYLEIGH_GIVEN_FROM, 0.9);
});

function checkPoint(e, counts) {
  const label = `n ${e.n}, R ${e.R} (exact p ${e.exactP})`;
  const r = rayleighP(e.n, e.R), bound = rayleighPBound(e.n);
  if (r.p !== null) {
    assert.ok(Math.abs(r.p / e.exactP - 1) <= 0.05, `${label}: Tally gives ${r.p}, ${(100 * (r.p / e.exactP - 1)).toFixed(1)} percent off`);
    assert.equal(r.pBelow, null, label + ': no bound beside a number');
    assert.ok(r.p >= RAYLEIGH_GIVEN_FROM * bound, label + ': a number only from 0.9 of the bound');
    counts.given += 1;
  } else {
    assert.equal(r.pBelow, bound, label + ': the bound');
    assert.ok(e.exactP + 3 * e.se < r.pBelow, `${label}: the bound ${r.pBelow} is not true`);
    counts.bound += 1;
  }
}

test('review row 6: below n = 50, every point of the exact table: a p within 5 percent, or null with a true bound', () => {
  for (const n of [...new Set(exact.map(e => e.n))].filter(v => v < 50)) {
    const counts = { given: 0, bound: 0 };
    for (const e of of(n)) checkPoint(e, counts);
    assert.ok(counts.given >= 5 && counts.bound >= 5, `n ${n}: ${counts.given} numbers and ${counts.bound} bounds checked`);
  }
});

test('review row 6: from n = 50, every point of the exact table outside the rule: null with a true bound', () => {
  for (const n of [50, 51, 200]) {
    let bounds = 0;
    for (const e of of(n)) {
      const r = rayleighP(e.n, e.R);
      if (r.p !== null) continue;
      assert.equal(r.pBelow, 0.001); assert.ok(e.exactP + 3 * e.se < 0.001, `n ${n}, R ${e.R}: the bound is not true (exact ${e.exactP})`);
      bounds += 1;
    }
    assert.ok(bounds >= 5, 'n ' + n + ': ' + bounds + ' bounds checked');
    // everything the table shows well below the bound gets no number
    for (const e of of(n)) if (e.exactP < 0.0008) assert.equal(rayleighP(e.n, e.R).p, null, `n ${n}, R ${e.R}: exact p ${e.exactP} is given as a number`);
  }
});

test('review row 6: the wrong numbers the review names are no longer given', () => {
  // n, R, what Tally gave, exact (REVIEW.md row 6)
  for (const [n, R, was, truth] of [[10, 0.90, 4.58e-7, 1.88e-5], [12, 0.85, null, null], [20, 0.80, 4.7e-7, 1.54e-7], [20, 0.99, 1.1e-8, 2.5e-20], [5, 0.99, 1.4e-3, 7.1e-5]]) {
    const r = rayleighP(n, R);
    assert.equal(r.p, null, `n ${n}, R ${R}: was ${was}, exact ${truth}`);
    assert.equal(r.pBelow, rayleighPBound(n));
    if (truth !== null) assert.ok(truth < r.pBelow);
  }
});

test('review row 6: the whole result where p is only a bound: z and R are given, the warning names it', () => {
  // 10 times close together: R about 0.99
  const t = [9.0, 9.2, 9.4, 9.5, 9.6, 9.8, 10.0, 10.1, 10.3, 10.6];
  const r = rayleigh(t, { unit: units(10) });
  assert.equal(r.p, null); assert.equal(r.pBelow, 0.001); assert.ok(r.warnings.includes(WARNING));
  assert.ok(r.resultantLength > 0.98 && Math.abs(r.z - 10 * r.resultantLength ** 2) < 1e-12 && r.mean > 9 && r.mean < 10.6);
  assert.ok(typeof r.pMethod === 'string' && r.conventions.p.includes('pBelow'));
  // 10 times spread out: a number, no bound, no warning
  const s = rayleigh([1, 3.5, 6, 8, 11, 13.5, 16, 18.5, 21, 23], { unit: units(10) });
  assert.ok(s.p > 0.5 && s.p <= 1); assert.equal(s.pBelow, null); assert.ok(!s.warnings.includes(WARNING));
  // below n = 5 and for a repeated unit there is no p and no bound
  assert.equal(rayleigh([1, 2, 3, 4]).pBelow, null);
  assert.equal(rayleigh([1, 2, 3, 4, 5, 6], { unit: ['a', 'a', 'b', 'c', 'd', 'e'] }).pBelow, null);
});

test('rule: for every n from 5 to 300, as R rises the p falls until it stops being given, and never comes back', () => {
  for (let n = 5; n <= 300; n++) {
    const bound = rayleighPBound(n);
    let last = 1.0000001, stopped = false;
    for (let i = 0; i <= 2000; i++) {
      const r = rayleighP(n, i / 2000);
      if (r.p === null) { stopped = true; assert.equal(r.pBelow, bound); continue; }
      assert.ok(!stopped, `n ${n}, R ${i / 2000}: a p comes back`);
      assert.ok(r.p > 0 && r.p <= last && r.p >= RAYLEIGH_GIVEN_FROM * bound, `n ${n}, R ${i / 2000}: p ${r.p} after ${last}`);
      last = r.p;
    }
    assert.ok(stopped && last < 1.35 * RAYLEIGH_GIVEN_FROM * bound, `n ${n}: the last p given is ${last}`);
  }
});

test('review row 7: from n = 50, every point of the exact table: a p within 5 percent, or null with a true bound', () => {
  for (const n of [...new Set(exact.map(e => e.n))].filter(v => v >= 50)) {
    const counts = { given: 0, bound: 0 };
    for (const e of of(n)) checkPoint(e, counts);
    assert.ok(counts.given >= 5 && counts.bound >= 5, `n ${n}: ${counts.given} numbers and ${counts.bound} bounds checked`);
  }
});

test('review row 7: no jump at n = 50: one formula at every n', () => {
  // the review: at R = 0.4, n = 49 gave 3.05e-4 and n = 50 gave 3.36e-4 (exact 3.04e-4 and 2.59e-4)
  let compared = 0;
  for (let z = 0.25; z <= 6.75; z += 0.25) {
    const p = n => rayleighP(n, Math.sqrt(z / n)).p;
    for (const [a, b] of [[49, 50], [50, 51], [199, 200], [1000, 1001]]) {
      assert.ok(p(a) !== null && p(b) !== null, `z ${z}: a p at n ${a} and ${b}`);
      // one n more changes the p by under half a percent (the old switch at n = 50 moved it by up to 19 percent here)
      assert.ok(Math.abs(p(b) / p(a) - 1) < 0.005, `z ${z}: n ${a} gives ${p(a)}, n ${b} gives ${p(b)}`);
      compared += 1;
    }
  }
  assert.ok(compared === 108);
  for (const n of [5, 49, 50, 51, 200, 100000]) assert.equal(rayleighP(n, 0.1).method, rayleighP(49, 0.1).method.replace(/bound [0-9.]+/, 'bound ' + rayleighPBound(n)), 'the same formula is named at n ' + n);
  // far above the table: the formula goes over into exp(-z)
  const big = rayleighP(1e6, Math.sqrt(3 / 1e6)).p;
  assert.ok(Math.abs(big / Math.exp(-3) - 1) < 1e-5, 'n of 1,000,000: ' + big);
});
