// Pins the rank rule of tally/engine/linalg (NOTES.md, "Rank rule"). Rule: column-pivoted QR with
// greedy pivoting (largest remaining column norm first); rank = number of leading j with
// |R[j][j]| > tol |R[0][0]|. Callers pass tol 1e-7 on unit-length columns.
// R's default qr (LINPACK dqrdc2, tol 1e-7) keeps columns left to right and drops one whose residual
// falls below tol times its own norm; on Hilbert matrices it keeps one column more (7, 8, 8 against
// Tally's 6, 7, 7; R 4.3.3, stored in r_check.json as qr.rank7). Synthetic matrices only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../linalg.mjs';

const here = (p) => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../pkg/tally_linalg.wasm')));
const ref = JSON.parse(readFileSync(here('r_check.json'), 'utf8'));
const TOL = 1e-7;
const hilbert = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => 1 / (i + j + 1)));
const unit = (A) => {
  const s = A[0].map((_, j) => Math.sqrt(A.reduce((t, r) => t + r[j] * r[j], 0)));
  return A.map((r) => r.map((v, j) => v / s[j]));
};
const svdRank = (A) => { const s = la.svd(A).s; return s.filter((v) => v > TOL * s[0]).length; };

// Hilbert n: Tally's rank, R's qr() rank (reference), and the singular-value count on unit columns.
// Close on purpose (borderline cases): Hilbert 8 unit |R_77|/|R_00| 7.9e-8, Hilbert 10 raw |R_77| 1.42e-7,
// Hilbert 10 unit sigma7/sigma1 1.11e-7. Rounding cannot flip these; a different tolerance would.
// Unit columns cannot tell |R[0][0]| from the column's own norm (both 1); the raw asserts pin |R[0][0]|.
const HILBERT = [[8, 6, 7, 6], [10, 7, 8, 7], [12, 7, 8, 7]];

test('Hilbert 8, 10, 12: rank at tol 1e-7 is 6, 7, 7, raw and on unit columns', () => {
  for (const [n, tally] of HILBERT) {
    assert.equal(la.qr(hilbert(n), { tol: TOL }).rank, tally, `hilbert${n} raw`);
    assert.equal(la.qr(unit(hilbert(n)), { tol: TOL }).rank, tally, `hilbert${n} unit`);
    assert.equal(la.lstsq(unit(hilbert(n)), hilbert(n).map((r) => r[0]), { tol: TOL }).rank, tally, `hilbert${n} lstsq`);
  }
});

test('the rank is the count of |R[j][j]| > tol |R[0][0]| (the documented rule)', () => {
  for (const [n] of HILBERT) {
    const q = la.qr(unit(hilbert(n)), { tol: TOL });
    const lead = Math.abs(q.R[0][0]);
    const count = q.R.filter((r, j) => Math.abs(r[j]) > TOL * lead).length;
    assert.equal(q.rank, count, `hilbert${n}`);
    // Leading diagonal falls in size (greedy pivoting), so the count is of leading entries.
    for (let j = 1; j < q.R.length; j++) assert.ok(Math.abs(q.R[j][j]) <= Math.abs(q.R[j - 1][j - 1]) * (1 + 1e-12));
  }
});

test('on unit columns the rank equals the singular-value count at the same tolerance (Hilbert)', () => {
  for (const [n, tally, , svd] of HILBERT) {
    assert.equal(svdRank(unit(hilbert(n))), svd, `hilbert${n}`);
    assert.equal(tally, svd, `hilbert${n}`);
  }
});

// Reference data only (the library side is the first test): R's stored ranks are one higher.
test("R's stored qr() rank (LINPACK, left to right) is one higher on Hilbert: the documented difference", () => {
  for (const [n, tally, r] of HILBERT) {
    const c = ref.rect.find((x) => x.id === `hilbert${n}`);
    assert.equal(c.qr.rank7, r, `stored R rank hilbert${n}`);
    assert.equal(r - tally, 1);
  }
});

// Near dependence: column 5 = column 1 + column 2 + eps x w, other columns from a fixed generator.
// Trailing |R[4][4]| after unit scaling is about 6.5 eps here: 6.5x above 1e-7 at eps 1e-6, 15x below at
// 1e-8, so rounding cannot flip it. R's qr agrees on its own matrices of this shape at eps 1e-6, 1e-8, 1e-9
// (run 2026-11-19, NOTES.md) and on the stored case `near`.
function nearDependent(eps) {
  let s = 20261119;
  const u = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32 - 0.5; };
  return Array.from({ length: 40 }, () => {
    const z = [u(), u(), u(), u()];
    return [...z, z[0] + z[1] + eps * u()];
  });
}

test('near-dependent columns: estimable at 1e-5 and 1e-6, aliased at 1e-8, 1e-9 and exact', () => {
  for (const [eps, rank] of [[1e-5, 5], [1e-6, 5], [1e-8, 4], [1e-9, 4], [0, 4]]) {
    const X = unit(nearDependent(eps));
    assert.equal(la.qr(X, { tol: TOL }).rank, rank, `eps ${eps} qr`);
    const f = la.lstsq(X, X.map((r) => r[0] + r[3]), { tol: TOL });
    assert.equal(f.rank, rank, `eps ${eps} lstsq`);
    assert.equal(f.aliased.length, 5 - rank, `eps ${eps} aliased`);
    assert.equal(svdRank(X), rank, `eps ${eps} svd`);
  }
});

test("R's stored near-dependent and exactly dependent cases agree with Tally (rank 4)", () => {
  for (const id of ['near', 'deficient']) {
    const c = ref.rect.find((x) => x.id === id);
    assert.equal(la.qr(c.A, { tol: TOL }).rank, c.qr.rank7, id);
    assert.equal(la.qr(unit(c.A), { tol: TOL }).rank, 4, id);
  }
});
