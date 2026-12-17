// Job stats-g3-s1 (10 Dec 2026): the screens of rows 3.6 (randomised block), 3.7 (block fixed or random), 3.8 (split plot, strip plot) and 3.9 (Latin
// square), node part: the hand-over and the engine adapter's run of each design, held against the referenced values (tests/stats-g3s1-data.mjs names
// each reference), the plot the unit (n = plots), several rows of one plot averaged and said, and every refusal in a sentence. The page part is
// tests/stats-g3s1-page.test.mjs. Run from tally/: node --test tests/stats-g3s1.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { REF, PICK, rcbdSheet, latinSheet, splitSheet, stripSheet } from './stats-g3s1-data.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} against ${want}`);
const build = (c, chosen = {}) => H.build({ cols: c.cols, labels: { cols: c.roles, sheet: c.sheet }, chosen: Object.assign({ id: c.id, factors: 'one', k: c.order.length }, PICK[c.id], chosen), options: { order: c.order }, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return r; };
const said = (b, re) => { const w = E.stopWords(b, tr, { one: 'plot', many: 'plots' }); assert.ok(/^No test was run: /.test(w) && !/_|undefined/.test(w), w); assert.match(w, re); };
const means = (rows, ref, tol, what) => rows.forEach((r, i) => { near(r.estimate, ref.est[i], tol, what + ' mean ' + i); near(r.se, ref.se[i], tol, what + ' se ' + i); near(r.df, ref.df[i], tol, what + ' df ' + i); });
const IDS = ['rcbd', 'latin_square', 'split_plot', 'strip_plot'];

test('registry: the four designs in one family, on the list in a set of their own with three lines each, in the chooser, each an engine door', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'blocks', id);
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines');
    assert.ok(C.BUILT.has(id), id + ' in the chooser');
    assert.equal(typeof A[id], 'function', id + ' is an engine door');
  }
  assert.deepEqual(L.GROUPS.find(g => g[0] === 'batches and plots')[1], IDS);
  assert.equal(Reg.of('rcbd').asks('design_roles_missing'), true, 'the "You chose" page shows its form for the parts not yet picked');
});

test('3.6 randomised block, blocks fixed: treatment and block F, P and the residual mean square as statsmodels; n = 20 plots', async () => {
  const b = build(rcbdSheet()), x = REF.rcbd.expect;
  assert.deepEqual([b.unit.n, b.unit.rows, b.unit.design.block], [20, 20, 'Block']);
  const r = await run(b), pr = r.primary.result;
  assert.equal(r.primary.test, 'rcbd'); assert.equal(pr.analysis, 'rcbd'); assert.notEqual(pr.random, true);
  near(pr.trt.F, x['trt.F'], 1e-9, 'treatment F'); near(pr.trt.p, x['trt.p'], 1e-8, 'treatment P'); near(pr.trt.ss, x['trt.SS'], 1e-9, 'treatment SS');
  near(pr.block.F, x['block.F'], 1e-9, 'block F'); near(pr.block.p, x['block.p'], 1e-8, 'block P'); near(pr.mse, x.MSE, 1e-9, 'MSE');
  assert.deepEqual([pr.trt.df, pr.dfResidual], [3, 12]);
  /* the figure and the counts are one value per plot: each treatment's values come with their plot */
  assert.ok(r.input.groups.every(g => Array.isArray(g.holders) && g.holders.length === g.values.length));
});

test('3.7 randomised block, blocks random: F, df, P and variances as the mixed model, each treatment mean as R emmeans with error strata', async () => {
  const x = REF.rcbd.expect, r = await run(build(rcbdSheet(), { designRandom: true })), pr = r.primary.result;
  assert.equal(pr.random, true);
  near(pr.trt.F, x['mixed.trt.F'], 1e-8, 'F'); near(pr.trt.ddf, x['mixed.trt.ddf'], 1e-8, 'ddf'); near(pr.trt.p, x['mixed.trt.p'], 1e-8, 'P');
  near(pr.variance.block, x['mixed.var.block'], 1e-8, 'block variance'); near(pr.variance.residual, x['mixed.var.resid'], 1e-8, 'residual variance');
  means(pr.means, REF.rcbd.means, 1e-9, 'emmeans');
});

test('3.9 Latin square, fixed: treatment, row and column F, P and MSE as statsmodels; 3.7 rows and columns random as the mixed model and R lmer', async () => {
  const x = REF.latin.expect, b = build(latinSheet());
  assert.deepEqual([b.unit.n, b.unit.design.row, b.unit.design.col], [25, 'Day', 'Position']);
  const pr = (await run(b)).primary.result;
  near(pr.trt.F, x['trt.F'], 1e-9, 'treatment F'); near(pr.trt.p, x['trt.p'], 1e-8, 'treatment P'); near(pr.row.F, x['row.F'], 1e-9, 'row F'); near(pr.col.F, x['col.F'], 1e-9, 'column F'); near(pr.mse, x.MSE, 1e-9, 'MSE');
  assert.equal(pr.dfResidual, 12);
  const q = (await run(build(latinSheet(), { designRandom: true }))).primary.result;
  near(q.trt.F, x['mixed.trt.F'], 1e-8, 'F'); near(q.trt.ddf, x['mixed.trt.ddf'], 1e-8, 'ddf'); near(q.trt.p, x['mixed.trt.p'], 1e-8, 'P');
  near(q.variance.row, x['mixed.var.row'], 1e-8, 'row variance'); near(q.variance.col, x['mixed.var.col'], 1e-8, 'column variance');
  means(q.means, REF.latin.means, 1e-5, 'lmer');
});

test('3.8 split plot: the whole-plot factor against the whole-plot error (6 df), the subplot factor and interaction against the subplot error, as statsmodels; means as R emmeans', async () => {
  const x = REF.split.expect, b = build(splitSheet());
  assert.deepEqual([b.unit.n, b.unit.design.factor2], [48, 'Nitrogen']);
  const pr = (await run(b)).primary.result, row = k => pr.table.find(t => t.source === k);
  assert.equal(pr.analysis, 'split_plot');
  assert.equal(row('A').error, 'Error(a)'); assert.equal(row('Error(a)').df, 6); assert.equal(row('B').error, 'Error(b)'); assert.equal(row('Error(b)').df, 27);
  near(row('A').F, x['forage.F'], 1e-9, 'forage F'); near(row('A').p, x['forage.p'], 1e-8, 'forage P');
  near(row('B').F, x['N.F'], 1e-9, 'N F'); near(row('B').p, x['N.p'], 1e-8, 'N P');
  near(row('A:B').F, x['forageN.F'], 1e-9, 'interaction F'); near(row('A:B').p, x['forageN.p'], 1e-8, 'interaction P');
  near(row('Error(a)').ms, x['MS.mainPlotError'], 1e-9, 'whole-plot error'); near(row('Error(b)').ms, x['MS.subPlotError'], 1e-9, 'subplot error');
  means(pr.means.whole, REF.split.whole, 1e-9, 'forage'); means(pr.means.sub, REF.split.sub, 1e-9, 'nitrogen');
  /* deliberate error: forage tested on the subplot error is not the reference */
  assert.ok(Math.abs(row('A').ms / row('Error(b)').ms - x['forage.F']) > 1);
});

test('3.8 strip plot: each factor against its strip error, the interaction against the plot error, as statsmodels; SEDs as MixedLM', async () => {
  const b = build(stripSheet());
  assert.equal(b.unit.n, 54);
  const pr = (await run(b)).primary.result, row = k => pr.table.find(t => t.source === k);
  for (const [s, w] of Object.entries(REF.strip.table)) {
    assert.equal(row(s).df, w.df, s + ' df'); near(row(s).ss, w.ss, 1e-9, s + ' ss'); near(row(s).ms, w.ms, 1e-9, s + ' ms');
    if (w.F !== undefined) { near(row(s).F, w.F, 1e-9, s + ' F'); near(row(s).p, w.p, 1e-8, s + ' P'); }
  }
  for (const [c, v] of Object.entries(REF.strip.sed)) near(pr.sed.find(q => q.comparison === c).sed, v, 1e-4, 'SED ' + c);
});

test('the plot is the unit: a plot given twice is averaged first (n stays the plots), the engine says so, and the F test is the reference\'s', async () => {
  const s = rcbdSheet(); s.cols.forEach(c => c.cells.push(c.cells[0]));
  const b = build(s);
  assert.deepEqual([b.unit.n, b.unit.rows], [20, 21]); assert.equal(b.options.duplicates, 'average');
  const pr = (await run(b)).primary.result;
  near(pr.trt.F, REF.rcbd.expect['trt.F'], 1e-9, 'treatment F on the plot means');
  assert.ok(pr.warnings.some(w => w.code === 'averaged_repeated_units'), 'the averaging is reported');
  const t = splitSheet(); t.cols.forEach(c => c.cells.push(c.cells[3]));
  const q = (await run(build(t))).primary.result;
  near(q.table.find(x => x.source === 'A').F, REF.split.expect['forage.F'], 1e-9, 'forage F on the subplot means');
  assert.equal(q.n, 48);
});

test('refusals: parts not picked, one column for two parts, an incomplete design and a square that is not Latin, each in a sentence', async () => {
  const none = H.build({ cols: rcbdSheet().cols, labels: { cols: rcbdSheet().roles, sheet: rcbdSheet().sheet }, chosen: { id: 'rcbd', factors: 'one', k: 4 }, options: { order: rcbdSheet().order }, engine: A });
  assert.equal(none.reason, 'design_roles_missing'); said(none, /choose the column for each part of the design/);
  const twice = build(splitSheet(), { designFactor2: 'Block' });
  assert.equal(twice.reason, 'design_roles_repeat'); said(twice, /a column of its own/);
  const gap = rcbdSheet(); gap.cols.forEach(c => c.cells.splice(5, 1));
  const g = await E.run(A, build(gap, { designRandom: true }));
  assert.equal(g.primary.result.reason, 'design_unbalanced'); assert.match(E.reasonSentence('design_unbalanced', tr), /not complete/);
  const bad = latinSheet(); [bad.cols[1].cells[0], bad.cols[1].cells[1]] = [bad.cols[1].cells[1], bad.cols[1].cells[0]]; bad.cols[1].cells[1] = bad.cols[1].cells[2];
  const l = await E.run(A, build(bad));
  assert.equal(l.primary.result.reason, 'design_layout'); assert.match(E.reasonSentence('design_layout', tr), /once in every row and every column/);
  assert.match(L.reason('rcbd', Reg.test('rcbd'), { k: 4, many: 'plots', one: 'plot', code: 'design_roles_missing' }, tr), /column for the batch, day or area, which you choose when you choose this test/);
  assert.equal(L.reason('latin_square', Reg.test('latin_square'), { k: 2, many: 'plots', one: 'plot' }, tr), 'Needs 3 or more treatments, you have 2.');
});

/* Fix round 1 (10 Dec 2026): reviews of science and UI/UX */
const B = Reg.of('rcbd');
test('fix 1: random blocks, rows and columns state the plot as the unit, so the engine gives no caution; any other caution is one plain sentence', async () => {
  for (const [s, unit] of [[rcbdSheet(), ['block', 'trt']], [latinSheet(), ['row', 'col']]]) {
    const b = build(s, { designRandom: true });
    assert.deepEqual([b.options.unit, b.options.duplicates], [unit, 'refuse'], s.id);
    const pr = (await run(b)).primary.result;
    assert.deepEqual(pr.warnings || [], [], s.id + ': no engine caution');
  }
  for (const s of [splitSheet(), stripSheet()]) assert.deepEqual((await run(build(s))).primary.result.warnings || [], [], s.id + ': no engine caution');
  const lines = B.noteLines({ pr: { warnings: [{ code: 'something_new', message: 'each of the 20 rows counts as one unit in the test of trt. Name the unit (duplicates "units").' }] }, plots: 20, T: 'rcbd' }, tr);
  assert.equal(lines.length, 1); assert.ok(!/trt|duplicates|unit:|_/.test(lines[0]), lines[0]); assert.equal(lines[0].split(/\. /).length, 1, 'one sentence');
});

test('fix 5 and 8: fixed blocks, rows and columns show their mean square without F or P; mean squares to 4 significant figures', () => {
  const f = (v, d) => v.toFixed(d);
  const t = B.tableOf({ T: 'rcbd', random: false, names: { trt: 'Treatment', block: 'Block' }, pr: { trt: { df: 3, ms: 10.5, F: 2.5, p: 0.1 }, block: { df: 4, ms: 1234.567, F: 3, p: 0.05 }, dfResidual: 12, mse: 0.0123456 } }, tr, f);
  assert.deepEqual(t.rows.map(r => r[0]), ['Treatment', 'Block', 'Residual']);
  assert.deepEqual(t.rows[1], ['Block', '4', '1235', '', '']);
  assert.deepEqual([t.rows[0][2], t.rows[2][2]], ['10.50', '0.01235']);
  const q = B.tableOf({ T: 'latin_square', random: false, names: { trt: 'T', row: 'Day', col: 'Position' }, pr: { trt: { df: 4, ms: 1, F: 2, p: 0.2 }, row: { df: 4, ms: 2, F: 3, p: 0.01 }, col: { df: 4, ms: 3, F: 4, p: 0.02 }, dfResidual: 12, mse: 1 } }, tr, f);
  assert.deepEqual(q.rows.slice(1, 3).map(r => r.slice(3)), [['', ''], ['', '']]);
});

test('fix 9: the set of the four designs is headed without the word block (list voice rule L34)', () => {
  const g = L.GROUPS.find(x => x[1].includes('rcbd'));
  assert.equal(g[0], 'batches and plots'); assert.ok(!/block/i.test(g[0]));
});

test('fix 2: n in each stratum: split plot 12 whole plots and 48 subplots, strip plot 18 and 9 strips and 54 plots; the figure by whole plots or strips', async () => {
  assert.equal(typeof A.unitRows, 'function');
  const sp = build(splitSheet()), st = build(stripSheet());
  assert.deepEqual(sp.unit.counts, { trt: 3, block: 4, factor2: 4 }); assert.deepEqual(st.unit.counts, { trt: 6, block: 3, factor2: 3 });
  for (const [b, w, nA, nB, re] of [[sp, 12, 4, 12, /n = 4 whole plots per level\)\. Right: by nitrogen, each dot one subplot \(n = 12 subplots per level\)/], [st, 18, 3, 3, /Each dot is the mean of one strip \(n = 3 strips per level\)/]]) {
    const r = await run(b), x = { T: b.id, names: { trt: b.unit.design.trt, f2: b.unit.design.factor2 }, D: { measure: 'Yield', unitShort: 'g' }, rows: b.unit.rows, plots: b.unit.n };
    const pn = B.panelsOf(x, r.input.groups, A);
    assert.ok(pn, b.id + ': two panels');
    assert.ok(pn[0].every(g => g.values.length === nA) && pn[1].every(g => g.values.length === nB), b.id + ' n per level');
    assert.equal(pn[0].reduce((s, g) => s + g.values.length, 0), w, b.id + ' first-factor units');
    const cap = B.capOf(x, r.input.groups, tr, pn);
    assert.match(cap, re); assert.ok(!/subject|units/.test(cap), cap);
  }
});

test('polish 3: the split- and strip-plot figure reads each value\'s block and second factor as the hand-over gives them; without them, no figure', async () => {
  /* a level name with the plot name's separator in it: the parts come apart from the hand-over, so the panels are still drawn */
  const sh = splitSheet(); const ni = sh.cols.findIndex(c => c.name === 'Nitrogen'); sh.cols[ni].cells = sh.cols[ni].cells.map(v => v + ' \u00b7 x');
  const b = build(sh), r = await run(b), x = { T: 'split_plot', names: { trt: 'Forage', f2: 'Nitrogen' }, D: { measure: 'Yield', unitShort: 'g' }, rows: b.unit.rows, plots: b.unit.n };
  assert.ok(r.input.groups.every(g => g.blocks.length === g.values.length && g.f2.length === g.values.length), 'block and second factor given apart');
  const pn = B.panelsOf(x, r.input.groups, A);
  assert.ok(pn && pn[0].every(g => g.values.length === 4) && pn[1].every(g => g.values.length === 12), 'panels from the parts given');
  /* no parts given and a plot name that does not part cleanly, or no engine: no panels, so no figure and no legend */
  const bare = r.input.groups.map(g => ({ name: g.name, values: g.values, holders: g.holders }));
  assert.equal(B.panelsOf(x, bare, A), null); assert.equal(B.panelsOf(x, r.input.groups, null), null);
  assert.deepEqual(B.figureOf(x, bare, tr, {}, {}, 420, 300, A), { none: true });
  assert.deepEqual(B.figureOf(Object.assign({}, x, { T: 'strip_plot' }), r.input.groups, tr, {}, {}, 420, 300, null), { none: true });
});
