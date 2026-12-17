// Statistics batch 3 (8 Dec 2026): typical error (6.8), Box-Cox (8.20), cell counts (11.4), MPN (11.9), decision curve
// (13.14), RERI (13.16). References: refs-sb2.json, made by make_refs_sb2.py (NumPy, SciPy 1.18.1, statsmodels 0.15.0), and
// the FDA BAM 3-tube MPN table. Tolerances: closed forms 1e-10 relative; Box-Cox lambda and limits 1e-6 (both searches stop
// at 1e-10 to 1e-12 but the likelihood is flat at the top); MPN 1e-9 relative; RERI from the fit 1e-6 (two fits, both to
// 1e-12 in deviance), RERI from given estimates 1e-6 (the reference gradient is numerical, step 1e-6).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb2.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearAll = (got, want, tol, what) => want.forEach((w, i) => near(got[i], w, tol, `${what} ${i}`));
const A = await load();

test('6.8 typical error, its chi-square interval, CV form, SWC and SD of individual responses equal SciPy', () => {
  const r = REF.te, g = A.typical_error({ trial1: r.trial1, trial2: r.trial2, arms: { treatment: r.treatment, control: r.control } });
  assert.equal(g.ok, true);
  near(g.testRetest.typicalError, r.te, 1e-10, 'TE'); nearAll(g.testRetest.interval, r.ci, 1e-9, 'TE ci');
  near(g.testRetest.cv.percent, r.cv, 1e-10, 'CV'); nearAll(g.testRetest.cv.interval, r.cvCi, 1e-9, 'CV ci');
  near(g.testRetest.meanChange, r.meanChange, 1e-10, 'mean change'); nearAll(g.testRetest.meanChangeInterval, r.meanCi, 1e-9, 'mean ci');
  near(g.testRetest.smallestWorthwhileChange, r.swc, 1e-10, 'SWC'); near(g.individualResponses.sdIndividualResponse, r.sdIr, 1e-10, 'SD IR');
  assert.equal(A.typical_error({ trial1: [1, 2, 3], trial2: [2, 3, 4] }).reason, 'no_spread');
  assert.equal(A.typical_error({ arms: { treatment: [1, 2, 3], control: [0, 5, 10] } }).individualResponses.reason, 'no_variation_beyond_control');
});

test('8.20 Box-Cox lambda and profile interval equal SciPy (one column) and an OLS profile (model)', () => {
  const r = REF.boxcox;
  const g = A.box_cox({ y: r.y1 });
  assert.equal(g.ok, true);
  near(g.lambda, r.lambda1, 1e-6, 'lambda'); nearAll(g.interval, r.ci1, 1e-6, 'ci'); near(g.logLikelihood, r.llf1, 1e-8, 'llf');
  assert.equal(g.nearestCommonPower, 0); assert.equal(g.applied, false);
  const h = A.box_cox({ y: r.y2, x: r.x });
  near(h.lambda, r.lambda2, 1e-6, 'lambda model'); nearAll(h.interval, r.ci2, 1e-6, 'ci model'); assert.equal(h.model, 'linear_model');
  assert.equal(A.box_cox({ y: [1, 2, -3, 4] }).reason, 'values_not_positive');
});

test('11.4 cell counts: concentration, Wilson viability, PDL, doubling times, seeding', () => {
  const r = REF.cells;
  const g = A.cell_counts({ squares: r.squares, dilution: r.dilution, live: r.live, dead: r.dead, passages: r.passages, counts: r.counts,
    curve: { times: r.times, counts: r.curveCounts }, seed: { cellsWanted: 3e5 } });
  assert.equal(g.ok, true);
  near(g.concentration.cellsPerMl, r.cellsPerMl, 1e-12, 'conc'); near(g.viability.proportion, r.viability, 1e-12, 'viab');
  nearAll(g.viability.interval, r.viabilityCi, 1e-10, 'wilson');
  nearAll(g.populationDoublings.map(p => p.doublings), r.pd, 1e-12, 'pd'); near(g.populationDoublings[1].cumulative, r.pd[0] + r.pd[1], 1e-12, 'cum');
  near(g.doublingTime.doublingTime, r.td2, 1e-12, 'td two'); near(g.growthCurve.doublingTime, r.tdCurve, 1e-10, 'td curve');
  nearAll(g.growthCurve.doublingTimeInterval, r.tdCi, 1e-9, 'td ci'); near(g.seeding.volumeMl, r.seedVolume, 1e-12, 'seed');
  assert.equal(A.cell_counts({}).reason, 'nothing_to_calculate');
  assert.equal(A.cell_counts({ live: -1, dead: 2 }).reason, 'bad_live_dead');
});

test('11.9 MPN equals maximum likelihood by SciPy and the BAM 3-tube table', () => {
  for (const [k, r] of REF.mpn.entries()) {
    const g = A.mpn({ levels: r.levels });
    assert.equal(g.ok, true);
    near(g.mpn, r.mpn, 1e-9, `case ${k} mpn`); nearAll(g.interval, r.ci, 1e-9, `case ${k} ci`);
  }
  const bam = { '3-1-0': 43, '2-0-0': 9.2, '3-2-1': 150, '3-3-0': 240, '1-0-0': 3.6 };
  for (const [pat, want] of Object.entries(bam)) {
    const p = pat.split('-').map(Number), g = A.mpn([0.1, 0.01, 0.001].map((v, i) => ({ tubes: 3, positive: p[i], volume: v })));
    assert.equal(Number(g.mpn.toPrecision(2)), want, pat);
  }
  assert.equal(A.mpn([{ tubes: 3, positive: 3, volume: 1 }]).reason, 'all_positive');
  const z = A.mpn([{ tubes: 3, positive: 0, volume: 1 }]); assert.equal(z.mpn, 0); near(z.interval[1], -Math.log(0.05) / 3, 1e-12, 'upper');
});

test('13.14 decision curve: net benefit and treat-all equal NumPy', () => {
  const r = REF.dca, g = A.decision_curve({ outcome: r.outcome, risk: r.risk }, { thresholds: r.thresholds });
  assert.equal(g.ok, true);
  r.rows.forEach((w, i) => { near(g.curve[i].netBenefit, w.nb, 1e-12, `nb ${i}`); near(g.curve[i].treatAll, w.all, 1e-12, `all ${i}`); });
  assert.equal(A.decision_curve({ outcome: r.outcome, risk: r.risk }).curve.length, 99);
  assert.equal(A.decision_curve({ outcome: [0, 1], risk: [0.2, 1.2] }).reason, 'risk_outside_0_to_1');
});

test('13.16 RERI, AP and S with delta-method intervals: from data (vs statsmodels Logit) and from given estimates', () => {
  const r = REF.reri;
  const g = A.reri({ outcome: r.outcome, a: r.a, b: r.b, covariates: { age: r.age } });
  assert.equal(g.ok, true, JSON.stringify(g));
  nearAll(g.coefficients, r.coef, 1e-6, 'coef');
  near(g.reri.estimate, r.reri, 1e-6, 'RERI'); nearAll(g.reri.interval, r.reriCi, 1e-5, 'RERI ci');
  const h = A.reri({ estimates: r.estimates, covariance: r.covariance });
  near(h.reri.estimate, r.reri, 1e-12, 'RERI est'); nearAll(h.reri.interval, r.reriCi, 1e-6, 'RERI ci est');
  near(h.ap.estimate, r.ap, 1e-12, 'AP'); nearAll(h.ap.interval, r.apCi, 1e-6, 'AP ci');
  near(h.synergy.estimate, r.s, 1e-12, 'S'); nearAll(h.synergy.interval, r.sCi, 1e-6, 'S ci');
  assert.equal(A.reri({ outcome: [0, 1, 0, 1], a: [0, 0, 1, 1], b: [0, 1, 0, 2] }).reason, 'exposure_not_0_or_1');
  assert.equal(A.reri({ estimates: { a: 1, b: 1, ab: 0 }, covariance: [[1, 2, 0], [0, 1, 0], [0, 0, 1]] }).reason, 'bad_covariance');
});

test('batch 3 fix round: falling counts, large covariates, overflow and size caps (reviews, round 1)', () => {
  const f = A.cell_counts({ counts: { t1: 0, n1: 4e5, t2: 24, n2: 2e5 }, passages: [{ seeded: 5e5, harvested: 4e5 }] });
  assert.equal(f.doublingTime.doublingTime, null); assert.equal(f.doublingTime.reason, 'not_growing');
  assert.equal(f.populationDoublings[0].flag, 'fewer_cells_than_seeded');
  const r = REF.reri, g = A.reri({ outcome: r.outcome, a: r.a, b: r.b, covariates: { age: r.age.map(v => v / 1000) } });
  assert.equal(g.ok, true); near(g.reri.estimate, r.reri, 1e-6, 'RERI with a covariate in other units'); near(g.coefficients[4], r.coef[4] * 1000, 1e-5, 'scaled back');
  assert.equal(A.cell_counts({ counts: { t1: -1e308, t2: 1e308, n1: 1, n2: 2 } }).reason, 'bad_counts');
  assert.equal(A.cell_counts({ seed: { cellsWanted: 1e74, cellsPerMl: 1e-300 } }).reason, 'value_out_of_range');
  assert.equal(A.reri({ estimates: { a: 49, b: 49, ab: 49 }, covariance: [[1e9, 0, 0], [0, 1e9, 0], [0, 0, 1e9]] }).reason, 'value_out_of_range');
  assert.equal(A.mpn([{ tubes: 3, positive: 3, volume: 1e30 }, { tubes: 3, positive: 1, volume: 1e-29 }]).reason, 'value_out_of_range');
  assert.equal(A.mpn(Array.from({ length: 100 }, () => ({ tubes: 1e6, positive: 5e5, volume: 1 }))).reason, 'too_many_tubes');
  assert.equal(A.box_cox({ y: Array.from({ length: 3000 }, (_, i) => i + 1), x: Object.fromEntries(Array.from({ length: 21 }, (_, k) => ['x' + k, Array.from({ length: 3000 }, (_, i) => (i * (k + 1)) % 7)])) }).reason, 'too_many_predictors');
  assert.equal(A.box_cox({ y: Array.from({ length: 100000 }, (_, i) => 1 + (i % 97)) }).ok, true); assert.equal(A.box_cox({ y: Array.from({ length: 100001 }, (_, i) => 1 + (i % 97)) }).reason, 'too_large');
});
