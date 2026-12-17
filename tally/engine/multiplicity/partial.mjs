// Tally engine, multiplicity folder: 8.4 partial and semi-partial correlation, with test and interval.
// MIT, Copyright (c) 2026 Daniel Brady.
//   await loadDist();                      // the distributions module (t and normal), once
//   partialCorrelation({ x, y, z, subject, level })
// x, y: numbers per row; z: covariate columns (each a list of numbers per row; none = ordinary correlation);
// subject: optional id per row. Rows must be independent experimental units: a repeated subject id is refused
// (repeated_subjects); without ids every row is taken as its own subject (said in notes), and identical rows give
// the warning duplicate_rows (possible technical replicates).
// Partial r: correlation of the residuals of x and y on [1, z]; t = r sqrt(df / (1 - r^2)), df = n - 2 - k;
// interval by Fisher z with SE 1 / sqrt(n - 3 - k).
// Semi-partial r: correlation of y with the residual of x on [1, z] (x with z removed, y untouched); its test is the
// t test of x's coefficient in the regression of y on x and z, the same t and P as the partial (Cohen et al. 2003,
// 3.6); interval: Wald with the large-sample variance of Aloe and Becker (2012),
// (R2f^2 - 2 R2f + R2r + 1 - R2r^2) / n, clipped to [-1, 1] (R2f: y on x and z; R2r: y on z); large-sample only:
// null with ciReason semipartial_interval_small_n (n < 150) or semipartial_interval_many_covariates (k > 3).
// Refusals { ok: false, analysis, reason }: x_missing, y_missing, z_bad, lengths_differ, not_numbers, bad_level,
// subject_bad, repeated_subjects, too_few_rows, covariates_collinear, x_explained_by_covariates,
// y_explained_by_covariates, distributions_not_loaded. Nothing throws.
const A = 'partialCorrelation';
// The semi-partial Wald interval covers 0.79 to 0.92 at small n (review round 1, row 9); coverage simulation:
// docs/jobs/block-multiplicity/NOTES.md. Below these, ci is null with ciReason.
export const SP_MIN_N = 150, SP_MAX_K = 3;
const refuse = (reason, extra = {}) => ({ ok: false, analysis: A, reason, ...extra });
let D = null;
export async function loadDist(source) {
  if (!D) D = await import('../distributions/module/tally_dist.mjs').then((m) => m.load(source));
  return D;
}

const isNums = (v) => Array.isArray(v) && v.every((u) => typeof u === 'number' && Number.isFinite(u));
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

export function partialCorrelation(input) {
  const { x, y, z = [], subject, level = 0.95 } = input && typeof input === 'object' ? input : {};
  if (!Array.isArray(x) || x.length === 0) return refuse('x_missing');
  if (!Array.isArray(y) || y.length === 0) return refuse('y_missing');
  if (!Array.isArray(z) || z.some((c) => !Array.isArray(c))) return refuse('z_bad');
  const n = x.length, k = z.length;
  if (y.length !== n || z.some((c) => c.length !== n)) return refuse('lengths_differ');
  if (!isNums(x) || !isNums(y) || !z.every(isNums)) return refuse('not_numbers');
  if (!(typeof level === 'number' && level > 0 && level < 1)) return refuse('bad_level');
  const notes = [];
  if (subject !== undefined) {
    if (!Array.isArray(subject) || subject.length !== n || subject.some((s) => !((typeof s === 'string' && s !== '') || (typeof s === 'number' && Number.isFinite(s))))) return refuse('subject_bad');
    const seen = new Set(subject.map(String));
    if (seen.size < n) return refuse('repeated_subjects', { subjects: seen.size, rows: n });
  } else notes.push('rows_taken_as_independent_subjects');
  const rows = new Set();
  for (let i = 0; i < n; i++) rows.add(JSON.stringify([x[i], y[i], ...z.map((c) => c[i])]));
  if (rows.size < n) notes.push('duplicate_rows');
  if (n < k + 4) return refuse('too_few_rows', { needed: k + 4 });
  if (!D) return refuse('distributions_not_loaded');
  // correlations do not change with scale: each column divided by its largest absolute value, so values near
  // 1e200 do not overflow the sums of squares (review round 1, row 12)
  // nor with a constant added: each column is centred at its mean first, so a column on a large offset (a date, a
  // serial number) keeps its digits (as given, x = 1e11 + 1..10 was refused as "explained by the covariates" and
  // 1.7e9 + 1..10 lost 8 digits of r). A column that does not vary beyond the rounding of its own values is constant.
  const scale = (v) => {
    const big = v.reduce((m, u) => Math.max(m, Math.abs(u)), 0);
    if (!(big > 0)) return v;
    // Scaled first by a power of two that brings the largest value into (0.25, 0.5] (exact: no digit changes, and
    // neither the mean nor a difference of two values of opposite sign can overflow near the largest double), then
    // centred. In two factors, so that the power itself is always a finite double.
    const e = Math.ceil(Math.log2(big)) + 1, h = Math.floor(e / 2), f1 = Math.pow(2, -h), f2 = Math.pow(2, -(e - h));
    const w = v.map((u) => u * f1 * f2), mean = w.reduce((t, u) => t + u, 0) / n, d = w.map((u) => u - mean);
    const top = d.reduce((m, u) => Math.max(m, Math.abs(u)), 0);
    return top > 16 * Number.EPSILON * (big * f1 * f2) ? d.map((u) => u / top) : d.map(() => 0); // constant: relative to the column's own size
  };
  return compute(scale(x), scale(y), z.map(scale), n, k, level, notes);
}

function compute(x, y, z, n, k, level, notes) {

  // orthonormal basis of [1, z] by modified Gram-Schmidt, twice
  const basis = [new Array(n).fill(1 / Math.sqrt(n))];
  const strip = (v) => { const r = v.slice(); for (let pass = 0; pass < 2; pass++) for (const b of basis) { const c = dot(b, r); for (let i = 0; i < n; i++) r[i] -= c * b[i]; } return r; };
  for (const c of z) {
    const centred = strip(c), scale = Math.sqrt(dot(c, c)) || 1;
    const norm = Math.sqrt(dot(centred, centred));
    if (norm <= 1e-10 * scale) return refuse('covariates_collinear');
    basis.push(centred.map((v) => v / norm));
  }
  const ex = strip(x), ey = strip(y);
  const centre = (v) => { const m = v.reduce((s, u) => s + u, 0) / n; return v.map((u) => u - m); };
  const yc = centre(y);
  const sxx = dot(ex, ex), syy = dot(ey, ey), sst = dot(yc, yc);
  // against the raw sum of squares: rounding leaves about (2e-16 |x|)^2 per row in a residual that should be 0
  if (!(sxx > 1e-20 * Math.max(dot(x, x), 1e-300))) return refuse('x_explained_by_covariates');
  if (!(syy > 1e-20 * Math.max(dot(y, y), 1e-300))) return refuse('y_explained_by_covariates');

  const clip = (r) => Math.max(-1, Math.min(1, r));
  const pr = clip(dot(ex, ey) / Math.sqrt(sxx * syy));
  const sr = clip(dot(ex, yc) / Math.sqrt(sxx * sst));
  const df = n - 2 - k, zc = D.norm_quantile(1 - (1 - level) / 2);
  const one = 1 - pr * pr;
  const t = one > 0 ? pr * Math.sqrt(df / one) : (pr > 0 ? Infinity : -Infinity);
  const p = one > 0 ? Math.min(1, 2 * D.t_sf(Math.abs(t), df)) : 0;
  let ci;
  if (one > 0) { const zr = Math.atanh(pr), se = 1 / Math.sqrt(n - 3 - k); ci = [Math.tanh(zr - zc * se), Math.tanh(zr + zc * se)]; } else ci = [pr, pr];
  const r2Reduced = k ? 1 - syy / sst : 0, r2Full = Math.min(1, r2Reduced + sr * sr);
  const v = Math.max(0, (r2Full ** 2 - 2 * r2Full + r2Reduced + 1 - r2Reduced ** 2) / n);
  // large-sample only: given where the seeded coverage test (test/semipartial-coverage.test.mjs) shows 0.93 to 0.97
  const ciReason = k > SP_MAX_K ? 'semipartial_interval_many_covariates' : (n < SP_MIN_N ? 'semipartial_interval_small_n' : null);
  const sci = ciReason ? null : [Math.max(-1, sr - zc * Math.sqrt(v)), Math.min(1, sr + zc * Math.sqrt(v))];
  return { ok: true, analysis: A, n, k, level,
    partial: { r: pr, t, df, p, ci, interval: 'Fisher z' },
    semipartial: { r: sr, t, df, p, ci: sci, ...(ciReason ? { ciReason } : {}), r2Full, r2Reduced, interval: 'large-sample Wald, Aloe and Becker (2012) variance; given for n >= ' + SP_MIN_N + ' and up to ' + SP_MAX_K + ' covariates' },
    notes };
}
