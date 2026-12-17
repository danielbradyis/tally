// Tests for catslope in results/clusteredcat.mjs: how fast a category changes over time, between groups, with repeated
// readings per subject (or holder). References: test/refs-catslope.json, made by test/make_refs_catslope.R (R 4.3.3,
// nnet, sandwich::vcovCL, clubSandwich CR2 on the whitened rows). Size under the null: test/catslope-sim.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../clusteredcat.mjs';
import { load as loadAll } from '../index.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';

const R = JSON.parse(readFileSync(new URL('./refs-catslope.json', import.meta.url)));
const C = await load(), dist = await loadDist(), TOL = 1e-7;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * (1 + Math.abs(b)), `${what}: ${a} vs ${b}`);
const ref = id => R.cases.find(c => c.id === id);
const cols = c => ({ grp: c.data.g, day: c.data.t, animal: c.data.id, cat: c.data.y });
const opts = (extra = {}) => ({ group: 'grp', time: 'day', subject: 'animal', outcome: 'cat', ...extra });
const holm = p => { const o = p.map((v, i) => i).sort((a, b) => p[a] - p[b]), out = []; let run = 0; o.forEach((i, r) => { run = Math.max(run, Math.min(1, (p.length - r) * p[i])); out[i] = run; }); return out; };
const mat = v => (Array.isArray(v) ? (Array.isArray(v[0]) ? v : [v]) : [[v]]);   // jsonlite drops a 1 x 1 or 1 x k matrix to a scalar or a vector

for (const c of R.cases)
  test(`${c.id}: ratios per unit time, CR2 SE, Bell-McCaffrey df, interval, P, Holm, HTZ, HC0 F and slopes against R`, () => {
    const r = C.catslope(cols(c), opts()), sparse = c.id === 'three-groups-4cat-unequal';   // a category in fewer than 3 subjects of a group: numbers, no P
    assert.equal(r.ok, true, r.reason); assert.equal(r.warnings.includes('sparse_category'), sparse);
    assert.ok(c.nnetGap < 1e-5 && c.lmCoefMax < 1e-10);
    assert.deepEqual([r.analysis, r.design, r.cluster, r.model.clusters, r.model.variance, r.model.estimand, r.effect.measure],
      ['category_slope', 'repeated_over_time', 'subject', c.G, 'cluster_robust_cr2', 'population_averaged', 'ratio_of_relative_risk_ratios_per_unit_time']);
    const K = c.groups.length, J = c.levels.length, rows = r.effect.contrasts;
    const coef = mat(c.coef), se = mat(c.seCr2), df = mat(c.df), hc0 = mat(c.seHc0), slope = mat(c.slope), dd = [].concat(c.designDf);
    assert.equal(rows.length, (K - 1) * (J - 1));
    rows.forEach(row => {
      const k = c.levels.indexOf(row.outcome[0]) - 1, a = c.groups.indexOf(row.of[0]) - 1, tq = dist.tInv(0.975, df[k][a]);
      assert.equal(row.of[1], c.groups[0]); assert.equal(row.outcome[1], c.levels[0]);
      near(row.logEstimate, coef[k][a], TOL, 'log ratio'); near(row.estimate, Math.exp(coef[k][a]), TOL, 'ratio');
      near(row.se, se[k][a], TOL, 'CR2 se'); near(row.df, df[k][a], TOL, 'df'); near(row.designDf, dd[a], TOL, 'design df'); near(row.seHc0, hc0[k][a], TOL, 'HC0 se'); near(row.seModel, mat(c.seModel)[k][a], TOL, 'model se');
      assert.equal(row.method, 'multinomial_cluster_cr2_t');
      if (sparse) { assert.deepEqual([row.ci, row.p, row.reason, row.resultClass, row.pHolm], [null, null, 'sparse_category', 'C7', undefined]); return; }
      near(row.ci[0], Math.exp(coef[k][a] - tq * se[k][a]), TOL, 'lower'); near(row.ci[1], Math.exp(coef[k][a] + tq * se[k][a]), TOL, 'upper');
      near(row.p, dist.tTwoSided(coef[k][a] / se[k][a], df[k][a]), TOL, 'p'); near(row.p, mat(c.pR)[k][a], TOL, 'p against R pt');
    });
    assert.equal(r.wald.ok, true); near(r.wald.value, c.waldF.F, TOL, 'HC0 F'); near(r.wald.p, c.waldF.p, TOL, 'HC0 F p'); assert.deepEqual(r.wald.df, [c.waldF.df1, c.waldF.df2]);
    r.slopes.forEach(s => near(s.logEstimate, slope[c.levels.indexOf(s.outcome[0]) - 1][c.groups.indexOf(s.group)], TOL, 'slope'));
    if (sparse) { assert.deepEqual([r.test, r.testReason, r.resultClass, r.joint.ok, r.joint.reason], [null, 'sparse_category', 'C7', false, 'sparse_category']); return; }
    if (rows.length > 1) {
      const adj = holm(rows.map(x => x.p));
      rows.forEach((row, i) => near(row.pHolm, adj[i], 1e-12, 'Holm'));
      near(r.test.p, Math.min(...adj), 1e-12, 'main P'); assert.equal(r.test.method, 'multinomial_cluster_cr2_t_holm_min'); assert.equal(r.test.value, null);
      assert.deepEqual(r.effect.family, { adjustment: 'holm', size: rows.length, of: 'each_group_against_control_each_category_against_reference', control: c.groups[0], reference: c.levels[0] });
      assert.equal(r.resultClass, r.test.p < 0.05 ? 'C0_difference' : 'C0_inconclusive');
    } else { near(r.test.p, rows[0].p, 1e-12, 'main P'); assert.equal(r.test.method, 'multinomial_cluster_cr2_t'); assert.equal(r.effect.family, undefined); }
    assert.equal(r.joint.ok, true); near(r.joint.value, c.htz.F, TOL, 'HTZ F'); near(r.joint.df[1], c.htz.df2, TOL, 'HTZ df'); near(r.joint.p, c.htz.p, TOL, 'HTZ p');
    assert.equal(r.slopes.length, K * (J - 1));
    assert.deepEqual(r.cautions, ['ratio_population_averaged', 'time_trend_assumed_linear', ...(J > 2 ? ['main_p_depends_on_reference'] : [])]);
  });

test('deliberate error: the plain HC0 SE on t(G - 1), the model SE and the HC0 F are not what the result reports', () => {
  const c = ref('two-groups-5-each'), r = C.catslope(cols(c), opts()), row = r.effect.contrasts[0];
  const wrongP = dist.tTwoSided(row.logEstimate / row.seHc0, c.G - 1);
  assert.ok(Math.abs(row.se - row.seHc0) > 1e-3 * row.se && Math.abs(row.se - row.seModel) > 1e-3 * row.se);
  assert.ok(Math.abs(row.p - wrongP) > 1e-4, 'the P is not the HC0 t(G - 1) P');
  assert.ok(Math.abs(r.test.p - r.wald.p) > 1e-4 && Math.abs(row.df - (c.G - 1)) > 0.5);
  assert.throws(() => near(row.se, mat(c.seHc0)[0][0], TOL, 'se'));     // the reference check itself fails on the wrong SE
});

test('the unit and origin of time: the ratio is per unit, the P does not move; calendar years fit', () => {
  const c = ref('three-groups-3cat'), d = cols(c), a = C.catslope(d, opts());
  const b = C.catslope({ ...d, day: d.day.map(v => 7 * v + 2000) }, opts());
  a.effect.contrasts.forEach((row, i) => { const o = b.effect.contrasts[i];
    near(o.logEstimate * 7, row.logEstimate, 1e-8, 'log ratio per week against per day'); near(o.se * 7, row.se, 1e-8, 'se'); near(o.seHc0 * 7, row.seHc0, 1e-8, 'HC0 se'); near(o.seModel * 7, row.seModel, 1e-8, 'model se');
    near(o.p, row.p, 1e-8, 'p'); near(o.df, row.df, 1e-7, 'df'); near(o.ci[0] ** 7, row.ci[0], 1e-7, 'lower'); });
  near(b.test.p, a.test.p, 1e-8, 'main P'); near(b.wald.value, a.wald.value, 1e-7, 'F'); near(b.joint.value, a.joint.value, 1e-7, 'HTZ');
  b.slopes.forEach((s, i) => near(s.logEstimate * 7, a.slopes[i].logEstimate, 1e-8, 'slope'));
  assert.deepEqual(a.groups[0].timeRange, [0, 6]);
});

test('control and reference: another control and another reference category give the matching ratios', () => {
  const c = ref('three-groups-3cat'), d = cols(c), a = C.catslope(d, opts()), b = C.catslope(d, opts({ control: 'B', reference: 'k2' }));
  assert.deepEqual([b.control, b.reference, b.groups[0].name, b.levels[0]], ['B', 'k2', 'B', 'k2']);
  const get = (r, g, k) => r.effect.contrasts.find(x => x.of[0] === g && x.outcome[0] === k).logEstimate;
  near(get(b, 'A', 'k1'), get(a, 'B', 'k2'), 1e-6, 'A against B, k1 against k2 = B against A, k2 against k1');
  near(get(b, 'C', 'k3'), (get(a, 'C', 'k3') - get(a, 'C', 'k2')) - (get(a, 'B', 'k3') - get(a, 'B', 'k2')), 1e-6, 'C against B, k3 against k2');
});

test('holder as the cluster, and subjects inside holders', () => {
  const c = ref('two-groups-3cat'), d = cols(c), a = C.catslope(d, opts());
  const h = C.catslope({ grp: d.grp, day: d.day, cage: d.animal, cat: d.cat }, { group: 'grp', time: 'day', holder: 'cage', outcome: 'cat' });
  assert.equal(h.ok, true); assert.equal(h.cluster, 'holder'); assert.equal(h.counts.holders, c.G); assert.equal(h.groups[0].holders, a.groups[0].subjects);
  assert.equal(h.test.p, a.test.p);
  // three animals a cage: the cage is the cluster
  const cage = d.animal.map(v => 'c' + Math.floor((Number(v.slice(1)) - 1) / 3)), both = C.catslope({ ...d, cage }, opts({ holder: 'cage' }));
  assert.equal(both.ok, true); assert.equal(both.cluster, 'holder'); assert.equal(both.model.clusters, 6); assert.ok(both.effect.contrasts[0].df < a.effect.contrasts[0].df);
  const bad = C.catslope({ ...d, cage: d.animal.map((v, i) => (v === 's1' ? 'c' + (i % 2) : 'c9')) }, opts({ holder: 'cage' }));
  assert.equal(bad.reason, 'subject_in_two_holders'); assert.deepEqual(bad.subjects, ['s1']);
});

test('no P: a category seen in fewer than 3 subjects of a group (sparse_category), or a df below 3 (too_few_effective_clusters)', () => {
  const make = (seed, reads) => { let s = seed; const u = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, y = [], g = [], t = [], id = [];
    reads.forEach((m, i) => { for (let k = 0; k < m; k++) { y.push(u() < 0.5 ? 'yes' : 'no'); g.push(i < reads.length / 2 ? 'ctl' : 'trt'); t.push(k); id.push(i); } });
    return C.catslope({ y, g, t, id }, { group: 'g', time: 't', subject: 'id', outcome: 'y' }); };
  const withheld = (r, why) => { const row = r.effect.contrasts[0];
    assert.equal(r.ok, true, r.reason); assert.deepEqual([r.test, r.testReason, r.resultClass], [null, why, 'C7']);
    assert.deepEqual([row.ci, row.p, row.reason, row.resultClass], [null, null, why, 'C7']); assert.ok(Number.isFinite(row.estimate) && Number.isFinite(row.se));
    assert.deepEqual([r.joint.ok, r.joint.reason], [false, why]); return row; };
  // 3 subjects a group, very unequal readings, every category in all 3 subjects: the Bell-McCaffrey df is 2.8
  const few = make(58, [14, 2, 2, 14, 2, 2]), row = withheld(few, 'too_few_effective_clusters');
  assert.ok(row.df < 3 && !few.warnings.includes('sparse_category') && Math.min(...few.groups.flatMap(g => g.subjectsWith)) >= 3);
  // 2 subjects in a group can never show a category in 3 subjects
  const two = make(5, [6, 6, 6, 6, 6]); withheld(two, 'sparse_category'); assert.ok(two.warnings.includes('sparse_category'));
  // the deliberate error for this rule: a category moved out of all but 2 subjects of a group turns a P into no P
  const c = ref('two-groups-3cat'), d = cols(c), ok = C.catslope(d, opts());
  assert.ok(ok.test && Math.min(...ok.groups.flatMap(g => g.subjectsWith)) >= 3);
  const firstTwo = new Set(), thin = { ...d, cat: d.cat.map((v, i) => { if (d.grp[i] !== 'B' || v !== 'k3') return v; if (firstTwo.size < 2) firstTwo.add(d.animal[i]); return firstTwo.has(d.animal[i]) ? v : 'k2'; }) };
  const t = C.catslope(thin, opts());
  assert.equal(Math.min(...t.groups.flatMap(g => g.subjectsWith)), 2); withheld(t, 'sparse_category');
});

test('refusals, each with its code', () => {
  const c = ref('two-groups-3cat'), d = cols(c), why = (data, o) => C.catslope(data, o).reason;
  assert.equal(why(null, opts()), 'bad_columns');
  assert.equal(why(d, opts({ time: 'nothing' })), 'bad_columns');
  assert.equal(why(d, { group: 'grp', time: 'day', outcome: 'cat' }), 'bad_columns');                      // neither subject nor holder
  assert.equal(why(d, opts({ holder: 'animal' })), 'bad_columns');                                         // one column named twice
  assert.equal(why({ ...d, day: d.day.slice(1) }, opts()), 'columns_differ_in_length');
  assert.equal(why({ ...d, cat: d.cat.map((v, i) => (i === 3 ? '' : v)) }, opts()), 'missing_values');
  assert.equal(why({ ...d, animal: d.animal.map((v, i) => (i === 3 ? null : v)) }, opts()), 'missing_values');
  assert.equal(why({ ...d, day: d.day.map((v, i) => (i === 3 ? '2' : v)) }, opts()), 'times_not_numbers');
  assert.equal(why({ ...d, day: d.day.map((v, i) => (i === 3 ? NaN : v)) }, opts()), 'times_not_numbers');
  assert.equal(why(d, opts({ sesoi: 0.9 })), 'bad_sesoi'); assert.equal(why(d, opts({ sesoi: Infinity })), 'bad_sesoi');
  const holed = d.day.slice(); delete holed[3]; assert.equal(why({ ...d, day: holed }, opts()), 'times_not_numbers');
  const holedCat = d.cat.slice(); delete holedCat[3]; assert.equal(why({ ...d, cat: holedCat }, opts()), 'missing_values');
  assert.equal(why({ ...d, grp: d.grp.map(() => 'A') }, opts()), 'wrong_number_of_groups');
  assert.equal(why({ ...d, cat: d.cat.map(() => 'k1') }, opts()), 'no_spread');
  assert.equal(why(d, opts({ control: 'Z' })), 'bad_control');
  assert.equal(why(d, opts({ reference: 'k9' })), 'bad_reference');
  const two = C.catslope({ ...d, grp: d.grp.map((v, i) => (i === 0 ? 'B' : v)) }, opts());
  assert.equal(two.reason, 'subject_in_two_groups'); assert.deepEqual(two.subjects, ['s1']);
  assert.equal(why({ grp: d.grp.map((v, i) => (i === 0 ? 'B' : v)), day: d.day, cage: d.animal, cat: d.cat }, { group: 'grp', time: 'day', holder: 'cage', outcome: 'cat' }), 'holder_in_two_groups');
  const flat = C.catslope({ ...d, day: d.day.map((v, i) => (d.grp[i] === 'B' ? 1 : v)) }, opts());
  assert.equal(flat.reason, 'time_has_no_variation'); assert.deepEqual(flat.in, ['B']); assert.equal(flat.resultClass, 'C7');
  const keep = i => ['s1', 's2', 's10', 's11'].includes(d.animal[i]), few = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.filter((_, i) => keep(i))]));
  const f = C.catslope(few, opts()); assert.equal(f.reason, 'fewer_than_5_subjects'); assert.equal(f.minimum, 5); assert.equal(f.resultClass, 'C7');
  assert.equal(why({ grp: few.grp, day: few.day, cage: few.animal, cat: few.cat }, { group: 'grp', time: 'day', holder: 'cage', outcome: 'cat' }), 'fewer_than_5_holders');
  // a group with fewer subjects than categories
  const keep2 = i => d.grp[i] === 'A' || ['s10', 's11'].includes(d.animal[i]), thin = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.filter((_, i) => keep2(i))]));
  const m = C.catslope(thin, opts()); assert.equal(m.reason, 'more_coefficients_than_clusters'); assert.deepEqual(m.df, [2, 10]);
  // a category never seen in one group: no finite ratio
  const sep = C.catslope({ ...d, cat: d.cat.map((v, i) => (d.grp[i] === 'B' && v === 'k3' ? 'k2' : v)) }, opts());
  assert.equal(sep.reason, 'separation'); assert.equal(sep.resultClass, 'C7');
});

test('warnings and checks: unequal readings, sparse category, few effective clusters, the design effect', () => {
  const c = ref('two-groups-4cat-dropout'), r = C.catslope(cols(c), opts());
  assert.ok(r.warnings.includes('readings_unequal'));
  const ch = Object.fromEntries(r.checks.map(x => [x.id, x]));
  assert.deepEqual(Object.keys(ch), ['design_effect', 'clusters_per_group', 'readings_per_cluster']);
  assert.equal(ch.clusters_per_group.value, 10); assert.ok(ch.readings_per_cluster.max >= 2 * ch.readings_per_cluster.min);
  near(ch.design_effect.value, Math.max(...r.effect.contrasts.map(x => (x.se / x.seModel) ** 2)), 1e-12, 'design effect');
  const s = ref('two-groups-5-each'), q = C.catslope(cols(s), opts());
  assert.ok(q.warnings.includes('few_effective_clusters') && q.effect.contrasts.some(x => x.df < 8));
  assert.deepEqual(q.sensitivity, { id: null, reason: 'none_fixed_in_advance' });
});

test('a time unit that cannot carry the ratio is refused; a long data set does not throw; ids 1 and "1" are one subject', () => {
  const c = ref('two-groups-3cat'), d = cols(c), base = C.catslope(d, opts());
  for (const f of [1e-6, 1e-3, 1e-320, 1e300]) { const r = C.catslope({ ...d, day: d.day.map(v => v * f) }, opts()); assert.deepEqual([r.ok, r.reason, r.resultClass], [false, 'time_unit_unusable', 'C7'], 'factor ' + f); }
  const ms = C.catslope({ ...d, day: d.day.map(v => v * 0.05) }, opts()); assert.equal(ms.ok, true); near(ms.test.p, base.test.p, 1e-8, 'P at a 20 times smaller unit');
  const rep = 3800, long = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Array.from({ length: v.length * rep }, (_, i) => v[i % v.length])]));
  const big = C.catslope(long, opts()); assert.equal(long.cat.length > 130000, true); assert.equal(big.ok, true, big.reason);
  near(big.effect.contrasts[0].logEstimate, base.effect.contrasts[0].logEstimate, 1e-6, 'repeated rows: the same ratio');
  const mixed = C.catslope({ ...d, animal: d.animal.map((v, i) => (i % 2 ? v.slice(1) : Number(v.slice(1)))) }, opts());
  assert.equal(mixed.ok ? mixed.model.clusters : 0, c.G);   // engine-fix-3a round 1: one subject by label, as icluster and R's factor() (was 2 * c.G)
});

test('one time per subject: a P, with the warning that time varies between subjects only', () => {
  const c = ref('two-groups-3cat'), d = cols(c), r = C.catslope({ ...d, day: d.animal.map(v => Number(v.slice(1)) % 4) }, opts());
  assert.equal(r.ok, true, r.reason); assert.ok(r.warnings.includes('time_varies_between_subjects_only'));
  assert.ok(!C.catslope(d, opts()).warnings.some(w => w.startsWith('time_varies')));
});

test('sesoi and one ratio: the class comes from the interval', () => {
  const c = ref('three-groups-binary'), d = cols(c), keep = d.grp.map(v => v !== 'C'), two = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.filter((_, i) => keep[i])]));
  const r = C.catslope(two, opts({ sesoi: 1.5 }));
  assert.equal(r.ok, true, r.reason); assert.equal(r.effect.contrasts.length, 1); assert.equal(r.resultClass, r.effect.contrasts[0].resultClass); assert.match(r.resultClass, /^C[1-6]$/);
  assert.equal(r.test.value, r.effect.contrasts[0].t); assert.deepEqual(r.cautions, ['ratio_population_averaged', 'time_trend_assumed_linear']);
});

test('the id in the index: catslope is mapped and never throws', async () => {
  const A = await loadAll(), c = ref('two-groups-3cat');
  const r = A.catslope(cols(c), opts());
  assert.equal(r.ok, true); near(r.effect.contrasts[0].logEstimate, mat(c.coef)[0][0], TOL, 'log ratio');
  for (const bad of [[undefined, undefined], [null, opts()], [{}, opts()], [cols(c), null], [{ ...cols(c), day: 'x' }, opts()], [{ ...cols(c), cat: cols(c).cat.map(() => ({})) }, opts()], [cols(c), opts({ control: {} })]])
    assert.equal(A.catslope(...bad).ok, false);
});
