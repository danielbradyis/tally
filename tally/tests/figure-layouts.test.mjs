// The Result figure's layouts (job figure-layouts-build, 1 Dec 2026; design FL-1, Daniel 1 Dec: all four keep ordinary
// x and y axes, grouped by the main column, by a second column, one within the other).
// Part A: the pop-up offers only the layouts the data's columns allow, and choosing one changes the Result figure.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { load } from '../engine/results/index.mjs';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'source', 'web');
const csv = lines => lines.join('\n');
/* 2 treatments x 2 batches, 4 plants each: Control and Fertiliser, batches A and B */
const TWO = csv(['Plant,Treatment,Batch,Height (cm)',
  'P1,Control,A,10.1', 'P2,Control,A,10.9', 'P3,Control,B,9.8', 'P4,Control,B,11.2', 'P5,Control,A,10.4', 'P6,Control,B,10.2',
  'P7,Fertiliser,A,12.9', 'P8,Fertiliser,A,13.8', 'P9,Fertiliser,B,12.2', 'P10,Fertiliser,B,13.1', 'P11,Fertiliser,A,12.5', 'P12,Fertiliser,B,13.0']);
const ONE = csv(['Plant,Treatment,Height (cm)', 'P1,Control,10.1', 'P2,Control,10.9', 'P3,Control,9.8', 'P4,Fertiliser,12.9', 'P5,Fertiliser,13.8', 'P6,Fertiliser,12.2']);

async function world(text, roles, { project = {} } = {}) {
  const store = new Map();
  const el = (tag, attrs, ...kids) => {
    const a = {}, h = {};
    for (const [k, v] of Object.entries(attrs || {})) { if (typeof v === 'function') h[k] = v; else a[k] = v; }
    const node = { tag, attrs: a, kids: kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false), handlers: h };
    Object.defineProperty(node, 'addEventListener', { value: () => {} });
    Object.defineProperty(node, 'remove', { value: () => { ui.host.kids = ui.host.kids.filter(k => k !== node); } });
    Object.defineProperty(node, 'querySelector', { value: sel => find(node, n => n.attrs && n.attrs.class && sel === '.' + String(n.attrs.class).split(' ')[0]) });
    return node;
  };
  const find = (n, f) => { if (n && typeof n === 'object') { if (f(n)) return n; for (const k of n.kids || []) { const r = find(k, f); if (r) return r; } } return null; };
  const all = (n, f, out = []) => { if (n && typeof n === 'object') { if (f(n)) out.push(n); for (const k of n.kids || []) all(k, f, out); } return out; };
  const made = []; let ui;
  const ctx = vm.createContext({ console, UI: { el }, TallyIcons: { svg: n => 'icon:' + n }, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } },
    TallyPlan: { subj: () => ({ one: 'plant', many: 'plants' }), groupsOf: () => [], diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u, analysis: () => ({ id: 'welch', test: 'Welch', canRun: true, k: 2, alpha: 0.05, pairs: 1 }) },
    TallyFigures: { make: (o, d) => { made.push([o, d]); return { ok: true, svg: '<svg data-groups="' + d.groups.map(g => g.name).join('|') + '"></svg>' }; } } });
  ctx.globalThis = ctx;
  const fam = path.join(WEB, 'families');
  const families = ['registry.js', ...fs.readdirSync(fam).filter(f => f.endsWith('.js') && f !== 'registry.js').sort()].map(f => path.join('families', f));
  for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', 'report-writer.js', ...families, 'handover.js', 'engine-adapter.js', 'figure-layouts.js', 'result.js']) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  const t = ctx.TallyData.tableFromText(text, 'Plants');
  const labels = { cols: roles.map(role => ({ role })), sheet: { differs: 'what', together: false } };
  t.meta = { cols: roles.map(() => ({})), marks: {}, labels };
  ctx.TallyApp = { table: () => t };
  const A = await load(), H = ctx.TallyHandover;
  const cols = t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), y = 3 - (roles.length === 3 ? 1 : 0);
  const order = ['Control', 'Fertiliser'];
  const b = H.build({ cols, labels: H.forSheet(t.meta), chosen: { id: 'welch', factors: 'one' }, options: { order, measure: t.cols[y].name } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  const r = await ctx.TallyEngineAdapter.run(A, b);
  const result = JSON.parse(JSON.stringify({ ok: true, at: '2026-12-01T10:00:00.000Z', data: { measure: 'Height', unit: 'cm', unitShort: 'cm', measureCol: t.cols[y].name, groupCol: 'Treatment', order, decimals: 1, entered: t.rows, out: [], died: [], groups: r.input.groups.map(g => ({ name: g.name, values: g.values })), others: [], holder: '' },
    planned: { id: 'welch', test: 'Welch', alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } }));
  const p = Object.assign({ id: 'p-1', name: 'Plants', title: 'Plants', plan: { answers: {}, sealed: null }, result, runs: [] }, project);
  let saved = 0;
  const host = { replaceChildren(...n) { this.kids = n.flat(Infinity); }, appendChild(n) { this.kids.push(n); }, querySelector(sel) { return find(this, n => n.attrs && n.attrs.class === sel.slice(1)); }, kids: [] };
  ui = { render: () => ctx.TallyResult.render(host, { project: p, save: () => { saved++; } }), host, p, find, all, made, saved: () => saved, ctx, el };
  ui.render();
  return ui;
}
const popups = ui => ui.all(ui.host, n => n.attrs && n.attrs['data-layout']).map(n => n.attrs['data-layout']);
const opener = ui => ui.find(ui.host, n => n.attrs && n.attrs.class === 'figbtn');

test('a sheet with a second grouping column: clicking the figure opens four layouts, the current one marked', async () => {
  const ui = await world(TWO, ['id', 'given', 'given', 'measure']);
  const b = opener(ui);
  assert.ok(b, 'the figure is a button');
  b.handlers.onclick();
  assert.deepEqual(popups(ui), ['group', 'second', 'groupSecond', 'secondGroup']);
  const cards = ui.all(ui.host, n => n.attrs && n.attrs['data-layout']);
  assert.deepEqual(cards.map(c => c.attrs['aria-pressed']), ['true', 'false', 'false', 'false']);
  assert.deepEqual(cards.map(c => c.kids.at(-1).attrs.text), ['Treatment', 'Batch', 'Batch within treatment', 'Treatment within batch']);
});

test('choosing a layout changes the Result figure and is kept in the project', async () => {
  const ui = await world(TWO, ['id', 'given', 'given', 'measure']);
  opener(ui).handlers.onclick();
  ui.all(ui.host, n => n.attrs && n.attrs['data-layout'] === 'groupSecond')[0].handlers.onclick();
  assert.equal(ui.p.figures.layout, 'groupSecond');
  assert.ok(ui.saved() >= 1, 'saved with the project');
  const svgs = ui.all(ui.host, n => n.attrs && typeof n.attrs.svg === 'string').map(n => n.attrs.svg);
  assert.ok(svgs.some(s => s.includes('Control A|Control B|Fertiliser A|Fertiliser B')), svgs.join('\n'));
  const last = ui.made.at(-1);
  assert.equal(last[0].comparisons, 'none', 'no brackets for a grouping the test did not compare');
  /* a second pick: batch alone, six values in each */
  opener(ui).handlers.onclick();
  ui.all(ui.host, n => n.attrs && n.attrs['data-layout'] === 'second')[0].handlers.onclick();
  const g = ui.made.at(-1)[1].groups;
  assert.equal(JSON.stringify(g.map(x => [x.name, x.values.length])), JSON.stringify([['A', 6], ['B', 6]]));
});

test('a sheet with no second grouping column offers no layouts: the figure is not a button', async () => {
  const ui = await world(ONE, ['id', 'given', 'measure']);
  assert.equal(opener(ui), null);
  assert.equal(popups(ui).length, 0);
});

test('a second column that is only a label (no group role) offers no layouts', async () => {
  const ui = await world(TWO, ['id', 'given', 'none', 'measure']);
  assert.equal(opener(ui), null);
});

test('a second column with one level only, or with blanks, offers no layouts', async () => {
  const one = await world(TWO.replace(/,B,/g, ',A,'), ['id', 'given', 'given', 'measure']);
  assert.equal(opener(one), null, 'one level');
  const blank = await world(TWO.replace('P3,Control,B', 'P3,Control,'), ['id', 'given', 'given', 'measure']);
  assert.equal(opener(blank), null, 'a blank second value');
});

test('a layout that is too crowded is left out, never drawn', async () => {
  const lines = ['Plant,Treatment,Batch,Height (cm)']; let n = 0;
  for (const g of ['Control', 'Fertiliser']) for (const s of 'ABCDEFG') for (let i = 0; i < 2; i++) lines.push(`P${++n},${g},${s},${10 + n * 0.37}`);
  const ui = await world(csv(lines), ['id', 'given', 'given', 'measure']);
  assert.equal(opener(ui), null, 'seven batches: more than six levels');
});

test('a project saved with a layout that the data no longer allow shows the test\'s own figure', async () => {
  const ui = await world(ONE, ['id', 'given', 'measure'], { project: { figures: { layout: 'second' } } });
  assert.equal(opener(ui), null);
});
