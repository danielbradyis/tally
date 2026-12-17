// The wild cluster bootstrap joined to robust.mjs's hook (TA-G9-10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { createRobust } from '../../lm/robust.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createWildCluster } from '../wildcluster.mjs';

const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url)));
const dist = await loadDist();
const lm = createLm({ la, dist }), robust = createRobust({ la, dist }), wildCluster = createWildCluster({ lm, dist });
function data(G, per = 6) {
  let s = 12345; const u = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const y = [], x = [], treat = [], cl = [];
  for (let g = 0; g < G; g++) { const a = 2 * (u() - 0.5); for (let i = 0; i < per; i++) { x.push(u()); treat.push(g % 2); cl.push('c' + g); y.push(1 + 0.5 * (g % 2) + a + u()); } }
  return { y, x, treat, cl };
}
const fit = d => lm.fit({ response: 'y', terms: ['treat', 'x'] }, d);

test('due with 12 clusters: rows carry the bootstrap P and interval, seed and draws', () => {
  const d = data(12), f = fit(d);
  const r = robust.coefficients(f, { cluster: 'cl', wildCluster, seed: 7 });
  assert.equal(r.bootstrap.due, true); assert.equal(r.bootstrap.built, true);
  const b = r.row('treat').bootstrap, direct = wildCluster.test(f, { param: 'treat', cluster: 'cl', seed: 7 });
  assert.equal(b.p, direct.p); assert.equal(b.lower, direct.interval.lower); assert.equal(b.upper, direct.interval.upper);
  assert.equal(b.seed, null, 'an enumeration draws nothing, so no seed is used'); assert.equal(b.draws, 4096); assert.equal(b.enumerated, true); assert.equal(r.bootstrap.seed, null); assert.equal(r.bootstrap.draws, 4096); // 12 clusters: all 2^12
  assert.ok(b.lower < r.row('treat').estimate && r.row('treat').estimate < b.upper);
  assert.equal(r.row('treat').p, robust.coefficients(f, { cluster: 'cl' }).row('treat').p, 'Wald numbers unchanged');
});
test('Monte Carlo case (20 clusters) reports the seed and draw count', () => {
  const f = fit(data(20)), r = robust.coefficients(f, { cluster: 'cl', wildCluster, seed: 3, draws: 1999 });
  const b = r.row('x').bootstrap;
  assert.equal(b.draws, 1999); assert.equal(b.seed, 3); assert.equal(b.enumerated, false); assert.ok(b.mcSe > 0);
  assert.equal(r.bootstrap.draws, 1999);
});
test('not due at 50 clusters or more, not asked without the engine, not without clusters', () => {
  const f = fit(data(50, 2));
  const r = robust.coefficients(f, { cluster: 'cl', wildCluster });
  assert.equal(r.bootstrap.due, false); assert.equal(r.bootstrap.built, false); assert.equal(r.row('treat').bootstrap, undefined);
  const g = fit(data(12)), r2 = robust.coefficients(g, { cluster: 'cl' });
  assert.equal(r2.bootstrap.built, false); assert.equal(r2.row('treat').bootstrap, undefined);
  assert.equal(robust.coefficients(g, {}).bootstrap, null);
});
test('fewer than 5 clusters: no P, so no bootstrap row (deliberate refusal kept)', () => {
  const r = robust.coefficients(fit(data(4)), { cluster: 'cl', wildCluster });
  assert.equal(r.row('treat').bootstrap, null); assert.equal(r.row('treat').pReason, 'fewer-than-5-clusters');
});
test('deliberate error: a different seed changes a Monte Carlo P (the seed is used)', () => {
  const f = fit(data(20));
  const a = robust.coefficients(f, { cluster: 'cl', wildCluster, seed: 1, draws: 999 }).row('x').bootstrap.p;
  const b = robust.coefficients(f, { cluster: 'cl', wildCluster, seed: 2, draws: 999 }).row('x').bootstrap.p;
  const a2 = robust.coefficients(f, { cluster: 'cl', wildCluster, seed: 1, draws: 999 }).row('x').bootstrap.p;
  assert.equal(a, a2); assert.notEqual(a, b);
});
