// Job stats-g2-s2 (10 Dec 2026): the screens of rows 2.9 (nested t-test, nested one-way ANOVA), 2.14 (z-test with a known SD), 2.15 (Brunner-Munzel)
// and 2.16 (tests from summary statistics), node part: the hand-over and the engine adapter's run of each family, held against the referenced values
// (tests/stats-g2s2-data.mjs names each reference), the right n for nested data (the holders), and every refusal in a sentence. The page part is
// tests/stats-g2s2-page.test.mjs. Run from tally/: node --test tests/stats-g2s2.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { REF, bmSheet, zSheet, nestSheet, summaryRows } from './stats-g2s2-data.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
for (const f of ['independent', 'twosample', 'knownsd', 'nested', 'summary']) require('../source/web/families/' + f + '.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} against ${want}`);
const build = (c, chosen = {}, options = {}) => H.build({ cols: c.cols, labels: { cols: c.roles, sheet: c.sheet }, chosen: Object.assign({ id: c.id, factors: 'one', k: c.order.length || 1 }, chosen), options: Object.assign(c.order.length ? { order: c.order } : {}, options), engine: A });
const run = async (b) => { assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return r; };
const said = b => { const w = E.stopWords(b, tr, { one: 'mouse', many: 'mice' }); assert.ok(/^No test was run: /.test(w) && !/_|undefined/.test(w), w); return w; };
const IDS = { brunnermunzel: 'twosample', zknown: 'knownsd', nestedt: 'nested', nestedanova: 'nested', fromsummary: 'summary' };

test('registry: the five tests are in their families, on the list with three lines each, and the chooser knows them', () => {
  for (const [id, fam] of Object.entries(IDS)) {
    assert.equal(Reg.of(id).id, fam, id);
    assert.ok(L.ORDER.includes(id), id + ' on the list');
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines');
    assert.ok(C.BUILT.has(id), id + ' in the chooser');
  }
  assert.ok(L.GROUPS.find(g => g[0] === 'two groups')[1].includes('brunnermunzel'));
  assert.deepEqual(L.GROUPS.find(g => g[0] === 'groups in shared holders')[1], ['nestedt', 'nestedanova']);
  assert.ok(L.GROUPS.find(g => g[0] === 'one group and a known value')[1].includes('zknown'));
});

test('2.15 Brunner-Munzel: estimate, se, df and interval as R brunnermunzel 2.0, P as mpmath from R\'s statistic', async () => {
  const r = await run(build(bmSheet())), pr = r.primary.result, x = REF.bm;
  assert.equal(r.primary.test, 'brunnermunzel'); assert.deepEqual(r.input.groups.map(g => g.values), [x.a, x.b]);
  near(pr.effect.estimate, x.r.bm_package_estimate, 1e-12, 'estimate'); near(pr.effect.se, x.r.bm_package_se, 1e-10, 'se'); near(pr.effect.df, x.r.bm_package_df, 1e-8, 'df');
  near(pr.effect.ci[0], x.ci[0], 1e-8, 'lower'); near(pr.effect.ci[1], x.ci[1], 1e-8, 'upper');
  near(pr.test.value, x.p.statistic, 1e-8, 'statistic'); near(pr.test.p, x.p.p, 1e-8, 'P');
  /* groups that do not overlap: no test, said in a sentence */
  const sep = bmSheet(); sep.cols[2].cells = sep.cols[2].cells.map((v, i) => String(i < x.a.length ? i : 100 + i));
  const s = await E.run(A, build(sep));
  assert.equal(s.primary.result.reason, 'no_placement_spread');
  assert.match(E.reasonSentence('no_placement_spread', tr), /do not overlap/);
});

test('2.14 z-test with a known SD: mean, z, P and interval as SciPy; the reference value and SD typed, or the plan\'s value; refusals in sentences', async () => {
  const x = REF.z, r = await run(build(zSheet(), { zValue: x.mu, knownSd: x.sigma })), pr = r.primary.result;
  assert.equal(r.primary.test, 'zknown');
  near(pr.mean, x.expect.mean, 1e-9, 'mean'); near(pr.statistic, x.expect.statistic, 1e-9, 'z'); near(pr.p, x.expect.p, 1e-9, 'P');
  near(pr.ci[0], x.expect['ci.0'], 1e-9, 'lower'); near(pr.ci[1], x.expect['ci.1'], 1e-9, 'upper');
  near((await run(build(zSheet(), { fixed: x.mu, knownSd: x.sigma }))).primary.result.p, x.expect.p, 1e-9, 'the plan\'s value');
  const noSd = build(zSheet(), { zValue: x.mu }), noValue = build(zSheet(), { knownSd: x.sigma }), zero = build(zSheet(), { zValue: x.mu, knownSd: 0 });
  assert.equal(noSd.reason, 'no_known_sd'); assert.equal(noValue.reason, 'no_fixed_value'); assert.equal(zero.reason, 'no_known_sd');
  assert.match(said(noSd), /known SD/); assert.match(said(noValue), /reference value/);
});

test('2.9 nested t-test, 6 and 6 cages: the holders are the unit (n = 12 of 42 mice), the model\'s t, df, P and interval as R (Kenward-Roger)', async () => {
  const d = REF.nestD, b = build(nestSheet('nestD', ['ctrl', 'drug']));
  assert.deepEqual([b.unit.level, b.unit.n, b.unit.rows], ['holder', 12, 42]);
  const r = await run(b), pr = r.primary.result, c = d.ref.con;
  assert.equal(r.primary.test, 'nestedt'); assert.equal(pr.model.route, 'model');
  assert.deepEqual(pr.groups.map(g => g.holders), [6, 6]);
  near(pr.test.value ** 2, d.ref.F.F, 1e-5, 't squared is R\'s F'); near(pr.test.df, c.df, 1e-5, 'df'); near(pr.test.p, c.p, 1e-5, 'P');
  near(pr.effect.estimate, c.est, 1e-6, 'difference'); near(pr.effect.ci[0], c.lo, 1e-5, 'lower'); near(pr.effect.ci[1], c.hi, 1e-5, 'upper');
  /* the Result page's figure and counts are the cages' means: each group's values come with their cage */
  assert.ok(r.input.groups.every(g => Array.isArray(g.holders) && g.holders.length === g.values.length));
});

test('2.9 nested t-test, 5 and 10 cages: Welch\'s t on the cage means as R t.test beside the model, the larger P given, n = 15 cages', async () => {
  const d = REF.nestH1, b = build(nestSheet('nestH1', ['ctrl', 'drug']));
  assert.equal(b.unit.n, 15);
  const pr = (await run(b)).primary.result, w = pr.unequalVariance;
  assert.equal(pr.model.routeReason, 'holder_counts_differ_larger_p');
  near(w.test.value, d.ref.t, 1e-6, 'Welch t'); near(w.test.df, d.ref.df, 1e-6, 'Welch df'); near(w.test.p, d.ref.p, 1e-6, 'Welch P'); near(w.effect.estimate, d.ref.estimate, 1e-6, 'difference');
  assert.ok(pr.test.p >= w.test.p && pr.test.p >= pr.equalVariance.test.p, 'the larger P is given');
});

test('2.9 nested one-way ANOVA, three groups in 15 cages: F, df and P, and each group against veh with Holm, as R', async () => {
  const d = REF.nestE, b = build(nestSheet('nestE', ['veh', 'hi', 'lo']), {}, { control: 'veh' });
  assert.deepEqual([b.unit.level, b.unit.n, b.unit.rows], ['holder', 15, 70]);
  const r = await run(b), pr = r.primary.result, c = d.ref.con;
  assert.equal(r.primary.test, 'nestedanova');
  near(pr.test.value, d.ref.F.F, 1e-5, 'F'); near(pr.test.df[1], d.ref.F.ddf, 1e-5, 'ddf'); assert.equal(pr.test.df[0], 2); near(pr.test.p, d.ref.F.p, 1e-5, 'P');
  pr.effect.pairs.forEach((q, i) => { near(q.estimate, c.est[i], 1e-6, 'pair ' + i); near(q.ci[0], c.lo[i], 1e-5, 'lower ' + i); near(q.ci[1], c.hi[i], 1e-5, 'upper ' + i); near(q.pHolm, c.pHolm[i], 1e-5, 'Holm ' + i); });
});

test('2.9 the nested tests need the holder of each row and the right number of groups; said in sentences', async () => {
  const s = nestSheet('nestD', ['ctrl', 'drug']); s.roles = s.roles.map(x => (x.role === 'holder' ? { role: 'none' } : x)); s.sheet = { layout: 'long', differs: 'given', together: false };
  const b = build(s); assert.equal(b.ok, false); assert.equal(b.reason, 'label_missing');
  const three = await E.run(A, build(nestSheet('nestE', ['veh', 'hi', 'lo']), { id: 'nestedt', k: 3 }));
  assert.equal(three.reason, 'test_does_not_fit_the_groups');
  assert.match(L.reason('nestedt', Reg.test('nestedt'), { k: 2, many: 'mice', one: 'mouse', code: 'label_missing' }, tr), /which cage, pot or other holder each mouse was in/);
});

test('2.16 from summary statistics: Welch\'s t (two groups), Welch\'s ANOVA (three) and the one-sample t (one) as R, from the numbers typed', async () => {
  const typed = (key, more = {}) => H.build({ cols: [], chosen: Object.assign({ id: 'fromsummary', summaryRows: summaryRows(key).rows, summaryUnits: true }, summaryRows(key).value !== undefined ? { summaryValue: summaryRows(key).value } : {}, more) });
  const two = await run(typed('sum2')), w = two.primary.result, x = REF.sum2.expect.welch;
  assert.equal(two.primary.test, 'fromsummary'); assert.equal(w.analysis, 'summarywelch');
  near(w.test.value, -x.t, 1e-9, 't'); near(w.test.df, x.df, 1e-9, 'df'); near(w.test.p, x.p, 1e-9, 'P'); near(w.effect.estimate, -x.diff, 1e-9, 'difference'); near(w.effect.ci[0], -x.upper, 1e-9, 'lower'); near(w.effect.ci[1], -x.lower, 1e-9, 'upper');
  const three = (await run(typed('sum3'))).primary.result, y = REF.sum3.expect.welch;
  assert.equal(three.analysis, 'summarywelchanova'); near(three.test.value, y.F, 1e-9, 'F'); near(three.test.df[1], y.df2, 1e-9, 'df2'); near(three.test.p, y.p, 1e-9, 'P');
  const one = (await run(typed('sum1'))).primary.result, z = REF.sum1.expect;
  assert.equal(one.analysis, 'summaryonesample'); near(one.test.value, z.t, 1e-9, 't'); near(one.test.p, z.p, 1e-9, 'P'); near(one.effect.ci[0], z.lower, 1e-9, 'lower');
  assert.equal(typed('sum2').unit.n, REF.sum2.args.n1 + REF.sum2.args.n2);
});

test('2.16 every typed value is checked, and each refusal is a sentence that names the group', () => {
  const rows = summaryRows('sum2').rows, at = (i, k, v) => rows.map((r, j) => (j === i ? Object.assign({}, r, { [k]: v }) : r));
  const cases = [
    [{ summaryRows: [] }, 'no_summary_numbers', /mean, SD and n of each group/],
    [{ summaryRows: rows }, 'n_not_stated_as_independent_units', /independent units/],
    [{ summaryRows: at(1, 'mean', null), summaryUnits: true }, 'summary_mean_missing', /mean of "Treated"/],
    [{ summaryRows: at(0, 'sd', -1), summaryUnits: true }, 'negative_sd', /SD of "Control" is below zero/],
    [{ summaryRows: at(0, 'sd', null), summaryUnits: true }, 'summary_sd_missing', /SD of "Control"/],
    [{ summaryRows: at(1, 'n', 2.5), summaryUnits: true }, 'n_not_whole_number', /n of "Treated" must be a whole number/],
    [{ summaryRows: at(1, 'n', 1), summaryUnits: true }, 'summary_n_below_2', /"Treated" has an n of 1/],
    [{ summaryRows: at(1, 'name', 'Control'), summaryUnits: true }, 'summary_names_repeat', /two groups are called "Control"/],
    [{ summaryRows: at(0, 'name', ''), summaryUnits: true }, 'summary_name_missing', /row 1 of the summary numbers has no group name/],
    [{ summaryRows: rows.slice(0, 1), summaryUnits: true }, 'no_fixed_value', /reference value/],
  ];
  for (const [ch, code, words] of cases) {
    const b = H.build({ cols: [], chosen: Object.assign({ id: 'fromsummary' }, ch) });
    assert.equal(b.ok, false, code); assert.equal(b.reason, code);
    assert.deepEqual(H.summaryCheck(Object.assign({ id: 'fromsummary' }, ch)).reason, code);
    assert.match(said(b), words, code);
  }
});
