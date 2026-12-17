// Catalogue 26.5 b (26 Nov 2026): correlated outcomes, ../generatecorrelated.mjs.
// Reference: NumPy 2.5.3 and SciPy 1.18.1 (tally/docs/jobs/generators/refs-correlated.json, made by refs_correlated.py):
// the bivariate normal CDF by scipy.integrate.quad of a different formula, the Emrich-Piedmonte normal correlation by
// scipy.optimize.brentq, and Tally's own seeded values analysed with NumPy and SciPy and set beside NumPy's own draws.
// Tolerances. (1) Bivariate normal CDF 1e-12 absolute, normal correlation 1e-9 (quad holds about 1e-14; found gaps
//   3e-16 and 4e-15). (2) The same statistic here and in NumPy or SciPy on the same values: 1e-9 relative (1e-7 for
//   covariances and KS, sums in another order). (3) A statistic against the value the model states: 4 standard errors
//   (mean sd/sqrt(n); covariance sqrt((s_ii s_jj + s_ij^2)/(n - 1)); proportion sqrt(p(1 - p)/n)); seeds are fixed, so a
//   check passes or fails the same way on every run; with n of 30,000 to 100,000 an SE is under 1% of an sd.
//   (4) Kolmogorov-Smirnov: SciPy's p above 0.001 (31 tests: 3 in 100 that an honest generator fails one; none did).
// No check depends on time. Run: node --test tally/engine/resampling/test/generatecorrelated.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from '../generatecorrelated.mjs';
import { load as loadGenerate } from '../generate.mjs';
import { load as loadDist } from '../../distributions/module/tally_dist.mjs';

const C = await load(), dist = await loadDist();
const REF = JSON.parse(await readFile(new URL('../../../docs/jobs/generators/refs-correlated.json', import.meta.url), 'utf8'));
const close = (a, b, m, tol = 1e-9) => { assert.equal(typeof a, 'number', m); assert.ok(Math.abs(a - b) <= tol * Math.abs(b) + 1e-12, `${m}: ${a} vs ${b}`); };
const within = (a, expected, se, m, k = 4) => assert.ok(Math.abs(a - expected) <= k * se, `${m}: ${a} vs ${expected}, ${((a - expected) / se).toFixed(2)} SE`);
const ksD = (x, cdf) => { const s = x.slice().sort((a, b) => a - b), n = s.length; let D = 0; s.forEach((v, i) => { const F = cdf(v); D = Math.max(D, (i + 1) / n - F, F - i / n); }); return D; };
const P_MIN = 0.001;
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const cov = (a, b) => { const ma = mean(a), mb = mean(b); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb); return s / (a.length - 1); };
const inverse = M => { const n = M.length, A = M.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]); for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; const d = A[c][c]; for (let j = 0; j < 2 * n; j++) A[c][j] /= d; for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; } } return A.map(r => r.slice(n)); };

test('bivariate normal CDF matches SciPy (quad of another formula) on 270 points, r from -0.999 to 0.9999', () => {
  assert.equal(REF.phi2.length, 270);
  for (const g of REF.phi2) { const v = C.binormalCdf(g.h, g.k, g.r); assert.ok(Math.abs(v - g.cdf) <= 1e-12, `Phi2(${g.h}, ${g.k}; ${g.r}) ${v} vs ${g.cdf}`); assert.ok(Math.abs(g.scipyMvn - g.cdf) <= 1e-7); }
  close(C.binormalCdf(0.3, -0.4, 1), dist.norm_cdf(-0.4), 'r = 1'); close(C.binormalCdf(0.3, 0.4, -1), dist.norm_cdf(0.3) + dist.norm_cdf(0.4) - 1, 'r = -1');
  close(C.binormalCdf(0, 0, 0.5), 1 / 4 + Math.asin(0.5) / (2 * Math.PI), 'Sheppard'); assert.equal(C.binormalCdf(0, 0, 1.5), null); assert.equal(C.binormalCdf(NaN, 0, 0), null);
});

test('Emrich-Piedmonte normal correlation matches SciPy brentq; the possible range is stated and enforced', () => {
  for (const q of REF.pairs) {
    const r = C.latentCorrelation(q.p1, q.p2, q.r);
    assert.equal(r.ok, true, JSON.stringify(q)); assert.ok(Math.abs(r.latent - q.latent) <= 1e-9, `latent ${r.latent} vs ${q.latent}`);
    close(r.joint, q.bothOne, 'P(both 1)'); close(r.possible[0], q.possible[0], 'lower'); close(r.possible[1], q.possible[1], 'upper');
    close(C.binormalCdf(dist.norm_quantile(q.p1), dist.norm_quantile(q.p2), r.latent), q.bothOne, 'round trip', 1e-12);
  }
  close(C.latentCorrelation(0.5, 0.5, 0.5).latent, Math.sin(Math.PI * 0.5 / 2), 'p 0.5: latent = sin(pi r / 2)');   // Sheppard's formula turned round
  const out = C.latentCorrelation(0.1, 0.9, 0.5);   // P(both 1) would be 0.135, above min(p1, p2) = 0.1
  assert.equal(out.ok, false); assert.equal(out.reason, 'correlation_outside_possible_range'); close(out.detail.possible[1], 1 / 9, 'largest possible'); close(out.detail.possible[0], -1, 'smallest possible');
  assert.equal(C.latentCorrelation(0.1, 0.9, 1 / 9).ok, false); assert.equal(C.latentCorrelation(0, 0.5, 0.1).reason, 'bad_parameters'); assert.equal(C.latentCorrelation(0.5, 0.5, 2).reason, 'bad_parameters');
});

for (const ref of REF.normal) {
  test(`multivariate normal, ${ref.name}: means, covariance, Kolmogorov-Smirnov; NumPy and SciPy agree`, () => {
    const input = ref.input, r = C.generateCorrelated(input);
    assert.equal(r.ok, true, r.reason);
    const names = input.variables.map(v => v.name), p = names.length, n = input.n, X = names.map(k => r.columns[k]), S = ref.expectedCovariance;
    assert.deepEqual(Object.keys(r.columns), names); X.forEach(col => assert.equal(col.length, n));
    r.cholesky.forEach((row, i) => row.forEach((v, j) => assert.ok(Math.abs(v - ref.cholesky[i][j]) <= 1e-12, 'Cholesky factor against NumPy')));
    r.expected.covariance.forEach((row, i) => row.forEach((v, j) => close(v, S[i][j], 'stated covariance')));
    const Z = X.map((col, j) => col.map(v => (v - input.variables[j].mean) / input.variables[j].sd));
    for (let j = 0; j < p; j++) {
      const m = mean(X[j]); close(m, ref.means[j], 'mean'); within(m, input.variables[j].mean, input.variables[j].sd / Math.sqrt(n), 'mean of ' + names[j]);
      for (let i = 0; i <= j; i++) { const s = cov(X[i], X[j]); close(s, ref.covariance[i][j], 'covariance', 1e-7); within(s, S[i][j], Math.sqrt((S[i][i] * S[j][j] + S[i][j] ** 2) / (n - 1)), `covariance ${names[i]} ${names[j]}`); }
      close(ksD(Z[j], v => dist.norm_cdf(v)), ref.ksVariables[j].D, 'KS D', 1e-7); assert.ok(ref.ksVariables[j].p > P_MIN); assert.ok(ref.ks2NumPy[j].p > P_MIN);
    }
    const weighted = Z[0].map((_, i) => ref.weights.reduce((s, w, j) => s + w * Z[j][i], 0));
    close(ksD(weighted, v => dist.norm_cdf(v / ref.weightedSd)), ref.ksWeighted.D, 'KS D of the weighted sum', 1e-7); assert.ok(ref.ksWeighted.p > P_MIN); assert.ok(ref.ks2NumPyWeighted.p > P_MIN);
    // squared Mahalanobis distance of every row is chi-square with p degrees of freedom: a test of the joint shape
    const Si = inverse(S), d2 = new Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) s += (X[a][i] - input.variables[a].mean) * Si[a][b] * (X[b][i] - input.variables[b].mean); d2[i] = s; }
    close(mean(d2), ref.mahalanobisMean, 'mean squared distance', 1e-7); within(mean(d2), p, Math.sqrt(2 * p / n), 'mean squared distance');
    close(ksD(d2, v => dist.chi2_cdf(v, p)), ref.ksMahalanobis.D, 'KS D of the squared distance', 1e-7); assert.ok(ref.ksMahalanobis.p > P_MIN);
  });
}

for (const ref of REF.binary) {
  test(`correlated yes/no, ${ref.name}: proportions and correlations; NumPy and SciPy agree`, () => {
    const input = ref.input, r = C.generateCorrelatedBinary(input);
    assert.equal(r.ok, true, r.reason);
    const names = input.variables.map(v => v.name), p = names.length, n = input.n, Y = names.map(k => r.columns[k]);
    Y.forEach(col => assert.ok(col.every(v => v === 0 || v === 1)));
    r.thresholds.forEach((v, j) => close(v, ref.thresholds[j], 'threshold'));
    for (let j = 0; j < p; j++) {
      const pj = input.variables[j].p, prop = mean(Y[j]);
      close(prop, ref.proportions[j], 'proportion'); within(prop, pj, Math.sqrt(pj * (1 - pj) / n), 'proportion of ' + names[j]);
      within(ref.numpyProportions[j], pj, Math.sqrt(pj * (1 - pj) / n), 'NumPy proportion');
      for (let i = 0; i < j; i++) {
        assert.ok(Math.abs(r.latentCorrelation[i][j] - ref.latent[i][j]) <= 1e-9, 'latent correlation'); close(r.expected.bothOne[i][j], ref.bothOneExpected[i][j], 'stated P(both 1)');
        let both = 0; for (let k = 0; k < n; k++) both += Y[i][k] * Y[j][k];
        const e = ref.bothOneExpected[i][j], se = Math.sqrt(e * (1 - e) / n), pi = input.variables[i].p;
        close(both / n, ref.bothOne[i][j], 'P(both 1)'); within(both / n, e, se, `P(both 1) ${names[i]} ${names[j]}`); within(ref.numpyBothOne[i][j], e, se, 'NumPy P(both 1)');
        const phi = cov(Y[i], Y[j]) / Math.sqrt(cov(Y[i], Y[i]) * cov(Y[j], Y[j]));
        close(phi, ref.correlation[i][j], 'correlation', 1e-7);
        // SE of the correlation from the SE of P(both 1), the proportions taken as known: an upper bound near enough, so 5 of them
        within(phi, input.correlation[i][j], se / Math.sqrt(pi * (1 - pi) * pj * (1 - pj)), `correlation ${names[i]} ${names[j]}`, 5);
        within(phi, ref.numpyCorrelation[i][j], Math.SQRT2 * se / Math.sqrt(pi * (1 - pi) * pj * (1 - pj)), 'correlation against NumPy draws', 5);
      }
    }
  });
}

test('reproducible; a variable added at the end leaves the earlier ones alone; the first variable is the normal of generate.mjs', async () => {
  const base = { variables: [{ name: 'a', mean: 1, sd: 2 }, { name: 'b', mean: 0, sd: 1 }], correlation: [[1, 0.5], [0.5, 1]], n: 20, seed: 4 };
  const r = C.generateCorrelated(base);
  assert.deepEqual(C.generateCorrelated(structuredClone(base)), r);
  assert.notDeepEqual(C.generateCorrelated({ ...base, seed: 5 }).columns.a, r.columns.a);
  const more = C.generateCorrelated({ ...base, variables: [...base.variables, { name: 'c', mean: 0, sd: 1 }], correlation: [[1, 0.5, 0.2], [0.5, 1, 0.3], [0.2, 0.3, 1]] });
  assert.deepEqual(more.columns.a, r.columns.a); assert.deepEqual(more.columns.b, r.columns.b);
  assert.deepEqual(C.generateCorrelated({ ...base, n: 30 }).columns.b.slice(0, 20), r.columns.b);
  const G = await loadGenerate();
  assert.deepEqual(r.columns.a, G.generate({ dist: 'normal', parameters: { mean: 1, sd: 2 }, n: 20, seed: 4, stream: 1000 }).values);
  const z1 = G.generate({ dist: 'normal', parameters: { mean: 0, sd: 1 }, n: 20, seed: 4, stream: 1000 }).values, z2 = G.generate({ dist: 'normal', parameters: { mean: 0, sd: 1 }, n: 20, seed: 4, stream: 1001 }).values;
  r.columns.b.forEach((v, i) => close(v, 0.5 * z1[i] + Math.sqrt(0.75) * z2[i], 'b ' + i, 1e-12));
  assert.equal(r.unit, 'one_row_per_experimental_unit'); assert.equal(r.n, 20);
  const bin = { variables: [{ name: 'a', p: 0.3 }, { name: 'b', p: 0.6 }], correlation: [[1, 0.2], [0.2, 1]], n: 50, seed: 4 };
  assert.deepEqual(C.generateCorrelatedBinary(structuredClone(bin)), C.generateCorrelatedBinary(bin));
});

test('refusals: bad input is refused with a reason, never thrown, never repaired', () => {
  const v = [{ name: 'a', mean: 0, sd: 1 }, { name: 'b', mean: 0, sd: 1 }], R = [[1, 0.5], [0.5, 1]], three = [...v, { name: 'c', mean: 0, sd: 1 }];
  const cases = [[null, 'input_missing'], [{ variables: [v[0]], correlation: [[1]], n: 5, seed: 1 }, 'variables_missing'], [{ variables: [v[0], { name: 'a', mean: 0, sd: 1 }], correlation: R, n: 5, seed: 1 }, 'variable_named_twice'],
    [{ variables: [v[0], { name: null, mean: 0, sd: 1 }], correlation: R, n: 5, seed: 1 }, 'variable_without_name'], [{ variables: [v[0], { name: 'b', mean: 0, sd: 0 }], correlation: R, n: 5, seed: 1 }, 'bad_parameters'],
    [{ variables: [v[0], { name: 'b', mean: Infinity, sd: 1 }], correlation: R, n: 5, seed: 1 }, 'bad_parameters'], [{ variables: v, correlation: [[1, 0.5]], n: 5, seed: 1 }, 'correlation_matrix_wrong_size'],
    [{ variables: v, correlation: [[1, 0.5], [0.4, 1]], n: 5, seed: 1 }, 'correlation_matrix_not_symmetric'], [{ variables: v, correlation: [[1, 0.5], [0.5, 0.9]], n: 5, seed: 1 }, 'correlation_diagonal_not_1'],
    [{ variables: v, correlation: [[1, 1.5], [1.5, 1]], n: 5, seed: 1 }, 'bad_correlation'], [{ variables: v, correlation: [[1, 'x'], ['x', 1]], n: 5, seed: 1 }, 'bad_correlation'],
    [{ variables: v, correlation: [[1, 1], [1, 1]], n: 5, seed: 1 }, 'correlation_not_positive_definite'],
    [{ variables: three, correlation: [[1, 0.9, -0.9], [0.9, 1, 0.9], [-0.9, 0.9, 1]], n: 5, seed: 1 }, 'correlation_not_positive_definite'],   // every pair allowed, the three together impossible
    [{ variables: v, correlation: R, n: 0, seed: 1 }, 'bad_n'], [{ variables: v, correlation: R, n: 500001, seed: 1 }, 'bad_n'], [{ variables: v, correlation: R, n: 5 }, 'bad_seed'],
    [{ variables: Array.from({ length: 51 }, (_, i) => ({ name: i, mean: 0, sd: 1 })), correlation: [], n: 5, seed: 1 }, 'too_many_variables'],
    [{ variables: [{ name: 'a', mean: 1e308, sd: 1e308 }, v[1]], correlation: R, n: 50, seed: 1 }, 'value_out_of_range']];
  for (const [input, reason] of cases) { const r = C.generateCorrelated(input); assert.equal(r.ok, false); assert.equal(r.reason, reason, JSON.stringify(input).slice(0, 80)); assert.equal(r.analysis, 'generate_correlated'); }
  const b = [{ name: 'a', p: 0.1 }, { name: 'b', p: 0.9 }];
  const out = C.generateCorrelatedBinary({ variables: b, correlation: R, n: 5, seed: 1 });
  assert.equal(out.reason, 'correlation_outside_possible_range'); assert.deepEqual(out.detail.variables, ['a', 'b']); close(out.detail.possible[1], 1 / 9, 'possible');
  assert.equal(C.generateCorrelatedBinary({ variables: [{ name: 'a', p: 0 }, b[1]], correlation: R, n: 5, seed: 1 }).reason, 'bad_parameters');
  assert.equal(C.generateCorrelatedBinary({ variables: [{ name: 'a', p: 0.5 }, { name: 'b', p: 0.5 }, { name: 'c', p: 0.5 }], correlation: [[1, 0.8, -0.8], [0.8, 1, 0.8], [-0.8, 0.8, 1]], n: 5, seed: 1 }).reason, 'latent_correlation_not_positive_definite');
  const thrower = { get variables() { throw new Error('x'); } };
  assert.equal(C.generateCorrelated(thrower).reason, 'bad_input'); assert.equal(C.generateCorrelatedBinary(thrower).reason, 'bad_input');
});
