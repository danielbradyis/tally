// Studentised block bootstrap interval for the mean of a series (catalogue 21.8; the interval with
// second-order theory for dependent data). Written from: Goetze and Kunsch (1996) Ann Stat 24:1914
// (studentised moving blocks; the resample variance from the resampled blocks); Lahiri (2003)
// "Resampling methods for dependent data" ch. 6 (moving and circular blocks, centring at E* X*bar);
// Politis and Romano (1994) JASA 89:1303, Lemma 1 (exact bootstrap variance of the stationary mean).
//   createStudentisedBlock({ dist }).run({ x, type = 'moving' | 'circular' | 'stationary',
//     blockLength, R = 9999, seed = 1, level = 0.95 }) -> { estimate, se, studentised { lower, upper,
//     extreme } | { reason }, quantiles [lo, hi], k, n1, center, R, seed, blockLength, type,
//     replicates (T*), means (X*) }
// Moving and circular (block length l, a whole number): k = floor(n / l) blocks of l, n1 = k l.
//   B_i are the means of all N candidate blocks (N = n - l + 1 moving; N = n circular, wrapping),
//   Bbar their mean (= the series mean for circular).
//   Original: sigma^2 = l (1/N) sum_i (B_i - Bbar)^2; se = sigma / sqrt(n); estimate = series mean.
//   Resample: k blocks drawn with replacement; X* = mean of their B; s*^2 = l (1/k) sum_j (B*_j - X*)^2;
//   T* = sqrt(n1) (X* - Bbar) / s*. Interval: estimate - se q*_(1 - a/2), estimate - se q*_(a/2).
// Stationary (mean block length b, real >= 1; Politis and Romano): blocks start uniformly, lengths
//   geometric with mean b, wrapping, cut at n. Original: sigma^2 = n Var*(X*) exactly (Lemma 1);
//   resample: s*^2 = (1/n) sum_j (S*_j - L_j X*)^2 over its blocks (block sums S, lengths L);
//   T* = sqrt(n) (X* - Xbar) / s*. No second-order theory is published for this form (stated in
//   the result as theory: 'none'); it is checked here by coverage only.
// Quantiles: the (R + 1)p order statistic of bootstrap.mjs. A resample whose blocks all have the same
//   mean has s* = 0 and T* = +-Infinity (kept: a real atom of the bootstrap law; 0 if X* = centre too);
//   a stationary resample made of one block is a rotation of the series (X* = Xbar), T* = 0. Both are
//   counted in `degenerate`. Equal block means are detected directly, and s*^2 within rounding of 0
//   (ZERO_TOL) counts as 0. If a needed quantile is infinite the interval is refused ('infinite-quantile').
// Refusals: fewer-than-2-blocks (k < 2), zero-variance (sigma = 0), nonfinite-estimate.
import { createRng } from './rng.mjs';
import { createBootstrap } from './bootstrap.mjs';

const bad = m => { throw new Error('studentised block bootstrap: ' + m); };
export const ZERO_TOL = 64 * Number.EPSILON; // s*^2 at or below k (ZERO_TOL max |block value|)^2 counts as 0

/** Politis and Romano (1994) Lemma 1: n Var*(X*bar) of the stationary bootstrap, mean block length b. */
export function stationaryVariance(x, b) {
  const n = x.length, q = 1 - 1 / b;
  let m = 0; for (const v of x) m += v; m /= n;
  let s = 0;
  for (let i = 0; i < n; i++) s += (x[i] - m) ** 2;
  let out = s / n;
  for (let i = 1; i < n; i++) {
    let c = 0;
    for (let j = 0; j + i < n; j++) c += (x[j] - m) * (x[j + i] - m);
    out += 2 * ((1 - i / n) * q ** i + (i / n) * q ** (n - i)) * (c / n);
  }
  return out;
}

/** Means of all candidate blocks of length l (moving: n - l + 1; circular: n, wrapping). */
export function blockMeans(x, l, circular) {
  const n = x.length, N = circular ? n : n - l + 1, out = new Float64Array(N);
  for (let i = 0; i < N; i++) { let s = 0; for (let j = 0; j < l; j++) s += x[(i + j) % n]; out[i] = s / l; }
  return out;
}

export function createStudentisedBlock({ dist } = {}) {
  const boot = createBootstrap({ dist });
  function run(o = {}) {
    const { x } = o;
    if (!(Array.isArray(x) || ArrayBuffer.isView(x)) || x.length < 4) bad('x must be a series of at least 4 numbers');
    if (Array.from(x).some(v => typeof v !== 'number' || !Number.isFinite(v))) bad('every value must be a finite number');
    const type = o.type ?? 'moving', n = x.length, R = o.R ?? 9999, level = o.level ?? 0.95, seed = o.seed ?? 1;
    if (!['moving', 'circular', 'stationary'].includes(type)) bad('type must be "moving", "circular" or "stationary"');
    if (!Number.isInteger(R) || R < 2) bad('R must be a whole number of at least 2');
    if (!(level > 0 && level < 1)) bad('level must lie between 0 and 1');
    const l = o.blockLength, rng = createRng(seed);
    let mean = 0; for (const v of x) mean += v; mean /= n;
    const base = { type, blockLength: l, R, seed, level, n, generator: rng.generator, estimate: mean };
    const T = new Float64Array(R), M = new Float64Array(R);
    let sigma2, center, k = null, n1 = n, degenerate = 0;
    if (type !== 'stationary') {
      if (!Number.isInteger(l) || l < 1 || l > n) bad('blockLength must be a whole number from 1 to the series length');
      k = Math.floor(n / l); n1 = k * l;
      if (k < 2) return { ...base, k, n1, reason: 'fewer-than-2-blocks' };
      const B = blockMeans(x, l, type === 'circular'), N = B.length;
      center = 0; for (const v of B) center += v; center /= N;
      let s = 0; for (const v of B) s += (v - center) ** 2;
      sigma2 = l * s / N;
      const pick = new Float64Array(k), rn1 = Math.sqrt(n1);
      for (let r = 0; r < R; r++) {
        let m = 0;
        let same = true, big = 0;
        for (let j = 0; j < k; j++) { pick[j] = B[rng.below(N)]; m += pick[j]; if (pick[j] !== pick[0]) same = false; big = Math.max(big, Math.abs(pick[j])); }
        // equal block means: X* is that mean exactly and s* = 0 (a mean of k equal doubles can be one
        // ulp off, which would make T* a huge finite number instead of the +-Infinity atom)
        m = same ? pick[0] : m / k; M[r] = m;
        let v = 0; if (!same) for (let j = 0; j < k; j++) v += (pick[j] - m) ** 2;
        if (v <= k * (ZERO_TOL * big) ** 2) v = 0;
        const num = rn1 * (m - center), den = Math.sqrt(l * v / k);
        T[r] = den === 0 ? (num === 0 ? 0 : num * Infinity) : num / den; if (den === 0) degenerate++;
      }
    } else {
      if (!(typeof l === 'number' && l >= 1 && l <= n)) bad('blockLength (mean) must be a number from 1 to the series length');
      center = mean; sigma2 = stationaryVariance(x, l);
      const pre = new Float64Array(2 * n + 1);
      for (let i = 0; i < 2 * n; i++) pre[i + 1] = pre[i] + x[i % n];
      const logq = Math.log1p(-1 / l), starts = [], lens = [], rn = Math.sqrt(n);
      for (let r = 0; r < R; r++) {
        starts.length = 0; lens.length = 0;
        let used = 0, tot = 0;
        while (used < n) {
          const s = rng.below(n), u = rng.uniform();
          // geometric length on 1, 2, ... with mean b (b = 1: every block has length 1)
          let L = l === 1 ? 1 : 1 + Math.floor(Math.log1p(-u) / logq);
          if (L > n - used) L = n - used;
          starts.push(s); lens.push(L); used += L; tot += pre[s + L] - pre[s];
        }
        const m = tot / n; M[r] = m;
        let v = 0, big = 0;
        for (let j = 0; j < starts.length; j++) { const S = pre[starts[j] + lens[j]] - pre[starts[j]]; v += (S - lens[j] * m) ** 2; big = Math.max(big, Math.abs(S)); }
        if (v <= starts.length * (ZERO_TOL * big) ** 2) v = 0; // zero but for rounding
        const num = rn * (m - center), den = Math.sqrt(v / n);
        // one block covering the series: a rotation, X* = Xbar exactly (rounding aside), so T* = 0
        T[r] = starts.length === 1 ? 0 : den === 0 ? (num === 0 ? 0 : num * Infinity) : num / den; if (den === 0 || starts.length === 1) degenerate++;
      }
    }
    if (Array.prototype.every.call(x, v => v === x[0])) sigma2 = 0; // a constant series: the mean of equal doubles can be one ulp off
    const se = Math.sqrt(sigma2 / n), out = { ...base, k, n1, center, se, theory: type === 'stationary' ? 'none' : 'second-order (Goetze and Kunsch 1996)' };
    if (!(sigma2 > 0)) return { ...out, reason: 'zero-variance' };
    out.degenerate = degenerate;
    const a = 1 - level, sorted = Float64Array.from(T).sort();
    const lo = boot.orderQuantile(sorted, a / 2), hi = boot.orderQuantile(sorted, 1 - a / 2);
    out.quantiles = [lo.value, hi.value];
    out.studentised = Number.isFinite(lo.value) && Number.isFinite(hi.value)
      ? { lower: mean - se * hi.value, upper: mean - se * lo.value, extreme: lo.extreme || hi.extreme }
      : { reason: 'infinite-quantile' };
    out.replicates = T; out.means = M; // means: X* of each resample (n1 Var*(X*) = sigma^2 exactly)
    return out;
  }
  return { run, blockMeans, stationaryVariance };
}
