// Principal coordinates with Lingoes and Cailliez corrections, and db-RDA (STATS-LIST 18.7), job
// partly-b2-multivariate. Reference numbers: b2_refs.json, made by
// tally/docs/jobs/partly-b2-multivariate/make_b2_refs.py (NumPy hand computation; weak reference,
// no independent package). Invariant: db-RDA of Euclidean distances equals RDA of the data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createDbrda } from '../dbrda.mjs';
import { createConstrained } from '../constrained.mjs';
import { brayCurtis, euclideanDistances } from '../distance-tests.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('b2_refs.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const db = createDbrda({ la, dist }), co = createConstrained({ la, dist });
const R = ref.dbrda, D = brayCurtis(R.counts), data = { x1: R.x1, x2: R.x2, z: R.z, noise: R.noise };

function near(got, want, what, tol = 1e-9) {
  const G = [got].flat(Infinity), W = [want].flat(Infinity);
  assert.equal(G.length, W.length, what + ': length');
  W.forEach((w, i) => assert.ok(Number.isFinite(G[i]) && Math.abs(G[i] - w) <= tol * Math.max(Math.abs(w), 1), `${what}[${i}]: got ${G[i]}, want ${w}`));
}

test('pcoa: Bray-Curtis eigenvalues, Lingoes and Cailliez constants match NumPy', () => {
  for (const c of R.cases.filter(x => !x.conditions.length && !x.terms)) {
    const p = db.pcoa(D, { correction: c.correction });
    near(p.eigenvalues, c.eigenvalues, c.id + ' eigenvalues before', 1e-10);
    assert.equal(p.negative, c.negative);
    near(p.constant, c.constant, c.id + ' constant', 1e-9);
    near(p.correctedEigenvalues.slice(0, p.points[0].length), c.correctedEigenvalues.slice(0, p.points[0].length), c.id + ' corrected eigenvalues', 1e-8);
    // the correction leaves no negative eigenvalue
    assert.ok(Math.min(...p.correctedEigenvalues) > -1e-10 * p.correctedEigenvalues[0], c.id + ' no negative left');
    assert.match(p.label, c.correction === 'lingoes' ? /Lingoes/ : /Cailliez/);
  }
  // Default: Lingoes, with a warning, when the distances are not Euclidean
  const d = db.pcoa(D);
  assert.equal(d.correction, 'lingoes');
  assert.deepEqual(d.warnings, ['negative_eigenvalues_corrected_lingoes']);
});

for (const c of R.cases) {
  test(`dbrda ${c.id}: inertia, F, eigenvalues and permutation p match NumPy`, () => {
    const model = { terms: c.terms ?? ['x1', 'x2'], conditions: c.conditions.length ? c.conditions : undefined };
    const r = db.dbrda(D, model, data, { correction: c.correction, permutationMatrix: R.perms });
    near([r.total, r.constrained, r.unconstrained, r.partial], [c.total, c.constrained, c.unconstrained, c.partial], 'inertia', 1e-8);
    if (c.constrained_McArdleAnderson) near(r.constrained, c.constrained_McArdleAnderson, 'tr(HGH)', 1e-8);
    near([r.test.F, r.test.df, r.test.dfResidual], [c.F, c.df, c.dfResidual], 'F test', 1e-8);
    near(r.eigenvalues, c.constrainedEigenvalues, 'constrained eigenvalues', 1e-8);
    near(r.test.p, c.p, 'permutation p (same permutations)', 1e-12);
    assert.equal(r.kind, 'dbrda');
    assert.equal(r.species, undefined);
    assert.match(r.label, c.correction === 'lingoes' ? /Lingoes/ : /Cailliez/);
    assert.match(r.reference, /weak reference/);
  });
}

test('dbrda: Euclidean distances give exactly the ordinary RDA (invariant)', () => {
  const Y = R.counts.map(r => r.map(v => Math.log1p(v)));
  for (const model of [{ terms: ['x1', 'x2'] }, { terms: ['x1'], conditions: ['z'] }]) {
    const a = co.rda(Y, model, data, { permutations: 199, seed: 11 });
    const b = db.dbrda(euclideanDistances(Y), model, data, { permutations: 199, seed: 11 });
    assert.equal(b.pcoa.correction, 'none');
    assert.deepEqual(b.warnings, []);
    near([b.total, b.constrained, b.unconstrained, b.partial], [a.total, a.constrained, a.unconstrained, a.partial], 'inertia', 1e-9);
    near([b.test.F, b.test.p], [a.test.F, a.test.p], 'test', 1e-9);
    near(b.eigenvalues, a.eigenvalues, 'eigenvalues', 1e-9);
    near(b.residualEigenvalues.slice(0, 3), a.residualEigenvalues.slice(0, 3), 'residual eigenvalues', 1e-8);
    assert.match(b.label, /199 permutations, seed 11/);
  }
});

test('dbrda: the permutation test is fixed by its seed', () => {
  const a = db.dbrda(D, { terms: ['noise'] }, data, { permutations: 99, seed: 4 }), b = db.dbrda(D, { terms: ['noise'] }, data, { permutations: 99, seed: 4 });
  assert.equal(a.test.p, b.test.p);
  assert.equal(a.test.permutations, 99);
});

test('dbrda: experimental units (larvae in cages): two rows of one cage are refused, distinct units pass', () => {
  const cage = R.x1.map((_, i) => 'cage ' + Math.floor(i / 2));
  assert.throws(() => db.dbrda(D, { terms: ['x1'] }, data, { unit: cage, permutations: 0 }), /same experimental unit \(cage 0\)/);
  const ok = db.dbrda(D, { terms: ['x1'] }, data, { unit: R.x1.map((_, i) => 'cage ' + i), permutations: 0 });
  assert.equal(ok.n, 20);
});

test('pcoa and dbrda: bad input is refused', () => {
  const bads = [
    () => db.pcoa([[0, 1], [1, 0]]), () => db.pcoa(D.map(r => r.slice(1))), () => db.pcoa(D.map((r, i) => r.map((v, j) => (i === 0 && j === 1 ? v + 0.1 : v)))),
    () => db.pcoa(D.map((r, i) => r.map((v, j) => (i === j ? 1 : v)))), () => db.pcoa(D.map(r => r.map(v => -v))), () => db.pcoa(D.map(r => r.map(() => 0))),
    () => db.pcoa(D, { correction: 'none' }), () => db.pcoa(D, { correction: 'other' }), () => db.pcoa(D.map((r, i) => r.map((v, j) => (i === 2 && j === 3 ? NaN : v)))),
    () => db.dbrda(D, { terms: [] }, data), () => db.dbrda(D, { terms: ['x1'] }, { x1: R.x1.slice(1) }), () => db.dbrda(D, { terms: ['nope'] }, data),
    () => db.dbrda(D, { terms: ['x1'] }, data, { unit: [1, 2] }), () => db.dbrda(D, { terms: ['x1'] }, data, { permutations: -1 }),
    () => db.dbrda(D, { terms: ['x1'] }, data, 3),
  ];
  bads.forEach((f, i) => assert.throws(f, /^TypeError: dbrda: /, 'case ' + i));
  assert.throws(() => createDbrda({}), /dbrda: /);
});

test('pcoa (S4): Lingoes and Cailliez constants on Manhattan distances (12 and 30 objects) match NumPy', () => {
  for (const c of ref.pcoaExtra) {
    const p = db.pcoa(c.D, { correction: c.correction });
    near(p.eigenvalues, c.eigenvalues, c.id + ' eigenvalues', 1e-10);
    near(p.constant, c.constant, c.id + ' constant', 1e-9);
    const k = p.points[0].length;
    near(p.correctedEigenvalues.slice(0, k), c.correctedEigenvalues.slice(0, k), c.id + ' corrected', 1e-8);
    assert.ok(Math.min(...p.correctedEigenvalues) > -1e-10 * p.correctedEigenvalues[0], c.id + ' no negative left');
  }
});

// Scope page Q96 c (job polish-psych, 26 Nov 2026): dbrda() called checkUnits(options.unit, n, 'dbrda'), and bad() added
// 'dbrda: ' again, so the message read 'dbrda: dbrda: rows 1 and 2 ...'. Fixed at its cause: dbrda() gives no name.
test('dbrda: a refusal about units carries the prefix once', () => {
  const cage = R.x1.map((_, i) => 'cage ' + Math.floor(i / 2));
  for (const unit of [cage, [1, 2], R.x1.map((_, i) => (i === 3 ? null : i))])
    assert.throws(() => db.dbrda(D, { terms: ['x1'] }, data, { unit, permutations: 0 }), e => e instanceof TypeError && /^dbrda: (?!dbrda: )/.test(e.message));
});
