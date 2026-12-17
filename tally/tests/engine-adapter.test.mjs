// The engine adapter (source/web/engine-adapter.js) on the silkworm diets study: sheet columns in, the engine's results
// out, matched to the reference numbers in check.txt (means, 95% CIs, Holm P) at the precision printed there.
// Data and references: docs/design/figure-style-compare-2026-11-19/src/ (silkworm-example.csv, check.txt).
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const Adapter = createRequire(import.meta.url)('../source/web/engine-adapter.js');
const ref = path.join(here, '..', 'docs', 'design', 'figure-style-compare-2026-11-19', 'src');
const rows = fs.readFileSync(path.join(ref, 'silkworm-example.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.split(','));
const diet = rows.map(r => r[1]);
const columns = { cocoon: rows.map(r => r[2]), silk: rows.map(r => +r[3] / +r[2] * 100) }; // silk: the sheet's calculated column (%)

// check.txt: "<key>: Leaf: mean 12.396 [10.972, 13.820], ...; Holm P Leaf-Blend 0.0047, ..."
const checks = {};
for (const line of fs.readFileSync(path.join(ref, 'check.txt'), 'utf8').split(/\r?\n/).filter(Boolean)) {
  const key = line.slice(0, line.indexOf(':'));
  const means = [...line.matchAll(/(\w+): mean (\S+) \[(\S+), (\S+)\]/g)].map(m => ({ name: m[1], m: m[2], lo: m[3], hi: m[4] }));
  const holm = [...line.matchAll(/(\w+)-(\w+) (\d\.\d+)/g)].map(m => ({ a: m[1], b: m[2], p: m[3] }));
  checks[key] = { means, holm };
}
const dp = s => (s.split('.')[1] || '').length;
const A = await load();

for (const key of ['silk', 'cocoon']) {
  test(`silkworm ${key}: Welch ANOVA, Holm pairs and group means match check.txt`, async () => {
    const want = checks[key];
    assert.equal(want.means.length, 3); assert.equal(want.holm.length, 3);
    const r = await Adapter.analyse(A, { groups: diet, values: columns[key], order: ['Leaf', 'Blend', 'Pellet'] });
    assert.equal(r.ok, true);
    assert.equal(r.primary.test, 'welchanova');
    const W = r.primary.result;
    assert.equal(W.ok, true);
    assert.equal(W.effect.family.adjustment, 'holm');
    const names = W.groups.map(g => g.name);
    for (const w of want.means) {
      const i = names.indexOf(w.name), mean = r.means[i];
      assert.equal(mean.name, w.name); assert.equal(mean.test, 'onesample');
      assert.equal(W.groups[i].mean.toFixed(dp(w.m)), w.m, `${w.name} mean`);
      assert.equal(mean.result.effect.estimate.toFixed(dp(w.m)), w.m);
      assert.equal(mean.result.effect.ci[0].toFixed(dp(w.lo)), w.lo, `${w.name} CI low`);
      assert.equal(mean.result.effect.ci[1].toFixed(dp(w.hi)), w.hi, `${w.name} CI high`);
    }
    for (const h of want.holm) {
      const a = names.indexOf(h.a), b = names.indexOf(h.b);
      const pair = W.effect.pairs.find(p => p.of.includes(a) && p.of.includes(b));
      assert.equal(pair.pHolm.toFixed(dp(h.p)), h.p, `${h.a}-${h.b} Holm P`);
    }
    assert.deepEqual(r.input.missing.map(m => m.count), [0, 0, 0]);
  });
}

test('silkworm silk: robustness and power lines carry their test ids; ids missing from the front door say so', async () => {
  const r = await Adapter.analyse(A, { groups: diet, values: columns.silk });
  assert.deepEqual(r.robustness.map(x => x.test), ['kruskal', 'permutation']);
  assert.equal(r.robustness[0].result.ok, true);
  assert.equal(r.robustness[0].result.analysis, 'kruskal');
  assert.equal(r.power.test, 'power');
  // permutation and power are in the front door (engine/results/permpower.mjs): ok on the silkworm data, the engine's object unchanged
  const groups = ['Leaf', 'Blend', 'Pellet'].map(name => ({ name, values: columns.silk.filter((_, i) => diet[i] === name) }));
  const perm = r.robustness[1].result, pow = r.power.result;
  assert.equal(perm.ok, true); assert.equal(perm.analysis, 'permutation'); assert.equal(perm.seed, 1);
  assert.deepEqual(perm.effect.pairs.map(q => [q.of, q.method, q.permutations]), [[['Blend', 'Leaf'], 'exact', 924], [['Pellet', 'Leaf'], 'exact', 924], [['Pellet', 'Blend'], 'exact', 924]]);
  assert.deepEqual(perm, A.permutation(groups));
  assert.equal(pow.ok, true); assert.equal(pow.analysis, 'power'); assert.equal(pow.detectable.ok, true);
  assert.deepEqual([pow.planning.k, pow.planning.n, pow.planning.sdDf, pow.planning.pairs], [3, 6, 15, 3]);
  assert.deepEqual(pow, A.power(groups));
  // an engine without an id says so, never throws
  const bare = await Adapter.analyse({ welchanova: A.welchanova, kruskal: A.kruskal, onesample: A.onesample }, { groups: diet, values: columns.silk });
  for (const x of [bare.robustness[1], bare.power]) assert.deepEqual(x, { test: x.test, result: null, reason: 'not_in_engine_front_door' });
});

test('the result object is the engine\'s, unchanged', async () => {
  const groups = ['Leaf', 'Blend', 'Pellet'].map(name => ({ name, values: columns.silk.filter((_, i) => diet[i] === name) }));
  const r = await Adapter.analyse(A, { groups: diet, values: columns.silk });
  assert.deepEqual(r.primary.result, await A.welchanova(groups));
});

test('two groups: Welch and Mann-Whitney', async () => {
  const keep = diet.map(d => d !== 'Pellet');
  const r = await Adapter.analyse(A, { groups: diet.filter((_, i) => keep[i]), values: columns.silk.filter((_, i) => keep[i]) });
  assert.equal(r.primary.test, 'welch'); assert.equal(r.primary.result.ok, true);
  assert.equal(r.robustness[0].test, 'mannwhitney');
});

test('bad sheet input is refused, never thrown; empty cells are counted as missing', async () => {
  assert.deepEqual(await Adapter.analyse(A, { groups: ['a', 'b'], values: [1] }), { ok: false, reason: 'columns_differ_in_length' });
  assert.deepEqual(await Adapter.analyse(A, { groups: ['a', 'a', 'b'], values: ['1', '2<script>', '3'] }), { ok: false, reason: 'values_not_numbers', row: 1 });
  assert.deepEqual(await Adapter.analyse(A, { groups: ['a', '', 'b'], values: [1, 2, 3] }), { ok: false, reason: 'missing_group', row: 1 });
  assert.deepEqual(await Adapter.analyse(A, { groups: ['a', 'a'], values: [1, 2] }), { ok: false, reason: 'fewer_than_2_groups' });
  assert.deepEqual(await Adapter.analyse(A, { groups: ['a', 'b'], values: [1, 2], order: ['a', 'c'] }), { ok: false, reason: 'order_not_the_groups' });
  assert.equal((await Adapter.analyse(A, { groups: ['a', 'b'], values: [Infinity, 2] })).reason, 'values_not_numbers');
  const g = Adapter.toGroups(['a', 'a', 'a', 'b', 'b', 'b'], ['1', '', ' 2.5 ', 4, null, 6]);
  assert.deepEqual(g, { ok: true, groups: [{ name: 'a', values: [1, 2.5] }, { name: 'b', values: [4, 6] }], missing: [{ name: 'a', count: 1 }, { name: 'b', count: 1 }] });
});

// The planned test (analysis-link, 22 Nov 2026): the adapter runs the test it is given, or refuses; it never swaps.
test('a planned test is run as named: Kruskal-Wallis, with only the permutation test as an extra check', async () => {
  const r = await Adapter.analyse(A, { groups: diet, values: columns.silk, order: ['Leaf', 'Blend', 'Pellet'], test: 'kruskal' });
  assert.equal(r.ok, true); assert.equal(r.primary.test, 'kruskal'); assert.equal(r.primary.result.analysis, 'kruskal');
  assert.equal(r.primary.result.follow.pairs.length, 3);
  assert.deepEqual(r.robustness.map(x => x.test), ['permutation']);
});
test('a planned control group: each group against it, Holm over those comparisons only', async () => {
  const r = await Adapter.analyse(A, { groups: diet, values: columns.silk, order: ['Leaf', 'Blend', 'Pellet'], test: 'welchanova', control: 'Leaf' });
  assert.equal(r.ok, true);
  assert.deepEqual(r.primary.result.effect.family, { adjustment: 'holm', size: 2, of: 'each_against_control', control: 0 });
  assert.deepEqual(r.primary.result.effect.pairs.map(x => x.of), [[1, 0], [2, 0]]);
});
test('a planned test that does not fit, or that the adapter does not have, is refused: nothing runs in its place', async () => {
  const three = { groups: diet, values: columns.silk, order: ['Leaf', 'Blend', 'Pellet'] };
  assert.deepEqual(await Adapter.analyse(A, { ...three, test: 'welch' }), { ok: false, reason: 'test_does_not_fit_the_groups' });
  assert.deepEqual(await Adapter.analyse(A, { ...three, test: 'additive' }), { ok: false, reason: 'test_not_in_adapter' });
  assert.deepEqual(await Adapter.analyse(A, { ...three, test: 'constructor' }), { ok: false, reason: 'test_not_in_adapter' });
  assert.deepEqual(await Adapter.analyse(A, { ...three, test: 'welchanova', control: 'Hay' }), { ok: false, reason: 'control_not_a_group' });
  const two = { groups: diet.filter(d => d !== 'Pellet'), values: columns.silk.filter((v, i) => diet[i] !== 'Pellet') };
  const m = await Adapter.analyse(A, { ...two, test: 'mannwhitney' });
  assert.equal(m.primary.test, 'mannwhitney'); assert.deepEqual(m.robustness.map(x => x.test), ['permutation']);
  assert.equal((await Adapter.analyse(A, two)).primary.test, 'welch');
});
