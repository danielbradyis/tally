// Tally engine, power (precision): how many units are needed for a confidence interval of a planned width.
// Batch 5 (25 Nov 2026), catalogue row 26.22. MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the textbook
// formulas named beside each part; every number is tested against R 4.3.3 (qnorm, qt, pchisq, uniroot) and SciPy
// 1.18.1 (Brent), two routes each, in test/precision.test.mjs. Sits beside power.mjs (which plans for a test).
//
//   const W = await loadPrecision();
//   W.widthMean({ sd, halfWidth (or width), level, assurance })
//   W.widthProportion({ p, halfWidth (or width), level })
//   W.widthDifference({ sd, halfWidth (or width), level, ratio })
//
// halfWidth = the distance from the estimate to either end of the interval; width = the whole interval = 2 x
// halfWidth (give one of the two). level: confidence level, default 0.95. sd: the SD expected (from earlier data).
// n always counts independent units (animals, plots, patients), never repeated readings of one unit.
// widthMean:
//   knownSd     n = (z sd / h)^2 rounded up: right only if the SD is known, not estimated ({ exact, n }).
//   unknownSd   the smallest n with t(n - 1) sd / sqrt(n) <= h ({ continuous, n, chanceWithinWidth }): the interval
//               is built with t, but the planned SD is still treated as the SD the sample will show, so the real
//               interval is wider than planned in about half of all studies (chanceWithinWidth, 0.52 to 0.68).
//   assurance   [{ probability, n }]: the smallest n at which the interval built from the sample SD is no wider
//               than planned with that probability: P(chi-square(n - 1) <= (n - 1) n h^2 / (t^2 sd^2)) >= probability
//               (Kupper and Hafner 1989, Am Stat 43:101). Default probabilities 0.8 and 0.9.
// widthProportion: p = the proportion expected.
//   wald        n = z^2 p(1 - p) / h^2 rounded up ({ exact, n }); null with a warning when p is 0 or 1 (it would
//               say 0 units).
//   wilson      the smallest n at which the Wilson score interval at the planned p has half-width (upper - lower)/2
//               <= h ({ continuous, n, halfWidthAtN }); Wilson (1927). Fewer than Wald near 0.5, more near 0 or 1.
// widthDifference: two independent groups, common SD, group 2 has ratio x the units of group 1 (default 1).
//   knownSd     exactN1 = z^2 sd^2 (1 + 1/ratio) / h^2, the formula value (groups in the exact ratio); n1, n2 = the
//               smallest whole n1 with z sd sqrt(1/n1 + 1/n2) <= h, n2 = ratio x n1 rounded up ({ exactN1, n1, n2 }).
//   unknownSd   the smallest n1 with t(n1 + n2 - 2) sd sqrt(1/n1 + 1/n2) <= h, n2 = ratio x n1 rounded up
//               ({ n1, n2, total }). No assurance figure is given for the difference (no reference to check one).
// Refusals { ok: false, analysis, reason }: input_missing, bad_sd, half_width_missing, give_half_width_or_width_not_both,
// bad_half_width, bad_level, bad_assurance, bad_proportion, half_width_must_be_below_half, bad_ratio,
// needs_more_than_a_billion_units. Warnings: planned_sd_treated_as_exact_real_interval_often_wider (always, on the
// two-group answer and on widthMean when no assurance is asked), planned_proportion_0_or_1_simple_formula_gives_nothing,
// half_width_larger_than_distance_to_0_or_1. No result holds NaN or Infinity.
import { load as loadDist } from '../distributions/module/tally_dist.mjs';

const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export const N_MAX = 1e9;

/** Wilson score half-width (upper - lower)/2 at proportion p, n units (n may be a fraction), normal quantile z. */
export const wilsonHalfWidth = (p, n, z) => z / (1 + z * z / n) * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));

// the root of a falling function f(n) = target by bisection on [lo, hi] with f(lo) > target >= f(hi)
function fallingRoot(f, target, lo, hi) {
  for (let i = 0; i < 200 && hi - lo > 1e-13 * Math.max(1, hi); i++) { const mid = (lo + hi) / 2; if (f(mid) > target) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
// the smallest whole n >= from with ok(n), ok being false then true as n rises
function smallest(ok, from) {
  let lo = from;
  if (ok(lo)) return lo;
  let step = 1, hi = lo + 1;
  while (!ok(hi)) { lo = hi; step *= 2; hi = lo + step; if (hi > 4 * N_MAX) return null; }
  while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (ok(mid)) hi = mid; else lo = mid; }
  return hi;
}

export function createPrecision(B) {
  // from the lower tail: 1 - (1 - level) / 2 rounds to 1 (z Infinity) or loses digits at levels within 1e-15 of 1
  const zOf = level => -B.norm_quantile((1 - level) / 2), tOf = (level, df) => B.t_isf((1 - level) / 2, df);

  function common(an, input) {
    if (!isObj(input)) return refuse(an, 'input_missing');
    const hasH = input.halfWidth !== undefined && input.halfWidth !== null, hasW = input.width !== undefined && input.width !== null;
    if (hasH && hasW) return refuse(an, 'give_half_width_or_width_not_both');
    if (!hasH && !hasW) return refuse(an, 'half_width_missing');
    const h = hasH ? input.halfWidth : fin(input.width) ? input.width / 2 : NaN;
    if (!fin(h) || !(h > 0)) return refuse(an, 'bad_half_width');
    const level = input.level === undefined || input.level === null ? 0.95 : input.level;
    if (!fin(level) || !(level > 0 && level < 1)) return refuse(an, 'bad_level');
    return { h, level, z: zOf(level) };
  }
  const tooMany = an => refuse(an, 'needs_more_than_a_billion_units');

  function widthMean(input) {
    const an = 'widthmean', q = common(an, input);
    if (q.ok === false) return q;
    const { h, level, z } = q, sd = input.sd;
    if (!fin(sd) || !(sd > 0)) return refuse(an, 'bad_sd');
    let probs = input.assurance === undefined || input.assurance === null ? [0.8, 0.9] : input.assurance;
    if (input.assurance === false) probs = [];
    if (fin(probs)) probs = [probs];
    if (!Array.isArray(probs) || !probs.every(g => fin(g) && g > 0 && g < 1)) return refuse(an, 'bad_assurance');
    // only r = half-width / SD matters; working with r keeps numbers of any size from overflowing when squared (review 1, row 12)
    const r = Math.min(h / sd, 1e150), exact = (z / r) ** 2;
    if (!(exact <= N_MAX)) return tooMany(an);
    const half = n => tOf(level, n - 1) * sd / Math.sqrt(n), rel = n => tOf(level, n - 1) / Math.sqrt(n);
    const tN = smallest(n => rel(n) <= r, Math.max(2, Math.ceil(exact - 1e-9)));
    const chance = n => { const t = tOf(level, n - 1); return B.chi2_cdf(Math.min((n - 1) * n * (r / t) ** 2, 1e300), n - 1); };
    // the continuous answer lies in (tN - 1, tN]; below 2 the t quantile grows without bound, so the bracket starts above 1
    const lo = Math.max(tN - 1, 1 + 1e-9), continuous = rel(lo) <= r ? lo : fallingRoot(rel, r, lo, tN);
    const assurance = [];
    for (const g of probs) { const n = smallest(m => chance(m) >= g, 2); /* from 2, not from tN: an assurance below the chance at tN is met by a smaller n */ if (n === null) return tooMany(an); assurance.push({ probability: g, n }); }
    return { ok: true, analysis: an, unit: 'independent_unit', level, halfWidth: h, width: 2 * h, sd,
      knownSd: { exact, n: Math.max(1, Math.ceil(exact - 1e-9)) },
      unknownSd: { continuous, n: tN, halfWidthAtN: half(tN), chanceWithinWidth: chance(tN) },
      assurance,
      conventions: { knownSd: 'z_times_sd_over_half_width_squared_rounded_up', unknownSd: 'smallest_n_with_t_times_sd_over_root_n_at_most_half_width',
        assurance: 'smallest_n_with_the_stated_chance_that_the_interval_from_the_sample_sd_is_no_wider' },
      warnings: probs.length ? [] : ['planned_sd_treated_as_exact_real_interval_often_wider'] };
  }

  function widthProportion(input) {
    const an = 'widthproportion', q = common(an, input);
    if (q.ok === false) return q;
    const { h, level, z } = q, p = input.p;
    if (!fin(p) || p < 0 || p > 1) return refuse(an, 'bad_proportion');
    if (!(h < 0.5)) return refuse(an, 'half_width_must_be_below_half');
    const warnings = [];
    let wald = null;
    if (p === 0 || p === 1) warnings.push('planned_proportion_0_or_1_simple_formula_gives_nothing');
    else { const exact = z * z * p * (1 - p) / (h * h); if (exact > N_MAX) return tooMany(an); wald = { exact, n: Math.max(1, Math.ceil(exact - 1e-9)) }; }
    if (h > Math.min(p, 1 - p) && p > 0 && p < 1) warnings.push('half_width_larger_than_distance_to_0_or_1');
    const f = n => wilsonHalfWidth(p, n, z);
    // the Wilson half-width falls from 0.5 (n near 0) as n rises
    let hi = 1;
    while (f(hi) > h) { hi *= 2; if (hi > 4 * N_MAX) return tooMany(an); }
    const continuous = hi === 1 && f(1) <= h ? fallingRoot(f, h, 1e-12, 1) : fallingRoot(f, h, hi / 2, hi);
    let n = Math.max(1, Math.ceil(continuous - 1e-9));
    while (f(n) > h) n++;
    while (n > 1 && f(n - 1) <= h) n--;
    if (n > N_MAX) return tooMany(an);
    return { ok: true, analysis: an, unit: 'independent_unit', level, halfWidth: h, width: 2 * h, p,
      wald, wilson: { continuous, n, halfWidthAtN: f(n) },
      conventions: { wald: 'z_squared_p_1_minus_p_over_half_width_squared_rounded_up', wilson: 'smallest_n_with_wilson_upper_minus_lower_over_2_at_most_half_width_at_the_planned_p' },
      warnings };
  }

  function widthDifference(input) {
    const an = 'widthdifference', q = common(an, input);
    if (q.ok === false) return q;
    const { h, level, z } = q, sd = input.sd;
    if (!fin(sd) || !(sd > 0)) return refuse(an, 'bad_sd');
    const ratio = input.ratio === undefined || input.ratio === null ? 1 : input.ratio;
    if (!fin(ratio) || !(ratio > 0) || ratio > 1000 || ratio < 0.001) return refuse(an, 'bad_ratio');
    const r = Math.min(h / sd, 1e150), exact = (z / r) ** 2 * (1 + 1 / ratio);   // r = half-width / SD: no overflow when squared (review 1, row 12)
    if (!(exact <= N_MAX) || exact * ratio > N_MAX) return tooMany(an);
    const n2Of = n1 => Math.max(1, Math.ceil(ratio * n1 - 1e-9));
    const rel = n1 => { const n2 = n2Of(n1); return n1 + n2 > 2 ? tOf(level, n1 + n2 - 2) * Math.sqrt(1 / n1 + 1 / n2) : Infinity; }, half = n1 => rel(n1) * sd;
    // Both searches start at n1 = 1: n2 is ratio x n1 rounded UP, so with a small ratio group 2 is larger than the
    // formula assumes and fewer units can do than the formula value says (review 1, row 1). The half-width never
    // rises with n1 (n2 and the degrees of freedom never fall), so the first n1 that meets it is the smallest.
    const zRel = n1 => z * Math.sqrt(1 / n1 + 1 / n2Of(n1));
    const zN1 = smallest(n => zRel(n) <= r, 1), n1 = smallest(n => rel(n) <= r, 1);
    if (n1 === null || zN1 === null) return tooMany(an);
    const n2 = n2Of(n1);
    return { ok: true, analysis: an, unit: 'independent_unit', level, halfWidth: h, width: 2 * h, sd, ratio,
      knownSd: { exactN1: exact, n1: zN1, n2: n2Of(zN1) },
      unknownSd: { n1, n2, total: n1 + n2, halfWidthAtN: half(n1) },
      conventions: { knownSd: 'smallest_n1_with_z_times_sd_times_root_of_1_over_n1_plus_1_over_n2_at_most_half_width', exactN1: 'formula_value_z_squared_sd_squared_times_1_plus_1_over_ratio_over_half_width_squared',
        n2: 'ratio_times_n1_rounded_up',
        unknownSd: 'smallest_n1_with_t_times_sd_times_root_of_1_over_n1_plus_1_over_n2_at_most_half_width', sd: 'one_sd_common_to_both_groups' },
      warnings: ['planned_sd_treated_as_exact_real_interval_often_wider'] };
  }
  return Object.freeze({ widthMean, widthProportion, widthDifference });
}

let pending = null;
/** loadPrecision(distBytes) -> { widthMean, widthProportion, widthDifference }. */
export function loadPrecision(source) {
  if (!pending) pending = loadDist(source).then(createPrecision).catch(e => { pending = null; throw e; });
  return pending;
}
/** load({ distBytes }): the same, in the shape of the results parts. */
export const load = (options = {}) => loadPrecision(options.distBytes);
