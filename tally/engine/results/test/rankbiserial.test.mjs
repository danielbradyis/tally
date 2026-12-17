// Row 6.5: rank-biserial correlation and Cliff's delta (superiority.mjs), job stats-a, 28 Nov 2026.
// Step 0 (test what exists first): the existing probability of superiority that 6.5 is built on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { superiorityInterval, placements, METHODS } from '../superiority.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-superiority.json', import.meta.url)));
const dist = await loadDist();
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got} vs ${want}`);

test('step 0, existing: probability of superiority of (y, x) and of (x, y) add to 1, ties counted half', () => {
  for (const [id, c] of Object.entries(REF)) near(placements(c.b, c.a).estimate + placements(c.a, c.b).estimate, 1, 1e-12, id);
  near(placements([1, 2, 2, 3], [2, 2, 5]).estimate, (0 + 1 + 1 + 2) / 12, 1e-15, 'by hand: 0 wins, 4 ties of 12 pairs');
});

test('step 0, existing: every interval method mirrors when the two groups are swapped', () => {
  for (const [id, c] of Object.entries(REF)) for (const m of METHODS) {
    const f = superiorityInterval(c.b, c.a, { method: m }, dist), g = superiorityInterval(c.a, c.b, { method: m }, dist);
    assert.equal(f.ci === null, g.ci === null, `${id} ${m}: one direction has no interval`);
    if (f.ci) { near(f.ci[0], 1 - g.ci[1], 1e-9, `${id} ${m} lower`); near(f.ci[1], 1 - g.ci[0], 1e-9, `${id} ${m} upper`); }
  }
});

test('step 0, existing: the mannwhitney door counts units, not rows (larvae inside cages)', async () => {
  const A = await load();
  const cage = (name, vals) => ({ name, values: vals.flat(), holders: vals.flatMap((v, i) => v.map(() => name + i)) });
  const a = cage('a', [[1, 2, 3], [4, 5, 6], [2, 3, 4]]), b = cage('b', [[5, 6, 7], [8, 9, 7], [6, 7, 9]]);
  const refused = A.mannwhitney([a, b], {});
  assert.equal(refused.ok, false); assert.equal(refused.reason, 'units_repeated'); assert.equal(refused.units, 6); assert.equal(refused.rows, 18);
  const r = A.mannwhitney([a, b], { duplicates: 'average' });
  assert.equal(r.ok, true); assert.deepEqual(r.counts.byGroup, [3, 3]); assert.equal(r.units.n, 6); assert.equal(r.units.rows, 18);
  near(r.superiority.estimate, 1, 1e-15, 'all three cage means of b above those of a');
});

// ---- Row 6.5: the new estimates and intervals ----
// Outside references (test/make_refs_rankbiserial.py, SciPy 1.18.1, NumPy; stored in refs-rankbiserial-py.json):
// SciPy mannwhitneyu (U), somersd (Somers' D of the values on the group = Cliff's delta), wilcoxon (signed-rank sum);
// Cliff's interval from the published formulas over the sign matrix; the matched-pairs score interval by brentq roots.
// Tolerance: estimates 1e-12, intervals and variances 1e-9 absolute.
import { rankBiserial, cliffDelta, cliffVariance, rankBiserialPaired, signedRankSums, RANK_METHODS, PAIRED_METHODS } from '../superiority.mjs';
const PYR = JSON.parse(readFileSync(new URL('./refs-rankbiserial-py.json', import.meta.url)));
const PYS = JSON.parse(readFileSync(new URL('./refs-superiority-py.json', import.meta.url)));
const nearCi = (got, want, tol, what) => { assert.ok(got && want, `${what}: ${JSON.stringify(got)} vs ${JSON.stringify(want)}`); near(got[0], want[0], tol, what + ' lower'); near(got[1], want[1], tol, what + ' upper'); };

for (const [id, c] of Object.entries(PYR.two)) test(`rank-biserial and Cliff's delta, ${id}: estimate as SciPy, Cliff interval as the Python reference`, () => {
  const r = rankBiserial(c.b, c.a, {}, dist), k = cliffDelta(c.b, c.a, { method: 'cliff' }, dist), k90 = cliffDelta(c.b, c.a, { method: 'cliff', level: 0.9 }, dist);
  near(r.estimate, c.r_from_U, 1e-12, 'r from the SciPy U'); near(r.estimate, c.somers_d_scipy, 1e-12, 'SciPy Somers D');
  near(k.estimate, c.somers_d_scipy, 1e-12, 'delta');
  const v = cliffVariance(c.b, c.a);
  near(v.unbiased, c.cliff_unbiased_variance, 1e-12, 'unbiased variance'); near(v.variance, c.cliff_variance_used, 1e-12, 'variance used');
  if (c.cliff_ci) { nearCi(k.ci, c.cliff_ci, 1e-9, 'Cliff interval'); nearCi(k90.ci, c.cliff_ci_90, 1e-9, 'Cliff interval, 90%'); near(k.se, Math.sqrt(c.cliff_variance_used), 1e-12, 'se'); }
  else { assert.equal(k.ci, null); assert.equal(k.reason, 'estimate_at_bound'); }
});

test('rank-biserial: the default interval is that of the probability of superiority carried over, r = 2 PS - 1 (Python reference values of 6.4)', () => {
  for (const [id, c] of Object.entries(PYS)) {
    const r = rankBiserial(c.b, c.a, {}, dist), ps = superiorityInterval(c.b, c.a, {}, dist);
    assert.equal(r.method, 'newcombe_5_bm'); near(r.estimate, 2 * c.estimate - 1, 1e-12, id + ' estimate');
    nearCi(r.ci, c.newcombe_5_bm.map(t => 2 * t - 1), 2e-8, id + ' interval'); nearCi(r.ci, ps.ci.map(t => 2 * t - 1), 1e-15, id + ' against the engine PS');
    assert.ok(r.ci[0] >= -1 && r.ci[1] <= 1 && r.ci[0] <= r.estimate && r.estimate <= r.ci[1], id + ': inside [-1, 1] and around the estimate');
    if (typeof ps.se === 'number') near(r.se, 2 * ps.se, 1e-15, id + ' se');
  }
});

test('invariants: r = 2 PS - 1 for every method; swapping the groups changes the sign and mirrors the interval', () => {
  for (const [id, c] of Object.entries(REF)) for (const m of RANK_METHODS) {
    const f = rankBiserial(c.b, c.a, { method: m }, dist), g = rankBiserial(c.a, c.b, { method: m }, dist);
    near(f.estimate, 2 * placements(c.b, c.a).estimate - 1, 1e-15, `${id} ${m}: r = 2 PS - 1`);
    near(f.estimate, -g.estimate, 1e-12, `${id} ${m}: antisymmetric`);
    assert.equal(f.ci === null, g.ci === null, `${id} ${m}`);
    if (f.ci) { near(f.ci[0], -g.ci[1], 2e-9, `${id} ${m} lower`); near(f.ci[1], -g.ci[0], 2e-9, `${id} ${m} upper`); assert.ok(f.ci[0] <= f.estimate && f.estimate <= f.ci[1]); }
    if (m !== 'cliff') { const ps = superiorityInterval(c.b, c.a, { method: m }, dist); assert.equal(f.method, ps.method); if (ps.ci) nearCi(f.ci, ps.ci.map(t => 2 * t - 1), 1e-15, `${id} ${m}`); else assert.equal(f.ci, null); }
  }
  // by hand: y = 1 2 2 3 against x = 2 2 5: 2 pairs above, 6 below, 4 tied of 12: delta = (2 - 6) / 12
  near(cliffDelta([1, 2, 2, 3], [2, 2, 5], {}, dist).estimate, -4 / 12, 1e-15, 'by hand');
  assert.throws(() => rankBiserial([1, 2], [3, 4], { method: 'nonsense' }, dist), /unknown_method/);
  assert.equal(rankBiserial([1], [2, 3], { method: 'cliff' }, dist).reason, 'fewer_than_2_units');
});

test("Cliff's unbiased variance is unbiased: its mean over every sample of 2 and 3 values from three equally likely values is the variance of delta", () => {
  const vals = [0, 1, 2]; let n = 0, sd = 0, sdd = 0, sv = 0;
  for (let k = 0; k < 3 ** 5; k++) {
    const s = Array.from({ length: 5 }, (_, i) => vals[Math.floor(k / 3 ** i) % 3]), v = cliffVariance(s.slice(0, 2), s.slice(2));
    n++; sd += v.d; sdd += v.d * v.d; sv += v.unbiased;
  }
  near(sv / n, sdd / n - (sd / n) ** 2, 1e-13, 'mean of the estimates against the true variance');
});

for (const [id, c] of Object.entries(PYR.paired)) test(`matched-pairs rank-biserial, ${id}: signed-rank sum as SciPy, intervals as the Python reference`, () => {
  const r = rankBiserialPaired(c.d, {}, dist), q = signedRankSums(c.d);
  assert.equal(r.n, c.n); assert.equal(r.zeros, c.zeros); near(r.tPlus, c.t_plus_scipy, 1e-12, 'T+'); near(r.tPlus + r.tMinus, c.n * (c.n + 1) / 2, 1e-12, 'T+ + T-');
  near(r.estimate, c.r, 1e-12, 'r'); near(r.estimate, (q.plus - q.minus) / q.total, 1e-15, 'r from the sums');
  assert.equal(r.method, 'score_u'); nearCi(r.ci, c.score_u, 1e-9, 'score_u'); near(r.kappa ?? 1, c.kappa, 1e-9, 'kappa');
  nearCi(rankBiserialPaired(c.d, { level: 0.9 }, dist).ci, c.score_u_90, 1e-9, 'score_u at 90%');
  nearCi(rankBiserialPaired(c.d, { method: 'score' }, dist).ci, c.score, 1e-9, 'score');
  const fz = rankBiserialPaired(c.d, { method: 'fisher_z' }, dist);
  if (c.fisher_z) nearCi(fz.ci, c.fisher_z, 1e-9, 'fisher z'); else { assert.equal(fz.ci, null); assert.equal(fz.reason, 'estimate_at_bound'); }
  assert.ok(r.ci[0] >= -1 && r.ci[1] <= 1 && r.ci[0] <= r.estimate && r.estimate <= r.ci[1], 'inside [-1, 1] and around the estimate');
});

test('matched-pairs invariants: reversed differences change the sign and mirror the interval; zeros are dropped; edge cases say why', () => {
  for (const [id, c] of Object.entries(PYR.paired)) for (const m of PAIRED_METHODS) {
    const f = rankBiserialPaired(c.d, { method: m }, dist), g = rankBiserialPaired(c.d.map(v => -v), { method: m }, dist);
    near(f.estimate, -g.estimate, 1e-13, `${id} ${m}`); assert.equal(f.ci === null, g.ci === null);
    if (f.ci) { near(f.ci[0], -g.ci[1], 1e-12, `${id} ${m} lower`); near(f.ci[1], -g.ci[0], 1e-12, `${id} ${m} upper`); }
    assert.deepEqual(rankBiserialPaired([0, ...c.d, 0], { method: m }, dist).ci, f.ci, `${id} ${m}: two more zero differences change nothing`);
  }
  // by hand (Kerby 2014 form): differences 1 -2 3 4 5: ranks of the positives 1 + 3 + 4 + 5 = 13, negative 2: r = (13 - 2) / 15
  const h = rankBiserialPaired([1, -2, 3, 4, 5], {}, dist); assert.equal(h.tPlus, 13); assert.equal(h.tMinus, 2); near(h.estimate, 11 / 15, 1e-15, 'by hand');
  // ties in size with opposite signs share their midrank: 1 -1 2: midranks 1.5 1.5 3: T+ = 4.5, T- = 1.5
  const t = rankBiserialPaired([1, -1, 2], {}, dist); assert.equal(t.tPlus, 4.5); assert.equal(t.tMinus, 1.5);
  const z = rankBiserialPaired([0, 0], {}, dist); assert.equal(z.ci, null); assert.equal(z.estimate, null); assert.equal(z.reason, 'all_differences_zero');
  const one = rankBiserialPaired([0, 2], {}, dist); assert.equal(one.ci, null); assert.equal(one.reason, 'fewer_than_2_units'); assert.equal(one.estimate, 1);
  const all = rankBiserialPaired([1, 2, 3, 4, 5, 6], {}, dist); assert.equal(all.estimate, 1); assert.equal(all.ci[1], 1); assert.ok(all.ci[0] > 0 && all.ci[0] < 1);
  assert.throws(() => rankBiserialPaired([1, 2], { method: 'nonsense' }, dist), /unknown_method/);
});

// Stored seeded grid (test/sim-rankbiserial.json, node test/sim_rankbiserial.mjs 2000): why the defaults are the defaults.
test('stored coverage grid: the defaults cover within Monte Carlo error of 0.95 or above, except three named matched-pairs cells; the other methods do worse', () => {
  const g = JSON.parse(readFileSync(new URL('./sim-rankbiserial.json', import.meta.url)));
  const col = Object.fromEntries(g.columns.map((c, i) => [c, i])), of = (d, m) => g.rows.filter(r => r[col.design] === d && r[col.method] === m);
  assert.equal(g.seed, 20261128); assert.equal(g.reps, 2000);
  const two = of('two', 'newcombe_5_bm'), pair = of('paired', 'score_u'), mean = rows => rows.reduce((s, r) => s + r[col.coverage], 0) / rows.length;
  assert.equal(two.length, 108); assert.equal(pair.length, 96);
  for (const r of two) { assert.ok(r[col.coverage] >= 0.94, `two groups ${r[col.scenario]} ${r[col.ny]}/${r[col.nx]}: ${r[col.coverage]}`); assert.equal(r[col.noInterval], 0); }
  // the three cells: every difference of a sample of 10 is often positive although the true value is far from 1 (mixtures), or the true value is 0.999 (skew)
  const CORNER = new Set(['skew_shift_1.5 10', 'mix_shift_0 10', 'mix_shift_0.4 10']);
  for (const r of pair) { const c = CORNER.has(`${r[col.scenario]} ${r[col.ny]}`); assert.ok(r[col.coverage] >= (c ? 0.88 : 0.93), `pairs ${r[col.scenario]} ${r[col.ny]}: ${r[col.coverage]}`); assert.equal(r[col.noInterval], 0); }
  assert.ok(mean(two) > mean(of('two', 'cliff')) + 0.05, 'two groups: the default covers more than Cliff');
  assert.ok(mean(pair) > mean(of('paired', 'score')) && mean(pair) > mean(of('paired', 'fisher_z')) + 0.1, 'pairs: the default covers more than score and Fisher z');
});

// Fix round (science review a3f671f54e35a5f6e, 29 Nov 2026). Cliff's interval takes the t quantile at ny + nx - 2 df.
// Published example (the documented example of R effsize cliff.delta; numbers only): treatment against control.
test("Cliff's interval, published example (R effsize documentation): -0.25, [-0.7265846, 0.3890062], t quantile on 14 df", () => {
  const treatment = [10, 10, 20, 20, 20, 30, 30, 30, 40, 50], control = [10, 20, 30, 40, 40, 50];
  const k = cliffDelta(treatment, control, { method: 'cliff' }, dist);
  near(k.estimate, -0.25, 1e-12, 'delta'); near(k.ci[0], -0.7265846, 5e-8, 'lower'); near(k.ci[1], 0.3890062, 5e-8, 'upper');
  assert.deepEqual(k.quantile, { distribution: 't', df: 14 }); assert.equal(k.df, 14);
});

// Fix round, 2: an interval that rests on Oscail's own simulation only says so, and the matched-pairs one warns below 15 pairs
// (stored grid: coverage 0.88 to 0.90 at 10 pairs with two-peaked differences).
test('simulation-only intervals carry the label; the matched-pairs default warns below 15 pairs', () => {
  const LABEL = 'interval_validated_by_simulation_only', d20 = PYR.paired.mixture_20.d, d12 = PYR.paired.normal_12.d;
  const big = rankBiserialPaired(d20, {}, dist), small = rankBiserialPaired(d12, {}, dist);
  assert.equal(big.validation, LABEL); assert.equal(big.caution, undefined);
  assert.equal(small.validation, LABEL); assert.equal(small.caution, 'fewer_than_15_pairs_interval_may_cover_less');
  assert.equal(rankBiserialPaired(d20.slice(0, 15), {}, dist).caution, undefined); assert.equal(rankBiserialPaired(d20.slice(0, 14), {}, dist).caution, 'fewer_than_15_pairs_interval_may_cover_less');
  // 14 pairs after a zero is dropped: the count is of the pairs used
  assert.equal(rankBiserialPaired([0, ...d20.slice(0, 14)], {}, dist).caution, 'fewer_than_15_pairs_interval_may_cover_less');
  for (const m of ['score', 'fisher_z']) { const r = rankBiserialPaired(d12, { method: m }, dist); assert.equal(r.validation, undefined, m); assert.equal(r.caution, undefined, m); }
  const c = REF.continuous_8_12;
  assert.equal(superiorityInterval(c.b, c.a, {}, dist).validation, LABEL); assert.equal(rankBiserial(c.b, c.a, {}, dist).validation, LABEL);
  for (const m of ['newcombe_5', 'brunner_munzel_t', 'brunner_munzel_logit', 'hanley_mcneil_logit', 'auto']) assert.equal(superiorityInterval(c.b, c.a, { method: m }, dist).validation, undefined, m);
  assert.equal(rankBiserial(c.b, c.a, { method: 'cliff' }, dist).validation, undefined);
  // the stored grid behind the warning: every matched-pairs default cell below 0.93 has fewer than 15 pairs
  const g = JSON.parse(readFileSync(new URL('./sim-rankbiserial.json', import.meta.url))), col = Object.fromEntries(g.columns.map((k, i) => [k, i]));
  const low = g.rows.filter(r => r[col.design] === 'paired' && r[col.method] === 'score_u' && r[col.coverage] < 0.93);
  assert.ok(low.length > 0); for (const r of low) assert.ok(r[col.ny] < 15, `${r[col.scenario]} n ${r[col.ny]}`);
});
