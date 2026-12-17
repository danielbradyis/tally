// did-9: band bootstrap weights. Rademacher by default, Webb six-point (TA-G9-10's points) or Mammen on request; all 2^n
// Rademacher vectors enumerated at 12 or 13 units. Checks: (1) the rule; (2) the Webb
// path against an independent oracle written here from the definition (same seeded draws: createRng(seed).below(6));
// (3) the Webb Monte Carlo critical value against the exact one from all 6^5 vectors at 5 units; (4) the 12-unit
// enumeration against an oracle. R did 2.5.1 has no Webb option; test/webb-band.R recomputes (2) in R from exported
// draws (not yet run: no R in the session that built this). Imputation: covariate few-clusters warning on fixest's G.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { did, dist } from './ref.mjs';
import { createEventStudy } from '../event.mjs';
import { createRng } from '../../resampling/rng.mjs';
const ev = createEventStudy({ did, dist });
import { panel } from './webb-band-lib.mjs';
const WEBB = [-Math.sqrt(1.5), -1, -Math.sqrt(0.5), Math.sqrt(0.5), 1, Math.sqrt(1.5)];

// Type-7 quantile, written out (R's default).
const q7 = (sorted, p) => { const h = (sorted.length - 1) * p, lo = Math.floor(h); return sorted[lo] + (h - lo) * ((sorted[Math.min(lo + 1, sorted.length - 1)]) - sorted[lo]); };
// sup-t critical value from a list of weight vectors (each equally likely), as Callaway and Sant'Anna 2021, alg. 1.
export function oracleCrit(inf, vectors, alpha = 0.05) {
  const K = inf.length, n = inf[0].length, D = vectors.length;
  const st = inf.map((f) => vectors.map((w) => w.reduce((s, wi, i) => s + wi * f[i], 0) / n));
  const zq = dist.normInv(0.75);
  const sig = st.map((v) => { const s = [...v].sort((a, b) => a - b); return (q7(s, 0.75) - q7(s, 0.25)) / (2 * zq); });
  const mx = [];
  for (let d = 0; d < D; d++) { let m = -Infinity; for (let k = 0; k < K; k++) if (sig[k] > Math.sqrt(Number.EPSILON)) m = Math.max(m, Math.abs(st[k][d]) / sig[k]); mx.push(m); }
  return q7(mx.sort((a, b) => a - b), 1 - alpha);
}
const fitOf = (n) => did.attGt(panel(n), { controlGroup: 'nevertreated', estMethod: 'reg' });
// did-10: below 20 units the default is the jackknife; these checks are of the influence-function bootstrap, so they ask for
// R did's method (smallSample: false). The jackknife-score band is checked in test/small-sample.test.mjs.
const gtR = (fit, o = {}) => did.groupTime(fit, { smallSample: false, ...o }), agR = (fit, type, o = {}) => did.aggregate(fit, type, { smallSample: false, ...o });

test('rule: Rademacher by default (drawn below 12 and from 14 units, all 2^n vectors at 12 and 13); Webb and Mammen on request', () => {
  for (const n of [5, 6, 8, 11, 14]) {
    const b = gtR(fitOf(n), { draws: 199, seed: 3 }).band;
    assert.equal(b.weights, 'rademacher', 'n=' + n); assert.equal(b.enumerate, false); assert.equal(b.draws, 199);
  }
  for (const n of [12, 13]) {
    const b = gtR(fitOf(n), {}).band;
    assert.equal(b.weights, 'rademacher'); assert.equal(b.enumerate, true); assert.equal(b.draws, 2 ** n); assert.equal(b.seed, null);
  }
  assert.equal(gtR(fitOf(14), {}).band.draws, 9999);
  // Mammen (unequal probabilities) and given draws are never enumerated.
  assert.equal(gtR(fitOf(12), { draws: 199, weights: 'mammen' }).band.enumerate, false);
  assert.equal(gtR(fitOf(12), { draws: 199 }).band.enumerate, false);
  assert.equal(gtR(fitOf(12), { weights: 'webb' }).band.enumerate, false);
  const w = agR(fitOf(6), 'dynamic', { draws: 199, weights: 'webb' });
  assert.equal(w.band.weights, 'webb'); assert.ok(Number.isFinite(w.band.crit));
  assert.ok(w.notes.some((x) => /not yet against R/.test(x)));
  assert.ok(gtR(fitOf(6), { draws: 199, weights: 'webb' }).notes.some((x) => /not yet against R/.test(x)));
  assert.ok(!gtR(fitOf(6), { draws: 199 }).notes.some((x) => /not yet against R/.test(x)));
  assert.equal(gtR(fitOf(6), { weights: 'normal' }).ok, false);
  assert.equal(gtR(fitOf(6), { weights: 'auto' }).ok, false);
});

test('Webb path equals the oracle with the same seeded draws (5 and 11 units)', () => {
  for (const n of [5, 11]) {
    const fit = fitOf(n), draws = 499, seed = 42;
    const rng = createRng(seed), vectors = Array.from({ length: draws }, () => Array.from({ length: n }, () => WEBB[rng.below(6)]));
    const got = gtR(fit, { draws, seed, weights: 'webb' });
    assert.ok(Math.abs(got.band.crit - oracleCrit(fit.inf, vectors)) < 1e-12, 'groupTime n=' + n);
  }
});

test('Webb Monte Carlo critical value (9,999 draws) is within Monte Carlo error of the exact value from all 6^5 vectors', () => {
  const fit = fitOf(5), n = 5, vectors = [];
  for (let d = 0; d < 6 ** n; d++) { const w = []; let x = d; for (let i = 0; i < n; i++) { w.push(WEBB[x % 6]); x = Math.floor(x / 6); } vectors.push(w); }
  const exact = oracleCrit(fit.inf, vectors);
  for (const seed of [1, 2, 3]) {
    const mc = gtR(fit, { seed, weights: 'webb' }).band.crit;
    assert.ok(Math.abs(mc - exact) / exact < 0.03, 'seed ' + seed + ': ' + mc + ' vs exact ' + exact);
  }
});

test('12 units: the enumerated Rademacher critical value equals the oracle over all 2^12 sign vectors', () => {
  const fit = fitOf(12), n = 12, vectors = [];
  for (let d = 0; d < 2 ** n; d++) vectors.push(Array.from({ length: n }, (_, i) => ((d >>> i) & 1 ? 1 : -1)));
  const got = agR(fit, 'dynamic', {});
  assert.equal(got.band.enumerate, true);
  // dynamic items are averages of cells; check the cells' band, which uses fit.inf directly.
  assert.ok(Math.abs(gtR(fit, {}).band.crit - oracleCrit(fit.inf, vectors)) < 1e-12);
});

test('imputation: covariate few-clusters warning when fixest G is 5 to 11 but units are 12 or more', () => {
  // 14 units, 4 periods: 8 treated at period 2 (one untreated row each, removed by fixest), 6 never treated: G = 6.
  const make = (nTreated, nNever) => {
    let s = 5; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32 - 0.5; };
    const d = { id: [], t: [], y: [], g: [], x: { x: [] } };
    for (let u = 0; u < nTreated + nNever; u++) for (let t = 1; t <= 4; t++) {
      const g = u < nTreated ? 2 : 0, x = rnd() * 2;
      d.id.push(u + 1); d.t.push(t); d.g.push(g); d.x.x.push(x); d.y.push(u * 0.3 + 0.2 * t + 0.5 * x + (g && t >= g ? 1 : 0) + rnd());
    }
    return ev.imputation(d);
  };
  const im = make(8, 6);
  assert.equal(im.ok, true, im.message);
  assert.equal(im.warning, null); assert.deepEqual(im.covariateInference, { ok: true, clusters: 6 });
  assert.equal(im.covariateWarning, 'few-clusters');
  assert.ok(Number.isFinite(im.covariates[0].lower), 'intervals still shown');
  assert.ok(im.notes.some((x) => /Only 6 units have two or more untreated periods/.test(x)));
  const big = make(8, 12);
  assert.equal(big.covariateWarning, null);
  assert.ok(!big.notes.some((x) => /untreated periods \(the clusters/.test(x)));
});
