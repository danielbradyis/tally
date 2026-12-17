// Linearity check and RSD, catalogue 23.3: is a straight calibration line good enough? MIT, Copyright (c) 2026
// Daniel Brady. Written from the published mathematics:
//   Lack of fit     F test of the line against one mean per standard (Draper and Smith 1998, Applied Regression
//                   Analysis, 3rd ed., 2.1; asked for by IUPAC 2002, Pure Appl Chem 74:835). In weighted.mjs.
//   Quadratic term  t test of c in y = a + b x + c x^2, n - 3 degrees of freedom; t^2 is Mandel's fitting test
//                   F = (RSS_line - RSS_quadratic) / (RSS_quadratic / (n - 3)) (Mandel 1964, The Statistical Analysis
//                   of Experimental Data; ISO 8466-1). Fitted through a quadratic made orthogonal to 1 and x under the
//                   weights, so no ill-conditioned normal equations are solved.
//   Residuals       y - fitted for every point, for the residual plot ICH Q2(R2) asks for.
//   RSD             100 sd / |mean| of the replicates of each standard (sd with n - 1), and the same for the response
//                   factors y / x over all points with x not 0 (constant response factors = a line through the origin).
// createLinearity({ dist }). Results are { ok: true, analysis, ... } or { ok: false, analysis, reason }; no NaN.
import { createCalibration, readPairs, weightedLine, WEIGHTS, levelOf } from './weighted.mjs';

const ANALYSIS = 'calibration.linearity';
const NO_SPREAD = 1e-26;
const CONVENTIONS = Object.freeze({
  lackOfFit: 'F test of the straight line against one mean per standard; needs a standard measured more than once and at least 3 standards',
  quadratic: 't test of the squared term added to the line (Mandel\'s fitting test is its square); needs at least 3 standards and 4 values',
  flags: 'a flag is true when its p value is below alpha (the quadratic flag also when a squared term fits more than 3 standards exactly and the line does not); replicates that are all tied give no lack-of-fit test and no flag, only a warning; a p value above alpha is not evidence that the line is straight, and a very precise method flags curvature too small to matter (IUPAC 2002): judge with the residuals; the program reports the two tests and does not choose the model; with exactly 3 standards the two tests are the same test',
  rsd: 'RSD = 100 x standard deviation (divisor n - 1) / absolute mean, per standard; response-factor RSD is the same for y / x over all points with x not 0; a non-zero intercept raises it even when the line is straight; no RSD is given for a zero standard or a mean within its own standard error of zero',
  residuals: 'residual = y - fitted; weighted = square root of the weight x residual (the one to plot for a weighted line); percent = 100 x residual / fitted',
  weights: 'the same weights (1, 1/x or 1/x squared, named in the call) in the line, the lack-of-fit test and the quadratic test; RSD is unweighted',
  units: 'readings that share a unit (one preparation read several times) are averaged first; n counts preparations',
});

export function createLinearity({ dist } = {}) {
  if (!dist) throw new Error('createLinearity needs the distributions module: createLinearity({ dist })');
  const C = createCalibration({ dist });
  const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });

  // Quadratic term in the scaled units of the line.
  function quadratic(line, levels) {
    const { n, xs, ys, w, xbar, ybar, sxx, b } = line;
    if (levels < 3) return { available: false, reason: 'fewer_than_3_standards' };
    if (n < 4) return { available: false, reason: 'too_few_values' };
    // q = z^2 - alpha z - beta, z = x - xbar, orthogonal to 1 and z under the weights
    let s2 = 0, s3 = 0;
    for (let i = 0; i < n; i++) { const z = xs[i] - xbar; s2 += w[i] * z * z; s3 += w[i] * z * z * z; }
    const alpha = s3 / sxx, beta = s2 / line.sw;
    let sqq = 0, sqy = 0;
    const q = new Array(n);
    for (let i = 0; i < n; i++) { const z = xs[i] - xbar; q[i] = z * z - alpha * z - beta; sqq += w[i] * q[i] * q[i]; sqy += w[i] * q[i] * (ys[i] - ybar); }
    // standards so close that the squared term cannot be told from the line to about 7 digits
    if (!(sqq > 1e-16 * s2 * s2 / line.sw)) return { available: false, reason: 'standards_too_close_together' };
    const c = sqy / sqq;
    let rss = 0;
    for (let i = 0; i < n; i++) { const r = (ys[i] - ybar) - b * (xs[i] - xbar) - c * q[i]; rss += w[i] * r * r; }
    if (rss <= NO_SPREAD * line.syy) rss = 0;
    const df = n - 3, se = Math.sqrt(rss / df / sqq);
    const t = rss === 0 ? null : c / se;
    // rss 0: the quadratic passes through every point. If the line did not, the curvature is certain (p = 0)
    // (only with more than 3 standards: through 3 standards with tied replicates a quadratic always passes exactly)
    const exactFit = rss === 0 && line.rss > 0, exact = exactFit && levels > 3;
    const p = exact ? 0 : t === null ? null : 2 * (df <= 1e4 ? dist.t_sf(Math.abs(t), df) : dist.norm_sf(Math.abs(t)));
    const mandelF = rss === 0 ? null : (line.rss - rss) / (rss / df);
    return { available: true, cScaled: c, seScaled: se, t, p, df, exact: exactFit, mandelF: mandelF !== null && mandelF < 0 ? 0 : mandelF };
  }

  // check(x, y, { weights = '1', alpha = 0.05, unit })
  function check(x, y, options = {}) {
    const { weights = '1', alpha = 0.05, unit } = options || {};
    if (!(typeof alpha === 'number' && alpha > 0 && alpha < 1)) return refuse('alpha_must_be_between_0_and_1');
    const f = C.fit(x, y, { weights, unit });
    if (!f.ok) { const { ok, analysis, ...rest } = f; return { ok: false, analysis: ANALYSIS, ...rest }; }
    const c = readPairs(x, y, unit), line = weightedLine(c.x, c.y, WEIGHTS[weights]); // both passed inside fit
    const warnings = [...f.warnings];
    let hidden = false;
    const shown = (v, ...factors) => { let r = v; for (const k of factors) r *= k; if (!Number.isFinite(r) || (r === 0 && v !== 0)) { hidden = true; return null; } return r; };
    const { ux, uy } = line, kx = Math.pow(ux, -WEIGHTS[weights] / 2);
    const qd = quadratic(line, f.levels);
    const quad = qd.available
      ? { available: true, coef: shown(qd.cScaled, uy, 1 / ux, 1 / ux), se: shown(qd.seScaled, uy, 1 / ux, 1 / ux), t: qd.t, p: qd.p, df: qd.df, mandelF: qd.mandelF }
      : { available: false, reason: qd.reason };
    const residuals = c.x.map((xv, i) => {
      const fitScaled = line.ybar + line.b * (line.xs[i] - line.xbar);
      const res = line.rss === 0 ? 0 : line.ys[i] - fitScaled;
      return { x: xv, y: c.y[i], fitted: shown(fitScaled, uy), residual: res === 0 ? 0 : shown(res, uy),
        weighted: res === 0 ? 0 : shown(Math.sqrt(line.w[i]) * res, kx, uy), percent: fitScaled === 0 ? null : 100 * res / fitScaled };
    });
    // RSD per standard, in order of x
    const groups = new Map();
    for (let i = 0; i < line.n; i++) { const k = levelOf(c.x[i]); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(line.ys[i]); }
    let zeroMean = false, anyRsd = false;
    const sdOf = (v) => { if (v.every(e => e === v[0])) return { mean: v[0], sd: 0 }; const m = v.reduce((s, e) => s + e, 0) / v.length; return { mean: m, sd: Math.sqrt(v.reduce((s, e) => s + (e - m) * (e - m), 0) / (v.length - 1)) }; };
    const rsd = [...groups.entries()].sort((a, b2) => a[0] - b2[0]).map(([xv, v]) => {
      const { mean, sd } = sdOf(v);
      if (v.length < 2) return { x: xv, n: 1, mean: shown(mean, uy), sd: null, rsdPct: null };
      anyRsd = true;
      const noRsd = xv === 0 || Math.abs(mean) <= sd / Math.sqrt(v.length); // a blank, or a mean that cannot be told from zero
      if (noRsd) zeroMean = true;
      return { x: xv, n: v.length, mean: shown(mean, uy), sd: sd === 0 ? 0 : shown(sd, uy), rsdPct: noRsd ? null : 100 * sd / Math.abs(mean) };
    });
    const rf = [];
    for (let i = 0; i < line.n; i++) if (line.xs[i] !== 0) rf.push(line.ys[i] / line.xs[i]);
    let rsdRf = null;
    if (rf.length >= 2) { const s = sdOf(rf); if (Math.abs(s.mean) <= s.sd / Math.sqrt(rf.length)) zeroMean = true; else rsdRf = 100 * s.sd / Math.abs(s.mean); }
    if (rsdRf !== null && !Number.isFinite(rsdRf)) { rsdRf = null; hidden = true; }
    if (rf.length < line.n) warnings.push('zero_standard_left_out_of_response_factors');
    if (!anyRsd) warnings.push('no_replicated_standard_no_rsd');
    if (zeroMean) warnings.push('rsd_not_given_for_a_mean_near_zero');
    if (quad.available && qd.exact) warnings.push('quadratic_fits_exactly');
    const lofOk = f.lackOfFit.available;
    if (lofOk && quad.available && f.levels === 3) warnings.push('three_standards_tests_are_identical');
    if ((lofOk && f.lackOfFit.pureErrorDf < 3) || (quad.available && quad.df < 3)) warnings.push('very_few_degrees_of_freedom');
    if (hidden && !warnings.includes('a_value_is_too_large_or_too_small_to_show')) warnings.push('a_value_is_too_large_or_too_small_to_show');
    const flag = p => (typeof p === 'number' ? p < alpha : null);
    return {
      ok: true, analysis: ANALYSIS, weights, n: f.n, readings: f.readings, units: f.units, missing: f.missing, levels: f.levels,
      line: { intercept: f.intercept, slope: f.slope, seIntercept: f.seIntercept, seSlope: f.seSlope, r2: f.r2, sigma: f.sigma, weightedRss: f.weightedRss, df: f.df },
      lackOfFit: f.lackOfFit, quadratic: quad,
      flags: { alpha, lackOfFit: lofOk ? flag(f.lackOfFit.p) : null, quadratic: quad.available ? flag(quad.p) : null },
      residuals, standards: f.standards, rsd, rsdResponseFactorPct: rsdRf, responseFactorN: rf.length, warnings, conventions: CONVENTIONS,
    };
  }
  return { check };
}
