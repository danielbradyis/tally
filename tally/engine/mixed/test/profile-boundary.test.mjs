// Profile limits at the edge of the parameter space: a variance at zero, a correlation at +1 or -1 (job profile-rewrite,
// fix round; tally/docs/jobs/profile-rewrite/REVIEW.md findings 4a, 4b, 4c and their siblings).
//   4a  a local minimum of an inner fit was taken for the profile: a limit too narrow, with no flag
//   4b  a right limit was withheld (upperNotFound) on a fit at the boundary
//   4c  an estimate of about 1e-37 was not treated as zero: the upper limit came back infinite
// References (tally/docs/jobs/profile-rewrite/):
//   boundary-data.json          the data (make-boundary-data.mjs: the reviewer's simulated sets and two of its fresh sets)
//   boundary-refs.json          make-boundary-refs.R (R 4.3.3, lme4 1.1-35.1): `dense`, a profile coded in R with dense
//                               matrices, ML and REML criterion, the boundary fits always compared; and lme4's confint
//   boundary-review-refs.json   the reviewer's own dense profile of the intercept, copied from review-probes/
//   boundary-data-fresh.json, boundary-refs-fresh.json   the reviewer's fresh sets A to F, same R script (--fresh)
//   boundary-pins.json          make-boundary-pins.mjs: the rows profile() gave before the fix (no-drift test)
// Tolerance: a limit equals the dense reference to 1e-6 relative plus 1e-8 residual SDs (the dense profile's own root
// and optimiser tolerance; the same 1e-6 as profile-centred.test.mjs). lme4 reads its limits off a spline and warns or
// fails on most of these fits: it is compared, at 2e-3 as in mixed.test.mjs, only where it ran with no warning.
// Run: node --test "tally/engine/mixed/test/profile-boundary.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';

const here = p => new URL(p, import.meta.url), json = p => JSON.parse(readFileSync(here('../../../docs/jobs/profile-rewrite/' + p), 'utf8'));
const mixed = createMixed({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
const D = json('boundary-data.json'), R = json('boundary-refs.json'), V = json('boundary-review-refs.json');
const NAMES = Object.keys(D), SHIFTS = [0, 20], METHODS = ['ML', 'REML'];
// step 3: the reviewer's six fresh sets with no fault in the review (same R script, --fresh), and the rows before the fix
const DF = json('boundary-data-fresh.json'), RF = json('boundary-refs-fresh.json'), P = json('boundary-pins.json'), FRESH = Object.keys(DF);
// route 'std': y ~ x + (1 + x | g), the intercept profiled through `turned` once x is centred for the fit;
// route 'one': the same model written with a column of ones, (0 + one + x | g), where the intercept is one parameter.
const memo = new Map();
const prof = (name, m, method, route = 'std', b = 1) => {
  const key = [name, m, method, route, b].join('|');
  if (!memo.has(key)) {
    const d = D[name] || DF[name], data = { g: d.g, x: d.x.map(v => v + m), y: d.y.map(v => v * b), one: d.x.map(() => 1) };
    const f = mixed.fit({ response: 'y', terms: ['x'], random: [route === 'one' ? { group: 'g', intercept: false, slopes: ['one', 'x'] } : { group: 'g', slopes: ['x'] }], method }, data);
    assert.equal(f.ok, true, f.reason);
    const p = mixed.profile(f); assert.equal(p.length, 3);
    memo.set(key, { intercept: p[0], slope: p[1], residual: p[2] });
  }
  return memo.get(key);
};
const ref = (name, m, method) => (R.cases[name] || RF.cases[name]).shifts['m' + m][method];
const misses = () => { const list = [];
  return { // one row of Tally against one reference row { sd, sdLower, sdUpper, lowerAtZero }; sigma: the residual SD
    row(label, t, r, sigma, tol = 1e-6) {
      const bad = why => list.push(`${label}: ${why}; Tally sd ${t.sd} [${t.sdLower}, ${t.sdUpper}]${t.upperUnbounded ? ' upperUnbounded' : ''}${t.upperNotFound ? ' upperNotFound' : ''}${t.lowerNotFound ? ' lowerNotFound' : ''}, reference sd ${r.sd} [${r.sdLower}, ${r.sdUpper}]`);
      const near = (x, y) => Math.abs(x - y) <= tol * Math.abs(y) + 1e-8 * sigma;
      if (t.upperNotFound || t.lowerNotFound) return bad('a limit is withheld');
      if (t.upperUnbounded || !Number.isFinite(t.sdUpper)) return bad('the upper limit is not finite');
      if (!near(t.sdUpper, r.sdUpper)) return bad(`upper limit off by ${(Math.abs(t.sdUpper - r.sdUpper) / r.sdUpper).toExponential(2)}`);
      if (r.sdLower != null && !near(t.sdLower, r.sdLower)) return bad('lower limit off');
      if (r.lowerAtZero != null && t.lowerAtZero !== r.lowerAtZero) return bad('lowerAtZero differs');
      // the SD itself: 1e-5, or zero to 1e-4 residual SDs where the reference is zero (the criterion is flat there)
      if (r.sd != null && !(Math.abs(t.sd - r.sd) <= 1e-5 * r.sd + (r.sd < 1e-4 * sigma ? 1e-4 * sigma : 0))) return bad('SD off');
      return null;
    },
    done(what) { assert.equal(list.length, 0, `${what}: ${list.length} wrong\n  ` + list.join('\n  ')); } };
};
const isZero = e => e.intercept.sd < 1e-4 * e.sigma && e.slopeSd < 1e-4 * e.sigma, isEdge = e => !isZero(e) && Math.abs(e.rho) > 1 - 1e-6;

test('the references: R 4.3.3, lme4 1.1-35.1; at least two fits with every variance at zero and two with the correlation at +1 or -1, ML and REML', () => {
  assert.equal(R.versions.lme4, '1.1.35.1'); assert.match(R.versions.R, /4\.3\.3/);
  assert.deepEqual(Object.keys(R.cases), NAMES);
  for (const method of METHODS) {
    const zero = NAMES.filter(n => isZero(ref(n, 0, method))), edge = NAMES.filter(n => isEdge(ref(n, 0, method)));
    assert.ok(zero.length >= 2, `${method}: fits with zero variance: ${zero}`); assert.ok(edge.length >= 2, `${method}: fits with correlation +1 or -1: ${edge}`);
  }
  for (const [name, c] of Object.entries(V.cases)) for (const s of Object.values(c)) for (const method of METHODS) { // the two dense profiles agree
    const mine = R.cases[name].shifts['m' + s.shift]; if (!mine) continue;
    assert.ok(Math.abs(mine[method].intercept.sdUpper - s[method].sdUpper) <= 1e-7 * s[method].sdUpper, `${name} + ${s.shift} ${method}: ${mine[method].intercept.sdUpper} and ${s[method].sdUpper}`);
  }
});

// ---- 4a: a local minimum of an inner fit ----
test('4a: sim9, ML, + 0: the upper limit of the intercept is 1.32590, not 1.20619 (reviewer\'s dense profile and this job\'s)', () => {
  const k = misses(), r = ref('sim9', 0, 'ML');
  k.row('against the reviewer', prof('sim9', 0, 'ML').intercept, V.cases.sim9.m0.ML, r.sigma);
  k.row('against this job\'s dense profile', prof('sim9', 0, 'ML').intercept, r.intercept, r.sigma);
  k.done('sim9');
});
test('4a: sim28, ML, + 20: the upper limit of the intercept is 4.45775, not 4.42129', () => {
  const k = misses(), r = ref('sim28', 20, 'ML'); assert.ok(Math.abs(r.intercept.sdUpper - 4.45775) < 1e-5);
  k.row('sim28', prof('sim28', 20, 'ML').intercept, r.intercept, r.sigma); k.done('sim28');
});
test('4a sibling, the route with a column of ones: sim22, ML, + 20 (6.52717, not 6.49634) and sim35, REML, + 20 (12.63028, not 12.31117)', () => {
  const k = misses();
  for (const [name, method, about] of [['sim22', 'ML', 6.52717], ['sim35', 'REML', 12.63028]]) { const r = ref(name, 20, method); assert.ok(Math.abs(r.intercept.sdUpper - about) < 1e-5, `${name}: reference ${r.intercept.sdUpper}`);
    k.row(`${name} ${method} + 20, ones`, prof(name, 20, method, 'one').intercept, r.intercept, r.sigma); }
  k.done('ones route');
});
test('4a sibling, the slope: sim35 with a column of ones, REML + 0 (0.545223, not 0.544634) and ML + 20 (0.522935, not 0.522687)', () => {
  const k = misses();
  for (const [method, m, about] of [['REML', 0, 0.545223], ['ML', 20, 0.522935]]) { const r = ref('sim35', 0, method); assert.ok(Math.abs(r.slope.sdUpper - about) < 1e-6, `reference ${r.slope.sdUpper}`);
    k.row(`sim35 ${method} + ${m}, ones, slope`, prof('sim35', m, method, 'one').slope, r.slope, r.sigma); }
  k.done('slope route');
});

// ---- 4b: a right limit withheld at the boundary ----
test('4b: H_int0 (correlation +1), REML, + 0: the upper limit of the intercept is given, 0.78657723', () => {
  const t = prof('H_int0', 0, 'REML').intercept, k = misses(), r = ref('H_int0', 0, 'REML');
  assert.equal(t.upperNotFound, undefined, 'upperNotFound');
  k.row('against the reviewer', t, V.cases.H_int0.m0.REML, r.sigma); k.row('against this job\'s dense profile', t, r.intercept, r.sigma); k.done('H_int0');
});

// ---- 4c: an estimate that is zero to rounding ----
for (const method of METHODS) test(`4c: G_none (no random effect), ${method}: the intercept's upper limit is finite at + 0, 20, 100 and 1e5 (reviewer's dense profile), the lower limit is 0 and flagged`, () => {
  const k = misses();
  for (const s of Object.values(V.cases.G_none)) { const t = prof('G_none', s.shift, method).intercept, r = s[method];
    k.row(`+ ${s.shift}`, t, { sdUpper: r.sdUpper, sdLower: 0, lowerAtZero: true }, r.sigma);
    assert.ok(t.sd < 1e-7 * r.sigma, `+ ${s.shift}: the SD is zero to rounding: ${t.sd}`); }
  k.done('G_none intercept');
});
test('4c sibling, the slope: G_none, both routes, ML and REML, + 0 and + 20: finite upper limit (REML 0.19056), lower limit 0 and flagged', () => {
  const k = misses(); assert.ok(Math.abs(ref('G_none', 0, 'REML').slope.sdUpper - 0.19056) < 1e-5);
  for (const method of METHODS) for (const m of SHIFTS) for (const route of ['std', 'one']) { const r = ref('G_none', 0, method), t = prof('G_none', m, method, route).slope;
    k.row(`${method} + ${m} ${route}`, t, { ...r.slope, sd: null }, r.sigma); assert.equal(t.lowerAtZero, true); assert.equal(t.sdLower, 0); assert.ok(t.sd < 1e-7 * r.sigma); }
  k.done('G_none slope');
});

// ---- every boundary data set, every row, both routes ----
for (const method of METHODS) for (const route of ['std', 'one']) test(`all 13 boundary data sets, ${method}, ${route === 'one' ? 'column of ones' : 'intercept and slope'}: intercept and slope limits equal the dense profile at + 0 and + 20; none withheld, none infinite`, () => {
  const k = misses();
  for (const name of NAMES) for (const m of SHIFTS) { const r = ref(name, m, method), s = ref(name, 0, method).slope, t = prof(name, m, method, route);
    k.row(`${name} + ${m} intercept`, t.intercept, r.intercept, r.sigma); k.row(`${name} + ${m} slope`, t.slope, s, r.sigma); }
  k.done(`${method} ${route}`);
});
test('the two routes agree with each other on every boundary data set (1e-7)', () => {
  const list = [];
  for (const name of NAMES) for (const m of SHIFTS) for (const method of METHODS) for (const row of ['intercept', 'slope']) { const a = prof(name, m, method)[row], b = prof(name, m, method, 'one')[row];
    for (const key of ['sdLower', 'sdUpper']) if (!(Math.abs(a[key] - b[key]) <= 1e-7 * Math.abs(b[key]) + 1e-9 * prof(name, m, method).residual.sd)) list.push(`${name} + ${m} ${method} ${row} ${key}: ${a[key]} and ${b[key]}`); }
  assert.equal(list.length, 0, list.join('\n  '));
});

// ---- lme4, where it ran clean ----
test('lme4 confint(profile), ML, where it ran with no warning and no error: intercept and slope limits at 2e-3', () => {
  const list = []; let n = 0;
  for (const name of NAMES) for (const m of SHIFTS) { const l = R.cases[name].shifts['m' + m].lme4ML; if (l.error || l.warnings.length) continue;
    n++; const t = prof(name, m, 'ML'), sigma = ref(name, m, 'ML').sigma;
    for (const [row, i] of [['intercept', 0], ['slope', 2]]) for (const [key, v] of [['sdLower', l.lower[i]], ['sdUpper', l.upper[i]]])
      if (!(Math.abs(t[row][key] - v) <= 2e-3 * Math.abs(v) + 1e-4 * sigma)) list.push(`${name} + ${m} ${row} ${key}: Tally ${t[row][key]}, lme4 ${v}`); }
  assert.ok(n >= 1, 'no clean lme4 run'); assert.equal(list.length, 0, `${n} clean runs\n  ` + list.join('\n  '));
});

// ---- step 3: the limits do not move with the unit of y or the origin of the covariate; nothing else drifted ----
// Known and NOT part of this fix (reported, NOTES.md): the residual row's lower limit on two fits with every variance at
// zero moves with the unit of y (sim1 REML 0.7347 or 0.7431, sim10 REML 0.8805 or 0.8790; the same before the fix and
// on main). Those two residual rows are left out here; every other row of every fit is held.
const RESIDUAL_KNOWN = new Set(['sim1|REML', 'sim10|REML']);
const flagsOf = r => [r.lowerAtZero, r.upperUnbounded, !!r.upperNotFound, !!r.lowerNotFound].join();
for (const method of METHODS) test(`invariance, ${method}: y x 3 and y x 7 leave every limit / y where it was (1e-6), at + 0 and + 20, on all 13 boundary sets`, () => {
  const list = []; let worst = 0;
  for (const name of NAMES) for (const m of SHIFTS) { const a = prof(name, m, method);
    for (const b of [3, 7]) { const t = prof(name, m, method, 'std', b);
      for (const row of ['intercept', 'slope', 'residual']) { if (row === 'residual' && RESIDUAL_KNOWN.has(name + '|' + method)) continue;
        if (flagsOf(t[row]) !== flagsOf(a[row])) { list.push(`${name} + ${m} y x ${b} ${row}: flags ${flagsOf(t[row])} for ${flagsOf(a[row])}`); continue; }
        for (const key of ['sdLower', 'sdUpper']) { const x = t[row][key] / b, y = a[row][key], e = x === y ? 0 : Math.abs(x - y) / Math.abs(y); if (e > worst) worst = e;
          if (!(e <= 1e-6)) list.push(`${name} + ${m} y x ${b} ${row} ${key}: ${x} for ${y}`); } } } }
  assert.equal(list.length, 0, `worst ${worst.toExponential(2)}\n  ` + list.join('\n  '));
});
for (const method of METHODS) test(`invariance, ${method}: the covariate + 20 and + 100 leaves the slope and residual limits where they were at + 0 (1e-6), and no limit is withheld or infinite, on all 13 boundary sets`, () => {
  const list = []; let worst = 0;
  for (const name of NAMES) { const a = prof(name, 0, method);
    for (const m of [20, 100]) { const t = prof(name, m, method);
      for (const row of ['intercept', 'slope', 'residual']) if (t[row].upperNotFound || t[row].lowerNotFound || t[row].upperUnbounded || !Number.isFinite(t[row].sdUpper) || !Number.isFinite(t[row].sdLower)) list.push(`${name} + ${m} ${row}: [${t[row].sdLower}, ${t[row].sdUpper}] withheld or infinite`);
      for (const row of ['slope', 'residual']) for (const key of ['sdLower', 'sdUpper']) { const x = t[row][key], y = a[row][key], e = x === y ? 0 : Math.abs(x - y) / Math.abs(y); if (e > worst) worst = e;
        if (!(e <= 1e-6)) list.push(`${name} + ${m} ${row} ${key}: ${x} for ${y}`); } } }
  assert.equal(list.length, 0, `worst ${worst.toExponential(2)}\n  ` + list.join('\n  '));
});
test('the fresh sets A to F (review rows 3 and 5): intercept and slope limits equal the dense profile, both routes, ML and REML, + 0 and + 20; F_rhoMinus ML slope upper is 0.82676, not 0.81982 (4a sibling found in this round)', () => {
  const k = misses(); assert.deepEqual(Object.keys(RF.cases), FRESH); assert.ok(Math.abs(ref('F_rhoMinus', 0, 'ML').slope.sdUpper - 0.82676) < 1e-5);
  for (const name of FRESH) for (const method of METHODS) for (const m of SHIFTS) for (const route of ['std', 'one']) { const r = ref(name, m, method), s = ref(name, 0, method).slope, t = prof(name, m, method, route);
    k.row(`${name} ${method} + ${m} ${route} intercept`, t.intercept, r.intercept, r.sigma); k.row(`${name} ${method} + ${m} ${route} slope`, t.slope, s, r.sigma); }
  k.done('fresh sets');
});
// No drift: rows that were right before the fix are where they were (1e-8): every residual row and every row of the
// model with a random intercept only, on the 8 fresh sets and the 13 boundary sets; and every slope row but those the
// fix was for: a pin that was infinite (4c sibling) and F_rhoMinus ML (4a sibling: held to the dense profile above).
// An SD that was 1e-34 or less and is now reported as 0 (4c: zero to rounding, below 1e-7 residual SDs) has not moved.
test('no drift: residual rows, intercept-only models and the slope rows that were right equal their values before the fix (1e-8)', () => {
  const list = []; let n = 0, skipped = 0;
  const same = (label, t, pin, sigma) => { n++; for (const key of ['sd', 'sdLower', 'sdUpper']) if (!(t[key] === pin[key] || Math.abs(t[key] - pin[key]) <= 1e-8 * Math.abs(pin[key]) || (key === 'sd' && t.sd === 0 && pin.sd < 1e-7 * sigma))) list.push(`${label} ${key}: ${t[key]}, before ${pin[key]}`);
    if (t.lowerAtZero !== pin.lowerAtZero || t.upperUnbounded !== pin.upperUnbounded) list.push(`${label}: flags differ`); };
  for (const [name, c] of Object.entries(P.cases)) for (const pin of Object.values(c)) { const d = D[name] || DF[name], data = { g: d.g, x: d.x.map(v => v + pin.shift), y: d.y }, label = `${name} + ${pin.shift} ${pin.method}`;
    const t = prof(name, pin.shift, pin.method);
    same(label + ' residual', t.residual, pin.withSlope[2]);
    if (pin.withSlope[1].upperUnbounded || (name === 'F_rhoMinus' && pin.method === 'ML')) skipped++; else same(label + ' slope', t.slope, pin.withSlope[1], t.residual.sd);
    const f = mixed.fit({ response: 'y', terms: ['x'], random: [{ group: 'g' }], method: pin.method }, data); assert.equal(f.ok, true, f.reason);
    mixed.profile(f).forEach((r, i) => same(`${label} intercept only, row ${i}`, r, pin.interceptOnly[i])); }
  assert.equal(Object.keys(P.cases).length, 19); assert.equal(skipped, 24, 'slope rows the fix was for: 22 infinite before (4c sibling) and F_rhoMinus ML at + 0 and + 20 (4a sibling)');
  assert.equal(list.length, 0, `${n} rows\n  ` + list.join('\n  '));
});
