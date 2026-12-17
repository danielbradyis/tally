// Batch 3 (24 Nov 2026): area under the curve per subject, plain and incremental, and the groups compared on one value
// per experimental unit, against R 4.3.3 (cases 7.2.auc.* of refs-batch3.json, a copy of
// tally/docs/jobs/batch3/refs-batch3.json: trapezoid by two routes, t.test on the per-subject areas). Then rules that
// always hold, nested data (larvae inside cages: n = cages), and every refusal.
// Run: node --test engine/results/test/auc.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, trapezoid } from '../auc.mjs';
import { load as loadIndex } from '../index.mjs';

const REF = new Map(JSON.parse(readFileSync(new URL('./refs-batch3.json', import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const U = await load(), A = await loadIndex();
const O = { response: 'value', time: 'time', subject: 'subject', group: 'group' };
const close = (got, want, what, rel = 1e-9) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
const bySubject = r => Object.fromEntries(r.subjects.map(s => [s.subject, s]));
const noNaN = (v, path = 'r') => { if (typeof v === 'number') assert.ok(!Number.isNaN(v), path); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) noNaN(x, path + '.' + k); };

for (const id of ['7.2.auc.1', '7.2.auc.edge']) test(`auc, ${id}: per-subject areas, group mean, SD, n, and Welch's t on the areas as R (plain and incremental)`, () => {
  const c = REF.get(id), e = c.expect, r = U.auc(c.args, O);
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'auc'); assert.equal(r.unit, 'subject'); noNaN(r);
  const s = bySubject(r);
  assert.deepEqual(Object.keys(s).sort(), Object.keys(e.aucBySubject).sort());
  for (const [k, v] of Object.entries(e.aucBySubject)) { if (v === null) assert.equal(s[k].auc, null, k); else close(s[k].auc, v, 'auc ' + k); }
  for (const [k, v] of Object.entries(e.incrementalAucBySubject)) { if (v === null) assert.equal(s[k].incremental, null, k); else close(s[k].incremental, v, 'incremental ' + k); }
  assert.deepEqual(r.groups.map(g => g.name), e.groups);
  [e.group1, e.group2].forEach((x, i) => for2(r.groups[i], x));
  function for2(g, x) { for (const key of ['auc', 'incremental']) { close(g[key].mean, x[key].mean, key + ' mean'); close(g[key].sd, x[key].sd, key + ' sd'); assert.equal(g[key].n, x[key].n); } assert.equal(g.n, x.auc.n); }
  // R: group A minus group B; the engine: group 2 minus group 1
  for (const [key, x] of [['auc', e.welchAuc], ['incremental', e.welchIncremental]]) {
    const w = r.comparison[key];
    assert.equal(w.ok, true); assert.equal(w.analysis, 'welch'); assert.deepEqual(w.effect.of, [1, 0]);
    close(w.test.value, -x.t, key + ' t'); close(w.test.df, x.df, key + ' df'); close(w.test.p, x.p, key + ' p');
    close(w.effect.estimate, -x.diff, key + ' diff'); close(w.effect.ci[0], -x.upper, key + ' lower'); close(w.effect.ci[1], -x.lower, key + ' upper');
  }
  assert.deepEqual(r.test, r.comparison.auc.test); assert.deepEqual(r.effect, r.comparison.auc.effect);
  assert.deepEqual(U.auc(c.args, { ...O, measure: 'incremental' }).test, r.comparison.incremental.test, 'measure names the main result');
  assert.deepEqual(r.notes, ['incremental_is_signed_area_not_positive_only_peak_area']);
});
test('7.2.auc.1: nothing missing, nothing flagged; n = 6 subjects a group', () => {
  const r = U.auc(REF.get('7.2.auc.1').args, O);
  assert.deepEqual(r.warnings, []); assert.deepEqual(r.counts.byGroup, [6, 6]); assert.equal(r.counts.subjects, 12); assert.deepEqual(r.counts.leftOut, []);
  assert.equal(r.counts.fewerPointsThanFullest, 0); assert.equal(r.counts.fullestPoints, 6); assert.equal(r.counts.missingReadings, 0); assert.deepEqual(r.counts.timeSpan, [0, 8]);
});
test('7.2.auc.edge: the subject with one reading is left out and counted; two subjects with a missing middle reading are bridged and counted', () => {
  const r = U.auc(REF.get('7.2.auc.edge').args, O);
  assert.deepEqual(r.counts.leftOut, [{ subject: 'B5', group: 'B', points: 1, reason: 'fewer_than_2_time_points' }]);
  assert.deepEqual(r.counts.byGroup, [6, 5]); assert.equal(r.counts.subjects, 12); assert.equal(r.counts.subjectsWithArea, 11);
  assert.equal(r.counts.fewerPointsThanFullest, 2); assert.equal(r.counts.missingReadings, 2); assert.equal(r.counts.shorterSpan, 0); assert.equal(r.counts.noBaseline, 0);
  assert.deepEqual(r.warnings, ['subjects_left_out_fewer_than_2_time_points', 'subjects_with_fewer_time_points_gap_bridged']);
  assert.equal(bySubject(r).A2.points, 5); assert.equal(r.comparison.auc.test.df < 9, true);
});

// ---- rules that always hold
const base = REF.get('7.2.auc.edge').args;
const map = (f) => { const d = { subject: [], group: [], time: [], value: [] }; base.subject.forEach((s, i) => { const row = f({ subject: s, group: base.group[i], time: base.time[i], value: base.value[i] }); for (const k of Object.keys(d)) d[k].push(row[k]); }); return d; };
test('time scaled by c scales every area by c (plain and incremental); the t statistic and P do not change', () => {
  const r = bySubject(U.auc(base, O)), c = 60, q = U.auc(map(x => ({ ...x, time: x.time * c })), O), s = bySubject(q);
  for (const k of Object.keys(r)) { if (r[k].auc === null) { assert.equal(s[k].auc, null); continue; } close(s[k].auc, c * r[k].auc, 'auc ' + k, 1e-12); close(s[k].incremental, c * r[k].incremental, 'incremental ' + k, 1e-12); }
  close(q.test.value, U.auc(base, O).test.value, 't', 1e-10); close(q.test.p, U.auc(base, O).test.p, 'p', 1e-9);
});
test('a constant k added to every value adds k x (the subject\'s time span) to the plain area and leaves the incremental area unchanged', () => {
  const r = bySubject(U.auc(base, O)), k = 3.75, s = bySubject(U.auc(map(x => ({ ...x, value: x.value === null ? null : x.value + k })), O));
  for (const id of Object.keys(r)) { if (r[id].auc === null) continue; close(s[id].auc, r[id].auc + k * (r[id].lastTime - r[id].firstTime), 'auc ' + id, 1e-12); close(s[id].incremental, r[id].incremental, 'incremental ' + id, 1e-10); }
});
test('the order of the rows does not matter (reversed, and shuffled with a fixed seed): same areas, same test', () => {
  const r = U.auc(base, O), n = base.subject.length;
  let seed = 20261124; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const perm = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (const order of [perm, Array.from({ length: n }, (_, i) => n - 1 - i)]) {
    const d = Object.fromEntries(Object.entries(base).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, order.map(i => v[i])]));
    const q = U.auc(d, { ...O, }), a = bySubject(r), b = bySubject(q);
    for (const k of Object.keys(a)) { if (a[k].auc === null) assert.equal(b[k].auc, null); else { close(b[k].auc, a[k].auc, 'auc ' + k, 1e-12); close(b[k].incremental, a[k].incremental, 'inc ' + k, 1e-12); } }
    close(Math.abs(q.test.value), Math.abs(r.test.value), '|t|', 1e-10); close(q.test.p, r.test.p, 'p', 1e-9);   // group order is first appearance: the sign may flip
  }
});
test('trapezoid: a straight line gives the exact integral; a rectangle gives height x width; values below the start give a negative incremental area', () => {
  close(trapezoid([0, 1, 3, 7], [1, 3, 7, 15]), 56, 'line 1 + 2t over 0..7');   // 7 + 49
  close(trapezoid([2, 5], [4, 4]), 12, 'rectangle');
  const r = U.auc({ s: ['a', 'a', 'a', 'b', 'b', 'b'], g: ['x', 'x', 'x', 'x', 'x', 'x'], t: [0, 1, 2, 0, 1, 2], y: [5, 3, 5, 5, 8, 5] }, { response: 'y', time: 't', subject: 's', group: 'g' });
  assert.equal(r.ok, true); assert.equal(r.subjects[0].incremental, -2); assert.equal(r.subjects[1].incremental, 3); assert.equal(r.subjects[0].auc, 8);
  assert.equal(r.test, null); assert.equal(r.comparisonReason, 'one_group_nothing_to_compare');
});

// ---- the experimental unit: larvae inside cages
function nested() {
  // 2 diets; diet a: 3 cages, diet b: 4 cages; 2 to 4 larvae a cage; each larva read at times 0, 2, 4, 6 (invented numbers)
  const cages = { a: { c1: 3, c2: 2, c3: 4 }, b: { c4: 2, c5: 3, c6: 4, c7: 2 } }, d = { larva: [], cage: [], diet: [], t: [], y: [] };
  let k = 0;
  for (const [diet, list] of Object.entries(cages)) for (const [cage, nl] of Object.entries(list)) for (let l = 0; l < nl; l++) {
    k++;
    for (const t of [0, 2, 4, 6]) { d.larva.push('L' + k); d.cage.push(cage); d.diet.push(diet); d.t.push(t); d.y.push(+(2 + (diet === 'b' ? 0.9 : 0.5) * t + 0.37 * Math.sin(k * 1.7 + t) + 0.21 * Math.cos(cage.charCodeAt(1) * 2.3)).toFixed(3)); }
  }
  return d;
}
const NO = { response: 'y', time: 't', subject: 'larva', group: 'diet', holder: 'cage' };
test('larvae inside cages, the cage named as the unit: n = cages (3 and 4), each cage the plain mean of its larvae\'s areas; Welch\'s t is the one on the cage means', () => {
  const d = nested(), r = U.auc(d, NO);
  assert.equal(r.ok, true, r.reason); assert.equal(r.unit, 'holder'); assert.equal(r.counts.unit, 'holder'); noNaN(r);
  assert.deepEqual(r.counts.byGroup, [3, 4]); assert.equal(r.counts.total, 7); assert.equal(r.counts.subjects, 20); assert.equal(r.counts.holders, 7);
  assert.deepEqual(r.groups.map(g => g.n), [3, 4]); assert.deepEqual(r.groups.map(g => g.subjects), [9, 11]); assert.deepEqual(r.groups.map(g => g.auc.n), [3, 4]);
  assert.equal(r.method.perHolder, 'plain_mean_of_subject_areas');
  // by hand: each larva's area, then the mean per cage
  const larva = new Map(); d.larva.forEach((l, i) => { if (!larva.has(l)) larva.set(l, { cage: d.cage[i], diet: d.diet[i], t: [], y: [] }); larva.get(l).t.push(d.t[i]); larva.get(l).y.push(d.y[i]); });
  const cage = new Map(); for (const v of larva.values()) { if (!cage.has(v.cage)) cage.set(v.cage, { diet: v.diet, a: [] }); cage.get(v.cage).a.push(trapezoid(v.t, v.y)); }
  const means = diet => [...cage.values()].filter(c => c.diet === diet).map(c => c.a.reduce((s, x) => s + x, 0) / c.a.length);
  const w = A.welch([{ name: 'a', values: means('a') }, { name: 'b', values: means('b') }]);
  close(r.test.value, w.test.value, 't', 1e-12); close(r.test.df, w.test.df, 'df', 1e-12); close(r.test.p, w.test.p, 'p', 1e-12); close(r.effect.ci[0], w.effect.ci[0], 'lower', 1e-12);
  assert.ok(r.test.df <= 3 + 4 - 2 + 1e-9, 'df never above cages - 2');
  r.holders.forEach(h => close(h.auc, cage.get(h.holder).a.reduce((s, x) => s + x, 0) / cage.get(h.holder).a.length, 'cage ' + h.holder, 1e-12));
  // the wrong analysis (larvae as the unit) has 20 values and more df: the cage route never reports it
  const wrong = U.auc(d, { ...NO, holder: undefined });
  assert.equal(wrong.counts.total, 20); assert.ok(wrong.test.df > r.test.df + 5); assert.notEqual(wrong.test.p, r.test.p);
});
test('cages: a cage in two groups, or a larva in two cages or two groups, is refused; a cage whose larvae all have one reading is left out and counted', () => {
  const d = nested();
  const two = { ...d, diet: d.diet.map((g, i) => (d.cage[i] === 'c1' && d.larva[i] === 'L1' ? 'b' : g)) };
  assert.equal(U.auc(two, NO).reason, 'holder_in_two_groups');
  const move = { ...d, cage: d.cage.map((c, i) => (d.larva[i] === 'L1' && d.t[i] === 6 ? 'c2' : c)) };
  assert.equal(U.auc(move, NO).reason, 'subject_in_two_holders');
  const grp = { ...d, diet: d.diet.map((g, i) => (d.larva[i] === 'L1' && d.t[i] === 6 ? 'b' : g)) };
  assert.equal(U.auc(grp, { ...NO, holder: undefined }).reason, 'subject_in_two_groups');
  const gone = { ...d, y: d.y.map((v, i) => (d.cage[i] === 'c2' && d.t[i] > 0 ? null : v)) }, r = U.auc(gone, NO);
  assert.equal(r.ok, true); assert.deepEqual(r.counts.byGroup, [2, 4]); assert.deepEqual(r.counts.holdersLeftOut, ['c2']); assert.equal(r.counts.leftOut.length, 2);
  assert.ok(r.warnings.includes('holders_left_out_no_subject_with_an_area'));
});
test('three diets: Welch\'s ANOVA on the unit values, the same as welchanova on those values', () => {
  const d = nested(), g3 = d.cage.map((c, i) => (['c6', 'c7'].includes(c) ? 'c' : d.diet[i])), r = U.auc({ ...d, diet: g3 }, { ...NO, holder: undefined });
  assert.equal(r.ok, true); assert.equal(r.test.statistic, 'F'); assert.equal(r.method.comparison, 'welch_anova_on_unit_values');
  const lists = ['a', 'b', 'c'].map(g => ({ name: g, values: r.subjects.filter(s => s.group === g).map(s => s.auc) })), w = A.welchanova(lists);
  assert.deepEqual(r.test, w.test); assert.deepEqual(r.counts.byGroup, lists.map(l => l.values.length));
});

// ---- missing first or last reading
test('a subject whose first reading is missing: plain area over its shorter span (flagged), no incremental area (counted); last reading missing: flagged as a shorter span', () => {
  const c = REF.get('7.2.auc.1').args, d = { ...c, value: c.value.map((v, i) => ((c.subject[i] === 'A1' && c.time[i] === 0) || (c.subject[i] === 'B2' && c.time[i] === 8) ? null : v)) };
  const r = U.auc(d, O), s = bySubject(r);
  assert.equal(r.ok, true); noNaN(r);
  // Review finding 3 (fix round, 24 Nov 2026): an area over a shorter time is not comparable with one over the whole
  // time. Both subjects keep their plain area in the table (over their own span, by the trapezoid rule written out
  // here), are marked compared false, are listed in counts.leftOut, and have no incremental area.
  const area = k => { const i = d.subject.map((x, j) => j).filter(j => d.subject[j] === k && d.value[j] !== null).sort((a, b) => d.time[a] - d.time[b]); let a = 0; for (let j = 1; j < i.length; j++) a += (d.time[i[j]] - d.time[i[j - 1]]) * (d.value[i[j]] + d.value[i[j - 1]]) / 2; return a; };
  assert.equal(s.A1.firstTime, 0.5); assert.equal(s.A1.lastTime, 8); close(s.A1.auc, area('A1'), 'A1, area over 0.5 to 8'); assert.equal(s.A1.incremental, null); assert.equal(s.A1.incrementalReason, 'first_reading_missing');
  assert.equal(s.B2.firstTime, 0); assert.equal(s.B2.lastTime, 4); close(s.B2.auc, area('B2'), 'B2, area over 0 to 4'); assert.equal(s.B2.incremental, null); assert.equal(s.B2.incrementalReason, 'time_span_differs_from_common_span');
  for (const k of ['A1', 'B2']) { assert.equal(s[k].compared, false, k); assert.equal(s[k].reason, 'time_span_differs_from_common_span', k); }
  assert.deepEqual(Object.values(s).filter(x => x.compared !== true).map(x => x.subject).sort(), ['A1', 'B2']);
  assert.deepEqual(r.counts.leftOut, [{ subject: 'A1', group: 'A', points: 5, reason: 'time_span_differs_from_common_span' }, { subject: 'B2', group: 'B', points: 5, reason: 'time_span_differs_from_common_span' }]);
  assert.deepEqual(r.counts.commonSpan, [0, 8]); assert.equal(r.counts.subjects, 12); assert.equal(r.counts.subjectsCompared, 10);
  assert.equal(r.counts.shorterSpan, 2); assert.equal(r.counts.noBaseline, 1); assert.equal(r.counts.fewerPointsThanFullest, 2);
  assert.deepEqual(r.warnings, ['subjects_with_fewer_time_points_gap_bridged', 'subjects_left_out_time_span_differs']);
  assert.ok(r.notes.includes('compared_on_the_time_span_most_subjects_share_a_tie_goes_to_the_longer'));
  // the groups are compared on the common span only: n 5 and 5, plain and incremental
  assert.deepEqual(r.counts.byGroup, [5, 5]); assert.deepEqual(r.groups.map(g => g.auc.n), [5, 5]); assert.deepEqual(r.groups.map(g => g.incremental.n), [5, 5]);
  assert.deepEqual(r.comparison.auc.counts.byGroup, [5, 5]); assert.deepEqual(r.comparison.incremental.counts.byGroup, [5, 5]);
  // the group means are the means of R's per-subject areas (case 7.2.auc.1) without the two subjects
  const e = REF.get('7.2.auc.1').expect;
  for (const [gi, g, out] of [[0, 'A', 'A1'], [1, 'B', 'B2']]) {
    const ks = [...new Set(c.subject.filter((x, j) => c.group[j] === g))].filter(k => k !== out); assert.equal(ks.length, 5);
    close(r.groups[gi].auc.mean, ks.reduce((a, k) => a + e.aucBySubject[k], 0) / 5, 'mean of group ' + g);
  }
  // and the test is the one on the data without those two subjects at all
  const keep = c.subject.map((x, j) => j).filter(j => c.subject[j] !== 'A1' && c.subject[j] !== 'B2'), w = U.auc(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, Array.isArray(v) ? keep.map(j => v[j]) : v])), O);
  assert.equal(w.ok, true); assert.deepEqual(w.counts.byGroup, [5, 5]); assert.equal(w.counts.shorterSpan, 0);
  close(r.test.value, w.test.value, 't', 1e-12); close(r.test.df, w.test.df, 'df', 1e-12); close(r.test.p, w.test.p, 'p', 1e-12);
  close(r.comparison.incremental.test.p, w.comparison.incremental.test.p, 'incremental p', 1e-12);
});

// ---- refusals: a reason code, never a throw, never NaN
test('refusals', () => {
  const c = REF.get('7.2.auc.1').args, bad = (r, reason) => { assert.equal(r.ok, false, reason); assert.equal(r.analysis, 'auc'); assert.equal(r.reason, reason); assert.ok(!JSON.stringify(r).includes('NaN')); };
  for (const d of [null, undefined, 5, 'x', {}, { ...c, value: 'abc' }]) bad(U.auc(d, O), 'bad_columns');
  bad(U.auc(c, {}), 'bad_columns'); bad(U.auc(c, null), 'bad_columns'); bad(U.auc(c, { ...O, time: 'value' }), 'bad_columns'); bad(U.auc(c, { ...O, holder: 'cage' }), 'bad_columns');
  bad(U.auc({ ...c, time: c.time.slice(1) }, O), 'columns_differ_in_length');
  bad(U.auc(c, { ...O, measure: 'peak' }), 'bad_measure');
  bad(U.auc({ ...c, value: c.value.map((v, i) => (i === 3 ? '4.2' : v)) }, O), 'values_not_numbers');
  bad(U.auc({ ...c, value: c.value.map((v, i) => (i === 3 ? Infinity : v)) }, O), 'values_not_numbers');
  for (const t of [null, NaN, '1', Infinity]) bad(U.auc({ ...c, time: c.time.map((v, i) => (i === 3 ? t : v)) }, O), 'time_not_numbers');
  bad(U.auc({ ...c, subject: c.subject.map((v, i) => (i === 3 ? null : v)) }, O), 'missing_values');
  bad(U.auc({ ...c, group: c.group.map((v, i) => (i === 3 ? '' : v)) }, O), 'missing_values');
  // the same time twice in a subject: refused, with the subject named; never averaged
  const dup = U.auc({ ...c, time: c.time.map((v, i) => (c.subject[i] === 'A3' && v === 1 ? 0.5 : v)) }, O);
  bad(dup, 'duplicate_times_in_subject'); assert.deepEqual(dup.subjects, ['A3']);
  // ... but a blank reading at a repeated time is only a missing reading
  const blankDup = U.auc({ ...c, time: c.time.map((v, i) => (c.subject[i] === 'A3' && v === 1 ? 0.5 : v)), value: c.value.map((v, i) => (c.subject[i] === 'A3' && c.time[i] === 1 ? null : v)) }, O);
  assert.equal(blankDup.ok, true); assert.equal(blankDup.counts.missingReadings, 1);
  bad(U.auc({ ...c, value: c.value.map((v, i) => (c.time[i] > 0 ? null : v)) }, O), 'no_subject_with_2_time_points');
  // one unit in a group: the areas are returned, the comparison says why it has no answer
  const few = U.auc({ s: ['a', 'a', 'b', 'b', 'c', 'c'], g: ['x', 'x', 'y', 'y', 'y', 'y'], t: [0, 1, 0, 1, 0, 1], y: [1, 2, 2, 4, 3, 3] }, { response: 'y', time: 't', subject: 's', group: 'g' });
  assert.equal(few.ok, true); assert.equal(few.test, null); assert.equal(few.comparisonReason, 'fewer_than_2_units'); assert.deepEqual(few.comparison.auc.counts.byGroup, [1, 2]); assert.equal(few.groups[0].auc.sd, null); noNaN(few);
});
