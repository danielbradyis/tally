// Tally engine, plot data: the numbers behind a frequency table, a histogram, an empirical cumulative distribution
// (ECDF) and a kernel density curve. Catalogue 1.4 (25 Nov 2026). MIT, Copyright (c) 2026 Daniel Brady.
// Clean-room, from the published formulas; no visible words (reasons and notes are codes); pure functions, no eval.
//
//   frequencyTable(input)                 each distinct value with its count, share and running totals
//   histogram(input, { rule, bins, breaks })   bin edges, counts, shares and densities
//   ecdf(input, { level })                the step function F(x) = (number of values <= x) / n with a simultaneous band
//   density(input, { bandwidth, at, points, cut })   Gaussian kernel density estimate
//   bandwidth(values, rule)               the bandwidth a rule gives
//
// Histogram bin rules (equal-width bins from the smallest to the largest value, as NumPy's histogram_bin_edges):
//   'freedman_diaconis'  width 2 IQR n^(-1/3)                        Freedman and Diaconis 1981, Z Wahrsch verw Geb 57:453
//   'sturges'            width range / (log2 n + 1)                  Sturges 1926, JASA 21:65
//   'scott'              width (24 sqrt(pi) / n)^(1/3) sd, divisor n Scott 1979, Biometrika 66:605
//   'auto' (default)     min(max(Freedman-Diaconis, range / (2 sqrt n)), Sturges): NumPy's rule (2.x). The square-root
//                        floor keeps a far outlier or a zero IQR from asking for a huge number of bins.
//   bins = ceil(range / width). Each bin holds its left edge and not its right; the last bin holds both.
// ECDF band: Dvoretzky-Kiefer-Wolfowitz with Massart's (1990, Ann Probab 18:1269) constant: F +- sqrt(ln(2 / alpha) / (2 n)),
//   cut at 0 and 1; it covers the whole true curve at once with at least the stated confidence.
// Kernel density: f(t) = (1 / (n h)) sum phi((t - x_i) / h), Gaussian kernel (Silverman 1986, Density Estimation, eq 2.2a).
//   'silverman' (default)   h = 0.9 min(sd, IQR / 1.34) n^(-1/5)     Silverman 1986, eq 3.31 (R's bw.nrd0)
//   'normal_reference'      h = 1.06 min(sd, IQR / 1.34) n^(-1/5)    Silverman 1986, eq 3.28 and 3.30; Scott 1992 (R's bw.nrd)
//   'sheather_jones'        the solve-the-equation plug-in of Sheather and Jones 1991, J R Stat Soc B 53:683; every pair
//                           of values is summed exactly (no binning), so it is limited to SJ_MAX values
//   a positive number       used as given
//   IQR: quartiles by linear interpolation (Hyndman and Fan 1996 type 7, the R and NumPy default); sd with divisor n - 1.
//   When the IQR is 0 (more than half the values tied) the sd alone is used and the result carries the note
//   'iqr_zero_sd_used' (R's bw.nrd0 does the same; bw.nrd returns 0 and bw.SJ fails there).
//   A bandwidth is for drawing and describing, never for a test.
// input: a list of numbers, { values, holders } or [{ name, values, holders }] (one column), read by describe.mjs's
// readColumn. Units: when holders (the cage, tank, plate of each value) are given, the histogram, ECDF and density are
// of the holder means and n is the number of holders (unit 'holder_means'). A frequency table counts values (numbers or
// text), so with holders it keeps n as the number of values and adds the warning 'n_counts_values_not_holders'.
// Refusals { ok: false, analysis, reason }: readColumn's (values_missing, missing_values, values_not_numbers, no_values,
// holders_length_differs, ...) and each function's own. No result holds NaN or Infinity; nothing here throws.
import { readColumn } from '../results/describe.mjs';
import { holdersOf } from '../results/units.mjs';

export const MAX_BINS = 1000;      // a rule that asks for more bins (a far outlier) is cut to this, with a note
export const SJ_MAX = 1500;        // Sheather-Jones sums n (n - 1) / 2 pairs at every step of its search (about half a second at 1500)
export const GRID_POINTS = 512;    // points of the default density grid
export const GRID_CUT = 3;         // the default grid runs this many bandwidths beyond the data
const RULES = ['auto', 'freedman_diaconis', 'sturges', 'scott'];
const BANDWIDTHS = ['silverman', 'normal_reference', 'sheather_jones'];
const INV_SQRT_2PI = 1 / Math.sqrt(2 * Math.PI);

const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
const isMissing = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v));
const sum = a => { let s = 0, c = 0; for (const x of a) { const y = x - c, t = s + y; c = (t - s) - y; s = t; } return s; };   // Kahan
const ascending = a => Float64Array.from(a).sort();
const head = (analysis, q) => ({ ok: true, analysis, n: q.x.length, unit: q.unit, counts: q.counts });
const column = (analysis, input, options) => {
  const q = readColumn(analysis, input, { options });
  return q.ok === false ? { ok: false, analysis, reason: q.reason } : q;
};
// Quantile of a sorted list by linear interpolation between order statistics (type 7).
function quantile7(s, p) {
  const h = (s.length - 1) * p, lo = Math.floor(h), hi = Math.min(lo + 1, s.length - 1);
  return s[lo] + (h - lo) * (s[hi] - s[lo]);
}
// Mean and sum of squares about it, on values scaled by a power of two so that squares cannot overflow.
function spread(s) {
  const n = s.length, big = Math.max(Math.abs(s[0]), Math.abs(s[n - 1]));
  const unit = big > 0 ? 2 ** Math.floor(Math.log2(big)) : 1;
  const m = sum(Array.from(s, v => v / unit)) / n;
  const ss = sum(Array.from(s, v => (v / unit - m) ** 2));
  return { sdN: Math.sqrt(ss / n) * unit, sd: n > 1 ? Math.sqrt(ss / (n - 1)) * unit : 0 };
}

// ---------------------------------------------------------------- frequency table
/** Each distinct value with count, proportion (of the values present), cumulativeCount and cumulativeProportion.
 *  Numbers in ascending order; text in order of first appearance. Missing values (null, undefined, NaN, '') are counted
 *  in counts.missing and are not in n. Refused: values_missing, no_values (nothing present), values_mixed (numbers and
 *  text together), values_not_numbers_or_text. */
export function frequencyTable(input, opts = {}) {
  const A = 'frequency_table', options = opts || {};
  let src = input;
  if (Array.isArray(src) && src.length === 1 && src[0] !== null && typeof src[0] === 'object' && !isList(src[0]) && isList(src[0].values)) src = src[0];
  const values = isList(src) ? src : src && typeof src === 'object' ? src.values : null;
  if (!isList(values)) return refuse(A, 'values_missing');
  const all = Array.from(values), present = all.filter(v => !isMissing(v) && v !== '');
  for (const v of present) if (!(fin(v) || typeof v === 'string')) return refuse(A, 'values_not_numbers_or_text');
  const numbers = present.filter(v => typeof v === 'number').length;
  if (numbers && numbers !== present.length) return refuse(A, 'values_mixed');
  const by = new Map();
  for (const v of present) by.set(v === 0 ? 0 : v, (by.get(v === 0 ? 0 : v) || 0) + 1);   // -0 and 0 are one value
  const counts = { values: all.length, missing: all.length - present.length, distinct: by.size };
  if (!present.length) return all.length ? refuse(A, 'no_values', { counts }) : refuse(A, 'no_values');
  let warnings;
  if (!isList(src) || options.holders !== undefined || options.holder !== undefined) {
    const h = holdersOf(isList(src) ? {} : src, options);
    if (h.reason) return refuse(A, h.reason);
    if (h.holders !== undefined) {
      if (!isList(h.holders) || h.holders.length !== all.length) return refuse(A, 'holders_length_differs');
      const seen = new Set();
      for (let i = 0; i < all.length; i++) {
        if (isMissing(h.holders[i]) || h.holders[i] === '') return refuse(A, 'holder_missing');
        if (!isMissing(all[i]) && all[i] !== '') seen.add(typeof h.holders[i] + ':' + String(h.holders[i]));
      }
      counts.holders = seen.size; warnings = ['n_counts_values_not_holders'];
    }
  }
  const kind = numbers ? 'numbers' : 'text', n = present.length;
  const keys = [...by.keys()]; if (numbers) keys.sort((a, b) => a - b);
  let run = 0;
  const rows = keys.map(value => { const count = by.get(value); run += count; return { value, count, proportion: count / n, cumulativeCount: run, cumulativeProportion: run / n }; });
  return { ok: true, analysis: A, kind, n, unit: 'values', counts, rows, ...(warnings ? { warnings } : {}) };
}

// ---------------------------------------------------------------- histogram
/** Bin width a rule gives for a sorted list (0 when the rule has nothing to work with). */
function ruleWidth(rule, s) {
  const n = s.length, range = s[n - 1] - s[0];
  const sturges = range / (Math.log2(n) + 1);
  if (rule === 'sturges') return sturges;
  if (rule === 'scott') return Math.cbrt(24 * Math.sqrt(Math.PI) / n) * spread(s).sdN;
  const fd = 2 * (quantile7(s, 0.75) - quantile7(s, 0.25)) / Math.cbrt(n);
  if (rule === 'freedman_diaconis') return fd;
  return Math.min(Math.max(fd, range / Math.sqrt(n) / 2), sturges);
}
/** options.rule: 'auto' (default), 'freedman_diaconis', 'sturges', 'scott'; or options.bins: a whole number of
 *  equal-width bins from the smallest to the largest value; or options.breaks: your own increasing edges (two or more),
 *  where values outside them are counted in `outside` and stay in n, so the proportions then add up to less than 1
 *  and the area under the density is the share of values inside (NumPy's density = True instead divides by the
 *  number inside). Returns edges (binCount + 1), count, proportion (count / n), density (count / (n width)), binCount, width (null for
 *  unequal breaks), rule ('bins_given', 'breaks_given' or the rule). A column of one repeated value gets one bin half a
 *  unit either side. Refused: bad_rule, bad_bins, bad_breaks, bins_and_breaks_both_given, range_too_large (the range
 *  overflows), range_too_small_for_bins (the ends are too close for that many distinct edges). */
export function histogram(input, options = {}) {
  const A = 'histogram', q = column(A, input, options); if (q.ok === false) return q;
  const o = options || {}, has = k => o[k] !== undefined && o[k] !== null;
  if (has('bins') && has('breaks')) return refuse(A, 'bins_and_breaks_both_given');
  const rule = has('rule') ? o.rule : 'auto';
  if (!RULES.includes(rule)) return refuse(A, 'bad_rule');
  if (has('bins') && !(Number.isInteger(o.bins) && o.bins >= 1 && o.bins <= MAX_BINS)) return refuse(A, 'bad_bins');
  const s = ascending(q.x), n = s.length, notes = [];
  let edges, used = rule, outside = 0;
  if (has('breaks')) {
    if (!isList(o.breaks) || o.breaks.length < 2 || o.breaks.length > MAX_BINS + 1) return refuse(A, 'bad_breaks');
    edges = Array.from(o.breaks);
    for (let i = 0; i < edges.length; i++) if (!fin(edges[i]) || (i && !(edges[i] > edges[i - 1]))) return refuse(A, 'bad_breaks');
    used = 'breaks_given';
  } else {
    let first = s[0], last = s[n - 1], nb;
    if (!Number.isFinite(last - first)) return refuse(A, 'range_too_large');
    if (first === last) { first -= 0.5; last += 0.5; nb = has('bins') ? o.bins : 1; }
    else if (has('bins')) nb = o.bins;
    else {
      const w = ruleWidth(rule, s);
      nb = w > 0 ? Math.ceil((last - first) / w) : 1;
      if (!(nb >= 1)) nb = 1;
      if (nb > MAX_BINS) { nb = MAX_BINS; notes.push('bins_capped'); }
    }
    if (has('bins')) used = 'bins_given';
    const step = (last - first) / nb;
    edges = Array.from({ length: nb + 1 }, (_, i) => first + i * step); edges[nb] = last;
    for (let i = 1; i <= nb; i++) if (!(edges[i] > edges[i - 1])) return refuse(A, 'range_too_small_for_bins');   // more bins than distinct numbers between the ends
  }
  const nb = edges.length - 1, count = new Array(nb).fill(0);
  for (const v of s) {
    if (v < edges[0] || v > edges[nb]) { outside++; continue; }
    let lo = 0, hi = nb;                       // the last edge <= v, by bisection
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (edges[mid] <= v) lo = mid; else hi = mid; }
    count[lo]++;
  }
  const density = count.map((c, i) => c / n / (edges[i + 1] - edges[i]));
  if (density.some(d => !Number.isFinite(d))) return refuse(A, 'range_too_small_for_bins');   // a bin so narrow that count / width overflows
  return { ...head(A, q), rule: used, binCount: nb, width: used === 'breaks_given' ? null : (edges[nb] - edges[0]) / nb, edges, count,
    proportion: count.map(c => c / n), density, closed: 'left_and_last_bin_both', ...(used === 'breaks_given' ? { outside } : {}), ...(notes.length ? { notes } : {}) };
}

// ---------------------------------------------------------------- ECDF
/** x: the distinct values in ascending order; count: how many values equal each; F: the share of values <= x.
 *  band: { level, method, epsilon, lower, upper }, options.level default 0.95. Refused: bad_level. */
export function ecdf(input, options = {}) {
  const A = 'ecdf', q = column(A, input, options); if (q.ok === false) return q;
  const o = options || {}, level = o.level === undefined || o.level === null ? 0.95 : o.level;
  if (!(fin(level) && level > 0 && level < 1)) return refuse(A, 'bad_level');
  const s = ascending(q.x), n = s.length, x = [], count = [], F = [];
  for (let i = 0; i < n;) { let j = i; while (j + 1 < n && s[j + 1] === s[i]) j++; x.push(s[i]); count.push(j - i + 1); F.push((j + 1) / n); i = j + 1; }
  const epsilon = Math.sqrt(Math.log(2 / (1 - level)) / (2 * n));
  return { ...head(A, q), x, count, F,
    band: { level, method: 'dvoretzky_kiefer_wolfowitz_massart_1990', epsilon, lower: F.map(f => Math.max(0, f - epsilon)), upper: F.map(f => Math.min(1, f + epsilon)) } };
}

// ---------------------------------------------------------------- kernel density
// Sums over all pairs i < j of the 4th and 6th derivatives of the normal density at (x_i - x_j) / h, for Sheather-Jones.
function pairSum(s, h, order) {
  const n = s.length; let t = 0;
  for (let i = 1; i < n; i++) for (let j = 0; j < i; j++) {
    const d = (s[i] - s[j]) / h, d2 = d * d;
    if (d2 > 1500) continue;                                                   // exp(-750) is 0 in double precision
    t += Math.exp(-d2 / 2) * (order === 4 ? d2 * d2 - 6 * d2 + 3 : d2 * d2 * d2 - 15 * d2 * d2 + 45 * d2 - 15);
  }
  return t;
}
// Sheather and Jones 1991, section 5 (the estimators S_D and T_D of the paper, the diagonal terms included).
function sheatherJones(raw, rawScale) {
  // solved on (value - smallest) / scale (the rule only uses differences; powers of h then cannot overflow), then multiplied back
  const s = Float64Array.from(raw, v => (v - raw[0]) / rawScale), scale = 1;   // the difference first: a large offset must not cost digits
  const n = s.length, c1 = 1 / (2 * Math.sqrt(Math.PI) * n);
  const SD = h => (2 * pairSum(s, h, 4) + 3 * n) * INV_SQRT_2PI / (n * (n - 1) * h ** 5);
  const TD = h => -(2 * pairSum(s, h, 6) - 15 * n) * INV_SQRT_2PI / (n * (n - 1) * h ** 7);
  const a = 1.24 * scale * n ** (-1 / 7), b = 1.23 * scale * n ** (-1 / 9);
  const sda = SD(a), tdb = TD(b);
  if (!(sda > 0) || !(tdb > 0)) return null;
  const alpha2 = 1.357 * (sda / tdb) ** (1 / 7);
  const g = h => { const v = SD(alpha2 * h ** (5 / 7)); return v > 0 ? (c1 / v) ** 0.2 - h : NaN; };
  let hi = 1.144 * scale * n ** -0.2, lo = 0.1 * hi, glo = g(lo), ghi = g(hi);
  for (let it = 0; it < 60 && !(glo * ghi <= 0); it++) { if (it % 2) { hi *= 1.2; ghi = g(hi); } else { lo /= 1.2; glo = g(lo); } }
  if (!(glo * ghi <= 0)) return null;
  for (let it = 0; it < 200 && hi - lo > 1e-13 * hi; it++) {                    // bisection: g is evaluated to full precision
    const mid = (lo + hi) / 2, gm = g(mid);
    if (!Number.isFinite(gm)) return null;
    if (glo * gm <= 0) { hi = mid; ghi = gm; } else { lo = mid; glo = gm; }
  }
  return (lo + hi) / 2 * rawScale;
}
function bandwidthSorted(raw, rule) {
  const n = raw.length;
  if (n < 2) return { reason: 'fewer_than_2_values' };
  const s = Float64Array.from(raw, v => v - raw[0]);   // every rule uses differences only: taken first, a large offset costs no digits
  const sd = spread(s).sd, iqr = quantile7(s, 0.75) - quantile7(s, 0.25);
  if (!(sd > 0) || !Number.isFinite(sd)) return { reason: 'no_spread' };
  const scale = iqr > 0 ? Math.min(sd, iqr / 1.34) : sd;                        // an IQR of 0 (heavy ties) falls back to the sd
  const note = iqr > 0 ? {} : { note: 'iqr_zero_sd_used' };
  if (rule === 'silverman') return { value: 0.9 * scale * n ** -0.2, ...note };
  if (rule === 'normal_reference') return { value: 1.06 * scale * n ** -0.2, ...note };
  if (n > SJ_MAX) return { reason: 'too_many_values_for_sheather_jones' };
  const h = sheatherJones(s, iqr > 0 ? Math.min(sd, iqr / 1.349) : sd);
  return h !== null && h > 0 && Number.isFinite(h) ? { value: h, ...note } : { reason: 'bandwidth_not_found' };
}
/** The bandwidth a rule gives for a plain list of numbers: { ok, analysis: 'bandwidth', rule, value, n } or a refusal
 *  (values_missing, values_not_numbers, bad_bandwidth, fewer_than_2_values, no_spread,
 *  too_many_values_for_sheather_jones, bandwidth_not_found). */
export function bandwidth(values, rule = 'silverman') {
  const A = 'bandwidth';
  if (!isList(values)) return refuse(A, 'values_missing');
  if (!BANDWIDTHS.includes(rule)) return refuse(A, 'bad_bandwidth');
  const v = Array.from(values);
  if (v.some(y => !fin(y))) return refuse(A, 'values_not_numbers');
  const b = bandwidthSorted(ascending(v), rule);
  return b.reason ? refuse(A, b.reason) : { ok: true, analysis: A, rule, value: b.value, n: v.length, ...(b.note ? { notes: [b.note] } : {}) };
}
/** options.bandwidth: 'silverman' (default), 'normal_reference', 'sheather_jones' or a positive number;
 *  options.at: the points to evaluate at (finite numbers), or else a grid of options.points (default 512, 2 to 4096)
 *  equally spaced points from options.cut (default 3, 0 to 10) bandwidths below the smallest value to as many above
 *  the largest. Returns kernel, bandwidth { rule, value }, at, density; the note 'grid_coarser_than_bandwidth' when the
 *  grid points are further apart than one bandwidth (a far outlier), so the curve between them is not resolved.
 *  Refused: fewer_than_2_values, no_spread, bad_bandwidth, bad_at, bad_points, bad_cut, not_computable and bandwidth's. */
export function density(input, options = {}) {
  const A = 'density', q = column(A, input, options); if (q.ok === false) return q;
  const o = options || {}, s = ascending(q.x), n = s.length;
  if (n < 2) return refuse(A, 'fewer_than_2_values');
  if (!(s[n - 1] > s[0])) return refuse(A, 'no_spread');
  const want = o.bandwidth === undefined || o.bandwidth === null ? 'silverman' : o.bandwidth;
  let h, rule, note, note2;
  if (typeof want === 'number') { if (!(fin(want) && want > 0)) return refuse(A, 'bad_bandwidth'); h = want; rule = 'given'; }
  else if (BANDWIDTHS.includes(want)) { const b = bandwidthSorted(s, want); if (b.reason) return refuse(A, b.reason); h = b.value; rule = want; note = b.note; }
  else return refuse(A, 'bad_bandwidth');
  let at;
  if (o.at !== undefined && o.at !== null) {
    if (!isList(o.at) || !o.at.length || Array.from(o.at).some(t => !fin(t))) return refuse(A, 'bad_at');
    at = Array.from(o.at);
  } else {
    const points = o.points === undefined || o.points === null ? GRID_POINTS : o.points, cut = o.cut === undefined || o.cut === null ? GRID_CUT : o.cut;
    if (!(Number.isInteger(points) && points >= 2 && points <= 4096)) return refuse(A, 'bad_points');
    if (!(fin(cut) && cut >= 0 && cut <= 10)) return refuse(A, 'bad_cut');
    const lo = s[0] - cut * h, step = (s[n - 1] + cut * h - lo) / (points - 1);
    at = Array.from({ length: points }, (_, i) => lo + i * step);
    if (step > h) note2 = 'grid_coarser_than_bandwidth';   // a far outlier stretches the grid: the curve between points is not resolved
  }
  const k = INV_SQRT_2PI / (n * h);
  const dens = at.map(t => { let a = 0; for (let i = 0; i < n; i++) { const z = (t - s[i]) / h; a += Math.exp(-0.5 * z * z); } return a * k; });
  if (dens.some(d => !Number.isFinite(d)) || at.some(t => !Number.isFinite(t))) return refuse(A, 'not_computable');
  return { ...head(A, q), kernel: 'gaussian', bandwidth: { rule, value: h }, at, density: dens, ...(note || note2 ? { notes: [note, note2].filter(Boolean) } : {}) };
}
