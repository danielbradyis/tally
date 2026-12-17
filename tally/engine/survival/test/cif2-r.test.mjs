// Fine-Gray extras (cif.mjs `crr`) against R cmprsk 2.2.x crr / predict.crr and survival (cif2-r.json, made by
// cif2-r.R: numbers only, both GPL/LGPL, run as references). Censoring groups (cengroup), time-varying covariates
// (cov2/tf), predicted cumulative incidence and its se (survfit infinitesimal jackknife with no censoring; a
// bootstrap with censoring), and a fit that takes the step-halving path.
// Run: node --test test/cif2-r.test.mjs (from tally/engine/survival).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createCompetingRisks } from '../cif.mjs';

const here = (p) => new URL(p, import.meta.url);
const REF = JSON.parse(readFileSync(here('./cif2-r.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const cr = createCompetingRisks({ la, dist: await loadDist() });
const C = REF.cases;
const arr = (v) => (Array.isArray(v) ? v : [v]);
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const nearRel = (what, a, b, tol) => assert.ok(rel(a, b) <= tol || Math.abs(a - b) < 1e-13, `${what}: ${a} vs ${b} (rel ${rel(a, b)})`);
const sameFit = (what, f, r, tol = 1e-8, varTol = tol) => {
  assert.equal(f.ok, true, `${what}: ${f.reason}`);
  assert.equal(r.converged, true);
  arr(r.coef).forEach((b, a) => nearRel(`${what} coef ${a}`, f.coef[a], b, tol));
  const rv = arr(r.var), p = Math.round(Math.sqrt(rv.length)); // varTol scaled by sqrt(V_aa V_bb) off the diagonal
  rv.forEach((v, a) => { const s = Math.sqrt(rv[(a % p) * (p + 1)] * rv[Math.floor(a / p) * (p + 1)]);
    assert.ok(Math.abs(f.vcov.flat()[a] - v) <= varTol * s, `${what} var ${a}: ${f.vcov.flat()[a]} vs ${v}`); }); // column-major = row-major (symmetric)
  nearRel(`${what} loglik`, f.logPseudoLik, r.loglik, 1e-10);
  nearRel(`${what} null loglik`, f.logPseudoLikNull, r.loglik_null, 1e-10);
};
const tf1 = (t) => [Math.log(t)];
const tf2 = (t) => [t, t > 5 ? 1 : 0];

test('cif2-r.json: made by cmprsk 2.2.x, every case present', () => {
  assert.match(REF.made_by, /cmprsk 2\.2\./);
  for (const k of ['cengroup2', 'cengroup3', 'tv', 'predict', 'ij', 'ij_cens', 'ij_cengroup', 'bootstrap', 'halving']) assert.ok(C[k], k);
});

// With censoring groups crr's variance differs from the influence-function (and jackknife) variance by about
// 0.1% (NOTES-GRAY.md); coefficients and log pseudo-likelihoods match to 1e-8, variances to 1%.
const CGV = 0.01;
test('censoring groups (crr cengroup): two levels with ties, both causes; three numeric levels (cmprsk: coef 1e-8, var 1%)', () => {
  const d = C.cengroup2.data;
  const f1 = cr.crr({ time: d.time, status: d.status, x: { x1: d.x1, x2: d.x2 }, cengroup: d.cg }, { cause: 1 });
  sameFit('cengroup2 cause 1', f1, C.cengroup2.cause1, 1e-8, CGV);
  assert.deepEqual(f1.cengroups, ['site A', 'site B'].filter((v) => d.cg.includes(v)).sort((a, b) => d.cg.indexOf(a) - d.cg.indexOf(b)));
  sameFit('cengroup2 cause 2', cr.crr({ time: d.time, status: d.status, x: { x1: d.x1 }, cengroup: d.cg }, { cause: 2 }), C.cengroup2.cause2, 1e-8, CGV);
  const plain = cr.crr({ time: d.time, status: d.status, x: { x1: d.x1, x2: d.x2 } }, { cause: 1 });
  sameFit('plain', plain, C.cengroup2.plain);
  assert.ok(Math.abs(plain.coef[0] - f1.coef[0]) > 1e-4, 'the groups change the fit');
  const e = C.cengroup3.data;
  sameFit('cengroup3', cr.crr({ time: e.time, status: e.status, x: { x1: e.x1, x2: e.x2 }, cengroup: e.cg }, { cause: 1 }), C.cengroup3.cause1, 1e-8, CGV);
});

test('censoring groups: one level equals no groups; row order changes nothing', () => {
  const d = C.cengroup2.data, n = d.time.length;
  const a = cr.crr({ time: d.time, status: d.status, x: { x1: d.x1, x2: d.x2 } }, { cause: 1 });
  const b = cr.crr({ time: d.time, status: d.status, x: { x1: d.x1, x2: d.x2 }, cengroup: new Array(n).fill(1) }, { cause: 1 });
  a.coef.forEach((v, k) => nearRel('coef', b.coef[k], v, 1e-10)); a.se.forEach((v, k) => nearRel('se', b.se[k], v, 1e-10));
  const perm = Array.from({ length: n }, (_, i) => (i * 37) % n), P = (c) => perm.map((i) => c[i]);
  const f = cr.crr({ time: d.time, status: d.status, x: { x1: d.x1, x2: d.x2 }, cengroup: d.cg }, { cause: 1 });
  const g = cr.crr({ time: P(d.time), status: P(d.status), x: { x1: P(d.x1), x2: P(d.x2) }, cengroup: P(d.cg) }, { cause: 1 });
  f.coef.forEach((v, k) => nearRel('perm coef', g.coef[k], v, 1e-10)); f.se.forEach((v, k) => nearRel('perm se', g.se[k], v, 1e-10));
});

test('time-varying covariates (crr cov2/tf): log t; two columns t and t > 5; with censoring groups and cause 2 (cmprsk, 1e-8)', () => {
  const d = C.tv.data;
  const f1 = cr.crr({ time: d.time, status: d.status, x: { x1: d.x1 }, x2: { x2: d.x2 } }, { cause: 1, tf: tf1 });
  sameFit('tv1', f1, C.tv.tv1);
  assert.deepEqual(f1.names, ['x1', 'x2*tf1']);
  sameFit('tv2', cr.crr({ time: d.time, status: d.status, x: { x2: d.x2 }, x2: { x1: d.x1, x2b: d.x2 } }, { cause: 1, tf: tf2 }), C.tv.tv2);
  sameFit('tv3', cr.crr({ time: d.time, status: d.status, x2: { x1: d.x1 }, cengroup: d.cg }, { cause: 2, tf: tf1 }), C.tv.tv3, 1e-8, CGV);
});

test('time-varying covariates: tf = 1 gives the fixed-covariate fit', () => {
  const d = C.cengroup2.data;
  const a = cr.crr({ time: d.time, status: d.status, x: { x1: d.x1, x2: d.x2 } }, { cause: 1 });
  const b = cr.crr({ time: d.time, status: d.status, x: { x1: d.x1 }, x2: { x2: d.x2 } }, { cause: 1, tf: () => 1 });
  a.coef.forEach((v, k) => nearRel('coef', b.coef[k], v, 1e-10)); a.se.forEach((v, k) => nearRel('se', b.se[k], v, 1e-10));
});

test('predicted cumulative incidence (predict.crr): three rows, plain and with censoring groups; time-varying (cmprsk, 1e-8)', () => {
  const d = C.cengroup2.data, P = C.predict;
  const nd = P.newdata.map(([x1, x2]) => ({ x1, x2 }));
  for (const [cg, cif] of [[null, P.cif], [d.cg, P.cengroup_cif]]) {
    const f = cr.crr({ time: d.time, status: d.status, x: { x1: d.x1, x2: d.x2 }, ...(cg ? { cengroup: cg } : {}) }, { cause: 1, newdata: nd });
    f.predicted.forEach((pr, j) => {
      assert.deepEqual(pr.time, P.time);
      pr.estimate.forEach((v, k) => nearRel(`cif row ${j} time ${k}`, v, cif[j][k], 1e-8));
      pr.estimate.forEach((v, k) => assert.ok(pr.lower[k] <= v && v <= pr.upper[k] && pr.lower[k] > 0 && pr.upper[k] < 1));
    });
  }
  const t = C.tv.data;
  const f = cr.crr({ time: t.time, status: t.status, x: { x1: t.x1 }, x2: { x2: t.x2 } }, { cause: 1, tf: tf1,
    newdata: P.tv_newdata.x1.map((v, j) => ({ x1: v, x2: P.tv_newdata.x2[j] })) });
  f.predicted.forEach((pr, j) => { assert.deepEqual(pr.time, arr(P.tv_time)); pr.estimate.forEach((v, k) => nearRel(`tv cif ${j} ${k}`, v, P.tv_cif[j][k], 1e-8)); });
});

const ijFit = (c) => cr.crr({ time: c.data.time, status: c.data.status, x: { x: c.data.x }, cengroup: arr(c.data.cg) }, { cause: 1, newdata: [{ x: c.z0 }] });
test('se of the prediction, no censoring: equals the numerical infinitesimal jackknife (case-weight derivatives of a coxph rebuild, 1e-6)', () => {
  const c = C.ij, f = ijFit(c);
  sameFit('ij crr', f, c.crr);
  nearRel('coef = coxph rebuild', f.coef[0], c.coef_fg, 1e-6);
  const pr = f.predicted[0];
  assert.deepEqual(pr.time, c.time);
  pr.cumhaz.forEach((v, k) => nearRel(`cumhaz ${k}`, v, c.cumhaz[k], 1e-7));
  pr.se.forEach((v, k) => nearRel(`se ${k}`, v / Math.exp(-pr.cumhaz[k]), c.se_cumhaz[k], 1e-6));
});

for (const [k, label, cgv] of [['ij_cens', 'one censoring group', 1e-8], ['ij_cengroup', 'two censoring groups', CGV]]) {
  test(`se with censoring, ${label}: prediction se within 0.3% and coefficient variance within 0.1% of the numerical jackknife with G moving (without the G term the se is 1.6% off)`, () => {
    const c = C[k], f = ijFit(c);
    sameFit(`${k} crr`, f, c.crr, 1e-8, cgv);
    nearRel('coef = coxph rebuild', f.coef[0], c.coef_fg, 1e-6);
    assert.ok(rel(f.vcov[0][0], c.var_ij) < 1e-3, `var ${f.vcov[0][0]} vs jackknife ${c.var_ij}`);
    if (k === 'ij_cengroup') assert.ok(rel(f.vcov[0][0], c.var_ij) < rel(c.crr.var, c.var_ij), 'closer to the jackknife than crr');
    const pr = f.predicted[0];
    assert.deepEqual(pr.time, c.time);
    pr.cumhaz.forEach((v, j) => nearRel(`cumhaz ${j}`, v, c.cumhaz[j], 1e-7));
    pr.se.forEach((v, j) => assert.ok(rel(v / Math.exp(-pr.cumhaz[j]), c.se_cumhaz[j]) < 0.003, `se ${j}: ${v / Math.exp(-pr.cumhaz[j])} vs ${c.se_cumhaz[j]}`));
  });
}

test('se of the prediction with censoring: within 10% of a 2000-replicate bootstrap of predict.crr', () => {
  const d = C.cengroup2.data, b = C.bootstrap;
  const f = cr.crr({ time: d.time, status: d.status, x: { x1: d.x1, x2: d.x2 } }, { cause: 1, newdata: [{ x1: b.z0[0], x2: b.z0[1] }] });
  const pr = f.predicted[0];
  b.times.forEach((t, j) => {
    const k = pr.time.findLastIndex((u) => u <= t);
    assert.ok(rel(pr.se[k], b.se[j]) < 0.1, `time ${t}: se ${pr.se[k]} vs bootstrap ${b.se[j]}`);
  });
});

test('step halving: the first Newton step overshoots, halving is taken and the fit matches cmprsk (1e-8)', () => {
  const h = C.halving.data;
  const f = cr.crr({ time: h.time, status: h.status, x: { z: h.z } }, { cause: 1 });
  assert.ok(f.halvings > 0, `halvings ${f.halvings}`);
  sameFit('halving', f, C.halving.crr);
});

test('refusals and bad input', () => {
  const d = { time: [1, 2, 3, 4, 5], status: [1, 2, 0, 1, 0], x: { a: [1, 0, 1, 0, 1] } };
  assert.throws(() => cr.crr({ ...d, x2: { b: [1, 2, 3, 4, 5] } }, { cause: 1 }), /needs tf/);
  assert.throws(() => cr.crr(d, { cause: 1, tf: tf1 }), /without x2/);
  assert.throws(() => cr.crr({ ...d, x2: { b: [1, 2, 3, 4, 5] } }, { cause: 1, tf: () => [1, 2] }), /tf must give 1/);
  assert.throws(() => cr.crr({ ...d, x2: { a: [1, 2, 3, 4, 5] } }, { cause: 1, tf: tf1 }), /both x and x2/);
  assert.throws(() => cr.crr({ ...d, cengroup: [1, 1, null, 2, 2] }, { cause: 1 }), /cengroup has a missing value/);
  assert.throws(() => cr.crr({ ...d, cengroup: [1, 1] }, { cause: 1 }), /cengroup must have/);
  assert.throws(() => cr.crr(d, { cause: 1, newdata: [{ b: 1 }] }), /newdata/);
});
