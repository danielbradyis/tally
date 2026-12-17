// The two-factor result family (job fam-factors, 29 Nov 2026; source/web/families/factors.js): two-way ANOVA and
// two-way ANOVA on log values on the Result page, All the details and the report, on a small real data set (the one of the
// mockup docs/mockups/result-families-2026-11-29/3-two-way-anova.html), with the sentences checked against the mockup's.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, WEB } from './result-registry-render.mjs';
// changed 5 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"; "fertiliser minus control is not explained"; "have the same dot style for all raw data points ... squares for the means"

const require = createRequire(import.meta.url);
const H = require(path.join(WEB, 'handover.js')), Reg = require(path.join(WEB, 'families', 'registry.js'));
const A = await load();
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
const sentence = h => textOf(find(h.all, n => n.tag === 'p' && n.attrs.class === undefined)[0]);

const LEAD = `The effect of diet on liver triglyceride depended on genotype (diet${NB}×${NB}genotype interaction: F(1, 16)${NB}=${NB}48.9, P${NB}<${NB}0.001 (3.0${NB}×${NB}10⁻⁶)).`;
const CMP = ` In the wild type group, liver triglyceride was higher in the High-fat group than in the Chow group (mean difference, High-fat minus Chow: 12.7${NB}mg/g, 95%${NB}CI 10.8 to 14.5${NB}mg/g; t(16)${NB}=${NB}14.68, Holm-adjusted P${NB}<${NB}0.001). In the knockout group, liver triglyceride was higher in the High-fat group than in the Chow group (mean difference, High-fat minus Chow: 4.1${NB}mg/g, 95%${NB}CI 2.3 to 6.0${NB}mg/g; t(16)${NB}=${NB}4.79, Holm-adjusted P${NB}<${NB}0.001).`;

/* the Result page since plain words (job plain-words, 6 Dec 2026): the interaction and the comparisons with their P only; F, t and Holm in All the details. The report keeps LEAD and CMP. */
const PLEAD = `The effect of diet on liver triglyceride depended on genotype (P${NB}<${NB}0.001).`;
const PCMP = ` In the wild type group, liver triglyceride was higher in the High-fat group than in the Chow group (mean difference, High-fat minus Chow: 12.7${NB}mg/g, 95%${NB}CI 10.8 to 14.5${NB}mg/g, adjusted P${NB}<${NB}0.001). In the knockout group, liver triglyceride was higher in the High-fat group than in the Chow group (mean difference, High-fat minus Chow: 4.1${NB}mg/g, 95%${NB}CI 2.3 to 6.0${NB}mg/g, adjusted P${NB}<${NB}0.001).`;
const details = h => textOf(find(h.all, n => n.tag === 'details')[0]);

test('the family registers both tests, as two factors, with report words, and refuses what is not two factors', () => {
  for (const id of ['twoway', 'logtwoway']) {
    assert.equal(Reg.of(id).id, 'factors');
    assert.deepEqual(plain(Reg.test(id)), { input: { kind: 'factors', factors: 2 }, extra: [], report: true });
  }
  assert.equal(Reg.name('twoway'), 'Two-way ANOVA'); assert.equal(Reg.name('logtwoway'), 'Two-way ANOVA on log values');
  const F = Reg.of('twoway'), ok = { response: [1, 2, 3, 4], factor: ['a', 'a', 'b', 'b'], by: ['x', 'y', 'x', 'y'] };
  assert.equal(F.fits('twoway', ok), null);
  assert.equal(F.fits('twoway', [{ name: 'g', values: [1] }]), 'columns_not_lists');
  assert.equal(F.fits('twoway', { response: [1], factor: [], by: [] }), 'columns_differ_in_length');
  assert.equal(F.fits('twoway', { response: [1, 2], factor: ['a', 'a'], by: ['x', 'y'] }), 'a_factor_has_one_level');
  /* the plan: the flow's choice runs as chosen only when nothing is added to it */
  const c = { id: 'twoway', factors: 'two', k: 2, start: false, blocks: 0, summary: null, sexWithin: false, reps: false, period: false, mixed: false, family: false, sexSpread: false, f2: 'second' };
  assert.equal(F.plans(c, ['a', 'b']), true);
  for (const bad of [{ factors: 'one' }, { start: true, log: true }, { blocks: 1, blockRoles: [{ col: 'x', role: 'covariate' }] }, { summary: 'share', id: 'twowayvar' }, { summary: 'median' }, { slope: true }, { sexSpread: true, f2: 'sex' }, { mixed: true }]) assert.equal(F.plans(Object.assign({}, c, bad), ['a', 'b']), false, JSON.stringify(bad));
  /* a share of yes per holder runs for two-way ANOVA only, on the holder shares (job dead-paths-e2, two science checks, 6 Dec 2026) */
  assert.equal(F.plans(Object.assign({}, c, { summary: 'share' }), ['a', 'b']), true);
  /* holder means and one thing allowed for run (job dead-paths-3a, 6 Dec 2026; tests/dead-paths-3a.test.mjs); a start value runs as two-way ANCOVA
     (the engine's ancova2) and two or more things allowed for as further main effects (job dead-paths-3b, 6 Dec 2026; tests/dead-paths-3b.test.mjs) */
  for (const ok of [{ blocks: 1, blockRoles: [{ col: 'strain', role: 'block' }] }, { summary: 'mean' }, { summary: 'mean', blocks: 1 }, { start: true }, { start: true, blocks: 1 }, { start: true, summary: 'mean' }, { blocks: 2 }]) assert.equal(F.plans(Object.assign({}, c, ok), ['a', 'b']), true, JSON.stringify(ok));
  assert.equal(F.planWords('twoway', {}, s => s), 'Two-way ANOVA with the interaction, two-sided');
});

test('the Result page: the full sentence naming the test, as the mockup says it; the table; the two checks, each with its conclusion', async () => {
  const h = await page(sheetCols());
  assert.equal(sentence(h), PLEAD + PCMP);
  assert.match(details(h), /F\(1, 16\) = 48\.90/); assert.match(details(h), /t\(16\) = 14\.68/); assert.match(details(h), /t\(16\) = 4\.79/);
  const [tab] = find(h.all, n => n.tag === 'table' && n.attrs.class === 'rtab');
  const rows = find(tab, n => n.tag === 'tr').map(tr => (tr.kids || []).map(td => td.attrs.text));
  assert.deepEqual(rows, [['Genotype', 'Diet', 'Mean (mg/g)', 'SD (mg/g)'], ['Wild type', 'Chow', '8.8', '1.0'], ['Wild type', 'High-fat', '21.5', '2.1'], ['Knockout', 'Chow', '8.7', '0.8'], ['Knockout', 'High-fat', '12.9', '1.2']]);
  const lis = find(h.all, n => n.tag === 'li' && n.kids.some(k => k.tag === 'b')).map(textOf);
  assert.deepEqual(lis, ['Normality of the residuals: not run: with 16 residual degrees of freedom there are too few values to judge the shape of the residuals', 'Group sizes: equal, 5 mice in each']);
  assert.ok(!/normality confirmed|same conclusion/i.test(textOf(h.all)));
  /* the figure: the interaction plot drawn here, the legend with the n once */
  const fig = find(h.all, n => n.tag === 'figure')[0];
  assert.match(textOf(fig), /Figure 1\. Liver triglyceride \(mg\/g\) by diet and genotype \(n = 5 mice in each group\)\. Dots are single mice; brackets beside the dots: mean and 95% CI\./);
  const svg = walk(fig).svg[0];
  assert.match(svg, /<svg viewBox="0 0 480 270"/); assert.match(svg, />Wild type</); assert.match(svg, />Knockout</); assert.match(svg, />High-fat</); assert.doesNotMatch(svg, />Diet</);
  assert.equal((svg.match(/<circle/g) || []).length, 22, 'one dot per value and one in the key for each diet; the means are brackets (job figure-words: Daniel picked the side-by-side figure, 6 Dec 2026)');
});

test('All the details: the cells, the ANOVA table, each comparison, the Shapiro-Wilk check and the Q-Q plot of the residuals', async () => {
  const calls = [], h = await page(sheetCols(), 'twoway', { figureCalls: calls });
  const det = find(h.all, n => n.tag === 'details')[0], t = textOf(det);
  assert.match(t, /Descriptives/); assert.match(t, /Shapiro-Wilk/); assert.match(t, /Residuals: not run, too few values/);
  assert.match(t, /Two-way ANOVA \(Type III sums of squares\), then each level of diet against Chow, Holm-adjusted, two-sided/);
  const tabs = find(det, n => n.tag === 'table').map(tb => find(tb, n => n.tag === 'tr').map(tr => (tr.kids || []).map(td => td.attrs.text)));
  assert.deepEqual(tabs[0][0], ['Genotype', 'Diet', 'n', 'Mean (mg/g)', 'SD (mg/g)', '95% CI of mean (mg/g)']);
  assert.deepEqual(tabs[0][1].slice(0, 5), ['Wild type', 'Chow', '5', '8.8', '1.0']); assert.match(tabs[0][1][5], /^7\.5 to 10\.1$/);
  assert.deepEqual(tabs[1].map(r => r.slice(0, 3)), [['Term', 'df', 'F'], ['Diet', '1', '189.70'], ['Genotype', '1', '50.75'], [`Diet × Genotype`, '1', '48.90'], ['Residual', '16', undefined]]);
  assert.match(t, /High-fat − Chow, Wild type \(mg\/g\)/); assert.match(t, /t\(16\) = 14\.68; P \(Holm\) <.0\.001 \(2\.1.×.10⁻¹⁰\)/);
  /* the Q-Q plot: the figure code's, from the engine's residuals of the same model */
  const q = calls.find(c => c[0].graph === 'qq'); assert.ok(q, 'the Q-Q plot was asked for');
  assert.equal(q[1].influence.rows.length, 20); assert.equal(q[1].influence.ok, true); assert.ok(q[1].influence.rows.every(r => Number.isFinite(r.standardised) && Number.isFinite(r.leverage)));
  assert.match(t, /Q-Q plot/);
});

test('no clear interaction: the sentence says so, the comparison is averaged over the second factor', async () => {
  const flat = { 'Chow|WT': [8.1, 9.4, 7.6, 10.2, 8.8], 'High-fat|WT': [13.2, 12.1, 14.6, 12.9, 13.4], 'Chow|KO': [8.6, 7.9, 9.9, 8.2, 9.1], 'High-fat|KO': [13.0, 14.1, 12.2, 13.8, 12.9] };
  const h = await page(sheetCols(flat)), s = sentence(h);
  assert.match(s, /^There was no significant interaction between diet and genotype \(P.=.0\.96\)\. Across all genotype groups, liver triglyceride was higher in the High-fat group than in the Chow group \(mean difference, High-fat minus Chow: 4\.\d.mg\/g, 95%.CI \d\.\d to \d\.\d.mg\/g, P/);
  assert.match(s, /There was no significant interaction between diet and genotype \(P.=.0\.\d+\)\./);
  assert.match(details(h), /Interaction.*F\(1, 16\)/);
  assert.equal(h.r.primary.result.effect.report, 'main_effect');
});

test('unequal group sizes: the check says how many and what Type II sums of squares give', async () => {
  const cells = Object.assign({}, CELLS, { 'Chow|KO': CELLS['Chow|KO'].slice(0, 3), 'High-fat|WT': CELLS['High-fat|WT'].concat([23.1]) });
  const h = await page(sheetCols(cells)), li = find(h.all, n => n.tag === 'li').map(textOf).find(x => x.startsWith('Group sizes'));
  assert.match(li, /^Group sizes: unequal, from 3 to 6 mice per group; the interaction is also found with Type II sums of squares \(P.(=.\d|<.0\.001\))/);
});

test('a log analysis: ratios, geometric means and the check on the original scale', async () => {
  const h = await page(sheetCols(), 'logtwoway'), s = sentence(h);
  assert.match(s, /^The effect of diet on liver triglyceride depended on genotype \(P/);
  assert.match(s, /In the wild type group, the geometric mean liver triglyceride was higher in the High-fat group than in the Chow group \(ratio of geometric means, High-fat over Chow: \d\.\d\d, 95%.CI \d\.\d\d to \d\.\d\d, adjusted P/);
  const [tab] = find(h.all, n => n.tag === 'table'), head = find(tab, n => n.tag === 'tr')[0].kids.map(td => td.attrs.text);
  assert.deepEqual(head, ['Genotype', 'Diet', 'Mean (mg/g)', 'SD (mg/g)', 'Geometric mean (mg/g)']);
  assert.match(find(h.all, n => n.tag === 'li').map(textOf).join('|'), /Original scale: the interaction is also found on the original scale \(P.(=.\d|<.0\.001\))/);
});

test('refusals: an empty cell gives the engine\'s own refusal on the page; the engine record is checked by plannedAs', async () => {
  const empty = Object.assign({}, CELLS); delete empty['High-fat|KO'];
  const b = H.build({ cols: sheetCols(empty), labels: LABELS, chosen: { id: 'twoway', factors: 'two' }, options: {} });
  const ctx = context(), r = await ctx.TallyEngineAdapter.run(A, b);
  assert.equal(r.primary.result.ok, false); assert.equal(r.primary.result.reason, 'empty_cell');
  const good = await page(sheetCols()), F = Reg.of('twoway');
  assert.equal(F.plannedAs({ alpha: 0.05 }, good.r.primary.result), true);
  assert.equal(F.plannedAs({ alpha: 0.01 }, good.r.primary.result), false);
  assert.equal(F.plannedAs({ alpha: 0.05 }, { ok: true, test: { alpha: 0.05, type: 3 } }), false);
  assert.equal(F.plannedAs({ alpha: 0.05 }, null), false);
  /* the adapter refuses what is not two factors, before the engine */
  assert.equal((await ctx.TallyEngineAdapter.run(A, { ok: true, id: 'twoway', input: { response: [1, 2], factor: ['a', 'a'], by: ['x', 'y'] }, options: {}, unit: { n: 2, rows: 2 } })).reason, 'a_factor_has_one_level');
});

test('text from the file reaches the page as text: a level named like markup is shown as it is and never as markup', async () => {
  const evil = '<img src=x onerror=alert(1)>';
  const o = sheetCols(CELLS, { WT: evil, KO: 'Knock&out' }), h = await page(o);
  const w = walk(h.all);
  assert.ok(w.text.some(t => t.includes(evil)), 'the name is on the page as text');
  for (const s of w.svg.filter(x => x.includes('viewBox'))) { assert.ok(!s.includes('<img'), 'no markup from the file in the figure'); assert.ok(s.includes('&lt;img src=x onerror=alert(1)&gt;')); assert.ok(s.includes('Knock&amp;out')); }
  /* no node carries the name in an attribute other than text (a string child is a text node: el writes it as text) */
  const attrs = find(h.all, () => true).flatMap(n => Object.entries(n.attrs).filter(([k]) => k !== 'text' && k !== 'svg').map(([, v]) => String(v)));
  assert.ok(!attrs.some(v => v.includes('onerror')));
});

test('the report: the same sentence, the tables, the checks and the Figure 1 caption, in words of the family', async () => {
  const h = await page(sheetCols()), W = h.ctx.TallyReportWriter;
  const plan = { title: 'Diet, genotype and liver triglyceride', species: 'mouse', unit: { one: 'mouse', many: 'mice' }, housing: 'alone', kept: 'housed', factor: { one: 'diet', many: 'diets' },
    measures: [{ key: 'm3', name: 'Liver triglyceride', unit: 'mg/g', decimals: 1 }], primary: 'm3' };
  const data = { entered: 20, ids: 'M1 to M20', measured: ['Liver triglyceride'], leftOut: [], software: { tally: '1' }, table: null };
  const rep = W.report(plan, { m3: h.r }, data), si = W.si(plan, { m3: h.r }, data), t = W.text(rep), s = W.text(si);
  assert.ok(t.includes('The effect of diet on liver triglyceride depended on genotype (diet × genotype interaction: F(1, 16) = 48.9, P < 0.001).'));
  assert.ok(t.includes('liver triglyceride was higher in the High-fat group than in the Chow group (mean difference, High-fat minus Chow: 12.7 mg/g, 95% CI 10.8 to 14.5 mg/g; t(16) = 14.68, Holm-adjusted P < 0.001)'), t);
  assert.match(t, /Wild type \| Chow \| 5 \| 8\.8 \(7\.5 to 10\.1\)/); assert.match(t, /Diet × Genotype \| 1 \| 48\.90 \| < 0\.001/);
  assert.match(t, /5 in each of 4 combinations of diet and genotype: Wild type \(Chow\), Wild type \(High-fat\), Knockout \(Chow\) and Knockout \(High-fat\)\./);
  assert.match(t, /Figure 1\.\nLiver triglyceride of mice by diet and genotype \(n = 5 mice per combination\)\. Dots are single mice; brackets beside the dots: mean and 95% CI\./);
  assert.match(s, /Test: Groups were compared with a two-way ANOVA of diet, genotype and their interaction \(Type III sums of squares\)\. Each level of diet was compared with the first/);
  assert.match(s, /Normality: not run: with 16 residual degrees of freedom/); assert.match(s, /Group sizes: equal, 5 mice in each\./);
  assert.match(s, /Partial ω²: Diet 0\.90 \(95% CI 0\.79 to 0\.95\)/);
  assert.ok(!/normality confirmed|same conclusion/i.test(t + s)); assert.ok(!/Welch/.test(t + s));
  /* a test the family words is "worded"; the ARRIVE rows are filled without a one-factor result */
  assert.equal(W.worded('twoway'), true);
  assert.doesNotThrow(() => W.arriveState(plan, { m3: h.r }, data));
});

test('the report does not call the spread alike when no group gives a spread, and says when no comparison was made', async () => {
  const one = Object.fromEntries(Object.entries(CELLS).map(([k, v]) => [k, v.slice(0, 1)]));
  const h = await page(sheetCols(CELLS)), W = h.ctx.TallyReportWriter;
  const r = JSON.parse(JSON.stringify(h.r));
  r.primary.result.cells.forEach(c => { c.sd = NaN; }); r.primary.result.effect.contrasts = [];
  const plan = { title: 'T', species: 'mouse', unit: { one: 'mouse', many: 'mice' }, housing: 'alone', kept: 'housed', factor: { one: 'diet', many: 'diets' }, measures: [{ key: 'm3', name: 'Liver triglyceride', unit: 'mg/g', decimals: 1 }], primary: 'm3' };
  const s = W.text(W.si(plan, { m3: r }, { entered: 20, measured: [], leftOut: [], software: {}, table: null }));
  assert.match(s, /was not assessed/); assert.ok(!/similar across groups/.test(s));
  assert.match(s, /No comparison was made/); assert.ok(!/Only one comparison/.test(s));
  void one;
});

test('with enough values the normality check is run and says what it found', async () => {
  const big = Object.fromEntries(Object.entries(CELLS).map(([k, v]) => [k, v.concat(v.map(x => x + 0.3), v.slice(0, 1))]));
  const h = await page(sheetCols(big)), li = find(h.all, n => n.tag === 'li').map(textOf)[0];
  assert.match(li, /^Normality of the residuals: (consistent with a normal distribution|not consistent with a normal distribution) \(Shapiro-Wilk W.=.0\.\d\d, P.[=<]/);
});

/* results-r-1 (29 Nov 2026): N12, a measure named as an abbreviation keeps its case in the sentence; N9, a real minus sign in the details' pair rows */
test('the measure name keeps its case in the sentence (TG, not tg), and the details write negative numbers with −', async () => {
  const h = await page(sheetCols(CELLS, GN, 'TG (mg/g)'), 'twoway', { measure: 'TG' });
  const s = sentence(h);
  assert.match(s, /In the wild type group, TG was higher in the High-fat group/);
  assert.doesNotMatch(s, /\btg\b/);
  assert.match(sentence(await page(sheetCols())), /liver triglyceride was higher in the High-fat group/);
  const flip = {}; for (const [k, v] of Object.entries(CELLS)) flip[k.replace(/^(Chow|High-fat)/, m => (m === 'Chow' ? 'High-fat' : 'Chow'))] = v;
  const all = textOf((await page(sheetCols(flip))).all);
  assert.match(all, /−\d/);
  assert.doesNotMatch(all, /(^|[\s(;,])-\d/);
});
