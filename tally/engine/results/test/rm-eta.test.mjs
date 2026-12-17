// Overall effect size of the repeated-measures ANOVA (factorial.mjs, repeated; engine ids rmanova, logrmanova):
// partial eta squared with a 95% interval by noncentral F inversion, generalised eta squared as a point.
// References: refs-rm-eta.json (format tally-reference-cases/1), made by docs/jobs/rm-eta-ci/make_refs_rm_eta.R with
// R 4.3.3, afex 1.3.1 and effectsize 0.8.6: F, epsilons and both points from afex and effectsize; the noncentrality
// (at the Greenhouse-Geisser df for the interval given, at the Huynh-Feldt df for its sensitivity)
// limits from pf(ncp =) with uniroot and, apart, from effectsize::F_to_eta2. Tolerances are in the file, per value:
// points 1e-10 relative; lambda 1e-6 (R's noncentral F stops near 1e-9); interval limits 1e-7 absolute; effectsize's
// own limits 1e-4 (its root-finder stops early). All data invented. Choices and evidence: docs/jobs/rm-eta-ci/NOTES.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../factorial.mjs';
import { load as loadBoost } from '../../distributions/module/tally_dist.mjs';
import { etaSquaredInterval } from '../effectci.mjs';
import { check, within } from '../../reference/case-format.mjs';

const FILE = JSON.parse(readFileSync(new URL('./refs-rm-eta.json', import.meta.url)));
const X = await load(), B = await loadBoost();
const at = (o, path) => path.split('.').reduce((v, k) => (v == null ? v : v[k]), o);
const run = c => X[c.obtain.fn](...c.obtain.args);
const POINTS = FILE.cases.filter(c => c.id.endsWith('.points')), INTERVALS = FILE.cases.filter(c => c.id.endsWith('.interval'));
const pointsOf = c => POINTS.find(p => p.id === c.id.replace('.interval', '.points'));

test('the reference file is sound and holds the four kinds of case asked for', () => {
  assert.deepEqual(check(FILE), []);
  assert.equal(POINTS.length, 6); assert.equal(INTERVALS.length, 6);
  for (const kind of ['ordinary', 'sphericity', 'small_n6', 'large']) assert.ok(POINTS.some(c => c.id === `rmeta.${kind}.points`), kind);
  assert.equal(at(POINTS.find(c => c.id === 'rmeta.small_n6.points'), 'data.units'), 6);
  const eps = id => POINTS.find(c => c.id === id).expected.find(e => e.name === 'huynhFeldtEpsilon').value;
  assert.ok(eps('rmeta.sphericity.points') < 0.75, 'the sphericity case has a clear departure');
});

for (const c of FILE.cases) test(`${c.id}: ${c.method} (${c.reference.tool})`, () => {
  const r = run(c);
  assert.ok(r.ok, r.reason);
  for (const e of c.expected) {
    const got = at(r, c.obtain.read[e.name]);
    assert.equal(within(got, e.value, e.tolerance), true, `${e.name}: Tally ${got}, reference ${e.value}`);
  }
  if (c.reference.truncatedAtZero) {
    assert.equal(r.variance.truncatedAtZero, c.reference.truncatedAtZero.greenhouseGeisser, 'cut off at 0, given');
    assert.equal(r.sensitivity.result.variance.truncatedAtZero, c.reference.truncatedAtZero.huynhFeldt, 'cut off at 0, sensitivity');
  }
});

test('rules that always hold: range, the interval holds the point, generalised below partial, wider at a higher level', () => {
  let cut = 0, open = 0;
  for (const c of POINTS) {
    const r = run(c), v = r.variance, t = r.test.table, g = v.generalisedEtaSquared;
    assert.equal(v.kind, 'partial_eta_squared'); assert.equal(v.of, 'population_partial_eta_squared'); assert.equal(v.level, 0.95);
    assert.equal(v.method, 'noncentral_f_inversion');
    assert.ok(v.partialEtaSquared >= 0 && v.partialEtaSquared <= 1 && v.ci[0] >= 0 && v.ci[1] <= 1 && v.ci[0] <= v.ci[1], c.id);
    assert.ok(v.ci[0] <= v.partialEtaSquared && v.partialEtaSquared <= v.ci[1], `${c.id}: point ${v.partialEtaSquared} outside [${v.ci}]`);
    // the points from the table of sums of squares (Bakeman 2005, one within-unit factor: units' spread joins the denominator)
    assert.ok(Math.abs(v.partialEtaSquared - t.condition.ss / (t.condition.ss + t.error.ss)) < 1e-14);
    assert.ok(Math.abs(g.estimate - t.condition.ss / (t.condition.ss + t.units.ss + t.error.ss)) < 1e-14);
    assert.ok(g.estimate > 0 && g.estimate <= v.partialEtaSquared, c.id);
    // the same F and df as the test shown give a wider interval at a higher level
    const lv = L => etaSquaredInterval(B, r.test.value, r.sensitivity.result.df[0], r.sensitivity.result.df[1], L, v.conversionN).ci;
    const [a, b, d] = [0.9, 0.95, 0.99].map(lv);
    assert.ok(a[0] >= b[0] && b[0] >= d[0] && a[1] < b[1] && b[1] < d[1], `${c.id}: levels`);
    assert.deepEqual(b, v.ci);
    v.truncatedAtZero ? cut++ : open++;
  }
  assert.ok(cut > 0 && open > 0, 'both a cut-off and an open lower limit are covered');
});

test('experimental units: n is the number of units, never units times conditions', () => {
  for (const c of POINTS) {
    const r = run(c), v = r.variance, n = c.data.units, k = c.data.groups.length;
    assert.equal(v.units, n); assert.equal(r.counts.total, n);
    assert.deepEqual(r.test.dfUncorrected, [k - 1, (k - 1) * (n - 1)]);
    // the interval is built on the Greenhouse-Geisser df, and the conversion on units x (conditions - 1), scaled alike
    const e = r.sensitivity.result.epsilon;
    assert.ok(Math.abs(v.conversionN - e * n * (k - 1)) < 1e-12); assert.equal(v.conversion, 'lambda_over_lambda_plus_n');
    assert.equal(v.conversionBasis, 'epsilon_times_units_times_conditions_minus_1');
    v.lambda.forEach((l, i) => assert.ok(Math.abs(v.ci[i] - l / (l + e * n * (k - 1))) < 1e-14));
  }
  // the same measurements entered as if every unit were two (each row twice) are a different, wrongly narrow answer:
  // the engine counts what it is given, so the count it reports must be the rows it was given, and the interval moves.
  const c = POINTS[0], g = c.obtain.args[0], twice = X.repeated(g.map(q => ({ name: q.name, values: [...q.values, ...q.values] })));
  assert.equal(twice.variance.units, 2 * c.data.units);
  const once = run(c).variance;
  assert.ok(twice.variance.ci[1] - twice.variance.ci[0] < once.ci[1] - once.ci[0]);
});

// Changed after the science review (28 Nov 2026): on the Huynh-Feldt df the interval covered too little when sphericity
// fails (AR(1), 91.6 to 92.8% in docs/jobs/rm-eta-ci/coverage_sim.out; Greenhouse-Geisser 93.3 to 96.3%), so the interval
// given is on the Greenhouse-Geisser df although the main test stays Huynh-Feldt; the Huynh-Feldt interval is the sensitivity.
test('the interval given is on the Greenhouse-Geisser df, always marked approximate; the Huynh-Feldt interval is the sensitivity', () => {
  let differ = 0;
  for (const c of POINTS) {
    const r = run(c), v = r.variance, s = r.sensitivity.result.variance;
    assert.equal(v.correction, 'greenhouse_geisser'); assert.equal(v.epsilon, r.sensitivity.result.epsilon); assert.equal(v.approximate, true);
    assert.equal(v.dfDiffersFromTest, true); assert.equal(r.test.correction, 'huynh_feldt_lecoutre');
    assert.equal(s.correction, 'huynh_feldt_lecoutre'); assert.equal(s.epsilon, r.test.epsilon); assert.equal(s.approximate, r.test.epsilon < 1);
    // a 95% two-sided interval starts above 0 exactly when the one-sided F test's P is below 0.025, on the same df
    assert.equal(v.truncatedAtZero, !(r.sensitivity.result.p < 0.025), c.id); assert.equal(s.truncatedAtZero, !(r.test.p < 0.025), c.id);
    assert.ok(s.ci[0] <= v.partialEtaSquared && v.partialEtaSquared <= s.ci[1]);
    // fewer df: the Greenhouse-Geisser interval is never the narrower one
    assert.ok(v.epsilon <= s.epsilon && v.ci[1] - v.ci[0] >= s.ci[1] - s.ci[0] - 1e-12, c.id);
    if (v.ci[1] !== s.ci[1]) differ++;
  }
  assert.ok(differ > 0);
});

test('generalised eta squared is a point only, with the reason; an F beyond the domain keeps both points', () => {
  const g = run(POINTS[0]).variance.generalisedEtaSquared;
  assert.equal(g.ci, null); assert.equal(g.reason, 'no_published_interval'); assert.equal(g.kind, 'generalised_eta_squared');
  assert.equal(g.denominator, 'condition_units_error');
  const base = [0.3, -0.2, 0.5, 0.1, -0.4, 0.2, 0, -0.1], wig = [1, -1, 2, 0, -2, 1, -1, 0];
  const far = X.repeated([0, 10, 20].map((m, j) => ({ name: 'c' + j, values: base.map((u, i) => m + u + 1e-4 * wig[(i + 3 * j) % 8]) })));
  assert.ok(far.ok, far.reason);
  assert.equal(far.variance.ci, null); assert.equal(far.variance.reason, 'noncentrality_beyond_domain');
  assert.ok(far.variance.partialEtaSquared > 0.999 && far.variance.partialEtaSquared <= 1);
  assert.ok(far.variance.generalisedEtaSquared.estimate > 0.99 && far.variance.generalisedEtaSquared.reason === 'no_published_interval');
});

test('on logs the sums of squares, and so both points, are those of the logged values', () => {
  const c = POINTS.find(q => q.id === 'rmeta.log_scale.points'), g = c.obtain.args[0];
  const logged = X.repeated(g, { log: true }), byHand = X.repeated(g.map(q => ({ name: q.name, values: q.values.map(Math.log) })));
  assert.equal(logged.scale, 'log');
  assert.ok(Math.abs(logged.variance.partialEtaSquared - byHand.variance.partialEtaSquared) < 1e-14);
  assert.deepEqual(logged.variance.ci, byHand.variance.ci);
  assert.notEqual(logged.variance.partialEtaSquared, X.repeated(g).variance.partialEtaSquared);
});
