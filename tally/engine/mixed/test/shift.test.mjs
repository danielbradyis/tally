// Slopes on a shifted covariate (mixed-8): y ~ x + arm with (1 + x | holder) and with (1 | holder) + (0 + x | holder),
// x moved by 0, 1e3, 1e5, 1e7. The fit works on standardised columns (build, `standardise`) and maps back.
// R numbers: make-shift-refs.R -> shift-refs.json (lme4 1.1-35.1 on the centred or scaled covariate, an exact
// reparametrisation, mapped back in R; pbkrtest 0.5.2 for Kenward-Roger). Run: npm test (from tally/engine/mixed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';
import { shiftDesigns, SHIFTS } from './confound-data.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mixed = createMixed({ la, dist: await loadDist() });
const R = JSON.parse(readFileSync(here('shift-refs.json'), 'utf8')), D = JSON.parse(readFileSync(here('shift-data.json'), 'utf8'));
const T = 1e-6;
// relative, with an absolute floor for values near zero (a variance at 0 against R's 3.5e-8)
const close = (label, x, y, floor = 1) => assert.ok(Math.abs(x - y) <= T * Math.max(floor, Math.abs(y)), `${label}: Tally ${x}, R ${y}`);
const each = (label, xs, ys) => { assert.equal(xs.length, ys.length, label); xs.forEach((x, i) => close(`${label}[${i}]`, x, ys[i], 0)); };

test('data match the file R read', () => {
  for (const [k, v] of Object.entries(shiftDesigns)) { const { by, ...rest } = D[k]; assert.equal(by, v.by, k); assert.deepEqual(v.data, rest, k); }
  assert.deepEqual(R.versions.lme4, '1.1.35.1');
});

// Unstructured: the same model at every shift (exact reparametrisation), so every shift is compared with R.
// Diagonal: not invariant to the shift; compared at 0 and 1e3 (1e5 and 1e7: see the last test).
const compared = [...SHIFTS.map(s => 'un_' + s), 'dg_0', 'dg_1000'];
for (const k of compared) test(`${k}: estimates, SEs, variances, criterion, Kenward-Roger SE and df equal lme4 / pbkrtest at 1e-6`, () => {
  const r = R[k], un = k.startsWith('un_');
  for (const algebra of ['auto', 'dense', 'supernodal']) {
    const f = mixed.fit({ ...shiftDesigns[k].model, algebra }, shiftDesigns[k].data), tag = `${k} ${algebra}`;
    assert.equal(f.ok, true, `${tag}: ${f.reason}`);
    assert.ok(f.criterion <= r.remlCrit + 1e-9 * Math.abs(r.remlCrit), `${tag}: criterion ${f.criterion} above lme4's ${r.remlCrit}`);
    close(`${tag} criterion`, f.criterion, r.remlCrit);
    each(`${tag} fixef`, f.coefficients, r.fixef); each(`${tag} se`, f.se, r.se);
    each(`${tag} KR se`, f.seAdj, r.seAdj); each(`${tag} KR df`, f.tests.map(t => t.df), r.ddf);
    close(`${tag} sigma2`, f.sigma2, r.sigma2, 0);
    const v = un ? f.varcomp[0].cov : null;
    if (un) { close(`${tag} v0`, v[0][0], r.varcomp.v0, 0); close(`${tag} v01`, v[1][0], r.varcomp.v01, 0); close(`${tag} v1`, v[1][1], r.varcomp.v1, 0); }
    else { close(`${tag} v0`, f.varcomp[0].cov[0][0], r.varcomp.v0, f.sigma2); close(`${tag} v1`, f.varcomp[1].cov[0][0], r.varcomp.v1, 0); }
  }
});

test('two optimiser starts reach the same optimum (every shift, both covariances)', () => {
  for (const [k, d] of Object.entries(shiftDesigns)) {
    const f = mixed.fit(d.model, d.data), s = f.convergence.starts.slice().sort((a, b) => a - b);
    assert.ok(s[1] - s[0] <= 1e-6 * Math.abs(s[0]), `${k}: starts ${s}`);
    assert.ok(s[0] >= f.criterion - 1e-6 * Math.abs(f.criterion), `${k}: polish ${f.criterion} far below the starts ${s}`);
    assert.ok(f.convergence.evaluations < 3000, `${k}: ${f.convergence.evaluations} evaluations`);
  }
});

test('unstructured: the fit does not depend on the shift (criterion, slope numbers, KR at 1e-9)', () => {
  const a = mixed.fit(shiftDesigns.un_0.model, shiftDesigns.un_0.data);
  for (const s of SHIFTS.slice(1)) {
    const f = mixed.fit(shiftDesigns['un_' + s].model, shiftDesigns['un_' + s].data), c = (l, x, y) => assert.ok(Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(y)), `${s} ${l}: ${x} ${y}`);
    c('criterion', f.criterion, a.criterion); c('slope var', f.varcomp[0].cov[1][1], a.varcomp[0].cov[1][1]);
    for (const j of [1, 2, 3]) { c(`b${j}`, f.coefficients[j], a.coefficients[j]); c(`KR se${j}`, f.seAdj[j], a.seAdj[j]); c(`KR df${j}`, f.tests[j].df, a.tests[j].df); }
  }
});

test('diagonal at 1e5 and 1e7: fits (the separation of the two variances is below double precision there)', () => {
  // x / rms(x) varies by 3e-5 (1e5) and 3e-7 (1e7): one evaluation of the same point in two parametrisations differs
  // by 3e-4 and 2 units of the criterion, and lme4's two starts differ too (R crits). Not compared: NOTES, mixed-8.
  for (const k of ['dg_100000', 'dg_10000000']) { const f = mixed.fit(shiftDesigns[k].model, shiftDesigns[k].data); assert.equal(f.ok, true, k); }
  for (const k of ['dg_100000', 'dg_10000000']) assert.ok(Math.abs(R[k].crits[0] - R[k].crits[1]) > 1e-4, `${k}: lme4's starts now agree; compare with R`);
});

test('profile limits of the slope variance and the residual do not depend on the shift (unstructured, 1e-6)', () => {
  // Review of mixed-8: profile() on the caller's columns gave [0.019, 0.028] at 1e5 for [0.00088, 0.1166].
  const p0 = mixed.profile(mixed.fit(shiftDesigns.un_0.model, shiftDesigns.un_0.data));
  for (const s of SHIFTS.slice(1)) {
    const p = mixed.profile(mixed.fit(shiftDesigns['un_' + s].model, shiftDesigns['un_' + s].data));
    for (const i of [1, 2]) for (const key of ['lower', 'upper', 'variance']) close(`${s} ${p[i].label} ${p[i].effect} ${key}`, p[i][key], p0[i][key], 0);
    assert.equal(p[0].caution, s >= 1e5 ? 'covariate-far-from-zero' : undefined, `${s}: intercept caution`);
  }
});
