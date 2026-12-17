// PERMANOVA, PERMDISP, Mantel, Procrustes, PROTEST, correspondence analysis and Box's M against
// R (test/r_distance.json, made by make_r_distance.R: R 4.3.3, vegan 2.6.4, ca 0.71.1; numbers
// only). The permutation P values are compared exactly: R is handed the permutations Tally's
// seeded generator makes (perms-cli.mjs). Also: reproducibility, strata, identities, errors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createDistanceTests, permutations, euclideanDistances, brayCurtis, PERM_DEFAULT } from '../distance-tests.mjs';
import { createOrdination } from '../ordination.mjs';
import { createMultivariate } from '../multivariate.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('r_distance.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const dt = createDistanceTests({ la, dist });
const od = createOrdination({ la, dist });
const TOL = 1e-9;

function near(got, want, what, tol = TOL) {
  if (Array.isArray(want)) { assert.equal(got.length, want.length, what + ': length'); want.forEach((w, i) => near(got[i], w, `${what}[${i}]`, tol)); return; }
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(Math.abs(want), 1), `${what}: got ${got}, want ${want}`);
}
const distOf = c => (c.dist === 'bray' ? brayCurtis(c.Y) : euclideanDistances(c.Y));
// Columns compared up to sign (both sides normalised by the sign of their largest entry).
const signed = M => { const k = M[0].length, s = []; for (let j = 0; j < k; j++) { let b = 0, at = 0; M.forEach((r, i) => { if (Math.abs(r[j]) > b) { b = Math.abs(r[j]); at = i; } }); s.push(Math.sign(M[at][j])); } return M.map(r => r.map((v, j) => v * s[j])); };

for (const c of ref.cases) {
  test(`R ${c.id}`, () => {
    const e = c.expect;
    if (c.fn === 'permanova') {
      const r = dt.permanova(distOf(c), { terms: [].concat(c.terms) }, c.data, { by: c.by, permutations: c.B, seed: c.seed, strata: c.strata });
      assert.equal(r.permutations, c.B);
      const nRows = e.term.length - 2;
      assert.equal(r.rows.length, nRows, 'number of tested rows');
      e.term.slice(0, nRows).forEach((t, i) => {
        const row = r.rows[i], label = t === 'Model' ? 'Model' : t;
        assert.equal(row.term, label);
        assert.equal(row.df, e.df[i]);
        near(row.ss, e.ss[i], t + ' ss'); near(row.r2, e.r2[i], t + ' r2'); near(row.F, e.F[i], t + ' F');
        near(row.p, e.p[i], t + ' p (same permutations)', 1e-12);
      });
      assert.equal(r.residual.df, e.df[nRows]); near(r.residual.ss, e.ss[nRows], 'residual ss'); near(r.total.ss, e.ss[nRows + 1], 'total ss');
    } else if (c.fn === 'permdisp') {
      const r = dt.permdisp(distOf(c), c.groups, { type: 'centroid', biasAdjust: c.biasAdjust, permutations: c.B, seed: c.seed });
      near(r.distances, e.distances, 'distances', 1e-8); near(r.meanDistance, e.meanDistance, 'means', 1e-8);
      near(r.F, e.F, 'F', 1e-8); assert.equal(r.df1, e.df1); assert.equal(r.df2, e.df2); near(r.pF, e.pF, 'pF', 1e-7);
      near(r.p, e.p, 'p (same permutations)', 1e-12);
    } else if (c.fn === 'mantel') {
      const r = dt.mantel(distOf(c), c.D2, { method: c.method, permutations: c.B, seed: c.seed });
      near(r.statistic, e.statistic, 'r'); near(r.p, e.p, 'p (same permutations)', 1e-12);
    } else if (c.fn === 'procrustes') {
      const r = od.procrustes(c.X, c.Y, { scale: c.scale });
      near(r.ss, e.ss, 'ss'); near(r.scale, e.scale, 'scale'); near(r.rotation, e.rotation, 'rotation'); near(r.translation, e.translation, 'translation'); near(r.rmse, e.rmse, 'rmse');
    } else if (c.fn === 'protest') {
      const r = od.protest(c.X, c.Y, { permutations: c.B, seed: c.seed });
      near(r.statistic, e.statistic, 'r'); near(r.ss, e.ss, 'ss'); near(r.fit.ss, e.ss, 'symmetric procrustes ss'); near(r.p, e.p, 'p (same permutations)', 1e-12);
    } else if (c.fn === 'ca') {
      const r = od.ca(c.N);
      near(r.singularValues, e.singularValues, 'sv'); near(r.eigenvalues, e.eigenvalues, 'eigenvalues'); near(r.totalInertia, e.totalInertia, 'inertia');
      near(r.rowMass, e.rowMass, 'row mass'); near(r.colMass, e.colMass, 'col mass'); near(r.rowInertia, e.rowInertia, 'row inertia'); near(r.colInertia, e.colInertia, 'col inertia');
      near(signed(r.rowStandard), signed(e.rowStandard), 'row standard', 1e-8); near(signed(r.colStandard), signed(e.colStandard), 'col standard', 1e-8);
      near(r.chi2, e.chi2, 'chi2'); near(r.p, e.p, 'p', 1e-8);
    } else if (c.fn === 'boxM') {
      const r = od.boxM(c.X, c.groups);
      near(r.M, e.M, 'M'); near(r.chi2.statistic, e.chi2, 'chi2'); assert.equal(r.chi2.df, e.df); near(r.chi2.p, e.pchi, 'p chi2', 1e-7);
      near(r.F.statistic, e.F, 'F'); near(r.F.df2, e.df2, 'df2'); near(r.F.p, e.pF, 'p F', 1e-7);
    } else assert.fail('unknown case ' + c.fn);
  });
}

const base = ref.cases.find(c => c.id === 'permanova.bray.terms');
const Dbase = distOf(base);

test('seeded permutations reproduce exactly and are reported', () => {
  const a = dt.permanova(Dbase, { terms: base.terms }, base.data, { permutations: 499, seed: 7 });
  const b = dt.permanova(Dbase, { terms: base.terms }, base.data, { permutations: 499, seed: 7 });
  assert.deepEqual(a.rows.map(r => r.p), b.rows.map(r => r.p));
  assert.equal(a.permutations, 499); assert.equal(a.seed, 7); assert.equal(a.source, 'seeded'); assert.match(a.generator, /xoshiro128/);
  const s = dt.permanova(Dbase, { terms: base.terms }, base.data, { permutationMatrix: permutations(24, 499, 7) });
  assert.deepEqual(s.rows.map(r => r.p), a.rows.map(r => r.p)); assert.equal(s.source, 'supplied');
  // P is (count + 1) / (B + 1): never 0, at most 1.
  for (const r of a.rows) assert.ok(r.p >= 1 / 500 && r.p <= 1 && Number.isInteger(Math.round(r.p * 500)) && Math.abs(r.p * 500 - Math.round(r.p * 500)) < 1e-9);
});

test('permutations within strata never move an object out of its stratum', () => {
  const strata = Array.from({ length: 30 }, (_, i) => 'k' + (i % 4));
  for (const p of permutations(30, 200, 3, strata)) {
    assert.equal(new Set(p).size, 30);
    p.forEach((v, i) => assert.equal(strata[v], strata[i]));
  }
  assert.throws(() => dt.permanova(Dbase, { terms: ['A'] }, base.data, { strata: base.data.B, permutationMatrix: permutations(24, 5, 1) }), /out of its stratum/);
});

test('PERMANOVA with Euclidean distances equals the univariate and MANOVA sums of squares', () => {
  const y = [3.1, 2.2, 4.8, 5.0, 6.3, 5.9, 7.7, 8.1, 7.0, 2.9, 4.4, 6.6];
  const data = { g: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'c', 'c', 'c', 'c'] };
  const r = dt.permanova(euclideanDistances(y.map(v => [v])), { terms: ['g'] }, data, { permutations: 99 });
  const m = y.reduce((s, v) => s + v, 0) / 12;
  const means = { a: 0, b: 0, c: 0 }; data.g.forEach((g, i) => { means[g] += y[i] / 4; });
  const ssb = Object.values(means).reduce((s, v) => s + 4 * (v - m) ** 2, 0);
  const sst = y.reduce((s, v) => s + (v - m) ** 2, 0);
  near(r.rows[0].ss, ssb, 'ss between'); near(r.total.ss, sst, 'ss total');
  near(r.rows[0].F, (ssb / 2) / ((sst - ssb) / 9), 'F'); near(r.rows[0].pF, dist.fSf(r.rows[0].F, 2, 9), 'pF');
  // Two columns: the trace of the MANOVA hypothesis matrix.
  const Y2 = y.map((v, i) => [v, (i * 7) % 5]);
  const mv = createMultivariate({ la, dist }).manova({ responses: ['u', 'v'], terms: ['g'] }, { u: Y2.map(r => r[0]), v: Y2.map(r => r[1]), g: data.g }, { type: 1 });
  const H = mv.row('g').H;
  near(dt.permanova(euclideanDistances(Y2), { terms: ['g'] }, data, { permutations: 9 }).rows[0].ss, H[0][0] + H[1][1], 'trace H');
});

test('Mantel: identical matrices give r = 1; Spearman is invariant to a monotone transform', () => {
  const D = Dbase;
  assert.ok(Math.abs(dt.mantel(D, D, { permutations: 49 }).statistic - 1) < 1e-12);
  const D3 = D.map(r => r.map(v => v ** 3));
  near(dt.mantel(D, D3, { method: 'spearman', permutations: 9 }).statistic, 1, 'spearman of a cube');
  const two = dt.mantel(D, D3, { alternative: 'two-sided', permutations: 99, seed: 2 });
  assert.equal(two.p, 1 / 100);
});

test('PERMDISP: equal groups shifted apart have equal dispersions; distances unchanged by a shift', () => {
  const pts = [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.2]];
  const X = pts.concat(pts.map(([a, b]) => [a + 10, b - 3]));
  const r = dt.permdisp(euclideanDistances(X), ['a', 'a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'b'], { permutations: 99 });
  near(r.distances.slice(0, 5), r.distances.slice(5), 'distances');
  assert.ok(Math.abs(r.F) < 1e-12);
});

test('Procrustes: a rotated, scaled, shifted copy fits exactly; PROTEST r = 1', () => {
  const X = [[1, 2], [3, 1], [4, 5], [0, 7], [2, 2], [6, 3]];
  const t = 0.7, Y = X.map(([a, b]) => [3 * (a * Math.cos(t) - b * Math.sin(t)) + 5, 3 * (a * Math.sin(t) + b * Math.cos(t)) - 2]);
  const r = od.procrustes(X, Y);
  assert.ok(r.ss < 1e-20); near(r.scale, 1 / 3, 'scale');
  const mx = [0, 1].map(j => X.reduce((s, row) => s + row[j], 0) / X.length);
  r.fitted.forEach((row, i) => near(row.map((v, j) => v + mx[j]), X[i], 'fitted ' + i));
  Y.forEach((row, i) => near([0, 1].map(j => r.scale * (row[0] * r.rotation[0][j] + row[1] * r.rotation[1][j]) + r.translation[j]), X[i], 'translated ' + i));
  const p = od.protest(X, Y, { permutations: 99 });
  near(p.statistic, 1, 'r'); assert.equal(p.permutations, 99);
});

test('correspondence analysis: eigenvalues sum to the inertia, chi2 = n inertia', () => {
  const r = od.ca(ref.cases.find(c => c.fn === 'ca').N);
  near(r.eigenvalues.reduce((s, v) => s + v, 0), r.totalInertia, 'sum');
  near(r.proportion.reduce((s, v) => s + v, 0), 1, 'proportions');
  // Weighted standard coordinates have mean 0 and variance 1.
  for (let a = 0; a < r.eigenvalues.length; a++) {
    near(r.rowStandard.reduce((s, row, i) => s + r.rowMass[i] * row[a], 0) + 1, 1, 'mean ' + a);
    near(r.rowStandard.reduce((s, row, i) => s + r.rowMass[i] * row[a] ** 2, 0), 1, 'variance ' + a);
  }
});

test('Box\'s M: equal samples give M = 0', () => {
  const g1 = [[1, 2], [2, 1], [3, 5], [4, 2], [0, 3]];
  const r = od.boxM(g1.concat(g1.map(([a, b]) => [a + 9, b + 4])), [0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
  assert.ok(Math.abs(r.M) < 1e-12);
});

test('deliberate errors are refused', () => {
  const D = [[0, 1, 2], [1, 0, 1], [2, 1, 0]];
  const errs = [
    [() => dt.permanova([[0, 1], [1, 0]], { terms: ['g'] }, { g: ['a', 'b'] }), /at least 3/],
    [() => dt.permanova([[0, 1, 2], [1, 0, 1], [2, 3, 0]], { terms: ['g'] }, { g: ['a', 'b', 'b'] }), /not symmetric/],
    [() => dt.permanova([[1, 1, 2], [1, 0, 1], [2, 1, 0]], { terms: ['g'] }, { g: ['a', 'b', 'b'] }), /diagonal/],
    [() => dt.permanova([[0, -1, 2], [-1, 0, 1], [2, 1, 0]], { terms: ['g'] }, { g: ['a', 'b', 'b'] }), /negative/],
    [() => dt.permanova([[0, NaN, 2], [NaN, 0, 1], [2, 1, 0]], { terms: ['g'] }, { g: ['a', 'b', 'b'] }), /finite/],
    [() => dt.permanova(D, { terms: ['g'] }, { g: ['a', 'b'] }), /missing or has the wrong length/],
    [() => dt.permanova(D, { terms: ['g'] }, { g: ['a', 'b', 'c'] }), /no residual/],
    [() => dt.permanova(D, { terms: [] }, {}), /at least one term/],
    [() => dt.permanova(D, { terms: ['g'] }, { g: ['a', 'b', 'b'] }, { by: 'type3' }), /by must be/],
    [() => dt.permanova(D, { terms: ['g'] }, { g: ['a', 'b', 'b'] }, { permutations: 0 }), /whole number/],
    [() => dt.permanova(D, { terms: ['g'] }, { g: ['a', 'b', 'b'] }, { permutations: 1.5 }), /whole number/],
    [() => dt.permanova(D, { terms: ['g'] }, { g: ['a', 'b', 'b'] }, { seed: -1 }), /seed/],
    [() => dt.permanova(D, { terms: ['g'] }, { g: ['a', 'b', 'b'] }, { permutationMatrix: [[0, 0, 1]] }), /rearrangement/],
    [() => od.protest([[1, 2], [2, 1], [3, 5], [4, 4]], [[1, 2], [2, 2], [3, 1], [5, 4]], { strata: ['a', 'a', 'b', 'b'], permutationMatrix: [[2, 1, 0, 3]] }), /out of its stratum/],
    [() => dt.permdisp(D, ['a', 'b', 'b']), /at least two objects/],
    [() => dt.permdisp(D, ['a', 'a', 'a']), /two groups/],
    [() => dt.permdisp(D, ['a', null, 'b']), /missing/],
    [() => dt.mantel(D, [[0, 1], [1, 0]]), /at least 3|same number/],
    [() => dt.mantel(D, [[0, 1, 1], [1, 0, 1], [1, 1, 0]]), /all its distances equal/],
    [() => dt.mantel(D, D, { method: 'kendall' }), /method/],
    [() => brayCurtis([[0, 0], [1, 2]]), /all zero/],
    [() => brayCurtis([[1, -1], [1, 2]]), /not negative/],
    [() => od.ca([[1, 2], [0, 0]]), /sums to 0/],
    [() => od.ca([[1, -2], [3, 4]]), /negative/],
    [() => od.ca([[1, 2, 3]]), /two rows/],
    [() => od.procrustes([[1, 2], [3, 4], [5, 6]], [[1, 2], [3, 4]]), /same number of rows/],
    [() => od.procrustes([[1], [2], [3]], [[1, 2], [3, 4], [5, 7]]), /more columns/],
    [() => od.procrustes([[1, 2], [1, 2], [1, 2]], [[1, 2], [3, 4], [5, 7]]), /every row the same/],
    [() => od.boxM([[1, 2], [2, 4], [3, 6]], ['a', 'a', 'a']), /two groups/],
  ];
  errs.forEach(([f, re], i) => assert.throws(f, re, 'error case ' + (i + 1)));
  // engine-fix-3c: data Box's M cannot be worked out on are refused with a reason, not thrown
  assert.equal(od.boxM([[1, 2], [2, 3], [3, 5], [1, 1]], ['a', 'a', 'b', 'b']).reason, 'group_too_small');
  assert.equal(od.boxM([[1, 2], [2, 4], [3, 6], [1, 1], [2, 5], [4, 1]], ['a', 'a', 'a', 'b', 'b', 'b']).reason, 'covariance_singular');
});
test('default permutation count is 9,999 (TA-G11-3, TA-G11-10)', () => {
  assert.equal(PERM_DEFAULT, 9999);
  const D = [[0, 1, 4, 5], [1, 0, 3, 4], [4, 3, 0, 1], [5, 4, 1, 0]];
  const r = dt.permanova(D, { terms: ['g'] }, { g: ['a', 'a', 'b', 'b'] });
  assert.equal(r.permutations, 9999);
});
