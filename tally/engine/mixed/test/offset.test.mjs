// A response far from zero or in a very large or small unit (job mixed-offset, 25 Nov 2026). Found wrong in
// finished code: y + 1e7 gave a between-group variance of 24.48 for 19.39, y + 1e8 and y x 1e200 gave no fit,
// y x 1e150 was wrong in the fourth digit, all without a warning (docs/jobs/mixed-offset/LOG.md, step 0).
// The realistic case is a date stored as a serial number. A model is the same model in other units, so:
//  1. on existing reference data the fit of y + 1e5, + 1e7, + 1e8, x 1e150, x 1e-150 (and of a covariate moved
//     by 45,000) equals the fit of the data as they were, mapped forward, to 1e-9 (offset-collect.mjs);
//  2. a fresh nested case (larvae in dishes in cages, dates near 45,000) equals R lme4 / pbkrtest / lmerTest
//     (docs/jobs/mixed-offset/make-offset-refs.R -> offset-refs.json) in every variant;
//  3. a result that cannot be written as a double is refused by name, never shown wrong.
// Responses are rounded to 1/64 first so that y + 1e8 is exact in a double and both fits see the same data.
// Run: npm test (from tally/engine/mixed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';
import { shiftDesigns } from './confound-data.mjs';
import { collect, misses, REL } from './offset-collect.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mixed = createMixed({ la, dist: await loadDist() });
const R = JSON.parse(readFileSync(here('r-refs.json'), 'utf8'));
const refDir = '../../../docs/research/2026-11-16 R reference values/';
const stored = new Map(['refs-mixed.json', 'refs-2.json'].flatMap(f => JSON.parse(readFileSync(here(refDir + f), 'utf8')).cases).map(c => [c.id, c]));
const ib = JSON.parse(readFileSync(here('../../../docs/jobs/batch6/refs-batch6-fix-b-heritability.json'), 'utf8')).cases[0].inputs.data;
const jobDir = '../../../docs/jobs/mixed-offset/';
const OD = JSON.parse(readFileSync(here(jobDir + 'offset-data.json'), 'utf8')), OR = JSON.parse(readFileSync(here(jobDir + 'offset-refs.json'), 'utf8'));

const r64 = v => Math.round(v * 64) / 64;
const rounded = (data, cols) => { const o = { ...data }; for (const c of cols) o[c] = data[c].map(r64); return o; };
const move = (data, tr) => { const o = { ...data, y: data.y.map(v => (tr.a || 0) + (tr.b == null ? 1 : tr.b) * v) }; for (const [c, s] of Object.entries(tr.xs || {})) o[c] = data[c].map(v => v + s); return o; };
const label = tr => [tr.b != null && tr.b !== 1 ? `y x ${tr.b}` : null, tr.a ? `y + ${tr.a}` : null, ...Object.entries(tr.xs || {}).map(([c, s]) => `${c} + ${s}`)].filter(Boolean).join(', ');

const Y_MOVES = [{ a: 45000 }, { a: 1e5 }, { a: 1e7 }, { a: 1e8 }, { b: 1e150 }, { b: 1e-150 }, { a: -1e8, b: 0.125 }];
const slopes = { response: 'y', terms: ['day'], random: [{ group: 'subj', slopes: ['day'] }] }, crossed = { response: 'y', terms: ['cond'], random: [{ group: 'subj' }, { group: 'item' }] };
// name, model, data, the covariate to move (or null), profile limits too
const SETS = [
  ['slopes (r-refs.json): y ~ day, (1 + day | subj), REML', slopes, rounded(R.slopes.data, ['y']), 'day', true],
  ['slopes, ML', { ...slopes, method: 'ML' }, rounded(R.slopes.data, ['y']), 'day', false],
  ['slopes, diagonal covariance', { ...slopes, random: [{ group: 'subj', slopes: ['day'], covariance: 'diagonal' }] }, rounded(R.slopes.data, ['y']), null, false],
  ['G2.lmm.kr.1: y ~ group + time, (1 | subj), unbalanced', { response: 'y', terms: ['group', 'time'], random: [{ group: 'subj' }] }, rounded(stored.get('G2.lmm.kr.1').args[0], ['y']), 'time', true],
  ['shift design un_0 (shift-refs.json): y ~ x + arm, (1 + x | holder)', shiftDesigns.un_0.model, rounded(shiftDesigns.un_0.data, ['y', 'x']), 'x', false],
  ['crossed (r-refs.json): y ~ cond, (1 | subj) + (1 | item), dense', crossed, rounded(R.crossed.data, ['y']), null, false],
  ['crossed, supernodal algebra', { ...crossed, algebra: 'supernodal' }, rounded(R.crossed.data, ['y']), null, false],
  ['crossed, ML', { ...crossed, method: 'ML' }, rounded(R.crossed.data, ['y']), null, false],
  ['threeLevel (r-refs.json): y ~ trt, (1 | school) + (1 | school:class), nested', { response: 'y', terms: ['trt'], random: [{ group: 'school' }, { group: ['school', 'class'] }] }, rounded(R.threeLevel.data, ['y']), null, false],
  ['incomplete blocks (the reported case): y ~ 1, (1 | genotype) + (1 | block)', { response: 'y', terms: [], intercept: true, random: [{ group: 'g' }, { group: 'b' }] }, { y: ib.y.map(r64), g: ib.G.map(String), b: ib.B.map(String) }, null, true],
];

for (const [name, model, data, xcol, profile] of SETS) test(`moved data give the same model, mapped back, to 1e-9: ${name}`, () => {
  const base = collect(mixed, model, data, { profile });
  assert.equal(base.ok, true, base.reason);
  const moves = [...Y_MOVES, ...(xcol ? [{ xs: { [xcol]: 45000 } }, { a: 1e7, xs: { [xcol]: 45000 } }, { b: 1e100, xs: { [xcol]: 45000 } }] : [])];
  const bad = []; let fits = 0;
  for (const tr of moves) {
    const got = collect(mixed, model, move(data, tr), { profile });
    const m = misses(got, base, tr); fits++;
    if (m.length) bad.push(`${label(tr)}: ${m.length} of the returned numbers differ, first: ${m.slice(0, 4).join(' | ')}`);
  }
  assert.deepEqual(bad, []);
  console.log(`  ${name}: ${fits} moved fits equal the unmoved one (tolerance ${REL})`);
});

// ---- fresh case against R: larvae in dishes in cages, response and covariate dates near 45,000 ----
const oModel = { response: 'y', terms: ['treat', 'x'], random: [{ group: 'cage' }, { group: ['cage', 'dish'] }] };
for (const [vname, v] of Object.entries(OR.variants)) test(`R lme4 / pbkrtest / lmerTest, nested dates (n = ${OR.n}): ${vname}`, () => {
  const out = [], near = (nm, g, w, rel, floor = 0, extra = 0) => { if (!(Number.isFinite(g) && Math.abs(g - w) <= rel * Math.max(Math.abs(w), floor) + extra)) out.push(`${nm}: Tally ${g}, R ${w}`); };
  const d = { ...OD, y: OD.y.map(y => v.a + v.b * y) }, loc = Math.abs(v.a) * 2 ** -50;
  const f = mixed.fit(oModel, d);
  assert.equal(f.ok, true, f.reason);
  // experimental units: every variant sees the same rows, cages and dishes
  assert.equal(f.n, OR.n); assert.equal(f.varcomp[0].levels, OR.cages); assert.equal(f.varcomp[1].levels, OR.dishes); assert.equal(f.dfResidual, OR.n - 3);
  assert.deepEqual(f.names.length, 3);
  const T = 1e-6;
  v.fixef.forEach((w, j) => near(`fixef ${v.names[j]}`, f.coefficients[j] - (j === 0 ? v.a : 0), w - (j === 0 ? v.a : 0), T, v.se[j], j === 0 ? loc : 0));
  assert.ok(f.seAdj, 'the Kenward-Roger covariance is there');
  v.se.forEach((w, j) => near(`se ${j}`, f.se[j], w, T)); v.seAdj.forEach((w, j) => near(`seAdj ${j}`, f.seAdj[j], w, T));
  v.krDf.forEach((w, j) => { near(`KR df ${j}`, f.tests[j].df, w, 1e-5); assert.equal(f.tests[j].method, 'kenward-roger'); near(`KR t ${j}`, f.tests[j].t, v.krT[j], T); near(`KR p ${j}`, f.tests[j].p, v.krP[j], 1e-4); });
  v.satDf.forEach((w, j) => near(`Satterthwaite df ${j}`, mixed.test(f, [f.names.map((_, i) => (i === j ? 1 : 0))], { df: 'satterthwaite' }).ddf, w, 1e-5));
  near('var cage', f.varcomp[0].cov[0][0], v.varCage, T); near('var dish in cage', f.varcomp[1].cov[0][0], v.varDish, T); near('var residual', f.sigma2, v.sigma2, T);
  near('REML criterion', f.criterion, v.remlCrit, 1e-9, 1);
  const re = mixed.ranef(f);
  [[re[0], v.ranefCage], [re[1], v.ranefDish]].forEach(([mine, theirs], k) => {
    const top = Math.max(...theirs.values.map(Math.abs));
    theirs.levels.forEach((lev, i) => { const l = mine.levels.indexOf(lev); assert.ok(l >= 0, `level ${lev}`); near(`BLUP ${k} ${lev}`, mine.values[l][0], theirs.values[i], T, top); });
  });
  const sd = Math.sqrt(v.sigma2);
  v.fittedMinusA.forEach((w, i) => { near(`fitted ${i}`, f.fitted[i] - v.a, w, T, sd, loc); near(`residual ${i}`, f.residuals[i], v.residuals[i], T, sd); });
  const ml = mixed.fit({ ...oModel, method: 'ML' }, d);
  assert.equal(ml.ok, true, ml.reason);
  v.ml.fixef.forEach((w, j) => near(`ML fixef ${j}`, ml.coefficients[j] - (j === 0 ? v.a : 0), w - (j === 0 ? v.a : 0), T, v.ml.se[j], j === 0 ? loc : 0));
  v.ml.se.forEach((w, j) => near(`ML se ${j}`, ml.se[j], w, T));
  near('ML var cage', ml.varcomp[0].cov[0][0], v.ml.varCage, T); near('ML var dish', ml.varcomp[1].cov[0][0], v.ml.varDish, T); near('ML var residual', ml.sigma2, v.ml.sigma2, T);
  near('ML deviance', ml.criterion, v.ml.deviance, 1e-9, 1); near('ML logLik', ml.logLik, v.ml.logLik, 1e-9, 1);
  assert.deepEqual(out, []);
});
test('the R reference was made by the recorded versions', () => { assert.equal(OR.versions.lme4, '1.1.35.1'); assert.equal(OR.versions.pbkrtest, '0.5.2'); });

// ---- beyond the range of a double: refused by name, never a wrong number ----
test('a result that cannot be written as a number is refused by name (y x 1e200, y x 1e-200); y x 1e100 is fitted', () => {
  const model = { response: 'y', terms: [], intercept: true, random: [{ group: 'g' }, { group: 'b' }] }, data = { y: ib.y.map(r64), g: ib.G.map(String), b: ib.B.map(String) };
  const base = collect(mixed, model, data);
  for (const b of [1e200, 1e-200]) { // the variances would be about 1e400 and 1e-400
    const f = mixed.fit(model, move(data, { b }));
    assert.equal(f.ok, false, `y x ${b} must not return numbers`); assert.equal(f.reason, 'result-outside-number-range', `y x ${b}: ${f.reason}`);
    assert.ok(f.detail && typeof f.detail.what === 'string', 'the refusal says which number');
  }
  for (const b of [1e100, 1e-100, 1e153, 1e-153]) assert.deepEqual(misses(collect(mixed, model, move(data, { b })), base, { b }), [], `y x ${b}`);
  // y x 1e150 with the slope covariate at 45,000: the variance of the intercepts at covariate 0 is about 4e8 x 1e300
  const sd = rounded(R.slopes.data, ['y']), f = mixed.fit(slopes, move(sd, { b: 1e150, xs: { day: 45000 } }));
  assert.equal(f.ok, false); assert.equal(f.reason, 'result-outside-number-range'); assert.equal(f.detail.what, 'variance of subj');
});

// ---- no column of ones, but the constant is in the fixed columns (one mean per group): the offset moves every mean ----
test('a model with a mean per group and no intercept: y + 1e7 moves each mean by 1e7 and nothing else', () => {
  const data = rounded(R.threeLevel.data, ['y']), model = { response: 'y', terms: ['trt'], intercept: false, random: [{ group: 'school' }, { group: ['school', 'class'] }] };
  const f0 = mixed.fit(model, data); assert.equal(f0.ok, true, f0.reason);
  assert.equal(f0.names.includes('(Intercept)'), false); assert.equal(f0.names.length, new Set(data.trt).size, 'one mean per group');
  for (const a of [1e7, 1e8]) {
    const f = mixed.fit(model, move(data, { a })); assert.equal(f.ok, true, f.reason);
    const near = (nm, g, w, floor = 0, extra = 0) => assert.ok(Math.abs(g - w) <= REL * Math.max(Math.abs(w), floor) + extra, `y + ${a}, ${nm}: got ${g}, expected ${w}`);
    f0.coefficients.forEach((w, j) => { near(`mean ${j}`, f.coefficients[j] - a, w, f0.se[j], a * 2 ** -50); near(`se ${j}`, f.se[j], f0.se[j]); near(`seAdj ${j}`, f.seAdj[j], f0.seAdj[j]); });
    near('sigma2', f.sigma2, f0.sigma2); near('criterion', f.criterion, f0.criterion);
    f0.varcomp.forEach((v, k) => near(`variance ${k}`, f.varcomp[k].cov[0][0], v.cov[0][0], f0.sigma2));
    f0.residuals.forEach((w, i) => near(`residual ${i}`, f.residuals[i], w, f0.sigma));
    // the difference between two means is tested as before; a mean itself is tested against zero in the new units
    const diff = f0.names.map((_, j) => (j === 0 ? 1 : j === 1 ? -1 : 0)), t0 = mixed.test(f0, [diff]), t1 = mixed.test(f, [diff]);
    near('F of a difference', t1.F, t0.F); near('ddf of a difference', t1.ddf, t0.ddf);
    const one = f0.names.map((_, j) => (j === 0 ? 1 : 0)), s = mixed.test(f, [one], { df: 'satterthwaite' });
    near('F of one mean = (mean / SE)^2', s.F, (f.coefficients[0] / f.se[0]) ** 2);
  }
});

// ---- no intercept and no constant in the fixed columns: only the unit can be taken out, and is ----
test('a line through the origin (no constant among the fixed columns): y x 1e150 and y x 1e-150 map back to 1e-9', () => {
  const data = rounded(R.slopes.data, ['y']), model = { response: 'y', terms: ['day'], intercept: false, random: [{ group: 'subj' }] };
  const base = collect(mixed, model, data); assert.equal(base.ok, true, base.reason);
  for (const b of [1e150, 1e-150, 1024]) assert.deepEqual(misses(collect(mixed, model, move(data, { b })), base, { b }), [], `y x ${b}`);
});

// ---- the other public functions ----
test('evaluate() at a point given in the units of the data: criterion, gradient and Hessian map with the unit', () => {
  const data = rounded(R.slopes.data, ['y']), f0 = mixed.fit(slopes, data), psi = [0.9, 0.2, 0.5, 0.7], e0 = mixed.evaluate(f0, psi);
  const dof = f0.n - f0.p;
  for (const tr of [{ a: 1e8 }, { b: 1e150 }, { b: 1e-150 }, { a: 1e7, b: 8 }]) {
    const b = tr.b == null ? 1 : tr.b, f = mixed.fit(slopes, move(data, tr));
    assert.equal(f.ok, true, `${label(tr)}: ${f.reason}`);
    const e = mixed.evaluate(f, psi.map(v => v * b));
    const near = (nm, g, w, floor) => assert.ok(Math.abs(g - w) <= 1e-9 * Math.max(Math.abs(w), floor), `${label(tr)}, ${nm}: got ${g}, expected ${w}`);
    near('crit', e.crit, e0.crit + 2 * dof * Math.log(b), 1);
    const gTop = Math.max(...e0.g.map(Math.abs)) / b, hTop = Math.max(...e0.H.flat().map(Math.abs)) / (b * b);
    e0.g.forEach((w, i) => near(`g[${i}]`, e.g[i], w / b, gTop));
    e0.H.forEach((r, i) => r.forEach((w, j) => near(`H[${i}][${j}]`, e.H[i][j], w / (b * b), hTop)));
  }
});

test('profile limits with the covariate away from zero: moving the response as well changes nothing but the unit', () => {
  // The intercept of a term whose slope covariate is centred is profiled on the caller's columns (another path of profile()).
  // Its estimate is compared; its two limits are not: that path is unsteady in the 3rd digit whatever the response is,
  // before this job and after (the limit moves with the last binary digit of y: y x 3 against y; open finding with the
  // numbers and a script in docs/jobs/mixed-offset/LOG.md and profile-intercept-unsteady.mjs). Slope and residual: all six.
  const data = move(rounded(R.slopes.data, ['y']), { xs: { day: 20 } }), p0 = mixed.profile(mixed.fit(slopes, data));
  assert.equal(p0.length, 3);
  for (const tr of [{ a: 1e7 }, { a: 1e8 }, { b: 1e100 }, { b: 1e-100 }]) {
    const b = tr.b == null ? 1 : tr.b, p = mixed.profile(mixed.fit(slopes, move(data, tr)));
    p0.forEach((w, i) => {
      assert.equal(p[i].effect, w.effect); assert.equal(p[i].lowerAtZero, w.lowerAtZero); assert.equal(p[i].upperUnbounded, w.upperUnbounded); assert.equal(p[i].outsideNumberRange, undefined);
      for (const [key, pow] of [['sd', 1], ['sdLower', 1], ['sdUpper', 1], ['variance', 2], ['lower', 2], ['upper', 2]]) {
        if (w.effect === '(Intercept)' && key !== 'sd' && key !== 'variance') { assert.ok(p[i][key] > 0 && Number.isFinite(p[i][key]), `${label(tr)}: intercept ${key} ${p[i][key]}`); continue; }
        const want = w[key] * b ** pow;
        assert.ok(Number.isFinite(want) ? Math.abs(p[i][key] - want) <= 1e-6 * Math.abs(want) : p[i][key] === want, `${label(tr)}, ${w.label} ${w.effect} ${key}: got ${p[i][key]}, expected ${want}`);
      }
    });
  }
});

test('compare(): the likelihood-ratio test of two ML fits does not depend on the zero point or the unit', () => {
  const data = rounded(R.slopes.data, ['y']);
  const pair = d => [mixed.fit({ response: 'y', terms: ['day'], method: 'ML', random: [{ group: 'subj' }] }, d), mixed.fit({ ...slopes, method: 'ML' }, d)];
  const c0 = mixed.compare(...pair(data)); assert.equal(c0.ok, true);
  for (const tr of [{ a: 1e7 }, { a: 1e8 }, { b: 1e150 }, { b: 1e-150 }]) {
    const c = mixed.compare(...pair(move(data, tr))); assert.equal(c.ok, true, label(tr)); assert.equal(c.df, c0.df);
    assert.ok(Math.abs(c.chi2 - c0.chi2) <= 1e-9 * Math.max(1, c0.chi2), `${label(tr)}: chi2 ${c.chi2}, expected ${c0.chi2}`);
    assert.ok(Math.abs(c.p - c0.p) <= 1e-8 * c0.p, `${label(tr)}: p ${c.p}, expected ${c0.p}`);
  }
});

test('an aliased fixed column stays aliased and the other numbers map back (y + 1e7)', () => {
  const d0 = rounded(stored.get('G2.lmm.kr.1').args[0], ['y']), data = { ...d0, twice: d0.time.map(v => 2 * v) };
  const model = { response: 'y', terms: ['group', 'time', 'twice'], random: [{ group: 'subj' }] };
  const f0 = mixed.fit(model, data), f = mixed.fit(model, move(data, { a: 1e7 }));
  assert.equal(f0.ok, true, f0.reason); assert.equal(f.ok, true, f.reason);
  assert.equal(f0.aliased.length, 1); assert.deepEqual(f.aliased, f0.aliased);
  f0.coefficients.forEach((w, j) => {
    if (Number.isNaN(w)) { assert.ok(Number.isNaN(f.coefficients[j])); return; }
    assert.ok(Math.abs(f.coefficients[j] - (j === 0 ? 1e7 : 0) - w) <= REL * Math.max(Math.abs(w), f0.se[j]) + (j === 0 ? 1e7 * 2 ** -50 : 0), `coefficient ${j}: ${f.coefficients[j]} against ${w}`);
    assert.ok(Math.abs(f.se[j] - f0.se[j]) <= REL * f0.se[j], `se ${j}`);
  });
  assert.ok(Math.abs(f.sigma2 - f0.sigma2) <= REL * f0.sigma2); assert.ok(Math.abs(f.criterion - f0.criterion) <= REL * Math.abs(f0.criterion));
});
