// qc/oot.mjs (catalogue 22.21): invariants, experimental units, bad input, and a third poolability reference
// (statsmodels anova_lm, refs-oot.json from tally/docs/jobs/partly-b9-qc/make_refs_oot.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createOot } from '../oot.mjs';

const refs = JSON.parse(readFileSync(new URL('refs-oot.json', import.meta.url), 'utf8')).cases;
const oot = createOot({ dist: await load() });
const near = (got, want, label, rel = 1e-9) => assert.ok(Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);
const rowsOf = h => h.t.map((t, i) => ({ batch: h.batch[i], time: t, value: h.y[i] }));
const hist = rowsOf(refs['common_slope_0.95'].hist);
const D = [100.5, 99.9, 99.6, 98.1, 98.3].map((v, i) => ({ batch: 'D', time: [0, 3, 6, 9, 12][i], value: v }));
const within = refs['within_0.95'].time.map((t, i) => ({ time: t, value: refs['within_0.95'].y[i] }));
const btp = [];
for (const [b, vals] of Object.entries(refs.by_time_point.hist)) vals.forEach((v, j) => btp.push({ batch: b, time: refs.by_time_point.times[j], value: v }));
refs.by_time_point.newBatch.forEach((v, j) => btp.push({ batch: 'N', time: refs.by_time_point.times[j], value: v }));
const flags = r => r.points.filter(p => p.outOfTrend === true).length;
const LEVELS = [0.5, 0.8, 0.9, 0.95, 0.99, 0.999, 0.999999];

test('poolability: parallel batches with different intercepts support a common slope (anova_lm)', () => {
  const c = refs.poolability_common_slope, r = oot.pooled([...rowsOf(c.hist), { batch: 'N', time: 0, value: 99 }, { batch: 'N', time: 3, value: 98.7 }], { newBatch: 'N', model: 'common_line' });
  near(r.poolability.slopes.F, c.slopes.F, 'F slopes'); near(r.poolability.slopes.p, c.slopes.p, 'p slopes');
  near(r.poolability.intercepts.F, c.intercepts.F, 'F int'); near(r.poolability.intercepts.p, c.intercepts.p, 'p int', 1e-6);
  assert.equal(r.poolability.supports, 'common_slope'); assert.deepEqual(r.warnings, [{ code: 'batches_not_poolable', supports: 'common_slope' }]);
  assert.deepEqual(oot.pooled([...rowsOf(c.hist), { batch: 'N', time: 0, value: 99 }, { batch: 'N', time: 3, value: 98.7 }], { newBatch: 'N' }).warnings, []);
});

test('invariant: a result exactly on the fitted value is never out of trend, at every level and in every method', () => {
  for (const level of LEVELS) {
    for (let k = 4; k < within.length; k++) {
      const head = within.slice(0, k + 1), fit = oot.withinBatch(head, { level }).points[k].fit;
      const p = oot.withinBatch([...within.slice(0, k), { time: within[k].time, value: fit }], { level }).points[k];
      assert.equal(p.outOfTrend, false, `within ${level} ${k}`);
    }
    for (const model of ['common_slope', 'common_line']) {
      const fits = oot.pooled([...hist, ...D], { newBatch: 'D', level, model }).points.map(p => p.fit);
      // each new result replaced by its own fitted value, one at a time (later fits depend on earlier results in common_slope)
      fits.forEach((f, k) => {
        if (f === null) return;
        const rows = [...hist, ...D.slice(0, k), { batch: 'D', time: D[k].time, value: f }];
        assert.equal(oot.pooled(rows, { newBatch: 'D', level, model }).points[k].outOfTrend, false, `${model} ${level} ${k}`);
      });
    }
    const b = oot.byTimePoint(btp, { newBatch: 'N', level });
    const onMean = btp.map(r => (r.batch === 'N' ? { ...r, value: b.points.find(p => p.time === r.time).fit } : r));
    assert.ok(oot.byTimePoint(onMean, { newBatch: 'N', level }).points.every(p => p.outOfTrend === false));
  }
});

test('invariant: widening the interval (a higher level, a smaller alpha) never adds a flag', () => {
  const run = [
    level => oot.withinBatch(within, { level }),
    level => oot.pooled([...hist, ...D], { newBatch: 'D', level }),
    level => oot.pooled([...hist, ...D], { newBatch: 'D', level, model: 'common_line' }),
    level => oot.byTimePoint(btp, { newBatch: 'N', level }),
    level => oot.byTimePoint(btp, { newBatch: 'N', level, fromInitial: true }),
  ];
  for (const f of run) {
    let prev = Infinity, prevSet = null;
    for (const level of LEVELS) {
      const r = f(level), set = r.points.map(p => p.outOfTrend === true);
      assert.ok(flags(r) <= prev);
      if (prevSet) set.forEach((x, i) => assert.ok(!x || prevSet[i], `level ${level} point ${i} newly flagged`));
      prev = flags(r); prevSet = set;
    }
  }
});

test('units: replicates at one batch and time are one unit (averaged, df from time points) or refused', () => {
  const dup = within.flatMap(r => [{ ...r, value: r.value - 0.1 }, { ...r, value: r.value + 0.1 }]);
  const a = oot.withinBatch(dup);
  const b = oot.withinBatch(within);
  assert.equal(a.points.length, within.length);
  a.points.forEach((p, i) => { assert.equal(p.df, b.points[i].df); if (p.lo !== null) { near(p.lo, b.points[i].lo, 'lo'); near(p.hi, b.points[i].hi, 'hi'); } });
  assert.equal(a.warnings[0].code, 'replicates_averaged');
  assert.equal(oot.withinBatch(dup, { replicates: 'refuse' }).reason, 'replicates_at_one_time_point');
  // pooled: three results per historical batch and time give the same df as one each
  const tripled = hist.flatMap(r => [r, { ...r, value: r.value + 0.05 }, { ...r, value: r.value - 0.05 }]);
  const p3 = oot.pooled([...tripled, ...D], { newBatch: 'D' }), p1 = oot.pooled([...hist, ...D], { newBatch: 'D' });
  p3.points.forEach((p, i) => { assert.equal(p.df, p1.points[i].df); if (p.lo !== null) near(p.lo, p1.points[i].lo, 'pooled lo'); });
  assert.equal(oot.pooled([...tripled, ...D], { newBatch: 'D', replicates: 'refuse' }).reason, 'replicates_at_one_time_point');
  // unequal numbers of replicates: averaged with a second warning
  const une = oot.withinBatch([...within, { ...within[0], value: within[0].value + 0.2 }]);
  assert.deepEqual(une.warnings.map(w => w.code), ['replicates_averaged', 'unequal_replicates']);
  // by time point: each historical batch counts once at a time point however many results it has
  const btp2 = btp.flatMap(r => (r.batch === 'A' ? [r, { ...r }, { ...r }] : [r]));
  assert.deepEqual(oot.byTimePoint(btp2, { newBatch: 'N' }).points.map(p => p.nHistorical), [5, 5, 5]);
  // batch names compared as text without surrounding spaces
  assert.equal(oot.pooled([...hist.map(r => ({ ...r, batch: r.batch + ' ' })), ...D], { newBatch: ' D' }).historicalBatches.length, 3);
});

test('no scatter: results exactly on a line give no interval and no flag', () => {
  const line = [0, 3, 6, 9, 12, 18].map(t => ({ time: t, value: 100.3 - 0.37 * t }));
  const r = oot.withinBatch([...line.slice(0, 5), { time: 18, value: 90 }]);
  assert.equal(r.points[4].reason, 'no_scatter'); assert.equal(r.points[5].reason, 'no_scatter'); assert.equal(r.points[5].outOfTrend, null);
  const same = ['A', 'B', 'C', 'N'].flatMap(b => [0, 6].map(t => ({ batch: b, time: t, value: 99 })));
  assert.ok(oot.byTimePoint(same, { newBatch: 'N' }).points.every(p => p.reason === 'no_scatter'));
});

test('bad input refused', () => {
  const W = [[[], {}, 'no_results'], ['x', {}, 'no_results'], [within, { level: 1 }, 'level_invalid'], [within, { level: 0 }, 'level_invalid'],
    [within, { level: NaN }, 'level_invalid'], [within, { replicates: 'drop' }, 'replicates_option_invalid'], [within, { minEarlier: 3 }, 'min_earlier_invalid'],
    [within.slice(0, 4), {}, 'too_few_time_points'], [[...within, { batch: 'X', time: 1, value: 1 }], {}, 'more_than_one_batch'],
    [[{ time: 0, value: NaN }], {}, 'value_invalid'], [[{ time: null, value: 1 }], {}, 'time_invalid'], [[{ time: 0, value: '1' }], {}, 'value_invalid'], [[null], {}, 'row_invalid'],
    [[{ batch: {}, time: 0, value: 1 }], {}, 'batch_invalid']];
  for (const [rows, o, reason] of W) assert.equal(oot.withinBatch(rows, o).reason, reason, reason);
  const P = [[[...hist, ...D], { newBatch: 'Z' }, 'new_batch_not_found'], [[...hist, ...D], {}, 'new_batch_invalid'], [[...hist, ...D], { newBatch: 'D', model: 'x' }, 'model_invalid'],
    [[...hist.filter(r => r.batch !== 'C'), ...D], { newBatch: 'D' }, 'too_few_historical_batches'], [[...hist.filter(r => !(r.batch === 'A' && r.time > 3)), ...D], { newBatch: 'D' }, 'too_few_time_points_in_a_historical_batch'],
    [[...hist.map(r => ({ ...r, batch: undefined })), ...D], { newBatch: 'D' }, 'batch_invalid'], [[...hist.map(r => ({ ...r, batch: '' })), ...D], { newBatch: 'D' }, 'batch_invalid']];
  for (const [rows, o, reason] of P) assert.equal(oot.pooled(rows, o).reason, reason, reason);
  const B = [[btp, { newBatch: 'N', interval: 'x' }, 'interval_invalid'], [btp, { newBatch: 'N', fromInitial: 'yes' }, 'from_initial_invalid'],
    [btp, { newBatch: 'N', interval: 'tolerance', coverage: 1 }, 'tolerance_options_invalid'], [btp.filter(r => ['A', 'B', 'N'].includes(r.batch)), { newBatch: 'N' }, 'too_few_historical_batches'],
    [btp.map(r => (r.batch === 'A' && r.time === 0 ? { ...r, time: 1 } : r)), { newBatch: 'N', fromInitial: true }, 'initial_time_points_differ']];
  for (const [rows, o, reason] of B) assert.equal(oot.byTimePoint(rows, o).reason, reason, reason);
  assert.throws(() => createOot({}));
  // a time point the historical batches lack is not judged
  const extra = oot.byTimePoint([...btp, { batch: 'N', time: 24, value: 96 }], { newBatch: 'N' });
  assert.equal(extra.points[3].reason, 'too_few_historical_batches_at_time_point'); assert.equal(extra.points[3].outOfTrend, null);
  // nothing returned is NaN or Infinity
  const finite = o => (typeof o === 'number' ? assert.ok(Number.isFinite(o)) : o && typeof o === 'object' && Object.values(o).forEach(finite));
  [oot.withinBatch(within), oot.pooled([...hist, ...D], { newBatch: 'D' }), oot.byTimePoint(btp, { newBatch: 'N' })].forEach(finite);
});

test('review polish (26 Nov): tolerance variant names its approximate factor; OOS distance rounded to the decimals given', () => {
  const t = oot.byTimePoint(btp, { newBatch: 'N', interval: 'tolerance' });
  t.points.forEach(p => { assert.match(p.kMethod, /Howe 1969/); assert.match(p.kMethod, /approximation/); });
  assert.equal(oot.oos([105.05], { lower: 95, upper: 105, decimals: 1 }).results[0].distance, 0.1);
  assert.equal(oot.oos([94.94], { lower: 95, decimals: 1 }).results[0].distance, 0.1);
  assert.equal(oot.oos([0.513], { upper: 0.5, decimals: 2 }).results[0].distance, 0.01);
});
