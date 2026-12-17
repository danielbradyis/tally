// Tally engine: parallel-line and slope-ratio assays (catalogue 10.16): the potency of a test preparation relative
// to a standard, from responses at several doses of each. MIT, Copyright (c) 2026 Daniel Brady.
// Written from formulas only: Finney (1978) Statistical Method in Biological Assay, 3rd ed., ch. 4, 5 (parallel line)
// and 7 (slope ratio); European Pharmacopoeia chapter 5.3 for the conventions (residual variance from the treatment
// groups, validity tests); Fieller (1954) for the limits (../nls/nls.mjs fiellerRatio, shared with edRatio).
// Every fit is ordinary least squares by ../lm/lm.mjs; every F test is a difference of residual sums of squares of
// two nested fits over the residual mean square of the group model (one mean per preparation and dose).
//
//   const assay = createAssay({ lm, dist });      // lm: createLm({ la, dist }); dist: { tInv, fSf }
//   assay.parallelLine(prep, dose, response, { standard, level })
//   assay.slopeRatio(prep, dose, response, { standard, level })
//   prep: the preparation of each row (two labels; options.standard names the standard, the other is the test);
//   dose: numbers (parallel line: above 0, the model is in ln dose; slope ratio: above 0, no blanks); response: numbers.
//
// Design assumed: completely randomised, every row one independent unit. Blocks (randomised blocks, Latin squares),
// more than one test preparation, blanks (dose 0) in the slope-ratio assay, and weights are not built.
//
// Both return { status: 'ok', ... } or { status: 'failed', reason }.
// parallelLine: response = a_prep + b ln(dose).
//   anova: rows preparations, regression (common slope), nonParallelism, nonLinearity (df K (D - 2); null row when
//     0 df), treatments, each { df, ss, ms, F, p }; residual { df, ss, ms } from the group model, df N - cells.
//   slope { common, se, standard, test }, interceptDifference (test minus standard), logPotency M = difference / b,
//   potency = exp(M): the dose of standard that gives the response of one unit of dose of test; above 1, the test
//   preparation is the stronger. limits: Fieller on M, then exp; fieller { g, C = 1 / (1 - g) }.
//   When g >= 1 the common slope cannot be told from 0: no limits (limits null, limitsReason).
// slopeRatio: response = c + b_S dose (standard) or c + b_T dose (test), one common intercept.
//   potency = b_T / b_S (above 1: the test preparation is the stronger), Fieller limits; tests slopeDifference,
//   regression, intersection (separate intercepts against the common one), nonLinearity.
// validity { regression, parallelism | intersection, linearity }: each 'passed' | 'failed' | 'not_testable' at
//   alpha 0.05; valid = none failed. A failed check never hides the numbers: they are returned with the flag.
//   Fieller's g >= 1 (the slope the ratio divides by cannot be told from 0) adds validity.slope 'failed' and
//   validityReason: the assay is never valid then, whatever the F tests say (in the slope-ratio assay the regression
//   F is on the common slope and can pass while the standard is flat). A slope that is 0 to rounding (g above 1e12,
//   or a ratio that is not finite) is refused (slopeIsZero): no potency is returned.
import { fiellerRatio } from '../nls/nls.mjs';

const ALPHA = 0.05;
const ZERO_G = 1e12;   // Fieller's g above this: the slope is 0 to rounding (under a millionth of its own uncertainty), the ratio is not a number to show
const EXACT = 1e-18;   // residual SS of the group model at or below this share of the total SS: replicates equal to rounding
const failed = (reason, extra = {}) => ({ status: 'failed', reason, ...extra });
const isNum = v => typeof v === 'number' && Number.isFinite(v);

export function createAssay({ lm, dist }) {
  // -> { reason } or { T: 0/1 per row (1 = test), d, y, names: [standard, test], level, cells, doses: [[...], [...]] }
  function read(prep, dose, response, o) {
    const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
    if (!isList(prep) || !isList(dose) || !isList(response)) return { reason: 'columnsMissing' };
    if (prep.length !== dose.length || dose.length !== response.length) return { reason: 'lengthsDiffer' };
    const P = Array.from(prep), d = Array.from(dose), y = Array.from(response);
    if (P.some(v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v))) || d.some(v => v === null || v === undefined) || y.some(v => v === null || v === undefined)) return { reason: 'missingValues' };
    if (d.some(v => typeof v === 'number' && Number.isNaN(v)) || y.some(v => typeof v === 'number' && Number.isNaN(v))) return { reason: 'missingValues' };
    if (!d.every(isNum) || !y.every(isNum)) return { reason: 'valuesNotNumbers' };
    const level = o && o.level !== undefined && o.level !== null ? o.level : 0.95;
    if (!(typeof level === 'number' && level > 0 && level < 1)) return { reason: 'badLevel' };
    const names = [...new Set(P)];
    if (names.length !== 2) return { reason: 'needsTwoPreparations', preparations: names.length };
    if (!o || o.standard === undefined || o.standard === null) return { reason: 'noStandardNamed' };
    if (!names.includes(o.standard)) return { reason: 'standardNotInData' };
    if (d.some(v => !(v > 0))) return { reason: 'nonPositiveDose' };
    const test = names.find(v => v !== o.standard), T = P.map(v => (v === o.standard ? 0 : 1));
    const doses = [0, 1].map(k => [...new Set(d.filter((_, i) => T[i] === k))].sort((a, b) => a - b));
    if (doses.some(v => v.length < 2)) return { reason: 'fewerThanTwoDosesInAPreparation' };
    const cell = T.map((k, i) => k + '|' + d[i]), cells = new Set(cell).size;
    if (y.length - cells < 1) return { reason: 'noReplicates' };
    return { T, d, y, names: [o.standard, test], level, cell, cells, doses };
  }
  const fit = (terms, cols) => lm.fit({ response: 'y', terms }, cols);
  const row = (ss, df, s2, dfE) => { const ms = ss / df, F = ms / s2; return { df, ss, ms, F, p: dist.fSf(F, df, dfE) }; };
  const check = (r, wantSignificant) => (r === null ? 'not_testable' : (r.p < ALPHA) === wantSignificant ? 'passed' : 'failed');
  // Fieller limits of a / b from an lm fit's unscaled covariance, scaled to the group-model variance s2.
  function limits(f, ia, ib, s2, t) {
    const a = f.coefficients[ia], b = f.coefficients[ib], U = f.unscaledCov;
    const q = fiellerRatio({ a, b, va: s2 * U[ia][ia], vb: s2 * U[ib][ib], cab: s2 * U[ia][ib], t });
    const has = q.lo.state === 'value' && q.hi.state === 'value';
    return { ratio: a / b, g: q.g, C: q.g < 1 ? 1 / (1 - q.g) : null, limits: has ? [Math.min(q.lo.value, q.hi.value), Math.max(q.lo.value, q.hi.value)] : null };
  }

  function parallelLine(prep, dose, response, options = {}) {
    const q = read(prep, dose, response, options); if (q.reason) return failed(q.reason, q.preparations !== undefined ? { preparations: q.preparations } : {});
    const { T, y } = q, x = q.d.map(Math.log), N = y.length, cols = { y, T, x, xT: x.map((v, i) => v * T[i]), xS: x.map((v, i) => v * (1 - T[i])), cell: q.cell };
    let f0, f1, f2, f3, fG, fSep;
    try { f0 = fit([], cols); f1 = fit(['T'], cols); f2 = fit(['T', 'x'], cols); f3 = fit(['T', 'x', 'xT'], cols); fSep = fit(['T', 'xS', 'xT'], cols); fG = fit(['cell'], cols); }
    catch (e) { return failed('modelNotFitted'); }
    if ([f2, f3, fG].some(f => f.aliased.length)) return failed('modelNotFitted');
    const dfE = fG.dfResidual, s2 = fG.rss / dfE;
    if (!(fG.rss > EXACT * f0.rss)) return failed('noResidualVariance');   // every replicate equal (to rounding): no error to test or set limits against
    const dfNL = f3.dfResidual - dfE;
    const anova = { preparations: row(f0.rss - f1.rss, 1, s2, dfE), regression: row(f1.rss - f2.rss, 1, s2, dfE), nonParallelism: row(f2.rss - f3.rss, 1, s2, dfE),
      nonLinearity: dfNL > 0 ? row(Math.max(0, f3.rss - fG.rss), dfNL, s2, dfE) : null, treatments: row(f0.rss - fG.rss, q.cells - 1, s2, dfE) };
    const iT = f2.names.indexOf('T'), ix = f2.names.indexOf('x'), t = dist.tInv(1 - (1 - q.level) / 2, dfE);
    const L = limits(f2, iT, ix, s2, t), b = f2.coefficients[ix];
    if (!(L.g <= ZERO_G) || !Number.isFinite(L.ratio)) return failed('slopeIsZero');
    const validity = { regression: check(anova.regression, true), parallelism: check(anova.nonParallelism, false), linearity: check(anova.nonLinearity, false), ...(L.limits ? {} : { slope: 'failed' }) };
    const warnings = [];
    if (validity.regression === 'failed') warnings.push('regression_not_significant');
    if (validity.parallelism === 'failed') warnings.push('non_parallelism_significant');
    if (validity.linearity === 'failed') warnings.push('non_linearity_significant');
    if (validity.linearity === 'not_testable') warnings.push('linearity_not_testable_2_doses');
    if (!L.limits) warnings.push('slope_not_distinguishable_from_zero_no_limits');
    return { status: 'ok', n: N, level: q.level, standard: q.names[0], test: q.names[1], doses: { standard: q.doses[0], test: q.doses[1] }, scale: 'natural_log_of_dose',
      anova, residual: { df: dfE, ss: fG.rss, ms: s2, from: 'group_model_one_mean_per_preparation_and_dose' },
      slope: { common: b, se: Math.sqrt(s2 * f2.unscaledCov[ix][ix]), standard: fSep.coefficients[fSep.names.indexOf('xS')], test: fSep.coefficients[fSep.names.indexOf('xT')] },
      interceptDifference: f2.coefficients[iT], logPotency: L.ratio, logLimits: L.limits,
      potency: Math.exp(L.ratio), limits: L.limits ? L.limits.map(Math.exp) : null, ...(L.limits ? {} : { limitsReason: 'slope_not_distinguishable_from_zero' }),
      fieller: { g: L.g, C: L.C, t, df: dfE },
      direction: { ratio: 'dose_of_standard_per_dose_of_test_for_equal_response', above1: 'test_preparation_stronger' },
      validity, valid: !Object.values(validity).includes('failed'), ...(L.limits ? {} : { validityReason: 'slope_not_distinguishable_from_zero' }), alpha: ALPHA, warnings };
  }

  function slopeRatio(prep, dose, response, options = {}) {
    const q = read(prep, dose, response, options); if (q.reason) return failed(q.reason, q.preparations !== undefined ? { preparations: q.preparations } : {});
    const { T, y, d } = q, N = y.length, cols = { y, T, d, dS: d.map((v, i) => v * (1 - T[i])), dT: d.map((v, i) => v * T[i]), cell: q.cell };
    let f0, fC, fA, fSep, fG;
    try { f0 = fit([], cols); fC = fit(['d'], cols); fA = fit(['dS', 'dT'], cols); fSep = fit(['T', 'dS', 'dT'], cols); fG = fit(['cell'], cols); }
    catch (e) { return failed('modelNotFitted'); }
    if ([fA, fSep, fG].some(f => f.aliased.length)) return failed('modelNotFitted');
    const dfE = fG.dfResidual, s2 = fG.rss / dfE;
    if (!(fG.rss > EXACT * f0.rss)) return failed('noResidualVariance');   // every replicate equal (to rounding): no error to test or set limits against
    const dfNL = fSep.dfResidual - dfE;
    const tests = { slopeDifference: row(fC.rss - fA.rss, 1, s2, dfE), regression: row(f0.rss - fC.rss, 1, s2, dfE), intersection: row(Math.max(0, fA.rss - fSep.rss), 1, s2, dfE),
      nonLinearity: dfNL > 0 ? row(Math.max(0, fSep.rss - fG.rss), dfNL, s2, dfE) : null };
    const iS = fA.names.indexOf('dS'), iT = fA.names.indexOf('dT'), t = dist.tInv(1 - (1 - q.level) / 2, dfE);
    const L = limits(fA, iT, iS, s2, t);
    if (!(L.g <= ZERO_G) || !Number.isFinite(L.ratio)) return failed('slopeIsZero');
    const validity = { regression: check(tests.regression, true), intersection: check(tests.intersection, false), linearity: check(tests.nonLinearity, false), ...(L.limits ? {} : { slope: 'failed' }) };
    const warnings = [];
    if (validity.regression === 'failed') warnings.push('regression_not_significant');
    if (validity.intersection === 'failed') warnings.push('lines_do_not_meet_at_dose_0');
    if (validity.linearity === 'failed') warnings.push('non_linearity_significant');
    if (validity.linearity === 'not_testable') warnings.push('linearity_not_testable_2_doses');
    if (!L.limits) warnings.push('slope_not_distinguishable_from_zero_no_limits');
    return { status: 'ok', n: N, level: q.level, standard: q.names[0], test: q.names[1], doses: { standard: q.doses[0], test: q.doses[1] }, scale: 'dose',
      tests, residual: { df: dfE, ss: fG.rss, ms: s2, from: 'group_model_one_mean_per_preparation_and_dose' },
      intercept: fA.coefficients[0], slope: { standard: fA.coefficients[iS], test: fA.coefficients[iT], seStandard: Math.sqrt(s2 * fA.unscaledCov[iS][iS]), seTest: Math.sqrt(s2 * fA.unscaledCov[iT][iT]) },
      rss: { commonIntercept: fA.rss, separateIntercepts: fSep.rss, groups: fG.rss },
      potency: L.ratio, limits: L.limits, ...(L.limits ? {} : { limitsReason: 'slope_not_distinguishable_from_zero' }),
      fieller: { g: L.g, C: L.C, t, df: dfE },
      direction: { ratio: 'slope_of_test_over_slope_of_standard', above1: 'test_preparation_stronger' },
      validity, valid: !Object.values(validity).includes('failed'), ...(L.limits ? {} : { validityReason: 'slope_not_distinguishable_from_zero' }), alpha: ALPHA, warnings };
  }

  return { parallelLine, slopeRatio };
}
