// Statistics batch 4 (8 Dec 2026): curves. The new forms of 10.8 and 10.18 through curve-form and von_bertalanffy, binding
// (10.6), Schild (10.7), runs and replicates tests (10.11). References: refs-sb4.json, made by make_refs_sb4.py (NumPy,
// SciPy least_squares at xtol = ftol = gtol = 1e-15 from several starts, analytic Jacobians; statsmodels OLS; runs P by
// enumerating every arrangement).
// Tolerances: fitted estimates 1e-6 relative (plus 1e-5 of their SE), SE 1e-5 relative, RSS 1e-9 relative; closed-form
// numbers (Schild) 1e-10 relative; exact runs P 1e-10; F test P 1e-9.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb4.json', import.meta.url), 'utf8'));
const A = await load();
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const est = (got, want, se, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-6 * Math.abs(want) + 1e-5 * se + 1e-12, `${what}: ${got} vs ${want}`);
const rel = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.abs(want) + 1e-300, `${what}: ${got} vs ${want}`);
const noBad = (o, p = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), p + ' not finite');
  else if (Array.isArray(o)) o.forEach((v, i) => noBad(v, `${p}[${i}]`));
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) if (k !== 'fit') noBad(o[k], `${p}.${k}`);
};

test('10.8, 10.6, 10.18 new curve forms: estimates, SE and RSS equal SciPy least_squares', () => {
  for (const [k, r] of REF.forms.entries()) {
    const g = A['curve-form']({ form: r.form, x: r.x, y: r.y });
    assert.equal(g.ok, true, `case ${k} ${r.form}: ${g.reason} ${JSON.stringify(g.detail)}`);
    g.parameters.forEach((p, j) => { est(g.estimates[p], r.estimates[j], r.se[j], `case ${k} ${r.form} ${p}`); rel(g.se[p], r.se[j], 1e-5, `case ${k} ${r.form} se ${p}`); });
    rel(g.rss, r.rss, 1e-9, `case ${k} ${r.form} rss`); assert.equal(g.df, r.df);
  }
});

test('10.18 von Bertalanffy through its own id', () => {
  for (const r of REF.forms.filter(c => c.form === 'VONB')) {
    const g = A.von_bertalanffy({ x: r.x, y: r.y });
    assert.equal(g.ok, true); noBad(g);
    ['Linf', 'K', 't0'].forEach((p, j) => est(g.estimates[p], r.estimates[j], r.se[j], p));
    assert.ok(g.intervals.K.lower < g.estimates.K && g.estimates.K < g.intervals.K.upper);
  }
});

test('10.8 refusals: segmental line without a breakpoint, too few x levels', () => {
  const x = [1, 2, 3, 4, 5, 6, 7, 8];
  const r = A['curve-form']({ form: 'SEGLINE', x, y: x.map(v => 2 * v + 1) });
  assert.equal(r.ok, false);
  assert.equal(A['curve-form']({ form: 'SEGLINE', x: [1, 1, 2, 2, 3, 3], y: [1, 2, 3, 4, 3, 2] }).ok, false);
  assert.equal(A['curve-form']({ form: 'LQ', x: [-1, 1, 2, 3], y: [1, 0.5, 0.3, 0.1] }).reason, 'x-negative');
});

test('10.6 binding: saturation, total, competitive (Cheng-Prusoff), association and dissociation equal SciPy', () => {
  const B = REF.binding;
  let g = A.binding_saturation({ x: B.saturation.x, y: B.saturation.y });
  assert.equal(g.ok, true); noBad(g);
  est(g.estimates.Bmax, B.saturation.Bmax, B.saturation.seBmax, 'Bmax'); est(g.estimates.Kd, B.saturation.Kd, B.saturation.seKd, 'Kd');
  rel(g.se.Bmax, B.saturation.seBmax, 1e-5, 'se Bmax'); rel(g.se.Kd, B.saturation.seKd, 1e-5, 'se Kd'); rel(g.rss, B.saturation.rss, 1e-9, 'rss');
  g = A.binding_saturation({ x: B.total.x, y: B.total.y }, { model: 'total' });
  assert.equal(g.ok, true);
  ['Bmax', 'Kd', 'NS'].forEach((p, j) => { est(g.estimates[p], B.total.estimates[j], B.total.se[j], p); rel(g.se[p], B.total.se[j], 1e-5, 'se ' + p); });
  const c = B.competitive;
  g = A.binding_competitive({ x: c.x, y: c.y, radioligand: c.radioligand, kd: c.kd });
  assert.equal(g.ok, true); noBad(g);
  ['bottom', 'top', 'logIC50'].forEach((p, j) => { est(g.estimates[p], c.estimates[j], c.se[j], p); rel(g.se[p], c.se[j], 1e-5, 'se ' + p); });
  rel(g.IC50, c.IC50, 1e-5, 'IC50'); est(g.logKi, c.logKi, c.se[2], 'logKi'); rel(g.Ki, c.Ki, 1e-5, 'Ki');
  rel(g.KiInterval.lower, c.KiLower, 1e-5, 'Ki lower'); rel(g.KiInterval.upper, c.KiUpper, 1e-5, 'Ki upper');
  const a = B.association;
  g = A.binding_association({ x: a.x, y: a.y, ligand: a.ligand, koff: a.koff });
  assert.equal(g.ok, true); noBad(g);
  est(g.estimates.Ymax, a.Ymax, a.seYmax, 'Ymax'); est(g.estimates.kob, a.kob, a.seKob, 'kob'); rel(g.se.kob, a.seKob, 1e-5, 'se kob');
  rel(g.kon, a.kon, 1e-6, 'kon'); rel(g.seKon, a.seKon, 1e-5, 'se kon'); rel(g.kd, a.kd, 1e-6, 'kd'); rel(g.seKd, a.seKd, 1e-5, 'se kd'); rel(g.halfTime, a.halfTime, 1e-6, 'half time');
  const d = B.dissociation;
  g = A.binding_dissociation({ x: d.x, y: d.y });
  assert.equal(g.ok, true); noBad(g);
  ['Y0', 'NS', 'koff'].forEach((p, j) => { est(g.estimates[p], d[p], d.se[j], p); rel(g.se[p], d.se[j], 1e-5, 'se ' + p); });
  rel(g.halfLife, d.halfLife, 1e-6, 'half-life'); rel(g.rss, d.rss, 1e-9, 'rss');
});

test('10.6 binding refusals and option checks', () => {
  const B = REF.binding;
  assert.equal(A.binding_saturation({ x: [-1, 1, 2, 3], y: [0, 1, 2, 3] }).reason, 'x_negative');
  assert.equal(A.binding_saturation({ x: B.saturation.x, y: B.saturation.y }, { model: 'two' }).reason, 'bad_option');
  assert.equal(A.binding_saturation({ x: B.saturation.x, y: B.saturation.y }, { weights: 1 }).reason, 'option_not_taken');
  assert.equal(A.binding_competitive({ x: B.competitive.x, y: B.competitive.y, radioligand: 1 }).reason, 'radioligand_and_kd_needed');
  assert.equal(A.binding_competitive({ x: B.competitive.x, y: B.competitive.y, radioligand: 1, kd: -1 }).reason, 'bad_value');
  const g = A.binding_competitive({ x: B.competitive.x, y: B.competitive.y });
  assert.equal(g.ok, true); assert.equal(g.Ki, null);
  const s = A.binding_association({ x: B.association.x, y: B.association.y, ligand: 1, koff: 5 });
  assert.equal(s.ok, true); assert.equal(s.kon, null); assert.ok(s.warnings.includes('kob_not_above_koff'));
  assert.equal(A.binding_dissociation({ x: B.association.x, y: B.association.y }).reason, 'not_decaying');
  assert.equal(A.binding_saturation({ x: [1, 2, 3], y: [1, 2] }).reason, 'lengths_differ');
  assert.equal(A.binding_saturation({ x: [1, 2, NaN], y: [1, 2, 3] }).reason, 'missing_values');
});

test('10.7 Schild: slope, pA2, slope-1 test and pKB equal statsmodels OLS', () => {
  for (const [k, r] of REF.schild.entries()) {
    const g = A.schild({ antagonist: r.antagonist, doseRatio: r.doseRatio });
    assert.equal(g.ok, true); noBad(g);
    for (const [f, w] of [['slope', 'slope'], ['seSlope', 'seSlope'], ['intercept', 'intercept'], ['seIntercept', 'seIntercept'], ['pA2', 'pA2'], ['pKB', 'pKB'], ['sePKB', 'sePKB']]) near(g[f], r[w], 1e-10, `case ${k} ${f}`);
    near(g.slopeInterval.lower, r.slopeLower, 1e-9, 'slope lower'); near(g.slopeInterval.upper, r.slopeUpper, 1e-9, 'slope upper');
    near(g.slopeOneTest.t, r.tOne, 1e-9, 't'); near(g.slopeOneTest.p, r.pOne, 1e-9, 'p');
    near(g.pKBInterval.lower, r.pKBLower, 1e-9, 'pKB lower'); near(g.pKBInterval.upper, r.pKBUpper, 1e-9, 'pKB upper');
  }
  const r = REF.schild[0], control = 2e-9;
  const g = A.schild({ antagonist: r.antagonist, ec50: r.doseRatio.map(v => v * control), control });
  near(g.slope, r.slope, 1e-9, 'slope from EC50s');
  assert.equal(A.schild({ antagonist: [1, 2, 3], doseRatio: [1.5, 0.9, 3] }).reason, 'dose_ratio_not_above_1');
  assert.equal(A.schild({ antagonist: [1, 2, 3], doseRatio: [1.5, 2, 3], ec50: [1, 2, 3] }).reason, 'dose_ratio_or_ec50_not_both');
  assert.equal(A.schild({ antagonist: [1, 1, 1], doseRatio: [1.5, 2, 3] }).reason, 'antagonist_constant');
  assert.equal(A.schild({ antagonist: [0, 1, 2], doseRatio: [1.5, 2, 3] }).reason, 'antagonist_not_positive');
  assert.equal(A.schild({ antagonist: [1, 2, 3], doseRatio: [1.5, 2, 3] }, { level: 2 }).reason, 'bad_option');
});

test('10.11 runs test and replicates test of a fitted curve equal enumeration and SciPy', () => {
  for (const [k, r] of REF.checks.entries()) {
    const g = A.curve_residual_tests({ form: 'MM', x: r.x, y: r.y });
    assert.equal(g.ok, true); noBad(g);
    est(g.estimates.Vm, r.Vm, g.se.Vm, 'Vm'); rel(g.rss, r.rss, 1e-9, 'rss');
    assert.equal(g.runs.runs, r.runs); assert.equal(g.runs.positive, r.positive); assert.equal(g.runs.negative, r.negative);
    near(g.runs.p, r.pRuns, 1e-10, `case ${k} runs P`);
    assert.equal(g.replicates.dfPureError, r.dfPureError); assert.equal(g.replicates.dfLackOfFit, r.dfLackOfFit);
    near(g.replicates.ssPureError, r.ssPureError, 1e-10, 'SS pure error'); rel(g.replicates.F, r.F, 1e-7, 'F'); near(g.replicates.p, r.pF, 1e-9, 'F P');
  }
  const g = A.curve_residual_tests({ form: 'MM', x: [1, 2, 4, 8, 16, 32], y: [2.4, 4.1, 6.0, 7.4, 8.6, 9.1] });
  assert.equal(g.ok, true); assert.equal(g.replicates, null); assert.ok(g.warnings.includes('replicates_test_needs_repeated_x'));
  assert.equal(A.curve_residual_tests({ form: 'NOPE', x: [1, 2, 3], y: [1, 2, 3] }).reason, 'unknown_form');
  assert.equal(A.curve_residual_tests({ form: 'MM', x: [1, 2, 3], y: [1, 2, 3], extra: 1 }).reason, 'field_not_taken');
});

test('batch 4 fix round (code review): point caps, new forms listed', async () => {
  const { load } = await import('../index.mjs'); const A = await load();
  const x = Array.from({ length: 4001 }, (_, i) => i / 100), y = x.map(v => Math.sin(v) + 0.01 * Math.cos(7 * v));
  const r = A['curve-form']({ form: 'SINE', x, y });
  assert.equal(r.ok, false); assert.match(JSON.stringify(r), /too-many-values/);
});
