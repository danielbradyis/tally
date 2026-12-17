// Paired data get a report (job walk-fix-b, 29 Nov 2026; walk finding P4, case c002 of
// docs/jobs/engine-review-2026-11-29/verify-out-walk). Two rows per subject (before and after, long layout) are
// one subject read twice, never several sharing a container: the report is written with the subjects as n, in the
// long and the wide layout alike. Several readings of one subject under one condition, or subjects that shared a
// cage the treatment reached, are averaged by the hand-over (unit.averaged): those still give no report.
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
const project = id => ({ id: 'p', name: 'Before and after', title: 'Before and after', example: null, plan: { answers: {}, sealed: null },
  result: { ok: true, at: AT, planned: { id, test: id, control: '' }, primary: { test: id, result: { ok: true } } } });

const long = () => panelSheet({ Subject: BEFORE.flatMap((_, i) => [`S${i + 1}`, `S${i + 1}`]), Condition: BEFORE.flatMap(() => ['Before', 'After']), 'Weight (g)': BEFORE.flatMap((b, i) => [b, AFTER[i]]) },
  (C, t) => { C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.engineInto(t, { answers: {} }); });

test('c002, long layout: 24 rows of 12 subjects before and after; the paired t-test report is written with 12 subjects, never refused as a shared container', async () => {
  const t = long(), inp = Report.inputs(t, project('pairedt'), X);
  assert.equal(inp.reason, undefined, String(inp.reason));
  assert.equal(inp.runs.length, 1); assert.equal(inp.runs[0].run.unit.n, 12); assert.equal(inp.runs[0].run.unit.rows, 24);
  const c = await Report.compute(t, project('pairedt'), A, Adapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  const r = c.results[Object.keys(c.results)[0]];
  assert.equal(r.primary.test, 'pairedt'); assert.equal(r.primary.result.ok, true, JSON.stringify(r.primary).slice(0, 300));
  const text = W.text(W.report(c.plan, c.results, c.data));
  assert.match(text, /mean difference, After minus Before: 0\.50\s?g, 95%\s?CI [^;]+; t\(11\)\s?=\s?1\.82/); assert.doesNotMatch(text, SHARED);
  /* the Word file is made from the same report: its blocks, the figure as a picture (the page's canvas, here a stand-in) */
  const raster = globalThis.TallyReport.raster; globalThis.TallyReport.raster = async () => new Uint8Array([137, 80, 78, 71]);
  try {
    const d = { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
    for (const tab of ['report', 'si']) {
      const blocks = await Report.wordBlocks(d, tab, project('pairedt'));
      assert.ok(blocks.some(b => b.kind === 'title') && blocks.length > 4, tab);
      if (tab === 'report') assert.ok(blocks.some(b => b.kind === 'figure'), 'the figure is in the Word file');
      const bytes = globalThis.TallyReportDocx.build(blocks, { title: 'Before and after' });
      assert.ok(bytes.length > 1000, tab);
    }
  } finally { globalThis.TallyReport.raster = raster; }
});

test('c002, wide layout: Before and After side by side, one row a subject: the report is written with 12 subjects', async () => {
  const t = panelSheet({ Subject: BEFORE.map((_, i) => `S${i + 1}`), 'Before (g)': BEFORE, 'After (g)': AFTER },
    (C, t) => { C.setRole(t, 0, 'id'); C.setRole(t, 1, 'measure', true); C.setRole(t, 2, 'measure', true); C.engineInto(t, { answers: {} }); Object.assign(C.labelsOf(t).sheet, { layout: 'wide', differs: 'given', paired: true }); });   /* as the Result page reads it (result.js gatherWide; tests/fam-polish.test.mjs) */
  const c = await Report.compute(t, project('pairedt'), A, Adapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  const r = c.results[Object.keys(c.results)[0]];
  assert.equal(r.primary.test, 'pairedt'); assert.equal(r.primary.result.ok, true);
  /* the same numbers as the long sheet */
  const l = await Report.compute(long(), project('pairedt'), A, Adapter, X), rl = l.results[Object.keys(l.results)[0]];
  assert.equal(r.primary.result.p, rl.primary.result.p); assert.equal(c.data.entered, 12, 'one row a subject: 12 entered');
  assert.doesNotMatch(W.text(W.report(c.plan, c.results, c.data)), SHARED);
});

test('paired, two readings of each subject under each condition: the hand-over averages them (unit.averaged), and the report is still not written', async () => {
  const S = [], Cn = [], V = [];
  BEFORE.forEach((b, i) => { for (const [c, v] of [['Before', b], ['Before', String(+b + 0.2)], ['After', AFTER[i]], ['After', String(+AFTER[i] - 0.1)]]) { S.push(`S${i + 1}`); Cn.push(c); V.push(v); } });
  const t = panelSheet({ Subject: S, Condition: Cn, 'Weight (g)': V }, (C, t) => { C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.engineInto(t, { answers: { s_repeat_any: { id: 'yes' } } }); });
  const inp = Report.inputs(t, project('pairedt'), X);
  assert.match(String(inp.reason), SHARED); assert.equal(inp.runs, undefined);
});

/* ---- review rounds 1 to 3 (walk-fix-b): the report reads a wide sheet exactly as the Result page does ---- */
const H = require(web('handover.js'));
const tr = (x, v) => globalThis.TALLY_T.tr(x, v);
/* a wide sheet: one column per condition, labelled as the Result page reads it (result.js gatherWide) */
const wideOf = (o, extra) => panelSheet(o, (C, t) => { C.setRole(t, 0, 'id'); Object.keys(o).slice(1).forEach((_, i) => C.setRole(t, i + 1, 'measure', true)); C.engineInto(t, { answers: {} });
  Object.assign(C.labelsOf(t).sheet, { layout: 'wide', differs: 'given', paired: true }, extra || {}); });
const wide = (ids, before, after, extra) => wideOf({ Animal: ids, 'Before (g)': before, 'After (g)': after }, extra);
/* the Result page's own path (result.js gather and run): its hand-over call, its words for a refusal, then the engine */
async function resultSide(t, id) {
  const sheet = { cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(t.meta) };
  const w = H.find({ cols: sheet.cols, labels: sheet.labels, options: { order: [] } });
  const order = w.wide ? w.measures.map(j => String(t.cols[j].name).trim()) : [...new Set(t.cols[w.group].cells.slice(0, t.rows).map(v => String(v).trim()).filter(Boolean))];
  const b = H.build({ cols: sheet.cols, labels: sheet.labels, chosen: { id, factors: 'one' }, options: { order, measure: w.wide ? undefined : t.cols[w.measure].name } });
  const stop = Adapter.stopWords(b, tr);
  return { b, stop, r: stop ? null : await Adapter.run(A, b) };
}
/* the report and the Result page reach the same outcome: the same refusal in the same words, or the same result, or a plain reason where the engine gave none */
async function same(t, id) {
  const R = await resultSide(t, id), c = await Report.compute(t, project(id), A, Adapter, X);
  if (R.stop) { assert.equal(c.reason, R.stop, id); return { c, R }; }
  const pr = R.r.primary.result;
  if (!pr || !pr.ok) { assert.match(String(c.reason), /^(No test was run|Tally )/, id); assert.equal(c.results, undefined); return { c, R }; }
  assert.equal(c.reason, undefined, id + ': ' + c.reason);
  const rr = c.results[Object.keys(c.results)[0]].primary.result;
  assert.equal(rr.p, pr.p, id); assert.equal(c.results[Object.keys(c.results)[0]].unit.n, R.b.unit.n, id);
  return { c, R };
}
const ids10 = Array.from({ length: 10 }, (_, i) => `A${i + 1}`);

test('wide, 10 animals, A5 with both values blank: the report counts 9 and says A5 was left out, as the Result page does', async () => {
  const b = BEFORE.slice(0, 10), a = AFTER.slice(0, 10);
  b[4] = ''; a[4] = '';
  const { c } = await same(wide(ids10, b, a), 'pairedt');
  const r = c.results[Object.keys(c.results)[0]];
  assert.equal(r.unit.n, 9); assert.equal(r.unit.leftMissing, 1);
  assert.match(W.text(W.si(c.plan, c.results, c.data)), /Missing values: 1 unit left out: a value is missing\./);
});
test('wide, Before (g) and After (mg): the report refuses in the Result page\'s words (units differ)', async () => {
  const t = wideOf({ Animal: ids10, 'Before (g)': BEFORE.slice(0, 10), 'After (mg)': AFTER.slice(0, 10) });
  const { c } = await same(t, 'pairedt');
  assert.match(String(c.reason), /different units/); assert.equal(c.results, undefined);
});
test('wide and long, an id used twice (row 6 also A1) or differing only in capitals (a1): the report and the Result page reach the same outcome, for the paired t-test, Wilcoxon, repeated-measures ANOVA and Friedman', async () => {
  const C3 = BEFORE.slice(0, 10).map((v, i) => String(+v + 0.3 + (i % 3) * 0.2));
  for (const dup of ['A1', 'a1']) {
    const ids = ids10.slice(); ids[5] = dup;
    for (const id of ['pairedt', 'wilcoxon']) await same(wide(ids, BEFORE.slice(0, 10), AFTER.slice(0, 10)), id);
    for (const id of ['rmanova', 'friedman']) await same(wideOf({ Animal: ids, 'Day 1 (g)': BEFORE.slice(0, 10), 'Day 2 (g)': AFTER.slice(0, 10), 'Day 3 (g)': C3 }), id);
    /* the long sheet: the same 10 animals before and after, with the id of animal 6 written as `dup` */
    const S = ids.flatMap(x => [x, x]), Cn = ids.flatMap(() => ['Before', 'After']), V = ids.flatMap((_, i) => [BEFORE[i], AFTER[i]]);
    const lt = panelSheet({ Subject: S, Condition: Cn, 'Weight (g)': V }, (C, t) => { C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given'); C.engineInto(t, { answers: {} }); });
    for (const id of ['pairedt', 'wilcoxon']) await same(lt, id);
  }
});
test('the report is never written from an engine result that is not there: Report.compute gives a plain reason', async () => {
  /* every difference zero: Wilcoxon has nothing to rank */
  const t = wide(ids10, BEFORE.slice(0, 10), BEFORE.slice(0, 10));
  const R = await resultSide(t, 'wilcoxon');
  const c = await Report.compute(t, project('wilcoxon'), A, Adapter, X);
  if (R.r && R.r.primary.result && R.r.primary.result.ok) assert.equal(c.reason, undefined);
  else { assert.match(String(c.reason), /^(No test was run|Tally )/); assert.equal(c.results, undefined); }
});
test('wide, a row with no animal code and both values filled: counted as the Result page counts it (its row), n 10', async () => {
  const ids = ids10.slice(); ids[2] = '';
  const { c } = await same(wide(ids, BEFORE.slice(0, 10), AFTER.slice(0, 10)), 'pairedt');
  assert.equal(c.results[Object.keys(c.results)[0]].unit.n, 10);
});
test('wide, kept together or started more than once: the report gives the Result page\'s outcome, never the rows of a holder as units', async () => {
  const ids = BEFORE.map((_, i) => `A${i + 1}`);
  for (const extra of [{ together: true }, { startRepeat: true }]) {
    const { c } = await same(wide(ids, BEFORE, AFTER, extra), 'pairedt');
    if (!c.reason) assert.equal(c.results[Object.keys(c.results)[0]].unit.averaged, undefined, JSON.stringify(extra));
  }
});
test('the supplementary information counts subjects, not readings: 12 entered, all 12 analysed, Table S1 of the 12 subjects (long and wide)', async () => {
  const wideT = panelSheet({ Subject: BEFORE.map((_, i) => `S${i + 1}`), 'Before (g)': BEFORE, 'After (g)': AFTER },
    (C, t) => { C.setRole(t, 0, 'id'); C.setRole(t, 1, 'measure', true); C.setRole(t, 2, 'measure', true); C.engineInto(t, { answers: {} }); Object.assign(C.labelsOf(t).sheet, { layout: 'wide', differs: 'given', paired: true }); });
  const wideT0 = wideT;
  for (const t of [long(), wideT]) {
    const c = await Report.compute(t, project('pairedt'), A, Adapter, X);
    assert.equal(c.reason, undefined, String(c.reason)); assert.equal(c.data.entered, 12);
    const si = W.text(W.si(c.plan, c.results, c.data)), rep = W.text(W.report(c.plan, c.results, c.data));
    assert.match(si, /12 entered/); assert.match(si, /all 12 analysed/);
    /* review round 4: Table S1 says what its rows are (a reading each in the long sheet, a unit each in the wide), and never ends in an empty list
       (the wide sheet's measure is named as the Result page names it, result.js gatherWide: Measurement, with no name in the plan or details) */
    assert.match(si, t === wideT0 ? /Table S1\. The 12 units: measurement\./ : /Table S1\. The 24 readings of the 12 units: weight\./); assert.doesNotMatch(si, /: \./);
    assert.doesNotMatch(si + rep, /\b24 (units|entered|analysed)|all 24\b/);
    assert.match(rep, /All 24 values were used/);
  }
});
test('Report.compute: an engine result that is not ok (or no result at all) gives the Result page\'s plain reason, never a report', async () => {
  const t = wide(ids10, BEFORE.slice(0, 10), AFTER.slice(0, 10));
  for (const [x, want] of [[{ ok: true, primary: { test: 'pairedt', result: { ok: false, reason: 'all_differences_zero' } } }, /^No test was run: the two readings are the same for every pair/],
    [{ ok: true, primary: { test: 'pairedt', result: null, reason: 'not_in_engine_front_door' } }, /^Tally cannot run this test yet\.$/],
    [{ ok: false, reason: 'values_not_numbers' }, /^No test was run: some values are not numbers\.$/]]) {
    const c = await Report.compute(t, project('pairedt'), A, { run: async () => x }, X);
    assert.match(String(c.reason), want); assert.equal(c.results, undefined);
  }
});
test('repeated measures with too few complete units: the report says it in the Result page\'s words (engine-adapter.js noResultWords)', async () => {
  const B = BEFORE.slice(0, 4), Af = AFTER.slice(0, 4), C = BEFORE.slice(0, 4).map(v => String(+v + 1));
  Af[0] = ''; Af[1] = '';
  const t = wideOf({ Animal: ['A1', 'A2', 'A3', 'A4'], 'Day 1 (g)': B, 'Day 2 (g)': Af, 'Day 3 (g)': C });
  const R = await resultSide(t, 'rmanova'), c = await Report.compute(t, project('rmanova'), A, Adapter, X);
  assert.equal(R.r.primary.result.reason, 'fewer_than_3_units');
  /* no plan page loaded here (TallyPlan.subj): the report's own words for the subjects, units */
  assert.equal(c.reason, 'No test was run: only 2 units have a value under every condition, and this test needs at least 3. 2 units were left out for a missing value.');
  assert.equal(c.reason, Adapter.noResultWords(R.b, R.r, { one: 'unit', many: 'units' }, tr, (...v) => globalThis.TALLY_T.trn(...v)));
});
