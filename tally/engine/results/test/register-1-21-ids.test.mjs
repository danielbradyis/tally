// Register 1.21 (26 Nov 2026) at the front door (index.mjs): the probability calculator, ../../distributions/calculator.mjs.
//   probability_calculator   { dist, params, x }              density, lower = P(X <= x), upper = P(X > x) (counts: atLeast, below)
//   probability_quantile     { dist, params, p, tail }        the x with P(X <= x) = p (tail 'lower') or P(X > x) = p ('upper')
//   probability_between      { dist, params, from, to }       P(from <= X <= to)
//   probability_curve        { dist, params, from, to, points }
//   probability_families     nothing, or { dist }             the distributions and their parameters
// Here: registration (fails before it), that the front door gives the calculator's own result with `analysis` set to the id, safe
// refusals (non-numbers, missing fields, misspelt keys, out-of-range probabilities, df <= 0, options), and the stored SciPy answers
// (S2). Run: node --test engine/results/test/register-1-21-ids.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, META } from '../index.mjs';
import { load as loadCalc } from '../../distributions/calculator.mjs';

export const CALC_IDS = ['probability_calculator', 'probability_quantile', 'probability_between', 'probability_curve', 'probability_families'];
const A = await load(), C = await loadCalc();
const FN = { probability_calculator: 'probability', probability_quantile: 'quantile', probability_between: 'between', probability_curve: 'curve' };

test('the five calculator ids are registered and load', () => {
  for (const id of CALC_IDS) { assert.ok(id in META, id + ' not in META'); assert.equal(META[id].part, 'calculator', id); }
  assert.deepEqual(A.unavailable, []);
  for (const id of CALC_IDS) assert.equal(typeof A[id], 'function', id);
});

// one set of parameters per distribution (all 17)
export const PARAMS = {
  normal: { mean: 1, sd: 2 }, t: { df: 5 }, chi_square: { df: 3 }, f: { df1: 4, df2: 12 }, beta: { a: 2, b: 5 }, gamma: { shape: 2.5, scale: 1.5 },
  lognormal: { meanlog: 0.2, sdlog: 0.7 }, exponential: { rate: 0.5 }, uniform: { min: -1, max: 3 }, weibull: { shape: 1.7, scale: 2 },
  noncentral_t: { df: 8, nc: 1.5 }, noncentral_chi_square: { df: 4, nc: 2.5 }, noncentral_f: { df1: 3, df2: 15, nc: 4 },
  binomial: { n: 20, p: 0.3 }, poisson: { mean: 4.2 }, negative_binomial: { successes: 3, p: 0.4 }, hypergeometric: { total: 50, marked: 12, sample: 10 },
};
// points inside each support
export const X = { normal: 2.3, t: -1.4, chi_square: 4.1, f: 1.8, beta: 0.35, gamma: 3.2, lognormal: 1.9, exponential: 1.1, uniform: 0.6, weibull: 2.4,
  noncentral_t: 2.2, noncentral_chi_square: 5.5, noncentral_f: 2.1, binomial: 7, poisson: 3, negative_binomial: 5, hypergeometric: 3 };
const strip = r => { const { analysis, ...rest } = r; return rest; };

test('every distribution: the front door gives the calculator\'s own result for each of the four questions', () => {
  assert.deepEqual(Object.keys(PARAMS).sort(), C.families().map(f => f.dist).sort(), 'one case per distribution');
  for (const [dist, params] of Object.entries(PARAMS)) {
    const x = X[dist], reqs = {
      probability_calculator: [{ dist, params, x }],
      probability_quantile: [{ dist, params, p: 0.9 }, { dist, params, p: 0.05, tail: 'upper' }, { dist, params, p: 0.3, tail: 'lower' }],
      probability_between: [{ dist, params, from: Math.min(x / 2, x - 1), to: x }],
      probability_curve: [{ dist, params, points: 21 }, { dist, params, from: Math.min(x / 2, x - 1), to: x, points: 5 }],
    };
    for (const [id, list] of Object.entries(reqs)) for (const q of list) {
      const got = A[id](q), want = C[FN[id]](q);
      assert.equal(got.ok, true, `${id} ${dist}: ${got.reason}`);
      assert.equal(got.analysis, id);
      assert.deepEqual(strip(got), strip(want), `${id} ${dist}`);
      assert.deepEqual(JSON.parse(JSON.stringify(got)), got, `${id} ${dist}: not plain JSON (NaN or Infinity)`);
    }
  }
});

test('probability_families: every distribution, or one; the same as the calculator', () => {
  for (const q of [undefined, null, {}]) {
    const r = A.probability_families(q);
    assert.equal(r.ok, true); assert.equal(r.analysis, 'probability_families'); assert.deepEqual(r.families, C.families());
  }
  const one = A.probability_families({ dist: 'gamma' });
  assert.deepEqual(one.families, C.families().filter(f => f.dist === 'gamma'));
  assert.deepEqual(one.families[0].params, [{ name: 'shape', required: true }, { name: 'scale', required: false, default: 1 }]);
  for (const [q, reason] of [[{ dist: 'gama' }, 'unknown_distribution'], [{ dist: 3 }, 'unknown_distribution'], [{ dist: 'gamma', dsit: 'x' }, 'field_not_taken'],
    [{ distribution: 'gamma' }, 'field_not_taken'], ['gamma', 'request_missing'], [['gamma'], 'request_missing'], [7, 'request_missing']]) {
    const r = A.probability_families(q);
    assert.equal(r.ok, false, JSON.stringify(q)); assert.equal(r.reason, reason, JSON.stringify(q)); assert.equal(r.analysis, 'probability_families');
  }
});

// [id, request, reason, extra fields expected]
const REFUSE = [
  // non-numbers (strings, booleans, NaN, Infinity, null where a number is needed)
  ['probability_calculator', { dist: 't', params: { df: 5 }, x: '2' }, 'bad_x'],
  ['probability_calculator', { dist: 't', params: { df: 5 }, x: NaN }, 'bad_x'],
  ['probability_calculator', { dist: 't', params: { df: 5 }, x: Infinity }, 'bad_x'],
  ['probability_calculator', { dist: 't', params: { df: 5 }, x: true }, 'bad_x'],
  ['probability_calculator', { dist: 't', params: { df: '5' }, x: 2 }, 'bad_parameter', { parameter: 'df' }],
  ['probability_calculator', { dist: 'normal', params: { mean: 'zero' }, x: 2 }, 'bad_parameter', { parameter: 'mean' }],
  ['probability_calculator', { dist: 'binomial', params: { n: '10', p: 0.3 }, x: 2 }, 'bad_parameter', { parameter: 'n' }],
  ['probability_calculator', { dist: 'binomial', params: { n: 10.5, p: 0.3 }, x: 2 }, 'bad_parameter', { parameter: 'n' }],
  ['probability_calculator', { dist: 'normal', params: [1, 2], x: 2 }, 'bad_parameter'],
  ['probability_calculator', { dist: 'normal', params: 'sd=2', x: 2 }, 'bad_parameter'],
  ['probability_quantile', { dist: 'normal', p: '0.5' }, 'bad_p'],
  ['probability_quantile', { dist: 'normal', p: NaN }, 'bad_p'],
  ['probability_between', { dist: 'normal', from: 'a', to: 1 }, 'bad_range'],
  ['probability_between', { dist: 'normal', from: 0, to: Infinity }, 'bad_range'],
  ['probability_curve', { dist: 'normal', points: '11' }, 'bad_points'],
  ['probability_curve', { dist: 'normal', points: 10.5 }, 'bad_points'],
  ['probability_curve', { dist: 'normal', from: 'a', to: 1 }, 'bad_range'],
  ['probability_calculator', { dist: 7, x: 1 }, 'unknown_distribution'],
  // missing fields
  ['probability_calculator', { params: { df: 5 }, x: 2 }, 'unknown_distribution'],
  ['probability_calculator', { dist: 't', params: { df: 5 } }, 'bad_x'],
  ['probability_calculator', { dist: 't', x: 2 }, 'bad_parameter', { parameter: 'df' }],
  ['probability_calculator', { dist: 'noncentral_f', params: { df1: 3, df2: 15 }, x: 2 }, 'bad_parameter', { parameter: 'nc' }],
  ['probability_quantile', { dist: 'normal' }, 'bad_p'],
  ['probability_between', { dist: 'normal', from: 0 }, 'bad_range'],
  ['probability_calculator', {}, 'unknown_distribution'],
  ['probability_calculator', undefined, 'request_missing'],
  ['probability_calculator', null, 'request_missing'],
  ['probability_quantile', [0.5], 'request_missing'],
  ['probability_between', 'normal', 'request_missing'],
  ['probability_curve', 3, 'request_missing'],
  // misspelt keys: of the request (refused here) and of the parameters (refused by the file)
  ['probability_quantile', { dist: 'normal', p: 0.05, tial: 'upper' }, 'field_not_taken', { field: 'tial' }],
  ['probability_calculator', { dist: 't', prams: { df: 5 }, x: 2 }, 'field_not_taken', { field: 'prams' }],
  ['probability_calculator', { dist: 'normal', X: 2 }, 'field_not_taken', { field: 'X' }],
  ['probability_calculator', { dist: 'normal', x: 2, p: 0.5 }, 'field_not_taken', { field: 'p' }],
  ['probability_between', { dist: 'normal', from: 0, too: 1 }, 'field_not_taken', { field: 'too' }],
  ['probability_curve', { dist: 'normal', point: 11 }, 'field_not_taken', { field: 'point' }],
  ['probability_curve', { dist: 'normal', points: 11, tail: 'upper' }, 'field_not_taken', { field: 'tail' }],
  ['probability_calculator', { distribution: 'normal', x: 2 }, 'field_not_taken', { field: 'distribution' }],
  ['probability_calculator', JSON.parse('{"dist":"normal","x":1,"__proto__":{"x":2}}'), 'field_not_taken', { field: '__proto__' }],
  ['probability_calculator', { dist: 't', params: { dof: 5 }, x: 2 }, 'unknown_parameter', { parameter: 'dof' }],
  ['probability_calculator', { dist: 'normal', params: { mean: 0, SD: 2 }, x: 2 }, 'unknown_parameter', { parameter: 'SD' }],
  ['probability_calculator', { dist: 'Normal', x: 2 }, 'unknown_distribution'],
  ['probability_calculator', { dist: 'chisquare', params: { df: 2 }, x: 2 }, 'unknown_distribution'],
  ['probability_calculator', { dist: 'toString', x: 2 }, 'unknown_distribution'],
  ['probability_quantile', { dist: 'normal', p: 0.5, tail: 'Upper' }, 'bad_tail'],
  ['probability_quantile', { dist: 'normal', p: 0.5, tail: 'both' }, 'bad_tail'],
  // probabilities out of range: the asked probability (above 0 and below 1) and probability parameters
  ...[0, 1, -0.1, 1.5, 1e-400, -0].map(p => ['probability_quantile', { dist: 'normal', p }, 'bad_p']),
  ['probability_quantile', { dist: 'binomial', params: { n: 10, p: 0.3 }, p: 1, tail: 'upper' }, 'bad_p'],
  ['probability_calculator', { dist: 'binomial', params: { n: 10, p: 1.2 }, x: 2 }, 'bad_parameter', { parameter: 'p' }],
  ['probability_calculator', { dist: 'binomial', params: { n: 10, p: -0.1 }, x: 2 }, 'bad_parameter', { parameter: 'p' }],
  ['probability_calculator', { dist: 'negative_binomial', params: { successes: 3, p: 0 }, x: 2 }, 'bad_parameter', { parameter: 'p' }],
  ['probability_calculator', { dist: 'negative_binomial', params: { successes: 3, p: 1.01 }, x: 2 }, 'bad_parameter', { parameter: 'p' }],
  // df <= 0 (and other scale parameters that must be above 0)
  ...['t', 'chi_square'].flatMap(dist => [0, -1, -0.5].map(df => ['probability_calculator', { dist, params: { df }, x: 1 }, 'bad_parameter', { parameter: 'df' }])),
  ['probability_quantile', { dist: 't', params: { df: 0 }, p: 0.5 }, 'bad_parameter', { parameter: 'df' }],
  ['probability_between', { dist: 'chi_square', params: { df: -2 }, from: 0, to: 1 }, 'bad_parameter', { parameter: 'df' }],
  ['probability_curve', { dist: 't', params: { df: 0 } }, 'bad_parameter', { parameter: 'df' }],
  ['probability_calculator', { dist: 'f', params: { df1: 0, df2: 5 }, x: 1 }, 'bad_parameter', { parameter: 'df1' }],
  ['probability_calculator', { dist: 'f', params: { df1: 4, df2: -3 }, x: 1 }, 'bad_parameter', { parameter: 'df2' }],
  ['probability_calculator', { dist: 'noncentral_t', params: { df: 0, nc: 1 }, x: 1 }, 'bad_parameter', { parameter: 'df' }],
  ['probability_calculator', { dist: 'noncentral_chi_square', params: { df: -1, nc: 1 }, x: 1 }, 'bad_parameter', { parameter: 'df' }],
  ['probability_calculator', { dist: 'noncentral_f', params: { df1: 3, df2: 0, nc: 1 }, x: 1 }, 'bad_parameter', { parameter: 'df2' }],
  ['probability_calculator', { dist: 'normal', params: { sd: 0 }, x: 1 }, 'bad_parameter', { parameter: 'sd' }],
  ['probability_calculator', { dist: 'noncentral_chi_square', params: { df: 3, nc: -1 }, x: 1 }, 'bad_parameter', { parameter: 'nc' }],
  ['probability_calculator', { dist: 'uniform', params: { min: 2, max: 1 }, x: 1 }, 'bad_parameter', { parameter: 'max' }],
  // ranges and curves
  ['probability_between', { dist: 'normal', from: 2, to: 1 }, 'bad_range'],
  ['probability_curve', { dist: 'normal', points: 1 }, 'bad_points'],
  ['probability_curve', { dist: 'normal', points: 5000 }, 'bad_points'],
  ['probability_curve', { dist: 'poisson', params: { mean: 3 }, from: 0, to: 5000 }, 'range_too_wide'],
  // beyond what the routines compute
  ['probability_calculator', { dist: 'noncentral_t', params: { df: 5, nc: 1000 }, x: 1 }, 'outside_computable_range'],
];

test('bad input is refused safely: ok false, a reason code, analysis the id, plain JSON, nothing thrown', () => {
  for (const [id, q, reason, extra = {}] of REFUSE) {
    const label = id + ' ' + (q === undefined ? 'undefined' : JSON.stringify(q));
    let r; assert.doesNotThrow(() => { r = A[id](q); }, label);
    assert.equal(r.ok, false, label); assert.equal(r.reason, reason, label + ': ' + r.reason); assert.equal(r.analysis, id, label);
    for (const [k, v] of Object.entries(extra)) assert.equal(r[k], v, label + ' ' + k);
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r, label);
    // the calculator refuses the same request for the same reason, unless the refusal is the front door's own
    if (!['field_not_taken'].includes(reason) && FN[id]) assert.equal(C[FN[id]](q).reason, reason, label + ' (direct)');
  }
});

test('options: the calculator takes none; any option is refused by name, and options that are not an object are refused', () => {
  const q = { dist: 'normal', p: 0.05 };
  for (const id of CALC_IDS) {
    for (const o of [{ tail: 'upper' }, { level: 0.95 }, { dist: 't' }]) {
      const r = A[id](id === 'probability_families' ? undefined : q, o);
      assert.equal(r.ok, false, id); assert.equal(r.reason, 'option_not_taken', id); assert.equal(r.option, Object.keys(o)[0], id);
    }
    for (const o of ['upper', 3, [1], true]) { const r = A[id](q, o); assert.equal(r.ok, false, id + ' ' + o); assert.equal(r.reason, 'bad-option', id + ' ' + o); }
    const good = { probability_calculator: { dist: 'normal', x: 0 }, probability_quantile: q, probability_between: { dist: 'normal', from: -1, to: 1 },
      probability_curve: { dist: 'normal', points: 3 }, probability_families: undefined }[id];
    for (const o of [undefined, null, {}]) assert.equal(A[id](good, o).ok, true, id + ' ' + JSON.stringify(o));
  }
  // an upper tail asked the right way
  assert.equal(A.probability_quantile({ dist: 'normal', p: 0.05, tail: 'upper' }).x, C.quantile({ dist: 'normal', p: 0.05, tail: 'upper' }).x);
});

test('a throw inside the calculator comes back as the internal_error refusal (TA-E-9)', () => {
  const explode = new Proxy({}, { get() { throw new Error('read'); } });
  for (const id of CALC_IDS) {
    const r = A[id](explode);
    assert.equal(r.ok, false, id); assert.equal(r.reason, 'internal_error', id); assert.equal(r.analysis, id, id); assert.match(r.detail, /read/, id);
  }
});

// ---- S2: reference answers from SciPy (scipy.stats; versions in the file), every distribution, through the front door ----
// Made by tally/docs/jobs/register-1-21/make_refs_calculator.py: density, both tails (counts also below and atLeast) at a point,
// the quantile at p 0.9 and 0.3 (lower) and 0.05 (upper), and the area between two points; 15 further far-tail and large-parameter
// points. Measured largest relative difference 3.9e-13 (a binomial density at n 1000, ln Gamma by Lanczos); the bound is 1e-11.
import { readFileSync } from 'node:fs';
const REF = JSON.parse(readFileSync(new URL('./refs-calculator-1-21.json', import.meta.url), 'utf8'));

test('SciPy reference answers match through the front door, every distribution (relative 1e-11)', () => {
  assert.match(REF.source, /^SciPy scipy\.stats /);
  const seen = new Set(); let compared = 0;
  for (const c of REF.cases) {
    const { kind, dist, params } = c, label = `${kind} ${dist} ${JSON.stringify(params)} ${c.x}`;
    const [id, q, keys] = kind === 'probability' ? ['probability_calculator', { dist, params, x: c.x }, ['density', 'lower', 'upper', 'below', 'atLeast']]
      : kind === 'quantile' ? ['probability_quantile', { dist, params, p: c.p, tail: c.tail }, ['x']]
        : ['probability_between', { dist, params, from: c.from, to: c.to }, ['p']];
    const r = A[id](q);
    assert.equal(r.ok, true, label + ': ' + r.reason);
    for (const k of keys) if (k in c) {
      assert.equal(typeof r[k], 'number', label + ' ' + k);
      assert.ok(Math.abs(r[k] - c[k]) <= 1e-11 * Math.abs(c[k]), `${label} ${k}: ${r[k]} vs SciPy ${c[k]}`);
      compared++;
    }
    seen.add(dist + ' ' + kind);
  }
  for (const dist of Object.keys(PARAMS)) for (const kind of ['probability', 'quantile', 'between']) assert.ok(seen.has(dist + ' ' + kind), dist + ' ' + kind + ' has no reference');
  assert.ok(compared >= 180, 'only ' + compared + ' values compared');
});

test('the curve agrees with the point answers (a basic rule: curve lower and density equal probability at the same x)', () => {
  for (const [dist, params] of Object.entries(PARAMS)) {
    const cv = A.probability_curve({ dist, params, points: 9 });
    assert.equal(cv.ok, true, dist);
    for (let i = 0; i < cv.x.length; i++) {
      const p = A.probability_calculator({ dist, params, x: cv.x[i] });
      assert.equal(cv.lower[i], p.lower, dist + ' lower'); assert.equal(cv.density[i], p.density, dist + ' density');
      if (i) assert.ok(cv.lower[i] >= cv.lower[i - 1], dist + ' lower rises');
    }
  }
});

// review round 1, polish 2: a very long parameter name is echoed cut to 200 characters (MAX_DETAIL), as field names are
test('a parameter name of 100,000 characters: unknown_parameter, its echoed name cut to 200 characters', () => {
  const long = 'd'.repeat(100000);
  for (const [id, q] of [['probability_calculator', { dist: 't', params: { [long]: 5 }, x: 1 }], ['probability_quantile', { dist: 'normal', params: { [long]: 1 }, p: 0.5 }]]) {
    const r = A[id](q);
    assert.equal(r.ok, false, id); assert.equal(r.reason, 'unknown_parameter', id); assert.equal(r.parameter, long.slice(0, 200), id);
  }
  const f = A.probability_calculator({ dist: 'normal', ['x'.repeat(100000)]: 1 });
  assert.equal(f.reason, 'field_not_taken'); assert.equal(f.field.length, 200);
});
