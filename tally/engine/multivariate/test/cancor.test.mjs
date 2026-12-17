// Canonical correlation (STATS-LIST 17.6), job partly-b2-multivariate. Reference numbers:
// b2_refs.json, made by tally/docs/jobs/partly-b2-multivariate/make_b2_refs.py (statsmodels
// CanCorr and multivariate_stats; NumPy hand formulas; versions in the JSON).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createCancor } from '../cancor.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('b2_refs.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const cc = createCancor({ la, dist });

function near(got, want, what, tol = 1e-9) {
  const G = [got].flat(Infinity), W = [want].flat(Infinity);
  assert.equal(G.length, W.length, what + ': length');
  W.forEach((w, i) => assert.ok(Number.isFinite(G[i]) && Math.abs(G[i] - w) <= tol * Math.max(Math.abs(w), 1), `${what}[${i}]: got ${G[i]}, want ${w}`));
}

for (const c of ref.cancor) {
  test(`cancor ${c.id}: matches statsmodels CanCorr and the hand formulas`, () => {
    const r = cc.cancor(c.X, c.Y);
    near(r.correlations, c.correlations, 'correlations', 1e-10);
    for (const k of ['xCoefficients', 'yCoefficients', 'xStandardised', 'yStandardised', 'xLoadings', 'yLoadings', 'xCrossLoadings', 'yCrossLoadings']) near(r[k], c[k], k);
    for (const k of ['xOwn', 'yOwn', 'xGivenY', 'yGivenX']) near(r.redundancy[k], c[k], k);
    c.tests.forEach((t, i) => {
      const g = r.tests[i];
      near(g.wilks, t.wilks_statsmodels, 'wilks (statsmodels) row ' + (i + 1), 1e-10);
      near([g.chi2, g.df, g.F, g.df2], [t.chi2, t.df, t.F, t.df2], 'tests row ' + (i + 1));
      near(g.pChi2, t.pChi2, 'Bartlett p row ' + (i + 1), 1e-7);
      near(g.pF, t.pF, 'Rao p row ' + (i + 1), 1e-7);
    });
    const mv = c.wilksRow1_statsmodels_mv;
    near([r.tests[0].wilks, r.tests[0].F, r.tests[0].df1, r.tests[0].df2], [mv.value, mv.F, mv.df1, mv.df2], 'row 1 against statsmodels multivariate_stats');
    near(r.tests[0].pF, mv.p, 'row 1 p', 1e-7);
  });
}

test('cancor: invariants (symmetric in the two sets, variates of variance 1, uncorrelated within a set)', () => {
  const c = ref.cancor[1], a = cc.cancor(c.X, c.Y), b = cc.cancor(c.Y, c.X);
  near(a.correlations, b.correlations, 'swap: correlations');
  a.tests.forEach((t, i) => near([t.wilks, t.F, t.df2, t.chi2], [b.tests[i].wilks, b.tests[i].F, b.tests[i].df2, b.tests[i].chi2], 'swap: tests'));
  const n = a.n, k = a.k;
  for (const S of [a.xScores, a.yScores]) for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    const v = S.reduce((s, row) => s + row[i] * row[j], 0) / (n - 1);
    near(v, i === j ? 1 : 0, 'score covariance', 1e-10);
  }
  for (let i = 0; i < k; i++) {
    const v = a.xScores.reduce((s, row, t) => s + row[i] * a.yScores[t][i], 0) / (n - 1);
    near(v, a.correlations[i], 'corr(U_i, V_i)', 1e-10);
  }
  // Rescaling a variable changes only its raw coefficient; correlations and tests stay.
  const X2 = c.X.map(row => [row[0] * 1000, row[1], row[2] - 7]);
  const d = cc.cancor(X2, c.Y);
  near(d.correlations, a.correlations, 'scale invariance', 1e-10);
  near(d.xStandardised, a.xStandardised, 'standardised coefficients unchanged', 1e-8);
  // With p = 1 the single canonical correlation is the multiple correlation R.
  const one = cc.cancor(c.X, c.Y.map(row => [row[0]]));
  assert.equal(one.k, 1);
  assert.equal(one.tests[0].exact, true);
});

test('cancor: experimental units (larvae in cages): rows of one cage are averaged with a warning, n is the cages', () => {
  const c = ref.cancor[0];
  // 3 larvae per cage: each cage's values repeated with small within-cage noise that averages to 0.
  const X = [], Y = [], cage = [];
  c.X.forEach((row, i) => [-1, 0, 1].forEach(e => { X.push(row.map(v => v + 0.01 * e)); Y.push(c.Y[i].map(v => v - 0.02 * e)); cage.push('cage ' + (i + 1)); }));
  const r = cc.cancor(X, Y, { unit: cage });
  assert.equal(r.n, c.X.length);
  assert.ok(r.warnings.includes('rows_averaged_within_units'));
  near(r.correlations, c.correlations, 'averaged cages give the cage-level answer', 1e-9);
  near(r.tests[0].df2, c.tests[0].df2, 'df from cages, not larvae');
  // Without the unit labels the larvae would be counted as 90 units: the df would differ.
  assert.notEqual(cc.cancor(X, Y).n, r.n);
  // One row per unit: no warning
  assert.deepEqual(cc.cancor(c.X, c.Y, { unit: c.X.map((_, i) => i) }).warnings, []);
});

test('cancor: bad input is refused', () => {
  const c = ref.cancor[0];
  const bads = [
    () => cc.cancor(c.X, c.Y.slice(1)), () => cc.cancor([], c.Y), () => cc.cancor(c.X.map((r, i) => (i ? r : [NaN, ...r.slice(1)])), c.Y),
    () => cc.cancor(c.X.map(r => [...r, 'a']), c.Y), () => cc.cancor(c.X.map(r => [...r, 3]), c.Y),
    () => cc.cancor(c.X.map(r => [...r, r[0] + r[1]]), c.Y), () => cc.cancor(c.X.slice(0, 7), c.Y.slice(0, 7)),
    () => cc.cancor(c.X, c.Y, { unit: c.X.map(() => 'one') }), () => cc.cancor(c.X, c.Y, { unit: c.X.map((_, i) => (i ? i : null)) }),
    () => cc.cancor(c.X, c.Y, { unit: [1, 2] }), () => cc.cancor(c.X, c.X.map(r => [r[0] * 2, r[1]])),
    () => cc.cancor(c.X, c.Y, 'x'),
  ];
  bads.forEach((f, i) => assert.throws(f, /^TypeError: cancor: /, 'case ' + i));
  assert.throws(() => createCancor({}), /cancor: /);
});
