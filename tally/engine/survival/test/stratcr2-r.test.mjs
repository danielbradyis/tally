// cluster.small with strata (the risk-set centring term) against R 4.3.3, survival 3.5.8 (test/stratcr2-r.R,
// output stored in test/stratcr2-r.json): coxph's coefficients, robust variance and score residuals; the working
// covariance of the cluster scores, the adjustment, the df and eta written out in R by another route (the whole
// G p x G p covariance by plain loops; the design df from the full hat matrix of the linear model with stratum dummies).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('stratcr2-r.json'), 'utf8'));
const sv = createSurvival({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
const close = (v, w, rel) => Number.isFinite(v) && Math.abs(v - w) <= 1e-12 + rel * Math.abs(w);
const near = (label, got, want, rel = 1e-8) => {
  const g = [got].flat(3), w = [want].flat(3);
  assert.equal(g.length, w.length, label);
  g.forEach((v, i) => assert.ok(close(v, w[i], rel), `${label}[${i}]: got ${v}, R ${w[i]}`));
};
const dataOf = (c) => { const d = c.data, data = { time: d.time, event: d.event, cluster: d.cluster, strata: d.strata, x: d.x }; if (d.weights.some((w) => w !== 1)) data.weights = d.weights; return data; };

for (const key of ['coxA', 'coxB', 'coxC']) {
  test(`${key} (${R[key].ties}, strata): centred CR2 covariance, df, t, P, limits, HTZ joint test and design df at 1e-8`, () => {
    const c = R[key], f = sv.cox(dataOf(c), { ties: c.ties }), s = f.cluster.small;
    near('coef', f.coefficients, c.coef, 1e-7); near('robust var (coxph)', f.cluster.cov, c.robustVar, 1e-7);
    assert.equal(s.ok, true); assert.equal(s.centring, true);
    near('CR2 var', s.cov, c.cr2Var); near('df', s.df, c.df); near('se', s.se, c.se); near('design df', s.designDf, c.designDf); near('design eta', s.designEta, c.designEta);
    near('eta', s.wald.eta, c.eta);
    c.df.forEach((v, a) => {
      if (Math.min(v, c.designDf[a]) < 3) { assert.equal(s.p[a], null); return; }
      near('t ' + a, s.t[a], c.t[a]); near('p ' + a, s.p[a], c.p[a]); near('lower ' + a, s.lower[a], c.lower[a]); near('upper ' + a, s.upper[a], c.upper[a]);
    });
    if (s.wald.ok) { near('Q', s.wald.statistic, c.Q); near('F', s.wald.F, c.F); near('df2', s.wald.df2, c.df2); near('p joint', s.wald.p, c.pJoint); }
    // deliberate errors: the rule before (no centring term) is not the reference; nor is an SE off by 1e-6
    const old = sv.cox(dataOf(c), { ties: c.ties, centring: 'never' }).cluster.small;
    assert.equal(old.centring, false);
    assert.ok(!close(old.se[0], c.se[0], 1e-6), 'the uncentred SE must differ'); assert.ok(old.se[0] < c.se[0], 'the uncentred SE is the smaller');
    assert.ok(!close(old.df[0], c.df[0], 1e-6), 'the uncentred df must differ');
    assert.ok(!close(s.se[0] * (1 + 1e-6), c.se[0], 1e-8));
  });
}

test('coxA contrasts (each against the reference and the pair): SE, df and design df through clusterMaxT at 1e-8', () => {
  const c = R.coxA, f = sv.cox(dataOf(c), { ties: 'efron' });
  const m = sv.clusterMaxT(f, { family: 'pairs', intervals: false, dfRule: 'own' }); // rows: [1,0], [2,0], [2,1]
  near('se', m.rows.map((r) => r.se), c.contrastSe); near('df', m.rows.map((r) => r.df), c.contrastDf); near('design df', m.rows.map((r) => r.designDf), c.contrastDesignDf);
});

test('the centring term: on for every clustered fit, zero when every stratum lies in one cluster', () => {
  const d = dataOf(R.coxA), { strata, ...un } = d;
  const u = sv.cox(un, { ties: 'efron' }).cluster.small, never = sv.cox(un, { ties: 'efron', centring: 'never' }).cluster.small;
  assert.equal(u.centring, true); assert.equal(never.centring, false); assert.ok(u.se[0] > never.se[0]); // without strata too
  // strata nested in clusters (as crossovertime: strata = subject, cluster = holder): the term is 0
  const cd = R.coxC.data, nested = { time: cd.time, event: cd.event, cluster: cd.cluster, x: { x2: cd.x.x2 }, strata: cd.cluster.map((g, i) => g * 2 + (i % 2)) }; // a row-level column only
  const a = sv.cox(nested, { ties: 'efron' }).cluster.small, b = sv.cox(nested, { ties: 'efron', centring: 'never' }).cluster.small;
  assert.equal(a.centring, true); near('se', a.se, b.se, 1e-12); near('df', a.df, b.df, 1e-10); near('design df', a.designDf, b.designDf, 1e-10);
  assert.throws(() => sv.cox(un, { centring: 'sometimes' }), /centring/);
});

test('past the work limit the df keeps only the own-cluster part of the term: same SE, df close, flagged', async () => {
  const c = R.coxA, exact = sv.cox(dataOf(c), { ties: 'efron' }).cluster.small;
  const sv0 = createSurvival({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist(), centringWorkMax: 0 });
  const approx = sv0.cox(dataOf(c), { ties: 'efron' }).cluster.small;
  assert.equal(exact.centringDf, 'exact'); assert.equal(approx.centringDf, 'approximate');
  near('se', approx.se, exact.se, 1e-12);
  approx.df.forEach((v, a) => { assert.ok(Math.abs(v - exact.df[a]) > 1e-6 && Math.abs(v / exact.df[a] - 1) < 0.15, `df ${a}: ${v} against ${exact.df[a]}`); });
});

test('very unequal clusters (a few far larger than the rest): estimate and SE kept, no P, limits, joint test or max-t; reason named', () => {
  // 6 vials of 6 flies and 2 of 25 per group (sizeRatio 0.54): refused; 6 of 6 and 2 of 12 (0.72): answered
  const make = (big) => { let s = 11; const u = () => (s = (s * 69069 + 1) % 4294967296) / 4294967296, d = { time: [], event: [], cluster: [], x: { g: [] } };
    for (let v = 0; v < 16; v++) { const m = v % 8 < 2 ? big : 6; for (let i = 0; i < m; i++) { d.time.push(Math.ceil(-Math.log(1 - u()) * 20)); d.event.push(+(u() < 0.8)); d.cluster.push(v); d.x.g.push(+(v >= 8)); } }
    return d; };
  const bad = sv.cox(make(25)), s = bad.cluster.small, fine = sv.cox(make(12)).cluster.small;
  assert.ok(Math.abs(s.sizeRatio - 0.5403) < 1e-3 && Math.abs(fine.sizeRatio - 0.7219) < 1e-3);
  assert.equal(s.ok, true); assert.ok(Number.isFinite(s.se[0]) && s.df[0] >= 3); assert.equal(s.p[0], null); assert.equal(s.t[0], null); assert.equal(s.lower[0], null);
  assert.deepEqual(s.reason, ['cluster-sizes-very-unequal']); assert.deepEqual(s.wald.reason, 'cluster-sizes-very-unequal');
  assert.ok(Number.isFinite(fine.p[0])); assert.deepEqual(fine.reason, [null]);
  const three = make(25); three.x = { a: three.cluster.map((v) => +(v % 3 === 1)), b: three.cluster.map((v) => +(v % 3 === 2)) };
  assert.deepEqual(sv.clusterMaxT(sv.cox(three), { intervals: false }), { ok: false, reason: 'cluster-sizes-very-unequal' });
});
