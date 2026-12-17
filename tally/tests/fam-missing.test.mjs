// Missing values in every family (polish step 1, 29 Nov 2026): a unit with a missing value is left out of the test that cannot use it,
// never refused; the count is stated on the Result page and in the report ("{n} {units} left out: a value is missing"). Each case's
// numbers equal R's na.omit behaviour (R 4.3.3: t.test, wilcox.test, friedman.test, aov, car::Anova type III, cor.test, fisher.test;
// the values below were printed by R from the same data, 12 significant digits).
// Run: node --test tests/fam-missing.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, WEB } from './result-registry-render.mjs';

const require = createRequire(import.meta.url), H = require(path.join(WEB, 'handover.js'));
const A = await load();
const plain = v => JSON.parse(JSON.stringify(v));
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} vs ${b}`);
async function run(ctx, cols, labels, id, options = {}, factors = 'one') {
  const b = H.build({ cols, labels, chosen: { id, factors }, options });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  const r = await ctx.TallyEngineAdapter.run(A, b);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  return r;
}
const ctx = context();
const LL = { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'when' } };
const long = (x, y) => [{ name: 'Mouse', cells: [...x.map((_, i) => 'M' + i), ...x.map((_, i) => 'M' + i)] }, { name: 'Time', cells: [...x.map(() => 'Before'), ...x.map(() => 'After')] }, { name: 'Y', cells: [...x, ...y] }];
const PX = ['10.2', '12.5', '', '15.1', '11.3', '14.4', '9.7'], PY = ['12.9', '13.1', '14.2', '', '13.8', '17.5', '10.9'];

test('separate groups: only the empty value is dropped (R: t.test na.omit)', async () => {
  const a = ['5.1', '4.8', '', '6.0', '5.5'], b = ['6.2', '7.1', '6.8', '', '7.4', '6.9'];
  const r = await run(ctx, [{ name: 'Group', cells: [...a.map(() => 'A'), ...b.map(() => 'B')] }, { name: 'Value', cells: [...a, ...b] }],
    { cols: [{ role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'what' } }, 'welch', { order: ['A', 'B'] });
  assert.equal(r.unit.leftMissing, 2); assert.deepEqual(r.input.groups.map(g => g.values.length), [4, 5]);
  const t = r.primary.result.test; near(Math.abs(t.value), 4.67953368908); near(t.df, 5.99295693399); near(t.p, 0.00340802351369);
});

test('paired, long and wide: the whole unit is dropped (R: t.test paired and wilcox.test paired)', async () => {
  const wide = [{ name: 'Before', cells: PX }, { name: 'After', cells: PY }], WL = { cols: [{ role: 'measure' }, { role: 'measure' }], sheet: { layout: 'wide', differs: 'given', paired: true } };
  for (const [cs, lab, o] of [[long(PX, PY), LL, { order: ['Before', 'After'] }], [wide, WL, {}]]) {
    const t = await run(ctx, cs, lab, 'pairedt', o);
    assert.equal(t.unit.leftMissing, 2); assert.equal(t.unit.n, 5);
  }
  /* R: x = 10,12,NA,15,11,14 ; y = 12,13,14,NA,13,17 (ties kept out of the Wilcoxon case) */
  const x = ['10', '12', '', '15', '11', '14'], y = ['12', '13', '14', '', '13', '17'];
  const t = await run(ctx, [{ name: 'Before', cells: x }, { name: 'After', cells: y }], WL, 'pairedt');
  near(Math.abs(t.primary.result.test.value), 4.89897948557); near(t.primary.result.test.df, 3); near(t.primary.result.test.p, 0.0162766034594);
  const w = await run(ctx, [{ name: 'Before', cells: PX }, { name: 'After', cells: PY }], WL, 'wilcoxon');
  assert.equal(w.unit.leftMissing, 2); near(w.primary.result.test.p, 0.0625);
});

test('repeated measures and Friedman: the whole subject is dropped (R: aov and friedman.test on complete cases)', async () => {
  const m = [[4.8, 9.1, 7.9], [5.5, 10.2, 8.6], [5.0, '', 8.0], [4.6, 7.6, 6.2], [5.9, 11.5, 9.9], [5.2, 9.6, ''], [4.7, 9.4, 8.9]];
  const cs = ['T0', 'T1', 'T2'].map((n, j) => ({ name: n, cells: m.map(r => String(r[j])) }));
  const lab = { cols: [{ role: 'measure' }, { role: 'measure' }, { role: 'measure' }], sheet: { layout: 'wide', differs: 'given', paired: true } };
  const r = await run(ctx, cs, lab, 'rmanova'); assert.equal(r.unit.leftMissing, 2); assert.equal(r.unit.n, 5);
  near(r.primary.result.test.value, 73.5603, 1e-6); assert.deepEqual(r.primary.result.test.dfUncorrected, [2, 8]);
  const f = await run(ctx, cs, lab, 'friedman'); assert.equal(f.unit.leftMissing, 2);
  near(f.primary.result.test.value, 10); near(f.primary.result.test.pChiSquare, 0.00673794699909);   /* R's chi-square P; Tally's own P is the exact one */
});

test('two factors: a row with an empty used column is dropped (R: car::Anova type III on lm, na.omit)', async () => {
  const ys = [8.1, 9.4, 7.6, 10.2, 21.5, 18.9, 24.2, 20.1, 8.6, 7.9, '', 8.2, 12.4, 14.1, 11.2, 13.8];
  const cs = [{ name: 'Mouse', cells: ys.map((_, i) => 'M' + i) }, { name: 'A', cells: ys.map((_, i) => (i < 8 ? 'a1' : 'a2')) }, { name: 'B', cells: ys.map((_, i) => (i % 8 < 4 ? 'b1' : 'b2')) }, { name: 'Y', cells: ys.map(String) }];
  const r = await run(ctx, cs, { cols: ['id', 'given', 'kind', 'measure'].map(role => ({ role })), sheet: { layout: 'long' } }, 'twoway', {}, 'two');
  assert.equal(r.unit.leftMissing, 1); assert.equal(r.unit.n, 15);
  for (const [i, [f, p]] of [[31.51971, 0.00015694], [115.10331, 3.6452e-07], [23.68846, 0.00049702]].entries()) { near(r.primary.result.test.rows[i].F, f, 1e-6); near(r.primary.result.test.rows[i].p, p, 1e-4); }
});

test('correlation: both values are needed, the row is dropped (R: cor.test na.omit)', async () => {
  const px = ['24.1', '25.3', '', '26.8', '27.7', '28.3', '29.6', '30.6'], py = ['6.8', '7.9', '6.9', '', '7.2', '8.6', '8.9', '8.1'];
  const cs = [{ name: 'Mouse', cells: px.map((_, i) => 'M' + i) }, { name: 'X', cells: px }, { name: 'Y', cells: py }], lab = { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { differs: 'what' } };
  const p = await run(ctx, cs, lab, 'pearson'); assert.equal(p.unit.leftMissing, 2); assert.equal(p.unit.n, 6);
  near(p.primary.result.effect.estimate, 0.686288458967); near(p.primary.result.test.value, 1.88714603687); near(p.primary.result.test.p, 0.132185446637);
  const s = await run(ctx, cs, lab, 'spearman'); near(s.primary.result.effect.estimate, 0.771428571429); near(s.primary.result.test.p, 0.102777777778);
});

test('counts: an empty answer is left out and counted, never read as a zero (R: fisher.test on the answers given)', async () => {
  const o = [...Array(9).fill('yes'), ...Array(3).fill('no'), ...Array(3).fill('yes'), ...Array(9).fill('no')]; o[4] = '';
  const cs = [{ name: 'Mouse', cells: o.map((_, i) => 'M' + i) }, { name: 'Treatment', cells: o.map((_, i) => (i < 12 ? 'Vehicle' : 'Drug')) }, { name: 'Tumour', cells: o }];
  const r = await run(ctx, cs, { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'yesno' }], sheet: { differs: 'what' } }, 'fisher', { order: ['Vehicle', 'Drug'], measure: 'Tumour' });
  assert.equal(r.unit.leftMissing, 1); assert.deepEqual(r.primary.result.groups.map(g => [g.n, g.yes]), [[11, 8], [12, 3]]);
  near(r.primary.result.test.p, 0.0391257013279); near(1 / r.primary.result.effect.estimate, 7.18225614814, 2e-2);
});

test('the Result page and the report state the count', async () => {
  const r = await run(ctx, long(PX, PY), LL, 'pairedt', { order: ['Before', 'After'] });
  ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u };
  const result = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: 'Y', unit: '', unitShort: '', measureCol: 'Y', groupCol: 'Time', order: ['Before', 'After'], decimals: 1, entered: 7, out: [], died: [], groups: r.input.groups, others: [], holder: '' },
    planned: { id: 'pairedt', test: 'pairedt', alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, result, runs: [] }, save() {} });
  const all = []; (function w(n) { if (n && typeof n === 'object') { if (n.attrs && n.attrs['data-missing']) all.push(n.attrs.text); (n.kids || []).forEach(w); } })({ kids: host.kids });
  assert.deepEqual(all, ['2 mice left out: a value is missing']);
  const W = ctx.TallyReportWriter, plan = { title: 'T', measures: [{ key: 'm', name: 'Y', unit: '', decimals: 1 }], groups: ['Before', 'After'], unit: { one: 'mouse', many: 'mice' }, factor: {} };
  assert.ok(JSON.stringify(W.si(plan, { m: r }, { runs: [], software: {} })).includes('2 mice left out: a value is missing'));
});

test('text that means missing (NA, N/A, #N/A, NaN, -, .) is left out and counted, and said; other text still refuses', async () => {
  const lab = { cols: [{ role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'what' } };
  const build = vals => H.build({ cols: [{ name: 'Group', cells: ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B'] }, { name: 'Value', cells: vals }], labels: lab, chosen: { id: 'welch', factors: 'one' }, options: { order: ['A', 'B'] } });
  for (const t of ['NA', 'na', 'N/A', '#N/A', 'NaN', '-', '.', ' n/a ']) {
    const b = build(['1', '2', '3', t, '4', '5', '6', '7']);
    assert.equal(b.ok, true, t); assert.equal(b.unit.leftMissing, 1, t); assert.deepEqual(b.input.map(g => g.values.length), [3, 4], t);
    assert.deepEqual(plain(b.unit.leftMissingText), [{ text: t.trim(), count: 1 }], t);
  }
  const mixed = build(['1', '2', '', 'NA', '4', '5', '6', '7']);
  assert.equal(mixed.unit.leftMissing, 2); assert.deepEqual(plain(mixed.unit.leftMissingText), [{ text: 'NA', count: 1 }]);
  const bad = build(['1', '2', '3', 'abc', '4', '5', '6', '7']);
  assert.equal(bad.ok, false); assert.equal(bad.reason, 'values_not_numbers');
  /* said on the Result page and in the report */
  const r = await ctx.TallyEngineAdapter.run(A, mixed);
  const W = ctx.TallyReportWriter, plan = { title: 'T', measures: [{ key: 'm', name: 'Value', unit: '', decimals: 1 }], groups: ['A', 'B'], unit: { one: 'mouse', many: 'mice' }, factor: {} };
  assert.ok(JSON.stringify(W.si(plan, { m: r }, { runs: [], software: {} })).includes("2 mice left out: a value is missing (1 empty, 1 'NA')"));
});

test('independent groups: units are counted, not readings, where readings are averaged per holder', async () => {
  /* cages c1..c4 in each group; cage c2 of A has 3 readings, one blank (the cage stays); cage c4 of A has one reading, blank (the cage is left out) */
  const grp = [], cage = [], val = [];
  const add = (g, c, v) => { grp.push(g); cage.push(c); val.push(v); };
  for (const g of ['A', 'B']) for (const c of ['c1', 'c2', 'c3', 'c4']) for (const v of ['5', '6', '7']) add(g, g + c, v);
  val[3] = ''; val[10] = ''; val[11] = ''; val[9] = '';   /* A c2: reading 4 blank (kept); A c4 (readings 10 to 12 are cage c4) all but the first blank */
  val[9] = ''; val[10] = ''; val[11] = '';              /* A c4: all three blank: the cage is left out */
  const cols = [{ name: 'Group', cells: grp }, { name: 'Cage', cells: cage }, { name: 'Mass', cells: val }];
  const b = H.build({ cols, labels: { cols: [{ role: 'given' }, { role: 'holder' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'what', together: true, reached: 'holder' } }, chosen: { id: 'welch', factors: 'one' }, options: { order: ['A', 'B'] } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  assert.equal(b.unit.level, 'holder'); assert.equal(b.unit.leftMissing, 1);   /* 4 readings were blank, 1 cage was lost */
});

test('missing text applies only to columns read as numbers: "-" and "NA" are values in counts and kappa', () => {
  const lab = { cols: [{ role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'what' } }, g = ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B'];
  const run = (id, y) => H.build({ cols: [{ name: 'G', cells: g }, { name: 'Y', cells: y }], labels: lab, chosen: { id, factors: 'one' }, options: { order: ['A', 'B'] } });
  const a = run('chisq', ['+', '-', '+', '-', '+', '+', '+', '-']);
  assert.deepEqual(plain(a.input.map(x => x.values)), [['+', '-', '+', '-'], ['+', '+', '+', '-']]); assert.equal(a.unit.leftMissing, undefined);
  const b = run('chisq', ['AA', 'NA', 'AA', 'NA', 'AA', 'AA', 'NA', 'AA']);
  assert.deepEqual(plain(b.input.map(x => x.values)), [['AA', 'NA', 'AA', 'NA'], ['AA', 'AA', 'NA', 'AA']]);
  const k = H.build({ cols: [{ name: 'R1', cells: ['pos', 'NA', 'neg', 'pos', 'NA'] }, { name: 'R2', cells: ['pos', 'NA', 'neg', 'neg', 'pos'] }], labels: { cols: [{ role: 'measure' }, { role: 'measure' }], sheet: { layout: 'wide' } }, chosen: { id: 'kappa', factors: 'one' }, options: {} });
  assert.deepEqual(plain(k.input[0].values), ['pos', 'NA', 'neg', 'pos', 'NA']); assert.equal(k.unit.leftMissing, undefined);
  /* a number column: "-" alone is missing, "-1" is a number */
  assert.deepEqual(plain(run('welch', ['-1', '-', '.5', '1', '2', '3', '4', '5']).input[0].values), [-1, 0.5, 1]);
});

test('a unit whose values are all missing is counted, not skipped (id present); padding with no id is skipped', async () => {
  const ids = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6'];
  for (const [x3, y3] of [['NA', 'NA'], ['', '']]) {
    const cs = [{ name: 'Mouse', cells: ids }, { name: 'X', cells: ['1', '2', x3, '4', '5', '6'] }, { name: 'Y', cells: ['2', '3', y3, '5', '4', '7'] }];
    const b = H.build({ cols: cs, labels: { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { differs: 'what' } }, chosen: { id: 'pearson', factors: 'one' }, options: {} });
    assert.equal(b.ok, true); assert.equal(b.unit.n, 5); assert.equal(b.unit.leftMissing, 1, JSON.stringify(x3));
    const w = H.build({ cols: [{ name: 'Mouse', cells: ids }, { name: 'Before', cells: cs[1].cells }, { name: 'After', cells: cs[2].cells }], labels: { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { layout: 'wide', differs: 'given', paired: true } }, chosen: { id: 'pairedt', factors: 'one' }, options: {} });
    assert.equal(w.unit.n, 5); assert.equal(w.unit.leftMissing, 1);
  }
  const pad = H.build({ cols: [{ name: 'X', cells: ['1', '2', '', '4', '5', '6'] }, { name: 'Y', cells: ['2', '3', '', '5', '4', '7'] }], labels: { cols: [{ role: 'measure' }, { role: 'measure' }], sheet: { differs: 'what' } }, chosen: { id: 'pearson', factors: 'one' }, options: {} });
  assert.equal(pad.unit.leftMissing, undefined);
});

test('a duplicate id in a side-by-side paired sheet is noted', async () => {
  const b = H.build({ cols: [{ name: 'Mouse', cells: ['M1', 'M2', 'M2', 'M4'] }, { name: 'Before', cells: ['1', '2', '3', '4'] }, { name: 'After', cells: ['2', '3', '9', '5'] }], labels: { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { layout: 'wide', differs: 'given', paired: true } }, chosen: { id: 'pairedt', factors: 'one' }, options: {} });
  assert.deepEqual(plain(b.notes.filter(x => x.code === 'duplicate_ids')), [{ code: 'duplicate_ids', value: [{ id: 'M2', count: 2 }] }]);
});
