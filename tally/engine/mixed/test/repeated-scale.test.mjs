// Repeated measures with covariates on very different scales (1e-6 to 1e10) against mmrm (Kenward-Roger linear)
// and nlme gls (numbers only, no code taken): repeated-scale-refs.json from make-repeated-scale-refs.R (R 4.3.3,
// mmrm 0.3.19 with an nlminb polish, nlme 3.1-164). gls corSymm (unstructured) stops about 1e-5 short of the
// optimum, so for unstructured only its log-likelihood is used.
// Each fit is also checked against the same fit at unit scale, converted (coefficients and SE by the scale,
// the REML criterion by 2 log(scale) per scaled column; theta, df and p unchanged). Run: npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createRepeated } from '../repeated.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('repeated-scale-refs.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
// Every least-squares rank found inside the fit, to check that none is lost to column scale.
const ranks = [];
const spy = { ...la, lstsq: (X, y, o) => { const r = la.lstsq(X, y, o); ranks.push(r.rank); return r; } };
const rep = createRepeated({ la: spy, dist });

const STRUCTS = ['unstructured', 'ar1', 'compound-symmetry'];
const model = st => ({ response: 'y', terms: ['base', 'z', 'arm', 'visit', 'arm:visit'],
  repeated: { subject: 'id', time: 'visit', structure: st, levels: R.levels } });
const dataAt = s => ({ ...R.data, base: R.data.base.map(v => v * s.base), z: R.data.z.map(v => v * s.z) });
const colScale = s => R.names.map(nm => (nm === 'base' ? s.base : nm === 'z' ? s.z : 1));
function checker(label) {
  const out = []; let count = 0;
  const near = (name, got, want, rel, abs = 0) => { count++; if (!(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want))) out.push(`${label} ${name}: got ${got}, expected ${want}`); };
  return { near, done: () => { assert.deepEqual(out, []); assert.ok(count > 0); } };
}
const unit = Object.fromEntries(STRUCTS.map(st => [st, rep.fit(model(st), dataAt({ base: 1, z: 1 }))]));

for (const c of R.cases) for (const st of STRUCTS) {
  const s = c.scale, ref = c[st], mm = c[st + ':mmrm'];
  test(`${st}, base x ${s.base}, z x ${s.z}: against mmrm and nlme gls (1e-6) and the unit-scale fit (1e-9)`, () => {
    assert.ok(ref && mm, 'R references present');
    ranks.length = 0;
    const f = rep.fit(model(st), dataAt(s));
    assert.equal(f.ok, true, JSON.stringify(f));
    assert.deepEqual(f.names, R.names); assert.deepEqual(f.aliased, []);
    // full-rank design: no least-squares step inside the fit may report a lost rank (start values, aliasing)
    assert.deepEqual(ranks, ranks.map(() => R.names.length), 'ranks ' + ranks.join(','));
    const k = checker(`${st} ${s.base}/${s.z}`), u = unit[st], d = colScale(s), p = d.length;
    // mmrm, then nlme gls: coefficient error judged against its SE (the natural scale of each coefficient)
    for (let j = 0; j < p; j++) {
      const o = mm.one[j], t = f.tests[j];
      k.near(`coef[${j}] vs mmrm`, f.coefficients[j], mm.coefficients[j], 1e-6, 1e-6 * mm.seUnadj[j]);
      k.near(`se[${j}] vs mmrm`, f.se[j], mm.seUnadj[j], 1e-6);
      k.near(`seAdj[${j}] vs mmrm`, f.seAdj[j], o.se, 1e-6);
      k.near(`KR df[${j}] vs mmrm`, t.df, o.df, 1e-6); k.near(`KR t[${j}] vs mmrm`, t.t, o.t, 1e-6, 1e-6);
      k.near(`KR p[${j}] vs mmrm`, t.p, o.p, 1e-6, 1e-9);
    }
    k.near('-2 REML logLik vs mmrm', f.criterion, mm.m2logLik, 1e-6, 1e-6);
    mm.Sigma.flat().forEach((v, i) => k.near(`Sigma[${i}] vs mmrm`, f.covariance.flat()[i], v, 1e-6, 1e-9));
    k.near('-2 REML logLik vs gls', f.criterion, ref.m2logLik, 1e-6, 1e-6);
    if (st !== 'unstructured') {
      for (let j = 0; j < p; j++) {
        k.near(`coef[${j}] vs gls`, f.coefficients[j], ref.coefficients[j], 1e-6, 1e-6 * ref.se[j]);
        k.near(`se[${j}] vs gls`, f.se[j], ref.se[j], 1e-6);
      }
      ref.Sigma.flat().forEach((v, i) => k.near(`Sigma[${i}] vs gls`, f.covariance.flat()[i], v, 1e-6, 1e-9));
    }
    // the unit-scale fit, converted
    const shift = d.reduce((a, v) => a + 2 * Math.log(v), 0);
    k.near('criterion vs unit', f.criterion, u.criterion + shift, 1e-9, 1e-9);
    f.theta.forEach((v, i) => k.near(`theta[${i}] vs unit`, v, u.theta[i], 1e-9, 1e-9));
    for (let j = 0; j < p; j++) {
      k.near(`coef[${j}] vs unit`, f.coefficients[j] * d[j], u.coefficients[j], 1e-9, 1e-9 * u.se[j]);
      k.near(`se[${j}] vs unit`, f.se[j] * d[j], u.se[j], 1e-9);
      k.near(`seAdj[${j}] vs unit`, f.seAdj[j] * d[j], u.seAdj[j], 1e-9);
      const t = f.tests[j], tu = u.tests[j];
      assert.equal(t.ok, true); assert.equal(t.method, tu.method);
      k.near(`t[${j}] vs unit`, t.t, tu.t, 1e-9, 1e-9);
      k.near(`df[${j}] vs unit`, t.df, tu.df, 1e-9);
      k.near(`p[${j}] vs unit`, t.p, tu.p, 1e-9, 1e-12);
    }
    rep.anova(f).forEach((a, i) => {
      const b = rep.anova(u)[i];
      assert.equal(a.ok, true, JSON.stringify(a));
      k.near(`anova ${a.term} F`, a.F, b.F, 1e-9); k.near(`anova ${a.term} ddf`, a.ddf, b.ddf, 1e-9); k.near(`anova ${a.term} p`, a.p, b.p, 1e-9, 1e-12);
    });
    k.done();
  });
}

// Several-row tests on [base, armB]: Kenward-Roger is scale-free (same F and df at every scale). Satterthwaite
// and the empirical (Bell-McCaffrey) df split L Phi L' by its eigenvalues in the units of the coefficients;
// with base near 1e8 their ratio passes the precision of the split, so both refuse by name
// ('contrast-scale-too-wide'), never 'contrast-not-estimable' or a number. mmrm df_md drops a row there itself,
// so there is no reference beyond this; a more precise split would change these expectations.
test('several-row tests on columns of very different scale: Kenward-Roger unchanged, Satterthwaite refuses by name', () => {
  const rows = [R.names.map(nm => +(nm === 'base')), R.names.map(nm => +(nm === 'armB'))];
  const at = (s, vcov) => rep.fit({ ...model('unstructured'), vcov }, dataAt({ base: s, z: 1 }));
  const kr1 = rep.test(at(1), rows), k = checker('two-row');
  assert.equal(kr1.ok, true); assert.equal(kr1.method, 'kenward-roger');
  for (const s of [1e-6, 1e8, 1e10]) {
    const r = rep.test(at(s), rows);
    assert.equal(r.method, 'kenward-roger'); k.near(`KR F at ${s}`, r.F, kr1.F, 1e-9); k.near(`KR ddf at ${s}`, r.ddf, kr1.ddf, 1e-9);
  }
  k.done();
  assert.equal(rep.test(at(1), rows, { df: 'satterthwaite' }).ok, true);
  assert.equal(rep.test(at(1, 'empirical'), rows).ok, true);
  for (const s of [1e8, 1e10]) {
    assert.deepEqual(rep.test(at(s), rows, { df: 'satterthwaite' }), { ok: false, reason: 'contrast-scale-too-wide' });
    assert.deepEqual(rep.test(at(s, 'empirical'), rows), { ok: false, reason: 'contrast-scale-too-wide' });
  }
});
