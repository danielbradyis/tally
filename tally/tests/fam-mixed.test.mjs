// The between-within family (job mixed-route, 29 Nov 2026; source/web/families/mixed.js): the chooser's row 40, the
// hand-over, the adapter, the Result page, All the details and the report, on the simulated silkworm sex by day example
// (source/web/examples/silkworm-sex-days.csv: 8 female and 8 male larvae, each weighed on 7 days). The page is drawn in
// a vm context with a stub el (tests/result-registry-render.mjs), so each text is read from the node tree. The numbers
// themselves are held to R in engine/results/test/mixedanova.test.mjs.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, WEB } from './result-registry-render.mjs';

const require = createRequire(import.meta.url);
const plain = v => JSON.parse(JSON.stringify(v));
const CSV = fs.readFileSync(path.join(WEB, 'examples', 'silkworm-sex-days.csv'), 'utf8').trim().split(/\r?\n/).map(l => l.split(','));
const COLS = (rows = CSV.slice(1)) => CSV[0].map((name, j) => ({ name, cells: rows.map(r => r[j]) }));
const LABELS = () => ({ sheet: { layout: 'long', readings: 'one', together: false }, cols: [{ role: 'id' }, { role: 'kind' }, { role: 'date' }, { role: 'measure', unit: 'mg' }] });
const CHOSEN = { id: 'mixedanova', factors: 'one', k: 2 };
const H = require(path.join(WEB, 'handover.js')), C = require(path.join(WEB, 'test-chooser.js')), R = require(path.join(WEB, 'families', 'registry.js'));

const text = n => (n === null || n === undefined ? '' : typeof n === 'string' ? n : (n.attrs && typeof n.attrs.text === 'string' ? n.attrs.text : '') + (n.kids || []).map(text).join(''));
const find = (n, pred, out = []) => { if (n && typeof n === 'object') { if (pred(n)) out.push(n); (n.kids || []).forEach(k => find(k, pred, out)); } return out; };
const tables = n => find(n, x => x.tag === 'table').map(t => ({ heads: find(t, x => x.tag === 'th').map(text), rows: find(t, x => x.tag === 'tbody')[0].kids.map(tr => tr.kids.map(text)) }));

async function page(opts = {}) {
  const A = await load(), ctx = context();
  for (const f of ['stats.js', 'charts.js']) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  const b = H.build({ cols: COLS(opts.rows), labels: LABELS(), chosen: CHOSEN, options: { order: ['Female', 'Male'] } });
  if (b.ok !== true) return { refused: b };
  const adapter = await ctx.TallyEngineAdapter.run(A, b);
  if (adapter.ok === false) return { refused: adapter };
  const result = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: 'Weight', unit: 'mg', unitShort: 'mg', measureCol: 'Weight (mg)', groupCol: 'Sex', order: ['Female', 'Male'], decimals: 0, entered: 16, out: [], died: [],
      groups: adapter.input.groups, others: [], holder: '' },
    planned: { id: 'mixedanova', test: 'mixedanova', alpha: 0.05, pairs: 1, control: '' }, primary: adapter.primary, robustness: adapter.robustness, means: adapter.means,
    handover: { unit: adapter.unit, left: adapter.left, notes: adapter.notes, warnings: adapter.warnings } });
  const p = { id: 'p-mx', title: 'Sexes by day', plan: { answers: { flow: true }, sealed: null }, result, runs: [] };
  ctx.TallyPlan.diffUnit = u => u;
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: p, save() {} });
  return { tree: { tag: 'div', attrs: {}, kids: host.kids }, adapter, result, ctx, b };
}
const mainOf = t => find(t, n => n.attrs && n.attrs.class === 'rtext')[0];

test('the chooser: one factor between groups and one on every individual is row 40, the mixed between-within ANOVA; every other two-factor repeated design is still refused in plain words', () => {
  const base = { question: 'compare', design: 'paired', factors: 'two', kind: 'continuous', growth: 'no', focus: 'means' };
  const d = C.decide({ ...base, within: 'one' }, { k: 2, positive: true });
  assert.deepEqual([d.row, d.id, d.posthoc], [40, 'mixedanova', 'groups']);
  assert.match(d.why, /groups of different individuals.*each occasion.*interaction.*Huynh-Feldt.*always applied.*Greenhouse-Geisser.*left out and counted/);
  assert.ok(C.BUILT.has('mixedanova')); assert.equal(C.NAMES.mixedanova, 'Mixed between-within ANOVA');
  assert.equal(C.recommendFor({ ...base, within: 'one' }, { k: 2, positive: true }).id, 'mixedanova');
  /* both factors on the same individuals, or nothing said about which: refused as before (row 20) */
  for (const within of [undefined, 'both']) { const no = C.decide({ ...base, within }, { k: 4 });
    assert.deepEqual([no.row, no.id], [20, null]);
    assert.match(no.unsupported, /Two factors both measured repeatedly on the same individuals, more than one factor separating the groups .* need a mixed model\. Tally does not offer one/); }
  /* scores and counts: no rank version, refused; a log scale is not built, said as a caution, never a switch of test */
  assert.deepEqual([C.decide({ ...base, within: 'one', kind: 'ordinal' }, { k: 2 }).id, C.decide({ ...base, within: 'one', focus: 'ranks' }, { k: 2 }).id], [null, null]);
  const lg = C.decide({ ...base, within: 'one', growth: 'yes' }, { k: 2, positive: true });
  assert.equal(lg.id, 'mixedanova'); assert.deepEqual(lg.cautions, ['The mixed between-within ANOVA is run on the values as they are: Tally has no log version of it yet.']);
  for (const t of [d.why, C.decide(base, { k: 4 }).unsupported, lg.cautions[0]]) assert.ok(!/\u2014/.test(t), 'no em dash');
});

test('the family: one test, its input the units by occasions, the report written by the family itself; the plan runs the choice only as chosen', () => {
  assert.equal(R.of('mixedanova').id, 'mixed'); assert.deepEqual(plain(R.test('mixedanova')), { input: { kind: 'repeated' }, extra: [], report: true });
  assert.equal(R.name('mixedanova'), 'Mixed between-within ANOVA');
  const F = R.of('mixedanova'), g = ['Female', 'Male'], c = { id: 'mixedanova', factors: 'one', k: 2 };
  assert.equal(F.plans(c, g), true);
  for (const more of [{ factors: 'two' }, { k: 7 }, { k: 3 }, { log: true }, { start: true }, { blocks: 1 }, { summary: 'mean' }, { slope: true }, { inTurn: true }]) assert.equal(F.plans({ ...c, ...more }, g), false, JSON.stringify(more));
  const tr = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k]);
  assert.equal(F.planWords('mixedanova', {}, tr), "Mixed between-within ANOVA with the Huynh-Feldt correction, then the groups compared at each occasion with Holm's correction, two-sided");
  assert.deepEqual(F.planCount('mixedanova', { alpha: 0.05 }, tr), { level: 'Significance level 0.05: the groups, the occasions and their interaction', comparisons: 'The groups at each occasion, Holm-adjusted' });
});

test('the hand-over: one row per reading becomes the engine\'s columns; the groups in the plan\'s order, the days in order; 16 larvae from 112 rows', () => {
  const b = H.build({ cols: COLS(), labels: LABELS(), chosen: CHOSEN, options: { order: ['Male', 'Female'] } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  assert.deepEqual(plain(b.options), { order: ['Male', 'Female'], occasions: ['1', '2', '3', '4', '5', '6', '7'] });
  assert.deepEqual([b.input.response.length, new Set(b.input.unit).size, b.input.response[0], b.input.unit[0], b.input.occasion[6]], [112, 16, 1089, 'F01', '7']);
  assert.deepEqual(plain(b.unit), { level: 'one', column: 'Larva', n: 16, rows: 112 });
  assert.deepEqual(plain(b.columns), { group: 1, measure: 3, id: 0, unit: 0, date: 2, names: ['Sex', 'Day'] });
  /* refusals, by code: no date column; one column per day (not read yet); a group with one larva; a comparison group */
  const noDate = LABELS(); noDate.cols[2].role = 'none';
  assert.deepEqual([H.build({ cols: COLS(), labels: noDate, chosen: CHOSEN, options: {} }).reason, H.build({ cols: COLS(), labels: noDate, chosen: CHOSEN, options: {} }).detail], ['label_missing', 'date']);
  const noGroup = LABELS(); noGroup.cols[1].role = 'none';
  assert.deepEqual([H.build({ cols: COLS(), labels: noGroup, chosen: CHOSEN, options: {} }).reason, H.build({ cols: COLS(), labels: noGroup, chosen: CHOSEN, options: {} }).detail], ['label_missing', 'given']);
  const one = H.build({ cols: COLS(CSV.slice(1).filter(r => r[1] === 'Female' || r[0] === 'M01')), labels: LABELS(), chosen: CHOSEN, options: {} });
  assert.deepEqual([one.reason, plain(one.detail)], ['fewer_than_2_units_per_group', { group: 'Male', units: 1, level: 'one' }]);
  assert.equal(H.build({ cols: COLS(), labels: LABELS(), chosen: CHOSEN, options: { control: 'Female' } }).reason, 'control_not_a_group');
  assert.equal(H.build({ cols: COLS(), labels: LABELS(), chosen: CHOSEN, options: { order: ['Female', 'Other'] } }).reason, 'order_not_the_groups');
});

test('a larva missing one day is left out whole and counted; the others are analysed', async () => {
  const rows = CSV.slice(1).map(r => (r[0] === 'M03' && r[2] === '5' ? [r[0], r[1], r[2], ''] : r));
  const { adapter, tree, b } = await page({ rows });
  assert.deepEqual(plain(b.unit), { level: 'one', column: 'Larva', n: 15, rows: 105, leftMissing: 1 });
  const pr = adapter.primary.result;
  assert.deepEqual([pr.counts.units, pr.counts.byGroup, pr.counts.readings], [15, [8, 7], 105]);
  assert.equal(find(tree, n => n.attrs && n.attrs['data-missing'] === '1').map(text)[0], '1 larva left out: a value is missing');
  assert.ok(text(find(tree, n => n.tag === 'details')[0]).includes('1 without a value on every occasion'));
  assert.ok(text(find(tree, n => n.tag === 'details')[0]).includes('105 readings of 15 larvae'));
});

test('the Result page: the sentence names the test and gives the three tests, the table has the groups at each day with Holm P, each check says what was found', async () => {
  const { tree, adapter } = await page(), pr = adapter.primary.result, main = mainOf(tree), t = text(find(main, n => n.tag === 'p')[0]);
  assert.equal(pr.ok, true);
  assert.deepEqual([pr.test.type, pr.test.correction, pr.test.alpha, pr.effect.family.adjustment, pr.effect.family.size], [3, 'huynh_feldt_lecoutre', 0.05, 'holm', 7]);
  assert.equal(R.of('mixedanova').plannedAs({ alpha: 0.05 }, pr), true); assert.equal(R.of('mixedanova').plannedAs({ alpha: 0.01 }, pr), false);
  /* plain words (job plain-words, 6 Dec 2026): each finding with its P; the F tests, the correction and Holm are in All the details */
  assert.match(t.replace(/\u00a0/g, ' '), /^The change in weight over the 7 occasions differed between the 2 groups \(P < 0\.001\)\. There was a significant main effect of sex \(P = 0\.010\)\. There was a significant main effect of day \(P < 0\.001\)\. Partial η² of the interaction = 0\.50 \(95% CI 0\.18 to 0\.64\)\. The groups differed at 4 of the 7 occasions \(day 4, 5, 6, 7; largest adjusted P = 0\.040\)./);
  /* the numbers of the sentence are the engine's */
  const I = pr.test.rows.find(r => r.term === 'group:occasion');
  assert.deepEqual([pr.test.epsilon.toFixed(2), I.df.map(d => d.toFixed(2)), I.F.toFixed(1), pr.variance.interaction.partialEtaSquared.toFixed(2)], ['0.40', ['2.37', '33.24'], '13.7', '0.50']);
  const [tab] = tables(main);
  /* changed 5 Dec 2026 (job effect-gaps) on Daniel's words: "every result shows its effect size, always" (28 Nov, Q190) and "There's loads of effect sizes ... specific to the test that was run" (5 Dec): each comparison's Hedges' g, its SD said once */
  assert.deepEqual(tab.heads, ['Day', 'Female: mean (SD) (mg)', 'Male: mean (SD) (mg)', 'Male − Female, 95% CI (mg)', 'Hedges’ g, 95% CI', 'P (Holm)']);
  assert.equal(tab.rows.length, 7);
  const c4 = pr.effect.contrasts.find(c => c.occasion === '4'), g4 = c4.standardised, m = v => (v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
  assert.deepEqual(tab.rows[3], ['4', '3158.8 (239.8)', '2831.5 (197.6)', '−327.3 (−562.8 to −91.7)', `${m(g4.estimate)} (${m(g4.ci[0])} to ${m(g4.ci[1])})`, '0.040']);
  assert.deepEqual([c4.names, c4.estimate.toFixed(1), c4.df, c4.pHolm.toFixed(3)], [['Male', 'Female'], '-327.3', 14, '0.040']);
  const checks = find(main, n => n.tag === 'p' && n.kids[0] && n.kids[0].tag === 'b').map(text);
  assert.deepEqual(checks.map(c => c.split(':')[0]), ['Sphericity', 'Greenhouse-Geisser correction', 'Normality of the larva means (the test between groups)', 'Normality of the residuals (the tests over the occasions)']);
  assert.equal(checks[0], 'Sphericity: Mauchly W = 0.0018, P < 0.001; Huynh-Feldt correction applied');
  assert.equal(checks[1].replace(/\u00a0/g, ' '), 'Greenhouse-Geisser correction: ε = 0.34; interaction P < 0.001, day P < 0.001; the conclusions agree with Huynh-Feldt.');   /* re-pinned 6 Dec 2026 (plain-words fix round): same numbers, the page's P format; day's P 8.3 × 10⁻³¹ is below the engine's floor */
  assert.equal(checks[2], 'Normality of the larva means (the test between groups): not run. With 16 larvae, this check cannot reliably tell normal from non-normal data.');
  assert.match(checks[3], /^Normality of the residuals \(the tests over the occasions\): consistent with a normal distribution \(Shapiro-Wilk W = 0\.99, P = 0\.79\)\.$/);
  assert.ok(!/\u2014/.test(text(tree)), 'no em dash on the page');
});

test('the figure: each group\'s mean with its 95% CI on each day, one line a group, no single values; the caption says what the marks are', async () => {
  const { tree, adapter } = await page(), fig = find(tree, n => n.tag === 'figure')[0], svg = find(fig, n => n.attrs && n.attrs.class === 'svgbox')[0].attrs.svg;
  assert.equal((svg.match(/<polyline /g) || []).length, 2, 'one line for each sex');
  assert.equal((svg.match(/<circle /g) || []).length, 7 + 1, 'seven means of the first group and its mark in the key');
  assert.equal((svg.match(/<rect /g) || []).length, 7 + 1);
  assert.equal((svg.match(/<path /g) || []).length, 14, 'an interval for each of the 14 means');
  assert.ok(svg.includes('>Female</text>') && svg.includes('>Male</text>') && svg.includes('>Day</text>') && svg.includes('>Weight (mg)</text>'));
  assert.ok(!/<script|onload|href/i.test(svg));
  assert.equal(text(find(fig, n => n.tag === 'figcaption')[0]), 'Figure 1. Weight (mg) by day and sex (n = 8 larvae per group). Marks are means, joined by a line for each group; bars are the 95% CI of each mean. Every larva was measured on each occasion.');
  assert.equal(adapter.input.groups.every(g => g.values.length === 8), true, 'the pages count 8 larvae a group');
});

test('All the details: the descriptives of the 14 cells, the three tests with every P and partial eta squared, and how the groups were compared', async () => {
  const { tree } = await page(), d = find(tree, n => n.tag === 'details')[0], T = tables(d), all = text(d);
  assert.deepEqual(T[0].heads, ['Sex', 'Day', 'n', 'Mean (mg)', 'SD (mg)', '95% CI of mean (mg)']);
  assert.equal(T[0].rows.length, 14); assert.deepEqual(T[0].rows[0], ['Female', '1', '8', '1109.3', '71.0', '1049.9 to 1168.6']);
  assert.equal(T.length, 1, 'two groups: the comparisons are in the table of the page, the tests are rows of text');
  const dts = find(d, n => n.tag === 'dt').map(text), dds = find(d, n => n.tag === 'dd').map(text), at = k => dds[dts.indexOf(k)];
  assert.equal(at('Sex × Day').replace(/\u00a0/g, ' '), 'F(2.37, 33.24) = 13.72, P < 0.001 (1.9 × 10⁻⁵); uncorrected P < 0.001 (8.4 × 10⁻¹¹); Greenhouse-Geisser P < 0.001 (6.4 × 10⁻⁵); partial η² = 0.50 (95% CI 0.18 to 0.64)');   /* re-pinned 6 Dec 2026 (plain-words fix round): same numbers, the page's P format; day's P 8.3 × 10⁻³¹ is below the engine's floor */
  assert.equal(at('Sex'), 'F(1, 14) = 8.84, P = 0.010; partial η² = 0.39 (95% CI 0.03 to 0.63)');
  assert.equal(at('Day').replace(/\u00a0/g, ' '), 'F(2.37, 33.24) = 1831.23, P < 0.001 (< 1 × 10⁻¹⁵); uncorrected P < 0.001 (8.6 × 10⁻⁸⁷); Greenhouse-Geisser P < 0.001 (8.3 × 10⁻³¹); partial η² = 0.99 (95% CI 0.98 to 0.99)');   /* re-pinned 6 Dec 2026: same numbers, P 1.1 × 10⁻³⁵ below the engine's floor */
  for (const s of ['112 readings of 16 larvae', 'Type III; the group tested between the larvae, the occasion and the interaction within them', 'Huynh-Feldt ε (at most 1)0.396', 'Greenhouse-Geisser ε0.338', 'None for a missing value',
    'Each comparison of groups uses the spread of that occasion alone, pooled over the groups (t with 14 degrees of freedom); P is Holm-adjusted over all 7 comparisons, the intervals are not adjusted.']) assert.ok(all.includes(s), s);
});

test('the report: Methods, Results, the figure caption and the supplementary rows are the family\'s own words, with the Result page\'s numbers', async () => {
  const { adapter } = await page(), W = require(path.join(WEB, 'report-writer.js'));
  const plan = { title: 'Silkworm sexes by day (simulated)', species: 'silkworm', latin: 'Bombyx mori', unit: { one: 'larva', many: 'larvae' }, housing: 'alone', factor: { one: 'sex', many: 'sexes' }, measures: [{ key: 'm3', name: 'Weight', unit: 'mg', decimals: 0 }] };
  const data = { entered: 16, ids: 'F01 to M08', table: { columns: [{ name: 'Larva' }, { name: 'Sex' }, { name: 'Day' }, { name: 'Weight', unit: 'mg', decimals: 0 }], rows: CSV.slice(1) }, measured: ['Weight'] };
  const rep = W.report(plan, { m3: adapter }, data), si = W.si(plan, { m3: adapter }, data), flat = v => (Array.isArray(v) ? v.map(x => (typeof x === 'string' ? x : x.text)).join('') : String(v));
  const sec = (doc, id) => doc.sections.find(s => s.id === id);
  assert.equal(flat(sec(rep, 'methods').paragraphs[0]), 'Sixteen silkworm larvae (Bombyx mori) were studied, 8 in each of 2 groups (Female and Male), each measured on 7 occasions (day 1, 2, 3, 4, 5, 6, 7). Each larva was kept alone, so the larva was the unit of analysis. All 112 readings of the 16 larvae were used. Weight was analysed with mixed between-within ANOVA in Tally.');   /* re-pinned 6 Dec 2026: the Methods wording of main, the same numbers */
  const res = sec(rep, 'results');
  /* changed 5 Dec 2026 (job effect-gaps) on Daniel's words: "every result shows its effect size, always" (28 Nov, Q190): each comparison's Hedges' g, its SD said once */
  assert.deepEqual(res.tables.map(t => t.columns), [['Day', 'Female: mean (SD) (mg)', 'Male: mean (SD) (mg)', 'Male − Female, 95% CI (mg)', 'Hedges’ g, 95% CI', 'P (Holm)'], ['Effect', 'F (df)', 'P', 'Partial η² (95% CI)']]);
  assert.match(flat(res.paragraphs[0]), /Hedges’ g and the 95% CIs of the differences, which are not adjusted for multiple comparisons, are in the table\.$/);
  assert.deepEqual(res.tables[1].rows[0], ['Sex × Day', '13.72 (2.37, 33.24)', '<\u00a00.001', '0.50 (0.18 to 0.64)']);
  assert.match(flat(res.paragraphs[0]), /^The change in weight over the 7 occasions differed between the 2 groups \(mixed between-within ANOVA with Huynh-Feldt correction, ε = 0\.40; sex.×.day interaction: F\(2\.37, 33\.24\).=.13\.7, P.<.0\.001\)\. There was a significant main effect of sex/);
  assert.ok(res.paragraphs[0].some(x => x && x.italic && x.text === 'P'), 'P is set in italics');
  assert.equal(rep.figure.caption, 'Weight (mg) by day and sex (n = 8 larvae per group). Marks are means, joined by a line for each group; bars are the 95% CI of each mean. Every larva was measured on each occasion.');
  const rows = id => Object.fromEntries(sec(si, id).rows.map(r => [r.label, flat(r.value)]));
  assert.match(rows('how').Test, /^Mixed between-within ANOVA \(Type III sums of squares\): the sex is tested between the larvae, the occasion and the sex by occasion interaction within them, with the Huynh-Feldt correction always applied\. Then the groups are compared at each occasion, with Holm’s adjustment over all the comparisons\./);
  const ck = rows('checks');
  assert.deepEqual(Object.keys(ck), ['Independence', 'Sphericity', 'Greenhouse-Geisser correction', 'Normality of the larva means (the test between groups)', 'Normality of the residuals (the tests over the occasions)', 'Several comparisons', 'Missing values']);
  assert.equal(ck.Sphericity, 'Mauchly W = 0.0018, P < 0.001; Huynh-Feldt correction applied');
  assert.equal(ck['Greenhouse-Geisser correction'].replace(/\u00a0/g, ' '), 'ε = 0.34; interaction P < 0.001, day P < 0.001; the conclusions agree with Huynh-Feldt');
  assert.match(ck['Several comparisons'], /^The groups are compared at each of 7 occasions \(7 comparisons\)/);
  assert.match(rows('effect').Differences, /Hedges’ g is the difference over the SD of that occasion pooled over the groups/);
  assert.match(rows('effect')['Partial eta squared'], /^Interaction 0\.50 \(95% CI 0\.18 to 0\.64\); sex 0\.39 \(95% CI 0\.03 to 0\.63\); occasion 0\.99 \(95% CI 0\.98 to 0\.99\)\./);
  assert.equal(flat(si.table.title), 'Table S1. The 112 readings of the larvae: weight.');
  /* the family's own Figure 1 for the report */
  const fig = R.of('mixedanova').reportDoc.draw({ plan, results: { m3: adapter }, test: { id: 'mixedanova' } }, 183, { tr: (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k]) });
  assert.equal(fig.ok, true); assert.deepEqual(fig.page, { w: 120, h: 75 }); assert.match(fig.svg, /^<svg width="120mm" height="75mm" viewBox="0 0 480 300"/);
  assert.ok(!/\u2014/.test(JSON.stringify([rep, si])), 'no em dash in the report');
});

test('the pages before the run: the columns, the groups, how many were measured on every occasion, and the conditions of the test', () => {
  const tr = (t, v) => t.replace(/\{(\w+)\}/g, (_, k) => v[k]), trn = (n, one, many) => (n === 1 ? one : many).replace('{n}', n);
  const rows = CSV.slice(1).map(r => ({ id: r[0], group: r[1], occasion: r[2], value: r[3], holder: '', mark: null }));
  rows.filter(x => x.id === 'M03').forEach(x => { x.unused = true; });   /* as gather marks a larva without a value on every day */
  const d = { rows, order: ['Female', 'Male'], occasions: ['1', '2', '3', '4', '5', '6', '7'], groupCol: 'Sex', occasionCol: 'Day', measureCol: 'Weight (mg)' };
  const s = R.of('mixedanova').screen(d, { id: 'mixedanova' }, { tr, trn });
  assert.deepEqual([s.card, s.title], ['Compare groups over time', 'Compare groups over time']);
  assert.deepEqual(s.heads, ['Columns', 'Groups', 'Measured on every occasion, per group', 'Occasions', 'Left out or died']);
  assert.deepEqual(s.cells, ['Sex, Day, Weight (mg)', 'Female, Male', '8, 7', '1, 2, 3, 4, 5, 6, 7', '1 without a value on every occasion']);
  assert.deepEqual(s.checks, [[true, '2 groups, different ones in each (2 to 6 groups)'], [true, '7 occasions (3 to 10)'], [true, 'At least 2 in each group measured on every occasion'], [true, 'One value for each one on each occasion'], [true, 'Numeric values']]);
  const few = R.of('mixedanova').screen({ ...d, rows: rows.filter(x => x.group === 'Female' || x.id === 'M01'), occasions: ['1', '2'] }, { id: 'mixedanova' }, { tr, trn });
  assert.deepEqual(few.checks.map(c => c[0]), [true, false, false, true, true]);
});

test('three groups: the means in the table, each pair of groups at each occasion in All the details', async () => {
  const A = await load(), rows = [];
  ['A', 'B', 'C'].forEach((g, j) => { for (let i = 1; i <= 4; i++) for (let d = 1; d <= 3; d++) rows.push([g + i, g, String(d), String(10 + d * (j + 1) + i + ((d * i + j) % 3))]); });
  const b = H.build({ cols: CSV[0].map((name, j) => ({ name, cells: rows.map(r => r[j]) })), labels: LABELS(), chosen: { ...CHOSEN, k: 3 }, options: {} });
  assert.equal(b.ok, true);
  const pr = A.mixedanova(b.input, b.options);
  assert.deepEqual([pr.ok, pr.levels.group, pr.effect.contrasts.length, pr.effect.family.size], [true, ['A', 'B', 'C'], 9, 9]);
});

test('too few larvae for the days (N - g < k - 1): nothing is run, and the Result page and the report say why in one plain line', async () => {
  const tr = (s, v = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)), trn = (n, one, many, v = {}) => tr(n === 1 ? one : many, { n, ...v });
  const rows = CSV.slice(1).filter(r => ['F01', 'F02', 'M01', 'M02', 'M03'].includes(r[0])).map(r => (r[0] === 'M03' && r[2] === '5' ? [r[0], r[1], r[2], ''] : r));
  const A = await load(), ctx = context();
  const b = H.build({ cols: COLS(rows), labels: LABELS(), chosen: CHOSEN, options: { order: ['Female', 'Male'] } });
  assert.equal(b.ok, true, b.reason);
  const x = await ctx.TallyEngineAdapter.run(A, b), pr = x.primary.result;
  assert.deepEqual([pr.ok, pr.reason, pr.counts.units, pr.counts.unitsNeeded], [false, 'too_few_units_for_occasions', 4, 8]);
  assert.equal(ctx.TallyEngineAdapter.noResultWords(b, x, { one: 'larva', many: 'larvae' }, tr, trn),
    'No test was run: with 4 larvae in 2 groups, Tally cannot test the change over 7 occasions, which needs at least 8 larvae. 1 larva was left out for a missing value.');
});

test('one day following exactly from another (day 2 = day 1 + 100 mg for every larva): nothing is run, one plain line says why', async () => {
  const tr = (s, v = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)), trn = (n, one, many, v = {}) => tr(n === 1 ? one : many, { n, ...v });
  const d1 = new Map(CSV.slice(1).filter(r => r[2] === '1').map(r => [r[0], +r[3]]));
  const rows = CSV.slice(1).map(r => (r[2] === '2' && r[3] !== '' ? [r[0], r[1], r[2], String(d1.get(r[0]) + 100)] : r));
  const A = await load(), ctx = context();
  const b = H.build({ cols: COLS(rows), labels: LABELS(), chosen: CHOSEN, options: { order: ['Female', 'Male'] } });
  assert.equal(b.ok, true, b.reason);
  const x = await ctx.TallyEngineAdapter.run(A, b);
  assert.equal(x.primary.result.reason, 'covariance_singular');
  assert.equal(ctx.TallyEngineAdapter.noResultWords(b, x, { one: 'larva', many: 'larvae' }, tr, trn),
    'No test was run: the readings at one occasion follow exactly, or almost exactly, from the others, so the change over occasions cannot be tested.');
});
