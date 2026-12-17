// Step 0 of job figure-fix (5 Dec 2026): what the right panel offers today, kept as a list
// (fixtures/controls-2026-12-05.json, written from the six-tab editor before any change), so no control is lost
// when the tabs are regrouped; and switching graph keeps the person's settings. MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadTabs, mkApi, labels, walk, fixture } from './harness.mjs';

const L = loadTabs(), S = L.S;
const OLD = ['graph', 'points', 'lines', 'axes', 'page', 'caption'];
/* the states that bring out rows shown only on demand */
export const STATES = {
  plain: {},
  xAxis: { ui: { axis: 'x' } },
  keyOn: { fig: f => { f.key.show = true; } },
  breakOn: { fig: f => { f.panels[0].d.yBreak = { on: true, from: 2, to: 8, gap: 3, style: 'slash' }; } },
  refsOn: { fig: f => { f.panels[0].d.refs = { average: { on: true }, value: { on: true, at: 10 }, range: { on: true, from: 8, to: 12 } }; } },
  linked: { fig: f => { f.panels[0].d.links = [{ a: '0:0', b: '1:1', style: 'solid' }]; } },
  layout22: { fig: f => { f.layout.rows = 2; f.layout.cols = 2; } },
};
const tabIds = () => (L.P.TAB_LIST ? L.P.TAB_LIST.map(t => t[0]) : OLD);
export function inventory(ids) {
  const out = {};
  for (const [name, set] of Object.entries(STATES)) {
    const all = new Set();
    for (const id of ids) { const api = mkApi(L, S, set); api.ui.tab = id; for (const w of labels(L.P.tabs[id](api))) all.add(w); }
    out[name] = [...all].sort();
  }
  return out;
}
const FILE = fixture('controls-2026-12-05.json');
if (process.env.WRITE_FIXTURE === '1') fs.writeFileSync(FILE, JSON.stringify(inventory(OLD), null, 1) + '\n');

/* controls renamed on purpose, each still reachable under its new name: Daniel, 5 Dec 2026: "label rows and columns" (job p-marks-layout:
   the Layout row became Rows and Columns; Origin 0, 0 became Line up axes, in plain words) */
const RENAMED = { 'Layout': 'Rows', 'Origin 0, 0': 'Line up axes' };
test('every control of the six-tab editor is reachable from the tabs shown now', () => {
  const before = JSON.parse(fs.readFileSync(FILE, 'utf8')), now = inventory(tabIds());
  for (const [state, words] of Object.entries(before)) {
    const missing = words.map(w => RENAMED[w] || w).filter(w => !now[state].includes(w));
    assert.deepEqual(missing, [], `state ${state}: controls no longer reachable`);
  }
});

/* the graph control, whichever form it has: a picker tile (data-graph) or the old Graph list */
export function chooseGraph(api, id) {
  /* the picker: open "Other graphs" and "Does not fit" as a person would, until the graph's tile shows */
  for (let tries = 0; tries < 3; tries++) {
    const nodes = [...walk({ kids: L.P.tabs.graph(api) })];
    const t = nodes.find(n => n.a && n.a['data-graph'] === id && typeof n.a.onclick === 'function');
    if (t) { t.a.onclick({ type: 'click' }); if (api.ui.ask && L.P.unfitAnswer) L.P.unfitAnswer(api, true); return true; }
    const more = nodes.find(n => n.a && /(^| )gmore( |$)/.test(n.a.class || '') && n.a['aria-expanded'] === 'false');
    if (!more) break;
    more.a.onclick({ type: 'click' });
  }
  for (const n of walk({ kids: L.P.tabs.graph(api) })) {
    if (n.tag === 'select' && n.a['aria-label'] === 'Graph') { n.a.onchange({ target: { value: id } }); return true; }
  }
  return false;
}

test('switching graph keeps size, points, colours, titles, axis and the figure style', () => {
  const api = mkApi(L, S, { fig: f => {
    const d = f.panels[0].d;
    Object.assign(d, { size: { h: 90, groupWidth: 20 }, points: { shape: 'square', spread: 'jitter' }, titles: { y: 'Silk (%)' }, yAxis: { from: 0, to: 20, step: 5 },
      marks: { groups: { 0: { fill: '#d55e00' } } }, interval: { shape: 'caps', place: 'over' } });
    f.style = { text: 10, point: 2.2 };
  } });
  const keep = JSON.parse(JSON.stringify(api.fig().panels[0].d)), style = JSON.parse(JSON.stringify(api.fig().style));
  for (const g of ['box', 'violin', 'dots']) {
    assert.ok(chooseGraph(api, g), 'graph control found for ' + g);
    const d = api.fig().panels[0].d;
    assert.equal(d.graph, g);
    for (const k of Object.keys(keep).filter(k => k !== 'graph')) assert.deepEqual(d[k], keep[k], `${g}: ${k} kept`);
    assert.deepEqual(api.fig().style, style, `${g}: style kept`);
    assert.equal(api.last().ok, true, `${g} drawn`);
  }
});
