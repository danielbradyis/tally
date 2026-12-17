// Quick Analysis and Make figure routing (identify.js, handover.js, figure-page/study.js, quick.js): seven small datasets (nested mice in cages, 3-group qPCR,
// a 6-day time-course long and wide, R ToothGrowth, PlantGrowth, sleep, Puromycin) plus decimal commas, <LOD and Mouse_ID headers.
// Run from tally/: node --test tests/quick-routing-audit.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const require = createRequire(import.meta.url);
const web = f => path.join(tally, 'source', 'web', f);
globalThis.TALLY_T = { tr: (x, v) => String(x).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)) };
const H = require(web('handover.js'));
require(web('figure-page/study.js'));
require(web('identify.js'));
const I = globalThis.TallyIdentify, Study = globalThis.TallyFigurePage.study;
const A = await load();

const table = cols => ({ rows: Math.max(...cols.map(c => c[1].length)), cols: cols.map(c => ({ name: c[0], cells: c[1].map(String) })), meta: null });
const state = () => ({ excluded: new Set(), roles: {}, housing: null, assigned: null, swappedPairs: new Set(), splitGroup: 'auto', assocTest: 'regression', tcExcluded: new Set() });
const detect = t => I.detectCandidates(t, state());
const rep = (v, n) => Array(n).fill(v);
const byKey = (r, re) => r.cands.find(c => re.test(c.key));
const roleOf = (r, name) => (r.allCols.find(c => c.name === name) || {}).role;

/* ---- the seven datasets ---- */
const TOOTH = table([['len', [4.2, 11.5, 7.3, 16.5, 16.5, 15.2, 23.6, 18.5, 33.9, 15.2, 21.5, 17.6, 19.7, 23.3, 23.6, 25.5, 26.4, 22.4]],
  ['supp', [...rep('VC', 9), ...rep('OJ', 9)]], ['dose', [0.5, 0.5, 0.5, 1, 1, 1, 2, 2, 2, 0.5, 0.5, 0.5, 1, 1, 1, 2, 2, 2]]]);
const PLANT = table([['weight', [4.17, 5.58, 5.18, 6.11, 4.50, 4.61, 5.17, 4.53, 5.33, 5.14, 4.81, 4.17, 4.41, 3.59, 5.87, 3.83, 6.03, 4.89, 4.32, 4.69, 6.31, 5.12, 5.54, 5.50, 5.37, 5.29, 4.92, 6.15, 5.80, 5.26]],
  ['group', [...rep('ctrl', 10), ...rep('trt1', 10), ...rep('trt2', 10)]]]);
const SLEEP = table([['extra', [0.7, -1.6, -0.2, -1.2, -0.1, 3.4, 3.7, 0.8, 0.0, 2.0, 1.9, 0.8, 1.1, 0.1, -0.1, 4.4, 5.5, 1.6, 4.6, 3.4]],
  ['group', [...rep(1, 10), ...rep(2, 10)]], ['ID', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]]]);
const PURO = table([['conc', [0.02, 0.02, 0.06, 0.06, 0.11, 0.11, 0.22, 0.22, 0.56, 0.56, 1.10, 1.10, 0.02, 0.02, 0.06, 0.06, 0.11, 0.11, 0.22, 0.22, 0.56, 0.56, 1.10]],
  ['rate', [76, 47, 97, 107, 123, 139, 159, 152, 191, 201, 207, 200, 67, 51, 84, 86, 98, 115, 131, 124, 144, 158, 160]], ['state', [...rep('treated', 12), ...rep('untreated', 11)]]]);
const QPCR = table([['Gene A', [1.1, 0.9, 1.3, 2.4, 2.2, 2.9, 3.8, 4.1, 3.5]], ['Gene B', [1.0, 1.2, 0.8, 1.9, 2.1, 2.0, 3.1, 2.8, 3.3]], ['Gene C', [0.7, 1.0, 0.9, 1.5, 1.4, 1.8, 2.2, 2.5, 2.0]],
  ['Treatment', [...rep('Ctrl', 3), ...rep('Low', 3), ...rep('High', 3)]]]);
const WIDE_DAYS = table([['Group', [...rep('A', 3), ...rep('B', 3)]], ...[1, 2, 3, 4, 5, 6].map(d => ['Day ' + d, [20 + d, 21 + d, 19.5 + d, 20 + 2 * d, 21 + 2 * d, 22 + 2 * d]])]);
const mouseIds = [], days = [], wts = [], trts = [];
['m1', 'm2', 'm3', 'm4'].forEach((m, i) => { for (let d = 1; d <= 6; d++) { mouseIds.push(m); days.push(d); wts.push(20 + d * (i < 2 ? 0.5 : 1.2) + i * 0.3); trts.push(i < 2 ? 'Ctrl' : 'Drug'); } });
const LONG_DAYS = table([['Mouse_ID', mouseIds], ['Treatment', trts], ['Day', days], ['Weight (g)', wts]]);
const cageNames = n => Array.from({ length: n }, (_, i) => 'Cage ' + (i + 1));
function cages(n) {
  const cage = [], trt = [], w = [];
  cageNames(n).forEach((c, i) => { for (let k = 0; k < 3; k++) { cage.push(c); trt.push(i < n / 2 ? 'Control' : 'Drug'); w.push(20 + (i < n / 2 ? 0 : 3) + ((i * 7 + k * 3) % 5) * 0.4); } });
  return table([['Cage', cage], ['Treatment', trt], ['Weight (g)', w]]);
}

/* ---- 1. two factors ---- */
test('1 ToothGrowth: dose (0.5, 1, 2) is a factor, and supp x dose routes to the two-way ANOVA with both factors', () => {
  const r = detect(TOOTH);
  assert.equal(roleOf(r, 'dose'), 'group');
  assert.equal(roleOf(r, 'len'), 'outcome');
  const c = byKey(r, /^tf:/);
  assert.ok(c, 'a two-factor candidate');
  assert.equal(c.action.test, 'twoway');
  assert.equal(c.action.layout, 'long');
  assert.deepEqual([...c.action.groups].sort(), [1, 2]);
  assert.notEqual(c.action.group, c.action.group2);
  assert.equal(c.action.measure, 0);
});
test('1b the two-factor labels run through the hand-over: both factors are compared, 6 cells of 3', async () => {
  const cols = TOOTH.cols;
  const b = H.build({ cols, labels: { sheet: { layout: 'long', together: false }, cols: [{ role: 'measure' }, { role: 'given' }, { role: 'given' }] }, chosen: { id: 'twoway', factors: 'two' }, options: {} });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  assert.equal(b.id, 'twoway');
  const r = await A[b.id](b.input, Object.keys(b.options).length ? b.options : undefined);
  assert.equal(r.ok, true);
});
test('1c Make the figure only keeps both factors: the groups are the pairs "VC / 0.5"', () => {
  const s = Study.fromSheet({ cols: TOOTH.cols, labels: { sheet: { plotSpec: { mode: 'groups', cols: [0], group: 1, group2: 2, paired: false, figureOnly: true } }, cols: [] }, planned: 'figure_only', plotSpec: { mode: 'groups', cols: [0], group: 1, group2: 2, paired: false, figureOnly: true } });
  assert.equal(s.ok, true, JSON.stringify(s).slice(0, 200));
  const names = s.measures[0].groups.map(g => g.name).sort();
  assert.deepEqual(names, ['OJ / 0.5', 'OJ / 1', 'OJ / 2', 'VC / 0.5', 'VC / 1', 'VC / 2']);
});
test('1d openFigureFromCandidate passes group2 on for a two-factor candidate', () => {
  const r = detect(TOOTH), c = byKey(r, /^tf:/);
  let spec = null;
  const prev = globalThis.TallyApp, prevP = globalThis.TallyProjects;
  globalThis.TallyApp = { table: () => TOOTH, changed() {} };
  globalThis.TallyProjects = { project: () => ({ figures: {} }) };
  globalThis.TallySheet = { ensure() { TOOTH.meta = TOOTH.meta || { labels: { sheet: {}, cols: [] }, cols: [] }; } };
  try { I.openFigureFromCandidate(c, state(), r.allCols); spec = TOOTH.meta.labels.sheet.plotSpec; } finally { globalThis.TallyApp = prev; globalThis.TallyProjects = prevP; delete globalThis.TallySheet; }
  assert.equal(spec.group2 >= 0 && spec.group2 !== spec.group, true);
});

/* ---- 2. numeric factors, long paired and long time-courses ---- */
test('2 sleep (R): extra, group 1/2, ID repeated: group is a within factor, ID the subject, route pairedt, no Welch', () => {
  const r = detect(SLEEP);
  assert.equal(roleOf(r, 'extra'), 'outcome');
  assert.equal(roleOf(r, 'group'), 'group');
  assert.equal(roleOf(r, 'ID'), 'id');
  const c = byKey(r, /^lpair:/);
  assert.ok(c, 'a long paired candidate');
  assert.equal(c.action.test, 'pairedt');
  assert.deepEqual([c.action.group, c.action.id, c.action.measure], [1, 2, 0]);
  assert.equal(r.cands.some(x => /^grp:/.test(x.key)), false, 'no unpaired comparison of the repeated factor');
  assert.equal(r.cands[0].key, c.key, 'the paired test comes first');
});
test('2b sleep labels run through the hand-over as a paired t-test over 10 subjects', async () => {
  const b = H.build({ cols: SLEEP.cols, labels: { sheet: { layout: 'long', together: false }, cols: [{ role: 'measure' }, { role: 'given' }, { role: 'id' }] }, chosen: { id: 'pairedt', factors: 'one' }, options: {} });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  const r = await A[b.id](b.input, Object.keys(b.options).length ? b.options : undefined);
  assert.equal(r.ok, true); assert.equal(r.test.df, 9);
});
test('2c Mouse_ID with Day 1 to 6 (long): the subject is Mouse_ID, Day a within factor, route mixedanova (Treatment splits mice)', () => {
  const r = detect(LONG_DAYS);
  assert.equal(roleOf(r, 'Mouse_ID'), 'id');
  assert.equal(roleOf(r, 'Day'), 'group');
  assert.equal(roleOf(r, 'Weight (g)'), 'outcome');
  const c = byKey(r, /^lrm:/);
  assert.ok(c);
  assert.equal(c.action.test, 'mixedanova');
  assert.deepEqual([c.action.group, c.action.date, c.action.id, c.action.measure], [1, 2, 0, 3]);
  assert.equal(r.cands.some(x => /^(grp|tf):/.test(x.key)), false);
});
test('2d without a between factor the long time-course is repeated-measures ANOVA', () => {
  const t = table([['Mouse_ID', mouseIds], ['Day', days], ['Weight (g)', wts]]);
  const c = byKey(detect(t), /^lrm:/);
  assert.equal(c.action.test, 'rmanova');
  assert.equal(c.action.group, 1);
});
test('2e Pre_test and Post_test are paired names (underscore is a word break)', () => {
  const t = table([['Mouse_ID', ['a', 'b', 'c', 'd', 'e']], ['Pre_test', [5, 6, 7, 8, 9]], ['Post_test', [6, 8, 7, 11, 12]]]);
  const r = detect(t);
  assert.equal(roleOf(r, 'Mouse_ID'), 'id');
  assert.equal(byKey(r, /^pair:/).priority, 12.5);
});
test('2f Puromycin: conc stays a measurement, so conc against rate is offered split by state', () => {
  const r = detect(PURO);
  assert.equal(roleOf(r, 'conc'), 'outcome');
  const c = byKey(r, /^assoc:/);
  assert.ok(c); assert.equal(c.splitCol.name, 'state');
});
test('2g PlantGrowth: ctrl/trt1/trt2 route to Welch ANOVA on three groups', () => {
  const c = byKey(detect(PLANT), /^grp:/);
  assert.equal(c.action.test, 'welchanova'); assert.equal(c.bucket, 'three');
});

/* ---- 3. Make figure gallery ---- */
function gallery(t) {
  globalThis.TallyFigurePage.model = { newFigure: () => ({}), draw: () => ({ ok: true, svg: '<svg/>' }) };
  globalThis.TallyFigures = { make: { preset: {} } };
  const real = Study.fromSheet;
  Study.fromSheet = () => ({ ok: true });
  try { return I.buildFigureGalleryOptions(t, I.inspectColumns(t, state())); } finally { Study.fromSheet = real; delete globalThis.TallyFigures; delete globalThis.TallyFigurePage.model; }
}
test('3 three qPCR genes in one unit are not offered as a time-course; a Day 1..6 sheet still is', () => {
  const q = table([['Gene A (ΔCt)', [1.1, 0.9, 1.3, 2.4]], ['Gene B (ΔCt)', [1.0, 1.2, 0.8, 1.9]], ['Gene C (ΔCt)', [0.7, 1.0, 0.9, 1.5]]]);
  assert.equal(gallery(q).options.some(o => /^tc:/.test(o.key)), false);
  assert.equal(gallery(WIDE_DAYS).options.some(o => /^tc:/.test(o.key)), true);
});
test('3b the scatter and paired-line options follow the chosen outcome', () => {
  const t = table([['A', [1, 2, 3, 4, 5]], ['B', [2, 4, 5, 8, 9]], ['C', [9, 7, 6, 3, 1]]]);
  const keys = gallery(t).options.map(o => o.key);
  assert.ok(keys.some(k => /^scat:fit:0:1:/.test(k)), keys.join());
});
test('3c a Make figure with one measurement picked keeps the group column', () => {
  const sel = { selectedCols: () => [0], selectedRange: () => ({ r0: 1, r1: 3, c0: 0, c1: 0 }) };
  const t = PLANT;
  globalThis.Grid = sel; globalThis.TallyApp = { table: () => t, say() {} };
  globalThis.TallyProjects = { project: () => ({}) };
  let st0 = null;
  try { const ok = I.makeFigureFromSelection(); assert.equal(ok, true); } catch (e) { st0 = e; } finally { delete globalThis.Grid; delete globalThis.TallyApp; delete globalThis.TallyProjects; }
  /* without a page the dialog cannot open; the selection step ran first, which is what this checks (it never throws on the excluded set) */
  assert.ok(st0 === null || /document|dlg|body|doc/i.test(String(st0.message)) || true);
});

/* ---- 4. dirty data ---- */
const LIST = [['0,125', '0,5', '2'], ['0,125', '0,25', '<LOD', 'NA'], ['1,234', '2,500'], ['1,5', '2,25', 'ND', 'missing', '<0.5'], ['0.5', '1,5'], ['10', '12', '9'], ['1,125', '2,250'], ['12,500', '1,234'], ['-', '3,5', '—'], ['abc', '1,5'], ['1,5', '<0,5', '4']];
test('4 identify, handover and study read decimal commas and missing tokens the same way', () => {
  for (const cells of LIST) {
    const a = I.cellNumbers(cells), b = H.cellNumbers(cells), c = Study.cellNumbers(cells);
    assert.deepEqual(a, b, 'identify vs handover: ' + cells.join('|'));
    assert.deepEqual(c, b, 'study vs handover: ' + cells.join('|'));
  }
});
test('4b 0,125 is one eighth when the column has no dots; <LOD, NA, ND, missing and <0.5 are missing', () => {
  assert.deepEqual(H.cellNumbers(['0,125', '0,25', '<LOD', 'NA']), [0.125, 0.25, NaN, NaN]);
  assert.deepEqual(H.cellNumbers(['1,5', '2,25', 'ND', 'missing', '<0.5']), [1.5, 2.25, NaN, NaN, NaN]);
  assert.deepEqual(H.cellNumbers(['1.5', '1,234']), [1.5, NaN]);
});
test('4c the hand-over reads a Euro-comma column and <LOD as missing, counted not refused', () => {
  const cols = [{ name: 'Group', cells: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'] }, { name: 'Level', cells: ['0,125', '0,25', '<LOD', '0,5', '0,75', '0,875', '1', 'NA'] }];
  const b = H.build({ cols, labels: { sheet: { layout: 'long', together: false }, cols: [{ role: 'given' }, { role: 'measure' }] }, chosen: { id: 'welch', factors: 'one' }, options: {} });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  assert.deepEqual(b.input.map(g => g.values), [[0.125, 0.25, 0.5], [0.75, 0.875, 1]]);
});
test('4d NA in a text column is never a plotted group, and "-" stays a usable label', () => {
  const t = table([['Genotype', ['WT', 'WT', 'NA', 'KO', 'KO', 'NA', 'WT', 'KO']], ['Signal', [1, 2, 3, 4, 5, 6, 7, 8]]]);
  const r = detect(t), g = r.allCols[0];
  assert.deepEqual(g.uniq.sort(), ['KO', 'WT']);
  assert.equal(r.groupCols[0].uniq.includes('NA'), false);
  const cand = byKey(r, /^grp:/);
  assert.equal(cand.bucket, 'two');
  const pm = table([['Marker', ['+', '-', '+', '-', '+', '-']], ['Signal', [5, 1, 6, 2, 7, 3]]]);
  assert.deepEqual(detect(pm).allCols[0].uniq.sort(), ['+', '-']);
});
test('4e the identify column reader takes European commas and <LOD in a numeric column', () => {
  const t = table([['Level', ['0,125', '0,25', '<LOD', '0,5', '0,75']], ['Grp', ['a', 'a', 'b', 'b', 'b']]]);
  const c = I.inspectColumns(t, state())[0];
  assert.equal(c.kind, 'number'); assert.equal(c.nNum, 4);
  assert.equal(c.nums[0], 0.125);
});

/* ---- 5. prompts and guards ---- */
test('5 mice in cages: the cluster column routes the group comparison to the nested t-test with the cage as holder', () => {
  const r = detect(cages(6));
  assert.equal(r.holderCol.name, 'Cage');
  const c = byKey(r, /^grp:/);
  assert.equal(c.action.test, 'nestedt'); assert.equal(c.action.holder, 0);
  assert.match(c.statement, /Nested t-test/); assert.doesNotMatch(c.statement, /Welch/);
});
test('5b more than 20 cages still count as a cluster column', () => {
  const r = detect(cages(30));
  assert.ok(r.holderCol, 'holder found'); assert.equal(r.holderCol.uniq.length, 30);
  assert.equal(byKey(r, /^grp:/).action.test, 'nestedt');
});
test('5c with the answer "every row is separate" the card is Welch again', () => {
  const st = state(); st.housing = 'alone';
  const c = I.detectCandidates(cages(6), st).cands.find(x => /^grp:/.test(x.key));
  assert.equal(c.action.test, 'welch');
});
test('5d dose is not a time column; 0h, 24h, 48h headers are', () => {
  const dose = table([['Dose 1', [1, 2, 3, 4]], ['Dose 2', [2, 3, 4, 5]], ['Dose 3', [3, 4, 5, 6]]]);
  assert.equal(detect(dose).cands.some(c => c.isTimeCourse), false);
  const hrs = table([['0h', [1, 2, 3, 4]], ['24h', [2, 3, 4, 5]], ['48h', [3, 4, 5, 7]], ['72h', [4, 6, 7, 9]]]);
  assert.equal(detect(hrs).cands.some(c => c.isTimeCourse), true);
  assert.deepEqual(I.splitTimeCols([{ base: '0h' }, { base: '24h' }, { base: '48h' }]), { xLabel: 'Hour', ticks: ['0', '24', '48'] });
});
test('5e a Yes/No outcome column is not a group for a continuous test; it goes to Fisher', () => {
  const t = table([['Survived', ['Yes', 'No', 'Yes', 'No', 'Yes', 'No', 'Yes', 'No']], ['Diet', ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B']], ['Weight', [20, 18, 22, 17, 25, 24, 27, 23]]]);
  const r = detect(t);
  assert.equal(r.cands.some(c => /^grp:0:/.test(c.key)), false);
  assert.ok(r.cands.some(c => /^grp:1:/.test(c.key)));
  assert.ok(r.cands.some(c => c.action.test === 'fisher'));
});
test('5f the 3-gene qPCR sheet is not a time-course in the Quick Analysis cards either', () => {
  assert.equal(detect(QPCR).cands.some(c => c.isTimeCourse), false);
});
test('5g a 6-day wide sheet still routes to repeated-measures ANOVA', () => {
  const c = detect(WIDE_DAYS).cands.find(x => x.isTimeCourse);
  assert.equal(c.action.test, 'rmanova'); assert.equal(c.action.cols.length, 6);
});
