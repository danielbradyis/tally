// Bayes factors beyond the two-group t test (catalogue 28.1): every case of item 28.1 in
// docs/jobs/batch6/refs-batch6.json (own R and Python quadrature, agreeing with R BayesFactor 0.9.12.4.7 to 1e-6 or
// better; see REFS-NOTES.md) to 1e-8 true relative error, plus rules that always hold, refusals and units.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { anova, regression, correlation, proportion, PRIOR_SCALES, logHyp2F1aa } from '../bayesfactors.mjs';
import { bf10 as tTestBf10 } from '../bfda.mjs';

const refs = JSON.parse(readFileSync(new URL('../../../docs/jobs/batch6/refs-batch6.json', import.meta.url), 'utf8')).cases.filter(c => c.item === '28.1');
const REL = 1e-8;
let compared = 0, worst = 0;
const seenCases = new Set();
const near = (got, want, label, rel = REL) => {
  compared++;
  assert.ok(typeof got === 'number' && Number.isFinite(got), `${label}: got ${got}`);
  const d = Math.abs(got - want) / Math.abs(want);
  if (rel === REL) worst = Math.max(worst, d);
  assert.ok(d <= rel, `${label}: got ${got}, expected ${want}, relative difference ${d}`);
};
const noBadNumbers = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(Number.isFinite(o), `${path} is ${o}`);
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) noBadNumbers(v, path + '.' + k);
};
const run = c => {
  const i = c.inputs;
  if (c.id.startsWith('28.1.anova')) return anova(i.groups, { rscale: i.rscaleFixed });
  if (c.id.startsWith('28.1.lm')) return regression(Array.isArray(i.y) ? i.y : Object.values(i.X)[0].map((_, k) => (k * 7) % 5), i.X, { rscale: i.rscaleCont });
  if (c.id.startsWith('28.1.cor')) return correlation(i.x, i.y, { rscale: i.rscale });
  return proportion(i.successes, i.trials, { p0: i.p0, rscale: i.rscale });
};

for (const c of refs.filter(r => r.expect.bf10 != null)) {
  test('reference: ' + c.id, () => {
    seenCases.add(c.id);
    const r = run(c), e = c.expect;
    assert.equal(r.error, undefined);
    noBadNumbers(r);
    near(r.bf10, e.bf10, 'bf10');
    if (e.logbf10 !== undefined) assert.ok(Math.abs(r.logBf10 - e.logbf10) <= 1e-8 * Math.max(1, Math.abs(e.logbf10)), `logBf10 ${r.logBf10} against ${e.logbf10}`);
    near(r.bf01, 1 / e.bf10, 'bf01');
    // the reference program itself (a Monte Carlo or looser integration): only to its own stated accuracy
    if (e.BayesFactor_bf10 !== undefined) near(r.bf10, e.BayesFactor_bf10, 'BayesFactor package', 1e-6);
    if (e.R2 !== undefined) { if (e.R2 < 1e-20) { compared++; assert.ok(Math.abs(r.R2) < 1e-12, 'R2 is 0'); } else near(r.R2, e.R2, 'R2'); }
    if (e.F !== undefined) { if (e.F < 1e-20) { compared++; assert.ok(Math.abs(r.F) < 1e-12, 'F is 0'); } else near(r.F, e.F, 'F'); }
    if (e.r !== undefined) near(r.r, e.r, 'r');
    if (e.N !== undefined) assert.equal(r.n, e.N);
    if (e.n !== undefined) assert.equal(r.n, e.n);
    if (e.J !== undefined) assert.equal(r.groups, e.J);
    if (e.p !== undefined) assert.equal(r.predictors, e.p);
    if (e.mle !== undefined) near(r.share + 1, e.mle + 1, 'share');
    if (e.kappa !== undefined) near(r.prior.priorScale, e.kappa, 'kappa');
    // the prior scale is named in the result
    assert.ok(r.prior.priorScale > 0 && typeof r.prior.priorScaleName === 'string' && typeof r.conventions.prior === 'string');
  });
}

test('prior scales are named', () => {
  assert.equal(anova([[1, 2, 3], [2, 3, 5]]).prior.priorScaleName, 'medium');
  assert.equal(anova([[1, 2, 3], [2, 3, 5]], { rscale: 'wide' }).prior.priorScale, Math.SQRT1_2);
  assert.equal(anova([[1, 2, 3], [2, 3, 5]], { rscale: 0.3 }).prior.priorScaleName, 'custom');
  assert.equal(run(refs.find(c => c.id === '28.1.anova.4x6.wide')).prior.priorScaleName, 'wide');
  assert.equal(run(refs.find(c => c.id === '28.1.lm.2pred.n30')).prior.priorScaleName, 'medium');
  assert.equal(run(refs.find(c => c.id === '28.1.lm.3pred.n20.wide')).prior.priorScaleName, 'wide');
  assert.equal(run(refs.find(c => c.id === '28.1.cor.n25')).prior.priorScaleName, 'medium');
  assert.equal(run(refs.find(c => c.id === '28.1.prop.7of20.uniform')).prior.priorScaleName, 'ultrawide');
  assert.deepEqual(Object.keys(PRIOR_SCALES), ['anova', 'regression', 'correlation', 'proportion']);
  for (const bad of [0, -1, NaN, 'huge', null, Infinity]) {
    assert.equal(anova([[1, 2, 3], [2, 3, 5]], { rscale: bad }).error, 'prior_scale_must_be_a_positive_number_or_a_known_name');
    assert.equal(regression([1, 2, 4, 3], { a: [1, 2, 3, 4] }, { rscale: bad }).error, 'prior_scale_must_be_a_positive_number_or_a_known_name');
    assert.equal(correlation([1, 2, 3], [2, 4, 7], { rscale: bad }).error, 'prior_scale_must_be_a_positive_number_or_a_known_name');
    assert.equal(proportion(3, 9, { rscale: bad }).error, 'prior_scale_must_be_a_positive_number_or_a_known_name');
  }
});

test('ANOVA with two groups says it is not the t-test factor, and it is not', () => {
  const c = refs.find(r => r.id === '28.1.anova.two'), r = run(c);
  assert.ok(r.warnings.includes('two_groups_this_is_not_the_t_test_bayes_factor'));
  assert.ok(r.conventions.twoGroups.includes('NOT the t-test Bayes factor'));
  const [a, b] = c.inputs.groups, m = v => v.reduce((s, e) => s + e, 0) / v.length, ss = v => v.reduce((s, e) => s + (e - m(v)) ** 2, 0);
  const sp = Math.sqrt((ss(a) + ss(b)) / (a.length + b.length - 2)), t = (m(a) - m(b)) / (sp * Math.sqrt(1 / a.length + 1 / b.length));
  const tBf = tTestBf10(t, a.length, b.length, c.inputs.rscaleFixed);
  near(tBf, c.expect.ttestBF_same_rscale_bf10_for_information_NOT_equal, 't-test factor (existing code)', 1e-6);
  assert.ok(Math.abs(r.bf10 - tBf) > 1, `ANOVA ${r.bf10} against t test ${tBf}`);
  assert.ok(!run(refs.find(x => x.id === '28.1.anova.3x8')).warnings.includes('two_groups_this_is_not_the_t_test_bayes_factor'));
});

test('refusals in the reference file', () => {
  const one = refs.find(r => r.id === '28.1.anova.onegroup'); seenCases.add(one.id);
  assert.equal(one.expect.refused, true);
  assert.deepEqual(run(one), { error: 'needs_at_least_two_groups', groups: 1 });
  const col = refs.find(r => r.id === '28.1.lm.collinear'); seenCases.add(col.id);
  assert.equal(col.expect.refused, true);
  const rc = run(col);
  assert.equal(rc.error, 'predictors_repeat_each_other');
  assert.equal(rc.predictor, 'b'); assert.deepEqual(rc.repeats, ['a']);
  const perfect = refs.find(r => r.id === '28.1.cor.perfect'); seenCases.add(perfect.id);
  assert.equal(perfect.expect.bf10, null);
  assert.deepEqual(run(perfect), { error: 'perfect_correlation_bayes_factor_not_finite', r: 1 });
  const n0 = refs.find(r => r.id === '28.1.prop.n0'); seenCases.add(n0.id);
  assert.equal(n0.expect.refused, true);
  assert.deepEqual(run(n0), { error: 'no_trials' });
});

test('every reference case of item 28.1 was asserted', () => {
  assert.equal(refs.length, 24);
  assert.deepEqual([...seenCases].sort(), refs.map(r => r.id).sort());
  console.log(`bayes factors: ${compared} numbers compared, largest relative difference ${worst.toExponential(2)}`);
});

test('collinear predictors are refused by name, also when the repeat is a mix of two others', () => {
  const a = [1, 4, 2, 8, 5, 7, 3, 9, 6, 2], b = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3], y = [2, 5, 3, 9, 6, 9, 3, 10, 7, 2];
  const mix = a.map((v, i) => 2 * v - 3 * b[i] + 1);
  const r = regression(y, { dose: a, age: b, mix }, {});
  assert.equal(r.error, 'predictors_repeat_each_other'); assert.equal(r.predictor, 'mix');
  assert.equal(regression(y, { dose: a, same: a.slice() }).error, 'predictors_repeat_each_other');
  assert.deepEqual(regression(y, { dose: a, flat: a.map(() => 4) }), { error: 'predictor_has_no_variation', predictor: 'flat' });
  // nearly but not exactly repeated predictors still give a finite answer
  const close = a.map((v, i) => v + (i % 2 ? 1e-3 : -1e-3));
  noBadNumbers(regression(y, { dose: a, close }));
  assert.equal(regression(y, { dose: a, close }).error, undefined);
});

test('rule: ANOVA with unequal groups equals the explicit matrix form with its own integration', () => {
  // Helmert-type orthonormal contrasts Q (J x (J-1)), X* = X Q centred, then
  // integrand |I + g X*'X*|^(-1/2) [1 - y'X*(X*'X* + I/g)^(-1)X*'y / SST]^(-(N-1)/2) p(g), trapezoid in log g.
  const groups = [[4.1, 5.2, 6.3, 5.9, 4.4], [6.8, 7.9, 7.1], [5.5, 6.1, 8.2, 7.4, 6.6, 7.0, 5.8], [9.1, 8.4]];
  const r = 0.5, J = groups.length, y = groups.flat(), N = y.length, gm = y.reduce((s, e) => s + e, 0) / N;
  const Q = Array.from({ length: J }, () => new Array(J - 1).fill(0));
  for (let k = 0; k < J - 1; k++) { const d = Math.sqrt((k + 1) * (k + 2)); for (let j = 0; j <= k; j++) Q[j][k] = 1 / d; Q[k + 1][k] = -(k + 1) / d; }
  const rows = []; groups.forEach((g, j) => g.forEach(() => rows.push(Q[j].slice())));
  const colMean = Q[0].map((_, k) => rows.reduce((s, row) => s + row[k], 0) / N);
  const Xc = rows.map(row => row.map((v, k) => v - colMean[k])), yc = y.map(e => e - gm), sst = yc.reduce((s, e) => s + e * e, 0);
  const XtX = Q[0].map((_, a) => Q[0].map((__, b) => Xc.reduce((s, row) => s + row[a] * row[b], 0)));
  const Xty = Q[0].map((_, a) => Xc.reduce((s, row, i) => s + row[a] * yc[i], 0));
  const solveDet = (A, rhs) => { // Gaussian elimination: determinant and A^-1 rhs
    const n = A.length, M = A.map((row, i) => [...row, rhs[i]]); let det = 1;
    for (let c = 0; c < n; c++) { let p = c; for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i; if (p !== c) { [M[p], M[c]] = [M[c], M[p]]; det = -det; } det *= M[c][c]; for (let i = c + 1; i < n; i++) { const f = M[i][c] / M[c][c]; for (let k = c; k <= n; k++) M[i][k] -= f * M[c][k]; } }
    const x = new Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let k = i + 1; k < n; k++) s -= M[i][k] * x[k]; x[i] = s / M[i][i]; }
    return { det, x };
  };
  const f = u => {
    const g = Math.exp(u);
    const a = solveDet(XtX.map((row, i) => row.map((v, k) => g * v + (i === k ? 1 : 0))), Xty); // I + g X'X
    const quad = g * Xty.reduce((s, v, i) => s + v * a.x[i], 0); // y'X (X'X + I/g)^-1 X'y
    const prior = Math.sqrt(r * r / (2 * Math.PI)) * g ** -1.5 * Math.exp(-r * r / (2 * g));
    return a.det ** -0.5 * (1 - quad / sst) ** (-(N - 1) / 2) * prior * g;
  };
  let s = 0; const h = 0.01; for (let u = -50; u <= 50; u += h) s += f(u) * h;
  const got = anova(groups, { rscale: r });
  assert.ok(!got.warnings.includes('unequal_group_sizes_not_checked_against_another_program'));
  assert.deepEqual(got.groupSizes, [5, 3, 7, 2]);
  assert.ok(Math.abs(got.bf10 / s - 1) < 1e-9, `engine ${got.bf10}, explicit ${s}`);
  // and the unequal-group path agrees with the equal-group formula as the groups become equal: one value left out
  // as missing must give the same answer as never having it
  const withGap = anova([[4.1, 5.2, null, 6.3], [6.8, 7.9, 7.1], [5.5, 6.1, 8.2]]), without = anova([[4.1, 5.2, 6.3], [6.8, 7.9, 7.1], [5.5, 6.1, 8.2]]);
  assert.equal(withGap.bf10, without.bf10); assert.ok(withGap.warnings.includes('missing_values_left_out')); assert.equal(withGap.n, 9);
});

test('rules: unchanged by shift, scale, order and re-mixing of predictors; symmetric where it must be', () => {
  const g = [[11.9, 12.9, 11.5, 13.8], [13.5, 14.6, 16.6, 12.9, 14.1], [13.8, 13.7, 11.1, 13.2]];
  const a = anova(g), b = anova([g[2], g[0], g[1]].map(v => v.map(e => 10 - 3 * e)));
  assert.ok(Math.abs(a.bf10 / b.bf10 - 1) < 1e-10);
  const x1 = [1, 4, 2, 8, 5, 7, 3, 9, 6, 2, 5, 8], x2 = [3, 1, 4, 1, 5, 9, 2, 6, 5, 3, 5, 8], y = [2, 5, 3, 9, 6, 9, 3, 10, 7, 2, 6, 9.5];
  const r1 = regression(y, { x1, x2 }), r2 = regression(y.map(e => 4 + 0.5 * e), { p: x1.map((v, i) => v + x2[i]), q: x1.map((v, i) => 100 * (v - x2[i]) + 7) });
  assert.ok(Math.abs(r1.bf10 / r2.bf10 - 1) < 1e-9);
  assert.ok(Math.abs(r1.R2 - r2.R2) < 1e-12);
  const c1 = correlation(x1, y), c2 = correlation(y, x1), c3 = correlation(x1, y.map(e => -e));
  assert.equal(c1.bf10, c2.bf10); assert.ok(Math.abs(c1.bf10 / c3.bf10 - 1) < 1e-12); assert.ok(Math.abs(c1.r + c3.r) < 1e-15);
  for (const [s, n, p0] of [[3, 11, 0.2], [0, 6, 0.7], [15, 15, 0.4]]) {
    const p = proportion(s, n, { p0 }), q = proportion(n - s, n, { p0: 1 - p0 });
    assert.ok(Math.abs(p.bf10 / q.bf10 - 1) < 1e-11, `mirror ${s}/${n}`);
  }
  // more evidence against the null gives a larger factor
  assert.ok(proportion(18, 20).bf10 > proportion(15, 20).bf10 && proportion(15, 20).bf10 > proportion(10, 20).bf10);
  assert.ok(proportion(10, 20).bf10 < 1);
});

test('rule: the uniform prior on a share has a closed form', () => {
  // integral of Binomial(y; N, p) dp = 1 / (N + 1)
  const choose = (n, k) => { let c = 1; for (let i = 1; i <= k; i++) c = c * (n - k + i) / i; return c; };
  for (const [y, n] of [[0, 1], [1, 1], [3, 9], [30, 41], [0, 25], [200, 400]]) {
    const want = 1 / ((n + 1) * choose(n, y) * 0.5 ** n);
    assert.ok(Math.abs(proportion(y, n, { rscale: 1 }).bf10 / want - 1) < 1e-10, `${y} of ${n}`);
  }
});

test('rule: the correlation factor equals the integral of the likelihood ratio over the prior', () => {
  // h(rho) = (1 - rho^2)^((n-1)/2) 2F1((n-1)/2, (n-1)/2; 1/2; (r rho)^2) (the part of the reduced likelihood that is even
  // in rho; Ly et al. 2016), prior (1 - rho^2)^(1/k - 1) 2^((k-2)/k) / B(1/k, 1/k), Simpson rule on rho.
  const lg = x => { let s = 0; while (x < 12) { s -= Math.log(x); x += 1; } return s + (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + 1 / (12 * x) - 1 / (360 * x ** 3) + 1 / (1260 * x ** 5); };
  for (const [n, r, k] of [[6, 0.5, 1], [20, -0.3, 1 / 3], [12, 0.7, 1 / Math.sqrt(3)]]) {
    const x = Array.from({ length: n }, (_, i) => i), z = x.map((v, i) => Math.sin(1.7 * i) + ((i * 5) % 3));
    // build y with correlation exactly r with x: y = r x' + sqrt(1 - r^2) e', x' and e' standardised and orthogonal
    const std = v => { const m = v.reduce((s, e) => s + e, 0) / n, c = v.map(e => e - m), sd = Math.sqrt(c.reduce((s, e) => s + e * e, 0)); return c.map(e => e / sd); };
    const xs = std(x), zs0 = std(z), pr = xs.reduce((s, e, i) => s + e * zs0[i], 0), es = std(zs0.map((e, i) => e - pr * xs[i]));
    const y = xs.map((e, i) => r * e + Math.sqrt(1 - r * r) * es[i]);
    const got = correlation(x, y, { rscale: k });
    assert.ok(Math.abs(got.r - r) < 1e-12);
    const a = (n - 1) / 2, hyp = w => { let t = 1, s = 1; for (let j = 0; j < 5000; j++) { t *= (a + j) * (a + j) / ((0.5 + j) * (j + 1)) * w; s += t; if (t < 1e-18 * s) break; } return s; };
    const norm = Math.exp(((k - 2) / k) * Math.LN2 - (2 * lg(1 / k) - lg(2 / k)));
    const f = rho => (1 - rho * rho) ** (a + 1 / k - 1) * hyp((r * rho) ** 2) * norm;
    const M = 20000, h = 2 / M; let s = 0;
    for (let i = 0; i <= M; i++) s += f(-1 + i * h) * (i === 0 || i === M ? 1 : i % 2 ? 4 : 2);
    s *= h / 3;
    assert.ok(Math.abs(got.bf10 / s - 1) < 1e-6, `n=${n} r=${r} k=${k}: engine ${got.bf10}, integral ${s}`);
  }
});

test('rule: the two ways of working out the hypergeometric function agree', () => {
  for (const [a, c, z] of [[1, 2.5, 0.3], [5.5, 9, 0.81], [12, 15.5, 0.6], [19.5, 23, 0.97], [1, 4.5, 0.9868], [60, 63.2, 0.5]]) {
    const s = logHyp2F1aa(a, c, z, 'series'), q = logHyp2F1aa(a, c, z, 'integral');
    assert.ok(Math.abs(s - q) <= 1e-10 * Math.max(1, Math.abs(s)), `a=${a} c=${c} z=${z}: series ${s}, integral ${q}`);
  }
  // known value: 2F1(1, 1; 2; z) = -log(1 - z) / z
  assert.ok(Math.abs(logHyp2F1aa(1, 2, 0.75, 'integral') - Math.log(-Math.log(0.25) / 0.75)) < 1e-12);
  assert.ok(Math.abs(logHyp2F1aa(1, 2, 0.75) - Math.log(-Math.log(0.25) / 0.75)) < 1e-13);
});

test('experimental units: repeated units are refused and n counts units', () => {
  // 3 cages of 4 larvae in each of 2 diets: 24 rows, 6 units
  const diets = [[5.1, 5.3, 5.0, 5.2, 6.2, 6.4, 6.1, 6.0, 4.8, 4.7, 4.9, 5.0], [7.1, 7.3, 7.0, 7.2, 6.9, 6.4, 6.6, 6.8, 7.8, 7.7, 7.9, 8.0]];
  const cages = [['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'c', 'c', 'c', 'c'], ['d', 'd', 'd', 'd', 'e', 'e', 'e', 'e', 'f', 'f', 'f', 'f']];
  assert.deepEqual(anova(diets, { units: cages }), { error: 'several_values_per_unit_values_are_not_independent', values: 24, units: 6 });
  const means = diets.map(d => [0, 4, 8].map(s => (d[s] + d[s + 1] + d[s + 2] + d[s + 3]) / 4));
  const ok = anova(means, { units: [['a', 'b', 'c'], ['d', 'e', 'f']] });
  assert.equal(ok.n, 6); assert.equal(ok.df2, 4); assert.ok(!ok.warnings.includes('assumes_each_value_is_a_separate_unit'));
  assert.ok(anova(means).warnings.includes('assumes_each_value_is_a_separate_unit'));
  const x = [1, 2, 3, 4, 5, 6], y = [2.1, 1.9, 3.8, 4.4, 4.9, 6.5], animal = [1, 1, 2, 2, 3, 3];
  assert.deepEqual(correlation(x, y, { unit: animal }), { error: 'several_values_per_unit_values_are_not_independent', values: 6, units: 3 });
  assert.deepEqual(regression(y, { x }, { unit: animal }), { error: 'several_values_per_unit_values_are_not_independent', values: 6, units: 3 });
  assert.equal(correlation(x, y, { unit: [1, 2, 3, 4, 5, 6] }).n, 6);
  assert.equal(regression(y, { x }, { unit: [1, 2, 3] }).error, 'unit_list_must_match_the_values');
  assert.ok(proportion(3, 9).warnings.includes('assumes_each_trial_is_a_separate_unit'));
});

test('bad input and edges: defined answers, never NaN or Infinity', () => {
  assert.equal(anova('x').error, 'groups_must_be_lists_of_numbers');
  assert.equal(anova([[1, 2], [3, 'b']]).error, 'values_must_be_numbers');
  assert.equal(anova([[1, 2, 3], [null, NaN]]).error, 'needs_at_least_two_groups');
  assert.equal(anova([[1], [2]]).error, 'needs_more_values_than_groups');
  assert.equal(anova([[3, 3, 3], [3, 3, 3]]).error, 'all_values_equal_nothing_to_compare');
  assert.equal(anova([[3, 3, 3], [4, 4, 4]]).error, 'no_spread_inside_the_groups_bayes_factor_not_finite');
  const named = anova({ control: [4, 5, 6, 5], drug: [6, 7, 8, 9], empty: [] });
  assert.deepEqual(named.groupNames, ['control', 'drug']); assert.ok(named.warnings.includes('empty_groups_left_out')); noBadNumbers(named);
  const single = anova([[4, 5, 6, 5], [9], [6, 7, 8]]);
  assert.ok(single.warnings.includes('a_group_has_one_value')); noBadNumbers(single);
  const zeros = anova([[0, 0, 1], [0, 0, 0], [1, 0, 0]]); noBadNumbers(zeros); assert.ok(zeros.bf10 < 1);

  assert.equal(regression([1, 2, 3], { a: [1, 2] }).error, 'predictors_must_be_as_long_as_the_outcome');
  assert.equal(regression([1, 2, 3], {}).error, 'needs_at_least_one_predictor');
  assert.equal(regression([1, 2, 3], { a: [1, 2, 4], b: [2, 1, 5] }).error, 'needs_more_rows_than_predictors');
  assert.equal(regression([5, 5, 5, 5], { a: [1, 2, 4, 3] }).error, 'outcome_has_no_variation');
  assert.equal(regression([2, 4, 8, 6], { a: [1, 2, 4, 3] }).error, 'perfect_fit_bayes_factor_not_finite');
  assert.equal(regression([2, 4, 'x', 6], { a: [1, 2, 4, 3] }).error, 'values_must_be_numbers');
  const gap = regression([2, 4.5, null, 6, 9, 1], { a: [1, 2, 4, 3, NaN, 0.5] });
  assert.equal(gap.n, 4); assert.equal(gap.missing, 2); assert.ok(gap.warnings.includes('rows_with_missing_values_left_out')); noBadNumbers(gap);

  assert.equal(correlation([1, 2], [2, 1]).error, 'needs_at_least_three_pairs');
  assert.equal(correlation([1, 2, 3], [2, 1]).error, 'needs_two_lists_of_the_same_length');
  assert.equal(correlation([1, 1, 1], [2, 1, 5]).error, 'a_variable_has_no_variation');
  assert.deepEqual(correlation([1, 2, 3, 4], [8, 6, 4, 2]), { error: 'perfect_correlation_bayes_factor_not_finite', r: -1 });
  const cg = correlation([1, 2, null, 4, 5, 6], [2, 1, 9, '', 4, 7]);
  assert.equal(cg.n, 4); assert.ok(cg.warnings.includes('pairs_with_missing_values_left_out')); noBadNumbers(cg);
  // very strong evidence: the factor itself is too large for a number, the log is given
  const big = Array.from({ length: 3000 }, (_, i) => i), bigY = big.map(i => i + ((i * 7919) % 13) - 6);
  const huge = correlation(big, bigY);
  noBadNumbers(huge); assert.equal(huge.bf10, null); assert.ok(huge.logBf10 > 709); assert.ok(huge.warnings.includes('bayes_factor_too_extreme_to_show_use_the_log'));

  assert.equal(proportion(3.5, 10).error, 'counts_must_be_whole_numbers');
  assert.equal(proportion(-1, 10).error, 'counts_must_be_whole_numbers');
  assert.equal(proportion(11, 10).error, 'more_successes_than_trials');
  for (const p0 of [0, 1, -0.2, NaN, '0.5']) assert.equal(proportion(3, 10, { p0 }).error, 'null_share_must_be_between_0_and_1');
  noBadNumbers(proportion(0, 1)); noBadNumbers(proportion(5000, 10000)); noBadNumbers(proportion(9000, 10000, { p0: 0.01 }));
  assert.ok(proportion(5000, 10000).bf10 < 0.1);
});

// ---- fix round b (REVIEW-b rows 2 and 4): unequal groups against reference answers ----
// docs/jobs/batch6/refs-batch6-fix-b.json: the reference is a 50-digit integral (mpmath); an own double-precision
// integral in R and R BayesFactor 0.9.12.4.7 are stored beside it.
const refsFixB = JSON.parse(readFileSync(new URL('../../../docs/jobs/batch6/refs-batch6-fix-b.json', import.meta.url), 'utf8')).cases;
const seenFixB = new Set();
for (const c of refsFixB) {
  test('reference (unequal groups): ' + c.id, () => {
    seenFixB.add(c.id);
    const e = c.expect, r = anova(c.inputs.groups, { rscale: c.inputs.rscaleFixed });
    assert.equal(r.error, undefined, JSON.stringify(r));
    noBadNumbers(r);
    assert.ok(Math.abs(Math.exp(r.logBf10 - e.logbf10) - 1) <= REL, `logBf10 ${r.logBf10} against ${e.logbf10}: relative difference of the factor ${Math.abs(Math.exp(r.logBf10 - e.logbf10) - 1)}`);
    near(r.bf10, e.bf10, 'bf10'); near(r.bf01, 1 / e.bf10, 'bf01');
    near(r.F, e.F, 'F');
    assert.ok(Math.abs((1 - r.R2) - e.one_minus_R2) <= Math.max(1e-8 * e.one_minus_R2, 4e-16), `1 - R2: ${1 - r.R2} against ${e.one_minus_R2}`);
    assert.equal(r.n, e.N); assert.equal(r.groups, e.J); assert.deepEqual(r.groupSizes, e.group_sizes);
    // the other two tools, each only as far as it agrees with the 50-digit value in the file
    if (e.agree['R_own_ridge_integral_1e-8']) near(r.bf10, e.R_own_ridge_integral_bf10, 'own R integral', 1e-7);
    if (e.agree['BayesFactor_1e-5']) near(r.bf10, e.BayesFactor_bf10, 'BayesFactor package', 1e-5);
  });
}
test('every unequal-group reference case was asserted, the almost separated one among them', () => {
  assert.equal(seenFixB.size, refsFixB.length);
  assert.equal(refsFixB.length, 4);
  const sep = refsFixB.find(c => c.id === '28.1.anova.unbal.nearsep');
  assert.ok(sep.expect.one_minus_R2 < 1e-11 && sep.expect.agree['R_own_ridge_integral_1e-8']);
  assert.equal(refsFixB.filter(c => c.expect.agree['BayesFactor_1e-5']).length, 3);
});

// ---- fix round b (REVIEW-b row 3): very large and very small values ----
test('very large and very small values: the factor does not depend on the unit, no false refusal', () => {
  const g = [[4.1, 5.2, 6.3, 5.5], [6.2, 7.9, 7.1], [9.4, 8.8, 10.1, 9.9, 9.2]];
  const base = anova(g);
  for (const f of [1e300, 1e-200, 1e-300, 1e150, 1e-150]) {
    const r = anova(g.map(a => a.map(e => e * f)));
    assert.equal(r.error, undefined, 'anova at ' + f + ': ' + r.error);
    noBadNumbers(r);
    near(r.logBf10, base.logBf10, 'anova logBf10 at ' + f, 1e-10); near(r.F, base.F, 'F at ' + f, 1e-10); near(r.R2, base.R2, 'R2 at ' + f, 1e-10);
  }
  const eq = anova([[1e300, 2e300, 3e300], [2e300, 3e300, 5e300]]), eq0 = anova([[1, 2, 3], [2, 3, 5]]);
  assert.equal(eq.error, undefined); near(eq.logBf10, eq0.logBf10, 'equal groups at 1e300', 1e-10);
  const top = anova([[1.5e308, 1.6e308, 1.7e308], [-1.5e308, -1.6e308, -1.7e308, -1.4e308]]);
  assert.equal(top.error, undefined, 'near the largest number: ' + top.error); noBadNumbers(top);

  const x1 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], x2 = [2, 1, 4, 3, 7, 5, 6, 10, 8, 9], y = [1.2, 2.9, 2.7, 4.4, 5.9, 5.1, 7.7, 8.2, 9.6, 9.1];
  const rb = regression(y, { x1, x2 });
  for (const [fy, fx] of [[1e200, 1], [1e300, 1e-300], [1e-200, 1e200], [1e-300, 1e300], [1, 1e-200]]) {
    const r = regression(y.map(e => e * fy), { x1: x1.map(e => e * fx), x2 });
    assert.equal(r.error, undefined, `regression at ${fy}, ${fx}: ${r.error}`);
    noBadNumbers(r);
    near(r.logBf10, rb.logBf10, `regression logBf10 at ${fy}, ${fx}`, 1e-10); near(r.R2, rb.R2, 'regression R2', 1e-10);
  }
  // a real perfect fit is still refused, at any scale
  assert.equal(regression(x1.map(e => 3e200 * e), { x1 }).error, 'perfect_fit_bayes_factor_not_finite');

  const cb = correlation(x1, y);
  for (const [fx, fy] of [[1e300, 1e300], [1e-300, 1e-300], [1e200, 1e-200]]) {
    const r = correlation(x1.map(e => e * fx), y.map(e => e * fy));
    assert.equal(r.error, undefined, `correlation at ${fx}, ${fy}: ${r.error}`);
    noBadNumbers(r);
    near(r.logBf10, cb.logBf10, `correlation logBf10 at ${fx}, ${fy}`, 1e-10); near(r.r, cb.r, 'r', 1e-12);
  }
});

// ---- fix round b (REVIEW-b row 11): unit labels are compared as trimmed text ----
test('experimental units: the labels 1, "1" and " 1 " are one unit', () => {
  const refused = r => assert.deepEqual([r.error, r.units], ['several_values_per_unit_values_are_not_independent', 3], JSON.stringify(r));
  refused(anova([[1, 2], [3, 5]], { units: [[1, '1'], [2, 3]] }));
  refused(anova([[1, 2], [3, 5]], { units: [[1, 2], [' 1 ', 3]] }));
  refused(regression([1, 2, 4, 3], { x: [1, 2, 3, 4] }, { unit: [1, '1', 2, 3] }));
  refused(correlation([1, 2, 3, 4], [2, 1, 4, 5], { unit: ['a', 'a ', 'b', 'c'] }));
  const ok = correlation([1, 2, 3, 4], [2, 1, 4, 5], { unit: [1, '2', ' 3', 'four'] });
  assert.equal(ok.error, undefined); assert.equal(ok.units, 4);
  assert.equal(correlation([1, 2, 3, 4], [2, 1, 4, 5], { unit: ['a', ' ', 'b', 'c'] }).error, 'unit_missing_for_a_value');
});
