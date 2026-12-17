// Regression tests for all 7 Stop + 1 Moderate findings from Astra's adversarial sign-off (7a067ff5c, 16 Dec 2026).
// Run from tally/: node --test tests/adversarial-fixes.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { unitRows } from '../engine/results/units.mjs';
import { load as loadFig, here as figHere, web as figWeb } from '../source/web/figure-page/test/load.mjs';
import { reportContext, WEB } from './result-registry-render.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const A = await load();
const { F, P, ctx } = loadFig();
for (const f of [path.join(figWeb, 'handover.js'), path.join(figHere, 'study.js'), path.join(figHere, 'figure-page.js')]) {
  vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: path.basename(f) });
}
const C = o => Object.entries(o).map(([name, cells]) => ({ name, cells }));

test('Stop 1 & 2: nested cages (4+4 cages, 40 animals entered, 1 missing -> 39 measured) report 8 cages and honest ARRIVE 2a', async () => {
  const rctx = reportContext(WEB);
  // Unequal cage sizes: 3, 5, 6, 5 in A (19) and 4, 5, 7, 5 in B (21); animal 2 in cage 1 missing -> 18 + 21 = 39
  const sizes = [['C1', 'A', 3], ['C2', 'A', 5], ['C3', 'A', 6], ['C4', 'A', 5], ['C5', 'B', 4], ['C6', 'B', 5], ['C7', 'B', 7], ['C8', 'B', 5]];
  const ids = [], cages = [], arms = [], ys = [];
  let idx = 0;
  for (const [cg, arm, n] of sizes) {
    for (let i = 0; i < n; i++) {
      idx++;
      ids.push('A' + idx);
      cages.push(cg);
      arms.push(arm);
      ys.push(idx === 2 ? '' : String(10 + (arm === 'B' ? 3 : 0) + (idx % 5) * 0.4));
    }
  }
  const cols = [{ name: 'Animal', cells: ids }, { name: 'Cage', cells: cages }, { name: 'Group', cells: arms }, { name: 'Weight (g)', cells: ys }];
  const t = { rows: ids.length, cols, meta: { cols: [{ holds: 'ID' }, { holds: 'Holder', one: 'cage', many: 'cages' }, { holds: 'Group' }, { holds: 'Measurement', unit: 'g' }] } };
  const labels = { cols: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', together: true } };
  rctx.TallyHandover = Object.assign({}, rctx.TallyHandover, { forSheet: () => labels });
  rctx.TallyPlan = { subj: () => ({ one: 'animal', many: 'animals' }) };
  const X = { mark: () => null, decimals: () => 2, plural: w => (w.endsWith('s') ? w : w + 's') };
  const p = { id: 'p-cage', name: 'Cages', plan: { answers: { org: 'mouse', groups: ['A', 'B'], holder: 'cage', share: 'yes' }, sealed: null }, result: { ok: true, planned: { id: 'welch', test: 'welch', control: '' }, primary: { test: 'welch', result: { ok: true } } } };
  const c = await rctx.TallyReport.compute(t, p, A, rctx.TallyEngineAdapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  const W = rctx.TallyReportWriter;
  const rep = W.report(c.plan, c.results, c.data);
  const meth = W.text(rep.sections.find(s => s.id === 'methods').paragraphs);
  assert.match(meth, /Eight cages .* were studied, 4 in each of 2 groups: A and B/);
  assert.match(meth, /Of the 40 animals in 8 cages, 39 had a value/);
  assert.doesNotMatch(meth, /Nine cages|Eight of 9 values/i);

  const ar = W.arrive(c.plan, c.results, c.data);
  const r2a = ar.find(r => r.id === '2a');
  assert.doesNotMatch(r2a.text, /undefined/);
  assert.doesNotMatch(r2a.text, /8 animals in total/);
  assert.match(r2a.text, /4 cages per .*, 8 cages in all/);
  assert.match(r2a.text, /40 animals entered \(19 A, 21 B\); 39 measured \(18 A, 21 B\)/);
});

test('Stop 3: scatter preserves singleton groups (3, 2, 1 and 4-row FMFM) and refuses >8 groups explicitly instead of truncating', () => {
  // 4-row FMFM with row 2 excluded in Sex -> F=2, M=1 (singleton M must be kept on scatter!)
  const cols4 = C({ Group: ['A', 'A', 'B', 'B'], Sex: ['F', 'M', 'F', 'M'], X: ['1', '2', '3', '4'], Y: ['2', '4', '6', '8'] });
  const meta4 = [{ role: 'given' }, { role: 'given' }, { role: 'measure' }, { role: 'measure' }];
  for (const st of [
    P.study.fromSheet({ cols: cols4, labels: { sheet: { layout: 'long', relate: { x: 2, y: 3, group: 0 }, left: [{ row: 1, col: 1, kind: 'out', reason: 'sex' }] }, cols: meta4 }, engine: { unitRows } }),
    P.study.fromSheet({ cols: cols4, labels: { sheet: { layout: 'long', left: [{ row: 1, col: 1, kind: 'out', reason: 'sex' }] }, cols: meta4 }, plotSpec: { figureOnly: true, mode: 'scatter', cols: [2, 3], group: 0 }, engine: { unitRows } }),
  ]) {
    assert.equal(st.ok, true);
    const fig = P.model.start(st).figures[0];
    fig.panels[0].d.splitGroup = 1;
    const r = P.model.draw(fig, st, F);
    assert.equal(r.ok, true);
    const totalPts = r.items[0].data.series.reduce((acc, s) => acc + s.points.length, 0);
    assert.equal(totalPts, 3);
    assert.match(r.caption.map(x => x.text).join(''), /n = 3/);
  }

  // Group sizes 3, 2, 1 -> all 6 points preserved
  const cols6 = C({ G: ['A', 'A', 'A', 'B', 'B', 'C'], X: ['1', '2', '3', '4', '5', '6'], Y: ['2', '4', '6', '8', '10', '12'] });
  const st6 = P.study.fromSheet({ cols: cols6, labels: { sheet: { layout: 'long' }, cols: [{ role: 'given' }, { role: 'measure' }, { role: 'measure' }] }, plotSpec: { figureOnly: true, mode: 'scatter', cols: [1, 2], group: 0 }, engine: { unitRows } });
  const r6 = P.model.draw(P.model.start(st6).figures[0], st6, F);
  assert.equal(r6.ok, true);
  assert.equal(r6.items[0].data.series.reduce((acc, s) => acc + s.points.length, 0), 6);

  // 9 groups of 2 -> explicit refusal (never silently draws 16 of 18!)
  const gs = [], xs = [], ys = [];
  for (let i = 1; i <= 9; i++) { gs.push('G' + i, 'G' + i); xs.push(String(i), String(i + 0.5)); ys.push(String(i * 2), String(i * 2 + 1)); }
  const st9 = P.study.fromSheet({ cols: C({ G: gs, X: xs, Y: ys }), labels: { sheet: { layout: 'long' }, cols: [{ role: 'given' }, { role: 'measure' }, { role: 'measure' }] }, plotSpec: { figureOnly: true, mode: 'scatter', cols: [1, 2], group: 0 }, engine: { unitRows } });
  const r9 = P.model.draw(P.model.start(st9).figures[0], st9, F);
  assert.equal(r9.ok, false);
  assert.equal(r9.reason, 'split_too_many_groups');
});

test('Stop 4: reverse split exclusion (8 rows, row 2 excluded in Group only -> switch to Sex -> back to Group gives 7 -> 8 -> 7)', () => {
  const colsTc = C({
    Group: ['A', 'A', 'B', 'B', 'A', 'A', 'B', 'B'],
    Sex: ['F', 'M', 'F', 'M', 'F', 'M', 'F', 'M'],
    'Day 1': ['1', '2', '3', '4', '5', '6', '7', '8'],
    'Day 2': ['2', '3', '4', '5', '6', '7', '8', '9'],
    'Day 3': ['3', '4', '5', '6', '7', '8', '9', '10'],
  });
  const metaTc = [{ role: 'given' }, { role: 'given' }, { role: 'measure' }, { role: 'measure' }, { role: 'measure' }];
  for (const st of [
    P.study.fromSheet({ cols: colsTc, labels: { sheet: { layout: 'wide', timeCourse: { cols: [2, 3, 4], group: 0 }, left: [{ row: 1, col: 0, kind: 'out', reason: 'group' }] }, cols: metaTc }, engine: { unitRows } }),
    P.study.fromSheet({ cols: colsTc, labels: { sheet: { layout: 'wide', left: [{ row: 1, col: 0, kind: 'out', reason: 'group' }] }, cols: metaTc }, plotSpec: { figureOnly: true, mode: 'timecourse', cols: [2, 3, 4], group: 0 }, engine: { unitRows } }),
  ]) {
    const fig = P.model.start(st).figures[0];
    assert.match(P.model.draw(fig, st, F).caption.map(x => x.text).join(''), /Day 1 n = 7/);
    fig.panels[0].d.splitGroup = 1;
    assert.match(P.model.draw(fig, st, F).caption.map(x => x.text).join(''), /Day 1 n = 8/);
    fig.panels[0].d.splitGroup = 0;
    assert.match(P.model.draw(fig, st, F).caption.map(x => x.text).join(''), /Day 1 n = 7/);
  }
  const colsSc = C({ Group: ['A', 'A', 'B', 'B', 'A', 'A', 'B', 'B'], Sex: ['F', 'M', 'F', 'M', 'F', 'M', 'F', 'M'], X: ['1', '2', '3', '4', '5', '6', '7', '8'], Y: ['2', '4', '6', '8', '10', '12', '14', '16'] });
  const metaSc = [{ role: 'given' }, { role: 'given' }, { role: 'measure' }, { role: 'measure' }];
  for (const st of [
    P.study.fromSheet({ cols: colsSc, labels: { sheet: { layout: 'long', relate: { x: 2, y: 3, group: 0 }, left: [{ row: 1, col: 0, kind: 'out', reason: 'group' }] }, cols: metaSc }, engine: { unitRows } }),
    P.study.fromSheet({ cols: colsSc, labels: { sheet: { layout: 'long', left: [{ row: 1, col: 0, kind: 'out', reason: 'group' }] }, cols: metaSc }, plotSpec: { figureOnly: true, mode: 'scatter', cols: [2, 3], group: 0 }, engine: { unitRows } }),
  ]) {
    const fig = P.model.start(st).figures[0];
    assert.match(P.model.draw(fig, st, F).caption.map(x => x.text).join(''), /n = 7/);
    fig.panels[0].d.splitGroup = 1;
    assert.match(P.model.draw(fig, st, F).caption.map(x => x.text).join(''), /n = 8/);
    fig.panels[0].d.splitGroup = 0;
    assert.match(P.model.draw(fig, st, F).caption.map(x => x.text).join(''), /n = 7/);
  }
});

test('Stop 5: grouped scatter->curve is blocked explicitly, and fit caption reflects disabled line and band', () => {
  const cols = C({ G: ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B'], X: ['1', '2', '3', '4', '5', '6', '7', '8'], Y: ['7', '9', '11', '13', '15', '17', '19', '21'] });
  const st = P.study.fromSheet({ cols, labels: { sheet: { layout: 'long' }, cols: [{ role: 'given' }, { role: 'measure' }, { role: 'measure' }] }, plotSpec: { figureOnly: true, mode: 'scatter', cols: [1, 2], group: 0 }, engine: { unitRows } });
  const fig = P.model.start(st).figures[0];
  fig.panels[0].d.graph = 'curve';
  const rCurve = P.model.draw(fig, st, F);
  assert.equal(rCurve.ok, false);
  assert.equal(rCurve.reason, 'grouped_curve_unsupported');

  fig.panels[0].d.graph = 'fit';
  fig.panels[0].d.fit = { line: false, band: false };
  const rFitOff = P.model.draw(fig, st, F);
  assert.equal(rFitOff.ok, true);
  const capOff = rFitOff.caption.map(x => x.text).join('');
  assert.doesNotMatch(capOff, /least-squares fit|confidence band/);
  assert.match(capOff, /Each dot: one value at its amount/);
});

test('Stop 6: wide paired duplicate IDs (A, A, B, C) carry caution warning into Report Methods', async () => {
  const rctx = reportContext(WEB);
  const cols = [
    { name: 'ID', cells: ['A', 'A', 'B', 'C'] },
    { name: 'Before', cells: ['1', '2', '3', '4'] },
    { name: 'After', cells: ['4', '6', '2', '5'] },
  ];
  const t = { rows: 4, cols, meta: { cols: [{ holds: 'ID' }, { holds: 'Measurement' }, { holds: 'Measurement' }] } };
  const labels = { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { layout: 'wide', paired: true } };
  rctx.TallyHandover = Object.assign({}, rctx.TallyHandover, { forSheet: () => labels });
  rctx.TallyPlan = { subj: () => ({ one: 'subject', many: 'subjects' }) };
  const X = { mark: () => null, decimals: () => 2, plural: w => w + 's' };
  const p = { id: 'p-dup', name: 'DupPaired', plan: { answers: { org: 'other', groups: ['Before', 'After'] }, sealed: null }, result: { ok: true, planned: { id: 'pairedt', test: 'pairedt', control: '' }, primary: { test: 'pairedt', result: { ok: true } } } };
  const c = await rctx.TallyReport.compute(t, p, A, rctx.TallyEngineAdapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  const rep = rctx.TallyReportWriter.report(c.plan, c.results, c.data);
  const meth = rctx.TallyReportWriter.text(rep.sections.find(s => s.id === 'methods').paragraphs);
  assert.match(meth, /Caution: duplicate subject IDs appear in the datasheet \(A \(x2\)\)/);
});

test('Stop 7: plan-seal.js seedDatasheetFromPlan uses TallyData.tableFromText, seeds roles/order, and preserves existing entries', () => {
  const sandbox = { console, Math, Date, JSON, Set, Map, Array, Object, String, Number, Boolean, RegExp, Error, URL, Blob, UI: { el: () => ({}) }, TallyIcons: {}, TALLY_T: { tr: (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)), trn: (n, a, b, v) => String(n === 1 ? a : b).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)) } };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  const ctx2 = vm.createContext(sandbox);
  for (const f of ['data.js', 'plan.js', 'plan-seal.js']) {
    vm.runInContext(fs.readFileSync(path.join(figWeb, f), 'utf8'), ctx2, { filename: f });
  }
  let currentTable = { rows: 0, cols: [{ name: 'A', cells: ['', ''] }], meta: { cols: [{}] } };
  let savedTable = null;
  ctx2.TallyApp = { table: () => currentTable, setTable: t => { savedTable = t; currentTable = t; } };
  const proj = {
    name: 'Mouse Trial',
    plan: {
      answers: {
        groups: ['Control', 'Treated'],
        measure: 'Weight',
        unit: 'g',
        allocation: {
          method: 'block',
          list: [
            { id: 'M1', code: 'C01', group: 'Control', order: 2 },
            { id: 'M2', code: 'C02', group: 'Treated', order: 1 },
          ],
        },
        codes: { perUnit: true },
      },
    },
  };
  ctx2.TallyPlanSeal.seedDatasheetFromPlan(proj);
  assert.ok(savedTable, 'seedDatasheetFromPlan must populate empty table via TallyData.tableFromText');
  assert.equal(savedTable.rows, 2);
  assert.ok(savedTable.meta && Array.isArray(savedTable.meta.cols));
  assert.ok(savedTable.cols.some(c => c.name === 'Subject_ID'));
  assert.ok(savedTable.meta.cols.some(m => m.holds === 'Measurement' && m.unit === 'g'));

  // Calling again when a measurement is entered must preserve existing entries
  const mIdx = savedTable.meta.cols.findIndex(m => m.holds === 'Measurement');
  savedTable.cols[mIdx].cells[0] = '25.4';
  const beforeRef = savedTable;
  savedTable = null;
  ctx2.TallyPlanSeal.seedDatasheetFromPlan(proj);
  assert.equal(savedTable, null, 'must not overwrite table that already has entered data');
  assert.equal(beforeRef.cols[mIdx].cells[0], '25.4');
});

test('Moderate 8: 3-group qPCR (72 biological IDs x 3 technical wells = 216 rows, 1 blank + 1 excluded) reports cleanly and descriptive well plot notes unique IDs', async () => {
  const rctx = reportContext(WEB);
  const ids = [], arms = [], cts = [];
  let rowIdx = 0;
  for (const arm of ['Ctrl', 'Trt1', 'Trt2']) {
    for (let s = 1; s <= 24; s++) {
      const sid = `${arm}_S${s}`;
      for (let w = 1; w <= 3; w++) {
        ids.push(sid);
        arms.push(arm);
        const base = arm === 'Ctrl' ? 20 : arm === 'Trt1' ? 22 : 24;
        cts.push(rowIdx === 0 ? '' : String((base + (s % 5) * 0.2 + w * 0.05).toFixed(2)));
        rowIdx++;
      }
    }
  }
  const cols = [{ name: 'Sample_ID', cells: ids }, { name: 'Group', cells: arms }, { name: 'Ct', cells: cts }];
  const t = { rows: ids.length, cols, meta: { cols: [{ holds: 'ID' }, { holds: 'Group' }, { holds: 'Measurement' }] } };
  const labels = { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', together: false, readings: 'several', left: [{ row: 1, col: 2, why: 'outlier well', text: 'outlier well' }] } };
  rctx.TallyHandover = Object.assign({}, rctx.TallyHandover, { forSheet: () => labels });
  rctx.TallyPlan = { subj: () => ({ one: 'sample', many: 'samples' }) };
  const X = { mark: (tbl, r, j) => (r === 1 && j === 2 ? { kind: 'out', text: 'outlier well' } : null), decimals: () => 2, plural: w => (w.endsWith('s') ? w : w + 's') };
  const p = { id: 'p-qpcr', name: 'qPCR', plan: { answers: { org: 'other', groups: ['Ctrl', 'Trt1', 'Trt2'] }, sealed: null }, result: { ok: true, planned: { id: 'welchanova', test: 'welchanova', control: '' }, primary: { test: 'welchanova', result: { ok: true } } } };
  const c = await rctx.TallyReport.compute(t, p, A, rctx.TallyEngineAdapter, X);
  assert.equal(c.reason, undefined, 'qPCR repeated-ID report must not refuse as shared housing: ' + String(c.reason));
  const rep = rctx.TallyReportWriter.report(c.plan, c.results, c.data);
  const meth = rctx.TallyReportWriter.text(rep.sections.find(s => s.id === 'methods').paragraphs);
  assert.match(meth, /Seventy-two samples .* were studied, 24 in each of 3 groups/);
  assert.match(meth, /Of the 216 readings in 72 samples, 214 had a value/);

  // Direct descriptive figure distinguishes wells/readings from biological IDs
  const stDesc = P.study.fromSheet({
    cols,
    labels: { sheet: { layout: 'long', left: [{ row: 1, col: 2, kind: 'out', reason: 'outlier' }] }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }] },
    plotSpec: { figureOnly: true, mode: 'groups', cols: [2], group: 1 },
    engine: { unitRows },
  });
  assert.equal(stDesc.ok, true);
  assert.equal(stDesc.measures[0].counted.uniqueIds, 72);
  const capDesc = P.model.draw(P.model.start(stDesc).figures[0], stDesc, F).caption.map(x => x.text).join('');
  assert.match(capDesc, /72 unique IDs, technical replicates are not averaged/);
});
