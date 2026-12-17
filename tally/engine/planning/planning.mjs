// Tally engine: planning numbers for the sample-size screens. MIT, Copyright (c) 2026 Daniel Brady.
// Built on ../power (noncentral F/t) and ../distributions. Written from the formulas in the papers named beside
// each function. Results carry codes, never words. Nothing throws; bad input gives ok:false and a `why` code.
//
//   const E = await loadPlanning();
//   E.planningNumbers(o)   the ONE source of the numbers on r_number and r_check (rows 1 and 2)
//   E.rNumber(o), E.rCheck(o)   the same call under both names: both screens must pass the same `o`
//   E.clusterPlan(o)       holders as the unit (row 26): planningNumbers with design 'cluster' plus the plan
//   E.sdFromSummary(o)     an earlier study's SE, CI, median with quartiles or range -> mean and SD (row 28)
//   E.defaultRange(o)      what carries on after "I don't know" (row 29): standardised changes, no SD
import { load as loadDist } from '../distributions/module/tally_dist.mjs';
import { create as createMvt } from '../distributions/module/tally_mvt.mjs';
import { createPower } from '../power/power.mjs';

const num = (x) => typeof x === 'number' && Number.isFinite(x);
const pos = (x) => num(x) && x > 0;
const fail = (why, extra = {}) => ({ ok: false, why, ...extra });

export async function loadPlanning(source) {
  const dist = await loadDist(source);
  return createPlanning(dist, createPower(dist, createMvt(dist)));
}

export function createPlanning(B, P) {
  const z = B.norm_quantile;

  // ---- power of the t test the study will run, in one place --------------------------------------------------
  // design 'two-sample' (n per side, or n1 and n2), 'paired' (n pairs, sd = SD of the differences),
  // 'cluster' (H holders per side, m subjects each, icc; the holder means are compared: df = H1 + H2 - 2).
  // extraDf: model terms beyond the difference (sex, block, strain, a start value), one df each.
  // sdFactor multiplies the SD (a start value: sqrt(1 - rho^2) and so on, worked out by the caller).
  function shape(o) {
    const extra = o.extraDf === undefined ? 0 : o.extraDf;
    if (!(Number.isInteger(extra) && extra >= 0)) return fail('extra_df');
    const f = o.sdFactor === undefined ? 1 : o.sdFactor;
    if (!pos(f)) return fail('sd_factor');
    if (o.design === 'paired') {
      return { df: (k) => k - 1 - extra, scale: (k) => Math.sqrt(k), sd: f * o.sd, sideN: (k) => ({ n: k }), min: 2 + extra };
    }
    let sdEff = f * o.sd, unitWord = 'subject';
    if (o.design === 'cluster') {
      if (!(Number.isInteger(o.m) && o.m >= 1)) return fail('m');
      if (!(num(o.icc) && o.icc >= 0 && o.icc < 1)) return fail('icc');
      sdEff = f * o.sd * Math.sqrt(o.icc + (1 - o.icc) / o.m); // SD of a holder mean
      unitWord = 'holder';
    } else if (o.design !== 'two-sample') return fail('design');
    const ratio = o.ratio === undefined ? 1 : o.ratio;     // n2 / n1
    if (!pos(ratio)) return fail('ratio');
    return {
      df: (k) => k + k * ratio - 2 - extra, scale: (k) => 1 / Math.sqrt(1 / k + 1 / (k * ratio)), sd: sdEff, unitWord,
      sideN: (k) => ({ n1: k, n2: Math.ceil(k * ratio - 1e-9) }), min: 2,
    };
  }
  // Two-sided power counts both rejection tails (the choice recorded in ../power/NOTES.md, as pwr and statsmodels):
  // R power.t.test(strict = TRUE). R's default (strict = FALSE) leaves out the tail on the wrong side, so it is
  // lower at low power (0.0623 against 0.0708 at n 10, change 0.2 SD) and the same to 4 digits from about 0.5 up.
  function powerAt(s, o, delta, k, sdMul = 1) {
    const df = s.df(k), scale = s.scale(k);
    if (!(df >= 1)) return NaN;
    const d = delta / (s.sd * sdMul), r = P.fPower({ df1: 1, df2: df, lambda: (d * scale) ** 2, alpha: o.alpha });
    return r.power;
  }

  // The smallest change found with probability `power` at n (bisection on the real change; power rises with it).
  function changeAt(s, o, k, power, sdMul = 1) {
    if (!(powerAt(s, o, 1e-9 * s.sd, k, sdMul) < power)) return NaN;
    let hi = s.sd * sdMul;
    for (let i = 0; i < 60 && !(powerAt(s, o, hi, k, sdMul) >= power); i++) hi *= 2;
    if (!(powerAt(s, o, hi, k, sdMul) >= power)) return NaN;
    let lo = 0;
    for (let i = 0; i < 200 && hi - lo > 1e-12 * hi; i++) { const m = (lo + hi) / 2; if (powerAt(s, o, m, k, sdMul) >= power) hi = m; else lo = m; }
    return hi;
  }
  // The fewest whole n (per side, pairs or holders per side) with power >= target at the change delta.
  // The search doubles n up to N_MAX (2^53, the largest n a double counts exactly); beyond that there is no whole n
  // to give: NaN, and planningNumbers says why (nFor80Reason) and takes `finds` from changeAt80.
  const N_MAX = 2 ** 53;
  function nFor(s, o, delta, power, sdMul = 1) {
    let lo = Math.max(2, s.min), hi = lo;
    if (powerAt(s, { ...o, n1: undefined, n2: undefined }, delta, lo, sdMul) >= power) return lo;
    while (!(powerAt(s, { ...o, n1: undefined, n2: undefined }, delta, hi, sdMul) >= power)) { hi *= 2; if (hi > N_MAX) return NaN; }
    let a = Math.max(lo, hi / 2);
    while (hi - a > 1) { const m = Math.floor((a + hi) / 2); if (powerAt(s, { ...o, n1: undefined, n2: undefined }, delta, m, sdMul) >= power) hi = m; else a = m; }
    return hi;
  }

  // The numbers for r_number and r_check. Every figure on both screens comes from this one result:
  //   n               the units on each side (or pairs, or holders) the study has
  //   changeAt80      the smallest change found 80 times in 100 at that n (the figure the screens print)
  //   changeAt90      the same at 90 times in 100 (More details)
  //   nFor80, nFor90  the fewest units that find `delta` that often (only with delta, the user's smallest change)
  //   powerAtDelta    the power at `delta` with n (never printed as "n in 10" without nFor80 agreeing: see `finds`)
  //   finds           'yes' when n >= nFor80 (changeAt80 <= delta), else 'no'; the two always agree by construction
  // sd = the SD the plan uses (the caller applies Browne's upper limit, or 1.5 times for a paper's SD, and says so).
  // scale 'log': sd is on the log scale; ratioAt80 = exp(changeAt80) is the fold change ("twice as high").
  function planningNumbers(o = {}) {
    if (!pos(o.sd)) return fail('sd');           // no spread: no figure, never "times the spread" (row 2)
    const alpha = o.alpha === undefined ? 0.05 : o.alpha;
    let oo = { ...o, alpha };
    // exact sizes of the two sides: the same figure as the ratio n2 / n1 at n = n1, so nFor80 and finds agree with it.
    // n1 and n2 need no n; an n given beside them is replaced by n1 (out.n reports n1).
    if (o.n1 !== undefined || o.n2 !== undefined) {
      if (o.design === 'paired') return fail('n1_n2_paired');
      if (!(Number.isInteger(o.n1) && Number.isInteger(o.n2) && o.n1 >= 2 && o.n2 >= 2)) return fail('n1_n2');
      oo = { ...oo, n: o.n1, ratio: o.n2 / o.n1 }; o = oo;
    } else if (!(Number.isInteger(o.n) && o.n >= 2)) return fail('n');
    const s = shape(oo); if (s.ok === false) return s;
    const log = o.scale === 'log';
    let delta = o.delta;
    if (delta !== undefined) {
      if (log) { if (!(pos(o.delta) && o.delta !== 1)) return fail('delta'); delta = Math.abs(Math.log(o.delta)); }
      else if (!pos(delta)) return fail('delta');
    }
    const out = { ok: true, design: o.design, n: o.n, unit: s.unitWord || (o.design === 'paired' ? 'pair' : 'subject'), df: s.df(o.n), alpha, sd: o.sd, scale: log ? 'log' : 'identity', assumes: ['two_sided', 'noncentral_t', 'equal_sd'] };
    if (!(out.df >= 1)) return fail('df', { df: out.df });
    out.changeAt80 = changeAt(s, oo, o.n, 0.8);
    out.changeAt90 = changeAt(s, oo, o.n, 0.9);
    if (log) { out.ratioAt80 = Math.exp(out.changeAt80); out.ratioAt90 = Math.exp(out.changeAt90); }
    if (o.design === 'cluster') { out.holderSd = s.sd; out.assumes.push('holder_means', 'icc_' + (o.iccSource || 'given')); }
    if (delta !== undefined) {
      out.delta = delta;
      out.powerAtDelta = powerAt(s, oo, delta, o.n);
      out.nFor80 = nFor(s, oo, delta, 0.8); out.nFor90 = nFor(s, oo, delta, 0.9);
      // an n that cannot be given (the change is too small for any countable n) is never read as "not enough":
      // finds then comes from changeAt80, the same rule by another route
      if (!Number.isFinite(out.nFor80)) out.nFor80Reason = 'beyond_largest_n';
      if (!Number.isFinite(out.nFor90)) out.nFor90Reason = 'beyond_largest_n';
      out.finds = (Number.isFinite(out.nFor80) ? o.n >= out.nFor80 : out.changeAt80 <= delta) ? 'yes' : 'no';
      if (o.centreSd !== undefined) out.powerAtCentreSd = powerAt(s, oo, delta, o.n, o.centreSd / o.sd);
    }
    return out;
  }
  const rNumber = (o) => planningNumbers(o);
  const rCheck = (o) => planningNumbers(o);

  // ---- row 26: holders as the unit ----------------------------------------------------------------------------
  // Decided (row 26): when a batch or site cannot be shared across both sides, the holder is the unit, Tally
  // compares holder with holder, and needs at least two holders on each side. Analysis: the holder means,
  // two-sample t on H1 + H2 - 2 df (exact for equal holder sizes; Murray 1998; Donner and Klar 2000), the
  // policy's unit-summary analysis. Design effect DE = 1 + (m - 1) icc (Kish 1965; Donner and Klar 2000); the
  // quick answer n x DE / m is returned beside the exact one. ICC defaults (FLD-66, numbers.js defaults()):
  // given by the caller with its source; a labelled default is only used by the caller.
  function clusterPlan(o = {}) {
    const H = o.holdersPerSide;
    if (!(Number.isInteger(H) && H >= 1)) return fail('holders');
    if (H < 2) return { ok: false, why: 'one_holder_a_side', minHolders: 2, analysis: 'describe_only' }; // no test can separate holder from side
    const base = { design: 'cluster', n: H, sd: o.sd, m: o.m, icc: o.icc, iccSource: o.iccSource, delta: o.delta, alpha: o.alpha, scale: o.scale, extraDf: o.extraDf, centreSd: o.centreSd };
    const r = planningNumbers(base);
    if (!r.ok) return r;
    const de = P.designEffect({ m: o.m, icc: o.icc });
    const plan = { ...r, analysis: 'holder_means_t', unitOfAnalysis: 'holder', minHolders: 2, deff: de.deff, effectiveN: de.effectiveN,
      holdersForHalfwayQuick: pos(r.nFor80) ? null : null };
    if (pos(o.sd) && o.delta !== undefined && !(o.scale === 'log')) {
      const d = o.delta / o.sd, two = P.tN({ design: 'two-sample', d, power: 0.8, alpha: r.alpha });
      plan.nFor80Quick = Math.ceil(two.nExact * de.deff / o.m - 1e-9);      // n per side x DE / m
      plan.nFor80Subjects = r.nFor80 * o.m; plan.nFor80QuickApprox = true; // ignores the lower df and extraDf: a cross-check, not the figure
    }
    delete plan.holdersForHalfwayQuick;
    plan.warnings = [];
    if (H < 6) plan.warnings.push('few_holders'); // the result rests on very few numbers (proposal 11 Nov, 1b)
    if (H === 2) plan.warnings.push('two_holders_df2');
    if (Array.isArray(o.iccRange) && o.iccRange.length === 2) {
      plan.sensitivity = o.iccRange.map((icc) => { const q = planningNumbers({ ...base, icc, iccSource: 'range' }); return { icc, changeAt80: q.changeAt80, nFor80: q.nFor80, powerAtDelta: q.powerAtDelta }; });
    }
    return plan;
  }

  // ---- row 28: an earlier study's summary -> mean and SD -----------------------------------------------------
  const FORMS = {};
  // xi(n) = E(range of n standard normals) = integral of 1 - Phi^n - (1 - Phi)^n (Wan 2014 Table 1, exact for n <= 50);
  // beyond 50 the paper's Blom form 2 Phi^-1((n - 0.375) / (n + 0.25)). Simpson on [-9, 9], 3600 panels.
  const xiExact = (n) => { const N = 3600, a = -9, h = 18 / N; let t = 0; for (let i = 0; i <= N; i++) { const p = B.norm_cdf(a + i * h); t += (i === 0 || i === N ? 1 : i % 2 ? 4 : 2) * (1 - p ** n - (1 - p) ** n); } return t * h / 3; };
  const xi = (n) => (n <= 50 ? xiExact(n) : 2 * z((n - 0.375) / (n + 0.25)));
  const eta = (n) => 2 * z((0.75 * n - 0.125) / (n + 0.25));  // Wan 2014 eq. (IQR)
  function sdFromSummary(o = {}) {
    const n = o.n, form = o.form;
    const need = (...keys) => keys.every((k) => num(o[k]));
    if (form === 'sd') return need('sd', 'mean') && o.sd >= 0 ? { ok: true, form, mean: o.mean, sd: o.sd, method: 'as_given', quality: 'exact', assumes: [] } : fail('input');
    if (!(Number.isInteger(n) && n >= 2) && form !== 'sd') return fail('n');
    if (form === 'se') return need('se', 'mean') && o.se >= 0 ? { ok: true, form, mean: o.mean, sd: o.se * Math.sqrt(n), method: 'se_times_sqrt_n', quality: 'exact', assumes: ['n_is_subjects'] } : fail('input');
    if (form === 'pm_unmarked') { // decided row 28: read as SE, the safer reading; the other reading is returned
      if (!need('pm', 'mean') || !(o.pm >= 0)) return fail('input');
      return { ok: true, form, mean: o.mean, sd: o.pm * Math.sqrt(n), method: 'pm_read_as_se', quality: 'guess', ifSd: o.pm, assumes: ['n_is_subjects', 'pm_read_as_se'], warnings: ['pm_not_marked'] };
    }
    if (form === 'ci') { // Cochrane Handbook 6.5.2.2: SD = sqrt(n) (upper - lower) / (2 t), t on n - 1 df; large n: t -> 3.92 / 2 total
      const level = o.level === undefined ? 0.95 : o.level;
      if (!need('lower', 'upper', 'mean') && !need('lower', 'upper')) return fail('input');
      if (!(o.upper > o.lower) || !(level > 0 && level < 1)) return fail('input');
      const t = B.t_quantile(1 - (1 - level) / 2, n - 1);
      const mean = num(o.mean) ? o.mean : (o.lower + o.upper) / 2;
      const mid = (o.lower + o.upper) / 2, asym = Math.abs(mean - mid) / (o.upper - o.lower);
      const r = { ok: true, form, mean, sd: Math.sqrt(n) * (o.upper - o.lower) / (2 * t), method: 'ci_width_over_2t', quality: 'exact', tCritical: t, assumes: ['interval_of_the_mean', 't_based_symmetric', 'n_is_subjects'], warnings: [] };
      if (asym > 0.02) r.warnings.push('interval_not_symmetric'); // a log-scale or bootstrap interval is not covered
      return r;
    }
    if (form === 'median_iqr' || form === 'median_range' || form === 'median_range_iqr') {
      // Wan 2014 names: C1 = {min, median, max} (code wan_2014_s1 here), C2 = the five-number summary, C3 = {q1, median, q3}.
      // asymmetry = upper part / lower part; both parts 0 (0 / 0) has no ratio: null with a reason, never NaN
      const asymmetryOf = (up, down) => (up === 0 && down === 0 ? { asymmetry: null, asymmetryReason: 'no_spread_about_median' } : { asymmetry: up / down });
      const method = o.method === 'hozo' ? 'hozo' : 'wan';
      const a = o.min, b = o.max, q1 = o.q1, q3 = o.q3, m = o.median;
      if (form === 'median_range') {
        if (!need('min', 'median', 'max') || !(b >= m && m >= a && b > a)) return fail('input');
        if (method === 'hozo') {                              // Hozo, Djulbegovic and Hozo 2005 (older; n-rule for the SD)
          const mean = n <= 25 ? (a + 2 * m + b) / 4 : m;   // Hozo 2005 Table 3: the median is the better mean beyond n = 25
          const sd = n <= 15 ? Math.sqrt(((a - 2 * m + b) ** 2 / 4 + (b - a) ** 2) / 12) : n <= 70 ? (b - a) / 4 : (b - a) / 6;
          return { ok: true, form, mean, sd, method: 'hozo_2005', quality: 'rough', assumes: ['normal_enough'], warnings: ['older_method_wan_preferred'] };
        }
        return { ok: true, form, mean: (a + 2 * m + b) / 4, sd: (b - a) / xi(n), method: 'wan_2014_s1', quality: 'rough', assumes: ['normal_enough', 'range_depends_on_n', 'outliers_ruin_range'], warnings: n > 50 ? ['range_poor_for_large_n'] : [], ...asymmetryOf(b - m, m - a) };
      }
      if (form === 'median_iqr') {
        if (!need('q1', 'median', 'q3') || !(q3 >= m && m >= q1 && q3 > q1)) return fail('input');
        if (method === 'hozo') return fail('method_not_available');
        return { ok: true, form, mean: (q1 + m + q3) / 3, sd: (q3 - q1) / eta(n), method: 'wan_2014_c3', quality: 'rough', assumes: ['normal_enough'], ...asymmetryOf(q3 - m, m - q1) };
      }
      if (!need('min', 'q1', 'median', 'q3', 'max') || !(b >= q3 && q3 >= m && m >= q1 && q1 >= a && b > a)) return fail('input');
      if (method === 'hozo') return fail('method_not_available');
      return { ok: true, form, mean: (a + 2 * q1 + 2 * m + 2 * q3 + b) / 8, sd: 0.5 * ((b - a) / xi(n) + (q3 - q1) / eta(n)), method: 'wan_2014_c2', quality: 'rough', assumes: ['normal_enough'], ...asymmetryOf(q3 - m, m - q1) };
    }
    return fail('form');
  }

  // ---- row 29: "I don't know" on the rough-guess screen ----------------------------------------------------
  // Decided by the two-agent rule (QUESTIONS.md, 2026-11-19): no default SD in units (policy 3.4: no figure
  // from a placeholder spread). The labelled default range is a change of 0.5, 0.8, 1.0 and 1.5 times the usual
  // spread; the table gives units per side at 80% and, given n, the change found 80 times in 100 in SD units.
  const DEFAULT_D = [0.5, 0.8, 1.0, 1.5];
  function defaultRange(o = {}) {
    const alpha = o.alpha === undefined ? 0.05 : o.alpha;
    const design = o.design === 'paired' ? 'paired' : 'two-sample';
    const table = DEFAULT_D.map((d) => ({ d, n80: P.tN({ design, d, power: 0.8, alpha }).n }));
    const r = { ok: true, status: 'standardised_only', sd: null, assumes: ['default_range', 'no_power_figure_from_placeholder'], d: DEFAULT_D, table };
    if (Number.isInteger(o.n) && o.n >= 2) {
      const s = shape({ design, sd: 1, alpha });
      r.changeAt80InSd = changeAt(s, { alpha }, o.n, 0.8);
    }
    return r;
  }

  return { planningNumbers, rNumber, rCheck, clusterPlan, sdFromSummary, defaultRange, DEFAULT_D };
}
