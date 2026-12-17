// Variation partitioning by two explanatory sets (STATS-LIST 18.7), job partly-b2-multivariate.
// Reference numbers: b2_refs.json, made by tally/docs/jobs/partly-b2-multivariate/make_b2_refs.py
// (NumPy hand computation, Peres-Neto et al. 2006 formulas; weak reference, no independent package).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createVarpart } from '../varpart.mjs';
import { brayCurtis, euclideanDistances } from '../distance-tests.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('b2_refs.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const vp = createVarpart({ la, dist });
const R = ref.dbrda, V = ref.varpart;
const data = { x1: R.x1, x2: R.x2, z: R.z, w: V.w, noise: R.noise };
const Y = R.counts.map(r => r.map(v => Math.log1p(v))), D = brayCurtis(R.counts), sets = [V.X1, V.X2];

function near(got, want, what, tol = 1e-9) {
  const G = [got].flat(Infinity), W = [want].flat(Infinity);
  assert.equal(G.length, W.length, what + ': length');
  W.forEach((w, i) => assert.ok(Number.isFinite(G[i]) && Math.abs(G[i] - w) <= tol * Math.max(Math.abs(w), 1), `${what}[${i}]: got ${G[i]}, want ${w}`));
}
const f4 = o => ['a', 'b', 'c', 'd'].map(k => o[k]);

for (const c of V.cases) {
  test(`varpart ${c.id}: R2, adjusted R2, fractions, F and permutation p match NumPy`, () => {
    const r = vp.varpart(c.kind === 'rda' ? { Y } : { D }, sets, data, { permutationMatrix: R.perms });
    near([r.fits.ab.R2, r.fits.bc.R2, r.fits.abc.R2], c.R2, 'R2');
    near([r.fits.ab.adjR2, r.fits.bc.adjR2, r.fits.abc.adjR2], c.adjR2, 'adjusted R2');
    near(f4(r.fractions), f4(c.fractions), 'fractions');
    near(f4(r.raw), f4(c.raw), 'raw fractions');
    for (const k of ['ab', 'bc', 'abc', 'a', 'c']) near(r.tests[k].F, c.F[k], 'F ' + k, 1e-8);
    for (const k of ['ab', 'bc', 'a', 'c']) near(r.tests[k].p, c.p[k], 'p ' + k, 1e-12);
    assert.equal(r.kind, c.kind);
    assert.match(r.reference, /weak reference/);
    assert.match(r.label, /200|199 permutations/);
    if (c.kind === 'dbrda') { assert.equal(r.correction, 'lingoes'); assert.match(r.label, /Lingoes/); assert.ok(r.warnings.includes('negative_eigenvalues_corrected_lingoes')); }
  });
}

test('varpart: invariants (a + b + c + d = 1; [a+b] is the adjusted R2 of X1; orthogonal sets share nothing; Euclidean D equals Y)', () => {
  for (const r of [vp.varpart({ Y }, sets, data, { permutations: 0 }), vp.varpart({ D }, sets, data, { permutations: 0 })]) {
    near(f4(r.fractions).reduce((s, v) => s + v, 0), 1, 'sum adjusted', 1e-12);
    near(f4(r.raw).reduce((s, v) => s + v, 0), 1, 'sum raw', 1e-12);
    near(r.fractions.a + r.fractions.b, r.fits.ab.adjR2, '[a+b]', 1e-12);
    near(r.fractions.b + r.fractions.c, r.fits.bc.adjR2, '[b+c]', 1e-12);
  }
  // Orthogonal centred sets (a balanced two-by-two design): the raw shared fraction b is 0.
  const n = 20, A = Array.from({ length: n }, (_, i) => (i % 2 ? 1 : -1)), B = Array.from({ length: n }, (_, i) => (Math.floor(i / 2) % 2 ? 1 : -1));
  const o = vp.varpart({ Y }, [['A'], ['B']], { A, B }, { permutations: 0 });
  near(o.raw.b, 0, 'raw b for orthogonal sets', 1e-12);
  // Euclidean distances of Y give the same fractions as Y itself
  const e = vp.varpart({ D: euclideanDistances(Y) }, sets, data, { permutations: 0 }), y = vp.varpart({ Y }, sets, data, { permutations: 0 });
  near(f4(e.fractions), f4(y.fractions), 'Euclidean D = Y', 1e-9);
  assert.equal(e.correction, 'none');
});

test('varpart: experimental units (larvae in cages): a repeated cage is refused', () => {
  const cage = R.x1.map((_, i) => 'cage ' + Math.floor(i / 4));
  assert.throws(() => vp.varpart({ Y }, sets, data, { unit: cage, permutations: 0 }), /^TypeError: varpart: rows 1 and 2 come from the same experimental unit \(cage 0\)/);
  assert.equal(vp.varpart({ Y }, sets, data, { unit: R.x1.map((_, i) => i), permutations: 0 }).n, 20);
});

test('varpart: bad input is refused', () => {
  const bads = [
    () => vp.varpart(Y, sets, data), () => vp.varpart({ Y, D }, sets, data), () => vp.varpart({}, sets, data),
    () => vp.varpart({ Y }, [V.X1], data), () => vp.varpart({ Y }, [V.X1, []], data), () => vp.varpart({ Y }, [['x1'], ['x1', 'z']], data),
    () => vp.varpart({ Y }, [['x1'], ['nope']], data), () => vp.varpart({ D }, sets, data, { scale: true }), () => vp.varpart({ Y }, sets, data, { correction: 'lingoes' }),
    () => vp.varpart({ D }, sets, data, { correction: 'none' }), () => vp.varpart({ Y: Y.slice(1) }, sets, data),
    () => vp.varpart({ Y: Y.slice(0, 5) }, [['x1', 'x2'], ['w', 'z']], Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.slice(0, 5)])), { permutations: 0 }),
    () => vp.varpart({ Y }, sets, data, { permutations: 1.5 }), () => vp.varpart({ Y }, sets, data, null),
  ];
  bads.forEach((f, i) => assert.throws(f, /^TypeError: varpart: /, 'case ' + i));
  assert.throws(() => createVarpart({}), /varpart: /);
});
