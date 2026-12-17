// Marginal means and contrasts against reference numbers (R emmeans, NumPy, SciPy,
// statsmodels; numbers only, no code taken). Run: node --test test/*.test.mjs (both test files).
// refs-step2 and refs-2 cases to their own stated tolerances; emm-refs.json (hand-made
// unbalanced designs, numbers from R 4.3.3 emmeans 1.10.0) to its stated 1e-9 relative.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../lm.mjs';
import { createEmm, adjustP, polyContrasts, ADJUSTMENTS } from '../emm.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const json = p => JSON.parse(readFileSync(here(p), 'utf8'));
const R = '../../../docs/research/2026-11-16 R reference values/';
const cases = new Map([...json(R + 'refs-step2.json').cases, ...json(R + 'refs-2.json').cases].map(c => [c.id, c]));
const refs = json('./emm-refs.json');
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const lm = createLm({ la, dist }), emm = createEmm({ la, dist });

const close = (got, want, t) => Number.isFinite(got) && Math.abs(got - want) <= t.abs + t.rel * Math.abs(want);
const tolOf = (c, key) => ({ rel: c.tol?.relByField?.[key] ?? c.tol?.rel ?? 1e-9, abs: c.tol?.abs ?? 1e-12 });
function misses(id, got) {
  const c = cases.get(id), out = [];
  for (const [key, value] of Object.entries(got)) {
    assert.ok(key in c.expect, id + ': no expected value named ' + key);
    if (!close(value, c.expect[key], tolOf(c, key))) out.push(`${key}: got ${value}, expected ${c.expect[key]}`);
  }
  return out;
}
const covered = [];
let rCount = 0;
function check(id, got) {
  assert.deepEqual(misses(id, got), [], id);
  covered.push(`${id}: ${Object.keys(got).length} of ${Object.keys(cases.get(id).expect).length} values`);
}
after(() => console.log('Reference values checked\n  ' + covered.join('\n  ') + `\n  emm-refs.json (R emmeans): ${rCount} values`));

// Rows of ours against a block { field: [values] } of emm-refs.json; null in R means not estimable.
function missesR(label, rows, want, map = {}) {
  const out = [];
  for (const [field, value] of Object.entries(want)) {
    const values = Array.isArray(value) ? value : [value]; // a single number is stored bare
    assert.equal(values.length, rows.length, label + ': number of rows');
    values.forEach((v, i) => {
      const got = rows[i][map[field] || field];
      if (v === null ? !Number.isNaN(got) : !close(got, v, refs.tol)) out.push(`${label}.${field}[${i}]: got ${got}, expected ${v}`);
      rCount++;
    });
  }
  return out;
}
const checkR = (label, rows, want, map) => assert.deepEqual(missesR(label, rows, want, map), [], label);
const checkP = (label, rows, want) => checkR(label, rows, { pAdjusted: want });
const stack = groups => ({ g: groups.flatMap((v, i) => v.map(() => 'g' + i)), y: groups.flat() });

test('polynomial trend contrasts: C3.18.trend.1 and 2 (coefficients, estimate, se, t, p, ss)', () => {
  for (const id of ['C3.18.trend.1', 'C3.18.trend.2']) {
    const c = cases.get(id), a = c.args;
    const f = lm.fit({ response: 'y', terms: ['g'] }, stack(a.groups));
    const names = ['linear', 'quadratic', 'cubic', 'quartic'].filter(n => (n + '.estimate') in c.expect);
    const res = emm.contrast(emm.emmeans(f, 'g'), 'poly', { scores: a.scores, maxDegree: names.length });
    const got = {};
    res.rows.forEach(r => {
      assert.ok(names.includes(r.contrast));
      r.coefficients.forEach((v, i) => { got[`${r.contrast}.coef.${i}`] = v; });
      Object.assign(got, { [r.contrast + '.estimate']: r.estimate, [r.contrast + '.se']: r.se, [r.contrast + '.t']: r.t, [r.contrast + '.p']: r.p, [r.contrast + '.ss']: r.ss });
    });
    for (const key of Object.keys(got)) if (!(key in c.expect)) delete got[key];
    check(id, got);
  }
});

test('custom contrasts with the Scheffe adjustment: C5.14 (estimate, se, F, p)', () => {
  const c = cases.get('C5.14.scheffe.1');
  const f = lm.fit({ response: 'y', terms: ['g'] }, stack(c.args.groups));
  const res = emm.contrast(emm.emmeans(f, 'g'), c.args.contrasts, { adjust: 'scheffe' });
  const got = {};
  res.rows.forEach(r => {
    assert.equal(r.scheffeRank, 3);
    Object.assign(got, { [r.contrast + '.estimate']: r.estimate, [r.contrast + '.se']: r.se, [r.contrast + '.F']: r.t ** 2 / r.scheffeRank, [r.contrast + '.p']: r.pAdjusted,
      [r.contrast + '.lower']: r.lowerAdjusted, [r.contrast + '.upper']: r.upperAdjusted });
    assert.ok(r.lower > r.lowerAdjusted && r.upper < r.upperAdjusted); // the simultaneous interval is wider than the unadjusted one
  });
  got.criticalS = res.rows[0].critical;
  check('C5.14.scheffe.1', got);
});

test('adjusted means at the covariate mean: G7.ancova (means and standard errors)', () => {
  const d = cases.get('G7.ancova.1').args[0];
  const m = emm.emmeans(lm.fit({ response: 'y', terms: ['g', 'x'] }, d), 'g');
  const got = {};
  m.rows.forEach((r, i) => { got['adjMean.' + i] = r.estimate; got['adjMean.se.' + i] = r.se; });
  check('G7.ancova.1', got);
  assert.ok(Math.abs(m.covariates.x - d.x.reduce((s, v) => s + v, 0) / d.x.length) < 1e-12);
});

test('C4.3 crossover: T minus R is estimable though the formulation means are not', () => {
  const a = cases.get('C4.3.abe.1').args, n = a.sequence.length, d = { subject: [], sequence: [], period: [], formulation: [], y: [] };
  for (let i = 0; i < n; i++) for (const p of [1, 2]) {
    d.subject.push('s' + String(i + 1).padStart(2, '0')); d.sequence.push(a.sequence[i]); d.period.push('p' + p);
    d.formulation.push(a.sequence[i][p - 1]); d.y.push(Math.log(a['period' + p][i]));
  }
  const f = lm.fit({ response: 'y', terms: ['sequence', 'subject', 'period', 'formulation'] }, d);
  const m = emm.emmeans(f, 'formulation'); // R, T
  assert.ok(m.rows.every(r => !r.estimable && Number.isNaN(r.estimate))); // subjects sit in one sequence only
  const r = emm.contrast(m, { 'T - R': [-1, 1] }).rows[0];
  assert.ok(r.estimable);
  check('C4.3.abe.1', { logDifference: r.estimate, se: r.se, df: r.df, 'p.formulation': r.p, 'F.formulation': r.t ** 2 });
});

const U1 = refs.U1, U2 = refs.U2, U3 = refs.U3;
const fit1 = lm.fit({ response: 'y', terms: ['A', 'B', 'A:B', 'x'] }, U1.data);
const fit2 = lm.fit({ response: 'y', terms: ['A', 'B', 'C', 'A:B'], factors: { A: ['lo', 'mid', 'hi'], C: true } }, U2.data);

test('unbalanced 3 x 2 with a covariate against R emmeans: means, intervals, weightings', () => {
  const eA = emm.emmeans(fit1, 'A');
  assert.equal(eA.weights, 'equal');
  assert.deepEqual(eA.averagedOver, ['B']);
  checkR('U1.A.equal', eA.rows, U1['A.equal']);
  checkR('U1.A.prop', emm.emmeans(fit1, 'A', { weights: 'proportional' }).rows, U1['A.prop']);
  checkR('U1.AB', emm.emmeans(fit1, ['A', 'B']).rows, U1.AB);
  checkR('U1.B.at3', emm.emmeans(fit1, 'B', { at: { x: 3 } }).rows, U1['B.at3']);
  checkR('U1.B.prop', emm.emmeans(fit1, ['B'], { weights: 'proportional' }).rows, U1['B.prop']);
  checkR('U1.A.level90', emm.emmeans(fit1, 'A', { level: 0.9 }).rows, U1['A.level90']);
  checkR('U1.overall', emm.emmeans(fit1, []).rows, U1.overall);
  // the order of `specs` sets the order of the rows: B fastest here
  const eBA = emm.emmeans(fit1, ['B', 'A']).rows, eAB = emm.emmeans(fit1, ['A', 'B']).rows;
  assert.deepEqual(eBA.map(r => r.label), ['b1 a1', 'b2 a1', 'b1 a2', 'b2 a2', 'b1 a3', 'b2 a3']);
  assert.equal(eBA[1].estimate, eAB[3].estimate);
});

test('unbalanced 3 x 2 against R emmeans: pairwise, control, polynomial, custom, by, adjustments', () => {
  const eA = emm.emmeans(fit1, 'A'), pairs = emm.contrast(eA, 'pairwise');
  assert.deepEqual(pairs.rows.map(r => r.contrast), ['a1 - a2', 'a1 - a3', 'a2 - a3']);
  checkR('U1.pairs', pairs.rows, U1.pairs);
  checkR('U1.pairs.ci', pairs.rows, U1['pairs.ci']);
  for (const a of ['holm', 'bonferroni', 'sidak', 'scheffe']) checkP('U1.pairs.' + a, emm.contrast(eA, 'pairwise', { adjust: a }).rows, U1['pairs.' + a]);
  checkR('U1.ctrl1', emm.contrast(eA, 'trt.vs.ctrl').rows, U1.ctrl1);
  checkR('U1.ctrl2', emm.contrast(eA, 'trt.vs.ctrl', { ref: 'a2' }).rows, U1.ctrl2);
  assert.deepEqual(emm.contrast(eA, 'trt.vs.ctrl', { refIndex: 1 }).rows.map(r => r.contrast), ['a1 - a2', 'a3 - a2']);
  checkP('U1.ctrl1.sidak', emm.contrast(eA, 'trt.vs.ctrl', { adjust: 'sidak' }).rows, U1['ctrl1.sidak']);
  const poly = emm.contrast(eA, 'poly');
  checkR('U1.poly', poly.rows, U1.poly);
  checkR('U1.poly124', emm.contrast(eA, 'poly', { scores: [1, 2, 4] }).rows, U1.poly124);
  // emmeans' own "poly" uses whole-number coefficients: t and p do not depend on the scale
  checkR('U1.polyInt', poly.rows, { t: U1.polyInt.t, p: U1.polyInt.p, df: U1.polyInt.df });
  checkR('U1.custom', emm.contrast(eA, { c: [1, -0.5, -0.5] }).rows, U1.custom);
  const eAB = emm.emmeans(fit1, ['A', 'B']);
  const by = emm.contrast(eAB, 'pairwise', { by: 'B' });
  assert.deepEqual(by.rows.map(r => r.by.B), ['b1', 'b1', 'b1', 'b2', 'b2', 'b2']);
  checkR('U1.byB', by.rows, U1.byB);
  for (const a of ['holm', 'sidak', 'scheffe']) checkP('U1.byB.' + a, emm.contrast(eAB, 'pairwise', { by: ['B'], adjust: a }).rows, U1['byB.' + a]);
  checkR('U1.prop.pairs', emm.contrast(emm.emmeans(fit1, 'A', { weights: 'proportional' }), 'pairwise').rows, U1['prop.pairs']);
});

test('three factors, unbalanced, against R emmeans: averaging over two factors', () => {
  checkR('U2.A.equal', emm.emmeans(fit2, 'A').rows, U2['A.equal']);
  checkR('U2.A.prop', emm.emmeans(fit2, 'A', { weights: 'proportional' }).rows, U2['A.prop']);
  checkR('U2.AC.equal', emm.emmeans(fit2, ['A', 'C']).rows, U2['AC.equal']);
  checkR('U2.AC.prop', emm.emmeans(fit2, ['A', 'C'], { weights: 'proportional' }).rows, U2['AC.prop']);
  const eC = emm.emmeans(fit2, 'C', { weights: 'proportional' });
  assert.deepEqual(eC.averagedOver, ['A', 'B']);
  checkR('U2.C.prop', eC.rows, U2['C.prop']);
  checkR('U2.pairsC', emm.contrast(eC, 'pairwise').rows, U2.pairsC);
  checkP('U2.pairsC.sidak', emm.contrast(eC, 'pairwise', { adjust: 'sidak' }).rows, U2['pairsC.sidak']);
  checkR('U2.polyA', emm.contrast(emm.emmeans(fit2, 'A'), 'poly').rows, U2.polyA);
});

test('an empty cell: means that cannot be estimated are NaN and flagged, as in R (NA)', () => {
  const f = lm.fit({ response: 'y', terms: ['A', 'B', 'A:B'] }, U3.data);
  assert.equal(f.aliased.length, 1);
  const eA = emm.emmeans(f, 'A'), eAB = emm.emmeans(f, ['A', 'B']);
  checkR('U3.A', eA.rows, U3.A);
  assert.deepEqual(eA.rows.map(r => r.estimable), [true, true, false]);
  checkR('U3.B', emm.emmeans(f, 'B').rows, U3.B);
  checkR('U3.AB', eAB.rows, U3.AB);
  checkR('U3.byB', emm.contrast(eAB, 'pairwise', { by: 'B' }).rows, U3.byB);
  // Holm within each group counts only the contrasts that exist
  checkP('U3.byB.holm', emm.contrast(eAB, 'pairwise', { by: 'B', adjust: 'holm' }).rows, U3['byB.holm']);
});

test('deliberate error: equal and proportional weights differ when unbalanced, agree when balanced', () => {
  const equal = emm.emmeans(fit1, 'A').rows, prop = emm.emmeans(fit1, 'A', { weights: 'proportional' }).rows;
  // each weighting fails the other's reference values
  assert.ok(missesR('swap', prop, { estimate: U1['A.equal'].estimate }).length >= 2);
  assert.ok(missesR('swap', equal, { estimate: U1['A.prop'].estimate }).length >= 2);
  assert.ok(missesR('swap', emm.emmeans(fit2, 'A', { weights: 'proportional' }).rows, { estimate: U2['A.equal'].estimate, se: U2['A.equal'].se }).length >= 4);
  assert.ok(equal.some((r, i) => Math.abs(r.estimate - prop[i].estimate) > 1e-3));
  // a pairwise difference given the wrong way round, or Holm given as Bonferroni, is caught
  const pairs = emm.contrast(emm.emmeans(fit1, 'A'), 'pairwise').rows;
  assert.ok(missesR('swap', pairs.map(r => ({ estimate: -r.estimate })), { estimate: U1.pairs.estimate }).length === 3);
  assert.ok(missesR('swap', emm.contrast(emm.emmeans(fit1, 'A'), 'pairwise', { adjust: 'bonferroni' }).rows, { pAdjusted: U1['pairs.holm'] }).length >= 1);
  // balanced: the same y pattern in every cell count
  const bal = { A: [], B: [], y: [] };
  for (const a of ['p', 'q', 'r']) for (const b of ['u', 'v']) for (let i = 0; i < 3; i++) { bal.A.push(a); bal.B.push(b); bal.y.push(a.charCodeAt(0) * 0.5 + (b === 'v' ? 2 : 0) + ((i * 7 + a.charCodeAt(0)) % 5) * 0.3); }
  const fb = lm.fit({ response: 'y', terms: ['A', 'B', 'A:B'] }, bal);
  const e1 = emm.emmeans(fb, 'A').rows, e2 = emm.emmeans(fb, 'A', { weights: 'proportional' }).rows;
  e1.forEach((r, i) => { assert.ok(Math.abs(r.estimate - e2[i].estimate) < 1e-12); assert.ok(Math.abs(r.se - e2[i].se) < 1e-12); });
});

test('adjustments: computed ones by hand; Tukey and Dunnett need the mvt module', () => {
  const p = [0.01, 0.04, 0.03, NaN];
  assert.deepEqual(adjustP(p, 'bonferroni').slice(0, 3), [0.03, 0.12, 0.09]);
  const holm = adjustP(p, 'holm');
  [0.03, 0.06, 0.06].forEach((v, i) => assert.ok(Math.abs(holm[i] - v) < 1e-15));
  const sidak = adjustP(p, 'sidak');
  [1 - 0.99 ** 3, 1 - 0.96 ** 3, 1 - 0.97 ** 3].forEach((v, i) => assert.ok(Math.abs(sidak[i] - v) < 1e-15));
  assert.ok(Number.isNaN(holm[3]) && Number.isNaN(sidak[3]));
  assert.deepEqual(adjustP([0.5, 0.9], 'holm'), [1, 1]);
  assert.throws(() => adjustP(p, 'tukey'), /only/);
  assert.equal(ADJUSTMENTS.tukey.needs, 'tukey_sf');
  const eA = emm.emmeans(fit1, 'A');
  for (const a of ['tukey', 'dunnett']) { // no mvt module: unavailable, p-values NaN, the unadjusted ones intact
    const res = emm.contrast(eA, a === 'tukey' ? 'pairwise' : 'trt.vs.ctrl', { adjust: a });
    assert.equal(res.adjustAvailable, false);
    assert.ok(res.rows.every(r => Number.isNaN(r.pAdjusted) && Number.isFinite(r.p) && Number.isNaN(r.lowerAdjusted)));
  }
});

test('polynomial coefficients and refusals', () => {
  const c = polyContrasts([1, 2, 3, 4]);
  const want = [[-3, -1, 1, 3].map(v => v / Math.sqrt(20)), [1, -1, -1, 1].map(v => v / 2), [-1, 3, -3, 1].map(v => v / Math.sqrt(20))];
  c.forEach((v, d) => v.forEach((u, i) => assert.ok(Math.abs(u - want[d][i]) < 1e-14)));
  assert.throws(() => polyContrasts([1, 1, 2]), /differ/);
  const eA = emm.emmeans(fit1, 'A');
  assert.throws(() => emm.emmeans(fit1, 'x'), /not a factor/);
  assert.throws(() => emm.emmeans(fit1, 'A', { weights: 'flat' }), /weights/);
  assert.throws(() => emm.emmeans(fit1, 'A', { at: { z: 1 } }), /not a covariate/);
  assert.throws(() => emm.emmeans(fit1, 'A', { level: 1 }), /level/);
  assert.throws(() => emm.contrast(eA, { c: [1, -1] }), /needs 3 numbers/);
  assert.throws(() => emm.contrast(eA, 'pairwise', { by: 'B' }), /not one of/);
  assert.throws(() => emm.contrast(eA, 'pairwise', { adjust: 'fdr' }), /unknown adjustment/);
  assert.throws(() => emm.contrast(eA, 'trt.vs.ctrl', { ref: 'zz' }), /control/);
  assert.throws(() => emm.contrast(eA, 'helmert'), /unknown contrast/);
  assert.throws(() => emm.contrast(eA, 'trt.vs.ctrl', { ref: 'a2', refIndex: 0 }), /not both/);
  assert.throws(() => emm.contrast(eA, 'trt.vs.ctrl', { refIndex: 3 }), /position/);
  // a numeric level is matched as a label, never as a position (reviewer, round 1)
  const fn = lm.fit({ response: 'y', terms: ['C'], factors: { C: true } }, U2.data);
  const cn = emm.contrast(emm.emmeans(fn, 'C'), 'trt.vs.ctrl', { ref: 2 }).rows;
  assert.deepEqual(cn.map(r => r.contrast), ['1 - 2', '3 - 2']);
  assert.ok(Math.abs(cn[0].estimate + fn.coef('C2').estimate) < 1e-12);
  // groups of one mean are passed over; nothing at all to compare is refused
  const eAB = emm.emmeans(fit1, ['A', 'B']);
  assert.throws(() => emm.contrast(eAB, 'pairwise', { by: ['A', 'B'] }), /nothing to compare/);
  // without a distribution: estimates stand, p and limits are NaN
  const bare = createEmm({ la });
  const r = bare.contrast(bare.emmeans(fit1, 'A'), 'pairwise').rows[0];
  assert.ok(Number.isFinite(r.estimate) && Number.isFinite(r.t) && Number.isNaN(r.p) && Number.isNaN(r.lower));
});
