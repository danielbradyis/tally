// The Report page for tests whose data are not one factor's groups (job report-fix-2, 29 Nov 2026): a two-way ANOVA draws the
// Result page's interaction plot as Figure 1 (it threw or drew the cells as plain groups), and a correlation is worded (it said
// "no wording yet"): the Result page's sentence, the complete pairs and those left out, the scatter plot. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../engine/results/index.mjs';
import { reportContext, WEB } from './result-registry-render.mjs';
// changed 5 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "don't start sentences with numbers"; "the methods written there is bad and not a coherent paragraph"; "remove sex from the x axis label"; P below 0.001 as "< 0.001"

const A = await load();
const AT = '2026-11-29T10:00:00.000Z';
const X = { mark: () => null, decimals: (t, j) => Math.max(0, ...t.cols[j].cells.map(v => (String(v).split('.')[1] || '').length)) };
function setup(cols, labels) {
  const ctx = reportContext(WEB);
  ctx.TallyHandover = Object.assign({}, ctx.TallyHandover, { forSheet: () => labels });
  ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }) };
  const t = { rows: cols[0].cells.length, cols, meta: { cols: cols.map(c => ({ unit: (/\(([^)]*)\)/.exec(c.name) || [])[1] || '' })) } };
  return { ctx, t };
}
const project = id => ({ id: 'p-' + id, name: 'T', plan: { answers: { org: 'mouse' }, sealed: null }, result: { ok: true, at: AT, planned: { id, test: id, control: '' }, primary: { test: id, result: { ok: true } } } });
async function whole(ctx, t, p) {
  const c = await ctx.TallyReport.compute(t, p, A, ctx.TallyEngineAdapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  const W = ctx.TallyReportWriter, d = { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
  const fig = ctx.TallyReport.figure1(d);
  assert.doesNotThrow(() => { ctx.TallyReport.reportView(d); ctx.TallyReport.siView(d); ctx.TallyReport.a4Blocks(d, 'report', p); ctx.TallyReport.a4Blocks(d, 'si', p); });
  for (const tab of ['report', 'si']) assert.ok((await ctx.TallyReport.wordBlocks(d, tab, p)).length > 3, tab);
  assert.doesNotThrow(() => W.arriveState(c.plan, c.results, c.data));
  return { c, d, fig, rep: W.text(d.report), si: W.text(d.si) };
}

test('two-way ANOVA: the report is written and Figure 1 is the Result page\'s interaction plot', async () => {
  const g = ['Control', 'Control', 'Control', 'Control', 'Drug', 'Drug', 'Drug', 'Drug'].flatMap(v => [v, v]);
  const s = g.map((_, i) => (i % 2 ? 'M' : 'F')), y = g.map((v, i) => String(10 + (v === 'Drug' ? 2 : 0) + (s[i] === 'M' ? 1 : 0) + ((i * 7) % 5) * 0.3));
  const cols = [{ name: 'Mouse', cells: g.map((_, i) => 'M' + (i + 1)) }, { name: 'Group', cells: g }, { name: 'Sex', cells: s }, { name: 'Weight (g)', cells: y }];
  /* the second factor's column as the user labelled it in the panel ("This column holds: Group"), never by its name: the report reads it as the Result page does */
  const { ctx, t } = setup(cols, { cols: [{ role: 'id' }, { role: 'given' }, { role: 'none' }, { role: 'measure' }], sheet: { differs: 'given', together: false } });
  t.meta.cols[2].info = { holds: 'group' };
  const p = project('twoway');
  p.plan.answers = { org: 'mouse', groups: ['Control', 'Drug'], flow: { rows: {}, choice: { id: 'twoway', k: 2, factors: 'two', f2: 'other' }, answers: { q_second: { id: 'yes', text: 'Sex' } } } };
  ctx.TallyPlan.analysis = () => ({ id: 'twoway', canRun: true, control: '' });
  const r = await whole(ctx, t, p);
  assert.equal(r.fig.ok, true); assert.doesNotMatch(r.fig.svg, /<polyline/); assert.match(r.fig.svg, /V[\d.]+H/);   /* the default way: brackets, no lines (Daniel, 6 Dec 2026: lines are their own graph, C) */ assert.match(r.fig.svg, /width="120mm"/); assert.deepEqual({ ...r.fig.page }, { w: 120, h: 67.5 });   // no x-axis title (job figure-words: "remove sex from the x axis label")
  assert.match(r.rep, /There was no significant interaction between (group and sex|sex and group) \(F\(1, 12\)/);
  /* changed 5 Dec 2026 on Daniel's words (polish job raw file): "in generated reports and legends write the full italicised binomial on first mention" */
  assert.match(r.rep, /Figure 1\.\nWeight of mice \(Mus musculus\) by group and sex \(n = 4 mice per combination\)\. Dots are single mice; brackets beside the dots: mean and 95% CI\./);
});

const XS = ['10.44', '10.4', '10.68', '8.95', '9.36', '8.11', '10.79', '12.04', '9.9', '11.2', '10.1', '9.5'], YS = ['7.15', '8.29', '8.42', '7.81', '7.23', '6.28', '9.05', '8.99', '8.1', '', '8.6', '7.7'];
const corr = () => setup([{ name: 'Mouse', cells: XS.map((_, i) => 'M' + (i + 1)) }, { name: 'Length (cm)', cells: XS }, { name: 'Weight (g)', cells: YS }],
  { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { differs: 'what', together: false } });
const NB = ' ', sp = s => s.replace(/ /g, ' ');

test('Pearson correlation: the report gives r with its CI, P, the complete pairs and the one left out, and the scatter plot', async () => {
  const { ctx, t } = corr(), r = await whole(ctx, t, project('pearson'));
  assert.equal(ctx.TallyReportWriter.worded('pearson'), true);
  assert.ok(sp(r.rep).includes('Length and weight were positively correlated (Pearson r = 0.80, 95% CI 0.38 to 0.95, t(9) = 3.96, two-sided P = 0.0033). Eleven complete pairs were analysed; 1 mouse was left out because a value was missing.'), r.rep);
  assert.match(r.rep, /Twelve mice \(Mus musculus; M1 to M12\) were studied\. Length and weight were measured on each\. The analysis treated each row as an independent observation\. Check that the rows represent separate experimental units\. Eleven of 12 mice had both measurements and were used; the others are described in the supplementary information\. The analysis used Pearson's correlation in Tally /);
  assert.doesNotMatch(r.rep, /No plan was entered/);   // changed 5 Dec 2026 on Daniel, 5 Dec 2026 (design/raw/2026-12-05-daniel-merge-both-p-value-choice-species-italics-polish-job-...): "If no sealed plan exists, remove the Plan text completely and start directly with Methods"
  assert.match(r.rep, /Figure 1\.\nWeight \(g\) against length \(cm\) \(n = 11 mice\)\. Each dot is one mouse\./);
  assert.match(r.rep, /Length \(cm\) \| 10\.02 \| 1\.05/);
  assert.ok(!/\bcaus/i.test(r.rep + r.si));
  assert.equal(r.fig.ok, true); assert.match(r.fig.svg, /"graph":"relate"/); assert.equal(JSON.parse(r.fig.svg.slice(5, -6))[0][1].points.length, 11);
  assert.match(r.si, /Test: Association was tested with Pearson's correlation \(two-sided\), with a 95% CI from Fisher's z/);
  assert.match(r.si, /Measurements and unit: Length and weight, both measured on each of 11 mice\./);
  assert.match(r.si, /Missing values: 1 mouse was left out because a value was missing\. The analysis used the 11 complete pairs; nothing was filled in or estimated/);
  assert.match(sp(r.si), /Spearman's rank correlation: ρ = 0\.74 \(95% CI 0\.16 to 0\.94\), P = 0\.013\. It agreed with Pearson's correlation \(length and weight were positively correlated\)/);
  assert.match(r.si, /Pearson r: 0\.80 \(95%.CI 0\.38 to 0\.95\)/); assert.match(r.si, /r squared: 0\.64/);
  assert.match(r.si, /Mice: 12 entered \(M1 to M12\); 11 with both measurements analysed/);
  assert.ok(!/group/i.test(r.rep + r.si), 'a correlation has no groups');
  const runs = r.d.report.sections.find(x => x.id === 'results').paragraphs[0], it = runs.filter(x => x && x.italic).map(x => x.text);
  assert.equal(it.join(' '), 'r t P');
  assert.match(r.si, /Normality around the line: Not judged: 11 pairs are too few to judge; at least 16 are needed\./);
  void NB;
});

test('Spearman rank correlation: worded with rho, its CI and P, no extra check', async () => {
  const { ctx, t } = corr(), r = await whole(ctx, t, project('spearman'));
  assert.match(sp(r.rep), /Length and weight were positively correlated \(Spearman ρ = 0\.74, 95% CI 0\.16 to 0\.94, S = 58, two-sided exact P = 0\.013\)\. Eleven complete pairs were analysed; 1 mouse was left out because a value was missing\./);
  assert.match(r.rep, /Length \(cm\) \| 10\.10/);
  assert.ok(!/Extra checks/.test(r.si)); assert.match(r.si, /Tied values: None; P is exact/);
});

test('Spearman ties: the P method is the engine\'s own; a Spearman of the other direction disagrees on the direction; rows with only a code are not entered', async () => {
  const { ctx, t } = corr();
  t.cols.forEach(c => c.cells.push(c.name === 'Mouse' ? 'M13' : '')); t.rows = 13;
  const p = project('spearman'), c = await ctx.TallyReport.compute(t, p, A, ctx.TallyEngineAdapter, X);
  assert.equal(c.data.entered, 12, 'a row with only an animal code is not entered');
  const pr = c.results[Object.keys(c.results)[0]].primary.result, W = ctx.TallyReportWriter;
  const tie = pr.checks.find(q => q.id === 'ties');
  for (const [m, words] of [['t_approximation', 'P is from the t approximation on n − 2 degrees of freedom'], ['edgeworth_as89', 'P is from the Edgeworth series approximation (AS 89)'], ['exact_permutation_with_ties', 'P is exact over every ordering of the tied ranks']]) {
    pr.test.method = m; tie.outcome = 'ties';
    assert.ok(W.text(W.si(c.plan, c.results, c.data)).includes('Tied values: Some; ' + words), m);
  }
  const { ctx: c2, t: t2 } = corr(), q = await c2.TallyReport.compute(t2, project('pearson'), A, c2.TallyEngineAdapter, X), rr = q.results[Object.keys(q.results)[0]];
  const s = rr.robustness.find(z => z.test === 'spearman').result; s.effect.estimate = -0.7;
  assert.match(c2.TallyReportWriter.text(c2.TallyReportWriter.si(q.plan, q.results, q.data)), /disagreed with Pearson's correlation on the direction of the relationship/);
});

const SX = '10.000,10.392,10.784,11.121,11.513,11.850,12.242,12.634,12.971,13.363,13.700,14.092,14.484,14.821,15.213,15.550,15.942,16.334,16.671,17.063,17.400,17.792,18.184,18.521,18.913,19.250,19.642,20.034,20.371,20.763'.split(',');
const SY = '20.000,20.985,21.621,22.496,23.131,24.006,24.642,25.277,26.152,26.788,27.663,28.298,29.284,29.809,30.444,31.320,31.955,32.940,33.465,34.451,34.976,35.611,36.597,37.122,38.107,38.633,39.618,40.253,40.778,41.764'.split(',');
test('30 strongly correlated untied pairs: the engine\'s bound P < 0.001 is kept, in the sentence and in the extra check', async () => {
  const mk = () => setup([{ name: 'Mouse', cells: SX.map((_, i) => 'M' + (i + 1)) }, { name: 'Length (cm)', cells: SX }, { name: 'Weight (g)', cells: SY }],
    { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { differs: 'what', together: false } });
  { const { ctx, t } = mk(), r = await whole(ctx, t, project('spearman')), pr = r.c.results[Object.keys(r.c.results)[0]].primary.result;
    assert.equal(pr.test.pBound, 'below_0_001'); assert.equal(pr.test.method, 'edgeworth_as89');
    assert.match(sp(r.rep), /two-sided P < 0\.001\)\. /); assert.doesNotMatch(sp(r.rep), /P = 0\.001\b/);
    assert.match(r.si, /Test: Association was tested with Spearman's rank correlation.*P is from the Edgeworth series approximation \(AS 89\)/);
    const row = r.d.si.sections.find(x => x.id === 'how').rows.find(x => x.label === 'Test').value;
    assert.ok(row.some(x => x && x.italic && x.text === 'P'), 'P before a plain space is italic'); }
  { const { ctx, t } = mk(), r = await whole(ctx, t, project('pearson'));
    assert.match(sp(r.si), /Spearman's rank correlation: ρ = 1\.00, P < 0\.001\./);
    assert.match(sp(r.rep), /r > 0\.999, 95% CI: both ends > 0\.999, t\(28\) = [\d.]+, two-sided P < 0\.001\)\./);
    assert.match(sp(r.si), /Pearson r: > 0\.999 \(95% CI: both ends > 0\.999\)/); }
});

test('a Spearman P from the t approximation says its degrees of freedom', async () => {
  const { ctx, t } = corr(), c = await ctx.TallyReport.compute(t, project('spearman'), A, ctx.TallyEngineAdapter, X), W = ctx.TallyReportWriter;
  const pr = c.results[Object.keys(c.results)[0]].primary.result;
  Object.assign(pr.test, { statistic: 'rho', value: pr.effect.estimate, df: 9, method: 't_approximation' });
  assert.match(sp(W.text(W.report(c.plan, c.results, c.data))), /ρ = 0\.74, 95% CI 0\.16 to 0\.94, t approximation on 9 degrees of freedom, two-sided P = 0\.013\)\./);
});

test('near 1: three decimals when two read 1.00, an exact 1 is 1.00; a measurement named P is not italic', async () => {
  const { ctx, t } = corr(), c = await ctx.TallyReport.compute(t, project('pearson'), A, ctx.TallyEngineAdapter, X), W = ctx.TallyReportWriter;
  const pr = c.results[Object.keys(c.results)[0]].primary.result, say = () => sp(W.text(W.report(c.plan, c.results, c.data))), eff = () => sp(W.text(W.si(c.plan, c.results, c.data)));
  Object.assign(pr.effect, { estimate: 0.993, ci: [0.985, 0.997] });
  assert.match(say(), /r = 0\.993, 95% CI 0\.985 to 0\.997,/); assert.match(eff(), /Pearson r: 0\.993 \(95% CI 0\.985 to 0\.997\)/);
  Object.assign(pr.effect, { estimate: 1, ci: [NaN, NaN] }); pr.intervalReason = 'rho_is_plus_or_minus_1';
  assert.match(say(), /r = 1\.00, 95% CI not given/);
  const { ctx: c2, t: t2 } = setup([{ name: 'Mouse', cells: XS.map((_, i) => 'M' + (i + 1)) }, { name: 'P (cm)', cells: XS }, { name: 'Weight (g)', cells: YS }],
    { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { differs: 'what', together: false } });
  const q = await c2.TallyReport.compute(t2, project('pearson'), A, c2.TallyEngineAdapter, X), rep = c2.TallyReportWriter.report(q.plan, q.results, q.data);
  const runs = rep.sections.find(x => x.id === 'results').paragraphs[0];
  assert.match(sp(c2.TallyReportWriter.text(rep)), /P and weight were positively correlated/);
  assert.equal(runs.filter(x => x && x.italic).map(x => x.text).join(' '), 'r t P');
});

test('a result without groups whose family draws no figure: no figure, said in plain words, never a crash', () => {
  const ctx = reportContext(WEB);
  const d = { inputs: { test: { id: 'welch' }, plan: { measures: [{ key: 'm1', name: 'Weight' }] }, results: { m1: { input: {} } } } };
  const f = ctx.TallyReport.figure1(d);
  assert.equal(f.ok, false); assert.equal(f.reason, 'no figure is drawn for this test');
});
