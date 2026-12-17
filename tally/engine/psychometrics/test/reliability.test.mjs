// McDonald's omega and split-half reliability (catalogue 15.3) against docs/jobs/partly-finish/e/refs-15.3.json
// (R 4.3.3: stats::factanal with tight control; base R cor and var; psych 2.4.1 splitHalf as a cross-check) and the
// stored lavaan answer G8.omega.1. Tolerances: split-half 1e-10 relative (closed-form arithmetic); omega, loadings and
// the fit statistic 1e-6 relative, because both sides stop an iterative search (factanal's optimiser stops near 1e-8).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createReliability } from '../reliability.mjs';
import { createScale } from '../scale.mjs';
import { readJson, data, comparer, noBadNumbers, refused } from './helpers.mjs';

const refs = readJson('refs-15.3.json');
const dist = await load();
const R = createReliability({ dist }), S = createScale({ dist });
const exact = comparer(1e-10), fitted = comparer(1e-6, 1e-9);
const input = c => {
  const d = data[c.data];
  // the five-item case was made in R from the rows complete on all six items
  const rows = c.items ? d.rows.filter(r => r.every(v => v !== null)).map(r => c.items.map(j => r[j])) : d.rows;
  const reverse = (d.reverse || []).map(j => (c.items ? c.items.indexOf(j) : j)).filter(j => j >= 0);
  return { rows, options: d.reverse ? { reverse, scaleMin: d.scaleMin, scaleMax: d.scaleMax } : {} };
};

test('omega, loadings, error variances and the one-factor fit match factanal', () => {
  assert.equal(refs.cases.length, 4);
  for (const c of refs.cases) {
    const { rows, options } = input(c), e = c.omega, r = R.omega(rows, options);
    assert.equal(r.ok, true, c.id + ' ' + JSON.stringify(r).slice(0, 200)); noBadNumbers(r);
    assert.equal(r.analysis, 'mcdonald_omega'); assert.equal(r.n, e.n); assert.equal(r.k, e.k); assert.equal(r.converged, true);
    fitted.near(r.omega, e.omega, c.id + ' omega'); fitted.near(r.omegaStandardized, e.omegaStandardized, c.id + ' omega std');
    for (let j = 0; j < e.k; j++) {
      fitted.near(r.loadings[j], e.loadings[j], `${c.id} loading ${j}`); fitted.near(r.loadingsStandardized[j], e.loadingsStandardized[j], `${c.id} std loading ${j}`);
      fitted.near(r.errorVariances[j], e.errorVariances[j], `${c.id} error variance ${j}`); fitted.near(r.uniquenesses[j], e.uniquenesses[j], `${c.id} uniqueness ${j}`);
    }
    fitted.near(r.fit.objective, e.objective, c.id + ' objective'); assert.equal(r.fit.df, e.df);
    fitted.near(r.fit.chi2, e.chi2, c.id + ' chi2'); fitted.near(r.fit.p, e.p, c.id + ' p');
  }
  assert.ok(fitted.state.compared >= 100, 'compared ' + fitted.state.compared);
});

test('omega matches the stored lavaan one-factor answer (G8.omega.1)', () => {
  const all = JSON.parse(readFileSync(new URL('../../../docs/research/2026-11-16 R reference values/refs-latent-omics.json', import.meta.url), 'utf8'));
  const find = o => { if (Array.isArray(o)) { for (const v of o) { const f = find(v); if (f) return f; } } else if (o && typeof o === 'object') { if (o.id === 'G8.omega.1') return o; for (const v of Object.values(o)) { const f = find(v); if (f) return f; } } return null; };
  const c = find(all); assert.ok(c, 'G8.omega.1');
  const r = R.omega(c.args[0]);
  assert.equal(r.ok, true); noBadNumbers(r);
  const omega = c.checks[0].values.omega; // lavaan 0.6.17, BFGS, reltol 1e-16
  assert.ok(c.checks[0].source.includes('lavaan'));
  fitted.near(r.omega, omega, 'omega against lavaan');
});

test('split-half coefficients match base R for three splits and for every split', () => {
  for (const c of refs.cases) {
    const { rows, options } = input(c), e = c.splitHalf;
    const odd = R.splitHalf(rows, options), first = R.splitHalf(rows, { ...options, split: 'first-last' }), custom = R.splitHalf(rows, { ...options, split: e.custom.a });
    for (const [r, want, tag] of [[odd, e.oddEven, 'odd-even'], [first, e.firstLast, 'first-last'], [custom, e.custom.values, 'custom']]) {
      assert.equal(r.ok, true, c.id + tag + JSON.stringify(r).slice(0, 200)); noBadNumbers(r); assert.equal(r.analysis, 'split_half');
      exact.near(r.r, want.r, `${c.id} ${tag} r`); exact.near(r.spearmanBrown, want.spearmanBrown, `${c.id} ${tag} SB`); exact.near(r.guttman, want.guttman, `${c.id} ${tag} Guttman`);
    }
    assert.equal(odd.split.name, 'odd-even'); assert.deepEqual(odd.split.a, rows[0].map((_, j) => j).filter(j => j % 2 === 0));
    assert.equal(odd.allSplits.count, e.count);
    for (const key of ['guttman', 'spearmanBrown']) for (const s of ['min', 'mean', 'max']) exact.near(odd.allSplits[key][s], e[key][s], `${c.id} all ${key} ${s}`);
    exact.near(odd.allSplits.guttman.max, e.psych.maxrb, c.id + ' psych max'); exact.near(odd.allSplits.guttman.min, e.psych.minrb, c.id + ' psych min');
    assert.deepEqual(odd.warnings, rows[0].length % 2 ? ['halves_unequal_length'] : []);
  }
});

test('rules that always hold', () => {
  const d = data.continuous, base = R.omega(d.rows);
  // omega does not change when items are shifted or all multiplied by one number; item order only reorders loadings
  const moved = R.omega(d.rows.map(r => r.map((v, j) => 3 * v + 10 * j)));
  fitted.near(moved.omega, base.omega, 'shift and common scale');
  const perm = R.omega(d.rows.map(r => [r[2], r[0], r[3], r[1]]));
  fitted.near(perm.omega, base.omega, 'item order'); fitted.near(perm.loadings[0], base.loadings[2], 'loading follows its item');
  // the standardised omega does not change when each item has its own unit
  fitted.near(R.omega(d.rows.map(r => r.map((v, j) => v * (j + 1)))).omegaStandardized, base.omegaStandardized, 'own units');
  // with an even number of items the mean Guttman coefficient over every split is Cronbach's alpha (Cronbach 1951)
  for (const name of ['continuous', 'binary']) exact.near(R.splitHalf(data[name].rows).allSplits.guttman.mean, S.alpha(data[name].rows).alpha, name + ' mean split-half is alpha');
  // swapping the halves changes nothing
  const a = R.splitHalf(d.rows, { split: [0, 1] }), b = R.splitHalf(d.rows, { split: [2, 3] });
  exact.near(a.r, b.r, 'swap r'); exact.near(a.guttman, b.guttman, 'swap Guttman');
  // parallel halves: Guttman equals Spearman-Brown when the two halves have equal variance
  const par = R.splitHalf([[1, 2], [2, 1], [3, 5], [5, 3], [4, 4], [0, 0]]);
  exact.near(par.guttman, par.spearmanBrown, 'equal variances');
});

test('a negative loading is flagged as a possible forgotten reverse key', () => {
  const L = data.likert, r = R.omega(L.rows, { scaleMin: 1, scaleMax: 5 });
  assert.equal(r.ok, true); assert.ok(r.warnings.includes('negative_loading_check_reverse_keys')); noBadNumbers(r);
  assert.deepEqual(R.omega(L.rows, { scaleMin: 1, scaleMax: 5, reverse: L.reverse }).warnings, []);
});

test('experimental units: several rows per respondent are refused', () => {
  const rows = [], unit = [];
  for (let p = 0; p < 5; p++) for (let o = 0; o < 3; o++) { rows.push([p + o, p + 1, p + o % 2, p * o]); unit.push('person ' + p); }
  assert.deepEqual(R.omega(rows, { unit }), { ok: false, analysis: 'mcdonald_omega', reason: 'several_rows_per_unit_rows_are_not_independent', rows: 15, units: 5 });
  assert.deepEqual(R.splitHalf(rows, { unit }), { ok: false, analysis: 'split_half', reason: 'several_rows_per_unit_rows_are_not_independent', rows: 15, units: 5 });
  const ok = R.omega(data.continuous.rows, { unit: data.continuous.rows.map((_, i) => i) });
  assert.equal(ok.ok, true); assert.equal(ok.n, 25); assert.equal(ok.units, 25);
});

test('bad input is refused, never thrown, never NaN', () => {
  const good = data.continuous.rows, o = 'mcdonald_omega', h = 'split_half';
  refused(R.omega(), o, 'rows_missing'); refused(R.splitHalf([]), h, 'rows_missing');
  refused(R.omega([[1, 2], [2, 'x'], [3, 4]]), o, 'non_numeric_value'); refused(R.splitHalf([[1, 2], [2, 'x'], [3, 4]]), h, 'non_numeric_value');
  refused(R.omega(good.map(r => r.slice(0, 2))), o, 'too_few_items_for_factor_model');
  refused(R.omega(good.slice(0, 4)), o, 'too_few_complete_rows');
  refused(R.omega(good.map(r => [r[0], r[1], 7, r[3]])), o, 'item_without_variation');
  refused(R.omega(good.map(r => [r[0], r[1], r[0] + r[1], r[3]])), o, 'correlation_matrix_singular');
  refused(createReliability({}).omega(good), o, 'distributions_missing');
  refused(R.splitHalf([[1, 2], [2, 3]]), h, 'too_few_complete_rows');
  refused(R.splitHalf([[1, 2], [1, 3], [1, 5]]), h, 'no_variation');
  for (const split of ['thirds', [], [0, 1, 2, 3], [0, 0], [9], [0.5], 3]) refused(R.splitHalf(good, { split }), h, 'bad_split');
  // three items: the one-factor model has nothing left to test, omega is still given
  const three = R.omega(good.map(r => r.slice(0, 3)));
  assert.equal(three.ok, true); assert.equal(three.fit.df, 0); assert.equal(three.fit.chi2, null); assert.equal(three.fit.p, null); noBadNumbers(three);
  // halves that run exactly opposite: no Spearman-Brown value, never Infinity
  const opp = R.splitHalf([[1, 5], [2, 4], [3, 3], [4, 2.5], [5, 1]].map(([a, b]) => [a, -a]).map((r, i) => [r[0] + (i === 0 ? 0 : 0), r[1]]));
  assert.equal(opp.ok, false); assert.equal(opp.reason, 'no_variation'); // the total never varies
  const big = R.omega(good.map(r => r.map(v => v * 1e150))); assert.equal(big.ok, true); noBadNumbers(big); fitted.near(big.omega, R.omega(good).omega, 'large values');
  // more than 20 items: every split is too many, the named split is still given
  const wide = Array.from({ length: 30 }, (_, i) => Array.from({ length: 22 }, (__, j) => ((i * 7 + j * 3) % 5) + (i % 3)));
  const w = R.splitHalf(wide); assert.equal(w.ok, true); assert.equal(w.allSplits, null); assert.ok(w.warnings.includes('too_many_items_for_every_split')); noBadNumbers(w);
});

// ---- added after review 15.3 ----
import { createRng } from '../../resampling/rng.mjs';
import { mlFactor } from '../mlfactor.mjs';
import { eigSym } from '../common.mjs';
const bound = readJson('refs-15.3-bound.json');

test('review 15.3: a uniqueness on the lower bound converges and matches a direct optimiser in R', () => {
  assert.equal(bound.cases.length, 4);
  const loose = comparer(1e-5, 1e-7); // the reference is a quasi-Newton search too, stopped near 1e-8
  for (const c of bound.cases) {
    const t0 = Date.now(), r = R.omega(c.rows);
    assert.equal(r.ok, true, c.id + ' ' + JSON.stringify(r).slice(0, 200)); noBadNumbers(r);
    assert.ok(Date.now() - t0 < 5000, c.id + ' took ' + (Date.now() - t0) + ' ms');
    assert.equal(r.converged, true); assert.deepEqual(r.itemsAtLowerBound, [].concat(c.atBound)); assert.ok(r.warnings.includes('uniqueness_at_lower_bound'));
    loose.near(r.fit.objective, c.objective, c.id + ' objective'); loose.near(r.omega, c.omega, c.id + ' omega'); loose.near(r.omegaStandardized, c.omegaStandardized, c.id + ' omega std');
    for (let j = 0; j < c.k; j++) { loose.near(r.uniquenesses[j], c.uniquenesses[j], `${c.id} uniqueness ${j}`); loose.near(r.loadingsStandardized[j], c.loadingsStandardized[j], `${c.id} loading ${j}`); }
    if (c.df > 0) { loose.near(r.fit.chi2, c.chi2, c.id + ' chi2'); loose.near(r.fit.p, c.p, c.id + ' p'); } else assert.equal(r.fit.chi2, null);
  }
});

test('review 15.3: small samples with weak and near-duplicate items never end as not_converged, and never take long', () => {
  // normal deviates from the seeded generator by the inverse normal of the distributions module
  const rng = createRng(20261125), z = () => dist.norm_quantile(Math.min(1 - 1e-16, Math.max(1e-16, rng.uniform())));
  let done = 0, atBound = 0, slowest = 0;
  for (let rep = 0; rep < 260; rep++) {
    const k = rep < 200 ? 6 : 12, n = k + 2 + (rep % 10);
    const load = Array.from({ length: k }, () => 0.1 + 0.5 * rng.uniform());
    const rows = Array.from({ length: n }, () => { const f = z(); const row = load.map(l => l * f + Math.sqrt(1 - l * l) * z()); row[1] = row[0] + 0.05 * z(); return row; });
    const t0 = Date.now(), r = R.omega(rows); slowest = Math.max(slowest, Date.now() - t0);
    noBadNumbers(r);
    if (r.ok) { done++; assert.equal(r.converged, true); assert.ok(r.omega >= 0 && r.omega <= 1); if (r.itemsAtLowerBound.length) atBound++; }
    else assert.notEqual(r.reason, 'not_converged', `rep ${rep} k ${k} n ${n}`);
  }
  assert.ok(done >= 250, 'done ' + done); assert.ok(atBound >= 50, 'at the bound ' + atBound); assert.ok(slowest < 5000, 'slowest ' + slowest + ' ms');
});

test('review 15.3: the work is bounded (item cap) and the eigen solver refuses numbers it cannot square', () => {
  const R101 = Array.from({ length: 101 }, (_, i) => Array.from({ length: 101 }, (__, j) => (i === j ? 1 : 0.3)));
  assert.deepEqual(mlFactor(R101, 1), { error: 'too_many_items' });
  const wide = Array.from({ length: 110 }, (_, i) => Array.from({ length: 101 }, (__, j) => ((i * (j + 3) + j * j) % 7) + (i % 5)));
  refused(R.omega(wide), 'mcdonald_omega', 'too_many_items');
  assert.equal(eigSym([[1e200, 1e200], [1e200, 1e200]]), null);
  const e = eigSym([[2, 1], [1, 2]]); fitted.near(e.values[0], 3, 'eigenvalue'); fitted.near(e.values[1], 1, 'eigenvalue');
});

test('review 15.3: labelling (negative half correlation, what the fit test assumes, single model start stated)', () => {
  const neg = R.splitHalf([[1, 3], [2, 1], [3, 2.5], [4, 1], [5, 0]]);
  assert.equal(neg.ok, true); assert.ok(neg.r < 0); assert.ok(neg.warnings.includes('negative_half_correlation'));
  assert.ok(!R.splitHalf(data.continuous.rows).warnings.includes('negative_half_correlation'));
  const o = R.omega(data.continuous.rows);
  assert.ok(o.conventions.fit.includes('normal')); assert.ok(o.conventions.model.includes('starts'));
  // halves that run exactly opposite but with different spread: r = -1, no Spearman-Brown value, never Infinity
  const opp = R.splitHalf([[1, -2], [2, -4], [3, -6], [4, -8], [5, -10]]);
  assert.equal(opp.ok, true); noBadNumbers(opp); assert.equal(opp.spearmanBrown, null); assert.ok(opp.warnings.includes('halves_run_exactly_opposite_no_spearman_brown'));
});

test('review 15.9, third look (shared covariance): omega keeps a small real variation on a very large value', () => {
  const d = data.continuous.rows;
  const zeroOne = d.map((row, i) => [i % 3 === 0 ? 1 : 0, row[1], row[2], row[3]]), shifted = zeroOne.map(row => [1e13 + row[0], row[1], row[2], row[3]]);
  const a = R.omega(zeroOne), b = R.omega(shifted);
  assert.equal(a.ok, true); assert.equal(b.ok, true); fitted.near(b.omega, a.omega, 'omega beside 1e13');
  refused(R.omega(d.map((row, i) => [i % 2 ? 0.1 + 0.2 : 0.3, row[1], row[2], row[3]])), 'mcdonald_omega', 'item_without_variation');
});
