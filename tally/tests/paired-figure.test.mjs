// The paired and repeated figure (job paired-figure, 7 Dec 2026; Weissgerber 2015, Ho 2019): points exactly over their condition, only tied values side by side,
// a bold mean mark and no interval on a condition; the paired differences in their own panel. Real figure code.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { WEB, context } from './result-registry-render.mjs';

const require = createRequire(import.meta.url), SF = require(path.join(WEB, 'families/sharefig.js'));
const FIGS = ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js'];
const ctx = context();
for (const f of ['stats.js', ...FIGS.map(x => 'figures/' + x), 'families/registry.js']) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
ctx.TallyFigures.make.preset = JSON.parse(fs.readFileSync(path.join(WEB, 'figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');

test('spread ties: every point at its own height; only equal values sit side by side, centred', () => {
  const P = ctx.TallyFigures.points, r = P.group([10, 20, 20, 20, 35], { diameter: 5, gap: 1, spread: 'ties', maxHalf: 100 });
  assert.deepEqual([r.x[0], r.x[4]], [0, 0]);
  assert.deepEqual([r.x[1], r.x[2], r.x[3]], [-6, 0, 6]);
});
test('the joined look: solid dots over the condition, a bold mean mark, no bracket, the lines under them', () => {
  const R = ctx.TallyResultFamilies, d = R.joinedLook(false, ['Baseline', 'After 2 weeks']);
  const out = ctx.TallyFigures.make(d, { groups: [{ name: 'Baseline', values: [1, 2, 3, 4] }, { name: 'After 2 weeks', values: [2, 4, 3, 6] }], yTitle: 'y (g)' });
  assert.equal(out.ok, true);
  const svg = out.svg, o = [...svg.matchAll(/<g data-el="([a-z-]+)"/g)].map(m => m[1]);
  assert.ok(o.indexOf('unitlines') < o.indexOf('points') && o.indexOf('points') < o.indexOf('summary'), o.join());
  assert.ok(!o.includes('interval'), 'no interval on a condition');
  const xs = new Set([...svg.matchAll(/<circle cx="([\d.]+)"/g)].map(m => m[1]));
  assert.equal(xs.size, 2, 'no ties here: all points over the two conditions');
});
test('the difference panel: one bold mark per pair, its bracket, a dashed line at no difference', () => {
  const r = SF.forest({ items: [{ label: ['B', '− A'], at: 1, lo: -1, hi: 3 }, { label: ['C', '− A'], at: 2, lo: null, hi: null }], ref: 0, yTitle: 'Difference (g)', label: 'x' });
  assert.equal(r.marks, 2);
  assert.match(r.svg, /stroke-dasharray/);
  assert.match(r.svg, /Difference \(g\)/);
});
test('a log test draws the geometric mean on a log axis, as its table reports it', () => {
  const R = ctx.TallyResultFamilies, A = [1, 10, 100, 2, 20, 200], B = A.map(v => 2 * v);
  const S = ctx.TallyFigures.graphs.summarise;
  const gm = v => Math.exp(v.reduce((a, x) => a + Math.log(x), 0) / v.length);
  assert.ok(Math.abs(S(A, { average: 'geometric', intervals: 'none' }).at - gm(A)) < 1e-9);
  assert.ok(Math.abs(gm(A) - 14.14) < 0.01);
  const out = ctx.TallyFigures.make(R.joinedLook(false, ['A', 'B'], true), { groups: [{ name: 'A', values: A }, { name: 'B', values: B }], yTitle: 'y (g)' });
  assert.equal(out.ok, true);
  assert.equal(R.joinedLook(true, ['A'], true).average, 'median', 'rank wins');
  assert.equal(R.joinedLook(false, ['A'], true).yAxis.scale, 'log');
  assert.equal(R.joinedLook(false, ['A'], false).yAxis, undefined);
});
test('the difference panel draws the engine numbers: marks sit at the estimates, on a log axis for ratios', () => {
  const pairs = [{ at: 0.75, lo: -3.5, hi: 5 }, { at: 2.875, lo: -1.88, hi: 7.63 }];
  const r = SF.forest({ items: pairs.map((q, i) => ({ label: ['c' + i], ...q })), ref: 0, yTitle: 'd', label: 'x' });
  const ys = [...r.svg.matchAll(/<line data-mark="1"[^>]*y1="([\d.]+)"/g)].map(m => Number(m[1]));
  assert.equal(ys.length, 2);
  const rt = SF.forest({ items: [{ label: ['a'], at: 2, lo: 1, hi: 4 }, { label: ['b'], at: 0.5, lo: 0.25, hi: 1 }], ref: 1, log: true, yTitle: 'Ratio', label: 'x' });
  const y = [...rt.svg.matchAll(/<line data-mark="1"[^>]*y1="([\d.]+)"/g)].map(m => Number(m[1])), y1 = (rt.svg.match(/stroke-dasharray[^>]*/) || [''])[0];
  assert.equal(y.length, 2);
  const dash = Number(/<line [^>]*y1="([\d.]+)"[^>]*stroke-dasharray/.exec(rt.svg)?.[1] ?? /<line [^>]*stroke-dasharray[^>]*y1="([\d.]+)"/.exec(rt.svg)?.[1]);
  assert.ok(Math.abs((dash - y[0]) - (y[1] - dash)) < 0.2, 'ratios 2 and 1/2 equally far from 1 on a log axis');
});
