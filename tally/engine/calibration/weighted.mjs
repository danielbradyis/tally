// Weighted calibration, catalogue 23.1: a straight calibration line by weighted least squares (weights 1, 1/x or
// 1/x^2), its lack-of-fit test, the back-calculated standards, and the concentration of an unknown read back from
// the line with its interval. MIT, Copyright (c) 2026 Daniel Brady. Written from the published mathematics:
//   Line          minimise sum w (y - a - b x)^2, w = 1, 1/x or 1/x^2; s^2 = weighted residual sum / (n - 2)
//                 (Miller and Miller 2010, Statistics and Chemometrics for Analytical Chemistry, 6th ed., 5.4, 5.10;
//                 Draper and Smith 1998, Applied Regression Analysis, 3rd ed., 9.2).
//   Lack of fit   F = (SS_lof / (k - 2)) / (SS_pure / (n - k)), k standards, both sums weighted
//                 (Draper and Smith 1998, 2.1; IUPAC 2002, Pure Appl Chem 74:835).
//   Standards     back-calculated x_i = (y_i - a) / b and its relative error in percent; their sum of absolute
//                 values is the usual yardstick between weightings (Almeida et al. 2002, J Chromatogr B 774:215).
//   Unknown       x0 = (ybar0 - a) / b for the mean of m readings.
//                 (1) s_x0 = (s / |b|) sqrt(1/(m w0) + 1/sum(w) + (ybar0 - ybar_w)^2 / (b^2 Sxx_w)), x0 +/- t s_x0
//                     (Massart et al. 1997, Handbook of Chemometrics and Qualimetrics A, ch. 8; Miller eq. 5.9-5.11).
//                 (2) inversion (Fieller) limits: the x at which ybar0 lies on the edge of the prediction band,
//                     (ybar0 - a - b x)^2 = t^2 s^2 (1/(m w0) + 1/sum(w) + (x - xbar_w)^2 / Sxx_w)
//                     (Fieller 1954, J R Stat Soc B 16:175; Draper and Smith 1998, 3.2). With
//                     g = t^2 s^2 / (b^2 Sxx_w) >= 1 the slope cannot be told from 0 and the limits do not exist.
//                 w0, the weight of the unknown, is the weight function at the estimate, in both.
// createCalibration({ dist }): dist is the loaded distributions module (engine/distributions/module/tally_dist.mjs).
// Results are { ok: true, analysis, ... } or { ok: false, analysis, reason, ... }; nothing here returns NaN or Infinity.

const ANALYSIS = 'calibration.weighted';
export const WEIGHTS = Object.freeze({ '1': 0, '1/x': 1, '1/x2': 2 });
const DF_MAX = 1e4; // the distributions module's largest degrees of freedom
const NO_SPREAD = 1e-26; // a residual sum below this share of the total is rounding, not spread

const CONVENTIONS = Object.freeze({
  weights: 'weighted least squares with the weights named in the call (1, 1/x or 1/x squared); the program never picks the weighting',
  lackOfFit: 'F test of the straight line against one mean per standard, both weighted; needs a standard measured more than once and at least 3 standards',
  inverse: 'unknown = (mean reading - intercept) / slope; the usual interval is estimate +/- t x standard error (Massart, Miller); the inversion interval is the Fieller interval; the weight of the unknown is the weight function at the estimate',
  range: 'an unknown is given only when its estimate lies between the lowest and the highest standard (to rounding); a reading inside the scatter of the lowest or highest standard whose estimate falls outside is not given',
  units: 'readings that share a unit (one preparation read several times) are averaged first; n counts preparations',
  unknowns: 'm counts separate preparations of the unknown, in the same units as the standards; readings of one preparation go in an inner list and are averaged to one value; the interval assumes a preparation of the unknown is read as often as a standard',
  r2: 'r2 is the weighted R squared: 1 - weighted residual sum / weighted total sum about the weighted mean',
});

// A power of two close to the largest absolute value: dividing by it is exact and keeps squares in range.
export function unitOf(values) {
  let big = 0;
  for (const e of values) big = Math.max(big, Math.abs(e));
  return big > 0 ? 2 ** Math.max(-1022, Math.min(1023, Math.floor(Math.log2(big)))) : 1;
}
const isMissing = e => e === null || e === undefined || e === '' || (typeof e === 'number' && Number.isNaN(e));
const isNumber = e => typeof e === 'number' && Number.isFinite(e);
// One standard is one concentration to 15 significant digits (as R's factor(x)): 0.3 and 0.1 + 0.2 differ in the last
// binary digit only and are the same standard. Used wherever readings are grouped by standard; the line itself is
// fitted on the values as given.
export const levelOf = v => Number(v.toPrecision(15));

// readPairs(x, y, unit): pairs with a missing x or y left out and counted; text or Infinity refused; readings sharing a
// unit label averaged (they must share x). Returns { error } or { x, y, readings, missing, units, averaged }.
export function readPairs(x, y, unit) {
  if (!Array.isArray(x) || !Array.isArray(y)) return { error: 'x_and_y_must_be_lists' };
  if (x.length !== y.length) return { error: 'x_and_y_must_have_the_same_length' };
  if (unit !== undefined && unit !== null && (!Array.isArray(unit) || unit.length !== x.length)) return { error: 'unit_list_must_match_the_values' };
  const hasUnit = Array.isArray(unit);
  const xs = [], ys = [], groups = new Map();
  let missing = 0, readings = 0;
  for (let i = 0; i < x.length; i++) {
    if (isMissing(x[i]) || isMissing(y[i])) { missing++; continue; }
    if (!isNumber(x[i]) || !isNumber(y[i])) return { error: 'values_must_be_numbers' };
    readings++;
    if (!hasUnit) { xs.push(x[i]); ys.push(y[i]); continue; }
    const u = unit[i];
    if (isMissing(u)) return { error: 'unit_missing_for_a_value' };
    if (typeof u !== 'string' && typeof u !== 'number') return { error: 'unit_labels_must_be_text_or_numbers' };
    if (String(u).trim() === '') return { error: 'unit_missing_for_a_value' };
    const label = String(u).trim();
    const g = groups.get(label);
    if (!g) groups.set(label, { x: x[i], y: [y[i]] });
    else if (levelOf(g.x) !== levelOf(x[i])) return { error: 'unit_spans_several_standards', unit: label };
    else g.y.push(y[i]);
  }
  let averaged = false, least = Infinity, most = 0;
  if (hasUnit) for (const g of groups.values()) {
    if (g.y.length > 1) averaged = true;
    least = Math.min(least, g.y.length); most = Math.max(most, g.y.length);
    const s = unitOf(g.y);
    xs.push(g.x); ys.push(g.y.length === 1 ? g.y[0] : g.y.reduce((t, v) => t + v / s, 0) / g.y.length * s);
  }
  return { x: xs, y: ys, readings, missing, units: hasUnit ? groups.size : null, averaged, readingsPerUnit: hasUnit && groups.size > 0 ? { min: least, max: most } : null };
}

// weightedLine(x, y, power): the fit in scaled units (x / ux, y / uy), with the sums the other calibration files need.
// power 0, 1 or 2 for weights 1, 1/x, 1/x^2. The caller has checked n >= 3, x not constant, x > 0 when power > 0.
export function weightedLine(x, y, power) {
  const n = x.length, ux = unitOf(x), uy = unitOf(y);
  const xs = x.map(v => v / ux), ys = y.map(v => v / uy);
  const w = xs.map(v => (power === 0 ? 1 : power === 1 ? 1 / v : 1 / (v * v)));
  let sw = 0, swx = 0, swy = 0;
  for (let i = 0; i < n; i++) { sw += w[i]; swx += w[i] * xs[i]; swy += w[i] * ys[i]; }
  const xbar = swx / sw, ybar = swy / sw;
  let sxx = 0, sxy = 0, syy = 0;
  for (let i = 0; i < n; i++) { const dx = xs[i] - xbar, dy = ys[i] - ybar; sxx += w[i] * dx * dx; sxy += w[i] * dx * dy; syy += w[i] * dy * dy; }
  const b = syy === 0 ? 0 : sxy / sxx;
  let rss = 0;
  for (let i = 0; i < n; i++) { const r = (ys[i] - ybar) - b * (xs[i] - xbar); rss += w[i] * r * r; }
  if (rss <= NO_SPREAD * syy) rss = 0;
  // a weight, sum or slope outside the range of a number (x spanning hundreds of orders of magnitude with 1/x weights)
  if (![sw, xbar, ybar, sxx, sxy, syy, b, rss].every(Number.isFinite) || !(sxx > 0) || !(sw > 0)) return { error: 'x_range_too_wide_for_weights' };
  const df = n - 2, s2 = rss / df, sigma = Math.sqrt(s2);
  return { n, df, ux, uy, xs, ys, w, sw, xbar, ybar, sxx, sxy, syy, b, a: ybar - b * xbar, rss, s2, sigma,
    seB: sigma / Math.sqrt(sxx), seA: sigma * Math.sqrt(1 / sw + xbar * xbar / sxx) };
}

// Lack of fit against one mean per standard, in the scaled units of the line.
export function lackOfFit(line, dist) {
  const levels = new Map();
  for (let i = 0; i < line.n; i++) {
    const key = levelOf(line.xs[i]);
    let g = levels.get(key);
    if (!g) levels.set(key, g = { x: key, w: line.w[i], y: [] });
    g.y.push(line.ys[i]);
  }
  const k = levels.size;
  if (k === line.n) return { available: false, reason: 'no_replicated_standard', levels: k };
  if (k < 3) return { available: false, reason: 'fewer_than_3_standards', levels: k };
  let pure = 0, lof = 0;
  for (const g of levels.values()) {
    const m = g.y.reduce((s, v) => s + v, 0) / g.y.length;
    for (const v of g.y) pure += g.w * (v - m) * (v - m);
    const d = (m - line.ybar) - line.b * (g.x - line.xbar);
    lof += g.w * g.y.length * d * d;
  }
  // no spread inside any standard: no F; exactMisfit says the line still misses the standards' means
  if (pure <= NO_SPREAD * line.syy) return { available: false, reason: 'no_spread_within_standards', levels: k, exactMisfit: lof > NO_SPREAD * line.syy };
  const df = k - 2, pureDf = line.n - k, F = (lof / df) / (pure / pureDf);
  const p = pureDf <= DF_MAX ? dist.f_sf(F, df, pureDf) : dist.chi2_sf(F * df, df);
  return { available: true, levels: k, ssScaled: lof, df, pureScaled: pure, pureErrorDf: pureDf, F, p };
}

export function createCalibration({ dist } = {}) {
  if (!dist) throw new Error('createCalibration needs the distributions module: createCalibration({ dist })');
  const refuse = (reason, extra = {}) => ({ ok: false, analysis: ANALYSIS, reason, ...extra });
  // the central t is used at any df up to 1e9 (the module's df cap is for the noncentral ones): the normal limit at
  // 1e4 df moved a P of 0.0464452 to 0.0464180
  const tQuantile = (p, df) => (df <= 1e9 ? dist.t_quantile(p, df) : dist.norm_quantile(p));
  const tTwoSided = (t, df) => 2 * (df <= 1e9 ? dist.t_sf(Math.abs(t), df) : dist.norm_sf(Math.abs(t)));

  // Everything both entry points need; { refusal } or the line with its checked inputs.
  function prepare(x, y, options) {
    const { weights = '1', level = 0.95, unit } = options || {};
    if (!Object.prototype.hasOwnProperty.call(WEIGHTS, weights)) return { refusal: refuse('unknown_weights') };
    if (!(typeof level === 'number' && level > 0 && level < 1)) return { refusal: refuse('level_must_be_between_0_and_1') };
    const c = readPairs(x, y, unit);
    if (c.error) { const { error, ...rest } = c; return { refusal: refuse(error, rest) }; }
    const n = c.x.length;
    if (n < 3) return { refusal: refuse('too_few_values', { n, needed: 3 }) };
    if (c.x.every(v => v === c.x[0])) return { refusal: refuse('x_is_constant') };
    const power = WEIGHTS[weights];
    if (power > 0 && c.x.some(v => !(v > 0))) return { refusal: refuse('weights_need_positive_x') };
    const line = weightedLine(c.x, c.y, power);
    if (line.error) return { refusal: refuse(line.error) };
    const tq = tQuantile(1 - (1 - level) / 2, line.df);
    if (!Number.isFinite(tq) || !(tq > 0)) return { refusal: refuse('level_too_extreme') };
    return { c, power, weights, level, line, tq };
  }

  function describe(p) {
    const { c, power, weights, level, line, tq } = p;
    const warnings = [];
    let outOfRange = false;
    // back from scaled units; a value that leaves the range of a number is not shown
    const shown = (v, ...factors) => {
      let r = v;
      for (const f of factors) r *= f;
      if (!Number.isFinite(r) || (r === 0 && v !== 0)) { outOfRange = true; return null; }
      return r;
    };
    const { ux, uy, n, df } = line, kx = Math.pow(ux, -power / 2); // weights in data units = scaled weights * kx^2
    const slope = shown(line.b, uy, 1 / ux), intercept = shown(line.a, uy);
    const seSlope = shown(line.seB, uy, 1 / ux), seIntercept = shown(line.seA, uy);
    const ci = (est, se, ...f) => [shown(est - tq * se, ...f), shown(est + tq * se, ...f)];
    const perfect = line.rss === 0;
    const tSlope = perfect || line.b === 0 && line.syy === 0 ? null : line.b / line.seB;
    const lof = lackOfFit(line, dist);
    const lackOfFitOut = lof.available
      ? { available: true, ss: shown(lof.ssScaled, uy, kx, uy, kx), df: lof.df, pureErrorSs: shown(lof.pureScaled, uy, kx, uy, kx), pureErrorDf: lof.pureErrorDf, F: lof.F, p: lof.p }
      : { available: false, reason: lof.reason };
    let sumAbs = 0, zeroStandard = false;
    const standards = c.x.map((xv, i) => {
      if (line.b === 0) return { x: xv, y: c.y[i], backCalculated: null, relativeErrorPct: null };
      const backScaled = line.xbar + (line.ys[i] - line.ybar) / line.b;
      const re = xv === 0 ? null : 100 * (backScaled - line.xs[i]) / line.xs[i];
      if (re === null) zeroStandard = true; else sumAbs += Math.abs(re);
      return { x: xv, y: c.y[i], backCalculated: shown(backScaled, ux), relativeErrorPct: re };
    });
    let xMin = c.x[0], xMax = c.x[0];
    for (const v of c.x) { if (v < xMin) xMin = v; if (v > xMax) xMax = v; }
    if (c.missing > 0) warnings.push('missing_values_left_out');
    if (c.averaged) warnings.push('readings_averaged_within_unit');
    if (c.readingsPerUnit && c.readingsPerUnit.min !== c.readingsPerUnit.max) warnings.push('units_have_unequal_numbers_of_readings');
    if (c.units === null) warnings.push('assumes_each_reading_is_a_separate_preparation');
    const levels = lof.levels;
    if (levels < 5) warnings.push('fewer_than_5_standards'); else if (levels < 6) warnings.push('fewer_than_6_standards');
    if (perfect) warnings.push('perfect_fit_no_residual_spread');
    if (lof.exactMisfit) warnings.push('standards_have_no_spread_but_the_line_misses_their_means');
    if (zeroStandard) warnings.push('relative_error_not_defined_for_a_zero_standard');
    const result = {
      ok: true, analysis: ANALYSIS, weights, level, n, readings: c.readings, units: c.units, readingsPerUnit: c.readingsPerUnit, missing: c.missing, levels, df,
      intercept, slope, seIntercept, seSlope,
      interceptCi: ci(line.a, line.seA, uy), slopeCi: ci(line.b, line.seB, uy, 1 / ux),
      tSlope, pSlope: tSlope === null ? null : tTwoSided(tSlope, df),
      sigma: shown(line.sigma, uy, kx), r2: line.syy === 0 ? null : 1 - line.rss / line.syy, weightedRss: shown(line.rss, uy, kx, uy, kx),
      lackOfFit: lackOfFitOut, standards, sumAbsRelativeErrorPct: line.b === 0 ? null : sumAbs,
      range: { xMin, xMax }, warnings, conventions: CONVENTIONS,
    };
    return { result, shown, tq, tooLarge: () => outOfRange };
  }
  // last guard of the contract: a number that is not finite is never handed out
  function scrub(o) {
    let found = false;
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (typeof v === 'number' && !Number.isFinite(v)) { o[k] = null; found = true; }
      else if (v && typeof v === 'object' && !Object.isFrozen(v) && scrub(v)) found = true;
    }
    return found;
  }
  const finish = (d) => {
    if (scrub(d.result) || d.tooLarge()) d.result.warnings.push('a_value_is_too_large_or_too_small_to_show');
    return d.result;
  };

  // fit(x, y, { weights = '1', level = 0.95, unit }): the line, its lack of fit and the back-calculated standards.
  function fit(x, y, options = {}) {
    const p = prepare(x, y, options);
    return p.refusal ? p.refusal : finish(describe(p));
  }

  // inverse(x, y, unknowns, options): as fit, plus one entry per unknown. An unknown is a number (one preparation read
  // once) or a list of its separate preparations (m is their count), each a number or the list of its repeat readings.
  function inverse(x, y, unknowns, options = {}) {
    const p = prepare(x, y, options);
    if (p.refusal) return p.refusal;
    if (!Array.isArray(unknowns)) return refuse('unknowns_must_be_a_list');
    // an unknown: a number (one preparation read once) or a list of preparations, each a number or a list of its readings
    const { line, power, c: cleaned } = p, uyAll = line.uy;
    const lists = [];
    for (const u of unknowns) {
      const preparations = Array.isArray(u) ? u : [u];
      if (preparations.length === 0) return refuse('unknown_readings_must_be_numbers');
      const values = [], counts = [];
      for (const q of preparations) {
        const reads = Array.isArray(q) ? q : [q];
        if (reads.length === 0 || !reads.every(isNumber)) return refuse('unknown_readings_must_be_numbers');
        const v = reads.reduce((s, e) => s + e / uyAll, 0) / reads.length; // scaled
        if (!Number.isFinite(v)) return refuse('unknown_reading_out_of_range');
        values.push(v); counts.push(reads.length);
      }
      lists.push({ values, counts, single: !Array.isArray(u) ? u : null });
    }
    // how often a standard preparation was read: the unknown's interval assumes the same
    const perUnit = cleaned.readingsPerUnit === null ? 1 : cleaned.readingsPerUnit.min === cleaned.readingsPerUnit.max ? cleaned.readingsPerUnit.min : null;
    let fewerReads = false, moreReads = false;
    if (line.syy === 0) return refuse('y_is_constant');
    if (line.b === 0) return refuse('slope_is_zero');
    const d = describe(p), { result, shown, tq } = d, { ux, uy } = line;
    let xLo = line.xs[0], xHi = line.xs[0];
    for (const v of line.xs) { if (v < xLo) xLo = v; if (v > xHi) xHi = v; }
    const c = tq * tq * line.s2, g = c / (line.b * line.b * line.sxx);
    let unbounded = false, outside = false;
    const slack = 1e-9 * (xHi - xLo); // rounding allowance at the two ends
    result.unknowns = lists.map((list) => {
      const m = list.values.length, mean = list.values.reduce((s, v) => s + v, 0) / m; // scaled
      const readings = list.counts.reduce((s, v) => s + v, 0);
      if (perUnit !== null && list.counts.some(k => k < perUnit)) fewerReads = true;
      if (perUnit !== null && list.counts.some(k => k > perUnit)) moreReads = true;
      const D = mean - line.ybar;
      let x0 = line.xbar + D / line.b;
      const meanShown = list.single !== null ? list.single : shown(mean, uy);
      if (x0 >= xLo - slack && x0 <= xHi + slack) x0 = Math.min(xHi, Math.max(xLo, x0));
      else {
        outside = true;
        return { mean: meanShown, m, readings, status: x0 < xLo ? 'below_lowest_standard' : 'above_highest_standard', estimate: null, se: null, wald: null, inversion: null, g: null, weightAtEstimate: null, intervalLeavesRange: null };
      }
      const w0 = power === 0 ? 1 : power === 1 ? 1 / x0 : 1 / (x0 * x0);
      const A = 1 / (m * w0) + 1 / line.sw;
      const se = (line.sigma / Math.abs(line.b)) * Math.sqrt(A + D * D / (line.b * line.b * line.sxx));
      let inversion = null, low = x0 - tq * se, high = x0 + tq * se;
      if (g < 1) {
        const den = line.b * line.b - c / line.sxx, root = Math.sqrt(c * (D * D / line.sxx + A * den));
        const r1 = (line.b * D - root) / den, r2 = (line.b * D + root) / den;
        const iLo = line.xbar + Math.min(r1, r2), iHi = line.xbar + Math.max(r1, r2);
        low = Math.min(low, iLo); high = Math.max(high, iHi);
        inversion = { lower: shown(iLo, ux), upper: shown(iHi, ux) };
      } else unbounded = true;
      return {
        mean: meanShown, m, readings, status: 'within', intervalLeavesRange: low < xLo - slack || high > xHi + slack, estimate: shown(x0, ux), se: shown(se, ux),
        wald: { lower: shown(x0 - tq * se, ux), upper: shown(x0 + tq * se, ux) }, inversion, g,
        weightAtEstimate: power === 0 ? 1 : shown(w0, Math.pow(ux, -power / 2), Math.pow(ux, -power / 2)),
      };
    });
    if (outside) result.warnings.push('an_unknown_is_outside_the_standards');
    if (fewerReads) result.warnings.push('unknown_read_less_often_than_the_standards_interval_too_narrow');
    if (moreReads) result.warnings.push('unknown_read_more_often_than_the_standards_interval_too_wide');
    if (unbounded) result.warnings.push('slope_not_distinguishable_from_zero_inversion_interval_unbounded');
    return finish(d);
  }

  return { fit, inverse };
}
