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
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', 'report-docx.js']) require(web(f));
for (const f of ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'compact-grid.js', 'panel.js']) require(web('figures/' + f));
globalThis.TallyFigures.make.preset = JSON.parse(fs.readFileSync(web('figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
const Adapter = require(web('engine-adapter.js'));
const W = require(web('report-writer.js'));
const Report = require(web('report-page.js'));
const X = globalThis.TallySheet;
const A = await load();
globalThis.TallyEngineA = A;   /* the engine the page has loaded: the hand-over's unit means (handover.js unitMeans) */
const AT = '2026-11-29T10:00:00.000Z';
const SHARED = /several share a container/;

/* case c002 of the walk: 12 subjects, each weighed before and after */
const BEFORE = ['8.62', '8.61', '9.59', '11.34', '11.55', '10.92', '9.83', '12.18', '10.09', '8.93', '9.15', '10.62'];
const AFTER = ['9.27', '9.04', '11.14', '11.47', '14.05', '10.61', '10.47', '10.91', '11.2', '9.05', '9.02', '11.21'];
/* the paired t-test by hand (Python statistics): mean difference 0.50 g, t(11) = 1.82 */

/* a sheet labelled through the right panel (panel.js), as the screens label it */
function panelSheet(o, label) {
  const store = new Map();
  const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  const { Grid: G, TallyPanel: P, TallySheet: XS } = ctx, names = Object.keys(o), n = o[names[0]].length;
  const t = { name: 't', rows: n, cols: names.map((_, i) => ({ name: `Column ${i + 1}`, cells: new Array(n).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  G.paste([names.join('\t'), ...o[names[0]].map((_, r) => names.map(k => o[k][r]).join('\t'))].join('\n'));
  P.columns.labelsOf(t).sheet.together = false;   /* C11: not kept together */
  label(P.columns, t);
  t.meta = JSON.parse(JSON.stringify(XS.metaOf(t)));
  return t;
}

// Pre-release sweep, 7 Dec 2026 (docs/jobs/prerelease-sweep-2026-12-07/BRIEF.md). One test per item; each pins the new behaviour.
// Run from tally/: node --test tests/prerelease-sweep.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
const project = id => ({ id: 'p', name: 'Sweep', title: 'Sweep', example: null, plan: { answers: {}, sealed: null },
  result: { ok: true, at: AT, planned: { id, test: id, control: '' }, primary: { test: id, result: { ok: true } } } });
const textOf = x => (Array.isArray(x) ? x.map(textOf).join('') : typeof x === 'string' ? x : x && x.text != null ? x.text : '');
const wide = o => panelSheet(o, (C, t) => { C.setRole(t, 0, 'id'); Object.keys(o).slice(1).forEach((_, i) => C.setRole(t, i + 1, 'measure', true)); C.engineInto(t, { answers: {} });
  Object.assign(C.labelsOf(t).sheet, { layout: 'wide', differs: 'given', paired: true }); });
const CC = ['9.9', '10.4', '11.9', '12.1', '13.3', '11.8', '10.2', '12.9', '12.4', '9.4', '10.8', '13.1'];
const IDS = Array.from({ length: 12 }, (_, i) => `S${i + 1}`);
async function doc(t, id) {
  const c = await Report.compute(t, project(id), A, Adapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  return { c, d: { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) } };
}

test('item 1: Figure 2 (the paired difference panel) is in the report and in the Word file, with its caption, for paired, repeated and Friedman', async () => {
  const cases = [
    ['pairedt', { Subject: IDS, 'Before': BEFORE, 'After': AFTER }, /Difference After minus Before for each .*Bracket: mean difference and 95% CI/],
    ['wilcoxon', { Subject: IDS, 'Before (g)': BEFORE, 'After (g)': AFTER }, /Hodges-Lehmann estimate/],
    ['rmanova', { Subject: IDS, 'A': BEFORE, 'B': AFTER, 'C': CC }, /Each pair of conditions listed in the table\. Bold mark: mean difference\. Bracket: 95% CI/],
    ['logrmanova', { Subject: IDS, 'A': BEFORE, 'B': AFTER, 'C': CC }, /Bold mark: ratio\. Bracket: 95% CI\. Dashed line: a ratio of 1/],
    ['friedman', { Subject: IDS, 'A': BEFORE, 'B': AFTER, 'C': CC }, /Bold mark: Hodges-Lehmann estimate/]];
  const raster = globalThis.TallyReport.raster; const sizes = []; globalThis.TallyReport.raster = async (svg, w, h, dpi) => { sizes.push([w, h, dpi]); return new Uint8Array([137, 80, 78, 71]); };
  try {
    for (const [id, o, cap] of cases) {
      const { d } = await doc(wide(o), id), L = Report.laid(d, 170);
      assert.deepEqual(L.figs.map(f => f.label), ['Figure 1.', 'Figure 2.'], id);
      assert.ok(L.figs.every(f => f.r.ok && /<svg/.test(f.r.svg) && f.r.page.w > 0 && f.r.page.h > 0), id);
      assert.match(textOf(L.figs[1].caption), cap, id);
      sizes.length = 0;
      const blocks = await Report.wordBlocks(d, 'report', project(id)), figs = blocks.filter(b => b.kind === 'figure');
      assert.equal(figs.length, 2, id + ': two pictures in the Word file');
      assert.ok(sizes.every(s => s[2] === 600), id + ': both at 600 dpi'); assert.match(textOf(figs[1].caption), cap, id + ' Word caption');
      assert.match(textOf(L.paragraphs[0]), /See Figures 1 and 2/, id);
    }
  } finally { globalThis.TallyReport.raster = raster; }
});

const wideU = o => panelSheet(o, (C, t) => { C.setRole(t, 0, 'id'); Object.keys(o).slice(1).forEach((_, i) => C.setRole(t, i + 1, 'measure', true)); C.engineInto(t, { answers: {} });
  Object.assign(C.labelsOf(t).sheet, { layout: 'wide', differs: 'given', paired: false }); });

test('item 4: where an unadjusted overall P is shown, the report no longer says every P is already adjusted; it says which are adjusted', async () => {
  const G3 = { Subject: IDS.slice(0, 8), A: BEFORE.slice(0, 8), B: AFTER.slice(0, 8), C: CC.slice(0, 8) };
  for (const id of ['welchanova', 'kruskal', 'logwelchanova']) {
    const c = await Report.compute(wideU(G3), project(id), A, Adapter, X), si = W.text(W.si(c.plan, c.results, c.data));
    assert.match(si, /Holm's adjustment was applied to the P of each pair; an overall P is not adjusted/, id);
    assert.doesNotMatch(si, /already adjusted/, id);
  }
  const c = await Report.compute(wideU(G3), project('anova'), A, Adapter, X), si = W.text(W.si(c.plan, c.results, c.data));
  assert.match(si, /The Tukey-Kramer method adjusts the P and 95% CI of each pair for all the pairs; an overall P is not adjusted/, 'the one-way ANOVA sentence is scoped to each pair: left');
  const fs2 = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'source', 'web', 'families', 'factors.js'), 'utf8');
  assert.match(fs2, /Holm's adjustment was applied to the P of each comparison; the P of the main effects and of the interaction is not adjusted/);
  assert.doesNotMatch(fs2, /every P in the report is already adjusted/);
});
