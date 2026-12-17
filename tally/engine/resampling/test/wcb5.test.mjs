// Multiway wild cluster bootstrap (multiway.mjs) with case weights, fixed effects (dummies and
// absorbed) and three dimensions, against brute-force R refits with sandwich::vcovCL per weight
// vector (wcb5.R -> refs-wcb5-r.json; synthetic seeded data). Full enumeration (Rademacher):
// counts exact; estimate, SE, t, Wald, P and interval at 1e-9 (absorbed fits: the within
// transformation converges to 1e-13, so 1e-8). Each fixed-effect case runs on both lm paths.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { createRobust } from '../../lm/robust.mjs';
import { createAbsorb } from '../../lm/absorb.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMultiwayWild } from '../multiway.mjs';

const here = p => new URL(p, import.meta.url);
const refs = JSON.parse(readFileSync(here('refs-wcb5-r.json'), 'utf8')).cases;
const byId = new Map(refs.map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const lm = createLm({ la, dist }), robust = createRobust({ la, dist }), absorb = createAbsorb({ la, dist });
const mw = createMultiwayWild({ lm, robust, la, dist });
const arr = v => (Array.isArray(v) ? v : [v]);
function near(got, want, what, tol) {
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: got ${got}, expected ${want}`);
}
const model = c => ({ response: 'y', terms: arr(c.js.terms), ...(c.js.weights ? { weights: c.js.weights } : {}) });
// The R combination is over the reported block (names in c.block); map it onto the fit's names.
const onFit = (fit, block, v) => fit.names.map(n => { const k = block.indexOf(n); return k < 0 ? 0 : v[k]; });
function fits(c) {
  if (!c.js.fixedEffects) return [{ path: 'lm', fit: lm.fit(model(c), c.data), opts: {} }];
  const fe = arr(c.js.fixedEffects);
  return [
    { path: 'dummies', fit: absorb.fit(model(c), c.data, { fixedEffects: fe, method: 'dummies' }), opts: { kCount: c.js.kCount } },
    { path: 'within', fit: absorb.fit(model(c), c.data, { fixedEffects: fe, method: 'within' }), opts: { kCount: c.js.kCount } },
  ];
}
function check(c, f, tol) {
  const base = { clusters: arr(c.dims), bootCluster: c.boot, fix: c.fix, weights: 'rademacher', draws: 'all', ...f.opts };
  c.tests.forEach((t, i) => {
    const what = `${c.id} ${f.path} #${i} ${t.kind} ${t.type}`;
    const out = t.kind === 'scalar'
      ? mw.test(f.fit, { ...base, param: onFit(f.fit, arr(c.block), arr(t.c)), nullValue: t.r, type: t.type })
      : mw.testJoint(f.fit, { ...base, params: t.R.map(row => onFit(f.fit, arr(c.block), row)), nullValues: arr(t.r), type: t.type });
    assert.equal(out.defined, true, what);
    assert.equal(out.draws, t.draws, what + ' draws');
    assert.equal(out.countGreater, t.countGreater, what + ' count >'); assert.equal(out.countGreaterOrEqual, t.countGreaterOrEqual, what + ' count >=');
    assert.equal(out.degenerate, t.degenerate, what + ' degenerate');
    near(out.p, t.p, what + ' P', tol); near(out.pTiesCounted, t.pTiesCounted, what + ' P ties', tol);
    if (c.js.weights) assert.equal(out.caseWeights, true, what + ' case weights flagged');
    if (c.js.fixedEffects) assert.equal(out.fixedEffects.K, c.K, what + ' K');
    if (c.js.observedFixed) assert.equal(out.observedFixed, true, what + ' observed variance fixed');
    if (t.kind === 'scalar') {
      near(out.estimate, t.est, what + ' estimate', tol); near(out.multiway.se, t.se, what + ' se', tol); near(out.multiway.t, t.t, what + ' t', tol);
      near(out.interval.lower, t.ci[0], what + ' lower', tol); near(out.interval.upper, t.ci[1], what + ' upper', tol);
    } else {
      arr(out.estimate).forEach((v, j) => near(v, arr(t.est)[j], what + ' estimate ' + j, tol));
      near(out.multiway.wald, t.wald, what + ' Wald', tol); near(out.multiway.F, t.F, what + ' F', tol);
    }
  });
}

for (const c of refs) {
  for (const f of fits(c)) {
    test(`${c.id} (${f.path}): every test against R vcovCL refits (full enumeration)`, () => check(c, f, f.path === 'within' ? 1e-8 : 1e-9));
  }
}

test('absorbed fixed effects: the projection is used only when a fixed effect is not nested in the bootstrap clusters', () => {
  const c = byId.get('F2.fe-b.boot-a.full'), m = model(c);
  const within = absorb.fit(m, c.data, { fixedEffects: ['b'], method: 'within' }), dummies = absorb.fit(m, c.data, { fixedEffects: ['b'], method: 'dummies' });
  const o = { clusters: ['a', 'b'], kCount: 'full', weights: 'rademacher', draws: 'all' };
  const viaA = mw.test(within, { ...o, param: 'x' });
  assert.equal(viaA.fixedEffects.projected, true);
  // Bootstrap by b: the fixed effect b is nested, nothing is projected; the dummy path (exact by
  // construction) must agree.
  const wb = mw.test(within, { ...o, param: 'x', bootCluster: 'b' }), db = mw.test(dummies, { ...o, param: onFit(dummies, ['x'], [1]), bootCluster: 'b' });
  assert.equal(wb.fixedEffects.projected, false);
  assert.equal(wb.countGreater, db.countGreater);
  near(wb.p, db.p, 'boot b P', 1e-9); near(wb.interval.lower, db.interval.lower, 'boot b lower', 1e-8); near(wb.interval.upper, db.interval.upper, 'boot b upper', 1e-8);
});

test('fixed effects: an absorbed column cannot be tested; the dummy path blanks and refuses it', () => {
  const c = byId.get('F1.fe-ab.boot-a.nested'), m = model(c);
  const dummies = absorb.fit(m, c.data, { fixedEffects: ['a', 'b'], method: 'dummies' });
  const o = { clusters: ['a', 'b'], kCount: 'nested', seed: 1, draws: 99 };
  assert.throws(() => mw.test(dummies, { ...o, param: '(Intercept)' }), /absorbed fixed-effect column/);
  assert.throws(() => mw.testJoint(dummies, { ...o, params: ['x', dummies.names[3]] }), /absorbed fixed-effect column/);
});

test('observed variance fixed to rank 1: the joint test of both coefficients is refused (singular-variance)', () => {
  const c = byId.get('F5.fe-b.observed-fix.boot-a');
  const f = absorb.fit(model(c), c.data, { fixedEffects: ['b'], method: 'dummies' });
  const out = mw.testJoint(f, { clusters: ['a', 'b'], bootCluster: 'a', kCount: 'full', params: ['x', 'x2'], nullValues: [0, 0], draws: 'all', weights: 'rademacher' });
  assert.equal(out.defined, false); assert.equal(out.reason, 'singular-variance'); assert.equal(out.observedFixed, true);
});
