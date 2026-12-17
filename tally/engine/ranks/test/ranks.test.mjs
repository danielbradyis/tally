// Run: npm test (in tally/engine/ranks) or node --test test/ranks.test.mjs
// References: test/reference.json (SciPy, statsmodels, brute force with exact fractions; made by make_reference.py)
// and the two stored Hodges-Lehmann cases of the catalogue (refs-2.json, checked there against R 4.3.3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, subsetSumDist, signSumDist, makeRng, RanksError } from '../index.mjs';
import { within } from './timing.mjs';

const here = new URL('.', import.meta.url);
const ref = JSON.parse(readFileSync(new URL('reference.json', here), 'utf8'));
const stored = JSON.parse(readFileSync(new URL('../../../docs/research/2026-11-16 R reference values/refs-2.json', here), 'utf8'))
  .cases.filter((c) => c.fn === 'hodgesLehmann');
const R = await load();

const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
const close = (got, want, tol) => typeof got === 'number' && (got === want || Math.abs(got - want) <= tol * Math.abs(want) + 1e-300);
const run = (c, args = c.args) => (Object.keys(c.options).length || c.fn !== 'hardyWeinberg'
  ? R[c.fn](...args, ...(c.fn === 'hardyWeinberg' ? [] : [c.options])) : R[c.fn](...args));
// fields that differ, as text; an empty list means the case passes
function misses(c, out) {
  const bad = [];
  for (const [k, want] of Object.entries(c.expect)) {
    const got = get(out, k);
    let ok;
    if (c.tol === 'mc') { // Monte Carlo: within 4 standard errors of the exact value (two-sided P is doubled)
      const f = k === 'p' ? 2 : 1, q = Math.min(1, want / f);
      ok = Math.abs(got - want) <= f * (4 * Math.sqrt(q * (1 - q) / out.B) + 2 / out.B);
    } else ok = close(got, want, c.tol);
    if (!ok) bad.push(`${k}: got ${got}, want ${want}`);
  }
  return bad;
}

for (const c of ref.cases) {
  test(`${c.id} (${c.source})`, () => {
    const out = run(c);
    assert.deepEqual(misses(c, out), []);
    if (c.fn !== 'hardyWeinberg' && c.fn !== 'kendallW' && c.fn !== 'fisherFreemanHalton' && c.fn !== 'mantelHaenszel' && c.fn !== 'hodgesLehmann' && c.tol !== 'mc' && !c.id.includes('ties.moments')) {
      assert.equal(out.method, 'exact', 'exact path expected');
      assert.ok(close(out.p, Math.min(1, 2 * Math.min(out.pLess, out.pGreater)), 1e-14), 'two-sided = twice the smaller tail');
    }
  });
}

for (const c of stored) {
  test(`${c.id} (stored case, checked against R 4.3.3 in refs-2.json)`, () => {
    const out = R.hodgesLehmann(...c.args);
    for (const [k, path] of [['estimate', 'estimate'], ['ci.lo', 'ci.0'], ['ci.hi', 'ci.1'], ['achievedConf', 'achievedConf']]) {
      assert.ok(close(get(out, path), c.expect[k], 1e-12), `${k}: got ${get(out, path)}, want ${c.expect[k]}`);
    }
    assert.equal(out.method, 'exact');
  });
}

// ---- deliberate errors: the references must notice a wrong tail and a changed input ----
test('deliberate error: the two tails swapped is caught', () => {
  let judged = 0, caught = 0;
  for (const c of ref.cases) {
    if (!('pLess' in c.expect) || c.tol === 'mc') continue;
    const out = run(c);
    judged++;
    if (misses(c, { ...out, pLess: out.pGreater, pGreater: out.pLess }).length) caught++;
  }
  console.log(`  tails swapped: caught in ${caught} of ${judged} cases`);
  assert.ok(judged >= 25 && caught / judged >= 0.9);
});

test('deliberate error: one input value changed by one is caught', () => {
  let judged = 0, caught = 0;
  const bump = (v) => { // first number found, plus one
    if (typeof v === 'number') return { v: v + 1, done: true };
    if (!Array.isArray(v)) return { v, done: false };
    const copy = v.slice();
    for (let i = 0; i < copy.length; i++) { const r = bump(copy[i]); if (r.done) { copy[i] = r.v; return { v: copy, done: true }; } }
    return { v: copy, done: false };
  };
  for (const c of ref.cases) {
    if (c.tol === 'mc') continue;
    judged++;
    let out;
    try { out = run(c, bump(c.args).v); } catch { caught++; continue; }
    if (misses(c, out).length) caught++; else console.log(`  not caught: ${c.id}`);
  }
  console.log(`  input changed: caught in ${caught} of ${judged} cases`);
  assert.ok(caught / judged >= 0.9); // the misses are changes that leave every rank, or the two-sided table P, unchanged
});

test('deliberate error: the absolute-deviation two-sided rule differs from the doubling rule on a skewed tied case', () => {
  const x = [1, 2, 2, 3, 5], y = [2, 3, 4, 4, 6, 7, 9, 9, 9];
  const out = R.mannWhitney(x, y);
  assert.ok(close(out.p, 2 * Math.min(out.pLess, out.pGreater), 1e-14));
});

// ---- the core ----
test('shift algorithm: distributions sum to 1, have no empty ends, and match direct counting', () => {
  const d = subsetSumDist([1, 2, 3, 4, 5, 6], 3);
  assert.equal(d.offset, 6); assert.equal(d.p.length, 10);
  assert.deepEqual(Array.from(d.p, (v) => Math.round(v * 20)), [1, 1, 2, 3, 3, 3, 3, 2, 1, 1]);
  for (const [scores, m] of [[[3, 3, 4, 7, 7, 7, 10], 2], [[2, 4, 4, 6, 9, 9, 12, 20], 6], [[5, 5, 5], 2], [[1, 2, 3], 0], [[1, 2, 3], 3]]) {
    const dd = subsetSumDist(scores, m);
    assert.ok(Math.abs(dd.p.reduce((a, b) => a + b, 0) - 1) < 1e-14);
    assert.ok(dd.p[0] > 0 && dd.p[dd.p.length - 1] > 0);
    const sorted = scores.slice().sort((a, b) => a - b);
    assert.equal(dd.offset, sorted.slice(0, m).reduce((a, b) => a + b, 0));
    assert.equal(dd.offset + dd.step * (dd.p.length - 1), sorted.slice(scores.length - m).reduce((a, b) => a + b, 0));
  }
  const s = signSumDist([1, 2, 3]);
  assert.deepEqual(Array.from(s.p, (v) => v * 8), [1, 1, 1, 2, 1, 1, 1]);
  assert.equal(subsetSumDist(Array.from({ length: 4000 }, (_, i) => i + 1), 2000), null); // size guard
  assert.throws(() => subsetSumDist([1.5, 2], 1), RanksError);
});

test('seeded generator: same seed same stream, different seed different stream, uniform in [0, 1)', () => {
  const a = makeRng(7), b = makeRng(7), c = makeRng(8);
  const xa = Array.from({ length: 5 }, () => a.u32()), xb = Array.from({ length: 5 }, () => b.u32()), xc = Array.from({ length: 5 }, () => c.u32());
  assert.deepEqual(xa, xb); assert.notDeepEqual(xa, xc);
  const g = makeRng(3);
  let sum = 0, ok = true;
  for (let i = 0; i < 200000; i++) { const u = g.uniform(); sum += u; if (!(u >= 0 && u < 1)) ok = false; }
  assert.ok(ok && Math.abs(sum / 200000 - 0.5) < 0.004);
});

// ---- Monte Carlo against exact, fixed seed ----
test('Monte Carlo: the stated 99% interval covers the exact P; results repeat with the seed', () => {
  const x = [1, 2, 2, 3, 5, 6, 6], y = [2, 3, 4, 4, 6, 7, 9, 9];
  const d = [1.5, -0.5, 2, 2, -1, 3, 4, -2.5, 3, 1];
  const t = [[4, 2, 0, 3], [1, 5, 2, 1], [0, 2, 6, 3]];
  const pg = [[1, 2, 2, 4], [2, 1, 3, 3], [1, 1, 2, 5], [1, 3, 2, 4]];
  const pairs = [
    [R.mannWhitney(x, y), R.mannWhitney(x, y, { method: 'montecarlo' }), R.mannWhitney(x, y, { method: 'montecarlo' })],
    [R.signedRank(d), R.signedRank(d, { method: 'montecarlo' }), R.signedRank(d, { method: 'montecarlo' })],
    [R.fisherFreemanHalton(t), R.fisherFreemanHalton(t, { method: 'montecarlo' }), R.fisherFreemanHalton(t, { method: 'montecarlo' })],
    [R.cochranArmitage([2, 5, 9], [20, 20, 20]), R.cochranArmitage([2, 5, 9], [20, 20, 20], { method: 'montecarlo' }), R.cochranArmitage([2, 5, 9], [20, 20, 20], { method: 'montecarlo' })],
    [R.page(pg), R.page(pg, { method: 'montecarlo' }), R.page(pg, { method: 'montecarlo' })],
  ];
  for (const [exact, mc, again] of pairs) {
    assert.equal(exact.method, 'exact'); assert.equal(mc.method, 'montecarlo');
    assert.ok(mc.ci99[0] <= exact.p && exact.p <= mc.ci99[1], `exact ${exact.p} outside ${mc.ci99}`);
    assert.ok(mc.mcse > 0 && mc.mcse < 0.01);
    assert.deepEqual(mc, again);
  }
  assert.notEqual(R.mannWhitney(x, y, { method: 'montecarlo', seed: 2 }).p, pairs[0][1].p);
});

test('size guards: too large for exact goes to Monte Carlo; method "exact" refuses', () => {
  const big = [[10, 3, 5, 2], [4, 9, 6, 3], [2, 5, 12, 8], [6, 2, 4, 11]];
  const auto = R.fisherFreemanHalton(big, { budget: 1e5, B: 20000 });
  assert.equal(auto.method, 'montecarlo');
  assert.throws(() => R.fisherFreemanHalton(big, { budget: 1e5, method: 'exact' }), /too_large_for_exact/);
  const g = makeRng(5);
  const x = Array.from({ length: 700 }, () => Math.round(g.uniform() * 50) / 2), y = Array.from({ length: 800 }, () => Math.round(g.uniform() * 52) / 2);
  const mw = R.mannWhitney(x, y, { B: 20000 });
  assert.equal(mw.method, 'montecarlo');
  assert.ok(Math.abs(mw.p - mw.normal.p) < 0.03, `Monte Carlo ${mw.p} against normal ${mw.normal.p}`);
  assert.throws(() => R.mannWhitney(x, y, { method: 'exact' }), /too_large_for_exact/);
});

test('r x c: the answer does not depend on the order of rows or columns, or on transposing', () => {
  const t = [[6, 1, 1], [1, 5, 2], [0, 2, 7], [2, 2, 2]];
  const p = R.fisherFreemanHalton(t).p;
  const tr = t[0].map((_, j) => t.map((r) => r[j]));
  const perm = [t[2], t[0], t[3], t[1]].map((r) => [r[1], r[2], r[0]]);
  assert.ok(close(R.fisherFreemanHalton(tr).p, p, 1e-12));
  assert.ok(close(R.fisherFreemanHalton(perm).p, p, 1e-12));
  assert.ok(close(R.fisherFreemanHalton([...t, [0, 0, 0]]).p, p, 1e-12)); // an empty row changes nothing
  assert.equal(R.fisherFreemanHalton([[3, 4, 5]]).p, 1);
});

test('r x c: closing whole branches by the bounds gives the same P as visiting every table', () => {
  // a mid-sized table; reference by this file's own plain enumeration (no bounds)
  const t = [[9, 4, 2, 1], [3, 8, 5, 2], [1, 3, 7, 9]];
  const rows = t.map((r) => r.reduce((a, b) => a + b, 0)), cols = t[0].map((_, j) => t.reduce((a, r) => a + r[j], 0));
  const lf = [0]; for (let i = 1; i <= 60; i++) lf.push(lf[i - 1] + Math.log(i));
  const K = rows.reduce((a, v) => a + lf[v], 0) + cols.reduce((a, v) => a + lf[v], 0) - lf[rows.reduce((a, b) => a + b, 0)];
  const lpOf = (cells) => K - cells.reduce((a, v) => a + lf[v], 0);
  const obs = lpOf(t.flat());
  let total = 0, count = 0;
  const rem = rows.slice();
  const col = (j, cells) => {
    if (j === cols.length - 1) { count++; const lp = lpOf([...cells, ...rem]); if (lp <= obs + 1e-7) total += Math.exp(lp); return; }
    for (let a = 0; a <= Math.min(cols[j], rem[0]); a++) for (let b = 0; b <= Math.min(cols[j] - a, rem[1]); b++) {
      const c = cols[j] - a - b; if (c > rem[2]) continue;
      rem[0] -= a; rem[1] -= b; rem[2] -= c; col(j + 1, [...cells, a, b, c]); rem[0] += a; rem[1] += b; rem[2] += c;
    }
  };
  col(0, []);
  const out = R.fisherFreemanHalton(t);
  console.log(`  ${count} tables visited plainly; the engine used ${out.nodes} nodes`);
  assert.equal(out.method, 'exact');
  assert.ok(close(out.p, total, 1e-10), `${out.p} against ${total}`);
  assert.ok(out.nodes < count);
});

test('symmetry: swapping the groups swaps the tails', () => {
  const x = [1, 2, 2, 3, 5], y = [2, 3, 4, 4, 6, 7];
  const a = R.mannWhitney(x, y), b = R.mannWhitney(y, x);
  assert.ok(close(a.pLess, b.pGreater, 1e-14) && close(a.pGreater, b.pLess, 1e-14) && a.statistic + b.statistic === 30);
  const s = R.signedRank([1, -2, 3, 3, 5]), sn = R.signedRank([-1, 2, -3, -3, -5]);
  assert.ok(close(s.pLess, sn.pGreater, 1e-14));
  const h = R.hodgesLehmann(x, y), hn = R.hodgesLehmann(y, x);
  assert.equal(h.estimate, -hn.estimate); assert.equal(h.ci[0], -hn.ci[1]); assert.equal(h.ties, true);
  const j = R.jonckheere([[1, 2.5, 3], [2, 4, 5.5], [5, 6, 7, 8]]), jr = R.jonckheere([[5, 6, 7, 8], [2, 4, 5.5], [1, 2.5, 3]]);
  assert.ok(close(j.pGreater, jr.pLess, 1e-13));
  const m = R.mantelHaenszel([[[10, 5], [3, 12]], [[8, 6], [4, 9]]]), mf = R.mantelHaenszel([[[3, 12], [10, 5]], [[4, 9], [8, 6]]]);
  assert.ok(close(m.oddsRatio, 1 / mf.oddsRatio, 1e-12) && close(m.exact.pGreater, mf.exact.pLess, 1e-12) && close(m.exact.ci[0], 1 / mf.exact.ci[1], 1e-9));
});

test('edges: paired input, zeros, extreme tables, single stratum limits', () => {
  const p = R.signedRank([5, 6, 7, 9], [4, 6, 5, 5]);
  assert.equal(p.zeros, 1); assert.equal(p.n, 3); assert.equal(p.pGreater, 0.125);
  assert.equal(R.signedRank([0, 0]).p, 1);
  const e = R.mantelHaenszel([[[5, 0], [0, 5]]]).exact;
  assert.equal(e.oddsRatio, Infinity); assert.equal(e.ci[1], Infinity); assert.ok(e.ci[0] > 1);
  assert.equal(R.cochranArmitage([0, 0, 0], [5, 5, 5]).p, 1);
  const jt = R.jonckheere([[1, 2, 2], [2, 3, 4], [3, 4, 4, 5]]);
  assert.equal(jt.method, 'montecarlo'); // ties: no exact path
  assert.throws(() => R.jonckheere([[1, 2, 2], [2, 3, 4]], { method: 'exact' }), /exact_needs_no_ties/);
  const ca = R.cochranArmitage([2, 5, 9], [20, 20, 20], { scores: [0, 0.5, 2.25] });
  assert.equal(ca.method, 'montecarlo'); // fractional scores: no exact path
  const w = R.kendallW([[1, 2, 3], [1, 2, 3], [1, 2, 3]]);
  assert.equal(w.W, 1); assert.equal(w.meanRankCorrelation, 1);
});

test('bad input is refused with a code', () => {
  const codes = [];
  for (const f of [
    () => R.mannWhitney([1, NaN], [2, 3]), () => R.mannWhitney([], [1]), () => R.signedRank([1, 2], [1]), () => R.signedRank('x'),
    () => R.fisherFreemanHalton([[1, 2], [3]]), () => R.fisherFreemanHalton([[1.5, 2], [3, 4]]), () => R.fisherFreemanHalton([[1, -2], [3, 4]]),
    () => R.mantelHaenszel([[[1, 2], [3, 4.5]]]), () => R.mantelHaenszel([]), () => R.mantelHaenszel([[[1, 0], [0, 0]]]), () => R.hardyWeinberg(1, 2, -1), () => R.hardyWeinberg(0, 0, 0),
    () => R.hodgesLehmann([1, 2], { conf: 1 }), () => R.hodgesLehmann([]), () => R.jonckheere([[1, 2]]), () => R.jonckheere([[1], []]),
    () => R.cochranArmitage([3, 1], [2, 5]), () => R.cochranArmitage([1], [2]), () => R.page([[1, 2], [1]]), () => R.kendallW([[1]]),
  ]) {
    try { f(); codes.push('no error'); } catch (err) { codes.push(err instanceof RanksError ? err.code : `other: ${err.message}`); }
  }
  assert.ok(codes.every((c) => /^[a-z_]+$/.test(c)), codes.join(', '));
});

// Review rounds 1 to 3: nothing may run without a limit. Each call must return or refuse within 5 s.
test('very large input returns the large-sample result or refuses, quickly', () => {
  const t0 = Date.now();
  const g = makeRng(11);
  const ca = R.cochranArmitage([5e6, 6e6, 7e6], [1e7, 1e7, 1e7]);
  assert.equal(ca.method, 'normal'); assert.ok(ca.p < 1e-10);
  assert.throws(() => R.cochranArmitage([5e6, 6e6, 7e6], [1e7, 1e7, 1e7], { method: 'exact' }), /too_large_for_exact/);
  const mh = R.mantelHaenszel([[[2e5, 2e5], [2e5, 2e5]], [[2e5, 2e5], [2e5, 2e5]]]);
  assert.equal(mh.exact, null); assert.ok(close(mh.oddsRatio, 1, 1e-12));
  const d = Array.from({ length: 50000 }, () => g.uniform() - 0.49);
  const sr = R.signedRank(d);
  assert.equal(sr.method, 'normal'); assert.equal(sr.p, sr.normal.p);
  const x = Array.from({ length: 30000 }, () => g.uniform()), y = Array.from({ length: 30000 }, () => g.uniform());
  assert.equal(R.mannWhitney(x, y).method, 'normal');
  const blocks = Array.from({ length: 3000 }, () => Array.from({ length: 12 }, () => g.uniform()));
  assert.equal(R.page(blocks).method, 'normal');
  const wide = Array.from({ length: 30 }, () => Array.from({ length: 30 }, () => 1 + g.below(3)));
  const f = R.fisherFreemanHalton(wide, { B: 2000 });
  assert.equal(f.method, 'montecarlo'); // 900 cells: no exact search, no deep recursion
  assert.equal(R.fisherFreemanHalton([[4e6, 3e6], [2e6, 5e6]], { method: 'montecarlo' }).sampler, 'cells'); // ranks-6: cell-by-cell draws, not a refusal
  assert.throws(() => R.mannWhitney([1, 2, 3], [2, 3, 4], { method: 'montecarlo', B: 0 }), /bad_draws/);
  const groups = [0, 1, 2].map(() => Array.from({ length: 3000 }, () => Math.round(g.uniform() * 40)));
  assert.equal(R.jonckheere(groups).method, 'normal');
  // review round 2: the limit is on the work summed over strata or groups, not on each step
  assert.equal(R.mantelHaenszel(Array.from({ length: 3000 }, () => [[50, 50], [50, 50]])).exact, null);
  assert.equal(R.mantelHaenszel(Array.from({ length: 1e5 }, () => [[1, 2], [3, 4]])).exact, null);
  assert.equal(R.jonckheere(Array.from({ length: 4000 }, (_, i) => [i + g.uniform()])).method, 'normal');
  assert.equal(R.page(Array.from({ length: 2000 }, () => [1, 2, 3, 4, 5, 6, 7, 8, 9].map(() => g.uniform()))).method, 'normal');
  assert.equal(R.page(Array.from({ length: 100 }, () => [1, 2, 3, 4, 5, 6, 7, 8, 9].map(() => g.uniform())), { B: 20000 }).method, 'montecarlo');
  // review round 3
  assert.equal(R.jonckheere(Array.from({ length: 500 }, (_, i) => [i + g.uniform(), i + g.uniform() + 0.5])).method, 'normal');
  const w20 = R.fisherFreemanHalton(Array.from({ length: 20 }, () => Array.from({ length: 20 }, () => g.below(50))), { B: 20000 }); // ranks-6: Monte Carlo, named
  assert.equal(w20.method, 'montecarlo'); assert.equal(w20.fallback.from, 'too_large_for_exact');
  // review round 4: a loop over huge counts must also stop at the work budget
  assert.equal(R.fisherFreemanHalton([[1e9, 2e9], [3e9, 4e9]]).method, 'chisquared'); // n = 1e10: chi-squared under Cochran's rule
  const took = Date.now() - t0;
  console.log(`  large inputs: ${took} ms in all`);
  within(assert, took, 10000, 'large inputs'); // about 25 calls; each alone is under 2 s here (5 s is the bound per call)
});
