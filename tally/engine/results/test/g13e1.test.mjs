// G13-E1 (11 Dec 2026): quasi-Poisson and negative binomial intervals for a rate over units (13.5, poissonrate), Stuart-Maxwell
// with empty categories dropped (13.9, symmetry), RERI by MOVER (13.16, reri). References: refs-e1.json, made by
// tally/docs/jobs/g13-e1/make_refs_e1.py (statsmodels GLM, sympy and mpmath for NB2, numpy, SciPy), after the engine's own answers
// (tally/docs/jobs/g13-e1/engine-answers.json) were committed. Tolerance 1e-8 relative (1e-6 for the fitted-rows RERI case).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-e1.json', import.meta.url), 'utf8'));
const A = await load();
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(Math.abs(want), 1e-12), `${what}: ${got} vs ${want}`);
const at = (o, path) => path.reduce((a, k) => a[k], o);
const RATE = { 'quasi dispersion': ['quasiPoisson', 'dispersion'], 'quasi rate': ['quasiPoisson', 'rate', 'estimate'], 'quasi seLog': ['quasiPoisson', 'seLog'],
  'quasi rate lower (normal)': ['quasiPoisson', 'rate', 'ci', 0], 'quasi rate upper (normal)': ['quasiPoisson', 'rate', 'ci', 1],
  'quasi rate lower (t)': ['quasiPoisson', 'rate', 'ciT', 0], 'quasi rate upper (t)': ['quasiPoisson', 'rate', 'ciT', 1], 'quasi count upper (t)': ['quasiPoisson', 'count', 'ciT', 1],
  'NB alpha': ['negativeBinomial', 'alpha'], 'NB rate': ['negativeBinomial', 'rate', 'estimate'], 'NB seLog': ['negativeBinomial', 'seLog'], 'NB logLik': ['negativeBinomial', 'logLik'],
  'NB rate lower': ['negativeBinomial', 'rate', 'ci', 0], 'NB rate upper': ['negativeBinomial', 'rate', 'ci', 1] };

test('13.5 rate over units: quasi-Poisson and NB2 equal statsmodels GLM and the sympy/mpmath likelihood', () => {
  for (const c of REF.rate) {
    const g = A.poissonrate(c.input, { level: c.level });
    assert.equal(g.ok, true, c.name);
    for (const [k, w] of Object.entries(c.want)) if (RATE[k]) near(at(g, RATE[k]), w, c.tol[k], `${c.name} ${k}`);
    if (c.null) { assert.equal(g.overdispersionReason, c.null); assert.equal(g.quasiPoisson, null); assert.equal(g.negativeBinomial, null); }
    if (c.quasiNull) { assert.equal(g.quasiPoisson, null); assert.equal(g.quasiPoissonReason, c.quasiNull); }
    if (c.nbNull) { assert.equal(g.negativeBinomial, null); assert.equal(g.negativeBinomialReason, c.nbNull); }
  }
});

test('13.5 rate over units: existing exact fields are those of the totals; a single count gets no new field; refusals', () => {
  const u = A.poissonrate({ events: [3, 9, 1], time: [2, 3, 1] }), s = A.poissonrate({ events: 13, time: 6 });
  for (const k of ['count', 'rate', 'events', 'time', 'assumes', 'counts']) assert.deepEqual(u[k], s[k], k);
  for (const k of ['quasiPoisson', 'negativeBinomial', 'overdispersionReason']) assert.equal(k in s, false, k);
  assert.equal(A.poissonrate({ events: [1, 2], time: [1] }).reason, 'bad_time');
  assert.equal(A.poissonrate({ events: [1, -2], time: [1, 1] }).reason, 'bad_counts');
  assert.equal(A.poissonrate({ events: [], time: [] }).reason, 'bad_counts');
  assert.equal(A.poissonrate({ events: [1, 2], time: [1, 0] }).reason, 'bad_time');
  assert.equal(A.poissonrate({ events: [4, 6] }).quasiPoisson.df, 1);
  const w = A.poissonrate({ events: [3, 9, 1, 12, 5], time: [10, 12, 8, 11, 9] });
  assert.ok(w.quasiPoisson.rate.ciT[0] < w.quasiPoisson.rate.ci[0] && w.quasiPoisson.rate.ciT[1] > w.quasiPoisson.rate.ci[1]);
});

test('13.9 Stuart-Maxwell: categories with no movement are dropped; statistic, df and P equal numpy and statsmodels on the reduced table', () => {
  for (const c of REF.symmetry) {
    const g = A.symmetry(c.table);
    if (c.refused) { assert.equal(g.reason, c.refused); continue; }
    near(g.stuartMaxwell.statistic, c.want.statistic, 1e-8, `${c.name} statistic`); near(g.stuartMaxwell.p, c.want.p, 1e-8, `${c.name} p`);
    assert.equal(g.stuartMaxwell.df, c.want.df);
  }
  const g = A.symmetry([[10, 0, 3], [0, 8, 0], [6, 0, 12]]);
  assert.deepEqual(g.stuartMaxwellDropped, [1]); assert.equal(g.stuartMaxwellCategories, 2); assert.equal(g.bowker.df, 3);
  const f = A.symmetry([[20, 5, 2], [3, 15, 6], [1, 4, 18]]);   // nothing to drop: the same fields as before
  assert.equal('stuartMaxwellDropped' in f, false); assert.equal(f.stuartMaxwell.df, 2);
  assert.equal(A.symmetry([[4, 0, 0], [0, 5, 0], [0, 0, 7]]).reason, 'no_pairs_off_the_diagonal');
});

test('13.16 RERI: the MOVER interval (Zou 2008) equals the formula in NumPy; delta interval unchanged beside it', () => {
  for (const c of REF.reri) {
    const g = A.reri(c.rows ? c.rows : c.input, { level: c.level });
    assert.equal(g.ok, true, c.name);
    if (c.null) { assert.equal(g.reriMover, null); assert.equal(g.reriMoverReason, c.null); continue; }
    const m = g.reriMover, tol = c.tol.RERI;
    near(m.estimate, c.want.RERI, tol, `${c.name} RERI`); near(m.interval[0], c.want['MOVER lower'], tol, `${c.name} lower`); near(m.interval[1], c.want['MOVER upper'], tol, `${c.name} upper`);
    ['r12', 'r13', 'r23'].forEach((k, i) => near(m.correlations[i], c.want[k], tol, `${c.name} ${k}`));
    assert.equal(m.method, 'mover_zou_2008');
    near(m.estimate, g.reri.estimate, 1e-12, 'same estimate as the delta method');
  }
  const g = A.reri({ estimates: { a: 0.5, b: 0.4, ab: 0.6 }, covariance: [[0.04, 0.01, -0.02], [0.01, 0.05, -0.02], [-0.02, -0.02, 0.09]] });
  near(g.reri.interval[0], -0.2152765429264858, 1e-12, 'delta lower unchanged'); near(g.reri.interval[1], 4.897562746919817, 1e-12, 'delta upper unchanged');
});
