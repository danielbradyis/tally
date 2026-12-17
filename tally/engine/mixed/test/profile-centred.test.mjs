// Profile limits of the SD of a random intercept beside a random slope whose covariate is centred for the fit
// (job profile-rewrite, review of mixed-offset row 9: the upper limit was up to 12% wrong and moved with y x 7).
// References: tally/docs/jobs/profile-rewrite/profile-refs.json (make-profile-refs.R; R 4.3.3, lme4 1.1-35.1):
//   dense  a constrained profile coded in R with dense matrices, ML and REML criterion: compared at 1e-6
//   lme4   confint(profile), which profiles the ML deviance and reads the limits off a spline: compared at 5e-4
//          (the existing lme4 comparison in mixed.test.mjs uses 2e-3). One value is held at 3e-3 only: lme4's own two
//          runs on the same ML profile disagree by 2.5e-3 there (shift, + 0, lower: 0.246453 and 0.247057).
// Pins: tally/docs/jobs/profile-rewrite/profile-pins.json (make-pins.mjs, written on origin/main d3db5c8f5 before the rewrite).
// Run: node --test "tally/engine/mixed/test/profile-centred.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';

const here = p => new URL(p, import.meta.url);
const mixed = createMixed({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
const R = JSON.parse(readFileSync(here('../../../docs/jobs/profile-rewrite/profile-refs.json'), 'utf8'));
const P = JSON.parse(readFileSync(here('../../../docs/jobs/profile-rewrite/profile-pins.json'), 'utf8'));
const TERMS = { slopes: ['x'], shift: ['x', 'arm'], covariate: ['f', 'x'] };
const model = (name, method, slope = true) => ({ response: 'y', terms: TERMS[name], random: [slope ? { group: 'g', slopes: ['x'] } : { group: 'g' }], method });
const dataOf = (name, m, b = 1) => { const d = R.cases[name].data; return { ...d, y: d.y.map(v => v * b), x: d.x.map(v => v + m) }; };
const prof = (name, method, m, b = 1, slope = true) => { const f = mixed.fit(model(name, method, slope), dataOf(name, m, b)); assert.equal(f.ok, true, f.reason); return mixed.profile(f); };
// every miss is collected; a test fails once with all of them and the worst
const misses = () => { const list = []; let worst = 0;
  return { rel(label, x, y, tol) { const e = y === 0 ? Math.abs(x) : Math.abs(x - y) / Math.abs(y); if (!(e <= tol)) { list.push(`${label}: Tally ${x}, reference ${y} (${e.toExponential(2)} > ${tol})`); } if (e > worst || !Number.isFinite(e)) worst = e; },
    done(what) { assert.equal(list.length, 0, `${what}: ${list.length} outside, worst ${Number(worst).toExponential(2)}\n  ` + list.join('\n  ')); return worst; } };
};
const cases = Object.entries(R.cases).flatMap(([name, c]) => Object.values(c.shifts).map(s => [name, s]));

test('the references were made by R 4.3.3 and lme4 1.1-35.1, and hold the data', () => {
  assert.equal(R.versions.lme4, '1.1.35.1'); assert.match(R.versions.R, /4\.3\.3/);
  assert.deepEqual(Object.keys(R.cases), ['slopes', 'shift', 'covariate']); assert.equal(R.cases.slopes.data.y.length, 56);
  assert.ok(new Set(R.cases.covariate.rowsPerGroup).size > 1, 'the covariate case is unbalanced');
});

// ---- (a) against R ----
for (const method of ['ML', 'REML']) test(`(a) centred intercept, ${method}: SD and both limits equal the dense-matrix constrained profile coded in R at 1e-6`, () => {
  const k = misses();
  for (const [name, s] of cases) {
    const p = prof(name, method, s.shift)[0], r = s.dense[method], tag = `${name} + ${s.shift} ${method}`;
    assert.equal(p.effect, '(Intercept)', tag);
    k.rel(tag + ' sd', p.sd, r.sd, 1e-6); k.rel(tag + ' lower', p.sdLower, r.sdLower, 1e-6); k.rel(tag + ' upper', p.sdUpper, r.sdUpper, 1e-6);
    assert.equal(p.lowerAtZero, r.lowerAtZero, tag + ' lowerAtZero');
  }
  console.log(`  ${method} against dense R: worst ${k.done('dense').toExponential(2)}`);
});
test('(a) centred intercept, ML: both limits equal lme4 confint(profile) at 5e-4 wherever lme4 itself ran', () => {
  const k = misses(); let n = 0;
  for (const [name, s] of cases) {
    const l = s.lme4.ML;
    if (l.error || !Number.isFinite(l.lower[0]) || !Number.isFinite(l.upper[0])) continue; // lme4 failed on the moved covariate (slopes + 1000): the file says so
    const p = prof(name, 'ML', s.shift)[0], tag = `${name} + ${s.shift} ML lme4`;
    k.rel(tag + ' lower', p.sdLower, l.lower[0], name === 'shift' && s.shift === 0 ? 3e-3 : 5e-4); k.rel(tag + ' upper', p.sdUpper, l.upper[0], 5e-4); n++;
  }
  assert.equal(n, 7, 'seven of the eight ML cases have an lme4 profile');
  console.log(`  ML against lme4: worst ${k.done('lme4').toExponential(2)}`);
});

// ---- (b) invariance to the unit of y ----
for (const method of ['ML', 'REML']) test(`(b) centred intercept, ${method}: lower and upper limits do not move with y x 3, y x 7, y x 1e100 (1e-6 relative), day + 0, 20, 100, 300, 1000`, () => {
  const k = misses();
  for (const m of [0, 20, 100, 300, 1000]) {
    const one = prof('slopes', method, m)[0];
    assert.ok(one.sdLower > 0 && one.sdLower < one.sd && one.sd < one.sdUpper && Number.isFinite(one.sdUpper), `day + ${m} ${method}: ${one.sdLower} < ${one.sd} < ${one.sdUpper}`);
    for (const b of [3, 7, 1e100]) {
      const p = prof('slopes', method, m, b)[0], tag = `day + ${m}, y x ${b}, ${method}`;
      k.rel(tag + ' lower', p.sdLower / b, one.sdLower, 1e-6); k.rel(tag + ' upper', p.sdUpper / b, one.sdUpper, 1e-6);
    }
  }
  for (const name of ['shift', 'covariate']) { const one = prof(name, method, 20)[0], p = prof(name, method, 20, 7)[0];
    k.rel(`${name} + 20, y x 7, ${method} lower`, p.sdLower / 7, one.sdLower, 1e-6); k.rel(`${name} + 20, y x 7, ${method} upper`, p.sdUpper / 7, one.sdUpper, 1e-6); }
  console.log(`  ${method} y-scaling: worst ${k.done('invariance').toExponential(2)}`);
});

// ---- (c), (d) what must not move ----
test('(c) slope and residual rows of the random-slope models are where origin/main had them (1e-8)', () => {
  const k = misses();
  for (const [name, c] of Object.entries(P.cases)) for (const pin of Object.values(c)) {
    const p = prof(name, pin.method, pin.shift);
    assert.equal(p.length, 3);
    for (const i of [1, 2]) { const tag = `${name} + ${pin.shift} ${pin.method} ${pin.withSlope[i].effect || 'residual'}`;
      assert.equal(p[i].effect, pin.withSlope[i].effect, tag);
      k.rel(tag + ' sd', p[i].sd, pin.withSlope[i].sd, 1e-8); k.rel(tag + ' lower', p[i].sdLower, pin.withSlope[i].sdLower, 1e-8); k.rel(tag + ' upper', p[i].sdUpper, pin.withSlope[i].sdUpper, 1e-8); }
    k.rel(`${name} + ${pin.shift} ${pin.method} intercept sd (the estimate was steady)`, p[0].sd, pin.withSlope[0].sd, 1e-8);
  }
  k.done('pins');
});
test('(d) models with a random intercept only are where origin/main had them (1e-8)', () => {
  const k = misses();
  for (const [name, c] of Object.entries(P.cases)) for (const pin of Object.values(c)) {
    const p = prof(name, pin.method, pin.shift, 1, false);
    assert.equal(p.length, pin.interceptOnly.length);
    p.forEach((row, i) => { const q = pin.interceptOnly[i], tag = `${name} + ${pin.shift} ${pin.method} intercept only, row ${i}`;
      assert.equal(row.effect, q.effect, tag); assert.equal(row.limitsCaution, undefined, tag);
      k.rel(tag + ' sd', row.sd, q.sd, 1e-8); k.rel(tag + ' lower', row.sdLower, q.sdLower, 1e-8); k.rel(tag + ' upper', row.sdUpper, q.sdUpper, 1e-8); });
  }
  k.done('pins');
});

// ---- added with the rewrite (step 1): far covariates, and no limit withheld in these cases ----
test('(b) far covariate (+ 1e5, + 1e7): limits do not move with y x 7 (1e-6), and limit / shift tends to the slope\'s own limit', () => {
  const k = misses();
  for (const name of Object.keys(R.cases)) for (const method of ['ML', 'REML']) for (const m of [1e5, 1e7]) {
    const one = prof(name, method, m), p = prof(name, method, m, 7)[0], tag = `${name} + ${m} ${method}`;
    assert.equal(one[0].lowerNotFound, undefined, tag); assert.equal(one[0].upperNotFound, undefined, tag);
    k.rel(tag + ' y x 7 lower', p.sdLower / 7, one[0].sdLower, 1e-6); k.rel(tag + ' y x 7 upper', p.sdUpper / 7, one[0].sdUpper, 1e-6);
    // u0 = u0* - (mean + m) u1: as m grows the intercept is the slope times m, so the two rows must agree to about mean / m
    const slack = 300 / m;
    k.rel(tag + ' upper / shift against the slope', one[0].sdUpper / m, one[1].sdUpper, slack); k.rel(tag + ' lower / shift against the slope', one[0].sdLower / m, one[1].sdLower, slack);
  }
  k.done('far');
});
test('every limit in the reference cases comes from settled inner fits (none withheld)', () => {
  for (const [name, s] of cases) for (const method of ['ML', 'REML']) { const p = prof(name, method, s.shift)[0];
    assert.equal(p.lowerNotFound, undefined); assert.equal(p.upperNotFound, undefined); assert.ok(!Number.isNaN(p.sdLower) && !Number.isNaN(p.sdUpper)); }
});

// Two random slopes (a 3 x 3 block): no R reference. The same model written with the intercept as a column of ones
// (`one`, no centring: the route profile() already had for a first effect) must give the same limits. One value is left
// out: ML, + 0, lower limit of the intercept in a fit with the z variance at zero, where the two routes stop at two
// inner minima (0.030585 here, 0.030642 there); the lower limit from the lower minimum is the profile, so <= is required.
test('two random slopes: the centred intercept\'s limits equal those of the same model with the intercept given as a column of ones (1e-6)', () => {
  const k = misses(), d0 = R.cases.covariate.data;
  for (const [m1, m2] of [[0, 0], [3, 2], [20, 10]]) for (const method of ['ML', 'REML']) {
    const d = { ...d0, x: d0.x.map(v => v + m1), z: d0.x.map((_, i) => ((i * 37) % 11) / 2 + m2), one: d0.x.map(() => 1) };
    d.y = d0.y.map((v, i) => v + 0.3 * (d.z[i] - m2) * (((d.g[i].charCodeAt(1) * 7) % 5) - 2) / 2);
    const f = mixed.fit({ response: 'y', terms: ['x', 'z'], random: [{ group: 'g', slopes: ['x', 'z'] }], method }, d);
    const h = mixed.fit({ response: 'y', terms: ['x', 'z'], random: [{ group: 'g', intercept: false, slopes: ['one', 'x', 'z'] }], method }, d);
    assert.equal(f.ok, true, f.reason); assert.equal(h.ok, true, h.reason);
    const p = mixed.profile(f)[0], q = mixed.profile(h)[0], tag = `x + ${m1}, z + ${m2}, ${method}`;
    assert.equal(p.effect, '(Intercept)'); assert.equal(q.effect, 'one'); assert.equal(p.limitsCaution, 'centred-intercept-limits-unsteady'); assert.equal(p.upperNotFound, undefined, tag);
    k.rel(tag + ' upper', p.sdUpper, q.sdUpper, 1e-6);
    if (m1 === 0 && method === 'ML') assert.ok(p.sdLower <= q.sdLower * (1 + 1e-6) && p.sdLower > 0.99 * q.sdLower, `${tag} lower: ${p.sdLower} against ${q.sdLower}`);
    else k.rel(tag + ' lower', p.sdLower, q.sdLower, 1e-6);
  }
  k.done('two slopes');
});
