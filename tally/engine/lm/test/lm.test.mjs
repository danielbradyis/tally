// Linear-model core against the reference cases (numbers from R, NumPy, SciPy, statsmodels;
// no code taken). Run: npm test. Each case is compared to its own stated tolerance; the
// earlier set (reference-values.json) states none, so 1e-9 relative is used there.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm, designMatrix } from '../lm.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const load = p => JSON.parse(readFileSync(here(p), 'utf8')).cases;
const R = '../../../docs/research/2026-11-16 R reference values/';
const cases = new Map([...load(R + 'refs-step2.json'), ...load(R + 'refs-2.json'),
  ...load('../../../docs/research/2026-11-followup/reference-values.json')].map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const lm = createLm({ la, dist: await loadDist() });

const tolOf = (c, key) => ({ rel: c.tol?.relByField?.[key] ?? c.tol?.rel ?? 1e-9, abs: c.tol?.abs ?? 1e-12 });
const close = (got, want, t) => Number.isFinite(got) && Math.abs(got - want) <= t.abs + t.rel * Math.abs(want);
// Keys of `got` that miss the case's expected value.
function misses(id, got) {
  const c = cases.get(id), out = [];
  for (const [key, value] of Object.entries(got)) {
    assert.ok(key in c.expect, id + ': no expected value named ' + key);
    if (!close(value, c.expect[key], tolOf(c, key))) out.push(`${key}: got ${value}, expected ${c.expect[key]}`);
  }
  return out;
}
const covered = [];
function check(id, got) {
  assert.deepEqual(misses(id, got), [], id);
  covered.push(`${id}: ${Object.keys(got).length} of ${Object.keys(cases.get(id).expect).length} values`);
}
after(() => console.log('Reference values checked\n  ' + covered.join('\n  ')));

const col = (rows, j) => rows.map(r => r[j]);
const designData = (a, names) => Object.fromEntries([...names.map((f, j) => [f, col(a.design, j)]), ['y', a.y]]);
const subsets = (names, most) => { // interactions in standard order by size
  const out = [];
  for (let size = 1; size <= most; size++) (function go(start, chosen) {
    if (chosen.length === size) { out.push(chosen); return; }
    for (let i = start; i < names.length; i++) go(i + 1, chosen.concat(names[i]));
  })(0, []);
  return out;
};
const stack = groups => ({ g: groups.flatMap((v, i) => v.map(() => 'g' + i)), y: groups.flat() });
const anovaKeys = (table, map, fields = ['F', 'p']) => Object.fromEntries(Object.entries(map).flatMap(([term, name]) =>
  fields.map(f => [name + '.' + f, table.row(term)[f === 'SS' ? 'ss' : f]])));

test('C3.11 two-level factorial: effects, and the curvature test', () => {
  let a = cases.get('C3.11.effects.1').args;
  let f = lm.fit({ response: 'y', terms: subsets(a.factors, 4).map(s => s.join(':')) }, designData(a, a.factors));
  assert.equal(f.dfResidual, 0);
  check('C3.11.effects.1', Object.fromEntries(f.names.slice(1).map((n, j) => ['effect.' + n.replaceAll(':', ''), 2 * f.coefficients[j + 1]])));
  a = cases.get('C3.11.curvature.1').args;
  const d = designData(a, a.factors);
  d.centre = a.design.map(r => +r.every(v => v === 0));
  f = lm.fit({ response: 'y', terms: [...subsets(a.factors, 3).map(s => s.join(':')), 'centre'] }, d);
  const c = f.coef('centre');
  check('C3.11.curvature.1', { meanFactorial: f.coefficients[0], curvature: c.estimate, F: c.t ** 2, p: c.p,
    ssCurvature: lm.anova(f, { type: 1 }).row('centre').ss, msPureError: f.sigma ** 2, dfPureError: f.dfResidual });
});

test('C3.12 fractional factorial and Plackett-Burman: main effects with se, t and p', () => {
  for (const id of ['C3.12.fracfact.1', 'C3.12.pb.1']) {
    const a = cases.get(id).args, f = lm.fit({ response: 'y', terms: a.factors }, designData(a, a.factors));
    const got = { dfResidual: f.dfResidual };
    for (const n of a.factors) {
      const c = f.coef(n);
      Object.assign(got, { ['effect.' + n]: 2 * c.estimate, ['seEffect.' + n]: 2 * c.se, ['t.' + n]: c.t, ['p.' + n]: c.p });
    }
    check(id, got);
  }
});

test('C3.13 response surfaces: second-order coefficients and lack of fit', () => {
  for (const id of ['C3.13.ccd.1', 'C3.13.bbd.1']) {
    const a = cases.get(id).args, x = ['x1', 'x2', 'x3'], d = designData(a, x);
    d.point = a.design.map(r => JSON.stringify(r));
    const terms = [...x, 'x1:x1', 'x2:x2', 'x3:x3', 'x1:x2', 'x1:x3', 'x2:x3'];
    const f = lm.fit({ response: 'y', terms }, d), pure = lm.fit({ response: 'y', terms: ['point'] }, d);
    const lof = lm.compare(f, pure), got = { r2: f.r2, sigma: f.sigma, dfResidual: f.dfResidual,
      'lof.ss': lof.ss, 'lof.df': lof.df, 'lof.F': lof.F, 'lof.p': lof.p, 'pureError.ss': pure.rss, 'pureError.df': pure.dfResidual };
    ['b0', 'b1', 'b2', 'b3', 'b11', 'b22', 'b33', 'b12', 'b13', 'b23'].forEach((k, j) => { got['coef.' + k] = f.coefficients[j]; got['se.' + k] = f.se[j]; });
    check(id, got);
  }
});

test('C3.14 mixture model with no intercept', () => {
  const a = cases.get('C3.14.mixture.1').args, x = ['x1', 'x2', 'x3'], d = designData(a, x);
  const f = lm.fit({ response: 'y', intercept: false, terms: [...x, 'x1:x2', 'x1:x3', 'x2:x3'] }, d);
  const mean = lm.fit({ response: 'y', terms: [] }, d), F = lm.compare(mean, f);
  const got = { sse: f.rss, dfResidual: f.dfResidual, sigma: f.sigma, r2: 1 - f.rss / mean.rss, F: F.F, pF: F.p };
  ['b1', 'b2', 'b3', 'b12', 'b13', 'b23'].forEach((k, j) => Object.assign(got, { ['coef.' + k]: f.coefficients[j], ['se.' + k]: f.se[j], ['t.' + k]: f.t[j], ['p.' + k]: f.pValues[j] }));
  check('C3.14.mixture.1', got);
});

test('regressions: C8.28, C9.3 (classical part), C23.3, C23.5, G9.ols.nonrobust', () => {
  let a = cases.get('C8.28.simpleslopes.1').args;
  let f = lm.fit({ response: 'y', terms: ['x', 'm', 'x:m'] }, a);
  check('C8.28.simpleslopes.1', { 'coef.b0': f.coefficients[0], 'coef.x': f.coefficients[1], 'coef.m': f.coefficients[2], 'coef.xm': f.coefficients[3], dfResidual: f.dfResidual });

  a = cases.get('C9.3.did.1').args;
  f = lm.fit({ response: 'y', terms: ['treated', 'post', 'treated:post'] }, a);
  let c = f.coef('treated:post');
  check('C9.3.did.1', { did: c.estimate, 'se.classical': c.se, 't.classical': c.t, 'p.classical': c.p, 'df.classical': f.dfResidual });

  a = cases.get('C23.3.linearity.1').args;
  const d = { x: a.x, y: a.y, standard: a.x.map(String) };
  f = lm.fit({ response: 'y', terms: ['x'] }, d);
  const pure = lm.fit({ response: 'y', terms: ['standard'] }, d), lof = lm.compare(f, pure);
  c = lm.fit({ response: 'y', terms: ['x', 'x:x'] }, d).coef('x:x');
  check('C23.3.linearity.1', { intercept: f.coefficients[0], slope: f.coefficients[1], 'se.intercept': f.se[0], 'se.slope': f.se[1],
    r2: f.r2, sResidual: f.sigma, 'lof.ss': lof.ss, 'lof.df': lof.df, 'pureError.ss': pure.rss, 'pureError.df': pure.dfResidual,
    'lof.F': lof.F, 'lof.p': lof.p, 'quadratic.coef': c.estimate, 'quadratic.se': c.se, 'quadratic.t': c.t, 'quadratic.p': c.p });

  a = cases.get('C23.5.sn.1').args;
  f = lm.fit({ response: 'y', terms: ['x'] }, { x: a.stress.map(Math.log10), y: a.cycles.map(Math.log10) });
  check('C23.5.sn.1', { intercept: f.coefficients[0], slope: f.coefficients[1], 'se.intercept': f.se[0], 'se.slope': f.se[1], sigma: f.sigma, dfResidual: f.dfResidual });

  f = lm.fit({ response: 'y', terms: ['x1', 'x2'] }, cases.get('G9.ols.nonrobust').args[0]);
  check('G9.ols.nonrobust', { b0: f.coefficients[0], b1: f.coefficients[1], b2: f.coefficients[2], se0: f.se[0], se1: f.se[1], se2: f.se[2] });
});

test('C9.3 event study: coefficients of the two-way dummy model', () => {
  const a = cases.get('C9.3.eventstudy.1').args, d = { unit: a.unit, time: a.time, y: a.y }, got = {}, terms = ['unit', 'time'];
  for (const r of [-3, -2, 0, 1, 2, 3]) {
    const name = 'e' + (r < 0 ? 'm' + -r : r);
    d[name] = a.time.map((t, i) => +(a.treated[i] === 1 && t - a.treatmentStart === r));
    terms.push(name);
  }
  const f = lm.fit({ response: 'y', terms, factors: { unit: true, time: true } }, d);
  assert.deepEqual(f.aliased, []);
  for (const r of ['m3', 'm2', '0', '1', '2', '3']) got['coef.' + r] = f.coef('e' + r).estimate;
  check('C9.3.eventstudy.1', got);
});

test('one-way error terms: C5.14, C3.18, G1.anova.1; C8.5 variance inflation', () => {
  for (const id of ['C5.14.scheffe.1', 'C3.18.trend.1', 'C3.18.trend.2']) {
    const f = lm.fit({ response: 'y', terms: ['g'] }, stack(cases.get(id).args.groups));
    check(id, id.startsWith('C3') ? { mse: f.sigma ** 2, dfError: f.dfResidual } : { mse: f.sigma ** 2 });
  }
  const f = lm.fit({ response: 'y', terms: ['g'] }, stack(cases.get('G1.anova.1').args[0]));
  const row = lm.anova(f, { type: 1 }).row('g');
  check('G1.anova.1', { F: row.F, p: row.p });

  const a = cases.get('C8.5.vif.1').args, d = Object.fromEntries(a.columns.map((n, j) => [n, col(a.x, j)])), got = {};
  for (const n of a.columns) {
    const r2 = lm.fit({ response: n, terms: a.columns.filter(m => m !== n) }, d).r2;
    got['vif.' + n] = 1 / (1 - r2); got['tolerance.' + n] = 1 - r2;
  }
  check('C8.5.vif.1', got);
});

test('G1.twoWay: Type II and Type III on an unbalanced 2 x 3 (TA-E-3)', () => {
  const d = cases.get('G1.twoWay.type2').args[0], map = { geno: 'geno', treat: 'treat', 'geno:treat': 'geno:treat' };
  const f = lm.fit({ response: 'y', terms: ['geno', 'treat', 'geno:treat'] }, d);
  const t2 = lm.anova(f, { type: 2 }), t3 = lm.anova(f, { type: 3 });
  check('G1.twoWay.type2', anovaKeys(t2, map, ['SS', 'F', 'p']));
  check('G1.twoWay.type3', anovaKeys(t3, map, ['SS', 'F', 'p']));
  const eta = Object.fromEntries(t2.rows.map(r => [r.term + '.partialEta2', r.ss / (r.ss + t2.residual.ss)]));
  check('G1.effects.partial.1', eta);
  // The spec's rounded figures (TA-E-3).
  assert.equal(t2.row('geno').F.toFixed(5), '17.58332');
  assert.equal(t3.row('geno').F.toFixed(5), '19.59416');
  assert.equal(t3.row('geno:treat').F.toFixed(6), '8.367133');
  // Type III does not depend on the coding the fit used; Type I sums to the model SS.
  const viaSum = lm.anova(lm.fit({ response: 'y', contrasts: 'sum', terms: ['geno', 'treat', 'geno:treat'] }, d), { type: 3 });
  viaSum.rows.forEach((r, i) => assert.ok(Math.abs(r.ss - t3.rows[i].ss) < 1e-10));
  const t1 = lm.anova(f, { type: 1 }), mean = lm.fit({ response: 'y', terms: [] }, d);
  assert.ok(Math.abs(t1.rows.reduce((s, r) => s + r.ss, 0) - (mean.rss - f.rss)) < 1e-10);
});

test('deliberate error: Type I passed off as Type II fails on the unbalanced case', () => {
  const d = cases.get('G1.twoWay.type2').args[0], map = { geno: 'geno', treat: 'treat', 'geno:treat': 'geno:treat' };
  const f = lm.fit({ response: 'y', terms: ['geno', 'treat', 'geno:treat'] }, d);
  const wrong = misses('G1.twoWay.type2', anovaKeys(lm.anova(f, { type: 1 }), map, ['SS', 'F', 'p']));
  assert.deepEqual(wrong.map(m => m.split(':')[0]), ['geno.SS', 'geno.F', 'geno.p']);
  // and Type III passed off as Type II fails on both main effects
  assert.equal(misses('G1.twoWay.type2', anovaKeys(lm.anova(f, { type: 3 }), map, ['SS', 'F', 'p'])).length, 6);
});

test('designs: G1.rcbd, G1.latinSquare, G1.splitPlot (fixed-effects parts), G7.ancova', () => {
  let d = cases.get('G1.rcbd.1').args[0];
  let f = lm.fit({ response: 'y', terms: ['block', 'trt'] }, d), t = lm.anova(f, { type: 2 });
  check('G1.rcbd.1', { ...anovaKeys(t, { trt: 'trt', block: 'block' }), MSE: t.residual.ms, 'trt.SS': t.row('trt').ss });

  d = cases.get('G1.latinSquare.1').args[0];
  t = lm.anova(lm.fit({ response: 'y', terms: ['row', 'col', 'trt'] }, d), { type: 2 });
  check('G1.latinSquare.1', { 'trt.F': t.row('trt').F, 'trt.p': t.row('trt').p, 'row.F': t.row('row').F, 'col.F': t.row('col').F, MSE: t.residual.ms });

  d = cases.get('G1.splitPlot.1').args[0];
  t = lm.anova(lm.fit({ response: 'y', terms: ['block', 'forage', 'block:forage', 'N', 'forage:N'] }, d), { type: 1 });
  check('G1.splitPlot.1', { 'N.F': t.row('N').F, 'N.p': t.row('N').p, 'forageN.F': t.row('forage:N').F, 'forageN.p': t.row('forage:N').p,
    'MS.subPlotError': t.residual.ms, 'MS.mainPlotError': t.row('block:forage').ms, 'forage.F': t.row('forage').ms / t.row('block:forage').ms });

  d = cases.get('G7.ancova.1').args[0];
  f = lm.fit({ response: 'y', terms: ['g', 'x'] }, d);
  t = lm.anova(f, { type: 3 });
  const slopes = lm.anova(lm.fit({ response: 'y', terms: ['g', 'x', 'g:x'] }, d), { type: 1 }).row('g:x');
  check('G7.ancova.1', { ...anovaKeys(t, { g: 'g', x: 'x' }), slope: f.coef('x').estimate, 'slopes.F': slopes.F, 'slopes.p': slopes.p });
});

test('C4.3 crossover: subject nested in sequence is aliased and named; Type II F', () => {
  const a = cases.get('C4.3.abe.1').args, n = a.sequence.length, d = { subject: [], sequence: [], period: [], formulation: [], y: [] };
  for (let i = 0; i < n; i++) for (const p of [1, 2]) {
    d.subject.push('s' + String(i + 1).padStart(2, '0')); d.sequence.push(a.sequence[i]); d.period.push('p' + p);
    d.formulation.push(a.sequence[i][p - 1]); d.y.push(Math.log(a['period' + p][i]));
  }
  const f = lm.fit({ response: 'y', terms: ['sequence', 'subject', 'period', 'formulation'] }, d);
  assert.deepEqual(f.aliasedTerms, ['subject']);
  assert.equal(f.aliased.length, 1);
  assert.equal(f.rank, f.p - 1);
  assert.ok(Number.isNaN(f.coef(f.aliased[0].column).estimate));
  const t = lm.anova(f, { type: 2 }), c = f.coef('formulationT');
  check('C4.3.abe.1', { logDifference: c.estimate, se: c.se, df: f.dfResidual, mse: f.sigma ** 2,
    'F.formulation': t.row('formulation').F, 'p.formulation': t.row('formulation').p, 'F.period': t.row('period').F, 'p.period': t.row('period').p });
});

test('rank: aliased terms named left to right; column scale does not change the rank', () => {
  const d = cases.get('G1.twoWay.type2').args[0], terms = ['geno', 'treat', 'geno:treat'];
  const base = lm.fit({ response: 'y', terms }, d);
  // a copy of geno in other units is aliased, whatever its size
  for (const k of [1e-12, 1, 1e12]) {
    const f = lm.fit({ response: 'y', terms: [...terms, 'copy'] }, { ...d, copy: d.geno.map(g => (g === 'KO' ? 3 * k : 7 * k)) });
    assert.deepEqual(f.aliased, [{ column: 'copy', term: 'copy' }]);
    assert.equal(f.rank, 6);
    assert.ok(Math.abs(f.rss - base.rss) < 1e-10);
    const t = lm.anova(f, { type: 1 }).row('copy');
    assert.equal(t.df, 0);
    assert.ok(Number.isNaN(t.F));
  }
  // an independent column 1e-12 times smaller is kept, and its coefficient scales back
  const z = d.y.map((_, i) => Math.sin(i + 1));
  const big = lm.fit({ response: 'y', terms: [...terms, 'z'] }, { ...d, z });
  const small = lm.fit({ response: 'y', terms: [...terms, 'z'] }, { ...d, z: z.map(v => v * 1e-12) });
  assert.deepEqual(small.aliased, []);
  assert.ok(Math.abs(small.coef('z').estimate * 1e-12 / big.coef('z').estimate - 1) < 1e-9);
  assert.ok(Math.abs(small.coef('z').t / big.coef('z').t - 1) < 1e-9);
  // an empty cell: the interaction column of the missing cell is aliased
  const keep = d.y.map((_, i) => !(d.geno[i] === 'WT' && d.treat[i] === 'low'));
  const cut = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.filter((_, i) => keep[i])]));
  const f = lm.fit({ response: 'y', terms }, cut);
  assert.deepEqual(f.aliased, [{ column: 'genoWT:treatlow', term: 'geno:treat' }]);
  assert.equal(lm.anova(f, { type: 2 }).row('geno:treat').df, 1);
});

test('coding: treatment and sum-to-zero give the same fit; balanced types agree; bad input throws', () => {
  const d = cases.get('G1.rcbd.1').args[0];
  const a = lm.fit({ response: 'y', terms: ['block', 'trt'] }, d), b = lm.fit({ response: 'y', contrasts: 'sum', terms: ['block', 'trt'] }, d);
  assert.ok(Math.abs(a.rss - b.rss) < 1e-10);
  a.fitted.forEach((v, i) => assert.ok(Math.abs(v - b.fitted[i]) < 1e-10));
  assert.ok(Math.abs(b.coefficients[0] - d.y.reduce((s, v) => s + v, 0) / d.y.length) < 1e-10); // sum coding: the grand mean
  assert.deepEqual(b.names.slice(0, 3), ['(Intercept)', 'block1', 'block2']);
  assert.deepEqual(a.names.slice(0, 3), ['(Intercept)', 'blockb2', 'blockb3']);
  const [t1, t2, t3] = [1, 2, 3].map(type => lm.anova(a, { type }));
  t1.rows.forEach((r, i) => { assert.ok(Math.abs(r.ss - t2.rows[i].ss) < 1e-9); assert.ok(Math.abs(r.ss - t3.rows[i].ss) < 1e-9); });
  // no intercept: the first factor takes one indicator per level (cell means)
  const m = designMatrix({ response: 'y', intercept: false, terms: ['trt', 'block'] }, d);
  assert.deepEqual(m.names.slice(0, 5), ['trtT1', 'trtT2', 'trtT3', 'trtT4', 'blockb2']);
  // levels in a given order set the baseline
  const g = lm.fit({ response: 'y', terms: ['trt'], factors: { trt: ['T4', 'T3', 'T2', 'T1'] } }, d);
  assert.deepEqual(g.names, ['(Intercept)', 'trtT3', 'trtT2', 'trtT1']);
  assert.throws(() => lm.fit({ response: 'y', terms: ['nope'] }, d), TypeError);
  assert.throws(() => lm.fit({ response: 'y', terms: ['x'] }, { y: [1, 2, 3], x: [1, NaN, 2] }), TypeError);
  assert.throws(() => lm.fit({ response: 'y', terms: ['x'] }, { y: [1, 2, Infinity], x: [1, 2, 3] }), TypeError);
  assert.throws(() => lm.anova(a, { type: 4 }), TypeError);
  // a blank cell in a factor is refused, never analysed as a group
  for (const blank of [null, undefined, '', NaN]) assert.throws(() => lm.fit({ response: 'y', terms: ['g'] }, { y: [1, 2, 3, 4], g: ['a', blank, 'b', 'b'] }), /missing value \(row 2\)/);
  // compare refuses another response, and a pair of models that are not nested
  const one = lm.fit({ response: 'y', terms: ['block'] }, d);
  assert.ok(lm.compare(one, a).F > 0);
  assert.throws(() => lm.compare(one, lm.fit({ response: 'y2', terms: ['block', 'trt'] }, { ...d, y2: d.y.map(v => 2 * v) })), /different responses/);
  assert.throws(() => lm.compare(lm.fit({ response: 'y', terms: ['trt'] }, d), lm.fit({ response: 'y', terms: ['block', 'z'] }, { ...d, z: d.y.map((_, i) => Math.cos(i)) })), /not contained/);
  assert.ok(Number.isNaN(createLm({ la }).fit({ response: 'y', terms: ['trt'] }, d).pValues[1])); // no dist, no p
});
