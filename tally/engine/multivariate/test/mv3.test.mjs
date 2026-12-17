// RDA, CCA (constrained.mjs), MCA (mca.mjs) and PLS regression (pls.mjs) against R
// (test/r_mv3.json, made by make_r_mv3.R: R 4.3.3, vegan 2.6.4, ca 0.71.1, pls 2.8.3; numbers
// only). Permutation P values are compared exactly: vegan is handed Tally's permutations.
// Also: identities, reproducibility and deliberate errors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createConstrained } from '../constrained.mjs';
import { createMca } from '../mca.mjs';
import { createPls, cvSegments } from '../pls.mjs';
import { createOrdination } from '../ordination.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('r_mv3.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const co = createConstrained({ la, dist }), mc = createMca({ la }), pl = createPls({ la });

const flat = a => (Array.isArray(a) ? a.flat(Infinity) : [a]);
function near(got, want, what, tol = 1e-9) {
  const G = flat(got), W = flat(want);
  assert.equal(G.length, W.length, what + ': length');
  W.forEach((w, i) => assert.ok(Number.isFinite(G[i]) && Math.abs(G[i] - w) <= tol * Math.max(Math.abs(w), 1), `${what}[${i}]: got ${G[i]}, want ${w}`));
}
// Columns compared up to sign (each side flipped so its largest entry is positive).
const signed = M => {
  const k = M[0].length, s = [];
  for (let j = 0; j < k; j++) { let b = 0, at = 0; M.forEach((r, i) => { if (Math.abs(r[j]) > b) { b = Math.abs(r[j]); at = i; } }); s.push(Math.sign(M[at][j]) || 1); }
  return M.map(r => r.map((v, j) => v * s[j]));
};
const cols = (M, k) => M.map(r => r.slice(0, k));
const T = M => M[0].map((_, j) => M.map(r => r[j]));

for (const c of ref.cases) {
  test(`R ${c.id}`, () => {
    const e = c.expect;
    if (c.fn === 'rda' || c.fn === 'cca') {
      const r = co[c.fn](c.Y, { terms: [].concat(c.terms), conditions: [].concat(c.conditions) }, c.data, { scale: c.scale || undefined, permutations: c.B, seed: c.seed });
      near(r.total, e.total, 'total'); near(r.partial, e.partial, 'partial');
      near(r.constrained, e.constrained, 'constrained'); near(r.unconstrained, e.unconstrained, 'unconstrained');
      near(r.eigenvalues, [].concat(e.eig), 'eigenvalues'); near(r.residualEigenvalues, e.resEig, 'residual eigenvalues');
      near(signed(r.siteConstraints), signed(e.u), 'u'); near(signed(r.species), signed(e.v), 'v');
      // wa and biplot follow the signs of u.
      const k = r.eigenvalues.length, s = Array.from({ length: k }, (_, a) => Math.sign(r.siteConstraints.reduce((t, row, i) => t + row[a] * e.u[i][a], 0)));
      near(r.sites.map(row => row.map((v, a) => v * s[a])), e.wa, 'wa');
      near(r.biplot[0].map((v, a) => v * s[a]), [].concat(e.biplot1), 'biplot, first constraint');
      assert.equal(r.test.df, e.df); assert.equal(r.test.dfResidual, e.dfRes);
      near(r.test.F, e.F, 'F');
      assert.equal(r.test.p, e.p, 'permutation P (same permutations as vegan)');
      assert.equal(r.test.permutations, c.B);
    } else if (c.fn === 'mca') {
      const r = mc.mca(c.columns, { lambda: c.lambda });
      near(r.singularValues, e.sv, 'sv'); near(r.totalInertia, e.inertiaT, 'total inertia');
      near(r.proportion, e.inertiaE, 'proportions'); near(r.colMass, e.colmass, 'masses');
      near(r.colInertia, e.colinertia, 'category inertias');
      near(signed(r.colStandard), signed(e.colcoord), 'standard coordinates', 1e-10);
      if (e.rowcoord) near(signed(r.rowStandard), signed(e.rowcoord), 'row standard coordinates', 1e-10);
    } else {
      const tol = c.scale ? 1e-8 : 1e-10; // R's NIPALS stops at 1.5e-8 relative change (PLS2)
      const r = pl.plsr(c.X, c.Y, { ncomp: c.ncomp, scale: c.scale, validation: 'CV', segments: Object.values(c.segments) });
      // R gives the coefficients of the scaled predictors when scale = TRUE; Tally's are on the original scale.
      const sd = c.X[0].map((_, j) => { const m = c.X.reduce((s, row) => s + row[j], 0) / c.X.length; return c.scale ? Math.sqrt(c.X.reduce((s, row) => s + (row[j] - m) ** 2, 0) / (c.X.length - 1)) : 1; });
      r.coefficients.forEach((B, a) => near(B.map((row, j) => row.map(v => v * sd[j])), e.coef[a], 'coefficients ' + (a + 1), tol));
      r.intercepts.forEach((b, a) => near(b, [].concat(e.intercept[a]), 'intercept ' + (a + 1), tol));
      near(r.scores, e.scores, 'scores', tol); near(r.loadings, e.loadings, 'loadings', tol);
      near(r.loadingWeights, e.weights, 'loading weights', tol); near(r.Yloadings, e.Yloadings, 'Y loadings', tol);
      near(r.Xvariance, e.explvar, 'X variance explained', tol);
      const byResp = M => (c.Y[0].length === 1 ? M.map(v => v[0]) : T(M)); // R: response by component
      near(byResp(r.RMSEP.train), e.train, 'RMSEP train', tol);
      // From one component on, CV and adjCV equal R's. With 0 components R predicts each row by the
      // leave-one-out mean whatever the segments; Tally uses the training mean of the segment (checked below).
      const from1 = M => (c.Y[0].length === 1 ? flat(M).slice(1) : M.map(row => row.slice(1)));
      near(from1(byResp(r.RMSEP.CV)), from1(e.CV), 'RMSEP CV', tol);
      near(from1(byResp(r.RMSEP.adjCV)), from1(e.adjCV), 'RMSEP adjCV', tol);
      if (e.onesigma != null) assert.equal(r.selected, e.onesigma, 'one-SE choice');
    }
  });
}

test('identities: RDA of one response is the regression R^2; PERMANOVA-like F equals the ANOVA F', () => {
  const c = ref.cases.find(x => x.id === 'rda.A1+Management');
  const y = c.Y.map(r => r[0]);
  const r = co.rda(y.map(v => [v]), { terms: ['A1', 'Management'] }, c.data, { permutations: 0 });
  // Hand regression on dummies (treatment coding) with the normal equations.
  const lev = [...new Set(c.data.Management)].sort();
  const X = c.data.A1.map((a, i) => [1, a, ...lev.slice(1).map(l => (c.data.Management[i] === l ? 1 : 0))]);
  const n = y.length, m = y.reduce((s, v) => s + v, 0) / n;
  const XtX = X[0].map((_, i) => X[0].map((_, j) => X.reduce((s, row) => s + row[i] * row[j], 0)));
  const Xty = X[0].map((_, i) => X.reduce((s, row, k) => s + row[i] * y[k], 0));
  const L = la.cholesky(XtX).L, p = XtX.length, z = new Array(p), b = new Array(p);
  for (let i = 0; i < p; i++) { let s = Xty[i]; for (let k = 0; k < i; k++) s -= L[i][k] * z[k]; z[i] = s / L[i][i]; }
  for (let i = p - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < p; k++) s -= L[k][i] * b[k]; b[i] = s / L[i][i]; }
  const rss = X.reduce((s, row, k) => s + (y[k] - row.reduce((t, v, j) => t + v * b[j], 0)) ** 2, 0);
  const tss = y.reduce((s, v) => s + (v - m) ** 2, 0);
  near(r.constrained / r.total, 1 - rss / tss, 'R^2');
  near(r.test.F, ((tss - rss) / (p - 1)) / (rss / (n - p)), 'F');
  near(r.test.pF, dist.fSf(r.test.F, p - 1, n - p), 'F-distribution P');
  assert.ok(Number.isNaN(r.test.p) && r.test.permutations === 0, 'permutations: 0 skips the test');
});

test('identities: MCA of two variables gives (1 + CA singular value) / 2; Burt = indicator squared', () => {
  const c = ref.cases.find(x => x.id === 'mca.synthetic.indicator');
  const a = c.columns.a, b = c.columns.c;
  const la1 = [...new Set(a)].sort(), lb = [...new Set(b)].sort();
  const N = la1.map(u => lb.map(v => a.reduce((s, x, i) => s + (x === u && b[i] === v ? 1 : 0), 0)));
  const ca = createOrdination({ la, dist }).ca(N);
  const ind = mc.mca([a, b], { lambda: 'indicator' }), burt = mc.mca([a, b], { lambda: 'Burt' });
  near(ind.eigenvalues.slice(0, ca.singularValues.length), ca.singularValues.map(s => (1 + s) / 2), 'indicator inertias');
  near(burt.eigenvalues, ind.eigenvalues.map(v => v * v), 'Burt inertias');
  near(ind.totalInertia, (la1.length + lb.length - 2) / 2, 'indicator total (J - Q) / Q');
  const adj = mc.mca([a, b]);
  // Q = 2: adjusted inertias are the squared CA singular values (Greenacre), total the CA inertia.
  near(adj.eigenvalues, ca.eigenvalues.filter(v => v > 1e-12), 'adjusted = CA inertias');
  near(adj.totalInertia, ca.totalInertia, 'adjusted total = CA total');
  // Order of levels can be given; numbers do not change.
  const given = mc.mca({ a, c: b }, { levels: { a: la1.slice().reverse() } });
  near(given.eigenvalues, adj.eigenvalues, 'levels order');
  assert.deepEqual(given.categories.slice(0, la1.length).map(x => x.level), la1.slice().reverse());
});

test('identities: PLS with every component is least squares; 0-component CV is var(y) n / (n - 1), as R pls', () => {
  const c = ref.cases.find(x => x.id === 'pls.tasting.scaled');
  const X = c.X, y = c.Y.map(r => r[0]), n = X.length, p = X[0].length;
  const r = pl.plsr(X, y, { ncomp: p, validation: 'CV', segments: Object.values(c.segments) });
  const A = X.map(row => [1, ...row]);
  const AtA = A[0].map((_, i) => A[0].map((_, j) => A.reduce((s, row) => s + row[i] * row[j], 0)));
  const Aty = A[0].map((_, i) => A.reduce((s, row, k) => s + row[i] * y[k], 0));
  const L = la.cholesky(AtA).L, q = AtA.length, z = new Array(q), b = new Array(q);
  for (let i = 0; i < q; i++) { let s = Aty[i]; for (let k = 0; k < i; k++) s -= L[i][k] * z[k]; z[i] = s / L[i][i]; }
  for (let i = q - 1; i >= 0; i--) { let s = z[i]; for (let k = i + 1; k < q; k++) s -= L[k][i] * b[k]; b[i] = s / L[i][i]; }
  near(r.coefficients[p - 1].map(row => row[0]), b.slice(1), 'OLS slopes', 1e-8);
  near(r.intercepts[p - 1][0], b[0], 'OLS intercept', 1e-8);
  // engine-fix-2 (29 Nov 2026): was the segment-mean PRESS (12.9297 here); R pls gives the leave-one-out value
  // var(y) n / (n - 1) whatever the segments (12.1337 here), for CV and adjCV (REPORT.md row 15)
  const ybar = y.reduce((t, v) => t + v, 0) / n, ss = y.reduce((t, v) => t + (v - ybar) ** 2, 0);
  near(r.RMSEP.CV[0][0], Math.sqrt(ss / (n - 1) * n / (n - 1)), '0-component CV');
  near(r.RMSEP.adjCV[0][0], r.RMSEP.CV[0][0], '0-component adjCV');
  // Leave-one-out: n segments; scores are orthogonal.
  const loo = pl.plsr(X, y, { ncomp: 2, validation: 'LOO' });
  assert.equal(loo.segments.length, n);
  const t = loo.scores, dot = t.reduce((s, row) => s + row[0] * row[1], 0);
  assert.ok(Math.abs(dot) < 1e-9 * t.reduce((s, row) => s + row[0] ** 2, 0), 'orthogonal scores');
});

test('reproducibility, strata and segments', () => {
  const c = ref.cases.find(x => x.id === 'cca.z.partial');
  const m = { terms: ['z'], conditions: ['Management'] };
  const a = co.cca(c.Y, m, c.data, { permutations: 99, seed: 3 }), b = co.cca(c.Y, m, c.data, { permutations: 99, seed: 3 });
  assert.equal(a.test.p, b.test.p); assert.equal(a.test.seed, 3); assert.equal(a.test.source, 'seeded');
  const s = co.rda(c.Y, { terms: ['z'] }, c.data, { permutations: 99, strata: c.data.Management });
  assert.ok(s.test.strata && s.test.p > 0 && s.test.p <= 1);
  const seg = cvSegments(23, 5, 'random', 4);
  assert.deepEqual(seg.flat().sort((x, y) => x - y), Array.from({ length: 23 }, (_, i) => i));
  assert.deepEqual(cvSegments(23, 5, 'random', 4), seg);
  assert.deepEqual(cvSegments(7, 3, 'consecutive').map(x => x.length), [3, 2, 2]);
  assert.deepEqual(cvSegments(7, 3, 'interleaved')[0], [0, 3, 6]);
});

test('deliberate errors', () => {
  const c = ref.cases.find(x => x.id === 'rda.A1+Management'), Y = c.Y, d = c.data;
  const cases = [
    () => co.rda(Y, { terms: [] }, d), () => co.rda(Y, null, d), () => co.rda([[1, 2], [3, 4]], { terms: ['A1'] }, { A1: [1, 2] }),
    () => co.rda(Y, { terms: ['nope'] }, d), () => co.rda(Y.slice(1), { terms: ['A1'] }, d),
    () => co.rda(Y.map(r => r.map(() => 1)), { terms: ['A1'] }, d), () => co.rda(Y.map(r => [r[0], 0]), { terms: ['A1'] }, d, { scale: true }),
    () => co.rda(Y, { terms: ['A1'] }, d, { permutations: -1 }), () => co.rda(Y, { terms: ['A1'], conditions: 'A1' }, d),
    () => co.rda(Y, { terms: ['A1'], conditions: ['A1'] }, d), () => co.rda(Y, { terms: ['A1'], weights: 'w' }, d),
    () => co.cca(Y.map((r, i) => (i === 0 ? r.map(() => 0) : r)), { terms: ['A1'] }, d),
    () => co.cca(Y.map((r, i) => (i === 0 ? [-1, ...r.slice(1)] : r)), { terms: ['A1'] }, d),
    () => co.cca(Y, { terms: ['A1'] }, d, { scale: true }), () => co.cca(Y.map(r => [...r, 0]), { terms: ['A1'] }, d),
    () => co.rda(Y.map((r, i) => (i === 2 ? [NaN, ...r.slice(1)] : r)), { terms: ['A1'] }, d),
    () => assert.throws(() => co.rda(Y.slice(0, 3), { terms: ['A1', 'z'] }, Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.slice(0, 3)]))), /explain the response exactly/) || co.rda(Y.slice(0, 3), { terms: ['A1', 'z'] }, Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.slice(0, 3)]))),
    () => mc.mca([['a', 'b']]), () => mc.mca([['a', 'b'], ['x']]), () => mc.mca([['a', 'b', 'a'], ['x', null, 'y']]),
    () => mc.mca([['a', 'a', 'a'], ['x', 'y', 'x']]), () => mc.mca([['a', 'b', 'a'], ['x', 'y', 'x']], { lambda: 'JCA' }),
    () => mc.mca({ a: ['a', 'b'], b: ['x', 'y'] }, { levels: { a: ['a'] } }), () => mc.mca({ a: ['a', 'b'], b: ['x', 'y'] }, { levels: { a: ['a', 'b', 'c'] } }),
    () => mc.mca(null), () => mc.mca([[NaN, 1], [1, 2]]),
    () => pl.plsr([[1, 2], [3, 4]], [1, 2]), () => pl.plsr(Y, Y.slice(1)), () => pl.plsr(Y, Y.map(r => r[0]), { ncomp: 0 }),
    () => pl.plsr(Y, Y.map(r => r[0]), { ncomp: 1.5 }), () => pl.plsr(Y, Y.map(r => r[0]), { ncomp: 100 }),
    () => pl.plsr(Y.map(r => [r[0], 1]), Y.map(r => r[1]), { scale: true }), () => pl.plsr(Y, Y.map(r => r[0]), { validation: 'bootstrap' }),
    () => pl.plsr(Y, Y.map(r => r[0]), { validation: 'CV', segments: [[0, 1], [1, 2]] }), () => pl.plsr(Y, Y.map(r => r[0]), { validation: 'CV', segments: [[0, 1]] }),
    () => pl.plsr(Y, Y.map(r => r[0]), { validation: 'CV', segments: 1 }), () => pl.plsr(Y, Y.map(r => r[0]), { validation: 'CV', segmentType: 'blocks' }),
    () => pl.plsr(Y.map(r => [r[0], 2 * r[0]]), Y.map(r => r[1]), { ncomp: 2 }), () => pl.plsr(Y.map((r, i) => (i ? r : [Infinity, ...r.slice(1)])), Y.map(r => r[0])),
  ];
  cases.forEach((f, i) => assert.throws(f, TypeError, "error case " + (i + 1)));
  assert.equal(cases.length, 39);
  assert.throws(() => createConstrained({}), /constrained: /); assert.throws(() => createMca({}), /mca: /); assert.throws(() => createPls({}), /pls: /);
});
