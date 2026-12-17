// Step 0 of job partly-b9-qc (catalogue 22.21): tests of the existing out-of-trend code that qc/oot.mjs builds on
// (qc/trend.mjs regressionChart and timePoint). Reference: refs-oot.json, made by
// tally/docs/jobs/partly-b9-qc/make_refs_oot.py (statsmodels 0.15 OLS get_prediction, obs_ci).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createTrend } from '../trend.mjs';

const refs = JSON.parse(readFileSync(new URL('refs-oot.json', import.meta.url), 'utf8')).cases;
const dist = await load();
const trend = createTrend({ dist });
const near = (got, want, label, rel = 1e-10) => assert.ok(Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);

test('regressionChart matches statsmodels obs_ci on pooled batches, levels 0.95 and 0.99', () => {
  for (const key of ['common_line_0.95', 'common_line_0.99']) {
    const c = refs[key], g = trend.regressionChart(c.time, c.y, c.newTime, c.newY, { level: c.level });
    g.points.forEach((p, i) => { near(p.fit, c.fit[i], key + ' fit'); near(p.lo, c.lo[i], key + ' lo'); near(p.hi, c.hi[i], key + ' hi'); });
  }
});

test('regressionChart matches statsmodels when one batch is checked against its own earlier time points', () => {
  for (const key of ['within_0.95', 'within_0.99']) {
    const c = refs[key];
    c.points.forEach(r => {
      const k = c.time.indexOf(r.time), g = trend.regressionChart(c.time.slice(0, k), c.y.slice(0, k), [r.time], [c.y[k]], { level: c.level });
      near(g.points[0].fit, r.fit, key + ' fit'); near(g.points[0].lo, r.lo, key + ' lo'); near(g.points[0].hi, r.hi, key + ' hi');
    });
  }
});

test('regressionChart: a result on the fitted line is never out of trend; a wider level never adds flags', () => {
  const c = refs['common_line_0.95'];
  const fits = trend.regressionChart(c.time, c.y, [0, 5, 12, 30, 60], [0, 0, 0, 0, 0]).points.map(p => p.fit);
  const on = trend.regressionChart(c.time, c.y, [0, 5, 12, 30, 60], fits);
  assert.ok(on.points.every(p => p.outOfTrend === false));
  const newY = [99.9, 98.2, 97.0, 96.6, 95.0, 93.9], newT = [0, 3, 9, 12, 18, 24];
  let prev = Infinity;
  for (const level of [0.5, 0.8, 0.9, 0.95, 0.99, 0.999, 0.99999]) {
    const n = trend.regressionChart(c.time, c.y, newT, newY, { level }).points.filter(p => p.outOfTrend).length;
    assert.ok(n <= prev, `level ${level}: ${n} flags after ${prev}`); prev = n;
  }
});

test('regressionChart with no scatter: interval of width zero (recorded behaviour; oot.mjs refuses to judge it)', () => {
  const t = [0, 3, 6, 9, 12], y = t.map(v => 100.3 - 0.37 * v);
  const g = trend.regressionChart(t, y, [18], [100.3 - 0.37 * 18]);
  assert.ok(g.fit.s < 1e-12);
  assert.ok(g.points[0].hi - g.points[0].lo < 1e-9);
});

test('regressionChart cannot tell replicates from batches: repeated times are accepted as separate points (recorded)', () => {
  const g = trend.regressionChart([0, 0, 3, 3, 6, 6], [100, 100.2, 99.5, 99.7, 99.1, 99.0], [9], [98.5]);
  assert.equal(g.fit.n, 6); // six rows counted, though only three time points: oot.mjs averages them first
});
