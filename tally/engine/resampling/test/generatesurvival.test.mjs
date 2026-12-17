// Catalogue 26.5 c (26 Nov 2026): censored survival times, ../generatesurvival.mjs.
// Reference: NumPy 2.5.3 and SciPy 1.18.1 (tally/docs/jobs/generators/refs-survival.json, made by refs_survival.py):
// P(censored) by scipy.integrate.quad, the censoring hazard by scipy.optimize.brentq, and Tally's own seeded values
// analysed with NumPy and SciPy (Kolmogorov-Smirnov against scipy.stats.weibull_min and against the distribution of
// min(T, C)) and set beside NumPy's own draws.
// Tolerances. (1) P(censored) 1e-12 absolute and 1e-9 relative, hazard 1e-9 relative (quad holds about 1e-13; found
//   gaps 8e-16 absolute, 9e-11 relative). (2) The same statistic here and in NumPy or SciPy on the same values: counts
//   exact, sums 1e-9 relative, KS D 1e-7. (3) A statistic against the value the model states: 4 standard errors (share
//   censored sqrt(p(1 - p)/n); the events' total of (time/scale)^shape over the number of events is 1 with SE
//   1/sqrt(events)); seeds are fixed, so a check passes or fails the same way on every run; with 20,000 to 80,000 units
//   an SE of the censored share is under 0.004. (4) Kolmogorov-Smirnov: SciPy's p above 0.001 (32 tests: 3 in 100
//   that an honest generator fails one; none did). No check depends on time.
// Run: node --test tally/engine/resampling/test/generatesurvival.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { load } from '../generatesurvival.mjs';
import { load as loadGenerate } from '../generate.mjs';

const S = await load();
const REF = JSON.parse(await readFile(new URL('../../../docs/jobs/generators/refs-survival.json', import.meta.url), 'utf8'));
const close = (a, b, m, tol = 1e-9) => { assert.equal(typeof a, 'number', m); assert.ok(Math.abs(a - b) <= tol * Math.abs(b) + 1e-300, `${m}: ${a} vs ${b}`); };
const within = (a, expected, se, m, k = 4) => assert.ok(Math.abs(a - expected) <= k * se, `${m}: ${a} vs ${expected}, ${((a - expected) / se).toFixed(2)} SE`);
const ksD = (x, cdf) => { const s = x.slice().sort((a, b) => a - b), n = s.length; let D = 0; s.forEach((v, i) => { const F = cdf(v); D = Math.max(D, (i + 1) / n - F, F - i / n); }); return D; };
const P_MIN = 0.001;

test('P(censored) matches SciPy quad on 162 points: shape 0.05 to 1000, censored share 1e-6 to 0.99', () => {
  assert.equal(REF.proportion.length, 162);
  for (const g of REF.proportion) {
    const r = S.censoredProportion({ shape: g.shape, scale: g.scale }, g.hazard);
    assert.equal(r.ok, true); assert.ok(Math.abs(r.proportion - g.proportion) <= 1e-12, `shape ${g.shape} hazard ${g.hazard}: ${r.proportion} vs ${g.proportion}`); close(r.proportion, g.proportion, 'relative', 1e-9);
  }
  close(S.censoredProportion({ rate: 2 }, 3).proportion, 0.6, 'exponential: hazard / (hazard + rate)'); assert.equal(S.censoredProportion({ rate: 2 }, 0).proportion, 0);
  assert.equal(S.censoredProportion({ rate: 2 }, -1).reason, 'bad_hazard'); assert.equal(S.censoredProportion({ shape: 0.01, scale: 1 }, 1).reason, 'shape_outside_range');
});

for (const ref of REF.cases) {
  test(`${ref.name}: the censored share, the times and their distribution; NumPy and SciPy agree`, () => {
    const input = ref.input, r = S.generateSurvival(input), free = S.generateSurvival({ groups: input.groups, seed: input.seed });
    assert.equal(r.ok, true, r.reason); assert.equal(free.censored, 0);
    const N = input.groups.reduce((s, g) => s + g.n, 0);
    if (ref.hazard > 0) close(r.censoring.hazard, ref.hazard, 'censoring hazard'); else assert.equal(r.censoring.hazard, 0);
    assert.ok(Math.abs(r.censoring.expected - ref.expectedCensored) <= 1e-12, 'stated share censored');
    if (input.censoring && input.censoring.proportion) assert.ok(Math.abs(r.censoring.expected - input.censoring.proportion) <= 1e-12, 'the share asked for is the share expected');
    assert.equal(r.censored, ref.censored); assert.equal(r.events + r.censored, N); assert.equal(r.n, N);
    within(r.censored / N, ref.expectedCensored, Math.sqrt(ref.expectedCensored * (1 - ref.expectedCensored) / N) + 1e-300, 'share censored');
    let row = 0;
    input.groups.forEach((g, i) => {
      const q = ref.groups[i], o = r.groups[i], t = r.columns.time.slice(row, row + g.n), e = r.columns.event.slice(row, row + g.n), tt = free.columns.time.slice(row, row + g.n);
      assert.ok(r.columns.group.slice(row, row + g.n).every(v => v === g.name)); row += g.n;
      close(o.shape, q.shape, 'shape'); close(o.scale, q.scale, 'scale'); close(o.expected.median, q.median, 'median'); assert.ok(Math.abs(o.expected.censored - q.expectedCensored) <= 1e-12, 'expected share of the group');
      assert.equal(o.events, q.events); assert.equal(o.censored, q.censored); assert.equal(e.reduce((s, v) => s + v, 0), q.events);
      assert.ok(t.every(v => v > 0 && Number.isFinite(v))); assert.ok(e.every(v => v === 0 || v === 1));
      e.forEach((ev, k) => { if (ev) assert.equal(t[k], tt[k]); else assert.ok(t[k] < tt[k]); });   // an event keeps its time; a censored time is earlier
      within(o.censored / g.n, q.expectedCensored, Math.sqrt(q.expectedCensored * (1 - q.expectedCensored) / g.n) + 1e-300, 'share censored in ' + g.name);
      within(q.numpyCensored / g.n, q.expectedCensored, Math.sqrt(q.expectedCensored * (1 - q.expectedCensored) / g.n) + 1e-300, 'NumPy share censored');
      // total of (time/scale)^shape over the events: 1 in expectation when censoring carries no information
      const exposure = t.reduce((s, v) => s + (v / q.scale) ** q.shape, 0);
      close(exposure, q.exposure, 'exposure', 1e-9); within(exposure / q.events, 1, 1 / Math.sqrt(q.events), 'events per unit of exposure');
      const sorted = tt.slice().sort((a, b) => a - b), med = (sorted[g.n / 2 - 1] + sorted[g.n / 2]) / 2;
      close(med, q.medianUncensored, 'median of the uncensored times'); within(Math.log(med / q.median), 0, 1 / (q.shape * Math.LN2 * Math.sqrt(g.n)), 'median');   // SE of ln median: 1 / (2 f(m) m sqrt(n)), f(m) m = shape ln 2 / 2
      close(ksD(tt, x => -Math.expm1(-((x / q.scale) ** q.shape))), q.ksUncensored.D, 'KS D of the uncensored times', 1e-7);
      close(ksD(t, x => -Math.expm1(-((x / q.scale) ** q.shape) - ref.hazard * x)), q.ksObserved.D, 'KS D of the observed times', 1e-7);
      for (const k of ['ksUncensored', 'ksObserved', 'ks2NumPyObserved', 'ks2NumPyEvents']) assert.ok(q[k].p > P_MIN, `${k} p ${q[k].p}`);
    });
  });
}

test('reproducible; event times do not depend on the censoring; groups independent; exponential is Weibull shape 1 of generate.mjs', async () => {
  const base = { groups: [{ name: 'a', n: 30, dist: 'weibull', parameters: { shape: 2, scale: 5 } }, { name: 'b', n: 20, dist: 'exponential', parameters: { rate: 0.5 } }], censoring: { proportion: 0.5 }, seed: 11 };
  const r = S.generateSurvival(base);
  assert.equal(r.ok, true); assert.deepEqual(S.generateSurvival(structuredClone(base)), r);
  assert.notDeepEqual(S.generateSurvival({ ...base, seed: 12 }).columns.time, r.columns.time);
  assert.deepEqual(Object.keys(r.columns), ['group', 'time', 'event']); assert.equal(r.unit, 'one_row_per_experimental_unit'); assert.equal(r.n, 50);
  const G = await loadGenerate(), free = S.generateSurvival({ groups: base.groups, seed: 11 });
  assert.equal(free.censoring.kind, 'none'); assert.ok(free.columns.event.every(v => v === 1));
  assert.deepEqual(free.columns.time.slice(0, 30), G.generate({ dist: 'weibull', parameters: { shape: 2, scale: 5 }, n: 30, seed: 11, stream: 2000 }).values);
  G.generate({ dist: 'weibull', parameters: { shape: 1, scale: 2 }, n: 20, seed: 11, stream: 2002 }).values.forEach((v, i) => close(free.columns.time[30 + i], v, 'exponential ' + i, 1e-14));
  // the same hazard given directly: group a unchanged when group b is dropped or grows
  const h = r.censoring.hazard, one = S.generateSurvival({ groups: [base.groups[0]], censoring: { hazard: h }, seed: 11 }), two = S.generateSurvival({ groups: [base.groups[0], { ...base.groups[1], n: 40 }], censoring: { hazard: h }, seed: 11 });
  assert.deepEqual(one.columns.time, r.columns.time.slice(0, 30)); assert.deepEqual(one.columns.event, r.columns.event.slice(0, 30)); assert.deepEqual(two.columns.time.slice(0, 50), r.columns.time);
  // median and rate, median and scale: the same distribution
  close(S.generateSurvival({ groups: [{ name: 'm', n: 5, dist: 'exponential', parameters: { median: 3 } }], seed: 1 }).groups[0].parameters.rate, Math.LN2 / 3, 'rate from the median');
  close(S.generateSurvival({ groups: [{ name: 'm', n: 5, dist: 'weibull', parameters: { shape: 2, median: 3 } }], seed: 1 }).groups[0].scale, 3 / Math.sqrt(Math.LN2), 'scale from the median');
  assert.equal(S.generateSurvival({ ...base, censoring: { proportion: 0 } }).censored, 0);
  // 1000 groups of two kinds: the hazard is still solved (each kind is integrated once)
  const many = S.generateSurvival({ groups: Array.from({ length: 1000 }, (_, i) => ({ name: i, n: 2, dist: 'weibull', parameters: { shape: i % 2 ? 0.7 : 2.5, scale: 4 } })), censoring: { proportion: 0.35 }, seed: 3 });
  assert.equal(many.ok, true); assert.ok(Math.abs(many.censoring.expected - 0.35) < 1e-12);
});

test('refusals: bad input is refused with a reason, never thrown, never NaN', () => {
  const g = [{ name: 'a', n: 5, dist: 'exponential', parameters: { rate: 1 } }];
  const cases = [[null, 'input_missing'], [{ groups: [], seed: 1 }, 'groups_missing'], [{ groups: [{ ...g[0], name: ' ' }], seed: 1 }, 'group_without_name'], [{ groups: [g[0], g[0]], seed: 1 }, 'group_named_twice'],
    [{ groups: [{ ...g[0], n: 0 }], seed: 1 }, 'bad_n'], [{ groups: [{ ...g[0], n: 1000001 }], seed: 1 }, 'bad_n'], [{ groups: [{ ...g[0], n: 600000 }, { ...g[0], name: 'b', n: 600000 }], seed: 1 }, 'total_n_too_large'],
    [{ groups: [{ ...g[0], dist: 'gompertz' }], seed: 1 }, 'unknown_distribution'], [{ groups: [{ ...g[0], dist: 'toString' }], seed: 1 }, 'unknown_distribution'], [{ groups: [{ ...g[0], parameters: null }], seed: 1 }, 'parameters_missing'],
    [{ groups: [{ ...g[0], parameters: { rate: 1, shape: 2 } }], seed: 1 }, 'unknown_parameter'], [{ groups: [{ ...g[0], parameters: { rate: 1, median: 2 } }], seed: 1 }, 'parameters_given_twice'],
    [{ groups: [{ ...g[0], parameters: { rate: 0 } }], seed: 1 }, 'bad_parameters'], [{ groups: [{ ...g[0], parameters: {} }], seed: 1 }, 'bad_parameters'],
    [{ groups: [{ ...g[0], dist: 'weibull', parameters: { shape: 2 } }], seed: 1 }, 'bad_parameters'], [{ groups: [{ ...g[0], dist: 'weibull', parameters: { shape: 0.01, scale: 1 } }], seed: 1 }, 'shape_outside_range'],
    [{ groups: [{ ...g[0], dist: 'weibull', parameters: { shape: 2000, scale: 1 } }], seed: 1 }, 'shape_outside_range'], [{ groups: [{ ...g[0], dist: 'weibull', parameters: { shape: 2, scale: 1, median: 1 } }], seed: 1 }, 'parameters_given_twice'],
    [{ groups: [{ ...g[0], dist: 'weibull', parameters: { shape: 0.05, scale: 1e-300 } }], seed: 1 }, 'value_out_of_range'], [{ groups: [{ ...g[0], dist: 'weibull', parameters: { shape: 0.05, scale: 1e300 } }], seed: 1 }, 'value_out_of_range'],
    [{ groups: g }, 'bad_seed'], [{ groups: g, seed: 1.5 }, 'bad_seed'], [{ groups: g, censoring: 0.3, seed: 1 }, 'bad_censoring'], [{ groups: g, censoring: {}, seed: 1 }, 'bad_censoring'],
    [{ groups: g, censoring: { proportion: 1 }, seed: 1 }, 'bad_proportion'], [{ groups: g, censoring: { proportion: -0.1 }, seed: 1 }, 'bad_proportion'], [{ groups: g, censoring: { proportion: 0.3, hazard: 1 }, seed: 1 }, 'parameters_given_twice'],
    [{ groups: g, censoring: { hazard: 0 }, seed: 1 }, 'bad_hazard'], [{ groups: g, censoring: { rate: 0.3 }, seed: 1 }, 'unknown_parameter']];
  for (const [input, reason] of cases) { const r = S.generateSurvival(input); assert.equal(r.ok, false, JSON.stringify(input)); assert.equal(r.reason, reason, JSON.stringify(input).slice(0, 90)); assert.equal(r.analysis, 'generate_survival'); }
  assert.equal(S.generateSurvival({ get groups() { throw new Error('x'); } }).reason, 'bad_input');
  // extremes that are allowed give finite, positive times
  for (const parameters of [{ shape: 0.05, scale: 1 }, { shape: 1000, scale: 1 }]) for (const proportion of [1e-9, 0.999]) {
    const r = S.generateSurvival({ groups: [{ name: 'a', n: 200, dist: 'weibull', parameters }], censoring: { proportion }, seed: 1 });
    assert.equal(r.ok, true, JSON.stringify(parameters) + proportion + r.reason); assert.ok(r.columns.time.every(v => v > 0 && Number.isFinite(v))); assert.ok(Math.abs(r.censoring.expected - proportion) <= 1e-9 * proportion + 1e-12);
  }
});
