// Permutation tests: two independent samples (relabelling) and paired data (sign flips).
// Exact when the number of rearrangements is small, Monte Carlo with a stated error otherwise.
// Written from the method (Fisher 1935; Pitman 1937; Ernst 2004, Stat Sci 19:676; Monte Carlo
// P value (b + 1)/(B + 1): Davison and Hinkley 1997, 4.2; Phipson and Smyth 2010, Stat Appl
// Genet Mol Biol 9:39). No code from R's coin or perm (GPL) was read.
//
//   twoSample(x, y, { statistic, alternative, draws, seed, exactLimit, rng })
//   pairedSignFlip(d, { alternative, draws, seed, exactLimit, rng })     d = x - y, row by row
//
// statistic: 'meanDiff' (default: mean(x) - mean(y)) or a function (a, b) -> number.
// alternative: 'two-sided' (|T*| >= |T|; right for a statistic that is symmetric about 0 under
// the null, as the mean difference is), 'greater' (T* >= T), 'less' (T* <= T).
// Exact: every one of the C(n + m, n) relabellings (or 2^n sign patterns) is visited when that
// number is at most exactLimit (default 1,000,000); P = count / number, the data as observed
// included. Monte Carlo: `draws` random rearrangements (default 9,999) from the seeded generator;
// P = (count + 1) / (draws + 1), never 0; `mcSe` = sqrt(p (1 - p) / draws) with p = count / draws
// is the Monte Carlo standard error and `interval99` a 99% Wilson interval for the exact P.
// `tieRule` in the result says which rule of "Ties" ran: 'exact-decimal' (rule 1), 'rounding-bound'
// (rule 2: a tie on paper can then be missed when values mix very different magnitudes) or
// 'relative' (a function statistic).
// A rearrangement equal to the observed statistic on paper counts as "as extreme" (see "Ties"
// below): without it the last digit moves the count.
//   differences(x, y)   d = x - y row by row, exact on the decimals typed (1000.7 - 1000.6 is 0.1)

import { createRng } from './rng.mjs';

export const TIE_TOL = 1e-9;
export const EXACT_LIMIT = 1000000;
const Z99 = 2.5758293035489004;

function bad(message) { throw new Error('permutation: ' + message); }

function numbers(a, what) {
  if (a == null || !(a.length >= 1)) bad(what + ' is missing or empty');
  const out = Float64Array.from(a);
  for (let i = 0; i < out.length; i++) if (typeof a[i] !== 'number' || !Number.isFinite(out[i])) bad(what + ' must be finite numbers (value ' + (i + 1) + ')');
  return out;
}

/** n choose k as a number; Infinity when above 2^53. */
export function choose(n, k) {
  k = Math.min(k, n - k);
  let c = 1;
  for (let i = 1; i <= k; i++) { c = (c * (n - k + i)) / i; if (c > 9007199254740992) return Infinity; }
  return Math.round(c);
}

// Ties. A rearrangement ties with the observed data when the two statistics are equal on paper.
// Rule 1, exact decimals (built-in statistics): when every value is the double nearest to a
// decimal with at most 15 places (the smallest common number of places k is used), the values are
// taken as those decimals and the test runs on the whole numbers z = 10^k v: the mean difference
// is ordered as N s - n S (s = sum of z in the first sample, S = sum of all, z centred on a whole
// number) and the paired mean as the signed sum of z; both are compared exactly, so a tie on paper
// is always a tie and nothing else is. 1000.7 against 1000.6 is 10007 against 10006. Used only
// while every number stays below 2^52 (2 N^2 max|z| for two samples, n max|z| paired).
// Rule 2, otherwise (values that are not short decimals, such as computed ones): the tolerance is
// a bound on the rounding error of the two sums compared, 4 N u sum|v| (1/n + 1/m) with u = 2^-53,
// on data centred at the pooled mean (two samples) so a large offset costs no digits; no relative
// part. A statistic given as a function: its rounding is unknown, so relative TIE_TOL only (the
// function must itself return an exact 0 where it means 0).
const U = 1.1102230246251565e-16;
function extreme(alternative, floor, rel) {
  const tol = (a, b) => Math.max(rel * Math.max(a, b), floor);
  if (alternative === 'two-sided') return (ts, t) => { const a = Math.abs(ts), b = Math.abs(t); return a >= b - tol(a, b); };
  if (alternative === 'greater') return (ts, t) => ts >= t - tol(Math.abs(ts), Math.abs(t));
  if (alternative === 'less') return (ts, t) => ts <= t + tol(Math.abs(ts), Math.abs(t));
  bad('alternative must be "two-sided", "greater" or "less"');
}
const sumAbs = (a) => { let t = 0; for (const v of a) t += Math.abs(v); return t; };

const SAFE = 4503599627370496; // 2^52: below it Math.round(v 10^k) is the decimal's integer and sums are exact
const P10 = Array.from({ length: 16 }, (_, k) => 10 ** k); // exact doubles

/** The smallest k (0 to 15) for which every value is the double nearest to z / 10^k, z whole and
 *  below 2^52; returns { k, z } (z as exact whole numbers in a Float64Array) or null. */
export function decimalScale(values) {
  for (let k = 0; k < P10.length; k++) {
    const p = P10[k], z = new Float64Array(values.length);
    let ok = true;
    for (let i = 0; i < values.length && ok; i++) {
      const q = Math.round(values[i] * p);
      if (!(Math.abs(q) < SAFE) || q / p !== values[i]) ok = false; // q / p is correctly rounded: the nearest double to the decimal
      else z[i] = q;
    }
    if (ok) return { k, z };
  }
  return null;
}

function exactExtreme(alternative) {
  extreme(alternative, 0, 0); // checks the name
  if (alternative === 'two-sided') return (ks, k) => Math.abs(ks) >= Math.abs(k);
  if (alternative === 'greater') return (ks, k) => ks >= k;
  return (ks, k) => ks <= k;
}

/** x - y row by row, exact on the decimals: when x and y together are short decimals (rule 1 of
 *  "Ties") the result is the double nearest to the decimal difference; otherwise plain x - y. */
export function differences(x, y) {
  const a = numbers(x, 'x'), b = numbers(y, 'y');
  if (a.length !== b.length) bad('x and y must have the same number of rows');
  const all = new Float64Array(a.length * 2); all.set(a); all.set(b, a.length);
  const dec = decimalScale(all), n = a.length, out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = dec ? (dec.z[i] - dec.z[n + i]) / P10[dec.k] : a[i] - b[i]; // whole numbers below 2^52: the difference is exact
  return out;
}

function finish(base, exact, count, total, rng) {
  if (exact) return { ...base, method: 'exact', permutations: total, count, p: count / total, mcSe: 0, interval99: null, smallestP: 1 / total, seed: null, generator: null };
  const ph = count / total, z2 = Z99 * Z99;
  const centre = (ph + z2 / (2 * total)) / (1 + z2 / total);
  const half = (Z99 * Math.sqrt(ph * (1 - ph) / total + z2 / (4 * total * total))) / (1 + z2 / total);
  return { ...base, method: 'monte-carlo', permutations: total, count, p: (count + 1) / (total + 1), mcSe: Math.sqrt(ph * (1 - ph) / total),
    interval99: [Math.max(0, centre - half), Math.min(1, centre + half)], smallestP: 1 / (total + 1), seed: rng.seed, generator: rng.generator };
}

function drawsOf(options) {
  const draws = options.draws ?? 9999;
  if (!Number.isInteger(draws) || draws < 1) bad('draws must be a whole number of at least 1');
  return draws;
}

export function twoSample(x, y, options = {}) {
  const a = numbers(x, 'x'), b = numbers(y, 'y'), n = a.length, m = b.length, N = n + m;
  const custom = typeof options.statistic === 'function' ? options.statistic : null;
  if (!custom && options.statistic != null && options.statistic !== 'meanDiff') bad('statistic must be "meanDiff" or a function');
  const alternative = options.alternative ?? 'two-sided';
  const exactLimit = options.exactLimit ?? EXACT_LIMIT;
  const pooled = new Float64Array(N); pooled.set(a); pooled.set(b, n);
  if (!custom) { // the mean difference does not change when one number is taken from every value
    let centre = 0; for (const v of pooled) centre += v / N;
    for (let i = 0; i < N; i++) pooled[i] -= centre;
  }
  let total = 0; for (const v of pooled) total += v;
  // Rule 1 of "Ties": whole numbers z = 10^k v, centred on a whole number; K = N s - n S.
  let w = null, W = 0;
  if (!custom) {
    const raw = new Float64Array(N); raw.set(a); raw.set(b, n);
    const dec = decimalScale(raw);
    if (dec) {
      let mean = 0; for (const z of dec.z) mean += z / N;
      const c = Math.round(mean);
      let big = 0; for (let i = 0; i < N; i++) { dec.z[i] -= c; big = Math.max(big, Math.abs(dec.z[i])); }
      if (2 * N * N * big < SAFE) { w = dec.z; for (const z of w) W += z; }
    }
  }
  const integer = w !== null;
  const isExtreme = custom ? extreme(alternative, 0, TIE_TOL) : integer ? exactExtreme(alternative) : extreme(alternative, 4 * N * U * sumAbs(pooled) * (1 / n + 1 / m), 0);
  const A = new Float64Array(n), B = new Float64Array(m);
  // The statistic of the relabelling whose first sample is the rows in `first` (ascending);
  // under rule 1 the whole number K, which orders the relabellings as the mean difference does.
  const statOf = (first, perm) => {
    if (integer) { let s = 0; for (let i = 0; i < n; i++) s += w[first[i]]; return N * s - n * W; }
    if (!custom) { let s = 0; for (let i = 0; i < n; i++) s += pooled[first[i]]; return s / n - (total - s) / m; }
    if (perm) { for (let i = 0; i < n; i++) A[i] = pooled[perm[i]]; for (let i = 0; i < m; i++) B[i] = pooled[perm[n + i]]; }
    else {
      let ia = 0, ib = 0, next = 0;
      for (let i = 0; i < N; i++) { if (next < n && first[next] === i) { A[ia++] = pooled[i]; next++; } else B[ib++] = pooled[i]; }
    }
    return custom(A, B);
  };
  const idx = Int32Array.from({ length: n }, (_, i) => i);
  const observed = statOf(idx, null);
  if (!Number.isFinite(observed)) bad('the statistic is not a finite number on the data');
  let shown = observed;
  if (integer) { let s = 0; for (let i = 0; i < n; i++) s += pooled[i]; shown = s / n - (total - s) / m; }
  const base = { statistic: shown, alternative, n: [n, m], tieRule: custom ? 'relative' : integer ? 'exact-decimal' : 'rounding-bound' };
  // A statistic that is not a number on some rearrangement (a ratio of variances with a zero variance, say) has no
  // place in the ordering: P is then NaN with a warning and the count of such rearrangements, never a P that counts
  // them as "not as extreme" (R gives NA).
  let undefinedStatistics = 0;
  const ext = (s) => { if (Number.isNaN(s)) { undefinedStatistics++; return false; } return isExtreme(s, observed); };
  const undefinedOr = (out) => (undefinedStatistics ? { ...out, p: NaN, mcSe: NaN, interval99: null, undefinedStatistics, warning: 'statistic_not_a_number_on_some_rearrangements' } : out);
  const combos = choose(N, n);
  if (Number.isFinite(combos) && combos <= exactLimit) {
    let count = 0;
    for (;;) {
      if (ext(statOf(idx, null))) count++;
      let i = n - 1;
      while (i >= 0 && idx[i] === N - n + i) i--;
      if (i < 0) break;
      idx[i]++;
      for (let j = i + 1; j < n; j++) idx[j] = idx[j - 1] + 1;
    }
    return undefinedOr(finish(base, true, count, combos, null));
  }
  const draws = drawsOf(options), rng = options.rng || createRng(options.seed ?? 1); // seed 1 when none is given, as the other resampling modules
  const perm = Int32Array.from({ length: N }, (_, i) => i);
  let count = 0;
  for (let r = 0; r < draws; r++) {
    rng.shuffle(perm);
    if (ext(statOf(perm, perm))) count++;
  }
  return undefinedOr(finish(base, false, count, draws, rng));
}

export function pairedSignFlip(d, options = {}) {
  const d0 = numbers(d, 'the differences'), n = d0.length;
  const alternative = options.alternative ?? 'two-sided';
  const exactLimit = options.exactLimit ?? EXACT_LIMIT;
  let s0 = 0; for (const x of d0) s0 += x;
  const base = { statistic: s0 / n, alternative, n, tieRule: null };
  // Rule 1 of "Ties": the signed sum of z = 10^k d, exact; rule 2: the signed sum of d with the
  // rounding bound (n - 1) u sum|d| / n per mean, two means compared.
  const dec = decimalScale(d0);
  let big = 0; if (dec) for (const z of dec.z) big = Math.max(big, Math.abs(z));
  const integer = dec !== null && n * big < SAFE;
  const v = integer ? dec.z : d0, scale = integer ? 1 : n;
  base.tieRule = integer ? 'exact-decimal' : 'rounding-bound';
  const isExtreme = integer ? exactExtreme(alternative) : extreme(alternative, 4 * U * sumAbs(d0), 0);
  let observed = 0; for (const x of v) observed += x; observed /= scale;
  const patterns = n <= 30 ? Math.pow(2, n) : Infinity; // 2^n, exact; above 30 pairs always Monte Carlo (the pattern is a 32-bit mask)
  if (Number.isFinite(patterns) && patterns <= exactLimit) { // never an endless loop, whatever exactLimit is
    let count = 0;
    for (let mask = 0; mask < patterns; mask++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += (mask >>> i) & 1 ? -v[i] : v[i];
      if (isExtreme(s / scale, observed)) count++;
    }
    return finish(base, true, count, patterns, null);
  }
  const draws = drawsOf(options), rng = options.rng || createRng(options.seed ?? 1); // seed 1 when none is given, as the other resampling modules
  let count = 0;
  for (let r = 0; r < draws; r++) {
    let s = 0, bits = 0, left = 0;
    for (let i = 0; i < n; i++) {
      if (left === 0) { bits = rng.nextU32(); left = 32; }
      s += bits & 1 ? -v[i] : v[i];
      bits >>>= 1; left--;
    }
    if (isExtreme(s / scale, observed)) count++;
  }
  return finish(base, false, count, draws, rng);
}
