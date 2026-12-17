// Tally engine, results (distances): Jaccard, Gower and Mahalanobis distances between the rows of a table.
// Batch 5 (25 Nov 2026), catalogue row 17.9. MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the published
// formulas named beside each part; every number is tested against R (vegan 2.7.8 vegdist, cluster 2.1.8.3 daisy,
// stats::mahalanobis) and SciPy output (numbers only; vegan and cluster are GPL and their code was never read) in
// test/distances.test.mjs. Euclidean and Bray-Curtis distances are in ../multivariate/distance-tests.mjs.
//
//   const D = await load();
//   D.jaccard({ matrix, names }, { form })           form 'presence_absence' (default) or 'abundance'
//   D.gower({ columns, types, levels })              mixed columns, missing values allowed
//   D.mahalanobis({ matrix, names }, { center, cov, from, to })
//
// jaccard: rows of counts or amounts (not negative). presence_absence: 1 - (species in both) / (species in either)
//   (Jaccard 1901). abundance: 1 - sum min(x, y) / sum max(x, y) (Ruzicka 1958; equal to 2B / (1 + B), B = Bray-Curtis,
//   the "jaccard" of R's vegdist). Two rows that are both all zero share nothing and hold nothing: the distance is not
//   defined, returned as null (never 0, never NaN) with the warning two_empty_rows_distance_not_defined and the pairs
//   in `undefinedPairs`. The diagonal is 0.
// gower: columns: { name: [one value per row] }. A column's type is 'numeric' (every value present is a number),
//   'ordered' (its levels are given in `levels`, lowest first) or 'nominal' (anything else); `types` overrides.
//   Per pair of rows and per column: numeric |x - y| / range; ordered |code(x) - code(y)| / range of the codes present
//   (codes 1, 2, ... in the order of `levels`); nominal 0 if equal, 1 if not. The distance is the mean over the columns
//   where both rows have a value (Gower 1971; the missing-value rule and the ordered rule are those of R's daisy).
//   A missing value is null, undefined, NaN or ''. A column with one value only (range 0) adds 0 to every pair, as
//   daisy does (warning column_has_one_value_adds_nothing). A pair with no column in common: null
//   (warning rows_share_no_column_distance_not_defined).
// mahalanobis: sqrt((x - c)' S^-1 (x - c)) of every row from the centre c (default: the column means), S the
//   covariance of the rows with divisor n - 1 (default) or options.cov. Both the distance and its square are returned,
//   each named (R returns the square, SciPy the distance). options.from and options.to (two points) add `pair`.
//   A covariance that is singular, or so close that its factor fails (a column that is a combination of others, a
//   constant column, fewer rows than columns plus one): refused, reason covariance_singular, as R refuses.
//   DIFFERENCE FROM R: stats::mahalanobis refuses only an exactly singular covariance and returns numbers for a
//   nearly singular one; here a nearly singular one is refused too (the factor's 1e-7 rule on the correlation scale
//   in ../multivariate/mat.mjs chol), because those numbers hold few or no correct digits. The refusal carries
//   `rule: 'refused_when_singular_or_nearly_singular'`.
// Refusals { ok: false, analysis, reason }: matrix_missing, fewer_than_2_rows, row_not_a_list, rows_differ_in_length,
// no_columns, missing_values, values_not_numbers, negative_value, too_many_rows, names_length_differs, bad_form,
// columns_missing, columns_differ_in_length, bad_type, levels_missing, value_not_in_levels, column_not_numeric,
// bad_center, bad_cov, bad_point, covariance_singular, nothing_to_measure, column_range_too_large (gower),
// values_too_large and values_too_small (mahalanobis: beyond about 1e140 or below 1e-140). No result holds NaN or Infinity.
import { loadLinalg } from '../linalg/linalg.mjs';
import { maxOf, minOf } from './results.mjs';   // by a loop: Math.max(...list) overflows the call stack above about 125 000 values (1448 rows by 100 columns)
import { createMat, colMeans, centred, cov as covOf, accuracyWarning } from '../multivariate/mat.mjs';

const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const isMissing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));
const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
const fin = v => typeof v === 'number' && Number.isFinite(v);
export const N_MAX = 1448;   // rows (an n by n matrix within 2^21 entries, as ../multivariate/distance-tests.mjs)
const SING = { rule: 'refused_when_singular_or_nearly_singular' };
const square = n => Array.from({ length: n }, () => new Array(n).fill(0));

// input -> { X, names } or a refusal. A list of rows, or { matrix (or rows), names }.
function readMatrix(analysis, input, { minRows = 2, nonNegative = false } = {}) {
  let M = input, names;
  if (!isList(input)) {
    if (input === null || typeof input !== 'object') return refuse(analysis, 'matrix_missing');
    M = input.matrix !== undefined ? input.matrix : input.rows;
    names = input.names;
  }
  if (!isList(M)) return refuse(analysis, 'matrix_missing');
  if (M.length < minRows) return refuse(analysis, 'fewer_than_2_rows');
  if (M.length > N_MAX) return refuse(analysis, 'too_many_rows');
  const X = [];
  for (let i = 0; i < M.length; i++) {
    if (!isList(M[i])) return refuse(analysis, 'row_not_a_list', { row: i + 1 });
    const r = Array.from(M[i]);
    if (r.length !== M[0].length) return refuse(analysis, 'rows_differ_in_length', { row: i + 1 });
    if (!r.length) return refuse(analysis, 'no_columns');
    if (r.some(isMissing)) return refuse(analysis, 'missing_values', { row: i + 1 });
    if (r.some(v => !fin(v))) return refuse(analysis, 'values_not_numbers', { row: i + 1 });
    if (nonNegative && r.some(v => v < 0)) return refuse(analysis, 'negative_value', { row: i + 1 });
    X.push(r);
  }
  if (names !== undefined && names !== null) {
    if (!isList(names) || names.length !== X.length) return refuse(analysis, 'names_length_differs');
    names = Array.from(names, (v, i) => (isMissing(v) ? 'row ' + (i + 1) : String(v)));
  } else names = X.map((_, i) => 'row ' + (i + 1));
  return { X, names };
}

// ---------------------------------------------------------------- pure pieces (also used by the tests)
/** Jaccard distance of two rows, presence or absence; null when neither row holds anything. */
export function jaccardBinary(a, b) {
  let both = 0, either = 0;
  for (let k = 0; k < a.length; k++) { const x = a[k] > 0, y = b[k] > 0; if (x && y) both++; if (x || y) either++; }
  return either ? 1 - both / either : null;
}
/** Abundance Jaccard (Ruzicka) distance 1 - sum min / sum max; null when both rows are all zero. */
export function jaccardAbundance(a, b) {
  let lo = 0, hi = 0;
  for (let k = 0; k < a.length; k++) { lo += Math.min(a[k], b[k]); hi += Math.max(a[k], b[k]); }
  if (!Number.isFinite(hi)) {   // the sum overflows: the distance has no unit, so divide by the largest value first (review 1, row 12)
    let top = 0; for (let k = 0; k < a.length; k++) top = Math.max(top, a[k], b[k]);
    lo = 0; hi = 0;
    for (let k = 0; k < a.length; k++) { lo += Math.min(a[k], b[k]) / top; hi += Math.max(a[k], b[k]) / top; }
  }
  return hi > 0 ? 1 - lo / hi : null;
}

export function createDistances({ la } = {}) {
  const mat = createMat(la);

  function jaccard(input, options) {
    const an = 'jaccard', q = readMatrix(an, input, { nonNegative: true });
    if (q.ok === false) return q;
    const form = options && options.form !== undefined && options.form !== null ? options.form : 'presence_absence';
    if (form !== 'presence_absence' && form !== 'abundance') return refuse(an, 'bad_form');
    const { X, names } = q, n = X.length, D = square(n), undefinedPairs = [], f = form === 'abundance' ? jaccardAbundance : jaccardBinary;
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
      const d = f(X[i], X[j]);
      D[i][j] = D[j][i] = d;
      if (d === null) undefinedPairs.push([names[j], names[i]]);
    }
    return { ok: true, analysis: an, unit: 'row', n, names, form,
      formula: form === 'abundance' ? '1_minus_sum_of_smaller_over_sum_of_larger' : '1_minus_shared_over_present_in_either',
      distances: D, undefinedPairs, warnings: undefinedPairs.length ? ['two_empty_rows_distance_not_defined'] : [] };
  }

  function gower(input, options) {
    const an = 'gower';
    if (input === null || typeof input !== 'object' || isList(input)) return refuse(an, 'columns_missing');
    const cols = input.columns;
    if (cols === null || typeof cols !== 'object' || isList(cols)) return refuse(an, 'columns_missing');
    const keys = Object.keys(cols);
    if (!keys.length) return refuse(an, 'columns_missing');
    const o = options || {}, typesIn = input.types || o.types || {}, levelsIn = input.levels || o.levels || {};
    const gone = v => isMissing(v) || v === '';
    let n = null;
    const columns = [], warnings = [], constant = [];
    for (const key of keys) {
      if (!isList(cols[key])) return refuse(an, 'columns_missing', { column: key });
      const v = Array.from(cols[key]);
      if (n === null) n = v.length; else if (v.length !== n) return refuse(an, 'columns_differ_in_length', { column: key });
      const present = v.filter(x => !gone(x));
      let type = typesIn[key];
      if (type === undefined || type === null) type = levelsIn[key] !== undefined && levelsIn[key] !== null ? 'ordered' : present.length && present.every(x => typeof x === 'number') ? 'numeric' : 'nominal';
      if (!['numeric', 'ordered', 'nominal'].includes(type)) return refuse(an, 'bad_type', { column: key });
      let code = null, range = null;
      if (type === 'numeric') {
        if (present.some(x => !fin(x))) return refuse(an, 'column_not_numeric', { column: key });
        code = v.map(x => (gone(x) ? null : x));
      } else if (type === 'ordered') {
        const lv = levelsIn[key];
        if (!isList(lv) || !lv.length) return refuse(an, 'levels_missing', { column: key });
        const at = new Map(Array.from(lv, (l, i) => [typeof l + ':' + String(l), i + 1]));
        code = v.map(x => (gone(x) ? null : at.get(typeof x + ':' + String(x)) ?? NaN));
        if (code.some(Number.isNaN)) return refuse(an, 'value_not_in_levels', { column: key });
      } else code = v.map(x => (gone(x) ? null : typeof x + ':' + String(x)));
      if (type !== 'nominal') {
        const have = code.filter(x => x !== null);
        range = have.length ? maxOf(have) - minOf(have) : 0;
        if (!Number.isFinite(range)) return refuse(an, 'column_range_too_large', { column: key });   // largest minus smallest is beyond the largest number (review 1, row 12)
        if (have.length && !(range > 0)) constant.push(key);
      } else if (new Set(code.filter(x => x !== null)).size === 1) constant.push(key);
      columns.push({ name: key, type, range, missing: n - present.length, code });
    }
    if (n < 2) return refuse(an, 'fewer_than_2_rows');
    if (n > N_MAX) return refuse(an, 'too_many_rows');
    let names = input.names;
    if (names !== undefined && names !== null) {
      if (!isList(names) || names.length !== n) return refuse(an, 'names_length_differs');
      names = Array.from(names, (v, i) => (isMissing(v) ? 'row ' + (i + 1) : String(v)));
    } else names = Array.from({ length: n }, (_, i) => 'row ' + (i + 1));
    const D = square(n), undefinedPairs = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
      let s = 0, m = 0;
      for (const c of columns) {
        const a = c.code[i], b = c.code[j];
        if (a === null || b === null) continue;
        m++;
        if (c.type === 'nominal') s += a === b ? 0 : 1;
        else if (c.range > 0) s += Math.abs(a - b) / c.range;
      }
      D[i][j] = D[j][i] = m ? s / m : null;
      if (!m) undefinedPairs.push([names[j], names[i]]);
    }
    if (constant.length) warnings.push('column_has_one_value_adds_nothing');
    if (undefinedPairs.length) warnings.push('rows_share_no_column_distance_not_defined');
    return { ok: true, analysis: an, unit: 'row', n, names,
      conventions: { numeric: 'absolute_difference_over_range', ordered: 'level_position_difference_over_range_of_positions_present', nominal: '0_if_equal_1_if_not',
        missing: 'mean_over_the_columns_both_rows_have' },
      columns: columns.map(({ name, type, range, missing }) => ({ name, type, range, missing })), constantColumns: constant,
      distances: D, undefinedPairs, warnings };
  }

  function mahalanobis(input, options) {
    const an = 'mahalanobis', o = options || {};
    const hasData = isList(input) || (input !== null && typeof input === 'object' && (input.matrix !== undefined || input.rows !== undefined));
    const vec = (v, p) => (isList(v) && (p === null || v.length === p) && v.length > 0 && Array.from(v).every(fin) ? Array.from(v) : null);
    let X = null, names = null, p = null;
    if (hasData) {
      const q = readMatrix(an, input, { minRows: o.cov !== undefined && o.cov !== null ? 1 : 2 });
      if (q.ok === false) return q;
      X = q.X; names = q.names; p = X[0].length;
    } else if (input !== null && input !== undefined && typeof input !== 'object') return refuse(an, 'matrix_missing');
    const given = o.cov !== undefined && o.cov !== null;
    // Extreme magnitudes (review 1, row 12): products of values beyond about 1e140 or below 1e-140 cannot be held: refused by name
    const sized = [X, given && isList(o.cov) ? o.cov : null, o.center, o.from, o.to].map(v => (isList(v) ? Array.from(v).flat() : [])).flat().filter(fin).map(Math.abs);
    const top = sized.length ? maxOf(sized) : 0;
    if (top > 1e140) return refuse(an, 'values_too_large');
    if (X && top > 0 && top < 1e-140) return refuse(an, 'values_too_small');
    let whitened, kappa = null;   // whitened(d) -> d' S^-1 d
    if (given) {
      const S = o.cov;
      if (!isList(S) || !S.length || !S.every(r => isList(r) && r.length === S.length && Array.from(r).every(fin))) return refuse(an, 'bad_cov');
      if (p !== null && S.length !== p) return refuse(an, 'bad_cov');
      p = S.length;
      const A = S.map(r => Array.from(r));
      let top = 0;
      for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) top = Math.max(top, Math.abs(A[i][j]));
      for (let i = 0; i < p; i++) for (let j = 0; j < i; j++) if (Math.abs(A[i][j] - A[j][i]) > 1e-9 * top) return refuse(an, 'bad_cov');
      const L = mat.chol(A);
      if (!L) return refuse(an, 'covariance_singular', SING);
      whitened = d => mat.forward(L, d.map(v => [v])).reduce((t, r) => t + r[0] * r[0], 0);
    } else {
      if (!X) return refuse(an, 'matrix_missing');
      const n = X.length;
      if (n < p + 1) return refuse(an, 'covariance_singular', { ...SING, rows: n, columns: p });
      const C = centred(X), F = mat.chol(covOf(X)) ? mat.covFactor(C, n - 1) : null;
      if (!F) return refuse(an, 'covariance_singular', { ...SING, rows: n, columns: p });
      kappa = F.kappa;
      whitened = d => mat.mahalanobis(F, d);
    }
    let centre = null;
    if (o.center !== undefined && o.center !== null) { centre = vec(o.center, p); if (!centre) return refuse(an, 'bad_center'); }
    else if (X) centre = colMeans(X);
    const out = { ok: true, analysis: an, unit: 'row', n: X ? X.length : 0, names: X ? names : [],
      covariance: given ? 'given' : 'of_the_rows_divisor_n_minus_1', centre, centreRule: o.center !== undefined && o.center !== null ? 'given' : X ? 'column_means' : null,
      distance: [], squaredDistance: [], pair: null, warnings: [] };
    if (X && centre) for (const r of X) { const d2 = Math.max(0, whitened(r.map((v, j) => v - centre[j]))); out.squaredDistance.push(d2); out.distance.push(Math.sqrt(d2)); }
    const hasFrom = o.from !== undefined && o.from !== null, hasTo = o.to !== undefined && o.to !== null;
    if (hasFrom || hasTo) {
      const a = vec(o.from, p), b = vec(o.to, p);
      if (!a || !b) return refuse(an, 'bad_point');
      const d2 = Math.max(0, whitened(a.map((v, j) => v - b[j])));
      out.pair = { from: a, to: b, distance: Math.sqrt(d2), squaredDistance: d2 };
    }
    if (!out.distance.length && !out.pair) return refuse(an, 'nothing_to_measure');
    if ([...out.squaredDistance, out.pair ? out.pair.squaredDistance : 0].some(v => !fin(v))) return refuse(an, 'covariance_singular', SING);
    if (kappa !== null && accuracyWarning(kappa)) out.warnings.push('columns_nearly_redundant_distances_less_accurate');
    return out;
  }
  return Object.freeze({ jaccard, gower, mahalanobis });
}

let pending = null;
/** load({ linalgBytes }) -> { jaccard, gower, mahalanobis }. In Node the WebAssembly is read from disk. */
export function load(options = {}) {
  if (!pending) pending = (async () => {
    let src = options.linalgBytes;
    if (!src && typeof process !== 'undefined' && process.versions && process.versions.node) {
      const { readFileSync } = await import('node:fs');
      src = readFileSync(new URL('../linalg/pkg/tally_linalg.wasm', import.meta.url));
    }
    return createDistances({ la: await loadLinalg(src) });
  })().catch(e => { pending = null; throw e; });
  return pending;
}
