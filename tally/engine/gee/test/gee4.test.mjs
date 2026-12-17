// Round 4: Fay-Graubard (2001) bias-corrected sandwich with its d-tilde df, the average of Kauermann-Carroll and
// Mancl-DeRouen (Ford and Westgate 2017), and the unequal-cluster-size warning, against R (make_refs_gee4.R; stored
// output refs-gee4.json): base R written from the papers, gee::gee, saws::saws (method d5) and geesmv (variances).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGee, UNEQUAL_SIZES_CV, UNEQUAL_SIZES_MAX_G } from '../gee.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('refs-gee4.json'), 'utf8')).cases;
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const gee = createGee({ la, dist: await loadDist() });
// Tolerance 1e-8 relative (1e-12 floor) for every number against base R, saws and geesmv; coefficients and alpha 1e-8.
const TOL = 1e-8;
const close = (got, want, what, rel = TOL) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const closeAll = (got, want, what, rel) => (Array.isArray(want) ? want.forEach((w, i) => closeAll(got[i], w, `${what}[${i}]`, rel)) : close(got, want, what, rel));
const modelOf = (c, variance) => ({ response: 'y', terms: [['arm'], ['x']], cluster: 'id', family: c.family, correlation: c.correlation, variance, fgBound: c.fgBound });
const diag = (M) => M.map((r, j) => r[j]);

for (const c of R) {
  test(`GEE ${c.id}: FG and KCMD against base R, saws, geesmv`, () => {
    const B = c.baseR;
    const f = gee.fit(modelOf(c, 'FG'), c.data), k = gee.fit(modelOf(c, 'KCMD'), c.data);
    assert.ok(f.ok && k.ok, f.reason ?? k.reason);
    closeAll(f.coefficients, B.coefficients, 'coefficients'); close(f.alpha, B.alpha, 'alpha', 1e-8); close(f.dispersion, B.dispersion, 'dispersion');
    closeAll(f.coefficients, c.gee.coefficients, 'coefficients (gee)', 1e-7); close(f.alpha, c.gee.alpha, 'alpha (gee)', 1e-6);
    closeAll(f.covMD, B.covMD, 'MD'); closeAll(f.covKC, B.covKC, 'KC'); closeAll(f.covLZ, B.covLZ, 'LZ');
    closeAll(f.covFG, B.covFG, 'FG'); closeAll(f.cov, B.covFG, 'cov FG'); closeAll(f.dfEach, B.dfFG, 'df FG');
    assert.ok(Number.isNaN(f.df));
    closeAll(f.se, B.fg.se, 'se FG'); closeAll(f.pValues, B.fg.p, 'P FG'); closeAll(f.lower, B.fg.lower, 'lower FG'); closeAll(f.upper, B.fg.upper, 'upper FG');
    closeAll(f.covFG, c.saws.covFG, 'FG (saws)'); closeAll(f.dfEach, c.saws.dfFG, 'df FG (saws)');
    closeAll(k.covKCMD, B.covKCMD, 'KCMD'); closeAll(k.cov, B.covKCMD, 'cov KCMD'); assert.equal(k.df, B.df);
    closeAll(k.se, B.kcmd.se, 'se KCMD'); closeAll(k.pValues, B.kcmd.p, 'P KCMD'); closeAll(k.lower, B.kcmd.lower, 'lower KCMD'); closeAll(k.upper, B.kcmd.upper, 'upper KCMD');
    close(f.clusterSizeCV, B.clusterSizeCV, 'cluster size CV');
    assert.equal(f.warnings.includes('unequal-cluster-sizes'), B.clusterSizeCV > UNEQUAL_SIZES_CV && f.clusters < UNEQUAL_SIZES_MAX_G);
    // geesmv refits with gee's default tolerance (1e-3), so with an estimated alpha it agrees only to about 1e-3; under
    // independence its FG and MD agree to 1e-8. Its KC takes eigen(I - H_ii) with t(vectors), the inverse root only
    // when I - H_ii is symmetric (Gaussian independence), so KC is compared there alone (NOTES.md, round 4).
    if (c.geesmv) {
      const r = c.correlation === 'independence' ? TOL : 1e-3;
      closeAll(diag(f.covFG), c.geesmv.varFG, 'FG (geesmv)', r); closeAll(diag(f.covMD), c.geesmv.varMD, 'MD (geesmv)', r);
      if (c.family === 'gaussian' && c.correlation === 'independence') closeAll(diag(f.covKC), c.geesmv.varKC, 'KC (geesmv)');
    }
  });
}

const lev = R.find((c) => c.id === 'gauss.exch.G8.leverage.b0.75');
test('FG: the bound b binds on a high-leverage cluster and changes the covariance', () => {
  const at = (b) => gee.fit({ ...modelOf(lev, 'FG'), fgBound: b }, lev.data);
  assert.ok(at(0.75).covFG[2][2] < 0.5 * at(0.999).covFG[2][2]);
  assert.throws(() => at(1), /fgBound/); assert.throws(() => at(0), /fgBound/);
  assert.equal(gee.fit({ ...modelOf(lev, 'FG'), fgBound: undefined }, lev.data).fgBound, 0.75);
});

test('FG wald: one row uses that contrast\'s d; more rows are refused', () => {
  const f = gee.fit(modelOf(lev, 'FG'), lev.data);
  const w = gee.wald(f, [[0, 1, 0]]);
  assert.ok(w.ok); close(w.df2, f.dfEach[1], 'wald df'); close(w.statistic, f.statistic[1] ** 2, 'F = t^2'); close(w.pValue, f.pValues[1], 'P');
  const v = gee.wald(f, [[0, 1, 0], [0, 0, 1]]);
  assert.equal(v.ok, false); assert.equal(v.reason, 'fg-joint-test');
  const k = gee.fit(modelOf(lev, 'KCMD'), lev.data), wk = gee.wald(k, [[0, 1, 0], [0, 0, 1]]);
  assert.ok(wk.ok); assert.equal(wk.df2, k.clusters - k.p);
  assert.equal(gee.wald(structuredClone(f), [[0, 1, 0]]).reason, 'fg-df-unavailable');   // a copied fit loses fgDf
  assert.ok(!gee.fit(modelOf(R[0], 'FG'), R[0].data).warnings.includes('fg-df-undefined'));
});

test('FG: no P or interval for a coefficient whose d is not defined (dropping a cluster loses rank)', () => {
  // x is non-zero in one cluster only: leaving that cluster out makes the information singular.
  const c = R.find((x) => x.id === 'gauss.ind.G12.equal.b0.75'), data = { ...c.data, x: c.data.x.map((v, i) => (c.data.id[i] === 1 ? v : 0)) };
  const f = gee.fit({ ...modelOf(c, 'FG'), fgBound: 0.75 }, data);
  assert.ok(f.ok, f.reason); assert.ok(f.dfEach.every(Number.isNaN)); assert.ok(f.pValues.every(Number.isNaN)); assert.ok(f.lower.every(Number.isNaN));
  assert.ok(f.warnings.includes('fg-df-undefined'));
});

test('unequal-cluster-sizes: sample CV of cluster sizes against the threshold; equal sizes give 0', () => {
  const c = R.find((x) => x.id === 'gauss.ind.G12.equal.b0.75'), f = gee.fit(modelOf(c, 'MD'), c.data);
  assert.equal(f.clusterSizeCV, 0); assert.ok(!f.warnings.includes('unequal-cluster-sizes'));
  // sizes 2, 2, 2, 2, 2, 10: mean 3.33, sample SD 3.27, CV 0.98
  const id = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, ...Array(10).fill(6)];
  const g = gee.fit({ response: 'y', terms: [['x']], cluster: 'id', family: 'gaussian', correlation: 'exchangeable' }, { id, x: id.map((_, i) => Math.sin(i)), y: id.map((v, i) => Math.cos(3 * i) + v / 5) });
  assert.ok(g.ok, g.reason); close(g.clusterSizeCV, Math.sqrt(((2 - 10 / 3) ** 2 * 5 + (10 - 10 / 3) ** 2) / 5) / (10 / 3), 'CV', 1e-12);
  assert.ok(g.warnings.includes('unequal-cluster-sizes'));
  // 50 clusters (the limit) with the same CV: no warning, CV still returned
  const id50 = Array.from({ length: 50 }, (_, k) => Array(k % 6 === 5 ? 10 : 2).fill(k + 1)).flat();
  const h = gee.fit({ response: 'y', terms: [['x']], cluster: 'id', family: 'gaussian', correlation: 'exchangeable' }, { id: id50, x: id50.map((_, i) => Math.sin(i)), y: id50.map((v, i) => Math.cos(3 * i) + (v % 7) / 5) });
  assert.ok(h.ok, h.reason); assert.ok(h.clusterSizeCV > UNEQUAL_SIZES_CV); assert.ok(!h.warnings.includes('unequal-cluster-sizes'));
});

test('validated: FG, KCMD and KC are reference only where R checked them', () => {
  const c = R.find((x) => x.id === 'binom.exch.G16.unequal.b0.75');
  for (const v of ['FG', 'KCMD', 'KC']) {
    const f = gee.fit(modelOf(c, v), c.data);
    assert.equal(f.validated, 'reference'); assert.ok(!['covFG', 'covKCMD', 'covKC'].some((x) => f.unvalidated.includes(x)));
    const a = gee.fit({ ...modelOf(c, v), correlation: 'ar1' }, c.data);
    assert.equal(a.validated, 'selfOnly'); assert.ok(a.unvalidatedBecause.includes(v === 'KC' ? 'kauermann-carroll' : 'variance-' + v)); assert.ok(a.unvalidated.includes('covFG') && a.unvalidated.includes('covKC'));
    const d = gee.fit({ ...modelOf(c, v), dispersion: 'fixed' }, c.data);
    assert.ok(d.unvalidatedBecause.includes(v === 'KC' ? 'kauermann-carroll' : 'variance-' + v));
  }
});
