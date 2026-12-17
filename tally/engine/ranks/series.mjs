// Trend and change in one series: Mann-Kendall trend test, Theil-Sen slope with Sen's interval, Pettitt's
// change point. Formulas: Mann (1945), Kendall (1975); Sen (1968) "Estimates of the regression coefficient
// based on Kendall's tau", JASA 63, 1379-1389 (interval, eq. 2.6); Gilbert (1987) "Statistical methods for
// environmental pollution monitoring", sections 16.4 and 16.5; Pettitt (1979) "A non-parametric approach to
// the change-point problem", Applied Statistics 28, 126-135. Clean-room from the formulas.
import { checkNumbers, fail, midranks, hasDist, dist } from './core.mjs';
import { kendallSTest, varS } from './assoc.mjs';

const tieSizes = (a) => midranks(a).ties;
const roundHalfEven = (v) => { const f = Math.floor(v), d = v - f; return d > 0.5 || (d === 0.5 && f % 2 !== 0) ? f + 1 : f; };

// Kendall's S of values against their order (or against x), O(n^2) with a size guard.
function kendallS(x, y) {
  const n = y.length;
  if (n * n > 4e8) fail('too_large'); // n up to 20,000, about 1.5 s
  let S = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) S += Math.sign(x[j] - x[i]) * Math.sign(y[j] - y[i]);
  return S;
}

// Mann-Kendall trend test of y in the order given (or against times x). S = sum sign(y_j - y_i) over i < j.
// options: { method = 'auto' | 'exact' | 'montecarlo' | 'normal', correct = true, B, seed, budget }
// auto: below 50 values the exact distribution of S (with ties the conditional permutation distribution,
// tiedS.mjs; Monte Carlo when that is over budget), else the normal approximation with the tie-corrected variance
// and a continuity correction of 1 (Kendall 1975; Gilbert 1987). See kendallSTest in assoc.mjs.
export function mannKendall(y, options = {}) {
  const { correct = true, x } = options;
  checkNumbers(y);
  const n = y.length;
  if (n < 3) fail('too_few');
  const t = x ? checkNumbers(x) : Array.from({ length: n }, (_, i) => i + 1);
  if (t.length !== n) fail('bad_input');
  const S = kendallS(t, y), tx = tieSizes(t), ty = tieSizes(y);
  const pairs = n * (n - 1) / 2;
  const tau = S / pairs, tauB = S / Math.sqrt((pairs - tx.reduce((a, v) => a + v * (v - 1) / 2, 0)) * (pairs - ty.reduce((a, v) => a + v * (v - 1) / 2, 0)));
  const V = varS(n, tx, ty);
  const out = { S, n, tau, tauB, varS: V };
  const gt = groupsOf(t), gy = groupsOf(y);
  const tied = tx.length > 0 || ty.length > 0;
  const test = kendallSTest(S, n, gt.sizes, gy.sizes, tied, { ...options, correct },
    () => ({ x: gt.labels, y: gy.labels, R: gt.sizes.length, C: gy.sizes.length }));
  return { ...out, ...test };
}

// Group sizes in value order and each value's group index.
function groupsOf(v) {
  const u = [...new Set(v)].sort((a, b) => a - b), at = new Map(u.map((x, i) => [x, i]));
  const sizes = new Array(u.length).fill(0), labels = v.map((x) => at.get(x));
  for (const l of labels) sizes[l]++;
  return { sizes, labels };
}

// Theil-Sen slope: median of the pairwise slopes (y_j - y_i) / (x_j - x_i) over pairs with x_j != x_i.
// Interval (Sen 1968; Gilbert 1987, 16.5): C = z * sqrt(Var S), with Var S tie-corrected for both variables;
// the limits are the ordered slopes number round((N - C) / 2) and round((N + C) / 2) + 1 (1-based, rounding
// half to even), as SciPy's theilslopes; R's trend::sens.slope takes round((N + C)/2 + 1) for the upper limit, which
// differs only when (N + C)/2 is exactly an even whole number plus a half. Intercept: median(y) - slope * median(x)
// (Conover 1999, 5.5; SciPy's 'separate').
// options: { x (default 1 .. n), conf = 0.95 }
export function theilSen(y, options = {}) {
  const { conf = 0.95 } = options;
  checkNumbers(y);
  if (!(conf > 0 && conf < 1)) fail('bad_confidence');
  const n = y.length;
  const x = options.x ? checkNumbers(options.x) : Array.from({ length: n }, (_, i) => i + 1);
  if (x.length !== n) fail('bad_input');
  if (n < 2) fail('too_few');
  if (n * (n - 1) / 2 > 2e7) fail('too_large'); // about 2.5 s at the limit (n about 6,300)
  const s = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (x[j] !== x[i]) s.push((y[j] - y[i]) / (x[j] - x[i]));
  const N = s.length;
  if (N === 0) fail('no_information');
  const sl = Float64Array.from(s).sort();
  const med = (a) => { const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  const slope = med(sl);
  const intercept = med(Float64Array.from(y).sort()) - slope * med(Float64Array.from(x).sort());
  let ci = [NaN, NaN];
  if (hasDist()) {
    const C = dist().norm_isf((1 - conf) / 2) * Math.sqrt(varS(n, tieSizes(x), tieSizes(y)));
    const lo = Math.max(1, roundHalfEven((N - C) / 2)), hi = Math.min(N, roundHalfEven((N + C) / 2) + 1);
    ci = [sl[lo - 1], sl[hi - 1]];
  }
  return { slope, intercept, ci, conf, pairs: N, n };
}

// Pettitt's change-point test. U_t = sum over i <= t < j of sign(y_i - y_j); K = max |U_t|; the change point is
// the first t where |U_t| = K (the last value of the first segment, 1-based). U_t is built from midranks in
// O(n log n): U_t = U_(t-1) + (2 r_t - n - 1), a whole number (2 r_t is one).
// P values:
//  - exact: P(K >= K_obs) over every ordering of the values (the permutation distribution; with ties, every
//    distinct arrangement of the multiset, each equally likely). Dynamic programming over the multiset of values
//    already placed (state: how many of each distinct value; at most 2^22 = 4,194,304 states, so every untied
//    series up to n = 22, and longer ones with ties): h(s) = share of the arrangements of s's values whose prefixes
//    reach |U| >= K_obs somewhere (pettittExact); P = h(all), summed directly (no 1 - x cancellation).
//  - approximate (Pettitt 1979, eq. 2.4): 2 exp(-6 K^2 / (n^3 + n^2)), capped at 1, as R's trend::pettitt.test;
//    conservative for small n; R applies it with ties unchanged, and so does Tally.
// options: { method = 'auto' | 'exact' | 'approximate', maxStates = 4194304 }; auto: exact within maxStates.
export function pettitt(y, options = {}) {
  const { method = 'auto', maxStates = 4194304 } = options;
  if (!['auto', 'exact', 'approximate'].includes(method)) fail('bad_method');
  checkNumbers(y);
  const n = y.length;
  if (n < 3) fail('too_few');
  const { ranks } = midranks(y);
  const U = new Float64Array(n - 1);
  let u = 0, K = -1, at = 0;
  for (let t = 0; t < n - 1; t++) {
    u += 2 * ranks[t] - n - 1;
    U[t] = u;
    if (Math.abs(u) > K + 1e-9) { K = Math.abs(u); at = t + 1; }
  }
  K = Math.round(K);
  const pApprox = Math.min(1, 2 * Math.exp(-6 * K * K / (n ** 3 + n ** 2)));
  const out = { K, changePoint: at, U: Array.from(U, Math.round), n, pApprox };
  if (method !== 'approximate') {
    const p = pettittExact(ranks, n, K, maxStates);
    // below about 1e-300 the shares lose precision and can underflow to 0: report the floor and say so
    if (p !== null) return p < 1e-300 ? { ...out, p: 1e-300, underflow: true, method: 'exact' } : { ...out, p, method: 'exact' };
    if (method === 'exact') fail('too_large_for_exact');
  }
  return { ...out, p: pApprox, method: 'approximate' };
}

function pettittExact(ranks, n, K, maxStates) {
  if (K === 0) return 1;
  const m = new Map(); // doubled midrank -> count
  for (const r of ranks) { const d = Math.round(2 * r); m.set(d, (m.get(d) || 0) + 1); }
  const step = [], cnt = [];
  for (const [d, c] of m) { step.push(d - n - 1); cnt.push(c); }
  const G = cnt.length, radix = new Array(G);
  let total = 1;
  for (let g = 0; g < G; g++) { radix[g] = total; total *= cnt[g] + 1; if (total > maxStates) return null; }
  // h(s) = H(s) / A(s), the share of s's arrangements that reach the band; A(s - e_g) / A(s) = a_g / t, so
  // h(s) = 1 where |U(s)| >= K (0 < t < n), else sum over g of (a_g / t) h(s - e_g). Ratios stay in [0, 1]: no
  // overflow (raw counts pass 1.8e308 from n of about 1,030 with two distinct values).
  const h = new Float64Array(total), a = new Int32Array(G);
  let Ucur = 0, t = 0;
  for (let code = 1; code < total; code++) {
    for (let g = 0; ; g++) { // odometer: next multiset in code order, keeping U and t
      if (a[g] < cnt[g]) { a[g]++; Ucur += step[g]; t++; break; }
      Ucur -= a[g] * step[g]; t -= a[g]; a[g] = 0;
    }
    if (t < n && Math.abs(Ucur) >= K) { h[code] = 1; continue; }
    let sh = 0;
    for (let g = 0; g < G; g++) if (a[g] > 0) sh += a[g] * h[code - radix[g]];
    h[code] = sh / t;
  }
  return Math.min(1, h[total - 1]);
}
