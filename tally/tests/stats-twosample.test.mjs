// Job stats-g2-s1 (10 Dec 2026): the two-sample screens, node part. For rows 2.11 (Kolmogorov-Smirnov), 2.12 (Moses, Wald-Wolfowitz), 2.13 (Yuen)
// the hand-over and the engine adapter's run of families/twosample.js, and for rows 2.7 and 2.8 (Hodges-Lehmann, rank analysis beside the primary)
// the Mann-Whitney check beside Welch's t-test (families/independent.js), each held against the engine's referenced values
// (tests/stats-twosample-data.mjs names each reference). The page part is tests/stats-twosample-page.test.mjs.
// Run from tally/: node --test tests/stats-twosample.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { REF, sheet } from './stats-twosample-data.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/independent.js'); require('../source/web/families/twosample.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const IDS = ['yuen', 'kstwo', 'moses', 'wald_wolfowitz'];
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got} against ${want}`);
const labels = c => ({ cols: c.roles, sheet: { layout: 'long', differs: 'given', together: false } });
const build = (c, chosen = {}) => H.build({ cols: c.cols, labels: labels(c), chosen: Object.assign({ id: c.id, factors: 'one', k: 2 }, chosen), options: { order: c.order }, engine: A });
const run = async c => { const b = build(c); assert.equal(b.ok, true, b.reason); return E.run(A, b); };

test('registry: the four tests are in the two-sample family, on the list beside the two-group tests, and the chooser knows them', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'twosample', id);
    assert.ok(L.GROUPS.find(g => g[0] === 'two groups')[1].includes(id), id + ' with the two-group tests');
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines');
    assert.ok(C.BUILT.has(id), id + ' in the chooser');
  }
});

test('2.13 Yuen: the hand-over gives the two groups, the run gives SciPy\'s trimmed t (second group minus first)', async () => {
  const r = await run(sheet('yuen')), pr = r.primary.result, x = REF.yuen.expect;
  assert.equal(r.ok, true); assert.equal(pr.ok, true, pr.reason);
  assert.deepEqual(r.input.groups.map(g => g.values), [REF.yuen.a, REF.yuen.b]);
  for (const [k, v] of [['statistic', pr.statistic], ['p', pr.p], ['df', pr.df], ['difference', pr.difference], ['ci.0', pr.ci[0]], ['ci.1', pr.ci[1]]]) near(v, x[k], 1e-9, 'yuen ' + k);
  assert.equal(pr.trim, 0.2);
});

test('2.11 Kolmogorov-Smirnov: D = 3/4 and the exact P = 8/35, worked by hand', async () => {
  const r = await run(sheet('kstwo')), t = r.primary.result.test;
  assert.equal(t.value, REF.kstwo.expect.D); near(t.p, REF.kstwo.expect.p, 1e-14, 'P'); assert.equal(t.method, 'exact');
});

test('2.12 Moses: the first group is the control; spans and exact P as the enumeration', async () => {
  const r = await run(sheet('moses')), pr = r.primary.result, x = REF.moses.expect;
  assert.equal(pr.control, 'Control'); assert.equal(pr.other, 'Treated');
  assert.equal(pr.untrimmed.span, x.span); near(pr.untrimmed.p, x.p, 1e-10, 'P untrimmed');
  assert.equal(pr.trimmed.trim, x.trim); assert.equal(pr.trimmed.span, x.spanTrimmed); near(pr.trimmed.p, x.pTrimmed, 1e-10, 'P trimmed');
});

test('2.12 Wald-Wolfowitz: runs and exact P; with ties the fewest and most runs, P for the most', async () => {
  const r = await run(sheet('wald_wolfowitz')), pr = r.primary.result, x = REF.wald_wolfowitz.expect;
  assert.equal(pr.fewest.runs, x.fewest); assert.equal(pr.most.runs, x.most); near(pr.p, x.pMost, 1e-10, 'P');
  const t = (await run(sheet('wald_wolfowitz', 'wwTies'))).primary.result, y = REF.wwTies.expect;
  assert.deepEqual([t.fewest.runs, t.most.runs], [y.fewest, y.most]); near(t.p, y.pMost, 1e-10, 'P with ties'); near(t.fewest.p, y.pFewest, 1e-10, 'P fewest');
});

test('2.7 and 2.8: beside Welch\'s t-test the Mann-Whitney check gives the Hodges-Lehmann shift and its interval as R wilcox.test; the same when it is the planned test', async () => {
  const x = REF.hl.expect;
  for (const id of ['welch', 'mannwhitney']) {
    const r = await run(sheet(id, 'hl')), mw = id === 'welch' ? r.robustness.find(q => q.test === 'mannwhitney').result : r.primary.result, e = mw.effect;
    assert.equal(r.primary.test, id);
    assert.deepEqual(e.of, [1, 0], 'Treated against Control');
    near(e.ci[0], x.ci[0], 2e-4, id + ' lower'); near(e.ci[1], x.ci[1], 2e-4, id + ' upper'); near(e.achievedLevel, x.achievedConf, 1e-12, id + ' level');
    /* R gives a root of the flat W; the engine the median of the 56 differences: both in the middle stretch */
    const d = REF.hl.b.flatMap(b => REF.hl.a.map(a => b - a)).sort((p, q) => p - q);
    assert.ok(e.estimate >= d[27] - 1e-12 && e.estimate <= d[28] + 1e-12 && x.estimate >= d[27] - 2e-4 && x.estimate <= d[28] + 2e-4, id + ' estimate');
  }
});

test('refusals: three groups do not fit, and the engine\'s refusals of these tests are plain sentences', async () => {
  const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v && k in v ? v[k] : '{' + k + '}'));
  const c = sheet('yuen'); c.cols[1].cells[0] = 'Third'; c.cols[1].cells[1] = 'Third'; c.cols[1].cells[2] = 'Third'; c.order = ['Control', 'Treated', 'Third'];
  const b = build(c); assert.equal(b.ok, true); assert.equal(b.input.length, 3);
  assert.equal(Reg.of('yuen').fits('yuen', b.input), 'test_does_not_fit_the_groups');
  const no = await E.run(A, b); assert.equal(no.ok, false); assert.equal(no.reason, 'test_does_not_fit_the_groups');
  assert.equal(L.reason('yuen', Reg.of('yuen').tests.yuen, { k: 3, many: 'samples' }, tr), 'Needs 2 groups, you have 3.');
  for (const code of ['too_few_values', 'too_few_values_after_trimming', 'no_spread_after_winsorising', 'trim_leaves_fewer_than_2_controls']) {
    const w = E.reasonWords(code, tr); assert.ok(w && /^No test was run: /.test(w) && !w.includes('_'), code + ': ' + w);
  }
  const y = await A.yuen({ x: [4, 4, 4, 4], y: [2, 2, 2] }); assert.equal(y.reason, 'no_spread_after_winsorising');
  const m = await A.moses([{ values: [1, 2, 3] }, { values: [4, 5] }]); assert.equal(m.reason, 'trim_leaves_fewer_than_2_controls');
});

test('fix round 1: the list lines are plain (no "extreme reactions", no "runs" unexplained), and the engine record is checked against the plan', () => {
  for (const id of IDS) for (const line of L.WORDS[id]) assert.ok(!/extreme reactions|\bruns?\b|trimmed|winsori|distribution/i.test(line), id + ': ' + line);
  const F = Reg.of('yuen');
  assert.equal(F.plannedAs({ alpha: 0.05 }, { ok: true, analysis: 'yuen', alternative: 'two-sided', level: 0.95 }), true);
  assert.equal(F.plannedAs({ alpha: 0.05 }, { ok: true, analysis: 'yuen', alternative: 'less', level: 0.95 }), false, 'a one-sided Yuen is not the plan');
  assert.equal(F.plannedAs({ alpha: 0.01 }, { ok: true, test: { sided: 'two', alpha: 0.05 }, analysis: 'ks_two' }), false, 'KS at another level is not the plan');
  assert.equal(F.plannedAs({ alpha: 0.05 }, { ok: true, test: { sided: 'two', alpha: 0.05 }, analysis: 'ks_two' }), true);
  assert.equal(F.plannedAs({ alpha: 0.05 }, { ok: true, analysis: 'moses', sided: 'one' }), true);
  assert.equal(F.plannedAs({ alpha: 0.05 }, { ok: true, analysis: 'wald_wolfowitz', sided: 'two' }), false);
  const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v && k in v ? v[k] : '{' + k + '}'));
  assert.equal(E.reasonWords('too_few_values', tr), 'No test was run: there are too few values for this test.');
});
