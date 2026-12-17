// Watson-Williams test (catalogue 18.14): equal mean directions of two or more groups of angles or clock times.
// References: docs/jobs/partly-finish/b/refs-18.14.json (R 4.3.3: the published formula in base R with the exact
// maximum-likelihood concentration, 1e-9) and refs-18.14-py.json (pycircstat2 0.1.15, a second tool: it uses an
// approximate concentration estimate, so F agrees to 2e-3 relative only). R circular's own watson.williams.test
// takes the concentration from all values pooled as one sample (not from the within-group resultants, as Zar,
// Mardia and Jupp, and Stephens do); its F is reproduced here from that description as a third check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load as loadDist } from '../../distributions/module/tally_dist.mjs';
import { createWatsonWilliams, vonMisesKappa } from '../watsonwilliams.mjs';

const here = f => JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/b/' + f, import.meta.url), 'utf8'));
const REF = here('refs-18.14.json').datasets, PY = here('refs-18.14-py.json').datasets;
const dist = await loadDist();
const W = createWatsonWilliams({ dist });
const near = (got, want, rel, label) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  assert.ok(Math.abs(got - want) <= rel * Math.max(Math.abs(want), 1e-300), `${label}: got ${got}, expected ${want}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const groupsOf = d => Object.entries(d.groups).map(([name, values]) => ({ name, values }));
const names = Object.keys(REF);

test('F, df, p, concentration and correction against the published formula in R', () => {
  for (const nm of names) {
    const d = REF[nm], r = W.test(groupsOf(d), { period: d.period });
    assert.equal(r.ok, true, nm); assert.equal(r.analysis, 'watson_williams');
    assert.equal(r.k, Object.keys(d.groups).length); assert.equal(r.n, d.N);
    assert.equal(r.df1, d.df1); assert.equal(r.df2, d.df2);
    near(r.pooledMeanResultantLength, d.pooled_mean_resultant_length, 1e-12, nm + ' rw');
    near(r.kappa, d.kappa_exact, 1e-9, nm + ' kappa'); near(r.correction, d.correction, 1e-10, nm + ' K');
    near(r.F, d.F, 1e-9, nm + ' F'); near(r.p, d.p, 1e-8, nm + ' p');
    for (const g of r.groups) {
      assert.equal(g.n, d.n[g.name]);
      near(g.resultant, d.resultant[g.name], 1e-12, nm + ' R ' + g.name);
      near(g.meanRadians, d.mean_radians[g.name], 1e-12, nm + ' mean ' + g.name);
      near(g.mean, d.mean_radians[g.name] * d.period / (2 * Math.PI), 1e-12, nm + ' mean in its own units');
    }
    noBadNumbers(r);
  }
});

test('second tool (pycircstat2) and R circular', () => {
  for (const nm of names) {
    const d = REF[nm], r = W.test(groupsOf(d), { period: d.period });
    near(r.F, PY[nm].F, 2e-3, nm + ' F (pycircstat2)');
    assert.equal(r.df1, PY[nm].df_between); assert.equal(r.df2, PY[nm].df_within);
    // circular: the same statistic with the concentration of all values taken as one sample
    const kPooled = vonMisesKappa(d.resultant_all / d.N);
    near(r.F / r.correction * (1 + 3 / (8 * kPooled)), d.circular.F, 2e-3, nm + ' F as circular computes it'); // circular uses an approximate kappa: largest gap 6e-4
  }
});

test('concentration: the solution of I1(k) / I0(k) = r', () => {
  // R: besselI(k, 1, TRUE) / besselI(k, 0, TRUE) for k = 0.5, 2, 10, 50, 500
  const table = [[0.5, 0.24249961258080197], [2, 0.69777465796400806], [10, 0.94859982595484582], [50, 0.98994896737849769], [500, 0.99899949899686202]];
  for (const [k, r] of table) near(vonMisesKappa(r), k, 1e-8, 'kappa for r = ' + r);
  assert.equal(vonMisesKappa(0), 0);
  for (const bad of [1, 1.2, -0.1, NaN, 'x', null]) assert.equal(vonMisesKappa(bad), null);
  near(vonMisesKappa(1e-8), 2e-8, 1e-6, 'small r');
  const big = vonMisesKappa(1 - 1e-9); assert.ok(Number.isFinite(big) && big > 4e8 && big < 6e8, 'large: ' + big);
});

test('rules that always hold: rotation, units of the cycle, order of the groups', () => {
  const d = REF.three_degrees, g = groupsOf(d), r = W.test(g, { period: 360 });
  const turned = W.test(g.map(x => ({ name: x.name, values: x.values.map(v => (v + 137) % 360) })), { period: 360 });
  const wrapped = W.test(g.map(x => ({ name: x.name, values: x.values.map(v => v + 720) })), { period: 360 });
  const hours = W.test(g.map(x => ({ name: x.name, values: x.values.map(v => v / 15) })), { period: 24 });
  const reversed = W.test([...g].reverse(), { period: 360 });
  for (const [o, label] of [[turned, 'rotation'], [wrapped, 'whole turns'], [hours, 'hours'], [reversed, 'order']]) { near(o.F, r.F, 1e-9, label); near(o.p, r.p, 1e-8, label); }
  near(hours.groups[0].mean, r.groups[0].mean / 15, 1e-10, 'mean in hours');
  // identical groups: no difference at all
  const same = W.test([{ name: 'a', values: [10, 30, 50, 70] }, { name: 'b', values: [10, 30, 50, 70] }], { period: 360 });
  near(same.F + 1, 1, 1e-10, 'F of identical groups'); near(same.p, 1, 1e-9, 'p of identical groups');
});

test('warnings', () => {
  // widely spread times: pooled mean resultant length below 0.45 (the reference set low_conc has 0.58, above the line)
  const low = W.test([{ name: 'a', values: [0, 5, 10, 15, 20, 2, 1] }, { name: 'b', values: [3, 8, 13, 18, 23, 6, 7] }], { period: 24 });
  assert.equal(low.ok, true); assert.ok(low.pooledMeanResultantLength < 0.45);
  assert.ok(low.warnings.includes('concentration_low_test_not_reliable'));
  assert.ok(!W.test(groupsOf(REF.low_conc), { period: 24 }).warnings.includes('concentration_low_test_not_reliable'));
  assert.ok(!W.test(groupsOf(REF.two_hours), { period: 24 }).warnings.includes('concentration_low_test_not_reliable'));
  const small = W.test([{ name: 'a', values: [10, 20, 30] }, { name: 'b', values: [40, 55, 60, 70, 65] }], { period: 360 });
  assert.ok(small.warnings.includes('fewer_than_5_values_in_a_group'));
  assert.ok(small.warnings.includes('assumes_each_value_is_a_separate_unit'));
});

test('bad input is refused, never thrown, never NaN', () => {
  const a = { name: 'a', values: [1, 2, 3, 2.5] }, b = { name: 'b', values: [4, 5, 6, 5.5] };
  const refused = (r, reason) => { assert.equal(r.ok, false); assert.equal(r.analysis, 'watson_williams'); assert.equal(r.reason, reason, r.reason); noBadNumbers(r); };
  refused(W.test([a, b]), 'period_not_given'); refused(W.test([a, b], {}), 'period_not_given');
  for (const period of [0, -24, 'day', NaN, Infinity]) refused(W.test([a, b], { period }), 'bad_period');
  refused(W.test(null, { period: 24 }), 'groups_not_a_list');
  refused(W.test('ab', { period: 24 }), 'groups_not_a_list');
  refused(W.test([a], { period: 24 }), 'too_few_groups');
  refused(W.test([a, { name: 'b', values: [4] }], { period: 24 }), 'too_few_values');
  refused(W.test([a, { name: 'b', values: [] }], { period: 24 }), 'too_few_values');
  refused(W.test([a, { name: 'b', values: [4, 'x', 6] }], { period: 24 }), 'values_not_numbers');
  refused(W.test([a, { name: 'b', values: [4, Infinity, 6] }], { period: 24 }), 'values_not_numbers');
  refused(W.test([a, { name: 'b', values: 7 }], { period: 24 }), 'values_not_numbers');
  refused(W.test([a, { name: 'b', values: [4, null, 6] }], { period: 24 }), 'missing_values');
  refused(W.test([a, { name: 'b', values: [4, NaN, 6] }], { period: 24 }), 'missing_values');
  refused(W.test([a, { name: 'a', values: [4, 5, 6] }], { period: 24 }), 'group_names_repeat');
  refused(W.test([{ name: 'a', values: [3, 3, 3] }, { name: 'b', values: [9, 9, 9] }], { period: 24 }), 'no_spread_within_groups');
  refused(W.test([{ name: 'a', values: [3, 27, 51] }, { name: 'b', values: [9, 33, -15] }], { period: 24 }), 'no_spread_within_groups'); // the same clock time, whole days apart
  refused(W.test([a, b], 24), 'bad_options');
  // every group spread evenly round the circle: no direction at all, the test cannot be worked out
  refused(W.test([{ name: 'a', values: [0, 6, 12, 18] }, { name: 'b', values: [3, 9, 15, 21] }], { period: 24 }), 'no_concentration');
});

test('experimental units: several values per unit are refused; a unit in two groups is refused', () => {
  // 3 departure times from each of 4 birds per colony: the bird is the unit
  const colony = (base, tag) => { const values = [], units = []; for (let bird = 0; bird < 4; bird++) for (const e of [-0.4, 0, 0.5]) { values.push(base + bird * 0.3 + e); units.push(tag + bird); } return { values, units }; };
  const north = { name: 'north', ...colony(6, 'n') }, south = { name: 'south', ...colony(8, 's') };
  assert.deepEqual(W.test([north, south], { period: 24 }), { ok: false, analysis: 'watson_williams', reason: 'several_values_per_unit_values_are_not_independent', group: 'north', values: 12, units: 4 });
  const one = (g) => ({ name: g.name, values: [0, 3, 6, 9].map(i => g.values[i]), units: [0, 3, 6, 9].map(i => g.units[i]) });
  const r = W.test([one(north), one(south)], { period: 24 });
  assert.equal(r.ok, true); assert.equal(r.n, 8); assert.equal(r.df2, 6); assert.ok(!r.warnings.includes('assumes_each_value_is_a_separate_unit'));
  assert.equal(W.test([one(north), { ...one(south), units: one(north).units }], { period: 24 }).reason, 'a_unit_is_in_more_than_one_group');
  assert.equal(W.test([one(north), { ...one(south), units: ['n0 ', 's3', 's6', 's9'] }], { period: 24 }).reason, 'a_unit_is_in_more_than_one_group');
  assert.equal(W.test([{ ...one(north), units: [1, '1', 2, 3] }, one(south)], { period: 24 }).reason, 'several_values_per_unit_values_are_not_independent');
  assert.equal(W.test([{ ...one(north), units: [1] }, one(south)], { period: 24 }).reason, 'unit_list_must_match_the_values');
  assert.equal(W.test([{ ...one(north), units: [{}, 1, 2, 3] }, one(south)], { period: 24 }).reason, 'bad_unit_list');
});

// ---- permanent tests from the review of 25 Nov 2026 (docs/jobs/partly-finish/b/REVIEW-18.14.md) ----
test('review 1: the reliability line rises as groups get smaller (0.45 from 11 per group, 0.50 for 7 to 10, 0.55 for 5 to 6, none below 5)', () => {
  // the reviewer's case: uniform-looking data, 5 groups of 5, r_w 0.603, p 0.010
  const g5 = [[190, 232, 246, 241, 175], [236, 330, 245, 46, 205], [76, 243, 159, 115, 246], [127, 135, 88, 119, 42], [195, 349, 252, 186, 297]].map((values, i) => ({ name: 'g' + i, values }));
  const r = W.test(g5, { period: 360 });
  near(r.pooledMeanResultantLength, 0.603, 2e-3, 'rw'); near(r.p, 0.010, 0.05, 'p');
  // this very case sits above the graded line too (0.603 against 0.55): the rule lowers the share of such results
  // (21% to 4.6% in the review's simulation), it does not remove them. What is fixed is the line itself:
  assert.deepEqual(r.reliability, { meanGroupSize: 5, needsMeanResultantLength: 0.55, met: true });
  // groups of 5 with r_w between 0.45 and 0.55 passed unwarned before; now they are warned
  let between = 0;
  for (let spread = 150; spread <= 300; spread += 5) {
    const t = W.test([0, 40].map((centre, gi) => ({ name: 'g' + gi, values: [0, 1, 2, 3, 4].map(i => centre + spread * (i / 4 - 0.5)) })), { period: 360 });
    if (!t.ok) continue;
    assert.equal(t.warnings.includes('concentration_low_test_not_reliable'), t.pooledMeanResultantLength < 0.55, 'spread ' + spread);
    if (t.pooledMeanResultantLength >= 0.45 && t.pooledMeanResultantLength < 0.55) between++;
  }
  assert.ok(between >= 1, 'cases between the old and the new line: ' + between);
  // the same r_w with larger groups: the line falls
  const mk = (n, spreadDeg) => [0, 40].map((centre, gi) => ({ name: 'g' + gi, values: Array.from({ length: n }, (_, i) => centre + spreadDeg * (i / (n - 1) - 0.5)) }));
  const line = n => W.test(mk(n, 200), { period: 360 }).reliability.needsMeanResultantLength;
  assert.equal(line(5), 0.55); assert.equal(line(6), 0.55); assert.equal(line(7), 0.5); assert.equal(line(10), 0.5); assert.equal(line(11), 0.45); assert.equal(line(30), 0.45);
  // below 5 per group on average: never called reliable, whatever the concentration
  const tiny = W.test(mk(4, 20), { period: 360 });
  assert.equal(tiny.reliability.needsMeanResultantLength, null); assert.equal(tiny.reliability.met, false);
  assert.ok(tiny.warnings.includes('mean_group_size_below_5_test_not_reliable'));
  // tight, large groups: no reliability warning
  const good = W.test(mk(12, 60), { period: 360 });
  assert.equal(good.reliability.met, true);
  assert.ok(!good.warnings.includes('concentration_low_test_not_reliable') && !good.warnings.includes('mean_group_size_below_5_test_not_reliable'));
  // mean size counts for the line; one small group still has its own warning
  const mixed = W.test([{ name: 'a', values: [10, 20, 30, 25] }, { name: 'b', values: [40, 55, 60, 70, 65, 50, 45, 62] }], { period: 360 });
  assert.equal(mixed.reliability.meanGroupSize, 6); assert.ok(mixed.warnings.includes('fewer_than_5_values_in_a_group'));
});

test('review 7 and 8: honest refusal reasons, default names that cannot collide, no kappa for a group with no spread', () => {
  const big = [{ name: 'a', values: [1e10, 2e10, 3e10] }, { name: 'b', values: [4e10, 5e10, 6.5e10] }];
  const r = W.test(big, { period: 1e-300 });
  assert.equal(r.ok, false); assert.equal(r.reason, 'bad_period');
  const named = W.test([{ name: '2', values: [1, 2, 3] }, { values: [4, 5, 6] }], { period: 24 });
  assert.equal(named.ok, true); assert.equal(new Set(named.groups.map(g => g.name)).size, 2);
  const tight = W.test([{ name: 'a', values: [3, 3, 3] }, { name: 'b', values: [5, 6, 7] }], { period: 24 });
  assert.equal(tight.ok, true); assert.equal(tight.groups[0].kappa, null); assert.ok(tight.groups[1].kappa > 0);
});
