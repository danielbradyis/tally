// engine-fix-1 job J (item 16 of tally/docs/jobs/engine-confirm-1/CONFIRM.md). Permanent tests, written before the fix.
// smallestP is the smallest p this test can give for these values and weights. It was 1 / orderings for every
// alternative, which is too small when the most extreme value of the statistic is reached by more than one ordering
// (a transect read from either end: always at least 2) and when the p is two-sided (doubled).
// References: full enumeration in base R 4.3.3 (smallest-p-refs.R, output in smallest-p-refs.out.txt; spdep 1.3.1
// gave the same one-sided 2/24 in CONFIRM.md); Monte Carlo (b + 1)/(M + 1), Phipson and Smyth 2010.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createSpatial } from '../moran.mjs';
const S = createSpatial({ dist: await load() });
const transect = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (Math.abs(i - j) === 1 ? 1 : 0)));
const near = (got, want, what) => assert.ok(typeof got === 'number' && Math.abs(got - want) <= 1e-12, `${what}: got ${got}, expected ${want}`);
// [x, orderings, Moran { positive, negative, two-sided }, Geary { ... }] as counts over the orderings (R)
const CASES = [
  [[1, 2, 3, 4], 24, { positive: 2, negative: 2, 'two-sided': 4 }, { positive: 2, negative: 2, 'two-sided': 4 }],
  [[1, 2, 3, 4, 5], 120, { positive: 8, negative: 4, 'two-sided': 8 }, { positive: 2, negative: 4, 'two-sided': 4 }],
  [[1, 2, 4, 7, 11, 16], 720, { positive: 2, negative: 2, 'two-sided': 4 }, { positive: 2, negative: 2, 'two-sided': 4 }],
  [[1, 1, 2, 3, 3], 120, { positive: 8, negative: 16, 'two-sided': 16 }, { positive: 8, negative: 16, 'two-sided': 16 }],
];
test('item 16: exact smallestP counts the orderings tied at the extreme, doubled when two-sided (R enumeration)', () => {
  for (const [x, N, moran, geary] of CASES) for (const alternative of ['positive', 'negative', 'two-sided']) {
    const r = S.autocorrelation(x, transect(x.length), { style: 'B', alternative });
    assert.equal(r.ok, true);
    assert.equal(r.moran.permutation.method, 'exact'); assert.equal(r.moran.permutation.permutations, N);
    near(r.moran.permutation.smallestP, moran[alternative] / N, `Moran ${alternative}, x = ${x}`);
    near(r.geary.permutation.smallestP, geary[alternative] / N, `Geary ${alternative}, x = ${x}`);
  }
});
test('item 16: the 4-location transect of CONFIRM.md: one-sided 2/24 = 0.0833, two-sided 4/24 = 0.1667; the observed p equals it', () => {
  const W = transect(4), x = [1, 2, 3, 4];
  const one = S.autocorrelation(x, W, { style: 'B', alternative: 'positive' }).moran.permutation;
  const two = S.autocorrelation(x, W, { style: 'B', alternative: 'two-sided' }).moran.permutation;
  near(one.smallestP, 0.08333333333333333, 'one-sided'); near(two.smallestP, 0.16666666666666666, 'two-sided');
  near(one.p, one.smallestP, 'x in order is the most extreme ordering'); near(two.p, two.smallestP, 'two-sided the same');
});
test('item 16: Monte Carlo smallestP is 1/(M + 1) one-sided and 2/(M + 1) two-sided (M = 999: 0.001, 0.002)', () => {
  const W = transect(4), x = [1, 2, 3, 4], o = { style: 'B', exactLimit: 1, permutations: 999, seed: 1 };
  for (const [alternative, want] of [['positive', 0.001], ['negative', 0.001], ['two-sided', 0.002]]) {
    const r = S.autocorrelation(x, W, { ...o, alternative });
    assert.equal(r.moran.permutation.method, 'monte-carlo');
    near(r.moran.permutation.smallestP, want, 'Moran ' + alternative); near(r.geary.permutation.smallestP, want, 'Geary ' + alternative);
  }
});
test('item 16: a rule that always holds: no reported p is below smallestP', () => {
  for (const [x] of CASES) for (const alternative of ['positive', 'negative', 'two-sided']) {
    const n = x.length, idx = Array.from({ length: n }, (_, i) => i);
    const rec = (a, rest) => {
      if (!rest.length) {
        const r = S.autocorrelation(a.map(i => x[i]), transect(n), { style: 'B', alternative });
        for (const k of ['moran', 'geary']) assert.ok(r[k].permutation.p >= r[k].permutation.smallestP - 1e-12, `${k} ${alternative} x = ${a.map(i => x[i])}: p ${r[k].permutation.p} below smallestP ${r[k].permutation.smallestP}`);
        return;
      }
      rest.forEach((v, j) => rec([...a, v], rest.filter((_, m) => m !== j)));
    };
    if (n <= 5) rec([], idx);
  }
});
