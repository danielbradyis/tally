// Tally engine, results (normality): the Anderson-Darling and Lilliefors tests of normality, and of lognormality
// (options.log: the same tests on natural logs). Catalogue 1.8 (25 Nov 2026). Information only: these never choose or
// switch a test (every result carries switchesTest: false). MIT, Copyright (c) 2026 Daniel Brady.
// Clean-room, from the published formulas:
//   Anderson-Darling (Anderson and Darling 1954, JASA 49:765), mean and sd estimated from the data (sd divisor n - 1):
//     A2 = -n - (1/n) sum_{i=1..n} (2i - 1) [ ln Phi(z_(i)) + ln(1 - Phi(z_(n+1-i))) ],  z = (x - mean) / sd, sorted.
//     Adjusted A* = A2 (1 + 0.75/n + 2.25/n^2) and its p value (Stephens, in D'Agostino and Stephens 1986,
//     Goodness-of-Fit Techniques, Table 4.9):
//       A* < 0.2:   p = 1 - exp(-13.436 + 101.14 A* - 223.73 A*^2)      0.2 to 0.34: p = 1 - exp(-8.318 + 42.796 A* - 59.938 A*^2)
//       0.34 to 0.6: p = exp(0.9177 - 4.279 A* - 1.38 A*^2)             0.6 to 10:   p = exp(1.2937 - 5.709 A* + 0.0186 A*^2)
//     At A* of 10 or more the formula is out of its range, and below 1e-15 its digits mean nothing: in both cases
//     p is null with pBelow 1e-15 (the formula gives 3.7e-24 at 10).
//     n of 8 or more (the range the adjustment was derived for).
//   Lilliefors (1967, JASA 62:399): the Kolmogorov-Smirnov distance D = max |F_n - Phi(z)| with mean and sd estimated.
//     p value: Dallal and Wilkinson 1986 (Am Stat 40:294), for p of 0.1 or less and n from 5:
//       p = exp(-7.01256 D^2 (n + 2.78019) + 2.99587 D sqrt(n + 2.78019) - 0.122119 + 0.974598 / sqrt(n) + 1.67997 / n);
//       above n = 100, D (n / 100)^0.49 is used with n = 100 (the same paper).
//     Where that gives more than 0.1 it is not valid and no number is given: p is null, pAbove 0.1, shown '>0.1'.
//     Below 1e-15 it is given as a bound (p null, pBelow 1e-15). Accuracy against simulation (REVIEW-1.8.md): within
//     about 20% for n from 6 to 300; twice the simulated p at n = 5 near 0.001; above n = 1000 it overstates p (by up to
//     1.2 times at 1000, 1.6 times at 20,000: conservative), so results there carry 'p_less_accurate_above_n_1000'.
//     Far tails: where a tail area is below the smallest double its logarithm is taken from the asymptotic series.
// input: a list of numbers, { values, holders } or [{ name, values, holders }] (describe.mjs readColumn). With holders
// (the cage, tank, plate of each value) the test is on the holder means and n is the number of holders.
// Refusals { ok: false, analysis, reason }: readColumn's (values_missing, missing_values, values_not_numbers, no_values,
// holders_length_differs, ...), log_needs_positive_values, fewer_than_8_values (Anderson-Darling) or fewer_than_5_values
// (Lilliefors), no_spread, not_computable. No result holds NaN or Infinity; nothing here throws on bad data.
//   const N = await load();   N.andersonDarling(input, { log })   N.lilliefors(input, { log })
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import { readColumn } from './describe.mjs';
import { pDisplay } from './results.mjs';

const ALPHA = 0.05;
export const AD_MIN_N = 8, LILLIEFORS_MIN_N = 5, P_FLOOR_SHOWN = 1e-15;
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const ksum = a => { let s = 0, c = 0; for (const x of a) { const y = x - c, t = s + y; c = (t - s) - y; s = t; } return s; };   // Kahan
const TAIL_Z = 37;   // beyond this the normal tail area nears the smallest double; its logarithm comes from the series
/** ln of the upper normal tail area for z > 37: -z^2/2 - ln(z sqrt(2 pi)) + ln(1 - 1/z^2 + 3/z^4 - 15/z^6)
 *  (Abramowitz and Stegun 26.2.12; the next term is below 3e-11 here). */
const logTailSeries = z => { const u = 1 / (z * z); return -z * z / 2 - Math.log(z * Math.sqrt(2 * Math.PI)) + Math.log1p(-u + 3 * u * u - 15 * u * u * u); };

/** Stephens' p value for the adjusted Anderson-Darling statistic (normal, both parameters estimated); null at 10 or more. */
export function andersonDarlingP(a) {
  if (!(a >= 0)) return null;
  if (a < 0.2) return -Math.expm1(-13.436 + 101.14 * a - 223.73 * a * a);
  if (a < 0.34) return -Math.expm1(-8.318 + 42.796 * a - 59.938 * a * a);
  if (a < 0.6) return Math.exp(0.9177 - 4.279 * a - 1.38 * a * a);
  if (a < 10) return Math.exp(1.2937 - 5.709 * a + 0.0186 * a * a);
  return null;
}
/** Dallal and Wilkinson's p value for the Lilliefors statistic; null where it is above 0.1 (outside its range). */
export function lillieforsP(D, n) {
  if (!(D > 0) || !(n >= LILLIEFORS_MIN_N)) return null;
  const d = n > 100 ? D * (n / 100) ** 0.49 : D, m = Math.min(n, 100);
  const p = Math.exp(-7.01256 * d * d * (m + 2.78019) + 2.99587 * d * Math.sqrt(m + 2.78019) - 0.122119 + 0.974598 / Math.sqrt(m) + 1.67997 / m);
  return p <= 0.1 ? p : null;
}

export function createNormality({ B }) {
  // sorted standardised values, or a refusal
  function prepare(analysis, input, options, minN) {
    const o = options || {}, q = readColumn(analysis, input, { options: o });
    if (q.ok === false) return refuse(analysis, q.reason);
    const log = o.log === true;
    if (log && q.x.some(v => !(v > 0))) return refuse(analysis, 'log_needs_positive_values');
    const x = Float64Array.from(log ? q.x.map(Math.log) : q.x).sort(), n = x.length;
    const base = { n, unit: q.unit, counts: q.counts };
    if (n < minN) return refuse(analysis, `fewer_than_${minN}_values`, base);
    if (!(x[n - 1] > x[0])) return refuse(analysis, 'no_spread', base);
    // Differences from the middle value first (exact, or nearly, for values that share a large offset), then an exact
    // power-of-two scaling so that squares cannot overflow or vanish.
    const mid = x[n >> 1], d = Array.from(x, v => v - mid);
    const unit = 2 ** Math.floor(Math.log2(Math.max(Math.abs(d[0]), Math.abs(d[n - 1]))));
    if (!(unit > 0) || !Number.isFinite(unit)) return refuse(analysis, 'no_spread', base);
    const m = ksum(d.map(v => v / unit)) / n;
    const sd = Math.sqrt(ksum(d.map(v => (v / unit - m) ** 2)) / (n - 1));
    if (!(sd > 0) || !Number.isFinite(sd)) return refuse(analysis, 'no_spread', base);
    const z = d.map(v => (v / unit - m) / sd);
    let ties = false; for (let i = 1; i < n; i++) if (x[i] === x[i - 1]) { ties = true; break; }
    return { z, n, log, base, notes: ['information_only_never_switches_the_test', ...(ties ? ['ties_present'] : [])] };
  }
  const out = (analysis, q, test) => ({ ok: true, analysis, ...q.base, scale: q.log ? 'log' : 'raw', hypothesis: q.log ? 'lognormal' : 'normal',
    test: { ...test, sided: 'one', alpha: ALPHA }, switchesTest: false, notes: q.notes });

  function andersonDarling(input, options = {}) {
    const A = 'anderson_darling', q = prepare(A, input, options, AD_MIN_N); if (q.ok === false) return q;
    const { z, n } = q; let s = 0;
    const logCdf = v => (v < -TAIL_Z ? logTailSeries(-v) : Math.log(B.norm_cdf(v)));   // ln Phi(v); ln(1 - Phi(v)) is ln Phi(-v)
    for (let i = 0; i < n; i++) s += (2 * i + 1) * (logCdf(z[i]) + logCdf(-z[n - 1 - i]));
    const A2 = -n - s / n, adjusted = A2 * (1 + 0.75 / n + 2.25 / (n * n));
    if (!Number.isFinite(A2) || !(adjusted >= 0)) return refuse(A, 'not_computable', q.base);   // a value so far out that its tail area is 0 in double precision
    const p = andersonDarlingP(adjusted);
    const shown = p === null || p < P_FLOOR_SHOWN ? { p: null, pBelow: P_FLOOR_SHOWN, shown: '<1e-15', belowFloor: true } : pDisplay(Math.min(1, p));
    return out(A, q, { statistic: 'A2', method: 'anderson_darling_1954', value: A2, adjusted, pMethod: 'stephens_1986', ...shown });
  }

  function lilliefors(input, options = {}) {
    const A = 'lilliefors', q = prepare(A, input, options, LILLIEFORS_MIN_N); if (q.ok === false) return q;
    const { z, n } = q; let D = 0;
    for (let i = 0; i < n; i++) {
      // each difference from whichever tail is the smaller, so nothing is lost by subtraction near 0 or 1
      const lowTail = z[i] < 0, F = lowTail ? B.norm_cdf(z[i]) : B.norm_sf(z[i]);
      const above = lowTail ? (i + 1) / n - F : F - (n - 1 - i) / n, below = lowTail ? F - i / n : (n - i) / n - F;
      if (above > D) D = above; if (below > D) D = below;
    }
    if (!Number.isFinite(D) || !(D > 0)) return refuse(A, 'not_computable', q.base);
    const p = lillieforsP(D, n);
    const shown = p === null ? { p: null, pAbove: 0.1, shown: '>0.1', belowFloor: false }
      : p < P_FLOOR_SHOWN ? { p: null, pBelow: P_FLOOR_SHOWN, shown: '<1e-15', belowFloor: true } : pDisplay(p);   // far below the range the formula was fitted for: a bound
    if (n > 1000) q.notes.push('p_less_accurate_above_n_1000');
    return out(A, q, { statistic: 'D', method: 'lilliefors_1967', value: D, pMethod: 'dallal_wilkinson_1986', ...shown });
  }
  return { andersonDarling, lilliefors };
}

let pending = null;
/** Loads the distributions module once; options.distBytes: its WebAssembly bytes (the browser passes them). */
export function load(options = {}) {
  if (!pending) pending = loadBoost((options || {}).distBytes).then(B => createNormality({ B })).catch(e => { pending = null; throw e; });
  return pending;
}
