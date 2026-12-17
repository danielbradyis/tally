// Linearity check and RSD (catalogue 23.3): every case of docs/jobs/partly-finish/f/refs-23.3.json (R 4.3.3, made by
// make_refs_23.3.R) and the earlier reference C23.3.linearity.1 (NumPy, SciPy and R) to 1e-8 relative (the quadratic term
// comes from an orthogonalised fit here and from QR in R; sums of squares that are differences to 1e-7), p values to 1e-6
// relative with no absolute floor, plus rules that always hold, the refusals and the experimental-unit check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createLinearity } from '../linearity.mjs';

const refs = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/f/refs-23.3.json', import.meta.url), 'utf8'));
const step2 = JSON.parse(readFileSync(new URL('../../../docs/research/2026-11-16 R reference values/refs-step2.json', import.meta.url), 'utf8'));
const dist = await load();
const L = createLinearity({ dist });
const near = (got, want, label, rel = 1e-8, floor = 1e-11) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  const d = Math.abs(got - want);
  assert.ok(d / Math.max(Math.abs(want), 1e-300) <= rel || d <= floor, `${label}: got ${got}, expected ${want}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const refused = (r, reason) => { assert.equal(r.ok, false); assert.equal(r.analysis, 'calibration.linearity'); assert.equal(r.reason, reason); noBadNumbers(r); };

assert.equal(refs.cases.length, 10);
for (const c of refs.cases) test('against R: ' + c.id, () => {
  const e = c.expect, r = L.check(c.inputs.x, c.inputs.y, { weights: c.weights });
  assert.equal(r.ok, true); assert.equal(r.analysis, 'calibration.linearity'); noBadNumbers(r);
  for (const k of ['intercept', 'slope', 'r2', 'sigma']) near(r.line[k], e[k], k);
  assert.equal(r.quadratic.available, true); assert.equal(r.quadratic.df, e.quadratic.df);
  for (const k of ['coef', 'se', 't']) near(r.quadratic[k], e.quadratic[k], 'quadratic ' + k, 1e-7);
  near(r.quadratic.p, e.quadratic.p, 'quadratic p', 1e-6, 0);
  r.residuals.forEach((q, i) => { near(q.residual, e.residuals[i], 'residual ' + i, 1e-7, 1e-9 * Math.abs(e.fitted[i])); near(q.fitted, e.fitted[i], 'fitted ' + i); });
  if (e.lackOfFit) {
    for (const k of ['ss', 'F']) near(r.lackOfFit[k], e.lackOfFit[k], 'lof ' + k, 1e-7);
    near(r.lackOfFit.p, e.lackOfFit.p, 'lof p', 1e-6, 0); assert.equal(r.lackOfFit.df, e.lackOfFit.df);
  } else assert.equal(r.lackOfFit.available, false);
  assert.equal(r.rsd.length, e.rsd.length);
  r.rsd.forEach((g, i) => {
    const w = e.rsd[i];
    assert.equal(g.x, w.x); assert.equal(g.n, w.n); near(g.mean, w.mean, 'mean');
    if (w.n > 1) { near(g.sd, w.sd, 'sd'); if (w.x === 0) assert.equal(g.rsdPct, null); else near(g.rsdPct, w.rsdPct, 'rsd'); } else { assert.equal(g.sd, null); assert.equal(g.rsdPct, null); }
  });
  near(r.rsdResponseFactorPct, e.rsdResponseFactorPct, 'response factor RSD'); assert.equal(r.responseFactorN, e.responseFactorN);
  assert.equal(r.warnings.includes('zero_standard_left_out_of_response_factors'), c.data === 'withzero');
});

test('the earlier reference C23.3.linearity.1 (NumPy, SciPy, R)', () => {
  const c = (step2.cases || step2).find(k => k.id === 'C23.3.linearity.1'), e = c.expect;
  const r = L.check(c.args.x, c.args.y);
  near(r.line.intercept, e.intercept, 'intercept'); near(r.line.slope, e.slope, 'slope'); near(r.line.seIntercept, e['se.intercept'], 'se a'); near(r.line.seSlope, e['se.slope'], 'se b');
  near(r.line.r2, e.r2, 'r2'); near(r.line.sigma, e.sResidual, 's');
  near(r.lackOfFit.ss, e['lof.ss'], 'lof ss'); near(r.lackOfFit.pureErrorSs, e['pureError.ss'], 'pe'); near(r.lackOfFit.F, e['lof.F'], 'F'); near(r.lackOfFit.p, e['lof.p'], 'p', 1e-8, 0);
  assert.equal(r.lackOfFit.df, 4); assert.equal(r.lackOfFit.pureErrorDf, 12);
  near(r.quadratic.coef, e['quadratic.coef'], 'q'); near(r.quadratic.se, e['quadratic.se'], 'q se'); near(r.quadratic.t, e['quadratic.t'], 'q t'); near(r.quadratic.p, e['quadratic.p'], 'q p', 1e-8, 0);
  for (let i = 0; i < 6; i++) near(r.rsd[i].rsdPct, e['rsdPct.' + i], 'rsd ' + i);
  near(r.rsdResponseFactorPct, e.rsdResponseFactorPct, 'rf');
  // this curve bends: both tests say so at the default alpha
  assert.deepEqual(r.flags, { alpha: 0.05, lackOfFit: true, quadratic: true });
});

test('rules that always hold: units of x and y, row order, the quadratic test is Mandel\'s F', () => {
  const c = refs.cases.find(k => k.id === '23.3.straight.1/x'), x = c.inputs.x, y = c.inputs.y;
  const base = L.check(x, y, { weights: '1/x' }), yk = L.check(x, y.map(v => v * 1e-3), { weights: '1/x' }), xk = L.check(x.map(v => v * 16), y, { weights: '1/x' });
  const idx = x.map((_, i) => i).reverse(), rev = L.check(idx.map(i => x[i]), idx.map(i => y[i]), { weights: '1/x' });
  for (const o of [yk, xk, rev]) {
    near(o.quadratic.t, base.quadratic.t, 't', 1e-7); near(o.quadratic.p, base.quadratic.p, 'p', 1e-6); near(o.lackOfFit.F, base.lackOfFit.F, 'F', 1e-7);
    near(o.rsdResponseFactorPct, base.rsdResponseFactorPct, 'rf'); o.rsd.forEach((g, i) => { if (g.rsdPct !== null) near(g.rsdPct, base.rsd[i].rsdPct, 'rsd'); });
  }
  near(xk.quadratic.coef, base.quadratic.coef / 256, 'coef in x units', 1e-7); near(yk.quadratic.coef, base.quadratic.coef * 1e-3, 'coef in y units', 1e-7);
  assert.deepEqual(base.flags, { alpha: 0.05, lackOfFit: false, quadratic: false });
  // Mandel 1964: F = (RSS line - RSS quadratic) / (RSS quadratic / (n - 3)) equals t squared of the quadratic term
  near(base.quadratic.mandelF, base.quadratic.t ** 2, 'Mandel F', 1e-9);
  // exactly quadratic data: the line is refused by both tests, the quadratic coefficient is recovered
  const xq = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5], yq = xq.map((v, i) => 3 + 2 * v + 0.5 * v * v + (i % 2 ? 0.01 : -0.01));
  const q = L.check(xq, yq); near(q.quadratic.coef, 0.5, 'c', 1e-9); assert.equal(q.flags.quadratic, true); assert.equal(q.flags.lackOfFit, true);
  for (const k of [1e150, 1e-150]) { noBadNumbers(L.check(x.map(v => v * k), y.map(v => v / k), { weights: '1/x2' })); }
});

test('edge cases: no replicates, a perfect line, a zero mean, few standards', () => {
  const single = L.check([1, 2, 3, 4, 5, 6], [1.1, 1.9, 3.2, 3.9, 5.1, 5.8]);
  assert.deepEqual(single.lackOfFit, { available: false, reason: 'no_replicated_standard' }); assert.equal(single.flags.lackOfFit, null);
  assert.ok(single.rsd.every(g => g.rsdPct === null)); assert.ok(single.warnings.includes('no_replicated_standard_no_rsd'));
  const perfect = L.check([1, 2, 3, 4, 5, 5], [2, 4, 6, 8, 10, 10]); noBadNumbers(perfect);
  assert.equal(perfect.quadratic.t, null); assert.equal(perfect.quadratic.p, null); assert.equal(perfect.flags.quadratic, null); assert.equal(perfect.flags.lackOfFit, null);
  assert.equal(perfect.rsd[4].rsdPct, 0);
  const zero = L.check([1, 1, 2, 2, 3, 3], [-1, 1, 2, 2.2, 3, 3.1]); noBadNumbers(zero);
  assert.equal(zero.rsd[0].rsdPct, null); assert.ok(zero.warnings.includes('rsd_not_given_for_a_mean_near_zero'));
  const two = L.check([1, 1, 2, 2], [1, 1.1, 2, 2.1]); noBadNumbers(two);
  assert.deepEqual(two.quadratic, { available: false, reason: 'fewer_than_3_standards' });
  assert.ok(two.warnings.includes('fewer_than_5_standards'));
  const three = L.check([1, 2, 3], [1, 2.1, 2.9]); assert.deepEqual(three.quadratic, { available: false, reason: 'too_few_values' });
  assert.ok(typeof single.conventions.quadratic === 'string' && typeof single.conventions.rsd === 'string');
});

test('experimental units: repeat readings of one preparation are averaged before every test and RSD', () => {
  const X = [1, 1, 2, 2, 5, 5, 10, 10, 20, 20, 50, 50], Y = [10.2, 9.9, 19.7, 20.6, 50.9, 49.2, 99.1, 102.3, 204.0, 196.2, 489.5, 512.4];
  const x = [], y = [], unit = [], my = [];
  X.forEach((xv, p) => { const reads = [Y[p] - 0.3, Y[p] + 0.1, Y[p] + 0.2]; for (const v of reads) { x.push(xv); y.push(v); unit.push('prep' + p); } my.push(reads.reduce((s, v) => s + v, 0) / 3); });
  const nested = L.check(x, y, { unit }), means = L.check(X, my), naive = L.check(x, y);
  assert.equal(nested.n, 12); assert.equal(nested.readings, 36); assert.equal(nested.lackOfFit.pureErrorDf, 6); assert.equal(naive.lackOfFit.pureErrorDf, 30);
  near(nested.lackOfFit.p, means.lackOfFit.p, 'lof p', 1e-9); near(nested.quadratic.t, means.quadratic.t, 't', 1e-9); near(nested.rsd[0].rsdPct, means.rsd[0].rsdPct, 'rsd', 1e-9);
  assert.equal(nested.rsd[0].n, 2); assert.equal(naive.rsd[0].n, 6);
  assert.ok(nested.warnings.includes('readings_averaged_within_unit')); assert.ok(naive.warnings.includes('assumes_each_reading_is_a_separate_preparation'));
});

test('refusals: { ok: false, analysis, reason }, never a throw, never NaN', () => {
  refused(L.check([1, 2], [1, 2]), 'too_few_values');
  refused(L.check([1, 2, 3], [1, 2]), 'x_and_y_must_have_the_same_length');
  refused(L.check(null, [1, 2]), 'x_and_y_must_be_lists');
  refused(L.check([1, 2, 'a', 4], [1, 2, 3, 4]), 'values_must_be_numbers');
  refused(L.check([2, 2, 2, 2], [1, 2, 3, 4]), 'x_is_constant');
  refused(L.check([0, 1, 2, 3], [1, 2, 3, 4], { weights: '1/x' }), 'weights_need_positive_x');
  refused(L.check([1, 2, 3, 4], [1, 2, 3, 4], { weights: 'w' }), 'unknown_weights');
  refused(L.check([1, 2, 3, 4], [1, 2, 3, 4], { alpha: 0 }), 'alpha_must_be_between_0_and_1');
  refused(L.check([1, 2, 3, 4], [1, 2, 3, 4], { unit: ['a', 'a', 'a', 'b'] }), 'unit_spans_several_standards');
  assert.equal(L.check([1, 2, 3, 4], [5, 5, 5, 5]).ok, true);
});

// Permanent tests for the review of 25 Nov 2026 (docs/jobs/partly-finish/f/REVIEW-23.3.md).
test('review 1: a curve with no noise is flagged, not left blank like a perfect line', () => {
  const a = L.check([1, 2, 3, 4, 5], [1, 4, 9, 16, 25]); noBadNumbers(a);
  near(a.quadratic.coef, 1, 'coef', 1e-12); assert.equal(a.quadratic.p, 0); assert.equal(a.flags.quadratic, true); assert.ok(a.warnings.includes('quadratic_fits_exactly'));
  const b = L.check([1, 1, 2, 2, 3, 3, 4, 4], [1, 1, 4, 4, 9, 9, 16, 16]); noBadNumbers(b);
  assert.equal(b.flags.quadratic, true); assert.equal(b.flags.lackOfFit, null); assert.equal(b.lackOfFit.available, false);
  assert.ok(b.warnings.includes('standards_have_no_spread_but_the_line_misses_their_means'));
  const line = L.check([1, 1, 2, 2, 3, 3, 4, 4], [1.1, 1.1, 1.4, 1.4, 1.7, 1.7, 2.0, 2.0]);
  assert.equal(line.flags.quadratic, null); assert.equal(line.flags.lackOfFit, null); assert.ok(!line.warnings.includes('quadratic_fits_exactly'));
});
test('review 3 to 5: standards too close together, RSD near zero', () => {
  const close = L.check([1, 1, 1 + 1e-10, 1 + 1e-10, 2, 2], [2.01, 1.98, 2.02, 1.97, 4.03, 3.96]); noBadNumbers(close);
  assert.deepEqual(close.quadratic, { available: false, reason: 'standards_too_close_together' });
  const ok = L.check([1, 1, 1.001, 1.001, 2, 2], [2.01, 1.98, 2.02, 1.97, 4.03, 3.96]); assert.equal(ok.quadratic.available, true);
  const wide = L.check([1e-3, 1, 1e3, 1e3], [1, 2, 3, 3.1], {}); assert.equal(wide.quadratic.available, true);
  const blank = L.check([0, 0, 1, 1, 2, 2, 3, 3], [1e-9, -0.9e-9, 1, 1.1, 2, 2.1, 3, 3.1]);
  assert.equal(blank.rsd[0].rsdPct, null); assert.ok(blank.warnings.includes('rsd_not_given_for_a_mean_near_zero'));
  const nearZero = L.check([1, 1, 1, 2, 2, 3, 3], [0.5, -0.4, 0.1, 2, 2.1, 3, 3.1]); assert.equal(nearZero.rsd[0].rsdPct, null);
});
test('review 6 to 10: three standards, few degrees of freedom, conventions, residuals in three forms', () => {
  const three = L.check([1, 1, 2, 2, 4, 4], [1.0, 1.1, 2.3, 2.2, 3.9, 4.1]);
  near(three.quadratic.mandelF, three.lackOfFit.F, 'one test', 1e-8); assert.ok(three.warnings.includes('three_standards_tests_are_identical'));
  const few = L.check([1, 2, 3, 4, 5, 5], [1, 4.2, 8.8, 16.1, 25, 25.0001]); assert.ok(few.warnings.includes('very_few_degrees_of_freedom'));
  assert.ok(!L.check(refs.cases[0].inputs.x, refs.cases[0].inputs.y).warnings.includes('very_few_degrees_of_freedom'));
  assert.ok(three.conventions.flags.includes('not evidence')); assert.ok(three.conventions.rsd.includes('intercept'));
  const c = refs.cases.find(k => k.id === '23.3.curved.1/x2'), r = L.check(c.inputs.x, c.inputs.y, { weights: '1/x2' });
  let rss = 0;
  r.residuals.forEach((q, i) => { near(q.weighted, c.expect.residuals[i] / c.inputs.x[i], 'weighted residual', 1e-7); near(q.percent, 100 * c.expect.residuals[i] / c.expect.fitted[i], 'percent residual', 1e-7); rss += q.weighted ** 2; });
  near(r.line.weightedRss, rss, 'weighted RSS', 1e-9); near(r.line.weightedRss, c.expect.sigma ** 2 * (c.inputs.x.length - 2), 'weighted RSS against R', 1e-8);
  assert.equal(r.standards.length, c.inputs.x.length); assert.ok(typeof r.standards[0].relativeErrorPct === 'number');
});

// Second look of the same review: replicates tied at the instrument's resolution are not zero noise.
test('second look: tied replicates on a straight line raise no flag', () => {
  const a = L.check([1, 2, 3, 4, 5, 5], [0.10, 0.21, 0.29, 0.41, 0.50, 0.50]);
  assert.equal(a.flags.lackOfFit, null); assert.equal(a.flags.quadratic, false); assert.ok(a.warnings.includes('standards_have_no_spread_but_the_line_misses_their_means'));
  const b = L.check([1, 1, 2, 2, 3, 3, 4, 4], [0.10, 0.10, 0.20, 0.20, 0.31, 0.31, 0.40, 0.40]);
  assert.equal(b.flags.lackOfFit, null); assert.equal(b.flags.quadratic, false);
  // with exactly 3 standards a quadratic always passes through tied replicates: no p, no flag, the warning stays
  const c = L.check([1, 2, 3, 3], [0.10, 0.21, 0.29, 0.29]); noBadNumbers(c);
  assert.equal(c.quadratic.p, null); assert.deepEqual(c.flags, { alpha: 0.05, lackOfFit: null, quadratic: null }); assert.ok(c.warnings.includes('quadratic_fits_exactly'));
});
