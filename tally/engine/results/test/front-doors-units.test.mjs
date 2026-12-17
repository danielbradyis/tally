// Job front-doors-units (26 Nov 2026). The front doors pass the experimental unit the user named to the calculation that
// takes it, and pass the calculation's warnings on (Daniel, 26 Nov: the unit is stated in the column header).
// Nested data: three larvae (rows) in each cage (unit). The reference data and their R / statsmodels answers are those of
// the part files' own tests (refs-counts.json, refs-threefactor.json, refs-groups.json, glm/test/refs-batch2.json,
// glm/test/tweedie-refs.json, did/test/propensity-refs.json, lm/test/stripplot-refs.json): with one row per unit the
// result must be the same numbers, with several rows per unit it must be refused or analysed on the unit means.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const A = await load();
const NO_UNIT = 'assumes_each_value_is_a_separate_unit';
const thrice = a => a.flatMap(v => [v, v, v]);
const cages = n => Array.from({ length: n }, (_, i) => 'cage ' + (i + 1));
const strip = r => { const { units, warnings, ...rest } = r; return rest; };

// ---- the four doors that call glm.fit: [id, n rows, input(holders or undefined, nested), options(holders)]
const RC = json('./refs-counts.json').sets.find(s => s.name === 'interaction');
const RT = json('./refs-threefactor.json');
const NB3 = RT.counts.find(s => s.name === 'nb_three_way_interaction'), BIN3 = RT.yesno.find(s => s.name === 'bin_three_way_interaction'), BIN2 = RT.yesno.find(s => s.name === 'bin_two_factor');
const NBR = json('./refs-groups.json').nb2;
const HL = json('../../glm/test/refs-batch2.json').cases.find(c => c.id === 'hosmerLemeshow.1');
const columns = (d, keys, rep) => Object.fromEntries(keys.map(k => [k, rep ? thrice(d[k]) : d[k]]));
const DOORS = [
  { id: 'nbtwoway', n: RC.data.y.length, data: rep => columns(RC.data, ['y', 'A', 'B'], rep), opt: { response: 'y', factor: 'A', by: 'B' } },
  { id: 'nbthreeway', n: NB3.data.y.length, data: rep => columns(NB3.data, ['y', 'A', 'B', 'C'], rep), opt: { response: 'y', factor: 'A', by: ['B', 'C'], control: NB3.control } },
  { id: 'logit3', n: BIN3.data.y.length, data: rep => columns(BIN3.data, ['y', 'A', 'B', 'C'], rep), opt: { response: 'y', factor: 'A', by: ['B', 'C'], control: BIN3.control } },
  { id: 'logit2', n: BIN2.data.y.length, data: rep => columns(BIN2.data, ['y', 'A', 'B'], rep), opt: { response: 'y', factor: 'A', by: 'B', control: BIN2.control } },
  { id: 'nbreg', n: NBR.y.length, data: rep => ({ sides: ['a', 'b'], ...columns(NBR, ['y', 'exposure', 'side'], rep), covariates: { cover: rep ? thrice(NBR.cover) : NBR.cover } }), opt: {} },
  { id: 'hosmerlemeshow', n: HL.args.y.length, data: rep => ({ outcome: rep ? thrice(HL.args.y) : HL.args.y, predictors: { dose: rep ? thrice(HL.args.x) : HL.args.x } }), opt: { groups: HL.args.g } },
];

for (const d of DOORS) {
  test(`${d.id}: no unit named: the result says each row was taken as a unit (the engine's warning)`, () => {
    const r = A[d.id](d.data(false), d.opt);
    assert.equal(r.ok, true, r.reason);
    assert.ok(Array.isArray(r.warnings) && r.warnings.includes(NO_UNIT), 'warning missing: ' + JSON.stringify(r.warnings));
    assert.deepEqual(r.units, { stated: false, n: null, rows: d.n });
  });
  test(`${d.id}: larvae in cages, the cage named: refused, with the number of cages (never fitted on the larvae)`, () => {
    const nested = d.data(true), holders = thrice(cages(d.n));
    for (const r of [A[d.id]({ ...nested, holders }, d.opt), A[d.id](nested, { ...d.opt, holders })]) {
      assert.equal(r.ok, false); assert.equal(r.analysis, A[d.id](d.data(false), d.opt).analysis);
      assert.equal(r.reason, 'units_repeated', r.reason);
      assert.equal(r.units, d.n); assert.equal(r.rows, 3 * d.n); assert.equal(r.instead, 'gee'); assert.equal(typeof r.message, 'string');
    }
    // without the unit the same rows are fitted (n = the larvae) and the warning is the only sign: it must be there
    const blind = A[d.id](nested, d.opt);
    if (blind.ok) assert.ok(blind.warnings.includes(NO_UNIT));
  });
  test(`${d.id}: one row per cage, the cage named: n = the cages, no warning, the same numbers as without the unit`, () => {
    const plain = A[d.id](d.data(false), d.opt), holders = cages(d.n);
    const inData = A[d.id]({ ...d.data(false), holders }, d.opt), inOptions = A[d.id](d.data(false), { ...d.opt, holders });
    for (const r of [inData, inOptions]) {
      assert.equal(r.ok, true, r.reason);
      assert.deepEqual(r.units, { stated: true, n: d.n, rows: d.n });
      assert.ok(!r.warnings.includes(NO_UNIT));
      assert.deepEqual(strip(r), strip(plain));
    }
    assert.deepEqual(JSON.parse(JSON.stringify(inData.units)), inData.units);
  });
  test(`${d.id}: a unit column that cannot be read is refused, never dropped`, () => {
    const data = d.data(false), h = cages(d.n);
    assert.equal(A[d.id]({ ...data, holders: h.slice(1) }, d.opt).reason, 'holders_length_differs');
    assert.equal(A[d.id]({ ...data, holders: [null, ...h.slice(1)] }, d.opt).reason, 'holder_missing');
    assert.equal(A[d.id]({ ...data, holders: ['  ', ...h.slice(1)] }, d.opt).reason, 'holder_missing');
    assert.equal(A[d.id](data, { ...d.opt, Holders: h }).reason, 'holder_key_misspelt');
    assert.equal(A[d.id]({ ...data, holder: h }, { ...d.opt, holders: h.slice().reverse() }).reason, 'holder_and_holders_differ');
    assert.equal(A[d.id](data, { ...d.opt, holders: 'no such column' }).reason, 'holders_length_differs');
  });
}

test('nbtwoway, nbthreeway, logit3: the unit may be the name of a column of the data', () => {
  for (const d of DOORS.slice(0, 3)) {
    const one = A[d.id]({ ...d.data(false), cage: cages(d.n) }, { ...d.opt, holders: 'cage' });
    assert.deepEqual(one.units, { stated: true, n: d.n, rows: d.n }, d.id);
    const many = A[d.id]({ ...d.data(true), cage: thrice(cages(d.n)) }, { ...d.opt, holders: 'cage' });
    assert.equal(many.reason, 'units_repeated', d.id); assert.equal(many.units, d.n);
  }
});

test('unit names are compared as the engine compares them: text without the spaces around it', () => {
  const d = DOORS[0], h = cages(d.n); h[1] = ' cage 1 ';
  const r = A.nbtwoway({ ...d.data(false), holders: h }, d.opt);
  assert.equal(r.reason, 'units_repeated'); assert.equal(r.units, d.n - 1); assert.equal(r.rows, d.n);
});

// ---- tweedie: model.units is the engine's own field (registered so on 26 Nov)
const TW = json('../../glm/test/tweedie-refs.json').datasets.find(x => x.id === 'A'), twModel = { ...TW.model, power: 1.5 };
test('tweedie: without units the result carries the warning; with one row per unit nUnits and no warning; nested refused', () => {
  const n = TW.data[twModel.response].length;
  const blind = A.tweedie({ model: twModel, data: TW.data });
  assert.equal(blind.ok, true); assert.equal(blind.nUnits, null); assert.deepEqual(blind.warnings, [NO_UNIT]);
  const named = A.tweedie({ model: { ...twModel, units: cages(n) }, data: TW.data });
  assert.equal(named.nUnits, n); assert.deepEqual(named.warnings, []);
  assert.deepEqual(named.coefficients, blind.coefficients); assert.deepEqual(named.se, blind.se);
  const nested = A.tweedie({ model: { ...twModel, units: cages(n).map((_, i) => 'cage ' + (i >> 1)) }, data: TW.data });
  assert.equal(nested.ok, false); assert.equal(nested.reason, 'units-repeated'); assert.equal(nested.units, Math.ceil(n / 2)); assert.equal(nested.rows, n);
});

// ---- propensity scores: data.unit is the engine's own field
const PS = json('../../did/test/propensity-refs.json').propensity.data;
const PSDATA = { treatment: PS.treatment, x: { age: PS.age, female: PS.female, crp: PS.crp } };
test('propensity_scores: the unit reaches the logistic fit (nUnits); without it the fit\'s warning reaches the result', () => {
  const n = PS.treatment.length;
  const blind = A.propensity_scores(PSDATA, {});
  assert.equal(blind.ok, true); assert.equal(blind.nUnits, null);
  assert.ok(blind.warnings.includes(NO_UNIT)); assert.ok(blind.warnings.includes('units-not-checked'));
  const named = A.propensity_scores({ ...PSDATA, unit: cages(n) }, {});
  assert.equal(named.ok, true); assert.equal(named.nUnits, n);
  assert.ok(!named.warnings.includes(NO_UNIT)); assert.ok(!named.warnings.includes('units-not-checked'));
  assert.deepEqual(named.score, blind.score); assert.deepEqual(named.balance, blind.balance);
  const nested = A.propensity_scores({ ...PSDATA, unit: cages(n).map((_, i) => 'cage ' + (i >> 1)) }, {});
  assert.equal(nested.ok, false); assert.equal(nested.reason, 'repeated-unit');
});

// ---- strip plot: Gomez and Gomez (1984) Table 3.12, references lm/test/stripplot-refs.json (statsmodels OLS strata)
const GOMEZ = json('../../lm/test/data/gomez-stripplot.json').data, SPM = { response: 'yield', block: 'rep', horizontal: 'gen', vertical: 'nitro' };
const SREF = json('../../lm/test/stripplot-refs.json').ols_table;
const rel = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.abs(b), `${what}: ${a} vs ${b}`);
const isRef = (r, what) => { for (const s of ['A', 'B', 'A:B']) { const row = r.table.find(q => q.source === s); rel(row.F, SREF[s].F, what + ' F ' + s); rel(row.p, SREF[s].p, what + ' p ' + s); assert.equal(row.df, SREF[s].df); }
  for (const s of ['Error(a)', 'Error(b)', 'Error(c)']) { const row = r.table.find(q => q.source === s); assert.equal(row.df, SREF[s].df, what + ' df ' + s); rel(row.ms, SREF[s].ms, what + ' MS ' + s); } };
const plots = GOMEZ.yield.map((_, i) => 'plot ' + (i + 1));

test('strip_plot: rows with no test have F and p null (not NaN), and the result is plain JSON', () => {
  const r = A.strip_plot({ model: SPM, data: GOMEZ });
  assert.equal(r.ok, true);
  for (const s of ['block', 'Error(a)', 'Error(b)', 'Error(c)', 'Total']) { const row = r.table.find(q => q.source === s); assert.equal(row.F, null, s); assert.equal(row.p, null, s); }
  assert.equal(r.table.find(q => q.source === 'Total').ms, null);
  assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
  isRef(r, 'no unit');
});

test('strip_plot: the plot named as the unit, one row per plot: n = 54 plots, the reference table', () => {
  const blind = A.strip_plot({ model: SPM, data: GOMEZ });
  assert.deepEqual(blind.unit, { stated: false, by: ['rep', 'gen', 'nitro'], units: 54 }); assert.deepEqual(blind.warnings.map(w => w.code), [NO_UNIT]);   // fix-1: said at the top, as the other doors
  const r = A.strip_plot({ model: { ...SPM, unit: 'plot' }, data: { ...GOMEZ, plot: plots } });
  assert.equal(r.ok, true, r.reason + ' ' + r.message); assert.equal(r.n, 54); assert.deepEqual(r.unit, { stated: true, by: ['plot'], units: 54 }); assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.table, blind.table); isRef(r, 'unit named');
  const two = A.strip_plot({ model: { ...SPM, unit: ['rep', 'gen', 'nitro'] }, data: GOMEZ });
  assert.deepEqual(two.unit, { stated: true, by: ['rep', 'gen', 'nitro'], units: 54 }); assert.deepEqual(two.table, blind.table);
});

test('strip_plot: three leaves from each plot, the plot named: refused by default; averaged gives n = 54 and the reference table', () => {
  const D = { yield: GOMEZ.yield.flatMap(y => [y + 40, y, y - 40]), rep: thrice(GOMEZ.rep), gen: thrice(GOMEZ.gen), nitro: thrice(GOMEZ.nitro), plot: thrice(plots) };
  const no = A.strip_plot({ model: { ...SPM, unit: 'plot' }, data: D });
  assert.equal(no.ok, false); assert.equal(no.reason, 'repeated_plots'); assert.equal(no.units, 54); assert.equal(no.rows.length, 162);
  const av = A.strip_plot({ model: { ...SPM, unit: 'plot' }, data: D }, { duplicates: 'average' });
  assert.equal(av.ok, true); assert.equal(av.n, 54); assert.equal(av.nRows, 162); assert.deepEqual(av.unit, { stated: true, by: ['plot'], units: 54 });
  assert.deepEqual(av.warnings.map(w => w.code), ['averaged_repeated_plots']); isRef(av, 'unit means');
});

test('strip_plot: two named units in one plot, unequal rows: each unit is averaged first, then the plot (not the rows pooled)', () => {
  // unit a: one row y + 20; unit b: two rows y - 10 and y - 30. Unit means y + 20 and y - 20: plot mean y (the row mean is y - 20/3).
  const D = { yield: GOMEZ.yield.flatMap(y => [y + 20, y - 10, y - 30]), rep: thrice(GOMEZ.rep), gen: thrice(GOMEZ.gen), nitro: thrice(GOMEZ.nitro),
    plant: plots.flatMap(p => [p + ' a', p + ' b', p + ' b']) };
  const no = A.strip_plot({ model: { ...SPM, unit: 'plant' }, data: D });
  assert.equal(no.ok, false); assert.equal(no.reason, 'repeated_plots'); assert.equal(no.units, 108);
  const av = A.strip_plot({ model: { ...SPM, unit: 'plant' }, data: D }, { duplicates: 'average' });
  assert.equal(av.ok, true); assert.equal(av.n, 54); assert.deepEqual(av.unit, { stated: true, by: ['plant'], units: 108 }); isRef(av, 'unit means, then plot means');
  assert.deepEqual(av.warnings.map(w => w.code), ['averaged_repeated_plots']); assert.equal(av.warnings[0].units, 108);
});

test('strip_plot: a named unit with rows in two plots contradicts the design and is refused; a bad unit column is refused', () => {
  const r = A.strip_plot({ model: { ...SPM, unit: 'rep' }, data: GOMEZ });
  assert.equal(r.ok, false); assert.equal(r.reason, 'unit_contradicts_error'); assert.equal(r.analysis, 'strip_plot');
  assert.equal(A.strip_plot({ model: { ...SPM, unit: 'nosuch' }, data: GOMEZ }).reason, 'bad_input');
  assert.equal(A.strip_plot({ model: { ...SPM, unit: 'plot' }, data: { ...GOMEZ, plot: [null, ...plots.slice(1)] } }).reason, 'bad_input');
  assert.equal(A.strip_plot({ model: { ...SPM, unit: 'yield' }, data: GOMEZ }).reason, 'bad_input');
  const mis = A.strip_plot({ model: { ...SPM, units: 'plot' }, data: { ...GOMEZ, plot: plots } });
  assert.equal(mis.reason, 'field_not_taken'); assert.equal(mis.field, 'model.units');
});

// ---- dose-response, its quasi-binomial counts model (models.mjs, glm.fit): fly example 1, one vial a row
const csv = f => { const [h, ...r] = readFileSync(new URL('../../../docs/design/chat-trials/2026-11-17%20Drosophila%20trial%20runs/' + f, import.meta.url), 'utf8').trim().split('\n').map(l => l.split(','));
  return Object.fromEntries(h.map((k, j) => [k, r.map(row => (row[j] !== '' && !Number.isNaN(Number(row[j])) ? Number(row[j]) : row[j]))])); };
test('doseresponse, counts model: the vial named gives n = the vials; flies as rows of a vial are refused; no unit warns', () => {
  const d = csv('ex1-climbing.csv'), n = d.dose_uM.length, vials = cages(n);
  const input = rep => { const f = rep ? thrice : a => a; return { dose: f(d.dose_uM), y: f(d.trial1.map((v, i) => (v + d.trial2[i] + d.trial3[i]) / (3 * d.flies_tested[i]))), block: f(d.day),
    successes: f(d.trial1.map((v, i) => v + d.trial2[i] + d.trial3[i])), trials: f(d.flies_tested.map(x => 3 * x)) }; };
  const blind = A.doseresponse(input(false)).countsModel;
  assert.equal(blind.dfResidual, 41); assert.deepEqual(blind.units, { stated: false, n: null, rows: n }); assert.deepEqual(blind.warnings, [NO_UNIT]);
  for (const named of [A.doseresponse({ ...input(false), holders: vials }).countsModel, A.doseresponse(input(false), { holders: vials }).countsModel]) {
    assert.deepEqual(named.units, { stated: true, n, rows: n }); assert.deepEqual(named.warnings, []);
    assert.deepEqual(strip(named), strip(blind));
  }
  // review of 26 Nov (fix-1): the curve and the Dunnett tests count the rows too, so the whole result is refused, not the counts model alone
  const nested = A.doseresponse({ ...input(true), holders: thrice(vials) });
  assert.equal(nested.ok, false); assert.equal(nested.reason, 'units_repeated'); assert.equal(nested.units, n); assert.equal(nested.rows, 3 * n);
  assert.equal(A.doseresponse({ ...input(false), holders: vials.slice(1) }).reason, 'holders_length_differs');
  assert.equal(A.doseresponse(input(false), { Holders: vials }).reason, 'holder_key_misspelt');
});

// ---- job front-doors-fix-1 (26 Nov 2026, review: dose_response read the unit but analysed the rows). twoWay, eachControl and
// doseResponse (models.mjs): a named unit with several rows is refused, or with duplicates 'average' the unit means are
// analysed; with no unit named the result says that each row was counted as a unit. strip_plot says so too.
const AVERAGED = 'rows_averaged_within_units';
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * (1 + Math.abs(b)), `${what}: ${a} vs ${b}`);
const FLY1 = csv('ex1-climbing.csv'), NV = FLY1.dose_uM.length, VIALS = cages(NV).map(v => v.replace('cage', 'vial'));
// one row per vial (the three trials summed), and one row per trial (three rows a vial: the nested form of the same data)
const perVial = { dose: FLY1.dose_uM, y: FLY1.trial1.map((v, i) => (v + FLY1.trial2[i] + FLY1.trial3[i]) / (3 * FLY1.flies_tested[i])), block: FLY1.day,
  successes: FLY1.trial1.map((v, i) => v + FLY1.trial2[i] + FLY1.trial3[i]), trials: FLY1.flies_tested.map(x => 3 * x) };
const perTrial = { dose: thrice(FLY1.dose_uM), block: thrice(FLY1.day), y: FLY1.trial1.flatMap((_, i) => [FLY1.trial1[i], FLY1.trial2[i], FLY1.trial3[i]].map(v => v / FLY1.flies_tested[i])),
  successes: FLY1.trial1.flatMap((_, i) => [FLY1.trial1[i], FLY1.trial2[i], FLY1.trial3[i]]), trials: thrice(FLY1.flies_tested) };

test('doseresponse: three trials a vial, the vial named: refused; averaged gives the 48 vials (R: residual df 41, dispersion 1.695818) and the vial-level curve', () => {
  const vial = A.doseresponse({ ...perVial, holders: VIALS });
  assert.equal(vial.ok, true, vial.reason); assert.deepEqual(vial.units, { stated: true, n: NV, rows: NV }); assert.deepEqual(vial.warnings, []);
  for (const no of [A.doseresponse({ ...perTrial, holders: thrice(VIALS) }), A.doseresponse(perTrial, { holders: thrice(VIALS) }), A.doseresponse({ ...perTrial, holders: thrice(VIALS) }, { duplicates: 'refuse' })]) {
    assert.equal(no.ok, false); assert.equal(no.analysis, 'dose_response'); assert.equal(no.reason, 'units_repeated'); assert.equal(no.units, NV); assert.equal(no.rows, 3 * NV); assert.equal(typeof no.message, 'string');
  }
  const av = A.doseresponse({ ...perTrial, holders: thrice(VIALS) }, { duplicates: 'average' });
  assert.equal(av.ok, true, av.reason); assert.deepEqual(av.units, { stated: true, n: NV, rows: 3 * NV, averaged: true }); assert.deepEqual(av.warnings, [AVERAGED]);
  assert.equal(av.counts.total, NV); assert.equal(av.curve.df, vial.curve.df);
  near(av.effect.estimate, vial.effect.estimate, 1e-7, 'ED50');   // an iterative fit: the mean of three ratios and the ratio of sums differ in the last digit, the fit by 2e-9
  for (const k of [0, 1]) { assert.equal(av.effect.ci[k].state, vial.effect.ci[k].state); assert.equal(typeof vial.effect.ci[k].value, 'number'); near(av.effect.ci[k].value, vial.effect.ci[k].value, 1e-7, k ? 'ED50 upper' : 'ED50 lower'); }   // limits are { state, value }
  av.comparisons.contrasts.forEach((c, i) => { near(c.estimate, vial.comparisons.contrasts[i].estimate, 1e-9, 'Dunnett estimate'); assert.equal(c.df, vial.comparisons.contrasts[i].df); near(c.pDunnett, vial.comparisons.contrasts[i].pDunnett, 1e-6, 'Dunnett p'); });
  assert.equal(av.sensitivity.result.df, vial.sensitivity.result.df); assert.deepEqual(av.checks.map(c => c.n), vial.checks.map(c => c.n));
  assert.equal(av.countsModel.dfResidual, 41); near(av.countsModel.dispersion, 1.695818, 2e-6, 'dispersion (R)'); assert.deepEqual(av.countsModel.units, { stated: true, n: NV, rows: NV });
  // the rows analysed as they are (no unit named) are a different, wrong analysis: three times the df
  const rows = A.doseresponse(perTrial);
  assert.ok(rows.curve.df > 2 * vial.curve.df); assert.deepEqual(rows.warnings, [NO_UNIT]); assert.deepEqual(rows.units, { stated: false, n: null, rows: 3 * NV });
});

test('doseresponse: no unit named warns at the top; a unit in two doses, a bad duplicates option or a bad unit column is refused', () => {
  const blind = A.doseresponse(perVial);
  assert.deepEqual(blind.warnings, [NO_UNIT]); assert.deepEqual(blind.units, { stated: false, n: null, rows: NV });
  const { units, warnings, countsModel, ...rest } = A.doseresponse({ ...perVial, holders: VIALS }), { units: u0, warnings: w0, countsModel: c0, ...rest0 } = blind;
  assert.deepEqual(rest, rest0);
  const two = VIALS.slice(); two[NV - 1] = two[0];   // the first and the last row (different doses) in one vial
  assert.equal(A.doseresponse({ ...perVial, holders: two }, { duplicates: 'average' }).reason, 'holder_spans_several_levels');
  assert.equal(A.doseresponse({ ...perVial, holders: two }).reason, 'units_repeated');
  assert.equal(A.doseresponse({ ...perVial, holders: VIALS }, { duplicates: 'mean' }).reason, 'bad_duplicates');
  assert.equal(A.doseresponse({ ...perVial, holders: VIALS.slice(1) }).reason, 'holders_length_differs');
});

// two factors: fly example 2B (R reference in models.test.mjs: interaction F 1.0773 on the units)
const TAG = csv('ex2b-tag-rnai.csv'), NT = TAG.sample.length, RATIO = TAG.TAG_ug.map((v, i) => v / TAG.protein_ug[i]);
const twoOpt = { response: 'ratio', factor: 'genotype', by: 'sex' };
test('twoway: two readings a unit, the unit named: refused; averaged gives the unit-level table; no unit named warns', () => {
  const unit = A.twoway({ ratio: RATIO, genotype: TAG.genotype, sex: TAG.sex, sample: TAG.sample }, { ...twoOpt, holders: 'sample' });
  assert.equal(unit.ok, true, unit.reason); assert.deepEqual(unit.units, { stated: true, n: NT, rows: NT }); assert.deepEqual(unit.warnings, []);
  const twice = a => a.flatMap(v => [v, v]);
  const D = { ratio: RATIO.flatMap(v => [v * 1.1, v * 0.9]), genotype: twice(TAG.genotype), sex: twice(TAG.sex), sample: twice(TAG.sample) };
  const no = A.twoway(D, { ...twoOpt, holders: 'sample' });
  assert.equal(no.ok, false); assert.equal(no.analysis, 'two_way'); assert.equal(no.reason, 'units_repeated'); assert.equal(no.units, NT); assert.equal(no.rows, 2 * NT);
  for (const av of [A.twoway(D, { ...twoOpt, holders: 'sample', duplicates: 'average' }), A.twoway({ ...D, sample: undefined, holders: D.sample }, { ...twoOpt, duplicates: 'average' })]) {
    assert.equal(av.ok, true, av.reason); assert.deepEqual(av.units, { stated: true, n: NT, rows: 2 * NT, averaged: true }); assert.deepEqual(av.warnings, [AVERAGED]);
    assert.equal(av.counts.total, NT); assert.deepEqual(av.interaction.df, unit.interaction.df);
    near(av.interaction.F, unit.interaction.F, 1e-9, 'interaction F'); near(av.interaction.p, unit.interaction.p, 1e-9, 'interaction p');
    av.effect.contrasts.forEach((c, i) => { near(c.estimate, unit.effect.contrasts[i].estimate, 1e-9, 'contrast'); assert.equal(c.df, unit.effect.contrasts[i].df); });
  }
  const rows = A.twoway(D, twoOpt), blind = A.twoway({ ratio: RATIO, genotype: TAG.genotype, sex: TAG.sex }, twoOpt);
  assert.deepEqual(rows.warnings, [NO_UNIT]); assert.deepEqual(rows.units, { stated: false, n: null, rows: 2 * NT }); assert.equal(rows.counts.total, 2 * NT);
  assert.deepEqual(blind.warnings, [NO_UNIT]);
  const { units, warnings, ...rest } = unit, { units: u0, warnings: w0, ...rest0 } = blind; assert.deepEqual(rest, rest0);
  assert.equal(A.logtwoway(D, { ...twoOpt, holders: 'sample' }).reason, 'units_repeated');
  const spans = twice(TAG.sample); spans[1] = spans[2 * NT - 1];
  assert.equal(A.twoway({ ...D, sample: spans }, { ...twoOpt, holders: 'sample', duplicates: 'average' }).reason, 'holder_spans_several_levels');
});

test('eachcontrol: groups with holders: repeated units refused, averaged on request; no unit named warns', () => {
  const names = ['Cg>+', '+>lipX-RNAi', 'Cg>lipX-RNAi'], o = { line: 2, controls: [0, 1], rule: 'each' };
  const pick = nm => TAG.sample.map((_, i) => i).filter(i => TAG.genotype[i] === nm && TAG.sex[i] === 'F');
  const plain = names.map(nm => ({ name: nm, values: pick(nm).map(i => RATIO[i]) }));
  const named = names.map(nm => ({ name: nm, values: pick(nm).map(i => RATIO[i]), holders: pick(nm).map(i => TAG.sample[i]) }));
  const nested = names.map(nm => ({ name: nm, values: pick(nm).flatMap(i => [RATIO[i] * 1.2, RATIO[i] * 0.8]), holders: pick(nm).flatMap(i => [TAG.sample[i], TAG.sample[i]]) }));
  const total = plain.reduce((s, g) => s + g.values.length, 0);
  const blind = A.eachcontrol(plain, o), unit = A.eachcontrol(named, o);
  assert.equal(blind.ok, true, blind.reason); assert.deepEqual(blind.warnings, [NO_UNIT]); assert.deepEqual(blind.units, { stated: false, n: null, rows: total });
  assert.deepEqual(unit.units, { stated: true, n: total, rows: total }); assert.deepEqual(unit.warnings, []);
  const { units, warnings, ...rest } = unit, { units: u0, warnings: w0, ...rest0 } = blind; assert.deepEqual(rest, rest0);
  const no = A.eachcontrol(nested, o);
  assert.equal(no.ok, false); assert.equal(no.analysis, 'each_control'); assert.equal(no.reason, 'units_repeated'); assert.equal(no.units, total); assert.equal(no.rows, 2 * total);
  const av = A.eachcontrol(nested, { ...o, duplicates: 'average' });
  assert.equal(av.ok, true, av.reason); assert.deepEqual(av.units, { stated: true, n: total, rows: 2 * total, averaged: true }); assert.deepEqual(av.warnings, [AVERAGED]);
  assert.deepEqual(av.counts, unit.counts);
  av.effect.contrasts.forEach((c, i) => { near(c.estimate, unit.effect.contrasts[i].estimate, 1e-9, 'difference'); near(c.df, unit.effect.contrasts[i].df, 1e-9, 'Welch df'); near(c.p, unit.effect.contrasts[i].p, 1e-9, 'p'); });
  // a unit column on some groups only cannot be applied: refused, never dropped
  assert.equal(A.eachcontrol([named[0], plain[1], plain[2]], o).reason, 'holders_missing_for_a_group');
  assert.equal(A.eachcontrol([{ ...named[0], holders: named[0].holders.slice(1) }, named[1], named[2]], o).reason, 'holders_length_differs');
});

test('strip_plot: no unit named: the result says that each plot was taken as one unit', () => {
  const blind = A.strip_plot({ model: SPM, data: GOMEZ });
  assert.deepEqual(blind.warnings.map(w => w.code), [NO_UNIT]); assert.equal(blind.warnings[0].units, 54); assert.equal(typeof blind.warnings[0].message, 'string');
  const named = A.strip_plot({ model: { ...SPM, unit: 'plot' }, data: { ...GOMEZ, plot: plots } });
  assert.deepEqual(named.warnings, []); assert.deepEqual(named.table, blind.table);
});
