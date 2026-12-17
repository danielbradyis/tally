// Catalogue 1.21 (25 Nov 2026): the probability calculator, against SciPy 1.18.1 scipy.stats (pdf or pmf, cdf, sf, ppf,
// isf) for 17 distributions, 59 parameter sets, 667 points. References: docs/jobs/partly-finish/a/refs-1.21.json
// (make_refs_1.21.py). Run: node --test engine/distributions/test/calculator.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, lnGamma } from '../calculator.mjs';

const C = await load();
const REF = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/a/refs-1.21.json', import.meta.url), 'utf8')).cases;
const near = (got, want, rel, what, abs = 0) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const sound = (r, what) => {
  const scan = (v, path) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}${path} = ${v}`); else if (v && typeof v === 'object') for (const k of Object.keys(v)) scan(v[k], path + '.' + k); };
  scan(r, ''); assert.deepEqual(JSON.parse(JSON.stringify(r)), r, what + ': JSON round trip');
};
// Tail areas come from Boost.Math here and from SciPy's own routines there; both aim at full double precision, and the
// worst disagreement measured over all 667 points is below 1e-10 relative. Densities go through ln Gamma: 1e-9.
// 1e-300 absolute lets values that underflow in one tool and not the other pass.
const AREA = 1e-9, DENS = 1e-9, TINY = 1e-300;

for (const c of REF) {
  const id = `${c.dist} ${JSON.stringify(c.params)}`;
  test(`${id}: density and both tail areas equal SciPy at ${c.points.length} points`, () => {
    for (const p of c.points) {
      const r = C.probability({ dist: c.dist, params: c.params, x: p.x });
      assert.equal(r.ok, true, `${r.reason} at x = ${p.x}`); assert.equal(r.discrete, c.discrete); assert.equal(r.densityKind, c.discrete ? 'probability' : 'density');
      near(r.density, p.density, DENS, 'density at ' + p.x, TINY); near(r.lower, p.lower, AREA, 'lower at ' + p.x, TINY); near(r.upper, p.upper, AREA, 'upper at ' + p.x, TINY);
      if (c.discrete) { near(r.atLeast, p.atLeast, AREA, 'at least ' + p.x, TINY); near(r.below, p.below, AREA, 'below ' + p.x, TINY); near(r.atLeast, r.upper + r.density, 1e-9, 'P(X >= x) = P(X > x) + P(X = x)', 1e-15); }
      sound(r, id);
    }
  });
  test(`${id}: quantiles from either tail equal SciPy; the area between two values`, () => {
    for (const qn of c.quantiles) for (const tail of ['lower', 'upper']) {
      const r = C.quantile({ dist: c.dist, params: c.params, p: qn.p, tail });
      assert.equal(r.ok, true, `${r.reason} at p = ${qn.p} ${tail}`);
      // counts must be the very same whole number; a continuous quantile within 1e-9 relative (1e-12 absolute where the answer is 0)
      if (c.discrete) assert.equal(r.x, qn[tail], `quantile ${qn.p} ${tail}`); else near(r.x, qn[tail], 1e-9, `quantile ${qn.p} ${tail}`, 1e-12 * Math.max(1, ...Object.values(c.params).map(Math.abs)));
    }
    const b = C.between({ dist: c.dist, params: c.params, from: c.between.from, to: c.between.to });
    assert.equal(b.ok, true, b.reason); near(b.p, c.between.p, 1e-9, 'between', 1e-12);
  });
}

test('rules that always hold: the two tails add up to 1; the quantile undoes the tail area; a curve has area 1', () => {
  for (const c of REF) {
    for (const p of c.points) { const r = C.probability({ dist: c.dist, params: c.params, x: p.x }); near(r.lower + r.upper, 1, 1e-12, `${c.dist} tails at ${p.x}`); }
    if (!c.discrete) for (const p of [0.01, 0.3, 0.77]) {
      const x = C.quantile({ dist: c.dist, params: c.params, p }).x; near(C.probability({ dist: c.dist, params: c.params, x }).lower, p, 1e-9, `${c.dist} round trip at ${p}`);
      const xu = C.quantile({ dist: c.dist, params: c.params, p, tail: 'upper' }).x; near(C.probability({ dist: c.dist, params: c.params, x: xu }).upper, p, 1e-9, `${c.dist} upper round trip at ${p}`);
    }
    const k = C.curve({ dist: c.dist, params: c.params });
    if (c.discrete && !k.ok) { assert.equal(k.reason, 'range_too_wide'); continue; }
    assert.equal(k.ok, true, `${c.dist} ${JSON.stringify(c.params)} ${k.reason}`); assert.equal(k.x.length, k.density.length); assert.equal(k.x.length, k.lower.length);
    for (let i = 1; i < k.lower.length; i++) assert.ok(k.lower[i] >= k.lower[i - 1], 'the cumulative curve never falls');
    if (c.discrete) near(k.density.reduce((a, b) => a + b, 0), 1, 0, `${c.dist} probabilities add up`, 2.1e-3);       // the curve spans the middle 99.8%
    else if (k.density.every(v => v !== null) && (k.x[1] - k.x[0]) * Math.max(...k.density) < 0.05) {   // only where 201 points resolve the peak (not the Cauchy over +-318)
      let area = 0; for (let i = 1; i < k.x.length; i++) area += (k.x[i] - k.x[i - 1]) * (k.density[i] + k.density[i - 1]) / 2;
      near(area, 0.998, 0, `${c.dist} ${JSON.stringify(c.params)} area under the curve`, 0.02);                    // trapezoids on 201 points; steep ends (beta 0.5, 0.5) cost the most
    }
  }
});

test('ln Gamma and exact small cases', () => {
  near(lnGamma(1), 0, 0, 'ln Gamma(1)', 1e-14); near(lnGamma(0.5), Math.log(Math.sqrt(Math.PI)), 1e-14, 'ln Gamma(1/2)'); near(lnGamma(11), Math.log(3628800), 1e-14, 'ln 10!'); near(lnGamma(171), 706.5730622457874, 1e-14, 'ln 170!');
  near(C.probability({ dist: 'binomial', params: { n: 4, p: 0.5 }, x: 2 }).density, 6 / 16, 1e-13, 'binomial 4 choose 2');
  near(C.probability({ dist: 'hypergeometric', params: { total: 5, marked: 2, sample: 2 }, x: 2 }).density, 1 / 10, 1e-13, 'hypergeometric');
  near(C.probability({ dist: 'normal', x: 1.959963984540054 }).upper, 0.025, 1e-12, 'the 1.96 of every table');
  near(C.quantile({ dist: 't', params: { df: 10 }, p: 0.025, tail: 'upper' }).x, 2.2281388519862753, 1e-12, 't table, 10 df (SciPy t.isf)');
  assert.equal(C.quantile({ dist: 'binomial', params: { n: 1, p: 0.9 }, p: 0.1 }).x, 0);                                  // P(X <= 0) is 0.1 exactly: rounding must not push the answer to 1
  assert.deepEqual(C.probability({ dist: 'binomial', params: { n: 10, p: 0.4 }, x: 2.5 }).density, 0);                    // no probability at a value that is not a whole number
  near(C.probability({ dist: 'binomial', params: { n: 10, p: 0.4 }, x: 2.5 }).lower, C.probability({ dist: 'binomial', params: { n: 10, p: 0.4 }, x: 2 }).lower, 0, 'P(X <= 2.5) = P(X <= 2)');
  const zero = C.probability({ dist: 'chi_square', params: { df: 1 }, x: 0 }); assert.equal(zero.density, null); assert.equal(zero.densityReason, 'unbounded_here'); assert.equal(zero.lower, 0);
  assert.equal(C.probability({ dist: 'poisson', params: { mean: 3 }, x: -1 }).lower, 0); assert.equal(C.probability({ dist: 'binomial', params: { n: 5, p: 0.3 }, x: 9 }).upper, 0);
  assert.equal(C.probability({ dist: 'binomial', params: { n: 5, p: 0 }, x: 0 }).density, 1); assert.equal(C.probability({ dist: 'binomial', params: { n: 5, p: 1 }, x: 5 }).density, 1);
});

test('defaults, the list of families', () => {
  const f = C.families(); assert.equal(f.length, 17); assert.deepEqual(f.find(v => v.dist === 'normal').params, [{ name: 'mean', required: false, default: 0 }, { name: 'sd', required: false, default: 1 }]);
  assert.deepEqual(C.probability({ dist: 'normal', x: 0 }).params, { mean: 0, sd: 1 }); near(C.probability({ dist: 'gamma', params: { shape: 2 }, x: 1 }).density, Math.exp(-1), 1e-13, 'gamma scale 1');
  sound(f, 'families');
});

test('bad input is refused with a reason: never a throw, never NaN', () => {
  const A = 'probability_calculator', R = (r, reason) => { assert.equal(r.ok, false); assert.equal(r.analysis, A); assert.equal(r.reason, reason, JSON.stringify(r)); sound(r, reason); };
  for (const f of [C.probability, C.quantile, C.between, C.curve]) {
    for (const bad of [undefined, null, 5, 'normal', []]) R(f(bad), 'request_missing');
    R(f({ dist: 'gaussian' }), 'unknown_distribution'); R(f({ dist: 'constructor' }), 'unknown_distribution'); R(f({}), 'unknown_distribution');
    R(f({ dist: 't' }), 'bad_parameter'); assert.equal(f({ dist: 't' }).parameter, 'df');
    R(f({ dist: 't', params: { df: 0 } }), 'bad_parameter'); R(f({ dist: 't', params: { df: '5' } }), 'bad_parameter'); R(f({ dist: 't', params: { df: NaN } }), 'bad_parameter'); R(f({ dist: 't', params: 7 }), 'bad_parameter');
    R(f({ dist: 't', params: { df: 5, DF: 6 } }), 'unknown_parameter'); R(f({ dist: 'normal', params: { sd: -1 } }), 'bad_parameter');
    R(f({ dist: 'uniform', params: { min: 2, max: 2 } }), 'bad_parameter'); R(f({ dist: 'binomial', params: { n: 2.5, p: 0.5 } }), 'bad_parameter'); R(f({ dist: 'binomial', params: { n: 5, p: 1.2 } }), 'bad_parameter');
    R(f({ dist: 'hypergeometric', params: { total: 10, marked: 12, sample: 3 } }), 'bad_parameter');
    R(f({ dist: 'noncentral_t', params: { df: 5, nc: 500 } }), 'outside_computable_range'); R(f({ dist: 'noncentral_chi_square', params: { df: 5, nc: -1 } }), 'bad_parameter');
  }
  for (const x of [undefined, null, NaN, Infinity, '1']) R(C.probability({ dist: 'normal', x }), 'bad_x');
  for (const p of [0, 1, -0.1, 1.5, NaN, '0.5', undefined]) R(C.quantile({ dist: 'normal', p }), 'bad_p');
  R(C.quantile({ dist: 'normal', p: 0.5, tail: 'both' }), 'bad_tail');
  R(C.between({ dist: 'normal', from: 2, to: 1 }), 'bad_range'); R(C.between({ dist: 'normal', from: 0 }), 'bad_range');
  R(C.curve({ dist: 'normal', points: 1 }), 'bad_points'); R(C.curve({ dist: 'normal', from: 3, to: 3 }), 'bad_range'); R(C.curve({ dist: 'poisson', params: { mean: 5 }, from: 0, to: 5000 }), 'range_too_wide');
  // far tails and extreme parameters: finite answers or a refusal
  for (const req of [{ dist: 'normal', x: 1e300 }, { dist: 'normal', x: -40 }, { dist: 't', params: { df: 1e-3 }, x: 5 }, { dist: 't', params: { df: 1e12 }, x: 2 }, { dist: 'gamma', params: { shape: 1e6, scale: 1e-6 }, x: 1 },
    { dist: 'poisson', params: { mean: 1e7 }, x: 1e7 }, { dist: 'binomial', params: { n: 1e9, p: 1e-9 }, x: 3 }, { dist: 'beta', params: { a: 1e-3, b: 1e-3 }, x: 0.5 }, { dist: 'weibull', params: { shape: 1e-2 }, x: 1e-300 },
    { dist: 'noncentral_t', params: { df: 5, nc: 90 }, x: -50 }, { dist: 'noncentral_f', params: { df1: 2, df2: 3, nc: 9000 }, x: 1e5 }, { dist: 'lognormal', x: 5e-324 }]) {
    const r = C.probability(req); assert.equal(typeof r.ok, 'boolean'); if (!r.ok) assert.equal(r.reason, 'outside_computable_range'); sound(r, JSON.stringify(req));
  }
});

// ---- permanent tests from the review of 25 Nov 2026 (docs/jobs/partly-finish/a/REVIEW-1.21.md), against mpmath 1.3
// at 700 digits (refs-1.21-mp.json, make_refs_1.21_mp.py)
const MP = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/a/refs-1.21-mp.json', import.meta.url), 'utf8'));
test('review rows 1 to 3: the noncentral t density at large noncentrality, in both tails and for both signs', () => {
  // exponents of up to 1e5 pass through ln Gamma here, so 1e-8 relative (measured worst is far smaller for ordinary cases)
  for (const c of MP.noncentral_t) {
    const r = C.probability({ dist: 'noncentral_t', params: { df: c.df, nc: c.nc }, x: c.x });
    assert.equal(r.ok, true, `${r.reason} at ${JSON.stringify(c)}`);
    // the far opposite tail needs the tail areas at df + 2, beyond the routines' limit of 1e4 when df is above 9998: withheld, with a reason
    if (r.density === null) { assert.ok(c.df + 2 > 1e4 && c.x * c.nc < 0, JSON.stringify(c)); assert.equal(r.densityReason, 'density_not_computable_here'); continue; }
    near(r.density, c.density, 1e-8, `noncentral t ${JSON.stringify(c)}`, 1e-300);
  }
  const a = C.probability({ dist: 'noncentral_t', params: { df: 12, nc: -2.5 }, x: 20 }).density, b = C.probability({ dist: 'noncentral_t', params: { df: 12, nc: 2.5 }, x: -20 }).density;
  assert.equal(a, b, 'mirror image');
});
test('review row 4: curves whose every term underflows return quickly', () => {
  const t0 = Date.now();
  const a = C.curve({ dist: 'noncentral_chi_square', params: { df: 5, nc: 1 }, from: 3000, to: 1e6, points: 1001 });
  const b = C.curve({ dist: 'noncentral_f', params: { df1: 5, df2: 50, nc: 1 }, from: 0, to: 1e300, points: 501 });
  assert.equal(typeof a.ok, 'boolean'); assert.equal(typeof b.ok, 'boolean'); sound(a, 'chi-square curve'); sound(b, 'F curve');
  assert.ok(Date.now() - t0 < 3000, `took ${Date.now() - t0} ms (was 15 s)`);
});
test('review rows 5 and 6: unbounded noncentral densities at 0 say so; an overflow is not called unbounded', () => {
  for (const req of [{ dist: 'noncentral_chi_square', params: { df: 1, nc: 1 }, x: 0 }, { dist: 'noncentral_f', params: { df1: 1, df2: 5, nc: 3 }, x: 0 }]) {
    const r = C.probability(req); assert.equal(r.ok, true, r.reason); assert.equal(r.density, null); assert.equal(r.densityReason, 'unbounded_here');
  }
  assert.equal(C.probability({ dist: 'noncentral_chi_square', params: { df: 2, nc: 1 }, x: 0 }).density > 0, true);    // finite and positive at 0 when df is 2
  const o = C.probability({ dist: 'noncentral_f', params: { df1: 0.001, df2: 5, nc: 3 }, x: 1e-320 });
  assert.ok(o.ok === false ? o.reason === 'outside_computable_range' : o.density === null && o.densityReason === 'density_not_computable_here', JSON.stringify(o)); sound(o, 'overflow');
});
test('review row 7: densities at very large parameters are exact (t) or withheld with a reason, never a wrong number', () => {
  for (const c of MP.t) near(C.probability({ dist: 't', params: { df: c.df }, x: c.x }).density, c.density, 1e-10, `t density df ${c.df}`);
  for (const req of [{ dist: 'chi_square', params: { df: 2e9 }, x: 2e9 }, { dist: 'gamma', params: { shape: 1e10 }, x: 1e10 }, { dist: 'beta', params: { a: 2e8, b: 3e8 }, x: 0.4 },
    { dist: 'binomial', params: { n: 1e9, p: 1e-9 }, x: 3 }, { dist: 'poisson', params: { mean: 1e7 }, x: 1e7 }, { dist: 'f', params: { df1: 5, df2: 1e9 }, x: 1 },
    { dist: 'negative_binomial', params: { successes: 1e7, p: 0.5 }, x: 1e7 }, { dist: 'hypergeometric', params: { total: 5e6, marked: 1e6, sample: 1000 }, x: 200 }]) {
    const r = C.probability(req);
    if (r.ok) { assert.equal(r.density, null, JSON.stringify(req)); assert.equal(r.densityReason, 'parameters_too_large_for_density'); assert.ok(r.lower >= 0 && r.lower <= 1); }
    else assert.equal(r.reason, 'outside_computable_range');
    sound(r, JSON.stringify(req));
  }
  near(C.probability({ dist: 'binomial', params: { n: 1e5, p: 1e-5 }, x: 3 }).density, 0.06131293362163059, 1e-9, 'binomial at the size limit (SciPy binom.pmf)');
});
test('review row 14: a curve of counts with no whole number in range is refused', () => {
  assert.equal(C.curve({ dist: 'binomial', params: { n: 10, p: 0.4 }, from: 2.2, to: 2.8 }).reason, 'bad_range');
});

// ---- second look of the review (REVIEW-1.21.md, round 2)
test('second look, row 4: a curve asks only for the lower tail (the far upper tail of a noncentral chi-square is slow)', () => {
  const t0 = Date.now();
  const a = C.curve({ dist: 'noncentral_chi_square', params: { df: 5, nc: 100 }, from: 0, to: 1e6, points: 4001 });
  assert.equal(a.ok, true, a.reason); assert.equal(a.lower[4000], 1); sound(a, 'curve');
  assert.ok(Date.now() - t0 < 5000, `took ${Date.now() - t0} ms (was 20 s)`);
  const k = C.curve({ dist: 'binomial', params: { n: 10, p: 0.4 }, from: -2, to: 12 });
  assert.deepEqual([k.lower[0], k.lower[1], k.lower[14]], [0, 0, 1]); near(k.lower[5], C.probability({ dist: 'binomial', params: { n: 10, p: 0.4 }, x: 3 }).lower, 0, 'same lower tail as probability()');
});
