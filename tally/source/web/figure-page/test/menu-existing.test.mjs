// Step 0 of job figure-menu (28 Nov 2026): what the figures module already does that the page's menu builds on,
// tested before the menu reaches it. MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { F, P, S } = load();
const data = { yTitle: 'Silk productivity (%)', groups: S.measures[0].groups.map(g => ({ name: g.name, values: g.values.slice() })) };
const make = d => { const r = F.make(Object.assign({ graph: 'dots', comparisons: 'none' }, d), data); assert.equal(r.ok, true, r.reason); return r; };
const xsOf = (r, g) => r.points.filter(p => p.g === g).map(p => +p.x.toFixed(3));

test('points.spread: "none" puts every point of a group in one line; "swarm" spreads them side by side', () => {
  assert.equal(new Set(xsOf(make({ points: { spread: 'none' } }), 0)).size, 1);
  assert.ok(new Set(xsOf(make({ points: { spread: 'swarm' } }), 0)).size > 1);
  assert.equal(make({ points: { spread: 'jitter' } }).ok, true);
});

test('marks.groups: a group’s own fill, outline and shape reach the drawing; the other groups keep theirs', () => {
  const r = make({ marks: { groups: { 1: { fill: '#123456', outline: '#654321', outlineWidth: 0.5, shape: 'square' } } } });
  assert.match(r.svg, /<rect[^>]*fill="#123456"[^>]*stroke="#654321"/);
  assert.equal((r.svg.match(/fill="#123456"/g) || []).length, data.groups[1].values.length);
  assert.ok(r.svg.includes('fill="#0072b2"'));
});

test('points.outline "darker" and alpha: a see-through point with a darker ring of its own colour', () => {
  const r = make({ points: { outline: 'darker', alpha: 0.5 } });
  assert.match(r.svg, /fill-opacity="0.5"/);
  assert.ok(r.svg.includes('stroke="#00446b"'));   // 0.6 of #0072b2
});

test('titles: the x title is drawn when given and left out when not; the y title can be typed', () => {
  assert.ok(make({ titles: { x: 'Diet' } }).svg.includes('>Diet<'));
  assert.equal(make({}).svg.includes('>Diet<'), false);
  assert.ok(make({ titles: { y: 'Silk (%)' } }).svg.includes('>Silk (%)<'));
});

test('text sizes: numbers, group names and titles take their own sizes', () => {
  const r = make({ text: { tick: 9, group: 14, title: 11, p: 8 } });
  assert.match(r.svg, /font-size="14"[^>]*font-weight="bold"|font-weight="bold"[^>]*font-size="14"/);
  assert.ok(r.svg.includes('font-size="9"'));
});

test('panel.styled: the page’s style wins over a panel’s own point size and see-through', () => {
  const d = F.panel.styled({ graph: 'dots', points: { size: 5, alpha: 0.3, spread: 'none' } }, { text: 10, point: 2, alpha: 0.8, line: 1, key: false });
  assert.deepEqual([d.points.size, d.points.alpha, d.points.spread], [2, 0.8, 'none']);
  assert.deepEqual([d.lines.axis, d.lines.data], [1, 1.33]);
});

test('page model: the figure’s text size, point size and axis lines reach every panel', () => {
  const pg = P.model.start(S), f = pg.figures[0];
  f.style = { text: 9, point: 2.5, line: 1.5 };
  const r = P.model.draw(f, S, F);
  assert.equal(r.ok, true);
  assert.ok(r.svg.includes('stroke-width="1.5"'));
  assert.ok(r.svg.includes('font-size="9"'));
  assert.ok(r.items.every(it => it.points.every(p => Math.abs(p.r - F.units.mmToPt(2.5) / 2) < 1e-9)));
});

test('panel items carry where each point is drawn (for picking on the graph)', () => {
  const r = P.model.draw(P.model.start(S).figures[0], S, F);
  const it = r.items[0];
  assert.equal(it.points.length, S.measures[0].groups.reduce((a, g) => a + g.values.length, 0));
  assert.ok(it.points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isInteger(p.g) && Number.isInteger(p.k)));
});

test('review fix 5: a reference line’s word stands outside the plot on its right, and the figure is wide enough for it', () => {
  const r = make({ refs: { value: { on: true, at: 16, label: 'Target' }, average: { on: true, word: 'Average' } } });
  const m = [...r.svg.matchAll(/<text x="([\d.]+)"[^>]*font-size="([\d.]+)"[^>]*>(Target|Average)<\/text>/g)].map(x => [x[0], x[1], x[3], +x[2]]);
  assert.equal(m.length, 2);
  const right = r.plot.x + r.plot.w;
  for (const x of m) {
    assert.ok(+x[1] > right, `${x[2]} right of the plot`);
    assert.ok(+x[1] + F.text.width(x[2], x[3]) <= F.units.mmToPt(r.w) + 0.5, `${x[2]} inside the figure`);
  }
});
