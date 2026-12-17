// The repeated-measures family (job fam-repeated, 29 Nov 2026; source/web/families/repeated.js): rmanova, logrmanova and
// friedman through the hand-over, the adapter, the Result page, All the details and the report words. The page is drawn
// in a vm context with a stub el (tests/result-registry-render.mjs), so each text is read from the node tree.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, WEB } from './result-registry-render.mjs';
// changed 5 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "i think it is standard to not report P values if it is less than 0.001 ... you can give the < 0.001 in the main and the actual number in brackets"

const require = createRequire(import.meta.url);
const plain = v => JSON.parse(JSON.stringify(v));
/* 7 rats, blood glucose (mmol/L) at 0, 30, 60 and 120 min after a glucose dose */
const ROWS = [[4.8, 9.1, 7.9, 5.9], [5.5, 10.2, 8.6, 6.4], [5.0, 9.0, 8.0, 5.8], [4.6, 7.6, 6.2, 5.0], [5.9, 11.5, 9.9, 7.3], [5.2, 9.6, 8.1, 6.0], [4.7, 9.4, 8.9, 6.5]];
const ROWS15 = [...ROWS, [5.1, 9.2, 8.0, 6.1], [5.3, 9.9, 8.4, 6.2], [4.9, 9.3, 8.2, 5.7], [5.6, 10.4, 8.8, 6.8], [5.0, 8.8, 7.5, 5.5], [4.5, 8.9, 7.7, 5.4], [5.4, 9.8, 8.5, 6.6], [4.4, 8.4, 7.1, 5.2]];
const TIMES = ['0', '30', '60', '120'];
const WIDE = (rows = ROWS, names = TIMES) => names.map((n, j) => ({ name: n, cells: rows.map(r => String(r[j])) }));
const LABELS = (k = 4) => ({ cols: Array.from({ length: k }, () => ({ role: 'measure' })), sheet: { layout: 'wide', differs: 'given', paired: true } });

/* the text of a node tree, one string per element with text */
const text = n => (n === null || n === undefined ? '' : typeof n === 'string' ? n : (n.attrs && typeof n.attrs.text === 'string' ? n.attrs.text : '') + (n.kids || []).map(text).join(''));
const find = (n, pred, out = []) => { if (n && typeof n === 'object') { if (pred(n)) out.push(n); (n.kids || []).forEach(k => find(k, pred, out)); } return out; };

async function page(id, opts = {}) {
  const A = await load(), H = require(path.join(WEB, 'handover.js')), ctx = context();
  for (const f of ['stats.js', 'charts.js']) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  const rows = opts.rows || ROWS, names = opts.names || TIMES;
  const b = H.build({ cols: WIDE(rows, names), labels: LABELS(names.length), chosen: { id, factors: 'one' }, options: opts.control ? { control: opts.control } : {} });
  if (b.ok !== true) return { refused: b };
  const adapter = await ctx.TallyEngineAdapter.run(A, b);
  if (adapter.ok === false) return { refused: adapter };
  const k = names.length, planned = { id, test: id, alpha: 0.05, pairs: opts.control ? k - 1 : k * (k - 1) / 2, control: opts.control || '' };
  const result = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: 'Blood glucose', unit: 'mmol/L', unitShort: 'mmol/L', measureCol: 'Blood glucose (mmol/L)', groupCol: opts.groupCol === undefined ? 'Time (min)' : opts.groupCol, order: names, decimals: 1,
      entered: rows.length, out: [], died: [], groups: adapter.input.groups.map(g => ({ name: g.name, values: g.values })), others: [], holder: '' },
    planned, primary: adapter.primary, robustness: adapter.robustness, means: adapter.means, handover: { unit: adapter.unit, left: adapter.left, notes: adapter.notes, warnings: adapter.warnings } });
  if (opts.patch) opts.patch(result);
  const p = { id: 'p-rm', title: 'Glucose handling', plan: { answers: { flow: true }, sealed: null }, result, runs: [] };
  ctx.TallyPlan.subj = () => ({ one: 'rat', many: 'rats' });
  ctx.TallyPlan.diffUnit = u => u;
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: p, save() {} });
  return { tree: { tag: 'div', attrs: {}, kids: host.kids }, adapter, result, ctx };
}
const mainOf = t => find(t, n => n.attrs && n.attrs.class === 'rtext')[0];
const rtext = t => text(find(t, n => n.attrs && n.attrs.class === 'rtext')[0]);
const dtext = t => text(find(t, n => n.tag === 'details')[0]);   /* All the details: the test, its statistic and Holm since plain words (6 Dec 2026) */

test('the three tests are one family, input repeated, the ANOVAs with the Friedman test as their extra check', () => {
  const R = require(path.join(WEB, 'families', 'registry.js'));
  for (const id of ['rmanova', 'logrmanova', 'friedman']) { assert.equal(R.of(id).id, 'repeated'); assert.deepEqual(plain(R.test(id).input), { kind: 'repeated' }); }
  assert.deepEqual(plain(R.test('rmanova').extra), ['friedman']);
  assert.deepEqual(plain(R.test('friedman').extra), []);
  assert.equal(R.name('friedman'), 'Friedman test');
  for (const id of ['rmanova', 'logrmanova', 'friedman']) assert.equal(R.test(id).report, true, id);
});

test('Repeated-measures ANOVA: the full sentence names the test, the table has units in its header row, each check states its conclusion', async () => {
  const { tree, adapter } = await page('rmanova', { control: '0' });
  const t = rtext(tree), r = adapter.primary.result;
  assert.match(t, /^Blood glucose differed between the 4 conditions \(P <[ \u00a0]0\.001\)\. Partial η² = 0\.96 \(95% CI 0\.86 to 0\.98\)\. The table compares each other condition with 0[ \u00a0]min\./);
  assert.match(dtext(tree), /Repeated-measures ANOVA with Huynh-Feldt correction, ε = 0\.63: F\(1\.90, 11\.41\) = 150\.0, P <[ \u00a0]0\.001 \(7\.5[ \u00a0]×[ \u00a0]10⁻⁹\)\. The 95% CI of partial η² is approximate, on Greenhouse-Geisser degrees of freedom\. Each other condition against 0[ \u00a0]min were compared with paired t-tests, with Holm adjustment; the table gives the results\./);
  assert.equal(r.test.epsilon.toFixed(2), '0.63');
  const heads = find(mainOf(tree), n => n.tag === 'th').map(text);
  /* changed 5 Dec 2026 (job effect-gaps) on Daniel's words: "every result shows its effect size, always" (28 Nov, Q190) and "There's loads of effect sizes ... specific to the test that was run" (5 Dec): each pair's Hedges' gz */
  assert.deepEqual(heads, ['Time (min)', 'Mean (mmol/L)', 'SD (mmol/L)', 'Change from 0 min, 95% CI (mmol/L)', 'Hedges’ gz, 95% CI', 'P (Holm)']);
  const body = find(mainOf(tree), n => n.tag === 'tbody')[0].kids.map(tr => tr.kids.map(text));
  assert.deepEqual(body[0], ['0', '5.1', '0.5', '', '', '']);
  assert.match(body[1][3], /^4\.4 \(3\.7 to 5\.1\)$/);
  const z = r.effect.pairs.find(q => q.of[0] === 1).standardised;
  assert.equal(body[1][4], `${z.estimate.toFixed(2)} (${z.ci[0].toFixed(2)} to ${z.ci[1].toFixed(2)})`);
  assert.match(dtext(tree), /Hedges’ gz uses the SD of each pair’s differences; the 95% CIs are for each pair alone and are not adjusted\./);
  assert.equal(body[1][5], '<\u00a00.001');   // a table cell below 0.001 (job figure-words)
  const checks = find(mainOf(tree), n => n.tag === 'p' && n.kids[0] && n.kids[0].tag === 'b').map(text);
  assert.deepEqual(checks.map(c => c.split(':')[0]), ['Sphericity', 'Greenhouse-Geisser correction', 'Normality of the residuals']);
  /* the engine does not run the Shapiro-Wilk check below 40 residual degrees of freedom: said, with the Friedman test as the way out */
  assert.equal(checks[2], 'Normality of the residuals: not run. With 7 rats in 4 conditions, this check cannot reliably tell normal from non-normal data; the Friedman test, which does not assume it, is in All the details.');
  /* run: both wordings */
  const big = await page('rmanova', { rows: ROWS15, control: '0' }), bc = find(mainOf(big.tree), n => n.tag === 'p' && n.kids[0] && n.kids[0].tag === 'b').map(text);
  assert.match(bc[2], /^Normality of the residuals: not consistent with a normal distribution \(Shapiro-Wilk W = 0\.94, P = 0\.0037\); the Friedman test, which does not assume it, is in All the details\.$/);
  const ok = await page('rmanova', { rows: ROWS15, control: '0', patch: r => { Object.assign(r.primary.result.checks[0], { outcome: 'no_departure', p: 0.93, value: 0.98 }); } });
  assert.match(find(mainOf(ok.tree), n => n.tag === 'p' && n.kids[0] && n.kids[0].tag === 'b').map(text)[2], /^Normality of the residuals: consistent with a normal distribution \(Shapiro-Wilk W = 0\.98, P = 0\.93\)\.$/);
  assert.match(checks[0], /^Sphericity: Mauchly W = 0\.06, P = 0\.022; Huynh-Feldt correction applied$/);
  assert.match(checks[1], /^Greenhouse-Geisser correction: ε = 0\.50, P <[ \u00a0]0\.001; blood glucose differed between the conditions\.$/);
  assert.ok(!/normality confirmed|same conclusion/i.test(text(tree)));
});

test('Friedman test below 10 units: the engine’s P is the exact permutation P, said so, and no reliability caveat follows', async () => {
  const { tree, adapter } = await page('friedman', { control: '0' });
  const t = rtext(tree), r = adapter.primary.result;
  assert.equal(r.test.method, 'exact_permutation');
  assert.ok(t.includes('Kendall’s W = 1.00.'));
  assert.match(dtext(tree), /Friedman test: χ²\(3\) = 21\.0, P <[ \u00a0]0\.001 \(5\.2[ \u00a0]×[ \u00a0]10⁻⁹\) from the exact permutation test\. Each other condition against 0[ \u00a0]min were compared with Hodges-Lehmann shift and Wilcoxon signed-rank tests, with Holm adjustment; the table gives the results\./);
  assert.deepEqual(find(mainOf(tree), n => n.tag === 'th').map(text), ['Time (min)', 'Median, 25th to 75th percentile (mmol/L)', 'Change from 0 min, 95% CI (mmol/L)', 'P (Holm)']);
  assert.equal(find(mainOf(tree), n => n.tag === 'p' && n.kids[0] && n.kids[0].tag === 'b').length, 0);
  assert.ok(!/Checks|reliab|rough|approximation/i.test(rtext(tree).replace('Friedman test', '')));
  /* All the details still hold the chi-square P */
  assert.ok(text(find(tree, n => n.tag === 'details')[0]).includes('P value, chi-square approximation'));
});

test('Friedman test, shuffled P (a table too large to count): said with its 100,000 shuffles, no caveat', async () => {
  const { tree } = await page('friedman', { control: '0', patch: r => { const t = r.primary.result.test; Object.assign(t, { method: 'monte_carlo_permutation', shuffles: 100000, p: 0.0156, shown: '0.016' }); } });
  assert.ok(dtext(tree).includes('P = 0.016 from 100,000 random shuffles of the values within each rat.'));
  assert.equal(find(mainOf(tree), n => n.tag === 'p' && n.kids[0] && n.kids[0].tag === 'b').length, 0);
});

test('Friedman test with 10 or more units: the chi-square P is the reported one, and the page says it is reliable', async () => {
  const { tree, adapter } = await page('friedman', { rows: ROWS15, control: '0' });
  assert.equal(adapter.primary.result.test.method, 'chi_square_approximation_tie_corrected');
  assert.ok(dtext(tree).includes('from the chi-square approximation.'));
  assert.match(find(mainOf(tree), n => n.tag === 'p' && n.kids[0] && n.kids[0].tag === 'b').map(text)[0], /^Reliability of the overall P: P <[ \u00a0]0\.001 is a chi-square approximation, which is reliable with 15 rats \(10 or more\)\.$/);
});

test('Friedman test, an engine that still gives the chi-square P below 10 units: the caveat, in its two forms', async () => {
  const old = r => { const t = r.primary.result.test; Object.assign(t, { method: 'chi_square_approximation_tie_corrected', p: 0.00011, shown: '0.00011' }); delete t.pChiSquare; };
  const a = await page('friedman', { control: '0', patch: old });
  assert.equal(find(mainOf(a.tree), n => n.tag === 'p' && n.kids[0] && n.kids[0].tag === 'b').map(text)[0], 'Reliability of the overall P: P <\u00a00.001 is a chi-square approximation, which is rough with 7 rats (under 10); Tally cannot yet give the exact P. P is so far from 0.05 that this does not change the conclusion: blood glucose differed between the conditions.');
  const b = await page('friedman', { control: '0', patch: r => { old(r); Object.assign(r.primary.result.test, { p: 0.03, shown: '0.03' }); } });
  assert.match(find(mainOf(b.tree), n => n.tag === 'p' && n.kids[0] && n.kids[0].tag === 'b').map(text)[0], /so it cannot be relied on to say whether blood glucose differed\.$/);
});

test('every pair when no comparison group is planned: two tables, the pairs with Holm P; the log test gives ratios', async () => {
  const { tree } = await page('rmanova');
  assert.equal(find(mainOf(tree), n => n.tag === 'table').length, 2);
  assert.ok(dtext(tree).includes('Every pair of conditions were compared with paired t-tests, with Holm adjustment; the table gives the results.'));
  assert.ok(rtext(tree).includes('The table compares every pair of conditions.'));
  assert.equal(find(find(mainOf(tree), n => n.tag === 'table')[1], n => n.tag === 'tr').length, 7);
  const lg = await page('logrmanova', { control: '0' });
  assert.ok(dtext(lg.tree).includes('Repeated-measures ANOVA on log values with Huynh-Feldt correction'));
  assert.ok(find(mainOf(lg.tree), n => n.tag === 'th').map(text).includes('Ratio to 0 min, 95% CI'));
  assert.ok(find(mainOf(lg.tree), n => n.tag === 'th').map(text).includes('Geometric mean (mmol/L)'));
});

test('All the details: descriptives, checks with a Q-Q plot, the test, the estimates and the Friedman extra check; none for Friedman', async () => {
  const { ctx, tree } = await page('rmanova', { control: '0' });
  void ctx;
  const d = find(tree, n => n.tag === 'details')[0], t = text(d);
  for (const w of ['All the details', 'Descriptives', 'Assumption checks', 'Sphericity: W = 0.06, P = 0.022', 'Shapiro-Wilk', 'not run. With 7 rats in 4 conditions', 'Greenhouse-Geisser ε', 'Normal Q-Q plot of the residuals',
    'Repeated-measures ANOVA with Huynh-Feldt (Lecoutre) correction, then paired t-tests for each condition against 0, Holm-adjusted, two-sided', 'F(1.90, 11.41) = 150.05', 'Huynh-Feldt ε', 'Partial η²', 'Generalised η²', 'Extra checks, not planned in advance', 'Friedman test']) assert.ok(t.includes(w), w);
  assert.equal(find(d, n => n.attrs && n.attrs.class === 'rfig qq').length, 1);
  const fr = await page('friedman', { control: '0' }), ft = text(find(fr.tree, n => n.tag === 'details')[0]);
  assert.ok(ft.includes('Friedman test, then Wilcoxon signed-rank tests for each condition against 0, Holm-adjusted, two-sided') && ft.includes('χ²(3) = 21.00') && ft.includes('Kendall’s W'));
  assert.equal(find(fr.tree, n => n.attrs && n.attrs.class === 'rfig qq').length, 0);
  assert.ok(!ft.includes('Extra checks'));
});

test('the Q-Q plot draws the residuals the engine’s Shapiro-Wilk W was taken of', async () => {
  require(path.join(WEB, 'stats.js')); const S = globalThis.Stats, A = await load();
  const R = require(path.join(WEB, 'families', 'registry.js')), g = TIMES.map((n, j) => ({ name: n, values: ROWS15.map(r => r[j]) }));
  const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length, rowM = ROWS15.map(mean), colM = g.map(x => mean(x.values)), gm = mean(colM), res = [];
  ROWS15.forEach((r, i) => r.forEach((v, j) => res.push(v - rowM[i] - colM[j] + gm)));
  const sw = (await A.rmanova(g)).checks.find(c => c.method === 'shapiro_wilk');
  const mine = S.shapiroWilk(res);
  assert.ok(Math.abs((mine.W !== undefined ? mine.W : mine.value) - sw.value) < 1e-6, JSON.stringify(mine));
  assert.ok(R.of('rmanova'));
});

test('refusals: two conditions, unequal lists, fewer than three units, no spread', async () => {
  const A = await load(), ctx = context(), ad = ctx.TallyEngineAdapter;
  assert.equal((await ad.run(A, { ok: true, id: 'rmanova', input: [{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [2, 3, 5] }], unit: {} })).reason, 'fewer_than_3_conditions');
  assert.equal((await ad.run(A, { ok: true, id: 'friedman', input: [{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [2, 3] }, { name: 'c', values: [2, 3, 4] }], unit: {} })).reason, 'units_differ_in_length');
  const few = await ad.run(A, { ok: true, id: 'rmanova', input: ['a', 'b', 'c'].map((n, j) => ({ name: n, values: [1 + j, 2 + j] })), unit: {} });
  assert.equal(few.primary.result.ok, false); assert.equal(few.primary.result.reason, 'fewer_than_3_units');
  const flat = await page('rmanova', { rows: [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]], names: ['a', 'b', 'c'] });
  assert.ok(flat.tree ? text(flat.tree).includes('No test was run') : true);
});

test('text from the file reaches the page as text: a condition named like markup is not markup', async () => {
  const names = ['<img src=x onerror=alert(1)>', '<b>30</b>', '60"&'];
  const rows = ROWS.map(r => r.slice(0, 3));
  const { tree } = await page('friedman', { rows, names, control: names[0] });
  const all = text(tree);
  assert.ok(all.includes('<img src=x onerror=alert(1)>') && all.includes('<b>30</b>'));
  assert.equal(find(tree, n => n.tag === 'img').length, 0);
  assert.equal(find(tree, n => n.attrs && Object.keys(n.attrs).some(k => k.startsWith('on'))).filter(n => typeof n.attrs.onerror === 'string').length, 0);
});

test('the plan can run these tests as chosen and words them; the family and the plan agree on the comparisons', () => {
  const R = require(path.join(WEB, 'families', 'registry.js')), F = R.of('rmanova'), g = ['0', '30', '60', '120'];
  assert.equal(F.plans({ id: 'rmanova', factors: 'one', k: 4 }, g), true);
  assert.equal(F.plans({ id: 'rmanova', factors: 'one', k: 4, period: true }, g), false);
  assert.equal(F.plans({ id: 'rmanova', factors: 'one', k: 2 }, ['a', 'b']), false);
  assert.deepEqual(plain(F.planCompares({ follow: 'control' }, g, 4, true)), { control: '0', pairs: 3 });
  assert.deepEqual(plain(F.planCompares({}, g, 4, true)), { control: '', pairs: 6 });
  const tr = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => v[k]);
  assert.equal(F.planWords('friedman', { control: '', on: '' }, tr), "Friedman test, then Wilcoxon signed-rank tests for each pair with Holm's correction, two-sided");
});

test('the report: words for the three tests (the writer’s own shape row, no Welch text); the log test reads as ratios', async () => {
  const A = await load(), Adapter = require(path.join(WEB, 'engine-adapter.js'));
  require(path.join(WEB, 'arrive.js'));
  const W = require(path.join(WEB, 'report-writer.js'));
  const plan = { title: 'Glucose handling', species: 'rat', latin: 'Rattus norvegicus', unit: { one: 'rat', many: 'rats' }, housing: 'alone', kept: 'housed', factor: { one: 'condition', many: 'conditions', on: 'at', arrive: 'given' },
    measures: [{ key: 'g', name: 'Blood glucose', unit: 'mmol/L' }] };
  const data = { entered: 7, ids: 'R1 to R7', measuredNoun: 'glucose readings', measured: ['Blood glucose'], leftOut: [], software: { tally: '1.0', engine: '1.0' }, table: { columns: [{ name: 'Rat' }], rows: [['R1']] } };
  const seen = {};
  for (const id of ['rmanova', 'friedman', 'logrmanova']) {
    const input = TIMES.map((n, j) => ({ name: n, values: ROWS.map(r => r[j]) }));
    const b = { ok: true, id, input, options: { control: 0 }, unit: { level: 'one', n: 7, rows: 28 }, missing: [], left: [], notes: [], warnings: [] };
    const r = await Adapter.run(A, b);
    const rep = W.text(W.report(plan, { g: r }, data)) + '\n' + W.text(W.si(plan, { g: r }, data));
    seen[id] = rep;
    assert.ok(!/Welch|has no wording yet/.test(rep), id);
  }
  assert.ok(seen.rmanova.includes('Repeated-measures ANOVA with the Huynh-Feldt correction, then paired t-tests for each condition against 0 (3 comparisons)'));
  assert.ok(seen.friedman.includes('Friedman test, then Wilcoxon signed-rank tests for each condition against 0 (3 comparisons)'));
  assert.ok(seen.logrmanova.includes('Repeated-measures ANOVA on log values with the Huynh-Feldt correction, then paired t-tests on the log values for each condition against 0 (3 comparisons)'));
  assert.ok(seen.rmanova.includes('Normality check: not run. With 7 rats in 4 conditions, this check cannot reliably tell normal from non-normal data') && seen.rmanova.includes('Mauchly W = 0.06'));
  assert.ok(seen.rmanova.includes('Partial eta squared: 0.96 (approximate 95% CI 0.86 to 0.98, on Greenhouse-Geisser degrees of freedom, not the Huynh-Feldt ones of the test)') && seen.rmanova.includes('None: all 7 rats have'), seen.rmanova);
  /* changed 5 Dec 2026 (job effect-gaps) on Daniel's words: "every result shows its effect size, always" (28 Nov, Q190): each pair's Hedges' gz in Table 2, its SD said once */
  assert.ok(seen.rmanova.includes('Hedges’ gz\n(95% CI)') && seen.rmanova.includes('Hedges’ gz uses the SD of each pair’s differences.') && !/Hedges' g\b|pooled SD/.test(seen.rmanova), seen.rmanova);
  assert.ok(seen.logrmanova.includes('Ratio\n(95% CI)') && seen.logrmanova.includes('Hedges’ gz uses the SD of each pair’s differences between log values.'), seen.logrmanova);
  assert.ok(!seen.friedman.includes('Hedges'));
  /* the log test: geometric means, ratios with their intervals, no difference in means */
  /* changed 5 Dec 2026 (job report-figures) on Daniel's words: "silk productivity, percent, then wrap the text, put the mean and 95% CI part underneath it" */
  assert.ok(seen.logrmanova.includes('Blood glucose (mmol/L)\ngeometric mean (95% CI)'), seen.logrmanova);
  assert.match(seen.logrmanova, /Ratio \(95% CI\): 30 over 0 1\.85 \(1\.75 to 1\.96\); 60 over 0 \d\.\d\d \(\d\.\d\d to \d\.\d\d\); 120 over 0 \d\.\d\d/);
  assert.ok(!/Difference in means/.test(seen.logrmanova));
  assert.ok(seen.logrmanova.includes('Blood glucose was higher at 30, at 60 and at 120 than at 0.'));
  assert.ok(seen.friedman.includes('does not assume a normal shape'));
  assert.ok(seen.rmanova.includes('Friedman test, which compares ranks within each rat instead of values'));
});

/* results-r-1 (29 Nov 2026), finding N2: a P below the engine's floor (1e-15) is a bound, written as the other families write it */
test('a P below the engine’s floor reads "P < 1 × 10⁻¹⁵" in the sentence, the details and the extra check, never "P = 1 × 10⁻¹⁵"', async () => {
  const floor = t => Object.assign(t, { p: 2.7e-18, shown: '1e-15', belowFloor: true });
  const { tree } = await page('logrmanova', { patch: r => { floor(r.primary.result.test); r.robustness[0].result.test && floor(r.robustness[0].result.test); } });
  const all = text({ kids: tree.kids }).replace(/\u00a0/g, ' ');
  assert.match(rtext(tree).replace(/\u00a0/g, ' '), /\(P < 0\.001\)\./);
  assert.match(dtext(tree).replace(/\u00a0/g, ' '), /F\([\d.]+, [\d.]+\) = [\d.]+, P < 0\.001 \(< 1 × 10⁻¹⁵\)\./);
  assert.match(all, /P value< 0\.001 \(< 1 × 10⁻¹⁵\)/);
  assert.match(all, /Friedman test< 0\.001(?! \()/);
  assert.doesNotMatch(all, /P = 1 × 10⁻¹⁵|P = < |1e-15/);
  const fr = await page('friedman', { rows: ROWS15, patch: r => floor(r.primary.result.test) });
  assert.match(dtext(fr.tree).replace(/\u00a0/g, ' '), /χ²\(3\) = [\d.]+, P < 0\.001 \(< 1 × 10⁻¹⁵\) from the chi-square approximation/);
  assert.match(rtext(fr.tree).replace(/\u00a0/g, ' '), /P < 0\.001 is a chi-square approximation/);
});

/* results-r-1 (29 Nov 2026), finding N9: a negative difference in the pair rows has a real minus sign; N11 for this family too */
test('pair rows: a negative difference and interval end have the minus sign −, never a hyphen; no unit, no empty parentheses', async () => {
  const { tree } = await page('rmanova', { rows: ROWS.map(r => r.slice().reverse()), names: ['120', '60', '30', '0'] });
  const all = text({ kids: tree.kids });
  assert.match(all, /−\d/);
  assert.doesNotMatch(all, /(^|[\s(;,])-\d/);
  const bare = await page('rmanova', { patch: r => { r.data.unit = ''; r.data.unitShort = ''; } });
  const heads = find({ kids: bare.tree.kids }, n => n.tag === 'th').map(text);
  assert.ok(heads.includes('Mean') && heads.every(h => !/\(\s*\)/.test(h)), heads.join(' | '));
});

/* results-r-1 round 3: the checks' P below the floor is a bound too; the plan holds only with the planned Huynh-Feldt (Lecoutre) correction */
test('a check P below the floor (sphericity, Greenhouse-Geisser, uncorrected F) reads "P < 1 × 10⁻¹⁵", never "P = 3.4 × 10⁻¹⁷"', async () => {
  const { tree } = await page('rmanova', { rows: ROWS15, control: '0', patch: r => { const pr = r.primary.result;
    for (const c of pr.checks) if (c.id === 'sphericity' || c.id === 'uncorrected_f') c.p = 3.4e-17;
    if (pr.sensitivity && pr.sensitivity.result) pr.sensitivity.result.p = 3.4e-17; } });
  const all = text({ kids: tree.kids }).replace(/\u00a0/g, ' ');
  assert.doesNotMatch(all, /10⁻¹⁷|P = </);
  assert.match(all, /Mauchly W = [\d.]+, P < 0\.001; Huynh-Feldt correction applied/);
  assert.match(all, /Greenhouse-Geisser correction: ε = [\d.]+, P < 0\.001;/);
  assert.match(all, /F\(3, 42\), P < 0\.001 \(< 1 × 10⁻¹⁵\)/);
});
test('plannedAs: the ANOVAs need the Huynh-Feldt (Lecoutre) correction; the Friedman test has none', async () => {
  const R = require(path.join(WEB, 'families', 'registry.js')), F = R.of('rmanova');
  for (const id of ['rmanova', 'logrmanova', 'friedman']) {
    const { adapter } = await page(id, { control: '0' }), pr = plain(adapter.primary.result), an = { id, alpha: 0.05, control: '0', pairs: 3 };
    assert.equal(F.plannedAs(an, pr), true, id);
    if (id !== 'friedman') { pr.test.correction = 'greenhouse_geisser'; assert.equal(F.plannedAs(an, pr), false, id); delete pr.test.correction; assert.equal(F.plannedAs(an, pr), false, id); }
  }
});

test('no epsilon (fewer rats than times, or one time following exactly from another): nothing is run, one plain line says why', async () => {
  const tr = (s, v = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)), trn = (n, one, many, v = {}) => tr(n === 1 ? one : many, { n, ...v });
  const A = await load(), H = require(path.join(WEB, 'handover.js')), ctx = context(), s = { one: 'rat', many: 'rats' };
  const say = async rows => { const b = H.build({ cols: WIDE(rows), labels: LABELS(4), chosen: { id: 'rmanova', factors: 'one' }, options: {} });
    assert.equal(b.ok, true, b.reason); const x = await ctx.TallyEngineAdapter.run(A, b); return [x.primary.result.reason, ctx.TallyEngineAdapter.noResultWords(b, x, s, tr, trn)]; };
  assert.deepEqual(await say(ROWS.slice(0, 3)), ['too_few_units_for_conditions', 'No test was run: with 3 rats, Tally cannot test the change over 4 conditions, which needs at least 4 rats.']);
  assert.deepEqual(await say(ROWS.map(r => [r[0], r[1], Math.round((r[0] + 4) * 10) / 10, r[3]])),
    ['covariance_singular', 'No test was run: the readings under one condition follow exactly, or almost exactly, from the others, so the change between conditions cannot be tested.']);
});
