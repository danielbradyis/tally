// Multiway cluster-robust covariance (robust.mjs `clusters`) and the TA-G9-2 K convention
// (`fixedEffects`, `kCount`), against R sandwich 3.1.3, fixest 0.14.2 and lmtest 0.9.40
// (numbers only, in lm5-refs.json, made by lm5-refs.R on synthetic seeded data) at 1e-10.
// Run: node --test test/lm5.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../lm.mjs';
import { createRobust } from '../robust.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const json = p => JSON.parse(readFileSync(here(p), 'utf8'));
const refs = json('lm5-refs.json').cases;
const stored = new Map(json('../../../docs/research/2026-11-followup/reference-values.json').cases.map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const lm = createLm({ la, dist }), robust = createRobust({ la, dist });

const TOL = 1e-10;
function near(got, want, what, rel = TOL, floor = 0) {
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want) + floor, `${what}: got ${got}, expected ${want}`);
}
function nearAll(got, want, what, rel = TOL) {
  assert.equal(got.length, want.length, what + ': length');
  const floor = 1e-12 * Math.max(...want.map(Math.abs));
  got.forEach((v, i) => near(v, want[i], `${what}[${i}]`, rel, floor));
}
const flat = cov => cov[0].map((_, j) => cov.map(r => r[j])).flat(); // column by column, as R stores it
const block = (cov, idx) => flat(idx.map(i => idx.map(j => cov[i][j])));
const factorsOf = data => Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v[0] === 'string').map(([k]) => [k, true]));
const fitOf = c => lm.fit({ response: 'y', terms: c.terms, factors: factorsOf(c.data) }, c.data);
const one = x => (Array.isArray(x) ? x[0] : x); // R writes a 1-vector as a number
const V = (fit, c, o = {}) => robust.vcov(fit, { clusters: c.clusters, ...o });

test('two-way CR1, CR0 and multi0 against R sandwich vcovCL (cluster = ~a + b)', () => {
  for (const id of ['m1', 'm2']) {
    const c = refs[id], f = fitOf(c);
    nearAll(f.coefficients, c.coef, id + ' coef');
    // sandwich does not fix a matrix that is not positive semi-definite: compared with fix off.
    nearAll(flat(V(f, c, { fix: false }).cov), c.CR1, id + ' CR1');
    nearAll(flat(V(f, c, { type: 'CR0', fix: false }).cov), c.CR0, id + ' CR0');
    nearAll(flat(V(f, c, { multi0: true, fix: false }).cov), c['CR1.multi0'], id + ' CR1 multi0');
  }
  const c = refs.m1, v = V(fitOf(c), c);
  assert.equal(v.nonPsd, false); assert.equal(v.fixed, false);
  nearAll(flat(v.cov), c.CR1, 'm1 CR1 with fix on (positive semi-definite, unchanged)');
  assert.deepEqual([v.dimensions[0].nClusters, v.dimensions[1].nClusters, v.terms[2].nClusters], c.G);
  assert.equal(v.nClusters, Math.min(c.G[0], c.G[1])); assert.equal(v.dfDefault, v.nClusters - 1);
  // One-way through `cluster` is unchanged.
  nearAll(flat(robust.vcov(fitOf(c), { type: 'CR1', cluster: 'firm' }).cov), c['CR1.one.firm'], 'm1 one-way CR1');
});

test('three-way clustering against R sandwich (cluster = ~a + b + c)', () => {
  const c = refs.m2, f = fitOf(c), three = ['region', 'sector', 'wave'];
  nearAll(flat(robust.vcov(f, { clusters: three, fix: false }).cov), c['CR1.3way'], 'CR1');
  nearAll(flat(robust.vcov(f, { clusters: three, fix: false, multi0: true }).cov), c['CR1.3way.multi0'], 'CR1 multi0');
  nearAll(flat(robust.vcov(f, { clusters: three, fix: false, type: 'CR0' }).cov), c['CR0.3way'], 'CR0');
  const v = robust.vcov(f, { clusters: three });
  assert.equal(v.terms.length, 7);
  assert.deepEqual(v.terms.map(t => t.sign), [1, 1, -1, 1, -1, -1, 1]);
});

test('fixest two-way: cluster.df "min" and "conventional", t and p on min(G) - 1', () => {
  for (const id of ['m1', 'm2']) {
    const c = refs[id], f = fitOf(c);
    // fixest fixes a matrix that is not positive semi-definite (eigenvalues below 0 set to 0), as fix does here.
    nearAll(flat(V(f, c, { adjust: 'min' }).cov), c['fixest.min'], id + ' min');
    const rows = robust.coefficients(f, { clusters: c.clusters, adjust: 'min' }).rows;
    nearAll(rows.map(r => r.p), c['fixest.min.p'], id + ' min p');
    if (c['fixest.min.t']) nearAll(rows.map(r => r.t), c['fixest.min.t'], id + ' min t');
  }
  const c = refs.m1, f = fitOf(c);
  nearAll(flat(V(f, c).cov), c['fixest.conv'], 'm1 conventional');
  const rows = robust.coefficients(f, { clusters: c.clusters, adjust: 'min' }).rows;
  nearAll(rows.map(r => r.lower), c['fixest.lower'], 'm1 min lower'); nearAll(rows.map(r => r.upper), c['fixest.upper'], 'm1 min upper');
});

test('Wald t, p, intervals and an F test on min(G) - 1 (lmtest coeftest and coefci)', () => {
  const c = refs.m1, f = fitOf(c);
  const tab = robust.coefficients(f, { clusters: c.clusters, level: 0.9 });
  nearAll(tab.rows.map(r => r.t), c.t, 't'); nearAll(tab.rows.map(r => r.p), c.p, 'p');
  nearAll(tab.rows.map(r => r.lower), c.lower90, 'lower 90'); nearAll(tab.rows.map(r => r.upper), c.upper90, 'upper 90');
  assert.ok(tab.rows.every(r => r.df === Math.min(c.G[0], c.G[1]) - 1));
  const L = [[0, 0, 0, 1, 0], [0, 0, 0, 0, 1]], w = robust.wald(f, L, { clusters: c.clusters });
  near(w.W, c['wald.g'].W, 'W'); near(w.F, c['wald.g'].F, 'F'); near(w.p, c['wald.g'].p, 'p');
  assert.equal(w.df2, c['wald.g'].df2); assert.equal(w.method, 'F-clusters-minus-1');
  // The term table uses the same covariance: the g row is the same F.
  const a = robust.anova(f, { clusters: c.clusters, type: 2 }).row('g');
  near(a.F, c['wald.g'].F, 'anova g F'); near(a.p, c['wald.g'].p, 'anova g p');
});

test('a two-way covariance that is not positive semi-definite: flagged, and fixed by eigenvalues', () => {
  const c = refs.m3, f = fitOf(c);
  const raw = V(f, c, { fix: false });
  assert.equal(raw.nonPsd, true); assert.equal(raw.fixed, false);
  nearAll(flat(raw.cov), c.CR1, 'unfixed');
  near(raw.minEigen, Math.min(...c['CR1.eigen']), 'smallest eigenvalue');
  const fixed = V(f, c);
  assert.equal(fixed.nonPsd, true); assert.equal(fixed.fixed, true);
  nearAll(flat(fixed.cov), c['CR1.fix'], 'fixed (sandwich fix = TRUE)');
});

test('TA-G9-2: unit and time fixed effects, two-way clusters, K nested or full (fixest)', () => {
  const c = refs.m4, f = fitOf(c), idx = ['x1', 'x2'].map(n => f.names.indexOf(n));
  const fe = { fixedEffects: c.fixedEffects };
  nearAll(idx.map(j => f.coefficients[j]), c.coef, 'coef');
  const v = V(f, c, { ...fe, adjust: 'min' });
  nearAll(block(v.cov, idx), c.nested, 'nested, cluster.df min (fixest default)');
  assert.deepEqual(v.fixedEffectsNested.map(t => t.term), ['unit', 'time']);
  assert.match(v.convention, /not counted in K/);
  assert.equal(v.K, 3); // x1, x2 and one mean: fixest's count
  nearAll(block(V(f, c, { ...fe }).cov, idx), c['nested.conv'], 'nested, conventional');
  nearAll(block(V(f, c, { ...fe, adjust: 'min', kCount: 'full' }).cov, idx), c.full, 'full, min');
  nearAll(block(V(f, c, { ...fe, kCount: 'full' }).cov, idx), c['full.conv'], 'full, conventional');
  // Without fixedEffects the LSDV fit is sandwich's (every column counted; fix off as in sandwich).
  nearAll(block(V(f, c, { fix: false }).cov, idx), c['sandwich.CR1'], 'sandwich LSDV');
  // One-way by unit with both fixed effects: unit nested, time counted.
  nearAll(block(robust.vcov(f, { cluster: 'unit', ...fe }).cov, idx), c['one.unit.nested'], 'one-way nested');
  nearAll(block(robust.vcov(f, { cluster: 'unit', ...fe, kCount: 'full' }).cov, idx), c['one.unit.full'], 'one-way full');
  const tab = robust.coefficients(f, { clusters: c.clusters, ...fe, adjust: 'min' });
  nearAll(idx.map(j => tab.rows[j].t), c['nested.t'], 't'); nearAll(idx.map(j => tab.rows[j].p), c['nested.p'], 'p');
  nearAll(idx.map(j => tab.rows[j].lower), c['nested.lower'], 'lower'); nearAll(idx.map(j => tab.rows[j].upper), c['nested.upper'], 'upper');
  // The absorbed means are not reported.
  const r = tab.row('(Intercept)');
  assert.ok(Number.isNaN(r.se)); assert.equal(r.pReason, 'absorbed');
  assert.equal(robust.anova(f, { clusters: c.clusters, ...fe }).row('unit').pReason, 'absorbed');
  assert.throws(() => robust.wald(f, [f.names.map((n, j) => +(j === f.names.length - 1))], { clusters: c.clusters, ...fe }), /absorbed/);
});

test('G9.fixedEffects.1: CR1 under the TA-G9-2 convention (fixest), and the stored LSDV count', () => {
  const c = refs.g9, a = stored.get('G9.fixedEffects.1').args[0];
  const f = lm.fit({ response: 'y', terms: ['x1', 'x2', 'unit'], factors: { unit: true } }, a), idx = [1, 2];
  nearAll(idx.map(j => f.coefficients[j]), c.coef, 'coef');
  nearAll(block(robust.vcov(f, { cluster: 'unit', fixedEffects: ['unit'] }).cov, idx), c.nested, 'nested CR1');
  const tab = robust.coefficients(f, { cluster: 'unit', fixedEffects: ['unit'] });
  nearAll(idx.map(j => tab.rows[j].se), c['nested.se'], 'se'); nearAll(idx.map(j => tab.rows[j].t), c['nested.t'], 't');
  nearAll(idx.map(j => tab.rows[j].p), c['nested.p'], 'p');
  nearAll(idx.map(j => tab.rows[j].lower), c['nested.lower'], 'lower'); nearAll(idx.map(j => tab.rows[j].upper), c['nested.upper'], 'upper');
  assert.ok(idx.every(j => tab.rows[j].df === c['t.df']));
  const full = robust.coefficients(f, { cluster: 'unit', fixedEffects: ['unit'], kCount: 'full' });
  nearAll(idx.map(j => full.rows[j].se), c['full.se'], 'full se (fixest)');
  const e = stored.get('G9.fixedEffects.1').expect;
  near(full.rows[1].se, e.seCR1_1, 'stored LSDV-count se 1', 1e-6); near(full.rows[2].se, e.seCR1_2, 'stored LSDV-count se 2', 1e-6);
});

test('deliberate errors are caught by the references', () => {
  const c = refs.m1, f = fitOf(c), want = c.CR1;
  const off = got => Math.max(...got.map((x, i) => Math.abs(x - want[i]))) / Math.max(...want.map(Math.abs));
  const va = flat(robust.vcov(f, { type: 'CR1', cluster: 'firm' }).cov), vb = flat(robust.vcov(f, { type: 'CR1', cluster: 'year' }).cov);
  assert.ok(off(va.map((x, i) => x + vb[i])) > 1e-3, 'V1 + V2 without V12');
  assert.ok(off(flat(V(f, c, { adjust: 'min', fix: false }).cov)) > 1e-3, 'min(G) adjustment as sandwich');
  // t on the residual df instead of min(G) - 1
  const rows = robust.coefficients(f, { clusters: c.clusters }).rows;
  const pResid = rows.map(r => dist.tTwoSided(r.t, f.dfResidual));
  assert.ok(Math.max(...pResid.map((p, i) => Math.abs(p - c.p[i]) / c.p[i])) > 1e-3, 'residual df');
  // TA-G9-2 nested count against the full count
  const g = refs.m4, fg = fitOf(g), idx = ['x1', 'x2'].map(n => fg.names.indexOf(n));
  const full = block(V(fg, g, { fixedEffects: g.fixedEffects, adjust: 'min', kCount: 'full' }).cov, idx);
  assert.ok(Math.abs(full[0] - g.nested[0]) / g.nested[0] > 1e-3, 'full K under the nested convention');
});

test('refusals and edge cases', () => {
  const c = refs.m1, f = fitOf(c);
  assert.throws(() => robust.vcov(f, { clusters: c.clusters, type: 'CR2' }), /CR0 or CR1/);
  assert.throws(() => robust.vcov(f, { clusters: ['firm'] }), /at least two/);
  assert.throws(() => robust.vcov(f, { clusters: c.clusters, cluster: 'firm' }), /not both/);
  assert.throws(() => robust.vcov(f, { clusters: c.clusters, adjust: 'max' }), /adjust/);
  assert.throws(() => robust.vcov(f, { clusters: c.clusters, fixedEffects: ['x1'] }), /factor main effect/);
  assert.throws(() => robust.vcov(f, { type: 'HC3', fixedEffects: ['g'] }), /CR0 and CR1/);
  // Fewer than 5 clusters in one dimension: SEs given, P withheld (the one-way rule, on min(G)).
  const few = { ...c.data, q: c.data.firm.map((_, i) => 'q' + (i % 4)) };
  const ff = lm.fit({ response: 'y', terms: c.terms, factors: factorsOf(c.data) }, few);
  const tab = robust.coefficients(ff, { clusters: ['firm', 'q'] });
  assert.ok(tab.rows.every(r => Number.isFinite(r.se) && !r.pAvailable && r.pReason === 'fewer-than-5-clusters'));
  assert.equal(tab.bootstrap.multiway, true); assert.equal(tab.bootstrap.built, false);
});

test('TA-G9-2 review fixes: no intercept, a covariate collinear with a fixed effect, a coarser cluster, weights (fixest)', () => {
  const c = refs.m4, fe = { fixedEffects: c.fixedEffects }, factors = factorsOf(c.data);
  // No intercept: the first factor has L columns; K and the covariance as fixest, in either term order.
  for (const terms of [['x1', 'x2', 'unit', 'time'], ['x1', 'x2', 'time', 'unit']]) {
    const f = lm.fit({ response: 'y', terms, factors, intercept: false }, c.data), idx = ['x1', 'x2'].map(n => f.names.indexOf(n));
    const v = V(f, c, { ...fe, adjust: 'min' });
    assert.equal(v.K, 3, terms.join(' ') + ' K');
    nearAll(block(v.cov, idx), c.nested, 'no intercept ' + terms.join(' '));
    nearAll(block(robust.vcov(f, { cluster: 'unit', ...fe }).cov, idx), c['one.unit.nested'], 'no intercept one-way ' + terms.join(' '));
  }
  // zu constant within unit, listed first: not identified once the means are absorbed.
  const dz = { ...c.data, zu: c.zu };
  const fz = lm.fit({ response: 'y', terms: ['zu', 'x1', 'x2', 'unit', 'time'], factors }, dz), idz = ['x1', 'x2'].map(n => fz.names.indexOf(n));
  const vz = V(fz, c, { ...fe, adjust: 'min' });
  assert.deepEqual(vz.collinearWithFixedEffects, ['zu']); assert.equal(vz.K, 3);
  nearAll(block(vz.cov, idz), c['zu.nested'], 'with zu');
  const rz = robust.coefficients(fz, { clusters: c.clusters, ...fe, adjust: 'min' }).row('zu');
  assert.ok(Number.isNaN(rz.se)); assert.equal(rz.pReason, 'absorbed');
  // Unit nested in a coarser cluster (region), crossed with time; and with case weights.
  const m = refs.m5, f5 = fitOf(m), j = f5.names.indexOf('x1');
  near(f5.coefficients[j], one(m.coef), 'm5 coef');
  const v5 = V(f5, m, { fixedEffects: m.fixedEffects, adjust: 'min' });
  assert.deepEqual(v5.fixedEffectsNested.map(t => t.term), ['unit', 'time']);
  near(v5.cov[j][j], one(m.nested), 'm5 nested');
  near(robust.coefficients(f5, { clusters: m.clusters, fixedEffects: m.fixedEffects, adjust: 'min' }).rows[j].p, one(m['nested.p']), 'm5 p');
  near(V(f5, m, { fixedEffects: m.fixedEffects, adjust: 'min', kCount: 'full' }).cov[j][j], one(m.full), 'm5 full');
  const fw = lm.fit({ response: 'y', terms: m.terms, factors: factorsOf(m.data), weights: 'w' }, m.data);
  near(fw.coefficients[j], one(m['w.coef']), 'm5 weighted coef');
  near(V(fw, m, { fixedEffects: m.fixedEffects, adjust: 'min' }).cov[j][j], one(m['w.nested']), 'm5 weighted nested');
});

test('TA-G9-2 review round 2: a non-fixed-effect factor, and regressors jointly collinear with the fixed effects', () => {
  const c = refs.m4, fe = { fixedEffects: c.fixedEffects, adjust: 'min' }, dg = { ...c.data, g: c.g, zu: c.zu };
  const factors = { ...factorsOf(c.data), g: true }, names = c['g.names'];
  // g after the fixed effects (or with an intercept): its contrasts are identified; as fixest.
  for (const [terms, intercept] of [[['x1', 'x2', 'g', 'unit', 'time'], true], [['x1', 'x2', 'unit', 'time', 'g'], false]]) {
    const f = lm.fit({ response: 'y', terms, factors, intercept }, dg), idx = names.map(n => f.names.indexOf(n));
    assert.ok(idx.every(j => j >= 0), terms.join(' ') + ': names');
    nearAll(idx.map(j => f.coefficients[j]), c['g.coef'], terms.join(' ') + ' coef');
    const v = V(f, c, fe);
    assert.equal(v.K, 5); assert.equal(v.defined, true);
    nearAll(block(v.cov, idx), c['g.nested'], terms.join(' ') + ' cov');
  }
  // g first without an intercept: g takes the constant's place, its levels are not identified alone.
  const fg = lm.fit({ response: 'y', terms: ['g', 'x1', 'x2', 'unit', 'time'], factors, intercept: false }, dg);
  const vg = V(fg, c, fe);
  assert.equal(vg.defined, false); assert.equal(vg.reason, 'collinear-with-fixed-effects');
  assert.ok(vg.collinearJointly.length === 1 && vg.collinearJointly[0].startsWith('g'));
  assert.equal(robust.coefficients(fg, { clusters: c.clusters, ...fe }).rows.every(r => !r.pAvailable), true);
  // x1 + z in the span of the means (z = zu - x1): refused, one-way and two-way.
  const dz = { ...dg, z: c.zu.map((u, i) => u - c.data.x1[i]) };
  const fz = lm.fit({ response: 'y', terms: ['x1', 'z', 'x2', 'unit', 'time'], factors }, dz);
  for (const v of [V(fz, c, fe), robust.vcov(fz, { cluster: 'unit', fixedEffects: c.fixedEffects })]) {
    assert.equal(v.defined, false); assert.equal(v.reason, 'collinear-with-fixed-effects'); assert.deepEqual(v.collinearJointly, ['z']);
  }
});
