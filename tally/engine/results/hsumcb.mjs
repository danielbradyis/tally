// Tally engine, results: Hsu's multiple comparisons with the best (catalogue row 5.21): for each group, an interval for its
// mean minus the best of the other means; a group whose interval lies below 0 is not the best, one whose interval lies
// above 0 is the best.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Hsu (1984) Ann Statist 12:1136-1144 and Hsu (1996) Multiple
// Comparisons, section 4.1 (constrained MCB, unequal sizes; formulas only). Pooled SD s with df = N - k. For each group i,
// d_i is the one-sided Dunnett critical value with group i as the control: P(T_j <= d_i for every j != i) = level, the
// T_j correlated l_j l_m, l_j = sqrt(n_j / (n_i + n_j)) (engine/distributions/module/tally_mvt.mjs dunnett_quantile, sides 1).
//   D_i+ = max(0, min_{j != i} (m_i - m_j + d_i s sqrt(1/n_i + 1/n_j)))
//   G = { l : D_l+ > 0 }
//   D_i- = 0 when G = { i }; otherwise min(0, min_{j in G, j != i} (m_i - m_j - d_j s sqrt(1/n_i + 1/n_j)))
//   interval for mu_i - max_{j != i} mu_j: [D_i-, D_i+]
// Option best 'largest' (default) or 'smallest' (the data are negated, the intervals given for the best being smallest).
// Reference: test/refs-sb3.json (critical values by scipy.stats.multivariate_t; intervals from the formulas above in NumPy).
//   createHsuMcb({ dist, mvt }).hsuMcb(groups, { best, level })      groups: [{ name, values }], 2 or more, 2+ values each
// Refusals { ok: false, analysis: 'hsu_mcb', reason }: two_groups_needed, (numbers() reasons with group), too_many_groups
// (above 50), too_many_groups_of_unequal_size (above 6 when sizes differ), bad_best, bad_level, no_residual_df, no_spread, critical_value_not_found.
import { refuse, numbers, plain, isList, mean, sum } from './sbkit.mjs';

const ID = 'hsu_mcb';
export function createHsuMcb({ dist, mvt }) {
  function hsuMcb(input, options = {}) {
    const o = plain(options) ? options : {};
    const best = o.best === undefined ? 'largest' : o.best, level = o.level === undefined ? 0.95 : o.level;
    if (best !== 'largest' && best !== 'smallest') return refuse(ID, 'bad_best');
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const g = plain(input) && isList(input.groups) ? input.groups : input;
    if (!isList(g) || g.length < 2) return refuse(ID, 'two_groups_needed');
    if (g.length > 50) return refuse(ID, 'too_many_groups');
    const G = [];
    for (const [k, x] of Array.from(g).entries()) {
      const v = numbers(plain(x) ? x.values : x);
      if (v.reason) return refuse(ID, v.reason, { group: k });
      G.push({ name: plain(x) && x.name !== undefined ? x.name : String(k + 1), values: v.values });
    }
    const sign = best === 'largest' ? 1 : -1, k = G.length;
    const n = G.map(x => x.values.length), m = G.map(x => sign * mean(x.values)), N = sum(n), df = N - k;
    if (df < 1) return refuse(ID, 'no_residual_df');
    const ss = sum(G.map((x, i) => sum(x.values.map(v => (sign * v - m[i]) ** 2)))), s = Math.sqrt(ss / df);
    if (!(s > 0)) return refuse(ID, 'no_spread');
    // k = 2: one comparison, the one-sided t quantile
    // one quantile per distinct design (group size and the sorted sizes of the others): one call when sizes are equal.
    // Each call takes up to about 0.5 s, so unequal sizes are limited to 6 groups (too_many_groups_of_unequal_size).
    const key = i => n[i] + '|' + n.filter((_, j) => j !== i).sort((a, b) => a - b).join(','), keys = new Set(n.map((_, i) => key(i)));
    if (k > 6 && keys.size > 1) return refuse(ID, 'too_many_groups_of_unequal_size');
    const cache = new Map();
    const crit = n.map((ni, i) => { if (k === 2) return Math.abs(dist.tInv(1 - level, df)); const kk = key(i);
      if (!cache.has(kk)) cache.set(kk, mvt.dunnett_quantile(level, mvt.dunnett_lambdas(ni, n.filter((_, j) => j !== i)), df, 1)); return cache.get(kk); });
    if (crit.some(c => !Number.isFinite(c))) return refuse(ID, 'critical_value_not_found');
    const se = (i, j) => s * Math.sqrt(1 / n[i] + 1 / n[j]);
    const up = m.map((mi, i) => Math.max(0, Math.min(...m.map((mj, j) => (j === i ? Infinity : mi - mj + crit[i] * se(i, j))))));
    const Gset = up.map((u, i) => (u > 0 ? i : -1)).filter(i => i >= 0);
    const lo = m.map((mi, i) => (Gset.length === 1 && Gset[0] === i ? 0
      : Math.min(0, Math.min(...Gset.filter(j => j !== i).map(j => mi - m[j] - crit[j] * se(i, j))))));
    const rows = G.map((x, i) => {
      const others = m.filter((_, j) => j !== i);
      const diff = m[i] - Math.max(...others);
      const l = lo[i], u = up[i];
      return { name: x.name, n: n[i], mean: sign * m[i], difference: diff, lower: l, upper: u, critical: crit[i],
        verdict: u <= 0 ? 'not_the_best' : l >= 0 ? 'the_best' : 'cannot_tell' };
    });
    return { ok: true, analysis: ID, best, level, sdPooled: s, df, groups: rows, method: 'hsu_constrained_mcb',
      scale: best === 'largest' ? 'mean_minus_largest_other' : 'smallest_other_minus_mean' };
  }
  return { hsuMcb };
}
