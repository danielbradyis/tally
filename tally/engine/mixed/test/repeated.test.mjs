// Repeated measures with covariance patterns against reference numbers (numbers only, no code taken):
// repeated-refs.json from make-repeated-refs.R (R 4.3.3, mmrm 0.3.19 with an nlminb polish, nlme 3.1-164 gls).
// Run: npm test (from tally/engine/mixed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createRepeated, STRUCTURES } from '../repeated.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('repeated-refs.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const rep = createRepeated({ la, dist });

function checker(label) {
  const out = []; let count = 0;
  const near = (name, got, want, rel, abs = 1e-9) => { count++; if (!(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want))) out.push(`${label} ${name}: got ${got}, expected ${want} (rel ${rel})`); };
  const nearAll = (name, got, want, rel, abs) => want.flat().forEach((w, i) => near(`${name}[${i}]`, got.flat()[i], w, rel, abs));
  return { near, nearAll, done: () => { assert.deepEqual(out, []); return count; } };
}
const termsOf = { A: ['base', 'arm', 'visit', 'arm:visit'], B: ['arm', 'visit'], C: ['arm', 'visit'] };
const modelOf = (set, st, method, kenwardRoger) => ({ response: 'y', terms: termsOf[set], method, kenwardRoger,
  repeated: { subject: 'id', time: st === 'exponential' ? 't' : 'visit', structure: st, levels: st === 'exponential' ? undefined : R.sets[set].levels } });
const fitOk = (model, data) => { const f = rep.fit(model, data); assert.equal(f.ok, true, JSON.stringify(f)); return f; };
const row = (p, j) => { const r = new Array(p).fill(0); r[j] = 1; return r; };
let total = 0;

for (const set of Object.keys(R.sets)) for (const st of STRUCTURES.filter(s => R.sets[set].cases[s])) { // ante-dependence: repeated3.test.mjs
  test(`set ${set}, ${st}: REML, Kenward-Roger (linear and second-order) and Satterthwaite against mmrm; nlme gls`, () => {
    // Set C has visit correlations near 0.999: the optimum is flat and both programs stop at the rounding of
    // the criterion, so unstructured and heterogeneous Toeplitz agree to 1e-4 there (the rest to 1e-6).
    const S = R.sets[set], c = S.cases[st], k = checker(`${set}/${st}`);
    const rel = set === 'C' && (st === 'unstructured' || st === 'toeplitz-heterogeneous') ? 1e-4 : 1e-6;
    const f = fitOk(modelOf(set, st), S.data), fm = fitOk(modelOf(set, st, 'ML'), S.data), p = f.names.length;
    const f2 = fitOk(modelOf(set, st, 'REML', 'second-order'), S.data);
    assert.equal(f.kenwardRoger, 'linear'); assert.equal(f2.kenwardRoger, 'second-order'); assert.equal(f.kenwardRogerFailed, null);
    k.nearAll('vcovAdj second-order', f2.vcovAdj, c.vcovAdj2, rel, 1e-10);
    assert.deepEqual(f.names, S.names);
    k.nearAll('coefficients', f.coefficients, c.coefficients, rel);
    k.nearAll('se', f.se, c.seUnadj, rel);
    k.nearAll('vcovAdj', f.vcovAdj, c.vcovAdj, rel, 1e-10);
    k.near('-2 REML log-likelihood', f.criterion, c.m2logLikREML, 1e-10);
    if (st === 'exponential') { // mmrm reports the 2-by-2 matrix at unit distance and log variance as theta[0]
      const rho = 1 / (1 + Math.exp(-f.theta[1]));
      k.near('variance', f.covariance[0][0], c.Sigma[0][0], rel); k.near('cov at distance 1', f.covariance[0][0] * rho, c.Sigma[0][1], rel);
      k.near('theta0', 2 * f.theta[0], c.theta[0], rel); k.near('theta1', f.theta[1], c.theta[1], rel);
    } else { k.nearAll('Sigma', f.covariance, c.Sigma, rel); k.nearAll('theta', f.theta, c.theta, Math.max(rel, 1e-5), 1e-7); }
    for (let j = 0; j < p; j++) {
      const kr = rep.test(f, [row(p, j)]), sat = rep.test(f, [row(p, j)], { df: 'satterthwaite' }), o = c.one[j];
      assert.equal(kr.method, 'kenward-roger'); assert.equal(kr.fallback, null); assert.equal(sat.method, 'satterthwaite');
      k.near(`kr.se[${j}]`, f.seAdj[j], o.se, rel); k.near(`kr.df[${j}]`, kr.ddf, o.df, rel); k.near(`kr.t^2[${j}]`, kr.F, o.t * o.t, rel);
      k.near(`sat.df[${j}]`, sat.ddf, o.satDf, rel); k.near(`tests.df[${j}]`, f.tests[j].df, o.df, rel);
      const kr2 = rep.test(f2, [row(p, j)]);
      k.near(`kr2.se[${j}]`, f2.seAdj[j], o.se2, rel); k.near(`kr2.df[${j}]`, kr2.ddf, o.df2, rel); k.near(`kr2.t^2[${j}]`, kr2.F, o.t2 * o.t2, rel);
    }
    const L = c.multiCols.map(j => row(p, j)), mk = rep.test(f, L), ms = rep.test(f, L, { df: 'satterthwaite' });
    const mk2 = rep.test(f2, L);
    for (const [n, got, want] of [['kr', mk, c.kr], ['kr2', mk2, c.kr2], ['sat', ms, c.sat]]) {
      k.near(`${n}.ndf`, got.ndf, want.ndf, 0); k.near(`${n}.ddf`, got.ddf, want.ddf, rel); k.near(`${n}.F`, got.F, want.F, rel); k.near(`${n}.p`, got.p, want.p, 1e-5, 1e-12);
    }
    k.near('-2 ML log-likelihood', fm.criterion, c.m2logLikML, 1e-10);
    k.nearAll('ML coefficients', fm.coefficients, c.mlCoefficients, rel);
    if (c.nlmeREML) { // nlme stops at a looser tolerance: log-likelihood 1e-9, matrices 2e-4
      k.near('nlme REML logLik', f.logLik, c.nlmeREML.logLik, 1e-9); k.near('nlme ML logLik', fm.logLik, c.nlmeML.logLik, 1e-9);
      k.near('nlme ML AIC', fm.aic, c.nlmeML.aic, 1e-9);
      k.nearAll('nlme coefficients', f.coefficients, c.nlmeREML.coefficients, 1e-5, 1e-5);
      if (st !== 'exponential') k.nearAll('nlme Sigma', f.covariance, c.nlmeREML.Sigma, set === 'C' ? 2e-3 : 2e-4);
    }
    total += k.done();
  });
}

// Richardson finite differences of the criterion and gradient at a point away from the optimum.
test('exact gradient and Hessian against finite differences (REML and ML)', () => {
  const k = checker('derivatives');
  for (const [set, st, method] of [['A', 'unstructured', 'REML'], ['B', 'ar1-heterogeneous', 'REML'], ['A', 'compound-symmetry-heterogeneous', 'ML'], ['B', 'toeplitz', 'REML'], ['A', 'exponential', 'ML']]) {
    const f = fitOk(modelOf(set, st, method), R.sets[set].data), x0 = f.theta.map((v, i) => v + 0.1 * Math.cos(i + 1));
    const at = x => rep.criterionAt(f, x), e0 = at(x0), K = x0.length;
    const rich = (fn, i) => { const d = h => { const a = x0.slice(), b = x0.slice(); a[i] += h; b[i] -= h; return (fn(a) - fn(b)) / (2 * h); }; return (4 * d(1e-4) - d(2e-4)) / 3; };
    for (let i = 0; i < K; i++) {
      k.near(`${st} g[${i}]`, e0.gradient[i], rich(x => at(x).criterion, i), 1e-6, 1e-6);
      for (let j = 0; j < K; j++) k.near(`${st} H[${i}][${j}]`, e0.hessian[i][j], rich(x => at(x).gradient[j], i), 1e-5, 1e-5);
    }
  }
  total += k.done();
});

test('the order of the rows does not matter; numeric visits are put in numeric order', () => {
  const S = R.sets.A, n = S.data.y.length, perm = Array.from({ length: n }, (_, i) => (i * 37) % n);
  assert.equal(new Set(perm).size, n);
  const shuffled = Object.fromEntries(Object.entries(S.data).map(([key, v]) => [key, perm.map(i => v[i])]));
  const a = fitOk(modelOf('A', 'unstructured'), S.data), b = fitOk(modelOf('A', 'unstructured'), shuffled);
  const k = checker('order');
  k.nearAll('coefficients', b.coefficients, a.coefficients, 1e-9); k.near('criterion', b.criterion, a.criterion, 1e-12);
  const c = fitOk({ ...modelOf('A', 'ar1'), repeated: { subject: 'id', time: 'vi', structure: 'ar1' } }, shuffled);
  assert.deepEqual(c.visits, ['1', '2', '3', '4']);
  k.near('ar1 by numeric visit', c.criterion, R.sets.A.cases.ar1.m2logLikREML, 1e-10);
  total += k.done();
});

test('the units of the response do not matter (mol/L, or a million times larger)', () => {
  const S = R.sets.B, k = checker('units');
  for (const st of ['unstructured', 'ar1', 'exponential']) {
    const a = fitOk(modelOf('B', st), S.data), p = a.names.length;
    for (const scale of [1e-7, 1e6]) {
      const b = fitOk(modelOf('B', st), { ...S.data, y: S.data.y.map(v => v * scale) });
      k.nearAll(`${st} x${scale} coefficients`, b.coefficients, a.coefficients.map(v => v * scale), 1e-6, 1e-12 * scale);
      k.nearAll(`${st} x${scale} seAdj`, b.seAdj, a.seAdj.map(v => v * scale), 1e-6, 1e-12 * scale);
      k.nearAll(`${st} x${scale} corr`, b.corr, a.corr, 1e-6, 1e-9);
      for (let j = 0; j < p; j++) k.near(`${st} x${scale} df[${j}]`, b.tests[j].df, a.tests[j].df, 1e-6);
    }
  }
  total += k.done();
});

test('boundary: a correlation at -1 is refused, judged on the covariance', () => {
  let seed = 3; const u = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const d = { id: [], v: [], y: [] };
  for (let s = 0; s < 30; s++) { const a = 10 * u(); d.id.push('s' + s, 's' + s); d.v.push(1, 2); d.y.push(a, 20 - a); }
  for (const structure of ['compound-symmetry-heterogeneous', 'compound-symmetry', 'unstructured', 'ar1']) {
    const f = rep.fit({ response: 'y', terms: [], repeated: { subject: 'id', time: 'v', structure } }, d);
    assert.equal(f.ok, false, structure);
    // unstructured approaches -1 only as theta goes to infinity and stops first: either code is honest there
    if (structure === 'unstructured') assert.ok(['boundary', 'no-convergence'].includes(f.reason), f.reason);
    else assert.equal(f.reason, 'boundary', structure);
  }
});

test('the unit of time does not matter for the exponential structure (days, hours, seconds)', () => {
  const k = checker('time units');
  for (const set of ['A', 'B', 'C']) {
    const S = R.sets[set], a = fitOk(modelOf(set, 'exponential'), S.data), p = a.names.length;
    for (const sc of [32, 168, 3600]) {
      const b = fitOk(modelOf(set, 'exponential'), { ...S.data, t: S.data.t.map(v => v * sc) });
      k.near(`${set} x${sc} criterion`, b.criterion, a.criterion, 1e-10);
      k.nearAll(`${set} x${sc} coefficients`, b.coefficients, a.coefficients, 1e-6, 1e-9);
      k.nearAll(`${set} x${sc} seAdj`, b.seAdj, a.seAdj, 1e-6);
      for (let j = 0; j < p; j++) k.near(`${set} x${sc} df[${j}]`, b.tests[j].df, a.tests[j].df, 1e-6);
    }
  }
  total += k.done();
});

test('refusals and bad input', () => {
  const d = { id: ['a', 'a', 'b', 'b', 'c', 'c', 'd'], v: [1, 1, 1, 2, 1, 2, 1], y: [1, 2, 3, 4, 5, 6, 7] };
  const m = s => ({ response: 'y', terms: [], repeated: { subject: 'id', time: 'v', structure: s } });
  assert.equal(rep.fit(m('ar1'), d).reason, 'duplicate-visit');
  assert.equal(rep.fit(m('ar1'), { ...d, v: d.v.map(() => 1) }).reason, 'one-visit');
  assert.equal(rep.fit(m('unstructured'), { id: ['a', 'a', 'b'], v: [1, 2, 1], y: [1, 2, 3] }).reason, 'too-few-rows');
  assert.throws(() => rep.fit(m('banded'), d), /structure must be one of/);
  assert.throws(() => rep.fit({ ...m('exponential'), repeated: { subject: 'id', time: 'w', structure: 'exponential' } }, { ...d, w: d.v.map(String).map(s => 'V' + s) }), /numeric times/);
  assert.throws(() => rep.fit({ ...m('ar1'), random: [{ group: 'id' }] }, d), /random terms/);
  const d2 = { id: ['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd'], v: [1, 2, 1, 2, 1, 2, 1, 2], y: [1, 2, 3, 5, 5, 6, 8, 7] };
  const r = rep.fit({ ...m('ar1'), repeated: { subject: 'id', time: 'v', structure: 'ar1', levels: [1, 2, 3] } }, d2);
  assert.equal(r.reason, 'visit-not-observed'); assert.equal(r.visit, '3');
  assert.throws(() => rep.fit({ ...m('ar1'), kenwardRoger: 'full' }, d), /kenwardRoger must be/); // checked before the fit
  // text visits with no stated order: refused where lags depend on the order, allowed where they do not
  const S = R.sets.A, noLevels = st => ({ ...modelOf('A', st), repeated: { subject: 'id', time: 'visit', structure: st } });
  for (const st of ['ar1', 'ar1-heterogeneous', 'toeplitz', 'toeplitz-heterogeneous']) assert.throws(() => rep.fit(noLevels(st), S.data), /needs repeated.levels/);
  const cs = fitOk(noLevels('compound-symmetry'), S.data);
  assert.ok(Math.abs(cs.criterion - S.cases['compound-symmetry'].m2logLikREML) < 1e-8);
  const ml = fitOk(modelOf('B', 'ar1', 'ML'), R.sets.B.data);
  assert.equal(rep.test(ml, [row(ml.names.length, 1)]).reason, 'ml-fit');
  assert.equal(ml.tests[0].reason, 'ml-fit');
  const f = fitOk(modelOf('B', 'ar1'), R.sets.B.data), an = rep.anova(f);
  assert.deepEqual(an.map(t => t.term), ['arm', 'visit']);
  assert.equal(an[1].ndf, 5);
  assert.ok(Math.abs(an[1].F - R.sets.B.cases.ar1.kr.F) < 1e-6 * R.sets.B.cases.ar1.kr.F);
});

test('count of reference values checked', () => { assert.ok(total > 1500, String(total)); console.log('repeated: values checked', total); });
