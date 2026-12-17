// Designed-experiment analyses against the reference cases (numbers from R 4.3.3: stats lm, BsMD,
// unrepx, rsm, AlgDesign; no code taken) at each case's own tolerance, plus structure checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createDoe } from '../doe.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const R = '../../../docs/research/2026-11-16 R reference values/';
const cases = new Map(JSON.parse(readFileSync(here(R + 'refs-step2.json'), 'utf8')).cases.map(c => [c.id, c]));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const doe = createDoe({ la, dist: await loadDist() });

const tolOf = (c, key) => ({ rel: c.tol?.relByField?.[key] ?? c.tol?.rel ?? 1e-9, abs: c.tol?.abs ?? 1e-12 });
const close = (got, want, t) => Number.isFinite(got) && Math.abs(got - want) <= t.abs + t.rel * Math.abs(want);
let checked = 0;
function check(id, got) {
  const c = cases.get(id), bad = [];
  for (const [key, value] of Object.entries(got)) {
    assert.ok(key in c.expect, id + ': no expected value named ' + key);
    checked++;
    if (!close(value, c.expect[key], tolOf(c, key))) bad.push(`${key}: got ${value}, expected ${c.expect[key]}`);
  }
  assert.deepEqual(bad, [], id);
  return Object.keys(got).length;
}
const wrong = (id, got) => Object.entries(got).filter(([k, v]) => !close(v, cases.get(id).expect[k], tolOf(cases.get(id), k))).length;
const flat = (prefix, rows, key = 'term', val = 'effect') => Object.fromEntries(rows.map(r => [prefix + '.' + r[key], r[val]]));

test('C3.11.effects.1: 2^4 effects, half-normal scores, Lenth (15 effects)', () => {
  const c = cases.get('C3.11.effects.1'), r = doe.factorialEffects(c.args);
  const got = { ...flat('effect', r.effects) };
  for (const h of r.halfNormal) { got['halfNormal.rank.' + h.term] = h.rank; got['halfNormal.q.' + h.term] = h.q; }
  Object.assign(got, { 'lenth.s0': r.lenth.s0, 'lenth.pse': r.lenth.pse, 'lenth.df': r.lenth.df, 'lenth.me': r.lenth.me, 'lenth.sme': r.lenth.sme });
  assert.equal(check('C3.11.effects.1', got), Object.keys(c.expect).length, 'every expected value compared');
  assert.equal(r.dfResidual, 0); assert.ok(Number.isNaN(r.effects[0].se)); // unreplicated: no error term
  assert.equal(wrong('C3.11.effects.1', { 'lenth.pse': r.lenth.pse * 1.0001 }), 1); // deliberate error is caught
});

test('C3.11.curvature.1: centre points', () => {
  const c = cases.get('C3.11.curvature.1');
  assert.equal(check('C3.11.curvature.1', doe.curvatureCheck(c.args)), 8);
});

test('C3.12.fracfact.1: 2^(5-2), generators, alias matrix, resolution', () => {
  const c = cases.get('C3.12.fracfact.1'), r = doe.fractionalFactorial({ ...c.args });
  const got = { ...flat('effect', r.effects), ...flat('seEffect', r.effects, 'term', 'se'), ...flat('t', r.effects, 'term', 't'), ...flat('p', r.effects, 'term', 'p'),
    dfResidual: r.dfResidual, resolution: r.resolution };
  r.wordsOfLength.forEach((n, i) => { got['wordsOfLength.' + (i + 1)] = n; });
  Object.assign(got, r.aliasMatrix && Object.fromEntries(Object.entries(r.aliasMatrix).map(([k, v]) => ['alias.' + k, v])));
  assert.equal(check('C3.12.fracfact.1', got), Object.keys(c.expect).length, 'every expected value compared');
  assert.deepEqual(r.definingRelation.map(w => w.word), ['ABD', 'ACE', 'BCDE']);
  assert.equal(r.partialAliasing, false);
  const chainOf = t => r.aliasChains.find(ch => ch.some(x => x.term === t)).map(x => x.term + (x.sign < 0 ? '-' : '+'));
  assert.deepEqual(chainOf('A'), ['A+', 'BD+', 'CE+', 'ABCDE+']); // A + BD + CE + ABCDE
  assert.deepEqual(chainOf('BC'), ['BC+', 'DE+', 'ABE+', 'ACD+']); // I = ABD = ACE = BCDE
});

test('C3.12.pb.1: Plackett-Burman main effects and partial aliasing', () => {
  const c = cases.get('C3.12.pb.1'), r = doe.plackettBurman(c.args);
  const got = { ...flat('effect', r.effects), ...flat('seEffect', r.effects, 'term', 'se'), ...flat('t', r.effects, 'term', 't'), ...flat('p', r.effects, 'term', 'p'),
    dfResidual: r.dfResidual, ...Object.fromEntries(Object.entries(r.aliasMatrix).map(([k, v]) => ['alias.' + k, v])) };
  assert.equal(check('C3.12.pb.1', got), Object.keys(c.expect).length);
  assert.equal(r.partialAliasing, true);
});

for (const id of ['C3.13.ccd.1', 'C3.13.bbd.1']) {
  test(id + ': second-order surface, lack of fit, canonical analysis', () => {
    const c = cases.get(id), r = doe.responseSurface({ design: c.args.design, y: c.args.y, factors: ['x1', 'x2', 'x3'], order: 2 });
    const got = { ...flat('coef', r.coefficients, 'label', 'estimate'), ...flat('se', r.coefficients, 'label', 'se'), r2: r.r2, sigma: r.sigma, dfResidual: r.dfResidual,
      'lof.ss': r.lackOfFit.ss, 'lof.df': r.lackOfFit.df, 'pureError.ss': r.lackOfFit.pureError.ss, 'pureError.df': r.lackOfFit.pureError.df, 'lof.F': r.lackOfFit.F, 'lof.p': r.lackOfFit.p,
      'stationary.x1': r.canonical.stationary[0], 'stationary.x2': r.canonical.stationary[1], 'stationary.x3': r.canonical.stationary[2], 'stationary.yhat': r.canonical.stationaryValue,
      'eigen.0': r.canonical.eigenvalues[0], 'eigen.1': r.canonical.eigenvalues[1], 'eigen.2': r.canonical.eigenvalues[2] };
    const n = check(id, got);
    assert.ok(n >= Object.keys(c.expect).length - 1, 'every expected value compared (alphaRotatable aside)');
    assert.equal(r.canonical.nature, 'maximum');
    // the stationary point is where the fitted gradient is zero
    const b = r.coefficients.slice(1, 4).map(x => x.estimate), B = r.canonical.B, xs = r.canonical.stationary;
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(b[i] + 2 * B[i].reduce((s, v, j) => s + v * xs[j], 0)) < 1e-10);
    // lackOfFit alone gives the same table
    const l = doe.lackOfFit({ design: c.args.design, y: c.args.y });
    assert.ok(close(l.F, c.expect['lof.F'], tolOf(c, 'lof.F')));
  });
}

test('C3.13.ccd.1: the rotatable alpha is the fourth root of the factorial runs', () => {
  const c = cases.get('C3.13.ccd.1'), alpha = Math.max(...c.args.design.map(r => Math.abs(r[0])));
  assert.ok(close(alpha, c.expect.alphaRotatable, tolOf(c, 'alphaRotatable')));
});

test('C3.21.dcriterion.1: D, A, I and G of two given designs, and the relative D-efficiency', () => {
  const c = cases.get('C3.21.dcriterion.1'), o = { candidates: c.args.candidates, factors: ['x1', 'x2'], model: 'quadratic' };
  const A = doe.designCriteria({ design: c.args.designA, ...o }), B = doe.designCriteria({ design: c.args.designB, ...o });
  const got = {};
  for (const [pre, d] of [['A', A], ['B', B]]) for (const k of ['logDetXtX', 'detXtX', 'dValue', 'aValue', 'iValue', 'gEfficiency']) got[pre + '.' + k] = d[k];
  got['relativeDEfficiency.AoverB'] = doe.compareD(A, B);
  assert.equal(check('C3.21.dcriterion.1', got), Object.keys(c.expect).length);
  assert.equal(wrong('C3.21.dcriterion.1', { 'A.aValue': A.aValue * 1.001 }), 1);
});

test('first-order surface: steepest ascent; singular design', () => {
  const design = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0], [0, 0]], y = [1, 4, 2, 5, 3, 3.2];
  const r = doe.responseSurface({ design, y, order: 1 });
  assert.ok(Math.abs(Math.hypot(...r.steepestAscent) - 1) < 1e-12);
  assert.ok(r.steepestAscent[0] > r.steepestAscent[1]);
  assert.equal(r.lackOfFit.pureError.df, 1);
  const s = doe.designCriteria({ design: [[-1], [-1], [1], [1]], model: 'quadratic' }); // x squared is constant
  assert.equal(s.singular, true); assert.equal(s.dValue, 0);
});

test('refusals: bad input stops with a message', () => {
  assert.throws(() => doe.factorialEffects({ design: [[1, 2]], y: [1] }), /coded/);
  assert.throws(() => doe.factorialEffects({ design: [[1, -1], [0, 0]], y: [1, 2] }), /centre points/);
  assert.throws(() => doe.definingRelation(['D=AB', 'D=AB'], ['A', 'B', 'C', 'D']), /dependent/);
  assert.throws(() => doe.fractionalFactorial({ design: [[-1, -1, 1], [1, -1, -1], [-1, 1, -1], [1, 1, 1]], factors: ['A', 'B', 'C'], generators: ['C=-AB'] }), /follow/);
  assert.equal(doe.designCriteria({ design: [[-1], [1]], model: 'quadratic' }).singular, true);
  assert.throws(() => doe.designCriteria({ design: [[-1], [0], [1]], terms: ['zz'] }), /unknown factor/);
  assert.throws(() => doe.factorialEffects({ design: [[-1, -1], [1, -1], [-1, 1], [1, 1]], y: [1, 2, 3, 5], factors: ['y', 'b'] }), /not y or cp/);
  assert.equal(doe.lenth([0, 0, 0, 0, 1]).reason, 'zero-median');
  const two = [[-1, -1], [1, -1], [-1, 1], [1, 1]], d2 = doe.designCriteria({ design: [...two, ...two], model: 'interaction' }), d1 = doe.designCriteria({ design: two, model: 'interaction' });
  assert.ok(Math.abs(doe.compareD(d2, d1) - 1) < 1e-12); // a replicate of the same design is as efficient per run
  const al = doe.fractionalFactorial({ design: [[-1, -1, -1], [1, -1, 1], [-1, 1, -1], [1, 1, 1]], factors: ['A', 'B', 'C'], y: [1, 2, 3, 5] });
  assert.equal(al.effects.find(e => e.term === 'C').aliased, true);
  const ex = doe.lackOfFit({ design: [[-1], [-1], [0], [0], [1], [1]], y: [1, 1, 3, 3, 2, 2], model: 'linear' });
  assert.equal(ex.p, 0); assert.equal(ex.reason, 'zero-pure-error');
  const line = doe.lackOfFit({ design: [[-1], [-1], [0], [0], [1], [1]], y: [0.1, 0.1, 0.2, 0.2, 0.3, 0.3], model: 'linear' });
  assert.ok(Number.isNaN(line.F) && Number.isNaN(line.p) && line.ss === 0); // an exact line: no lack of fit, not infinite
  assert.throws(() => doe.designCriteria({ design: [[-1], [0], [1]], candidates: [], model: 'linear' }), /candidates are empty/);
  for (const c of [5, 0.1, 1e9 + 0.1]) { const k = doe.lackOfFit({ design: [[-1], [-1], [0], [0], [1], [1]], y: new Array(6).fill(c), model: 'linear' }); assert.ok(Number.isNaN(k.F) && k.ss === 0, 'constant y ' + c); }
  const dz = [[-1], [-1], [0], [0], [1], [1]], big = 1e9; // a large offset must not hide a real lack of fit
  const o1 = doe.lackOfFit({ design: dz, y: [0.9, 1.1, 3.9, 4.1, 0.9, 1.1].map(v => v + big), model: 'linear' }), o0 = doe.lackOfFit({ design: dz, y: [0.9, 1.1, 3.9, 4.1, 0.9, 1.1], model: 'linear' });
  assert.ok(Number.isFinite(o1.F) && Math.abs(o1.F - o0.F) < 1e-3 * o0.F, 'offset 1e9: F ' + o1.F + ' against ' + o0.F);
  assert.equal(doe.lackOfFit({ design: dz, y: [0, 0, 5, 5, 0, 0].map(v => v + big), model: 'linear' }).F, Infinity);
  assert.ok(Number.isFinite(doe.lackOfFit({ design: dz, y: [0, 0.1, 0.5, 0.6, 0, 0.1].map(v => v + 1e6), model: 'linear' }).F));
  // round 5 (science review): small genuine pure error under a large offset is kept; R anova(lm(y~x), lm(y~factor(x))) values
  const b6 = [0.9, 1.1, 3.9, 4.1, 0.9, 1.1], o12 = doe.lackOfFit({ design: dz, y: b6.map(v => v + 1e12), model: 'linear' });
  assert.ok(Number.isFinite(o12.F) && Math.abs(o12.F - 601.0) < 0.02 * 601, 'offset 1e12: F ' + o12.F); // R 601.0 (rounding of the data themselves)
  for (const s of [1e-6, 1e6]) assert.ok(Math.abs(doe.lackOfFit({ design: dz, y: b6.map(v => v * s), model: 'linear' }).F - 600) < 1e-6 * 600, 'scale ' + s); // R 600
  const tp = doe.lackOfFit({ design: dz, y: [0, 1e-4, 3, 3 + 1e-4, 0, 1e-4].map(v => v + 1e9), model: 'linear' });
  assert.ok(Number.isFinite(tp.F) && tp.F > 1e9 && tp.p < 1e-10, 'tiny pure error: F ' + tp.F); // R F 2.40e9, p 1.9e-14
  const lp = doe.lackOfFit({ design: dz, y: [0, 1e-4, 1, 1 + 1e-4, 2, 2 + 1e-4].map(v => v + 1e9), model: 'linear' });
  assert.ok(lp.pureError.ss > 0 && lp.p > 0.9, 'exact line, tiny pure error: p ' + lp.p); // R F 8e-6, p 0.998
  let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, D = [], Y = [];
  for (let i = 0; i < 10000; i++) { const x = (i % 5) - 2; D.push([x]); Y.push(1e9 + x + (rnd() - 0.5) * 1e-3); }
  const nb = doe.lackOfFit({ design: D, y: Y, model: 'linear' });
  assert.ok(nb.pureError.ss > 0 && Number.isFinite(nb.F) && nb.p > 1e-3, 'n 10,000 at offset 1e9: F ' + nb.F + ' ' + nb.reason);
  // round 2 review: a lack of fit near 1e-14 of the values is not hidden by the offset (R on y - y[0]: F 294, p 4.3e-4)
  const hf = doe.lackOfFit({ design: dz, y: [0, 1e-6, 1e-5, 1e-5 + 1e-6, 0, 1e-6].map(v => v + 1e9), model: 'linear' });
  assert.ok(Math.abs(hf.F - 294) < 0.05 * 294, 'small lack of fit at offset 1e9: F ' + hf.F);
  assert.equal(doe.lackOfFit({ design: dz, y: [0, 0, 1e-5, 1e-5, 0, 0].map(v => v + 1e9), model: 'linear' }).F, Infinity);
  const z = doe.lenth([0, 0, 0, 1, 2]); // Lenth zero-median rule (two-agent decision, QUESTIONS.md): no estimate, never PSE 0
  assert.ok(Number.isNaN(z.pse) && Number.isNaN(z.me) && Number.isNaN(z.sme) && z.reason === 'zero-median');
});

test('lack of fit without replicates is reported, not computed', () => {
  const r = doe.lackOfFit({ design: [[-1], [0], [1], [2], [3]], y: [1, 2, 4, 3, 6], model: 'linear' });
  assert.equal(r.reason, 'no-replicates'); assert.ok(Number.isNaN(r.F));
});

// ---- Extra reference numbers, made by test/doe-refs.R (R 4.3.3; rsm 2.10.6, BsMD, unrepx, AlgDesign) ----
const X = JSON.parse(readFileSync(here('doe-refs.json'), 'utf8'));
const near = (got, want, what, rel = 1e-9, abs = 1e-10) => { checked++; assert.ok(close(got, want, { rel, abs }), `${what}: got ${got}, expected ${want}`); };

test('R: replicated 2^3 gives effects with se, t, p on the pure-error df', () => {
  const x = X.rep23, r = doe.factorialEffects({ design: x.design, y: x.y });
  assert.equal(r.dfResidual, x.df); near(r.sigma, x.sigma, 'sigma');
  for (const e of r.effects) { near(e.effect, x.effect[e.term], 'effect ' + e.term); near(e.se, x.se[e.term], 'se ' + e.term); near(e.t, x.t[e.term], 't ' + e.term); near(e.p, x.p[e.term], 'p ' + e.term, 1e-8); }
});

test('R: Lenth on an unreplicated 2^3 (7 effects, df 7/3) agrees with BsMD and unrepx', () => {
  const x = X.lenth23, r = doe.factorialEffects({ design: x.design, y: x.y });
  for (const e of r.effects) near(e.effect, x.effect[e.term], 'effect ' + e.term);
  near(r.lenth.pse, x.pse, 'pse'); near(r.lenth.pse, x.unrepxPSE, 'unrepx pse'); near(r.lenth.me, x.me, 'me'); near(r.lenth.sme, x.sme, 'sme');
  assert.ok(Math.abs(r.lenth.df - 7 / 3) < 1e-15);
});

test('R: 2^(6-2), E = ABC and F = BCD: resolution IV, alias matrix and every alias chain', () => {
  const x = X.frac26, names = ['A', 'B', 'C', 'D', 'E', 'F'];
  const r = doe.fractionalFactorial({ design: x.design, y: x.y, factors: names, generators: ['E=ABC', 'F=BCD'] });
  assert.deepEqual(r.wordsOfLength, x.wordsOfLength); assert.equal(r.resolution, 4);
  assert.deepEqual(r.definingRelation.map(w => w.word), ['ABCE', 'ADEF', 'BCDF']);
  assert.equal(r.dfResidual, x.df);
  for (const e of r.effects) { near(e.effect, x.effect[e.term], 'effect ' + e.term); near(e.se, x.se[e.term], 'se ' + e.term); near(e.p, x.p[e.term], 'p ' + e.term, 1e-8); }
  for (const [k, v] of Object.entries(x.alias)) near(r.aliasMatrix[k], v, 'alias ' + k, 1e-9, 1e-10);
  let compared = 0;
  for (const chain of r.aliasChains) for (const u of chain) if (u.order <= 2) {
    const mine = chain.filter(m => m !== u).map(m => m.term + (m.sign * u.sign > 0 ? '+' : '-')).sort();
    assert.deepEqual(mine, x.chains[u.term].slice().sort(), 'chain of ' + u.term); compared++;
  }
  assert.equal(compared, 6 + 15); // every main effect and two-factor interaction, once
});

test('R: saddle-point surface from a rotatable CCD (rsm): coefficients, lack of fit, canonical analysis', () => {
  const x = X.saddle, r = doe.responseSurface({ design: x.design, y: x.y, order: 2 });
  for (const c of r.coefficients) { near(c.estimate, x.coef[c.label], 'coef ' + c.label); near(c.se, x.se[c.label], 'se ' + c.label); }
  near(r.r2, x.r2, 'r2'); near(r.sigma, x.sigma, 'sigma'); assert.equal(r.dfResidual, x.df);
  const l = r.lackOfFit; near(l.F, x.lofF, 'lof F'); near(l.p, x.lofP, 'lof p', 1e-8); near(l.ss, x.lofSS, 'lof ss'); near(l.pureError.ss, x.peSS, 'pe ss'); assert.equal(l.df, x.lofDf); assert.equal(l.pureError.df, x.peDf);
  const c = r.canonical; assert.equal(c.nature, 'saddle');
  c.eigenvalues.forEach((v, i) => near(v, x.eigen[i], 'eigen ' + i)); c.stationary.forEach((v, i) => near(v, x.xs[i], 'xs ' + i)); near(c.stationaryValue, x.ys, 'ys');
  assert.equal(c.insideDesign, true);
  // canonical form: the fitted value at a point is ys + sum(lambda_i w_i^2), w = V'(x - xs)
  const pt = [0.7, -0.4], d = pt.map((v, i) => v - c.stationary[i]), w = [0, 1].map(j => d[0] * c.eigenvectors[0][j] + d[1] * c.eigenvectors[1][j]);
  const co = Object.fromEntries(r.coefficients.map(k => [k.label, k.estimate]));
  const direct = co.b0 + co.b1 * pt[0] + co.b2 * pt[1] + co.b11 * pt[0] ** 2 + co.b22 * pt[1] ** 2 + co.b12 * pt[0] * pt[1];
  near(c.stationaryValue + c.eigenvalues[0] * w[0] ** 2 + c.eigenvalues[1] * w[1] ** 2, direct, 'canonical form');
});

test('R: first-order surface (rsm FO): coefficients, lack of fit, steepest ascent', () => {
  const x = X.firstOrder, r = doe.responseSurface({ design: x.design, y: x.y, order: 1 });
  for (const c of r.coefficients) { near(c.estimate, x.coef[c.label], 'coef ' + c.label); near(c.se, x.se[c.label], 'se ' + c.label); }
  near(r.r2, x.r2, 'r2'); near(r.lackOfFit.F, x.lofF, 'lof F'); near(r.lackOfFit.p, x.lofP, 'lof p', 1e-8); assert.equal(r.lackOfFit.df, x.lofDf); assert.equal(r.lackOfFit.pureError.df, x.peDf);
  r.steepestAscent.forEach((v, i) => near(v, x.steepest[i], 'steepest ' + i, 1e-8));
});

test('R: D, A, I, G of a 15-run design in 3 factors with the interaction model (AlgDesign)', () => {
  const x = X.criteria, r = doe.designCriteria({ design: x.design, candidates: x.candidates, model: 'interaction' });
  assert.equal(r.p, x.p); near(r.logDetXtX, x.logDet, 'logDet'); near(r.dValue, x.d, 'D'); near(r.aValue, x.a, 'A'); near(r.iValue, x.i, 'I'); near(r.gEfficiency, x.g, 'G');
});

test('summary: values compared', () => { assert.ok(checked > 350, 'compared ' + checked); });
