// Part B step 0 (5 Dec 2026): the existing behaviour Part B touches, pinned before any change.
// Figure parts as the figures module names them (data-el), one <text> per label, the caption as pieces, group names
// drawn in order, a title typed for the figure. Report numbering: tally/tests/partb-report-pins.test.mjs.
// The blank-cell list (C13) is pinned by tests/right-panel-fix.test.mjs (blankCells, setBlankWhy) and the click on a
// point by menu.browser.test.mjs; they are not repeated here. MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { F, P, S } = load();
const plain = v => JSON.parse(JSON.stringify(v));
const parts = svg => [...new Set([...svg.matchAll(/data-el="([^"]+)"/g)].map(m => m[1]))];

test('figure parts: a two-panel figure names letter, figure, axes, labels, titles, points, summary, interval and brackets', () => {
  const pg = P.model.start(S), r = P.model.draw(pg.figures[0], S, F);
  assert.equal(r.ok, true);
  for (const k of ['letter', 'figure', 'y-axis', 'y-labels', 'y-title', 'x-axis', 'x-labels', 'interval', 'summary', 'points', 'pairs']) assert.ok(parts(r.svg).includes(k), k);
  assert.equal(r.items.length, 2);
  assert.ok(r.items.every(it => Array.isArray(it.points) && it.points.length > 0), 'each panel hands its points (pt) for clicks');
});

test('figure parts: a shown key is drawn under its own name', () => {
  const pg = P.model.start(S), f = pg.figures[0];
  f.key = { show: true }; f.panels[0].d.colours = ['#0072b2', '#d55e00', '#009e73'];
  const r = P.model.draw(f, S, F);
  assert.ok(parts(r.svg).some(k => k === 'legend' || k === 'key'), parts(r.svg).join(' '));
});

test('text: one <text> per label, no <tspan>, every character escaped', () => {
  const s = F.svg.text(1, 2, 'a < b & "c"', { size: 8, bold: true, italic: true });
  assert.equal((s.match(/<text/g) || []).length, 1);
  assert.doesNotMatch(s, /tspan/);
  assert.match(s, /a &lt; b &amp; &quot;c&quot;/);
  assert.match(s, /font-weight="bold"/); assert.match(s, /font-style="italic"/);
});

test('group names: one <text> each, in the order drawn, and a person\'s own order moves them', () => {
  const pg = P.model.start(S), f = pg.figures[0];
  f.panels = [f.panels[0]];
  const names = svg => [.../<g data-el="x-labels">([\s\S]*?)<\/g>/.exec(svg)[1].matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map(m => m[1]);
  const m0 = S.measures.find(m => m.id === f.panels[0].measure);
  assert.deepEqual(names(P.model.draw(f, S, F).svg), plain(m0.groups.map(g => g.name)));
  f.panels[0].d.groupOrder = [2, 1, 0];
  assert.deepEqual(names(P.model.draw(f, S, F).svg), plain([m0.groups[2].name, m0.groups[1].name, m0.groups[0].name]));
});

test('caption: pieces { text, bold, italic }, the figure name first in bold, P in italics', () => {
  const pg = P.model.start(S), r = P.model.draw(pg.figures[0], S, F);
  assert.ok(Array.isArray(r.caption));
  assert.equal(r.caption[0].bold, true);
  assert.ok(r.caption[0].text.startsWith('Figure 1. '));
  assert.ok(r.caption.some(c => c.text === 'P' && c.italic === true));
  for (const c of r.caption) assert.deepEqual(Object.keys(c).filter(k => !['text', 'bold', 'italic'].includes(k)), []);
});

test('titles: a y title typed for the figure is drawn; the measure and unit are the default', () => {
  const pg = P.model.start(S), f = pg.figures[0];
  f.panels = [f.panels[0]];
  const m0 = S.measures.find(m => m.id === f.panels[0].measure);
  assert.match(P.model.draw(f, S, F).svg, new RegExp(P.model.titleOf(m0).replace(/[()%]/g, '.')));
  f.panels[0].d.titles = { y: 'Shell share (%)' };
  assert.match(P.model.draw(f, S, F).svg, /Shell share \(%\)/);
});
