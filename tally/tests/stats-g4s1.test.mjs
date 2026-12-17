// Job stats-g4-s1 (10 Dec 2026): the screens of rows 4.1 (equivalence by two one-sided tests), 4.3 (average bioequivalence) and 4.4 (the washout
// check), node part: the hand-over, the engine adapter's run and the family's own words (families/equivalence.js view, reportDoc), each held against
// the stored reference cases (tests/stats-g4s1-data.mjs names each); the unit stated (the subject in a crossover), n per group or per order in the
// legend and the Report, every caution and refusal one plain sentence, the margins typed and never a default. The page part is
// tests/stats-g4s1-page.test.mjs. Run from tally/: node --test tests/stats-g4s1.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { REF, tostSheet, ratioSheet, xoverSheet, ordersOf, oneColumn } from './stats-g4s1-data.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const LESSONS = JSON.parse(readFileSync(new URL('../source/web/lessons.json', import.meta.url), 'utf8'));
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} against ${want}`);
const flat = s => String(s).replace(/[   ]/g, ' ').replace(/−/g, '-').replace(/ {2,}/g, ' ');
const IDS = ['tost', 'logtost', 'average_bioequivalence', 'washout_check'];
const SUBJ = { one: 'subject', many: 'subjects' };
const FORBIDDEN = /no difference|the same|\bequal\b/i;

const build = (s, chosen = {}) => H.build({ cols: s.cols, labels: { cols: s.roles, sheet: s.sheet }, chosen: Object.assign({ id: s.id, factors: 'one', k: 2 }, chosen),
  options: { order: s.order, alpha: 0.05 }, engine: A });
const marg = s => (s.id === 'logtost' ? { equivRatioLower: s.margins[0], equivRatioUpper: s.margins[1] } : { equivLower: s.margins[0], equivUpper: s.margins[1] });
const run = async b => { assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return JSON.parse(JSON.stringify(r)); };
/* the page's view and details, with nodes as plain records (text only) */
const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false) });
const textOf = n => (n === null || n === undefined ? '' : typeof n === 'string' ? n : [n.attrs && n.attrs.text, ...(n.kids || []).map(textOf)].filter(Boolean).join(' '));
const all = (n, f, out = []) => { if (n && typeof n === 'object') { if (f(n)) out.push(n); (n.kids || []).forEach(k => all(k, f, out)); } return out; };
const kv = rows => el('dl', {}, rows.filter(Boolean).map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v }))));
const kitOf = (W = {}) => ({ el, tr, trn: (n, a, b, v) => tr(n === 1 ? a : b, Object.assign({ n }, v)), kv, f: (v, d) => v.toFixed(d), PL: () => ({ subj: () => SUBJ, unitShort: u => u, diffUnit: u => u }),
  list: xs => xs.join(', '), root: Object.assign({ document: null }, W) });
function page(r, s, unit = '') {
  const p = { result: Object.assign({}, r, { data: { measure: s.cols[s.roles.findIndex(q => q.role === 'measure')].name.replace(/\s*\(.*\)$/, ''), unitShort: unit, unit, decimals: 2, groupCol: s.cols[1].name, order: s.order, groups: r.input.groups },
    primary: r.primary, planned: { alpha: 0.05 } }), plan: { answers: {} } };
  const F = Reg.of(r.primary.test), k = kitOf(), v = F.view(p, k), d = F.details(p, k);
  return { words: flat(v.words.join(' ')), table: flat(textOf(v.table)), caption: flat(textOf(all(v.figure, n => n.tag === 'figcaption')[0])), svg: (all(v.figure, n => n.attrs && n.attrs.svg)[0] || { attrs: {} }).attrs.svg || '', details: flat(textOf(el('div', {}, d.data, d.test))) };
}
function report(r, m) {
  const F = Reg.of(r.primary.test).reportDoc;
  const kit = { tr, rich: (t, v) => [tr(t, v)], row: (a, b) => ({ label: a, text: b }), R: () => r, fixed: (v, d) => v.toFixed(d), dp: () => 2, I: s => s, root: globalThis };
  const c = { test: r.primary.test, measures: [m], alpha: 0.05, plan: {}, data: {}, one: 'subject', many: 'subjects', who: 'subjects' }, res = F.results(c, kit);
  const runs = x => (Array.isArray(x) ? x.map(q => (typeof q === 'string' ? q : q.text)).join('') : String(x));
  return { results: flat(runs(res.paragraphs[0])), table: res.tables[0], methods: flat(runs(F.methodsFirst(c, kit))), caption: flat(F.figure(c, kit).caption), test: flat(F.testRow(c, kit)),
    checks: flat(F.checkRows(c, kit).map(x => x.label + ': ' + x.text).join('\n')), effects: flat(F.effectRows(c, kit).map(x => x.label + ': ' + x.text).join('\n')), draw: F.draw };
}
const noCode = (...ts) => { for (const t of ts) assert.doesNotMatch(t, /_|undefined|NaN|\{\w+\}|\u2014/, t); };

test('registry: the four on the list in ORDER with three lines each (no "block"), in the chooser and the tester, each an engine door, list only, with a lesson', () => {
  for (const id of IDS) {
    assert.ok(Reg.of(id), id + ' registered');
    assert.equal(Reg.of(id).listOnly, true, id + ' is only picked from the list (no "would have chosen" line)');
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines');
    for (const w of L.WORDS[id]) { assert.doesNotMatch(w, /\bblock/i, 'no "block" in a list line (L34)'); assert.doesNotMatch(w, /\u2014/, 'no em dash'); }
    assert.ok(L.ORDER.includes(id), id + ' in ORDER'); assert.ok(C.BUILT.has(id), id + ' in the chooser');
    assert.equal(typeof A[id], 'function', id + ' is an engine door (every new screen id is an engine id)');
    assert.ok(LESSONS.tests[id] && LESSONS.tests[id].name && LESSONS.tests[id].methods, id + ' has a lesson');
  }
  assert.equal(Reg.of('tost').id, Reg.of('logtost').id); assert.equal(Reg.of('average_bioequivalence').id, Reg.of('washout_check').id);
  /* "Good for" in general words: equivalence is used beyond medicine */
  assert.doesNotMatch(L.WORDS.tost[0] + L.WORDS.logtost[0], /drug|patient|clinical|bioequivalence/i);
  /* review round 1: the list's first column says what average bioequivalence does; "Good for" says why over the plain crossover row; "Not good for"
     points other limits to the equivalence test on log values; no drug-only words. The tost "Not good for" is two plain sentences. */
  assert.equal(L.LISTNAMES.average_bioequivalence, 'Average bioequivalence: ratio of geometric means within 80% to 125%');
  assert.match(L.WORDS.average_bioequivalence[0], /fixed 80% to 125% rule/); assert.match(L.WORDS.average_bioequivalence[0], /log scale/); assert.match(L.WORDS.average_bioequivalence[0], /decision/);
  assert.match(L.WORDS.average_bioequivalence[1], /equivalence test on log values/);
  assert.doesNotMatch(L.WORDS.average_bioequivalence.join(' ') + L.LISTNAMES.average_bioequivalence, /drug|patient|clinical|formulation|dose/i);
  assert.equal(L.WORDS.tost[1].split('. ').length, 2, 'two sentences'); assert.doesNotMatch(L.WORDS.tost[1], /;/);
  /* the list row's name keeps "one-sided" on one line (a no-wrap span round each hyphenated word) */
  const kit = { el, tr, ic: () => null, name: id => Reg.name(id) };
  const rows = L.draw(kit, { best: null, note: '', also: [], others: [{ id: 'tost', can: true }], cannot: [], open: false, many: 'subjects', one: 'subject', k: 2 }, () => {}, () => {});
  const nw = all(el('div', {}, rows), n => n.attrs && n.attrs.class === 'nw').map(textOf);
  assert.ok(nw.includes('one-sided'), 'one-sided in a no-wrap span: ' + JSON.stringify(nw));
});

test('4.1 tost: the hand-over states the unit and passes the typed margins and the plan\'s level; the numbers are G1.tost.1\'s (1e-10), the 90% CI', async () => {
  const s = tostSheet(), e = REF.tost.expect, b = build(s, marg(s));
  assert.equal(b.ok, true, b.reason); assert.deepEqual(b.options.margins, [-0.5, 0.5]); assert.equal(b.options.alpha, 0.05);
  assert.equal(b.unit.level, 'one'); assert.equal(b.unit.column, 'Sample', 'the unit stated to the engine: the sample');
  const r = await run(b), pr = r.primary.result;
  near(pr.effect.estimate, e.diff, 1e-10, 'difference X minus Y'); near(pr.effect.ci[0], e['ci90.lo'], 1e-10, '90% lower'); near(pr.effect.ci[1], e['ci90.hi'], 1e-10, '90% upper');
  near(pr.test.p, e['p.tost'], 1e-10, 'P(TOST)'); near(pr.test.df, e.df, 1e-10, 'df'); assert.equal(pr.effect.level, 0.9);
  assert.doesNotMatch(JSON.stringify(r), /unit_not_stated/, 'no false caution about the unit');
  const w = page(r, s, 'mg');
  assert.match(w.words, /^Yield was (not shown to be )?equivalent in Y and X within the margins -0\.5 to 0\.5 mg \(mean difference, X minus Y: /);
  /* review round 1: no "X minus Y is the difference between the two means" sentence added after it (registry.js minusNote finds no "minus") */
  assert.equal(Reg.minusNote(w.words, tr), '', 'no explanatory minus sentence');
  /* one minus glyph and the margins' own places on the axis, as in the text; tick labels large enough to read (11 px or more at 370 px wide) */
  const ticks = [...w.svg.matchAll(/<text[^>]*font-size="(\d+)"[^>]*>([^<]*)<\/text>/g)].map(m => [Number(m[1]), m[2]]);
  assert.deepEqual(ticks.slice(0, 3).map(t => t[1]), ['0', '−0.5', '0.5'], 'ticks as the margins are typed, true minus');
  assert.ok(ticks.every(t => t[0] * 370 / 440 >= 11), 'tick font 11 px or more');
  assert.doesNotMatch(w.svg, />[^<]*-\d/, 'no hyphen-minus before a number in the figure');
  assert.match(w.words, /, 90% CI [-0-9.]+ to [-0-9.]+ mg; two one-sided tests, P/);
  assert.doesNotMatch(w.words, FORBIDDEN); noCode(w.words, w.caption, w.details);
  assert.match(w.caption, new RegExp(`\\(n = ${REF.tost.args[1].length} subjects in Y, ${REF.tost.args[0].length} in X\\)`), 'n per group in the legend');
  assert.match(w.details, /Lower test t\(/); assert.match(w.details, /Upper test t\(/); assert.match(w.details, /Margins -0\.5 to 0\.5 mg/);
  assert.match(w.table, /Mean \(mg\)/, 'units in the table heads, in parentheses');
  assert.ok(/<svg/.test(w.svg) && (w.svg.match(/stroke-dasharray/g) || []).length === 2, 'the figure: the interval and the two margins');
});

test('4.1 tost: no margins is never a default: the hand-over refuses, the "You chose" page asks for them, the list says so in one line', () => {
  const s = tostSheet(), b = build(s);
  assert.equal(b.ok, false); assert.equal(b.reason, 'no_margins');
  assert.equal(Reg.of('tost').asks('no_margins'), true);
  const w = E.stopWords(b, tr, SUBJ); assert.equal(w, 'No test was run: enter the lower and upper equivalence margins first.');
  assert.equal(L.reason('tost', Reg.test('tost'), { k: 2, code: 'no_margins', many: 'subjects', one: 'subject' }, tr), 'Needs 2 groups and the equivalence margins, which you enter when you choose this test.');
  assert.equal(L.reason('tost', Reg.test('tost'), { k: 3, code: 'no_margins', many: 'subjects', one: 'subject' }, tr), 'Needs 2 groups, you have 3.');
  /* only one margin typed: still refused */
  assert.equal(build(s, { equivLower: -0.5 }).reason, 'no_margins');
  /* the ratio margins are their own fields: the raw ones never stand in for them */
  assert.equal(build(Object.assign(ratioSheet(), {}), { equivLower: -0.5, equivUpper: 0.5 }).reason, 'no_margins');
});

test('4.1 tost: the "You chose" form, one box per line; a box still empty, or margins on one side, is aria-invalid and names its check row by id; Run waits', () => {
  const s = tostSheet(), d = { rows: s.cols[0].cells.map((id, i) => ({ id, group: s.cols[1].cells[i], value: s.cols[2].cells[i], mark: null })), order: s.order, groupCol: 'Supplier', measureCol: 'Yield (mg)', unitShort: 'mg' };
  const W = choice => ({ TallyProjects: { project: () => ({ plan: { answers: { flow: { choice } } } }) }, TallyResult: { picksOf: () => ({}) } });
  const at = choice => { const k = kitOf(W(Object.assign({ id: 'tost' }, choice))), sc = Reg.of('tost').screen(d, { id: 'tost' }, k); return { sc, boxes: all(sc.more(() => {}), n => n.tag === 'input') }; };
  let { sc, boxes } = at({ equivLower: -0.5 });
  assert.equal(boxes.length, 2); assert.equal(sc.ready, false);
  assert.equal(boxes[0].attrs['aria-invalid'], null); assert.equal(boxes[1].attrs['aria-invalid'], 'true'); assert.equal(boxes[1].attrs['aria-describedby'], 'eq-chk-upper');
  assert.deepEqual(sc.checks.filter(c => c[2]).map(c => [c[0], c[2]]), [[true, 'eq-chk-lower'], [false, 'eq-chk-upper']]);
  assert.match(boxes[0].attrs['aria-label'], /^Lower margin, X − Y \(mg\)$/, 'the margin in the data\'s units, which way named');
  ({ sc, boxes } = at({ equivLower: 0.2, equivUpper: 0.5 }));
  assert.equal(sc.ready, false); assert.ok(boxes.every(x => x.attrs['aria-describedby'] === 'eq-chk-order' && x.attrs['aria-invalid'] === 'true'));
  /* review round 1: the crossed row says how to put it right */
  assert.deepEqual(sc.checks.find(c => c[2] === 'eq-chk-order').slice(0, 2), [false, 'The lower margin must be below 0 and the upper margin above 0.']);
  ({ sc, boxes } = at({ equivLower: -0.5, equivUpper: 0.5 }));
  assert.equal(sc.ready, true); assert.ok(boxes.every(x => x.attrs['aria-invalid'] === null)); assert.ok(sc.checks.every(c => c[0]));
  /* the ratio form: margins as ratios either side of 1 */
  const k = kitOf(W({ id: 'logtost', equivRatioLower: 0.8, equivRatioUpper: 0.9 })), sl = Reg.of('logtost').screen(d, { id: 'logtost' }, k);
  assert.equal(sl.ready, false); assert.equal(sl.checks.find(c => c[2] === 'eq-chk-order')[1], 'The lower ratio margin must be between 0 and 1 and the upper above 1.');
  assert.match(all(sl.more(() => {}), n => n.tag === 'input')[0].attrs['aria-label'], /^Lower margin, ratio X \/ Y$/);
});

test('4.1 logtost: the ratio of geometric means and its 90% CI are G1.tost.ratio.1\'s (1e-10); not shown to be equivalent; the average named', async () => {
  const s = ratioSheet(), e = REF.ratio.expect, r = await run(build(s, marg(s))), pr = r.primary.result;
  near(pr.effect.estimate, e.estimate, 1e-10, 'ratio'); near(pr.effect.ci[0], e['ci.lo'], 1e-10, 'lower'); near(pr.effect.ci[1], e['ci.hi'], 1e-10, 'upper'); near(pr.test.p, e['p.tost'], 1e-10, 'P');
  assert.equal(pr.decision, e.equivalent ? 'equivalent' : 'not_shown_to_be_equivalent');
  const w = page(r, s);
  assert.match(w.words, /was not shown to be equivalent in reference and test within the ratio margins 0\.8 to 1\.25/);
  assert.match(w.words, /\(ratio of geometric means, test over reference: 1\.16, 90% CI 0\.95 to 1\.41;/);
  assert.match(w.table, /Geometric mean/); assert.doesNotMatch(w.words, FORBIDDEN); noCode(w.words, w.details);
});

test('4.3 average_bioequivalence: the subject the unit; the ratio and its 90% CI are G1.crossover.1\'s (1e-10); n per order in the legend and Report; limits and scale said', async () => {
  const s = xoverSheet(), e = REF.xover.expect, o = ordersOf(), b = build(s);
  assert.equal(b.ok, true, b.reason); assert.equal(b.unit.column, 'Participant', 'the subject is the unit'); assert.deepEqual(b.input.map(g => g.name), ['R', 'T']);
  const r = await run(b), pr = r.primary.result;
  near(pr.ratio, e.ratio, 1e-10, 'ratio'); near(pr.ci[0], e['ratio.ci90.lo'], 1e-10, '90% lower'); near(pr.ci[1], e['ratio.ci90.hi'], 1e-10, '90% upper');
  assert.equal(pr.decision, 'bioequivalent', '97.02% to 104.99% lies within 80% to 125%'); assert.equal(pr.level, 0.9);
  assert.doesNotMatch(JSON.stringify(r), /unit_not_stated/);
  const w = page(r, s);
  /* review round 1: the lead names the criterion, the 90% CI, and says the decision; the numbers once, after it */
  assert.match(w.words, /^AUC: the 90% CI of the ratio of geometric means, T over R, lay within 80\.00% to 125\.00%, so average bioequivalence was shown \(ratio 100\.93%, 90% CI 97\.02% to 104\.99%\)\./);
  assert.match(w.caption, new RegExp(`\\(n = ${o.R} subjects with R first, ${o.T} with T first\\)`), 'n per order (stratum) in the legend');
  assert.match(w.details, /Limits 80\.00% to 125\.00%/); assert.match(w.details, /natural logs; the ratio of geometric means/);
  /* review round 1: the count by order is not a check; it is in the legend (n per order) and in Methods, not in Checks */
  assert.doesNotMatch(w.table, /Orders/); assert.match(w.table, /Carry-over: assumed gone before the next period; not tested/);
  const sw = (pr.checks || []).find(c => c.id === 'period_difference_shape');
  if (sw && sw.outcome === 'not_run') assert.match(w.table, /Normality: too few values to judge\./, 'review round 1: the short form');
  assert.doesNotMatch(w.table, /not checked/);
  noCode(w.words, w.caption, w.details);
  const rp = report(r, { name: 'AUC', unit: 'ng h/mL', key: 'y', decimals: 1 });
  assert.match(rp.caption, new RegExp(`n = ${o.R} subjects with R first, ${o.T} with T first`)); assert.match(rp.methods, new RegExp(`${o.R} had R first and ${o.T} had T first`));
  assert.match(rp.test, /90% CI of the ratio of geometric means, T over R, held against 80\.00% to 125\.00% \(FDA 2001; EMA 2010\)/);
  assert.doesNotMatch(rp.checks, /Orders/);
  /* review round 1: one noun for the unit on the page and in the Report: with no unit in the plan, the Report says "subject", as the page does */
  const uw = Reg.of('average_bioequivalence').reportDoc.unitWords;
  assert.equal(typeof uw, 'function'); assert.deepEqual(uw({ plan: {} }, { tr }), { one: 'subject', many: 'subjects' });
  assert.deepEqual(uw({ plan: { unit: { one: 'larva', many: 'larvae' } } }, { tr }), {}, 'the plan\'s own word stays');
  assert.match(rp.effects, /T over R: 100\.93% \(90% CI 97\.02% to 104\.99%\)/); noCode(rp.results, rp.methods, rp.caption, rp.test, rp.checks, rp.effects);
});

test('4.3 average_bioequivalence: the reference picked on the "You chose" page is the denominator; the decision does not depend on it', async () => {
  const s = xoverSheet(), e = REF.xover.expect, b = build(s, { equivReference: 'T' });
  assert.deepEqual(b.input.map(g => g.name), ['T', 'R']);
  const pr = (await run(b)).primary.result;
  near(pr.ratio, 1 / e.ratio, 1e-10, 'R over T'); near(pr.ci[0], 1 / e['ratio.ci90.hi'], 1e-10, 'lower'); near(pr.ci[1], 1 / e['ratio.ci90.lo'], 1e-10, 'upper');
  assert.equal(pr.decision, 'bioequivalent');
});

test('4.4 washout_check: Grizzle\'s t and P are G1.crossover.1\'s; shown as a check with its caution once, never switching the analysis', async () => {
  const s = xoverSheet('washout_check'), e = REF.xover.expect, o = ordersOf(), b = build(s);
  assert.equal(b.ok, true, b.reason); assert.equal(b.unit.column, 'Participant');
  const r = await run(b), pr = r.primary.result;
  /* the screen runs on the values as typed; the stored case is on natural logs (statsmodels OLS on log y), so the screen is held to the engine on the
     same input, and the engine on logs to the stored case (job stats-g4-s1 phase 2: the phase 1 line held raw-scale numbers to the log-scale reference) */
  const same = await A.washout_check(b.input, b.options);
  near(pr.carryOver.t, same.carryOver.t, 1e-12, 'carry-over t, the engine\'s own'); near(pr.carryOver.p, same.carryOver.p, 1e-12, 'carry-over P, the engine\'s own');
  const onLogs = await A.washout_check(b.input, Object.assign({}, b.options, { log: true }));
  near(Math.abs(onLogs.carryOver.t), Math.abs(e['carryover.t']), 1e-9, 'carry-over t on logs'); near(onLogs.carryOver.p, e['carryover.p'], 1e-9, 'carry-over P on logs');
  assert.equal(pr.twoStage, 'not_used'); assert.equal(pr.carryOver.switchesTest, false); assert.equal(r.primary.test, 'washout_check', 'the analysis is not switched');
  const w = page(r, s), caution = 'This check has little power and does not choose the analysis.';
  assert.match(w.words, /^AUC: the totals of both periods did not differ significantly between the two orders \(difference, T first minus R first: /);
  assert.equal(Reg.minusNote(w.words, tr), '', 'review round 1: no explanatory minus sentence');
  /* review round 1: the caution once on the page (the words), never again in All the details; once in the Report, in Results only */
  assert.equal(w.words.split(caution).length, 2, 'the caution, one plain sentence, once in the words');
  assert.equal((w.words + w.table + w.details).split('little power').length, 2, 'the caution once on the whole page');
  assert.doesNotMatch(w.table, /Orders/);
  assert.match(w.caption, new RegExp(`n = ${o.R} subjects with R first, ${o.T} with T first`));
  assert.match(w.details, /First period alone: subjects needed for the same precision about [0-9.]+ times as many/); noCode(w.words, w.caption, w.details);
  const rp = report(r, { name: 'AUC', unit: 'ng h/mL', key: 'y', decimals: 1 });
  assert.match(rp.test, /\(Freeman 1989; Senn 2002\)$/); assert.match(rp.results, /did not differ significantly between the two orders/);
  assert.equal([rp.results, rp.test, rp.checks, rp.effects].join(' ').split('little power').length, 2, 'the caution once in the Report, in Results');
  assert.equal(rp.results.split(caution).length, 2);
  assert.match(rp.checks, /^Pairing: Each subject's total of both periods, compared between the two orders$/m);
});

test('every refusal of the three is one plain sentence; a single-column sheet never reaches a margin form (the old "Mark a group column" page stays)', () => {
  for (const code of ['no_margins', 'margins_not_ordered', 'margins_exclude_null', 'ratio_margin_not_positive', 'log_needs_positive_values', 'zero-variance', 'bad_limits', 'needs_both_orders', 'too_few_units', 'not_positive', 'bad_order']) {
    const w = E.reasonSentence(code, tr, SUBJ);
    assert.match(w, /^No test was run: [^.]+\.$/, code); noCode(w);
  }
  for (const id of IDS) {
    const b = H.build({ cols: oneColumn().cols, labels: { cols: oneColumn().roles, sheet: oneColumn().sheet }, chosen: { id, factors: 'one', k: 1, equivLower: -1, equivUpper: 1 }, options: {}, engine: A });
    assert.equal(b.ok, false, id); const F = Reg.of(id);
    assert.ok(!(F.asks && F.asks(b.reason)), id + ': the refusal on one column is not one the form answers (' + b.reason + ')');
  }
});

test('project.js cleanPicks keeps the new fields with their types and caps, and nothing else', () => {
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8');
  const part = src.slice(src.indexOf('  const PICK_BAD'), src.indexOf('  function cleanFigures'));
  const cleanPicks = new Function('isRec', part + '\nreturn cleanPicks;')(v => v !== null && typeof v === 'object' && !Array.isArray(v));
  const out = cleanPicks({ tost: { equivLower: -0.5, equivUpper: '0.5', evil: 1 }, logtost: { equivRatioLower: 0.8, equivRatioUpper: 2e6 }, average_bioequivalence: { equivReference: 'R' }, washout_check: { equivReference: 'x'.repeat(201) },
    other: { equivLower: Infinity, equivUpper: 2e12 } });
  assert.deepEqual(out, { tost: { equivLower: -0.5 }, logtost: { equivRatioLower: 0.8 }, average_bioequivalence: { equivReference: 'R' } });
});
