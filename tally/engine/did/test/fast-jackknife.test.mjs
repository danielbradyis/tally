// did-13: the exact fast jackknife (leaveOneOut in did.mjs, no covariates) against the refit jackknife, computed here from
// the public interface only: attGt on the panel without each unit (same options), point estimates with smallSample: false,
// CV3 SE = sqrt((G-1)/G sum (theta_-i - mean)^2), df = min(G - 1, (sum J^2)^2 / sum J^4). Equal to 1e-10 (relative) at
// 20 to 200 units, every aggregate and the group-time cells, never-treated and not-yet-treated controls, weights,
// anticipation, universal base, no never-treated unit. Plus the timing at 10,000 units (under about 1 s).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { did } from './ref.mjs';
import { normal, panel } from './band-coverage.mjs';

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
function data(n, design, seed, { weights = false, noNever = false } = {}) {
  const rnd = normal(seed), d = panel(n, rnd, design);
  if (noNever) d.g = d.g.map((g) => (g === 0 ? 6 : g));   // the never-treated units become a cohort at 6: the last cohort is the control
  if (weights) { const w = new Map(); d.w = d.id.map((u) => { if (!w.has(u)) w.set(u, 0.5 + 2 * Math.abs(rnd())); return w.get(u); }); }
  return d;
}
const cases = [
  [20, 'k5two', {}, {}], [50, 'k5one', {}, { controlGroup: 'nevertreated' }], [80, 'uneq3_15', { weights: true }, {}],
  [120, 'c5', {}, {}], [150, 'c10', { weights: true }, { anticipation: 1 }], [200, 'k3two', {}, { basePeriod: 'universal' }],
  [60, 'k5two', { noNever: true }, {}], [200, 'c4', { weights: true }, { controlGroup: 'nevertreated' }],
];
for (const [n, design, dopt, opts] of cases) test('fast jackknife equals the refit jackknife: ' + n + ' units, ' + design + ' ' + JSON.stringify({ ...dopt, ...opts }), () => {
  const d = data(n, design, 900 + n, dopt), fit = did.attGt(d, opts);
  assert.ok(fit.ok !== false && fit.looCells, 'fit with the fast pieces');
  for (const type of ['simple', 'group', 'dynamic', 'calendar']) {
    const a = did.aggregate(fit, type, { smallSample: 'jackknife', bootstrap: false });
    assert.equal(a.inference.method, 'jackknife-t', type);
    const ref = refitJk(d, opts, aggEst(type)), got = [a.overall, ...(a.items ?? [])];
    got.forEach((o, k) => { assert.ok(near(o.se, ref[k].se), type + ' se ' + k + ': ' + o.se + ' vs ' + ref[k].se); assert.ok(near(o.df, ref[k].df, 1e-8), type + ' df ' + k); });
  }
  const gt = did.groupTime(fit, { smallSample: 'jackknife', bootstrap: false }), ref = refitJk(d, opts, gtEst);
  gt.cells.forEach((c, k) => assert.ok(near(c.se, ref[k].se), 'cell ' + c.g + ':' + c.t));
});
test('with covariates the fast pieces exist (did-14) and the default reaches outcome regression above 200 units', () => {
  assert.equal(did.aggregate(did.attGt((() => { const e = data(201, 'k5two', 4); e.x = { x1: e.y.map((_, i) => Math.cos(i)) }; return e; })(), { estMethod: 'reg' }), 'simple', { bootstrap: false }).inference.method, 'jackknife-t');
  const d = data(30, 'k5two', 3); d.x = { x1: d.y.map((_, i) => Math.sin(i)) };
  const fit = did.attGt(d, { estMethod: 'reg' });
  assert.equal(fit.looCells.length, fit.cells.length);
  const a = did.aggregate(fit, 'simple', { smallSample: 'jackknife', bootstrap: false }), ref = refitJk(d, { estMethod: 'reg' }, (f) => [did.aggregate(f, 'simple', { smallSample: false, bootstrap: false }).overall.att]);
  assert.ok(near(a.overall.se, ref[0].se));
});
test('10,000 units with 5 treated per cohort: jackknife intervals and band in under about 1 s (was withheld above 200 units)', () => {
  const d = data(10000, 'k5two', 77), t0 = performance.now();
  const a = did.aggregate(did.attGt(d, {}), 'dynamic', { draws: 999, seed: 1 });
  const ms = performance.now() - t0;
  assert.equal(a.inference.method, 'jackknife-t'); assert.ok(Number.isFinite(a.overall.lower) && Number.isFinite(a.items[0].bandLower));
  assert.ok(ms < 3000, 'took ' + ms.toFixed(0) + ' ms');   // measured locally; 3 s allows a slow CI machine
  console.log('# 10,000 units, attGt + dynamic aggregate with jackknife and 999-draw band: ' + ms.toFixed(0) + ' ms');
});
test('bands above 200 units need 5 treated and 5 comparison units (did-13 floor); 4 still suffices up to 200', () => {
  const run = (n, design) => did.aggregate(did.attGt(data(n, design, 11), { controlGroup: 'nevertreated' }), 'dynamic', { draws: 199, seed: 1 });
  const t4 = run(201, 'k4one');
  assert.equal(t4.inference.method, 'jackknife-t'); assert.ok(Number.isFinite(t4.overall.lower));
  assert.deepEqual([t4.bandInference.reason, t4.bandInference.minimum, t4.items[0].bandLower], ['band-few-treated-units', 5, null]);
  assert.ok(t4.notes.some((x) => /above 200 units bands need 5/.test(x)));
  assert.ok(Number.isFinite(run(200, 'k4one').items[0].bandLower), '200 units, 4 treated: band');
  assert.ok(Number.isFinite(run(201, 'k5one').items[0].bandLower), '201 units, 5 treated: band');
  const c4 = run(201, 'c4');
  assert.deepEqual([c4.bandInference.reason, c4.bandInference.minimum], ['band-few-comparison-units', 5]);
  assert.ok(Number.isFinite(run(200, 'c4').items[0].bandLower) && Number.isFinite(run(201, 'c5').items[0].bandLower));
  const k3 = run(201, 'k3one'); assert.equal(k3.bandInference.minimum, 5);
  assert.ok(k3.notes.some((x) => /fewer than 4 .*Above 200 units bands need 5\./.test(x)), 'review finding did-13: the note names the floor of 5');
});
test('above 50,000 units without covariates: withheld (maxUnits 50,000), forced by smallSample: jackknife', () => {
  const fit = did.attGt(data(50001, 'k5one', 5), { controlGroup: 'nevertreated' }), a = did.aggregate(fit, 'simple', { bootstrap: false });
  assert.deepEqual([a.inference.reason, a.inference.maxUnits, a.overall.lower], ['few-treated-units', 50000, null]);
  assert.ok(a.notes.some((x) => /the small-sample jackknife is limited to 50,000 units \(its coverage was simulated up to that size; this panel has 50001/.test(x)), a.notes.join(' '));
  assert.equal(did.aggregate(fit, 'simple', { bootstrap: false, smallSample: 'jackknife' }).inference.method, 'jackknife-t');
});
test('stored large-panel grid (10,000 and 50,000 units): intervals and shown bands near nominal; the evidence for both did-13 rules', async () => {
  const { readFileSync } = await import('node:fs');
  const rows = JSON.parse(readFileSync(new URL('./large-grid.json', import.meta.url), 'utf8')).rows;
  assert.equal(rows.length, 18);
  for (const r of rows) {
    const mc = 2 * Math.sqrt(0.05 * 0.95 / r.reps);
    assert.ok(r.after.pointwise >= 0.95 - mc && (r.after.simultaneous ?? 1) >= 0.95 - mc, r.design + ' ' + r.n + ' ' + JSON.stringify(r.after));
    if (/^(k[34]|c[34])/.test(r.design)) assert.equal(r.after.simultaneous, null, 'bands withheld below 5 above 200 units: ' + r.design);
  }
  assert.ok(rows.filter((r) => r.after.band4 !== undefined).some((r) => r.after.band4 < 0.93), 'bands at 4 under-cover at large sizes');
});
