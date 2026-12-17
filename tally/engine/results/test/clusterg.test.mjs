// Cluster-trial Hedges' g and the Cox index (catalogue row 6.9), 26 November 2026, against
// docs/jobs/hedges-allelic/refs-clusterg.json (make_refs_clusterg.py: NumPy matrix algebra on the covariance
// of the individuals, not the closed formulas used by the engine; SciPy 1.18.1) and the worked examples
// printed in the WWC Procedures and Standards Handbook 5.0 (pages 171 to 173 and 179). Closed-form numbers:
// 1e-9 relative error. Printed handbook values: to their printed decimals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clusterG, coxIndex, clusterDesign, hedgesJ } from '../clusterg.mjs';
import { load } from '../basic.mjs';

const refs = JSON.parse(readFileSync(new URL('../../../docs/jobs/hedges-allelic/refs-clusterg.json', import.meta.url), 'utf8'));
function close(got, want, what, tol = 1e-9) {
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${what}: got ${got}, want ${want}`);
  const e = Math.abs(want) < 1e-300 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);
  assert.ok(e <= tol, `${what}: got ${got}, want ${want}`);
}
const printed = (got, want, places, what) => assert.equal(got.toFixed(places), want.toFixed(places), `${what}: got ${got}, printed ${want}`);
const clean = r => JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? assert.fail('not a finite number at ' + k) : v));
function checkCluster(r, c, id) {
  assert.equal(r.ok, true, id + ': ' + r.reason);
  close(r.clusterCorrection ** 2, c.gamma, id + ' gamma'); close(r.df, c.df, id + ' df'); close(r.correction, c.J, id + ' J');
  close(r.d, c.d, id + ' d'); close(r.estimate, c.g, id + ' g'); close(r.variance, c.variance, id + ' variance');
  close(r.se, c.se, id + ' se'); close(r.ci[0], c.ci[0], id + ' ci low'); close(r.ci[1], c.ci[1], id + ' ci high');
  close(r.designEffect, c.designEffect, id + ' design effect');
  clean(r);
}

test('the reference file holds 7 cluster cases, 1 raw case, the handbook example and 6 Cox cases', () => {
  assert.equal(refs.cluster.length, 7); assert.equal(refs.cox.length, 6); assert.ok(refs.raw && refs.wwc);
});

for (const c of refs.cluster) test('cluster g from cluster sizes matches the matrix reference: ' + c.id, () => {
  const r = clusterG({ difference: c.difference, sd: c.sd, treatment: { clusterSizes: c.sizesT }, control: { clusterSizes: c.sizesC }, icc: c.icc });
  checkCluster(r, c, c.id);
  assert.equal(r.sizes, 'given'); assert.deepEqual(r.clusters, [c.sizesT.length, c.sizesC.length]);
  assert.deepEqual(r.n, [c.sizesT.reduce((a, b) => a + b), c.sizesC.reduce((a, b) => a + b)]);
});

test('nested rows (larvae inside cages): n counts larvae, clusters count cages, numbers match the reference', () => {
  const c = refs.raw;
  const r = clusterG({ values: c.values, arm: c.arm, cluster: c.cluster, icc: c.icc, order: ['treated', 'control'] });
  checkCluster(r, c, 'raw');
  close(r.difference, c.difference, 'difference'); close(r.sd, c.sd, 'pooled sd');
  assert.deepEqual(r.n, [22, 22]); assert.deepEqual(r.clusters, [4, 4]); assert.deepEqual(r.of, ['treated', 'control']);
  // the other order only flips the sign
  const back = clusterG({ values: c.values, arm: c.arm, cluster: c.cluster, icc: c.icc, order: ['control', 'treated'] });
  close(back.estimate, -c.g, 'reversed g'); close(back.variance, c.variance, 'reversed variance');
});

test('means and SDs of each arm give the same answer as the difference and the pooled SD', () => {
  const sizesT = [12, 9, 15, 7, 11], sizesC = [8, 14, 10, 13], s1 = 3.4, s2 = 2.7, n1 = 54, n2 = 45;
  const sd = Math.sqrt(((n1 - 1) * s1 * s1 + (n2 - 1) * s2 * s2) / (n1 + n2 - 2));
  const a = clusterG({ treatment: { mean: 12.1, sd: s1, clusterSizes: sizesT }, control: { mean: 10.2, sd: s2, clusterSizes: sizesC }, icc: 0.15 });
  const b = clusterG({ difference: 12.1 - 10.2, sd, treatment: { n: 54, clusterSizes: sizesT }, control: { clusterSizes: sizesC }, icc: 0.15 });
  close(a.estimate, b.estimate, 'g', 1e-12); close(a.variance, b.variance, 'variance', 1e-12);
});

test('the WWC handbook worked example (80 students, 8 classrooms, ICC .20) to its printed decimals', () => {
  const w = refs.wwc;
  const r = clusterG({ difference: w.difference, sd: w.sd, treatment: { n: w.n[0] }, control: { n: w.n[1] }, clusters: w.clusters, icc: w.icc });
  assert.equal(r.ok, true, r.reason);
  printed(r.clusterCorrection, w.printed.sqrtGamma, 2, 'sqrt gamma'); printed(r.df, w.printed.df, 2, 'df');
  printed(r.correction, w.printed.omega, 2, 'omega'); printed(r.estimate, w.printed.g, 2, 'g');
  printed(r.designEffect, w.printed.designEffect, 2, 'design effect'); printed(r.se, w.printed.se, 2, 'se');
  close(r.estimate, w.full.g, 'g full'); close(r.se, w.full.se, 'se full'); close(r.df, w.full.df, 'df full');
  assert.equal(r.sizes, 'average'); assert.ok(r.warnings.includes('cluster_sizes_not_given_average_size_used'));
  // clusters per arm instead of the total: the same numbers
  const p = clusterG({ difference: w.difference, sd: w.sd, treatment: { n: 39, clusters: 4 }, control: { n: 41, clusters: 4 }, icc: w.icc });
  close(p.estimate, r.estimate, 'per-arm clusters', 1e-14);
});

test('equal cluster sizes: the given-sizes route and the average route agree', () => {
  const a = clusterG({ difference: 1, sd: 2, treatment: { clusterSizes: [8, 8, 8] }, control: { clusterSizes: [8, 8, 8, 8] }, icc: 0.12 });
  const b = clusterG({ difference: 1, sd: 2, treatment: { n: 24, clusters: 3 }, control: { n: 32, clusters: 4 }, icc: 0.12 });
  close(a.estimate, b.estimate, 'g', 1e-12); close(a.variance, b.variance, 'variance', 1e-12); close(a.df, b.df, 'df', 1e-12);
});

test('ICC 0: the estimate is the two-group Hedges g of basic.mjs, and a warning says so', async () => {
  const a = [5.1, 6.3, 5.8, 7.2, 6.6, 5.9], b = [4.2, 5.0, 4.4, 5.6, 4.9, 5.3];
  const r = clusterG({ values: [...a, ...b], arm: [...a.map(() => 't'), ...b.map(() => 'c')], cluster: ['t1', 't1', 't1', 't2', 't2', 't2', 'c1', 'c1', 'c1', 'c2', 'c2', 'c2'], icc: 0 });
  const B = await load(); let found = null;
  JSON.stringify(B.student([{ name: 'c', values: b }, { name: 't', values: a }]), (k, v) => { if (v && typeof v === 'object' && v.kind === 'hedges_g') found = v; return v; });
  close(r.estimate, found.estimate, 'g against basic.student', 1e-10);
  assert.equal(r.df, 10); assert.ok(r.warnings.includes('icc_zero_same_as_independent_individuals'));
});

test('rules that always hold: more ICC means a larger variance and fewer degrees of freedom; J below 1', () => {
  let last = null;
  for (const icc of [0, 0.05, 0.2, 0.5, 0.9]) {
    const r = clusterG({ difference: 2, sd: 5, treatment: { clusterSizes: [10, 12, 8, 9] }, control: { clusterSizes: [11, 7, 13] }, icc });
    assert.ok(r.correction < 1 && r.correction > 0.5 && r.clusterCorrection <= 1);
    if (last) { assert.ok(r.variance > last.variance); assert.ok(r.df < last.df); assert.ok(Math.abs(r.estimate) < Math.abs(last.estimate)); }
    last = r;
  }
  close(hedgesJ(10), 0.9227456, 'J(10)', 1e-6);
  const d = clusterDesign([10, 10], [10, 10], 0.2);
  close(d.designEffect, 1 + 9 * 0.2, 'design effect, equal sizes', 1e-12);
});

test('experimental units: a missing ICC is refused, on both routes', () => {
  assert.deepEqual(clusterG({ difference: 1, sd: 2, treatment: { clusterSizes: [5, 5] }, control: { clusterSizes: [5, 5] } }), { ok: false, analysis: 'clusterg', reason: 'icc_missing' });
  assert.equal(clusterG({ values: [1, 2, 3, 4], arm: ['a', 'a', 'b', 'b'], cluster: ['p', 'p', 'q', 'q'] }).reason, 'icc_missing');
  assert.equal(clusterG({ difference: 1, sd: 2, treatment: { clusterSizes: [5, 5] }, control: { clusterSizes: [5, 5] }, icc: null }).reason, 'icc_missing');
  for (const icc of [-0.1, 1, 1.2, '0.2', Infinity]) assert.equal(clusterG({ difference: 1, sd: 2, treatment: { clusterSizes: [5, 5] }, control: { clusterSizes: [5, 5] }, icc }).reason, 'icc_not_from_0_to_below_1');
});

test('experimental units: clusters given as individuals are refused, on every route', () => {
  assert.equal(clusterG({ difference: 1, sd: 2, treatment: { clusterSizes: [1, 1, 1, 1] }, control: { clusterSizes: [1, 1, 1] }, icc: 0.2 }).reason, 'clusters_given_as_individuals');
  assert.equal(clusterG({ difference: 1, sd: 2, treatment: { n: 20, clusters: 20 }, control: { n: 22, clusters: 22 }, icc: 0.2 }).reason, 'clusters_given_as_individuals');
  assert.equal(clusterG({ difference: 1, sd: 2, treatment: { n: 20 }, control: { n: 22 }, clusters: 42, icc: 0.2 }).reason, 'clusters_given_as_individuals');
  // every row its own cluster label: each larva called a cage
  const y = [3, 4, 5, 6, 7, 8], arm = ['a', 'a', 'a', 'b', 'b', 'b'];
  assert.equal(clusterG({ values: y, arm, cluster: [1, 2, 3, 4, 5, 6], icc: 0.2 }).reason, 'clusters_given_as_individuals');
  assert.equal(clusterG({ values: y, arm, icc: 0.2 }).reason, 'cluster_labels_missing');
  assert.equal(clusterG({ difference: 1, sd: 2, treatment: { n: 20 }, control: { n: 22 }, icc: 0.2 }).reason, 'clusters_missing');
  assert.equal(clusterG({ difference: 1, sd: 2, treatment: { n: 20, clusters: 21 }, control: { n: 22, clusters: 3 }, icc: 0.2 }).reason, 'more_clusters_than_individuals');
  assert.equal(clusterG({ difference: 1, sd: 2, treatment: { clusterSizes: [5, 5] }, control: { n: 10 }, icc: 0.2 }).reason, 'clusters_needed_for_both_arms');
});

test('experimental units: a cluster in both arms is refused; one cluster in an arm is warned; n is individuals', () => {
  const y = [3, 4, 5, 6, 7, 8, 9, 10];
  assert.equal(clusterG({ values: y, arm: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'], cluster: ['k1', 'k1', 'k2', 'k2', 'k2', 'k2', 'k3', 'k3'], icc: 0.2 }).reason, 'cluster_in_both_arms');
  const r = clusterG({ values: y, arm: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'], cluster: ['k1', 'k1', 'k1', 'k1', 'k2', 'k2', 'k3', 'k3'], icc: 0.2 });
  assert.equal(r.ok, true); assert.deepEqual(r.n, [4, 4]); assert.deepEqual(r.clusters, [1, 2]);
  assert.ok(r.warnings.includes('one_cluster_in_an_arm_effect_cannot_be_told_from_that_cluster'));
  // labels are read by their trimmed text: 1 and "1 " are one cage
  const t = clusterG({ values: y, arm: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'], cluster: [1, '1 ', 2, '2', 3, '3', 4, ' 4'], icc: 0.2 });
  assert.deepEqual(t.clusters, [2, 2]);
});

test('missing values are left out and named; other bad input is refused by name', () => {
  const r = clusterG({ values: [3, null, 5, 6, 7, 'NA', 9, 10], arm: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'], cluster: ['k1', 'k1', 'k2', 'k2', 'k3', 'k3', 'k4', 'k4'], icc: 0.2 });
  assert.equal(r.ok, true); assert.deepEqual(r.n, [3, 3]); assert.ok(r.warnings.includes('missing_values_left_out'));
  const base = { values: [1, 2, 3, 4], arm: ['a', 'a', 'b', 'b'], cluster: ['p', 'p', 'q', 'q'], icc: 0.1 };
  assert.equal(clusterG({ ...base, values: [1, 'x', 3, 4] }).reason, 'values_not_numbers');
  assert.equal(clusterG({ ...base, arm: ['a', 'a', 'b'] }).reason, 'lengths_differ');
  assert.equal(clusterG({ ...base, arm: ['a', 'a', 'a', 'a'], cluster: ['p', 'p', 'q', 'q'] }).reason, 'two_arms_needed');
  assert.equal(clusterG({ ...base, arm: ['a', 'b', 'c', 'c'], cluster: ['p', 'q', 'r', 'r'] }).reason, 'two_arms_needed');
  assert.equal(clusterG({ ...base, cluster: ['p', null, 'q', 'q'] }).reason, 'cluster_label_missing');
  assert.equal(clusterG({ ...base, order: ['a', 'z'] }).reason, 'order_does_not_name_the_two_arms');
  assert.equal(clusterG({ ...base, values: [2, 2, 2, 2] }).reason, 'sd_not_positive');
  assert.equal(clusterG(null).reason, 'input_missing');
  const s = { difference: 1, sd: 2, treatment: { clusterSizes: [5, 5] }, control: { clusterSizes: [5, 5] }, icc: 0.2 };
  assert.equal(clusterG({ ...s, sd: 0 }).reason, 'sd_not_positive');
  assert.equal(clusterG({ ...s, sd: undefined }).reason, 'sd_missing');
  assert.equal(clusterG({ ...s, difference: undefined }).reason, 'means_missing');
  assert.equal(clusterG({ ...s, treatment: { clusterSizes: [5, 2.5] } }).reason, 'cluster_sizes_not_whole_numbers');
  assert.equal(clusterG({ ...s, treatment: { clusterSizes: [5, 0] } }).reason, 'cluster_sizes_not_whole_numbers');
  assert.equal(clusterG({ ...s, treatment: { n: 11, clusterSizes: [5, 5] } }).reason, 'n_differs_from_cluster_sizes');
  assert.equal(clusterG({ ...s, treatment: { clusterSizes: [2] }, control: { clusterSizes: [1] } }).reason, 'too_few_degrees_of_freedom');
});

for (const c of refs.cox) test('Cox index matches the reference: ' + c.id, () => {
  const opt = c.sizesT ? { cluster: { icc: c.icc, sizes: [c.sizesT, c.sizesC] } } : {};
  const r = coxIndex({ treatment: { events: c.events[0], n: c.n[0] }, control: { events: c.events[1], n: c.n[1] } }, opt);
  assert.equal(r.ok, true, r.reason);
  close(r.estimate, c.d, 'd'); close(r.logOddsRatio, c.logOddsRatio, 'ln OR'); close(r.variance, c.variance, 'variance'); close(r.se, c.se, 'se');
  close(r.ci[0], c.ci[0], 'ci low'); close(r.ci[1], c.ci[1], 'ci high'); close(r.designEffect, c.designEffect, 'design effect');
  assert.equal(r.continuity, c.continuity); assert.equal(r.warnings.includes('zero_cell_half_added_to_every_cell'), c.continuity);
  close(r.proportions[0], c.events[0] / c.n[0] || 0, 'observed proportion', 1e-12);
  if (c.printed) { printed(r.estimate, c.printed.g, 2, 'printed g'); printed(r.se, c.printed.se, 2, 'printed se'); printed(r.oddsRatio, c.printed.oddsRatio, 2, 'printed OR'); }
  clean(r);
});

test('Cox index: proportions give the same answer as counts; swapping the arms flips the sign', () => {
  const a = coxIndex({ treatment: { proportion: 0.5, n: 30 }, control: { proportion: 0.4, n: 25 } });
  const b = coxIndex({ treatment: { events: 15, n: 30 }, control: { events: 10, n: 25 } });
  close(a.estimate, b.estimate, 'd', 1e-12); close(a.se, b.se, 'se', 1e-12);
  const s = coxIndex({ treatment: { events: 10, n: 25 }, control: { events: 15, n: 30 } });
  close(s.estimate, -b.estimate, 'swapped d', 1e-12); close(s.variance, b.variance, 'swapped variance', 1e-12);
  assert.equal(coxIndex({ treatment: { events: 9, n: 20 }, control: { events: 9, n: 20 } }).estimate, 0);
});

test('Cox index, experimental units: a cluster trial needs the ICC and the clusters; the design effect widens the SE', () => {
  const d = { treatment: { events: 31, n: 54 }, control: { events: 17, n: 45 } };
  assert.equal(coxIndex(d, { clustered: true }).reason, 'icc_missing');
  assert.equal(coxIndex(d, { cluster: { sizes: [[54], [45]] } }).reason, 'icc_missing');
  assert.equal(coxIndex(d, { cluster: { icc: 0.05 } }).reason, 'clusters_missing');
  assert.equal(coxIndex(d, { cluster: { icc: 0.05, sizes: [[50], [45]] } }).reason, 'n_differs_from_cluster_sizes');
  assert.equal(coxIndex(d, { cluster: { icc: 0.05, clusters: 99 } }).reason, 'clusters_given_as_individuals');
  assert.equal(coxIndex(d, { cluster: { icc: 0.05, sizes: [new Array(54).fill(1), new Array(45).fill(1)] } }).reason, 'clusters_given_as_individuals');
  const plain = coxIndex(d), cl = coxIndex(d, { cluster: { icc: 0.05, clusters: 9 } });
  close(cl.designEffect, 1 + (99 / 9 - 1) * 0.05, 'design effect (E.22)', 1e-12);
  close(cl.variance, plain.variance * cl.designEffect, 'variance times design effect', 1e-12);
  assert.equal(cl.estimate, plain.estimate);
});

test('Cox index: bad input is refused by name', () => {
  const ok = { events: 5, n: 10 };
  assert.equal(coxIndex(null).reason, 'input_missing');
  assert.equal(coxIndex({ treatment: ok }).reason, 'arm_missing');
  assert.equal(coxIndex({ treatment: { events: 11, n: 10 }, control: ok }).reason, 'more_events_than_individuals');
  assert.equal(coxIndex({ treatment: { events: 2.5, n: 10 }, control: ok }).reason, 'events_not_a_whole_number');
  assert.equal(coxIndex({ treatment: { events: -1, n: 10 }, control: ok }).reason, 'events_not_a_whole_number');
  assert.equal(coxIndex({ treatment: { n: 10 }, control: ok }).reason, 'events_missing');
  assert.equal(coxIndex({ treatment: { events: 5 }, control: ok }).reason, 'n_missing');
  assert.equal(coxIndex({ treatment: { events: 0, n: 0 }, control: ok }).reason, 'n_not_a_whole_number');
  assert.equal(coxIndex({ treatment: { proportion: 1.2, n: 10 }, control: ok }).reason, 'proportion_not_from_0_to_1');
});

// ---- review of ef46dbcbe (docs/jobs/hedges-allelic/REVIEW.md), finding 6: the one-cluster warning on every route
const ONE = 'one_cluster_in_an_arm_effect_cannot_be_told_from_that_cluster';
test('review finding 6: three clusters or fewer in all, or one cluster in an arm, is warned on every route of clusterG', () => {
  const s = { difference: 1, sd: 2, icc: 0.2 };
  assert.ok(clusterG({ ...s, treatment: { n: 10 }, control: { n: 10 }, clusters: 2 }).warnings.includes(ONE), 'total 2');
  assert.ok(clusterG({ ...s, treatment: { n: 10 }, control: { n: 10 }, clusters: 3 }).warnings.includes(ONE), 'total 3');
  assert.ok(clusterG({ ...s, treatment: { n: 10, clusters: 1 }, control: { n: 10, clusters: 5 } }).warnings.includes(ONE), 'per-arm count');
  assert.ok(clusterG({ ...s, treatment: { clusterSizes: [10] }, control: { clusterSizes: [5, 5, 4] } }).warnings.includes(ONE), 'sizes');
  assert.ok(!clusterG({ ...s, treatment: { n: 10 }, control: { n: 10 }, clusters: 4 }).warnings.includes(ONE), 'total 4: no warning');
  assert.ok(!clusterG({ ...s, treatment: { clusterSizes: [5, 5] }, control: { clusterSizes: [5, 5] } }).warnings.includes(ONE), 'two each: no warning');
});
test('review finding 6: coxIndex warns the same way', () => {
  const d = { treatment: { events: 15, n: 30 }, control: { events: 10, n: 25 } };
  assert.ok(coxIndex(d, { cluster: { icc: 0.05, sizes: [[30], [25]] } }).warnings.includes(ONE), 'one cluster each');
  assert.ok(coxIndex(d, { cluster: { icc: 0.05, sizes: [[30], [10, 15]] } }).warnings.includes(ONE), 'one cluster in one arm');
  assert.ok(coxIndex(d, { cluster: { icc: 0.05, clusters: 3 } }).warnings.includes(ONE), 'total 3');
  assert.ok(!coxIndex(d, { cluster: { icc: 0.05, clusters: 4 } }).warnings.includes(ONE), 'total 4: no warning');
  assert.ok(!coxIndex(d, { cluster: { icc: 0.05, sizes: [[15, 15], [10, 15]] } }).warnings.includes(ONE), 'two each: no warning');
  assert.ok(!coxIndex(d).warnings.includes(ONE), 'not clustered: no warning');
});

// ---- review finding 7: the large-sample variance runs low by about 2 / h (docs/jobs/hedges-allelic/sim_variance.py:
// 4.5% at h 37, 6.5% at h 31, 13% at h 10, 3.3% at h 59, 1.1% at h 141); below 40 degrees of freedom it is warned.
test('review finding 7: under 40 degrees of freedom the result warns that its variance runs low; from 40 it does not', () => {
  const FEW = 'few_degrees_of_freedom_variance_runs_low';
  const rev = clusterG({ difference: 1, sd: 2, treatment: { clusterSizes: [3, 7, 12] }, control: { clusterSizes: [5, 5, 9, 2] }, icc: 0.15 });
  assert.ok(rev.df < 40 && rev.warnings.includes(FEW), 'the reviewer\'s design, h ' + rev.df);
  const few = clusterG({ difference: 1, sd: 2, treatment: { clusterSizes: [30, 30] }, control: { clusterSizes: [30, 30] }, icc: 0.6 });
  assert.ok(few.df < 40 && few.warnings.includes(FEW), '120 individuals but h ' + few.df);
  const wwc = clusterG({ difference: 4.78, sd: 11.94, treatment: { n: 39 }, control: { n: 41 }, clusters: 8, icc: 0.2 });
  assert.ok(wwc.df >= 40 && !wwc.warnings.includes(FEW), 'handbook example, h ' + wwc.df);
  assert.match(rev.conventions.variance, /2 \/ h/);
});
