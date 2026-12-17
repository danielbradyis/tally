// Batch 4, group 6 (24 Nov 2026): values below a detection limit. Kaplan-Meier (flipped) against R NADA 1.6.1.2 cenfit and
// EnvStats 3.1.0 enparCensored, robust ROS against NADA cenros (refs-batch4.json cases 1.16.*; the EnvStats rROS route
// is not a target: REFS-NOTES could not reconstruct it). Run: node --test engine/results/test/nondetects.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, kmLeft, kmRestrictedMean, helselCohn } from '../nondetects.mjs';

const N = await load();
const CASES = JSON.parse(readFileSync(new URL('./refs-batch4.json', import.meta.url), 'utf8')).cases.filter(c => c.fn === 'belowDetectionLimit'), REF = new Map(CASES.map(c => [c.id, c]));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const T = { rel: 1e-9, abs: 1e-12 };
const list = v => (Array.isArray(v) ? v : [v]);
const sound = (r, what) => {
  const scan = (v, path) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}${path} = ${v}`); else if (v && typeof v === 'object') for (const k of Object.keys(v)) scan(v[k], path + '.' + k); };
  scan(r, ''); assert.deepEqual(JSON.parse(JSON.stringify(r)), r, what + ': JSON round trip');
};
const run = c => N.nondetects({ values: c.args.x, below: c.args.censored });
const CENS = CASES.filter(c => c.expect.nCensored > 0);

for (const c of CENS) test(c.id + ': Kaplan-Meier steps, mean, SE, both SDs, restricted mean and quantiles as NADA cenfit and EnvStats enparCensored', () => {
  const e = c.expect.km, k = kmLeft(c.args.x, c.args.censored);
  assert.deepEqual(k.values, e.steps.value); assert.deepEqual(k.atRisk, e.steps.riskSet); assert.deepEqual(k.detected, e.steps.detected);
  k.mass.forEach((v, j) => near(v, e.steps.mass[j], c.tol, 'mass ' + j)); k.massBelow.forEach((v, j) => near(v, e.steps.massBelow[j], c.tol, 'mass below ' + j));
  near(k.leftoverMass, e.leftoverMass, c.tol, 'leftover'); assert.equal(k.smallestDetected, e.efronPlacesLeftoverAt);
  near(k.mean, e.mean, c.tol, 'mean'); near(k.se, e.se, c.tol, 'se'); near(k.seUncorrected, e.seUncorrected, c.tol, 'se uncorrected');
  near(k.sdNada, e.sdNada, c.tol, 'NADA sd'); near(k.sdOfDistribution, e.sdEnvStatsDefault, c.tol, 'EnvStats default sd'); near(kmRestrictedMean(c.args.x, c.args.censored), e.meanRestricted, c.tol, 'EnvStats restricted mean');
  e.probs.forEach((p, i) => { const q = k.quantile(p); assert.equal(q.value, e.quantilesOwn[i], 'quantile ' + p); if (q.value === null) { assert.equal(q.reason, 'below_detection_limit'); assert.ok(Number.isFinite(q.belowLimit)); } });
  // NADA agrees except at the top end, where it gives NA and the rule gives the largest detected value (tool_differences)
  e.probs.forEach((p, i) => { if (e.quantilesNada[i] !== null) assert.equal(k.quantile(p).value, e.quantilesNada[i]); });
  // the masses and the leftover add to 1
  near(k.mass.reduce((s, v) => s + v, 0) + k.leftoverMass, 1, T, 'total mass');
});

for (const c of CENS.filter(c => c.expect.pctCensored <= 50)) test(c.id + ': the result: Kaplan-Meier with the named conventions, robust ROS as NADA cenros', () => {
  const e = c.expect, r = run(c);
  assert.equal(r.ok, true, r.reason); assert.equal(r.n, e.n); assert.equal(r.below, e.nCensored); assert.equal(r.detected, e.n - e.nCensored); near(r.percentBelow, e.pctCensored, c.tol, 'percent'); assert.deepEqual(r.limits, list(e.limits));
  assert.equal(r.km.meanConvention, 'leftover_mass_at_smallest_detected_value_as_nada_cenfit_and_envstats_enparcensored_default'); assert.equal(r.km.sdConvention, 'sqrt_n_times_se_of_mean_as_nada_cenfit');
  near(r.km.mean, e.km.mean, c.tol, 'KM mean'); near(r.km.se, e.km.se, c.tol, 'KM se'); near(r.km.sd, e.km.sdNada, c.tol, 'KM sd (NADA)'); near(r.km.sdOfDistribution, e.km.sdEnvStatsDefault, c.tol, 'KM sd (EnvStats default)');
  near(r.km.meanRestricted, e.km.meanRestricted, c.tol, 'restricted mean'); near(r.km.leftoverMass, e.km.leftoverMass, c.tol, 'leftover'); assert.equal(r.km.leftoverPlacedAt, e.km.efronPlacesLeftoverAt);
  for (const k of ['median', 'q25', 'q75']) assert.equal(r.km[k].value, e.km[k], 'KM ' + k);
  assert.equal(r.ros.method, 'robust_ros_helsel_cohn_plotting_positions_as_nada_cenros');
  for (const k of ['mean', 'sd', 'median', 'q25', 'q75', 'intercept', 'slope']) near(r.ros[k], e.ros[k], c.tol, 'ROS ' + k);
  near(r.ros.mean, e.ros.nada.mean, c.tol, 'cenros mean'); near(r.ros.sd, e.ros.nada.sd, c.tol, 'cenros sd'); near(r.ros.median, e.ros.nada.median, c.tol, 'cenros median');
  const imp = list(e.ros.imputed), ppD = list(e.ros.ppDetected), ppC = list(e.ros.ppCensored);
  assert.equal(r.ros.imputed.length, imp.length); r.ros.imputed.forEach((v, i) => near(v, imp[i], c.tol, 'imputed ' + i));
  r.ros.ppDetected.forEach((v, i) => near(v, ppD[i], c.tol, 'pp detected ' + i)); r.ros.ppBelow.forEach((v, i) => near(v, ppC[i], c.tol, 'pp below ' + i));
  // not the EnvStats rROS route (other plotting positions): it gives another mean
  assert.ok(Math.abs(r.ros.mean - e.envstatsElnormAltCensoredRROS.mean) > 1e-4);
  assert.ok(r.notes.includes('substitution_not_offered')); sound(r, c.id);
});

test('1.16.nd70.n20: more than half below the limit: no mean, SE or SD, no ROS, each with the reason; detection frequency and the quantiles that exist are given', () => {
  const c = REF.get('1.16.nd70.n20'), e = c.expect, r = run(c);
  assert.equal(r.ok, true); assert.equal(r.km.mean, null); assert.equal(r.km.se, null); assert.equal(r.km.sd, null); assert.equal(r.km.sdOfDistribution, null); assert.equal(r.km.meanRestricted, null);
  assert.equal(r.km.meanReason, 'more_than_half_below_limit'); assert.equal(r.ros, null); assert.equal(r.rosReason, 'more_than_half_below_limit'); assert.ok(r.warnings.includes('more_than_half_below_limit_no_mean_or_sd'));
  near(r.detectionFrequency, 0.3, T, 'detection frequency'); near(r.percentBelow, e.pctCensored, T, 'percent'); assert.equal(r.km.q75.value, e.km.q75);
  for (const k of ['median', 'q25']) { assert.equal(e.km[k], null); assert.deepEqual(r.km[k], { value: null, belowLimit: e.limits, reason: 'below_detection_limit' }); }
  sound(r, 'nd70');
  // exactly half below: still summarised; one more below: not
  const x = [5, 6, 7, 8, 1, 1, 1, 1], half = N.nondetects({ values: x, below: [false, false, false, false, true, true, true, true] });
  assert.ok(Number.isFinite(half.km.mean)); assert.equal(N.nondetects({ values: [...x, 1], below: [false, false, false, false, true, true, true, true, true] }).km.mean, null);
});

test('1.16.alldetected.n12: with nothing below a limit every number is the ordinary statistic (NADA gives median 2.625 there: not copied)', () => {
  const c = REF.get('1.16.alldetected.n12'), e = c.expect, r = run(c), x = c.args.x, s = [...x].sort((a, b) => a - b), m = x.reduce((t, v) => t + v, 0) / x.length;
  assert.equal(r.ok, true); assert.equal(r.below, 0); assert.equal(r.detectionFrequency, 1); assert.deepEqual(r.limits, []);
  assert.equal(r.km.mean, m); assert.equal(r.ros.mean, m); assert.equal(r.km.median.value, (s[5] + s[6]) / 2); assert.equal(r.ros.median, (s[5] + s[6]) / 2); assert.equal(r.km.sd, r.ros.sd);
  near(r.km.mean, e.km.mean, c.tol, 'mean'); near(r.km.sd, e.km.sd, c.tol, 'sd'); near(r.km.se, e.km.se, c.tol, 'se'); near(r.km.median.value, e.km.median, c.tol, 'median'); near(r.km.q25.value, e.km.q25, c.tol, 'q25'); near(r.km.q75.value, e.km.q75, c.tol, 'q75');
  near(r.ros.mean, e.ros.mean, c.tol, 'ROS mean'); near(r.ros.sd, e.ros.sd, c.tol, 'ROS sd'); near(r.ros.median, e.ros.median, c.tol, 'ROS median');
  assert.notEqual(r.km.median.value, e.packages.nadaCenfit.median); assert.equal(r.km.leftoverMass, 0); sound(r, 'all detected');
  // the Kaplan-Meier formulas themselves reduce to the ordinary mean and SD when nothing is below a limit
  const k = kmLeft(x, x.map(() => false)); near(k.mean, e.km.mean, T, 'formula mean'); near(k.sdNada, e.km.sd, T, 'formula sd'); near(k.se, e.km.se, T, 'formula se');
  const h = helselCohn(x, x.map(() => false)); h.ppDetected.forEach((p, i) => near(p, (i + 1) / (x.length + 1), T, 'Weibull positions'));
});

for (const c of CENS) test(c.id + ': substitution is not offered; this only records how far its three arbitrary choices lie from Kaplan-Meier and ROS', () => {
  const sub = c.expect.substitution_for_contrast_only, r = run(c), k = kmLeft(c.args.x, c.args.censored);
  for (const key of Object.keys(r)) assert.ok(!/substitut/i.test(key)); assert.equal(JSON.stringify(r).includes('halfLimit'), false);
  // the answer moves with the arbitrary substitute: zero < half the limit < the limit
  assert.ok(sub.zero.mean < sub.halfLimit.mean && sub.halfLimit.mean < sub.atLimit.mean); assert.ok(sub.zero.sd > sub.atLimit.sd);
  const spread = sub.atLimit.mean - sub.zero.mean; assert.ok(spread / k.mean > 0.01, 'the substitutes differ by more than 1% of the mean');
  // Kaplan-Meier lies above the zero substitute; ROS imputes inside 0 to the limit, so it lies between the zero and at-limit substitutes
  assert.ok(k.mean > sub.zero.mean);
  if (r.ros && r.ros.imputedAboveItsLimit === 0) assert.ok(r.ros.mean > sub.zero.mean && r.ros.mean < sub.atLimit.mean);
  if (r.ros) assert.ok(Math.abs(r.ros.mean - sub.halfLimit.mean) > 1e-6 && Math.abs(r.km.mean - sub.halfLimit.mean) > 1e-6, 'half-limit substitution is neither answer');
});

test('rules that always hold: row order; a factor on every value; lowering a limit that lies below every detected value', () => {
  for (const c of CENS.filter(c => c.expect.pctCensored <= 50)) {
    const { x, censored: b } = c.args, r = run(c), idx = x.map((_, i) => (i * 7 + 3) % x.length);
    assert.equal(new Set(idx).size, x.length);
    const o = N.nondetects({ values: idx.map(i => x[i]), below: idx.map(i => b[i]) }), s = N.nondetects({ values: x.map(v => 1000 * v), below: b });
    for (const k of ['mean', 'se', 'sd', 'sdOfDistribution', 'meanRestricted']) { near(o.km[k], r.km[k], T, 'order KM ' + k); near(s.km[k], 1000 * r.km[k], T, 'units KM ' + k); }
    for (const k of ['mean', 'sd', 'median', 'q25', 'q75']) { near(o.ros[k], r.ros[k], T, 'order ROS ' + k); near(s.ros[k], 1000 * r.ros[k], T, 'units ROS ' + k); }
    for (const k of ['median', 'q25', 'q75']) { assert.equal(o.km[k].value, r.km[k].value); if (r.km[k].value !== null) near(s.km[k].value, 1000 * r.km[k].value, T, 'units KM ' + k); }
    // Kaplan-Meier also moves with a shift (ROS, on logs, does not)
    const sh = N.nondetects({ values: x.map(v => v + 50), below: b }); near(sh.km.mean, r.km.mean + 50, T, 'shift mean'); near(sh.km.sd, r.km.sd, T, 'shift sd');
  }
  // the smallest limit lies below every detected value in these two cases: lowering it changes neither Kaplan-Meier (main
  // conventions) nor ROS (only the order of limits and values enters). The restricted mean does use the limit's value.
  for (const id of ['1.16.nd20.n24', '1.16.nd1.n6', '1.16.nd45.two.n30']) {
    const c = REF.get(id), { x, censored: b } = c.args, lmin = Math.min(...x.filter((_, i) => b[i])), dmin = Math.min(...x.filter((_, i) => !b[i]));
    assert.ok(lmin < dmin);
    const r = run(c), low = N.nondetects({ values: x.map((v, i) => (b[i] && v === lmin ? lmin / 10 : v)), below: b });
    for (const k of ['mean', 'se', 'sd', 'sdOfDistribution', 'leftoverMass']) near(low.km[k], r.km[k], T, id + ' KM ' + k);
    for (const k of ['median', 'q25', 'q75']) assert.equal(low.km[k].value, r.km[k].value);
    for (const k of ['mean', 'sd', 'median', 'q25', 'q75']) near(low.ros[k], r.ros[k], T, id + ' ROS ' + k);
    assert.notEqual(low.km.meanRestricted, r.km.meanRestricted);
  }
  // a limit below every value with nothing recorded below it plays no part: the flags alone decide
  const plain = [3.2, 4.1, 5.5, 6.0, 7.7, 8.1, 9.4, 12.5];
  const p1 = N.nondetects({ values: plain, below: plain.map(() => false) }), p2 = N.nondetects({ values: [...plain].reverse(), below: plain.map(() => false) });
  for (const k of ['mean', 'sd', 'se']) near(p2.km[k], p1.km[k], T, 'all detected, order ' + k);   // to rounding: the sum runs in another order
  for (const k of ['median', 'q25', 'q75']) assert.equal(p2.km[k].value, p1.km[k].value);
});

test('units: holders are refused with the reason (a holder mean is not defined when some of its values are below a limit)', () => {
  // larvae inside cages, some readings below the limit
  const values = [0.5, 1.2, 1.4, 0.5, 0.5, 2.2, 3.1, 2.8, 0.5, 1.9, 2.4, 2.0], below = values.map(v => v === 0.5), holders = ['c1', 'c1', 'c1', 'c2', 'c2', 'c2', 'c3', 'c3', 'c3', 'c4', 'c4', 'c4'];
  const r = N.nondetects({ values, below, holders });
  assert.equal(r.ok, false); assert.equal(r.reason, 'holders_not_supported'); assert.equal(r.km, undefined); assert.equal(r.n, 12);
  assert.equal(N.nondetects({ values, below }).n, 12);
});

test('refusals: a reason, never a number', () => {
  const v = [1, 2, 3, 4, 5], b = [true, false, false, false, false], Rz = input => { const r = N.nondetects(input); assert.equal(r.ok, false); return r.reason; };
  assert.equal(Rz(null), 'values_missing'); assert.equal(Rz('x'), 'values_missing'); assert.equal(Rz({}), 'values_missing'); assert.equal(Rz(v), 'flags_missing'); assert.equal(Rz({ values: v }), 'flags_missing');
  assert.equal(Rz({ values: v, below: b.slice(1) }), 'lengths_differ'); assert.equal(Rz({ values: [1, 2, null, 4, 5], below: b }), 'missing_values'); assert.equal(Rz({ values: [1, 2, NaN, 4, 5], below: b }), 'missing_values');
  assert.equal(Rz({ values: v, below: [true, false, null, false, false] }), 'missing_values'); assert.equal(Rz({ values: [1, 2, '3', 4, 5], below: b }), 'values_not_numbers'); assert.equal(Rz({ values: [1, 2, Infinity, 4, 5], below: b }), 'values_not_numbers');
  assert.equal(Rz({ values: [1, 2, 1e80, 4, 5], below: b }), 'values_too_large'); assert.equal(Rz({ values: v, below: [1, 0, 0, 0, 0] }), 'flags_not_true_false'); assert.equal(Rz({ values: v, below: ['<', '', '', '', ''] }), 'flags_not_true_false');
  assert.equal(Rz({ values: [], below: [] }), 'no_values');
  const few = N.nondetects({ values: [1, 1, 1, 4, 5], below: [true, true, true, false, false] });
  assert.equal(few.reason, 'fewer_than_3_detected'); assert.equal(few.detected, 2); assert.equal(few.km, undefined); near(few.detectionFrequency, 0.4, T, 'detection frequency still given');
  assert.equal(Rz({ values: [1, 1, 1], below: [true, true, true] }), 'fewer_than_3_detected');
});

test('awkward inputs: every number finite; a missing number is null with a reason; a quantile is a value or a flagged bound', () => {
  const sets = [
    [[1, 2, 3, 4, 5, 6], [true, false, false, false, false, false]], [[2, 2, 2, 2, 2, 2], [true, true, false, false, false, false]], [[5, 5, 5, 5, 1, 1], [false, false, false, false, true, true]],
    [[1, 2, 3, 10, 10, 10], [false, false, false, true, true, true]], [[10, 1, 2, 3, 4, 5, 6, 7], [true, false, false, false, false, false, false, false]], [[0, 1, 2, 3, 0.5, 0.5], [false, false, false, false, true, true]],
    [[-3, -1, 2, 4, -2, -2], [false, false, false, false, true, true]], [[1e-300, 2e-300, 3e-300, 1e-300, 5e-300], [true, false, false, false, false]], [[1e70, 2e70, 3e70, 1e69, 5e70], [false, false, false, true, false]],
    [[1, 1, 1, 1, 1, 1, 1, 1], [true, false, true, false, true, false, false, false]], [[3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5], [false, true, false, true, false, false, true, false, true, false, false]],
    [[0.2, 0.2, 0.5, 0.5, 1, 1, 0.3, 0.7, 2, 3], [true, true, true, true, true, false, false, false, false, false]], [[4, 4, 4, 9], [false, false, false, true]]];
  for (const [values, below] of sets) {
    const r = N.nondetects({ values, below }), what = JSON.stringify(values);
    sound(r, what);
    if (!r.ok) { assert.equal(typeof r.reason, 'string', what); continue; }
    for (const k of ['median', 'q25', 'q75']) { const q = r.km[k]; if (q.value === null) { assert.equal(q.reason, 'below_detection_limit', what); assert.ok(Number.isFinite(q.belowLimit), what); assert.ok(below.some((f, i) => f && values[i] === q.belowLimit), what + ': the bound is one of the limits'); } else assert.ok(values.includes(q.value) || r.below === 0, what); }
    if (r.km.mean === null) assert.equal(typeof r.km.meanReason, 'string', what); else assert.ok(r.km.mean >= Math.min(...values) && r.km.mean <= Math.max(...values), what);
    if (r.km.mean !== null && r.km.se === null) assert.equal(typeof r.km.seReason, 'string', what);
    if (r.km.se !== null) assert.ok(r.km.se > 0 && r.km.sd > 0, what);
    if (r.ros === null) assert.equal(typeof r.rosReason, 'string', what); else assert.ok(r.ros.sd >= 0 && r.ros.q25 <= r.ros.median && r.ros.median <= r.ros.q75, what);
    assert.ok(r.km.leftoverMass >= 0 && r.km.leftoverMass <= 1, what); assert.equal(r.warnings.includes('fewer_than_8_values'), values.length < 8, what);
  }
});

// Review fix 1 (24 Nov 2026): a non-detect whose limit lies above the largest detected value carries no information for
// the regression on order statistics; NADA cenros drops such values (the expected numbers below are NADA's, from the review).
test('ROS drops a non-detect whose limit is above the largest detected value (as NADA cenros), with a count and a warning; Kaplan-Meier unchanged', () => {
  const a = N.nondetects({ values: [1, 2, 3, 4, 5, 6, 7, 20], below: [false, false, false, false, false, false, false, true] });
  assert.equal(a.ok, true, a.reason);
  near(a.ros.mean, 4, { rel: 1e-9, abs: 0 }, 'mean'); near(a.ros.sd, 2.1602469, { rel: 1e-7, abs: 0 }, 'SD'); near(a.ros.median, 4, { rel: 1e-9, abs: 0 }, 'median');
  assert.equal(a.ros.droppedAboveLargestDetected, 1); assert.equal(a.ros.nUsed, 7); assert.deepEqual(a.ros.imputed, []); assert.ok(a.warnings.includes('ros_dropped_nondetects_above_largest_detected'));
  const b = N.nondetects({ values: [5, 5, 5, 1, 2, 3, 4], below: [true, true, true, false, false, false, false] });
  assert.equal(b.ok, true, b.reason);
  near(b.ros.sd, 1.291, { rel: 0, abs: 5e-4 }, 'SD'); near(b.ros.sd, Math.sqrt(5 / 3), { rel: 1e-9, abs: 0 }, 'SD of 1, 2, 3, 4'); near(b.ros.mean, 2.5, { rel: 1e-9, abs: 0 }, 'mean');
  assert.equal(b.ros.droppedAboveLargestDetected, 3); assert.equal(b.ros.nUsed, 4); assert.ok(b.warnings.includes('ros_dropped_nondetects_above_largest_detected'));
  // Kaplan-Meier keeps every value: its steps still count the high non-detects in the risk sets
  assert.deepEqual(a.km.steps.atRisk, kmLeft([1, 2, 3, 4, 5, 6, 7, 20], [false, false, false, false, false, false, false, true]).atRisk); assert.equal(a.n, 8); assert.equal(a.below, 1);
  // nothing dropped in the reference cases: the count is 0 and no warning
  for (const c of CENS.filter(c => c.expect.pctCensored <= 50)) { const r = run(c); assert.equal(r.ros.droppedAboveLargestDetected, 0); assert.equal(r.ros.nUsed, r.n); assert.ok(!r.warnings.includes('ros_dropped_nondetects_above_largest_detected')); }
  sound(a, 'dropped'); sound(b, 'dropped');
});

// Review fix 3 (24 Nov 2026): the summaries must not take time quadratic in n.
test('speed: 100,000 values with one limit are summarised in under 2 seconds, with sound numbers', () => {
  const n = 100000, values = [], below = [];
  let s = 12345;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return (s + 0.5) / 2147483648; };
  for (let i = 0; i < n; i++) { const v = Math.exp(1 + 0.8 * Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd())); if (v < 1.4) { values.push(1.4); below.push(true); } else { values.push(v); below.push(false); } }
  const t0 = performance.now(), r = N.nondetects({ values, below }), ms = performance.now() - t0;
  assert.equal(r.ok, true, r.reason); assert.ok(ms < 2000, `took ${Math.round(ms)} ms`);
  near(r.km.steps.mass.reduce((t, v) => t + v, 0) + r.km.leftoverMass, 1, T, 'total mass'); near(r.km.leftoverMass, r.below / n, T, 'one limit below every detected value: leftover = share below');
  // lognormal(1, 0.8): the median is e, the mean exp(1.32); loose bands, only to catch a wrong count
  assert.ok(Math.abs(r.km.median.value - Math.E) < 0.05, 'median ' + r.km.median.value); assert.ok(Math.abs(r.ros.mean - Math.exp(1.32)) < 0.08, 'ROS mean ' + r.ros.mean); assert.ok(r.km.mean > r.ros.mean);
});
