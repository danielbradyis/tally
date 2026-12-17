// The figure page's record and drawing: the silkworm figure against the numbers in EXAMPLE.md (worked out by
// Tally's engine from the 18 rows), the caption, and the panels lined up. MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { F, P, S } = load();
const near = (a, b, tol = 0.0005) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

test('figure 1: silk productivity and cocoon weight, means, 95% CI and Holm-adjusted Welch P as EXAMPLE.md', () => {
  const r = P.model.draw(P.model.start(S).figures[0], S, F);
  assert.equal(r.ok, true);
  const [a, b] = r.items;
  assert.deepEqual([a.letter, b.letter], ['A', 'B']);
  [[12.396, 10.972, 13.820], [15.407, 14.448, 16.367], [15.396, 13.927, 16.866]].forEach(([m, lo, hi], i) => { near(a.numbers[i].at, m); near(a.numbers[i].lo, lo); near(a.numbers[i].hi, hi); assert.equal(a.numbers[i].n, 6); });
  [[1.760, 1.668, 1.853], [1.723, 1.644, 1.802], [1.785, 1.690, 1.880]].forEach(([m, lo, hi], i) => { near(b.numbers[i].at, m); near(b.numbers[i].lo, lo); near(b.numbers[i].hi, hi); });
  const p = (it, x, y) => it.pairs.find(q => q.a === x && q.b === y).p;
  near(p(a, 0, 1), 0.0047, 0.00005); near(p(a, 1, 2), 0.9875, 0.00005); near(p(a, 0, 2), 0.0073, 0.00005);
  near(p(b, 0, 1), 0.8946, 0.00005); near(p(b, 1, 2), 0.6795, 0.00005); near(p(b, 0, 2), 0.8946, 0.00005);
});

test('panels in one row: x axes flush, B starts half way across a two-column figure', () => {
  const f0 = P.model.start(S).figures[0]; f0.layout.width = 183;   // a new figure is one column (89 mm); two columns is set here
  const r = P.model.draw(f0, S, F);
  const [a, b] = r.items;
  near(a.y + a.plot.y + a.plot.h, b.y + b.plot.y + b.plot.h, 0.01);
  assert.equal(r.w, 183);
  assert.equal(b.x, 94);
});

test('caption: one bold title naming each panel, n once, what the marks are, italic P', () => {
  const r = P.model.draw(P.model.start(S).figures[0], S, F);
  assert.equal(r.caption[0].bold, true);
  assert.equal(r.caption[0].text, 'Figure 1. Silk productivity (A) and cocoon weight (B) of silkworm larvae on three diets.');
  const all = r.caption.map(c => c.text).join('');
  assert.match(all, /Each dot is one larva, reared alone \(n = 6 larvae per diet\)\. Bracket: mean and 95% CI\./);
  assert.equal((all.match(/n = 6/g) || []).length, 1);
  assert.equal(JSON.stringify(r.caption.slice(-2)), JSON.stringify([{ text: 'P', italic: true }, { text: '.' }]));
});

test('key off by default: the x axis already names the diets', () => {
  const fig = P.model.start(S).figures[0];
  assert.equal(fig.key.show, false);
  const r = P.model.draw(fig, S, F);
  assert.doesNotMatch(r.svg, /data-el="legend"/);
});

test('undo, redo; reset leaves nothing to undo', () => {
  const page = P.model.start(S), h = P.model.history(page);
  h.change(pg => { pg.figures[0].layout.gap = 9; });
  assert.equal(page.figures[0].layout.gap, 9);
  assert.equal(h.undo(), true); assert.equal(page.figures[0].layout.gap, 5);
  assert.equal(h.redo(), true); assert.equal(page.figures[0].layout.gap, 9);
  h.reset(S);
  assert.equal(page.figures[0].layout.gap, 5);
  assert.equal(h.canUndo, false); assert.equal(h.canRedo, false);
});

test('y titles fill the axis height at one size for all panels, never above 1.25 times; a long title goes on two lines', () => {
  const r = P.model.draw(P.model.start(S).figures[0], S, F);
  const sizes = [...r.svg.matchAll(/<text[^>]*font-size="([\d.]+)"[^>]*transform="rotate\(-90[^>]*>([^<]*)</g)].map(m => [+m[1], m[2]]);
  assert.equal(sizes.length, 2);
  assert.equal(sizes[0][0], sizes[1][0], 'one title size in every panel');
  /* changed 5 Dec 2026, Daniel, 5 Dec 2026 (job report-figures): \"the writing for the y-axis and x-axis labels are too small. Should be a size larger. The p-value sizes are huge, so make it that size\": axis titles 10 pt (were 9) */
  assert.equal(sizes[0][0], 10, 'the y title never grows: a new figure keeps its size, axis titles 10 pt (Daniel 5 Dec: one size larger than the 4 Dec 9 pt; the 22 Nov grow rule is off)');
  const long = { graph: 'dots', titles: { y: 'Silk shell weight as a share of the whole cocoon weight (%)' } };
  const one = F.make(long, S.measures[0].groups && { yTitle: 'x', groups: S.measures[0].groups });
  assert.equal(one.yTitle.lines, 2, "a long title wraps to two lines at most, and both titles shrink to fit (Daniel 2 Dec: \"Maximum 2 rows. And just make the text smaller for both if you have to\")");
  const off = F.make(Object.assign({}, long, { titles: { y: long.titles.y, fit: false } }), { yTitle: 'x', groups: S.measures[0].groups });
  assert.equal(off.yTitle, null);
});

test('axis break (G-3): the axis starts at 0, breaks from 0.2 to 1.5 with the gap asked for; nothing is hidden; x axes stay flush', () => {
  const data = { yTitle: 'Cocoon weight (g)', groups: S.measures[1].groups };
  const d = { graph: 'dots', yAxis: { from: 0, to: 2 }, yBreak: { on: true, from: 0.2, to: 1.5, gap: 3, style: 'slash' } };
  const r = F.make(d, data), PT = 72 / 25.4;
  assert.equal(r.ok, true);
  assert.equal(r.h, 70, 'the figure keeps its height');
  assert.match(r.svg, /data-el="axis-break"/);
  const labels = [...r.svg.matchAll(/<g data-el="y-labels">([\s\S]*?)<\/g>/g)][0][1].match(/>[^<]+</g).map(t => t.slice(1, -1));
  assert.deepEqual(labels, ['1.5', '1.6', '1.7', '1.8', '1.9', '2.0']);
  assert.match(r.svg, />0\.0<\/text><\/g>|>0\.0<\/text>/, 'the axis start below the break');
  near(r.broken.base, r.plot.y + r.plot.h, 0.001);
  // the plot above the break ends gap + 5 mm above the x axis
  const xAxis = /<g data-el="x-axis" transform="translate\(0 ([\d.]+)\)">/.exec(r.svg);
  near(+xAxis[1] / PT, 8, 0.01);
  assert.equal(F.make(Object.assign({}, d, { yBreak: { on: true, from: 0.2, to: 1.65 } }), data).reason, 'break-hides-data');
  assert.equal(F.make(Object.assign({}, d, { yBreak: { on: true, from: 1.5, to: 0.2 } }), data).reason, 'break-range');
  assert.equal(F.make(Object.assign({}, d, { graph: 'bardots' }), data).reason, 'break-not-for-bars');
  const fig = P.model.start(S).figures[0];
  Object.assign(fig.panels[1].d, d);
  const p = P.model.draw(fig, S, F), [a, b] = p.items;
  near(a.y + a.plot.y + a.plot.h, b.y + b.plot.y + b.plot.h, 0.01);
});

test('panel grid (G-4): common 0,0 per row and column; the empty cell is reported; edges and free leave panels at their cells', () => {
  const fig = P.model.start(S).figures[0];
  fig.panels.push({ measure: 'shell', d: { graph: 'dots' } }); fig.layout.rows = 2; fig.layout.cols = 2;
  const r = P.model.draw(fig, S, F), [a, b, c] = r.items;
  const ox = it => it.x + it.plot.x, oy = it => it.y + it.plot.y + it.plot.h;
  near(oy(a), oy(b), 0.01); near(ox(a), ox(c), 0.01);
  assert.equal(r.empty.length, 1); assert.equal(r.empty[0].letter, 'D');
  assert.match(r.caption[0].text, /Silk productivity \(A\), cocoon weight \(B\) and silk shell weight \(C\)/);
  const p = c.pairs, pv = (x, y) => p.find(q => q.a === x && q.b === y).p;
  assert.ok(pv(0, 1) < 0.02 && pv(0, 1) >= 0.005, 'Leaf and Blend about 0.01, as G-4');
  fig.layout.align = 'edges';
  const e = P.model.draw(fig, S, F);
  assert.ok(Math.abs(ox(e.items[0]) - ox(e.items[2])) > 0.01, 'by edges: the y axes are where each figure puts them');
});
