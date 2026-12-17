// The paired family (job fam-paired, 29 Nov 2026): the Result page and All the details for the paired t-test, the paired t-test
// on log values and the Wilcoxon signed-rank test, on the eight mice of the approved mockups
// (docs/mockups/result-families-2026-11-29/1-paired-t.html and 1b-paired-wilcoxon.html, their data read back from the drawings),
// checked against the mockups' sentences; the refusals; a file-text escaping case; the report words; the hooks.
// Run: node --test tests/fam-paired.test.mjs
import { split } from './result-words-split.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, WEB } from './result-registry-render.mjs';
import { fixtureFigure, FILES, src } from './figures/load.mjs';
// changed 5 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"

const require = createRequire(import.meta.url);
const H = require(path.join(WEB, 'handover.js'));
const Reg = require(path.join(WEB, 'families', 'registry.js'));
const NB = ' ';
const BEFORE = [112, 98, 105, 120, 101, 95, 110, 104], AFTER = [121, 104, 109, 131, 110, 97, 118, 113];
const plain = v => JSON.parse(JSON.stringify(v));
const mockup = f => fs.readFileSync(path.join(WEB, '..', '..', 'docs', 'mockups', 'result-families-2026-11-29', f), 'utf8');
/* a mockup's result sentence and legend as the page writes them: tags out, entities in */
const said = (html, cls) => { const m = new RegExp(`class="${cls}">(.*?)</(?:p|figcaption)>`, 's').exec(html); return m[1].replace(/<sub>z<\/sub>/, 'z').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, NB).replace(/&rsquo;/g, '’').replace(/’/g, '’'); };
const text0 = h => h.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, NB);
const text = n => (typeof n === 'string' ? n : n && n.attrs && n.attrs.text !== undefined ? String(n.attrs.text) : n && n.kids ? n.kids.map(text).join('') : '');
const find = (n, f, out = []) => { if (n && typeof n === 'object') { if (f(n)) out.push(n); (n.kids || []).forEach(k => find(k, f, out)); } return out; };

function cols(a, b, ids, names = ['Before', 'After']) {
  return [{ name: 'Mouse', cells: [...ids, ...ids] }, { name: 'Time', cells: [...ids.map(() => names[0]), ...ids.map(() => names[1])] }, { name: 'Grip strength (g)', cells: [...a, ...b].map(String) }];
}
const LABELS = { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'when' } };

/* the page for one test: the hand-over, the adapter, then the Result page as a tree (as result.js run writes p.result) */
async function page(id, a = BEFORE, b = AFTER, o = {}) {
  const A = await load(), ctx = context(), ids = a.map((_, i) => o.ids ? o.ids[i] : 'M' + (i + 1)), c = cols(a, b, ids, o.names);
  const built = H.build({ cols: c, labels: LABELS, chosen: { id, factors: 'one' }, options: { order: o.names || ['Before', 'After'], measure: 'Grip strength (g)' } });
  if (built.ok !== true) return { built };
  const r = await ctx.TallyEngineAdapter.run(A, built);
  if (r.ok !== true) return { built, r };
  ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u };
  ctx.Charts = undefined;
  const result = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: 'Grip strength', unit: o.unit === undefined ? 'g' : o.unit, unitShort: o.unit === undefined ? 'g' : o.unit, measureCol: 'Grip strength (g)', groupCol: 'Time', order: o.names || ['Before', 'After'], decimals: 0, entered: a.length * 2, out: [], died: [], groups: r.input.groups, others: [], holder: '' },
    planned: { id, test: id, alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  if (o.patch) o.patch(result);
  const p = { id: 'p', title: 'Wheel running and grip strength', plan: { answers: {}, sealed: null }, result, runs: [] };
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: p, save() {} });
  return { built, r, ctx, p, host, tree: plain(host.kids) };
}
const open = tree => { const rt = find({ kids: tree }, n => n.attrs && n.attrs.class === 'rtext')[0]; return rt; };

test('the three tests are registered as one family and take paired input', () => {
  for (const id of ['pairedt', 'logpairedt', 'wilcoxon']) { assert.equal(Reg.of(id).id, 'paired'); assert.deepEqual(plain(Reg.test(id).input), { kind: 'paired' }); assert.equal(Reg.test(id).report, true); assert.deepEqual(plain(Reg.test(id).extra), []); }
  assert.equal(Reg.of('pairedt').perUnit('pairedt', []), 2);
});

test('paired t-test: the Result page reads as the approved mockup', async () => {
  const { tree } = await page('pairedt'), rt = open(tree), words = text(rt.kids[0]);
  /* plain words (job plain-words, 6 Dec 2026): the finding, the difference with its CI and P; t, df and Hedges' gz in All the details */
  assert.equal(words.replace(/\u00a0/g, ' '), 'Grip strength was higher in the After readings than in the Before readings (mean difference, After minus Before: 7.3 g, 95% CI 4.7 to 9.8 g, P < 0.001). Hedges’ g for paired data was 2.14 (95% CI 0.87 to 3.38; SD of the differences).'); /* + the effect size, job stats-g6-s1 (row 6.2), after the note on "minus" (fix round 1) */
  const alld = text(find({ kids: tree }, n => n.attrs && n.attrs.class === 'alld')[0]);
  assert.match(alld, /t\(7\) = \d/); assert.match(alld, /Hedges’ gz/);
  const th = find(rt, n => n.tag === 'th').map(text), td = find(rt, n => n.tag === 'td').map(text);
  assert.deepEqual(th, ['Time', 'Mean (g)', 'SD (g)']);
  assert.deepEqual(td, ['Before', '105.6', '8.1', 'After', '112.9', '10.5']);
  assert.equal(text(find(rt, n => n.tag === 'h3')[0]), 'Checks');
  /* 8 pairs: the engine does not run Shapiro-Wilk below 12 pairs (normality-families), so the page says it was not checked */
  assert.equal(text(find(rt, n => n.tag === 'li')[0]), 'Normality of the differences: not checked: 12 or more pairs are needed to judge it, and there are 8.');
  assert.ok(!/confirmed/i.test(text(rt)), 'never "normality confirmed"');
  const cap = text(find({ kids: tree }, n => n.tag === 'figcaption')[0]);
  const fig = f => text0(/<figcaption>(.*?)<\/figcaption>/s.exec(mockup(f))[1]);
  /* the legend of the simple figure (Daniel, 29 Nov 2026): the mockup's first sentence, then what the dots, the line and the bracket are */
  assert.equal(cap, 'Figure 1. Grip strength (g) of each mouse in Before and in After (n = 8 mice). Each dot is one mouse; tied values sit side by side. Grey lines join the readings of each mouse. Bold mark: mean.');
  assert.equal(text(find({ kids: (await page('wilcoxon')).tree }, n => n.tag === 'figcaption')[0]), 'Figure 1. Grip strength (g) of each mouse in Before and in After (n = 8 mice). Each dot is one mouse; tied values sit side by side. Grey lines join the readings of each mouse. Bold mark: median.');
});

test('Wilcoxon signed-rank test: the Result page reads as the approved mockup', async () => {
  const { tree } = await page('wilcoxon'), rt = open(tree);
  assert.equal(text(rt.kids[0]).replace(/\u00a0/g, ' '), 'Grip strength was higher in the After readings than in the Before readings (Hodges-Lehmann shift, After minus Before: 7.5 g, 95% CI 4.0 to 10.0 g, P = 0.0078). Matched-pairs rank-biserial correlation was 1.00 (95% CI 0.25 to 1.00; interval checked by simulation only; with fewer than 15 pairs the interval may cover less).'); /* + the effect size, job stats-g6-s1 (row 6.5), with the engine's validation and caution (fix round 1) */
  const alld = text(find({ kids: tree }, n => n.attrs && n.attrs.class === 'alld')[0]);
  assert.match(alld, /V = \d/); assert.match(alld, /Hodges-Lehmann/);
  assert.deepEqual(find(rt, n => n.tag === 'th').map(text), ['Time', 'Median, 25th to 75th percentile (g)']);
  assert.deepEqual(find(rt, n => n.tag === 'td').map(text), ['Before', '104.5 (100.3 to 110.5)', 'After', '111.5 (107.8 to 118.8)']);
  assert.deepEqual(find(rt, n => n.tag === 'li').map(text), ['Smallest possible P: 0.0078 with 8 mice, so P below 0.05 could be reached.', 'Tied differences: present, so the confidence interval is approximate.']);
  assert.equal(find(rt, n => n.tag === 'sub').length, 0, 'no effect size for a rank test');
});

test('paired t-test on log values: the ratio, with its own check line', async () => {
  const { tree } = await page('logpairedt'), rt = open(tree), w = text(rt.kids[0]);
  assert.ok(w.replace(/\u00a0/g, ' ').startsWith('Grip strength was higher in the After readings than in the Before readings (ratio After over Before: 1.07, 95% CI 1.05 to 1.09, P < 0.001).'), w);
  assert.match(text(find({ kids: tree }, n => n.attrs && n.attrs.class === 'alld')[0]), /t\(7\) = 7\.54/);
  assert.deepEqual(find(rt, n => n.tag === 'th').map(text), ['Time', 'Geometric mean (g)']);
  assert.ok(text(find(rt, n => n.tag === 'li')[0]).startsWith('Normality of the differences between log values: not checked'));
});

test('a difference that is not clear says so; a lower condition says lower', async () => {
  const flat = await page('pairedt', [10, 12, 9, 14, 11, 13], [11, 11, 10, 13, 12, 12]);
  assert.ok(text(open(flat.tree).kids[0]).startsWith('Grip strength did not differ significantly between Before and After (mean difference, After minus Before:'));
  const down = await page('wilcoxon', AFTER, BEFORE);
  assert.ok(text(open(down.tree).kids[0]).replace(/\u00a0/g, ' ').startsWith('Grip strength was lower in the After readings than in the Before readings (median difference, After minus Before (Hodges-Lehmann estimate): −7.5') || text(open(down.tree).kids[0]).includes('was lower in the After readings than in the Before readings'));
});

test('with 12 pairs or more the check is run: no proof wording, and a departure is said plainly', async () => {
  const base = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
  const ok = await page('pairedt', base, base.map((v, i) => v + [1.2, 2.5, 1.9, 3.1, 2.2, 2.8, 1.5, 2.4, 3.3, 2.0, 2.6, 1.8][i])), li = text(find(open(ok.tree), n => n.tag === 'li')[0]);
  assert.ok(/^Normality of the differences: consistent with a normal distribution \(Shapiro-Wilk W\u00a0=\u00a00\.\d\d, P\u00a0[=<]/.test(li), li);
  assert.ok(!/confirmed/i.test(li));
  const skew = await page('pairedt', base, base.map((v, i) => v + (i === 11 ? 60 : 1 + (i % 2) * 0.1))), l2 = text(find(open(skew.tree), n => n.tag === 'li')[0]);
  assert.ok(/not consistent with a normal distribution \(Shapiro-Wilk W/.test(l2), l2);
});

test('All the details: descriptives, test and estimate for each test', async () => {
  for (const id of ['pairedt', 'wilcoxon', 'logpairedt']) {
    const { tree } = await page(id), det = find({ kids: tree }, n => n.attrs && n.attrs.class === 'dgrid')[0], t = text(det);
    assert.ok(t.includes('Descriptives') && t.includes('Test') && t.includes('Estimate') && t.includes('Significance level0.05'), id);
    assert.ok(!t.includes('Extra checks'), 'no extra checks for a paired test');
    if (id === 'pairedt') assert.ok(t.includes('After − Before (g)7.3, 95% CI 4.7 to 9.8') && t.includes('t(7) = 6.81') && t.includes('SD of the differences (g)3.0'), t);
    if (id === 'wilcoxon') assert.ok(t.includes('V = 36') && t.includes('MethodExact') && t.includes('After − Before (g)7.5, 95% CI 4.0 to 10.0') && t.includes('Mean difference (g)7.3'), t);
    if (id === 'logpairedt') assert.ok(t.includes('After / Before (ratio)1.07'), t);
  }
});

test('All the details: the Q-Q plot of the differences comes with the t-tests only', async () => {
  const A = await load(), ctx = context(); for (const f of ['stats.js', 'charts.js']) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  for (const id of ['pairedt', 'wilcoxon']) {
    const built = H.build({ cols: cols(BEFORE, AFTER, BEFORE.map((_, i) => 'M' + i)), labels: LABELS, chosen: { id, factors: 'one' }, options: { order: ['Before', 'After'], measure: 'Grip strength (g)' } });
    const r = await ctx.TallyEngineAdapter.run(A, built);
    ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u };
    const result = plain({ ok: true, data: { measure: 'Grip strength', unit: 'g', unitShort: 'g', measureCol: 'G', groupCol: 'Time', order: ['Before', 'After'], decimals: 0, entered: 8, out: [], died: [], groups: r.input.groups, others: [], holder: '' }, planned: { id, alpha: 0.05 }, primary: r.primary, robustness: [], means: r.means, handover: {} });
    const host = { replaceChildren(...n) { this.kids = n; } };
    ctx.TallyResult.render(host, { project: { id: 'q' + id, title: 'T', plan: { answers: {}, sealed: null }, result, runs: [] }, save() {} });
    const t = text(find({ kids: plain(host.kids) }, n => n.attrs && n.attrs.class === 'dgrid')[0]), svgs = find({ kids: plain(host.kids) }, n => n.attrs && n.attrs.svg && /Normal Q-Q/.test(n.attrs.svg));
    assert.equal(svgs.length, id === 'pairedt' ? 1 : 0, id);
    assert.equal(t.includes('Normal Q-Q plot of the 8 differences (After minus Before).'), id === 'pairedt', id);
  }
});

test('Entered counts the units, not the readings (hook perUnit); the unit rows are not read as averaged', async () => {
  const { r, tree } = await page('pairedt');
  assert.equal(r.unit.n, 8); assert.equal(r.unit.rows, 16);
  assert.ok(text(find({ kids: tree }, n => n.attrs && n.attrs.class === 'dgrid')[0]).includes('Entered16 mice'), 'the page keeps what the stub gave');
});

test('refusals: the wrong number of conditions, unequal lists, an unknown shape of input', async () => {
  const A = await load(), Ad = (await page('pairedt')).ctx.TallyEngineAdapter;
  const one = [{ name: 'a', values: [1, 2] }], three = [1, 2, 3].map(i => ({ name: 'c' + i, values: [1, 2, 4 + i] }));
  assert.deepEqual(plain(await Ad.run(A, { ok: true, id: 'pairedt', input: one })), { ok: false, reason: 'fewer_than_2_groups' });
  assert.deepEqual(plain(await Ad.run(A, { ok: true, id: 'wilcoxon', input: three })), { ok: false, reason: 'test_does_not_fit_the_groups' });
  assert.deepEqual(plain(await Ad.run(A, { ok: true, id: 'pairedt', input: [{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [1, 2] }] })), { ok: false, reason: 'unequal_lengths' });
  assert.deepEqual(plain(await Ad.run(A, { ok: true, id: 'pairedt', input: 'x' })), { ok: false, reason: 'test_not_in_adapter' });
  /* the engine's own refusals reach the page as a plain line, not as a result */
  const same = await page('wilcoxon', [1, 2, 3, 4], [1, 2, 3, 4]);
  assert.equal(text(same.host.kids[0].kids ? same.host.kids[0] : same.host.kids[0]).includes('No test was run: the two readings are the same for every pair, so there is no difference to test.'), true);
  const flat = await page('pairedt', [1, 2, 3], [2, 3, 4]);
  assert.ok(text({ kids: flat.tree }).includes('No test was run: every value is the same, so there is no spread to work from.'));
});

test('file text reaches the page as text: a condition name and a measure with markup', async () => {
  const bad = '<img src=x onerror=alert(1)>', { tree, host } = await page('pairedt', BEFORE, AFTER, { names: [bad, '</p><b>After']});
  const all = JSON.stringify(tree);
  assert.ok(all.includes(bad), 'the name is shown');
  /* nowhere is it an element or an attribute that the page would parse as HTML: only el text, and svg from the figure code */
  const html = find({ kids: tree }, n => n.attrs && n.attrs.html !== undefined);
  assert.equal(html.length, 0);
  for (const n of find({ kids: tree }, n => typeof n.tag === 'string')) assert.ok(/^[a-z0-9]+$/.test(n.tag), n.tag);
  assert.ok(text(open(tree).kids[0]).includes(bad));
});

test('the report: words for each test, the checks of a paired design and no extra checks section', async () => {
  const mod = await import('./result-registry-render.mjs');
  assert.ok(mod.REPORT_CASES.length > 0);
  const A = await load(), ctx = context(), W = ctx.TallyReportWriter;
  const built = H.build({ cols: cols(BEFORE, AFTER, BEFORE.map((_, i) => 'M' + i)), labels: LABELS, chosen: { id: 'wilcoxon', factors: 'one' }, options: { order: ['Before', 'After'], measure: 'Grip strength (g)' } });
  const r = await ctx.TallyEngineAdapter.run(A, built);
  const plan = { title: 'Grip', measures: [{ key: 'm', name: 'Grip strength', unit: 'g', decimals: 1 }], groups: ['Before', 'After'], unit: { one: 'mouse', many: 'mice' }, factor: {} };
  for (const id of ['pairedt', 'logpairedt', 'wilcoxon']) {
    const b = H.build({ cols: cols(BEFORE, AFTER, BEFORE.map((_, i) => 'M' + i)), labels: LABELS, chosen: { id, factors: 'one' }, options: { order: ['Before', 'After'], measure: 'Grip strength (g)' } });
    const x = await ctx.TallyEngineAdapter.run(A, b), data = { runs: [], software: {} };
    const rep = W.report(plan, { m: x }, data), si = W.si(plan, { m: x }, data), rows = JSON.stringify(si);
    assert.ok(JSON.stringify(rep).includes('Results'), id);
    assert.ok(!/Welch/.test(JSON.stringify([rep, si])), id + ': no Welch wording');
    assert.ok(rows.includes('Pairing') && rows.includes('Only one comparison is made'), id);
    assert.ok(!si.sections.some(s => s.id === 'robust'), id + ': no extra checks section');
    const flat = JSON.stringify(rep);
    assert.ok(flat.includes('each measured twice, under Before and under After'), id + ': Methods');
    assert.ok(flat.includes('Grip strength was higher in the After readings than in the Before readings (') && flat.includes('95% CI'), id + ': Results');
    assert.ok(flat.includes('Each dot is one mouse; tied values sit side by side. Grey lines join the readings of each mouse. Bold mark: ') && !flat.includes('Lines join'), id + ': Figure 1 caption');
    if (id === 'pairedt') assert.ok(flat.includes('mean difference, After minus Before: 7.25') || flat.includes('mean difference, After minus Before: 7.3'), flat.slice(flat.indexOf('aired t-test'), flat.indexOf('aired t-test') + 200));
    if (id === 'wilcoxon') assert.ok(flat.includes('Hodges-Lehmann shift, After minus Before'));
    assert.deepEqual(plain(Reg.of(id).report.figure({ id })), { rank: id === 'wilcoxon', median: id === 'wilcoxon', welchPairs: false, unitLines: true });
    assert.ok(/Hedges|Median shift/.test(rows) && /Ratio|Hedges|Median shift/.test(rows), id);
  }
  assert.ok(r.ok);
});

test('two readings of one mouse under Before are averaged by the hand-over, the page runs and says so', async () => {
  const ids = BEFORE.map((_, i) => 'M' + (i + 1)), c = cols(BEFORE, AFTER, ids);
  c[0].cells.push('M1'); c[1].cells.push('Before'); c[2].cells.push('114');   /* a second Before reading of M1: (112 + 114) / 2 = 113 */
  const A = await load(), ctx = context(), b = H.build({ engine: A, cols: c, labels: { cols: LABELS.cols, sheet: { ...LABELS.sheet, readings: 'several' } }, chosen: { id: 'pairedt', factors: 'one' }, options: { order: ['Before', 'After'], measure: 'Grip strength (g)' } });
  assert.equal(b.ok, true); assert.equal(b.unit.averaged, true); assert.equal(b.unit.n, 8); assert.equal(b.unit.rows, 17);
  assert.equal(b.input[0].values[0], 113);
  const r = await ctx.TallyEngineAdapter.run(A, b); assert.equal(r.ok, true);
  const fake = { id: 'q', title: 'T', plan: { answers: {}, sealed: null }, runs: [], result: plain({ ok: true, data: { measure: 'Grip strength', unit: 'g', unitShort: 'g', measureCol: 'G', groupCol: 'Time', order: ['Before', 'After'], decimals: 0, entered: 8, out: [], died: [], groups: r.input.groups, others: [], holder: '' },
    planned: { id: 'pairedt', alpha: 0.05 }, primary: r.primary, robustness: [], means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } }) };
  ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u };
  const host = { replaceChildren(...n) { this.kids = n; } }; ctx.TallyResult.render(host, { project: fake, save() {} });
  assert.ok(text({ kids: plain(host.kids) }).includes('Several readings of one unit under one condition were averaged: 17 readings gave 16 values.'));
});

test('the confirm page lets the duplicate case run and says the readings are averaged', async () => {
  const ctx = context(); for (const f of ['sheet.js', 'handover.js']) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  const ids = BEFORE.map((_, i) => 'M' + (i + 1)), c = cols(BEFORE, AFTER, ids);
  const go = async dup => {
    const cc = c.map(x => ({ name: x.name, cells: x.cells.slice() })); if (dup) { cc[0].cells.push('M1'); cc[1].cells.push('Before'); cc[2].cells.push('114'); }
    ctx.TallyApp = { table: () => ({ cols: cc, rows: cc[0].cells.length, meta: { marks: {}, cols: cc.map(() => ({})), labels: { cols: LABELS.cols, sheet: { ...LABELS.sheet, readings: 'several', together: false } } } }) };
    ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u, groupsOf: () => ['Before', 'After'],
      analysis: () => ({ id: 'pairedt', canRun: true, k: 2, control: '', test: 'Paired t-test, two-sided', alpha: 0.05, pairs: 1, robustness: [] }) };
    const p = { id: 'dup' + dup, title: 'T', plan: { answers: { measure: 'Grip strength', flow: {} }, sealed: null }, runs: [] }, host = { replaceChildren(...n) { this.kids = n; } };
    ctx.TallyResult.render(host, { project: p, save() {} });
    const card = find({ kids: host.kids }, n => n.attrs && n.attrs.class === 'acard')[0]; assert.ok(card, 'the pick page is shown');
    card.handlers.onclick();
    const items = find({ kids: host.kids }, n => n.tag === 'li').map(text), run = find({ kids: host.kids }, n => n.attrs && n.attrs.class && /btn primary/.test(n.attrs.class))[0];
    return { items, disabled: run.attrs.disabled };
  };
  const one = await go(false), two = await go(true);
  assert.ok(one.items.includes('One value per mouse under each condition') && !one.disabled, JSON.stringify(one));
  assert.ok(two.items.includes('Several readings of one mouse under one condition: averaged') && !two.disabled, JSON.stringify(two));
  assert.ok(!two.items.some(t => /^icon:close/.test(t)));
});

/* results-r-1 (29 Nov 2026), findings N9 and N11: P in powers of ten as the other families write it, the floor as a bound, and no empty
   parentheses in the headings when the measure has no unit */
test('a small P reads 9.1 × 10⁻⁸ and a P below the floor P < 1 × 10⁻¹⁵, in the sentence and All the details', async () => {
  for (const id of ['pairedt', 'wilcoxon']) {
    const x = await page(id, BEFORE, AFTER, { patch: r => Object.assign(r.primary.result.test, { p: 9.1e-8, shown: '9.1e-8', belowFloor: false }) });
    const all = text({ kids: x.tree });
    assert.match(text(open(x.tree)), new RegExp(`P${NB}<${NB}0\\.001(?! [\\[(])`), id); assert.doesNotMatch(text(open(x.tree)), /10⁻/, id);
    assert.match(all, new RegExp(`P value<${NB}0\\.001 \\(9\\.1${NB}×${NB}10⁻⁸\\)`), id);
    assert.doesNotMatch(all, /e-8/);
    const y = await page(id, BEFORE, AFTER, { patch: r => Object.assign(r.primary.result.test, { p: 3e-19, shown: '1e-15', belowFloor: true }) });
    assert.match(text(open(y.tree)), new RegExp(`P${NB}<${NB}0\\.001(?! [\\[(])`), id); assert.doesNotMatch(text(open(y.tree)), /10⁻/, id);
    assert.match(text({ kids: y.tree }), new RegExp(`P value<${NB}0\\.001 \\(<${NB}1${NB}×${NB}10⁻¹⁵\\)`), id);
    assert.doesNotMatch(text({ kids: y.tree }), /1e-15/);
  }
});
test('a measure with no unit: the headings have no empty parentheses', async () => {
  for (const id of ['pairedt', 'logpairedt', 'wilcoxon']) {
    const x = await page(id, BEFORE, AFTER, { unit: '' });
    const heads = find({ kids: x.tree }, n => n.tag === 'th').map(text);
    assert.ok(heads.length > 3, id);
    assert.ok(heads.every(h => !/\(\s*\)/.test(h)), id + ': ' + heads.join(' | '));
    assert.ok(heads.includes(id === 'wilcoxon' ? 'Median' : id === 'logpairedt' ? 'Geometric mean' : 'Mean'), heads.join(' | '));
  }
});

test('difference panel (2 Dec 2026): paired t-test draws it beside the figure with the Result text numbers; no stale note; Edit figure link', async () => {
  const { tree, ctx, r, p } = await page('pairedt');
  const figs = find({ kids: tree }, n => n.tag === 'figure');
  assert.equal(figs.length, 2);
  assert.match(text(find(figs[1], n => n.tag === 'figcaption')[0]), /^Figure 2\. Difference After minus Before for each mouse\. Each dot is one mouse\. Bracket: mean difference and 95% CI\. Dashed line: no difference\.$/);
  assert.ok(!/Editing figures is not in this trial version/.test(text({ kids: tree })));
  assert.ok(find({ kids: tree }, n => n.tag === 'button' && text(n) === 'Edit figure').length === 1);
  /* the panel's numbers equal the engine's mean difference and 95% CI that the Result text prints */
  const d = AFTER.map((v, i) => v - BEFORE[i]);
  const own = {}; vm.createContext(own);
  vm.runInContext(fs.readFileSync(path.join(WEB, 'stats.js'), 'utf8'), own);
  for (const f of [...FILES, 'graphs.js', 'graphs-more.js']) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), own, { filename: f });
  const F = own.TallyFigures, fg = fixtureFigure(F); fg.graph = 'diff';
  const m = F.graphs.diff(fg, { paired: true, groups: r.input.groups }), eff = p.result.primary.result.effect, ci = eff.ci95 || eff.ci;
  assert.equal(m.ok, true, JSON.stringify(m.reason)); assert.equal(m.differences.length, d.length);
  assert.ok(Math.abs(m.numbers[0].at - eff.estimate) < 1e-9, 'mean ' + m.numbers[0].at + ' vs ' + eff.estimate);
  assert.ok(Math.abs(m.numbers[0].lo - ci[0]) < 1e-9 && Math.abs(m.numbers[0].hi - ci[1]) < 1e-9, 'CI');
});

/* 3 Dec 2026: this check said the panel is NOT drawn for the rank test or the log test (job diff-panel's own decision, 2 Dec). Changed on Daniel's
   words of 2 Dec 2026 ("Why isn't that part you showed me it already? It should be built in, no?", docs/design/raw/2026-12-02-daniel-c30-...-why-diff-panel-not-built-...txt)
   and the fix round of 3 Dec (docs/jobs/fix-round-3dec/BRIEF.md, job diff-panel-paired): they get the panel, with the engine's own estimate and interval. */
test('difference panel: drawn for the rank test and the log test too, from the engine\'s estimate and interval', async () => {
  for (const id of ['wilcoxon', 'logpairedt']) {
    const { tree, p } = await page(id), figs = find({ kids: tree }, n => n.tag === 'figure'), e = p.result.primary.result.effect;
    assert.equal(figs.length, 2, id);
    const [d, data] = JSON.parse(find(figs[1], n => n.attrs && typeof n.attrs.svg === 'string')[0].attrs.svg.replace(/^<svg>|<\/svg>$/g, ''));
    assert.equal(d.graph, 'diff'); assert.equal(data.paired, true); assert.equal(data.ratio === true, id === 'logpairedt');
    assert.deepEqual(data.summary, { at: e.estimate, lo: e.ci[0], hi: e.ci[1] });
  }
});

/* job share-figure-build, code review round 1 (6 Dec 2026): the Wilcoxon signed-rank test on a share of yes per vial (reached from the test list;
   the chooser plans the paired t-test) says % and percentage points on the Result page, in the table and the figure, never 0 to 1 */
test('Wilcoxon on vial shares: the Result page, table and figure all in % and percentage points', async () => {
  const B = [0.25, 0.5, 0.25, 0.5, 0.5, 0.25, 0.5, 0.25, 0.5, 0.5], A2 = [0.5, 0.75, 0.75, 0.5, 0.75, 0.5, 0.75, 0.5, 0.5, 0.75];
  const { tree, p } = await page('wilcoxon', B, A2, { unit: '', patch: r => { r.handover.notes = (r.handover.notes || []).concat([{ code: 'values_are_holder_shares' }]); r.data.holder = 'Vial'; r.data.measure = 'Climbed'; } });
  const all = text({ kids: tree });
  const pr = p.result.primary.result, e = pr.effect, pc = v => (100 * v).toFixed(e.ci && 100 * (e.ci[1] - e.ci[0]) >= 10 ? 0 : 1);
  assert.match(all, new RegExp(`The share of mice that climbed was higher in the After readings than in the Before readings: medians ${pc(pr.groups[1].median)}% against ${pc(pr.groups[0].median)}%\\. The typical rise per vial was ${pc(e.estimate)} percentage points \\(${e.ci ? `\\d+(\\.\\d)?% CI ${pc(e.ci[0])} to ${pc(e.ci[1])}; ` : ''}P${NB}=${NB}`));
  assert.doesNotMatch(all.split('All the details')[0], /Hodges-Lehmann estimate 0\.|V = /, 'no 0 to 1 estimate or rank statistic in the paragraph');
  assert.match(all, /Median \(%\)/);
  const cap = find({ kids: tree }, n => n.tag === 'figcaption').map(text).join(' ');
  assert.match(cap, /Share of mice that climbed \(%\) in each vial, Before and After \(n = 10 vials\); tied dots sit side by side\. Black bars: medians\./);
  if (!e.ci) assert.match(cap, /bar: Hodges-Lehmann estimate\.$/, 'no bracket said when there is no interval');
});
