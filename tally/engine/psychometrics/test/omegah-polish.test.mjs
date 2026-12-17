// Omega hierarchical (STATS-LIST 15.1), polish of 26 Nov 2026 (job polish-psych; REVIEW-2.md of job
// partly-b3-psychometrics, findings 6 to 8). Written before the change; each test failed on the code as found.
//   6. group factors whose correlations are not all positive: the general factor fitted to them implies a positive
//      correlation where the data hold a negative one, so the result carries a warning;
//   7. itemsPerGroupFactor counts salient loadings only (0.2 or more in size, the cut psych::omega prints by);
//   8. the conventions say that psych extracts by minimum residual.
// Reference numbers: the second-order loadings are a one-factor maximum-likelihood fit done in SciPy 1.18.1
// (L-BFGS-B over the log uniquenesses, bounds 0.005 to 1, 61 starts, lowest kept; nothing of Tally's engine), the
// salient counts are taken from the SciPy group loadings of refs-omegah.json and from the loadings Revelle prints for
// psych::omega(Thurstone) ("Using R and the psych package to find omega", 23 March 2025, pages 4 to 5).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createOmegaHierarchical, schmidLeiman } from '../omegah.mjs';
import { data as dataE, noBadNumbers } from './helpers.mjs';
import { THURSTONE } from './exact.mjs';

const dir = new URL('../../../docs/jobs/partly-b3-psychometrics/', import.meta.url);
const refs = JSON.parse(readFileSync(new URL('refs-omegah.json', dir), 'utf8')), data = JSON.parse(readFileSync(new URL('data-omega.json', dir), 'utf8'));
const O = createOmegaHierarchical();
const near = (got, want, tol, label) => assert.ok(typeof got === 'number' && Number.isFinite(got) && Math.abs(got - want) <= tol, `${label}: got ${got}, expected ${want}`);
const sum = a => a.reduce((s, v) => s + v, 0);
const implied = (P, Phi) => P.map((a, i) => P.map((b, j) => (i === j ? 1 : sum(a.map((x, q) => x * sum(b.map((y, w) => Phi[q][w] * y)))))));
const P3 = [[0.8, 0, 0], [0.7, 0, 0], [0.6, 0, 0], [0, 0.8, 0], [0, 0.7, 0], [0, 0.6, 0], [0, 0, 0.8], [0, 0, 0.7], [0, 0, 0.6]];
const NOT_POSITIVE = 'factor_correlations_not_all_positive', FEW = 'group_factor_with_fewer_than_three_salient_items';
// an item counts for the group factor it loads on most, and only when that loading is 0.2 or more in size
const salient = group => { const c = group[0].map(() => 0); for (const row of group) { let b = 0; row.forEach((v, k) => { if (Math.abs(v) > Math.abs(row[b])) b = k; }); if (Math.abs(row[b]) >= 0.2) c[b]++; } return c; };

test('finding 6: a negative correlation between two group factors is warned, with the SciPy second-order loadings', () => {
  // SciPy: phi13 = -0.30 -> g = 0.5000597741, 0.9975008544, 0.3993278465 (objective 0.5071376669, factor 2 on its floor);
  //        phi13 = -0.05 -> g = 0.5006543146, 0.9974988745, 0.4001624606 (objective 0.1052763539)
  for (const [phi13, g] of [[-0.3, [0.5000597741, 0.9975008544, 0.3993278465]], [-0.05, [0.5006543146, 0.9974988745, 0.4001624606]]]) {
    const Phi = [[1, 0.5, phi13], [0.5, 1, 0.4], [phi13, 0.4, 1]], s = schmidLeiman(P3, Phi);
    assert.equal(s.error, undefined);
    g.forEach((v, k) => near(s.secondOrder[k], v, 2e-6, `phi13 ${phi13}, second-order ${k}`));
    // the general factor implies a positive correlation (0.20) between factors 1 and 3: the reason for the warning
    assert.ok(s.secondOrder[0] * s.secondOrder[2] > 0.19);
    assert.ok(s.warnings.includes(NOT_POSITIVE), 'warnings: ' + s.warnings);
    assert.ok(s.warnings.includes('second_order_uniqueness_at_lower_bound'));
    // the whole analysis from the correlation matrix that model implies carries the same warning
    const r = O.fromCorrelation(implied(P3, Phi));
    noBadNumbers(r);
    // one outcome only (review of a21af78e5, finding 7): analysed, warned, and each item's general loading is its
    // loading times the SciPy second-order loading of its factor (items in threes, in the order of P3)
    assert.equal(r.ok, true, 'phi13 ' + phi13 + ': ' + r.reason);
    assert.ok(r.warnings.includes(NOT_POSITIVE), 'warnings: ' + r.warnings);
    P3.forEach((row, i) => near(r.generalLoadings[i], row[Math.floor(i / 3)] * g[Math.floor(i / 3)], 2e-6, `phi13 ${phi13}, general loading of item ${i + 1}`));
  }
  assert.equal(O.fromCorrelation(implied(P3, [[1, 0.5, -0.3], [0.5, 1, 0.4], [-0.3, 0.4, 1]])).ok, true);
  // a correlation of exactly zero is not positive either (four group factors, one unrelated pair)
  const g4 = [0.8, 0.6, 0.7, 0.5], Phi4 = g4.map((a, i) => g4.map((b, j) => (i === j ? 1 : (i + j === 3 && i * j === 0) ? 0 : a * b)));
  const P4 = Array.from({ length: 12 }, (_, i) => [0, 1, 2, 3].map(k => (k === Math.floor(i / 3) ? 0.8 - 0.1 * (i % 3) : 0)));
  const s4 = schmidLeiman(P4, Phi4);
  assert.equal(s4.error, undefined); assert.ok(s4.warnings.includes(NOT_POSITIVE));
});

test('finding 6: group factors that are all positively correlated are not warned', () => {
  assert.deepEqual(schmidLeiman(P3, [[1, 0.5, 0.3], [0.5, 1, 0.4], [0.3, 0.4, 1]]).warnings, []);
  for (const r of [O.fromCorrelation(THURSTONE), O.omegaHierarchical(data.three.rows), O.omegaHierarchical(data.four.rows, { factors: 4 })]) { assert.equal(r.ok, true); assert.ok(!r.warnings.includes(NOT_POSITIVE)); }
  // two group factors: a negative correlation is still refused, a positive one never carries this warning
  assert.ok(!O.fromCorrelation(THURSTONE, { factors: 2 }).warnings.includes(NOT_POSITIVE));
});

test('finding 7: itemsPerGroupFactor counts salient loadings only (0.2 or more), as in the reference loadings', () => {
  // psych::omega(Thurstone) as printed by Revelle: every item has its largest group loading printed (0.2 or more)
  const pub = refs.published, printed = [0, 0, 0];
  pub.groupOf.forEach((k, i) => { assert.ok(Math.abs(pub.groupLargest[i]) >= 0.2); printed[k]++; });
  assert.deepEqual(printed, [3, 3, 3]); assert.deepEqual(O.fromCorrelation(THURSTONE).itemsPerGroupFactor, printed);
  // every raw-data case of the SciPy reference: the counts from the reference's own group loadings
  const want = { 'three-3': [3, 3, 3], 'four-4': [4, 4, 4, 4], 'two-2': [4, 4], 'four-3': [6, 4, 4] };
  let checked = 0;
  for (const c of refs.cases.filter(q => q.data && q.factors > 1)) {
    const r = O.omegaHierarchical(data[c.data].rows, { factors: c.factors });
    assert.equal(r.ok, true); assert.deepEqual(salient(c.group), want[c.id], c.id + ' (reference loadings)'); assert.deepEqual(r.itemsPerGroupFactor, want[c.id], c.id);
    assert.ok(!r.warnings.includes(FEW)); checked++;
  }
  assert.equal(checked, 4);
  // four-3: two of the sixteen items load below 0.2 on every group factor and are counted for none
  assert.equal(sum(want['four-3']), 14);
});

test('finding 7: a group factor with fewer than three salient items is said, in a model written down exactly', () => {
  // second-order loadings 0.8, 0.6, 0.9; the third block loads 0.4 on its factor, so its group loadings are
  // 0.4 sqrt(1 - 0.81) = 0.174: below 0.2. Blocks one and two: 0.8, 0.7, 0.6 times 0.6 and 0.75, 0.65, 0.55 times 0.8.
  const g = [0.8, 0.6, 0.9], Phi = g.map((a, i) => g.map((b, j) => (i === j ? 1 : a * b)));
  const P = [[0.8, 0, 0], [0.7, 0, 0], [0.6, 0, 0], [0, 0.75, 0], [0, 0.65, 0], [0, 0.55, 0], [0, 0, 0.4], [0, 0, 0.4], [0, 0, 0.4]];
  const r = O.fromCorrelation(implied(P, Phi));
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200)); noBadNumbers(r);
  for (let i = 6; i < 9; i++) near(Math.max(...r.groupLoadings[i].map(Math.abs)), 0.4 * Math.sqrt(1 - 0.81), 1e-5, 'weak group loading ' + i);
  assert.deepEqual(r.itemsPerGroupFactor.slice().sort(), [0, 3, 3]); assert.deepEqual(r.itemsPerGroupFactor, salient(r.groupLoadings));
  assert.ok(r.warnings.includes(FEW), 'warnings: ' + r.warnings);
  // right-or-wrong items, two group factors: analysed as before, now with the count of salient items and the warning
  const b = O.omegaHierarchical(dataE.binary.rows, { factors: 2 });
  assert.equal(b.ok, true); assert.deepEqual(b.itemsPerGroupFactor, salient(b.groupLoadings)); assert.deepEqual(b.itemsPerGroupFactor, [4, 2]); assert.ok(b.warnings.includes(FEW));
  // fewer than three items of any size on a group factor is still refused
  const few = O.omegaHierarchical(data.one.rows, { factors: 2 });
  assert.equal(few.ok, false); assert.equal(few.reason, 'fewer_than_three_items_per_group_factor');
});

test('finding 8: the conventions name psych\'s extraction and the rule on factor correlations as it is applied', () => {
  const c = O.fromCorrelation(THURSTONE).conventions;
  assert.match(c.model, /psych::omega extracts by minimum residual/);
  assert.match(c.identified, /no pair of group factors is positively correlated/); assert.match(c.identified, /warn/);
  assert.match(c.groupFactors, /0\.2/);
});
