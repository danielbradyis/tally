// GEE against reference numbers (statsmodels GEE and an independent NumPy/SciPy computation; numbers only,
// no code taken): refs.json is made by make-refs.py. Run: npm test (from tally/engine/gee).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGlm } from '../../glm/glm.mjs';
import { createGee, MIN_CLUSTERS_FOR_P } from '../gee.mjs';

const here = p => new URL(p, import.meta.url);
const refs = JSON.parse(readFileSync(here('refs.json'), 'utf8')).cases;
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const gee = createGee({ la, dist }), glm = createGlm({ la, dist });

// Tolerances (relative, with a small absolute floor): coefficients 1e-7; covariances, dispersion and the
// working correlation 1e-6; P values and interval limits 1e-6.
const TOL = { coefficients: 1e-7, cov: 1e-6, p: 1e-6 };
const close = (got, want, rel, abs = 1e-10) => Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want);
function misses(label, got, want, rel, out = []) {
  if (Array.isArray(want)) { assert.equal(got.length, want.length, label + ': length'); want.forEach((w, i) => misses(label + '[' + i + ']', got[i], w, rel, out)); }
  else if (!close(got, want, rel)) out.push(`${label}: got ${got}, expected ${want}`);
  return out;
}
const size = (v) => (Array.isArray(v) ? v.reduce((s, x) => s + size(x), 0) : 1);
const fitOf = (c, extra) => { const f = gee.fit({ ...c.model, ...extra }, c.data); assert.equal(f.ok, true, c.id + ': ' + f.reason); return f; };
const byId = (id) => refs.find((c) => c.id === id);
const scale = (M, k) => M.map((r) => r.map((v) => v * k));

test('every reference case: coefficients, dispersion, working correlation, four covariances', () => {
  let values = 0;
  for (const c of refs) {
    const f = fitOf(c), e = c.expect, bad = [];
    misses('coefficients', f.coefficients, e.coefficients, TOL.coefficients, bad);
    misses('dispersion', f.dispersion, e.dispersion, TOL.cov, bad);
    for (const k of ['covNaive', 'covLZ', 'covMD', 'covKC']) if (e[k]) { misses(k, f[k], e[k], TOL.cov, bad); values += size(e[k]); }
    if ('alpha' in e) { misses('alpha', f.alpha, e.alpha, TOL.cov, bad); values += size(e.alpha); }
    values += e.coefficients.length + 1;
    assert.deepEqual(bad, [], c.id + ' (' + c.sources.join(', ') + ')');
  }
  assert.equal(refs.length, 13);
  console.log('reference values checked: ' + values);
});

test('inference rule: MD on t(G - p), LZ times sqrt(G/(G-1)) on t(G - 1), joint F on (q, G - p)', () => {
  for (const c of refs) {
    const f = fitOf(c), e = c.expect, bad = [];
    assert.equal(f.variance, 'MD'); assert.equal(f.df, e.clusters - f.p); assert.equal(f.clusters, e.clusters);
    misses('p', f.pValues, e.pMD, TOL.p, bad); misses('lower', f.lower, e.lowerMD, TOL.p, bad); misses('upper', f.upper, e.upperMD, TOL.p, bad);
    const lz = fitOf(c, { variance: 'LZ' });
    assert.equal(lz.df, e.clusters - 1);
    misses('pLZ', lz.pValues, e.pLZscaled, TOL.p, bad);
    misses('covLZscaled', lz.cov, scale(e.covLZ, e.clusters / (e.clusters - 1)), TOL.cov, bad);
    if (e.covKC) { const kc = fitOf(c, { variance: 'KC' }); assert.equal(kc.df, e.clusters - f.p); misses('covKC', kc.cov, e.covKC, TOL.cov, bad); }
    const rows = [1, 2].map((j) => f.names.map((_, k) => (k === j ? 1 : 0))), w = gee.wald(f, rows);
    assert.equal(w.ok, true); assert.equal(w.df1, 2); assert.equal(w.df2, e.waldMD.df2);
    misses('F', w.statistic, e.waldMD.F, TOL.p, bad); misses('waldP', w.pValue, e.waldMD.p, TOL.p, bad);
    assert.deepEqual(bad, [], c.id);
  }
});

test('estimated dispersion for binomial and Poisson: Pearson chi-squared over N - p, model-based covariance scaled by it', () => {
  let n = 0;
  for (const c of refs) if (c.model.dispersion === 'fixed' && c.expect.pearsonDispersion) {
    const f = fitOf(c, { dispersion: 'estimate' }), e = c.expect, bad = [];
    misses('dispersion', f.dispersion, e.pearsonDispersion, TOL.cov, bad);
    misses('covNaive', f.covNaive, scale(e.covNaive, e.pearsonDispersion), TOL.cov, bad);
    misses('covMD', f.covMD, e.covMD, TOL.cov, bad); // the robust covariance does not depend on the dispersion
    assert.deepEqual(bad, [], c.id); n++;
  }
  assert.ok(n >= 3);
});

test('independence GEE gives the GLM coefficients and model-based errors (library cross-check)', () => {
  for (const id of ['binom.indep', 'pois.exch.offset']) {
    const c = byId(id), m = { ...c.model, correlation: 'independence', dispersion: 'fixed' };
    const f = gee.fit(m, c.data), g = glm.fit({ response: m.response, terms: m.terms, family: m.family, offset: m.offset }, c.data);
    assert.equal(f.ok && g.ok, true);
    assert.deepEqual(misses('b', f.coefficients, g.coefficients, 1e-8).concat(misses('se', f.seNaive, g.se, 1e-7)), []);
  }
});

test('row order does not matter when a time column is given', () => {
  const c = byId('gauss.ar1'), n = c.data.y.length, order = Array.from({ length: n }, (_, i) => (i * 37) % n);
  assert.equal(new Set(order).size, n);
  const shuffled = Object.fromEntries(Object.entries(c.data).map(([k, v]) => [k, order.map((i) => v[i])]));
  const a = fitOf(c), b = gee.fit(c.model, shuffled);
  assert.deepEqual(misses('b', b.coefficients, a.coefficients, 1e-9).concat(misses('cov', b.cov, a.cov, 1e-8), misses('alpha', b.alpha, a.alpha, 1e-9)), []);
});

test('few clusters: no P value or interval below 5 clusters; a joint test of more rows than df is refused', () => {
  const c = byId('gauss.exch'), keep = c.data.id.map((g) => g <= 4);
  const small = Object.fromEntries(Object.entries(c.data).map(([k, v]) => [k, v.filter((_, i) => keep[i])]));
  const f = gee.fit(c.model, small);
  assert.equal(f.ok, true); assert.equal(f.clusters, 4); assert.ok(f.clusters < MIN_CLUSTERS_FOR_P);
  assert.equal(f.inference, false); assert.ok(f.warnings.includes('too-few-clusters'));
  assert.ok(f.pValues.every(Number.isNaN) && f.lower.every(Number.isNaN) && f.upper.every(Number.isNaN) && Number.isNaN(f.df));
  assert.ok(f.coefficients.every(Number.isFinite) && f.se.every(Number.isFinite));
  assert.equal(gee.wald(f, [[0, 1, 0]]).reason, 'too-few-clusters');
  // 6 clusters, 3 coefficients: df 3 with MD; a 3-row test is allowed, and with 5 clusters (df 2) it is refused.
  const six = Object.fromEntries(Object.entries(c.data).map(([k, v]) => [k, v.filter((_, i) => c.data.id[i] <= 6)]));
  const five = Object.fromEntries(Object.entries(c.data).map(([k, v]) => [k, v.filter((_, i) => c.data.id[i] <= 5)]));
  const I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const f6 = gee.fit(c.model, six), f5 = gee.fit(c.model, five);
  assert.equal(f6.df, 3); assert.ok(f6.warnings.includes('few-clusters')); assert.equal(gee.wald(f6, I3).ok, true);
  assert.equal(f5.df, 2); assert.equal(gee.wald(f5, I3).reason, 'too-few-clusters');
  assert.equal(gee.wald(gee.fit({ ...c.model, variance: 'LZ' }, five), I3).ok, true); // LZ: df G - 1 = 4
});

test('refusals are codes: time, range, rank, too many correlations', () => {
  const c = byId('gauss.unstr'), d = c.data, m = c.model;
  assert.equal(gee.fit({ ...m, time: undefined }, d).reason, 'time-needed');
  assert.equal(gee.fit({ ...m, correlation: 'ar1' }, { ...d, time: d.time.map((t) => t + 0.5) }).reason, 'time-not-integer');
  assert.equal(gee.fit(m, { ...d, time: d.time.map((t) => t + 0.5) }).ok, true); // engine-fix-3c: unstructured positions are the ranks of the time values
  assert.equal(gee.fit(m, { ...d, time: d.time.map(() => 0) }).reason, 'time-duplicated');
  assert.equal(gee.fit({ ...m, correlation: 'ar1', alpha: 1 }, d).reason, 'correlation-out-of-range');
  assert.equal(gee.fit({ ...m, correlation: 'exchangeable', alpha: -0.5 }, d).reason, 'correlation-out-of-range'); // below -1/(4 - 1)
  assert.equal(gee.fit({ ...m, terms: [['arm'], ['x'], ['x2']] }, { ...d, x2: d.x.map((v) => 2 * v) }).reason, 'rank-lost');
  const few = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.filter((_, i) => d.id[i] <= 6)]));
  assert.equal(gee.fit(m, few).reason, 'too-many-correlations'); // 4 positions: 6 correlations, 6 clusters
  assert.equal(gee.fit({ ...m, correlation: 'exchangeable' }, Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.filter((_, i) => d.id[i] <= 4)]))).reason, 'too-few-clusters'); // 4 clusters, 4 coefficients
  const bad = [[1, 0.9, -0.9, 0], [0.9, 1, 0.9, 0], [-0.9, 0.9, 1, 0], [0, 0, 0, 1]];
  assert.equal(gee.fit({ ...m, alpha: bad }, d).reason, 'working-correlation-not-positive-definite');
  assert.throws(() => gee.fit({ ...m, family: 'tweedie' }, d), TypeError);
  assert.throws(() => gee.fit({ ...m, link: 'probit' }, d), TypeError);   // a link the family does not take
  assert.throws(() => gee.fit({ ...byId('binom.exch').model }, { ...byId('binom.exch').data, y: byId('binom.exch').data.y.map((v) => v + 0.5) }), TypeError);
  assert.equal(gee.fit({ ...m, correlation: 'exchangeable' }, { ...d, id: d.id.map((_, i) => i) }).reason, 'too-few-pairs'); // every cluster one row
});

test('deliberate errors are caught by the tolerances', () => {
  for (const c of refs) {
    const f = fitOf(c), e = c.expect, G = e.clusters;
    // a wrong sandwich: LZ or KC offered as MD; the unscaled LZ offered as the scaled one
    assert.ok(misses('x', f.covLZ, e.covMD, TOL.cov).length > 0, c.id + ': LZ passed as MD');
    if (e.covKC) assert.ok(misses('x', f.covKC, e.covMD, TOL.cov).length > 0, c.id + ': KC passed as MD');
    assert.ok(misses('x', f.covLZ, scale(e.covLZ, G / (G - 1)), TOL.cov).length > 0, c.id + ': unscaled LZ passed as scaled');
    // a wrong reference distribution: normal, or t on G - 1, for the MD statistic
    assert.ok(misses('x', f.statistic.map((t) => 2 * dist.normSf(Math.abs(t))), e.pMD, TOL.p).length > 0, c.id + ': z passed as t');
    assert.ok(misses('x', f.statistic.map((t) => dist.tTwoSided(t, G - 1)), e.pMD, TOL.p).length > 0, c.id + ': df G - 1 passed as G - p');
    // a wrong moment denominator: N in place of N - p for the dispersion
    if (f.dispersionEstimated) assert.ok(!close(f.dispersion * (f.n - f.p) / f.n, e.dispersion, TOL.cov), c.id + ': N passed as N - p');
    // a wrong working correlation: the independence fit offered for a correlated case
    if (c.model.correlation !== 'independence') assert.ok(misses('x', fitOf(c, { correlation: 'independence', alpha: undefined }).coefficients, e.coefficients, TOL.coefficients).length > 0, c.id + ': independence passed');
  }
  // the exchangeable estimate with pairs in place of pairs - p as its denominator misses the reference
  const c = byId('gauss.exch'), f = fitOf(c), sizes = new Map();
  c.data.id.forEach((g) => sizes.set(g, (sizes.get(g) || 0) + 1));
  const pairs = [...sizes.values()].reduce((s, m) => s + m * (m - 1) / 2, 0);
  assert.ok(!close(f.alpha * (pairs - f.p) / pairs, c.expect.alpha, TOL.cov));
});

// Findings of the review round (19 November 2026), each kept as a test.
test('the result does not depend on the units of the response (convergence rule)', () => {
  for (const id of ['gauss.unstr', 'gauss.exch', 'gauss.ar1', 'gauss.indep']) for (const k of [1e-10, 1e-5, 1e7]) {
    const c = byId(id), a = fitOf(c), b = gee.fit(c.model, { ...c.data, y: c.data.y.map((v) => v * k) });
    assert.equal(b.ok, true, id + ' x ' + k + ': ' + b.reason);
    assert.deepEqual(misses('b', b.coefficients.map((v) => v / k), a.coefficients, 1e-9).concat(misses('se', b.se.map((v) => v / k), a.se, 1e-8), misses('p', b.pValues, a.pValues, 1e-7)), [], id + ' x ' + k);
  }
});

test('no estimate at the boundary: separation, a constant outcome, a group of zeros, an exact fit', () => {
  const b = byId('binom.exch'), p = byId('pois.exch.offset'), n = byId('nb.exch.offset'), g = byId('gauss.exch');
  for (const extra of [{}, { correlation: 'independence' }, { alpha: 0.2 }]) {
    assert.equal(gee.fit({ ...b.model, ...extra }, { ...b.data, y: b.data.y.map((v, i) => (b.data.arm[i] === 1 ? 0 : v)) }).reason, 'separation');
    assert.equal(gee.fit({ ...p.model, ...extra }, { ...p.data, y: p.data.y.map((v, i) => (p.data.arm[i] === 1 ? 0 : v)) }).reason, 'estimate-at-boundary');
    assert.equal(gee.fit({ ...n.model, ...extra }, { ...n.data, y: n.data.y.map((v, i) => (n.data.arm[i] === 1 ? 0 : v)) }).reason, 'estimate-at-boundary');
    assert.equal(gee.fit({ ...b.model, ...extra }, { ...b.data, y: b.data.y.map(() => 0) }).reason, 'outcome-constant');
    assert.equal(gee.fit({ ...b.model, ...extra }, { ...b.data, y: b.data.y.map(() => 1) }).reason, 'outcome-constant');
    assert.equal(gee.fit({ ...p.model, ...extra }, { ...p.data, y: p.data.y.map(() => 0) }).reason, 'outcome-constant');
    assert.equal(gee.fit({ ...g.model, ...extra }, { ...g.data, y: g.data.x.map((v, i) => 1 + 2 * v - g.data.arm[i]) }).reason, 'no-residual-variation');
  }
});

test('long columns do not overflow the stack; a wrong rhs is refused', () => {
  const N = 200000, id = [], time = [], x = [], y = [];
  for (let i = 0; i < N; i++) { id.push(i >> 2); time.push(i & 3); x.push(((i * 7919) % 1000) / 1000); y.push(((i * 104729) % 997) / 997 + 0.3 * x[i]); }
  const big = gee.fit({ response: 'y', terms: [['x']], family: 'gaussian', correlation: 'ar1', cluster: 'id', time: 'time' }, { id, time, x, y });
  assert.equal(big.ok, true, big.reason); assert.equal(big.clusters, N / 4);
  const single = gee.fit({ response: 'y', terms: [['x']], family: 'gaussian', cluster: 'id' }, { id: id.map((_, i) => i), x, y });
  assert.equal(single.ok, true, single.reason);
  const f = fitOf(byId('gauss.exch'));
  assert.throws(() => gee.wald(f, [[0, 1, 0], [0, 0, 1]], [0]), TypeError);
  assert.throws(() => gee.wald(f, [[0, 1, 0]], [NaN]), TypeError);
});

test('validated: reference only where R or statsmodels covers the configuration; KC is listed unvalidated outside the round-4 scope', () => {
  // covFG and covKCMD (round 4) are listed outside their R-checked scope; test/gee4.test.mjs checks that, so they are left out here.
  const at = (id, extra = {}) => { const c = refs.find(r => r.id === id); const f = gee.fit({ ...c.model, ...extra }, c.data); assert.equal(f.ok, true, id);
    return { ...f, unvalidated: f.unvalidated.filter((x) => x !== 'covFG' && x !== 'covKCMD') }; };
  const Q = ['qic', 'qicu', 'quasiLikelihood', 'cic'];
  for (const [id, extra] of [['gauss.exch'], ['binom.exch', { dispersion: 'estimate' }], ['gauss.indep'], ['binom.indep']]) {
    const f = at(id, extra); assert.equal(f.validated, 'reference', id); assert.equal(f.unvalidatedBecause, undefined);
    // QIC is checked with the dispersion estimated only; KC is R-checked (round 4) where the dispersion is estimated
    assert.deepEqual(f.unvalidated, (id === 'binom.indep' ? ['covKC'] : []).concat('fitted', 'pearson', 'maxLeverage', id === 'binom.indep' ? Q : []));
  }
  assert.deepEqual(at('nb.exch.offset').unvalidatedBecause, ['negative-binomial', 'offset', 'dispersion-fixed']);
  assert.deepEqual(at('pois.exch.offset', { dispersion: 'estimate' }).unvalidatedBecause, ['offset']);
  // ar1 and unstructured: covered given alpha by cross-check round 3 (xcheck.test.mjs); an estimated AR(1) alpha stays unvalidated.
  assert.equal(at('gauss.unstr').validated, 'reference'); assert.deepEqual(at('gauss.unstr').unvalidated, ['covKC', 'fitted', 'pearson', 'maxLeverage', ...Q]);
  assert.equal(at('gauss.ar1').validated, 'reference'); assert.deepEqual(at('gauss.ar1').unvalidated, ['covKC', 'fitted', 'pearson', 'maxLeverage', 'alpha', ...Q]);
  assert.deepEqual(at('gauss.ar1.fixed').unvalidated, ['covKC', 'fitted', 'pearson', 'maxLeverage', ...Q]);
  assert.deepEqual(at('binom.ar1').unvalidatedBecause, undefined);
  assert.deepEqual(at('binom.ar1', { correlation: 'unstructured' }).unvalidatedBecause, ['unstructured-binomial']);
  assert.equal(at('gauss.exch', { variance: 'KC' }).validated, 'reference');   // round 4: base R in test/make_refs_gee4.R
  const kc = at('gauss.ar1', { variance: 'KC' });
  assert.equal(kc.validated, 'selfOnly'); assert.deepEqual(kc.unvalidatedBecause, ['kauermann-carroll']); assert.ok(kc.unvalidated.includes('se'));
  assert.deepEqual(at('gauss.exch', { variance: 'LZ' }).unvalidatedBecause, ['variance-LZ']);
  // configurations next to the reference ones that no case covers (review round 1)
  assert.deepEqual(at('gauss.exch', { alpha: 0.3 }).unvalidatedBecause, ['alpha-fixed']);
  assert.deepEqual(at('gauss.exch', { dispersion: 'fixed' }).unvalidatedBecause, ['dispersion-fixed']);
  assert.deepEqual(at('gauss.indep', { dispersion: 'fixed' }).unvalidatedBecause, ['independence-gaussian-dispersion-fixed']);
  assert.equal(at('binom.indep', { dispersion: 'estimate' }).unvalidatedBecause, undefined); // R-checked since round 3 (test/make_refs_gee3.R)
  assert.deepEqual(at('pois.exch.offset', { correlation: 'independence', offset: undefined }).unvalidatedBecause, ['independence-poisson-dispersion-fixed']);
});
