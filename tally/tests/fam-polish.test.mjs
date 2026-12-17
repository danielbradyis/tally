// Result-family polish (29 Nov 2026), families-r findings D1, D2, D5 and the shared gaps of the family writers.
// Run: node --test tests/fam-polish.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, WEB } from './result-registry-render.mjs';

const require = createRequire(import.meta.url), H = require(path.join(WEB, 'handover.js'));
const A = await load();
const plain = v => JSON.parse(JSON.stringify(v));
const texts = n => { const o = []; (function w(x) { if (typeof x === 'string') o.push(x); else if (x && typeof x === 'object') { if (x.attrs && x.attrs.text !== undefined) o.push(String(x.attrs.text)); if (x.attrs && typeof x.attrs.svg === 'string') o.push(x.attrs.svg); (x.kids || []).forEach(w); } })(n); return o.join(' ').replace(/\s+/g, ' '); };

/* the Result page's text for a hand-over (wide layout, one column per condition) */
async function page(cols, id, labels, measure = 'Y', groupCol = '', unit = '') {
  const ctx = context();
  ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u };
  const b = H.build({ cols, labels, chosen: { id, factors: 'one' }, options: {} });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  const r = await ctx.TallyEngineAdapter.run(A, b);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  const result = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure, unit, unitShort: unit, measureCol: measure, groupCol, order: cols.map(c => c.name), decimals: 1, entered: cols[0].cells.length, out: [], died: [], groups: r.input.groups, others: [], holder: '' },
    planned: { id, test: id, alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, result, runs: [] }, save() {} });
  return { r, text: texts({ kids: host.kids }) };
}
const W2 = { cols: [{ role: 'measure' }, { role: 'measure' }], sheet: { layout: 'wide', differs: 'given', paired: true } };
const W3 = { cols: [{ role: 'measure' }, { role: 'measure' }, { role: 'measure' }], sheet: { layout: 'wide', differs: 'given', paired: true } };

test('D1: the Hodges-Lehmann interval says whether it is exact or a normal approximation', async () => {
  const exact = await page([{ name: 'Before', cells: ['1', '2', '3', '4', '5', '6.5'] }, { name: 'After', cells: ['2.5', '4.1', '3.3', '7', '9', '8'] }], 'wilcoxon', W2);
  assert.match(exact.text, /Interval method Normal approximation/);   // the engine's own method for these data
  const ex = await page([{ name: 'Before', cells: ['0', '0', '0', '0', '0', '0', '0'] }, { name: 'After', cells: ['0', '1', '2', '3', '4', '5', '6.5'] }], 'wilcoxon', W2);
  assert.match(ex.r.primary.result.effect.method, /_(exact|normal)$/);
  assert.match(ex.text, /Interval method (Exact \(achieved level [\d.]+%\)|Normal approximation)/);
});

test('D2: values far from zero are centred before the repeated-measures run; F equals R, and the means are put back', async () => {
  const rows = [[1000000.01423, 1000000.01255, 1000000.01266], [1000000.00668, 1000000.01032, 1000000.00811], [1000000.01424, 1000000.01382, 1000000.0143],
    [1000000.01157, 1000000.01007, 1000000.0128], [1000000.0152, 1000000.01654, 1000000.0162], [1000000.01172, 1000000.01036, 1000000.00884]];
  const cols = ['T0', 'T1', 'T2'].map((n, j) => ({ name: n, cells: rows.map(r => String(r[j])) }));
  const { r } = await page(cols, 'rmanova', W3);
  const t = r.primary.result.test;
  assert.ok(Math.abs(t.value - 0.01746444236831664) < 1e-12, 'F from R aov on exactly centred data: ' + t.value);
  assert.ok(Math.abs(r.primary.result.groups[0].mean - 1000000.0122733334) < 1e-6);
  assert.ok(Math.abs(r.primary.result.variance.partialEtaSquared - 0.00348073066962) < 1e-9);
});

test('N8: the Friedman interval methods name their pairs when they differ, and one method stands alone', async () => {
  const rows = [[10, 12, 15.3], [11, 13, 17.9], [9, 11, 13.2], [12, 13, 18.4], [10, 11, 16.6], [13, 16, 19.1], [8, 11, 12.5], [11, 12, 14.8]];   // T1 less T0 has tied sizes
  const mixed = await page(['T0', 'T1', 'T2'].map((n, j) => ({ name: n, cells: rows.map(r => String(r[j])) })), 'friedman', W3);
  assert.deepEqual(mixed.r.primary.result.effect.pairs.map(q => /exact$/.test(q.method)), [false, true, true]);
  assert.match(mixed.text, /Interval method Exact: T2 − T0, T2 − T1; Normal approximation: T1 − T0 /);
  const one = await page(['T0', 'T1', 'T2'].map((n, j) => ({ name: n, cells: rows.map((r, i) => String(r[j] + (j === 1 ? i * 0.13 : 0))) })), 'friedman', W3);
  assert.ok(one.r.primary.result.effect.pairs.every(q => /exact$/.test(q.method)));
  assert.match(one.text, /Interval method Exact (?!:)/);
});

test('N7: the partial eta squared interval says it is approximate and on the Greenhouse-Geisser df, in the sentence and in the details', async () => {
  const rows = [[5.1, 5.9, 6.8, 6.1], [4.8, 5.2, 6.9, 6.4], [5.6, 6.3, 7.4, 6.2], [4.9, 5.1, 6.0, 5.8], [5.3, 6.4, 7.9, 6.9], [5.0, 5.4, 6.2, 6.6], [4.6, 5.8, 7.1, 5.9], [5.4, 5.7, 6.6, 6.3]];
  const W4 = { cols: W3.cols.concat([{ role: 'measure' }]), sheet: W3.sheet };
  const { r, text } = await page(['T0', 'T1', 'T2', 'T3'].map((n, j) => ({ name: n, cells: rows.map(x => String(x[j])) })), 'rmanova', W4);
  const v = r.primary.result.variance;
  assert.equal(v.correction, 'greenhouse_geisser'); assert.equal(v.dfDiffersFromTest, true);
  /* plain words (6 Dec 2026): the page gives the interval, All the details say it is approximate and on the Greenhouse-Geisser df */
  assert.match(text, /Partial η² = 0\.86 \(95% CI 0\.63 to 0\.92\)\./); assert.match(text, /The 95% CI of partial η² is approximate, on Greenhouse-Geisser degrees of freedom\./);
  assert.match(text, /Partial η² 0\.86 \(approximate 95% CI 0\.63 to 0\.92\) Interval method Noncentral F on the Greenhouse-Geisser degrees of freedom, not the Huynh-Feldt ones of the test/);
});

test('D5: a Spearman correlation of 1 says why no interval is given', async () => {
  const x = Array.from({ length: 12 }, (_, i) => String(i + 1)), y = x.map(v => String(Number(v) * 2));
  const { text } = await page([{ name: 'X', cells: x }, { name: 'Y', cells: y }], 'spearman', { cols: [{ role: 'measure' }, { role: 'measure' }], sheet: { differs: 'what' } });
  assert.match(text, /95% CI not given: the correlation is 1 or −1, a perfect rank order/);
});

/* wide sheets: the Result page's own gather and run read one column per condition (paired and repeated) */
import fs from 'node:fs';
import vm from 'node:vm';
test('a wide paired or repeated sheet (one column per condition) is read by the Result page and runs from it', async () => {
  const ctx = context();
  for (const f of ['stats.js', 'data.js', 'sheet.js', 'handover.js']) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  const ids = ['a', 'b', 'c', 'd', 'e'], T = [['4.8', '5.5', '5.0', '4.6', '5.9'], ['9.1', '10.2', '', '7.6', '11.5'], ['7.9', '8.6', '8.0', '6.2', '9.9']];
  const csv = ['Rat,T0,T1,T2', ...ids.map((r, i) => [r, T[0][i], T[1][i], T[2][i]].join(','))].join('\n');
  const t = ctx.TallyData.tableFromText(csv, 'Invented');
  const labels = { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }, { role: 'measure' }], sheet: { layout: 'wide', differs: 'given', paired: true } };
  ctx.TallySheet.applyMeta(t, { cols: [0, 1, 2, 3].map(() => ({ what: '', holds: '', unit: '', calc: null })), marks: {} }); ctx.TallyApp = { table: () => t };
  ctx.TallyHandover = Object.assign({}, ctx.TallyHandover, { forSheet: () => labels });
  ctx.TallyPlan = { subj: () => ({ one: 'rat', many: 'rats' }), groupsOf: () => ['T0', 'T1', 'T2'], unitShort: u => u, unitIsHolder: () => false, diffUnit: u => u, analysis: () => null };
  const d = ctx.TallyResult.gather({ plan: { answers: { measure: 'Blood glucose' } } });
  assert.equal(d.reason, undefined);
  assert.deepEqual(plain(d.order), ['T0', 'T1', 'T2']); assert.equal(d.rows.length, 15); assert.equal(d.measure, 'Blood glucose');
  assert.deepEqual(plain(d.rows.filter(x => x.value === '')).map(x => [x.id, x.group]), [['c', 'T1']]);
  /* the same record builds the run: the hand-over takes the wide sheet, the unit with the empty cell is left out */
  const b = H.build({ cols: d.sheet.cols, labels: d.sheet.labels, chosen: { id: 'friedman', factors: 'one' }, options: { order: d.order } });
  assert.equal(b.ok, true); assert.equal(b.unit.n, 4); assert.equal(b.unit.leftMissing, 1);
});

test('paired and repeated figures: dots with the mean (median for a rank test) and its bracket, thin grey lines joining the readings of each unit (Daniel, 2 Dec 2026), the x-axis title; the legends follow', async () => {
  const cols = [{ name: 'Before', cells: ['1', '2', '3', '4', '5', '6.5'] }, { name: 'After', cells: ['2.5', '4.1', '3.3', '7', '9', '8'] }];
  const call = async id => { const x = await page(cols, id, W2, 'Grip strength', 'Time', 'g'); const m = /<svg>(\[.*?\])<\/svg>/.exec(x.text); return { text: x.text, o: m ? JSON.parse(m[1])[0] : null }; };
  const t = await call('pairedt'), w = await call('wilcoxon');
  assert.equal(t.o.graph, 'dots'); assert.equal(t.o.unitLines, true); assert.equal(t.o.intervals, 'none'); assert.equal(t.o.points.spread, 'ties'); assert.equal(t.o.titles.x, 'Time'); assert.equal(t.o.average, undefined);
  assert.match(t.text, /Each dot is one mouse; tied values sit side by side. Grey lines join the readings of each mouse. Bold mark: mean\./); assert.ok(!/Lines join/.test(t.text));
  assert.equal(w.o.average, 'median'); assert.equal(w.o.intervals, 'none'); assert.match(w.text, /Grey lines join the readings of each mouse. Bold mark: median\./);
});

/* the Hodges-Lehmann interval is exact and its level is what the sample allows: not worded as a 95% CI below 95% (Hollander, Wolfe and Chicken 2014, sections 3.3 and 4.3) */
test('Hodges-Lehmann interval levels: 5 pairs 93.75%, 3 pairs 75%, 6 pairs reaches 95%; 3 against 3 gives 90%, 4 against 4 reaches 95%', async () => {
  const wide = n => { const d = [1.2, 2.9, 3.1, 4.8, 5.3, 7.7].slice(0, n); return [{ name: 'Before', cells: d.map(() => '10') }, { name: 'After', cells: d.map(v => String(10 + v)) }]; };
  const sentence = x => x.text.split('Hodges-Lehmann estimate')[1].split('Checks')[0].split('Matched-pairs rank-biserial correlation was')[0];   /* the rank-biserial's own 95% CI follows (job stats-g6-s1) */
  const p3 = await page(wide(3), 'wilcoxon', W2), p5 = await page(wide(5), 'wilcoxon', W2), p6 = await page(wide(6), 'wilcoxon', W2);
  assert.deepEqual([p3, p5, p6].map(x => x.r.primary.result.effect.achievedLevel), [0.75, 0.9375, 0.96875]);
  for (const [x, lvl, n] of [[p3, '75', 3], [p5, '93.75', 5]]) {
    assert.ok(!/95% CI/.test(sentence(x).split('V =')[0]), 'no 95% CI in the sentence');
    assert.match(x.text, new RegExp(`${lvl}% CI [\\d.−-]+ to [\\d.−-]+; 95% cannot be reached with ${n} pairs`));
  }
  assert.match(p6.text, /95% CI [\d.]+ to [\d.]+/); assert.ok(!/cannot be reached/.test(p6.text));
  /* two independent groups: 3 against 3 gives 90%, 4 against 4 reaches 95% */
  const two = async n => { const ctx = context();
    ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u };
    const a = Array.from({ length: n }, (_, i) => 1 + i * 1.1), b = Array.from({ length: n }, (_, i) => 5 + i * 1.3);
    const cols = [{ name: 'Group', cells: [...a.map(() => 'A'), ...b.map(() => 'B')] }, { name: 'Y', cells: [...a, ...b].map(String) }];
    const bd = H.build({ cols, labels: { cols: [{ role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'what' } }, chosen: { id: 'mannwhitney', factors: 'one' }, options: { order: ['A', 'B'] } });
    const r = await ctx.TallyEngineAdapter.run(A, bd);
    const result = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null, data: { measure: 'Y', unit: '', unitShort: '', measureCol: 'Y', groupCol: 'Group', order: ['A', 'B'], decimals: 1, entered: 2 * n, out: [], died: [], groups: r.input.groups, others: [], holder: '' },
      planned: { id: 'mannwhitney', test: 'mannwhitney', alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
    const host = { replaceChildren(...k) { this.kids = k; } };
    ctx.TallyResult.render(host, { project: { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, result, runs: [] }, save() {} });
    return { r, text: texts({ kids: host.kids }) }; };
  const m3 = await two(3), m4 = await two(4);
  assert.equal(m3.r.primary.result.effect.achievedLevel, 0.9); assert.ok(m4.r.primary.result.effect.achievedLevel > 0.95);
  assert.ok(!/typical difference [^;]*95% CI/.test(m3.text), 'no 95% CI worded for the difference, 3 against 3'); assert.match(m4.text, /typical difference [^()]*\(95% CI|95% CI/);
  assert.match(m3.text, /90% CI [\d.]+ to [\d.]+; 95% cannot be reached with 3 and 3 values/);
  assert.match(m4.text, /95% CI [\d.]+ to [\d.]+/); assert.ok(!/cannot be reached/.test(m4.text));
});
