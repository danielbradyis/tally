// Few clusters (did-8): the closed rule "fewer than 5 clusters, no cluster-robust P" (pipeline/tally-v1/QUESTIONS.md,
// 18 November; TA-G9-10) in every estimator of this folder. Clusters are units. Below 5: estimates and SEs stay,
// intervals, bands and P are null, inference.reason 'fewer-than-5-clusters'. 5 to 11: warning 'few-clusters'.
// Designs with 2, 4, 5 and 6 units (half treated at period 4, the rest never treated; 6 periods; seeded noise).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { did, dist } from './ref.mjs';
import { createEventStudy } from '../event.mjs';
import { clusterCheck } from '../did.mjs';
const ev = createEventStudy({ did, dist });
const z = dist.normInv(0.975);

function panel(n, seed = 7) {
  let s = seed >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32 - 0.5; };
  const d = { id: [], t: [], y: [], g: [] };
  for (let u = 0; u < n; u++) {
    const g = u < Math.ceil(n / 2) ? 4 : 0, a = rnd() * 3;
    for (let t = 1; t <= 6; t++) { d.id.push(u + 1); d.t.push(t); d.g.push(g); d.y.push(a + 0.3 * t + (g && t >= g ? 1.5 : 0) + rnd()); }
  }
  return d;
}
const withheld = (o) => { assert.equal(o.lower, null); assert.equal(o.upper, null); assert.ok(Number.isFinite(o.se) && o.se >= 0, 'SE kept'); };
const shown = (o, est = o.estimate ?? o.att) => { assert.ok(Math.abs(o.lower - (est - z * o.se)) < 1e-12); assert.ok(Math.abs(o.upper - (est + z * o.se)) < 1e-12); };

test('clusterCheck: 4 withheld, 5 to 11 warned, 12 plain', () => {
  assert.equal(clusterCheck(4).withheld, true); assert.equal(clusterCheck(4).inference.reason, 'fewer-than-5-clusters');
  assert.equal(clusterCheck(5).withheld, false); assert.equal(clusterCheck(5).warning, 'few-clusters');
  assert.equal(clusterCheck(11).warning, 'few-clusters'); assert.equal(clusterCheck(12).warning, null);
});

for (const n of [2, 4]) {
  test(n + ' units: Sun-Abraham, imputation and pretrends keep estimates and SEs, withhold intervals and P', () => {
    const d = panel(n);
    const sa = ev.sunAbraham(d);
    assert.equal(sa.ok, true, sa.message);
    assert.equal(sa.inference.ok, false); assert.equal(sa.inference.reason, 'fewer-than-5-clusters'); assert.equal(sa.inference.clusters, n);
    sa.cells.forEach(withheld); sa.byPeriod.forEach(withheld); withheld(sa.overall);
    assert.ok(Number.isFinite(sa.overall.estimate));
    assert.ok(sa.notes.some((x) => /withheld/.test(x)));
    assert.ok(!sa.notes.some((x) => /normal quantile/.test(x)), 'no note about interval width when there are no intervals');
    const im = ev.imputation(d);
    assert.equal(im.ok, true, im.message);
    assert.equal(im.inference.reason, 'fewer-than-5-clusters');
    withheld(im.overall); im.byPeriod.forEach(withheld);
    assert.ok(im.notes.some((x) => /withheld/.test(x)));
    const pt = ev.pretrends(d);
    if (n === 2) { assert.equal(pt.reason, 'collinear'); return; }   // one treated, one control unit: singular lead covariance (existing refusal)
    assert.equal(pt.ok, true, pt.message);
    assert.equal(pt.inference.reason, 'fewer-than-5-clusters');
    pt.leads.forEach(withheld);
    assert.equal(pt.wald.p, null); assert.equal(pt.wald.pChi2, null); assert.ok(Number.isFinite(pt.wald.stat), 'F statistic kept');
    assert.ok(!pt.notes.some((x) => /headline/.test(x)));
  });

  test(n + ' units: Callaway-Sant\'Anna aggregates and group-time cells withhold intervals and bands', () => {
    const fit = did.attGt(panel(n), { controlGroup: 'nevertreated', estMethod: 'reg' });
    assert.equal(fit.ok, true, fit.message);
    for (const type of ['simple', 'group', 'dynamic', 'calendar']) {
      const a = did.aggregate(fit, type, { draws: 199, seed: 1 });
      assert.equal(a.ok, true, a.message);
      assert.equal(a.inference.reason, 'fewer-than-5-clusters');
      withheld(a.overall);
      for (const it of a.items ?? []) { withheld(it); assert.equal(it.bandLower ?? null, null); assert.equal(it.bandUpper ?? null, null); }
    }
    const gt = did.groupTime(fit, { draws: 199, seed: 1 });
    assert.equal(gt.inference.reason, 'fewer-than-5-clusters');
    for (const c of gt.cells) { withheld(c); assert.equal(c.bandLower, null); assert.equal(c.bandUpper, null); }
  });
}

for (const n of [5, 6]) {
  test(n + ' units: intervals and P given, with the few-clusters warning', () => {
    const d = panel(n);
    const sa = ev.sunAbraham(d), im = ev.imputation(d), pt = ev.pretrends(d);
    for (const r of [sa, im, pt]) {
      assert.equal(r.ok, true, r.message);
      assert.deepEqual(r.inference, { ok: true, clusters: n });
      assert.equal(r.warning, 'few-clusters');
      assert.ok(r.notes.some((x) => /wild cluster bootstrap/.test(x)));
    }
    sa.cells.forEach((c) => shown(c)); shown(sa.overall); shown(im.overall); pt.leads.forEach((c) => shown(c));
    assert.ok(pt.wald.p > 0 && pt.wald.p <= 1);
    const fit = did.attGt(d, { controlGroup: 'nevertreated', estMethod: 'reg' });
    // R did's method on request (smallSample: false): z intervals on the influence-function SE and bands, as before did-10.
    const a = did.aggregate(fit, 'dynamic', { draws: 199, seed: 1, smallSample: false });
    assert.equal(a.warning, 'few-clusters'); shown(a.overall, a.overall.att);
    for (const it of a.items) { shown(it, it.att); assert.ok(Number.isFinite(it.bandLower)); }
    const gt = did.groupTime(fit, { draws: 199, seed: 1, smallSample: false });
    gt.cells.forEach((c) => { shown(c, c.att); assert.ok(Number.isFinite(c.bandUpper)); });
    // did-10 default: jackknife SE, t on min(G - 1, effective clusters) intervals, bands withheld below 12 units (test/small-sample.test.mjs checks the numbers).
    const j = did.aggregate(fit, 'dynamic', { draws: 199, seed: 1 });
    if (n === 5) {   // did-12: 2 never-treated units, below 3 comparison units: intervals and bands withheld (was the jackknife)
      assert.equal(j.inference.reason, 'few-comparison-units'); assert.equal(j.inference.comparison, 2);
      for (const it of [j.overall, ...j.items]) { assert.equal(it.lower, null); assert.ok(it.se > 0); }
      return;
    }
    assert.equal(j.warning, 'few-clusters'); assert.equal(j.inference.method, 'jackknife-t'); assert.equal(j.bandInference.reason, 'band-few-units');
    for (const it of [j.overall, ...j.items]) { assert.ok(it.df >= 1 && it.df <= n - 1); assert.ok(Math.abs(it.upper - (it.att + dist.tInv(0.975, it.df) * it.se)) < 1e-12); assert.ok(it.se > 0 && Number.isFinite(it.seIf)); }
    for (const it of j.items) { assert.equal(it.bandLower, null); assert.equal(it.bandUpper, null); }
    assert.equal(j.band, undefined);
  });
}

test('12 units: no warning', () => {
  const sa = ev.sunAbraham(panel(12));
  assert.equal(sa.warning, null); assert.ok(!sa.notes.some((x) => /wild cluster/.test(x)));
});

test('4 units: estimates, SEs and the F statistic equal the values before did-8 (old tip of claude/tally-consolidated)', () => {
  const d = panel(4), near = (a, b) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b));
  const sa = ev.sunAbraham(d), im = ev.imputation(d), pt = ev.pretrends(d);
  const ag = did.aggregate(did.attGt(d, { controlGroup: 'nevertreated', estMethod: 'reg' }), 'simple', { bootstrap: false });
  assert.ok(near(sa.overall.estimate, 1.1078489509721607) && near(sa.overall.se, 0.25776649995273515));
  assert.ok(near(im.overall.estimate, 1.293618543073535) && near(im.overall.se, 0.08301262089736569));
  assert.ok(near(pt.leads[0].estimate, -0.2672944776713847) && near(pt.leads[0].se, 0.7540083424887091) && near(pt.wald.stat, 0.4909555805524603));
  assert.ok(near(ag.overall.att, 1.1078489509721596) && near(ag.overall.se, 0.16782817207338627));
});

test('below 5 units the band (critical value) is not returned either', () => {
  const fit = did.attGt(panel(4), { controlGroup: 'nevertreated', estMethod: 'reg' });
  assert.equal(did.aggregate(fit, 'dynamic', { draws: 199, seed: 1 }).band, undefined);
  assert.equal(did.groupTime(fit, { draws: 199, seed: 1 }).band, null);
  const a6 = did.aggregate(did.attGt(panel(6), { controlGroup: 'nevertreated', estMethod: 'reg' }), 'dynamic', { draws: 199, seed: 1, smallSample: false });   // did-10: R method on request
  assert.ok(Number.isFinite(a6.band.crit));
  assert.equal(a6.band.weights, 'rademacher');
  assert.ok(a6.notes.some((x) => /simultaneous bands covered 8% to 77%/.test(x)), 'Callaway-Sant\'Anna note names its own bootstrap');
});

test('imputation: covariate intervals withheld when fewer than 5 units have two or more untreated rows (fixest G)', () => {
  // 7 units, 4 periods; 4 treated at period 2 (one untreated row each: singletons), 3 never treated; covariate x.
  let s = 11;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32 - 0.5; };
  const d = { id: [], t: [], y: [], g: [], x: { x: [] } };
  for (let u = 0; u < 7; u++) for (let t = 1; t <= 4; t++) {
    const g = u < 4 ? 2 : 0, x = rnd() * 2;
    d.id.push(u + 1); d.t.push(t); d.g.push(g); d.x.x.push(x); d.y.push(u * 0.4 + 0.2 * t + 0.5 * x + (g && t >= g ? 1 : 0) + rnd());
  }
  const im = ev.imputation(d);
  assert.equal(im.ok, true, im.message);
  assert.deepEqual(im.inference, { ok: true, clusters: 7 });
  assert.equal(im.covariateInference.reason, 'fewer-than-5-clusters');
  assert.equal(im.covariates[0].lower, null); assert.equal(im.covariates[0].upper, null);
  assert.ok(Number.isFinite(im.covariates[0].se));
  shown(im.overall);
  assert.ok(im.notes.some((x) => /Covariate intervals are withheld/.test(x)));
});
