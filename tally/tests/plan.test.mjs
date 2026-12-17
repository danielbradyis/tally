// Plan page (source/web/plan.js, design plan P2): the analysis comes from Tally's chooser (TrialChoice.decide), never
// from the user; the unit of analysis follows the housing answers; the question words pass the question rule
// (tools/questions-walk.mjs: no question asks the user to know statistics).
// Run from tally/: node --test tests/plan.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const ctx = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } });
ctx.globalThis = ctx;
/* the family files before the plan, as the page packs them (job registry-2: the tests the plan can run are theirs) */
const FAMILIES = ['registry.js', ...fs.readdirSync(path.join(tally, 'source/web/families')).filter(f => f.endsWith('.js') && f !== 'registry.js').sort()].map(f => 'source/web/families/' + f);
for (const f of ['source/web/i18n.js', 'tools/session-tester/choice.js', ...FAMILIES, 'source/web/plan.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), ctx, { filename: f });
const P = ctx.TallyPlan;

test('three diets: Welch ANOVA, then Welch t for each pair with Holm, 3 pairs, alpha 0.05', () => {
  const r = P.analysis({ groups: ['Leaf', 'Blend', 'Pellet'] });
  assert.equal(r.id, 'welchanova');
  assert.equal(r.pairs, 3);
  assert.equal(r.alpha, 0.05);
  assert.match(r.test, /Welch's ANOVA, then Welch's t-test for each pair with Holm's correction, two-sided/);
  assert.deepEqual([...r.robustness], ['kruskal', 'permutation']);
});

test('two groups: Welch t; a treatment given per cage makes the cage the unit', () => {
  const r = P.analysis({ groups: ['Chow', 'High-fat'], share: 'yes', whole: 'yes' });
  assert.equal(r.id, 'welch');
  assert.match(r.test, /on cage means/);
  assert.equal(P.unitIsHolder({ share: 'yes', whole: 'no' }), false);
  assert.equal(P.analysis({ groups: ['Leaf'] }), null, 'no analysis with one group');
});

test('o_reach Not sure counts the holder as one only while o_reach is still asked (o_differs yes)', () => {
  const fl = (differs, reach) => ({ flow: { answers: { o_differs: { id: differs }, o_reach: { id: reach } } } });
  assert.equal(P.unitIsHolder(Object.assign({ share: 'yes' }, fl('yes', 'nd'))), true);
  assert.equal(P.unitIsHolder(Object.assign({ share: 'yes' }, fl('no', 'nd'))), false, 'o_reach not asked: a stale answer is ignored');
});

test('a difference in percent is in percentage points', () => {
  assert.equal(P.diffUnit('percent (%)'), 'percentage points');
  assert.equal(P.diffUnit('gram (g)'), 'g');
});

test('the plan page asks no question of its own: the locked question flow asks them (qflow.js, tools/session-tester)', () => {
  const src = fs.readFileSync(path.join(tally, 'source/web/plan.js'), 'utf8');
  const asks = [...src.matchAll(/(?:title|ask): tr\('((?:[^'\\]|\\.)*)'/g)].map(m => m[1]);
  assert.deepEqual(asks, []);
  assert.doesNotMatch(src, /renderCard|function cards/);
});

/* From the question flow: the row follows the flow's own chooser (a.flow.choice, qflow.js), never a fixed family. */
const flow = (groups, choice) => ({ groups, flow: { rows: { work: [], question: [], groups: [] }, choice: Object.assign({ k: groups.length, follow: null, factors: 'one', unsupported: '', describe: false, summary: null, start: false, blocks: 0, sexWithin: false, log: false, reps: false, period: false, mixed: false, family: false }, choice) } });
const N = ctx.TrialChoice.TEST_NAMES;

test('flow: the chooser picked Welch ANOVA with every pair: the row says so and Tally can run it', () => {
  const r = P.analysis(flow(['Leaf', 'Blend', 'Pellet'], { id: 'welchanova', name: N.welchanova, follow: 'pairs' }));
  assert.equal(r.id, 'welchanova'); assert.equal(r.canRun, true); assert.equal(r.pairs, 3); assert.equal(r.alpha, 0.05); assert.equal(r.sided, 'two');
  assert.deepEqual([...r.lines], ["Welch's ANOVA, then Welch's t-test for each pair with Holm's correction, two-sided", 'Significance level 0.05, 3 pairwise comparisons', 'A value is left out only with a recorded reason']);
});

test('flow: amounts are compared with the side without it, as the chooser planned', () => {
  const r = P.analysis(flow(['water', 'drug, lower amount', 'drug, higher amount'], { id: 'welchanova', name: N.welchanova, follow: 'control' }));
  assert.equal(r.control, 'water'); assert.equal(r.pairs, 2);
  assert.match(r.test, /for each group against water with Holm's correction/);
  assert.equal(r.comparisons, '2 comparisons against water, Holm-adjusted');
});

/* changed 6 Dec 2026 (job allow-for): this pinned the placeholder of before PR 1820 (canRun false, "cannot run this test yet"). Daniel, 4 Dec
   (tally/docs/now/DECISIONS.md, "Trial scope"): "All 36 tests wired before 15 Dec, no dead ends". The flow's additive plan now runs, in the family's words */
test('flow: the additive model of the question flow runs as chosen, named in the family\'s plan words, never replaced by the Welch family', () => {
  const name = 'the additive model: the sides compared, allowing for the stage, the egg batch and the start value (no interaction)';
  const r = P.analysis(flow(['a', 'b', 'c'], { id: 'additive', name, follow: 'pairs', start: true, blocks: 2 }));
  assert.equal(r.id, 'additive'); assert.equal(r.canRun, true); assert.deepEqual([...r.robustness], []);
  assert.doesNotMatch(r.lines.join(' | '), /cannot run this test yet/);
  assert.match(r.lines[0], /^General linear model with no interaction, allowing for the blocks/);
  /* the same id with something added (holder means) is not the plain test either */
  assert.equal(P.analysis(flow(['a', 'b'], { id: 'welch', name: 'On one value per cage: ' + N.welch, summary: 'mean' })).canRun, false);
  assert.equal(P.analysis(flow(['a', 'b'], { id: 'welch', name: N.welch })).canRun, true);
});

test('flow: no comparison (the values are described): no test, no sample size row, and the plan can be sealed', () => {
  const a = flow([], { id: '', name: '', k: 1, describe: true, unsupported: 'Fewer than two groups are named.' });
  const r = P.analysis(a);
  assert.equal(r.none, true); assert.equal(r.canRun, false); assert.deepEqual([...r.lines], ['No test is planned: the values are described']);
  a.flow.rows = { work: [['w', 'o_source']], question: [['q', 'q_aim']], groups: [['g', 's_picture']] };
  const p = { plan: { answers: a } };
  assert.deepEqual([...P.rows(p).map(x => x[0])], ['work', 'question', 'groups', 'analysis']);
  assert.equal(P.done(p), true);
  a.flow.choice.describe = false;
  assert.equal(P.done(p), false, 'answers that reach no test and no description are not sealed');
});

/* the words for a plan of one test that is one comparison in count only come from the test's family (planCount, 29 Nov 2026) */
test('flow: two factors, a correlation and a table test word their plan from their family; a paired test keeps "one comparison"', () => {
  const say = (id, extra) => P.analysis(flow(['A', 'B'], Object.assign({ id, name: N[id] }, extra)));
  const tw = say('twoway', { factors: 'two' }), pe = say('pearson', { factors: 'one' }), fi = say('fisher'), pt = say('pairedt');
  for (const r of [tw, pe, fi, pt]) assert.equal(r.canRun, true);
  { assert.equal(tw.comparisons, 'Each factor and their interaction'); assert.ok(tw.lines.includes('Significance level 0.05, each factor and their interaction')); }
  assert.equal(pe.comparisons, 'One correlation');
  assert.equal(fi.comparisons, 'One test of the counts');
  assert.equal(pt.comparisons, 'One comparison');
});

test('plan-novice L4e: a one-group plan has its "Your groups" row answered (nothing to name)', () => {
  const mk = (differs, groups) => ({ plan: { answers: { flow: { rows: { work: ['Plants'], question: ['Height'], groups }, choice: { id: 'onesample', k: 1 }, answers: { o_differs: { id: differs } } } } } });
  const g = p => P.rows(p).find(r => r[0] === 'groups');
  assert.equal(g(mk('no', []))[2].length, 1, 'one group: the row says so');
  assert.equal(g(mk('no', [['A, B', 'groups']]))[2][0], 'A, B', 'a sentence from the flow is kept');
  assert.equal(g(mk('yes', []))[2].length, 0, 'something given on purpose and no groups: still to answer');
});

/* G5-S2 fix round 1, item 3 (10 Dec 2026): one-way ANOVA with a named control is never a dead end: it runs as Dunnett's test of each group
   against that control (families/posthoc.js, engine dunnett), the control the group the user named (g[0], as independent.js planCompares);
   Welch's ANOVA, its log form and Kruskal-Wallis keep Holm */
test('flow: one-way ANOVA against a named control runs as Dunnett\'s test against that control, never "cannot run this test yet"', () => {
  const r = P.analysis(flow(['water', 'low', 'high'], { id: 'anova', name: N.anova, follow: 'control', controlNamed: true }));
  assert.equal(r.canRun, true); assert.equal(r.id, 'dunnett'); assert.equal(r.control, 'water'); assert.equal(r.pairs, 2);
  assert.match(r.test, /Dunnett's test of each group against water, the control/);
  assert.doesNotMatch([...r.lines].join(' ') + r.comparisons, /cannot run|Holm/);
  const w = P.analysis(flow(['water', 'low', 'high'], { id: 'welchanova', name: N.welchanova, follow: 'control', controlNamed: true }));
  assert.equal(w.id, 'welchanova'); assert.match(w.comparisons, /Holm/);
  const unnamed = P.analysis(flow(['water', 'low', 'high'], { id: 'anova', name: N.anova, follow: 'control', controlNamed: false }));
  assert.equal(unnamed.id, 'anova'); assert.equal(unnamed.control, ''); assert.equal(unnamed.pairs, 3);
});
