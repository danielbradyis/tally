// Job stats-g3-s4 (row 3.14, the five tests that had no screen): the page path (typed picks or named columns, the hand-over, the engine adapter) held against
// the independent reference (docs/jobs/g3-s4/reference.py: numpy, scipy, statsmodels, written from the published formulas, run with python -I) on every
// reference dataset the page can reach. A lattice with lower bounds has no field on the page, so it is held by docs/jobs/g3-s4/compare.mjs only.
// Run from tally/: node --test tests/stats-g3s4-ref.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js'); require('../source/web/families/mixture.js');
const E = require('../source/web/engine-adapter.js');
const A = await load();
const J = n => JSON.parse(readFileSync(new URL('../docs/jobs/g3-s4/' + n, import.meta.url), 'utf8')), D = J('datasets.json'), Rf = J('reference-answers.json');
const LONG = { layout: 'long', differs: 'given', together: false };
const go = async (id, cols, picks, roles) => { const b = H.build({ cols, labels: { cols: roles || cols.map(() => ({ role: 'none' })), sheet: LONG }, chosen: Object.assign({ id, factors: 'one', k: 0 }, picks), options: { order: [] }, engine: A });
  assert.equal(b.ok, true, id + ': ' + b.reason); const r = await E.run(A, b); assert.equal(r.primary.result.ok, true, id + ': ' + r.primary.result.reason); return JSON.parse(JSON.stringify(r.primary.result)); };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page path ${a}, reference ${b}`);
const key = r => r.map(v => Math.round(v * 1e12) / 1e12);
const sorted = rows => rows.map(key).sort((a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; });
const same = (got, want, what) => { assert.equal(got.length, want.length, what + ' rows'); sorted(got).forEach((r, i) => r.forEach((v, j) => near(v, want[i][j], 1e-9, what + ' ' + i + ',' + j))); };
const NAMES = 'ABCDEFGHIJKL';

const MD = { lattice_3_2: { designQ: '3', designType: 'lattice', designDegree: '2' }, lattice_4_3_centroid: { designQ: '4', designType: 'lattice', designDegree: '3', designCentroid: 'yes' },
  centroid_4: { designQ: '4', designType: 'centroid' }, lattice_5_2: { designQ: '5', designType: 'lattice', designDegree: '2' } };
for (const [k, picks] of Object.entries(MD)) test('mixture design ' + k + ': the page path equals the reference', async () => {
  const q = await go('mixture_design', [], picks), r = Rf['mixture_design_' + k];
  assert.equal(q.runs, r.runs); same(q.proportions, r.proportions, 'blends');
});
for (const [k, d] of Object.entries(D.extreme_vertices_design)) test('extreme vertices ' + k + ': the page path equals the reference', async () => {
  const text = d.lower.map((l, i) => NAMES[i] + ', ' + l + ', ' + d.upper[i]).join('\n'), q = await go('extreme_vertices_design', [], { designBounds: text, designFaces: String(d.faceCentroids || 0) }), r = Rf['extreme_vertices_design_' + k];
  assert.equal(q.runs, r.runs); assert.equal(q.vertices, r.vertices); assert.deepEqual(q.faces, r.faces); same(q.proportions, r.proportions, 'points');
  q.impliedLower.forEach((v, i) => near(v, r.impliedLower[i], 1e-9, 'implied lower')); q.impliedUpper.forEach((v, i) => near(v, r.impliedUpper[i], 1e-9, 'implied upper'));
});
for (const [k, d] of Object.entries(D.mixture_process_design)) test('mixture-process design ' + k + ': the page path equals the reference', async () => {
  const mn = Object.keys(d.mixture), pn = Object.keys(d.process), n = d.mixture[mn[0]].length, rows = Math.max(n, ...pn.map(p => d.process[p].length));
  const cols = mn.map(m => ({ name: m, cells: Array.from({ length: rows }, (_, i) => (i < n ? String(d.mixture[m][i]) : '')) })).concat(pn.map(p => ({ name: p, cells: Array.from({ length: rows }, (_, i) => (i < d.process[p].length ? String(d.process[p][i]) : '')) })));
  const q = await go('mixture_process_design', cols, { designFactors: mn, designProcess: pn }), r = Rf['mixture_process_design_' + k];
  assert.equal(q.runs, r.runs);
  mn.forEach((m, i) => q.mixture['x' + (i + 1)].forEach((v, j) => near(v, r.mixture[m][j], 1e-12, m + ' ' + j)));
  pn.forEach((p, i) => q.process['z' + (i + 1)].forEach((v, j) => near(v, r.process[p][j], 1e-12, p + ' ' + j)));
});
for (const [k, d] of Object.entries(D.mixture_process_fit)) test('mixture-process fit ' + k + ': the page path equals the reference', async () => {
  const zn = Object.keys(d.z), cols = ['A', 'B', 'C'].map(n => ({ name: n, cells: d.x[n].map(String) })).concat(zn.map(n => ({ name: n, cells: d.z[n].map(String) })), [{ name: 'Y', cells: d.y.map(String) }]);
  const roles = cols.map((c, i) => ({ role: i === cols.length - 1 ? 'measure' : 'none' }));
  const q = await go('mixture_process_fit', cols, { designFactors: ['A', 'B', 'C'], designProcess: zn, designModel: d.mixtureModel, designProcessModel: d.processModel }, roles), r = Rf['mixture_process_fit_' + k];
  const map = n => n.replace(/\bA\b/g, 'x1').replace(/\bB\b/g, 'x2').replace(/\bC\b/g, 'x3').replace(/Z(\d)/g, 'z$1');
  assert.equal(q.n, r.n); assert.equal(q.p, r.p);
  q.coefficients.forEach(c => { const i = r.names.map(map).indexOf(c.name); assert.ok(i >= 0, 'term ' + c.name); near(c.estimate, r.coef[i], 1e-8, c.name); near(c.se, r.se[i], 1e-8, c.name + ' se'); near(c.p, r.pvalue[i], 1e-8, c.name + ' p'); });
  const a = s => q.anova.find(x => x.source === s); near(a('model').F, r.F, 1e-8, 'F'); near(q.rSquared, r.rSquared, 1e-9, 'R2'); near(q.sigma, r.sigma, 1e-9, 'sigma');
  if (r.lofF !== undefined) { near(a('lack_of_fit').F, r.lofF, 1e-8, 'lack of fit F'); near(a('lack_of_fit').p, r.lofP, 1e-8, 'lack of fit P'); }
});
for (const [k, d] of Object.entries(D.dynamic_taguchi)) test('dynamic Taguchi ' + k + ': the page path equals the reference', async () => {
  const fn = Object.keys(d.factors), resp = d.signal.map((_, i) => 'R' + (i + 1)), cols = fn.map(n => ({ name: n, cells: d.factors[n].map(String) })).concat(resp.map((n, i) => ({ name: n, cells: d.y.map(r => String(r[i])) })));
  const q = await go('dynamic_taguchi', cols, { designFactors: fn, designResponses: resp, designSignals: d.signal.join(', '), designDynModel: d.model }), r = Rf['dynamic_taguchi_' + k];
  assert.equal(q.errorDf, r.errorDf);
  q.perRun.forEach((u, i) => { for (const f of ['beta', 'sBeta', 'sE', 'vE', 'sn', 'sensitivity']) near(u[f], r.perRun[i][f], 1e-9, 'run ' + (i + 1) + ' ' + f); });
  for (const key of ['sn', 'beta', 'sensitivity']) for (const t of q.responseTables[key]) { const ref = r.tables[key].find(x => x.factor === fn[t.factor.charCodeAt(0) - 65]);
    t.levels.forEach((l, i) => near(t.means[i], ref.means[ref.levels.indexOf(l)], 1e-9, key + ' ' + t.factor + ' ' + l)); near(t.delta, ref.delta, 1e-9, key + ' range'); assert.equal(t.rank, ref.rank); }
});
