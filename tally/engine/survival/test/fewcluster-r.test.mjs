// The few-cluster rule (`cluster.small`) against R 4.3.3, survival 3.5.8 and clubSandwich 0.5.10
// (test/fewcluster-r.R, output stored in test/fewcluster-r.json). Cox: R's coefficients and robust
// variance from coxph, R's weighted score residuals by cluster; the information shares, CR2
// covariance, Bell-McCaffrey df and HTZ eta (and the design gate's) written out in R as plain loops
// and a G x G brute force; cases: Efron; Breslow with strata and case weights; start/stop rows with
// Efron, non-integer weights and an offset.
// Linear: clubSandwich's CR2 covariance, Satterthwaite df and HTZ tests, through sv.cr2Parts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('fewcluster-r.json'), 'utf8'));
const sv = createSurvival({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
const near = (label, got, want, rel = 1e-8) => {
  const g = [got].flat(3), w = [want].flat(3);
  assert.equal(g.length, w.length, label);
  g.forEach((v, i) => assert.ok(Number.isFinite(v) && Math.abs(v - w[i]) <= 1e-12 + rel * Math.abs(w[i]), `${label}[${i}]: got ${v}, R ${w[i]}`));
};

for (const key of ['coxA', 'coxB', 'coxC']) {
  test(`${key} (${R[key].ties}): CR2 covariance, df, t, P, limits and HTZ joint test at 1e-8`, () => {
    const c = R[key], d = c.data;
    const data = { time: d.time, event: d.event, cluster: d.cluster, x: d.x };
    if (d.strata) data.strata = d.strata;
    if (d.start) data.start = d.start;
    if (d.offset) data.offset = d.offset;
    if (d.weights.some((w) => w !== 1)) data.weights = d.weights;
    const f = sv.cox(data, { ties: c.ties }), s = f.cluster.small;
    near('coef', f.coefficients, c.coef, 1e-7);
    near('robust var (coxph)', f.cluster.cov, c.robustVar, 1e-7);
    assert.equal(s.ok, true); assert.deepEqual(s.reason, c.df.map(() => null));
    near('CR2 var', s.cov, c.cr2Var); near('df', s.df, c.df); near('se', s.se, c.se); near('t', s.t, c.t);
    near('p', s.p, c.p); near('lower', s.lower, c.lower); near('upper', s.upper, c.upper);
    near('eta', s.wald.eta, c.eta); near('Q', s.wald.statistic, c.Q); near('F', s.wald.F, c.F); near('df2', s.wald.df2, c.df2); near('p joint', s.wald.p, c.pJoint);
    near('design df', s.designDf, c.designDf); near('design eta', s.designEta, c.designEta);
    assert.equal(s.warnings.includes('few-effective-clusters'), c.df.some((v, a) => Math.min(v, c.designDf[a]) < 8));
  });
}

test('linear special case: CR2, Satterthwaite df and HTZ against clubSandwich at 1e-8', () => {
  const L = R.linear, n = L.y.length, X = L.x1.map((_, i) => [1, L.x1[i], L.x2[i]]);
  const XtX = [0, 1, 2].map((a) => [0, 1, 2].map((b) => X.reduce((s, x) => s + x[a] * x[b], 0)));
  // inverse by Gauss-Jordan
  const M = XtX.map((r, i) => [...r, ...[0, 1, 2].map((j) => +(i === j))]);
  for (let i = 0; i < 3; i++) { const p = M[i][i]; for (let j = 0; j < 6; j++) M[i][j] /= p; for (let k = 0; k < 3; k++) if (k !== i) { const f = M[k][i]; for (let j = 0; j < 6; j++) M[k][j] -= f * M[i][j]; } }
  const cov = M.map((r) => r.slice(3)), Xty = [0, 1, 2].map((a) => X.reduce((s, x, i) => s + x[a] * L.y[i], 0));
  const beta = cov.map((r) => r.reduce((s, v, b) => s + v * Xty[b], 0)); near('lm coef', beta, L.coef, 1e-10);
  const e = X.map((x, i) => L.y[i] - x.reduce((s, v, a) => s + v * beta[a], 0)), ids = [...new Set(L.cluster)];
  const shares = ids.map((g) => [0, 1, 2].map((a) => [0, 1, 2].map((b) => X.reduce((s, x, i) => s + (L.cluster[i] === g ? x[a] * x[b] : 0), 0))));
  const sums = ids.map((g) => [0, 1, 2].map((a) => X.reduce((s, x, i) => s + (L.cluster[i] === g ? x[a] * e[i] : 0), 0)));
  const all = sv.cr2Parts({ shares, cov, sums, beta });
  near('CR2 var', all.cov, L.cr2Var); near('Satterthwaite df', all.df, L.dfSatt);
  near('HTZ F (all)', all.F, L.all.F); near('HTZ df2 (all)', all.df2, L.all.df2); near('HTZ p (all)', all.p, L.all.p);
  const two = sv.cr2Parts({ shares, cov, sums, beta, C: [[0, 1, 0], [0, 0, 1]] });
  near('HTZ F (x1, x2)', two.F, L.last2.F); near('HTZ df2 (x1, x2)', two.df2, L.last2.df2); near('HTZ p (x1, x2)', two.p, L.last2.p);
  assert.equal(n, 36);
});
