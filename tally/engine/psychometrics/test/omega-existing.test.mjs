// Step 0 of job partly-b3-psychometrics (26 Nov 2026): tests of the code that omega hierarchical (15.1) and the
// omega interval (15.3) are built on, written and run before any new code: the one-factor omega (reliability.mjs),
// the maximum-likelihood extraction (mlfactor.mjs), the oblimin rotation (rotation.mjs) and the bootstrap
// (engine/resampling/bootstrap.mjs with rng.mjs). References here are closed forms: data built to hold a known
// model exactly must give that model back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../../distributions/module/tally_dist.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createRng } from '../../resampling/rng.mjs';
import { createBootstrap } from '../../resampling/bootstrap.mjs';
import { createReliability } from '../reliability.mjs';
import { mlFactor } from '../mlfactor.mjs';
import { oblimin } from '../rotation.mjs';
import { covariance, correlation, eigSym } from '../common.mjs';
import { noBadNumbers } from './helpers.mjs';
import { THURSTONE, exactRows } from './exact.mjs';

const dist = await load(), R = createReliability({ dist });
const near = (got, want, tol, label) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${label}: got ${got}, expected ${want}`);
const sum = a => a.reduce((s, v) => s + v, 0);

test('exactRows gives the covariance matrix asked for', () => {
  const { S, unit } = covariance(exactRows(THURSTONE, 213, 7));
  S.forEach((row, i) => row.forEach((v, j) => near(v * unit * unit, THURSTONE[i][j], 1e-12, `S[${i}][${j}]`)));
});

test('omega gives back a one-factor model that holds exactly', () => {
  const l = [0.9, 1.4, 0.5, 2.0, 1.1, 0.7], u = [0.6, 1.0, 0.9, 2.5, 0.4, 1.3];
  const S = l.map((a, i) => l.map((b, j) => a * b + (i === j ? u[i] : 0)));
  const r = R.omega(exactRows(S, 150, 3));
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200)); noBadNumbers(r);
  near(r.omega, sum(l) ** 2 / (sum(l) ** 2 + sum(u)), 1e-8, 'omega');
  l.forEach((v, i) => { near(r.loadings[i], v, 1e-6, 'loading ' + i); near(r.errorVariances[i], u[i], 1e-6, 'error variance ' + i); });
  const ls = l.map((v, i) => v / Math.sqrt(S[i][i])), us = u.map((v, i) => v / S[i][i]);
  near(r.omegaStandardized, sum(ls) ** 2 / (sum(ls) ** 2 + sum(us)), 1e-8, 'omega standardised');
  near(r.fit.chi2, 0, 1e-6, 'chi-square of an exact model');
});

test('omega: the standardised value does not change when an item is rescaled, the raw value does', () => {
  const l = [0.8, 0.7, 0.6, 0.5, 0.4], S = l.map((a, i) => l.map((b, j) => (i === j ? 1 : a * b)));
  const rows = exactRows(S, 80, 5), a = R.omega(rows), b = R.omega(rows.map(r => r.map((v, j) => (j === 0 ? 10 * v + 3 : v))));
  near(b.omegaStandardized, a.omegaStandardized, 1e-9, 'standardised');
  assert.ok(Math.abs(b.omega - a.omega) > 0.01);
});

test('maximum likelihood with three factors on the Thurstone correlations: converged, proper, diagonal reproduced', () => {
  const f = mlFactor(THURSTONE, 3);
  assert.equal(f.error, undefined); assert.equal(f.converged, true); assert.deepEqual(f.atBound, []);
  f.loadings.forEach((row, i) => near(sum(row.map(v => v * v)) + f.uniquenesses[i], 1, 1e-7, 'diagonal ' + i));
  // the off-diagonal residuals of a three-factor fit of these data are small (Revelle 2025, page 4: RMSR 0.01)
  let worst = 0;
  for (let i = 0; i < 9; i++) for (let j = 0; j < i; j++) worst = Math.max(worst, Math.abs(THURSTONE[i][j] - sum(f.loadings[i].map((v, q) => v * f.loadings[j][q]))));
  assert.ok(worst < 0.05, 'largest residual ' + worst);
});

test('oblimin keeps the reproduced correlations, gives unit factor variances and a positive definite Phi', () => {
  const f = mlFactor(THURSTONE, 3), o = oblimin(f.loadings);
  assert.equal(o.converged, true);
  for (let q = 0; q < 3; q++) near(o.phi[q][q], 1, 1e-10, 'phi diagonal');
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
    let s = 0;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) s += o.loadings[i][a] * o.phi[a][b] * o.loadings[j][b];
    near(s, sum(f.loadings[i].map((v, q) => v * f.loadings[j][q])), 1e-9, `reproduced [${i}][${j}]`);
  }
  // an exact simple structure with correlated factors is found again (columns in any order and sign)
  const P = [[0.8, 0, 0], [0.7, 0, 0], [0.6, 0, 0], [0, 0.8, 0], [0, 0.7, 0], [0, 0.6, 0], [0, 0, 0.8], [0, 0, 0.7], [0, 0, 0.6]];
  const Phi = [[1, 0.5, 0.4], [0.5, 1, 0.3], [0.4, 0.3, 1]];
  const C = P.map((ri, i) => P.map((rj, j) => (i === j ? 1 : sum(ri.map((a, x) => sum(rj.map((b, y) => a * Phi[x][y] * b)))))));
  const g = mlFactor(C, 3), r = oblimin(g.loadings);
  assert.equal(g.converged, true); assert.equal(r.converged, true);
  for (let i = 0; i < 9; i++) { const big = Math.max(...r.loadings[i].map(Math.abs)); near(big, Math.max(...P[i]), 1e-5, 'pattern loading ' + i); near(sum(r.loadings[i].map(Math.abs)), big, 1e-5, 'cross-loadings ' + i); }
  const offs = [r.phi[0][1], r.phi[0][2], r.phi[1][2]].map(Math.abs).sort(), want = [0.3, 0.4, 0.5];
  offs.forEach((v, q) => near(v, want[q], 1e-5, 'factor correlation'));
});

test('bootstrap: the same seed gives the same resamples, BCa and percentile limits of a mean are ordered', async () => {
  const boot = createBootstrap({ dist: await loadDist() });
  const x = exactRows([[1]], 40, 11).map(r => r[0] ** 3), mean = idx => { let s = 0; for (const i of idx) s += x[i]; return s / idx.length; };
  const a = boot.run({ n: 40, statistic: mean, R: 999, seed: 5 }), b = boot.run({ n: 40, statistic: mean, R: 999, seed: 5 }), c = boot.run({ n: 40, statistic: mean, R: 999, seed: 6 });
  assert.deepEqual(Array.from(a.t[0]), Array.from(b.t[0])); assert.notDeepEqual(Array.from(a.t[0]), Array.from(c.t[0]));
  // the first resample is n draws of below(n) from the seeded generator
  const rng = createRng(5), first = Array.from({ length: 40 }, () => rng.below(40));
  near(a.t[0][0], mean(first), 1e-15, 'first resample');
  const ci = boot.intervals(a, { types: ['percentile', 'bca'] })[0];
  assert.ok(ci.percentile.lower < ci.estimate && ci.estimate < ci.percentile.upper);
  assert.ok(ci.bca.lower < ci.estimate && ci.estimate < ci.bca.upper && Number.isFinite(ci.bca.acceleration));
  assert.equal(correlation([[1, 0], [0, 0]]), null);
});

// Found 26 Nov 2026 (job partly-b3-psychometrics, REVIEW.md finding 1) while checking the bootstrap of omega: on a
// resample of the right-or-wrong items (data-e.json 'binary', 50 respondents, seed 11, resample 39) the three starts of
// mlFactor agree on a discrepancy of 0.80966 and so no further start is made, but the uniquenesses below, with item 5
// on its floor of 0.005, give 0.80629. R's factanal, with its one start, stops at the same higher value. The lower
// answer is an improper solution (an error variance on its floor). Marked todo: mlfactor.mjs is not this job's to
// change; the test stands so that a change to the search is measured against it.
test('maximum likelihood, one factor: the lowest discrepancy is found when it lies on the bound', { todo: 'mlFactor stops at a local minimum (0.80966 against 0.80629); REVIEW.md finding 1 of job partly-b3-psychometrics' }, () => {
  const C = [[1, 0.018377261547332, 0.322712468098258, 0.094396562640652, 0.223946367873852, 0.18775622181934, 0.063829787234043, 0.104762616693593], [0.018377261547332, 1, -0.062940580669098, -0.104828483672192, -0.211013984535999, 0.112272178284768, -0.018377261547332, 0.183892428122457], [0.322712468098258, -0.062940580669098, 1, 0.402475903612317, -0.053125370863983, 0.081264475083619, 0.197791512705384, 0.1041686658601], [0.094396562640652, -0.104828483672192, 0.402475903612317, 1, -0.03548460946886, 0.1132797262536, 0.074168727789084, 0.157430175924143], [0.223946367873852, -0.211013984535999, -0.053125370863983, -0.03548460946886, 1, 0.521695555726501, -0.054290028575479, 0.494749393297522], [0.18775622181934, 0.112272178284768, 0.081264475083619, 0.1132797262536, 0.521695555726501, 1, -0.007221393146898, 0.399156067190745], [0.063829787234043, -0.018377261547332, 0.197791512705384, 0.074168727789084, -0.054290028575479, -0.007221393146898, 1, 0.233181308124448], [0.104762616693593, 0.183892428122457, 0.1041686658601, 0.157430175924143, 0.494749393297522, 0.399156067190745, 0.233181308124448, 1]];
  const psi = [0.949580582163, 0.956041309153, 0.997287773616, 0.998816557168, 0.005, 0.726211654182, 0.997144853825, 0.753947711941];
  const root = psi.map(Math.sqrt), e = eigSym(C.map((row, i) => row.map((v, j) => v / (root[i] * root[j])))).values;
  const at = sum(e.slice(1).map(v => v - Math.log(v) - 1)), f = mlFactor(C, 1);
  near(at, 0.8062913995549, 1e-9, 'discrepancy at the stored uniquenesses');
  assert.equal(f.converged, true);
  assert.ok(f.objective <= at + 1e-9, `mlFactor stops at ${f.objective}; ${at} is lower`);
});
