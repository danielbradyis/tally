// Tests for the two remaining wording gaps logged after PR #1872:
//  1. Log tests on independent groups (logwelch, logwelchanova) draw geometric means and say "Bold mark: geometric mean."
//     in both the Result page legend and the Report Figure 1 caption (not "Bracket: mean and 95% CI.").
//  2. The six remaining test families with their own "Several comparisons" sentence explicitly scope Holm's adjustment
//     to the comparison/ratio/hazard-ratio P values and state that the overall / main-effect / interaction P is not adjusted.
// Run from tally/: node --test tests/wording-gaps-2.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);

for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', 'report-docx.js']) require(web(f));
for (const f of ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'compact-grid.js', 'panel.js']) require(web('figures/' + f));
globalThis.TallyFigures.make.preset = JSON.parse(fs.readFileSync(web('figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
const Adapter = require(web('engine-adapter.js'));
const W = require(web('report-writer.js'));
const Report = require(web('report-page.js'));
const X = globalThis.TallySheet;
const A = await load();
globalThis.TallyEngineA = A;

const AT = '2026-12-08T00:00:00.000Z';
const IDS = Array.from({ length: 8 }, (_, i) => `S${i + 1}`);
const G_A = ['8.6', '9.1', '9.6', '10.2', '10.8', '11.4', '9.9', '10.5'];
const G_B = ['11.2', '12.0', '12.5', '13.1', '13.9', '14.2', '12.8', '13.4'];
const G_C = ['14.1', '15.0', '15.8', '16.4', '17.2', '16.9', '15.5', '16.1'];

function panelSheet(o) {
  const store = new Map();
  const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  const { Grid: G, TallyPanel: P, TallySheet: XS } = ctx, names = Object.keys(o), n = o[names[0]].length;
  const t = { name: 't', rows: n, cols: names.map((_, i) => ({ name: `Column ${i + 1}`, cells: new Array(n).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  G.paste([names.join('\t'), ...o[names[0]].map((_, r) => names.map(k => o[k][r]).join('\t'))].join('\n'));
  P.columns.labelsOf(t).sheet.together = false;
  P.columns.setRole(t, 0, 'id');
  names.slice(1).forEach((_, i) => P.columns.setRole(t, i + 1, 'measure', true));
  P.columns.engineInto(t, { answers: {} });
  Object.assign(P.columns.labelsOf(t).sheet, { layout: 'wide', differs: 'given', paired: false });
  t.meta = JSON.parse(JSON.stringify(XS.metaOf(t)));
  return t;
}

const project = id => ({ id: 'p', name: 'LogGap', title: 'LogGap', example: null, plan: { answers: {}, sealed: null },
  result: { ok: true, at: AT, planned: { id, test: id, control: '' }, primary: { test: id, result: { ok: true } } } });
const textOf = x => (Array.isArray(x) ? x.map(textOf).join('') : typeof x === 'string' ? x : x && x.text != null ? x.text : '');

test('gap 1: logwelch and logwelchanova report Figure 1 draws geometric mean and legend says Bold mark: geometric mean.', async () => {
  const cases = [
    ['logwelch', { Subject: IDS, Control: G_A, Treated: G_B }],
    ['logwelchanova', { Subject: IDS, Control: G_A, Low: G_B, High: G_C }],
  ];
  for (const [id, data] of cases) {
    const c = await Report.compute(panelSheet(data), project(id), A, Adapter, X);
    assert.equal(c.reason, undefined, id + ': ' + String(c.reason));
    const d = { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
    const L = Report.laid(d, 170);
    assert.equal(L.figs.length, 1, id + ': one figure');
    assert.ok(L.figs[0].r.ok && /<svg/.test(L.figs[0].r.svg), id + ': svg drawn');
    assert.equal(L.figs[0].r.placed[0].description.average, 'geometric', id + ': figure uses geometric average');
    assert.equal(L.figs[0].r.placed[0].description.intervals, 'none', id + ': geometric figure has no raw-scale CI bracket');
    const cap = textOf(L.figs[0].caption);
    assert.match(cap, /Bold mark: geometric mean\./, id + ': caption names geometric mean');
    assert.doesNotMatch(cap, /Bracket: mean and 95% CI\./, id + ': caption no longer says mean and 95% CI');
  }
});

test('gap 1b: independent.js Result page view() legend for logwelch and logwelchanova says Bold mark: geometric mean.', async () => {
  const Reg = globalThis.TallyResultFamilies;
  const fam = Reg.of('logwelch');
  const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(Infinity).filter(Boolean) });
  const flatText = node => {
    if (node == null) return '';
    if (typeof node === 'string') return node;
    return (node.attrs && node.attrs.text ? node.attrs.text : '') + (node.kids ? node.kids.map(flatText).join('') : '');
  };
  const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v && v[k] !== undefined ? v[k] : `{${k}}`));
  const kit = {
    root: globalThis,
    el,
    tr,
    trn: (n, a, b, v) => tr(n === 1 ? a : b, v),
    PL: () => ({ subj: () => ({ one: 'mouse', many: 'mice' }), unitIsHolder: () => false, diffUnit: u => u || '' }),
    f: (x, d) => Number(x).toFixed(d),
    pTxt: p => String(p),
    list: xs => xs.join(', '),
    cap: s => s.charAt(0).toUpperCase() + s.slice(1),
    editLink: () => el('span', {}),
  };

  for (const [id, groups] of [
    ['logwelch', [{ name: 'Control', values: G_A.map(Number) }, { name: 'Treated', values: G_B.map(Number) }]],
    ['logwelchanova', [{ name: 'Control', values: G_A.map(Number) }, { name: 'Low', values: G_B.map(Number) }, { name: 'High', values: G_C.map(Number) }]],
  ]) {
    const primary = await A[id](groups);
    const p = {
      plan: { answers: {} },
      result: {
        planned: { id, test: id, alpha: 0.05, control: '' },
        primary: { test: id, result: primary },
        data: { measure: 'Mass', unit: 'g', unitShort: 'g', decimals: 2, groupCol: 'Diet', order: groups.map(g => g.name), groups },
      },
    };
    const out = fam.view(p, kit);
    const caption = flatText(out.figure);
    assert.match(caption, /Bold mark: geometric mean\./, id + ' Result legend');
    assert.doesNotMatch(caption, /Bracket: mean and 95% CI\./, id + ' Result legend no mean bracket');
  }
});

test('gap 2: six additional families scope Holm adjustment to comparison/ratio P values and name unadjusted overall/interaction P', () => {
  const expected = [
    ['clustered.js', /Holm's adjustment was applied to the P of each ratio; an overall P is not adjusted/],
    ['coxfactors.js', /Holm's adjustment was applied to the P of each hazard ratio; the P of the main effects and of the interactions is not adjusted/],
    ['crossover.js', /Holm's adjustment was applied to the P of each pair; an overall P is not adjusted/],
    ['crossovertime.js', /Holm's adjustment was applied to the P of each hazard ratio; an overall P is not adjusted/],
    ['factormodels.js', /Holm's adjustment was applied to the P of each ratio; the P of the main effects and of the interactions is not adjusted/],
    ['survivalextra.js', /Holm's adjustment was applied to the P of each hazard ratio; the P of the interaction is not adjusted/],
  ];
  for (const [file, pattern] of expected) {
    const src = fs.readFileSync(web('families/' + file), 'utf8');
    assert.match(src, pattern, file + ' has scoped Holm sentence');
    assert.doesNotMatch(src, /is already adjusted/, file + ' no longer uses unscoped "already adjusted"');
  }
});
