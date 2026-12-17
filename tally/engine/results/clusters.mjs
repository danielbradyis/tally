// Tally engine, results (clusters): k-means grouping of the rows of a table, and silhouette widths.
// Batch 5 (25 Nov 2026), catalogue row 17.8. MIT, Copyright (c) 2026 Daniel Brady. Lloyd (1982, IEEE Trans Inf Theory
// 28:129) and Rousseeuw (1987, J Comput Appl Math 20:53) from the published descriptions; reference numbers from R
// and scikit-learn, numbers only (test/clusters.test.mjs).
//
//   const C = await load();
//   C.kmeans({ matrix, names }, { k, centres, seed, starts, maxRounds, standardise })
//   C.silhouette({ matrix, groups })      or { distances, groups } with a square table of distances
//
// kmeans: rows are the things grouped, columns the measurements (numbers, none missing). `k` groups, or `centres`
//   (k starting centres, one list per group); with centres given the answer is fully determined and the groups are
//   numbered in the order of the centres. Without centres, `starts` (default 10) sets of k different rows are drawn
//   by Tally's seeded generator (../resampling/rng.mjs, xoshiro128**; options.seed, default 20261125) and the run
//   with the smallest within-group sum of squares is kept; the result says so (startRule, seed, generator), and the
//   same seed always gives the same answer.
//   Method: Lloyd's only. Every row goes to its nearest centre (a tie goes to the earlier centre), the centres are
//   recomputed, until no row moves (as scikit-learn with tolerance 0 and R's kmeans(algorithm = "Lloyd")). R's default
//   method is a different one and can reach a slightly different grouping from the same start; the result says so in
//   `conventions`. options.algorithm may be left out or 'lloyd'; any other value is refused
//   (method_not_offered_use_lloyd).
//   standardise: true puts every column on mean 0, SD 1 (divisor n - 1) first; the centres are still reported in
//   the original units (`centres`) and the sums of squares in the units named by `scale`.
//   The result also holds the silhouette widths of the grouping (Euclidean distance on the same scale).
// silhouette: for each row, a = its mean distance to the other rows of its own group, b = the smallest mean distance
//   to the rows of another group, width = (b - a) / max(a, b); between -1 and 1. A row alone in its group has
//   width 0 (Rousseeuw's rule, as R and scikit-learn). When a and b are both 0 the width is 0.
// Refusals { ok: false, analysis, reason }: matrix_missing, fewer_than_2_rows, row_not_a_list, rows_differ_in_length,
// no_columns, missing_values, values_not_numbers, values_too_large and values_too_small (k-means without standardise:
// the squares of values beyond about 1e140 or below 1e-140 cannot be held), too_many_rows, names_length_differs, groups_number_missing,
// bad_groups_number, groups_must_be_fewer_than_rows, bad_centres, centres_number_differs_from_k, method_not_offered_use_lloyd,
// bad_seed, bad_starts, bad_max_rounds, a_group_got_no_rows_choose_other_centres, fewer_different_rows_than_groups,
// column_has_one_value_cannot_standardise, groups_missing, groups_length_differs, group_label_missing,
// one_group_only, every_row_its_own_group, bad_distances.
// Warnings: did_not_settle_in_the_allowed_rounds, columns_on_very_different_scales_largest_dominates (the largest
// column SD is over 10 times the smallest and standardise is off: consider standardise: true),
// one_group_no_silhouette, some_starts_left_a_group_empty. No result holds NaN or Infinity.
import { createRng, GENERATOR } from '../resampling/rng.mjs';
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';

const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const isMissing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));
const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
const fin = v => typeof v === 'number' && Number.isFinite(v);
export const N_MAX = 1448;          // rows (silhouette takes every pair; as distances.mjs)
export const DEFAULT_SEED = 20261125;
export const DEFAULT_STARTS = 10;

function readMatrix(analysis, input) {
  let M = input, names;
  if (!isList(input)) {
    if (input === null || typeof input !== 'object') return refuse(analysis, 'matrix_missing');
    M = input.matrix !== undefined ? input.matrix : input.rows;
    names = input.names;
  }
  if (!isList(M)) return refuse(analysis, 'matrix_missing');
  if (M.length < 2) return refuse(analysis, 'fewer_than_2_rows');
  if (M.length > N_MAX) return refuse(analysis, 'too_many_rows');
  const X = [];
  for (let i = 0; i < M.length; i++) {
    if (!isList(M[i])) return refuse(analysis, 'row_not_a_list', { row: i + 1 });
    const r = Array.from(M[i]);
    if (r.length !== M[0].length) return refuse(analysis, 'rows_differ_in_length', { row: i + 1 });
    if (!r.length) return refuse(analysis, 'no_columns');
    if (r.some(isMissing)) return refuse(analysis, 'missing_values', { row: i + 1 });
    if (r.some(v => !fin(v))) return refuse(analysis, 'values_not_numbers', { row: i + 1 });
    X.push(r);
  }
  if (names !== undefined && names !== null) {
    if (!isList(names) || names.length !== X.length) return refuse(analysis, 'names_length_differs');
    names = Array.from(names, (v, i) => (isMissing(v) ? 'row ' + (i + 1) : String(v)));
  } else names = X.map((_, i) => 'row ' + (i + 1));
  return { X, names };
}

// ---------------------------------------------------------------- pure pieces (also used by the tests)
const sq = (a, b) => { let s = 0; for (let j = 0; j < a.length; j++) { const d = a[j] - b[j]; s += d * d; } return s; };
function meansOf(X, cl, k) {
  const p = X[0].length, c = Array.from({ length: k }, () => new Array(p).fill(0)), size = new Array(k).fill(0);
  X.forEach((r, i) => { size[cl[i]]++; for (let j = 0; j < p; j++) c[cl[i]][j] += r[j]; });
  for (let l = 0; l < k; l++) if (size[l]) for (let j = 0; j < p; j++) c[l][j] /= size[l];
  return { centres: c, size };
}

/**
 * Lloyd's k-means from given centres. -> { cluster (0-based), centres, rounds, settled } or { empty: true }.
 * A row at the same distance from two centres goes to the earlier one.
 */
export function lloyd(X, start, maxRounds = 100) {
  const n = X.length, k = start.length;
  let centres = start.map(r => r.slice());
  const cl = new Array(n).fill(-1);
  let rounds = 0, settled = false;
  while (rounds < maxRounds) {
    rounds++;
    let moved = false;
    for (let i = 0; i < n; i++) {
      let best = 0, bd = Infinity;
      for (let l = 0; l < k; l++) { const d = sq(X[i], centres[l]); if (d < bd) { bd = d; best = l; } }
      if (cl[i] !== best) { cl[i] = best; moved = true; }
    }
    if (!moved) { settled = true; break; }
    const m = meansOf(X, cl, k);
    if (m.size.some(s => !s)) return { empty: true };
    centres = m.centres;
  }
  return { cluster: cl, centres, rounds, settled };
}

/** Silhouette widths from a square table of distances and 0-based group numbers (k groups). */
export function silhouetteWidths(D, cl, k) {
  const n = cl.length, size = new Array(k).fill(0);
  cl.forEach(g => size[g]++);
  const widths = new Array(n), nearest = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    const sum = new Array(k).fill(0);
    for (let j = 0; j < n; j++) if (j !== i) sum[cl[j]] += D[i][j];
    const own = cl[i];
    if (size[own] === 1) { widths[i] = 0; }
    const a = size[own] > 1 ? sum[own] / (size[own] - 1) : 0;
    let b = Infinity;
    for (let l = 0; l < k; l++) if (l !== own && size[l]) { const v = sum[l] / size[l]; if (v < b) { b = v; nearest[i] = l; } }
    if (size[own] > 1) { const top = Math.max(a, b); widths[i] = top > 0 ? (b - a) / top : 0; }
  }
  const meanPerGroup = size.map((s, l) => { let t = 0; for (let i = 0; i < n; i++) if (cl[i] === l) t += widths[i]; return s ? t / s : null; });
  return { widths, nearest, meanPerGroup, mean: widths.reduce((x, y) => x + y, 0) / n, size };
}
const euclid = X => X.map(a => X.map(b => Math.sqrt(sq(a, b))));
const silhouetteOut = (s, labels) => ({ widths: s.widths, nearestOtherGroup: s.nearest.map(l => (l === null ? null : labels[l])), meanPerGroup: s.meanPerGroup, mean: s.mean });

// the largest absolute value of a table; the centres of a result computed on table / top, turned back to the table's units
const sizeOf = X => { let top = 0; for (const r of X) for (const v of r) top = Math.max(top, Math.abs(v)); return top; };
const rescaled = (r, top) => (r.ok ? { ...r, centres: r.centres.map(c => c.map(v => v * top)) } : r);
export const BIG_VALUE = 1e140, SMALL_VALUE = 1e-140;

export function createClusters() {
  function kmeans(input, options) {
    const an = 'kmeans', o = options || {}, q = readMatrix(an, input);
    if (q.ok === false) return q;
    const { X: raw, names } = q, n = raw.length, p = raw[0].length;
    const algorithm = 'lloyd';
    if (o.algorithm !== undefined && o.algorithm !== null && o.algorithm !== 'lloyd') return refuse(an, 'method_not_offered_use_lloyd');
    const maxRounds = o.maxRounds === undefined || o.maxRounds === null ? 100 : o.maxRounds;
    if (!Number.isInteger(maxRounds) || maxRounds < 1 || maxRounds > 100000) return refuse(an, 'bad_max_rounds');
    const given = o.centres !== undefined && o.centres !== null ? o.centres : o.centers !== undefined && o.centers !== null ? o.centers : null;
    let k = o.k;
    if (given !== null) {
      if (!isList(given) || !given.length || !given.every(r => isList(r) && r.length === p && Array.from(r).every(fin))) return refuse(an, 'bad_centres');
      if (k !== undefined && k !== null && k !== given.length) return refuse(an, 'centres_number_differs_from_k');
      k = given.length;
    }
    if (k === undefined || k === null) return refuse(an, 'groups_number_missing');
    if (!Number.isInteger(k) || k < 1) return refuse(an, 'bad_groups_number');
    if (k >= n) return refuse(an, 'groups_must_be_fewer_than_rows', { rows: n, k });
    // column means and SDs (divisor n - 1)
    const mean = new Array(p).fill(0), sd = new Array(p).fill(0);
    for (const r of raw) for (let j = 0; j < p; j++) mean[j] += r[j] / n;
    for (const r of raw) for (let j = 0; j < p; j++) sd[j] += (r[j] - mean[j]) ** 2 / (n - 1);
    for (let j = 0; j < p; j++) sd[j] = Math.sqrt(sd[j]);
    const standardise = o.standardise === true || o.standardize === true;
    const warnings = [];
    // Extreme magnitudes (review 1, row 12): sums of squares of values beyond about 1e140 (or below 1e-140) cannot be held
    // in a number, so without standardising they are refused by name. Standardised columns have no unit: the table is
    // divided by its largest absolute value first and the centres are turned back at the end.
    const top = sizeOf(raw), extreme = top > BIG_VALUE ? 'values_too_large' : top > 0 && top < SMALL_VALUE ? 'values_too_small' : null;
    if (extreme && !standardise) return refuse(an, extreme);
    if (extreme) return rescaled(kmeans({ matrix: raw.map(r => r.map(v => v / top)), names }, { ...o, centres: given === null ? undefined : Array.from(given, r => Array.from(r, v => v / top)), centers: undefined }), top);
    if (standardise && sd.some(s => !(s > 0))) return refuse(an, 'column_has_one_value_cannot_standardise', { column: sd.findIndex(s => !(s > 0)) + 1 });
    const live = sd.filter(s => s > 0);
    if (!standardise && live.length > 1 && Math.max(...live) > 10 * Math.min(...live)) warnings.push('columns_on_very_different_scales_largest_dominates');
    const to = r => (standardise ? r.map((v, j) => (v - mean[j]) / sd[j]) : Array.from(r)), back = r => (standardise ? r.map((v, j) => v * sd[j] + mean[j]) : r.slice());
    const X = raw.map(to);
    const run = start => (k === 1 ? { cluster: new Array(n).fill(0), centres: meansOf(X, new Array(n).fill(0), 1).centres, rounds: 1, settled: true }
      : lloyd(X, start, maxRounds));
    const within = f => { const w = new Array(k).fill(0); X.forEach((r, i) => { w[f.cluster[i]] += sq(r, f.centres[f.cluster[i]]); }); return w; };
    let fit = null, startRule, seed = null, starts = null, emptyStarts = 0;
    if (given !== null) {
      startRule = 'centres_given';
      fit = run(Array.from(given, to));
      if (fit.empty) return refuse(an, 'a_group_got_no_rows_choose_other_centres');
    } else {
      startRule = 'rows_drawn_by_the_seeded_generator';
      seed = o.seed === undefined || o.seed === null ? DEFAULT_SEED : o.seed;
      if (!Number.isInteger(seed) || seed < 0 || seed >= 4294967296) return refuse(an, 'bad_seed');
      starts = o.starts === undefined || o.starts === null ? DEFAULT_STARTS : o.starts;
      if (!Number.isInteger(starts) || starts < 1 || starts > 10000) return refuse(an, 'bad_starts');
      // one row of each different value, in the order met, so no two starting centres are the same
      const seen = new Set(), distinct = [];
      X.forEach((r, i) => { const key = r.join(','); if (!seen.has(key)) { seen.add(key); distinct.push(i); } });
      if (distinct.length < k) return refuse(an, 'fewer_different_rows_than_groups', { differentRows: distinct.length, k });
      const rng = createRng(seed);
      let best = Infinity;
      for (let s = 0; s < starts; s++) {
        const idx = distinct.slice();
        for (let j = 0; j < k; j++) { const t = j + rng.below(idx.length - j), h = idx[j]; idx[j] = idx[t]; idx[t] = h; }
        const f = run(idx.slice(0, k).map(i => X[i].slice()));
        if (f.empty) { emptyStarts++; continue; }
        const tot = within(f).reduce((a, b) => a + b, 0);
        if (tot < best) { best = tot; fit = f; fit.startRows = idx.slice(0, k).map(i => i + 1); }
      }
      if (!fit) return refuse(an, 'a_group_got_no_rows_choose_other_centres');
      if (emptyStarts) warnings.push('some_starts_left_a_group_empty');
    }
    if (!fit.settled) warnings.push('did_not_settle_in_the_allowed_rounds');
    const withinSS = within(fit), totalWithinSS = withinSS.reduce((a, b) => a + b, 0);
    const grand = meansOf(X, new Array(n).fill(0), 1).centres[0], totalSS = X.reduce((s, r) => s + sq(r, grand), 0);
    const size = new Array(k).fill(0); fit.cluster.forEach(g => size[g]++);
    const labels = Array.from({ length: k }, (_, l) => l + 1);
    let sil = null;
    if (k === 1) warnings.push('one_group_no_silhouette');
    else sil = { distance: 'euclidean', ...silhouetteOut(silhouetteWidths(euclid(X), fit.cluster, k), labels) };
    return { ok: true, analysis: an, unit: 'row', n, columns: p, k, names, algorithm,
      conventions: { method: 'lloyd_every_row_to_its_nearest_centre_then_centres_recomputed_until_no_row_moves', tie: 'earlier_centre',
        starts: given === null ? 'best_of_the_starts_kept_smallest_within_group_sum_of_squares' : 'one_run_from_the_centres_given',
        otherTools: 'r_default_method_can_reach_a_slightly_different_grouping_from_the_same_start' },
      startRule, seed, generator: given === null ? GENERATOR : null,
      starts, startRows: fit.startRows || null, scale: standardise ? 'standardised_mean_0_sd_1' : 'as_given',
      cluster: fit.cluster.map(g => g + 1), size, centres: fit.centres.map(back), withinSS, totalWithinSS, totalSS, betweenSS: totalSS - totalWithinSS,
      rounds: fit.rounds, settled: fit.settled, silhouette: sil, warnings };
  }

  function silhouette(input, options) {
    const an = 'silhouette';
    if (input === null || typeof input !== 'object' || isList(input)) return refuse(an, 'matrix_missing');
    let D, n, names, distance;
    if (input.distances !== undefined && input.distances !== null) {
      const M = input.distances;
      if (!isList(M) || M.length < 2 || !M.every(r => isList(r) && r.length === M.length && Array.from(r).every(v => fin(v) && v >= 0))) return refuse(an, 'bad_distances');
      if (M.length > N_MAX) return refuse(an, 'too_many_rows');
      let top = 0;
      for (const r of M) for (const v of r) top = Math.max(top, v);
      for (let i = 0; i < M.length; i++) { if (M[i][i] !== 0) return refuse(an, 'bad_distances'); for (let j = 0; j < i; j++) if (Math.abs(M[i][j] - M[j][i]) > 1e-9 * top) return refuse(an, 'bad_distances'); }
      D = M; n = M.length; distance = 'given';
      names = input.names;
      if (names !== undefined && names !== null) { if (!isList(names) || names.length !== n) return refuse(an, 'names_length_differs'); names = Array.from(names, String); }
      else names = M.map((_, i) => 'row ' + (i + 1));
    } else {
      const q = readMatrix(an, input);
      if (q.ok === false) return q;
      // widths do not depend on the unit: a table of extreme size is divided by its largest absolute value first (review 1, row 12)
      const top = sizeOf(q.X), X = top > BIG_VALUE || (top > 0 && top < SMALL_VALUE) ? q.X.map(r => r.map(v => v / top)) : q.X;
      D = euclid(X); n = q.X.length; names = q.names; distance = 'euclidean';
    }
    const g = input.groups !== undefined ? input.groups : options && options.groups;
    if (!isList(g)) return refuse(an, 'groups_missing');
    if (g.length !== n) return refuse(an, 'groups_length_differs');
    const labels = [], at = new Map(), cl = new Array(n);
    for (let i = 0; i < n; i++) {
      if (isMissing(g[i]) || g[i] === '') return refuse(an, 'group_label_missing', { row: i + 1 });
      const key = typeof g[i] + ':' + String(g[i]);
      if (!at.has(key)) { at.set(key, labels.length); labels.push(g[i]); }
      cl[i] = at.get(key);
    }
    const k = labels.length;
    if (k < 2) return refuse(an, 'one_group_only');
    if (k === n) return refuse(an, 'every_row_its_own_group');
    const s = silhouetteWidths(D, cl, k);
    return { ok: true, analysis: an, unit: 'row', n, k, names, distance, groups: labels, size: s.size, rule: 'b_minus_a_over_larger_of_a_and_b_row_alone_in_its_group_0',
      ...silhouetteOut(s, labels), warnings: [] };
  }
  return Object.freeze({ kmeans, silhouette });
}

let pending = null;
/** load() -> { kmeans, silhouette }. Nothing to fetch; the promise keeps the shape of the other parts. */
export function load(options = {}) {
  // Nothing here needs WebAssembly, but distribution bytes that are given and cannot be used fail this part as they
  // fail the others (index.mjs TA-E-9: a load with unusable bytes leaves every id unavailable, none half working).
  if (!pending) pending = (options.distBytes ? loadBoost(options.distBytes) : Promise.resolve()).then(() => createClusters()).catch(e => { pending = null; throw e; });
  return pending;
}
