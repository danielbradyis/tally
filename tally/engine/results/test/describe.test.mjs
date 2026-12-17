// Batch 4, group 1 (24 Nov 2026): harmonic, weighted, trimmed and winsorised means and the MAD against R 4.3.3
// (psych, WRS2, stats; refs-batch4.json, copied from tally/docs/jobs/batch4/refs-batch4.json, cases 1.1.* and 1.5.trim.*,
// 1.5.mad.*), rules that always hold, units (holders) and every refusal. Run: node --test engine/results/test/describe.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../describe.mjs';

const D = await load();
const CASES = JSON.parse(readFileSync(new URL('./refs-batch4.json', import.meta.url), 'utf8')).cases, REF = new Map(CASES.map(c => [c.id, c]));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const T = { rel: 1e-9, abs: 1e-12 };
// every number finite, and JSON.stringify loses nothing
const sound = (r, what) => {
  const scan = (v, path) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}${path} = ${v}`); else if (v && typeof v === 'object') for (const k of Object.keys(v)) scan(v[k], path + '.' + k); };
  scan(r, ''); assert.deepEqual(JSON.parse(JSON.stringify(r)), r, what + ': JSON round trip');
};
const bracket = (ci, est, what) => assert.ok(Array.isArray(ci) && ci.length === 2 && ci[0] < ci[1] && ci[0] < est && est < ci[1], `${what}: ${JSON.stringify(ci)} around ${est}`);

for (const c of CASES.filter(c => c.fn === 'harmonicMean' && !c.expect.anyZero && !c.expect.anyNegative)) test(c.id + ': harmonic mean as psych::harmonic.mean', () => {
  const r = D.harmonicMean(c.args.x);
  assert.equal(r.ok, true); assert.equal(r.n, c.expect.n); near(r.harmonicMean, c.expect.harmonicMean, c.tol, 'harmonic mean'); near(r.harmonicMean, c.expect.psychHarmonicMean, c.tol, 'psych'); sound(r, c.id);
});
test('harmonic mean with a zero or a negative value is refused (psych returns 0 and a meaningless number there)', () => {
  const z = D.harmonicMean(REF.get('1.1.harmonic.zero').args.x), m = D.harmonicMean(REF.get('1.1.harmonic.negative').args.x);
  assert.equal(z.ok, false); assert.equal(z.reason, 'not_positive'); assert.ok(z.zeros >= 1); assert.equal(z.harmonicMean, undefined);
  assert.equal(m.ok, false); assert.equal(m.reason, 'not_positive'); assert.ok(m.negatives >= 1); assert.equal(m.harmonicMean, undefined);
});

for (const c of CASES.filter(c => c.fn === 'weightedMean')) test(c.id + ': weighted mean as R weighted.mean; whole-number weights give the SD of the repeated values', () => {
  const e = c.expect, r = D.weightedMean({ values: c.args.x, weights: c.args.w });
  assert.equal(r.ok, true, r.reason); near(r.weightedMean, e.weightedMean, c.tol, 'weighted mean'); near(r.sumWeights, e.sumWeights, c.tol, 'sum of weights'); assert.equal(r.n, e.n);
  if (e.expandedSD !== null && e.expandedSD !== undefined) near(r.frequencySD, e.expandedSD, c.tol, 'SD of repeated values');
  // the same as the plain mean of the values repeated by their weights
  if (c.args.w.every(Number.isInteger)) { const rep = c.args.x.flatMap((v, i) => Array(c.args.w[i]).fill(v)); near(r.weightedMean, rep.reduce((s, v) => s + v, 0) / rep.length, T, 'mean of repeats'); }
  sound(r, c.id);
});
test('weighted mean: a zero weight drops its value; equal weights give the mean; weights times a factor change nothing', () => {
  const c = REF.get('1.1.weighted.zeroweight'), keep = c.args.w.map((w, i) => (w > 0 ? i : -1)).filter(i => i >= 0);
  const all = D.weightedMean({ values: c.args.x, weights: c.args.w }), sub = D.weightedMean({ values: keep.map(i => c.args.x[i]), weights: keep.map(i => c.args.w[i]) });
  near(all.weightedMean, sub.weightedMean, T, 'zero weight dropped'); assert.equal(all.nUsed, keep.length);
  const x = REF.get('1.1.weighted.n10').args.x, w = REF.get('1.1.weighted.n10').args.w;
  near(D.weightedMean({ values: x, weights: x.map(() => 2.5) }).weightedMean, x.reduce((s, v) => s + v, 0) / x.length, T, 'equal weights');
  near(D.weightedMean({ values: x, weights: w.map(v => v * 0.37) }).weightedMean, D.weightedMean({ values: x, weights: w }).weightedMean, T, 'weights scaled');
  const frac = D.weightedMean({ values: x, weights: w.map(v => v * 0.37) });
  assert.equal(frac.frequencySD, null); assert.equal(frac.frequencySDReason, 'weights_are_not_whole_numbers'); sound(frac, 'fractional weights');
});
test('weighted mean refusals', () => {
  const W = (values, weights, extra = {}) => D.weightedMean({ values, weights, ...extra }).reason;
  assert.equal(D.weightedMean([1, 2, 3]).reason, 'weights_missing'); assert.equal(D.weightedMean(null).reason, 'values_missing');
  assert.equal(W([1, 2, 3], undefined), 'weights_missing'); assert.equal(W([1, 2, 3], [1, 2]), 'lengths_differ'); assert.equal(W([1, 2, 3], [1, -1, 2]), 'negative_weight');
  assert.equal(W([1, 2, 3], [0, 0, 0]), 'weights_sum_to_zero'); assert.equal(W([1, 2, 3], [1, NaN, 1]), 'missing_values'); assert.equal(W([1, 2, 3], [1, Infinity, 1]), 'weights_not_numbers');
  assert.equal(W([1, 2, 3], [1, '2', 1]), 'weights_not_numbers'); assert.equal(W([1, 2, 3], [1, 1, 1], { holders: ['a', 'a', 'b'] }), 'holders_not_supported');
});

for (const c of CASES.filter(c => c.fn === 'trimmedWinsorised')) for (const key of ['at10', 'at20']) test(`${c.id} ${key}: trimmed mean (R), Tukey-McLaughlin SE and interval (WRS2::trimse), winsorised mean and SD (WRS2)`, () => {
  const e = c.expect[key], r = D.trimmedMean(c.args.x, { trim: e.trim, level: c.args.conf });
  assert.equal(r.ok, true, r.reason); assert.equal(r.n, c.expect.n); assert.equal(r.g, e.g); assert.equal(r.trimRule, 'g_is_floor_of_n_times_trim_per_tail');
  near(r.trimmedMean, e.trimmedMean, c.tol, 'trimmed mean');
  near(r.winsorised.mean, e.winsorisedMean, c.tol, 'winsorised mean'); near(r.winsorised.mean, e.wrs2WinMean, c.tol, 'WRS2 winmean');
  near(r.winsorised.variance, e.winsorisedVariance, c.tol, 'winsorised variance'); near(r.winsorised.sd, e.wrs2WinSD, c.tol, 'WRS2 winsorised SD');
  assert.match(r.winsorised.convention, /^order_statistics/);
  assert.equal(r.seMethod, 'tukey_mclaughlin_1963_nominal_trim_as_wrs2_trimse');
  near(r.se, e.seTukeyMcLaughlin, c.tol, 'SE'); assert.equal(r.df, e.df); near(r.ci[0], e.ciLower, c.tol, 'lower'); near(r.ci[1], e.ciUpper, c.tol, 'upper');
  near(r.seOther.gOverN.se, e.seWithGOverN, c.tol, 'SE g/n'); near(r.seOther.gOverN.ci[0], e.ciLowerGOverN, c.tol, 'g/n lower'); near(r.seOther.gOverN.ci[1], e.ciUpperGOverN, c.tol, 'g/n upper');
  near(r.seOther.yuen.se, e.seYuen, c.tol, 'SE Yuen'); near(r.seOther.yuen.ci[0], e.ciLowerYuen, c.tol, 'Yuen lower'); near(r.seOther.yuen.ci[1], e.ciUpperYuen, c.tol, 'Yuen upper');
  for (const ci of [r.ci, r.seOther.gOverN.ci, r.seOther.yuen.ci]) bracket(ci, r.trimmedMean, 'interval');
  const w = D.winsorised(c.args.x, { trim: e.trim });
  assert.equal(w.ok, true); near(w.mean, e.winsorisedMean, c.tol, 'winsorised mean'); near(w.sd, e.winsorisedSD, c.tol, 'winsorised SD'); assert.equal(w.g, e.g);
  // psych's clipping at interpolated quantiles is another convention: not the one returned (it differs whenever a value is replaced)
  if (e.g > 0) assert.ok(Math.abs(w.mean - e.psychWinsorMean) > 1e-6, 'differs from psych');
  sound(r, c.id); sound(w, c.id);
});

for (const c of CASES.filter(c => c.fn === 'madScaled')) test(c.id + ': MAD raw, times 1.4826 (R mad) and times 1 / qnorm(0.75) (SciPy)', () => {
  const e = c.expect, r = D.mad(c.args.x);
  assert.equal(r.ok, true); near(r.median, e.median, c.tol, 'median'); near(r.mad, e.madRaw, c.tol, 'raw'); near(r.madScaled, e.madR, c.tol, 'R'); near(r.madScaledExact, e.madScaledExact, c.tol, 'exact');
  assert.equal(r.constant, e.constantR); near(r.constantExact, e.constantExact, { rel: 1e-12, abs: 0 }, 'constant');
  assert.equal(r.madIsZero, e.madRaw === 0); assert.deepEqual(r.warnings, e.madRaw === 0 ? ['mad_zero_values_tied'] : []); sound(r, c.id);
});
test('MAD = 0 (more than half the values tied) is reported as 0 with a flag', () => {
  const r = D.mad(REF.get('1.5.mad.tied').args.x);
  assert.equal(r.mad, 0); assert.equal(r.madScaled, 0); assert.equal(r.madIsZero, true); assert.ok(r.warnings.includes('mad_zero_values_tied'));
});

const X = REF.get('1.5.trim.n25').args.x, POS = REF.get('1.1.harmonic.n25').args.x;
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
test('rules that always hold: location summaries move with a shift and a factor, spread summaries only with the factor; row order changes nothing', () => {
  const a = 3.5, b = -7.25, moved = X.map(v => a * v + b), rev = [...X].reverse();
  for (const trim of [0, 0.1, 0.2, 0.25, 0.4]) {
    const r = D.trimmedMean(X, { trim }), m = D.trimmedMean(moved, { trim }), o = D.trimmedMean(rev, { trim });
    near(m.trimmedMean, a * r.trimmedMean + b, T, 'trimmed mean'); near(m.winsorised.mean, a * r.winsorised.mean + b, T, 'winsorised mean');
    near(m.se, a * r.se, T, 'SE'); near(m.winsorised.sd, a * r.winsorised.sd, T, 'winsorised SD');
    near(D.trimmedMean(X.map(v => v + 100), { trim }).winsorised.sd, r.winsorised.sd, T, 'SD under a shift'); near(D.trimmedMean(X.map(v => v + 100), { trim }).se, r.se, T, 'SE under a shift');
    near(o.trimmedMean, r.trimmedMean, T, 'order'); near(o.se, r.se, T, 'order SE');
    bracket(r.ci, r.trimmedMean, 'trim ' + trim);
  }
  const d = D.mad(X), dm = D.mad(moved);
  near(dm.median, a * d.median + b, T, 'median'); near(dm.mad, a * d.mad, T, 'MAD'); near(D.mad(X.map(v => v - 40)).mad, d.mad, T, 'MAD under a shift'); near(D.mad(rev).mad, d.mad, T, 'MAD order');
  near(D.harmonicMean(POS.map(v => 4 * v)).harmonicMean, 4 * D.harmonicMean(POS).harmonicMean, T, 'harmonic scales');
  // harmonic <= arithmetic mean for positive values
  assert.ok(D.harmonicMean(POS).harmonicMean <= mean(POS));
  const w = X.map((_, i) => 1 + (i % 4));
  near(D.weightedMean({ values: moved, weights: w }).weightedMean, a * D.weightedMean({ values: X, weights: w }).weightedMean + b, T, 'weighted mean');
});
test('trim 0: the trimmed and winsorised means are the mean, the SD the ordinary SD, the interval the ordinary t interval', () => {
  const r = D.trimmedMean(X, { trim: 0 }), m = mean(X), sd = Math.sqrt(X.reduce((s, v) => s + (v - m) ** 2, 0) / (X.length - 1));
  assert.equal(r.g, 0); near(r.trimmedMean, m, T, 'mean'); near(r.winsorised.mean, m, T, 'winsorised'); near(r.winsorised.sd, sd, T, 'sd'); near(r.se, sd / Math.sqrt(X.length), T, 'se'); assert.equal(r.df, X.length - 1);
  near(r.seOther.yuen.se, r.se, T, 'Yuen form at trim 0'); near(r.seOther.gOverN.se, r.se, T, 'g/n form at trim 0');
  // n = 5 at 10%: g = floor(0.5) = 0, nothing is cut (R's rule), but the nominal trim still enters the SE
  const five = D.trimmedMean(REF.get('1.5.trim.n5').args.x, { trim: 0.1 }); assert.equal(five.g, 0); near(five.trimmedMean, REF.get('1.5.trim.n5').expect.mean, T, 'n = 5');
});
test('units: with holders the summaries are of the holder means and n is the number of holders', () => {
  // 4 cages, 3 larvae each: the larvae are not the units
  const values = [5.1, 5.3, 4.9, 6.2, 6.0, 6.4, 4.1, 4.4, 4.0, 7.3, 7.0, 7.1], holders = ['c1', 'c1', 'c1', 'c2', 'c2', 'c2', 'c3', 'c3', 'c3', 'c4', 'c4', 'c4'];
  const means = [5.1, 6.2, 12.5 / 3, 21.4 / 3];
  for (const [fn, opt] of [['trimmedMean', { trim: 0 }], ['winsorised', { trim: 0.25 }], ['mad', {}], ['harmonicMean', {}], ['skewKurt', {}], ['mEstimators', {}]]) {
    const r = D[fn]({ values, holders }, opt), direct = D[fn](means, opt);
    assert.equal(r.ok, true, fn + ' ' + r.reason); assert.equal(r.n, 4, fn); assert.equal(r.unit, 'holder_means'); assert.deepEqual(r.counts, { values: 12, holders: 4 });
    assert.deepEqual({ ...r, unit: 0, counts: 0 }, { ...direct, unit: 0, counts: 0 }, fn + ': equals the summary of the holder means');
    assert.equal(D[fn](values, opt).n, 12); assert.equal(D[fn](values, opt).unit, 'values');
  }
  const t = D.trimmedMean({ values, holders }, { trim: 0 }); assert.equal(t.df, 3);
  assert.equal(D.mad({ values, holders: holders.slice(1) }).reason, 'holders_length_differs');
  assert.equal(D.mad({ values, holders: holders.map((h, i) => (i === 2 ? null : h)) }).reason, 'holder_missing');
  // the same through the one-column group form
  assert.equal(D.mad([{ name: 'weight', values, holders }]).n, 4);
});
test('refusals shared by every summary: a reason, never a number', () => {
  for (const fn of ['harmonicMean', 'trimmedMean', 'winsorised', 'mad', 'skewKurt', 'mEstimators']) {
    const R = (input, o) => { const r = D[fn](input, o); assert.equal(r.ok, false, fn); return r.reason; };
    assert.equal(R(null), 'values_missing'); assert.equal(R('x'), 'values_missing'); assert.equal(R({}), 'values_missing'); assert.equal(R([]), 'no_values');
    assert.equal(R([1, 2, null, 4]), 'missing_values'); assert.equal(R([1, 2, NaN, 4]), 'missing_values'); assert.equal(R([1, 2, '3', 4]), 'values_not_numbers'); assert.equal(R([1, 2, Infinity]), 'values_not_numbers');
    assert.equal(R([1, 2, 1e80, 4]), 'values_too_large'); assert.equal(R([{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [1, 2, 3] }]), 'one_column_only');
  }
  for (const trim of [0.5, -0.1, 1, NaN, '0.2']) { assert.equal(D.trimmedMean(X, { trim }).reason, 'bad_trim'); assert.equal(D.winsorised(X, { trim }).reason, 'bad_trim'); }
  for (const level of [0, 1, 95, NaN]) assert.equal(D.trimmedMean(X, { level }).reason, 'bad_level');
});
test('awkward inputs: every interval brackets its estimate with lower < upper, or is null with a reason; no NaN or Infinity anywhere', () => {
  const sets = [[5], [1, 2], [3, 3, 3, 3], [1, 1, 1, 1, 9], [0, 0, 0, 1, 1, 1], [1e-300, 2e-300, 3e-300], [1e70, 2e70, -1e70, 5e69], [1, 2, 3, 4, 5, 6, 7, 8, 9, 1e6], [-1, -1, 2, 2], [1e12 + 1, 1e12 + 2, 1e12 + 4, 1e12 + 8, 1e12 + 9],
    [0.1, 0.2, 0.30000000000000004], [7, 7, 7, 7, 7, 7, 8], X, POS];
  for (const x of sets) for (const trim of [0, 0.05, 0.1, 0.2, 0.25, 0.3, 0.45, 0.49]) for (const level of [0.5, 0.95, 0.999]) {
    const r = D.trimmedMean(x, { trim, level }), what = `n ${x.length} trim ${trim} level ${level}`;
    assert.equal(r.ok, true, what); sound(r, what);
    if (r.ci === null) { assert.equal(typeof r.ciReason, 'string', what); } else bracket(r.ci, r.trimmedMean, what);
    if (r.se === null) assert.equal(typeof r.seReason, 'string', what); else assert.ok(r.se > 0, what);
    if (r.seOther) for (const k of ['gOverN', 'yuen']) if (r.seOther[k].ci !== null) bracket(r.seOther[k].ci, r.trimmedMean, what + ' ' + k);
    const w = D.winsorised(x, { trim }); sound(w, what); assert.ok(w.sd === null ? typeof w.sdReason === 'string' : w.sd >= 0, what);
    assert.ok(r.trimmedMean >= Math.min(...x) && r.trimmedMean <= Math.max(...x), what + ': inside the data');
  }
  for (const x of sets) { sound(D.mad(x), 'mad'); const h = D.harmonicMean(x); sound(h, 'harmonic'); sound(D.weightedMean({ values: x, weights: x.map((_, i) => i % 3) }), 'weighted'); }
});
