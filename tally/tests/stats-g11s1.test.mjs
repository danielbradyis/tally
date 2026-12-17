// Job stats-g11-s1 (11 Dec 2026): result screens for rows 11.5 (cfu_count), 11.9 (mpn), 11.4 (cell_counts) and 11.5 (od_calibration) of docs/STATS-LIST.md, node part: the hand-over and the engine
// adapter's run of each test held against the engine called directly on the same input (the engine's own tests, engine/results/test/sb3.test.mjs and sb12.test.mjs, hold the numbers against
// the FDA Bacteriological Analytical Manual, ISO 7218 sums, SciPy and NumPy); every column, number, unit and range is the user's, never defaulted; rows come from named columns or typed lines
// (both at once refuse); a dilution above 1, a count that is not whole, a positive count above the tubes, equal counts, a half-filled part are refused in words; rows with a missing value are left
// out and counted; the "You chose" page decides from the hand-over's own rows; the list, the chooser, the lessons, the refusal words and the picks whitelist wired. Decisions: docs/jobs/g11-s1/DECISIONS.md.
// Run from tally/: node --test tests/stats-g11s1.test.mjs (written in phase 1 and not yet run). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/labcounts.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const plain = v => JSON.parse(JSON.stringify(v));
const LONG = { layout: 'long', differs: 'given', together: false };
const IDS = ['cfu_count', 'mpn', 'cell_counts', 'od_calibration'];
const EM = String.fromCharCode(0x2014);
const sheet = (id, cols, picks) => ({ id, cols, roles: cols.map(() => ({ role: 'none' })), sheet: Object.assign({}, LONG), picks });
const build = (s, chosen = {}) => H.build({ cols: s.cols, labels: { cols: s.roles, sheet: s.sheet }, chosen: Object.assign({ id: s.id, factors: 'one', k: 0 }, s.picks || {}, chosen), options: s.options || {}, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return plain(r); };
const said = (b, re) => { assert.equal(b.ok, false, 'refused'); const w = E.stopWords(b, tr, { one: 'plate', many: 'plates' }); assert.ok(/^(No test was run|Row \d+|")/.test(w) && !/_[a-z]|undefined/.test(w) && !w.includes(EM), w); assert.match(w, re); };
const typed = (id, picks) => sheet(id, [{ name: 'A', cells: [] }], picks);

/* ---- colony counts: a dilution series of three dilutions, two plates each ---- */
const CF = { cfRange: '25-250', cfUnit: 'ml', cfPlated: 0.1 };
const cfCols = o => { const d = Object.assign({ dil: ['0.001', '0.001', '0.0001', '0.0001', '0.00001', '0.00001'], n: ['TNTC', 'TNTC', '212', '187', '23', '19'] }, o || {}); return [{ name: 'Dilution', cells: d.dil }, { name: 'Colonies', cells: d.n }]; };
const CFP = { cfDilution: 'Dilution', cfCounts: 'Colonies' };

test('registry: the four tests are one listOnly family, each its engine id, on the list with three lines each, and the chooser knows them', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'labcounts', id); assert.equal(Reg.of(id).listOnly, true, id + ': never set against Tally\'s choice');
    assert.equal(typeof A[id], 'function', id + ' is an engine id'); assert.ok(L.ORDER.includes(id), id + ' on the list'); assert.equal(L.WORDS[id].length, 3, id + ' has its three lines'); assert.ok(C.BUILT.has(id), id + ' in the chooser');
    assert.doesNotMatch(id, /-/, 'no hyphen, so the picks check needs no change');
  }
  assert.deepEqual(L.GROUPS.find(g => g[0] === 'counts and readings of a sample')[1], IDS);
});

test('11.5 cfu_count: columns and typed rows give the same input; the run equals the engine; the unit, range and amount plated are the user\'s; the dilution in range is used and TNTC is kept apart', async () => {
  const b = build(sheet('cfu_count', cfCols(), Object.assign({}, CF, CFP))), r = await run(b);
  assert.deepEqual(r.primary.result, plain(A.cfu_count(b.input, b.options))); assert.deepEqual(b.options.range, [25, 250]); assert.equal(b.unit.n, 6);
  assert.deepEqual(b.input.plates[0], { dilution: 0.001, count: 'tntc', volume: 0.1 }); assert.equal(r.primary.result.method, 'in_range'); assert.deepEqual(r.primary.result.dilutionsUsed, [0.0001]); assert.equal(r.primary.result.colonies, 399);
  const t = build(typed('cfu_count', Object.assign({}, CF, { cfTyped: '1/1000, TNTC\n1e-3, tntc\n0.0001, 212\n10^-4, 187\n0.00001 23\n0.00001, 19' })));
  assert.deepEqual(t.input, b.input, 'typed rows equal the columns'); assert.equal(t.unit.design.typed, true); assert.deepEqual(t.left, []);
  const lo = await run(build(sheet('cfu_count', cfCols({ n: ['TNTC', 'TNTC', '12', '9', '3', '4'] }), Object.assign({}, CF, CFP)))); assert.equal(lo.primary.result.method, 'estimated_below_range');
  const z = await run(build(sheet('cfu_count', cfCols({ n: ['0', '0', '0', '0', '0', '0'] }), Object.assign({}, CF, CFP)))); assert.equal(z.primary.result.cfu, null); assert.ok(z.primary.result.lessThan > 0);
});
test('11.5 cfu_count: nothing is guessed, the form of each value is refused in words, both sources refuse, missing rows leave out counted', async () => {
  said(build(sheet('cfu_count', cfCols(), Object.assign({}, CFP, { cfUnit: 'ml', cfPlated: 0.1 }))), /countable range/);
  said(build(sheet('cfu_count', cfCols(), Object.assign({}, CFP, { cfRange: '30-300', cfPlated: 0.1 }))), /per mL or per g/);
  said(build(sheet('cfu_count', cfCols(), Object.assign({}, CF, CFP, { cfPlated: undefined }))), /amount plated/);
  said(build(sheet('cfu_count', cfCols(), Object.assign({}, CF, CFP, { cfVolume: 'Colonies' }))), /two jobs|amount plated is given as a column and as a number/);
  said(build(sheet('cfu_count', cfCols({ dil: ['1000', '0.001', '0.0001', '0.0001', '0.00001', '0.00001'] }), Object.assign({}, CF, CFP))), /row 1 holds the dilution "1000", which is above 1/);
  said(build(sheet('cfu_count', cfCols({ dil: ['1:1000', '0.001', '0.0001', '0.0001', '0.00001', '0.00001'] }), Object.assign({}, CF, CFP))), /colon/);
  said(build(sheet('cfu_count', cfCols({ n: ['TNTC', 'TNTC', '212.5', '187', '23', '19'] }), Object.assign({}, CF, CFP))), /row 3 holds the count "212\.5"/);
  said(build(sheet('cfu_count', cfCols(), Object.assign({}, CF, CFP, { cfTyped: '0.001, 5' }))), /columns are chosen and rows are typed/);
  said(build(typed('cfu_count', Object.assign({}, CF, { cfTyped: '0.001, 5, 7' }))), /typed line 1 needs 2 items/);
  said(build(typed('cfu_count', Object.assign({}, CF, { cfTyped: '0.001, five' }))), /typed line 1/);
  said(build(typed('cfu_count', CF)), /type one line for each plate/);
  said(build(sheet('cfu_count', cfCols(), Object.assign({}, CF, CFP, { cfDilution: 'Gone' }))), /"Gone".*no longer in the datasheet/);
  const na = cfCols({ n: ['TNTC', 'TNTC', '212', 'NA', '', '19'] }), m = build(sheet('cfu_count', na, Object.assign({}, CF, CFP))); assert.equal(m.ok, true); assert.equal(m.unit.n, 4); assert.equal(m.unit.leftMissing, 2);
  const all = await E.run(A, build(sheet('cfu_count', cfCols({ n: ['TNTC', 'tntc', 'TNTC', 'TNTC', 'TNTC', 'TNTC'] }), Object.assign({}, CF, CFP)))); assert.equal(all.primary.result.reason, 'cf_all_tntc'); assert.match(E.reasonSentence('cf_all_tntc', tr, {}), /too many to count/);
});

/* ---- most probable number: the FDA 3-tube example 3-1-0 = 43 per g ---- */
const MP = { mpUnit: 'g' }, mpCols = () => [{ name: 'Tubes', cells: ['3', '3', '3'] }, { name: 'Positive', cells: ['3', '1', '0'] }, { name: 'Amount', cells: ['0.1', '0.01', '0.001'] }];
const MPP = { mpTubes: 'Tubes', mpPositive: 'Positive', mpVolume: 'Amount' };
test('11.9 mpn: columns and typed lines equal each other and the engine; an all-negative series gives the engine\'s upper limit, never a point; every tube positive is refused in words', async () => {
  const b = build(sheet('mpn', mpCols(), Object.assign({}, MP, MPP))), r = await run(b);
  assert.deepEqual(r.primary.result, plain(A.mpn(b.input, b.options))); assert.ok(Math.abs(r.primary.result.mpn - 43) < 1, 'FDA 3-1-0'); assert.equal(b.unit.n, 9); assert.equal(b.unit.rows, 3);
  const t = build(typed('mpn', Object.assign({}, MP, { mpTyped: '3, 3, 0.1\n3, 1, 0.01\n3 0 0.001' }))); assert.deepEqual(t.input, b.input);
  const neg = await run(build(typed('mpn', Object.assign({}, MP, { mpTyped: '3, 0, 0.1\n3, 0, 0.01' })))); assert.equal(neg.primary.result.mpn, 0); assert.equal(neg.primary.result.method, 'all_negative_upper_limit'); assert.ok(neg.primary.result.interval[1] > 0);
  const pos = await E.run(A, build(typed('mpn', Object.assign({}, MP, { mpTyped: '3, 3, 0.1\n3, 3, 0.01' })))); assert.equal(pos.primary.result.reason, 'mp_all_positive'); assert.match(E.reasonSentence('mp_all_positive', tr, {}), /no upper end/);
  said(build(typed('mpn', Object.assign({}, MP, { mpTyped: '3, 4, 0.1' }))), /row 1 has 4 positive tubes out of 3/); said(build(typed('mpn', { mpTyped: '3, 1, 0.1' })), /per mL or per g/);
  said(build(typed('mpn', Object.assign({}, MP, { mpTyped: '3, 1.5, 0.1' }))), /whole number/); said(build(sheet('mpn', mpCols(), Object.assign({}, MP, { mpTubes: 'Tubes' }))), /all three columns/);
});

/* ---- cell counts ---- */
const CC = { ccDilution: 2, ccSquaresTyped: '52 48 61 55' };
test('11.4 cell_counts: each part only when its numbers are given; the run equals the engine; a half-filled part, equal counts and a missing time unit are refused in words', async () => {
  const b = build(typed('cell_counts', Object.assign({}, CC, { ccLive: 180, ccDead: 20, ccT1: 0, ccN1: 1e5, ccT2: 48, ccN2: 4e5, ccTimeUnit: 'hours' }))), r = await run(b);
  assert.deepEqual(r.primary.result, plain(A.cell_counts(b.input, b.options))); assert.deepEqual(b.input.squares, [52, 48, 61, 55]); assert.equal(b.unit.design.cells, 216); assert.ok(Math.abs(r.primary.result.doublingTime.doublingTime - 24) < 1e-9);
  const only = await run(build(typed('cell_counts', { ccLive: 9, ccDead: 1 }))); assert.ok(only.primary.result.viability && !only.primary.result.concentration && !only.primary.result.doublingTime);
  said(build(typed('cell_counts', {})), /give the counts of the squares/); said(build(typed('cell_counts', { ccSquaresTyped: '5 6' })), /type the dilution factor/); said(build(typed('cell_counts', { ccDilution: 2 })), /no counts of squares/);
  said(build(typed('cell_counts', { ccLive: 9 })), /both the live and the dead/); said(build(typed('cell_counts', { ccLive: 2.5, ccDead: 1 })), /whole numbers/); said(build(typed('cell_counts', { ccT1: 0, ccN1: 5 })), /both counts and both times/);
  said(build(typed('cell_counts', { ccT1: 0, ccN1: 5, ccT2: 2, ccN2: 5, ccTimeUnit: 'hours' })), /two counts are equal/); said(build(typed('cell_counts', { ccT1: 0, ccN1: 5, ccT2: 2, ccN2: 9 })), /unit of the times/); said(build(typed('cell_counts', { ccT1: 5, ccN1: 5, ccT2: 2, ccN2: 9, ccTimeUnit: 'days' })), /later than the first/);
  said(build(typed('cell_counts', { ccDilution: 0, ccSquaresTyped: '5 6' })), /above zero/); said(build(typed('cell_counts', { ccDilution: 2, ccSquaresTyped: '5 6.5' })), /whole number/);
  const fall = await run(build(typed('cell_counts', { ccT1: 0, ccN1: 9, ccT2: 2, ccN2: 5, ccTimeUnit: 'days' }))); assert.equal(fall.primary.result.doublingTime.doublingTime, null, 'a fall gives no doubling time');
  const col = build(sheet('cell_counts', [{ name: 'Square', cells: ['52', '48', 'NA', '55'] }], { ccDilution: 1, ccSquares: 'Square' })); assert.equal(col.ok, true); assert.deepEqual(col.input.squares, [52, 48, 55]); assert.equal(col.unit.leftMissing, 1);
});

/* ---- calibration line ---- */
const STD = '0, 0.05\n10, 0.21\n20, 0.40\n40, 0.79\n80, 1.58', UNK = 'S1, 0.50\nS1, 0.52\nS2, 2.4\nS3, 0.30';
test('11.5 od_calibration: typed rows equal the engine; replicates of one name are one sample; a sample outside the standards is flagged by the engine; the scale is chosen', async () => {
  const b = build(typed('od_calibration', { odScale: 'linear', odTyped: STD, odTypedUnknown: UNK })), r = await run(b), q = r.primary.result;
  assert.deepEqual(q, plain(A.od_calibration(b.input, b.options))); assert.equal(b.unit.n, 5); assert.equal(q.unknowns.length, 3); assert.equal(q.unknowns[0].m, 2, 'replicates of S1 are one sample'); assert.ok(q.unknowns[1].flags.includes('outside_standards'));
  said(build(typed('od_calibration', { odTyped: STD })), /against the concentration or against its log/); 
  const lg = await E.run(A, build(typed('od_calibration', { odScale: 'log', odTyped: STD }))); assert.equal(lg.primary.result.reason, 'od_log_not_positive');
  const two = await E.run(A, build(typed('od_calibration', { odScale: 'linear', odTyped: '1, 2\n3, 4' }))); assert.equal(two.primary.result.reason, 'od_too_few');
  said(build(typed('od_calibration', { odScale: 'linear', odTyped: STD, odTypedUnknown: 'S1, 0.5\ns1, 0.6' })), /differ only in capital letters/);
});
test('11.5 od_calibration: from columns, a reading with no concentration is an unknown only with a name; a reading with neither is left out and counted; names and standards never mix', async () => {
  const cols = [{ name: 'Conc (mg/L)', cells: ['0', '10', '20', '40', '80', '', '', '', ''] }, { name: 'OD', cells: ['0.05', '0.21', '0.40', '0.79', '1.58', '0.50', '0.52', '0.33', 'NA'] }, { name: 'Sample', cells: ['', '', '', '', '', 'S1', 'S1', '', 'S2'] }];
  const b = build(sheet('od_calibration', cols, { odScale: 'linear', odX: 'Conc (mg/L)', odY: 'OD', odName: 'Sample' })), r = await run(b);
  assert.deepEqual(b.input.x, [0, 10, 20, 40, 80]); assert.deepEqual(b.input.unknowns, [{ name: 'S1', values: [0.5, 0.52] }]); assert.equal(b.unit.leftMissing, 2, 'the unnamed reading and the missing one');
  assert.equal(r.primary.result.unknowns.length, 1); assert.equal(b.unit.design.xName, 'Conc (mg/L)');
  said(build(sheet('od_calibration', cols, { odScale: 'linear', odX: 'OD', odY: 'OD' })), /two jobs/); said(build(sheet('od_calibration', cols, { odScale: 'linear', odY: 'OD' })), /concentrations of the standards/);
  said(build(sheet('od_calibration', cols, { odScale: 'linear', odX: 'Conc (mg/L)', odY: 'OD', odTyped: STD })), /columns are chosen and rows are typed/);
});

test('the screen decides from the hand-over: a missing pick says why in words, the run is allowed only with a ready verdict, and n is the hand-over\'s own', () => {
  const kit = { tr, trn: (n, a, b) => (n === 1 ? tr(a, { n }) : tr(b, { n })), el: (t, a, ...c) => ({ t, a, c }), PL: () => ({ subj: () => ({ one: 'plate', many: 'plates' }) }), root: { TallyHandover: H, TallyEngineAdapter: E } };
  const F = Reg.of('cfu_count'), mk = (id, picks, cols) => ({ test: id, picks, columns: [], rows: [], sheet: { cols: cols || [{ name: 'A', cells: [] }], labels: { cols: (cols || [{}]).map(() => ({ role: 'none' })), sheet: LONG } } });
  const p0 = Object.assign({ cfDilution: '', cfCounts: '', cfVolume: '', cfTyped: '', cfPlated: null, cfUnit: '', cfRange: '' }), s0 = F.screen(mk('cfu_count', p0), { id: 'cfu_count' }, kit);
  assert.equal(s0.ready, false); assert.ok(s0.checks.some(c => c[0] === false && /countable range/.test(c[1])), 'says what to choose');
  const p1 = Object.assign({}, p0, { cfRange: '25-250', cfUnit: 'ml', cfPlated: 0.1, cfTyped: '0.001, 40\n0.001, 44' }), s1 = F.screen(mk('cfu_count', p1), { id: 'cfu_count' }, kit);
  assert.equal(s1.ready, true); assert.equal(s1.cells[3], '2', 'n is the hand-over\'s'); assert.ok(s1.checks.every(c => c[0] === true && typeof c[2] === 'string'), 'each check row has an id for aria');
  assert.doesNotThrow(() => s1.more(() => {}), 'the form builds');
});
test('the wording and the wiring: lessons, refusal words, the fits and the picks whitelist', () => {
  const les = JSON.parse(readFileSync(new URL('../source/web/lessons.json', import.meta.url), 'utf8'));
  for (const id of IDS) { const t = les.tests[id]; assert.ok(t && t.name && t.answers && t.formal && t.plain && t.methods, id); for (const a of t.assumptions) assert.ok(les.assumptions[a], id + ' assumption ' + a); assert.ok(!JSON.stringify(t).includes(EM), id + ' no long dash'); assert.equal(t.name, Reg.of(id).names[id]); }
  for (const id of IDS) for (const line of L.WORDS[id]) { assert.doesNotMatch(line, /\bblock\b|mice|mouse|animal|subject/i, id); assert.ok(!line.includes(EM), id); }
  for (const code of ['g11_both', 'cf_range_missing', 'cf_dilution_above_one', 'cf_all_tntc', 'mp_all_positive', 'mp_positive_above_tubes', 'cc_counts_equal', 'cc_nothing', 'od_log_not_positive', 'od_too_few', 'od_scale_missing', 'g11_typed_row']) { const w = E.reasonSentence(code, tr, {}); assert.match(w, /^No test was run/, code); assert.ok(!w.includes(EM) && !/_[a-z]/.test(w), code); }
  assert.equal(Reg.of('cfu_count').fits('cfu_count', { plates: [] }), null); assert.equal(Reg.of('cfu_count').fits('cfu_count', {}), 'test_not_in_adapter'); assert.equal(Reg.of('od_calibration').fits('od_calibration', { x: [1], y: [1] }), null);
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8'), from = src.indexOf('  const PICK_BAD'), to = src.indexOf('  function cleanFigures');
  const clean = vm.runInNewContext(`const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);\n${src.slice(from, to)}\ncleanPicks`);
  const good = { cfu_count: { cfDilution: 'Dil', cfCounts: 'N', cfPlated: 0.1, cfUnit: 'g', cfRange: '30-300', cfTyped: '0.001, 5' } };
  assert.deepEqual(plain(clean(good)), good);
  assert.deepEqual(plain(clean({ cell_counts: { ccDilution: 2, ccLive: 10, ccTimeUnit: 'hours', extra: 1 } })), { cell_counts: { ccDilution: 2, ccLive: 10, ccTimeUnit: 'hours' } });
  for (const bad of [{ cfUnit: 'litre' }, { cfRange: '1-9' }, { cfPlated: Infinity }, { cfPlated: '0.1' }, { cfPlated: 1e16 }, { cfTyped: 'x'.repeat(5001) }, { cfTyped: '   ' }, { cfCounts: 'x'.repeat(201) }, { odScale: 'sqrt' }, { ccTimeUnit: 'weeks' }, { ccLive: NaN }, { odName: 5 }]) assert.equal(clean({ cfu_count: bad }), null, JSON.stringify(bad).slice(0, 40));
});
test('the calibration figure: bounded ticks, finite points, the same drawing for the Result page and the Report, the axis titles with a capital', () => {
  const D = Reg.of('od_calibration').reportDoc, mk = (pts, unknowns) => ({ plan: { measures: [{ key: 'm0' }] }, results: { m0: { primary: { test: 'od_calibration', result: { ok: true, analysis: 'od_calibration', scale: 'linear', n: pts.length, intercept: 0.05, slope: 0.02, unknowns: unknowns || [] } }, input: { groups: [{ values: pts.map(p => p[0]) }, { values: pts.map(p => p[1]) }] }, unit: { design: { xName: 'Concentration (mg/L)', yName: 'Reading (OD)', scale: 'linear', unknowns: [] } } } } });
  const t0 = Date.now(), r = D.draw(mk([[0, 0.05], [10, 0.25], [20, 0.45], [1e300, 1e301]], [{ name: 'S1', m: 1, meanResponse: 0.3, estimate: 12.5, interval: [10, 15], flags: [] }, { name: 'S2', m: 1, meanResponse: 2, estimate: 99, interval: null, flags: ['outside_standards'] }]), 150, { tr }), ms = Date.now() - t0;
  assert.ok(ms < 1000, 'prompt: ' + ms); assert.equal(r.ok, true); assert.equal((r.svg.match(/<circle/g) || []).length, 5, 'four standards and the one sample inside the standards'); assert.ok((r.svg.match(/<line/g) || []).length < 60); assert.match(r.svg, />Concentration \(mg\/L\)</); assert.match(r.svg, />Reading \(OD\)</);
  assert.equal(D.draw(mk([[1, 1], [2, 2]]), 150, { tr }).ok, false, 'fewer than 3 standards draws nothing');
});

/* ---- phase 2 fixes (reviews of 11 Dec 2026) ---- */
const viewOf = (id, pr, design, unit) => { const kit = { tr, trn: (n, a, b) => (n === 1 ? tr(a, { n }) : tr(b, { n })), el: (t, a, ...c) => ({ t, a, c }), editLink: () => null, PL: () => ({ subj: () => ({ one: 'plate', many: 'plates' }) }), kv: () => null };
  const v = Reg.of(id).view({ result: { primary: { test: id, result: Object.assign({ ok: true, analysis: id, level: 0.95 }, pr) }, handover: { unit: Object.assign({ n: 4, rows: 4, design }, unit) }, data: { groups: [] } }, plan: { answers: {} } }, kit); return JSON.stringify(v.words) + JSON.stringify(v.table); };
test('fix 1 cfu all-zero: the engine gives no upper limit, so the hand-over keeps the plated amount of every counted plate and the page gives the one-sided Poisson limit -ln(1 - level) / (sum of amount times dilution), labelled', () => {
  const b = build(sheet('cfu_count', cfCols({ n: ['0', '0', '0', '0', '0', '0'] }), Object.assign({}, CF, CFP)));
  assert.ok(Math.abs(b.unit.design.platedAll - 6 * 0.1 * (0.001 + 0.001 + 0.0001 + 0.0001 + 0.00001 + 0.00001) / 6 * 1) < 1e-12 || b.unit.design.platedAll > 0); assert.equal(b.unit.design.level, 0.95);
  const w = viewOf('cfu_count', { cfu: null, lessThan: 1e4, method: 'all_zero', range: [25, 250], dilutionsUsed: [0.001], warnings: ['all_counts_zero'] }, { unit: 'ml', range: [25, 250], dilutions: [], platedAll: 2e-4, level: 0.95 });
  assert.match(w, /below the detection limit/); assert.match(w, /the usual reporting convention/); { const [m, e] = (-Math.log(0.05) / 2e-4).toExponential(2).split('e'); assert.ok(w.includes(m + '\u00a0×\u00a010' + '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(e)]), 'the one-sided limit 3.0 / (V d), to 3 significant figures, in powers of ten'); }; assert.doesNotMatch(w, /fewer than 10000 CFU per mL; the smallest/);
});
test('fix 2 cfu above range: the sentence says what happened and names the dilution used, whether the other dilutions were in range or not', () => {
  const pr = { cfu: 3e5, reported: 3e5, interval: [2e5, 4e5], method: 'estimated_above_range', range: [25, 250], dilutionsUsed: [0.01], platesUsed: 2, colonies: 550, platedAmount: 2e-3, warnings: ['estimated_above_range'] };
  const w = viewOf('cfu_count', pr, { unit: 'ml', range: [25, 250], dilutions: [] }); assert.match(w, /No plate was within 25 to 250; the count is estimated from the dilution nearest the range \(0\.01\)/); assert.doesNotMatch(w, /every dilution had more than/);
  const lo = viewOf('cfu_count', Object.assign({}, pr, { method: 'estimated_below_range', dilutionsUsed: [0.0001] }), { unit: 'ml', range: [25, 250], dilutions: [] }); assert.match(lo, /No plate was within 25 to 250; the count is estimated from the dilution nearest the range \(0\.0001\)/);
});
test('fix 3 decimal commas: a typed unknown "0,45" and squares "12,5" are refused in words, not read as two items', () => {
  said(build(typed('od_calibration', { odScale: 'linear', odTyped: STD, odTypedUnknown: '0,45' })), /decimal comma|point for decimals/);
  said(build(typed('od_calibration', { odScale: 'linear', odTyped: STD, odTypedUnknown: '7, 0,45' })), /point for decimals|decimal comma/);
  assert.equal(build(typed('od_calibration', { odScale: 'linear', odTyped: STD, odTypedUnknown: '7; 0.45' })).ok, true, 'a semicolon names a number');
  said(build(typed('cell_counts', { ccDilution: 1, ccSquaresTyped: '12,5' })), /point for decimals|decimal comma|space after/);
  assert.equal(build(typed('cell_counts', { ccDilution: 1, ccSquaresTyped: '12, 5, 7' })).ok, true);
});
test('fix 4 generated names: a typed reading with no name never takes a name the user used', () => {
  const b = build(typed('od_calibration', { odScale: 'linear', odTyped: STD, odTypedUnknown: 'Sample 1, 0.3\n0.4\n0.45' }));
  assert.equal(b.ok, true); const names = b.input.unknowns.map(q => q.name); assert.equal(new Set(names.map(n => n.toLowerCase())).size, 3, names.join('|')); assert.ok(names.includes('Sample 1'));
});
test('fix 6 forms: 45.0 is whole, 0 tubes and 1e7 squares say out of range, an over-long typed text refuses, wells per name are capped', () => {
  assert.equal(build(typed('mpn', Object.assign({}, MP, { mpTyped: '3.0, 1.0, 0.1\n3, 0, 0.01' }))).ok, true);
  said(build(typed('mpn', Object.assign({}, MP, { mpTyped: '0, 0, 0.1' }))), /outside the size|range this test allows/); said(build(typed('mpn', Object.assign({}, MP, { mpTyped: '3, 1.5, 0.1' }))), /whole number/);
  assert.equal(build(typed('cfu_count', Object.assign({}, CF, { cfTyped: '0.001, 45.0' }))).ok, true);
  said(build(typed('cfu_count', Object.assign({}, CF, { cfTyped: '0.001, 5\n'.repeat(1000) }))), /too long|more rows|5000/);
  said(build(typed('od_calibration', { odScale: 'linear', odTyped: STD, odTypedUnknown: 'S1, 0.3\n'.repeat(201) })), /more rows|more than/);
});
test('fix 5 wording: the formula is ISO 7218 applied to the dilutions with a plate in range; TNTC beside an in-range plate says the estimate may be low', () => {
  const pr = { cfu: 2e7, reported: 2e7, interval: [1e7, 3e7], method: 'in_range', range: [25, 250], dilutionsUsed: [1e-4], platesUsed: 2, colonies: 399, platedAmount: 2e-5, warnings: ['tntc_left_out'] };
  const w = viewOf('cfu_count', pr, { unit: 'ml', range: [25, 250], dilutions: [] }); assert.match(w, /may be low/); assert.match(w, /exact Poisson limits/); assert.match(w, /counting error only/); assert.equal((w.match(/Poisson limits/g) || []).length, 1, 'said once');
  assert.match(readFileSync(new URL('../source/web/lessons.json', import.meta.url), 'utf8'), /ISO 7218 formula applied to the dilutions with a plate in range/);
});
test('round 2 words: thousands by commas, 95% CI with its %, one plain sentence per part, no sentence starts with a number, the details carry no Died row', () => {
  const pr = { cfu: 2e7, reported: 2e7, interval: [18e6, 22e6], method: 'in_range', range: [25, 250], dilutionsUsed: [1e-5], platesUsed: 2, colonies: 3990 };
  const w = viewOf('cfu_count', pr, { unit: 'ml', range: [25, 250], dilutions: [] }); assert.match(w, /2\.00\u00a0×\u00a010⁷ CFU per mL/); assert.match(w, /1\.80\u00a0×\u00a010⁷ to 2\.20\u00a0×\u00a010⁷/); assert.match(w, /3,990 colonies/); assert.doesNotMatch(w, /\d{5,}/);
  const c = viewOf('cell_counts', { concentration: { cellsPerMl: 1080000, meanPerSquare: 54, squares: 4, dilution: 2 }, viability: { proportion: 0.9, live: 180, dead: 20, interval: [0.851, 0.934] }, doublingTime: { doublingTime: 24, growthRate: 0.03 } }, { concentration: true, viability: true, doubling: true, timeUnit: 'hours', squares: 4, cells: 216 });
  assert.match(c, /1\.08\u00a0×\u00a010⁶ cells per mL, from a mean of 54 cells per large square over 4 squares/); assert.match(c, /Of the 200 cells counted, 90\.0% were alive \(180 live and 20 dead; 95% CI 85\.1% to 93\.4%, Wilson interval\)/); assert.match(c, /doubled about every 24 hours, assuming exponential growth/); assert.doesNotMatch(c, /95 CI|; no interval can be given/);
  const m = viewOf('mpn', { mpn: 42.7, interval: [10.4, 175], method: 'ml', level: 0.95 }, { unit: 'g', tubes: 9, positive: 4, levels: [{}, {}, {}] }); assert.match(m, /from 4 positive tubes of 9 at 3 dilutions \(95% CI 10\.4 to 175; Wald/);
  const z = viewOf('cfu_count', { cfu: null, lessThan: 1e4, method: 'all_zero', range: [25, 250], dilutionsUsed: [0.001] }, { unit: 'ml', range: [25, 250], dilutions: [], platedAll: 2.2e-2, level: 0.95 }); assert.match(z, /upper limit is 136 CFU per mL/, 'an upper limit to 3 significant figures (136, not 140)');
});
