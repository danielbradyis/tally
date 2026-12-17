// Predicted probabilities and marginal effects with delta-method SEs (TA-G9-3) against R:
// r-margins.json is made by r-margins.R (R_LIBS=/tmp/Rlib Rscript test/r-margins.R > test/r-margins.json).
// "hand": R's fit, a covariance from numDeriv's Richardson Hessian of a likelihood written in R and
// gradients by numDeriv's jacobian. "pkg": emmeans (at given values) and marginaleffects
// (averages over the data) with their own covariance (polr: optim's differenced Hessian).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createOrdinal } from '../ordinal.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('r-margins.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const ord = createOrdinal({ la, dist: await loadDist() });
const columns = (rows) => Object.fromEntries(Object.keys(rows[0]).map((k) => [k, rows.map((r) => r[k])]));
// Tolerances, absolute (every quantity is a probability or a change in one, below 1 in size).
// hand: R's polr / multinom estimates agree with Tally's to about 3e-8 (r.test.mjs), the rest is
// written out from formulas, so 1e-6 on estimates and SEs. pkg: marginaleffects and emmeans take
// polr's covariance from optim's differenced Hessian (SEs off by up to 1e-5; r.test.mjs) and
// difference numerically: 1e-6 on estimates, 3e-5 on SEs.
const TOL = { hand: 1e-6, pkgEst: 1e-6, pkgSe: 3e-5 };
const worst = {};
function cmp(kind, got, want, tol, bad, label) {
  assert.equal(got.length, want.length, label + ' ' + kind + ' length');
  got.forEach((g, i) => { const d = Math.abs(g - want[i]); worst[kind] = Math.max(worst[kind] || 0, d); if (!(d <= tol)) bad.push(`${label} ${kind}[${i}]: got ${g}, R ${want[i]}`); });
}
const flat = (rows, f) => rows.flatMap(f);
const MODELS = [['polr_logit', 'logit'], ['polr_probit', 'probit'], ['multinom', null]];
function fitOf(c, link) {
  const model = { response: 'y', terms: c.terms };
  return link ? ord.fit({ ...model, link }, columns(c.data)) : ord.multinomial(model, columns(c.data));
}

test('predicted probabilities and marginal effects against R (hand route, 1e-6)', () => {
  for (const c of R.cases) for (const [key, link] of MODELS) {
    const h = c[key].hand, f = fitOf(c, link), label = c.id + ' ' + key, bad = [];
    assert.equal(f.ok, true, label);
    cmp('logLik', [f.logLik], [h.logLik], 1e-7, bad, label);
    const pa = ord.predict(f, { at: c.at }), pd = ord.predict(f);
    cmp('predictAt', flat(pa.rows, (r) => r.estimate), h.predictAt.estimate, TOL.hand, bad, label);
    cmp('predictAtSe', flat(pa.rows, (r) => r.se), h.predictAt.se, TOL.hand, bad, label);
    cmp('predictAvg', pd.average.estimate, h.predictAvg.estimate, TOL.hand, bad, label);
    cmp('predictAvgSe', pd.average.se, h.predictAvg.se, TOL.hand, bad, label);
    const ma = ord.margins(f, { at: c.at }), md = ord.margins(f);
    for (const [eAt, eAvg] of ma.effects.map((e, i) => [e, md.effects[i]])) {
      const name = eAt.type === 'slope' ? 'slope' : 'contrast', k = eAt.type === 'slope' ? eAt.variable : eAt.variable + '_' + eAt.to;
      cmp(name + 'At', flat(eAt.rows, (r) => r.estimate), h[name + 'At_' + k].estimate, TOL.hand, bad, label + ' ' + k);
      cmp(name + 'AtSe', flat(eAt.rows, (r) => r.se), h[name + 'At_' + k].se, TOL.hand, bad, label + ' ' + k);
      cmp(name + 'Avg', eAvg.average.estimate, h[name + 'Avg_' + k].estimate, TOL.hand, bad, label + ' ' + k);
      cmp(name + 'AvgSe', eAvg.average.se, h[name + 'Avg_' + k].se, TOL.hand, bad, label + ' ' + k);
    }
    assert.equal(ma.effects.length, Object.keys(h).filter((k) => /^(slope|contrast)At_/.test(k)).length, label + ' number of effects');
    assert.deepEqual(bad, [], label);
  }
  console.log('worst differences (hand):', JSON.stringify(worst));
});

test('against the packages: emmeans at given values, marginaleffects averages (estimates 1e-6, SEs 3e-5)', () => {
  const w = {};
  const c2 = (kind, got, want, tol, bad, label) => { got.forEach((g, i) => { const d = Math.abs(g - want[i]); w[kind] = Math.max(w[kind] || 0, d); if (!(d <= tol)) bad.push(`${label} ${kind}[${i}]: ${g} vs ${want[i]}`); }); };
  for (const c of R.cases) for (const [key, link] of MODELS) {
    const p = c[key].pkg, f = fitOf(c, link), label = c.id + ' ' + key, bad = [];
    const pd = ord.predict(f), md = ord.margins(f);
    c2('est', pd.average.estimate, p.avgPredictions.estimate, TOL.pkgEst, bad, label); c2('se', pd.average.se, p.avgPredictions.se, TOL.pkgSe, bad, label);
    if (p.emmeansAt) {
      const pa = ord.predict(f, { at: c.at });
      p.emmeansAt.forEach((e, k) => { c2('est', pa.rows.map((r) => r.estimate[k]), e.estimate, TOL.pkgEst, bad, label + ' emmeans'); c2('se', pa.rows.map((r) => r.se[k]), e.se, TOL.pkgSe, bad, label + ' emmeans'); });
    }
    for (const e of md.effects) {
      const r = e.type === 'slope' ? Object.values(p['avgSlopes_' + e.variable])[0] : p['avgSlopes_' + e.variable][e.to + ' - ' + e.from];
      assert.ok(r, label + ' ' + e.variable + ' ' + e.to);
      c2('est', e.average.estimate, r.estimate, TOL.pkgEst, bad, label + ' ' + e.variable); c2('se', e.average.se, r.se, TOL.pkgSe, bad, label + ' ' + e.variable);
    }
    assert.deepEqual(bad, [], label);
  }
  console.log('worst differences (packages):', JSON.stringify(w));
});

test('identities: probabilities add to 1, effects to 0; z, P and limits; weights equal repeated rows', () => {
  for (const c of R.cases) for (const [, link] of MODELS) {
    const f = fitOf(c, link), pa = ord.predict(f, { at: c.at, level: 0.9, interval: 'wald' }), ma = ord.margins(f, { at: c.at });
    for (const r of pa.rows) assert.ok(Math.abs(r.estimate.reduce((a, b) => a + b, 0) - 1) < 1e-14);
    const z90 = 1.6448536269514722;
    pa.rows.forEach((r) => r.estimate.forEach((e, k) => { assert.ok(Math.abs(r.lower[k] - (e - z90 * r.se[k])) < 1e-15); }));
    for (const e of ma.effects) {
      for (const r of e.rows) assert.ok(Math.abs(r.estimate.reduce((a, b) => a + b, 0)) < 1e-12);
      assert.ok(Math.abs(e.average.estimate.reduce((a, b) => a + b, 0)) < 1e-12);
      e.average.statistic.forEach((s, k) => assert.ok(Math.abs(s - e.average.estimate[k] / e.average.se[k]) < 1e-12));
    }
    // An average over the rows given equals the average of the rows.
    const J = pa.levels.length; for (let k = 0; k < J; k++) assert.ok(Math.abs(pa.average.estimate[k] - pa.rows.reduce((t, r) => t + r.estimate[k], 0) / pa.rows.length) < 1e-15);
  }
  // Whole-number case weights equal repeated rows (averages over the fit's own data use the weights).
  const c = R.cases[0], d = columns(c.data), n = d.y.length, wt = Array.from({ length: n }, (_, i) => 1 + (i % 3));
  const rep = Object.fromEntries(Object.keys(d).map((k) => [k, d[k].flatMap((v, i) => new Array(wt[i]).fill(v))]));
  for (const link of ['logit', 'probit', null]) {
    const m = { response: 'y', terms: c.terms };
    const a = link ? ord.fit({ ...m, link, weights: 'w' }, { ...d, w: wt }) : ord.multinomial({ ...m, weights: 'w' }, { ...d, w: wt });
    const b = link ? ord.fit({ ...m, link }, rep) : ord.multinomial(m, rep);
    const qa = [ord.predict(a), ...ord.margins(a).effects], qb = [ord.predict(b), ...ord.margins(b).effects];
    qa.forEach((x, i) => x.average.estimate.forEach((v, k) => {
      assert.ok(Math.abs(v - qb[i].average.estimate[k]) < 1e-9, 'weights estimate');
      assert.ok(Math.abs(x.average.se[k] - qb[i].average.se[k]) < 1e-7, 'weights se');
    }));
  }
});

test('units and offsets: x in other units gives the same probabilities and rescaled slopes', () => {
  const c = R.cases.find((k) => k.id === 'B'), d = columns(c.data);
  for (const [scale, shift] of [[1e-4, 0], [1e3, 1e4]]) {
    const d2 = { ...d, x: d.x.map((v) => v * scale + shift) }, at2 = c.at.map((r) => ({ ...r, x: r.x * scale + shift }));
    for (const [, link] of MODELS) {
      const a = fitOf(c, link), b = fitOf({ ...c, data: d2.y.map((_, i) => ({ y: d2.y[i], x: d2.x[i], z: d2.z[i] })) }, link);
      // B has x:x, so the shift changes the coefficients but not the fitted model.
      const pa = ord.predict(a, { at: c.at }), pb = ord.predict(b, { at: at2 });
      pa.rows.forEach((r, i) => r.estimate.forEach((v, k) => { assert.ok(Math.abs(v - pb.rows[i].estimate[k]) < 1e-8); assert.ok(Math.abs(r.se[k] - pb.rows[i].se[k]) < 1e-6); }));
      const sa = ord.margins(a, { variables: ['x'] }).effects[0].average, sb = ord.margins(b, { variables: ['x'] }).effects[0].average;
      sa.estimate.forEach((v, k) => { assert.ok(Math.abs(v - sb.estimate[k] * scale) < 1e-8); assert.ok(Math.abs(sa.se[k] - sb.se[k] * scale) < 1e-6); });
    }
  }
});

test('cluster covariance on request; refusals and errors', () => {
  const c = R.cases[0], d = columns(c.data), n = d.y.length, holder = Array.from({ length: n }, (_, i) => 'h' + (i % 15));
  const f = ord.multinomial({ response: 'y', terms: c.terms, cluster: 'h' }, { ...d, h: holder });
  const pm = ord.predict(f), pc = ord.predict(f, { vcov: 'cluster', interval: 'wald' }), mc = ord.margins(f, { vcov: 'cluster', variables: ['x'] }).effects[0].average;
  assert.deepEqual(pm.average.estimate, pc.average.estimate);
  assert.ok(pc.average.se.some((s, k) => Math.abs(s - pm.average.se[k]) > 1e-6), 'cluster SEs differ');
  const t = 2.1447866879169273; // qt(0.975, 14): t on G - 1 = 14 df
  pc.average.se.forEach((s, k) => assert.ok(Math.abs(pc.average.upper[k] - (pc.average.estimate[k] + t * s)) < 1e-12));
  mc.p.forEach((p, k) => assert.ok(p > 0 && p <= 1 && Number.isFinite(mc.statistic[k])));
  const g = fitOf(c, 'logit');
  assert.throws(() => ord.predict(g, { vcov: 'cluster' }), /cluster/);
  assert.throws(() => ord.predict(g, { at: [{ x: 1 }] }), /"g" is missing/);
  assert.throws(() => ord.predict(g, { at: [{ x: 1, g: 'd' }] }), /not among its levels/);
  assert.throws(() => ord.margins(g, { variables: ['w'] }), /not a predictor/);
  assert.throws(() => ord.predict({ ok: true }), /fitted model/);
  assert.throws(() => ord.predict(g, { level: 1 }), /level/);
  const b = fitOf(R.cases.find((k) => k.id === 'B'), 'logit');
  assert.throws(() => ord.predict(b, { at: [{ x: 1e308, z: 0 }] }), /not finite/); // x:x overflows (review round 1)
  // Limits beyond 0..1 are flagged: far out in x the probability of the top category is near 1.
  const edge = ord.predict(b, { at: [{ x: 1, z: 0 }, { x: 40, z: 5 }], level: 0.999, interval: 'wald' }).rows;
  edge.forEach((r) => r.beyondRange.forEach((f, k) => assert.equal(f, r.lower[k] < 0 || r.upper[k] > 1)));
  assert.ok(edge.some((r) => r.beyondRange.some(Boolean)), 'some limit passes 0 or 1');
  // A deliberate error is caught: a probit fit's probabilities differ from the logit fit's at the same rows.
  const pl = ord.predict(g, { at: c.at }).rows[0].estimate, pp = ord.predict(fitOf(c, 'probit'), { at: c.at }).rows[0].estimate;
  assert.ok(pl.some((v, k) => Math.abs(v - pp[k]) > 1e-3));
});

test('a cubic in x: the slope equals a Richardson derivative of the predicted probability (1e-8)', () => {
  const c = R.cases.find((k) => k.id === 'B'), d = columns(c.data);
  for (const link of ['logit', 'probit', null]) {
    const m = { response: 'y', terms: ['x', 'x:x', 'x:x:x', 'z'] }, f = link ? ord.fit({ ...m, link }, d) : ord.multinomial(m, d);
    assert.equal(f.ok, true);
    const e = ord.margins(f, { at: c.at, variables: ['x'] }).effects[0];
    const P = (dx) => ord.predict(f, { at: c.at.map((r) => ({ ...r, x: r.x + dx })) }).rows;
    const D = (h) => { const a = P(h), b = P(-h); return a.map((r, i) => r.estimate.map((v, k) => (v - b[i].estimate[k]) / (2 * h))); };
    const d1 = D(1e-3), d2 = D(5e-4), rich = d2.map((r, i) => r.map((v, k) => (4 * v - d1[i][k]) / 3));
    e.rows.forEach((r, i) => r.estimate.forEach((v, k) => assert.ok(Math.abs(v - rich[i][k]) < 1e-8, `${link} row ${i} cat ${k}: ${v} vs ${rich[i][k]}`)));
  }
});
