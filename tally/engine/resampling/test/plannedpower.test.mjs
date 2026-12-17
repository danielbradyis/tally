// Planned-analysis power runner on real engine analyses (lm, ranks), against exact noncentral-t power.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { mannWhitney } from '../../ranks/index.mjs';
import { createPlannedPower, pickPath } from '../plannedpower.mjs';

const dist = await loadDist(), B = await load();
const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url)));
const lm = createLm({ la, dist }), pp = createPlannedPower({ dist });
const tPower = (n, d, a) => { const df = 2 * n - 2, c = dist.tInv(1 - a / 2, df), nc = d * Math.sqrt(n / 2); return B.nct_sf(c, df, nc) + B.nct_cdf(-c, df, nc); };
const twoGroups = d => (n, rng, t) => ({ y: [...t.normals(n), ...t.normals(n, d)], g: [...Array(n).fill('a'), ...Array(n).fill('b')] });
const lmGroup = data => lm.fit({ response: 'y', terms: ['g'] }, data);

test('lm two-group power over a grid of n within 4 Monte Carlo SE of the noncentral t', () => {
  const r = pp.run({ generate: twoGroups(0.6), analyse: lmGroup, pick: f => f.pValues[1], ns: [10, 25, 45], sims: 2000, seed: 4 });
  for (const row of r.rows) {
    const e = tPower(row.n, 0.6, 0.05);
    assert.ok(Math.abs(row.power - e) <= 4 * Math.sqrt(e * (1 - e) / row.sims), `n${row.n}: ${row.power} vs ${e}`);
    assert.equal(row.failed, 0);
    assert.ok(row.interval.lower <= row.power && row.power <= row.interval.upper);
  }
  // path pick gives the same decisions; same seed, same result
  const s = pp.run({ generate: twoGroups(0.6), analyse: lmGroup, pick: 'pValues.1', ns: [10, 25, 45], sims: 2000, seed: 4 });
  assert.deepEqual(s.rows.map(x => x.rejections), r.rows.map(x => x.rejections));
  const fr = r.firstReaching(0.8);
  assert.equal(fr.n, 45); assert.equal(typeof fr.clear, 'boolean');
  // deliberate errors are caught: wrong alpha (0.1), wrong effect (0.4)
  const row = r.rows[1];
  for (const e of [tPower(25, 0.6, 0.1), tPower(25, 0.4, 0.05)]) assert.ok(Math.abs(row.power - e) > 4 * Math.sqrt(e * (1 - e) / row.sims));
});

test('size at the null within 4 Monte Carlo SE of alpha (lm and Mann-Whitney)', () => {
  const r = pp.run({ generate: twoGroups(0), analyse: lmGroup, pick: f => f.pValues[1], ns: [12], sims: 3000, seed: 8 });
  assert.ok(Math.abs(r.rows[0].power - 0.05) <= 4 * Math.sqrt(0.05 * 0.95 / 3000));
  const mw = pp.run({ generate: (n, rng, t) => ({ x: t.normals(n), y: t.normals(n) }), analyse: d => mannWhitney(d.x, d.y), ns: [15], sims: 2000, seed: 9 });
  assert.equal(mw.rows[0].failed, 0);
  assert.ok(mw.rows[0].power <= 0.05 + 4 * Math.sqrt(0.05 * 0.95 / 2000)); // exact test: at most alpha
});

test('failed analyses: counted by code, not rejections, warned when many', () => {
  const r = pp.run({
    generate: (n, rng, t) => ({ x: t.normals(n), y: n > 3 ? t.normals(n) : [] }),
    analyse: d => mannWhitney(d.x, d.y), ns: [3, 8], sims: 300, seed: 1,
  });
  assert.equal(r.rows[0].failed, 300); assert.equal(r.rows[0].reasons.empty_group, 300);
  assert.equal(r.rows[0].power, 0); assert.equal(r.rows[0].warning, 'many-failed-analyses');
  assert.equal(r.rows[1].failed, 0); assert.equal(r.rows[1].warning, null);
  const q = pp.run({ generate: () => 1, analyse: () => ({ reason: 'no-variance' }), ns: [5], sims: 20 });
  assert.equal(q.rows[0].reasons['no-variance'], 20);
  const z = pp.run({ generate: () => 1, analyse: () => ({ p: 2 }), ns: [5], sims: 20 });
  assert.equal(z.rows[0].reasons['no-p-value'], 20);
  const pe = pp.run({ generate: () => 1, analyse: () => ({}), pick: () => { throw new Error('x'); }, ns: [5], sims: 10 });
  assert.equal(pe.rows[0].reasons['pick-error'], 10); assert.equal(pe.rows[0].failed, 10);
  const bo = pp.run({ generate: () => 1, analyse: () => ({}), pick: () => true, ns: [9, 4, 9], sims: 10 });
  assert.deepEqual(bo.rows.map(x => x.n), [4, 9]); assert.equal(bo.rows[0].power, 1); assert.equal(bo.firstReaching(0.5).n, 4);
  assert.equal(pickPath({ a: [{ p: 0.3 }] }, 'a.0.p'), 0.3);
  assert.throws(() => pp.run({ generate: () => 1, analyse: () => 0.1 }), /ns/);
  assert.throws(() => pp.run({ generate: () => 1, analyse: () => 0.1, ns: [0] }), /whole/);
});
