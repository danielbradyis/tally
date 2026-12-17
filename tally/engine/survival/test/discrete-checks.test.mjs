// discrete.mjs (STATS-LIST 24.4): invariants and refusals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createDiscrete } from '../discrete.mjs';

const ref = JSON.parse(readFileSync(new URL('./discrete-sm.json', import.meta.url), 'utf8'));
const dt = createDiscrete({ dist: await loadDist() });

for (const name of ['ties', 'heavy', 'fly']) {
  for (const link of ['logit', 'cloglog']) {
    test(`no covariates, ${name}, ${link}: fitted hazards = life-table hazards; survival = their product`, () => {
      const { time, event } = ref.data[name];
      const f = dt.fit({ time, event }, { link });
      assert.equal(f.ok, true, f.reason);
      let S = 1;
      for (const p of f.periods) {
        assert.ok(Math.abs(p.hazard - p.events / p.atRisk) <= 1e-10, `period ${p.period}: ${p.hazard} vs ${p.events}/${p.atRisk}`);
        S *= 1 - p.events / p.atRisk;
        assert.ok(Math.abs(p.survival - S) <= 1e-10);
        if (p.hazardLower !== null) assert.ok(p.hazardLower < p.hazard && p.hazard < p.hazardUpper);
      }
      assert.equal(f.lr, null);
      assert.equal(f.personPeriods, time.reduce((s, t) => s + t, 0));
    });
  }
}

test('heavy censoring: periods with no event are boundary periods with hazard 0 and no interval', () => {
  const f = dt.fit({ time: ref.data.heavy.time, event: ref.data.heavy.event, x: ref.data.heavy.x }, { link: 'logit' });
  assert.deepEqual(f.boundaryPeriods, [9, 10]);
  const p9 = f.periods.find((p) => p.period === 9);
  assert.equal(p9.hazard, 0); assert.equal(p9.hazardLower, null); assert.equal(p9.boundary, true);
  assert.equal(f.periods[9].survival, f.periods[7].survival);
});

test('a period where everyone at risk has the event: hazard 1, survival 0 after it', () => {
  const f = dt.fit({ time: [1, 1, 2, 2, 2, 3, 3], event: [1, 0, 1, 0, 1, 1, 1] }, { link: 'cloglog' });
  assert.equal(f.ok, true, f.reason);
  assert.deepEqual(f.boundaryPeriods, [3]);
  assert.equal(f.periods[2].hazard, 1); assert.equal(f.periods[2].survival, 0);
  assert.equal(f.periods[2].survivalLower, null);
});

test('ratioKind follows the link; logit expected SE equals the observed (canonical link)', () => {
  const d = ref.data.ties;
  const c = ref.cases.find((k) => k.id === 'ties.logit.dummies.x+g');
  const f = dt.fit(d, { link: 'logit' });
  assert.equal(f.ratioKind, 'odds-ratio');
  c.coef.forEach((k, r) => assert.ok(Math.abs(f.coefficients[r].se - k.seObserved) < 1e-6));
  assert.equal(dt.fit(d, { link: 'cloglog' }).ratioKind, 'hazard-ratio');
  const g = f.coefficients[1];
  assert.ok(g.lower < g.ratio && g.ratio < g.upper);
  assert.ok(Math.abs(Math.log(g.upper) - Math.log(g.ratio) - 1.959963984540054 * g.se) < 1e-9);
});

test('the profile `at` moves the hazards: logit odds at x = 1 are exp(coef) times the odds at x = 0', () => {
  const d = { time: ref.data.heavy.time, event: ref.data.heavy.event, x: ref.data.heavy.x };
  const f0 = dt.fit(d, { link: 'logit' }), f1 = dt.fit(d, { link: 'logit', at: { x: 1 } });
  const odds = (h) => h / (1 - h);
  assert.ok(Math.abs(odds(f1.periods[0].hazard) / odds(f0.periods[0].hazard) - f0.coefficients[0].ratio) < 1e-10);
  assert.throws(() => dt.fit(d, { at: { y: 1 } }), TypeError);
});

test('nested data (subjects inside cages): n is the number of subjects, never person-period rows', () => {
  // 4 cages x 5 larvae; cage is a covariate column, larvae are the units followed over periods
  const time = [], event = [], cage = [];
  for (let c = 0; c < 4; c++) for (let k = 0; k < 5; k++) { time.push(1 + ((c + k) % 4)); event.push((c * 5 + k) % 3 ? 1 : 0); cage.push(c); }
  const f = dt.fit({ time, event, x: { cage } }, { link: 'logit' });
  assert.equal(f.ok, true, f.reason);
  assert.equal(f.n, 20);
  assert.equal(f.personPeriods, time.reduce((s, t) => s + t, 0));
  assert.notEqual(f.n, f.personPeriods);
});

test('refusals: bad data are reason codes, wrong types are TypeErrors', () => {
  const R = (d, o) => dt.fit(d, o).reason;
  assert.equal(R({ time: [], event: [] }), 'no-rows');
  assert.equal(R({ time: [2, -1], event: [1, 0] }), 'nonpositive-time');
  assert.equal(R({ time: [2, 0], event: [1, 0] }), 'nonpositive-time');
  assert.equal(R({ time: [2, 1.5], event: [1, 0] }), 'non-integer-time');
  assert.equal(R({ time: [2, 3], event: [0, 0] }), 'no-events');
  // long form: an event and then more rows (event after the end), two events, duplicate period, gap
  assert.equal(R({ id: [1, 1, 1], period: [1, 2, 3], event: [0, 1, 0] }), 'event-after-end');
  assert.equal(R({ id: [1, 1], period: [1, 2], event: [1, 1] }), 'event-after-end');
  assert.equal(R({ id: [1, 1], period: [1, 1], event: [0, 1] }), 'duplicate-period');
  assert.equal(R({ id: [1, 1], period: [1, 3], event: [0, 1] }), 'period-gap');
  // a period with no one at risk inside the range
  const e = dt.expand({ id: ['a', 'b', 'b'], period: [1, 3, 4], event: [1, 0, 1] });
  assert.equal(e.reason, 'empty-period'); assert.equal(e.period, 2);
  assert.equal(R({ time: [1, 1], event: [1, 1] }), 'no-information');
  // collinear: a covariate that is a period indicator's twin; a duplicate column
  assert.equal(R({ time: [1, 2, 2, 3, 3], event: [1, 1, 0, 1, 0], x: { a: [1, 2, 3, 4, 5], b: [2, 4, 6, 8, 10] } }), 'collinear');
  // separation: the covariate predicts the event perfectly
  assert.equal(R({ time: [1, 1, 1, 1, 2, 2, 2, 2], event: [1, 1, 0, 0, 1, 1, 0, 0], x: { a: [1, 1, 0, 0, 1, 1, 0, 0] } }), 'separation');
  assert.throws(() => dt.fit({ time: [1, 'a'], event: [1, 0] }), TypeError);
  assert.throws(() => dt.fit({ time: [1, 2], event: [1, 2] }), TypeError);
  assert.throws(() => dt.fit({ time: [1, 2], event: [1, 0], x: { a: [1] } }), TypeError);
  assert.throws(() => dt.fit({ time: [1, 2], event: [1, 0] }, { link: 'probit' }), TypeError);
  assert.throws(() => dt.fit({ time: [1, 2], event: [1, 0] }, { time: 'spline' }), TypeError);
  assert.throws(() => createDiscrete({}), TypeError);
});

test('review F2: larvae in 4 cages with a cluster column warn, in both data forms; one subject per cluster does not', () => {
  const time = [], event = [], cage = [], x = [];
  for (let c = 0; c < 4; c++) for (let k = 0; k < 5; k++) { time.push(1 + ((c + k) % 4)); event.push((c * 5 + k) % 3 ? 1 : 0); cage.push(`cage ${c}`); x.push(k % 2); }
  const f = dt.fit({ time, event, x: { x }, cluster: cage }, { link: 'logit' });
  assert.equal(f.ok, true, f.reason);
  assert.equal(f.n, 20); assert.equal(f.nClusters, 4);
  assert.deepEqual(f.warnings, ['rows_within_clusters_treated_as_independent']);
  // long form: one cluster value per row, the same in every row of a subject
  const L = { id: [], period: [], event: [], cluster: [], x: { x: [] } };
  time.forEach((t, i) => { for (let p = 1; p <= t; p++) { L.id.push(i); L.period.push(p); L.event.push(event[i] && p === t ? 1 : 0); L.cluster.push(cage[i]); L.x.x.push(x[i]); } });
  const g = dt.fit(L, { link: 'logit' });
  assert.equal(g.ok, true, g.reason);
  assert.equal(g.nClusters, 4);
  assert.deepEqual(g.warnings, ['rows_within_clusters_treated_as_independent']);
  assert.ok(Math.abs(g.coefficients[0].coef - f.coefficients[0].coef) < 1e-10);
  const E = dt.expand({ time, event, cluster: cage });
  assert.equal(E.nClusters, 4); assert.deepEqual(E.warnings, ['rows_within_clusters_treated_as_independent']);
  // every subject its own cluster: no warning; no cluster column: no warning and no nClusters
  const h = dt.fit({ time, event, cluster: time.map((_, i) => i) });
  assert.equal(h.nClusters, 20); assert.deepEqual(h.warnings, []);
  const k = dt.fit({ time, event });
  assert.equal(k.nClusters, undefined); assert.deepEqual(k.warnings, []);
  // a subject whose rows name two clusters, a ragged cluster column: TypeError
  assert.throws(() => dt.fit({ ...L, cluster: L.cluster.map((v, r) => (r === 1 ? 'other' : v)) }), TypeError);
  assert.throws(() => dt.fit({ time, event, cluster: cage.slice(1) }), TypeError);
});
