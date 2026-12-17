// Job unit-polish (26 Nov 2026; Daniel, 26 Nov: "Yes, go ahead with the three fixes"). The three findings of the review
// of the group doors (scope page Q106): results say truthfully what unit they used.
//   (a) auc and qpcr normalise compare one value per unit of their own and tell Welch's test so (n = units, no word about
//       an unnamed unit inside);
//   (b) a log analysis on unit means says how the unit mean was formed;
//   (c) kstwo with no unit named gives the same warning as the other ten group doors.
// Reference: tally/docs/jobs/unit-polish/reference.py (SciPy 1.18.1 ttest_ind equal_var False and its interval;
// statsmodels 0.15.0 anova_oneway use_var unequal), stored in refs-unit-polish.json beside it.
// Numbers that must not change: old-values.json beside it, made at main 24d86bc69 before this job (make-old-values.mjs).
// Nested data: larvae inside cages (auc), technical wells inside biological samples (qpcr), larvae inside cages (logwelch).
// Run: node --test tally/engine/results/test/unit-polish.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load as loadAuc } from '../auc.mjs';
import { load as loadQpcr, createQpcr } from '../qpcr.mjs';
import { load } from '../index.mjs';
import { load as loadDist } from '../../distributions/module/tally_dist.mjs';

const read = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const REF = read('../../../docs/jobs/unit-polish/refs-unit-polish.json'), OLD = read('../../../docs/jobs/unit-polish/old-values.json');
const QR = read('../../../docs/jobs/partly-finish/d/refs-qpcr.json'), KS = read('./refs-kstwo.json'), GD = read('./refs-group-doors-units.json');
const A = await load(), U = await loadAuc(), Q = await loadQpcr();
const NO_UNIT = 'assumes_each_value_is_a_separate_unit', AVERAGED = 'rows_averaged_within_units', SHARED = 'unit_names_shared_between_groups_counted_as_separate_units';
const near = (a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol * (1e-300 + Math.abs(b)), `${what}: got ${a}, reference ${b}`);
const plain = v => JSON.parse(JSON.stringify(v));   // as stored in old-values.json
const sumOf = a => a.reduce((s, v) => s + v, 0);
// set to { todo: true } in step 0 (the fault recorded before its fix), {} from the step that fixes it
const T = { todo: true }, STEP1 = {}, STEP2 = {}, STEP3 = {};

// ================================================================ (a) auc
const O = { response: 'y', time: 't', subject: 'larva', group: 'diet' }, CAGE = { ...O, holder: 'cage' };
const welchIs = (w, x, what) => { near(w.test.value, x.t, 1e-10, what + ' t'); near(w.test.df, x.df, 1e-10, what + ' df'); near(w.test.p, x.p, 1e-8, what + ' p');
  near(w.effect.estimate, x.diff, 1e-10, what + ' difference'); near(w.effect.ci[0], x.ci[0], 1e-8, what + ' lower'); near(w.effect.ci[1], x.ci[1], 1e-8, what + ' upper'); };
const anovaIs = (w, x, what) => { near(w.test.value, x.F, 1e-10, what + ' F'); near(w.test.df[1], x.df[1], 1e-10, what + ' df2'); near(w.test.p, x.p, 1e-8, what + ' p'); };
for (const set of ['two', 'three']) {
  const c = REF.auc[set], is = set === 'two' ? welchIs : anovaIs;
  const larvae = c.auc.larvae.n, cages = c.auc.cages.n;
  test(`existing, auc, ${set} diets: larvae inside named cages are compared on the cage means (SciPy), n = cages`, () => {
    const r = U.auc(c.data, CAGE);
    assert.equal(r.ok, true, r.reason); assert.equal(r.unit, 'holder'); assert.deepEqual(r.counts.byGroup, cages); assert.equal(r.counts.subjects, sumOf(larvae));
    for (const key of ['auc', 'incremental']) { is(r.comparison[key], c[key].cages, key); assert.deepEqual(r.comparison[key].counts.byGroup, cages); assert.deepEqual(r.comparison[key].groups.map(g => g.n), cages); }
    assert.ok(sumOf(larvae) > sumOf(cages), 'the data are nested');
  });
  test(`existing, auc, ${set} diets: without a holder each larva is the unit (SciPy on the larvae), n = larvae`, () => {
    const r = U.auc(c.data, O);
    assert.equal(r.ok, true, r.reason); assert.equal(r.unit, 'subject'); assert.deepEqual(r.counts.byGroup, larvae);
    for (const key of ['auc', 'incremental']) is(r.comparison[key], c[key].larvae, key);
  });
  test(`auc, ${set} diets: the numbers are those of main 24d86bc69 exactly (cage and larva as the unit, both measures, group table, counts)`, () => {
    for (const [unit, o] of [['cage', CAGE], ['larva', O]]) {
      const r = U.auc(c.data, o), was = OLD.auc[set + '.' + unit];
      // The effect-size job added a standardised (Hedges g) block to each pair; every older field must still equal main 24d86bc69 exactly, so the new block is removed before comparing.
      const noStd = v => JSON.parse(JSON.stringify(v ?? null, (k, x) => (k === 'standardised' ? undefined : x)));
      for (const key of ['auc', 'incremental']) { assert.deepEqual(noStd(plain(r.comparison[key].test)), was[key].test, unit + ' ' + key); assert.deepEqual(noStd(plain(r.comparison[key].effect)), was[key].effect, unit + ' ' + key); }
      assert.deepEqual(noStd(plain(r.groups)), was.groups); assert.deepEqual(plain(r.counts), was.counts);
      assert.deepEqual(A.auc(c.data, o), r, 'the same through index.mjs');
    }
  });
  test(`auc, ${set} diets: the comparison inside says the unit: cages named, n = cages, never the larvae, no word about an unnamed unit`, STEP1, () => {
    const r = U.auc(c.data, CAGE);
    for (const key of ['auc', 'incremental']) {
      const w = r.comparison[key];
      assert.deepEqual(w.units, { stated: true, n: sumOf(cages), rows: sumOf(cages) }, key); assert.deepEqual(w.warnings, [], key);
    }
    assert.ok(!JSON.stringify(r).includes(NO_UNIT));
  });
  test(`auc, ${set} diets: without a holder the subject column is the unit named: n = larvae, said inside the comparison`, STEP1, () => {
    const r = U.auc(c.data, O);
    for (const key of ['auc', 'incremental']) { assert.deepEqual(r.comparison[key].units, { stated: true, n: sumOf(larvae), rows: sumOf(larvae) }, key); assert.deepEqual(r.comparison[key].warnings, [], key); }
  });
}
test('auc: a cage in two diets and a larva in two cages are still refused (the unit is never guessed)', () => {
  const d = REF.auc.two.data, first = d.cage[0], last = d.cage.length - 1;
  assert.equal(U.auc({ ...d, cage: d.cage.map((v, i) => (i === last ? first : v)) }, CAGE).reason, 'subject_in_two_holders');
  assert.equal(U.auc({ ...d, cage: d.cage.map(v => (v === d.cage[last] ? first : v)) }, CAGE).reason, 'holder_in_two_groups');
});

// ================================================================ (a) qpcr normalise
const input = wells => ({ wells, target: 'target', references: ['ref1', 'ref2'], control: 'ctrl' });
const WELLS = { two: QR.wells, three: [...QR.wells, ...QR.third] };
for (const set of ['two', 'three']) {
  const c = REF.qpcr[set], samples = sumOf(c.samples);
  test(`existing, qpcr, ${set} groups: technical wells inside samples: the test is the one on one value per sample (SciPy), n = samples`, () => {
    const r = Q.normalise(input(WELLS[set])), k = r.comparison;
    assert.equal(r.ok, true, r.reason); assert.equal(r.unit, 'biological_sample'); assert.equal(r.n.samples, samples); assert.equal(r.n.wells, c.wells); assert.ok(c.wells > samples, 'the data are nested');
    assert.deepEqual(r.groups.map(g => g.n), c.samples);
    if (set === 'two') { near(k.t, c.test.t, 1e-10, 't'); near(k.df, c.test.df, 1e-10, 'df'); near(k.p, c.test.p, 1e-8, 'p'); near(k.log2FoldChange, c.test.diff, 1e-10, 'log2 fold change');
      near(k.log2Ci[0], c.test.ci[0], 1e-8, 'lower'); near(k.log2Ci[1], c.test.ci[1], 1e-8, 'upper'); }
    else { near(k.F, c.test.F, 1e-10, 'F'); near(k.df2, c.test.df[1], 1e-10, 'df2'); near(k.p, c.test.p, 1e-8, 'p'); }
  });
  test(`qpcr, ${set} groups: the numbers are those of main 24d86bc69 exactly (every field the comparison had; the same through index.mjs)`, () => {
    for (const r of [Q.normalise(input(WELLS[set])), A.qpcr_normalise(input(WELLS[set]))]) {
      const was = OLD.qpcr[set], now = plain(r.comparison);
      // engine-fix-3a round 1: the residual shape check is not run below 4k samples per group (was W with p 0.2954 for two groups, 0.1209 for three)
      for (const key of Object.keys(was.comparison)) if (key === 'checks') { assert.deepEqual(now.checks.filter(c => c.id !== 'residual_shape'), was.comparison.checks.filter(c => c.id !== 'residual_shape'), key); assert.equal(now.checks.find(c => c.id === 'residual_shape').reason, 'too_few_per_group_for_shape'); }
        else assert.deepEqual(now[key], was.comparison[key], key);
      assert.deepEqual(plain(r.groups), was.groups); assert.deepEqual(plain(r.n), was.n);
    }
  });
  test(`qpcr, ${set} groups: the comparison says the unit: samples named, n = samples, never the wells (qpcr.mjs load and index.mjs)`, STEP1, () => {
    for (const r of [Q.normalise(input(WELLS[set])), A.qpcr_normalise(input(WELLS[set]))]) {
      assert.deepEqual(r.comparison.units, { stated: true, n: samples, rows: samples });
      assert.ok(!JSON.stringify(r).includes(NO_UNIT));
    }
  });
  test(`qpcr, ${set} groups: Welch's test is given the sample of every value and answers without the no-unit warning`, STEP1, async () => {
    const seen = [], spy = fn => (g, o) => { const r = fn(g, o); seen.push({ groups: g, result: r }); return r; };
    const P = createQpcr({ dist: await loadDist(), analyses: { welch: spy(A.welch), welchanova: spy(A.welchanova) } }), r = P.normalise(input(WELLS[set]));
    assert.equal(r.ok, true); assert.equal(seen.length, 1);
    const names = g => r.samples.filter(s => s.group === g).map(s => s.sample);
    for (const g of seen[0].groups) { assert.deepEqual(g.holders, names(g.name)); assert.equal(g.holders.length, g.values.length); assert.equal(new Set(g.holders).size, g.holders.length); }
    assert.deepEqual(seen[0].result.units, { stated: true, n: samples, rows: samples }); assert.deepEqual(seen[0].result.warnings, []);
  });
}
test('qpcr: one sample in two groups is still refused; a group with one sample still has no test (wells are never n)', () => {
  const two = WELLS.two.map((w, i) => (i === 0 ? { ...w, group: 'trt' } : w));
  assert.equal(Q.normalise(input(two)).reason, 'sample_in_two_groups');
  const keep = new Set(['ctrl1', ...WELLS.two.filter(w => w.group === 'trt').map(w => w.sample)]), r = Q.normalise(input(WELLS.two.filter(w => keep.has(w.sample))));
  assert.equal(r.ok, true); assert.deepEqual(r.comparison, { ok: false, reason: 'fewer_than_2_biological_samples_in_a_group' });
});

// ================================================================ (b) log analyses on unit means
const TWO = GD.two.groups, THREE = GD.three.groups, bare = g => g.map(q => ({ name: q.name, values: q.values }));
const MEANS = 'unit_mean_on_measured_scale_then_natural_log';
test('existing, logwelch: larvae in named cages, averaged: the cage mean on the measured scale, then the log (SciPy); not the mean of the logs', () => {
  const r = A.logwelch(TWO, { duplicates: 'average' }), x = REF.logwelch.meanThenLog, y = REF.logwelch.logThenMean;
  assert.equal(r.ok, true, r.reason); assert.equal(r.scale, 'log'); assert.deepEqual(r.units, { stated: true, n: sumOf(x.n), rows: sumOf(TWO.map(g => g.values.length)), averaged: true });
  near(r.test.value, x.t, 1e-10, 't'); near(r.test.df, x.df, 1e-10, 'df'); near(r.test.p, x.p, 1e-8, 'p'); near(r.effect.estimate, x.ratio, 1e-10, 'ratio');
  near(r.effect.ci[0], x.ratioCi[0], 1e-8, 'lower'); near(r.effect.ci[1], x.ratioCi[1], 1e-8, 'upper'); assert.deepEqual(r.counts.byGroup, x.n);
  assert.ok(Math.abs(r.test.value - y.t) > 1e-4 && Math.abs(r.effect.estimate - y.ratio) > 1e-5, 'the order of mean and log changes the answer');
  assert.deepEqual(plain({ test: r.test, effect: r.effect, groups: r.groups }), OLD.logwelch.averaged, 'the numbers of main 24d86bc69');
  assert.deepEqual(r.warnings, [AVERAGED, SHARED]);
});
test('logwelch, rows averaged within units: the result states how the unit mean was formed', STEP2, () => {
  const r = A.logwelch(TWO, { duplicates: 'average' });
  assert.equal(r.unitMeans, MEANS);
  assert.equal(A.logwelch(bare(TWO), { duplicates: 'average', holders: TWO.map(g => g.holders) }).unitMeans, MEANS, 'holders in the options');
  assert.equal(A.logwelchanova(THREE, { duplicates: 'average' }).unitMeans, MEANS); assert.equal(A.logbrownforsythe(THREE, { duplicates: 'average' }).unitMeans, MEANS);
});
test('the statement is given only when rows were averaged for a log analysis: not for one value per unit, no unit, the measured scale, or a refusal', () => {
  const one = TWO.map((g, i) => ({ name: g.name, values: GD.two.unitMeans[i], holders: GD.two.unitMeans[i].map((_, j) => 'cage ' + (j + 1)) }));
  for (const r of [A.logwelch(one), A.logwelch(one, { duplicates: 'average' }), A.logwelch(bare(TWO)), A.welch(TWO, { duplicates: 'average' }), A.welchanova(THREE, { duplicates: 'average' }), A.kstwo(TWO, { duplicates: 'average' })]) {
    assert.equal(r.ok, true, r.reason); assert.ok(!('unitMeans' in r), r.analysis);
  }
  const no = A.logwelch(TWO); assert.equal(no.reason, 'units_repeated'); assert.ok(!('unitMeans' in no));
  const neg = A.logwelch(TWO.map((g, i) => (i ? g : { ...g, values: g.values.map(v => -v) })), { duplicates: 'average' }); assert.equal(neg.reason, 'log_needs_positive_values'); assert.ok(!('unitMeans' in neg));
});

// ================================================================ (c) kstwo with no unit named
const G = d => Object.entries(d).map(([name, values]) => ({ name, values }));
test('existing, kstwo: with no unit named D and p are SciPy\'s and the result says no unit was stated; a named unit gives no warning', () => {
  for (const [name, c] of Object.entries(KS.cases)) {
    const r = A.kstwo(G(c.data));
    assert.equal(r.ok, true, name); near(r.test.value, c.D, 1e-10, name + ' D'); if (r.test.method === 'exact') near(r.test.p, c.exact.p, 1e-8, name + ' p');
    assert.deepEqual(r.units, { stated: false, n: null, rows: c.n[0] + c.n[1] });
  }
  const c = KS.cases.small_no_ties, named = A.kstwo(G(c.data).map(g => ({ ...g, holders: g.values.map((_, i) => g.name + i) })));
  assert.deepEqual(named.units, { stated: true, n: c.n[0] + c.n[1], rows: c.n[0] + c.n[1] }); assert.deepEqual(named.warnings, []); near(named.test.p, c.exact.p, 1e-8, 'p');
});
test('kstwo: every test number is that of main 24d86bc69 exactly (all reference data sets, exact and asymptotic)', () => {
  for (const [name, c] of Object.entries(KS.cases)) {
    assert.deepEqual(plain(A.kstwo(G(c.data)).test), OLD.kstwo[name].auto, name); assert.deepEqual(plain(A.kstwo(G(c.data), { method: 'asymptotic' }).test), OLD.kstwo[name].asymptotic, name);
  }
});
test('kstwo, no unit named: the same warning as the other ten group doors, after the test\'s own', STEP3, () => {
  assert.deepEqual(A.kstwo(G(KS.cases.small_no_ties.data)).warnings, [NO_UNIT]);
  assert.deepEqual(A.kstwo(G(KS.cases.ties_between_groups.data)).warnings, ['ties_between_groups_p_conservative', NO_UNIT]);
  assert.deepEqual(A.kstwo(G(KS.cases.ties_between_groups.data), { method: 'asymptotic' }).warnings, ['ties_between_groups', NO_UNIT]);
  const rows = bare(TWO);
  for (const id of ['welch', 'mannwhitney', 'levene', 'bartlett', 'brownforsythe', 'kstwo']) { const r = A[id](rows); assert.equal(r.ok, true, id); assert.equal(r.warnings[r.warnings.length - 1], NO_UNIT, id); assert.equal(r.units.stated, false, id); }
  // a refusal carries no warning
  assert.ok(!('warnings' in A.kstwo([rows[0], { name: 'none', values: [] }])));
});

// ================================================================ fix round (review of 26 Nov): two faults, each a test before its fix
// 1. auc tells its units apart by the exact text of the id ('m1' and 'm1 ' are two subjects, as on main); the unit reader of
//    the group doors trims. The labels given to the test must keep auc's own identity: the comparison is never refused for
//    ids auc itself counted as different, an id of one space is not "missing", and no shared-name warning appears.
const curvesOf = (ids, cages) => { const D = { larva: [], diet: [], t: [], y: [], ...(cages ? { cage: [] } : {}) };
  ids.forEach(([id, g], k) => [0, 1, 2].forEach(t => { D.larva.push(id); D.diet.push(g); D.t.push(t); D.y.push(t * (k + 1) + (g === 'b' ? 3 : g === 'c' ? 5 : 0) + (k % 2) + 0.3 * ((k * 7) % 5)); if (cages) D.cage.push(cages[k]); }));
  return D; };
const CLEAN = { two: [['m1', 'a'], ['m2', 'a'], ['m3', 'a'], ['m4', 'b'], ['m5', 'b'], ['m6', 'b']], three: [['m1', 'a'], ['m2', 'a'], ['m3', 'a'], ['m4', 'b'], ['m5', 'b'], ['m6', 'b'], ['m7', 'c'], ['m8', 'c'], ['m9', 'c']] };
const renamed = (list, map) => list.map(([id, g]) => [id in map ? map[id] : id, g]);
const ODD = [['the same id with a space after it, in one group', { m2: 'm1 ' }], ['an id of one space', { m1: ' ' }], ['the same id with a space after it, in another group', { m4: 'm1 ' }], ['spaces before and after', { m2: ' m1', m3: 'm1  ', m5: ' m4 ' }]];
for (const set of ['two', 'three']) for (const [what, map] of ODD) for (const path of ['subject', 'holder']) {
  test(`auc, ${set} groups, ${path} as the unit, ${what}: counted as auc counts them, the same answer as with plain ids, both measures`, () => {
    const clean = CLEAN[set], odd = renamed(clean, map), n = clean.length, cagesOf = list => list.map(([id]) => (id.trim() === '' ? ' ' : id.replace('m', 'c')));
    const o = path === 'holder' ? CAGE : O;
    // holder path: the larvae keep plain ids and the cages carry the odd ones (one larva a cage, so the numbers are the same)
    const r = path === 'holder' ? U.auc(curvesOf(clean, cagesOf(odd)), o) : U.auc(curvesOf(odd), o);
    const want = path === 'holder' ? U.auc(curvesOf(clean, cagesOf(clean)), o) : U.auc(curvesOf(clean), o);
    assert.equal(r.ok, true, r.reason); assert.equal(want.ok, true); assert.deepEqual(r.counts.byGroup, set === 'two' ? [3, 3] : [3, 3, 3]);
    for (const key of ['auc', 'incremental']) {
      const w = r.comparison[key], x = want.comparison[key];
      assert.equal(w.ok, true, key + ': ' + w.reason); assert.deepEqual(w.test, x.test, key); assert.deepEqual(w.effect, x.effect, key);
      assert.deepEqual(w.units, { stated: true, n, rows: n }, key); assert.deepEqual(w.warnings, [], key); assert.deepEqual(w.counts.byGroup, r.counts.byGroup, key);
      // the answer is the test on the areas alone
      const bareTest = A[set === 'two' ? 'welch' : 'welchanova'](r.groups.map(g => ({ name: g.name, values: (path === 'holder' ? r.holders : r.subjects).filter(s => s.group === g.name).map(s => s[key]) })));
      assert.deepEqual(w.test, bareTest.test, key + ' against the test on the areas');
    }
    assert.deepEqual(r.test, want.test);
  });
}
// 2. the statement about log unit means is made only by a door that takes logs
test('unitMeans: a door that takes no logs never states it, whatever options.log says (mannwhitney, kstwo, kruskal); the doors that take logs do', () => {
  for (const [id, g] of [['mannwhitney', TWO], ['kstwo', TWO], ['kruskal', THREE]]) {
    const r = A[id](g, { duplicates: 'average', log: true }), plainRun = A[id](g, { duplicates: 'average' });
    assert.equal(r.ok, true, id); assert.ok(!('unitMeans' in r), id + ' takes no logs'); assert.deepEqual(r, plainRun, id + ': log is not an option of this door');
  }
  for (const [id, g, o] of [['welch', TWO, {}], ['welchanova', THREE, {}], ['dunnettt3', THREE, {}], ['tamhanet2', THREE, {}], ['brownforsythe', THREE, {}], ['levene', TWO, {}], ['bartlett', THREE, {}]]) {
    const r = A[id](g, { ...o, duplicates: 'average', log: true });
    assert.equal(r.ok, true, id + ' ' + r.reason); assert.equal(r.scale, 'log', id); assert.equal(r.unitMeans, MEANS, id);
    assert.ok(!('unitMeans' in A[id](g, { ...o, duplicates: 'average' })), id + ' on the measured scale');
  }
});
