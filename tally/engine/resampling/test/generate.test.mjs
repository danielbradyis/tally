// Catalogue 26.5 (batch D, 25 Nov 2026): simulated data generators, ../generate.mjs.
// References: SciPy 1.18.1 inverse CDFs on 507 fixed probabilities (tally/docs/jobs/partly-finish/d/refs-generate.json,
// made by make_refs_generate.py) and the stored parameter cases C26.5.* (SciPy and R) of
// tally/docs/research/2026-11-16 R reference values/refs-step1.json.
// Tolerance: counts and categories exact; continuous values 1e-9 relative (Boost and SciPy inverse CDFs both hold
// about 1e-13; the Weibull shape found from mean and SD is a root solve, 1e-9); stored parameter cases at their own
// tolerance (1e-8). Run: node --test tally/engine/resampling/test/generate.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from '../generate.mjs';
import { createRng } from '../rng.mjs';

const G = await load();
const REF = JSON.parse(await readFile(new URL('../../../docs/jobs/partly-finish/d/refs-generate.json', import.meta.url), 'utf8'));
const STEP1 = JSON.parse(await readFile(new URL('../../../docs/research/2026-11-16 R reference values/refs-step1.json', import.meta.url), 'utf8'));
const stored = id => { const walk = v => (Array.isArray(v) ? v.map(walk).find(Boolean) : v && typeof v === 'object' ? (v.id === id ? v : Object.values(v).map(walk).find(Boolean)) : null); return walk(STEP1); };
const close = (a, b, m, tol = 1e-9) => { assert.equal(typeof a, 'number', m + ' is not a number: ' + a); assert.ok(Math.abs(a - b) <= tol * Math.abs(b) + 1e-300, `${m}: ${a} vs ${b}`); };
const DISCRETE = new Set(['poisson', 'negbin', 'binomial', 'ordinal']);

test('inverse CDF of every distribution matches SciPy on 507 probabilities from 1e-12 to 1 - 1e-12', () => {
  for (const c of REF.cases) {
    const q = G.quantiles(c.dist, c.params, REF.u);
    assert.equal(q.ok, true, c.name + ' ' + q.reason);
    q.values.forEach((v, i) => { if (DISCRETE.has(c.dist)) assert.equal(v, c.quantile[i], `${c.name} u ${REF.u[i]}`); else close(v, c.quantile[i], `${c.name} u ${REF.u[i]}`); });
    close(q.expected.mean, c.mean, c.name + ' mean'); if (c.sd > 0) close(q.expected.sd, c.sd, c.name + ' sd', 1e-8);
    for (const [k, v] of Object.entries(c.resolved || {})) { if (Array.isArray(v)) v.forEach((x, j) => close(q.parameters[k][j], x, `${c.name} ${k}[${j}]`)); else close(q.parameters[k], v, `${c.name} ${k}`); }
  }
});

test('stored parameter cases C26.5 (SciPy and R): log-normal, negative binomial, Weibull, ordinal', () => {
  const run = { genLognormalParams: G.lognormalParams, genNegBinParams: G.negBinParams, genWeibullParams: G.weibullParams, genOrdinalParams: G.ordinalParams };
  for (const id of ['C26.5.lognormal.1', 'C26.5.nb.1', 'C26.5.weibull.1', 'C26.5.ordinal.1']) {
    const c = stored(id); assert.ok(c, id + ' not found');
    const r = run[c.fn](c.args); assert.equal(r.ok, true, id + ' ' + r.reason);
    const tol = (c.tol && c.tol.rel) || 1e-9;
    for (const [k, v] of Object.entries(c.expect)) {
      const m = /^pTreated\.(\d+)$/.exec(k);
      close(m ? r.pTreated[Number(m[1])] : r[k], v, `${id} ${k}`, tol);
    }
  }
});

test('generate: values are the inverse CDF of the seeded uniforms, in order; the same seed gives the same data', () => {
  for (const c of REF.cases) {
    const a = G.generate({ dist: c.dist, parameters: c.params, n: 200, seed: 20261125 });
    assert.equal(a.ok, true, c.name + ' ' + a.reason); assert.equal(a.analysis, 'generate'); assert.equal(a.n, 200); assert.equal(a.values.length, 200);
    const rng = createRng(20261125), u = Array.from({ length: 200 }, () => rng.uniform());
    assert.deepEqual(a.values, G.quantiles(c.dist, c.params, u).values, c.name);
    assert.deepEqual(G.generate({ dist: c.dist, parameters: c.params, n: 200, seed: 20261125 }), a, c.name + ' repeat');
    assert.notDeepEqual(G.generate({ dist: c.dist, parameters: c.params, n: 200, seed: 20261126 }).values, a.values, c.name + ' other seed');
    assert.deepEqual(G.generate({ dist: c.dist, parameters: c.params, n: 50, seed: 20261125 }).values, a.values.slice(0, 50), c.name + ' prefix');
    assert.ok(a.values.every(Number.isFinite), c.name);
    assert.equal(a.seed, 20261125); assert.equal(a.stream, 0); assert.equal(a.generator, 'xoshiro128** 1.1, SplitMix32 seeding'); assert.equal(a.method, 'inverse_cdf');
  }
});

test('rules that always hold: 20,000 draws have the stated mean and SD (within 5 standard errors); counts are whole and in range', () => {
  for (const c of REF.cases) {
    const n = 20000, r = G.generate({ dist: c.dist, parameters: c.params, n, seed: 7 }), x = r.values;
    const m = x.reduce((s, v) => s + v, 0) / n, sd = Math.sqrt(x.reduce((s, v) => s + (v - m) ** 2, 0) / (n - 1));
    assert.ok(Math.abs(m - c.mean) <= 5 * c.sd / Math.sqrt(n), `${c.name} mean ${m} vs ${c.mean}`);
    if (c.name !== 'weibull.moments.heavy' && c.name !== 'negbin.40.0.7') assert.ok(Math.abs(sd / c.sd - 1) < 0.05, `${c.name} sd ${sd} vs ${c.sd}`);
    if (DISCRETE.has(c.dist)) assert.ok(x.every(v => Number.isInteger(v) && v >= (c.dist === 'ordinal' ? 1 : 0)), c.name);
    if (c.dist === 'binomial') assert.ok(x.every(v => v <= c.params.trials), c.name);
    if (c.dist === 'ordinal') assert.ok(x.every(v => v <= r.parameters.probabilities.length), c.name);
    if (c.dist === 'lognormal' || c.dist === 'weibull') assert.ok(x.every(v => v > 0), c.name);
  }
  // inverse CDF is monotone: a larger u never gives a smaller value
  for (const c of REF.cases) { const q = G.quantiles(c.dist, c.params, REF.u).values; for (let i = 1; i < q.length; i++) assert.ok(q[i] >= q[i - 1], c.name); }
  // a location and scale change of the normal is the same change of every draw
  const a = G.generate({ dist: 'normal', parameters: { mean: 0, sd: 1 }, n: 100, seed: 3 }).values, b = G.generate({ dist: 'normal', parameters: { mean: 10, sd: 2 }, n: 100, seed: 3 }).values;
  a.forEach((z, i) => close(b[i], 10 + 2 * z, 'normal ' + i, 1e-12));
});

test('groups: each group has its own stream, the n asked for, and does not change when another group changes', () => {
  const design = [{ name: 'control', n: 8, dist: 'normal', parameters: { mean: 10, sd: 2 } }, { name: 'treated', n: 12, dist: 'normal', parameters: { mean: 12, sd: 2 } }, { name: 'counts', n: 5, dist: 'poisson', parameters: { mean: 3 } }];
  const r = G.generateGroups(design, { seed: 99 });
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'generate_groups'); assert.deepEqual(r.groups.map(g => [g.name, g.n, g.values.length, g.stream]), [['control', 8, 8, 0], ['treated', 12, 12, 1], ['counts', 5, 5, 2]]);
  assert.equal(r.unit, 'one_value_per_experimental_unit'); assert.equal(r.n, 25);
  assert.deepEqual(r.groups[1].values, G.generate({ ...design[1], seed: 99, stream: 1 }).values);
  const bigger = G.generateGroups([{ ...design[0], n: 30 }, design[1], design[2]], { seed: 99 });
  assert.deepEqual(bigger.groups[1].values, r.groups[1].values); assert.deepEqual(bigger.groups[2].values, r.groups[2].values); assert.deepEqual(bigger.groups[0].values.slice(0, 8), r.groups[0].values);
  // two groups with the same settings do not get the same numbers
  const twins = G.generateGroups([design[0], { ...design[0], name: 'again' }], { seed: 99 }); assert.notDeepEqual(twins.groups[0].values, twins.groups[1].values);
  for (const [d, reason] of [[[], 'groups_missing'], ['x', 'groups_missing'], [[design[0], { ...design[0] }], 'group_named_twice'], [[design[0], { ...design[1], name: ' control​' }], 'group_named_twice'],
    [[{ ...design[0], name: '' }], 'group_without_name'], [[design[0], { ...design[1], n: 0 }], 'bad_n'], [[design[0], null], 'bad_group']]) {
    const b = G.generateGroups(d, { seed: 1 }); assert.deepEqual([b.ok, b.analysis, b.reason], [false, 'generate_groups', reason], reason);
  }
  assert.equal(G.generateGroups(design, {}).reason, 'bad_seed');
});

test('bad input: a refusal { ok: false, analysis, reason }, never a throw, never NaN', () => {
  const ok = { dist: 'normal', parameters: { mean: 1, sd: 1 }, n: 5, seed: 1 };
  const bad = [
    [undefined, 'input_missing'], [{ ...ok, dist: 'cauchy' }, 'unknown_distribution'], [{ ...ok, dist: undefined }, 'unknown_distribution'], [{ ...ok, dist: '__proto__' }, 'unknown_distribution'],
    [{ ...ok, n: 0 }, 'bad_n'], [{ ...ok, n: 2.5 }, 'bad_n'], [{ ...ok, n: '5' }, 'bad_n'], [{ ...ok, n: 1e7 }, 'bad_n'], [{ ...ok, n: undefined }, 'bad_n'],
    [{ ...ok, seed: -1 }, 'bad_seed'], [{ ...ok, seed: 1.5 }, 'bad_seed'], [{ ...ok, seed: 2 ** 32 }, 'bad_seed'], [{ ...ok, seed: undefined }, 'bad_seed'], [{ ...ok, stream: 70000 }, 'bad_stream'],
    [{ ...ok, parameters: undefined }, 'parameters_missing'], [{ ...ok, parameters: { mean: 1 } }, 'bad_parameters'], [{ ...ok, parameters: { mean: 'a', sd: 1 } }, 'bad_parameters'],
    [{ ...ok, parameters: { mean: 1, sd: 0 } }, 'bad_parameters'], [{ ...ok, parameters: { mean: 1, sd: -1 } }, 'bad_parameters'], [{ ...ok, parameters: { mean: NaN, sd: 1 } }, 'bad_parameters'],
    [{ ...ok, parameters: { mean: 1e308, sd: 1e308 } }, 'value_out_of_range'],
    [{ ...ok, dist: 'lognormal', parameters: { mean: -1, sd: 1 } }, 'bad_parameters'], [{ ...ok, dist: 'lognormal', parameters: { mean: 1, sd: 1, mu: 0, sigma: 1 } }, 'parameters_given_twice'],
    [{ ...ok, dist: 'lognormal', parameters: { mu: 0, sigma: 0 } }, 'bad_parameters'],
    [{ ...ok, dist: 'poisson', parameters: { mean: 0 } }, 'bad_parameters'], [{ ...ok, dist: 'poisson', parameters: { mean: 2e9 } }, 'bad_parameters'],
    [{ ...ok, dist: 'negbin', parameters: { mean: 5, size: 0 } }, 'bad_parameters'], [{ ...ok, dist: 'negbin', parameters: { mean: 1e6, size: 0.5 } }, 'bad_parameters'],
    [{ ...ok, dist: 'binomial', parameters: { trials: 2.5, p: 0.5 } }, 'bad_parameters'], [{ ...ok, dist: 'binomial', parameters: { trials: 5, p: 1.5 } }, 'bad_parameters'], [{ ...ok, dist: 'binomial', parameters: { trials: 0, p: 0.5 } }, 'bad_parameters'],
    [{ ...ok, dist: 'weibull', parameters: { shape: 0, scale: 1 } }, 'bad_parameters'], [{ ...ok, dist: 'weibull', parameters: { mean: 5, sd: 1e-9 } }, 'cv_outside_range'], [{ ...ok, dist: 'weibull', parameters: { mean: 5, sd: 0 } }, 'bad_parameters'],
    [{ ...ok, dist: 'ordinal', parameters: { probabilities: [0.5, 0.6] } }, 'probabilities_do_not_sum_to_1'], [{ ...ok, dist: 'ordinal', parameters: { probabilities: [1] } }, 'bad_parameters'],
    [{ ...ok, dist: 'ordinal', parameters: { probabilities: [0.5, -0.1, 0.6] } }, 'bad_parameters'], [{ ...ok, dist: 'ordinal', parameters: { pControl: [0.5, 0.5], oddsRatio: 0 } }, 'bad_parameters'],
    [{ ...ok, dist: 'ordinal', parameters: { probabilities: [0.5, 0.5], pControl: [0.5, 0.5], oddsRatio: 2 } }, 'parameters_given_twice'],
  ];
  for (const [inp, reason] of bad) { const r = G.generate(inp); assert.deepEqual([r.ok, r.analysis, r.reason], [false, 'generate', reason], JSON.stringify(inp) + ' ' + reason); }
  for (const [d, p, u, reason] of [['normal', { mean: 0, sd: 1 }, [0.5, 1], 'probability_outside_0_1'], ['normal', { mean: 0, sd: 1 }, [0.5, 'a'], 'probability_outside_0_1'], ['normal', { mean: 0, sd: 1 }, 0.5, 'probabilities_missing'], ['normal', { mean: 0, sd: 1 }, [-0.1], 'probability_outside_0_1']])
    assert.deepEqual([G.quantiles(d, p, u).ok, G.quantiles(d, p, u).reason], [false, reason]);
  // u = 0 can come from the generator (1 chance in 2^53): it gives a finite value, never -Infinity
  for (const c of REF.cases) { const q = G.quantiles(c.dist, c.params, [0]); assert.equal(q.ok, true, c.name); assert.ok(Number.isFinite(q.values[0]), c.name + ' at u = 0: ' + q.values[0]); }
  // degenerate but valid: binomial p 0 and 1, an ordinal category with probability 0
  assert.deepEqual(G.generate({ ...ok, dist: 'binomial', parameters: { trials: 7, p: 0 } }).values, [0, 0, 0, 0, 0]);
  assert.deepEqual(G.generate({ ...ok, dist: 'binomial', parameters: { trials: 7, p: 1 } }).values, [7, 7, 7, 7, 7]);
  assert.ok(G.generate({ ...ok, n: 500, dist: 'ordinal', parameters: { probabilities: [0.5, 0, 0.5] } }).values.every(v => v === 1 || v === 3));
  for (const f of [G.lognormalParams, G.negBinParams, G.weibullParams, G.ordinalParams]) for (const a of [undefined, {}, { mean: 'x', sd: 1 }, { mean: -1, sd: -1, size: -1, pControl: [1], oddsRatio: -1 }]) assert.equal(f(a).ok, false);
});
