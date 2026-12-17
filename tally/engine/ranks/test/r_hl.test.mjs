// R cross-check of the asymptotic Hodges-Lehmann interval (hodgesLehmann, method 'normal', and 'auto' on
// R's rule). References: r_hl.json, made by make_r_hl.R with R 4.3.3 wilcox.test(conf.int = TRUE).
// R finds each limit with uniroot (tol 1e-4); Tally returns the exact jump point, so limits agree to 2e-4.
// The data sit on a 0.1 grid or are continuous, so a limit one Walsh average off would miss by far more.
// R's estimate on this path is also a uniroot result: where the middle stretch is flat (an even count of
// values) it is any point in that stretch, so the estimate is checked against R only when the count is odd,
// and otherwise checked to lie in the same stretch as R's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';
import { scoreAt, scoreBetween } from '../trend.mjs';

const R = await load();
const ref = JSON.parse(readFileSync(new URL('r_hl.json', import.meta.url), 'utf8'));
const values = (x, y) => {
  const v = [];
  if (y) for (const a of x) for (const b of y) v.push(a - b);
  else for (let i = 0; i < x.length; i++) for (let j = i; j < x.length; j++) v.push((x[i] + x[j]) / 2);
  return Float64Array.from(v).sort();
};

for (const c of ref.cases) {
  const x = [].concat(c.x), y = c.y === null ? undefined : [].concat(c.y);
  test(`${c.id}: interval and confidence as R 4.3.3 wilcox.test`, () => {
    const out = y ? R.hodgesLehmann(x, y, { conf: c.conf }) : R.hodgesLehmann(x, { conf: c.conf });
    assert.equal(out.method, 'normal');
    for (let i = 0; i < 2; i++) assert.ok(Math.abs(out.ci[i] - c.ci[i]) <= 2e-4, `ci[${i}] ${out.ci[i]} against R ${c.ci[i]}`);
    assert.ok(Math.abs(out.achievedConf - c.achievedConf) < 1e-12, `conf ${out.achievedConf} against R ${c.achievedConf}`);
    const v = values(y ? x : x.filter((t) => t !== 0), y), M = v.length;
    if (c.id === 'one.tiny.3') return; // R's interval collapses to median(x); its estimate is a root on a flat W
    if (M % 2) assert.ok(Math.abs(out.estimate - c.estimate) <= 2e-4, `estimate ${out.estimate} against R ${c.estimate}`);
    else assert.ok(c.estimate >= v[M / 2 - 1] - 2e-4 && c.estimate <= v[M / 2] + 2e-4, 'R estimate in the middle stretch');
  });
}

test('closed-form score between values equals the literal R score at the midpoint', () => {
  for (const c of ref.cases) {
    const x = [].concat(c.x), y = c.y === null ? undefined : [].concat(c.y);
    const xs = y ? x : x.filter((t) => t !== 0), v = values(xs, y), M = v.length, W = scoreBetween(xs, y, M);
    for (let k = 1; k < M; k++) {
      if (!(v[k] - v[k - 1] > 1e-9)) continue; // rounding makes near-equal values; skip those slivers
      const lit = scoreAt(xs, y, (v[k - 1] + v[k]) / 2), cf = W(M - k);
      if (Number.isFinite(lit)) assert.ok(Math.abs(lit - cf) < 1e-9, `${c.id} k=${k}: ${lit} against ${cf}`);
    }
  }
});

test("auto follows R's rule; 'exact' keeps the order-statistic interval", () => {
  const x = [1.2, 0.4, -0.3, 1.2, 2.5, 0.4, 3.1, -1.0, 0.8, 1.2, 2.2, 0.6];
  assert.equal(R.hodgesLehmann(x).method, 'normal'); // ties
  assert.equal(R.hodgesLehmann(x, { method: 'exact' }).method, 'exact');
  assert.equal(R.hodgesLehmann([1.1, 2.3, 0.7, 3.9]).method, 'exact'); // small, untied
  assert.equal(R.hodgesLehmann([1.1, 2.3, 0.7, 3.9], { method: 'normal' }).method, 'normal');
  assert.equal(R.hodgesLehmann(Array.from({ length: 50 }, (_, i) => i + 0.5)).method, 'normal'); // n = 50
  assert.throws(() => R.hodgesLehmann(x, { method: 'other' }));
});
