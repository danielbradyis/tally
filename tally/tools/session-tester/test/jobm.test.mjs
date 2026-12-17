// Job M of the session tester (12 November 2026): audit items 13, 17, 18, 19 and 20. Every number against SciPy,
// statsmodels or an independent NumPy simulation (fixtures/jobm-refs.json, from make_jobm_refs.py).
// Run from tally/: node --test tools/session-tester/test/jobm.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const { C, N, D, PW, SC } = load();
const refs = JSON.parse(readFileSync(resolve(import.meta.dirname, 'fixtures', 'jobm-refs.json'), 'utf8'));
const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' };
const facts = extra => Object.assign({ differs: 'yes', cross: 'one', amounts: 'one', when: 'end', words: W, kind: 'number', holders: { shared: false }, blocks: [], tied: [] }, extra);
const within = (got, want, se, k = 3) => assert.ok(Math.abs(got - want) <= k * se, `got ${got}, reference ${want}, allowed ${(k * se).toFixed(4)}`);
const earlierA = o => id => o[id];

test('audit 17: the upper 80% limit of an SD against SciPy chi-square', () => {
  for (const [k, f] of Object.entries(refs.ucl)) assert.ok(Math.abs(Math.sqrt(k / N.chi2Inv(0.2, Number(k))) - f) < 1e-9, `k ${k}`);
});

test('audit 17: the spread plan (own data: the limit; a paper: the larger of the limit and 1.5 times; no n: 0.75 and 1.5)', () => {
  const own = N.resolve('number', {}, earlierA({ o_earlier: { id: 'have' }, s_e_mean: { v: '30' }, s_e_pm: { v: '4' }, s_e_pmkind: { id: 'sd' }, s_e_n: { v: '10' }, r_smallest: { v: '2' } }));
  const p1 = N.spreadPlan(own); assert.ok(Math.abs(p1.lead - 4 * refs.ucl['9']) < 1e-9 && p1.centre === 4 && !p1.range);
  const paper = N.resolve('number', {}, earlierA({ o_earlier: { id: 'paper' }, s_e_mean: { v: '30' }, s_e_pm: { v: '4' }, s_e_pmkind: { id: 'sd' }, s_e_n: { v: '10' }, r_smallest: { v: '2' } }));
  assert.equal(N.spreadPlan(paper).lead, 6); // 1.5 x 4 is above 1.29 x 4
  const big = N.resolve('number', {}, earlierA({ o_earlier: { id: 'paper' }, s_e_mean: { v: '30' }, s_e_pm: { v: '4' }, s_e_pmkind: { id: 'sd' }, s_e_n: { v: '4' }, r_smallest: { v: '2' } }));
  assert.ok(Math.abs(N.spreadPlan(big).lead - 4 * refs.ucl['3']) < 1e-9); // 1.73 x 4 is above 1.5 x 4
  const range = N.resolve('number', {}, earlierA({ o_earlier: { id: 'no' }, s_low: { v: '20' }, s_high: { v: '40' }, r_smallest: { v: '2' } }));
  assert.deepEqual([...N.spreadPlan(range).range], [3.75, 7.5]);
  const typed = N.resolve('number', { pm: '4', typical: '30', smallest: '2' }, earlierA({ o_earlier: { id: 'have' }, s_e_pm: { v: '9' }, s_e_pmkind: { id: 'sd' }, s_e_n: { v: '10' }, r_smallest: { v: '2' } }));
  assert.ok(!typed.sdInfo && N.spreadPlan(typed).range, 'a ± typed on the numbers screen has no n: 0.75 and 1.5 times');
});

test('audit 17: an unmarked ± is read as SE and said so, with the SD reading as a figure; with no n it is said, not dropped', () => {
  const r = N.resolve('number', {}, earlierA({ o_earlier: { id: 'paper' }, s_e_mean: { v: '30' }, s_e_pm: { v: '2' }, s_e_pmkind: { id: 'none' }, s_e_n: { v: '10' }, r_smallest: { v: '2' } }));
  assert.ok(Math.abs(r.used.sd - 2 * Math.sqrt(10)) < 1e-12 && r.sdInfo.unmarked && r.sdInfo.alt === 2);
  assert.ok(r.notes.some(t => /was not marked, so Tally read it as a standard error/.test(t)));
  assert.ok(Math.abs(N.spreadPlan(r).alt - 2 * N.spreadPlan(r).lead / r.used.sd) < 1e-12);
  const ns = N.resolve('number', {}, earlierA({ o_earlier: { id: 'paper' }, s_e_mean: { v: '30' }, s_e_pm: { v: '2' }, s_e_pmkind: { id: 'ns' }, s_e_n: { v: '10' }, r_smallest: { v: '2' } }));
  assert.ok(ns.sdInfo.unmarked, '"not sure" is read as unmarked');
  const hint = N.resolve('number', {}, earlierA({ o_earlier: { id: 'paper' }, s_e_mean: { v: '3' }, s_e_pm: { v: '2' }, s_e_pmkind: { id: 'none' }, s_e_n: { v: '10' }, r_smallest: { v: '2' } }));
  assert.ok(hint.notes.some(t => /may be an SD rather than an SE/.test(t)), 'the soft hint when the SE reading exceeds the typical value');
  assert.ok(!r.notes.some(t => /may be an SD/.test(t)));
  const noN = N.resolve('number', {}, earlierA({ o_earlier: { id: 'paper' }, s_e_mean: { v: '30' }, s_e_pm: { v: '2' }, s_e_pmkind: { id: 'se' }, r_smallest: { v: '2' } }));
  assert.ok(noN.notes.some(t => /was not used: Tally cannot work out the standard deviation from it without how many/.test(t)) && noN.illustrative);
  const marked = N.resolve('number', {}, earlierA({ o_earlier: { id: 'have' }, s_e_mean: { v: '30' }, s_e_pm: { v: '2' }, s_e_pmkind: { id: 'sd' }, s_e_n: { v: '10' }, r_smallest: { v: '2' } }));
  assert.equal(marked.notes.length, 0);
});

test('audit 13: power counts the stated direction only, so it is the one-sided test at 0.025 (statsmodels)', () => {
  const ch = C.choose(facts({}));
  for (const [i, ref] of refs.onesided.entries()) {
    const spec = { kind: 'number', sides: ['side A', 'side B'], effects: [0, 4 * ref.d], sizes: [ref.n, ref.n], typical: 50, sd: 4, digits: 4, seed: 70 + i };
    const r = PW.share(spec, spec.sides, ch, null, 4000, PW.baseSeed(spec.seed));
    within(r.power, ref.power, Math.sqrt(ref.power * (1 - ref.power) / 4000));
    // a fall when the question says a fall: the same power
    const down = PW.share(Object.assign({}, spec, { effects: [0, -4 * ref.d] }), spec.sides, ch, null, 4000, PW.baseSeed(spec.seed));
    within(down.power, ref.power, Math.sqrt(ref.power * (1 - ref.power) / 4000));
  }
  // a significant result the other way is not counted
  const d = D.make({ kind: 'number', sides: ['side A', 'side B'], effects: [0, -3], sizes: [20, 20], typical: 50, sd: 1, seed: 5 });
  const spec = { kind: 'number', sides: ['side A', 'side B'], effects: [0, 1], sizes: [20, 20], typical: 50, sd: 1, seed: 5 };
  assert.equal(PW.once(Object.assign({}, spec, { effects: [0, -3] }), spec.sides, ch, null, 5) < 0.05, true);
  assert.equal(PW.signOf({ lines: [['difference in means, side B minus side A', -2]] }, d, spec.sides), -1);
});

test('audit 20: "could fewer do" by simulation agrees with statsmodels at the upper limit', () => {
  const ch = C.choose(facts({}));
  const own = N.resolve('number', {}, earlierA({ o_earlier: { id: 'have' }, s_e_mean: { v: '30' }, s_e_pm: { v: '4' }, s_e_pmkind: { id: 'sd' }, s_e_n: { v: '10' }, r_smallest: { v: '2' } }));
  const spec = { kind: 'number', sides: ['side A', 'side B'], effects: [0, 4], sizes: [40, 40], typical: 30, sd: 4, seed: 99 };
  const r = PW.run(PW.plan({ spec, sides: spec.sides, choice: ch, analysisOk: true, sdPlan: N.spreadPlan(own), fewer: true, sims: 1000 }));
  const f = r.fewer, ref = refs.fewer.power, se = p => Math.sqrt(p * (1 - p) / f.runs);
  assert.ok(f.n != null && f.runs === 10000, JSON.stringify(f));
  within(f.power, ref[f.n], se(ref[f.n])); within(f.below, ref[f.n - 1], se(ref[f.n - 1]));
  const sm = Object.entries(ref).filter(([, p]) => p >= 0.8).map(([n]) => Number(n)).sort((a, b) => a - b)[0];
  assert.ok(Math.abs(f.n - sm) <= 1, `simulation ${f.n}, statsmodels ${sm}`);
  assert.ok(f.centrePower > f.power, 'the power at the spread itself is beside it');
  assert.ok(Math.abs(r.sd - refs.fewer.sdLead) < 1e-9 && r.sdCentre && !r.sdRange, 'every figure at the upper limit; the spread itself beside it; nothing below');
  // not asked: no search
  const r2 = PW.run(PW.plan({ spec, sides: spec.sides, choice: ch, analysisOk: true, sdPlan: N.spreadPlan(own), sims: 200 }));
  assert.equal(r2.fewer, null);
});

test('audit 20: the sexes split by their spreads (Neyman) against an independent NumPy simulation', () => {
  const ch = Object.assign(C.choose(facts({ sexQ: 'yes' })), { sexSpread: true });
  assert.equal(ch.id, 'twoway');
  const sexSd = PW.sexSdOf(1.73, true, 'female');
  const spec = { kind: 'number', sides: ['side A', 'side B'], effects: [0, 3], sizes: [20, 20], sexes: true, sexSd, typical: 30, sd: 3, digits: 4, seed: 41 };
  const r = PW.run(PW.plan({ spec, sides: spec.sides, choice: ch, f2: 'sex', analysisOk: true, sexMore: 'female', sims: 1000 }));
  const y = r.neyman, ref = refs.neyman.byM;
  assert.ok(y && y.n != null, JSON.stringify(y && y.tried));
  assert.ok(Math.abs(sexSd.female * 3 - refs.neyman.sd[0]) < 1e-9 && Math.abs(sexSd.male * 3 - refs.neyman.sd[1]) < 1e-9);
  assert.deepEqual([...y.spec.sexN], [ref[y.n].nf, ref[y.n].nm]);
  const se = p => Math.sqrt(p * (1 - p) / y.runs + p * (1 - p) / refs.neyman.runs);
  within(y.power, ref[y.n].power, se(ref[y.n].power)); within(y.below, ref[y.n - 1].power, se(ref[y.n - 1].power));
  // the data hold the split asked for: females first on each side
  const d = D.make(Object.assign({}, spec, { sizes: [y.n, y.n], sexN: y.spec.sexN }));
  const si = d.columns.indexOf('side'), xi = d.columns.indexOf('sex');
  for (const s of spec.sides) assert.equal(d.rows.filter(q => q[si] === s && q[xi] === 'female').length, y.spec.sexN[0]);
});

test('audit 18: two people measuring every one: their mean is the value, nothing else changes', () => {
  const base = { kind: 'number', sides: ['side A', 'side B'], effects: [0, 1], sizes: [10, 10], typical: 20, sd: 2, seed: 3 };
  const a = D.make(base), b = D.make(Object.assign({}, base, { raters: 2 }));
  const vi = b.columns.indexOf('value'), p1 = b.columns.indexOf('person 1'), p2 = b.columns.indexOf('person 2');
  assert.ok(p1 > 0 && p2 > 0);
  b.rows.forEach((r, i) => { assert.equal(r[vi], a.rows[i][vi]); assert.ok(Math.abs((r[p1] + r[p2]) / 2 - r[vi]) < 1e-9); });
  const s = D.make({ kind: 'score', sides: ['side A', 'side B'], effects: [0, 1], sizes: [15, 15], typical: 3, sd: 1, lowest: 1, highest: 5, seed: 4, raters: 2 });
  const si = s.columns.indexOf('value'), q1 = s.columns.indexOf('person 1'), q2 = s.columns.indexOf('person 2');
  s.rows.forEach(r => { assert.ok(r[q1] >= 1 && r[q1] <= 5 && r[q2] >= 1 && r[q2] <= 5 && Number.isInteger(r[q1])); assert.ok(Math.abs((r[q1] + r[q2]) / 2 - r[si]) < 1e-9); });
});

test('audit 18: the measuring cautions and the order tied to the side', () => {
  const m = SC.measuring({ who: 'all', morder: 'own', mtime: 'several', prepWho: 'turns', lot: 'week', kind: 'number', given: 'the diet' }, W);
  assert.equal(m.cautions.length, 5); assert.ok(/ICC\(A,k\)/.test(m.cautions[0]) && /Lazic/.test(m.cautions[4]) && !m.tiedOrder);
  assert.ok(/Krippendorff's alpha with the ordinal metric/.test(SC.measuring({ who: 'all', kind: 'score' }, W).cautions[0]));
  const t = SC.measuring({ morderDone: 'set', shared: true }, W); assert.ok(t.tiedOrder && /cage by cage/.test(t.tiedLabel));
  assert.ok(!SC.measuring({ morderDone: 'set', shared: false }, W).tiedOrder);
  assert.equal(SC.measuring({ who: 'me', morder: 'tally', mtime: 'same', lot: 'once' }, W).cautions.length, 0);
  // the choice gives no test when the order is tied (as for any tie without a column)
  const ch = C.choose(facts({ holders: { shared: true, perSide: 6, per: 4 }, tied: [{ col: '', label: t.tiedLabel }] }));
  assert.ok(ch.describe && !ch.id);
});

test('audit 19: who the result applies to', () => {
  const a = SC.appliesTo({ sex: 'female', elig: ['age', 'healthy'], ageText: '8 weeks at the start', line: 'C57BL/6J', reuse: 'yes', chosen: 'all', n: 48, source: 'buy' }, W);
  assert.equal(a.sentence, 'The result will apply to the 48 female C57BL/6J mice aged 8 weeks at the start that had first been used in another study (all that are available); males are not studied, so it says nothing about them.');
  assert.ok(a.report.includes('Only healthy mice take part.') && a.report.some(t => /supplier/.test(t)) && a.report.some(t => /first been used/.test(t)));
  assert.ok(!/does not work/.test(a.sentence));
  assert.equal(SC.appliesTo({ sex: 'both', chosen: 'random' }, W).sentence, '');
  assert.ok(/from a donor recorded as male \(Y chromosome not checked\)/.test(SC.appliesTo({ donor: 'my' }, { subjects: 'cells' }).sentence));
  assert.equal(SC.appliesTo({ donor: 'both' }, { subjects: 'cells' }).sentence, '');
  assert.ok(SC.appliesTo({ chosen: 'hand' }, W).report.some(t => /may not represent/.test(t)));
});

test('audit 20: the screen figure (holders with a start value) against SciPy and against the simulation it stands for', () => {
  // the screen's formula is checked in the walk mice-m (its text must give refs.screen in tenths); here the same
  // design goes through the simulation of file 2: the two agree within the error and the noncentral t approximation
  const ch = C.choose(facts({ when: 'startend', holders: { shared: true, perSide: 6, per: 4 } }));
  assert.ok(ch.summary && ch.start, ch.label);
  const spec = { kind: 'number', sides: ['side A', 'side B'], effects: [0, 2], holders: [6, 6], per: 4, start: true, typical: 25, sd: refs.screen.sd, icc: 0.2, rho: 0.5, digits: 4, seed: 12 };
  const r = PW.share(spec, spec.sides, ch, null, 4000, PW.baseSeed(spec.seed));
  within(r.power, refs.screen.power, Math.sqrt(r.power * (1 - r.power) / 4000), 4);
});
