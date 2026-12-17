// Log-rank test for trend across ordered groups (catalogue 12.6). Notes: docs/jobs/partly-finish/g/NOTES.md.
//
//   const T = createLogrankTrend({ dist });           // dist: { chi2Sf(x, df) }, for example loadDist() of lm/boost-dist.mjs
//   T.trend({ time, event, group, strata, cluster }, { order, scores, weights, rho, gamma })
//
// Z = s'U / sqrt(s'Vs), chi-squared Z^2 on 1 df, with U and V the (weighted) log-rank score vector and covariance of
// weighted-logrank-core.mjs and s the scores of the ordered groups (Tarone 1975; Klein and Moeschberger 2003, 7.4;
// Collett 2015, section 2.8).
//   order    the group labels from lowest to highest. Needed unless every label is a number (then ascending):
//            an order is never guessed from text.
//   scores   one number per group in that order; 1, 2, ..., K (equal spacing) unless given. a + b * scores gives the same test.
//   weights  'logrank' (default) or any weight of weighted-logrank-core.mjs; rho, gamma for 'fleming-harrington'.
//   strata   optional column: the trend is tested inside strata and summed.
//   cluster  optional column naming the experimental unit of each row: the test takes rows as independent, so rows
//            that share a cluster give the warning 'rows_within_clusters_treated_as_independent' (and nClusters).
// Times that differ only by floating-point fuzz are tied (warning 'near_equal_times_treated_as_tied', count nearEqualTimes, widest gap largestGapTied).
// Group, strata and cluster labels are text or numbers, one kind per column.
// Returns { ok: true, analysis: 'logrank-trend', statistic, df: 1, p, z, u, variance, direction, weights, rho, gamma, scores,
//   groups: [{ group, score, n, observed, expected }], n, nEvents, stratified, nStrata, nearEqualTimes, largestGapTied, warnings, conventions }
// or { ok: false, analysis: 'logrank-trend', reason }. Checked against R survival 3.5.8 and survMisc 0.5.6
// (test/logrank-trend.test.mjs).
import { read, weightOf, scoreVector, warningsOf, CONVENTIONS as CORE } from './weighted-logrank-core.mjs';

const ANALYSIS = 'logrank-trend';
const CONVENTIONS = Object.freeze({ ...CORE,
  scores: 'equally spaced (1, 2, ..., K) in the given order unless scores are given; the test is the same for a + b * scores',
  statistic: "z = s'U / sqrt(s'Vs); chi-squared = z^2 on 1 degree of freedom; z above 0 means more events than expected in the groups with higher scores. With weights other than logrank these are weighted events, so the sign can differ from the unweighted observed minus expected shown per group",
});

export function createLogrankTrend({ dist } = {}) {
  if (!dist || typeof dist.chi2Sf !== 'function') throw new TypeError('createLogrankTrend needs the distributions adapter (loadDist)');
  const no = (reason) => ({ ok: false, analysis: ANALYSIS, reason });

  function trend(data, options) {
    const o = options && typeof options === 'object' ? options : {};
    const R = read(ANALYSIS, data); if (!R.ok) return R;
    const W = weightOf(ANALYSIS, o); if (!W.ok) return W;
    // the order of the groups
    let levels;
    if (o.order !== undefined && o.order !== null) {
      if (!Array.isArray(o.order) || o.order.length !== R.levels.length || new Set(o.order).size !== o.order.length || !o.order.every((g) => R.levels.includes(g))) return no('order_does_not_match_groups');
      levels = o.order.slice();
    } else if (R.levels.every((g) => typeof g === 'number' && Number.isFinite(g))) levels = R.levels.slice().sort((a, b) => a - b);
    else return no('group_order_needed');
    const K = levels.length;
    // the scores
    let scores;
    if (o.scores === undefined || o.scores === null) scores = levels.map((_, j) => j + 1);
    else {
      if (!Array.isArray(o.scores) || o.scores.length !== K) return no('scores_do_not_match_groups');
      if (!o.scores.every((s) => typeof s === 'number' && Number.isFinite(s))) return no('scores_not_numbers');
      if (o.scores.every((s) => s === o.scores[0])) return no('scores_constant');
      scores = o.scores.slice();
    }
    const S = scoreVector(R, levels, W);
    // Only the groups with some variance can be compared (a group never at risk at an event time has none). The scores
    // are centred on those groups and divided by their largest size: U sums to 0 and the rows of V sum to 0, so the
    // test is unchanged, and wide or far-off scores lose no precision.
    const live = []; for (let j = 0; j < K; j++) if (S.V[j][j] > 0) live.push(j);
    if (live.length < 2) return no('zero_variance');
    const mean = live.reduce((s, j) => s + scores[j] / live.length, 0);
    if (!Number.isFinite(mean)) return no('scores_not_usable');
    const size = live.reduce((m, j) => Math.max(m, Math.abs(scores[j] - mean)), 0);
    if (!Number.isFinite(size)) return no('scores_not_usable');
    if (!(size > 0)) return no('zero_variance');
    const c = live.map((j) => (scores[j] - mean) / size);
    let uc = 0, vc = 0, scale = 0;
    live.forEach((j, a) => { uc += c[a] * S.U[j]; scale = Math.max(scale, c[a] * c[a] * S.V[j][j]); live.forEach((k, b) => { vc += c[a] * S.V[j][k] * c[b]; }); });
    if (!(vc > 1e-12 * scale) || !Number.isFinite(vc)) return no('zero_variance');
    const u = uc * size, v = vc * size * size; // back in the units of the scores
    if (!Number.isFinite(u) || !Number.isFinite(v) || !(v > 0)) return no('scores_not_usable');
    const z = uc / Math.sqrt(vc), statistic = z * z, p = dist.chi2Sf(statistic, 1);
    if (!Number.isFinite(statistic) || !Number.isFinite(p)) return no('not_computable');
    const cl = warningsOf(R, S);
    return { ok: true, analysis: ANALYSIS, statistic, df: 1, p, z, u, variance: v,
      direction: z > 0 ? 'more_events_than_expected_at_higher_scores' : z < 0 ? 'fewer_events_than_expected_at_higher_scores' : 'none',
      weights: W.weights, rho: W.rho, gamma: W.gamma, scores,
      groups: levels.map((g, j) => ({ group: g, score: scores[j], n: S.N[j], observed: S.O[j], expected: S.E[j] })),
      n: R.n, nEvents: S.nEvents, stratified: !!R.strata, nStrata: S.nStrata,
      ...(cl.nClusters !== undefined ? { nClusters: cl.nClusters } : {}), nearEqualTimes: S.nearEqualTimes, largestGapTied: R.largestGapTied, warnings: cl.warnings, conventions: CONVENTIONS };
  }
  return Object.freeze({ trend });
}
