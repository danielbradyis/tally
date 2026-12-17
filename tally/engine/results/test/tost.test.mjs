// TA-G1-20: equivalence by two one-sided tests against the reference cases G1.tost.1 (refs-2.json) and
// G1.tost.paired.1, G1.tost.oneSample.1, G1.tost.ratio.1, and student.1, paired.log.1, oneSample.log.1
// (asymmetric margins; refs-tost.json: SciPy t formula, checked
// against statsmodels ttost_paired / ttost_ind, R TOSTER t_TOST / log_TOST and R equivalence::tost),
// cross-checked against the lm wrapper (engine/lm/wrappers.mjs, TA-G1-15) on the two-group case.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../tost.mjs';
import { createWrappers } from '../../lm/wrappers.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';

const here = p => new URL(p, import.meta.url);
const DIR = '../../../docs/research/2026-11-16 R reference values/';
const read = f => JSON.parse(readFileSync(here(DIR + f), 'utf8'));
const cases = new Map([...read('refs-2.json').cases, ...read('refs-tost.json').cases].map(c => [c.id, c]));
const T = await load();
const W = createWrappers({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });

const near = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want) + 1e-300, `${what}: ${got} vs ${want}`);
const CONTRACT = ['ok', 'analysis', 'design', 'scale', 'groups', 'effect', 'margins', 'test', 'decision', 'resultClass', 'checks', 'sensitivity', 'counts'];
const FORBIDDEN = /no difference|the same|equal(?!ity)/i;
const pick = r => ({
  estimate: r.effect.estimate, df: r.test.df, 't.lower': r.test.lower.value, 't.upper': r.test.upper.value,
  'p.lower': r.test.lower.p, 'p.upper': r.test.upper.p, 'p.tost': r.test.p, 'ci.lo': r.effect.ci[0], 'ci.hi': r.effect.ci[1],
});
const misses = (got, want, rel) => Object.entries(got).filter(([k, v]) => !(Math.abs(v - want[k]) <= rel * Math.abs(want[k]))).map(([k]) => k);

// G1.tost.1: x is group 2 (the effect is group 2 minus group 1), so groups are [y, x].
const [TX, TY] = cases.get('G1.tost.1').args;
const G1 = [{ name: 'y', values: TY }, { name: 'x', values: TX }];

test('G1.tost.1: Welch, margins -0.5 and 0.5; alpha 0.025 gives the 95% interval, 0.05 the 90%', () => {
  const e = cases.get('G1.tost.1').expect;
  for (const [alpha, lo, hi] of [[0.025, 'ci95.lo', 'ci95.hi'], [0.05, 'ci90.lo', 'ci90.hi']]) {
    const r = T.tost(G1, { margins: [-0.5, 0.5], alpha });
    const want = { estimate: e.diff, df: e.df, 't.lower': e['t.lower'], 't.upper': e['t.upper'], 'p.lower': e['p.lower'], 'p.upper': e['p.upper'], 'p.tost': e['p.tost'], 'ci.lo': e[lo], 'ci.hi': e[hi] };
    assert.deepEqual(misses(pick(r), want, 1e-10), [], 'alpha ' + alpha);
    assert.equal(r.effect.level, 1 - 2 * alpha);
    assert.equal(r.decision, 'not_shown_to_be_equivalent'); // P(TOST) 0.396
    assert.equal(r.effect.method, 'welch_t');
  }
});

test('default alpha is 0.025 per side (95% interval) when the plan seals margins but no level', () => {
  const r = T.tost(G1, { margins: [-0.5, 0.5] });
  assert.equal(r.test.alpha, 0.025); assert.equal(r.effect.level, 0.95);
  near(r.effect.ci[0], cases.get('G1.tost.1').expect['ci95.lo'], 1e-10, 'ci95.lo');
});

const NEW = ['G1.tost.paired.1', 'G1.tost.oneSample.1', 'G1.tost.ratio.1', 'G1.tost.student.1', 'G1.tost.paired.log.1', 'G1.tost.oneSample.log.1'];
for (const id of NEW) {
  test(id + ': matches SciPy to 1e-10 and every stored check (statsmodels, TOSTER, equivalence) to its tolerance', () => {
    const c = cases.get(id), [input, opt] = c.args, r = T.tost(input, opt), got = pick(r);
    for (const k of Object.keys(got)) near(got[k], c.expect[k], 1e-10, id + ' ' + k);
    assert.equal(r.decision, c.expect.equivalent ? 'equivalent' : 'not_shown_to_be_equivalent');
    assert.equal(r.intervalInsideMargins, c.expect.equivalent);
    assert.equal(r.effect.level, 1 - 2 * opt.alpha);
    near(r.test.value, c.expect['p.lower'] >= c.expect['p.upper'] ? c.expect['t.lower'] : c.expect['t.upper'], 1e-10, id + ' test.value');
    if (opt.log) {
      near(r.logScale.estimate, c.expect['log.estimate'], 1e-10, 'log estimate');
      near(r.logScale.ci[0], c.expect['log.ci.lo'], 1e-10, 'log ci.lo');
      assert.equal(r.effect.kind, 'ratio'); assert.equal(r.scale, 'log');
    }
    assert.ok(c.checks.some(ch => /TOSTER/.test(ch.source)), id + ': no R TOSTER check stored');
    for (const ch of c.checks) for (const [k, v] of Object.entries(ch.values)) near(got[k] ?? c.expect[k], v, Math.max(ch.tol, 1e-10), id + ' ' + ch.source + ' ' + k);
    for (const k of CONTRACT) assert.ok(k in r, id + ': missing ' + k);
  });
}

test('the lm wrapper (TA-G1-15) gives the same numbers on two groups, Welch and Student', () => {
  for (const welch of [true, false]) {
    const r = T.tost(G1, { margins: [-0.5, 0.5], alpha: 0.05, welch }), w = W.tost(TX, TY, { margin: [-0.5, 0.5], alpha: 0.05, welch });
    const pairs = [[r.effect.estimate, w.diff], [r.test.df, w.df], [r.test.se, w.se], [r.test.lower.value, w.tLower], [r.test.upper.value, w.tUpper],
      [r.test.lower.p, w.pLower], [r.test.upper.p, w.pUpper], [r.test.p, w.pTost], [r.effect.ci[0], w.ciAlpha.lower], [r.effect.ci[1], w.ciAlpha.upper]];
    pairs.forEach(([a, b], i) => near(a, b, 1e-12, 'welch ' + welch + ' item ' + i));
    assert.equal(r.decision === 'equivalent', w.equivalent);
    assert.equal(r.effect.method, welch ? 'welch_t' : 'student_t');
  }
});

test('G1.tost.1 with margins -0.1 and 0.1: not shown to be equivalent, and no forbidden phrase', () => {
  const r = T.tost(G1, { margins: [-0.1, 0.1] });
  assert.equal(r.decision, 'not_shown_to_be_equivalent'); assert.equal(r.intervalInsideMargins, false);
  assert.ok(!FORBIDDEN.test(JSON.stringify(r)), 'a forbidden phrase in the output');
  const ok = T.tost(cases.get('G1.tost.paired.1').args[0], cases.get('G1.tost.paired.1').args[1]);
  assert.equal(ok.decision, 'equivalent'); assert.ok(!FORBIDDEN.test(JSON.stringify(ok)));
});

test('deliberate errors fail: the 1 - alpha interval, or P(TOST) as the smaller one-sided P', () => {
  for (const id of NEW) {
    const c = cases.get(id), [input, opt] = c.args;
    const wide = T.tost(input, { ...opt, alpha: opt.alpha / 2 }); // its interval is the 1 - alpha interval of the sealed alpha
    assert.ok(misses({ 'ci.lo': wide.effect.ci[0], 'ci.hi': wide.effect.ci[1] }, c.expect, 1e-10).length === 2, id + ': 1 - alpha interval passed');
    const r = T.tost(input, opt);
    assert.ok(misses({ 'p.tost': Math.min(r.test.lower.p, r.test.upper.p) }, c.expect, 1e-10).length === 1, id + ': smaller P passed');
  }
});

test('refusals carry the reason codes the specification lists', () => {
  const two = G1, m = { margins: [-0.5, 0.5] };
  const reason = (input, opt) => { const r = T.tost(input, opt); assert.equal(r.ok, false); assert.equal(r.analysis, 'tost'); return r.reason; };
  assert.equal(reason(two, {}), 'no-sealed-margin');
  assert.equal(reason(two, { margins: [0.5, -0.5] }), 'margins_not_ordered');
  assert.equal(reason(two, { margins: [0.5, 0.5] }), 'margins_not_ordered');
  assert.equal(reason(two, { margins: [0.1, 0.5] }), 'margins_exclude_null');
  assert.equal(reason(two, { margins: [-0.5, 'a'] }), 'margins_not_numbers');
  assert.equal(reason(two, { margins: [0, 1.25], log: true }), 'ratio_margin_not_positive');
  assert.equal(reason(two, { margins: [1.05, 1.25], log: true }), 'margins_exclude_null');
  for (const alpha of [0, 0.5, -0.1, 0.7, NaN]) assert.equal(reason(two, { ...m, alpha }), 'bad_alpha');
  assert.equal(reason([{ values: [1, 2] }, { values: [1, -2, 3] }], { margins: [0.8, 1.25], log: true }), 'log_needs_positive_values');
  assert.equal(reason([{ values: [1, 2, 3] }], { ...m, design: 'one_sample' }), 'no_fixed_value');
  assert.equal(reason([{ values: [1, 2, 3] }], { margins: [0.8, 1.25], log: true, design: 'one_sample', value: 0 }), 'log_needs_positive_fixed_value');
  assert.equal(reason([{ values: [1] }, { values: [1, 2] }], m), 'fewer_than_2_units');
  assert.equal(reason([{ values: [1] }, { values: [2] }], { ...m, design: 'paired' }), 'fewer_than_2_pairs');
  assert.equal(reason([{ values: [1] }], { ...m, design: 'one_sample', value: 0 }), 'fewer_than_2_units');
  assert.equal(reason([{ values: [1, 2] }, { values: [1, 2, 3] }], { ...m, design: 'paired' }), 'unaligned_pairs');
  assert.equal(reason([{ values: [1, null, 3] }, { values: [1, 2, 3] }], m), 'missing_values');
  assert.equal(reason([{ values: [1, NaN, 3] }, { values: [1, 2, 3] }], { ...m, design: 'paired' }), 'missing_values');
  assert.equal(reason([{ values: [1, '2', 3] }, { values: [1, 2, 3] }], m), 'values_not_numbers');
  assert.equal(reason([{ values: [1, 2] }], m), 'wrong_number_of_groups');
  assert.equal(reason(two, { ...m, design: 'crossover' }), 'bad_design');
  // zero standard error: all values identical, all differences identical, one sample constant
  assert.equal(reason([{ values: [3, 3, 3] }, { values: [4, 4] }], m), 'zero-variance');
  assert.equal(reason([{ values: [1, 2, 3] }, { values: [1.2, 2.2, 3.2] }], { ...m, design: 'paired' }), 'zero-variance');
  assert.equal(reason([5, 5, 5, 5], { ...m, design: 'one_sample', value: 5 }), 'zero-variance');
});

test('one sample accepts a plain list; margins are differences from m0 (or ratios to m0 on logs)', () => {
  const c = cases.get('G1.tost.oneSample.1'), [input, opt] = c.args;
  const r = T.tost(input[0].values, opt);
  near(r.test.p, c.expect['p.tost'], 1e-10, 'p.tost'); assert.equal(r.effect.fixedValue, 50);
  const lr = T.tost(input[0].values, { design: 'one_sample', value: 50, margins: [0.96, 1 / 0.96], log: true, alpha: 0.05 });
  const lx = input[0].values.map(Math.log), n = lx.length, mu = lx.reduce((s, v) => s + v, 0) / n;
  near(lr.logScale.estimate, mu - Math.log(50), 1e-12, 'log one-sample estimate');
  assert.equal(lr.effect.kind, 'ratio'); assert.deepEqual(lr.effect.of, ['mean', 'fixed_value']);
  // a nested list is refused, never read as a group
  assert.equal(T.tost([input[0].values], opt).reason, 'values_not_numbers');
});
