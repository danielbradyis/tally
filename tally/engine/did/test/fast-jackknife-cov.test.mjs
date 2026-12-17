// did-14: the exact fast jackknife with covariates (covPiece in did.mjs: Sherman-Morrison downdate of the comparison-unit
// regression; for doubly robust, Newton refit of the propensity score from the full fit) against the refit jackknife
// computed here from the public interface (attGt without each unit, same options). Equal to 1e-10 (relative) on panels
// of 20 to 200 units, both estimators, one to three covariates (time-invariant and time-varying, one tied to treatment),
// both control groups, weights, anticipation, universal base, no never-treated unit; every aggregate and the cells.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { did } from './ref.mjs';
import { covData } from './cov-data.mjs';
import { cpuNow, scaledCpu } from '../../ranks/test/timing.mjs';

const near = (a, b, tol = 1e-10) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const drop = (d, id) => { const k = d.id.map((v) => v !== id), p = (a) => a.filter((_, i) => k[i]); const o = { id: p(d.id), t: p(d.t), y: p(d.y), g: p(d.g) }; if (d.w) o.w = p(d.w); if (d.x) o.x = Object.fromEntries(Object.entries(d.x).map(([k, a]) => [k, p(a)])); return o; };
function refitJk(d, opts, est) {
  const ids = [...new Set(d.id)], G = ids.length, loo = ids.map((id) => est(did.attGt(drop(d, id), opts)));
  return loo[0].map((_, k) => {
    const v = loo.map((r) => r[k]), m = v.reduce((s, x) => s + x, 0) / G, J = v.map((x) => Math.sqrt(G * (G - 1)) * (x - m));
    const a = J.reduce((s, x) => s + x * x, 0), b = J.reduce((s, x) => s + x ** 4, 0);
    return { se: Math.sqrt(a) / G, df: Math.min(G - 1, b > 0 ? a * a / b : G) };
  });
}
const aggEst = (type) => (f) => { const a = did.aggregate(f, type, { smallSample: false, bootstrap: false }); return [a.overall.att, ...(a.items ?? []).map((it) => it.att)]; };
const gtEst = (f) => did.groupTime(f, { smallSample: false, bootstrap: false }).cells.map((c) => c.att);
const cases = [
  [20, 'k5two', {}, {}], [50, 'k5one', { k: 1 }, { controlGroup: 'nevertreated' }], [80, 'uneq3_15', { weights: true }, {}],
  [120, 'c5', { k: 3 }, {}], [150, 'c10', { weights: true }, { anticipation: 1 }], [200, 'k3two', {}, { basePeriod: 'universal' }],
  [60, 'k5two', { noNever: true }, {}], [200, 'c4', { weights: true }, { controlGroup: 'nevertreated' }],
];
for (const estMethod of ['reg', 'dr']) for (const [n, design, dopt, o] of cases) {
  const opts = { ...o, estMethod };
  test('fast jackknife with covariates equals the refit jackknife: ' + n + ' units, ' + design + ' ' + JSON.stringify({ ...dopt, ...opts }), () => {
    const d = covData(n, design, 700 + n, dopt), fit = did.attGt(d, opts);
    assert.ok(fit.ok !== false && fit.looCells?.length === fit.cells.length, 'fit with the fast pieces');
    for (const type of ['simple', 'group', 'dynamic', 'calendar']) {
      const a = did.aggregate(fit, type, { smallSample: 'jackknife', bootstrap: false });
      assert.equal(a.inference.method, 'jackknife-t', type + ' ' + JSON.stringify(a.inference));
      const ref = refitJk(d, opts, aggEst(type)), got = [a.overall, ...(a.items ?? [])];
      got.forEach((x, k) => { assert.ok(near(x.se, ref[k].se), type + ' se ' + k + ': ' + x.se + ' vs ' + ref[k].se); assert.ok(near(x.df, ref[k].df, 1e-8), type + ' df ' + k); });
    }
    const gt = did.groupTime(fit, { smallSample: 'jackknife', bootstrap: false }), ref = refitJk(d, opts, gtEst);
    gt.cells.forEach((c, k) => assert.ok(near(c.se, ref[k].se), 'cell ' + c.g + ':' + c.t + ': ' + c.se + ' vs ' + ref[k].se));
  });
}
test('a unit the comparison regression cannot lose (leverage 1: 4 comparison units, 3 covariates and the intercept) is refitted, so the jackknife is undefined as with refits', () => {
  for (const estMethod of ['reg', 'dr']) {
    const a = did.aggregate(did.attGt(covData(200, 'c4', 900, { weights: true, k: 3 }), { controlGroup: 'nevertreated', estMethod }), 'simple', { smallSample: 'jackknife', bootstrap: false });
    assert.deepEqual([a.inference.reason, a.inference.unit, a.inference.detail], ['jackknife-undefined', '197', 'no-cells'], estMethod);
  }
});
test('timings: outcome regression at 10,000 units and doubly robust at 1,000 (2 covariates, 10 cells, 999-draw band)', () => {
  for (const [n, estMethod, limit] of [[10000, 'reg', 4000], [1000, 'dr', 8000]]) {
    const d = covData(n, 'k5two', 5), t0 = cpuNow();
    const a = did.aggregate(did.attGt(d, { estMethod }), 'dynamic', { draws: 999, seed: 1 });
    const ms = cpuNow() - t0;   // CPU time of this process, not the wall clock: a busy machine must not fail a correct run (timing.mjs)
    assert.equal(a.inference.method, 'jackknife-t'); assert.ok(Number.isFinite(a.overall.lower) && Number.isFinite(a.items[0].bandLower));
    assert.ok(ms < scaledCpu(limit), estMethod + ' took ' + ms.toFixed(0) + ' ms');   // measured 1.4 s and 2.2 s here; the limit allows a slow CI machine
    console.log('# ' + n + ' units, ' + estMethod + ', attGt + dynamic aggregate with jackknife and band: ' + ms.toFixed(0) + ' ms');
  }
});
const TOL = 1e-10;
test('near-collinear covariates (x2 = x1 + eps z): the fast path is defined exactly when every refit is (review finding did-14)', () => {
  const rnd = (() => { let s = 99; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32 - 0.5; }; })();
  const base = { id: [], t: [], y: [], g: [] }, x1u = [], zu = [];
  for (let u = 0; u < 20; u++) { x1u.push(rnd()); zu.push(u >= 8 && u <= 11 ? rnd() : u === 19 ? 4 : 0); }
  for (let u = 0; u < 20; u++) for (let t = 1; t <= 4; t++) { base.id.push(u + 1); base.t.push(t); base.g.push(u < 8 ? 3 : 0); base.y.push(rnd() + 0.2 * t + (u < 8 && t >= 3 ? 1 : 0)); }
  let defined = 0, undefinedBoth = 0;
  for (const eps of [1e-3, 1e-4, 1e-5, 7e-6, 3e-6, 1.5e-6, 1e-6, 1e-7]) for (const estMethod of ['reg', 'dr']) {
    const d = { ...base, x: { x1: base.id.map((u) => x1u[u - 1]), x2: base.id.map((u) => x1u[u - 1] + eps * zu[u - 1]) } }, opts = { controlGroup: 'nevertreated', estMethod };
    const fit = did.attGt(d, opts);
    if (fit.ok === false) continue;
    const keys = fit.cells.map((c) => c.g + ':' + c.t).join();
    const refitOk = [...new Set(d.id)].every((id) => { const f = did.attGt(drop(d, id), opts); return f.ok !== false && f.cells.map((c) => c.g + ':' + c.t).join() === keys; });
    const a = did.aggregate(fit, 'simple', { smallSample: 'jackknife', bootstrap: false });
    assert.equal(a.inference.method === 'jackknife-t', refitOk, eps + ' ' + estMethod + ' ' + JSON.stringify(a.inference));
    if (refitOk) { defined++; const ref = refitJk(d, opts, (f) => [did.aggregate(f, 'simple', { smallSample: false, bootstrap: false }).overall.att]); assert.ok(near(a.overall.se, ref[0].se, TOL), eps + ' ' + estMethod + ' se ' + a.overall.se + ' vs ' + ref[0].se); }
    else undefinedBoth++;
  }
  assert.ok(defined > 0 && undefinedBoth > 0, 'both outcomes occur: ' + defined + ' / ' + undefinedBoth);
});
