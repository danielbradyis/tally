// Row 10.25: a fitted nonlinear parameter tested against a stated value (nls.mjs testParameter), job stats-a, 28 Nov 2026.
// Step 0 (test what exists first): the fit, Wald line and profile interval that the test is built on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createNls, STATE } from '../nls.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const rules = JSON.parse(readFileSync(here('../../../docs/research/2026-11-16 R reference values/refs-rules.json'), 'utf8')).cases;
const byId = id => (Array.isArray(rules) ? rules.find(c => c.id === id) : rules[id]);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const nls = createNls({ la, ...dist });
const rel = (got, ref) => Math.abs(got - ref) / Math.max(Math.abs(ref), 1e-300);
const close = (got, ref, tol, what) => assert.ok(Number.isFinite(got) && rel(got, ref) <= tol, `${what}: got ${got}, reference ${ref}`);
const RYE = byId('G3.ryegrass.1').inputs, FLY = byId('G3.fit4pl.fly.1').inputs;

test('step 0, existing: the Wald line is estimate / SE, and its interval is the estimate plus or minus t x SE', () => {
  const f = nls.fit('LL4', RYE.conc, RYE.rootl);
  assert.equal(f.status, 'ok'); assert.equal(f.df, 20);
  const tc = dist.tInv(0.975, f.df);
  for (const nm of f.names) {
    close(f.wald[nm].t, f.estimates[nm] / f.se[nm], 1e-13, nm + ' t');
    close(f.wald[nm].hi - f.wald[nm].lo, 2 * tc * f.se[nm], 1e-12, nm + ' width');
  }
});

test('step 0, existing: a refit with the parameter held at a profile limit has the cutoff RSS (F on 1 and df)', () => {
  for (const [x, y] of [[RYE.conc, RYE.rootl], [FLY.dose_uM, FLY.index]]) {
    const f = nls.fit('LL4', x, y);
    for (const nm of ['e', 'd']) {
      const pr = nls.profile(f, nm);
      close(pr.cutoffRss, f.rss * (1 + dist.fInv(0.95, 1, f.df) / f.df), 1e-12, 'cutoff');
      for (const side of [pr.lo, pr.hi]) {
        assert.equal(side.state, STATE.VALUE);
        const g = nls.fit('LL4', x, y, { fixed: { [nm]: side.value }, starts: [f.estimates] });
        close(g.rss, pr.cutoffRss, 1e-7, `${nm} held at ${side.value}`);
      }
    }
  }
});

// ---- Row 10.25: testParameter ----
// Outside reference (test/make_refs_paramtest.py, SciPy 1.18.1 least_squares, stats.t and stats.f; refs-paramtest-py.json):
// ryegrass 4PL (the data of G3.ryegrass.1) and Puromycin Michaelis-Menten (Bates and Watts 1988: Vm 212.7, K 0.0641).
// Tolerance: t, F and RSS 1e-6 relative (SciPy's Jacobian is numerical); p 1e-5 relative.
const PY = JSON.parse(readFileSync(here('./refs-paramtest-py.json'), 'utf8'));
for (const [id, c] of Object.entries(PY).filter(([, v]) => v && v.model)) test(`testParameter, ${id}: Wald t, extra sum-of-squares F and both p values as SciPy`, () => {
  const f = nls.fit(c.model, c.x, c.y);
  assert.equal(f.status, 'ok'); assert.equal(f.df, c.df); close(f.rss, c.rss, 1e-9, 'rss');
  assert.ok(c.tests.length >= 4);
  for (const t of c.tests) {
    const r = nls.testParameter(f, t.parameter, t.value), w = `${t.parameter} against ${t.value}`;
    assert.equal(r.status, 'ok', w); assert.equal(r.parameter, t.parameter); assert.equal(r.value, t.value); assert.equal(r.df, c.df); assert.equal(r.level, 0.95);
    close(r.estimate, c.estimates[t.parameter], 1e-7, w + ' estimate'); close(r.se, c.se[t.parameter], 1e-6, w + ' se');
    close(r.wald.t, t.wald_t, 1e-6, w + ' wald t'); close(r.wald.p, t.wald_p, 1e-5, w + ' wald p');
    if (t.log_t !== undefined) { close(r.wald.log.t, t.log_t, 1e-6, w + ' log t'); close(r.wald.log.p, t.log_p, 1e-5, w + ' log p'); } else assert.equal(r.wald.log, undefined);
    assert.equal(r.profile.state, STATE.VALUE, w);
    close(r.profile.rss0, t.rss0, 1e-8, w + ' rss0'); close(r.profile.F, t.F, 1e-6, w + ' F'); close(r.profile.p, t.profile_p, 1e-5, w + ' profile p');
    close(Math.abs(r.profile.tau), Math.sqrt(t.F), 1e-6, w + ' tau'); assert.equal(Math.sign(r.profile.tau), Math.sign(r.estimate - t.value));
    assert.equal(r.reported, 'profile'); assert.equal(r.p, r.profile.p); assert.equal(r.differs, t.profile_p < 0.05, w + ' differs');
    // the interval check: the value is inside the 95% profile interval exactly when the profile p is above 0.05
    assert.equal(r.inside, t.profile_p > 0.05, w + ' inside the profile interval');
    assert.deepEqual(r.interval, nls.profile(f, t.parameter), w + ' interval is profile()');
  }
});

test('testParameter invariants: against the fitted value p = 1; a value at a profile limit has p = 1 - level; the level moves the interval, not p', () => {
  const f = nls.fit('LL4', RYE.conc, RYE.rootl);
  for (const nm of f.names) {
    const r = nls.testParameter(f, nm, f.estimates[nm]);
    assert.equal(r.wald.t, 0); assert.equal(r.wald.p, 1); close(r.profile.p, 1, 1e-6, nm + ' profile p'); assert.ok(r.profile.F < 1e-9); assert.equal(r.inside, true); assert.equal(r.differs, false);
    for (const level of [0.95, 0.8]) {
      const pr = nls.profile(f, nm, { level });
      for (const side of [pr.lo, pr.hi]) if (side.state === STATE.VALUE) close(nls.testParameter(f, nm, side.value, { level }).profile.p, 1 - level, 1e-6, `${nm} at its ${level} limit`);
    }
    // just inside and just outside the 95% limits
    const pr = nls.profile(f, nm);
    if (pr.hi.state === STATE.VALUE) {
      const span = pr.hi.value - f.estimates[nm], a = nls.testParameter(f, nm, pr.hi.value - 0.01 * span), b = nls.testParameter(f, nm, pr.hi.value + 0.01 * span);
      assert.equal(a.inside, true); assert.equal(a.differs, false); assert.ok(a.p > 0.05);
      assert.equal(b.inside, false); assert.equal(b.differs, true); assert.ok(b.p < 0.05);
    }
  }
  const a = nls.testParameter(f, 'e', 3.5), b = nls.testParameter(f, 'e', 3.5, { level: 0.99 });
  assert.equal(a.p, b.p); assert.equal(a.wald.t, b.wald.t); assert.equal(a.differs, true); assert.equal(b.differs, false); assert.equal(b.inside, true); assert.ok(b.wald.hi > a.wald.hi);
  // p falls as the value moves away from the estimate, on both sides
  let last = 1; for (const k of [0.1, 0.3, 0.6, 1, 1.5]) { const p = nls.testParameter(f, 'd', f.estimates.d + k).p; assert.ok(p < last, 'above ' + k); last = p; }
  last = 1; for (const k of [0.1, 0.3, 0.6, 1, 1.5]) { const p = nls.testParameter(f, 'd', f.estimates.d - k).p; assert.ok(p < last, 'below ' + k); last = p; }
});

test('testParameter: weights, a fixed parameter and a one-parameter fit', () => {
  // a weight of 2 equals the row entered twice (the estimate and RSS agree; df differ, so compare F x df)
  const x = [...RYE.conc], y = [...RYE.rootl], w = x.map((_, i) => (i === 3 ? 2 : 1));
  const fw = nls.fit('LL4', x, y, { weights: w }), fd = nls.fit('LL4', [...x, x[3]], [...y, y[3]]);
  const tw = nls.testParameter(fw, 'e', 3.5), td = nls.testParameter(fd, 'e', 3.5);
  close(tw.profile.rss0, td.profile.rss0, 1e-8, 'rss0'); close(tw.profile.F / fw.df, td.profile.F / fd.df, 1e-7, 'F per df');
  // c fixed at 0: the other three can be tested, c cannot
  const f3 = nls.fit('LL4', x, y, { fixed: { c: 0 } }), l3 = nls.fit('LL3', x, y);
  close(nls.testParameter(f3, 'e', 3.5).profile.F, nls.testParameter(l3, 'e', 3.5).profile.F, 1e-7, '4PL with c fixed equals 3PL');
  assert.deepEqual(nls.testParameter(f3, 'c', 0.1), { status: 'failed', reason: 'unknownParameter' });
  // one free parameter: the refit has nothing left to fit; F from the curve at the value
  const one = nls.fit('LL4', x, y, { fixed: { b: 2.3, c: 0.4, d: 7.8 } }), r = nls.testParameter(one, 'e', 3.2);
  assert.equal(one.status, 'ok'); assert.equal(r.profile.state, STATE.VALUE);
  const rss0 = x.reduce((s, v, i) => { const h = v > 0 ? 1 / (1 + (v / 3.2) ** 2.3) : 1; return s + (y[i] - (0.4 + 7.4 * h)) ** 2; }, 0);
  close(r.profile.rss0, rss0, 1e-12, 'rss0 by hand'); close(r.profile.F, (rss0 - one.rss) / (one.rss / one.df), 1e-10, 'F by hand');
});

test('testParameter refuses what it cannot test, with the reason', () => {
  const f = nls.fit('LL4', RYE.conc, RYE.rootl);
  assert.equal(nls.testParameter(null, 'e', 1).reason, 'noFit'); assert.equal(nls.testParameter({ status: 'failed' }, 'e', 1).reason, 'noFit');
  assert.equal(nls.testParameter(f, 'zz', 1).reason, 'unknownParameter'); assert.equal(nls.testParameter(f, 'constructor', 1).reason, 'unknownParameter'); assert.equal(nls.testParameter(f, 3, 1).reason, 'unknownParameter');
  for (const v of [NaN, Infinity, '3', null, undefined]) assert.equal(nls.testParameter(f, 'e', v).reason, 'badValue', String(v));
  for (const v of [0, -2]) { const r = nls.testParameter(f, 'e', v); assert.equal(r.status, 'failed'); assert.equal(r.reason, 'valueOutsideRange'); assert.deepEqual(r.range, { lower: 0, upper: Infinity }); }
  assert.equal(nls.testParameter(f, 'c', -2).status, 'ok');   // a bottom below 0 can be asked
  const fb = nls.fit('LL4', RYE.conc, RYE.rootl, { bounds: { d: { lower: 5, upper: 10 } } });
  assert.equal(nls.testParameter(fb, 'd', 12).reason, 'valueOutsideRange'); assert.equal(nls.testParameter(fb, 'd', 8).status, 'ok');
  for (const o of [3, 'x', [], { level: 1 }, { level: 0 }, { level: '0.9' }, { control: 3 }]) assert.equal(nls.testParameter(f, 'e', 3, o).reason, 'badOptions', JSON.stringify(o));
  assert.equal(createNls({ la, tInv: dist.tInv, fInv: dist.fInv }).testParameter(f, 'e', 3).reason, 'notAvailable');
});
