// Process capability (TA-G14-5), clean-room from Montgomery ch. 8, ISO 22514-2, Bissell 1990.
// Inputs: subgroups (arrays of numbers; individuals as arrays of one), lsl and/or usl (null = absent),
// target (optional). Within sigma from the chart rule (charts.sigmaWithin: R-bar/d2, s-bar/c4 or MVLUE,
// MR-bar/d2), named; overall SD = sample SD of all values, n - 1.
//   Cp = (USL - LSL)/(6 sw); Cpl = (mean - LSL)/(3 sw); Cpu = (USL - mean)/(3 sw); Cpk = min(Cpl, Cpu)
//   Pp, Ppl, Ppu, Ppk the same with the overall SD.   Cpm = (USL - LSL) / (6 sqrt(sw^2 + (mean - T)^2)),
//   within sigma as qcc does.
// Intervals, level 1 - alpha (default 0.95):
//   Pp:  Pp sqrt(chi2_{a/2, N-1}/(N-1)) .. Pp sqrt(chi2_{1-a/2, N-1}/(N-1))  (chi-square, N - 1 df)
//   Cp:  the same with df = N - 1 by default (qcc's convention; stored decision), named 'N-1';
//        options.cpDf = 'patnaik' uses df = m d2^2 / (2 d3^2) for R-bar/d2 with m subgroups of size n
//        (first order, Var(R-bar/d2)/sigma^2 = d3^2/(m d2^2) = 1/(2 df)), named 'patnaik'.
//   Cpk, Ppk: Bissell 1990, C +/- z_{1-a/2} sqrt(1/(9N) + C^2/(2(N - 1))), N = all values.
// Parts per million: expected from the normal with the within sigma (beside Cp, Cpk) and with the overall SD
// (beside Pp, Ppk); observed = 1e6 x count outside / N. Normality is assumed for the expected ppm only.
// No index is withheld when a chart signals; the caller labels the result.
import { createCharts } from './charts.mjs';

export function createCapability({ dist, constants }) {
  const { sigmaWithin } = createCharts(constants);
  const ppm = (x, lim, upper, s, m) => (lim === null ? null : 1e6 * (upper ? dist.norm_sf((lim - m) / s) : dist.norm_cdf((lim - m) / s)));
  const sdev = (a, m) => Math.sqrt(a.reduce((t, v) => t + (v - m) ** 2, 0) / (a.length - 1));

  return function capability(data, { lsl = null, usl = null, target = null, alpha = 0.05, cpDf = 'N-1' } = {}) {
    const sw = sigmaWithin(data);
    if (!sw || !(sw.sigma > 0)) return { error: 'capability_input_invalid' };
    if (lsl === null && usl === null) return { error: 'limits_missing' };
    if ((lsl !== null && !Number.isFinite(lsl)) || (usl !== null && !Number.isFinite(usl)) || (lsl !== null && usl !== null && !(usl > lsl))) return { error: 'limits_invalid' };
    if (target !== null && !Number.isFinite(target)) return { error: 'target_invalid' };
    if (!(alpha > 0 && alpha < 1) || (cpDf !== 'N-1' && cpDf !== 'patnaik')) return { error: 'option_invalid' };
    const all = data.flat(), N = all.length, mean = all.reduce((t, v) => t + v, 0) / N, so = sdev(all, mean);
    if (!(so > 0) || N < 2) return { error: 'capability_input_invalid' };
    const z = dist.norm_quantile(1 - alpha / 2);
    const two = lsl !== null && usl !== null;
    const index = s => {
      const lower = lsl === null ? null : (mean - lsl) / (3 * s), upper = usl === null ? null : (usl - mean) / (3 * s);
      const c = two ? (usl - lsl) / (6 * s) : null;
      return { c, lower, upper, k: Math.min(...[lower, upper].filter(v => v !== null)) };
    };
    const w = index(sw.sigma), o = index(so);
    const chi = (df, p) => dist.chi2_quantile(p, df);
    const chiCi = (v, df) => [v * Math.sqrt(chi(df, alpha / 2) / df), v * Math.sqrt(chi(df, 1 - alpha / 2) / df)];
    const bissell = c => { const h = z * Math.sqrt(1 / (9 * N) + c * c / (2 * (N - 1))); return [c - h, c + h]; };
    let dfWithin = N - 1, dfName = 'N-1';
    const patnaikDf = sw.method === 'R-bar/d2' ? sw.subgroups * constants.d2(sw.n) ** 2 / (2 * constants.d3(sw.n) ** 2) : null;
    if (cpDf === 'patnaik' && patnaikDf !== null) { dfWithin = patnaikDf; dfName = 'patnaik'; }
    const below = lsl === null ? null : all.filter(v => v < lsl).length, above = usl === null ? null : all.filter(v => v > usl).length;
    const r = {
      n: N, subgroups: sw.subgroups, mean, sigmaWithin: sw.sigma, sigmaWithinMethod: sw.method, sdOverall: so,
      level: 1 - alpha, cpDfRule: dfName, cpDf: dfWithin, cpDfPatnaik: patnaikDf,
      Cp: w.c, Cpl: w.lower, Cpu: w.upper, Cpk: w.k, Pp: o.c, Ppl: o.lower, Ppu: o.upper, Ppk: o.k,
      Cpm: two && target !== null ? (usl - lsl) / (6 * Math.sqrt(sw.sigma ** 2 + (mean - target) ** 2)) : null,
      ci: {
        Cp: two ? chiCi(w.c, dfWithin) : null, Pp: two ? chiCi(o.c, N - 1) : null,
        Cpk: bissell(w.k), Ppk: bissell(o.k),
        CpNMinus1: two ? chiCi(w.c, N - 1) : null, CpPatnaik: two && patnaikDf !== null ? chiCi(w.c, patnaikDf) : null,
      },
      ppm: {
        withinBelow: ppm(all, lsl, false, sw.sigma, mean), withinAbove: ppm(all, usl, true, sw.sigma, mean),
        overallBelow: ppm(all, lsl, false, so, mean), overallAbove: ppm(all, usl, true, so, mean),
        observedBelow: below === null ? null : 1e6 * below / N, observedAbove: above === null ? null : 1e6 * above / N,
      },
    };
    const sum2 = (a, b) => (a === null ? b : b === null ? a : a + b);
    r.ppm.withinTotal = sum2(r.ppm.withinBelow, r.ppm.withinAbove);
    r.ppm.overallTotal = sum2(r.ppm.overallBelow, r.ppm.overallAbove);
    r.ppm.observedTotal = sum2(r.ppm.observedBelow, r.ppm.observedAbove);
    return r;
  };
}
