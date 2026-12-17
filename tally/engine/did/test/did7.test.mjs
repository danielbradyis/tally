// did-7 against R (numbers only; test/did7-refs.R makes test/did7-refs.json, R 4.6.2, did 2.5.1, fixest 0.14.2).
// 1. Imputation first-stage covariate SEs: fixest feols(y ~ x | id + t, untreated observations, weights,
//    cluster = ~id), coefficient and SE at 1e-6 relative (largest gap seen 1.2e-8: fixest demeans iteratively).
//    Two cases have singleton units (one untreated period), which fixest removes before counting; in every
//    case where fixest keeps all leads the pre-trend test (leads, F, df2, p) is checked too.
// 2. Weighted multiplier-bootstrap bands (attGt groupTime and dynamic): R's draws cannot be fed in, so the
//    distributions are compared: R did att_gt(bstrap, cband, weightsname, biters = 999) and aggte(dynamic, cband)
//    over 1000 seeds; here 300 seeds, 999 draws each. Tolerances: mean critical value within 4 combined Monte
//    Carlo SE, its spread within a factor 1.25, mean bootstrap SE of every cell and event time within 1.5%
//    relative. Seen: critical values |z| <= 1.6, spread ratio 0.98-1.07; SEs here run 0.2-0.3% below R's on
//    average (cause not found; not an n/(n-1) factor, which a 20-unit check ruled out), far inside one run's
//    Monte Carlo spread of about 3%; the same tilt shows unweighted (review), so it is not from the weights.
//    Mean SE ratio over cells within [0.99, 1.005]. Deliberate error: the weights left out (crit |z| >= 6, SEs off by 22-25%).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { did, dist, close } from './ref.mjs';
import { createEventStudy } from '../event.mjs';
const ev = createEventStudy({ did, dist });
const R = JSON.parse(readFileSync(new URL('./did7-refs.json', import.meta.url), 'utf8'));
const arr = (v) => (Array.isArray(v) ? v : [v]);
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };

for (const c of R.firstStage) {
  test('imputation first-stage SE ' + c.id + ': coefficients and clustered SEs match fixest at 1e-6', () => {
    const xs = arr(c.xs), d = c.data;
    const data = { id: d.id, t: d.t, g: d.g, y: d.y, ...(c.weighted ? { w: d.w } : {}), x: Object.fromEntries(xs.map((x) => [x, d[x]])) };
    const b = ev.imputation(data, { anticipation: c.anticipation });
    assert.equal(b.ok, true, b.message);
    xs.forEach((nm, j) => {
      const x = b.covariates[j];
      assert.equal(x.name, nm);
      assert.ok(close(x.coefficient, arr(c.x.est)[j], 1e-6), nm + ' coefficient ' + x.coefficient);
      assert.ok(close(x.se, arr(c.x.se)[j], 1e-6), nm + ' se ' + x.se + ' vs ' + arr(c.x.se)[j]);
      assert.ok(close(x.lower, x.coefficient - dist.normInv(0.975) * x.se, 1e-12));
    });
    if (c.x.pt) {   // pre-trend test on the same observations: fixest counts after removing singletons
      const p = ev.pretrends(data, { anticipation: c.anticipation });
      assert.equal(p.ok, true, p.message);
      assert.deepEqual(p.leads.map((l) => l.e), arr(c.x.pt.e));
      p.leads.forEach((l, i) => { assert.ok(close(l.estimate, arr(c.x.pt.est)[i], 1e-6), 'lead ' + l.e); assert.ok(close(l.se, arr(c.x.pt.se)[i], 1e-6), 'lead se ' + l.e + ': ' + l.se + ' vs ' + arr(c.x.pt.se)[i]); });
      assert.ok(close(p.wald.stat, c.x.pt.waldF, 1e-6), 'F'); assert.equal(p.wald.df2, c.x.pt.df2); assert.ok(close(p.wald.p, c.x.pt.p, 1e-6), 'p');
    }
    if (c.weighted) {   // deliberate error: unweighted first stage misses fixest's weighted SE
      const { w, ...u } = data, bu = ev.imputation(u, { anticipation: c.anticipation });
      assert.ok(!close(bu.covariates[0].se, arr(c.x.se)[0], 1e-3), 'unweighted should differ');
    }
  });
}

const S = 300, Z = 4;
const runBoot = (data, est, r) => {
  const f = did.attGt(data, { controlGroup: 'notyettreated', estMethod: est });
  assert.equal(f.ok, true, f.message);
  const o = { cg: [], ce: [], sg: [], se: [] };
  for (let s = 1; s <= S; s++) {
    const gt = did.groupTime(f, { seed: s, draws: 999 }), e = did.aggregate(f, 'dynamic', { seed: s, draws: 999 });
    o.cg.push(gt.band.crit); o.ce.push(e.band.crit);
    o.sg.push(r.g.map((g, i) => gt.cells.find((q) => q.g === g && q.t === r.t[i]).seBoot));
    o.se.push(r.e.map((k) => e.items.find((q) => q.key === k).seBoot));
  }
  return o;
};
const zc = (a, b) => (mean(a) - mean(b)) / Math.sqrt(sd(a) ** 2 / a.length + sd(b) ** 2 / b.length);
const relCol = (M, ref) => ref.map((v, k) => Math.abs(mean(M.map((row) => row[k])) / v - 1));

for (const c of R.boot) {
  const d = c.data, r = c.r;
  const data = { id: d.id, t: d.t, g: d.g, y: d.y, w: d.w, ...(c.est === 'dr' ? { x: { x0: d.x0 } } : {}) };
  test('weighted bootstrap bands ' + c.id + ': critical values and bootstrap SEs match R did 2.5.1 in distribution', () => {
    const o = runBoot(data, c.est, r);
    for (const [k, a, b] of [['group-time', o.cg, r.critGt], ['event', o.ce, r.critEv]]) {
      assert.ok(Math.abs(zc(a, b)) <= Z, k + ' crit z ' + zc(a, b) + ' (' + mean(a) + ' vs ' + mean(b) + ')');
      const q = sd(a) / sd(b);
      assert.ok(q > 1 / 1.25 && q < 1.25, k + ' crit spread ratio ' + q);
    }
    assert.ok(Math.max(...relCol(o.sg, r.seGtMean)) < 0.015, 'cell SEs ' + Math.max(...relCol(o.sg, r.seGtMean)));
    assert.ok(Math.max(...relCol(o.se, r.seEvMean)) < 0.015, 'event SEs ' + Math.max(...relCol(o.se, r.seEvMean)));
    // Mean ratio over cells (review): a common factor such as (n-1)/n would show here (seen 0.997).
    const ratio = mean(r.seGtMean.map((v, k) => mean(o.sg.map((row) => row[k])) / v));
    assert.ok(ratio > 0.99 && ratio < 1.005, 'mean SE ratio ' + ratio);
    // Deliberate error: weights left out.
    const { w, ...u } = data, ou = runBoot(u, c.est, r);
    assert.ok(Math.abs(zc(ou.cg, r.critGt)) > Z, 'unweighted crit should differ');
    assert.ok(Math.max(...relCol(ou.sg, r.seGtMean)) > 0.1, 'unweighted SEs should differ');
  });
}
