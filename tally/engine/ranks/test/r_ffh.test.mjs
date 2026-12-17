// The r x c network search (tables.mjs) against base R fisher.test (FEXACT, workspace 2e8): r_ffh.json, made by
// make_r_ffh.R, and the two-row cases against a full listing of tables (ffh_2row.json, make_ffh_2row.py). Each case runs with method 'exact'; tables beyond the search (memory or work caps) are listed and
// must refuse quickly, and then fall to Monte Carlo in 'auto' (checked against R's P within 5 standard errors).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { makeRng } from '../core.mjs';
import { ffhOld } from './ffh_old.mjs';
import { withinCpu, cpuNow } from './timing.mjs';

const ref = JSON.parse(readFileSync(new URL('r_ffh.json', import.meta.url), 'utf8'));
const R = await load();
// ranks-6 (windowed futures, two-column step, adaptive middle) brought ffh.net.5, .6 (2 x 5, n = 2,000) and .27, .28
// (3 x 3, n = 801) inside the exact range; checked against a full NumPy listing (ffh_big.json) below.
const BEYOND = new Set(['ffh.net.37', 'ffh.net.38', 'ffh.net.slow5x5']);
const big = JSON.parse(readFileSync(new URL('ffh_big.json', import.meta.url), 'utf8'));
const listed = new Map([...JSON.parse(readFileSync(new URL('ffh_2row.json', import.meta.url), 'utf8')).cases, ...big.cases].map((c) => [c.id, c.p]));

for (const c of ref.cases) {
  test(`R fisher.test ${c.id} (${c.table.length} x ${c.table[0].length}, n = ${c.table.flat().reduce((a, b) => a + b, 0)})`, () => {
    const t0 = cpuNow();
    if (BEYOND.has(c.id)) {
      assert.throws(() => R.fisherFreemanHalton(c.table, { method: 'exact' }), /too_large_for_exact/);
      const mc = R.fisherFreemanHalton(c.table, { B: 20000 });
      assert.equal(mc.method, 'montecarlo');
      assert.equal(mc.fallback.from, 'too_large_for_exact'); // the fallback is named, with its standard error
      assert.ok(mc.mcse > 0 && mc.B === 20000);
      assert.ok(Math.abs(mc.p - c.p) <= 5 * Math.sqrt(c.p * (1 - c.p) / 20000) + 1e-4, `Monte Carlo ${mc.p} against R ${c.p}`);
    } else {
      const out = R.fisherFreemanHalton(c.table, { method: 'exact' });
      // R's FEXACT carries about 1e-9 relative below P = 1e-10 (ffh.net.2: 1.5e-7 off the full listing in ffh_2row.json)
      const tol = c.p > 1e-10 ? 1e-9 : 2e-7;
      const L = listed.get(c.id); // where the full listing shows R itself off by more than tol, the listing decides (tested below)
      if (L === undefined || Math.abs(L - c.p) <= tol * c.p) assert.ok(Math.abs(out.p - c.p) <= tol * c.p, `got ${out.p}, R ${c.p}`);
      else assert.ok(Math.abs(out.p - L) <= 1e-10 * L, `got ${out.p}, listing ${L} (R ${c.p})`);
    }
    withinCpu(assert, cpuNow() - t0, 6000, c.id);
  });
}

const two = JSON.parse(readFileSync(new URL('ffh_2row.json', import.meta.url), 'utf8'));
for (const c of two.cases) {
  test(`every table listed (NumPy) ${c.id}`, () => {
    const out = R.fisherFreemanHalton(c.table, { method: 'exact' });
    assert.ok(Math.abs(out.p - c.p) <= 1e-10 * c.p, `got ${out.p}, full listing ${c.p}`);
  });
}

test('network search equals the old search (checked by brute force in earlier reviews) on 300 random small tables', () => {
  const g = makeRng(31);
  let worst = 0, n = 0;
  for (let it = 0; it < 300; it++) {
    const r = 2 + g.below(3), c = 2 + g.below(4), N = 8 + g.below(30);
    const t = Array.from({ length: r }, () => Array.from({ length: c }, () => 0));
    for (let k = 0; k < N; k++) t[g.below(r)][g.below(c)] += 1 + (k % 3 === 0 ? g.below(2) : 0);
    const old = ffhOld(t, { budget: 5e7 });
    if (old.method !== 'exact') continue;
    const p = R.fisherFreemanHalton(t, { method: 'exact' }).p;
    worst = Math.max(worst, Math.abs(p - old.p) / Math.max(old.p, 1e-300)); n++;
  }
  assert.ok(n > 250, `${n} compared`);
  assert.ok(worst < 1e-10, `largest relative difference ${worst}`);
});

test('network search: refuses or answers within the guard on large and awkward tables', () => {
  const g = makeRng(77);
  let slowest = 0;
  const tables = [
    [[15, 170, 24], [48, 92, 14], [186, 85, 21], [16, 193, 50], [175, 29, 158], [85, 19, 120]], // many nodes
    [[1, 13, 6, 1, 1, 2], [4, 5, 1, 5, 1, 2], [1, 5, 8, 5, 8, 3], [7, 1, 3, 8, 6, 3]], // many pasts
    [[184, 652, 1039, 863, 84], [891, 1554, 93, 1150, 119], [1349, 83, 404, 834, 701]], // ran for minutes before the node cap
    [[5e4, 5e4], [5e4, 5e4]], [[3e4, 2e4, 1e4], [1e4, 2e4, 3e4]], // precision guard: past lf(N) = 1e6 no exact search
  ];
  for (let k = 0; k < 6; k++) tables.push(Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => g.below(12))));
  for (const t of tables) {
    const t0 = cpuNow();
    try { R.fisherFreemanHalton(t, { method: 'exact' }); } catch (e) { assert.equal(e.code, 'too_large_for_exact'); }
    slowest = Math.max(slowest, cpuNow() - t0);
  }
  console.log(`  slowest network search: ${slowest.toFixed(0)} ms of CPU time`);
  withinCpu(assert, slowest, 5000, 'slowest network search');
  assert.throws(() => R.fisherFreemanHalton([[3e4, 2e4, 1e4], [1e4, 2e4, 3e4]], { method: 'exact' }), /too_large_for_exact/); // lf(N) guard (2 x 2 is summed directly)
});

for (const c of big.cases) {
  test(`every table listed (NumPy, ranks-6) ${c.id}`, () => {
    const t0 = cpuNow(), out = R.fisherFreemanHalton(c.table, { method: 'exact' });
    assert.ok(Math.abs(out.p - c.p) <= 1e-10 * c.p, `got ${out.p}, full listing ${c.p}`);
    withinCpu(assert, cpuNow() - t0, 6000, c.id);
  });
}

test('cell-by-cell sampler (Patefield): Monte Carlo P within 4 SE of the exact P', () => {
  for (const t of [[[10, 3, 7], [2, 9, 4], [5, 5, 12]], [[120, 80], [95, 110]], [[6, 0, 2, 9], [1, 7, 3, 2], [4, 4, 0, 1]]]) {
    const e = R.fisherFreemanHalton(t, { method: 'exact' }).p, m = R.fisherFreemanHalton(t, { method: 'montecarlo', sampler: 'cells', B: 100000 });
    assert.equal(m.sampler, 'cells');
    assert.ok(Math.abs(m.p - e) <= 4 * Math.sqrt(e * (1 - e) / 100000) + 2e-5, `cells ${m.p} against exact ${e}`);
  }
});

test('large sparse table: Monte Carlo by cells, not chi-squared (review ranks-6: chi-squared gave 0.007)', () => {
  // reference: the reviewer's own Monte Carlo, 0.784 (SE 0.003, 20,000 draws); Pearson chi-squared (SciPy) 0.00712
  const t0 = cpuNow(), t = [[0, 0, 0, 0, 0, 0, 0, 0, 0, 4], Array(10).fill(2000), Array(10).fill(2000)];
  const out = R.fisherFreemanHalton(t);
  assert.equal(out.method, 'montecarlo'); assert.equal(out.sampler, 'cells'); assert.equal(out.fallback.from, 'too_large_for_exact');
  assert.ok(Math.abs(out.p - 0.784) <= 5 * Math.hypot(0.003, out.mcse), `${out.p}`);
  withinCpu(assert, cpuNow() - t0, 8000, 'sparse 3 x 10');
});

test('n about 1e9 or more: chi-squared only under Cochran\'s rule, named (SciPy 1.18.1 chi2_contingency)', () => {
  const huge = R.fisherFreemanHalton([[1e9, 2e9], [3e9, 4e9]]);
  assert.equal(huge.method, 'chisquared'); assert.equal(huge.asymptotic, true); assert.equal(huge.df, 1);
  assert.ok(Math.abs(huge.statistic - 79365079.36507936) <= 1e-9 * huge.statistic);
  assert.deepEqual(huge.fallback, { from: 'too_large_for_exact', reason: 'too_large_for_montecarlo', budget: 2e8, requestedB: 100000 });
  assert.throws(() => R.fisherFreemanHalton([[1e9, 1e9, 0], [1e9, 1e9, 1]]), /too_large/); // an expected count below 1: no chi-squared
  const m = R.fisherFreemanHalton([[4e6, 3e6], [2e6, 5e6]], { method: 'montecarlo' });
  assert.equal(m.method, 'montecarlo'); assert.equal(m.sampler, 'cells'); assert.equal(m.fallback.from, 'montecarlo'); assert.ok(m.B >= 10000);
});

test('Monte Carlo past its work limit takes fewer draws, named, never fewer than 10,000', () => {
  // 5 x 5, n about 1,500: 100,000 draws pass the limit (this was a bare refusal before ranks-6)
  const g = makeRng(5), t = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => 40 + g.below(40)));
  const n = t.flat().reduce((x, y) => x + y, 0), t0 = cpuNow();
  const out = R.fisherFreemanHalton(t, { budget: 1e6, sampler: 'shuffle' }); // the cell sampler would fit all 100,000 draws
  assert.equal(R.fisherFreemanHalton(t, { budget: 1e6 }).B, 100000);
  assert.equal(out.method, 'montecarlo');
  assert.equal(out.B, Math.floor(2e8 / (3 * (n + 25)))); assert.ok(out.B >= 10000 && out.B < 100000);
  assert.deepEqual(out.fallback, { from: 'too_large_for_exact', reason: 'reduced_draws', budget: 1e6, requestedB: 100000 });
  assert.ok(out.mcse > 0 && out.mcse <= Math.sqrt(0.25 / out.B) + 1e-12);
  withinCpu(assert, cpuNow() - t0, 6000, 'fewer draws');
});

test('2 x 2 with large n stays exact (review round 1); a 2 x 2 beyond the budget gives the named chi-squared P', () => {
  const big = R.fisherFreemanHalton([[30000, 20000], [20000, 30000]]);
  assert.equal(big.method, 'exact'); assert.ok(big.p >= 0 && big.p < 1e-300);
  const mid = R.fisherFreemanHalton([[52000, 48000], [48500, 51500]]);
  assert.equal(mid.method, 'exact');
  const t0 = cpuNow(), huge = R.fisherFreemanHalton([[1e9, 2e9], [3e9, 4e9]]);
  assert.equal(huge.method, 'chisquared'); // checked against SciPy in the chi-squared test above
  withinCpu(assert, cpuNow() - t0, 2000, '1e9 table');
});

test('2 x 2 with huge n and a small margin: ratio recursion keeps the 1e-7 rule (review round 2)', () => {
  const close = (got, want, tol) => Math.abs(got - want) <= tol * want;
  assert.ok(close(R.fisherFreemanHalton([[7, 3], [1e9, 1e9]]).p, 0.34374999877, 1e-8)); // R 4.3.3; binomial limit 0.34375
  assert.ok(close(R.fisherFreemanHalton([[7, 3], [1e8, 1e8]]).p, 0.34375, 1e-6));
  assert.ok(R.fisherFreemanHalton([[1, 0], [125892541, 125892544]]).p > 0.999999);
  assert.ok(close(R.fisherFreemanHalton([[499999, 500001], [99500001, 99499999]]).p, 0.999200, 1e-5)); // R 0.999200
  assert.ok(close(R.fisherFreemanHalton([[12, 5], [3, 14]]).p, 0.00489579257292174, 1e-12)); // R
});
