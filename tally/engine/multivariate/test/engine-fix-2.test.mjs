// Faults confirmed in R by docs/jobs/engine-review-2026-11-29/verify-out/REPORT.md (rows 3 to 7, 15, 25).
// Reference numbers: R 4.3.3, vegan 2.6.4, pls 2.8.3, car 3.1.2 (REPORT.md "Versions"); the R scripts are in
// verify-out/checks/: permdisp-default-type.R (engine-fix-2-permdisp-data.json), mardia-smallsample-kurtosis.R,
// procrustes-symmetric-translation.R, hclust-default.R, cmdscale-default-k.R, m-pls-cv-0comp.R
// (engine-fix-2-pls-data.json), m-manova-default-type.R (engine-fix-2-manova-data.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createDistanceTests } from '../distance-tests.mjs';
import { createMardia } from '../mardia.mjs';
import { createMultivariate } from '../multivariate.mjs';
import { createOrdination } from '../ordination.mjs';
import { createPls } from '../pls.mjs';

const json = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url)));
const dist = await loadDist();
const mv = createMultivariate({ la, dist });
const near = (got, want, tol, label) => assert.ok(Math.abs(got - want) <= tol, `${label}: got ${got}, R ${want}`);

test('row 3: permdisp default is the spatial median, as vegan betadisper', () => {
  const { D, g } = json('engine-fix-2-permdisp-data.json');
  const r = createDistanceTests({ la, dist }).permdisp(D, g, { permutations: 99 });
  assert.equal(r.type, 'median');
  near(r.F, 2.581665, 5e-6, 'F');
  [0.30958, 0.41748, 0.27065].forEach((v, i) => near(r.meanDistance[i], v, 2e-5, 'mean distance ' + i));
  const c = createDistanceTests({ la, dist }).permdisp(D, g, { permutations: 99, type: 'centroid' });
  near(c.F, 4.086085, 5e-6, 'F centroid');
});

test('row 4: Mardia small-sample kurtosis z of the n - 1 form uses that form\'s exact mean and variance', () => {
  const X = [[1.2, 3.1], [2.3, 1.9], [0.7, 2.2], [3.9, 4.4], [2.2, 0.5], [1.1, 1.7], [4.2, 3.3], [2.8, 2.9], [0.3, 1.1], [3.3, 0.9]];
  const m = createMardia({ la, dist }).mardia(X), k = m.covarianceDivisorNMinus1.kurtosis.smallSample;
  // n = 10, p = 2: exact mean and sd of b2p with the n - 1 covariance are 5.302 and 0.886 (R simulation 5.307, 0.893)
  near(k.mean, 5.3018, 1e-4, 'mean');
  near(Math.sqrt(k.variance), 0.8859, 1e-4, 'sd');
  // the two forms differ by a constant factor, so the standardised statistic is the same
  near(k.z, m.kurtosis.smallSample.z, 1e-12, 'z');
  near(k.p, m.kurtosis.smallSample.p, 1e-12, 'p');
});

test('row 5: symmetric Procrustes translation is zero, as vegan (both sets are centred first)', () => {
  const O = createOrdination({ la, dist });
  const X = [[1, 3], [2, 1], [4, 5], [7, 2], [8, 9]], Y = [[2, 1], [3, 4], [3, 2], [6, 7], [9, 5]];
  const p = O.procrustes(X, Y, { symmetric: true });
  near(p.scale, 0.876670, 1e-6, 'scale'); near(p.ss, 0.231449, 1e-6, 'ss');
  p.translation.forEach((v, j) => near(v, 0, 1e-12, 'translation ' + j));
  O.protest(X, Y, { permutations: 99 }).fit.translation.forEach((v, j) => near(v, 0, 1e-12, 'protest translation ' + j));
});

test('row 6: hclust default method is complete linkage, as R hclust', () => {
  const x = [0, 1, 3, 7, 15], D = x.map(a => x.map(b => Math.abs(a - b)));
  const h = mv.hclust(D);
  assert.equal(h.method, 'complete');
  assert.deepEqual(h.merges.map(m => m.height), [1, 3, 7, 15]);
  assert.deepEqual(mv.hclust(D, 'average').merges.map(m => +m.height.toFixed(3)), [1, 2.5, 5.667, 12.25]);
});

test('row 7: cmdscale default is two dimensions, as R cmdscale', () => {
  const X = [[1, 3, 2], [2, 1, 8], [4, 5, 1], [7, 2, 5], [8, 9, 3], [3, 6, 7]];
  const D = X.map(a => X.map(b => Math.hypot(...a.map((v, j) => v - b[j]))));
  const c = mv.cmdscale(D);
  assert.equal(c.k, 2); assert.equal(c.points[0].length, 2);
  near(c.gof[0], 0.84675, 1e-5, 'GOF 1'); near(c.gof[1], 0.84675, 1e-5, 'GOF 2');
  const c3 = mv.cmdscale(D, { k: 3 });
  near(c3.gof[0], 1, 1e-9, 'GOF k = 3');
  // one positive eigenvalue only: one dimension
  assert.equal(mv.cmdscale([[0, 1, 2], [1, 0, 1], [2, 1, 0]]).k, 1);
});

test('row 15: plsr cross-validated RMSEP at 0 components is sqrt(var(y) n / (n - 1)) for CV and adjCV, as pls', () => {
  const d = json('engine-fix-2-pls-data.json'), pl = createPls({ la });
  const a = pl.plsr(d.X, d.y, { ncomp: 2, validation: 'CV', segments: Object.values(d.segments).map(s => [].concat(s)) });
  const b = pl.plsr(d.X, d.y, { ncomp: 2, validation: 'LOO' });
  for (const [label, r] of [['CV', a], ['LOO', b]]) {
    near(r.RMSEP.CV[0][0], 1.476321, 1e-6, label + ' CV[0]');
    near(r.RMSEP.adjCV[0][0], 1.476321, 1e-6, label + ' adjCV[0]');
  }
});

test('row 25: manova default stays type 2 (car::Manova; NOTES.md) and the result says so; type 1 is R manova()', () => {
  const d = json('engine-fix-2-manova-data.json'), model = { responses: ['y1', 'y2'], terms: ['A', 'B'], factors: { A: true, B: true } };
  const r = mv.manova(model, d);
  assert.equal(r.type, 2);
  assert.match(r.typeConvention, /car::Manova/); assert.match(r.typeConvention, /sequential/);
  near(r.rows[0].wilks.value, 0.837865, 1e-6, 'A Wilks, type 2'); near(r.rows[1].wilks.value, 0.576015, 1e-6, 'B Wilks');
  const s = mv.manova(model, d, { type: 1 });
  assert.match(s.typeConvention, /R manova/);
  near(s.rows[0].wilks.value, 0.715278, 1e-6, 'A Wilks, type 1'); near(s.rows[0].wilks.p, 0.64370, 1e-5, 'A p, type 1');
});
