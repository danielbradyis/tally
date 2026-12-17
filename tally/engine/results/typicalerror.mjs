// Tally engine, results: typical error of measurement, smallest worthwhile change and the SD of individual responses
// (catalogue row 6.8; sport and exercise science).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas only: Hopkins (2000) Sports Med 30:1-15 (typical
// error from test-retest; its interval from the chi-square distribution of the variance; the log form as a CV); Atkinson
// and Batterham (2015) Exp Physiol 100:577-588 (SD of individual responses).
// Test-retest: d_i = trial2_i - trial1_i, n pairs, df = n - 1.
//   typical error TE = SD(d) / sqrt(2); interval TE * sqrt(df / chi2(1 - a/2, df)) to TE * sqrt(df / chi2(a/2, df))
//   change in the mean = mean(d), its t interval
//   CV form (values > 0): TE_log = SD(ln trial2 - ln trial1) / sqrt(2); CV% = 100 (exp(TE_log) - 1), interval likewise
//   smallest worthwhile change SWC = factor x between-subject SD, factor 0.2 by default (option swcFactor); the
//     between-subject SD is the SD of trial 1 (Hopkins: the SD of the baseline values)
// Individual responses (option or field arms: { treatment, control }, change scores of each arm):
//   SD_IR = sqrt(SD_t^2 - SD_c^2); when SD_t <= SD_c it is null with reason 'no_variation_beyond_control'.
// Reference: test/refs-sb2.json (SciPy 1.18).
//   createTypicalError({ dist, boost }).typicalError({ trial1, trial2, arms }, { level, swcFactor })
// Refusals { ok: false, analysis: 'typical_error', reason }: trial1_missing, trial2_missing (or numbers() reasons),
// lengths_differ, bad_level, bad_swc_factor, no_spread (all differences equal), arms_need_treatment_and_control.
import { refuse, numbers, plain, mean, sd } from './sbkit.mjs';

const ID = 'typical_error';
export function createTypicalError({ dist, boost }) {
  function typicalError(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level, f = o.swcFactor === undefined ? 0.2 : o.swcFactor;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    if (!(typeof f === 'number' && Number.isFinite(f) && f > 0)) return refuse(ID, 'bad_swc_factor');
    let te = null;
    if (q.trial1 !== undefined || q.trial2 !== undefined) {
      const a = numbers(q.trial1, { min: 2 }), b = numbers(q.trial2, { min: 2 });
      if (a.reason) return refuse(ID, a.reason === 'values_missing' ? 'trial1_missing' : a.reason, { column: 'trial1' });
      if (b.reason) return refuse(ID, b.reason === 'values_missing' ? 'trial2_missing' : b.reason, { column: 'trial2' });
      const x = a.values, y = b.values, n = x.length, df = n - 1;
      if (y.length !== n) return refuse(ID, 'lengths_differ');
      const d = y.map((v, i) => v - x[i]), s = sd(d);
      if (!(s > 0)) return refuse(ID, 'no_spread');
      const al = 1 - level, hiQ = boost.chi2_quantile(1 - al / 2, df), loQ = boost.chi2_quantile(al / 2, df);
      const ci = t => [t * Math.sqrt(df / hiQ), t * Math.sqrt(df / loQ)];
      const tq = dist.tInv(al / 2, df), half = Math.abs(tq) * s / Math.sqrt(n), md = mean(d);
      const T = s / Math.SQRT2;
      let cv = null;
      if (x.every(v => v > 0) && y.every(v => v > 0)) {
        const sl = sd(y.map((v, i) => Math.log(v) - Math.log(x[i]))) / Math.SQRT2, c = ci(sl);
        cv = { percent: 100 * (Math.exp(sl) - 1), interval: c.map(v => 100 * (Math.exp(v) - 1)), logTypicalError: sl };
      }
      const between = sd(x);
      te = { n, df, typicalError: T, interval: ci(T), meanChange: md, meanChangeInterval: [md - half, md + half], cv,
        betweenSubjectSd: between, smallestWorthwhileChange: f * between, swcFactor: f };
    }
    let ir = null;
    const arms = q.arms !== undefined ? q.arms : o.arms;
    if (arms !== undefined) {
      const t = numbers(plain(arms) ? arms.treatment : undefined, { min: 2 }), c = numbers(plain(arms) ? arms.control : undefined, { min: 2 });
      if (t.reason || c.reason) return refuse(ID, 'arms_need_treatment_and_control');
      const st = sd(t.values), sc = sd(c.values), v = st * st - sc * sc;
      ir = { sdTreatment: st, sdControl: sc, nTreatment: t.values.length, nControl: c.values.length, sdIndividualResponse: v > 0 ? Math.sqrt(v) : null,
        ...(v > 0 ? {} : { reason: 'no_variation_beyond_control' }) };
    }
    if (!te && !ir) return refuse(ID, 'trial1_missing');
    return { ok: true, analysis: ID, level, testRetest: te, individualResponses: ir };
  }
  return { typicalError };
}
