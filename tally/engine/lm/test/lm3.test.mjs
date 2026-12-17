// emmeans 'cells' and 'outer' weights, the general crossover with missing periods, TOST at the
// model level and the Type III intercept row, against R 4.3.3 (emmeans 1.10.0, car 3.1.2):
// numbers only, lm3-refs.json made by lm3-refs.R. Tolerance 1e-9 relative unless stated.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../lm.mjs';
import { createEmm } from '../emm.mjs';
import { createCrossover } from '../crossover.mjs';
import { createTostLm } from '../tost-lm.mjs';
import { createWrappers } from '../wrappers.mjs';
import { loadDist, loadMvt } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('./lm3-refs.json'), 'utf8')), C = ref.cases, D = ref.data;
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist(), mvt = await loadMvt();
const lm = createLm({ la, dist }), emm = createEmm({ la, dist, mvt });
const cx = createCrossover({ la, dist, mvt }), tl = createTostLm({ la, dist }), wr = createWrappers({ la, dist });
let count = 0;
const close = (a, b, tol) => Number.isFinite(a) && Math.abs(a - b) <= 1e-12 + tol * Math.abs(b);
function same(got, want, label, tol = 1e-9) {
  want = [].concat(want); got = [].concat(got);
  assert.equal(got.length, want.length, label + ': length');
  got.forEach((g, i) => {
    if (want[i] === null) { assert.ok(!Number.isFinite(g), `${label}[${i}]: R gives NA, got ${g}`); return; }
    assert.ok(close(g, want[i], tol), `${label}[${i}]: got ${g}, expected ${want[i]}`);
  });
  count += got.length;
}
const means = (e, r, label) => { same(e.rows.map(x => x.estimate), r.est, label + ' est'); same(e.rows.map(x => x.se), r.se, label + ' se'); if (r.df) same(e.rows.map(x => x.df), r.df, label + ' df'); };
const W = D.w;
const model = { response: 'y', terms: ['A', 'B', 'A:B', 'C', 'x'] };

test('weights equal, proportional, outer, cells: means by A, B, A x C and overall', () => {
  const f = lm.fit(model, W);
  for (const wt of ['equal', 'proportional', 'outer', 'cells']) {
    means(emm.emmeans(f, ['A'], { weights: wt }), C['w.A.' + wt], 'A ' + wt);
    means(emm.emmeans(f, ['B'], { weights: wt }), C['w.B.' + wt], 'B ' + wt);
    means(emm.emmeans(f, ['A', 'C'], { weights: wt }), C['w.AC.' + wt], 'AC ' + wt);
    means(emm.emmeans(f, [], { weights: wt }), C['w.1.' + wt], 'overall ' + wt);
  }
});

test('cells and outer: pairs with Holm, by group, a subset of levels, case weights', () => {
  const f = lm.fit(model, W);
  const pr = emm.contrast(emm.emmeans(f, ['A'], { weights: 'cells' }), 'pairwise', { adjust: 'holm' }), r = C['w.A.cells.pairs'];
  same(pr.rows.map(x => x.estimate), r.est, 'pairs est'); same(pr.rows.map(x => x.se), r.se, 'pairs se'); same(pr.rows.map(x => x.pAdjusted), r.p, 'pairs holm p');
  // B | C with outer: emmeans weights the grid inside each C group; the first factor of specs varies fastest
  const byC = emm.emmeans(f, ['B', 'C'], { weights: 'outer' });
  means(byC, C['w.B.outer.byC'], 'B|C outer');
  means(emm.emmeans(f, ['A'], { weights: 'cells', levels: { B: ['b1', 'b3'] } }), C['w.A.cells.at'], 'cells at');
  means(emm.emmeans(f, ['A'], { weights: 'outer', levels: { B: ['b2', 'b3'] } }), C['w.A.outer.at'], 'outer at');
  const fw = lm.fit({ ...model, weights: 'w' }, W);
  for (const wt of ['outer', 'cells']) means(emm.emmeans(fw, ['A'], { weights: wt }), C['ww.A.' + wt], 'weighted ' + wt);
  assert.throws(() => emm.emmeans(f, ['A'], { weights: 'flat' }), /weights must be/);
});

test('an empty cell: equal not estimable, cells and outer as R', () => {
  const keep = D.keepEmpty, sub = Object.fromEntries(Object.entries(W).map(([k, v]) => [k, v.filter((_, i) => keep[i])]));
  const f = lm.fit({ response: 'y', terms: ['A', 'B', 'A:B', 'C'] }, sub);
  for (const wt of ['equal', 'cells', 'outer']) {
    const e = emm.emmeans(f, ['A'], { weights: wt });
    same(e.rows.map(x => x.estimate), C['we.A.' + wt].est, 'empty ' + wt + ' est', 1e-8); same(e.rows.map(x => x.se), C['we.A.' + wt].se, 'empty ' + wt + ' se', 1e-8);
  }
});

const ctr = (rows, r, label, p = 'p', tol = 1e-9) => {
  same(rows.map(x => x.estimate), r.est, label + ' est', tol); same(rows.map(x => x.se), r.se, label + ' se', tol);
  same(rows.map(x => x.df), r.df, label + ' df'); same(rows.map(x => x.t), r.t, label + ' t', tol); same(rows.map(x => x[p]), r.p, label + ' ' + p, tol);
};
const anovaLike = (a, r, label) => {
  const keys = Object.keys(a.terms);
  assert.deepEqual(keys.map(k => k.replace('carry:', 'carry')), r.term.slice(0, -1), label + ' terms');
  same(keys.map(k => a.terms[k].ss), r.ss.slice(0, -1), label + ' ss'); same(keys.map(k => a.terms[k].df), r.df.slice(0, -1), label + ' df');
  same(keys.map(k => a.terms[k].F), r.F.slice(0, -1), label + ' F', 1e-8); same(keys.map(k => a.terms[k].p), r.p.slice(0, -1), label + ' p', 1e-7);
  same(a.residual.ss, r.ss.at(-1), label + ' residual ss');
};

test('Williams crossover, 7 values missing: no carry-over and with carry-over', () => {
  for (const [nm, carryover] of [['c0', false], ['c1', true]]) {
    const r = cx.fit(D.cx, { reference: 'A', carryover });
    ctr(r.vsReference, C[nm + '.trt'], nm + ' vs A');
    same(r.sigma, C[nm + '.sigma'], nm + ' sigma'); same(r.df, C[nm + '.df'], nm + ' df');
    anovaLike(r.anova, C[nm + '.anova3'], nm + ' type 3');
    const t = cx.fit(D.cx, { reference: 'A', carryover, adjust: 'tukey' });
    ctr(t.pairwise, C[nm + '.pairs'], nm + ' pairs tukey', 'pAdjusted', 1e-6);
    assert.equal(r.subjects, 18); assert.equal(r.incompleteSubjects, 6); assert.equal(r.singleValueSubjects, 1);
    r.vsReference.forEach(x => assert.ok(close(x.ratio, Math.exp(x.estimate), 1e-15)));
  }
  const c = cx.fit(D.cx, { reference: 'A', carryover: true }).carryover;
  same(c.rows.map(x => x.estimate), C['c1.carry'].est, 'carry est'); same(c.rows.map(x => x.se), C['c1.carry'].se, 'carry se'); same(c.rows.map(x => x.p), C['c1.carry'].p, 'carry p', 1e-8);
  same([c.test.F, c.test.df, c.test.p], [C['c1.carryF'].F, C['c1.carryF'].df, C['c1.carryF'].p], 'carry F', 1e-8);
  ctr(cx.fit(D.cx, { reference: 'A', log: false }).vsReference, C['cr.trt'], 'raw scale');
});

test('crossover: carry-over needs the sequence when a period before is missing; refusals', () => {
  const { sequence, ...noSeq } = D.cx;
  assert.throws(() => cx.fit(noSeq, { carryover: true }), /not known/);
  assert.ok(Number.isFinite(cx.fit(noSeq, {}).vsReference[0].estimate)); // no carry-over: sequence not needed
  const dup = { ...D.cx, period: D.cx.period.map((p, i) => (i === 1 ? 1 : p)) };
  assert.throws(() => cx.fit(dup, {}), /two values in one period/);
  assert.throws(() => cx.fit({ ...D.cx, y: D.cx.y.map((v, i) => (i ? v : -1)) }, {}), /above 0/);
  // period labels that are not numbers: carry-over needs their order; with it, the same numbers
  const words = { 1: 'one', 2: 'two', 3: 'three' }, named = { ...D.cx, period: D.cx.period.map(p => words[p]) };
  assert.throws(() => cx.fit(named, { carryover: true }), /order of the periods/);
  const base = cx.fit(D.cx, { reference: 'A', carryover: true }), wn = cx.fit(named, { reference: 'A', carryover: true, periods: ['one', 'two', 'three'] });
  same(wn.vsReference.map(x => x.estimate), base.vsReference.map(x => x.estimate), 'named periods', 1e-12);
  const asText = cx.fit({ ...D.cx, period: D.cx.period.map(String) }, { reference: 'A', carryover: true }); // '1'..'3' as text: numeric order
  same(asText.vsReference.map(x => x.estimate), base.vsReference.map(x => x.estimate), 'text periods', 1e-12);
  assert.throws(() => cx.fit(named, { carryover: true, periods: ['one', 'two'] }), /every period/);
  // 'not-given': no carry-over after a skipped period, so the sequence is not needed
  const ng = cx.fit(noSeq, { reference: 'A', carryover: true, missingPeriod: 'not-given' });
  assert.equal(ng.missingPeriod, 'not-given'); assert.equal(base.missingPeriod, 'not-measured');
  assert.equal(cx.fit(D.cx, { reference: 'A', adjust: 'dunnett' }).pairwiseAdjust, 'tukey');
});

test('2 x 2 crossover with missing periods: as R lm; carry-over refused (aliased)', () => {
  const r = cx.fit(D.c2, { reference: 'R' }), x = C.x2, t = r.vsReference[0];
  same([t.estimate, t.se, t.p, r.df, t.lower, t.upper, r.sigma], [x.est, x.se, x.p, x.df, x.lower, x.upper, x.sigma], '2x2');
  assert.throws(() => cx.fit(D.c2, { reference: 'R', carryover: true }), /carry-over cannot be told apart/);
  // the complete-case 2 x 2 wrapper refuses these data
  assert.throws(() => wr.crossover2x2(D.c2, { reference: 'R', test: 'T' }), /each subject needs one value/);
});

const tostLike = (got, r, margin, label) => {
  same([got.diff, got.se, got.df, got.tLower, got.tUpper, got.pLower, got.pUpper], [r.est, r.se, r.df, r.tLower, r.tUpper, r.pLower, r.pUpper], label);
  same([got.ci90.lower, got.ci90.upper, got.ci95.lower, got.ci95.upper], r.ci90.concat(r.ci95), label + ' ci');
  same(got.pTost, Math.max(r.pLower, r.pUpper), label + ' pTost');
  assert.equal(got.equivalent, Math.max(r.pLower, r.pUpper) < 0.05);
  assert.deepEqual(got.margin, margin);
};

test('TOST: one-sample and paired (R t.test), model level (emmeans equivalence test)', () => {
  const { x, y } = D.tost;
  tostLike(tl.oneSample(x, { margin: [-0.5, 1] }), C['tost.one'], [-0.5, 1], 'one-sample');
  const p = tl.paired(x, y, { margin: [-0.6, 0.4] });
  tostLike(p, C['tost.paired'], [-0.6, 0.4], 'paired');
  same([p.tLower, p.pLower], [C['tost.paired.check'].t, C['tost.paired.check'].p], 'paired t.test');
  assert.equal(p.pairs, x.length);
  const f = lm.fit(model, W), m = C['tost.model'];
  const row = emm.contrast(emm.emmeans(f, ['A']), { 'a2.a1': [-1, 1, 0] }).rows[0];
  const sym = tl.contrast(row, { margin: [-1.5, 1.5] });
  same([sym.diff, sym.se, sym.df], [m.est, m.se, m.df], 'model');
  // emmeans side = 'equivalence': t = (|est| - delta) / se, p its lower tail = the larger one-sided p
  same([(Math.abs(sym.diff) - 1.5) / sym.se, sym.pTost], [m.tEq, m.pEq], 'model equivalence');
  const asym = tl.linear(f, row.l, { margin: [-1, 2.5] });
  same([asym.pLower, asym.pUpper], [m.pLowerAsym, m.pUpperAsym], 'model asymmetric');
  assert.throws(() => tl.oneSample([1], { margin: [-1, 1] }), /two values/);
  assert.throws(() => tl.paired([1, 2], [1], { margin: [-1, 1] }), /same length/);
  assert.throws(() => tl.paired([1, 2, 3], [1, '2', 3], { margin: [-1, 1] }), /y must be finite/);
  assert.throws(() => tl.oneSample([1, 2, 3], { margin: [1, -1] }), /margin/);
  assert.throws(() => tl.oneSample([2, 2, 2], { margin: [-1, 1] }), /no spread/);
});

test('Type III intercept row (car::Anova type 3), with and without case weights', () => {
  for (const [nm, extra] of [['i0', {}], ['iw', { weights: 'w' }]]) {
    const a = lm.anova(lm.fit({ ...model, ...extra }, W), { type: 3, interceptRow: true }), r = C[nm + '.anova3'];
    assert.equal(a.rows[0].term, '(Intercept)'); assert.equal(a.rows.length, r.term.length - 1);
    const rr = r.term.slice(0, -1).map(t => a.row(t)); // car lists A:B last
    same(rr.map(x => x.ss), r.ss.slice(0, -1), nm + ' ss'); same(rr.map(x => x.df), r.df.slice(0, -1), nm + ' df');
    same(rr.map(x => x.F), r.F.slice(0, -1), nm + ' F', 1e-8); same(rr.map(x => x.p), r.p.slice(0, -1), nm + ' p', 1e-7);
  }
  const plain = lm.anova(lm.fit(model, W), { type: 3 });
  assert.notEqual(plain.rows[0].term, '(Intercept)'); // off by default: the earlier rows are unchanged
  assert.equal(lm.anova(lm.fit(model, W), { type: 2, interceptRow: true }).rows[0].term, 'A'); // type 3 only
});

test('count', () => { assert.ok(count > 300, 'values compared: ' + count); console.log('lm3 values compared against R:', count); });
