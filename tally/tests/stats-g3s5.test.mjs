// Job stats-g3-s5 (10 Dec 2026): the screens of rows 3.18 (polynomial trend contrasts), 3.20 (AUDPS and AUDPC), 3.27 (dispersion effects), 3.28
// (Brown-Forsythe test of means) and 3.29 (Tukey's non-additivity, conjoint analysis), node part: the hand-over, the engine adapter's run and
// the families' own words for the Report (families/groupmeans.js, families/pickedcols.js reportDoc), each held against the referenced values
// (tests/stats-g3s5-data.mjs names each reference); n per stratum in the captions and the Report; every engine caution and refusal one plain
// sentence; the picks whitelist. The result goes through JSON as the page stores it. The page part is tests/stats-g3s5-page.test.mjs.
// Run from tally/: node --test tests/stats-g3s5.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { REF, TUKEY_T, DISP_FACTORS, sig, bfSheet, trendSheet, tukeySheet, audpsSheet, dispSheet, cjSheet } from './stats-g3s5-data.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} against ${want}`);
const flat = s => String(s).replace(/[   ]/g, ' ');
const IDS = ['brownforsythe', 'trend_contrasts', 'tukey_nonadditivity', 'audps', 'dispersion_effects', 'conjoint'];
const PICK = { tukey_nonadditivity: s => ({ designFactor2: s.factor2 }), audps: s => ({ designTime: s.time, designMax: s.max }), dispersion_effects: s => ({ designFactors: s.factors.slice() }),
  conjoint: s => ({ designFactors: s.factors.slice() }) };
const build = (s, chosen = {}) => H.build({ cols: s.cols, labels: { cols: s.roles, sheet: s.sheet }, chosen: Object.assign({ id: s.id, factors: 'one', k: s.order ? s.order.length : 0 }, PICK[s.id] ? PICK[s.id](s) : {}, chosen),
  options: { order: s.order || [] }, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return JSON.parse(JSON.stringify(r)); };
const said = (b, re) => { assert.equal(b.ok, false); const w = E.stopWords(b, tr, { one: 'subject', many: 'subjects' }); assert.ok(/^No test was run: /.test(w) && !/_|undefined/.test(w), w); assert.match(w, re); oneSentence(w); };
/* one plain sentence: one full stop, at the end (a decimal point or "e.g." is not one) */
const oneSentence = w => assert.equal(String(w).replace(/\d\.\d/g, '').split(/\.(\s|$)/).filter(t => t.trim()).length, 1, 'one sentence: ' + w);
const runsText = x => (Array.isArray(x) ? x.map(q => (typeof q === 'string' ? q : q.text)).join('') : String(x));
function report(r, m, extra = {}) {
  const F = Reg.of(r.primary.test).reportDoc;
  const kit = { tr, rich: (t, v) => [tr(t, v)], row: (a, b) => ({ label: a, text: b }), R: () => r, fixed: (v, d) => v.toFixed(d), dp: () => 2, I: s => s, root: globalThis };
  const c = Object.assign({ test: r.primary.test, measures: [m], alpha: 0.05, plan: {}, data: {}, one: 'animal', many: 'animals', who: 'animals', alone: true, kept: 'housed' }, extra), res = F.results(c, kit);
  return { results: flat(runsText(res.paragraphs[0])), table: res.tables[0], tables: res.tables, methods: flat(runsText(F.methodsFirst(c, kit))), used: F.usedSentence(c, kit),
    caption: flat(F.figure(c, kit).caption), method: F.methodName(c, kit), test: F.testRow(c, kit), checks: F.checkRows(c, kit).map(x => x.label + ': ' + x.text).join('\n'),
    groupsUnit: F.groupsUnit ? F.groupsUnit(c, kit) : null, unit: F.unitSentence ? F.unitSentence(c, kit) : null, effects: F.effectRows ? F.effectRows(c, kit).map(x => x.label + ': ' + x.text) : [] };
}
const EM = new RegExp(String.fromCharCode(8212)), EMU = new RegExp('_|' + String.fromCharCode(8212));   /* the long dash, never written as itself in this file */
const noCode = o => { for (const t of Object.values(o).filter(v => typeof v === 'string')) { assert.doesNotMatch(t, /_|undefined|NaN|\{\w+\}/, t); assert.doesNotMatch(t, EM, 'no em dash: ' + t); } };

test('registry: two families, each test list only, on the list with three lines each, no "block" in a line, in the chooser, each an engine door', () => {
  for (const id of IDS) {
    const F = Reg.of(id);
    assert.equal(F.id, ['audps', 'dispersion_effects', 'conjoint'].includes(id) ? 'pickedcols' : 'groupmeans', id);
    assert.equal(F.listOnly, true, id + ' is only picked from the list: no "Tally would have chosen" line');
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines');
    for (const w of L.WORDS[id]) { assert.doesNotMatch(w, /\bblock/i, 'no "block" in a list line (L34): ' + w); assert.doesNotMatch(w, EM, w); }
    assert.ok(L.ORDER.includes(id), id + ' in the list order');
    assert.ok(C.BUILT.has(id), id + ' in the chooser');
    assert.equal(typeof A[id], 'function', id + ' is an engine door (the screen id is the engine id)');
  }
  /* not only for plant pathology: the area under the progress curve said generally */
  assert.equal(Reg.of('audps').names.audps, 'Area under the progress curve');
  for (const w of L.WORDS.audps) assert.doesNotMatch(w, /disease|plant|leaf/i, w);
  assert.equal(L.ORDER.length, Reg.ids().length, 'the list counts follow the order');
  assert.equal(Reg.of('audps').asks('audpc_time_missing'), true); assert.equal(Reg.of('conjoint').asks('cj_attributes_missing'), true); assert.equal(Reg.of('tukey_nonadditivity').asks('design_roles_missing'), true);
});

test('picks whitelist (project.js cleanPicks): the time column and the largest reading kept in their own shape, anything else dropped', async () => {
  /* project.js keeps cleanPicks inside the page module: its own lines are read and run here, as the file has them */
  const { readFileSync } = await import('node:fs'), vm = await import('node:vm');
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8'), from = src.indexOf('  const PICK_BAD'), to = src.indexOf('  function cleanFigures');
  const clean = vm.runInNewContext(`const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);\n${src.slice(from, to)}\ncleanPicks`);
  assert.deepEqual(JSON.parse(JSON.stringify(clean({ audps: { designTime: 'Day (d)', designMax: 100, extra: 1 } }))), { audps: { designTime: 'Day (d)', designMax: 100 } });
  assert.equal(clean({ audps: { designMax: -1, designTime: 'x'.repeat(201) } }), null);
  assert.equal(clean({ audps: { designMax: Infinity } }), null);
  assert.deepEqual(JSON.parse(JSON.stringify(clean({ audps: { designMax: null } }))), { audps: { designMax: null } });
  assert.deepEqual(JSON.parse(JSON.stringify(clean({ tukey_nonadditivity: { designFactor2: 'Day' }, conjoint: { designFactors: ['price', 'brand'] } }))), { tukey_nonadditivity: { designFactor2: 'Day' }, conjoint: { designFactors: ['price', 'brand'] } });
});

test('3.28 Brown-Forsythe on three groups of unequal n and spread: F*, both df and P as statsmodels; n per group in the caption', async () => {
  const x = REF.bf.raw, b = build(bfSheet());
  assert.deepEqual([b.unit.n, b.input.map(g => g.values.length)], [25, [5, 8, 12]]);
  const r = await run(b), t = r.primary.result.test;
  near(t.value, x.F, 1e-9, 'F*'); assert.equal(t.df[0], x.df[0]); near(t.df[1], x.df[1], 1e-9, 'df2'); near(t.p, x.p, 1e-8, 'P');
  assert.deepEqual(r.primary.result.warnings || [], [], 'no caution about the unit'); assert.equal(r.primary.result.units.stated, true, 'the unit stated to the engine');
  const o = report(r, { name: 'Weight', unit: 'g', key: 'y', decimals: 1 });
  assert.ok(o.results.startsWith(`The mean weight differed among the 3 groups (Brown-Forsythe F*(2, ${sig(x.df[1], 3)}) = ${sig(x.F, 3)}, P = `), o.results);
  assert.deepEqual(o.table.columns, ['Group', 'n', 'Mean (g)', 'SD (g)']);
  assert.deepEqual(o.table.rows.map(q => [q[0], q[1]]), [['control', '5'], ['low dose', '8'], ['high dose', '12']]);
  assert.ok(o.caption.endsWith('(n = 5 to 12 per group). Each dot is one unit.'), o.caption);
  assert.match(o.method, /Brown and Forsythe 1974/);
  noCode(o);
});

test('3.18 trend contrasts: the group names as the spacing (equal and unequal), each contrast as R; words name the spacing once', async () => {
  for (const [c, spacing] of [[REF.trend1, 'equal'], [REF.trend2, 'unequal']]) {
    const r = await run(build(trendSheet(c))), pr = r.primary.result, t = { rel: c.tol.rel, abs: c.tol.abs };
    assert.equal(pr.spacing, spacing); assert.deepEqual(pr.scores, c.args.scores); assert.equal(pr.scoresGiven, true);
    for (const q of pr.contrasts.filter(q => (q.name + '.estimate') in c.expect)) for (const f of ['estimate', 'se', 't', 'p', 'ss'])
      assert.ok(Math.abs(q[f] - c.expect[`${q.name}.${f}`]) <= t.abs + t.rel * Math.abs(c.expect[`${q.name}.${f}`]), `${q.name} ${f}`);
    const o = report(r, { name: 'Height', unit: 'cm', key: 'y', decimals: 2 });
    assert.equal(o.results.split('The groups were placed at their own values').length, 2, 'the spacing said once: ' + o.results);
    assert.ok(o.results.includes(spacing === 'equal' ? 'which are equally spaced.' : 'which are unequally spaced; the contrasts use that spacing.'), o.results);
    assert.deepEqual(o.table.columns, ['Trend', 'Estimate (cm)', 'SE (cm)', 't', 'P']);
    assert.deepEqual(o.table.rows.map(q => q[0]), ['Linear', 'Quadratic', 'Cubic']);
    assert.ok(/per group\)\. Each dot is one unit\. The groups are in the order of the trend\.$/.test(o.caption), o.caption);
    noCode(o);
  }
  /* groups named by words: equal spacing in the order given, said */
  const w = await run(build(trendSheet(REF.trend1, ['low', 'mid', 'high', 'top']))), pw = w.primary.result;
  assert.equal(pw.scoresGiven, false); assert.equal(pw.spacing, 'equal');
  near(pw.contrasts[0].estimate, REF.trend1.expect['linear.estimate'], 1e-8, 'linear, equal spacing by order');
  assert.ok(report(w, { name: 'Height', unit: 'cm', key: 'y', decimals: 2 }).results.includes('The group names are not numbers, so the groups were taken as equally spaced, in the order low, mid, high, top.'));
  /* the "You chose" page names the spacing before the run */
  const d = { rows: [{ row: 0, value: '1' }], order: ['0', '1', '2', '4', '8'] }, sc = Reg.of('trend_contrasts').screen(d, { id: 'trend_contrasts' }, { tr, el: () => null });
  assert.ok(sc.checks.some(c => c[0] && c[1] === 'Spacing: the group names as numbers (0, 1, 2, 4, 8)'), JSON.stringify(sc.checks));
});

test("3.29 Tukey's non-additivity on a 5 x 4 table: F, its df and P as statsmodels; the power suggested; n = 20 combinations", async () => {
  const x = REF.tukey, b = build(tukeySheet());
  assert.deepEqual([b.unit.n, b.unit.design.rows, b.unit.design.cols, b.input.groups], [20, 5, 4, TUKEY_T]);
  const r = await run(b), pr = r.primary.result;
  near(pr.F, x.F, 1e-9, 'F'); near(pr.p, x.p, 1e-8, 'P'); assert.equal(pr.df[1], x.dfRem); near(pr.slope, x.slope, 1e-9, 'slope'); near(pr.suggestedPower, x.power, 1e-9, 'power');
  const o = report(r, { name: 'Yield', unit: 'kg', key: 'y', decimals: 2 });
  assert.ok(o.results.startsWith(`The effects of Treatment and Day on yield did not simply add up (Tukey's one-degree-of-freedom test: F(1, 11) = ${sig(x.F, 3)}, P < 0.001).`), o.results);
  assert.ok(o.results.includes(`Raising the values to the power ${sig(x.power, 2)} would make the effects closer to adding up (1 is no change, 0 the log).`), o.results);
  assert.deepEqual(o.table.columns, ['Source', 'df', 'Sum of squares', 'F', 'P']);
  assert.deepEqual(o.table.rows.map(q => q[0]), ['Treatment', 'Day', 'Non-additivity', 'Remainder']);
  assert.ok(o.caption.endsWith('(n = 20 combinations).'), o.caption);
  assert.match(o.groupsUnit, /^5 levels of Day by 4 levels of Treatment; one value in each of the 20 combinations, the combination the unit\.$/);
  noCode(o);
  said(build(tukeySheet({ repeat: true })), /^No test was run: Day 1 with T1 has more than one value, and this test takes one; with repeats, a two-way ANOVA with the interaction tests it directly\.$/);
  said(build(tukeySheet(), { designFactor2: null }), /choose the column for each part of the design first/);
});

test('3.20 AUDPS and AUDPC: one curve unequally spaced, and two plots weekly; the areas as NumPy, standardised and relative; n = units', async () => {
  const c1 = REF.audps[1], r1 = await run(build(audpsSheet())), u1 = r1.primary.result.units[0];
  for (const f of ['audpc', 'audps', 'sAudpc', 'sAudps', 'rAudpc', 'rAudps']) near(u1[f], c1[f], 1e-10, f);
  assert.equal(r1.primary.result.spacing, 'unequal');
  const o1 = report(r1, { name: 'Severity', unit: '%', key: 'y', decimals: 1 });
  assert.ok(o1.results.startsWith(`The area under the progress steps (AUDPS) of severity over 5 readings was ${sig(c1.audps)} %·d (AUDPC ${sig(c1.audpc)} %·d, relative AUDPS ${sig(c1.rAudps, 3)}).`), o1.results);
  assert.ok(o1.results.includes('The readings were unequally spaced, so the first and last steps are the average interval wide (Simko and Piepho 2012).'), o1.results);
  assert.deepEqual(o1.table.columns, ['Unit', 'AUDPS (%·d)', 'AUDPC (%·d)', 'Relative AUDPS']);
  const c0 = REF.audps[0], b2 = build(audpsSheet({ two: true }));
  assert.deepEqual([b2.unit.n, b2.unit.rows, b2.input.units.map(u => u.name)], [2, 8, ['P1', 'P2']]);
  const r2 = await run(b2), us = r2.primary.result.units;
  near(us[0].audps, c0.audps, 1e-10, 'P1'); near(us[1].audps, 2 * c0.audps, 1e-10, 'P2 twice'); near(us[1].sAudps, 2 * c0.sAudps, 1e-10, 'P2 standardised');
  assert.equal(r2.primary.result.spacing, 'equal');
  const o2 = report(r2, { name: 'Severity', unit: '%', key: 'y', decimals: 1 });
  assert.ok(o2.caption.endsWith('(n = 2 units, 4 readings each).'), o2.caption);
  assert.equal(o2.groupsUnit, '2 units, 4 readings each.');
  assert.ok(o2.effects[0].includes('a share of the largest possible area'), 'the relative area named: ' + o2.effects[0]);
  const o2s = report(await run(build(audpsSheet({ two: true }), { designMax: null })), { name: 'Severity', unit: '%', key: 'y', decimals: 1 });
  assert.ok(o2s.effects[0].includes('the average reading over it'), 'the average the standardised area uses is named: ' + o2s.effects[0]);
  noCode(o2);
  said(build(audpsSheet({ two: true, gap: true })), /^No test was run: P2 was not read at the same times as P1; every unit must be read at the same times\.$/);
  said(build(audpsSheet(), { designTime: null }), /^No test was run: choose the column of the times first\.$/);
  const over = await E.run(A, build(audpsSheet(), { designMax: 50 }));
  assert.equal(over.primary.result.reason, 'audpc_above_max'); oneSentence(E.reasonSentence(over.primary.result.reason, tr));
});

test('3.27 dispersion effects: Box-Meyer F* with no repeats, ln s effects with 4 repeats, as NumPy; n = runs; no P said plainly', async () => {
  const R = REF.disp, b = build(dispSheet());
  assert.deepEqual([b.unit.n, b.unit.design.replicated, b.input.names], [16, false, ['A', 'B', 'C', 'D', 'E']]);
  const r = await run(b);
  r.primary.result.effects.forEach((e, i) => near(e.fStar, R.defaultF[i], 1e-9, e.term));
  const o = report(r, { name: 'Roughness', unit: 'µm', key: 'y', decimals: 3 });
  assert.deepEqual(o.table.rows.map(q => q[0]), DISP_FACTORS);
  assert.ok(o.results.includes('These effects have no P value; judge them by their size against each other.'), o.results);
  assert.ok(o.caption.endsWith('(n = 16 runs).'), o.caption);
  noCode(o);
  const b3 = build(dispSheet({ reps: true }));
  assert.deepEqual([b3.unit.n, b3.unit.rows, b3.unit.design.replicated], [8, 32, true]);
  const r3 = await run(b3), p3 = r3.primary.result;
  p3.lnS.forEach((v, i) => near(v, R.lnS[i], 1e-12, 'ln s ' + i)); p3.effects.forEach((e, i) => near(e.effect, R.effects[i], 1e-12, e.term));
  const o3 = report(r3, { name: 'Roughness', unit: 'µm', key: 'y', decimals: 3 });
  assert.deepEqual(o3.table.columns, ['Factor', 'Effect on log spread (ln s)', 'SD ratio, high over low']);
  assert.ok(o3.caption.endsWith('(n = 8 runs, 32 rows).'), o3.caption);
  said(build(dispSheet({ reps: true, half: true })), /^No test was run: 4 of the 8 runs are repeated and the others are not; repeat every run, or none\.$/);
});

test('3.29 conjoint: part-worths, SE and importances as statsmodels with effects coding; the respondent from the id column, their mean importances too', async () => {
  const b = build(cjSheet());
  assert.deepEqual([b.unit.design.respondents, b.unit.n, b.unit.rows], [true, new Set(REF.cjData.respondent).size, REF.cjData.ratings.length]);
  const r = await run(b), pr = r.primary.result, x = REF.cj;
  pr.partWorths.forEach((w, i) => { assert.equal(String(w.level), String(x.partWorths[i].level)); near(w.estimate, x.partWorths[i].estimate, 1e-9, w.attribute + ' ' + w.level); near(w.se, x.partWorths[i].se, 1e-9, 'se'); });
  pr.importance.forEach((q, i) => near(q.importance, x.importance[i], 1e-9, 'importance ' + q.attribute));
  pr.meanImportance.forEach((q, i) => near(q.importance, x.meanImportance[i], 1e-9, 'mean importance ' + q.attribute));
  const o = report(r, { name: 'Rating', unit: 'points', key: 'y', decimals: 0 });
  assert.deepEqual(o.tables[1].columns, ['Attribute', 'Importance (%)', 'Mean across respondents (%)']);
  assert.ok(o.caption.endsWith(`(n = ${pr.n} ratings from ${pr.respondents.length} respondents).`), o.caption);
  noCode(o);
  const one = await run(build(cjSheet({ respondents: false }))), p1 = one.primary.result;
  p1.partWorths.forEach((w, i) => near(w.estimate, REF.cjOne.partWorths[i].estimate, 1e-9, 'pooled ' + w.attribute));
  assert.equal(p1.respondents, undefined);
  said(build(cjSheet(), { designFactors: [] }), /^No test was run: choose at least 1 attribute column\.$/);
});

test('every refusal word of the six tests is one plain sentence; no code reaches a page', () => {
  const codes = ['bf_no_spread', 'trend_too_few_groups', 'trend_scores_repeat', 'trend_no_residual', 'trend_no_spread', 'trend_layout', 'tukey_cell_repeats', 'tukey_cell_missing', 'tukey_one_level', 'tukey_too_small',
    'tukey_no_effect', 'tukey_no_residual', 'tukey_layout', 'audpc_time_missing', 'audpc_time_repeats', 'audpc_too_few_times', 'audpc_times_differ', 'audpc_above_max', 'audpc_layout', 'disp_some_repeated',
    'disp_too_few_runs', 'disp_no_spread', 'disp_layout', 'cj_attributes_missing', 'cj_too_many', 'cj_ratings_constant', 'cj_confounded', 'cj_one_level', 'cj_too_many_levels', 'cj_too_many_respondents', 'cj_layout'];
  for (const c of codes) { const w = E.reasonWords(c, tr); assert.ok(w && /^No test was run: /.test(w), c); oneSentence(w); assert.doesNotMatch(w, EMU, w); }
});

test('the unit stated: an id column read again at each time (AUDPS) or for each profile (conjoint) is the unit, with no caution', async () => {
  for (const [s, col, n] of [[audpsSheet({ two: true }), 'Plot', 2], [cjSheet(), 'Respondent', 4]]) {
    const b = build(s);
    assert.deepEqual([b.ok, b.unit.column, b.unit.n, b.warnings], [true, col, n, []], s.id);
    const r = await run(b);
    assert.deepEqual([r.warnings || [], r.primary.result.warnings || []], [[], []], s.id + ': no caution');
  }
});

/* review round 1 (10 Dec 2026) */
test('conjoint: a column headed __proto__ reaches the engine and is refused, never dropped; two picks of one name refused as a repeat', async () => {
  const s = cjSheet(), a = s.factors[0], j = s.cols.findIndex(c => c.name === a);
  s.cols[j] = Object.assign({}, s.cols[j], { name: '__proto__' });
  const b = build(s, { designFactors: ['__proto__'].concat(s.factors.slice(1)) });
  assert.equal(b.ok, true, b.reason);
  assert.ok(Object.prototype.hasOwnProperty.call(b.input.attributes, '__proto__'), 'the column is passed on: ' + Object.keys(b.input.attributes));
  const r = await E.run(A, b);
  assert.equal(r.primary.result.ok, false); assert.equal(r.primary.result.reason, 'cj_layout', 'the engine refused bad_name, worded as the layout');
  oneSentence(E.reasonSentence(r.primary.result.reason, tr));
  const t = cjSheet(), k = t.cols.findIndex(c => c.name === t.factors[1]);
  t.cols[k] = Object.assign({}, t.cols[k], { name: t.factors[0] });
  /* two columns of one name: refused before the family (duplicate_column_names), so neither overwrites the other; one column picked twice: doe_factors_repeat */
  assert.equal(build(t, { designFactors: [t.factors[0], t.factors[0]] }).reason, 'duplicate_column_names');
  said(build(cjSheet(), { designFactors: [s.factors[1], s.factors[1]] }), /^No test was run: a factor needs a column of its own/);
});

/* review round 1 wording: the sentences as the page holds them (no flat), so a non-breaking space can be checked */
const rawWords = (r, m) => { const F = Reg.of(r.primary.test).reportDoc, kit = { tr, rich: (t, v) => [tr(t, v)], row: (a, b) => ({ label: a, text: b }), R: () => r, fixed: (v, d) => v.toFixed(d), dp: () => 2, I: s => s, root: globalThis };
  const c = { test: r.primary.test, measures: [m], alpha: 0.05, plan: {}, data: {}, one: 'animal', many: 'animals', who: 'animals', alone: true, kept: 'housed' };
  return [runsText(F.results(c, kit).paragraphs[0])].concat(F.effectRows ? F.effectRows(c, kit).map(x => x.text) : []).join('\n'); };
/* a stand-in for the page's el(): each node keeps its attributes and children, so a form's labels can be read without a page */
const fakeEl = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(Infinity).filter(k => k !== null && k !== undefined) });
const textsOf = n => (n === null || n === undefined ? [] : typeof n === 'string' ? [n] : [n.attrs.text, n.attrs['aria-label']].filter(Boolean).concat(...n.kids.map(textsOf)));

test('review 1: every "=" before a number in the six tests\' sentences has non-breaking spaces', async () => {
  const runs = [[build(bfSheet()), 'Height'], [build(trendSheet(REF.trend2)), 'Height'], [build(tukeySheet()), 'Yield'], [build(dispSheet()), 'Roughness'], [build(dispSheet({ reps: true })), 'Roughness'], [build(cjSheet()), 'Rating']];
  for (const [b, name] of runs) {
    const w = rawWords(await run(b), { name, unit: 'cm', key: 'y', decimals: 2 });
    assert.doesNotMatch(w, / =|= /, 'a plain space beside "=": ' + w); assert.doesNotMatch(w, /(^|[^\w])-\d/, 'a true minus before a number: ' + w);
  }
});

test('review 1: conjoint words: "counted most towards", "Mean across respondents", the respondent box once, pooled P values qualified', async () => {
  const r = await run(build(cjSheet())), o = report(r, { name: 'Rating', unit: 'points', key: 'y', decimals: 0 });
  const top = r.primary.result.importance.slice().sort((a, b) => b.importance - a.importance)[0].attribute;
  assert.ok(o.results.startsWith(top.charAt(0).toUpperCase() + top.slice(1) + ' counted most towards the rating, with '), o.results);
  assert.deepEqual(o.tables[1].columns, ['Attribute', 'Importance (%)', 'Mean across respondents (%)']);
  assert.match(o.checks, /pooled P values assume every respondent has the same part-worths/);
  const sc = Reg.of('conjoint').screen({ rows: [{ value: '3', id: 'R1' }], factors: [], chosen: ['brand'], unitCol: 'Respondent', measureCol: 'Rating' }, { id: 'conjoint' }, { tr, el: fakeEl });
  const line = sc.checks.map(c => c[1]).find(t => /Respondent/.test(t));
  assert.equal(line.split('Respondent').length, 2, 'the respondent column named once: ' + line);
});

test('review 1: AUDPS words: no "stairs" on the page, AUDPS and AUDPC, one of relative (largest given) or standardised; the largest reading in the unit', async () => {
  for (const max of [100, null]) {
    const r = await run(build(audpsSheet({ two: true }), { designMax: max })), o = report(r, { name: 'Severity', unit: '%', key: 'y', decimals: 1 });
    for (const t of [o.results, o.caption, o.test, o.effects.join(' ')]) assert.doesNotMatch(t, /stairs/, t);
    assert.match(o.results, /AUDPS/); assert.match(o.results, /AUDPC/);
    assert.deepEqual(o.table.columns, ['Unit', 'AUDPS (%·d)', 'AUDPC (%·d)', max ? 'Relative AUDPS' : 'Standardised AUDPS (%)']);
    assert.equal(/elative/.test(o.results), !!max, o.results); assert.equal(/tandardised/.test(o.results), !max, o.results);
    assert.doesNotMatch(o.results, /largest possible reading/i, 'no sentence repeating which one is shown: ' + o.results);
  }
  const sc = Reg.of('audps').screen({ rows: [], factors: [{ name: 'Day (d)', levels: [] }], chosen: ['Day (d)'], unitCol: '', measureCol: 'Severity (%)', unitShort: '%', max: null }, { id: 'audps' }, { tr, el: fakeEl });
  assert.ok(textsOf(sc.more(() => {})).includes('Largest possible reading (%)'), textsOf(sc.more(() => {})).join(' | '));
});

test('review 1: dispersion words: "Effect on log spread (ln s)" once in the table head, "log spread" elsewhere; Tukey table in the order of the sentence', async () => {
  const r = await run(build(dispSheet({ reps: true }))), o = report(r, { name: 'Roughness', unit: 'µm', key: 'y', decimals: 3 });
  assert.deepEqual(o.table.columns, ['Factor', 'Effect on log spread (ln s)', 'SD ratio, high over low']);
  for (const t of [o.results, o.caption, o.test]) assert.doesNotMatch(t, /ln s/, t);
  const k = report(await run(build(tukeySheet())), { name: 'Yield', unit: 'kg', key: 'y', decimals: 2 });
  assert.deepEqual(k.table.rows.map(q => q[0]), ['Treatment', 'Day', 'Non-additivity', 'Remainder']);
});

test('review 1: trend methods name the degrees run; a tie after names become numbers is worded as a tie', async () => {
  const H4 = { name: 'Height', unit: 'cm', key: 'y', decimals: 2 }, gs = { args: { groups: REF.trend1.args.groups.slice(0, 3) } };
  assert.match(report(await run(build(trendSheet(REF.trend1, ['1', '2', '3', '4']))), H4).method, /linear, quadratic and cubic/);
  const m3 = report(await run(build(trendSheet(gs, ['1', '2', '3']))), H4).method;
  assert.match(m3, /linear and quadratic/); assert.doesNotMatch(m3, /cubic/);
  const tie = report(await run(build(trendSheet(gs, ['1', '1.0', '2']))), H4);
  assert.match(tie.results, /1 and 1\.0 are the same number/); assert.doesNotMatch(tie.results, /not numbers/);
});
