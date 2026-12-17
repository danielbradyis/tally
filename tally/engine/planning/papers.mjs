// Tally engine: spread and rates from what papers print (plan-novice M1, 10 Dec 2026). MIT, Copyright (c) 2026 Daniel Brady.
// Adds to planning.mjs sdFromSummary the forms it lacks. Codes, never words; nothing throws.
//
//   const X = createPapers(B, P, Q);  B distributions, P power, Q planning (createPlanning)
//   X.paper(o)  o.form: the sdFromSummary forms ('sd', 'se', 'pm_unmarked', 'ci', 'median_iqr', 'median_range', 'median_range_iqr') and
//     'diff_ci'    95% CI of a difference between two groups: { lower, upper, level, n1, n2, estimate?, scale? }
//                  SE_diff = width / (2 t(1 - (1 - level) / 2, n1 + n2 - 2)); SD = SE_diff / sqrt(1 / n1 + 1 / n2)  (Cochrane Handbook 6.5.2.3).
//                  An interval that is not symmetric about the estimate, or on a log scale, is refused: why 'interval_not_symmetric', route 'log_ratio'.
//     'pooled'     { groups: [{ n, sd }] }: sqrt(sum((n - 1) sd^2) / sum(n - 1)); largest SD over smallest above 2 gives the larger SD
//                  (the Welch route) and warnings 'sds_differ_size_with_larger', 'log_scale_may_suit'.
//     'paired_r'   { sd1, sd2, r? }: sd_d = sqrt(sd1^2 + sd2^2 - 2 r sd1 sd2); no r gives 0.5 and 'r_assumed' (a higher true r needs fewer).
//     'paired_t'   { meanDiff, n, t }: sd_d = |mean_d| sqrt(n) / |t|  (Cochrane 6.5.2.3).
//     'pct'        { percent, n } or { events, n }: a share p in (0, 1).
//     'rate'       { count, units, time }: events per unit and time.
//     'survival_median' { median, at }: hazard ln 2 / median (exponential) and the event share by time `at`.
//     'survival_share'  { share, at, median? }: an event share at a time point; hazard -ln(1 - share) / at.
//   what the paper's n counted: o.counted 'wells' | 'cells' | 'readings' | 'repeats' (anything but subjects) gives warnings
//   'paper_n_counted_wells' and askUnitN: true (its SD is too small); with o.unitsN the n of the units is used instead.
//   With an n, the result carries browne: { n, sd, upper, factor, conf } (Browne 1995, upper 80% one-sided limit; P.pilotSdUpper) and
//   sdPlan = browne.upper, the SD a plan should use when the SD comes from data.
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const pos = (x) => num(x) && x > 0;
const fail = (why, extra = {}) => ({ ok: false, why, ...extra });
const COUNTED = new Set(['wells', 'cells', 'readings', 'repeats']);

export function createPapers(B, P, Q) {
  const tq = (p, df) => B.t_quantile(p, df);
  const level = (o) => (o.level === undefined ? 0.95 : o.level);
  const okLevel = (l) => num(l) && l > 0 && l < 1;

  function diffCi(o) {
    const { lower, upper, n1, n2 } = o, l = level(o);
    if (!(num(lower) && num(upper) && upper > lower) || !okLevel(l)) return fail('input');
    if (!(Number.isInteger(n1) && n1 >= 2 && Number.isInteger(n2) && n2 >= 2)) return fail('n');
    if (o.scale === 'log') return fail('interval_not_symmetric', { route: 'log_ratio' });
    if (num(o.estimate) && Math.abs(o.estimate - (lower + upper) / 2) / (upper - lower) > 0.02) return fail('interval_not_symmetric', { route: 'log_ratio' });
    const t = tq(1 - (1 - l) / 2, n1 + n2 - 2), seDiff = (upper - lower) / (2 * t), sd = seDiff / Math.sqrt(1 / n1 + 1 / n2);
    return { ok: true, form: 'diff_ci', sd, seDiff, tCritical: t, method: 'diff_ci_over_2t', quality: 'exact', assumes: ['interval_of_the_difference', 't_based_symmetric', 'n_is_subjects', 'equal_sd'], warnings: [], nEff: n1 + n2 - 1 };
  }
  function pooled(o) {
    const g = o.groups;
    if (!Array.isArray(g) || g.length < 2 || !g.every((x) => x && Number.isInteger(x.n) && x.n >= 2 && pos(x.sd))) return fail('input');
    const df = g.reduce((a, x) => a + x.n - 1, 0), sdPooled = Math.sqrt(g.reduce((a, x) => a + (x.n - 1) * x.sd * x.sd, 0) / df);
    const hi = Math.max(...g.map((x) => x.sd)), lo = Math.min(...g.map((x) => x.sd)), ratio = hi / lo, warnings = [];
    let sd = sdPooled, method = 'pooled_sd';
    if (ratio > 2) { sd = hi; method = 'larger_sd_welch'; warnings.push('sds_differ_size_with_larger', 'log_scale_may_suit'); }   // the 2x rule
    return { ok: true, form: 'pooled', sd, sdPooled, sdRatio: ratio, method, quality: 'exact', assumes: ratio > 2 ? ['larger_sd_used'] : ['equal_sd'], warnings, nEff: df + 1 };
  }
  function pairedR(o) {
    if (!pos(o.sd1) || !pos(o.sd2)) return fail('input');
    const assumed = o.r === undefined || o.r === null, r = assumed ? 0.5 : o.r;
    if (!(num(r) && r > -1 && r < 1)) return fail('r');
    const v = o.sd1 * o.sd1 + o.sd2 * o.sd2 - 2 * r * o.sd1 * o.sd2;
    if (!(v > 0)) return fail('no_spread_of_differences');
    return { ok: true, form: 'paired_r', sd: Math.sqrt(v), r, method: 'sd_d_from_r', quality: assumed ? 'guess' : 'exact', assumes: assumed ? ['r_assumed_0.5'] : ['r_stated'], warnings: assumed ? ['r_assumed', 'higher_r_needs_fewer'] : [] };
  }
  function pairedT(o) {
    if (!num(o.meanDiff) || !(Number.isInteger(o.n) && o.n >= 2) || !num(o.t) || o.t === 0) return fail('input');
    return { ok: true, form: 'paired_t', sd: Math.abs(o.meanDiff) * Math.sqrt(o.n) / Math.abs(o.t), method: 'sd_d_from_t', quality: 'exact', assumes: ['paired_t_test', 'n_is_pairs'], warnings: [], nEff: o.n };
  }
  function pct(o) {
    let p;
    if (o.percent !== undefined) p = o.percent / 100; else if (Number.isInteger(o.events) && Number.isInteger(o.n) && o.n > 0) p = o.events / o.n; else return fail('input');
    if (!(num(p) && p > 0 && p < 1)) return fail('share_outside_0_1');
    return { ok: true, form: 'pct', p, method: 'share', quality: 'exact', assumes: ['n_is_subjects'], warnings: Number.isInteger(o.n) && o.n < 20 ? ['share_from_few'] : [], nEff: o.n };
  }
  function rate(o) {
    if (!(num(o.count) && o.count >= 0) || !pos(o.units) || !pos(o.time)) return fail('input');
    if (o.count === 0) return fail('zero_count');
    return { ok: true, form: 'rate', rate: o.count / (o.units * o.time), method: 'count_per_unit_time', quality: 'exact', assumes: ['poisson_counts'], warnings: [] };
  }
  function survivalMedian(o) {
    if (!pos(o.median) || !pos(o.at)) return fail('input');
    const h = Math.LN2 / o.median;
    return { ok: true, form: 'survival_median', hazard: h, share: 1 - Math.exp(-h * o.at), method: 'exponential_median', quality: 'rough', assumes: ['exponential_survival'], warnings: [] };
  }
  function survivalShare(o) {
    if (!(num(o.share) && o.share > 0 && o.share < 1) || !pos(o.at)) return fail('input');
    return { ok: true, form: 'survival_share', hazard: -Math.log(1 - o.share) / o.at, share: o.share, method: 'exponential_share', quality: 'rough', assumes: ['exponential_survival'], warnings: [] };
  }
  const BRANCH = { diff_ci: diffCi, pooled, paired_r: pairedR, paired_t: pairedT, pct, rate, survival_median: survivalMedian, survival_share: survivalShare };

  function browne(sd, n, conf = 0.8) {
    if (!pos(sd) || !(num(n) && n >= 2)) return null;
    const r = P.pilotSdUpper({ sd, n, conf });
    return r.limits && r.limits[0] ? { n, sd, upper: r.limits[0].ucl, factor: r.limits[0].factor, conf } : null;
  }

  function paper(o = {}) {
    if (!o || typeof o !== 'object') return fail('input');
    const counted = COUNTED.has(o.counted), unitsN = Number.isInteger(o.unitsN) && o.unitsN >= 2 ? o.unitsN : undefined;
    const useN = counted && unitsN ? unitsN : o.n;
    let r;
    if (BRANCH[o.form]) r = BRANCH[o.form](counted && unitsN && o.form !== 'diff_ci' ? { ...o, n: unitsN } : o);
    else r = Q.sdFromSummary({ ...o, n: useN });
    if (!r || !r.ok) return r;
    r = { ...r, warnings: [...(r.warnings || [])] };
    if (counted) { r.warnings.push('paper_n_counted_wells'); if (!unitsN) { r.askUnitN = true; r.quality = 'too_small'; } }
    const nB = counted ? unitsN : (r.nEff || o.n);
    if (r.sd !== undefined && !(counted && !unitsN)) { const b = browne(r.sd, nB); if (b) { r.browne = b; r.sdPlan = b.upper; } }
    return r;
  }
  return { paper, browne, diffCi, pooled, pairedR, pairedT };
}
