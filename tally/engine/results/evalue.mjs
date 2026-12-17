// Tally engine, results: the E-value (catalogue row 9.18) for an observational estimate and for the interval limit
// nearer the null: the smallest strength of association, on the risk-ratio scale, that an unmeasured confounder would
// need with both exposure and outcome to move the estimate (or the limit) to the null.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from VanderWeele and Ding (2017) Ann Intern Med 167:268-274 and
// VanderWeele, Ding and Mathur (2019) on other effect measures (formulas only):
//   E(RR) = RR + sqrt(RR (RR - 1)) for RR >= 1; for RR < 1, apply to 1 / RR.
//   Interval: if the interval holds the null, E = 1; otherwise E of the limit nearer the null.
//   Odds ratio, outcome rare (under 15%): RR ~ OR; common: RR ~ sqrt(OR).
//   Hazard ratio, outcome rare: RR ~ HR; common: RR ~ (1 - 0.5^sqrt(HR)) / (1 - 0.5^sqrt(1/HR)).
//   Standardised mean difference d with standard error se: RR ~ exp(0.91 d), interval exp(0.91 d -/+ 1.78 se).
//   A null other than 1 (option trueValue, on the RR scale): RR / trueValue in place of RR (VanderWeele and Ding,
//     the "true" argument of the EValue R package).
// Reference: the paper's worked example (RR 3.9, interval 1.8 to 8.7: E 7.26, limit 3.0) and test/refs-sb1.json (Python).
//   eValue({ measure, estimate, lower, upper, se }, { rare, trueValue })
//     measure 'rr' | 'or' | 'hr' | 'smd'; rare needed (true or false) for 'or' and 'hr'; se needed for 'smd'.
// Refusals { ok: false, analysis: 'e_value', reason }: bad_measure, estimate_missing, ratio_not_positive,
// interval_not_around_estimate, rare_needed, se_needed, bad_true_value, value_out_of_range (a risk ratio or E-value that
// overflows or reaches 0 in floating point).
import { refuse, fin, plain } from './sbkit.mjs';

const ID = 'e_value';
const ev = rr => { const r = rr < 1 ? 1 / rr : rr; return r + Math.sqrt(r * (r - 1)); };
export function eValue(input, options = {}) {
  const q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const measure = String(q.measure || '').toLowerCase();
  if (!['rr', 'or', 'hr', 'smd'].includes(measure)) return refuse(ID, 'bad_measure');
  if (!fin(q.estimate)) return refuse(ID, 'estimate_missing');
  const hasCi = q.lower !== undefined && q.lower !== null || q.upper !== undefined && q.upper !== null;
  if (hasCi && !(fin(q.lower) && fin(q.upper) && q.lower <= q.estimate && q.estimate <= q.upper)) return refuse(ID, 'interval_not_around_estimate');
  const truth = o.trueValue === undefined ? 1 : o.trueValue;
  if (!fin(truth) || truth <= 0) return refuse(ID, 'bad_true_value');
  let toRR, se;
  if (measure === 'smd') {
    if (!fin(q.se) || q.se <= 0) return refuse(ID, 'se_needed');
    se = q.se;
  } else if (q.estimate <= 0 || hasCi && q.lower <= 0) return refuse(ID, 'ratio_not_positive');
  if (measure === 'rr') toRR = x => x;
  else if (measure === 'or' || measure === 'hr') {
    if (typeof o.rare !== 'boolean') return refuse(ID, 'rare_needed');
    toRR = o.rare ? x => x : measure === 'or' ? x => Math.sqrt(x) : x => (1 - 0.5 ** Math.sqrt(x)) / (1 - 0.5 ** Math.sqrt(1 / x));
  }
  let rr, lo, hi;
  if (measure === 'smd') { rr = Math.exp(0.91 * q.estimate); lo = Math.exp(0.91 * q.estimate - 1.78 * se); hi = Math.exp(0.91 * q.estimate + 1.78 * se); }
  else { rr = toRR(q.estimate); if (hasCi) { lo = toRR(q.lower); hi = toRR(q.upper); } }
  const s = x => x / truth;
  const point = s(rr) === 1 ? 1 : ev(s(rr));
  let limit = null, limitUsed = null;
  if (lo !== undefined) {
    if (s(lo) <= 1 && 1 <= s(hi)) { limit = 1; limitUsed = 'interval_holds_the_null'; }
    else if (s(rr) > 1) { limit = ev(s(lo)); limitUsed = 'lower'; }
    else { limit = ev(s(hi)); limitUsed = 'upper'; }
  }
  if (![rr, lo === undefined ? 1 : lo, hi === undefined ? 1 : hi, point, limit === null ? 1 : limit].every(v => Number.isFinite(v) && v > 0)) return refuse(ID, 'value_out_of_range');
  return { ok: true, analysis: ID, measure, riskRatio: rr, riskRatioInterval: lo === undefined ? null : [lo, hi], trueValue: truth,
    eValue: point, eValueLimit: limit, limitUsed, ...(measure === 'or' || measure === 'hr' ? { rare: o.rare } : {}) };
}
