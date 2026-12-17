// Tally engine, results (permpower): the permutation test and power, wired into the front door (index.mjs).
// MIT, Copyright (c) 2026 Daniel Brady. Wiring only: no statistic is computed here. The numbers come from
// ../resampling/permutation.mjs (twoSample), ../power/power.mjs (tPower, tN, tDetectable, anovaPower, anovaN)
// and results.mjs (holm, pDisplay); each is tested against its own references there.
//
//   const W = await load();
//   W.permutation(groups, { alternative, draws, seed, exactLimit })
//   W.power(groups, { alpha, power, difference, means, sd })
//
// groups: [{name, values}], 2 or more groups, 2 or more finite values each. Refusals {ok: false, analysis, reason}:
// wrong_number_of_groups, values_not_numbers, missing_values (null, undefined or NaN: refused, never dropped), fewer_than_2_units.
//
// permutation: the difference in means, group 2 minus group 1 (twoSample(group 2, group 1)), exact when C(n1 + n2, n1) is at
// most exactLimit (default 1,000,000), else Monte Carlo with `draws` (default 9,999) from the seeded generator. 3 or more
// groups: permutation.mjs is two-sample only, so every pair (j minus i, i < j) gets its own test and the P values are Holm
// adjusted over the pairs (family size k(k - 1)/2, as welchanova's pairs); there is no overall k-group permutation statistic.
// `seed` (default 1) is always in the result; each test's own `seed` is null when it ran exact (no draws used).
// No interval: a permutation test gives a P value, not an interval (effect.ci null, intervalReason).
//
// power: planning values from the groups: pooled SD (sdDf = N - k) and the smallest group n (nRule 'smallest_group').
//   detectable: tDetectable at that n, sd and sdDf: the smallest true difference with the target power (default 0.8) for one
//     pair, two-sample t at alpha / pairs (Bonferroni, the first step of Holm), and the 80% upper SD limit beside it.
//   planned (only with options.difference, the planned smallest difference of interest, in the data's units): d = difference / sd
//     (sd = options.sd or the pooled SD); tPower at the present n and tN for the target, two-sample t at alpha / pairs.
//   overall (only with options.means, the planned group means, one per group, and sd as above): anovaPower at the groups' n and
//     anovaN for the target (one-way F).
//   Without a planned difference or means, `planned` / `overall` are null with a reason: the observed effect is never used as the
//   planned one (observed power is not computed; Hoenig and Heisey 2001, Am Stat 55:19).
import { load as loadResults, pDisplay } from './results.mjs';
import { twoSample } from '../resampling/permutation.mjs';
import { loadPower } from '../power/power.mjs';

const DEFAULT_SEED = 1;
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const variance = a => { const m = mean(a); return sum(a.map(v => (v - m) * (v - m))) / (a.length - 1); };
const median = a => { const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
const isMissing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));
const describe = g => ({ name: g.name, n: g.values.length, mean: mean(g.values), sd: Math.sqrt(variance(g.values)), median: median(g.values) });

// -> { groups: [{name, values: number[]}] } or { reason }
function readGroups(input) {
  if (!Array.isArray(input) || input.length < 2) return { reason: 'wrong_number_of_groups' };
  const groups = [];
  for (const g of input) {
    if (!g || !(Array.isArray(g.values) || ArrayBuffer.isView(g.values))) return { reason: 'values_not_numbers' };
    const values = Array.from(g.values);
    if (values.some(isMissing)) return { reason: 'missing_values' };
    if (values.some(v => typeof v !== 'number' || !Number.isFinite(v))) return { reason: 'values_not_numbers' };
    if (values.length < 2) return { reason: 'fewer_than_2_units' };
    groups.push({ name: g.name, values });
  }
  return { groups };
}

export function createPermPower({ holm, P }) {
  function permutation(input, o = {}) {
    const refuse = reason => ({ ok: false, analysis: 'permutation', reason });
    const r = readGroups(input);
    if (r.reason) return refuse(r.reason);
    const { groups } = r, k = groups.length;
    const seed = o.seed === undefined ? DEFAULT_SEED : o.seed;
    const opts = { alternative: o.alternative, draws: o.draws, exactLimit: o.exactLimit, seed };
    const one = (a, b) => {
      const t = twoSample(groups[b].values, groups[a].values, opts);
      return { of: [groups[b].name, groups[a].name], estimate: t.statistic, ...pDisplay(t.p), method: t.method, permutations: t.permutations, count: t.count,
        mcSe: t.mcSe, interval99: t.interval99, smallestP: t.smallestP, seed: t.seed, generator: t.generator, tieRule: t.tieRule, alternative: t.alternative };
    };
    const base = { ok: true, analysis: 'permutation', scale: 'raw', groups: groups.map(describe), seed, statistic: 'mean_difference' };
    const tail = { resultClass: null, resultClassReason: 'robustness_line_only', checks: [], sensitivity: { id: null, reason: 'none_for_permutation' },
      counts: { byGroup: groups.map(g => g.values.length), total: sum(groups.map(g => g.values.length)) } };
    if (k === 2) {
      const t = one(0, 1);
      return { ...base, effect: { kind: 'difference', estimate: t.estimate, ci: null, intervalReason: 'permutation_test_gives_no_interval', of: t.of, method: 'permutation_' + t.method },
        test: { statistic: 'mean_difference', value: t.estimate, sided: t.alternative, p: t.p, shown: t.shown, belowFloor: t.belowFloor,
          method: t.method, permutations: t.permutations, count: t.count, mcSe: t.mcSe, interval99: t.interval99, smallestP: t.smallestP, seed: t.seed, generator: t.generator, tieRule: t.tieRule }, ...tail };
    }
    const pairs = [];
    for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) pairs.push(one(a, b));
    const m = pairs.length, adj = holm(pairs.map(q => q.p), m);
    pairs.forEach((q, i) => { q.pHolm = adj[i]; q.shownHolm = pDisplay(adj[i]).shown; });
    return { ...base, effect: { kind: 'difference', ci: null, intervalReason: 'permutation_test_gives_no_interval', family: { adjustment: 'holm', size: m, of: 'all_pairs' }, pairs },
      test: null, testReason: 'pairs_only_no_overall_permutation_statistic', ...tail };
  }

  function power(input, o = {}) {
    const refuse = reason => ({ ok: false, analysis: 'power', reason });
    const r = readGroups(input);
    if (r.reason) return refuse(r.reason);
    const { groups } = r, k = groups.length, ns = groups.map(g => g.values.length), N = sum(ns);
    const sdDf = N - k, pooled = Math.sqrt(sum(groups.map(g => (g.values.length - 1) * variance(g.values))) / sdDf);
    if (!(pooled > 0)) return refuse('no_spread');
    const alpha = o.alpha === undefined ? 0.05 : o.alpha, target = o.power === undefined ? 0.8 : o.power, pairs = k * (k - 1) / 2;
    const n = Math.min(...ns), sd = o.sd === undefined ? pooled : o.sd;
    const planning = { k, n, nRule: 'smallest_group', ns, sd: pooled, sdDf, sdUsed: sd, sdSource: o.sd === undefined ? 'pooled_from_groups' : 'given', alpha, power: target, pairs, alphaEach: alpha / pairs };
    const detectable = P.tDetectable({ n, sd: pooled, sdDf, alpha, comparisons: pairs, power: target });
    let planned = null, plannedReason = 'no_planned_difference';
    if (o.difference !== undefined) {
      const d = o.difference / sd, at = { design: 'two-sample', d, alpha: alpha / pairs };
      const now = P.tPower({ ...at, n }), need = P.tN({ ...at, power: target });
      planned = { difference: o.difference, d, method: 'two_sample_t_noncentral', assumes: ['normal_errors', 'equal_variances', 'equal_n', 'bonferroni'],
        powerAtN: now.power, nNeeded: need.n, nNeededExact: need.nExact, powerAtNNeeded: need.power, ...(now.why || need.why ? { why: now.why || need.why } : {}) };
      plannedReason = null;
    }
    let overall = null, overallReason = 'no_planned_means';
    if (o.means !== undefined) {
      const nowA = P.anovaPower({ means: o.means, sd, ns, alpha }), need = P.anovaN({ means: o.means, sd, power: target, alpha });
      overall = { means: o.means, f: nowA.f, method: 'one_way_f_noncentral', assumes: ['normal_errors', 'equal_variances'],
        powerAtN: nowA.power, df1: nowA.df1, df2: nowA.df2, lambda: nowA.lambda, nNeeded: need.n, nNeededExact: need.nExact, powerAtNNeeded: need.power,
        ...(nowA.why || need.why ? { why: nowA.why || need.why } : {}) };
      overallReason = null;
    }
    return { ok: true, analysis: 'power', scale: 'raw', groups: groups.map(describe), planning, detectable, planned, plannedReason, overall, overallReason,
      observedPower: null, observedPowerReason: 'not_computed_post_hoc', effect: null, test: null, resultClass: null, resultClassReason: 'planning_not_a_result',
      checks: [], sensitivity: { id: null, reason: 'none_for_power' }, counts: { byGroup: ns, total: N } };
  }

  return { permutation, power, ANALYSES: ['permutation', 'power'] };
}

let pending = null;
// load({ distBytes }): in a browser under the app's policy (no fetch) pass the distributions bytes, as the other parts take them.
export function load(options = {}) {
  if (!pending) pending = (async () => {
    const [base, P] = await Promise.all([loadResults(options), loadPower(options.distBytes)]);
    return createPermPower({ holm: base.holm, P });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
