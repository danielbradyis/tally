// Part A step 0 (4 Dec 2026): pins the code Part A builds on, before any new code. The controls of the four tabs
// (by the words a person sees), Okabe-Ito HUES, figure.js text and line defaults, groupWidth range and default,
// the zoom steps and today's cap of 100 on opening. Where a later step changes one of these on purpose, the step
// replaces the pin with a test quoting Daniel's newer words (tally/docs/jobs/figure-page-parta-2026-12-04/NOTES.md).
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadTabs, mkApi, labels, walk } from './harness.mjs';
import { STATES } from './tabs-existing.test.mjs';
import { here } from './load.mjs';

const L = loadTabs(), plain = v => JSON.parse(JSON.stringify(v));
const tabWords = id => { const all = new Set(); for (const set of Object.values(STATES)) { const api = mkApi(L, L.S, set); api.ui.tab = id; for (const w of labels(L.P.tabs[id](api))) all.add(w); } return all; };

test('four tabs, in order, with their words', () => {
  assert.deepEqual(plain(L.P.TAB_LIST).map(t => t[0]), ['graph', 'points', 'axes', 'page']);
  assert.deepEqual(plain(L.P.TAB_LIST).map(t => t[1]), ['Graph', 'Appearance', 'Axes', 'Layout']);
});

/* where each working control is today (NOTES.md lists where Part A moves it) */
const NOW = {
  /* page: Daniel, 5 Dec 2026: "label rows and columns" (job p-marks-layout): Layout became Rows and Columns; Origin 0, 0 became Line up axes */
  graph: ['Panel', 'Measure', 'Graph', 'Graph, best first', 'P value brackets', 'Error bars', 'Mean and 95% CI', 'Mean and SD', 'Median + IQR', 'None', 'Mark', 'Place', 'Panel letters', 'Letters', 'Letter size'],   // Part A step 2: one ranked grid; panel letters here (brief: Graph & Stats holds picker, measure, P brackets, error bars, panel letters)
  points: ['Applies to', 'Shape', 'Size', 'Fill', 'Outline', 'Hide points', 'Ring points', 'Overlap', 'Reference lines', 'Average line', 'Line at', 'Normal range', 'Lines between points', 'Label a point', 'Colour, thickness'],
  axes: ['Axis', 'Axis lines', 'Groups', 'Names in bold', 'Name size', 'x title', 'y title', 'Group width', 'Group order', 'Orientation', 'Title size', 'Number size', 'Range', 'Major ticks', 'Decimals', 'Share y axis', 'Axis break', 'Caption'],
  page: ['Rows', 'Columns', 'Line up axes', 'Spacing', 'Size', 'Align panels', 'Make the same', 'As panel', 'Panels', 'Height', 'Text', 'Key'],
};
for (const [id, words] of Object.entries(NOW)) test(`controls in tab ${id} today`, () => {
  const got = tabWords(id);
  assert.deepEqual(words.filter(w => !got.has(w)), [], `missing from ${id}`);
});

test('group width: number box 8 to 60 mm, default 17 mm, set through size.groupWidth', () => {
  const api = mkApi(L, L.S, { ui: { axis: 'x' } });
  const box = [...walk({ kids: L.P.tabs.axes(api) })].find(n => n.tag === 'input' && n.a['aria-label'] === 'Group width');
  assert.ok(box, 'Group width box');
  assert.deepEqual([box.a.min, box.a.max, box.a.value], [8, 60, '17']);
  assert.equal(L.F.make.DEFAULTS.size.groupWidth, 17);
});

test('Okabe-Ito HUES, blue first, all 8 (figure.js and export.js agree)', () => {
  assert.deepEqual(plain(L.F.make.HUES), ['#0072b2', '#d55e00', '#009e73', '#cc79a7', '#e69f00', '#56b4e9', '#f0e442', '#000000']);
  const exp = fs.readFileSync(path.join(here, '..', 'figures', 'export.js'), 'utf8');
  assert.ok(exp.includes("['#0072b2', '#d55e00', '#009e73', '#cc79a7', '#e69f00', '#56b4e9', '#f0e442', '#000000']"));
});

test('figure.js defaults: text 8/8/9/8 pt (Daniel 4 Dec: "1, journal sizes with zoom", replaces 12/16/16/10), lines 1.6 and 1 pt, key shown, legend off', () => {
  const D = L.F.make.DEFAULTS;
  assert.deepEqual(plain(D.text), { tick: 8, group: 8, title: 9, p: 8 });
  assert.deepEqual(plain(D.lines), { axis: 1.6, data: 1 });
  assert.equal(D.legend.show, false);
  assert.equal(D.interval.shape, 'bracket');
});

test('page-model widths, and a new figure is one column, 89 mm (Daniel, 4 Dec 2026: 89 mm publication defaults); a saved figure keeps its width', () => {
  assert.deepEqual(plain(L.P.model.WIDTHS), { one: 89, onehalf: 120, two: 183 });
  const f = L.P.model.start(L.S).figures[0];
  assert.equal(f.layout.width, 89);
  const saved = L.P.model.newFigure(L.S, 1); saved.layout.width = 183;
  assert.equal(L.P.model.draw(saved, L.S, L.F).w, 183, 'a saved figure keeps its own width');
});

test('zoom: the steps, and the cap on opening is 200 % (Daniel, 4 Dec 2026: auto-fit 150 to 200 %)', () => {
  const src = fs.readFileSync(path.join(here, 'figure-page.js'), 'utf8');
  assert.ok(src.includes('const ZOOMS = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 200, 300, 400];'));
  assert.ok(src.includes('zoomThatFits(200)') && !src.includes('zoomThatFits(100)'));
  assert.ok(src.includes('if (!(o.start && ZOOMS.includes(+o.start.zoom))) fitStep();'));
});
