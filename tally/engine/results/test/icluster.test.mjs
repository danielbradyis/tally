// results/icluster.mjs against R 4.3.3 (refs-icluster.json, made by make_refs_icluster.R on invented fly data):
// bin edges and rows built independently in R; glm binomial cloglog with offset (coefficients), geepack::geeglm
// 1.3.10 geese, independence (coefficients; its plain sandwich SE checks the base-R construction), a base-R Mancl-DeRouen covariance (interval, P), and
// survival::survreg 3.5-8 Weibull interval2 (coefficients, scale, naive covariance) with the vial-robust covariance
// V M V from exact per-fly scores (numDeriv); survreg's own cluster covariance differs (inexact dfbeta for intervals). Tolerance 1e-6
// relative throughout. The rows are checked independently: R maximises the flies' interval-censored likelihood directly
// (no rows) and the coefficients must match. Since 19 November 2026 ("icluster few vials: CR2") the reported intervals
// and P are the CR2 / Bell-McCaffrey rule; the R Mancl-DeRouen and scaled-Weibull numbers above are now checked on the
// values kept as information (information.manclDeRouen, sensitivity.scaled), unchanged. The rule itself is checked
// against refs-icluster-cr2.json (make_refs_icluster_cr2.py: an independent NumPy residual-space CR2 and
// Bell-McCaffrey df with its own glm fit; 1e-8 for the GEE, 1e-6 for the Weibull part, whose scores are finite
// differences at R's estimate; P and limits from mpmath's t). The R check (clubSandwich) is in icluster-r.test.mjs (19 November, r-checks-2).
// The stored null simulation (icluster-sim.json) is re-run for its first data sets of one cell and its table checked.
// Run: npm test (from tally/engine/results).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, binEdges, personPeriod, mergeBins, MIN_SMALL_DF } from '../icluster.mjs';
import { cell as simCell, DESIGNS, dataset as simData, rng, OPT } from './icluster-sim.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-icluster.json', import.meta.url)));
const CR2 = JSON.parse(readFileSync(new URL('./refs-icluster-cr2.json', import.meta.url)));
const SIM = JSON.parse(readFileSync(new URL('./icluster-sim.json', import.meta.url)));
const I = await load();
const near = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= 1e-10 + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const TOL = 1e-6;

for (const [k, c] of REF.cases.entries()) {
  const r = I.icluster(c.data, { withinLevels: ['wt', 'mut'], treatmentLevels: ['std', 'yeast'] });
  test(`${c.id}: bins and rows as built in R`, () => {
    assert.ok(r.ok, r.reason);
    assert.deepEqual(r.model.edges, c.edges); assert.equal(r.model.K, c.K); assert.equal(r.model.rows, c.rows);
    assert.equal(r.model.bins.reduce((s, b) => s + b.deaths, 0), c.deaths);
    assert.equal(c.deaths, c.foundDead); assert.equal(c.foundDead, c.data.foundDead.filter(v => v != null).length);   // every death has its row
    assert.equal(r.model.df, c.df); assert.equal(r.model.clusters, c.G);
  });
  test(`${c.id}: coefficients against glm and geepack; MD SE against base R (whose plain sandwich matches geepack san.se)`, () => {
    assert.equal(r.model.coefficients.length, c.names.length);
    c.glm.coefficients.forEach((b, i) => { near(r.model.coefficients[i], b, TOL, `coef ${c.names[i]} (glm)`); near(r.model.coefficients[i], c.geepack.coefficients[i], TOL, `coef ${c.names[i]} (geepack)`); });
    c.flyMLE.forEach((b, i) => near(r.model.coefficients[i], b, TOL, `coef ${c.names[i]} (direct fly likelihood, no rows)`));
    c.md.se.forEach((s, i) => near(r.model.se[i], s, TOL, `MD se ${c.names[i]}`));
    c.lz.se.forEach((s, i) => near(s, c.geepack.se[i], TOL, `base-R sandwich vs geepack ${c.names[i]}`));
  });
  test(`${c.id}: interaction, simple effects and line ratios, Mancl-DeRouen with t on G - p (information since 19 November)`, () => {
    const chk = (q, ref, what) => { near(Math.log(q.estimate), ref.log, TOL, what + ' log'); near(q.se, ref.se, TOL, what + ' se');
      near(Math.log(q.ci[0]), ref.lower, TOL, what + ' lower'); near(Math.log(q.ci[1]), ref.upper, TOL, what + ' upper'); near(q.p, ref.p, TOL, what + ' P'); };
    const md = r.information.manclDeRouen;
    chk(md, c.interaction, 'interaction'); assert.equal(md.df, c.df); assert.equal(md.information, true);
    md.simple.forEach((q, j) => chk(q, c.simple[j], `simple ${j}`));
    md.line.forEach((q, j) => chk(q, c.line[j], `line ${j}`));
    // the point estimates reported under the rule are the same
    near(Math.log(r.effect.estimate), c.interaction.log, TOL, 'rule log');
    r.follow.effects.forEach((q, j) => near(Math.log(q.estimate), c.simple[j].log, TOL, `rule simple ${j} log`));
    // Holm on the rule's P; since the CR2 rule, a simple effect can be withheld (one_bin_8vials: Bell-McCaffrey df about 2),
    // and then the other gets min(1, 2p) with holmPartner 'withheld'
    const ps = r.follow.effects.map(q => q.p), lo = Math.min(...ps);
    if (ps.every(v => v != null)) r.follow.effects.forEach(q => near(q.pHolm, q.p === lo ? Math.min(1, 2 * lo) : Math.max(Math.min(1, 2 * lo), q.p), 1e-12, 'Holm'));
    else r.follow.effects.forEach(q => { if (q.p == null) { assert.equal(q.resultClass, 'C7'); assert.equal(q.reason, 'too_few_effective_clusters'); } else { near(q.pHolm, Math.min(1, 2 * q.p), 1e-12, 'Holm partner withheld'); assert.equal(q.holmPartner, 'withheld'); } });
  });
  test(`${c.id}: Weibull sensitivity against survreg with cluster`, () => {
    const s = r.sensitivity.result;
    assert.ok(s, r.sensitivity.reason);
    c.survreg.coefficients.slice(0, 4).forEach((b, i) => near(s.coefficients[i], b, TOL, `survreg coef ${i}`));
    near(s.scale, c.survreg.scale, TOL, 'scale'); near(s.logLik, c.survreg.logLik, TOL, 'logLik');
    const e = r.sensitivity.scaled, ref = c.survreg.interaction;   // the scaled sandwich, information since 19 November
    assert.equal(e.information, true); near(Math.log(s.effect.estimate), ref.log, TOL, 'log ratio (rule)');
    near(Math.log(e.estimate), ref.log, TOL, 'log ratio'); near(e.se, ref.se, TOL, 'robust se (scaled)');
    near(Math.log(e.ci[0]), ref.lower, TOL, 'lower'); near(Math.log(e.ci[1]), ref.upper, TOL, 'upper'); near(e.p, ref.p, TOL, 'P');
    c.survreg.robustCov.forEach((row, a) => row.forEach((v, b) => near(s.robustCov[a][b], v, TOL, `robust cov ${a},${b}`)));
  });
  test(`${c.id}: the few-cluster rule (CR2, Bell-McCaffrey df, design df) against the NumPy residual-space reference`, () => {
    const P = CR2.cases[k]; assert.equal(P.id, c.id);
    P.glmCoefficients.forEach((b, i) => near(r.model.coefficients[i], b, 1e-8, `glm coef ${i} (NumPy IRLS)`));
    P.cr2Cov.forEach((row, a) => row.forEach((v, b) => near(r.model.covCR2[a][b], v, 1e-8, `CR2 cov ${a},${b}`)));
    const level = r.level, cases = [['interaction', r.effect], ['simple0', r.follow.effects[0]], ['simple1', r.follow.effects[1]], ['line0', r.line[0]], ['line1', r.line[1]]];
    for (const [nm, q] of cases) {
      const ref = P.gee[nm];
      near(q.coefficient, ref.coef, 1e-8, nm + ' coef'); near(q.se, ref.se, 1e-8, nm + ' CR2 se'); near(q.df, ref.df, 1e-8, nm + ' BM df'); near(q.designDf, ref.designDf, 1e-8, nm + ' design df');
      assert.equal(q.variance, 'CR2');
      if (Math.min(ref.df, ref.designDf) >= MIN_SMALL_DF) {
        assert.ok(q.p != null && q.ci, nm + ' answered');
        // P and limits against mpmath's Student t on the BM df
        near(q.t, ref.coef / ref.se, 1e-8, nm + ' t'); near(q.p, ref.p, 1e-8, nm + ' P');
        near(Math.log(q.ci[0]), ref.lower, 1e-8, nm + ' lower'); near(Math.log(q.ci[1]), ref.upper, 1e-8, nm + ' upper');
      } else assert.equal(q.p, null, nm + ' withheld');
    }
    assert.equal(r.test.df, r.effect.df); assert.equal(r.test.method, 'gee_cr2_bm_t'); near(r.test.p, r.effect.p, 1e-15, 'test P');
    const w = r.sensitivity.result.effect;
    near(w.coefficient, P.weibull.coef, 1e-6, 'Weibull coef'); near(w.se, P.weibull.se, 1e-6, 'Weibull CR2 se'); near(w.df, P.weibull.df, 1e-6, 'Weibull BM df');
    near(w.designDf, P.weibull.designDf, 1e-8, 'Weibull design df'); assert.equal(w.method, 'weibull_aft_robust_cr2_t');
    if (P.weibull.p != null) { near(w.p, P.weibull.p, 1e-6, 'Weibull P'); near(Math.log(w.ci[0]), P.weibull.lower, 1e-6, 'Weibull lower'); near(Math.log(w.ci[1]), P.weibull.upper, 1e-6, 'Weibull upper'); }
    else assert.equal(w.p, null, 'Weibull withheld');
    assert.equal(r.sensitivity.id, 'weibull_aft_cluster_cr2');
  });
}

test('stored null simulation: the first data sets of one cell re-run from its seed give the stored counts', () => {
  const stored = SIM.cells.find(x => x.design === 'nested-2222'), d = DESIGNS.find(x => x.id === 'nested-2222');
  const got = simCell(I, d, stored.first.reps, stored.seed);
  for (const key of ['refused', 'tests', 'reject', 'sensTests', 'sensReject', 'oldReject', 'oldSensReject']) assert.equal(got[key], stored.first[key], key);
});

test('stored null simulation: size of the rule (a withheld P is no rejection) at most 0.05 + 2 MC SE; the old sensitivity far above', () => {
  assert.equal(SIM.cells.length, DESIGNS.length);
  for (const c of SIM.cells) {
    const lim = 0.05 + 2 * Math.sqrt(0.05 * 0.95 / c.reps);
    assert.ok(c.reject / c.reps <= lim, `${c.design}: main ${c.reject}/${c.reps}`);
    assert.ok(c.sensReject / c.reps <= lim, `${c.design}: sensitivity ${c.sensReject}/${c.reps}`);
    if (c.G >= 6) assert.ok(c.tests >= 0.9 * c.reps, `${c.design}: main answered ${c.tests}`);
    // also among the data sets that get a P (100 or more), so withholding does not hide a liberal test
    for (const [rej, n, what] of [[c.reject, c.tests, 'main'], [c.sensReject, c.sensTests, 'sensitivity']])
      if (n >= 100) assert.ok(rej / n <= 0.05 + 2 * Math.sqrt(0.05 * 0.95 / n), `${c.design}: ${what} conditional ${rej}/${n}`);
  }
  assert.ok(Math.max(...SIM.cells.map(c => c.oldSensReject / c.reps)) > 0.1, 'the scaled Weibull sandwich was liberal');
  // 5 vials, both lines in every vial: no P under the rule (Bell-McCaffrey df below 3)
  assert.equal(SIM.cells.find(c => c.design === 'crossed-5').tests, 0);
});

test('rows: censoring part-way through a bin keeps the time seen alive; death rows carry the interval length', () => {
  const pp = personPeriod([3, 7, 10], [4, null, null], [0, 4, 10]);
  assert.deepEqual(pp.row, [0, 0, 1, 1, 2, 2]); assert.deepEqual(pp.y, [0, 1, 0, 0, 0, 0]); assert.deepEqual(pp.bin, [1, 1, 1, 2, 1, 2]);
  pp.offset.forEach((o, i) => near(o, Math.log([3, 1, 4, 3, 4, 6][i]), 1e-15, 'offset'));
  // a death whose lastAlive sits on an edge: its death row falls whole in the next bin
  const q = personPeriod([4, 4], [5, null], [0, 4, 10]);
  assert.deepEqual(q.row, [0, 0, 1]); assert.deepEqual(q.y, [0, 1, 0]); assert.deepEqual(q.bin, [1, 2, 1]);
  q.offset.forEach((o, i) => near(o, Math.log([4, 1, 4][i]), 1e-15, 'offset'));
  // a bin with no time seen alive is merged with its neighbour
  assert.deepEqual(mergeBins([1, 1, 0], [2, 2, 1], [0, 1, 2]), [0, 2]);
  // no edge strictly inside a death interval: (2, 6] rules out 3 and 4
  const e = binEdges([2, 1, 3, 8], [6, 2, 4, null], 4);
  assert.ok(e.every(x => !(x > 2 && x < 6)), String(e)); assert.equal(e[0], 0); assert.equal(e[e.length - 1], 8);
});

test('refusals and the few-vial rule', () => {
  const c = REF.cases[1].data, opt = { withinLevels: ['wt', 'mut'], treatmentLevels: ['std', 'yeast'] };
  assert.equal(I.icluster({ ...c, foundDead: c.foundDead.map((v, i) => (i === 0 ? c.lastAlive[0] : v)) }, opt).reason, 'found_dead_not_after_last_alive');
  assert.equal(I.icluster({ ...c, within: c.within.map(() => 'wt') }, opt).reason, 'wrong_number_of_levels');
  const nodeath = { ...c, foundDead: c.foundDead.map((v, i) => (c.within[i] === 'wt' && c.treatment[i] === 'std' ? null : v)) };
  assert.equal(I.icluster(nodeath, opt).reason, 'separation');
  // 4 vials: refused, C7
  const keep = c.cluster.map(k => ['v0001', 'v0101', 'v1001', 'v1101'].includes(k));
  const sub = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.filter((_, i) => keep[i])]));
  const r = I.icluster(sub, opt);
  assert.equal(r.reason, 'fewer_than_5_clusters'); assert.equal(r.resultClass, 'C7');
  const only = ks => { const k = c.cluster.map(x => ks.includes(x)); return Object.fromEntries(Object.entries(c).map(([n, v]) => [n, v.filter((_, i) => k[i])])); };
  // 5 vials, three cells in one vial each: refused
  assert.equal(I.icluster(only(['v0001', 'v0002', 'v0101', 'v1001', 'v1101']), opt).reason, 'a_cell_has_fewer_than_2_clusters');
  // 8 vials: one bin (K = 1), G - p = 4 (MD information), flagged; the rule's df and its warning
  const r8 = I.icluster(only(['v0001', 'v0002', 'v0101', 'v0102', 'v1001', 'v1002', 'v1101', 'v1102']), opt);
  assert.ok(r8.ok, r8.reason); assert.equal(r8.model.K, 1); assert.equal(r8.model.df, 4); assert.ok(r8.checks.some(q => q.id === 'few_df'));
  assert.equal(r8.information.manclDeRouen.df, 4);
  const eff = r8.checks.find(q => q.id === 'effective_df'); assert.ok(eff && eff.value === r8.effect.df && eff.designDf === r8.effect.designDf);
  if (r8.effect.p != null) { assert.ok(r8.warnings.includes('few_effective_clusters')); assert.equal(eff.outcome, 'few'); }
  else { assert.equal(r8.test, null); assert.equal(r8.testReason, 'too_few_effective_clusters'); assert.equal(r8.resultClass, 'C7'); }
  // a vial spanning cells is allowed and noted
  const span = { ...c, cluster: c.cluster.map((k, i) => (i === 0 ? c.cluster[c.cluster.length - 1] : k)) };
  const s = I.icluster(span, opt);
  assert.ok(s.ok, s.reason); assert.ok(s.checks.some(q => q.id === 'clusters_span_cells'));
});

test('too few effective vials: 5 vials holding both lines, no P or limits, point estimates kept, Mancl-DeRouen as information', () => {
  const r = I.icluster(simData(rng(7), DESIGNS.find(x => x.id === 'crossed-5')), OPT);
  assert.ok(r.ok, r.reason);
  assert.ok(!(Math.min(r.effect.df, r.effect.designDf) >= MIN_SMALL_DF), `df ${r.effect.df}, design ${r.effect.designDf}`);
  assert.equal(r.test, null); assert.equal(r.testReason, 'too_few_effective_clusters'); assert.equal(r.resultClass, 'C7');
  assert.equal(r.effect.ci, null); assert.equal(r.effect.p, null); assert.ok(Number.isFinite(r.effect.estimate));
  assert.equal(r.effect.reason, 'too_few_effective_clusters');
  assert.equal(r.checks.find(q => q.id === 'effective_df').outcome, 'too_few');
  assert.ok(!r.warnings.includes('few_effective_clusters'));
  assert.ok(r.information.manclDeRouen.p != null);
  // the Weibull sensitivity: here one vial alone carries a contrast (leverage 1), so no CR2 at all; the old scaled value stays as information
  assert.equal(r.sensitivity.result, null); assert.equal(r.sensitivity.reason, 'cluster_leverage_one'); assert.equal(r.sensitivity.scaled.information, true);
});
