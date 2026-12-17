// Figures block F2: point layout (beeswarm, deterministic jitter, summary marks beside the points, scatter marks).
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const plain = x => JSON.parse(JSON.stringify(x));   // values from the figure context (another realm)
const eq = (a, b, m) => assert.deepEqual(plain(a), plain(b), m);
import { load, fixtureFigure, DATA } from './load.mjs';

const F = load();
/* A fixed pseudo-random source (mulberry32) so test data are the same on every run. */
function rand(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function normals(n, seed, sd = 20) { const r = rand(seed); return Array.from({ length: n }, () => 100 + sd * Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r())); }

test('swarm: no two points overlap, values keep their exact place, and the result is the same every time', () => {
  for (const [n, seed, d] of [[10, 1, 4.5], [40, 2, 4.5], [200, 3, 3], [7, 4, 4.5]]) {
    const ys = normals(n, seed);
    const x = F.points.swarmOffsets(ys, d);
    assert.equal(F.points.overlaps(x, ys, d), false, `n=${n}`);
    eq(F.points.swarmOffsets(ys, d), x, 'deterministic');
  }
  const tied = Array(9).fill(50), x = F.points.swarmOffsets(tied, 4);
  eq(x.slice().sort((a, b) => a - b), [-16, -12, -8, -4, 0, 4, 8, 12, 16].map(v => v === 0 ? 0 : v), 'ties form a centred row');
});

test('swarm: points far apart stay on the centre line', () => {
  eq(F.points.swarmOffsets([0, 10, 20, 30], 4), [0, 0, 0, 0]);
});

test('swarm wider than its room is squeezed and says so (the caller then makes points see-through)', () => {
  const ys = Array(30).fill(10), g = F.points.group(ys, { diameter: 4, spread: 'swarm', maxHalf: 10 });
  assert.equal(g.squeezed, true); assert.equal(g.overlapping, true); assert.ok(Math.max(...g.x.map(Math.abs)) <= 10 + 1e-9);
});

test('jitter is deterministic, inside its room, and independent of input order', () => {
  const ys = normals(50, 5), a = F.points.group(ys, { diameter: 3, spread: 'jitter', maxHalf: 12 });
  assert.ok(a.x.every(v => Math.abs(v) <= 12));
  const perm = ys.map((y, i) => i).reverse(), b = F.points.group(perm.map(i => ys[i]), { diameter: 3, spread: 'jitter', maxHalf: 12 });
  perm.forEach((i, k) => assert.equal(b.x[k], a.x[i]));
  eq([0, 1, 2, 3].map(F.points.corput), [0.5, 0.25, 0.75, 0.125]);
});

test('Daniel 12 Nov: points are never hidden by the mean or interval marks', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const n = 3 + (seed * 7) % 120, ys = normals(n, seed, 5 + seed), r = 2.25;
    const at = ys.reduce((a, b) => a + b, 0) / n;
    const out = F.points.dots([{ ys, summary: { at, lo: at - 15, hi: at + 15 } }, { ys: ys.map(v => v + 10), summary: { at: at + 10, lo: at - 5, hi: at + 25 } }],
      { band: 60 + seed, centres: [40, 140], diameter: 2 * r, gap: 0.25, spread: 'swarm', markWidth: 6.8, markGap: 2.8 });
    for (const g of out) assert.ok(F.points.clearance(g.points, r, g.mark, 1.5) > 0, `seed ${seed}: clearance ${F.points.clearance(g.points, r, g.mark, 1.5)}`);
  }
});

test('in the drawn SVG, points come after (above) the summary marks', () => {
  const s = F.draw.dotFigure(fixtureFigure(F), DATA).svg;
  assert.ok(s.indexOf('data-el="summary"') < s.indexOf('data-el="points"'));
});

test('scatter marks: solid when apart, open circles for light overlap, transparency for heavy overlap', () => {
  const apart = Array.from({ length: 50 }, (_, i) => ({ x: (i % 10) * 10, y: Math.floor(i / 10) * 10 }));
  eq(F.points.scatterMarks(apart, 4), { overlapShare: 0, depth: 1, fill: 'solid', alpha: 1 });
  const pairs = Array.from({ length: 40 }, (_, i) => ({ x: Math.floor(i / 2) * 20 + (i % 2) * 2, y: 0 }));
  const light = F.points.scatterMarks(pairs, 4);
  assert.equal(light.fill, 'open'); assert.equal(light.depth, 2);
  const r = rand(9), heavy = Array.from({ length: 2000 }, () => ({ x: r() * 100, y: r() * 60 }));
  const h = F.points.scatterMarks(heavy, 4);
  assert.equal(h.fill, 'solid'); assert.ok(h.depth > 3);
  assert.equal(h.alpha, Math.round(Math.min(0.8, Math.max(0.1, 1 - Math.pow(0.1, 1 / h.depth))) * 100) / 100);
  // a pile of depth points at that alpha reaches about 90% cover
  assert.ok(Math.abs(1 - Math.pow(1 - h.alpha, h.depth) - 0.9) < 0.05 || h.alpha === 0.1);
});

test('large groups: 2000 points lay out without overlap or crash, quickly', () => {
  const ys = normals(2000, 11, 200), t = Date.now();
  const x = F.points.swarmOffsets(ys, 2);
  assert.equal(F.points.overlaps(x, ys, 2), false);
  assert.ok(Date.now() - t < 2000, 'under 2 s');
});

test('point paint: open markers keep a coloured ring; transparency applies to fill and ring', () => {
  const st = fixtureFigure(F).style, look = F.DEFAULT_LOOK;
  eq(F.draw.pointPaint(st, '#0072b2', look, { fill: 'open', alpha: 1 }), { fill: 'none', stroke: '#0072b2', strokeWidth: 0.75, alpha: 1 });
  eq(F.draw.pointPaint(st, '#0072b2', look, { fill: 'solid', alpha: 0.3 }), { fill: '#0072b2', stroke: '#ffffff', strokeWidth: 0.25, alpha: 0.3 });
  assert.match(F.draw.mark('circle', 1, 2, 4, { fill: '#000000', stroke: 'none', strokeWidth: 1, alpha: 0.3 }), /fill-opacity="0.3"/);
});

test('review fixes: 200,000 values in one group do not crash; 5,000 tied values lay out fast', () => {
  const big = normals(200000, 12, 50);
  for (const spread of ['none', 'jitter', 'swarm']) assert.equal(F.points.group(big, { diameter: 2, spread, maxHalf: 20 }).x.length, 200000, spread);
  for (const ys of [Array(5000).fill(10), Array.from({ length: 5000 }, (_, i) => 10 * (i % 5))]) {
    const t = Date.now(), g = F.points.group(ys, { diameter: 4, spread: 'swarm', maxHalf: 30 });
    assert.ok(Date.now() - t < 1500, `took ${Date.now() - t} ms`); assert.equal(g.overlapping, true);
  }
  const t = Date.now(), tied = Array(F.points.MAX_SWARM).fill(10), x = F.points.swarmOffsets(tied, 4);
  assert.ok(Date.now() - t < 1500, `swarm at its limit took ${Date.now() - t} ms`); assert.equal(F.points.overlaps(x, tied, 4), false);
  const pile = Array.from({ length: 100000 }, () => ({ x: 5, y: 5 })), t2 = Date.now();
  assert.equal(F.points.scatterMarks(pile, 4).alpha, 0.1); assert.ok(Date.now() - t2 < 1500);
});

test('review fixes: a dot plot of 5,000 points per group draws, with see-through points', () => {
  const g = n => ({ name: 'g' + n, values: normals(5000, n, 10), summary: { at: 100, lo: 99, hi: 101 } });
  const r = F.draw.dotFigure(fixtureFigure(F), { groups: [g(1), g(2)] });
  assert.ok(r.ok); assert.match(r.svg, /fill-opacity="0\.\d+"/);
});

test('review fixes: 100 groups of 300 tied values draw in reasonable time', () => {
  const groups = Array.from({ length: 100 }, (_, i) => ({ name: 'g' + i, values: Array.from({ length: 300 }, (_, k) => 10 * (k % 3)), summary: null }));
  const fig = fixtureFigure(F); fig.size.w = 500; fig.size.h = 200;
  const t = Date.now(), r = F.draw.dotFigure(fig, { groups });
  assert.ok(r.ok); assert.ok(Date.now() - t < 3000, `took ${Date.now() - t} ms`);
});
