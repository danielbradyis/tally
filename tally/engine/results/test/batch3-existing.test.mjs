// Batch 3, step 0 (24 Nov 2026), "test what exists first": the existing code the batch 3 statistics build on, tested
// before any new code. (1) the beta and chi-squared quantiles behind Clopper-Pearson at extreme inputs, against closed
// forms; (2) the raw-data t and ANOVA routes against R 4.3.3 on the raw data stored beside the batch 3 summary cases
// (refs-batch3.json, a copy of tally/docs/jobs/batch3/refs-batch3.json; numbers only); (3) Welch's t on holder means in
// mixed.mjs: n is holders, never units. Run: node --test engine/results/test/batch3-existing.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load as loadBoost } from '../../distributions/module/tally_dist.mjs';
import { load as loadBasic } from '../basic.mjs';
import { load } from '../index.mjs';

const REF = new Map(JSON.parse(readFileSync(new URL('./refs-batch3.json', import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const B = await loadBoost(), Basic = await loadBasic(), A = await load();
const close = (got, want, what, rel = 1e-9) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);

test('beta quantile at the edges: Beta(1, n) and Beta(n, 1) closed forms, down to a tail of 1e-12', () => {
  for (const n of [1, 2, 7, 50, 1000, 1e6]) for (const p of [1e-12, 1e-6, 0.005, 0.025, 0.5, 0.975, 0.995]) {
    close(B.beta_quantile(p, 1, n), -Math.expm1(Math.log1p(-p) / n), `Beta(1, ${n}) at ${p}`);
    close(B.beta_quantile(p, n, 1), Math.pow(p, 1 / n), `Beta(${n}, 1) at ${p}`);
  }
});
test('beta quantile and cdf are inverse of each other at small, large and lopsided shapes', () => {
  for (const [a, b] of [[0.5, 0.5], [2, 9], [17, 32], [500, 431], [1, 8], [3, 1e5]]) for (const p of [1e-10, 0.005, 0.025, 0.05, 0.5, 0.95, 0.975, 0.995]) close(B.beta_cdf(B.beta_quantile(p, a, b), a, b), p, `Beta(${a}, ${b}) at ${p}`, 1e-8);
});
test('Clopper-Pearson: 0 of n has lower limit exactly 0, n of n upper limit exactly 1, the other limit the closed form; limits rise with k', () => {
  for (const n of [1, 5, 40, 2500]) for (const level of [0.9, 0.95, 0.99, 1 - 1e-9]) {
    const a = (1 - level) / 2, zero = Basic.clopperPearson(0, n, level), all = Basic.clopperPearson(n, n, level);
    assert.equal(zero[0], 0); assert.equal(all[1], 1);
    close(zero[1], 1 - Math.pow(a, 1 / n), `0 of ${n} upper at ${level}`, 1e-8); close(all[0], Math.pow(a, 1 / n), `${n} of ${n} lower at ${level}`, 1e-8);
    let last = [-1, -1];
    for (let k = 0; k <= Math.min(n, 40); k++) { const ci = Basic.clopperPearson(k, n, level); assert.ok(ci[0] > last[0] || k === 0 && ci[0] === 0); assert.ok(ci[1] > last[1]); assert.ok(ci[0] <= k / n && k / n <= ci[1]); last = ci; }
  }
});
test('chi-squared quantile (the Garwood limits use it): 2 df closed form, and the Poisson identity P(X <= x | mu) = P(chi2 with 2x + 2 df > 2 mu)', () => {
  for (const p of [1e-12, 0.005, 0.025, 0.5, 0.975, 0.995, 1 - 1e-9]) close(B.chi2_quantile(p, 2), -2 * Math.log1p(-p), `chi2(2) at ${p}`);
  for (const x of [0, 1, 12, 500]) for (const mu of [0.3, 4, 11.5, 480]) close(B.pois_cdf(x, mu), B.chi2_sf(2 * mu, 2 * x + 2), `x ${x}, mean ${mu}`, 1e-8);
});

// R t.test, aov and oneway.test on the raw data (the `expect` of the summary cases comes from these raw data).
// R's difference is group 1 minus group 2; the engine's is group 2 minus group 1 (`of: [1, 0]`).
const two = id => { const c = REF.get(id); return { e: c.expect, groups: [{ name: 'g1', values: c.rawdata.x1 }, { name: 'g2', values: c.rawdata.x2 }] }; };
for (const id of ['2.16.twoGroup.1', '2.16.twoGroup.n2', '2.16.twoGroup.sd0']) test(`raw-data student and welch against R t.test, ${id}`, () => {
  const { e, groups } = two(id);
  for (const [fn, x] of [['student', e.student], ['welch', e.welch]]) {
    const r = A[fn](groups);
    assert.equal(r.ok, true, r.reason);
    close(r.test.value, -x.t, fn + ' t'); close(r.test.df, x.df, fn + ' df'); close(r.test.p, x.p, fn + ' p'); close(r.test.se, x.se, fn + ' se');
    close(r.effect.estimate, -x.diff, fn + ' diff'); close(r.effect.ci[0], -x.upper, fn + ' lower'); close(r.effect.ci[1], -x.lower, fn + ' upper');
  }
});
for (const id of ['2.16.oneSample.1', '2.16.oneSample.n2']) test(`raw-data onesample against R t.test, ${id}`, () => {
  const c = REF.get(id), e = c.expect, r = A.onesample([{ name: 'x', values: c.rawdata.x }], { value: c.args.mu0 });
  assert.equal(r.ok, true, r.reason);
  close(r.test.value, e.t, 't'); assert.equal(r.test.df, e.df); close(r.test.p, e.p, 'p'); close(r.test.se, e.se, 'se');
  close(r.effect.estimate, e.diff, 'diff'); close(r.effect.ci[0], e.lower, 'lower'); close(r.effect.ci[1], e.upper, 'upper');
});
for (const id of ['2.16.anova.1', '2.16.anova.n2', '2.16.anova.sd0']) test(`raw-data anova against R aov, and welchanova against R oneway.test, ${id}`, () => {
  const c = REF.get(id), e = c.expect, groups = c.rawdata.map((values, i) => ({ name: 'g' + (i + 1), values }));
  const r = A.anova(groups);
  assert.equal(r.ok, true, r.reason);
  close(r.test.value, e.anova.F, 'F'); assert.deepEqual(r.test.df, [e.anova.df1, e.anova.df2]); close(r.test.p, e.anova.p, 'p'); close(r.test.mse, e.anova.ssWithin / e.anova.df2, 'mse');
  const w = A.welchanova(groups);
  if (e.welch.F === null) { assert.equal(w.ok, false); assert.equal(w.reason, 'a_group_has_no_spread'); return; }   // R gives NaN: the engine refuses
  assert.equal(w.ok, true, w.reason);
  close(w.test.value, e.welch.F, 'Welch F'); close(w.test.df[0], e.welch.df1, 'Welch df1'); close(w.test.df[1], e.welch.df2, 'Welch df2'); close(w.test.p, e.welch.p, 'Welch p');
});

test('holders (mixed.mjs): with unequal holder counts, the Welch block is the plain Welch t on one mean per holder, n = holders, whatever the number of units in a holder', () => {
  // larvae in cages: 3 cages against 5, 2 to 4 larvae a cage (invented numbers)
  const cages = { a: [['c1', [5.1, 5.9, 6.3]], ['c2', [7.2, 6.8]], ['c3', [4.4, 5.0, 5.3, 4.9]]],
    b: [['c4', [8.1, 7.7]], ['c5', [9.4, 8.8, 9.9]], ['c6', [7.0, 7.9, 7.4, 7.2]], ['c7', [10.2, 9.1]], ['c8', [8.3, 8.9, 8.0]]] };
  const y = [], g = [], h = [];
  for (const [grp, list] of Object.entries(cages)) for (const [cage, v] of list) for (const x of v) { y.push(x); g.push(grp); h.push(cage); }
  const r = A.holders({ y, g, h }, { response: 'y', group: 'g', holder: 'h' });
  assert.equal(r.ok, true, r.reason);
  const mean = v => v.reduce((s, x) => s + x, 0) / v.length;
  const w = A.welch(Object.entries(cages).map(([name, list]) => ({ name, values: list.map(([, v]) => mean(v)) })));
  assert.deepEqual(r.holderMeans.map(x => x.holders), [3, 5]);
  close(r.unequalVariance.test.value, w.test.value, 't'); close(r.unequalVariance.test.df, w.test.df, 'df'); close(r.unequalVariance.test.p, w.test.p, 'p');
  close(r.unequalVariance.effect.estimate, w.effect.estimate, 'difference'); close(r.unequalVariance.effect.ci[0], w.effect.ci[0], 'lower'); close(r.unequalVariance.effect.ci[1], w.effect.ci[1], 'upper');
  assert.ok(r.unequalVariance.test.df < 3 + 5 - 2 + 1e-9, 'df never above holders - 2');
  assert.ok(r.test.df < y.length - 2, 'the main test never has the df of the larvae');
});
