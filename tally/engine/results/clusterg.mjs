// Tally engine, results (clusterg): Hedges' g for a cluster-randomised trial with its variance, and the
// Cox index for a binary outcome (catalogue row 6.9; 26 November 2026). MIT, Copyright (c) 2026 Daniel Brady.
//
// Written from the published mathematics (no program was consulted):
//   Hedges LV (2007) Effect sizes in cluster-randomized designs. J Educ Behav Stat 32: 341-370: the effect
//     size standardised by the TOTAL (individual-level) standard deviation when whole clusters were assigned,
//     the cluster sizes and the intraclass correlation (ICC) being known.
//   What Works Clearinghouse (2022) Procedures and Standards Handbook, version 5.0, appendix E: equations
//     E.20 (g), E.21 (degrees of freedom), E.22 (design effect), E.23 (standard error), E.36 to E.38 (Cox index).
//   Cox DR (1970) Analysis of Binary Data; Sanchez-Meca J, Marin-Martinez F, Chacon-Moscoso S (2003)
//     Effect-size indices for dichotomized outcomes in meta-analysis. Psychol Methods 8: 448-467:
//     d = ln(odds ratio) / 1.65, variance (1/a + 1/b + 1/c + 1/d) / 1.65^2.
//
// THE UNIT. Clusters (cages, classrooms, litters) were assigned to the arms; individuals were measured. The
// standard deviation is the pooled one of INDIVIDUALS inside each arm, clusters ignored. The ICC is not
// estimated here: it must be given, and without it the result is refused, because the variance cannot be
// right without it. Clusters given as individuals (every cluster of size 1) are refused too: that is the
// two-group Hedges' g of basic.mjs, and calling it a cluster result would hide the clustering.
//
// The mathematics, total variance 1, ICC rho, arm sizes N_T and N_C, N = N_T + N_C, cluster sizes n_i:
//   B = sum over arms of (N_arm - sum n_i^2 / N_arm)
//   A = sum over arms of (sum n_i^2 - 2 sum n_i^3 / N_arm + (sum n_i^2)^2 / N_arm^2)
//   gamma = [(N - 2) - rho (N - 2 - B)] / (N - 2)                  E[S^2] / total variance
//   h = [(N - 2) - rho (N - 2 - B)]^2 / [(N - 2)(1 - rho)^2 + A rho^2 + 2 B rho (1 - rho)]
//   d = (difference / S) sqrt(gamma);  g = J(h) d,  J(h) = Gamma(h/2) / (sqrt(h/2) Gamma((h - 1)/2))
//   Var[d] = (1 - rho)(1/N_T + 1/N_C) + rho (sum n_i^2 / N_T^2 + sum n_i^2 / N_C^2) + d^2 / (2 h)
//   Var[g] = J(h)^2 Var[d]
// With equal cluster sizes n these are Hedges' equation 15 and the handbook's E.20 to E.23 (B = N - 2n,
// A = n (N - 2n), the first variance term (1/N_T + 1/N_C)(1 + (n - 1) rho)). When only the NUMBER of
// clusters is known, n = N / M is used in those equal-size formulas, as the handbook does (sizes: 'average').
//
// Where sources differ. The handbook uses the approximation 1 - 3 / (4h - 1) for J and puts g^2, not d^2,
// in the second variance term; here J is exact and the variance is J^2 Var[d], as everywhere else in the
// engine (the handbook's worked example agrees to its printed 2 decimals). The interval is the normal one,
// g +- 1.96 SE: a large-sample interval. The variance formula is a large-sample one too and runs LOW by about
// 2 / h of itself (the h / (h - 2) of a t distribution that it leaves out): in 200,000 simulated trials a
// design 4.5% low at h = 37, 6.5% at h = 31, 7.5% at h = 27, 13% at h = 10, 3.3% at h = 59, 1.1% at h = 141
// (docs/jobs/hedges-allelic/sim_variance.py; review of ef46dbcbe, finding 7). The estimate itself is unbiased
// there. Below FEW_DF = 40 degrees of freedom (about 5% low or worse) the result carries the warning
// 'few_degrees_of_freedom_variance_runs_low'. h falls with few clusters and a high ICC, whatever the number
// of individuals.
//
// Results are plain objects of numbers and keys, no visible words. A refusal is { ok: false, analysis, reason }.

import { lgamma } from '../glm/glm.mjs';

const LEVEL = 0.95, Z = 1.959963984540054; // normal quantile at 0.975
const COX = 1.65;
export const FEW_DF = 40; // below this h the large-sample variance is about 5% low or worse (2 / h)
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const isMissing = v => v === null || v === undefined || v === '' || v === 'NA' || (typeof v === 'number' && Number.isNaN(v));
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
// Clusters per arm ([m_T, m_C]) or only their total: with one cluster in an arm the effect and that cluster
// cannot be told apart. A total of 3 or fewer always means an arm has one (review of ef46dbcbe, finding 6).
const ONE_CLUSTER = 'one_cluster_in_an_arm_effect_cannot_be_told_from_that_cluster';
const oneClusterArm = clusters => (Array.isArray(clusters) ? clusters.some(m => m === 1) || clusters[0] + clusters[1] <= 3 : clusters <= 3);

/** Hedges' exact small-sample correction for h degrees of freedom (h need not be whole; h > 1). */
export function hedgesJ(h) {
  return Math.exp(lgamma(h / 2) - 0.5 * Math.log(h / 2) - lgamma((h - 1) / 2));
}

/**
 * The pieces that depend only on the design: cluster sizes in each arm and the ICC.
 * sizesT, sizesC: whole numbers >= 1. Returns { N, nT, nC, gamma, df, designEffect, varianceOfDifference }
 * (varianceOfDifference in units of the total variance).
 */
export function clusterDesign(sizesT, sizesC, icc) {
  const arm = s => { let n = 0, s2 = 0, s3 = 0; for (const v of s) { n += v; s2 += v * v; s3 += v * v * v; } return { n, s2, s3 }; };
  const t = arm(sizesT), c = arm(sizesC), N = t.n + c.n;
  const B = (t.n - t.s2 / t.n) + (c.n - c.s2 / c.n);
  const A = (t.s2 - 2 * t.s3 / t.n + t.s2 * t.s2 / (t.n * t.n)) + (c.s2 - 2 * c.s3 / c.n + c.s2 * c.s2 / (c.n * c.n));
  const vD = (1 - icc) * (1 / t.n + 1 / c.n) + icc * (t.s2 / (t.n * t.n) + c.s2 / (c.n * c.n));
  return finishDesign(N, t.n, c.n, A, B, vD, icc);
}
// Only the number of clusters is known: every cluster is taken as N / M individuals (handbook E.20 to E.23).
function averageDesign(nT, nC, M, icc) {
  const N = nT + nC, n = N / M;
  return finishDesign(N, nT, nC, n * (N - 2 * n), N - 2 * n, (1 / nT + 1 / nC) * (1 + (n - 1) * icc), icc);
}
function finishDesign(N, nT, nC, A, B, vD, icc) {
  const e = (N - 2) - icc * (N - 2 - B), v = (N - 2) * (1 - icc) * (1 - icc) + A * icc * icc + 2 * B * icc * (1 - icc);
  return { N, nT, nC, gamma: e / (N - 2), df: e * e / v, designEffect: vD / (1 / nT + 1 / nC), varianceOfDifference: vD };
}

const readIcc = (analysis, icc) => {
  if (isMissing(icc)) return refuse(analysis, 'icc_missing');
  if (!fin(icc) || icc < 0 || icc >= 1) return refuse(analysis, 'icc_not_from_0_to_below_1');
  return null;
};
const sizesOk = s => Array.isArray(s) && s.length > 0 && s.every(v => Number.isInteger(v) && v >= 1);

// One arm of the summary route -> { n, sizes | null, clusters | null, mean, sd } or a refusal key.
function readArm(a) {
  if (!isObj(a)) return 'arm_missing';
  let sizes = null, clusters = null, n = a.n;
  if (a.clusterSizes !== undefined && a.clusterSizes !== null) {
    if (!sizesOk(a.clusterSizes)) return 'cluster_sizes_not_whole_numbers';
    sizes = Array.from(a.clusterSizes);
    const total = sizes.reduce((s, v) => s + v, 0);
    if (!isMissing(n) && n !== total) return 'n_differs_from_cluster_sizes';
    n = total;
  } else if (!isMissing(a.clusters)) {
    if (!Number.isInteger(a.clusters) || a.clusters < 1) return 'clusters_not_a_whole_number';
    clusters = a.clusters;
  }
  if (isMissing(n)) return 'n_missing';
  if (!Number.isInteger(n) || n < 1) return 'n_not_a_whole_number';
  if (clusters !== null && clusters > n) return 'more_clusters_than_individuals';
  if (!isMissing(a.mean) && !fin(a.mean)) return 'mean_not_a_number';
  if (!isMissing(a.sd) && !(fin(a.sd) && a.sd >= 0)) return 'sd_not_a_number';
  return { n, sizes, clusters, mean: isMissing(a.mean) ? null : a.mean, sd: isMissing(a.sd) ? null : a.sd };
}

// Raw rows -> the same summary. One row is one individual; the cluster label says which cage it was in.
function fromRows(analysis, input) {
  const { values, arm, cluster } = input;
  if (!Array.isArray(values) || !values.length) return refuse(analysis, 'values_missing');
  if (!Array.isArray(cluster)) return refuse(analysis, 'cluster_labels_missing');
  if (!Array.isArray(arm)) return refuse(analysis, 'arm_labels_missing');
  if (arm.length !== values.length || cluster.length !== values.length) return refuse(analysis, 'lengths_differ');
  const key = v => (isMissing(v) || (typeof v === 'number' && !Number.isFinite(v)) ? '' : String(v).trim());
  const arms = new Map(), where = new Map();
  let left = 0;
  for (let i = 0; i < values.length; i++) {
    const a = key(arm[i]), c = key(cluster[i]);
    if (a === '') return refuse(analysis, 'arm_label_missing', { row: i + 1 });
    if (c === '') return refuse(analysis, 'cluster_label_missing', { row: i + 1 });
    if (where.has(c) && where.get(c) !== a) return refuse(analysis, 'cluster_in_both_arms', { cluster: c });
    where.set(c, a);
    if (!arms.has(a)) arms.set(a, { name: a, n: 0, sum: 0, ss: 0, clusters: new Map(), y: [] });
    if (isMissing(values[i])) { left++; continue; }
    if (!fin(values[i])) return refuse(analysis, 'values_not_numbers', { row: i + 1 });
    const g = arms.get(a); g.y.push(values[i]); g.clusters.set(c, (g.clusters.get(c) || 0) + 1);
  }
  if (arms.size !== 2) return refuse(analysis, 'two_arms_needed', { arms: arms.size });
  let order = [...arms.keys()];
  if (input.order !== undefined && input.order !== null) {
    const o = Array.isArray(input.order) ? input.order.map(key) : [];
    if (o.length !== 2 || o[0] === o[1] || !o.every(k => arms.has(k))) return refuse(analysis, 'order_does_not_name_the_two_arms');
    order = o;
  }
  const out = order.map(k => {
    const g = arms.get(k), n = g.y.length;
    if (!n) return null;
    const mean = g.y.reduce((s, v) => s + v, 0) / n, ss = g.y.reduce((s, v) => s + (v - mean) * (v - mean), 0);
    return { name: g.name, n, sizes: [...g.clusters.values()], clusters: null, mean, ss };
  });
  if (out.some(a => a === null)) return refuse(analysis, 'an_arm_has_no_values');
  const N = out[0].n + out[1].n;
  if (N < 3) return refuse(analysis, 'too_few_individuals');
  return { arms: out, difference: out[0].mean - out[1].mean, sd: Math.sqrt((out[0].ss + out[1].ss) / (N - 2)), left, names: order };
}

/**
 * Hedges' g of a cluster-randomised trial, standardised by the total (individual-level) SD.
 * Summary route: { treatment: { mean, sd, n, clusterSizes | clusters }, control: { ... }, icc }
 *   (or `difference` and the pooled `sd` at the top level instead of the arms' means and SDs; `clusters` at
 *   the top level is the total number of clusters). clusterSizes: individuals in each cluster (exact
 *   unequal-size formulas); clusters: only how many there were (equal-size formulas at the average size).
 * Row route: { values, arm, cluster, icc, order } - one row for each individual, two arm labels, the cluster
 *   label of each row; order names [treatment, control] (default: order of first appearance).
 * Returns { ok, analysis: 'clusterg', estimate (g), d, se, variance, ci, level, df (h), correction (J),
 *   clusterCorrection (sqrt gamma), designEffect, difference, sd, icc, n: [N_T, N_C], clusters: [m_T, m_C] or
 *   the total, sizes: 'given' | 'average', of, conventions, warnings }, the estimate treatment minus control.
 */
export function clusterG(input, options = {}) {
  const analysis = 'clusterg';
  if (!isObj(input)) return refuse(analysis, 'input_missing');
  const icc = input.icc !== undefined ? input.icc : options.icc;
  const badIcc = readIcc(analysis, icc);
  if (badIcc) return badIcc;
  const warnings = [];
  let T, C, difference, sd, of = ['treatment', 'control'];
  if (input.values !== undefined) {
    const r = fromRows(analysis, input);
    if (r.ok === false) return r;
    [T, C] = r.arms; difference = r.difference; sd = r.sd; of = r.names;
    if (r.left) warnings.push('missing_values_left_out');
  } else {
    T = readArm(input.treatment); C = readArm(input.control);
    if (typeof T === 'string') return refuse(analysis, T, { arm: 'treatment' });
    if (typeof C === 'string') return refuse(analysis, C, { arm: 'control' });
    if (!isMissing(input.difference)) { if (!fin(input.difference)) return refuse(analysis, 'difference_not_a_number'); difference = input.difference; }
    else if (T.mean !== null && C.mean !== null) difference = T.mean - C.mean;
    else return refuse(analysis, 'means_missing');
    const N = T.n + C.n;
    if (N < 3) return refuse(analysis, 'too_few_individuals');
    if (!isMissing(input.sd)) { if (!fin(input.sd)) return refuse(analysis, 'sd_not_a_number'); sd = input.sd; }
    else if (T.sd !== null && C.sd !== null) {
      if ((T.n < 2 && T.sd > 0) || (C.n < 2 && C.sd > 0)) return refuse(analysis, 'sd_of_one_individual');
      sd = Math.sqrt(((T.n - 1) * T.sd * T.sd + (C.n - 1) * C.sd * C.sd) / (N - 2));
    } else return refuse(analysis, 'sd_missing');
  }
  if (!(sd > 0)) return refuse(analysis, 'sd_not_positive');

  let design, sizes, clusters;
  if (T.sizes && C.sizes) {
    if (T.sizes.every(v => v === 1) && C.sizes.every(v => v === 1)) return refuse(analysis, 'clusters_given_as_individuals');
    design = clusterDesign(T.sizes, C.sizes, icc); sizes = 'given'; clusters = [T.sizes.length, C.sizes.length];
  } else {
    let M = null;
    if (T.clusters !== null && C.clusters !== null) { M = T.clusters + C.clusters; clusters = [T.clusters, C.clusters]; }
    else if (input.values === undefined && !isMissing(input.clusters)) {
      if (!Number.isInteger(input.clusters) || input.clusters < 2) return refuse(analysis, 'clusters_not_a_whole_number');
      M = input.clusters; clusters = M;
    } else if (T.sizes || C.sizes || T.clusters !== null || C.clusters !== null) return refuse(analysis, 'clusters_needed_for_both_arms');
    else return refuse(analysis, 'clusters_missing');
    if (M > T.n + C.n) return refuse(analysis, 'more_clusters_than_individuals');
    if (M === T.n + C.n) return refuse(analysis, 'clusters_given_as_individuals');
    design = averageDesign(T.n, C.n, M, icc); sizes = 'average';
    warnings.push('cluster_sizes_not_given_average_size_used');
  }
  if (oneClusterArm(clusters)) warnings.push(ONE_CLUSTER);
  if (icc === 0) warnings.push('icc_zero_same_as_independent_individuals');
  if (!(design.gamma > 0) || !(design.df > 1)) return refuse(analysis, 'too_few_degrees_of_freedom', { df: design.df });

  if (design.df < FEW_DF) warnings.push('few_degrees_of_freedom_variance_runs_low');
  const J = hedgesJ(design.df), d = difference / sd * Math.sqrt(design.gamma), g = J * d;
  const variance = J * J * (design.varianceOfDifference + d * d / (2 * design.df)), se = Math.sqrt(variance);
  return {
    ok: true, analysis, kind: 'hedges_g_cluster', estimate: g, d, se, variance, ci: [g - Z * se, g + Z * se], level: LEVEL,
    df: design.df, correction: J, clusterCorrection: Math.sqrt(design.gamma), designEffect: design.designEffect,
    difference, sd, icc, n: [T.n, C.n], clusters, sizes, of,
    conventions: {
      unit: 'clusters were assigned; n counts individuals, clusters counts the assigned units',
      sd: 'pooled SD of individuals inside each arm, clusters ignored (total SD)',
      icc: 'given by the user, not estimated from these data',
      estimate: 'first of `of` minus the second; Hedges 2007 total-variance effect size, exact J on h degrees of freedom',
      variance: 'J^2 [Var(difference) / total variance + d^2 / (2 h)]; large-sample, low by about 2 / h of itself',
      ci: 'normal: estimate +- 1.96 SE (large-sample)',
      sizes: sizes === 'given' ? 'cluster sizes as given (unequal sizes allowed)' : 'only the number of clusters known: every cluster taken as N / M individuals (WWC handbook 5.0, E.20 to E.23)',
    },
    warnings,
  };
}

// One arm of the Cox index -> { events, n, p } or a refusal key.
function readBinaryArm(a) {
  if (!isObj(a)) return 'arm_missing';
  if (isMissing(a.n)) return 'n_missing';
  if (!Number.isInteger(a.n) || a.n < 1) return 'n_not_a_whole_number';
  let events;
  if (!isMissing(a.events)) {
    if (!Number.isInteger(a.events) || a.events < 0) return 'events_not_a_whole_number';
    if (a.events > a.n) return 'more_events_than_individuals';
    events = a.events;
  } else if (!isMissing(a.proportion)) {
    if (!fin(a.proportion) || a.proportion < 0 || a.proportion > 1) return 'proportion_not_from_0_to_1';
    events = a.proportion * a.n;
  } else return 'events_missing';
  return { events, n: a.n, p: events / a.n };
}

/**
 * The Cox index: a standardised difference for a binary outcome, d = ln(odds ratio) / 1.65.
 * input: { treatment: { events, n } or { proportion, n }, control: { ... } }.
 * A cluster-randomised trial: options.cluster = { icc, sizes: [sizesT, sizesC] } (or { icc, clusters: M }),
 * and the variance is multiplied by the design effect (WWC E.38 generalised to unequal sizes); options.clustered = true without
 * it is refused, so individuals of a cluster trial are never read as independent.
 * A cell of 0: 0.5 is added to every cell (named in warnings); the proportions returned stay the observed ones.
 * Returns { ok, analysis: 'coxindex', estimate, se, variance, ci, level, logOddsRatio, oddsRatio,
 *   proportions, n, continuity, designEffect, conventions, warnings }, treatment against control.
 */
export function coxIndex(input, options = {}) {
  const analysis = 'coxindex';
  if (!isObj(input)) return refuse(analysis, 'input_missing');
  const T = readBinaryArm(input.treatment), C = readBinaryArm(input.control);
  if (typeof T === 'string') return refuse(analysis, T, { arm: 'treatment' });
  if (typeof C === 'string') return refuse(analysis, C, { arm: 'control' });
  const warnings = [];
  let designEffect = 1, clustered = false;
  if (options.cluster !== undefined && options.cluster !== null) {
    const cl = options.cluster;
    if (!isObj(cl)) return refuse(analysis, 'cluster_details_missing');
    const badIcc = readIcc(analysis, cl.icc);
    if (badIcc) return badIcc;
    if (cl.sizes !== undefined && cl.sizes !== null) {
      if (!Array.isArray(cl.sizes) || cl.sizes.length !== 2 || !cl.sizes.every(sizesOk)) return refuse(analysis, 'cluster_sizes_not_whole_numbers');
      const tot = s => s.reduce((a, v) => a + v, 0);
      if (tot(cl.sizes[0]) !== T.n || tot(cl.sizes[1]) !== C.n) return refuse(analysis, 'n_differs_from_cluster_sizes');
      if (cl.sizes.every(s => s.every(v => v === 1))) return refuse(analysis, 'clusters_given_as_individuals');
      designEffect = clusterDesign(cl.sizes[0], cl.sizes[1], cl.icc).designEffect;   // WWC E.38 generalised to unequal sizes
      if (oneClusterArm(cl.sizes.map(x => x.length))) warnings.push(ONE_CLUSTER);
    } else if (!isMissing(cl.clusters)) {
      if (!Number.isInteger(cl.clusters) || cl.clusters < 2) return refuse(analysis, 'clusters_not_a_whole_number');
      if (cl.clusters > T.n + C.n) return refuse(analysis, 'more_clusters_than_individuals');
      if (cl.clusters === T.n + C.n) return refuse(analysis, 'clusters_given_as_individuals');
      designEffect = 1 + ((T.n + C.n) / cl.clusters - 1) * cl.icc;
      if (oneClusterArm(cl.clusters)) warnings.push(ONE_CLUSTER);
      warnings.push('cluster_sizes_not_given_average_size_used');
    } else return refuse(analysis, 'clusters_missing');
    clustered = true;
  } else if (options.clustered) return refuse(analysis, 'icc_missing');

  let cells = [T.events, T.n - T.events, C.events, C.n - C.events];
  const continuity = cells.some(v => v === 0);
  if (continuity) { cells = cells.map(v => v + 0.5); warnings.push('zero_cell_half_added_to_every_cell'); }
  const logOddsRatio = Math.log(cells[0] / cells[1]) - Math.log(cells[2] / cells[3]);
  const estimate = logOddsRatio / COX;
  const variance = (1 / cells[0] + 1 / cells[1] + 1 / cells[2] + 1 / cells[3]) / (COX * COX) * designEffect, se = Math.sqrt(variance);
  return {
    ok: true, analysis, kind: 'cox_index', estimate, se, variance, ci: [estimate - Z * se, estimate + Z * se], level: LEVEL,
    logOddsRatio, oddsRatio: Math.exp(logOddsRatio), proportions: [T.p, C.p], n: [T.n, C.n], continuity, designEffect,
    of: ['treatment', 'control'],
    conventions: {
      unit: clustered ? 'clusters were assigned; n counts individuals and the variance carries the design effect' : 'one individual is one independent unit',
      estimate: 'ln(odds ratio) / 1.65, treatment against control (Cox 1970; no small-sample correction, as WWC handbook 5.0 E.36)',
      variance: '(1/a + 1/b + 1/c + 1/d) / 1.65^2' + (clustered ? ' times the design effect (E.38)' : ''),
      ci: 'normal: estimate +- 1.96 SE (large-sample)',
      zeroCell: '0.5 added to every cell when a cell is 0; proportions shown are the observed ones',
    },
    warnings,
  };
}
