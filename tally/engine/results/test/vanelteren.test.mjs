// van Elteren weighted probability of superiority: interval (tables.mjs vanElterenInterval, used by vanelteren3).
// MIT, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, vanElterenInterval, VE_METHODS } from '../tables.mjs';
import { superiorityInterval } from '../superiority.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';

const dist = await loadDist(), T = await load();
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const PY = JSON.parse(readFileSync(new URL('./refs-vanelteren-py.json', import.meta.url)));
const asStrata = s => s.map(([y, x], i) => ({ key: `s${i}`, groups: [{ name: 'control', values: x }, { name: 'treated', values: y }] }));

for (const [id, c] of Object.entries(PY.cases)) test(`van Elteren interval, ${id}: as the SciPy reference`, () => {
  const r = vanElterenInterval(c.strata.map(([y, x]) => ({ y, x })), { level: c.level ?? 0.95 }, dist), e = c.expect;
  near(r.estimate, e.estimate, 1e-8, 'estimate'); near(r.ci[0], e.ci[0], 1e-8, 'lower'); near(r.ci[1], e.ci[1], 1e-8, 'upper');
  near(r.se, e.se, 1e-8, 'se'); near(r.kappa, e.kappa, 1e-8, 'kappa');
  if (e.df === null) assert.equal(r.df, undefined); else near(r.df, e.df, 1e-8 * e.df, 'df');
});

test('one stratum: the same interval as superiority.mjs newcombe_5_bm', () => {
  for (const id of ['k1_single', 'k2_continuous']) for (const [y, x] of PY.cases[id].strata) {
    const a = vanElterenInterval([{ y, x }], {}, dist), b = superiorityInterval(y, x, {}, dist);
    near(a.ci[0], b.ci[0], 1e-12, 'lower'); near(a.ci[1], b.ci[1], 1e-12, 'upper'); near(a.kappa, b.kappa, 1e-12, 'kappa');
  }
});

test('vanelteren3, two groups: effect carries the interval (was ci: null) and the estimate is unchanged', () => {
  for (const c of Object.values(PY.cases)) {
    if (c.level) continue;
    const r = T.vanelteren3(asStrata(c.strata)), e = c.expect;
    assert.equal(r.ok, true);
    near(r.effect.estimate, e.estimate, 1e-12, 'estimate'); assert.ok(Array.isArray(r.effect.ci), 'interval present');
    near(r.effect.ci[0], e.ci[0], 1e-8, 'lower'); near(r.effect.ci[1], e.ci[1], 1e-8, 'upper');
    assert.equal(r.effect.level, 0.95); assert.equal(r.effect.interval.method, 'strat_n5_bm');
    assert.ok(r.effect.ci[0] <= r.effect.estimate && r.effect.estimate <= r.effect.ci[1]);
  }
});

test('every stratum separated: estimate exactly 1 (no rounding past 1) and a lower limit below 1', () => {
  const r = vanElterenInterval([{ y: [5, 6, 7], x: [1, 2] }, { y: [9, 9], x: [1, 3, 4] }, { y: [3.3, 4.1], x: [0.7, 1.1, 2.9] }], {}, dist);
  assert.equal(r.estimate, 1); assert.equal(r.ci[1], 1); assert.ok(r.ci[0] > 0.5 && r.ci[0] < 1);
});

test('a stratum with an empty group carries weight 0; three groups give no single effect', () => {
  const a = vanElterenInterval([{ y: [1, 3, 5], x: [2, 2, 4] }, { y: [7], x: [] }], {}, dist), b = vanElterenInterval([{ y: [1, 3, 5], x: [2, 2, 4] }], {}, dist);
  assert.deepEqual(a.ci, b.ci);
  const r = T.vanelteren3([{ key: 'a', groups: [{ name: 'g1', values: [1, 2, 3] }, { name: 'g2', values: [2, 3, 4] }, { name: 'g3', values: [3, 4, 5] }] },
    { key: 'b', groups: [{ name: 'g1', values: [1, 1, 2] }, { name: 'g2', values: [2, 2, 3] }, { name: 'g3', values: [4, 3, 5] }] }]);
  assert.equal(r.effect, null);
});

// Stored seeded grid (test/sim-vanelteren.json, node test/sim_vanelteren.mjs 4000): 32 scenarios x 13 stratum layouts
// (2 to 12 strata, uneven sizes, groups of 1, ties). The default covers within Monte Carlo error of 0.95 (0.943) or above in
// every cell except 3 named corner cells (every stratum 1 against 3, the single unit from the more variable group), held at 0.90.
test('stored coverage grid: strat_n5_bm at least 0.943 outside the named corner, mean between 0.95 and 0.99', () => {
  const g = JSON.parse(readFileSync(new URL('./sim-vanelteren.json', import.meta.url)));
  assert.equal(g.seed, 20261119); assert.equal(g.reps, 4000);
  const ci = Object.fromEntries(g.columns.map((c, i) => [c, i])), rows = g.rows.filter(r => r[ci.method] === 'strat_n5_bm');
  assert.equal(rows.length, 416);
  const CORNER = new Set(['normal_y_sd_3_0.85 K12_1v3', 'normal_y_sd_5_0.85 K12_1v3', 'normal_y_sd_5_0.99 K12_1v3']);
  const corner = r => CORNER.has(`${r[ci.scenario]} ${r[ci.layout]}`);
  assert.equal(rows.filter(corner).length, CORNER.size);
  for (const r of rows) {
    assert.ok(Number.isFinite(r[ci.theta]), `${r[ci.scenario]} ${r[ci.layout]}: true theta`);
    assert.ok(r[ci.coverage] >= (corner(r) ? 0.9 : 0.943), `${r[ci.scenario]} ${r[ci.layout]} ${r[ci.coverage]}`);
    assert.equal(r[ci.noInterval], 0);
  }
  const mean = rows.reduce((s, r) => s + r[ci.coverage], 0) / rows.length;
  assert.ok(mean >= 0.95 && mean <= 0.99, `mean ${mean}`);
  assert.deepEqual(Object.keys(g.summary), VE_METHODS);
});
