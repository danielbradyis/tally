// Set 8 (19 November 2026): nearly collinear columns and tied eigenvalues. MANOVA, discriminant
// analysis and Hotelling's T-squared on two responses with correlation 1 - 1e-6 to 1 - 1e-12,
// against exact answers for the same double inputs from mpmath at 60 digits (mv8_mp.json from
// make_mv8_mp.py; R's manova and lda form X'X, so R itself is off by up to 1e-4 here), to 1e-8.
// The old code (Cholesky of the cross-products) was off by up to 3e-4 at 1 - 1e-12.
// Then the warning 'near_collinear_accuracy' and the report of tied eigenvalues.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createMultivariate } from '../multivariate.mjs';
import { tiedGroups } from '../mat.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('mv8_mp.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mv = createMultivariate({ la });
const TOL = 1e-8;
const rel = (got, want, scale = Math.abs(want)) => Math.abs(got - want) / scale;
const frame = c => {
  const p = c.Y[0].length, data = { g: c.g.map(String) }, names = [];
  for (let j = 0; j < p; j++) { names.push('y' + j); data['y' + j] = c.Y.map(r => r[j]); }
  return { p, data, names };
};

for (const c of ref.cases) {
  test(`mpmath ${c.id}`, () => {
    const { p, data, names } = frame(c), out = [];
    const chk = (what, got, want, scale) => { if (!(rel(got, want, scale) <= TOL)) out.push(`${what}: got ${got}, want ${want}`); };
    for (const type of [1, 2, 3]) {
      const m = mv.manova({ responses: names, terms: ['g'], factors: ['g'] }, data, { type }), r = m.rows[0];
      const big = c.eigenvalues[0];
      c.eigenvalues.forEach((v, i) => chk(`type ${type} eigenvalue ${i}`, r.eigenvalues[i], v, Math.max(Math.abs(v), 1e-6 * big)));
      chk(`type ${type} Wilks`, r.wilks.value, c.wilks); chk(`type ${type} Pillai`, r.pillai.value, c.pillai);
      chk(`type ${type} Hotelling-Lawley`, r.hotellingLawley.value, c.hotellingLawley);
      if (m.warnings.length) out.push('manova warned: ' + m.warnings);
    }
    const l = mv.lda(c.Y, c.g);
    c.eigenvalues.forEach((v, i) => chk(`lda eigenvalue ${i}`, l.eigenvalues[i], v, Math.max(Math.abs(v), 1e-6 * c.eigenvalues[0])));
    const top = Math.max(...c.scaling.flat().map(Math.abs));
    c.scaling.forEach((row, i) => row.forEach((v, j) => chk(`lda scaling [${i}][${j}]`, l.scaling[i][j], v, top)));
    const X1 = c.Y.filter((_, i) => c.g[i] === 0), X2 = c.Y.filter((_, i) => c.g[i] === 1);
    chk('hotellingTwo D2', mv.hotellingTwo(X1, X2).D2, c.D2);
    chk('hotellingOne T2', mv.hotellingOne(c.Y, new Array(p).fill(10)).T2, c.T2one);
    assert.deepEqual(out, []);
  });
}

test('near_collinear_accuracy: warned only where the estimated error passes 1e-8', () => {
  const c = ref.cases.find(u => u.id === 'collinear-1e-12-p2-g3');
  const { names, data } = frame(c);
  const fit = mv.manova({ responses: names, terms: ['g'], factors: ['g'] }, data);
  assert.deepEqual(fit.warnings, []);
  assert.ok(fit.accuracy.estimatedError < 1e-8 && fit.accuracy.kappa > 1e5);
  // Correlation about 1 - 1e-14: kappa about 7e6, estimated error above 1e-8, still not singular.
  const n = 30, z = [], u = [];
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
  for (let i = 0; i < n; i++) { z.push(rnd()); u.push(rnd()); }
  const eps = Math.sqrt(2e-14);
  const Y = z.map((v, i) => [3 * v + 10 + 0.3 * (i % 3), 3 * (v + eps * u[i]) + 10 + 1.5 * eps * (i % 3)]);
  const g = Y.map((_, i) => i % 3);
  const d2 = { g: g.map(String), a: Y.map(r => r[0]), b: Y.map(r => r[1]) };
  const f2 = mv.manova({ responses: ['a', 'b'], terms: ['g'], factors: ['g'] }, d2);
  assert.deepEqual(f2.warnings, ['near_collinear_accuracy']);
  assert.ok(mv.lda(Y, g).warnings.includes('near_collinear_accuracy'));
  assert.ok(mv.hotellingTwo(Y.filter((_, i) => g[i] === 0), Y.filter((_, i) => g[i] === 1)).warnings.includes('near_collinear_accuracy'));
});

test('tied eigenvalues are reported, not passed off as identified vectors', () => {
  // A square: equal variances on both axes, so the loadings' rotation is not identified.
  const sq = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  const pc = mv.pca(sq);
  assert.deepEqual(pc.tied, [[0, 1]]);
  assert.deepEqual(pc.warnings, ['tied_eigenvalues']);
  const cm = mv.cmdscale(mv.euclidean(sq.slice(0, 4)));
  assert.deepEqual(cm.tied, [[0, 1]]);
  // Four groups at the corners of a square, the same spread in every group: tied discriminant roots.
  const X = [], g = [];
  [[4, 0], [-4, 0], [0, 4], [0, -4]].forEach((m, k) => sq.forEach(d => { X.push([m[0] + d[0], m[1] + d[1]]); g.push(k); }));
  const l = mv.lda(X, g);
  assert.deepEqual(l.tied, [[0, 1]]);
  assert.ok(l.warnings.includes('tied_eigenvalues'));
  // Not tied: variances that differ by 1e-5 of the largest.
  const near = mv.pca([[1, 0], [-1, 0], [0, 1 - 1e-5], [0, -(1 - 1e-5)]]);
  assert.deepEqual(near.tied, []); assert.deepEqual(near.warnings, []);
  assert.deepEqual(tiedGroups([3, 2, 2, 2, 1, 1e-9, 0]), [[1, 2, 3], [5, 6]]);
  assert.deepEqual(tiedGroups([0, 0]), [[0, 1]]);
});

test('aliased_term: an empty cell that leaves a type 3 term with fewer df is named', () => {
  // A (3 levels) by B (2 levels), cell A3:B2 empty: A:B has 1 df for 2 columns.
  const A = [], B = [], y1 = [], y2 = [];
  let s = 11;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (const [a, b] of [['a1', 'b1'], ['a1', 'b2'], ['a2', 'b1'], ['a2', 'b2'], ['a3', 'b1']]) for (let r = 0; r < 4; r++) { A.push(a); B.push(b); y1.push(rnd()); y2.push(rnd() + 0.5 * rnd()); }
  const fit = mv.manova({ responses: ['y1', 'y2'], terms: ['A', 'B', 'A:B'], factors: ['A', 'B'] }, { A, B, y1, y2 }, { type: 3 });
  assert.equal(fit.row('A:B').reduced, true);
  assert.ok(fit.warnings.includes('aliased_term'));
  const ok = mv.manova({ responses: ['y1', 'y2'], terms: ['A', 'B'], factors: ['A', 'B'] }, { A, B, y1, y2 }, { type: 3 });
  assert.deepEqual(ok.warnings, []);
});

// R (r_mv8.json from make_r_mv8.R: stats::manova, MASS::lda, prcomp). R forms cross-products, so it
// refuses some cases ('residuals have rank 1 < 2') and is off by up to 2e-4 at 1 - 1e-12; MASS::lda
// drops the collinear column there. R is the reference for a quantity only where its own error
// against the mpmath answer is at most 1e-9; prcomp (SVD of the data) is the reference everywhere.
const rref = JSON.parse(readFileSync(here('r_mv8.json'), 'utf8'));
for (const r of rref.cases) {
  test(`R ${r.id}`, () => {
    const c = ref.cases.find(u => u.id === r.id), out = [];
    const chk = (what, got, want, scale = Math.abs(want)) => { if (!(rel(got, want, scale) <= TOL)) out.push(`${what}: got ${got}, want ${want}`); };
    const pc = mv.pca(c.Y);
    if (r.refused) assert.match(r.refused, /rank/);
    else {
      const { data, names } = frame(c), row = mv.manova({ responses: names, terms: ['g'], factors: ['g'] }, data).rows[0];
      for (const [k, got] of [['wilks', row.wilks.value], ['pillai', row.pillai.value], ['hotellingLawley', row.hotellingLawley.value]]) if (r.rError[k] <= 1e-9) chk('R ' + k, got, r[k]);
      if (r.rError.ldaScaling <= 1e-9) {
        const l = mv.lda(c.Y, c.g), top = Math.max(...r.ldaScaling.flat().map(Math.abs));
        r.ldaScaling.forEach((rowv, i) => rowv.forEach((v, j) => chk(`lda scaling [${i}][${j}]`, l.scaling[i][j], v, top)));
      }
    }
    // prcomp: sdev relative to the first, rotation (sign rule applied in R) to 1e-8.
    const rp = r;
    assert.ok(Array.isArray(rp.sdev) && Array.isArray(rp.rotation), 'prcomp reference missing');
    {
      rp.sdev.forEach((v, j) => chk(`prcomp sdev ${j}`, pc.sdev[j], v, rp.sdev[0]));
      rp.rotation.forEach((rowv, i) => rowv.forEach((v, j) => { if (!pc.tied.some(t => t.includes(j))) chk(`prcomp rotation [${i}][${j}]`, pc.loadings[i][j], v, 1); }));
    }
    assert.deepEqual(out, []);
  });
}
