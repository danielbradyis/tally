// Catalogue 18.14: the warning lines of the circular statistics, each against its source (job circular-check,
// 26 Nov 2026). MIT, Copyright (c) 2026 Daniel Brady.
// Reference numbers: tally/docs/jobs/circular-check/refs-circular-thresholds.py and .json (numpy, SciPy, astropy;
// written from the published formulas, nothing of Tally is read there). Exact Rayleigh table:
// tally/docs/jobs/circadian-core/refs-rayleigh-exact.json.
// Sources, and how far each could be checked:
//   CircStat (Berens 2009, J Stat Softw 31(10)), circ_wwtest, function checkAssumption, called with the MEAN group
//     size: read (README: BSD licence). The rule there cites Zar.
//   Berens 2009, the paper itself (open access), p. 9 (Rayleigh) and p. 13 (Watson-Williams): read.
//   Stephens 1972 (Biometrika 59:463) and Mardia and Jupp 2000 s. 7.4: the corrected F is for a concentration of
//     about 1 or more; checked here by the number (the mean resultant length at kappa = 1 is 0.446) and by simulation.
//   Zar, Biostatistical Analysis, and Batschelet 1981: the books could NOT be opened in this job. Zar's worked
//     examples below were typed from memory of the 5th edition (examples 27.1, 27.7, 27.8); the data reproduce the
//     printed F, P, r and z to their printed digits, which a wrong recollection would not.
// A test whose name starts "reference facts" runs no engine code: it pins what the stored reference numbers say (the
// reason for a line), and would pass with a wrong engine. Every other test here runs the engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load as loadDist } from '../../distributions/module/tally_dist.mjs';
import { createWatsonWilliams, vonMisesKappa } from '../watsonwilliams.mjs';
import { circularMean, rayleigh, rayleighP, RAYLEIGH_MIN_N, RAYLEIGH_SMALL_N } from '../circular.mjs';

const read = f => JSON.parse(readFileSync(new URL('../../../docs/jobs/' + f, import.meta.url), 'utf8'));
const REF = read('circular-check/refs-circular-thresholds.json');
const EXACT = read('circadian-core/refs-rayleigh-exact.json').points;
const W = createWatsonWilliams({ dist: await loadDist() });
const LOW = 'concentration_low_test_not_reliable', FEW = 'mean_group_size_below_5_test_not_reliable', SMALL_GROUP = 'fewer_than_5_values_in_a_group';
let compared = 0;
const near = (got, want, rel, label) => {
  compared++;
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  assert.ok(Math.abs(got - want) <= rel * Math.max(Math.abs(want), 1e-300), `${label}: got ${got}, expected ${want}`);
};
const units = n => Array.from({ length: n }, (_, i) => 'u' + i);
const zarP = (n, R) => Math.exp(Math.sqrt(1 + 4 * n + 4 * (n * n - (n * R) ** 2)) - (1 + 2 * n)); // Zar eq. 27.4, as printed in Berens 2009 p. 9

test('Watson-Williams, CircStat checkAssumption: the line is 0.45 from a mean of 11 per group, 0.50 from 7, 0.55 from 5, no test called reliable below 5', () => {
  const seen = { low: 0, few: 0, fine: 0, smallGroup: 0 }, means = new Set();
  for (const [i, c] of REF.cases.entries()) {
    const r = W.test(c.groups.map((values, g) => ({ name: 'g' + g, values, units: values.map((_, q) => `c${i}g${g}u${q}`) })), { period: 360 });
    const label = `case ${i} (sizes ${c.groups.map(g => g.length).join(', ')})`;
    assert.equal(r.ok, true, label);
    near(r.pooledMeanResultantLength, c.rw, 1e-10, label + ' r_w'); near(r.kappa, c.kappa, 1e-8, label + ' kappa');
    near(r.correction, c.K, 1e-9, label + ' K'); near(r.F, c.F, 1e-8, label + ' F'); near(r.p, c.p, 1e-7, label + ' p');
    near(r.reliability.meanGroupSize, c.meanGroupSize, 1e-12, label + ' mean group size');
    assert.equal(r.reliability.needsMeanResultantLength, c.line, label + ' line');
    assert.equal(r.warnings.includes(LOW), c.lowConcentration, label + ' low concentration');
    assert.equal(r.warnings.includes(FEW), c.tooFewPerGroup, label + ' too few per group');
    assert.equal(r.reliability.met, !c.lowConcentration && !c.tooFewPerGroup, label + ' met');
    // Berens 2009 p. 13: "The sample size for applying the test should be at least 5 for each individual sample"
    assert.equal(r.warnings.includes(SMALL_GROUP), c.aGroupBelow5, label + ' a group below 5');
    assert.equal(r.warnings.length, [c.lowConcentration, c.tooFewPerGroup, c.aGroupBelow5].filter(Boolean).length, label + ' no other warning');
    seen.low += c.lowConcentration; seen.few += c.tooFewPerGroup; seen.smallGroup += c.aGroupBelow5; seen.fine += r.warnings.length === 0;
    means.add(+c.meanGroupSize.toFixed(3));
  }
  assert.ok(seen.low >= 30 && seen.few >= 15 && seen.fine >= 60 && seen.smallGroup >= 30, JSON.stringify(seen));
  // every edge of the rule, on it and just under it: means of 14/3, 5, 20/3, 7, 32/3, 11
  for (const m of [4.667, 5, 6.667, 7, 10.667, 11]) assert.ok(means.has(m), 'a case with a mean group size of ' + m);
  // the mean group size decides, not the total n and not the smallest group: 2 and 20 values (mean 11) take the 0.45 line
  const uneven = REF.cases.filter(c => c.groups.length === 2 && c.groups[0].length === 2 && c.groups[1].length === 20);
  assert.ok(uneven.length >= 1 && uneven.every(c => c.line === 0.45 && c.aGroupBelow5));
});

test('Watson-Williams, the edges exactly: the lines sit at 5, 7 and 11 per group and a result on the line is not warned', () => {
  // two groups of n values, evenly spread over `spread` degrees
  const mk = (sizes, spread) => sizes.map((n, g) => ({ name: 'g' + g, values: Array.from({ length: n }, (_, i) => 20 * g + spread * (i / (n - 1) - 0.5)) }));
  const line = sizes => W.test(mk(sizes, 120), { period: 360 }).reliability.needsMeanResultantLength;
  assert.equal(line([4, 5]), null); assert.equal(line([5, 5]), 0.55); assert.equal(line([6, 7]), 0.55); assert.equal(line([7, 7]), 0.5);
  assert.equal(line([10, 11]), 0.5); assert.equal(line([11, 11]), 0.45); assert.equal(line([5, 4, 5]), null); assert.equal(line([7, 6, 7]), 0.55);
  assert.equal(line([11, 10, 11]), 0.5); assert.equal(line([100, 100]), 0.45);
  // CircStat warns only when r_w is BELOW the line. Find the spread at which r_w crosses each line: on either side the
  // warning follows r_w < line.
  for (const [sizes, want] of [[[5, 5], 0.55], [[7, 7], 0.5], [[11, 11], 0.45]]) {
    let lo = 60, hi = 359; // r_w falls as the spread widens
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (W.test(mk(sizes, mid), { period: 360 }).pooledMeanResultantLength >= want) lo = mid; else hi = mid; }
    const above = W.test(mk(sizes, lo), { period: 360 }), below = W.test(mk(sizes, hi), { period: 360 });
    assert.ok(above.pooledMeanResultantLength >= want && below.pooledMeanResultantLength < want && above.pooledMeanResultantLength - below.pooledMeanResultantLength < 1e-9, 'sizes ' + sizes);
    assert.equal(above.reliability.met, true); assert.ok(!above.warnings.includes(LOW));
    assert.equal(below.reliability.met, false); assert.ok(below.warnings.includes(LOW));
  }
});

test('reference facts (no engine code): Stephens 1972 and Mardia and Jupp s. 7.4, a concentration of 1 is a mean resultant length of 0.446', () => {
  near(REF.concentration.A_of_kappa_1, 0.4464, 2e-4, 'mean resultant length at kappa 1'); // so "kappa of 1 or more" is "r of 0.45 or more"
});

test('Watson-Williams, the concentration the engine solves at each line (0.45 is kappa 1) against SciPy', () => {
  const c = REF.concentration;
  near(vonMisesKappa(c.A_of_kappa_1), 1, 1e-10, 'kappa at r = A(1)'); near(vonMisesKappa(c.A_of_kappa_2), 2, 1e-10, 'kappa at r = A(2)');
  near(vonMisesKappa(0.45), c['kappa_at_0.45'], 1e-10, 'kappa at 0.45'); near(vonMisesKappa(0.5), c['kappa_at_0.5'], 1e-10, 'kappa at 0.50');
  near(vonMisesKappa(0.55), c['kappa_at_0.55'], 1e-10, 'kappa at 0.55');
  assert.ok(vonMisesKappa(0.45) >= 1 && vonMisesKappa(0.45) < 1.02);
});

test('reference facts (no engine code): Watson-Williams, what the rule buys (Python simulation, equal means, 200,000 runs a row)', () => {
  const rows = REF.simulation.rows;
  assert.equal(rows.length, 126); assert.ok(rows.every(r => r.reps === 200000));
  // 1. a significant result that carries no reliability warning is never common: 8.3 percent at worst (nominal 5),
  //    where one flat line of 0.45 lets through 21 percent (5 groups of 5, no direction at all)
  const worst = Math.max(...rows.map(r => r.significantAndUnwarned)), worstFlat = rows.reduce((a, r) => (r.significantAndAboveFlat045 > a.significantAndAboveFlat045 ? r : a));
  assert.ok(worst > 0.07 && worst < 0.09, 'worst ' + worst);
  assert.ok(worstFlat.significantAndAboveFlat045 > 0.2 && worstFlat.nPerGroup === 4, JSON.stringify(worstFlat));
  const flat5 = rows.find(r => r.k === 5 && r.nPerGroup === 5 && r.kappa === 0);
  assert.ok(flat5.significantAndAboveFlat045 > 0.2 && flat5.significantAndUnwarned < 0.05, JSON.stringify(flat5)); // the header of watsonwilliams.mjs: 21 percent against under 5
  // 2. below 5 per group nothing is ever unwarned (CircStat: "sample size too small")
  for (const r of rows.filter(r => r.nPerGroup < 5)) assert.equal(r.unwarned, 0);
  // 3. from a true concentration of 1.5 and 5 per group the unwarned results hold the nominal level (3.8 to 5.7 percent)
  for (const r of rows.filter(r => r.nPerGroup >= 5 && r.kappa >= 1.5)) {
    assert.ok(r.significantAmongUnwarned > 0.038 && r.significantAmongUnwarned < 0.057, JSON.stringify(r));
    assert.ok(r.unwarned > 0.79, JSON.stringify(r));
  }
  // 4. at a true concentration of 1, on the line, the test is liberal even when unwarned: 8.5 to 13.3 percent. The rule
  //    of the books does not remove this; it is stated, not hidden.
  for (const r of rows.filter(r => r.nPerGroup >= 5 && r.kappa === 1)) assert.ok(r.significantAmongUnwarned > 0.08 && r.significantAmongUnwarned < 0.14, JSON.stringify(r));
  // 5. with no direction at all the rule warns nearly always: at most 15 percent of results escape it
  for (const r of rows.filter(r => r.kappa === 0)) assert.ok(r.unwarned < 0.15, JSON.stringify(r));
});

test('Watson-Williams, the same simulation run through Tally (no direction, and a concentration of 1.5): shares within 4 standard errors of the reference', () => {
  let seed = 20261126; // mulberry32
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // a von Mises angle in degrees, mean 180 (Best and Fisher 1979, Appl Stat 28:152, written from the published steps)
  const vonMises = kappa => {
    const tau = 1 + Math.sqrt(1 + 4 * kappa * kappa), rho = (tau - Math.sqrt(2 * tau)) / (2 * kappa), r = (1 + rho * rho) / (2 * rho);
    for (;;) {
      const z = Math.cos(Math.PI * rnd()), f = (1 + r * z) / (r + z), c = kappa * (r - f), u2 = rnd();
      if (c * (2 - c) - u2 > 0 || Math.log(c / u2) + 1 - c >= 0) return 180 + (rnd() < 0.5 ? -1 : 1) * Math.acos(f) * 180 / Math.PI;
    }
  };
  // the sampler itself: the mean of cos(angle - mean) is I1/I0 at kappa 1.5, 0.5964 (standard error 0.005 at 20,000 draws)
  let cosSum = 0;
  for (let i = 0; i < 20000; i++) cosSum += Math.cos((vonMises(1.5) - 180) * Math.PI / 180);
  assert.ok(Math.abs(cosSum / 20000 - 0.59642) < 0.02, 'von Mises sampler: mean cosine ' + cosSum / 20000);
  const REPS = 6000;
  // the tolerance of every share is 4 standard errors of the difference of two binomial shares (6,000 runs here, 200,000
  // in the reference): for the kappa 1.5 cell that is 0.011 on the significant share (0.048), 0.014 on the unwarned share (0.92)
  for (const [k, n, kappa] of [[5, 5, 0], [3, 7, 0], [2, 11, 0], [2, 4, 0], [3, 7, 1.5]]) {
    const ref = REF.simulation.rows.find(r => r.k === k && r.nPerGroup === n && r.kappa === kappa);
    let sig = 0, unwarned = 0, both = 0;
    for (let i = 0; i < REPS; i++) {
      const r = W.test(Array.from({ length: k }, (_, g) => ({ name: 'g' + g, values: Array.from({ length: n }, () => (kappa === 0 ? 360 * rnd() : vonMises(kappa))) })), { period: 360 });
      assert.equal(r.ok, true);
      const s = r.p < 0.05, u = r.reliability.met;
      assert.equal(u, !r.warnings.includes(LOW) && !r.warnings.includes(FEW));
      sig += s; unwarned += u; both += s && u;
    }
    const within = (got, want, label) => {
      compared++;
      const se = Math.sqrt(want * (1 - want) / REPS + want * (1 - want) / ref.reps);
      assert.ok(Math.abs(got - want) <= 4 * se + 1e-12, `${k} groups of ${n}, kappa ${kappa}, ${label}: ${got} against ${want} (4 se = ${4 * se})`);
    };
    within(sig / REPS, ref.significant, 'significant'); within(unwarned / REPS, ref.unwarned, 'unwarned'); within(both / REPS, ref.significantAndUnwarned, 'significant and unwarned');
  }
});

test('Zar, Biostatistical Analysis 5th ed., worked examples 27.7 and 27.8 (Watson-Williams) and 27.1 (Rayleigh), typed from memory of the book', () => {
  const within = (got, want, half, label) => { compared++; assert.ok(Math.abs(got - want) <= half, `${label}: got ${got}, printed ${want}`); };
  // 27.7: two samples, n 11 and 9. Printed: F = 1.61, P = 0.22
  const a = W.test([{ name: '1', values: [94, 65, 45, 52, 38, 47, 73, 82, 90, 40, 87] }, { name: '2', values: [77, 70, 61, 45, 50, 35, 48, 65, 36] }], { period: 360 });
  within(a.F, 1.61, 0.005, '27.7 F'); within(a.p, 0.22, 0.005, '27.7 P'); assert.equal(a.df1, 1); assert.equal(a.df2, 18);
  assert.deepEqual(a.reliability, { meanGroupSize: 10, needsMeanResultantLength: 0.5, met: true });
  // 27.8: three samples, n 6, 6 and 7. Printed: F = 1.86, P = 0.19, K = 1.0546
  const b = W.test([{ name: '1', values: [135, 145, 125, 140, 165, 170] }, { name: '2', values: [150, 130, 175, 190, 180, 220] }, { name: '3', values: [140, 165, 185, 180, 125, 175, 140] }], { period: 360 });
  within(b.F, 1.86, 0.005, '27.8 F'); within(b.p, 0.19, 0.005, '27.8 P'); within(b.correction, 1.0546, 0.0002, '27.8 K'); assert.equal(b.df1, 2); assert.equal(b.df2, 16);
  assert.equal(b.reliability.needsMeanResultantLength, 0.55); assert.equal(b.reliability.met, true);
  // 27.1 (data of example 26.x): n = 8. Printed: mean angle 99 degrees, r = 0.82522, z = 5.448, 0.001 < P < 0.002
  const deg = [45, 55, 81, 96, 110, 117, 132, 154], c = rayleigh(deg, { period: 360, unit: units(8) });
  within(c.mean, 99, 0.5, 'mean angle'); within(c.resultantLength, 0.82522, 5e-6, 'r'); within(c.z, 5.448, 5e-4, 'z');
  // Tally gives no number so far out at n = 8, only a bound; the bound agrees with the printed range
  assert.equal(c.p, null); assert.equal(c.pBelow, 0.01); // "below 0.01" holds for a p between 0.001 and 0.002
  assert.ok(c.warnings.includes('rayleigh_p_formula_fails_here_p_is_very_small'));
});

test('reference facts (no engine code): Rayleigh below n = 5, at n of 2 to 4 both formulas are wrong by more than 5 percent where a test is read', () => {
  const S = REF.rayleighSmallN;
  assert.ok(S.every(s => s.draws === 20000000));
  // the Monte Carlo of the reference against the closed form at n = 2, P(R >= r) = 2 acos(r) / pi
  for (const s of S.filter(s => s.n === 2)) { compared++; assert.ok(Math.abs(s.mcP - s.closedForm) <= 4.5 * s.mcSe + 1e-4 * s.mcP, `n 2, R ${s.R}: ${s.mcP} against ${s.closedForm}`); }
  for (const n of [2, 3, 4]) {
    const at = S.filter(s => s.n === n && s.mcP >= 0.045 && s.mcP <= 0.11); // the p read for a test: 0.05 and 0.10
    assert.ok(at.length === 2 && at.every(s => Math.abs(s.seriesP / s.mcP - 1) > 0.05 && Math.abs(s.zarP / s.mcP - 1) > 0.05), 'n ' + n + ': ' + JSON.stringify(at));
  }
});

test('Rayleigh, no p below n = 5 and a p from 5: at n = 5 the engine p is within 5 percent of 20,000,000 draws down to p = 0.02', () => {
  assert.equal(RAYLEIGH_MIN_N, 5);
  const S = REF.rayleighSmallN, relErr = s => Math.abs(rayleighP(s.n, s.R).p / s.mcP - 1);
  // the engine's series is the reference's series, also at the n where the engine gives no p to the user
  for (const s of S) { const t = rayleighP(s.n, s.R); if (t.p !== null) near(t.p, s.seriesP, 1e-9, `series n ${s.n} R ${s.R}`); }
  for (const s of S.filter(s => s.n === 5 && s.mcP >= 0.019)) { compared++; assert.ok(relErr(s) < 0.05, `n 5, R ${s.R}: ${relErr(s)}`); assert.notEqual(rayleighP(5, s.R).p, null); }
  // and so: z and R but no p below 5, a p from 5
  for (const n of [2, 3, 4]) {
    const r = rayleigh(Array.from({ length: n }, (_, i) => 10 + i), { period: 24, unit: units(n) });
    assert.equal(r.p, null); assert.equal(r.pBelow, null); assert.ok(r.z > 0); assert.deepEqual(r.warnings, ['n_below_5_rayleigh_p_not_given']);
  }
  const five = rayleigh([1, 5, 9, 14, 20], { period: 24, unit: units(5) });
  assert.ok(five.p > 0.05 && five.p <= 1); assert.ok(!five.warnings.includes('n_below_5_rayleigh_p_not_given'));
});

test('reference facts (no engine code): Zar eq. 27.4 (Berens 2009 p. 9: "valid up to three decimal places for N as small as 10") against the exact table', () => {
  const worst = n => Math.max(...EXACT.filter(e => e.n === n).map(e => Math.abs(zarP(n, e.R) - e.exactP) - 4 * e.se));
  // from 10 the book's formula is right to the third decimal at every point of the exact table (4 standard errors allowed)
  const ns = [...new Set(EXACT.map(e => e.n))];
  for (const n of ns.filter(n => n >= 10)) { compared++; assert.ok(worst(n) <= 0.001, `n ${n}: ${worst(n)}`); }
  // at 5 and 6 it is not (at 7 the excess is within the noise of the table, from 8 it holds): the warning below 10 has a
  // reason, and the line of 10 is the book's, on the safe side of where the formula starts to hold
  for (const n of [5, 6]) { compared++; assert.ok(worst(n) > 0.001, `n ${n}: ${worst(n)}`); }
});

test('Rayleigh, the n = 10 line in the engine: its p is right to the third decimal from 10, and a given p below 10 carries the warning', () => {
  assert.equal(RAYLEIGH_SMALL_N, 10);
  // Tally's own p, wherever it is a number, is right to the third decimal from 10 (exact table, 4 standard errors allowed)
  for (const e of EXACT.filter(e => e.n >= 10)) {
    const t = rayleighP(e.n, e.R);
    if (t.p !== null) { compared++; assert.ok(Math.abs(t.p - e.exactP) <= 0.001 + 4 * e.se, `n ${e.n}, R ${e.R}: ${t.p} against ${e.exactP}`); }
  }
  // the warning itself: on a p that is given, below 10 and not from 10
  const spread = n => Array.from({ length: n }, (_, i) => (24 * i) / n + (i % 3)); // near uniform: a large p, always given
  for (let n = 5; n <= 12; n++) {
    const r = rayleigh(spread(n), { period: 24, unit: units(n) });
    assert.notEqual(r.p, null, 'n ' + n);
    assert.equal(r.warnings.includes('n_below_10_rayleigh_p_is_an_approximation'), n < 10, 'n ' + n);
  }
});

test('circular mean, resultant length and Rayleigh p against SciPy (circmean, circvar) and astropy (circmean, rayleightest)', () => {
  let given = 0, withheld = 0;
  for (const [i, d] of REF.rayleigh.entries()) {
    const label = `data set ${i} (n ${d.n})`;
    const m = circularMean(d.degrees, { period: 360, unit: units(d.n) }), r = rayleigh(d.degrees, { period: 360, unit: units(d.n) });
    const turn = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
    compared += 2;
    assert.ok(turn(m.mean, d.meanDegrees) < 1e-9, `${label} mean ${m.mean} against SciPy ${d.meanDegrees}`);
    assert.ok(turn(m.mean, d.astropyMeanDegrees) < 1e-9, `${label} mean ${m.mean} against astropy ${d.astropyMeanDegrees}`);
    near(m.resultantLength, d.R, 1e-12, label + ' R'); near(1 - m.resultantLength, d.scipyCircvar, 1e-10, label + ' 1 - R against SciPy circvar');
    near(r.z, d.z, 1e-11, label + ' z');
    if (d.n < 5) { assert.equal(r.p, null, label); withheld++; }
    else if (r.p !== null && d.n < 50) { near(r.p, d.astropyRayleighP, 1e-9, label + ' p against astropy'); given++; }
    // from n = 50 astropy (like R's circular) drops the series for exp(-z); Tally keeps one formula at every n (head of
    // circular.mjs, review of 25 Nov row 7), so there the two differ by the size of the dropped terms: under 0.5 percent
    else if (r.p !== null) { near(d.astropyRayleighP, Math.exp(-d.z), 1e-9, label + ' astropy is exp(-z)'); near(r.p, d.astropyRayleighP, 5e-3, label + ' p against astropy'); given++; }
    else { assert.ok(d.astropyRayleighP < r.pBelow, label + ' the bound holds for the astropy value'); withheld++; }
  }
  assert.ok(given >= 15 && withheld >= 6, `given ${given}, withheld ${withheld}`);
  // the mean has no direction when R is 0 (Zar ch. 26; Batschelet 1981 ch. 1): opposite times
  const none = circularMean([0, 12], { period: 24, unit: units(2) });
  assert.equal(none.mean, null); assert.equal(none.resultantLength, 0); assert.ok(none.warnings.includes('resultant_length_zero_mean_not_defined'));
});

test('counted: values compared', () => { assert.ok(compared > 1000, 'compared ' + compared); console.log('circular threshold values compared: ' + compared); });
