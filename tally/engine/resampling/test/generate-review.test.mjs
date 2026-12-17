// Catalogue 26.5, permanent tests from review round 1 (tally/docs/jobs/partly-finish/d/REVIEW-26.5.md, 25 Nov 2026).
// References: R 4.3.3 quantile functions at the limits (refs-generate-limits.json), mpmath 40-digit Weibull moments
// (refs-generate-weibull.json). Run: node --test tally/engine/resampling/test/generate-review.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from '../generate.mjs';

const G = await load();
const read = async f => JSON.parse(await readFile(new URL('../../../docs/jobs/partly-finish/d/' + f, import.meta.url), 'utf8'));
const LIM = await read('refs-generate-limits.json'), WB = await read('refs-generate-weibull.json');
const close = (a, b, m, tol = 1e-9) => { assert.equal(typeof a, 'number', m + ': ' + a); assert.ok(Math.abs(a - b) <= tol * Math.abs(b) + 1e-300, `${m}: ${a} vs ${b}`); };
const ok = { dist: 'normal', parameters: { mean: 1, sd: 1 }, n: 5, seed: 1 };

test('finding 1 and 5: Weibull mean and SD match 40-digit values for shape 0.05 to 1000; a shape outside that range is refused', () => {
  for (const c of WB.cases) {
    const r = G.quantiles('weibull', { shape: c.shape, scale: c.scale }, [0.5]);
    assert.equal(r.ok, true, 'shape ' + c.shape + ' ' + r.reason); close(r.expected.mean, c.mean, 'mean, shape ' + c.shape, 1e-10); close(r.expected.sd, c.sd, 'sd, shape ' + c.shape, 1e-8);
  }
  for (const shape of [1e8, 1e7, 1e12, 1000.5, 0.049, 0.01]) {
    const r = G.generate({ ...ok, dist: 'weibull', parameters: { shape, scale: 1 } });
    assert.deepEqual([r.ok, r.reason], [false, 'shape_outside_range'], 'shape ' + shape);
  }
  const edge = G.generate({ ...ok, n: 20000, dist: 'weibull', parameters: { shape: 0.05, scale: 1 } }); assert.equal(edge.ok, true); assert.ok(edge.values.every(v => v > 0));
});

test('findings 2, 6 and 13: counts at the limits match R, in both tails, and large means are fast', () => {
  for (const c of LIM.cases) {
    const q = G.quantiles(c.dist, c.params, LIM.u);
    assert.equal(q.ok, true, c.name + ' ' + q.reason);
    q.values.forEach((v, i) => { if (c.dist === 'weibull') close(v, c.quantile[i], `${c.name} u ${LIM.u[i]}`, 1e-9); else assert.ok(v === c.quantile[i] && !Object.is(v, -0), `${c.name} u ${LIM.u[i]}: ${v} vs ${c.quantile[i]}`); });   // === : R writes a zero count as -0 in one case
  }
  const t0 = Date.now();
  const p = G.generate({ dist: 'poisson', parameters: { mean: 1e9 }, n: 20000, seed: 5 }), b = G.generate({ dist: 'binomial', parameters: { trials: 1e9, p: 0.5 }, n: 20000, seed: 5 });
  const nb = G.generate({ dist: 'negbin', parameters: { mean: 5e7, size: 1e5 }, n: 20000, seed: 5 });
  const seconds = (Date.now() - t0) / 1000;
  assert.equal(p.ok && b.ok && nb.ok, true);
  assert.ok(seconds < 10, `60,000 large counts took ${seconds} s (22 s for the first 20,000 alone before the fix)`);
  const m = p.values.reduce((s, v) => s + v, 0) / p.n; assert.ok(Math.abs(m - 1e9) < 5 * Math.sqrt(1e9 / p.n), 'poisson mean ' + m);
});

test('finding 3: many groups stay fast; more than 1000 groups or more than 1,000,000 values in all are refused', () => {
  const groups = n => Array.from({ length: n }, (_, i) => ({ name: 'g' + i, n: 2, dist: 'normal', parameters: { mean: 0, sd: 1 } }));
  const t0 = Date.now(), r = G.generateGroups(groups(1000), { seed: 3 }), seconds = (Date.now() - t0) / 1000;
  assert.equal(r.ok, true, r.reason); assert.equal(r.groups.length, 1000); assert.ok(seconds < 5, `1000 groups took ${seconds} s`);
  assert.deepEqual(r.groups[999].values, G.generate({ dist: 'normal', parameters: { mean: 0, sd: 1 }, n: 2, seed: 3, stream: 999 }).values);
  assert.equal(G.generateGroups(groups(1001), { seed: 3 }).reason, 'too_many_groups');
  const big = [{ name: 'a', n: 600000, dist: 'normal', parameters: { mean: 0, sd: 1 } }, { name: 'b', n: 600000, dist: 'normal', parameters: { mean: 0, sd: 1 } }];
  assert.equal(G.generateGroups(big, { seed: 3 }).reason, 'total_n_too_large');
});

test('finding 4: an input object that throws when read is a refusal, not a throw', () => {
  const getter = { get mean() { throw new Error('boom'); }, sd: 1 }, proxy = new Proxy({}, { get() { throw new Error('boom'); }, has() { throw new Error('boom'); }, ownKeys() { throw new Error('boom'); } });
  for (const parameters of [getter, proxy]) {
    assert.deepEqual([G.generate({ ...ok, parameters }).ok, G.generate({ ...ok, parameters }).reason], [false, 'bad_input']);
    assert.equal(G.quantiles('normal', parameters, [0.5]).ok, false); assert.equal(G.generateGroups([{ name: 'a', n: 2, dist: 'normal', parameters }], { seed: 1 }).ok, false);
    for (const f of [G.lognormalParams, G.negBinParams, G.weibullParams, G.ordinalParams]) assert.equal(f(parameters).ok, false);
  }
  assert.equal(G.generate(proxy).ok, false); assert.equal(G.generateGroups(proxy, proxy).ok, false);
});

test('finding 7: a category the control never uses stays at 0 under proportional odds', () => {
  for (const oddsRatio of [2, 1e6, 1e12, 1e-12]) {
    const r = G.ordinalParams({ pControl: [0.7, 0.2, 0.1, 0], oddsRatio }); assert.equal(r.ok, true); assert.equal(r.pTreated[3], 0, 'OR ' + oddsRatio);
    const first = G.ordinalParams({ pControl: [0, 0.7, 0.2, 0.1], oddsRatio }); assert.equal(first.pTreated[0], 0, 'OR ' + oddsRatio);
    close(r.pTreated.reduce((s, v) => s + v, 0), 1, 'sum', 1e-12);
  }
  const g = G.generate({ ...ok, n: 20000, dist: 'ordinal', parameters: { pControl: [0.7, 0.2, 0.1, 0], oddsRatio: 1e12 } }); assert.ok(g.values.every(v => v <= 3));
});

test('finding 8: the result says that the same seed and stream give linked values', () => {
  const a = G.generate({ dist: 'normal', parameters: { mean: 10, sd: 2 }, n: 50, seed: 9 }), b = G.generate({ dist: 'normal', parameters: { mean: 12, sd: 2 }, n: 50, seed: 9 });
  a.values.forEach((v, i) => close(b.values[i] - v, 2, 'linked ' + i, 1e-9));   // the behaviour the note warns about
  assert.match(a.conventions.streams, /same seed and stream/); assert.match(a.conventions.streams, /generateGroups/);
  const c = G.generate({ dist: 'normal', parameters: { mean: 12, sd: 2 }, n: 50, seed: 9, stream: 1 }); assert.ok(c.values.some((v, i) => Math.abs(v - a.values[i] - 2) > 0.1));
});

test('finding 9: a parameter the distribution does not have is refused, never ignored', () => {
  for (const [dist, parameters] of [['poisson', { mean: 3, size: 2 }], ['normal', { mean: 1, sd: 1, mu: 0, sigma: 1 }], ['binomial', { trials: 5, p: 0.5, n: 5 }], ['weibull', { shape: 2, scale: 1, rate: 3 }], ['ordinal', { probabilities: [0.5, 0.5], labels: ['a', 'b'] }], ['negbin', { mean: 3, size: 2, prob: 0.4 }]]) {
    const r = G.generate({ ...ok, dist, parameters }); assert.deepEqual([r.ok, r.reason], [false, 'unknown_parameter'], dist);
  }
});

test('round 2, finding 2: a request that would take minutes (n times the SD of a Poisson or binomial above 1e9) is refused at once', () => {
  const t0 = Date.now();
  for (const [dist, parameters] of [['poisson', { mean: 1e9 }], ['binomial', { trials: 1e9, p: 0.5 }], ['poisson', { mean: 1e8 }]]) {
    const r = G.generate({ dist, parameters, n: 1000000, seed: 1 }); assert.deepEqual([r.ok, r.reason], [false, 'too_slow'], dist); assert.ok(r.detail.largestN >= 1 && r.detail.largestN < 1000000);
    const fits = G.generate({ dist, parameters, n: Math.min(2000, r.detail.largestN), seed: 1 }); assert.equal(fits.ok, true, dist);
  }
  const two = [{ name: 'a', n: 20000, dist: 'poisson', parameters: { mean: 1e9 } }, { name: 'b', n: 20000, dist: 'poisson', parameters: { mean: 1e9 } }];
  assert.equal(G.generateGroups(two, { seed: 1 }).reason, 'too_slow'); assert.equal(G.generateGroups([two[0]], { seed: 1 }).ok, true);
  assert.equal(G.quantiles('poisson', { mean: 1e9 }, new Array(1000000).fill(0.5)).reason, 'too_slow');
  assert.ok((Date.now() - t0) / 1000 < 10);
  // ordinary requests are untouched: a million Poisson(4) or normal values are allowed
  assert.equal(G.generate({ dist: 'poisson', parameters: { mean: 4 }, n: 1000000, seed: 1 }).ok, true);
  assert.match(G.generate({ dist: 'normal', parameters: { mean: 0, sd: 1 }, n: 2, seed: 1 }).conventions.limits, /1e9/);
});

test('round 2: each refusal is its own object (changing one does not change the next)', () => {
  const getter = { get mean() { throw new Error('boom'); }, sd: 1 }, ask = () => G.generate({ dist: 'normal', parameters: getter, n: 2, seed: 1 });
  const first = ask(); first.reason = 'changed'; assert.equal(ask().reason, 'bad_input');
});
