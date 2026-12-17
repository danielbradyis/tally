// Shared input checks and small matrix arithmetic for the questionnaire statistics (catalogue section 15).
// MIT, Copyright (c) 2026 Daniel Brady.
// A table is an array of rows, one row per respondent, one number per item. null, undefined and NaN are a missing
// answer; anything else that is not a finite number (text, true, Infinity) is refused. Nothing here throws.

export const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const isMissing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));

// Reads the table and the options every questionnaire statistic shares (reverse, scaleMin, scaleMax, unit).
// Returns { error, extra } or { x (rows with reversed items, null for missing), k, units, reversed }.
export function readTable(rows, options = {}) {
  if (!Array.isArray(rows) || rows.length === 0) return { error: 'rows_missing' };
  if (options === null || typeof options !== 'object') return { error: 'options_not_an_object' };
  const { reverse, scaleMin, scaleMax, unit } = options;
  for (const row of rows) if (!Array.isArray(row)) return { error: 'row_not_an_array' };
  const k = rows[0].length;
  for (const row of rows) if (row.length !== k) return { error: 'rows_differ_in_length' };
  if (k < 2) return { error: 'too_few_items' };
  const hasRange = scaleMin !== undefined || scaleMax !== undefined;
  if (hasRange && !(Number.isFinite(scaleMin) && Number.isFinite(scaleMax) && scaleMin < scaleMax && Number.isFinite(scaleMax - scaleMin) && Number.isFinite(scaleMax + scaleMin))) return { error: 'bad_scale_range' };
  const flip = new Array(k).fill(false);
  if (reverse !== undefined) {
    if (!Array.isArray(reverse)) return { error: 'reverse_bad_index' };
    for (const j of reverse) {
      if (!Number.isInteger(j) || j < 0 || j >= k || flip[j]) return { error: 'reverse_bad_index' };
      flip[j] = true;
    }
    if (reverse.length > 0 && !hasRange) return { error: 'scale_range_needed_to_reverse' };
  }
  let units = null;
  if (unit !== undefined && unit !== null) {
    if (!Array.isArray(unit) || unit.length !== rows.length) return { error: 'unit_length_differs' };
    const labels = new Set();
    for (const u of unit) {
      if (u === undefined || u === null || (typeof u === 'string' && u.trim() === '')) return { error: 'unit_missing' };
      if (typeof u !== 'string' && !(typeof u === 'number' && Number.isFinite(u))) return { error: 'unit_bad_value' };
      labels.add(String(u).trim());
    }
    units = labels.size;
    if (units < rows.length) return { error: 'several_rows_per_unit_rows_are_not_independent', extra: { rows: rows.length, units } };
  }
  const x = [];
  for (const row of rows) {
    const out = new Array(k);
    for (let j = 0; j < k; j++) {
      const v = row[j];
      if (isMissing(v)) { out[j] = null; continue; }
      if (typeof v !== 'number' || !Number.isFinite(v)) return { error: 'non_numeric_value' };
      if (hasRange && (v < scaleMin || v > scaleMax)) return { error: 'value_outside_scale' };
      out[j] = flip[j] ? scaleMin + scaleMax - v : v;
    }
    x.push(out);
  }
  return { x, k, units, reversed: flip.map((f, j) => (f ? j : -1)).filter(j => j >= 0) };
}

export const completeRows = x => x.filter(row => row.every(v => v !== null));

// Covariance matrix (divisor n - 1) of complete rows. The values are first divided by a power of two near the largest
// absolute centred value (exact), so squares of very large or very small numbers neither overflow nor vanish;
// `unit` squared scales the result back. One unit serves all items: an item more than about 1e150 times smaller
// than the largest has a variance that rounds to 0 and is then treated as an item without variation.
export function covariance(c) {
  const n = c.length, k = c[0].length, mean = new Array(k).fill(0);
  for (const row of c) for (let j = 0; j < k; j++) mean[j] += row[j];
  for (let j = 0; j < k; j++) mean[j] = Number.isFinite(mean[j]) ? mean[j] / n : c.reduce((s, row) => s + row[j] / n, 0);
  // an item with one value throughout is constant exactly: its mean is that value, so its deviations are exactly 0
  // however large the value is (a mean worked out by adding may differ from it in the last digit)
  // (values within a few last-digit steps of each other, 4 x 2.2e-16 of their size, differ only by rounding,
  // e.g. 0.1 + 0.2 against 0.3; anything larger is real variation, however large the values)
  const constant = mean.map((_, j) => {
    let lo = Infinity, hi = -Infinity;
    for (const row of c) { if (row[j] < lo) lo = row[j]; if (row[j] > hi) hi = row[j]; }
    return hi - lo <= 4 * Number.EPSILON * Math.max(Math.abs(lo), Math.abs(hi));
  });
  for (let j = 0; j < k; j++) if (constant[j]) mean[j] = c[0][j];
  // deviations in two passes: x - mean first, then the mean of those deviations is taken off again. The first mean
  // is rounded to the spacing of the numbers (0.002 beside 1e13); the second pass removes what that rounding left.
  const raw = c.map(row => row.map((v, j) => (constant[j] ? 0 : v - mean[j])));
  for (let j = 0; j < k; j++) {
    if (constant[j]) continue;
    let left = 0;
    for (const row of raw) left += row[j] / n;
    if (Number.isFinite(left) && left !== 0) for (const row of raw) row[j] -= left; // the reported mean stays the plain one
  }
  let big = 0;
  for (const row of raw) for (let j = 0; j < k; j++) big = Math.max(big, Math.abs(row[j]));
  const unit = big > 0 ? 2 ** Math.max(-1000, Math.min(1000, Math.floor(Math.log2(big)))) : 1;
  const S = Array.from({ length: k }, () => new Array(k).fill(0));
  const dev = raw.map(row => row.map(v => v / unit)); // the deviations in the common unit, kept for the callers
  for (const d of dev) for (let i = 0; i < k; i++) for (let j = i; j < k; j++) S[i][j] += d[i] * d[j];
  for (let i = 0; i < k; i++) for (let j = i; j < k; j++) { S[i][j] /= n - 1; S[j][i] = S[i][j]; }
  return { S, mean, unit, constant, dev };
}

// Correlation matrix from a covariance matrix; null where an item does not vary.
export function correlation(S) {
  const k = S.length;
  if (S.some((row, i) => !(row[i] > 0))) return null;
  return S.map((row, i) => row.map((v, j) => (i === j ? 1 : v / Math.sqrt(S[i][i] * S[j][j]))));
}

export const allFinite = o => (typeof o === 'number' ? Number.isFinite(o) : (o && typeof o === 'object' ? Object.values(o).every(allFinite) : true));

// Eigenvalues (largest first) and eigenvectors (columns of `vectors`, vectors[i][j] = entry i of vector j) of a
// symmetric matrix by the cyclic Jacobi method (Golub and Van Loan, Matrix Computations, section 8.5): every
// rotation is exact to rounding, so small eigenvalues keep their relative accuracy. Returns null if not converged.
export function eigSym(A) {
  const p = A.length, a = A.map(r => r.slice()), v = A.map((_, i) => A.map((__, j) => (i === j ? 1 : 0)));
  let converged = false;
  for (let sweep = 0; sweep < 100 && !converged; sweep++) {
    let off = 0, diag = 0;
    for (let i = 0; i < p; i++) { diag += a[i][i] * a[i][i]; for (let j = i + 1; j < p; j++) off += a[i][j] * a[i][j]; }
    if (!Number.isFinite(off) || !Number.isFinite(diag)) return null; // entries too large to square
    if (off <= 1e-32 * diag || off === 0) { converged = true; break; }
    for (let i = 0; i < p - 1; i++) for (let j = i + 1; j < p; j++) {
      if (a[i][j] === 0) continue;
      const theta = (a[j][j] - a[i][i]) / (2 * a[i][j]);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let q = 0; q < p; q++) { const x = a[q][i], y = a[q][j]; a[q][i] = c * x - s * y; a[q][j] = s * x + c * y; }
      for (let q = 0; q < p; q++) { const x = a[i][q], y = a[j][q]; a[i][q] = c * x - s * y; a[j][q] = s * x + c * y; }
      for (let q = 0; q < p; q++) { const x = v[q][i], y = v[q][j]; v[q][i] = c * x - s * y; v[q][j] = s * x + c * y; }
    }
  }
  if (!converged) return null;
  const order = a.map((_, i) => i).sort((i, j) => a[j][j] - a[i][i]);
  return { values: order.map(i => a[i][i]), vectors: v.map(row => order.map(i => row[i])) };
}

// Inverse of a symmetric positive definite matrix by Cholesky; null when it is not positive definite to working
// accuracy (a pivot below 1e-12 of its diagonal entry).
export function invertSpd(A) {
  const p = A.length, L = A.map(() => new Array(p).fill(0));
  for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) {
    let s = A[i][j];
    for (let q = 0; q < j; q++) s -= L[i][q] * L[j][q];
    if (i === j) { if (!(s > 1e-12 * Math.abs(A[i][i])) || !Number.isFinite(s)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
  }
  const Li = A.map(() => new Array(p).fill(0)); // inverse of L, lower triangular
  for (let j = 0; j < p; j++) {
    Li[j][j] = 1 / L[j][j];
    for (let i = j + 1; i < p; i++) { let s = 0; for (let q = j; q < i; q++) s -= L[i][q] * Li[q][j]; Li[i][j] = s / L[i][i]; }
  }
  const inv = A.map(() => new Array(p).fill(0));
  for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) { let s = 0; for (let q = i; q < p; q++) s += Li[q][i] * Li[q][j]; inv[i][j] = inv[j][i] = s; }
  return inv;
}
