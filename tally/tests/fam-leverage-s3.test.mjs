// The leverage plot on the Result pages of model-fitting tests (catalogue 1.10, job stats-g1-s3, 9 Dec 2026): the Pearson correlation and the two-way ANOVA
// already drew the normal Q-Q plot of the residuals; each now also draws the standardised residual against leverage with Cook's distance lines, from the
// same engine influence rows (engine/lm/test/influence.test.mjs), flagged rows labelled with the sheet row and nothing removed.
// Run from tally/: node --test tests/fam-leverage-s3.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import vm from 'node:vm';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, WEB } from './result-registry-render.mjs';
const require = createRequire(import.meta.url);
const H = require(path.join(WEB, 'handover.js'));
const A = await load();
const FAC = (() => {
const plain = v => JSON.parse(JSON.stringify(v));
const NB = ' ';
/* the nodes of a page as text: every text attribute and string child, with its tag, and each svg string */
function walk(n, out = { text: [], svg: [], tags: [] }) {
  if (typeof n === 'string') { out.text.push(n); return out; }
  if (!n || typeof n !== 'object') return out;
  if (n.tag) out.tags.push(n.tag);
  if (n.attrs && n.attrs.text !== undefined) out.text.push(String(n.attrs.text));
  if (n.attrs && n.attrs.svg !== undefined) out.svg.push(String(n.attrs.svg));
  for (const k of n.kids || []) walk(k, out);
  return out;
}
/* every node with a tag, to look at one part */
const find = (n, pred, acc = []) => { if (n && typeof n === 'object') { if (n.tag && pred(n)) acc.push(n); for (const k of n.kids || []) find(k, pred, acc); } return acc; };
const textOf = n => walk(n).text.join('');

const CELLS = { 'Chow|WT': [8.1, 9.4, 7.6, 10.2, 8.8], 'High-fat|WT': [21.5, 18.9, 24.2, 20.1, 22.8], 'Chow|KO': [8.6, 7.9, 9.9, 8.2, 9.1], 'High-fat|KO': [12.4, 14.1, 11.2, 13.8, 12.9] };
const GN = { WT: 'Wild type', KO: 'Knockout' };
function sheetCols(cells = CELLS, names = GN, measure = 'Liver triglyceride (mg/g)') {
  const o = { Mouse: [], Diet: [], Genotype: [], [measure]: [] };
  let n = 0;
  for (const g of ['WT', 'KO']) for (const d of ['Chow', 'High-fat']) for (const v of cells[`${d}|${g}`] || []) { o.Mouse.push('M' + (++n)); o.Diet.push(d); o.Genotype.push(names[g]); o[measure].push(String(v)); }
  return Object.entries(o).map(([name, cs]) => ({ name, cells: cs }));
}
const LABELS = { cols: ['id', 'given', 'kind', 'measure'].map(role => ({ role })), sheet: { layout: 'long' } };

/* the Result page for a hand-over, as result.js run() stores it and render() draws it */
async function page(cols, id = 'twoway', { alpha = 0.05, figureCalls = [], measure = 'Liver triglyceride' } = {}) {
  const b = H.build({ cols, labels: LABELS, chosen: { id, factors: 'two' }, options: {} });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  const ctx = context();
  ctx.TallyPlan.subj = () => ({ one: 'mouse', many: 'mice' }); ctx.TallyPlan.diffUnit = u => u;
  const make = ctx.TallyFigures.make;
  ctx.TallyFigures.make = (o, d) => { figureCalls.push([o, d]); return make(o, d); };
  const r = await ctx.TallyEngineAdapter.run(A, b);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  const result = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure, unit: 'mg/g', unitShort: 'mg/g', measureCol: cols[3].name, groupCol: 'Diet', order: [...new Set(cols[1].cells)], decimals: 1, entered: cols[0].cells.length, out: [], died: [], groups: r.input.groups, others: [], holder: '' },
    planned: { id, test: id, alpha, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const p = { id: 'p-' + id, title: 'Diet, genotype and liver triglyceride', plan: { answers: {}, sealed: null }, result, runs: [] };
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: p, save() {} });
  return { b, r, p, host, ctx, all: { kids: host.kids } };
}

return { page, find, textOf, sheetCols };
})();
const COR = (() => {
const plain = v => JSON.parse(JSON.stringify(v));
const NB = '\u00a0';
const X = [24.1, 25.3, 26.1, 26.8, 27.7, 28.3, 29.6, 30.6, 31.2, 32.4, 33.9, 34.2, 35.1, 36.8];
const Y = [6.8, 7.9, 6.9, 7.4, 7.2, 8.6, 8.9, 8.1, 9.1, 9.0, 10.4, 9.8, 10.8, 11.9];
const cols = (xn = 'Body weight (g)', yn = 'Fasting glucose (mmol/L)', xs = X, ys = Y) => [
  { name: 'Mouse', cells: xs.map((_, i) => 'M' + (i + 1)) }, { name: xn, cells: xs.map(String) }, { name: yn, cells: ys.map(String) }];
const labels = { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { differs: 'what' } };

/* a page context with the Result page, the family and the adapter, and a datasheet stub for the pages before the run */
function page(cs) {
  const ctx = context();
  ctx.TallyPlan.subj = () => ({ one: 'mouse', many: 'mice' });
  ctx.TallyPlan.unitShort = u => u;
  return ctx;
}
async function result(ctx, id, cs = cols(), over = {}) {
  const A = await load(), b = H.build({ cols: cs, labels, chosen: { id, factors: 'one' }, options: {} });
  if (b.ok !== true) throw new Error('hand-over refused: ' + JSON.stringify(b).slice(0, 200));
  const r = await ctx.TallyEngineAdapter.run(A, b);
  const R = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: cs[2].name, unit: '', unitShort: '', measureCol: cs[1].name, groupCol: cs[2].name, order: [], decimals: 1, entered: cs[0].cells.length, out: [], died: [],
      groups: r.input.groups, others: [], holder: '' },
    planned: { id, test: id, alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  return Object.assign({ id: 'p', title: 'Body weight and fasting glucose', plan: { answers: {}, sealed: null }, result: R, runs: [] }, over);
}
const draw = (ctx, p) => { const host = { replaceChildren(...n) { this.kids = n; } }; ctx.TallyResult.render(host, { project: p, save() {} }); return host.kids[0]; };
const texts = n => { const o = []; (function w(x) { if (!x) return; if (x.attrs && x.attrs.text !== undefined) o.push(String(x.attrs.text)); for (const k of x.kids || []) w(k); if (typeof x === 'string') o.push(x); })(n); return o; };
const find = (n, tag, cls) => { const o = []; (function w(x) { if (!x || typeof x !== 'object') return; if (x.tag === tag && (!cls || x.attrs.class === cls)) o.push(x); for (const k of x.kids || []) w(k); })(n); return o; };
const flat = n => texts(n).join(' ');


return { page, result, draw, find, flat };
})();

const graphs = calls => calls.map(c => c[0].graph);

test('two-way ANOVA: All the details draw the leverage plot beside the Q-Q plot, from the same 20 influence rows', async () => {
  const calls = [], h = await FAC.page(FAC.sheetCols(), 'twoway', { figureCalls: calls });
  assert.deepEqual(graphs(calls).filter(g => g === 'qq' || g === 'leverage'), ['qq', 'leverage']);
  const lv = calls.find(c => c[0].graph === 'leverage');
  assert.equal(lv[1].influence.rows.length, 20); assert.equal(lv[1].xTitle, 'Leverage'); assert.equal(lv[1].yTitle, 'Standardised residual');
  const det = FAC.find(h.all, n => n.tag === 'details')[0], figs = FAC.find(det, n => n.tag === 'figure' && n.attrs['data-fig'] === 'leverage');
  assert.equal(figs.length, 1);
  assert.match(FAC.textOf(figs[0]), /Leverage plot\. Standardised residual against leverage, n = 20\. Dashed lines: Cook's distance of 0\.5 and 1\. Values flagged as influential are labelled with their row in the datasheet; none is removed\./);
  assert.ok(/<svg/.test(figs[0].kids[0].attrs.svg) || /leverage/.test(figs[0].kids[0].attrs.svg), 'a drawn figure');
});

test('Pearson correlation: the leverage plot of the line follows the Q-Q plot; Spearman draws neither', async () => {
  for (const id of ['pearson', 'spearman']) {
    const ctx = COR.page(), calls = [], make = ctx.TallyFigures.make;
    ctx.TallyFigures.make = (o, d) => { calls.push([o, d]); return make(o, d); };
    const root = COR.draw(ctx, await COR.result(ctx, id)), alld = COR.find(root, 'details', 'alld')[0];
    const figs = COR.find(alld, 'figure', 'rfig').filter(f => f.attrs['data-fig'] === 'leverage');
    assert.equal(figs.length, id === 'pearson' ? 1 : 0, id);
    assert.deepEqual(graphs(calls).filter(g => g === 'qq' || g === 'leverage'), id === 'pearson' ? ['qq', 'leverage'] : []);
    if (id === 'pearson') assert.equal(calls.find(c => c[0].graph === 'leverage')[1].influence.rows.length, 14);
  }
});


/* fix round 1, item 1 and 2: the plot labels the datasheet row, not the place in the list of pairs or rows */
const SHEETROWS = (inf, hi = r => r.flags && (r.flags.includes('cook') || r.flags.includes('leverage'))) => inf.rows.filter(hi).map(r => r.row);

test('Pearson: with a blank glucose on row 2 and an extreme mouse on row 14, the flagged pair is labelled with sheet row 14 (index 13), not pair 13', async () => {
  const X = [24.1, 25.3, 26.1, 26.8, 27.7, 28.3, 29.6, 30.6, 31.2, 32.4, 33.9, 34.2, 35.1, 36.8], Y = [6.8, 7.9, 6.9, 7.4, 7.2, 8.6, 8.9, 8.1, 9.1, 9.0, 10.4, 9.8, 10.8, 11.9];
  Y[13] = 40; const ys = Y.map(String); ys[1] = '';
  const cs = [{ name: 'Mouse', cells: X.map((_, i) => 'M' + (i + 1)) }, { name: 'Body weight (g)', cells: X.map(String) }, { name: 'Fasting glucose (mmol/L)', cells: ys }];
  const labels = { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { differs: 'what' } };
  const b = H.build({ cols: cs, labels, chosen: { id: 'pearson', factors: 'one' }, options: {} });
  assert.equal(b.ok, true); assert.equal(b.rows.length, 13); assert.equal(b.rows[12], 13);
  const r = await context().TallyEngineAdapter.run(A, b), inf = r.robustness.find(q => q.test === 'influence').result;
  assert.equal(inf.rows.length, 13);
  assert.deepEqual(inf.rows.map(q => q.row), [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], 'sheet rows (0-based), row index 1 (M2) is absent');
  assert.ok(SHEETROWS(inf).includes(13), 'M14 is flagged, as sheet row index 13 (label 14)');
});

test('two-way ANOVA: a changed value (Chow, wild type 10.2 to 40) is flagged and keeps its sheet row', async () => {
  const cells = JSON.parse(JSON.stringify({ 'Chow|WT': [8.1, 9.4, 7.6, 40, 8.8], 'High-fat|WT': [21.5, 18.9, 24.2, 20.1, 22.8], 'Chow|KO': [8.6, 7.9, 9.9, 8.2, 9.1], 'High-fat|KO': [12.4, 14.1, 11.2, 13.8, 12.9] }));
  const calls = []; await FAC.page(FAC.sheetCols(cells), 'twoway', { figureCalls: calls });
  const lv = calls.find(c => c[0].graph === 'leverage')[1].influence;
  assert.ok(lv.rows.every(r => Array.isArray(r.flags)), 'flags are kept');
  assert.deepEqual(SHEETROWS(lv), [3], 'the 40 is on sheet row index 3 (label 4)');
});
