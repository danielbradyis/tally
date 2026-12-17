// Block bootstrap for a stationary time series (catalogue 21.8, part): moving blocks (Kunsch 1989;
// Liu and Singh 1992) and circular blocks (Politis and Romano 1992). Written from those methods.
//   createBlockBootstrap({ dist }).run({ x, statistic(series), blockLength, type, R, seed, level })
// x: array of finite numbers (a series in time order). type: 'moving' (starts 0 to n - l, no
// wrap) or 'circular' (starts 0 to n - 1, wrapping to the front). Each resample joins
// ceil(n / l) blocks of length l and keeps the first n values. blockLength: a whole number 1 to n,
// given by the caller; seriesboot.mjs blockLength() chooses one (Politis and White 2004; agrees with np b.star). l = 1 is
// the ordinary bootstrap. Result: { estimate, replicates, se, bias, percentile, basic, R, seed,
// generator, blockLength, type, failed, reason }. Intervals are percentile and basic only: BCa
// (jackknife) and studentised assume independent rows, so they are not offered here.
// Refusals, never a wrong number: a non-finite statistic in the data or in any resample gives
// reason 'nonfinite-estimate' or 'nonfinite-resamples'; fewer than 2 values, or l > n, throws.
import { createRng } from './rng.mjs';
import { createBootstrap } from './bootstrap.mjs';

const bad = m => { throw new Error('blockBootstrap: ' + m); };

/** One resample of x (length n) from block starts drawn with rng. Exposed for testing. */
export function resampleBlocks(x, l, circular, rng, out = new Float64Array(x.length)) {
  const n = x.length, starts = circular ? n : n - l + 1;
  for (let i = 0; i < n; i += l) {
    const s = rng.below(starts), m = Math.min(l, n - i);
    for (let j = 0; j < m; j++) out[i + j] = x[circular ? (s + j) % n : s + j];
  }
  return out;
}

export function createBlockBootstrap({ dist } = {}) {
  const boot = createBootstrap({ dist });
  function run(o = {}) {
    const { x, statistic } = o;
    if (!Array.isArray(x) && !ArrayBuffer.isView(x)) bad('x must be an array of numbers');
    const n = x.length;
    if (n < 2) bad('at least 2 values are needed');
    if (typeof statistic !== 'function') bad('statistic must be a function of a series');
    const type = o.type ?? 'circular';
    if (type !== 'moving' && type !== 'circular') bad('type must be "moving" or "circular"');
    const l = o.blockLength;
    if (!Number.isInteger(l) || l < 1 || l > n) bad('blockLength must be a whole number from 1 to the series length');
    const R = o.R ?? 999, level = o.level ?? 0.95;
    if (!Number.isInteger(R) || R < 2) bad('R must be a whole number of at least 2');
    const seed = o.seed ?? 1, rng = createRng(seed);
    const base = { blockLength: l, type, R, seed, generator: rng.generator, n };
    if (Array.from(x).some(v => typeof v !== 'number' || !Number.isFinite(v))) bad('every value must be a finite number');
    const t0 = statistic(Float64Array.from(x));
    if (!Number.isFinite(t0)) return { ...base, estimate: t0, reason: 'nonfinite-estimate' };
    const t = new Float64Array(R), buf = new Float64Array(n), circ = type === 'circular';
    let failed = 0;
    for (let r = 0; r < R; r++) { t[r] = statistic(resampleBlocks(x, l, circ, rng, buf)); if (!Number.isFinite(t[r])) failed++; }
    if (failed) return { ...base, estimate: t0, failed, reason: 'nonfinite-resamples' };
    const b = boot.fromReplicates({ t0, t }), iv = boot.intervals(b, { level, types: ['percentile', 'basic'] })[0];
    return { ...base, estimate: t0, replicates: t, se: iv.se, bias: iv.bias, percentile: iv.percentile, basic: iv.basic, level, failed: 0, reason: null };
  }
  return { run, resampleBlocks };
}
