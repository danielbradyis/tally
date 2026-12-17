// Job walk-fix-a (29 Nov 2026): three of the machine walk's blocking problems (docs/jobs/engine-review-2026-11-29/verify-out-walk/REPORT.md).
// P1: a correlation plan (the chooser's k = 1, two variables) was refused as "compares 1 groups and the datasheet has 2".
// P3: a two-way plan never labelled its second factor's column, so the hand-over refused (labels and choice disagree).
// P5: three groups each against "the usual treatment or condition", a description and never a group of the datasheet.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, WEB } from './result-registry-render.mjs';

const require = createRequire(import.meta.url), H = require(path.join(WEB, 'handover.js'));
const draw = (ctx, p) => { const host = { replaceChildren(...n) { this.kids = n; } }; ctx.TallyResult.render(host, { project: p, save() {} }); return host.kids[0]; };
const texts = n => { const o = []; (function w(x) { if (!x) return; if (typeof x === 'string') o.push(x); if (x.attrs && x.attrs.text !== undefined) o.push(String(x.attrs.text)); for (const k of x.kids || []) w(k); })(n); return o.join(' '); };
const sheetStub = () => ({ mark: () => null, header: (t, j) => { const n = t.cols[j].name, m = /\(([^)]*)\)/.exec(n); return [n.replace(/\s*\([^)]*\)/, ''), '', '', m ? m[1] : '']; }, decimals: () => 1 });
function page(cols, labels, an, answers) {
  const ctx = context(), t = { rows: cols[0].cells.length, cols, meta: {} };
  ctx.TallyApp.table = () => t; ctx.TallySheet = sheetStub();
  ctx.TallyHandover = Object.assign({}, H, { forSheet: () => labels });
  ctx.TallyPlan.analysis = () => an; ctx.TallyPlan.groupsOf = a => a.groups || [];
  return { ctx, p: { id: 'p', title: 'T', plan: { answers, sealed: null }, runs: [], result: null } };
}

test('P1: a correlation plan (k = 1 from the chooser, two variables named) reaches the pages before the run', () => {
  const x = [10.44, 10.4, 10.68, 8.95, 9.36, 8.11, 10.79, 12.04], y = [7.15, 8.29, 8.42, 7.81, 7.23, 6.28, 9.05, 8.99];
  const cols = [{ name: 'Mouse', cells: x.map((_, i) => 'M' + (i + 1)) }, { name: 'Length (cm)', cells: x.map(String) }, { name: 'Weight (g)', cells: y.map(String) }];
  const labels = { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { differs: 'what', together: false } };
  const an = { id: 'pearson', canRun: true, k: 1, test: 'Pearson correlation, two-sided', alpha: 0.05, pairs: 1, control: '', robustness: ['spearman'], lines: [] };
  const { ctx, p } = page(cols, labels, an, { groups: ['length', 'weight'], flow: { rows: {}, choice: { id: 'pearson', k: 1 } } });
  const all = texts(draw(ctx, p));
  assert.doesNotMatch(all, /Your plan compares/);
  assert.match(all, /What would you like to do\?/);
});

/* changed 29 Nov 2026 (Daniel: the second factor by the panel's label, no name matching): the column is the one the
   user labelled as a group in its label row (meta.cols[j].info.holds), never one found by the name typed in the questions */
test('P3: the second factor is the column the user labelled; nothing is found by its name', async () => {
  const g = ['Control', 'Control', 'Control', 'Control', 'Drug', 'Drug', 'Drug', 'Drug'].flatMap(v => [v, v]);
  const s = g.map((_, i) => (i % 2 ? 'M' : 'F')), y = g.map((v, i) => String(10 + (v === 'Drug' ? 2 : 0) + (s[i] === 'M' ? 1 : 0) + ((i * 7) % 5) * 0.3));
  const cols = [{ name: 'Mouse', cells: g.map((_, i) => 'M' + (i + 1)) }, { name: 'Group', cells: g }, { name: 'Sex', cells: s }, { name: 'Weight (g)', cells: y }];
  const labels = { cols: [{ role: 'id' }, { role: 'given' }, { role: 'none' }, { role: 'measure' }], sheet: { differs: 'given', together: false } };
  const held = js => ({ cols: cols.map((c, j) => (js.includes(j) ? { info: { holds: 'group' } } : {})) });
  assert.equal(H.withSecond(labels, held([1, 2])).cols[2].role, 'kind');
  assert.equal(H.withSecond(labels, held([1])), labels, 'not labelled: unchanged, whatever its name');
  assert.equal(H.withSecond({ cols: [{ role: 'id' }, { role: 'given' }, { role: 'kind' }, { role: 'measure' }], sheet: {} }, held([2])).cols[2].role, 'kind', 'already labelled: as it was');
  const l2 = { cols: [...labels.cols, { role: 'none' }], sheet: labels.sheet };
  assert.equal(H.withSecond(l2, { cols: [{}, {}, { info: { holds: 'group' } }, {}, { info: { holds: 'group' } }] }), l2, 'two such columns: nothing guessed');
  assert.equal(labels.cols[2].role, 'none', 'the sheet\'s own labels are not changed');
  /* the Result page's data: the hand-over then runs the two-way ANOVA */
  const an = { id: 'twoway', canRun: true, k: 2, test: 'Two-way ANOVA', alpha: 0.05, pairs: 1, control: '', robustness: [], lines: [] };
  const choice = { id: 'twoway', k: 2, factors: 'two', f2: 'other' };
  const { ctx } = page(cols, labels, an, {});
  ctx.TallyApp.table().meta = held([2]);
  const d = ctx.TallyResult.gather({ plan: { answers: { groups: ['Control', 'Drug'], flow: { rows: {}, choice, answers: { q_second: { id: 'yes', text: 'Sex' } } } } } });
  assert.equal(d.sheet.labels.cols[2].role, 'kind');
  const b = H.build({ cols: d.sheet.cols, labels: d.sheet.labels, chosen: choice, options: { order: d.order, measure: d.measureCol } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  const r = await ctx.TallyEngineAdapter.run(await load(), b);
  assert.equal(r.ok, true, String(r.reason));
  /* named in the questions but not labelled: the plan refuses, as it should */
  ctx.TallyApp.table().meta = held([]);
  const d0 = ctx.TallyResult.gather({ plan: { answers: { groups: ['Control', 'Drug'], flow: { rows: {}, choice, answers: { q_second: { id: 'yes', text: 'Sex' } } } } } });
  assert.equal(d0.sheet.labels.cols[2].role, 'none');
});

test('P5: each against one only when the user named that one; a described side compares every pair', () => {
  const R = require(path.join(WEB, 'families', 'registry.js'));
  globalThis.TallyResultFamilies = R;
  require(path.join(WEB, 'families', 'independent.js'));
  const F = R.of('welchanova'), g = ['the usual treatment or condition', 'drug, lower amount', 'drug, higher amount'];
  assert.deepEqual(F.planCompares({ follow: 'control', controlNamed: false }, g, 3, true), { control: '', pairs: 3 });
  assert.deepEqual(F.planCompares({ follow: 'control', controlNamed: true }, ['saline', 'a', 'b'], 3, true), { control: 'saline', pairs: 2 });
  assert.deepEqual(F.planCompares({ follow: 'control' }, ['saline', 'a', 'b'], 3, true), { control: 'saline', pairs: 2 }, 'a plan from before the flag keeps its control');
});

test('P5: a typed control is found in the datasheet whatever its capitals, and passed in the sheet\'s spelling', () => {
  const g = ['Saline', 'Saline', 'Saline', 'Low', 'Low', 'Low', 'High', 'High', 'High'];
  const cols = [{ name: 'Mouse', cells: g.map((_, i) => 'M' + (i + 1)) }, { name: 'Group', cells: g }, { name: 'Weight (g)', cells: g.map((v, i) => String(10 + i * 0.7)) }];
  const labels = { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], sheet: { differs: 'given', together: false } };
  for (const [control, stop] of [['saline', false], ['the usual treatment or condition', true]]) {
    const an = { id: 'welchanova', canRun: true, k: 3, test: "Welch's ANOVA", alpha: 0.05, pairs: 2, control, robustness: [], lines: [] };
    const { ctx, p } = page(cols, labels, an, { groups: [control, 'low', 'high'], flow: { rows: {}, choice: { id: 'welchanova', k: 3, follow: 'control' } } });
    const all = texts(draw(ctx, p));
    assert.equal(/datasheet has no group of that name/.test(all), stop, all.slice(0, 200));
  }
});
