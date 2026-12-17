// The batch 3 ids at the front door (index.mjs): poissonrate, rateratio, summarystudent, summarywelch, summaryonesample,
// summaryanova, summarywelchanova, auc, fleiss, krippendorff, parallelline, sloperatio. The numbers are tested against R
// in poisson.test.mjs, summary.test.mjs, auc.test.mjs, agreement.test.mjs and ../../lm/test/assay.test.mjs; here the
// wiring: every id and spelling registered, every one of the 39 reference cases of refs-batch3.json reached through
// load(), and refusals in the engine's usual shape. Run: node --test engine/results/test/batch3.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';

const CASES = JSON.parse(readFileSync(new URL('./refs-batch3.json', import.meta.url), 'utf8')).cases;
const A = await load();
const U = { n: 'independent_units' };
const tolOf = c => c.tol.rel;
const near = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-9 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
const raters = sheet => sheet[0].map((_, j) => ({ name: 'rater ' + (j + 1), values: sheet.map(r => r[j]) }));
const PARTS = { poissonrate: 'basic', rateratio: 'basic', summarystudent: 'summary', summarywelch: 'summary', summaryonesample: 'summary', summaryanova: 'summary', summarywelchanova: 'summary',
  auc: 'auc', fleiss: 'assoc', krippendorff: 'assoc', parallelline: 'fits', sloperatio: 'fits' };

test('the twelve ids are registered, with their other spellings, and every part loaded', () => {
  for (const [id, part] of Object.entries(PARTS)) { assert.equal(META[id].part, part, id); assert.equal(typeof A[id], 'function', id); }
  for (const [alias, id] of Object.entries({ poisson_rate: 'poissonrate', incidence_rate: 'poissonrate', poisson_count: 'poissonrate', rate_ratio: 'rateratio', summary_student: 'summarystudent', summary_welch: 'summarywelch',
    summary_onesample: 'summaryonesample', summary_anova: 'summaryanova', summary_welch_anova: 'summarywelchanova', auc_per_subject: 'auc', fleiss_kappa: 'fleiss', krippendorff_alpha: 'krippendorff',
    parallel_line: 'parallelline', slope_ratio: 'sloperatio' })) { assert.equal(ALIASES[alias], id); assert.strictEqual(A[alias], A[id]); }
  assert.deepEqual(A.unavailable, []);
});

// one line per reference function: how the case's args become a front-door call, and which numbers are compared
const ROUTES = {
  incidenceRate: c => { const r = A.poissonrate({ events: c.args.events, time: c.args.personTime }, { level: c.args.conf }); return [r, [[r.rate.estimate, c.expect.rate], [r.rate.ci[0], c.expect.lower], [r.rate.ci[1], c.expect.upper]]]; },
  rateRatio: c => { const a = c.args, r = A.rateratio({ events: [a.events1, a.events2], time: [a.personTime1, a.personTime2] }, { level: a.conf }); return [r, [[r.effect.estimate, c.expect.rateRatio], [r.effect.ci[0], c.expect.lower], [r.effect.ci[1], c.expect.upper], [r.test.pMinlike, c.expect.p]]]; },
  twoGroupSummaryT: c => { const a = c.args, g = [{ name: 'g1', mean: a.mean1, sd: a.sd1, n: a.n1 }, { name: 'g2', mean: a.mean2, sd: a.sd2, n: a.n2 }], s = A.summarystudent(g, U), w = A.summarywelch(g, U);
    assert.equal(w.ok, true, w.reason);
    return [s, [[s.test.value, -c.expect.student.t], [s.test.p, c.expect.student.p], [s.effect.ci[0], -c.expect.student.upper], [w.test.value, -c.expect.welch.t], [w.test.df, c.expect.welch.df], [w.test.p, c.expect.welch.p], [w.effect.ci[1], -c.expect.welch.lower]]]; },
  oneSampleSummaryT: c => { const a = c.args, r = A.summaryonesample([{ name: 'x', mean: a.mean, sd: a.sd, n: a.n }], { ...U, value: a.mu0 }); return [r, [[r.test.value, c.expect.t], [r.test.p, c.expect.p], [r.effect.ci[0], c.expect.lower], [r.effect.ci[1], c.expect.upper]]]; },
  anovaSummary: c => { const g = c.args.means.map((m, i) => ({ name: 'g' + (i + 1), mean: m, sd: c.args.sds[i], n: c.args.ns[i] })), r = A.summaryanova(g, U), w = A.summarywelchanova(g, U);
    if (c.expect.welch.F === null) { assert.equal(w.ok, false); assert.equal(w.analysis, 'summarywelchanova'); assert.equal(w.reason, 'a_group_has_no_spread'); return [r, [[r.test.value, c.expect.anova.F], [r.test.p, c.expect.anova.p]]]; }
    return [r, [[r.test.value, c.expect.anova.F], [r.test.p, c.expect.anova.p], [w.test.value, c.expect.welch.F], [w.test.df[1], c.expect.welch.df2], [w.test.p, c.expect.welch.p]]]; },
  aucPerSubject: c => { const o = { response: 'value', time: 'time', subject: 'subject', group: 'group' }, r = A.auc(c.args, o), i = A.auc(c.args, { ...o, measure: 'incremental' });
    return [r, [[r.test.value, -c.expect.welchAuc.t], [r.test.df, c.expect.welchAuc.df], [r.test.p, c.expect.welchAuc.p], [r.groups[0].auc.mean, c.expect.group1.auc.mean], [r.groups[1].auc.sd, c.expect.group2.auc.sd], [i.test.p, c.expect.welchIncremental.p], [i.effect.estimate, -c.expect.welchIncremental.diff]]]; },
  fleissKappa: c => { const r = A.fleiss(raters(c.args.ratings)); assert.equal(r.counts.units, c.expect.subjectsUsed); return [r, [[r.effect.estimate, c.expect.kappa], [r.test.value, c.expect.z], [r.test.se0, c.expect.se], [r.categories[0].kappa, c.expect.kappaByCategory[0]]]]; },
  krippendorffAlpha: c => { const g = raters(c.args.ratings), r = A.krippendorff(g); assert.equal(r.counts.units, c.expect.unitsUsed);
    return [r, ['nominal', 'ordinal', 'interval', 'ratio'].map(level => [A.krippendorff(g, { level }).effect.estimate, c.expect[level].alpha])]; },
  parallelLineAssay: c => { const r = A.parallelline(c.args, { standard: 'S' }); return [r, [[r.effect.estimate, c.expect.potencyRatio], [r.effect.ci[0], c.expect.potencyLimits[0]], [r.effect.ci[1], c.expect.potencyLimits[1]], [r.anova.nonParallelism.p, c.expect.p.nonParallelism], [r.anova.nonLinearity.F, c.expect.F.nonLinearity]]]; },
  slopeRatioAssay: c => { const r = A.sloperatio(c.args, { standard: 'S' }); return [r, [[r.effect.estimate, c.expect.potencyRatio], [r.effect.ci[0], c.expect.fiellerLimits[0]], [r.effect.ci[1], c.expect.fiellerLimits[1]], [r.tests.intersection.p, c.expect.p.intersection]]]; },
};
test('all 39 reference cases are reached through load(), each by a route', () => { assert.equal(CASES.length, 39); for (const c of CASES) assert.ok(ROUTES[c.fn], c.fn); });
for (const c of CASES) test(`front door, ${c.id}`, () => {
  const [r, pairs] = ROUTES[c.fn](c);
  assert.equal(r.ok, true, r.reason); assert.equal(typeof r.analysis, 'string');
  assert.ok(pairs.length >= 2);
  pairs.forEach(([got, want], i) => near(got, want, Math.max(tolOf(c), 1e-9), `${c.id} number ${i + 1}`));
});
test('assays at the front door: validity flags travel with the numbers; the effect names the direction', () => {
  const bad = A.parallelline(CASES.find(c => c.id === '10.16.parallel.nonparallel').args, { standard: 'S' });
  assert.equal(bad.ok, true); assert.equal(bad.valid, false); assert.equal(bad.validity.parallelism, 'failed'); assert.deepEqual(bad.warnings, ['non_parallelism_significant']); assert.ok(bad.effect.ci.every(Number.isFinite));
  assert.deepEqual(bad.effect.of, ['test', 'standard']); assert.equal(bad.direction.above1, 'test_preparation_stronger'); assert.equal(bad.design, 'completely_randomised_each_row_one_independent_unit'); assert.equal(bad.counts.total, 24);
  const ni = A.sloperatio(CASES.find(c => c.id === '10.16.slopeRatio.nonintersect').args, { standard: 'S' });
  assert.equal(ni.ok, true); assert.equal(ni.valid, false); assert.equal(ni.validity.intersection, 'failed');
  // Fieller's g >= 1: no limits, the reason given, the estimate kept
  const flat = A.parallelline({ prep: ['S', 'S', 'S', 'S', 'S', 'S', 'T', 'T', 'T', 'T', 'T', 'T'], dose: [1, 1, 2, 2, 4, 4, 1, 1, 2, 2, 4, 4], response: [5, 7, 6.5, 4.8, 5.2, 7.1, 6, 4.5, 7.3, 5.1, 5.6, 6.9] }, { standard: 'S' });
  assert.equal(flat.ok, true); assert.equal(flat.effect.ci, null); assert.equal(flat.effect.ciReason, 'slope_not_distinguishable_from_zero'); assert.ok(flat.fieller.g >= 1); assert.ok(Number.isFinite(flat.effect.estimate)); assert.equal(flat.valid, false);
});
test('refusals at the front door: the usual shape { ok: false, analysis, reason }, a reason code in snake case, no NaN, no throw', () => {
  const pl = CASES.find(c => c.id === '10.16.parallel.1').args, au = CASES.find(c => c.id === '7.2.auc.1').args;
  const calls = [
    ['poissonrate', [{ events: -1 }], 'bad_counts'], ['poissonrate', [{ events: 3, time: 0 }], 'bad_time'], ['rateratio', [{ events: [0, 0], time: [1, 1] }], 'no_events'], ['rateratio', [{ events: [1, 2], time: [1, 1] }, { level: 2 }], 'bad_level'],
    ['summarywelch', [[{ mean: 1, sd: 1, n: 5 }, { mean: 2, sd: 1, n: 5 }]], 'n_not_stated_as_independent_units'], ['summarystudent', [[{ mean: 1, sd: -1, n: 5 }, { mean: 2, sd: 1, n: 5 }], U], 'negative_sd'],
    ['summarywelch', [[{ mean: 1, sd: 1, n: 5.5 }, { mean: 2, sd: 1, n: 5 }], U], 'n_not_whole_number'], ['summaryanova', [[{ mean: 1, sd: 1, n: 1 }, { mean: 2, sd: 1, n: 5 }, { mean: 2, sd: 1, n: 5 }], U], 'fewer_than_2_units'],
    ['summarywelchanova', [[{ mean: 1, sd: 0, n: 4 }, { mean: 2, sd: 1, n: 5 }, { mean: 2, sd: 1, n: 5 }], U], 'a_group_has_no_spread'], ['summaryonesample', [[{ mean: 1, sd: 1, n: 4 }], U], 'no_fixed_value'],
    ['auc', [{ ...au, time: au.time.map((t, i) => (i === 1 ? 0 : t)) }, { response: 'value', time: 'time', subject: 'subject', group: 'group' }], 'duplicate_times_in_subject'], ['auc', [au, {}], 'bad_columns'],
    ['fleiss', [[{ name: 'a', values: [1, 1, 1] }, { name: 'b', values: [1, 1, 1] }]], 'one_category_used'], ['krippendorff', [[{ name: 'a', values: [1, 2, 1] }, { name: 'b', values: [1, 2, 2] }], { level: 'x' }], 'bad_level'],
    ['parallelline', [pl], 'no_standard_named'], ['parallelline', [{ ...pl, dose: pl.dose.map(() => 0) }, { standard: 'S' }], 'non_positive_dose'], ['parallelline', [null, { standard: 'S' }], 'columns_missing'],
    ['parallelline', [{ ...pl, prep: pl.prep.map((p, i) => (i < 4 ? 'U' : p)) }, { standard: 'S' }], 'needs_two_preparations'], ['sloperatio', [{ prep: ['S', 'S', 'T', 'T'], dose: [1, 2, 1, 2], response: [1, 2, 2, 4] }, { standard: 'S' }], 'no_replicates'],
    ['sloperatio', [pl, { standard: 'Q' }], 'standard_not_in_data'], ['sloperatio', [{ ...pl, dose: pl.dose.map((d, i) => (pl.prep[i] === 'T' ? 1 : d)) }, { standard: 'S' }], 'fewer_than_two_doses_in_a_preparation'], ['sloperatio', [{ ...pl, response: pl.response.map((v, i) => (i ? v : null)) }, { standard: 'S' }], 'missing_values'],
  ];
  for (const [id, args, reason] of calls) {
    const r = A[id](...args);
    assert.equal(r.ok, false, `${id} ${reason}`); assert.equal(r.reason, reason, id); assert.equal(typeof r.analysis, 'string', id); assert.match(r.reason, /^[a-z0-9_]+$/); assert.ok(!JSON.stringify(r).includes('NaN'), id);
  }
});
