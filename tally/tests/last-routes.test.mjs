// Job last-routes (6 Dec 2026): the last three routes that ended at "cannot run it yet", from the sheet to the Result page.
// References: tests/last-routes-refs.json (tests/last-routes-refs.py: statsmodels OLS on the holder-period means; statsmodels
// PHReg per control) and engine/results/test/refs-clusteredcat.json "turn" (R nnet::multinom with clubSandwich CR2).
// Run from tally/: node build.mjs && node --test tests/last-routes.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { unitRows } from '../engine/results/units.mjs';
import { chromium, openResult, num, says } from './wire-three-page.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js']) require(web(f));
const H = require(web('handover.js')), Ad = require(web('engine-adapter.js')), Reg = require(web('families/registry.js'));
require(web('families/crossover.js'));
const A = await load(), E = { unitRows: A.unitRows || unitRows };
export const LR = JSON.parse(fs.readFileSync(path.join(here, 'last-routes-refs.json'), 'utf8'));

/* ---- 1. crossover3 with shared holders: one row per fly and period, the vial the holder ---- */
export function heldC3Case(rows = LR.crossover3.rows) {
  return { id: 'crossover3', order: ['A', 'B', 'C'],
    cols: [{ name: 'Fly', cells: rows.map(r => r.fly) }, { name: 'Vial', cells: rows.map(r => r.holder) }, { name: 'Diet', cells: rows.map(r => r.cond) }, { name: 'Period', cells: rows.map(r => String(r.period)) }, { name: 'Weight (mg)', cells: rows.map(r => String(r.y)) }],
    roles: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'date' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: true },
    choice: { factors: 'one', k: 3, summary: 'mean', inTurn: true } };
}
const build = c => H.build({ cols: c.cols, labels: { cols: c.roles, sheet: c.sheet }, chosen: Object.assign({ id: c.id }, c.choice), options: { order: c.order }, engine: E });

test('crossover3, shared holders: planned; one mean per holder and period; the engine equals statsmodels OLS on those means', async () => {
  assert.equal(Reg.of('crossover3').plans({ id: 'crossover3', k: 3, summary: 'mean', inTurn: true, factors: 'one' }, ['A', 'B', 'C']), true);
  assert.equal(Reg.of('crossover3').plans({ id: 'crossover3', k: 3, summary: 'median', factors: 'one' }, ['A', 'B', 'C']), false);
  const b = build(heldC3Case()); assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  assert.equal(b.unit.n, 6); assert.equal(b.unit.averaged, true);
  const r = await Ad.run(A, b); assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  const pr = r.primary.result, C = LR.crossover3, N = ['A', 'B', 'C'];
  for (const q of C.pairs) {
    const e = pr.effect.pairs.find(p => N[p.of[0]] === q.of[0] && N[p.of[1]] === q.of[1]);
    assert.ok(e && Math.abs(e.estimate - q.est) < 1e-9, 'pair ' + q.of);
  }
  /* the standing crossover3 rule, checked by hand (tests/last-routes-refs.py, NumPy): Greenhouse-Geisser epsilon and P; each pair on nu df */
  const GG = C.gg;
  assert.ok(Math.abs(pr.test.epsilon - GG.epsilon) < 1e-9, 'GG epsilon'); assert.ok(Math.abs(pr.test.p - GG.p) < 1e-9, 'GG P');
  for (const q of GG.pairs) {
    const e = pr.effect.pairs.find(p => N[p.of[0]] === q.of[0] && N[p.of[1]] === q.of[1]);
    assert.equal(e.df, q.df, 'pair df'); assert.ok(Math.abs(e.ci[0] - q.ci[0]) < 1e-9 && Math.abs(e.ci[1] - q.ci[1]) < 1e-9, 'pair CI ' + q.of); assert.ok(Math.abs(e.p - q.p) < 1e-9, 'pair P ' + q.of);
  }
  const unc = pr.test.uncorrected || pr.test;
  assert.ok(JSON.stringify(pr.test).includes(String(C.df[1])), 'residual df ' + C.df[1]);
  assert.ok([pr.test.value, unc.value, unc.F].some(v => Math.abs(v - C.F) < 1e-9), 'F');
});

test('crossover3, shared holders: every holder in the same order is refused in words', async () => {
  const one = LR.crossover3.rows.map(r => ({ ...r, cond: 'ABC'[r.period - 1] }));
  const b = build(heldC3Case(one)); assert.equal(b.ok, true);
  const r = await Ad.run(A, b), pr = r.primary && r.primary.result;
  assert.equal(pr && pr.reason, 'condition_confounded_with_period');
  assert.match(Ad.noResultWords(b, r, { one: 'fly', many: 'flies' }, (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)), () => ''), /same order every time/);
});

test('page: crossover3, shared holders: the pairs equal statsmodels, the F is OLS\'s, and the vials are the n', { skip: !chromium && 'no browser' }, async () => {
  const C = LR.crossover3, b = await chromium.launch();
  try {
    const r = await openResult(b, heldC3Case());
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.doesNotMatch(r.after, /cannot run/);
    assert.equal(r.result.primary.test, 'crossover3');
    for (const q of C.pairs) { says(assert, r.after, `${num(Math.abs(q.est), 2)}`, 'pair ' + q.of); assert.ok(r.after.includes(`mean difference, ${q.of[0]} minus ${q.of[1]}: `), 'pair direction ' + q.of); }
    const G2 = C.gg; says(assert, r.after, `(P = ${num(G2.p, 3)})`, 'GG P'); says(assert, r.details, `F(${num(G2.df[0], 2)}, ${num(G2.df[1], 2)}) = ${num(C.F, 2)}`, 'GG F in All the details');   // plain words (6 Dec 2026)
    /* the sentence writes each pair first minus second (the reference's "of" order and sign), and a negative number with a hyphen: read both signs the same */
    const sg = x => (x < 0 ? '\u2212' : '') + num(Math.abs(x), 2);
    for (const q of G2.pairs) says(assert, r.after.replace(/-(?=\d)/g, '\u2212'), `mean difference, ${q.of[0]} minus ${q.of[1]}: ${sg(q.est)} mg, 95% CI ${sg(q.ci[0])} to ${sg(q.ci[1])} mg`, 'pair CI ' + q.of);
    says(assert, r.details, 'mean of each vial in each period', 'the holder means named');
    assert.match(r.details, /n\s?=\s?6, each vial one, not the [a-z]+ in it/);
    says(assert, r.details, `F(${C.df[0]}, ${C.df[1]}) = ${num(C.F, 2)}`, 'uncorrected F');
  } finally { await b.close(); }
});

/* ---- 2. clusteredcat given in turn: R nnet::multinom + clubSandwich CR2 (engine/results/test/refs-clusteredcat.json "turn") ---- */
require(web('families/clustered.js'));
const unbox = o => (Array.isArray(o) ? (o.length === 1 && typeof o[0] !== 'object' ? o[0] : o.map(unbox)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, unbox(v)])) : o);
const TURN = JSON.parse(fs.readFileSync(path.join(here, '..', 'engine', 'results', 'test', 'refs-clusteredcat.json'), 'utf8')).turn.cases;
export function turnCatCase(id) {
  const c = TURN.find(x => x.id === id), d = c.data, K = c.groups.length;
  return { id: 'clusteredcat', order: c.groups.slice(), ref: c,
    cols: [{ name: 'Fly', cells: d.y.map((v, i) => 'f' + (i + 1)) }, { name: 'Vial', cells: d.holder.slice() }, { name: 'Diet', cells: d.g.slice() }, { name: 'Period', cells: d.p.map(v => v.slice(1)) }, { name: 'Wing shape', cells: d.y.slice() }],
    roles: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'date' }, { role: 'measure', sort: 'category' }], sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' },
    choice: { factors: 'one', k: K, cluster: true, inTurn: true, period: true } };
}
for (const id of ['two-conditions-3cat', 'three-conditions-binary']) {
  test(`clusteredcat in turn, ${id}: planned; the hand-over passes the period; each ratio and the main P are R's`, async () => {
    const c = turnCatCase(id), R = c.ref, K = R.groups.length;
    assert.equal(Reg.of('clusteredcat').plans({ id: 'clusteredcat', k: K, cluster: true, inTurn: true, period: true }, c.order), true);
    const b = build(c); assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
    assert.ok(Array.isArray(b.input.period)); assert.equal(b.unit.n, R.G);
    const r = await Ad.run(A, b); assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
    const pr = r.primary.result; assert.equal(pr.analysis, 'clustered_categorical_in_turn');
    for (const row of pr.effect.contrasts) {
      const k = R.levels.indexOf(row.outcome[0]) - 1, a = R.groups.indexOf(row.of[0]) - 1;
      assert.ok(Math.abs(row.logEstimate - R.coef[k][a]) < 1e-6, 'log ratio'); assert.ok(Math.abs(row.se - R.seCr2[k][a]) < 1e-6, 'CR2 se');
    }
    if (K >= 3) { assert.equal(pr.test.method, 'cr2_htz_joint'); assert.ok(Math.abs(pr.test.p - R.htz.p) < 1e-6, 'HTZ p'); }
  });
}
test('page: clusteredcat in turn, three conditions: each ratio with its 95% CI, and the HTZ joint F as the main test', { skip: !chromium && 'no browser' }, async () => {
  const c = turnCatCase('three-conditions-binary'), R = c.ref, b = await chromium.launch();
  try {
    const r = await openResult(b, c);
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.doesNotMatch(r.after, /cannot run/);
    assert.equal(r.result.primary.test, 'clusteredcat');
    says(assert, r.details, 'and the period', 'the period named');
    says(assert, r.details, `F(${R.htz.df1}, ${num(R.htz.df2, 1)}) = ${num(R.htz.F, 2)}`, 'HTZ joint F');
    for (let a = 0; a < 2; a++) { says(assert, r.after, `${num(Math.exp(R.coef[0][a]), 2)} (95% CI`, 'ratio ' + a); says(assert, r.after, `for k2 versus k1 in ${R.groups[a + 1]} against A`, 'group ' + a); }
    assert.match(r.after, /95%\s?CI [0-9.]+ to [0-9.]+/);
  } finally { await b.close(); }
});

/* ---- 3. coxinteraction, the line against each of 2 controls in turn: statsmodels PHReg (Efron) per control (tests/last-routes-refs.py) ---- */
require(web('families/survivalextra.js'));
export function eachControlCase(rows = LR.coxinteraction.rows) {
  return { id: 'coxinteraction', order: ['none', 'drug'],
    cols: [{ name: 'Fly', cells: rows.map((r, i) => 'f' + (i + 1)) }, { name: 'Drug', cells: rows.map(r => r.given) }, { name: 'Line', cells: rows.map(r => r.line) }, { name: 'Days to death', cells: rows.map(r => String(r.time)) }, { name: 'Died', cells: rows.map(r => (r.event ? 'yes' : 'no')) }],
    roles: [{ role: 'id' }, { role: 'given', compare: 'yes' }, { role: 'kind', compare: 'yes' }, { role: 'measure', sort: 'time' }, { role: 'event' }], sheet: { layout: 'long', differs: 'given', together: false },
    choice: { factors: 'two', k: 2, f2: 'strain', f2levels: 3, f2name: 'line', f2names: ['ctrlA', 'ctrlB', 'mut'], controls: 2 } };
}
test('coxinteraction against each control: the hand-over keeps the line last; each control\'s ratio, profile CI and LR P are statsmodels\'; the IUT P is the largest', async () => {
  const c = eachControlCase(), b = build(c); assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  assert.deepEqual(b.options.withinLevels, ['ctrlA', 'ctrlB', 'mut']);
  const r = await Ad.run(A, b); assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  const U = r.primary.result.iut, X = LR.coxinteraction;
  assert.equal(U.line, 'mut'); assert.equal(U.sameWay, X.sameWay);
  for (const e of X.each) {
    const q = U.each.find(v => v.control === e.control);
    assert.ok(Math.abs(q.effect.estimate - e.rhr) < 1e-6, 'ratio ' + e.control);
    assert.ok(Math.abs(q.effect.ci[0] - e.ci[0]) < 1e-4 && Math.abs(q.effect.ci[1] - e.ci[1]) < 1e-4, 'profile CI ' + e.control);
    assert.ok(Math.abs(q.test.p - e.p) < 1e-6, 'LR P ' + e.control);
  }
  assert.ok(Math.abs(U.largestP - X.iutP) < 1e-6);
  /* the rows of the line without a name for it are refused, never guessed */
  const blind = Object.assign({}, c.choice, { f2names: undefined });
  assert.equal(H.build({ cols: c.cols, labels: { cols: c.roles, sheet: c.sheet }, chosen: Object.assign({ id: c.id }, blind), options: { order: c.order }, engine: E }).reason, 'design_not_mapped');
});
test('coxinteraction against each control: when the ratios go different ways, not significant', async () => {
  /* ctrlB's drug arm dies six times sooner: the drug acts more in ctrlB than in the line, so that ratio turns the other way */
  const rows = LR.coxinteraction.rows.map(r => (r.line === 'ctrlB' && r.given === 'drug' ? { ...r, time: Math.round(r.time / 6 * 100) / 100 + 0.01 } : r));
  const b = build(eachControlCase(rows)), r = await Ad.run(A, b), U = r.primary.result.iut;
  const signs = U.each.map(q => Math.sign(Math.log(q.effect.estimate)));
  assert.notEqual(signs[0], signs[1], 'the data go different ways'); assert.equal(U.sameWay, false); assert.equal(r.primary.result.resultClass, 'C0_inconclusive');
});
test('page: coxinteraction against each control: each ratio with its 95% CI, the largest P, the 5% and power words', { skip: !chromium && 'no browser' }, async () => {
  const X = LR.coxinteraction, b = await chromium.launch();
  try {
    const r = await openResult(b, eachControlCase());
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.doesNotMatch(r.after, /cannot run/);
    assert.equal(r.result.primary.test, 'coxinteraction');
    for (const e of X.each) says(assert, r.after, `against ${e.control} ${num(e.rhr, 2)} (95% CI ${num(e.ci[0], 2)} to ${num(e.ci[1], 2)}`, 'ratio ' + e.control);
    says(assert, r.after, 'each at the 5% level without adjustment', 'the 5% words');
    says(assert, r.after, 'falls as controls are added', 'the power words');
    assert.match(r.after, /largest P of the 2 comparisons P = 0\.15/);
  } finally { await b.close(); }
});
test('page: coxinteraction against each control, different ways: "not significant: the effects went in different directions", no largest P', { skip: !chromium && 'no browser' }, async () => {
  const rows = LR.coxinteraction.rows.map(r => (r.line === 'ctrlB' && r.given === 'drug' ? { ...r, time: Math.round(r.time / 6 * 100) / 100 + 0.01 } : r)), b = await chromium.launch();
  try {
    const r = await openResult(b, eachControlCase(rows));
    assert.deepEqual(r.errors, []); says(assert, r.after, 'not significant: the effects went in different directions', 'the words');
    assert.doesNotMatch(r.after, /largest P/);
  } finally { await b.close(); }
});

/* the refusals of these routes: a plain sentence that says what to do, never the key (job last-routes, 6 Dec 2026) */
test('refusals: which_level_is_the_line, two_levels_needed and condition_confounded_with_period are said in words, with what to do', async () => {
  const tr = (t, v) => t.replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)), s = { one: 'fly', many: 'flies' };
  const KEYS = /which_level_is_the_line|two_levels_needed|condition_confounded_with_period|design_not_mapped/;
  /* the line not named: refused by the hand-over */
  const c = eachControlCase(), blind = H.build({ cols: c.cols, labels: { cols: c.roles, sheet: c.sheet }, chosen: Object.assign({ id: c.id }, c.choice, { f2names: undefined }), options: { order: c.order }, engine: E });
  assert.equal(blind.detail.what, 'which_level_is_the_line');
  const w1 = Ad.stopWords(blind, tr, s); assert.doesNotMatch(w1, KEYS); assert.match(w1, /Line has 3 kinds/); assert.match(w1, /Give the line and its controls by name/);
  /* three kinds where the plan has one control */
  const two = H.build({ cols: c.cols, labels: { cols: c.roles, sheet: c.sheet }, chosen: Object.assign({ id: c.id }, c.choice, { controls: 1 }), options: { order: c.order }, engine: E });
  assert.equal(two.detail.what, 'two_levels_needed');
  const w2 = Ad.stopWords(two, tr, s); assert.doesNotMatch(w2, KEYS); assert.match(w2, /Make the kinds in Line the line and its controls only/);
  /* every holder in one order: refused by the engine, said by the adapter */
  const one = LR.crossover3.rows.map(r => ({ ...r, cond: 'ABC'[r.period - 1] })), b = build(heldC3Case(one)), r = await Ad.run(A, b);
  const w3 = Ad.noResultWords(b, r, s, tr, () => ''); assert.doesNotMatch(w3, KEYS); assert.match(w3, /same order every time/); assert.match(w3, /draw the order by lot/);
});
