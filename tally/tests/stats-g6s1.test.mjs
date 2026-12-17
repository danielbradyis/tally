// Job stats-g6-s1 (10 Dec 2026): Group 6 effect sizes reachable from the result screens (rows 6.1 to 6.6, 6.8, 6.9; 6.7 was already), node part:
// the hand-over and the engine adapter's run of each test, its effect size and interval held against the referenced values (tests/stats-g6s1-data.mjs
// names each reference, the ones the engine tests of docs/STATS-PROGRESS.md rows 6.x read) and against the engine called directly on the same input;
// nested data give n = units (cages), never rows. The page part is tests/stats-g6s1-page.test.mjs.
// Run from tally/: node --test tests/stats-g6s1.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { REF, studentSheet, anovaSheet, mwSheet, mwCagesSheet, pairedtSheet, wxSheet, teSheet, nestSheet, nestFlatSheet, phiGroups, geeInput, groupsSheet, pairedSheet } from './stats-g6s1-data.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} against ${want}`);
const nearAll = (got, want, tol, what) => { assert.ok(Array.isArray(got), what + ': no interval'); assert.equal(got.length, want.length, what + ' length'); want.forEach((w, i) => near(got[i], w, tol, `${what} ${i}`)); };
const plain = v => JSON.parse(JSON.stringify(v));
const build = (c, chosen = {}, options = {}) => H.build({ cols: c.cols, labels: { cols: c.roles, sheet: c.sheet }, chosen: Object.assign({ id: c.id, factors: 'one', k: c.order.length }, chosen), options: Object.assign({ order: c.order }, options), engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return r; };
const call = async (A0, test, input, options) => ({ test, result: await A0[test](input, options) });
const inside = (pt, ci, what) => assert.ok(ci[0] - 1e-12 <= pt && pt <= ci[1] + 1e-12, `${what}: ${pt} outside [${ci}]`);

test('6.1, 6.2 Student\'s t-test: the difference with its CI and Hedges\' g on the pooled SD with its CI, as SciPy', async () => {
  const r = await run(build(studentSheet())), pr = r.primary.result, x = REF.student;
  assert.deepEqual(pr.effect.of, [1, 0]); near(pr.effect.estimate, x.diff, 1e-9, 'difference'); nearAll(pr.effect.ci, x.ci, 1e-9, 'difference CI');
  assert.equal(pr.standardised.kind, 'hedges_g'); assert.equal(pr.standardised.sd, 'pooled');
  near(pr.standardised.estimate, x.g, 1e-9, 'g'); nearAll(pr.standardised.ci, x.gci, 1e-7, 'g CI');
  assert.deepEqual(pr.groups.map(g => g.n), [x.a.length, x.b.length], 'n per group');
});

test('6.3 one-way ANOVA: omega squared, its formula from the data, inside the 95% CI of the population value (SciPy, mpmath)', async () => {
  const r = await run(build(anovaSheet())), v = r.primary.result.variance, d = Object.values(REF.anova.data);
  const all = d.flat(), N = all.length, k = d.length, m = all.reduce((a, b) => a + b, 0) / N, mean = g => g.reduce((a, b) => a + b, 0) / g.length;
  const ssb = d.reduce((s, g) => s + g.length * (mean(g) - m) ** 2, 0), ssw = d.reduce((s, g) => s + g.reduce((t, y) => t + (y - mean(g)) ** 2, 0), 0), mse = ssw / (N - k);
  near(v.omegaSquared, (ssb - (k - 1) * mse) / (ssb + ssw + mse), 1e-12, 'omega squared'); near(v.etaSquared, ssb / (ssb + ssw), 1e-12, 'eta squared');
  assert.ok(v.omegaSquared < v.etaSquared, 'omega squared below eta squared');
  nearAll(v.ci, REF.anova.ci, 1e-8, 'CI of the population value'); inside(v.omegaSquared, v.ci, 'omega');
});

test('6.4, 6.5 Mann-Whitney: the rank-biserial correlation (Cliff\'s delta) as SciPy and the probability of superiority with their intervals; the engine door direct', async () => {
  const b = build(mwSheet()), r = await run(b), pr = r.primary.result, x = REF.mw;
  assert.equal(r.primary.rankBiserial.test, 'rankbiserial');
  const e = r.primary.rankBiserial.result.effect;
  near(e.estimate, x.rb.r_from_U, 1e-12, 'r from the SciPy U'); near(e.estimate, x.rb.somers_d_scipy, 1e-12, 'SciPy Somers D');
  nearAll(e.ci, x.newcombe_5_bm.map(t => 2 * t - 1), 2e-8, 'r CI'); assert.deepEqual(e.of, pr.superiority.of);
  near(pr.superiority.estimate, x.estimate, 1e-12, 'probability of superiority'); nearAll(pr.superiority.ci, x.newcombe_5_bm, 2e-8, 'PS CI');
  near(e.estimate, 2 * pr.superiority.estimate - 1, 1e-12, 'r = 2 PS - 1');
  assert.deepEqual(plain(r.primary.rankBiserial.result), plain(A.rankbiserial(b.input, {})), 'the page path equals the engine');
  assert.deepEqual(r.primary.rankBiserial.result.counts.byGroup, [x.a.length, x.b.length], 'n per group');
});

test('6.5 nested data: Mann-Whitney on larvae in cages counts cages (the unit stated to the engine), the rank-biserial the same as on the cage means', async () => {
  const b = build(mwCagesSheet()), x = REF.mw;
  assert.equal(b.unit.level, 'holder'); assert.equal(b.unit.n, x.a.length + x.b.length); assert.equal(b.unit.rows, 3 * (x.a.length + x.b.length));
  const r = await run(b), rb = r.primary.rankBiserial.result;
  assert.equal(rb.ok, true, rb.reason); assert.deepEqual(rb.counts.byGroup, [x.a.length, x.b.length], 'n = cages, not larvae');
  near(rb.effect.estimate, x.rb.r_from_U, 1e-12, 'r on the cage means');
});

test('6.2 paired t-test: Hedges\' g for paired data (d_z, SD of the differences) with its noncentral t interval, as SciPy', async () => {
  const r = await run(build(pairedtSheet())), s = r.primary.result.standardised, x = REF.pairedt;
  assert.equal(r.primary.test, 'pairedt'); near(s.estimate, x.dz, 1e-9, 'd_z'); nearAll(s.ci, x.dzci, 1e-7, 'd_z CI');
});

test('6.5 Wilcoxon signed-rank: the matched-pairs rank-biserial correlation and its score interval, as the Python reference; the engine door direct', async () => {
  const b = build(wxSheet()), r = await run(b), x = REF.wx;
  assert.equal(r.primary.rankBiserial.test, 'rankbiserialpaired');
  const q = r.primary.rankBiserial.result;
  assert.equal(q.ok, true, q.reason); near(q.effect.estimate, x.r, 1e-12, 'r'); nearAll(q.effect.ci, x.score_u, 1e-9, 'score_u CI');
  assert.equal(q.counts.used, x.n, 'non-zero differences');
  assert.deepEqual(plain(q), plain(A.rankbiserialpaired(b.input.map(g => ({ name: g.name, values: g.values })))), 'the page path equals the engine');
});

test('6.6 2 x 2 chi-square: phi size (Cramer\'s V, bias-corrected) with its noncentral chi-square interval, as SciPy and mpmath', async () => {
  const g = phiGroups(), n = g.reduce((a, x) => a + x.values.length, 0);
  const r = await E.run(A, { ok: true, id: 'chisq', input: g, options: {}, unit: { level: 'one', column: null, n, rows: n } });
  assert.equal(r.ok, true, r.reason);
  const s = r.primary.result.standardised, x = REF.phi;
  near(s.uncorrected, x.V, 1e-12, 'V = phi size'); near(s.estimate, x.Vcorrected, 1e-12, 'bias-corrected'); nearAll(s.ci, x.ci, 1e-8, 'CI');
});

test('6.8 typical error: on the list (agreement), a hand-over of two trials and the engine\'s typical error, CV, change and SWC as the Python reference', async () => {
  const F = Reg.of('typical_error');
  assert.equal(F.id, 'typicalerror'); assert.equal(F.listOnly, true, 'never set against Tally\'s choice');
  assert.equal(L.WORDS.typical_error.length, 3); for (const w of L.WORDS.typical_error) assert.ok(!/\bblocks?\b/i.test(w), 'list voice rule L34: ' + w);
  assert.ok(L.GROUPS.find(g => g[0] === 'agreement')[1].includes('typical_error')); assert.ok(C.BUILT.has('typical_error')); assert.equal(typeof A.typical_error, 'function');
  const b = build(teSheet()), x = REF.te;
  assert.equal(b.unit.n, x.trial1.length, 'n = units');
  const r = await run(b), t = r.primary.result.testRetest;
  assert.equal(r.primary.test, 'typical_error'); assert.equal(F.plannedAs({ alpha: 0.05 }, r.primary.result), true);
  near(t.typicalError, x.te, 1e-10, 'TE'); nearAll(t.interval, x.ci, 1e-9, 'TE CI'); near(t.cv.percent, x.cv, 1e-10, 'CV'); nearAll(t.cv.interval, x.cvCi, 1e-9, 'CV CI');
  near(t.meanChange, x.meanChange, 1e-10, 'change'); nearAll(t.meanChangeInterval, x.meanCi, 1e-9, 'change CI'); near(t.smallestWorthwhileChange, x.swc, 1e-10, 'SWC');
  assert.deepEqual(plain(r.primary.result), plain(A.typical_error({ trial1: x.trial1, trial2: x.trial2 })), 'the page path equals the engine');
  /* three trials do not fit: a sentence, never a dead end */
  assert.equal(F.fits('typical_error', [{ values: [1] }, { values: [2] }, { values: [3] }]), 'test_does_not_fit_the_groups');
});

test('6.9 nested t-test: Hedges\' g of a cluster design with the model\'s holder ICC (R lme4), n = cages; the engine route against the reference (ICC 0.2)', async () => {
  const b = build(nestSheet()), r = await run(b), pr = r.primary.result, d = REF.nest.data, ref = REF.nest.ref;
  near(pr.icc.estimate, ref.varHolder / (ref.varHolder + ref.sigma2), 1e-4, 'holder ICC as R');
  const q = r.primary.clusterG.result;
  assert.equal(r.primary.clusterG.test, 'cluster_hedges_g'); assert.equal(q.ok, true, q.reason);
  assert.deepEqual(q.of, ['drug', 'ctrl'], 'second group minus first, as the model'); assert.equal(Math.sign(q.estimate), Math.sign(pr.effect.estimate), 'same direction as the difference');
  assert.deepEqual(q.clusters, [new Set(d.h.filter((_, i) => d.g[i] === 'drug')).size, new Set(d.h.filter((_, i) => d.g[i] === 'ctrl')).size], 'clusters = cages');
  assert.equal(q.n[0] + q.n[1], d.y.length, 'individuals');
  near(q.icc, pr.icc.estimate, 1e-15, 'the ICC used is the model\'s');
  assert.deepEqual(plain(q), plain(A.cluster_hedges_g({ values: d.y, arm: d.g, cluster: d.h, icc: pr.icc.estimate, order: ['drug', 'ctrl'] })), 'the page path equals the engine');
  const c = REF.cg, k = A.cluster_hedges_g({ values: c.values, arm: c.arm, cluster: c.cluster, icc: c.icc, order: ['treated', 'control'] });
  assert.equal(k.ok, true, k.reason); near(k.estimate, c.g, 1e-9, 'g'); nearAll(k.ci, c.ci, 1e-9, 'g CI'); near(k.designEffect, c.designEffect, 1e-9, 'design effect');
});

test('6.9 a yes or no in vials, two groups: the Cox index with the design effect of the vials, the GEE working correlation (statsmodels) as the ICC, floored at 0', async () => {
  const F = Reg.of('clustered'), inp = geeInput(), r = await F.runs(A, 'clustered', inp, { outcome: 'binary' }, null, call), m = r.primary.result.model;
  near(m.alpha, REF.gee.alpha, 1e-8, 'working correlation as statsmodels');
  const icc = Math.max(0, m.alpha), q = r.primary.coxIndex.result;
  assert.equal(q.ok, true, q.reason); assert.equal(r.primary.coxIndex.icc, icc);
  const arm = g => { const rs = inp.rows.filter(x => x.group === g), by = new Map(); for (const x of rs) by.set(x.holder, (by.get(x.holder) || 0) + 1); return { e: rs.filter(x => x.value === 1).length, n: rs.length, s: [...by.values()] }; };
  const t = arm('Drug'), c = arm('Control'), cells = [t.e, t.n - t.e, c.e, c.n - c.e];
  assert.ok(cells.every(v => v > 0), 'no zero cell in the reference');
  const est = (Math.log(cells[0] / cells[1]) - Math.log(cells[2] / cells[3])) / 1.65, de = q.designEffect, se = Math.sqrt(cells.reduce((s, v) => s + 1 / v, 0) / 1.65 ** 2 * de);
  near(q.estimate, est, 1e-12, 'ln OR / 1.65'); nearAll(q.ci, [est - 1.959963984540054 * se, est + 1.959963984540054 * se], 1e-12, 'CI');
  if (icc === 0) near(de, 1, 1e-15, 'no design effect at an ICC of 0'); else assert.ok(de > 1);
  assert.deepEqual(plain(q), plain(A.cox_index({ treatment: { events: t.e, n: t.n }, control: { events: c.e, n: c.n } }, { cluster: { icc, sizes: [t.s, c.s] } })), 'the page path equals the engine');
});

/* decisions 12 and 13 (two independent reviewers, docs/STATS-DECISIONS.md 10 Dec 2026): the words of the ICC, the page's own view and details */
const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false) });
const textOf = n => (n === null || n === undefined ? '' : typeof n === 'string' ? n : [n.attrs && n.attrs.text, ...(n.kids || []).map(textOf)].filter(Boolean).join(' '));
const kv = rows => el('dl', {}, rows.filter(Boolean).map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v }))));
const kitOf = () => ({ el, tr, kv, f: (v, d) => v.toFixed(d), trn: (n, a, b, v) => tr(n === 1 ? a : b, Object.assign({ n }, v)), PL: () => ({ subj: () => ({ one: 'mouse', many: 'mice' }) }), list: xs => xs.join(', '), root: { document: null } });
async function nestWords(s) {
  const r = plain(await run(build(s))), F = Reg.of('nestedt'), k = kitOf();
  const p = { result: Object.assign({}, r, { data: { measure: 'Weight', unitShort: 'g', unit: 'g', decimals: 2, groupCol: 'Group', holder: 'Cage', order: s.order, groups: r.input.groups }, planned: { alpha: 0.05 } }), plan: { answers: {} } };
  const v = F.view(p, k), d = F.details(p, k);
  return { r, result: v.words.join(' '), details: textOf(el('div', {}, d.data, d.test)) };
}
const once = (t, s, what) => assert.equal(t.split(s).length - 1, 1, `${what}: "${s}" once in: ${t}`);
test('6.9 decision 12: the cluster g says the cage ICC was estimated from these data and treated as known, with its value; few cages: the interval assumes it', async () => {
  const o = await nestWords(nestSheet()), q = o.r.primary.clusterG.result;
  once(o.details, `The cage ICC, ${q.icc.toFixed(2)}, was estimated from these data and treated as known.`, 'details');
  const few = q.warnings.includes('few_degrees_of_freedom_variance_runs_low');
  for (const [w, t, s] of [['Result', o.result, `the cage ICC estimated here (${q.icc.toFixed(2)})`], ['details', o.details, 'this ICC']]) {
    if (few) once(t, `With few cages, the interval assumes ${s} and is likely too narrow.`, w); else assert.doesNotMatch(t, /likely too narrow/, w);
    assert.doesNotMatch(t, /no more than chance/, w);
  }
});
test('6.9 decision 12: a cage ICC estimated at 0 is not called no clustering; one sentence says the interval assumes it and is likely too narrow', async () => {
  const o = await nestWords(nestFlatSheet()), q = o.r.primary.clusterG.result;
  assert.equal(q.icc, 0, 'the model\'s ICC is 0 when the cage means are equal'); assert.ok(q.warnings.includes('icc_zero_same_as_independent_individuals'));
  for (const [w, t] of [['Result', o.result], ['details', o.details]]) {
    assert.doesNotMatch(t, /no more than chance|did not differ/, w);
    assert.equal((t.match(/likely too narrow/g) || []).length, 1, w + ': one sentence: ' + t);
    once(t, 'With an ICC of 0 it equals the usual Hedges’ g.', w);
  }
  assert.match(o.result, /(?:The|With few cages, the) interval assumes the cage ICC estimated here \(0\.00\) and is likely too narrow\./, 'Result names the ICC');
  once(o.details, 'The cage ICC, 0.00, was estimated from these data and treated as known.', 'details');
});
test('6.9 decision 13: the Cox index row, the same in the details and the Report: a negative working correlation estimated at x, taken as 0; no index without two holders, a yes and a no in each group', async () => {
  const F = Reg.of('clustered'), inp = geeInput(), r = await F.runs(A, 'clustered', inp, { outcome: 'binary' }, null, call), rho = r.primary.result.model.alpha;
  assert.ok(rho < 0, 'the reference has a negative working correlation');
  assert.equal(r.primary.coxIndex.rho, rho); assert.equal(r.primary.coxIndex.few, false, '20 vials: not few for the engine');
  const rows = prim => F.reportDoc.effectRows({ measures: [{ name: 'Climbed', key: 'm' }], one: 'fly', many: 'flies' }, { tr, row: (a, b) => ({ label: a, text: b }), R: () => ({ primary: prim, input: inp }) });
  const cox = rows(r.primary).find(x => /^Cox index/.test(x.label));
  assert.ok(cox, 'a Cox index row');
  /* fix round 1: shortened, the settled meaning kept (the ICC estimated here, a negative one taken as 0, the interval assumes it) */
  once(cox.text, `ICC estimated at ${rho.toFixed(3).replace('-', '−')}, taken as 0; the interval assumes it and is likely too narrow.`, 'report');
  assert.match(cox.text, /^−?\d\.\d\d \(95% CI −?\d\.\d\d to −?\d\.\d\d\)\. Log odds ratio over 1\.65 \(Cox 1970\)\. ICC estimated at −\d\.\d{3}, taken as 0; the interval assumes it and is likely too narrow\.$/, 'the whole cell: ' + cox.text);
  assert.doesNotMatch(cox.text, /design effect/, 'no design effect at an ICC of 0');
  const few = rows(Object.assign({}, r.primary, { coxIndex: Object.assign({}, r.primary.coxIndex, { few: true }) })).find(x => /^Cox index/.test(x.label));
  assert.match(few.text, /; with few \w+, the interval assumes this ICC and is likely too narrow\./, 'few'); assert.equal((few.text.match(/likely too narrow/g) || []).length, 1);
  for (const [k, t] of [['fewer_than_2_holders_in_a_group', 'Not given: it needs at least two holders in each group.'], ['a_group_all_yes_or_all_no', 'Not given: it needs at least one yes and one no in each group.']])
    assert.equal(rows(Object.assign({}, r.primary, { coxIndex: { skipped: k } })).find(x => /^Cox index/.test(x.label)).text, t);
});

test('the words of the new list entry are plain, with no code in them, and its reason on two groups of different units says what it needs', () => {
  const T = Reg.test('typical_error');
  for (const w of L.WORDS.typical_error) assert.ok(!/_|undefined|\{(?!many\}|one\}|k\})/.test(w), w);
  const why = L.reason('typical_error', T, { k: 2, many: 'plants', one: 'plant', code: 'test_does_not_fit_the_groups' }, tr);
  assert.ok(typeof why === 'string' && why.length > 10 && !/_|undefined/.test(why), why);
});

/* ---------- fix round 1 (science review): the Result page, All the details and the Report rows, drawn as result.js draws them ---------- */
import { context } from './result-registry-render.mjs';
const flatT = t => String(t).replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/\s+/g, ' ');
const SIM = 'interval checked by simulation only', FEW = 'with fewer than 15 pairs the interval may cover less';
/* the sheet c run through the hand-over and the adapter, then the Result page (with All the details) as text; patch(result) may change the record first */
async function drawn(c, patch) {
  const ctx = context(), b = build(c);
  ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u };
  const r = await ctx.TallyEngineAdapter.run(A, b); assert.equal(r.ok, true, r.reason);
  const m = c.cols[c.cols.length - 1].name, wide = c.sheet.layout === 'wide';
  const result = plain({ ok: true, at: '2026-12-10T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: 'Weight', unit: 'g', unitShort: 'g', measureCol: m, groupCol: wide ? 'Trial' : 'Group', order: c.order, decimals: 2, entered: 0, out: [], died: [], groups: r.input.groups, others: [], holder: '' },
    planned: { id: c.id, test: c.id, alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  if (patch) patch(result);
  const host = { replaceChildren(...k) { this.kids = k; } }, project = { id: 'p', title: 'T', plan: { answers: {}, sealed: null }, result, runs: [] };
  ctx.TallyResult.render(host, { project, save() {} });
  const tx = n => (n === null || n === undefined ? '' : typeof n === 'string' ? n : [n.attrs && n.attrs.text, ...(n.kids || []).map(tx)].filter(x => x !== undefined && x !== null && x !== '').join(' '));
  const find = (n, f, out = []) => { if (n && typeof n === 'object') { if (f(n)) out.push(n); (n.kids || []).forEach(k => find(k, f, out)); } return out; };
  const tree = { kids: host.kids }, rt = find(tree, n => n.attrs && n.attrs.class === 'rtext')[0], al = find(tree, n => n.attrs && n.attrs.class === 'alld')[0];
  const brief = ctx.TallyResult.brief(project);
  return { r, ctx, result, words: flatT(tx(rt && rt.kids[0])), details: flatT(tx(al)), share: flatT(tx(brief && brief.words)) };
}
const kitR = r => ({ tr, fixed: (v, d) => (Number.isFinite(v) ? v.toFixed(d).replace('-', '−') : ''), NK: () => 'not known', row: (a, b) => ({ label: a, text: b }), R: () => r, inText: m => m.name, own: (o, k) => Object.prototype.hasOwnProperty.call(o, k) });

test('fix round 1, item 1: Mann-Whitney, the rank-biserial interval is labelled "checked by simulation only" on the Result page, in the details, the Report row and the copy', async () => {
  const c = { ...groupsSheet('mannwhitney', [['Control', [1, 2, 2, 3, 5, 7]], ['Treated', [2, 4, 4, 6, 8, 9, 10, 11]]]) }, o = await drawn(c);
  assert.equal(o.r.primary.rankBiserial.result.effect.validation, 'interval_validated_by_simulation_only', 'the engine says so');
  const lab = new RegExp("Rank-biserial correlation \\(Cliff's delta\\) -?\\d\\.\\d\\d \\(95% CI -?\\d\\.\\d\\d to -?\\d\\.\\d\\d; " + SIM + '\\)');
  assert.match(o.details, lab, 'details: ' + o.details.slice(0, 1200)); assert.match(o.share, /Rank-biserial correlation was/, 'copy');
  assert.match(o.words, new RegExp("Rank-biserial correlation was -?\\d\\.\\d\\d \\(95% CI -?\\d\\.\\d\\d to -?\\d\\.\\d\\d; Cliff's delta; " + SIM + '\\)'), 'r on the Result page: ' + o.words);
  assert.match(o.words, new RegExp('Probability of superiority was \\d\\.\\d\\d \\(95% CI [\\d.]+ to [\\d.]+; ' + SIM + '\\)'), 'PS on the Result page');
  const rows = Reg.of('mannwhitney').report.effectRows({ test: 'mannwhitney', measures: [{ name: 'Weight' }], groups: ['Control', 'Treated'] }, kitR({ primary: o.r.primary })).map(x => ({ label: x.label, text: flatT(x.text) }));
  const rb = rows.find(x => /^Rank-biserial/.test(x.label)); assert.ok(rb && rb.text.includes('; ' + SIM + ')'), 'Report row: ' + JSON.stringify(rows));
  assert.ok(rows.find(x => /^Probability of superiority/.test(x.label)).text.includes('; ' + SIM + ')'), 'Report PS row');
});

test('fix round 1, item 2: Wilcoxon, the matched-pairs rank-biserial says simulation only and, below 15 pairs, that the interval may cover less, on the Result page, details and Report', async () => {
  const d = [0, 1.5, -0.5, 2, 2, 3, -1, 4, 0.7, 1.1], o = await drawn(pairedSheet('wilcoxon', d.map(() => 0), d));
  const e = o.r.primary.rankBiserial.result.effect; assert.equal(e.validation, 'interval_validated_by_simulation_only'); assert.equal(e.caution, 'fewer_than_15_pairs_interval_may_cover_less');
  const F = Reg.of('wilcoxon'), both = SIM + '; ' + FEW;
  for (const [w, t] of [['Result', o.words], ['details', o.details], ['copy', o.share]]) assert.ok(t.includes(both), w + ': ' + t.slice(0, 1200));
  const rows = F.report.effectExtra({ test: 'wilcoxon', measures: [{ name: 'Weight', key: 'm' }], results: { m: { primary: o.r.primary } }, groups: o.result.data.order, one: 'mouse' }, kitR({ primary: o.r.primary }));
  const rb = rows.find(x => /rank-biserial/.test(x.label)); assert.ok(rb && flatT(rb.text).includes(both), 'Report row');
  /* 15 pairs or more: no caution, the validation stays */
  const d15 = Array.from({ length: 16 }, (_, i) => (i % 3) - 0.4 + i / 10), o15 = await drawn(pairedSheet('wilcoxon', d15.map(() => 0), d15));
  assert.equal(o15.r.primary.rankBiserial.result.effect.caution, undefined); assert.ok(o15.words.includes(SIM) && !o15.words.includes(FEW), o15.words);
});

test('fix round 1, items 3 and 6: the paired t-test names the SD of the differences, and the effect size follows the words that explain "After minus Before"', async () => {
  const o = await drawn(pairedtSheet());
  assert.match(o.words, /Hedges’ g for paired data was [−-]?\d\.\d\d \(95% CI [^)]*; SD of the differences\)/);
  const eff = o.words.indexOf('Hedges’ g for paired data was');
  assert.ok(o.words.indexOf('mean difference, After minus Before') > 0 && eff > o.words.indexOf('mean difference, After minus Before'), 'the mean change, with its direction in the words, comes before the effect size: ' + o.words);
  assert.doesNotMatch(o.words, /is the difference between the two means/, 'no note on "minus": the bracket names the direction');
  const s = await drawn(studentSheet()), n2 = s.words.indexOf('difference, Treated minus Control'), e2 = s.words.indexOf('Hedges');
  assert.ok(n2 > 0 && e2 > n2, 'two groups too: ' + s.words); assert.ok(s.words.trim().endsWith('.'), 'ends a sentence');
});

test('fix round 1, items 4 and 7: one-way ANOVA, omega squared below 0 shown as 0 says so; eta squared a plain row without the interval', async () => {
  const o = await drawn(groupsSheet('anova', [['A', [1, 5, 9, 4]], ['B', [2, 5, 8, 6]], ['C', [3, 5, 7, 4]]]));
  const v = o.r.primary.result.variance; assert.equal(v.clampedAtZero, true, 'F below 1: omega squared below 0'); assert.equal(v.omegaSquared, 0);
  assert.match(o.words, /Omega squared was 0\.00 \([^)]*below 0, shown as 0\)/, o.words);
  assert.match(o.details, /Omega squared 0\.00 \([^)]*below 0, shown as 0\)/);
  const a = await drawn(anovaSheet()), va = a.r.primary.result.variance;
  assert.ok(a.details.includes('Eta squared ' + va.etaSquared.toFixed(2) + ' '), 'plain row: ' + a.details);
  assert.doesNotMatch(a.details, /runs high|Eta squared [\d.]+,? \(?95% CI/); assert.doesNotMatch(a.words + a.details, /below 0, shown as 0/, 'not clamped: nothing said');
  assert.equal((a.details.match(/95% CI [\d.]+ to [\d.]+/g) || []).filter(x => x === `95% CI ${va.ci[0].toFixed(2)} to ${va.ci[1].toFixed(2)}`).length, 1, 'the interval of the population value once');
});

test('fix round 1, item 5: the typical error can show a change only when smaller than the smallest worthwhile change (Hopkins 2000); equal is not enough', async () => {
  const set = k => r => { const t = r.primary.result.testRetest; t.typicalError = k(t.smallestWorthwhileChange); };
  const lt = await drawn(teSheet(), set(w => w / 2)), eq = await drawn(teSheet(), set(w => w)), gt = await drawn(teSheet(), set(w => 2 * w));
  assert.match(lt.words, /; smaller than the smallest worthwhile change of [\d.]+ g, so one reading can show a change of that size\./);
  assert.match(eq.words, /; equal to the smallest worthwhile change of [\d.]+ g, so one reading cannot show a change of that size\./);
  assert.match(gt.words, /; larger than the smallest worthwhile change of [\d.]+ g, so one reading cannot show a change of that size\./);
  assert.doesNotMatch(lt.words + eq.words, /no larger than/);
});
