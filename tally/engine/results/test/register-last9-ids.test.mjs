// Register, last nine (25 Nov 2026) at the front door (index.mjs): nine statistics built and tested in the engine, reached here.
//   frequency_table, histogram, ecdf, density, bandwidth   ../../plotdata/distribution.mjs (1.4); bandwidth from a list or { values, rule }
//   generalised_esd                ../esd.mjs (1.13), its own id; the result keeps the file's form (analysis 'outliers', method 'generalised_esd')
//   auc_difference, partial_auc, precision_recall  ../roccompare.mjs (13.12): { score1, score2, outcome, units } (paired) or
//                                  { sampleA, sampleB } (independent); { score, outcome, units }
//   mixed-slopes-ladder            ../../mixed/slopes-ladder.mjs (7.7): { model, data }
//   mixed-fallback-ladder, cluster-summary  ../../mixed/fallback.mjs (7.10, 7.1): { model, data }; options cluster, simplify, weights
//   curve-form                     ../../nls/forms.mjs (8.27): { form, x, y }; imported only when load() runs
//   ic50-rules, ic50-relative, ic50-absolute  ../../nls/ic50.mjs (10.2): { model: 'LL3' | 'LL4' | 'LL5', x, y }, the curve fitted here;
//                                  ic50-across-runs: a list or { values }. The bend rule stays marked provisional.
//   parametric-survival, parametric-survival-quantile, probability-plot-positions  ../../survival/parametric.mjs (12.9): the data
//                                  columns with options time, event, terms, family, ...; the quantile fits the model here (options p, at);
//                                  plot positions from a list or { times, events }
//   likelihood-ratio-test, likelihood-ratio-sequence, significance  ../../glm/lrtest.mjs (23.10): { small, big }; a list or { models };
//                                  { p } or { sigma }
// Each id is the `analysis` name its file gives (generalised_esd excepted, above), so results pass through unchanged.
// Here: registration, other spellings, that the front door gives the same result as the file called directly and the stored
// reference answers (NumPy and R for 1.4; Rosner and R for 1.13; pROC, scikit-learn for 13.12; lme4 for 7.7 and 7.10; R nls for
// 8.27 and 10.2; survreg for 12.9; R for 23.10), that bad input is refused { ok: false, analysis, reason }, and no NaN or Infinity.
// Run: node --test engine/results/test/register-last9-ids.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';
import { load as loadBoost } from '../../distributions/module/tally_dist.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { loadDist as loadNlsDist } from '../../nls/boost-dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { createMixed } from '../../mixed/mixed.mjs';
import { createNls } from '../../nls/nls.mjs';
import * as D from '../../plotdata/distribution.mjs';
import { createEsd } from '../esd.mjs';
import { createRocCompare } from '../roccompare.mjs';
import { createSlopesLadder } from '../../mixed/slopes-ladder.mjs';
import { createFallback } from '../../mixed/fallback.mjs';
import { createIc50 } from '../../nls/ic50.mjs';
import { createParametric } from '../../survival/parametric.mjs';
import { createLrTest } from '../../glm/lrtest.mjs';

const json = p => JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/' + p, import.meta.url), 'utf8'));
const A = await load();
const B = await loadBoost(), dist = await loadDist(), nd = await loadNlsDist();
const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url)));
const lm = createLm({ la, dist }), mixed = createMixed({ la, dist }), nls = createNls({ la, ...nd });
const ESD = createEsd({ B }), RC = createRocCompare({ dist: B }), LAD = createSlopesLadder({ mixed }), FB = createFallback({ mixed, lm, dist });
const IC = createIc50({ nls, dist: nd }), PS = createParametric({ dist }), LR = createLrTest({ dist });
const { createForms } = await import('../../nls/forms.mjs');   // after load(): the front door has imported it already
const FO = createForms({ nls, dist: nd });

const IDS = { frequency_table: 'distribution', histogram: 'distribution', ecdf: 'distribution', density: 'distribution', bandwidth: 'distribution',
  generalised_esd: 'esd', auc_difference: 'roccompare', partial_auc: 'roccompare', precision_recall: 'roccompare',
  'mixed-slopes-ladder': 'slopesladder', 'mixed-fallback-ladder': 'fallback', 'cluster-summary': 'fallback', 'curve-form': 'forms',
  'ic50-rules': 'ic50', 'ic50-relative': 'ic50', 'ic50-absolute': 'ic50', 'ic50-across-runs': 'ic50',
  'parametric-survival': 'parametric', 'parametric-survival-quantile': 'parametric', 'probability-plot-positions': 'parametric',
  'likelihood-ratio-test': 'lrtest', 'likelihood-ratio-sequence': 'lrtest', significance: 'lrtest' };
const SPELLINGS = { frequencies: 'frequency_table', kernel_density: 'density', esd: 'generalised_esd', rosner: 'generalised_esd', delong: 'auc_difference',
  slopes_ladder: 'mixed-slopes-ladder', fallback_ladder: 'mixed-fallback-ladder', cluster_summary: 'cluster-summary', curve_form: 'curve-form',
  ic50: 'ic50-absolute', pic50: 'ic50-across-runs', parametric_survival: 'parametric-survival', b10_life: 'parametric-survival-quantile',
  likelihood_ratio_test: 'likelihood-ratio-test', lr_test: 'likelihood-ratio-test', sigma_from_p: 'significance' };
const noNaN = (r, what) => { const bad = []; JSON.stringify(r, (k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad.push(k + ' = ' + v); return v; }); assert.deepEqual(bad, [], what + ': NaN or Infinity'); };
let compared = 0;
const near = (got, want, label, tol = 1e-9) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), label + ': got ' + got);
  assert.ok(Math.abs(got - want) <= tol * Math.abs(want) + 1e-12, `${label}: got ${got}, reference ${want}`); compared += 1;
};
const same = (id, got, want, name = id) => { assert.deepEqual(got, want, id); noNaN(got, id); assert.equal(got.analysis, name); };
const ok = (id, got, want, name) => { same(id, got, want, name); assert.equal(got.ok, true, id + ': ' + got.reason); };
const refused = (id, got, want, name) => { same(id, got, want, name); assert.equal(got.ok, false, id); assert.equal(typeof got.reason, 'string', id); assert.ok(got.reason.length > 0, id); };

test('the ids are registered with their parts and other spellings, and collide with nothing', () => {
  for (const [id, part] of Object.entries(IDS)) {
    assert.ok(id in META, id + ' missing from MAP in index.mjs');
    assert.equal(META[id].part, part, id); assert.equal(META[id].input, 'data', id); assert.equal(typeof A[id], 'function', id);
    assert.ok(!(id in ALIASES), id + ' is also an alias');
  }
  assert.deepEqual(A.unavailable, []);
  for (const [alias, id] of Object.entries(SPELLINGS)) { assert.equal(ALIASES[alias], id, alias); assert.ok(!(alias in META), alias); assert.strictEqual(A[alias], A[id], alias); }
  assert.equal(META.outliers.part, 'basic', 'the existing outliers id is unchanged');
});

test('1.4 distribution: the file\'s result and NumPy and R', () => {
  const c = json('a/refs-1.4.json').cases.normal40;
  const h = A.histogram(c.x, { bins: 7 });
  ok('histogram', h, D.histogram(c.x, { bins: 7 }));
  assert.deepEqual(h.count, c.histogram.bins7.counts); near(h.edges[1], c.histogram.bins7.edges[1], 'edge', 1e-12);
  ok('frequency_table', A.frequency_table(c.x, {}), D.frequencyTable(c.x, {}));
  const e = A.ecdf({ values: c.x }, {});
  ok('ecdf', e, D.ecdf({ values: c.x }, {}));
  ok('density', A.density(c.x, { bandwidth: 3 }), D.density(c.x, { bandwidth: 3 }));
  const b = A.bandwidth(c.x, {});
  ok('bandwidth', b, D.bandwidth(c.x, 'silverman'));
  near(b.value, c.bandwidth.nrd0, 'silverman', 1e-10);
  near(A.bandwidth({ values: c.x, rule: 'normal_reference' }, {}).value, c.bandwidth.nrd, 'normal reference', 1e-10);
  near(A.bandwidth(c.x, { rule: 'normal_reference' }).value, c.bandwidth.nrd, 'normal reference from the options', 1e-10);
  for (const id of ['histogram', 'ecdf', 'density', 'frequency_table']) {
    const f = { histogram: D.histogram, ecdf: D.ecdf, density: D.density, frequency_table: D.frequencyTable }[id];
    refused(id, A[id]('abc', {}), f('abc', {})); refused(id, A[id]([], {}), f([], {}));
  }
  refused('histogram', A.histogram(c.x, { rule: 'guess' }), D.histogram(c.x, { rule: 'guess' }));
  refused('bandwidth', A.bandwidth(c.x, { rule: 'guess' }), D.bandwidth(c.x, 'guess'));
  refused('bandwidth', A.bandwidth('abc', {}), D.bandwidth(undefined, 'silverman'));
});

test('1.13 generalised_esd: its own id; the file\'s result and Rosner\'s worked example', () => {
  const c = json('a/refs-1.13.json').cases.rosner54, o = { maxOutliers: c.maxOutliers, alpha: c.alpha };
  const r = A.generalised_esd(c.x, o);
  ok('generalised_esd', r, ESD.generalisedEsd(c.x, o), 'outliers');
  assert.equal(r.method, 'generalised_esd'); assert.equal(r.outliers, c.expect.outliers); assert.deepEqual(r.flagged.map(f => f.row).sort((a, b) => a - b), c.expect.rows);
  near(r.steps[0].statisticValue, c.expect.steps[0].R, 'R at step 1', 1e-9);
  refused('generalised_esd', A.generalised_esd([1, 2, 3], {}), ESD.generalisedEsd([1, 2, 3], {}), 'outliers');
  refused('generalised_esd', A.generalised_esd(c.x, { alpha: 2 }), ESD.generalisedEsd(c.x, { alpha: 2 }), 'outliers');
});

test('13.12 auc_difference, partial_auc, precision_recall: the file\'s result and pROC, scikit-learn', () => {
  const RR = json('b/refs-13.12-r.json').datasets, PR = json('b/refs-13.12-pr.json').datasets, d = RR.ties40, q = d.data, o = { positive: 1 };
  const r = A.auc_difference({ score1: q.score1, score2: q.score2, outcome: q.outcome }, o);
  ok('auc_difference', r, RC.aucDifferencePaired(q.score1, q.score2, q.outcome, o));
  near(r.auc[0], d.auc1, 'AUC 1', 1e-10); near(r.covariance, d.cov12, 'covariance', 1e-9); near(r.z, d.paired.z, 'z', 1e-9); near(r.p, d.paired.p, 'p', 1e-9);
  // odd and even rows: each sample holds both classes (the first 20 rows and the last 20 do not: rows 20 to 39 are all negative)
  const ev = (a, k) => a.filter((_, i) => i % 2 === k), sA = { score: ev(q.score1, 0), outcome: ev(q.outcome, 0) }, sB = { score: ev(q.score2, 1), outcome: ev(q.outcome, 1) };
  ok('auc_difference', A.auc_difference({ sampleA: sA, sampleB: sB }, o), RC.aucDifferenceIndependent(sA, sB, o));
  const p0 = d.partial[0], po = { positive: 1, focus: p0.focus, range: p0.range };
  const pa = A.partial_auc({ score: q.score1, outcome: q.outcome }, po);
  ok('partial_auc', pa, RC.partialAuc(q.score1, q.outcome, po));
  near(pa.partial, p0.partial, 'partial AUC', 1e-10);
  const pr = A.precision_recall({ score: q.score1, outcome: q.outcome }, o);
  ok('precision_recall', pr, RC.precisionRecall(q.score1, q.outcome, o));
  near(pr.averagePrecision, PR.ties40.score1.average_precision, 'average precision', 1e-12);
  // a missing value is refused here (roc in assoc.mjs drops and counts it)
  const gap = q.score1.map((v, i) => (i === 3 ? null : v));
  refused('auc_difference', A.auc_difference({ score1: gap, score2: q.score2, outcome: q.outcome }, o), RC.aucDifferencePaired(gap, q.score2, q.outcome, o));
  refused('partial_auc', A.partial_auc({ score: q.score1, outcome: q.outcome }, { positive: 1, range: [2, 3] }), RC.partialAuc(q.score1, q.outcome, { positive: 1, range: [2, 3] }));
  refused('precision_recall', A.precision_recall({ score: q.score1, outcome: q.outcome.slice(1) }, o), RC.precisionRecall(q.score1, q.outcome.slice(1), o));
  refused('auc_difference', A.auc_difference(null, o), RC.aucDifferencePaired(undefined, undefined, undefined, o));
});

test('7.7 and 7.10 mixed ladders and the cluster summary: the file\'s result and lme4', () => {
  const R = json('c/refs/refs-ladder.json'), S = R.slopes, Cg = R.cages;
  const sm = { response: 'y', terms: ['g', 'x1', 'x2'], random: [{ group: 's', slopes: ['x1', 'x2'] }] };
  const lad = A['mixed-slopes-ladder']({ model: sm, data: S.data }, {});
  ok('mixed-slopes-ladder', lad, LAD.ladder(sm, S.data));
  near(lad.fit.criterion, S.reml.max.crit, 'ladder criterion', 1e-8);
  const cm = { response: 'y', terms: ['trt'], random: [{ group: 'cage' }] };
  const fb = A['mixed-fallback-ladder']({ model: cm, data: Cg.data }, {});
  ok('mixed-fallback-ladder', fb, FB.fallback(cm, Cg.data, {}));
  near(fb.fit.criterion, Cg.mixed.remlCrit, 'fallback criterion', 1e-8); near(fb.fit.coefficients[1], Cg.mixed.fixef[1], 'fallback treatment', 1e-6);
  ok('cluster-summary', A['cluster-summary']({ model: cm, data: Cg.data }, { weights: 'size' }), FB.clusterSummary(cm, Cg.data, { weights: 'size' }));
  for (const id of ['mixed-slopes-ladder', 'mixed-fallback-ladder', 'cluster-summary']) {
    const f = { 'mixed-slopes-ladder': (m, d) => LAD.ladder(m, d), 'mixed-fallback-ladder': (m, d) => FB.fallback(m, d, {}), 'cluster-summary': (m, d) => FB.clusterSummary(m, d, {}) }[id];
    refused(id, A[id]({ model: { ...cm, response: 'none' }, data: Cg.data }, {}), f({ ...cm, response: 'none' }, Cg.data));
    assert.deepEqual(A[id](null, {}), { ok: false, analysis: id, reason: 'model_and_data_needed' });
  }
});

test('8.27 curve-form and 10.2 IC50: the file\'s result and R nls; the bend rule stays provisional', () => {
  const F = json('c/refs/refs-forms.json').cases.POWER;
  const cf = A['curve-form']({ form: 'POWER', x: F.x, y: F.y }, {});
  ok('curve-form', cf, FO.fit('POWER', F.x, F.y, {}));
  near(cf.estimates.a, F.estimates.a, 'POWER a', 1e-6); near(cf.estimates.b, F.estimates.b, 'POWER b', 1e-6);
  refused('curve-form', A['curve-form']({ form: 'SPIRAL', x: F.x, y: F.y }, {}), FO.fit('SPIRAL', F.x, F.y, {}));
  const C = json('c/refs/refs-ic50.json'), full = C.curves.full, fit = nls.fit('LL4', full.x, full.y);
  const ab = A['ic50-absolute']({ model: 'LL4', x: full.x, y: full.y }, {});
  ok('ic50-absolute', ab, IC.absolute(fit, {}));
  near(ab.estimate, full.abs.estimate, 'absolute IC50', 1e-6); near(ab.interval.lower, full.abs.lower, 'absolute lower', 1e-5);
  const ru = A['ic50-rules']({ model: 'LL4', x: full.x, y: full.y }, {});
  ok('ic50-rules', ru, IC.rules(fit, {}));
  assert.ok(ru.warnings.includes('bend_point_rule_provisional')); assert.equal(ru.bend.provisional, true);
  const re = A['ic50-relative']({ model: 'LL4', x: full.x, y: full.y }, {});
  same('ic50-relative', re, IC.relative(fit, {}));
  if (re.ok) assert.ok(re.warnings.includes('bend_point_rule_provisional'), 'relative IC50 says provisional');
  const g4 = C.runs.g4, rn = A['ic50-across-runs']({ values: g4.values }, { unit: 'uM' });
  ok('ic50-across-runs', rn, IC.acrossRuns(g4.values, { unit: 'uM' }));
  near(rn.geometricMean, g4.geometricMean, 'geometric mean', 1e-12); near(rn.pIC50.mean, g4.pMean, 'pIC50', 1e-12);
  assert.deepEqual(A['ic50-absolute']({ x: full.x, y: full.y }, {}), { ok: false, analysis: 'ic50-absolute', reason: 'model_needed' });
  const notDose = nls.fit('MM', [0.5, 1, 2, 4, 8, 16], [1.9, 3.4, 5.1, 6.6, 8.1, 8.8]);
  refused('ic50-rules', A['ic50-rules']({ model: 'MM', x: [0.5, 1, 2, 4, 8, 16], y: [1.9, 3.4, 5.1, 6.6, 8.1, 8.8] }, {}), IC.rules(notDose, {}));
  const bad = A['ic50-absolute']({ model: 'LL4', x: [1, 2], y: [3] }, {});
  assert.equal(bad.ok, false); assert.equal(bad.analysis, 'ic50-absolute'); assert.equal(bad.reason, 'fit_failed'); assert.equal(typeof bad.detail, 'string');
  refused('ic50-across-runs', A['ic50-across-runs']([1, -2, 3], {}), IC.acrossRuns([1, -2, 3], {}));
});

test('12.9 parametric survival: fit, quantile (fitted here) and plot positions; the file\'s result and survreg', () => {
  const R = json('c/refs/refs-parametric.json'), spec = { time: 'time', event: 'event', terms: ['x', 'grp'] };
  const f = A['parametric-survival'](R.data, { ...spec, family: 'weibull' });
  ok('parametric-survival', f, PS.fit(R.data, { ...spec, family: 'weibull' }));
  near(f.logLik, R.fits.weibull.logLik, 'log-likelihood', 1e-10); near(f.scale.value, R.fits.weibull.scale, 'scale', 1e-7);
  const ref = R.quantile['weibull.median'], q = A['parametric-survival-quantile'](R.data, { ...spec, family: 'weibull', p: 0.5, at: R.at });
  ok('parametric-survival-quantile', q, PS.quantile(PS.fit(R.data, { ...spec, family: 'weibull' }), 0.5, R.at));
  near(q.estimate, ref.estimate, 'median', 1e-7); near(q.lr.lower, ref.lower, 'median lower', 2e-4);
  const t = [41, 12, 77, 30, 55, 19, 63, 25, 90, 48, 35, 70, 15];
  ok('probability-plot-positions', A['probability-plot-positions'](t, {}), PS.plotPositions(t));
  assert.deepEqual(A['probability-plot-positions']({ times: t }, {}), PS.plotPositions(t));
  refused('parametric-survival', A['parametric-survival'](R.data, { ...spec, family: 'gamma' }), PS.fit(R.data, { ...spec, family: 'gamma' }));
  refused('parametric-survival-quantile', A['parametric-survival-quantile'](R.data, { ...spec, family: 'weibull', p: 2, at: R.at }), PS.quantile(PS.fit(R.data, { ...spec, family: 'weibull' }), 2, R.at));
  assert.deepEqual(A['parametric-survival-quantile'](R.data, { ...spec, family: 'gamma', p: 0.5 }), { ...PS.fit(R.data, { ...spec, family: 'gamma' }), analysis: 'parametric-survival-quantile' });
  refused('probability-plot-positions', A['probability-plot-positions']([], {}), PS.plotPositions([]));
});

test('23.10 likelihood-ratio test, sequence and significance: the file\'s result and R', () => {
  const R = json('c/refs/refs-lrtest.json');
  const t = A['likelihood-ratio-test']({ small: R.normal.small, big: R.normal.big }, {});
  ok('likelihood-ratio-test', t, LR.test(R.normal.small, R.normal.big, {}));
  near(t.statistic, R.normal.statistic, 'statistic', 1e-12); near(t.p, R.normal.p, 'p', 1e-9); assert.equal(t.df, R.normal.df);
  const s = A['likelihood-ratio-sequence'](R.poisson.models, {});
  ok('likelihood-ratio-sequence', s, LR.sequence(R.poisson.models, {}));
  near(s.steps[0].statistic, R.poisson.steps[0].statistic, 'step 1 statistic', 1e-12); near(s.steps[0].p, R.poisson.steps[0].p, 'step 1 p', 1e-9);
  assert.deepEqual(A['likelihood-ratio-sequence']({ models: R.poisson.models }, {}), s);
  ok('significance', A.significance({ p: 2.87e-7 }, {}), LR.sigmaFromP(2.87e-7, {}));
  near(A.significance({ p: 2.866515719e-7 }, {}).sigma, 5, '5 sigma', 1e-8);
  ok('significance', A.significance({ sigma: 3 }, { sides: 2 }), LR.pFromSigma(3, { sides: 2 }));
  refused('likelihood-ratio-test', A['likelihood-ratio-test']({ small: R.normal.big, big: R.normal.small }, {}), LR.test(R.normal.big, R.normal.small, {}));
  refused('likelihood-ratio-sequence', A['likelihood-ratio-sequence']([R.normal.small], {}), LR.sequence([R.normal.small], {}));
  refused('significance', A.significance({ p: 2 }, {}), LR.sigmaFromP(2, {}));
  assert.deepEqual(A.significance({ p: 0.01, sigma: 2 }, {}), { ok: false, analysis: 'significance', reason: 'give_p_or_sigma_not_both' });
});

test('more reference answers through the front door (NumPy, R, pROC, survreg)', () => {
  const c = json('a/refs-1.4.json').cases.normal40, e = A.ecdf(c.x, {});
  for (const i of [0, 9, 20, 39]) near(e.F[i], c.ecdf.F[i], 'ECDF F[' + i + ']', 1e-12);
  const bw = 1.2993499316571482, k = A.density(c.x, { bandwidth: bw, at: c.kde.at }), want = c.kde.byBandwidth[String(bw)];
  for (const i of [2, 4, 6]) near(k.density[i], want[i], 'density at ' + c.kde.at[i], 1e-9);
  const d = json('b/refs-13.12-r.json').datasets.ties40, q = d.data, r = A.auc_difference({ score1: q.score1, score2: q.score2, outcome: q.outcome }, { positive: 1 });
  near(r.auc[1], d.auc2, 'AUC 2', 1e-10); near(r.variance[0], d.var1, 'var 1', 1e-9); near(r.variance[1], d.var2, 'var 2', 1e-9);
  near(r.ci[0], d.paired.ci[0], 'DeLong lower', 1e-9); near(r.ci[1], d.paired.ci[1], 'DeLong upper', 1e-9);
  const R = json('c/refs/refs-parametric.json'), ln = A['parametric-survival'](R.data, { time: 'time', event: 'event', terms: ['x', 'grp'], family: 'lognormal' });
  ln.coefficients.forEach((t, i) => near(t.coef, R.fits.lognormal.coef[i], 'lognormal ' + t.term, 1e-7));
  near(ln.logLik, R.fits.lognormal.logLik, 'lognormal log-likelihood', 1e-10); near(ln.scale.value, R.fits.lognormal.scale, 'lognormal scale', 1e-7);
  const L = json('c/refs/refs-lrtest.json'), fl = A['likelihood-ratio-test']({ small: L.poisson.models[0], big: L.poisson.models[3] }, {});
  near(fl.statistic, L.poisson['first.vs.last'].statistic, 'first vs last', 1e-12); near(fl.p, L.poisson['first.vs.last'].p, 'first vs last p', 1e-9);
});

test('compared against references', () => { assert.ok(compared >= 40, 'only ' + compared); });

test('options are not dropped silently: paired and independent together are refused; plot-position events from the options', () => {
  const s = [0.9, 0.8, 0.4, 0.3], y = [1, 0, 1, 0];
  assert.deepEqual(A.auc_difference({ score1: s, score2: s, outcome: y, sampleA: { score: s, outcome: y } }, { positive: 1 }),
    { ok: false, analysis: 'auc_difference', reason: 'give_paired_or_independent_not_both' });
  const t = [41, 12, 77, 30, 55, 19, 63, 25], ev = [1, 0, 1, 1, 0, 1, 1, 1];
  assert.deepEqual(A['probability-plot-positions'](t, { events: ev }), PS.plotPositions(t, ev));
  assert.notDeepEqual(PS.plotPositions(t, ev), PS.plotPositions(t));
});

test('7.7 the ladder takes no options: any given are refused, not dropped', () => {
  const m = { response: 'y', terms: ['trt'], random: [{ group: 'cage' }] }, d = json('c/refs/refs-ladder.json').cages.data;
  assert.deepEqual(A['mixed-slopes-ladder']({ model: m, data: d }, { method: 'ML' }), { ok: false, analysis: 'mixed-slopes-ladder', reason: 'option_not_taken', option: 'method' });
  assert.equal(A['mixed-slopes-ladder']({ model: m, data: d }, 'x').reason, 'option_not_taken');   // load() spreads the options into an object
  assert.deepEqual(A['cluster-summary']({ model: m, data: d, weights: 'size' }, {}), FB.clusterSummary(m, d, { weights: 'size' }));
  assert.notDeepEqual(FB.clusterSummary(m, d, { weights: 'size' }), FB.clusterSummary(m, d, {}));
});

test('10.2 the bend-point rule is labelled provisional wherever it appears (Q89); fit options reach the fit, bad ones are refused', () => {
  const x = [0.01, 0.03, 0.1, 0.3, 1, 3, 10, 30, 100, 300], y = [99, 97, 92, 80, 55, 28, 12, 5, 2, 1], inp = { model: 'LL4', x, y };
  const ru = A['ic50-rules'](inp, {}), re = A['ic50-relative'](inp, {}), ab = A['ic50-absolute'](inp, {});
  for (const r of [ru, re, ab]) assert.equal(r.ok, true, r.analysis + ': ' + r.reason);
  assert.ok(ru.warnings.includes('bend_point_rule_provisional')); assert.equal(ru.bend.provisional, true);
  assert.ok(re.warnings.includes('bend_point_rule_provisional')); assert.equal(re.rules.bend.provisional, true);
  assert.equal(ab.rules.bend.provisional, true, 'the absolute IC50 does not use the bend, but the bend it reports is labelled');
  assert.deepEqual(A['ic50-absolute'](inp, { fit: 3 }), { ok: false, analysis: 'ic50-absolute', reason: 'bad-option', option: 'fit' });
  assert.equal(A['ic50-absolute'](inp, { fit: { level: 0.9 } }).level, 0.9);
  assert.equal(A['ic50-absolute']({ model: 'NOPE', x, y }, {}).reason, 'fit_failed');
});
