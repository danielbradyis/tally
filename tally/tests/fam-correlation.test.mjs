// The correlation result family (job fam-correlation, 29 Nov 2026; source/web/families/correlation.js): Pearson's and Spearman's
// correlation on the Result page and in All the details, the pages before the run, the refusals, and text from a file reaching the
// page as text. The sentences are those of the approved mockups (docs/mockups/result-families-2026-11-29/4-correlation-pearson.html
// and 4b-correlation-spearman.html) for the small data set below (14 mice, body weight and fasting glucose).
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import vm from 'node:vm';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, reportContext, WEB } from './result-registry-render.mjs';

const require = createRequire(import.meta.url), H = require(path.join(WEB, 'handover.js'));
const plain = v => JSON.parse(JSON.stringify(v));
const NB = ' ';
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

test('Pearson: the Result page says the whole sentence naming the test, the table, the checks and the figure', async () => {
  const ctx = page(), p = await result(ctx, 'pearson'), root = draw(ctx, p), all = flat(root);
  const [para] = find(root, 'div', 'rtext')[0].kids;
  assert.equal(texts(para).join(''), `Higher body weight went with higher fasting glucose (r${NB}=${NB}0.94, 95%${NB}CI 0.81 to 0.98, P${NB}<${NB}0.001).`);
  /* plain words (6 Dec 2026): t and its df moved to All the details */
  assert.match(flat(find(root, 'details', 'alld')[0]), /t\(12\) = 9\.33/);
  /* the table: units in the header row, mean and SD */
  const [tab] = find(root, 'table', 'rtab');
  assert.deepEqual(find(tab, 'tr').map(r => texts(r)), [['', 'Body weight (g)', 'Fasting glucose (mmol/L)'], ['Mean', '30.1', '8.8'], ['SD', '4.0', '1.5']].map(r => r.map(String)));
  /* the checks state their conclusion; normality in the usual words */
  assert.match(all, /Normality around the line:\s+not judged: with 14 pairs it cannot be told from a normal distribution; at least 16 are needed/);   /* the engine judges the line's residuals from 16 pairs */
  assert.match(all, new RegExp(`Spearman correlation, planned second:\\s+\\u03c1${NB}=${NB}0\\.95 \\(95%${NB}CI 0\\.80 to 0\\.99\\), P${NB}<${NB}0\\.001; body weight and fasting glucose were positively correlated\\.`));
  assert.doesNotMatch(all, /confirmed|same conclusion/i);
  /* the figure: a scatter of the 14 pairs, the legend with n */
  const fig = find(root, 'figure', 'rfig')[0], svg = find(fig, 'div', 'svgbox')[0].attrs.svg;
  assert.match(svg, /"graph":"relate"/); assert.equal(JSON.parse(svg.replace(/^<svg>|<\/svg>$/g, ''))[1].points.length, 14);
  assert.match(flat(fig), /Figure 1\.\s+Fasting glucose \(mmol\/L\) against body weight \(g\) \(n = 14 mice\)\. Each dot is one mouse\./);
});

test('Spearman: the sentence, the median, tied values and no Q-Q plot', async () => {
  const ctx = page(), p = await result(ctx, 'spearman'), root = draw(ctx, p), all = flat(root);
  assert.equal(texts(find(root, 'div', 'rtext')[0].kids[0]).join(''), `Higher body weight went with higher fasting glucose (ρ${NB}=${NB}0.95, 95%${NB}CI 0.80 to 0.99, P${NB}<${NB}0.001).`);
  assert.match(flat(find(root, 'details', 'alld')[0]), /S = 24[\s\S]*exact/);
  assert.deepEqual(find(find(root, 'table', 'rtab')[0], 'tr').map(r => texts(r)), [['', 'Body weight (g)', 'Fasting glucose (mmol/L)'], ['Median', '30.1', '8.8']]);
  assert.match(all, /Tied values:\s+none; P is exact/);
  assert.doesNotMatch(all, /Normality around the line/);
});

test('a negative and a clearly unrelated pair of columns are worded as such', async () => {
  const ctx = page(), neg = draw(ctx, await result(ctx, 'pearson', cols('Dose (mg)', 'Weight (g)', X, Y.map(v => 20 - v))));
  assert.match(flat(neg), new RegExp(`^.*Higher dose went with lower weight \\(r${NB}=${NB}\\u22120\\.94`));
  const un = [3, 9, 4, 8, 5, 7, 6, 2, 8, 3, 7, 4, 9, 5], flatP = draw(ctx, await result(ctx, 'pearson', cols('A (g)', 'B (g)', X, un)));
  assert.match(flat(flatP), /A and B were not significantly correlated \(r[\s\u00a0]=[\s\u00a0]0\.03/);
});

test('All the details: the data and the test, a Q-Q plot only where a normality check applies', async () => {
  for (const id of ['pearson', 'spearman']) {
    const ctx = page(), root = draw(ctx, await result(ctx, id)), alld = find(root, 'details', 'alld')[0], all = flat(alld);
    assert.match(all, /Analysed 14 pairs/); assert.match(all, /Entered 14 mice/);
    assert.match(all, id === 'pearson' ? /Test Pearson correlation, two-sided Statistic t\(12\) = 9\.33 P value 7\.5 \u00d7 10\u207b\u2077/ : /Test Spearman rank correlation, two-sided Statistic S = 24 P value 1\.6 \u00d7 10\u207b\u2076 P value method exact/);
    assert.match(all, id === 'pearson' ? /Pearson r 0\.938, 95%.CI 0\.81 to 0\.98 r squared 0\.879/ : /Spearman rho 0\.947, 95%.CI 0\.80 to 0\.99/);
    const qq = find(alld, 'figure', 'rfig').map(f => find(f, 'div', 'svgbox')[0].attrs.svg).filter(s => /"graph":"qq"/.test(s));
    assert.equal(qq.length, id === 'pearson' ? 1 : 0, id);
    if (id === 'pearson') { assert.match(all, /Normality around the line/); assert.equal(JSON.parse(qq[0].replace(/^<svg>|<\/svg>$/g, ''))[1].influence.rows.length, 14); }
  }
});

test('refusals: a wrong number of columns, unequal columns, too few pairs and no spread are said in words, nothing is run in their place', async () => {
  const R = require(path.join(WEB, 'families', 'registry.js')), F = R.of('pearson'), A = await load(), Ad = require(path.join(WEB, 'engine-adapter.js'));
  const v = n => ({ name: 'v' + n, values: [1, 2, 3, 4] });
  assert.deepEqual([F.fits('pearson', [v(1)]), F.fits('pearson', [v(1), v(2), v(3)]), F.fits('spearman', [v(1), { name: 'b', values: [1, 2] }]), F.fits('pearson', [v(1), v(2)]), F.fits('pearson', 'x')],
    ['test_needs_two_variables', 'test_needs_two_variables', 'unaligned_pairs', null, 'test_not_in_adapter']);
  assert.deepEqual(await Ad.run(A, { ok: true, id: 'pearson', input: [v(1)] }), { ok: false, reason: 'test_needs_two_variables' });
  const two = (a, b) => [{ name: 'a', values: a }, { name: 'b', values: b }];
  for (const [a, b, why] of [[[1, 2], [3, 4], 'fewer_than_3_pairs'], [[1, 1, 1, 1], [1, 2, 3, 4], 'a_group_has_no_spread']]) {
    const r = await Ad.run(A, { ok: true, id: 'pearson', input: two(a, b), unit: { n: a.length, rows: a.length } });
    assert.equal(r.primary.result.ok, false); assert.equal(r.primary.result.reason, why);
    const ctx = page(), p = { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, runs: [], result: { ok: true, data: { order: [] }, primary: plain(r.primary) } };
    /* the refusal is read out, then the way back to the list (refusals are never dead ends, review 1 of job stats-g3-s5) */
    assert.deepEqual(texts(draw(ctx, p)).slice(-2), [({ fewer_than_3_pairs: 'No test was run: this test needs at least 3 complete pairs.', a_group_has_no_spread: 'No test was run: every value in a group is the same, so there is no spread to work from.' })[why], 'Choose another test']);
  }
});

test('names, notes and file text reach the page as text, never as HTML', async () => {
  const evil = '<img src=x onerror=alert(1)>', ctx = page(), p = await result(ctx, 'pearson', cols(evil + ' (g)', '<b>y</b> (mmol/L)'));
  const root = draw(ctx, p), seen = [];
  (function w(n) { if (!n || typeof n !== 'object') return; if (n.attrs) for (const k of Object.keys(n.attrs)) if (k === 'html' || k === 'innerHTML' || /^on/.test(k) && n.attrs[k] !== 'fn') seen.push(k); for (const k of n.kids || []) w(k); })(root);
  assert.deepEqual(seen, [], 'only text, no html, no handlers other than functions');
  assert.ok(flat(root).includes(evil + ' (g)'), 'the name is shown as typed');
  /* the only markup is the drawn figure's svg, from the figure code */
  assert.deepEqual(find(root, 'div', 'svgbox').length > 0, true);
  const src = fs.readFileSync(path.join(WEB, 'families', 'correlation.js'), 'utf8');
  assert.doesNotMatch(src.replace(/^\s*\/\/.*$/gm, ''), /innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
});

test('the pages before the run: the card, the data table and the conditions of the chosen test, from the datasheet', async () => {
  const ctx = page(), cs = cols(), t = { rows: 14, cols: cs.map(c => ({ name: c.name, cells: c.cells })), meta: {} };
  ctx.TallyApp.table = () => t;
  ctx.TallySheet = { mark: () => null, header: (tt, j) => { const n = tt.cols[j].name, m = /\(([^)]*)\)/.exec(n); return [n.replace(/\s*\([^)]*\)/, ''), '', '', m ? m[1] : '']; }, decimals: () => 1 };
  ctx.TallyHandover = Object.assign({}, H, { forSheet: () => labels });
  const an = { id: 'pearson', canRun: true, k: 0, test: 'Pearson correlation, two-sided', alpha: 0.05, pairs: 1, control: '', robustness: ['spearman'], lines: [] };
  ctx.TallyPlan.analysis = () => an; ctx.TallyPlan.groupsOf = () => [];
  const p = { id: 'p', title: 'T', plan: { answers: { flow: { rows: {}, choice: { id: 'pearson' } } }, sealed: null }, runs: [], result: null };
  {
    const root = draw(ctx, p), all = flat(root);
    assert.match(all, /What would you like to do\? Your data Columns Pairs Values Left out or died Body weight \(g\), Fasting glucose \(mmol\/L\) 14 Numbers None Relate two measurements/);
    assert.match(all, /Pearson's correlation Matches your plan|Pearson's correlation Tally's choice/);
    assert.doesNotMatch(all, /Compare groups|Groups/);
  }
});

test('the Report page writes a correlation (job report-fix-2; it said "no wording yet") and is not asked for a group column', async () => {
  const ctx = reportContext(WEB), cs = cols(), t = { rows: 14, cols: cs.map(c => ({ name: c.name, cells: c.cells })), meta: { cols: cs.map(() => ({})), marks: {} } };
  ctx.TallyHandover = Object.assign({}, ctx.TallyHandover, { forSheet: () => labels });
  for (const id of ['pearson', 'spearman']) {
    const p = { id: 'p', name: 'T', title: 'T', plan: { answers: {}, sealed: null }, result: { ok: true, planned: { id }, primary: { test: id, result: { ok: true } } } };
    const r = ctx.TallyReport.inputs(t, p, ctx.TallySheet);
    assert.equal(r.reason, undefined, String(r.reason));
    assert.equal(r.runs.length, 1); assert.equal(r.runs[0].run.id, id); assert.equal(r.test.id, id);
  }
  /* and a test of groups is not touched: it still asks for a group column when there is none */
  const g = ctx.TallyReport.inputs(t, { id: 'p', name: 'T', plan: { answers: {}, sealed: null }, result: { ok: true, primary: { test: 'welch', result: { ok: true } } } }, ctx.TallySheet);
  assert.equal(g.reason, 'Mark a group column and a measurement column in the datasheet.');
});

test('with 16 or more pairs the normality check is worded in the usual way', async () => {
  const xs = [...X, 37.5, 38.2], ys = [...Y, 12.3, 12.1], ctx = page(), all = flat(draw(ctx, await result(ctx, 'pearson', cols('Body weight (g)', 'Fasting glucose (mmol/L)', xs, ys))));
  assert.match(all, new RegExp(`Normality around the line:\\s+(consistent with a normal distribution|evidence that it departs from a normal distribution) \\(Shapiro-Wilk W${NB}=${NB}0\\.\\d\\d, P${NB}=${NB}0\\.\\d\\d\\)\\.`));
  assert.doesNotMatch(all, /confirmed/i);
});
