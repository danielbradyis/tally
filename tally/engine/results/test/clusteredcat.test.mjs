// Tests for results/clusteredcat.mjs. References: test/refs-clusteredcat.json, made from tally/engine (R 4.x, nnet,
// sandwich, jsonlite): `Rscript ordinal/test/r-cluster.R > results/test/refs-clusteredcat.json` (the same script and
// numbers as the engine's test/r-cluster.json; here its data and the refusal cases), and, for the CR2 rule between
// holders, test/refs-clusteredcat-between.json (make_refs_clusteredcat_between.R). Synthetic data from fixed seeds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../clusteredcat.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';

const R = JSON.parse(readFileSync(new URL('./refs-clusteredcat.json', import.meta.url)));
const C = await load(), dist = await loadDist();
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * (1 + Math.abs(b)), `${what}: ${a} vs ${b}`);
const byId = id => R.cases.find(c => c.id === id);
const cols = c => ({ grp: c.data.g, litter: c.data.holder, cat: c.data.y });
const opts = (extra = {}) => ({ group: 'grp', holder: 'litter', outcome: 'cat', ...extra });
const holm = p => { const o = p.map((v, i) => i).sort((a, b) => p[a] - p[b]), out = []; let run = 0; o.forEach((i, r) => { run = Math.max(run, Math.min(1, (p.length - r) * p[i])); out[i] = run; }); return out; };

// Groups between holders, on the project's CR2 rule. References: refs-clusteredcat-between.json, made by
// test/make_refs_clusteredcat_between.R (nnet, sandwich::vcovCL, clubSandwich CR2 on the whitened rows).
const B = JSON.parse(readFileSync(new URL('./refs-clusteredcat-between.json', import.meta.url)));
const btw = id => B.cases.find(c => c.id === id), BTOL = 1e-7;

for (const id of ['three-groups', 'two-groups-4cat', 'two-groups-binary', 'two-groups-3cat-unequal', 'three-groups-binary', 'six-holders-two-groups'])
  test(`between holders, ${id}: ratios, CR2 SE, Bell-McCaffrey df, interval, P, Holm, HTZ and HC0 F against R`, () => {
    const c = btw(id), r = C.clusteredcat(cols(c), opts({ control: c.groups[0] }));
    assert.equal(r.ok, true, r.reason);
    assert.ok(c.nnetGap < 1e-5 && c.lmCoefMax < 1e-10);
    assert.deepEqual([r.analysis, r.design, r.model.holders, r.model.variance, r.model.estimand], ['clustered_categorical', 'between_holders', c.G, 'cluster_robust_cr2', 'population_averaged']);
    const K = c.groups.length, J = c.levels.length, rows = r.effect.contrasts;
    assert.equal(rows.length, (K - 1) * (J - 1));
    rows.forEach(row => {
      const k = c.levels.indexOf(row.outcome[0]) - 1, a = c.groups.indexOf(row.of[0]) - 1;
      const b = c.coef[k][a], se = c.seCr2[k][a], df = c.df[k][a], tq = dist.tInv(0.975, df);
      assert.equal(row.of[1], c.groups[0]); assert.equal(row.outcome[1], c.levels[0]);
      near(row.logEstimate, b, BTOL, 'log rrr'); near(row.se, se, BTOL, 'CR2 se'); near(row.df, df, BTOL, 'df');
      near(row.designDf, [].concat(c.designDf)[a], BTOL, 'design df'); near(row.seHc0, c.seHc0[k][a], BTOL, 'HC0 se');
      near(row.ci[0], Math.exp(b - tq * se), BTOL, 'lower'); near(row.ci[1], Math.exp(b + tq * se), BTOL, 'upper');
      near(row.p, dist.tTwoSided(b / se, df), BTOL, 'p'); assert.equal(row.method, 'multinomial_cluster_cr2_t');
    });
    near(r.wald.value, c.waldF.F, BTOL, 'HC0 F'); near(r.wald.p, c.waldF.p, BTOL, 'HC0 F p'); assert.deepEqual(r.wald.df, [c.waldF.df1, c.G - 1]); assert.equal(r.wald.information, true);
    assert.equal(r.joint.ok, true); assert.equal(r.joint.information, true); assert.equal(r.joint.df[0], c.htz.df1);
    near(r.joint.value, c.htz.F, BTOL, 'HTZ F'); near(r.joint.df[1], c.htz.df2, BTOL, 'HTZ df2'); near(r.joint.p, c.htz.p, BTOL, 'HTZ p');
    if (rows.length > 1) {
      const adj = holm(rows.map(x => x.p));
      rows.forEach((x, i) => near(x.pHolm, adj[i], 1e-12, 'holm'));
      near(r.test.p, Math.min(...adj), 1e-12, 'main p'); assert.equal(r.test.method, 'multinomial_cluster_cr2_t_holm_min'); assert.equal(r.test.value, null);
      assert.equal(r.resultClass, r.test.p < 0.05 ? 'C0_difference' : 'C0_inconclusive');
    } else { near(r.test.p, rows[0].p, 1e-15, 'main p'); assert.equal(r.test.method, 'multinomial_cluster_cr2_t'); near(r.test.value, rows[0].t, 1e-15, 't'); assert.equal(r.resultClass, rows[0].resultClass); }
    assert.equal(r.test.statistic, 't');
    assert.deepEqual(r.cautions, ['ratio_population_averaged', ...(J > 2 ? ['main_p_depends_on_reference'] : [])]);
    assert.equal(r.warnings.includes('holder_sizes_unequal'), ['three-groups', 'two-groups-4cat', 'two-groups-3cat-unequal'].includes(id));
    assert.equal(r.warnings.includes('few_effective_clusters'), !['three-groups', 'two-groups-4cat'].includes(id));
  });

test('between holders, too few effective holders: numbers as R, but no P or interval below 3 df', () => {
  // 5 holders (3 and 2): the single ratio has df 2.27
  const c = btw('five-holders-two-groups'), r = C.clusteredcat(cols(c), opts()), row = r.effect.contrasts[0];
  assert.equal(r.ok, true, r.reason);
  near(row.se, c.seCr2[0][0], BTOL, 'se'); near(row.df, c.df[0][0], BTOL, 'df'); assert.ok(row.df < 3);
  assert.deepEqual([row.ci, row.p, row.reason, row.resultClass, r.test, r.testReason, r.resultClass, r.joint.ok], [null, null, 'too_few_effective_clusters', 'C7', null, 'too_few_effective_clusters', 'C7', false]);
  assert.equal(r.wald.ok, true);
  // 13 holders (6, 4, 3), 3 categories: one ratio of the group with 3 holders has df 2.91; the others keep an unadjusted P
  const d = btw('three-groups-3cat-unequal'), s = C.clusteredcat(cols(d), opts()), rows = s.effect.contrasts;
  assert.equal(s.ok, true, s.reason);
  rows.forEach(x => { const k = d.levels.indexOf(x.outcome[0]) - 1, a = d.groups.indexOf(x.of[0]) - 1;
    near(x.se, d.seCr2[k][a], BTOL, 'se'); near(x.df, d.df[k][a], BTOL, 'df');
    if (d.df[k][a] < 3) assert.deepEqual([x.ci, x.p, x.reason], [null, null, 'too_few_effective_clusters']);
    else { near(x.p, dist.tTwoSided(d.coef[k][a] / d.seCr2[k][a], d.df[k][a]), BTOL, 'p'); assert.ok(x.ci && x.pHolm === undefined); } });
  assert.equal(rows.filter(x => x.p === null).length, 1);
  assert.deepEqual([s.test, s.testReason, s.resultClass], [null, 'too_few_effective_clusters', 'C7']);
});

test('between holders, deliberate error: the plain HC0 SE on t(G - 1) and the HC0 F are not what the result reports', () => {
  const c = btw('two-groups-binary'), r = C.clusteredcat(cols(c), opts()), row = r.effect.contrasts[0];
  const wrongP = dist.tTwoSided(c.coef[0][0] / c.seHc0[0][0], c.G - 1);
  assert.ok(Math.abs(row.se - c.seHc0[0][0]) > 1e-3 * row.se, 'CR2 SE differs from HC0');
  assert.ok(Math.abs(row.p - wrongP) > 1e-4, 'P differs from the t(G - 1) P');
  assert.ok(Math.abs(r.test.p - c.waldF.p) > 1e-4, 'main P is not the HC0 F P');
  assert.throws(() => near(row.se, c.seHc0[0][0], BTOL, 'se'));
  assert.throws(() => near(row.df, c.G - 1, BTOL, 'df'));
  const m = btw('three-groups'), s = C.clusteredcat(cols(m), opts({ control: 'ctrl' }));
  assert.throws(() => near(s.test.p, m.waldF.p, BTOL, 'main p'));
});

test('a group with fewer holders than categories is refused by rule; a singular clustered block too', () => {
  // rank-short: R gives an F (the control's share keeps the contrast block full rank), but the group's own share of
  // the covariance is singular, so the decided rule refuses it before the fit.
  const c = byId('rank-short'), r = C.clusteredcat(cols(c), opts());
  assert.equal(c.tests[0].ok, true);
  assert.deepEqual([r.ok, r.reason, r.resultClass], [false, 'more_coefficients_than_clusters', 'C7']);
  const e = byId('singular-five'), s = C.clusteredcat(cols(e), opts());
  assert.equal(e.tests[0].ok, false);
  assert.deepEqual([s.ok, s.reason], [false, 'more_coefficients_than_clusters']);
});

test('refusals: crossover, holder in two groups, fewer than 5 holders, separation, bad input', () => {
  const c = byId('three-groups'), d = cols(c);
  assert.equal(C.clusteredcat(d, opts({ design: 'crossover' })).reason, 'period_needed');
  const two = { ...d, grp: d.grp.map((v, i) => (i === 0 ? (v === 'ctrl' ? 'low' : 'ctrl') : v)) };
  assert.equal(C.clusteredcat(two, opts()).reason, 'holder_in_two_groups');
  const keep = d.litter.map(h => ['h1', 'h2', 'h9', 'h17'].includes(h)), sub = {};
  for (const k of Object.keys(d)) sub[k] = d[k].filter((_, i) => keep[i]);
  const f = C.clusteredcat(sub, opts());
  assert.deepEqual([f.reason, f.resultClass, f.counts.holders], ['fewer_than_5_holders', 'C7', 4]);
  // separation: no unit of group 'high' in category 'c'
  const sep = { ...d, cat: d.cat.map((v, i) => (d.grp[i] === 'high' && v === 'c' ? 'b' : v)) };
  const s = C.clusteredcat(sep, opts());
  assert.equal(s.reason, 'separation');
  assert.equal(C.clusteredcat({ ...d, cat: d.cat.map((v, i) => (i === 2 ? '' : v)) }, opts()).reason, 'missing_values');
  assert.equal(C.clusteredcat(d, opts({ control: 'none' })).reason, 'bad_control');
  assert.equal(C.clusteredcat(d, { group: 'grp', holder: 'grp', outcome: 'cat' }).reason, 'bad_columns');
  assert.equal(C.clusteredcat(d, opts({ sesoi: 0.5 })).reason, 'bad_sesoi');
});

test('control and reference choices: the joint tests do not change; ratios invert as they should', () => {
  const c = byId('two-groups-4cat'), d = cols(c), a = C.clusteredcat(d, opts()), b = C.clusteredcat(d, opts({ control: 'trt', reference: 'd' }));
  assert.equal(b.ok, true);
  near(b.wald.value, a.wald.value, 1e-8, 'HC0 F invariant'); near(b.joint.value, a.joint.value, 1e-8, 'HTZ F invariant'); near(b.joint.df[1], a.joint.df[1], 1e-8, 'HTZ df');
  // trt vs ctrl for category b against a  =  1 / (ctrl vs trt for b against d) x (ctrl vs trt for a against d)
  const get = (r, cat, ref) => r.effect.contrasts.find(x => x.outcome[0] === cat && x.outcome[1] === ref).logEstimate;
  near(get(a, 'b', 'a'), -(get(b, 'b', 'd') - get(b, 'a', 'd')), 1e-7, 'identity');
});

test('shape: keys only, design effect check, sensitivity stated as none', () => {
  const r = C.clusteredcat(cols(byId('three-groups')), opts({ sesoi: 2 }));
  assert.equal(r.analysis, 'clustered_categorical');
  assert.equal(r.effect.measure, 'relative_risk_ratio');
  assert.ok(r.checks.find(x => x.id === 'design_effect').value > 0);
  assert.deepEqual(r.sensitivity, { id: null, reason: 'none_fixed_in_advance' });
  assert.ok(r.effect.contrasts.every(x => /^C[1-5]$/.test(x.resultClass)));
});

// Conditions given in turn (`period`). References: the "turn" key of refs-clusteredcat.json, made by
// test/make_refs_clusteredcat_turn.R (nnet, sandwich::vcovCL, clubSandwich CR2 on the whitened rows). Synthetic data.
const tcols = c => ({ cond: c.data.g, vial: c.data.holder, cat: c.data.y, per: c.data.p });
const topts = (extra = {}) => ({ group: 'cond', holder: 'vial', outcome: 'cat', period: 'per', ...extra });
const turn = id => R.turn.cases.find(c => c.id === id);
const TOL = 1e-7;

for (const id of ['two-conditions-binary', 'two-conditions-3cat', 'three-conditions-binary', 'three-conditions-3cat-unequal', 'six-holders-two-conditions'])
  test(`in turn, ${id}: ratios, CR2 SE, Bell-McCaffrey df, interval, P, Holm, HTZ and HC0 F against R`, () => {
    const c = turn(id), r = C.clusteredcat(tcols(c), topts());
    assert.equal(r.ok, true, r.reason);
    assert.ok(c.nnetGap < 1e-5 && c.lmCoefMax < 1e-10);
    assert.deepEqual([r.analysis, r.design, r.model.holders, r.model.estimand], ['clustered_categorical_in_turn', 'crossover', c.G, 'population_averaged']);
    const K = c.groups.length, J = c.levels.length, rows = r.effect.contrasts;
    assert.equal(rows.length, (K - 1) * (J - 1));
    rows.forEach(row => {
      const k = c.levels.indexOf(row.outcome[0]) - 1, a = c.groups.indexOf(row.of[0]) - 1;
      const b = c.coef[k][a], se = c.seCr2[k][a], df = c.df[k][a], tq = dist.tInv(0.975, df);
      near(row.logEstimate, b, TOL, 'log rrr'); near(row.se, se, TOL, 'CR2 se'); near(row.df, df, TOL, 'df');
      near(row.designDf, [].concat(c.designDf)[a], TOL, 'design df'); near(row.seHc0, c.seHc0[k][a], TOL, 'HC0 se');
      near(row.ci[0], Math.exp(b - tq * se), TOL, 'lower'); near(row.ci[1], Math.exp(b + tq * se), TOL, 'upper');
      near(row.p, dist.tTwoSided(b / se, df), TOL, 'p');
    });
    near(r.wald.value, c.waldF.F, TOL, 'HC0 F'); near(r.wald.p, c.waldF.p, TOL, 'HC0 F p'); assert.equal(r.wald.information, true);
    assert.equal(r.joint.ok, true); assert.deepEqual(r.joint.df[0], c.htz.df1);
    near(r.joint.value, c.htz.F, TOL, 'HTZ F'); near(r.joint.df[1], c.htz.df2, TOL, 'HTZ df2'); near(r.joint.p, c.htz.p, TOL, 'HTZ p');
    if (K >= 3) {
      /* 3 or more conditions: the overall P is R's HTZ joint test (job last-routes, 6 Dec 2026, two science checks); each ratio keeps its Holm P */
      const adj = holm(rows.map(x => x.p));
      rows.forEach((x, i) => near(x.pHolm, adj[i], 1e-12, 'holm'));
      near(r.test.p, c.htz.p, TOL, 'main p is the HTZ p'); assert.equal(r.test.method, 'cr2_htz_joint'); near(r.test.value, c.htz.F, TOL, 'main F');
      assert.equal(r.joint.information, false);
      assert.equal(r.resultClass, r.test.p < 0.05 ? 'C0_difference' : 'C0_inconclusive');
    } else if (rows.length > 1) {
      const adj = holm(rows.map(x => x.p));
      rows.forEach((x, i) => near(x.pHolm, adj[i], 1e-12, 'holm'));
      near(r.test.p, Math.min(...adj), 1e-12, 'main p'); assert.equal(r.test.method, 'multinomial_cluster_cr2_t_holm_min');
      assert.equal(r.resultClass, r.test.p < 0.05 ? 'C0_difference' : 'C0_inconclusive');
    } else { near(r.test.p, rows[0].p, 1e-15, 'main p'); assert.equal(r.test.method, 'multinomial_cluster_cr2_t'); near(r.test.value, rows[0].t, 1e-15, 't'); }
    assert.deepEqual(r.cautions, ['carry_over_assumed_not_testable', 'ratio_population_averaged', ...(J > 2 && K < 3 ? ['main_p_depends_on_reference'] : [])]);
    assert.equal(r.counts.holdersByOrder.reduce((s, o) => s + o.holders, 0), c.G);
    assert.equal(r.warnings.includes('holder_sizes_unequal'), id === 'three-conditions-3cat-unequal');
  });

test('in turn, five holders with two conditions: numbers as R, but no P or interval (df below 3)', () => {
  const c = turn('five-holders-two-conditions'), r = C.clusteredcat(tcols(c), topts()), row = r.effect.contrasts[0];
  assert.equal(r.ok, true, r.reason);
  near(row.se, c.seCr2[0][0], TOL, 'se'); near(row.df, c.df[0][0], TOL, 'df'); assert.ok(row.df < 3);
  assert.deepEqual([row.ci, row.p, row.reason, r.test, r.testReason, r.resultClass, r.joint.ok], [null, null, 'too_few_effective_clusters', null, 'too_few_effective_clusters', 'C7', false]);
});

test('in turn, deliberate error: the plain HC0 SE on t(G - 1) is not what the result reports', () => {
  const c = turn('two-conditions-binary'), r = C.clusteredcat(tcols(c), topts()), row = r.effect.contrasts[0];
  const wrongP = dist.tTwoSided(c.coef[0][0] / c.seHc0[0][0], c.G - 1);
  assert.ok(Math.abs(row.se - c.seHc0[0][0]) > 1e-3 * row.se, 'CR2 SE differs from HC0');
  assert.ok(Math.abs(row.p - wrongP) > 1e-4, 'P differs from the t(G - 1) P');
  assert.throws(() => near(row.se, c.seHc0[0][0], TOL, 'se'));
});

test('in turn, control, reference and period order: the same model re-expressed', () => {
  const c = turn('three-conditions-3cat-unequal'), d = tcols(c), r0 = C.clusteredcat(d, topts());
  const r1 = C.clusteredcat(d, topts({ control: 'B', reference: 'k2', periods: ['p3', 'p1', 'p2'] }));
  assert.equal(r1.ok, true, r1.reason);
  near(r1.model.logLik, r0.model.logLik, 1e-10, 'logLik');
  const get = (r, a, k) => r.effect.contrasts.find(x => x.of[0] === a && x.outcome[0] === k);
  near(get(r1, 'A', 'k1').logEstimate, get(r0, 'B', 'k2').logEstimate, 1e-7, 'the same ratio, both labels swapped');
  near(get(r1, 'A', 'k1').se, get(r0, 'B', 'k2').se, 1e-6, 'same se');
  assert.equal(C.clusteredcat(d, topts({ periods: ['p1', 'p2'] })).reason, 'bad_periods');
  assert.equal(C.clusteredcat(d, topts({ control: 'Z' })).reason, 'bad_control');
});

test('in turn, refusals before the model', () => {
  const c = turn('two-conditions-3cat'), d = tcols(c), pick = keep => Object.fromEntries(Object.keys(d).map(k => [k, d[k].filter((_, i) => keep(i))]));
  const run = (x, extra) => C.clusteredcat(x, topts(extra));
  assert.equal(run({ ...d, per: undefined }).reason, 'bad_columns');
  assert.equal(run({ ...d, cat: d.cat.map((v, i) => (i === 3 ? '' : v)) }).reason, 'missing_values');
  const four = run(pick(i => ['h1', 'h2', 'h3', 'h4'].includes(d.vial[i])));
  assert.deepEqual([four.reason, four.resultClass, four.counts.holders], ['fewer_than_5_holders', 'C7', 4]);
  const mixed = run({ ...d, cond: d.cond.map((v, i) => (i === 0 ? (v === 'A' ? 'B' : 'A') : v)) });
  assert.deepEqual([mixed.reason, mixed.holders], ['holder_mixed_conditions', ['h1']]);
  assert.deepEqual(run(pick(i => !(d.vial[i] === 'h2' && d.per[i] === 'p2'))).reason, 'holder_missing_period');
  // h1 given A in both periods: every period, but not every condition
  const same = run({ ...d, cond: d.cond.map((v, i) => (d.vial[i] === 'h1' ? 'A' : v)) });
  assert.deepEqual([same.reason, same.holders], ['holder_missing_condition', ['h1']]);
  // one order only (condition aliased with period), and one order with a single holder
  const oneOrder = run(pick(i => Number(d.vial[i].slice(1)) % 2 === 1));
  assert.deepEqual([oneOrder.reason, oneOrder.counts.holdersByOrder.length], ['fewer_than_2_holders_in_an_order', 1]);
  const lone = run(pick(i => Number(d.vial[i].slice(1)) % 2 === 1 || d.vial[i] === 'h2'));
  assert.equal(lone.reason, 'fewer_than_2_holders_in_an_order');
  // separation: no unit under B in category k3
  const sep = run(pick(i => !(d.cond[i] === 'B' && d.cat[i] === 'k3')));
  assert.deepEqual([sep.ok, sep.reason], [false, 'separation']);
  // q > G - 1: 3 conditions x 4 categories on 6 holders
  const t = turn('three-conditions-binary'), e = tcols(t);
  const keep6 = i => Number(e.vial[i].slice(1)) <= 6, e6 = Object.fromEntries(Object.keys(e).map(k => [k, e[k].filter((_, i) => keep6(i))]));
  e6.cat = e6.cat.map((v, i) => 'c' + (i % 4));
  assert.deepEqual([run(e6).reason, run(e6).df], ['more_coefficients_than_clusters', [6, 5]]);
  // without a period column the between-holder route still refuses a holder in two groups
  assert.equal(C.clusteredcat(d, { group: 'cond', holder: 'vial', outcome: 'cat' }).reason, 'holder_in_two_groups');
});

test('in turn, orders that confound condition and period, one period, sesoi, mixed holder labels', () => {
  const mk = (orders, G, m = 6) => { const d = { cond: [], vial: [], cat: [], per: [] }; let s = 7;
    for (let g = 0; g < G; g++) orders[g % orders.length].forEach((cnd, t) => { for (let i = 0; i < m; i++) { s = (s * 1103515245 + 12345) % 2147483648; d.cond.push(cnd); d.vial.push('v' + g); d.per.push(t + 1); d.cat.push(s % 3 === 0 ? 'x' : 'y'); } });
    return d; };
  const al = C.clusteredcat(mk([['A', 'B', 'C'], ['A', 'C', 'B']], 8), topts());
  assert.deepEqual([al.ok, al.reason, al.resultClass, al.counts.holders], [false, 'aliased_terms', 'C7', 8]);
  const d = mk([['A', 'B'], ['B', 'A']], 8), r = C.clusteredcat(d, topts());
  assert.equal(r.ok, true, r.reason); assert.deepEqual(r.periods, ['1', '2']);
  assert.equal(C.clusteredcat({ ...d, per: d.per.map(() => 1) }, topts()).reason, 'fewer_than_2_periods');
  assert.equal(C.clusteredcat(d, topts({ sesoi: 0.5 })).reason, 'bad_sesoi');
  const wide = C.clusteredcat(d, topts({ sesoi: 1e6 })), row = wide.effect.contrasts[0];
  assert.notEqual(row.resultClass, r.effect.contrasts[0].resultClass); assert.equal(wide.resultClass, row.resultClass);
  // 3 and '3' are one holder: the result does not change
  const num = { ...d, vial: d.vial.map((v, i) => (v === 'v3' ? (i % 2 ? 3 : '3') : v)) }, rn = C.clusteredcat(num, topts());
  assert.equal(rn.model.holders, 8); near(rn.effect.contrasts[0].df, r.effect.contrasts[0].df, 1e-12, 'df');
});
