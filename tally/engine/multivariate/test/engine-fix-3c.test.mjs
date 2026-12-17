// Job engine-fix-3c: rows left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md). R 4.3.3; each test names its R call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createOrdination } from '../ordination.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist();
const near = (got, want, label, rel = 1e-9) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, R ${want}`);

test('ordination.mjs boxM: a group with no more rows than columns, or a singular covariance, is refused with a reason, not thrown', () => {
  const od = createOrdination({ la, dist });
  const small = od.boxM([[1, 2], [2, 3], [3, 5], [1, 1], [4, 2]], ['a', 'a', 'a', 'b', 'b']); // was a throw
  assert.equal(small.ok, false); assert.equal(small.status, 'not_computable'); assert.equal(small.reason, 'group_too_small');
  assert.deepEqual([small.group, small.rows, small.columns], ['b', 2, 2]); assert.ok(Number.isNaN(small.M) && Number.isNaN(small.chi2.p) && Number.isNaN(small.F.p));
  assert.deepEqual(small.counts, [3, 2]);
  const flat = od.boxM([[1, 2], [2, 4], [3, 6], [1, 1], [2, 5], [4, 1]], ['a', 'a', 'a', 'b', 'b', 'b']); // was a throw
  assert.equal(flat.ok, false); assert.equal(flat.reason, 'covariance_singular'); assert.equal(flat.group, 'a');
  assert.equal(od.boxM([[1, 2], [2, 3], [3, 5], [1, 1], [4, 2], [2, 6]], ['a', 'a', 'a', 'b', 'b', 'b']).ok, true);
  assert.throws(() => od.boxM([[1, 2], [2, 4], [3, 6]], ['a', 'a', 'a']), /two groups/); // not a data fault of size: still thrown
});

test('cancor.mjs: the rank test does not depend on the units of the columns (R cancor: 0.745388183796, 0.501198878111 at any scale)', async () => {
  const { createCancor } = await import('../cancor.mjs'); const cc = createCancor({ la, dist });
  const i = Array.from({ length: 14 }, (_, k) => k + 1);
  const x = i.map((t) => [Math.sin(t * 1.3) + 0.1 * t, Math.cos(t * 0.7) * 2 + 0.05 * t ** 1.5]);
  const y = i.map((t, k) => [0.6 * x[k][0] + Math.sin(t * 2.9), Math.cos(t * 1.9) + 0.3 * x[k][1], Math.sin(t * 0.37 + 1)]);
  const a = cc.cancor(x, y), cor = (r) => r.cor ?? r.correlations;
  near(cor(a)[0], 0.745388183796, 'first'); near(cor(a)[1], 0.501198878111, 'second');
  const b = cc.cancor(x.map((r) => [r[0] / 1e6, r[1] * 1e6]), y); // was refused "collinear"
  near(cor(b)[0], 0.745388183796, 'first, columns x 1e-6 and x 1e6'); near(cor(b)[1], 0.501198878111, 'second, rescaled');
  assert.throws(() => cc.cancor(x.map((r) => [r[0], 2 * r[0]]), y), /collinear/); assert.throws(() => cc.cancor(x.map((r) => [r[0], 0.1]), y), /constant/);
});

test('dbrda.mjs: scale is not passed on to the principal coordinates (vegan capscale: the same F with scale = TRUE; 5.656304 on the review data)', async () => {
  const { createDbrda } = await import('../dbrda.mjs'); const db = createDbrda({ la, dist });
  const i = Array.from({ length: 14 }, (_, k) => k + 1), sp = i.map((t) => [Math.abs(Math.sin(t * 1.1)) * 5 + 1, Math.abs(Math.cos(t * 0.6)) * 3 + 0.5, (t % 4) + 1, Math.abs(Math.sin(t * 2.3)) * 2 + 0.2]);
  const bray = (u, v) => u.reduce((s, a, k) => s + Math.abs(a - v[k]), 0) / u.reduce((s, a, k) => s + a + v[k], 0);
  const D = sp.map((u) => sp.map((v) => bray(u, v))), al = i.map((t) => 0.5 * t + 3 * Math.sin(t * 0.9));
  const F = (opt) => { const r = db.dbrda(D, { terms: ['al'] }, { al }, { permutations: 0, ...opt }); return { F: r.test.F, warnings: r.warnings }; };
  const plain = F({}), scaled = F({ scale: true }); // scaled was F 1.0000 (every axis standardised)
  assert.ok(plain.F > 0 && plain.F !== 1); near(scaled.F, plain.F, 'F with scale: true', 1e-12); assert.ok(scaled.warnings.includes('scale_not_used_with_distances'));
});

test('distance-tests.mjs permdisp: no spread about the group means has no test (R betadisper + anova warns of an essentially perfect fit)', async () => {
  const { createDistanceTests } = await import('../distance-tests.mjs'); const dt = createDistanceTests({ la, dist });
  const D = [[0, 1, 10, 12, 30, 33], [1, 0, 9, 11, 29, 32], [10, 9, 0, 2, 20, 23], [12, 11, 2, 0, 18, 21], [30, 29, 20, 18, 0, 3], [33, 32, 23, 21, 3, 0]];
  const r = dt.permdisp(D, ['a', 'a', 'b', 'b', 'c', 'c'], { type: 'centroid' }); // was F Infinity, p 0.0001, no sign
  assert.ok(Number.isNaN(r.p) && Number.isNaN(r.pF)); assert.equal(r.defined, false); assert.equal(r.reason, 'no_spread_about_the_group_means');
  assert.deepEqual(r.meanDistance.map((v) => +v.toFixed(9)), [0.5, 1, 1.5]);
  const ok = dt.permdisp([[0, 1, 4, 6, 3, 7], [1, 0, 5, 2, 8, 3], [4, 5, 0, 2, 6, 5], [6, 2, 2, 0, 4, 9], [3, 8, 6, 4, 0, 3], [7, 3, 5, 9, 3, 0]], ['a', 'a', 'a', 'b', 'b', 'b'], { type: 'centroid' });
  assert.equal(ok.defined, true); assert.ok(ok.p > 0 && ok.p <= 1);
});
test('distance-tests.mjs permanova with an exact fit: F is infinite and P counts the relabelings that fit exactly too (48 of 720 = 0.0667)', async () => {
  const { createDistanceTests } = await import('../distance-tests.mjs'); const dt = createDistanceTests({ la, dist });
  const D = [[0, 0, 5, 5, 9, 9], [0, 0, 5, 5, 9, 9], [5, 5, 0, 0, 4, 4], [5, 5, 0, 0, 4, 4], [9, 9, 4, 4, 0, 0], [9, 9, 4, 4, 0, 0]];
  const r = dt.permanova(D, { terms: ['g'] }, { g: ['1', '1', '2', '2', '3', '3'] }, { permutations: 19999, seed: 1 }); // was F 2.86e15 and p 0.048 at 999
  assert.equal(r.rows[0].F, Infinity); assert.equal(r.exactFit, true); assert.equal(r.residual.ss, 0);
  assert.ok(Math.abs(r.rows[0].p - 48 / 720) < 0.006, 'p ' + r.rows[0].p);
});
test('mardia.mjs: with one column and three rows the small-sample kurtosis test does not exist (its variance is 0)', async () => {
  const { createMardia } = await import('../mardia.mjs'); const m = createMardia({ la, dist });
  const r = m.mardia([[1.3], [2.7], [9.1]]); // was z -Infinity, p 0
  for (const k of [r.kurtosis.smallSample, r.covarianceDivisorNMinus1.kurtosis.smallSample]) { assert.ok(Number.isNaN(k.z) && Number.isNaN(k.p)); assert.equal(k.variance, 0); }
  assert.ok(r.warnings.includes('small_sample_kurtosis_not_defined'));
  assert.ok(Number.isFinite(m.mardia([[1.3], [2.7], [9.1], [4.4]]).kurtosis.smallSample.z));
});

test('pls.mjs with two responses whose weights are slow to separate (singular values 10 and 9.995): the first weight is the leading singular vector of X\'Y (R svd)', async () => {
  const { createPls } = await import('../pls.mjs');
  const i = Array.from({ length: 20 }, (_, k) => 2 * Math.PI * (k + 1) / 20), X = i.map((a) => [Math.cos(a), Math.sin(a), Math.cos(2 * a)]);
  const Y = i.map((a) => { const y1 = Math.cos(a) + 0.5 * Math.cos(3 * a), y2 = 0.9995 * Math.sin(a) + 0.5 * Math.sin(3 * a); return [Math.cos(0.6) * y1 + Math.sin(0.6) * y2, -Math.sin(0.6) * y1 + Math.cos(0.6) * y2]; });
  const B = createPls({ la }).plsr(X, Y, { ncomp: 1 }).coefficients[0];
  // R: s <- svd(crossprod(Xc, Yc)); w <- s$u[, 1]; t <- Xc %*% w; B <- w %*% t(crossprod(Yc, t) / sum(t^2)) (the kernel PLS answer)
  const R = [[0.82533561491, -0.564642473395], [0, 0], [0, 0]]; // was 0.9039, -0.1896; 0.3752, -0.0787 (the inner loop stopped at its cap, no warning)
  B.forEach((row, j) => row.forEach((v, c) => assert.ok(Math.abs(v - R[j][c]) < 1e-9, `B[${j}][${c}]: got ${v}, R ${R[j][c]}`)));
});

test('cancor.mjs: a column near the largest double does not overflow in the means or the column lengths (fix round 1; R cancor on x / 1e308: 0.367036556703, 0.197670558019)', async () => {
  const { createCancor } = await import('../cancor.mjs'); const cc = createCancor({ la, dist });
  const x = [1.7, 1.6, 1.5, 1.4, 1.3, 1.2, 1.1, 1.0, 0.9, -1.7], z = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3], y1 = [1, 9, 7, 2, 5, 6, 4, 6, 6, 5], y2 = [2, 7, 1, 8, 2, 8, 1, 8, 2, 8];
  const Y = y1.map((v, i) => [v, y2[i]]), plain = cc.cancor(x.map((v, i) => [v, z[i]]), Y), cor = (r) => r.cor ?? r.correlations;
  near(cor(plain)[0], 0.367036556703, 'first'); near(cor(plain)[1], 0.197670558019, 'second');
  for (const k of [1e308, 1e200, 1e-200, 1e-300]) { // 1e308: the mean and the length overflowed; 1e200: the length
    const r = cc.cancor(x.map((v, i) => [v * k, z[i]]), Y);
    near(cor(r)[0], 0.367036556703, 'first, x times ' + k); near(cor(r)[1], 0.197670558019, 'second, x times ' + k);
    r.xCoefficients[0].forEach((v, c) => near(v * k, plain.xCoefficients[0][c], 'x coefficient ' + c + ' in the units given, times ' + k, 1e-7));
  }
});
