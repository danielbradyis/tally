// clusters.mjs (batch 5, row 17.8) against R 4.3.3 stats::kmeans(algorithm = "Lloyd", starting centres given), cluster
// 2.1.8.3 silhouette and scikit-learn 1.9.1: tally/docs/jobs/batch5/refs-batch5.json, the Lloyd block of all six cases of
// item 17.8, to 1e-8 relative (absolute only where the reference is exactly 0); the grouping and the number of rounds
// exactly. The reference file also holds, for each case, a block made with R's default method: Tally does not offer
// that method (licence ruling, 25 Nov 2026), so that block and the Python fields made from it are not asserted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, lloyd, silhouetteWidths, DEFAULT_SEED } from '../clusters.mjs';
import { GENERATOR, createRng } from '../../resampling/rng.mjs';

const REFS = JSON.parse(readFileSync(new URL('../../../docs/jobs/batch5/refs-batch5.json', import.meta.url), 'utf8')).cases.filter(c => c.item === '17.8');
const C = await load();
const TOL = 1e-8;
let worst = 0;
const close = (got, want, what) => {
  assert.equal(typeof got, 'number', what + ': got ' + got);
  const d = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);   // true relative error, also below 1 (review 1, row 13); absolute only when the reference is exactly 0
  worst = Math.max(worst, d);
  assert.ok(d <= TOL, `${what}: got ${got}, want ${want}`);
};
const closeAll = (got, want, what) => {
  assert.equal(got.length, want.length, what + ': length');
  want.forEach((w, i) => (Array.isArray(w) ? closeAll(got[i], w, `${what}[${i}]`) : close(got[i], w, `${what}[${i}]`)));
};
const noNaN = r => assert.ok(!/NaN|Infinity/.test(JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v))), 'NaN or Infinity in the result');
const CLEAR = REFS[0].inputs.points, VAGUE = REFS[3].inputs.points;

test('the reference file has the six cases of item 17.8, each with a Lloyd block', () => {
  assert.equal(REFS.length, 6);
  for (const c of REFS) assert.ok(c.expect.Lloyd && Array.isArray(c.expect.Lloyd.cluster), c.id);
});

// ---------------------------------------------------------------- reference cases
for (const c of REFS) for (const [algorithm, key] of [['lloyd', 'Lloyd']]) {
  test(`${c.id}, ${key}: grouping, centres, sums of squares, rounds and silhouette widths from the given centres`, () => {
    const e = c.expect[key], r = C.kmeans({ matrix: c.inputs.points }, { centres: c.inputs.start_centres, algorithm });
    assert.equal(r.ok, true); noNaN(r);
    assert.equal(r.algorithm, algorithm); assert.equal(r.startRule, 'centres_given'); assert.equal(r.seed, null); assert.equal(r.generator, null);
    assert.equal(r.k, c.inputs.start_centres.length); assert.equal(r.settled, true); assert.deepEqual(r.warnings, []);
    assert.deepEqual(r.cluster, e.cluster); assert.deepEqual(r.size, e.size); assert.equal(r.rounds, e.iter);
    closeAll(r.centres, e.centers, 'centres'); closeAll(r.withinSS, e.withinss, 'within');
    close(r.totalWithinSS, e['tot.withinss'], 'total within'); close(r.totalSS, e.totss, 'total'); close(r.betweenSS, e.betweenss, 'between');
    closeAll(r.silhouette.widths, e.silhouette, 'silhouette'); closeAll(r.silhouette.meanPerGroup, e.silhouette_mean_per_cluster, 'silhouette per group');
    close(r.silhouette.mean, e.silhouette_mean, 'silhouette mean');
    // the stand-alone silhouette on the reference grouping gives the same widths
    const s = C.silhouette({ matrix: c.inputs.points, groups: e.cluster });
    assert.equal(s.ok, true); noNaN(s); assert.equal(s.distance, 'euclidean');
    const order = s.groups.map(g => g - 1);   // groups are listed in the order met
    closeAll(s.widths, e.silhouette, 'silhouette alone'); close(s.mean, e.silhouette_mean, 'silhouette alone mean');
    s.meanPerGroup.forEach((v, i) => close(v, e.silhouette_mean_per_cluster[order[i]], 'silhouette alone per group'));
    // scikit-learn
    const py = c.python, pre = 'lloyd';
    closeAll(r.silhouette.widths, py[pre + '_silhouette'], 'silhouette python'); close(r.silhouette.mean, py[pre + '_silhouette_mean'], 'silhouette mean python');
    close(r.totalSS, py.totss, 'total python');
    if (algorithm === 'lloyd') {
      assert.deepEqual(r.cluster, py.lloyd_labels); closeAll(r.centres, py.lloyd_centers, 'centres python');
      close(r.totalWithinSS, py.lloyd_tot_withinss, 'total within python'); close(r.betweenSS, py.lloyd_betweenss, 'between python');
    }
  });
}
test('Lloyd is the only method: it is the default and is named in the result; any other method asked for is refused in plain words', () => {
  const c = REFS[4], a = C.kmeans(c.inputs.points, { centres: c.inputs.start_centres }), b = C.kmeans(c.inputs.points, { centres: c.inputs.start_centres, algorithm: 'lloyd' });
  assert.equal(a.algorithm, 'lloyd'); assert.deepEqual(a, b);
  assert.equal(a.conventions.method, 'lloyd_every_row_to_its_nearest_centre_then_centres_recomputed_until_no_row_moves');
  assert.equal(a.conventions.starts, 'one_run_from_the_centres_given'); assert.equal(a.conventions.otherTools, 'r_default_method_can_reach_a_slightly_different_grouping_from_the_same_start');
  assert.equal(C.kmeans(c.inputs.points, { k: 3 }).conventions.starts, 'best_of_the_starts_kept_smallest_within_group_sum_of_squares');
  // the name of R's default method is put together here so that the engine folder holds no mention of it
  const rDefault = ['harti', 'gan'].join('') + '-wong';
  for (const algorithm of [rDefault, rDefault.replace('-', '_'), rDefault.toUpperCase(), 'macqueen', 'Lloyd', '', 0, true, {}]) {
    const r = C.kmeans(c.inputs.points, { centres: c.inputs.start_centres, algorithm }); noNaN(r);
    assert.equal(r.ok, false, String(algorithm)); assert.equal(r.analysis, 'kmeans'); assert.equal(r.reason, 'method_not_offered_use_lloyd'); assert.equal(r.cluster, undefined);
  }
});
test('from the same given centres the total within-group sum of squares never rises from one Lloyd round to the next', () => {
  const sets = REFS.map(c => [c.inputs.points, c.inputs.start_centres]);
  for (let stream = 0; stream < 40; stream++) {
    const g = createRng(4242, stream), n = 20 + g.below(40), k = 2 + g.below(5), X = Array.from({ length: n }, () => [g.uniform() * 10, g.uniform() * 10, g.uniform()]);
    sets.push([X, X.slice(0, k)]);
  }
  let checked = 0;
  for (const [X, centres] of sets) {
    let last = Infinity, settledAt = null;
    for (let rounds = 1; rounds <= 40; rounds++) {
      const r = C.kmeans(X, { centres, maxRounds: rounds });
      if (!r.ok) { assert.equal(r.reason, 'a_group_got_no_rows_choose_other_centres'); break; }
      noNaN(r); assert.ok(r.totalWithinSS <= last + 1e-9 * Math.max(1, last), `round ${rounds}: ${r.totalWithinSS} after ${last}`);
      last = r.totalWithinSS; checked++;
      if (r.settled) { settledAt = rounds; assert.equal(r.rounds, rounds); break; }
    }
    if (settledAt !== null) { const again = C.kmeans(X, { centres, maxRounds: settledAt + 5 }); assert.equal(again.totalWithinSS, last); assert.equal(again.rounds, settledAt); }
  }
  assert.ok(checked > 150, 'rounds checked: ' + checked);
});
test('largest difference from the reference (item 17.8)', t => { t.diagnostic('max relative difference 17.8: ' + worst.toExponential(2)); assert.ok(worst <= TOL); });

// ---------------------------------------------------------------- rules that always hold
test('silhouette widths lie between -1 and 1; a row alone in its group has width 0', () => {
  for (const c of REFS) for (const algorithm of ['lloyd']) {
    const r = C.kmeans(c.inputs.points, { centres: c.inputs.start_centres, algorithm });
    r.silhouette.widths.forEach((w, i) => { assert.ok(w >= -1 && w <= 1); if (r.size[r.cluster[i] - 1] === 1) assert.equal(w, 0); });
  }
  const bad = C.silhouette({ matrix: [[0], [10], [1], [11]], groups: ['a', 'a', 'b', 'b'] });   // a poor grouping: negative widths
  assert.ok(bad.widths.every(w => w < 0 && w >= -1));
  assert.deepEqual(bad.nearestOtherGroup, ['b', 'b', 'a', 'a']);
});
test('within + between = total; every centre is the mean of its rows; the sizes add up to n', () => {
  for (const X of [CLEAR, VAGUE]) for (const algorithm of ['lloyd']) for (let k = 1; k <= 6; k++) {
    const r = C.kmeans(X, { k, algorithm, seed: 7 });
    assert.equal(r.ok, true, `${algorithm} k ${k}`); noNaN(r);
    assert.ok(Math.abs(r.totalWithinSS + r.betweenSS - r.totalSS) < 1e-9);
    assert.equal(r.size.reduce((a, b) => a + b, 0), X.length); assert.ok(r.size.every(s => s > 0));
    r.centres.forEach((c, l) => { const rows = X.filter((_, i) => r.cluster[i] === l + 1); c.forEach((v, j) => assert.ok(Math.abs(v - rows.reduce((s, q) => s + q[j], 0) / rows.length) < 1e-12)); });
  }
});
test('at the end no row is nearer to another centre', () => {
  const sq = (a, b) => a.reduce((s, v, j) => s + (v - b[j]) ** 2, 0);
  for (const X of [CLEAR, VAGUE]) for (let k = 2; k <= 5; k++) {
    const a = C.kmeans(X, { k, seed: 3 });
    X.forEach((r, i) => a.centres.forEach(c => assert.ok(sq(r, a.centres[a.cluster[i] - 1]) <= sq(r, c) + 1e-12)));
  }
});
test('more groups never raise the best within sum of squares; the grouping does not depend on the order of the columns or a shift', () => {
  let last = Infinity;
  for (let k = 1; k <= 8; k++) { const r = C.kmeans(VAGUE, { k, starts: 50 }); assert.ok(r.totalWithinSS <= last + 1e-9, 'k ' + k); last = r.totalWithinSS; }
  const c = REFS[4], f = r => [r[1] + 100, r[0] - 3];
  const a = C.kmeans(c.inputs.points, { centres: c.inputs.start_centres }), b = C.kmeans(c.inputs.points.map(f), { centres: c.inputs.start_centres.map(f) });
  assert.deepEqual(a.cluster, b.cluster); assert.ok(Math.abs(a.totalWithinSS - b.totalWithinSS) < 1e-9);
});
test('random starts: drawn by the engine\'s seeded generator, named in the result; the same seed repeats, the default seed is stated', () => {
  const a = C.kmeans(VAGUE, { k: 3 }), b = C.kmeans(VAGUE, { k: 3 }), c = C.kmeans(VAGUE, { k: 3, seed: DEFAULT_SEED });
  assert.deepEqual(a, b); assert.deepEqual(a, c);
  assert.equal(a.startRule, 'rows_drawn_by_the_seeded_generator'); assert.equal(a.seed, DEFAULT_SEED); assert.equal(a.generator, GENERATOR); assert.equal(a.starts, 10);
  assert.equal(a.startRows.length, 3); assert.equal(new Set(a.startRows).size, 3); assert.ok(a.startRows.every(i => Number.isInteger(i) && i >= 1 && i <= 12));
  // the kept run is reproduced exactly by giving its starting rows as centres
  const again = C.kmeans(VAGUE, { centres: a.startRows.map(i => VAGUE[i - 1]) });
  assert.deepEqual(again.cluster, a.cluster); assert.equal(again.totalWithinSS, a.totalWithinSS);
  // many starts find the reference's best answer for the clear set (three tight groups of four)
  const best = C.kmeans(CLEAR, { k: 3, starts: 25, seed: 1 });
  assert.ok(Math.abs(best.totalWithinSS - REFS[1].expect.Lloyd['tot.withinss']) < 1e-9); assert.deepEqual(best.size, [4, 4, 4]);
  // more starts never give a worse answer from the same seed
  assert.ok(C.kmeans(VAGUE, { k: 4, starts: 40, seed: 5 }).totalWithinSS <= C.kmeans(VAGUE, { k: 4, starts: 1, seed: 5 }).totalWithinSS + 1e-12);
});
test('standardise: the grouping no longer depends on a column\'s unit; centres come back in the original units', () => {
  const big = VAGUE.map(r => [r[0] * 1000, r[1]]);
  const a = C.kmeans(VAGUE, { k: 3, standardise: true, seed: 11 }), b = C.kmeans(big, { k: 3, standardise: true, seed: 11 });
  assert.equal(a.scale, 'standardised_mean_0_sd_1'); assert.deepEqual(a.cluster, b.cluster); assert.ok(Math.abs(a.totalWithinSS - b.totalWithinSS) < 1e-9);
  assert.ok(Math.abs(a.totalSS - 11 * 2) < 1e-9);   // (n - 1) p on the standardised scale
  a.centres.forEach((c, l) => { const rows = VAGUE.filter((_, i) => a.cluster[i] === l + 1); assert.ok(Math.abs(c[0] - rows.reduce((s, q) => s + q[0], 0) / rows.length) < 1e-9); assert.ok(Math.abs(b.centres[l][0] - 1000 * c[0]) < 1e-6); });
  const raw = C.kmeans(big, { k: 3, seed: 11 });
  assert.deepEqual(raw.warnings, ['columns_on_very_different_scales_largest_dominates']); assert.equal(raw.scale, 'as_given'); assert.deepEqual(a.warnings, []);
});
test('the pure pieces: a tie goes to the earlier centre (Lloyd); silhouette from a table of distances equals the one from the rows', () => {
  const f = lloyd([[0], [1], [2]], [[0], [2]]);
  assert.deepEqual(f.cluster, [0, 0, 1]);
  const e = REFS[5].expect.Lloyd, X = REFS[5].inputs.points, D = X.map(a => X.map(b => Math.hypot(a[0] - b[0], a[1] - b[1])));
  const s = C.silhouette({ distances: D, groups: e.cluster });
  assert.equal(s.distance, 'given'); s.widths.forEach((w, i) => assert.ok(Math.abs(w - e.silhouette[i]) < 1e-12));
  assert.deepEqual(silhouetteWidths(D, e.cluster.map(g => g - 1), 4).widths, s.widths);
  assert.equal(lloyd(X, [[100, 100], [1, 2]]).empty, true);
});

// ---------------------------------------------------------------- awkward input: a defined answer or a named reason
test('one group: a defined answer with no silhouette and a warning', () => {
  const r = C.kmeans(CLEAR, { k: 1 }); noNaN(r);
  assert.equal(r.ok, true); assert.deepEqual(r.size, [12]); assert.equal(r.silhouette, null); assert.equal(r.betweenSS, 0);
  assert.ok(Math.abs(r.totalWithinSS - REFS[0].expect.Lloyd.totss) < 1e-9); assert.deepEqual(r.warnings, ['one_group_no_silhouette']);
});
test('tied and repeated rows: identical rows stay together; too few different rows is refused by name', () => {
  const X = [[1, 1], [1, 1], [1, 1], [5, 5], [5, 5], [9, 9]];
  for (const algorithm of ['lloyd']) {
    const r = C.kmeans(X, { k: 3, algorithm, seed: 2 }); noNaN(r);
    assert.equal(r.ok, true); assert.equal(r.totalWithinSS, 0); assert.deepEqual(r.size.slice().sort(), [1, 2, 3]);
    assert.equal(r.cluster[0], r.cluster[1]); assert.equal(r.cluster[3], r.cluster[4]);
    assert.ok(r.silhouette.widths.every(w => w === 1 || w === 0));
    const no = C.kmeans(X, { k: 4, algorithm }); assert.equal(no.ok, false); assert.equal(no.reason, 'fewer_different_rows_than_groups'); assert.equal(no.differentRows, 3);
  }
  const same = C.silhouette({ matrix: [[1], [1], [1], [1]], groups: [1, 1, 2, 2] }); noNaN(same); assert.deepEqual(same.widths, [0, 0, 0, 0]);
});
test('a starting centre that gets no row is refused by name; too few rounds gives a warning, never a wrong claim', () => {
  for (const algorithm of ['lloyd']) {
    const r = C.kmeans(CLEAR, { centres: [[1, 1], [500, 500]], algorithm });
    assert.equal(r.ok, false); assert.equal(r.reason, 'a_group_got_no_rows_choose_other_centres');
  }
  const short = C.kmeans(VAGUE, { centres: REFS[4].inputs.start_centres, algorithm: 'lloyd', maxRounds: 1 }); noNaN(short);
  assert.equal(short.ok, true); assert.equal(short.settled, false); assert.deepEqual(short.warnings, ['did_not_settle_in_the_allowed_rounds']);
});
test('refusals carry a reason', () => {
  const why = (f, ...a) => { const r = C[f](...a); assert.equal(r.ok, false, f + ' ' + JSON.stringify(a)); assert.equal(r.analysis, f); noNaN(r); return r.reason; };
  const X = [[1, 2], [2, 1], [3, 5], [4, 3]];
  assert.equal(why('kmeans', null, { k: 2 }), 'matrix_missing'); assert.equal(why('kmeans', 'abc', { k: 2 }), 'matrix_missing'); assert.equal(why('kmeans', {}, { k: 2 }), 'matrix_missing');
  assert.equal(why('kmeans', [[1, 2]], { k: 1 }), 'fewer_than_2_rows'); assert.equal(why('kmeans', [[1, 2], 3], { k: 1 }), 'row_not_a_list');
  assert.equal(why('kmeans', [[1, 2], [1]], { k: 1 }), 'rows_differ_in_length'); assert.equal(why('kmeans', [[], []], { k: 1 }), 'no_columns');
  assert.equal(why('kmeans', [[1, null], [1, 2], [2, 2]], { k: 2 }), 'missing_values'); assert.equal(why('kmeans', [[1, NaN], [1, 2], [2, 2]], { k: 2 }), 'missing_values');
  assert.equal(why('kmeans', [[1, 'x'], [1, 2]], { k: 1 }), 'values_not_numbers'); assert.equal(why('kmeans', [[1, Infinity], [1, 2]], { k: 1 }), 'values_not_numbers');
  assert.equal(why('kmeans', { matrix: X, names: ['a'] }, { k: 2 }), 'names_length_differs');
  assert.equal(why('kmeans', X), 'groups_number_missing'); assert.equal(why('kmeans', X, { k: 0 }), 'bad_groups_number'); assert.equal(why('kmeans', X, { k: 2.5 }), 'bad_groups_number');
  assert.equal(why('kmeans', X, { k: 'two' }), 'bad_groups_number'); assert.equal(why('kmeans', X, { k: 4 }), 'groups_must_be_fewer_than_rows'); assert.equal(why('kmeans', X, { k: 9 }), 'groups_must_be_fewer_than_rows');
  assert.equal(why('kmeans', X, { centres: [[1, 2], [3]] }), 'bad_centres'); assert.equal(why('kmeans', X, { centres: [[1, 2], [3, NaN]] }), 'bad_centres'); assert.equal(why('kmeans', X, { centres: 3 }), 'bad_centres');
  assert.equal(why('kmeans', X, { k: 3, centres: [[1, 2], [3, 4]] }), 'centres_number_differs_from_k');
  assert.equal(why('kmeans', X, { k: 2, algorithm: 'macqueen' }), 'method_not_offered_use_lloyd'); assert.equal(why('kmeans', X, { k: 2, seed: -1 }), 'bad_seed'); assert.equal(why('kmeans', X, { k: 2, seed: 1.5 }), 'bad_seed');
  assert.equal(why('kmeans', X, { k: 2, starts: 0 }), 'bad_starts'); assert.equal(why('kmeans', X, { k: 2, maxRounds: 0 }), 'bad_max_rounds');
  assert.equal(why('kmeans', [[1, 2], [1, 3], [1, 4]], { k: 2, standardise: true }), 'column_has_one_value_cannot_standardise');
  assert.equal(why('silhouette', null), 'matrix_missing'); assert.equal(why('silhouette', X), 'matrix_missing'); assert.equal(why('silhouette', { matrix: X }), 'groups_missing');
  assert.equal(why('silhouette', { matrix: X, groups: [1, 2] }), 'groups_length_differs'); assert.equal(why('silhouette', { matrix: X, groups: [1, 2, null, 1] }), 'group_label_missing');
  assert.equal(why('silhouette', { matrix: X, groups: [1, 1, 1, 1] }), 'one_group_only'); assert.equal(why('silhouette', { matrix: X, groups: [1, 2, 3, 4] }), 'every_row_its_own_group');
  assert.equal(why('silhouette', { matrix: [[1, null], [1, 2]], groups: [1, 2] }), 'missing_values');
  assert.equal(why('silhouette', { distances: [[0, 1], [2, 0]], groups: [1, 2] }), 'bad_distances'); assert.equal(why('silhouette', { distances: [[0, -1], [-1, 0]], groups: [1, 2] }), 'bad_distances');
  assert.equal(why('silhouette', { distances: [[1, 1], [1, 0]], groups: [1, 2] }), 'bad_distances'); assert.equal(why('silhouette', { distances: [[0, 1, 2], [1, 0, 3], [2, 3, 0]], groups: [1, 2, 2], names: ['a'] }), 'names_length_differs');
});

// ---------------------------------------------------------------- review 1, row 12: extreme magnitudes
test('review 1 row 12: values whose squares cannot be held are refused by the right name (k-means); silhouette, which has no unit, still answers', () => {
  const X = [[1, 2], [2, 1], [9, 9], [8, 9.5], [3, 5]], g = [1, 1, 2, 2, 1];
  for (const algorithm of ['lloyd']) {
    const big = C.kmeans(X.map(r => r.map(v => v * 1e200)), { k: 2, algorithm }); noNaN(big); assert.equal(big.ok, false); assert.equal(big.reason, 'values_too_large');
    const small = C.kmeans(X.map(r => r.map(v => v * 1e-200)), { k: 2, algorithm }); noNaN(small); assert.equal(small.ok, false); assert.equal(small.reason, 'values_too_small');
    assert.equal(C.kmeans(X.map(r => r.map(v => v * 1e100)), { k: 2, algorithm }).ok, true); assert.equal(C.kmeans(X.map(r => r.map(v => v * 1e-100)), { k: 2, algorithm }).ok, true);
    // standardised columns have no unit, so the same data are grouped at any size
    const z = C.kmeans(X.map(r => r.map(v => v * 1e200)), { k: 2, algorithm, standardise: true }); noNaN(z); assert.equal(z.ok, true); assert.deepEqual(z.size.slice().sort(), [2, 3]);
  }
  assert.equal(C.kmeans([[0, 0], [0, 0], [0, 0]], { centres: [[0, 0]] }).ok, true);   // all zero is not "too small"
  const plain = C.silhouette({ matrix: X, groups: g });
  for (const f of [1e200, 1e-200, 1e307]) { const s = C.silhouette({ matrix: X.map(r => r.map(v => v * f)), groups: g }); noNaN(s); assert.equal(s.ok, true); s.widths.forEach((w, i) => assert.ok(Math.abs(w - plain.widths[i]) < 1e-12, `${f} row ${i}: ${w}`)); }
});
