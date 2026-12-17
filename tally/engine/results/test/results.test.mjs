// tally/engine/results against SciPy 1.18.1 and statsmodels 0.15.0 (refs.json, made by make_refs.py).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, pDisplay, resultClass } from '../results.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs.json', import.meta.url)));
const R = await load();
const near = (got, want, rel = 1e-9, what = '') => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const G = d => Object.entries(d).map(([name, values]) => ({ name, values }));

test('pDisplay: 2 significant figures and the floor (TA-R-9)', () => {
  assert.equal(pDisplay(0.0041).shown, '0.0041');
  assert.equal(pDisplay(0.00034).shown, '0.00034');
  assert.equal(pDisplay(0.002295808).shown, '0.0023');
  assert.equal(pDisplay(0.5).shown, '0.50');
  assert.equal(pDisplay(1).shown, '1.0');
  assert.deepEqual(pDisplay(1e-16), { p: 1e-16, shown: '1e-15', belowFloor: true });
});

test('resultClass: the classes of policy 4.2', () => {
  assert.equal(resultClass([2, 5], 'difference', 1), 'C1');
  assert.equal(resultClass([0.5, 5], 'difference', 1), 'C2');
  assert.equal(resultClass([0.2, 0.8], 'difference', 1), 'C3');
  assert.equal(resultClass([-2, 0.8], 'difference', 1), 'C4');
  assert.equal(resultClass([-0.5, 0.8], 'difference', 1), 'C5');
  assert.equal(resultClass([-0.5, 0.8], 'difference', null), 'C0_inconclusive');
  assert.equal(resultClass([1.6, 3], 'ratio', 1.5), 'C1');
  assert.equal(resultClass([0.8, 1.2], 'ratio', 1.5), 'C5');
  assert.equal(resultClass([0.2, 0.8], 'difference', 1, false), 'C5');   // policy 4.4: Holm p decides "excludes 0"
});

test('welch: fly climbing (two groups) against SciPy', () => {
  const ref = REF.welch_fly, r = R.welch(G(ref.data), { sesoi: 5 });
  assert.equal(r.ok, true); assert.equal(r.effect.kind, 'difference');
  near(r.effect.estimate, ref.diff, 1e-12, 'diff'); near(r.effect.ci[0], ref.ci[0], 1e-9, 'lo'); near(r.effect.ci[1], ref.ci[1], 1e-9, 'hi');
  near(r.test.value, ref.t, 1e-10, 't'); near(r.test.df, ref.df, 1e-10, 'df'); near(r.test.p, ref.p, 1e-8, 'p');
  assert.equal(r.test.shown, '0.0023');
  near(r.standardised.estimate, ref.hedges.g, 1e-10, 'g'); near(r.standardised.ci[0], ref.hedges.ci[0], 1e-7, 'g lo'); near(r.standardised.ci[1], ref.hedges.ci[1], 1e-7, 'g hi');
  // engine-fix-3a round 1: 6 per group is below 4k = 8, so the shape check is not run (was W = ref.sw.W 0.967344, p = ref.sw.p, SciPy); the W itself is checked
  // against R at 8 per group in engine-fix-3a.test.mjs
  const c = r.checks[0]; assert.equal(c.outcome, 'not_computable'); assert.equal(c.reason, 'too_few_per_group_for_shape'); assert.equal(c.needsPerGroup, 8); assert.equal(c.smallestGroup, 6); assert.equal(c.switchesTest, false);
  assert.equal(r.resultClass, 'C1'); assert.equal(R.welch(G(ref.data), { sesoi: 10 }).resultClass, 'C2'); assert.deepEqual(r.counts.byGroup, [6, 6]);
  assert.equal(r.sensitivity.id, null);
});

test('welch on logs: ratio, and the raw-scale analysis as the sealed sensitivity (policy 9.2)', () => {
  const ref = REF.welch_log, r = R.welch(G(ref.data), { log: true });
  assert.equal(r.effect.kind, 'ratio');
  near(r.effect.estimate, ref.ratio, 1e-12, 'ratio'); near(r.effect.ci[0], ref.ci[0], 1e-9); near(r.effect.ci[1], ref.ci[1], 1e-9);
  near(r.test.p, ref.p, 1e-8, 'p');
  assert.equal(r.sensitivity.id, 'raw_scale');
  near(r.sensitivity.result.effect.estimate, ref.raw.diff, 1e-12); near(r.sensitivity.result.test.p, ref.raw.p, 1e-8);
  assert.equal(r.sensitivity.sameClass, true);
});

test('welch: refusals and the missing-data sensitivities (policy 5.2, 5.3)', () => {
  assert.equal(R.welch([{ name: 'a', values: [1] }, { name: 'b', values: [2, 3] }]).reason, 'fewer_than_2_units');
  assert.equal(R.welch([{ name: 'a', values: [1, 1] }, { name: 'b', values: [2, 2] }]).reason, 'no_spread');
  assert.equal(R.welch([{ name: 'a', values: [-1, 2] }, { name: 'b', values: [2, 3] }], { log: true }).reason, 'log_needs_positive_values');
  const g = G(REF.welch_fly.data);
  const tp = R.welch(g, { missing: { counts: [1, 1], reason: 'possibly_related' } }).sensitivity;
  assert.equal(tp.id, 'tipping_point'); assert.ok(tp.result.delta > 0);
  // at delta the class changes; just below it it does not (checked by refitting by hand)
  const fill = d => [g[0].values.concat(g[0].values.reduce((s, v) => s + v, 0) / 6 - d), g[1].values.concat(g[1].values.reduce((s, v) => s + v, 0) / 6 + d)];
  const cls = d => { const [a, b] = fill(d); return R.welch([{ name: 'a', values: a }, { name: 'b', values: b }]).resultClass; };
  assert.equal(cls(tp.result.delta * 0.999), 'C0_difference'); assert.equal(cls(tp.result.delta * 1.001), 'C0_inconclusive');
  assert.equal(R.welch(g, { missing: { counts: [-1, 1.5], reason: 'died' } }).reason, 'bad_missing_counts');
  assert.equal(R.mannWhitney(g, { missing: { counts: [1], reason: 'died' } }).reason, 'bad_missing_counts');
  const lt = R.welch(G(REF.welch_log.data), { log: true, sesoi: 1.5, missing: { counts: [1, 1], reason: 'possibly_related' } }).sensitivity.result;
  // filling at the group mean alone narrows the interval and moves C2 to C1: delta 0 from the primary class (the old rule measured from C1)
  assert.equal(lt.unit, 'natural_log'); assert.equal(lt.primaryClass, 'C2'); assert.equal(lt.baseClass, 'C1');
  assert.equal(lt.delta, 0); assert.equal(lt.changesAtMeanFill, true);
  const wr = R.welch(g, { missing: { counts: [0, 2], reason: 'died' } }).sensitivity;
  assert.equal(wr.id, 'worst_rank'); assert.deepEqual(wr.result.n, [6, 8]);
});

test('welchAnova: fly fat stores, three lines, against statsmodels and SciPy', () => {
  const ref = REF.welch_anova_fly, r = R.welchAnova(G(ref.data));
  near(r.test.value, ref.F, 1e-9, 'F'); near(r.test.df[1], ref.df[1], 1e-9, 'df2'); near(r.test.p, ref.p, 1e-8, 'p');
  assert.equal(r.effect.family.size, 3);
  for (const want of ref.pairs) {
    const got = r.effect.pairs.find(q => q.of[0] === want.of[0] && q.of[1] === want.of[1]);
    near(got.estimate, want.diff, 1e-12); near(got.ci[0], want.ci[0], 1e-9); near(got.p, want.p, 1e-8, 'pair p'); near(got.pHolm, want.pHolm, 1e-8, 'holm');
    near(got.simultaneousCi[0], want.bonfCi[0], 1e-9); near(got.simultaneousCi[1], want.bonfCi[1], 1e-9);
    const gh = r.sensitivity.result.pairs.find(q => q.of[0] === want.of[0] && q.of[1] === want.of[1]);
    near(gh.p, want.gh.p, 1e-5, 'GH p'); near(gh.ci[0], want.gh.ci[0], 1e-6, 'GH lo'); near(gh.ci[1], want.gh.ci[1], 1e-6, 'GH hi');
  }
  assert.equal(r.checks[0].reason, 'too_few_per_group_for_shape'); assert.equal(r.checks[0].needsPerGroup, 12);   // engine-fix-3a round 1: below 4k = 12 per group (was W = ref.sw.W 0.913407)
  assert.equal(r.checks[1].outcome, 'caution_below_threshold');
  const c = R.welchAnova(G(ref.data), { control: 0 });
  assert.equal(c.effect.family.size, 2);
  for (const want of ref.control0) near(c.effect.pairs.find(q => q.of[0] === want.of[0]).pHolm, want.pHolm, 1e-8, 'control holm');
});

test('welchAnova: a group with one unit leaves the test, the family keeps its planned size', () => {
  const d = G(REF.welch_anova_fly.data); d[2] = { name: d[2].name, values: [0.12] };
  const r = R.welchAnova(d);
  assert.deepEqual(r.leftOut, [2]); assert.equal(r.effect.family.size, 3);
  assert.equal(r.effect.pairs.filter(q => q.reason === 'group_left_out').length, 2);
  const only = r.effect.pairs.find(q => !q.reason);   // policy 4.4: Holm over the planned 3, not the 1 testable
  near(only.pHolm, Math.min(1, 3 * only.p), 1e-12, 'planned family');
  near(R.family([R.welch(G(REF.welch_fly.data)), { ok: false }]).members[0].pHolm, Math.min(1, 2 * REF.welch_fly.p), 1e-8, 'family of 2');
});

test('mannWhitney: exact and with ties, against SciPy', () => {
  const ref = REF.mann_whitney_fly, r = R.mannWhitney(G(ref.data));
  assert.equal(r.test.value, ref.U); near(r.test.p, ref.p, 1e-12, 'exact p'); assert.equal(r.test.method, 'exact');
  near(r.effect.estimate, ref.hl, 1e-12, 'HL'); near(r.superiority.estimate, ref.ps, 1e-12, 'PS');
  assert.equal(r.checks[0].outcome, 'can_reach_alpha');
  const t = REF.mann_whitney_ties, rt = R.mannWhitney(G(t.data));
  assert.equal(rt.test.value, t.U); assert.equal(rt.test.ties, true);
  assert.equal(rt.test.method, 'exact'); near(rt.test.p, t.p_exact, 1e-9, 'exact p with ties'); near(rt.effect.estimate, t.hl, 1e-12, 'HL ties');
  const tiny = R.mannWhitney([{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [4, 5, 6] }]);
  assert.equal(tiny.checks[0].outcome, 'cannot_reach_alpha'); near(tiny.checks[0].value, 0.1, 1e-12);
});

test('family: Holm across several results (two fly measures)', () => {
  const a = R.welch(G(REF.welch_fly.data)), b = R.welch(G(REF.welch_log.data), { log: true });
  const f = R.family([a, b]);
  assert.equal(f.size, 2);
  const ps = [a.test.p, b.test.p].sort((x, y) => x - y);
  near(Math.min(...f.members.map(m => m.pHolm)), 2 * ps[0], 1e-12);
});

test('no visible words: only keys, numbers and digit strings', () => {
  const d = G(REF.welch_anova_fly.data), two = G(REF.welch_fly.data);
  const all = [R.welchAnova(d), R.welch(two, { missing: { counts: [1, 0], reason: 'possibly_related' } }), R.welch(G(REF.welch_log.data), { log: true }), R.mannWhitney(two), R.welch([two[0]])];
  const strings = []; JSON.stringify(all, (k, v) => { if (typeof v === 'string') strings.push(v); return v; });
  const names = [...d, ...two, ...G(REF.welch_log.data)].map(g => g.name);
  for (const s of strings) assert.ok(names.includes(s) || /^[A-Za-z0-9_.\-]+$/.test(s), 'visible text: ' + s);
});
