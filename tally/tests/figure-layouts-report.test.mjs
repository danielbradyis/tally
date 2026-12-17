// Part B of job figure-layouts-build (1 Dec 2026; Daniel 1 Dec: an edit "should change in the report also ... the output
// files should change"). The layout chosen on the Result page and every Figures-page edit are kept with the project
// (project.js p.figures), come back after a reload, and are drawn by the report: page, Print (A4) and the Word file.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', 'handover.js']) require(web(f));
for (const f of ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'compact-grid.js', 'panel.js']) require(web('figures/' + f));
for (const f of ['page-model.js', 'study.js']) require(web('figure-page/' + f));
require(web('figure-layouts.js'));
const Adapter = require(web('engine-adapter.js'));
const W = require(web('report-writer.js'));
const Report = require(web('report-page.js'));
const D = globalThis.TallyData, X = globalThis.TallySheet, FP = globalThis.TallyFigurePage;
const A = await load();
globalThis.TALLY_FIGURE_PRESET = JSON.parse(fs.readFileSync(web('figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
globalThis.TallyFigures.make.preset = globalThis.TALLY_FIGURE_PRESET;

const CSV = ['Plant,Treatment,Batch,Height (cm)',
  'P1,Control,A,10.1', 'P2,Control,A,10.9', 'P3,Control,B,9.8', 'P4,Control,B,11.2', 'P5,Control,A,10.4', 'P6,Control,B,10.2',
  'P7,Fertiliser,A,12.9', 'P8,Fertiliser,A,13.8', 'P9,Fertiliser,B,12.2', 'P10,Fertiliser,B,13.1', 'P11,Fertiliser,A,12.5', 'P12,Fertiliser,B,13.0'].join('\n');
const table = () => {
  const t = D.tableFromText(CSV, 'Plants');
  X.applyMeta(t, { cols: [{ what: 'one plant', holds: 'Animal code' }, { what: 'treatment', holds: 'Group' }, { what: 'batch', holds: 'Group' }, { what: 'height', holds: 'Measurement', unit: 'centimetre (cm)' }], marks: {} });
  return t;
};
const AT = '2026-12-01T10:00:00.000Z';
const project = extra => Object.assign({ id: 'p-1', name: 'Plants', title: 'Plants', plan: { answers: { groups: ['Control', 'Fertiliser'], org: 'plant', measure: 'Height' }, sealed: null },
  result: { ok: true, at: AT, planned: { id: 'welch', test: 'welch', alpha: 0.05, pairs: 1, control: '' }, primary: { test: 'welch', result: { ok: true } } },
  runs: [{ at: AT, test: 'welch', name: 'welch', alpha: 0.05, control: '', pairs: 1, p: null, shown: '', dataSha: null, planSha: null, reason: '' }] }, extra);
async function doc(p) {
  const c = await Report.compute(table(), p, A, Adapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  return { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
}
const svgNames = svg => [...svg.matchAll(/>([A-Za-z]+(?: [AB])?)<\/text>/g)].map(m => m[1]);
globalThis.TallyReport.raster = async () => new Uint8Array([137, 80, 78, 71]);

test('without settings the report figure is as before (groups by the main column, brackets, no figs)', async () => {
  const d = await doc(project());
  assert.equal(d.inputs.figs, undefined);
  const f = Report.figure1(d, 183);
  assert.equal(f.ok, true); assert.equal(f.caption, undefined);
  assert.ok(svgNames(f.svg).includes('Control') && svgNames(f.svg).includes('Fertiliser'));
});

test('a layout chosen on the Result page is the report figure: page, print and Word', async () => {
  const p = project({ figures: { layout: 'groupSecond' } });
  const d = await doc(p);
  assert.ok(d.inputs.figs && d.inputs.figs.layout === 'groupSecond');
  const f = Report.figure1(d, 183);
  assert.equal(f.ok, true, String(f.reason));
  assert.ok(f.caption && /Treatment and Batch/.test(f.caption), f.caption);
  const names = svgNames(f.svg).join('|');
  for (const n of ['Control A', 'Control B', 'Fertiliser A', 'Fertiliser B']) assert.ok(names.includes(n) || svgNames(f.svg).join(' ').includes(n.split(' ')[0]), names);
  const base = Report.figure1(await doc(project()), 183);
  assert.notEqual(f.svg, base.svg);
  const blocks = await Report.wordBlocks(d, 'report', p);
  const fig = blocks.find(b => b.kind === 'figure');
  assert.equal(fig.svg, f.svg, 'the Word file carries the chosen layout');
  assert.ok(JSON.stringify(fig.caption).includes('Treatment and Batch'));
});

test('a layout the data no longer allow is not used by the report', async () => {
  const p = project({ figures: { layout: 'second' } });
  p.plan.answers.measure = 'Height';
  const c = await Report.compute((() => { const t = D.tableFromText(CSV.replace(/,B,/g, ',A,'), 'Plants'); X.applyMeta(t, { cols: [{ what: 'one plant', holds: 'Animal code' }, { what: 'treatment', holds: 'Group' }, { what: 'batch', holds: 'Group' }, { what: 'height', holds: 'Measurement', unit: 'centimetre (cm)' }], marks: {} }); return t; })(), p, A, Adapter, X);
  const d = { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
  const f = Report.figure1(d, 183);
  assert.equal(f.ok, true); assert.equal(f.caption, undefined, 'one level of the second column: the test\'s own figure');
});

function edited(graph) {
  const study = FP.study.forProject({ title: 'Plants', plan: { answers: { measure: 'Height' } } }, table(), A);
  assert.ok(study && study.ok !== false, JSON.stringify(study).slice(0, 200));
  const page = FP.model.start(study);
  page.figures[0].panels = page.figures[0].panels.slice(0, 1);
  page.figures[0].layout.cols = 1;
  page.figures[0].panels[0].d = { graph };
  return { page, study };
}

test('an edit on the Figures page is in the report figure, in print and in the Word file', async () => {
  const { page, study } = edited('box');
  const p = project({ figures: { page, edited: true } });
  const d = await doc(p);
  assert.ok(d.inputs.figs && d.inputs.figs.page);
  const F = globalThis.TallyFigures, mine = FP.model.draw(page.figures[0], study, F);
  assert.equal(mine.ok, true, String(mine.reason));
  const f = Report.figure1(d, 183);
  assert.equal(f.ok, true, String(f.reason));
  assert.equal(f.svg, mine.svg, 'the report draws the Figures page figure');
  const plain = Report.figure1(await doc(project()), 183);
  assert.notEqual(f.svg, plain.svg, 'and it differs from the report figure without the edit');
  const blocks = await Report.wordBlocks(d, 'report', p);
  const fig = blocks.find(b => b.kind === 'figure');
  assert.equal(fig.svg, mine.svg, 'the Word file carries the edit');
  assert.equal(fig.wMm, mine.w);
});

test('a Figures-page record the person only looked at, never changed, is not used by the report', async () => {
  const { page } = edited('box');
  const d = await doc(project({ figures: { page } }));
  assert.equal(d.inputs.figs, undefined);
});

test('a Figures-page record that draws a measure the sheet no longer has is ignored, never half used', async () => {
  const { page } = edited('box');
  page.figures[0].panels[0].measure = 'm99';
  const d = await doc(project({ figures: { page, edited: true } }));
  assert.equal(d.inputs.figs, undefined);
});

/* ---- kept with the project, and read again after a reload ---- */
const KEY = 'tally.projects';
function store(seed) {
  const mem = new Map(seed ? [[KEY, JSON.stringify(seed)]] : []);
  const ls = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: k => { mem.delete(k); } };
  const visit = (move = true) => {
    const ctx = vm.createContext({ console, localStorage: ls, crypto: globalThis.crypto, setTimeout, clearTimeout });
    ctx.globalThis = ctx; ctx.UI = { el: () => ({}) }; ctx.TallyIcons = { svg: () => '' };
    for (const f of ['i18n.js', 'project.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
    ctx.TallyProjects._test.move(move);
    return ctx.TallyProjects;
  };
  return { visit, mem };
}
for (const form of [1, 2]) {
  test(`the layout and the Figures-page record come back after a reload (stored form ${form})`, () => {
    const { visit, mem } = store(form === 1 ? { v: 1, folders: [], projects: [{ id: 'p-9', folder: null, name: 'Plants', title: 'Plants', example: null, plan: { answers: {}, sealed: null }, sheet: null, result: null, runs: [], at: 1 }] } : null);
    const P = visit(form === 2);
    const pr = form === 1 ? P.load().projects[0] : P.addProject('Plants', null);
    const { page } = edited('box');
    pr.figures = { layout: 'secondGroup', edited: true, page: JSON.parse(JSON.stringify(page)), junk: 'x' };
    assert.equal(P.save(), true);
    assert.equal(JSON.parse(mem.get(KEY)).v, form, 'stored as form ' + form);
    const again = visit(form === 2).load().projects.find(x => x.id === pr.id);
    assert.equal(again.figures.layout, 'secondGroup'); assert.equal(again.figures.edited, true);
    assert.equal(again.figures.junk, undefined, 'only the known settings are kept');
    assert.equal(JSON.stringify(again.figures.page), JSON.stringify(page));
  });
}

test('settings that are not valid are dropped on reading, the rest of the project is kept', () => {
  const { visit } = store();
  const P = visit();
  const pr = P.addProject('Plants', null);
  pr.figures = { layout: 'sideways', page: { figures: 'no', current: 0 } };
  P.save();
  const again = visit().load().projects.find(x => x.id === pr.id);
  assert.equal(again.figures, undefined);
  assert.equal(again.name, 'Plants');
});
