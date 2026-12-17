// Power by simulation (catalogue row 26.4). Written from the binomial estimate of a rejection rate:
// the number of rejections in N independent seeded simulations is Binomial(N, power).
//   createPower({ dist }).run({ generate(rng, tools), analyse(data, tools), alpha, seed, sims,
//     target, minSims, maxSims, batch, level })
// generate(rng, tools) returns one simulated data set; tools = { normal(), normals(n, mean, sd),
//   uniform(), below(n) } all drawn from the one seeded generator (rng.mjs). Normal deviates are the
//   inverse CDF (dist.normInv) of one 53-bit uniform, so they are the same in every engine.
// analyse(data) returns a P value (number), or { p } or { reject: true|false }. NaN or a throw counts
//   as a failed analysis: it is NOT a rejection and is reported in `failed` (power is over all sims).
// Fixed number: sims = N. Stopping rule: target = { se } (stop when the Monte Carlo SE
//   sqrt(p'(1-p')/N) <= se, p' = (rejections + 2)/(N + 4) so a rate of 0 or 1 never gives SE 0) or { halfWidth } (stop when the Wilson interval half width <= halfWidth);
//   checked after minSims (default 200) and then every batch (default 100); never past maxSims
//   (default 1,000,000). Result `stoppedBy`: 'fixed' | 'precision' | 'maxSims'.
// The sims are one sequence from one seed, so a stopped run equals the first N of a longer run.
// Result: { power, mcSe, interval (Wilson, level default 0.95), sims, rejections, failed, alpha,
//   seed, generator, stoppedBy, target, achievedHalfWidth }.
// Known limits: stopping on precision is a sequential rule; with a target that is reached early the
// estimate can lean slightly toward the value at which the target is met soonest, so for a published
// power use a fixed N planned with `simsFor`. Wilson, not Wald, so power near 0 or 1 is not given an
// interval of zero width.
import { createRng } from './rng.mjs';

const bad = m => { throw new Error('power: ' + m); };
const TWO53 = 9007199254740992;

/** Worst-case number of simulations for a Monte Carlo SE of `se` (p = 0.5): ceil(0.25 / se^2). */
export function simsFor(se) {
  if (!(se > 0 && se < 0.5)) bad('se must lie in (0, 0.5)');
  return Math.ceil(0.25 / (se * se) - 1e-9);
}

/** Wilson score interval for k successes in n trials at z. */
export function wilson(k, n, z) {
  const p = k / n, z2 = z * z, den = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / den, half = (z / den) * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n));
  return { lower: k === 0 ? 0 : Math.max(0, centre - half), upper: k === n ? 1 : Math.min(1, centre + half) };
}

export function createPower({ dist } = {}) {
  if (!dist || typeof dist.normInv !== 'function') bad('dist (from loadDist) is needed');
  function run(o = {}) {
    const { generate, analyse } = o;
    if (typeof generate !== 'function' || typeof analyse !== 'function') bad('generate and analyse must be functions');
    const alpha = o.alpha ?? 0.05, level = o.level ?? 0.95;
    if (!(alpha > 0 && alpha < 1) || !(level > 0 && level < 1)) bad('alpha and level must lie between 0 and 1');
    const seed = o.seed ?? 1;
    const target = o.target ?? null;
    const batch = o.batch ?? 100, minSims = o.minSims ?? 200, maxSims = o.maxSims ?? 1000000;
    let fixed = null;
    if (o.sims != null) {
      if (target) bad('give sims (a fixed number) or target (a stopping rule), not both');
      if (!Number.isInteger(o.sims) || o.sims < 1) bad('sims must be a whole number of at least 1');
      fixed = o.sims;
    } else if (!target || !(target.se > 0 || target.halfWidth > 0)) bad('give sims or target: { se } or { halfWidth }');
    if (!Number.isInteger(batch) || batch < 1 || !Number.isInteger(minSims) || minSims < 1 || !Number.isInteger(maxSims) || maxSims < 1) bad('batch, minSims and maxSims must be whole numbers of at least 1');
    const z = dist.normInv(1 - (1 - level) / 2);
    const rng = createRng(seed);
    const tools = {
      uniform: () => rng.uniform(), below: n => rng.below(n),
      normal: () => { const u = rng.uniform(); return dist.normInv(u === 0 ? 1 / TWO53 : u); },
      normals: (n, mean = 0, sd = 1) => Array.from({ length: n }, () => mean + sd * tools.normal()),
    };
    let N = 0, rej = 0, failed = 0, stoppedBy = fixed ? 'fixed' : 'maxSims';
    const limit = fixed ?? maxSims;
    const precise = () => {
      const p = (rej + 2) / (N + 4); // adjusted, so 0 or N rejections do not give SE 0 and stop at once
      if (target.se > 0 && Math.sqrt(p * (1 - p) / N) <= target.se) return true;
      if (target.halfWidth > 0) { const w = wilson(rej, N, z); if ((w.upper - w.lower) / 2 <= target.halfWidth) return true; }
      return false;
    };
    while (N < limit) {
      let r = null;
      try {
        const a = analyse(generate(rng, tools), tools);
        const p = typeof a === 'number' ? a : a && a.p;
        if (a && typeof a === 'object' && typeof a.reject === 'boolean') r = a.reject;
        else if (Number.isFinite(p) && p >= 0 && p <= 1) r = p <= alpha;
      } catch (e) { r = null; }
      N++;
      if (r === null) failed++; else if (r) rej++;
      if (!fixed && N >= minSims && (N - minSims) % batch === 0 && precise()) { stoppedBy = 'precision'; break; }
    }
    const power = rej / N, w = wilson(rej, N, z);
    return { power, mcSe: Math.sqrt(power * (1 - power) / N), interval: w, level, sims: N, rejections: rej, failed, alpha,
      seed, generator: rng.generator, stoppedBy, target, achievedHalfWidth: (w.upper - w.lower) / 2 };
  }
  return { run, simsFor, wilson };
}
