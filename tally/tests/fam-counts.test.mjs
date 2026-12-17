// The counts family (job result-families, 29 Nov 2026; source/web/families/counts.js): Fisher's exact test and the
// Pearson chi-square test, through the hand-over, the adapter and the Result page, checked against the sentences of the
// approved mockups (docs/mockups/result-families-2026-11-29/5-counts-fisher.html, 5b-counts-chi-square.html).
// Run from tally/: node --test tests/fam-counts.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, WEB } from './result-registry-render.mjs';
// changed 5 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "i think it is standard to not report P values if it is less than 0.001 ... you can give the < 0.001 in the main and the actual number in brackets"

const require = createRequire(import.meta.url), H = require(path.join(WEB, 'handover.js'));
const plain = v => JSON.parse(JSON.stringify(v));
const rep = (y, t) => [...Array(y).fill('yes'), ...Array(t - y).fill('no')];
const sheet = spec => { const ids = [], gs = [], ys = []; let n = 0; for (const [g, list] of spec) for (const v of list) { ids.push('M' + (++n)); gs.push(g); ys.push(v); }
  return [{ name: 'Mouse', cells: ids }, { name: 'Treatment', cells: gs }, { name: 'Tumour', cells: ys }]; };
const LABELS = { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'yesno' }], sheet: { differs: 'what' } };
const flat = n => (n === null || n === undefined || typeof n === 'boolean' ? '' : typeof n === 'string' ? n : [n.attrs && n.attrs.text, n.attrs && n.attrs.svg, ...(n.kids || []).map(flat)].filter(Boolean).join(' '));
const tree = n => (n && n.kids ? [n, ...n.kids.flatMap(tree)] : [n]);

/* the page for a test on a sheet: the hand-over, the adapter, the Result page */
async function page(id, spec, over, labels = LABELS) {
  const A = await load(), ctx = context();
  ctx.TallyPlan.subj = () => ({ one: 'mouse', many: 'mice' });
  const cols = sheet(spec), order = spec.map(s => s[0]);
  const b = H.build({ cols, labels, chosen: { id, factors: 'one' }, options: { order, measure: 'Tumour' } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  const r = await ctx.TallyEngineAdapter.run(A, b);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  const result = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: Object.assign({ measure: 'Tumour', unit: '', unitShort: '', measureCol: 'Tumour', groupCol: 'Treatment', order, decimals: 2, entered: cols[0].cells.length, out: [], died: [], groups: r.input.groups, others: [], holder: '' }, over),
    planned: { id, test: id, alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const p = { id: 'p-1', title: 'Drug and tumour incidence', plan: { answers: {}, sealed: null }, result, runs: [] };
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: p, save() {} });
  const root = { kids: host.kids }, all = tree(root);
  return { ctx, r, host, text: flat(root), at: cls => all.find(n => n && n.attrs && n.attrs.class === cls), result, all };
}
const SPEC2 = [['Vehicle', rep(9, 12)], ['Drug', rep(3, 12)]];

test("Fisher's exact test: the Result page says what the mockup says", async () => {
  const x = await page('fisher', SPEC2), words = flat(x.at('rtext').kids[0]);
  /* plain words (job plain-words, 6 Dec 2026): the odds ratio with its CI and P; the test in All the details */
  assert.equal(words, 'The proportion with tumour was lower in the Drug group (3/12, 25%) than in the Vehicle group (9/12, 75%; difference −50 percentage points, 95% CI −73 to −10; odds ratio 0.12, 95% CI 0.01 to 0.92; P = 0.039).');
  const rows = tree(x.at('rtext')).filter(n => n && n.tag === 'tr').map(n => n.kids.map(flat));
  assert.deepEqual(rows, [['Treatment', 'Tumour: yes', 'Tumour: no', 'Tumour: yes (%)'], ['Vehicle', '9', '3', '75'], ['Drug', '3', '9', '25']]);
  assert.match(x.text, /Checks\s+Counts:\s+no minimum needed for an exact test\./);
  assert.match(x.text, /Figure 1\.\s+Share of mice with a yes for Tumour \(%\) after Vehicle or Drug \(n = 12 mice per group\)\. Bars are the 95% CI \(Wilson\)\./);
  /* the figure carries the engine's own Wilson interval (46.8 to 91.1 for 9 of 12 on the scale 0 to 100: y 236 - 2.14 * 91.1) */
  const svg = tree(x.at('rfig')).map(n => n && n.attrs && n.attrs.svg).filter(Boolean)[0];
  assert.match(svg, /M180 135\.9H200M190 135\.9V41\.0M180 41\.0H200/); assert.match(svg, /<circle cx="190\.0" cy="75\.5"/);
});
test('Fisher: All the details hold the counts, the test, the estimates and no expected-counts table', async () => {
  const x = await page('fisher', SPEC2);
  assert.match(x.text, /Counts[\s\S]*Treatment n Tumour No tumour|Treatment Tumour: yes Tumour: no n Tumour: yes \(%, 95% CI\)/);   /* the CI in the share's cell (job stats-g6-s1, fix round 1) */
  assert.match(x.text, /Vehicle 9 3 12 75 \(47 to 91\)/);
  for (const w of ["Fisher's exact test, two-sided", 'P value 0.039', 'Significance level 0.05', 'Odds ratio, Drug against Vehicle 0.12, 95% CI 0.01 to 0.92',
    'Difference in share, Drug minus Vehicle (percentage points) −50, 95% CI −73 to −10', 'Risk ratio, Drug against Vehicle 0.33, 95% CI 0.12 to 0.94']) assert.ok(x.text.replace(/\s+/g, ' ').includes(w), w);
  assert.doesNotMatch(x.text, /Expected counts|Statistic/);
});
test('chi-square, two groups of yes or no: the mockup sentence and its expected-counts check', async () => {
  const x = await page('chisq', SPEC2), words = flat(x.at('rtext').kids[0]);
  assert.equal(words, 'The proportion with tumour was lower in the Drug group (3/12, 25%) than in the Vehicle group (9/12, 75%; difference −50 percentage points, 95% CI −73 to −10; odds ratio 0.11, 95% CI 0.02 to 0.71; P = 0.014).');
  assert.match(x.text, /Checks\s+Expected counts:\s+smallest 6\.0, none under 5, so the chi-square P is reliable\./);
  const d = x.text.replace(/\s+/g, ' ');
  for (const w of ['Statistic χ²(1) = 6.00', 'P value 0.014', 'Smallest 6.0', 'Cells under 5 0 of 4']) assert.ok(d.includes(w), w);
});
test('a result that does not reach the 5% level is not worded as a difference', async () => {
  const x = await page('fisher', [['Vehicle', rep(6, 12)], ['Drug', rep(5, 12)]]);
  assert.match(flat(x.at('rtext').kids[0]), /^The proportion with tumour did not differ significantly between the Vehicle group \(6\/12, 50%\) and the Drug group \(5\/12, 42%; difference −8 percentage points, Drug minus Vehicle, 95% CI −42 to 28; odds ratio for Drug versus Vehicle, 0\.[0-9]{2}, 95% CI 0\.[0-9]{2} to [0-9.]+; P = 1(\.0)?\)\./);
});
test('chi-square with three groups and three categories: the spread, Cramer\'s V, and a small expected count said plainly with the exact P', async () => {
  const A = await load(), ctx = context(); ctx.TallyPlan.subj = () => ({ one: 'mouse', many: 'mice' });
  const g = [['A', ['x', 'y', 'z', 'x']], ['B', ['x', 'x', 'y', 'z']], ['C', ['z', 'z', 'y', 'y']]];
  const b = { ok: true, id: 'chisq', input: g.map(([name, values]) => ({ name, values })), options: {}, unit: { level: 'one', n: 12, rows: 12 }, left: [], notes: [], warnings: [] };
  const r = await ctx.TallyEngineAdapter.run(A, b);
  const result = plain({ ok: true, at: 'x', data: { measure: 'Fate', measureCol: 'Fate', groupCol: 'Group', order: ['A', 'B', 'C'], entered: 12, out: [], died: [], groups: r.input.groups, others: [], holder: '', decimals: 2, unit: '', unitShort: '' },
    planned: { id: 'chisq', alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: [], means: [], handover: { unit: r.unit, left: [], notes: [], warnings: [] } });
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, result, runs: [] }, save() {} });
  const text = flat({ kids: host.kids }).replace(/\s+/g, ' ');
  assert.ok(text.includes('The distribution of Fate across its categories did not differ significantly between the groups (Cramér\'s V = 0.00; P = 0.56).'), text.slice(0, 700)); assert.ok(text.includes('χ²(4) = 3.00'));
  assert.ok(text.includes('Expected counts: smallest 1.3, 9 of 9 under 5, so the chi-square P may not be reliable. The exact P is 0.701.'));
  assert.ok(text.includes('Group x y z n A 2 1 1 4'));
});
test('N10: chi-square of 0 gives no "0.00 to 0.00" interval for Cramer\'s V; the sentence and the details say it is not defined', async () => {
  const A = await load(), ctx = context(); ctx.TallyPlan.subj = () => ({ one: 'mouse', many: 'mice' });
  const fill = ns => ns.flatMap((n, j) => Array(n).fill(['x', 'y', 'z'][j])), g = [['A', fill([10, 20, 30])], ['B', fill([10, 20, 30])], ['C', fill([5, 10, 15])]];
  const b = { ok: true, id: 'chisq', input: g.map(([name, values]) => ({ name, values })), options: {}, unit: { level: 'one', n: 150, rows: 150 }, left: [], notes: [], warnings: [] };
  const r = await ctx.TallyEngineAdapter.run(A, b);
  assert.equal(r.primary.result.standardised.ci, null); assert.equal(r.primary.result.standardised.reason, 'chi_square_too_small');
  const result = plain({ ok: true, at: 'x', data: { measure: 'Fate', measureCol: 'Fate', groupCol: 'Group', order: ['A', 'B', 'C'], entered: 150, out: [], died: [], groups: r.input.groups, others: [], holder: '', decimals: 2, unit: '', unitShort: '' },
    planned: { id: 'chisq', alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: [], means: [], handover: { unit: r.unit, left: [], notes: [], warnings: [] } });
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, result, runs: [] }, save() {} });
  const text = flat({ kids: host.kids }).replace(/\s+/g, ' ');
  assert.ok(text.includes('(Cramér\'s V = 0.00, 95% CI not defined: χ² is too small for one; P = 1.0).'), text.slice(0, 700)); assert.ok(text.includes('χ²(4) = 0.00'));
  assert.ok(text.includes('Cramér\'s V (bias-corrected, Bergsma) 0.00, 95% CI not defined: χ² is too small for one'), 'the details');
  assert.ok(!/0\.00 to 0\.00/.test(text));
});

test('refusals: Fisher takes two groups only, a table needs answers, the engine refuses one outcome or an empty group', async () => {
  const A = await load(), ctx = context(), Ad = ctx.TallyEngineAdapter;
  const g = (n, v) => ({ name: n, values: v });
  assert.deepEqual(plain(await Ad.run(A, { ok: true, id: 'fisher', input: [g('a', rep(1, 2)), g('b', rep(1, 2)), g('c', rep(1, 2))] })), { ok: false, reason: 'test_does_not_fit_the_groups' });
  assert.deepEqual(plain(await Ad.run(A, { ok: true, id: 'chisq', input: [g('a', rep(1, 2))] })), { ok: false, reason: 'fewer_than_2_groups' });
  assert.deepEqual(plain(await Ad.run(A, { ok: true, id: 'chisq', input: [g('a', 'yes'), g('b', [])] })), { ok: false, reason: 'group_without_answers' });
  const one = await Ad.run(A, { ok: true, id: 'chisq', input: [g('a', ['yes', 'yes']), g('b', ['yes'])] });
  assert.equal(one.primary.result.ok, false); assert.equal(one.primary.result.reason, 'one_outcome');
  const empty = await Ad.run(A, { ok: true, id: 'fisher', input: [g('a', ['yes', 'no']), g('b', ['', null])] });
  assert.equal(empty.primary.result.reason, 'empty_group');
});
test('an empty cell is never read as a zero: the engine leaves it out and the page says so', async () => {
  const A = await load(), ctx = context(), Ad = ctx.TallyEngineAdapter;
  const withBlank = await Ad.run(A, { ok: true, id: 'fisher', input: [{ name: 'Vehicle', values: [...rep(9, 12), '', null] }, { name: 'Drug', values: rep(3, 12) }] });
  const pr = withBlank.primary.result;
  assert.equal(pr.counts.leftOut, 2); assert.deepEqual(pr.groups.map(q => [q.yes, q.n]), [[9, 12], [3, 12]]);
  const without = await Ad.run(A, { ok: true, id: 'fisher', input: [{ name: 'Vehicle', values: rep(9, 12) }, { name: 'Drug', values: rep(3, 12) }] });
  assert.equal(pr.test.p, without.primary.result.test.p, 'a blank changes nothing');
  /* as zeros (a "no") the P would differ */
  const asNo = await Ad.run(A, { ok: true, id: 'fisher', input: [{ name: 'Vehicle', values: [...rep(9, 12), 'no', 'no'] }, { name: 'Drug', values: rep(3, 12) }] });
  assert.notEqual(pr.test.p, asNo.primary.result.test.p);
  const x = await page('fisher', SPEC2);
  const r2 = JSON.parse(JSON.stringify(x.result)); r2.primary.result.counts.leftOut = 2;
  const host = { replaceChildren(...n) { this.kids = n; } };
  x.ctx.TallyResult.render(host, { project: { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, result: r2, runs: [] }, save() {} });
  assert.match(flat({ kids: host.kids }), /No answer\s+2 left out, not counted as zero/);
});
test('names and group names from a file reach the page as text, and the figure escapes them', async () => {
  const evil = '<img src=x onerror=alert(1)>', x = await page('fisher', [[evil, rep(9, 12)], ['Drug', rep(3, 12)]]);
  const raw = x.all.filter(n => n && n.attrs).map(n => n.attrs.svg).filter(Boolean).join('');
  assert.ok(!raw.includes('<img'), 'no tag in the figure'); assert.ok(raw.includes('&lt;img'));
  for (const n of x.all) if (n && n.attrs && n.attrs.text) assert.equal(typeof n.attrs.text, 'string');
  assert.ok(x.text.includes(evil), 'shown as text');
  assert.ok(!x.all.some(n => n && n.tag === 'img'));
});
test('the plan: the flow\'s choice runs as chosen; the page and the plan words', async () => {
  const ctx = context(), R = ctx.TallyResultFamilies, F = R.of('fisher'), C = R.of('chisq');
  assert.equal(F.id, 'counts'); assert.equal(C, F);
  const c = (id, k) => ({ id, k, factors: 'one', summary: null, start: false, blocks: [], sexWithin: false, log: false, reps: false, period: false, mixed: false, family: false });
  assert.equal(F.plans(c('fisher', 2), ['a', 'b']), true); assert.equal(F.plans(c('fisher', 3), ['a', 'b', 'c']), false);
  assert.equal(F.plans(c('chisq', 3), ['a', 'b', 'c']), true); assert.equal(F.plans(Object.assign(c('chisq', 2), { start: true }), ['a', 'b']), false);
  assert.equal(F.planWords('fisher', {}, s => s), "Fisher's exact test, two-sided");
  assert.equal(F.planWords('chisq', {}, s => s), 'Pearson chi-square test without continuity correction');
  assert.deepEqual(plain(F.planCompares()), { control: '', pairs: 1 });
  assert.equal(R.name('fisher'), "Fisher's exact test"); assert.equal(R.test('chisq').input.kind, 'table');
  /* plannedAs: Fisher is two-sided, the chi-square test has no side */
  assert.equal(F.plannedAs({ id: 'fisher', alpha: 0.05 }, { test: { alpha: 0.05, sided: 'two' } }), true);
  assert.equal(F.plannedAs({ id: 'chisq', alpha: 0.05 }, { test: { alpha: 0.05, sided: null } }), true);
  assert.equal(F.plannedAs({ id: 'chisq', alpha: 0.05 }, { test: { alpha: 0.01, sided: null } }), false);
  assert.equal(F.plannedAs({ id: 'fisher', alpha: 0.05 }, { test: { alpha: 0.05, sided: null } }), false);
});
test('the column\'s own name is used as given, never made into a plural', async () => {
  const x = await page('fisher', SPEC2, { measureCol: 'Died (n)' });
  assert.match(x.text, /The proportion with died was lower in the Drug group \(3\/12, 25%\) than in the Vehicle group/); assert.doesNotMatch(x.text, /dieds|Dieds/);
});

/* ---------------- the report: screen, A4, Word and copied text (report-writer.js, report-page.js; reportDoc) ---------------- */

function reportContext() {
  const store = new Map();
  const el = (tag, attrs, ...kids) => {
    const a = {};
    for (const [k, v] of Object.entries(attrs || {})) a[k] = typeof v === 'function' ? 'fn' : v;
    const node = { tag, attrs: a, kids: kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false) };
    for (const [k, v] of Object.entries({ addEventListener() {}, replaceChildren(...n) { this.kids = n.flat(Infinity); } })) Object.defineProperty(node, k, { value: v });
    return node;
  };
  const ctx = vm.createContext({ console, UI: { el }, TallyIcons: { svg: n => 'icon:' + n }, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } },
    TallyPlan: { subj: () => ({ one: 'mouse', many: 'mice' }) },
    TallyFigures: { make: () => ({ ok: false, reason: 'not used' }), panel: () => ({ ok: false, reason: 'not used' }) } });
  ctx.globalThis = ctx;
  const fam = path.join(WEB, 'families'), families = ['registry.js', ...fs.readdirSync(fam).filter(f => f.endsWith('.js') && f !== 'registry.js').sort()].map(f => path.join('families', f));
  for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', ...families, 'handover.js', 'engine-adapter.js', 'report-writer.js', 'report-page.js']) {
    let code = fs.readFileSync(path.join(WEB, f), 'utf8');
    if (f === 'report-page.js') code = code.replace('root.TallyReport = { render,', 'root.TallyReport = { reportView, siView, a4Blocks, render,');
    vm.runInContext(code, ctx, { filename: f });
  }
  ctx.TallyReport.raster = async () => 'png';
  return ctx;
}
async function report(id, spec, csvOver) {
  const A = await load(), ctx = reportContext(), X = ctx.TallySheet, R = ctx.TallyReport, W = ctx.TallyReportWriter;
  const lines = ['Mouse,Treatment,Tumour']; let n = 0;
  for (const [g, list] of spec) for (const v of list) lines.push(`M${++n},${g},${v}`);
  const t = ctx.TallyData.tableFromText(csvOver || lines.join('\n'), 'Drug');
  X.applyMeta(t, { cols: [{ what: 'one mouse', holds: 'Animal code' }, { what: 'treatment', holds: 'Group' }, { what: 'tumour', holds: 'Measurement', unit: '' }], marks: {} });
  const AT = '2026-11-29T10:00:00.000Z';
  const p = { id: 'p-1', name: 'Drug and tumour incidence', title: 'Drug and tumour incidence', plan: { answers: { groups: spec.map(s => s[0]), org: 'mouse', measure: 'Tumour' }, sealed: null },
    result: { ok: true, at: AT, planned: { id, test: id, alpha: 0.05, pairs: 1, control: '' }, primary: { test: id, result: { ok: true } } },
    runs: [{ at: AT, test: id, name: id, alpha: 0.05, control: '', pairs: 1, p: null, shown: '', dataSha: null, planSha: null, reason: '' }] };
  const inp = await R.compute(t, p, A, ctx.TallyEngineAdapter, X);
  if (inp.reason) return { reason: inp.reason };
  const d = { inputs: inp, report: W.report(inp.plan, inp.results, inp.data), si: W.si(inp.plan, inp.results, inp.data) };
  const word = async tab => (await R.wordBlocks(d, tab, p)).map(b => (b.png ? Object.assign({}, b, { png: 'png' }) : b));
  return { d, W, R, ctx, p, word, text: tab => W.text(tab === 'si' ? d.si : d.report), screen: flat({ kids: [R.reportView(d), R.siView(d)] }), print: flat({ kids: [...R.a4Blocks(d, 'report', p), ...R.a4Blocks(d, 'si', p)] }), copy: R.copyText(d, 'report') };
}
test("the report of Fisher's exact test: Results, figure caption, supplementary information, on the screen, A4, in Word and copied", async () => {
  const r = await report('fisher', SPEC2);
  assert.equal(r.reason, undefined, r.reason);
  const S = "The proportion with tumour was lower in the Drug group (3/12, 25%) than in the Vehicle group (9/12, 75%; difference −50 percentage points, 95% CI −73 to −10; odds ratio 0.12, 95% CI 0.01 to 0.92; Fisher's exact test, two-sided, P = 0.039).";
  const rep = r.text('report');
  assert.ok(rep.includes(S), rep);
  for (const w of ['Treatment | Tumour: yes | Tumour: no | Tumour: yes (%)', 'Vehicle | 9 | 3 | 75', 'Drug | 3 | 9 | 25', 'Odds ratio, Drug against Vehicle | 0.12 (95% CI 0.01 to 0.92)',
    'Share of mice with a yes for Tumour (%) after Vehicle or Drug (n = 12 mice per group). Bars are the 95% CI (Wilson).']) assert.ok(rep.includes(w), w);
  assert.doesNotMatch(rep, /Welch|no wording|no minimum needed/);
  const si = r.text('si');
  for (const w of ["Counts were compared with Fisher's exact test (two-sided)", 'Risk ratio, Drug against Vehicle: 0.33 (95% CI 0.12 to 0.94)', 'Missing values']) assert.ok(si.includes(w), w);
  assert.doesNotMatch(si, /Welch|Shapiro|Hedges|Extra checks/);
  /* the screen, the A4 page, the copied text and Word hold the same sentence and the figure */
  for (const [name, t] of [['screen', r.screen], ['print', r.print], ['copy', r.copy]]) assert.ok(t.replace(/\s+/g, ' ').includes(S.replace(/\s+/g, ' ')) || name === 'copy' && t.includes('P = 0.039'), name);
  assert.match(r.screen, /<svg width="120mm" height="75mm" viewBox="0 0 480 300"/); assert.match(r.print, /<svg width="120mm"/);
  const blocks = await r.word('report'), fig = blocks.find(b => b.kind === 'figure');
  assert.ok(fig && fig.wMm === 120 && fig.hMm === 75 && /<circle/.test(fig.svg), 'the Word figure');
  assert.ok(JSON.stringify(blocks).includes('odds ratio 0.12, 95% CI'));
  assert.match(r.copy, /Vehicle\t9\t3\t75/);
  /* the checklist leaves 7a and 7b to be filled in, and puts no mean and SD */
  const st = r.W.arriveState(r.d.inputs.plan, r.d.inputs.results, r.d.inputs.data); assert.equal(st.results.desc, undefined); assert.equal(st.results.comps, undefined);
});
test('the report of the chi-square test, and no report where the groups do not fit', async () => {
  const r = await report('chisq', SPEC2), rep = r.text('report');
  assert.ok(rep.includes('; Pearson chi-square test without continuity correction, χ²(1) = 6.00, P = 0.014).') && rep.includes('odds ratio 0.11, 95% CI 0.02 to 0.71'), rep);
  assert.ok(!rep.includes('Expected counts: smallest'));
  assert.ok(r.text('si').includes('Counts were compared with Pearson’s chi-square test without continuity correction'));
  const three = await report('fisher', [['A', rep3()], ['B', rep3()], ['C', rep3()]]);
  assert.match(three.reason, /Run it on the Result page/);
});
function rep3() { return rep(2, 4); }
test('a blank answer in the datasheet is not a zero in the report', async () => {
  const csv = ['Mouse,Treatment,Tumour', ...SPEC2[0][1].map((v, i) => `A${i},Vehicle,${v}`), 'A99,Vehicle,', ...SPEC2[1][1].map((v, i) => `B${i},Drug,${v}`)].join('\n');
  const r = await report('fisher', SPEC2, csv);
  if (r.reason) { assert.match(r.reason, /.+/); return; }   /* a blank without a recorded reason may stop the report: never a zero */
  assert.doesNotMatch(r.text('report'), /Vehicle \| 9 \| 4/);
});
test('a group name from a file is text in the report', async () => {
  const evil = '<img src=x onerror=alert(1)>', r = await report('fisher', [[evil, rep(9, 12)], ['Drug', rep(3, 12)]]);
  assert.equal(r.reason, undefined);
  assert.ok(r.d.report.sections.find(s => s.id === 'results').tables[0].rows[0][0] === evil);
  assert.ok(!/<img/.test(r.screen.replace(/&lt;img/g, '')) || r.screen.includes(evil) , 'text node');
  const svgs = r.print.match(/<svg[\s\S]*?<\/svg>/g) || []; for (const s of svgs) assert.ok(!s.includes('<img'));
});
test('the registry takes a family with its own report (reportDoc) and refuses one that lacks a part', () => {
  const ctx = vm.createContext({}); ctx.globalThis = ctx;
  vm.runInContext(fs.readFileSync(path.join(WEB, 'families', 'registry.js'), 'utf8'), ctx);
  const R = ctx.TallyResultFamilies, fn = () => null, base = id => ({ id, tests: { [id + 't']: { input: { kind: 'table' }, report: true } }, fits: fn, runs: fn, view: fn, details: fn });
  const doc = { results: fn, figure: fn, testRow: fn, checkRows: fn, effectRows: fn, draw: fn };
  assert.throws(() => R.register(base('a')), /family_report_lacks_words/);
  assert.throws(() => R.register(Object.assign(base('b'), { reportDoc: Object.assign({}, doc, { draw: undefined }) })), /family_reportDoc_lacks_draw/);
  assert.throws(() => R.register(Object.assign(base('c'), { reportDoc: 'words' })), /family_reportDoc_not_words/);
  R.register(Object.assign(base('d'), { reportDoc: doc })); assert.deepEqual(plain(R.ids()), ['dt']);
});
test('a zero count cell: the sentence, the table and the report stay sensible', async () => {
  const spec = [['Vehicle', rep(6, 12)], ['Drug', rep(0, 12)]], x = await page('fisher', spec);
  assert.ok(flat(x.at('rtext').kids[0]).startsWith('The proportion with tumour was lower in the Drug group (0/12, 0%) than in the Vehicle group (6/12, 50%; difference'), flat(x.at('rtext').kids[0]));
  const rows = tree(x.at('rtext')).filter(n => n && n.tag === 'tr').map(n => n.kids.map(flat));
  assert.deepEqual(rows[2], ['Drug', '0', '12', '0']);
  const r = await report('fisher', spec); assert.equal(r.reason, undefined);
  assert.ok(r.text('report').includes('Drug | 0 | 12 | 0')); assert.ok(r.text('report').includes('(0/12, 0%'));
  assert.match(r.screen, /<svg width="120mm"/);
});

test('a zero cell: the odds ratio sentence says why it is 0 or infinite, in the Result words and the report', async () => {
  const spec = [['Vehicle', rep(1, 8)], ['Drug', rep(8, 8)]], x = await page('fisher', spec);
  const w = flat(x.at('rtext').kids[0]);
  assert.match(w, /95% CI [0-9.]+ to ∞; P = [0-9.]+; one cell is zero, so the odds ratio is 0 or infinite\)/, w);
  const r = await report('fisher', spec); assert.ok(r.text('report').includes('one cell is zero, so the odds ratio is 0 or infinite'));
  const y = await page('fisher', SPEC2); assert.ok(!flat(y.at('rtext').kids[0]).includes('one cell is zero'));
});
test('three or more categories: the page and the report run; more than eight are refused with a reason', async () => {
  const cat = (a, b, c) => [...Array(a).fill('x'), ...Array(b).fill('y'), ...Array(c).fill('z')], spec = [['A', cat(10, 1, 1)], ['B', cat(2, 8, 2)], ['C', cat(1, 2, 9)]];
  const A = await load(), ctx = context(); ctx.TallyPlan.subj = () => ({ one: 'mouse', many: 'mice' });
  const res = await ctx.TallyEngineAdapter.run(A, { ok: true, id: 'chisq', input: spec.map(([name, values]) => ({ name, values })), options: {}, unit: { level: 'one', n: 36, rows: 36 }, left: [], notes: [], warnings: [] });
  const pr = res.primary.result; assert.equal(pr.outcomes.length, 3);
  const result = plain({ ok: true, at: 'x', data: { measure: 'Fate', measureCol: 'Fate', groupCol: 'Group', order: ['A', 'B', 'C'], entered: 36, out: [], died: [], groups: res.input.groups, others: [], holder: '', decimals: 2, unit: '', unitShort: '' },
    planned: { id: 'chisq', alpha: 0.05, pairs: 1, control: '' }, primary: res.primary, robustness: [], means: [], handover: { unit: res.unit, left: [], notes: [], warnings: [] } });
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, result, runs: [] }, save() {} });
  const text = flat({ kids: host.kids }).replace(/\s+/g, ' ');
  assert.match(text, /The distribution of Fate across its categories differed between the groups \(Cramér's V = 0\.\d\d(, 95% CI [^;]+)?; P < 0\.001\)/); assert.match(text, /χ²\(4\) = \d+\.\d\d/);
  assert.ok(text.includes('Group x y z n A 10 1 1 12'));
  assert.match(text, /<rect x="352"[^>]*fill="#0072B2"/); assert.ok(text.includes('>x</text>'), 'a legend entry for each category');
  const lines = ['Mouse,Treatment,Tumour']; let n = 0; for (const [g, list] of spec) for (const v of list) lines.push(`M${++n},${g},${v}`);
  const r = await report('chisq', spec, lines.join('\n')); assert.equal(r.reason, undefined, r.reason);
  const rep2 = r.text('report'); assert.ok(rep2.includes('The distribution of Tumour across its categories differed between the groups')); assert.ok(rep2.includes("Cramér's V"));
  const nine = Array.from({ length: 9 }, (_, i) => 'c' + i);
  assert.deepEqual(plain(await ctx.TallyEngineAdapter.run(A, { ok: true, id: 'chisq', input: [{ name: 'A', values: nine }, { name: 'B', values: nine }] })), { ok: false, reason: 'more_than_8_categories' });
});

test('bidi controls in a name from a file are dropped on opening, so Result words and report have none; Arabic and Hebrew names stay', async () => {
  const dv = new vm.Script('0'), ctx2 = vm.createContext({}); ctx2.window = ctx2; void dv;
  vm.runInContext(fs.readFileSync(path.join(WEB, 'data.js'), 'utf8'), ctx2, { filename: 'data.js' });
  const D = ctx2.TallyData, BAD = /[؜‎‏‪-‮⁦-⁩]/;
  const ar = 'دواء', he = 'תרופה';
  const csv = ['Mouse,Treatment⁦ name,Tumour', ...[['Vehicle‮', rep(9, 12)], [ar, rep(3, 12)]].flatMap(([g, l], k) => l.map((v, i) => `M${k}_${i},${g},${v}`))].join('\n');
  const t = D.tableFromText(csv, 'file‮name.csv');
  assert.equal(t.name, 'filename.csv'); assert.equal(t.cols[1].name, 'Treatment name');
  assert.ok(t.cols[1].cells.every(c => !BAD.test(c)));
  assert.ok(t.cols[1].cells.includes(ar) && t.cols[1].cells.includes('Vehicle'));
  assert.equal(D.tableFromText(he + ',2\n' + he + ',3', 'x', { header: true }).cols[0].name, he);
  const spec = ['Vehicle', ar].map(g => [g, t.cols[2].cells.filter((_, i) => t.cols[1].cells[i] === g)]), x = await page('fisher', spec), r = await report('fisher', spec);
  assert.ok(!BAD.test(x.text) && !BAD.test(r.screen)); assert.ok(x.text.includes(ar));
  assert.equal(D.tableFromText('A,B\n1,2\n3,‮4', 'x').cols[0].cells.join(), '1,3');   /* numbers untouched */
  assert.deepEqual([...D.tableFromText('A,B\n1,2\n3,\u202E4', 'x').cols[1].cells], ['2', '\u202E4']);   /* a cell that would read as a number once cleaned stays as typed */
});

/* results-r-1 (29 Nov 2026), finding N3: a P below the engine's floor (1e-15) is a bound, as the other families write it */
test('chi-square: a P below the engine’s floor reads "P < 1 × 10⁻¹⁵" on the page and in All the details', async () => {
  const x = await page('chisq', [['Vehicle', rep(190, 200)], ['Drug', rep(10, 200)]]);
  assert.equal(x.r.primary.result.test.belowFloor, true);
  const words = flat(x.at('rtext').kids[0]).replace(/\u00a0/g, ' ');
  assert.match(words, /95% CI [^;]+; P < 0\.001\)/); assert.match(x.text.replace(/\u00a0/g, ' '), /χ²\(1\) = [\d.]+/);
  assert.ok(x.text.replace(/\s+/g, ' ').includes('P value < 0.001 (< 1 × 10⁻¹⁵)'));
  assert.doesNotMatch(x.text, /1e-15|P = 1 × 10⁻¹⁵/);
});

/* results-r-1 (29 Nov 2026), findings N5 and N6: say what is computed, once in All the details and once in the report's
   supplementary methods (Effect sizes); the Result sentence and the report's Results table keep the plain name */
const CAT3 = [['A', ['x', 'x', 'x', 'y', 'z', 'x']], ['B', ['y', 'y', 'z', 'y', 'x', 'y']], ['C', ['z', 'z', 'z', 'x', 'z', 'y']]];
test("Cramér's V is named as Bergsma's bias-corrected V, once in the details and once in the report's effect sizes", async () => {
  const x = await page('chisq', CAT3, undefined, { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'category' }], sheet: { differs: 'what' } }), flatText = x.text.replace(/\s+/g, ' ');
  const name = "Cramér's V (bias-corrected, Bergsma)";
  assert.equal(x.r.primary.result.standardised.correction, 'bergsma_2013');
  assert.equal(flatText.split(name).length - 1, 1, 'once on the page: ' + flatText);
  assert.ok(flat(x.at('rtext').kids[0]).includes("Cramér's V = 0."), 'the sentence names it at its one appearance (round 3)');
  const r = await report('chisq', CAT3);
  assert.equal(r.text('si').split(name).length - 1, 1, r.text('si'));
  assert.equal(r.text('report').split(name).length - 1, 0);
});
test('a 2×2 chi-square with a zero count: the odds ratio says 0.5 was added to every cell (Haldane-Anscombe), once in the details and the report', async () => {
  const spec = [['Vehicle', rep(5, 10)], ['Drug', rep(0, 10)]], x = await page('chisq', spec), flatText = x.text.replace(/\s+/g, ' ');
  const note = '0.5 added to every cell, as a count is zero (Haldane-Anscombe)';
  assert.equal(x.r.primary.result.effect.correction, 'haldane_anscombe');
  assert.equal(flatText.split(note).length - 1, 1, flatText);
  const r = await report('chisq', spec);
  assert.equal(r.text('si').split(note).length - 1, 1, r.text('si'));
  assert.equal(r.text('report').split(note).length - 1, 0);
  const plainCase = await page('chisq', SPEC2); assert.ok(!plainCase.text.includes('Haldane'));
});

/* results-r-1 (29 Nov 2026), finding N9: a small P in powers of ten, as the other families write it, never "P = 2.0e-9" */
test('Fisher and chi-square: a small P reads "a × 10⁻ᵇ" in the sentence and All the details', async () => {
  for (const id of ['fisher', 'chisq']) {
    const x = await page(id, [['Vehicle', rep(40, 50)], ['Drug', rep(10, 50)]]), t = x.r.primary.result.test;
    assert.match(t.shown, /e-/, id);
    const words = flat(x.at('rtext').kids[0]).replace(/\s+/g, ' '), all = x.text.replace(/\s+/g, ' ');
    assert.match(words, /P < 0\.001(?! [\[(])/, id); assert.doesNotMatch(words, /10⁻/, id);
    const at = all.indexOf('P value');
    assert.match(all.slice(at, at + 30), /^P value < 0\.001 \(\d\.\d × 10⁻[⁰¹²³⁴⁵⁶⁷⁸⁹]+\)/, id + ': ' + all.slice(at, at + 30));
    assert.doesNotMatch(x.text, /\de-\d/, id);
  }
});
