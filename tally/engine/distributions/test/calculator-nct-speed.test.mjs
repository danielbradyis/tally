// Catalogue 1.21, review of the last fix (docs/jobs/partly-finish/a/REVIEW-last-fix-1.4-1.13-1.21-13.12.md, Finding 1,
// table row 14): a noncentral t curve at the allowed 4001 points took up to 54 s, because one small tail area from
// the distributions module costs up to 4 ms where that tail is tiny, and the density asked for two more per point.
// Permanent tests: the five inputs of row 14 and their mirror images, each under 5 s; a sibling on the near side of 0;
// single points through probability() and between(). References: see the note above the value tests below.
// Run: node --test engine/distributions/test/calculator-nct-speed.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../calculator.mjs';
import { load as loadBoost } from '../module/tally_dist.mjs';

const C = await load(), B = await loadBoost();
const LIMIT = 5000, POINTS = 4001;
const near = (got, want, rel, what, abs = 0) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const sound = (r, what) => {
  const scan = (v, path) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}${path} = ${v}`); else if (v && typeof v === 'object') for (const k of Object.keys(v)) scan(v[k], path + '.' + k); };
  scan(r, ''); assert.deepEqual(JSON.parse(JSON.stringify(r)), r, what + ': JSON round trip');
};
// A sound curve: every number finite, every density a number that is not negative, the lower tail between 0 and 1 and
// never falling (rounding in the last places allowed: 1e-12 relative).
function curveOk(r, what) {
  assert.equal(r.ok, true, `${what}: ${r.reason}`); sound(r, what);
  assert.equal(r.x.length, POINTS); assert.equal(r.densityReason, undefined, what);
  for (let i = 0; i < POINTS; i++) {
    assert.ok(typeof r.density[i] === 'number' && r.density[i] >= 0, `${what}: density[${i}] = ${r.density[i]}`);
    assert.ok(r.lower[i] >= 0 && r.lower[i] <= 1, `${what}: lower[${i}] = ${r.lower[i]}`);
    if (i) assert.ok(r.lower[i] >= r.lower[i - 1] * (1 - 1e-12) - 1e-15, `${what}: lower falls at ${i}: ${r.lower[i - 1]} then ${r.lower[i]}`);
  }
}
const timed = req => { const t0 = performance.now(), r = C.curve(req); return [r, performance.now() - t0]; };

// The five inputs of row 14 (seconds before the fix), then a sibling: the near side of 0, where the lower tail is
// still tiny (13 s before the fix).
const SLOW = [
  [{ df: 1.5, nc: 37 }, -100, 0, 53.7], [{ df: 1.5, nc: 37 }, -1e6, 1e6, 20.6], [{ df: 2, nc: -35 }, -1e6, 1e6, 14.1],
  [{ df: 3, nc: -20 }, 0, 1e5, 9.7], [{ df: 5, nc: 8 }, -30, 30, 6.4], [{ df: 1.5, nc: 37 }, 0, 0.5, 13],
];
for (const [params, from, to, was] of SLOW) {
  const id = `df ${params.df}, nc ${params.nc}, ${from} to ${to}`;
  test(`row 14: noncentral t curve at 4001 points, ${id}: under 5 s (was ${was} s) and sound`, () => {
    const [r, ms] = timed({ dist: 'noncentral_t', params, from, to, points: POINTS });
    console.log(`TIMING ${id}: ${(ms / 1000).toFixed(2)} s`);
    curveOk(r, id);
    assert.ok(ms < LIMIT, `${id}: took ${Math.round(ms)} ms (was ${was} s)`);
    // the curve gives the same numbers as probability() at the same x
    for (const i of [0, 1000, 2000, 3000, 4000]) {
      const p = C.probability({ dist: 'noncentral_t', params, x: r.x[i] });
      assert.equal(p.ok, true, p.reason); assert.equal(r.lower[i], p.lower, `${id}: lower[${i}]`); assert.equal(r.density[i], p.density, `${id}: density[${i}]`);
    }
  });
  test(`row 14, mirror image: df ${params.df}, nc ${-params.nc}, ${-to} to ${-from}: under 5 s, and the same curve reversed`, () => {
    const [m, ms] = timed({ dist: 'noncentral_t', params: { df: params.df, nc: -params.nc }, from: -to, to: -from, points: POINTS });
    console.log(`TIMING mirror of ${id}: ${(ms / 1000).toFixed(2)} s`);
    curveOk(m, 'mirror of ' + id);
    assert.ok(ms < LIMIT, `mirror of ${id}: took ${Math.round(ms)} ms`);
    const r = C.curve({ dist: 'noncentral_t', params, from, to, points: POINTS });
    for (let i = 0; i < POINTS; i += 50) {
      const j = POINTS - 1 - i;
      near(m.density[j], r.density[i], 1e-9, `density, mirror of ${id} at ${r.x[i]}`, 1e-300);
      near(m.lower[j] + r.lower[i], 1, 1e-12, `lower tails of the two mirror images at ${r.x[i]} add to 1`);
    }
  });
}

// Reference for the tail areas, in four independent parts. The first version of this test (commit d5a7ee51c) compared
// every point with the module's Boost.Math noncentral t; the fix then showed that routine to be wrong in the far tail
// opposite the noncentrality (df 30, nc 20, x = -1e6: 4.0e-277, true value 7.2e-271; df 30, nc 8, x = -100: 0.7 %
// out; df 12, nc 20: 4e-7 out), so it is the reference only where it is good (areas of 1e-6 and above).
//   1. Boost.Math nct_cdf and nct_sf, areas >= 1e-6.
//   2. The central t (Boost.Math t_cdf, another routine): at nc = 1e-13 the noncentral area is the central one.
//   3. The far tail from first principles: as x -> -infinity, P(T <= x) -> (df / (2 x^2))^(df/2) / Gamma(df/2 + 1)
//      x integral over s > 0 of s^df phi(s + nc), the integral done here by the midpoint rule.
//   4. The density is worked out by another formula (and is checked against mpmath in calculator.test.mjs); the
//      identity f(x) = (df / x) [F(x sqrt(1 + 2/df); df + 2, nc) - F(x; df, nc)] ties every small tail area to it.
const SWEEP_DF = [0.3, 1, 1.5, 2, 3, 5, 12, 30, 120, 700, 5000], SWEEP_NC = [0.5, 2, 3, 8, 20, 35, 37], SWEEP_X = [-1e6, -1e3, -100, -30, -5, -1, -0.1, -1e-3, 0, 1e-3, 0.1, 0.5, 1, 2, 5, 12];
const P = (df, nc, x) => { const r = C.probability({ dist: 'noncentral_t', params: { df, nc }, x }); assert.equal(r.ok, true, `${r.reason} at df ${df}, nc ${nc}, x ${x}`); sound(r, `df ${df}, nc ${nc}, x ${x}`); return r; };
test('tail areas equal Boost.Math where it is good; mirror images agree; the density identity holds over the slow side', () => {
  let n = 0, nBoost = 0, nIdentity = 0, worstArea = 0, worstIdentity = 0;
  for (const df of SWEEP_DF) for (const nc of SWEEP_NC) for (const x of SWEEP_X) {
    const want = B.nct_cdf(x, df, nc), wantUp = B.nct_sf(x, df, nc), id = `df ${df}, nc ${nc}, x ${x}`;
    const r = P(df, nc, x), m = P(df, -nc, 0 - x);
    assert.ok(r.lower >= 0 && r.lower <= 1 && r.upper >= 0 && r.upper <= 1, id);
    near(r.lower + r.upper, 1, 1e-12, 'the two tails add to 1 at ' + id);
    near(m.upper, r.lower, 1e-12, 'upper at mirror of ' + id, 1e-300); near(m.lower, r.upper, 1e-12, 'lower at mirror of ' + id, 1e-300);
    if (want >= 1e-6) { near(r.lower, want, 1e-9, 'lower at ' + id); worstArea = Math.max(worstArea, Math.abs(r.lower - want) / want); nBoost++; }
    if (wantUp >= 1e-6) { near(r.upper, wantUp, 1e-9, 'upper at ' + id); worstArea = Math.max(worstArea, Math.abs(r.upper - wantUp) / wantUp); nBoost++; }
    assert.ok(typeof r.density === 'number' && r.density >= 0, `density at ${id}: ${r.density}`);
    near(m.density, r.density, 1e-12, 'mirror density at ' + id, 1e-300);
    if (x < 0 && r.lower > 1e-290) {
      const f = (df / x) * (P(df + 2, nc, x * Math.sqrt(1 + 2 / df)).lower - r.lower);
      // the identity loses digits where its two areas are close (small |x| or large df): compared where it keeps 9
      if (f * Math.abs(x) / df > 1e-3 * r.lower) { near(r.density, f, 1e-8, 'density identity at ' + id); worstIdentity = Math.max(worstIdentity, Math.abs(r.density - f) / f); nIdentity++; }
    }
    n++;
  }
  console.log(`SWEEP ${n} points: largest relative difference, tail area from Boost.Math (${nBoost} areas >= 1e-6) ${worstArea.toExponential(2)}, density from the tail-area identity (${nIdentity} points) ${worstIdentity.toExponential(2)}`);
});
test('at a noncentrality of 1e-13 the small tail areas are those of the central t (Boost.Math t_cdf)', () => {
  let worst = 0;
  for (const df of [0.01, 0.1, 0.3, 1, 2.5, 5, 30, 300, 5000]) for (const x of [-1e300, -1e100, -1e6, -1e3, -30, -5, -3]) {
    const want = B.t_cdf(x, df); if (!(want > 1e-290 && want < 0.009)) continue;      // the integral is used below 0.01
    for (const nc of [1e-13, -1e-13]) {
      near(P(df, nc, x).lower, want, 1e-9, `lower at df ${df}, nc ${nc}, x ${x}`); near(P(df, nc, 0 - x).upper, want, 1e-9, `upper at df ${df}, nc ${nc}, x ${-x}`);
      worst = Math.max(worst, Math.abs(P(df, nc, x).lower - want) / want);
    }
  }
  console.log(`CENTRAL largest relative difference from the central t: ${worst.toExponential(2)}`);
});
test('the far tail opposite the noncentrality equals its limit from first principles (found: Boost.Math is wrong there)', () => {
  const lnFactorial = k => { let s = 0; for (let i = 2; i <= k; i++) s += Math.log(i); return s; };
  for (const [df, nc, x] of [[30, 20, -1e6], [30, 8, -1e6], [12, 20, -1e6], [4, 8, -1e6], [2, 35, -1e6]]) {
    let sum = 0; const N = 400000, top = 60, h = top / N;                      // integral of s^df exp(-nc s - s^2 / 2), midpoint rule
    for (let i = 0; i < N; i++) { const s = (i + 0.5) * h; sum += Math.exp(df * Math.log(s) - nc * s - s * s / 2); }
    const want = Math.exp(df / 2 * Math.log(df / (2 * x * x)) - lnFactorial(df / 2) - nc * nc / 2 - 0.5 * Math.log(2 * Math.PI) + Math.log(sum * h));
    const r = P(df, nc, x), boost = B.nct_cdf(x, df, nc);
    console.log(`FAR TAIL df ${df}, nc ${nc}, x ${x}: limit ${want}, calculator ${r.lower}, Boost.Math ${boost}`);
    near(r.lower, want, 1e-6, `far tail at df ${df}, nc ${nc}`); near(P(df, -nc, -x).upper, want, 1e-6, `far tail, mirror, at df ${df}, nc ${nc}`);
  }
});

// Values the calculator gave before the fix (Boost.Math nct_cdf, 25 Nov 2026), on the slow side.
const BEFORE = [
  [1.5, 37, -100, 2.9582578367565695e-305], [1.5, 37, 0.1, 2.2173771883255347e-297], [1.5, 37, 1, 6.2193298389867406e-180], [2, 35, -1, 1.8203147321347602e-271],
  [3, 20, -30, 1.0338299200989228e-96], [3, 20, 1, 2.51189730445681e-65], [5, 8, -1e6, 5.115263617709488e-48], [5, 8, -5, 1.576104048992863e-21],
  [5, 8, 1, 1.249970840093255e-11], [5, 2, -100, 2.656785073633073e-12], [30, 3, -5, 3.5386429228408127e-12], [5, 0.5, -30, 1.1164444531694595e-7],
];
test('probability() and between() at single points on the slow side: the values from before the fix, each in under 0.2 s', () => {
  for (const [df, nc, x, want] of BEFORE) {
    const t0 = performance.now();
    const r = C.probability({ dist: 'noncentral_t', params: { df, nc }, x }), m = C.probability({ dist: 'noncentral_t', params: { df, nc: -nc }, x: 0 - x });
    const ms = performance.now() - t0, id = `df ${df}, nc ${nc}, x ${x}`;
    assert.equal(r.ok, true, r.reason); assert.equal(m.ok, true, m.reason); sound(r, id); sound(m, id);
    near(r.lower, want, 1e-9, 'lower at ' + id); near(m.upper, want, 1e-9, 'upper at mirror of ' + id);
    near(r.upper, B.nct_sf(x, df, nc), 1e-9, 'upper at ' + id); near(m.lower, B.nct_sf(x, df, nc), 1e-9, 'lower at mirror of ' + id);
    assert.ok(r.density > 0 && m.density > 0, 'density at ' + id);
    assert.ok(ms < 200, `${id}: two single points took ${Math.round(ms)} ms`);
  }
  // P(a <= T <= b) with both ends on the slow side, and its mirror image
  const lo = 5.11477255569097e-28, hi = 1.576104048992863e-21;                // Boost.Math nct_cdf(-100; 5, 8) and (-5; 5, 8)
  const b = C.between({ dist: 'noncentral_t', params: { df: 5, nc: 8 }, from: -100, to: -5 }), bm = C.between({ dist: 'noncentral_t', params: { df: 5, nc: -8 }, from: 5, to: 100 });
  assert.equal(b.ok, true, b.reason); assert.equal(bm.ok, true, bm.reason); sound(b, 'between'); sound(bm, 'between, mirror');
  near(b.p, hi - lo, 1e-9, 'between -100 and -5'); near(bm.p, hi - lo, 1e-9, 'between 5 and 100, mirror');
  // across 0, where almost all of the mass lies between the two ends
  const w = C.between({ dist: 'noncentral_t', params: { df: 5, nc: 8 }, from: -5, to: 30 });
  assert.equal(w.ok, true, w.reason); near(w.p, B.nct_cdf(30, 5, 8) - hi, 1e-9, 'between -5 and 30');
});
