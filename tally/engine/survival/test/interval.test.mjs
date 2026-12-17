// Interval-censored survival (interval.mjs) against stored R reference values (interval 1.1-1.0,
// icenReg 2.0.16, Icens 1.74.0, glm cloglog; numbers only, no code taken), R survfit on the synthetic
// two-group set of rcheck.R (exact times reduce Turnbull to Kaplan-Meier), properties and deliberate-error checks.
// Run: npm test (from tally/engine/survival).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createInterval } from '../interval.mjs';

const here = (p) => new URL(p, import.meta.url);
const json = (p) => JSON.parse(readFileSync(here(p), 'utf8'));
const refs = new Map(json('../../../docs/research/2026-11-16 R reference values/refs-interval.json').cases.map((c) => [c.id, c]));
const RC = json('rcheck.json'); // synthetic two-group set and R survfit S(20), made by rcheck.R (NOTES-DATA.md)
const ic = createInterval({ dist: await loadDist() });

const close = (got, want, rel, abs = 0) => Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want);
const near = (label, got, want, rel, abs) => assert.ok(close(got, want, rel, abs), `${label}: got ${got}, expected ${want}`);
const far = (label, got, want, rel) => assert.ok(!close(got, want, rel), `${label}: ${got} should miss ${want} at rel ${rel}`);
const dataOf = (c) => { const a = c.args[0]; return { left: a.left, right: a.right.map((v) => (v === null ? Infinity : v)), group: a.group }; };
const pos = (f) => f.intervals.filter((x) => x.p > 0);

for (const name of ['fly', 'visits']) {
  const N = refs.get(`G6.icNpmle.${name}`), T = refs.get(`G6.icTest.${name}`), P = refs.get(`G6.icPh.${name}`);
  const d = dataOf(N);

  test(`${name}: Turnbull NPMLE against icenReg ic_np, Icens EMICM and interval icfit`, () => {
    const f = ic.npmle(d);
    assert.equal(f.ok, true);
    assert.ok(f.kkt.maxViolation <= 1e-10, `KKT ${f.kkt.maxViolation}`);
    const R = N.expect.pooled;
    assert.equal(f.intervals.length, R.p.length);
    f.intervals.forEach((x, j) => {
      near(`left[${j}]`, x.left, R.left[j], 1e-9); near(`right[${j}]`, x.right, R.right[j], 1e-9, 0);
      near(`p[${j}]`, x.p, R.p[j], 0, 1e-6);
    });
    near('logLik', f.logLik, R.llk, 1e-9);
    near('sum p', f.intervals.reduce((s, x) => s + x.p, 0), 1, 0, 1e-12);
    const E = N.checks[0].values;
    pos(f).forEach((x) => { const j = E.left.findIndex((l, k) => close(l, x.left, 1e-9, 1e-9) && (E.right[k] === x.right || close(E.right[k], x.right, 1e-9, 1e-9))); near(`EMICM ${x.left}`, x.p, E.p[j], 0, 1e-6); });
    const I = N.checks[1].values;
    assert.equal(pos(f).length, I.p.length, 'icfit lists the positive-mass intervals');
    pos(f).forEach((x, j) => { near(`icfit left[${j}]`, x.left, I.left[j], 1e-9, 1e-9); near(`icfit p[${j}]`, x.p, I.p[j], 0, 1e-9); });
    for (const [g, G] of Object.entries(N.expect.groups)) {
      const pg = pos(f.groups[g]);
      assert.equal(pg.length, G.p.length, `group ${g} support size`);
      pg.forEach((x, j) => { near(`group ${g} left`, x.left, G.left[j], 1e-9, 1e-9); near(`group ${g} p[${j}]`, x.p, G.p[j], 0, 1e-9); });
    }
  });

  test(`${name}: generalised log-rank tests against interval ictest`, () => {
    for (const [key, R] of Object.entries(T.expect)) {
      const [scores, method] = key.split('.');
      const t = ic.test(d, { scores, method });
      assert.equal(t.ok, true, key);
      const Rstat = Array.isArray(R.statistic) ? R.statistic.flat()[0] : R.statistic;
      if (t.groups.length === 2 && method === 'pclt') { // R reports z for two groups
        near(`${key} z (sign as R)`, t.z, Rstat, 1e-7);
        near(`${key} chi2`, t.statistic, Rstat * Rstat, 1e-7);
      } else near(`${key} statistic`, t.statistic, Rstat, 1e-7);
      near(`${key} p`, t.p, Array.isArray(R.p) ? R.p.flat()[0] : R.p, 1e-6);
      t.groups.forEach((g, r) => near(`${key} U ${g.group}`, g.U, R.U[r], 1e-6, 1e-8));
    }
  });

  test(`${name}: grouped-continuous proportional hazards`, () => {
    const f = ic.ph(d);
    assert.equal(f.ok, true, f.reason);
    [].concat(P.expect.coef).forEach((b, r) => near(`coef ${r}`, f.coefficients[r].coef, b, P.tol.rel));
    near('logLik', f.logLik, P.expect.logLik, 1e-8);
    if (name === 'fly') {
      assert.equal(f.grid, true, 'daily grid recognised');
      P.expect.seObserved.forEach((s, r) => near(`observed SE ${r}`, f.coefficients[r].se, s, 1e-5));
      P.expect.seExpected.forEach((s, r) => far(`expected-information SE ${r} (glm) is not what is reported`, f.coefficients[r].se, s, 1e-4));
      [].concat(P.checks[0].values.coef).forEach((b, r) => near(`ic_sp coef ${r}`, f.coefficients[r].coef, b, 1e-5));
    } else assert.equal(f.grid, false);
    near('likelihood-ratio', f.lr.statistic, 2 * (f.logLik - f.logLik0), 1e-12);
    assert.ok(f.lr.statistic > 0);
  });
}

test('exact times and right-censoring: Turnbull is Kaplan-Meier (synthetic two-group set, R survfit)', () => {
  const a = RC.syn, pick = (g) => a.time.map((_, i) => i).filter((i) => a.x[i] === g);
  for (const g of [0, 1]) {
    const k = pick(g), key = 'group' + g;
    const f = ic.npmle({ left: k.map((i) => a.time[i]), right: k.map((i) => (a.event[i] ? a.time[i] : Infinity)) });
    assert.equal(f.ok, true);
    const [s] = ic.survAt(f, 20);
    near(`${key} S(20)`, s.S, RC.two.km[key].S20, 1e-9);
  }
});

test('survAt: a range inside a support interval, a value outside', () => {
  const f = ic.npmle({ left: [0, 2, 4, 1], right: [3, 5, Infinity, 3] });
  for (const x of f.intervals) {
    if (!(x.p > 0) || !Number.isFinite(x.right) || x.right - x.left <= 0) continue;
    const [s] = ic.survAt(f, (x.left + x.right) / 2);
    assert.equal(s.S, null); near('width', s.upper - s.lower, x.p, 1e-12);
    const [e] = ic.survAt(f, x.right); assert.ok(e.S !== null);
  }
});

test('row order does not change the estimate or the tests', () => {
  const d = dataOf(refs.get('G6.icNpmle.visits')), o = d.left.map((_, i) => i).reverse();
  const r = { left: o.map((i) => d.left[i]), right: o.map((i) => d.right[i]), group: o.map((i) => d.group[i]) };
  near('logLik', ic.npmle(r).logLik, ic.npmle(d).logLik, 1e-12);
  near('score test', ic.test(r).statistic, ic.test(d).statistic, 1e-9);
  near('ph coef', ic.ph(r).coefficients[0].coef, ic.ph(d).coefficients[0].coef, 1e-8);
});

test('deliberate errors are caught: pclt for score, wmw for logrank2', () => {
  const T = refs.get('G6.icTest.fly'), d = dataOf(T);
  far('pclt is not the score test', ic.test(d, { method: 'pclt' }).statistic, T.expect['logrank2.score'].statistic.flat()[0], 1e-3);
  far('wmw is not logrank2', ic.test(d, { scores: 'wmw' }).statistic, T.expect['logrank2.score'].statistic.flat()[0], 1e-3);
});

test('refusals are codes; bad input is a TypeError', () => {
  assert.deepEqual(ic.test({ left: [1, 2], right: [2, 3], group: ['a', 'a'] }), { ok: false, reason: 'one-group' });
  assert.equal(ic.npmle({ left: [], right: [] }).reason, 'no-rows');
  const flat = { left: [5, 5, 5, 5], right: [Infinity, Infinity, Infinity, Infinity], group: [1, 1, 2, 2] };
  assert.equal(ic.test(flat).reason, 'no-information');
  assert.equal(ic.test(flat, { method: 'pclt' }).reason, 'no-information');
  assert.equal(ic.ph({ left: [0, 0, 0, 0], right: [3, 3, 3, 3], group: [1, 1, 2, 2] }).reason, 'no-information');
  assert.throws(() => ic.test({ left: [1, 2], right: [2, 3], group: [1, '1'] }), TypeError);
  assert.throws(() => ic.npmle({ left: [3], right: [2] }), TypeError);
  assert.throws(() => ic.npmle({ left: [NaN], right: [2] }), TypeError);
  assert.throws(() => ic.test({ left: [1], right: [2] }), TypeError);
  assert.throws(() => ic.test({ left: [1, 2], right: [2, 3], group: [1, 2] }, { scores: 'sun' }), TypeError);
});

test('fromChecks: once-a-day checks become (last alive, found dead]', () => {
  const d = ic.fromChecks({ lastAlive: [3, 7], foundDead: [4, null], group: ['a', 'b'] });
  assert.deepEqual(d, { left: [3, 7], right: [4, Infinity], group: ['a', 'b'] });
});
