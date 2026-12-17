// The hand-over (source/web/handover.js): labelled columns plus the chosen test to the engine's input, one function for
// every screen. Contract: docs/jobs/handover-spec/SPEC.md (sections 3 to 6; the case numbers below are section 6's).
// Part 0 tests the code that existed before the hand-over (job step 0, "test what exists first"): qflow.js `chosen`,
// result.js `gather`, report-page.js `inputs` through `compute`, engine-adapter.js. All data are invented.
// Run from tally/: node --test tests/handover.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { unitRows } from '../engine/results/units.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const require = createRequire(import.meta.url);
const web = f => path.join(tally, 'source', 'web', f);
const src = f => fs.readFileSync(web(f), 'utf8').replace(/\r\n/g, '\n');
const H = fs.existsSync(web('handover.js')) ? require(web('handover.js')) : null;
const Adapter = require(web('engine-adapter.js'));
const A = await load();
/* the engine's own unit means, as the pack will hand them to the page (A.unitRows once the pack exposes it) */
const E = { unitRows: A.unitRows || unitRows };
const NO_UNIT = 'assumes_each_value_is_a_separate_unit', AVERAGED = 'rows_averaged_within_units';

/* the page's scripts in one context, as the plan test loads them: the sheet, the plan, the result page */
function page(table) {
  const ctx = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } });
  ctx.globalThis = ctx; ctx.TallyApp = { table: () => table };
  const files = ['source/web/stats.js', 'source/web/i18n.js', 'source/web/data.js', 'source/web/sheet.js', 'tools/session-tester/choice.js', 'source/web/plan.js',
    ...(H ? ['source/web/handover.js'] : []), 'source/web/engine-adapter.js', 'source/web/result.js'];
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), ctx, { filename: f });
  return ctx;
}
/* a datasheet as the page holds it: columns [name, holds, cells...] */
function sheet(columns, marks = {}) {
  const ctx = page(null), n = Math.max(...columns.map(c => c.length - 2));
  const csv = [columns.map(c => c[0]).join(','), ...Array.from({ length: n }, (_, r) => columns.map(c => (c[r + 2] === undefined ? '' : c[r + 2])).join(','))].join('\n');
  const t = ctx.TallyData.tableFromText(csv, 'Invented');
  ctx.TallySheet.applyMeta(t, { cols: columns.map(c => ({ what: '', holds: c[1], unit: '', calc: null })), marks });
  return t;
}
const plain = v => JSON.parse(JSON.stringify(v));

/* qflow.js `chosen`: the statement itself, run on a chooser result (the rest of qflow.js needs the page) */
function chosenFn() {
  const m = /\n {2}const chosen = ch => [\s\S]*?\n {2}\}\);\n/.exec(src('qflow.js'));
  assert.ok(m, 'qflow.js: the `chosen` statement was not found');
  return vm.runInNewContext(`(function () {${m[0]} return chosen; })()`, { String, Object, Array });
}
const CHOICE = { id: 'twoway', name: 'Two-way', k: 2, follow: null, factors: 'two', unsupported: '', describe: false, route: 'test', summary: 'mean', start: true,
  blocks: [{ col: 'sex', label: 'sex', sex: true }, { col: 'day', label: 'start day' }, { col: 'weight0', label: 'weight before', covariate: true }],
  sexWithin: false, log: false, reps: null, period: false, mixed: false, family: null,
  f2: 'sex', f3: 'strain', cluster: true, inTurn: true, slope: true, sexSpread: true, recognisable: true, why: 'words', cautions: ['x'] };

/* ---------------- Part 0: what existed before the hand-over ---------------- */
test('0.1 qflow chosen: the 16 fields the plan, the seal and the result page read are kept as before', () => {
  const c = plain(chosenFn()(CHOICE));
  for (const [k, v] of Object.entries({ id: 'twoway', name: 'Two-way', k: 2, follow: null, factors: 'two', unsupported: '', describe: false, summary: 'mean', start: true,
    blocks: 3, sexWithin: false, log: false, reps: false, period: false, mixed: false, family: false })) assert.deepEqual(c[k], v, k);
  assert.equal(plain(chosenFn()({ route: 'describe' })).describe, true);
  assert.equal('why' in c, false); assert.equal('cautions' in c, false);
});
test('0.2 qflow chosen keeps what the mapping reads: f2, f3, each block with its role, cluster, inTurn, slope, sexSpread, recognisable (SPEC section 3; case 25 part)', () => {
  const c = plain(chosenFn()(CHOICE));
  assert.equal(c.f2, 'sex'); assert.equal(c.f3, 'strain');
  assert.deepEqual(c.blockRoles, [{ col: 'sex', role: 'sex' }, { col: 'day', role: 'block' }, { col: 'weight0', role: 'covariate' }]);
  assert.deepEqual([c.cluster, c.inTurn, c.slope, c.sexSpread, c.recognisable], [true, true, true, true, true]);
  assert.equal(c.blocks, 3, 'blocks stays the count the plan and the seal read');
  const none = plain(chosenFn()({ id: 'welch' }));
  assert.deepEqual([none.f2, none.f3, none.blockRoles, none.cluster, none.inTurn, none.slope, none.sexSpread, none.recognisable], [null, null, [], false, false, false, false, null]);
});

const LONG = [['Animal', 'Animal code', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6'], ['Diet', 'Group', 'Chow', 'Chow', 'Chow', 'Rich', 'Rich', 'Rich'], ['Weight (g)', 'Measurement', '20.1', '21.4', '19.8', '24.0', '25.2', '23.1']];
test('0.3 result.js gather: rows of id, group, value in sheet order; groups in the plan\'s order; the column names', () => {
  const t = sheet(LONG), d = plain(page(t).TallyResult.gather({ plan: { answers: { groups: ['Rich', 'Chow'], measure: 'weight' } } }));
  assert.equal(d.reason, undefined);
  assert.deepEqual(d.rows.map(x => [x.id, x.group, x.value, x.mark]), [['M1', 'Chow', '20.1', null], ['M2', 'Chow', '21.4', null], ['M3', 'Chow', '19.8', null], ['M4', 'Rich', '24.0', null], ['M5', 'Rich', '25.2', null], ['M6', 'Rich', '23.1', null]]);
  assert.deepEqual(d.order, ['Rich', 'Chow']);
  assert.deepEqual([d.groupCol, d.measureCol], ['Diet', 'Weight (g)']);
});
test('0.4 result.js gather: a row marked left out or died keeps its mark; with no group or measurement column it gives a reason', () => {
  const t = sheet(LONG, { '1,2': { kind: 'out', text: 'spilt' }, '4,0': { kind: 'died', text: '' } });
  const d = plain(page(t).TallyResult.gather({ plan: { answers: {} } }));
  assert.deepEqual(d.rows.map(x => (x.mark ? x.mark.kind : '')), ['', 'out', '', '', 'died', '']);
  assert.deepEqual(d.order, ['Chow', 'Rich']);
  const bare = sheet([['Animal', 'Animal code', 'M1'], ['Weight', 'Measurement', '2']]);
  assert.equal(typeof page(bare).TallyResult.gather({ plan: { answers: {} } }).reason, 'string');
});

test('0.5 report-page compute (through inputs): one run per measure, the groups and values of the sheet, Welch by the number of groups', async () => {
  for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', 'report-writer.js']) require(web(f));
  const Report = require(web('report-page.js')), X = globalThis.TallySheet;
  const t = sheet(LONG, { '1,2': { kind: 'out', text: 'spilt' } });
  const c = await Report.compute(plain(t), { id: 'p', name: 'Invented', plan: { answers: {}, sealed: null } }, A, Adapter, X);
  assert.equal(c.reason, undefined);
  const r = c.results[Object.keys(c.results)[0]];
  assert.equal(r.ok, true); assert.equal(r.primary.test, 'welch');
  assert.deepEqual(r.input.groups.map(g => [g.name, g.values]), [['Chow', [20.1, 19.8]], ['Rich', [24, 25.2, 23.1]]]);
  assert.deepEqual(c.data.leftOut.map(x => [x.id, x.group, x.reason]), [['M2', 'Chow', 'spilt']]);
  assert.equal(c.data.entered, 6);
});

test('0.6 engine-adapter (columns in): a blank is counted, text refuses with its row, the planned test is run as named', async () => {
  const r = await Adapter.analyse(A, { groups: ['a', 'a', 'a', 'b', 'b', 'b', 'b'], values: ['1', '2', '4', '3', '', '5', '9'], test: 'mannwhitney' });
  assert.equal(r.ok, true); assert.equal(r.primary.test, 'mannwhitney');
  assert.deepEqual(r.input.missing, [{ name: 'a', count: 0 }, { name: 'b', count: 1 }]);
  assert.deepEqual(r.robustness.map(x => x.test), ['permutation']);
  assert.deepEqual(await Adapter.analyse(A, { groups: ['a', 'a', 'b'], values: ['1', '12,1', '3'] }), { ok: false, reason: 'values_not_numbers', row: 1 });
});
test('0.7 engine-adapter (columns in) names no unit: the engine says each value was taken as its own unit, and the warning reaches the caller', async () => {
  const r = await Adapter.analyse(A, { groups: ['a', 'a', 'a', 'b', 'b', 'b'], values: [1, 2, 4, 3, 5, 9] });
  assert.equal(r.primary.result.units.stated, false);
  assert.ok(r.primary.result.warnings.includes(NO_UNIT));
});
test('0.8 the engine doors behind the extra checks and the group means read no unit: permutation, power, onesample, student (so the hand-over never gives them several rows of one unit)', async () => {
  const g = [{ name: 'a', values: [1, 2, 3, 4, 5, 6], holders: ['c1', 'c1', 'c2', 'c2', 'c3', 'c3'] }, { name: 'b', values: [3, 4, 5, 6, 7, 9], holders: ['d1', 'd1', 'd2', 'd2', 'd3', 'd3'] }];
  assert.equal((await A.welch(g)).reason, 'units_repeated');
  assert.equal((await A.welch(g, { duplicates: 'average' })).units.n, 6);
  for (const id of ['permutation', 'power', 'student']) { const r = await A[id](g, { duplicates: 'average' }); assert.equal(r.ok, true, id); assert.equal(r.units, undefined, id); }
  assert.equal((await A.onesample(g[0], { value: 0 })).units, undefined);
});

/* ---------------- The contract (SPEC section 6): each case checks the exact engine input, then runs the engine ---------------- */
const C = o => Object.entries(o).map(([name, cells]) => ({ name, cells }));
const L = (roles, sheet = {}) => ({ sheet: { layout: 'long', ...sheet }, cols: roles.map(r => (typeof r === 'string' ? { role: r } : r)) });
const W = { id: 'welch', factors: 'one' };
const ANIMALS = { Animal: ['M1', 'M2', 'M3', 'M4', 'M5', 'M6'], Diet: ['Chow', 'Chow', 'Chow', 'Rich', 'Rich', 'Rich'], 'Weight (g)': ['20.1', '21.4', '19.8', '24.0', '25.2', '23.1'] };
const CASE1 = { ok: true, id: 'welch',
  input: [{ name: 'Chow', values: [20.1, 21.4, 19.8], holders: ['M1', 'M2', 'M3'] }, { name: 'Rich', values: [24, 25.2, 23.1], holders: ['M4', 'M5', 'M6'] }],
  options: {}, unit: { level: 'one', column: 'Animal', n: 6, rows: 6 }, left: [], missing: [{ name: 'Chow', count: 0 }, { name: 'Rich', count: 0 }],
  columns: { group: 1, measure: 2, id: 0, unit: 0 }, notes: [], warnings: [], idName: 'Animal',
  /* the analysis ledger (16 Dec 2026): 6 entered, 6 analysed, none left out */
  ledger: { version: 1, measure: ['Weight (g)'], level: 'unit', within: false, entered: 6, analysed: 6, omitted: { total: 0, excluded: 0, unassigned: 0, incomplete: 0, blank: 0 },
    perGroup: [{ name: 'Chow', entered: 3, analysed: 3, missing: 0, excluded: 0, unassigned: 0 }, { name: 'Rich', entered: 3, analysed: 3, missing: 0, excluded: 0, unassigned: 0 }],
    testedGroups: ['Chow', 'Rich'], omittedGroups: [], omittedUnits: [], subunits: null, consistent: true, engineN: 6, disagree: [] } };
const engine = b => A[b.id](b.input, Object.keys(b.options).length ? b.options : undefined);

test('case 1: two groups, long, an id column, one row per one: welch with the ids as the unit; n = rows; no no-unit warning', async () => {
  const b = H.build({ cols: C(ANIMALS), labels: L(['id', 'given', 'measure']), chosen: W, options: {} });
  assert.deepEqual(b, CASE1);
  const r = await engine(b);
  assert.equal(r.ok, true); assert.deepEqual(r.units, { stated: true, n: 6, rows: 6 }); assert.deepEqual(r.warnings, []);
  assert.equal(r.units.n, b.unit.n);
});
test('case 2: as 1 without an id column: no holders, and the engine\'s own warning that each value was taken as a unit', async () => {
  const { Animal, ...rest } = ANIMALS; void Animal;
  const b = H.build({ cols: C(rest), labels: L(['given', 'measure']), chosen: W, options: {} });
  assert.deepEqual(b.input, [{ name: 'Chow', values: [20.1, 21.4, 19.8] }, { name: 'Rich', values: [24, 25.2, 23.1] }]);
  assert.deepEqual(b.unit, { level: 'one', column: null, n: 6, rows: 6 });
  const r = await engine(b);
  assert.equal(r.units.stated, false); assert.ok(r.warnings.includes(NO_UNIT));
});
test('case 3: as 1, wide (two columns, the columns are what was given, a row is not one animal): the input of case 1 without holders', async () => {
  const cols = C({ Chow: ['20.1', '21.4', '19.8'], Rich: ['24.0', '25.2', '23.1', ''] });
  const b = H.build({ cols, labels: L(['measure', 'measure'], { layout: 'wide', differs: 'given', paired: false }), chosen: W, options: {} });
  assert.deepEqual(b.input, CASE1.input.map(g => ({ name: g.name, values: g.values })));
  assert.deepEqual(b.left, [], 'a shorter column is not missing data');
  assert.deepEqual(b.unit, { level: 'one', column: null, n: 6, rows: 6 });
  const r1 = await engine(CASE1), r3 = await engine(b);
  assert.equal(r3.test.p, r1.test.p); assert.deepEqual(r3.effect.ci, r1.effect.ci);
});

/* nested data: 2 diets x 4 cages x 5 larvae. The thing given reached the whole cage, so the cage is the unit (n = 8, never 40) */
function larvae(cageName) {
  const o = { Larva: [], Diet: [], Cage: [], 'Mass (mg)': [] }, means = {};
  ['Leaf', 'Pellet'].forEach((diet, d) => { for (let c = 0; c < 4; c++) { const cage = cageName(diet, c), vals = [];
    for (let i = 0; i < 5; i++) { const v = 100 + 12 * d + 3 * c - 2 * d * c + ((i * 7 + c * 3 + d) % 5) * 0.5; vals.push(v); o.Larva.push(`${diet[0]}${c + 1}-${i + 1}`); o.Diet.push(diet); o.Cage.push(cage); o['Mass (mg)'].push(String(v)); }
    (means[diet] = means[diet] || []).push(vals.reduce((s, v) => s + v, 0) / 5); } });
  return { cols: C(o), means };
}
const NESTED = larvae((diet, c) => `${diet[0]}${c + 1}`);
const NEST_ROLES = ['id', 'given', 'holder', 'measure'];
test('case 4: larvae in cages, the diet given to the whole cage: holders = cage, duplicates average; the engine counts 8 units from 40 rows and says it averaged', async () => {
  const b = H.build({ cols: NESTED.cols, labels: L(NEST_ROLES, { together: true, reached: 'holder' }), chosen: W, options: {} });
  assert.equal(b.ok, true);
  assert.deepEqual(b.options, { duplicates: 'average' });
  assert.deepEqual(b.input.map(g => g.name), ['Leaf', 'Pellet']);
  assert.deepEqual(b.input[0].holders, ['L1', 'L1', 'L1', 'L1', 'L1', 'L2', 'L2', 'L2', 'L2', 'L2', 'L3', 'L3', 'L3', 'L3', 'L3', 'L4', 'L4', 'L4', 'L4', 'L4']);
  assert.deepEqual(b.input[1].holders.filter((h, i, a) => a.indexOf(h) === i), ['P1', 'P2', 'P3', 'P4']);
  assert.deepEqual(b.input[0].values, NESTED.cols[3].cells.slice(0, 20).map(Number));
  assert.deepEqual(b.unit, { level: 'holder', column: 'Cage', n: 8, rows: 40, averaged: true });
  assert.deepEqual(b.notes, []);
  const r = await engine(b);
  assert.equal(r.ok, true); assert.deepEqual(r.units, { stated: true, n: 8, rows: 40, averaged: true }); assert.deepEqual(r.warnings, [AVERAGED]);
  /* the same numbers as Welch on the 8 cage means worked out here, one row a cage */
  const ref = await A.welch([{ name: 'Leaf', values: NESTED.means.Leaf }, { name: 'Pellet', values: NESTED.means.Pellet }]);
  assert.ok(Math.abs(r.test.p - ref.test.p) < 1e-12); assert.ok(Math.abs(r.test.df - ref.test.df) < 1e-9);
  assert.ok(Math.abs(r.effect.estimate - ref.effect.estimate) < 1e-9);
  assert.deepEqual(r.counts.byGroup, [4, 4]);
});
test('case 4, the extra checks: the rank test reads the cages; the permutation test, the power and the group means read no unit and are not run on larvae', async () => {
  const b = H.build({ cols: NESTED.cols, labels: L(NEST_ROLES, { together: true, reached: 'holder' }), chosen: W, options: {} });
  const r = await Adapter.run(Object.create(A, { unitRows: { value: undefined } }), b);   // an engine without its unit means
  assert.equal(r.ok, true); assert.equal(r.primary.result.units.n, 8);
  assert.equal(r.robustness[0].test, 'mannwhitney'); assert.equal(r.robustness[0].result.units.n, 8);
  for (const x of [r.robustness[1], r.power, ...r.means]) { assert.equal(x.result, null); assert.equal(x.reason, 'does_not_read_the_unit'); }
  assert.deepEqual(r.unit, b.unit);
});
test('case 5: as 4, where the diet reached is not known: the cage is still the unit, and the run says what it took', async () => {
  const known = H.build({ cols: NESTED.cols, labels: L(NEST_ROLES, { together: true, reached: 'holder' }), chosen: W, options: {} });
  for (const reached of ['unknown', undefined]) {
    const b = H.build({ cols: NESTED.cols, labels: L(NEST_ROLES, { together: true, reached }), chosen: W, options: {} });
    assert.deepEqual(b.notes, [{ code: 'taken_as', value: 'holder_is_the_unit' }]);
    assert.deepEqual({ ...b, notes: [] }, known);
    assert.equal((await engine(b)).units.n, 8);
  }
});
test('case 5a: as 4 with duplicates left out (the door reached directly): the engine refuses units_repeated and names the average, no number', async () => {
  const b = H.build({ cols: NESTED.cols, labels: L(NEST_ROLES, { together: true, reached: 'holder' }), chosen: W, options: {} });
  const r = await A.welch(b.input);
  assert.equal(r.ok, false); assert.equal(r.reason, 'units_repeated'); assert.equal(r.instead, 'average'); assert.equal(r.units, 8); assert.equal(r.rows, 40);
  assert.equal(r.test, undefined); assert.equal(r.effect, undefined);
});
test('case 4, each larva given its own diet in shared cages: each larva counts, and the run warns that the cages are not modelled', async () => {
  const b = H.build({ cols: NESTED.cols, labels: L(NEST_ROLES, { together: true, reached: 'each' }), chosen: W, options: {} });
  assert.deepEqual(b.unit, { level: 'one', column: 'Larva', n: 40, rows: 40 });
  assert.deepEqual(b.warnings, ['holders_shared_not_modelled']); assert.deepEqual(b.options, {});
});
test('case 4, a door that reads no unit (student) is never given 40 rows as 40 units: it gets the engine\'s 8 cage means, or refuses without the engine', async () => {
  const arg = { cols: NESTED.cols, labels: L(NEST_ROLES, { together: true, reached: 'holder' }), chosen: { id: 'student', factors: 'one' }, options: {} };
  assert.deepEqual(H.build(arg), { ok: false, reason: 'engine_needed', detail: 'unitRows', rows: [] });
  const b = H.build({ ...arg, engine: E });
  assert.deepEqual(b.input, [{ name: 'Leaf', values: NESTED.means.Leaf }, { name: 'Pellet', values: NESTED.means.Pellet }]);
  assert.deepEqual(b.unit, { level: 'holder', column: 'Cage', n: 8, rows: 40, averaged: true }); assert.deepEqual(b.warnings, [AVERAGED]);
  const r = await engine(b); assert.equal(r.ok, true); assert.deepEqual(r.counts.byGroup, [4, 4]);
  /* an id typed twice, with nothing saying one animal was read twice: the engine's refusal is handed on, never an average */
  const twice = H.build({ cols: C({ ...ANIMALS, Animal: ['M1', 'M1', 'M3', 'M4', 'M5', 'M6'] }), labels: L(['id', 'given', 'measure']), chosen: { id: 'student' }, options: {}, engine: E });
  assert.equal(twice.ok, false); assert.equal(twice.reason, 'units_repeated'); assert.equal(twice.instead, 'average');
});
test('case 4, the plan says the cage is the unit but no cage column is labelled: refused (review spec 6); a median per cage is refused too', () => {
  const { Animal, ...rest } = ANIMALS; void Animal;
  const b = H.build({ cols: C(rest), labels: L(['given', 'measure']), chosen: { id: 'welch', factors: 'one', summary: 'mean' }, options: {} });
  assert.equal(b.reason, 'labels_and_choice_disagree'); assert.equal(b.detail.missing, 'holder');
  assert.equal(H.build({ cols: C(rest), labels: L(['given', 'measure']), chosen: { id: 'welch', summary: 'median' }, options: {} }).reason, 'unit_summary_not_in_engine');
});
test('case 6 (welch part): cage names "1" to "4" used again in the second diet are 8 cages, read within the diet, and the run says so', async () => {
  const again = larvae((diet, c) => String(c + 1));
  const b = H.build({ cols: again.cols, labels: L(NEST_ROLES, { together: true, reached: 'holder' }), chosen: W, options: {} });
  assert.deepEqual(b.notes, [{ code: 'holder_labels_read_within_groups' }]);
  assert.deepEqual([...new Set(b.input[0].holders)], ['1 (Leaf)', '2 (Leaf)', '3 (Leaf)', '4 (Leaf)']);
  assert.equal(b.unit.n, 8);
  const r = await engine(b), ref = await engine(H.build({ cols: NESTED.cols, labels: L(NEST_ROLES, { together: true, reached: 'holder' }), chosen: W, options: {} }));
  assert.equal(r.units.n, 8); assert.deepEqual(r.warnings, [AVERAGED]); assert.equal(r.test.p, ref.test.p);
});

const THREE = { Plant: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9'], Light: ['Dark', 'Dark', 'Dark', 'Dim', 'Dim', 'Dim', 'Bright', 'Bright', 'Bright'], 'Height (cm)': ['4.1', '3.8', '4.4', '6.0', '6.3', '5.6', '9.1', '8.7', '9.9'] };
test('case 7: three groups with a control named: welchanova, the control as its place in the plan\'s order', async () => {
  const b = H.build({ cols: C(THREE), labels: L(['id', 'given', 'measure']), chosen: { id: 'welchanova', factors: 'one' }, options: { order: ['Dim', 'Dark', 'Bright'], control: 'Dark' } });
  assert.equal(b.id, 'welchanova'); assert.deepEqual(b.options, { control: 1 });
  assert.deepEqual(b.input.map(g => [g.name, g.values, g.holders]), [['Dim', [6, 6.3, 5.6], ['p4', 'p5', 'p6']], ['Dark', [4.1, 3.8, 4.4], ['p1', 'p2', 'p3']], ['Bright', [9.1, 8.7, 9.9], ['p7', 'p8', 'p9']]]);
  const r = await engine(b);
  assert.equal(r.ok, true); assert.equal(r.effect.family.control, 1); assert.equal(r.effect.family.of, 'each_against_control'); assert.equal(r.units.n, 9);
  assert.equal(H.build({ cols: C(THREE), labels: L(['id', 'given', 'measure']), chosen: { id: 'welchanova' }, options: { control: 'Shade' } }).reason, 'control_not_a_group');
  assert.equal(H.build({ cols: C(THREE), labels: L(['id', 'given', 'measure']), chosen: { id: 'welchanova' }, options: { order: ['Dim', 'Dark'] } }).reason, 'order_not_the_groups');
});
test('case 8: "12,1" in a measure cell refuses values_not_numbers with its row; the cell text is carried as data, never as a number', () => {
  const cols = C({ ...ANIMALS, 'Weight (g)': ['20.1', '12,1', '19.8', '24.0', '<b>25</b>', '23.1'] });
  const b = H.build({ cols, labels: L(['id', 'given', 'measure']), chosen: W, options: {} });
  assert.deepEqual(b, { ok: false, reason: 'values_not_numbers', detail: { column: 'Weight (g)', value: '12,1' }, rows: [1] });
});
test('case 9: two blanks with the reason "died": left out, counted and listed; the counts go to the door that takes them', async () => {
  const cols = C({ ...ANIMALS, 'Weight (g)': ['20.1', '', '19.8', '24.0', '25.2', ''] });
  const labels = L(['id', 'given', { role: 'measure', blanks: [{ row: 1, why: 'died' }, { row: 5, why: 'died' }] }]);
  const b = H.build({ cols, labels, chosen: W, options: {} });
  assert.deepEqual(b.left, [{ why: 'died', count: 2, rows: [1, 5] }]);
  assert.deepEqual(b.input.map(g => g.values), [[20.1, 19.8], [24, 25.2]]);
  assert.deepEqual(b.options, { missing: { counts: [1, 1], reason: 'died' } });
  assert.deepEqual(b.unit, { level: 'one', column: 'Animal', n: 4, rows: 4 });
  const r = await engine(b);
  assert.equal(r.ok, true); assert.deepEqual(r.counts.missing, [1, 1]); assert.equal(r.sensitivity.id, 'worst_rank');
  /* a blank without a reason is missing, counted per group, never 0 */
  const plainBlank = H.build({ cols, labels: L(['id', 'given', 'measure']), chosen: W, options: {} });
  assert.deepEqual(plainBlank.left, [{ why: 'blank', count: 2, rows: [1, 5] }]);
  assert.deepEqual(plainBlank.missing, [{ name: 'Chow', count: 1 }, { name: 'Rich', count: 1 }]);
  assert.equal(plainBlank.options.missing, undefined);
  /* a row left out on purpose keeps its value out of the test */
  const out = H.build({ cols: C(ANIMALS), labels: L(['id', 'given', 'measure'], { left: [{ row: 0, why: 'left_out', text: 'spilt <i>' }] }), chosen: W, options: {} });
  assert.deepEqual(out.left, [{ why: 'left_out', count: 1, rows: [0] }]); assert.deepEqual(out.input[0].values, [21.4, 19.8]);
});
test('case 24: one group, one column, the fixed value 0: onesample with value', async () => {
  const cols = C({ 'Change (mm)': ['0.4', '1.1', '-0.2', '0.9', '0.6'] });
  const b = H.build({ cols, labels: L(['measure']), chosen: { id: 'onesample', factors: 'one' }, options: { value: 0 } });
  assert.deepEqual(b.input, { name: 'Change (mm)', values: [0.4, 1.1, -0.2, 0.9, 0.6] });
  assert.deepEqual(b.options, { value: 0 }); assert.deepEqual(b.unit, { level: 'one', column: null, n: 5, rows: 5 });
  const r = await engine(b);
  assert.equal(r.ok, true); assert.ok(Math.abs(r.effect.estimate - 0.56) < 1e-12);
  assert.equal(H.build({ cols, labels: L(['measure']), chosen: { id: 'onesample' }, options: {} }).reason, 'option_missing');
});
test('case 25: the choice compares two things and the labels name one: labels_and_choice_disagree, whatever the test', () => {
  for (const id of ['twoway', 'welch']) {
    const b = H.build({ cols: C(ANIMALS), labels: L(['id', 'given', 'measure']), chosen: { id, factors: 'two' }, options: {} });
    assert.deepEqual(b, { ok: false, reason: 'labels_and_choice_disagree', detail: { missing: 'column_to_compare', found: 1, needed: 2 }, rows: [] });
  }
  assert.equal(H.build({ cols: C(ANIMALS), labels: L(['id', 'given', 'measure']), chosen: { id: 'welch', factors: 'one', blocks: 1 }, options: {} }).detail.missing, 'column_to_allow_for');
  assert.equal(H.build({ cols: C(ANIMALS), labels: L(['none', 'given', 'measure']), chosen: { id: 'pairedt', factors: 'one' }, options: {} }).detail.missing, 'id');
});
test('a test the hand-over does not know and a choice with nothing to run are refused by code, never run as something else', () => {
  const at = chosen => H.build({ cols: C(ANIMALS), labels: L(['id', 'given', 'measure']), chosen, options: {} });
  assert.equal(at({ id: 'no_such_test' }).reason, 'test_not_in_handover');
  for (const c of [null, {}, { id: '' }, { id: 'welch', describe: true }, { id: 'welch', unsupported: 'words' }, { id: 'several' }, { id: 'welch', family: true }]) assert.equal(at(c).reason, 'nothing_to_run');
  /* a rate per unit is worked out since job dead-paths-3a (handover.js rateRun): without a date column it is refused by name; repeats at one go are not */
  assert.deepEqual([at({ id: 'welch', slope: true }).reason, at({ id: 'welch', slope: true }).detail], ['label_missing', 'date']);
  assert.deepEqual(at({ id: 'welch', reps: { n: 3, min: 2 } }).detail, { summary: 'rate' });
});
test('case 26: the sheet\'s old labels (Group, Animal code, Measurement) give the run of case 1, from the page\'s own sheet and through the result page\'s gather', async () => {
  const t = sheet(LONG), ctx = page(t);
  const direct = H.build({ cols: C(ANIMALS), labels: { cols: [{ holds: 'Animal code' }, { holds: 'Group' }, { holds: 'Measurement', unit: 'gram (g)' }], marks: {} }, chosen: W, options: {} });
  assert.deepEqual(direct, CASE1);
  const d = ctx.TallyResult.gather({ plan: { answers: { groups: ['Chow', 'Rich'], measure: 'weight' } } });
  const b = plain(ctx.TallyHandover.build({ cols: d.sheet.cols, labels: d.sheet.labels, chosen: W, options: { order: d.order, measure: d.measureCol } }));
  assert.deepEqual(b, CASE1);
  assert.equal(b.unit.rows, d.rows.filter(x => !x.mark && x.value !== '').length, 'the rows read are the rows the page shows');
  /* the old marks: left out on the measure, died on the id */
  const marked = H.build({ cols: C(ANIMALS), labels: H.fromSheet({ cols: [{ holds: 'Animal code' }, { holds: 'Group' }, { holds: 'Measurement' }], marks: { '1,2': { kind: 'out', text: 'spilt' }, '4,0': { kind: 'died', text: '' }, '0,2': { kind: 'note', text: 'n' } } }), chosen: W, options: {} });
  assert.deepEqual(marked.left, [{ why: 'left_out', count: 1, rows: [1] }, { why: 'died', count: 1, rows: [4] }]);
  assert.deepEqual(marked.input.map(g => g.values), [[20.1, 19.8], [24, 23.1]]);
});
test('several measure columns: the one named is read ("Weight (g)" before "Weight (mg)"), else the first; the group column is the one that holds the plan\'s groups', () => {
  const cols = C({ Site: ['n', 'n', 's', 's'], Diet: ['a', 'b', 'a', 'b'], 'Weight (mg)': ['1', '2', '3', '4'], 'Weight (g)': ['5', '6', '7', '8'] });
  const labels = L(['given', 'given', 'measure', 'measure']);
  assert.deepEqual(H.find({ cols, labels, options: {} }), { ok: true, wide: false, measures: [2, 3], measure: 2, group: 0, id: -1, holder: -1, above: -1 });
  assert.equal(H.find({ cols, labels, options: { measure: 'Weight (g)', order: ['a', 'b'] } }).measure, 3);
  assert.equal(H.find({ cols, labels, options: { measure: 'weight', order: ['a', 'b'] } }).group, 1);
  assert.equal(H.find({ cols, labels: L(['given', 'given', 'none', 'none']), options: {} }).reason, 'label_missing');
});

test('case 29: Male, Female and a Mixed column that repeats both: column_repeats_others, naming Mixed', () => {
  const lab = L(['measure', 'measure', 'measure'], { layout: 'wide', differs: 'kind', paired: false });
  const stacked = C({ Male: ['5.1', '6.2', '5.8'], Female: ['4.0', '4.4', '3.9'], Mixed: ['5.1', '6.2', '5.8', '4.0', '4.4', '3.9'] });
  assert.deepEqual(H.build({ cols: stacked, labels: lab, chosen: { id: 'welchanova' }, options: {} }), { ok: false, reason: 'column_repeats_others', detail: { column: 'Mixed' }, rows: [] });
  const beside = C({ Male: ['5.1', '6.2', '5.8', '', '', ''], Female: ['', '', '', '4.0', '4.4', '3.9'], Mixed: ['5.1', '6.2', '5.8', '4.0', '4.4', '3.9'] });
  assert.equal(H.build({ cols: beside, labels: lab, chosen: { id: 'welchanova' }, options: {} }).detail.column, 'Mixed');
  const fine = C({ Male: ['5.1', '6.2', '5.8'], Female: ['4.0', '4.4', '3.9'], Young: ['2.0', '2.4', '1.9'] });
  assert.equal(H.build({ cols: fine, labels: lab, chosen: { id: 'welchanova' }, options: {} }).ok, true);
});
test('case 30: two columns named "Weight" (after trimming and inner spaces): duplicate_column_names', () => {
  const cols = [{ name: 'Diet', cells: ['a', 'b'] }, { name: 'Body  weight', cells: ['1', '2'] }, { name: ' Body weight ', cells: ['3', '4'] }];
  assert.deepEqual(H.build({ cols, labels: L(['given', 'measure', 'measure']), chosen: W, options: {} }), { ok: false, reason: 'duplicate_column_names', detail: { name: 'Body weight', columns: [1, 2] }, rows: [] });
});
test('case 31: "Male" and "male " refuse, naming both; with the capitals fixed, the row without a group is left out and counted', () => {
  const data = { Fish: ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7'], Sex: ['Male', 'male ', 'Male', 'Female', 'Female', 'Female', ''], 'Length (mm)': ['31', '33', '30', '36', '38', '35', '34'] };
  const lab = L(['id', 'kind', 'measure']);
  assert.deepEqual(H.build({ cols: C(data), labels: lab, chosen: W, options: {} }), { ok: false, reason: 'names_differ_only_in_case', detail: { what: 'group', names: ['Male', 'male'] }, rows: [] });
  const b = H.build({ cols: C({ ...data, Sex: ['Male', 'Male ', ' Male', 'Female', 'Female', 'Female', ''] }), labels: lab, chosen: W, options: {} });
  assert.deepEqual(b.input.map(g => [g.name, g.values]), [['Male', [31, 33, 30]], ['Female', [36, 38, 35]]]);
  assert.deepEqual(b.left, [{ why: 'no_group', count: 1, rows: [6] }]);
  assert.equal(b.unit.n, 6);
  /* one name typed two ways in Unicode (composed and decomposed), or with two inner spaces, is one group */
  const nfc = H.build({ cols: C({ ...data, Sex: ['Café', 'Café', 'Café', 'Bar  one', 'Bar one', ' Bar one', ''] }), labels: lab, chosen: W, options: {} });
  assert.deepEqual(nfc.input.map(g => [g.name, g.values.length]), [['Café', 3], ['Bar one', 3]]);
  /* a value beside a blank id is left out and counted too; ids that differ only in capitals refuse */
  const noId = H.build({ cols: C({ ...data, Fish: ['f1', 'f2', '', 'f4', 'f5', 'f6', 'f7'], Sex: ['Male', 'Male', 'Male', 'Female', 'Female', 'Female', 'Female'] }), labels: lab, chosen: W, options: {} });
  assert.deepEqual(noId.left, [{ why: 'no_id', count: 1, rows: [2] }]); assert.deepEqual(noId.input[0].holders, ['f1', 'f2']);
  assert.equal(H.build({ cols: C({ ...data, Fish: ['f1', 'F1', 'f3', 'f4', 'f5', 'f6', 'f7'], Sex: ['Male', 'Male', 'Male', 'Female', 'Female', 'Female', 'Female'] }), labels: lab, chosen: W, options: {} }).detail.what, 'id');
});
test('case 32: compared columns in mg and in g: units_differ naming both, nothing converted', () => {
  const cols = C({ Before: ['510', '480', '530'], After: ['0.61', '0.55', '0.60'] });
  const lab = { sheet: { layout: 'wide', differs: 'given', paired: false }, cols: [{ role: 'measure', unit: 'mg' }, { role: 'measure', unit: 'g' }] };
  assert.deepEqual(H.build({ cols, labels: lab, chosen: W, options: {} }), { ok: false, reason: 'units_differ', detail: { columns: ['Before', 'After'], units: ['mg', 'g'] }, rows: [] });
  lab.cols[1].unit = ' mg';
  assert.equal(H.build({ cols, labels: lab, chosen: W, options: {} }).ok, true);
});
test('rules: the run never holds markup of its own, never throws on bad input, and the row order of the sheet does not change n', () => {
  for (const bad of [undefined, null, {}, { cols: 'x' }, { cols: [null] }, { cols: [{ name: 'a' }] }]) assert.equal(H.build(bad).ok, false);
  const idx = [5, 2, 0, 3, 1, 4], shuffled = C(Object.fromEntries(Object.entries(ANIMALS).map(([k, v]) => [k, idx.map(i => v[i])])));
  const b = H.build({ cols: shuffled, labels: L(['id', 'given', 'measure']), chosen: W, options: { order: ['Chow', 'Rich'] } });
  assert.deepEqual(b.unit, CASE1.unit);
  assert.deepEqual(b.input.map(g => g.values.slice().sort()), CASE1.input.map(g => g.values.slice().sort()));
  assert.equal(/TallyHandover|document|innerHTML|eval\(|\btr\(/.test(src('handover.js').replace(/^\s*\/\/.*$/gm, '').replace('root.TallyHandover = api', '')), false, 'handover.js reads no page, builds no markup, words nothing');
});

/* ---------------- B3: paired, repeated, in turn ---------------- */
test('case 10: before and after side by side, a row is one animal; one blank after: pairedt aligned, that animal left out and counted', async () => {
  const cols = C({ Rat: ['r1', 'r2', 'r3', 'r4', 'r5'], Before: ['310', '295', '322', '301', '288'], After: ['325', '', '330', '319', '297'] });
  const b = H.build({ cols, labels: L(['id', { role: 'measure', unit: 'g' }, { role: 'measure', unit: 'g' }], { layout: 'wide', differs: 'when', paired: true }), chosen: { id: 'pairedt', factors: 'one' }, options: {} });
  assert.deepEqual(b.input, [{ name: 'Before', values: [310, 322, 301, 288] }, { name: 'After', values: [325, 330, 319, 297] }]);
  assert.deepEqual(b.left, [{ why: 'incomplete', count: 1, rows: [1] }]);
  assert.deepEqual(b.unit, { level: 'one', column: 'Rat', n: 4, rows: 8, leftMissing: 1 });
  const r = await engine(b);
  assert.equal(r.ok, true); assert.equal(r.test.df, 3);
  assert.ok(Math.abs(r.effect.estimate - (15 + 8 + 18 + 9) / 4) < 1e-9);
});
/* 6 fish x 3 dates x 2 readings each time; the (f * 7) % 5 term keeps the change between dates from following one line
   over the fish (without it the covariance of the dates is singular and rmanova refuses as covariance_singular, as R) */
function fish(idOf = f => `f${f + 1}`, groups = null) {
  const o = { Fish: [], ...(groups ? { Tank: [] } : {}), Date: [], 'Length (mm)': [] }, means = {};
  const dates = ['2026-03-15', '2026-03-01', '2026-03-08'];   // typed out of order on purpose
  for (let f = 0; f < (groups ? 8 : 6); f++) for (const [d, date] of dates.entries()) for (let k = 0; k < 2; k++) {
    const v = 20 + f * 1.5 + [6, 0, 3.5][d] + (f % 3) * [0.4, 0, 0.9][d] + ((f * 7) % 5) * [0, 0.3, 0][d] + k * 0.2;
    o.Fish.push(idOf(f)); if (groups) o.Tank.push(groups[f < 4 ? 0 : 1]); o.Date.push(date); o['Length (mm)'].push(String(v));
    ((means[date] = means[date] || [])[f] = (means[date][f] || 0) + v / 2);
  }
  return { cols: C(o), means };
}
test('case 11: 6 fish x 3 dates x 2 readings: rmanova on the engine\'s means by fish and date, the dates in order; n = 6 fish, never 36', async () => {
  const F = fish(), arg = { cols: F.cols, labels: L(['id', 'date', 'measure'], { readings: 'several', times: 3 }), chosen: { id: 'rmanova', factors: 'one' }, options: {}, engine: E };
  const b = H.build(arg);
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.deepEqual(b.input.map(g => g.name), ['2026-03-01', '2026-03-08', '2026-03-15']);
  b.input.forEach(g => g.values.forEach((v, i) => assert.ok(Math.abs(v - F.means[g.name][i]) < 1e-9)));
  assert.deepEqual(b.unit, { level: 'one', column: 'Fish', n: 6, rows: 36, averaged: true }); assert.deepEqual(b.warnings, [AVERAGED]);
  const r = await engine(b);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300)); assert.ok(Math.abs(r.test.df[1] / r.test.df[0] - 5) < 1e-6, 'error df = (6 fish - 1) x effect df');
  /* without the label that says a fish was read more than once, the engine's refusal is handed on */
  const no = H.build({ ...arg, labels: L(['id', 'date', 'measure']) });
  assert.equal(no.reason, 'units_repeated'); assert.equal(no.units, 18); assert.equal(no.rows, 36);
  assert.deepEqual(H.build({ ...arg, labels: L(['id', 'date', 'measure'], { readings: 'several', times: 4 }) }).detail, { said: 4, found: 3 });
  assert.equal(H.build({ ...arg, engine: undefined }).reason, 'engine_needed');
});
test('case 6 (rmanova part): fish "1" to "4" in each of two tanks are 8 fish, read within the tank; the run says so', async () => {
  const F = fish(f => String((f % 4) + 1), ['North', 'South']);
  const b = H.build({ cols: F.cols, labels: L(['id', 'given', 'date', 'measure'], { readings: 'several' }), chosen: { id: 'rmanova', factors: 'one' }, options: {}, engine: E });
  assert.equal(b.unit.n, 8); assert.equal(b.input[0].values.length, 8);
  assert.deepEqual(b.notes, [{ code: 'holder_labels_read_within_groups' }]);
  assert.equal((await engine(b)).ok, true);
});
const TURN = { Dog: ['d1', 'd1', 'd2', 'd2', 'd3', 'd3', 'd4', 'd4', 'd5', 'd5', 'd6', 'd6'],
  Feed: ['Dry', 'Wet', 'Wet', 'Dry', 'Dry', 'Wet', 'Wet', 'Dry', 'Dry', 'Wet', 'Wet', 'Dry'],
  Day: ['2026-04-01', '2026-04-15', '2026-04-01', '2026-04-15', '2026-04-02', '2026-04-16', '2026-04-02', '2026-04-16', '2026-04-03', '2026-04-17', '2026-04-03', '2026-04-17'],
  'Intake (g)': ['410', '455', '470', '402', '388', '431', '449', '395', '420', '452', '461', '417'] };
test('case 12: each dog had both feeds in turn; the dates say which came first: xover with first', async () => {
  const b = H.build({ cols: C(TURN), labels: L(['id', 'given', 'date', 'measure']), chosen: { id: 'xover', factors: 'one', inTurn: true }, options: {} });
  assert.deepEqual(b.input, [{ name: 'Dry', values: [410, 402, 388, 395, 420, 417] }, { name: 'Wet', values: [455, 470, 431, 449, 452, 461] }]);
  assert.deepEqual(b.options, { first: [0, 1, 0, 1, 0, 1] });
  assert.deepEqual(b.unit, { level: 'one', column: 'Dog', n: 6, rows: 12 });
  const r = await engine(b);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  /* the plan's order turns the lists and `first` together; a dog without a date is left out */
  const turned = H.build({ cols: C(TURN), labels: L(['id', 'given', 'date', 'measure']), chosen: { id: 'xover' }, options: { order: ['Wet', 'Dry'] } });
  assert.deepEqual(turned.options, { first: [1, 0, 1, 0, 1, 0] }); assert.deepEqual(turned.input[0].name, 'Wet');
  const noDay = H.build({ cols: C({ ...TURN, Day: ['', ...TURN.Day.slice(1)] }), labels: L(['id', 'given', 'date', 'measure']), chosen: { id: 'xover' }, options: {} });
  assert.deepEqual(noDay.left, [{ why: 'no_date', count: 2, rows: [0, 1] }]); assert.equal(noDay.unit.n, 5);
  assert.deepEqual(H.build({ cols: C(TURN), labels: L(['id', 'given', 'none', 'measure']), chosen: { id: 'xover' }, options: {} }).detail, 'date');
});
test('paired yes or no (mcnemar): 1 and 0, "maybe" refuses naming the value, and two answers for one animal under one condition are never made a share', async () => {
  const cols = C({ Cat: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8'], Morning: ['yes', 'no', 'yes', 'yes', 'no', 'Yes', 'no', 'yes'], Evening: ['no', 'no', 'yes', 'no', 'no', 'no', 'yes', 'no'] });
  const lab = L(['id', 'measure', 'measure'], { layout: 'wide', differs: 'when', paired: true });
  const b = H.build({ cols, labels: lab, chosen: { id: 'mcnemar' }, options: {} });
  assert.deepEqual(b.input, [{ name: 'Morning', values: [1, 0, 1, 1, 0, 1, 0, 1] }, { name: 'Evening', values: [0, 0, 1, 0, 0, 0, 1, 0] }]);
  assert.equal((await engine(b)).ok, true);
  cols[1].cells[1] = 'maybe';
  assert.deepEqual(H.build({ cols, labels: lab, chosen: { id: 'mcnemar' }, options: {} }), { ok: false, reason: 'values_not_yes_or_no', detail: { column: 'Morning', value: 'maybe' }, rows: [1] });
  const long = C({ Cat: ['c1', 'c1', 'c1', 'c2', 'c2'], When: ['am', 'am', 'pm', 'am', 'pm'], Ate: ['yes', 'no', 'yes', 'no', 'no'] });
  assert.deepEqual(H.build({ cols: long, labels: L(['id', 'given', 'measure'], { readings: 'several' }), chosen: { id: 'mcnemar' }, options: {}, engine: E }).instead, 'clustered');
});
test('three conditions in turn (crossover3): the order of each one\'s conditions from its dates', async () => {
  const seqs = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [1, 0, 2], [2, 1, 0]], names = ['Low', 'Mid', 'High'], o = { Pig: [], Dose: [], Week: [], 'Gain (kg)': [] };
  seqs.forEach((q, p) => q.forEach((c, period) => { o.Pig.push(`p${p + 1}`); o.Dose.push(names[c]); o.Week.push(String(period + 1)); o['Gain (kg)'].push(String(5 + c * 0.8 + p * 0.3 + period * 0.1 + ((p * 3 + c) % 4) * 0.05)); }));
  const b = H.build({ cols: C(o), labels: L(['id', 'given', 'date', 'measure']), chosen: { id: 'crossover3', inTurn: true }, options: { order: names } });
  assert.deepEqual(b.options.order, seqs); assert.equal(b.unit.n, 6);
  const r = await engine(b); assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
});
test('times with each one given every condition in turn (crossovertime): one row per one and period; no event label refuses; a blank time refuses', async () => {
  const o = { Fly: [], Food: [], Day: [], 'Hours': [], Fell: [] };
  for (let f = 0; f < 12; f++) for (let p = 0; p < 2; p++) { const c = (f + p) % 2; o.Fly.push(`f${f + 1}`); o.Food.push(c ? 'Sugar' : 'Yeast'); o.Day.push(p ? '2026-05-08' : '2026-05-01'); o.Hours.push(String(10 + ((f * 7 + c * 3 + p * 5) % 11) + c * 2)); o.Fell.push((f + p) % 5 === 0 ? 'no' : 'yes'); }
  const roles = ['id', 'given', 'date', { role: 'measure', sort: 'time' }, 'event'];
  const b = H.build({ cols: C(o), labels: L(roles), chosen: { id: 'crossovertime', inTurn: true }, options: { order: ['Yeast', 'Sugar'] } });
  assert.deepEqual(Object.keys(b.input), ['time', 'event', 'condition', 'period', 'subject']);
  assert.deepEqual(b.input.period.slice(0, 4), [1, 2, 1, 2]); assert.deepEqual(b.input.event.slice(0, 3), [0, 1, 1]);
  assert.deepEqual(b.options, { order: ['Yeast', 'Sugar'] }); assert.deepEqual(b.unit, { level: 'one', column: 'Fly', n: 12, rows: 24 });
  const r = await engine(b); assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  assert.deepEqual(H.build({ cols: C(o), labels: L(['id', 'given', 'date', 'measure', 'none']), chosen: { id: 'crossovertime' }, options: {} }).detail, 'event');
  o.Hours[3] = '';
  assert.deepEqual(H.build({ cols: C(o), labels: L(roles), chosen: { id: 'crossovertime' }, options: {} }), { ok: false, reason: 'blank_time', detail: { column: 'Hours' }, rows: [3] });
});
test('case 4, the extra checks with the engine\'s unit means: the permutation test, the power and the group means run on the 8 cage means', async () => {
  const b = H.build({ cols: NESTED.cols, labels: L(NEST_ROLES, { together: true, reached: 'holder' }), chosen: W, options: {} });
  const r = await Adapter.run(Object.create(A, { unitRows: { value: unitRows } }), b);
  assert.equal(r.robustness[1].test, 'permutation'); assert.equal(r.robustness[1].result.ok, true);
  assert.deepEqual(r.means.map(m => m.result.counts ? m.result.counts.total : m.result.n), [4, 4]);
  const ref = await A.onesample({ name: 'Leaf', values: NESTED.means.Leaf }, { value: 0 });
  assert.ok(Math.abs(r.means[0].result.effect.estimate - ref.effect.estimate) < 1e-9);
  assert.deepEqual(r.means[0].result.effect.ci.map(x => +x.toFixed(9)), ref.effect.ci.map(x => +x.toFixed(9)));
});

/* ---------------- B4: two and three factors ---------------- */
/* seedlings in trays. Each tray has one level of everything in `design(t)`; `per` seedlings a tray */
function trays(n, per, design, value, count = false) {
  const o = { Seedling: [], Tray: [], Feed: [], Light: [], Soil: [], Y: [] }, means = [];
  for (let t = 0; t < n; t++) { let sum = 0;
    for (let i = 0; i < per; i++) { const d = design(t, i), v = value(d, t, i); sum += v;
      o.Seedling.push(`s${t + 1}-${i + 1}`); o.Tray.push(d.tray === undefined ? `T${t + 1}` : d.tray); o.Feed.push(d.feed); o.Light.push(d.light); o.Soil.push(d.soil); o.Y.push(String(count ? Math.round(v) : v)); }
    means.push(sum / per); }
  return { cols: C(o), means };
}
const lv = (t, k) => ['a', 'b'][(t >> k) & 1];
const val = (d, t, i) => 30 + (d.feed === 'b' ? 5 : 0) + (d.light === 'b' ? 2 : 0) + (d.soil === 'b' ? -1.5 : 0) + (d.feed === 'b' && d.light === 'b' ? 1.2 : 0) + ((t * 5 + i * 3) % 7) * 0.4;
const TRAY = ['id', 'holder', 'given', 'kind', 'kind', 'measure'], WHOLE = { together: true, reached: 'holder' };
const two = t => ({ feed: lv(t, 0), light: lv(t, 1), soil: 'a' });
test('case 13: feed x light (both compared), trays as the unit: twoway columns with holder and duplicates average; n = trays', async () => {
  const T = trays(12, 3, two, val), cols = T.cols.filter(c => c.name !== 'Soil');
  const b = H.build({ cols, labels: L(['id', 'holder', 'given', 'kind', 'measure'], WHOLE), chosen: { id: 'twoway', factors: 'two', f2: 'second' }, options: {} });
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.deepEqual(Object.keys(b.input), ['response', 'factor', 'by', 'holder']);
  assert.deepEqual(b.options, { response: 'response', factor: 'factor', by: 'by', control: 'a', duplicates: 'average' });
  assert.deepEqual([b.input.response.length, b.input.factor.slice(0, 6), b.input.by.slice(0, 7), b.input.holder.slice(0, 4)], [36, ['a', 'a', 'a', 'b', 'b', 'b'], ['a', 'a', 'a', 'a', 'a', 'a', 'b'], ['T1', 'T1', 'T1', 'T2']]);
  assert.deepEqual(b.unit, { level: 'holder', column: 'Tray', n: 12, rows: 36, averaged: true });
  const r = await engine(b);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300)); assert.deepEqual(r.units, { stated: true, n: 12, rows: 36, averaged: true }); assert.ok(r.warnings.includes(AVERAGED));
});
test('case 6 (twoway and threeway parts): tray names "1" to "6" used again under the second feed are 12 trays; twoway never refuses a holder at two levels for a reused name', async () => {
  const T = trays(12, 3, t => ({ feed: t < 6 ? 'a' : 'b', light: ['a', 'b'][t % 2], soil: ['a', 'b'][(t % 6) < 3 ? 0 : 1], tray: String((t % 6) + 1) }), val);
  const b = H.build({ cols: T.cols.filter(c => c.name !== 'Soil'), labels: L(['id', 'holder', 'given', 'kind', 'measure'], WHOLE), chosen: { id: 'twoway', factors: 'two' }, options: {} });
  assert.deepEqual(b.notes, [{ code: 'holder_labels_read_within_groups' }]); assert.equal(b.unit.n, 12);
  assert.deepEqual([...new Set(b.input.holder)].slice(0, 2), ['1 (a)', '2 (a)']);
  const r = await engine(b); assert.equal(r.ok, true, r.reason); assert.equal(r.units.n, 12);
  const c = H.build({ cols: T.cols, labels: L(TRAY, WHOLE), chosen: { id: 'threeway', factors: 'two' }, options: {}, engine: E });
  assert.equal(c.ok, true, JSON.stringify(c)); assert.equal(c.unit.n, 12); assert.equal(c.input.response.length, 12);
  assert.deepEqual(c.notes, [{ code: 'holder_labels_read_within_groups' }]);
});
test('case 14: feed with a start day to allow for (not a full repeat): additive with the start day as a block; a start day that holds one feed refuses', async () => {
  const o = { Hen: [], Feed: [], Start: [], 'Eggs per week': [] };
  for (let h = 0; h < 18; h++) { o.Hen.push(`h${h + 1}`); o.Feed.push(['Corn', 'Mix'][h % 2]); o.Start.push(['Mon', 'Wed', 'Fri'][h % 3]); o['Eggs per week'].push(String(4 + (h % 2) * 0.8 + (h % 3) * 0.5 + ((h * 7) % 5) * 0.1)); }
  const lab = L(['id', 'given', 'start', 'measure']);
  const b = H.build({ cols: C(o), labels: lab, chosen: { id: 'additive', factors: 'one', blocks: 1, blockRoles: [{ col: 'day', role: 'block' }] }, options: {} });
  assert.deepEqual(Object.keys(b.input), ['y', 'group', 'block1']);
  assert.deepEqual(b.options, { response: 'y', group: 'group', blocks: ['block1'] });
  assert.deepEqual(b.input.block1.slice(0, 4), ['Mon', 'Wed', 'Fri', 'Mon']); assert.equal(b.unit.n, 18);
  const r = await engine(b); assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  const tw = H.build({ cols: C(o), labels: L(['id', 'given', { role: 'kind' }, 'measure']), chosen: { id: 'twoway', factors: 'two' }, options: {} });
  assert.equal(tw.ok, true);
  const one = H.build({ cols: C({ ...o, Start: o.Feed.map(f => (f === 'Corn' ? 'Mon' : 'Wed')) }), labels: lab, chosen: { id: 'additive', blocks: 1 }, options: {} });
  assert.deepEqual(one, { ok: false, reason: 'start_day_holds_one_group', detail: { column: 'Start' }, rows: [] });
});
const three = t => ({ feed: lv(t, 0), light: lv(t, 1), soil: lv(t, 2) });
test('case 15: three things varied, several seedlings to a tray, the feed given to the whole tray: threeway on the engine\'s tray means; n = trays', async () => {
  const T = trays(16, 4, three, val);
  const b = H.build({ cols: T.cols, labels: L(TRAY, WHOLE), chosen: { id: 'threeway', factors: 'two' }, options: {}, engine: E });
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.deepEqual(Object.keys(b.input), ['response', 'factor', 'B', 'C']);
  assert.deepEqual(b.options, { response: 'response', factor: 'factor', by: ['B', 'C'], control: 'a' });
  b.input.response.forEach((v, i) => assert.ok(Math.abs(v - T.means[i]) < 1e-9));
  assert.deepEqual([b.input.factor.slice(0, 4), b.input.B.slice(0, 4), b.input.C.slice(0, 5)], [['a', 'b', 'a', 'b'], ['a', 'a', 'b', 'b'], ['a', 'a', 'a', 'a', 'b']]);
  assert.deepEqual(b.unit, { level: 'holder', column: 'Tray', n: 16, rows: 64, averaged: true }); assert.deepEqual(b.warnings, [AVERAGED]);
  const r = await engine(b); assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  assert.equal(H.build({ cols: T.cols, labels: L(TRAY, WHOLE), chosen: { id: 'threeway' }, options: {} }).reason, 'engine_needed');
});
test('case 15a: the two kinds vary inside a tray: refused, the tray spans several levels, with the method that fits; never each seedling as the unit', () => {
  const T = trays(8, 4, (t, i) => ({ feed: lv(t, 0), light: ['a', 'b'][i % 2], soil: ['a', 'b'][(i >> 1) % 2] }), val);
  const b = H.build({ cols: T.cols, labels: L(TRAY, WHOLE), chosen: { id: 'threeway' }, options: {}, engine: E });
  assert.equal(b.ok, false); assert.equal(b.reason, 'holder_spans_several_levels'); assert.equal(b.instead, 'split_plot_model'); assert.deepEqual(b.detail, { column: 'Light' });
});
test('case 15b: a tray holds several feeds, each seedling given its own: threeway on each seedling with the tray as block; n = seedlings; the run notes the trays are not modelled as they should be', async () => {
  const T = trays(8, 8, (t, i) => ({ feed: lv(i, 0), light: lv(i, 1), soil: lv(i, 2) }), (d, t, i) => val(d, t, i) + t * 0.7);
  const b = H.build({ cols: T.cols, labels: L(TRAY, { together: true, reached: 'each' }), chosen: { id: 'threeway' }, options: {}, engine: E });
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.deepEqual(Object.keys(b.input), ['response', 'factor', 'B', 'C', 'block']); assert.equal(b.options.block, 'block');
  assert.deepEqual(b.input.block.slice(7, 9), ['T1', 'T2']);
  assert.deepEqual(b.unit, { level: 'one', column: 'Seedling', n: 64, rows: 64 });
  assert.deepEqual(b.notes, [{ code: 'holders_shared_not_modelled' }]); assert.deepEqual(b.warnings, []);
  const r = await engine(b); assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
});
test('case 16: as 15 with counts: nbthreeway with the tray as holder; the engine refuses the repeated trays and names what fits, passed through', async () => {
  const T = trays(16, 4, three, (d, t, i) => 3 + (d.feed === 'b' ? 4 : 0) + (d.light === 'b' ? 2 : 0) + ((t + i) % 3), true);
  const b = H.build({ cols: T.cols, labels: L(['id', 'holder', 'given', 'kind', 'kind', { role: 'measure', sort: 'count' }], WHOLE), chosen: { id: 'nbthreeway' }, options: {} });
  assert.deepEqual(Object.keys(b.input), ['response', 'factor', 'B', 'C', 'holder']);
  assert.deepEqual(b.options, { response: 'response', factor: 'factor', by: ['B', 'C'], control: 'a' });
  assert.equal(b.input.holder.length, 64); assert.deepEqual(b.unit, { level: 'holder', column: 'Tray', n: 16, rows: 64 });
  const r = await engine(b);
  assert.equal(r.ok, false); assert.equal(r.reason, 'units_repeated'); assert.equal(r.instead, 'gee');
  /* one count per tray runs, with the trays stated */
  const T1 = trays(16, 1, three, (d, t) => 3 + (d.feed === 'b' ? 4 : 0) + (d.light === 'b' ? 2 : 0) + (t % 3) + ((t * 5) % 4), true);
  const r1 = await engine(H.build({ cols: T1.cols, labels: L(TRAY, WHOLE), chosen: { id: 'nbthreeway' }, options: {} }));
  assert.equal(r1.ok, true, JSON.stringify(r1).slice(0, 300)); assert.equal(r1.units.n, 16);
});
test('two questions with a value measured before (twoway with a start value) is ancova2; scores with several seedlings a tray refuse; a count door is not given tray means', async () => {
  const T = trays(12, 1, two, val), cols = T.cols.filter(c => c.name !== 'Soil').concat([{ name: 'Before', cells: T.cols[5].cells.map((v, i) => String(Number(v) - 3 + (i % 4) * 0.3)) }]);
  const lab = L(['id', 'holder', 'given', 'kind', 'measure', 'covariate'], WHOLE);
  const b = H.build({ cols, labels: lab, chosen: { id: 'twoway', factors: 'two', start: true }, options: {} });
  assert.equal(b.id, 'ancova2'); assert.deepEqual(Object.keys(b.input), ['y', 'group', 'by', 'x']);
  assert.deepEqual(b.options, { response: 'y', group: 'group', by: 'by', covariate: 'x', control: 'a' });
  const r = await engine(b); assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  assert.equal(H.build({ cols: cols.slice(0, 5), labels: L(['id', 'holder', 'given', 'kind', 'measure'], WHOLE), chosen: { id: 'twoway', start: true }, options: {} }).detail.missing, 'covariate');
  const many = trays(12, 3, two, (d, t, i) => 1 + ((t + i) % 4), true).cols.filter(c => c.name !== 'Soil');
  for (const id of ['ordinal2', 'nbtwoway']) assert.equal(H.build({ cols: many, labels: L(['id', 'holder', 'given', 'kind', 'measure'], WHOLE), chosen: { id }, options: {}, engine: E }).reason, 'unit_summary_not_in_engine');
});

/* ---------------- B5: counts and tables, survival ---------------- */
const HATCH = { Egg: [], Clutch: [], Warmth: [], Day: [], Hatched: [] };
for (let i = 0; i < 24; i++) { HATCH.Egg.push(`e${i + 1}`); HATCH.Clutch.push(`c${(i % 2) * 3 + ((i >> 1) % 3) + 1}`); HATCH.Warmth.push(['Cool', 'Warm'][i % 2]); HATCH.Day.push(['d1', 'd2'][(i >> 1) % 2]); HATCH.Hatched.push((i % 2 ? i % 7 !== 0 : i % 3 === 0) ? 'yes' : 'no'); }
const HROLES = ['id', 'none', 'given', 'none', { role: 'measure', sort: 'yesno' }];
test('case 17: yes or no by group: fisher takes 1 and 0; one cell "maybe" refuses naming it, never read as no; a blank is missing, never no', async () => {
  const b = H.build({ cols: C(HATCH), labels: L(HROLES), chosen: { id: 'fisher' }, options: {} });
  assert.deepEqual(b.input.map(g => [g.name, g.values.length, g.values.every(v => v === 0 || v === 1)]), [['Cool', 12, true], ['Warm', 12, true]]);
  assert.deepEqual(b.input[0].values.slice(0, 4), [1, 0, 0, 1]); assert.deepEqual(b.unit, { level: 'one', column: 'Egg', n: 24, rows: 24 });
  const r = await engine(b); assert.equal(r.ok, true); assert.deepEqual(r.counts.byGroup, [12, 12]);
  const maybe = C({ ...HATCH, Hatched: ['maybe', ...HATCH.Hatched.slice(1)] });
  assert.deepEqual(H.build({ cols: maybe, labels: L(HROLES), chosen: { id: 'fisher' }, options: {} }), { ok: false, reason: 'values_not_yes_or_no', detail: { column: 'Hatched', value: 'maybe' }, rows: [0] });
  const gap = H.build({ cols: C({ ...HATCH, Hatched: ['', ...HATCH.Hatched.slice(1)] }), labels: L(HROLES), chosen: { id: 'fisher' }, options: {} });
  assert.deepEqual(gap.left, [{ why: 'blank', count: 1, rows: [0] }]); assert.deepEqual(gap.input.map(g => [g.name, g.values.length]), [['Warm', 12], ['Cool', 11]]);
});
test('case 17a: yes or no for eggs in clutches, the warmth given to the whole clutch, fisher chosen: refused with the door that reads the clutch; never a share per clutch', async () => {
  const lab = L(['id', 'holder', 'given', 'none', { role: 'measure', sort: 'yesno' }], { together: true, reached: 'holder' });
  assert.deepEqual(H.build({ cols: C(HATCH), labels: lab, chosen: { id: 'fisher' }, options: {}, engine: E }), { ok: false, reason: 'unit_summary_not_in_engine', detail: { outcome: 'binary' }, rows: [], instead: 'clustered' });
  assert.deepEqual(H.build({ cols: C(HATCH), labels: lab, chosen: { id: 'chisq' }, options: {}, engine: E }).instead, 'clustered');
  const cat = L(['id', 'holder', 'given', 'none', { role: 'measure', sort: 'category' }], { together: true, reached: 'holder' });
  assert.deepEqual(H.build({ cols: C(HATCH), labels: cat, chosen: { id: 'chisq' }, options: {}, engine: E }).instead, 'clusteredcat');
  /* the door that reads the clutch takes one row per egg */
  const b = H.build({ cols: C(HATCH), labels: cat, chosen: { id: 'clusteredcat', cluster: true }, options: {} });
  assert.deepEqual(Object.keys(b.input), ['group', 'holder', 'outcome']); assert.deepEqual(b.unit, { level: 'holder', column: 'Clutch', n: 6, rows: 24 });
  assert.equal((await engine(b)).counts.holders, 6);
});
test('case 18: yes or no by group within start days: cmh, one stratum per start day', async () => {
  const b = H.build({ cols: C(HATCH), labels: L(['id', 'none', 'given', 'start', { role: 'measure', sort: 'yesno' }]), chosen: { id: 'cmh', blocks: 1 }, options: {} });
  assert.equal(b.input.length, 2);
  assert.deepEqual(b.input.map(s => s.groups.map(g => [g.name, g.values.length])), [[['Cool', 6], ['Warm', 6]], [['Cool', 6], ['Warm', 6]]]);
  const r = await engine(b); assert.equal(r.ok, true, r.reason); assert.equal(r.counts.strata, 2);
  assert.deepEqual(H.build({ cols: C(HATCH), labels: L(HROLES), chosen: { id: 'cmh' }, options: {} }).detail, 'start_or_source');
});
test('one column of yes or no against a fixed share (binomial), and counts of categories (chisqgof)', async () => {
  const cols = C({ Seed: HATCH.Egg, Sprouted: HATCH.Hatched });
  const b = H.build({ cols, labels: L(['id', 'measure']), chosen: { id: 'binomial' }, options: { value: 0.5 } });
  assert.deepEqual(b.input, { successes: HATCH.Hatched.filter(v => v === 'yes').length, trials: 24 }); assert.deepEqual(b.options, { p0: 0.5 });
  assert.equal((await engine(b)).ok, true);
  const col = C({ Pea: HATCH.Egg, Colour: HATCH.Egg.map((_, i) => ['green', 'yellow', 'green', 'mottled'][i % 4]) });
  const g = H.build({ cols: col, labels: L(['id', { role: 'measure', sort: 'category', order: ['yellow', 'green', 'mottled'] }]), chosen: { id: 'chisqgof' }, options: { expected: [1, 2, 1] } });
  assert.deepEqual(g.input, { counts: [6, 12, 6] }); assert.deepEqual(g.options, { expected: [1, 2, 1] });
  assert.equal((await engine(g)).ok, true);
  assert.equal(H.build({ cols: col, labels: L(['id', 'measure']), chosen: { id: 'chisqgof' }, options: {} }).reason, 'option_missing');
});
const SURV = { Fly: [], Vial: [], Food: [], Days: [], Died: [] };
for (let i = 0; i < 40; i++) { SURV.Fly.push(`f${i + 1}`); SURV.Vial.push(`v${(i % 2) * 5 + ((i >> 1) % 5) + 1}`); SURV.Food.push(['Plain', 'Rich'][i % 2]); SURV.Days.push(String(20 + ((i * 7) % 13) + (i % 2) * 6)); SURV.Died.push(i % 9 === 0 ? 'no' : 'yes'); }
const SROLES = ['id', 'holder', 'given', { role: 'measure', sort: 'time' }, 'event'];
test('case 19: time, event, group and vial: kaplanmeier with the vial as cluster; a blank time refuses, never censoring', async () => {
  const b = H.build({ cols: C(SURV), labels: L(SROLES, { together: true, reached: 'holder' }), chosen: { id: 'kaplanmeier', cluster: true }, options: {} });
  assert.deepEqual(Object.keys(b.input), ['time', 'event', 'group', 'cluster']);
  assert.deepEqual([b.input.time.slice(0, 3), b.input.event.slice(0, 3), b.input.group.slice(0, 2), b.input.cluster.slice(0, 3)], [[20, 33, 21], [0, 1, 1], ['Plain', 'Rich'], ['v1', 'v6', 'v2']]);
  assert.deepEqual(b.options, { order: ['Plain', 'Rich'] }); assert.deepEqual(b.unit, { level: 'holder', column: 'Vial', n: 10, rows: 40 });
  const r = await engine(b); assert.equal(r.ok, true, r.reason); assert.equal(r.counts.clusters, 10);
  const blankTime = C({ ...SURV, Days: SURV.Days.map((v, i) => (i === 4 ? '' : v)) });
  assert.deepEqual(H.build({ cols: blankTime, labels: L(SROLES, { together: true, reached: 'holder' }), chosen: { id: 'kaplanmeier' }, options: {} }), { ok: false, reason: 'blank_time', detail: { column: 'Days' }, rows: [4] });
  /* each fly alone: no cluster; the frailty model needs the vial */
  const alone = H.build({ cols: C(SURV), labels: L(['id', 'none', 'given', { role: 'measure', sort: 'time' }, 'event']), chosen: { id: 'kaplanmeier' }, options: {} });
  assert.equal(alone.input.cluster, undefined); assert.equal(alone.unit.n, 40);
  assert.equal(H.build({ cols: C(SURV), labels: L(['id', 'none', 'given', { role: 'measure', sort: 'time' }, 'event']), chosen: { id: 'vialfrailty' }, options: {} }).detail, 'holder');
  assert.equal((await engine(H.build({ cols: C(SURV), labels: L(SROLES, { together: true, reached: 'holder' }), chosen: { id: 'vialfrailty', cluster: true }, options: {} }))).ok, true);
});
test('case 20: a time column but no column labelled as the event: label_missing (event); deaths seen only at checks have no labels yet', () => {
  const lab = L(['id', 'holder', 'given', { role: 'measure', sort: 'time' }, 'none']);
  assert.deepEqual(H.build({ cols: C(SURV), labels: lab, chosen: { id: 'kaplanmeier' }, options: {} }), { ok: false, reason: 'label_missing', detail: 'event', rows: [] });
  assert.equal(H.build({ cols: C(SURV), labels: L(SROLES), chosen: { id: 'icluster' }, options: {} }).detail, 'last_seen_alive');
  assert.equal(H.build({ cols: C(SURV), labels: L(SROLES), chosen: { id: 'nbreg' }, options: {} }).detail, 'exposure');
});
test('survival with a second thing compared (coxinteraction) and strata (stratlogrank)', async () => {
  const cols = C({ ...SURV, Line: SURV.Fly.map((_, i) => ['wild', 'mutant'][(i >> 1) % 2]) });
  const lab = L(['id', 'none', 'given', { role: 'measure', sort: 'time' }, 'event', { role: 'kind', order: ['wild', 'mutant'] }]);
  const b = H.build({ cols, labels: lab, chosen: { id: 'coxinteraction', factors: 'two' }, options: {} });
  assert.deepEqual(Object.keys(b.input), ['time', 'event', 'treatment', 'within']);
  assert.deepEqual(b.options, { treatmentLevels: ['Plain', 'Rich'], withinLevels: ['wild', 'mutant'] });
  assert.equal((await engine(b)).ok, true);
  const s = H.build({ cols, labels: L(['id', 'none', 'given', { role: 'measure', sort: 'time' }, 'event', 'source']), chosen: { id: 'stratlogrank', blocks: 1 }, options: {} });
  assert.deepEqual(s.input.strata.slice(0, 3), ['wild', 'wild', 'mutant']); assert.equal((await engine(s)).counts.strata, 2);
});
test('counts with their time at risk (nbreg), and ranks within strata on unit means (vanelteren)', async () => {
  const o = { Plot: [], Spray: [], Aphids: [], 'Leaves checked': [] };
  for (let i = 0; i < 16; i++) { o.Plot.push(`p${i + 1}`); o.Spray.push(['None', 'Soap'][i % 2]); o.Aphids.push(String(3 + (i % 2 ? 0 : 6) + ((i * 5) % 4))); o['Leaves checked'].push(String(10 + (i % 3))); }
  const b = H.build({ cols: C(o), labels: L(['id', 'given', { role: 'measure', sort: 'count' }, 'exposure']), chosen: { id: 'nbreg' }, options: {} });
  assert.deepEqual(Object.keys(b.input), ['sides', 'y', 'exposure', 'side', 'covariates', 'holder']);
  assert.deepEqual([b.input.sides, b.input.side.slice(0, 4), b.input.exposure.slice(0, 3)], [['None', 'Soap'], [0, 1, 0, 1], [10, 11, 12]]);
  const r = await engine(b); assert.equal(r.ok, true, r.reason); assert.deepEqual(r.units, { stated: true, n: 16, rows: 16 });
  const T = trays(16, 3, t => ({ feed: lv(t, 0), light: lv(t, 1), soil: 'a' }), val);
  const v = H.build({ cols: T.cols.filter(c => c.name !== 'Soil'), labels: L(['id', 'holder', 'given', 'source', 'measure'], WHOLE), chosen: { id: 'vanelteren', blocks: 1 }, options: {}, engine: E });
  assert.equal(v.input.length, 2); assert.deepEqual(v.input[0].groups.map(g => g.values.length), [4, 4]);
  assert.deepEqual(v.unit, { level: 'holder', column: 'Tray', n: 16, rows: 48, averaged: true });
  assert.equal((await engine(v)).ok, true);
});

/* ---------------- B6: correlation, agreement, curves ---------------- */
const PAIRS = { Leaf: ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8'], 'Area (cm2)': ['12.1', '15.4', '9.8', '20.3', '17.7', '11.0', '', '14.2'], 'Mass (mg)': ['31', '40', '27', '55', '44', '30', '39', '36'] };
test('case 21: two measures on the same leaves: pearson, two lists aligned by leaf; a leaf with one of them blank is left out and counted', async () => {
  const b = H.build({ cols: C(PAIRS), labels: L(['id', 'measure', 'measure'], { layout: 'wide', differs: 'measurements' }), chosen: { id: 'pearson' }, options: {} });
  assert.deepEqual(b.input, [{ name: 'Area (cm2)', values: [12.1, 15.4, 9.8, 20.3, 17.7, 11, 14.2] }, { name: 'Mass (mg)', values: [31, 40, 27, 55, 44, 30, 36] }]);
  assert.deepEqual(b.left, [{ why: 'incomplete', count: 1, rows: [6] }]); assert.deepEqual(b.unit, { level: 'one', column: 'Leaf', n: 7, rows: 7, leftMissing: 1 });
  const r = await engine(b); assert.equal(r.ok, true); assert.equal(r.counts.pairs, 7);
  assert.equal((await engine(H.build({ cols: C(PAIRS), labels: L(['id', 'measure', 'measure']), chosen: { id: 'spearman' }, options: {} }))).ok, true);
  assert.equal(H.build({ cols: C(PAIRS), labels: L(['id', 'measure', 'none']), chosen: { id: 'pearson' }, options: {} }).detail, 'second_measure');
  /* two leaves measured from each plant, the plant the unit: the engine's means of both measures, n = plants */
  const nested = C({ Plant: ['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd'], ...PAIRS, 'Area (cm2)': ['12.1', '15.4', '9.8', '20.3', '17.7', '11.0', '13.0', '14.2'] });
  const m = H.build({ cols: nested, labels: L(['holder', 'id', 'measure', 'measure'], { together: true, reached: 'holder' }), chosen: { id: 'pearson' }, options: {}, engine: E });
  assert.deepEqual(m.input[1].values, [35.5, 41, 37, 37.5]); assert.deepEqual(m.unit, { level: 'holder', column: 'Plant', n: 4, rows: 8, averaged: true });
});
test('case 22: two raters\' scores in words with their order: wkappa with the levels in that order; a word outside the order refuses; two methods in mg and g refuse', async () => {
  const cols = C({ Slide: ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'], 'Rater A': ['mild', 'none', 'severe', 'mild', 'none', 'moderate', 'severe', 'mild'], 'Rater B': ['mild', 'none', 'moderate', 'mild', 'mild', 'moderate', 'severe', 'none'] });
  const order = ['none', 'mild', 'moderate', 'severe'], lab = L(['id', { role: 'measure', sort: 'score', order }, { role: 'measure', sort: 'score', order }], { layout: 'wide', differs: 'measurements' });
  const b = H.build({ cols, labels: lab, chosen: { id: 'wkappa' }, options: {} });
  assert.deepEqual(b.input, [{ name: 'Rater A', values: [2, 1, 4, 2, 1, 3, 4, 2] }, { name: 'Rater B', values: [2, 1, 3, 2, 2, 3, 4, 1] }]);
  assert.deepEqual(b.options, { levels: [1, 2, 3, 4] }); assert.deepEqual(b.notes, [{ code: 'scores_read_in_order', value: order }]);
  const r = await engine(b); assert.equal(r.ok, true, r.reason); assert.equal(r.counts.pairs, 8);
  cols[1].cells[0] = 'bad';
  assert.deepEqual(H.build({ cols, labels: lab, chosen: { id: 'wkappa' }, options: {} }), { ok: false, reason: 'value_not_a_level', detail: { column: 'Rater A', value: 'bad' }, rows: [0] });
  cols[1].cells[0] = 'mild';
  const k = H.build({ cols, labels: L(['id', 'measure', 'measure']), chosen: { id: 'kappa' }, options: {} });
  assert.deepEqual(k.input[0].values.slice(0, 3), ['mild', 'none', 'severe']); assert.equal((await engine(k)).ok, true);
  const units = { sheet: { layout: 'wide' }, cols: [{ role: 'id' }, { role: 'measure', unit: 'mg' }, { role: 'measure', unit: 'g' }] };
  assert.equal(H.build({ cols: C(PAIRS), labels: units, chosen: { id: 'blandaltman' }, options: {} }).reason, 'units_differ');
  assert.equal(H.build({ cols: C(PAIRS), labels: units, chosen: { id: 'pearson' }, options: {} }).ok, true, 'two different measurements may have two units');
});
test('case 23: the doses are the numbers of the given column: fourpl {dose, y}; a dose that is not a number refuses', async () => {
  const doses = [0.1, 1, 10, 100, 1000], o = { Well: [], 'Dose (nM)': [], Response: [] };
  doses.forEach((d, i) => { for (let k = 0; k < 3; k++) { o.Well.push(`w${i * 3 + k + 1}`); o['Dose (nM)'].push(String(d)); o.Response.push(String([3, 11, 50, 89, 98][i] + k * 1.5 - 1)); } });
  const b = H.build({ cols: C(o), labels: L(['id', 'given', 'measure']), chosen: { id: 'fourpl' }, options: {} });
  assert.deepEqual(Object.keys(b.input), ['dose', 'y']); assert.deepEqual(b.input.dose.slice(0, 5), [0.1, 0.1, 0.1, 1, 1]); assert.deepEqual(b.input.y.slice(0, 3), [2, 3.5, 5]);
  assert.deepEqual(b.options, {}); assert.equal(b.unit.n, 15);
  const r = await engine(b); assert.equal(r.ok, true, r.reason);
  o['Dose (nM)'][4] = 'high';
  assert.deepEqual(H.build({ cols: C(o), labels: L(['id', 'given', 'measure']), chosen: { id: 'fourpl' }, options: {} }), { ok: false, reason: 'values_not_numbers', detail: { column: 'Dose (nM)', value: 'high' }, rows: [4] });
});

/* ---------------- B7: the guard, parity with the tester's own mapping, the rules ---------------- */
/* case 27. The tester's stored datasets as labelled columns: side -> given, id -> id, holder -> holder (the thing given
   reached the whole holder when the chooser summarises by holder), value or end -> measure, start -> measured before,
   sex, strain and second -> kind (compared when it is the second question, else allowed for), other things allowed for
   -> start day (a day) or source, time -> a time, event -> the event. Paired sets (first, then one column per side) are
   side by side, a row one subject. */
function toLabels(d, ch, f2, sides) {
  const paired = d.columns.includes('first') && sides.every(s => d.columns.includes(s));
  const blocks = (ch.blocks || []).map(b => b.col), second = ch.factors === 'two' ? f2 : null;
  const yesno = j => d.rows.every(q => q[j] === 'yes' || q[j] === 'no' || q[j] === null || q[j] === '');
  const cols = d.columns.map((name, j) => {
    if (name === 'id') return { role: 'id' };
    if (paired) return sides.includes(name) ? { role: 'measure', ...(yesno(j) ? { sort: 'yesno' } : {}) } : { role: 'none' };
    if (name === 'side') return { role: 'given' };
    if (name === 'holder') return { role: ch.summary ? 'holder' : 'none' };
    if (name === 'value' || name === 'end') return { role: 'measure', ...(yesno(j) ? { sort: 'yesno' } : {}) };
    if (name === 'time') return { role: 'measure', sort: 'time' };
    if (name === 'event') return { role: 'event' };
    if (name === 'start') return { role: 'covariate' };
    if (name === 'sex' || name === 'strain' || name === 'second') return name === second ? { role: 'kind', compare: 'compare' } : blocks.includes(name) ? { role: 'kind', compare: 'allow' } : { role: 'none' };
    if (blocks.includes(name)) return { role: /day/.test(name) ? 'start' : 'source' };
    return { role: 'none' };
  });
  const sheet = paired ? { layout: 'wide', differs: 'given', paired: true } : { layout: 'long', ...(ch.summary ? { together: true, reached: 'holder' } : {}) };
  return { cols: d.columns.map((name, j) => ({ name, cells: d.rows.map(q => (q[j] === null || q[j] === undefined ? '' : typeof q[j] === 'number' ? q[j] : String(q[j]))) })), labels: { sheet, cols } };
}
test('case 27, the converter itself: each column of a stored dataset gets the label the comment above says', () => {
  const d = { columns: ['id', 'side', 'holder', 'sex', 'delivery', 'measuring day', 'start', 'end'], rows: [['S1', 'a', 'H1', 'f', 'd1', 'm1', 1, 2]] };
  const t = toLabels(d, { summary: 'mean', factors: 'one', blocks: [{ col: 'sex' }, { col: 'delivery' }, { col: 'measuring day' }] }, 'second', ['a', 'b']);
  assert.deepEqual(t.labels.cols.map(c => c.role + (c.compare ? ':' + c.compare : '')), ['id', 'given', 'holder', 'kind:allow', 'source', 'start', 'covariate', 'measure']);
  assert.deepEqual(t.labels.sheet, { layout: 'long', together: true, reached: 'holder' }); assert.deepEqual(t.cols[7], { name: 'end', cells: [2] });
  const p = toLabels({ columns: ['id', 'first', 'b', 'a'], rows: [['S1', 'b', 'yes', 'no']] }, { factors: 'one' }, 'second', ['a', 'b']);
  assert.deepEqual(p.labels.cols, [{ role: 'id' }, { role: 'none' }, { role: 'measure', sort: 'yesno' }, { role: 'measure', sort: 'yesno' }]); assert.equal(p.labels.sheet.paired, true);
  const k = toLabels({ columns: ['id', 'side', 'sex', 'time', 'event'], rows: [['S1', 'a', 'f', 3, 1]] }, { factors: 'two' }, 'sex', ['a', 'b']);
  assert.deepEqual(k.labels.cols.map(c => c.role), ['id', 'given', 'kind', 'measure', 'event']); assert.equal(k.labels.cols[3].sort, 'time');
});
const PARITY = [];
test('case 27: on the tester\'s 34 stored datasets the hand-over gives the engine result of the tester\'s own mapping (every number to 1e-6, the same units); every difference is listed', async () => {
  const { load: loadTester, CASES } = await import('../tools/session-tester/test/load.mjs');
  const { leaves, relDiff, plain: flat } = await import('../tools/session-tester/test/engine-fixtures.mjs');
  const T = loadTester(), g = globalThis; g.Stats = T.S; g.TrialAnalyse = T.A; g.TrialStrata = T.T;
  vm.runInThisContext(fs.readFileSync(path.join(tally, 'tools/session-tester/results.js'), 'utf8'));
  const R = g.TrialResults, stored = JSON.parse(fs.readFileSync(path.join(tally, 'tools/session-tester/test/fixtures/analyse-cases.json'), 'utf8')).cases;
  assert.equal(stored.length, 34); assert.equal(CASES.length, 34);
  const skip = k => /(^|\.)(units|warnings|unitMeans|holders|names?|label|message)(\.|$)/.test(k);
  for (const [i, c] of CASES.entries()) {
    const ch = T.C.choose(c.facts), d = stored[i].dataset, sides = c.spec.sides, row = { name: c.name, id: ch.id };
    assert.equal(stored[i].name, c.name);
    const q = R.input(JSON.parse(JSON.stringify(d)), sides, ch, c.f2);
    const mine = toLabels(d, ch, c.f2, sides), b = H.build({ cols: mine.cols, labels: mine.labels, chosen: plain(chosenFn()(ch)), options: { order: sides }, engine: E });
    row.tester = q.ok && q.input ? q.id : 'not mapped: ' + (q.why || q.refused || q.refusedBefore || '');
    row.handover = b.ok ? b.id : 'refused: ' + b.reason;
    if (q.ok && q.input && b.ok) {
      const want = await A[q.id](q.input, q.options), got = await A[b.id](b.input, Object.keys(b.options).length ? b.options : undefined);
      if (!want.ok || !got.ok) row.result = `tester ${want.ok ? 'ok' : want.reason}, hand-over ${got.ok ? 'ok' : got.reason}`;
      else {
        const have = new Map(leaves(flat(got))); let worst = 0, n = 0; const bad = [];
        for (const [k, v] of leaves(flat(want))) { if (skip(k) || typeof v !== 'number') continue; const x = have.get(k); n++;
          if (typeof x !== 'number' || (relDiff(x, v) > 1e-6 && Math.abs(x - v) > 1e-9)) bad.push(k); else worst = Math.max(worst, relDiff(x, v)); }
        row.result = bad.length ? `DIFFERENT in ${bad.length} of ${n} numbers (${bad.slice(0, 3).join(', ')})` : 'same';
        row.n = b.unit.n;
        /* the units the hand-over states are the values the tester's own summary gave the engine */
        const testerUnits = Array.isArray(q.input) ? q.input.reduce((t, x) => t + x.values.length, 0) : Object.values(q.input).find(Array.isArray).length;
        assert.equal(b.unit.n, testerUnits, c.name + ': units');
        if (got.units && got.units.stated) assert.equal(got.units.n, testerUnits, c.name + ': the engine\'s units');
      }
    }
    PARITY.push(row);
  }
  /* every case that is not the same, with why (listed, not hidden) */
  const DIFFERENT = {
    pairedt: 'refused: label_missing', wilcoxon: 'refused: label_missing', mcnemar: 'refused: label_missing',   // the stored sets say which came first in a column `first`; no label says that, the hand-over reads the order from dates (case 12)
    /* a share per holder for Welch's t-test runs as the GEE logistic model on every row since job dead-paths-e2 (two science checks, 6 Dec 2026),
       not the tester's Welch on the holder shares: other numbers by design */
    'c38-share': 'DIFFERENT in 23 of 29 numbers (groups.0.n, groups.0.sd, groups.0.median)', 'c38-c32-share': 'DIFFERENT in 56 of 63 numbers (groups.0.n, groups.0.sd, groups.0.median)', 'c38-c32-share-within': 'refused: unit_summary_not_in_engine',   // a share per holder is never given to a test of numbers (SPEC rule 3, open point 1)
    'c38-c32-within': 'refused: unit_summary_not_in_engine', 'c38-c32-within-start': 'refused: unit_summary_not_in_engine', 'c38-c32-within-block': 'refused: unit_summary_not_in_engine',   // each sex summarised apart inside a holder: analyse.js works that out itself, the engine's unit mean is the plain mean
  };
  assert.deepEqual(Object.fromEntries(PARITY.filter(r => r.result !== 'same').map(r => [r.name, r.result || r.handover])), DIFFERENT);
  assert.equal(PARITY.filter(r => r.result === 'same').length, 25);
  assert.ok(PARITY.every(r => !/^not mapped/.test(r.tester)), 'the tester maps all 34');
});
test('case 25 (the guard in full): a choice that needs a column the labels do not name is refused before any family reads the sheet', () => {
  const at = (chosen, roles = ['id', 'given', 'measure'], sheet = {}) => H.build({ cols: C(ANIMALS), labels: L(roles, sheet), chosen, options: {} });
  const miss = b => [b.reason, b.detail && b.detail.missing];
  assert.deepEqual(miss(at({ id: 'twoway', factors: 'two' })), ['labels_and_choice_disagree', 'column_to_compare']);
  assert.deepEqual(miss(at({ id: 'nbthreeway', factors: 'two', f2: 'sex', f3: 'strain' }, ['kind', 'given', 'measure'])), ['labels_and_choice_disagree', 'column_to_compare']);
  /* the third factor of the three-question route is not something to allow for, but two real blocks beside it still are (review of job dead-ends, 5 Dec 2026) */
  assert.deepEqual(miss(at({ id: 'nbthreeway', factors: 'three', f3: 'strain', blocks: 3, blockRoles: [{ col: 'strain', role: 'block', factor: true }, { col: 'day', role: 'block' }, { col: 'src', role: 'block' }] }, ['kind', 'given', 'kind', 'measure'])), ['labels_and_choice_disagree', 'column_to_allow_for']);
  assert.deepEqual(miss(at({ id: 'additive', blocks: 2, blockRoles: [{ col: 'day', role: 'block' }, { col: 'w', role: 'covariate' }, { col: 'src', role: 'block' }] }, ['start', 'given', 'measure'])), ['labels_and_choice_disagree', 'column_to_allow_for']);
  assert.deepEqual(miss(at({ id: 'kaplanmeier', cluster: true })), ['labels_and_choice_disagree', 'holder']);
  assert.deepEqual(miss(at({ id: 'welch', start: true })), ['labels_and_choice_disagree', 'covariate']);
  assert.deepEqual(miss(at({ id: 'rmanova' }, ['none', 'given', 'measure'])), ['labels_and_choice_disagree', 'id']);
  assert.deepEqual(miss(at({ id: 'welch', factors: 'one' }, ['measure', 'none', 'measure'], { layout: 'wide', differs: 'given', paired: true })), ['labels_and_choice_disagree', 'unpaired_layout']);
  assert.equal(at({ id: 'welch', factors: 'one', blocks: 0, blockRoles: [] }).ok, true);
});
test('case 28 (rules): the rows in another order, or the choice worded otherwise, give the same run; the units are never more than the rows', async () => {
  const shuffle = cols => { const n = cols[0].cells.length, idx = Array.from({ length: n }, (_, i) => (i * 7 + 3) % n); assert.equal(new Set(idx).size, n); return cols.map(c => ({ name: c.name, cells: idx.map(i => c.cells[i]) })); };
  const T = trays(12, 3, two, val), F = fish();
  const sets = [
    [NESTED.cols.slice(0, 40), L(NEST_ROLES, { together: true, reached: 'holder' }), W, { order: ['Leaf', 'Pellet'] }],
    [T.cols.filter(c => c.name !== 'Soil'), L(['id', 'holder', 'given', 'kind', 'measure'], WHOLE), { id: 'twoway', factors: 'two' }, { control: 'a' }],
    [F.cols, L(['id', 'date', 'measure'], { readings: 'several' }), { id: 'rmanova' }, {}],
    [C(HATCH), L(HROLES), { id: 'fisher' }, { order: ['Cool', 'Warm'] }],
    [C(SURV), L(SROLES, { together: true, reached: 'holder' }), { id: 'kaplanmeier' }, { order: ['Plain', 'Rich'] }],
    [C(PAIRS), L(['id', 'measure', 'measure']), { id: 'pearson' }, {}],
  ];
  for (const [cols, labels, chosen, options] of sets) {
    assert.equal(cols[0].cells.length % 7 === 0, false);
    const a = H.build({ cols, labels, chosen, options, engine: E }), b = H.build({ cols: shuffle(cols), labels, chosen: { ...chosen, name: 'Another name', why: 'Other words' }, options, engine: E });
    assert.equal(a.ok, true, chosen.id); assert.equal(b.ok, true, chosen.id);
    assert.deepEqual(b.unit, a.unit, chosen.id); assert.ok(a.unit.n <= a.unit.rows, chosen.id);
    const ra = await engine(a), rb = await engine(b);
    assert.equal(ra.ok, true, chosen.id + ' ' + ra.reason);
    const p = r => (r.test && typeof r.test.p === 'number' ? r.test.p : r.test && Array.isArray(r.test.rows) ? r.test.rows[0].p : r.effect.estimate);
    assert.ok(Math.abs(p(ra) - p(rb)) <= 1e-9 * Math.max(1, Math.abs(p(ra))), `${chosen.id}: ${p(ra)} against ${p(rb)}`);
  }
});
test('every id of SPEC section 4 is taken by a family: none is left as not built', () => {
  const ids = ['welch', 'logwelch', 'student', 'mannwhitney', 'welchanova', 'logwelchanova', 'anova', 'kruskal', 'onesample', 'logonesample', 'wilcoxon1', 'pairedt', 'logpairedt', 'wilcoxon', 'rmanova', 'logrmanova', 'friedman', 'cochranq', 'mcnemar', 'xover', 'logxover', 'xoverrank', 'mainlandgart', 'crossover3', 'crossovertime',
    'twoway', 'logtwoway', 'twowayvar', 'ancova2', 'additive', 'ancova', 'nbtwoway', 'ordinal2', 'threeway', 'logthreeway', 'nbthreeway', 'ordinal3', 'logit2', 'logit3', 'fisher', 'chisq', 'cmh', 'gcmh', 'vanelteren', 'vanelteren3', 'binomial', 'chisqgof', 'nbreg', 'splitsex', 'clusteredcat',
    'kaplanmeier', 'stratlogrank', 'vialfrailty', 'coxinteraction', 'icluster', 'cox3', 'pearson', 'spearman', 'blandaltman', 'kappa', 'wkappa', 'fourpl'];
  for (const id of ids) { const b = H.build({ cols: C(ANIMALS), labels: L(['id', 'given', 'measure']), chosen: { id }, options: {} }); assert.ok(b.ok || !['not_built_yet', 'test_not_in_handover'].includes(b.reason), id + ': ' + b.reason); assert.equal(typeof A[id], 'function', id + ' is an engine id'); }
});

test('the loaded engine hands over its unit means (A.unitRows), and build() works with the loaded engine alone', async () => {
  assert.equal(A.unitRows, unitRows); assert.equal(A.ids.includes('unitRows'), false); assert.equal(Object.keys(A).includes('unitRows'), false);
  const arg = { cols: NESTED.cols, labels: L(NEST_ROLES, { together: true, reached: 'holder' }), chosen: { id: 'student', factors: 'one' }, options: {} };
  const want = [{ name: 'Leaf', values: NESTED.means.Leaf }, { name: 'Pellet', values: NESTED.means.Pellet }];
  assert.deepEqual(H.build({ ...arg, engine: A }).input, want);
  /* on the page the pack keeps the loaded engine as window.TallyEngineA: no engine field is needed */
  assert.equal(H.build(arg).reason, 'engine_needed');
  globalThis.TallyEngineA = A;
  try { const b = H.build(arg); assert.deepEqual(b.input, want); assert.equal(b.unit.n, 8); assert.equal((await engine(b)).ok, true);
    const r = await Adapter.run(A, H.build({ ...arg, chosen: W })); assert.equal(r.power.result.ok, true); assert.equal(r.means[0].result.ok, true);
  } finally { delete globalThis.TallyEngineA; }
});

/* ---------------- Review round 1 (docs/jobs/handover-build/REVIEW-spec-1.md, REVIEW-code-1.md): each finding as a test ---------------- */
test('review spec 1a: before and after side by side, larvae a to h in cages c1 and c2, the given reached the whole cage: n = 2 cages on the engine\'s cage means, never 8 larvae', async () => {
  const cols = C({ Larva: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], Cage: ['c1', 'c1', 'c1', 'c1', 'c2', 'c2', 'c2', 'c2'], Before: ['10', '12', '11', '13', '20', '22', '21', '23'], After: ['14', '15', '16', '15', '27', '26', '28', '29'] });
  const lab = L(['id', 'holder', 'measure', 'measure'], { layout: 'wide', differs: 'when', paired: true, together: true, reached: 'holder' });
  const b = H.build({ cols, labels: lab, chosen: { id: 'pairedt' }, options: {}, engine: E });
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.deepEqual(b.input, [{ name: 'Before', values: [11.5, 21.5] }, { name: 'After', values: [15, 27.5] }]);
  assert.deepEqual(b.unit, { level: 'holder', column: 'Cage', n: 2, rows: 16, averaged: true }); assert.deepEqual(b.warnings, [AVERAGED]);
  assert.equal(H.build({ cols, labels: lab, chosen: { id: 'pairedt' }, options: {} }).reason, 'engine_needed');
  /* a yes or no per larva is never made a share per cage */
  const yn = C({ Larva: ['a', 'b', 'c', 'd'], Cage: ['c1', 'c1', 'c2', 'c2'], Before: ['yes', 'no', 'yes', 'yes'], After: ['no', 'no', 'yes', 'no'] });
  const r = H.build({ cols: yn, labels: lab, chosen: { id: 'mcnemar' }, options: {}, engine: E });
  assert.equal(r.reason, 'unit_summary_not_in_engine'); assert.equal(r.instead, 'clustered');
  /* the same sheet in the long layout gives the same 2 cages */
  const long = C({ Larva: [...'abcdefgh', ...'abcdefgh'], Cage: [...cols[1].cells, ...cols[1].cells], When: [...Array(8).fill('Before'), ...Array(8).fill('After')], Mass: [...cols[2].cells, ...cols[3].cells] });
  const l = H.build({ cols: long, labels: L(['id', 'holder', 'given', 'measure'], { together: true, reached: 'holder' }), chosen: { id: 'pairedt' }, options: {}, engine: E });
  assert.deepEqual(l.input, b.input); assert.equal(l.unit.n, 2);
});
test('review spec 1b: times in turn, 8 mice in 4 cages, the given reached the whole cage: the cage is the cluster and n = 4 cages, whatever the choice says of clusters', async () => {
  const o = { Mouse: [], Cage: [], Feed: [], Day: [], Minutes: [], Fell: [] };
  for (let m = 0; m < 8; m++) for (let p = 0; p < 2; p++) { const c = ((m >> 1) + p) % 2; o.Mouse.push(`m${m + 1}`); o.Cage.push(`k${(m >> 1) + 1}`); o.Feed.push(c ? 'Fat' : 'Lean'); o.Day.push(p ? '2026-06-08' : '2026-06-01'); o.Minutes.push(String(10 + ((m * 7 + c * 3 + p * 5) % 11) + c * 2)); o.Fell.push((m + p) % 5 === 0 ? 'no' : 'yes'); }
  const roles = ['id', 'holder', 'given', 'date', { role: 'measure', sort: 'time' }, 'event'];
  const b = H.build({ cols: C(o), labels: L(roles, { together: true, reached: 'holder' }), chosen: { id: 'crossovertime', inTurn: true }, options: { order: ['Lean', 'Fat'] } });
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.deepEqual(b.input.holder.slice(0, 5), ['k1', 'k1', 'k1', 'k1', 'k2']); assert.equal(b.input.subject.length, 16);
  assert.deepEqual(b.options, { order: ['Lean', 'Fat'], subjectsRecognisable: true });
  assert.deepEqual(b.unit, { level: 'holder', column: 'Cage', n: 4, rows: 16 });
  /* each mouse given its own feed in a shared cage: each mouse counts, and the run warns */
  const each = H.build({ cols: C(o), labels: L(roles, { together: true, reached: 'each' }), chosen: { id: 'crossovertime' }, options: {} });
  assert.equal(each.unit.n, 8); assert.deepEqual(each.warnings, ['holders_shared_not_modelled']);
});
test('review spec 1c: groups side by side with a Cage column labelled as the holder: refused, a row there is not one unit; never 12 rows as 12 units', () => {
  const cols = C({ Cage: ['c1', 'c1', 'c2', 'c2', 'c3', 'c3'], Chow: ['1', '2', '3', '4', '5', '6'], Rich: ['4', '5', '6', '7', '8', '9'] });
  for (const id of ['student', 'welch']) {
    const b = H.build({ cols, labels: L(['holder', 'measure', 'measure'], { layout: 'wide', differs: 'given', paired: false, together: true, reached: 'holder' }), chosen: { id }, options: {}, engine: E });
    assert.deepEqual(b, { ok: false, reason: 'layout_cannot_name_the_unit', detail: { column: 'Cage' }, rows: [] });
  }
  assert.equal(H.build({ cols, labels: L(['none', 'measure', 'measure'], { layout: 'wide', differs: 'given', paired: false }), chosen: { id: 'student' }, options: {} }).ok, true);
});
test('review spec 2: a column is said to repeat others only when it equals ONE other column row by row (unpaired groups), or two others taken together', () => {
  const wide = (o, sheet) => ({ cols: C(o), labels: L(Object.keys(o).map(() => 'measure'), { layout: 'wide', ...sheet }) });
  const k = H.build({ ...wide({ A: ['1', '2', '0'], B: ['2', '1', '1'], Cc: ['1', '1', '0'] }, { differs: 'given', paired: false }), chosen: { id: 'kruskal' }, options: {} });
  assert.equal(k.ok, true, JSON.stringify(k)); assert.deepEqual(k.input.map(g => g.values), [[1, 2, 0], [2, 1, 1], [1, 1, 0]]);
  const w = H.build({ ...wide({ Before: ['3', '5', '4', '6', '2'], After: ['3', '5', '4', '6', '2'] }, { differs: 'when', paired: true }), chosen: { id: 'wilcoxon' }, options: {} });
  assert.equal(w.ok, true, JSON.stringify(w)); assert.deepEqual(w.input[1].values, [3, 5, 4, 6, 2]);
  const same = H.build({ ...wide({ A: ['1.5', '2.5', '0.5'], B: ['2', '1', '1'], Copy: ['1.5', '2.5', '0.5'] }, { differs: 'given', paired: false }), chosen: { id: 'kruskal' }, options: {} });
  assert.deepEqual(same, { ok: false, reason: 'column_repeats_others', detail: { column: 'Copy' }, rows: [] });
});
test('review spec 3: 3 independent culture runs, each a full repeat: the run is the unit (n = 3 a group from 24 wells), not a block; without that label the start day is allowed for', async () => {
  const o = { Well: [], Run: [], Drug: [], Signal: [] };
  for (let r = 0; r < 3; r++) for (let d = 0; d < 2; d++) for (let w = 0; w < 4; w++) { o.Well.push(`w${r * 8 + d * 4 + w + 1}`); o.Run.push(['Mon', 'Wed', 'Fri'][r]); o.Drug.push(['Vehicle', 'Drug'][d]); o.Signal.push(String(100 + r * 9 + d * 15 + w * 0.5 + (r * d) * 2)); }
  const roles = ['id', 'start', 'given', 'measure'];
  const b = H.build({ cols: C(o), labels: L(roles, { startRepeat: true }), chosen: W, options: {} });
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.deepEqual(b.unit, { level: 'bigger', column: 'Run', n: 6, rows: 24, averaged: true }); assert.deepEqual(b.options, { duplicates: 'average' });
  assert.deepEqual([...new Set(b.input[0].holders)], ['Mon (Vehicle)', 'Wed (Vehicle)', 'Fri (Vehicle)']);
  const r = await engine(b); assert.equal(r.ok, true); assert.deepEqual(r.units, { stated: true, n: 6, rows: 24, averaged: true }); assert.deepEqual(r.counts.byGroup, [3, 3]);
  /* the run is the unit, so it is not also something to allow for */
  const a = H.build({ cols: C(o), labels: L(roles, { startRepeat: true }), chosen: { id: 'anova' }, options: {}, engine: E });
  assert.equal(a.unit.n, 6);
  const blk = H.build({ cols: C(o), labels: L(roles), chosen: { id: 'additive', blocks: 1 }, options: {} });
  assert.deepEqual(blk.options.blocks, ['block1']); assert.equal(blk.unit.n, 24);
});
test('review spec 4 and 5: a refusal names the column by its name, and what to use instead sits at the top level in every refusal', () => {
  const T = trays(8, 4, (t, i) => ({ feed: lv(t, 0), light: ['a', 'b'][i % 2], soil: ['a', 'b'][(i >> 1) % 2] }), val);
  const b = H.build({ cols: T.cols, labels: L(TRAY, WHOLE), chosen: { id: 'threeway' }, options: {}, engine: E });
  assert.equal(b.reason, 'holder_spans_several_levels'); assert.equal(b.instead, 'split_plot_model'); assert.deepEqual(b.detail, { column: 'Light' });
  const hatch = L(['id', 'holder', 'given', 'none', { role: 'measure', sort: 'yesno' }], { together: true, reached: 'holder' });
  const f = H.build({ cols: C(HATCH), labels: hatch, chosen: { id: 'fisher' }, options: {}, engine: E });
  assert.deepEqual([f.reason, f.instead, f.detail], ['unit_summary_not_in_engine', 'clustered', { outcome: 'binary' }]);
  const rate = C({ Plant: ['a', 'a', 'b', 'b'], One: ['x', 'y', 'x', 'x'], Two: ['x', 'y', 'y', 'x'] });
  for (const id of ['kappa', 'wkappa']) { const k = H.build({ cols: rate, labels: L(['holder', 'measure', 'measure'], { together: true, reached: 'holder' }), chosen: { id }, options: {}, engine: E }); assert.equal(k.reason, id === 'kappa' ? 'unit_summary_not_in_engine' : k.reason); if (k.reason === 'unit_summary_not_in_engine') assert.equal(k.instead, 'one_rating_per_unit'); }
  /* a share of yes per holder to a test with no route for it (Welch runs as the GEE logistic model since job dead-paths-e2) */
  const sh = H.build({ cols: C(HATCH), labels: hatch, chosen: { id: 'mannwhitney', summary: 'share' }, options: {} });
  assert.deepEqual([sh.reason, sh.instead], ['unit_summary_not_in_engine', 'clustered']);
});
test('review spec 6: the choice says a holder is the unit and no holder is labelled: refused by the guard, never run with rows as n', () => {
  const { Animal, ...rest } = ANIMALS; void Animal;
  for (const roles of [['given', 'measure'], ['id', 'given', 'measure']]) {
    const b = H.build({ cols: C(roles.length === 2 ? rest : ANIMALS), labels: L(roles), chosen: { id: 'welch', factors: 'one', summary: 'mean' }, options: {} });
    assert.deepEqual(b, { ok: false, reason: 'labels_and_choice_disagree', detail: { missing: 'holder', found: 0, needed: 1 }, rows: [] });
  }
});
test('review code 2: 200,000 rows with 20,000 rows marked as left out build in time that grows in step with the rows (not quadratic)', () => {
  const mk = n => {
    const o = { Id: [], G: [], Y: [] }, left = [];
    for (let i = 0; i < n; i++) { o.Id.push('i' + i); o.G.push(i % 2 ? 'a' : 'b'); o.Y.push(String(i % 97)); if (i % 10 === 0) left.push({ row: i, col: 2, why: 'left_out', text: '' }); }
    return { cols: C(o), labels: L(['id', 'given', 'measure'], { left }) };
  };
  const time = (d, chosen) => { const t0 = performance.now(), b = H.build({ cols: d.cols, labels: d.labels, chosen, options: {} }); return [b, performance.now() - t0]; };
  // Same work on 20,000 rows, in this process, so machine load slows both alike. 10x the rows: 10x the time if linear, 100x if quadratic; the limit is 40x plus 50 ms.
  // Best of three each, so one burst of load from another job cannot fail the test.
  const small = mk(20000), big = mk(200000);
  const best = (d, chosen) => { let r, m = Infinity; for (let k = 0; k < 3; k++) { const [b, ms] = time(d, chosen); r = b; m = Math.min(m, ms); } return [r, m]; };
  let s1, base1, b, ms;   // measured again (up to three times) if a burst of load from another job spoils one try
  for (let k = 0; k < 3; k++) { [s1, base1] = best(small, W); [b, ms] = best(big, W); if (ms <= 40 * base1 + 50) break; }
  assert.equal(s1.ok, true);
  assert.equal(b.ok, true); assert.equal(b.left[0].count, 20000); assert.equal(b.unit.rows, 180000);
  let base2, f, ms2;
  for (let k = 0; k < 3; k++) { [, base2] = best(small, { id: 'fisher' }); [f, ms2] = best(big, { id: 'fisher' }); if (ms2 <= 40 * base2 + 50) break; }
  assert.equal(f.reason, 'values_not_yes_or_no');
  assert.ok(ms <= 40 * base1 + 50, `build took ${Math.round(ms)} ms against ${Math.round(base1)} ms for a tenth of the rows`);
  assert.ok(ms2 <= 40 * base2 + 50, `fisher build took ${Math.round(ms2)} ms against ${Math.round(base2)} ms for a tenth of the rows`);
});
test('review code 3: a measure named that matches no measure column refuses measure_not_found; it is never swapped for the first', () => {
  const cols = C({ Diet: ['a', 'b', 'a', 'b'], 'Weight (mg)': ['1', '2', '3', '4'], 'Length (mm)': ['5', '6', '7', '8'] }), labels = L(['given', 'measure', 'measure']);
  for (const measure of ['Height', '', 'Diet']) {
    assert.deepEqual(H.find({ cols, labels, options: { measure } }), { ok: false, reason: 'measure_not_found', detail: { measure }, rows: [] });
    assert.equal(H.build({ cols, labels, chosen: W, options: { measure } }).reason, 'measure_not_found');
  }
  assert.equal(H.find({ cols, labels, options: { measure: 'length' } }).measure, 2);
  assert.equal(H.find({ cols, labels, options: {} }).measure, 1);
});
test('review code 4: an id typed twice (A1, A1, A2): the engine refuses the planned test, and the checks that read no unit are not run on the 6 rows', async () => {
  const cols = C({ Animal: ['A1', 'A1', 'A2', 'B1', 'B2', 'B3'], Diet: ['Chow', 'Chow', 'Chow', 'Rich', 'Rich', 'Rich'], W: ['1', '2', '4', '3', '5', '9'] });
  const b = H.build({ cols, labels: L(['id', 'given', 'measure']), chosen: W, options: {} });
  assert.deepEqual(b.unit, { level: 'one', column: 'Animal', n: 5, rows: 6 });
  const r = await Adapter.run(A, b);
  assert.equal(r.primary.result.reason, 'units_repeated');
  for (const x of [r.robustness[1], r.power, ...r.means]) { assert.equal(x.result, null, x.test); assert.equal(x.reason, 'does_not_read_the_unit'); }
});
test('review code 3, on the result page: a plan measure that no column carries shows the first measure column (the page says which), and the run names that column', () => {
  const t = sheet(LONG), d = page(t).TallyResult.gather({ plan: { answers: { groups: ['Chow', 'Rich'], measure: 'Body mass at day 10' } } });
  assert.equal(d.reason, undefined); assert.equal(d.measureCol, 'Weight (g)');
});
test('review code 1: the report never counts a row it did not use: the silkworm example with one Animal code blank (or one Diet blank) gives the reason with its row, and no report', async () => {
  for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', 'report-writer.js']) require(web(f));
  const Report = require(web('report-page.js')), X = globalThis.TallySheet, D = globalThis.TallyData;
  const project = { id: 'p-silk', name: 'Silkworm diets', title: 'Diets and silk productivity', example: 'silkdiets', plan: { answers: {}, sealed: null } };
  const fresh = () => X.exampleMeta(D.tableFromText(fs.readFileSync(web('examples/silkworm-diets.csv'), 'utf8'), 'Silkworm diets'), 'silkdiets');
  const whole = await Report.compute(fresh(), project, A, Adapter, X);
  assert.equal(whole.reason, undefined); assert.equal(whole.data.entered, 18);
  const noCode = fresh(); assert.equal(noCode.cols[0].cells[2], 'W03'); noCode.cols[0].cells[2] = '';
  const c = await Report.compute(noCode, project, A, Adapter, X);
  assert.equal(c.results, undefined, 'no report is written');
  assert.match(c.reason, /no worm code: 3\./);   /* the sheet's own word (job allow-for, 6 Dec 2026) */
  const noDiet = fresh(); noDiet.cols[1].cells[7] = '';
  assert.match((await Report.compute(noDiet, project, A, Adapter, X)).reason, /no group: 8\./);
  /* the three reasons a value is left out for want of a label, and many rows */
  assert.match(Report.leftReason({ ok: true, left: [{ why: 'no_holder', count: 2, rows: [4, 9] }, { why: 'blank', count: 1, rows: [0] }] }), /no cage: 5, 10\./);
  assert.equal(Report.leftReason({ ok: true, left: [{ why: 'blank', count: 1, rows: [0] }, { why: 'died', count: 1, rows: [1] }, { why: 'left_out', count: 1, rows: [2] }] }), null);
  assert.match(Report.leftReason({ ok: true, idName: 'Animal', left: [{ why: 'no_id', count: 14, rows: Array.from({ length: 14 }, (_, i) => i) }] }), /no animal code: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 and 4 more\./);
});
test('review code 5: the result page says in words which row was left out and why, and words a refusal; it never shows a bare code', () => {
  const t = sheet(LONG), ctx = page(t), say = ctx.TallyResult.explain;
  const run = (cols, chosen = W, options = {}) => ctx.TallyHandover.build({ cols, labels: L(['id', 'given', 'measure']), chosen, options });
  assert.equal(say(run(C(ANIMALS)), 6), null);
  assert.match(say(run(C({ ...ANIMALS, Animal: ['M1', 'M2', '', 'M4', 'M5', 'M6'] })), 6), /^Rows with a value but no animal code: 3\. /);
  assert.match(say(run(C({ ...ANIMALS, Diet: ['Chow', '', 'Chow', 'Rich', 'Rich', 'Rich'] })), 6), /no group: 2\./);
  assert.equal(say(run(C({ ...ANIMALS, 'Weight (g)': ['20.1', '12,1', '19.8', '24.0', '25.2', '23.1'] })), 6), 'Row 2: "12,1" is not a number.');
  assert.equal(say(run(C({ ...ANIMALS, Diet: ['Chow', 'chow', 'Chow', 'Rich', 'Rich', 'Rich'] })), 6), '"Chow" and "chow" differ only in capital letters.');
  assert.match(say(run(C(ANIMALS), { id: 'welch', summary: 'mean' }), 6), /^Your plan counts cages/);
  assert.equal(say(run(C(ANIMALS), W, { order: ['Chow', 'Lean'] }), 6), 'The treatment groups in the datasheet are not the treatment groups of your plan.');
  assert.equal(say(run(C(ANIMALS)), 5), 'the rows read for the test are not the rows shown');
  for (const b of [run(C(ANIMALS), { id: 'pairedt' }), run(C(ANIMALS), { id: 'no_such_test' }), run(C(ANIMALS), W, { control: 'x' })]) { const m = say(b, 6); assert.equal(typeof m, 'string'); assert.doesNotMatch(m, /^[a-z]+(_[a-z0-9]+)+$/, 'never the bare code: ' + m); }
});

/* job dead-ends (5 Dec 2026): the splitsex door is the sex-within-holder summary, so the chooser's choice (sexWithin) reaches it; any other test
   with sexWithin is still refused (the engine's unit mean would be the plain mean of the rows) */
test('case 26: splitsex with the chooser\'s sexWithin builds its rows; welch with sexWithin is still refused', () => {
  const cols = [{ name: 'Pupil', cells: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8'] }, { name: 'Class', cells: ['c1', 'c1', 'c2', 'c2', 'c3', 'c3', 'c4', 'c4'] },
    { name: 'Teaching', cells: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'] }, { name: 'Sex', cells: ['F', 'M', 'F', 'M', 'F', 'M', 'F', 'M'] }, { name: 'Score', cells: ['1', '2', '3', '4', '5', '6', '7', '8'] }];
  const labels = { cols: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'kind' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: true } };
  const ok = H.build({ cols, labels, chosen: { id: 'splitsex', factors: 'two', k: 2, summary: 'mean', sexWithin: true }, options: {} });
  assert.equal(ok.ok, true); assert.equal(ok.input.rows.length, 8); assert.deepEqual(ok.input.sides, ['a', 'b']);
  const no = H.build({ cols, labels, chosen: { id: 'welch', factors: 'one', k: 2, summary: 'mean', sexWithin: true }, options: {} });
  assert.equal(no.reason, 'unit_summary_not_in_engine');
});
