// Catalogue 1.8 (25 Nov 2026): Anderson-Darling and Lilliefors normality tests (information only, never a switch),
// against R 4.3.3 nortest 1.0-4 (ad.test, lillie.test), statsmodels 0.15.0 (normal_ad, lilliefors), SciPy 1.18.1
// (anderson) and, for the Lilliefors p, a Monte Carlo run of 2 million normal samples per case that uses no formula.
// References: docs/jobs/partly-finish/a/refs-1.8.json (make_refs_1.8.R, make_refs_1.8.py).
// Run: node --test engine/results/test/normality.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../normality.mjs';

const N = await load();
const REF = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/a/refs-1.8.json', import.meta.url), 'utf8')).cases;
const near = (got, want, rel, what, abs = 0) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const sound = (r, what) => {
  const scan = (v, path) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}${path} = ${v}`); else if (v && typeof v === 'object') for (const k of Object.keys(v)) scan(v[k], path + '.' + k); };
  scan(r, ''); assert.deepEqual(JSON.parse(JSON.stringify(r)), r, what + ': JSON round trip');
};
// A2 is a sum of n logarithms of tail areas and D a difference of a tail area and a fraction: R, statsmodels and SciPy
// agree with each other to 1e-12 on these cases; 1e-9 leaves room for the different normal-tail routines.
const STAT = 1e-9;

for (const [name, c] of Object.entries(REF)) {
  if (c.ad) test(`${name}: Anderson-Darling A2 and p equal R nortest, statsmodels and SciPy`, () => {
    const r = N.andersonDarling(c.x);
    assert.equal(r.ok, true, r.reason); assert.equal(r.n, c.n); assert.equal(r.test.statistic, 'A2');
    near(r.test.value, c.ad.A2, STAT, 'A2 (R)'); near(r.test.value, c.ad_statsmodels.A2, STAT, 'A2 (statsmodels)'); near(r.test.value, c.ad_scipy.A2, STAT, 'A2 (SciPy)');
    near(r.test.adjusted, c.ad.A2 * (1 + 0.75 / c.n + 2.25 / c.n ** 2), STAT, 'A2 adjusted');
    if (r.test.adjusted < 10) { near(r.test.p, c.ad.p, 1e-7, 'p (R)'); near(r.test.p, c.ad_statsmodels.p, 1e-7, 'p (statsmodels)'); assert.equal(r.test.pBelow, undefined); }
    else { assert.equal(r.test.p, null); assert.equal(r.test.pBelow, 1e-15); assert.ok(c.ad.p < 1e-15); }   // beyond the range of the published p formula: a bound, not a number
    assert.equal(r.switchesTest, false); sound(r, name);
    if (c.adLog) { const l = N.andersonDarling(c.x, { log: true }); assert.equal(l.scale, 'log'); near(l.test.value, c.adLog.A2, STAT, 'A2 of logs'); if (l.test.p !== null) near(l.test.p, c.adLog.p, 1e-7, 'p of logs'); }
  });
  test(`${name}: Lilliefors D equals R and statsmodels; p by Dallal and Wilkinson where it is 0.1 or less, else "above 0.1"`, () => {
    const r = N.lilliefors(c.x);
    assert.equal(r.ok, true, r.reason); assert.equal(r.n, c.n); assert.equal(r.test.statistic, 'D');
    near(r.test.value, c.lillie.D, STAT, 'D (R)'); near(r.test.value, c.lillie_statsmodels.D, STAT, 'D (statsmodels)');
    if (c.lillie.p < 1e-15) { assert.equal(r.test.p, null); assert.equal(r.test.pBelow, 1e-15); }   // far below the formula's fitted range: a bound (review row 4)
    else if (c.lillie.p <= 0.1) {
      // R and statsmodels use the same published formula here
      near(r.test.p, c.lillie.p, 1e-9, 'p (R)', 1e-300); near(r.test.p, c.lillie_statsmodels.pApprox, 1e-9, 'p (statsmodels)', 1e-300); assert.equal(r.test.pAbove, undefined);
      // and the formula is itself an approximation: within 15% of the simulated p (Monte Carlo error allowed for), where the simulation can resolve it
      if (c.lillie_sim.p > 1e-3) near(r.test.p, c.lillie_sim.p, 0.15, 'p (simulation)', 4 * Math.sqrt(c.lillie_sim.p / c.lillie_sim.reps));
    } else {
      assert.equal(r.test.p, null); assert.equal(r.test.pAbove, 0.1); assert.equal(r.test.shown, '>0.1');
      assert.ok(c.lillie_sim.p > 0.1, 'the simulated p agrees that it is above 0.1');
    }
    assert.equal(r.switchesTest, false); sound(r, name);
    if (c.lillieLog) near(N.lilliefors(c.x, { log: true }).test.value, c.lillieLog.D, STAT, 'D of logs');
  });
}

test('a rule that always holds: shifting, rescaling and mirroring the data leave both statistics unchanged', () => {
  const x = REF.skew20.x, a = N.andersonDarling(x), l = N.lilliefors(x);
  for (const f of [v => v + 1000, v => 250 * v, v => -v, v => 3 - 0.001 * v]) {
    const y = x.map(f); near(N.andersonDarling(y).test.value, a.test.value, 1e-8, 'A2'); near(N.lilliefors(y).test.value, l.test.value, 1e-8, 'D');
  }
  near(N.andersonDarling([...x].reverse()).test.value, a.test.value, 1e-12, 'order of rows');
});

test('bad input is refused with a reason: never a throw, never NaN', () => {
  for (const [f, analysis, min] of [[N.andersonDarling, 'anderson_darling', 8], [N.lilliefors, 'lilliefors', 5]]) {
    assert.deepEqual(f([1, 2, null, 4, 5, 6, 7, 8, 9]), { ok: false, analysis, reason: 'missing_values' });
    assert.deepEqual(f([1, 2, 'x', 4, 5, 6, 7, 8, 9]), { ok: false, analysis, reason: 'values_not_numbers' });
    assert.deepEqual(f(undefined), { ok: false, analysis, reason: 'values_missing' });
    assert.deepEqual(f([]), { ok: false, analysis, reason: 'no_values' });
    const few = f(Array.from({ length: min - 1 }, (_, i) => i * i));
    assert.equal(few.ok, false); assert.equal(few.reason, `fewer_than_${min}_values`); assert.equal(few.n, min - 1);
    assert.equal(f(Array.from({ length: min }, (_, i) => i * i)).ok, true);
    assert.equal(f([3, 3, 3, 3, 3, 3, 3, 3, 3]).reason, 'no_spread');
    assert.equal(f([1, 2, 3, 4, -5, 6, 7, 8, 9], { log: true }).reason, 'log_needs_positive_values');
    assert.equal(f([1, 2, 3, 4, 5, 6, 7, 8, 9], null).ok, true);
    const far = f([1, 2, 3, 4, 5, 6, 7, 8, 1e9, ...Array.from({ length: 3000 }, (_, i) => i % 7)]);   // one value 16000 sd out: finite numbers or a refusal
    assert.equal(typeof far.ok, 'boolean'); sound(far, 'far outlier');
  }
});

test('ties are reported; the tests assume a continuous measurement', () => {
  assert.deepEqual(N.lilliefors(REF.ties12.x).notes, ['information_only_never_switches_the_test', 'ties_present']);
  assert.deepEqual(N.andersonDarling(REF.normal30.x.map((v, i) => v + i * 1e-7)).notes, ['information_only_never_switches_the_test']);
});

test('nested data (larvae inside cages): the test is on the cage means and n is the number of cages', () => {
  const values = [], holders = [];
  REF.normal30.x.slice(0, 10).forEach((m, i) => { for (const d of [-1, 0, 1]) { values.push(m + d); holders.push('cage' + i); } });
  const r = N.lilliefors({ values, holders }), plain = N.lilliefors(REF.normal30.x.slice(0, 10));
  assert.equal(r.ok, true, r.reason); assert.equal(r.n, 10); assert.equal(r.unit, 'holder_means'); assert.deepEqual(r.counts, { values: 30, holders: 10 });
  near(r.test.value, plain.test.value, 1e-9, 'D of cage means');
  const a = N.andersonDarling({ values, holders }); assert.equal(a.n, 10); assert.equal(a.unit, 'holder_means');
  assert.equal(N.andersonDarling({ values: values.slice(0, 21), holders: holders.slice(0, 21) }).reason, 'fewer_than_8_values');   // 21 larvae but only 7 cages
});

// ---- permanent tests from the review of 25 Nov 2026 (docs/jobs/partly-finish/a/REVIEW-1.8.md)
test('review row 1: one far outlier in a long column still gets an Anderson-Darling answer (both tails, and on logs)', () => {
  const body = Array.from({ length: 3000 }, (_, i) => i % 7);
  const r = N.andersonDarling([...body, 1e7]);
  assert.equal(r.ok, true, r.reason); near(r.test.value, 1158.961713678697, 1e-9, 'A2 at 50 digits (mpmath 1.3, docs/jobs/partly-finish/a/NOTES.md)'); assert.equal(r.test.p, null); assert.equal(r.test.pBelow, 1e-15);
  const low = N.andersonDarling([...body.map(v => -v), -1e7]);
  assert.equal(low.ok, true, low.reason); near(low.test.value, r.test.value, 1e-9, 'mirror image');
  const lg = N.andersonDarling([...body.map(v => Math.exp(v)), Math.exp(170)], { log: true });
  assert.equal(lg.ok, true, lg.reason); near(lg.test.value, N.andersonDarling([...body, 170]).test.value, 1e-9, 'on logs equals the test of the logged values'); sound(r, 'far outlier');
});
test('review row 2: a large common offset does not cost digits', () => {
  for (const off of [2 ** 30, 2 ** 40]) {
    const y = REF.normal30.x.map(v => (v - 100) / 1024 + off), base = y.map(v => v - off);   // base is y minus the offset exactly (the subtraction is exact)
    const a0 = N.andersonDarling(base).test.value, d0 = N.lilliefors(base).test.value;
    near(N.andersonDarling(y).test.value, a0, 1e-9, 'A2 at offset ' + off); near(N.lilliefors(y).test.value, d0, 1e-9, 'D at offset ' + off);
  }
  near(N.lilliefors([1, 1, 1, 1, 1, 1, 1, 1 + 2.220446049250313e-16]).test.value, 0.5132, 2e-4, 'seven equal values and one a rounding step above');
});
test('review row 3: the Lilliefors p is labelled approximate above n = 1000', () => {
  const big = Array.from({ length: 1200 }, (_, i) => Math.sin(i * 12.9898) * 43758.5453 % 1);
  assert.ok(N.lilliefors(big).notes.includes('p_less_accurate_above_n_1000')); assert.ok(!N.lilliefors(REF.normal150.x).notes.includes('p_less_accurate_above_n_1000'));
});
test('review row 4: a Lilliefors p below the floor is a bound, never 0', () => {
  const r = N.lilliefors([...Array.from({ length: 1500 }, (_, i) => i % 7), 1e7]);
  assert.equal(r.ok, true, r.reason); assert.equal(r.test.p, null); assert.equal(r.test.pBelow, 1e-15); assert.equal(r.test.shown, '<1e-15');
});
test('review row 5: only log: true runs on logs', () => {
  assert.equal(N.lilliefors(REF.skew20.x, { log: 'false' }).scale, 'raw'); assert.equal(N.lilliefors(REF.skew20.x, { log: true }).scale, 'log');
});

test('second look, row 4: an Anderson-Darling p below 1e-15 is a bound too, whichever piece of the formula gave it', () => {
  const x = Array.from({ length: 300 }, (_, i) => Math.exp(((i * 7919) % 300) / 150));   // skewed, with A* between 6.2 and 10
  const r = N.andersonDarling(x);
  assert.equal(r.ok, true, r.reason); assert.ok(r.test.adjusted > 6.2 && r.test.adjusted < 10, 'A* ' + r.test.adjusted); assert.equal(r.test.p, null); assert.equal(r.test.pBelow, 1e-15); assert.equal(r.test.shown, '<1e-15');
  const mid = N.andersonDarling(REF.bimodal120.x); assert.ok(mid.test.p > 1e-15); assert.equal(mid.test.pBelow, undefined);
});
