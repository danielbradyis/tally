// R cross-check for tally/engine/linalg on ill-conditioned matrices (Hilbert 8, 10, 12; Vandermonde;
// near-dependent and exactly dependent columns; badly scaled positive definite). References:
// r_check.json, made by make_r_check.R (R 4.3.3 since the signed singular vectors of 2026-11-19, first 4.6.2; base: qr LAPACK = TRUE, chol, svd, eigen, solve).
// Errors are normwise (max |got - want| / max |want|), the same measure as linalg.test.mjs.
// Bounds: singular values, eigenvalues and |R| of the pivoted QR (backward stable): 1e-13.
// Solve and Cholesky factor: 10^-(15.65 - log10(condition) - 2), the forward error the theory allows
// (both programs carry it, so it bounds their difference too). Singular vectors: per column,
// 100 eps d1 / gap (skipped when that reaches 1: the vector is not determined). Solve has no function of its own in linalg: lstsq on a square system is used.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../linalg.mjs';

const here = (p) => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('r_check.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../pkg/tally_linalg.wasm')));
const EPS = 2 ** -52;
const flat = (m) => (Array.isArray(m[0]) ? m.flat() : m);
const err = (got, want) => {
  const g = flat(got), w = flat(want);
  if (g.length !== w.length || g.some((v) => !Number.isFinite(v))) return Infinity;
  let e = 0, s = 0;
  for (let i = 0; i < g.length; i++) { e = Math.max(e, Math.abs(g[i] - w[i])); s = Math.max(s, Math.abs(w[i])); }
  return e / s;
};
const forward = (cond) => 10 ** -(15.65 - Math.log10(cond) - 2);
const col = (M, j) => M.map((r) => r[j]);
// A singular vector's sign is arbitrary: Tally's column is turned to R's (sign of their dot product),
// then compared signed, so a vector that is wrong only in some entries' signs fails.
const aligned = (g, w) => (g.reduce((a, v, i) => a + v * w[i], 0) < 0 ? g.map((v) => -v) : g);
const check = (out, what, e, bound) => { if (!(e <= bound)) out.push(`${what}: error ${e.toExponential(2)} > ${bound.toExponential(2)}`); };

for (const c of ref.rect) test(`R ${c.id} (condition ${c.cond.toExponential(1)})`, () => {
  const out = [], A = c.A;
  const s = la.svd(A);
  check(out, 'svd d', err(s.s, c.svd.d), 1e-13);
  const d = c.svd.d;
  d.forEach((dj, j) => {
    const gap = Math.min(...d.filter((_, k) => k !== j).map((dk) => Math.abs(dj - dk)));
    // A tall matrix's left vectors (a wide one's right vectors) also face the zero singular values
    // of the complement, so their gap is at most dj itself.
    const gapU = A.length > A[0].length ? Math.min(gap, dj) : gap, gapV = A[0].length > A.length ? Math.min(gap, dj) : gap;
    const bu = (100 * EPS * d[0]) / gapU, bv = (100 * EPS * d[0]) / gapV;
    if (bu < 1) check(out, `svd u[,${j}]`, err(aligned(col(s.U, j), col(c.svd.u, j)), col(c.svd.u, j)), bu);
    if (bv < 1) check(out, `svd v[,${j}]`, err(aligned(col(s.V, j), col(c.svd.v, j)), col(c.svd.v, j)), bv);
  });
  const q = la.qr(A);
  if (q.pivot.join() !== c.qr.pivot.join()) out.push(`qr pivot: got ${q.pivot}, want ${c.qr.pivot}`);
  else check(out, 'qr |R|', err(q.R.map((r) => r.map(Math.abs)), c.qr.Rabs), 1e-13);
  // At hilbert12 (condition about 1.8e16) the forward bound exceeds 1: the solve check there cannot
  // fail and is empty by design (no digit of x is determined); hilbert8 and hilbert10 carry the test.
  if (c.solve) {
    const x = la.lstsq(A, c.solve.b).coefficients;
    check(out, 'solve x', err(x, c.solve.x), forward(c.cond));
  }
  assert.deepEqual(out, []);
});

for (const c of ref.sym) test(`R ${c.id} symmetric (condition ${c.cond.toExponential(1)})`, () => {
  const out = [];
  check(out, 'eigen values', err(la.eigSym(c.A).values, c.eigen), 1e-13);
  const ch = la.cholesky(c.A);
  if (c.L === null) { if (ch.ok) out.push('chol: R refuses (not positive definite at its tolerance), Tally accepts'); }
  else if (!ch.ok) out.push('chol: Tally refuses, R accepts');
  else check(out, 'chol L', err(ch.L, c.L), forward(c.cond));
  assert.deepEqual(out, []);
});

// Rank at R's lm tolerance (1e-7): R's default qr is LINPACK dqrdc2 (limited pivoting, a test on
// column norms), Tally's is |R[j][j]| > tol |R[0][0]| after full pivoting. Reported, not asserted.
test('rank at tol 1e-7 against R qr() default (reported)', (t) => {
  for (const c of ref.rect) {
    const r = la.qr(c.A, { tol: 1e-7 }).rank;
    t.diagnostic(`${c.id}: Tally ${r}, R ${c.qr.rank7}${r === c.qr.rank7 ? '' : ' (differs)'}`);
  }
});
