// Shared gamma frailty (frailty.mjs) against: the stored R coxph(frailty(vial, "gamma")) output for the fly infection example (r-check/output.txt,
// settle/chk.out, refs-rules.json G6.coxCluster.few.1 info), a second NumPy route by a different
// algorithm (frailty-checks.json, made by make-frailty-checks.py; on a kidney-shaped simulated set and a
// second simulated set), properties and deliberate errors.
// Run: npm test (from tally/engine/survival).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createFrailty } from '../frailty.mjs';
import { createSurvival } from '../survival.mjs';

const here = (p) => new URL(p, import.meta.url);
const json = (p) => JSON.parse(readFileSync(here(p), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const fr = createFrailty({ la, dist });
const close = (got, want, rel, abs = 0) => Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want);
const near = (label, got, want, rel, abs) => assert.ok(close(got, want, rel, abs), `${label}: got ${got}, expected ${want} (rel ${rel}, abs ${abs ?? 0})`);
const far = (label, got, want, rel) => assert.ok(!close(got, want, rel), `${label}: ${got} should miss ${want} at rel ${rel}`);

const route = json('frailty-checks.json');
const sd = route.sim.data, sim = { time: sd.time, event: sd.event, cluster: sd.cluster, x: { trt: sd.trt, z: sd.z } };
const sB = fr.fit(sim, { ties: 'breslow' });
// kidney-shaped simulated set (38 clusters of 2), made and stored by test/frailty-r.R; it replaces R
// survival's kidney table, which has no licence on the allowed list (AGENTS.md rule 3)
const kd = json('frailty-r.json').kidlike.data;
const kB = fr.fit({ time: kd.time, event: kd.event, cluster: kd.cluster, x: { age: kd.age, sexmale: kd.sexmale } }, { ties: 'breslow' });

test('kidney-shaped simulated set (38 clusters of 2, tied days): the second route (EM, direct integral)', () => {
  const want = route.kidlike.breslow;
  assert.equal(kB.ok, true); assert.equal(kB.G, 38); assert.equal(kB.nEvents, 49); assert.equal(kB.boundary, false); assert.deepEqual(kB.warnings, []);
  near('kidlike theta', kB.theta, want.theta, 1e-5);
  want.coefficients.forEach((b, a) => near('kidlike coef ' + a, kB.coefficients[a], b, 1e-6));
  near('kidlike IL', kB.logLikIntegrated, want.logLikIntegrated, 1e-10);
  near('kidlike Cox', kB.logLikCox, want.logLikCox, 1e-12);
});

test('simulated data set (30 clusters, simulated theta 1, fitted 0.62, tied times): the second route (EM, direct integral)', () => {
  const want = route.sim.breslow, f = sB;
  assert.equal(f.ok, true); assert.deepEqual(f.warnings, []);
  near('sim theta', f.theta, want.theta, 1e-5);
  want.coefficients.forEach((b, a) => near('sim coef ' + a, f.coefficients[a], b, 1e-6));
  near('sim IL', f.logLikIntegrated, want.logLikIntegrated, 1e-10);
  near('sim Cox', f.logLikCox, want.logLikCox, 1e-12);
  assert.ok(f.test.p < 1e-6);
});

// ---- the fly infection example: vial variance at the boundary (R: 5e-7 with an inner-loop warning)
const FLY = '../../../docs/design/chat-trials/2026-11-17 Drosophila trial runs/ex3-infection.csv';
const fly = readFileSync(here(FLY), 'utf8').trim().split('\n').slice(1).map((l) => l.split(','))
  .map((c) => ({ experiment: +c[1], vial: c[2], genotype: c[3], treatment: c[4], hours: +c[5], dead: +c[6] }))
  .filter((r) => !(r.hours <= 3 && r.dead === 1));
const mutOf = (r) => +(r.genotype === 'Rel[E20]'), infOf = (r) => +(r.treatment === 'P. rettgeri');
const flyData = (rows, x) => ({ time: rows.map((r) => r.hours), event: rows.map((r) => r.dead), strata: rows.map((r) => r.experiment), cluster: rows.map((r) => r.vial), x });
const inf = fly.filter(infOf);

test('fly example: boundary, against the stored R coxph frailty output', () => {
  const a = fr.fit(flyData(inf, { mut: inf.map(mutOf) }));
  assert.equal(a.ok, true); assert.equal(a.boundary, true); assert.equal(a.theta, 0); assert.equal(a.G, 8);
  assert.deepEqual(a.warnings, ['few-clusters']);
  assert.equal(a.test.statistic, 0); assert.equal(a.test.p, 1);
  // R stops at variance 5e-7, so its numbers sit 1e-6 from the Cox ones
  near('HR', a.hr[0], 3.215432, 1e-5); near('lower', a.lower[0], 2.219462, 1e-5); near('upper', a.upper[0], 4.658336, 1e-5);
  near('se(coef)', a.se[0], 0.189, 0, 0.0005);
  near('I-likelihood', a.logLikIntegrated, -461.4, 0, 0.05);
  const all = fr.fit(flyData(fly, { mut: fly.map(mutOf), infected: fly.map(infOf), 'mut:infected': fly.map((r) => mutOf(r) * infOf(r)) }));
  const info = json('../../../docs/research/2026-11-16 R reference values/refs-rules.json').cases.find((c) => c.id === 'G6.coxCluster.few.1').info['frailty.gamma'];
  assert.equal(all.boundary, true); assert.equal(all.G, 16); assert.deepEqual(all.warnings, []);
  near('interaction coef', all.coefficients[2], info['coef.mut.infected'], 1e-3);
  near('interaction se', all.se[2], info['se.mut.infected'], 1e-3);
  near('I-likelihood', all.logLikIntegrated, -545.1, 0, 0.05);
  [-1.01, 2.40].forEach((b, k) => near('coef ' + k, all.coefficients[k], b, 0, 0.005));
  [0.677, 0.380].forEach((s, k) => near('se ' + k, all.se[k], s, 0, 0.0005));
});

test('properties: the penalised fit is the EM fixed point; order and labels do not matter; theta is a maximum', () => {
  const S = fr._internal.prepare(sim, 'breslow');
  const r = fr._internal.penalised(S, sB.theta, sB.coefficients, new Array(S.G).fill(0));
  r.w.forEach((w, g) => {
    const A = (S.d[g] - r.ev.U[S.p + g]) * Math.exp(-w);
    near('exp(w) = (nu + d) / (nu + A), cluster ' + g, Math.exp(w), (r.nu + S.d[g]) / (r.nu + A), 1e-8);
  });
  // theta near 0 gives back the Cox log partial likelihood
  near('IL(1e-10) -> Cox', fr._internal.penalised(S, 1e-10, sB.coefficients, new Array(S.G).fill(0)).il, sB.logLikCox, 0, 1e-6);
  for (const m of [0.9, 1.1]) assert.ok(fr._internal.penalised(S, sB.theta * m, sB.coefficients, r.w).il < sB.logLikIntegrated);
  const perm = sim.time.map((_, i) => i).reverse();
  const P = (c) => perm.map((i) => c[i]);
  const f2 = fr.fit({ time: P(sim.time), event: P(sim.event), cluster: P(sim.cluster).map((v) => 'p' + v), x: { trt: P(sim.x.trt), z: P(sim.x.z) } }, { ties: 'breslow' });
  near('reordered theta', f2.theta, sB.theta, 1e-6); near('reordered coef', f2.coefficients[1], sB.coefficients[1], 1e-6);
  // se2 is never above se (H^-1 I H^-1 <= H^-1); the sparse form is an approximation, not equal
  sB.se2.forEach((v, a) => assert.ok(v <= sB.se[a]));
  far('seSparse is not the full-information SE', sB.seSparse[1], sB.se[1], 1e-3);
});

test('refusals and bad input', () => {
  const few = { time: [1, 2, 3, 4, 5, 6, 7, 8], event: [1, 1, 0, 1, 1, 1, 0, 1], cluster: [1, 1, 2, 2, 3, 3, 4, 4], x: { a: [0, 1, 0, 1, 1, 0, 1, 0] } };
  assert.equal(fr.fit(few).reason, 'too-few-clusters');
  assert.equal(fr.fit({ ...few, event: few.event.map(() => 0) }).reason, 'no-events');
  const s = route.sim.data;
  assert.equal(fr.fit({ time: s.time, event: s.event, cluster: s.cluster, x: { trt: s.trt, z: s.z } }, { ties: 'breslow', thetaMax: 0.3 }).reason, 'theta-unbounded');
  assert.throws(() => fr.fit({ time: few.time, event: few.event, x: few.x }), TypeError);
  assert.throws(() => fr.fit({ ...few, cluster: [1, 1, 2, 2, 3, 3, 4, null] }), TypeError);
  assert.throws(() => fr.fit({ ...few, cluster: [1, 2] }), TypeError);
  assert.throws(() => fr.fit({ ...few, x: {} }), TypeError);
  assert.throws(() => fr.fit(sim, { thetaMax: Infinity }), TypeError);
  assert.throws(() => fr.fit(sim, { thetaMax: 1e-5 }), TypeError);
  const n = 5001 * 2, many = { time: Array.from({ length: n }, (_, i) => 1 + (i % 7)), event: Array.from({ length: n }, (_, i) => +(i % 3 > 0)), cluster: Array.from({ length: n }, (_, i) => i >> 1), x: { a: Array.from({ length: n }, (_, i) => (i * 7919) % 5) } };
  assert.equal(fr.fit(many).reason, 'too-many-clusters');
});

test('deliberate errors are caught', () => {
  // the second route's statistic for the kidney-shaped set gives the engine's p only under the half mixture
  const lrt = 2 * (route.kidlike.breslow.logLikIntegrated - route.kidlike.breslow.logLikCox);
  far('full chi-squared p instead of the half mixture', dist.chi2Sf(lrt, 1), kB.test.p, 0.05);
  near('half mixture', 0.5 * dist.chi2Sf(lrt, 1), kB.test.p, 1e-6);
  const sE = fr.fit(sim, { ties: 'efron' });
  far('Efron for Breslow (theta)', sE.theta, route.sim.breslow.theta, 1e-3);
  const { cluster, ...plain } = sim;
  far('plain Cox SE for the frailty SE', createSurvival({ la, dist }).cox(plain, { ties: 'breslow' }).se[0], sB.se[0], 0.01);
});
