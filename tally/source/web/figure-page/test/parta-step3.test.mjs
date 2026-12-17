// Part A step 3 (4 Dec 2026): error bars as a ranked choice, the key on when there is more than one colour,
// a custom colour beside the eight Okabe-Ito swatches, one Done for the page.
// Daniel, 4 Dec 2026 (design/raw/2026-12-04-daniel-discard-sketch-start-part-a-real-app-...): the Part A design. MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTabs, mkApi, labels, walk } from './harness.mjs';
import { STUDIES } from './fixtures/studies.mjs';

const L = loadTabs(), S2 = STUDIES.two, S3 = STUDIES.three, M = () => L.P.model;
const kids = (api, tab) => [...walk({ kids: L.P.tabs[tab](api) })];
const words = (api, tab) => labels(L.P.tabs[tab](api));
const plain = v => JSON.parse(JSON.stringify(v));
const numbers = d => L.F.make(Object.assign({ graph: 'dots', comparisons: 'none' }, d), { yTitle: 'y', groups: S2.measures[0].groups.map(g => ({ name: g.name, values: g.values.slice() })) });
const withStudy = (s, extra) => Object.assign({}, s, extra);

test('error bars: the choice is 95% CI, SD, Median + IQR, None; comparing averages puts the CI first with its reason', () => {
  const eb = M().errorBars(S2, S2.measures[0]);
  assert.deepEqual(plain(eb.ranked), ['ci95', 'sd', 'iqr', 'none']);
  assert.equal(L.T.tr(eb.why), 'Comparing averages: 95% CI shows how sure each average is.');
  const api = mkApi(L, S2), w = words(api, 'graph');
  for (const x of ['Error bars', 'Mean and 95% CI', 'Mean and SD', 'Median + IQR', 'None']) assert.ok(w.has(x), x);
  const row = kids(api, 'graph').find(n => n.a && /(^| )why( |$)/.test(String(n.a.class)) && /Comparing averages/.test((n.kids || []).join('')));
  assert.ok(row, 'the one plain sentence stands under the choice');
});
test('error bars: a rank test, lopsided values, a describing aim and a paired design each give their own first choice and sentence', () => {
  const rank = M().errorBars(withStudy(S2, { planned: 'mannwhitney' }), S2.measures[0]);
  assert.equal(rank.ranked[0], 'iqr'); assert.match(rank.why, /rank/);
  const lop = { groups: [{ name: 'a', values: [1, 1, 1, 1, 1, 1, 2, 2, 3, 40] }, { name: 'b', values: [1, 2, 2, 2, 3, 3, 3, 4, 4, 5] }] };
  const sk = M().errorBars(S2, lop); assert.equal(sk.ranked[0], 'iqr'); assert.match(sk.why, /lopsided/);
  const d = M().errorBars(withStudy(S2, { aim: 'describe' }), S2.measures[0]); assert.equal(d.ranked[0], 'sd'); assert.match(d.why, /spread/);
  const p = M().errorBars(withStudy(S2, { paired: true }), S2.measures[0]); assert.equal(p.ranked[0], 'ci95'); assert.match(p.why, /joined lines/);
  for (const e of [rank, sk, d, p]) assert.equal(e.ranked[3], 'none');
});
test('error bars: each choice changes what is drawn, and the caption words follow', () => {
  const ci = numbers({}).numbers[0], sd = numbers({ intervals: 'sd' }).numbers[0], iq = numbers({ average: 'median' }).numbers[0];
  assert.notEqual(ci.lo, sd.lo); assert.notEqual(iq.at, ci.at);
  const none = numbers({ intervals: 'none' }); assert.ok(none.ok);
  assert.ok(none.svg.length < numbers({}).svg.length, 'no error bar drawn: the picture is smaller');
  const cap = fn => { const api = mkApi(L, S2, { fig: f => fn(f.panels[0].d) }); return L.P.model.caption(api.fig(), S2, L.P.model.draw(api.fig(), S2, L.F).items).map(x => x.text).join(''); };
  assert.match(cap(() => {}), /Bracket: mean and 95% CI\./);
  assert.match(cap(d => { d.intervals = 'sd'; }), /Bracket: mean and SD\./);
  assert.match(cap(d => { d.average = 'median'; }), /Bracket: median and quartiles\./);
  assert.match(cap(d => { d.intervals = 'none'; }), /No error bars are drawn\./);
});
test('error bars: choosing sets the figure and is free to undo or switch; a median graph and an SD never meet', () => {
  const api = mkApi(L, S2), lab = n => (n.kids || []).map(k => (k && k.kids ? (k.kids || []).join('') : '')).join('').replace(/recommended$/, '');
  const seg = () => kids(api, 'graph').filter(n => n.tag === 'button' && /\beb-opt\b/.test((n.a && n.a.class) || ''));
  const click = w => seg().find(n => lab(n) === w).a.onclick();
  const d = () => api.fig().panels[0].d;
  click('Mean and SD'); assert.equal(d().intervals, 'sd'); assert.equal(M().errorBarOf(d()), 'sd');
  click('Median + IQR'); assert.equal(d().average, 'median'); assert.equal(d().intervals, undefined); assert.ok(L.P.model.draw(api.fig(), S2, L.F).ok);
  click('None'); assert.equal(M().errorBarOf(d()), 'none'); assert.ok(L.P.model.draw(api.fig(), S2, L.F).ok);
  click('Mean and 95% CI'); assert.equal(d().intervals, undefined); assert.equal(d().average, undefined); assert.equal(M().errorBarOf(d()), 'ci95');
  d().average = 'median'; d().intervals = 'sd';   // a graph switch leaves an SD behind a median: still drawn
  assert.ok(L.P.model.draw(api.fig(), S2, L.F).ok);
  assert.equal(M().errorBarOf(d()), 'iqr');
});
test('error bars: only the dots graph shows the choice; a box has none', () => {
  const api = mkApi(L, S2, { fig: f => { f.panels[0].d.graph = 'box'; } });
  assert.ok(!words(api, 'graph').has('Mean and SD'));
});
test('key: on by itself when there is more than one colour; the person can still turn it off, and it stays off', () => {
  const api = mkApi(L, S3), f = () => api.fig();
  assert.equal(M().keyShown(f()), false, 'one blue: no key needed');
  f().panels[0].d.colours = ['#0072b2', '#d55e00', '#009e73'];
  assert.equal(M().keyShown(f()), true);
  assert.match(L.P.model.draw(f(), S3, L.F).svg, /data-el="legend"/);
  const tg = kids(api, 'page').find(n => n.tag === 'button' && n.a['aria-label'] === 'Key'); assert.equal(tg.a['aria-checked'], 'true');
  tg.a.onclick(); assert.equal(M().keyShown(f()), false); assert.equal(f().key.auto, false);
  f().panels[0].d.colours = ['#0072b2', '#d55e00'];
  assert.equal(M().keyShown(f()), false, 'a choice to hide is kept');
  const one = mkApi(L, S3, { fig: g => { g.panels[0].d.colours = ['#0072b2', '#0072B2']; } }); assert.equal(M().keyShown(one.fig()), false, 'the same colour twice is one colour');
  const fills = mkApi(L, S3, { fig: g => { g.panels[0].d.marks = { groups: { 0: { fill: '#d55e00' }, 1: { fill: '#009e73' } } }; } }); assert.equal(M().keyShown(fills.fig()), true);
  const old = mkApi(L, S3, { fig: g => { g.key = { show: false }; g.panels[0].d.colours = ['#0072b2', '#d55e00']; } }); assert.equal(M().keyShown(old.fig()), false, 'a saved figure keeps its key');
});
test('key: follows every setting (names, order) because it is drawn from the figure each time', () => {
  const api = mkApi(L, S3, { fig: g => { g.panels[0].d.colours = ['#0072b2', '#d55e00', '#009e73']; g.legend = { names: ['Alpha', null, null] }; } });
  assert.match(L.P.model.draw(api.fig(), S3, L.F).svg, />Alpha</);
});
test('colour: all eight Okabe-Ito swatches, in the figure order, and a custom colour beside them', () => {
  const api = mkApi(L, S2), got = [];
  const sw = kids(api, 'points').find(n => n.tag === 'span' && /(^| )sw( |$)/.test(String(n.a.class)));
  const btns = sw.kids.filter(n => n.tag === 'button'), colours = btns.map(b => b.style.background);
  assert.deepEqual(colours.slice(0, 8), plain(L.F.make.HUES).map(x => x));   // the eight, as figure.js HUES (blue first)
  assert.equal(colours[8], '#ffffff');
  const cust = sw.kids.find(n => n.tag === 'label' && /cust/.test(String(n.a.class)));
  assert.ok(cust, 'custom colour');
  const input = cust.kids[0]; assert.equal(input.a.type, 'color'); assert.equal(input.a['aria-label'], 'Custom colour');
  input.a.onchange({ target: { value: '#12AB34' } });
  const m = api.fig().panels[0].d.marks; assert.ok(m && Object.values(m.groups).every(g => g.fill === '#12ab34'));
  input.a.onchange({ target: { value: 'red' } });   // not a colour: not taken
  assert.ok(Object.values(api.fig().panels[0].d.marks.groups).every(g => g.fill === '#12ab34'));
});
test('colour: a custom colour in use shows in the picker and none of the swatches is marked', () => {
  const api = mkApi(L, S2, { fig: f => { f.panels[0].d.marks = { groups: { 0: { fill: '#12ab34' }, 1: { fill: '#12ab34' } } }; } });
  const sw = kids(api, 'points').find(n => n.tag === 'span' && /(^| )sw( |$)/.test(String(n.a.class)));
  const cust = sw.kids.find(n => n.tag === 'label'); assert.match(String(cust.a.class), /on/); assert.equal(cust.style.background, '#12ab34');
  assert.ok(sw.kids.filter(n => n.tag === 'button').every(b => b.a['aria-pressed'] === 'false'));
});
test('Done: no mode button carries a Done of its own; they keep their one name whether on or off', () => {
  for (const pick of [null, 'hidden', 'link', 'label']) {
    const api = mkApi(L, S2, { ui: { pick } });
    for (const t of ['points']) assert.ok(!words(api, t).has('Done'), `${t} with pick ${pick}`);
  }
});
