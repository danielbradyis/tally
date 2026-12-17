// Register, pass of ten (25 Nov 2026) at the front door (index.mjs): ten statistics built and tested in the engine, reached here.
//   anderson_darling, lilliefors   ../normality.mjs (1.8)                   a list, or { values, ... } as the other one-column ids
//   influence                      ../../lm/influence.mjs (1.10)            { model: { response, terms, factors, weights }, data, holders };
//                                  the line is fitted here (lm.mjs); a model lm refuses comes back as input_refused
//   named_posthoc                  ../../lm/namedposthoc.mjs (5.22)         groups [{ name, values }]; options method (required), alpha
//   paired_proportion_difference   ../pairedprop.mjs (13.13)               { bothYes, yesOnlySecond, yesOnlyFirst, bothNo } or { first, second, units }
//   watson_williams                ../../rhythm/watsonwilliams.mjs (18.14) groups [{ name, values }]; options period (required)
//   bayes_factor_contingency       ../../resampling/bfcontingency.mjs (28.1) a table, or { rowVar, colVar, units }; options sampling
//                                  (required by the file: never a default), fixedMargin, priorConcentration
//   scale_scores, cronbach_alpha   ../../psychometrics/scale.mjs (15.1)     rows, or { rows, unit }
//   mcdonald_omega, split_half     ../../psychometrics/reliability.mjs (15.3)
//   item_analysis                  ../../psychometrics/items.mjs (15.9)
//   factor_analysis, parallel_analysis, factor_adequacy  ../../psychometrics/efa.mjs (15.4). Parallel analysis draws random
//                                  numbers: here it needs a seed (options.seed; for factor_analysis without nFactors, options.seed or
//                                  options.parallel.seed), and is refused without one (the file alone would use seed 1).
// Each id is the `analysis` name its file already gives, so its result passes through unchanged.
// Here: registration, other spellings, that the front door gives the same result as the file called directly and the stored
// reference answers (R, statsmodels, SciPy, agricolae, BayesFactor, psych; docs/jobs/partly-finish/a, b, e), that bad input is
// refused { ok: false, analysis, reason }, and that no NaN or Infinity comes out.
// Run: node --test engine/results/test/register-pass10-ids.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';
import { load as loadBoost } from '../../distributions/module/tally_dist.mjs';
import { create as createMvt } from '../../distributions/module/tally_mvt.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { createNormality } from '../normality.mjs';
import { createInfluence } from '../../lm/influence.mjs';
import { createNamedPosthoc } from '../../lm/namedposthoc.mjs';
import { createPairedProportions } from '../pairedprop.mjs';
import { createWatsonWilliams } from '../../rhythm/watsonwilliams.mjs';
import { contingencyBayesFactor, contingencyBayesFactorFromColumns } from '../../resampling/bfcontingency.mjs';
import { createScale } from '../../psychometrics/scale.mjs';
import { createReliability } from '../../psychometrics/reliability.mjs';
import { createItems } from '../../psychometrics/items.mjs';
import { createFactorAnalysis } from '../../psychometrics/efa.mjs';
import { createRng } from '../../resampling/rng.mjs';

const json = p => JSON.parse(readFileSync(new URL('../../../docs/jobs/partly-finish/' + p, import.meta.url), 'utf8'));
const A = await load();
const B = await loadBoost(), dist = await loadDist();
const lm = createLm({ la: await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist });
const N = createNormality({ B }), INF = createInfluence({ dist }), NP = createNamedPosthoc({ dist: B, mvt: createMvt(B) });
const PP = createPairedProportions({ dist: B }), WW = createWatsonWilliams({ dist: B });
const SC = createScale({ dist: B }), REL = createReliability({ dist: B }), IT = createItems(), FA = createFactorAnalysis({ dist: B, createRng });
const E = json('e/data-e.json'), EFA = json('e/data-efa.json'), LK = E.likert, LKO = { reverse: LK.reverse, scaleMin: LK.scaleMin, scaleMax: LK.scaleMax };

const IDS = { anderson_darling: 'normality', lilliefors: 'normality', influence: 'influence', named_posthoc: 'namedposthoc',
  paired_proportion_difference: 'pairedprop', watson_williams: 'watsonwilliams', bayes_factor_contingency: 'bfcontingency',
  scale_scores: 'scale', cronbach_alpha: 'scale', mcdonald_omega: 'reliability', split_half: 'reliability', item_analysis: 'items',
  factor_analysis: 'efa', parallel_analysis: 'efa', factor_adequacy: 'efa' };
const SPELLINGS = { andersondarling: 'anderson_darling', influence_measures: 'influence', paired_proportions: 'paired_proportion_difference',
  watsonwilliams: 'watson_williams', bf_contingency: 'bayes_factor_contingency', cronbach: 'cronbach_alpha', omega: 'mcdonald_omega',
  splithalf: 'split_half', items: 'item_analysis', efa: 'factor_analysis', parallel: 'parallel_analysis', kmo: 'factor_adequacy' };
const noNaN = (r, what) => { const bad = []; JSON.stringify(r, (k, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad.push(k + ' = ' + v); return v; }); assert.deepEqual(bad, [], what + ': NaN or Infinity'); };
let compared = 0;
const near = (got, want, label, tol = 1e-9) => {
  assert.ok(typeof got === 'number' && Number.isFinite(got), label + ': got ' + got);
  assert.ok(Math.abs(got - want) <= tol * Math.abs(want) + 1e-12, `${label}: got ${got}, reference ${want}`); compared += 1;
};
const same = (id, got, want) => { assert.deepEqual(got, want, id); noNaN(got, id); assert.equal(got.analysis, id); };
const ok = (id, got, want) => { same(id, got, want); assert.equal(got.ok, true, id + ': ' + got.reason); };
const refused = (id, got, want) => { same(id, got, want); assert.equal(got.ok, false, id); assert.equal(typeof got.reason, 'string', id); assert.ok(got.reason.length > 0, id); };

test('the ids are registered with their parts and other spellings, and collide with nothing', () => {
  for (const [id, part] of Object.entries(IDS)) {
    assert.ok(id in META, id + ' missing from MAP in index.mjs');
    assert.equal(META[id].part, part, id); assert.equal(META[id].input, ['named_posthoc', 'watson_williams'].includes(id) ? 'groups' : 'data', id); assert.equal(typeof A[id], 'function', id);
    assert.ok(!(id in ALIASES), id + ' is also an alias');
  }
  assert.deepEqual(A.unavailable, []);
  for (const [alias, id] of Object.entries(SPELLINGS)) { assert.equal(ALIASES[alias], id, alias); assert.ok(!(alias in META), alias); assert.strictEqual(A[alias], A[id], alias); }
});

test('anderson_darling and lilliefors: the file\'s result and R nortest, statsmodels', () => {
  const c = json('a/refs-1.8.json').cases.normal8;
  const ad = A.anderson_darling(c.x, {});
  ok('anderson_darling', ad, N.andersonDarling(c.x, {}));
  near(ad.test.value, c.ad.A2, 'A2'); near(ad.test.p, c.ad.p, 'AD p', 1e-7);
  const li = A.lilliefors({ values: c.x }, {});
  ok('lilliefors', li, N.lilliefors({ values: c.x }, {}));
  near(li.test.value, c.lillie.D, 'D');
  near(A.anderson_darling(c.x, { log: true }).test.value, c.adLog.A2, 'A2 of logs');
  for (const [x, o] of [[[1, 2, 3], {}], ['abc', {}], [[1, 1, 1, 1, 1, 1, 1, 1], {}], [[1, -2, 3, 4, 5, 6, 7, 8], { log: true }]]) {
    refused('anderson_darling', A.anderson_darling(x, o), N.andersonDarling(x, o));
    refused('lilliefors', A.lilliefors(x, o), N.lilliefors(x, o));
  }
});

test('influence: the line fitted here, then the file\'s result and R influence.measures', () => {
  const c = json('a/refs-1.10.json').cases.julian12, e = c.expect, model = { response: c.response, terms: [].concat(c.terms) };
  const r = A.influence({ model, data: c.data }, {});
  ok('influence', r, INF.influence(lm.fit(model, c.data), {}));
  near(r.sigma, e.sigma, 'sigma', 1e-8); near(r.press, e.press, 'PRESS', 1e-8); near(r.predictedR2, e.predictedR2, 'predicted R2', 1e-8);
  const holders = c.data.y.map((_, i) => 'cage' + (i % 3));
  assert.deepEqual(A.influence({ model, data: c.data, holders }, {}), INF.influence(lm.fit(model, c.data), { holders }));
  const bad = A.influence({ model: { response: 'nothing', terms: ['day'] }, data: c.data }, {});
  assert.equal(bad.ok, false); assert.equal(bad.analysis, 'influence'); assert.equal(bad.reason, 'input_refused'); assert.equal(typeof bad.detail, 'string');
  refused('influence', A.influence({ model, data: c.data }, { holders: [1, 2] }), INF.influence(lm.fit(model, c.data), { holders: [1, 2] }));
  const missing = A.influence(null, {});
  assert.deepEqual(missing, { ok: false, analysis: 'influence', reason: 'model_and_data_needed' });
});

test('named_posthoc: the file\'s result and agricolae (five balanced groups, SNK and GT2)', () => {
  const d = json('b/refs-5.22.json').datasets.balanced5, groups = Object.entries(d.data).map(([name, values]) => ({ name, values }));
  for (const method of ['snk', 'gt2']) {
    const r = A.named_posthoc(groups, { method });
    ok('named_posthoc', r, NP.run(groups, { method }));
    near(r.mse, d.mse, method + ' mse', 1e-12); near(r.harmonicN, d.harmonic_n, method + ' harmonic n', 1e-12);
  }
  refused('named_posthoc', A.named_posthoc(groups, {}), NP.run(groups, {}));
  refused('named_posthoc', A.named_posthoc(groups.slice(0, 1), { method: 'snk' }), NP.run(groups.slice(0, 1), { method: 'snk' }));
  refused('named_posthoc', A.named_posthoc('x', { method: 'snk' }), NP.run('x', { method: 'snk' }));
});

test('paired_proportion_difference: the file\'s result and R (Newcombe, Tango, Bonett-Price)', () => {
  const c = json('b/refs-13.13.json').cases[0], t = { bothYes: c.table[0], yesOnlySecond: c.table[1], yesOnlyFirst: c.table[2], bothNo: c.table[3] };
  const r = A.paired_proportion_difference(t, { level: c.level });
  ok('paired_proportion_difference', r, PP.difference(t, { level: c.level }));
  near(r.difference, c.difference, 'difference', 1e-14); near(r.intervals.newcombe.ci[0], c.newcombe[0], 'Newcombe low', 1e-10); near(r.intervals.tango.ci[1], c.tango[1], 'Tango high', 1e-10);
  const first = ['yes', 'no', 'yes', 'no', 'yes'], second = ['yes', 'yes', 'no', 'yes', 'yes'], units = ['a', 'b', 'c', 'd', 'e'];
  ok('paired_proportion_difference', A.paired_proportion_difference({ first, second, units }, {}), PP.fromPairs(first, second, { units }));
  refused('paired_proportion_difference', A.paired_proportion_difference({ ...t, bothNo: -1 }, {}), PP.difference({ ...t, bothNo: -1 }, {}));
  refused('paired_proportion_difference', A.paired_proportion_difference({ first, second: second.slice(1) }, {}), PP.fromPairs(first, second.slice(1), {}));
  refused('paired_proportion_difference', A.paired_proportion_difference({ first, second, units: ['a', 'a', 'c', 'd', 'e'] }, {}), PP.fromPairs(first, second, { units: ['a', 'a', 'c', 'd', 'e'] }));
});

test('watson_williams: the file\'s result and R CircStats and Python (two groups of times of day)', () => {
  const d = json('b/refs-18.14.json').datasets.two_hours, groups = Object.entries(d.groups).map(([name, values]) => ({ name, values }));
  const r = A.watson_williams(groups, { period: d.period });
  ok('watson_williams', r, WW.test(groups, { period: d.period }));
  near(r.F, d.F, 'F'); near(r.p, d.p, 'p', 1e-8); near(r.kappa, d.kappa_exact, 'kappa');
  refused('watson_williams', A.watson_williams(groups, {}), WW.test(groups, {}));
  refused('watson_williams', A.watson_williams(groups.slice(0, 1), { period: 24 }), WW.test(groups.slice(0, 1), { period: 24 }));
  refused('watson_williams', A.watson_williams(null, { period: 24 }), WW.test(null, { period: 24 }));
});

test('bayes_factor_contingency: the file\'s result and R BayesFactor; the sampling plan is always stated', () => {
  const c = json('b/refs-28.1.json').cases.t22_a1;
  for (const sampling of ['poisson', 'joint_multinomial']) {
    const r = A.bayes_factor_contingency(c.table, { sampling, priorConcentration: c.prior_concentration });
    ok('bayes_factor_contingency', r, contingencyBayesFactor(c.table, { sampling, priorConcentration: c.prior_concentration }));
    near(r.logBf10, c[sampling], sampling, 1e-8); assert.equal(r.sampling, sampling);
  }
  const rows = { table: c.table };
  assert.deepEqual(A.bayes_factor_contingency(rows, { sampling: 'poisson' }), contingencyBayesFactor(c.table, { sampling: 'poisson' }));
  const rowVar = ['a', 'a', 'b', 'b', 'a', 'b'], colVar = ['x', 'y', 'x', 'y', 'x', 'x'], units = ['1', '2', '3', '4', '5', '6'];
  ok('bayes_factor_contingency', A.bayes_factor_contingency({ rowVar, colVar, units }, { sampling: 'joint_multinomial' }), contingencyBayesFactorFromColumns(rowVar, colVar, { sampling: 'joint_multinomial', units }));
  refused('bayes_factor_contingency', A.bayes_factor_contingency(c.table, {}), contingencyBayesFactor(c.table, {}));
  refused('bayes_factor_contingency', A.bayes_factor_contingency(c.table, { sampling: 'independent_multinomial' }), contingencyBayesFactor(c.table, { sampling: 'independent_multinomial' }));
  refused('bayes_factor_contingency', A.bayes_factor_contingency([[1, -1], [2, 3]], { sampling: 'poisson' }), contingencyBayesFactor([[1, -1], [2, 3]], { sampling: 'poisson' }));
});

test('scale_scores, cronbach_alpha, mcdonald_omega, split_half, item_analysis: the file\'s result and R psych', () => {
  const a15 = json('e/refs-15.1.json').cases[0].alpha, r15 = json('e/refs-15.3.json').cases[0], i15 = json('e/refs-15.9.json').cases[0];
  const al = A.cronbach_alpha(LK.rows, LKO);
  ok('cronbach_alpha', al, SC.alpha(LK.rows, LKO));
  near(al.alpha, a15.alpha, 'alpha', 1e-10); near(al.alphaStandardized, a15.alphaStandardized, 'standardised alpha', 1e-10);
  ok('scale_scores', A.scale_scores({ rows: LK.rows }, LKO), SC.score(LK.rows, LKO));
  const om = A.mcdonald_omega(LK.rows, LKO);
  ok('mcdonald_omega', om, REL.omega(LK.rows, LKO));
  near(om.omega, r15.omega.omega, 'omega', 1e-6);
  const sh = A.split_half(LK.rows, LKO);
  ok('split_half', sh, REL.splitHalf(LK.rows, LKO));
  near(sh.r, r15.splitHalf.oddEven.r, 'split-half r', 1e-10); near(sh.spearmanBrown, r15.splitHalf.oddEven.spearmanBrown, 'Spearman-Brown', 1e-10);
  const io = { ...LKO, groupShare: i15.share };
  const it = A.item_analysis(LK.rows, io);
  ok('item_analysis', it, IT.analyse(LK.rows, io));
  near(it.alpha, i15.expect.alpha, 'item alpha', 1e-10);
  const unit = LK.rows.map((_, i) => 'p' + i);
  assert.deepEqual(A.cronbach_alpha({ rows: LK.rows, unit }, LKO), SC.alpha(LK.rows, { ...LKO, unit }));
  for (const id of ['scale_scores', 'cronbach_alpha', 'mcdonald_omega', 'split_half', 'item_analysis']) {
    const f = { scale_scores: SC.score, cronbach_alpha: SC.alpha, mcdonald_omega: REL.omega, split_half: REL.splitHalf, item_analysis: IT.analyse }[id];
    refused(id, A[id]([], {}), f([], {}));
    refused(id, A[id]([[1, 2], [1, 2, 3]], {}), f([[1, 2], [1, 2, 3]], {}));
    refused(id, A[id](null, {}), f(undefined, {}));
  }
});

test('factor_adequacy, parallel_analysis, factor_analysis: the file\'s result and R psych; random draws need a seed', () => {
  const c = json('e/refs-15.4.json').cases[0], rows = EFA[c.data].rows;
  const ad = A.factor_adequacy(rows, {});
  ok('factor_adequacy', ad, FA.adequacy(rows, {}));
  near(ad.kmo.overall, c.kmo.overall, 'KMO', 1e-9); near(ad.bartlett.chi2, c.bartlett.chi2, 'Bartlett', 1e-9);
  const po = { seed: 7, simulations: 300 };
  const pa = A.parallel_analysis(rows, po);
  ok('parallel_analysis', pa, FA.parallel(rows, po));
  assert.equal(pa.seed, 7); assert.deepEqual(A.parallel_analysis({ rows }, po), pa);
  assert.deepEqual(A.parallel_analysis(rows, { simulations: 300 }), { ok: false, analysis: 'parallel_analysis', reason: 'seed_needed' });
  const fixed = A.factor_analysis(rows, { nFactors: 2 });
  ok('factor_analysis', fixed, FA.analyse(rows, { nFactors: 2 }));
  const chosen = A.factor_analysis(rows, { seed: 7, parallel: { simulations: 300 } });
  ok('factor_analysis', chosen, FA.analyse(rows, { parallel: { simulations: 300, seed: 7 } }));
  assert.deepEqual(A.factor_analysis(rows, { parallel: { simulations: 300, seed: 7 } }), chosen);
  assert.deepEqual(A.factor_analysis(rows, {}), { ok: false, analysis: 'factor_analysis', reason: 'seed_needed' });
  refused('factor_analysis', A.factor_analysis(rows, { nFactors: 2, rotation: 'spin' }), FA.analyse(rows, { nFactors: 2, rotation: 'spin' }));
  refused('factor_adequacy', A.factor_adequacy([[1, 2, 3]], {}), FA.adequacy([[1, 2, 3]], {}));
  refused('parallel_analysis', A.parallel_analysis(rows, { seed: -1 }), FA.parallel(rows, { seed: -1 }));
});

test('compared against references', () => { assert.ok(compared >= 27, 'only ' + compared); });
