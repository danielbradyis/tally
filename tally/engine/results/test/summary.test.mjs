// Batch 3 (24 Nov 2026): tests from summary numbers (mean, SD, n) against R 4.3.3: the 10 cases 2.16.* of refs-batch3.json
// (a copy of tally/docs/jobs/batch3/refs-batch3.json; t.test, aov, oneway.test on the raw data, and by formula for the
// rounded cases). Then the rule that the summary route equals the raw-data route on the same data to 1e-10, every field
// the two share; the n declaration, the SEM flag, and every refusal. Run: node --test engine/results/test/summary.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../summary.mjs';
import { load as loadIndex } from '../index.mjs';

const CASES = JSON.parse(readFileSync(new URL('./refs-batch3.json', import.meta.url), 'utf8')).cases.filter(c => c.id.startsWith('2.16.'));
const REF = new Map(CASES.map(c => [c.id, c]));
const S = await load(), A = await loadIndex();
const U = { n: 'independent_units' };
const close = (got, want, what, rel = 1e-9) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
const NOTES = ['assumptions_not_checkable_from_summaries', 'rounded_summaries_limit_precision', 'n_taken_as_number_of_independent_units'];
const twoOf = a => [{ name: 'g1', mean: a.mean1, sd: a.sd1, n: a.n1 }, { name: 'g2', mean: a.mean2, sd: a.sd2, n: a.n2 }];
const manyOf = a => a.means.map((m, i) => ({ name: 'g' + (i + 1), mean: m, sd: a.sds[i], n: a.ns[i] }));
const common = r => { assert.equal(r.source, 'summary_numbers'); assert.deepEqual(r.notes, NOTES); assert.deepEqual(r.checks[0], { id: 'residual_shape', outcome: 'not_checkable_from_summaries', switchesTest: false }); assert.equal(r.counts.unit, 'independent_units_as_stated'); };

test('all 10 reference cases 2.16.* are read', () => assert.equal(CASES.length, 10));
// R's difference is group 1 minus group 2; the engine's is group 2 minus group 1 (`of` [1, 0]).
for (const c of CASES.filter(c => c.fn === 'twoGroupSummaryT')) test(`summarystudent and summarywelch, ${c.id}: t, df, p, difference, limits, SE as R`, () => {
  for (const [fn, x] of [['summarystudent', c.expect.student], ['summarywelch', c.expect.welch]]) {
    const r = S[fn](twoOf(c.args), U);
    assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, fn); assert.deepEqual(r.effect.of, [1, 0]); common(r); assert.deepEqual(r.warnings, []);
    close(r.test.value, -x.t, fn + ' t'); close(r.test.df, x.df, fn + ' df'); close(r.test.p, x.p, fn + ' p'); close(r.test.se, x.se, fn + ' se');
    close(r.effect.estimate, -x.diff, fn + ' diff'); close(r.effect.ci[0], -x.upper, fn + ' lower'); close(r.effect.ci[1], -x.lower, fn + ' upper');
    if (x.pooledSD !== undefined) close(r.pooledSd, x.pooledSD, 'pooled SD');
    assert.deepEqual(r.counts.byGroup, [c.args.n1, c.args.n2]);
  }
  if (c.id.endsWith('.sd0')) assert.equal(S.summarywelch(twoOf(c.args), U).test.df, c.args.n2 - 1, 'SD 0 in group 1: Welch df is n2 - 1 exactly');
});
for (const c of CASES.filter(c => c.fn === 'oneSampleSummaryT')) test(`summaryonesample, ${c.id}: t, df, p, mean minus the fixed value and its limits as R`, () => {
  const a = c.args, e = c.expect, r = S.summaryonesample([{ name: 'x', mean: a.mean, sd: a.sd, n: a.n }], { ...U, value: a.mu0 });
  assert.equal(r.ok, true, r.reason); common(r);
  close(r.test.value, e.t, 't'); assert.equal(r.test.df, e.df); close(r.test.p, e.p, 'p'); close(r.test.se, e.se, 'se');
  close(r.effect.estimate, e.diff, 'diff'); close(r.effect.ci[0], e.lower, 'lower'); close(r.effect.ci[1], e.upper, 'upper');
});
for (const c of CASES.filter(c => c.fn === 'anovaSummary')) test(`summaryanova and summarywelchanova, ${c.id}: F, df, p, sums of squares as R`, () => {
  const e = c.expect, g = manyOf(c.args), r = S.summaryanova(g, U);
  assert.equal(r.ok, true, r.reason); common(r);
  close(r.test.value, e.anova.F, 'F'); assert.deepEqual(r.test.df, [e.anova.df1, e.anova.df2]); close(r.test.p, e.anova.p, 'p');
  close(r.ss.between, e.anova.ssBetween, 'SS between'); close(r.ss.within, e.anova.ssWithin, 'SS within');
  if (e.anova.grandMean !== undefined) close(r.grandMean, e.anova.grandMean, 'grand mean');
  const w = S.summarywelchanova(g, U);
  if (e.welch.F === null) {   // R: NaN. The engine refuses with the reason, and the classic ANOVA says its sensitivity has no answer.
    assert.equal(w.ok, false); assert.equal(w.reason, 'a_group_has_no_spread'); assert.ok(!JSON.stringify(w).includes('NaN'));
    assert.deepEqual(r.sensitivity, { id: 'welch_anova', basis: 'unequal_spread', result: null, reason: 'a_group_has_no_spread' });
    return;
  }
  assert.equal(w.ok, true, w.reason); common(w);
  close(w.test.value, e.welch.F, 'Welch F'); assert.equal(w.test.df[0], e.welch.df1); close(w.test.df[1], e.welch.df2, 'Welch df2'); close(w.test.p, e.welch.p, 'Welch p');
  assert.deepEqual(r.sensitivity.result.test, w.test);
});
test('2.16.twoGroup.rounded2dp: summaries rounded to 2 decimals give another answer than the raw data (R on the raw data: third figure), and the result says so', () => {
  const c = REF.get('2.16.twoGroup.rounded2dp'), r = S.summarywelch(twoOf(c.args), U);
  assert.ok(r.notes.includes('rounded_summaries_limit_precision'));
  const raw = A.welch([{ name: 'g1', values: c.rawdata.x1 }, { name: 'g2', values: c.rawdata.x2 }]);
  const d = Math.abs(r.test.value - raw.test.value) / Math.abs(raw.test.value);
  assert.ok(d > 1e-6 && d < 0.01, `relative difference in t ${d}`);
});

// ---- the summary route equals the raw-data route on the same data
const mean = v => v.reduce((s, x) => s + x, 0) / v.length, sd = v => { const m = mean(v); return Math.sqrt(v.reduce((s, x) => s + (x - m) * (x - m), 0) / (v.length - 1)); };
const sumOf = (values, i) => ({ name: 'g' + (i + 1), mean: mean(values), sd: sd(values), n: values.length });
// every number the two results share, at 1e-10
function same(a, b, path, skip = []) {
  if (skip.some(s => path.endsWith(s))) return;
  if (typeof a === 'number' && typeof b === 'number') { if (Number.isNaN(a) && Number.isNaN(b)) return; assert.ok(Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(a), Math.abs(b)), `${path}: summary ${a}, raw ${b}`); return; }
  if (Array.isArray(a) && Array.isArray(b)) { assert.equal(a.length, b.length, path); a.forEach((x, i) => same(x, b[i], path + '[' + i + ']', skip)); return; }
  if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of Object.keys(a)) if (k in b) same(a[k], b[k], path + '.' + k, skip); return; }
  if (typeof a === typeof b && typeof a !== 'object') assert.equal(a, b, path);
}
const SHOWN = ['.shown', '.pHolmShown', '.analysis', '.sensitivity', '.checks', '.counts', '.groups'];   // text of P (2 figures) may tip at the last place; the others differ by design
for (const id of ['2.16.twoGroup.1', '2.16.twoGroup.n2', '2.16.twoGroup.sd0', '2.16.twoGroup.rounded2dp']) test(`summary = raw-data route to 1e-10, two groups, ${id}: effect, Hedges g, test`, () => {
  const d = REF.get(id).rawdata, raw = [{ name: 'g1', values: d.x1 }, { name: 'g2', values: d.x2 }], g = [d.x1, d.x2].map(sumOf);
  for (const [sf, rf] of [['summarystudent', 'student'], ['summarywelch', 'welch']]) {
    const s = S[sf](g, U), r = A[rf](raw);
    assert.equal(s.ok, true); assert.equal(r.ok, true);
    for (const k of ['effect', 'standardised', 'test', 'resultClass']) { assert.ok(k in s && k in r, k); same(s[k], r[k], sf + '.' + k, SHOWN); }
    assert.deepEqual(Object.keys(s.effect), Object.keys(r.effect)); assert.deepEqual(Object.keys(s.test), Object.keys(r.test)); assert.deepEqual(Object.keys(s.standardised), Object.keys(r.standardised));
    s.groups.forEach((x, i) => { close(x.mean, r.groups[i].mean, 'mean', 1e-12); close(x.sd, r.groups[i].sd, 'sd', 1e-12); assert.equal(x.n, r.groups[i].n); });
  }
  const s = S.summarystudent(g, U), r = A.student(raw);
  same(s.sensitivity.result, r.sensitivity.result, 'student.sensitivity', ['.shown']); assert.equal(s.sensitivity.sameClass, r.sensitivity.sameClass);
});
for (const id of ['2.16.oneSample.1', '2.16.oneSample.n2']) test(`summary = raw-data route to 1e-10, one sample, ${id}`, () => {
  const c = REF.get(id), s = S.summaryonesample([sumOf(c.rawdata.x, 0)], { ...U, value: c.args.mu0 }), r = A.onesample([{ name: 'x', values: c.rawdata.x }], { value: c.args.mu0 });
  for (const k of ['effect', 'standardised', 'test', 'resultClass']) same(s[k], r[k], k, SHOWN);
  assert.deepEqual(Object.keys(s.effect), Object.keys(r.effect)); assert.deepEqual(Object.keys(s.test), Object.keys(r.test)); assert.deepEqual(Object.keys(s.standardised), Object.keys(r.standardised));
});
for (const id of ['2.16.anova.1', '2.16.anova.n2', '2.16.anova.sd0', '2.16.anova.rounded2dp']) test(`summary = raw-data route to 1e-10, ANOVA and Welch ANOVA, ${id}: F test, eta squared, every pair`, () => {
  const d = REF.get(id).rawdata, raw = d.map((values, i) => ({ name: 'g' + (i + 1), values })), g = d.map(sumOf);
  const s = S.summaryanova(g, U), r = A.anova(raw);
  for (const k of ['test', 'effect', 'variance', 'leftOut']) { assert.ok(k in s && k in r, k); same(s[k], r[k], 'anova.' + k, SHOWN); }
  assert.equal(s.effect.pairs.length, r.effect.pairs.length); assert.deepEqual(Object.keys(s.effect.pairs[0]), Object.keys(r.effect.pairs[0])); assert.deepEqual(Object.keys(s.test), Object.keys(r.test));
  const sw = S.summarywelchanova(g, U), rw = A.welchanova(raw);
  assert.equal(sw.ok, rw.ok);
  if (!rw.ok) { assert.equal(sw.reason, rw.reason); return; }
  for (const k of ['test', 'effect', 'leftOut']) same(sw[k], rw[k], 'welchanova.' + k, SHOWN);
  assert.equal(sw.effect.pairs.length, rw.effect.pairs.length); assert.deepEqual(Object.keys(sw.effect.pairs[0]), Object.keys(rw.effect.pairs[0]));
  const sc = S.summarywelchanova(g, { ...U, control: 1 }), rc = A.welchanova(raw, { control: 1 });
  same(sc.effect, rc.effect, 'welchanova control.effect', SHOWN); assert.equal(sc.effect.pairs.length, g.length - 1);
});

// ---- rules that always hold
test('order of the groups: swapping two groups flips the sign of t and the difference and keeps P; ANOVA F does not depend on the order', () => {
  const a = REF.get('2.16.twoGroup.1').args, g = twoOf(a);
  for (const fn of ['summarystudent', 'summarywelch']) { const r = S[fn](g, U), s = S[fn]([g[1], g[0]], U); close(s.test.value, -r.test.value, 't', 1e-12); close(s.test.p, r.test.p, 'p', 1e-12); close(s.effect.ci[0], -r.effect.ci[1], 'ci', 1e-12); }
  const m = manyOf(REF.get('2.16.anova.1').args);
  for (const fn of ['summaryanova', 'summarywelchanova']) close(S[fn]([m[2], m[0], m[3], m[1]], U).test.value, S[fn](m, U).test.value, fn + ' F', 1e-12);
});
test('units of measurement: multiplying every mean and SD by a constant, or adding a constant to every mean, leaves t, F and P unchanged', () => {
  const g = twoOf(REF.get('2.16.twoGroup.1').args), m = manyOf(REF.get('2.16.anova.1').args), f = x => ({ ...x, mean: x.mean * 1000 + 37, sd: x.sd * 1000 });
  for (const fn of ['summarystudent', 'summarywelch']) { close(S[fn](g.map(f), U).test.value, S[fn](g, U).test.value, fn, 1e-10); close(S[fn](g.map(f), U).test.p, S[fn](g, U).test.p, fn, 1e-9); }
  for (const fn of ['summaryanova', 'summarywelchanova']) close(S[fn](m.map(f), U).test.value, S[fn](m, U).test.value, fn, 1e-10);
});

// ---- n and the SEM
test('n must be stated as the number of independent units: without the statement every summary test is refused', () => {
  const g = twoOf(REF.get('2.16.twoGroup.1').args), m = manyOf(REF.get('2.16.anova.1').args);
  for (const o of [undefined, {}, { n: 'measurements' }, { n: true }, null]) {
    for (const fn of ['summarystudent', 'summarywelch']) { const r = S[fn](g, o === null ? undefined : o); assert.equal(r.ok, false); assert.equal(r.reason, 'n_not_stated_as_independent_units'); }
    for (const fn of ['summaryanova', 'summarywelchanova']) assert.equal(S[fn](m, o === null ? undefined : o).reason, 'n_not_stated_as_independent_units');
    assert.equal(S.summaryonesample([g[0]], { ...(o || {}), value: 3 }).reason, 'n_not_stated_as_independent_units');
  }
});
test('nested data: 40 larvae in 4 cages a group. With n = cages (the unit) the test has 6 df; the same means and SDs entered with n = larvae would have 78 df and a far smaller P, which is why n is the caller\'s statement of the unit', () => {
  const cages = S.summarystudent([{ name: 'a', mean: 10, sd: 2, n: 4 }, { name: 'b', mean: 13, sd: 2, n: 4 }], U), larvae = S.summarystudent([{ name: 'a', mean: 10, sd: 2, n: 40 }, { name: 'b', mean: 13, sd: 2, n: 40 }], U);
  assert.equal(cages.test.df, 6); assert.equal(cages.counts.total, 8); assert.equal(cages.counts.unit, 'independent_units_as_stated'); assert.ok(cages.notes.includes('n_taken_as_number_of_independent_units'));
  assert.ok(cages.test.p > 0.05 && larvae.test.p < 1e-6);
});
test('SEM: converted to SD only when the caller says so (field sem, or options.spread sem), with a warning; never guessed', () => {
  const a = REF.get('2.16.twoGroup.1').args, sd = twoOf(a), ref = S.summarywelch(sd, U);
  const semField = sd.map(g => ({ name: g.name, mean: g.mean, sem: g.sd / Math.sqrt(g.n), n: g.n })), semOpt = sd.map(g => ({ ...g, sd: g.sd / Math.sqrt(g.n) }));
  for (const r of [S.summarywelch(semField, U), S.summarywelch(semOpt, { ...U, spread: 'sem' })]) {
    assert.equal(r.ok, true); assert.deepEqual(r.warnings, ['spread_given_as_sem_converted_to_sd']);
    close(r.test.value, ref.test.value, 't', 1e-12); close(r.test.p, ref.test.p, 'p', 1e-12); close(r.groups[0].sd, a.sd1, 'sd', 1e-12); close(r.groups[0].sem, a.sd1 / Math.sqrt(a.n1), 'sem', 1e-12);
  }
  assert.deepEqual(ref.warnings, []);
  // the same numbers read as SDs (nothing said): a different, far larger t, and no warning: the engine does not guess
  const asSd = S.summarywelch(semOpt, U); assert.deepEqual(asSd.warnings, []); assert.ok(Math.abs(asSd.test.value) > 3 * Math.abs(ref.test.value));
  assert.equal(S.summarywelch([{ ...sd[0], sem: 1 }, sd[1]], U).reason, 'sd_and_sem_both_given');
  assert.equal(S.summarywelch(sd, { ...U, spread: 'se' }).reason, 'bad_spread_kind');
  const one = S.summaryonesample([{ mean: 5, sem: 0.5, n: 16 }], { ...U, value: 4 }); close(one.test.value, 2, 't', 1e-12); assert.deepEqual(one.warnings, ['spread_given_as_sem_converted_to_sd']);
});

// ---- refusals: a reason code, never a throw, never NaN
test('refusals', () => {
  const g = twoOf(REF.get('2.16.twoGroup.1').args), m = manyOf(REF.get('2.16.anova.1').args);
  const bad = (r, reason) => { assert.equal(r.ok, false, reason); assert.equal(r.reason, reason); assert.ok(!JSON.stringify(r).includes('NaN') && !JSON.stringify(r).includes('null,')); };
  const withG = (patch, i = 0) => g.map((x, j) => (j === i ? { ...x, ...patch } : x)), withM = patch => m.map((x, j) => (j === 1 ? { ...x, ...patch } : x));
  for (const fn of ['summarystudent', 'summarywelch']) {
    for (const bg of [null, undefined, 'x', [], [g[0]], [g[0], g[1], g[0]], [g[0], null], [g[0], 5]]) bad(S[fn](bg, U), 'wrong_number_of_groups');
    bad(S[fn](withG({ sd: -0.1 }), U), 'negative_sd');
    for (const n of [12.5, '12', NaN, 0, -3, Infinity, null, undefined]) bad(S[fn](withG({ n }), U), 'n_not_whole_number');
    bad(S[fn](withG({ n: 1 }), U), 'fewer_than_2_units'); bad(S[fn](withG({ n: 1 }, 1), U), 'fewer_than_2_units');
    for (const mean of [NaN, Infinity, '9', null, undefined]) bad(S[fn](withG({ mean }), U), 'values_not_numbers');
    for (const sd of [NaN, Infinity, '2']) bad(S[fn](withG({ sd }), U), 'values_not_numbers');
    bad(S[fn](withG({ sd: undefined }), U), 'no_spread_given');
    bad(S[fn](g.map(x => ({ ...x, sd: 0 })), U), 'no_spread');
  }
  for (const fn of ['summaryanova', 'summarywelchanova']) {
    bad(S[fn](g, U), 'wrong_number_of_groups'); bad(S[fn](null, U), 'wrong_number_of_groups');
    bad(S[fn](withM({ sd: -1 }), U), 'negative_sd'); bad(S[fn](withM({ n: 4.2 }), U), 'n_not_whole_number'); bad(S[fn](withM({ n: 1 }), U), 'fewer_than_2_units');
    bad(S[fn](withM({ mean: NaN }), U), 'values_not_numbers');
  }
  bad(S.summaryanova(m.map(x => ({ ...x, sd: 0 })), U), 'no_spread');
  bad(S.summarywelchanova(withM({ sd: 0 }), U), 'a_group_has_no_spread');
  for (const control of [-1, 4, 1.5, 'a']) bad(S.summarywelchanova(m, { ...U, control }), 'bad_control');
  bad(S.summaryonesample([g[0]], U), 'no_fixed_value'); bad(S.summaryonesample([g[0]], { ...U, value: NaN }), 'no_fixed_value');
  bad(S.summaryonesample(g, { ...U, value: 1 }), 'wrong_number_of_groups'); bad(S.summaryonesample([{ ...g[0], sd: 0 }], { ...U, value: 1 }), 'no_spread');
  bad(S.summaryonesample([{ ...g[0], n: 1 }], { ...U, value: 1 }), 'fewer_than_2_units');
});
test('SD 0 in one group: Student and Welch t and the classic ANOVA answer with numbers only (no NaN anywhere)', () => {
  const walk = (v, path) => { if (typeof v === 'number') assert.ok(!Number.isNaN(v), path); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, path + '.' + k); };
  const c = REF.get('2.16.twoGroup.sd0').args; walk(S.summarystudent(twoOf(c), U), 'student'); walk(S.summarywelch(twoOf(c), U), 'welch');
  assert.equal(S.summarystudent(twoOf(c), U).checks[1].value, null);
  walk(S.summaryanova(manyOf(REF.get('2.16.anova.sd0').args), U), 'anova');
  walk(S.summaryonesample([{ mean: 3, sd: 1, n: 2 }], { ...U, value: 1 }), 'one sample n 2');
});
