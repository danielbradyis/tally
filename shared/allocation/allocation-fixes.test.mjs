// Tests for the checkpoint A review of the allocation (REVIEW-A.md R4 to R7, R9, S1): written to fail on the code before the fix.
// Run: node --test shared/allocation/allocation-fixes.test.mjs   MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const A = createRequire(import.meta.url)('./allocation.js');
const cnt = (l, k) => l.reduce((m, x) => (m[x[k]] = (m[x[k]] || 0) + 1, m), {});
const places = (n, cap) => Array.from({ length: n }, (_, i) => ({ id: 'P' + (i + 1), capacity: cap }));
const everyPlaceHasBoth = list => { const by = {}; list.forEach(x => { (by[x.place] = by[x.place] || new Set()).add(x.group); }); return Object.values(by).every(q => q.size === 2); };

test('R4: with varying blocks, no place is left without a group (500 seeds)', () => {
  let miss = 0;
  for (let s = 1; s <= 500; s++) {
    if (!everyPlaceHasBoth(A.allocate({ method: 'blocked', groups: ['A', 'B'], n: 9, varyBlocks: true, places: places(3, 9), seed: s }).allocation.list)) miss++;
    if (!everyPlaceHasBoth(A.allocate({ method: 'blocked', groups: ['A', 'B'], n: 6, varyBlocks: true, places: places(3, 6), seed: s }).allocation.list)) miss++;
  }
  assert.equal(miss, 0);
});

test('R4: a block size larger than the groups never leaves a place or a complete block short (500 seeds)', () => {
  let miss = 0, bad = 0;
  for (let s = 1; s <= 500; s++) {
    if (!everyPlaceHasBoth(A.allocate({ method: 'blocked', groups: ['A', 'B'], n: 6, blockSize: 4, places: places(3, 9), seed: s }).allocation.list)) miss++;
  }
  for (let s = 1; s <= 200; s++) {
    const r = A.allocate({ method: 'rcbd', groups: ['A', 'B'], blockSize: 4, units: Array.from({ length: 8 }, (_, i) => ({ id: 'u' + i, block: 'b' + (i >> 1) })), seed: s });
    const by = {}; r.allocation.list.forEach((x, i) => { (by['b' + (i >> 1)] = by['b' + (i >> 1)] || new Set()).add(x.group); });
    if (Object.values(by).some(q => q.size < 2)) bad++;
  }
  assert.equal(miss, 0); assert.equal(bad, 0);
});

test('R5: leftovers are pooled: overall group sizes within 1 (n 30, ten places of 3, 500 seeds)', () => {
  let worst = 0;
  for (let s = 1; s <= 500; s++) {
    const c = cnt(A.allocate({ method: 'blocked', groups: ['A', 'B'], n: 30, places: places(10, 3), seed: s }).allocation.list, 'group');
    worst = Math.max(worst, Math.abs(c.A - c.B));
  }
  assert.ok(worst <= 1, 'worst difference ' + worst);
});

test('R6: the method that ran is recorded; stratified with places balances every stratum; rcbd with places is refused', () => {
  const simple = A.allocate({ method: 'simple', groups: ['A', 'B'], n: 8, places: places(2, 4), seed: 5 }).allocation;
  assert.equal(simple.method, 'blocked_within_place');
  let worst = 0;
  for (let s = 1; s <= 500; s++) {
    const r = A.allocate({ method: 'stratified', groups: ['A', 'B'], units: Array.from({ length: 8 }, (_, i) => ({ id: 'u' + i, stratum: i < 4 ? 'M' : 'F' })), places: places(2, 8), seed: s });
    assert.equal(r.allocation.method, 'stratified_within_place');
    const inM = r.allocation.list.filter((x, i) => i < 4 && x.group === 'A').length;
    worst = Math.max(worst, Math.abs(inM - 2));
  }
  assert.equal(worst, 0);
  assert.equal(A.allocate({ method: 'rcbd', groups: ['A', 'B'], units: Array.from({ length: 4 }, (_, i) => ({ id: 'u' + i, block: 'b' + (i >> 1) })), places: places(2, 4), seed: 1 }).reason, 'rcbd-places');
});

test('R7: many strata for the size of the study warn (Kernan 1999); the thin check stays', () => {
  const r = A.allocate({ method: 'stratified', groups: ['A', 'B', 'C'], units: Array.from({ length: 24 }, (_, i) => ({ id: 'u' + i, stratum: 's' + (i % 4) })), seed: 2 });
  assert.ok(r.warnings.some(w => w.id === 'strata-many'));
  const thin = A.allocate({ method: 'stratified', groups: ['A', 'B'], units: Array.from({ length: 8 }, (_, i) => ({ id: 'u' + i, stratum: 's' + (i % 4) })), seed: 2 });
  assert.ok(thin.warnings.some(w => w.id === 'strata-thin'));
  const fine = A.allocate({ method: 'stratified', groups: ['A', 'B'], units: Array.from({ length: 80 }, (_, i) => ({ id: 'u' + i, stratum: 's' + (i % 2) })), seed: 2 });
  assert.deepEqual(fine.warnings, []);
});

test('R9: Latin squares are valid and are not only the cyclic square', () => {
  const seen = new Set();
  for (let s = 1; s <= 60; s++) {
    const l = A.allocate({ method: 'latin_square', groups: ['A', 'B', 'C', 'D', 'E'], n: 25, seed: s }).allocation.list;
    for (let r = 0; r < 5; r++) { assert.equal(new Set(l.filter(x => x.row === r).map(x => x.group)).size, 5); assert.equal(new Set(l.filter(x => x.col === r).map(x => x.group)).size, 5); }
    const rows = Array.from({ length: 5 }, (_, r) => l.filter(x => x.row === r).map(x => x.group).join(''));
    seen.add(rows.every(q => (rows[0] + rows[0]).includes(q)) ? 'cyclic' : 'other');
  }
  assert.ok(seen.has('other'), 'some squares are not cyclic');
});

test('S1: blind() holds no group and no seed; the key holds both and a 128-bit salt; the fingerprint covers all of it', async () => {
  const al = A.allocate({ method: 'blocked', groups: ['Control', 'Drug'], n: 8, places: places(2, 4), seed: 777 }).allocation;
  const cd = A.makeCodes({ list: al.list, seed: 3, groupCodeForPreparations: true });
  const blind = A.blind(al, cd, null);
  assert.ok(!('seed' in blind) && !blind.list.some(x => 'group' in x));
  assert.ok(!/"seed"|"group":/.test(JSON.stringify(blind)));
  assert.ok(!('groupCodes' in blind));
  const key = A.makeKey(al, cd);
  assert.match(key.salt, /^[0-9a-f]{32}$/); assert.equal(key.seed, 777);
  assert.equal(key.rows.length, 8);
  assert.notEqual(A.makeKey(al, cd).salt, key.salt, 'a new salt each time');
  const fp = await A.keyFingerprint(key);
  assert.ok(await A.keyMatches(A.parseKey(A.keyText(key)), fp));
  const moved = JSON.parse(A.keyText(key)); moved.rows[0].group = moved.rows[0].group === 'Drug' ? 'Control' : 'Drug';
  assert.ok(!(await A.keyMatches(moved, fp)), 'one changed group fails');
  const reseeded = JSON.parse(A.keyText(key)); reseeded.salt = '0'.repeat(32);
  assert.ok(!(await A.keyMatches(reseeded, fp)), 'the salt is covered');
  assert.equal(A.parseKey('{"kind":"other"}'), null); assert.equal(A.parseKey('not json'), null);
});

test('L1c: rcbd marks each unit with its block; stratum kept through blind; factor levels alone name a cell', () => {
  for (const s of [1, 7, 99]) {
    const units = Array.from({ length: 12 }, (_, i) => ({ id: 'u' + i, block: 'Run ' + (1 + Math.floor(i / 4)) }));
    const r = A.allocate({ method: 'rcbd', groups: ['A', 'B'], units, seed: s });
    assert.ok(r.ok);
    assert.deepEqual(r.allocation.list.map(x => x.place), units.map(u => u.block));
    for (const b of ['Run 1', 'Run 2', 'Run 3']) assert.deepEqual(r.allocation.list.filter(x => x.place === b).map(x => x.group).sort(), ['A', 'A', 'B', 'B']);
    assert.deepEqual(A.allocate({ method: 'rcbd', groups: ['A', 'B'], units, seed: s }).allocation.list, r.allocation.list);
  }
  const st = A.allocate({ method: 'stratified', groups: ['A', 'B'], units: Array.from({ length: 8 }, (_, i) => ({ id: 'u' + i, stratum: i < 4 ? 'female' : 'male' })), seed: 3 });
  assert.equal(st.allocation.list.filter(x => x.stratum === 'female').length, 4);
  const bl = A.blind(st.allocation, A.makeCodes({ list: st.allocation.list, seed: 4 }), null, {});
  assert.ok(bl.list.every(x => x.stratum && x.group === undefined));
  const f = A.allocate({ method: 'factorial', factors: [{ name: '', levels: ['Leaf', 'Pellet'] }, { name: '', levels: ['Light 1', 'Light 2'] }], units: Array.from({ length: 8 }, (_, i) => 'u' + i), seed: 5 });
  assert.deepEqual(f.allocation.groups, ['Leaf, Light 1', 'Leaf, Light 2', 'Pellet, Light 1', 'Pellet, Light 2']);
  assert.ok(Object.values(cnt(f.allocation.list, 'group')).every(v => v === 2));
  /* a crossover on places keeps its name and every order is in every place */
  const xo = A.allocate({ method: 'crossover', treatments: ['A', 'B'], units: Array.from({ length: 8 }, (_, i) => 'u' + i), places: places(2, 4), seed: 6 });
  assert.equal(xo.allocation.method, 'crossover_within_place');
  assert.ok(everyPlaceHasBoth(xo.allocation.list));
});

test('L1e S1: mixed block sizes keep group sizes exactly equal, no places or strata (500 seeds; blocked, crossover, factorial)', () => {
  const units = n => Array.from({ length: n }, (_, i) => 'u' + i);
  const equal = r => { const c = Object.values(cnt(r.allocation.list, 'group')); return c.every(x => x === c[0]); };
  let bad = 0;
  for (let s = 1; s <= 500; s++) {
    for (const n of [10, 20, 30]) {
      for (const k of [2, 3]) {
        const groups = ['A', 'B', 'C'].slice(0, k);
        if (n % k === 0 && !equal(A.allocate({ method: 'blocked', groups, n, varyBlocks: true, seed: s }))) bad++;
        if (n % (2 * k) === 0 && !equal(A.allocate({ method: 'blocked', groups, n, blockSize: 2 * k, varyBlocks: true, seed: s }))) bad++;
        /* a crossover of k treatments has k (even k) or 2k (odd k) orders */
        const orders = k % 2 ? 2 * k : k;
        if (n % orders === 0 && !equal(A.allocate({ method: 'crossover', treatments: groups, units: units(n), varyBlocks: true, seed: s }))) bad++;
      }
      if (n % 4 === 0 && !equal(A.allocate({ method: 'factorial', factors: [{ name: 'F', levels: ['1', '2'] }, { name: 'G', levels: ['1', '2'] }], units: units(n), varyBlocks: true, seed: s }))) bad++;
    }
  }
  assert.equal(bad, 0);
});
