// Tally engine, results: washout check for a 2 x 2 crossover (catalogue row 4.4, batch 19).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas of Grizzle (1965, Biometrics 21:467-480), Jones and
// Kenward (2014, Design and Analysis of Cross-Over Trials, 3rd ed., section 2.3 and 2.7), Freeman (1989, Stat Med 8:1421-1432)
// and Senn (2002, Cross-over Trials in Clinical Research, 2nd ed., chapter 10).
//
//   createWashout({ dist }).washout(groups, { first, log, level })
// Input as the 2 x 2 crossover (paired.mjs xover): groups = [{ name, values }] (two, aligned by unit), first[i] 0 or 1 = which
// group unit i had first. Effects are group 2 minus group 1 (a ratio when log).
//   carryOver: Grizzle's test (kind 'log_difference' when log, else 'difference'). Each unit's total T = y1 + y2; the difference of mean totals, sequence "group 2 first" minus
//     "group 1 first", estimates the carry-over of group 2 minus that of group 1 (lambda_2 - lambda_1); pooled two-sample t
//     with df n1 + n2 - 2. A between-unit comparison, so its power is low (Jones and Kenward 2014, 2.7).
//   periodOne: the first period alone (Grizzle 1965's fallback): the pooled two-sample t between the units' first readings,
//     group 2 first minus group 1 first, df n1 + n2 - 2. Free of carry-over, but between units. null, with periodOneReason
//     'no_spread', when the first readings have no spread (carry-over and efficiency are still given).
//   efficiency: variance of the crossover estimate over that of the period-1 estimate, from the same data:
//     s_D^2 / (s_D^2 + s_T^2), s_D^2 and s_T^2 the pooled within-sequence variances of the period differences and of the
//     totals (var(crossover) = s_D^2 / 4 (1/n1 + 1/n2); var(period 1) = (s_D^2 + s_T^2) / 4 (1/n1 + 1/n2)); equals
//     (1 - rho) / 2 with rho the within-unit correlation. unitsMultiplier = 1 / efficiency: the period-1 analysis needs
//     about that many times the units for the same precision.
//   twoStage: 'not_used'. Choosing the period-1 analysis because the carry-over test is significant inflates the false
//     positive rate (Freeman 1989); the carry-over test is reported as a check that never switches the analysis, and carry-over
//     is best excluded by design (an adequate washout; Senn 2002).
// Rounding: the pooled sums of squares count as zero by zerotest.mjs ssIsZero (sums such as 0.1 + 0.2 - 0.3 refused as
// no_spread, never a t). Work cap: at most 1e6 units (one pass).
// Refusals { ok: false, analysis: 'washout_check', reason }: two_groups_needed, (sbkit numbers() reasons with group),
// groups_differ_in_length, bad_order, needs_both_orders, too_few_units (fewer than 3), not_positive (log), bad_level,
// too_large, no_spread.
import { refuse, numbers, plain, isList, sum, mean } from './sbkit.mjs';
import { ssIsZero } from './zerotest.mjs';

const ID = 'washout_check';
export function createWashout({ dist }) {
  function pooledT(a, b, level) {   // mean(a) - mean(b), pooled two-sample t
    const n1 = a.length, n2 = b.length, df = n1 + n2 - 2, m1 = mean(a), m2 = mean(b);
    let ss = 0; for (const v of a) ss += (v - m1) ** 2; for (const v of b) ss += (v - m2) ** 2;
    const s2 = ss / df, se = Math.sqrt(s2 * (1 / n1 + 1 / n2)), q = dist.tInv(1 - (1 - level) / 2, df), est = m1 - m2;
    return { estimate: est, se, df, t: est / se, p: dist.tTwoSided(est / se, df), ci: [est - q * se, est + q * se], s2, ss };
  }
  function washout(input, options = {}) {
    const o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level, log = !!o.log;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const g = plain(input) && isList(input.groups) ? input.groups : input;
    if (!isList(g) || g.length !== 2) return refuse(ID, 'two_groups_needed');
    const V = [];
    for (const [k, x] of Array.from(g).entries()) {
      const r = numbers(plain(x) ? x.values : x);
      if (r.reason) return refuse(ID, r.reason, { group: k });
      if (r.values.length > 1e6) return refuse(ID, 'too_large');
      if (log && r.values.some(v => !(v > 0))) return refuse(ID, 'not_positive', { group: k });
      V.push(log ? r.values.map(Math.log) : r.values);
    }
    const n = V[0].length;
    if (V[1].length !== n) return refuse(ID, 'groups_differ_in_length');
    const first = o.first;
    if (!isList(first) || first.length !== n || Array.from(first).some(f => f !== 0 && f !== 1)) return refuse(ID, 'bad_order');
    const s2first = [], s1first = [];   // unit indexes: group 2 first (first = 1), group 1 first (first = 0)
    Array.from(first).forEach((f, i) => (f === 1 ? s2first : s1first).push(i));
    if (!s2first.length || !s1first.length) return refuse(ID, 'needs_both_orders');
    if (n < 3) return refuse(ID, 'too_few_units');
    const tot = idx => idx.map(i => V[0][i] + V[1][i]);
    const dif = idx => idx.map(i => V[1][i] - V[0][i]);   // group 2 minus group 1 within each unit
    const T2 = tot(s2first), T1 = tot(s1first), D2 = dif(s2first), D1 = dif(s1first);
    const carry = pooledT(T2, T1, level);
    if (ssIsZero(carry.ss, T2.concat(T1))) return refuse(ID, 'no_spread', { what: 'totals' });
    const pd = pooledT(D2, D1, level);   // only the pooled variance of the differences is used
    if (ssIsZero(pd.ss, D2.concat(D1))) return refuse(ID, 'no_spread', { what: 'differences' });
    const p1 = pooledT(s2first.map(i => V[1][i]), s1first.map(i => V[0][i]), level);
    // period-1 readings without spread: no t for period 1, but carry-over and efficiency stand
    const p1Flat = ssIsZero(p1.ss, s2first.map(i => V[1][i]).concat(s1first.map(i => V[0][i])));
    const eff = pd.s2 / (pd.s2 + carry.s2);
    const back = x => (log ? Math.exp(x) : x);
    return { ok: true, analysis: ID, scale: log ? 'log' : 'raw', level, n, byOrder: [s2first.length, s1first.length],
      orderMeaning: ['group_2_first', 'group_1_first'],
      carryOver: { kind: log ? 'log_difference' : 'difference', estimate: carry.estimate, of: 'carry_over_group_2_minus_group_1', se: carry.se, ci: carry.ci, t: carry.t, df: carry.df, p: carry.p,
        method: 'grizzle_1965_totals_t', switchesTest: false },
      periodOne: p1Flat ? null : { kind: log ? 'ratio' : 'difference', estimate: back(p1.estimate), ci: p1.ci.map(back), se: p1.se, t: p1.t, df: p1.df, p: p1.p,
        of: [1, 0], method: 'first_period_two_sample_t' },
      ...(p1Flat ? { periodOneReason: 'no_spread' } : {}),
      efficiency: { crossoverOverPeriodOne: eff, unitsMultiplier: 1 / eff, withinUnitCorrelation: 1 - 2 * eff,
        varianceDifferences: pd.s2, varianceTotals: carry.s2 },
      twoStage: 'not_used', reasons: ['two_stage_inflates_type_1_error', 'carry_over_test_low_power', 'exclude_carry_over_by_design'] };
  }
  return { washout };
}
