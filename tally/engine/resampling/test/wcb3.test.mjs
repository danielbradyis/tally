// Wild cluster bootstrap: joint Wald tests, case weights, and the restricted Webb interval at
// G = 5, against brute-force base-R weighted refits (wcb3.R -> refs-wcb3-r.json; synthetic seeded
// data). Full enumeration throughout: counts exact; estimate, SE, t, Wald, P and interval at 1e-10.
// Joint Monte Carlo: 5 seeds of 9,999 draws within 3 SE of R's exact P.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createWildCluster, wildClusterJoint } from '../wildcluster.mjs';

const here = p => new URL(p, import.meta.url);
const refs = new Map(JSON.parse(readFileSync(here('refs-wcb3-r.json'), 'utf8')).cases.map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const lm = createLm({ la, dist }), wcb = createWildCluster({ lm, dist });
const fitOf = data => lm.fit({ response: 'y', terms: ['treat', 'x'], ...(data.wt ? { weights: 'wt' } : {}) }, data);
const TOL = 1e-10;
const arr = v => (Array.isArray(v) ? v : [v]);
function near(got, want, what, tol = TOL) {
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: got ${got}, expected ${want}`);
}
function counts(out, t, what) {
  assert.equal(out.draws, t.draws, what + ' draws'); assert.equal(out.G, t.G, what + ' G'); assert.equal(out.N, t.N, what + ' N');
  assert.equal(out.countGreater, t.countGreater, what + ' count >'); assert.equal(out.countGreaterOrEqual, t.countGreaterOrEqual, what + ' count >=');
  near(out.p, t.p, what + ' P'); near(out.pTiesCounted, t.pTiesCounted, what + ' P ties counted');
}
function checkJoint(fit, t, what) {
  const out = wcb.testJoint(fit, { params: t.R, nullValues: arr(t.r), cluster: 'cluster', type: t.type, weights: t.weights, draws: 'all' });
  assert.equal(out.enumerated, true); assert.equal(out.mcSe, 0); assert.equal(out.q, t.R.length);
  arr(t.est).forEach((v, i) => near(out.estimate[i], v, what + ' estimate ' + i));
  near(out.cr1.wald, t.wald, what + ' Wald'); near(out.cr1.F, t.F, what + ' F');
  counts(out, t, what);
  return out;
}
function checkScalar(fit, t, what) {
  const out = wcb.test(fit, { param: t.c, nullValue: t.r, cluster: 'cluster', type: t.type, weights: t.weights, draws: 'all' });
  near(out.estimate, t.est, what + ' estimate'); near(out.cr1.se, t.se, what + ' se'); near(out.cr1.t, t.t, what + ' t');
  counts(out, t, what);
  near(out.interval.lower, t.ci[0], what + ' lower'); near(out.interval.upper, t.ci[1], what + ' upper');
  return out;
}

for (const id of ['joint.G10.rademacher', 'joint.G8.mammen', 'joint.G5.webb']) {
  test(`joint test, full enumeration, ${id}: WCR and WCU, Wald and P at 1e-10`, () => {
    const c = refs.get(id), fit = fitOf(c.data);
    for (const t of c.tests) checkJoint(fit, t, `${id} ${t.type} q=${t.R.length}`);
  });
}

test('joint test with one restriction is the scalar test: same counts and P, F = t^2', () => {
  const fit = fitOf(refs.get('joint.G10.rademacher').data);
  for (const type of ['restricted', 'unrestricted']) for (const [c, r] of [[[0, 1, 0], 0], [[0, 1, 1], 0.5]]) {
    const o = { cluster: 'cluster', type, weights: 'rademacher', draws: 'all' };
    const s = wcb.test(fit, { ...o, param: c, nullValue: r }), j = wcb.testJoint(fit, { ...o, params: [c], nullValues: [r] });
    assert.equal(j.countGreater, s.countGreater); assert.equal(j.countGreaterOrEqual, s.countGreaterOrEqual);
    near(j.cr1.F, s.cr1.t * s.cr1.t, 'F = t^2', 1e-12); near(j.cr1.p, s.cr1.p, 'F p = t p', 1e-9);
  }
});

test('joint test, Monte Carlo: 5 seeds of 9,999 Rademacher draws within 3 SE of R\'s exact P (G = 10)', () => {
  const c = refs.get('joint.G10.rademacher'), fit = fitOf(c.data);
  for (const t of c.tests) {
    const se = Math.sqrt(t.p * (1 - t.p) / 9999);
    for (const seed of [21, 22, 23, 24, 25]) {
      const out = wcb.testJoint(fit, { params: t.R, nullValues: arr(t.r), cluster: 'cluster', type: t.type, weights: 'rademacher', draws: 9999, seed });
      assert.equal(out.seed, seed); assert.equal(out.enumerated, false);
      assert.ok(Math.abs(out.p - t.p) <= 3 * se, `${t.type} q=${t.R.length} seed ${seed}: P ${out.p}, exact ${t.p}, 3 SE ${3 * se}`);
    }
  }
});

test('restricted interval, Webb weights, G = 5 (all 7,776 vectors): P and interval at 1e-10', () => {
  const c = refs.get('ci.G5.webb'), fit = fitOf(c.data);
  for (const t of c.tests) {
    assert.ok(t.linearityCheck < 1e-9);
    checkScalar(fit, t, `ci.G5.webb c=${t.c} r=${t.r}`);
  }
});

for (const id of ['wt.G10.rademacher', 'wt.G6.webb', 'wt.G8.mammen']) {
  test(`case weights, ${id}: scalar (with interval) and joint at 1e-10; zero-weight rows and cluster leave`, () => {
    const c = refs.get(id), fit = fitOf(c.data);
    assert.ok(c.data.wt.some(v => v === 0));
    for (const t of c.tests) {
      const what = `${id} ${t.type} ${t.R ? 'joint' : 'scalar'}`;
      const out = t.R ? checkJoint(fit, t, what) : checkScalar(fit, t, what);
      assert.equal(out.caseWeights, true);
    }
  });
}

test('deliberate errors: ignoring the weights, or a wrong type, changes the answer; refusals', () => {
  const c = refs.get('wt.G10.rademacher'), t = c.tests.find(x => x.R && x.type === 'restricted');
  const plain = { ...c.data }; delete plain.wt;
  const o = { params: t.R, nullValues: t.r, cluster: 'cluster', weights: 'rademacher', draws: 'all' };
  assert.notEqual(wcb.testJoint(fitOf(plain), o).cr1.wald, t.wald);
  assert.notEqual(wcb.testJoint(fitOf(c.data), { ...o, type: 'unrestricted' }).p, t.p);
  const fit = fitOf(refs.get('joint.G10.rademacher').data);
  assert.throws(() => wcb.testJoint(fit, { params: [[0, 1, 0], [0, 2, 0]], cluster: 'cluster' }), /linearly independent/);
  assert.throws(() => wcb.testJoint(fit, { params: ['treat', 'x'], nullValues: [0], cluster: 'cluster' }), /one finite number per restriction/);
  assert.throws(() => wcb.testJoint(fit, { params: [], cluster: 'cluster' }), /params/);
  const four = { ...refs.get('joint.G10.rademacher').data }; four.cluster = four.cluster.map(g => g % 4);
  assert.equal(wcb.testJoint(fitOf(four), { params: ['treat', 'x'], cluster: 'cluster' }).reason, 'fewer-than-5-clusters');
  // More restrictions than clusters allow: a core-level refusal (G = 5, q = 5 needs K >= 5).
  const N = 30, X = Array.from({ length: N }, (_, i) => [1, i % 2, (i * 7) % 5, (i * 3) % 4, Math.sin(i)]);
  const A = [[1, 0, 0, 0, 0], [0, 1, 0, 0, 0], [0, 0, 1, 0, 0], [0, 0, 0, 1, 0], [0, 0, 0, 0, 1]];
  const groups = Array.from({ length: 5 }, (_, g) => Array.from({ length: 6 }, (_, k) => g * 6 + k));
  const out = wildClusterJoint({ X, residuals: X.map((_, i) => Math.cos(i)), coefficients: [0, 0, 0, 0, 0], xtxInv: A, groups, R: A });
  assert.equal(out.reason, 'fewer-clusters-than-restrictions');
});

test('case weights: residuals of zero-weight rows have no effect; joint Monte Carlo on a weighted fit within 3 SE', () => {
  const c = refs.get('wt.G10.rademacher'), fit = fitOf(c.data), wt = c.data.wt;
  const moved = { ...fit, residuals: fit.residuals.map((v, i) => (wt[i] === 0 ? v + 100 : v)) };
  for (const t of c.tests) {
    const o = { cluster: 'cluster', type: t.type, weights: 'rademacher', draws: 'all' };
    const run = f => (t.R ? wcb.testJoint(f, { ...o, params: t.R, nullValues: arr(t.r) }) : wcb.test(f, { ...o, param: t.c, nullValue: t.r }));
    const a = run(fit), b = run(moved);
    assert.equal(b.countGreater, a.countGreater); assert.equal(b.p, a.p);
    if (!t.R) { assert.equal(b.interval.lower, a.interval.lower); assert.equal(b.interval.upper, a.interval.upper); }
    if (!t.R) continue;
    const se = Math.sqrt(t.p * (1 - t.p) / 9999);
    for (const seed of [31, 32, 33, 34, 35]) {
      const m = wcb.testJoint(fit, { ...o, params: t.R, nullValues: arr(t.r), draws: 9999, seed });
      assert.ok(Math.abs(m.p - t.p) <= 3 * se, `${t.type} seed ${seed}: P ${m.p}, exact ${t.p}, 3 SE ${3 * se}`);
      assert.equal(m.degenerate, 0); assert.equal(m.drawWarning, null);
    }
  }
});
