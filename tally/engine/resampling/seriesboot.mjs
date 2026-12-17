// Series bootstrap (catalogue 21.8, rest): automatic block length and the stationary bootstrap.
// Written from the papers: Politis and Romano (1994) JASA 89:1303 (stationary bootstrap: blocks of
// geometric length with mean b, wrapping); Politis and White (2004) Econometric Reviews 23:53 and the
// correction of Patton, Politis and White (2009) Econometric Reviews 28:372 (block length).
//   blockLength(x) -> { stationary, circular, moving, mHat, M, bMax, n }
//     stationary and circular are the real-valued estimates of the best mean / fixed block length,
//     each capped at bMax = ceil(min(3 sqrt(n), n / 3)); moving equals circular (same asymptotic
//     constant, Lahiri 1999). Flat-top lag window lambda(t) = 1 for |t| <= 1/2, 2(1 - |t|) to 1.
//     mHat: the first lag of the first run of K lags with |rho| < c sqrt(log10(n) / n), c = 1.96,
//     K = max(5, ceil(log10 n)), among lags 1 to mMax = ceil(sqrt n) + K; with no such run, the
//     largest significant lag (1 if none); M = min(2 mHat, mMax). These details follow R np b.star
//     (the reference; Python arch uses c = 2 and another autocorrelation divisor). mHat here, as in
//     np, is one lag more than Politis and White's (whose run starts at mHat + 1), so M can be 2 more.
//     G = sum_{|k|<=M} lambda(k/M) |k| R(k); g0 = sum_{|k|<=M} lambda(k/M) R(k);
//     D_SB = 2 g0^2, D_CB = (4/3) g0^2 (the 2009 correction); b = (2 G^2 / D)^(1/3) n^(1/3).
//     A series with R(0) = 0 (constant) throws. A b below 1 is returned as 1 (`raw` keeps it).
//   createSeriesBootstrap({ dist }).run({ x, statistic, type, blockLength | 'auto', R, seed, level,
//     types }) -> as blockbootstrap.mjs's run, plus blockLengthChosen ('auto' | 'given') and the
//     blockLength result. type 'stationary' (mean block length, real >= 1), 'moving' or
//     'circular' (whole number; 'auto' rounds the estimate, at least 1, at most n).
//   Intervals: percentile and basic. BCa is refused for series (types including 'bca' give
//   bca: { reason: 'bca-not-valid-for-series' }): its acceleration and bias correction rest on
//   independent rows (Efron 1987); second-order results for blocks exist only for the studentised
//   form (Goetze and Kunsch 1996; Lahiri 2003 ch. 6), and the block length here targets variance.
// Refusals, never a wrong number: as blockbootstrap.mjs (nonfinite-estimate, nonfinite-resamples).
import { createRng } from './rng.mjs';
import { createBootstrap } from './bootstrap.mjs';
import { createBlockBootstrap } from './blockbootstrap.mjs';

const bad = m => { throw new Error('seriesBootstrap: ' + m); };

function checkSeries(x, min = 2) {
  if (!Array.isArray(x) && !ArrayBuffer.isView(x)) bad('x must be an array of numbers');
  if (x.length < min) bad(`at least ${min} values are needed`);
  for (const v of x) if (typeof v !== 'number' || !Number.isFinite(v)) bad('every value must be a finite number');
}

/** Autocovariances R(0..K) with divisor n, about the mean. */
export function autocov(x, K) {
  const n = x.length;
  let mu = 0; for (const v of x) mu += v; mu /= n;
  const d = Float64Array.from(x, v => v - mu), out = new Float64Array(K + 1);
  for (let k = 0; k <= K && k < n; k++) { let s = 0; for (let i = 0; i + k < n; i++) s += d[i] * d[i + k]; out[k] = s / n; }
  return out;
}

const flatTop = t => { const a = Math.abs(t); return a <= 0.5 ? 1 : a <= 1 ? 2 * (1 - a) : 0; };

/** Politis and White (2004) automatic block length with the Patton, Politis and White (2009) correction. */
export function blockLength(x, { c = 1.959963984540054 } = {}) {
  checkSeries(x, 3);
  const n = x.length, K = Math.max(5, Math.ceil(Math.log10(n)));
  const mMax = Math.ceil(Math.sqrt(n)) + K, bMax = Math.ceil(Math.min(3 * Math.sqrt(n), n / 3));
  const R = autocov(x, Math.min(n - 1, mMax));
  // equal values first: the mean of equal doubles can be one ulp off (0.1 ten times), leaving a variance of 1e-34
  if (!(R[0] > 0) || Array.prototype.every.call(x, v => v === x[0])) bad('the series is constant, so no block length can be estimated');
  const crit = c * Math.sqrt(Math.log10(n) / n), small = k => k >= R.length || Math.abs(R[k] / R[0]) < crit;
  // mHat: the first lag of the first run of K insignificant autocorrelations among lags 1..mMax
  let mHat = null;
  for (let m = 1; m + K - 1 <= mMax && mHat === null; m++) {
    let ok = true;
    for (let k = m; k < m + K; k++) if (!small(k)) { ok = false; break; }
    if (ok) mHat = m;
  }
  let run = mHat !== null;
  if (!run) { mHat = 1; for (let k = 1; k <= mMax; k++) if (!small(k)) mHat = k; } // no run: the largest significant lag (else 1)
  const M = Math.min(2 * mHat, mMax);
  let G = 0, g0 = R[0];
  for (let k = 1; k <= M; k++) { const w = flatTop(k / M), r = k < R.length ? R[k] : 0; G += 2 * w * k * r; g0 += 2 * w * r; }
  const n3 = Math.cbrt(n);
  const sbRaw = Math.cbrt(2 * G * G / (2 * g0 * g0)) * n3, cbRaw = Math.cbrt(2 * G * G / ((4 / 3) * g0 * g0)) * n3;
  const cap = b => Math.max(1, Math.min(bMax, b));
  return { stationary: cap(sbRaw), circular: cap(cbRaw), moving: cap(cbRaw), raw: { stationary: Math.min(bMax, sbRaw), circular: Math.min(bMax, cbRaw) },
    mHat, run, M, bMax, n, K, mMax, c };
}

/** One stationary-bootstrap resample: block starts uniform, each block ends with probability 1/b (wrapping). */
export function resampleStationary(x, b, rng, out = new Float64Array(x.length)) {
  const n = x.length, p = 1 / b;
  let j = rng.below(n);
  for (let i = 0; i < n; i++) {
    if (i > 0) { if (rng.uniform() < p) j = rng.below(n); else j = (j + 1) % n; }
    out[i] = x[j];
  }
  return out;
}

export function createSeriesBootstrap({ dist } = {}) {
  const boot = createBootstrap({ dist }), blocks = createBlockBootstrap({ dist });
  function run(o = {}) {
    const { x, statistic } = o;
    const withBca = r => ((o.types ?? []).includes('bca') ? { ...r, bca: { reason: 'bca-not-valid-for-series' } } : r);
    checkSeries(x);
    if (typeof statistic !== 'function') bad('statistic must be a function of a series');
    const type = o.type ?? 'stationary', n = x.length;
    if (!['stationary', 'moving', 'circular'].includes(type)) bad('type must be "stationary", "moving" or "circular"');
    let bl = null, l = o.blockLength ?? 'auto';
    const chosen = l === 'auto' ? 'auto' : 'given';
    if (l === 'auto') { bl = blockLength(x); l = type === 'stationary' ? bl.stationary : Math.min(n, Math.max(1, Math.round(bl[type]))); }
    if (type !== 'stationary') {
      const r = blocks.run({ ...o, x, statistic, type, blockLength: l });
      return withBca({ ...r, blockLengthChosen: chosen, blockLengthEstimate: bl });
    }
    if (!(typeof l === 'number' && l >= 1 && l <= n)) bad('blockLength (mean) must be a number from 1 to the series length');
    const R = o.R ?? 999, level = o.level ?? 0.95;
    if (!Number.isInteger(R) || R < 2) bad('R must be a whole number of at least 2');
    const seed = o.seed ?? 1, rng = createRng(seed);
    const base = { blockLength: l, type, R, seed, generator: rng.generator, n, blockLengthChosen: chosen, blockLengthEstimate: bl };
    const t0 = statistic(Float64Array.from(x));
    if (!Number.isFinite(t0)) return { ...base, estimate: t0, reason: 'nonfinite-estimate' };
    const t = new Float64Array(R), buf = new Float64Array(n);
    let failed = 0;
    for (let r = 0; r < R; r++) { t[r] = statistic(resampleStationary(x, l, rng, buf)); if (!Number.isFinite(t[r])) failed++; }
    if (failed) return { ...base, estimate: t0, failed, reason: 'nonfinite-resamples' };
    const b = boot.fromReplicates({ t0, t }), iv = boot.intervals(b, { level, types: ['percentile', 'basic'] })[0];
    return withBca({ ...base, estimate: t0, replicates: t, se: iv.se, bias: iv.bias, percentile: iv.percentile, basic: iv.basic, level, failed: 0, reason: null });
  }
  return { run, blockLength, resampleStationary };
}
