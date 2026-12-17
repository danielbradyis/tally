// Regression checks for Tally v1 UI Rescue (13 Dec 2026):
// 1. Nested folders in project store (addFolder, renameFolder, removeFolder reparenting, moveProject, removeProject)
// 2. Dashboard removed from launch modal & top rail; File/Edit/Help menus & sidebar present
// 3. Figures: violin defaults to black (#000000), honours d.box.ink override, Difference demoted out of Best
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { load } from '../source/web/figure-page/test/load.mjs';
import { STUDIES } from '../source/web/figure-page/test/fixtures/studies.mjs';

function loadProjects() {
  const store = new Map();
  const ctx = {
    TALLY_T: { tr: (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v && k in v ? v[k] : '')) },
    UI: { el: () => ({}) },
    TallyIcons: { svg: () => '' },
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k),
    },
    document: { documentElement: { style: { setProperty: () => {} } } },
    dispatchEvent: () => {},
    Event: function (t) { this.type = t; },
  };
  ctx.globalThis = ctx;
  ctx.window = ctx;
  const code = fs.readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8');
  vm.runInNewContext(code, ctx);
  return { P: ctx.TallyProjects, store };
}

test('nested folders persist parent links and reparent children on delete', () => {
  const { P, store } = loadProjects();
  const rootF = P.addFolder('Field ecology 2026', null);
  const subF = P.addFolder('Fruit fly trials', rootF.id);
  const proj = P.addProject('Trial 1', subF.id);
  P.renameFolder(subF.id, 'Drosophila trials');
  P.renameProject(proj.id, 'Lifespan trial');

  const raw = JSON.parse(store.get('tally.projects'));
  const savedSub = raw.folders.find(f => f.id === subF.id);
  assert.equal(savedSub.parent, rootF.id);
  assert.equal(savedSub.name, 'Drosophila trials');
  assert.equal(raw.projects.find(p => p.id === proj.id).name, 'Lifespan trial');

  P.removeFolder(subF.id);
  const after = P.load();
  assert.equal(after.projects.find(p => p.id === proj.id).folder, rootF.id);
});

test('launch modal and top rail remove Projects dashboard from v1 and provide desktop menus', () => {
  const shell = fs.readFileSync(new URL('../source/web/shell.js', import.meta.url), 'utf8');
  const proj = fs.readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8');
  assert.doesNotMatch(shell, /Open Projects dashboard/);
  assert.doesNotMatch(shell, /tr\('Projects dashboard'\)/);
  assert.match(shell, /Try a sample dataset/);
  assert.match(proj, /tr\('File'\)/);
  assert.match(proj, /tr\('Analyse'\)/);
  assert.match(proj, /tr\('View'\)/);
  assert.match(proj, /function sidebar\(/);
});

test('wide interface scale clamps to 75%-160% and persists', () => {
  const { P, store } = loadProjects();
  assert.equal(P.scale(), 100);
  assert.equal(P.setScale(145, true), 145);
  assert.equal(store.get('tally.uiscale'), '145');
  assert.equal(P.setScale(200, true), 160);
  assert.equal(P.setScale(40, true), 75);
});

test('figures: Difference is demoted out of Best; violin defaults to black and honours ink override', () => {
  const { F, P } = load();
  const t2 = P.graphTable.tiers(STUDIES.two, STUDIES.two.measures[0]);
  const t3 = P.graphTable.tiers(STUDIES.three, STUDIES.three.measures[0]);
  assert.equal(t2.best.includes('diff'), false);
  assert.equal(t3.best.includes('diff'), false);
  assert.ok(t2.less.some(x => x.id === 'diff'));
  assert.ok(t3.less.some(x => x.id === 'diff'));

  const data = { groups: [{ name: 'A', values: [10, 12, 14, 15, 16, 18, 19, 20, 22, 24] }, { name: 'B', values: [15, 17, 18, 20, 21, 23, 24, 25, 27, 29] }], yTitle: 'Y' };
  const rBlack = F.make({ graph: 'violin' }, data);
  assert.equal(rBlack.ok, true);
  assert.match(rBlack.svg, /<g data-el="summary"><path[^>]*stroke="#000000"/);

  const rCustom = F.make({ graph: 'violin', box: { ink: '#d55e00' } }, data);
  assert.equal(rCustom.ok, true);
  assert.match(rCustom.svg, /<g data-el="summary"><path[^>]*stroke="#d55e00"/);

  /* Decade tick refinement: 11..51 uses increments of 10 (0..60 step 10) instead of coarse 0, 20, 40, 60 */
  const ax = F.ticks.valueAxis(11, 51);
  assert.deepEqual([ax.from, ax.to, ax.step], [0, 60, 10]);

  /* Single-panel figures omit floating letter A by default; multi-panel figures keep A, B, ... */
  const onePanel = P.model.start(STUDIES.two).figures[0];
  assert.equal(onePanel.panels.length, 1);
  assert.equal(onePanel.letters.on, false);
});

test('pruneEmpty clears blank duplicate New project items while keeping real projects', () => {
  const { P } = loadProjects();
  P.addProject('New project', null);
  P.addProject('Quick analysis', null);
  const real = P.addProject('Fruit flies', null);
  real.sheet = { csv: 'Sex,Age\nfemale,30\n' };
  P.addProject('New project', null);
  P.save();
  const removed = P.pruneEmpty();
  assert.equal(removed, 3);
  const left = P.load().projects;
  assert.equal(left.length, 1);
  assert.equal(left[0].name, 'Fruit flies');
});

test('Study checklist offline smart matcher links natural phrases across domains and respects negation', () => {
  const ctx = { window: null, document: null };
  ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(new URL('../source/web/checklist.js', import.meta.url), 'utf8'), ctx);
  const M = ctx.TallyChecklist.matchAnswer;
  assert.equal(M('share', 'individually housed, 1 per tube')?.val, 'no');
  assert.equal(M('share', 'students in the same classroom')?.val, 'yes');
  assert.equal(M('share', 'products from the same batch')?.val, 'yes');
  assert.equal(M('blinding', 'coded tubes, did not know group')?.val, 'blinded');
  assert.equal(M('blinding', 'not blinded, knew which group')?.val, 'unblinded');
  assert.equal(M('blinding', 'automated analytics software log')?.val, 'auto');
  assert.equal(M('studyType', 'A/B test assigned randomly to users')?.val, 'treatment');
  assert.equal(M('studyType', 'existing customer regions')?.val, 'observed');
  assert.equal(M('paired', 'same student measured before and after')?.val, 'paired');
});

test('Identify my data respects excluded columns and splits candidates into goal buckets', () => {
  const ctx = { window: null, document: null };
  ctx.window = ctx;
  vm.runInNewContext(fs.readFileSync(new URL('../source/web/identify.js', import.meta.url), 'utf8'), ctx);
  const tbl = {
    rows: 8,
    cols: [
      { name: 'Fly', cells: ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'] },
      { name: 'Sex', cells: ['f', 'f', 'm', 'm', 'f', 'f', 'm', 'm'] },
      { name: 'Diet', cells: ['lo', 'lo', 'lo', 'lo', 'hi', 'hi', 'hi', 'hi'] },
      { name: 'Age (d)', cells: [12, 14, 18, 20, 22, 24, 28, 30] },
    ],
  };
  const rAll = ctx.TallyIdentify.detectCandidates(tbl, { excluded: new Set(), roles: {} });
  assert.ok(rAll.cands.some(c => c.bucket === 'twofactor'));
  assert.ok(rAll.cands.some(c => c.bucket === 'two'));
  /* Excluding Diet removes the two-factor candidate cleanly */
  const rExcl = ctx.TallyIdentify.detectCandidates(tbl, { excluded: new Set([2]), roles: {} });
  assert.equal(rExcl.cands.some(c => c.bucket === 'twofactor'), false);
  assert.equal(rExcl.cands.filter(c => c.bucket === 'two').length, 1);
});

test('Ratio / % headers auto-annotate and cell colour metadata rejects unsafe values', () => {
  const ctx = {
    window: null, document: null,
    TALLY_T: { tr: s => s },
    localStorage: { getItem: () => null, setItem: () => {} },
    TallyData: { cellKind: v => (String(v ?? '').trim() === '' ? 'blank' : Number.isFinite(Number(v)) ? 'number' : 'text'), parseNumber: v => Number(v), columnInfo: () => ({ kind: 'numbers' }), LIMITS: { cols: 200, cellChars: 10000 } },
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(new URL('../source/web/sheet.js', import.meta.url), 'utf8'), ctx);
  const X = ctx.TallySheet;
  const tbl = { rows: 2, cols: [{ name: 'Column 1', cells: ['15.2', '18.4'] }, { name: 'Column 2', cells: ['1.2', '1.4'] }] };
  X.setTitles(tbl, 0, ['Cocoon shell ratio (%)', 'Whole mass (g)']);
  assert.equal(tbl.meta.cols[0].info?.sort, 'ratio');
  assert.equal(tbl.meta.cols[0].unit, '%');
  assert.equal(tbl.meta.cols[1].unit, 'g');
  /* Strict hex validation on cell bg/fg formatting */
  const cleaned = X.applyMeta({ rows: 2, cols: [{ name: 'A', cells: ['1', '2'] }] }, {
    cols: [{}],
    marks: {},
    fmt: {
      '0,0': { bg: '#fef08a', fg: '#b91c1c', b: true },
      '1,0': { bg: 'url(javascript:alert(1))', fg: 'red;position:fixed' },
    },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(cleaned.meta.fmt['0,0'])), { b: true, bg: '#fef08a', fg: '#b91c1c' });
  assert.equal(cleaned.meta.fmt['1,0'], undefined);
});

test('Pass 10: grouped scatter draws per-group trend lines, 95% bands, legend, and supports X/Y swap on Figures page', () => {
  const { F, P, ctx } = load();
  vm.runInContext(fs.readFileSync(new URL('../source/web/handover.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/figure-page/study.js', import.meta.url), 'utf8'), ctx);

  /* Direct multi-series graphs-relate.js drawing */
  const bandA = [{ x: 1, fit: 2, ciLo: 1.5, ciHi: 2.5 }, { x: 5, fit: 6, ciLo: 5.4, ciHi: 6.6 }];
  const bandB = [{ x: 1, fit: 5, ciLo: 4.5, ciHi: 5.5 }, { x: 5, fit: 4, ciLo: 3.4, ciHi: 4.6 }];
  const gRes = F.make({ graph: 'relate', fit: { line: true, band: true } }, {
    series: [
      { name: 'Female', points: [{ x: 1, y: 2.1 }, { x: 3, y: 4.0 }, { x: 5, y: 5.9 }], fit: { band: bandA } },
      { name: 'Male', points: [{ x: 1, y: 4.9 }, { x: 3, y: 4.5 }, { x: 5, y: 4.1 }], fit: { band: bandB } },
    ],
    xTitle: 'Ratio (%)',
    yTitle: 'Mass (g)',
  });
  assert.equal(gRes.ok, true);
  assert.match(gRes.svg, /data-el="fit-line"/);
  assert.match(gRes.svg, /data-el="band"/);
  assert.match(gRes.svg, /data-el="legend"/);
  assert.match(gRes.svg, />Female</);
  assert.match(gRes.svg, />Male</);

  /* study.fromSheet for scatter/regression + live X/Y swap */
  const cols = [
    { name: 'Sex', cells: ['Female', 'Female', 'Female', 'Female', 'Male', 'Male', 'Male', 'Male'] },
    { name: 'Ratio (%)', cells: ['15.0', '16.5', '18.0', '19.5', '20.0', '21.5', '23.0', '24.5'] },
    { name: 'Mass (g)', cells: ['1.10', '1.22', '1.35', '1.48', '0.78', '0.84', '0.92', '0.99'] },
  ];
  const labels = {
    sheet: { layout: 'wide', paired: true, together: false, relate: { x: 1, y: 2, group: 0, showLine: true, showBand: true } },
    cols: [{ role: 'given' }, { role: 'measure' }, { role: 'measure' }],
  };
  const st = P.study.fromSheet({ cols, labels, planned: 'regression' });
  assert.equal(st.ok, true);
  assert.ok(st.relate);
  const fig = P.model.start(st).figures[0];
  assert.equal(fig.panels.length, 1);
  assert.equal(fig.panels[0].d.graph, 'fit');
  const drawn = P.model.draw(fig, st, F);
  assert.equal(drawn.ok, true, drawn.reason);
  assert.match(drawn.svg, /Ratio \(%\)/);
  assert.match(drawn.svg, /Mass \(g\)/);
  assert.match(drawn.svg, /data-el="fit-line"/);
  assert.match(drawn.svg, />Female</);
  assert.match(drawn.svg, />Male</);

  /* Swap X and Y live */
  fig.panels[0].d.swapXY = true;
  const swapped = P.model.draw(fig, st, F);
  assert.equal(swapped.ok, true);
  assert.match(swapped.caption.map(c => c.text).join(''), /Ratio against Mass/);
});

test('Pass 10: project store persists multi-analyses and ribbon/sidebar copy matches updates', () => {
  const { P, store } = loadProjects();
  const pr = P.addProject('Multi study', null);
  pr.analyses = [
    { id: 'a-1', label: 'Mass vs Ratio (Sex)', test: 'regression', cfg: { layout: 'wide', cols: [5, 3], splitGroup: 1 }, at: Date.now() },
    { id: 'a-2', label: 'Ratio by Sex', test: 'welch', cfg: { layout: 'long', group: 1, measure: 5 }, at: Date.now() },
  ];
  pr.activeAnalysisId = 'a-2';
  P.save();
  const reloaded = JSON.parse(store.get('tally.projects'));
  const exp = reloaded.projects[0].experiments ? reloaded.projects[0].experiments[0] : reloaded.projects[0];
  assert.equal(exp.analyses.length, 2);
  assert.equal(exp.activeAnalysisId, 'a-2');

  const projSrc = fs.readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8');
  assert.doesNotMatch(projSrc, /tr\('Copy with figures'\)/);
  assert.match(projSrc, /tr\('Copy all'\)/);
  assert.match(projSrc, /tr\('Trial notes'\)/);
  assert.match(projSrc, /ribCompound\('rowThumb'/);
  assert.match(projSrc, /ribCompound\('colThumb'/);
  assert.match(projSrc, /ribCompound\('sortThumb'/);
  assert.match(projSrc, /alignRange/);
});

test('Pass 11: multi-day growth curves draw cleanly across partial blanks and survive save/reload', () => {
  const { F, P, ctx } = load();
  vm.runInContext(fs.readFileSync(new URL('../source/web/data.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/sheet.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/handover.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/figure-page/study.js', import.meta.url), 'utf8'), ctx);

  /* 8-day daily growth sheet with Female/Male groups and missing Day 7-8 readings */
  const cols = [
    { name: 'ID', cells: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'] },
    { name: 'Sex', cells: ['Female', 'Female', 'Female', 'Female', 'Male', 'Male', 'Male', 'Male'] },
    { name: 'Day 1 (g)', cells: ['0.42', '0.45', '0.41', '0.44', '0.39', '0.41', '0.38', '0.40'] },
    { name: 'Day 2 (g)', cells: ['0.68', '0.72', '0.65', '0.70', '0.60', '0.62', '0.58', '0.61'] },
    { name: 'Day 3 (g)', cells: ['1.05', '1.12', '1.01', '1.08', '0.92', '0.95', '0.88', '0.91'] },
    { name: 'Day 4 (g)', cells: ['1.52', '1.60', '1.48', '1.55', '1.31', '1.35', '1.28', '1.33'] },
    { name: 'Day 5 (g)', cells: ['2.04', '2.15', '1.98', '2.10', '1.75', '1.80', '1.70', '1.76'] },
    { name: 'Day 6 (g)', cells: ['2.51', '2.64', '2.45', '2.58', '2.18', '2.22', '2.11', '2.19'] },
    { name: 'Day 7 (g)', cells: ['2.88', '2.95', '2.80', '', '2.48', '2.52', '2.41', ''] },
    { name: 'Day 8 (g)', cells: ['3.02', '3.10', '', '', '2.60', '', '2.55', ''] },
  ];
  const rawLabels = {
    sheet: { layout: 'wide', paired: true, differs: 'when', together: false, timeCourse: { cols: [2, 3, 4, 5, 6, 7, 8, 9], group: 1, errorBar: 'ci95', showIndiv: true } },
    cols: [{ role: 'id' }, { role: 'given' }, ...Array.from({ length: 8 }, () => ({ role: 'measure', unit: 'g' }))],
  };
  /* cleanLabels preserves timeCourse across save/reload */
  const cleaned = ctx.TallySheet.cleanLabels(rawLabels, cols.length);
  assert.ok(cleaned && cleaned.sheet.timeCourse);
  assert.deepEqual([...cleaned.sheet.timeCourse.cols], [2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(cleaned.sheet.timeCourse.group, 1);

  const st = P.study.fromSheet({ cols, labels: cleaned, planned: 'rmanova' });
  assert.equal(st.ok, true, st.reason);
  assert.ok(st.timeCourse);
  assert.equal(st.timeCourse.categories.length, 8);
  const fig = P.model.start(st).figures[0];
  assert.equal(fig.panels[0].d.graph, 'timecourse');
  const drawn = P.model.draw(fig, st, F);
  assert.equal(drawn.ok, true, drawn.reason);
  assert.match(drawn.svg, />Day</);
  assert.match(drawn.svg, />1</);
  assert.match(drawn.svg, />8</);
  assert.match(drawn.svg, />Female</);
  assert.match(drawn.svg, />Male</);
  assert.match(drawn.svg, /data-el="interval"/);
  assert.match(drawn.svg, /data-el="tracks"/);
});

test('Pass 11: blankCells skips sheet-marked cells, C30 avoids doubled wording, and row-number right-click is wired', () => {
  const ctx = {
    TALLY_T: { tr: (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v && k in v ? v[k] : '')), trn: (n, a, b) => (n === 1 ? a : b).replace('{n}', String(n)) },
    localStorage: { getItem: () => null, setItem: () => {} },
    navigator: { platform: 'Win32' },
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/data.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/sheet.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/panel.js', import.meta.url), 'utf8'), ctx);
  const t = {
    name: 'Growth',
    rows: 4,
    cols: [
      { name: 'ID', cells: ['A1', 'A2', 'A3', 'A4'] },
      { name: 'Day 1 (g)', cells: ['1.1', '1.2', '1.3', '1.4'] },
      { name: 'Day 2 (g)', cells: ['2.1', '', '', ''] },
    ],
  };
  ctx.TallySheet.ensure(t);
  ctx.TallyPanel.columns.setRole(t, 1, 'measure', true);
  ctx.TallyPanel.columns.setRole(t, 2, 'measure', true);
  /* Mark row 1 col 2 as died, and row 2 col 2 as out */
  ctx.TallySheet.setMark(t, 1, 2, 'died', 'Died / lost');
  ctx.TallySheet.setMark(t, 2, 2, 'out', 'Finished early / reached endpoint');
  assert.equal(ctx.TallyPanel.columns.blankCells(t, false).length, 3);
  const open = ctx.TallyPanel.columns.blankCells(t, true);
  assert.equal(open.length, 1);
  assert.deepEqual([...open[0]], [3, 2]);
  assert.match(ctx.TallyPanel.RQ.C30.textPlain, /record the measurements/i);
  assert.doesNotMatch(ctx.TallyPanel.RQ.C30.textPlain, /measure the measurements/i);

  const gridSrc = fs.readFileSync(new URL('../source/web/grid.js', import.meta.url), 'utf8');
  assert.match(gridSrc, /closest\('\.gn\[data-r\]'\)/);
  assert.match(gridSrc, /Finished early \/ reached endpoint/);
  assert.ok(gridSrc.indexOf("Leave this row out") < gridSrc.indexOf("Insert a row above"));
});

test('Pass 12: direct figure-only plotting draws without analysis, respects exclusions, omits P brackets, and suggests exploratory tests', () => {
  const { F, P, ctx } = load();
  vm.runInContext(fs.readFileSync(new URL('../source/web/data.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/sheet.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/handover.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/figure-page/study.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/figure-page/tabs.js', import.meta.url), 'utf8'), ctx);

  const cols = [
    { name: 'Animal', cells: ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'] },
    { name: 'Sex', cells: ['Female', 'Female', 'Female', 'Female', 'Male', 'Male', 'Male', 'Male'] },
    { name: 'Pupal mass (g)', cells: ['1.12', '1.18', '1.25', '1.31', '0.91', '0.95', '0.99', '9.99'] },
    { name: 'Shell ratio (%)', cells: ['16.2', '17.1', '17.8', '18.5', '19.4', '20.1', '20.8', '21.5'] },
    { name: 'Day 1 (g)', cells: ['0.40', '0.42', '0.41', '0.44', '0.38', '0.39', '0.40', '0.41'] },
    { name: 'Day 2 (g)', cells: ['0.80', '0.84', '0.81', '0.86', '0.72', '0.75', '0.77', '0.78'] },
    { name: 'Day 3 (g)', cells: ['1.30', '1.35', '1.32', '1.40', '1.10', '1.15', '1.18', ''] },
  ];

  /* 1. cleanLabels persists valid plotSpec and drops invalid mode */
  const rawPlot = {
    sheet: { plotSpec: { mode: 'groups', cols: [2], group: 1, paired: false, figureOnly: true }, left: [{ row: 7, col: 2, why: 'left_out', text: 'outlier' }] },
    cols: cols.map(() => ({ role: 'none' })),
  };
  const cleaned = ctx.TallySheet.cleanLabels(rawPlot, cols.length);
  assert.ok(cleaned && cleaned.sheet.plotSpec);
  assert.equal(cleaned.sheet.plotSpec.mode, 'groups');
  assert.deepEqual([...cleaned.sheet.plotSpec.cols], [2]);
  assert.equal(cleaned.sheet.plotSpec.group, 1);
  const badPlot = ctx.TallySheet.cleanLabels({ sheet: { plotSpec: { mode: 'bogus', cols: [2], group: 1 } }, cols: cols.map(() => ({ role: 'none' })) }, cols.length);
  assert.equal(badPlot.sheet.plotSpec, undefined);

  /* 2. Without plotSpec, unlabelled sheet still refuses cleanly as before */
  const refused = P.study.fromSheet({ cols, labels: { sheet: {}, cols: cols.map(() => ({ role: 'none' })) } });
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, 'label_missing');

  /* 3. Grouped figure-only plot: works without together/analysis, skips excluded outlier (row 7), omits brackets */
  const grpStudy = P.study.fromSheet({ cols, labels: cleaned, plotSpec: cleaned.sheet.plotSpec });
  assert.equal(grpStudy.ok, true, grpStudy.reason);
  assert.equal(grpStudy.figureOnly, true);
  assert.equal(grpStudy.planned, 'figure_only');
  assert.equal(P.model.bracketsAllowed(grpStudy), false);
  assert.equal(grpStudy.measures[0].groups[1].values.length, 3); /* row 7 (9.99) excluded! */
  const grpFig = P.model.start(grpStudy).figures[0];
  assert.equal(grpFig.panels[0].d.comparisons, 'none');
  const grpDrawn = P.model.draw(grpFig, grpStudy, F);
  assert.equal(grpDrawn.ok, true, grpDrawn.reason);
  const capText = grpDrawn.caption.map(c => c.text).join('');
  assert.match(capText, /Descriptive figure only; no statistical test has been run\./);
  const grpSug = P.suggestTests(grpStudy, grpFig.panels[0]);
  assert.equal(grpSug.kind, 'two_groups');
  assert.deepEqual([...grpSug.tests.map(t => t.id)], ['welch', 'mannwhitney', 'logwelch']);

  /* 4. Scatter figure-only plot: defaults to pure scatter (no regression line forced) and updates suggestions on swapXY / splitGroup */
  const scatSpec = { mode: 'scatter', cols: [2, 3], group: -1, paired: false, figureOnly: true };
  const scatStudy = P.study.fromSheet({ cols, labels: { sheet: { left: [] }, cols: cols.map(() => ({ role: 'none' })) }, plotSpec: scatSpec });
  assert.equal(scatStudy.ok, true, scatStudy.reason);
  assert.equal(scatStudy.figureOnly, true);
  const scatFig = P.model.start(scatStudy).figures[0];
  assert.equal(scatFig.panels[0].d.graph, 'scatter');
  const scatDrawn = P.model.draw(scatFig, scatStudy, F);
  assert.equal(scatDrawn.ok, true, scatDrawn.reason);
  const scatSug1 = P.suggestTests(scatStudy, scatFig.panels[0]);
  assert.equal(scatSug1.kind, 'scatter');
  assert.deepEqual([...scatSug1.tests.map(t => t.id)], ['regression', 'pearson', 'spearman']);
  assert.deepEqual([...scatSug1.tests[0].cfg.cols], [2, 3]);
  scatFig.panels[0].d.swapXY = true;
  scatFig.panels[0].d.splitGroup = 1;
  const scatSug2 = P.suggestTests(scatStudy, scatFig.panels[0]);
  assert.deepEqual([...scatSug2.tests[0].cfg.cols], [3, 2]);
  assert.equal(scatSug2.tests[0].cfg.splitGroup, 1);
  assert.match(scatSug2.tests[0].name, /Sex/);

  /* 5. Time-course figure-only plot: defaults to SD error bars, draws cleanly, suggests repeated-measures tests */
  const tcSpec = { mode: 'timecourse', cols: [4, 5, 6], group: 1, paired: true, figureOnly: true };
  const tcStudy = P.study.fromSheet({ cols, labels: { sheet: { left: [] }, cols: cols.map(() => ({ role: 'none' })) }, plotSpec: tcSpec });
  assert.equal(tcStudy.ok, true, tcStudy.reason);
  const tcFig = P.model.start(tcStudy).figures[0];
  assert.equal(tcFig.panels[0].d.errorBar, 'sd');
  const tcDrawn = P.model.draw(tcFig, tcStudy, F);
  assert.equal(tcDrawn.ok, true, tcDrawn.reason);
  const tcSug = P.suggestTests(tcStudy, tcFig.panels[0]);
  assert.equal(tcSug.kind, 'timecourse');
  assert.deepEqual([...tcSug.tests.map(t => t.id)], ['rmanova', 'friedman', 'logrmanova']);

  /* 6. Single-column figure-only plot: suggests summary & one-sample tests */
  const oneSpec = { mode: 'single', cols: [2], group: -1, paired: false, figureOnly: true };
  const oneStudy = P.study.fromSheet({ cols, labels: { sheet: { left: [] }, cols: cols.map(() => ({ role: 'none' })) }, plotSpec: oneSpec });
  assert.equal(oneStudy.ok, true, oneStudy.reason);
  const oneFig = P.model.start(oneStudy).figures[0];
  const oneSug = P.suggestTests(oneStudy, oneFig.panels[0]);
  assert.equal(oneSug.kind, 'single');
  assert.deepEqual([...oneSug.tests.map(t => t.id)], ['desc:summary', 'onesample', 'wilcoxon1']);
  assert.ok(oneStudy.plotMeta.groupChoices.some(g => g.col === 1));
});

test('Pass 13: time-course extracts Day/1..8, keeps real Female/Male groups, preserves y-title edits, draws stars, and supports Sex label + Ctrl+cell marking', () => {
  const { F, P, ctx } = load();
  vm.runInContext(fs.readFileSync(new URL('../source/web/data.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/sheet.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/handover.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/figure-page/study.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/figure-page/tabs.js', import.meta.url), 'utf8'), ctx);

  /* 1. Sex is a valid label choice in sheet.js */
  const t0 = { name: 'T', rows: 2, cols: [{ name: 'Sex', cells: ['Female', 'Male'] }] };
  ctx.TallySheet.ensure(t0);
  const choices = ctx.TallySheet.labelChoices(t0, 0, 'holds').map(x => x[0]);
  assert.ok(choices.includes('sex'));

  /* 2. Time-course study: Day 1..Day 4 -> xTitle "Day", tickLabels ["1","2","3","4"], real groups ["Female","Male"], no m.col overwrite */
  const cols = [
    { name: 'ID', cells: ['F1', 'F2', 'F3', 'F4', 'M1', 'M2', 'M3', 'M4'] },
    { name: 'Sex', cells: ['Female', 'Female', 'Female', 'Female', 'Male', 'Male', 'Male', 'Male'] },
    { name: 'Day 1 (g)', cells: ['0.50', '0.52', '0.49', '0.51', '0.48', '0.50', '0.47', '0.49'] },
    { name: 'Day 2 (g)', cells: ['1.10', '1.14', '1.08', '1.12', '0.95', '0.98', '0.93', '0.96'] },
    { name: 'Day 3 (g)', cells: ['2.10', '2.18', '2.05', '2.14', '1.60', '1.66', '1.58', '1.62'] },
    { name: 'Day 4 (g)', cells: ['3.40', '3.50', '3.35', '3.45', '2.30', '2.38', '2.26', '2.34'] },
  ];
  const labels = {
    sheet: { layout: 'wide', paired: true, together: false, timeCourse: { cols: [2, 3, 4, 5], group: 1, errorBar: 'ci95', showIndiv: false } },
    cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', unit: 'g' }, { role: 'measure', unit: 'g' }, { role: 'measure', unit: 'g' }, { role: 'measure', unit: 'g' }],
  };
  const st = P.study.fromSheet({ cols, labels, planned: 'rmanova' });
  assert.equal(st.ok, true, st.reason);
  assert.equal(st.xTitle, 'Day');
  assert.deepEqual([...st.timeCourse.tickLabels], ['1', '2', '3', '4']);
  assert.equal(st.timeCourse.yName, 'Mass');
  assert.equal(st.measures[0].col, undefined);
  assert.deepEqual([...st.measures[0].groups.map(g => g.name)], ['Female', 'Male']);

  const fig = P.model.start(st).figures[0];
  fig.panels[0].d.titles = { y: 'Larval weight (g)', x: '' };
  const drawn = P.model.draw(fig, st, F);
  assert.equal(drawn.ok, true, drawn.reason);
  assert.match(drawn.svg, /Larval weight \(g\)/);
  assert.match(drawn.svg, /data-el="brackets"/); /* Holm significance stars rendered on Figure Editor! */

  /* 3. Grid Ctrl+click multi-cell marking & shared TallyPalette are wired */
  const gridSrc = fs.readFileSync(new URL('../source/web/grid.js', import.meta.url), 'utf8');
  const projSrc = fs.readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8');
  assert.match(gridSrc, /extraCells/);
  assert.match(gridSrc, /row-died/);
  assert.match(projSrc, /TallyPalette/);
  assert.match(projSrc, /duplicateProject/);
});

test('Pass 14: copyLabels protects numeric columns from Sex role, Figures auto-detects 8-day timeCourse by Sex, Finished early never becomes died, and topic (i) info + sidebar multi-select + Reset figure are wired', () => {
  const { P, ctx } = load();
  vm.runInContext(fs.readFileSync(new URL('../source/web/data.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/sheet.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/handover.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/figure-page/study.js', import.meta.url), 'utf8'), ctx);

  /* 1. copyLabels NEVER copies Sex onto continuous numeric Day columns */
  const nRows = 14;
  const cols = [
    { name: 'Larva', cells: Array.from({ length: nRows }, (_, i) => (i < 7 ? 'F' : 'M') + (i + 1)) },
    { name: 'Sex', cells: Array.from({ length: nRows }, (_, i) => (i < 7 ? 'Female' : 'Male')) },
    { name: 'Day 1 (g)', cells: Array.from({ length: nRows }, (_, i) => (0.50 + i * 0.03).toFixed(3)) },
    { name: 'Day 2 (g)', cells: Array.from({ length: nRows }, (_, i) => (1.05 + i * 0.04).toFixed(3)) },
    { name: 'Day 3 (g)', cells: Array.from({ length: nRows }, (_, i) => (1.65 + i * 0.05).toFixed(3)) },
    { name: 'Day 4 (g)', cells: Array.from({ length: nRows }, (_, i) => (2.25 + i * 0.06).toFixed(3)) },
    { name: 'Status at end of instar', cells: Array.from({ length: nRows }, (_, i) => (i === 13 ? 'Spinning on day 8' : 'Completed')) },
  ];
  const tbl = { name: 'Silkworm', rows: nRows, cols };
  ctx.TallySheet.ensure(tbl);
  ctx.TallySheet.setLabel(tbl, 1, 'holds', 'sex');
  ctx.TallySheet.copyLabels(tbl, 1, ['holds'], [2, 3, 4, 5], true);
  assert.notEqual(tbl.meta.cols[2].info && tbl.meta.cols[2].info.holds, 'sex');
  assert.notEqual(tbl.meta.cols[5].info && tbl.meta.cols[5].info.holds, 'sex');

  /* 2. Figures (forProject) auto-detects multi-day timeCourse by Sex even with no prior analysis (never random single day) */
  const autoStudy = P.study.forProject({ id: 'p-1', title: 'Silkworm', plan: { answers: {} } }, tbl, null);
  assert.equal(autoStudy.ok, true, autoStudy.reason);
  assert.ok(autoStudy.timeCourse, 'expected auto-detected timeCourse');
  assert.deepEqual([...autoStudy.timeCourse.cols], [2, 3, 4, 5]);
  assert.equal(autoStudy.timeCourse.groupCol, 1);
  assert.equal(autoStudy.timeCourse.groupName, 'Sex');

  /* 3. Topic-specific (i) help, unified Finished early marks, sidebar multi-select, and Reset figure wiring */
  const labelsSrc = fs.readFileSync(new URL('../source/web/labels.js', import.meta.url), 'utf8');
  const gridSrc = fs.readFileSync(new URL('../source/web/grid.js', import.meta.url), 'utf8');
  const projSrc = fs.readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8');
  const figSrc = fs.readFileSync(new URL('../source/web/figure-page/figure-page.js', import.meta.url), 'utf8');
  assert.match(labelsSrc, /CHOICE_INFO/);
  assert.match(labelsSrc, /holds:sex/);
  assert.match(labelsSrc, /lm-sexbar/);
  assert.match(gridSrc, /isEarlyMark/);
  assert.match(gridSrc, /closest\('dialog'\)/);
  assert.match(gridSrc, /ctrlDragging/);
  assert.match(projSrc, /sbSelected/);
  assert.match(projSrc, /getFa/);
  assert.match(figSrc, /doResetFigure/);
});

test('Pass 15: Tally Patch data-only security checker, separate ribbon button, clear o_differs/o_given wording, Enter-to-advance, and multi-day Help choose handoff', () => {
  const { ctx } = load();
  const storeMap = new Map();
  ctx.localStorage = {
    getItem: k => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => storeMap.set(k, String(v)),
    removeItem: k => storeMap.delete(k),
  };
  ctx.TALLY_VERSION = '1.0.0';
  ctx.TrialSession = { check: s => (s && Array.isArray(s.sections) ? { errors: [] } : { errors: ['missing sections'] }) };
  vm.runInContext(fs.readFileSync(new URL('../source/web/patches.js', import.meta.url), 'utf8'), ctx);
  const P = ctx.TallyPatches;
  assert.ok(P && ctx.TallyAddin === P, 'TallyPatches exposed and aliased');

  const validPatch = {
    format: 1, id: 'circadian-demo', name: 'Circadian Demo Pack', version: '1.0.0', kind: 'questions',
    tally_min: '1.0.0', channel: 'release', methods: ['circadian.cosinor'],
    session: { sections: [{ id: 's1', title: 'Setup' }], screens: [] },
  };
  const ok = P.add(JSON.stringify(validPatch));
  assert.equal(ok.ok, true, ok.why);
  assert.equal(P.list().length, 1);
  assert.equal(P.list()[0].name, 'Circadian Demo Pack');
  assert.ok(ctx.TALLY_ADDIN_SESSIONS['circadian-demo']);

  /* Security refusals: script tags, javascript: URI, code key, prototype pollution, CSV/non-JSON */
  const badScript = P.add(JSON.stringify(Object.assign({}, validPatch, { id: 'bad-script', name: '<script>alert(1)</script>' })));
  assert.equal(badScript.ok, false);
  const badCodeKey = P.add(JSON.stringify(Object.assign({}, validPatch, { id: 'bad-code', code: 'alert(1)' })));
  assert.equal(badCodeKey.ok, false);
  const badProto = P.add('{"format":1,"id":"bad-proto","__proto__":{"polluted":true}}');
  assert.equal(badProto.ok, false);
  const badCsv = P.add('Larva,Sex,Day 1 (g)\nF01,Female,0.69');
  assert.equal(badCsv.ok, false);
  assert.match(badCsv.why, /Open/);

  /* Remove cleanly */
  assert.equal(P.remove('circadian-demo'), true);
  assert.equal(P.list().length, 0);

  /* Ribbon button + Help menu + Help choose fixes wired */
  const projSrc = fs.readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8');
  const helpSrc = fs.readFileSync(new URL('../source/web/help-extra.js', import.meta.url), 'utf8');
  const qflowSrc = fs.readFileSync(new URL('../source/web/qflow.js', import.meta.url), 'utf8');
  const engSrc = fs.readFileSync(new URL('../tools/session-tester/engine.js', import.meta.url), 'utf8');
  const panelSrc = fs.readFileSync(new URL('../source/web/panel.js', import.meta.url), 'utf8');
  assert.match(projSrc, /Tally Patch/);
  assert.match(projSrc, /rb-patch/);
  assert.match(helpSrc, /Tally Patches/);
  assert.match(qflowSrc, /What treatment or intervention did they get\?/);
  assert.match(qflowSrc, /No treatment was given/);
  assert.match(engSrc, /onEnterNext/);
  assert.match(engSrc, /main\.querySelectorAll\('\[data-act\]'\)/);
  assert.match(panelSrc, /splitGroup:\s*g/);

  /* Zero flash of legacy teal start screen (#bar / #start) at boot */
  const appHtml = fs.readFileSync(new URL('../source/web/app.html', import.meta.url), 'utf8');
  const shellSrc = fs.readFileSync(new URL('../source/web/shell.js', import.meta.url), 'utf8');
  assert.match(appHtml, /<body class="nlook boot-hide">/);
  assert.match(appHtml, /<section id="start" class="view" aria-label="Start" hidden><\/section>/);
  assert.match(shellSrc, /classList\.remove\('boot-hide'\)/);
});

test('Pass 16: single publication figure engine across Result/Figures/Report, zero-gridline Identify previews, bulleted Partial eta^2, table titles/legends, and full-width pairwise layout', () => {
  const { F, P, ctx } = load();
  vm.runInContext(fs.readFileSync(new URL('../source/web/data.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/sheet.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/handover.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../source/web/figure-page/study.js', import.meta.url), 'utf8'), ctx);

  /* 1. Multi-day growth figure defaults to 120 mm (1.5 cols), includes star key in caption, and propagates edits */
  const cols = [
    { name: 'Larva', cells: ['F1', 'F2', 'F3', 'F4', 'M1', 'M2', 'M3', 'M4'] },
    { name: 'Sex', cells: ['Female', 'Female', 'Female', 'Female', 'Male', 'Male', 'Male', 'Male'] },
    { name: 'Day 1 (g)', cells: ['0.69', '0.63', '0.65', '0.70', '0.73', '0.68', '0.65', '0.70'] },
    { name: 'Day 2 (g)', cells: ['1.53', '1.02', '1.17', '1.45', '1.03', '1.11', '1.05', '1.14'] },
    { name: 'Day 3 (g)', cells: ['2.09', '1.69', '1.84', '2.30', '1.57', '1.84', '1.62', '1.78'] },
    { name: 'Day 4 (g)', cells: ['2.78', '2.29', '2.56', '3.11', '1.89', '2.15', '1.96', '2.10'] },
    { name: 'Day 5 (g)', cells: ['3.37', '2.75', '3.17', '3.52', '2.04', '2.40', '2.18', '2.35'] },
    { name: 'Day 6 (g)', cells: ['3.78', '3.21', '3.73', '4.25', '2.26', '2.65', '2.41', '2.55'] },
    { name: 'Day 7 (g)', cells: ['3.98', '3.55', '3.99', '4.47', '2.23', '2.70', '2.45', '2.60'] },
    { name: 'Day 8 (g)', cells: ['3.99', '3.56', '4.13', '4.87', '2.23', '2.68', '2.42', '2.58'] },
  ];
  const labels = {
    sheet: { layout: 'wide', paired: true, differs: 'when', together: false, timeCourse: { cols: [2, 3, 4, 5, 6, 7, 8, 9], group: 1, errorBar: 'ci95', showIndiv: false } },
    cols: [{ role: 'id' }, { role: 'given' }, ...Array.from({ length: 8 }, () => ({ role: 'measure', unit: 'g' }))],
  };
  const st = P.study.fromSheet({ cols, labels, planned: 'rmanova' });
  const pg = P.model.start(st);
  const fig = pg.figures[0];
  assert.equal(fig.layout.width, 120, '6+ timepoints default to 1.5-column width (120 mm)');
  const drawn = P.model.draw(fig, st, F);
  assert.equal(drawn.ok, true);
  assert.doesNotMatch(drawn.svg, /stroke="#e2e8f0"/, 'zero horizontal gridlines in publication figure');
  assert.match(drawn.svg, />Day</);
  assert.match(drawn.svg, />1</);
  assert.match(drawn.svg, />8</);
  const capTxt = drawn.caption.map(c => c.text).join('');
  assert.match(capTxt, /Holm-adjusted group comparison at each day/);

  /* Edit y-axis title and error bars on the shared figure record -> updated SVG reflects both */
  fig.panels[0].d.titles = { y: 'Larval mass (g)' };
  fig.panels[0].d.errorBar = 'sd';
  const drawnEdited = P.model.draw(fig, st, F);
  assert.equal(drawnEdited.ok, true);
  assert.match(drawnEdited.svg, /Larval mass \(g\)/);
  assert.match(drawnEdited.caption.map(c => c.text).join(''), /mean and SD/);

  /* 2. Report page always uses TallyFigurePage for timeCourse/relate (even unedited) and checks FS.page before fam.report.draw */
  const repSrc = fs.readFileSync(new URL('../source/web/report-page.js', import.meta.url), 'utf8');
  assert.match(repSrc, /hasRichPlot\s*=\s*!!\(sheetRec\s*&&\s*\(sheetRec\.timeCourse\s*\|\|\s*sheetRec\.relate\)\)/);
  assert.match(repSrc, /const sheetSig\s*=/);
  const idxPage = repSrc.indexOf('const FS = c.figs, edited =');
  const idxFamDraw = repSrc.indexOf('if (fam && fam.report && fam.report.draw)');
  assert.ok(idxPage > 0 && idxFamDraw > idxPage, 'report-page.js checks FS.page before fam.report.draw');

  /* 3. Identify preview: zero gridlines (#e2e8f0), Day + 1..8 ticks, and no bogus Over time on mixed-unit cocoon measurements */
  const idSrc = fs.readFileSync(new URL('../source/web/identify.js', import.meta.url), 'utf8');
  assert.doesNotMatch(idSrc, /stroke="#e2e8f0"/, 'identify.js has zero gridline strokes');
  assert.match(idSrc, /function splitTimeCols\(/);
  assert.match(idSrc, /const sameUnitRepeated\s*=/);

  /* 4. Result page: unified figure renderer, bulleted Partial eta^2, table titles/legends, and full-width .res-wide */
  const qSrc = fs.readFileSync(new URL('../source/web/quick.js', import.meta.url), 'utf8');
  const cssSrc = fs.readFileSync(new URL('../source/web/look.css', import.meta.url), 'utf8');
  assert.match(qSrc, /function drawFigurePage\(/);
  assert.match(qSrc, /function syncFigurePanelPatch\(/);
  assert.match(qSrc, /function polishResultTables\(/);
  assert.match(qSrc, /tc-sum-eta-list/);
  assert.match(qSrc, /0 = none/);
  assert.match(qSrc, /0\.14\+ = large/);
  assert.match(qSrc, /Close to 1 = strong, consistent change/);
  assert.match(qSrc, /Table 2\. Group comparison at each/);
  assert.match(qSrc, /class: 'res-wide'/);
  assert.match(cssSrc, /\.tc-sum-eta-list/);
  assert.match(cssSrc, /#result \.res-wide/);
  assert.match(cssSrc, /caption\.rtab-cap/);

  /* 5. Time-course Report prose: human trajectory narrative + group comparison + 3 titled tables (no 28-pair wall of text!) */
  const rwSrc = fs.readFileSync(new URL('../source/web/report-writer.js', import.meta.url), 'utf8');
  assert.match(rwSrc, /function timeCourseMethods\(/);
  assert.match(rwSrc, /function timeCourseResults\(/);
  assert.match(rwSrc, /the pooled change \{span\} was uncertain/);
  assert.match(rwSrc, /differed on \{days\} after adjustment/);
  assert.match(repSrc, /function buildTimeCourseReport\(/);
  assert.match(repSrc, /function inferIdNoun\(/);

  /* 6. Pass 18: Fable 2-step calm Identify my data layout (goal cards, numbered questions, Edit columns drawer) */
  assert.match(idSrc, /What would you like to find out\?/);
  assert.match(idSrc, /Change what I want to find out/);
  assert.match(idSrc, /Quick check before running your test/);
  assert.match(idSrc, /Answer 1 more question to run a test/);
  assert.match(idSrc, /class: 'idf-drawer'/);
});
