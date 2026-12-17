// Tally engine, results (nondetects): summaries of a column with values below a detection limit. Batch 4 (24 Nov 2026),
// catalogue row 1.16. MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas cited beside each part; tested
// against R NADA 1.6.1.2 and EnvStats 3.1.0 output in test/nondetects.test.mjs (refs-batch4.json).
// Method from the research card "2026-11-16 field cards/time-series.md" (lines 42, 66, 120; history, and the only
// research on this): Kaplan-Meier or robust ROS up to about 50 per cent non-detects; substitution (half the limit, zero,
// the limit) is refused and is not offered here.
//
//   const N = await load();
//   N.nondetects({ values, below })     values: numbers; below: true where the value is the detection limit and the
//                                       measurement lies somewhere below it (several limits allowed)
//
// Result: n, detected, below, percentBelow, detectionFrequency, limits,
//   km   Kaplan-Meier on the flipped data (left-censored): mean, se, sd, median, q25, q75, leftoverMass, steps.
//        mean: sum of mass x value with the mass left below the smallest detected value placed AT that value
//          (meanConvention; the default of NADA mean(cenfit) and EnvStats enparCensored; an upper-leaning value when
//          leftoverMass > 0). meanRestricted: EnvStats enparCensored(restricted = TRUE), the smallest limit counted as a
//          detected value when it is not above the smallest detected value.
//        se: Greenwood-type, times nd / (nd - 1) on the variance (nd detected values; NADA and EnvStats 'bias-corrected').
//        sd: sqrt(n) x se (sdConvention; NADA sd(cenfit)); sdOfDistribution: sqrt(sum mass (value - mean)^2) (EnvStats default).
//        Quantiles { value, belowLimit, reason }: the smallest detected value d with P(X <= d) >= p; one that falls in
//          the mass below the detected values has value null and belowLimit L ("below the limit L").
//   ros  robust regression on order statistics with Helsel-Cohn plotting positions (as NADA cenros): the line of
//        ln(detected) on normal scores, values below a limit imputed from it, then mean, sd, median, q25, q75 of all n.
//        A non-detect whose limit is above the largest detected value is left out of ROS (as NADA cenros does):
//        droppedAboveLargestDetected, nUsed, and a warning; Kaplan-Meier keeps every value.
//        null with rosReason when a detected value is 0 or negative, or the detected values are all equal.
// With no value below a limit every number is the ordinary statistic (mean, SD with n - 1, median, quartiles type 7).
// More than half the values below a limit: mean, se and sd are null (meanReason more_than_half_below_limit), ros is
// null; the detection frequency and the quantiles that exist are still given. Fewer than 8 values: warning.
// Refusals { ok: false, analysis, reason }: values_missing, flags_missing, lengths_differ, missing_values,
// values_not_numbers, values_too_large, flags_not_true_false, no_values, fewer_than_3_detected,
// holders_not_supported (a holder's mean is not defined when some of its values are below a limit; `holder` or `holders`,
// in the input or the options), holder_key_misspelt, holder_and_holders_differ.
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import { holdersOf } from './units.mjs';

const AN = 'nondetects';
const refuse = (reason, extra = {}) => ({ ok: false, analysis: AN, reason, ...extra });
const sum = a => { let s = 0; for (const v of a) s += v; return s; };
const mean = a => sum(a) / a.length;
const isMissing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));
const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const asc = (p, q) => p - q;
const sdOf = a => { const m = mean(a); let s = 0; for (const v of a) s += (v - m) * (v - m); return Math.sqrt(s / (a.length - 1)); };
// R quantile type 7 on a sorted list
const q7 = (s, p) => { const h = (s.length - 1) * p, lo = Math.floor(h), hi = Math.min(s.length - 1, lo + 1); return s[lo] + (h - lo) * (s[hi] - s[lo]); };

/** Kaplan-Meier for left-censored values (the flipped estimator). Steps over the distinct detected values, largest
 *  first: atRisk = values <= d (a limit equal to d stays at risk), mass = S_before x detected / atRisk,
 *  massBelow = P(X < d). leftoverMass = P(X < smallest detected value). */
export function kmLeft(x, below) {
  const n = x.length, det = x.filter((_, i) => !below[i]).sort((p, q) => q - p), nd = det.length;
  const all = Array.from(x).sort(asc);                 // sorted once: the risk set of d is the count of values <= d
  const d = [], atRisk = [], detected = [], mass = [], massBelow = [];
  let S = 1, top = n;                                  // top: values <= the current d
  for (let a = 0; a < nd;) {
    const v = det[a]; let b = a; while (b < nd && det[b] === v) b++;
    while (top > 0 && all[top - 1] > v) top--;
    const r = top, e = b - a;
    d.push(v); atRisk.push(r); detected.push(e); mass.push(S * e / r); S *= 1 - e / r; massBelow.push(S);
    a = b;
  }
  const m = d.length;
  const leftover = m ? massBelow[m - 1] : 1, dmin = d[m - 1];
  const mu = sum(mass.map((w, j) => w * d[j])) + leftover * dmin;
  // Greenwood-type variance of the mean: sum A_j^2 e_j / (r_j (r_j - e_j)), A_j the area under the flipped survival
  // curve beyond step j (0 when r = e)
  let v = 0, A = 0;
  for (let j = m - 2; j >= 0; j--) { A += (d[j] - d[j + 1]) * massBelow[j]; if (atRisk[j] > detected[j]) v += A * A * detected[j] / (atRisk[j] * (atRisk[j] - detected[j])); }
  const seRaw = Math.sqrt(v), se = nd > 1 ? Math.sqrt(v * nd / (nd - 1)) : NaN;
  const sdDist = Math.sqrt(sum(mass.map((w, j) => w * (d[j] - mu) ** 2)) + leftover * (dmin - mu) ** 2);
  // the limit the leftover mass lies below: the largest limit not above the smallest detected value
  let bound = -Infinity; for (let i = 0; i < n; i++) if (below[i] && x[i] <= dmin && x[i] > bound) bound = x[i];
  const quantile = p => {
    if (leftover > 0 && p <= leftover * (1 + 1e-12)) return { value: null, belowLimit: bound, reason: 'below_detection_limit' };
    // P(X <= d_j) = massBelow of the step above (1 for the largest); the smallest d with P(X <= d) >= p
    let ans = d[0];
    for (let j = 1; j < m; j++) if (massBelow[j - 1] >= p * (1 - 1e-12)) ans = d[j]; else break;
    return { value: ans };
  };
  return { n, nd, values: d, atRisk, detected, mass, massBelow, leftoverMass: leftover, smallestDetected: dmin, bound: leftover > 0 ? bound : null, mean: mu, se, seUncorrected: seRaw, sdNada: Math.sqrt(n) * se, sdOfDistribution: sdDist, quantile };
}

/** EnvStats enparCensored(restricted = TRUE): the values at the smallest limit count as detected at it when that limit
 *  is not above the smallest detected value; then the Kaplan-Meier mean as above. */
export function kmRestrictedMean(x, below) {
  let lmin = Infinity, dmin = Infinity;
  for (let i = 0; i < x.length; i++) { if (below[i]) { if (x[i] < lmin) lmin = x[i]; } else if (x[i] < dmin) dmin = x[i]; }
  if (!(lmin <= dmin)) return kmLeft(x, below).mean;
  return kmLeft(x, below.map((b, i) => b && x[i] !== lmin)).mean;
}

/** Helsel-Cohn (1988) plotting positions, as NADA hc.ppoints. Limits: the distinct limits, with 0 put first when a
 *  detected value lies below the smallest limit. For limit i: A = detected in [limit_i, limit_i+1), B = values <= limit_i
 *  less the detected equal to it, C = values censored at it; P_i = P_i+1 + A / (A + B) (1 - P_i+1), P beyond the last = 0.
 *  Detected: (1 - P_i) + (P_i - P_i+1) r / (A + 1); below the limit: (1 - P_i) r / (C + 1); r the rank within the group. */
export function helselCohn(x, below) {
  const det = [], cen = [];
  for (let i = 0; i < x.length; i++) (below[i] ? cen : det).push(x[i]);
  det.sort(asc); cen.sort(asc);
  let limits = [...new Set(cen)];
  if (!limits.length || det[0] < limits[0]) limits = [0, ...limits];
  if (!cen.length) limits = [-Infinity];
  // counts by bisection on the sorted lists: lower(a, v) = values < v, upper(a, v) = values <= v
  const lower = (a, v) => { let lo = 0, hi = a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < v) lo = mid + 1; else hi = mid; } return lo; };
  const upper = (a, v) => { let lo = 0, hi = a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] <= v) lo = mid + 1; else hi = mid; } return lo; };
  const K = limits.length, P = new Array(K + 1).fill(0), A = [], C = [];
  for (let i = K - 1; i >= 0; i--) {
    const lo = limits[i], hi = i + 1 < K ? limits[i + 1] : Infinity;
    const a = (hi === Infinity ? det.length : lower(det, hi)) - lower(det, lo), b = lower(det, lo) + upper(cen, lo);
    A[i] = a; C[i] = upper(cen, lo) - lower(cen, lo);
    P[i] = a + b > 0 ? P[i + 1] + a / (a + b) * (1 - P[i + 1]) : P[i + 1];
  }
  const ppDetected = [], ppBelow = [];
  for (let i = 0; i < K; i++) {
    for (let r = 1; r <= A[i]; r++) ppDetected.push((1 - P[i]) + (P[i] - P[i + 1]) * r / (A[i] + 1));
    for (let r = 1; r <= C[i]; r++) ppBelow.push((1 - P[i]) * r / (C[i] + 1));
  }
  return { detected: det, limitsOfBelow: cen, ppDetected, ppBelow };
}

export function createNondetects({ B }) {
  /** Robust ROS as NADA cenros: needs every detected value above 0 and at least two different ones. */
  function ros(x0, below0) {
    // a non-detect whose limit is above the largest detected value says nothing about the line: left out (as NADA cenros)
    let top = -Infinity; for (let i = 0; i < x0.length; i++) if (!below0[i] && x0[i] > top) top = x0[i];
    const x = [], below = [];
    for (let i = 0; i < x0.length; i++) if (!(below0[i] && x0[i] > top)) { x.push(x0[i]); below.push(below0[i]); }
    const dropped = x0.length - x.length;
    const h = helselCohn(x, below);
    if (h.detected[0] <= 0) return { reason: 'detected_value_not_positive' };
    const zs = h.ppDetected.map(p => B.norm_quantile(p)), ly = h.detected.map(Math.log), mz = mean(zs), my = mean(ly);
    let szz = 0, szy = 0; for (let i = 0; i < zs.length; i++) { szz += (zs[i] - mz) ** 2; szy += (zs[i] - mz) * (ly[i] - my); }
    if (!(szz > 0) || h.detected[0] === h.detected[h.detected.length - 1]) return { reason: 'detected_values_all_equal' };
    const slope = szy / szz, intercept = my - slope * mz, imputed = h.ppBelow.map(p => Math.exp(intercept + slope * B.norm_quantile(p)));
    const all = [...h.detected, ...imputed].sort(asc);
    if (!all.every(fin) || !fin(slope) || !fin(intercept)) return { reason: 'not_computable' };
    return { method: 'robust_ros_helsel_cohn_plotting_positions_as_nada_cenros', mean: mean(all), sd: sdOf(all), sdDivisor: 'n_minus_1', median: q7(all, 0.5), q25: q7(all, 0.25), q75: q7(all, 0.75), quantileRule: 'type_7_of_detected_and_imputed',
      intercept, slope, nUsed: x.length, droppedAboveLargestDetected: dropped, imputed, imputedLimits: h.limitsOfBelow, imputedAboveItsLimit: imputed.filter((v, i) => v > h.limitsOfBelow[i]).length, ppDetected: h.ppDetected, ppBelow: h.ppBelow };
  }

  function nondetects(input, options) {
    if (input === null || typeof input !== 'object' || isList(input)) return refuse(isList(input) ? 'flags_missing' : 'values_missing');
    if (!isList(input.values)) return refuse('values_missing');
    if (!isList(input.below)) return refuse('flags_missing');
    const x = Array.from(input.values), below = Array.from(input.below);
    if (x.length !== below.length) return refuse('lengths_differ');
    if (x.some(isMissing) || below.some(isMissing)) return refuse('missing_values');
    if (x.some(v => !fin(v))) return refuse('values_not_numbers');
    if (x.some(v => Math.abs(v) > 1e75)) return refuse('values_too_large');
    if (below.some(b => b !== true && b !== false)) return refuse('flags_not_true_false');
    if (!x.length) return refuse('no_values');
    const hq = holdersOf(input, options);
    if (hq.reason) return refuse(hq.reason);
    if (hq.holders !== undefined) return refuse('holders_not_supported', { n: x.length });
    const n = x.length, nBelow = below.filter(Boolean).length, nd = n - nBelow;
    const base = { n, detected: nd, below: nBelow, percentBelow: 100 * nBelow / n, detectionFrequency: nd / n, limits: [...new Set(x.filter((_, i) => below[i]))].sort(asc) };
    if (nd < 3) return refuse('fewer_than_3_detected', base);
    const warnings = [], notes = ['substitution_not_offered', 'method_from_research_card_time_series_2026_11_16'];
    if (n < 8) warnings.push('fewer_than_8_values');
    if (nBelow === 0) {
      // nothing below a limit: the ordinary statistics, exactly
      const s = [...x].sort(asc), m = mean(x), sd = sdOf(x), Q = p => ({ value: q7(s, p) });
      const km = { method: 'ordinary_statistics_no_value_below_a_limit', mean: m, meanConvention: 'ordinary_mean', se: sd / Math.sqrt(n), sd, sdConvention: 'ordinary_sd_n_minus_1', sdOfDistribution: sd * Math.sqrt((n - 1) / n), meanRestricted: m,
        leftoverMass: 0, median: Q(0.5), q25: Q(0.25), q75: Q(0.75), quantileRule: 'type_7' };
      return { ok: true, analysis: AN, ...base, km, ros: { method: 'ordinary_statistics_no_value_below_a_limit', mean: m, sd, sdDivisor: 'n_minus_1', median: q7(s, 0.5), q25: q7(s, 0.25), q75: q7(s, 0.75), quantileRule: 'type_7', nUsed: n, droppedAboveLargestDetected: 0, imputed: [] }, warnings, notes };
    }
    const k = kmLeft(x, below), tooMany = 2 * nBelow > n;
    const km = { method: 'kaplan_meier_flipped_left_censored', mean: null, meanConvention: 'leftover_mass_at_smallest_detected_value_as_nada_cenfit_and_envstats_enparcensored_default', se: null,
      sd: null, sdConvention: 'sqrt_n_times_se_of_mean_as_nada_cenfit', sdOfDistribution: null, meanRestricted: null,
      leftoverMass: k.leftoverMass, leftoverPlacedAt: k.leftoverMass > 0 ? k.smallestDetected : null, leftoverBelowLimit: k.bound,
      median: k.quantile(0.5), q25: k.quantile(0.25), q75: k.quantile(0.75), quantileRule: 'smallest_detected_value_with_cumulative_share_at_least_p',
      steps: { value: k.values, atRisk: k.atRisk, detected: k.detected, mass: k.mass, massBelow: k.massBelow } };
    let rosOut = null, rosReason = null;
    if (tooMany) {
      km.meanReason = 'more_than_half_below_limit'; rosReason = 'more_than_half_below_limit'; warnings.push('more_than_half_below_limit_no_mean_or_sd');
    } else {
      const ok = fin(k.mean) && fin(k.se) && k.se > 0;
      if (ok) { km.mean = k.mean; km.se = k.se; km.sd = k.sdNada; km.sdOfDistribution = k.sdOfDistribution; km.meanRestricted = kmRestrictedMean(x, below); }
      else if (fin(k.mean)) { km.mean = k.mean; km.meanRestricted = kmRestrictedMean(x, below); km.sdOfDistribution = fin(k.sdOfDistribution) ? k.sdOfDistribution : null; km.seReason = 'not_computable'; }
      else km.meanReason = 'not_computable';
      if (k.leftoverMass > 0) warnings.push('km_mean_places_mass_below_limit_at_smallest_detected_value');
      const r = ros(x, below);
      if (r.reason) rosReason = r.reason; else { rosOut = r; if (r.imputedAboveItsLimit > 0) warnings.push('ros_imputed_value_above_its_limit'); if (r.droppedAboveLargestDetected > 0) warnings.push('ros_dropped_nondetects_above_largest_detected'); }
    }
    return { ok: true, analysis: AN, ...base, km, ros: rosOut, ...(rosOut ? {} : { rosReason }), warnings, notes };
  }

  return { nondetects, ANALYSES: ['nondetects'] };
}

let pending = null;
export function load(options = {}) {
  if (!pending) pending = loadBoost(options.distBytes).then(B => createNondetects({ B })).catch(e => { pending = null; throw e; });
  return pending;
}
