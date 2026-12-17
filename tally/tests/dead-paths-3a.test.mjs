// Job dead-paths-3a (6 Dec 2026; Daniel 5 Dec: "the user cannot do all the work, end up there and be told 'cannot run it yet'"): the groups of
// tests/no-dead-ends.test.mjs's snapshot wired to engine models that exist, each with the chooser's own choice (TrialChoice.choose on the
// question flow's facts, tools/session-tester/test/grid.mjs facts(), never a name typed here), the plan, the hand-over and engine, the Result
// page. Methods: tally/QUESTIONS.md 6 Dec 2026 (two science checks). Numbers equal Python (tests/dead-paths-3a-refs.py, .json).
// Run from tally/: node --test tests/dead-paths-3a.test.mjs     MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { facts } from '../tools/session-tester/test/grid.mjs';
import { chromium, openResult } from './wire-three-page.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const require = createRequire(import.meta.url);
const web = f => path.join(tally, 'source', 'web', f);
const REF = JSON.parse(fs.readFileSync(path.join(here, 'dead-paths-3a-refs.json'), 'utf8'));

/* the chooser, the families and the plan as the Plan page runs them (as tests/no-dead-ends.test.mjs loads them) */
const ctx = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } });
ctx.globalThis = ctx;
const FAMILIES = ['registry.js', ...fs.readdirSync(web('families')).filter(f => f.endsWith('.js') && f !== 'registry.js').sort()].map(f => 'source/web/families/' + f);
for (const f of ['source/web/i18n.js', 'tools/session-tester/choice.js', ...FAMILIES, 'source/web/plan.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), ctx, { filename: f });
const QF = fs.readFileSync(web('qflow.js'), 'utf8'), at = QF.indexOf('const chosen = ch => ({'), end = QF.indexOf('\n  });', at);
const chosen = vm.runInContext('(() => { const chosen = ' + QF.slice(at + 'const chosen = '.length, end + 5).replace(/;\s*$/, '') + '; return chosen; })()', ctx);
const planOf = c => ctx.TallyPlan.analysis({ groups: Array.from({ length: Math.max(2, c.k || 2) }, (_, i) => 'g' + (i + 1)), flow: { rows: { work: [], question: [], groups: [] }, choice: c } });

/* the hand-over and the engine as the Result page runs them */
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
const Adapter = require(web('engine-adapter.js')), H = require(web('handover.js'));
const A = await load();
globalThis.TallyEngineA = A;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) < tol, `${what}: ${a} against ${b}`);
/* the question flow's answers as the grid walks them (grid.mjs facts) */
const ANS = { kind: 'number', amounts: 'one', sexQ: 'yes', second: 'no', lineQ: null, when: 'end', course: 'last', unit: 'subject', cross: 'no', several: false, again: 'nd', recognisable: 'nd' };
const answers = o => facts(Object.assign({}, ANS, o));
const colsOf = o => Object.keys(o).map(name => ({ name, cells: o[name] }));

/* ---- W4 + E8: two-way ANOVA on vial means, the genotype allowed for (as a main effect, no block interaction); 24 vials of 3 flies, every
   fourth vial with 1 fly (so the warning on very different numbers of readings shows); the same formula as tests/dead-paths-3a-refs.py ---- */
function w4Data() {
  const o = { Vial: [], Fly: [], Group: [], Sex: [], Genotype: [], 'Mass (mg)': [] };
  let v = 0;
  for (let g = 0; g < 2; g++) for (let s = 0; s < 2; s++) for (let k = 0; k < 2; k++) for (let r = 0; r < 3; r++) {
    v++; const n = v % 4 === 0 ? 1 : 3;
    for (let i = 0; i < n; i++) { o.Vial.push('V' + v); o.Fly.push(`V${v}-${i + 1}`); o.Group.push(['Control', 'Drug'][g]); o.Sex.push(['Female', 'Male'][s]); o.Genotype.push(['wt', 'mut'][k]);
      o['Mass (mg)'].push(String(Math.round((10 + 1.5 * g + 0.8 * s + 0.6 * g * s + 0.5 * k + ((v * 7 + i * 3 + g * 5 + s * 11 + k * 13) % 9) * 0.21) * 1e4) / 1e4)); }
  }
  return o;
}
const W4_ROLES = [{ role: 'holder' }, { role: 'id' }, { role: 'given' }, { role: 'kind' }, { role: 'kind', compare: 'allow' }, { role: 'measure' }];
const W4_SHEET = { layout: 'long', differs: 'given', together: true, reached: 'holder' };
test('W4 and E8: two-way ANOVA on vial means with the genotype allowed for: the chooser\'s plan runs; the engine equals statsmodels Type III', async () => {
  const ch = ctx.TrialChoice.choose(answers({ lineQ: 'allow', unit: 'shared' })), c = chosen(ch);
  assert.equal(c.id, 'twoway'); assert.equal(c.summary, 'mean'); assert.equal(c.blocks, 1);
  assert.equal(c.name, 'One value per vial, then Two-way ANOVA, allowing for the genotype (no interaction with it)');
  const pl = planOf(c); assert.equal(pl.canRun, true, pl.lines.join(' | '));
  /* two things allowed for stay refused (another job's group: N2) */
  const two = chosen(ctx.TrialChoice.choose(answers({ lineQ: 'allow', sexQ: 'allow', unit: 'shared' })));
  if (two.id === 'twoway' && two.blocks === 2) assert.equal(planOf(two).canRun, false);
  const b = H.build({ cols: colsOf(w4Data()), labels: { cols: W4_ROLES, sheet: W4_SHEET }, chosen: c, options: { order: ['Control', 'Drug'] } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  assert.deepEqual([b.unit.level, b.unit.n, b.unit.averaged], ['holder', 24, true]); assert.equal(b.columns.block, 'Genotype');
  assert.ok(b.warnings.includes('holder_readings_differ'), 'vials of 1 and 3 flies: the warning');
  const x = await Adapter.run(A, b), pr = x.primary.result;
  assert.equal(pr.ok, true, JSON.stringify(pr).slice(0, 300));
  assert.equal(pr.test.residualDf, REF.w4.residualDf);
  for (const r of pr.test.rows) { near(r.F, REF.w4.rows[r.term].F, 1e-8, r.term + ' F'); near(r.p, REF.w4.rows[r.term].p, 1e-10, r.term + ' P');
    assert.ok(r.effectSize && Array.isArray(r.effectSize.ci), r.term + ': partial omega squared with its 95% CI'); }
  /* the result keeps one value per vial and the block's name */
  assert.equal(x.input.groups.reduce((s, g) => s + g.values.length, 0), 24); assert.equal(x.input.groups[0].blk, 'Genotype');
});
test('page W4 and E8: the Result page names the genotype, says no block interaction is assumed, and warns of unequal vials', { skip: !chromium && 'no browser' }, async () => {
  const c = chosen(ctx.TrialChoice.choose(answers({ lineQ: 'allow', unit: 'shared' }))), o = w4Data();
  const b = await chromium.launch();
  try {
    const r = await openResult(b, { id: 'twoway', order: ['Control', 'Drug'], cols: colsOf(o), roles: W4_ROLES, sheet: W4_SHEET, choice: c });
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.doesNotMatch(r.pick + r.after, /cannot run/);
    assert.match(r.after, /The analysis allowed for genotype\./); assert.match(r.details, /no block interaction is assumed/);   // plain words (6 Dec 2026)
    assert.match(r.after, /more than twice as many readings as others/);
    assert.match(r.details, /F\(1,\s19\)/, 'the interaction on 24 vials');
    near(r.result.primary.result.interaction.p, REF.w4.rows['factor:by'].p, 1e-10, 'the page\'s interaction P');
  } finally { await b.close(); }
});

/* ---- E6: the generalised CMH test given in turn, each fly its own stratum (general association, the category unordered): 30 flies, each
   under water, sugar and yeast; the statistic equals the Landis-Heyman-Koch formula and each odds ratio statsmodels (tests/dead-paths-3a-refs.py) ---- */
const E6C = ['Water', 'Sugar', 'Yeast'], E6K = ['red', 'green', 'blue'];
const e6Cat = (f, c) => (c === 2 && f % 3 !== 1 ? 'blue' : E6K[(f * 5 + c * c * 7 + (f % 4) * c) % 3]);
function e6Data(drop) {
  const o = { Fly: [], Condition: [], Colour: [] };
  for (let f = 0; f < 30; f++) for (let c = 0; c < 3; c++) { if (drop && f === 4 && c === 1) continue; o.Fly.push('F' + (f + 1)); o.Condition.push(E6C[c]); o.Colour.push(e6Cat(f, c)); }
  return o;
}
const E6_ROLES = [{ role: 'id' }, { role: 'given' }, { role: 'measure' }], E6_SHEET = { layout: 'long', differs: 'given', together: false };
const E6_ANS = { kind: 'category', amounts: 'amounts', cross: 'both' };
test('E6 a category given in turn: the chooser\'s generalised CMH with each fly a stratum runs; Q equals the formula; each odds ratio equals statsmodels', async () => {
  const ch = ctx.TrialChoice.choose(answers(E6_ANS)), c = chosen(ch);
  assert.equal(c.id, 'gcmh'); assert.equal(c.inTurn, true); assert.equal(c.name, 'Generalised Cochran-Mantel-Haenszel test for general association, each one a stratum');
  const pl = planOf(c); assert.equal(pl.canRun, true, pl.lines.join(' | '));
  const b = H.build({ cols: colsOf(e6Data()), labels: { cols: E6_ROLES, sheet: E6_SHEET }, chosen: c, options: { order: E6C } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300)); assert.equal(b.input.length, 30, 'thirty strata, the flies'); assert.equal(b.unit.n, 30);
  const x = await Adapter.run(A, b), pr = x.primary.result;
  assert.equal(pr.ok, true, JSON.stringify(pr).slice(0, 300));
  near(pr.test.value, REF.e6.Q, 1e-9, 'Q'); near(pr.test.p, REF.e6.p, 1e-12, 'P'); assert.equal(pr.test.df, REF.e6.df);
  /* the effect sizes: each condition against water, each colour against the rest, with the 95% CI */
  for (const q of pr.each) { const e = REF.e6_each[E6C[q.group] + '|' + q.outcome]; near(q.effect.estimate, e.or, 1e-9, 'MH odds ratio ' + E6C[q.group] + ' ' + q.outcome); near(q.effect.ci[0], e.ci[0], 1e-6, 'CI low'); near(q.effect.ci[1], e.ci[1], 1e-6, 'CI high'); }
  assert.equal(pr.each.length, 6);
  /* one fly missing a condition is refused by name */
  const r = H.build({ cols: colsOf(e6Data(true)), labels: { cols: E6_ROLES, sheet: E6_SHEET }, chosen: c, options: { order: E6C } });
  assert.equal(r.ok, false); assert.equal(r.reason, 'unit_missing_condition'); assert.deepEqual(r.detail.units, ['F5']);
  assert.equal(Adapter.stopWords(r, (s, v) => globalThis.TALLY_T.tr(s, v)), 'F5 has no value under Sugar; each one needs a value under every condition.');
});
test('page E6: the Result page runs the generalised CMH within each fly with the chooser\'s choice', { skip: !chromium && 'no browser' }, async () => {
  const c = chosen(ctx.TrialChoice.choose(answers(E6_ANS)));
  const b = await chromium.launch();
  try {
    const r = await openResult(b, { id: 'gcmh', order: E6C, cols: colsOf(e6Data()), roles: E6_ROLES, sheet: E6_SHEET, choice: c });
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.doesNotMatch(r.pick + r.after, /cannot run/);
    assert.match(r.after, /The conditions differed in colour, in an analysis stratified by subject \(30 subjects\)/); assert.match(r.after, /each of the 30 subjects is its own stratum/); assert.match(r.after, /Relative to Water, the Mantel-Haenszel odds ratio of each category against the other categories was/);
    near(r.result.primary.result.test.p, REF.e6.p, 1e-12, 'the page\'s P');
  } finally { await b.close(); }
});

/* ---- the effect size gap (Q190): unordered categories through the generalised CMH test give no single estimate; in the table of several
   results each group against the first, each category against the rest, the Mantel-Haenszel odds ratio with its 95% CI, labelled pairwise and
   unadjusted (never "this test gives no estimate"); numbers equal statsmodels ---- */
const S = require(web('several.js'));
test('several results: the generalised CMH test\'s row gives each Mantel-Haenszel odds ratio with its 95% CI, pairwise and unadjusted', async () => {
  const c = chosen(ctx.TrialChoice.choose(answers(Object.assign({ several: true }, E6_ANS))));
  assert.equal(c.family, true); assert.equal(c.several.items[0].choice.id, 'gcmh'); assert.equal(planOf(c).canRun, true, planOf(c).lines.join(' | '));
  const b = H.build({ cols: colsOf(e6Data()), labels: { cols: E6_ROLES, sheet: E6_SHEET }, chosen: c.several.items[0].choice, options: { order: E6C } });
  const pr = (await Adapter.run(A, b)).primary.result, tr = (s, v) => globalThis.TALLY_T.tr(s, v), n3 = v => v.toFixed(Math.abs(v) >= 1 ? 2 : 3);   /* several.js words: 2 decimals from 1, else 3 */
  const rec = S.combine('holm', [{ role: 'main', name: 'Colour', id: 'gcmh', test: 'Generalised CMH', pr }]);
  const w = S.words(rec, tr, String).rows[0][2];
  assert.doesNotMatch(w, /gives no estimate/);
  assert.match(w, /^Mantel-Haenszel odds ratios against Water, each category against the other categories, pairwise and unadjusted: /);
  for (const g of ['Sugar', 'Yeast']) for (const k of E6K) { const e = REF.e6_each[g + '|' + k]; assert.ok(w.includes(`${g}, ${k} ${n3(e.or)} (${n3(e.ci[0])} to ${n3(e.ci[1])})`), `${g}, ${k} in: ${w}`); }
});

/* ---- E5: the Cox model with what is given, sex and their interaction, stratified by the genotype (coxph(A * B + strata(s))): the
   likelihood-ratio test of the interaction and the profile 95% CI of the ratio of hazard ratios equal statsmodels PHReg ---- */
function e5Data(fewEvents) {
  const o = { Fly: [], Group: [], Sex: [], Genotype: [], Days: [], Died: [] };
  let n = 0;
  for (let k = 0; k < 2; k++) for (let g = 0; g < 2; g++) for (let s = 0; s < 2; s++) for (let i = 0; i < 12; i++) {
    n++; const base = [40, 28][k] * (g ? (s ? 0.55 : 0.85) : 1) * (s ? 0.9 : 1);
    const t = Math.round(base * (0.35 + ((i * 7 + n * 3 + g * 5 + s * 2 + k) % 13) / 9) * 10) / 10;
    const died = (i + n) % 7 !== 0 && !(fewEvents && k === 1 && n % 12 !== 0);
    o.Fly.push('F' + n); o.Group.push(['Control', 'Drug'][g]); o.Sex.push(['Female', 'Male'][s]); o.Genotype.push(['wt', 'mut'][k]); o.Days.push(String(t)); o.Died.push(died ? 'yes' : 'no');
  }
  return o;
}
const E5_ROLES = [{ role: 'id' }, { role: 'given' }, { role: 'kind' }, { role: 'kind', compare: 'allow' }, { role: 'measure', sort: 'time' }, { role: 'event' }];
const E5_ANS = { kind: 'time', lineQ: 'allow' };
test('E5 the Cox model with an interaction, stratified by the genotype: the chooser\'s plan runs; the LR test and the profile CI equal statsmodels', async () => {
  const ch = ctx.TrialChoice.choose(answers(E5_ANS)), c = chosen(ch);
  assert.equal(c.id, 'coxinteraction'); assert.equal(c.blocks, 1);
  assert.equal(c.name, 'Cox model with what is given, sex and their interaction (ratio of hazard ratios), stratified by the genotype');
  const pl = planOf(c); assert.equal(pl.canRun, true, pl.lines.join(' | '));
  const sheet = o => ({ cols: colsOf(o), labels: { cols: E5_ROLES, sheet: E6_SHEET }, chosen: c, options: { order: ['Control', 'Drug'] } });
  const b = H.build(sheet(e5Data()));
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300)); assert.deepEqual(b.columns.strata, ['Genotype']); assert.ok(!b.warnings.includes('stratum_few_events'));
  const pr = (await Adapter.run(A, b)).primary.result, e = REF.e5;
  assert.equal(pr.ok, true, JSON.stringify(pr).slice(0, 300)); assert.equal(pr.counts.strata, 2);
  assert.equal(pr.test.method, 'likelihood_ratio'); near(pr.test.value, e.lr, 1e-8, 'LR'); near(pr.test.p, e.p, 1e-9, 'P');
  near(pr.effect.estimate, e.rhr, 1e-8, 'ratio of hazard ratios'); near(pr.effect.ci[0], e.ci[0], 1e-6, 'CI low'); near(pr.effect.ci[1], e.ci[1], 1e-6, 'CI high');
  /* a stratum with fewer than 5 events: the warning */
  const few = H.build(sheet(e5Data(true)));
  assert.equal(few.ok, true); assert.ok(few.warnings.includes('stratum_few_events'), 'the mut stratum has 4 events');
});
test('page E5: the Result page runs the stratified Cox model and names the strata', { skip: !chromium && 'no browser' }, async () => {
  const c = chosen(ctx.TrialChoice.choose(answers(E5_ANS)));
  const b = await chromium.launch();
  try {
    const r = await openResult(b, { id: 'coxinteraction', order: ['Control', 'Drug'], cols: colsOf(e5Data()), roles: E5_ROLES, sheet: E6_SHEET, choice: c });
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.doesNotMatch(r.pick + r.after, /cannot run/);
    assert.match(r.after, /Stratified by genotype\./); assert.match(r.details.replace(/\s+/g, ' '), /Strata genotype: each stratum had its own baseline hazard; the effects were assumed to be shared by all strata/);   // plain words (6 Dec 2026)
    near(r.result.primary.result.test.p, REF.e5.p, 1e-9, 'the page\'s P');
  } finally { await b.close(); }
});

/* ---- E3: one rate per fly (the unweighted least-squares slope of its mass on the day), then Welch's t test: F3 has one day only (left out and
   counted), F7 two days and F12 eight (the warning on very different numbers of readings); numbers equal numpy polyfit and SciPy ---- */
function e3Data() {
  const o = { Fly: [], Group: [], Day: [], 'Mass (mg)': [] };
  for (let g = 0; g < 2; g++) for (let f = 0; f < 10; f++) {
    const id = 'F' + (g * 10 + f + 1), days = id === 'F3' ? [0] : id === 'F7' ? [0, 6] : id === 'F12' ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 6];
    for (const d of days) { o.Fly.push(id); o.Group.push(['Control', 'Drug'][g]); o.Day.push(String(d));
      o['Mass (mg)'].push(String(Math.round((5 + 0.1 * f + (0.30 + 0.12 * g + 0.02 * ((f * 7 + g) % 5)) * d + ((f * 3 + d * 5 + g) % 7) * 0.05) * 1e4) / 1e4)); }
  }
  return o;
}
const E3_ROLES = [{ role: 'id' }, { role: 'given' }, { role: 'date' }, { role: 'measure' }];
const E3_ANS = { when: 'daily', course: 'speed', sexQ: undefined };
test('E3 one rate per fly, then Welch\'s t test: the chooser\'s plan runs; the rates and the test equal numpy and SciPy; F3 left out and counted', async () => {
  const ch = ctx.TrialChoice.choose(answers(E3_ANS)), c = chosen(ch);
  assert.equal(c.id, 'welch'); assert.equal(c.slope, true); assert.equal(c.name, 'One rate per fly (the slope of its readings over time), then Welch\'s t test');
  const pl = planOf(c); assert.equal(pl.canRun, true, pl.lines.join(' | ')); assert.match(pl.test, /on each one's slope over time$/);
  const b = H.build({ cols: colsOf(e3Data()), labels: { cols: E3_ROLES, sheet: E6_SHEET }, chosen: c, options: { order: ['Control', 'Drug'] } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  assert.deepEqual([b.rate.units, b.rate.dropped, b.rate.unit, b.rate.time, b.rate.of], [19, 1, 'mg', 'day', 'Mass']);
  assert.deepEqual(b.input.map(g => g.values.length), REF.e3.n); assert.ok(b.warnings.includes('unit_readings_differ'), 'two days against eight: the warning');
  const pr = (await Adapter.run(A, b)).primary.result, e = REF.e3;
  assert.equal(pr.ok, true, JSON.stringify(pr).slice(0, 300));
  near(pr.test.value, e.t, 1e-8, 't'); near(pr.test.p, e.p, 1e-12, 'P'); near(pr.effect.estimate, e.diff, 1e-10, 'difference in rates'); near(pr.effect.ci[0], e.ci[0], 1e-8, 'CI low'); near(pr.effect.ci[1], e.ci[1], 1e-8, 'CI high');
  /* on the log scale a value at or below 0 is refused */
  const o = e3Data(); o['Mass (mg)'][5] = '0';
  const r = H.build({ cols: colsOf(o), labels: { cols: E3_ROLES, sheet: E6_SHEET }, chosen: Object.assign({}, c, { log: true }), options: { order: ['Control', 'Drug'] } });
  assert.equal(r.ok, false); assert.equal(r.reason, 'values_not_above_zero'); assert.deepEqual(r.rows, [5]);
  /* two-way ANOVA on vial means of the rates (holder means and a rate together) runs as chosen */
  const tw = chosen(ctx.TrialChoice.choose(answers(Object.assign({}, E3_ANS, { sexQ: 'yes', unit: 'shared' }))));
  assert.equal(tw.id, 'twoway'); assert.equal(tw.summary, 'mean'); assert.equal(planOf(tw).canRun, true, planOf(tw).lines.join(' | '));
});
test('page E3: the Result page compares the rates in mg per day and says how many readings gave how many rates', { skip: !chromium && 'no browser' }, async () => {
  const c = chosen(ctx.TrialChoice.choose(answers(E3_ANS)));
  const b = await chromium.launch();
  try {
    const r = await openResult(b, { id: 'welch', order: ['Control', 'Drug'], cols: colsOf(e3Data()), roles: E3_ROLES, sheet: E6_SHEET, choice: c });
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.doesNotMatch(r.pick + r.after, /cannot run/);
    assert.match(r.after, /78 readings over time gave 19 rates/); assert.match(r.after, /1 subject left out: fewer than 2 distinct times/);
    assert.match(r.after, /mg per day/); assert.doesNotMatch(r.after, /\d\smg[^\s]*\s(?!per)/, 'never in the measure\'s own unit');
    assert.match(r.after, /more than twice as many readings over time/);
    near(r.result.primary.result.test.p, REF.e3.p, 1e-12, 'the page\'s P');
  } finally { await b.close(); }
});

/* ---- fix round (science review, 6 Dec 2026): partial omega squared of W4, a confounded block, the log rate, calendar dates, two-way on vial
   means of rates; every number against tests/dead-paths-3a-refs.py ---- */
test('W4: partial omega squared and its 95% CI for each term equal SciPy (noncentral F inversion); a block confounded with the group is refused', async () => {
  const c = chosen(ctx.TrialChoice.choose(answers({ lineQ: 'allow', unit: 'shared' })));
  const b = H.build({ cols: colsOf(w4Data()), labels: { cols: W4_ROLES, sheet: W4_SHEET }, chosen: c, options: { order: ['Control', 'Drug'] } });
  const pr = (await Adapter.run(A, b)).primary.result;
  for (const r of pr.test.rows) { const e = REF.w4.rows[r.term].omega; near(r.effectSize.estimate, e.estimate, 1e-8, r.term + ' omega'); near(r.effectSize.ci[0], e.ci[0], 1e-8, r.term + ' CI low'); near(r.effectSize.ci[1], e.ci[1], 1e-8, r.term + ' CI high'); }
  const o = w4Data(); o.Genotype = o.Group.slice();
  const x = await Adapter.run(A, H.build({ cols: colsOf(o), labels: { cols: W4_ROLES, sheet: W4_SHEET }, chosen: c, options: { order: ['Control', 'Drug'] } }));
  assert.equal(x.primary.result.ok, false); assert.equal(x.primary.result.reason, 'aliased_terms');
});
const e3Build = (o, c) => H.build({ cols: colsOf(o), labels: { cols: E3_ROLES, sheet: E6_SHEET }, chosen: c, options: { order: ['Control', 'Drug'] } });
/* the words changed 6 Dec 2026 (job report-routes, science review): the ratio of the daily factors */
test('E3 on the log scale: each fly\'s slope of log mass; Welch\'s test equals SciPy; the relative percentage change per day equals 100(e^x - 1)', async () => {
  const c = Object.assign({}, chosen(ctx.TrialChoice.choose(answers(E3_ANS))), { log: true, name: 'One rate per fly (the slope of its log readings over time), then Welch\'s t test' });
  assert.equal(planOf(c).canRun, true, planOf(c).lines.join(' | '));
  const b = e3Build(e3Data(), c); assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300)); assert.equal(b.rate.log, true);
  const pr = (await Adapter.run(A, b)).primary.result, e = REF.e3log;
  near(pr.test.value, e.t, 1e-8, 't'); near(pr.test.p, e.p, 1e-12, 'P'); near(pr.effect.estimate, e.diff, 1e-12, 'difference of log slopes'); near(pr.effect.ci[0], e.ci[0], 1e-10, 'CI low'); near(pr.effect.ci[1], e.ci[1], 1e-10, 'CI high');
  const q = S.ratePercent(pr.effect.estimate, pr.effect.ci);
  near(q.estimate, e.pct[0], 1e-9, '% estimate'); near(q.ci[0], e.pct[1], 1e-9, '% CI low'); near(q.ci[1], e.pct[2], 1e-9, '% CI high');
  assert.equal(S.rateWords({ of: ['Drug', 'Control'], estimate: pr.effect.estimate, ci: pr.effect.ci }, 'day', (s, v) => globalThis.TALLY_T.tr(s, v)), 'Drug against Control: each day\'s multiplying factor was 1.59% higher (ratio 1.0159; 95% CI 1.0121 to 1.0198)');
  /* in the several-results row */
  const rec = S.combine('holm', [{ role: 'main', name: 'Mass', test: 'Welch', pr, measure: 'Mass (log units per day)' }]);
  assert.match(S.words(rec, (s, v) => globalThis.TALLY_T.tr(s, v), String).rows[0][2], /each day's multiplying factor was 1\.59% higher \(ratio 1\.0159; 95% CI 1\.0121 to 1\.0198\)/);
});
test('E3 with calendar dates: the days between dates, across the clock change, give the rates per day; Welch\'s test equals SciPy', async () => {
  const c = chosen(ctx.TrialChoice.choose(answers(E3_ANS))), o = e3Data();
  o.Day = o.Day.map(d => new Date(Date.UTC(2026, 2, 24 + Number(d))).toISOString().slice(0, 10));
  const b = e3Build(o, c); assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300)); assert.equal(b.rate.time, 'day');
  const pr = (await Adapter.run(A, b)).primary.result, e = REF.e3dates;
  near(pr.test.value, e.t, 1e-8, 't'); near(pr.test.p, e.p, 1e-12, 'P'); near(pr.effect.estimate, e.diff, 1e-10, 'difference'); near(pr.effect.ci[0], e.ci[0], 1e-8, 'CI low'); near(pr.effect.ci[1], e.ci[1], 1e-8, 'CI high');
});
function e3twData() {
  const o = { Vial: [], Fly: [], Group: [], Sex: [], Day: [], 'Mass (mg)': [] };
  for (let g = 0; g < 2; g++) for (let s = 0; s < 2; s++) for (let v = 0; v < 3; v++) for (let i = 0; i < 3; i++) for (const d of [0, 2, 4]) {
    const vial = 'V' + (g * 6 + s * 3 + v + 1);
    o.Vial.push(vial); o.Fly.push(`${vial}-${i + 1}`); o.Group.push(['Control', 'Drug'][g]); o.Sex.push(['Female', 'Male'][s]); o.Day.push(String(d));
    o['Mass (mg)'].push(String(Math.round((5 + 0.2 * i + (0.3 + 0.1 * g + 0.05 * s + 0.08 * g * s + 0.01 * ((v * 5 + i * 3 + g + s) % 7)) * d + ((v * 3 + i * 5 + d * 7 + g + 2 * s) % 6) * 0.04) * 1e4) / 1e4));
  }
  return o;
}
test('E3 with two questions on vial means of the rates: the chooser\'s plan runs; two-way ANOVA equals statsmodels Type III', async () => {
  const c = chosen(ctx.TrialChoice.choose(answers(Object.assign({}, E3_ANS, { sexQ: 'yes', unit: 'shared' }))));
  assert.deepEqual([c.id, c.summary, c.slope], ['twoway', 'mean', true]);
  const b = H.build({ cols: colsOf(e3twData()), labels: { cols: [{ role: 'holder' }, { role: 'id' }, { role: 'given' }, { role: 'kind' }, { role: 'date' }, { role: 'measure' }], sheet: W4_SHEET }, chosen: c, options: { order: ['Control', 'Drug'] } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300)); assert.deepEqual([b.rate.units, b.unit.n], [36, 12]);
  const pr = (await Adapter.run(A, b)).primary.result, e = REF.e3tw;
  assert.equal(pr.ok, true, JSON.stringify(pr).slice(0, 300)); assert.equal(pr.test.residualDf, e.residualDf);
  for (const r of pr.test.rows) { near(r.F, e.rows[r.term].F, 1e-6, r.term + ' F'); near(r.p, e.rows[r.term].p, 1e-12, r.term + ' P'); }
});
test('page E3 on the log scale: the Result page gives the difference of log slopes as a relative percentage per day with its 95% CI', { skip: !chromium && 'no browser' }, async () => {
  const c = Object.assign({}, chosen(ctx.TrialChoice.choose(answers(E3_ANS))), { log: true, name: 'One rate per fly (the slope of its log readings over time), then Welch\'s t test' });
  const b = await chromium.launch();
  try {
    const r = await openResult(b, { id: 'welch', order: ['Control', 'Drug'], cols: colsOf(e3Data()), roles: E3_ROLES, sheet: E6_SHEET, choice: c });
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.doesNotMatch(r.pick + r.after, /cannot run/);
    const pc = v => v.toFixed(2) + '%', e = REF.e3log.pct;
    /* changed 6 Dec 2026 (job report-routes, science review): the ratio of the daily factors, never "faster" from the sign */
    assert.ok(r.after.includes(`Drug against Control: each day's multiplying factor was ${e[0].toPrecision(3)}% higher (ratio ${(1 + e[0] / 100).toFixed(4)}; 95% CI ${(1 + e[1] / 100).toFixed(4)} to ${(1 + e[2] / 100).toFixed(4)})`), r.after.slice(0, 900));
  } finally { await b.close(); }
});
