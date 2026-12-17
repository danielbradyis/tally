// Cross-check of engine/gee for AR(1) and unstructured working correlations and the joint Wald test (gee.wald),
// against R (xcheck_gee.R; stored output xcheck-gee.json): the correlation is held at the engine's value
// (geepack and gee have no estimator matching the engine's moment rule), then coefficients, dispersion, naive,
// Liang-Zeger and Mancl-DeRouen covariances and the Wald F come from a base-R solution of the estimating equation,
// geepack::geeglm (corstr "fixed") and gee::gee (corstr "fixed") where they run (contiguous positions only).
// geepack divides the dispersion by N, not N - p, so its dispersion and naive covariance are not compared.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGee } from '../gee.mjs';

const here = p => new URL(p, import.meta.url);
const refs = new Map(JSON.parse(readFileSync(here('refs.json'), 'utf8')).cases.map(c => [c.id, c]));
const X = JSON.parse(readFileSync(here('xcheck-gee.json'), 'utf8')).cases;
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const gee = createGee({ la, dist: await loadDist() });
const close = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const closeAll = (got, want, rel, what) => (Array.isArray(want) ? want.forEach((w, i) => closeAll(got[i], w, rel, `${what}[${i}]`)) : close(got, want, rel, what));

for (const x of X) {
  test(`GEE ${x.id}: coefficients, dispersion, covariances and Wald F against base R, geepack and gee at the engine's correlation`, () => {
    const c = refs.get(x.id), md = gee.fit(c.model, c.data), lz = gee.fit({ ...c.model, variance: 'LZ' }, c.data);
    assert.ok(md.ok && lz.ok, md.reason || lz.reason);
    closeAll(md.alpha, x.alphaEngine, 1e-8, 'alpha as held in R');   // R holds refs.json's alpha, which matches the engine to 1e-9
    const B = x.baseR;
    closeAll(md.coefficients, B.coefficients, 1e-8, 'coefficients (base R)');
    close(md.dispersion, B.dispersion, 1e-7, 'dispersion (base R)');
    closeAll(md.covNaive, B.covNaive, 1e-6, 'naive (base R)'); closeAll(md.covLZ, B.covLZ, 1e-6, 'LZ (base R)'); closeAll(md.covMD, B.covMD, 1e-6, 'MD (base R)');
    if (x.geepack && x.geepack.coefficients) {   // jsonlite writes R's NULL (not run) as {}
      closeAll(md.coefficients, x.geepack.coefficients, 1e-8, 'coefficients (geepack)'); closeAll(md.covLZ, x.geepack.covLZ, 1e-6, 'LZ (geepack)'); }
    if (x.gee && x.gee.coefficients) {
      closeAll(md.coefficients, x.gee.coefficients, 1e-8, 'coefficients (gee)'); close(md.dispersion, x.gee.scale, 1e-7, 'dispersion (gee)');
      closeAll(md.covLZ, x.gee.robust, 1e-6, 'LZ (gee)'); closeAll(md.covNaive, x.gee.naive, 1e-6, 'naive (gee)');
    }
    const wm = gee.wald(md, B.waldMD.rows), wl = gee.wald(lz, B.waldMD.rows);
    assert.ok(wm.ok && wl.ok);
    close(wm.wald, B.waldMD.W, 1e-6, 'W (MD)'); close(wm.statistic, B.waldMD.F, 1e-6, 'F (MD)'); assert.equal(wm.df2, B.waldMD.df2); close(wm.pValue, B.waldMD.p, 1e-6, 'P (MD)');
    close(wl.wald, B.waldLZ.W, 1e-6, 'W (LZ)'); assert.equal(wl.df2, B.waldLZ.df2); close(wl.pValue, B.waldLZ.p, 1e-6, 'P (LZ)');
  });
}
