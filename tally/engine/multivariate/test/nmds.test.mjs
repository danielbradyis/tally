// Non-metric multidimensional scaling (row 17.7, batch 6, 25 November 2026) against the stored
// reference answers of docs/jobs/batch6/refs-batch6.json (R MASS::isoMDS 7.3.60 for the numbers;
// Python block for the stress of given configurations). All five cases of item 17.7 are asserted.
//
// Tolerances. The stress of a GIVEN configuration, and its distances, are closed-form: 1e-8 true
// relative error. The result of the SEARCH is iterative in the reference too (isoMDS stops on its
// own rule; REFS-NOTES.md and tool_differences give 1e-3 for the stress between tools): the
// stress reached is asserted to 1e-8 relative where the search ends at the reference's optimum,
// and the distances between points, each list scaled to unit length, to 1e-5 absolute (the
// reference's own configuration is settled to about 1e-6 in the k = 1 case).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNmds, NMDS_TIE_RULES, NMDS_STARTS_DEFAULT, NMDS_SEED_DEFAULT } from '../nmds.mjs';
import { createMultivariate } from '../multivariate.mjs';
import { GENERATOR } from '../../resampling/rng.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const N = createNmds({ la }), mv = createMultivariate({ la });
const all = JSON.parse(readFileSync(here('../../../docs/jobs/batch6/refs-batch6.json'), 'utf8')).cases.filter(c => String(c.item) === '17.7');
const rel = (got, want) => Math.abs(got - want) / Math.abs(want);
const close = (got, want, what, tol = 1e-8) => assert.ok(Number.isFinite(got) && rel(got, want) <= tol, `${what}: got ${got}, want ${want}`);
const unit = v => { const s = Math.sqrt(v.reduce((a, b) => a + b * b, 0)); return v.map(u => u / s); };
const sameShape = (got, want, what, tol = 1e-5) => { const a = unit(got), b = unit(want); a.forEach((u, i) => assert.ok(Math.abs(u - b[i]) <= tol, `${what} pair ${i + 1}: ${u} against ${b[i]}`)); };
const fitted = all.filter(c => !c.expect.refused);
const clean = r => JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? assert.fail('not a finite number at ' + k) : v));

test('the reference file holds five cases of 17.7 and all are used', () => {
  assert.equal(all.length, 5);
  assert.equal(fitted.length, 4);
});

for (const c of fitted) {
  const D = c.inputs.dissimilarity_matrix, e = c.expect, py = c.python;
  test(`${c.id}: stress of the given start and of the reference's final configuration, both tie rules`, () => {
    for (const [rule, name] of [['order', 'secondary'], ['primary', 'primary']]) {
      const s0 = N.nmdsStress(D, c.inputs.start_configuration, { ties: rule }), s1 = N.nmdsStress(D, e.points, { ties: rule });
      close(s0.stress, e[`stress_of_start_config_${name}_ties`], `start, ${rule}`);
      close(s1.stress, e[`stress_of_final_config_${name}_ties`], `final, ${rule}`);
      close(s0.stress, py[`stress_of_start_config_${name}_ties`], `start, ${rule}, Python`);
      close(s1.stress, py[`stress_of_final_config_${name}_ties`], `final, ${rule}, Python`);
      close(s1.stress, py[`stress_from_isoMDS_config_${name}_ties`], `final, ${rule}, Python from the isoMDS points`);
      clean(s0);
    }
    const f = N.nmdsStress(D, e.points); // the default rule is the reference's
    close(f.stress, e.stress, 'stress'); close(f.stressPercent, e.stress_percent, 'stress percent');
    assert.equal(f.distances.length, e.dist_config.length);
    f.distances.forEach((d, i) => { close(d, e.dist_config[i], `distance ${i + 1}`); close(d, py.dist_config[i], `distance ${i + 1}, Python`); });
    assert.equal(f.ties, 'order');
  });
  test(`${c.id}: the reference's result is a resting point of the search`, () => {
    const r = N.nmds(D, { k: c.inputs.k, start: e.points });
    assert.equal(r.converged, true);
    close(r.startStress, e.stress, 'stress at the start');
    close(r.stress, e.stress, 'stress after the search');
    assert.ok(r.stress <= r.startStress * (1 + 1e-12));
    sameShape(r.distances, e.dist_config, 'distances');
    clean(r);
  });
}

for (const id of ['17.7.nmds.bray6', '17.7.nmds.ties8', '17.7.nmds.k1']) {
  const c = fitted.find(u => u.id === id), e = c.expect;
  test(`${id}: the search from the given start ends at the reference's stress and distances`, () => {
    const r = N.nmds(c.inputs.dissimilarity_matrix, { k: c.inputs.k, start: c.inputs.start_configuration });
    assert.equal(r.converged, true); assert.equal(r.start, 'given');
    close(r.startStress, e.stress_of_start_config_secondary_ties, 'start stress');
    close(r.stress, e.stress, 'stress'); close(r.stressPercent, e.stress_percent, 'stress percent');
    sameShape(r.distances, e.dist_config, 'distances');
    assert.equal(r.points.length, c.inputs.dissimilarity_matrix.length); assert.equal(r.points[0].length, c.inputs.k);
    clean(r);
  });
}

test('17.7.nmds.fit10: from the given start the search ends LOWER than the reference (stress 0 against 0.056)', () => {
  // The reference stopped in a local optimum (scikit-learn ends at 2e-5 from the same start, stored
  // in tool_differences). A lower stress is a better fit of the same quantity; it is reported, not hidden.
  const c = fitted.find(u => u.id === '17.7.nmds.fit10'), e = c.expect;
  const r = N.nmds(c.inputs.dissimilarity_matrix, { k: 2, start: c.inputs.start_configuration });
  close(r.startStress, e.stress_of_start_config_secondary_ties, 'start stress');
  assert.ok(r.stress < e.stress && r.stress <= c.python.sklearn_nonmetric_stress_primary_ties + 1e-9, 'stress ' + r.stress);
  assert.ok(r.stress < 1e-9 && r.warnings.includes('perfect_fit_order_only'));
  // the picture found does fit the order exactly: its stress, computed afresh, is 0
  assert.ok(N.nmdsStress(c.inputs.dissimilarity_matrix, r.points).stress < 1e-9);
  clean(r);
});

test('17.7.nmds.zero: a zero dissimilarity between two different objects is refused by name', () => {
  const c = all.find(u => u.expect.refused);
  assert.throws(() => N.nmds(c.inputs.dissimilarity_matrix, { k: c.inputs.k, start: c.inputs.start_configuration }), /zero or negative dissimilarity between objects 1 and 2/);
  assert.throws(() => N.nmdsStress(c.inputs.dissimilarity_matrix, c.inputs.start_configuration), /objects 1 and 2/);
});

test('with no start given, the start is classical scaling (cmdscale) and says so', () => {
  const c = fitted.find(u => u.id === '17.7.nmds.bray6'), D = c.inputs.dissimilarity_matrix;
  const r = N.nmds(D, { randomStarts: 0 }); // one start (25 Nov fix round: the default now adds seeded starts)
  assert.equal(r.start, 'classical'); assert.equal(r.k, 2); assert.equal(r.seed, null); assert.equal(r.generator, null);
  close(r.startStress, N.nmdsStress(D, mv.cmdscale(D, { k: 2 }).points).stress, 'start stress', 1e-12);
  close(r.startStress, c.expect.stress_of_start_config_secondary_ties, 'the stored start is cmdscale');
  close(r.stress, c.expect.stress, 'stress');
  const one = N.nmds(D, { k: 1, randomStarts: 0 }), k1 = fitted.find(u => u.id === '17.7.nmds.k1');
  close(one.startStress, k1.expect.stress_of_start_config_secondary_ties, 'k = 1 start'); close(one.stress, k1.expect.stress, 'k = 1 stress');
});

test('rules that always hold: stress does not change with shift, turn, mirror, size, a relabelling, or any increasing change of the dissimilarities', () => {
  const c = fitted.find(u => u.id === '17.7.nmds.fit10'), D = c.inputs.dissimilarity_matrix, P = c.inputs.start_configuration;
  const s = N.nmdsStress(D, P).stress, a = 0.7, co = Math.cos(a), si = Math.sin(a);
  const moved = P.map(([x, y]) => [3.5 * (co * x - si * y) + 10, -3.5 * (si * x + co * y) - 4]);
  close(N.nmdsStress(D, moved).stress, s, 'moved', 1e-11);
  const cube = D.map(r => r.map(v => v * v * v)), logd = D.map((r, i) => r.map((v, j) => (i === j ? 0 : Math.log1p(v))));
  close(N.nmdsStress(cube, P).stress, s, 'cubed dissimilarities', 1e-12);
  close(N.nmdsStress(logd, P).stress, s, 'log dissimilarities', 1e-12);
  const perm = [4, 0, 9, 2, 7, 1, 8, 3, 6, 5];
  close(N.nmdsStress(perm.map(i => perm.map(j => D[i][j])), perm.map(i => P[i])).stress, s, 'relabelled (no ties in this case)', 1e-12);
  const r = N.nmdsStress(D, P);
  assert.ok(r.stress >= 0 && r.stress <= 1);
  for (let i = 1; i < r.fitted.length; i++) assert.ok(r.fitted[i] >= 0);
  // the fitted values follow the order of the dissimilarities, and keep the mean of the distances
  const flat = []; for (let i = 0; i < D.length; i++) for (let j = i + 1; j < D.length; j++) flat.push(D[i][j]);
  const order = flat.map((_, i) => i).sort((u, v) => flat[u] - flat[v]);
  for (let q = 1; q < order.length; q++) assert.ok(r.fitted[order[q]] >= r.fitted[order[q - 1]] - 1e-12);
  close(r.fitted.reduce((u, v) => u + v, 0), r.distances.reduce((u, v) => u + v, 0), 'sum of fitted', 1e-12);
});

test('the points returned are centred, sized to mean squared distance 1, and reproduce the stress', () => {
  const c = fitted.find(u => u.id === '17.7.nmds.ties8'), D = c.inputs.dissimilarity_matrix;
  const r = N.nmds(D, { start: c.inputs.start_configuration });
  for (let j = 0; j < 2; j++) assert.ok(Math.abs(r.points.reduce((s, p) => s + p[j], 0)) < 1e-9);
  close(r.points.reduce((s, p) => s + p[0] * p[0] + p[1] * p[1], 0) / r.n, 1, 'size', 1e-12);
  assert.ok(Math.abs(r.points.reduce((s, p) => s + p[0] * p[1], 0)) < 1e-9, 'principal axes');
  assert.ok(r.points.reduce((s, p) => s + p[0] * p[0], 0) >= r.points.reduce((s, p) => s + p[1] * p[1], 0));
  close(N.nmdsStress(D, r.points).stress, r.stress, 'stress of the returned points', 1e-12);
  assert.deepEqual(r.warnings, ['tied_dissimilarities_rule_matters', 'one_start_only_another_could_fit_better']); // second entry added in the 25 Nov fix round (review row 2)
  assert.ok(r.tiedPairs > 0 && r.conventions.ties.includes('isoMDS'));
  // with ties free the same picture can only fit as well or better
  assert.ok(N.nmdsStress(D, r.points, { ties: 'primary' }).stress <= r.stress + 1e-12);
  const p = N.nmds(D, { start: c.inputs.start_configuration, ties: 'primary' });
  assert.equal(p.ties, 'primary'); assert.ok(p.stress <= r.stress + 1e-9);
});

test('seeded random starts: repeatable, the generator is named, the lowest stress wins', () => {
  const c = fitted.find(u => u.id === '17.7.nmds.fit10'), D = c.inputs.dissimilarity_matrix;
  const a = N.nmds(D, { randomStarts: 4, seed: 11 }), b = N.nmds(D, { randomStarts: 4, seed: 11 }), d = N.nmds(D, { randomStarts: 4, seed: 12 });
  assert.deepEqual(a, b);
  assert.equal(a.generator, GENERATOR); assert.equal(a.seed, 11);
  assert.equal(a.starts.length, 5); assert.equal(a.starts[0].start, 'classical'); assert.equal(a.starts[4].start, 'random 4');
  assert.equal(a.stress <= Math.min(...a.starts.map(s => s.stress)) + 1e-12, true);
  assert.equal(a.start, a.starts[a.best].start);
  assert.notDeepEqual(a.starts.slice(1).map(s => s.startStress), d.starts.slice(1).map(s => s.startStress));
  for (const s of a.starts) assert.ok(s.stress <= s.startStress + 1e-12, 'the search never ends above its start');
  assert.throws(() => N.nmds(D, { randomStarts: 2 }), /random starts need a seed/);
  assert.throws(() => N.nmds(D, { randomStarts: 2, seed: -1 }), /seed/);
  clean(a);
});

test('a search cut short says so and still returns finite numbers', () => {
  const c = fitted.find(u => u.id === '17.7.nmds.ties8');
  const r = N.nmds(c.inputs.dissimilarity_matrix, { start: c.inputs.start_configuration, maxit: 3 });
  assert.equal(r.converged, false); assert.equal(r.iterations, 3);
  assert.ok(r.warnings.includes('search_stopped_before_settling'));
  assert.ok(r.stress <= r.startStress);
  clean(r);
});

test('few objects: a perfect fit is flagged, never passed off as a finding', () => {
  const D = [[0, 1, 2, 4], [1, 0, 3, 5], [2, 3, 0, 6], [4, 5, 6, 0]];
  const r = N.nmds(D, { k: 2, randomStarts: 3, seed: 5 });
  assert.ok(r.warnings.includes('too_few_objects_for_dimensions'));
  assert.ok(Number.isFinite(r.stress) && r.stress >= 0);
  clean(r);
});

test('refusals, each with a plain message', () => {
  const c = fitted.find(u => u.id === '17.7.nmds.bray6'), D = c.inputs.dissimilarity_matrix, P = c.inputs.start_configuration;
  const put = (i, j, v) => D.map((r, a) => r.map((u, b) => ((a === i && b === j) || (a === j && b === i) ? v : u)));
  assert.throws(() => N.nmds(put(1, 3, NaN)), /between objects 2 and 4 is missing or not a number/);
  assert.throws(() => N.nmds(put(1, 3, null)), /missing or not a number/);
  assert.throws(() => N.nmds(put(2, 4, -0.1)), /zero or negative dissimilarity between objects 3 and 5/);
  assert.throws(() => N.nmds(D.map((r, a) => r.map((u, b) => (a === 0 && b === 1 ? u + 0.1 : u)))), /not symmetric/);
  assert.throws(() => N.nmds(D.map((r, a) => r.map((u, b) => (a === 2 && b === 2 ? 0.3 : u)))), /with itself must be zero/);
  assert.throws(() => N.nmds([[0, 1], [1, 0]]), /at least three objects/);
  assert.throws(() => N.nmds(D.slice(0, 5)), /square table/);
  assert.throws(() => N.nmds('x'), /square table/);
  assert.throws(() => N.nmds(D, { k: 0 }), /k must be a whole number/);
  assert.throws(() => N.nmds(D, { k: 5 }), /k is too large/);
  assert.throws(() => N.nmds(D, { ties: 'secondary' }), /ties must be/);
  assert.throws(() => N.nmds(D, { maxit: 0 }), /maxit/);
  assert.throws(() => N.nmds(D, { tol: 0 }), /tol/);
  assert.throws(() => N.nmds(D, { randomStarts: 1.5, seed: 1 }), /randomStarts/);
  assert.throws(() => N.nmds(D, { start: P.slice(0, 5) }), /one row for each object/);
  assert.throws(() => N.nmds(D, { start: P.map((r, i) => (i === 2 ? [r[0], NaN] : r)) }), /row 3 holds a missing value/);
  assert.throws(() => N.nmds(D, { start: P.map(() => [1, 1]) }), /on the same spot/);
  assert.throws(() => N.nmdsStress(D, P.map(() => [2, 2])), /on the same spot/);
  assert.throws(() => N.nmdsStress(D, 'x'), /table of coordinates/);
  assert.throws(() => createNmds(), /linear algebra module/);
  assert.deepEqual([...NMDS_TIE_RULES], ['order', 'primary']);
});

test('two starting points on one spot do not break the search', () => {
  const c = fitted.find(u => u.id === '17.7.nmds.bray6'), P = c.inputs.start_configuration.map(r => r.slice());
  P[1] = P[0].slice();
  const r = N.nmds(c.inputs.dissimilarity_matrix, { start: P });
  assert.ok(Number.isFinite(r.stress) && r.stress <= r.startStress);
  clean(r);
});

// Review row 2 (25 Nov 2026): from one start the search can end at a worse optimum, silently.
// The matrix is city-block distances between 9 seeded random points in 4 dimensions, rounded to
// 3 places, with no ties. The two stress values below were first Tally's own; the review of the
// fix round then confirmed both with R's MASS::isoMDS (tally/docs/jobs/batch6/REVIEW-fix-a.md,
// rows 1 and 7): 0.148406 from the one classical start and 0.122989 as the best of 300 random
// starts (tol 1e-10), in both tools. 400 further seeded starts here found nothing below the lower one.
const LOCAL9 = [
  [0, 2.514, 1.829, 1.474, 1.516, 0.865, 1.797, 1.784, 1.335], [2.514, 0, 0.684, 1.413, 1.137, 1.88, 0.876, 1.118, 1.179],
  [1.829, 0.684, 0, 1.401, 0.836, 1.632, 0.841, 1.165, 0.829], [1.474, 1.413, 1.401, 0, 1.689, 0.952, 1.211, 1.415, 0.823],
  [1.516, 1.137, 0.836, 1.689, 0, 1.92, 1.434, 1.435, 0.922], [0.865, 1.88, 1.632, 0.952, 1.92, 0, 1.009, 1.109, 0.998],
  [1.797, 0.876, 0.841, 1.211, 1.434, 1.009, 0, 1.477, 1.287], [1.784, 1.118, 1.165, 1.415, 1.435, 1.109, 1.477, 0, 0.885],
  [1.335, 1.179, 0.829, 0.823, 0.922, 0.998, 1.287, 0.885, 0],
];

test('review row 2: by default the classical start and 20 seeded starts are run and the best is kept', () => {
  const one = N.nmds(LOCAL9, { randomStarts: 0 }), def = N.nmds(LOCAL9);
  close(one.stress, 0.14840575459803676, 'the one classical start ends in a local optimum', 1e-6);
  close(def.stress, 0.12298891406234272, 'the default search', 1e-6);
  assert.ok(def.stress < one.stress - 0.02);
  assert.equal(def.starts.length, 1 + NMDS_STARTS_DEFAULT); assert.equal(NMDS_STARTS_DEFAULT, 20);
  assert.equal(def.starts[0].start, 'classical'); close(def.starts[0].stress, one.stress, 'the classical start is one of them', 1e-12);
  assert.equal(def.seed, NMDS_SEED_DEFAULT); assert.equal(NMDS_SEED_DEFAULT, 1); assert.equal(def.generator, GENERATOR);
  assert.deepEqual(def, N.nmds(LOCAL9), 'repeatable');
  assert.deepEqual(def.starts, N.nmds(LOCAL9, { randomStarts: 20, seed: 1 }).starts, 'the default is 20 starts from seed 1');
  assert.equal(N.nmds(LOCAL9, { seed: 7 }).seed, 7);
  assert.ok(def.warnings.includes('starts_disagree') && !def.warnings.includes('one_start_only_another_could_fit_better'));
  assert.match(def.conventions.starts, /20/); assert.match(def.conventions.starts, /seed 1/);
  close(N.nmdsStress(LOCAL9, def.points).stress, def.stress, 'stress of the returned points', 1e-12);
  clean(def);
});

test('review row 2: a search from one start only says that another start could fit better', () => {
  const w = 'one_start_only_another_could_fit_better';
  const one = N.nmds(LOCAL9, { randomStarts: 0 });
  assert.equal(one.starts.length, 1); assert.equal(one.seed, null); assert.ok(one.warnings.includes(w));
  assert.match(one.conventions.starts, /one start/);
  const c = fitted.find(u => u.id === '17.7.nmds.bray6'), D = c.inputs.dissimilarity_matrix, P = c.inputs.start_configuration;
  const given = N.nmds(D, { start: P });
  assert.equal(given.starts.length, 1); assert.ok(given.warnings.includes(w));
  const more = N.nmds(D, { start: P, randomStarts: 3, seed: 2 });
  assert.equal(more.starts.length, 4); assert.ok(!more.warnings.includes(w));
});

test('review row 2, a rule that always holds: the default search never ends above the one classical start', () => {
  for (const D of [LOCAL9, ...fitted.map(c => c.inputs.dissimilarity_matrix)]) {
    const one = N.nmds(D, { randomStarts: 0 }), def = N.nmds(D);
    assert.ok(def.stress <= one.stress, `${def.stress} against ${one.stress}`);
    assert.ok(def.stress <= Math.min(...def.starts.map(s => s.stress)) + 1e-12);
  }
});

// Review row 9 (25 Nov 2026): a start with points on one spot ended at a worse stress, silently.
test('review row 9: a given start with two points on one spot is warned', () => {
  const w = 'start_points_on_one_spot_search_may_end_worse';
  const c = fitted.find(u => u.id === '17.7.nmds.bray6'), D = c.inputs.dissimilarity_matrix, P = c.inputs.start_configuration.map(r => r.slice());
  assert.ok(!N.nmds(D, { start: P }).warnings.includes(w));
  P[1] = P[0].slice();
  const r = N.nmds(D, { start: P });
  assert.ok(r.warnings.includes(w)); assert.ok(Number.isFinite(r.stress) && r.stress <= r.startStress);
  assert.ok(!N.nmds(D).warnings.includes(w)); assert.ok(!N.nmds(LOCAL9).warnings.includes(w));
});

// Review of the fix round, row 7 (tally/docs/jobs/batch6/REVIEW-fix-a.md): the default path on the stored one-dimension
// case. MASS::isoMDS, run by the reviewer: 0.282048 from the one classical start, 0.271879 as the best of 300 random
// starts. The numbers are given to 6 places, so they are matched to 1e-6 (absolute).
test('review of the fix round, row 7: the default search on 17.7.nmds.k1 ends at the isoMDS best of 300 starts', () => {
  const c = fitted.find(u => u.id === '17.7.nmds.k1'), D = c.inputs.dissimilarity_matrix;
  const one = N.nmds(D, { k: 1, randomStarts: 0 }), def = N.nmds(D, { k: 1 });
  assert.ok(Math.abs(one.stress - 0.282048) <= 1e-6, 'one classical start: ' + one.stress);
  assert.ok(Math.abs(def.stress - 0.271879) <= 1e-6, 'default search: ' + def.stress);
  assert.notEqual(def.start, 'classical');
  // LOCAL9, the same two isoMDS numbers as the comment above it cites
  assert.ok(Math.abs(N.nmds(LOCAL9, { randomStarts: 0 }).stress - 0.148406) <= 1e-6); assert.ok(Math.abs(N.nmds(LOCAL9).stress - 0.122989) <= 1e-6);
  clean(def);
});

// Review of the fix round, row 8: 'starts_disagree' was raised on every default run (random starts nearly always end
// somewhere worse than the classical one), so it told the reader nothing. It is now raised only when the result kept
// does not come from the classical start, that is, when the extra starts changed the answer.
test('review of the fix round, row 8: starts_disagree only when the result kept is not the one from the classical start', () => {
  const w = 'starts_disagree';
  for (const id of ['17.7.nmds.bray6', '17.7.nmds.ties8', '17.7.nmds.fit10']) {
    const r = N.nmds(fitted.find(u => u.id === id).inputs.dissimilarity_matrix);
    assert.equal(r.start, 'classical', id); assert.equal(r.starts.length, 1 + NMDS_STARTS_DEFAULT);
    assert.ok(r.starts.some(s => Math.abs(s.stress - r.stress) > 1e-6), id + ': the starts do end at different stress');
    assert.ok(!r.warnings.includes(w), id + ': ' + r.warnings.join(' '));
  }
  const k1 = N.nmds(fitted.find(u => u.id === '17.7.nmds.k1').inputs.dissimilarity_matrix, { k: 1 });
  assert.notEqual(k1.start, 'classical'); assert.ok(k1.warnings.includes(w));
  const l9 = N.nmds(LOCAL9);
  assert.notEqual(l9.start, 'classical'); assert.ok(l9.warnings.includes(w));
  // a start given by the reader, with random starts asked for by name: as before (the starts are compared with each other)
  const c = fitted.find(u => u.id === '17.7.nmds.bray6'), more = N.nmds(c.inputs.dissimilarity_matrix, { start: c.inputs.start_configuration, randomStarts: 3, seed: 2 });
  assert.equal(more.warnings.includes(w), more.starts.some(s => Math.abs(s.stress - more.stress) > 1e-6));
  // one start: nothing to compare
  assert.ok(!N.nmds(LOCAL9, { randomStarts: 0 }).warnings.includes(w));
});
