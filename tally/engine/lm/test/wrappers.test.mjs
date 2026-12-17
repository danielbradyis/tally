// Wrappers over the linear-model core against the reference cases (numbers from R, NumPy,
// SciPy, statsmodels; no code taken). Each case to its own stated tolerance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createWrappers } from '../wrappers.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const R = '../../../docs/research/2026-11-16 R reference values/';
const load = p => JSON.parse(readFileSync(here(p), 'utf8')).cases;
const cases = new Map([...load(R + 'refs-2.json'), ...load('../../../docs/research/2026-11-followup/reference-values.json')].map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const w = createWrappers({ la, dist: await loadDist() });

const tolOf = (c, key) => ({ rel: c.tol?.relByField?.[key] ?? c.tol?.rel ?? 1e-9, abs: c.tol?.abs ?? 1e-12 });
const close = (got, want, t) => Number.isFinite(got) && Math.abs(got - want) <= t.abs + t.rel * Math.abs(want);
let checked = 0;
function check(id, got, only) {
  const c = cases.get(id), bad = [];
  for (const [key, value] of Object.entries(got)) {
    assert.ok(key in c.expect, id + ': no expected value named ' + key);
    checked++;
    if (!close(value, c.expect[key], tolOf(c, key))) bad.push(`${key}: got ${value}, expected ${c.expect[key]}`);
  }
  if (only) for (const key of only) assert.ok(key in got, id + ': ' + key + ' not compared');
  assert.deepEqual(bad, [], id);
}
const wrong = (id, got) => { const c = cases.get(id); return Object.entries(got).filter(([k, v]) => !close(v, c.expect[k], tolOf(c, k))).length; };

test('G1.anova.1: one-way ANOVA (arrays of groups)', () => {
  const r = w.oneWay(cases.get('G1.anova.1').args[0]);
  check('G1.anova.1', { F: r.F, p: r.p });
  assert.deepEqual(r.groups.map(g => g.n), [7, 8, 6]);
  assert.equal(r.between.df, 2); assert.equal(r.within.df, 18);
});

test('G1.twoWay: factorial ANOVA, Type II and Type III (unbalanced 2 x 3)', () => {
  for (const [id, type] of [['G1.twoWay.type2', 2], ['G1.twoWay.type3', 3]]) {
    const r = w.factorial(cases.get(id).args[0], { factors: ['geno', 'treat'], type });
    const got = {};
    for (const t of ['geno', 'treat', 'geno:treat']) { got[t + '.SS'] = r.terms[t].ss; got[t + '.F'] = r.terms[t].F; got[t + '.p'] = r.terms[t].p; }
    check(id, got);
  }
});

test('G1.rcbd.1: randomised complete block (block fixed)', () => {
  const r = w.rcbd(cases.get('G1.rcbd.1').args[0], { trt: 'trt', block: 'block' });
  check('G1.rcbd.1', { 'trt.F': r.trt.F, 'trt.p': r.trt.p, 'block.F': r.block.F, 'block.p': r.block.p, MSE: r.mse, 'trt.SS': r.trt.ss });
  assert.equal(r.trt.df, 3); assert.equal(r.dfResidual, 12);
});

test('G1.latinSquare.1: Latin square', () => {
  const r = w.latinSquare(cases.get('G1.latinSquare.1').args[0]);
  check('G1.latinSquare.1', { 'trt.F': r.trt.F, 'trt.p': r.trt.p, 'row.F': r.row.F, 'col.F': r.col.F, MSE: r.mse });
  assert.equal(r.dfResidual, 12);
});

test('G7.ancova.1: ANCOVA, slopes, adjusted means', () => {
  const r = w.ancova(cases.get('G7.ancova.1').args[0], { group: 'g', covariate: 'x' });
  const got = { 'g.F': r.group.F, 'g.p': r.group.p, 'x.F': r.covariate.F, 'x.p': r.covariate.p, slope: r.slope, 'slopes.F': r.slopes.F, 'slopes.p': r.slopes.p };
  r.adjustedMeans.forEach((m, i) => { got['adjMean.' + i] = m.estimate; got['adjMean.se.' + i] = m.se; });
  check('G7.ancova.1', got);
});

test('G1.tost.1: TOST, Welch, margins -0.5 and 0.5; intervals at 90 and 95%', () => {
  const [x, y, o] = cases.get('G1.tost.1').args, r = w.tost(x, y, { margin: o.margin, welch: o.welch });
  check('G1.tost.1', {
    diff: r.diff, df: r.df, 't.lower': r.tLower, 't.upper': r.tUpper, 'p.lower': r.pLower, 'p.upper': r.pUpper, 'p.tost': r.pTost,
    'ci90.lo': r.ci90.lower, 'ci90.hi': r.ci90.upper, 'ci95.lo': r.ci95.lower, 'ci95.hi': r.ci95.upper,
  });
  assert.equal(r.equivalent, false); // p.tost 0.396
  assert.equal(r.ci.level, 0.95); // clinical is the default
  assert.deepEqual(w.tost(x, y, { margin: o.margin, purpose: 'bioequivalence' }).ci.level, 0.90);
  assert.equal(r.ciAlpha.inside, false);
});

test('G1.crossover.1: 2 x 2 crossover, subjects fixed, log scale', () => {
  const r = w.crossover2x2(cases.get('G1.crossover.1').args[0]);
  check('G1.crossover.1', {
    'diff.log': r.diff, se: r.se, df: r.df, ratio: r.ratio, 'ratio.ci90.lo': r.ratioCi.lower, 'ratio.ci90.hi': r.ratioCi.upper,
    'p.treatment': r.pTreatment, 'period.est': r.period.estimate, 'p.period': r.period.p, cvWithin: r.cvWithin,
    'carryover.t': r.carryover.t, 'carryover.p': r.carryover.p,
  });
  assert.deepEqual(r.sequenceSizes, [6, 6]);
});

test('deliberate errors fail: TOST with the wrong margin; Type II given as Type III; swapped crossover labels', () => {
  const [x, y, o] = cases.get('G1.tost.1').args, r = w.tost(x, y, { margin: [-0.4, 0.5], welch: o.welch });
  assert.ok(wrong('G1.tost.1', { 'p.lower': r.pLower, 't.lower': r.tLower }) === 2);
  const d = cases.get('G1.twoWay.type2').args[0], t3 = w.factorial(d, { factors: ['geno', 'treat'], type: 3 });
  assert.ok(wrong('G1.twoWay.type2', { 'geno.SS': t3.terms.geno.ss, 'treat.SS': t3.terms.treat.ss }) >= 1);
  const c = w.crossover2x2(cases.get('G1.crossover.1').args[0], { test: 'R', reference: 'T' });
  assert.ok(wrong('G1.crossover.1', { 'diff.log': c.diff }) === 1);
});

test('refusals: not a Latin square, an incomplete block, bad margin, one value per group, non-positive on the log scale', () => {
  const sq = cases.get('G1.latinSquare.1').args[0], bad = { ...sq, trt: sq.trt.map((v, i) => (i === 0 ? 'D' : v)) };
  assert.throws(() => w.latinSquare(bad), /wrappers:/);
  const rc = cases.get('G1.rcbd.1').args[0];
  assert.throws(() => w.rcbd({ block: rc.block.slice(1), trt: rc.trt.slice(1), y: rc.y.slice(1) }), /wrappers:/);
  assert.throws(() => w.tost([1, 2, 3], [1, 2, 4], { margin: [1, -1] }), /wrappers:/);
  assert.throws(() => w.tost([1], [1, 2, 4], { margin: [-1, 1] }), /wrappers:/);
  const cx = cases.get('G1.crossover.1').args[0];
  assert.throws(() => w.crossover2x2({ ...cx, y: cx.y.map((v, i) => (i === 0 ? 0 : v)) }), /wrappers:/);
  assert.throws(() => w.crossover2x2({ subject: [1,1,2,2,3,3,4,4,5], sequence: ['A','A','A','A','B','B','B','B','B'], period: [1,2,1,2,1,2,1,2,1], treatment: ['T','R','T','R','R','T','R','T','T'], y: [5,6,7,8,9,5,4,3,2] }), /one value in each/);
  assert.throws(() => w.tost([2, 2, 2], [2, 2, 2], { margin: [-1, 1] }), /no spread/);
  assert.throws(() => w.crossover2x2({ ...cx, treatment: cx.treatment.map((v, i) => (i === 0 ? 'X' : v)) }), /wrappers:/);
});

test('counted: values compared', () => { assert.ok(checked >= 60, 'compared ' + checked); });
