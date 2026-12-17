// Batch 6 (25 Nov 2026): the eighteen ids of the eight batch 6 files at the front door (index.mjs). The numbers are
// tested in ../../multivariate/test/nmds.test.mjs and mardia.test.mjs, popgen.test.mjs, crossval.test.mjs,
// ../../qc/test/tolerance.test.mjs, ../../resampling/test/bayesfactors.test.mjs, ../../mixed/test/heritability.test.mjs
// and ../../survival/test/tobit.test.mjs; here: registration (this file fails when any of the eight files, or any of
// its ids, is missing from index.mjs), other spellings, that the front door gives the same numbers as the file called
// directly, and that a refused or broken input comes back as the usual refusal { ok: false, analysis, reason }, never
// a throw and never NaN. Run: node --test engine/results/test/batch6-ids.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { load as loadBoost } from '../../distributions/module/tally_dist.mjs';
import { createNmds } from '../../multivariate/nmds.mjs';
import { createMardia } from '../../multivariate/mardia.mjs';
import * as popgen from '../popgen.mjs';
import { createCrossval, calibrationCurve } from '../crossval.mjs';
import { createTolerance } from '../../qc/tolerance.mjs';
import * as bayes from '../../resampling/bayesfactors.mjs';
import { createHeritability } from '../../mixed/heritability.mjs';
import { createTobit } from '../../survival/tobit.mjs';

const A = await load();
// the eight files -> the part each is loaded as -> its ids
const FILES = {
  'multivariate/nmds.mjs': ['nmds', ['nmds', 'nmdsstress']],
  'multivariate/mardia.mjs': ['mardia', ['mardia']],
  'results/popgen.mjs': ['popgen', ['heterozygosity', 'fst', 'amova']],
  'results/crossval.mjs': ['crossval', ['crossvalidation', 'calibration']],
  'qc/tolerance.mjs': ['tolerance', ['tolerance', 'tolerancenonparametric', 'tolerancefactors', 'tolerancesamplesize']],
  'resampling/bayesfactors.mjs': ['bayesfactors', ['bfanova', 'bfregression', 'bfcorrelation', 'bfproportion']],
  'mixed/heritability.mjs': ['heritability', ['heritability']],
  'survival/tobit.mjs': ['tobit', ['tobit']],
};
const IDS = Object.fromEntries(Object.values(FILES).flatMap(([part, ids]) => ids.map(id => [id, part])));
const SPELLINGS = { non_metric_mds: 'nmds', nmds_stress: 'nmdsstress', mardia_test: 'mardia', expected_heterozygosity: 'heterozygosity', f_st: 'fst', molecular_variance: 'amova',
  k_fold: 'crossvalidation', cross_validation: 'crossvalidation', calibration_curve: 'calibration', tolerance_interval: 'tolerance', tolerance_nonparametric: 'tolerancenonparametric',
  tolerance_factors: 'tolerancefactors', tolerance_sample_size: 'tolerancesamplesize', bf_anova: 'bfanova', bf_regression: 'bfregression', bf_correlation: 'bfcorrelation',
  bf_proportion: 'bfproportion', broad_sense_heritability: 'heritability', censored_regression: 'tobit' };
const noNaN = (r, what) => assert.ok(!/NaN|Infinity/.test(JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v))), what + ': NaN or Infinity');

test('each of the eight batch 6 files is a loaded part and every one of its ids is registered, with the other spellings', () => {
  assert.equal(Object.keys(FILES).length, 8); assert.equal(Object.keys(IDS).length, 18);
  for (const [file, [part, ids]] of Object.entries(FILES)) {
    assert.ok(A.parts[part], `${file}: part ${part} is not loaded`);
    for (const id of ids) {
      assert.ok(META[id], `${id} (${file}) is not registered`);
      assert.equal(META[id].part, part, id); assert.equal(typeof A.parts[part][META[id].fn], 'function', id); assert.equal(typeof A[id], 'function', id);
      assert.ok(A.ids.includes(id), id);
    }
    // nothing else claims the part
    assert.deepEqual(Object.keys(META).filter(id => META[id].part === part).sort(), ids.slice().sort(), file);
  }
  assert.deepEqual(A.unavailable, []);
  for (const [alias, id] of Object.entries(SPELLINGS)) { assert.equal(ALIASES[alias], id); assert.strictEqual(A[alias], A[id]); }
});

// small inputs, one accepted call for each id: [input, options]
const D = [[0, 1.2, 2.9, 4.1, 5.3], [1.2, 0, 2.1, 3.3, 4.6], [2.9, 2.1, 0, 1.7, 2.8], [4.1, 3.3, 1.7, 0, 1.4], [5.3, 4.6, 2.8, 1.4, 0]];
const PTS = [[0, 0], [1, 0.2], [2.5, 0.1], [4, -0.3], [5, 0.4]];
const X = [[1.1, 2.0], [2.3, 1.4], [3.0, 5.2], [4.4, 3.1], [5.2, 6.3], [6.1, 4.0], [7.7, 8.1], [8.0, 6.6], [9.4, 7.2], [3.3, 9.0]];
const GENO = [[0, 1, 2], [1, 1, 0], [0, 2, 1], [1, 0, 1], [2, 1, 2], [2, 2, 1], [1, 2, 2], [2, 1, 0]], POP = ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'];
const HAP = [[0, 0, 1, 0], [0, 1, 1, 0], [0, 0, 1, 1], [0, 0, 0, 0], [1, 1, 0, 1], [1, 0, 0, 1], [1, 1, 0, 0], [1, 1, 1, 1]];
const Y = [1.2, 2.9, 2.2, 4.8, 4.1, 6.9, 6.2, 8.4, 8.8, 10.9, 9.7, 12.5], XR = Y.map((v, i) => [i + ((i * 7) % 5) / 10]), FOLD = Y.map((_, i) => 1 + (i % 3));
const VALUES = [10.1, 9.8, 10.4, 10.9, 9.5, 10.2, 10.0, 10.6, 9.9, 10.3];
const TRIAL = { G: [], B: [], y: [] };
for (let g = 0; g < 5; g++) for (let b = 0; b < 3; b++) { TRIAL.G.push('g' + g); TRIAL.B.push('b' + b); TRIAL.y.push(50 + 3 * g - 2 * b + ((g * 7 + b * 5) % 4) * 0.6); }
const TY = [0, 0, 1.3, 0.4, 2.2, 0, 3.1, 2.7, 4.0, 0, 3.6, 5.2, 1.1, 4.8], TX = { dose: [0.1, 0.4, 1.2, 0.9, 1.8, 0.2, 2.5, 2.0, 3.1, 0.6, 2.8, 3.9, 1.1, 3.5] };
const CALLS = {
  nmds: [D], nmdsstress: [{ distances: D, points: PTS }], mardia: [X],
  heterozygosity: [{ genotypes: GENO, population: POP }], fst: [{ genotypes: GENO, population: POP }], amova: [{ haplotypes: HAP, population: POP }, { seed: 3, permutations: 99 }],
  crossvalidation: [{ y: Y, x: XR, fold: FOLD }], calibration: [{ probability: [0.1, 0.3, 0.35, 0.6, 0.8, 0.9], y: [0, 0, 1, 1, 0, 1] }],
  tolerance: [VALUES], tolerancenonparametric: [{ values: VALUES }, { coverage: 0.5, confidence: 0.9 }], tolerancefactors: [{ n: 10 }], tolerancesamplesize: [{ coverage: 0.9 }, { confidence: 0.9 }],
  bfanova: [[{ name: 'ctl', values: [5.1, 4.8, 5.6, 5.0] }, { name: 'low', values: [5.9, 6.4, 5.7, 6.1] }, { name: 'high', values: [7.2, 6.8, 7.5, 6.9] }]],
  bfregression: [{ y: Y, x: { x: XR.map(r => r[0]) } }], bfcorrelation: [{ x: XR.map(r => r[0]), y: Y }], bfproportion: [{ successes: 7, trials: 20 }],
  heritability: [TRIAL, { response: 'y', genotype: 'G', random: ['B'] }], tobit: [{ y: TY, x: TX }, { left: 0 }],
};

test('an accepted call through the front door names its id as the analysis; no NaN; JSON round trip', () => {
  assert.deepEqual(Object.keys(CALLS).sort(), Object.keys(IDS).sort());
  for (const [id, args] of Object.entries(CALLS)) {
    const r = A[id](...args);
    assert.equal(r.ok, true, `${id}: ${r.reason} ${r.detail || ''}`); assert.equal(r.analysis, id); assert.ok(Array.isArray(r.warnings), id);
    noNaN(r, id);
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r, id + ': JSON round trip');
  }
});

test('the front door gives the result of the file called directly, with ok and analysis added', async () => {
  const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist = await loadDist(), boost = await loadBoost();
  const N = createNmds({ la }), M = createMardia({ la, dist }), C = createCrossval({ la }), T = createTolerance({ dist: boost }), H = createHeritability({ la, dist }), TB = createTobit({ dist });
  const direct = {
    nmds: N.nmds(D), nmdsstress: N.nmdsStress(D, PTS), mardia: M.mardia(X),
    heterozygosity: popgen.heterozygosity(GENO, POP), fst: popgen.fst(GENO, POP), amova: popgen.amova(HAP, POP, { seed: 3, permutations: 99 }),
    crossvalidation: C.kfold(Y, XR, FOLD), calibration: calibrationCurve(CALLS.calibration[0].probability, CALLS.calibration[0].y),
    tolerance: T.normal(VALUES), tolerancenonparametric: T.nonparametric(VALUES, { coverage: 0.5, confidence: 0.9 }), tolerancefactors: T.factors(10, 0.95, 0.95), tolerancesamplesize: T.smallestN(0.9, 0.9),
    bfanova: bayes.anova({ ctl: [5.1, 4.8, 5.6, 5.0], low: [5.9, 6.4, 5.7, 6.1], high: [7.2, 6.8, 7.5, 6.9] }),
    bfregression: bayes.regression(Y, { x: XR.map(r => r[0]) }), bfcorrelation: bayes.correlation(XR.map(r => r[0]), Y), bfproportion: bayes.proportion(7, 20),
    heritability: H.heritability(TRIAL, { response: 'y', genotype: 'G', random: ['B'] }), tobit: TB.tobit(TY, TX, { left: 0 }),
  };
  assert.deepEqual(Object.keys(direct).sort(), Object.keys(IDS).sort());
  for (const [id, want] of Object.entries(direct)) {
    assert.equal(want.error, undefined, id + ' refused when called directly');
    assert.deepEqual(A[id](...CALLS[id]), { ok: true, analysis: id, ...want }, id);
  }
  assert.deepEqual(A.bfanova(CALLS.bfanova[0]).groupNames, ['ctl', 'low', 'high']);
});

test('the unit comes through: with the data or in the options, and rows that share a unit are refused or averaged, never counted twice', () => {
  const unit = VALUES.map((_, i) => 'u' + (i % 5));
  for (const r of [A.tolerance({ values: VALUES, unit }), A.tolerance(VALUES, { unit }), A.tolerancenonparametric({ values: VALUES, unit })]) {
    assert.equal(r.ok, false); assert.equal(r.reason, 'several_values_per_unit_values_are_not_independent'); assert.equal(r.units, 5); assert.equal(r.values, 10);
  }
  assert.equal(A.tolerance({ values: VALUES, unit: VALUES.map((_, i) => 'u' + i) }).units, 10);
  // Mardia: rows of one unit are averaged first and n is the number of units
  const m = A.mardia({ matrix: X, unit: ['a', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] });
  assert.equal(m.ok, true); assert.equal(m.n, 9); assert.equal(m.rows, 10); assert.ok(m.warnings.includes('rows_averaged_within_units'));
  // cross-validation: a unit split between folds is refused
  const cv = A.crossvalidation({ y: Y, x: XR, fold: FOLD, unit: Y.map((_, i) => 'cage ' + Math.floor(i / 2)) });
  assert.equal(cv.ok, false); assert.equal(cv.reason, 'input_refused'); assert.match(cv.detail, /unit/);
  // population genetics: the same individual in two rows is refused
  const pg = A.fst({ genotypes: GENO, population: POP, individual: ['i1', 'i1', 'i3', 'i4', 'i5', 'i6', 'i7', 'i8'] });
  assert.equal(pg.ok, false); assert.match(pg.detail, /appears in more than one row/);
  // Tobit, Bayes factors: several rows of one unit are refused; groups as [{ name, values, units }] carry their units
  assert.equal(A.tobit({ y: TY, x: TX, unit: TY.map((_, i) => i % 7) }, { left: 0 }).reason, 'several_values_per_unit_values_are_not_independent');
  assert.equal(A.bfcorrelation({ x: XR.map(r => r[0]), y: Y, unit: Y.map(() => 'one') }).ok, false);
  const g = CALLS.bfanova[0].map((e, j) => ({ ...e, units: e.values.map((_, i) => 'cage ' + (j * 2 + (i % 2))) }));
  assert.equal(A.bfanova(g).ok, false);
  assert.equal(A.bfanova(CALLS.bfanova[0].map((e, j) => ({ ...e, units: e.values.map((_, i) => 'animal ' + j + '.' + i) }))).units, 12);
  // heritability: rows of one plot are averaged, n is the number of plots
  const twice = { G: [...TRIAL.G, ...TRIAL.G], B: [...TRIAL.B, ...TRIAL.B], y: [...TRIAL.y, ...TRIAL.y.map(v => v + 0.2)], plot: [...TRIAL.G.map((gn, i) => gn + TRIAL.B[i]), ...TRIAL.G.map((gn, i) => gn + TRIAL.B[i])] };
  const h = A.heritability(twice, { response: 'y', genotype: 'G', random: ['B'], plot: 'plot' });
  assert.equal(h.ok, true); assert.equal(h.n, 15); assert.equal(h.rows, 30);
});

test('a refusal the file gives: by its code, or by its message as detail with the reason input_refused', () => {
  assert.deepEqual(A.tolerance([4]), { ok: false, analysis: 'tolerance', reason: 'too_few_values', n: 1, needed: 2 });
  assert.equal(A.bfproportion({ successes: 3, trials: 0 }).reason, 'no_trials');
  assert.equal(A.heritability(null, {}).reason, 'needs_data_a_response_column_and_a_genotype_column');
  assert.equal(A.tobit({ y: [0, 0, 0], x: {} }, { left: 0 }).reason, 'every_value_is_at_a_limit_nothing_to_estimate_from');
  const one = A.fst({ genotypes: GENO, population: POP.map(() => 'a') });
  assert.deepEqual(Object.keys(one), ['ok', 'analysis', 'reason', 'detail']); assert.equal(one.reason, 'input_refused'); assert.match(one.detail, /^fst: FST compares populations/);
  assert.match(A.nmds([[0, 1], [1, 0]]).detail, /at least three objects/); assert.match(A.mardia([[1, 2], [2, 4], [3, 6], [4, 8], [5, 10]]).detail, /./);
  assert.equal(A.mardia([[1, 2], [2, 4], [3, 6], [4, 8], [5, 10]]).reason, 'input_refused');
  assert.equal(A.amova({ distances: [[0, 1], [1, 0]], population: ['a', 'b'] }).reason, 'input_refused');
});

test('refused and broken inputs: the usual refusal shape with the id and a reason, never a throw, never NaN', () => {
  const bad = [undefined, null, 0, 'x', [], {}, [null], [[1, 2], [3]], [[1, 2], [3, 4]], [[1, NaN], [3, 4]], [[0, 0], [0, 0]], [-1, 2], [1e308, 1e308], [[0, 1e308], [1e308, 0]], { matrix: 'x' }, { matrix: [[1, 2], [1, 2], [1, 2]] },
    { distances: [[0, 1, 2], [1, 0, 1], [2, 1, 0]] }, { distances: [[0, 1, 1], [1, 0, 1], [1, 1, 0]], points: [[0], [0], [0]] }, { distances: D, points: 'x' }, { distances: D, population: ['a', 'a', 'b', 'b', 'b'] },
    { genotypes: [[0, 1], [3, 1]], population: ['a', 'b'] }, { genotypes: [[null, null], [null, null]], population: ['a', 'b'] }, { genotypes: GENO, population: POP.map(() => 'a') }, { genotypes: GENO },
    { haplotypes: HAP, population: POP.map((_, i) => i) }, { haplotypes: [[0], [0], [0], [0]], population: ['a', 'a', 'b', 'b'] }, { y: Y }, { y: Y, x: XR, fold: Y.map(() => 1) }, { y: [1, 1, 1, 1], x: [[1], [2], [3], [4]], fold: [1, 1, 2, 2] },
    { y: [0, 1, 0, 1], x: [[1], [1], [1], [1]], fold: [1, 1, 2, 2] }, { y: ['a', 'b'], x: { x: [1, 2] } }, { x: [1, 2, 3], y: [1, 2, 3] }, { x: [1, 1, 1, 1], y: [1, 2, 3, 4] }, { x: [1, 2], y: [1] },
    { probability: [2, -1], y: [0, 1] }, { probability: [0.2, 0.4], y: [1, 1] }, { values: [1, 1, 1, 1] }, { values: [1e308, -1e308, 1e308] }, { values: ['x'] }, { values: [1, 2], unit: ['a'] },
    { n: 1 }, { n: 5, coverage: 2 }, { n: 1e9, coverage: 0.999999, confidence: 0.999999 }, { coverage: 1 }, { successes: 3, trials: 2 }, { successes: 1.5, trials: 3 }, { successes: 1e6, trials: 2e6 },
    [{ name: 'a', values: [1, 2, 3] }], [{ name: 'a', values: [1, 1] }, { name: 'b', values: [1, 1] }], [{ name: 'a', values: 'x' }, { name: 'a' }], [{ name: 'a', values: [1e308, -1e308] }, { name: 'b', values: [0, 1] }],
    { G: ['a', 'a', 'b'], y: [1, 2, 3] }, { G: ['a', 'a', 'b', 'b'], B: [1, 2, 1, 2], y: [1, 1, 1, 1] }, { G: ['a', 'b'], B: [1, 2], y: [1, 'x'] }, TRIAL, { y: TY }, { y: [1, 2, 3, 4, 5, 6], x: { a: [1, 1, 1, 1, 1, 1] } }, { y: [1, 2, 3], x: 5 }];
  const options = [undefined, null, { level: 7 }, { k: 2 }, { k: 1, seed: 'x', randomStarts: 2 }, { ties: 'x' }, { ploidy: 1 }, { ploidy: 3 }, { model: 'logistic' }, { bins: 0 }, { coverage: 0, confidence: 1 }, { rscale: -1 }, { rscale: 'wide', p0: 0 },
    { response: 'y', genotype: 'G' }, { response: 'y', genotype: 'G', random: ['B', 'B'] }, { response: 'y', genotype: 'G', random: ['nothing'] }, { left: 2, right: 1 }, { left: 0, unit: [1] }, { permutations: 0 }, { input: 'x' }, { unit: 5 }];
  let calls = 0;
  for (const id of Object.keys(IDS)) for (const input of bad) for (const o of options) {
    let r;
    assert.doesNotThrow(() => { r = A[id](input, o); }, id);
    calls++;
    const said = `${id}: ${JSON.stringify(input)} ${JSON.stringify(o)}`;
    assert.equal(typeof r, 'object'); assert.equal(typeof r.ok, 'boolean', id);
    assert.ok(r.reason !== 'internal_error', `${said} gave ${r.detail}`);
    assert.equal(r.analysis, id, said);
    if (!r.ok) { assert.equal(typeof r.reason, 'string', id); assert.ok(/^[a-z0-9_]+$/.test(r.reason), id + ': ' + r.reason); assert.equal(r.error, undefined, said); } else assert.ok(Array.isArray(r.warnings), said);
    noNaN(r, said);
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r, said + ': JSON round trip');
  }
  assert.equal(calls, 18 * bad.length * options.length);
});

// Review of the registration, row 2 (tally/docs/jobs/batch6-register/REVIEW.md): bfanova replaced group names that
// were whole numbers (doses) or repeated by '1', '2', '3'. The names the user gave must come back, whatever they are.
test('review row 2: bfanova keeps the group names given (dose names, repeated, empty, __proto__, not text; an empty group dropped)', () => {
  const v = [[1, 2, 3.5], [4, 5, 7], [8, 9, 11]], named = names => names.map((name, i) => ({ name, values: v[i] }));
  const plain = bayes.anova(v);
  const same = (r, names) => { assert.equal(r.ok, true, r.reason); assert.deepEqual(r.groupNames, names); assert.deepEqual(r, { ok: true, analysis: 'bfanova', ...plain, groupNames: names }); };
  same(A.bfanova(named(['100', '0', '10'])), ['100', '0', '10']);            // doses
  same(A.bfanova(named(['a', 'a', 'b'])), ['a', 'a', 'b']);                  // repeated
  same(A.bfanova(named(['', 'x', ''])), ['', 'x', '']);                      // empty text
  same(A.bfanova(named(['__proto__', 'constructor', 'toString'])), ['__proto__', 'constructor', 'toString']);
  same(A.bfanova(named([100, 0, 10])), [100, 0, 10]);                        // numbers stay numbers
  same(A.bfanova(named([undefined, null, 'c'])), ['1', '2', 'c']);           // no name: the position, as for plain lists
  same(A.bfanova(v), ['1', '2', '3']); same(A.bfanova({ low: v[0], mid: v[1], high: v[2] }), ['low', 'mid', 'high']);
  // an empty group is dropped: the names of the groups kept, by their place in the input
  const four = A.bfanova([{ name: '100', values: v[0] }, { name: '50', values: [null, ''] }, { name: '0', values: v[1] }, { name: '10', values: v[2] }]);
  assert.equal(four.ok, true); assert.deepEqual(four.groupNames, ['100', '0', '10']); assert.equal(four.groups, 3); assert.equal(four.bf10, plain.bf10);
  // units still travel with their group, and the names are still the user's
  const u = A.bfanova(named(['100', '0', '10']).map((e, j) => ({ ...e, units: e.values.map((_, i) => 'animal ' + j + '.' + i) })));
  assert.deepEqual(u.groupNames, ['100', '0', '10']); assert.equal(u.units, 9);
  assert.equal(A.bfanova(named(['100', '0', '10']).map(e => ({ ...e, units: e.values.map(() => 'cage 1') }))).ok, false);
});

// Review of the registration, row 10: coverage and confidence given with the values were ignored without a word.
test('review row 10: tolerance and tolerancenonparametric read coverage and confidence from the input as well as from the options', () => {
  const T = A.parts.tolerance;
  for (const id of ['tolerance', 'tolerancenonparametric']) {
    const inInput = A[id]({ values: VALUES, coverage: 0.5, confidence: 0.9 }), inOptions = A[id](VALUES, { coverage: 0.5, confidence: 0.9 });
    assert.equal(inInput.ok, true); assert.equal(inInput.coverage, 0.5); assert.equal(inInput.confidence, 0.9);
    assert.deepEqual(inInput, inOptions, id);
    assert.notDeepEqual(inInput.twoSided, A[id](VALUES).twoSided, id);
    assert.equal(A[id]({ values: VALUES, coverage: 2 }).reason, 'coverage_and_confidence_must_be_between_0_and_1');
    assert.equal(A[id](VALUES).coverage, 0.95);
  }
  assert.equal(typeof T.normal, 'function');
});
