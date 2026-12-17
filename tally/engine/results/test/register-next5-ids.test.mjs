// Register, next five (25 Nov 2026) at the front door (index.mjs): five statistics built and tested in the engine, reached here.
//   calibration.standard_addition  ../../calibration/stdadd.mjs (23.19)  estimate(x, y, options) from { x, y, unit }
//   spatial.autocorrelation        ../../spatial/moran.mjs (20.1)        autocorrelation(values, weights, options) from { values, weights }
//                                  (weights a square table, or the result of spatial.weights)
//   spatial.weights                the same file's helpers, which give the weights table the test needs:
//                                  { rows, cols, type } -> gridNeighbours; { coordinates, type, k, threshold } -> neighboursFromCoordinates;
//                                  { values, coordinates } -> aggregateByLocation (one mean per place)
//   qpcr_efficiency, qpcr_normalise ../qpcr.mjs (11.7)                    efficiency(input, options); normalise(input) (target, references,
//                                  efficiencies, control may come in the options; the input wins)
//   run_chart                      ../../qc/runchart.mjs (22.6)           runChart(input, options)
//   generate, generate_groups      ../../resampling/generate.mjs (26.5)  generate(input), generateGroups(groups, { seed }); the seed (and
//                                  stream) may come in the options; the input wins; no seed is refused, so every call is reproducible
// Each id is the `analysis` name its file already gives, so its result passes through unchanged.
// Here: registration (this file fails when any of them is missing), other spellings, that the front door gives the same
// result as the file called directly and the stored reference answers (R 4.3.3 lm and investr, refs-23.19.json; spdep 1.3.1,
// refs-20.1.json; R stats, refs-qpcr.json; randtests and qicharts2, refs-runchart-r.json; SciPy, refs-generate.json), that bad
// input is refused { ok: false, analysis, reason }, and that no NaN or Infinity comes out.
// Run: node --test engine/results/test/register-next5-ids.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';
import { load as loadBoost } from '../../distributions/module/tally_dist.mjs';
import { createStandardAddition } from '../../calibration/stdadd.mjs';
import { createSpatial } from '../../spatial/moran.mjs';
import { load as loadQpcr } from '../qpcr.mjs';
import { createRunChart } from '../../qc/runchart.mjs';
import { createGenerate } from '../../resampling/generate.mjs';
import { createRng } from '../../resampling/rng.mjs';

const json = p => JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/' + p, import.meta.url), 'utf8'));
const SA = json('f/refs-23.19.json').cases, SP = json('f/refs-20.1.json').cases, QP = json('d/refs-qpcr.json'), RC = json('d/refs-runchart-r.json'), GE = json('d/refs-generate.json');
const A = await load();
const boost = await loadBoost();
const S = createStandardAddition({ dist: boost }), SPA = createSpatial({ dist: boost }), Q = await loadQpcr(), R = createRunChart({ dist: boost }), G = createGenerate({ dist: boost });

const IDS = { 'calibration.standard_addition': 'calstdadd', 'spatial.autocorrelation': 'spatial', 'spatial.weights': 'spatial',
  qpcr_efficiency: 'qpcr', qpcr_normalise: 'qpcr', run_chart: 'runchart', generate: 'generate', generate_groups: 'generate' };
const SPELLINGS = { standard_addition: 'calibration.standard_addition', morans_i: 'spatial.autocorrelation', spatial_weights: 'spatial.weights',
  qpcr_normalize: 'qpcr_normalise', runchart: 'run_chart', simulate: 'generate', simulate_groups: 'generate_groups' };
const noNaN = (r, what) => { const bad = []; JSON.stringify(r, (k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad.push(k + ' = ' + v); return v; }); assert.deepEqual(bad, [], what + ': NaN or Infinity'); };
let compared = 0;
const near = (got, want, label, tol = 1e-9) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), label + ': got ' + got);
  assert.ok(Math.abs(got - want) <= tol * Math.abs(want) + 1e-300, `${label}: got ${got}, reference ${want}`); compared += 1;
};
const same = (id, got, want) => { assert.deepEqual(got, want, id); noNaN(got, id); assert.equal(got.analysis, id); };
const ok = (id, got, want) => { same(id, got, want); assert.equal(got.ok, true, id + ': ' + got.reason); };
const refused = (id, got, want) => { same(id, got, want); assert.equal(got.ok, false, id); assert.equal(typeof got.reason, 'string', id); assert.ok(got.reason.length > 0, id); };

test('the ids are registered with their parts and other spellings, and collide with nothing', () => {
  for (const [id, part] of Object.entries(IDS)) {
    assert.ok(id in META, id + ' missing from MAP in index.mjs');
    assert.equal(META[id].part, part, id); assert.equal(META[id].input, 'data', id); assert.equal(typeof A[id], 'function', id);
    assert.ok(!(id in ALIASES), id + ' is also an alias');
  }
  assert.deepEqual(A.unavailable, []);
  for (const [alias, id] of Object.entries(SPELLINGS)) { assert.equal(ALIASES[alias], id, alias); assert.ok(!(alias in META), alias); assert.strictEqual(A[alias], A[id], alias); }
  for (const bare of ['efficiency', 'normalise', 'normalize']) assert.ok(!(bare in META) && !(bare in ALIASES), bare + ' is too general an id');
});

test('calibration.standard_addition: the file\'s result and R lm and investr', () => {
  for (const c of SA.filter(c => c.id.endsWith('.0.95') || c.id === '23.19.noisy.0.9')) {
    const { x, y, level } = c.inputs, e = c.expect, r = A['calibration.standard_addition']({ x, y }, { level });
    ok('calibration.standard_addition', r, S.estimate(x, y, { level }));
    for (const k of ['intercept', 'slope', 'sigma', 'estimate', 'se', 'g']) near(r[k], e[k], c.id + ' ' + k);
    near(r.wald.lower, e.waldLower, c.id + ' Wald lower'); near(r.fieller.lower, e.investrInversionLower, c.id + ' Fieller lower', 1e-7); near(r.fieller.upper, e.investrInversionUpper, c.id + ' Fieller upper', 1e-7);
  }
  const { x, y } = SA[0].inputs, unit = x.map((_, i) => 's' + i);
  assert.deepEqual(A['calibration.standard_addition']({ x, y, unit }, {}), S.estimate(x, y, { unit }));
});

test('calibration.standard_addition: bad input is refused, as the file refuses it', () => {
  const { x, y } = SA[0].inputs;
  for (const [q, o] of [[{ x: 'a', y }, {}], [{ x, y: y.slice(1) }, {}], [{ x, y }, { level: 2 }], [{ x, y }, { colour: 1 }], [null, {}]])
    refused('calibration.standard_addition', A['calibration.standard_addition'](q, o), S.estimate(b(q).x, b(q).y, o));
});
const b = q => (q && typeof q === 'object' ? q : {});

test('spatial.weights and spatial.autocorrelation: the file\'s result and spdep (5 x 5 rook grid, 3 nearest)', () => {
  const c = SP.find(c => c.id === '20.1.grid5rook.W'), e = c.expect;
  const W = A['spatial.weights']({ rows: 5, cols: 5 }, { type: 'rook' });
  ok('spatial.weights', W, SPA.gridNeighbours(5, 5, 'rook'));
  assert.deepEqual(W.matrix, c.binaryNeighbours);
  const r = A['spatial.autocorrelation']({ values: c.inputs.x, weights: W }, { style: 'W', permutations: 0 });
  ok('spatial.autocorrelation', r, SPA.autocorrelation(c.inputs.x, c.binaryNeighbours, { style: 'W', permutations: 0 }));
  near(r.moran.I, e.moran.I, 'I'); near(r.moran.varianceRandomisation, e.moran.varianceRandomisation, 'Var I', 1e-8); near(r.moran.pAnalytic, e.moran.pPositiveRandomisation, 'p I', 1e-6);
  near(r.geary.C, e.geary.C, 'C'); near(r.geary.varianceRandomisation, e.geary.varianceRandomisation, 'Var C', 1e-8);
  // permutations need a seed; with it the result is reproducible
  const o = { permutations: 999, seed: 20261125 };
  const p = A['spatial.autocorrelation']({ values: c.inputs.x, weights: c.binaryNeighbours }, o);
  ok('spatial.autocorrelation', p, SPA.autocorrelation(c.inputs.x, c.binaryNeighbours, o));
  assert.deepEqual(A['spatial.autocorrelation']({ values: c.inputs.x, weights: c.binaryNeighbours }, o), p);
  const k = SP.find(c => c.id === '20.1.knn3.W');
  const K = A['spatial.weights']({ coordinates: k.inputs.coords }, { type: 'knn', k: 3 });
  ok('spatial.weights', K, SPA.neighboursFromCoordinates(k.inputs.coords, { type: 'knn', k: 3 }));
  assert.deepEqual(K.matrix, k.binaryNeighbours);
  near(A['spatial.autocorrelation']({ values: k.inputs.x, weights: K }, { permutations: 0 }).moran.I, k.expect.moran.I, 'knn I');
  const values = [1, 3, 2, 5], coordinates = [[0, 0], [0, 0], [1, 0], [1, 0]];
  ok('spatial.weights', A['spatial.weights']({ values, coordinates }, {}), SPA.aggregateByLocation(values, coordinates));
});

test('spatial: bad input is refused, as the file refuses it or as a grid and coordinates given at once', () => {
  const c = SP.find(c => c.id === '20.1.grid5rook.W'), x = c.inputs.x, w = c.binaryNeighbours;
  refused('spatial.autocorrelation', A['spatial.autocorrelation']({ values: x, weights: w }, { permutations: 99 }), SPA.autocorrelation(x, w, { permutations: 99 }));
  refused('spatial.autocorrelation', A['spatial.autocorrelation']({ values: x.slice(1), weights: w }, { permutations: 0 }), SPA.autocorrelation(x.slice(1), w, { permutations: 0 }));
  refused('spatial.autocorrelation', A['spatial.autocorrelation']({ values: x, weights: w }, { style: 'Q', permutations: 0 }), SPA.autocorrelation(x, w, { style: 'Q', permutations: 0 }));
  refused('spatial.autocorrelation', A['spatial.autocorrelation']({ values: x }, {}), SPA.autocorrelation(x, undefined, {}));
  refused('spatial.weights', A['spatial.weights']({ rows: 0, cols: 5 }, {}), SPA.gridNeighbours(0, 5, 'rook'));
  refused('spatial.weights', A['spatial.weights']({ rows: 2, cols: 2 }, { type: 'bishop' }), SPA.gridNeighbours(2, 2, 'bishop'));
  refused('spatial.weights', A['spatial.weights']({ coordinates: [[0, 0], [1, 1]] }, { type: 'knn', k: 5 }), SPA.neighboursFromCoordinates([[0, 0], [1, 1]], { type: 'knn', k: 5 }));
  assert.deepEqual(A['spatial.weights']({ rows: 2, cols: 2, coordinates: [[0, 0]] }, {}), { ok: false, analysis: 'spatial.weights', reason: 'give_a_grid_or_coordinates_not_both' });
});

test('qpcr_efficiency and qpcr_normalise: the file\'s result and R', () => {
  const C = QP.cases, c = C['efficiency.target'], e = c.expected, data = { log10Quantity: c.data.log10q, cq: c.data.cq };
  const r = A.qpcr_efficiency(data, {});
  ok('qpcr_efficiency', r, Q.efficiency(data, {}));
  for (const k of ['slope', 'intercept', 'slopeSe', 'r2', 'E']) near(r[k], e[k], 'efficiency ' + k);
  near(r.slopeCi[0], e.slopeCi[0], 'slope interval');
  const l90 = C['efficiency.target.level90'];
  near(A.qpcr_efficiency(data, { level: 0.9 }).slopeCi[0], l90.expected.slopeCi[0], 'slope interval 90');
  const input = { wells: QP.wells, target: 'target', references: ['ref1', 'ref2'], control: 'ctrl', efficiencies: C['normalise.E2'].efficiencies };
  const n = A.qpcr_normalise(input, {});
  ok('qpcr_normalise', n, Q.normalise(input));
  const w = C['normalise.E2'].expected.welch;
  near(n.comparison.foldChange, w.foldChange, 'fold change'); near(n.comparison.df, w.df, 'Welch df', 1e-8); near(n.comparison.p, w.p, 'Welch p', 1e-6);
  // the settings may come in the options; the input wins
  const { wells, ...settings } = input;
  assert.deepEqual(A.qpcr_normalise({ wells }, settings), n);
  assert.deepEqual(A.qpcr_normalise({ ...input, control: 'trt' }, { control: 'ctrl' }), Q.normalise({ ...input, control: 'trt' }));
});

test('qpcr: bad input is refused, as the file refuses it', () => {
  const c = QP.cases['efficiency.target'], data = { log10Quantity: c.data.log10q, cq: c.data.cq };
  refused('qpcr_efficiency', A.qpcr_efficiency({ cq: c.data.cq }, {}), Q.efficiency({ cq: c.data.cq }, {}));
  refused('qpcr_efficiency', A.qpcr_efficiency(data, { level: 1.5 }), Q.efficiency(data, { level: 1.5 }));
  refused('qpcr_efficiency', A.qpcr_efficiency(null, {}), Q.efficiency(null, {}));
  const input = { wells: QP.wells, target: 'target', references: ['ref1', 'ref2'], control: 'ctrl', efficiencies: { target: 95, ref1: 2, ref2: 2 } };
  refused('qpcr_normalise', A.qpcr_normalise(input, {}), Q.normalise(input));
  refused('qpcr_normalise', A.qpcr_normalise({ ...input, efficiencies: QP.cases['normalise.E2'].efficiencies, control: 'none' }, {}), Q.normalise({ ...input, efficiencies: QP.cases['normalise.E2'].efficiencies, control: 'none' }));
  refused('qpcr_normalise', A.qpcr_normalise(null, {}), Q.normalise(null));
});

test('run_chart: the file\'s result and R randtests and qicharts2', () => {
  for (const id of ['shift', 'alternating', 'trend']) {
    const e = RC.cases[id], r = A.run_chart({ values: RC.data[id] }, {});
    ok('run_chart', r, R.runChart({ values: RC.data[id] }, {}));
    near(r.centre.value, e.centre, id + ' centre', 1e-12); assert.equal(r.aboutCentre.runs, e.runs, id); assert.equal(r.aboutCentre.longestRun, e.longestRun, id);
    near(r.aboutCentre.clustering.pExact, e.clusteringExact, id + ' clustering p'); near(r.aboutCentre.mixtures.pExact, e.mixturesExact, id + ' mixtures p');
    near(r.aboutCentre.expectedRuns, e.expectedRuns, id + ' expected runs');
  }
  ok('run_chart', A.run_chart(RC.data.shift, { centre: 12.5 }), R.runChart(RC.data.shift, { centre: 12.5 }));
  ok('run_chart', A.run_chart(RC.subgroupData, { plot: 'median' }), R.runChart(RC.subgroupData, { plot: 'median' }));
});

test('run_chart: bad input is refused, as the file refuses it', () => {
  for (const [q, o] of [[null, {}], [{ values: 'abc' }, {}], [{ values: [1, 'x', 3] }, {}], [{ values: RC.data.shift }, { centre: 'mid' }], [{ values: RC.data.shift }, { plot: 'mode' }]])
    refused('run_chart', A.run_chart(q, o), R.runChart(q, o));
});

test('generate and generate_groups: the file\'s result, reproducible from the seed; the quantiles behind them match SciPy', () => {
  const seed = 20261125;
  for (const c of GE.cases.slice(0, 6)) {
    const q = { dist: c.dist, parameters: c.params, n: 50 };
    const r = A.generate(q, { seed });
    ok('generate', r, G.generate({ ...q, seed }));
    assert.deepEqual(A.generate({ ...q, seed }, {}), r, c.name + ' seed in the data');
    assert.deepEqual(A.generate(q, { seed }), r, c.name + ' repeat');
    assert.notDeepEqual(A.generate(q, { seed: seed + 1 }).values, r.values, c.name + ' other seed');
    const rng = createRng(seed), u = Array.from({ length: 50 }, () => rng.uniform());
    assert.deepEqual(r.values, G.quantiles(c.dist, c.params, u).values, c.name + ': the inverse CDF of the seeded uniforms');
    const sci = G.quantiles(c.dist, c.params, GE.u).values;
    for (const i of [3, 100, 250, 400]) near(sci[i], c.quantile[i], `${c.name} SciPy quantile at u = ${GE.u[i]}`, 1e-9);
  }
  const groups = [{ name: 'a', n: 5, dist: 'normal', parameters: { mean: 10, sd: 2 } }, { name: 'b', n: 4, dist: 'poisson', parameters: { mean: 3 } }];
  const g = A.generate_groups(groups, { seed });
  ok('generate_groups', g, G.generateGroups(groups, { seed }));
  assert.deepEqual(A.generate_groups({ groups, seed }, {}), g); assert.deepEqual(A.generate_groups({ groups }, { seed }), g);
  assert.deepEqual(A.generate_groups({ groups, seed }, { seed: 1 }), g, 'the seed with the data wins');
});

test('generate: bad input is refused, and no seed is refused', () => {
  const q = { dist: 'normal', parameters: { mean: 0, sd: 1 }, n: 10 };
  refused('generate', A.generate(q, {}), G.generate(q));
  refused('generate', A.generate({ ...q, dist: 'cauchy' }, { seed: 1 }), G.generate({ ...q, dist: 'cauchy', seed: 1 }));
  refused('generate', A.generate({ ...q, parameters: { mean: 0, sd: -1 } }, { seed: 1 }), G.generate({ ...q, parameters: { mean: 0, sd: -1 }, seed: 1 }));
  refused('generate', A.generate(null, { seed: 1 }), G.generate({ seed: 1 }));
  const groups = [{ name: 'a', n: 5, dist: 'normal', parameters: { mean: 10, sd: 2 } }];
  refused('generate_groups', A.generate_groups(groups, {}), G.generateGroups(groups, {}));
  refused('generate_groups', A.generate_groups('abc', { seed: 1 }), G.generateGroups(undefined, { seed: 1 }));
});

test('compared against references', () => { assert.ok(compared >= 50, 'only ' + compared); });
