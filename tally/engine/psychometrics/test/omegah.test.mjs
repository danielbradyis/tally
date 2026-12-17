// Omega hierarchical by Schmid-Leiman (STATS-LIST 15.1) against docs/jobs/partly-b3-psychometrics/refs-omegah.json:
//   (a) the published worked example: Revelle, "Using R and the psych package to find omega" (23 March 2025),
//       pages 4 to 5, psych::omega(Thurstone), printed to two decimals. psych factors by minimum residual, Tally by
//       maximum likelihood, so the tolerance is 0.015 on loadings and uniquenesses and 0.006 on the coefficients
//       (they must round to the printed value or sit next to it);
//   (b) the same analysis done a second way in NumPy and SciPy (make_refs_omegah.py: L-BFGS-B extraction, gradient
//       projection quartimin from 30 random starts, closed-form second-order loadings for three factors,
//       Schmid-Leiman by plain matrix arithmetic). Tolerance 2e-6 absolute: both sides stop iterative searches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createOmegaHierarchical, schmidLeiman } from '../omegah.mjs';
import { noBadNumbers } from './helpers.mjs';
import { THURSTONE } from './exact.mjs';

const dir = new URL('../../../docs/jobs/partly-b3-psychometrics/', import.meta.url);
const refs = JSON.parse(readFileSync(new URL('refs-omegah.json', dir), 'utf8')), data = JSON.parse(readFileSync(new URL('data-omega.json', dir), 'utf8'));
const O = createOmegaHierarchical();
let compared = 0;
const near = (got, want, tol, label) => { compared++; assert.ok(typeof got === 'number' && Number.isFinite(got) && Math.abs(got - want) <= tol, `${label}: got ${got}, expected ${want}`); };

test('the published Thurstone example (Revelle 2025, pages 4 to 5) is reproduced to the printed decimals', () => {
  const pub = refs.published, r = O.fromCorrelation(THURSTONE);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200)); noBadNumbers(r);
  assert.equal(r.factors, 3); assert.equal(r.fit.df, pub.df); assert.deepEqual(r.itemsPerGroupFactor, [3, 3, 3]); assert.deepEqual(r.warnings, []);
  near(r.observed.omegaHierarchicalStandardized, pub.omegaHierarchical, 0.006, 'omega hierarchical (psych divides by the observed variance)');
  near(r.observed.omegaTotalStandardized, pub.omegaTotal, 0.006, 'omega total');
  near(r.omegaHierarchicalStandardized, pub.omegaHierarchical, 0.006, 'omega hierarchical, model variance');
  near(r.omegaTotalStandardized, pub.omegaTotal, 0.006, 'omega total, model variance');
  near(r.omegaHierarchicalStandardized / r.omegaTotalStandardized, pub.omegaHierarchicalAsymptotic, 0.006, 'omega hierarchical asymptotic');
  near(r.explainedCommonVariance, pub.explainedCommonVariance, 0.006, 'explained common variance');
  near(r.fit.objective, pub.fit, 0.006, 'fit');
  let g2 = 0; const f2 = [0, 0, 0];
  for (let i = 0; i < 9; i++) {
    near(r.generalLoadings[i], pub.g[i], 0.015, 'g loading ' + i);
    near(r.groupLoadings[i][pub.groupOf[i]], pub.groupLargest[i], 0.015, 'group loading ' + i);
    near(r.uniquenesses[i], pub.u2[i], 0.015, 'u2 ' + i);
    // every loading the paper leaves blank (below 0.2) is below 0.2 here; Pedigrees on F1* is the one printed cross-loading
    r.groupLoadings[i].forEach((v, k) => { if (k !== pub.groupOf[i] && !(i === 7 && k === 0)) assert.ok(Math.abs(v) < 0.2, `blank loading ${i},${k}: ${v}`); f2[k] += v * v; });
    g2 += r.generalLoadings[i] ** 2;
  }
  near(r.groupLoadings[7][0], pub.pedigreesOnF1, 0.015, 'Pedigrees on F1*');
  near(g2, pub.sumsOfSquares.g, 0.03, 'sum of squares g');
  pub.sumsOfSquares.groups.forEach((v, k) => near(f2[k], v, 0.03, 'sum of squares F' + (k + 1)));
});

const check = (c, r, tol = 2e-6) => {
  assert.equal(r.ok, true, c.id + ' ' + JSON.stringify(r).slice(0, 300)); noBadNumbers(r);
  assert.equal(r.analysis, 'omega_hierarchical'); assert.equal(r.factors, c.factors); assert.equal(r.fit.df, c.df);
  const p = c.general.length, m = c.factors, s = c.standardized;
  near(r.fit.objective, c.objective, tol, c.id + ' objective');
  near(r.omegaHierarchicalStandardized, s.omegaHierarchical, tol, c.id + ' omega_h std'); near(r.omegaTotalStandardized, s.omegaTotal, tol, c.id + ' omega_t std');
  near(r.observed.omegaHierarchicalStandardized, s.observedOmegaHierarchical, tol, c.id + ' observed omega_h std'); near(r.observed.omegaTotalStandardized, s.observedOmegaTotal, tol, c.id + ' observed omega_t std');
  near(r.explainedCommonVariance, c.explainedCommonVariance, tol, c.id + ' ECV');
  for (let i = 0; i < p; i++) {
    near(r.generalLoadings[i], c.general[i], tol, `${c.id} general ${i}`); near(r.uniquenesses[i], c.uniquenesses[i], tol, `${c.id} uniqueness ${i}`);
    assert.equal(r.groupLoadings[i].length, m === 1 ? 0 : m);
    for (let k = 0; k < (m === 1 ? 0 : m); k++) { near(r.groupLoadings[i][k], c.group[i][k], tol, `${c.id} group ${i},${k}`); near(r.firstOrder.loadings[i][k], c.firstOrder[i][k], tol, `${c.id} pattern ${i},${k}`); }
  }
  for (let k = 0; k < m; k++) { near(r.secondOrderLoadings[k], c.secondOrder[k], tol, `${c.id} second-order ${k}`); for (let j = 0; j < m; j++) near(r.firstOrder.factorCorrelations[k][j], c.phi[k][j], tol, `${c.id} phi ${k},${j}`); }
};

test('correlation-matrix cases match the NumPy and SciPy reference (1, 2 and 3 factors on Thurstone)', () => {
  const cs = refs.cases.filter(c => c.matrix === 'THURSTONE');
  assert.equal(cs.length, 3);
  for (const c of cs) check(c, O.fromCorrelation(THURSTONE, { factors: c.factors }));
});

test('raw-data cases match the reference on the items\' own scale and standardised (1, 2, 3 and 4 group factors)', () => {
  const cs = refs.cases.filter(c => c.data);
  assert.equal(cs.length, 6);
  for (const c of cs) {
    const r = O.omegaHierarchical(data[c.data].rows, { factors: c.factors });
    check(c, r); assert.equal(r.n, c.n); assert.equal(r.rowsDropped, 0);
    near(r.omegaHierarchical, c.raw.omegaHierarchical, 2e-6, c.id + ' omega_h raw'); near(r.omegaTotal, c.raw.omegaTotal, 2e-6, c.id + ' omega_t raw');
    near(r.observed.omegaHierarchical, c.raw.observedOmegaHierarchical, 2e-6, c.id + ' observed omega_h raw'); near(r.observed.omegaTotal, c.raw.observedOmegaTotal, 2e-6, c.id + ' observed omega_t raw');
  }
  assert.ok(compared >= 700, 'compared ' + compared);
});

test('Schmid-Leiman by hand: a two-level model written down is taken apart exactly', () => {
  // first-order pattern with simple structure, second-order loadings g: Phi = g g' off the diagonal
  const g = [0.8, 0.6, 0.7], L = [[0.9, 0, 0], [0.7, 0, 0], [0.5, 0.1, 0], [0, 0.8, 0], [0, 0.6, 0], [0, 0.7, 0], [0, 0, 0.9], [0, 0, 0.5], [0, 0.2, 0.6]];
  const Phi = g.map((a, i) => g.map((b, j) => (i === j ? 1 : a * b))), s = schmidLeiman(L, Phi);
  assert.equal(s.error, undefined); assert.deepEqual(s.warnings, []);
  g.forEach((v, k) => near(s.secondOrder[k], v, 1e-8, 'second-order ' + k));
  L.forEach((row, i) => { near(s.general[i], row.reduce((a, v, k) => a + v * g[k], 0), 1e-8, 'general ' + i); row.forEach((v, k) => near(s.group[i][k], v * Math.sqrt(1 - g[k] ** 2), 1e-8, `group ${i},${k}`)); });
  // the communality is kept: general^2 + sum group^2 = diag(L Phi L')
  L.forEach((row, i) => { let h = 0; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) h += row[a] * Phi[a][b] * row[b]; near(s.general[i] ** 2 + s.group[i].reduce((x, v) => x + v * v, 0), h, 1e-8, 'communality ' + i); });
});
