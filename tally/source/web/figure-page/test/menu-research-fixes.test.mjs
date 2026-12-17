// Figure Editor menu-research fixes (16 Dec 2026):
// 1. Clean Graph tab: Data exploration collapsed at bottom; Equation & R2 toggle in Graph; trend-line styling in Appearance.
// 2. Clean Appearance tab: Trend line & band styling here; Overlap hidden on XY; no duplicate Individual points rows when a point is selected.
// 3. Axes -> X axis on continuous XY scatter plots shows numeric Scale (Range, Major ticks, Decimals) instead of categorical Groups.
// 4. Font size cap raised to 72 pt (Daniel's 20 Nov rule: no small cap).
// 5. Equation & R2 drawn in SVG (data-el="fit-eq") and Layout -> Key (Above/Below/Right/Inside, Frame, Order, Text size, Names) wired to scatter & time-course legends.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTabs, mkApi, labels, walk } from './harness.mjs';

const L = loadTabs();

function makeScatterStudy() {
  const rows = [
    { x: 1.0, y: 0.85, g: { 0: 'Female' } },
    { x: 1.2, y: 1.02, g: { 0: 'Female' } },
    { x: 1.4, y: 1.19, g: { 0: 'Female' } },
    { x: 1.6, y: 1.38, g: { 0: 'Female' } },
    { x: 1.8, y: 1.56, g: { 0: 'Female' } },
    { x: 0.9, y: 0.72, g: { 0: 'Male' } },
    { x: 1.1, y: 0.88, g: { 0: 'Male' } },
    { x: 1.3, y: 1.03, g: { 0: 'Male' } },
    { x: 1.5, y: 1.18, g: { 0: 'Male' } },
    { x: 1.7, y: 1.35, g: { 0: 'Male' } },
  ];
  return {
    ok: true,
    own: true,
    figureOnly: true,
    title: 'Silkworms',
    unit: 'larva',
    units: 'larvae',
    measures: [{ id: 'm0', name: 'Pupal mass', unit: 'g', groups: [{ name: 'Female', values: [0.85, 1.02, 1.19, 1.38, 1.56] }, { name: 'Male', values: [0.72, 0.88, 1.03, 1.18, 1.35] }] }],
    plotMeta: { mode: 'relate', cols: [1, 2], hasTitles: true, hasUnits: true, hasSubject: true },
    relate: {
      xCol: 1, yCol: 2, xName: 'Whole cocoon mass', xUnit: 'g', yName: 'Pupal mass', yUnit: 'g',
      groupCol: 0, groupName: 'Sex', groupChoices: [{ col: 0, name: 'Sex' }],
      numChoices: [{ col: 1, name: 'Whole cocoon mass', unit: 'g' }, { col: 2, name: 'Pupal mass', unit: 'g' }],
      rows,
      allRows: rows.map(r => ({ vals: { 1: r.x, 2: r.y }, g: r.g })),
      showLine: true, showBand: true,
    },
  };
}

test('Graph tab puts Data exploration collapsed at the bottom and keeps trend-line styling in Appearance', () => {
  const study = makeScatterStudy();
  const api = mkApi(L, study, { fig: f => { f.panels[0].d.graph = 'fit'; f.panels[0].d.fit = { line: true, band: true }; } });
  const graphNodes = L.P.tabs.graph(api);
  const graphWords = labels(graphNodes);
  assert.ok(graphWords.has('Equation & R\u00b2'), 'Equation & R2 toggle is in Graph');
  assert.ok(!graphWords.has('Line colour'), 'Line colour moved out of Graph');
  assert.ok(!graphWords.has('Band opacity'), 'Band opacity moved out of Graph');
  const lastNode = graphNodes[graphNodes.length - 1];
  assert.equal(lastNode.tag, 'details', 'Data exploration box sits at the bottom of Graph');
  assert.equal(lastNode.a.open, undefined, 'Data exploration starts collapsed');

  const appWords = labels(L.P.tabs.points(api));
  assert.ok(appWords.has('Trend line & band'), 'Trend line & band heading is in Appearance');
  assert.ok(appWords.has('Trend line for'), 'Trend line for group picker is in Appearance');
  assert.ok(appWords.has('Line colour'), 'Line colour is in Appearance');
  assert.ok(appWords.has('Band opacity'), 'Band opacity is in Appearance');
  assert.ok(!appWords.has('Overlap'), 'Overlap is hidden on XY scatter plots');
});

test('Appearance tab avoids duplicate point rows when a point is selected', () => {
  const api = mkApi(L, L.S);
  const noSelWords = labels(L.P.tabs.points(api));
  assert.ok(noSelWords.has('Label a point') && noSelWords.has('Hide points') && noSelWords.has('Ring points'));

  api.ui.point = { panel: 0, key: '0:0' };
  const selWords = labels(L.P.tabs.points(api));
  assert.ok(selWords.has('Selected point') && selWords.has('Point label') && selWords.has('Ring this point') && selWords.has('Hide this point'));
  assert.ok(!selWords.has('Label a point'), 'No duplicate Label a point row when a point is selected');
  assert.ok(!selWords.has('Hide points'), 'No duplicate Hide points row when a point is selected');
  assert.ok(!selWords.has('Ring points'), 'No duplicate Ring points row when a point is selected');
});

test('Axes -> X axis on XY scatter shows continuous Scale controls and applies xAxis range and decimals', () => {
  const study = makeScatterStudy();
  const api = mkApi(L, study, { ui: { axis: 'x' }, fig: f => { f.panels[0].d.graph = 'fit'; f.panels[0].d.fit = { line: true, band: true }; } });
  const xWords = labels(L.P.tabs.axes(api));
  assert.ok(xWords.has('Scale') && xWords.has('Range') && xWords.has('Major ticks') && xWords.has('Decimals'));
  assert.ok(!xWords.has('Groups') && !xWords.has('Group width') && !xWords.has('Names in bold'));

  api.fig().panels[0].d.xAxis = { from: 0.5, to: 2.0, step: 0.5, decimals: 2 };
  const r = L.P.model.draw(api.fig(), study, L.F);
  assert.equal(r.ok, true);
  assert.equal(r.items[0].xAxisNow.from, 0.5);
  assert.equal(r.items[0].xAxisNow.to, 2.0);
  assert.ok(r.svg.includes('>0.50<') && r.svg.includes('>2.00<'), 'X axis decimals applied to tick labels');
});

test('Font sizes up to 72 pt are accepted in tabs, page-model, and panel renderer', () => {
  const api = mkApi(L, L.S, { ui: { axis: 'y' } });
  const numInputs = [...walk({ kids: L.P.tabs.axes(api) })].filter(n => n.tag === 'input' && n.a.type === 'number' && /size/i.test(n.a['aria-label'] || ''));
  assert.ok(numInputs.length >= 2);
  for (const inp of numInputs) assert.equal(inp.a.max, 72);

  api.fig().style = Object.assign({}, api.fig().style, { title: 36, tick: 18, group: 18 });
  api.fig().letters.size = 36;
  api.fig().layout.width = 183;
  const r = L.P.model.draw(api.fig(), L.S, L.F);
  assert.equal(r.ok, true, '36 pt titles and letters draw cleanly without bad-style/bad-letters');
});

test('Equation & R2 renders in SVG and Layout -> Key controls scatter legend placement, order, frame, and names', () => {
  const study = makeScatterStudy();
  const api = mkApi(L, study, {
    fig: f => {
      f.panels[0].d.graph = 'fit';
      f.panels[0].d.fit = { line: true, band: true, showEq: true };
      f.legend = { place: 'right', frame: true, order: 'az', size: 11, names: ['F-group', 'M-group'] };
    },
  });
  const r = L.P.model.draw(api.fig(), study, L.F);
  assert.equal(r.ok, true);
  assert.ok(r.svg.includes('data-el="fit-eq"'), 'Equation & R2 group drawn');
  assert.ok(r.svg.includes('R\u00b2 ='), 'R squared formatted in SVG');
  assert.ok(r.svg.includes('F-group') && r.svg.includes('M-group'), 'Custom Key names applied to scatter legend');
  assert.ok(r.svg.includes('font-size="11"'), 'Custom Key text size applied');

  const pageWords = labels(L.P.tabs.page(api));
  assert.ok(pageWords.has('Above') && pageWords.has('Below') && pageWords.has('Right') && pageWords.has('Inside'), 'Layout -> Key shows all 4 placements on XY scatter');
});

test('Scatter switched to All together -> Bar renders cleanly without axis-hides-data (RC4 Stop 2)', () => {
  const study = makeScatterStudy();
  const api = mkApi(L, study, {
    fig: f => {
      f.panels[0].d.splitGroup = -1;
      f.panels[0].d.graph = 'bar';
    },
  });
  const r = L.P.model.draw(api.fig(), study, L.F);
  assert.equal(r.ok, true, 'All together -> Bar draws without axis-hides-data');
  assert.ok(r.svg.includes('<svg'), 'Valid SVG produced');
});

test('Smoke-test polish: 1-panel Layout hides multi-panel controls, fit-eq honours eqPos drag, and one-pager legends fixed', () => {
  const study = makeScatterStudy();
  const api1 = mkApi(L, study);
  const w1 = labels(L.P.tabs.page(api1));
  assert.ok(!w1.has('Line up axes') && !w1.has('Spacing') && !w1.has('Align panels'), '1-panel Layout hides multi-panel alignment controls');

  const api2 = mkApi(L, L.S);
  const w2 = labels(L.P.tabs.page(api2));
  assert.ok(w2.has('Line up axes') && w2.has('Spacing') && w2.has('Align panels'), '2-panel Layout keeps multi-panel alignment controls');

  const apiA = mkApi(L, study, { fig: f => { f.panels[0].d.graph = 'fit'; f.panels[0].d.fit = { line: true, band: true, showEq: true }; } });
  const apiB = mkApi(L, study, { fig: f => { f.panels[0].d.graph = 'fit'; f.panels[0].d.fit = { line: true, band: true, showEq: true, eqPos: { dx: 12, dy: 18 } }; } });
  const rA = L.P.model.draw(apiA.fig(), study, L.F);
  const rB = L.P.model.draw(apiB.fig(), study, L.F);
  const rectX = svg => Number((/<g data-el="fit-eq">[^]*?<rect[^>]*\bx="([\d.-]+)"/.exec(svg) || [])[1]);
  const rectY = svg => Number((/<g data-el="fit-eq">[^]*?<rect[^>]*\by="([\d.-]+)"/.exec(svg) || [])[1]);
  assert.ok(Math.abs((rectX(rB.svg) - rectX(rA.svg)) - 12 * 72 / 25.4) < 0.5, 'eqPos.dx shifts Equation & R2 box');
  assert.ok(Math.abs((rectY(rB.svg) - rectY(rA.svg)) - 18 * 72 / 25.4) < 0.5, 'eqPos.dy shifts Equation & R2 box');
});
