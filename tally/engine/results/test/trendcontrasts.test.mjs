// trend_contrasts (catalogue row 3.18; job stats-g3-s5, 10 Dec 2026): the front door of lm/emm.mjs contrast 'poly' on the one-way model.
// The numbers are held against the R reference cases C3.18.trend.1 and 2 (docs/research/2026-11-16 R reference values/refs-step2.json,
// the same cases lm/test/emm.test.mjs checks emm.mjs against), with their own tolerances; the overall F against the ANOVA by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META } from '../index.mjs';

const A = await load();
const R = new URL('../../../docs/research/2026-11-16 R reference values/refs-step2.json', import.meta.url);
const cases = new Map(JSON.parse(readFileSync(R, 'utf8')).cases.map(c => [c.id, c]));
const close = (got, want, t, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= t.abs + t.rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const G = groups => groups.map((values, i) => ({ name: 'g' + i, values }));

test('wired: id, part and function', () => {
  assert.deepEqual(META.trend_contrasts, { part: 'g3s5', fn: 'trendContrasts', options: {}, input: 'groups' });
  assert.ok(!A.unavailable.includes('trend_contrasts'));
});

test('C3.18.trend.1 and 2: coefficients, estimate, se, t, P and sum of squares equal R; residual mean square and df too', () => {
  for (const id of ['C3.18.trend.1', 'C3.18.trend.2']) {
    const c = cases.get(id), t = { rel: c.tol.rel, abs: c.tol.abs };
    const names = ['linear', 'quadratic', 'cubic'].filter(n => (n + '.estimate') in c.expect);
    const r = A.trend_contrasts({ groups: G(c.args.groups) }, { scores: c.args.scores, maxDegree: names.length });
    assert.equal(r.ok, true, id + ': ' + r.reason);
    assert.equal(r.analysis, 'trend_contrasts');
    assert.deepEqual(r.contrasts.map(q => q.name), names, id);
    close(r.sigma ** 2, c.expect.mse, t, id + ' mse'); assert.equal(r.dfResidual, c.expect.dfError, id);
    for (const q of r.contrasts) {
      q.coefficients.forEach((v, i) => close(v, c.expect[`${q.name}.coef.${i}`], t, `${id} ${q.name} coef ${i}`));
      for (const f of ['estimate', 'se', 't', 'p', 'ss']) close(q[f], c.expect[`${q.name}.${f}`], t, `${id} ${q.name} ${f}`);
    }
  }
});

test('overall F by hand; the departure beyond the degrees shown is what the groups leave; spacing named', () => {
  const c = cases.get('C3.18.trend.2'), gs = c.args.groups, all = gs.flat(), mean = v => v.reduce((s, x) => s + x, 0) / v.length, g = mean(all);
  const ssB = gs.reduce((s, v) => s + v.length * (mean(v) - g) ** 2, 0), ssW = gs.reduce((s, v) => s + v.reduce((a, x) => a + (x - mean(v)) ** 2, 0), 0);
  const k = gs.length, N = all.length, F = (ssB / (k - 1)) / (ssW / (N - k));
  const r = A.trend_contrasts(G(gs), { scores: c.args.scores, maxDegree: 2 });
  close(r.overall.F, F, { rel: 1e-10, abs: 0 }, 'F'); assert.deepEqual(r.overall.df, [k - 1, N - k]);
  assert.deepEqual(r.departure.df, [k - 3, N - k]);
  assert.equal(r.spacing, 'unequal'); assert.equal(r.scoresGiven, true);
  const e = A.trend_contrasts(G(gs));
  assert.equal(e.spacing, 'equal'); assert.equal(e.scoresGiven, false); assert.deepEqual(e.scores, [1, 2, 3, 4, 5]);
  assert.equal(e.contrasts.length, 3, 'linear, quadratic and cubic by default');
  assert.equal(A.trend_contrasts(G(gs.slice(0, 4)), { scores: [1, 2, 3, 4], maxDegree: 3 }).departure, null);
});

test('refusals, each with its reason; no warnings and nothing that is not a number', () => {
  assert.equal(A.trend_contrasts(G([[1, 2], [3, 4]])).reason, 'too_few_groups');
  assert.equal(A.trend_contrasts(G([[1, 2], [3, 4], [5, 6]]), { scores: [1, 1, 2] }).reason, 'scores_repeat');
  assert.equal(A.trend_contrasts(G([[1, 2], [3, 4], [5, 6]]), { scores: [1, 2] }).reason, 'bad_scores');
  assert.equal(A.trend_contrasts(G([[1, 2], [3, 4], [5, 6]]), { maxDegree: 3 }).reason, 'bad_max_degree');
  assert.equal(A.trend_contrasts(G([[1], [3], [5]])).reason, 'no_residual_df');
  assert.equal(A.trend_contrasts(G([[1, 1], [3, 3], [5, 5]])).reason, 'no_spread');
  assert.equal(A.trend_contrasts(G([[1, 2], [], [5, 6]])).reason, 'group_empty');
  assert.equal(A.trend_contrasts(G([[1, 2], [3, 4], [5, 6]]), { sesoi: 1 }).reason, 'option_not_taken');
  const r = A.trend_contrasts(G([[1, 2, 2], [3, 4, 3], [5, 6, 7]]));
  assert.equal(r.ok, true); assert.equal(r.warnings, undefined);
});

// Review round 1 (10 Dec 2026): the departure is the lack of fit of the polynomial in the score, fitted to every value (equivalently the
// group means weighted by n), not SS between minus the contrast SS, which holds only for equal n.
test('departure: group means exactly on a quadratic leave nothing beyond the quadratic, at unequal n and unequal spacing', () => {
  const s = [0, 1, 3, 7, 15], n = [3, 2, 4, 3, 5], dev = [[-1, 0, 1], [-0.5, 0.5], [-1.5, -0.5, 0.5, 1.5], [-2, 0, 2], [-2, -1, 0, 1, 2]];
  const gs = s.map((x, i) => dev[i].map(d => 2 + 0.5 * x - 0.03 * x * x + d));
  assert.deepEqual(gs.map(v => v.length), n);
  const r = A.trend_contrasts(G(gs), { scores: s, maxDegree: 2 });
  assert.equal(r.ok, true);
  close(r.departure.ss, 0, { rel: 0, abs: 1e-9 }, 'departure ss'); assert.deepEqual(r.departure.df, [2, 12]);
  assert.ok(r.departure.p > 0.999999, 'departure P ' + r.departure.p);
  const line = s.map((x, i) => dev[i].map(d => 2 + 0.5 * x + d)), l = A.trend_contrasts(G(line), { scores: s, maxDegree: 1 });
  close(l.departure.ss, 0, { rel: 0, abs: 1e-9 }, 'departure ss, means on a line'); assert.deepEqual(l.departure.df, [3, 12]);
});

// The departure F on three cases: two at unequal n (C3.18.trend.2 and one with scores 0, 1, 3, 7, 15) and one at equal n.
const U = [[4.1, 5.3, 4.8], [6.2, 5.1], [7.9, 6.4, 8.8, 7.0], [9.6, 11.2, 10.1], [10.4, 12.9, 11.5, 9.8, 12.2]];
const E = [[3.1, 2.4, 3.9], [4.0, 5.2, 4.4], [6.3, 5.1, 5.8], [5.9, 7.4, 6.1]];
const DEPARTURE = [
  // [what, groups, options, engine answer { ss, df, F, p }]
  ['unequal n, scores 0 1 3 7 15, linear', U, { scores: [0, 1, 3, 7, 15], maxDegree: 1 }, { ss: 14.7110191740413, df: [3, 12], F: 4.73359245145925, p: 0.0210744133997687 }],
  ['C3.18.trend.2, linear and quadratic', 'C3.18.trend.2', { maxDegree: 2 }, { ss: 2.75525436160491, df: [2, 21], F: 0.619083202968463, p: 0.547978286452522 }],
  ['equal n, linear', E, { maxDegree: 1 }, { ss: 0.344000000000001, df: [2, 8], F: 0.350424448217318, p: 0.714682983668934 }],
];
// Reference, built after the engine answers above were committed, from the published formula and not from Tally's code: Python
// statsmodels 0.15.0, the lack-of-fit F of anova_lm(ols('y ~ s + I(s**2) ...', degree d), ols('y ~ C(g)')) on every value (the
// nested-model F: polynomial in the score against one mean per group). Script: job stats-g3-s5 review 1, 10 Dec 2026.
const REFERENCE = {
  'unequal n, scores 0 1 3 7 15, linear': { ss: 14.711019174041303, df: [3, 12], F: 4.733592451459254, p: 0.021074413399768656 },
  'C3.18.trend.2, linear and quadratic': { ss: 2.755254361604905, df: [2, 21], F: 0.6190832029684612, p: 0.5479782864525228 },
  'equal n, linear': { ss: 0.34399999999999986, df: [2, 8], F: 0.3504244482173173, p: 0.7146829836689346 },
};
test('departure F: engine answers and statsmodels reference at unequal and equal n; at equal n it is also SS between minus the contrast SS', () => {
  for (const [what, gs0, o, want] of DEPARTURE) {
    const c = typeof gs0 === 'string' ? cases.get(gs0) : null, gs = c ? c.args.groups : gs0, opt = c ? { ...o, scores: c.args.scores } : o;
    const r = A.trend_contrasts(G(gs), opt), d = r.departure;
    assert.deepEqual(d.df, want.df, what);
    for (const f of ['ss', 'F', 'p']) close(d[f], want[f], { rel: 1e-9, abs: 1e-12 }, `${what} ${f}`);
    const ref = REFERENCE[what];
    assert.deepEqual(d.df, ref.df, what + ' reference');
    for (const f of ['ss', 'F', 'p']) close(d[f], ref[f], { rel: 1e-9, abs: 1e-12 }, `${what} ${f} reference`);
    if (gs.every(v => v.length === gs[0].length)) close(d.ss, r.overall.ss - r.contrasts.reduce((s, q) => s + q.ss, 0), { rel: 1e-9, abs: 1e-12 }, what + ' equal n');
  }
});
