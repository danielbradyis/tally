// Statistics batch 19 (9 Dec 2026): washout check for a 2 x 2 crossover (4.4), co-primary endpoints (5.11), graphical
// procedures and gatekeeping (5.17), analysis of means (5.19).
// References: refs-sb19.json, made by make_refs_sb19.py (NumPy 2.5.5, SciPy 1.18.1, statsmodels 0.15.0) from the primary
// papers, on tally/docs/jobs/stats-batch-19-2026-12-09/data-sb19.json. The engine's answers were saved there first
// (engine-answers-sb19.json, commits 561356b15 and 8381e057b) before any reference was written. Tolerances are stated per test.
// MIT, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb19.json', import.meta.url), 'utf8'));
const D = JSON.parse(readFileSync(new URL('../../../docs/jobs/stats-batch-19-2026-12-09/data-sb19.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const A = await load();
const timed = f => { const t = Date.now(); const r = f(); return [r, Date.now() - t]; };

// 4.4: closed forms against scipy.stats.ttest_ind (pooled); estimates, t, interval and efficiency 1e-10 relative, P 1e-9.
test('4.4 washout_check: Grizzle carry-over test, period-1 analysis and its efficiency equal scipy ttest_ind on totals and first periods', () => {
  D.washout.forEach((c, i) => {
    const r = A.washout_check(c.groups, { first: c.first, log: i === 2 }), w = REF.washout[i];
    assert.equal(r.ok, true, r.reason);
    near(r.carryOver.estimate, w.carry.estimate, 1e-10, 'carry estimate'); near(r.carryOver.t, w.carry.t, 1e-10, 'carry t');
    near(r.carryOver.p, w.carry.p, 1e-9, 'carry P'); assert.equal(r.carryOver.df, w.carry.df);
    near(r.carryOver.ci[0], w.carry.ci[0], 1e-10, 'carry lower'); near(r.carryOver.ci[1], w.carry.ci[1], 1e-10, 'carry upper');
    near(r.periodOne.estimate, w.periodOne.estimate, 1e-10, 'period 1'); near(r.periodOne.t, w.periodOne.t, 1e-10, 'period 1 t');
    near(r.periodOne.p, w.periodOne.p, 1e-9, 'period 1 P'); near(r.periodOne.ci[0], w.periodOne.ci[0], 1e-10, 'period 1 lower');
    near(r.periodOne.ci[1], w.periodOne.ci[1], 1e-10, 'period 1 upper');
    near(r.efficiency.crossoverOverPeriodOne, w.efficiency, 1e-10, 'efficiency');
    near(r.efficiency.unitsMultiplier, 1 / w.efficiency, 1e-10, 'multiplier');
    assert.equal(r.carryOver.switchesTest, false); assert.equal(r.twoStage, 'not_used');
  });
  // the second set was made with a carry-over of 1.5 and the others with none (make_data.mjs): the estimate follows
  assert.ok(A.washout_check(D.washout[1].groups, { first: D.washout[1].first }).carryOver.estimate > 1);
});

test('4.4 washout_check refusals, the rounding guard and the work cap', () => {
  const g = [[1, 2, 3, 4], [2, 3, 5, 4]];
  assert.equal(A.washout_check(g, { first: [1, 1, 1, 1] }).reason, 'needs_both_orders');
  assert.equal(A.washout_check(g, { first: [1, 0, 2, 0] }).reason, 'bad_order');
  assert.equal(A.washout_check([[1, 2], [3, 4]], { first: [1, 0] }).reason, 'too_few_units');
  assert.equal(A.washout_check([[1, -2, 3, 4], [2, 3, 5, 4]], { first: [1, 0, 1, 0], log: true }).reason, 'not_positive');
  // differences all 0.3 in exact arithmetic (0.4 - 0.1, 0.5 - 0.2, ...), not in binary: refused, never a t
  const r = A.washout_check([[0.1, 0.2, 0.3, 0.4, 0.7], [0.4, 0.5, 0.6, 0.7, 1.0]], { first: [1, 0, 1, 0, 1] });
  assert.equal(r.reason, 'no_spread'); assert.equal(r.what, 'differences');
  const n = 1e6, [big, ms] = timed(() => A.washout_check([Array.from({ length: n }, (_, i) => Math.sin(i)), Array.from({ length: n }, (_, i) => Math.cos(i))], { first: Array.from({ length: n }, (_, i) => i % 2) }));
  assert.equal(big.ok, true); assert.ok(ms < 3000, ms + ' ms');
  assert.equal(A.washout_check([new Array(n + 1).fill(1), new Array(n + 1).fill(2)], { first: new Array(n + 1).fill(0) }).reason, 'too_large');
});

// 5.17: the shortcut (Bretz et al. 2009, Algorithms 1 and 2) against the full closed test of weighted Bonferroni tests of every
// intersection, coded separately in Python; adjusted P 1e-12 relative, decisions exact. Holm against statsmodels multipletests
// ('holm'), fixed sequence against the running maximum, fallback decisions against Wiens (2003).
test('5.17 graphical_procedure equals the closed test, Holm (statsmodels), fixed sequence and the fallback procedure', () => {
  for (const key of ['holm', 'fixedSequence', 'fallback', 'graphs']) D[key].forEach((c, i) => {
    const r = A.graphical_procedure(c), w = REF[key][i];
    assert.equal(r.ok, true, `${key} ${i} ${r.reason}`);
    r.adjusted.forEach((a, j) => near(a, w.adjusted[j], 1e-12, `${key} ${i} adjusted ${j}`));
    assert.deepEqual(r.rejected, w.rejected, `${key} ${i} decisions`);
    r.rejected.forEach((x, j) => assert.equal(x, r.adjusted[j] <= 0.05 * (1 + 1e-12), `${key} ${i}: decision and adjusted P agree`));
  });
  D.holm.forEach((c, i) => { const r = A.graphical_procedure(c);
    r.adjusted.forEach((a, j) => near(a, REF.holmStatsmodels[i].adjusted[j], 1e-12, 'Holm ' + j)); assert.deepEqual(r.rejected, REF.holmStatsmodels[i].rejected); });
  D.fixedSequence.forEach((c, i) => A.graphical_procedure(c).adjusted.forEach((a, j) => near(a, REF.fixedSequenceFormula[i].adjusted[j], 1e-12, 'fixed sequence')));
  D.fallback.forEach((c, i) => assert.deepEqual(A.graphical_procedure(c).rejected, REF.fallbackWiens[i].rejected));
});

test('5.17 graphical_procedure: rounding guard, line ties, refusals and the work cap', () => {
  const G2 = [[0, 1], [1, 0]];
  assert.equal(A.graphical_procedure({ p: [0.01, 0.02], weights: [0.5, 0.3 - 0.2 - 0.1], transitions: G2 }).reason, 'rounding_noise');
  assert.equal(A.graphical_procedure({ p: [0.01, 0.02], weights: [0.5, 0.5], transitions: [[0, 1], [0.3 - 0.2 - 0.1, 0]] }).reason, 'rounding_noise');
  // a line of 0.05 x (0.3 - 0.2) decides as 0.05 x 0.1: p 0.005 is rejected
  const t = A.graphical_procedure({ p: [0.005, 0.9], weights: [0.3 - 0.2, 0.9], transitions: G2 });
  assert.equal(t.ok, true); assert.equal(t.rejected[0], true);
  assert.equal(A.graphical_procedure({ p: [0.01, 0.02], weights: [0.6, 0.5], transitions: G2 }).reason, 'weights_add_to_more_than_1');
  assert.equal(A.graphical_procedure({ p: [0.01, 0.02], weights: [0.5, 0.5], transitions: [[0.1, 0.9], [1, 0]] }).reason, 'transition_to_itself');
  assert.equal(A.graphical_procedure({ p: [0.01, 0.02], weights: [0.5, 0.5], transitions: [[0, 1.2], [1, 0]] }).reason, 'bad_transition');
  assert.equal(A.graphical_procedure({ p: [0.01, 1.2], weights: [0.5, 0.5], transitions: G2 }).reason, 'bad_p_value');
  const m = 200, G = Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j) => (i === j ? 0 : 1 / (m - 1))));
  const [r, ms] = timed(() => A.graphical_procedure({ p: Array.from({ length: m }, (_, i) => (i + 1) / 1e5), weights: new Array(m).fill(1 / m), transitions: G }));
  assert.equal(r.ok, true); assert.ok(ms < 3000, ms + ' ms');
  assert.equal(A.graphical_procedure({ p: new Array(201).fill(0.01), weights: new Array(201).fill(0), transitions: [] }).reason, 'too_large');
});

// 5.17 gatekeeping: against the multistage truncated Holm coded from Dmitrienko, Tamhane and Wiens (2008) in Python; the alpha
// passed to each family 1e-12 relative, decisions exact; one family is Holm (statsmodels).
test('5.17 gatekeeping (serial, parallel, truncated Holm) equals the Python coding of Dmitrienko, Tamhane and Wiens (2008)', () => {
  D.gate.forEach((c, i) => {
    const r = A.gatekeeping({ families: c.families }, c.options);
    assert.equal(r.ok, true, r.reason);
    r.families.forEach((f, j) => { near(f.alpha, REF.gate[i][j].alpha, 1e-12, `case ${i} family ${j} alpha`); assert.deepEqual(f.rejected, REF.gate[i][j].rejected, `case ${i} family ${j}`); });
  });
  assert.deepEqual(A.gatekeeping({ families: D.gate[5].families }).families[0].rejected, REF.gateHolm);
  assert.equal(A.gatekeeping({ families: [[0.01], [0.02]] }, { kind: 'truncated_holm', gamma: [0.3 - 0.2 - 0.1] }).reason, 'rounding_noise');
  assert.equal(A.gatekeeping({ families: [[0.01], [0.02]] }, { kind: 'truncated_holm' }).reason, 'gamma_needed_per_family_but_last');
  assert.equal(A.gatekeeping({ families: [[0.01], [0.02]] }, { kind: 'serial', gamma: [0.5] }).reason, 'gamma_only_with_truncated_holm');
  assert.equal(A.gatekeeping({ families: [[0.01], [0.02]] }, { kind: 'other' }).reason, 'bad_kind');
  const [r, ms] = timed(() => A.gatekeeping({ families: Array.from({ length: 100 }, () => Array.from({ length: 20 }, (_, j) => j / 1e6)) }));
  assert.equal(r.ok, true); assert.ok(ms < 3000, ms + ' ms');
  assert.equal(A.gatekeeping({ families: [new Array(2001).fill(0.01)] }).reason, 'too_large');
});

// 5.11: the intersection-union decision exact; joint power against scipy.stats.multivariate_normal.cdf (Genz, abseps 1e-8):
// 2e-6 absolute (the engine's quasi-Monte Carlo error is about 1e-6); single powers 1e-12; n per group exact.
test('5.11 co_primary: every endpoint at full alpha, joint power (Sozu et al. 2010) and n per group equal SciPy', () => {
  D.coP.forEach((c, i) => { const r = A.co_primary(c); assert.equal(r.ok, true); assert.equal(r.p, REF.coP[i].p); assert.equal(r.allSucceed, REF.coP[i].all); });
  assert.equal(A.co_primary(D.coP[2]).allSucceed, true);   // 0.05 and 0.049: each at the full 0.05, no Holm or Bonferroni
  D.coPower.forEach((c, i) => {
    const r = A.co_primary(c.input, c.options), w = REF.coPower[i];
    assert.equal(r.ok, true, r.reason);
    assert.equal(r.power.n, w.n, 'n per group ' + i);
    assert.ok(Math.abs(r.power.joint - w.joint) <= 2e-6, `joint ${i}: ${r.power.joint} vs ${w.joint}`);
    r.power.each.forEach((v, j) => near(v, w.each[j], 1e-12, 'single ' + j));
    assert.ok(r.power.joint <= Math.min(...r.power.each) + 1e-6);
  });
});

test('5.11 co_primary refusals and work caps', () => {
  assert.equal(A.co_primary({ p: [0.01] }).reason, 'two_endpoints_needed');
  assert.equal(A.co_primary({ effect: [0.3, 0.3], correlation: 0.5 }).reason, 'give_n_or_power');
  assert.equal(A.co_primary({ effect: [0.3, -0.3], correlation: 0.5, n: 50 }).reason, 'bad_effect');
  assert.equal(A.co_primary({ effect: [0.3, 0.3], correlation: [[1, 2], [2, 1]], n: 50 }).reason, 'bad_correlation');
  assert.equal(A.co_primary({ effect: new Array(7).fill(0.3), correlation: 0.2, n: 50 }).reason, 'too_many_endpoints_for_power');
  assert.equal(A.co_primary({ effect: new Array(5).fill(0.3), correlation: 0.2, power: 0.8 }).reason, 'too_many_endpoints_for_sample_size');
  for (const input of [{ effect: [0.01, 0.01, 0.012, 0.011], correlation: -0.3, power: 0.99 }, { effect: [0.2, 0.25, 0.3, 0.22, 0.3, 0.4], correlation: 0.4, n: 500 }]) {
    const [r, ms] = timed(() => A.co_primary(input)); assert.equal(r.ok, true, r.reason); assert.ok(ms < 3000, ms + ' ms');
  }
});

// 5.19: centre, pooled SD, statistics and lines closed forms 1e-12 relative given h; h for three groups against an exact
// integral (scipy quad): within the engine's own error estimate hError; h for four or more groups against Monte Carlo from the
// definition (4e6 draws, fixed seed; Monte Carlo error about 5e-4 to 1e-3): 2e-3 absolute; two groups: the t quantile, 1e-12.
test('5.19 anom and anom_proportions: chart data, exact h and the overall P equal the references', () => {
  D.anom.forEach((c, i) => {
    const r = A.anom(c.groups, c.options), w = REF.anom[i];
    assert.equal(r.ok, true, r.reason);
    near(r.centre, w.centre, 1e-12, 'centre'); near(r.sdPooled, w.s, 1e-12, 'sd'); assert.equal(r.df, w.df);
    r.groups.forEach((g, j) => { near(g.statistic, w.statistic[j], 1e-12, 'statistic');
      near(g.upper, w.centre + r.h * w.scale[j], 1e-12, 'upper'); near(g.lower, w.centre - r.h * w.scale[j], 1e-12, 'lower');
      assert.equal(g.signal, g.mean > g.upper ? 'above' : g.mean < g.lower ? 'below' : 'within'); });
    if (c.groups.length === 2) { near(r.h, w.h, 1e-12, 'h, two groups'); near(r.pOverall, w.pOverall, 1e-9, 'P, two groups'); }
    else { assert.ok(Math.abs(r.h - w.h) <= 2e-3, `h case ${i}: ${r.h} vs ${w.h}`); assert.ok(Math.abs(r.pOverall - w.pOverall) <= 1e-4, `P case ${i}: ${r.pOverall} vs ${w.pOverall}`); }
  });
  D.anom3.forEach((c, i) => { const r = A.anom(c.groups, c.options); assert.ok(Math.abs(r.h - REF.anom3[i].h) <= r.hError, `h3 ${i}: ${r.h} vs ${REF.anom3[i].h} (error ${r.hError})`); });
  D.anomP.forEach((c, i) => {
    const r = A.anom_proportions(c.groups), w = REF.anomP[i];
    assert.equal(r.ok, true, r.reason); near(r.centre, w.centre, 1e-12, 'pbar');
    r.groups.forEach((g, j) => near(g.upper, Math.min(1, w.centre + r.h * w.scale[j]), 1e-12, 'upper'));
    assert.ok(Math.abs(r.h - w.h) <= 2e-3, `hP ${i}: ${r.h} vs ${w.h}`);
  });
  const p0 = A.anom_proportions(D.anomP[0].groups); assert.ok(Math.abs(p0.h - REF.anomP0exact) <= p0.hError, `hP exact: ${p0.h} vs ${REF.anomP0exact}`);
  D.anomP3.forEach((c, i) => { const r = A.anom_proportions(c.groups); assert.ok(Math.abs(r.h - REF.anomP3[i].h) <= r.hError, `hP3: ${r.h} vs ${REF.anomP3[i].h}`); });
});

test('5.19 anom refusals, the rounding guard and the work cap (10 groups of unequal size under 3 s)', () => {
  // groups of 0.1 and 0.3 - 0.2: no spread in exact arithmetic, refused, never lines
  assert.equal(A.anom([[0.1, 0.3 - 0.2], [0.2, 0.2], [0.4, 0.4]]).reason, 'no_spread');
  assert.equal(A.anom([[1, 2, 3]]).reason, 'two_groups_needed');
  assert.equal(A.anom([[1], [2], [3]]).reason, 'no_residual_df');
  assert.equal(A.anom(Array.from({ length: 11 }, (_, i) => [i, i + 1])).reason, 'too_many_groups');
  assert.equal(A.anom([[1, 2], [3, 5]], { alpha: 0.6 }).reason, 'bad_alpha');
  assert.equal(A.anom_proportions([{ n: 10, events: 0 }, { n: 10, events: 0 }]).reason, 'all_or_none');
  assert.equal(A.anom_proportions([{ n: 10, events: 11 }, { n: 10, events: 2 }]).reason, 'bad_count');
  assert.equal(A.anom_proportions(D.anomP[1].groups).checks[0].outcome, 'met');   // smallest n pbar: 60 x 50/360 = 8.3
  assert.equal(A.anom_proportions([{ n: 20, events: 2 }, { n: 20, events: 3 }, { n: 20, events: 1 }]).checks[0].outcome, 'doubtful');   // 20 x 0.1 = 2
  const g = Array.from({ length: 10 }, (_, i) => ({ name: 'g' + i, values: Array.from({ length: 3 + i }, (_, j) => Math.sin(i * 7 + j * 3) + i * 0.05) }));
  const [r, ms] = timed(() => A.anom(g)); assert.equal(r.ok, true); assert.ok(ms < 3000, ms + ' ms');
});

// Fix round 1 (9 Dec 2026): the normal limit at large df, its bound against exact quadrature, and the time caps.
test('5.19 anom: the t-to-normal bound B = 1.25 (z^3 + z) / (4 df) covers exact critical values (t quantile, Dunnett quadrature)', async () => {
  const { load: loadBoost } = await import('../../distributions/module/tally_dist.mjs');
  const mv = await import('../../distributions/module/tally_mvt.mjs');
  const boost = await loadBoost(), mvt = mv.create(boost);
  const B = (k, alpha, df) => 1.25 * ((z => z ** 3 + z)(boost.norm_isf(alpha / (2 * k)))) / (4 * df);
  for (const alpha of [0.49, 0.05, 1e-3, 1e-5]) for (const df of [1e4, 1e5]) {
    const s = boost.t_isf(alpha / 2, df) - boost.norm_isf(alpha / 2);   // two groups: exact
    assert.ok(s > 0 && s <= B(1, alpha, df), `t: ${s} vs ${B(1, alpha, df)}`);
    for (const k of [3, 10]) for (const l of [0.3, 0.95]) {   // one-factor correlations l^2: exact by quadrature
      const lam = new Array(k).fill(l), d = mvt.dunnett_quantile(1 - alpha, lam, df, 2) - mvt.dunnett_quantile(1 - alpha, lam, Infinity, 2);
      // the plain first term (B / 1.25) is met to 0.6 % (worst seen 1.005 at k 10, l 0.3, alpha 1e-5); B leaves 20 % room
      assert.ok(d > 0 && d <= B(k, alpha, df) / 1.2, `k ${k} l ${l} alpha ${alpha} df ${df}: ${d} vs ${B(k, alpha, df)}`);
    }
  }
});

test('5.19 anom: timed cases at the caps (each under 3 s); above df 1e4 the normal limit, its bound below the QMC error', () => {
  const big = Array.from({ length: 10 }, (_, i) => Array.from({ length: 1e5 }, (_, j) => Math.sin(i * 7 + j * 3) + i * 0.001));
  for (const alpha of [0.05, 0.49]) {   // before the fix: 6.5 s and 7.6 s (review), the QMC stopping at hError about 7e-4
    const [r, ms] = timed(() => A.anom(big, { alpha }));
    assert.equal(r.ok, true, r.reason); assert.ok(ms < 3000, `alpha ${alpha}: ${ms} ms`);
    assert.equal(r.hMethod, 'multivariate_normal_qmc_large_df');
    // the shift's half-width is inside hError and well below the QMC's own part of it
    assert.ok(r.normalLimitBound > 0 && r.normalLimitBound / 2 < r.hError - r.normalLimitBound / 2, `${r.normalLimitBound} vs ${r.hError}`);
  }
  // the threshold df 1e4: at 10 groups B / 2 there is below the QMC h error the engine reports at any alpha (smallest about
  // 1.9e-4 at alpha 0.49, 6.7e-4 at 0.05, 6e-3 at 1e-5)
  const z = a => [[0.49, 1.9686], [0.05, 2.8070], [1e-5, 4.8916]].find(v => v[0] === a)[1];   // z_{1 - alpha / 20}
  for (const [alpha, qmc] of [[0.49, 1.9e-4], [0.05, 6.7e-4], [1e-5, 6e-3]]) assert.ok(1.25 * (z(alpha) ** 3 + z(alpha)) / (4 * 1e4) / 2 < qmc, `alpha ${alpha}`);
  // 10 groups, df 1, alpha 1e-9: before, 4.1 s then critical_value_not_found; now refused before the integral
  const df1 = Array.from({ length: 10 }, (_, i) => (i === 0 ? [1, 2] : [i]));
  const [r1, ms1] = timed(() => A.anom(df1, { alpha: 1e-9 }));
  assert.equal(r1.reason, 'too_much_work'); assert.ok(ms1 < 100, ms1 + ' ms');
  assert.equal(A.anom_proportions([{ n: 10, events: 2 }, { n: 10, events: 3 }, { n: 10, events: 4 }], { alpha: 5e-6 }).reason, 'too_much_work');
  // anom_proportions, 10 groups of n = 50 + 3i, alpha 1e-4: before 2.96 s (review)
  const P = Array.from({ length: 10 }, (_, i) => ({ n: 50 + 3 * i, events: 10 + i }));
  const [rp, msp] = timed(() => A.anom_proportions(P, { alpha: 1e-4 }));
  assert.equal(rp.ok, true, rp.reason); assert.ok(msp < 3000, msp + ' ms');
});

test('fix round 1 polish: weights all zero refused; flat period 1 gives periodOne null; carry-over kind', () => {
  assert.equal(A.graphical_procedure({ p: [0.01, 0.02], weights: [0, 0], transitions: [[0, 1], [1, 0]] }).reason, 'weights_all_zero');
  // first readings all 5 (units 1 and 3 had group 2 first, units 2 and 4 group 1): no period-1 t, carry-over and efficiency stand
  const r = A.washout_check([[1, 5, 2, 5], [5, 7, 5, 9]], { first: [1, 0, 1, 0] });
  assert.equal(r.ok, true, r.reason); assert.equal(r.periodOne, null); assert.equal(r.periodOneReason, 'no_spread');
  assert.ok(Number.isFinite(r.carryOver.t) && Number.isFinite(r.efficiency.crossoverOverPeriodOne));
  assert.equal(r.carryOver.kind, 'difference');
  assert.equal(A.washout_check([[1, 5, 2, 5], [5, 7, 5, 9]], { first: [1, 0, 1, 0], log: true }).carryOver.kind, 'log_difference');
  assert.equal(A.washout_check(D.washout[0].groups, { first: D.washout[0].first }).periodOneReason, undefined);
});

// Fix round 1: hand-worked examples, independent of make_refs_sb19.py. The paper texts were not available here, so both are
// built by hand from the algorithm text (Bretz et al. 2009, Stat Med 28:586, Algorithms 1 and 2; Dmitrienko, Tamhane and Wiens
// 2008, Biom J 50:667, the truncated Holm step-down and the error rate function), arithmetic shown.
test('5.17 hand-worked: graphical procedure (two primary, two secondary) and truncated Holm gatekeeping', () => {
  // A graph of the Bretz et al. 2009 kind "two primary, two secondary": w = (1/2, 1/2, 0, 0); H1 to H3, H2 to H4, H3 to H2,
  // H4 to H1, each 1. p = (0.01, 0.03, 0.005, 0.5), alpha 0.025.
  // Algorithm 1. Lines w alpha = (0.0125, 0.0125, 0, 0): p1 0.01 <= 0.0125, reject H1. w3 = 0 + 1/2 x g13 (1) = 1/2;
  //   w2 = 1/2 + 1/2 x 0; g4k = (g4k + g41 g1k) / (1 - g41 g14), so g43 = (0 + 1 x 1) / (1 - 0) = 1. Lines (-, 0.0125,
  //   0.0125, 0): p3 0.005 <= 0.0125, reject H3. w2 = 1/2 + 1/2 x g32 (1) = 1; g42 = (0 + g43 g32) / (1 - g43 g34) = 1.
  //   Lines (-, 0.025, -, 0): p2 0.03 > 0.025, p4 0.5 > 0: stop. Rejected H1, H3.
  // Algorithm 2. p / w = (0.02, 0.06, inf, inf): q1 = 0.02; after H1: p / w = (-, 0.06, 0.01, inf): q3 = max(0.02, 0.01)
  //   = 0.02; after H3 (w2 1): q2 = max(0.02, 0.03) = 0.03; after H2 (w4 = 0 + 1 x g24 (1) = 1): q4 = max(0.03, 0.5) = 0.5.
  const G = [[0, 0, 1, 0], [0, 0, 0, 1], [0, 1, 0, 0], [1, 0, 0, 0]];
  const r = A.graphical_procedure({ p: [0.01, 0.03, 0.005, 0.5], weights: [0.5, 0.5, 0, 0], transitions: G }, { alpha: 0.025 });
  assert.equal(r.ok, true, r.reason); assert.deepEqual(r.rejected, [true, false, true, false]);
  [0.02, 0.03, 0.02, 0.5].forEach((q, j) => near(r.adjusted[j], q, 1e-12, 'adjusted ' + j));
  // Gatekeeping, truncated Holm, gamma 1/2 in family 1, Holm in family 2, alpha 0.05; F1 p (0.02, 0.04), F2 p (0.004, 0.03).
  // F1, n 2: first line (0.5 / 2 + 0.5 / 2) 0.05 = 0.025, p 0.02 rejected; second (0.5 / 1 + 0.5 / 2) 0.05 = 0.0375, p 0.04
  //   not. A = {H2}: e = (0.5 + 0.5 x 1 / 2) 0.05 = 0.0375, alpha_2 = 0.05 - 0.0375 = 0.0125.
  // F2, Holm at 0.0125: 0.004 <= 0.0125 / 2 = 0.00625 rejected; 0.03 > 0.0125 not.
  const g = A.gatekeeping({ families: [[0.02, 0.04], [0.004, 0.03]] }, { kind: 'truncated_holm', gamma: [0.5], alpha: 0.05 });
  assert.equal(g.ok, true, g.reason);
  near(g.families[0].alpha, 0.05, 1e-12, 'alpha 1'); near(g.families[1].alpha, 0.0125, 1e-12, 'alpha 2');
  assert.deepEqual(g.families.map(f => f.rejected), [[true, false], [true, false]]);
});

test('manager fix: alpha below 1e-4 refused before the integral for 3+ groups; nearLine marks a call within hError of h', () => {
  const g3 = [[1, 2, 3], [2, 3, 4], [3, 4, 6]];
  assert.equal(A.anom(g3, { alpha: 5e-5 }).reason, 'too_much_work');
  assert.equal(A.anom_proportions([{ n: 10, events: 2 }, { n: 10, events: 3 }, { n: 10, events: 4 }], { alpha: 5e-5 }).reason, 'too_much_work');
  const r = A.anom(g3, { alpha: 0.05 });
  assert.equal(r.ok, true, r.reason);
  for (const g of r.groups) assert.equal(g.nearLine, Math.abs(Math.abs(g.statistic) - r.h) <= r.hError);
});
