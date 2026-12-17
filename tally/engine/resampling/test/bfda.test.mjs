// BFDA for the JZS two-sample t test against R BayesFactor, the stored cases G1.bfda.3 and .4, and exact fixed-N rates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { bf10, logBf10, cutoffs, reachability, seal, simulate, exactFixedN, DEFAULT } from '../bfda.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('./refs-bfda.json')));
const cases = JSON.parse(readFileSync(here('../../../docs/research/2026-11-16 R reference values/refs-bayes-misc.json'))).cases;
const c3 = cases.find(c => c.id === 'G1.bfda.3'), c4 = cases.find(c => c.id === 'G1.bfda.4');
const dist = await loadDist(), B = await load();
const rel = (a, b) => Math.abs(a / b - 1);

test('bf10 matches R BayesFactor ttest.tstat at 1e-8 (72 points, two scales, unequal groups)', () => {
  let worst = 0;
  for (const g of ref.grid) worst = Math.max(worst, rel(bf10(g.t, g.n1, g.n2, g.r), g.bf10));
  assert.ok(worst < 1e-8, String(worst));
  // deliberate error: the wrong scale (1 for sqrt(2)/2) is caught
  const g = ref.grid.find(x => x.t === 2.1 && x.r !== 1);
  assert.ok(rel(bf10(g.t, g.n1, g.n2, 1), g.bf10) > 1e-3);
});

test('large t (10 to 30, n 20 and 250): log BF10 against 40-digit mpmath at 1e-12, R at 1e-4; fast; a large boundary does not hang', () => {
  const t0 = Date.now();
  for (const g of ref.large) {
    assert.ok(rel(logBf10(g.t, g.n, g.n), g.logbf10_mpmath) < 1e-12, `t${g.t} n${g.n}`);
    assert.ok(rel(logBf10(g.t, g.n, g.n), g.logbf10) < 1e-4, `R t${g.t} n${g.n}`); // R's own quadrature is 2e-5 off at t 30, n 20
  }
  assert.ok(Date.now() - t0 < 2000);
  const c = cutoffs({ nMin: 20, nMax: 20, boundaryBF10: 1e12 })[0];
  assert.ok(Math.abs(logBf10(c.tH1, 20, 20) - Math.log(1e12)) < 1e-9);
});

test('G1.bfda.4 cut-offs at 1e-8; H0 unreachable before 85 per group', () => {
  const e = c4.expect.cutoffs;
  for (const c of cutoffs(DEFAULT)) {
    assert.ok(rel(c.tH1, e['tH1.n' + c.n]) < 1e-8, 'tH1 n' + c.n);
    if (e['tH0.n' + c.n] === 'unreachable') assert.equal(c.tH0, null, 'n' + c.n);
    else assert.ok(rel(c.tH0, e['tH0.n' + c.n]) < 1e-8, 'tH0 n' + c.n);
  }
});

test('G1.bfda.3: a policy design with BF01 10 at most 100 per group is refused with the specified statement', () => {
  const d = { ...DEFAULT, boundaryBF01: 10 }, r = reachability(d), s = seal(d);
  assert.equal(r.h0.reachable, c3.expect.h0BoundaryReachable);
  assert.ok(rel(r.h0.maxBF01, c3.expect.maxBF01) < 1e-8);
  assert.equal(r.h0.atN, c3.expect['maxBF01.atN']);
  assert.equal(s.sealed, false);
  assert.equal(s.statement, 'H0 boundary unreachable, largest BF01 6.50, reached at 250 per group');
  assert.equal(seal(d, { policy: false }).sealed, true); // registered protocol: sealed as registered, statement kept
  assert.equal(seal(d, { policy: false }).statement, s.statement);
  const h0 = simulate(d, { delta: 0, nsim: 500, seed: 3, dist });
  assert.equal(h0.correct.rate, c3.expect['H0.correct']);
  assert.equal(seal(DEFAULT).sealed, true);
  assert.equal(h0.correct.interval.lower, 0); assert.ok(h0.correct.interval.upper > 0); // rate 0 still has an interval
  assert.equal(reachability(d, { limit: 200 }).h0.reachedAt, null);
  assert.equal(reachability(d, { limit: 250 }).h0.reachedAt, 250);
});

test('G1.bfda.4 rates within 3 combined Monte Carlo SE of the stored case (10,000 simulations each)', () => {
  const e = c4.expect;
  for (const [h, delta, seed] of [['H1', 0.5, 20261119], ['H0', 0, 20261120]]) {
    const r = simulate(DEFAULT, { delta, nsim: 10000, seed, dist });
    for (const k of ['correct', 'misleading', 'inconclusive']) {
      const p = e[h + '.' + k], se = Math.sqrt(2 * p * (1 - p) / 10000);
      assert.ok(Math.abs(r[k].rate - p) <= 3 * se, `${h} ${k}: ${r[k].rate} vs ${p}`);
    }
    assert.ok(Math.abs(r.meanN - e[h + '.meanN']) < 1.5, h + ' meanN ' + r.meanN);
  }
});

test('fixed-N rates: exact noncentral t against R pt at 1e-8; simulation within 4 Monte Carlo SE of exact', () => {
  for (const f of ref.fixed) {
    const d = { ...DEFAULT, nMin: f.n, nMax: f.n }, x = exactFixedN(d, f.delta, B);
    assert.ok(rel(x.cutoff.tH1, f.tH1) < 1e-8);
    if (typeof f.tH0 === 'number') assert.ok(rel(x.cutoff.tH0, f.tH0) < 1e-8); else assert.equal(x.cutoff.tH0, null);
    assert.ok(Math.abs(x.h1Evidence - f.h1Evidence) < 1e-8 * Math.max(1, f.h1Evidence), `h1 n${f.n} d${f.delta}`);
    assert.ok(Math.abs(x.h0Evidence - f.h0Evidence) < 1e-8, `h0 n${f.n} d${f.delta}`);
    const s = simulate(d, { delta: f.delta, nsim: 4000, seed: 7, dist });
    for (const [k, p] of [['h1Evidence', f.h1Evidence], ['h0Evidence', f.h0Evidence]]) {
      const se = Math.sqrt(Math.max(p * (1 - p), 1e-6) / 4000);
      assert.ok(Math.abs(s[k] / 4000 - p) <= 4 * se, `${k} n${f.n} d${f.delta}: ${s[k] / 4000} vs ${p}`);
    }
  }
});

test('simulation: same seed gives the same result; bad designs throw', () => {
  const a = simulate({}, { delta: 0.5, nsim: 200, seed: 9, dist }), b = simulate({}, { delta: 0.5, nsim: 200, seed: 9, dist });
  assert.deepEqual(a.stopN, b.stopN);
  assert.equal(Object.values(a.stopN).reduce((s, v) => s + v, 0), 200);
  assert.throws(() => cutoffs({ nMax: 103 }), /look grid/);
  assert.throws(() => cutoffs({ boundaryBF10: 1 }), /boundaries/);
  assert.throws(() => simulate({}, { nsim: 10 }), /dist/);
  assert.throws(() => bf10(NaN, 10, 10), /finite/);
});
