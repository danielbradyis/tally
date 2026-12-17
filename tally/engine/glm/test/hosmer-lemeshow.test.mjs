// Hosmer-Lemeshow goodness of fit against R 4.3.3 ResourceSelection 0.3.6 hoslem.test and generalhoslem 1.3.4
// logitgof (refs-batch2.json, copied from tally/docs/jobs/batch2/refs-batch2.json; cases hosmerLemeshow.1, .2)
// and, for groupings those two cases do not reach, base R running the same grouping lines
// (refs-batch2-groups.json, make-refs-batch2-groups.R). Run: node --test engine/glm/test/hosmer-lemeshow.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGlm, hosmerLemeshowTest } from '../glm.mjs';

const here = p => new URL(p, import.meta.url);
const cases = f => new Map(JSON.parse(readFileSync(here(f), 'utf8')).cases.map(c => [c.id, c]));
const REF = cases('refs-batch2.json'), GROUPS = cases('refs-batch2-groups.json');
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const glm = createGlm({ la, dist });

const close = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-9 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
const logistic = c => glm.fit({ family: 'binomial', response: 'y', terms: ['x'] }, { y: c.args.y, x: c.args.x });
// One result against an R block { chisq, df, p, observed [[y0, y1]], expected [[e0, e1]], groupSizes }.
function against(h, e, rel, what) {
  close(h.statistic, e.chisq, rel, what + ' chi-squared'); assert.equal(h.df, e.df, what + ' df'); close(h.p, e.p, rel, what + ' p');
  assert.equal(h.table.length, e.observed.length, what + ' number of groups'); assert.equal(h.groups, e.observed.length);
  h.table.forEach((t, j) => {
    assert.equal(t.observed0, e.observed[j][0], `${what} group ${j + 1} observed 0`); assert.equal(t.observed1, e.observed[j][1], `${what} group ${j + 1} observed 1`);
    close(t.expected0, e.expected[j][0], rel, `${what} group ${j + 1} expected 0`); close(t.expected1, e.expected[j][1], rel, `${what} group ${j + 1} expected 1`);
    if (e.groupSizes) assert.equal(t.n, e.groupSizes[j], `${what} group ${j + 1} size`);
    assert.equal(t.n, t.observed0 + t.observed1);
  });
}

for (const id of ['hosmerLemeshow.1', 'hosmerLemeshow.2']) {
  const c = REF.get(id), e = c.expect;
  test(`${id}: chi-squared, df, p and the observed and expected table against ResourceSelection and generalhoslem, from Tally's own fit`, () => {
    const f = logistic(c);
    assert.equal(f.ok, true, f.reason);
    close(f.coefficients[0], e.coef['(Intercept)'], c.tol.rel, 'intercept'); close(f.coefficients[1], e.coef.x, c.tol.rel, 'slope');
    const h = glm.hosmerLemeshow(f, { g: c.args.g });
    for (const pkg of ['ResourceSelection', 'generalhoslem']) against(h, e[pkg], c.tol.rel, pkg);
    assert.equal(h.requested, 10); assert.equal(h.groups, e.g); assert.deepEqual(h.warnings, []);
    assert.deepEqual(glm.hosmerLemeshow(f), h, 'g = 10 is the default');
  });
  test(`${id}: the same from R's fitted risks (the grouping and the statistic on their own)`, () => {
    const h = hosmerLemeshowTest(c.args.y, e.fitted, c.args.g, dist.chi2Sf);
    against(h, e.ResourceSelection, 1e-10, 'from R fitted');
  });
}
test('hosmerLemeshow.2: tied risks stay together, groups of 20 and 10', () => {
  const c = REF.get('hosmerLemeshow.2'), h = glm.hosmerLemeshow(logistic(c));
  assert.deepEqual(h.table.map(t => t.n), c.expect.ResourceSelection.groupSizes);
  assert.ok(h.table.some(t => t.n === 20) && h.table.some(t => t.n === 10));
  // every row with the same x (the same risk) is in one group: each group size is a multiple of 10
  assert.ok(h.table.every(t => t.n % 10 === 0));
});
test('Hosmer-Lemeshow grouping beyond the package cases (base R, same grouping lines): g = 7, g = 4, and ties that leave fewer groups', () => {
  for (const [id, c] of GROUPS) {
    const f = logistic(c), h = glm.hosmerLemeshow(f, { g: c.args.g }), e = c.expect;
    against(h, e, 1e-6, id);
    assert.equal(h.requested, c.args.g); assert.equal(h.df, h.groups - 2);
    assert.deepEqual(h.warnings, e.groups < c.args.g ? ['fewer-groups'] : []);
  }
  // six risks in blocks of 15: ten deciles give five groups (one interval between two blocks holds no row and is left out)
  const t = GROUPS.get('hlGroups.ties6'), h = glm.hosmerLemeshow(logistic(t));
  assert.equal(t.expect.emptyDropped, 1); assert.equal(h.groups, 5); assert.equal(h.df, 3); assert.ok(Number.isFinite(h.statistic) && Number.isFinite(h.p));
  assert.ok(h.table.every(g => g.n % 15 === 0 && g.n > 0));
});
test('Hosmer-Lemeshow: rules that always hold', () => {
  for (const c of [...REF.values(), ...GROUPS.values()]) {
    const f = logistic(c), h = glm.hosmerLemeshow(f, { g: c.args.g }), n = c.args.y.length, ones = c.args.y.reduce((s, v) => s + v, 0);
    const sum = k => h.table.reduce((s, t) => s + t[k], 0);
    assert.equal(sum('n'), n, 'every row is in exactly one group'); assert.equal(sum('observed1'), ones); assert.equal(sum('observed0'), n - ones);
    // maximum likelihood with an intercept: total expected events = total observed events
    close(sum('expected1'), ones, 1e-8, 'expected events'); close(sum('expected0'), n - ones, 1e-8, 'expected non-events');
    for (let j = 1; j < h.table.length; j++) assert.ok(h.table[j].lower >= h.table[j - 1].upper, 'groups in rising order of risk');
    close(h.statistic, h.table.reduce((s, t) => s + (t.observed1 - t.expected1) ** 2 / (t.expected1 * (1 - t.expected1 / t.n)), 0), 1e-10, 'the one-term form of the statistic');
    close(h.p, dist.chi2Sf(h.statistic, h.groups - 2), 1e-12, 'p');
    // row order does not matter
    const order = c.args.y.map((_, i) => i).sort((a, b) => ((a * 37) % n) - ((b * 37) % n) || a - b);
    const g = glm.hosmerLemeshow(glm.fit({ family: 'binomial', response: 'y', terms: ['x'] }, { y: order.map(i => c.args.y[i]), x: order.map(i => c.args.x[i]) }), { g: c.args.g });
    close(g.statistic, h.statistic, 1e-9, 'row order'); assert.deepEqual(g.table.map(t => [t.n, t.observed1]), h.table.map(t => [t.n, t.observed1]));
  }
  // without a chi-squared function the statistic and table are still given, p is NaN (never a made-up number)
  const c = REF.get('hosmerLemeshow.1'), bare = hosmerLemeshowTest(c.args.y, c.expect.fitted);
  close(bare.statistic, c.expect.ResourceSelection.chisq, 1e-10, 'statistic'); assert.ok(Number.isNaN(bare.p));
});
test('Hosmer-Lemeshow: input that cannot be tested fails with a clear error', () => {
  const c = REF.get('hosmerLemeshow.1'), { y, x } = c.args, p = c.expect.fitted, f = logistic(c);
  const t = (fn, re) => assert.throws(fn, e => e instanceof TypeError && re.test(e.message), String(re));
  t(() => hosmerLemeshowTest(y.map(() => 0), p), /every outcome is the same/);
  t(() => hosmerLemeshowTest(y.map(() => 1), p), /every outcome is the same/);
  t(() => hosmerLemeshowTest(y.slice(0, 6), p.slice(0, 6)), /too few rows/);
  t(() => hosmerLemeshowTest(y, p.map(() => 0.4)), /fewer than 3 groups/);
  t(() => hosmerLemeshowTest(y, p.map((v, i) => (i % 2 ? 0.3 : 0.6))), /fewer than 3 groups/);
  t(() => hosmerLemeshowTest(y, p.slice(1)), /every row/);
  t(() => hosmerLemeshowTest(y.map((v, i) => (i === 4 ? 0.5 : v)), p), /0 or 1.*row 5/);
  t(() => hosmerLemeshowTest(y.map((v, i) => (i === 4 ? '1' : v)), p), /0 or 1/);
  t(() => hosmerLemeshowTest(y, p.map((v, i) => (i === 2 ? NaN : v))), /between 0 and 1.*row 3/);
  t(() => hosmerLemeshowTest(y, p.map((v, i) => (i === 2 ? 1.2 : v))), /between 0 and 1/);
  t(() => hosmerLemeshowTest(y, p.map((v, i) => (i < 30 ? 0 : v))), /expected count of 0/);
  for (const g of [2, 0, -1, 2.5, NaN, '10', 1e6]) t(() => hosmerLemeshowTest(y, p, g), /number of groups/);
  t(() => glm.hosmerLemeshow(f, { g: 2 }), /number of groups/);
  t(() => glm.hosmerLemeshow({ ok: true, fitted: p }), /needs a fit/);
  t(() => glm.hosmerLemeshow(glm.fit({ family: 'binomial', link: 'probit', response: 'y', terms: ['x'] }, { y, x })), /logit link/);
  t(() => glm.hosmerLemeshow(glm.fit({ family: 'poisson', response: 'y', terms: ['x'] }, { y, x })), /binomial logistic/);
  t(() => glm.hosmerLemeshow(glm.fit({ family: 'binomial', firth: true, response: 'y', terms: ['x'] }, { y, x })), /maximum-likelihood/);
  t(() => glm.hosmerLemeshow(glm.fit({ family: 'binomial', dispersion: 'estimate', response: 'y', terms: ['x'] }, { y, x })), /maximum-likelihood/);
  t(() => glm.hosmerLemeshow(glm.fit({ family: 'binomial', response: 'y', terms: ['x'], weights: 'w' }, { y, x, w: y.map((_, i) => 1 + (i % 2)) })), /one row per subject/);
  t(() => glm.hosmerLemeshow(glm.fit({ family: 'binomial', response: 'y', terms: ['x'], trials: 'm' }, { y, x, m: y.map(() => 2) })), /one row per subject/);
  // an intercept-only fit gives every row the same risk: one group
  t(() => glm.hosmerLemeshow(glm.fit({ family: 'binomial', response: 'y', terms: [] }, { y, x })), /fewer than 3 groups/);
  // a row with weight 0 is outside the fit and outside the test
  const w = y.map((_, i) => (i < 5 ? 0 : 1)), fw = glm.fit({ family: 'binomial', response: 'y', terms: ['x'], weights: 'w' }, { y, x, w });
  const hw = glm.hosmerLemeshow(fw), sub = glm.hosmerLemeshow(glm.fit({ family: 'binomial', response: 'y', terms: ['x'] }, { y: y.slice(5), x: x.slice(5) }));
  assert.equal(hw.table.reduce((s, g) => s + g.n, 0), 95); close(hw.statistic, sub.statistic, 1e-8, 'weight 0 rows left out');
});
