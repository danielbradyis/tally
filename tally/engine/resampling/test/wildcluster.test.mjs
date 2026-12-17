// The wild cluster restricted bootstrap against the stored reference cases G9.wcb.1, G9.wcb.2
// and G9.wcb.12enum.1 (own NumPy refits, checked there against fwildclusterboot) and against
// brute-force refits in base R (refs.json: every weight vector builds y* and lm.fit refits it).
// SLOW=1 also enumerates all 6^10 = 60,466,176 Webb vectors of G9.wcb.2 (about a minute).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { createRobust } from '../../lm/robust.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createWildCluster, wildClusterCore, rule } from '../wildcluster.mjs';

const here = p => new URL(p, import.meta.url);
const json = p => JSON.parse(readFileSync(here(p), 'utf8'));
const R = '../../../docs/research/2026-11-16 R reference values/';
const stored = new Map([...json(R + 'refs-rules.json').cases, ...json(R + 'refs-glmm-surv-svy-causal.json').cases].map(c => [c.id, c]));
const refs = new Map(json('refs.json').cases.map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const lm = createLm({ la, dist }), robust = createRobust({ la, dist }), wcb = createWildCluster({ lm, dist });
function near(got, want, what, rel) {
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want), `${what}: got ${got}, expected ${want} (rel ${rel})`);
}
const fitOf = (data, terms = ['treat', 'x']) => lm.fit({ response: 'y', terms }, data);
function checkCr1(out, e, rel) {
  near(out.estimate, e.coef, 'coef', rel); near(out.cr1.se, e['cr1.se'], 'cr1.se', rel);
  near(out.cr1.t, e['cr1.t'], 'cr1.t', rel); near(out.cr1.p, e['cr1.p'], 'cr1.p', rel);
  assert.equal(out.cr1.df, e['cr1.df']);
}

test('G9.wcb.1: 12 clusters, Rademacher, all 4,096 enumerated: exact counts and P', () => {
  const c = stored.get('G9.wcb.1'), e = c.expect, data = c.args[0];
  const out = wcb.test(fitOf(data), { param: 'treat', cluster: 'cluster' }); // the rule picks the weights and the draws
  assert.equal(out.weights, 'rademacher'); assert.equal(out.enumerated, true); assert.equal(out.draws, e.draws);
  checkCr1(out, e, c.tol.rel);
  assert.equal(out.countGreater, e.countGreater); assert.equal(out.countGreaterOrEqual, e.countGreaterOrEqual);
  assert.equal(out.p, e.p); assert.equal(out.pTiesCounted, e.pTiesCounted); assert.equal(out.mcSe, 0); assert.equal(out.seed, null);
  near(out.interval.lower, e['ci.0'], 'ci.0', 1e-8); near(out.interval.upper, e['ci.1'], 'ci.1', 1e-8);
  assert.equal(out.treatedClusters, 6); assert.equal(out.warning, null);
  // The information line is lm's own CR1 result.
  const row = robust.coefficients(fitOf(data), { type: 'CR1', cluster: 'cluster' }).row('treat');
  near(out.cr1.se, row.se, 'se against robust.mjs', 1e-12); near(out.cr1.p, row.p, 'p against robust.mjs', 1e-10);
});

test('G9.wcb.12enum.1: unequal clusters, 4 treated: exact counts (the tie tolerance) and interval', () => {
  const c = stored.get('G9.wcb.12enum.1'), e = c.expect;
  const out = wcb.test(fitOf(c.inputs), { param: 'treat', cluster: 'cluster' });
  assert.equal(out.G, e.G); assert.equal(out.draws, e.draws); assert.equal(out.enumerated, true);
  checkCr1(out, e, c.tol.rel);
  assert.equal(out.countGreater, e.countGreater, 'a raw > gives 301: the relative tolerance gives the stored 300');
  assert.equal(out.countGreaterOrEqual, e.countGreaterOrEqual);
  assert.equal(out.p, e.p); assert.equal(out.pTiesCounted, e.pTiesCounted);
  near(out.interval.lower, e['ci.0'], 'ci.0', c.tol['ci.rel']); near(out.interval.upper, e['ci.1'], 'ci.1', c.tol['ci.rel']);
});

test('G9.wcb.2: 10 clusters, Webb weights, 9,999 seeded draws: within 3 Monte Carlo SE of the exact P', () => {
  const c = stored.get('G9.wcb.2'), e = c.expect, data = c.args[0], fit = fitOf(data);
  const out = wcb.test(fit, { param: 'treat', cluster: 'cluster', seed: 20261118 });
  assert.equal(out.weights, 'webb'); assert.equal(out.draws, 9999); assert.equal(out.enumerated, false); assert.equal(out.seed, 20261118);
  checkCr1(out, e, c.tol.rel);
  near(out.mcSe, e['mcSe.p.9999'], 'stated Monte Carlo SE', 0.05);
  for (const seed of [20261118, 1, 2, 3, 4]) {
    const o = wcb.test(fit, { param: 'treat', cluster: 'cluster', seed });
    assert.ok(Math.abs(o.p - e.p) <= 3 * e['mcSe.p.9999'], `seed ${seed}: P ${o.p} against exact ${e.p}`);
    assert.ok(Math.abs(o.interval.lower - e['ci.0']) < 0.05 && Math.abs(o.interval.upper - e['ci.1']) < 0.1, `seed ${seed}: interval ${o.interval.lower} to ${o.interval.upper}`);
  }
  assert.deepEqual(wcb.test(fit, { param: 'treat', cluster: 'cluster', seed: 9 }), wcb.test(fit, { param: 'treat', cluster: 'cluster', seed: 9 }));
  assert.notEqual(wcb.test(fit, { param: 'treat', cluster: 'cluster', seed: 9 }).countGreater, wcb.test(fit, { param: 'treat', cluster: 'cluster', seed: 10 }).countGreater);
  assert.equal(wcb.test(fit, { param: 'treat', cluster: 'cluster' }).seed, 1); // engine-fix-3b: no seed used to throw /seed/; now seed 1
  // Deliberate error: Rademacher weights on 10 clusters (1,024 vectors) do not give the Webb count.
  const rad = wcb.test(fit, { param: 'treat', cluster: 'cluster', weights: 'rademacher', draws: 'all' });
  assert.equal(rad.draws, 1024); assert.notEqual(rad.p, e.p);
});

test('G9.wcb.2 enumerated: all 60,466,176 Webb vectors give the stored exact counts', { skip: !process.env.SLOW }, () => {
  const c = stored.get('G9.wcb.2'), e = c.expect;
  const out = wcb.test(fitOf(c.args[0]), { param: 'treat', cluster: 'cluster', weights: 'webb', draws: 'all' });
  assert.equal(out.draws, e['exact.draws']);
  assert.equal(out.countGreater, e['exact.countGreater']); assert.equal(out.countGreaterOrEqual, e['exact.countGreaterOrEqual']);
  near(out.p, e.p, 'p', 1e-14); assert.equal(out.interval.reason, 'too-many-draws-for-interval');
});

test('brute-force R refits: a factor, non-zero nulls and combinations (13 clusters, 8,192 vectors)', () => {
  const c = refs.get('wcb.rad13');
  const fit = fitOf(c.data, ['treat', 'x', 'f']);
  assert.equal(fit.names.length, 5);
  for (const t of c.tests) {
    const out = wcb.test(fit, { param: t.c, cluster: 'cluster', nullValue: t.r });
    const what = `c = ${t.c}, r = ${t.r}`;
    near(out.estimate, t.est, what + ' estimate', 1e-9); near(out.cr1.se, t.se, what + ' se', 1e-9); near(out.cr1.t, t.t, what + ' t', 1e-9);
    assert.equal(out.draws, t.draws);
    assert.equal(out.countGreater, t.countGreater, what + ' count'); assert.equal(out.countGreaterOrEqual, t.countGreaterOrEqual, what + ' ties');
  }
  // The interval is where P(r) crosses 0.05: R's P at 0.35 and -0.5 must agree with the side each lies on.
  const out = wcb.test(fit, { param: 1, cluster: 'cluster' });
  for (const t of c.tests.slice(1, 3)) {
    const inside = t.r > out.interval.lower && t.r < out.interval.upper;
    assert.equal(inside, t.countGreater / t.draws > 0.05, `r = ${t.r}: P ${t.countGreater / t.draws}, interval ${out.interval.lower} to ${out.interval.upper}`);
  }
  // Deliberate error: an unrestricted bootstrap (residuals of the full fit) does not give R's count.
  const X = lm.designMatrix(fit.model, fit.data).X, groups = [...new Set(c.data.cluster)].map(g => c.data.cluster.map((v, i) => (v === g ? i : -1)).filter(i => i >= 0));
  const t = c.tests[1];
  const wrong = wildClusterCore({ X, residuals: fit.residuals, coefficients: fit.coefficients, xtxInv: fit.unscaledCov, groups, c: t.c, nullValue: t.est });
  assert.notEqual(wrong.countGreater, t.countGreater);
});

test('brute-force R refits: Webb weights, all 6^6 = 46,656 vectors', () => {
  const c = refs.get('wcb.webb6'), fit = fitOf(c.data);
  for (const t of c.tests) {
    const out = wcb.test(fit, { param: t.c, cluster: 'cluster', nullValue: t.r, weights: 'webb', draws: 'all' });
    near(out.cr1.t, t.t, 't', 1e-9);
    assert.equal(out.draws, t.draws); assert.equal(out.countGreater, t.countGreater); assert.equal(out.countGreaterOrEqual, t.countGreaterOrEqual);
  }
});

test('the rule of TA-G9-10, warnings and refusals', () => {
  assert.deepEqual(rule(11), { weights: 'webb', draws: 9999, enumerate: false });
  assert.deepEqual(rule(12), { weights: 'rademacher', draws: 4096, enumerate: true });
  assert.deepEqual(rule(13), { weights: 'rademacher', draws: 8192, enumerate: true });
  assert.deepEqual(rule(14), { weights: 'rademacher', draws: 9999, enumerate: false });
  const c = stored.get('G9.wcb.1'), data = c.args[0], fit = fitOf(data);
  // 4 clusters: SE given, no P, no interval.
  const four = { ...data, cluster: data.cluster.map((_, i) => i % 4) };
  const out = wcb.test(fitOf(four), { param: 'treat', cluster: 'cluster' });
  assert.equal(out.defined, false); assert.equal(out.reason, 'fewer-than-5-clusters'); assert.equal(out.p, null); assert.ok(out.cr1.se > 0);
  // Two treated clusters: warned.
  const ids = [...new Set(data.cluster)];
  const two = { ...data, treat: data.cluster.map(v => (v === ids[0] || v === ids[1] ? 1 : 0)) };
  const warned = wcb.test(fitOf(two), { param: 'treat', cluster: 'cluster' });
  assert.equal(warned.treatedClusters, 2); assert.equal(warned.warning, 'few-treated-clusters'); assert.equal(warned.defined, true);
  // Cluster ids 1 and "1" are one cluster; an array works as well as a column name.
  const mixed = data.cluster.map((v, i) => (i % 2 ? String(v) : v));
  assert.equal(wcb.test(fit, { param: 'treat', cluster: mixed }).countGreater, c.expect.countGreater);
  // 90% interval lies inside the 95% one.
  const a = wcb.test(fit, { param: 'treat', cluster: 'cluster' }).interval, b = wcb.test(fit, { param: 'treat', cluster: 'cluster', level: 0.9 }).interval;
  assert.ok(b.lower > a.lower && b.upper < a.upper);
  assert.throws(() => wcb.test(fit, { param: 'nope', cluster: 'cluster' }), /no coefficient/);
  assert.throws(() => wcb.test(fit, { param: [0, 0, 0], cluster: 'cluster' }), /not all 0/);
  assert.throws(() => wcb.test(fit, { param: 'treat', cluster: 'missing' }), /one value per row/);
  assert.throws(() => wcb.test(fit, { param: 'treat', cluster: 'cluster', weights: 'normal' }), /weights/);
  assert.throws(() => wcb.test(fit, { param: 'treat', cluster: 'cluster', draws: 1.5, seed: 1 }), /draws/);
  assert.throws(() => wcb.test(fit, { param: 'treat', cluster: 'cluster', level: 0 }), /level/);
  { // Case weights are allowed now; equal weights give the unweighted test (wcb2.test.mjs checks unequal ones).
    const opt = { param: 'treat', cluster: 'cluster', weights: 'rademacher', draws: 999, seed: 7 };
    const wtd = wcb.test(lm.fit({ response: 'y', terms: ['treat', 'x'], weights: 'x2' }, { ...data, x2: data.x.map(() => 2) }), opt);
    const plain = wcb.test(lm.fit({ response: 'y', terms: ['treat', 'x'] }, data), opt);
    assert.equal(wtd.caseWeights, true); assert.equal(wtd.countGreater, plain.countGreater);
    assert.ok(Math.abs(wtd.cr1.t - plain.cr1.t) < 1e-10 * Math.abs(plain.cr1.t));
  }
  assert.throws(() => wcb.test(lm.fit({ response: 'y', terms: ['treat', 'x', 'x3'] }, { ...data, x3: data.x.map(v => 2 * v) }), { param: 'treat', cluster: 'cluster' }), /aliased/);
  assert.throws(() => createWildCluster({}), /lm/);
});
