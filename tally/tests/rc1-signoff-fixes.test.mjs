// Regression tests for Astra RC1 sign-off findings (16 Dec 2026):
//   1. Stop 1: ARRIVE 3b must disclose manual sub-unit exclusions inside surviving cages (nested) and surviving samples (technical replicates), even with 0 blanks.
//   2. Stop 2: Editing the same project in two browser tabs must visibly warn both tabs rather than silently overwriting saved work.
//   3. Moderate 3: Direct figures (study.js) and Identify (identify.js) must reject 17-digit numbers and underflow-to-zero values (matching data.js and handover.js lostDigits).
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tallyDir = path.join(here, '..');
const webDir = path.join(tallyDir, 'source', 'web');
const require = createRequire(import.meta.url);
const readWeb = f => fs.readFileSync(path.join(webDir, f), 'utf8');

/* ---------- Stop 1: ARRIVE 3b manual exclusion inside complete cage & complete technical-replicate sample ---------- */
test('RC1 Stop 1a: nested animal data with 1 manual exclusion in a surviving cage and 0 blanks is disclosed in ARRIVE 3b', async () => {
  const { load } = await import('../engine/results/index.mjs');
  const A = await load();
  globalThis.TallyEngineA = A;
  for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'names.js', 'handover.js', 'engine-adapter.js', 'p-words.js', 'arrive.js', 'report-writer.js', 'report-page.js']) {
    require(path.join(webDir, f));
  }
  const famDir = path.join(webDir, 'families');
  require(path.join(famDir, 'registry.js'));
  for (const f of fs.readdirSync(famDir).filter(x => x.endsWith('.js') && x !== 'registry.js')) require(path.join(famDir, f));

  const lines = ['Mouse_ID,Cage,Treatment,Weight'];
  let id = 1;
  for (let c = 1; c <= 8; c++) {
    const grp = c <= 4 ? 'Control' : 'Drug';
    const base = c <= 4 ? 20 : 24;
    for (let m = 0; m < 5; m++) {
      lines.push(`M${id++},C${c},${grp},${(base + m * 0.4 + c * 0.1).toFixed(2)}`);
    }
  }
  const table = globalThis.TallyData.tableFromText(lines.join('\n'), 'Nested', { header: true });
  const marks = [{ row: 0, col: 3, why: 'injured during handling', text: 'injured during handling' }];
  const labels = {
    sheet: { layout: 'long', together: true, reached: 'holder', paired: false, left: marks },
    cols: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'measure', sort: 'number' }],
  };

  const built = globalThis.TallyHandover.build({
    cols: table.cols,
    labels,
    chosen: { id: 'welch', factors: 'one' },
    options: {},
    engine: A,
  });
  assert.equal(built.ok, true);
  assert.equal(built.ledger.omitted.total, 0, 'all 8 cages survive');
  assert.equal(built.ledger.subunits.entered, 40);
  assert.equal(built.ledger.subunits.analysed, 39);
  assert.equal(built.ledger.subunits.excluded, 1);
  assert.ok(built.ledger.subunits.reasons.includes('injured during handling'));

  const ran = await globalThis.TallyEngineAdapter.run(A, built);
  const planDoc = {
    title: 'Nested exclusion test', species: 'mouse', unit: { one: 'cage', many: 'cages' },
    nested: {
      one: 'mouse', many: 'mice', rows: 39, holders: 8,
      gaps: {
        planned: 40, analysed: 39, entered: 8, n: 8, dropped: [], small: [], warn: {},
        groups: [{ name: 'Control', planned: 20, analysed: 19, cages: 4 }, { name: 'Drug', planned: 20, analysed: 20, cages: 4 }],
        cages: [{ name: 'C1', group: 'Control', analysed: 4, planned: 5, why: ['injured during handling'] }],
      },
    },
    factor: { one: 'treatment', many: 'treatments' },
    measures: [{ key: 'm3', name: 'Weight', unit: 'g' }],
    primary: 'm3',
  };
  const dataDoc = { entered: 8, measured: ['Weight'], leftOut: [], ledgers: { m3: built.ledger } };
  const arriveRows = globalThis.TallyReportWriter.arrive(planDoc, { m3: ran }, dataDoc);
  const r3b = arriveRows.find(r => r.id === '3b');
  assert.ok(r3b, 'ARRIVE 3b row present');
  assert.doesNotMatch(r3b.text, /nothing was excluded|none excluded|all.*used/i, '3b must not claim nothing was excluded: ' + r3b.text);
  assert.match(r3b.text, /injured during handling/, '3b names the exclusion reason: ' + r3b.text);
  assert.match(r3b.text, /19 of 20|4 of 5/, '3b reports the excluded sub-unit counts: ' + r3b.text);
});

test('RC1 Stop 1b: technical replicates with 1 manually excluded well in a surviving sample and 0 blanks is disclosed in SI and ARRIVE 3b', async () => {
  const { load } = await import('../engine/results/index.mjs');
  const A = await load();
  globalThis.TallyEngineA = A;

  const lines = ['Sample_ID,Group,Ct'];
  for (let s = 1; s <= 10; s++) {
    const grp = s <= 5 ? 'Control' : 'Treated';
    const base = s <= 5 ? 25 : 22;
    for (let w = 0; w < 3; w++) {
      lines.push(`S${s},${grp},${(base + w * 0.2 + s * 0.05).toFixed(2)}`);
    }
  }
  const table = globalThis.TallyData.tableFromText(lines.join('\n'), 'qPCR', { header: true });
  const marks = [{ row: 0, col: 2, why: 'pipetting bubble', text: 'pipetting bubble' }];
  const labels = {
    sheet: { layout: 'long', together: false, readings: 'several', paired: false, left: marks },
    cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'number' }],
  };
  const built = globalThis.TallyHandover.build({
    cols: table.cols,
    labels,
    chosen: { id: 'welch', factors: 'one' },
    options: {},
    engine: A,
  });
  assert.equal(built.ok, true, JSON.stringify(built));
  assert.equal(built.ledger.omitted.total, 0, 'all 10 biological samples survive');
  assert.equal(built.ledger.subunits.entered, 30);
  assert.equal(built.ledger.subunits.analysed, 29);
  assert.equal(built.ledger.subunits.excluded, 1);

  const ran = await globalThis.TallyEngineAdapter.run(A, built);
  assert.equal(ran.ok, true, JSON.stringify(ran));
  const planDoc = {
    title: 'qPCR replicates', species: 'mouse', unit: { one: 'sample', many: 'samples' },
    factor: { one: 'group', many: 'groups' },
    measures: [{ key: 'm2', name: 'Ct', unit: '' }],
    primary: 'm2',
  };
  const dataDoc = { entered: 10, measured: ['Ct'], leftOut: [], ledgers: { m2: built.ledger } };
  const arriveRows = globalThis.TallyReportWriter.arrive(planDoc, { m2: ran }, dataDoc);
  const r3b = arriveRows.find(r => r.id === '3b');
  assert.ok(r3b);
  assert.doesNotMatch(r3b.text, /nothing was excluded|none: all/i, '3b must not claim nothing was excluded: ' + r3b.text);
  assert.match(r3b.text, /1 of 30 readings left out/i, '3b reports the excluded replicate reading: ' + r3b.text);
  assert.match(r3b.text, /pipetting bubble/i, '3b includes the exclusion reason: ' + r3b.text);
});

/* ---------- Stop 2: Two browser tabs editing the same project notify both tabs ---------- */
test('RC1 Stop 2: concurrent edits to the same project in two tabs notify both the saving tab and the displaced tab', () => {
  const mem = new Map();
  const listeners = [];
  const makeStorage = () => ({
    getItem(k) { return mem.has(k) ? mem.get(k) : null; },
    setItem(k, v) { mem.set(k, String(v)); },
    removeItem(k) { mem.delete(k); },
  });
  const makeTab = () => {
    const msgs = [];
    const ctx = {
      console, setTimeout, clearTimeout,
      localStorage: makeStorage(),
      UI: { el: () => ({}) },
      TallyIcons: {},
      TALLY_T: { tr: (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v && k in v ? String(v[k]) : '')), trn: s => s },
      TallyApp: { say: (text, kind) => msgs.push({ text, kind }) },
      addEventListener: (ev, fn) => { if (ev === 'storage') listeners.push({ ctx, fn }); },
      document: { documentElement: { style: { setProperty: () => {} } }, getElementById: () => null, body: { classList: { contains: () => false } } },
    };
    ctx.window = ctx; ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(readWeb('project.js'), ctx);
    return { ctx, P: ctx.TallyProjects, msgs };
  };
  const init = { v: 1, folders: [], projects: [{ id: 'p1', folder: null, name: 'Study One', title: 'Study One', mode: 'quick', plan: { answers: {}, sealed: null }, sheet: { csv: 'a,b\n1,2\n', complete: true }, result: null, runs: [], at: 1 }] };
  mem.set('tally.projects', JSON.stringify(init));

  const tabA = makeTab();
  const tabB = makeTab();
  tabA.P.load();
  tabB.P.load();

  // Both tabs edit the same project concurrently from the same initial snapshot
  tabA.P.project('p1').sheet = { csv: 'a,b\n11,2\n', complete: true };
  tabB.P.project('p1').sheet = { csv: 'a,b\n1,22\n', complete: true };

  // Tab A saves first (clean, no conflict yet)
  assert.equal(tabA.P.save(), true);
  assert.equal(tabA.msgs.length, 0);

  // Tab B saves concurrently without having synced Tab A's change -> Tab B MUST be warned
  assert.equal(tabB.P.save(), true);
  assert.ok(tabB.msgs.some(m => /another tab changed/i.test(m.text) && /replaced/i.test(m.text)), 'Tab B receives visible conflict warning: ' + JSON.stringify(tabB.msgs));

  // Browser delivers storage event to Tab A -> Tab A MUST be warned that its saved edit was replaced
  for (const l of listeners) if (l.ctx === tabA.ctx) l.fn({ key: 'tally.projects' });
  assert.ok(tabA.msgs.some(m => /another tab changed/i.test(m.text) && /replaced/i.test(m.text)), 'Tab A receives visible replacement warning: ' + JSON.stringify(tabA.msgs));
});

/* ---------- Moderate 3: Direct figures & Identify reject 17-digit IDs and underflow-to-zero ---------- */
test('RC1 Moderate 3: study.js and identify.js reject 17-digit numbers and numerical underflow to 0 identically to data.js and handover.js', () => {
  const ctx = {
    console,
    TALLY_T: { tr: s => s, trn: s => s },
    TallyData: null,
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(readWeb('data.js'), ctx);
  vm.runInContext(readWeb('handover.js'), ctx);
  vm.runInContext(readWeb('identify.js'), ctx);
  vm.runInContext(readWeb('figure-page/study.js'), ctx);

  const Study = ctx.TallyFigurePage.study;
  const cells = ['12.5', '12345678901234567', '1e-400', '0', '4.2'];
  const sNums = Study.cellNumbers(cells);
  const iNums = ctx.TallyIdentify.cellNumbers(cells);
  assert.equal(sNums[0], 12.5);
  assert.ok(Number.isNaN(sNums[1]), 'study.js rejects 17-digit number');
  assert.ok(Number.isNaN(sNums[2]), 'study.js rejects underflow 1e-400 (must not become 0)');
  assert.equal(sNums[3], 0, 'literal 0 remains valid');
  assert.equal(sNums[4], 4.2);
  assert.deepEqual([...iNums], [...sNums], 'identify.js matches study.js exactly');

  // Direct figureOnly grouped figure must drop 17-digit and 1e-400 cells instead of plotting altered values
  const cols = [
    { name: 'Group', cells: ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B'] },
    { name: 'Val', cells: ['10', '12', '12345678901234567', '14', '20', '1e-400', '22', '24'] },
  ];
  const st = Study.fromSheet({
    title: 'Direct fig lostDigits',
    cols,
    info: [{ holds: 'Group' }, { holds: 'Measurement' }],
    labels: { sheet: { layout: 'long' }, cols: [{ role: 'given' }, { role: 'measure' }] },
    plotSpec: { figureOnly: true, mode: 'groups', cols: [1], group: 0 },
  });
  assert.equal(st.ok, true, JSON.stringify(st));
  const gA = [...st.measures[0].groups.find(g => g.name === 'A').values];
  const gB = [...st.measures[0].groups.find(g => g.name === 'B').values];
  assert.deepEqual(gA, [10, 12, 14], '17-digit number excluded from direct grouped figure');
  assert.deepEqual(gB, [20, 22, 24], '1e-400 underflow excluded from direct grouped figure (never plotted as 0)');

  // Direct figureOnly scatter figure must also reject 17-digit and 1e-400 cells
  const sc = Study.fromSheet({
    title: 'Direct scatter lostDigits',
    cols: [
      { name: 'X', cells: ['1', '2', '3', '12345678901234567', '5'] },
      { name: 'Y', cells: ['2', '4', '6', '8', '1e-400'] },
    ],
    info: [{ holds: 'Measurement' }, { holds: 'Measurement' }],
    labels: { sheet: { layout: 'long' }, cols: [{ role: 'measure' }, { role: 'measure' }] },
    plotSpec: { figureOnly: true, mode: 'scatter', cols: [0, 1] },
  });
  assert.equal(sc.ok, true, JSON.stringify(sc));
  assert.equal(sc.relate.rows.length, 3, 'scatter drops rows with 17-digit or underflow-to-0 values');
});
