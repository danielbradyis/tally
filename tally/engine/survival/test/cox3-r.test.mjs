// Survival part Cox-3 (NOTES-COX-2.md, "Part Cox-3") against R 4.3.3, survival 3.5.8 (test/cox3-r.json,
// made by test/cox3-r.R) and lifelines 0.30.3 (test/cox3-lifelines.json, made by test/cox3-lifelines.py):
// zph with multi-column terms and with case weights, robust variance per row, concordance SE by
// cluster, a median limit on the Kaplan-Meier midpoint branch, the row 12.1 reporting set
// (Tarone-Ware, hazard ratio from the log-rank, ratio of medians, reverse Kaplan-Meier), per-transfer
// entry (TA-G6-4), G6 warnings (TA-G6-5) and the Firth refusals. Data simulated in the R script, stored.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('cox3-r.json'), 'utf8'));
const L = JSON.parse(readFileSync(here('cox3-lifelines.json'), 'utf8'));
const sv = createSurvival({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
const near = (label, got, want, rel = 1e-8, abs = 1e-10) => {
  const g = [got].flat(3), w = [want].flat(3);
  assert.equal(g.length, w.length, `${label}: ${g.length} values, reference has ${w.length}`);
  g.forEach((v, i) => assert.ok(Number.isFinite(v) && Math.abs(v - w[i]) <= abs + rel * Math.abs(w[i]), `${label}[${i}]: got ${v}, reference ${w[i]}`));
};
const cols = (rows, ...keys) => Object.fromEntries(keys.map((k) => [k, rows.map((r) => r[k])]));
const d = cols(R.z3.data, 'time', 'event', 'b', 'c', 'age', 'st', 'cl', 'wi', 'wf');
const z3 = (extra = {}) => ({ time: d.time, event: d.event, x: { b: d.b, c: d.c, age: d.age }, ...extra });
const tab = (rows) => rows.map((r) => [r.statistic, r.df, r.p]);

test('zph: a two-column term tested together (cox.zph terms = TRUE), Efron and Breslow, strata, three transforms', () => {
  for (const [key, r] of Object.entries(R.z3.zph)) {
    const [ties, kind, tr] = key.split('_');
    const f = sv.cox(z3(kind === 'strata' ? { strata: d.st } : {}), { ties });
    const z = sv.zph(f, { transform: tr, terms: { g: ['b', 'c'] } });
    near(`${key} terms`, [...tab(z.terms), [z.global.statistic, z.global.df, z.global.p]], r.terms.table, 1e-7, 1e-12);
    assert.deepEqual(z.terms.map((t) => t.name), ['g', 'age']);
    near(`${key} columns`, [...tab(z.table), [z.global.statistic, z.global.df, z.global.p]], r.columns.table, 1e-7, 1e-12);
  }
});

test('zph with case weights (integer and non-integer, model variance): tests, Schoenfeld and scaled residuals', () => {
  for (const [key, r] of Object.entries(R.z3.zphWeighted)) {
    const [wk, ties] = key.split('_');
    const f = sv.cox(z3({ weights: d[wk] }), { ties });
    near(`${key} coef`, f.coefficients, r.coef);
    const z = sv.zph(f, { terms: { g: ['b', 'c'] } });
    assert.equal(z.weighted, true);
    near(`${key} terms`, [...tab(z.terms), [z.global.statistic, z.global.df, z.global.p]], r.terms.table, 1e-7, 1e-12);
    near(`${key} columns`, [...tab(z.table), [z.global.statistic, z.global.df, z.global.p]], r.columns.table, 1e-7, 1e-12);
    const zr = sv.zph(f, { transform: 'rank', terms: { g: ['b', 'c'] } });
    near(`${key} rank`, [...tab(zr.terms), [zr.global.statistic, zr.global.df, zr.global.p]], r.rank.table, 1e-7, 1e-12);
    // R orders the residuals by time; Tally by time too, deaths in row order within a time
    const order = z.schoenfeld.time.map((t, k) => k).sort((a, b) => z.schoenfeld.time[a] - z.schoenfeld.time[b] || z.schoenfeld.row[a] - z.schoenfeld.row[b]);
    near(`${key} times`, order.map((k) => z.schoenfeld.time[k]), r.time, 0, 0);
    near(`${key} Schoenfeld`, order.map((k) => z.schoenfeld.residuals[k]), r.sch, 1e-7, 1e-9);
    near(`${key} transformed time`, order.map((k) => z.schoenfeld.g[k]), r.x, 1e-12, 1e-12);
    near(`${key} scaled Schoenfeld`, order.map((k) => z.schoenfeld.scaled[k]), r.y, 1e-7, 1e-9);
  }
});

test('robust variance per row without a cluster column (coxph robust = TRUE), with and without weights', () => {
  for (const [key, r] of Object.entries(R.z3.robust)) {
    const [wk, ties] = key.split('_');
    const f = sv.cox(z3(wk === 'none' ? {} : { weights: d[wk] }), { ties, robust: true });
    near(`${key} coef`, f.coefficients, r.coef);
    near(`${key} model SE`, f.se, r.se);
    near(`${key} robust SE`, f.cluster.se, r.rse, 1e-8);
    near(`${key} robust covariance`, f.cluster.cov, r.rcov, 1e-8, 1e-12);
    near(`${key} robust Wald`, f.cluster.wald.statistic, r.wald, 1e-8);
    if (wk === 'none') near(`${key} robust score`, f.cluster.score.statistic, r.rscore, 1e-8);
    assert.equal(f.cluster.perRow, true);
    assert.equal(f.cluster.G, d.time.length);
  }
  const withCl = sv.cox(z3({ cluster: d.cl }), { robust: true });
  assert.equal(withCl.cluster.perRow, false);
  assert.equal(withCl.cluster.G, 25);
  assert.throws(() => sv.cox(z3(), { robust: 'yes' }), TypeError);
});

test('concordance SE by cluster (concordance(fit, cluster = )), weights and strata', () => {
  for (const [key, r] of Object.entries(R.z3.concordance)) {
    const [wk, kind] = key.split('_');
    const f = sv.cox(z3({ ...(wk === 'wf' ? { weights: d.wf } : {}), ...(kind === 'strata' ? { strata: d.st } : {}) }));
    const c0 = sv.concordance(f), c1 = sv.concordance(f, { cluster: d.cl });
    near(`${key} C`, [c0.concordance, c1.concordance], [r.C, r.Ccluster], 1e-12);
    near(`${key} SE`, c0.se, r.se, 1e-9);
    near(`${key} SE by cluster`, c1.se, r.seCluster, 1e-9);
    assert.equal(c1.clusters, 25);
  }
  const f = sv.cox(z3());
  assert.throws(() => sv.concordance(f, { cluster: d.cl.slice(1) }), TypeError);
});

test('Kaplan-Meier: a median limit exactly at 0.5 over a flat stretch gives its midpoint, as R', () => {
  const k = cols(R.kmMidpoint.data, 'time', 'event');
  const cases = Object.entries(R.kmMidpoint.cases);
  assert.ok(cases.length >= 1);
  for (const [side, r] of cases) {
    const g = sv.km(k, { level: r.level }).groups[0];
    const step = g.time.indexOf(r.flatStart);
    near(`${side} limit at the stretch`, side === 'upper' ? g.upper[step] : g.lower[step], 0.5, 0, 1e-12);
    near(`${side} median and limits`, [g.median, g.medianLower, g.medianUpper], [r.median, r.lower, r.upper], 0, 0);
    // the branch is taken: the limit is not a time in the data
    assert.ok(!k.time.includes(side === 'upper' ? g.medianUpper : g.medianLower));
  }
});

test('row 12.1: Tarone-Ware (lifelines), log-rank (R survdiff), hazard ratio from the log-rank, ratio of medians', () => {
  for (const key of ['two', 'three']) {
    const { data, r } = R.rep121[key], x = cols(data, 'time', 'event', 'group');
    const lr = sv.logrank(x), tw = sv.logrank(x, { weights: 'tarone-ware' });
    near(`${key} log-rank`, lr.statistic, r.chisq, 1e-9);
    near(`${key} log-rank (lifelines)`, [lr.statistic, lr.p], [L[key].logrank.statistic, L[key].logrank.p], 1e-8, 1e-12);
    near(`${key} O, E`, [lr.groups.map((g) => g.observed), lr.groups.map((g) => g.expected)], [r.obs, r.exp], 1e-12);
    near(`${key} Tarone-Ware`, [tw.statistic, tw.p, tw.df], [L[key].tw.statistic, L[key].tw.p, L[key].tw.df], 1e-8, 1e-12);
    assert.equal(tw.weights, 'tarone-ware'); assert.equal(tw.hazardRatio, null);
    if (key === 'two') {
      const h = lr.hazardRatio;
      near('hazard ratio, Mantel-Haenszel', [h.mantelHaenszel.hr, h.mantelHaenszel.lower, h.mantelHaenszel.upper], r.hrMH, 1e-9);
      near('hazard ratio, O/E', [h.observedExpected.hr, h.observedExpected.lower, h.observedExpected.upper], r.hrOE, 1e-9);
      const m = sv.medianRatio(x);
      near('ratio of medians', [m.ratio, m.lower, m.upper], r.medianRatio, 1e-12);
      near('medians, events', [m.medians, m.events], [r.median, r.events], 0, 0);
    } else {
      assert.equal(lr.hazardRatio, null);
      assert.equal(sv.medianRatio(x).reason, 'more-than-two-groups');
    }
    const fu = sv.followUp(x);
    const nul = (v) => (v === 'NA' ? null : v);
    assert.deepEqual(fu.groups.map((g) => [g.median, g.lower, g.upper]), r.reverse.median.map((m, j) => [nul(m), nul(r.reverse.lower[j]), nul(r.reverse.upper[j])]));
  }
});

test('log-rank hazard ratio: a group with no events gives no O/E ratio; Mantel-Haenszel stays finite', () => {
  // the group without events first (a), then second (b)
  for (const [time, event] of [[[5, 6, 7, 1, 2, 3], [0, 0, 0, 1, 1, 1]], [[1, 2, 3, 5, 6, 7], [1, 1, 1, 0, 0, 0]]]) {
    const h = sv.logrank({ time, event, group: ['a', 'a', 'a', 'b', 'b', 'b'] }).hazardRatio;
    assert.equal(h.observedExpected.reason, 'zero-events-in-group');
    assert.ok(Number.isFinite(h.mantelHaenszel.hr) && h.mantelHaenszel.hr > 0);
  }
});

test('g6.transfer: per-transfer counts become one row per animal; totals equal the entries; R expands the same', () => {
  const t = R.transfer, vials = Object.keys(t.start).map((v) => {
    const e = t.entries.filter((r) => r.vial === v);
    return { vial: v, group: e[0].group, n: t.start[v], transfers: e.map((r) => ({ time: r.day, dead: r.dead, censored: r.censored, reason: 'escaped' })) };
  });
  const out = sv.fromTransfers({ vials });
  assert.deepEqual([out.totals.animals, out.totals.deaths, out.totals.censored], [t.nRows, t.deaths, t.censored]);
  assert.equal(out.totals.animals, Object.values(t.start).reduce((s, v) => s + v, 0));
  assert.equal(out.totals.deaths, t.entries.reduce((s, r) => s + r.dead, 0));
  assert.equal(out.table.length, 12);
  for (const row of out.table) assert.equal(row.carried, row.aliveBefore - row.dead - row.censored);
  // Kaplan-Meier of the converted rows equals R's survfit of its own expansion (strata order ctrl, mut)
  const k = sv.km(out.rows);
  near('km time', k.groups.flatMap((g) => g.time), t.km.time, 0, 0);
  near('km survival', k.groups.flatMap((g) => g.survival), t.km.surv, 1e-12);
  near('km at risk', k.groups.flatMap((g) => g.atRisk), t.km['n.risk'], 0, 0);
  near('strata sizes', k.groups.map((g) => g.time.length), t.km.strata, 0, 0);
  const ends = out.rows.reason.filter((r) => r === 'end-of-study').length;
  assert.equal(ends + out.rows.reason.filter((r) => r === 'escaped').length, out.totals.censored);
  assert.deepEqual(sv.warnings({ ...out.rows }), []);
  // checks: carried that does not add up, more dead than alive, times not increasing
  const one = (tr) => () => sv.fromTransfers({ vials: [{ vial: 'A', n: 10, transfers: tr }] });
  assert.throws(one([{ time: 3, dead: 2, censored: 1, carried: 8 }]), TypeError);
  assert.throws(one([{ time: 3, dead: 11 }]), TypeError);
  assert.throws(one([{ time: 3, dead: 1 }, { time: 3, dead: 1 }]), TypeError);
  assert.throws(one([{ time: 3, dead: 1.5 }]), TypeError);
  assert.doesNotThrow(one([{ time: 3, dead: 2, censored: 1, carried: 7 }]));
});

test('g6.warnings: censoring reasons missing; experiments pooled without strata', () => {
  const base = { time: [1, 2, 3, 4], event: [1, 0, 1, 0] };
  assert.deepEqual(sv.warnings(base), [{ code: 'censoring-reason-missing', rows: [1, 3] }]);
  assert.deepEqual(sv.warnings({ ...base, reason: [null, 'escaped', null, ''] }), [{ code: 'censoring-reason-missing', rows: [3] }]);
  const ex = { ...base, reason: [null, 'a', null, 'b'], experiment: ['e1', 'e1', 'e2', 'e2'] };
  assert.deepEqual(sv.warnings(ex), [{ code: 'experiments-pooled', levels: ['e1', 'e2'] }]);
  assert.deepEqual(sv.warnings({ ...ex, strata: ex.experiment }), []);
  assert.deepEqual(sv.warnings({ ...ex, experiment: ['e1', 'e1', 'e1', 'e1'] }), []);
  assert.deepEqual(sv.warnings({ ...ex, strata: ['m', 'f', 'm', 'f'] }), [{ code: 'experiments-pooled', levels: ['e1', 'e2'] }]); // strata by sex: still pooled
  assert.deepEqual(sv.warnings({ ...ex, strata: ['s1', 's2', 's3', 's3'] }), []); // finer than experiment
  assert.throws(() => sv.warnings({ ...base, reason: ['a'] }), TypeError);
});

test('Firth with Efron ties, strata, offset or weights stays refused (coxphf 1.13.4 has Breslow only and none of these)', () => {
  const x = z3();
  assert.throws(() => sv.cox(x, { firth: true, ties: 'efron' }), TypeError);
  assert.throws(() => sv.cox({ ...x, strata: d.st }, { firth: true }), TypeError);
  assert.throws(() => sv.cox({ ...x, offset: d.age.map(() => 0.1) }, { firth: true }), TypeError);
  assert.throws(() => sv.cox({ ...x, weights: d.wf }, { firth: true }), TypeError);
  assert.throws(() => sv.cox(x, { firth: true, robust: true }), TypeError);
  assert.throws(() => sv.zph(sv.cox(x, { firth: true })), TypeError);
});

test('zph terms: bad input is a TypeError', () => {
  const f = sv.cox(z3());
  assert.throws(() => sv.zph(f, { terms: { g: ['b', 'zz'] } }), TypeError);
  assert.throws(() => sv.zph(f, { terms: { g: ['b', 'c'], h: ['c'] } }), TypeError);
  assert.throws(() => sv.zph(f, { terms: { g: [] } }), TypeError);
  assert.throws(() => sv.zph(f, { terms: [['b']] }), TypeError);
  assert.equal(sv.zph(f).terms, null);
});
