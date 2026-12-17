// Robust covariance against R (sandwich, clubSandwich, car: numbers only, in robust-refs.json,
// made by robust-refs.R) at 1e-9, and against the stored reference cases at their own tolerance.
// Run: node --test test/robust.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../lm.mjs';
import { createRobust, HC_TYPES } from '../robust.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const json = p => JSON.parse(readFileSync(here(p), 'utf8'));
const R = '../../../docs/research/2026-11-16 R reference values/';
const stored = new Map([...json(R + 'refs-step2.json').cases, ...json('../../../docs/research/2026-11-followup/reference-values.json').cases].map(c => [c.id, c]));
const refs = json('robust-refs.json').cases;
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const lm = createLm({ la, dist }), robust = createRobust({ la, dist });

const TOL = 1e-9;
let counted = 0;
// Relative 1e-9; for a matrix the absolute floor is 1e-12 of its largest entry.
function near(got, want, what, rel = TOL, floor = 0) {
  counted++;
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want) + floor, `${what}: got ${got}, expected ${want}`);
}
function nearAll(got, want, what, rel = TOL) {
  assert.equal(got.length, want.length, what + ': length');
  const floor = 1e-12 * Math.max(...want.map(Math.abs));
  got.forEach((v, i) => near(v, want[i], `${what}[${i}]`, rel, floor));
}
const flat = cov => cov[0].map((_, j) => cov.map(r => r[j])).flat(); // column by column, as R stores it
const diagSe = cov => cov.map((r, j) => Math.sqrt(r[j]));

const models = {
  d1: { response: 'y', terms: ['x1', 'x2', 'g', 'g:x1'] },
  d2: { response: 'y', terms: ['A', 'B', 'x', 'A:B'] },
  d3: { response: 'y', terms: ['w1', 'w2', 'unit'] },
};
const clusterOf = { d1: 'cl', d2: 'cl', d3: 'unit' };
const fits = Object.fromEntries(Object.keys(models).map(id => [id, lm.fit(models[id], refs[id].data)]));

test('R sandwich: HC0 to HC4 covariance and p on three datasets', () => {
  for (const id of Object.keys(models)) {
    const f = fits[id], e = refs[id].expect;
    nearAll(f.coefficients, e.coef, id + ' coefficients');
    for (const type of HC_TYPES) {
      const v = robust.vcov(f, { type });
      assert.equal(v.defined, true);
      nearAll(flat(v.cov), e[type], `${id} ${type}`);
      const table = robust.coefficients(f, { type });
      nearAll(table.rows.map(r => r.p), e[type + '.p'], `${id} ${type} p`);
      table.rows.forEach(r => assert.equal(r.df, e.dfResidual));
    }
    nearAll(robust.vcov(f).leverage, e.leverage, id + ' leverage');
    assert.equal(robust.vcov(f).type, 'HC3'); // the default without clusters
  }
});

test('R sandwich and clubSandwich: CR0, CR1, CR2 with unequal clusters; Satterthwaite df', () => {
  for (const id of Object.keys(models)) {
    const f = fits[id], e = refs[id].expect, cluster = clusterOf[id];
    for (const [type, keys] of [['CR0', ['CR0', 'CR0.club']], ['CR1', ['CR1', 'CR1.club']], ['CR2', ['CR2']]]) {
      const v = robust.vcov(f, { type, cluster });
      assert.equal(v.nClusters, e.G);
      for (const key of keys) nearAll(flat(v.cov), e[key], `${id} ${key}`);
    }
    assert.equal(robust.vcov(f, { cluster }).type, 'CR1'); // the default with clusters
    const cr1 = robust.coefficients(f, { type: 'CR1', cluster });
    nearAll(cr1.rows.map(r => r.p), e['CR1.p'], id + ' CR1 p');
    cr1.rows.forEach(r => assert.equal(r.df, e.G - 1));
    const cr2 = robust.coefficients(f, { type: 'CR2', cluster });
    // In d3 the unit dummies have Satterthwaite df near zero and no meaning; the slopes are tested.
    const rows = id === 'd3' ? [1, 2] : cr2.rows.map((_, j) => j);
    nearAll(rows.map(j => cr2.rows[j].se), rows.map(j => e['CR2.se'][j]), id + ' CR2 se');
    nearAll(rows.map(j => cr2.rows[j].df), rows.map(j => e['CR2.df'][j]), id + ' CR2 df');
    nearAll(rows.map(j => cr2.rows[j].p), rows.map(j => e['CR2.p'][j]), id + ' CR2 p');
  }
});

test('R car and clubSandwich: Wald tests of several coefficients, and of terms (Types II and III)', () => {
  for (const id of Object.keys(models)) {
    const f = fits[id], e = refs[id].expect, cluster = clusterOf[id];
    const L = e.joint.map(j => f.names.map((_, l) => +(l === j)));
    let w = robust.wald(f, L, { type: 'HC3' });
    near(w.F, e['wald.HC3'].F, id + ' HC3 F'); near(w.p, e['wald.HC3'].p, id + ' HC3 p'); near(w.W, e['wald.HC3'].W, id + ' HC3 W');
    assert.equal(w.df2, e['wald.HC3'].df2);
    w = robust.wald(f, L, { type: 'CR1', cluster });
    near(w.F, e['wald.CR1'].F, id + ' CR1 F'); near(w.p, e['wald.CR1'].p, id + ' CR1 p');
    assert.equal(w.df2, e['wald.CR1'].df2);
    w = robust.wald(f, L, { type: 'CR2', cluster });
    assert.equal(w.method, 'HTZ');
    near(w.F, e['wald.CR2'].F, id + ' HTZ F'); near(w.df2, e['wald.CR2'].df2, id + ' HTZ df'); near(w.p, e['wald.CR2'].p, id + ' HTZ p');
    if (!e['anova2.HC3']) continue;
    const mine = models[id].terms;
    let a = robust.anova(f, { type: 2, robust: 'HC3' });
    nearAll(mine.map(t => a.row(t).F), e['anova2.HC3'].F, id + ' Type II HC3 F');
    nearAll(mine.map(t => a.row(t).p), e['anova2.HC3'].p, id + ' Type II HC3 p');
    assert.deepEqual(mine.map(t => a.row(t).df), e['anova2.HC3'].df);
    a = robust.anova(f, { type: 2, robust: 'CR1', cluster });
    nearAll(mine.map(t => a.row(t).F), e['anova2.CR1'].F, id + ' Type II CR1 F');
    nearAll(mine.map(t => a.row(t).p), e['anova2.CR1'].p, id + ' Type II CR1 p');
    a = robust.anova(f, { type: 3, robust: 'HC3' });
    nearAll(mine.map(t => a.row(t).F), e['anova3.HC3'].F, id + ' Type III HC3 F');
    nearAll(mine.map(t => a.row(t).p), e['anova3.HC3'].p, id + ' Type III HC3 p');
  }
});

test('stored reference cases: G9.ols.HC1, HC3, CR1; G9.fixedEffects.1; C9.3 did and event study', () => {
  const tolOf = c => ({ rel: c.tol?.rel ?? 1e-9, abs: c.tol?.abs ?? 1e-12 });
  const check = (id, got) => {
    const c = stored.get(id), t = tolOf(c);
    for (const [key, value] of Object.entries(got)) {
      assert.ok(key in c.expect, id + ': no expected value named ' + key);
      near(value, c.expect[key], id + ' ' + key, t.rel, t.abs);
    }
  };
  let a = stored.get('G9.ols.CR1').args[0];
  let f = lm.fit({ response: 'y', terms: ['x1', 'x2'] }, a);
  for (const [id, options] of [['G9.ols.HC1', { type: 'HC1' }], ['G9.ols.HC3', { type: 'HC3' }], ['G9.ols.CR1', { type: 'CR1', cluster: 'unit' }]]) {
    const se = diagSe(robust.vcov(f, options).cov);
    check(id, { b0: f.coefficients[0], b1: f.coefficients[1], b2: f.coefficients[2], se0: se[0], se1: se[1], se2: se[2] });
  }
  // Unit dummies in the model and counted in K (the stored "count absorbed means" variant).
  f = lm.fit({ response: 'y', terms: ['x1', 'x2', 'unit'] }, stored.get('G9.fixedEffects.1').args[0]);
  let se = diagSe(robust.vcov(f, { type: 'CR1', cluster: 'unit' }).cov);
  check('G9.fixedEffects.1', { seCR1_1: se[1], seCR1_2: se[2] });

  a = stored.get('C9.3.did.1').args;
  f = lm.fit({ response: 'y', terms: ['treated', 'post', 'treated:post'] }, a);
  const row = robust.coefficients(f, { type: 'CR1', cluster: 'unit' }).row('treated:post');
  check('C9.3.did.1', { 'se.cluster': row.se, 't.cluster': row.t, 'p.cluster': row.p, 'df.cluster': row.df });

  a = stored.get('C9.3.eventstudy.1').args;
  const d = { unit: a.unit, time: a.time, y: a.y }, terms = ['unit', 'time'], got = {};
  for (const r of [-3, -2, 0, 1, 2, 3]) {
    const name = 'e' + (r < 0 ? 'm' + -r : r);
    d[name] = a.time.map((t, i) => +(a.treated[i] === 1 && t - a.treatmentStart === r));
    terms.push(name);
  }
  f = lm.fit({ response: 'y', terms, factors: { unit: true, time: true } }, d);
  const table = robust.coefficients(f, { type: 'CR1', cluster: 'unit' });
  for (const r of ['m3', 'm2', '0', '1', '2', '3']) got['se.cluster.' + r] = table.row('e' + r).se;
  check('C9.3.eventstudy.1', got);
});

test('deliberate errors are caught: HC2 without the leverage, CR1 without (N - 1)/(N - K), CR2 as CR0', () => {
  const f = fits.d1, e = refs.d1.expect;
  const differs = (got, want) => got.some((v, i) => Math.abs(v - want[i]) > TOL * Math.abs(want[i]) + 1e-12 * Math.max(...want.map(Math.abs)));
  // HC2 with the 1 / (1 - h) factor left out is HC0: it must miss the HC2 reference, everywhere on the diagonal.
  const noLeverage = robust.vcov(f, { type: 'HC0' }).cov, hc2 = flat(robust.vcov(f, { type: 'HC2' }).cov);
  assert.ok(differs(flat(noLeverage), e.HC2));
  assert.ok(!differs(hc2, e.HC2));
  noLeverage.forEach((r, j) => assert.ok(Math.abs(r[j] - e.HC2[j * (f.p + 1)]) > 1e-3 * e.HC2[j * (f.p + 1)], 'diagonal ' + j));
  const G = e.G, plain = flat(robust.vcov(f, { type: 'CR0', cluster: 'cl' }).cov).map(v => v * G / (G - 1));
  assert.ok(differs(plain, e.CR1)); // G / (G - 1) alone is not the CR1 of TA-G9-1
  assert.ok(differs(flat(robust.vcov(f, { type: 'CR0', cluster: 'cl' }).cov), e.CR2));
  assert.ok(differs(flat(robust.vcov(f, { type: 'HC3' }).cov), e.HC4));
});

test('fewer than 5 clusters: SEs but no P, with the reason; joint tests above G - 1 refused; bootstrap hook', () => {
  const d = refs.d2.data, four = d.cl.map(c => 'c' + (c % 4));
  const f = fits.d2;
  const table = robust.coefficients(f, { cluster: four });
  assert.equal(table.nClusters, 4);
  for (const r of table.rows) {
    assert.ok(Number.isFinite(r.se) && Number.isFinite(r.t));
    assert.ok(Number.isNaN(r.p) && Number.isNaN(r.lower) && r.pAvailable === false);
    assert.equal(r.pReason, 'fewer-than-5-clusters');
  }
  const all = f.names.slice(1).map((_, j) => f.names.map((__, l) => +(l === j + 1)));
  assert.equal(robust.wald(f, all, { cluster: four }).pReason, 'fewer-than-5-clusters');
  assert.equal(robust.anova(f, { robust: 'CR2', cluster: four }).row('A').pReason, 'fewer-than-5-clusters');
  // 5 clusters: P for one coefficient, none for a joint test of 6 (more than G - 1 = 4).
  const five = d.cl.map(c => 'c' + (c % 5));
  assert.ok(robust.coefficients(f, { cluster: five }).rows.every(r => r.pAvailable && r.p >= 0 && r.p <= 1 && r.lower < r.upper));
  const w = robust.wald(f, all, { cluster: five });
  assert.equal(w.q, 6);
  assert.ok(Number.isNaN(w.p) && w.pReason === 'more-constraints-than-clusters-minus-1');
  assert.equal(robust.wald(f, all.slice(0, 4), { cluster: five }).pAvailable, true);
  // The wild cluster bootstrap (TA-G9-10) is due below 50 clusters and is not built here.
  assert.deepEqual(table.bootstrap, { rule: 'TA-G9-10', due: true, built: false });
  const many = Array.from({ length: f.n }, (_, i) => i % 50);
  assert.equal(robust.vcov(f, { cluster: many }).bootstrap.due, false);
  assert.equal(robust.vcov(f).bootstrap, null);
  assert.equal(robust.vcov(f, { cluster: d.cl.map(() => 'same') }).reason, 'one-cluster');
});

test('a leverage-one row: HC2, HC3, HC4 undefined and flagged; HC0, HC1 and the cluster forms still given', () => {
  // The only row of group c: its indicator fits it exactly, so h = 1 and the residual is 0.
  const data = { y: [1.2, 2.3, 1.9, 3.1, 2.8, 3.9, 9.5], x: [1, 2, 3, 4, 5, 6, 7], g: ['a', 'a', 'a', 'b', 'b', 'b', 'c'], cl: [1, 2, 3, 4, 5, 6, 7] };
  const f = lm.fit({ response: 'y', terms: ['x', 'g'] }, data);
  for (const type of ['HC2', 'HC3', 'HC4']) {
    const v = robust.vcov(f, { type });
    assert.equal(v.defined, false);
    assert.equal(v.reason, 'leverage-one');
    assert.deepEqual(v.leverageOne, [6]);
    assert.ok(v.cov.flat().every(Number.isNaN));
    const table = robust.coefficients(f, { type });
    assert.ok(table.rows.every(r => Number.isNaN(r.se) && Number.isNaN(r.p) && r.pReason === 'leverage-one'));
    assert.equal(robust.wald(f, [[0, 1, 0, 0]], { type }).pReason, 'leverage-one');
  }
  for (const type of ['HC0', 'HC1']) {
    const v = robust.vcov(f, { type });
    assert.ok(v.defined && v.cov.flat().every(Number.isFinite));
    assert.deepEqual(v.leverageOne, [6]);
  }
  const cr2 = robust.vcov(f, { type: 'CR2', cluster: 'cl' }); // generalised inverse: defined
  assert.ok(cr2.defined && cr2.cov.flat().every(Number.isFinite));
});

test('aliased columns stay NaN; bad requests are refused', () => {
  const d = refs.d1.data, f = lm.fit({ response: 'y', terms: ['x1', 'x2', 'twice'] }, { ...d, twice: d.x1.map(v => 2 * v) });
  const v = robust.vcov(f), plain = robust.vcov(lm.fit({ response: 'y', terms: ['x1', 'x2'] }, d));
  assert.ok(Number.isNaN(v.cov[3][3]) && Number.isNaN(v.cov[0][3]));
  near(v.cov[1][1], plain.cov[1][1], 'aliased fit HC3');
  assert.throws(() => robust.wald(f, [[0, 0, 0, 1]]), /aliased/);
  assert.throws(() => robust.vcov(f, { type: 'HC3', cluster: 'cl' }), /does not take a cluster/);
  assert.throws(() => robust.vcov(f, { type: 'CR2' }), /needs a cluster/);
  assert.throws(() => robust.vcov(f, { type: 'HC5' }), /unknown type/);
  assert.throws(() => robust.vcov(f, { cluster: [1, 2] }), /cluster must/);
  assert.throws(() => robust.vcov(f, { cluster: d.cl.map((c, i) => (i === 3 ? null : c)) }), /missing in row 4/);
  assert.equal(robust.wald(f, [[0, 1, 0, 0], [0, 2, 0, 0]]).pReason, 'hypotheses-dependent');
});

test('cluster ids 1 and "1" are one cluster', () => {
  const f = fits.d2, ids = refs.d2.data.cl, mixed = ids.map((c, i) => (i % 2 ? String(c) : c));
  const v = robust.vcov(f, { type: 'CR2', cluster: mixed });
  assert.equal(v.nClusters, refs.d2.expect.G);
  nearAll(flat(v.cov), refs.d2.expect.CR2, 'mixed ids CR2');
});

test('count of reference values compared', () => { console.log('values compared to references: ' + counted); });
