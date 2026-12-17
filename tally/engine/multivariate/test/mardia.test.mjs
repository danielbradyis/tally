// Mardia's multivariate skewness and kurtosis tests (row 1.24, batch 6, 25 November 2026) against
// docs/jobs/batch6/refs-batch6.json: own R code, psych 2.4.1 (divisor n - 1), MVN 6.3 (divisor n,
// printed to 3 decimals) and the Python block. All seven cases of item 1.24 are asserted; every
// number is closed-form, so the tolerance is 1e-8 true relative error (MVN's printed values to
// half a unit of their third decimal).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMardia } from '../mardia.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist();
const M = createMardia({ la, dist });
const all = JSON.parse(readFileSync(here('../../../docs/jobs/batch6/refs-batch6.json'), 'utf8')).cases.filter(c => String(c.item) === '1.24');
const worst = { v: 0 };
const close = (got, want, what, tol = 1e-8) => {
  // absolute only where the reference is exactly 0 (psych's 2 (1 - pnorm) prints 0 for a p of 6e-54)
  const e = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);
  assert.ok(Number.isFinite(got) && e <= tol, `${what}: got ${got}, want ${want}`);
  if (tol === 1e-8) worst.v = Math.max(worst.v, e);
};
const clean = r => JSON.stringify(r, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? assert.fail('not a finite number at ' + k) : v));
const numeric = all.filter(c => !c.expect.refused);

function check(r, e, what) {
  assert.equal(r.n, e.n); assert.equal(r.p, e.p); assert.equal(r.skewness.df, e.df_skew);
  close(r.b1p, e.b1p, what + ' b1p'); close(r.b2p, e.b2p, what + ' b2p');
  close(r.skewness.asymptotic.statistic, e.skew_stat, what + ' skewness statistic'); close(r.skewness.asymptotic.p, e.skew_p, what + ' skewness p');
  close(r.skewness.smallSample.factor, e.small_k, what + ' small-sample factor');
  close(r.skewness.smallSample.statistic, e.small_skew_stat, what + ' small-sample skewness'); close(r.skewness.smallSample.p, e.small_skew_p, what + ' small-sample skewness p');
  close(r.kurtosis.asymptotic.z, e.kurt_z, what + ' kurtosis z'); close(r.kurtosis.asymptotic.p, e.kurt_p, what + ' kurtosis p');
  close(r.kurtosis.smallSample.z, e.kurt_z_small, what + ' small-sample kurtosis z'); close(r.kurtosis.smallSample.p, e.kurt_p_small, what + ' small-sample kurtosis p');
}

test('the reference file holds seven cases of 1.24 and all are used', () => {
  assert.equal(all.length, 7); assert.equal(numeric.length, 4 + 1); assert.equal(all.filter(c => c.expect.refused).length, 2);
});

for (const c of numeric) {
  test(`${c.id}: divisor n (own R, Python), divisor n - 1 (psych), MVN's printed values`, () => {
    const r = M.mardia(c.inputs.x), e = c.expect, py = c.python;
    check(r, e, 'divisor n');
    // engine-fix-2 (29 Nov 2026): the reference file standardised the n - 1 b2p with the divisor-n mean and variance
    // (z about -1.1 under normality at n = 10: REPORT.md row 4). With that form's own exact moments the small-sample
    // kurtosis z and p equal the divisor-n ones, so those are the expected values here.
    check({ n: r.n, p: r.p, ...r.covarianceDivisorNMinus1 }, { ...e.cov_divisor_n_minus_1, kurt_z_small: e.kurt_z_small, kurt_p_small: e.kurt_p_small }, 'divisor n - 1');
    for (const k of ['b1p', 'b2p', 'skew_stat', 'skew_p', 'small_skew_stat', 'small_skew_p', 'kurt_z', 'kurt_p', 'kurt_z_small', 'kurt_p_small']) close({ b1p: r.b1p, b2p: r.b2p, skew_stat: r.skewness.asymptotic.statistic, skew_p: r.skewness.asymptotic.p, small_skew_stat: r.skewness.smallSample.statistic, small_skew_p: r.skewness.smallSample.p, kurt_z: r.kurtosis.asymptotic.z, kurt_p: r.kurtosis.asymptotic.p, kurt_z_small: r.kurtosis.smallSample.z, kurt_p_small: r.kurtosis.smallSample.p }[k], py[k], 'Python ' + k);
    const d = r.covarianceDivisorNMinus1, ps = e.psych;
    close(d.b1p, ps.b1p, 'psych b1p'); close(d.b2p, ps.b2p, 'psych b2p'); close(d.skewness.asymptotic.statistic, ps.skew, 'psych skew');
    close(d.skewness.smallSample.statistic, ps.small_skew, 'psych small skew'); close(d.skewness.asymptotic.p, ps.p_skew, 'psych p skew');
    close(d.skewness.smallSample.p, ps.p_small, 'psych p small'); close(d.kurtosis.asymptotic.z, ps.kurtosis, 'psych kurtosis'); close(d.kurtosis.asymptotic.p, ps.p_kurt, 'psych p kurtosis');
    [d.b1p, d.b2p, d.skewness.asymptotic.statistic, d.skewness.smallSample.statistic, d.kurtosis.asymptotic.z].forEach((v, i) => close(v, py.psych_is_cov_n_minus_1[i], 'Python psych ' + i));
    // MVN: the recommended skewness form (small-sample below 20 rows) and the asymptotic kurtosis, to 3 decimals
    const sk = r.skewness[r.recommended.skewness], mvn = e.MVN, dec = (got, want, what) => assert.ok(Math.abs(got - want) <= 0.5001e-3, `${what}: ${got} against ${want}`);
    assert.equal(r.recommended.skewness, r.n < 20 ? 'smallSample' : 'asymptotic');
    dec(sk.statistic, mvn.skewness_stat, 'MVN skewness'); dec(sk.p, mvn.skewness_p, 'MVN skewness p');
    dec(r.kurtosis.asymptotic.z, mvn.kurtosis_stat, 'MVN kurtosis'); dec(r.kurtosis.asymptotic.p, mvn.kurtosis_p, 'MVN kurtosis p');
    close(sk.statistic, py.MVN_rule_small_skewness_when_n_below_20[0], 'Python MVN rule');
    assert.deepEqual(r.warnings, r.n < 20 ? ['few_units_read_small_sample_skewness'] : []);
    assert.ok(r.conventions.covarianceDivisor.startsWith('n (Mardia 1970'));
    clean(r);
  });
}

test('1.24.mardia.missing: two rows with a missing value are left out, counted and named (n = 18)', () => {
  const full = all.find(c => c.id === '1.24.mardia.p3n20').inputs.x.map(r => r.slice()), c = all.find(u => u.id === '1.24.mardia.missing');
  full[2][1] = null; full[10][2] = NaN; // rows 3 and 11 of the 20-row table
  const r = M.mardia(full);
  assert.equal(r.rows, 18); assert.equal(r.rowsLeftOut, 2);
  check(r, c.expect, 'complete rows');
  assert.deepEqual(r.warnings, ['rows_with_missing_values_left_out', 'few_units_read_small_sample_skewness']);
  assert.deepEqual(M.mardia(c.inputs.x).b1p, r.b1p);
  full[5][0] = ''; full[6][0] = undefined;
  assert.equal(M.mardia(full).n, 16);
});

test('1.24.mardia.singular and 1.24.mardia.n_le_p: refused by name', () => {
  assert.throws(() => M.mardia(all.find(c => c.id === '1.24.mardia.singular').inputs.x), /covariance matrix is singular: one column is an exact combination/);
  assert.throws(() => M.mardia(all.find(c => c.id === '1.24.mardia.n_le_p').inputs.x), /too few complete rows: 3 for 3 columns; at least 5 are needed/);
});

test('rules that always hold: unchanged by shift, rescaling, mixing or reordering of the columns and rows; b2p of the n - 1 form is ((n-1)/n)^2 of the n form', () => {
  const c = all.find(u => u.id === '1.24.mardia.p3n20'), X = c.inputs.x, r = M.mardia(X);
  const A = [[2, 0.5, -1], [0.3, 1.5, 0.2], [-0.7, 0.4, 3]], b = [100, -5, 0.01];
  const Y = X.map(x => A.map((a, i) => a[0] * x[0] + a[1] * x[1] + a[2] * x[2] + b[i]));
  const t = M.mardia(Y), u = M.mardia(X.slice().reverse().map(x => [x[2], x[0], x[1]]));
  for (const o of [t, u]) { close(o.b1p, r.b1p, 'b1p', 1e-10); close(o.b2p, r.b2p, 'b2p', 1e-10); close(o.skewness.smallSample.p, r.skewness.smallSample.p, 'p', 1e-9); }
  const f = (r.n - 1) / r.n;
  close(r.covarianceDivisorNMinus1.b2p, r.b2p * f * f, 'b2p scaling', 1e-14); close(r.covarianceDivisorNMinus1.b1p, r.b1p * f ** 3, 'b1p scaling', 1e-14);
  for (const k of ['scaling_rule_b1p_b2p']) { close(r.b1p, c.python[k][0], k); close(r.b2p, c.python[k][1], k); }
  // b1p >= 0; b2p >= p^2 (the mean of m_ii is p exactly, so the mean square is at least p^2)
  assert.ok(r.b1p >= 0 && r.b2p >= r.p * r.p);
  // one column: b1p is the squared ordinary skewness and b2p the ordinary kurtosis (divisor n)
  const x = X.map(v => v[2]), n = x.length, m = x.reduce((s, v) => s + v, 0) / n, mom = k => x.reduce((s, v) => s + (v - m) ** k, 0) / n;
  const one = M.mardia(x.map(v => [v]));
  close(one.b1p, mom(3) ** 2 / mom(2) ** 3, 'one column b1p', 1e-12); close(one.b2p, mom(4) / mom(2) ** 2, 'one column b2p', 1e-12);
  assert.equal(one.skewness.df, 1);
});

test('the unit: rows of one unit are averaged and n is the number of units (animals in cages)', () => {
  const X = all.find(u => u.id === '1.24.mardia.p2n30').inputs.x; // 30 animals, 3 in each of 10 cages
  const cage = X.map((_, i) => 'cage ' + (1 + Math.floor(i / 3)));
  const r = M.mardia(X, { unit: cage });
  assert.equal(r.n, 10); assert.equal(r.units, 10); assert.equal(r.rows, 30);
  assert.ok(r.warnings.includes('rows_averaged_within_units'));
  const means = Array.from({ length: 10 }, (_, k) => [0, 1].map(j => (X[3 * k][j] + X[3 * k + 1][j] + X[3 * k + 2][j]) / 3));
  const direct = M.mardia(means);
  close(r.b1p, direct.b1p, 'b1p of the cage means', 1e-12); close(r.kurtosis.smallSample.z, direct.kurtosis.smallSample.z, 'z of the cage means', 1e-12);
  // one row for each unit: nothing is averaged, and the answer is that of the plain call
  const own = M.mardia(X, { unit: X.map((_, i) => i) });
  assert.equal(own.n, 30); assert.equal(own.units, 30); assert.ok(!own.warnings.includes('rows_averaged_within_units'));
  assert.equal(own.b1p, M.mardia(X).b1p);
  // too few cages is refused in units, not passed on the number of animals
  assert.throws(() => M.mardia(X, { unit: X.map((_, i) => i % 3) }), /too few units: 3 for 2 columns/);
  assert.throws(() => M.mardia(X, { unit: cage.slice(1) }), /one unit label for each row/);
  assert.throws(() => M.mardia(X, { unit: cage.map((u, i) => (i === 4 ? null : u)) }), /unit label of row 5 is missing/);
});

test('other refusals, each with a plain message', () => {
  const X = all.find(u => u.id === '1.24.mardia.p2n12').inputs.x;
  assert.throws(() => M.mardia(X.map(r => [r[0], 7])), /column 2 is constant/);
  assert.throws(() => M.mardia(X.map((r, i) => (i === 3 ? [r[0], 'a'] : r))), /row 4, column 2 is not a finite number/);
  assert.throws(() => M.mardia(X.map((r, i) => (i === 3 ? [Infinity, r[1]] : r))), /row 4, column 1 is not a finite number/);
  assert.throws(() => M.mardia(X.map((r, i) => (i === 3 ? [r[0]] : r))), /row 4 has 1 values/);
  assert.throws(() => M.mardia(X.map(r => [r[0], r[1], 2 * r[0] - r[1]])), /singular/);
  assert.throws(() => M.mardia([]), /must be a table/);
  assert.throws(() => M.mardia([[]]), /at least one column/);
  assert.throws(() => M.mardia(X.map(() => [null, 1])), /too few complete rows: 0/);
  assert.throws(() => createMardia({ la }), /distributions module/);
  assert.throws(() => createMardia({ dist }), /linear algebra module/);
});

test('nearly collinear columns are warned, not silently wrong', () => {
  const X = all.find(u => u.id === '1.24.mardia.p2n30').inputs.x.map(r => [r[0], r[0] + 1e-8 * r[1]]);
  let r = null;
  try { r = M.mardia(X); } catch (e) { assert.match(e.message, /singular/); }
  if (r) { assert.ok(r.warnings.includes('near_collinear_accuracy')); clean(r); }
});

test('largest relative difference from the reference over all cases', () => {
  assert.ok(worst.v < 1e-8, String(worst.v));
  console.log('mardia: largest relative difference ' + worst.v.toExponential(2));
});

// Review round 1 (25 Nov 2026), row 1: the number 1 and the text "1", and "A" and "A ", are one label.
test('review R1: unit labels 0, "0", 1, "1" ... name 15 units, not 30 (n = 15); spaces around a label do not make a new unit; an empty label is refused', () => {
  const X = all.find(u => u.id === '1.24.mardia.p2n30').inputs.x;
  const mixed = X.map((_, i) => (i % 2 ? String(Math.floor(i / 2)) : Math.floor(i / 2)));
  const r = M.mardia(X, { unit: mixed }), plain = M.mardia(X, { unit: X.map((_, i) => Math.floor(i / 2)) });
  assert.equal(r.n, 15); assert.equal(r.units, 15); assert.equal(r.rows, 30);
  assert.ok(r.warnings.includes('rows_averaged_within_units'));
  assert.equal(r.b1p, plain.b1p); assert.equal(r.b2p, plain.b2p);
  const spaced = M.mardia(X, { unit: X.map((_, i) => (i % 2 ? 'A' + Math.floor(i / 2) + ' ' : ' A' + Math.floor(i / 2))) });
  assert.equal(spaced.n, 15); assert.equal(spaced.b1p, plain.b1p);
  assert.throws(() => M.mardia(X, { unit: X.map((_, i) => (i === 6 ? '  ' : i)) }), /unit label of row 7 is missing/);
});

// Review row 9 (25 Nov 2026): a column times 1e200 was refused as "constant" (its squares
// overflowed). The statistics do not depend on the unit of any column, so they must not change.
test('review row 9: very large and very small units give the same answer, and a constant column is still named', () => {
  const X = all.find(u => u.id === '1.24.mardia.p2n30').inputs.x, base = M.mardia(X);
  for (const [f0, f1] of [[1e200, 1], [1, 1e-200], [1e200, 1e-200], [1e150, 1e150], [1e-300, 1e300]]) {
    const r = M.mardia(X.map(v => [v[0] * f0, v[1] * f1]));
    close(r.b1p, base.b1p, `b1p, columns times ${f0} and ${f1}`, 1e-10); close(r.b2p, base.b2p, `b2p, columns times ${f0} and ${f1}`, 1e-10);
    close(r.skewness.asymptotic.p, base.skewness.asymptotic.p, 'skewness p', 1e-9); close(r.kurtosis.asymptotic.p, base.kurtosis.asymptotic.p, 'kurtosis p', 1e-9);
    clean(r);
  }
  const cage = X.map((_, i) => Math.floor(i / 2)), u0 = M.mardia(X, { unit: cage }), u1 = M.mardia(X.map(v => [v[0] * 1e200, v[1] * 1e308 / 1e3]), { unit: cage });
  assert.equal(u1.n, 15); close(u1.b1p, u0.b1p, 'b1p, units averaged', 1e-10); close(u1.b2p, u0.b2p, 'b2p, units averaged', 1e-10);
  assert.throws(() => M.mardia(X.map(v => [v[0] * 1e200, 7e200])), /column 2 is constant/);
  assert.throws(() => M.mardia(X.map(v => [0, v[1]])), /column 1 is constant/);
  assert.throws(() => M.mardia(X.map(v => [v[0] * 1e200, v[1], 2e-200 * v[0] * 1e200 - v[1]])), /singular/);
});
