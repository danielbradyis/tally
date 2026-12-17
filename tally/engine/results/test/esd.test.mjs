// Catalogue 1.13 (25 Nov 2026): the generalised ESD test for up to r outliers (Rosner 1983), flags only.
// References (docs/jobs/partly-finish/a/refs-1.13.json, make_refs_1.13.py): a step-by-step calculation in NumPy with
// SciPy 1.18.1's t quantile; scikit-posthocs 0.18.0 outliers_gesd (which values it marks); and the table of the
// NIST/SEMATECH e-Handbook, section 1.3.5.17.3, for Rosner's 54 values.
// Run: node --test engine/results/test/esd.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../esd.mjs';

const E = await load();
const FILE = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/a/refs-1.13.json', import.meta.url), 'utf8')), REF = FILE.cases;
const near = (got, want, rel, what, abs = 0) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const sound = (r, what) => {
  const scan = (v, path) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}${path} = ${v}`); else if (v && typeof v === 'object') for (const k of Object.keys(v)) scan(v[k], path + '.' + k); };
  scan(r, ''); assert.deepEqual(JSON.parse(JSON.stringify(r)), r, what + ': JSON round trip');
};
// R_i is a deviation over an sd and the critical value a function of one t quantile (Boost here, SciPy there): 1e-9.
const TOL = 1e-9;

for (const [name, c] of Object.entries(REF)) test(`${name}: every step (row, statistic, critical value) and the flagged rows equal the SciPy calculation and scikit-posthocs`, () => {
  const e = c.expect, r = E.generalisedEsd(c.x, { maxOutliers: c.maxOutliers, alpha: c.alpha });
  assert.equal(r.ok, true, r.reason); assert.equal(r.method, 'generalised_esd'); assert.equal(r.steps.length, c.maxOutliers);
  r.steps.forEach((s, i) => { const w = e.steps[i]; assert.equal(s.step, w.step); assert.equal(s.row, w.row, `row at step ${i + 1}`); assert.equal(s.value, w.value); near(s.statisticValue, w.R, TOL, 'R'); near(s.critical, w.critical, TOL, 'critical'); assert.equal(s.exceeds, w.R > w.critical); });
  assert.equal(r.outliers, e.outliers); assert.deepEqual(r.flagged.map(f => f.row).sort((a, b) => a - b), e.rows); assert.deepEqual(e.rows, c.posthocsRows);
  assert.equal(r.action, 'flag_only'); assert.equal(r.removed, 0); assert.equal(r.counts.flagged, e.outliers); sound(r, name);
});

test('Rosner\'s 54 values: the ten statistics and critical values of the NIST handbook table (3 decimals), 3 outliers', () => {
  const r = E.generalisedEsd(REF.rosner54.x, { maxOutliers: 10 }), nist = FILE.nist;
  // the handbook prints 3 decimals; three of its twenty entries are 0.001 below the rounded value (they look truncated)
  r.steps.forEach((s, i) => { near(s.statisticValue, nist.R[i], 0, `R ${i + 1}`, 1.5e-3); near(s.critical, nist.critical[i], 0, `lambda ${i + 1}`, 1.5e-3); });
  assert.equal(r.outliers, nist.outliers); assert.deepEqual(r.flagged.map(f => f.value), [6.01, 5.42, 5.34]);
  // masking: steps 1 and 2 do not exceed their critical values, step 3 does, and all three are flagged
  assert.deepEqual(r.steps.slice(0, 3).map(s => s.exceeds), [false, false, true]); assert.ok(r.notes.includes('earlier_steps_flagged_by_a_later_step'));
});

test('rules that always hold: shifting, rescaling and reordering the data flag the same values', () => {
  const c = REF.masked30, a = E.generalisedEsd(c.x, { maxOutliers: 5 });
  const b = E.generalisedEsd(c.x.map(v => -3 * v + 1e6), { maxOutliers: 5 });
  assert.deepEqual(b.flagged.map(f => f.row), a.flagged.map(f => f.row)); b.steps.forEach((s, i) => near(s.statisticValue, a.steps[i].statisticValue, 1e-8, 'R'));
  const rev = E.generalisedEsd([...c.x].reverse(), { maxOutliers: 5 });
  assert.deepEqual(rev.flagged.map(f => f.value).sort(), a.flagged.map(f => f.value).sort());
  assert.equal(E.generalisedEsd(REF.clean40.x).outliers, 0); assert.deepEqual(E.generalisedEsd(REF.clean40.x).flagged, []);
});

test('defaults and limits: r defaults to a tenth of n (1 to 10); alpha 0.05; small samples say the critical values are approximate', () => {
  const r = E.generalisedEsd(REF.rosner54.x); assert.equal(r.rule.maxOutliers, 5); assert.equal(r.rule.alpha, 0.05); assert.equal(r.outliers, 3);
  const s = E.generalisedEsd(REF.small15.x); assert.equal(s.rule.maxOutliers, 1); assert.ok(s.notes.includes('critical_values_approximate_below_25_values'));
  assert.ok(!r.notes.includes('critical_values_approximate_below_25_values'));
  assert.equal(E.generalisedEsd(REF.rosner54.x, { maxOutliers: 27 }).reason, 'bad_max_outliers');   // more than half could not be told from the bulk
  assert.equal(E.generalisedEsd(REF.rosner54.x, { maxOutliers: 0 }).reason, 'bad_max_outliers');
  assert.equal(E.generalisedEsd(REF.rosner54.x, { maxOutliers: 2.5 }).reason, 'bad_max_outliers');
  assert.equal(E.generalisedEsd(REF.rosner54.x, { alpha: 0 }).reason, 'bad_alpha'); assert.equal(E.generalisedEsd(REF.rosner54.x, { alpha: 0.6 }).reason, 'bad_alpha');
});

test('bad input is refused with a reason: never a throw, never NaN', () => {
  const A = 'outliers';
  const x15 = REF.small15.x;
  assert.deepEqual(E.generalisedEsd([...x15.slice(1), null]), { ok: false, analysis: A, method: 'generalised_esd', reason: 'missing_values' });
  assert.deepEqual(E.generalisedEsd([...x15.slice(1), 'a']), { ok: false, analysis: A, method: 'generalised_esd', reason: 'values_not_numbers' });
  assert.deepEqual(E.generalisedEsd(undefined), { ok: false, analysis: A, method: 'generalised_esd', reason: 'values_missing' });
  assert.deepEqual(E.generalisedEsd([]), { ok: false, analysis: A, method: 'generalised_esd', reason: 'no_values' });
  const few = E.generalisedEsd(x15.slice(1)); assert.equal(few.reason, 'fewer_than_15_values'); assert.equal(few.n, 14);
  assert.equal(E.generalisedEsd(new Array(20).fill(4)).reason, 'no_spread');
  assert.equal(E.generalisedEsd(x15, null).ok, true);
  // all but a few values equal: the spread vanishes part-way through the steps; the steps so far are kept, with a note
  const r = E.generalisedEsd([...new Array(18).fill(5), 9, 1], { maxOutliers: 4 });
  assert.equal(r.ok, true, r.reason); assert.equal(r.steps.length, 2); assert.ok(r.notes.includes('stopped_no_spread_left')); sound(r, 'spread vanishes');
});

test('nested data (larvae inside cages): the test is on the cage means, n is the number of cages, rows are cages', () => {
  const means = REF.masked30.x, values = [], holders = [];
  means.forEach((m, i) => { for (const d of [-0.5, 0, 0.5]) { values.push(m + d); holders.push('cage' + i); } });
  const r = E.generalisedEsd({ values, holders }, { maxOutliers: 5 }), plain = E.generalisedEsd(means, { maxOutliers: 5 });
  assert.equal(r.ok, true, r.reason); assert.equal(r.n, 30); assert.equal(r.unit, 'holder_means'); assert.equal(r.counts.values, 90); assert.equal(r.counts.holders, 30);
  assert.deepEqual(r.flagged.map(f => f.row), plain.flagged.map(f => f.row));
  assert.equal(E.generalisedEsd({ values: values.slice(0, 30), holders: holders.slice(0, 30) }).reason, 'fewer_than_15_values');   // 30 larvae, 10 cages
});

// ---- permanent tests from the review of 25 Nov 2026 (docs/jobs/partly-finish/a/REVIEW-1.13.md)
test('review row 1: 300,000 values run without a throw', () => {
  const x = Array.from({ length: 300000 }, (_, i) => Math.sin(i * 12.9898) * 43758.5453 % 1); x[777] = 50;
  const r = E.generalisedEsd(x); assert.equal(r.ok, true, r.reason); assert.equal(r.flagged[0].row, 777);
});
test('review row 2: critical values at very small alpha equal a 40-digit calculation', () => {
  for (const c of FILE.mpmath.cases) {
    const r = E.generalisedEsd(Array.from({ length: c.n }, (_, i) => Math.sqrt(i + 1)), { alpha: c.alpha, maxOutliers: 1 });
    assert.equal(r.ok, true, r.reason); near(r.steps[0].critical, c.critical, 1e-11, `n ${c.n}, alpha ${c.alpha}`);
  }
});
test('review rows 4 and 5: spread at rounding level, and mostly identical values, are said', () => {
  const a = E.generalisedEsd([...new Array(19).fill(0.3), 0.1 + 0.2]); assert.equal(a.ok, true, a.reason); assert.ok(a.notes.includes('spread_at_rounding_level'));
  const b = E.generalisedEsd([...new Array(19).fill(5), 6]); assert.ok(b.notes.includes('more_than_half_the_values_identical')); assert.ok(!b.notes.includes('spread_at_rounding_level')); assert.ok(a.notes.includes('more_than_half_the_values_identical'));
  const c = E.generalisedEsd(REF.masked30.x); assert.ok(!c.notes.includes('more_than_half_the_values_identical') && !c.notes.includes('spread_at_rounding_level'));
  const far = E.generalisedEsd(REF.masked30.x.map(v => v / 1000 + 1e12)); assert.ok(!far.notes.includes('spread_at_rounding_level'));   // a true spread on a large offset is not rounding
});
test('review row 6: a very large chosen r stays fast', () => {
  const x = Array.from({ length: 20000 }, (_, i) => Math.sin(i * 78.233) * 43758.5453 % 1), t0 = Date.now();
  const r = E.generalisedEsd(x, { maxOutliers: 9999 }); assert.equal(r.ok, true, r.reason); assert.ok(Date.now() - t0 < 8000, `took ${Date.now() - t0} ms`);
});

// ---- second look of the review (REVIEW-1.13.md, round 2)
test('second look N1: a far-out value does not hide the outlier behind it', () => {
  for (const name of ['far1e15', 'far1e12', 'farOffset']) {
    const c = REF[name], r = E.generalisedEsd(c.x, { maxOutliers: 3 });
    assert.equal(r.ok, true, r.reason); assert.equal(r.outliers, 2, name); assert.deepEqual(r.flagged.map(f => f.row), [4, 11]); assert.ok(!r.notes.includes('stopped_no_spread_left'));
  }
  near(E.generalisedEsd(REF.far1e15.x, { maxOutliers: 3 }).steps[1].statisticValue, E.generalisedEsd(REF.far1e15.x.filter((_, i) => i !== 4), { maxOutliers: 2 }).steps[0].statisticValue, 1e-12, 'step 2 equals step 1 without the far value');
});
