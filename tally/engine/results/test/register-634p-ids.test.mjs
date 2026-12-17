// Register 634P (26 Nov 2026) at the front door (index.mjs): finished methods of 26 Nov that were not yet in the list of methods.
// For each id: it is registered and loads; the front door gives the file's own result (built here straight from the engine
// file on the same input), with `analysis` set to the id; a misspelt option, field or nested key is refused, never dropped.
// The numbers themselves are checked against references in each file's own tests (named in tally/docs/jobs/register-15/REPORT.md).
// Run: node --test engine/results/test/register-634p-ids.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META } from '../index.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { load as loadBoost } from '../../distributions/module/tally_dist.mjs';
import { createLm } from '../../lm/lm.mjs';
import { createGlm } from '../../glm/glm.mjs';
import { createTweedie } from '../../glm/tweedie.mjs';
import { load as loadRanks } from '../../ranks/index.mjs';
import { seasonalKendall, seasonalSen } from '../../ranks/seasonal.mjs';
import { pelt } from '../../ranks/pelt.mjs';
import { createPropensity } from '../../did/propensity.mjs';
import { createAbnormalReturns } from '../../did/abnormal-returns.mjs';
import { createDid } from '../../did/did.mjs';
import { createEventStudy } from '../../did/event.mjs';
import { createOot } from '../../qc/oot.mjs';
import { createPanel } from '../../mixed/hausman.mjs';

const here = p => new URL(p, import.meta.url);
const json = p => JSON.parse(readFileSync(here(p), 'utf8'));
const A = await load();
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist(), boost = await loadBoost();
await loadRanks();
const lm = createLm({ la, dist }), glm = createGlm({ la, dist });

// a seeded generator for the made-up data (Park-Miller), and a normal draw from it
const rng = (seed) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const normal = (u) => () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
// the file's result as the front door gives it: function fields left out, `analysis` the id, ok true unless refused
const asFront = (id, r) => { const o = { ok: true }; for (const [k, v] of Object.entries(r)) if (typeof v !== 'function') o[k] = v; return { ...o, analysis: id }; };
const same = (id, input, opt, direct) => {
  const got = A[id](input, opt), want = asFront(id, direct);
  assert.equal(got.ok, true, `${id}: ${got.reason} ${got.detail || got.message || ''}`);
  assert.equal(got.analysis, id);
  assert.deepEqual(got, want, id);
  return got;
};
const refused = (id, input, opt, reason, name) => {
  const r = A[id](input, opt);
  assert.equal(r.ok, false, id + ' accepted ' + name); assert.equal(r.analysis, id); assert.equal(r.reason, reason, id + ': ' + r.reason);
  if (name !== undefined) assert.equal(r.option ?? r.field, name, id);
  return r;
};

// ---- the data, one case per id
const TW = json('../../glm/test/tweedie-refs.json').datasets.find(d => d.id === 'A');
const twModel = { ...TW.model, power: 1.5 };
const u1 = normal(rng(11));
const SEASONAL = Array.from({ length: 24 }, (_, k) => (k % 4) * 3 + 0.2 * Math.floor(k / 4) + 0.5 * u1());
const STEP = Array.from({ length: 40 }, (_, k) => (k < 20 ? 0 : 3) + 0.4 * u1());
const PS = json('../../did/test/propensity-refs.json').propensity.data;
const PSDATA = { treatment: PS.treatment, x: { age: PS.age, female: PS.female, crp: PS.crp } };
const PSUNIT = { ...PSDATA, unit: PS.treatment.map((_, i) => 'u' + i) };
// abnormal returns: 130 days, three firms on day 110, estimation [-100, -11], event [-3, 3]
const u2 = normal(rng(29));
const MARKET = Array.from({ length: 130 }, () => 0.01 * u2());
const EVENTS = [0.9, 1.1, 1.3].map((b, i) => ({ name: 'e' + i, firm: 'f' + i, day0: 110, returns: MARKET.map((m, d) => 0.0005 + b * m + 0.008 * u2() + (d === 110 ? 0.03 : 0)) }));
const AR_OPT = { estimation: [-100, -11], event: [-3, 3], windows: { day0: [0, 0], all: [-3, 3] } };
const EV = json('../../did/test/event-refs.json').cases.find(c => c.id === 'nt1').data;
// out of specification and out of trend
const OOS = [99.2, 100.4, 101.06, { value: 94.9, batch: 'B', time: 6 }];
const WITHIN = [0, 3, 6, 9, 12, 18, 24].map((t, i) => ({ batch: 'N', time: t, value: 100 - 0.1 * t + [0.1, -0.2, 0.15, 0, -0.1, 0.05, -1.5][i] }));
const u3 = normal(rng(5));
const HIST = ['A', 'B', 'C'].flatMap((b, j) => [0, 3, 6, 9, 12, 18].map(t => ({ batch: b, time: t, value: 100 + j * 0.3 - 0.12 * t + 0.15 * u3() })));
const POOLED = [...HIST, { batch: 'D', time: 0, value: 100.1 }, { batch: 'D', time: 3, value: 99.4 }, { batch: 'D', time: 6, value: 97.5 }];
// a panel of 12 units over 5 times; x1 varies within units, the unit effect is tied to x1's mean
const u4 = normal(rng(77)), HP = { unit: [], time: [], y: [], x1: [], x2: [] };
for (let u = 0; u < 12; u++) { const a = u4(); for (let t = 0; t < 5; t++) {
  const x1 = a + u4(), x2 = u4(); HP.unit.push('u' + u); HP.time.push(t); HP.x1.push(x1); HP.x2.push(x2); HP.y.push(1 + 0.5 * x1 - 0.3 * x2 + a + 0.5 * u4()); } }
const HOPT = { unit: 'unit', response: 'y', regressors: ['x1', 'x2'], time: 'time' };

const STEP1 = ['tweedie', 'seasonal_kendall', 'seasonal_sen', 'pelt', 'propensity_scores', 'abnormal_returns', 'event_sun_abraham', 'event_imputation',
  'event_pretrends', 'oos', 'oot_within_batch', 'oot_pooled', 'oot_by_time_point', 'hausman'];

test('step 1: the ids are registered and load', () => {
  assert.deepEqual(A.unavailable, []);
  for (const id of STEP1) { assert.ok(id in META, id + ' not in META'); assert.equal(typeof A[id], 'function', id); }
});

test('8.13 tweedie: the front door gives the file\'s fit; repeated units and misspelt keys refused', () => {
  const T = createTweedie({ la, dist });
  const r = same('tweedie', { model: twModel, data: TW.data }, undefined, T.fit(twModel, TW.data));
  assert.equal(r.family, 'tweedie'); assert.equal(r.power, 1.5); assert.ok(!('coef' in r));
  const n = TW.data.y.length, units = TW.data.y.map((_, i) => 'cage' + (i >> 1));
  assert.equal(A.tweedie({ model: { ...twModel, units }, data: TW.data }).reason, 'units-repeated');
  refused('tweedie', { model: { ...twModel, unit: units }, data: TW.data }, {}, 'field_not_taken', 'model.unit');
  refused('tweedie', { model: twModel, data: TW.data, units }, {}, 'field_not_taken', 'units');
  refused('tweedie', { model: { ...twModel, control: { maxiter: 5 } }, data: TW.data }, {}, 'field_not_taken', 'model.control.maxiter');
  refused('tweedie', { model: twModel, data: TW.data }, { power: 1.5 }, 'option_not_taken', 'power');
  const bad = refused('tweedie', { model: { ...twModel, power: 2 }, data: TW.data }, {}, 'input_refused');
  assert.match(bad.detail, /variance power/);
  assert.equal(n > 0, true);
});

test('21.2 seasonal Kendall and seasonal Sen; 21.11 PELT: the files\' results; coded refusals; misspelt keys refused', () => {
  same('seasonal_kendall', SEASONAL, { period: 4 }, seasonalKendall(SEASONAL, { period: 4 }));
  same('seasonal_kendall', { values: SEASONAL }, { period: 4, method: 'normal', dependence: true }, seasonalKendall(SEASONAL, { period: 4, method: 'normal', dependence: true }));
  same('seasonal_sen', SEASONAL, { period: 4 }, seasonalSen(SEASONAL, { period: 4 }));
  same('pelt', STEP, {}, pelt(STEP));
  const p = same('pelt', { values: STEP }, { penalty: 20, minSize: 3 }, pelt(STEP, { penalty: 20, minSize: 3 }));
  assert.deepEqual(p.changePoints, [20]);
  refused('seasonal_kendall', SEASONAL, { period: 5 }, 'missing_seasons');
  refused('seasonal_kendall', SEASONAL, { period: 4, seasons: 4 }, 'option_not_taken', 'seasons');
  refused('seasonal_sen', { value: SEASONAL }, { period: 4 }, 'field_not_taken', 'value');
  refused('pelt', STEP, { min_size: 3 }, 'option_not_taken', 'min_size');
  refused('pelt', [1, 2, NaN, 4, 5], {}, 'bad_input');
});

test('9.12 propensity scores: the file\'s result; units checked when given; misspelt keys refused', () => {
  const P = createPropensity({ glm });
  same('propensity_scores', PSDATA, {}, P.fit(PSDATA, {}));
  const r = same('propensity_scores', PSUNIT, { estimand: 'ATT', stabilise: true, truncate: [0.01, 0.99] }, P.fit(PSUNIT, { estimand: 'ATT', stabilise: true, truncate: [0.01, 0.99] }));
  assert.ok(!r.warnings.includes('units-not-checked'));
  assert.equal(A.propensity_scores({ ...PSDATA, unit: PS.treatment.map((_, i) => 'u' + (i >> 1)) }).reason, 'repeated-unit');
  refused('propensity_scores', { ...PSDATA, units: PSUNIT.unit }, {}, 'field_not_taken', 'units');
  refused('propensity_scores', PSDATA, { estimand: 'ATE', smd_guide: 0.1 }, 'option_not_taken', 'smd_guide');
});

test('9.16 abnormal returns: the file\'s result; misspelt event keys refused (firm keeps the unit check)', () => {
  const R = createAbnormalReturns({ dist });
  const r = same('abnormal_returns', { market: MARKET, events: EVENTS }, AR_OPT, R.study({ market: MARKET, events: EVENTS }, AR_OPT));
  assert.equal(r.events.length, 3);
  const twice = [...EVENTS, { ...EVENTS[0], name: 'again' }];
  assert.equal(A.abnormal_returns({ market: MARKET, events: twice }, AR_OPT).reason, 'repeated-event');
  refused('abnormal_returns', { market: MARKET, events: EVENTS.map((e, i) => (i === 1 ? { ...e, frim: e.firm } : e)) }, AR_OPT, 'field_not_taken', 'events.frim');
  refused('abnormal_returns', { market: MARKET, events: EVENTS }, { ...AR_OPT, window: [0, 1] }, 'option_not_taken', 'window');
});

test('9.4 event study (Sun-Abraham, imputation, pre-trends): the file\'s results; misspelt keys refused', () => {
  const E = createEventStudy({ did: createDid({ dist, lm, glm }), dist });
  same('event_sun_abraham', EV, {}, E.sunAbraham(EV, {}));
  same('event_sun_abraham', EV, { controlGroup: 'lasttreated', alpha: 0.1 }, E.sunAbraham(EV, { controlGroup: 'lasttreated', alpha: 0.1 }));
  same('event_imputation', EV, {}, E.imputation(EV, {}));
  same('event_pretrends', EV, {}, E.pretrends(EV, {}));
  refused('event_imputation', EV, { controlGroup: 'lasttreated' }, 'option_not_taken', 'controlGroup');
  refused('event_pretrends', { ...EV, weights: EV.y.map(() => 1) }, {}, 'field_not_taken', 'weights');
  refused('event_sun_abraham', EV, { control_group: 'lasttreated' }, 'option_not_taken', 'control_group');
});

test('22.21 OOS and OOT: the file\'s results; misspelt row keys refused', () => {
  const Q = createOot({ dist: boost });
  const s = same('oos', OOS, { lower: 95, upper: 101, decimals: 1 }, Q.oos(OOS, { lower: 95, upper: 101, decimals: 1 }));
  assert.equal(s.nOutOfSpec, 2);
  same('oos', { results: OOS }, { upper: 101 }, Q.oos(OOS, { upper: 101 }));
  same('oot_within_batch', WITHIN, {}, Q.withinBatch(WITHIN, {}));
  same('oot_pooled', { rows: POOLED }, { newBatch: 'D' }, Q.pooled(POOLED, { newBatch: 'D' }));
  same('oot_pooled', POOLED, { newBatch: 'D', model: 'common_line', level: 0.99 }, Q.pooled(POOLED, { newBatch: 'D', model: 'common_line', level: 0.99 }));
  same('oot_by_time_point', POOLED, { newBatch: 'D', fromInitial: true }, Q.byTimePoint(POOLED, { newBatch: 'D', fromInitial: true }));
  refused('oos', OOS, { lower: 95, upperLimit: 101 }, 'option_not_taken', 'upperLimit');
  refused('oot_within_batch', WITHIN.map((r, i) => (i ? r : { batch: r.batch, time: r.time, val: r.value })), {}, 'field_not_taken', 'rows.val');
  refused('oot_pooled', POOLED, { new_batch: 'D' }, 'option_not_taken', 'new_batch');
  refused('oot_by_time_point', { row: POOLED }, { newBatch: 'D' }, 'field_not_taken', 'row');
});

test('9.2 Hausman: the file\'s result, roles with the data or as options; misspelt keys refused', () => {
  const H = createPanel({ la, dist });
  const want = H.hausman(HP, HOPT);
  same('hausman', { data: HP }, HOPT, want);
  same('hausman', { data: HP, ...HOPT }, {}, want);
  same('hausman', { data: HP, unit: 'unit' }, { ...HOPT, unit: 'time' }, want);   // the data win
  refused('hausman', { data: HP, units: 'unit' }, HOPT, 'field_not_taken', 'units');
  refused('hausman', { data: HP }, { ...HOPT, regresors: ['x1'] }, 'option_not_taken', 'regresors');
  assert.equal(A.hausman(HP, HOPT).reason, 'field_not_taken');   // columns not under `data`
});

test('step 1 ids: options that are not an object are refused; results are plain JSON', () => {
  for (const id of STEP1) { const r = A[id]([1, 2, 3], 'period'); assert.equal(r.ok, false, id); assert.equal(r.reason, 'bad-option', id); }
  const r = A.oot_pooled(POOLED, { newBatch: 'D' });
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
});

// ---- step 2: 27.3, 24.4, 17.6, 18.7, 3.8, 15.1, 15.3
import { createDeltaAdjust } from '../../mixed/delta-adjust.mjs';
import { createDiscrete } from '../../survival/discrete.mjs';
import { createCancor } from '../../multivariate/cancor.mjs';
import { createDbrda } from '../../multivariate/dbrda.mjs';
import { createVarpart } from '../../multivariate/varpart.mjs';
import { createStripPlot } from '../../lm/stripplot.mjs';
import { createOmegaHierarchical } from '../../psychometrics/omegah.mjs';
import { createOmegaInterval } from '../../psychometrics/omegaci.mjs';
import { createBootstrap } from '../../resampling/bootstrap.mjs';
import { createRng } from '../../resampling/rng.mjs';
import { THURSTONE } from '../../psychometrics/test/exact.mjs';

const D1 = json('../../mixed/test/b6-delta-refs.json').cases[0];
const DOPT = { response: 'y', group: 'group', reference: 'control', covariates: ['base'], unit: 'id', m: 20, seed: 20261126 };
const u5 = normal(rng(41)), DT = { time: [], event: [], x: { dose: [] } };
for (let i = 0; i < 40; i++) { const dose = i % 4, t = 1 + Math.min(5, Math.floor(Math.abs(u5()) * 3 / (1 + 0.3 * dose))); DT.time.push(t); DT.event.push(t < 6 && u5() > -0.8 ? 1 : 0); DT.x.dose.push(dose); }
const u6 = normal(rng(53)), CX = [], CY = [];
for (let i = 0; i < 40; i++) { const z = u6(); CX.push([z + u6(), u6()]); CY.push([0.7 * z + u6(), u6(), u6()]); }
const PTS = Array.from({ length: 15 }, (_, i) => [i % 3 + 0.3 * u6(), (i % 5) * 0.2 + 0.3 * u6(), u6()]);
const DIST = PTS.map(a => PTS.map(b => Math.hypot(...a.map((v, j) => v - b[j]))));
const ENV = { env: PTS.map(p => p[0] + 0.2 * u6()), b: PTS.map(p => p[1] + 0.3 * u6()) };
const GOMEZ = json('../../lm/test/data/gomez-stripplot.json').data, SPM = { response: 'yield', block: 'rep', horizontal: 'gen', vertical: 'nitro' };
const OM = JSON.parse(readFileSync(here('../../../docs/jobs/partly-b3-psychometrics/data-omega.json'), 'utf8'));

const STEP2 = ['delta_adjust', 'delta_tipping_point', 'rubin_pool', 'discrete_time', 'person_period', 'canonical_correlation', 'dbrda', 'pcoa',
  'variation_partitioning', 'strip_plot', 'omega_hierarchical', 'omega_hierarchical_from_correlation', 'omega_interval'];

test('step 2: the ids are registered and load', () => {
  assert.deepEqual(A.unavailable, []);
  for (const id of STEP2) { assert.ok(id in META, id + ' not in META'); assert.equal(typeof A[id], 'function', id); }
});

test('27.3 delta adjustment, its tipping point, Rubin pooling: the file\'s results; no seed refused; misspelt keys refused', () => {
  const D = createDeltaAdjust({ la, dist });
  const want = D.analyse(D1.data, { ...DOPT, delta: -2 });
  same('delta_adjust', { data: D1.data }, { ...DOPT, delta: -2 }, want);
  same('delta_adjust', { data: D1.data, ...DOPT, delta: -2 }, {}, want);
  same('delta_tipping_point', { data: D1.data }, { ...DOPT, range: [-4, 0], steps: 4 }, D.tippingPoint(D1.data, { ...DOPT, range: [-4, 0], steps: 4 }));
  same('rubin_pool', { estimates: [1, 1.2, 0.9], variances: [0.1, 0.12, 0.11] }, { dfComplete: 30 }, D.pool([1, 1.2, 0.9], [0.1, 0.12, 0.11], { dfComplete: 30 }));
  const { seed, ...noSeed } = DOPT;
  assert.equal(A.delta_adjust({ data: D1.data }, { ...noSeed, delta: -2 }).reason, 'bad-seed');
  refused('delta_adjust', { data: D1.data }, { ...DOPT, units: 'id' }, 'option_not_taken', 'units');
  refused('delta_adjust', { data: D1.data }, { ...DOPT, rng: () => 0.5 }, 'option_not_taken', 'rng');
  refused('delta_tipping_point', { data: D1.data }, { ...DOPT, delta: -1, range: [-4, 0] }, 'option_not_taken', 'delta');
  refused('rubin_pool', { estimate: [1, 2], variances: [1, 1] }, {}, 'field_not_taken', 'estimate');
});

test('24.4 discrete-time hazard and the person-period table: the file\'s results; bad data is input_refused', () => {
  const T = createDiscrete({ dist });
  same('discrete_time', DT, {}, T.fit(DT, {}));
  same('discrete_time', DT, { link: 'cloglog', time: 'linear', at: { dose: 1 } }, T.fit(DT, { link: 'cloglog', time: 'linear', at: { dose: 1 } }));
  same('person_period', DT, undefined, T.expand(DT));
  const r = refused('discrete_time', { ...DT, event: DT.event.map((e, i) => (i ? e : 2)) }, {}, 'input_refused');
  assert.match(r.detail, /^event must be 0 or 1/);
  refused('discrete_time', { ...DT, clusters: DT.time.map((_, i) => i) }, {}, 'field_not_taken', 'clusters');
  refused('discrete_time', DT, { links: 'logit' }, 'option_not_taken', 'links');
  refused('person_period', DT, { link: 'logit' }, 'option_not_taken', 'link');
});

test('17.6 canonical correlation: the file\'s result; unit with the data or as an option; misspelt keys refused', () => {
  const C = createCancor({ la, dist });
  same('canonical_correlation', { X: CX, Y: CY }, {}, C.cancor(CX, CY, {}));
  const unit = CX.map((_, i) => 'a' + (i >> 1));
  const w = C.cancor(CX, CY, { unit });
  same('canonical_correlation', { X: CX, Y: CY, unit }, {}, w);
  same('canonical_correlation', { X: CX, Y: CY }, { unit }, w);
  assert.ok(w.warnings.includes('rows_averaged_within_units'));
  refused('canonical_correlation', { X: CX, Y: CY, units: unit }, {}, 'field_not_taken', 'units');
  refused('canonical_correlation', { X: CX, Y: [[1, 2]] }, {}, 'input_refused');
});

test('18.7 db-RDA, PCoA, variation partitioning: the files\' results; one prefix on a refusal (Q96 c); misspelt keys refused', () => {
  const B = createDbrda({ la, dist }), V = createVarpart({ la, dist });
  const o = { permutations: 99, seed: 3 };
  same('dbrda', { D: DIST, model: { terms: ['env'] }, data: ENV }, o, B.dbrda(DIST, { terms: ['env'] }, ENV, o));
  same('dbrda', { D: DIST, model: { terms: ['env'], conditions: ['b'] }, data: ENV }, { ...o, correction: 'cailliez', by: 'terms' }, B.dbrda(DIST, { terms: ['env'], conditions: ['b'] }, ENV, { ...o, correction: 'cailliez', by: 'terms' }));
  same('pcoa', DIST, {}, B.pcoa(DIST, {}));
  same('pcoa', { D: DIST }, { correction: 'lingoes' }, B.pcoa(DIST, { correction: 'lingoes' }));
  same('variation_partitioning', { Y: PTS, sets: [['env'], ['b']], data: ENV }, { permutations: 0 }, V.varpart({ Y: PTS }, [['env'], ['b']], ENV, { permutations: 0 }));
  same('variation_partitioning', { D: DIST, sets: [['env'], ['b']], data: ENV }, { permutations: 49, seed: 2 }, V.varpart({ D: DIST }, [['env'], ['b']], ENV, { permutations: 49, seed: 2 }));
  // a repeated unit: the file's message carries the prefix once ('dbrda: ', Q96 c, fixed in 95acb5617); here no prefix is left
  const unit = DIST.map((_, i) => 'u' + Math.min(i, 13));
  assert.throws(() => B.dbrda(DIST, { terms: ['env'] }, ENV, { ...o, unit }), /^TypeError: dbrda: rows 14 and 15/);
  const r = refused('dbrda', { D: DIST, model: { terms: ['env'] }, data: ENV }, { ...o, unit }, 'input_refused');
  assert.match(r.detail, /^rows 14 and 15 come from the same experimental unit/);
  assert.match(refused('variation_partitioning', { Y: PTS, sets: [['env'], ['b']], data: ENV }, { permutations: 0, unit }, 'input_refused').detail, /^rows 14 and 15/);
  refused('dbrda', { D: DIST, model: { term: ['env'] }, data: ENV }, o, 'field_not_taken', 'model.term');
  refused('dbrda', { D: DIST, model: { terms: ['env'] }, data: ENV }, { ...o, units: unit }, 'option_not_taken', 'units');
  refused('variation_partitioning', { Y: PTS, set: [['env'], ['b']], data: ENV }, {}, 'field_not_taken', 'set');
  refused('pcoa', DIST, { corrections: 'none' }, 'option_not_taken', 'corrections');
});

test('3.8 strip-plot: the file\'s result; misspelt model keys refused', () => {
  const S = createStripPlot({ la, dist });
  same('strip_plot', { model: SPM, data: GOMEZ }, {}, S.analyse(SPM, GOMEZ, {}));
  same('strip_plot', { model: SPM, data: GOMEZ }, { level: 0.9, duplicates: 'average' }, S.analyse(SPM, GOMEZ, { level: 0.9, duplicates: 'average' }));
  refused('strip_plot', { model: { ...SPM, vert: 'nitro' }, data: GOMEZ }, {}, 'field_not_taken', 'model.vert');
  refused('strip_plot', { model: SPM, data: GOMEZ }, { duplicate: 'average' }, 'option_not_taken', 'duplicate');
});

test('15.1 omega hierarchical and 15.3 omega interval: the files\' results; no seed refused; misspelt keys refused', () => {
  const H = createOmegaHierarchical(), I = createOmegaInterval({ boot: createBootstrap({ dist }), createRng });
  same('omega_hierarchical', OM.three.rows, {}, H.omegaHierarchical(OM.three.rows, {}));
  same('omega_hierarchical', { rows: OM.two.rows }, { factors: 2 }, H.omegaHierarchical(OM.two.rows, { factors: 2 }));
  same('omega_hierarchical_from_correlation', THURSTONE, {}, H.fromCorrelation(THURSTONE, {}));
  same('omega_hierarchical_from_correlation', { correlation: THURSTONE }, { factors: 3 }, H.fromCorrelation(THURSTONE, { factors: 3 }));
  const io = { resamples: 200, seed: 7, method: 'percentile' };
  same('omega_interval', OM.one.rows, io, I.omegaInterval(OM.one.rows, io));
  same('omega_interval', { rows: OM.one.rows }, { resamples: 200, seed: 7 }, I.omegaInterval(OM.one.rows, { resamples: 200, seed: 7 }));
  refused('omega_interval', OM.one.rows, { resamples: 200 }, 'seed_needed');
  refused('omega_interval', OM.one.rows, { ...io, resample: 100 }, 'option_not_taken', 'resample');
  refused('omega_hierarchical', OM.three.rows, { factor: 2 }, 'option_not_taken', 'factor');
  refused('omega_hierarchical', { rows: OM.three.rows, units: [] }, {}, 'field_not_taken', 'units');
  refused('omega_hierarchical_from_correlation', THURSTONE, { reverse: [1] }, 'option_not_taken', 'reverse');
});

test('step 2 ids: options that are not an object are refused; results are plain JSON', () => {
  for (const id of STEP2) { const r = A[id]([1, 2, 3], 'seed'); assert.equal(r.ok, false, id); assert.equal(r.reason, 'bad-option', id); }
  for (const r of [A.pcoa(DIST, {}), A.discrete_time(DT, {})]) assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
  // stripplot.mjs gives null for F and p of the rows with no test (blocks, error strata), as aov prints nothing there (NaN until
  // job front-doors-units, 26 Nov 2026: the open item of register-15 REPORT.md)
  const t = A.strip_plot({ model: SPM, data: GOMEZ }).table;
  assert.equal(t.filter(row => row.F === null).length, 5);   // rows 0, 2, 4, 6, 7 of 8
});
