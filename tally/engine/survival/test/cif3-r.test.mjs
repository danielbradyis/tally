// Fine-Gray (cif.mjs `crr`) against R cmprsk 2.2.x crr and survival (cif3-r.json, made by cif3-r.R: numbers only,
// both GPL/LGPL, run as references). The prediction se on tied times against a numerical infinitesimal jackknife,
// and a designed case pinning the censoring-group variance decision (QUESTIONS.md 19 Nov, crr cengroup variance).
// Run: node --test test/cif3-r.test.mjs (from tally/engine/survival).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createCompetingRisks } from '../cif.mjs';

const here = (p) => new URL(p, import.meta.url);
const REF = JSON.parse(readFileSync(here('./cif3-r.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const cr = createCompetingRisks({ la, dist: await loadDist() });
const C = REF.cases;
const arr = (v) => (Array.isArray(v) ? v : [v]);
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const nearRel = (what, a, b, tol) => assert.ok(rel(a, b) <= tol || Math.abs(a - b) < 1e-13, `${what}: ${a} vs ${b} (rel ${rel(a, b)})`);
const fit = (c, cengroup = true) => cr.crr({ time: c.data.time, status: c.data.status, x: { x: c.data.x }, ...(cengroup ? { cengroup: arr(c.data.cg) } : {}) }, { cause: 1, newdata: [{ x: c.z0 }] });
const sameCoef = (what, f, r, tol = 1e-8) => {
  assert.equal(f.ok, true, `${what}: ${f.reason}`);
  assert.equal(r.converged, true);
  nearRel(`${what} coef`, f.coef[0], arr(r.coef)[0], tol);
  nearRel(`${what} loglik`, f.logPseudoLik, r.loglik, 1e-10);
};

test('cif3-r.json: made by cmprsk 2.2.x, every case present', () => {
  assert.match(REF.made_by, /cmprsk 2\.2\./);
  for (const k of ['tied', 'copies']) assert.ok(C[k], k);
});

test('tied times (event, competing and censoring ties): crr matches to 1e-8; prediction se within 0.3% and coefficient variance within 0.1% of the numerical jackknife', () => {
  const c = C.tied, f = fit(c);
  assert.ok(new Set(c.data.time).size < c.data.time.length / 4, 'heavily tied');
  sameCoef('tied', f, c.crr);
  nearRel('tied var (one censoring group)', f.vcov[0][0], c.crr.var, 1e-8);
  nearRel('coef = coxph rebuild', f.coef[0], c.coef_fg, 1e-6);
  assert.ok(rel(f.vcov[0][0], c.var_ij) < 1e-3, `var ${f.vcov[0][0]} vs jackknife ${c.var_ij}`);
  const pr = f.predicted[0];
  assert.deepEqual(pr.time, arr(c.time));
  pr.cumhaz.forEach((v, j) => nearRel(`cumhaz ${j}`, v, arr(c.cumhaz)[j], 1e-7));
  pr.se.forEach((v, j) => assert.ok(rel(v / Math.exp(-pr.cumhaz[j]), arr(c.se_cumhaz)[j]) < 0.003, `se ${j}`));
});

// Two censoring groups that are identical copies: each group's G is the pooled G, so a variance whose G term uses
// all events (the engine, QUESTIONS.md 19 Nov) equals crr's one-group variance; crr's cengroup variance keeps
// only that group's events in each G term and so keeps about half of the G term.
test('censoring groups as identical copies: the engine equals its own and crr\'s one-group fit (1e-10, 1e-6); crr cengroup keeps about half the G term', () => {
  const c = C.copies, f = fit(c), f1 = fit(c, false);
  // crr here at gtol 1e-9 (at 1e-12 it does not converge), so engine against crr to 1e-6; engine against itself 1e-10
  sameCoef('copies', f, c.crr, 1e-6);
  sameCoef('copies one group', f1, c.crr_onegroup, 1e-6);
  nearRel('coefficient = the single copy', f.coef[0], arr(c.crr_single.coef)[0], 1e-6);
  nearRel('engine: cengroup var = one-group var', f.vcov[0][0], f1.vcov[0][0], 1e-10);
  nearRel('engine one-group var = crr one-group var', f1.vcov[0][0], c.crr_onegroup.var, 1e-6);
  const gEng = f.vcov[0][0] - c.var_noG, gCrr = c.crr.var - c.var_noG, ratio = gCrr / gEng;
  assert.ok(Math.abs(gEng) > 1e-3 * c.var_noG, `G term visible: ${gEng}`);
  assert.ok(ratio > 0.4 && ratio < 0.65, `crr keeps ${ratio} of the G term`);
  assert.ok(Math.sign(c.var_ij - c.var_noG) === Math.sign(gEng), 'jackknife G term has the engine sign');
  assert.ok(rel(f.vcov[0][0], c.var_ij) < rel(c.crr.var, c.var_ij), 'engine closer to the jackknife than crr');
  const pr = f.predicted[0], p1 = f1.predicted[0];
  pr.se.forEach((v, j) => nearRel(`prediction se ${j} = one group`, v, p1.se[j], 1e-10));
  // 40 distinct rows: within 0.05% of the jackknife up to the second last event time, 0.32% at the last
  pr.se.forEach((v, j) => assert.ok(rel(v / Math.exp(-pr.cumhaz[j]), arr(c.se_cumhaz)[j]) < 0.005, `se ${j}`));
});
