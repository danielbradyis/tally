// Exploratory factor analysis (catalogue 15.4) against docs/jobs/partly-finish/e/refs-15.4.json (R 4.3.3:
// stats::factanal, psych 2.4.1 fa(fm = "pa") iterated to convergence, stats::varimax and promax, GPArotation oblimin,
// psych KMO and cortest.bartlett, base R eigen and 20,000 simulations for parallel analysis).
// Tolerances: closed-form values (eigenvalues, KMO, Bartlett) 1e-9 relative; fitted values (extraction, varimax,
// promax) 1e-6, since both sides stop an iterative search; oblimin 2e-6 absolute (GPArotation stopped at a gradient
// of 1e-8); promax against stats::promax 1e-3 absolute (its inner varimax stops at 1e-5); parallel-analysis
// percentiles 0.02 absolute against 20,000 R simulations (two random streams: Monte Carlo error, about 0.005 here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createRng } from '../../resampling/rng.mjs';
import { createFactorAnalysis } from '../efa.mjs';
import { readJson, data, comparer, noBadNumbers, refused } from './helpers.mjs';

const refs = readJson('refs-15.4.json'), more = readJson('data-efa.json');
const dist = await load();
const F = createFactorAnalysis({ dist, createRng });
const A = 'factor_analysis';
const exact = comparer(1e-9), fitted = comparer(1e-6, 1e-7);
const input = c => { const d = data[c.data] ?? more[c.data]; return { rows: d.rows, options: d.reverse ? { reverse: d.reverse, scaleMin: d.scaleMin, scaleMax: d.scaleMax } : {} }; };
const matrix = M => M.map(row => [].concat(row)); // one-factor rows are written as plain numbers
const close = (got, want, abs, label) => { assert.equal(got.length, want.length, label); got.forEach((row, i) => row.forEach((v, j) => { assert.ok(Number.isFinite(v), label); assert.ok(Math.abs(v - want[i][j]) <= abs, `${label} [${i}][${j}]: got ${v}, expected ${want[i][j]}`); })); };

test('eigenvalues, KMO and Bartlett sphericity match R', () => {
  for (const c of refs.cases) {
    const { rows, options } = input(c), r = F.adequacy(rows, options);
    assert.equal(r.ok, true); noBadNumbers(r); assert.equal(r.n, c.n); assert.equal(r.p, c.p);
    exact.near(r.kmo.overall, c.kmo.overall, c.id + ' KMO'); c.kmo.items.forEach((v, j) => exact.near(r.kmo.items[j], v, `${c.id} KMO item ${j}`));
    exact.near(r.bartlett.chi2, c.bartlett.chi2, c.id + ' Bartlett'); assert.equal(r.bartlett.df, c.bartlett.df);
    if (c.bartlett.p > 1e-290) exact.near(r.bartlett.p, c.bartlett.p, c.id + ' Bartlett p'); else assert.ok(r.bartlett.p < 1e-280);
    const one = F.analyse(rows, { ...options, nFactors: 1 });
    c.eigenvalues.forEach((v, j) => exact.near(one.eigenvalues[j], v, `${c.id} eigenvalue ${j}`));
  }
});

test('maximum-likelihood extraction and its fit match factanal', () => {
  for (const c of refs.cases) for (const s of c.solutions) {
    const { rows, options } = input(c), tag = `${c.id} m=${s.m} `;
    const r = F.analyse(rows, { ...options, nFactors: s.m, rotation: 'none' });
    assert.equal(r.ok, true, tag + JSON.stringify(r).slice(0, 200)); noBadNumbers(r);
    assert.equal(r.nFactors, s.m); assert.equal(r.nFactorsFrom, 'given'); assert.equal(r.extraction, 'maximum-likelihood'); assert.equal(r.fit.df, s.ml.df);
    fitted.near(r.fit.objective, s.ml.objective, tag + 'objective');
    if (s.ml.df > 0) { fitted.near(r.fit.chi2, s.ml.chi2, tag + 'chi2'); fitted.near(r.fit.p, s.ml.p, tag + 'p'); }
    s.ml.uniquenesses.forEach((v, j) => fitted.near(r.uniquenesses[j], v, `${tag}uniqueness ${j}`));
    close(r.loadings, matrix(s.ml.loadings), 2e-6, tag + 'loadings');
    assert.equal(r.warnings.includes('uniqueness_at_lower_bound'), Math.min(...s.ml.uniquenesses) <= 0.005 + 1e-9, tag + 'bound warning');
  }
});

test('principal-axis extraction matches psych, and a Heywood case is refused', () => {
  let settled = 0, heywood = 0;
  for (const c of refs.cases) for (const s of c.solutions) {
    const { rows, options } = input(c), tag = `${c.id} m=${s.m} principal axis `;
    const r = F.analyse(rows, { ...options, nFactors: s.m, rotation: 'none', extraction: 'principal-axis' });
    if (!s.paf.settled) { heywood++; refused(r, A, 'heywood_case_principal_axis'); continue; }
    settled++; assert.equal(r.ok, true, tag + JSON.stringify(r).slice(0, 200)); noBadNumbers(r); assert.equal(r.fit, null);
    s.paf.communalities.forEach((v, j) => fitted.near(r.communalities[j], v, `${tag}communality ${j}`));
    close(r.loadings, matrix(s.paf.loadings), 2e-6, tag + 'loadings');
    if (s.pafOblimin) { const o = F.analyse(rows, { ...options, nFactors: s.m, extraction: 'principal-axis' }); close(o.loadings, matrix(s.pafOblimin.loadings), 5e-6, tag + 'oblimin'); close(o.factorCorrelations, matrix(s.pafOblimin.phi), 5e-6, tag + 'oblimin phi'); }
  }
  assert.ok(settled >= 6 && heywood >= 1, `${settled} settled, ${heywood} Heywood`);
});

test('rotations match stats::varimax, GPArotation oblimin and promax', () => {
  let n = 0;
  for (const c of refs.cases) for (const s of c.solutions) {
    if (s.m < 2) continue;
    const { rows, options } = input(c), tag = `${c.id} m=${s.m} `, run = o => { const r = F.analyse(rows, { ...options, nFactors: s.m, ...o }); assert.equal(r.ok, true, tag + JSON.stringify(o) + JSON.stringify(r).slice(0, 200)); noBadNumbers(r); return r; };
    const v = run({ rotation: 'varimax' }); close(v.loadings, matrix(s.varimax.loadings), 2e-6, tag + 'varimax'); assert.equal(v.factorCorrelations, null); assert.equal(v.structure, null); assert.equal(v.normalize, true);
    close(run({ rotation: 'varimax', normalize: false }).loadings, matrix(s.varimaxRaw.loadings), 2e-6, tag + 'varimax without Kaiser');
    assert.equal(s.oblimin.converged, true);
    const o = run({}); assert.equal(o.rotation, 'oblimin'); assert.equal(o.normalize, false);
    close(o.loadings, matrix(s.oblimin.loadings), 2e-6, tag + 'oblimin'); close(o.factorCorrelations, matrix(s.oblimin.phi), 2e-6, tag + 'oblimin phi');
    const ok = run({ normalize: true }); close(ok.loadings, matrix(s.obliminKaiser.loadings), 2e-6, tag + 'oblimin Kaiser'); close(ok.factorCorrelations, matrix(s.obliminKaiser.phi), 2e-6, tag + 'oblimin Kaiser phi');
    const pm = run({ rotation: 'promax' }); close(pm.loadings, matrix(s.promax.loadings), 2e-6, tag + 'promax'); close(pm.factorCorrelations, matrix(s.promax.phi), 2e-6, tag + 'promax phi');
    close(pm.loadings, matrix(s.promaxStats.loadings), 1e-3, tag + 'promax against stats::promax'); close(pm.factorCorrelations, matrix(s.promaxStats.phi), 1e-3, tag + 'promax phi against stats::promax');
    n++;
  }
  assert.equal(n, 6);
});

test('parallel analysis: observed eigenvalues exact, percentiles and means within Monte Carlo error of R, same number of factors', () => {
  for (const c of refs.cases) for (const method of ['normal', 'permutation']) {
    const { rows, options } = input(c), e = c.parallel[method];
    const r = F.parallel(rows, { ...options, method, simulations: 2000, seed: 7 });
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200)); noBadNumbers(r); assert.equal(r.analysis, 'parallel_analysis'); assert.equal(r.method, method); assert.equal(r.simulations, 2000); assert.equal(r.seed, 7);
    c.eigenvalues.forEach((v, j) => exact.near(r.eigenvalues[j], v, `${c.id} eigenvalue ${j}`));
    e.q95.forEach((v, j) => assert.ok(Math.abs(r.thresholds[j] - v) < 0.02, `${c.id} ${method} percentile ${j}: got ${r.thresholds[j]}, R ${v}`));
    e.mean.forEach((v, j) => assert.ok(Math.abs(r.means[j] - v) < 0.01, `${c.id} ${method} mean ${j}: got ${r.means[j]}, R ${v}`));
    assert.equal(r.nFactors, e.nFactors, `${c.id} ${method}`);
    // the simulated eigenvalues of a correlation matrix always add up to the number of items
    assert.ok(Math.abs(r.means.reduce((s, v) => s + v, 0) - c.p) < 1e-9);
  }
});

test('with no number of factors given, parallel analysis chooses it', () => {
  const two = F.analyse(more.two.rows), three = F.analyse(more.three.rows, { parallel: { seed: 3, simulations: 500 } });
  assert.equal(two.ok, true); assert.equal(two.nFactors, 2); assert.equal(two.nFactorsFrom, 'parallel_analysis'); assert.equal(two.parallel.nFactors, 2); assert.equal(two.parallel.simulations, 1000);
  assert.equal(three.nFactors, 3); assert.equal(three.parallel.seed, 3); noBadNumbers(two); noBadNumbers(three);
  // the same seed gives the same answer; another seed the same number of factors
  assert.deepEqual(F.parallel(more.two.rows, { seed: 5, simulations: 300 }).thresholds, F.parallel(more.two.rows, { seed: 5, simulations: 300 }).thresholds);
  assert.equal(F.parallel(more.two.rows, { seed: 99, simulations: 300 }).nFactors, 2);
  // items that share nothing: no factor, and the analysis says so instead of fitting one
  const rng = createRng(11), noise = Array.from({ length: 150 }, () => Array.from({ length: 6 }, () => dist.norm_quantile(rng.uniform() * 0.999998 + 1e-6)));
  const none = F.parallel(noise, { simulations: 500 });
  if (none.nFactors === 0) { assert.ok(none.warnings.includes('no_factor_found')); refused(F.analyse(noise, { parallel: { simulations: 500 } }), A, 'no_factor_found'); }
  assert.ok(none.nFactors <= 1);
});

test('rules that always hold', () => {
  const rows = more.three.rows, none = F.analyse(rows, { nFactors: 3, rotation: 'none' });
  const reproduced = r => r.loadings.map((a, i) => r.loadings.map((b, j) => { let s = 0; for (let q = 0; q < 3; q++) for (let t = 0; t < 3; t++) s += a[q] * (r.factorCorrelations ? r.factorCorrelations[q][t] : (q === t ? 1 : 0)) * b[t]; return i === j ? 0 : s; }));
  const base = reproduced(none);
  for (const rotation of ['varimax', 'oblimin', 'promax']) {
    const r = F.analyse(rows, { nFactors: 3, rotation });
    // a rotation changes neither the communalities nor the correlations the factors reproduce
    r.communalities.forEach((v, j) => fitted.near(v, none.communalities[j], `${rotation} communality ${j}`));
    close(reproduced(r), base, 1e-9, rotation + ' reproduced correlations');
    // (after review 15.4 the per-factor figure is the sum of squared loadings; shares only for orthogonal rotations)
    if (rotation === 'varimax') { fitted.near(r.variance.sumSquaredLoadings.reduce((s, v) => s + v, 0), r.communalities.reduce((s, v) => s + v, 0), rotation + ' variance adds up'); fitted.near(r.variance.cumulative[2], r.variance.proportion.reduce((s, v) => s + v, 0), rotation + ' cumulative'); }
    fitted.near(r.variance.totalCommunality, r.communalities.reduce((s, v) => s + v, 0), rotation + ' total communality');
    if (r.factorCorrelations) r.factorCorrelations.forEach((row, i) => { assert.equal(row[i], 1); row.forEach((v, j) => { assert.ok(Math.abs(v - r.factorCorrelations[j][i]) < 1e-12); assert.ok(Math.abs(v) <= 1); }); });
    assert.ok(r.variance.sumSquaredLoadings[0] >= r.variance.sumSquaredLoadings[1] && r.variance.sumSquaredLoadings[1] >= r.variance.sumSquaredLoadings[2]);
    r.loadings[0].forEach((_, j) => assert.ok(r.loadings.reduce((s, row) => s + row[j], 0) > 0));
  }
  // each item in its own unit, and the items in another order: the same loadings, reordered
  const o = F.analyse(rows, { nFactors: 3 }), order = [5, 0, 11, 3, 8, 1, 9, 2, 7, 4, 10, 6];
  const moved = F.analyse(rows.map(r => order.map(j => r[j] * (j + 1) - 3 * j)), { nFactors: 3 });
  order.forEach((j, i) => o.loadings[j].forEach((v, q) => assert.ok(Math.abs(moved.loadings[i][q] - v) < 1e-5, `item ${j} factor ${q}: ${moved.loadings[i][q]} against ${v}`)));
  // one factor: nothing to rotate
  const one = F.analyse(rows, { nFactors: 1 }); assert.equal(one.rotation, 'none'); assert.equal(one.factorCorrelations, null); assert.equal(one.normalize, null);
});

test('experimental units: several rows per respondent are refused', () => {
  const rows = more.two.rows.slice(0, 60), unit = rows.map((_, i) => 'person ' + (i % 20));
  for (const f of ['analyse', 'parallel', 'adequacy']) { const r = F[f](rows, { unit, nFactors: 2 }); assert.equal(r.ok, false); assert.equal(r.reason, 'several_rows_per_unit_rows_are_not_independent'); assert.equal(r.rows, 60); assert.equal(r.units, 20); }
  const ok = F.analyse(rows, { unit: rows.map((_, i) => i), nFactors: 2 }); assert.equal(ok.ok, true); assert.equal(ok.n, 60); assert.equal(ok.units, 60);
});

test('bad input is refused, never thrown, never NaN', () => {
  const good = more.two.rows;
  refused(F.analyse(), A, 'rows_missing'); refused(F.analyse([[1, 2, 3], [2, 'x', 4]]), A, 'non_numeric_value');
  refused(F.analyse(good.map(r => r.slice(0, 2)), { nFactors: 1 }), A, 'too_few_items');
  refused(F.analyse(good.slice(0, 9), { nFactors: 1 }), A, 'too_few_complete_rows');
  refused(F.analyse(good.map(r => [7, ...r.slice(1)]), { nFactors: 1 }), A, 'item_without_variation');
  refused(F.analyse(good.map(r => [r[1] + r[2], ...r.slice(1)]), { nFactors: 1 }), A, 'correlation_matrix_singular');
  for (const nFactors of [0, -1, 1.5, 'two', NaN]) refused(F.analyse(good, { nFactors }), A, 'bad_factor_count');
  for (const nFactors of [5, 8, 20]) refused(F.analyse(good, { nFactors }), A, 'too_many_factors'); // 8 items carry at most 4 factors
  refused(F.analyse(good, { nFactors: 2, extraction: 'kaiser' }), A, 'bad_extraction'); refused(F.analyse(good, { nFactors: 2, rotation: 'quartimax' }), A, 'bad_rotation');
  for (const simulations of [10, 1.5, 1e7, 'many']) refused(F.parallel(good, { simulations }), 'parallel_analysis', 'bad_simulations');
  for (const percentile of [0, 1, 95, 'high']) refused(F.parallel(good, { percentile }), 'parallel_analysis', 'bad_percentile');
  for (const seed of [-1, 1.5, 2 ** 32, 'x']) refused(F.parallel(good, { seed }), 'parallel_analysis', 'bad_seed');
  refused(F.parallel(good, { method: 'bootstrap' }), 'parallel_analysis', 'bad_method');
  refused(createFactorAnalysis({ dist }).parallel(good), 'parallel_analysis', 'generator_missing');
  refused(createFactorAnalysis({ dist }).analyse(good), A, 'generator_missing');
  refused(createFactorAnalysis({ createRng }).analyse(good, { nFactors: 2 }), A, 'distributions_missing');
  refused(createFactorAnalysis({ createRng }).adequacy(good), 'factor_adequacy', 'distributions_missing');
  const wide = Array.from({ length: 110 }, (_, i) => Array.from({ length: 101 }, (__, j) => ((i * (j + 3) + j * j) % 7) + (i % 5)));
  refused(F.analyse(wide, { nFactors: 2 }), A, 'too_many_items');
  for (const f of [1e150, 1e-150]) { const r = F.analyse(good.map(row => row.map(v => v * f)), { nFactors: 2 }); assert.equal(r.ok, true); noBadNumbers(r); }
});

// ---- added after review 15.4 ----
import { varimax, oblimin, promax } from '../rotation.mjs';
const exactRefs = readJson('refs-15.4-exact.json');
const tidied = (L, phi) => { // the order and signs the module and the references use
  const m = L[0].length, ss = Array.from({ length: m }, (_, j) => L.reduce((s, r) => s + r[j] * r[j], 0)), order = ss.map((_, j) => j).sort((a, b) => ss[b] - ss[a]);
  const sign = order.map(j => (L.reduce((s, r) => s + r[j], 0) < 0 ? -1 : 1));
  return { loadings: L.map(r => order.map((j, q) => r[j] * sign[q])), phi: phi && order.map((a, i) => order.map((b, j) => phi[a][b] * sign[i] * sign[j])) };
};
const sameUpToColumnOrder = (got, want, abs, label) => { // two factors of equal size may come in either order
  const swap = M => M.map(r => [r[1], r[0]]), d = (X, Y) => Math.max(...X.flatMap((r, i) => r.map((v, j) => Math.abs(v - Y[i][j]))));
  assert.ok(Math.min(d(got, want), d(swap(got), want)) <= abs, `${label}: ${JSON.stringify(got[0])} ${JSON.stringify(got[5])} against ${JSON.stringify(want[0])} ${JSON.stringify(want[5])}`);
};

test('review 15.4: after an oblique rotation no share of variance per factor is given, and nothing is negative or out of order', () => {
  const lk = { reverse: data.likert.reverse, scaleMin: 1, scaleMax: 5 };
  for (const [rows, o] of [[more.two.rows, { nFactors: 3 }], [more.two.rows, { nFactors: 4 }], [more.three.rows, { nFactors: 4 }], [data.likert.rows, { ...lk, nFactors: 2 }]]) for (const rotation of ['oblimin', 'promax', 'varimax', 'none']) {
    const r = F.analyse(rows, { ...o, rotation }); assert.equal(r.ok, true); noBadNumbers(r);
    const ss = r.variance.sumSquaredLoadings, total = r.communalities.reduce((s, v) => s + v, 0);
    ss.forEach((v, j) => { assert.ok(v >= 0); if (j) assert.ok(v <= ss[j - 1] + 1e-12, 'order'); fitted.near(v, r.loadings.reduce((s, row) => s + row[j] * row[j], 0), 'sum of squared loadings'); });
    fitted.near(r.variance.totalCommunality, total, 'total communality'); fitted.near(r.variance.totalProportion, total / r.p, 'total proportion');
    assert.equal(r.variance.explained, undefined);
    if (rotation === 'oblimin' || rotation === 'promax') { assert.equal(r.variance.proportion, null); assert.equal(r.variance.cumulative, null); }
    else { fitted.near(ss.reduce((s, v) => s + v, 0), total, 'orthogonal: the factors share out the common variance'); fitted.near(r.variance.cumulative[ss.length - 1], total / r.p, 'cumulative'); r.variance.cumulative.forEach((v, j) => { if (j) assert.ok(v >= r.variance.cumulative[j - 1]); }); }
    assert.ok(r.conventions.order.includes('sum of squared loadings')); assert.ok(r.conventions.variance.includes('oblique'));
  }
});

test('review 15.4: an exactly balanced solution is still rotated (GPArotation, best of 50 random starts)', () => {
  const Aun = exactRefs.unrotated;
  const o = oblimin(Aun); assert.equal(o.converged, true);
  const to = tidied(o.loadings, o.phi);
  sameUpToColumnOrder(to.loadings, exactRefs.oblimin.loadings, 1e-5, 'oblimin loadings'); assert.ok(Math.abs(to.phi[0][1] - 0.4) < 1e-5, 'phi ' + to.phi[0][1]);
  const v = varimax(Aun, { normalize: false }); assert.equal(v.converged, true);
  const p = Aun.length, crit = L => [0, 1].reduce((s, j) => { const sq = L.map(r => r[j] * r[j]), mean = sq.reduce((a, x) => a + x, 0) / p; return s + sq.reduce((a, x) => a + (x - mean) ** 2, 0) / (p - 1); }, 0);
  assert.ok(crit(v.loadings) >= exactRefs.varimax.varianceOfSquares - 1e-9, `varimax criterion ${crit(v.loadings)} against ${exactRefs.varimax.varianceOfSquares}`);
  sameUpToColumnOrder(tidied(v.loadings).loadings, exactRefs.varimax.loadings, 1e-5, 'varimax loadings');
  const pm = promax(Aun); assert.ok(Math.abs(pm.phi[0][1]) > 0.3, 'promax no longer reports uncorrelated factors: ' + pm.phi[0][1]);
});

test('review 15.4: varimax leaves a null or nearly null column alone and keeps every communality', () => {
  const base = more.two.rows, two = F.analyse(base, { nFactors: 2, rotation: 'none' }).loadings;
  for (const extra of [0, 1e-12, 1e-8]) {
    const A3 = two.map((r, i) => [...r, extra * (i % 2 ? 1 : -1)]), v = varimax(A3);
    assert.equal(v.converged, true);
    v.loadings.forEach((r, i) => fitted.near(r.reduce((s, x) => s + x * x, 0), A3[i].reduce((s, x) => s + x * x, 0), `communality ${i} with a column of ${extra}`));
    const plain = tidied(varimax(two).loadings).loadings, got = tidied(v.loadings).loadings;
    plain.forEach((r, i) => r.forEach((x, j) => assert.ok(Math.abs(got[i][j] - x) < 1e-6, `column of ${extra}: [${i}][${j}] ${got[i][j]} against ${x}`)));
  }
});

test('review 15.4: the work is bounded', () => {
  const rng = createRng(4), wide = Array.from({ length: 400 }, () => { const f = dist.norm_quantile(rng.uniform() * 0.999998 + 1e-6); return Array.from({ length: 60 }, (_, j) => 0.5 * f + j * 0.001 + dist.norm_quantile(rng.uniform() * 0.999998 + 1e-6)); });
  refused(F.parallel(wide, { simulations: 100000 }), 'parallel_analysis', 'too_much_work_lower_the_simulations');
  // (after the second look: where fewer than 100 shuffles are affordable the refusal names the normal method instead)
  refused(F.parallel(wide, { simulations: 5000, method: 'permutation' }), 'parallel_analysis', 'table_too_large_for_permutation_use_the_normal_method');
  let t0 = Date.now(); const r = F.parallel(wide); // the default number is lowered, and said so
  assert.equal(r.ok, true); assert.ok(r.simulations < 1000 && r.simulations >= 100); assert.ok(r.warnings.includes('simulations_reduced_to_bound_the_work')); assert.ok(Date.now() - t0 < 20000, 'took ' + (Date.now() - t0));
  const mid = Array.from({ length: 500 }, (_, i) => wide[i % 400].slice(0, 30).map((v, j) => v + ((i * 7 + j * 13) % 11) * 0.3));
  refused(F.parallel(mid, { simulations: 5000, method: 'permutation' }), 'parallel_analysis', 'too_much_work_lower_the_simulations');
  t0 = Date.now(); const m = F.parallel(mid); assert.equal(m.ok, true); assert.equal(m.simulations, 1000); assert.ok(Date.now() - t0 < 8000, 'n 500, p 30 took ' + (Date.now() - t0) + ' ms');
});

test('review 15.4: parallel-analysis percentiles within 4 standard errors of R (a wrong percentile would fail)', () => {
  const c = refs.cases[0], { rows } = input(c), N = 4000;
  for (const method of ['normal', 'permutation']) {
    const e = c.parallel[method], r = F.parallel(rows, { method, simulations: N, seed: 12 }), k = Math.sqrt(1 / N + 1 / c.parallel.reps);
    // standard error of a 95th percentile of a roughly normal quantity: sd * sqrt(0.05 * 0.95) / density(1.645) = 2.11 sd, over root N
    e.q95.forEach((v, j) => assert.ok(Math.abs(r.thresholds[j] - v) < 4 * 2.11 * e.sd[j] * k, `${method} percentile ${j}: ${r.thresholds[j]} against ${v}`));
    e.mean.forEach((v, j) => assert.ok(Math.abs(r.means[j] - v) < 4 * e.sd[j] * k, `${method} mean ${j}: ${r.means[j]} against ${v}`));
    const wrong = F.parallel(rows, { method, simulations: N, seed: 12, percentile: 0.9 });
    assert.ok(Math.abs(wrong.thresholds[0] - e.q95[0]) > 4 * 2.11 * e.sd[0] * k, 'the 90th percentile is told apart');
  }
});

test('review 15.4: warnings for an improper or fragile solution, and the stated conventions', () => {
  const lk = { reverse: data.likert.reverse, scaleMin: 1, scaleMax: 5 };
  const pm = F.analyse(data.likert.rows, { ...lk, nFactors: 2, rotation: 'promax' });
  assert.ok(Math.max(...pm.loadings.flat().map(Math.abs)) > 1); assert.ok(pm.warnings.includes('loading_above_one'));
  assert.ok(pm.warnings.includes('few_respondents_per_item') === false); // 53 respondents, 6 items
  const small = F.analyse(more.two.rows.slice(0, 30), { nFactors: 1 }); assert.ok(small.warnings.includes('few_respondents_per_item'));
  const fine = F.analyse(more.two.rows, { nFactors: 2 }); assert.deepEqual(fine.warnings, []);
  assert.ok(fine.conventions.extraction.includes('more starts')); assert.ok(!fine.conventions.extraction.includes('three points'));
});

test('review 15.4, second look: a table too large to shuffle says so and names the other method', () => {
  const rng = createRng(8), big = Array.from({ length: 2000 }, (_, i) => Array.from({ length: 60 }, (__, j) => ((i * (j + 7) + j * j) % 9) + rng.uniform()));
  for (const o of [{ method: 'permutation' }, { method: 'permutation', simulations: 100 }]) {
    const r = F.parallel(big, o); refused(r, 'parallel_analysis', 'table_too_large_for_permutation_use_the_normal_method');
  }
  refused(F.analyse(big, { parallel: { method: 'permutation' } }), A, 'table_too_large_for_permutation_use_the_normal_method');
});
