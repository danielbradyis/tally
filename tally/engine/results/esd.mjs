// Tally engine, results (outliers): the generalised extreme studentised deviate (ESD) test for up to r outliers in a
// sample from a normal distribution. Catalogue 1.13 (25 Nov 2026). Flags only: a flag marks a value for the researcher
// to look at; nothing is removed or changed (rule TA-R-7; action 'flag_only', removed 0).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Rosner 1983 (Technometrics 25:165):
//   for i = 1 .. r:  R_i = max |x - mean| / sd over the values still in (sd divisor n_left - 1); that value leaves;
//                    lambda_i = (n - i) t / sqrt((n - i - 1 + t^2) (n - i + 1)),  t the p-th t quantile on n - i - 1 df,
//                    p = 1 - alpha / (2 (n - i + 1))  (computed from the lower tail by symmetry, exact at any alpha).
//   The number of outliers is the largest i with R_i > lambda_i; the values that left at steps 1 .. i are flagged, also
//   those whose own step did not exceed its critical value (this is what protects against masking, which the
//   one-at-a-time Grubbs test repeated does not: basic.mjs 'grubbs_iterative').
// r (options.maxOutliers) must be chosen before looking at the result: default a tenth of n, at least 1, at most 10;
// allowed 1 to less than half of n. Rosner's critical values are accurate from n = 25 and adequate from 15: below 15
// the test is refused, below 25 the result carries 'critical_values_approximate_below_25_values'.
// A tie for the most extreme value takes one of the tied values (which one can depend on rounding in the mean; the
// values flagged are the same either way).
// Notes: 'more_than_half_the_values_identical' (far from normal: a flag says little); 'spread_at_rounding_level' (the
// whole spread is a few rounding steps of the values, as 0.3 against 0.1 + 0.2).
// input: a list of numbers, { values, holders } or [{ name, values, holders }] (describe.mjs readColumn). With holders
// (the cage, tank, plate of each value) the test is on the holder means, n is the number of holders and `row` is the
// holder's place in order of first appearance.
// Refusals { ok: false, analysis: 'outliers', method: 'generalised_esd', reason }: readColumn's, fewer_than_15_values,
// no_spread, bad_max_outliers, bad_alpha, not_computable. No result holds NaN or Infinity; nothing throws on bad data.
// ROUT (Motulsky and Brown 2006) is not built: no independent tool gives numbers to match (docs/jobs/partly-finish/a/NOTES.md).
//   const E = await load();   E.generalisedEsd(input, { maxOutliers, alpha })
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import { readColumn } from './describe.mjs';

export const ESD_MIN_N = 15, ESD_ACCURATE_N = 25, ESD_DEFAULT_CAP = 10;
const A = 'outliers', METHOD = 'generalised_esd';
const refuse = (reason, extra = {}) => ({ ok: false, analysis: A, method: METHOD, reason, ...extra });
const fin = v => typeof v === 'number' && Number.isFinite(v);

export function createEsd({ B }) {
  function generalisedEsd(input, options = {}) {
    const o = options || {}, q = readColumn(A, input, { options: o });
    if (q.ok === false) return refuse(q.reason);
    const n = q.x.length, base = { n, unit: q.unit };
    if (n < ESD_MIN_N) return refuse(`fewer_than_${ESD_MIN_N}_values`, base);
    const alpha = o.alpha === undefined || o.alpha === null ? 0.05 : o.alpha;
    if (!(fin(alpha) && alpha > 0 && alpha <= 0.5)) return refuse('bad_alpha', base);
    const r = o.maxOutliers === undefined || o.maxOutliers === null ? Math.max(1, Math.min(ESD_DEFAULT_CAP, Math.floor(n / 10))) : o.maxOutliers;
    if (!(Number.isInteger(r) && r >= 1 && r < n / 2)) return refuse('bad_max_outliers', base);
    // differences from the middle value, scaled by a power of two: no digits lost on a large offset, no overflow in squares
    const sorted = Float64Array.from(q.x).sort(), mid = sorted[n >> 1];
    const big = Math.max(Math.abs(sorted[0] - mid), Math.abs(sorted[n - 1] - mid));
    if (!(big > 0) || !Number.isFinite(big)) return refuse('no_spread', base);
    const unit = 2 ** Math.floor(Math.log2(big));
    const d = Float64Array.from(q.x, v => (v - mid) / unit), alive = new Uint8Array(n).fill(1);
    const steps = [], notes = [];
    // d stays as deviations from the middle value: centring on a mean that contains a far outlier would wipe the
    // digits of every other value (REVIEW-1.13.md, round 2)
    for (let i = 1, left = n; i <= r; i++, left--) {
      // mean and sd of the values still in, by plain loops (no arrays the size of the data are spread or copied)
      let sum = 0, comp = 0; for (let k = 0; k < n; k++) if (alive[k]) { const y = d[k] - comp, t = sum + y; comp = (t - sum) - y; sum = t; }   // compensated
      const m = sum / left;
      let ss = 0, at = -1, dev = -1, top = 0;
      for (let k = 0; k < n; k++) if (alive[k]) { const a = Math.abs(d[k] - m); ss += a * a; if (a > dev) { dev = a; at = k; } const b = Math.abs(d[k]); if (b > top) top = b; }
      const sd = Math.sqrt(ss / (left - 1));
      // no spread left among the remaining values (rounding-level only): no statistic can be formed
      if (!(sd > 1e-13 * Math.max(top, 1e-300)) || !Number.isFinite(sd)) { notes.push('stopped_no_spread_left'); break; }
      // the upper-tail point, taken from the lower tail by symmetry: 1 - alpha / (2 (n - i + 1)) would lose digits at small alpha
      const t = -B.t_quantile(alpha / (2 * (n - i + 1)), n - i - 1);
      const critical = (n - i) * t / Math.sqrt((n - i - 1 + t * t) * (n - i + 1)), R = dev / sd;
      if (!fin(critical) || !fin(R)) return refuse('not_computable', base);
      steps.push({ step: i, row: at, value: q.x[at], statistic: 'R', statisticValue: R, critical, exceeds: R > critical });
      alive[at] = 0;
    }
    if (!steps.length) return refuse('no_spread', base);
    let outliers = 0; for (const s of steps) if (s.exceeds) outliers = s.step;
    const flagged = steps.slice(0, outliers).map(s => ({ row: s.row, value: s.value, step: s.step, statistic: 'R', statisticValue: s.statisticValue, critical: s.critical, exceeds: s.exceeds, rule: METHOD }));
    if (flagged.some(f => !f.exceeds)) notes.push('earlier_steps_flagged_by_a_later_step');
    if (n < ESD_ACCURATE_N) notes.push('critical_values_approximate_below_25_values');
    let run = 1, longest = 1, largest = 0;
    for (let k = 1; k < n; k++) { run = sorted[k] === sorted[k - 1] ? run + 1 : 1; if (run > longest) longest = run; }
    for (let k = 0; k < n; k++) largest = Math.max(largest, Math.abs(sorted[k]));
    if (longest > n / 2) notes.push('more_than_half_the_values_identical');          // far from normal: a flag here says little
    if (big < 4e-15 * largest) notes.push('spread_at_rounding_level');   // the whole spread is a few rounding steps of the values: they print alike
    return { ok: true, analysis: A, method: METHOD, action: 'flag_only', removed: 0, ...base,
      rule: { test: 'rosner_1983', maxOutliers: r, alpha, sided: 'two', assumes: 'normal_apart_from_the_outliers' },
      outliers, flagged, steps, counts: { ...q.counts, total: n, flagged: outliers }, notes };
  }
  return { generalisedEsd };
}

let pending = null;
/** Loads the distributions module once; options.distBytes: its WebAssembly bytes (the browser passes them). */
export function load(options = {}) {
  if (!pending) pending = loadBoost((options || {}).distBytes).then(B => createEsd({ B })).catch(e => { pending = null; throw e; });
  return pending;
}
