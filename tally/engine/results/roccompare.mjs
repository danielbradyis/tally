// Catalogue 13.12, the parts beside the ROC curve itself (engine/results/assoc.mjs, roc):
//   aucDifferencePaired, aucDifferenceIndependent   comparison of two areas under the ROC curve
//   partialAuc                                      area over part of the curve, raw and standardised
//   precisionRecall                                 precision-recall curve and average precision
// MIT, Copyright (c) 2026 Daniel Brady. Written from the published mathematics:
//   AUC and its variance: DeLong, DeLong and Clarke-Pearson 1988 (Biometrics 44:837), placement values from midranks
//   (Sun and Xu 2014, IEEE Signal Process Lett 21:1389). For two scores on the same units the covariance of the two
//   AUCs is cov(V10_1, V10_2) / m + cov(V01_1, V01_2) / n (sample covariances; m units with the condition, n
//   without); z = (AUC1 - AUC2) / sqrt(var1 + var2 - 2 cov), two-sided normal p, interval difference -/+ z x SE.
//   Two independent samples: the same with cov = 0. (R pROC refers this statistic to a t distribution with a
//   Welch-type df; the theory of DeLong et al. is asymptotic normal, which is what is used here.)
//   Partial AUC: the trapezoidal area under the empirical curve over a range of specificity (area under sensitivity)
//   or of sensitivity (area under specificity), with linear interpolation where the range cuts a segment.
//   Standardised (McClish 1989, Med Decis Making 9:190): (1 + (area - chance) / (largest - chance)) / 2, where chance
//   is the area under the diagonal over the range and largest is the width of the range: 0.5 = chance, 1 = perfect.
//   Below chance the index is not defined and none is given (the raw area still is); a range narrower than 1e-6 is refused.
//   Interval: percentile bootstrap, resampling units with and without the condition separately (stratified), as
//   Robin et al. 2011 (BMC Bioinformatics 12:77); quantiles by linear interpolation (Hyndman and Fan type 7).
//   Precision-recall: one point per distinct score, a unit called positive when score >= threshold. Average
//   precision = sum over thresholds of (fall in recall) x precision: the step-wise area, with no interpolation
//   between points (straight lines between precision-recall points overstate the area: Davis and Goadrich 2006,
//   Proc ICML 23:233). Under chance the average precision is the share of units with the condition.
// The direction ('higher' by default: a higher score points to the condition) is the user's and is never chosen
// from the data. Bad input gives { ok: false, analysis, reason }; nothing here throws on data or returns NaN.
import { createRng, GENERATOR } from '../resampling/rng.mjs';

const CONVENTIONS = Object.freeze({
  direction: 'given by the user (default: a higher score points to the condition), never chosen from the data',
  ties: 'a tie between a unit with and a unit without the condition counts one half',
  comparison: 'DeLong 1988; z referred to the normal distribution',
  partial: 'trapezoidal area of the empirical curve over the range; standardised as McClish 1989',
  averagePrecision: 'step-wise sum of precision over the falls in recall; no interpolation; under chance it equals the prevalence',
  bootstrap: 'percentile interval; units with and without the condition are resampled separately; the seed is the user\'s',
  missing: 'a missing score or outcome is refused; nothing is dropped silently',
  units: 'every row must be a different experimental unit; several rows per unit are refused',
});
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const lost = v => v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && Number.isNaN(v));
// Unit names are compared as text without the spaces around them: 1 and '1', or 'A' and 'A ', are one unit.
const unitKey = u => String(u).trim();
const isLevel = v => isNum(v) || typeof v === 'string' || typeof v === 'boolean';
const TWO32 = 4294967296;
const NARROWEST = 1e-6; // a partial-AUC range narrower than this is refused

function midranks(v) {
  const idx = v.map((_, i) => i).sort((i, j) => v[i] - v[j]), r = new Array(v.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && v[idx[j + 1]] === v[idx[i]]) j++;
    for (let q = i; q <= j; q++) r[idx[q]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
// AUC and placement values for the scores x (condition) and y (no condition), higher pointing to the condition
function placements(x, y) {
  const m = x.length, n = y.length, tz = midranks(x.concat(y)), tx = midranks(x), ty = midranks(y);
  let rs = 0;
  for (let i = 0; i < m; i++) rs += tz[i];
  const auc = (rs - m * (m + 1) / 2) / (m * n);
  return { auc, v10: x.map((_, i) => (tz[i] - tx[i]) / n), v01: y.map((_, j) => 1 - (tz[m + j] - ty[j]) / m) };
}
const cov = (a, ma, b, mb) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb); return s / (a.length - 1); };

// The empirical ROC curve as a polyline from (0, 0) to (1, 1): fpr[i], tpr[i], thresholds falling
function rocPoints(x, y) {
  const m = x.length, n = y.length;
  const all = x.map(v => [v, 1]).concat(y.map(v => [v, 0])).sort((a, b) => b[0] - a[0]);
  const fpr = [0], tpr = [0], spec = [1];
  let tp = 0, fp = 0;
  for (let i = 0; i < all.length;) {
    let j = i;
    while (j < all.length && all[j][0] === all[i][0]) { if (all[j][1]) tp++; else fp++; j++; }
    fpr.push(fp / n); tpr.push(tp / m); spec.push((n - fp) / n);
    i = j;
  }
  return { fpr, tpr, spec };
}
// integral of the polyline (xs non-decreasing) between a and b
function areaBetween(xs, ys, a, b) {
  let area = 0;
  for (let i = 1; i < xs.length; i++) {
    const x0 = xs[i - 1], x1 = xs[i];
    if (x1 <= a || x0 >= b || x1 === x0) continue;
    const lo = Math.max(x0, a), hi = Math.min(x1, b), slope = (ys[i] - ys[i - 1]) / (x1 - x0);
    area += (hi - lo) * (ys[i - 1] + slope * (lo - x0) + ys[i - 1] + slope * (hi - x0)) / 2;
  }
  return area;
}
function partialArea(x, y, focus, hi, lo) {
  // both areas are taken on the axis the range is given on (never on 1 - specificity), so that the width of the
  // strip is exactly hi - lo and the standardised value keeps its accuracy at either end
  const { tpr, spec } = rocPoints(x, y);
  if (focus === 'specificity') return areaBetween([...spec].reverse(), [...tpr].reverse(), lo, hi);
  return areaBetween(tpr, spec, lo, hi);
}
function prCurve(x, y) {
  const m = x.length;
  const all = x.map(v => [v, 1]).concat(y.map(v => [v, 0])).sort((a, b) => b[0] - a[0]);
  const thr = [], precision = [], recall = [];
  let tp = 0, fp = 0;
  for (let i = 0; i < all.length;) {
    let j = i;
    while (j < all.length && all[j][0] === all[i][0]) { if (all[j][1]) tp++; else fp++; j++; }
    thr.push(all[i][0]); precision.push(tp / (tp + fp)); recall.push(tp / m);
    i = j;
  }
  // thresholds falling here: recall rises. Average precision: each rise in recall times the precision reached.
  let ap = 0, before = 0;
  for (let i = 0; i < thr.length; i++) { ap += (recall[i] - before) * precision[i]; before = recall[i]; }
  return { thresholds: thr.reverse(), precision: precision.reverse(), recall: recall.reverse(), ap };
}
function quantile7(sorted, p) {
  const h = (sorted.length - 1) * p, lo = Math.floor(h), hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

export function createRocCompare({ dist } = {}) {
  if (!dist) throw new Error('createRocCompare needs the distributions module: createRocCompare({ dist })');
  const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });

  // Checks one sample: scores (one or more columns on the same rows), outcome, options. Returns the signed scores of
  // the units with (x) and without (y) the condition, or a refusal.
  function read(an, scores, outcome, opt, units) {
    if (!scores.every(Array.isArray) || !Array.isArray(outcome)) return refuse(an, 'values_not_numbers');
    if (scores.some(s => s.length !== outcome.length)) return refuse(an, 'unaligned_pairs');
    const pos = opt.positive;
    if (lost(pos)) return refuse(an, 'positive_level_not_given');
    if (!isLevel(pos)) return refuse(an, 'bad_positive_level');
    const direction = opt.direction === undefined || opt.direction === null ? 'higher' : opt.direction;
    if (direction !== 'higher' && direction !== 'lower') return refuse(an, 'bad_direction');
    const N = outcome.length;
    let anyUnits = false;
    if (units !== undefined && units !== null) {
      if (!Array.isArray(units) || units.length !== N) return refuse(an, 'unit_list_must_match_the_values');
      if (units.some(lost)) return refuse(an, 'missing_values', { where: 'units' });
      if (!units.every(isLevel)) return refuse(an, 'bad_unit_list'); // a unit is named by a number, text or true/false
      const distinct = new Set(units.map(unitKey));
      if (distinct.size !== N) return refuse(an, 'several_values_per_unit_values_are_not_independent', { values: N, units: distinct.size });
      anyUnits = true;
    }
    let missing = 0;
    for (let i = 0; i < N; i++) if (lost(outcome[i]) || scores.some(s => lost(s[i]))) missing++;
    if (missing) return refuse(an, 'missing_values', { rows: missing });
    if (scores.some(s => !s.every(isNum))) return refuse(an, 'values_not_numbers');
    if (!outcome.every(isLevel)) return refuse(an, 'values_not_categories');
    const levels = new Set(outcome);
    if (levels.size > 2) return refuse(an, 'outcome_needs_two_levels', { levels: levels.size });
    if (N > 0 && !levels.has(pos)) return refuse(an, 'positive_level_not_present');
    const sgn = direction === 'higher' ? 1 : -1;
    const x = scores.map(() => []), y = scores.map(() => []);
    for (let i = 0; i < N; i++) scores.forEach((s, c) => (outcome[i] === pos ? x : y)[c].push(sgn * s[i]));
    const m = x[0] ? x[0].length : 0, n = y[0] ? y[0].length : 0;
    if (m === 0 || n === 0) return refuse(an, 'a_class_is_empty', { positive: m, negative: n });
    for (const s of scores) if (s.every(v => v === s[0])) return refuse(an, 'a_group_has_no_spread');
    const negative = [...levels].find(l => l !== pos);
    return { ok: true, x, y, m, n, sgn, direction, positive: pos, negative, anyUnits };
  }
  const asOptions = o => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
  const readLevel = (an, opt) => {
    const level = opt.level === undefined || opt.level === null ? 0.95 : opt.level;
    return isNum(level) && level > 0 && level < 1 ? level : refuse(an, 'bad_level');
  };
  const unitWarning = any => (any ? [] : ['assumes_each_value_is_a_separate_unit']);

  function finishDifference(an, design, a, b, covariance, level, extra) {
    const variance = [a.variance, b.variance], total = a.variance + b.variance - 2 * covariance;
    if (!isNum(total) || !(total > 1e-14 * (a.variance + b.variance)) || !(total > 0)) return refuse(an, 'difference_has_no_spread', { auc: [a.auc, b.auc] });
    const difference = a.auc - b.auc, seDifference = Math.sqrt(total), z = difference / seDifference;
    const zc = dist.norm_isf((1 - level) / 2);
    return { ok: true, analysis: an, design, method: 'delong_1988', auc: [a.auc, b.auc], variance, se: variance.map(Math.sqrt), covariance,
      difference, seDifference, ci: [difference - zc * seDifference, difference + zc * seDifference], level,
      z, p: Math.min(1, 2 * dist.norm_sf(Math.abs(z))), ...extra, conventions: CONVENTIONS };
  }
  function oneAuc(x, y) {
    const p = placements(x, y), m = x.length, n = y.length;
    const s10 = cov(p.v10, p.auc, p.v10, p.auc), s01 = cov(p.v01, p.auc, p.v01, p.auc);
    return { ...p, variance: s10 / m + s01 / n };
  }

  // Two scores measured on the same units.
  function aucDifferencePaired(score1, score2, outcome, options) {
    const an = 'auc_difference', opt = asOptions(options);
    const r = read(an, [score1, score2], outcome, opt, opt.units);
    if (!r.ok) return r;
    const level = readLevel(an, opt);
    if (typeof level !== 'number') return level;
    if (r.m < 2 || r.n < 2) return refuse(an, 'too_few_units_per_class', { positive: r.m, negative: r.n, needed: 2 });
    const a = oneAuc(r.x[0], r.y[0]), b = oneAuc(r.x[1], r.y[1]);
    const covariance = cov(a.v10, a.auc, b.v10, b.auc) / r.m + cov(a.v01, a.auc, b.v01, b.auc) / r.n;
    return finishDifference(an, 'paired', a, b, covariance, level, { positive: r.positive, negative: r.negative, direction: r.direction,
      counts: { positive: r.m, negative: r.n, units: r.m + r.n }, warnings: unitWarning(r.anyUnits) });
  }

  // Two scores measured on two separate sets of units: sample = { score, outcome, units }.
  function aucDifferenceIndependent(sampleA, sampleB, options) {
    const an = 'auc_difference', opt = asOptions(options), parts = [];
    for (const s of [sampleA, sampleB]) {
      if (!s || typeof s !== 'object') return refuse(an, 'sample_not_given');
      const r = read(an, [s.score], s.outcome, opt, s.units);
      if (!r.ok) return r;
      if (r.m < 2 || r.n < 2) return refuse(an, 'too_few_units_per_class', { positive: r.m, negative: r.n, needed: 2 });
      parts.push(r);
    }
    const level = readLevel(an, opt);
    if (typeof level !== 'number') return level;
    if (parts[0].anyUnits && parts[1].anyUnits) {
      const first = new Set(sampleA.units.map(unitKey));
      if (sampleB.units.some(u => first.has(unitKey(u)))) return refuse(an, 'a_unit_is_in_both_samples_use_the_paired_comparison');
    }
    const a = oneAuc(parts[0].x[0], parts[0].y[0]), b = oneAuc(parts[1].x[0], parts[1].y[0]);
    return finishDifference(an, 'independent', a, b, 0, level, { positive: parts[0].positive, negative: parts[0].negative, direction: parts[0].direction,
      counts: { positive: parts.map(p => p.m), negative: parts.map(p => p.n), units: parts.map(p => p.m + p.n) },
      warnings: unitWarning(parts[0].anyUnits && parts[1].anyUnits) });
  }

  // options.bootstrap = { seed, replicates = 2000 }: the percentile interval of statistic(x*, y*), or a refusal
  function bootstrap(an, opt, level, x, y, statistic) {
    const b = opt.bootstrap;
    if (b === undefined || b === null) return { interval: null };
    if (typeof b !== 'object') return refuse(an, 'bad_bootstrap');
    if (b.seed === undefined || b.seed === null) return refuse(an, 'bootstrap_needs_a_seed');
    if (!Number.isInteger(b.seed) || b.seed < 0 || b.seed >= TWO32) return refuse(an, 'bad_seed');
    const B = b.replicates === undefined || b.replicates === null ? 2000 : b.replicates;
    if (!Number.isInteger(B) || B < 200 || B > 1000000) return refuse(an, 'bad_bootstrap_replicates', { fewest: 200, most: 1000000 });
    const rng = createRng(b.seed), m = x.length, n = y.length, out = [], xs = new Array(m), ys = new Array(n);
    for (let r = 0; r < B; r++) {
      for (let i = 0; i < m; i++) xs[i] = x[rng.below(m)];
      for (let j = 0; j < n; j++) ys[j] = y[rng.below(n)];
      out.push(statistic(xs, ys));
    }
    const cols = out[0].length, ci = [];
    for (let c = 0; c < cols; c++) {
      const v = out.map(o => o[c]).sort((p, q) => p - q);
      if (!v.every(isNum)) return refuse(an, 'could_not_compute', { step: 'bootstrap' });
      ci.push([quantile7(v, (1 - level) / 2), quantile7(v, 1 - (1 - level) / 2)]);
    }
    return { interval: { ci, level, replicates: B, seed: b.seed, generator: GENERATOR, method: 'percentile_stratified_bootstrap' } };
  }

  // options: positive, direction, focus ('specificity' default, or 'sensitivity'), range [from, to] on that axis, bootstrap
  function partialAuc(score, outcome, options) {
    const an = 'partial_auc', opt = asOptions(options);
    const r = read(an, [score], outcome, opt, opt.units);
    if (!r.ok) return r;
    const level = readLevel(an, opt);
    if (typeof level !== 'number') return level;
    const focus = opt.focus === undefined || opt.focus === null ? 'specificity' : opt.focus;
    if (focus !== 'specificity' && focus !== 'sensitivity') return refuse(an, 'bad_focus');
    const rg = opt.range;
    if (!Array.isArray(rg) || rg.length !== 2 || !rg.every(v => isNum(v) && v >= 0 && v <= 1) || rg[0] === rg[1]) return refuse(an, 'bad_range');
    const hi = Math.max(rg[0], rg[1]), lo = Math.min(rg[0], rg[1]);
    if (hi - lo < NARROWEST) return refuse(an, 'bad_range', { narrowest: NARROWEST });
    // chance = area under the diagonal over the range; span = largest - chance, written as a product so that a
    // narrow range loses no accuracy
    const largest = hi - lo, chance = largest * (1 - (hi + lo) / 2), span = largest * (hi + lo) / 2;
    // McClish's index is defined from chance upward only: below chance no standardised value is given
    // (an area within rounding of chance counts as chance: a curve on the diagonal gives exactly 0.5)
    const standardise = a => { if (a < chance - 1e-12 * largest) return null; const v = (1 + (a - chance) / span) / 2; return isNum(v) ? Math.max(0.5, Math.min(1, v)) : null; };
    const x = r.x[0], y = r.y[0], partial = partialArea(x, y, focus, hi, lo);
    if (!isNum(partial)) return refuse(an, 'could_not_compute', { step: 'partial_area' });
    const standardised = standardise(partial);
    const boot = bootstrap(an, opt, level, x, y, (xs, ys) => [partialArea(xs, ys, focus, hi, lo)]);
    if (boot.ok === false) return boot;
    let interval = null;
    if (boot.interval) {
      // the standardised value rises with the raw area, so its percentile limits are the raw limits standardised
      const raw = boot.interval.ci[0], std = raw.map(standardise);
      interval = { ...boot.interval, ci: standardised === null ? null : std, ciPartial: raw, of: standardised === null ? 'partial' : 'standardised',
        ...(standardised !== null && std.includes(null) ? { limitBelowChance: true } : {}) };
    }
    const warnings = unitWarning(r.anyUnits);
    if (standardised === null) warnings.push('curve_below_chance_over_this_range');
    return { ok: true, analysis: an, focus, range: [hi, lo], partial, standardised, ...(standardised === null ? { standardisedReason: 'curve_below_chance_over_this_range' } : {}),
      chance, largest, standardisation: 'mcclish_1989',
      interval, positive: r.positive, negative: r.negative, direction: r.direction, counts: { positive: r.m, negative: r.n, units: r.m + r.n }, warnings, conventions: CONVENTIONS };
  }

  // options: positive, direction, bootstrap
  function precisionRecall(score, outcome, options) {
    const an = 'precision_recall', opt = asOptions(options);
    const r = read(an, [score], outcome, opt, opt.units);
    if (!r.ok) return r;
    const level = readLevel(an, opt);
    if (typeof level !== 'number') return level;
    const x = r.x[0], y = r.y[0], c = prCurve(x, y);
    const boot = bootstrap(an, opt, level, x, y, (xs, ys) => [prCurve(xs, ys).ap]);
    if (boot.ok === false) return boot;
    const interval = boot.interval && { ...boot.interval, ci: boot.interval.ci[0], of: 'average_precision' };
    return { ok: true, analysis: an, averagePrecision: c.ap, prevalence: r.m / (r.m + r.n), interval,
      curve: { rule: r.direction === 'higher' ? 'positive when score >= threshold' : 'positive when score <= threshold',
        thresholds: c.thresholds.map(t => r.sgn * t), precision: c.precision, recall: c.recall },
      positive: r.positive, negative: r.negative, direction: r.direction, counts: { positive: r.m, negative: r.n, units: r.m + r.n },
      warnings: unitWarning(r.anyUnits), conventions: CONVENTIONS };
  }

  return Object.freeze({ aucDifferencePaired, aucDifferenceIndependent, partialAuc, precisionRecall, conventions: CONVENTIONS });
}
