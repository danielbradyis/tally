// engine-fix-1 job E (items 8, 9, 10 of tally/docs/jobs/engine-confirm-1/CONFIRM.md). Permanent tests, written before the fix.
// References: Wan, Wang, Liu and Tong 2014 (BMC Med Res Methodol 14:135) for the scenario names; R 4.3.3 power.t.test
// (edge-confirm-refs.R, output in edge-confirm-refs.out.txt) for the sample sizes. No value here came from Tally.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlanning } from '../planning.mjs';
const E = await loadPlanning();
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} got ${a}, expected ${b}`);

// item 8. Wan 2014: C1 = {a, m, b; n}, C2 = {a, q1, m, q3, b; n}, C3 = {q1, m, q3; n}. The numbers were right, the names swapped.
test('item 8: Wan scenario names: quartiles only is C3, the five-number summary is C2', () => {
  const c3 = E.sdFromSummary({ form: 'median_iqr', n: 25, q1: 4, median: 5, q3: 7 });
  const c2 = E.sdFromSummary({ form: 'median_range_iqr', n: 25, min: 1, q1: 4, median: 5, q3: 7, max: 12 });
  const c1 = E.sdFromSummary({ form: 'median_range', n: 25, min: 1, median: 5, max: 12 });
  assert.equal(c3.method, 'wan_2014_c3');
  assert.equal(c2.method, 'wan_2014_c2');
  assert.ok(c1.method !== 'wan_2014_c2' && c1.method !== 'wan_2014_c3'); // range only is Wan's C1 (Tally's code for it: wan_2014_s1)
  // the numbers stay as they were (R, item08-10-planning.R.out.txt: C3 mean 5.333333 sd 2.358354; exact expected range
  // for n = 25: C2 mean 5.625 sd 2.578444; C1 mean 5.75 sd 2.798534)
  near(c3.mean, 5.333333, 1e-6); near(c3.sd, 2.358354, 1e-6);
  near(c2.mean, 5.625, 1e-12); near(c2.sd, 2.578444, 1e-6);
  near(c1.mean, 5.75, 1e-12); near(c1.sd, 2.798534, 1e-6);
});

// item 9. R power.t.test(delta = 0.002, sd = 1, strict = TRUE, tol = 1e-12): n = 3924431.215 (80%), 5253710.665 (90%);
// power at 3924431 is 0.79999997851, at 3924432 is 0.80000007844, so the fewest whole n is 3,924,432 (and 5,253,711).
// (CONFIRM.md's 3,924,441 is power.t.test's default strict = FALSE, n = 3924440.83, which counts one tail only; Tally's
// power counts both tails, which is strict = TRUE. The power either side of the whole n settles it.)
// Power at n = 5e6: 0.885379082. Smallest change at 80% for n = 5e6: 0.00177187607.
// Tolerance on these whole n: 4 units (1 in a million). engine/power/power.mjs uses the df -> infinity limit beyond its
// DF_MAX guard, which moves the power by up to 4e-7 here (R 0.79999979 against 0.80000017 at 1,962,216 pairs), worth
// 2 units of n. That is the power module's stated approximation, reported to the manager, not part of this job.
const nNear = (got, want) => assert.ok(Number.isInteger(got) && Math.abs(got - want) <= 4, `got ${got}, expected ${want} (R) within 4`);
test('item 9: n above 2,097,152 per side is found, not NaN (R: 3,924,432 and 5,253,711)', () => {
  const r = E.planningNumbers({ design: 'two-sample', n: 10, sd: 1, delta: 0.002 });
  assert.equal(r.ok, true);
  nNear(r.nFor80, 3924432);
  nNear(r.nFor90, 5253711);
  assert.equal(r.finds, 'no');
});
test('item 9: a study of 5e6 per side with power 0.885 at the change finds it: finds "yes"', () => {
  const r = E.planningNumbers({ design: 'two-sample', n: 5000000, sd: 1, delta: 0.002 });
  assert.equal(r.ok, true);
  near(r.powerAtDelta, 0.885379082, 1e-7);
  near(r.changeAt80, 0.00177187607, 1e-9);
  nNear(r.nFor80, 3924432);
  assert.equal(r.finds, 'yes');
});
test('item 9: paired design too (R: 1,962,218 pairs)', () => {
  const r = E.planningNumbers({ design: 'paired', n: 10, sd: 1, delta: 0.002 });
  nNear(r.nFor80, 1962218);
});
test('item 9: finds always agrees with changeAt80 <= delta, also when no n can be given', () => {
  for (const [n, delta] of [[10, 0.002], [5000000, 0.002], [5000000, 0.0017], [3924440, 0.002], [3924420, 0.002], [10, 1e-12], [10, 0.2], [400, 0.2]]) {
    const r = E.planningNumbers({ design: 'two-sample', n, sd: 1, delta });
    assert.equal(r.ok, true);
    assert.equal(r.finds, r.changeAt80 <= delta ? 'yes' : 'no', `n ${n}, delta ${delta}`);
    if (!Number.isFinite(r.nFor80)) assert.equal(typeof r.nFor80Reason, 'string', 'an n that cannot be given carries its reason');
    else assert.equal(r.finds, n >= r.nFor80 ? 'yes' : 'no');
  }
});
// Experimental units (TALLY-RULES 4): larvae inside cages. With every larva in a cage alike (icc 1) ten larvae per cage
// carry no more information than one, so the answer is the same number of CAGES per side as subjects in the two-sample
// case (R: 3,924,432), counted in holders, never 10 times fewer.
test('item 9, nested data: larvae inside cages: the n is cages (holders), not larvae', () => {
  const r = E.planningNumbers({ design: 'cluster', n: 10, m: 10, icc: 1 - 1e-12, iccSource: 'given', sd: 1, delta: 0.002 });
  assert.equal(r.ok, true);
  assert.equal(r.unit, 'holder');
  nNear(r.nFor80, 3924432);
  assert.equal(r.df, 18); // 10 + 10 cages - 2, not 200 larvae - 2
  // independent larvae (icc 0): the cage mean has SD 1/sqrt(10), so delta 0.002 on it equals delta 0.002 sqrt(10) on SD 1
  const ind = E.planningNumbers({ design: 'cluster', n: 10, m: 10, icc: 0, iccSource: 'given', sd: 1, delta: 0.002 });
  const same = E.planningNumbers({ design: 'two-sample', n: 10, sd: 1, delta: 0.002 * Math.sqrt(10) });
  assert.equal(ind.nFor80, same.nFor80);
  assert.ok(ind.nFor80 > 390000 && ind.nFor80 < 395000); // about 3,924,432 / 10 cages, each of 10 larvae
});

// item 10. R: (5 - 5) / (5 - 5) = NaN. The ratio is undefined when both quartiles equal the median.
test('item 10: q1 = median = q3 gives no NaN asymmetry: null with a reason', () => {
  const r = E.sdFromSummary({ form: 'median_range_iqr', n: 25, min: 1, q1: 5, median: 5, q3: 5, max: 9 });
  assert.equal(r.ok, true);
  assert.equal(r.asymmetry, null);
  assert.equal(typeof r.asymmetryReason, 'string');
  assert.ok(Number.isFinite(r.mean) && Number.isFinite(r.sd));
  for (const v of Object.values(r)) assert.ok(!(typeof v === 'number' && Number.isNaN(v)));
});
test('item 10: an ordinary summary keeps its ratio (R arithmetic: (7 - 5) / (5 - 4) = 2; (12 - 5) / (5 - 1) = 1.75)', () => {
  assert.equal(E.sdFromSummary({ form: 'median_iqr', n: 25, q1: 4, median: 5, q3: 7 }).asymmetry, 2);
  assert.equal(E.sdFromSummary({ form: 'median_range_iqr', n: 25, min: 1, q1: 4, median: 5, q3: 7, max: 12 }).asymmetry, 2);
  assert.equal(E.sdFromSummary({ form: 'median_range', n: 25, min: 1, median: 5, max: 12 }).asymmetry, 1.75);
});

// engine-fix-2 (29 Nov 2026), E2: above df 1e4 the power was the normal limit, so n came out 1 below R.
// R 4.3.3: power.t.test(delta = 0.05, sd = 1, power = 0.8)$n = 6280.064; power = 0.9: 8406.899;
// power.t.test(n = 6280, delta = 0.05, sd = 1, strict = TRUE)$power = 0.79999694490481.
test('engine-fix-2 E2: n for a change of 0.05 SD is 6281 and 8407, as R power.t.test', () => {
  const r = E.planningNumbers({ design: 'two-sample', n: 6280, sd: 1, delta: 0.05 });
  assert.equal(r.nFor80, 6281); assert.equal(r.nFor90, 8407);
  assert.ok(Math.abs(r.powerAtDelta - 0.79999694490481) < 2e-9, 'power at n 6280: ' + r.powerAtDelta);
  assert.equal(r.finds, 'no');
});

// engine-fix-2, REPORT.md row 17 (kept as a recorded choice: ../../power/NOTES.md, "Two-sided power counts both rejection
// tails"): the power is R's power.t.test(n = 10, delta, sd = 1, strict = TRUE), 0.0708213 and 0.1850957; R's default
// (strict = FALSE, the tail on the side of the change only) gives 0.0622645 and 0.1838375.
test('engine-fix-2 row 17: powerAtDelta counts both tails, as R power.t.test(strict = TRUE)', () => {
  near(E.planningNumbers({ design: 'two-sample', n: 10, sd: 1, delta: 0.2 }).powerAtDelta, 0.0708213, 5e-8);
  near(E.planningNumbers({ design: 'two-sample', n: 10, sd: 1, delta: 0.5 }).powerAtDelta, 0.1850957, 5e-8);
});
