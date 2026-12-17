// Set 9 (19 November 2026): QDA, leave-one-out classification (lda and qda), Box's M and the
// Hotelling T-squared chart on two nearly collinear responses (correlation 1 - 1e-6 to 1 - 1e-12;
// moderately separated groups whose covariances differ; the chart on its own data, chartY), against
// exact answers for the same double inputs from mpmath at 60 digits (mv9_mp.json from
// make_mv9_mp.py), to 1e-8 (posteriors absolute; the rest relative to max(|value|, 1)). The old code (Cholesky of the cross-products)
// was off by up to about 1e-4 at 1 - 1e-12. Then the warning 'near_collinear_accuracy'.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createClassify } from '../classify.mjs';
import { createOrdination } from '../ordination.mjs';
import { createChart } from '../chart.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('mv9_mp.json'), 'utf8')), src = ref.cases;
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const cl = createClassify({ la }), od = createOrdination({ la }), ch = createChart({ la });
const TOL = 1e-8;
// Error relative to max(|want|, 1): log-determinants, M and T-squared near 0 are compared absolutely.
const off = (got, want) => Math.abs(got - want) / Math.max(Math.abs(want), 1);

for (const c of ref.cases) {
  test(`mpmath ${c.id}`, () => {
    const s = c, out = [];
    const chk = (what, got, want) => { if (!(off(got, want) <= TOL)) out.push(`${what}: got ${got}, want ${want}`); };
    const each = (what, got, want) => want.forEach((v, i) => (Array.isArray(v) ? each(`${what}[${i}]`, got[i], v) : chk(`${what}[${i}]`, got[i], v)));
    const q = cl.qda(s.Y, s.g);
    each('qda logDet', q.logDet, c.qdaLogDet);
    each('qda posterior', q.predict(s.Y).posterior, c.qdaPosterior);
    each('cv qda posterior', cl.crossValidate(s.Y, s.g, { method: 'qda' }).posterior, c.cvQdaPosterior);
    each('cv lda posterior', cl.crossValidate(s.Y, s.g).posterior, c.cvLdaPosterior);
    each('cv lda ml posterior', cl.crossValidate(s.Y, s.g, { covariance: 'ml' }).posterior, c.cvLdaMlPosterior);
    const b = od.boxM(s.Y, s.g);
    chk('boxM M', b.M, c.boxM); each('boxM logDet', b.logDet, c.boxLogDet); chk('boxM pooled logDet', b.pooledLogDet, c.boxPooledLogDet);
    const h1 = ch.hotellingChart(c.chartY, { newData: c.chartNewData }), h3 = ch.hotellingChart(c.chartY, { size: c.chartSubgroupSize });
    each('chart individuals T2', h1.phase1.T2, c.chartIndividualT2);
    each('chart subgroups T2', h3.phase1.T2, c.chartSubgroupT2);
    each('chart Phase II T2', h1.phase2.T2, c.chartPhase2T2);
    for (const [what, r] of [['qda', q], ['boxM', b], ['chart', h1], ['chart subgroups', h3]]) if (r.warnings.length) out.push(what + ' warned: ' + r.warnings);
    assert.deepEqual(out, []);
  });
}

test('near_collinear_accuracy: warned only where the estimated error passes 1e-8', () => {
  const s = src.find(u => u.id === 'collinear-1e-12-p2-g3'), cy = s.chartY;
  for (const r of [cl.qda(s.Y, s.g), cl.crossValidate(s.Y, s.g), cl.crossValidate(s.Y, s.g, { method: 'qda' }), od.boxM(s.Y, s.g), ch.hotellingChart(cy), ch.hotellingChart(cy, { size: 3 })]) {
    assert.deepEqual(r.warnings, []);
    assert.ok(r.accuracy.kappa > 1e5 && r.accuracy.estimatedError < 1e-8);
  }
  // Correlation about 1 - 2e-14 in every group: kappa about 5e6, estimated error above 1e-8, not yet
  // refused (the correlation-form Cholesky gate refuses near 1 - 1e-14 in groups of 10).
  const n = 60, Y = [], g = [];
  let t = 7;
  const rnd = () => { t = (t * 16807) % 2147483647; return t / 2147483647 - 0.5; };
  const eps = Math.sqrt(4e-14);
  for (let i = 0; i < n; i++) { const z = rnd(), u = rnd(); Y.push([3 * z + 10 + 0.3 * (i % 3), 3 * (z + eps * u) + 10]); g.push(i % 3); }
  const C = Y.map((r, i) => [r[0] - 0.3 * (i % 3), r[1]]); // the chart without the group shift
  for (const r of [cl.qda(Y, g), cl.crossValidate(Y, g), cl.crossValidate(Y, g, { method: 'qda' }), od.boxM(Y, g), ch.hotellingChart(C), ch.hotellingChart(C, { size: 3 })]) {
    assert.deepEqual(r.warnings, ['near_collinear_accuracy']);
  }
});

// R (r_mv9.json from make_r_mv9.R: MASS::qda and its CV, MASS::lda CV, Box's M and the chart's
// T-squared written out with det() and mahalanobis()). R is the reference for a quantity only where
// its own error against the mpmath answer is at most 1e-9: MASS::qda works from a QR of each group,
// so it qualifies in every case; det() and solve() of S (and MASS::lda CV) do not at 1 - 1e-10.
const rref = JSON.parse(readFileSync(here('r_mv9.json'), 'utf8'));
for (const r of rref.cases) {
  test(`R ${r.id}`, () => {
    const c = ref.cases.find(u => u.id === r.id), out = [];
    assert.equal(r.refused, undefined);
    const chk = (what, got, want) => { if (!(off(got, want) <= TOL)) out.push(`${what}: got ${got}, want ${want}`); };
    const each = (what, got, want) => want.forEach((v, i) => (Array.isArray(v) ? each(`${what}[${i}]`, got[i], v) : chk(`${what}[${i}]`, got[i], v)));
    const h = { chartIndividualT2: () => ch.hotellingChart(c.chartY).phase1.T2, chartSubgroupT2: () => ch.hotellingChart(c.chartY, { size: c.chartSubgroupSize }).phase1.T2 };
    const b = od.boxM(c.Y, c.g);
    const got = {
      qdaPosterior: () => cl.qda(c.Y, c.g).predict(c.Y).posterior, cvQdaPosterior: () => cl.crossValidate(c.Y, c.g, { method: 'qda' }).posterior,
      cvLdaPosterior: () => cl.crossValidate(c.Y, c.g).posterior, boxM: () => b.M, boxLogDet: () => b.logDet.concat([b.pooledLogDet]), ...h,
    };
    let used = 0;
    for (const [k, f] of Object.entries(got)) {
      if (!(r.rError[k] <= 1e-9)) continue;
      used++;
      const want = k === 'boxLogDet' ? [].concat(r.boxLogDet, [r.boxPooledLogDet]) : r[k];
      if (Array.isArray(want)) each('R ' + k, f(), want); else chk('R ' + k, f(), want);
    }
    assert.ok(used >= 2, 'too few R quantities accurate enough to use');
    assert.deepEqual(out, []);
  });
}
