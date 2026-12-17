// Figures block F4 (trial needs): y axis start, end, step and cut (style.ticks.y), the interval drawn behind with a
// shape (style.interval.band false), holder interval over, behind or beside, and show or hide in the pairs and
// differences graphs. Every new option changes the drawing only; every number is the same as without it.
// Run from tally/:  npm test
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { tally, src, FILES, fixtureFigure } from './load.mjs';

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(tally, 'source', 'web', 'stats.js'), 'utf8'), ctx, { filename: 'stats.js' });
for (const f of [...FILES, 'graphs.js', 'graphs-more.js']) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), ctx, { filename: f });
const F = ctx.TallyFigures, G = F.graphs, M = F.model;
const plain = x => JSON.parse(JSON.stringify(x));
const fig = (y = {}, iv, over) => { const f = fixtureFigure(F); Object.assign(f.style.ticks.y, y); if (iv) f.style.interval = iv; if (over) f.overrides = over; return f; };
const D = F.units.mmToPt(fixtureFigure(F).style.points.size);
const two = { yTitle: 'Y', groups: [{ name: 'A', values: [12, 14, 15, 15.5, 17, 18, 21] }, { name: 'B', values: [20, 22, 23, 25, 26, 28, 40] }] };
const holders = { yTitle: 'Y', groups: [
  { name: 'A', holders: [{ name: 'h1', values: [10, 12, 13] }, { name: 'h2', values: [14, 15, 16] }, { name: 'h3', values: [11, 13, 15] }] },
  { name: 'B', holders: [{ name: 'h4', values: [18, 20, 22] }, { name: 'h5', values: [19, 23, 24] }, { name: 'h6', values: [21, 22, 26] }] }] };
const pairs = { yTitle: 'Y', groups: [{ name: 'Before', values: [10, 12, 13, 15, 16] }, { name: 'After', values: [12, 15, 14, 19, 18] }] };
const pairsBy = Object.assign({}, pairs, { by: ['first', 'second', 'first', 'second', 'first'] });
const has = (svg, el) => svg.includes(`data-el="${el}"`);
// every graph, with data, in one list: [name, draw(fig), an axis end that hides the top value but no average]
const GRAPHS = [
  ['dots', f => G.dotsBeside(f, two), 30], ['dots over', f => G.dots(Object.assign(f, { style: Object.assign(f.style, { interval: { shape: 'caps', place: 'over' } }) }), two), 30],
  ['box', f => G.box(f, two), 30], ['violin', f => G.violin(f, two), 30], ['holder', f => G.holder(f, holders), 25],
  ['paired', f => G.paired(f, pairs), 18.5], ['paired by', f => G.paired(f, pairsBy), 18.5],
  ['diff', f => G.diff(f, two), 15], ['diff paired', f => G.diff(f, Object.assign({ paired: true }, pairs)), 3.5],
];

/* ---------- axis: start, end, step ---------- */
test('axis: the start, end and step set are drawn exactly, in every graph', () => {
  for (const [name, draw] of GRAPHS) {
    const r = draw(fig({ from: -50, to: 50, step: 25 }));
    assert.ok(r.ok, `${name}: ${r.reason}`);
    assert.deepEqual(plain(r.frame.yTicks.ticks.map(t => t.value)), [-50, -25, 0, 25, 50], name);
    assert.ok(!has(r.svg, 'axis-cut'), name);
  }
});
test('axis: a start not below the end, a step giving over 200 ticks, a step on a log axis, or a log end not above zero are refused', () => {
  for (const [name, draw] of GRAPHS) {
    assert.deepEqual(plain(draw(fig({ from: 50, to: 50 }))), { ok: false, reason: 'axis-range' }, name);
    assert.deepEqual(plain(draw(fig({ from: 60, to: -60 }))), { ok: false, reason: 'axis-range' }, name);
    assert.deepEqual(plain(draw(fig({ from: -50, to: 50, step: 0.1 }))), { ok: false, reason: 'bad-step' }, name);
  }
  const lg = y => G.dotsBeside(fig(Object.assign({ scale: 'log' }, y)), two);
  assert.deepEqual(plain(lg({ step: 10 })), { ok: false, reason: 'bad-step' });
  assert.deepEqual(plain(lg({ from: -1 })), { ok: false, reason: 'axis-range' });
  assert.ok(lg({ from: 1, to: 100 }).ok);
});

/* ---------- axis: cut ---------- */
test('axis cut false: ends that would hide a value or an interval end are refused; ends that hide nothing draw as usual', () => {
  for (const [name, draw] of GRAPHS) {
    assert.deepEqual(plain(draw(fig({ from: -100, to: GRAPHS.find(g => g[0] === name)[2], cut: false }))), { ok: false, reason: 'axis-hides-data' }, name);
    const r = draw(fig({ from: -100, to: 100, cut: false }));
    assert.ok(r.ok, name); assert.ok(!has(r.svg, 'axis-cut') && !r.svg.includes('clip-path'), name);
  }
});
test('axis cut true: what lies beyond is clipped, the cut end carries the break mark, the numbers are unchanged', () => {
  const plainR = G.dotsBeside(fig(), two), cut = G.dotsBeside(fig({ from: 10, to: 30, cut: true }), two);
  assert.ok(cut.ok, cut.reason);
  assert.deepEqual(plain(cut.numbers), plain(plainR.numbers), 'summaries come from every value');
  assert.deepEqual(plain(cut.frame.cut), { low: 0, high: 2 });   // 40 and B's upper 95% limit (32.5) are above 30
  assert.ok(cut.warnings.some(w => w.code === 'axis-cut' && w.high === 2 && w.low === 0));
  assert.match(cut.svg, /<clipPath id="tally-cut-[^"]+"><rect [^>]*\/><\/clipPath>/);
  assert.match(cut.svg, /<g clip-path="url\(#tally-cut-[^"]+\)">/);
  assert.ok(has(cut.svg, 'axis-cut'));
  // the clip starts at the plot's top (the cut end) and runs to the figure's foot (the end not cut)
  const rect = /<clipPath[^>]*><rect x="0" y="([^"]+)" width="[^"]+" height="([^"]+)"/.exec(cut.svg);
  assert.ok(Math.abs(Number(rect[1]) - cut.frame.plot.y) < 0.01);
  // the break mark sits on the axis line, near the cut end
  const mk = cut.svg.match(/<g data-el="axis-cut">(.*?)<\/g>/)[1], ys = [...mk.matchAll(/y1="([^"]+)"/g)].map(m => Number(m[1]));
  assert.ok(ys.every(y => y < cut.frame.plot.y + cut.frame.plot.h / 4), 'mark near the top');
  // the axes stay outside the clip
  assert.ok(cut.svg.indexOf('data-el="y-axis"') < cut.svg.indexOf('clip-path='));
  // both ends cut: two marks; the legend of a dots `by` stays outside the clip
  const both = G.dotsBeside(fig({ from: 13, to: 30, cut: true }), two);
  assert.deepEqual(plain(both.frame.cut), { low: 1, high: 2 });
  assert.equal((both.svg.match(/<g data-el="axis-cut">(.*?)<\/g>/)[1].match(/<path/g) || []).length, 2);
  const byData = { yTitle: 'Y', groups: two.groups.map(g => ({ name: g.name, values: g.values, by: g.values.map((v, i) => (i % 2 ? 'F' : 'M')) })) };
  const kb = G.dots(fig({ from: 10, to: 30, cut: true }), byData);
  assert.ok(kb.ok); assert.ok(kb.svg.lastIndexOf('data-el="legend"') > kb.svg.lastIndexOf('</g>', kb.svg.indexOf('data-el="axis-cut"')));
  assert.ok(!/clip-path="[^"]*"><g data-el="legend"/.test(kb.svg));
});
test('axis cut true works in every graph and keeps every number', () => {
  for (const [name, draw, top] of GRAPHS) {
    const base = draw(fig()), r = draw(fig({ from: -100, to: top, cut: true }));
    assert.ok(r.ok, `${name}: ${r.reason}`);
    assert.ok(r.frame.cut && r.frame.cut.high > 0, name);
    assert.ok(has(r.svg, 'axis-cut'), name);
    assert.deepEqual(plain(r.numbers), plain(base.numbers), name);
  }
});
test('axis cut true: an average beyond the ends is refused; nothing hidden draws no mark; cut absent keeps the old warning', () => {
  assert.deepEqual(plain(G.dotsBeside(fig({ from: 0, to: 18, cut: true }), two)), { ok: false, reason: 'axis-hides-summary' });   // B's mean 26.3
  assert.deepEqual(plain(G.holder(fig({ from: 0, to: 18, cut: true }), holders)), { ok: false, reason: 'axis-hides-summary' });
  const none = G.dotsBeside(fig({ from: 0, to: 50, cut: true }), two);
  assert.ok(none.ok && !none.frame.cut && !has(none.svg, 'axis-cut'));
  const old = G.dotsBeside(fig({ from: 0, to: 30 }), two);
  assert.ok(old.ok && !old.frame.cut && !old.svg.includes('clip-path'));
  assert.ok(old.warnings.some(w => w.code === 'outside-axis'));
  for (const cut of [null, undefined]) assert.equal(G.dotsBeside(fig({ from: 0, to: 30, cut }), two).svg, old.svg);
});

/* ---------- interval: shape and placement independent ---------- */
test('interval behind with band false draws the chosen shape, centred, lighter, under the points; numbers unchanged', () => {
  const ref = G.dots(fig({}, { shape: 'caps', place: 'over' }), two);
  for (const shape of [null, ...G.SHAPES]) {
    const r = G.dots(fig({}, { shape, place: 'behind', band: false }), two);
    assert.ok(r.ok, `${shape}: ${r.reason}`);
    assert.deepEqual(plain(r.numbers), plain(ref.numbers));
    assert.match(r.svg, /<g data-el="summary" opacity="0\.45">/);
    assert.ok(r.svg.indexOf('data-el="points"') > r.svg.indexOf('data-el="summary"'), 'points on top');
    r.layout.forEach((g, i) => assert.ok(Math.abs(g.mark.x - r.frame.x(i)) < 1e-9, 'centred'));
    assert.ok(!/fill-opacity="0\.35"/.test(r.svg.match(/<g data-el="interval"[^>]*>(.*?)<\/g>/)[1]), `${shape}: not the band`);
  }
  // a bar (slim) behind: the rect the trial asked for
  assert.match(G.dots(fig({}, { shape: 'slim', place: 'behind', band: false }), two).svg, /<g data-el="interval" opacity="0\.45"><rect/);
});
test('interval band: true or null behind is the band, as before; a band over or beside is refused; a non-boolean is refused', () => {
  const before = G.dots(fig({}, { shape: null, place: 'behind' }), two).svg;
  assert.equal(G.dots(fig({}, { shape: null, place: 'behind', band: true }), two).svg, before);
  assert.equal(G.dots(fig({}, { shape: null, place: 'behind', band: null }), two).svg, before);
  for (const place of ['over', 'beside']) {
    assert.deepEqual(plain(G.dots(fig({}, { shape: 'caps', place, band: true }), two)), { ok: false, reason: 'band-needs-behind' }, place);
    assert.deepEqual(plain(G.holder(fig({}, { shape: 'caps', place, band: true }), holders)), { ok: false, reason: 'band-needs-behind' }, place);
    assert.ok(G.dots(fig({}, { shape: 'caps', place, band: false }), two).ok, place);
  }
  assert.deepEqual(plain(G.dots(fig({}, { shape: 'caps', place: 'behind', band: 'yes' }), two)), { ok: false, reason: 'option-not-allowed' });
});

/* ---------- holder: over, behind, beside ---------- */
const covered = (p, r, b) => b.x1 <= p.x - r && b.x2 >= p.x + r && b.y1 <= p.y - r && b.y2 >= p.y + r;
test('holder: beside is the default output, byte for byte; over and behind are centred; the numbers never change', () => {
  const base = G.holder(fig(), holders);
  assert.equal(G.holder(fig({}, { shape: null, place: 'beside' }), holders).svg, base.svg);
  for (const place of ['over', 'behind']) for (const shape of [null, ...G.SHAPES]) for (const band of [null, false]) {
    const r = G.holder(fig({}, { shape, place, band }), holders);
    assert.ok(r.ok, `${place} ${shape}: ${r.reason}`);
    assert.deepEqual(plain(r.numbers), plain(base.numbers));
    r.layout.forEach((g, i) => {
      const xs = g.mark.boxes.flatMap(b => [b.x1, b.x2]);
      if (shape !== 'bracket') assert.ok(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - r.frame.x(i)) < 0.5, `${place} ${shape} centred`);
    });
    if (place === 'over') {
      assert.ok(r.svg.indexOf('data-el="points"') < r.svg.indexOf('data-el="summary"'), 'over: marks on top');
      for (const g of r.layout) for (const b of g.mark.boxes) for (const p of g.points) assert.ok(!covered(p, D / 2, b), `over ${shape}: a point is fully covered`);
      assert.match(r.svg.match(/<g data-el="points">(.*?)<\/g>/)[1], /fill-opacity="0\.5"/);
    } else {
      assert.match(r.svg, /<g data-el="summary" opacity="0\.45">/);
      assert.ok(r.svg.indexOf('data-el="holders"') > r.svg.indexOf('data-el="summary"'), 'behind: holders and points on top');
      if (band === null) {   // the band reaches past every holder mark
        r.layout.forEach(g => { const band = g.mark.boxes[g.mark.boxes.length - 1];
          for (const h of g.holders) assert.ok(band.x1 < h.x - h.size / 2 && band.x2 > h.x + h.size / 2, 'band spans the holders'); });
      }
    }
  }
  assert.deepEqual(plain(G.holder(fig({}, { shape: null, place: 'under' }), holders)), { ok: false, reason: 'option-not-allowed' });
});

/* ---------- show or hide: pairs and differences ---------- */
test('pairs and differences: points, average and interval each hide alone (overrides { hidden: true })', () => {
  const cases = [
    ['paired', f => G.paired(f, pairs), ['points', 'summary', 'lines']],
    ['paired by', f => G.paired(f, pairsBy), ['points', 'summary', 'lines', 'legend']],
    ['diff paired', f => G.diff(f, Object.assign({ paired: true }, pairs)), ['points', 'summary', 'interval', 'zero']],
    ['diff', f => G.diff(f, two), ['summary', 'interval', 'zero']],
  ];
  for (const [name, draw, els] of cases) {
    const all = draw(fig());
    for (const el of els) assert.ok(has(all.svg, el), `${name}: ${el} drawn`);
    for (const el of els) {
      const r = draw(fig({}, null, { [el]: { hidden: true } }));
      assert.ok(r.ok, name);
      assert.ok(!has(r.svg, el), `${name}: ${el} hidden`);
      for (const other of els.filter(e => e !== el)) assert.ok(has(r.svg, other), `${name}: hiding ${el} keeps ${other}`);
      assert.deepEqual(plain(r.numbers), plain(all.numbers), `${name}: hiding ${el} changes no number`);
    }
  }
  // a pairs graph has no per-side interval (CF05): hiding it is accepted and changes nothing; asking for a spread other than the mean's 95% CI is refused
  assert.equal(G.paired(fig({}, null, { interval: { hidden: true } }), pairs).svg, G.paired(fig(), pairs).svg);
  const f = fig(); f.options.intervals = 'sd';
  assert.deepEqual(plain(G.paired(f, pairs)), { ok: false, reason: 'option-not-allowed' });
});

/* ---------- the record (model.js) ---------- */
test('model: style.ticks.y.cut and style.interval.band are kept when true, false or null, refused otherwise, absent when not given', () => {
  for (const v of [true, false, null]) {
    const f = fixtureFigure(F); f.style.ticks.y.cut = v; f.style.interval = { shape: 'slim', place: 'behind', band: v };
    const r = M.validateFigure(plain(f));
    assert.ok(r.ok, JSON.stringify(r.errors));
    assert.equal(r.value.style.ticks.y.cut, v); assert.equal(r.value.style.interval.band, v);
  }
  for (const bad of ['yes', 1]) {
    const f = fixtureFigure(F); f.style.ticks.y.cut = bad; f.style.interval = { shape: 'slim', place: 'behind', band: bad };
    const r = M.validateFigure(plain(f));
    assert.ok(!r.ok);
  }
  const r = M.validateFigure(plain(Object.assign(fixtureFigure(F), {})));
  assert.ok(r.ok && !('cut' in r.value.style.ticks.y));
  const g = fixtureFigure(F); g.style.interval = { shape: null, place: 'over' };
  assert.deepEqual(plain(M.validateFigure(plain(g)).value.style.interval), { shape: null, place: 'over' });
});
