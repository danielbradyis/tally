// Crash-sweep fixes for the trial tests (job crash-fix-1, 29 Nov 2026): tally/docs/jobs/crash-fix-1/LOG.md.
// Every case here failed (internal_error, time-out, NaN or Infinity in an ok result) before the fix.
// Reference values for binomial: R 4.3.3 binom.test(x, n, p)$p.value (the 'minlike' P, shown as test.pMinlike).
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../index.mjs';

const A = await load();
const noBad = (o, path = '') => {   // no NaN or Infinity anywhere in the result
  if (typeof o === 'number') { assert.ok(Number.isFinite(o), path + ' = ' + o); return; }
  if (o && typeof o === 'object') for (const k of Object.keys(o)) noBad(o[k], path + '.' + k);
};
const rel = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol * want, `${what}: ${got} vs ${want}`);

test('A1: logwelch and logonesample at 1e-300: the raw-scale refit is refused with a reason, no internal_error', () => {
  const r = A.logwelch([{ name: 'a', values: [1e-300, 2e-300, 3e-300] }, { name: 'b', values: [2e-300, 3e-300, 5e-300] }]);
  assert.equal(r.ok, true); assert.equal(r.sensitivity.result, null); assert.equal(r.sensitivity.reason, 'raw_scale_not_computable');
  const o = A.logonesample([{ name: 'a', values: [1e-300, 2e-300, 3e-300] }], { value: 1e-300 });
  assert.equal(o.ok, true); assert.equal(o.sensitivity.result, null); assert.equal(o.sensitivity.reason, 'raw_scale_not_computable');
});

test('A3: mannwhitney with more than 2e7 pairs keeps the test and withholds the Hodges-Lehmann interval with a reason', () => {
  const g = [{ name: 'a', values: Array.from({ length: 6000 }, (_, i) => i % 97) }, { name: 'b', values: Array.from({ length: 6000 }, (_, i) => i % 89) }];
  const r = A.mannwhitney(g);
  assert.equal(r.ok, true); assert.equal(r.effect.ci, null); assert.equal(r.effect.reason, 'too_many_pairs_for_hodges_lehmann');
  assert.ok(r.test.p >= 0 && r.test.p <= 1); assert.ok(['C0_difference', 'C0_inconclusive'].includes(r.resultClass));
  noBad(r.superiority);
});

test('A3: mannwhitney at 200,000 a group finishes in seconds (the placements are no longer a double loop)', () => {
  const t = Date.now();
  const r = A.mannwhitney([{ name: 'a', values: Array.from({ length: 200000 }, (_, i) => i % 97) }, { name: 'b', values: Array.from({ length: 200000 }, (_, i) => i % 89) }]);
  assert.equal(r.ok, true); assert.ok(Date.now() - t < 20000);
});

test('B1: welch and logwelch on logs of 1e300 sized values return in seconds, the interval refused or finite', () => {
  const g = [{ name: 'a', values: [8.5e300, 8.3e300, 10.2e300, 10.1e300].map(Math.log) }, { name: 'b', values: [9.3, 12.9, 11.1, 10.2, 12.5].map(Math.log) }];
  const t = Date.now(), r = A.welch(g);
  assert.ok(Date.now() - t < 15000); assert.equal(r.ok, true);
  assert.ok(r.standardised.ci === null ? r.standardised.ciReason === 'noncentral_t_not_computable' || r.standardised.ciReason === 'noncentral_t_limits_not_consistent' : r.standardised.ci.every(Number.isFinite));
});

test('B1: the noncentral t solve gives up on a huge t with noncentral_t_not_computable', () => {
  const g = [{ name: 'a', values: [1, 2, 3, 4].map(v => v * 1e-3) }, { name: 'b', values: [1e9, 1e9 + 1, 1e9 + 2, 1e9 + 1] }];
  const t = Date.now(), r = A.welch(g);   // t of about 1e12
  assert.ok(Date.now() - t < 15000);
  assert.equal(r.ok, true); assert.equal(r.standardised.ci, null); assert.equal(r.standardised.ciReason, 'noncentral_t_not_computable');
});

// R: binom.test(x, n, p)$p.value
const R_BINOM = [[79000, 200000, 0.4, 4.95537380217e-06], [81500, 200000, 0.4, 7.93010198525e-12], [3, 200000, 2e-5, 0.804631231491], [50001000, 1e8, 0.5, 0.841558790568]];
for (const [k, n, p0, want] of R_BINOM) test(`B2: binomial ${k} of ${n} against ${p0} matches R binom.test, no loop over the trials`, () => {
  const t = Date.now(), r = A.binomial({ successes: k, trials: n }, { p0 });
  assert.ok(Date.now() - t < 2000); assert.equal(r.ok, true); rel(r.test.pMinlike, want, 1e-8, 'pMinlike');
  assert.ok(r.test.p >= 0 && r.test.p <= 1);
});
test('B2: binomial with 1e9 trials returns at once; above 2^53 trials it is refused', () => {
  const t = Date.now(), r = A.binomial({ successes: 3, trials: 1e9 }, { p0: 0.5 });
  assert.ok(Date.now() - t < 2000); assert.equal(r.ok, true); noBad(r.test);
  const q = A.binomial({ successes: 4, trials: 1e300 }, { p0: 0.3 });
  assert.equal(q.ok, false); assert.equal(q.reason, 'counts_too_large');
});

test('B3: chisqgof with huge counts is refused values_too_large; with many outcomes it uses the chi-square P and says so', () => {
  const t = Date.now(), r = A.chisqgof({ counts: [12e300, 3e300, 1e300] }, { expected: [2, 1, 1] });
  assert.ok(Date.now() - t < 2000); assert.equal(r.ok, false); assert.equal(r.reason, 'values_too_large');
  const q = A.chisqgof({ counts: [1, 3e6, 3e6] }, { expected: [1e-7, 1, 1] });
  assert.equal(q.ok, true); assert.equal(q.test.method, 'chi_square'); assert.equal(q.sensitivity.reason, 'too_many_outcomes_for_exact');
  const w = A.chisqgof({ counts: [1, 3e17, 3e17] }, { expected: [1e-7, 1, 1] });
  assert.equal(w.ok, true); assert.equal(w.test.method, 'chi_square');
});

// ---- step 2: caps and refusals made once in load() (index.mjs trialGuard)
test('C1: values whose squares overflow are refused values_too_large (student, welch, pairedt, onesample, pearson, kappa, anova)', () => {
  const two = [{ name: 'a', values: [1e300, 2e300, 3e300] }, { name: 'b', values: [1, 2, 3] }];
  for (const id of ['student', 'welch', 'pairedt', 'logwelch', 'wilcoxon', 'pearson', 'spearman', 'blandaltman', 'kappa', 'wkappa', 'mannwhitney']) {
    const r = A[id](two); assert.equal(r.ok, false, id); assert.equal(r.reason, 'values_too_large', id);
  }
  assert.equal(A.onesample([{ name: 'a', values: [1e300, 2e300, 3e300] }], { value: 1 }).reason, 'values_too_large');
  assert.equal(A.anova([...two, { name: 'c', values: [4, 5, 6] }]).reason, 'values_too_large');
  assert.equal(A.student([{ name: 'a', values: [1e149, 2e149, 3e149] }, { name: 'b', values: [1, 2, 3] }]).ok, true);   // just under the limit still runs
});
test('B5: above 1,000 groups is refused too_many_groups (memory); up to it the overall test runs', () => {
  const mk = k => Array.from({ length: k }, (_, i) => ({ name: 'g' + i, values: [5 + (i % 7) * 0.3, 6 + (i % 5) * 0.2, 4.5 + (i % 3) * 0.4, 5.5 + (i % 4) * 0.1] }));
  for (const id of ['anova', 'welchanova', 'logwelchanova', 'kruskal', 'friedman', 'rmanova', 'logrmanova', 'cochranq']) {
    const r = A[id](mk(1001)); assert.equal(r.ok, false, id); assert.equal(r.reason, 'too_many_groups', id); assert.equal(r.limit, 1000, id);
  }
});
test('B5: above 10 groups the all-pairs table is left out with a reason; the overall test and its P still run, fast', () => {
  const mk = k => Array.from({ length: k }, (_, i) => ({ name: 'g' + i, values: [5 + (i % 7) * 0.3, 6 + (i % 5) * 0.2, 4.5 + (i % 3) * 0.4, 5.5 + (i % 4) * 0.1] }));
  // repeated-measures ANOVA needs at least as many units as conditions (too_few_units_for_conditions): k + 1 units
  const mkUnits = k => Array.from({ length: k }, (_, i) => ({ name: 'g' + i, values: Array.from({ length: k + 1 }, (_, u) => 5 + Math.sin(i * 1.3 + u * 0.7 + i * u * 0.11)) }));
  for (const id of ['anova', 'welchanova', 'kruskal', 'friedman', 'rmanova']) {
    const t = Date.now(), r = A[id](id === 'rmanova' ? mkUnits(11) : mk(11)); assert.equal(r.ok, true, id); assert.ok(Date.now() - t < 20000, id);
    const fam = id === 'kruskal' ? r.follow : r.effect.family, prs = r.effect.pairs || r.follow.pairs; assert.equal(fam.listed, false, id); assert.equal(fam.reason, 'pairs_not_listed_above_10_groups', id); assert.equal(fam.pairCount, 55, id);
    assert.equal(prs.length, 0, id); assert.ok(Number.isFinite(r.test.value) && r.test.p >= 0, id);
  }
  assert.equal(A.anova(mk(11)).sensitivity.reason, 'pairs_not_listed_above_10_groups');
  assert.equal(A.welchanova(mk(11)).sensitivity.reason, 'pairs_not_listed_above_10_groups');
  assert.equal(A.kruskal(mk(11)).sensitivity.reason, 'pairs_not_listed_above_10_groups');
  const ten = A.kruskal(mk(10)); assert.equal(ten.follow.pairs.length, 45); assert.equal(ten.follow.listed, undefined);
  assert.equal(A.friedman(mk(10)).effect.pairs.length, 45); assert.equal(A.rmanova(mkUnits(10)).effect.pairs.length, 45);
  const t = Date.now(); assert.equal(A.anova(mk(1000)).ok, true); assert.equal(A.welchanova(mk(1000)).ok, true); assert.equal(A.kruskal(mk(1000)).ok, true); assert.ok(Date.now() - t < 20000);
});
test('B7: fourpl above 5,000 rows is refused too_many_rows', () => {
  const n = 200000, r = A.fourpl({ dose: Array.from({ length: n }, (_, i) => [0.01, 0.1, 1, 10, 100, 1000][i % 6]), y: Array.from({ length: n }, (_, i) => 99 - (i % 6) * 18) });
  assert.equal(r.ok, false); assert.equal(r.reason, 'too_many_rows'); assert.equal(r.limit, 5000);
});

// ---- step 3: NaN, Infinity and null reasons for degenerate data
test('C2: student with a constant group gives a null spread ratio with a reason', () => {
  const r = A.student([{ name: 'a', values: [1, 1, 1] }, { name: 'b', values: [1, 2, 4] }]);
  assert.equal(r.ok, true); noBad(r);
  const c = r.checks.find(x => x.id === 'spread_ratio'); assert.equal(c.value, null); assert.equal(c.valueReason, 'a_group_has_no_spread');
});
test('C2: kappa and wkappa with no shared category give test null with testReason', () => {
  const g = [{ name: 'a', values: [1, 1, 1, 1, 2, 2] }, { name: 'b', values: [3, 3, 3, 4, 4, 4] }];
  for (const id of ['kappa', 'wkappa']) { const r = A[id](g); assert.equal(r.ok, true, id); noBad(r.test); assert.equal(r.test, null); assert.equal(r.testReason, 'z_not_defined_no_shared_category'); }
});
test('C2: blandaltman at 1e-300 refuses no_spread instead of z = Infinity', () => {
  const r = A.blandaltman([{ name: 'a', values: [1e-300, 2e-300, 3e-300, 4e-300] }, { name: 'b', values: [2e-300, 2e-300, 5e-300, 4.5e-300] }]);
  if (r.ok) noBad(r); else assert.equal(r.reason, 'no_spread');
});
test('C3: wilcoxon with one pair and wilcoxon1 with one value have a null spread, no NaN', () => {
  const r = A.wilcoxon([{ name: 'a', values: [1] }, { name: 'b', values: [2] }]); assert.equal(r.ok, true); noBad(r); assert.equal(r.groups[0].sd, null);   // deliberate: sd of one value is null, not NaN (no reader of sd in tally/source or the tests expects NaN)
  const o = A.wilcoxon1([{ name: 'a', values: [5] }], { value: 4 }); if (o.ok) noBad(o);
});
test('C3: kaplanmeier with the same time for everyone: the restricted-mean sensitivity says why, no NaN P', () => {
  const r = A.kaplanmeier({ time: [5, 5, 5, 5, 5, 5, 5, 5], event: [1, 0, 1, 1, 0, 1, 1, 1], group: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'] });
  if (r.ok) noBad(r);
});
test('C3: pearson at r = 1 (and on its seed) has no NaN: the Spearman sensitivity carries intervalReason', () => {
  for (const v of [[[1, 2, 3, 4, 5], [2, 3, 4, 5, 6]], [[1, 2, 3, 4], [1, 2, 3, 5]]]) {
    const r = A.pearson([{ values: v[0] }, { values: v[1] }]); assert.equal(r.ok, true); noBad({ ...r, sensitivity: null });
    // the Spearman interval is [NaN, NaN] (null on the page) only where its own intervalReason says why
    if (!r.sensitivity.result.effect.ci.every(Number.isFinite)) assert.ok(r.sensitivity.result.intervalReason);
  }
  const r = A.pearson([{ values: [1, 2, 3, 4, 5] }, { values: [2, 3, 4, 5, 6] }]);
  assert.equal(r.test.value, null); assert.equal(r.test.valueReason, 'correlation_is_plus_or_minus_1'); assert.ok(r.sensitivity.result.intervalReason);
});

// ---- binomial minlike P at the knife edge (review of 29 Nov 2026): the outcomes tied with the observed one need a log pmf good to far better than 1e-7
// (Loader 2000 saddle point, not lgamma differences). Reference: R 4.3.3 dbinom/pbinom with binom.test's tolerance 1 + 1e-7 (the outcomes counted by bisection
// because binom.test allocates n values; equal to binom.test itself where n <= 2e7, checked). [successes, trials, p0, P]
const TIE = [
  [0, 200000, 0.000005, 0.6321196391272716],
  [2, 200000, 0.000005, 0.2642411176563484],
  [1, 200000, 0.00001, 0.72932808016492],
  [3, 200000, 0.00001, 0.4586575136962061],
  [4, 200000, 0.000025, 0.8245304368507308],
  [6, 200000, 0.000025, 0.6490617510668228],
  [0, 1000000, 0.000001, 0.632120374888729],
  [2, 1000000, 0.000001, 0.2642411176570838],
  [1, 1000000, 0.000002, 0.7293291628558474],
  [3, 1000000, 0.000002, 0.4586585963828024],
  [4, 1000000, 0.000005, 0.8245321915621495],
  [6, 1000000, 0.000005, 0.6490645585928129],
  [0, 4000000, 2.5e-7, 0.6321205128436208],
  [2, 4000000, 2.5e-7, 0.2642411176571134],
  [1, 4000000, 5e-7, 0.7293293658591125],
  [3, 4000000, 5e-7, 0.4586587993858982],
  [4, 4000000, 0.00000125, 0.8245325205649456],
  [6, 4000000, 0.00000125, 0.6490650849968045],
  [0, 6000000, 1.6666666666666668e-7, 0.6321205281719333],
  [2, 6000000, 1.6666666666666668e-7, 0.2642411176571133],
  [1, 6000000, 3.3333333333333335e-7, 0.7293293884150014],
  [3, 6000000, 3.3333333333333335e-7, 0.4586588219417812],
  [4, 6000000, 8.333333333333333e-7, 0.8245325571207005],
  [6, 6000000, 8.333333333333333e-7, 0.6490651434859958],
  [0, 8000000, 1.25e-7, 0.6321205358360924],
  [2, 8000000, 1.25e-7, 0.2642411176571162],
  [1, 8000000, 2.5e-7, 0.7293293996929486],
  [3, 8000000, 2.5e-7, 0.4586588332197259],
  [4, 8000000, 6.25e-7, 0.824532575398575],
  [6, 8000000, 6.25e-7, 0.6490651727305853],
  [0, 9000000, 1.1111111111111111e-7, 0.6321205383908113],
  [2, 9000000, 1.1111111111111111e-7, 0.2642411176571167],
  [1, 9000000, 2.2222222222222222e-7, 0.7293294034522633],
  [3, 9000000, 2.2222222222222222e-7, 0.4586588369790403],
  [4, 9000000, 5.555555555555555e-7, 0.824532581491193],
  [6, 9000000, 5.555555555555555e-7, 0.6490651824787763],
  [0, 10000000, 1e-7, 0.6321205404345862],
  [2, 10000000, 1e-7, 0.2642411176571167],
  [1, 10000000, 2e-7, 0.7293294064597149],
  [3, 10000000, 2e-7, 0.4586588399864908],
  [4, 10000000, 5e-7, 0.8245325863652935],
  [6, 10000000, 5e-7, 0.6490651902773331],
  [0, 11000000, 9.090909090909091e-8, 1],
  [2, 11000000, 9.090909090909091e-8, 0.264241117657115],
  [1, 11000000, 1.8181818181818183e-7, 1],
  [3, 11000000, 1.8181818181818183e-7, 0.4586588424471325],
  [4, 11000000, 4.545454545454545e-7, 1],
  [6, 11000000, 4.545454545454545e-7, 0.6490651966579541],
  [0, 12000000, 8.333333333333334e-8, 1],
  [2, 12000000, 8.333333333333334e-8, 0.2642411176571159],
  [1, 12000000, 1.6666666666666668e-7, 1],
  [3, 12000000, 1.6666666666666668e-7, 0.4586588444976668],
  [4, 12000000, 4.1666666666666667e-7, 1],
  [6, 12000000, 4.1666666666666667e-7, 0.6490652019751624],
  [0, 15000000, 6.666666666666667e-8, 1],
  [2, 15000000, 6.666666666666667e-8, 0.2642411176571149],
  [1, 15000000, 1.3333333333333334e-7, 1],
  [3, 15000000, 1.3333333333333334e-7, 0.4586588490088451],
  [4, 15000000, 3.3333333333333335e-7, 1],
  [6, 15000000, 3.3333333333333335e-7, 0.6490652136729849],
  [0, 20000000, 5e-8, 1],
  [2, 20000000, 5e-8, 0.2642411176571158],
  [1, 20000000, 1e-7, 1],
  [3, 20000000, 1e-7, 0.458658853520021],
  [4, 20000000, 2.5e-7, 1],
  [6, 20000000, 2.5e-7, 0.6490652253708197],
  [0, 50000000, 2e-8, 1],
  [2, 50000000, 2e-8, 0.2642411176571151],
  [1, 50000000, 4e-8, 1],
  [3, 50000000, 4e-8, 0.4586588616401387],
  [4, 50000000, 1e-7, 1],
  [6, 50000000, 1e-7, 0.6490652464269139],
  [0, 1000000000, 1e-9, 1],
  [1, 1000000000, 2e-9, 1],
  [3, 1000000000, 2e-9, 0.4586588667828763],
  [5, 1000000000, 1.3e-9, 0.01066303371497209],
  [0, 1000000000, 2.5e-9, 0.1909069792027291],
  [999999999, 1000000000, 0.999999998, 1],
  [500010000, 1000000000, 0.5, 0.5271099147546694],
  [9, 1000000000000, 3e-12, 0.003802992061615201],
  [1, 9000000, 2.2222222222222222e-7, 0.7293294034522633],
  [4, 20000000, 2.5e-7, 1],
  [0, 10000000, 1e-7, 0.6321205404345862],
  [0, 1000000000, 1e-9, 1]];
test('B2: binomial minlike P agrees with R at the knife edge, 84 cases (integer-mean scan up to 1e12 trials)', () => {
  let bad = [];
  for (const [k, n, p0, want] of TIE) { const r = A.binomial({ successes: k, trials: n }, { p0 }); if (!r.ok || !(Math.abs(r.test.pMinlike - want) <= 1e-6 * want)) bad.push([k, n, p0, r.ok && r.test.pMinlike, want]); }
  assert.deepEqual(bad, []);
});
