// Part A step 2 (4 Dec 2026): the four tabs balanced, the ranked picker, group width slider, group order, orientation.
// Daniel, 4 Dec 2026: "switch orientation where appropriate"; four full, balanced tabs; group width slider; drag or
// up/down reorder of groups. MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTabs, mkApi, labels, walk } from './harness.mjs';
import { STUDIES } from './fixtures/studies.mjs';

const L = loadTabs(), S3 = STUDIES.three, S2 = STUDIES.two;
const kids = (api, tab) => [...walk({ kids: L.P.tabs[tab](api) })];
const words = (api, tab) => labels(L.P.tabs[tab](api));
const draw = (s, fn) => { const api = mkApi(L, s, { fig: (f) => { f.layout.cols = 1; f.layout.width = 89; fn(f.panels[0].d); } }); return L.P.model.draw(api.fig(), s, L.F); };

test('Key is on Page & Looks, panel letters on Graph & Stats, not on Axes & Labels', () => {
  const api = mkApi(L, S3);
  assert.ok(words(api, 'page').has('Key')); assert.ok(!words(api, 'axes').has('Key'));
  assert.ok(words(api, 'graph').has('Letters')); assert.ok(!words(api, 'axes').has('Letters'));
  assert.ok(words(api, 'axes').has('Caption'));
});
test('the four tabs are balanced: each holds 6 to 25 rows', () => {
  for (const t of ['graph', 'points', 'axes', 'page']) { const n = kids(mkApi(L, S3, { ui: { axis: 'x' } }), t).filter(x => /(^| )(r|grp)( |$)/.test(String(x.a && x.a.class))).length; assert.ok(n >= 6 && n <= 25, t + ' ' + n); }
});
test('group width: a slider and a number box, 8 to 60 mm, taken when the slider is let go', () => {
  const api = mkApi(L, S3, { ui: { axis: 'x' } }), inputs = kids(api, 'axes').filter(n => n.tag === 'input' && /Group width/.test(n.a['aria-label'] || ''));
  const r = inputs.find(n => n.a.type === 'range'); assert.ok(r && inputs.length === 2);
  assert.deepEqual([r.a.min, r.a.max, r.a.value], [8, 60, '17']);
  r.a.onchange({ target: { value: '30' } });
  assert.equal(api.fig().panels[0].d.size.groupWidth, 30);
});
test('group order: up and down move a group; the figure and the keys follow; the first order is no order', () => {
  const api = mkApi(L, S3, { ui: { axis: 'x' } }), names = S3.measures[0].groups.map(g => g.name);
  const down = () => kids(api, 'axes').filter(n => n.tag === 'button' && /^Move .* down$/.test(n.a['aria-label'] || ''));
  down()[0].a.onclick();
  assert.deepEqual(JSON.parse(JSON.stringify(api.fig().panels[0].d.groupOrder)), [1, 0, 2]);
  const r = L.P.model.draw(api.fig(), S3, L.F), order = [...r.svg.matchAll(/<g data-el="x-labels">([\s\S]*?)<\/g>/g)][0][1].match(/>([^<]+)</g).map(x => x.slice(1, -1));
  assert.deepEqual(order, [names[1], names[0], names[2]]);
  const up = kids(api, 'axes').filter(n => n.tag === 'button' && /^Move .* up$/.test(n.a['aria-label'] || ''));
  up[0].a.onclick();   // the first group cannot go up: nothing happens
  assert.deepEqual(JSON.parse(JSON.stringify(api.fig().panels[0].d.groupOrder)), [1, 0, 2]);
  up[1].a.onclick();
  assert.equal(api.fig().panels[0].d.groupOrder, undefined);
  assert.equal(L.P.model.orderOf({ groupOrder: [0, 0, 1] }, 3), null, 'a repeated place is no order');
});
test('orientation switch: shown for dots, box, violin and bars of groups; hidden for joined dots, pairs, a broken axis, relate', () => {
  const has = (s, fn) => kids(mkApi(L, s, { ui: { axis: 'x' }, fig: f => fn(f.panels[0].d) }), 'axes').some(n => n.tag === 'span' && n.kids && n.kids.includes('Orientation'));
  for (const g of ['dots', 'box', 'violin', 'bardots', 'bar']) assert.equal(has(S3, d => { d.graph = g; }), true, g);
  assert.equal(has(S3, d => { d.graph = 'pairs'; }), false);
  assert.equal(has(S3, d => { d.graph = 'dots'; d.unitLines = true; }), false);
  assert.equal(has(S3, d => { d.yBreak = { on: true, from: 2, to: 8 }; }), false);
  assert.equal(has(S3, d => { d.graph = 'hist'; }), false);
});
test('orientation: choosing Horizontal writes it, Vertical takes it away', () => {
  const api = mkApi(L, S3, { ui: { axis: 'x' } }), seg = () => kids(api, 'axes').filter(n => n.tag === 'button' && ['Vertical', 'Horizontal'].includes(n.kids[0]));
  seg().find(b => b.kids[0] === 'Horizontal').a.onclick(); assert.equal(api.fig().panels[0].d.orientation, 'horizontal');
  seg().find(b => b.kids[0] === 'Vertical').a.onclick(); assert.equal(api.fig().panels[0].d.orientation, undefined);
});
for (const g of ['dots', 'box', 'violin', 'bardots']) test(`horizontal ${g}: groups run down the page, values along it, every word upright, P values right of the brackets`, () => {
  const r = draw(S3, d => { d.graph = g; d.orientation = 'horizontal'; }), r2 = draw(S2, d => { d.graph = g; d.orientation = 'horizontal'; });
  assert.equal(r.ok, true, r.reason);
  const v = draw(S3, d => { d.graph = g; });
  const item = r.items[0], names = S3.measures[0].groups.map(x => x.name);
  const gl = /<g data-el="x-labels">([\s\S]*?)<\/g>/.exec(r.svg)[1], ys = [...gl.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"[^>]*text-anchor="end"[^>]*>([^<]*)</g)];
  assert.deepEqual(ys.map(m => m[3]), names, 'names in order');
  assert.ok(+ys[0][2] < +ys[1][2] && +ys[1][2] < +ys[2][2], 'first group at the top');
  assert.equal(new Set(ys.map(m => m[1])).size, 1, 'names share one right edge');
  const nums = [...(/<g data-el="y-labels">([\s\S]*?)<\/g>/.exec(r.svg)[1]).matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"[^>]*>([^<]*)</g)];
  assert.ok(+nums.at(-1)[1] > +nums[0][1] && new Set(nums.map(m => m[2])).size === 1, 'larger values further right on one line');
  assert.ok(!/rotate\(90/.test(r.svg), 'nothing turned the wrong way');
  const p = [...r2.svg.matchAll(/<g data-el="figure-words">([\s\S]*?)<\/g>/g)];
  assert.ok(p.length && /P/.test(p[0][1]), 'P values drawn');
  assert.ok(r.w <= 89.1 && r.h > 0, 'one column');
  assert.ok(item && r.items.length === 1);
  assert.notEqual(r.svg, v.svg);
});
test('horizontal: points are given where they are drawn (right of the axis start, within the plot)', () => {
  const r = L.F.make(Object.assign({}, { graph: 'dots', orientation: 'horizontal', comparisons: 'none' }), { groups: S3.measures[0].groups.map(g => ({ name: g.name, values: g.values })), yTitle: 'Weight (g)' });
  assert.equal(r.ok, true, r.reason);
  const pl = r.plot;
  assert.ok(r.points.length > 10 && r.points.every(p => p.x >= pl.x - 1 && p.x <= pl.x + pl.w + 1 && p.y >= pl.y - 1 && p.y <= pl.y + pl.h + 1));
  assert.ok(Math.abs(r.w - 89) < 0.1);
});
test('horizontal is refused, not drawn wrongly, for pairs, joined dots, histograms and a broken axis', () => {
  const data = { groups: S3.measures[0].groups.map(g => ({ name: g.name, values: g.values })), yTitle: 'y' };
  for (const d of [{ graph: 'pairs' }, { graph: 'dots', unitLines: true }, { graph: 'hist' }, { graph: 'dots', yBreak: { on: true, from: 2, to: 9 } }]) {
    const r = L.F.make(Object.assign({ orientation: 'horizontal' }, d), data);
    assert.equal(r.ok, false); assert.ok(['horizontal-not-for-graph', 'break-hides-data'].includes(r.reason) || r.reason, JSON.stringify(d));
  }
});
test('the picker draws four tiles to a row', async () => {
  const css = (await import('node:fs')).readFileSync(new URL('../figure-page.css', import.meta.url), 'utf8');
  assert.match(css, /\.tfp \.gts\{display:grid;grid-template-columns:repeat\(4,/);
});
