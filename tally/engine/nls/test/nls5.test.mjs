// nls-5: ED ratios at two percents, ED ratios from a shared-parameter fit, linear inequality
// constraints with Kuhn-Tucker checks, the residual bootstrap of shared and ratio fits, and the
// observed-information covariance line. References: test/refs-nls5.json from test/make-nls5-refs.R
// (R 4.3.3 base nls, numDeriv, constrOptim; drc 4.0.0 as a second reference; simulated data, seeds in the script).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNls, STATE } from '../nls.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const nls = createNls({ la, ...(await loadDist()) });
const refs = JSON.parse(readFileSync(here('./refs-nls5.json'), 'utf8')).cases;
const er = JSON.parse(readFileSync(here('./refs-edratio.json'), 'utf8')).cases['G3.edratio.ll4.1'];
const more = JSON.parse(readFileSync(here('./refs-more.json'), 'utf8')).cases;
const rel = (got, ref) => Math.abs(got - ref) / Math.max(Math.abs(ref), 1e-300);
function close(got, ref, tol, what) {
  assert.ok(Number.isFinite(got) && rel(got, ref) <= tol, `${what}: got ${got}, reference ${ref}, relative difference ${rel(got, ref).toExponential(2)} > ${tol}`);
}
const X = er.data.x, yA = er.data.yA, yB = er.data.yB;
const fa = nls.fit('LL4', X, yA), fb = nls.fit('LL4', X, yB);

// ---- 1. two percents, separate curves
for (const key of ['p10_50', 'p50_10', 'p20_80']) test(`edRatio at two percents ${key}: R, SE, ED1, RSS against own R joint nls (1e-6) and profile limits against refit + uniroot (1e-6)`, () => {
  const o = refs['ratio.twoP'][key], r = nls.edRatio(fa, fb, o.p);
  assert.equal(r.status, 'ok');
  close(r.estimate, o.R, 1e-6, 'R'); close(r.se, o.se, 1e-5, 'se'); close(r.ed1, o.ed1, 1e-6, 'ED1');
  close(r.fit.rss, o.rss, 1e-9, 'rss'); assert.equal(r.df, o.df);
  assert.equal(r.profile.lo.state, STATE.VALUE);
  close(r.profile.lo.value, o.profile.lo, 1e-6, 'profile lo'); close(r.profile.hi.value, o.profile.hi, 1e-6, 'profile hi');
});
test('edRatio at two percents: drc EDcomp c(10, 50) estimate (1e-5; drc stops short) and SE (3e-2; drc observed information); same p twice equals the one-p call; swap gives 1/R', () => {
  const d = refs['ratio.twoP'].drc, r = nls.edRatio(fa, fb, [10, 50]);
  assert.equal(d.rows, '1/2:10/50');
  close(r.estimate, d.estimate, 1e-5, 'drc R'); close(r.se, d.se, 3e-2, 'drc se');
  const a = nls.edRatio(fa, fb, [50, 50]), b = nls.edRatio(fa, fb, 50);
  close(a.estimate, b.estimate, 1e-12, 'p twice');
  const s = nls.edRatio(fb, fa, [50, 10]);
  close(s.estimate, 1 / r.estimate, 1e-7, 'swap');
  assert.throws(() => nls.edRatio(fa, fb, [10]), TypeError);
  assert.throws(() => nls.edRatio(fa, fb, [10, '50']), TypeError);
  assert.equal(nls.edRatio(fa, fb, [10, 100]).reason, 'notAvailable');
});

// ---- 2. ratio from a shared fit
const groups = [{ x: X, y: yA }, { x: X, y: yB }];
for (const key of ['b.p50_50', 'b.p10_50', 'bcd.p50_50', 'bcd.p10_50']) test(`edRatioShared ${key}: R, SE, ED1, RSS (equal to the shared fit's) against own R nls (1e-6) and profile limits (1e-6)`, () => {
  const o = refs['ratio.shared'][key], shared = Array.isArray(o.shared) ? o.shared : [o.shared];
  const fs = nls.fitShared('LL4', groups, { shared });
  assert.equal(fs.status, 'ok');
  const r = nls.edRatioShared(fs, o.p);
  assert.equal(r.status, 'ok');
  close(r.estimate, o.R, 1e-6, 'R'); close(r.se, o.se, 1e-5, 'se'); close(r.ed1, o.ed1, 1e-6, 'ED1');
  close(r.fit.rss, o.rss, 1e-9, 'rss'); close(r.fit.rss, fs.rss, 1e-9, 'rss = shared fit'); assert.equal(r.df, o.df);
  close(r.profile.lo.value, o.profile.lo, 1e-6, 'profile lo'); close(r.profile.hi.value, o.profile.hi, 1e-6, 'profile hi');
  assert.equal(r.fieller.lo.state, STATE.VALUE);
  assert.ok(r.fieller.lo.value < r.estimate && r.fieller.hi.value > r.estimate);
});
test('edRatioShared: drc EDcomp on a pmodels common-slope fit (1e-5, SE 3e-2); curves [2, 1] gives 1/R; refusals', () => {
  const fs = nls.fitShared('LL4', groups, { shared: ['b'] }), r = nls.edRatioShared(fs, 50), d = refs['ratio.shared']['drc.b.p50'];
  close(r.estimate, d.estimate, 1e-5, 'drc R'); close(r.se, d.se, 3e-2, 'drc se');
  close(nls.edRatioShared(fs, 50, { curves: [2, 1] }).estimate, 1 / r.estimate, 1e-7, 'swap');
  assert.equal(nls.edRatioShared(nls.fitShared('LL4', groups, { shared: ['e'] }), 50).reason, 'eShared');
  assert.equal(nls.edRatioShared(fs, 50, { curves: [1, 3] }).reason, 'badCurves');
  assert.equal(nls.edRatioShared(fs, 50, { curves: [1, 1] }).reason, 'badCurves');
  assert.equal(nls.edRatioShared(fa, 50).reason, 'notAvailable');
  assert.equal(nls.edRatioShared(nls.fitShared('MM', [{ x: [1, 2, 3, 4, 5], y: [1, 1.6, 2, 2.2, 2.3] }, { x: [1, 2, 3, 4, 5], y: [1.1, 1.7, 2.1, 2.3, 2.5] }], { shared: ['K'] }), 50).reason, 'notAvailable');
  assert.equal(nls.edRatioShared(null, 50).reason, 'noFit');
  assert.equal(nls.edRatioShared({ status: 'ok', pb: { model: fs.pb.model } }, 50).reason, 'notAvailable');   // forged
  assert.equal(nls.edRatio({ status: 'ok', pb: { model: fa.pb.model } }, fb, 50).reason, 'noFit');
  assert.throws(() => nls.edRatioShared(fs, '50'), TypeError);
});

// ---- 3. constraints
test('constraint d.1 <= d.2 on a common-slope fit: active; equals R nls with d common (estimates 1e-6, SEs 1e-5, RSS 1e-9), constrOptim (1e-6) and the multiplier from numDeriv (1e-4)', () => {
  const o = refs['constraint.dOrder'], g2 = [{ x: X, y: o.y1 }, { x: X, y: o.y2 }];
  const free = nls.fitShared('LL4', g2, { shared: ['b'] });
  close(free.estimates['d.1'], o.unconstrained.d1, 1e-6, 'unconstrained d.1');
  const r = nls.fitShared('LL4', g2, { shared: ['b'], constraints: [{ coef: { 'd.1': 1, 'd.2': -1 }, upper: 0 }] });
  assert.equal(r.status, 'boundary'); assert.equal(r.reason, 'atConstraint'); assert.equal(r.validated, 'selfOnly');
  assert.equal(r.active.length, 1);
  const map = { b: 'b', 'c.1': 'c1', 'e.1': 'e1', 'c.2': 'c2', 'e.2': 'e2', 'd.1': 'd', 'd.2': 'd' };
  for (const [k, v] of Object.entries(map)) { close(r.estimates[k], o.estimates[v], 1e-6, k); close(r.se[k], o.se[v], 1e-5, `se ${k}`); }
  close(r.rss, o.rss, 1e-9, 'rss'); assert.equal(r.df, o.df);
  close(r.rss, o.constrOptim.value, 1e-9, 'constrOptim RSS');
  close(r.estimates['d.1'], o.constrOptim.par[2], 1e-6, 'constrOptim d');
  close(r.active[0].multiplier, o.multiplier, 1e-4, 'multiplier');
  assert.ok(r.active[0].multiplier > 0);
  assert.equal(nls.profile(r, 'b').lo.state, STATE.NOT_COMPUTED);
  assert.equal(nls.edRatioShared(r, 50).reason, 'atConstraint');
  assert.equal(nls.bootstrap(r).reason, 'noFit');
});
test('constraint met by the free fit: unchanged, status ok, active empty; a constraint held active with a negative multiplier fails Kuhn-Tucker', () => {
  const o = refs['constraint.dOrder'], g2 = [{ x: X, y: o.y1 }, { x: X, y: o.y2 }];
  const free = nls.fitShared('LL4', g2, { shared: ['b'] });
  const r = nls.fitShared('LL4', g2, { shared: ['b'], constraints: [{ coef: { 'd.1': 1, 'd.2': -1 }, upper: 10 }] });
  assert.equal(r.status, 'ok'); assert.deepEqual(r.constraints.active, []);
  close(r.rss, free.rss, 1e-12, 'rss');
  // two constraints, one binding (d.1 <= d.2) and one that is not needed once it binds (c.1 <= 50)
  const t = nls.fitShared('LL4', g2, { shared: ['b'], constraints: [{ coef: { 'd.1': 1, 'd.2': -1 }, upper: 0 }, { coef: { 'c.1': 1 }, upper: 50 }] });
  assert.equal(t.reason, 'atConstraint'); assert.deepEqual(t.active.map(a => a.constraint), [0]);
  close(t.rss, o.rss, 1e-9, 'rss');
  // the subset with c.1 = 50 held is feasible but fails Kuhn-Tucker (its multiplier is negative)
  const both = t.tried.find(e => e.active.length === 2), only1 = t.tried.find(e => e.active.length === 1 && e.active[0] === 1);
  assert.equal(both.feasible, true); assert.equal(both.kuhnTucker, false); assert.equal(only1.kuhnTucker, false);
});
test('constraints c >= 0 and d <= 100 on one LL4 curve: both active; equal R nls port with the box (1e-6, RSS 1e-9) and the fit with c = 0, d = 100 (SEs 1e-5)', () => {
  const o = refs['constraint.box'];
  const u = nls.fit('LL4', X, o.y);
  close(u.estimates.c, o.unconstrained.c, 1e-5, 'unconstrained c');
  const r = nls.fit('LL4', X, o.y, { constraints: [{ coef: { c: 1 }, lower: 0 }, { coef: { d: 2 }, upper: 200 }] });
  assert.equal(r.reason, 'atConstraint'); assert.deepEqual(r.active.map(a => a.constraint), [0, 1]);
  for (const k of ['b', 'c', 'd', 'e']) close(r.estimates[k] + (k === 'c' ? 1 : 0), o.port[k] + (k === 'c' ? 1 : 0), 1e-6, k);
  close(r.rss, o.portRss, 1e-9, 'rss port'); close(r.rss, o.heldRss, 1e-9, 'rss held');
  close(r.se.b, o.heldSe.b, 1e-5, 'se b'); close(r.se.e, o.heldSe.e, 1e-5, 'se e');
  assert.equal(r.se.c, 0); assert.equal(r.df, X.length - 2);
  assert.ok(r.active.every(a => a.multiplier > 0));
});
test('constraints: refusals and an infeasible combination', () => {
  const y = refs['constraint.box'].y;
  assert.equal(nls.fit('LL4', X, y, { constraints: [{ coef: { z: 1 }, lower: 0 }] }).reason, 'badConstraints');
  assert.equal(nls.fit('LL4', X, y, { constraints: [{ coef: { c: 1 }, lower: 0, upper: 1 }] }).reason, 'badConstraints');
  assert.equal(nls.fit('LL4', X, y, { constraints: [{ coef: { c: 0 }, lower: 0 }] }).reason, 'badConstraints');
  assert.equal(nls.fit('LL4', X, y, { constraints: [{ coef: { c: NaN }, lower: 0 }] }).reason, 'badConstraints');
  assert.equal(nls.fit('LL4', X, y, { constraints: [] }).reason, 'badConstraints');
  assert.equal(nls.fit('LL4', X, y, { constraints: [{ coef: { c: 1e-300 }, lower: 1e10 }] }).reason, 'badConstraints');   // c >= 1e310 overflows
  assert.equal(nls.fit('LL4', X, y, { constraints: 'c>0' }).reason, 'badConstraints');
  assert.equal(nls.fit('LL4', X, y, { constraints: Array(7).fill({ coef: { c: 1 }, lower: 0 }) }).reason, 'tooManyConstraints');
  assert.equal(nls.fit('LL4', X, y, { constraints: [{ coef: { c: 1 }, lower: 0 }], bounds: { b: { lower: 0 } } }).reason, 'constraintsWithBoundsOrFixed');
  assert.equal(nls.fit('LL4', X, y, { constraints: [{ coef: { c: 1 }, lower: 0 }], fixed: { b: 1 } }).reason, 'constraintsWithBoundsOrFixed');
  // c >= 10 and c <= 5 cannot both hold
  const r = nls.fit('LL4', X, y, { constraints: [{ coef: { c: 1 }, lower: 10 }, { coef: { c: 1 }, upper: 5 }] });
  assert.equal(r.status, 'failed'); assert.equal(r.reason, 'constraintsNotMet');
});

// ---- 4. bootstrap of shared and ratio fits on R's index matrices
test('bootstrap of the common-slope shared fit on R\'s index matrix: SE, mean and percentile limits equal the base-R loop (1e-6)', () => {
  const o = refs['boot.shared'], fs = nls.fitShared('LL4', groups, { shared: ['b'] });
  const map = { b: 'b', 'c.1': 'c1', 'd.1': 'd1', 'e.1': 'e1', 'c.2': 'c2', 'd.2': 'd2', 'e.2': 'e2' };
  for (const [k, v] of Object.entries(map)) close(fs.estimates[k], o.estimates[v], 1e-6, k);
  const bt = nls.bootstrap(fs, { indices: o.indices });
  assert.equal(bt.status, 'ok'); assert.equal(bt.used, 200);
  for (const [k, v] of Object.entries(map)) {
    close(bt.se[k], o.se[v], 1e-6, `se ${k}`); close(bt.mean[k], o.mean[v], 1e-6, `mean ${k}`);
    close(bt.percentile[k].lo, o.lo[v], 1e-6, `lo ${k}`); close(bt.percentile[k].hi, o.hi[v], 1e-6, `hi ${k}`);
  }
});
test('bootstrap of the ED50 ratio fit (edRatio().fit) on R\'s index matrix: R and ED1 equal the base-R loop (1e-6)', () => {
  const o = refs['boot.ratio'], r = nls.edRatio(fa, fb, 50);
  close(r.estimate, o.R, 1e-6, 'R');
  const bt = nls.bootstrap(r.fit, { indices: o.indices });
  assert.equal(bt.used, 200);
  for (const [k, v] of [['R', 'R'], ['ED.1', 'E1']]) {
    close(bt.se[k], o.se[v], 1e-6, `se ${k}`); close(bt.mean[k], o.mean[v], 1e-6, `mean ${k}`);
    close(bt.percentile[k].lo, o.lo[v], 1e-6, `lo ${k}`); close(bt.percentile[k].hi, o.hi[v], 1e-6, `hi ${k}`);
  }
});

// ---- 5. observed information
test('diagnostics observed: covariance 2 s^2 H^-1 against R numDeriv (LL4, MM; 1e-6) and drc vcov SEs (1e-4); Gauss-Newton cov unchanged', () => {
  const o = refs.observed, d = nls.diagnostics(fa);
  assert.equal(d.observed.status, 'ok');
  ['b', 'c', 'd', 'e'].forEach((k, a) => {
    close(d.observed.se[k], o.ll4.se[a], 1e-6, `se ${k}`); close(d.observed.se[k], o.ll4.drcSe[a], 1e-4, `drc se ${k}`);
    ['b', 'c', 'd', 'e'].forEach((_, b) => close(d.observed.cov[a][b], o.ll4.cov[a][b], 1e-6, `cov ${a}${b}`));
  });
  assert.deepEqual(d.cov, fa.cov);
  const m = nls.fit('MM', more['boot.mm'].x, more['boot.mm'].y), dm = nls.diagnostics(m);
  close(dm.observed.se.Vm, o.mm.se[0], 1e-6, 'MM se Vm'); close(dm.observed.se.K, o.mm.se[1], 1e-6, 'MM se K');
  close(dm.observed.cov[0][1], o.mm.cov[0][1], 1e-6, 'MM cov');
  const w = more['boot.mm.weighted'], mw = nls.fit('MM', more['boot.mm'].x, w.y, { weights: w.w }), dw = nls.diagnostics(mw);
  close(mw.estimates.Vm, o.mmWeighted.estimates.Vm, 1e-6, 'weighted Vm');
  close(dw.observed.se.Vm, o.mmWeighted.se[0], 1e-6, 'weighted se Vm'); close(dw.observed.se.K, o.mmWeighted.se[1], 1e-6, 'weighted se K');
  close(dw.observed.cov[0][1], o.mmWeighted.cov[0][1], 1e-6, 'weighted cov');
});
