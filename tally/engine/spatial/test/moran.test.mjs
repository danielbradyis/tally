// Global Moran's I and Geary's C (catalogue 20.1): every case of docs/jobs/partly-finish/f/refs-20.1.json (R 4.3.3,
// spdep 1.3.1 moran.test and geary.test; made by make_refs_20.1.R) to 1e-9 relative (sums over the same weights on both
// sides; variances to 1e-8, p values to 1e-6 relative with no absolute floor), the exact permutation counts over all n!
// orderings, the Monte Carlo p against the exact one, rules that always hold, the refusals and the one-value-per-location check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createSpatial } from '../moran.mjs';

const refs = JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/f/refs-20.1.json', import.meta.url), 'utf8'));
const dist = await load();
const S = createSpatial({ dist });
const near = (got, want, label, rel = 1e-9, floor = 1e-12) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  const d = Math.abs(got - want);
  assert.ok(d / Math.max(Math.abs(want), 1e-300) <= rel || d <= floor, `${label}: got ${got}, expected ${want}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const refused = (r, reason, analysis = 'spatial.autocorrelation') => { assert.equal(r.ok, false); assert.equal(r.analysis, analysis); assert.equal(r.reason, reason); noBadNumbers(r); };
const byId = id => refs.cases.find(c => c.id === id);
const SEED = 20261125;

assert.equal(refs.cases.length, 14);
for (const c of refs.cases) test('against spdep: ' + c.id, () => {
  const e = c.expect, i = c.inputs;
  // the weights exactly as spdep made them (style W already row-standardised: given as they are, style B)
  const r = S.autocorrelation(i.x, c.binaryNeighbours, { style: i.style, permutations: 0 });
  assert.equal(r.ok, true); assert.equal(r.analysis, 'spatial.autocorrelation'); noBadNumbers(r);
  assert.equal(r.n, e.n); near(r.S0, e.S0, 'S0');
  near(r.moran.I, e.moran.I, 'I'); near(r.moran.expected, e.moran.expected, 'E(I)');
  near(r.moran.varianceRandomisation, e.moran.varianceRandomisation, 'Var I rand', 1e-8); near(r.moran.varianceNormality, e.moran.varianceNormality, 'Var I norm', 1e-8);
  near(r.moran.z, e.moran.zRandomisation, 'z I', 1e-8); near(r.moran.zNormality, e.moran.zNormality, 'z I norm', 1e-8);
  near(r.moran.pAnalytic, e.moran.pPositiveRandomisation, 'p I', 1e-6, 0);
  near(r.geary.C, e.geary.C, 'C'); near(r.geary.expected, 1, 'E(C)');
  near(r.geary.varianceRandomisation, e.geary.varianceRandomisation, 'Var C rand', 1e-8); near(r.geary.varianceNormality, e.geary.varianceNormality, 'Var C norm', 1e-8);
  near(r.geary.z, e.geary.zRandomisation, 'z C', 1e-8); near(r.geary.zNormality, e.geary.zNormality, 'z C norm', 1e-8);
  near(r.geary.pAnalytic, e.geary.pPositiveRandomisation, 'p C', 1e-6, 0);
  assert.equal(r.moran.permutation, null); assert.equal(r.alternative, 'positive');
  // the same answer from spdep's own weights table used as given
  const asGiven = S.autocorrelation(i.x, i.weights, { style: 'B', permutations: 0 });
  near(asGiven.moran.I, e.moran.I, 'I from the given weights'); near(asGiven.geary.varianceRandomisation, e.geary.varianceRandomisation, 'Var C', 1e-8);
  // the neighbour helpers build the table spdep built
  const made = i.neighbours === 'knn' ? S.neighboursFromCoordinates(i.coords, { type: 'knn', k: i.k })
    : i.neighbours === 'distance' ? S.neighboursFromCoordinates(i.coords, { type: 'distance', threshold: i.threshold })
    : S.gridNeighbours(Math.sqrt(e.n), Math.sqrt(e.n), i.neighbours);
  assert.equal(made.ok, true); assert.deepEqual(made.matrix, c.binaryNeighbours);
});

for (const id of ['20.1.line7.W', '20.1.line7.B', '20.1.ring8.W', '20.1.ring8.B']) test('exact permutation p over all orderings: ' + id, () => {
  const c = byId(id), x = c.expect.exact;
  const pos = S.autocorrelation(c.inputs.x, c.binaryNeighbours, { style: c.inputs.style }), neg = S.autocorrelation(c.inputs.x, c.binaryNeighbours, { style: c.inputs.style, alternative: 'negative' });
  const two = S.autocorrelation(c.inputs.x, c.binaryNeighbours, { style: c.inputs.style, alternative: 'two-sided' });
  for (const r of [pos, neg, two]) { assert.equal(r.moran.permutation.method, 'exact'); assert.equal(r.moran.permutation.permutations, x.orderings); assert.equal(r.moran.permutation.seed, null); }
  assert.equal(pos.moran.permutation.count, x.moranCountAtLeast); assert.equal(pos.moran.permutation.p, x.moranCountAtLeast / x.orderings);
  assert.equal(pos.geary.permutation.count, x.gearyCountAtMost); assert.equal(pos.geary.permutation.p, x.gearyCountAtMost / x.orderings);
  assert.equal(neg.moran.permutation.count, x.moranCountAtMost); assert.equal(neg.geary.permutation.count, x.gearyCountAtLeast);
  near(two.moran.permutation.p, Math.min(1, 2 * Math.min(x.moranCountAtLeast, x.moranCountAtMost) / x.orderings), 'two-sided');
});

test('Monte Carlo permutation: M = 9,999 by default, p = (R + 1) / (M + 1), reproducible from the seed, near the exact p', () => {
  const c = byId('20.1.ring8.W'), exactP = c.expect.exact.moranCountAtLeast / c.expect.exact.orderings;
  const a = S.autocorrelation(c.inputs.x, c.binaryNeighbours, { seed: SEED, exactLimit: 0 }), b = S.autocorrelation(c.inputs.x, c.binaryNeighbours, { seed: SEED, exactLimit: 0 });
  const other = S.autocorrelation(c.inputs.x, c.binaryNeighbours, { seed: SEED + 1, exactLimit: 0 });
  const m = a.moran.permutation;
  assert.equal(m.method, 'monte-carlo'); assert.equal(m.permutations, 9999); assert.equal(m.seed, SEED); assert.equal(typeof m.generator, 'string');
  assert.equal(m.p, (m.count + 1) / 10000); assert.deepEqual(a.moran.permutation, b.moran.permutation); assert.deepEqual(a.geary.permutation, b.geary.permutation);
  assert.notEqual(other.moran.permutation.count, undefined);
  const se = Math.sqrt(exactP * (1 - exactP) / 9999);
  for (const r of [a, other]) assert.ok(Math.abs(r.moran.permutation.p - exactP) < 4 * se + 1e-4, `Monte Carlo p ${r.moran.permutation.p} against exact ${exactP}`);
  // a clear gradient on a 5 x 5 grid: far in the tail; no pattern on the 4 x 4 grid: near one half
  const g = byId('20.1.grid5rook.W'), strong = S.autocorrelation(g.inputs.x, g.binaryNeighbours, { seed: SEED });
  assert.equal(strong.moran.permutation.method, 'monte-carlo'); assert.ok(strong.moran.permutation.p <= 5e-4); assert.ok(strong.geary.permutation.p <= 5e-4);
  const q = byId('20.1.grid4queen.W'), none = S.autocorrelation(q.inputs.x, q.binaryNeighbours, { seed: SEED, permutations: 999 });
  assert.equal(none.moran.permutation.permutations, 999); assert.ok(Math.abs(none.moran.permutation.p - q.expect.moran.pPositiveRandomisation) < 0.1);
  noBadNumbers(strong); noBadNumbers(none);
});

test('rules that always hold: units of the values, scale of the weights, order of the locations', () => {
  const c = byId('20.1.knn3.W'), x = c.inputs.x, W = c.binaryNeighbours, n = x.length;
  const base = S.autocorrelation(x, W, { permutations: 0 });
  const shifted = S.autocorrelation(x.map(v => 1e6 + 1000 * v), W, { permutations: 0 }), tiny = S.autocorrelation(x.map(v => v * 1e-150), W, { permutations: 0 });
  const scaledW = S.autocorrelation(x, W.map(r => r.map(v => v * 7.5)), { style: 'B', permutations: 0 }), plainB = S.autocorrelation(x, W, { style: 'B', permutations: 0 });
  for (const o of [shifted, tiny]) { near(o.moran.I, base.moran.I, 'I', 1e-9); near(o.geary.C, base.geary.C, 'C', 1e-9); near(o.moran.varianceRandomisation, base.moran.varianceRandomisation, 'Var', 1e-8); }
  near(scaledW.moran.I, plainB.moran.I, 'I'); near(scaledW.geary.z, plainB.geary.z, 'z', 1e-8);
  near(base.S0, n, 'row-standardised: S0 = n'); near(base.moran.expected, -1 / (n - 1), 'E(I)');
  // relabelling the locations changes nothing, the exact p included
  const r8 = byId('20.1.ring8.B'), order = [3, 7, 0, 5, 1, 6, 2, 4];
  const x2 = order.map(i => r8.inputs.x[i]), W2 = order.map(i => order.map(j => r8.binaryNeighbours[i][j]));
  const p1 = S.autocorrelation(r8.inputs.x, r8.binaryNeighbours, {}), p2 = S.autocorrelation(x2, W2, {});
  near(p2.moran.I, p1.moran.I, 'I'); assert.equal(p2.moran.permutation.count, p1.moran.permutation.count); assert.equal(p2.geary.permutation.count, p1.geary.permutation.count);
  assert.ok(typeof base.conventions.permutation === 'string' && typeof base.conventions.weights === 'string' && typeof base.conventions.trend === 'string');
  assert.ok(base.warnings.includes('weights_are_not_symmetric'));
});

test('one value per location: repeat readings at a site are averaged, n counts sites', () => {
  const c = byId('20.1.band.W'), coords = [], values = [];
  c.inputs.coords.forEach((p, i) => { for (const d of [-0.2, 0.05, 0.15]) { coords.push(p.slice()); values.push(c.inputs.x[i] + d); } });
  refused(S.neighboursFromCoordinates(coords, { type: 'distance', threshold: 3.2 }), 'several_values_at_one_location_average_them_first', 'spatial.weights');
  const agg = S.aggregateByLocation(values, coords);
  assert.equal(agg.ok, true); assert.equal(agg.n, 10); assert.equal(agg.readings, 30); assert.ok(agg.warnings.includes('values_averaged_within_location'));
  agg.values.forEach((v, i) => near(v, c.inputs.x[i], 'site mean', 1e-12)); assert.deepEqual(agg.coords, c.inputs.coords);
  const nb = S.neighboursFromCoordinates(agg.coords, { type: 'distance', threshold: 3.2 }), r = S.autocorrelation(agg.values, nb.matrix, { permutations: 0 });
  assert.equal(r.n, 10); near(r.moran.I, c.expect.moran.I, 'I', 1e-9);
  refused(S.autocorrelation(values, c.binaryNeighbours, { permutations: 0 }), 'weights_must_be_a_square_table_matching_the_values');
  const single = S.aggregateByLocation(c.inputs.x, c.inputs.coords); assert.equal(single.n, 10); assert.deepEqual(single.warnings, []);
});

test('neighbour helpers: ties, isolated locations, bad input', () => {
  const sq = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0]];
  const tied = S.neighboursFromCoordinates(sq, { type: 'knn', k: 1 });
  assert.equal(tied.ok, true); assert.ok(tied.warnings.includes('tied_distances_at_the_kth_neighbour_first_in_order_taken')); assert.deepEqual(tied.matrix[0], [0, 1, 0, 0, 0]);
  const alone = S.neighboursFromCoordinates([[0, 0], [0, 1], [1, 0], [9, 9]], { type: 'distance', threshold: 1.5 });
  assert.equal(alone.ok, true); assert.ok(alone.warnings.includes('a_location_has_no_neighbours')); assert.deepEqual(alone.isolated, [3]);
  refused(S.autocorrelation([1, 2, 3, 5], alone.matrix, { permutations: 0 }), 'a_location_has_no_neighbours');
  const W = 'spatial.weights';
  refused(S.neighboursFromCoordinates(sq, { type: 'knn', k: 5 }), 'k_must_be_a_whole_number_from_1_to_n_minus_1', W);
  refused(S.neighboursFromCoordinates(sq, { type: 'knn', k: 1.5 }), 'k_must_be_a_whole_number_from_1_to_n_minus_1', W);
  refused(S.neighboursFromCoordinates(sq, { type: 'distance', threshold: 0 }), 'threshold_must_be_a_positive_number', W);
  refused(S.neighboursFromCoordinates(sq, { type: 'voronoi' }), 'unknown_neighbour_type', W);
  refused(S.neighboursFromCoordinates([[0, 0], [1, 'a'], [2, 2]], { type: 'knn', k: 1 }), 'coordinates_must_be_numbers', W);
  refused(S.neighboursFromCoordinates([[0, 0], [1], [2, 2]], { type: 'knn', k: 1 }), 'coordinates_must_be_numbers', W);
  refused(S.neighboursFromCoordinates('abc', { type: 'knn', k: 1 }), 'coordinates_must_be_a_list', W);
  refused(S.gridNeighbours(0, 4, 'rook'), 'rows_and_columns_must_be_whole_numbers_of_1_or_more', W);
  refused(S.gridNeighbours(3, 3, 'bishop'), 'unknown_neighbour_type', W);
  refused(S.aggregateByLocation([1, 2], [[0, 0]]), 'values_and_coordinates_must_have_the_same_length', W);
  assert.deepEqual(S.gridNeighbours(2, 2, 'rook').matrix, [[0, 1, 1, 0], [1, 0, 0, 1], [1, 0, 0, 1], [0, 1, 1, 0]]);
});

test('refusals: { ok: false, analysis, reason }, never a throw, never NaN', () => {
  const W = S.gridNeighbours(2, 3, 'rook').matrix, x = [1, 2, 4, 3, 5, 7];
  refused(S.autocorrelation([1, 2, 3], [[0, 1, 0], [1, 0, 1], [0, 1, 0]]), 'too_few_values');
  refused(S.autocorrelation('abc', W), 'values_must_be_a_list');
  refused(S.autocorrelation([1, 2, null, 3, 5, 7], W, { permutations: 0 }), 'missing_values_not_allowed_one_value_per_location');
  refused(S.autocorrelation([1, 2, NaN, 3, 5, 7], W, { permutations: 0 }), 'missing_values_not_allowed_one_value_per_location');
  refused(S.autocorrelation([1, 2, 'x', 3, 5, 7], W, { permutations: 0 }), 'values_must_be_numbers');
  refused(S.autocorrelation([1, 2, Infinity, 3, 5, 7], W, { permutations: 0 }), 'values_must_be_numbers');
  refused(S.autocorrelation([4, 4, 4, 4, 4, 4], W, { permutations: 0 }), 'values_are_constant');
  refused(S.autocorrelation(x, W.slice(1), { permutations: 0 }), 'weights_must_be_a_square_table_matching_the_values');
  refused(S.autocorrelation(x, 'W', { permutations: 0 }), 'weights_must_be_a_square_table_matching_the_values');
  refused(S.autocorrelation(x, W.map((r, i) => r.map((v, j) => (i === 0 && j === 1 ? -1 : v))), { permutations: 0 }), 'weights_must_be_non_negative_numbers');
  refused(S.autocorrelation(x, W.map((r, i) => r.map((v, j) => (i === j ? 1 : v))), { permutations: 0 }), 'a_location_cannot_be_its_own_neighbour');
  refused(S.autocorrelation(x, W, { style: 'C' }), 'unknown_style');
  refused(S.autocorrelation(x, W, { alternative: 'greater' }), 'unknown_alternative');
  refused(S.autocorrelation(x, W, { permutations: 2.5, seed: 1 }), 'permutations_must_be_a_whole_number_of_0_or_more');
  refused(S.autocorrelation(x, W, { seed: -1, exactLimit: 0 }), 'seed_must_be_a_whole_number_from_0_to_4294967295');
  refused(S.autocorrelation(x, W, { exactLimit: 0 }), 'seed_needed_for_the_permutations');
  refused(S.autocorrelation(x, W, { permutation: 99 }), 'unknown_option');
  refused(S.autocorrelation(x, W, 'fast'), 'options_must_be_an_object');
  assert.equal(S.autocorrelation(x, W).ok, true); // 6 locations: all 720 orderings, no seed needed
});

// Permanent tests for the review of 25 Nov 2026 (docs/jobs/partly-finish/f/REVIEW-20.1.md).
const ring = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => ((j === (i + 1) % n || j === (i + n - 1) % n) ? 1 : 0)));
test('review 1: a run that would take too long is refused, not started', () => {
  const x12 = [3, 1, 4, 1.5, 5, 9, 2, 6, 5.5, 3.5, 8, 7], W = ring(12);
  refused(S.autocorrelation(x12, W, { exactLimit: 1e15 }), 'exactLimit_too_large');
  refused(S.autocorrelation(x12, W, { permutations: 1e9, seed: 1, exactLimit: 0 }), 'too_many_permutations');
  const n = 400, dense = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : 1 + ((i + j) % 3)))), xs = Array.from({ length: n }, (_, i) => Math.sin(i) + i / 50);
  refused(S.autocorrelation(xs, dense, { permutations: 1000000, seed: 1 }), 'run_too_long_fewer_permutations_or_links_needed');
  assert.equal(S.autocorrelation(xs, dense, { permutations: 99, seed: 1 }).ok, true);
});
test('review 2: neighbours at exactly the threshold, ties at the k-th neighbour, far points change nothing', () => {
  const a = S.neighboursFromCoordinates([[0, 0], [3, 4], [13, 0]], { type: 'distance', threshold: 5 });
  assert.equal(a.matrix[0][1], 1); assert.equal(a.matrix[1][0], 1);
  const b = S.neighboursFromCoordinates([[0, 0], [0.3, 0.4], [20, 21]], { type: 'distance', threshold: 0.5 }), b2 = S.neighboursFromCoordinates([[0, 0], [0.3, 0.4]], { type: 'distance', threshold: 0.5 });
  assert.equal(b.matrix[0][1], b2.matrix[0][1]);
  const t = S.neighboursFromCoordinates([[0, 0], [3, 4], [-4, 3], [5, 0], [13, 13]], { type: 'knn', k: 1 });
  assert.deepEqual(t.matrix[0], [0, 1, 0, 0, 0]); assert.ok(t.warnings.includes('tied_distances_at_the_kth_neighbour_first_in_order_taken'));
  const huge = S.neighboursFromCoordinates([[1e200, 0], [-1e200, 0], [0, 1e200]], { type: 'knn', k: 1 }); assert.equal(huge.ok, true); noBadNumbers(huge);
  assert.ok(S.gridNeighbours(2, 2).conventions.distance.includes('latitude'));
});
test('review 3: tables where the statistic cannot vary, and weights of extreme size', () => {
  for (const n of [4, 6, 9]) {
    const full = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : 1)));
    const r = S.autocorrelation(Array.from({ length: n }, (_, i) => i * i + 1), full, { seed: 1 }); noBadNumbers(r);
    assert.equal(r.ok, true); near(r.moran.I, -1 / (n - 1), 'I'); assert.equal(r.moran.varianceRandomisation, 0); assert.equal(r.moran.z, null); assert.equal(r.moran.pAnalytic, null);
    assert.equal(r.geary.z, null); assert.ok(r.warnings.includes('statistic_cannot_vary_with_these_weights_and_values'));
  }
  const odd = S.autocorrelation([0, 0, 0, 1], ring(4), {}); noBadNumbers(odd);
  assert.ok(odd.moran.varianceRandomisation >= 0); assert.ok(odd.warnings.includes('statistic_cannot_vary_with_these_weights_and_values'));
  const n = 6, big = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 0 : 1e308)));
  const rb = S.autocorrelation([1, 3, 2, 5, 4, 7], big, { style: 'B', permutations: 0 }); noBadNumbers(rb); assert.equal(rb.ok, true);
  const mixed = ring(6).map((row, i) => row.map(v => v * (i % 2 ? 1e300 : 1e-300)));
  const rm = S.autocorrelation([1, 3, 2, 5, 4, 7], mixed, { permutations: 0 }), plain = S.autocorrelation([1, 3, 2, 5, 4, 7], ring(6), { permutations: 0 });
  assert.equal(rm.ok, true); near(rm.moran.I, plain.moran.I, 'row standardisation ignores the size of a row'); near(rm.geary.varianceRandomisation, plain.geary.varianceRandomisation, 'Var', 1e-8);
});
test('review 4: the Monte Carlo standard error belongs to the reported p', () => {
  const c = byId('20.1.ring8.W'), M = 999;
  const one = S.autocorrelation(c.inputs.x, c.binaryNeighbours, { seed: 7, exactLimit: 0, permutations: M }).moran.permutation;
  near(one.mcSe, Math.sqrt(one.p * (1 - one.p) / M), 'one-sided', 1e-12);
  const q = byId('20.1.grid4queen.W');
  const two = S.autocorrelation(q.inputs.x, q.binaryNeighbours, { seed: 7, permutations: M, alternative: 'two-sided' }).moran.permutation;
  const pos = S.autocorrelation(q.inputs.x, q.binaryNeighbours, { seed: 7, permutations: M }).moran.permutation, neg = S.autocorrelation(q.inputs.x, q.binaryNeighbours, { seed: 7, permutations: M, alternative: 'negative' }).moran.permutation;
  const small = Math.min(pos.p, neg.p);
  near(two.p, Math.min(1, 2 * small), 'two-sided p', 1e-12); near(two.mcSe, 2 * Math.sqrt(small * (1 - small) / M), 'two-sided error is doubled', 1e-12);
  const g = byId('20.1.grid5rook.W'), far = S.autocorrelation(g.inputs.x, g.binaryNeighbours, { seed: 7, permutations: M }).moran.permutation;
  assert.equal(far.count, 0); assert.ok(far.mcSe > 0);
  // spread of p over seeds against the reported error (two-sided), 300 seeds
  const ps = []; let seSum = 0;
  for (let s = 1; s <= 300; s++) { const r = S.autocorrelation(c.inputs.x, c.binaryNeighbours, { seed: s, exactLimit: 0, permutations: 199, alternative: 'two-sided' }).moran.permutation; ps.push(r.p); seSum += r.mcSe; }
  const mean = ps.reduce((a, v) => a + v, 0) / ps.length, sd = Math.sqrt(ps.reduce((a, v) => a + (v - mean) ** 2, 0) / (ps.length - 1));
  assert.ok(Math.abs(sd / (seSum / ps.length) - 1) < 0.25, `spread ${sd} against reported ${seSum / ps.length}`);
});
test('review 5, 9, 10: wording, seed always checked, the planned test named', () => {
  const W = ring(6), x = [1, 3, 2, 5, 4, 7], r = S.autocorrelation(x, W);
  assert.ok(r.conventions.trend.includes('not valid on the residuals')); assert.ok(!r.conventions.trend.includes('test the residuals of the planned model'));
  assert.ok(r.conventions.planned.includes('Moran')); assert.ok(r.conventions.rates.includes('rates'));
  refused(S.autocorrelation(x, W, { seed: 'abc' }), 'seed_must_be_a_whole_number_from_0_to_4294967295');
  refused(S.autocorrelation(x, W, { seed: 1.5 }), 'seed_must_be_a_whole_number_from_0_to_4294967295');
});
