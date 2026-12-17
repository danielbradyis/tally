// Connected labels (job connected-labels, 1 Dec 2026; Daniel 1 Dec: "the figure axis labels are to come from the subject
// headline bar ... Everything's meant to be connected"). Map: docs/jobs/connected-labels/MAP.md.
// Part 1 pins the connections that worked before the job; later parts test the one source (source/web/names.js).
// Run: node --test tests/connected-labels.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', 'handover.js']) require(web(f));
if (fs.existsSync(web('names.js'))) require(web('names.js'));
for (const f of ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'compact-grid.js', 'panel.js']) require(web('figures/' + f));
for (const f of ['page-model.js', 'study.js']) require(web('figure-page/' + f));
require(web('figure-layouts.js'));
const Adapter = require(web('engine-adapter.js'));
const W = require(web('report-writer.js'));
const Report = require(web('report-page.js'));
const D = globalThis.TallyData, X = globalThis.TallySheet, H = globalThis.TallyHandover, FP = globalThis.TallyFigurePage;
const A = await load();
globalThis.TALLY_FIGURE_PRESET = JSON.parse(fs.readFileSync(web('figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
globalThis.TallyFigures.make.preset = globalThis.TALLY_FIGURE_PRESET;
globalThis.TallyReport.raster = async () => new Uint8Array([137, 80, 78, 71]);

const CSV = ['Plant,Treatment,Height (cm)',
  'P1,Control,10.1', 'P2,Control,10.9', 'P3,Control,9.8', 'P4,Control,11.2', 'P5,Control,10.4', 'P6,Control,10.2',
  'P7,Fertiliser,12.9', 'P8,Fertiliser,13.8', 'P9,Fertiliser,12.2', 'P10,Fertiliser,13.1', 'P11,Fertiliser,12.5', 'P12,Fertiliser,13.0'].join('\n');
const LABELS = { sheet: { layout: 'long', readings: 'one', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit: 'cm', sort: 'number' }] };
const table = (csv = CSV) => {
  const t = D.tableFromText(csv, 'Plants');
  X.applyMeta(t, { cols: [{ holds: 'Animal code' }, { holds: 'Group' }, { holds: 'Measurement', unit: 'cm' }], marks: {}, labels: JSON.parse(JSON.stringify(LABELS)) });
  return t;
};
const AT = '2026-12-01T10:00:00.000Z';
const project = extra => Object.assign({ id: 'p-1', name: 'Plants', title: 'Plants', plan: { answers: { groups: ['Control', 'Fertiliser'], org: 'plant', measure: 'Height' }, sealed: null },
  result: { ok: true, at: AT, planned: { id: 'welch', test: 'welch', alpha: 0.05, pairs: 1, control: '' }, primary: { test: 'welch', result: { ok: true } } },
  runs: [{ at: AT, test: 'welch', name: 'welch', alpha: 0.05, control: '', pairs: 1, p: null, shown: '', dataSha: null, planSha: null, reason: '' }] }, extra);
async function doc(t, p) {
  const c = await Report.compute(t, p, A, Adapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  return { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
}
const texts = svg => [...svg.matchAll(/>([^<>]+)<\/text>/g)].map(m => m[1]);
const words = x => JSON.stringify(x);
/* the words of a figure as read: a group name may wrap onto two lines (axis-text job, 1 Dec 2026) */
const said = svg => texts(svg).join(' ');

/* ---- part 1: connections that worked before the job ---- */
test('pin: a unit typed in the label rows is the title row\'s unit (one field)', () => {
  const t = table();
  X.setLabel(t, 2, 'unit', 'mm');
  assert.equal(t.cols[2].name, 'Height (mm)');
  assert.equal(t.meta.cols[2].unit, 'mm');
});
test('pin: the Figures page measure is the title row\'s name and unit', () => {
  const t = table(), s = FP.study.forProject(project(), t, A);
  assert.equal(s.ok, true);
  assert.equal(s.measures[0].name, 'Height');
  assert.equal(s.measures[0].unit, 'cm');
  assert.equal(FP.model.titleOf(s.measures[0]), 'Height (cm)');
  assert.equal(s.given, 'Treatment');
});
test('pin: the report names the measure and the groups\' column from the title row', async () => {
  const d = await doc(table(), project());
  assert.equal(d.inputs.plan.measures[0].name, 'Height');
  assert.equal(d.inputs.plan.measures[0].unit, 'cm');
  assert.equal(d.inputs.plan.factor.one, 'treatment');
  const f = Report.figure1(d, 183);
  assert.equal(f.ok, true);
  assert.ok(texts(f.svg).includes('Height (cm)'), texts(f.svg).join('|'));
});

/* ---- part 2: one source (names.js) for the Figures page, the Result page, the report and the Word file ---- */
const N = globalThis.TallyNames;
const figSvg = (t, p) => { const s = FP.study.forProject(p, t, A); const r = FP.model.draw(FP.model.start(s).figures[0], s, globalThis.TallyFigures); assert.equal(r.ok, true, String(r.reason)); return r.svg; };
test('a title changed in the title row reaches the Figures page, the report, its figure and the Word file', async () => {
  const t = table(); X.setTitles(t, 2, ['Stem height (mm)']);
  assert.deepEqual(N.measure(t, 2), { name: 'Stem height', unit: 'mm', title: 'Stem height (mm)' });
  assert.ok(texts(figSvg(t, project())).includes('Stem height (mm)'));
  const d = await doc(t, project());
  assert.equal(d.inputs.plan.measures[0].name, 'Stem height');
  assert.equal(d.inputs.plan.measures[0].unit, 'mm');
  const f = Report.figure1(d, 183);
  assert.ok(texts(f.svg).includes('Stem height (mm)'), texts(f.svg).join('|'));
  assert.ok(words(d.report).includes('Stem height'));
  const blocks = await Report.wordBlocks(d, 'report', project());
  assert.ok(words(blocks).includes('Stem height'));
});
test('the x axis is titled by the group column\'s title, on the Figures page and in the report figure', async () => {
  const t = table();
  assert.equal(N.given(t, 1), 'Treatment');
  assert.ok(texts(figSvg(t, project())).includes('Treatment'));
  const f = Report.figure1(await doc(t, project()), 183);
  assert.ok(texts(f.svg).includes('Treatment'), texts(f.svg).join('|'));
  X.setTitles(t, 1, ['Diet']);
  assert.ok(texts(figSvg(t, project())).includes('Diet'));
});
test('a group renamed keeps its cells and numbers; the figure, report text and Word file show the new name, escaped', async () => {
  const t = table(), before = JSON.stringify(t.cols), plain = await doc(table(), project());
  assert.equal(N.setGroup(t, 1, 'Fertiliser', 'Feed <N & P>'), true);
  assert.equal(JSON.stringify(t.cols), before, 'no cell changed');
  const d = await doc(t, project());
  assert.deepEqual(d.inputs.results.m2.input.groups.map(g => g.values), plain.inputs.results.m2.input.groups.map(g => g.values));
  assert.equal(JSON.stringify(d.inputs.results.m2.primary.result.p), JSON.stringify(plain.inputs.results.m2.primary.result.p));
  assert.deepEqual(d.inputs.results.m2.input.groups.map(g => g.name), ['Control', 'Feed <N & P>']);
  assert.ok(words(d.report).includes('Feed <N & P>'));
  const svg = Report.figure1(d, 183).svg;
  assert.ok(said(svg).includes('Feed &lt;N &amp; P&gt;') && !svg.includes('<N & P>'), 'escaped in the figure');
  const fs2 = figSvg(t, project());
  assert.ok(said(fs2).includes('Feed &lt;N &amp; P&gt;') && !fs2.includes('<N & P>'));
  N.setGroup(t, 1, 'Fertiliser', 'Fertiliser');
  assert.equal(t.meta.cols[1].shown, undefined, 'its own value undoes the rename');
});
test('the control is named as the user named it in the plan; Tally adds no words', async () => {
  const t = table(CSV.replace(/,Control,/g, ',ctrl ,'));
  const keep = globalThis.TallyPlan;
  globalThis.TallyPlan = { analysis: () => ({ control: 'Ctrl' }) };
  try {
    const answers = { flow: { choice: { controlNamed: true } } };
    assert.equal(N.controlOf(answers), 'Ctrl');
    assert.equal(N.controlOf({ flow: { choice: { controlNamed: false } } }), '', 'a described control is not a name');
    assert.equal(N.group(t, 1, 'ctrl', 'Ctrl'), 'Ctrl');
    assert.equal(N.group(t, 1, 'Fertiliser', 'Ctrl'), 'Fertiliser');
    const p = project(); p.plan.answers = Object.assign({}, p.plan.answers, answers, { groups: [] });
    const names = texts(figSvg(t, p));
    assert.ok(names.includes('Ctrl') && !names.some(x => /control/i.test(x)), names.join('|'));
  } finally { globalThis.TallyPlan = keep; }
});
test('a sheet saved before the job opens unchanged; a damaged record of names is dropped', () => {
  const t = table(), m = JSON.parse(JSON.stringify(t.meta));
  const t2 = D.tableFromText(CSV, 'Plants'); X.applyMeta(t2, m);
  assert.equal(t2.meta.cols[1].shown, undefined);
  assert.deepEqual(N.groupMap(t2, 1, ['Control', 'Fertiliser'], ''), new Map());
  m.cols[1].shown = { Control: 'Water', Fertiliser: 5, ['x'.repeat(400)]: 'long key', __proto__x: '<i>' };
  const t3 = D.tableFromText(CSV, 'Plants'); X.applyMeta(t3, m);
  assert.deepEqual(Object.keys(t3.meta.cols[1].shown).sort(), ['Control', '__proto__x']);
  assert.equal(N.group(t3, 1, 'Control', ''), 'Water');
  assert.equal(N.group(t3, 1, 'toString', ''), 'toString', 'only own entries');
});
test('the Result page shows the labels of the one source when it is drawn; the kept result is not changed', async () => {
  const { context } = await import('./result-registry-render.mjs');
  const ctx = context(), vm = await import('node:vm');
  for (const f of ['data.js', 'sheet.js', 'names.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  const t = ctx.TallyData.tableFromText(CSV, 'Plants');
  ctx.TallySheet.applyMeta(t, JSON.parse(JSON.stringify(table().meta)));
  ctx.TallyApp.table = () => t;
  const result = { ok: true, data: { groupCol: 'Treatment', measureCol: 'Height (cm)', order: ['Control', 'Fertiliser'], measure: 'Height', unitShort: 'cm', groups: [{ name: 'Control', values: [1, 2] }, { name: 'Fertiliser', values: [3, 4] }] },
    primary: { test: 'welch', result: { p: 0.01, groups: [{ name: 'Control', mean: 1.5 }, { name: 'Fertiliser', mean: 3.5 }] } } };
  const p = { plan: { answers: {} }, result };
  const kept = JSON.stringify(result);
  ctx.TallyNames.setGroup(t, 1, 'Fertiliser', 'Feed');
  t.cols[2].name = 'Height (cm)'; ctx.TallySheet.setLabel(t, 2, 'unit', 'mm');   /* the unit renamed in the label rows: the column is now "Height (mm)" */
  const s = ctx.TallyResult.shown(p);
  assert.deepEqual(s.result.data.order, ['Control', 'Feed']);
  assert.deepEqual(s.result.primary.result.groups.map(g => g.name), ['Control', 'Feed']);
  assert.equal(s.result.primary.result.groups[1].mean, 3.5);
  assert.equal(JSON.stringify(result), kept, 'the kept result is unchanged');
  /* the column was renamed after the run: its stored measure stays until it is run again */
  assert.equal(s.result.data.measure, 'Height');
});

/* ---- part 3: edits on the Figures page go back to the one source ---- */
require(web('figure-page/tabs.js'));
const findAll = (n, f, out = []) => { if (Array.isArray(n)) n.forEach(k => findAll(k, f, out)); else if (n && typeof n === 'object') { if (f(n)) out.push(n); findAll(n.kids, f, out); } return out; };
function tabApi(t, p, calls) {
  const study = FP.study.forProject(p, t, A), page = FP.model.start(study);
  const h = (tag, attrs, ...kids) => { const n = { tag, attrs: Object.assign({}, attrs), kids: kids.flat(Infinity).filter(x => x !== null && x !== undefined) }; Object.defineProperty(n, 'setAttribute', { value: (k, v) => { n.attrs[k] = v; } }); return n; };
  const names = { title: (col, text) => { calls.push(['title', col, text]); N.setTitle(t, col, text); }, group: (col, value, text) => { calls.push(['group', col, value, text]); N.setGroup(t, col, value, text); } };
  return { h, tr: (x, v) => globalThis.TALLY_T.tr(x, v), page, fig: () => page.figures[page.current], ui: { axis: 'y', panel: 0 }, study, change: fn => fn(page), render() {}, last: () => null, names };
}
const box = (nodes, label) => findAll(nodes, n => n.tag === 'input' && n.attrs['aria-label'] === label)[0];
test('a y title typed on the Figures page becomes the sheet\'s title, so the figure, report and sheet all show it', async () => {
  const t = table(), calls = [], api = tabApi(t, project(), calls);
  const y = box(FP.tabs.axes(api), 'y title');
  assert.equal(y.attrs.value, 'Height (cm)');
  y.attrs.onchange({ target: { value: 'Body mass (g)' } });
  assert.deepEqual(calls, [['title', 2, 'Body mass (g)']]);
  assert.equal(t.cols[2].name, 'Body mass (g)');
  assert.equal(X.title(t, 2)[0], 'Body mass (g)', 'the sheet\'s title row');
  assert.equal(t.meta.cols[2].unit, 'g');
  assert.equal(api.fig().panels[0].d.titles && api.fig().panels[0].d.titles.y, undefined, 'nothing kept in the figure to hide the sheet\'s title');
  assert.ok(texts(figSvg(t, project())).includes('Body mass (g)'));
  const d = await doc(t, project());
  assert.ok(texts(Report.figure1(d, 183).svg).includes('Body mass (g)'));
  assert.ok(words(d.report).includes('Body mass'));
});
test('an x title typed on the Figures page renames the group column; empty hides it on that figure only', () => {
  const t = table(), calls = [], api = tabApi(t, project(), calls); api.ui.axis = 'x';
  const x = box(FP.tabs.axes(api), 'x title');
  assert.equal(x.attrs.value, 'Treatment');
  x.attrs.onchange({ target: { value: 'Feed' } });
  assert.equal(t.cols[1].name, 'Feed');
  assert.equal(api.fig().panels[0].d.titles.x, null);
  box(FP.tabs.axes(api), 'x title').attrs.onchange({ target: { value: '' } });
  assert.equal(api.fig().panels[0].d.titles.x, '');
  assert.equal(t.cols[1].name, 'Feed', 'the sheet keeps its title');
});
test('a group renamed in the key is renamed everywhere; its cells and the match with its rows stay', async () => {
  const t = table(), calls = [], api = tabApi(t, project(), calls), cells = JSON.stringify(t.cols);
  api.fig().key.show = true;
  const k = box(FP.tabs.caption(api), 'Name 2');
  assert.equal(k.attrs.value, 'Fertiliser');
  k.attrs.onchange({ target: { value: 'NPK feed' } });
  assert.deepEqual(calls, [['group', 1, 'Fertiliser', 'NPK feed']]);
  assert.equal(JSON.stringify(t.cols), cells);
  assert.ok(!(api.fig().legend.names || []).some(Boolean), 'not kept as a key-only name');
  const s = FP.study.forProject(project(), t, A);
  assert.deepEqual(s.measures[0].groups.map(g => [g.name, g.value, g.values.length]), [['Control', 'Control', 6], ['NPK feed', 'Fertiliser', 6]]);
  const d = await doc(t, project());
  assert.ok(said(Report.figure1(d, 183).svg).includes('NPK feed'));
  assert.ok(words(await Report.wordBlocks(d, 'report', project())).includes('NPK feed'));
  assert.equal(t.meta.cols[1].shown.Fertiliser, 'NPK feed', 'kept with the sheet');
});
test('a title another column already has is refused: two columns never share a name', () => {
  const t = table();
  assert.equal(N.setTitle(t, 2, 'Treatment'), false);
  assert.equal(t.cols[2].name, 'Height (cm)');
});
test('a figure saved before the job, with its own y title and key names, opens as it was', () => {
  const t = table(), s = FP.study.forProject(project(), t, A), fig = FP.model.start(s).figures[0];
  fig.panels[0].d.titles = { y: 'Old title' }; fig.key.show = true; fig.legend = { names: ['Water', null] };
  const r = FP.model.draw(fig, s, globalThis.TallyFigures);
  assert.ok(texts(r.svg).includes('Old title') && texts(r.svg).includes('Water'));
});

/* ---- part 4: the control as the user named it ---- */
test('the Result page names the control as the user typed it in the plan, and the comparison still finds its group', async () => {
  const { context } = await import('./result-registry-render.mjs');
  const ctx = context(), vm = await import('node:vm');
  for (const f of ['data.js', 'sheet.js', 'names.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  const t = ctx.TallyData.tableFromText(CSV.replace(/,Control,/g, ',untreated,'), 'Plants');
  ctx.TallySheet.applyMeta(t, JSON.parse(JSON.stringify(table().meta)));
  ctx.TallyApp.table = () => t;
  ctx.TallyPlan.analysis = () => ({ control: 'Untreated' });
  const result = { ok: true, data: { groupCol: 'Treatment', measureCol: 'Height (cm)', order: ['untreated', 'Fertiliser'], groups: [{ name: 'untreated', values: [1] }, { name: 'Fertiliser', values: [2] }] },
    planned: { id: 'welch', control: 'untreated' }, primary: { test: 'welch', result: { groups: [{ name: 'untreated' }, { name: 'Fertiliser' }], control: 0 } } };
  const p = { plan: { answers: { flow: { choice: { controlNamed: true } } } }, result };
  const s = ctx.TallyResult.shown(p);
  assert.deepEqual(s.result.data.order, ['Untreated', 'Fertiliser']);
  assert.equal(s.result.planned.control, 'Untreated');
  assert.equal(s.result.primary.result.control, 0, 'an index is never relabelled');
  assert.equal(result.data.order[0], 'untreated', 'the kept record still matches its rows');
  p.plan.answers.flow.choice.controlNamed = false;
  assert.deepEqual(ctx.TallyResult.shown(p).result.data.order, ['untreated', 'Fertiliser'], 'a control described, not named, adds nothing');
});

/* ---- part 5: every connection, end to end ---- */
test('one rename reaches the report tables, the Supplementary information and the Word tables; the data table keeps the cells', async () => {
  const t = table(); N.setGroup(t, 1, 'Control', 'Water only');
  const d = await doc(t, project());
  const tables = JSON.stringify([d.report, d.si].flatMap(r => JSON.stringify(r).match(/"rows":\[\[[^\]]*\]/g) || []));
  assert.ok(tables.includes('Water only'), 'a results table names the group as renamed');
  const blocks = await Report.wordBlocks(d, 'report', project());
  assert.ok(blocks.filter(b => b.kind === 'table').some(b => JSON.stringify(b).includes('Water only')));
  assert.ok(d.inputs.data.table.rows.some(r => r.includes('Control')), 'Table S1 is the datasheet as typed');
  const si = await Report.wordBlocks(d, 'si', project());
  assert.ok(Array.isArray(si));
});

/* ---- fix round (1 Dec 2026) ---- */
test('a figure edited on the Figures page is captioned once in the report: "Figure 1." is the report\'s own label, never twice', async () => {
  const t = table(), s = FP.study.forProject(project(), t, A), page = FP.model.start(s);
  const p = project({ figures: { edited: true, page } });
  const d = await doc(t, p);
  const f = Report.figure1(d, 183);
  assert.equal(f.ok, true);
  const cap = [].concat(f.caption).map(x => (typeof x === 'string' ? x : x.text)).join('');
  assert.doesNotMatch(cap, /^Figure 1\./, cap);
  assert.match(cap, /^Height by Treatment\./, cap);
  const blocks = await Report.wordBlocks(d, 'report', p), fig = blocks.find(b => b.kind === 'figure');
  const wcap = JSON.stringify(fig.caption);
  assert.equal((wcap.match(/Figure 1\./g) || []).length, 1, wcap);
});
test('the report and the figure name a measure with the same words, from names.js, the example\'s too; a title typed later wins in both', async () => {
  const csv = CSV.replace('Height (cm)', 'Cocoon (g)');
  const mk = () => { const t = D.tableFromText(csv, 'Plants'); X.applyMeta(t, { cols: [{ holds: 'Animal code' }, { holds: 'Group' }, { what: 'cocoon weight', holds: 'Measurement', unit: 'gram (g)' }], marks: {}, labels: JSON.parse(JSON.stringify(LABELS)) }); return t; };
  const p = () => Object.assign(project(), { plan: { answers: { groups: ['Control', 'Fertiliser'], org: 'plant', measure: 'Cocoon weight' }, sealed: null } });
  let t = mk();
  const both = async () => { const s = FP.study.forProject(p(), t, A), d = await doc(t, p()); return [FP.model.titleOf(s.measures[0]), d.inputs.plan.measures[0].name + ' (' + d.inputs.plan.measures[0].unit + ')', texts(Report.figure1(d, 183).svg).find(x => /\(g\)/.test(x))]; };
  assert.deepEqual(await both(), ['Cocoon weight (g)', 'Cocoon weight (g)', 'Cocoon weight (g)']);
  N.setTitle(t, 2, 'Cocoon mass (g)');
  assert.deepEqual(await both(), ['Cocoon mass (g)', 'Cocoon mass (g)', 'Cocoon mass (g)']);
});
test('a group renamed shows in the sheet, beside its value kept in grey, and in the right panel; the cell is unchanged', async () => {
  const t = table(); N.setGroup(t, 1, 'Fertiliser', 'NPK <feed>');
  assert.equal(N.renamed(t, 1, 'Fertiliser'), 'NPK <feed>');
  assert.equal(N.renamed(t, 1, 'Control'), '');
  assert.equal(N.renamed(t, 2, '10.1'), '', 'only the column it was renamed in');
  /* the sheet's cell (grid.js) and the panel's read-back (panel.js) use it: read from their source */
  const grid = fs.readFileSync(web('grid.js'), 'utf8'), panel = fs.readFileSync(web('panel.js'), 'utf8');
  assert.match(grid, /TallyNames\.renamed\(t, c, /);
  assert.match(panel, /TallyNames\.renamed\(t, t\.cols\.findIndex/);
  assert.equal(t.cols[1].cells[6], 'Fertiliser');
});
test('the right panel\'s read-back names a renamed group by its new name alone ("6 got Feed B", renamed "NPK feed": "6 got NPK feed")', async () => {
  const vm = await import('node:vm'), store = new Map();
  const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'names.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  const t = ctx.TallyData.tableFromText(CSV, 'Plants');
  ctx.TallySheet.applyMeta(t, JSON.parse(JSON.stringify(table().meta)));
  const before = ctx.TallyPanel.columns.readbackLines(t, {})[1];
  assert.match(before, /6 got Treatment Fertiliser/, before);
  ctx.TallyNames.setGroup(t, 1, 'Fertiliser', 'NPK <feed>');
  const after = ctx.TallyPanel.columns.readbackLines(t, {})[1];
  assert.match(after, /6 got NPK <feed>\.?$/, after);
  assert.doesNotMatch(after, /Treatment NPK|  /, after);
});
test('the sheet makes room for a renamed group: its column\'s fitted width measures the name and the value beside it', async () => {
  const vm = await import('node:vm');
  const ctx = vm.createContext({ console, localStorage: { getItem: () => null, setItem() {} } });
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'names.js', 'grid.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  const t = ctx.TallyData.tableFromText(CSV, 'Plants');
  ctx.TallySheet.applyMeta(t, JSON.parse(JSON.stringify(table().meta)));
  const seen = [], measure = x => { seen.push(String(x)); return String(x).length; };
  const before = ctx.Grid.fitWidth(t, 1, measure, 0);
  ctx.TallyNames.setGroup(t, 1, 'Fertiliser', 'NPK feed for growth');
  const after = ctx.Grid.fitWidth(t, 1, measure, 0);
  assert.ok(after > before, after + ' > ' + before);
  assert.ok(seen.includes('NPK feed for growth Fertiliser'), seen.slice(-3).join('|'));
  assert.equal(typeof ctx.Grid.fit, 'function', 'the page can fit a column after a rename');
});

/* ---- review fix (1 Dec 2026): a rename keeps the result ---- */
async function shellWith(t, project) {
  const vm = await import('node:vm'), timers = [];
  const ctx = vm.createContext({ console, TALLY_START_DASHBOARD: true, setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout: () => {}, localStorage: { getItem: () => null, setItem() {} }, document: { getElementById: () => null } });
  ctx.globalThis = ctx;
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'names.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  const tt = ctx.TallyData.tableFromText(t.csv, 'Plants'); ctx.TallySheet.applyMeta(tt, JSON.parse(JSON.stringify(t.meta)));
  Object.assign(ctx, { TallyApp: { show: () => {}, table: () => tt, projectTable: () => {}, say: () => {} }, TallyProjects: { project: () => project, open: () => project, save: () => {}, rail: () => {} } });
  vm.runInContext(fs.readFileSync(web('shell.js'), 'utf8'), ctx, { filename: 'shell.js' });
  return { ctx, t: tt, shell: ctx.TallyShell, fire: () => timers.splice(0).forEach(fn => fn()) };
}
test('renaming a title (or a group) keeps the stored result, its P value, and its words follow; a unit, a role or a value clears it', async () => {
  const base = table(), project = { id: 'p1', name: 'P', plan: { answers: {} }, sheet: null, runs: [] };
  const { ctx, t, shell, fire } = await shellWith({ csv: CSV, meta: base.meta }, project);
  const N2 = ctx.TallyNames, fresh = () => ({ ok: true, at: 'x', sheetKey: N2.contentKey(t), primary: { test: 'welch', result: { p: 0.0123 } },
    data: { measure: 'Height', unit: 'cm', unitShort: 'cm', measureCol: 'Height (cm)', groupCol: 'Treatment', measureAt: 2, groupAt: 1, order: ['Control', 'Fertiliser'] } });
  project.result = fresh();
  ctx.TallySheet.setTitles(t, 2, ['Stem height (cm)']); shell.tableChanged(); fire();
  assert.ok(project.result, 'a title renamed: the result stays');
  assert.equal(project.result.primary.result.p, 0.0123);
  assert.equal(project.result.data.measureCol, 'Stem height (cm)');
  assert.equal(project.result.data.measure, 'Stem height');
  ctx.TallySheet.setTitles(t, 1, ['Feed']); shell.tableChanged();
  assert.equal(project.result && project.result.data.groupCol, 'Feed', 'the group column renamed: the result stays');
  N2.setGroup(t, 1, 'Fertiliser', 'NPK'); shell.tableChanged();
  assert.ok(project.result, 'a group renamed: the result stays');
  ctx.TallySheet.setTitles(t, 2, ['Stem height (mm)']); shell.tableChanged();
  assert.equal(project.result, null, 'a unit changed: the result goes');
  project.result = fresh(); t.cols[2].cells[0] = '99'; shell.tableChanged();
  assert.equal(project.result, null, 'a value changed: the result goes');
  project.result = fresh(); t.meta.labels.cols[2].role = 'id'; shell.tableChanged();
  assert.equal(project.result, null, 'a role changed: the result goes');
  project.result = { ok: true, at: 'old', data: {} }; shell.tableChanged();
  assert.equal(project.result, null, 'a result kept before this change has no key: it goes, as before');
  const rs = fs.readFileSync(web('result.js'), 'utf8');
  assert.ok(/key: N\.contentKey\(t\)/.test(rs) && /sheetKey: keyed\.key/.test(rs), 'each run keeps the key of what it read');
});
test('a kept result takes the new titles of its other measure columns and of the holder column, by place', async () => {
  const csv = ['Plant,Treatment,Pot,Height (cm),Width (cm)', 'P1,Control,K1,10.1,3', 'P2,Control,K2,10.9,3.2', 'P3,Fertiliser,K3,12.9,4', 'P4,Fertiliser,K4,13.8,4.1'].join('\n');
  const meta = { cols: [{ holds: 'Animal code' }, { holds: 'Group' }, { holds: '' }, { holds: 'Measurement', unit: 'cm' }, { holds: 'Measurement', unit: 'cm' }], marks: {},
    labels: { sheet: { layout: 'long', readings: 'one', together: true }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'holder' }, { role: 'measure', unit: 'cm' }, { role: 'measure', unit: 'cm' }] } };
  const project = { id: 'p1', name: 'P', plan: { answers: {} }, sheet: null, runs: [] };
  const { ctx, t, shell } = await shellWith({ csv, meta }, project);
  project.result = { ok: true, sheetKey: ctx.TallyNames.contentKey(t), primary: { result: { p: 0.02 } },
    data: { measure: 'Height', measureCol: 'Height (cm)', groupCol: 'Treatment', measureAt: 3, groupAt: 1, others: ['Width (cm)'], othersAt: [4], holder: 'Pot', holderAt: 2 } };
  ctx.TallySheet.setTitles(t, 4, ['Leaf width (cm)']); ctx.TallySheet.setTitles(t, 2, ['Container']); shell.tableChanged();
  assert.ok(project.result, 'kept');
  assert.deepEqual([...project.result.data.others], ['Leaf width (cm)']);
  assert.equal(project.result.data.holder, 'Container');
  /* a result kept by the first version of this change, without the places of those columns: cleared, never shown with old titles */
  project.result = { ok: true, sheetKey: ctx.TallyNames.contentKey(t), primary: { result: { p: 0.02 } }, data: { measureCol: 'Height (cm)', groupCol: 'Treatment', measureAt: 3, groupAt: 1, others: ['Leaf width (cm)'], holder: 'Container' } };
  ctx.TallySheet.setTitles(t, 4, ['Width (cm)']); shell.tableChanged();
  assert.equal(project.result, null);
  assert.match(fs.readFileSync(web('result.js'), 'utf8'), /othersAt/, 'each run keeps the places');
});
test('keep or clear: a mark, a column moved and a row added each clear the result', async () => {
  const base = table(), project = { id: 'p1', name: 'P', plan: { answers: {} }, sheet: null, runs: [] };
  const { ctx, t, shell } = await shellWith({ csv: CSV, meta: base.meta }, project);
  const fresh = () => ({ ok: true, sheetKey: ctx.TallyNames.contentKey(t), primary: { result: { p: 0.01 } }, data: { measureCol: 'Height (cm)', groupCol: 'Treatment', measureAt: 2, groupAt: 1, others: [], holder: '' } });
  project.result = fresh(); ctx.TallySheet.setMark(t, 0, 2, 'out', 'broken'); shell.tableChanged();
  assert.equal(project.result, null, 'a mark');
  project.result = fresh(); t.cols.reverse(); if (t.meta && Array.isArray(t.meta.cols)) t.meta.cols.reverse(); shell.tableChanged();
  assert.equal(project.result, null, 'a column moved');
  t.cols.reverse(); t.meta.cols.reverse();
  project.result = fresh(); for (const c of t.cols) c.cells.push(''); t.rows += 1; shell.tableChanged();
  assert.equal(project.result, null, 'a row added');
});
