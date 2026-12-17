// Repeated measures, third block: ante-dependence, covariances separate by group, empirical (sandwich)
// covariances, the size warning. Reference numbers only (no code taken): repeated3-refs.json from
// make-repeated3-refs.R (R 4.3.3, mmrm with an nlminb polish). Sets A and B data: repeated-refs.json.
// Run: npm test (from tally/engine/mixed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createRepeated } from '../repeated.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('repeated3-refs.json'), 'utf8'));
const R0 = JSON.parse(readFileSync(here('repeated-refs.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const rep = createRepeated({ la, dist });

function checker(label) {
  const out = []; let count = 0;
  const near = (name, got, want, rel, abs = 1e-9) => { count++; if (!(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want))) out.push(`${label} ${name}: got ${got}, expected ${want} (rel ${rel})`); };
  const nearAll = (name, got, want, rel, abs) => want.flat(2).forEach((w, i) => near(`${name}[${i}]`, got.flat(2)[i], w, rel, abs));
  return { near, nearAll, done: () => { assert.deepEqual(out, []); return count; } };
}
const dataOf = set => (set === 'D' ? R.sets.D.data : R0.sets[set].data);
const termsOf = { A: ['base', 'arm', 'visit', 'arm:visit'], B: ['arm', 'visit'], D: ['base', 'arm', 'visit', 'arm:visit'] };
const modelOf = (set, cname, extra = {}) => {
  const [structure, group] = cname.split('|');
  return { response: 'y', terms: termsOf[set], ...extra, repeated: { subject: 'id', time: 'visit', structure, group, levels: R.sets[set].levels } };
};
const fitOk = (model, data) => { const f = rep.fit(model, data); assert.equal(f.ok, true, JSON.stringify(f)); return f; };
const unit = (p, j) => { const r = new Array(p).fill(0); r[j] = 1; return r; };
const multi = (p, cols) => cols.map(j => unit(p, j));
let total = 0;

for (const set of Object.keys(R.sets)) for (const cname of Object.keys(R.sets[set].cases)) {
  test(`set ${set}, ${cname}: REML, Kenward-Roger (both), Satterthwaite, ML against mmrm`, () => {
    const c = R.sets[set].cases[cname], k = checker(`${set}/${cname}`), data = dataOf(set), rel = 1e-6;
    const f = fitOk(modelOf(set, cname), data), f2 = fitOk(modelOf(set, cname, { kenwardRoger: 'second-order' }), data);
    const fm = fitOk(modelOf(set, cname, { method: 'ML' }), data), p = f.names.length;
    assert.deepEqual(f.names, R.sets[set].names);
    k.nearAll('coefficients', f.coefficients, c.coefficients, rel, 1e-8);
    k.nearAll('se', f.se, c.seUnadj, rel, 1e-10);
    k.nearAll('vcovAdj', f.vcovAdj, c.vcovAdj, rel, 1e-9);
    k.nearAll('vcovAdj second-order', f2.vcovAdj, c.vcovAdj2, rel, 1e-10);
    k.nearAll('Sigma', f.groups.map(g => g.covariance), Array.isArray(c.Sigma) ? c.Sigma : Object.values(c.Sigma), rel, 1e-9);
    k.near('REML criterion', f.criterion, c.m2logLikREML, 1e-9);
    k.near('ML criterion', fm.criterion, c.m2logLikML, 1e-9);
    k.nearAll('ML coefficients', fm.coefficients, c.mlCoefficients, rel, 1e-8);
    for (const [tag, ff, opts] of [['kr', f, {}], ['kr2', f2, {}], ['sat', f, { df: 'satterthwaite' }]]) {
      c[tag].one.forEach((o, j) => {
        const r = rep.test(ff, [unit(p, j)], opts);
        assert.equal(r.ok, true);
        k.near(`${tag} df[${j}]`, r.ddf, o.df, rel); k.near(`${tag} t^2[${j}]`, r.F, o.t * o.t, rel, 1e-10);
      });
      const r = rep.test(ff, multi(p, c.multiCols), opts);
      k.near(`${tag} multi F`, r.F, c[tag].multi.F, rel); k.near(`${tag} multi ddf`, r.ddf, c[tag].multi.ddf, rel); k.near(`${tag} multi p`, r.p, c[tag].multi.p, rel, 1e-12);
    }
    for (const [tag, kind] of [['empirical', 'empirical'], ['biasReduced', 'empirical-bias-reduced']]) {
      if (!c[tag]) continue;
      const fe = fitOk(modelOf(set, cname, { vcov: kind }), data);
      k.nearAll(`${tag} vcov`, fe.vcovEmpirical, c[tag].vcov, rel, 1e-11);
      c[tag].one.forEach((o, j) => {
        const r = rep.test(fe, [unit(p, j)]);
        assert.equal(r.method, 'satterthwaite-empirical');
        k.near(`${tag} se[${j}]`, fe.seEmpirical[j], o.se, rel, 1e-10); k.near(`${tag} df[${j}]`, r.ddf, o.df, rel); k.near(`${tag} t^2[${j}]`, r.F, o.t * o.t, rel, 1e-10);
        k.near(`${tag} tests[${j}].se`, fe.tests[j].se, o.se, rel, 1e-10);
      });
      const r = rep.test(fe, multi(p, c.multiCols));
      k.near(`${tag} multi F`, r.F, c[tag].multi.F, rel); k.near(`${tag} multi ddf`, r.ddf, c[tag].multi.ddf, rel); k.near(`${tag} multi p`, r.p, c[tag].multi.p, rel, 1e-12);
    }
    total += k.done();
  });
}

test('exact gradient and Hessian with groups and ante-dependence (REML and ML)', () => {
  const k = checker('derivatives');
  for (const [set, cname, method] of [['D', 'unstructured|arm', 'REML'], ['D', 'antedependence-heterogeneous|arm', 'ML'], ['A', 'antedependence', 'REML'], ['B', 'antedependence-heterogeneous', 'REML']]) {
    const f = fitOk(modelOf(set, cname, { method }), dataOf(set)), x0 = f.theta.map((v, i) => v + 0.1 * Math.cos(i + 1));
    const at = x => rep.criterionAt(f, x), e0 = at(x0), K = x0.length;
    const rich = (fn, i) => { const d = h => { const a = x0.slice(), b = x0.slice(); a[i] += h; b[i] -= h; return (fn(a) - fn(b)) / (2 * h); }; return (4 * d(1e-4) - d(2e-4)) / 3; };
    for (let i = 0; i < K; i++) {
      k.near(`${cname} g[${i}]`, e0.gradient[i], rich(x => at(x).criterion, i), 1e-6, 1e-6);
      for (let j = 0; j < K; j++) k.near(`${cname} H[${i}][${j}]`, e0.hessian[i][j], rich(x => at(x).gradient[j], i), 1e-5, 1e-5);
    }
  }
  total += k.done();
});

test('groups: one group equals the ungrouped fit; refusals; group names', () => {
  const d = R.sets.D.data, one = { ...d, all: d.id.map(() => 'x') };
  const f = fitOk(modelOf('D', 'unstructured'), d), g = fitOk(modelOf('D', 'unstructured|all'), one);
  const k = checker('one group');
  k.nearAll('coefficients', g.coefficients, f.coefficients, 1e-9, 1e-12); k.nearAll('vcovAdj', g.vcovAdj, f.vcovAdj, 1e-8, 1e-12);
  total += k.done();
  assert.equal(g.covariance, null); assert.equal(g.groups[0].group, 'x'); assert.equal(f.groups[0].group, null);
  const fg = fitOk(modelOf('D', 'unstructured|arm'), d);
  assert.deepEqual(fg.groups.map(x => x.group), ['A', 'B']); assert.equal(fg.thetaNames[0], 'A:logScale1');
  // a group whose subjects never reach the last visit; a subject in two groups
  const cut = { ...d, arm: d.arm.slice() }, keep = d.id.map((_, i) => !(d.arm[i] === 'B' && d.visit[i] === 'V4'));
  const sel = o => Object.fromEntries(Object.entries(o).map(([key, v]) => [key, v.filter((_, i) => keep[i])]));
  assert.deepEqual(rep.fit(modelOf('D', 'unstructured|arm'), sel(cut)), { ok: false, reason: 'visit-not-observed', subject: undefined, visit: 'V4', group: 'B' });
  cut.arm[0] = cut.arm[0] === 'A' ? 'B' : 'A';
  assert.equal(rep.fit(modelOf('D', 'unstructured|arm'), cut).reason, 'group-varies-within-subject');
  assert.throws(() => rep.fit(modelOf('D', 'unstructured', { vcov: 'sandwich' }), d), /vcov must be/);
  const fe = fitOk(modelOf('D', 'unstructured', { vcov: 'empirical' }), d);
  assert.throws(() => rep.test(fe, [unit(fe.names.length, 1)], { df: 'kenward-roger' }), /empirical vcov/);
  assert.throws(() => rep.fit({ ...modelOf('A', 'antedependence'), repeated: { subject: 'id', time: 'visit', structure: 'antedependence' } }, R0.sets.A.data), /needs repeated.levels/);
});

test('size: work per Newton step, the slow flag, and the same object before and after the fit', () => {
  const d = R.sets.D.data, s = rep.size(modelOf('D', 'unstructured|arm'), d), f = fitOk(modelOf('D', 'unstructured|arm'), d);
  assert.equal(s.ok, true); assert.equal(s.slow, false); assert.equal(s.work, f.size.work); assert.ok(s.work > 0);
  // 12 visits, 400 subjects, every visit pattern different: over the threshold without fitting.
  const big = { id: [], visit: [], arm: [], y: [] };
  for (let i = 0; i < 400; i++) for (let v = 1; v <= 12; v++) if (v === 1 || ((i >> (v % 9)) & 1) || v === 12) { big.id.push('s' + i); big.visit.push(v); big.arm.push(i % 2 ? 'A' : 'B'); big.y.push(Math.sin(i * v)); }
  assert.equal(rep.size({ response: 'y', terms: ['arm'], repeated: { subject: 'id', time: 'visit', structure: 'unstructured' } }, big).slow, true);
});

test('count of reference values checked', () => { assert.ok(total > 1000, String(total)); console.log('repeated3: values checked', total); });
