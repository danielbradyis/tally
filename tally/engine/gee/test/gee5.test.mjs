// engine/gee round 5: columns on very different scales. The rank test (tol 1e-7) and every solve run on unit-length
// columns, as ../lm. References: test/refs-gee5.json from test/make_refs_gee5.R (R 4.3.3, gee 4.13-30, geepack 1.3.13,
// seed 20261123). Tolerances, relative per entry (no absolute floor, so a rescaled entry 1e-22 is held to the same
// relative standard): coefficients 1e-7, everything else 1e-6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGee } from '../gee.mjs';
import { createLm } from '../../lm/lm.mjs';

const here = (p) => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('refs-gee5.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist();
const gee = createGee({ la, dist }), lm = createLm({ la, dist });
// Per-entry relative (one fit holds numbers 1e20 apart, so a floor tied to the largest entry would hide the small ones).
const closeAll = (got, want, rel, what) => {
  const flat = [want].flat(2), g = [got].flat(2);
  assert.equal(g.length, flat.length, what + ' length');
  flat.forEach((w, i) => assert.ok(Number.isFinite(g[i]) && Math.abs(g[i] - w) <= rel * Math.abs(w), `${what}[${i}]: ${g[i]} vs ${w}`));
};
const modelOf = (c) => ({ response: 'y', terms: [['arm'], ['x']], cluster: 'id', family: c.family, link: c.link, correlation: c.correlation });

test('the reference file holds 7 scaled cases and 6 aliasing designs', () => { assert.equal(ref.cases.length, 7); assert.equal(ref.alias.designs.length, 6); });

for (const c of ref.cases) {
  test(`GEE ${c.id}: a column ${c.k} times the others fits and matches gee and geepack`, () => {
    const f = gee.fit(modelOf(c), c.data);
    assert.ok(f.ok, f.reason);
    closeAll(f.coefficients, c.gee.coefficients, 1e-7, 'coefficients (gee)');
    closeAll(f.coefficients, c.geepack.coefficients, 1e-7, 'coefficients (geepack)');
    if (c.correlation === 'exchangeable') closeAll(f.alpha, c.gee.alpha, 1e-6, 'alpha (gee)');
    closeAll(f.dispersion, c.gee.scale, 1e-6, 'dispersion (gee)');
    closeAll(f.covLZ, c.gee.robust, 1e-6, 'LZ (gee)'); closeAll(f.covNaive, c.gee.naive, 1e-6, 'naive (gee)');
    closeAll(f.covLZ, c.geepack.covLZ, 1e-6, 'LZ (geepack)');
    closeAll(f.seLZ, c.gee.robust.map((r, j) => Math.sqrt(r[j])), 1e-6, 'SE LZ (gee)');
  });
}

test('rescaling a column rescales its coefficient and covariances exactly; statistics, P and df do not move', () => {
  const c = ref.cases.find((k) => k.id === 'binary.4e8');
  for (const variance of ['MD', 'KC', 'FG', 'KCMD', 'LZ']) {
    const a = gee.fit({ ...modelOf(c), variance }, c.data);
    const b = gee.fit({ ...modelOf(c), variance }, { ...c.data, x: c.data.x.map((v) => v / c.k) });
    assert.ok(a.ok && b.ok);
    const D = [1, 1, 1 / c.k];
    closeAll(a.coefficients, b.coefficients.map((v, j) => v * D[j]), 1e-9, variance + ' coefficients');
    for (const k of ['cov', 'covNaive', 'covLZ', 'covMD', 'covKC', 'covKCMD', 'covFG']) closeAll(a[k], b[k].map((r, j) => r.map((v, l) => v * D[j] * D[l])), 1e-8, variance + ' ' + k);
    for (const k of ['se', 'lower', 'upper']) closeAll(a[k], b[k].map((v, j) => v * D[j]), 1e-8, variance + ' ' + k);
    for (const k of ['statistic', 'pValues', 'dfEach']) closeAll(a[k], b[k], 1e-8, variance + ' ' + k);
    for (const k of ['alpha', 'dispersion', 'maxLeverage', 'qic', 'cic']) closeAll(a[k], b[k], 1e-8, variance + ' ' + k);
    // A Wald test of one coefficient in original units equals the squared t (and FG's d is that contrast's d).
    const w = gee.wald(a, [[0, 0, 1]]);
    assert.ok(w.ok); closeAll(w.statistic, a.statistic[2] ** 2, 1e-8, variance + ' wald');
    if (variance === 'FG') closeAll(w.df2, a.dfEach[2], 1e-10, 'FG wald d');
    const w2 = gee.wald(a, [[0, 0, 1]], [a.coefficients[2]]);
    closeAll(w2.statistic + 1, 1, 1e-10, variance + ' wald at the estimate');
  }
});

test('an exactly aliased column is refused at any scale; a near-aliased one agrees with lm and R either side of 1e-7', () => {
  const A = ref.alias;
  for (const g of A.designs) {
    const data = { id: A.id, arm: A.arm, y: A.y, x: g.x, x3: g.x3 };
    const model = { response: 'y', terms: [['arm'], ['x'], ['x3']] };
    const f = gee.fit({ ...model, cluster: 'id', family: 'gaussian', correlation: 'exchangeable' }, data);
    const l = lm.fit(model, data);
    const what = `e ${g.e}, k ${g.k}`;
    assert.equal(l.rank, g.rRank, 'lm rank vs R ' + what);
    if (g.rRank === 4) assert.ok(f.ok, f.reason + ' ' + what);
    else assert.equal(f.reason, 'rank-lost', what);
  }
});
