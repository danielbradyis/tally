// QC part 2: short-run, multi-vari, out-of-trend, dissolution, content uniformity, proficiency scores, and d2/d3 for
// n = 26 to 50. Reference numbers: refs-qc-3.json (made by make_refs_3.R, R 4.3.3 base functions, constructed inputs) and
// refs-d2d3-26-50.json (make_d2d3_mp.py, mpmath). Hand-worked values are marked in the tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createQc, referenceValue } from '../index.mjs';

const here = p => new URL(p, import.meta.url);
const refs = JSON.parse(readFileSync(here('refs-qc-3.json'), 'utf8')).cases;
const dist = await load();
const qc = createQc({ dist });
let compared = 0;
const near = (got, want, rel = 1e-10, label = '') => {
  compared++;
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);
};
const nearAll = (got, want, rel, label) => { assert.equal(got.length, want.length, label + ' length'); want.forEach((w, i) => near(got[i], w, rel, `${label}[${i}]`)); };
const arr = v => (Array.isArray(v) ? v : [v]);

test('short run: deviation from nominal and Z-MR against R', () => {
  const r = refs.shortrun, nom = r.nominals;
  const d = qc.shortRun.deviation(r.x, r.products, nom);
  nearAll(d.deviations, r.dev, 1e-10, 'dev');
  near(d.individuals.center, r.dev_center, 1e-10, 'center'); near(d.sigma, r.dev_sigma, 1e-10, 'sigma');
  near(d.individuals.lcl, r.dev_lcl, 1e-10, 'lcl'); near(d.individuals.ucl, r.dev_ucl, 1e-10, 'ucl');
  near(d.movingRange.center, r.dev_mr_center, 1e-10, 'mr center'); near(d.movingRange.ucl, r.dev_mr_ucl, 1e-10, 'mr ucl');
  for (const p of ['A', 'B']) near(d.sigmaByProduct[p], r.sigma_by_product[p], 1e-10, 'sigma ' + p);
  const z = qc.shortRun.standardised(r.x, r.products, nom);
  nearAll(z.z.values, r.z, 1e-10, 'z'); nearAll(z.movingRange.values, arr(r.mr_z), 1e-10, 'mr z');
  near(z.movingRange.center, r.mr_z_center, 1e-10, 'mr z center'); near(z.movingRange.ucl, r.mr_z_ucl, 1e-10, 'mr z ucl');
  assert.equal(z.z.lcl, -3); assert.equal(z.provisional, true); assert.equal(z.sigmaSource, 'MR-bar/d2 within product');
  const z0 = qc.shortRun.standardised(r.x, r.products);
  nearAll(z0.z.values, r.z_default_nominal, 1e-10, 'z default nominal'); assert.equal(z0.nominalSource, 'product mean');
});

test('short run: input checks', () => {
  assert.equal(qc.shortRun.deviation([1, 2], ['a', 'a']).error, 'input_invalid');
  assert.equal(qc.shortRun.standardised([1, 2, 3, 4], ['a', 'a', 'a', 'b']).error, 'too_few_readings_for_sigma');
  assert.equal(qc.shortRun.standardised([1, 2, 3], ['a', 'a', 'a'], { a: 2 }, { a: 0 }).error, 'input_invalid');
  assert.equal(qc.shortRun.standardised([1, 1, 1, 1], ['a', 'a', 'a', 'a'], { a: 1 }).error, 'sigma_zero');
  assert.equal(qc.shortRun.deviation([1, 2, 3], ['a', 'a', 'a'], {}).error, 'input_invalid');
});

test('multi-vari against R, and a hand-worked case', () => {
  const r = refs.multivari, m = qc.multiVari(r.y, r.factors);
  near(m.grandMean, r.grand, 1e-12, 'grand');
  nearAll(m.families.map(f => f.meanSpread), r.family_spread, 1e-12, 'mean spread');
  nearAll(m.families.map(f => f.maxSpread), r.family_max, 1e-12, 'max spread');
  assert.equal(m.levels[0].length, 2); assert.equal(m.levels[1].length, 6); assert.equal(m.levels[2].length, 24);
  assert.equal(m.largest, 0);
  const rep = refs.multivari_rep, q = qc.multiVari(rep.y, rep.factors);
  nearAll(q.families.map(f => f.meanSpread), rep.fam, 1e-12, 'replicate families');
  near(q.families[2].maxSpread, rep.max_rep, 1e-12, 'max replicate'); assert.equal(q.families[2].factor, 'replicate');
  // hand: one factor, two cells {1,3} and {5,9}: means 2 and 7, spread of means 5; replicate spreads 2 and 4, mean 3
  const h = qc.multiVari([1, 3, 5, 9], [['a', 'a', 'b', 'b']]);
  assert.equal(h.families[0].meanSpread, 5); assert.equal(h.families[1].meanSpread, 3); assert.equal(h.largest, 0);
  assert.equal(qc.multiVari([1], [['a']]).error, 'input_invalid');
  assert.equal(qc.multiVari([1, 2], [['a']]).error, 'factors_invalid');
});

test('out of trend: regression chart, time-point interval and slope chart against R', () => {
  const r = refs.oot_regression, g = qc.trend.regressionChart(r.time, r.y, r.newTime, r.newY);
  near(g.fit.intercept, r.intercept, 1e-10, 'intercept'); near(g.fit.slope, r.slope, 1e-10, 'slope'); near(g.fit.s, r.s, 1e-10, 's');
  g.points.forEach((p, i) => { near(p.fit, arr(r.fit)[i], 1e-10, 'fit'); near(p.lo, arr(r.lo)[i], 1e-10, 'lo'); near(p.hi, arr(r.hi)[i], 1e-10, 'hi'); assert.equal(p.outOfTrend, arr(r.flag)[i]); });
  for (const key of ['oot_timepoint_0.99', 'oot_timepoint_0.95']) {
    const c = refs[key], t = qc.trend.timePoint(c.history, c.newValues, { coverage: c.coverage, confidence: c.confidence });
    near(t.mean, c.mean, 1e-12, 'mean'); near(t.sd, c.sd, 1e-12, 'sd'); near(t.k, c.k, 1e-10, 'k ' + key); near(t.lo, c.lo, 1e-10, 'tlo'); near(t.hi, c.hi, 1e-10, 'thi');
    assert.deepEqual(t.points.map(p => p.outOfTrend), [false, true, true]);
  }
  const s = refs.oot_slope, c = qc.trend.slopeChart(s.batches.map(b => ({ time: arr(b.time), y: arr(b.y) })), { time: s.newBatch.time, y: s.newBatch.y });
  nearAll(c.slopes, s.slopes, 1e-10, 'slopes'); near(c.meanSlope, s.mean, 1e-10, 'mean slope'); near(c.sd, s.sd, 1e-10, 'sd slope');
  near(c.lo, s.lo, 1e-10, 'slope lo'); near(c.hi, s.hi, 1e-10, 'slope hi'); near(c.newSlope, s.newSlope, 1e-10, 'new slope'); assert.equal(c.outOfTrend, true);
});

test('out of trend: hand check of Howe k and input checks', () => {
  // hand: n = 20, P = 0.99, g = 0.95 gives k near 3.617 (Howe), table value of the exact factor 3.615
  const t = qc.trend.timePoint(Array.from({ length: 20 }, (_, i) => i), [10], { coverage: 0.99, confidence: 0.95 });
  assert.ok(Math.abs(t.k - 3.617) < 0.002, 'k = ' + t.k);
  assert.equal(qc.trend.regressionChart([1, 1, 1, 1], [1, 2, 3, 4], [1], [1]).error, 'time_constant');
  assert.equal(qc.trend.regressionChart([1, 2], [1, 2], [1], [1]).error, 'input_invalid');
  assert.equal(qc.trend.slopeChart([{ time: [1, 2, 3], y: [1, 2, 3] }], { time: [1, 2, 3], y: [1, 2, 3] }).error, 'input_invalid');
  assert.equal(qc.trend.timePoint([1, 2], [1]).error, 'input_invalid');
});

test('dissolution f1 and f2 against R, truncation and refusals', () => {
  const r = refs.dissolution, d = qc.dissolution(r.ref, r.test, { truncateAt85: false });
  assert.equal(d.refused, true); assert.deepEqual(d.failedChecks, ['above85']); assert.equal(d.f2, null); assert.equal(d.nextStep, 'bootstrap_f2_or_msd');
  near(d.f1, r.f1_all, 1e-10, 'f1'); near(d.f2Unchecked, r.f2_all, 1e-10, 'f2 unchecked');
  nearAll(d.meanRef, r.mean_ref.slice(0, 6), 1e-12, 'mean ref'); nearAll(d.cv.map(c => c.ref), r.cv_ref, 1e-10, 'cv ref');
  const t = qc.dissolution(r.ref, r.test, { truncateAt85: true });
  assert.equal(t.refused, false); assert.equal(t.pointsUsed, 5); assert.equal(t.truncatedAt85, true);
  near(t.f1, r.f1_trunc, 1e-10, 'f1 trunc'); near(t.f2, r.f2_trunc, 1e-10, 'f2 trunc'); assert.equal(t.similar, true);
  assert.deepEqual(t.bootstrapF2, { status: 'not_built' });
  const c = refs.dissolution_cv, v = qc.dissolution(c.ref, c.test, { truncateAt85: true });
  assert.ok(v.failedChecks.includes('cv')); near(v.cv[0].ref, c.cv_ref1, 1e-10, 'cv first'); assert.equal(v.f2, null);
  // hand: 12 units of exactly one profile at 3 points, test 10 points lower at each: f2 = 50 log10(100/sqrt(101)) = 49.89
  const row = [40, 60, 80], ref = Array(12).fill(row), tst = Array(12).fill(row.map(v => v - 10));
  const h = qc.dissolution(ref, tst);
  near(h.f2, 50 * Math.log10(100 / Math.sqrt(101)), 1e-12, 'hand f2'); assert.equal(h.similar, false);
  near(h.f1, (100 * 30) / 180, 1e-12, 'hand f1');
  assert.equal(qc.dissolution(ref, ref).f2, 100);
});

test('dissolution: each precondition refuses on its own', () => {
  const row = [40, 60, 80];
  assert.deepEqual(qc.dissolution(Array(11).fill(row), Array(12).fill(row)).failedChecks, ['units']);
  assert.deepEqual(qc.dissolution(Array(12).fill([40, 60]), Array(12).fill([40, 60])).failedChecks, ['points']);
  assert.deepEqual(qc.dissolution(Array(12).fill([40, 90, 95, 99]), Array(12).fill([40, 90, 95, 99])).failedChecks, ['above85']);
  const noisy = Array.from({ length: 12 }, (_, i) => [40, 60, 80 + (i % 2 ? 12 : -12)]);
  assert.deepEqual(qc.dissolution(noisy, Array(12).fill(row)).failedChecks, ['cv']);
  assert.equal(qc.dissolution([[1]], [[1]]).error, 'units_invalid');
  assert.equal(qc.dissolution(Array(12).fill([40, 60, NaN]), Array(12).fill(row)).error, 'units_invalid');
});

test('content uniformity: both stages against R, and hand cases', () => {
  const R = refs.cu;
  for (const key of ['a', 'c', 'e_T105', 'f_T105']) {
    const c = R[key], r = qc.contentUniformity(c.s1, null, { T: c.T });
    near(r.stage1.mean, c.mean1, 1e-12, key + ' mean'); near(r.stage1.sd, c.sd1, 1e-12, key + ' sd'); near(r.stage1.M, c.M1, 1e-12, key + ' M'); near(r.stage1.AV, c.AV1, 1e-12, key + ' AV');
    assert.equal(r.stage2, null);
  }
  for (const key of ['b', 'd', 'g']) {
    const c = R[key], r = qc.contentUniformity(c.s1, c.ex, { T: c.T });
    near(r.stage1.AV, c.AV1, 1e-12, key + ' AV1'); near(r.stage2.AV, c.AV2, 1e-12, key + ' AV2'); near(r.stage2.M, c.M2, 1e-12, key + ' M2');
    assert.equal(r.stage2.outsideRange, c.out2); near(r.stage2.lowerBound, 0.75 * c.M2, 1e-12, 'lower bound');
    assert.equal(r.stage1.k, 2.4); assert.equal(r.stage2.k, 2.0); assert.equal(r.stage2.n, 30);
  }
  assert.equal(R.a.AV1 <= 15, true); assert.equal(qc.contentUniformity(R.a.s1).pass, true);
  assert.equal(qc.contentUniformity(R.a.s1).decidedAt, 1);
  const d = qc.contentUniformity(R.d.s1, R.d.ex), g = qc.contentUniformity(R.g.s1, R.g.ex), b = qc.contentUniformity(R.b.s1, R.b.ex);
  assert.deepEqual([d.stage1.pass, d.stage2Needed, d.stage2.pass, d.pass, d.decidedAt], [false, true, true, true, 2]);
  assert.deepEqual([g.stage1.pass, g.stage2.pass, g.pass, g.decidedAt], [false, false, false, 2]);
  assert.deepEqual([b.stage1.pass, b.stage2.pass, b.pass, b.decidedAt], [true, true, true, 1]); // stage 1 decides; stage 2 is printed
  assert.equal(qc.contentUniformity(R.d.s1).pass, false); assert.equal(qc.contentUniformity(R.d.s1).decidedAt, null);
  // M rule, hand-worked: T 100: 97 -> 98.5; 100 -> 100; 103 -> 101.5. T 105: 103 -> 103; 106 -> 105; 97 -> 98.5
  assert.deepEqual([97, 100, 103].map(x => referenceValue(x, 100)), [98.5, 100, 101.5]);
  assert.deepEqual([103, 106, 97].map(x => referenceValue(x, 105)), [103, 105, 98.5]);
  // hand: ten units all 100 give AV 0; ten units with mean 100 and SD 1 give AV 2.4
  assert.equal(qc.contentUniformity(Array(10).fill(100)).stage1.AV, 0);
  const sd1 = [99, 101, 99, 101, 99, 101, 99, 101, 99, 101].map(v => 100 + (v - 100) * Math.sqrt(9 / 10));
  near(qc.contentUniformity(sd1).stage1.AV, 2.4, 1e-12, 'AV hand');
  // stage 2 outside-range rule: one unit at 70 with M near 100 fails stage 2 even when AV is small
  const s1 = Array(10).fill(100), ex = [...Array(19).fill(100), 70];
  const r = qc.contentUniformity(s1, ex, { L1: 40 });
  assert.equal(r.stage2.outsideRange, 1); assert.equal(r.stage2.pass, false); assert.equal(r.stage1.pass, true); assert.equal(r.pass, true);
  assert.equal(qc.contentUniformity([1, 2]).error, 'stage1_needs_10_values');
  assert.equal(qc.contentUniformity(Array(10).fill(100), [1]).error, 'stage2_needs_20_more_values');
});

test('proficiency scores against R and the z-prime rule', () => {
  const p = refs.pt, rows = p.participants;
  const r = qc.proficiencyScores(p.xpt, p.spt, rows, { uPt: p.uPt, UPt: p.UPt });
  assert.equal(r.zPrimeRule, p.rule_zprime);
  r.rows.forEach((w, i) => { near(w.z, p.z[i], 1e-12, 'z'); near(w.zPrime, p.zprime[i], 1e-12, "z'"); near(w.zeta, p.zeta[i], 1e-12, 'zeta'); near(w.en, p.en[i], 1e-12, 'En'); assert.equal(w.recommended, 'zPrime'); });
  assert.deepEqual(r.rows.map(w => w.zBand), ['satisfactory', 'satisfactory', 'satisfactory', 'unsatisfactory', 'satisfactory']);
  assert.deepEqual(r.rows.map(w => w.enBand), ['satisfactory', 'unsatisfactory', 'unsatisfactory', 'unsatisfactory', 'satisfactory']); // hand: En = 0.95 / sqrt(0.6^2 + 0.4^2) = 1.32
  assert.equal(r.rows[1].zBand, 'satisfactory'); // z = 1.9
  const small = qc.proficiencyScores(p.xpt, p.spt, rows, { uPt: 0.10 });
  assert.equal(small.zPrimeRule, false); assert.equal(small.rows[0].recommended, 'z'); near(small.rows[2].z, refs.pt_small.z[2], 1e-12, 'z small');
  // hand: bands at the edges, |z| = 2 satisfactory, just over 2 questionable, 3 unsatisfactory
  const e = qc.proficiencyScores(0, 1, [{ x: 2 }, { x: 2.5 }, { x: 3 }, { x: -3 }]);
  assert.deepEqual(e.rows.map(w => w.zBand), ['satisfactory', 'questionable', 'unsatisfactory', 'unsatisfactory']);
  assert.equal(e.rows[0].zeta, null); assert.equal(e.rows[0].en, null);
  // hand: u_pt exactly 0.3 s_pt does not trigger the z' rule (strictly greater)
  assert.equal(qc.proficiencyScores(0, 1, [{ x: 1 }], { uPt: 0.3 }).zPrimeRule, false);
  assert.equal(qc.proficiencyScores(0, 0, [{ x: 1 }]).error, 'input_invalid');
  assert.equal(qc.proficiencyScores(0, 1, [{ x: 1, u: -1 }]).error, 'uncertainty_invalid');
  assert.equal(qc.proficiencyScores(0, 1, []).error, 'input_invalid');
});

test('d2 and d3 for n = 26 to 50 against mpmath', { skip: !existsSync(here('refs-d2d3-26-50.json')) && 'refs-d2d3-26-50.json not yet made' }, () => {
  const ref = JSON.parse(readFileSync(here('refs-d2d3-26-50.json'), 'utf8'));
  let worst = 0;
  for (let n = 26; n <= 50; n++) {
    for (const k of ['d2', 'd3']) {
      const got = qc.constants[k](n), want = ref.values[n][k], rel = Math.abs(got - want) / want;
      worst = Math.max(worst, rel);
      assert.ok(rel <= ref.tol.rel, `${k}(${n}): rel diff ${rel}`); compared++;
    }
  }
  console.log('d2 d3 n 26..50 worst relative difference', worst);
});

test.after(() => console.log(`values compared against references: ${compared}`));
