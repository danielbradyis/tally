// Survival part Cox-4 (NOTES-COX-2.md, "Part Cox-4") against R 4.3.3, survival 3.5.8 (test/cox4-r.json,
// made by test/cox4-r.R): stratified Tarone-Ware and log-rank (a base-R loop from the published
// formula, itself checked against survdiff's stratified log-rank), robust variance by subject on
// counting-process rows (coxph cluster(id), equal in R to id = with robust = TRUE), and bootstrap
// percentile limits for the ratio of medians on R's own resamples. Data simulated in R, stored.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('cox4-r.json'), 'utf8'));
const sv = createSurvival({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
const near = (label, got, want, rel = 1e-8, abs = 1e-10) => {
  const g = [got].flat(3), w = [want].flat(3);
  assert.equal(g.length, w.length, `${label}: ${g.length} values, reference has ${w.length}`);
  g.forEach((v, i) => assert.ok(Number.isFinite(v) && Math.abs(v - w[i]) <= abs + rel * Math.abs(w[i]), `${label}[${i}]: got ${v}, reference ${w[i]}`));
};
const cols = (rows, ...keys) => Object.fromEntries(keys.map((k) => [k, rows.map((r) => r[k])]));

test('stratified log-rank and Tarone-Ware, 3 and 2 groups, 3 strata, tied times (base-R loop; log-rank also survdiff)', () => {
  const all = cols(R.tw.data, 'time', 'event', 'g', 'st');
  const keep = all.g.map((g) => g !== 'r'), sub = (c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.filter((_, i) => keep[i])]));
  const cases = { lr3: [all, 'logrank'], tw3: [all, 'tarone-ware'], lr2: [sub(all), 'logrank'], tw2: [sub(all), 'tarone-ware'] };
  for (const [key, [c, weights]] of Object.entries(cases)) {
    const r = sv.logrank({ time: c.time, event: c.event, group: c.g, strata: c.st }, { weights }), ref = R.tw.loop[key];
    assert.ok(r.ok && r.stratified && r.nStrata === 3, key);
    near(key + ' chi-squared', r.statistic, ref.chisq, 1e-10); assert.equal(r.df, ref.df); near(key + ' P', r.p, ref.p, 1e-8);
    near(key + ' variance', r.variance, ref.V, 1e-10, 1e-12);
  }
  near('log-rank 3 groups = survdiff', sv.logrank({ time: all.time, event: all.event, group: all.g, strata: all.st }).statistic, R.tw.survdiff.lr3, 1e-10);
  // the same loop with one stratum: unstratified Tarone-Ware (checked against lifelines in Cox-3)
  near('Tarone-Ware unstratified', sv.logrank({ time: all.time, event: all.event, group: all.g }, { weights: 'tarone-ware' }).statistic, R.tw.loop.tw3all.chisq, 1e-10);
});

test('robust variance by subject on (start, stop] rows: id = coxph cluster(id), Efron and Breslow, with and without weights', () => {
  const c = cols(R.cp.data, 'id', 'start', 'stop', 'event', 'x', 'z', 'w');
  for (const [key, ref] of Object.entries(R.cp.fits)) {
    const [ties, wk] = key.split('_');
    const data = { start: c.start, stop: c.stop, event: c.event, x: { x: c.x, z: c.z }, id: c.id, ...(wk === 'w' ? { weights: c.w } : {}) };
    const f = sv.cox(data, { ties, robust: true });
    assert.ok(f.ok && f.cluster.byId && !f.cluster.perRow, key);
    near(key + ' coef', f.coefficients, ref.coef); near(key + ' model SE', f.se, ref.naive);
    near(key + ' robust SE', f.cluster.se, ref.se); near(key + ' robust cov', f.cluster.cov, ref.var);
    near(key + ' robust score', f.cluster.score.statistic, [ref.rscore].flat(2)[0]); near(key + ' robust Wald', f.cluster.wald.statistic, [ref.wald].flat(2)[0]);
    assert.equal(f.cluster.G, new Set(c.id).size);
    // the same as a cluster column holding the id
    const g = sv.cox({ ...data, id: undefined, cluster: c.id }, { ties });
    near(key + ' id = cluster', f.cluster.se, g.cluster.se, 1e-14, 0);
  }
  // R refuses robust = TRUE on (start, stop] rows with neither cluster nor id; so does Tally
  assert.equal(R.cp.rowsRefused, true);
  assert.throws(() => sv.cox({ start: c.start, stop: c.stop, event: c.event, x: { x: c.x } }, { robust: true }), /needs id/);
  assert.throws(() => sv.cox({ start: c.start, stop: c.stop, event: c.event, x: { x: c.x }, id: c.id.slice(1) }, { robust: true }), /id must have/);
  // id without robust is not used: the model fit, no cluster
  assert.equal(sv.cox({ start: c.start, stop: c.stop, event: c.event, x: { x: c.x }, id: c.id }).cluster, null);
});

test('ratio of medians: bootstrap percentile limits on R\'s resamples (median not reached: Infinity, 0, refused)', () => {
  for (const [key, ref] of Object.entries(R.mr)) {
    const d = cols(ref.data, 'time', 'event', 'group');
    const r = sv.medianRatio(d, { bootstrap: { resamples: ref.resamples } });
    near(key + ' ratio', r.ratio, ref.ratio, 1e-12);
    const want = ref.medA.map((a, i) => (a == null && ref.medB[i] == null ? NaN : a == null ? Infinity : ref.medB[i] == null ? 0 : a / ref.medB[i]));
    assert.equal(r.bootstrap.ratios.length, 1000);
    r.bootstrap.ratios.forEach((v, i) => assert.ok(Object.is(v, want[i]) || Math.abs(v - want[i]) <= 1e-12 * Math.abs(want[i]), `${key} resample ${i}: ${v} vs ${want[i]}`));
    assert.equal(r.bootstrap.infinite, ref.nInfinite); assert.equal(r.bootstrap.zero, ref.nZero);
    if (ref.nUndefined) {
      assert.equal(r.bootstrap.ok, false); assert.equal(r.bootstrap.reason, 'median-not-reached-in-resamples'); assert.equal(r.bootstrap.undefined, ref.nUndefined);
      continue;
    }
    const r90 = sv.medianRatio(d, { level: 0.9, bootstrap: { resamples: ref.resamples } });
    for (const [lab, got, w] of [['lower', r.bootstrap.lower, ref.lower], ['upper', r.bootstrap.upper, ref.upper], ['lower90', r90.bootstrap.lower, ref.lower90], ['upper90', r90.bootstrap.upper, ref.upper90]]) {
      if (w == null) assert.equal(got, Infinity, key + ' ' + lab + ' open'); else near(key + ' ' + lab, got, w, 1e-12);
    }
    assert.equal(r.bootstrap.open.upper, ref.upper == null);
  }
});

test('ratio of medians: the seeded bootstrap is reproducible and checks its options', () => {
  const ref = R.mr.light, d = cols(ref.data, 'time', 'event', 'group');
  const a = sv.medianRatio(d, { bootstrap: { B: 400, seed: 7 } }), b = sv.medianRatio(d, { bootstrap: { B: 400, seed: 7 } });
  assert.deepEqual(a.bootstrap.ratios, b.bootstrap.ratios);
  assert.ok(a.bootstrap.ok && a.bootstrap.lower < a.ratio && a.ratio < a.bootstrap.upper && a.bootstrap.seed === 7 && a.bootstrap.B === 400);
  assert.notDeepEqual(sv.medianRatio(d, { bootstrap: { B: 400, seed: 8 } }).bootstrap.ratios, a.bootstrap.ratios);
  assert.equal(sv.medianRatio(d, { bootstrap: {} }).bootstrap.B, 2000);
  assert.equal(sv.medianRatio(d).bootstrap, undefined);
  assert.throws(() => sv.medianRatio(d, { bootstrap: { B: 1 } }), /B must/);
  assert.throws(() => sv.medianRatio(d, { bootstrap: { b: 500 } }), /unknown bootstrap option/);
  assert.throws(() => sv.medianRatio(d, { bootstrap: { resamples: ref.resamples, B: 10 } }), /not both/);
  assert.throws(() => sv.medianRatio({ ...d, time: d.time.map((t, i) => (i ? t : 0)) }, { bootstrap: {} }), /above 0/);
  assert.throws(() => sv.medianRatio(d, { bootstrap: { resamples: [[0], [-1]] } }), /row indices/);
});
