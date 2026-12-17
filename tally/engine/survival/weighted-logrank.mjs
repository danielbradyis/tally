// Weighted log-rank tests of two or more survival curves (catalogue 12.7): Gehan-Breslow-Wilcoxon, Tarone-Ware,
// Peto-Prentice, modified Peto and Fleming-Harrington, with the plain log-rank for comparison.
// Notes: docs/jobs/partly-finish/g/NOTES.md.
//
//   const WL = createWeightedLogrank({ dist });        // dist: { chi2Sf(x, df) }, for example loadDist() of lm/boost-dist.mjs
//   WL.test({ time, event, group, strata, cluster }, { weights, rho, gamma, order })
//
// Q = U' V^- U on (groups - 1) degrees of freedom, U and V the weighted score vector and covariance of
// weighted-logrank-core.mjs (V has rank groups - 1; any one group can be left out without changing Q).
//   weights  'gehan-breslow' (default), 'tarone-ware', 'peto-prentice', 'modified-peto', 'fleming-harrington'
//            (rho 1 and gamma 0 unless given) or 'logrank'. The early-difference weights (Gehan-Breslow, Tarone-Ware,
//            Peto-Prentice, Fleming-Harrington with rho > 0) count early events more; gamma > 0 counts late events more.
//            R survdiff(rho = 1) is 'fleming-harrington' with rho 1, gamma 0, not 'peto-prentice'.
//   order    the group labels in the order to report them; order of first appearance unless given.
//   strata   optional column: the comparison is made inside strata and summed.
//   cluster  optional column naming the experimental unit of each row: the test takes rows as independent, so rows
//            that share a cluster give the warning 'rows_within_clusters_treated_as_independent' (and nClusters).
// Times that differ only by floating-point fuzz are tied (warning 'near_equal_times_treated_as_tied', count nearEqualTimes, widest gap largestGapTied).
// Group, strata and cluster labels are text or numbers, one kind per column.
// Returns { ok: true, analysis: 'weighted-logrank', statistic, df, p, z (two groups only: above 0 when the first group has
//   more events than expected), weights, rho, gamma, groups: [{ group, n, observed, expected, score }], variance,
//   n, nEvents, stratified, nStrata, nearEqualTimes, largestGapTied, warnings, conventions } with observed and expected the unweighted counts and
//   score the weighted observed minus expected; or { ok: false, analysis: 'weighted-logrank', reason } (with groups: the labels, when the reason is
//   'group_never_at_risk_at_an_event_time').
// Checked against R survival 3.5.8, survMisc 0.5.6, statsmodels 0.15.0 and lifelines 0.30.3 (test/weighted-logrank.test.mjs).
import { read, weightOf, scoreVector, warningsOf, CONVENTIONS as CORE } from './weighted-logrank-core.mjs';

const ANALYSIS = 'weighted-logrank';
const SINGULAR = 1e-10; // a pivot of the correlation matrix this small: fewer than K - 1 groups can be told apart
const CONVENTIONS = Object.freeze({ ...CORE,
  statistic: "chi-squared = U' V^- U on (groups - 1) degrees of freedom; two groups: z = U1 / sqrt(V11). With weights other than logrank U compares weighted events, so the sign of z or of a score can differ from the unweighted observed minus expected. The refusal variance_singular also covers groups joined to the others only through rows of negligible weight; close to that limit the statistic holds about 6 digits",
  groups: 'observed and expected are unweighted counts; score is the weighted sum of observed minus expected',
});

// U' V^- U for the K by K covariance V of rank K - 1 (its rows sum to 0): V is scaled to a correlation matrix and K - 1
// groups are eliminated, largest remaining pivot first, so the answer does not depend on the order of the groups or on
// one group having far less variance than the others. null when a group has no variance or the rank is below K - 1.
function quadForm(V, U) {
  const K = U.length, s = new Array(K);
  for (let j = 0; j < K; j++) { if (!(V[j][j] > 0) || !Number.isFinite(V[j][j])) return null; s[j] = Math.sqrt(V[j][j]); }
  const A = V.map((row, j) => row.map((v, k) => (j === k ? 1 : (v + V[k][j]) / 2 / (s[j] * s[k])))), x = U.map((u, j) => u / s[j]);
  const left = new Set(x.keys());
  let q = 0;
  for (let step = 0; step < K - 1; step++) {
    let p = -1; for (const j of left) if (p < 0 || A[j][j] > A[p][p]) p = j;
    const a = A[p][p];
    if (!(a > SINGULAR) || !Number.isFinite(a)) return null;
    q += x[p] * x[p] / a; left.delete(p);
    for (const i of left) { const f = A[i][p] / a; x[i] -= f * x[p]; for (const k of left) A[i][k] -= f * A[p][k]; }
  }
  return q;
}

export function createWeightedLogrank({ dist } = {}) {
  if (!dist || typeof dist.chi2Sf !== 'function') throw new TypeError('createWeightedLogrank needs the distributions adapter (loadDist)');
  const no = (reason) => ({ ok: false, analysis: ANALYSIS, reason });

  function test(data, options) {
    const o = options && typeof options === 'object' ? options : {};
    const R = read(ANALYSIS, data); if (!R.ok) return R;
    const W = weightOf(ANALYSIS, { weights: o.weights === undefined ? 'gehan-breslow' : o.weights, rho: o.rho, gamma: o.gamma }); if (!W.ok) return W;
    let levels = R.levels;
    if (o.order !== undefined && o.order !== null) {
      if (!Array.isArray(o.order) || o.order.length !== R.levels.length || new Set(o.order).size !== o.order.length || !o.order.every((g) => R.levels.includes(g))) return no('order_does_not_match_groups');
      levels = o.order.slice();
    }
    const S = scoreVector(R, levels, W), K = S.K;
    const never = levels.filter((_, j) => S.E[j] === 0);
    if (never.length) return { ...no('group_never_at_risk_at_an_event_time'), groups: never };
    const statistic = quadForm(S.V, S.U);
    if (statistic === null || !Number.isFinite(statistic)) return no('variance_singular');
    const p = dist.chi2Sf(statistic, K - 1);
    if (!Number.isFinite(p)) return no('not_computable');
    const cl = warningsOf(R, S);
    return { ok: true, analysis: ANALYSIS, statistic, df: K - 1, p, ...(K === 2 ? { z: S.U[0] / Math.sqrt(S.V[0][0]) } : {}),
      weights: W.weights, rho: W.rho, gamma: W.gamma,
      groups: levels.map((g, j) => ({ group: g, n: S.N[j], observed: S.O[j], expected: S.E[j], score: S.U[j] })), variance: S.V,
      n: R.n, nEvents: S.nEvents, stratified: !!R.strata, nStrata: S.nStrata,
      ...(cl.nClusters !== undefined ? { nClusters: cl.nClusters } : {}), nearEqualTimes: S.nearEqualTimes, largestGapTied: R.largestGapTied, warnings: cl.warnings, conventions: CONVENTIONS };
  }
  return Object.freeze({ test });
}
