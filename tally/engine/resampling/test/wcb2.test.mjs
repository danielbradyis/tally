// Wild cluster bootstrap, restricted (WCR) and unrestricted (WCU), Rademacher, Webb and Mammen
// weights, against brute-force base-R refits (wcb2.R -> refs-wcb2-r.json; synthetic seeded data,
// G 5 to 30). Full enumeration: counts exact, P, t and interval at 1e-10. Sampling: the engine's
// seeded draws are refitted in R (shared weights, wcb2-weights.json): counts exact, P exact, WCU
// interval at 1e-10; and 5 seeds of 9,999 draws within 3 Monte Carlo SE of R's exact P.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createWildCluster } from '../wildcluster.mjs';

const here = p => new URL(p, import.meta.url);
const refs = new Map(JSON.parse(readFileSync(here('refs-wcb2-r.json'), 'utf8')).cases.map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const lm = createLm({ la, dist }), wcb = createWildCluster({ lm, dist });
const fitOf = data => lm.fit({ response: 'y', terms: ['treat', 'x'] }, data);
const TOL = 1e-10;
function near(got, want, what, tol = TOL) {
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: got ${got}, expected ${want}`);
}
function check(out, t, what, ci = true) {
  near(out.estimate, t.est, what + ' estimate'); near(out.cr1.se, t.se, what + ' se'); near(out.cr1.t, t.t, what + ' t');
  assert.equal(out.draws, t.draws, what + ' draws');
  assert.equal(out.countGreater, t.countGreater, what + ' count >'); assert.equal(out.countGreaterOrEqual, t.countGreaterOrEqual, what + ' count >=');
  near(out.p, t.p, what + ' P'); near(out.pTiesCounted, t.pTiesCounted, what + ' P ties counted');
  if (ci && t.ci) { near(out.interval.lower, t.ci[0], what + ' lower'); near(out.interval.upper, t.ci[1], what + ' upper'); }
}

test('the design matrix columns are (Intercept), treat, x, as in the R script', () => {
  const fit = fitOf(refs.get('enum.G10.rademacher').data);
  assert.equal(fit.names.length, 3); assert.equal(fit.names[1], 'treat'); assert.equal(fit.names[2], 'x');
});

for (const id of ['enum.G10.rademacher', 'enum.G8.mammen', 'enum.G5.webb']) {
  test(`full enumeration, ${id}: WCR and WCU, P and interval at 1e-10`, () => {
    const c = refs.get(id), fit = fitOf(c.data);
    for (const t of c.tests) {
      const out = wcb.test(fit, { param: t.c, nullValue: t.r, cluster: 'cluster', type: t.type, weights: t.weights, draws: 'all' });
      assert.equal(out.type, t.type); assert.equal(out.enumerated, true); assert.equal(out.seed, null); assert.equal(out.mcSe, 0);
      check(out, t, `${id} ${t.type} c=${t.c} r=${t.r}`);
    }
  });
}

test('shared weights: the engine\'s seeded draws refitted in R give the same counts, P and WCU interval', () => {
  for (const id of ['shared.G20.rademacher', 'shared.G30.mammen', 'shared.G15.webb']) {
    const c = refs.get(id), fit = fitOf(c.data);
    for (const t of c.tests) {
      const out = wcb.test(fit, { param: t.c, nullValue: t.r, cluster: 'cluster', type: t.type, weights: t.weights, draws: t.draws, seed: t.seed });
      assert.equal(out.enumerated, false); assert.equal(out.seed, t.seed);
      check(out, t, `${id} ${t.type}`);
      // The same seed gives the same answer twice.
      assert.equal(wcb.test(fit, { param: t.c, nullValue: t.r, cluster: 'cluster', type: t.type, weights: t.weights, draws: t.draws, seed: t.seed }).p, out.p);
    }
  }
});

test('Monte Carlo: 5 seeds of 9,999 Rademacher draws lie within 3 SE of R\'s exact P (G = 12)', () => {
  const c = refs.get('mc.G12.rademacher'), fit = fitOf(c.data);
  for (const t of c.tests) {
    const se = Math.sqrt(t.p * (1 - t.p) / 9999);
    for (const seed of [1, 2, 3, 4, 5]) {
      const out = wcb.test(fit, { param: t.c, nullValue: t.r, cluster: 'cluster', type: t.type, weights: 'rademacher', draws: 9999, seed });
      assert.ok(Math.abs(out.p - t.p) <= 3 * se, `${t.type} seed ${seed}: P ${out.p}, exact ${t.p}, 3 SE ${3 * se}`);
    }
  }
});

test('Monte Carlo, Mammen sampler: 5 seeds of 9,999 draws within 3 SE of R\'s exact enumerated P (G = 8)', () => {
  const c = refs.get('enum.G8.mammen'), fit = fitOf(c.data);
  for (const t of c.tests) {
    const se = Math.sqrt(t.p * (1 - t.p) / 9999);
    for (const seed of [11, 12, 13, 14, 15]) {
      const out = wcb.test(fit, { param: t.c, nullValue: t.r, cluster: 'cluster', type: t.type, weights: 'mammen', draws: 9999, seed });
      assert.ok(Math.abs(out.p - t.p) <= 3 * se, `${t.type} seed ${seed}: P ${out.p}, exact ${t.p}, 3 SE ${3 * se}`);
    }
  }
});

test('deliberate errors: WCR and WCU differ; Mammen enumerated without its probabilities differs', () => {
  const c = refs.get('enum.G8.mammen'), fit = fitOf(c.data), t = c.tests[0];
  const wcu = wcb.test(fit, { param: t.c, nullValue: t.r, cluster: 'cluster', type: 'unrestricted', weights: 'mammen', draws: 'all' });
  assert.notEqual(wcu.p, t.p);
  const enumd = wcb.test(fit, { param: t.c, nullValue: t.r, cluster: 'cluster', type: t.type, weights: 'mammen', draws: 'all' });
  assert.notEqual(enumd.countGreater / enumd.draws, enumd.p, 'an equal-weight share is not the Mammen P');
  assert.throws(() => wcb.test(fit, { param: t.c, cluster: 'cluster', type: 'wcr' }), /type/);
});
