// Step 0 of job dixon-noec (26 Nov 2026): tests of the existing code that dixon.mjs and noec.mjs build on, written
// and run before the new code. Nothing here calls the new files.
//   1. Dixon's r10 in basic.mjs ('outliers', method 'dixon') against refs-dixon.json: critical values from an
//      independent integral of the ratio's distribution (docs/jobs/dixon-noec/make_refs_dixon.py), ratios from NumPy.
//   2. Dunnett's distribution (distributions/module/tally_mvt.mjs: dunnett_adjust, dunnett_quantile) against a
//      two-dimensional integral in SciPy (docs/jobs/dixon-noec/make_refs_noec.py; scipy.stats.dunnett agrees with
//      that integral within its own Monte Carlo error, asserted in the script).
//   3. Jonckheere-Terpstra (ranks/trend.mjs) against a full listing of arrangements and the normal approximation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { load as loadMvt, dunnett_lambdas } from '../../distributions/module/tally_mvt.mjs';
import { load as loadRanks } from '../../ranks/index.mjs';

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const DX = read('./refs-dixon.json'), NX = read('./refs-noec.json');
const A = await load(), M = await loadMvt(), R = await loadRanks();
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${what}: ${got} vs ${want}`);

test('existing r10: every critical value, n = 3 to 30, equals the independent integral to 5 places', () => {
  for (const a of ['0.1', '0.05', '0.01']) for (let n = 3; n <= 30; n++) {
    const g = A.outliers(Array.from({ length: n }, (_, i) => i * i), { method: 'dixon', alpha: Number(a) }).groups[0];
    near(g.critical, DX.table.r10[a][n - 3], 5.0000001e-6, `n ${n} alpha ${a}`);
  }
});

test('existing r10: the ratio at each end and the flags, every reference data set', () => {
  let seen = 0;
  for (const [name, c] of Object.entries(DX.cases)) for (const a of ['0.1', '0.05', '0.01']) {
    const r = A.outliers(c.data, { method: 'dixon', alpha: Number(a) }), w = c.ratios.r10, crit = w.critical[a];
    assert.ok(r.ok, name + ' ' + r.reason);
    const g = r.groups[0];
    near(g.qLow, w.low, 1e-12, name + ' low'); near(g.qHigh, w.high, 1e-12, name + ' high'); near(g.critical, crit, 1e-12, name + ' critical');
    assert.deepEqual(g.flags.map(f => f.end).sort(), [w.high > crit ? 'high' : null, w.low > crit ? 'low' : null].filter(Boolean).sort(), name + ' flags at ' + a);
    seen++;
  }
  assert.ok(seen > 100);
});

test('existing Dunnett distribution: adjusted P (two-sided, greater, less) and critical values as the integral', () => {
  for (const c of NX.existing.dunnett) {
    const lam = dunnett_lambdas(c.n0, c.n);
    for (const alt of ['two-sided', 'greater', 'less']) {
      const p = M.dunnett_adjust(c.t, lam, c.df, alt);
      p.forEach((v, i) => near(v, c.p[alt][i], 1e-8, `n0 ${c.n0} ${alt} t ${c.t[i]}`));
    }
    near(M.dunnett_quantile(0.95, lam, c.df, 2), c.critical['two-sided'], 1e-7, 'two-sided critical');
    near(M.dunnett_quantile(0.95, lam, c.df, 1), c.critical['one-sided'], 1e-7, 'one-sided critical');
  }
});

test('existing Jonckheere-Terpstra: statistic, exact P by full listing, normal approximation with ties', () => {
  for (const c of NX.existing.jonckheere) {
    if (c.exact) {
      const e = R.jonckheere(c.groups, { method: 'exact' });
      assert.equal(e.statistic, c.exact.statistic);
      near(e.pLess, c.exact.pLess, 1e-12, 'exact pLess'); near(e.pGreater, c.exact.pGreater, 1e-12, 'exact pGreater'); near(e.p, c.exact.p, 1e-12, 'exact p');
    }
    const z = R.jonckheere(c.groups, { method: 'normal' });
    assert.equal(z.statistic, c.normal.statistic);
    near(z.mean, c.normal.mean, 1e-12, 'mean'); near(z.variance, c.normal.variance, 1e-10, 'variance'); near(z.z, c.normal.z, 1e-12, 'z');
    near(z.pLess, c.normal.pLess, 1e-12, 'pLess'); near(z.pGreater, c.normal.pGreater, 1e-12, 'pGreater'); near(z.p, c.normal.p, 1e-12, 'p');
  }
});
