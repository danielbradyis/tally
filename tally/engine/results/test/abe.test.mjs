// Job stats-g4-s1 (10 Dec 2026), row 4.3: the average bioequivalence door (../abe.mjs) passes xover's numbers through unchanged and adds only
// the comparison of its 90% interval with 80 to 125%. Held against the stored case G1.crossover.1 (refs-2.json: statsmodels and R, the same
// reference as paired.test.mjs), 1e-10 relative, and against xover itself on the same input (identical numbers). MIT, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load as loadPaired } from '../paired.mjs';
import { load as loadAbe, LIMITS, pct } from '../abe.mjs';
import { load } from '../index.mjs';

const STORED = new Map(JSON.parse(readFileSync(new URL('../../../docs/research/2026-11-16 R reference values/refs-2.json', import.meta.url))).cases.map(c => [c.id, c]));
const P = await loadPaired(), B = await loadAbe(), A = await load();
const near = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);

/* the stored 2 x 2 case as xover's input: R the reference (group 1), T the test (group 2), first 1 when T came first */
const c = STORED.get('G1.crossover.1'), d = c.args[0], ids = [...new Set(d.subject)], e = c.expect;
const row = (s, p) => d.subject.findIndex((v, k) => v === s && d.period[k] === p);
const groups = ['R', 'T'].map(t => ({ name: t, values: ids.map(s => d.y[d.subject.findIndex((v, k) => v === s && d.treatment[k] === t)]) }));
const first = ids.map(s => (d.treatment[row(s, 'P1')] === 'T' ? 1 : 0));
const inside = (lo, hi) => Math.round(lo * 10000) / 100 >= 80 && Math.round(hi * 10000) / 100 <= 125;

test('G1.crossover.1: the ratio and its 90% interval are the stored reference (1e-10) and xover\'s own, unchanged', () => {
  const r = B.averageBioequivalence(groups, { first }), x = P.xover(groups, { first, log: true });
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'average_bioequivalence'); assert.equal(r.scale, 'log'); assert.equal(r.level, 0.9);
  near(r.ratio, e.ratio, 1e-10, 'ratio'); near(r.ci[0], e['ratio.ci90.lo'], 1e-10, '90% lower'); near(r.ci[1], e['ratio.ci90.hi'], 1e-10, '90% upper');
  assert.deepEqual(r.ci, x.bioequivalence.ci, 'the interval is xover\'s own'); assert.equal(r.ratio, x.bioequivalence.ratio);
  assert.deepEqual(r.withinUnit, x.withinUnit); assert.deepEqual(r.counts, x.counts); assert.deepEqual(r.crossover.test, x.test);
  assert.equal(r.decision, inside(e['ratio.ci90.lo'], e['ratio.ci90.hi']) ? 'bioequivalent' : 'not_shown_bioequivalent');
  assert.deepEqual(r.limits, { lower: 0.8, upper: 1.25, source: 'fda_2001_ema_2010' }); assert.deepEqual(r.percent.limits, [80, 125]);
});

test('the front door gives the same object; the test condition scaled by 1.5 moves the interval above 125%: not shown', async () => {
  const r = await A.average_bioequivalence(groups, { first }), b = B.averageBioequivalence(groups, { first });
  assert.deepEqual(JSON.parse(JSON.stringify(r)), JSON.parse(JSON.stringify(b)));
  const up = [groups[0], { name: 'T', values: groups[1].values.map(v => v * 1.5) }], s = B.averageBioequivalence(up, { first });
  near(s.ci[0], 1.5 * e['ratio.ci90.lo'], 1e-10, 'scaled lower'); near(s.ci[1], 1.5 * e['ratio.ci90.hi'], 1e-10, 'scaled upper');
  assert.equal(s.decision, inside(s.ci[0], s.ci[1]) ? 'bioequivalent' : 'not_shown_bioequivalent');
  assert.equal(s.decision, 'not_shown_bioequivalent');
});

test('the limits are included (EMA 2010 4.1.8: percentages to two decimals); bad limits and xover\'s refusals are passed on', () => {
  /* limits set at the interval itself, rounded as EMA rounds it: within */
  const r = B.averageBioequivalence(groups, { first }), lo = Math.round(r.ci[0] * 10000) / 10000, hi = Math.round(r.ci[1] * 10000) / 10000;
  assert.ok(lo < 1 && hi > 1, 'the stored case straddles 1');
  assert.equal(B.averageBioequivalence(groups, { first, limits: [lo, hi] }).decision, 'bioequivalent');
  for (const limits of [[1.1, 1.25], [0.8, 0.9], [0, 1.25], ['0.8', 1.25], [0.8]]) assert.equal(B.averageBioequivalence(groups, { first, limits }).reason, 'bad_limits', JSON.stringify(limits));
  assert.equal(B.averageBioequivalence(groups, { first: first.map(() => 1) }).reason, 'needs_both_orders');
  assert.equal(B.averageBioequivalence([{ name: 'R', values: [1, 2] }, { name: 'T', values: [2, 3] }], { first: [1, 0] }).reason, 'fewer_than_3_units');
  const neg = B.averageBioequivalence([{ name: 'R', values: [1, -2, 3, 4] }, { name: 'T', values: [2, 3, 4, 5] }], { first: [1, 0, 1, 0] });
  assert.equal(neg.ok, false); assert.equal(neg.analysis, 'average_bioequivalence');
  assert.equal(Object.isFrozen(LIMITS), true);
});

test('review round 1: the percent rounds half up at the exact half-boundary, as EMA 2010 rounds (1.24995 is 125.00%, 0.79995 is 80.00%)', () => {
  assert.equal(pct(1.24995), 125); assert.equal(pct(0.79995), 80); assert.equal(pct(1.00005), 100.01); assert.equal(pct(1.0093), 100.93);
});
