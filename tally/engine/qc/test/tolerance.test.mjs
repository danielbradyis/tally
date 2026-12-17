// Tolerance intervals (catalogue 22.10): every case of item 22.10 in docs/jobs/batch6/refs-batch6.json
// (R 4.3.3 and SciPy 1.18.1: own Odeh-Owen integral, noncentral t, pbeta; see REFS-NOTES.md), to 1e-8 true relative
// error, plus rules that always hold, the refusals and the experimental-unit check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createTolerance } from '../tolerance.mjs';

const refs = JSON.parse(readFileSync(new URL('../../../docs/jobs/batch6/refs-batch6.json', import.meta.url), 'utf8')).cases.filter(c => c.item === '22.10');
const byId = id => { const c = refs.find(r => r.id === id); assert.ok(c, 'reference case ' + id); return c; };
const dist = await load();
const T = createTolerance({ dist });
const REL = 1e-8;
let compared = 0, worst = 0;
const seenCases = new Set();
const near = (got, want, label) => {
  compared++;
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  if (want === 0) { assert.ok(Math.abs(got) <= 1e-12, `${label}: got ${got}, expected 0`); return; }
  const rel = Math.abs(got - want) / Math.abs(want);
  worst = Math.max(worst, rel);
  assert.ok(rel <= REL, `${label}: got ${got}, expected ${want}, relative difference ${rel}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};

test('normal factors table: exact two-sided, one-sided and Howe k, 24 rows', () => {
  const c = byId('22.10.normal.k.table'); seenCases.add(c.id);
  assert.equal(c.expect.rows.length, 24);
  for (const r of c.expect.rows) {
    const f = T.factors(r.n, r.P, r.confidence), tag = `n=${r.n} P=${r.P} g=${r.confidence}`;
    near(f.kTwoSided, r.k_two_sided_exact, 'two-sided exact ' + tag);
    near(f.kOneSided, r.k_one_sided_exact, 'one-sided ' + tag);
    near(f.kTwoSidedApproximate, r.k_two_sided_howe, 'Howe ' + tag);
    assert.deepEqual(f.warnings, []);
    assert.ok(f.conventions.normalTwoSided.includes('exact'));
  }
});

for (const id of ['22.10.normal.n10', '22.10.normal.n30', '22.10.normal.n2']) {
  test('normal interval from data: ' + id, () => {
    const c = byId(id), e = c.expect; seenCases.add(id);
    const r = T.normal(c.inputs.x, { coverage: c.inputs.P, confidence: c.inputs.confidence });
    noBadNumbers(r);
    assert.equal(r.n, e.n);
    near(r.mean, e.mean, 'mean'); near(r.sd, e.sd, 'sd');
    near(r.twoSided.k, e.k_two_sided_exact, 'k two-sided'); near(r.twoSided.lower, e.lower_two_sided, 'lower'); near(r.twoSided.upper, e.upper_two_sided, 'upper');
    near(r.approximate.k, e.k_two_sided_howe, 'k Howe'); near(r.approximate.lower, e.lower_howe, 'lower Howe'); near(r.approximate.upper, e.upper_howe, 'upper Howe');
    near(r.oneSided.k, e.k_one_sided_exact, 'k one-sided'); near(r.oneSided.upper, e.upper_one_sided, 'upper one-sided'); near(r.oneSided.lower, e.lower_one_sided, 'lower one-sided');
    assert.equal(r.warnings.includes('very_few_values_interval_is_very_wide'), e.n < 5);
    assert.ok(r.warnings.includes('assumes_each_value_is_a_separate_unit'));
  });
}

test('all values equal: k is defined, the limits are the value, and the result says there is no spread', () => {
  const c = byId('22.10.normal.sd0'), e = c.expect; seenCases.add(c.id);
  const r = T.normal(c.inputs.x, { coverage: c.inputs.P, confidence: c.inputs.confidence });
  noBadNumbers(r);
  assert.equal(r.mean, e.mean); assert.equal(r.sd, 0);
  near(r.twoSided.k, e.k_two_sided_exact, 'k');
  assert.equal(r.twoSided.lower, e.lower_two_sided); assert.equal(r.twoSided.upper, e.upper_two_sided);
  assert.equal(r.oneSided.lower, 5); assert.equal(r.oneSided.upper, 5);
  assert.ok(r.warnings.includes('all_values_equal_no_spread'));
  // equal values that are not exactly representable must not leave a rounding-size spread
  const r2 = T.normal([0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1]);
  assert.equal(r2.sd, 0); assert.equal(r2.twoSided.lower, 0.1); assert.equal(r2.twoSided.upper, 0.1);
});

test('refusal: one value', () => {
  const c = byId('22.10.normal.n1'); seenCases.add(c.id);
  assert.equal(c.expect.refused, true);
  const r = T.normal(c.inputs.x, { coverage: c.inputs.P, confidence: c.inputs.confidence });
  assert.deepEqual(r, { error: 'too_few_values', n: 1, needed: 2 });
  assert.equal(T.nonparametric([3.2]).error, 'too_few_values');
  assert.equal(T.factors(1, 0.9, 0.9).error, 'too_few_values');
});

test('distribution-free: smallest n (Wilks 1941)', () => {
  const c = byId('22.10.nonpar.nmin'); seenCases.add(c.id);
  for (const row of c.expect.rows) {
    const r = T.smallestN(row.P, row.confidence);
    assert.equal(r.nTwoSided, row.n_min_two_sided_minmax);
    assert.equal(r.nOneSided, row.n_min_one_sided_max);
    near(r.confidenceAtNTwoSided, row.confidence_at_n_min_two_sided, 'confidence at n min');
    // the rule itself: reached at n, not reached at n - 1 (closed forms)
    const two = n => 1 - n * row.P ** (n - 1) + (n - 1) * row.P ** n, one = n => 1 - row.P ** n;
    assert.ok(two(r.nTwoSided) >= row.confidence && two(r.nTwoSided - 1) < row.confidence);
    assert.ok(one(r.nOneSided) >= row.confidence && one(r.nOneSided - 1) < row.confidence);
  }
  assert.deepEqual(c.expect.check_tolerance_pkg_95_95.two_sided, [1, T.smallestN(0.95, 0.95).nTwoSided]);
});

for (const id of ['22.10.nonpar.n100', '22.10.nonpar.ties']) {
  test('distribution-free interval: ' + id, () => {
    const c = byId(id), e = c.expect; seenCases.add(id);
    const r = T.nonparametric(c.inputs.x, { coverage: c.inputs.P, confidence: c.inputs.confidence });
    noBadNumbers(r);
    assert.equal(r.n, e.n);
    assert.equal(r.twoSided.trimEachEnd, e.trim_each_end_two_sided);
    assert.equal(r.twoSided.lower, e.lower_two_sided); assert.equal(r.twoSided.upper, e.upper_two_sided);
    near(r.twoSided.confidenceReached, e.confidence_achieved_two_sided, 'confidence two-sided');
    near(r.confidenceMinMax, e.confidence_minmax, 'confidence (min, max)');
    assert.equal(r.oneSided.trim, e.trim_one_sided);
    assert.equal(r.oneSided.upper, e.upper_one_sided); assert.equal(r.oneSided.lower, e.lower_one_sided);
    near(r.oneSided.confidenceReached, e.confidence_achieved_one_sided, 'confidence one-sided');
    assert.deepEqual([r.twoSided.lower, r.twoSided.upper], e.tolerance_pkg_two_sided);
    assert.deepEqual([r.oneSided.lower, r.oneSided.upper], e.tolerance_pkg_one_sided);
    assert.ok(r.warnings.includes('tied_values_stated_confidence_is_a_lower_bound'));
    // one more value trimmed would fall below the confidence asked for
    const m = r.twoSided.trimEachEnd;
    assert.ok(dist.beta_sf(c.inputs.P, e.n - 2 * (m + 1) - 1, 2 * (m + 1) + 2) < c.inputs.confidence);
  });
}

test('distribution-free: confidence cannot be reached, no interval is given', () => {
  const c = byId('22.10.nonpar.toosmall'), e = c.expect; seenCases.add(c.id);
  const r = T.nonparametric(c.inputs.x, { coverage: c.inputs.P, confidence: c.inputs.confidence });
  noBadNumbers(r);
  assert.equal(r.n, e.n);
  assert.deepEqual(r.twoSided, { trimEachEnd: null, lower: null, upper: null, confidenceReached: null });
  assert.deepEqual(r.oneSided, { trim: null, lower: null, upper: null, confidenceReached: null });
  near(r.confidenceMinMax, e.confidence_minmax, 'confidence (min, max)');
  assert.equal(r.nNeededTwoSided, 93); assert.equal(r.nNeededOneSided, 59);
  assert.ok(r.warnings.includes('too_few_values_to_reach_this_confidence_two_sided'));
  assert.ok(r.warnings.includes('too_few_values_to_reach_this_confidence_one_sided'));
});

test('every reference case of item 22.10 was asserted', () => {
  assert.equal(refs.length, 10);
  assert.deepEqual([...seenCases].sort(), refs.map(r => r.id).sort());
  console.log(`tolerance: ${compared} numbers compared, largest relative difference ${worst.toExponential(2)}`);
});

test('rule: the exact k reproduces its own confidence by an independent integration', () => {
  // confidence = integral over the mean's error z ~ N(0, 1/n) of Pr(chi2 > nu r^2 / k^2), by a plain Simpson rule
  // with r from bisection: a different quadrature and a different root finder from the engine's.
  for (const [n, P, g] of [[4, 0.9, 0.95], [12, 0.99, 0.9], [60, 0.95, 0.99]]) {
    const k = T.factors(n, P, g).kTwoSided, nu = n - 1, N = 4000, top = 9 / Math.sqrt(n), h = top / N;
    let s = 0;
    for (let i = 0; i <= N; i++) {
      const z = i * h;
      let lo = 0, hi = z + 10;
      for (let it = 0; it < 80; it++) { const mid = (lo + hi) / 2; if (dist.norm_cdf(z + mid) - dist.norm_cdf(z - mid) < P) lo = mid; else hi = mid; }
      const r = (lo + hi) / 2;
      const f = dist.chi2_sf(nu * r * r / (k * k), nu) * Math.sqrt(n / (2 * Math.PI)) * Math.exp(-0.5 * n * z * z);
      s += f * (i === 0 || i === N ? 1 : i % 2 ? 4 : 2);
    }
    const got = 2 * s * h / 3;
    assert.ok(Math.abs(got - g) < 1e-9, `n=${n}: confidence ${got}, wanted ${g}`);
  }
});

test('rules: order of the factors, shift and scale, order-preserving change of scale', () => {
  for (const n of [2, 3, 7, 25, 120]) {
    const a = T.factors(n, 0.9, 0.9), b = T.factors(n, 0.95, 0.9), c = T.factors(n, 0.95, 0.99);
    assert.ok(a.kOneSided < a.kTwoSided, 'one-sided below two-sided');
    assert.ok(a.kTwoSided < b.kTwoSided && b.kTwoSided < c.kTwoSided, 'k grows with coverage and with confidence');
    assert.ok(a.kTwoSided > dist.norm_quantile(0.95), 'k above the known-parameter value');
  }
  assert.ok(T.factors(400, 0.95, 0.95).kTwoSided < T.factors(40, 0.95, 0.95).kTwoSided);
  const x = [12.1, 9.7, 10.4, 11.8, 10.9, 9.9, 13.2, 10.1];
  const r = T.normal(x, { coverage: 0.9, confidence: 0.9 }), s = T.normal(x.map(v => 3 - 2 * v), { coverage: 0.9, confidence: 0.9 });
  assert.ok(Math.abs(s.twoSided.lower - (3 - 2 * r.twoSided.upper)) < 1e-10 && Math.abs(s.twoSided.upper - (3 - 2 * r.twoSided.lower)) < 1e-10);
  assert.ok(Math.abs(s.oneSided.upper - (3 - 2 * r.oneSided.lower)) < 1e-10);
  const big = Array.from({ length: 120 }, (_, i) => 1 + ((i * 37) % 120) / 7);
  const p = T.nonparametric(big, { coverage: 0.9, confidence: 0.9 }), q = T.nonparametric(big.map(Math.log), { coverage: 0.9, confidence: 0.9 });
  assert.equal(q.twoSided.lower, Math.log(p.twoSided.lower)); assert.equal(q.twoSided.upper, Math.log(p.twoSided.upper));
  assert.equal(q.twoSided.trimEachEnd, p.twoSided.trimEachEnd);
  assert.ok(p.twoSided.confidenceReached >= 0.9 && p.oneSided.confidenceReached >= 0.9);
});

test('experimental units: several values per unit are refused; one value per unit gives n = units', () => {
  // 4 cages, 3 larvae each: 12 rows but 4 independent units
  const x = [5.1, 5.3, 5.0, 6.2, 6.4, 6.1, 4.8, 4.7, 4.9, 5.6, 5.5, 5.8];
  const cage = ['a', 'a', 'a', 'b', 'b', 'b', 'c', 'c', 'c', 'd', 'd', 'd'];
  assert.deepEqual(T.normal(x, { unit: cage }), { error: 'several_values_per_unit_values_are_not_independent', values: 12, units: 4 });
  assert.deepEqual(T.nonparametric(x, { unit: cage }), { error: 'several_values_per_unit_values_are_not_independent', values: 12, units: 4 });
  const means = [5.1333, 6.2333, 4.8, 5.6333];
  const ok = T.normal(means, { unit: ['a', 'b', 'c', 'd'] });
  assert.equal(ok.n, 4); assert.equal(ok.units, 4); assert.equal(ok.df, 3);
  assert.ok(!ok.warnings.includes('assumes_each_value_is_a_separate_unit'));
  assert.equal(T.normal(x, { unit: ['a'] }).error, 'unit_list_must_match_the_values');
  assert.equal(T.normal([1, 2, 3], { unit: ['a', null, 'c'] }).error, 'unit_missing_for_a_value');
});

test('bad input: missing values, text, wrong probabilities, very large n', () => {
  const r = T.normal([10.01, null, 10.18, NaN, 9.87, '', 10.73, undefined, 10.78], { coverage: 0.9, confidence: 0.95 });
  assert.equal(r.n, 5); assert.equal(r.missing, 4); assert.ok(r.warnings.includes('missing_values_left_out'));
  noBadNumbers(r);
  assert.equal(T.normal([1, 2, 'three']).error, 'values_must_be_numbers');
  assert.equal(T.normal([1, 2, Infinity]).error, 'values_must_be_numbers');
  assert.equal(T.nonparametric([1, 2, 'three']).error, 'values_must_be_numbers');
  assert.equal(T.normal([null, null]).error, 'too_few_values');
  assert.equal(T.normal([]).error, 'too_few_values');
  for (const bad of [0, 1, -0.1, 1.5, NaN, '0.9', null]) {
    assert.equal(T.normal([1, 2, 3], { coverage: bad }).error, 'coverage_and_confidence_must_be_between_0_and_1');
    assert.equal(T.nonparametric([1, 2, 3], { confidence: bad }).error, 'coverage_and_confidence_must_be_between_0_and_1');
    assert.equal(T.smallestN(bad, 0.9).error, 'coverage_and_confidence_must_be_between_0_and_1');
  }
  assert.equal(T.factors(2.5, 0.9, 0.9).error, 'too_few_values');
  // n so large that the noncentral t is outside the distributions module: the one-sided factor comes from the integral
  // by default (REVIEW-fix-b row 6; 2.3718411052366 from refs-batch6-fix-b2-tolerance.json, 30-digit mpmath)
  const f = T.factors(5000, 0.99, 0.95);
  noBadNumbers(f);
  assert.ok(Math.abs(f.kOneSided - 2.3718411052366) <= 1e-9, 'one-sided k at n = 5000: ' + f.kOneSided);
  assert.equal(f.kOneSidedMethod, 'integral');
  assert.ok(!f.warnings.includes('one_sided_factor_outside_the_range_that_can_be_computed'));
  assert.ok(f.kTwoSided > 2.5758 && f.kTwoSided < 2.7);
  // zeros and a single distinct pair
  const z = T.normal([0, 0, 1]);
  noBadNumbers(z); assert.ok(z.twoSided.lower < 0 && z.twoSided.upper > 1);
  const e = T.smallestN(0.5, 0.5);
  assert.equal(e.nOneSided, 1); assert.equal(e.nTwoSided, 3);
  const huge = T.smallestN(1 - 1e-15, 0.99);
  noBadNumbers(huge);
});

// ---- fix round b (REVIEW-b row 3): very large and very small values ----
const noBadNumbersFixB = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbersFixB(v, path + '.' + k);
};
test('very large and very small values: the interval is the ordinary one in another unit, never Infinity or a false "all equal"', () => {
  const base = T.normal([1, 2, 3]);
  const closeTo = (got, want, label) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 * Math.abs(want), `${label}: got ${got}, expected ${want}`);
  for (const f of [1e300, 1e-300, 1e-320, 1e200, 1e-200]) {
    const r = T.normal([1, 2, 3].map(e => e * f));
    assert.equal(r.error, undefined);
    noBadNumbersFixB(r);
    assert.ok(!r.warnings.includes('all_values_equal_no_spread'), 'factor ' + f + ': ' + r.warnings.join(' '));
    if (f === 1e-320) { assert.ok(r.sd > 0, 'sd of subnormal values is above 0'); continue; } // too few digits there for 1e-12
    closeTo(r.sd, base.sd * f, 'sd at ' + f); closeTo(r.mean, base.mean * f, 'mean at ' + f);
    for (const part of ['twoSided', 'oneSided', 'approximate']) for (const side of ['lower', 'upper']) closeTo(r[part][side], base[part][side] * f, `${part}.${side} at ${f}`);
  }
  // values near the largest number: mean and sd are right; a limit beyond the largest number is left out and named
  const top = T.normal([1.5e308, 1.6e308, 1.7e308]);
  assert.equal(top.error, undefined);
  noBadNumbersFixB(top);
  closeTo(top.mean, 1.6e308, 'mean near the largest number'); closeTo(top.sd, 1e307, 'sd near the largest number');
  assert.equal(top.twoSided.upper, null);
  assert.ok(top.warnings.includes('a_limit_is_too_large_to_show'));
  const mixed = T.normal([-1.7e308, 1.7e308, 0]);
  assert.equal(mixed.error, undefined);
  noBadNumbersFixB(mixed);
  closeTo(mixed.sd, 1.7e308, 'sd of -max, 0, max'); assert.ok(Math.abs(mixed.mean) <= 1e292);
  // the distribution-free interval only sorts, so it was never affected
  noBadNumbersFixB(T.nonparametric(Array.from({ length: 60 }, (_, i) => (i + 1) * 1e306)));
});

// ---- fix round b (REVIEW-b row 7): one-sided factor at large n, where the noncentral t is out of range ----
// docs/jobs/batch6/refs-batch6-fix-b-tolerance.json: base R, own integral over the standard deviation ratio.
const refsOneSided = JSON.parse(readFileSync(new URL('../../../docs/jobs/batch6/refs-batch6-fix-b-tolerance.json', import.meta.url), 'utf8')).cases;
test('one-sided factor at large n: given from the one-dimensional integral by default, 12 reference cases', () => {
  assert.equal(refsOneSided.length, 12);
  let fallbacks = 0;
  for (const c of refsOneSided) {
    const { n, coverage, confidence } = c.inputs, f = T.factors(n, coverage, confidence);
    assert.ok(!f.warnings.includes('one_sided_factor_outside_the_range_that_can_be_computed'), c.id + ': ' + f.warnings.join(' '));
    assert.ok(typeof f.kOneSided === 'number' && Math.abs(f.kOneSided - c.expect.k_one_sided) <= 1e-8 * Math.abs(c.expect.k_one_sided), `${c.id}: got ${f.kOneSided}, expected ${c.expect.k_one_sided}`);
    assert.ok(['noncentral t', 'integral'].includes(f.kOneSidedMethod), c.id + ': method ' + f.kOneSidedMethod);
    if (f.kOneSidedMethod === 'integral') fallbacks++;
  }
  assert.ok(fallbacks >= 6, 'cases answered by the integral: ' + fallbacks);
  // in a data result the method is named too
  const r = T.normal(Array.from({ length: 2000 }, (_, i) => Math.sin(i * 12.9898) * 3 + 10), { coverage: 0.99, confidence: 0.99 });
  assert.equal(r.oneSided.kMethod, 'integral');
  assert.ok(Math.abs(r.oneSided.k - 2.429739475913) < 1e-9 && Number.isFinite(r.oneSided.upper));
});
test('rule: the integral and the noncentral t give the same one-sided factor wherever both can be worked out', () => {
  let worstGap = 0, n = 0;
  for (const size of [2, 3, 4, 5, 7, 10, 20, 50, 100, 300, 1000]) for (const [P, g] of [[0.9, 0.9], [0.95, 0.95], [0.99, 0.95], [0.5, 0.9], [0.75, 0.99], [0.2, 0.9], [0.9, 0.05]]) {
    const a = T.oneSidedFactor(size, P, g, 'noncentral t'), b = T.oneSidedFactor(size, P, g, 'integral');
    if (a === null) continue;
    assert.ok(typeof b === 'number' && Number.isFinite(b), `n ${size}, ${P}, ${g}: integral gave ${b}`);
    const gap = Math.abs(a - b) / Math.max(Math.abs(a), 1e-3); worstGap = Math.max(worstGap, gap); n++;
    assert.ok(gap <= 1e-8, `n ${size}, P ${P}, confidence ${g}: noncentral t ${a}, integral ${b}`);
  }
  assert.ok(n >= 60, 'pairs compared: ' + n);
  console.log(`# one-sided factor: ${n} pairs, largest gap between the two methods ${worstGap.toExponential(2)}`);
});

// ---- fix round b (REVIEW-b row 11): unit labels are compared as trimmed text ----
test('experimental units: the labels 1, "1" and " 1 " are one unit', () => {
  for (const unit of [[1, '1', 2, '2'], ['a', ' a', 'b', 'b '], [1, 1.0, '2', 2]]) {
    assert.deepEqual(T.normal([1, 2, 3, 4], { unit }), { error: 'several_values_per_unit_values_are_not_independent', values: 4, units: 2 });
    assert.equal(T.nonparametric([1, 2, 3, 4], { unit }).error, 'several_values_per_unit_values_are_not_independent');
  }
  const ok = T.normal([1, 2, 3, 4], { unit: [1, '2', ' 3', 'four'] });
  assert.equal(ok.error, undefined); assert.equal(ok.n, 4); assert.equal(ok.units, 4);
  assert.equal(T.normal([1, 2, 3, 4], { unit: ['a', '  ', 'c', 'd'] }).error, 'unit_missing_for_a_value');
});
