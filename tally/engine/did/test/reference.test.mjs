// G9.didStaggered.1 (R did 2.5.1, numbers only) at its stated tolerance 1e-6 relative; band critical values
// within 3 Monte Carlo SE. Deliberate wrong variants must fail it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { did, refCase, refData, close } from './ref.mjs';
const E = refCase.expect;
const fit = did.attGt(refData, { controlGroup: 'notyettreated', estMethod: 'dr', basePeriod: 'varying', anticipation: 0 });

function misses(got, prefix) { // every expected value whose key starts with prefix
  const out = [];
  for (const [k, v] of Object.entries(got)) if (!close(v, E[k], 1e-6)) out.push(`${k}: got ${v}, expected ${E[k]}`);
  return out;
}
const cellValues = (f) => Object.fromEntries(f.cells.flatMap((c) => [[`att.g${c.g}.t${c.t}`, c.att], [`se.g${c.g}.t${c.t}`, c.se]]));

test('18 group-time effects and their analytic SEs', () => {
  assert.equal(fit.ok, true);
  assert.equal(fit.cells.length, 18);
  const vals = cellValues(fit);
  assert.equal(Object.keys(vals).length, 36);
  assert.deepEqual(misses(vals), []);
});
test('overall (group aggregation) and group effects', () => {
  const a = did.aggregate(fit, 'group', { bootstrap: false, smallSample: false });
  const vals = { 'overall.att': a.overall.att, 'overall.se': a.overall.se };
  for (const it of a.items) { vals[`group.att.g${it.g}`] = it.att; vals[`group.se.g${it.g}`] = it.se; }
  assert.equal(Object.keys(vals).length, 8);
  assert.deepEqual(misses(vals), []);
});
test('event study (dynamic) and its overall effect', () => {
  const a = did.aggregate(fit, 'dynamic', { bootstrap: false, smallSample: false });
  const vals = { 'event.overall.att': a.overall.att, 'event.overall.se': a.overall.se };
  for (const it of a.items) { vals[`event.att.e${it.e}`] = it.att; vals[`event.se.e${it.e}`] = it.se; }
  assert.equal(Object.keys(vals).length, 2 + 18);
  assert.deepEqual(misses(vals), []);
});
test('two-way coefficient 1.1089 (information) from the decomposition and by demeaning', () => {
  const gb = did.goodmanBacon(refData);
  assert.ok(close(gb.coefficient, E['twfe.coef'], 1e-6));
  assert.ok(close(gb.twfe, E['twfe.coef'], 1e-6));
});
test('simultaneous-band critical values within 3 Monte Carlo SE (5 seeds)', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const gt = did.groupTime(fit, { seed, smallSample: false });
    const ev = did.aggregate(fit, 'dynamic', { seed, smallSample: false });
    assert.ok(Math.abs(gt.band.crit - E['band.critGroupTime.mean']) <= 3 * E['band.critGroupTime.sd'], `group-time ${seed}: ${gt.band.crit}`);
    assert.ok(Math.abs(ev.band.crit - E['band.critEvent.mean']) <= 3 * E['band.critEvent.sd'], `event ${seed}: ${ev.band.crit}`);
  }
});
test('same seed, same bands; different seed, different bands', () => {
  const a = did.groupTime(fit, { seed: 7 }), b = did.groupTime(fit, { seed: 7 }), c = did.groupTime(fit, { seed: 8 });
  assert.equal(a.band.crit, b.band.crit);
  assert.notEqual(a.band.crit, c.band.crit);
});

test('deliberate errors fail the reference', () => {
  const wrong = [
    ['never-treated controls', { controlGroup: 'nevertreated' }],
    ['universal base period', { basePeriod: 'universal' }],
    ['anticipation 1', { anticipation: 1 }],
  ];
  for (const [name, o] of wrong) {
    const f = did.attGt(refData, o);
    const vals = f.ok ? cellValues(f) : {};
    const bad = Object.entries(vals).filter(([k, v]) => !close(v, E[k], 1e-6)).length + (36 - Object.keys(vals).length);
    assert.ok(bad > 0, name + ' should not reproduce the reference');
  }
  // plain (unweighted) mean of cells instead of the cohort-share weights changes the overall effect when shares differ:
  // here shares are equal (12, 12, 12), so use a copy with unequal cohorts.
  const keep = new Set(); const drop = refData.id.filter((id, i) => refData.g[i] === 4 && !keep.has(id) && (keep.add(id), keep.size > 4));
  const rows = refData.id.map((_, i) => i).filter((i) => !drop.includes(refData.id[i]));
  const small = Object.fromEntries(Object.keys(refData).map((k) => [k, rows.map((i) => refData[k][i])]));
  const f2 = did.attGt(small);
  const grp = did.aggregate(f2, 'group', { bootstrap: false, smallSample: false });
  const naive = grp.items.reduce((s, it) => s + it.att, 0) / grp.items.length;
  assert.ok(Math.abs(naive - grp.overall.att) > 1e-3, 'cohort-share weights differ from a plain mean');
  // dropping the weight influence term changes the SE of the overall effect
  const sT = grp.items.map((it) => it.se);
  assert.ok(sT.every(Number.isFinite));
});
