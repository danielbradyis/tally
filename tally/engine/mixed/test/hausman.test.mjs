// Hausman test of fixed against random effects (hausman.mjs, catalogue row 9.2).
// References: (1) docs/research/2026-11-16 R reference values/refs-step2.json, C9.2.re.1 and C9.2.hausmannegative.1
// (NumPy, checked by R 4.3.3 plm: plm 'swar', 'within', phtest) at 1e-8; (2) b6-hausman-refs.json, made by
// docs/jobs/partly-b6-mixed/make_refs_hausman.py (statsmodels OLS on unit dummies, unit means and quasi-demeaned
// columns, NumPy for the test) at 1e-8: the common-variance form, two unbalanced panels (one with a unit of a single
// row and a regressor constant within units), a unit variance estimated at 0. Then rules that always hold and refusals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createPanel } from '../hausman.mjs';
import { createRng } from '../../resampling/rng.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const panel = createPanel({ la, dist });
const stored = JSON.parse(readFileSync(here('../../../docs/research/2026-11-16 R reference values/refs-step2.json'), 'utf8')).cases.filter(c => c.id.startsWith('C9.2.'));
const own = JSON.parse(readFileSync(here('./b6-hausman-refs.json'), 'utf8')).cases;
const REL = 1e-8;
let compared = 0;
const near = (got, want, label, rel = REL) => {
  compared++;
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  assert.ok(Math.abs(got - want) <= rel * Math.abs(want) + 1e-12, `${label}: got ${got}, expected ${want}`);
};
const nearAll = (got, want, label, rel) => { assert.equal(got.length, want.length, label + ' length'); want.forEach((w, i) => near(got[i], w, `${label}[${i}]`, rel)); };
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const opts = { unit: 'unit', response: 'y', regressors: ['x1', 'x2'] };
const run = (data, o = opts) => { const r = panel.hausman(data, o); assert.equal(r.ok, true, JSON.stringify(r)); noBadNumbers(r); return r; };
const A = stored[0].args, NEG = stored[1].args;

test('C9.2.re.1 (R plm): both estimators, variance components, theta and the Hausman test', () => {
  const e = stored[0].expect, r = run(A, { ...opts, time: 'time' });
  nearAll(r.random.coef, [e['re.coef.b0'], e['re.coef.x1'], e['re.coef.x2']], 're.coef');
  nearAll(r.random.se, [e['re.se.b0'], e['re.se.x1'], e['re.se.x2']], 're.se');
  nearAll(r.fixed.coef, [e['fe.coef.x1'], e['fe.coef.x2']], 'fe.coef');
  nearAll(r.fixed.se, [e['fe.se.x1'], e['fe.se.x2']], 'fe.se');
  near(r.random.sigma2.idiosyncratic, e['sigma2.idiosyncratic'], 'sigma2.idiosyncratic');
  near(r.random.sigma2.unit, e['sigma2.unit'], 'sigma2.unit');
  near(r.random.theta, e.theta, 'theta');
  assert.equal(r.hausman.df, e['hausman.df']);
  near(r.hausman.statistic, e['hausman.chi2'], 'hausman.chi2');
  near(r.hausman.p, e['hausman.p'], 'hausman.p');
  assert.equal(r.hausman.positiveDefinite, true);
  assert.equal(r.hausman.reason, undefined);
  assert.deepEqual(r.notes, []);
  assert.deepEqual([r.rows, r.units, r.balanced, r.rowsPerUnit.min, r.rowsPerUnit.max, r.dropped], [100, 20, true, 5, 5, 0]);
});

test('C9.2.hausmannegative.1 (R plm): the difference is not positive definite; this is said, and no absolute value is taken silently', () => {
  const e = stored[1].expect, r = run(NEG, { ...opts, time: 'time' });
  nearAll(r.random.coef, [e['re.coef.b0'], e['re.coef.x1'], e['re.coef.x2']], 're.coef');
  nearAll(r.random.se, [e['re.se.b0'], e['re.se.x1'], e['re.se.x2']], 're.se');
  nearAll(r.fixed.coef, [e['fe.coef.x1'], e['fe.coef.x2']], 'fe.coef');
  nearAll(r.fixed.se, [e['fe.se.x1'], e['fe.se.x2']], 'fe.se');
  near(r.random.sigma2.unit, e['sigma2.unit'], 'sigma2.unit');
  near(r.random.theta, e.theta, 'theta');
  assert.equal(r.hausman.statistic, null);
  assert.equal(r.hausman.p, null);
  assert.equal(r.hausman.positiveDefinite, false);
  assert.equal(r.hausman.reason, 'difference-not-positive-definite');
  assert.equal(r.hausman.df, 2);
  near(r.hausman.quadraticForm, e['hausman.quadraticForm'], 'quadraticForm');
  assert.ok(r.hausman.quadraticForm < 0);
  near(r.hausman.absoluteValue.statistic, e['hausman.chi2Abs'], 'chi2Abs (what plm prints)');
  near(r.hausman.absoluteValue.p, e['hausman.pFromAbs'], 'pFromAbs (what plm prints)');
  assert.ok(r.notes.includes('hausman-difference-not-positive-definite'));
  assert.ok(r.hausman.commonVariance.statistic > 0);
});

for (const c of own) {
  test(`${c.id}: statsmodels and NumPy reference`, () => {
    const e = c.expect, data = c.data ?? stored.find(s => s.id === c.dataFrom).args;
    const r = run(data, { unit: 'unit', response: 'y', regressors: c.regressors });
    assert.deepEqual([r.rows, r.units], [e.rows, e.units]);
    nearAll(r.fixed.coef, e['fe.coef'], 'fe.coef'); nearAll(r.fixed.se, e['fe.se'], 'fe.se');
    nearAll(r.random.coef, e['re.coef'], 're.coef'); nearAll(r.random.se, e['re.se'], 're.se');
    near(r.random.sigma2.idiosyncratic, e['sigma2.idiosyncratic'], 'sigma2.idiosyncratic');
    near(r.random.sigma2.unit, e['sigma2.unit'], 'sigma2.unit');
    near(r.random.thetaRange.min, e.thetaMin, 'theta min'); near(r.random.thetaRange.max, e.thetaMax, 'theta max');
    assert.equal(r.hausman.df, e['hausman.df']);
    assert.equal(r.hausman.positiveDefinite, e['hausman.positiveDefinite']);
    near(r.hausman.quadraticForm, e['hausman.quadraticForm'], 'quadratic form', 1e-7);
    if (e['hausman.positiveDefinite']) { near(r.hausman.statistic, e['hausman.quadraticForm'], 'statistic', 1e-7); near(r.hausman.p, e['hausman.p'], 'p', 1e-7); }
    else { assert.equal(r.hausman.statistic, null); assert.equal(r.hausman.p, null); near(r.hausman.absoluteValue.p, e['hausman.pFromAbs'], 'p from the absolute value', 1e-7); }
    near(r.hausman.commonVariance.statistic, e['common.chi2'], 'common-variance statistic', 1e-7);
    near(r.hausman.commonVariance.p, e['common.p'], 'common-variance p', 1e-7);
  });
}

test('an indefinite difference with a positive quadratic form is still refused (B6.unbalanced.1: 18.09 would pass as a chi-square)', () => {
  const c = own.find(x => x.id === 'B6.unbalanced.1'), r = run(c.data, { unit: 'unit', response: 'y', regressors: c.regressors });
  assert.ok(r.hausman.quadraticForm > 0);
  assert.ok(r.hausman.eigenvalues[0] < 0 && r.hausman.eigenvalues[1] > 0);
  assert.equal(r.hausman.statistic, null);
  assert.equal(r.hausman.reason, 'difference-not-positive-definite');
});

test('nested rows: the unit is the experimental unit (counts, a unit of one row, a regressor constant within units)', () => {
  const c = own.find(x => x.id === 'B6.unbalanced.1'), r = run(c.data, { unit: 'unit', response: 'y', regressors: c.regressors });
  assert.deepEqual([r.rows, r.units, r.balanced, r.singletonUnits, r.rowsPerUnit.min, r.rowsPerUnit.max], [70, 18, false, 1, 1, 6]);
  assert.deepEqual(r.fixed.names, ['x1', 'x2']);
  assert.deepEqual(r.fixed.timeInvariant, ['z']);
  assert.deepEqual(r.hausman.names, ['x1', 'x2']);
  assert.equal(r.fixed.df, 70 - 18 - 2);
  assert.equal(r.random.df, 70 - 3 - 1);
  assert.equal(r.random.theta, null);
  assert.ok(r.notes.includes('time-invariant-regressors-not-compared') && r.notes.includes('unbalanced-harmonic-mean-convention'));
});

test('unit variance estimated at 0: random effects is pooled least squares, and this is said', () => {
  const c = own.find(x => x.id === 'B6.zerovariance.1'), r = run(c.data, { unit: 'unit', response: 'y', regressors: c.regressors });
  assert.equal(r.random.sigma2.unit, 0);
  assert.equal(r.random.varianceAtZero, true);
  assert.equal(r.random.theta, 0);
  assert.ok(r.notes.includes('unit-variance-estimated-at-zero'));
});

test('identical estimators give 0 (and P 1), whatever the covariance matrices are', () => {
  const b = [0.7, -0.4], V1 = [[0.004, -0.0004], [-0.0004, 0.0039]], V0 = [[0.003, -0.0003], [-0.0003, 0.0030]];
  for (const [a, c] of [[V1, V0], [V0, V1], [V1, V1]]) {
    const r = panel.contrast({ coef: b, vcov: a }, { coef: b.slice(), vcov: c });
    assert.equal(r.ok, true);
    assert.equal(r.statistic, 0); assert.equal(r.p, 1); assert.equal(r.df, 2); assert.equal(r.note, 'estimates-identical');
    noBadNumbers(r);
  }
});

test('contrast: one coefficient by hand, and the order of the two estimators matters only through the sign of the matrix', () => {
  const r = panel.contrast({ coef: [1.5], vcov: [[0.09]] }, { coef: [1.2], vcov: [[0.05]] });
  near(r.statistic, 0.09 / 0.04, 'statistic');             // 0.3^2 / (0.09 - 0.05)
  near(r.p, 0.13361440253771617, 'p');                      // SciPy 1.18.1: chi2.sf(2.25, 1)
  const back = panel.contrast({ coef: [1.2], vcov: [[0.05]] }, { coef: [1.5], vcov: [[0.09]] });
  assert.equal(back.statistic, null); assert.equal(back.positiveDefinite, false);
  near(back.quadraticForm, -2.25, 'negative quadratic form'); near(back.absoluteValue.statistic, 2.25, 'absolute value');
});

test('rules that always hold: shift, unit of measurement, row order, unit labels', () => {
  const base = run(A);
  const same = (r, label, rel = 1e-7) => {
    near(r.hausman.statistic, base.hausman.statistic, label + ' statistic', rel);
    near(r.hausman.p, base.hausman.p, label + ' p', rel);
    near(r.hausman.commonVariance.statistic, base.hausman.commonVariance.statistic, label + ' common', rel);
  };
  const shifted = run({ ...A, y: A.y.map(v => v + 1e7), x1: A.x1.map(v => v + 1e6) });
  same(shifted, 'shift', 1e-5);
  nearAll(shifted.fixed.coef, base.fixed.coef, 'shift fe', 1e-7); nearAll(shifted.random.coef.slice(1), base.random.coef.slice(1), 'shift re', 1e-7);
  near(shifted.random.coef[0], base.random.coef[0] + 1e7 - 1e6 * base.random.coef[1], 'shift intercept', 1e-9);
  const scaled = run({ ...A, y: A.y.map(v => v * 1000), x2: A.x2.map(v => v / 4096) });
  same(scaled, 'scale');
  near(scaled.fixed.coef[1], base.fixed.coef[1] * 1000 * 4096, 'scaled coefficient');
  const order = A.y.map((_, i) => i).sort((i, j) => ((i * 37) % 100) - ((j * 37) % 100));
  const pick = col => order.map(i => col[i]);
  same(run({ unit: pick(A.unit), y: pick(A.y), x1: pick(A.x1), x2: pick(A.x2) }), 'row order', 1e-9);
  same(run({ ...A, unit: A.unit.map(u => 'animal ' + u) }), 'labels', 1e-12);
  same(run({ ...A, x1: A.x2, x2: A.x1 }, { ...opts, regressors: ['x2', 'x1'] }), 'regressor order', 1e-9);
});

test('rows with a missing value are left out and counted', () => {
  const y = A.y.slice(), x1 = A.x1.slice(); y[3] = null; x1[10] = NaN; y[55] = '';
  const r = run({ ...A, y, x1 });
  assert.deepEqual([r.rows, r.dropped, r.units, r.balanced], [97, 3, 20, false]);
  const keep = A.y.map((_, i) => i).filter(i => ![3, 10, 55].includes(i)), pick = col => keep.map(i => col[i]);
  const direct = run({ unit: pick(A.unit), y: pick(A.y), x1: pick(A.x1), x2: pick(A.x2) });
  assert.deepEqual(r.hausman, direct.hausman);
});

test('bad input is refused with a reason', () => {
  const reason = (data, o) => { const r = panel.hausman(data, o); assert.equal(r.ok, false, JSON.stringify(r).slice(0, 200)); return r.reason; };
  assert.equal(reason(null, opts), 'bad-data');
  assert.equal(reason([1, 2], opts), 'bad-data');
  assert.equal(reason(A, {}), 'bad-options');
  assert.equal(reason(A, { ...opts, regressors: [] }), 'bad-options');
  assert.equal(reason(A, { ...opts, time: 3 }), 'bad-options');
  assert.equal(reason(A, { ...opts, regressors: ['x1', 'x1'] }), 'column-named-twice');
  assert.equal(reason(A, { ...opts, regressors: ['x1', 'y'] }), 'column-named-twice');
  assert.equal(reason(A, { ...opts, regressors: ['x1', 'nope'] }), 'column-not-found');
  assert.equal(reason({ ...A, x1: A.x1.slice(1) }, opts), 'columns-differ-in-length');
  assert.equal(reason({ ...A, x1: A.x1.map(String) }, opts), 'not-a-number');
  assert.equal(reason({ ...A, y: A.y.map((v, i) => (i === 4 ? Infinity : v)) }, opts), 'not-finite'); // engine-fix-3b: an infinite value was dropped as missing (dropped 1); now refused, as R (NA/NaN/Inf in 'y')
  assert.equal(run({ ...A, y: A.y.map((v, i) => (i === 4 ? NaN : v)) }).dropped, 1);        // NaN still counts as missing
  assert.equal(reason({ ...A, unit: A.unit.map((u, i) => (i === 7 ? null : u)) }, opts), 'missing-unit');
  assert.equal(reason({ ...A, time: A.time.map((u, i) => (i === 7 ? null : u)) }, { ...opts, time: 'time' }), 'missing-time');
  assert.equal(reason({ ...A, time: A.time.map((u, i) => (i === 1 ? A.time[0] : u)) }, { ...opts, time: 'time' }), 'duplicate-unit-time');
  assert.equal(reason({ ...A, unit: A.unit.map(() => 1) }, opts), 'too-few-units');
  assert.equal(reason({ ...A, unit: A.unit.map((_, i) => i) }, opts), 'one-row-per-unit');
  assert.equal(reason({ ...A, x1: A.x1.map(() => 2) }, opts), 'regressor-constant');
  assert.equal(reason({ ...A, y: A.y.map(() => 2) }, opts), 'response-constant');
  assert.equal(reason({ ...A, x1: A.unit.map(u => u * 2), x2: A.unit.map(u => u % 3) }, opts), 'no-regressor-varies-within-units');
  assert.equal(reason({ ...A, x2: A.x1.map(v => 3 * v) }, opts), 'regressors-collinear-within-units');
  assert.equal(reason({ ...A, x3: A.x1.map((v, i) => v + A.x2[i]) }, { ...opts, regressors: ['x1', 'x2', 'x3'] }), 'regressors-collinear-within-units');
  assert.equal(reason({ ...A, z1: A.unit.map(u => u % 4), z2: A.unit.map(u => 3 * (u % 4)) }, { ...opts, regressors: ['x1', 'x2', 'z1', 'z2'] }), 'regressors-collinear-between-units');
  const few = i => i < 6;                      // 3 units of 2 rows, 2 regressors: no between df
  const cut = col => col.filter((_, i) => few(i));
  assert.equal(reason({ unit: [1, 1, 2, 2, 3, 3], y: cut(A.y), x1: cut(A.x1), x2: cut(A.x2) }, opts), 'too-few-units');
  assert.equal(reason({ unit: [1, 1, 2, 2, 3, 4, 5, 6], y: A.y.slice(0, 8), x1: A.x1.slice(0, 8), x2: A.x2.slice(0, 8) }, opts), 'too-few-rows');
  assert.equal(reason({ ...A, y: A.y.map((_, i) => 2 * A.x1[i] - A.x2[i] + A.unit[i]) }, opts), 'no-residual-variation');
  for (const bad of [[{ coef: [1], vcov: [[1]] }, { coef: [1, 2], vcov: [[1, 0], [0, 1]] }, 'estimators-differ-in-length'], [{ coef: [NaN], vcov: [[1]] }, { coef: [1], vcov: [[1]] }, 'bad-estimator'],
    [{ coef: [1], vcov: [[-1]] }, { coef: [1], vcov: [[1]] }, 'negative-variance'], [{ coef: [1, 2], vcov: [[1, 0.5], [0.1, 1]] }, { coef: [1, 2], vcov: [[1, 0], [0, 1]] }, 'covariance-not-symmetric'], [null, { coef: [1], vcov: [[1]] }, 'bad-estimator']]) {
    assert.equal(panel.contrast(bad[0], bad[1]).reason, bad[2]);
  }
  assert.throws(() => createPanel({}), TypeError);
});

test('simulation: about 5% of panels are rejected when the unit effects are unrelated to the regressors, most when related', () => {
  const rng = createRng(926), z = () => { let u; do { u = rng.uniform(); } while (u === 0); return dist.normInv(u); };
  const sim = corr => {
    let rejected = 0, common = 0, done = 0, notPd = 0;
    for (let rep = 0; rep < 400; rep++) {
      const unit = [], x1 = [], x2 = [], y = [];
      for (let u = 0; u < 30; u++) { const a = z(); for (let t = 0; t < 5; t++) { const v1 = z() + corr * a, v2 = z(); unit.push(u); x1.push(v1); x2.push(v2); y.push(1 + 0.8 * v1 - 0.5 * v2 + a + 0.7 * z()); } }
      const r = run({ unit, x1, x2, y });
      done++;
      if (r.hausman.statistic === null) notPd++; else if (r.hausman.p < 0.05) rejected++;
      if (r.hausman.commonVariance.p < 0.05) common++;
    }
    return { classical: rejected / (done - notPd), common: common / done, notPd: notPd / done };
  };
  const h0 = sim(0), h1 = sim(0.8);
  assert.ok(h0.common > 0.02 && h0.common < 0.09, 'size of the common-variance form: ' + JSON.stringify(h0));
  // Found here (26 Nov 2026, seed 926, 400 panels of 30 units x 5): with no true difference the classical difference
  // is not positive definite in 9% of panels and, where it exists, rejects 11% at the 5% level; the common-variance
  // form always exists and rejects 6.5%. The classical form is therefore only bounded loosely.
  assert.ok(h0.notPd > 0.03 && h0.notPd < 0.2, 'share not positive definite: ' + JSON.stringify(h0));
  assert.ok(h0.classical > 0.02 && h0.classical < 0.16, 'size of the classical form where it exists: ' + JSON.stringify(h0));
  assert.ok(h1.common > 0.8, 'power: ' + JSON.stringify(h1));
});

test('values compared', () => assert.ok(compared >= 150, 'compared ' + compared));

// Review round 1 (26 Nov 2026), polish items 5, 10 and 11.
test('review 5: no Stata claim: nothing was compared with Stata, so no result names it and the source says so', () => {
  const r = run(NEG);
  assert.ok(!/stata/i.test(JSON.stringify(r)), 'a result names Stata');
  const src = readFileSync(here('../hausman.mjs'), 'utf8');
  assert.ok(!/sigmamore/.test(src), 'the source names a Stata option');
  for (const line of src.split('\n').filter(l => /stata/i.test(l))) assert.ok(/not checked against Stata/.test(line), 'unqualified Stata claim: ' + line.trim());
});

test("review 10: without a time column the note 'time-not-given' says two rows of one unit at one time cannot be seen", () => {
  assert.ok(run(A).notes.includes('time-not-given'));
  assert.ok(!run(A, { ...opts, time: 'time' }).notes.includes('time-not-given'));
});

test('review 10: unit 1, "1" and " 1 " are one unit (labels compared as trimmed text)', () => {
  const baseR = run(A, { ...opts, time: 'time' });
  const mixedLabels = run({ ...A, unit: A.unit.map((u, i) => (i % 3 === 0 ? u : i % 3 === 1 ? String(u) : ' ' + u + ' ')) }, { ...opts, time: 'time' });
  assert.equal(mixedLabels.units, 20);
  assert.deepEqual(mixedLabels.hausman, baseR.hausman);
  const dup = panel.hausman({ ...A, unit: A.unit.map((u, i) => (i === 1 ? '1 ' : u)), time: A.time.map((t, i) => (i === 1 ? ' 1' : t)) }, { ...opts, time: 'time' });
  assert.equal(dup.reason, 'duplicate-unit-time');
});

test("review 11: the method is named 'swamy-arora-harmonic-mean' on unbalanced data, 'swamy-arora' on balanced", () => {
  assert.equal(run(A).random.method, 'swamy-arora');
  const c = own.find(x => x.id === 'B6.unbalanced.2');
  assert.equal(run(c.data, { unit: 'unit', response: 'y', regressors: c.regressors }).random.method, 'swamy-arora-harmonic-mean');
});

test('review 10: a unit label of spaces only is a missing unit', () => {
  assert.equal(panel.hausman({ ...A, unit: A.unit.map((u, i) => (i === 7 ? '  ' : u)) }, opts).reason, 'missing-unit');
});
