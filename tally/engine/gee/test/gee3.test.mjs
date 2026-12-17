// engine/gee round 3: case (prior) weights, QIC / QICu / CIC (Pan 2001) and step-halving with the safe start.
// References: test/refs-gee3.json from test/make_refs_gee3.R (R 4.3.3, geepack 1.3.13, gee 4.13; seeds 20261121 and the
// halving search). Tolerances, relative with a 1e-12 floor: coefficients 1e-7, everything else 1e-6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGee } from '../gee.mjs';
import { createGlm } from '../../glm/glm.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('refs-gee3.json'), 'utf8')).cases;
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist();
const gee = createGee({ la, dist }), glm = createGlm({ la, dist });
const close = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const closeAll = (got, want, rel, what) => (Array.isArray(want) ? want.forEach((w, i) => closeAll(got[i], w, rel, `${what}[${i}]`)) : close(got, want, rel, what));
const modelOf = (c) => ({ response: 'y', terms: [['arm'], ['x']], cluster: 'id', family: c.family, link: c.link, correlation: c.correlation,
  ...(c.weights ? { weights: 'w' } : {}), ...(c.trials ? { trials: 'n' } : {}) });
const Q = ['qic', 'qicu', 'quasiLikelihood', 'cic'];

test('the reference file holds the 18 cases', () => assert.equal(R.length, 18));

for (const c of R) {
  test(`GEE ${c.id}: against base R, geepack${c.gee ? ' and gee' : ''}`, () => {
    const f = gee.fit(modelOf(c), c.data);
    assert.ok(f.ok, f.reason);
    const B = c.baseR;
    closeAll(f.coefficients, B.coefficients, 1e-7, 'coefficients (base R)');
    close(f.alpha, B.alpha, 1e-6, 'alpha'); close(f.dispersion, B.dispersion, 1e-6, 'dispersion');
    closeAll(f.covNaive, B.covNaive, 1e-6, 'naive'); closeAll(f.covLZ, B.covLZ, 1e-6, 'LZ'); closeAll(f.covMD, B.covMD, 1e-6, 'MD');
    closeAll(f.se, B.se, 1e-6, 'SE'); assert.equal(f.df, B.df); closeAll(f.pValues, B.p, 1e-6, 'P'); closeAll(f.lower, B.lower, 1e-6, 'lower'); closeAll(f.upper, B.upper, 1e-6, 'upper');
    for (const k of Q) close(f[k], B[k], 1e-6, k + ' (base R, Pan 2001)');
    assert.equal(f.halvings, B.halvings, 'halvings'); // the same safe start and the same halving rule
    closeAll(f.coefficients, c.geepack.coefficients, 1e-7, 'coefficients (geepack)'); closeAll(f.covLZ, c.geepack.covLZ, 1e-6, 'LZ (geepack)');
    if (c.gee) {
      closeAll(f.coefficients, c.gee.coefficients, 1e-7, 'coefficients (gee)'); close(f.alpha, c.gee.alpha, 1e-6, 'alpha (gee)');
      close(f.dispersion, c.gee.scale, 1e-6, 'scale (gee)'); closeAll(f.covLZ, c.gee.robust, 1e-6, 'LZ (gee)'); closeAll(f.covNaive, c.gee.naive, 1e-6, 'naive (gee)');
    }
    assert.equal(f.weights, c.weights); assert.equal(f.validated, 'reference');
    for (const k of Q) assert.ok(!f.unvalidated.includes(k), k);
  });
}

// geepack::QIC differs from Pan 2001 in its scaling: its Q is not divided by the dispersion, its CIC divides by the
// dispersion with N (not N - p), and it leaves out the prior weights. On unweighted independence fits (where its
// independence refit is the fit itself) its numbers follow from the engine's by exactly those factors; gamma is left
// out (geepack's gamma quasi-likelihood is a different expression).
test('QIC: the engine\'s Q, CIC and p reproduce geepack::QIC on unweighted independence fits, up to its scaling', () => {
  const cases = R.filter((c) => c.correlation === 'independence' && !c.weights && c.family !== 'gamma');
  assert.equal(cases.length, 3);
  for (const c of cases) {
    const f = gee.fit(modelOf(c), c.data), [qic, qicu, q, cic] = c.geepack.qicRaw;
    const qG = f.quasiLikelihood * f.dispersion, cicG = f.cic * f.n / (f.n - f.p);
    close(qG, q, 1e-6, c.id + ' Q'); close(cicG, cic, 1e-6, c.id + ' CIC');
    close(-2 * qG + 2 * cicG, qic, 1e-6, c.id + ' QIC'); close(-2 * qG + 2 * f.p, qicu, 1e-6, c.id + ' QICu');
  }
});

test('weights: all 1 equals no weights; bad weights are refused; validated scope', () => {
  const c = R.find((x) => x.id === 'pois.w.exchangeable'), m = modelOf(c), d = c.data;
  const a = gee.fit({ ...m, weights: 'one' }, { ...d, one: d.y.map(() => 1) }), b = gee.fit({ ...m, weights: undefined }, d);
  assert.ok(a.ok && b.ok); closeAll(a.coefficients, b.coefficients, 1e-12, 'coefficients'); closeAll(a.covMD, b.covMD, 1e-10, 'MD'); close(a.qic, b.qic, 1e-10, 'QIC');
  for (const bad of [0, -1, NaN, Infinity]) assert.throws(() => gee.fit(m, { ...d, w: d.w.map((v, i) => (i === 3 ? bad : v)) }), TypeError, String(bad));
  assert.throws(() => gee.fit(m, { ...d, w: d.w.slice(1) }), TypeError);
  const at = (extra) => { const f = gee.fit({ ...m, ...extra }, d); assert.ok(f.ok, f.reason); return f; };
  assert.deepEqual(at({ correlation: 'ar1' }).unvalidatedBecause, ['weights-ar1']);
  assert.deepEqual(at({ alpha: 0.1 }).unvalidatedBecause, ['alpha-fixed']);
  assert.deepEqual(at({ dispersion: 'fixed' }).unvalidatedBecause, ['dispersion-fixed']);
  const g = R.find((x) => x.id === 'gamma.w.exchangeable'), gi = gee.fit({ ...modelOf(g), link: 'inverse' }, g.data);
  assert.ok(gi.ok, gi.reason); assert.deepEqual(gi.unvalidatedBecause, ['weights-inverse']); // weighted R cases use identity, logit and log only
  for (const k of Q) assert.ok(at({ correlation: 'ar1' }).unvalidated.includes(k) && at({ alpha: 0.1 }).unvalidated.includes(k), k);
});

test('QIC: QICu = -2Q + 2p and QIC = -2Q + 2 CIC on every case', () => {
  for (const c of R) {
    const f = gee.fit(modelOf(c), c.data);
    close(f.qicu, -2 * f.quasiLikelihood + 2 * f.p, 1e-12, 'QICu'); close(f.qic, -2 * f.quasiLikelihood + 2 * f.cic, 1e-12, 'QIC');
  }
});

test('step-halving: the inverse-link start falls back to the intercept, halves into range, and agrees with R', () => {
  const c = R.find((x) => x.id === 'gamma.inverse.halving.exchangeable');
  assert.equal(c.baseR.start, 'intercept');
  const f = gee.fit(modelOf(c), c.data);
  assert.ok(f.ok && f.halvings > 0);
  // With an offset (or no intercept column) there is no safe start: refused, not guessed.
  assert.equal(gee.fit({ ...modelOf(c), offset: 'z' }, { ...c.data, z: c.data.y.map(() => 0) }).reason, 'no-valid-step');
});

test('step-halving under independence (quasi-deviance rise) converges to the GLM estimate', () => {
  // Seeded data (Park-Miller, seed 4) on which a full Fisher step raises the Poisson quasi-deviance.
  let s = 4; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const x = [], id = [];
  for (let i = 0; i < 40; i++) { const v = Math.round((rnd() * 6 - 3) * 1000) / 1000; x.push(v); id.push(i % 10); rnd(); }
  const y = x.map((v) => Math.floor(-Math.log(rnd()) * Math.exp(1 + 1.2 * v)));
  const f = gee.fit({ response: 'y', terms: [['x']], cluster: 'id', family: 'poisson', correlation: 'independence', dispersion: 'fixed' }, { x, y, id });
  const g = glm.fit({ response: 'y', terms: [['x']], family: 'poisson' }, { x, y });
  assert.ok(f.ok && f.halvings > 0, String(f.halvings));
  closeAll(f.coefficients, g.coefficients, 1e-7, 'coefficients (../glm)');
});

test('step-halving: the quasi-deviance rule does not depend on the units of the response (-2Q near 0)', () => {
  // Review round 1: with a tolerance relative to -2Q, a gamma response scaled so that -2Q is about 0 never converged.
  // For the gamma log link, scaling y by k leaves -y/mu alone and shifts -2Q by 2 sum w log k: k = exp(Qraw / sum w) gives 0.
  const c = R.find((x) => x.id === 'gamma.w.independence'), m = modelOf(c), d = c.data, f0 = gee.fit(m, d);
  const k = Math.exp(f0.quasiLikelihood * f0.dispersion / d.w.reduce((a, b) => a + b, 0));
  for (const kk of [k, k * (1 - 1e-12), k * (1 - 1e-9), k * (1 - 1e-8), k * (1 - 1e-7)]) {
    const f = gee.fit(m, { ...d, y: d.y.map((v) => v * kk) });
    assert.ok(f.ok, f.reason); assert.equal(f.halvings, 0, String(kk));
    close(f.coefficients[0], f0.coefficients[0] + Math.log(kk), 1e-9, 'intercept'); closeAll(f.coefficients.slice(1), f0.coefficients.slice(1), 1e-7, 'slopes');
  }
});
