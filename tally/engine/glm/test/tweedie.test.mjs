// Tweedie GLM (log link, 1 < p < 2) against statsmodels 0.15 (numbers only, no code taken).
// tweedie-refs.json is made by tally/docs/jobs/partly-b5-glm/make-tweedie-refs.py.
// Step 0: the existing Poisson log and gamma log fits (glm.mjs), which Tweedie sits between, on the same data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGlm } from '../glm.mjs';
import { createTweedie, tweedieUnitDeviance } from '../tweedie.mjs';

const here = p => new URL(p, import.meta.url);
const refs = JSON.parse(readFileSync(here('tweedie-refs.json'), 'utf8'));
const sets = new Map(refs.datasets.map(d => [d.id, d]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const glm = createGlm({ la, dist });
const tw = createTweedie({ la, dist });

const close = (got, want, rel, abs = 1e-12) => Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want);
function misses(label, got, want, rel, abs, out = []) {
  if (Array.isArray(want)) { assert.equal(got.length, want.length, label + ': length'); want.forEach((w, i) => misses(label + '[' + i + ']', got[i], w, rel, abs, out)); }
  else if (!close(got, want, rel, abs)) out.push(`${label}: got ${got}, expected ${want}`);
  return out;
}
const KEYS = ['coefficients', 'se', 'deviance', 'nullDeviance', 'pearsonChi2', 'dispersion', 'dfResidual', 'fitted'];

test('step 0: existing Poisson log (quasi, Pearson dispersion) and gamma log match statsmodels on the Tweedie data', () => {
  let n = 0;
  for (const c of refs.cases.filter(c => c.family)) {
    const ds = sets.get(c.dataset);
    const model = { ...ds.model, family: c.family, link: 'log', ...(c.family === 'poisson' ? { dispersion: 'estimate' } : {}) };
    const f = glm.fit(model, ds.data);
    assert.equal(f.ok, true, c.id + ': ' + f.reason);
    const bad = [];
    for (const k of KEYS) misses(k, f[k], c.expect[k], 1e-7, 1e-10, bad);
    misses('p', f.pValues, c.expect.p, 1e-6, 1e-300, bad);
    assert.deepEqual(bad, [], c.id); n++;
  }
  assert.equal(n, 4);
});

const twCases = refs.cases.filter(c => c.power);
const twFit = (c, extra = {}) => { const ds = sets.get(c.dataset); return tw.fit({ ...ds.model, power: c.power, ...extra }, ds.data); };

test('Tweedie log, p 1.2 / 1.5 / 1.8 on three data sets (two with exact zeros): statsmodels coefficients, SEs, p, deviance, scale', () => {
  let values = 0;
  for (const c of twCases) {
    const f = twFit(c);
    assert.equal(f.ok, true, c.id + ': ' + f.reason);
    const bad = [];
    for (const k of KEYS) { misses(k, f[k], c.expect[k], 1e-7, 1e-10, bad); values += [].concat(c.expect[k]).length; }
    misses('p', f.pValues, c.expect.p, 1e-6, 1e-300, bad); values += c.expect.p.length;
    assert.deepEqual(bad, [], c.id);
    assert.equal(f.zeros, c.zeros, c.id + ' zeros');
  }
  assert.equal(twCases.length, 9);
  assert.ok(twCases.filter(c => c.zeros > 0).length === 6 && values > 500, 'values ' + values);
});

test('invariant: p near 1 gives the Poisson coefficients, p near 2 the gamma coefficients (same data)', () => {
  for (const id of ['A', 'B', 'C']) {
    const ds = sets.get(id);
    const pois = glm.fit({ ...ds.model, family: 'poisson', link: 'log', dispersion: 'estimate' }, ds.data);
    const t1 = tw.fit({ ...ds.model, power: 1 + 1e-7 }, ds.data);
    assert.equal(t1.ok, true);
    assert.deepEqual(misses(id + ' p->1', t1.coefficients, pois.coefficients, 1e-5, 1e-6), []);
    assert.deepEqual(misses(id + ' p->1 deviance', t1.deviance, pois.deviance, 1e-5, 1e-6), []);
  }
  const ds = sets.get('B'); // all positive: gamma is defined
  const gam = glm.fit({ ...ds.model, family: 'gamma', link: 'log' }, ds.data), t2 = tw.fit({ ...ds.model, power: 2 - 1e-7 }, ds.data);
  assert.deepEqual(misses('B p->2', t2.coefficients, gam.coefficients, 1e-5, 1e-6), []);
  assert.deepEqual(misses('B p->2 dispersion', t2.dispersion, gam.dispersion, 1e-5, 1e-6), []);
});

test('invariant: rescaling y by c shifts only the intercept by log c; dispersion scales by c^(2-p); unit deviance is 0 at mu = y', () => {
  const c0 = twCases.find(c => c.id === 'A-p1.5'), ds = sets.get('A'), k = 7.3;
  const f = twFit(c0), g = tw.fit({ ...ds.model, power: 1.5 }, { ...ds.data, y: ds.data.y.map(v => k * v) });
  const want = f.coefficients.map((b, j) => (j === 0 ? b + Math.log(k) : b));
  assert.deepEqual(misses('coef', g.coefficients, want, 1e-8, 1e-9), []);
  assert.deepEqual(misses('disp', g.dispersion, f.dispersion * k ** 0.5, 1e-8), []);
  assert.deepEqual(misses('se', g.se.slice(1), f.se.slice(1), 1e-7), []);
  for (const p of [1.2, 1.5, 1.8]) for (const y of [0.01, 1, 40]) assert.ok(Math.abs(tweedieUnitDeviance(y, y, p)) < 1e-12 * Math.max(1, y));
  // bug found in S2 (26 Nov): the textbook form lost 7 digits at p = 2 - 1e-7 and stopped the fit early (B p->2 off by 2e-5);
  // the unit deviance must reach the gamma and Poisson limits
  for (const [y, mu] of [[3, 1], [0.2, 5], [1, 1.1]]) {
    assert.deepEqual(misses('p->2', tweedieUnitDeviance(y, mu, 2 - 1e-9), 2 * ((y - mu) / mu - Math.log(y / mu)), 1e-7), []);
    assert.deepEqual(misses('p->1', tweedieUnitDeviance(y, mu, 1 + 1e-9), 2 * (y * Math.log(y / mu) - (y - mu)), 1e-7), []);
  }
  // the score equations hold at the estimates: sum w (y - mu) mu^(1-p) x = 0 for every column
  const X = ds.data.x.map((x, i) => [1, x, ds.data.g[i] === 'b' ? 1 : 0, ds.data.g[i] === 'c' ? 1 : 0]);
  for (let j = 0; j < 4; j++) {
    const s = X.reduce((t, r, i) => t + (ds.data.y[i] - f.fitted[i]) * f.fitted[i] ** (1 - 1.5) * r[j], 0);
    assert.ok(Math.abs(s) < 1e-8, 'score ' + j + ' ' + s);
  }
  // weights of 2 equal duplicated rows for the coefficients and deviance
  const dup = { y: [...ds.data.y, ...ds.data.y], x: [...ds.data.x, ...ds.data.x], g: [...ds.data.g, ...ds.data.g] };
  const h = tw.fit({ ...ds.model, power: 1.5 }, dup), wt = tw.fit({ ...ds.model, power: 1.5, weights: ds.data.y.map(() => 2) }, ds.data);
  assert.deepEqual(misses('weights=dup coef', wt.coefficients, h.coefficients, 1e-9, 1e-10), []);
  assert.deepEqual(misses('weights=dup dev', wt.deviance, h.deviance, 1e-10), []);
});

test('bad input: negative y, power outside (1, 2), other links, bad weights and offsets are refused', () => {
  const ds = sets.get('A'), m = { ...ds.model, power: 1.5 };
  const yNeg = ds.data.y.slice(); yNeg[4] = -0.1;
  assert.throws(() => tw.fit(m, { ...ds.data, y: yNeg }), /0 or more \(row 5\)/);
  for (const power of [1, 2, 0.5, 2.5, 0, -1, NaN, Infinity, '1.5', null, undefined]) assert.throws(() => tw.fit({ ...ds.model, power }, ds.data), TypeError, String(power));
  assert.throws(() => tw.fit({ ...m, link: 'identity' }, ds.data), /log link only/);
  assert.throws(() => tw.fit({ ...m, weights: ds.data.y.map((_, i) => (i === 2 ? -1 : 1)) }, ds.data), /weight must be 0 or more/);
  assert.throws(() => tw.fit({ ...m, weights: [1, 2] }, ds.data), /wrong length/);
  assert.throws(() => tw.fit({ ...m, offset: ds.data.y.map(() => NaN) }, ds.data), /finite/);
  assert.throws(() => tw.fit({ ...m, weights: ds.data.y.map(() => 0) }, ds.data), /no row/);
  const yNaN = ds.data.y.slice(); yNaN[0] = NaN;
  assert.throws(() => tw.fit(m, { ...ds.data, y: yNaN }), TypeError);
  assert.throws(() => tw.fit(null, ds.data), TypeError);
  assert.throws(() => createTweedie({}), TypeError);
});

test('refused fits: all zeros, aliased column, no residual df, a group of zeros (estimate at the boundary)', () => {
  const ds = sets.get('A'), m = { ...ds.model, power: 1.5 };
  assert.equal(tw.fit(m, { ...ds.data, y: ds.data.y.map(() => 0) }).reason, 'outcome-all-zero');
  assert.equal(tw.fit({ ...m, terms: ['x', 'x2', 'g'] }, { ...ds.data, x2: ds.data.x.map(v => 2 * v) }).reason, 'aliased');
  assert.equal(tw.fit({ response: 'y', terms: ['x'], power: 1.5 }, { y: [0, 1], x: [0, 1] }).reason, 'no-residual-df');
  const yz = ds.data.y.map((v, i) => (ds.data.g[i] === 'c' ? 0 : v)); // every response of group c is 0: its coefficient runs to minus infinity
  const f = tw.fit(m, { ...ds.data, y: yz });
  assert.equal(f.ok, false); assert.equal(f.reason, 'estimate-at-boundary');
  // weight-0 rows are left out, as if removed
  const w = ds.data.y.map((_, i) => (i < 5 ? 0 : 1)), a = tw.fit({ ...m, weights: w }, ds.data);
  const cut = k => ds.data[k].slice(5), b = tw.fit(m, { y: cut('y'), x: cut('x'), g: cut('g') });
  assert.deepEqual(misses('w0', a.coefficients, b.coefficients, 1e-10, 1e-12), []);
  assert.equal(a.nUsed, 55); assert.ok(Number.isNaN(a.residuals.pearson[0]));
});

// Review round 1 (26 Nov, REVIEW.md finding 1): repeated rows from one experimental unit were taken as independent
// (dfResidual and SEs as if n were the rows). Larvae inside cages: the cage is the unit.
test('experimental units: several larvae per cage are refused (units-repeated); one row per cage fits with n = cages', () => {
  const ds = sets.get('A'), m = { ...ds.model, power: 1.5 };
  const cage = ds.data.y.map((_, i) => 'cage ' + Math.floor(i / 4)); // 15 cages of 4 larvae
  const r = tw.fit({ ...m, units: 'cage' }, { ...ds.data, cage });
  assert.equal(r.ok, false); assert.equal(r.reason, 'units-repeated');
  assert.equal(r.units, 15); assert.equal(r.rows, 60);
  assert.match(r.message, /15 cages|15 units/); assert.match(r.message, /60 rows/);
  // one row per cage (e.g. the cage mean or total): fits, and n is the number of cages
  const one = ds.data.y.map((_, i) => 'cage ' + i);
  const f = tw.fit({ ...m, units: one }, ds.data), plain = tw.fit(m, ds.data);
  assert.equal(f.ok, true); assert.equal(f.nUnits, 60); assert.equal(f.nUsed, 60); assert.equal(f.dfResidual, 56);
  assert.deepEqual(misses('units coef', f.coefficients, plain.coefficients, 1e-12, 1e-14), []);
  assert.equal(f.powerEstimated, false); assert.equal(plain.powerEstimated, false); assert.equal(plain.nUnits, null);
  // unit names compared as text without surrounding spaces: 1 and ' 1 ' are one unit
  const sm = { y: [0, 1.2, 0.4, 2.2, 0, 3.1], x: [0, 1, 2, 3, 4, 5] };
  assert.equal(tw.fit({ response: 'y', terms: ['x'], power: 1.5, units: [1, ' 1 ', 2, 3, 4, 5] }, sm).reason, 'units-repeated');
  // a weight-0 row is not used, so it does not count as a repeat
  assert.equal(tw.fit({ response: 'y', terms: ['x'], power: 1.5, units: [1, 1, 2, 3, 4, 5], weights: [0, 1, 1, 1, 1, 1] }, sm).ok, true);
  assert.throws(() => tw.fit({ ...m, units: [1, 2] }, ds.data), /units/);
  assert.throws(() => tw.fit({ ...m, units: ds.data.y.map((_, i) => (i === 3 ? '' : i)) }, ds.data), /unit.*row 4/);
});
