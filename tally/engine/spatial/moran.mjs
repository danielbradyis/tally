// Global spatial autocorrelation, catalogue 20.1a: Moran's I and Geary's C for one value per location, with a
// permutation p value (the planned inference) and the analytic moments as a check. MIT, Copyright (c) 2026 Daniel
// Brady. Written from the published mathematics:
//   Moran's I   I = (n / S0) sum_ij w_ij z_i z_j / sum_i z_i^2, z = x - mean, S0 = sum_ij w_ij; E(I) = -1 / (n - 1)
//               (Moran 1950, Biometrika 37:17; Cliff and Ord 1981, Spatial Processes, ch. 1 and 2).
//   Geary's C   C = ((n - 1) / (2 S0)) sum_ij w_ij (x_i - x_j)^2 / sum_i z_i^2; E(C) = 1; below 1 = neighbours alike
//               (Geary 1954, The Incorporated Statistician 5:115).
//   Variances   under randomisation and under normality, with S1 = (1/2) sum_ij (w_ij + w_ji)^2,
//               S2 = sum_i (w_i. + w_.i)^2 and the kurtosis b2 = n sum z^4 / (sum z^2)^2 (Cliff and Ord 1981, p. 21, 46).
//   Permutation the values are re-dealt over the locations; pseudo p = (R + 1) / (M + 1), R = orderings at least as
//               extreme as the data (Anselin 1995; Pebesma and Bivand 2023, Spatial Data Science, ch. 15), M = 9,999
//               by default; with few locations every one of the n! orderings is scored and p = R / n! is exact.
//   Weights     a table fixed before the analysis; row-standardised by default (each row sums to 1, then S0 = n).
// Draws come from the engine's seeded generator (resampling/rng.mjs). createSpatial({ dist }): dist is the loaded
// distributions module. Results are { ok: true, analysis, ... } or { ok: false, analysis, reason }; no NaN, no throw on data.
import { createRng, GENERATOR } from '../resampling/rng.mjs';

const ANALYSIS = 'spatial.autocorrelation', WEIGHTS_ANALYSIS = 'spatial.weights';
const TIE_TOL = 1e-9; // as resampling/permutation.mjs
const EXACT_LIMIT = 1000000; // orderings scored exhaustively up to this many (9 locations: 362,880)
const EXACT_CEILING = 1e7, PERMUTATION_CEILING = 1e6, MOST_LOCATIONS = 5000;
const WORK_BUDGET = 2e10; // links x orderings a run may score: about a minute; a dense table of about 1,400 locations at the default M
const VARIANCE_FLOOR = 1e-12; // below this a variance is rounding: the statistic cannot vary
const OPTIONS = ['style', 'permutations', 'seed', 'alternative', 'exactLimit'];
const CONVENTIONS = Object.freeze({
  weights: 'the weights table is fixed before the analysis; style W divides each row by its sum (the default), style B uses the table as given; a location with no neighbour is refused',
  permutation: 'the p value to report: values re-dealt over the locations, p = (R + 1) / (M + 1) with M = 9,999 by default and the seed recorded; with few locations all orderings are scored and p is exact',
  alternative: 'positive = neighbours alike (I above its expectation, C below 1); negative = neighbours unlike; two-sided = twice the smaller of the two, at most 1',
  analytic: 'z and pAnalytic use the randomisation variance and a normal curve; a check on the permutation p, not a replacement (the normal curve can be far too optimistic)',
  trend: 'a trend or a missing covariate also gives a positive Moran\'s I; this test is not valid on the residuals of a fitted model (they are not exchangeable and their expected I is not -1 / (n - 1): Cliff and Ord 1981, ch. 8), and the residual test is not offered yet',
  planned: 'Moran\'s I is the planned test; Geary\'s C is given in support and is not a second test of the same hypothesis',
  rates: 'rates or proportions with unequal denominators have unequal variances and need another test (Assuncao and Reis 1999); this one treats every location alike',
  units: 'one value per location; repeat readings at a location are averaged first (aggregateByLocation)',
});
const WEIGHT_CONVENTIONS = Object.freeze({
  distance: 'straight-line distance between the coordinates as given: right for a plane (plate, field, projected map), wrong for latitude and longitude in degrees',
  band: 'distance band: two locations are neighbours when their distance is at most the threshold',
  knn: 'k nearest: each location takes its k closest; when the k-th and the next are equally far the first in the order of the rows is taken and a warning is given',
  grid: 'grid cells in row order; rook = shared edge, queen = shared edge or corner',
});
const isMissing = e => e === null || e === undefined || e === '' || (typeof e === 'number' && Number.isNaN(e));
const isNumber = e => typeof e === 'number' && Number.isFinite(e);
const zeros = n => Array.from({ length: n }, () => new Array(n).fill(0));

export function createSpatial({ dist } = {}) {
  if (!dist) throw new Error('createSpatial needs the distributions module: createSpatial({ dist })');
  const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });
  const refuseW = (reason, extra = {}) => ({ ok: false, analysis: WEIGHTS_ANALYSIS, reason, ...extra });

  function describeTable(type, matrix, warnings) {
    const n = matrix.length, isolated = [];
    let links = 0, symmetric = true;
    for (let i = 0; i < n; i++) {
      let row = 0;
      for (let j = 0; j < n; j++) { row += matrix[i][j]; if (matrix[i][j] !== matrix[j][i]) symmetric = false; }
      links += row;
      if (row === 0) isolated.push(i);
    }
    if (isolated.length) warnings.push('a_location_has_no_neighbours');
    return { ok: true, analysis: WEIGHTS_ANALYSIS, type, n, links, symmetric, isolated, matrix, warnings, conventions: WEIGHT_CONVENTIONS };
  }

  // gridNeighbours(rows, cols, 'rook' | 'queen'): cells in row order (row 1 left to right, then row 2, ...).
  function gridNeighbours(rows, cols, type = 'rook') {
    if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1) return refuseW('rows_and_columns_must_be_whole_numbers_of_1_or_more');
    if (type !== 'rook' && type !== 'queen') return refuseW('unknown_neighbour_type');
    if (rows * cols > MOST_LOCATIONS) return refuseW('too_many_locations', { most: MOST_LOCATIONS });
    const n = rows * cols, m = zeros(n);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if ((dr === 0 && dc === 0) || (type === 'rook' && dr !== 0 && dc !== 0)) continue;
      const r2 = r + dr, c2 = c + dc;
      if (r2 >= 0 && r2 < rows && c2 >= 0 && c2 < cols) m[r * cols + c][r2 * cols + c2] = 1;
    }
    return describeTable(type, m, []);
  }

  function readCoordinates(coords) {
    if (!Array.isArray(coords)) return { error: 'coordinates_must_be_a_list' };
    const d = coords.length > 0 && Array.isArray(coords[0]) ? coords[0].length : 0;
    if (d < 1) return { error: 'coordinates_must_be_numbers' };
    for (const p of coords) if (!Array.isArray(p) || p.length !== d || !p.every(isNumber)) return { error: 'coordinates_must_be_numbers' };
    return { d };
  }
  const keyOf = p => p.map(v => (v === 0 ? 0 : v)).join(','); // -0 and 0 are one place

  // neighboursFromCoordinates(coords, { type: 'knn', k } | { type: 'distance', threshold }): straight-line distance.
  function neighboursFromCoordinates(coords, options = {}) {
    const c = readCoordinates(coords);
    if (c.error) return refuseW(c.error);
    const { type, k, threshold } = options || {};
    if (type !== 'knn' && type !== 'distance') return refuseW('unknown_neighbour_type');
    const n = coords.length;
    if (n > MOST_LOCATIONS) return refuseW('too_many_locations', { most: MOST_LOCATIONS });
    if (new Set(coords.map(keyOf)).size < n) return refuseW('several_values_at_one_location_average_them_first');
    if (type === 'knn' && (!Number.isInteger(k) || k < 1 || k > n - 1)) return refuseW('k_must_be_a_whole_number_from_1_to_n_minus_1');
    if (type === 'distance' && !(isNumber(threshold) && threshold > 0)) return refuseW('threshold_must_be_a_positive_number');
    // squared distances of the coordinates as given, so that a point exactly at the threshold, and exact ties, stay
    // exact; divided by a power of two first only when the squares would leave the range of a number
    let largest = 0;
    for (const p of coords) for (const v of p) largest = Math.max(largest, Math.abs(v));
    if (type === 'distance') largest = Math.max(largest, threshold);
    const scale = largest > 1e150 ? 2 ** Math.floor(Math.log2(largest)) : 1;
    const d2 = (a, b) => { let s = 0; for (let t = 0; t < a.length; t++) { const e = a[t] / scale - b[t] / scale; s += e * e; } return s; };
    const m = zeros(n), warnings = [];
    let tied = false;
    const limit = type === 'distance' ? (threshold / scale) * (threshold / scale) : 0;
    for (let i = 0; i < n; i++) {
      if (type === 'distance') { for (let j = 0; j < n; j++) if (j !== i && d2(coords[i], coords[j]) <= limit) m[i][j] = 1; continue; }
      const others = [];
      for (let j = 0; j < n; j++) if (j !== i) others.push([d2(coords[i], coords[j]), j]);
      others.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      for (let t = 0; t < k; t++) m[i][others[t][1]] = 1;
      if (k < others.length && others[k][0] === others[k - 1][0]) tied = true;
    }
    if (tied) warnings.push('tied_distances_at_the_kth_neighbour_first_in_order_taken');
    return describeTable(type, m, warnings);
  }

  // aggregateByLocation(values, coords): one mean per distinct place, in order of first appearance.
  function aggregateByLocation(values, coords) {
    if (!Array.isArray(values)) return refuseW('values_must_be_a_list');
    const c = readCoordinates(coords);
    if (c.error) return refuseW(c.error);
    if (values.length !== coords.length) return refuseW('values_and_coordinates_must_have_the_same_length');
    const groups = new Map();
    let missing = 0, readings = 0;
    for (let i = 0; i < values.length; i++) {
      const key = keyOf(coords[i]);
      if (!groups.has(key)) groups.set(key, { p: coords[i].slice(), v: [] });
      if (isMissing(values[i])) { missing++; continue; }
      if (!isNumber(values[i])) return refuseW('values_must_be_numbers');
      groups.get(key).v.push(values[i]); readings++;
    }
    const out = [], places = [], warnings = [];
    let averaged = false;
    for (const g of groups.values()) {
      if (g.v.length === 0) return refuseW('a_location_has_no_value');
      if (g.v.length > 1) averaged = true;
      let big = 0;
      for (const v of g.v) big = Math.max(big, Math.abs(v));
      const s = big > 0 ? big : 1;
      out.push(g.v.length === 1 ? g.v[0] : g.v.reduce((t, v) => t + v / s, 0) / g.v.length * s); places.push(g.p);
    }
    if (missing > 0) warnings.push('missing_values_left_out');
    if (averaged) warnings.push('values_averaged_within_location');
    return { ok: true, analysis: WEIGHTS_ANALYSIS, n: out.length, readings, missing, values: out, coords: places, warnings };
  }

  // autocorrelation(values, weights, { style = 'W', permutations = 9999, seed, alternative = 'positive', exactLimit })
  function autocorrelation(values, weights, options = {}) {
    if (options === null) options = {};
    if (typeof options !== 'object' || Array.isArray(options)) return refuse('options_must_be_an_object');
    const extra = Object.keys(options).filter(k => !OPTIONS.includes(k));
    if (extra.length) return refuse('unknown_option', { options: extra });
    const { style = 'W', permutations = 9999, seed, alternative = 'positive', exactLimit = EXACT_LIMIT } = options;
    if (!Array.isArray(values)) return refuse('values_must_be_a_list');
    for (const e of values) {
      if (isMissing(e)) return refuse('missing_values_not_allowed_one_value_per_location');
      if (!isNumber(e)) return refuse('values_must_be_numbers');
    }
    const n = values.length;
    if (n > MOST_LOCATIONS) return refuse('too_many_locations', { most: MOST_LOCATIONS });
    if (!Array.isArray(weights) || weights.length !== n || !weights.every(r => Array.isArray(r) && r.length === n)) return refuse('weights_must_be_a_square_table_matching_the_values');
    if (n < 4) return refuse('too_few_values', { n, needed: 4 });
    if (style !== 'W' && style !== 'B') return refuse('unknown_style');
    if (!['positive', 'negative', 'two-sided'].includes(alternative)) return refuse('unknown_alternative');
    if (!Number.isInteger(permutations) || permutations < 0) return refuse('permutations_must_be_a_whole_number_of_0_or_more');
    if (!(Number.isInteger(exactLimit) && exactLimit >= 0)) return refuse('exactLimit_must_be_a_whole_number_of_0_or_more');
    if (exactLimit > EXACT_CEILING) return refuse('exactLimit_too_large', { most: EXACT_CEILING });
    if (permutations > PERMUTATION_CEILING) return refuse('too_many_permutations', { most: PERMUTATION_CEILING });
    if (seed !== undefined && seed !== null && (!Number.isInteger(seed) || seed < 0 || seed > 4294967295)) return refuse('seed_must_be_a_whole_number_from_0_to_4294967295');
    if (values.every(v => v === values[0])) return refuse('values_are_constant');

    // weights: checked, scaled so the largest is 1 (style B results do not depend on their unit), row-standardised for W
    let wMax = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = weights[i][j];
      if (!isNumber(v) || v < 0) return refuse('weights_must_be_non_negative_numbers');
      if (i === j && v !== 0) return refuse('a_location_cannot_be_its_own_neighbour');
      if (v > wMax) wMax = v;
    }
    const w = new Float64Array(n * n), rowSum = new Float64Array(n), colSum = new Float64Array(n);
    let symmetric = true;
    for (let i = 0; i < n; i++) {
      // style W: the row is divided by its own largest weight first, so its size never matters; style B: by the largest of all
      let top = 0;
      for (let j = 0; j < n; j++) { if (weights[i][j] > top) top = weights[i][j]; if (weights[i][j] !== weights[j][i]) symmetric = false; }
      if (!(top > 0)) return refuse('a_location_has_no_neighbours', { location: i });
      const unit = style === 'W' ? top : wMax;
      let s = 0;
      for (let j = 0; j < n; j++) s += weights[i][j] / unit;
      for (let j = 0; j < n; j++) w[i * n + j] = style === 'W' ? weights[i][j] / unit / s : weights[i][j] / unit;
    }
    let S0 = 0, S1 = 0, S2 = 0;
    const from = [], to = [], wt = []; // the links, for the permutations
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = w[i * n + j];
      if (v !== 0) { from.push(i); to.push(j); wt.push(v); rowSum[i] += v; colSum[j] += v; S0 += v; }
      if (j > i) { const t = v + w[j * n + i]; S1 += t * t; }
    }
    for (let i = 0; i < n; i++) S2 += (rowSum[i] + colSum[i]) * (rowSum[i] + colSum[i]);

    // values: centred in units of their largest absolute deviation
    let big = 0;
    for (const v of values) big = Math.max(big, Math.abs(v));
    const mean = values.reduce((s, v) => s + v / big, 0) / n;
    let z = values.map(v => v / big - mean), dev = 0;
    for (const v of z) dev = Math.max(dev, Math.abs(v));
    if (!(dev > 0)) return refuse('values_are_constant');
    z = z.map(v => v / dev);
    let m2 = 0, m4 = 0;
    for (const v of z) { m2 += v * v; m4 += v * v * v * v; }
    const b2 = n * m4 / (m2 * m2), L = wt.length;
    const score = (order) => { // numerators of I and C for the values dealt in this order
      let a = 0, c = 0;
      for (let t = 0; t < L; t++) { const zi = z[order[from[t]]], zj = z[order[to[t]]]; a += wt[t] * zi * zj; c += wt[t] * (zi - zj) * (zi - zj); }
      return [a, c];
    };
    const order = Array.from({ length: n }, (_, i) => i);
    const [numI, numC] = score(order);
    const unitI = S0 * m2 / n, unitC = 2 * S0 * m2 / (n - 1); // the numerators at I = 1 and at C = 1
    const I = numI / unitI, C = numC / unitC, EI = -1 / (n - 1);
    const s02 = S0 * S0, n2 = n * n;
    const varIN = (n2 * S1 - n * S2 + 3 * s02) / ((n2 - 1) * s02) - EI * EI;
    const varIR = (n * ((n2 - 3 * n + 3) * S1 - n * S2 + 3 * s02) - b2 * ((n2 - n) * S1 - 2 * n * S2 + 6 * s02)) / ((n - 1) * (n - 2) * (n - 3) * s02) - EI * EI;
    const varCN = ((2 * S1 + S2) * (n - 1) - 4 * s02) / (2 * (n + 1) * s02);
    const varCR = ((n - 1) * S1 * (n2 - 3 * n + 3 - (n - 1) * b2) - 0.25 * (n - 1) * S2 * (n2 + 3 * n - 6 - (n2 - n + 2) * b2) + s02 * (n2 - 3 - (n - 1) * (n - 1) * b2)) / (n * (n - 2) * (n - 3) * s02);
    let fixed = false; // a variance of (rounding) zero: the statistic takes one value whatever the order
    const zOf = (diff, v) => (v >= VARIANCE_FLOOR && Number.isFinite(v) ? diff / Math.sqrt(v) : null);
    const pOf = (zv) => (zv === null ? null : alternative === 'positive' ? dist.norm_sf(zv) : alternative === 'negative' ? dist.norm_cdf(zv) : Math.min(1, 2 * dist.norm_sf(Math.abs(zv))));
    const keep = v => { if (!Number.isFinite(v)) return null; if (v < VARIANCE_FLOOR) { fixed = true; return 0; } return v; };
    // z is signed so that a positive z means positive autocorrelation for both statistics
    const zI = zOf(I - EI, varIR), zC = zOf(1 - C, varCR);

    // permutations
    let permI = null, permC = null;
    const warnings = [];
    if (permutations > 0) {
      let orderings = 1, exact = true;
      for (let t = 2; t <= n; t++) { orderings *= t; if (orderings > exactLimit) { exact = false; break; } }
      if (orderings > exactLimit) exact = false;
      if ((exact ? orderings : permutations) * L > WORK_BUDGET) return refuse('run_too_long_fewer_permutations_or_links_needed', { links: L, orderings: exact ? orderings : permutations });
      const tolI = TIE_TOL * Math.max(Math.abs(numI), unitI), tolC = TIE_TOL * Math.max(Math.abs(numC), unitC);
      let iGE = 0, iLE = 0, cLE = 0, cGE = 0, total = 0, rng = null;
      // the largest and smallest value each statistic takes over the orderings, and how many orderings reach it (ties
      // within the same tolerance): the smallest p the exact test can give is that count over the orderings
      const extI = { max: -Infinity, nMax: 0, min: Infinity, nMin: 0 }, extC = { max: -Infinity, nMax: 0, min: Infinity, nMin: 0 };
      const see = (e, v, tol) => {
        if (v > e.max + tol) { e.max = v; e.nMax = 1; } else if (v >= e.max - tol) e.nMax++;
        if (v < e.min - tol) { e.min = v; e.nMin = 1; } else if (v <= e.min + tol) e.nMin++;
      };
      const tally = (o) => { const [a, c] = score(o); if (a >= numI - tolI) iGE++; if (a <= numI + tolI) iLE++; if (c <= numC + tolC) cLE++; if (c >= numC - tolC) cGE++; total++; see(extI, a, tolI); see(extC, c, tolC); };
      if (exact) { // Heap's algorithm: every ordering once, the observed one included
        const o = order.slice(), stack = new Array(n).fill(0);
        tally(o);
        let i = 1;
        while (i < n) {
          if (stack[i] < i) { const s = i % 2 === 0 ? 0 : stack[i], t = o[s]; o[s] = o[i]; o[i] = t; tally(o); stack[i]++; i = 1; } else { stack[i] = 0; i++; }
        }
      } else {
        if (seed === undefined || seed === null) return refuse('seed_needed_for_the_permutations');
        rng = createRng(seed);
        const o = order.slice();
        for (let r = 0; r < permutations; r++) { rng.shuffle(o); tally(o); }
      }
      const finish = (ge, le, mostPos, mostNeg) => { // ge, le: counts towards 'positive' and 'negative'; mostPos, mostNeg: orderings at that extreme
        const p1 = exact ? ge / total : (ge + 1) / (total + 1), p2 = exact ? le / total : (le + 1) / (total + 1);
        const count = alternative === 'positive' ? ge : alternative === 'negative' ? le : Math.min(ge, le);
        const p = alternative === 'positive' ? p1 : alternative === 'negative' ? p2 : Math.min(1, 2 * Math.min(p1, p2));
        // Monte Carlo standard error of the p that is reported; a two-sided p is twice a one-sided one, so is its error
        const se = q => Math.sqrt(q * (1 - q) / total);
        const mcSe = exact ? 0 : alternative === 'positive' ? se(p1) : alternative === 'negative' ? se(p2) : 2 * se(Math.min(p1, p2));
        // the smallest p this test can give: one-sided, the orderings tied at the extreme over all orderings (exact) or
        // 1 / (M + 1) (Monte Carlo); two-sided, twice the smaller one-sided value, as p itself is
        const low1 = exact ? mostPos / total : 1 / (total + 1), low2 = exact ? mostNeg / total : 1 / (total + 1);
        const smallestP = alternative === 'positive' ? low1 : alternative === 'negative' ? low2 : Math.min(1, 2 * Math.min(low1, low2));
        return { method: exact ? 'exact' : 'monte-carlo', permutations: total, count, p, mcSe,
          smallestP, seed: exact ? null : seed, generator: exact ? null : GENERATOR };
      };
      permI = finish(iGE, iLE, extI.nMax, extI.nMin); permC = finish(cLE, cGE, extC.nMin, extC.nMax);
      if (exact && total < 1000) warnings.push('few_orderings_smallest_possible_p_is_large');
    } else warnings.push('no_permutations_analytic_values_only');
    if (!symmetric) warnings.push('weights_are_not_symmetric');
    const moranVar = [keep(varIR), keep(varIN)], gearyVar = [keep(varCR), keep(varCN)];
    if (fixed) warnings.push('statistic_cannot_vary_with_these_weights_and_values');
    let S0shown = style === 'W' ? S0 : S0 * wMax;
    if (!Number.isFinite(S0shown)) { S0shown = null; warnings.push('a_value_is_too_large_or_too_small_to_show'); }
    return {
      ok: true, analysis: ANALYSIS, n, style, alternative, links: L, S0: S0shown,
      moran: { I, expected: EI, varianceRandomisation: moranVar[0], varianceNormality: moranVar[1], z: zI, zNormality: zOf(I - EI, varIN), pAnalytic: pOf(zI), permutation: permI },
      geary: { C, expected: 1, varianceRandomisation: gearyVar[0], varianceNormality: gearyVar[1], z: zC, zNormality: zOf(1 - C, varCN), pAnalytic: pOf(zC), permutation: permC },
      warnings, conventions: CONVENTIONS,
    };
  }

  return { autocorrelation, gridNeighbours, neighboursFromCoordinates, aggregateByLocation };
}
