// Staggered difference-in-differences (TA-G9-9; catalogue 9.4).
// Clean-room, from the formulas of: Callaway and Sant'Anna 2021 (J Econom 225:200-230: group-time effects,
// aggregations, multiplier bootstrap); Sant'Anna and Zhao 2020 (J Econom 219:101-122: outcome-regression and
// doubly robust 2 x 2 estimators for panel data, with their influence functions); Goodman-Bacon 2021
// (J Econom 225:254-277, Theorem 1). No code of R `did`, `DRDID` or `fixest` (GPL) was read or ported.
//
// Panel in, plain objects out. Interface:
//   const did = createDid({ dist, lm, glm });   // dist: boost-dist.mjs; lm, glm only for covariates
//   const fit = did.attGt({ id, t, y, g, x? }, opts);   // x: { name: array }, g: first treated period, 0 = never
//   did.aggregate(fit, 'simple' | 'group' | 'dynamic' | 'calendar', { bootstrap, draws, seed, alpha, minE, maxE })
//   did.goodmanBacon({ id, t, y, g })     // diagnostic only, never the result (no weights: refused)
// data.w (optional): sampling weights, one positive number per row, the same in every row of a unit (did-6):
//   normalised to mean 1 over the units kept; weighted 2 x 2 means, weighted outcome regression and
//   propensity score, weights in the influence functions and in the cohort shares of every aggregate
//   (as R did 2.5.1 weightsname, matched at 1e-6).
// opts: controlGroup 'notyettreated' (default) | 'nevertreated'; estMethod 'dr' (default) | 'reg';
//   basePeriod 'varying' (default) | 'universal'; anticipation (default 0, in the unit of t); alpha (0.05).
// Every refusal is { ok: false, reason, message }; a cell that cannot be estimated is listed in
// `refusedCells` with its reason and never enters an aggregate.
//
// Conventions (each stated, none from memory of R code):
//  * Balanced panel only (every unit in every period once); an unbalanced panel is refused.
//  * Cell (g, t): treated = units with first-treated period g; controls = never treated, plus (not yet
//    treated) units with first period > max(t, base) + anticipation and not g. Base period: 'varying',
//    the period before t for every t before g (anticipation periods included, as R did 2.5.1), and for t
//    from g on the last period with period + anticipation < g; 'universal', that last period for every t.
//    So with anticipation a >= 2 and a varying base, the cells at g - a < t < g are one-period changes. Estimate: change in outcome
//    from base to t, treated minus controls (no covariates: the two coincide for 'reg' and 'dr').
//  * Standard errors: influence functions at unit level, se = sqrt(sum IF^2) / n over all n units (a
//    cluster-robust estimate with the unit as cluster); aggregates use the weights' own influence term.
//  * Aggregates weight cohorts by their share of all units; 'simple' and 'group' average post cells (t >= g);
//    'dynamic' averages cohorts at each event time e = t - g, its overall effect the mean over e >= 0;
//    'calendar' averages cohorts treated by t at each t, its overall effect the mean over those t.
//  * Simultaneous bands: multiplier bootstrap (Rademacher weights by default; Mammen or Webb six-point (did-9) as options; Rademacher matches the stored R critical values, Mammen gives about 0.1 more), seeded (all 2^n Rademacher vectors at 12 or 13 units); sup-t over cells with
//    sigma = IQR / 1.349 of the bootstrap draws; critical value the (1 - alpha) quantile, type 7; R did's mboot uses type 1, a Monte Carlo-sized difference).
//  * No never-treated unit and not-yet-treated controls: the last cohort becomes the control group and
//    periods from its start (less anticipation) on are dropped; effects there are refused with the reason.
import { createRng } from '../resampling/rng.mjs';

const refuse = (reason, message) => ({ ok: false, reason, message });
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Quantile, type 7 (linear between order statistics). */
export function quantile7(sorted, p) {
  const n = sorted.length;
  if (n === 0) return NaN;
  const h = (n - 1) * p, lo = Math.floor(h), hi = Math.ceil(h);
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

/** Inverse of a small symmetric positive matrix by Gauss-Jordan with partial pivoting; null if singular. */
const PS_OVERLAP_MAX = 0.999; // did 2.5.1 gives a cell NA ("overlap condition violated") at a fitted propensity score of 0.999 or more; here it is marked
export function invert(A) {
  // The singularity test must not depend on the units: a matrix with a positive diagonal is scaled to unit
  // diagonal (D^-1/2 A D^-1/2), inverted, and scaled back. (As given, a covariance of values near 1e-6 failed the
  // absolute part of the pivot test and was called singular.)
  const dg = A.map((r, i) => r[i]);
  if (A.length > 0 && dg.every((v) => v > 0 && Number.isFinite(v)) && dg.some((v) => v !== 1)) {
    const sd = dg.map(Math.sqrt), inv = invertAsGiven(A.map((r, i) => r.map((v, j) => v / (sd[i] * sd[j]))));
    return inv && inv.map((r, i) => r.map((v, j) => v / (sd[i] * sd[j])));
  }
  return invertAsGiven(A);
}
function invertAsGiven(A) {
  const p = A.length;
  const M = A.map((r, i) => [...r, ...Array.from({ length: p }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < p; c++) {
    let piv = c;
    for (let r = c + 1; r < p; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12 * (1 + Math.abs(A[c][c]))) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    const d = M[c][c];
    for (let j = 0; j < 2 * p; j++) M[c][j] /= d;
    for (let r = 0; r < p; r++) if (r !== c) {
      const f = M[r][c];
      if (f !== 0) for (let j = 0; j < 2 * p; j++) M[r][j] -= f * M[c][j];
    }
  }
  return M.map((r) => r.slice(p));
}
/** did-14: the p x p factor R (flat, row-major, upper) of the Householder QR of the comparison rows (D false) of Xf times
 * sqrt(om); null when a column is zero after the earlier ones. */
function qrR(Xf, om, D, m, p) {
  const rows = []; for (let j = 0; j < m; j++) if (!D[j]) { const r = Math.sqrt(om[j]); rows.push(Array.from({ length: p }, (_, a) => r * Xf[j * p + a])); }
  const n = rows.length; if (n < p) return null;
  for (let k = 0; k < p; k++) {
    let nr = 0; for (let i = k; i < n; i++) nr += rows[i][k] * rows[i][k];
    nr = Math.sqrt(nr); if (!(nr > 0)) return null;
    const alpha = rows[k][k] > 0 ? -nr : nr, v = new Float64Array(n - k);
    for (let i = k; i < n; i++) v[i - k] = rows[i][k]; v[0] -= alpha;
    let vv = 0; for (const t of v) vv += t * t;
    if (vv > 0) for (let c = k; c < p; c++) { let t = 0; for (let i = k; i < n; i++) t += v[i - k] * rows[i][c]; t = 2 * t / vv; for (let i = k; i < n; i++) rows[i][c] -= t * v[i - k]; }
  }
  const R = new Float64Array(p * p);
  for (let a = 0; a < p; a++) { if (!(rows[a][a] !== 0)) return null; for (let b = a; b < p; b++) R[a * p + b] = rows[a][b]; }
  return R;
}
/** Solves R' y = b (R upper, flat). */
function forwardRT(R, b, y, p) { for (let a = 0; a < p; a++) { let t = b[a]; for (let c = 0; c < a; c++) t -= R[c * p + a] * y[c]; y[a] = t / R[a * p + a]; } }
/** did-14: is the design without one row (x at Xf[o..o+p), weight w) clearly of full rank by lm's rule? lm keeps column j
 * when its residual on the columns before it, the columns scaled to unit length, is above RANK_TOL (1e-7); those
 * residual lengths are the diagonal of the Cholesky factor of the scaled Gram matrix. Full rank here means every one
 * is above 1e-5 (100 times lm's tolerance, a margin for the Gram matrix's rounding), so near the boundary the caller
 * refits and lm decides (review finding did-14). */
const RANK_MARGIN = 1e-5;
function fullRank(G, Xf, o, w, p) {
  const S = new Float64Array(p * p), d = new Float64Array(p);
  for (let a = 0; a < p; a++) d[a] = Math.sqrt(Math.max(G[a * p + a] - w * Xf[o + a] * Xf[o + a], 0));
  for (let a = 0; a < p; a++) {
    if (!(d[a] > 0)) return false;
    for (let b = 0; b < p; b++) S[a * p + b] = (G[a * p + b] - w * Xf[o + a] * Xf[o + b]) / (d[a] * d[b] || 1);
  }
  for (let a = 0; a < p; a++) for (let b = 0; b <= a; b++) {
    let t = S[a * p + b];
    for (let c = 0; c < b; c++) t -= S[a * p + c] * S[b * p + c];
    if (a === b) { if (!(t > RANK_MARGIN * RANK_MARGIN)) return false; S[a * p + a] = Math.sqrt(t); }
    else S[a * p + b] = t / S[b * p + b];
  }
  return true;
}
/** Solves H x = g for a symmetric positive definite p x p H (flat, row-major; overwritten by its Cholesky factor). */
function cholSolve(H, g, x, p) {
  for (let a = 0; a < p; a++) {
    for (let b = 0; b <= a; b++) {
      let s = H[a * p + b];
      for (let c = 0; c < b; c++) s -= H[a * p + c] * H[b * p + c];
      if (a === b) { if (!(s > 1e-14 * Math.abs(H[a * p + a]) && s > 0)) return false; H[a * p + a] = Math.sqrt(s); }
      else H[a * p + b] = s / H[b * p + b];
    }
  }
  for (let a = 0; a < p; a++) { let s = g[a]; for (let c = 0; c < a; c++) s -= H[a * p + c] * x[c]; x[a] = s / H[a * p + a]; }
  for (let a = p - 1; a >= 0; a--) { let s = x[a]; for (let c = a + 1; c < p; c++) s -= H[c * p + a] * x[c]; x[a] = s / H[a * p + a]; }
  return true;
}
const matVec = (A, v) => A.map((r) => r.reduce((s, a, j) => s + a * v[j], 0));

// Few clusters (clustering is by unit throughout this folder). The closed rule for clustered results
// (pipeline/tally-v1/QUESTIONS.md, 18 November; TA-G9-10, TA-G9-14): fewer than 5 clusters, estimates and SEs
// stay but no P value or interval (bands included). 5 to 11 clusters: warning 'few-clusters' (the range where
// TA-G9-10 switches the wild cluster bootstrap to Webb weights; the event-study estimators have no wild bootstrap; the
// Callaway-Sant'Anna band bootstrap keeps Rademacher by default, Webb on request, did-9, below).
export const MIN_CLUSTERS_FOR_P = 5;
export const FEW_CLUSTERS_BELOW = 12;
// Band bootstrap weights (did-9): Rademacher by default (matches R did 2.5.1); Webb's six points (as TA-G9-10) or Mammen on
// request. Webb was tried as the default at 11 units or fewer and dropped: in a seeded simulation (test/band-coverage.mjs)
// it gave no better coverage (lower at 5-6 units), only steadier critical values; both independent reviewers agreed
// (pipeline/tally-v1/QUESTIONS.md, did-9). Draws 9,999 seeded, except all 2^n Rademacher vectors at 12 or 13 units when
// draws are not given (TA-G9-10). Rademacher draws use nextU32() >>> 31 (as before, so seeds reproduce earlier bands),
// Webb rng.below(6) (unbiased rejection, as wildcluster.mjs).
const WEBB_NOTE = 'Webb band weights are checked against exact enumeration but not yet against R (R did has no Webb option).';
export const WEBB = [-Math.sqrt(1.5), -1, -Math.sqrt(0.5), Math.sqrt(0.5), 1, Math.sqrt(1.5)];
const BAND_NOTE = '; in a seeded simulation of one design (a 6-period event study, dynamic aggregate) with 5 to 11 units, 95% simultaneous bands covered 8% to 77% and pointwise intervals 60% to 89%, whatever the bootstrap weights'
  + ' (Rademacher critical values also jump from seed to seed below 8 units; Webb weights, on request, are steadier but no better).';
export function clusterCheck(G, bootstrap = false) {
  if (G < MIN_CLUSTERS_FOR_P) return {
    withheld: true, warning: null,
    inference: { ok: false, reason: 'fewer-than-5-clusters', clusters: G, minimum: MIN_CLUSTERS_FOR_P },
    note: 'Only ' + G + ' units (the clusters): with fewer than ' + MIN_CLUSTERS_FOR_P + ', estimates and standard errors are shown but P values and intervals are withheld.' };
  return {
    withheld: false, warning: G < FEW_CLUSTERS_BELOW ? 'few-clusters' : null,
    inference: { ok: true, clusters: G },
    note: G < FEW_CLUSTERS_BELOW ? 'Only ' + G + ' units (the clusters): with fewer than ' + FEW_CLUSTERS_BELOW + ', clustered P values and intervals tend to be too small and too narrow' + (bootstrap ? BAND_NOTE : '; a wild cluster bootstrap would be safer but is not available for these estimators.') : null };
}

// did-10: small-sample inference for the Callaway-Sant'Anna results below 20 units (smallSample, in createDid).
export const JACKKNIFE_BELOW = 20;
// did-11: few treated units (MacKinnon-Webb). Counted as the smallest estimated treated cohort (units, its treated role).
// Below FEW_TREATED_BELOW (3) intervals and bands are withheld at any size ('few-treated-units'); below
// JACKKNIFE_TREATED_BELOW (20) the jackknife is used at any size up to JACKKNIFE_MAX_UNITS (200; refits cost about
// 4 ms each there), above which intervals and bands are withheld too. Evidence and both reviews: NOTES.md, QUESTIONS.md did-11.
// did-13 and did-14 replaced the refits and this ceiling (JACKKNIFE_FAST_MAX_UNITS, JACKKNIFE_DR_MAX_UNITS); kept as the record.
export const FEW_TREATED_BELOW = 3;
export const JACKKNIFE_TREATED_BELOW = 20;
export const JACKKNIFE_MAX_UNITS = 200;
// did-13: without covariates the jackknife is the exact fast leave-one-out (leaveOneOut in createDid), linear in units
// (0.12 s at 10,000 units, 0.38 s at 50,000). Its ceiling is the largest simulated size, 50,000 units (both reviews,
// QUESTIONS.md did-13): above it intervals and bands are withheld as above 200 units with covariates.
export const JACKKNIFE_FAST_MAX_UNITS = 50000;
// did-14: with covariates the jackknife is exact without refits too (covPiece in createDid). Outcome regression is linear in
// units (Sherman-Morrison downdate; 2.4 s at 50,000 units, 2 covariates, 10 cells) and shares the 50,000 ceiling.
// Doubly robust refits the propensity score by warm-started Newton steps, quadratic in units (1.8 s at 1,000, 7.2 s at
// 2,000, 43 s at 5,000; the refit jackknife it replaces took 6.1 s at the old 200-unit ceiling): its ceiling is 2,000.
export const JACKKNIFE_DR_MAX_UNITS = 2000;
// Bands need 4 treated units in every cohort: with 3, jackknife bands covered 98% at 20 units but 89% at 100 and 84% at 200 (did-11).
export const BAND_TREATED_BELOW = 4;
// did-12: few comparison units. Counted as the smallest comparison group of any estimated cell (nControl: never-treated
// units, or units not yet treated at that cell). Below FEW_COMPARISON_BELOW intervals and bands are withheld at any size
// ('few-comparison-units'); below JACKKNIFE_COMPARISON_BELOW the jackknife as did-11 (up to JACKKNIFE_MAX_UNITS, then withheld);
// bands need BAND_COMPARISON_BELOW ('band-few-comparison-units'). Evidence and both reviews: NOTES.md, QUESTIONS.md did-12.
export const FEW_COMPARISON_BELOW = 3;
export const JACKKNIFE_COMPARISON_BELOW = 20;
export const BAND_COMPARISON_BELOW = 4;
// did-13: above BAND_LARGE_ABOVE units bands need BAND_LARGE_BELOW (5) treated and comparison units: with 4, jackknife bands
// covered 96% to 99% up to 200 units but 93% and 92% (4 treated) and 95% and 94% (4 comparison) at 500 and 2,000; with 5,
// 97% to 99%. Evidence and both reviews: NOTES.md, QUESTIONS.md did-13.
export const BAND_LARGE_ABOVE = 200;
export const BAND_LARGE_BELOW = 5;
const bandFloor = (G) => (G > BAND_LARGE_ABOVE ? BAND_LARGE_BELOW : BAND_TREATED_BELOW);
const BAND_LARGE_NOTE = (what, n) => 'Simultaneous bands are withheld: the smallest ' + what + ' has ' + n + ' units, and above ' + BAND_LARGE_ABOVE + ' units bands need ' + BAND_LARGE_BELOW
  + ' (with 4, jackknife bands covered 92% to 95% at 500 to 50,000 units with never-treated controls in simulation, 95% to 98% with not-yet-treated, against 96% to 99% up to 200; with 5, 97% to 99%); the intervals above are unaffected.';
const CEILING_TEXT = (G, max) => (max === JACKKNIFE_DR_MAX_UNITS ? 'with covariates and the doubly robust estimator the small-sample jackknife is limited to ' + JACKKNIFE_DR_MAX_UNITS.toLocaleString('en-GB') + ' units (it refits the propensity score once per unit, so its time grows with the square of the units'
  : 'the small-sample jackknife is limited to ' + max.toLocaleString('en-GB') + ' units (its coverage was simulated up to that size') + '; this panel has ' + G + '; option smallSample: \'jackknife\' forces it';
const FEW_COMPARISON_NOTE = (k, G, why, max) => 'The smallest comparison group (cell first treated at ' + k.g + ', period ' + k.t + ') has ' + k.n + ' unit' + (k.n === 1 ? '' : 's') + ': '
  + (why === 'below' ? 'with fewer than ' + FEW_COMPARISON_BELOW + ' comparison units no interval method held near 95% in simulation (20 to 200 units, R did 2.5.1: 18% to 82% pointwise, bands 0% to 51%; the jackknife: undefined at 1, 88% to 95% at 2; smaller panels are withheld too)'
    : 'with fewer than ' + JACKKNIFE_COMPARISON_BELOW + ' comparison units the usual intervals are too narrow (20 to 2,000 units, R did 2.5.1: 76% to 94% pointwise, bands 36% to 92% in simulation) and ' + CEILING_TEXT(G, max) + ')')
  + '. Estimates and the usual standard errors are shown; intervals and bands are withheld.';
const FEWC_JK_NOTE = (k, G) => 'The smallest comparison group (cell first treated at ' + k.g + ', period ' + k.t + ') has only ' + k.n + ' units: standard errors are the leave-one-unit-out jackknife (CV3) and intervals use t on at most ' + (G - 1) + ' degrees of freedom (fewer when a few units dominate, shown as df), so they are wider than R did 2.5.1 (influence-function SE, shown as seIf, and the normal). '
  + 'In simulation (20 to 2,000 units, 3 to 19 comparison units, never-treated or not-yet-treated) these 95% intervals covered 95% to 98% and bands (4 or more comparison units, 5 above 200 units) 97% to 100.0%; the usual ones 76% to 94% and 36% to 92%.';
const FEW_TREATED_NOTE = (c, G, why, max) => 'The smallest treated cohort (first treated at ' + c.g + ') has ' + c.n + ' unit' + (c.n === 1 ? '' : 's') + ': '
  + (why === 'below' ? 'with fewer than ' + FEW_TREATED_BELOW + ' treated units no interval method held near 95% in simulation (5 to 50 units, R did 2.5.1: 21% to 81% pointwise, bands 0% to 46%; the jackknife: undefined at 1, 88% to 93% at 2)'
    : 'with fewer than ' + JACKKNIFE_TREATED_BELOW + ' treated units the usual intervals are too narrow (20 to 2,000 units, R did 2.5.1: 74% to 93% pointwise, bands 30% to 91% in simulation) and ' + CEILING_TEXT(G, max) + ')')
  + '. Estimates and the usual standard errors are shown; intervals and bands are withheld.';
const JK_NOTE = (G) => 'Only ' + G + ' units: standard errors are the leave-one-unit-out jackknife (CV3) and intervals use t on at most ' + (G - 1) + ' degrees of freedom '
  + '(fewer when a few units dominate, shown as df), so they are wider than R did 2.5.1 (which uses the influence-function SE, shown as seIf, and the normal). '
  + 'In simulation (6 to 19 units, four designs) these 95% intervals covered 91% to 98%, the usual ones 71% to 92%. From ' + JACKKNIFE_BELOW + ' units the R method is used when every treated cohort has at least ' + JACKKNIFE_TREATED_BELOW + ' units.';
const FEWT_JK_NOTE = (c, G) => 'The smallest treated cohort (first treated at ' + c.g + ') has only ' + c.n + ' units: standard errors are the leave-one-unit-out jackknife (CV3) and intervals use t on at most ' + (G - 1) + ' degrees of freedom (fewer when a few units dominate, shown as df), so they are wider than R did 2.5.1 (influence-function SE, shown as seIf, and the normal). '
  + 'In simulation (20 to 2,000 units, 3 to 19 treated per cohort) these 95% intervals covered 95% to 98% and bands (4 or more treated, 5 above 200 units) 96% to 99.6%; the usual ones 74% to 93% and 30% to 91%.';
const BAND12_NOTE = 'Simultaneous bands from 12 units are built from jackknife scores on the t scale with the smallest df of the effects; in simulation they covered 93% to 99.6% (conservative where many units carry the effect).';
export function createDid({ dist, lm, glm } = {}) {
  if (!dist || typeof dist.normInv !== 'function') throw new Error('createDid needs the distributions adapter (loadDist)');
  const zOf = (alpha) => dist.normInv(1 - alpha / 2);
  // Interval and band limits; withheld (null) below 5 clusters (z null, or CC.withheld for bands).
  const lim = (est, z, se, sgn) => (z === null ? null : est + sgn * z * se);

  // ------------------------------------------------------------------ panel preparation
  function prepare(data, opts) {
    if (!data || ![data.id, data.t, data.y, data.g].every(Array.isArray)) return refuse('bad-input', 'Data need the columns id, t, y and g.');
    const N = data.id.length;
    if (N === 0 || data.t.length !== N || data.y.length !== N || data.g.length !== N) return refuse('bad-input', 'The columns id, t, y and g must have the same, non-zero length.');
    for (let i = 0; i < N; i++) {
      if (!isNum(data.y[i])) return refuse('missing-outcome', 'Row ' + (i + 1) + ': the outcome is missing or not a number. Unbalanced panels are not supported.');
      if (!isNum(data.t[i])) return refuse('bad-time', 'Row ' + (i + 1) + ': the period is not a number.');
      if (!isNum(data.g[i]) || data.g[i] < 0) return refuse('bad-group', 'Row ' + (i + 1) + ': the first treated period must be a number, 0 for never treated.');
    }
    const periods = [...new Set(data.t)].sort((a, b) => a - b);
    const T = periods.length;
    if (T < 2) return refuse('too-few-periods', 'At least two periods are needed.');
    const pIdx = new Map(periods.map((p, k) => [p, k]));
    const ids = [...new Set(data.id.map(String))].sort();
    const uIdx = new Map(ids.map((u, k) => [u, k]));
    const n = ids.length;
    const y = Array.from({ length: n }, () => new Array(T).fill(NaN));
    const G = new Array(n).fill(null);
    for (let i = 0; i < N; i++) {
      const u = uIdx.get(String(data.id[i])), k = pIdx.get(data.t[i]);
      if (!Number.isNaN(y[u][k])) return refuse('duplicate-row', 'Unit ' + data.id[i] + ' has two rows for period ' + data.t[i] + '.');
      y[u][k] = data.y[i];
      if (G[u] === null) G[u] = data.g[i];
      else if (G[u] !== data.g[i]) return refuse('group-varies', 'Unit ' + data.id[i] + ' has different first treated periods in different rows.');
    }
    // Sampling weights (data.w, one per row): positive, finite and the same in every row of a unit.
    let wt = null;
    if (data.w !== undefined && data.w !== null) {
      if (!Array.isArray(data.w) || data.w.length !== N) return refuse('bad-weights', 'Weights need one value per row.');
      wt = new Array(n).fill(NaN);
      for (let i = 0; i < N; i++) {
        const v = data.w[i], u = uIdx.get(String(data.id[i]));
        if (!(isNum(v) && v > 0)) return refuse('bad-weights', 'Row ' + (i + 1) + ': the weight must be a positive number.');
        if (Number.isNaN(wt[u])) wt[u] = v;
        else if (wt[u] !== v) return refuse('weights-vary', 'Unit ' + data.id[i] + ' has different weights in different rows: sampling weights are one per unit.');
      }
    }
    if (y.some((r) => r.some(Number.isNaN))) return refuse('unbalanced-panel', 'Every unit must appear in every period (balanced panel). Unbalanced panels are not supported.');
    const delta = opts.anticipation;
    const notes = [], dropped = [];
    const first = periods[0], last = periods[T - 1];
    // Units treated by the first period (less anticipation) have no pre-period: left out.
    const keep = [];
    for (let u = 0; u < n; u++) {
      if (G[u] > 0 && G[u] <= first + delta) dropped.push({ unit: ids[u], reason: 'treated-before-first-pre-period' });
      else keep.push(u);
    }
    if (dropped.length) notes.push(dropped.length + ' unit(s) first treated at or before the first period (less anticipation) were left out: no pre-period (cohort' + (new Set(dropped.map((d) => G[ids.indexOf(d.unit)])).size > 1 ? 's ' : ' ') + [...new Set(dropped.map((d) => G[ids.indexOf(d.unit)]))].join(', ') + '); the estimate covers the other cohorts only.');
    if (delta > 0) notes.push('Anticipation ' + delta + ' is assumed, the same for every cohort, and not tested: too small biases the estimates, too large loses pre-periods.');
    // Cohorts whose effects can only start after the last period (g - anticipation > last) are never
    // treated within the data; a cohort with last < g <= last + anticipation stays a cohort (anticipation
    // cells only, never a control), as R did 2.5.1.
    for (const u of keep) if (G[u] - delta > last) G[u] = 0;
    let usedPeriods = periods.slice();
    const gset = () => [...new Set(keep.map((u) => G[u]).filter((g) => g > 0))].sort((a, b) => a - b);
    if (!keep.some((u) => G[u] === 0)) {
      if (opts.controlGroup === 'nevertreated') return refuse('no-never-treated', 'No never-treated unit: use not-yet-treated controls.');
      const gs = gset();
      if (gs.length < 2) return refuse('no-comparison-units', 'There is no unit that stays untreated to compare with.');
      const gmax = gs[gs.length - 1];
      for (const u of keep) if (G[u] === gmax) G[u] = 0;
      usedPeriods = periods.filter((p) => p < gmax - delta);
      notes.push('No never-treated unit: cohort ' + gmax + ' serves as the control group, and periods from ' + (gmax - delta) + ' on are dropped (no untreated comparison left there).');
    }
    const groups = gset();
    if (!groups.length) return delta > 0 && dropped.length ? refuse('too-few-periods', 'No cohort has a period before its first treated period less the anticipation (' + delta + '): nothing can be estimated.') : refuse('no-treated', 'No unit is treated within the periods.');
    return { ids, periods: usedPeriods, allPeriods: periods, pIdx, y, G, keep, n, groups, notes, dropped, delta, wt };
  }

  // ------------------------------------------------------------------ the 2 x 2 estimators
  /** Difference in mean changes: treated minus controls, with the influence function (length ns). */
  function plain(dy, D, om) {
    const ns = dy.length;
    let nT = 0, nC = 0, sT = 0, sC = 0;
    for (let i = 0; i < ns; i++) if (D[i]) { nT += om[i]; sT += om[i] * dy[i]; } else { nC += om[i]; sC += om[i] * dy[i]; }
    const mT = sT / nT, mC = sC / nC, inf = new Array(ns);
    for (let i = 0; i < ns; i++) inf[i] = D[i] ? om[i] * (dy[i] - mT) * ns / nT : -om[i] * (dy[i] - mC) * ns / nC;
    return { att: mT - mC, inf };
  }

  /** Outcome-regression and doubly robust estimators with covariates (Sant'Anna and Zhao 2020). */
  function withCovariates(dy, D, X, method, om) {
    const ns = dy.length, p = X[0].length;
    const nT = D.reduce((s, d) => s + d, 0);
    if (!lm || (method === 'dr' && !glm)) return refuse('engine-missing', 'Covariates need the linear-model and GLM engines.');
    const cols = {}, names = X[0].map((_, j) => 'x' + (j + 1));
    for (let j = 0; j < p; j++) cols[names[j]] = X.map((r) => r[j]);
    // Outcome regression on the controls only.
    const ci = []; for (let i = 0; i < ns; i++) if (!D[i]) ci.push(i);
    const cd = {}; for (const nm of names) cd[nm] = ci.map((i) => cols[nm][i]); cd.dy = ci.map((i) => dy[i]); cd.w = ci.map((i) => om[i]);
    const of = lm.fit({ response: 'dy', terms: names, intercept: false, weights: 'w' }, cd);
    if (!of || of.aliased?.length || of.coefficients.some((b) => !isNum(b))) return refuse('collinear-covariates', 'The covariates are collinear among the comparison units.');
    const beta = of.coefficients;
    const mu0 = X.map((r) => r.reduce((s, v, j) => s + v * beta[j], 0));
    const Dn = D.map((d, i) => (d ? om[i] : 0));   // treatment indicator times the sampling weight
    const XpX = Array.from({ length: p }, () => new Array(p).fill(0));
    for (let i = 0; i < ns; i++) if (!D[i]) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) XpX[a][b] += om[i] * X[i][a] * X[i][b] / ns;
    const XpXinv = invert(XpX);
    if (!XpXinv) return refuse('collinear-covariates', 'The covariates are collinear among the comparison units.');
    const olsRep = X.map((r, i) => (D[i] ? new Array(p).fill(0) : matVec(XpXinv, r.map((v) => om[i] * v * (dy[i] - mu0[i])))));
    const colMean = (f) => { const m = new Array(p).fill(0); for (let i = 0; i < ns; i++) { const w = f(i); if (w !== 0) for (let j = 0; j < p; j++) m[j] += w * X[i][j] / ns; } return m; };
    const dot = (a, b) => a.reduce((s, v, j) => s + v * b[j], 0);
    const mean = (f) => { let s = 0; for (let i = 0; i < ns; i++) s += f(i); return s / ns; };
    const wT = mean((i) => Dn[i]);
    const M1 = colMean((i) => Dn[i]);
    if (method === 'reg') {
      const eT = mean((i) => Dn[i] * dy[i]) / wT, eC = mean((i) => Dn[i] * mu0[i]) / wT;
      const inf = new Array(ns);
      for (let i = 0; i < ns; i++) {
        const iT = (Dn[i] * dy[i] - Dn[i] * eT) / wT;
        const iC = (Dn[i] * mu0[i] - Dn[i] * eC + dot(olsRep[i], M1)) / wT;
        inf[i] = iT - iC;
      }
      return { att: eT - eC, inf, beta };
    }
    // Propensity score: logistic regression of D on the covariates.
    const gd = { ...cols, D: D.map(Number), w: om };
    const pf = glm.fit({ response: 'D', terms: names, intercept: false, family: 'binomial', link: 'logit', onSeparation: 'refuse', weights: 'w' }, gd);
    if (!pf || pf.ok === false) return refuse('propensity-failed', 'The propensity score could not be fitted (' + (pf?.reason ?? 'unknown') + '): the groups are separated by the covariates, or have too few units.');
    if (pf.aliased?.some((a) => a)) return refuse('collinear-covariates', 'The covariates are collinear.');
    const psRaw = X.map((r) => 1 / (1 + Math.exp(-r.reduce((s, v, j) => s + v * pf.coefficients[j], 0))));
    // Overlap (Callaway and Sant'Anna 2021, assumption 5): a fitted propensity of 0.999 or more means some treated
    // units have no comparable untreated unit; the did package 2.5.1 gives such a cell NA ("overlap condition
    // violated"). Here the cell is still estimated (scores capped at 1 - 1e-6, as before) but is marked: the cell
    // carries maxPropensity and weakOverlap, the fit warning 'weak-overlap' and weakOverlapCells.
    const maxPropensity = psRaw.reduce((t, q) => Math.max(t, q), 0);
    const ps = psRaw.map((q) => Math.min(q, 1 - 1e-6));
    const wC = ps.map((q, i) => (D[i] ? 0 : om[i] * q / (1 - q)));
    const Hps = Array.from({ length: p }, () => new Array(p).fill(0));
    for (let i = 0; i < ns; i++) { const v = om[i] * ps[i] * (1 - ps[i]); for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) Hps[a][b] += v * X[i][a] * X[i][b] / ns; }
    const Hinv = invert(Hps);
    if (!Hinv) return refuse('propensity-failed', 'The propensity score information matrix is singular.');
    const psRep = X.map((r, i) => matVec(Hinv, r.map((v) => om[i] * v * ((D[i] ? 1 : 0) - ps[i]))));
    const wCm = mean((i) => wC[i]);
    if (!(wCm > 0)) return refuse('no-overlap', 'No comparison unit has weight: the groups do not overlap.');
    const eT = mean((i) => Dn[i] * (dy[i] - mu0[i])) / wT;
    const eC = mean((i) => wC[i] * (dy[i] - mu0[i])) / wCm;
    const M2 = colMean((i) => wC[i] * (dy[i] - mu0[i] - eC));
    const M3 = colMean((i) => wC[i]);
    const inf = new Array(ns);
    for (let i = 0; i < ns; i++) {
      const iT = (Dn[i] * (dy[i] - mu0[i] - eT) - dot(olsRep[i], M1)) / wT;
      const iC = (wC[i] * (dy[i] - mu0[i] - eC) + dot(psRep[i], M2) - dot(olsRep[i], M3)) / wCm;
      inf[i] = iT - iC;
    }
    return { att: eT - eC, inf, beta, gamma: pf.coefficients, maxPropensity };
  }

  /** did-14: exact leave-one-unit-out pieces of one cell with covariates (fastLoo in leaveOneOut). drop(q, w) gives the
   * cell's estimate without unit q (sampling weight w), or null when only a refit is safe. Outcome regression: the
   * comparison-unit regression is downdated by Sherman-Morrison, beta' = beta - A^-1 x_q w_q r_q / (1 - w_q h_q),
   * A = sum_C w x x', h_q = x_q' A^-1 x_q, r_q = dy_q - x_q' beta (exact; refit when 1 - w_q h_q < 1e-3, near the
   * leverage at which the regression without q loses rank, or when the design without q is not clearly of full rank by
 * lm's rule: fullRank), and the treated sums lose q's terms. Doubly robust: the
   * same, and the propensity score is refitted by Newton's method on the logistic likelihood without q, started from
   * the full fit plus one step on the full Hessian downdated by q; iterated until the step is below 1e-9 of the
   * coefficients (the error after it is then at rounding, Newton converging quadratically), refit when it does not
   * converge in 50 steps or the Hessian is not positive definite (separation, lost rank: the refit then decides). */
  function covPiece(members, dy, D, X, om, res, method, nAll) {
    const m = members.length, p = X[0].length, dr = method === 'dr';
    const pos = new Int32Array(nAll).fill(-1), role = new Int8Array(nAll), Xf = new Float64Array(m * p), xb = new Float64Array(m);
    const beta = res.beta;
    let sT = 0, wT = 0, cT = 0;
    const MT = new Float64Array(p);
    for (let j = 0; j < m; j++) {
      const q = members[j][0];
      pos[q] = j; role[q] = D[j] ? 1 : 2;
      for (let a = 0; a < p; a++) { Xf[j * p + a] = X[j][a]; xb[j] += X[j][a] * beta[a]; }
      if (D[j]) { sT += om[j] * dy[j]; wT += om[j]; cT++; for (let a = 0; a < p; a++) MT[a] += om[j] * X[j][a]; }
    }
    // Gram matrices for the rank check without q: the comparison units weighted (lm), all members weighted and unweighted (glm).
    const GC = new Float64Array(p * p), GW = dr ? new Float64Array(p * p) : null, GU = dr ? new Float64Array(p * p) : null;
    for (let j = 0; j < m; j++) for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) {
      const xx = Xf[j * p + a] * Xf[j * p + b];
      if (!D[j]) GC[a * p + b] += om[j] * xx;
      if (dr) { GW[a * p + b] += om[j] * xx; GU[a * p + b] += xx; }
    }
    let MTb = 0; for (let a = 0; a < p; a++) MTb += MT[a] * beta[a];
    // A = Z'Z with Z the comparison rows times sqrt(w): from Z's Householder QR (R upper, A = R'R), A^-1 x = R^-1 R^-T x,
    // so the downdate's error grows with the condition number of Z, not of A (its square).
    const R = qrR(Xf, om, D, m, p), y = new Float64Array(p), cv = new Float64Array(p);
    if (R) forwardRT(R, MT, cv, p);
    const gamma = dr ? Float64Array.from(res.gamma) : null, pr = dr ? new Float64Array(m) : null, Hf = dr ? new Float64Array(p * p) : null;
    if (dr) for (let j = 0; j < m; j++) {
      let e = 0; for (let a = 0; a < p; a++) e += Xf[j * p + a] * gamma[a];
      pr[j] = 1 / (1 + Math.exp(-e));
      const s = om[j] * pr[j] * (1 - pr[j]);
      for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) Hf[a * p + b] += s * Xf[j * p + a] * Xf[j * p + b];
    }
    const u = new Float64Array(p), g = new Float64Array(p), H = new Float64Array(p * p), del = new Float64Array(p), gm = new Float64Array(p);
    const drop = (q, w) => {
      const j = pos[q];
      if (j < 0) return res.att;
      const o = j * p;
      let sT1 = sT, wT1 = wT, MTb1 = MTb, k = 0;
      if (D[j]) { sT1 -= w * dy[j]; wT1 -= w; MTb1 -= w * xb[j]; }
      else {
        if (!R) return null;
        for (let a = 0; a < p; a++) g[a] = Xf[o + a];
        forwardRT(R, g, y, p);
        let h = 0, vx = 0;
        for (let a = 0; a < p; a++) { h += y[a] * y[a]; vx += cv[a] * y[a]; }
        for (let a = p - 1; a >= 0; a--) { let t = y[a]; for (let b = a + 1; b < p; b++) t -= R[a * p + b] * u[b]; u[a] = t / R[a * p + a]; }
        const den = 1 - w * h;
        if (!(den > 1e-3) || !fullRank(GC, Xf, o, w, p)) return null;
        k = w * (dy[j] - xb[j]) / den;
        MTb1 -= k * vx;
      }
      const eT = (sT1 - MTb1) / wT1;
      if (!dr) return eT;
      if (!fullRank(GW, Xf, o, w, p) || !fullRank(GU, Xf, o, 1, p)) return null;
      // Propensity score without unit j: one step from the full fit on the downdated Hessian, then full Newton steps.
      const sj = w * pr[j] * (1 - pr[j]), rj = (D[j] ? 1 : 0) - pr[j];
      for (let a = 0; a < p; a++) { gm[a] = gamma[a]; g[a] = -w * Xf[o + a] * rj; for (let b = 0; b < p; b++) H[a * p + b] = Hf[a * p + b] - sj * Xf[o + a] * Xf[o + b]; }
      if (!cholSolve(H, g, del, p)) return null;
      for (let a = 0; a < p; a++) gm[a] += del[a];
      let ok = false;
      for (let it = 0; it < 50 && !ok; it++) {
        g.fill(0); H.fill(0);
        for (let i = 0; i < m; i++) {
          if (i === j) continue;
          const oi = i * p;
          let e = 0; for (let a = 0; a < p; a++) e += Xf[oi + a] * gm[a];
          const pi = 1 / (1 + Math.exp(-e)), s = om[i] * pi * (1 - pi), r = om[i] * ((D[i] ? 1 : 0) - pi);
          for (let a = 0; a < p; a++) { const xa = Xf[oi + a]; g[a] += r * xa; for (let b = a; b < p; b++) H[a * p + b] += s * xa * Xf[oi + b]; }
        }
        for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) H[a * p + b] = H[b * p + a];
        if (!cholSolve(H, g, del, p)) return null;
        let dm = 0, gmax = 0;
        for (let a = 0; a < p; a++) { gm[a] += del[a]; dm = Math.max(dm, Math.abs(del[a])); gmax = Math.max(gmax, Math.abs(gm[a])); }
        if (!Number.isFinite(dm)) return null;
        ok = dm <= 1e-9 * (1 + gmax);
      }
      if (!ok) return null;
      let num = 0, dW = 0;
      for (let i = 0; i < m; i++) {
        if (i === j || D[i]) continue;
        const oi = i * p;
        let e = 0, xu = 0; for (let a = 0; a < p; a++) { e += Xf[oi + a] * gm[a]; if (k !== 0) xu += Xf[oi + a] * u[a]; }
        const ps = Math.min(1 / (1 + Math.exp(-e)), 1 - 1e-6), wc = om[i] * ps / (1 - ps);
        num += wc * (dy[i] - xb[i] + k * xu); dW += wc;
      }
      return eT - num / dW;
    };
    return { role, cT, cC: m - cT, drop };
  }

  // ------------------------------------------------------------------ group-time effects
  function attGt(data, options = {}) {
    const opts = { controlGroup: 'notyettreated', estMethod: 'dr', basePeriod: 'varying', anticipation: 0, alpha: 0.05, ...options };
    if (!['notyettreated', 'nevertreated'].includes(opts.controlGroup)) return refuse('bad-option', 'controlGroup must be notyettreated or nevertreated.');
    if (!['dr', 'reg'].includes(opts.estMethod)) return refuse('bad-option', 'estMethod must be dr or reg.');
    if (!['varying', 'universal'].includes(opts.basePeriod)) return refuse('bad-option', 'basePeriod must be varying or universal.');
    if (!isNum(opts.anticipation) || opts.anticipation < 0) return refuse('bad-option', 'anticipation must be 0 or more.');
    if (!(opts.alpha > 0 && opts.alpha < 1)) return refuse('bad-option', 'alpha must be between 0 and 1.');
    const P = prepare(data, opts);
    if (P.ok === false) return P;
    const { periods, allPeriods, pIdx, y, G, keep, groups, delta } = P;
    const xnames = data.x ? Object.keys(data.x) : [];
    let xcol = null;
    if (xnames.length) {
      // Covariates read at the base period of each cell (units sorted as the panel is).
      const uIdx = new Map(P.ids.map((u, k) => [u, k]));
      xcol = xnames.map((nm) => {
        const arr = data.x[nm];
        const m = Array.from({ length: P.n }, () => new Array(allPeriods.length).fill(NaN));
        if (!Array.isArray(arr) || arr.length !== data.id.length) return null;
        for (let i = 0; i < arr.length; i++) m[uIdx.get(String(data.id[i]))][pIdx.get(data.t[i])] = arr[i];
        return m;
      });
      if (xcol.some((m) => m === null || m.some((r) => r.some((v) => !isNum(v))))) return refuse('bad-covariate', 'Every covariate needs one finite number per row.');
    }
    const nAll = keep.length;
    // Sampling weights, normalised to mean 1 over the units kept (1 each without weights).
    let om = keep.map(() => 1);
    if (P.wt) { const raw = keep.map((u) => P.wt[u]), m = raw.reduce((s, v) => s + v, 0) / nAll; om = raw.map((v) => v / m); }
    const cells = [], refusedCells = [], infCols = [], looCells = [];
    const idxAll = (u) => allPeriods.indexOf(u);
    for (const g of groups) {
      const pre = periods.filter((q) => q + delta < g);
      const pret = pre.length ? pre[pre.length - 1] : null;
      for (let k = 0; k < periods.length; k++) {
        const t = periods[k];
        const isPre = t < g;
        let base;
        if (opts.basePeriod === 'universal') base = pret; else base = isPre ? (k > 0 ? periods[k - 1] : null) : pret;
        if (base === null) continue; // the first period has no earlier period to compare with
        if (opts.basePeriod === 'universal' && t === base) continue; // zero by construction
        if (base === t) continue;
        const ceil = Math.max(t, base) + delta;
        const members = [];
        let nT = 0, nC = 0;
        for (let q = 0; q < nAll; q++) {
          const u = keep[q], gu = G[u];
          let role = 0;
          if (gu === g) role = 1;
          else if (gu === 0 || (opts.controlGroup === 'notyettreated' && gu > ceil)) role = 2;
          if (role) { members.push([q, u, role === 1]); if (role === 1) nT++; else nC++; }
        }
        if (nT === 0 || nC === 0) { refusedCells.push({ g, t, reason: nC === 0 ? 'no-comparison-units' : 'no-treated' }); continue; }
        const iT = idxAll(t), iB = idxAll(base);
        const dy = members.map(([, u]) => y[u][iT] - y[u][iB]);
        const D = members.map((m) => m[2]);
        let res, X = null;
        const omc = members.map(([q]) => om[q]);
        if (!xnames.length) res = plain(dy, D, omc);
        else {
          X = members.map(([, u]) => [1, ...xcol.map((m) => m[u][iB])]);
          res = withCovariates(dy, D, X, opts.estMethod, omc);
          if (res.ok === false) { refusedCells.push({ g, t, reason: res.reason, message: res.message }); continue; }
        }
        if (xnames.length) looCells.push(covPiece(members, dy, D, X, omc, res, opts.estMethod, nAll));
        else {
          // did-13: the pieces of the plain 2 x 2 estimator for the exact fast jackknife (fastLoo below).
          const role = new Int8Array(nAll), dyAll = new Float64Array(nAll);
          let sT = 0, wT = 0, sC = 0, wC = 0;
          for (let j = 0; j < members.length; j++) {
            const q = members[j][0], w = omc[j];
            role[q] = D[j] ? 1 : 2; dyAll[q] = dy[j];
            if (D[j]) { sT += w * dy[j]; wT += w; } else { sC += w * dy[j]; wC += w; }
          }
          const P2 = { role, dy: dyAll, mT: sT / wT, wT, mC: sC / wC, wC, cT: nT, cC: nC };
          P2.drop = (q, w) => {
            const r = P2.role[q];
            const mT = r === 1 ? P2.mT - w * (P2.dy[q] - P2.mT) / (P2.wT - w) : P2.mT;
            const mC = r === 2 ? P2.mC - w * (P2.dy[q] - P2.mC) / (P2.wC - w) : P2.mC;
            return mT - mC;
          };
          looCells.push(P2);
        }
        const full = new Float64Array(nAll);
        const scale = nAll / members.length;
        for (let j = 0; j < members.length; j++) full[members[j][0]] = res.inf[j] * scale;
        let ss = 0; for (let q = 0; q < nAll; q++) ss += full[q] * full[q];
        cells.push({ g, t, e: t - g, base, att: res.att, se: Math.sqrt(ss) / nAll, nTreated: nT, nControl: nC, ...(res.maxPropensity >= PS_OVERLAP_MAX ? { maxPropensity: res.maxPropensity, weakOverlap: true } : {}) });
        infCols.push(full);
      }
    }
    if (!cells.length) return { ...refuse('no-cells', 'No group-time effect could be estimated' + (refusedCells[0] ? ' (' + refusedCells[0].reason + ').' : '.')), refusedCells };
    if (delta >= 2 && opts.basePeriod === 'varying') P.notes.push('With a varying base and anticipation ' + delta + ', cells between g - ' + delta + ' and g are one-period changes (base t - 1, itself within the anticipation window), not placebo checks; use base universal to see them against the last period before g - ' + delta + '.');
    const out = { ok: true, options: opts, units: nAll, periods, groups, cells, refusedCells, dropped: P.dropped, notes: P.notes,
      weighted: !!P.wt, ...(cells.some((c) => c.weakOverlap) ? { warning: 'weak-overlap', overlapWarning: 'weak-overlap', weakOverlapCells: cells.filter((c) => c.weakOverlap).map((c) => ({ g: c.g, t: c.t, maxPropensity: c.maxPropensity })) } : {}),
      groupShare: Object.fromEntries(groups.map((g) => [g, keep.reduce((s, u, q) => s + (G[u] === g ? om[q] : 0), 0) / nAll])) };
    Object.defineProperty(out, 'inf', { value: infCols, enumerable: false });
    Object.defineProperty(out, 'unitGroup', { value: keep.map((u) => G[u]), enumerable: false });
    Object.defineProperty(out, 'unitWeight', { value: om, enumerable: false });
    const copy = (v) => (Array.isArray(v) ? v.slice() : v);   // a copy, so later edits to the caller's arrays cannot change the jackknife
    const src = { id: copy(data.id), t: copy(data.t), y: copy(data.y), g: copy(data.g), w: copy(data.w), x: data.x ? Object.fromEntries(Object.entries(data.x).map(([k, v]) => [k, copy(v)])) : undefined };
    Object.defineProperty(out, 'source', { value: { data: src, options: { ...options } }, enumerable: false });   // for the jackknife (did-10)
    Object.defineProperty(out, 'unitIds', { value: keep.map((u) => P.ids[u]), enumerable: false });
    Object.defineProperty(out, 'looCells', { value: looCells, enumerable: false });   // did-13 fast jackknife (did-14: with covariates too)
    return out;
  }

  // ------------------------------------------------------------------ aggregation
  /** One aggregate: weights on cells whose group is groups[k]; returns { att, inf } (inf over units). */
  function weighted(fit, cellIdx, vals, infs, groupOf) {
    // vals/infs/groupOf indexed like cellIdx; weights p_g / sum p_g over the listed cells.
    const n = fit.units, share = fit.groupShare;
    const pk = groupOf.map((g) => share[g]);
    const sp = pk.reduce((s, v) => s + v, 0);
    const w = pk.map((v) => v / sp);
    let att = 0; for (let k = 0; k < vals.length; k++) att += w[k] * vals[k];
    if (fit.light) return { att, inf: null };
    const inf = new Float64Array(n);
    // Influence of the estimated weights: unit i's group indicator minus the share.
    const om = fit.unitWeight;   // sampling weights (mean 1; all 1 without weights)
    const ind = (i, k) => (fit.unitGroup[i] === groupOf[k] ? om[i] : 0);
    for (let i = 0; i < n; i++) {
      let v = 0, sumDev = 0;
      for (let k = 0; k < vals.length; k++) { v += w[k] * infs[k][i]; sumDev += ind(i, k) - pk[k]; }
      for (let k = 0; k < vals.length; k++) {
        const wif = (ind(i, k) - pk[k]) / sp - sumDev * pk[k] / (sp * sp);
        v += wif * vals[k];
      }
      inf[i] = v;
    }
    return { att, inf };
  }
  const seOf = (inf) => { let s = 0; for (let i = 0; i < inf.length; i++) s += inf[i] * inf[i]; return Math.sqrt(s) / inf.length; };
  const meanOf = (items) => {
    let att = 0;
    if (!items[0].inf) { for (const it of items) att += it.att / items.length; return { att, inf: null }; }
    const n = items[0].inf.length, inf = new Float64Array(n);
    for (const it of items) { att += it.att / items.length; for (let i = 0; i < n; i++) inf[i] += it.inf[i] / items.length; }
    return { att, inf };
  };

  /** Multiplier bootstrap of unit-level influence functions: sup-t critical value and bootstrap sigma. */
  function bootOptions({ draws, weights } = {}, alpha = 0.05) {
    if (!['rademacher', 'mammen', 'webb'].includes(weights ?? 'rademacher')) return refuse('bad-option', 'weights must be rademacher, mammen or webb.');
    if (!(alpha > 0 && alpha < 1)) return refuse('bad-option', 'alpha must be between 0 and 1.');
    if (draws != null && (!Number.isInteger(draws) || draws < 99)) return refuse('bad-option', 'draws must be a whole number of at least 99.');
    return null;
  }
  function bootstrap(infs, { draws: askedDraws, seed = 1, alpha = 0.05, weights: asked, sigma: givenSigma = null } = {}) {
    const weights = asked ?? 'rademacher';
    if (!['rademacher', 'mammen', 'webb'].includes(weights)) return refuse('bad-option', 'weights must be rademacher, mammen or webb.');
    if (!(alpha > 0 && alpha < 1)) return refuse('bad-option', 'alpha must be between 0 and 1.');
    const K = infs.length, n = infs[0].length;
    // TA-G9-10: at 12 or 13 units the 2^n Rademacher sign vectors are enumerated (exact, no Monte Carlo error) unless
    // draws are given; only equal-probability weights are enumerated (quantile7 counts every draw once).
    const enumerate = askedDraws == null && weights === 'rademacher' && n >= 12 && n <= 13;
    const draws = enumerate ? 2 ** n : askedDraws ?? 9999;
    if (!Number.isInteger(draws) || draws < 99) return refuse('bad-option', 'draws must be a whole number of at least 99.');
    const rng = createRng(seed);
    const s5 = Math.sqrt(5), pLow = (s5 + 1) / (2 * s5), a = (1 - s5) / 2, b = (1 + s5) / 2; // Mammen: a w.p. pLow, b otherwise
    const store = Array.from({ length: K }, () => new Float64Array(draws));
    const W = new Float64Array(n);
    for (let d = 0; d < draws; d++) {
      if (weights === 'mammen') for (let i = 0; i < n; i++) W[i] = rng.uniform() < pLow ? a : b;
      else if (weights === 'webb') for (let i = 0; i < n; i++) W[i] = WEBB[rng.below(6)]; // as wildcluster.mjs
      else if (enumerate) for (let i = 0; i < n; i++) W[i] = (d >>> i) & 1 ? 1 : -1;
      else for (let i = 0; i < n; i++) W[i] = rng.nextU32() >>> 31 ? 1 : -1;
      for (let k = 0; k < K; k++) { let s = 0; const f = infs[k]; for (let i = 0; i < n; i++) s += W[i] * f[i]; store[k][d] = s / n; }
    }
    const q25 = dist.normInv(0.75), sigma = new Array(K);
    for (let k = 0; k < K; k++) {
      if (givenSigma) { sigma[k] = givenSigma[k]; continue; }   // did-10: the jackknife SE scales the jackknife-score band
      const s = Float64Array.from(store[k]).sort();
      sigma[k] = (quantile7(s, 0.75) - quantile7(s, 0.25)) / (2 * q25);
    }
    const maxes = new Float64Array(draws);
    // an estimate with no spread is left out; "no spread" is judged against the largest spread, not against 1 (in
    // absolute terms every estimate of a y recorded in small units was left out and the band was NaN)
    let sigmaMax = 0; for (let k = 0; k < K; k++) if (sigma[k] > sigmaMax) sigmaMax = sigma[k];
    for (let d = 0; d < draws; d++) {
      let m = -Infinity;
      for (let k = 0; k < K; k++) if (sigma[k] > Math.sqrt(Number.EPSILON) * sigmaMax) m = Math.max(m, Math.abs(store[k][d]) / sigma[k]);
      maxes[d] = m;
    }
    const crit = quantile7(Float64Array.from(maxes).sort(), 1 - alpha);
    return { crit: Number.isFinite(crit) ? crit : NaN, sigma, draws, seed: enumerate ? null : seed, weights, enumerate };
  }

  // ------------------------------------------------------------------ small-sample inference (did-10)
  // did-11 (few treated units, smallest estimated treated cohort c): c < 3 withholds intervals and bands at any size
  // ('few-treated-units'); c < 20 uses the jackknife below at any size up to 200 units, above which it withholds; bands need c >= 4
  // ('band-few-treated-units'). smallSample: 'jackknife' forces the jackknife at any size from 5 units.
  // At 5 to 19 units (JACKKNIFE_BELOW) every Callaway-Sant'Anna SE is the leave-one-unit-out jackknife (CV3, centred
  // at the mean of the leave-one-out estimates): se^2 = (G-1)/G sum_i (theta_-i - mean)^2, refitting attGt without
  // unit i with the same options (weights renormalised over the units left, as the estimator does). Intervals use
  // t on df = min(G - 1, effective clusters), effective clusters = (sum J^2)^2 / sum J^4 (Satterthwaite with each J_i^2 one
// degree of freedom; guards designs with few treated units, did-10 review A). A leave-one-out fit that fails or does not give exactly the same group-time cells (a one-unit cohort, a
  // lost comparison group, collinear covariates) withholds intervals and bands ('jackknife-undefined'). Bands: withheld
  // below 12 units ('band-few-units'); at 12 to 19 the multiplier bootstrap runs on jackknife scores
  // J_i = sqrt(G(G-1)) (theta_-i - mean) (so sqrt(sum J^2)/G is the CV3 SE), sigma = the CV3 SE, and the sup-t value c
  // is mapped to the t scale, crit = t quantile at Phi(c) on the smallest df of the band's items. Option smallSample: false gives R did 2.5.1's method at any size. Evidence and both reviews: NOTES.md, QUESTIONS.md did-10.
  function smallSample(fit, estimates, keys, wantBoot, opt) {
    const G = fit.units;
    if (opt.smallSample === false || G < MIN_CLUSTERS_FOR_P || !fit.source) return { jk: false };
    const c = smallestCohort(fit), force = opt.smallSample === 'jackknife';
    if (c.n < FEW_TREATED_BELOW) return { jk: false, few: { ...c, why: 'below' } };
    const k = smallestComparison(fit);
    if (k.n < FEW_COMPARISON_BELOW) return { jk: false, fewC: { ...k, why: 'below' } };
    const fewT = c.n < JACKKNIFE_TREATED_BELOW, fewC = k.n < JACKKNIFE_COMPARISON_BELOW;
    if (!force && G >= JACKKNIFE_BELOW && !fewT && !fewC) return { jk: false };
    if (!force && G > maxUnitsFor(fit)) return fewT ? { jk: false, few: { ...c, why: 'ceiling', max: maxUnitsFor(fit) } } : { jk: false, fewC: { ...k, why: 'ceiling', max: maxUnitsFor(fit) } };
    const L = leaveOneOut(fit, estimates, keys);
    if (L.failed) return { jk: true, failed: L.failed };
    const loo = L.loo;
    const f = Math.sqrt(G * (G - 1));
    const scores = keys.map((_, k) => { const mean = loo.reduce((s, v) => s + v[k], 0) / G; return Float64Array.from(loo, (v) => f * (v[k] - mean)); });
    // Effective clusters (Satterthwaite with each J_i^2 taken as one degree of freedom): (sum J^2)^2 / sum J^4.
    const dfEff = scores.map((J) => { let a = 0, b = 0; for (const v of J) { a += v * v; b += v ** 4; } return b > 0 ? a * a / b : G; });
    return { jk: true, scores, se: scores.map(seOf), dfEff, df: dfEff.map((d) => Math.min(G - 1, d)), bands: wantBoot && G >= FEW_CLUSTERS_BELOW && c.n >= Math.max(BAND_TREATED_BELOW, bandFloor(G)) && k.n >= Math.max(BAND_COMPARISON_BELOW, bandFloor(G)), cohort: c, comparison: k, fewT, fewCmp: fewC };
  }
  /** Unit ceiling of the default jackknife (did-14): doubly robust with covariates 2,000 (quadratic time), otherwise 50,000. */
  const maxUnitsFor = (fit) => (fit.source?.data.x && Object.keys(fit.source.data.x).length && fit.options.estMethod === 'dr' ? JACKKNIFE_DR_MAX_UNITS : JACKKNIFE_FAST_MAX_UNITS);
  /** Leave-one-unit-out estimates, one row per unit (fit.unitIds order): { loo } or { failed: { unit, reason } }.
   * did-13: without covariates each cell is a difference of two weighted means, so leaving unit q out downdates the mean
   * of its arm, m' = m - w_q (dy_q - m) / (W - w_q), and the cohort shares are (S_g - w_q [q in g]) / (W - w_q) (sampling
   * weights renormalise over the units left, as attGt does; the 2 x 2 means are scale-free). A unit whose removal would
   * change the panel's structure (the last unit of a cohort, of the never-treated units or of a cell's arm) is refitted
   * (defensive: the gates in smallSample withhold such panels first, since a cohort or comparison group is then under 3),
   * so the result equals the refit jackknife (checked to 1e-10 in test/fast-jackknife.test.mjs). With covariates every
   * unit is refitted (attGt without the unit, same options). */
  function leaveOneOut(fit, estimates, keys) {
    const { data, options } = fit.source, cellKeys = fit.cells.map((c) => c.g + ':' + c.t).join(',');
    const refit = (id) => {
      const sub = attGt(dropUnit(data, id), options);
      const why = sub.ok === false ? sub.reason : sub.cells.map((c) => c.g + ':' + c.t).join(',') !== cellKeys ? 'cells-change' : null;
      return why ? { why } : { m: estimates(sub) };
    };
    const LC = fit.looCells, G = fit.units, ug = fit.unitGroup, om = fit.unitWeight;
    let count = null, S = null, W = 0;
    if (LC) {
      count = new Map(); S = new Map();
      for (let q = 0; q < G; q++) { count.set(ug[q], (count.get(ug[q]) ?? 0) + 1); S.set(ug[q], (S.get(ug[q]) ?? 0) + om[q]); W += om[q]; }
    }
    const loo = [];
    for (let q = 0; q < G; q++) {
      const id = fit.unitIds[q];
      let r;
      if (!LC || count.get(ug[q]) === 1 || LC.some((p) => (p.role[q] === 1 && p.cT === 1) || (p.role[q] === 2 && p.cC === 1))) r = refit(id);
      else {
        const w = om[q], atts = LC.map((p) => p.drop(q, w));
        if (atts.some((a) => a === null)) r = refit(id);
        else {
          const cells = fit.cells.map((c, i) => ({ g: c.g, t: c.t, e: c.e, att: atts[i] }));
          const groupShare = Object.fromEntries(fit.groups.map((g) => [g, (S.get(g) - (ug[q] === g ? w : 0)) / (W - w)]));
          r = { m: estimates({ light: true, cells, groups: fit.groups, units: G - 1, groupShare }) };
        }
      }
      const m = r.m;
      if (r.why || !m || keys.some((k) => !Number.isFinite(m.get(k)))) return { failed: { unit: id, reason: r.why ?? 'aggregate-changes' } };
      loo.push(keys.map((k) => m.get(k)));
    }
    return { loo };
  }
  /** The smallest estimated treated cohort: { g, n } (units kept in it). */
  function smallestCohort(fit) {
    let best = { g: null, n: Infinity };
    for (const g of fit.groups) { const n = fit.unitGroup.filter((v) => v === g).length; if (n < best.n) best = { g, n }; }
    return best;
  }
  /** The smallest comparison group over the estimated cells: { g, t, n } (did-12). */
  function smallestComparison(fit) {
    let best = { g: null, t: null, n: Infinity };
    for (const c of fit.cells) if (c.nControl < best.n) best = { g: c.g, t: c.t, n: c.nControl };
    return best;
  }
  function dropUnit(data, id) {
    const keepRow = data.id.map((v) => String(v) !== id), pick = (a) => a.filter((_, i) => keepRow[i]);
    const out = { id: pick(data.id), t: pick(data.t), y: pick(data.y), g: pick(data.g) };
    if (data.w !== undefined && data.w !== null) out.w = Array.isArray(data.w) ? pick(data.w) : data.w;
    if (data.x) out.x = Object.fromEntries(Object.entries(data.x).map(([k, a]) => [k, Array.isArray(a) ? pick(a) : a]));
    return out;
  }
  /** Critical values, inference status and notes for one aggregate or groupTime call. */
  function inferenceFor(fit, alpha, SS, wantBoot) {
    const G = fit.units, CC = clusterCheck(G, wantBoot);
    if (SS.few) return { critOf: () => null, bands: false, warning: 'few-treated-units',
      inference: { ok: false, reason: 'few-treated-units', clusters: G, cohort: SS.few.g, treated: SS.few.n, minimum: SS.few.why === 'below' ? FEW_TREATED_BELOW : JACKKNIFE_TREATED_BELOW, ...(SS.few.why === 'ceiling' ? { maxUnits: SS.few.max } : {}) },
      bandInference: wantBoot ? { ok: false, reason: 'few-treated-units', clusters: G } : null, notes: [FEW_TREATED_NOTE(SS.few, G, SS.few.why, SS.few.max)] };
    if (SS.fewC) return { critOf: () => null, bands: false, warning: 'few-comparison-units',
      inference: { ok: false, reason: 'few-comparison-units', clusters: G, cell: { g: SS.fewC.g, t: SS.fewC.t }, comparison: SS.fewC.n, minimum: SS.fewC.why === 'below' ? FEW_COMPARISON_BELOW : JACKKNIFE_COMPARISON_BELOW, ...(SS.fewC.why === 'ceiling' ? { maxUnits: SS.fewC.max } : {}) },
      bandInference: wantBoot ? { ok: false, reason: 'few-comparison-units', clusters: G } : null, notes: [FEW_COMPARISON_NOTE(SS.fewC, G, SS.fewC.why, SS.fewC.max)] };
    if (!SS.jk) return { critOf: () => (CC.withheld ? null : zOf(alpha)), bands: wantBoot && !CC.withheld, inference: CC.inference, warning: CC.warning, notes: CC.note ? [CC.note] : [],
      bandInference: wantBoot && CC.withheld ? { ok: false, reason: 'fewer-than-5-clusters', clusters: G, minimum: MIN_CLUSTERS_FOR_P } : null };
    if (SS.failed) return { critOf: () => null, bands: false, warning: CC.warning,
      inference: { ok: false, reason: 'jackknife-undefined', clusters: G, unit: SS.failed.unit, detail: SS.failed.reason },
      bandInference: wantBoot ? { ok: false, reason: 'jackknife-undefined', clusters: G } : null,
      notes: ['Only ' + G + ' units: the small-sample standard errors (leave-one-unit-out jackknife) cannot be computed, because leaving out unit ' + SS.failed.unit + ' changes the estimable effects (' + SS.failed.reason + '; for example a cohort of one unit). Estimates and the usual standard errors are shown; intervals and bands are withheld.'] };
    const notes = [G < JACKKNIFE_BELOW ? JK_NOTE(G) : SS.fewT ? FEWT_JK_NOTE(SS.cohort, G) : SS.fewCmp ? FEWC_JK_NOTE(SS.comparison, G) : 'Standard errors are the leave-one-unit-out jackknife (CV3) with t intervals, as requested (smallSample: \'jackknife\').'];
    const fewBand = wantBoot && G >= FEW_CLUSTERS_BELOW && SS.cohort.n < Math.max(BAND_TREATED_BELOW, bandFloor(G));
    const fewBandC = wantBoot && G >= FEW_CLUSTERS_BELOW && !fewBand && SS.comparison.n < Math.max(BAND_COMPARISON_BELOW, bandFloor(G));
    if (fewBand && SS.cohort.n >= BAND_TREATED_BELOW) notes.push(BAND_LARGE_NOTE('treated cohort', SS.cohort.n));
    else if (fewBandC && SS.comparison.n >= BAND_COMPARISON_BELOW) notes.push(BAND_LARGE_NOTE('comparison group', SS.comparison.n));
    else if (fewBandC) notes.push('Simultaneous bands are withheld: the smallest comparison group has ' + SS.comparison.n + ' units, and with fewer than ' + BAND_COMPARISON_BELOW + ' the jackknife bands lost coverage as the panel grew (99% at 20 units, 92% at 200, in simulation).' + (G > BAND_LARGE_ABOVE ? ' Above ' + BAND_LARGE_ABOVE + ' units bands need ' + BAND_LARGE_BELOW + '.' : ''));
    else if (fewBand) notes.push('Simultaneous bands are withheld: the smallest treated cohort has ' + SS.cohort.n + ' units, and with fewer than ' + BAND_TREATED_BELOW + ' the jackknife bands lost coverage as the panel grew (98% at 20 units, 84% at 200, in simulation); the intervals above held 95% to 96%.' + (G > BAND_LARGE_ABOVE ? ' Above ' + BAND_LARGE_ABOVE + ' units bands need ' + BAND_LARGE_BELOW + '.' : ''));
    else if (wantBoot && !SS.bands) notes.push('Simultaneous bands are withheld below ' + FEW_CLUSTERS_BELOW + ' units: too few units for a reliable simultaneous band (in simulation no band method held near 95% coverage at 5 to 11 units; NOTES.md, did-9 and did-10).');
    if (SS.bands) notes.push(BAND12_NOTE);
    return { critOf: (k) => dist.tInv(1 - alpha / 2, SS.df[k]), bands: SS.bands, warning: CC.warning, inference: { ...CC.inference, method: 'jackknife-t' }, notes,
      bandInference: wantBoot && !SS.bands ? (fewBand ? { ok: false, reason: 'band-few-treated-units', clusters: G, treated: SS.cohort.n, minimum: Math.max(BAND_TREATED_BELOW, bandFloor(G)) } : fewBandC ? { ok: false, reason: 'band-few-comparison-units', clusters: G, comparison: SS.comparison.n, minimum: Math.max(BAND_COMPARISON_BELOW, bandFloor(G)) } : { ok: false, reason: 'band-few-units', clusters: G, minimum: FEW_CLUSTERS_BELOW }) : null };
  }
  /** Map a normal-scale sup-t critical value to the t scale (df = the smallest df of the band's items) at the same marginal level. */
  const tBand = (boot, df) => ({ ...boot, critNormal: boot.crit, df, crit: Number.isFinite(boot.crit) ? dist.tInv(1 - dist.normSf(boot.crit), df) : NaN, scale: 'jackknife-t' });
  const bandInfo = (boot) => ({ crit: boot.crit, draws: boot.draws, seed: boot.seed, weights: boot.weights, enumerate: boot.enumerate, ...(boot.scale ? { critNormal: boot.critNormal, df: boot.df, scale: boot.scale } : {}) });

  /** Point estimates and influence functions of one aggregate (no inference). */
  function aggCore(fit, type, options) {
    const light = !!fit.light;   // did-13: a leave-one-out fit with point estimates only (no influence functions)
    const cells = fit.cells.map((c, i) => (light ? c : { ...c, inf: fit.inf[i] }));
    let items = [], overall;
    const cellItem = (cs, key, extra = {}) => {
      const r = weighted(fit, null, cs.map((c) => c.att), cs.map((c) => c.inf), cs.map((c) => c.g));
      return { key, ...extra, att: r.att, inf: r.inf, cells: cs.length };
    };
    if (type === 'simple') {
      const post = cells.filter((c) => c.t >= c.g);
      if (!post.length) return refuse('no-post-cells', 'No post-treatment effect could be estimated.');
      const r = weighted(fit, null, post.map((c) => c.att), post.map((c) => c.inf), post.map((c) => c.g));
      overall = { att: r.att, inf: r.inf };
    } else if (type === 'group') {
      for (const g of fit.groups) {
        const post = cells.filter((c) => c.g === g && c.t >= c.g);
        if (!post.length) continue;
        const inf = light ? null : new Float64Array(fit.units);
        if (!light) for (const c of post) for (let i = 0; i < fit.units; i++) inf[i] += c.inf[i] / post.length;
        items.push({ key: g, g, att: post.reduce((s, c) => s + c.att, 0) / post.length, inf, cells: post.length });
      }
      if (!items.length) return refuse('no-post-cells', 'No post-treatment effect could be estimated.');
      const r = weighted(fit, null, items.map((it) => it.att), items.map((it) => it.inf), items.map((it) => it.g));
      overall = { att: r.att, inf: r.inf };
    } else if (type === 'dynamic') {
      const es = [...new Set(cells.map((c) => c.e))].sort((a, b) => a - b).filter((e) => (options.minE === undefined || e >= options.minE) && (options.maxE === undefined || e <= options.maxE));
      for (const e of es) items.push(cellItem(cells.filter((c) => c.e === e), e, { e }));
      const post = items.filter((it) => it.e >= 0);
      if (!post.length) return refuse('no-post-cells', 'No post-treatment effect could be estimated.');
      overall = meanOf(post);
    } else if (type === 'calendar') {
      const ts = [...new Set(cells.filter((c) => c.t >= c.g).map((c) => c.t))].sort((a, b) => a - b);
      for (const t of ts) items.push(cellItem(cells.filter((c) => c.t === t && c.g <= t), t, { t }));
      if (!items.length) return refuse('no-post-cells', 'No post-treatment effect could be estimated.');
      overall = meanOf(items);
    } else return refuse('bad-option', 'type must be simple, group, dynamic or calendar.');
    return { items, overall };
  }

  // The weak-overlap mark of attGt goes with every number made from its cells: overlapWarning and weakOverlapCells on
  // each aggregate and on groupTime (with or without a band), warning 'weak-overlap' unless a cluster warning already
  // holds that field, and weakOverlap on each item or cell that uses a marked cell.
  const overlapMark = (fit, warning) => (fit.weakOverlapCells ? { warning: warning ?? 'weak-overlap', overlapWarning: 'weak-overlap', weakOverlapCells: fit.weakOverlapCells } : {});
  const usesWeak = (fit, type, it) => !!fit.weakOverlapCells && fit.cells.some((c) => c.weakOverlap && (type === 'dynamic' ? c.e === it.e : c.t >= c.g && (type === 'group' ? c.g === it.g : c.t === (it.t ?? it.key))));
  function aggregate(fit, type, options = {}) {
    if (!fit || fit.ok === false) return refuse('bad-input', 'Give the result of attGt.');
    const alpha = options.alpha ?? fit.options.alpha;
    if (!(alpha > 0 && alpha < 1)) return refuse('bad-option', 'alpha must be between 0 and 1.');
    const core = aggCore(fit, type, options);
    if (core.ok === false) return core;
    const { items, overall } = core;
    const wantBoot = options.bootstrap !== false;
    const SS = smallSample(fit, (f) => {
      const c = aggCore(f.light ? f : { ...f, light: true }, type, options);   // point estimates only
      if (c.ok === false) return null;
      const m = new Map(c.items.map((it) => [String(it.key), it.att])); m.set('overall', c.overall.att); return m;
    }, ['overall', ...items.map((it) => String(it.key))], wantBoot, options);
    const I = inferenceFor(fit, alpha, SS, wantBoot), JK = SS.jk && !SS.failed;
    const se0 = seOf(overall.inf), seO = JK ? SS.se[0] : se0;
    const out = { ok: true, type, alpha, overall: { att: overall.att, se: seO, ...(JK ? { seIf: se0 } : {}) }, inference: I.inference, warning: I.warning, notes: I.notes, ...overlapMark(fit, I.warning) };
    if (JK) out.overall.df = SS.df[0];
    out.overall.lower = lim(out.overall.att, I.critOf(0), seO, -1); out.overall.upper = lim(out.overall.att, I.critOf(0), seO, 1);
    if (items.length) {
      let boot = null;
      if (I.bands) {
        boot = bootstrap(SS.jk ? SS.scores.slice(1) : items.map((it) => it.inf), { draws: options.draws, seed: options.seed, alpha, weights: options.weights, sigma: SS.jk ? SS.se.slice(1) : null });
        if (boot.ok === false) return boot;
        if (SS.jk) boot = tBand(boot, Math.min(...SS.df.slice(1)));
      } else if (wantBoot) { const chk = bootOptions(options, alpha); if (chk) return chk; }
      out.items = items.map((it, k) => {
        const s0 = seOf(it.inf), se = JK ? SS.se[k + 1] : s0, o = { key: it.key, att: it.att, se, lower: lim(it.att, I.critOf(k + 1), se, -1), upper: lim(it.att, I.critOf(k + 1), se, 1), cells: it.cells };
        if (JK) { o.seIf = s0; o.df = SS.df[k + 1]; }
        if (it.e !== undefined) o.e = it.e; if (it.t !== undefined) o.t = it.t; if (it.g !== undefined) o.g = it.g;
        if (boot) { o.seBoot = boot.sigma[k]; o.bandLower = it.att - boot.crit * boot.sigma[k]; o.bandUpper = it.att + boot.crit * boot.sigma[k]; }
        else if (wantBoot) { o.bandLower = null; o.bandUpper = null; }
        if (usesWeak(fit, type, it)) o.weakOverlap = true;
        return o;
      });
      if (boot) out.band = bandInfo(boot);
      if (boot && boot.weights === 'webb') out.notes = [...out.notes, WEBB_NOTE];
    }
    if (I.bandInference) out.bandInference = I.bandInference;
    return out;
  }

  /** Pointwise and simultaneous results for the group-time cells themselves. */
  function groupTime(fit, options = {}) {
    if (!fit || fit.ok === false) return refuse('bad-input', 'Give the result of attGt.');
    const alpha = options.alpha ?? fit.options.alpha;
    if (!(alpha > 0 && alpha < 1)) return refuse('bad-option', 'alpha must be between 0 and 1.');
    const wantBoot = options.bootstrap !== false, keys = fit.cells.map((c) => c.g + ':' + c.t);
    const SS = smallSample(fit, (f) => new Map(f.cells.map((c) => [c.g + ':' + c.t, c.att])), keys, wantBoot, options);
    const I = inferenceFor(fit, alpha, SS, wantBoot);
    let boot = null;
    if (I.bands) {
      boot = bootstrap(SS.jk ? SS.scores : fit.inf, { draws: options.draws, seed: options.seed, alpha, weights: options.weights, sigma: SS.jk ? SS.se : null });
      if (boot.ok === false) return boot;
      if (SS.jk) boot = tBand(boot, Math.min(...SS.df));
    } else if (wantBoot) { const chk = bootOptions(options, alpha); if (chk) return chk; }
    const cells = fit.cells.map((c, k) => {
      const se = SS.jk && !SS.failed ? SS.se[k] : c.se, o = { ...c, se, lower: lim(c.att, I.critOf(k), se, -1), upper: lim(c.att, I.critOf(k), se, 1) };
      if (SS.jk && !SS.failed) { o.seIf = c.se; o.df = SS.df[k]; }
      if (boot) { o.seBoot = boot.sigma[k]; o.bandLower = c.att - boot.crit * boot.sigma[k]; o.bandUpper = c.att + boot.crit * boot.sigma[k]; }
      else if (wantBoot) { o.bandLower = null; o.bandUpper = null; }
      return o;
    });
    return { ok: true, alpha, cells, band: boot ? bandInfo(boot) : null, inference: I.inference, warning: I.warning, ...overlapMark(fit, I.warning),
      notes: [...I.notes, ...(boot && boot.weights === 'webb' ? [WEBB_NOTE] : [])], ...(I.bandInference ? { bandInference: I.bandInference } : {}) };
  }

  // ------------------------------------------------------------------ Goodman-Bacon decomposition
  /** Two-way fixed effects coefficient of y on D = 1(t >= g, g > 0), balanced panel, by demeaning. */
  function twfe(data) {
    const P = panelForBacon(data);
    if (P.ok === false) return P;
    const { n, T, y, D } = P;
    const rowD = D.map((r) => r.reduce((s, v) => s + v, 0) / T);
    const colD = Array.from({ length: T }, (_, k) => D.reduce((s, r) => s + r[k], 0) / n);
    const all = rowD.reduce((s, v) => s + v, 0) / n;
    let num = 0, den = 0;
    for (let u = 0; u < n; u++) for (let k = 0; k < T; k++) {
      const d = D[u][k] - rowD[u] - colD[k] + all;
      num += d * y[u][k]; den += d * d;
    }
    if (!(den > 1e-12)) return refuse('no-variation', 'Treatment does not vary after removing unit and period effects.');
    return { ok: true, coefficient: num / den };
  }
  function panelForBacon(data) {
    if (!data || ![data.id, data.t, data.y, data.g].every(Array.isArray) || data.id.length === 0 || [data.t, data.y, data.g].some((c) => c.length !== data.id.length)) return refuse('bad-input', 'Data need the columns id, t, y and g of the same, non-zero length.');
    if (data.w !== undefined && data.w !== null) return refuse('weights-unsupported', 'The two-way and Goodman-Bacon diagnostics do not take sampling weights; leave the weights out for them.');
    if (data.t.some((v) => !isNum(v))) return refuse('bad-time', 'Every period must be a number.');
    const periods = [...new Set(data.t)].sort((a, b) => a - b), T = periods.length;
    if (T < 2) return refuse('too-few-periods', 'At least two periods are needed.');
    const ids = [...new Set(data.id.map(String))].sort(), n = ids.length;
    const u = new Map(ids.map((v, k) => [v, k])), pk = new Map(periods.map((v, k) => [v, k]));
    const y = Array.from({ length: n }, () => new Array(T).fill(NaN));
    const g = new Array(n).fill(null);
    for (let i = 0; i < data.id.length; i++) {
      if (!isNum(data.y[i]) || !isNum(data.g[i]) || data.g[i] < 0) return refuse('bad-input', 'Row ' + (i + 1) + ': outcome or first treated period is not a number.');
      const a = u.get(String(data.id[i])), b = pk.get(data.t[i]);
      if (!Number.isNaN(y[a][b])) return refuse('duplicate-row', 'Two rows for one unit and period.');
      y[a][b] = data.y[i];
      if (g[a] !== null && g[a] !== data.g[i]) return refuse('group-varies', 'A unit has two first treated periods.');
      g[a] = data.g[i];
    }
    if (y.some((r) => r.some(Number.isNaN))) return refuse('unbalanced-panel', 'The decomposition needs a balanced panel.');
    // Timing groups are defined by the first observed treated period, so cohorts that start inside the same gap merge.
    const gi = g.map((v) => (v === 0 || v > periods[T - 1] ? 0 : periods.find((p) => p >= v)));
    const D = gi.map((v, a) => periods.map((p) => (v > 0 && p >= v ? 1 : 0)));
    return { ok: true, n, T, y, D, g: gi, periods };
  }

  /**
   * Goodman-Bacon 2021, Theorem 1: the two-way coefficient is a weighted average of all 2 x 2 comparisons
   * between timing groups (and the never-treated group). `later` comparisons use already-treated units as
   * controls; those are where negative weights come from. Diagnostic only.
   */
  function goodmanBacon(data) {
    const P = panelForBacon(data);
    if (P.ok === false) return P;
    const { n, T, y, g, periods } = P;
    const pos = (v) => periods.indexOf(v);
    const keys = [...new Set(g)].sort((a, b) => (a === 0 ? 1 : b === 0 ? -1 : a - b)); // treated cohorts by start, never-treated last
    if (!keys.some((k) => k > 0)) return refuse('no-treated', 'No unit is treated within the periods.');
    if (keys.length < 2) return refuse('no-variation', 'Every unit has the same treatment timing: nothing to decompose.');
    const grp = keys.map((k) => {
      const members = []; for (let u = 0; u < n; u++) if (g[u] === k) members.push(u);
      const start = k === 0 ? Infinity : periods.findIndex((p) => p >= k); // 0-based index of the first treated period
      const dbar = k === 0 ? 0 : (T - start) / T;
      return { g: k, members, share: members.length / n, start, dbar };
    });
    const meanY = (G, a, b) => { let s = 0, c = 0; for (const u of G.members) for (let k = a; k <= b; k++) { s += y[u][k]; c++; } return s / c; };
    const dd = (A, B, pre, post) => (meanY(A, post[0], post[1]) - meanY(A, pre[0], pre[1])) - (meanY(B, post[0], post[1]) - meanY(B, pre[0], pre[1]));
    const comps = [];
    for (let i = 0; i < grp.length; i++) for (let j = 0; j < grp.length; j++) {
      const K = grp[i], L = grp[j];
      if (i === j) continue;
      if (L.g === 0) { // treated cohort K against never treated
        if (K.start === 0) continue; // treated from the first period: no pre-period, weight zero
        const nk = K.share / (K.share + L.share);
        const s = (K.share + L.share) ** 2 * nk * (1 - nk) * K.dbar * (1 - K.dbar);
        comps.push({ type: 'treated-vs-never', treated: K.g, control: 0, s, estimate: dd(K, L, [0, K.start - 1], [K.start, T - 1]) });
      } else if (K.g > 0 && K.g < L.g) { // K earlier than L: both orders
        const nkl = K.share / (K.share + L.share);
        const sEarly = ((K.share + L.share) * (1 - L.dbar)) ** 2 * nkl * (1 - nkl) * ((K.dbar - L.dbar) / (1 - L.dbar)) * ((1 - K.dbar) / (1 - L.dbar));
        const sLate = ((K.share + L.share) * K.dbar) ** 2 * nkl * (1 - nkl) * (L.dbar / K.dbar) * ((K.dbar - L.dbar) / K.dbar);
        if (K.start > 0) comps.push({ type: 'earlier-vs-later', treated: K.g, control: L.g, s: sEarly, estimate: dd(K, L, [0, K.start - 1], [K.start, L.start - 1]) });
        comps.push({ type: K.start === 0 ? 'later-vs-always-treated' : 'later-vs-earlier', treated: L.g, control: K.g, s: sLate, estimate: dd(L, K, [K.start, L.start - 1], [L.start, T - 1]) });
      }
    }
    const total = comps.reduce((s, c) => s + c.s, 0);
    // no comparison carries weight (for example always-treated and never-treated units only): treatment is collinear
    // with the unit and period effects, so there is no two-way coefficient to decompose (R lm: aliased)
    if (!(total > 0)) return refuse('no-variation', 'Treatment does not vary after removing unit and period effects: nothing to decompose.');
    for (const c of comps) c.weight = c.s / total;
    comps.forEach((c) => delete c.s);
    const coefficient = comps.reduce((s, c) => s + c.weight * c.estimate, 0);
    const direct = twfe(data);
    if (!direct.ok) return refuse(direct.reason, direct.message);
    const byType = {};
    for (const c of comps) { const b = (byType[c.type] ??= { weight: 0, contribution: 0 }); b.weight += c.weight; b.contribution += c.weight * c.estimate; }
    for (const t of Object.keys(byType)) byType[t].average = byType[t].weight ? byType[t].contribution / byType[t].weight : NaN;
    return { ok: true, coefficient, twfe: direct.coefficient, comparisons: comps, byType,
      note: 'Information only, not the result: the two-way coefficient mixes these comparisons, and "later-vs-earlier" uses already-treated units as controls.' };
  }

  /** The panel checks and cohort handling of attGt, for the event-study estimators (event.mjs). */
  const preparePanel = (data, anticipation = 0) => prepare(data, { anticipation, controlGroup: 'notyettreated' });

  return Object.freeze({ attGt, aggregate, groupTime, bootstrap, goodmanBacon, twfe, preparePanel });
}
