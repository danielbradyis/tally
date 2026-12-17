// Part A step 5 (4 Dec 2026): "Save as my default" and several figures from one analysis.
// Daniel, 4 Dec 2026: "the user should be able to set their default design styles that always default new graphs and figures";
// one style across the figures of an analysis (decision 10). MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadTabs, mkApi, walk } from './harness.mjs';
import { STUDIES } from './fixtures/studies.mjs';
import { web } from './load.mjs';

const L = loadTabs(), S3 = STUDIES.three;
L.ctx.TALLY_FIGURE_PRESETS = JSON.parse(fs.readFileSync(path.join(web, 'figures', 'presets.json'), 'utf8')).presets;
const kids = (api, tab) => [...walk({ kids: L.P.tabs[tab](api) })];
const store = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m }; };
const KEY = 'tally.figures.mine';
const J = v => JSON.parse(JSON.stringify(v));
const withStorage = (st, fn) => { L.ctx.localStorage = st; try { return fn(); } finally { delete L.ctx.localStorage; } };
// a study of two measures (weight, length) in the same three groups
const two = Object.assign({}, S3, { measures: [S3.measures[0], Object.assign({}, S3.measures[0], { id: 'm2', name: 'Length', unit: 'mm', groups: S3.measures[0].groups.map(g => ({ name: g.name, values: g.values.map(v => v * 2 + 1) })) })] });
const two2 = () => { const pg = L.P.model.start(two); pg.figures[0].panels = [pg.figures[0].panels[0]]; pg.figures[0].layout.cols = 1; pg.figures.push(L.P.model.newFigure(two, 2, ['m2'])); return pg; };

test('my default: saved looks come back on a new figure and on the next start', () => {
  const st = store(), api = mkApi(L, S3);
  const f = api.fig(); f.style = Object.assign({}, f.style, { tick: 10, title: 11 }); f.layout.width = 120;
  f.panels[0].d = Object.assign({}, f.panels[0].d, { lines: { axis: 2, data: 1.5 }, points: { shape: 'square', spread: 'jitter' }, colours: ['#112233', '#445566', '#778899'] });
  f.legend = { place: 'right' }; f.letters.size = 12;
  const m = L.P.mine.capture(f); assert.ok(m);
  assert.ok(L.P.mine.save(st, m)); assert.ok(st.m.has(KEY));
  withStorage(st, () => {
    const g = L.P.model.newFigure(S3, 2);
    assert.equal(g.layout.width, 120); assert.equal(g.style.tick, 10); assert.equal(g.style.title, 11); assert.equal(g.letters.size, 12);
    assert.deepEqual(J(g.panels[0].d.lines), { axis: 2, data: 1.5 }); assert.equal(g.panels[0].d.points.shape, 'square');
    assert.deepEqual(J(g.panels[0].d.colours), ['#112233', '#445566', '#778899']); assert.equal(g.legend.place, 'right');
    assert.equal(g.panels[0].d.graph, 'dots', 'the graph type still comes from the design');
    assert.ok(L.P.model.draw(g, S3, L.F).ok);
    assert.equal(L.P.model.start(S3).figures[0].layout.width, 120);
  });
  L.P.mine.clear(st); assert.ok(!st.m.has(KEY));
  withStorage(st, () => assert.equal(L.P.model.newFigure(S3, 2).layout.width, 89, 'Back to Tally default'));
});
test('my default keeps a journal and a custom colour', () => {
  const api = mkApi(L, S3); L.P.model.applyJournal(api.fig(), 'nature');
  const st = store(); L.P.mine.save(st, L.P.mine.capture(api.fig()));
  withStorage(st, () => { const g = L.P.model.newFigure(S3, 2); assert.equal(g.journal, 'nature'); assert.equal(g.layout.width, 89); assert.equal(g.letters.size, L.ctx.TALLY_FIGURE_PRESETS.find(p => p.id === 'nature').letters.size); });
});
test('a bad or old stored default falls back to Tally default, never throws', () => {
  const bads = ['{not json', 'null', '[]', '"x"', '{"v":2,"width":120}', '{"v":1}', '{"v":1,"width":"wide","style":{"tick":"big"},"colours":["red","#12"]}',
    '{"v":1,"style":{"tick":"<img src=x onerror=1>"},"journal":"<b>"}', JSON.stringify({ v: 1, width: 1e9, style: { tick: 999 }, lines: { axis: -4 } })];
  for (const t of bads) {
    withStorage(store({ [KEY]: t }), () => {
      const g = L.P.model.newFigure(S3, 2);
      assert.equal(g.layout.width, 89, t); assert.equal(g.style.tick, 9, t);   // 9 pt since 5 Dec 2026 (Daniel: "Should be a size larger") assert.ok(L.P.model.draw(g, S3, L.F).ok, t);
    });
  }
  assert.equal(L.P.mine.read({ getItem() { throw new Error('no'); } }), null);
  withStorage(store({ [KEY]: JSON.stringify({ v: 1, width: 120, style: { tick: 999 } }) }), () => { const g = L.P.model.newFigure(S3, 2); assert.equal(g.layout.width, 120); assert.equal(g.style.tick, 9, 'a value out of range is dropped, the rest kept'); });
});
test('Page & Looks has Save as my default and Back to Tally default; saving stores, clearing removes', () => {
  const st = store(); L.ctx.localStorage = st;
  try {
    const api = mkApi(L, S3), btn = w => kids(api, 'page').find(n => n.tag === 'button' && n.kids.includes(w));
    btn('Save as my default').a.onclick(); assert.ok(st.m.has(KEY));
    btn('Back to Tally default').a.onclick(); assert.ok(!st.m.has(KEY));
  } finally { delete L.ctx.localStorage; }
});
test('two figures: the choice This figure / All figures shows only with more than one figure, default All', () => {
  const api = mkApi(L, two), find = a => kids(a, 'page').some(n => n.tag === 'button' && n.kids.includes('All figures'));
  assert.ok(!find(api));
  api.page.figures = two2().figures; assert.ok(find(api));
  assert.ok(kids(api, 'page').some(n => n.tag === 'button' && n.kids.includes('All figures') && /on/.test(String(n.a.class || ''))), 'All figures is chosen at first');
  assert.ok(!kids(api, 'page').some(n => n.a && n.a['aria-label'] === 'Same y axis'), 'no two figures of one measure: no Same y axis');
});
test('two-measure result, two figures: one journal change reaches both, and group colours match', () => {
  const pg = two2(), cur = pg.figures[0];
  L.P.model.applyJournal(cur, 'mdpi');
  cur.panels[0].d = Object.assign({}, cur.panels[0].d, { marks: { groups: { 0: { fill: '#aa0000' }, 2: { fill: '#00aa00' } } } });
  L.P.share.look(pg);
  const a = pg.figures[0], b = pg.figures[1];
  assert.equal(b.journal, 'mdpi'); assert.equal(b.layout.width, a.layout.width); assert.equal(b.layout.width, 84);
  assert.deepEqual(J(b.style), J(a.style));
  assert.equal(b.panels[0].d.marks.groups[0].fill, '#aa0000'); assert.equal(b.panels[0].d.marks.groups[2].fill, '#00aa00');
  const ra = L.P.model.draw(a, two, L.F), rb = L.P.model.draw(b, two, L.F);
  assert.ok(ra.ok && rb.ok);
  for (const r of [ra, rb]) { assert.ok(r.svg.includes('#aa0000') && r.svg.includes('#00aa00')); }
  L.P.model.applyJournal(cur, '');
  L.P.share.look(pg); assert.equal(pg.figures[1].layout.width, 89); assert.equal(pg.figures[1].journal, undefined);
});
test('Same y axis: figures of the same measure share one range; the drawing uses it', () => {
  const pg = L.P.model.start(S3); pg.figures.push(L.P.model.newFigure(S3, 2, ['m1']));
  const big = pg.figures[1]; big.panels[0].d = Object.assign({}, big.panels[0].d, { yAxis: { from: 0, to: 100, step: 20 } });
  L.P.share.sameY(pg, S3, L.F);
  assert.deepEqual(pg.figures[0].sharedY.m1, pg.figures[1].sharedY.m1);
  assert.ok(pg.figures[0].sharedY.m1.to >= 100);
  const r0 = L.P.model.draw(pg.figures[0], S3, L.F), r1 = L.P.model.draw(pg.figures[1], S3, L.F);
  assert.equal(r0.items[0].axisNow.to, r1.items[0].axisNow.to);
});
