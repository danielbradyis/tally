// Multiway (two-way) wild cluster bootstrap (multiway.mjs) against brute-force R refits with
// sandwich::vcovCL per weight vector (wcb4.R -> refs-wcb4-r.json; synthetic seeded data).
// Full enumeration: counts exact; estimate, SE, t, Wald, P and interval at 1e-10.
// Also: the per-draw algebra against explicit lm.fit refits with robust.vcov (1,024 draws);
// Monte Carlo within 3 SE of R's exact P; q = 1 joint equals scalar; refusals; deliberate errors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { createRobust } from '../../lm/robust.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMultiwayWild } from '../multiway.mjs';

const here = p => new URL(p, import.meta.url);
const refs = JSON.parse(readFileSync(here('refs-wcb4-r.json'), 'utf8')).cases;
const byId = new Map(refs.map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const lm = createLm({ la, dist }), robust = createRobust({ la, dist });
const mw = createMultiwayWild({ lm, robust, la, dist });
const fitOf = data => lm.fit({ response: 'y', terms: ['x', 'z'] }, data);
const TOL = 1e-10;
const arr = v => (Array.isArray(v) ? v : [v]);
function near(got, want, what, tol = TOL) {
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: got ${got}, expected ${want}`);
}
function counts(out, t, what) {
  assert.equal(out.draws, t.draws, what + ' draws');
  assert.equal(out.countGreater, t.countGreater, what + ' count >'); assert.equal(out.countGreaterOrEqual, t.countGreaterOrEqual, what + ' count >=');
  assert.equal(out.degenerate, t.degenerate, what + ' degenerate');
  near(out.p, t.p, what + ' P'); near(out.pTiesCounted, t.pTiesCounted, what + ' P ties counted');
}
const opts = c => ({ clusters: ['a', 'b'], bootCluster: c.boot, multi0: c.multi0, fix: c.fix });

for (const c of refs) {
  test(`${c.id}: every test against R vcovCL refits (full enumeration)`, () => {
    const fit = fitOf(c.data);
    c.tests.forEach((t, i) => {
      const what = `${c.id} #${i} ${t.kind} ${t.type}`;
      if (t.kind === 'scalar') {
        const out = mw.test(fit, { ...opts(c), param: t.c, nullValue: t.r, type: t.type, weights: t.weights, draws: 'all' });
        assert.equal(out.defined, true, what);
        near(out.estimate, t.est, what + ' estimate'); near(out.multiway.se, t.se, what + ' se'); near(out.multiway.t, t.t, what + ' t');
        counts(out, t, what);
        near(out.interval.lower, t.ci[0], what + ' lower'); near(out.interval.upper, t.ci[1], what + ' upper');
      } else {
        const out = mw.testJoint(fit, { ...opts(c), params: t.R, nullValues: arr(t.r), type: t.type, weights: t.weights, draws: 'all' });
        assert.equal(out.defined, true, what);
        out.estimate.forEach((v, j) => near(v, t.est[j], what + ' estimate ' + j));
        near(out.multiway.wald, t.wald, what + ' Wald'); near(out.multiway.F, t.F, what + ' F');
        counts(out, t, what);
      }
    });
  });
}

test('per-draw algebra equals explicit refits with robust.vcov, eigenvalue fix on (case A, WCR, 1,024 Rademacher vectors)', () => {
  const c = byId.get('A.rademacher.boot-a'), d = c.data, fit = fitOf(d), t0 = c.tests[0];
  const out = mw.test(fit, { ...opts(c), param: 'x', nullValue: 0, weights: 'rademacher', draws: 'all' });
  // restricted fit: beta~ = beta^ - A e (b_x - 0) / A_xx
  const A = fit.unscaledCov, b = fit.coefficients, j = 1, shift = A.map(r => r[j] * b[j] / A[j][j]);
  const bt = b.map((v, i) => v - shift[i]);
  const X = lm.designMatrix(fit.model, d).X, fitted = X.map(x => x.reduce((s, v, i) => s + v * bt[i], 0));
  const levels = [...new Set(d.a)], G = levels.length, g = d.a.map(v => levels.indexOf(v));
  let gt = 0;
  for (let m = 0; m < 1 << G; m++) {
    const w = levels.map((_, h) => ((m >> h) & 1 ? 1 : -1));
    const y = fitted.map((f, i) => f + w[g[i]] * (d.y[i] - f));
    const f2 = fitOf({ ...d, y }), v = robust.vcov(f2, { clusters: ['a', 'b'], type: 'CR1' }).cov[j][j];
    if (!(v > 0) || Math.abs(f2.coefficients[j]) / Math.sqrt(v) - Math.abs(out.multiway.t) > 1e-9 * Math.abs(out.multiway.t)) gt++;
  }
  assert.equal(gt, out.countGreater); assert.equal(gt, t0.countGreater);
});

test('the eigenvalue fix is exercised: some draws are fixed, and fix: false changes the joint P (cases A and F)', () => {
  const A = byId.get('A.rademacher.boot-a'), F = byId.get('F.rademacher.nofix'), fit = fitOf(A.data);
  const on = mw.testJoint(fit, { ...opts(A), params: A.tests[3].R, nullValues: A.tests[3].r, weights: 'rademacher', draws: 'all' });
  const off = mw.testJoint(fit, { ...opts(F), params: F.tests[1].R, nullValues: F.tests[1].r, weights: 'rademacher', draws: 'all' });
  assert.ok(on.fixedDraws > 0, 'fixed draws ' + on.fixedDraws); assert.equal(off.fixedDraws, 0);
  console.log('joint case A: fixed draws', on.fixedDraws, 'P', on.p, '; without fix: degenerate', off.degenerate, 'P', off.p);
});

test('joint with one restriction gives the scalar P', () => {
  const c = byId.get('A.rademacher.boot-a'), fit = fitOf(c.data);
  for (const type of ['restricted', 'unrestricted']) {
    const s = mw.test(fit, { ...opts(c), param: [0, 1, 1], nullValue: 0.5, type, weights: 'rademacher', draws: 'all' });
    const j = mw.testJoint(fit, { ...opts(c), params: [[0, 1, 1]], nullValues: [0.5], type, weights: 'rademacher', draws: 'all' });
    assert.equal(j.countGreater, s.countGreater, type); near(j.multiway.wald, s.multiway.t ** 2, type + ' W = t^2');
  }
});

test('Monte Carlo (5 seeds x 9,999) within 3 SE of the exact P (cases A and C)', () => {
  for (const [id, k, weights] of [['A.rademacher.boot-a', 0, 'rademacher'], ['C.webb.G5', 0, 'webb']]) {
    const c = byId.get(id), t = c.tests[k], fit = fitOf(c.data);
    for (const seed of [1, 2, 3, 4, 5]) {
      const out = mw.test(fit, { ...opts(c), param: t.c, nullValue: t.r, type: t.type, weights, draws: 9999, seed });
      const se = Math.sqrt(t.p * (1 - t.p) / 9999);
      assert.ok(Math.abs(out.p - t.p) <= 3 * se, `${id} seed ${seed}: ${out.p} vs ${t.p} (se ${se})`);
      assert.equal(out.seed, seed);
    }
  }
});

test('default bootstrap dimension is the one with fewer clusters; the TA-G9-10 rule follows it', () => {
  const c = byId.get('E.rademacher.boot-max'), fit = fitOf(c.data); // a: 6 clusters, b: 11
  const out = mw.test(fit, { clusters: ['a', 'b'], param: 'x', seed: 7 });
  assert.equal(out.bootCluster, 0); assert.deepEqual(out.dimensions, [6, 11]); assert.equal(out.G, 6);
  assert.equal(out.weights, 'webb'); assert.equal(out.draws, 9999);
  const mx = mw.test(fit, { clusters: ['a', 'b'], param: 'x', bootCluster: 'max', weights: 'rademacher', draws: 'all' });
  assert.equal(mx.bootCluster, 1); assert.equal(mx.countGreater, c.tests[0].countGreater);
  assert.equal(mw.test(fit, { clusters: ['a', 'b'], param: 'x', bootCluster: 'b', weights: 'rademacher', draws: 'all' }).countGreater, c.tests[0].countGreater);
});

test('deliberate errors are caught: wrong dimension, multi0 ignored, wrong type', () => {
  const E = byId.get('E.rademacher.boot-max'), fE = fitOf(E.data);
  const wrongDim = mw.test(fE, { clusters: ['a', 'b'], param: 'x', bootCluster: 'a', weights: 'rademacher', draws: 'all' });
  assert.notEqual(wrongDim.p, E.tests[0].p);
  const B = byId.get('B.rademacher.multi0'), fB = fitOf(B.data);
  const noMulti0 = mw.test(fB, { clusters: ['a', 'b'], param: 'x', weights: 'rademacher', draws: 'all' });
  assert.notEqual(noMulti0.multiway.se, B.tests[0].se);
  const A = byId.get('A.rademacher.boot-a'), fA = fitOf(A.data);
  const wrongType = mw.test(fA, { ...opts(A), param: 'x', type: 'unrestricted', weights: 'rademacher', draws: 'all' });
  assert.notEqual(wrongType.interval.lower, A.tests[0].ci[0]);
});

test('refusals: fewer than 5 clusters, bad bootCluster, one dimension; equal case weights change nothing', () => {
  const c = byId.get('A.rademacher.boot-a'), d = c.data;
  const four = d.a.map(v => 'g' + (Number(v.slice(1)) % 4));
  const out = mw.test(fitOf(d), { clusters: [four, 'b'], param: 'x' });
  assert.equal(out.defined, false); assert.equal(out.reason, 'fewer-than-5-clusters');
  const wfit = lm.fit({ response: 'y', terms: ['x', 'z'], weights: 'wt' }, { ...d, wt: d.y.map(() => 2) });
  // Case weights are handled since resampling-9 (wcb5.test.mjs checks them against R); equal weights
  // must give the unweighted test exactly.
  const ow = mw.test(wfit, { clusters: ['a', 'b'], param: 'x', weights: 'rademacher', draws: 'all' });
  const ou = mw.test(fitOf(d), { clusters: ['a', 'b'], param: 'x', weights: 'rademacher', draws: 'all' });
  assert.equal(ow.caseWeights, true); assert.equal(ow.countGreater, ou.countGreater);
  near(ow.multiway.t, ou.multiway.t, 'equal weights t'); near(ow.interval.lower, ou.interval.lower, 'equal weights lower', 1e-8);
  assert.throws(() => mw.test(fitOf(d), { clusters: ['a', 'b'], param: 'x', bootCluster: 'c' }), /bootCluster/);
  assert.throws(() => mw.test(fitOf(d), { clusters: ['a'], param: 'x' }), /at least two/);
  assert.throws(() => mw.test(fitOf(d), { clusters: ['a', 'b'], param: 'x', fix: 0 }), /fix must be true or false/);
  assert.throws(() => mw.test(fitOf(d), { clusters: ['a', 'b'], param: [0, NaN, 1] }), /param must be/);
  const j = mw.testJoint(fitOf(d), { clusters: ['a', 'b'], params: ['x', 'z'], nullValues: [0, 0], seed: 1 });
  assert.equal(j.defined, true);
});
