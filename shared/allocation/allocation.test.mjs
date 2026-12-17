// Tests for shared/allocation/allocation.js. Run from the repo root: node --test shared/allocation/allocation.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const A = require('./allocation.js');
const G = require('../layout-grid/layout-grid.js');

const ids = n => Array.from({ length: n }, (_, i) => 'U' + String(i + 1).padStart(2, '0'));
const counts = (list, key = 'group') => list.reduce((m, x) => ((m[x[key]] = (m[x[key]] || 0) + 1), m), {});
const spread = o => { const v = Object.values(o); return Math.max(...v) - Math.min(...v); };
const run = o => { const r = A.allocate(Object.assign({ seed: 12345, date: '2026-12-10' }, o)); assert.ok(r.ok, JSON.stringify(r)); return r; };

test('the same seed gives the same list; another seed gives another', () => {
  const o = { method: 'blocked', groups: ['A', 'B', 'C'], units: ids(30) };
  assert.deepEqual(run(o).allocation.list, run(o).allocation.list);
  assert.notDeepEqual(run(o).allocation.list, run(Object.assign({}, o, { seed: 99 })).allocation.list);
});

test('the seed record: method, prng name and version, seed, date, constrained', () => {
  const a = run({ method: 'simple', groups: ['A', 'B'], units: ids(10) }).allocation;
  assert.equal(a.prng, 'mulberry32'); assert.equal(a.prngVersion, 1);
  assert.equal(a.seed, 12345); assert.equal(a.date, '2026-12-10'); assert.equal(a.method, 'simple');
  assert.equal(a.constrained, false); assert.equal(a.unitLevel, 'subjects');
  const s = A.newSeed(), t = A.newSeed();
  assert.ok(Number.isInteger(s) && s > 0 && s <= 0xffffffff);
  assert.notEqual(s, t);
});

test('no unit lost or repeated, every method', () => {
  const U = ids(24);
  for (const o of [{ method: 'simple', groups: ['A', 'B', 'C'] }, { method: 'blocked', groups: ['A', 'B', 'C'] },
    { method: 'blocked', groups: ['A', 'B', 'C'], varyBlocks: true }, { method: 'blocked', groups: ['A', 'B'], ratio: [2, 1] }]) {
    const l = run(Object.assign({ units: U }, o)).allocation.list;
    assert.deepEqual(l.map(x => x.id).sort(), U.slice().sort(), o.method);
  }
});

test('simple allocation gives exactly equal groups when n divides', () => {
  const c = counts(run({ method: 'simple', groups: ['A', 'B', 'C'], units: ids(30) }).allocation.list);
  assert.deepEqual(c, { A: 10, B: 10, C: 10 });
});

test('blocked: every complete block holds each group equally; block size must be a multiple of the groups', () => {
  const r = run({ method: 'blocked', groups: ['A', 'B', 'C'], units: ids(18), blockSize: 6 });
  const l = r.allocation.list;
  for (let i = 0; i < 18; i += 6) assert.deepEqual(counts(l.slice(i, i + 6)), { A: 2, B: 2, C: 2 });
  const bad = A.allocate({ method: 'blocked', groups: ['A', 'B', 'C'], units: ids(18), blockSize: 4, seed: 1 });
  assert.equal(bad.ok, false); assert.equal(bad.reason, 'block-size');
});

test('blocked with varying block sizes: groups within one block of equal, never more than a block apart', () => {
  const l = run({ method: 'blocked', groups: ['A', 'B'], units: ids(40), varyBlocks: true }).allocation.list;
  assert.equal(run({ method: 'blocked', groups: ['A', 'B'], units: ids(40), varyBlocks: true }).allocation.method, 'blocked_varying');
  assert.ok(spread(counts(l)) <= 2);
  const c = { A: 0, B: 0 };
  l.forEach(x => { c[x.group]++; assert.ok(Math.abs(c.A - c.B) <= 3); });
});

test('unequal ratio 2:1 is kept', () => {
  const l = run({ method: 'blocked', groups: ['A', 'B'], ratio: [2, 1], units: ids(30) }).allocation.list;
  assert.deepEqual(counts(l), { A: 20, B: 10 });
});

test('stratified: balanced inside every stratum; warns when strata are too thin', () => {
  const units = ids(24).map((id, i) => ({ id, stratum: i % 2 ? 'female' : 'male' }));
  const r = run({ method: 'stratified', groups: ['A', 'B'], units });
  for (const s of ['male', 'female']) {
    const members = r.allocation.list.filter(x => units.find(u => u.id === x.id).stratum === s);
    assert.deepEqual(counts(members), { A: 6, B: 6 });
  }
  assert.equal(r.warnings.length, 0);
  const thin = run({ method: 'stratified', groups: ['A', 'B'], units: ids(8).map((id, i) => ({ id, stratum: 's' + (i % 4) })) });
  assert.ok(thin.warnings.some(w => w.id === 'strata-thin'));
});

test('holders are allocated whole and never split', () => {
  const units = [];
  for (let h = 1; h <= 8; h++) for (let k = 1; k <= 3; k++) units.push({ id: `H${h}-${k}`, holder: 'H' + h });
  const a = run({ method: 'blocked', groups: ['A', 'B'], units }).allocation;
  assert.equal(a.unitLevel, 'holders'); assert.equal(a.list.length, 8);
  assert.deepEqual(counts(a.list), { A: 4, B: 4 });
  const seen = new Set();
  for (const h of a.list) { assert.equal(h.units.length, 3); for (const u of h.units) { assert.ok(!seen.has(u)); seen.add(u); assert.ok(u.startsWith(h.id + '-')); } }
  assert.equal(seen.size, 24);
});

test('places: balanced in every place, capacity respected', () => {
  const places = [1, 2, 3].map(i => ({ id: 'P' + i, label: 'Rack ' + i, capacity: 12 }));
  const a = run({ method: 'blocked', groups: ['A', 'B'], units: ids(30), places }).allocation;
  assert.equal(a.constrained, true);
  assert.deepEqual(a.blocks, ['place']);
  const byPlace = {};
  a.list.forEach(x => { (byPlace[x.place] = byPlace[x.place] || []).push(x); });
  assert.equal(Object.keys(byPlace).length, 3);
  for (const l of Object.values(byPlace)) { assert.equal(l.length, 10); assert.equal(spread(counts(l)), 0); }
  assert.deepEqual(counts(a.list), { A: 15, B: 15 });
});

test('places: refuses plainly when a place cannot hold every group, and offers the nearest layout', () => {
  const four = [1, 2, 3, 4].map(i => ({ id: 'P' + i, capacity: 3 }));
  const r = A.allocate({ method: 'blocked', groups: ['A', 'B', 'C', 'D'], units: ids(12), places: four, seed: 5 });
  assert.equal(r.ok, false); assert.equal(r.reason, 'groups-exceed-places');
  assert.ok(r.nearest && r.nearest.places >= 1);
  const five = [1, 2, 3, 4, 5].map(i => ({ id: 'P' + i, capacity: 12 }));
  const few = A.allocate({ method: 'blocked', groups: ['A', 'B', 'C'], units: ids(12), places: five, seed: 5 });
  assert.equal(few.ok, false); assert.equal(few.reason, 'groups-exceed-places'); assert.equal(few.nearest.places, 4);
  const over = A.allocate({ method: 'simple', groups: ['A', 'B'], units: ids(30), places: [{ id: 'P1', capacity: 5 }], seed: 5 });
  assert.equal(over.ok, false); assert.equal(over.reason, 'too-many-units');
});

test('randomised complete blocks: each block holds every group once', () => {
  const units = [];
  for (let b = 1; b <= 6; b++) for (let k = 0; k < 3; k++) units.push({ id: `B${b}-${k}`, block: 'run' + b });
  const l = run({ method: 'rcbd', groups: ['A', 'B', 'C'], units }).allocation.list;
  for (let b = 1; b <= 6; b++) assert.deepEqual(counts(l.filter(x => x.id.startsWith('B' + b + '-'))), { A: 1, B: 1, C: 1 });
  assert.equal(A.allocate({ method: 'rcbd', groups: ['A', 'B', 'C'], units: units.slice(0, -1), seed: 1 }).reason, 'block-incomplete');
});

test('Latin square: every treatment once in every row and every column; needs k squared units', () => {
  const k = 4, a = run({ method: 'latin_square', groups: ['A', 'B', 'C', 'D'], units: ids(k * k) }).allocation;
  const grid = Array.from({ length: k }, () => Array(k).fill(''));
  a.list.forEach(x => { grid[x.row][x.col] = x.group; });
  for (let i = 0; i < k; i++) { assert.equal(new Set(grid[i]).size, k); assert.equal(new Set(grid.map(r => r[i])).size, k); }
  assert.equal(A.allocate({ method: 'latin_square', groups: ['A', 'B', 'C'], units: ids(8), seed: 1 }).reason, 'latin-size');
});

test('factorial: every cell is a group, balanced, factors recorded', () => {
  const a = run({ method: 'factorial', factors: [{ name: 'Drug', levels: ['no', 'yes'] }, { name: 'Diet', levels: ['std', 'high'] }], units: ids(24) }).allocation;
  assert.equal(a.groups.length, 4);
  assert.deepEqual(Object.values(counts(a.list)), [6, 6, 6, 6]);
  assert.ok(a.groups.every(g => /Drug/.test(g) && /Diet/.test(g)));
});

test('crossover: sequences balanced for period (Williams), equal per sequence', () => {
  for (const [tx, perSeq] of [[['A', 'B'], 5], [['A', 'B', 'C'], 4], [['A', 'B', 'C', 'D'], 3]]) {
    const nSeq = tx.length % 2 ? 2 * tx.length : tx.length;
    const a = run({ method: 'crossover', treatments: tx, units: ids(perSeq * nSeq) }).allocation;
    const perPeriod = tx.map(() => ({}));
    assert.equal(a.groups.length, nSeq);
    assert.equal(new Set(Object.values(counts(a.list))).size, 1, 'equal per sequence');
    a.list.forEach(x => { assert.equal(x.periods.length, tx.length); x.periods.forEach((t, p) => { perPeriod[p][t] = (perPeriod[p][t] || 0) + 1; }); });
    perPeriod.forEach(c => { assert.equal(Object.keys(c).length, tx.length); assert.equal(spread(c), 0); });
  }
});

test('layout: units are placed on the shelves, shelves balanced, every position used once, same seed same picture', () => {
  const lay = G.preset('shelf', { layers: 3, rows: 3, cols: 4 });
  const o = { method: 'blocked', groups: ['A', 'B'], units: ids(24), layout: lay };
  const r = run(o), r2 = run(o);
  assert.deepEqual(r.allocation.list, r2.allocation.list);
  assert.deepEqual(r.layout, r2.layout);
  assert.equal(new Set(r.allocation.list.map(x => x.place + '|' + x.position)).size, 24);
  const st = G.createState(r.layout);
  const rep = G.analyse(st);
  assert.equal(rep.totalAssigned, 24); assert.equal(rep.allGroupsEveryLayer, true);
  for (const c of rep.countsByLayer) assert.deepEqual(c, { A: 4, B: 4 });
  assert.ok(G.toSvg(st).includes('<svg'));
});

test('measuring order: a permutation, reproducible; balanced puts every group in each round', () => {
  const a = run({ method: 'blocked', groups: ['A', 'B', 'C'], units: ids(18) }).allocation;
  const m = A.measureOrder({ list: a.list, method: 'balanced', seed: 7 });
  assert.deepEqual(m.list.map(x => x.id).sort(), ids(18));
  assert.deepEqual(m.list.map(x => x.order), Array.from({ length: 18 }, (_, i) => i + 1));
  assert.deepEqual(m, A.measureOrder({ list: a.list, method: 'balanced', seed: 7 }));
  const g = id => a.list.find(x => x.id === id).group;
  for (let i = 0; i < 18; i += 3) assert.equal(new Set(m.list.slice(i, i + 3).map(x => g(x.id))).size, 3);
  const r = A.measureOrder({ list: a.list, method: 'random', seed: 7 });
  assert.deepEqual(r.list.map(x => x.id).sort(), ids(18));
});

test('codes: one per unit, unique, no I, O or L, two letters (three above 200 units), no hint at the group, key apart', () => {
  const a = run({ method: 'blocked', groups: ['Control', 'Drug'], units: ids(40) }).allocation;
  const c = A.makeCodes({ list: a.list, seed: 3 });
  const codes = Object.values(c.codes);
  assert.equal(codes.length, 40); assert.equal(new Set(codes).size, 40);
  assert.ok(codes.every(x => /^[A-HJKMN-NP-Z]{2}$/.test(x) && !/[ILO]/.test(x)));
  assert.deepEqual(c.codes, A.makeCodes({ list: a.list, seed: 3 }).codes);
  const big = A.makeCodes({ list: run({ method: 'simple', groups: ['A', 'B'], units: ids(260) }).allocation.list, seed: 3 });
  assert.ok(Object.values(big.codes).every(x => x.length === 3)); assert.equal(new Set(Object.values(big.codes)).size, 260);
  const sheet = A.codeSheetCsv(c, a.list), key = A.keyCsv(c, a.list);
  assert.ok(!/Control|Drug/.test(sheet), 'the printable sheet never names a group');
  assert.ok(/Control/.test(key));
  const prep = A.makeCodes({ list: a.list, seed: 3, groupCodeForPreparations: true });
  assert.equal(Object.keys(prep.groupCodes).length, 2); assert.equal(prep.groupCodeForPreparations, true);
});

test('csv: quoted and safe against spreadsheet formulas', () => {
  assert.equal(A.csv([['a,b', 'c"d', '=1+1', 'x']]), '"a,b","c""d",\'=1+1,x\r\n');
});

test('fingerprint: same content same hash; changes when a unit moves', async () => {
  const a = run({ method: 'simple', groups: ['A', 'B'], units: ids(10) }).allocation;
  const f1 = await A.fingerprintOf({ allocation: a }), f2 = await A.fingerprintOf({ allocation: JSON.parse(JSON.stringify(a)) });
  assert.match(f1, /^[0-9a-f]{64}$/); assert.equal(f1, f2);
  const b = JSON.parse(JSON.stringify(a)); b.list[0].group = b.list[0].group === 'A' ? 'B' : 'A';
  assert.notEqual(f1, await A.fingerprintOf({ allocation: b }));
});

test('codes for holders: the holder and each unit in it get their own, all different', () => {
  const units = [];
  for (let h = 1; h <= 4; h++) for (let k = 1; k <= 2; k++) units.push({ id: `H${h}-${k}`, holder: 'H' + h });
  const a = run({ method: 'blocked', groups: ['A', 'B'], units }).allocation;
  const c = A.makeCodes({ list: a.list, seed: 3 });
  assert.equal(Object.keys(c.codes).length, 12); assert.equal(new Set(Object.values(c.codes)).size, 12);
  assert.ok(a.list.every(h => c.codes[h.id] && h.units.every(u => c.codes[u])));
});
