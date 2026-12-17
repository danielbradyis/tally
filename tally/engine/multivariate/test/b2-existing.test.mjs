// Step 0 of job partly-b2-multivariate (26 Nov 2026): tests of the existing rda and cca in
// ../constrained.mjs that db-RDA and variation partitioning build on. Each number is checked
// against a hand computation written here (ordinary least squares by normal equations; the
// chi-square of a table), independent of the code under test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createConstrained } from '../constrained.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const co = createConstrained({ la, dist });

// Deterministic data (LCG), n rows.
function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }
const r = lcg(7), n = 15;
const x1 = Array.from({ length: n }, () => r() * 10), x2 = Array.from({ length: n }, () => r() * 4), z = Array.from({ length: n }, () => r());
const Y = Array.from({ length: n }, (_, i) => [x1[i] + r() * 3, 2 * x2[i] - x1[i] / 3 + r() * 2, z[i] * 5 + r(), r() * 6]);

// Hand OLS: fitted values of each column of Y on [1, X], by the normal equations.
function solve(A, b) {
  const m = A.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < m; c++) {
    let p = c; for (let i = c + 1; i < m; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    [M[c], M[p]] = [M[p], M[c]];
    for (let i = 0; i < m; i++) if (i !== c) { const f = M[i][c] / M[c][c]; for (let j = c; j <= m; j++) M[i][j] -= f * M[c][j]; }
  }
  return M.map((row, i) => row[m] / row[i]);
}
function fitted(cols, y) {
  const X = y.map((_, i) => [1, ...cols.map(c => c[i])]), k = X[0].length;
  const XtX = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => X.reduce((s, row) => s + row[a] * row[b], 0)));
  const Xty = Array.from({ length: k }, (_, a) => X.reduce((s, row, i) => s + row[a] * y[i], 0));
  const beta = solve(XtX, Xty);
  return X.map(row => row.reduce((s, v, a) => s + v * beta[a], 0));
}
const col = (M, j) => M.map(row => row[j]);
const ssc = v => { const m = v.reduce((s, u) => s + u, 0) / v.length; return v.reduce((s, u) => s + (u - m) ** 2, 0); };
const near = (a, b, what, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: got ${a}, want ${b}`);

test('S0 rda: total and constrained inertia equal the hand OLS sums of squares over n - 1', () => {
  const res = co.rda(Y, { terms: ['x1', 'x2'] }, { x1, x2 }, { permutations: 0 });
  const total = Y[0].reduce((s, _, j) => s + ssc(col(Y, j)), 0) / (n - 1);
  const fit = Y[0].reduce((s, _, j) => s + ssc(fitted([x1, x2], col(Y, j))), 0) / (n - 1);
  near(res.total, total, 'total');
  near(res.constrained, fit, 'constrained');
  near(res.constrained + res.unconstrained, res.total, 'constrained + unconstrained');
  near(res.eigenvalues.reduce((s, v) => s + v, 0), fit, 'sum of constrained eigenvalues');
  assert.equal(res.rank.constraints, 2);
  // F of the overall test from the hand sums of squares
  const F = (fit / 2) / ((total - fit) / (n - 3));
  near(res.test.F, F, 'F');
});

test('S0 rda partial: constrained inertia equals the fit of residualised Y on residualised X', () => {
  const res = co.rda(Y, { terms: ['x1', 'x2'], conditions: ['z'] }, { x1, x2, z }, { permutations: 0 });
  const rz = v => { const f = fitted([z], v); return v.map((u, i) => u - f[i]); };
  const x1r = rz(x1), x2r = rz(x2);
  let fit = 0, part = 0;
  for (let j = 0; j < Y[0].length; j++) { const y = col(Y, j); fit += ssc(fitted([x1r, x2r], rz(y))); part += ssc(fitted([z], y)); }
  near(res.constrained, fit / (n - 1), 'constrained (partial)');
  near(res.partial, part / (n - 1), 'conditioned');
  // the sum of the three parts is the total
  near(res.partial + res.constrained + res.unconstrained, res.total, 'parts add to total');
});

test('S0 rda: the permutation test is fixed by its seed and labelled with its count', () => {
  const a = co.rda(Y, { terms: ['x1'] }, { x1 }, { permutations: 199, seed: 5 });
  const b = co.rda(Y, { terms: ['x1'] }, { x1 }, { permutations: 199, seed: 5 });
  assert.equal(a.test.p, b.test.p);
  assert.equal(a.test.permutations, 199);
  assert.equal(a.test.seed, 5);
  assert.ok(a.test.p > 0 && a.test.p <= 1);
});

test('S0 rda: one response column (a univariate response) gives the OLS R2', () => {
  const y = col(Y, 0), res = co.rda(y.map(v => [v]), { terms: ['x1', 'x2'] }, { x1, x2 }, { permutations: 0 });
  near(res.proportion.constrained, ssc(fitted([x1, x2], y)) / ssc(y), 'R2');
});

test('S0 cca: total inertia is the chi-square of the table over its grand total', () => {
  const T = Y.map(row => row.map(v => Math.abs(v) + 0.5));
  const g = T.flat().reduce((s, v) => s + v, 0);
  const rs = T.map(row => row.reduce((s, v) => s + v, 0)), cs = T[0].map((_, j) => T.reduce((s, row) => s + row[j], 0));
  let chi = 0;
  T.forEach((row, i) => row.forEach((v, j) => { const e = rs[i] * cs[j] / g; chi += (v - e) ** 2 / e; }));
  const res = co.cca(T, { terms: ['x1'] }, { x1 }, { permutations: 0 });
  near(res.total, chi / g, 'cca total inertia');
  near(res.constrained + res.unconstrained, res.total, 'cca parts');
});
