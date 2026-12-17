// Profile limits of the RESIDUAL row (job residual-limits, 25 Nov 2026;
// tally/docs/jobs/profile-rewrite/REVIEW-second-look.md, finding F1).
//   F1  the residual row took its inner fit from one warm start: where that fit has more than one minimum (every
//       variance at zero, or a correlation at +1 or -1) the limit was a local minimum, up to 1.15% too narrow, it moved
//       with the unit of y and with the way the model is written, and it carried no flag.
// References (tally/docs/jobs/residual-limits/):
//   residual-refs.json   make-residual-refs.mjs: the second reviewer's independent dense profile
//                        (tally/docs/jobs/profile-rewrite/second-look/ref2.mjs: its own likelihood, its own Nelder-Mead
//                        from many starts, a factor with free signs, no Tally code), residual SD held. It reproduces the
//                        dense profile in R of the first review (sim10 REML 0.87902159, sim1 REML 0.73471265; R is not
//                        installed here). Its numbers for sim9, the 12 "own" sets and the 3 cage sets are the reviewer's
//                        stored output (second-look/refout.txt); the others were run with the same script for this job.
// Data: tally/docs/jobs/profile-rewrite/boundary-data.json (13 sets), second-look/sim-extra.json (6 sets, the
//   reviewer's simulated sets 12, 15, 30, 39, 46, 48), second-look/own-data.json (12 slope sets; 3 sets of larvae in cages).
// Tolerance: 1e-6 relative, the reviewer's. The reference finds its limit by bisection to 3e-8 relative on a criterion
//   minimised to about 1e-12; Tally's root is to 1e-11 on the criterion. The fault was 7e-4 to 1.15e-2, and the
//   smallest spread it gave was 4e-6, so 1e-6 separates right from wrong with room on both sides. Invariance (Tally
//   against Tally) is held at the same 1e-6.
// Run: node --test "tally/engine/mixed/test/profile-residual.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';

const here = p => new URL(p, import.meta.url), json = p => JSON.parse(readFileSync(here('../../../docs/jobs/' + p), 'utf8'));
const mixed = createMixed({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
const BOUND = json('profile-rewrite/boundary-data.json'), EXTRA = json('profile-rewrite/second-look/sim-extra.json'), OWN = json('profile-rewrite/second-look/own-data.json');
const D = { ...BOUND, ...EXTRA, ...OWN }, REF = json('residual-limits/residual-refs.json').cases;
const SIMS = [...Object.keys(BOUND), ...Object.keys(EXTRA)], CAGES = Object.keys(OWN).filter(k => OWN[k].nested), METHODS = ['ML', 'REML'];
const TOL = 1e-6;

// route 'std': y ~ x + (1 + x | g); route 'one': the same model written with a column of ones, (0 + one + x | g);
// route 'cage': y ~ x + (1 | g), x the treatment of the cage (larvae within cages). b: the unit of y; m: added to x.
const memo = new Map();
function fitOf(name, method, route = 'std', b = 1, m = 0) {
  const d = D[name], data = { g: d.g, x: d.x.map(v => v + m), y: d.y.map(v => v * b), one: d.x.map(() => 1) };
  const random = route === 'cage' ? [{ group: 'g' }] : route === 'one' ? [{ group: 'g', intercept: false, slopes: ['one', 'x'] }] : [{ group: 'g', slopes: ['x'] }];
  const f = mixed.fit({ response: 'y', terms: ['x'], random, method }, data);
  assert.equal(f.ok, true, f.reason);
  return f;
}
function residual(name, method, route = 'std', b = 1, m = 0) {
  const key = [name, method, route, b, m].join('|');
  if (!memo.has(key)) { const p = mixed.profile(fitOf(name, method, route, b, m)); assert.equal(p[p.length - 1].label, 'residual'); memo.set(key, p[p.length - 1]); }
  return memo.get(key);
}
const rel = (x, y) => (x === y ? 0 : Math.abs(x - y) / Math.abs(y));
const flagged = r => !!(r.lowerNotFound || r.upperNotFound || r.upperUnbounded || r.lowerAtZero || r.outsideNumberRange) || !Number.isFinite(r.sdLower) || !Number.isFinite(r.sdUpper);

// ---- F1: the reviewer's six failing inputs ----
const SIX = [ // set, criterion, way of writing the model, unit of y, limit, the value the faulty code gave
  ['sim10', 'REML', 'std', 1, 'lo', 0.880479],
  ['sim1', 'REML', 'std', 3, 'lo', 0.743132],
  ['sim9', 'ML', 'one', 1, 'lo', 0.7196327],
  ['sim39', 'REML', 'one', 1, 'lo', 0.91708],
  ['sim30', 'REML', 'one', 1, 'hi', 1.09140056],
  ['sim48', 'ML', 'one', 1, 'hi', 1.1802067],
];
for (const [name, method, route, b, side, was] of SIX) {
  const want = REF[name][method][side];
  test(`F1: ${name} ${method}, ${route === 'one' ? 'column of ones' : 'intercept and slope'}, y x ${b}: residual ${side === 'lo' ? 'lower' : 'upper'} limit ${want.toPrecision(7)} (the fault gave ${was})`, () => {
    const r = residual(name, method, route, b), got = (side === 'lo' ? r.sdLower : r.sdUpper) / b;
    assert.ok(!flagged(r), `flagged or not finite: [${r.sdLower}, ${r.sdUpper}]`);
    assert.ok(rel(got, want) <= TOL, `got ${got}, expected ${want} (off by ${rel(got, want).toExponential(2)})`);
  });
}

// ---- every residual limit that has a reference, both ways of writing the model ----
test('reference: both residual limits of every referenced fit equal the independent dense profile (1e-6), written either way, with no flag', () => {
  const list = []; let n = 0, worst = 0;
  for (const name of Object.keys(REF)) for (const method of METHODS) {
    const ref = REF[name][method]; if (!ref) continue;
    for (const route of D[name].nested ? ['cage'] : ['std', 'one']) {
      const r = residual(name, method, route);
      if (flagged(r)) { list.push(`${name} ${method} ${route}: flagged or not finite [${r.sdLower}, ${r.sdUpper}]`); continue; }
      for (const [side, got] of [['lo', r.sdLower], ['hi', r.sdUpper]]) { if (ref[side] == null) continue;
        const e = rel(got, ref[side]); n++; if (e > worst) worst = e;
        if (!(e <= TOL)) list.push(`${name} ${method} ${route} ${side}: got ${got}, expected ${ref[side]} (${e.toExponential(2)})`); }
      if (!(rel(r.sd, ref.sd) <= 1e-5)) list.push(`${name} ${method} ${route} sd: got ${r.sd}, expected ${ref.sd}`);
    }
  }
  assert.ok(n >= 150, `only ${n} limits compared`);
  assert.equal(list.length, 0, `${n} limits, worst ${worst.toExponential(2)}\n  ` + list.join('\n  '));
});

// ---- invariance: the unit of y and the way the model is written ----
for (const method of METHODS) test(`invariance, ${method}: y x 1000, y x 0.003 and the model written with a column of ones leave the residual limits / y where they were (1e-6), on the 13 boundary sets and the 6 further sets; none flagged`, () => {
  const list = []; let worst = 0;
  for (const name of SIMS) { const a = residual(name, method);
    if (flagged(a)) list.push(`${name}: flagged or not finite [${a.sdLower}, ${a.sdUpper}]`);
    for (const route of ['std', 'one']) for (const b of [1, 1000, 0.003]) { if (route === 'std' && b === 1) continue;
      const t = residual(name, method, route, b);
      if (flagged(t)) { list.push(`${name} ${route} y x ${b}: flagged or not finite [${t.sdLower}, ${t.sdUpper}]`); continue; }
      for (const key of ['sdLower', 'sdUpper']) { const e = rel(t[key] / b, a[key]); if (e > worst) worst = e;
        if (!(e <= TOL)) list.push(`${name} ${route} y x ${b} ${key}: ${t[key] / b} for ${a[key]} (${e.toExponential(2)})`); } } }
  assert.equal(list.length, 0, `worst ${worst.toExponential(2)}\n  ` + list.join('\n  '));
});

// The two residual rows that the invariance test of profile-boundary.test.mjs leaves out (RESIDUAL_KNOWN: sim1 REML and
// sim10 REML), held here in the same way as its other rows: y x 3 and y x 7, at the covariate + 0 and + 20.
test('invariance: the two residual rows left out of profile-boundary.test.mjs (sim1 REML, sim10 REML): y x 3 and y x 7 leave the limits / y where they were (1e-6), at + 0 and + 20, and they equal the reference', () => {
  const list = [];
  for (const name of ['sim1', 'sim10']) for (const m of [0, 20]) { const a = residual(name, 'REML', 'std', 1, m), ref = REF[name].REML;
    for (const [side, key] of [['lo', 'sdLower'], ['hi', 'sdUpper']]) if (!(rel(a[key], ref[side]) <= TOL)) list.push(`${name} + ${m} ${key}: ${a[key]}, expected ${ref[side]}`);
    for (const b of [3, 7]) { const t = residual(name, 'REML', 'std', b, m);
      if (flagged(t)) { list.push(`${name} + ${m} y x ${b}: flagged or not finite`); continue; }
      for (const key of ['sdLower', 'sdUpper']) if (!(rel(t[key] / b, a[key]) <= TOL)) list.push(`${name} + ${m} y x ${b} ${key}: ${t[key] / b} for ${a[key]}`); } }
  assert.equal(list.length, 0, '\n  ' + list.join('\n  '));
});

// ---- nested data: larvae within cages (TALLY-RULES "Checking work", item 4) ----
// 2 treatments x 4 cages x 5 larvae: the cage is the unit of the treatment (8 cages, 6 df between cages), the 40
// larvae are rows of the residual. Two of the three sets have the cage variance at zero.
test('nested data, larvae within cages: 40 rows in 8 cages (6 df for the treatment); the residual limits equal the dense profile (1e-6) and do not move with the unit of y', () => {
  const list = []; let n = 0;
  assert.equal(CAGES.length, 3);
  for (const name of CAGES) for (const method of METHODS) {
    const f = fitOf(name, method, 'cage');
    assert.equal(f.n, 40); assert.equal(mixed.ranef(f)[0].levels.length, 8); assert.equal(mixed.containmentDf(f, 0), 6);
    const a = residual(name, method, 'cage'), ref = REF[name][method];
    if (flagged(a)) list.push(`${name} ${method}: flagged or not finite`);
    for (const [side, key] of [['lo', 'sdLower'], ['hi', 'sdUpper']]) { n++; if (!(rel(a[key], ref[side]) <= TOL)) list.push(`${name} ${method} ${key}: ${a[key]}, expected ${ref[side]}`); }
    for (const b of [1000, 0.003]) { const t = residual(name, method, 'cage', b);
      if (flagged(t)) { list.push(`${name} ${method} y x ${b}: flagged or not finite`); continue; }
      for (const key of ['sdLower', 'sdUpper']) if (!(rel(t[key] / b, a[key]) <= TOL)) list.push(`${name} ${method} y x ${b} ${key}: ${t[key] / b} for ${a[key]}`); }
  }
  assert.equal(n, 12);
  assert.equal(list.length, 0, '\n  ' + list.join('\n  '));
});
