// Fix round of job mixed-offset (review rows 7 to 10, docs/jobs/mixed-offset/REVIEW.md): older faults, same on main.
//  7. a factor x covariate interaction with the covariate far from zero: x + 1e7 gave the criterion off by 5.3 and
//     coefficients off by half an SE with no flag; x + 45,000 lost Kenward-Roger silently. The columns were centred
//     after the product, so f:x stayed collinear with f.
//  8. x + 1e8: `x` was reported aliased and dropped; with a random slope the intercept was dropped instead.
//  9. profile limits of a random intercept whose slope covariate is centred are unsteady: they now say so.
// 10. a constant response is refused by name.
// References: R lme4 / pbkrtest on the UNSHIFTED data, mapped to each shift in R
// (docs/jobs/mixed-offset/make-covariate-refs.R -> covariate-data.json, covariate-refs.json), and the fit of the
// unshifted data mapped forward (offset-collect.mjs, 1e-9). Run: npm test (from tally/engine/mixed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';
import { collect, misses } from './offset-collect.mjs';

const here = p => new URL(p, import.meta.url), jobDir = '../../../docs/jobs/mixed-offset/';
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mixed = createMixed({ la, dist: await loadDist() });
const D = JSON.parse(readFileSync(here(jobDir + 'covariate-data.json'), 'utf8')), R = JSON.parse(readFileSync(here(jobDir + 'covariate-refs.json'), 'utf8'));
const SL = JSON.parse(readFileSync(here('r-refs.json'), 'utf8')).slopes.data;
const MODELS = {
  A: { response: 'y', terms: ['f', 'x', 'f:x'], random: [{ group: 'g' }] },
  B: { response: 'y', terms: ['x'], random: [{ group: 'g' }] },
  C: { response: 'y', terms: ['f', 'x'], random: [{ group: 'g', slopes: ['x'] }] },
};
const at = m => ({ ...D, x: D.x.map(v => v + m) });
const T = 1e-6;

// One fit against R at one shift. Every miss is collected; the test fails once with all of them.
function againstR(key, m) {
  const r = R[key]['m' + m], f = mixed.fit(MODELS[key], at(m)), out = [];
  const near = (nm, g, w, rel, floor = 0) => { if (!(Number.isFinite(g) && Math.abs(g - w) <= rel * Math.max(Math.abs(w), floor))) out.push(`${key} x + ${m}, ${nm}: Tally ${g}, R ${w}`); };
  if (!f.ok) return [`${key} x + ${m}: no fit, ${f.reason}`];
  if (f.aliased.length) out.push(`${key} x + ${m}: reported aliased: ${f.aliased.join(', ')}`);
  if (f.n !== R.n || f.varcomp[0].levels !== R.groups) out.push(`${key} x + ${m}: n ${f.n}, groups ${f.varcomp[0].levels}`);
  if (!f.seAdj) { out.push(`${key} x + ${m}: no Kenward-Roger covariance`); return out; }
  r.fixef.forEach((w, j) => {
    near(`fixef ${r.names[j]}`, f.coefficients[j], w, T, r.se[j]); near(`se ${j}`, f.se[j], r.se[j], T); near(`KR se ${j}`, f.seAdj[j], r.seAdj[j], T);
    if (f.tests[j].method !== 'kenward-roger' || f.tests[j].fallback) out.push(`${key} x + ${m}: row ${j} is tested by ${f.tests[j].method} (${JSON.stringify(f.tests[j].fallback)}), not Kenward-Roger`);
    near(`KR df ${j}`, f.tests[j].df, r.krDf[j], 1e-5); near(`KR t ${j}`, f.tests[j].t, w / r.seAdj[j], T, 1e-3);
  });
  near('sigma2', f.sigma2, r.sigma2, T); near('REML criterion', f.criterion, r.remlCrit, 1e-9, 1);
  const cov = Array.isArray(r.cov[0]) ? r.cov : [[r.cov].flat()];
  cov.forEach((row, i) => row.forEach((w, j) => near(`cov[${i}][${j}]`, f.varcomp[0].cov[i][j], w, T, Math.sqrt(cov[i][i] * cov[j][j]))));
  const re = mixed.ranef(f)[0], U = r.ranef.map(u => [u].flat()), top = U[0].map((_, e) => Math.max(...U.map(u => Math.abs(u[e]))));
  r.levels.forEach((lev, i) => { const l = re.levels.indexOf(lev); U[i].forEach((w, e) => near(`BLUP ${lev} ${e}`, re.values[l][e], w, T, top[e])); });
  const sd = Math.sqrt(r.sigma2);
  r.fitted.forEach((w, i) => { near(`fitted ${i}`, f.fitted[i], w, T, sd); near(`residual ${i}`, f.residuals[i], r.residuals[i], T, sd); });
  return out;
}

test('the R reference was made by the recorded versions, on the data Tally reads', () => { assert.equal(R.versions.lme4, '1.1.35.1'); assert.equal(R.n, D.y.length); });

// ---- row 7 ----
test('row 7: factor x covariate interaction, covariate at 0, + 45,000, + 1e7, + 1e8: equals lme4 / pbkrtest on the unshifted data, mapped', () => {
  assert.deepEqual([0, 45000, 1e7, 1e8].flatMap(m => againstR('A', m).slice(0, 5)), []);
});
test('row 7: the fit with the covariate moved is the unmoved fit mapped forward, to 1e-9 (interaction; block and dense algebra)', () => {
  for (const algebra of ['auto', 'dense']) {
    const model = { ...MODELS.A, algebra }, base = collect(mixed, model, D, { profile: true });
    assert.equal(base.ok, true, base.reason);
    for (const m of [45000, 1e7, 1e8]) assert.deepEqual(misses(collect(mixed, model, at(m), { profile: true }), base, { xs: { x: m } }).slice(0, 5), [], `${algebra}, x + ${m}`);
    // and with the response moved as well
    assert.deepEqual(misses(collect(mixed, model, { ...at(1e7), y: D.y.map(v => v + 1e7) }, { profile: true }), base, { a: 1e7, xs: { x: 1e7 } }).slice(0, 5), [], `${algebra}, x + 1e7, y + 1e7`);
  }
});
test('row 7: two covariates and their product, both far from zero (x + 45,000, z + 1e5): same fitted values, residuals, criterion and variances', () => {
  const z = D.x.map((v, i) => Math.round((Math.sin(i * 1.7) * 3 + (i % 5)) * 64) / 64), model = { response: 'y', terms: ['x', 'z', 'x:z'], random: [{ group: 'g' }] };
  const f0 = mixed.fit(model, { ...D, z }), f = mixed.fit(model, { ...D, x: D.x.map(v => v + 45000), z: z.map(v => v + 1e5) });
  assert.equal(f0.ok, true, f0.reason); assert.equal(f.ok, true, f.reason); assert.deepEqual(f.aliased, []);
  const near = (nm, g, w, floor = 0) => assert.ok(Math.abs(g - w) <= 1e-9 * Math.max(Math.abs(w), floor), `${nm}: got ${g}, expected ${w}`);
  near('criterion', f.criterion, f0.criterion); near('sigma2', f.sigma2, f0.sigma2); near('variance', f.varcomp[0].cov[0][0], f0.varcomp[0].cov[0][0]);
  near('x:z', f.coefficients[3], f0.coefficients[3], f0.se[3]); near('se x:z', f.se[3], f0.se[3]); near('KR se x:z', f.seAdj[3], f0.seAdj[3]); near('KR df x:z', f.tests[3].df, f0.tests[3].df);
  // x' = x + a, z' = z + b: the slope of x at z' = 0 is b_x - b b_xz
  near('x', f.coefficients[1], f0.coefficients[1] - 1e5 * f0.coefficients[3], f.se[1]); near('z', f.coefficients[2], f0.coefficients[2] - 45000 * f0.coefficients[3], f.se[2]);
  f0.residuals.forEach((w, i) => { near(`residual ${i}`, f.residuals[i], w, f0.sigma); near(`fitted ${i}`, f.fitted[i], f0.fitted[i], f0.sigma); });
});
test('row 7: fixed columns that cannot be centred and are nearly collinear are refused by name, not fitted wrong', () => {
  // no intercept and no factor: x + 1e7 and its square differ only in the 7th digit; nothing can be taken out exactly
  const model = { response: 'y', terms: ['x', 'x:x'], intercept: false, random: [{ group: 'g' }] };
  const f = mixed.fit(model, at(1e7));
  assert.equal(f.ok, false); assert.equal(f.reason, 'fixed-columns-nearly-collinear');
  assert.equal(mixed.fit(model, D).ok, true, 'the same model with the covariate near zero is fitted');
});

// ---- row 8 ----
test('row 8: covariate at 0, + 45,000, + 1e7, + 1e8, no random slope: nothing aliased; equals lme4 / pbkrtest', () => {
  assert.deepEqual([0, 45000, 1e7, 1e8].flatMap(m => againstR('B', m).slice(0, 5)), []);
});
test('row 8: covariate at 0, + 45,000, + 1e7, + 1e8, random slope: nothing aliased; equals lme4 / pbkrtest', () => {
  assert.deepEqual([0, 45000, 1e7, 1e8].flatMap(m => againstR('C', m).slice(0, 5)), []);
});
test('row 8: x + 1e8 is the unmoved fit mapped forward, to 1e-9 (with and without a random slope)', () => {
  for (const key of ['B', 'C']) {
    const base = collect(mixed, MODELS[key], D);
    for (const m of [1e7, 1e8]) assert.deepEqual(misses(collect(mixed, MODELS[key], at(m)), base, { xs: { x: m } }).slice(0, 5), [], `${key}, x + ${m}`);
  }
});
test('row 8: a column that truly repeats another is still reported aliased with the covariate at + 1e8', () => {
  const d = at(1e8), f = mixed.fit({ response: 'y', terms: ['x', 'twice'], random: [{ group: 'g' }] }, { ...d, twice: d.x.map(v => 2 * v) });
  assert.equal(f.ok, true, f.reason); assert.equal(f.aliased.length, 1);
  const g = mixed.fit(MODELS.B, d), kept = f.names.findIndex((nm, j) => j > 0 && !f.aliased.includes(nm)), scale = f.names[kept] === 'twice' ? 2 : 1;
  assert.ok(Math.abs(f.coefficients[kept] * scale - g.coefficients[1]) <= 1e-9 * Math.abs(g.coefficients[1]), `${f.coefficients[kept] * scale} against ${g.coefficients[1]}`);
  assert.ok(Math.abs(f.criterion - g.criterion - (scale === 2 ? 2 * Math.log(2) : 0)) <= 1e-9 * Math.abs(g.criterion), 'criterion');
});

// ---- row 9 ----
test('row 9: profile limits of a random intercept whose slope covariate is centred say that they are unsteady (y x 7, day + 20)', () => {
  const model = { response: 'y', terms: ['day'], random: [{ group: 'subj', slopes: ['day'] }] };
  for (const method of ['REML', 'ML']) for (const [b, shift] of [[7, 20], [1, 20], [1, 0], [7, 100]]) {
    const p = mixed.profile(mixed.fit({ ...model, method }, { ...SL, y: SL.y.map(v => Math.round(v * 64) / 64 * b), day: SL.day.map(v => v + shift) }));
    assert.equal(p[0].effect, '(Intercept)');
    assert.equal(p[0].limitsCaution, 'centred-intercept-limits-unsteady', `${method}, y x ${b}, day + ${shift}`);
    assert.equal(p[1].limitsCaution, undefined, 'the slope is profiled as fitted: no caution'); assert.equal(p[2].limitsCaution, undefined, 'residual');
  }
  // a random intercept with no slope beside it is not centred: no caution
  const q = mixed.profile(mixed.fit({ response: 'y', terms: ['day'], random: [{ group: 'subj' }] }, { ...SL, day: SL.day.map(v => v + 20) }));
  assert.equal(q[0].limitsCaution, undefined);
});

// ---- row 10 ----
test('row 10: a constant response is refused by name (REML and ML, any value, with a covariate or without)', () => {
  for (const method of ['REML', 'ML']) for (const v of [0, 5, 45000.25, 1e8, -3e-7]) for (const model of [MODELS.B, MODELS.A, { response: 'y', terms: [], random: [{ group: 'g' }] }, { response: 'y', terms: ['f'], intercept: false, random: [{ group: 'g' }] }]) {
    const f = mixed.fit({ ...model, method }, { ...D, y: D.y.map(() => v) });
    assert.equal(f.ok, false, `y = ${v}`); assert.equal(f.reason, 'response-constant', `y = ${v}, ${method}: ${f.reason}`);
  }
  const one = D.y.map(() => 5); one[3] = 5.5; // one value differs: fitted
  assert.equal(mixed.fit(MODELS.B, { ...D, y: one }).ok, true);
});
