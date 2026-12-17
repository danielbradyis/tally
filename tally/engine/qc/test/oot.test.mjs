// Out-of-trend checks (qc/oot.mjs, catalogue 22.21) against statsmodels 0.15: OLS get_prediction obs_ci (prediction
// interval for one new result) and anova_lm (ICH Q1E poolability). Reference: refs-oot.json, made by
// tally/docs/jobs/partly-b9-qc/make_refs_oot.py on constructed stability data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createOot } from '../oot.mjs';

const refs = JSON.parse(readFileSync(new URL('refs-oot.json', import.meta.url), 'utf8')).cases;
const oot = createOot({ dist: await load() });
const near = (got, want, label, rel = 1e-10) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);
const rowsOf = (h, batch) => h.t.map((t, i) => ({ batch: h.batch ? h.batch[i] : batch, time: t, value: h.y[i] }));
const flag = (v, lo, hi) => v < lo || v > hi;

test('within batch: each time point against the line of the earlier ones, levels 0.95 and 0.99', () => {
  for (const key of ['within_0.95', 'within_0.99']) {
    const c = refs[key], r = oot.withinBatch(c.time.map((t, i) => ({ time: t, value: c.y[i] })), { level: c.level });
    assert.equal(r.ok, true);
    assert.deepEqual(r.points.slice(0, 4).map(p => p.reason), Array(4).fill('too_few_earlier_time_points'));
    c.points.forEach((w, j) => {
      const p = r.points[4 + j], v = c.y[4 + j];
      assert.equal(p.time, w.time); near(p.fit, w.fit, key + ' fit'); near(p.lo, w.lo, key + ' lo'); near(p.hi, w.hi, key + ' hi');
      assert.equal(p.outOfTrend, flag(v, w.lo, w.hi));
    });
  }
  // 24 months at 0.95 is out of trend (96.1 below 96.70); at 0.99 the same result is not
  assert.equal(oot.withinBatch(refs['within_0.95'].time.map((t, i) => ({ time: t, value: refs['within_0.95'].y[i] }))).points[6].outOfTrend, true);
});

test('within batch: duplicates at each time point are averaged first (statsmodels on the means)', () => {
  const c = refs.within_replicates, r = oot.withinBatch(c.time.map((t, i) => ({ batch: 'R1', time: t, value: c.y[i] })));
  assert.equal(r.ok, true); assert.equal(r.points.length, 6);
  assert.deepEqual(r.warnings, [{ code: 'replicates_averaged', timePoints: 6 }]);
  const p = r.points[4]; near(p.value, c.points[0].mean, 'mean'); near(p.fit, c.points[0].fit, 'fit'); near(p.lo, c.points[0].lo, 'lo'); near(p.hi, c.points[0].hi, 'hi');
  assert.equal(p.nResults, 2); assert.equal(p.df, 2);
  const q = r.points[5]; near(q.fit, c.points[1].fit, 'fit 18'); near(q.lo, c.points[1].lo, 'lo 18'); assert.equal(q.outOfTrend, true);
});

test('pooled, common slope: the new batch against historical batches and its own earlier results', () => {
  for (const key of ['common_slope_0.95', 'common_slope_0.99']) {
    const c = refs[key], rows = [...rowsOf(c.hist), ...c.newTime.map((t, i) => ({ batch: 'D', time: t, value: c.newY[i] }))];
    const r = oot.pooled(rows, { newBatch: 'D', level: c.level });
    assert.equal(r.ok, true); assert.equal(r.method, 'regression_control_chart_common_slope');
    assert.equal(r.points[0].reason, 'no_earlier_result_for_intercept');
    c.points.forEach((w, j) => {
      const p = r.points[j + 1];
      assert.equal(p.df, w.df); near(p.fit, w.fit, key + ' fit'); near(p.lo, w.lo, key + ' lo'); near(p.hi, w.hi, key + ' hi');
      assert.equal(p.outOfTrend, flag(c.newY[j + 1], w.lo, w.hi));
    });
    const l = oot.pooled(rows, { newBatch: 'D', level: c.level, model: 'common_line' });
    l.points.forEach((p, i) => { near(p.fit, c.commonLine.fit[i], 'line fit'); near(p.lo, c.commonLine.lo[i], 'line lo'); near(p.hi, c.commonLine.hi[i], 'line hi'); });
    // slopes differ at the ICH Q1E 0.25 level here (p = 0.157): both models carry a warning, neither is switched
    assert.deepEqual(l.warnings, [{ code: 'batches_not_poolable', supports: 'separate_lines' }]);
    assert.deepEqual(r.warnings, [{ code: 'slopes_differ', supports: 'separate_lines' }]);
  }
  const c = refs['common_slope_0.95'], r = oot.pooled([...rowsOf(c.hist), ...c.newTime.map((t, i) => ({ batch: 'D', time: t, value: c.newY[i] }))], { newBatch: 'D' });
  assert.deepEqual(r.points.map(p => p.outOfTrend), [null, false, false, true, false]); // 98.1 at 9 months
});

test('pooled: ICH Q1E poolability F tests match anova_lm', () => {
  const c = refs.poolability, rows = [...rowsOf(c.hist), { batch: 'N', time: 0, value: 100 }, { batch: 'N', time: 3, value: 99.5 }];
  const p = oot.pooled(rows, { newBatch: 'N' }).poolability;
  near(p.rssLine, c.rssLine, 'rss line'); near(p.rssCommonSlope, c.rssCommonSlope, 'rss cs'); near(p.rssSeparate, c.rssSeparate, 'rss sep');
  for (const t of ['slopes', 'intercepts']) { near(p[t].F, c[t].F, t + ' F', 1e-9); near(p[t].p, c[t].p, t + ' p', 1e-8); assert.equal(p[t].df1, c[t].df1); assert.equal(p[t].df2, c[t].df2); }
  assert.equal(p.slopesEqual, false); assert.equal(p.interceptsEqual, null); assert.equal(p.supports, 'separate_lines');
  const d = refs.poolability_slopes_differ, r = oot.pooled([...rowsOf(d.hist), { batch: 'N', time: 0, value: 100 }, { batch: 'N', time: 3, value: 99.5 }], { newBatch: 'N' });
  near(r.poolability.slopes.F, d.slopes.F, 'F slopes', 1e-9); near(r.poolability.slopes.p, d.slopes.p, 'p slopes', 1e-7);
  assert.equal(r.poolability.supports, 'separate_lines'); assert.equal(r.poolability.interceptsEqual, null);
  assert.deepEqual(r.warnings, [{ code: 'slopes_differ', supports: 'separate_lines' }]);
});

test('by time point: prediction interval from the historical batches at the same time point, raw and from initial', () => {
  const c = refs.by_time_point, rows = [];
  for (const [b, vals] of Object.entries(c.hist)) vals.forEach((v, j) => rows.push({ batch: b, time: c.times[j], value: v }));
  c.newBatch.forEach((v, j) => rows.push({ batch: 'N', time: c.times[j], value: v }));
  for (const level of [0.95, 0.99]) for (const mode of ['raw', 'fromInitial']) {
    const want = c.results[`${mode}_${level}`], r = oot.byTimePoint(rows, { newBatch: 'N', level, fromInitial: mode === 'fromInitial' });
    assert.equal(r.ok, true); assert.equal(r.points.length, want.length);
    want.forEach((w, j) => {
      const p = r.points[j]; assert.equal(p.time, w.time); near(p.value, w.value, 'value'); near(p.fit, w.fit, 'fit'); near(p.lo, w.lo, `${mode} ${level} lo`); near(p.hi, w.hi, 'hi');
      assert.equal(p.outOfTrend, flag(w.value, w.lo, w.hi)); assert.equal(p.df, 4);
    });
  }
  // the tolerance-interval variant is the existing trend.timePoint (Howe 1969)
  const t = oot.byTimePoint(rows, { newBatch: 'N', interval: 'tolerance' });
  assert.equal(t.method, 'by_time_point_tolerance_interval_howe_1969'); assert.ok(t.points[1].hi - t.points[1].lo > 0);
});
