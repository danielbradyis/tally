// tally/engine/results/survival.mjs against stored reference numbers: R 4.3.3 survival 3.5.8 and survRM2 (the fly infection
// example, trial run 3: r-check/output.txt, settle/chk.out, settle/zph.out, to the printed digits), a seeded synthetic two-group
// example (make_refs_survival.py -> refs-survival.json with statsmodels; make_refs_survival.R -> refs-survival-r.json with R survfit,
// survdiff, coxph; it replaces R's aml, DATA-AUDIT.md row 1) and statsmodels 0.15.0 PHReg / survdiff with SciPy 1.18.1
// for what R did not print (profile-likelihood limits by root-finding on PHReg.loglike; Bonferroni-level limits with the other
// coefficients maximised out; the scaled cluster interval from R's robust SE and SciPy's t quantile). Data in R's order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../survival.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createSurvival as createEngine } from '../../survival/survival.mjs';

const here = p => new URL(p, import.meta.url);
const SYN = JSON.parse(readFileSync(here('./refs-survival.json'))), SYNR = JSON.parse(readFileSync(here('./refs-survival-r.json')));
const V = await load();
// the survival engine itself, for the few-cluster rule `cluster.small` (R-checked at 1e-8 in tally/engine/survival/test)
const DIST = await loadDist(), SV = createEngine({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: DIST });
const tq = (lv, df) => DIST.tInv(1 - (1 - lv) / 2, df);
// a seeded design with 2 vials per group (3 groups, 6 vials, 12 flies each): every comparison under 3 effective df
const fewDf = (() => {
  let s = 7; const u = () => (s = (s * 69069 + 1) % 4294967296) / 4294967296;
  const d = { time: [], event: [], group: [], cluster: [] };
  for (let v = 0; v < 6; v++) for (let k = 0; k < 12; k++) {
    const g = 'abc'[v >> 1]; d.time.push(Math.round(-Math.log(u()) * (g === 'a' ? 10 : g === 'b' ? 18 : 14) * 100) / 100 + 0.01);
    d.event.push(u() < 0.8 ? 1 : 0); d.group.push(g); d.cluster.push('v' + v);
  }
  return d;
})();
const near = (label, got, want, rel, abs = 0) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);

// ---- the fly infection example (trial run 3); deaths at 3 hours or earlier removed (its sealed rule, as the R check)
const FLY = '../../../docs/design/chat-trials/2026-11-17 Drosophila trial runs/ex3-infection.csv';
const fly = readFileSync(here(FLY), 'utf8').trim().split('\n').slice(1).map(l => l.split(','))
  .map(c => ({ experiment: c[1], vial: c[2], genotype: c[3], treatment: c[4], hours: +c[5], dead: +c[6] }))
  .filter(r => !(r.hours <= 3 && r.dead === 1));
const infected = fly.filter(r => r.treatment === 'P. rettgeri');
const cols = (rows, extra = {}) => ({ time: rows.map(r => r.hours), event: rows.map(r => r.dead), group: rows.map(r => r.genotype), ...extra });
const ORDER = ['w1118', 'Rel[E20]'];
const twoData = { time: SYN.data.time, event: SYN.data.event, group: SYN.data.group.map(String) };

test('synthetic two groups: medians with log(-log) limits, S(20), log-rank, Cox hazard ratio with profile interval', () => {
  const r = V.kaplanmeier(twoData, { at: 20 }), e = SYNR.survfit; // R survfit(conf.type = "log-log")
  assert.equal(r.ok, true); assert.equal(r.analysis, 'kaplanmeier');
  const [m, n] = r.groups;
  assert.equal(m.median, e.median[0]); assert.equal(m.medianCi[0], e.medianLo['group=0']); assert.equal(m.medianCi[1], null); assert.equal(e.medianHi['group=0'], null);
  assert.equal(n.median, e.median[1]); assert.deepEqual(n.medianCi, [e.medianLo['group=1'], e.medianHi['group=1']]);
  near('S(20) group 0', m.at.survival, e.S20[0], 1e-12); near('S(20) group 1', n.at.survival, e.S20[1], 1e-12);
  const lr = SYNR.survdiff; // R survdiff
  near('log-rank', r.test.value, lr.chisq, 1e-9); near('p', r.test.p, lr.p, 1e-8); assert.equal(r.test.shown, '0.081'); assert.equal(r.test.df, 1);
  const cx = SYNR.coxph, sm = SYN.statsmodels; // R coxph, Efron; statsmodels PHReg profile limits
  near('HR', r.effect.estimate, cx.HR, 1e-9); assert.equal(r.effect.method, 'cox_efron_profile');
  near('profile lower (statsmodels)', r.effect.ci[0], sm.profileLo, 1e-7); near('profile upper', r.effect.ci[1], sm.profileHi, 1e-7);
  assert.deepEqual(r.effect.of, [1, 0]); assert.equal(r.resultClass, 'C0_inconclusive');
  assert.equal(V.kaplanmeier(twoData, { sesoi: 1.5 }).resultClass, 'C4');
  // deliberate errors: the Wald interval (R confint) and Breslow ties (statsmodels) are not what is reported
  assert.ok(Math.abs(r.effect.ci[0] - cx.HRlo) > 0.02); assert.ok(Math.abs(r.effect.estimate - sm.breslowHR) > 0.02);
  assert.equal(r.checks[0].id, 'proportional_hazards'); assert.equal(r.checks[0].switchesTest, false);
});

test('fly example 3, R survfit(conf.type = "log-log"): n, deaths, medians with limits, S(120), four groups', () => {
  const order = ['w1118 / sham', 'Rel[E20] / sham', 'w1118 / P. rettgeri', 'Rel[E20] / P. rettgeri'];
  const r = V.kaplanmeier({ time: fly.map(q => q.hours), event: fly.map(q => q.dead), group: fly.map(q => q.genotype + ' / ' + q.treatment) }, { order, at: 120 });
  const want = { // output.txt, "Example 3": n, events, median, limits, S(120)
    'Rel[E20] / P. rettgeri': [79, 75, 48, 48, 60, 0.02649278], 'Rel[E20] / sham': [79, 3, null, null, null, 0.95975783],
    'w1118 / P. rettgeri': [79, 55, 84, 72, 108, 0.28123396], 'w1118 / sham': [77, 8, null, null, null, 0.89365564] };
  for (const g of r.groups) {
    const [n, d, med, lo, hi, s120] = want[g.name];
    assert.equal(g.n, n); assert.equal(g.events, d); assert.equal(g.median, med); assert.deepEqual(g.medianCi, [lo, hi]);
    assert.equal(g.medianReached, med !== null); near('S(120) ' + g.name, g.at.survival, s120, 0, 5e-9);
  }
  near('log-rank, 3 df (statsmodels survdiff)', r.test.value, 269.57207210705167, 1e-9); assert.equal(r.test.df, 3);
  // three hazard ratios against w1118 / sham, Bonferroni profile limits at 1 - 0.05/3 (statsmodels, others maximised out)
  assert.equal(r.effect.adjusted, 'bonferroni'); near('level', r.effect.level, 1 - 0.05 / 3, 1e-15);
  [[0.3686786704, 0.05361043822, 1.661661281], [10.88062834, 4.769509695, 30.51226454], [35.16752324, 15.30163729, 99.34237738]]
    .forEach(([hr, lo, hi], i) => { const e = r.effect.each[i]; near('HR ' + i, e.estimate, hr, 1e-8); near('lower ' + i, e.ci[0], lo, 2e-6); near('upper ' + i, e.ci[1], hi, 2e-6); });
  assert.deepEqual(r.effect.each.map(e => e.resultClass), ['C0_inconclusive', 'C0_difference', 'C0_difference']);
});

test('fly example 3, infected flies: log-rank (R survdiff), hazard ratio (statsmodels), RMST at 120 h (R survRM2)', () => {
  const r = V.kaplanmeier(cols(infected), { order: ORDER, horizon: 120 });
  near('log-rank', r.test.value, 42.22801, 5e-7); assert.equal(r.test.shown, '8.1e-11'); // output.txt: Chisq 42.2, p 8e-11
  assert.deepEqual(r.test.observed, [55, 75]); near('expected w1118', r.test.expected[0], 86.3, 0, 0.05);
  near('HR', r.effect.estimate, 3.283463775, 1e-8); near('lower', r.effect.ci[0], 2.274296772, 1e-7); near('upper', r.effect.ci[1], 4.773521892, 1e-7);
  const s = r.sensitivity; assert.equal(s.id, 'rmst_difference'); assert.equal(s.result.horizon, 120); assert.equal(s.result.horizonFrom, 'fixed');
  // survRM2 (output.txt): arm 1 (Rel) 54.901 (SE 2.871), arm 0 (w1118) 87.053 (SE 3.704); difference -32.152 (-41.339 to -22.966)
  near('RMST w1118', s.result.groups[0].estimate, 87.053, 0, 5e-4); near('SE w1118', s.result.groups[0].se, 3.704, 0, 5e-4);
  near('RMST Rel', s.result.groups[1].estimate, 54.901, 0, 5e-4); near('SE Rel', s.result.groups[1].se, 2.871, 0, 5e-4);
  const d = s.result.differences[0]; near('difference', d.estimate, -32.152, 0, 5e-4); near('lower', d.ci[0], -41.339, 0, 5e-4); near('upper', d.ci[1], -22.966, 0, 5e-4);
  assert.equal(s.sameClass, true); assert.equal(s.compares, 'direction_only');
  // the default horizon is the smallest of the groups' last follow-up times (all followed to 120 h here)
  assert.equal(V.kaplanmeier(cols(infected), { order: ORDER }).sensitivity.result.horizonFrom, 'smallest_last_follow_up');
});

test('fly example 3, stratified by experiment: stratified log-rank and Cox (R), profile interval (statsmodels), PH score test (R cox.zph)', () => {
  const r = V.stratlogrank(cols(infected, { strata: infected.map(q => q.experiment) }), { order: ORDER });
  assert.equal(r.analysis, 'stratlogrank'); assert.equal(r.test.method, 'stratified_log_rank'); assert.equal(r.counts.strata, 2);
  near('stratified log-rank', r.test.value, 41.35325, 5e-7); // output.txt
  near('HR (coxph 1.167961)', Math.log(r.effect.estimate), 1.167961, 5e-7); near('model SE', r.cox.se[0], 0.1891338, 5e-7); // chk.out
  near('profile lower', r.effect.ci[0], 2.225999957, 1e-7); near('profile upper', r.effect.ci[1], 4.67917495, 1e-7);
  near('LR test', r.cox.lr.statistic, 38.98, 0, 0.005); // output.txt: Likelihood ratio test= 38.98
  const ph = r.checks.find(c => c.id === 'proportional_hazards');
  near('PH chisq', ph.value, 0.3377014, 5e-7); near('PH p', ph.p, 0.561159, 5e-6); assert.equal(ph.outcome, 'no_departure'); // zph.out
  // sensitivity: per-stratum RMST differences weighted by stratum size, equal to combining the per-stratum analyses by hand
  const s = r.sensitivity, tau = s.result.horizon; assert.equal(s.result.weights, 'stratum_size');
  let est = 0, v = 0;
  for (const ex of ['1', '2']) {
    const rows = infected.filter(q => q.experiment === ex), w = rows.length / infected.length;
    const d = V.kaplanmeier(cols(rows), { order: ORDER, horizon: tau }).sensitivity.result.differences[0];
    est += w * d.estimate; v += w * w * d.se * d.se;
  }
  near('stratified RMST difference', s.result.differences[0].estimate, est, 1e-12); near('SE', s.result.differences[0].se, Math.sqrt(v), 1e-12);
});

// Few-cluster rule changed 19 November (QUESTIONS.md, "Cox few clusters: score-space CR2"): the SE x sqrt(G/(G-1)), t on
// G-1 rule (expected here before: SE 0.1493866333, limits 2.258538096 to 4.577734641, P 0.0001055131383, t on 7 df) was
// anti-conservative with few vials; the result now reports the engine's cluster.small. The old numbers stay checked as
// information in cox.cluster.scaled.
test('fly example 3 with vial as cluster: cluster.small (CR2-type SE, Bell-McCaffrey df) from the engine; scaled as information', () => {
  const d = cols(infected, { strata: infected.map(q => q.experiment), cluster: infected.map(q => q.vial) });
  const r = V.stratlogrank(d, { order: ORDER });
  const e = SV.cox({ time: d.time, event: d.event, x: { rel: d.group.map(g => (g === 'Rel[E20]' ? 1 : 0)) }, strata: d.strata, cluster: d.cluster }, { ties: 'efron' });
  const sm = e.cluster.small;
  assert.equal(r.counts.clusters, 8); assert.equal(r.effect.method, 'cox_efron_cluster_cr2_t'); assert.equal(r.cox.inference, 'cluster-small');
  near('robust SE (chk.out)', r.cox.cluster.se[0], 0.1397384, 5e-7);
  near('scaled SE (information)', r.cox.cluster.scaled.se[0], 0.1493866333, 6e-7); assert.equal(r.cox.cluster.scaled.information, true);
  near('estimate', Math.log(r.effect.estimate), e.coefficients[0], 1e-10);
  near('CR2 SE', r.effect.se, sm.se[0], 1e-12); near('BM df', r.effect.df, sm.df[0], 1e-12); near('design df', r.effect.designDf, sm.designDf[0], 1e-12);
  near('lower', r.effect.ci[0], sm.lower[0], 1e-10); near('upper', r.effect.ci[1], sm.upper[0], 1e-10);
  near('P', r.test.p, sm.p[0], 1e-12); assert.equal(r.test.method, 'cox_cluster_cr2_t'); near('test df', r.test.df, sm.df[0], 1e-12);
  assert.ok(r.effect.df < 8); assert.deepEqual(r.effect.warnings, ['few_effective_clusters']); assert.deepEqual(r.test.warnings, ['few_effective_clusters']);
  assert.equal(r.resultClass, 'C0_difference');
  // stratified by experiment: the rule carries the risk-set centring term (R-checked in survival/test/stratcr2-r.*)
  assert.equal(sm.centring, true); assert.equal(r.cautions, undefined);
  near('CR2 SE with the term', r.effect.se, 0.17697, 5e-5); near('df', r.effect.df, 5.189, 1e-3); near('P', r.test.p, 0.00103985, 1e-5);
  near('lower', r.effect.ci[0], 2.0503, 5e-5); near('upper', r.effect.ci[1], 5.0427, 5e-5);
  // deliberate error: the values without the term (SE 0.14987, P 0.00014, 2.2474 to 4.6004) are not what is reported
  const old = SV.cox({ time: d.time, event: d.event, x: { rel: d.group.map(g => (g === 'Rel[E20]' ? 1 : 0)) }, strata: d.strata, cluster: d.cluster }, { ties: 'efron', centring: 'never' }).cluster.small;
  near('old SE', old.se[0], 0.14987, 5e-5); assert.ok(r.effect.se > old.se[0] * 1.15 && r.test.p > 5 * old.p[0] && r.effect.ci[0] < old.lower[0] && r.effect.ci[1] > old.upper[0]);
  assert.equal(r.logrank.information, true); near('log-rank as information', r.logrank.value, 41.35325, 5e-7);
  assert.equal(r.sensitivity.assumesIndependence, true);
});

test('cluster.small under 3 effective df (2 vials per group, 3 groups): estimates kept, no interval, P or main test, named reason', () => {
  const r = V.kaplanmeier(fewDf, { order: ['a', 'b', 'c'] });
  const e = SV.cox({ time: fewDf.time, event: fewDf.event, x: { b: fewDf.group.map(g => +(g === 'b')), c: fewDf.group.map(g => +(g === 'c')) }, cluster: fewDf.cluster }, { ties: 'efron' });
  assert.equal(r.ok, true); assert.equal(r.test, null); assert.equal(r.testReason, 'too_few_effective_clusters'); assert.equal(r.resultClass, 'C7');
  r.effect.each.forEach((q, i) => {
    near('estimate ' + i, Math.log(q.estimate), e.coefficients[i], 1e-10); assert.ok(Math.min(q.df, q.designDf) < 3);
    near('df ' + i, q.df, e.cluster.small.df[i], 1e-12); near('SE ' + i, q.se, e.cluster.small.se[i], 1e-12);
    assert.equal(q.ci, null); assert.equal(q.p, null); assert.equal(q.reason, 'too_few_effective_clusters'); assert.equal(q.resultClass, 'C7');
  });
  assert.equal(r.logrank.information, true);
  // stratlogrank, the same design in two strata (vials keyed across strata): withheld as well
  const st = V.stratlogrank({ ...fewDf, strata: fewDf.time.map((_, i) => String(i % 2)) }, { order: ['a', 'b', 'c'] });
  assert.equal(st.test, null); assert.equal(st.testReason, 'too_few_effective_clusters'); st.effect.each.forEach(q => { assert.equal(q.p, null); assert.equal(q.ci, null); });
  // partial: group c given 5 vials, a and b keep 2: a-b withheld, a-c computed, the main test still withheld
  // (8 vials of 3 flies beside 4 of 12 would be refused as very unequal: sizeRatio 0.63)
  const mix = { ...fewDf, cluster: fewDf.cluster.map((c, i) => (fewDf.group[i] === 'c' ? 'c' + (i % 5) : c)) };
  const pm = V.kaplanmeier(mix, { order: ['a', 'b', 'c'] });
  assert.equal(pm.effect.each[0].p, null); assert.ok(Number.isFinite(pm.effect.each[1].p)); assert.equal(pm.test, null); assert.equal(pm.resultClass, 'C7');
});

test('very unequal vials (6 of 6 flies and 2 of 25 per group): estimate kept, no interval, P or main test, named reason; 2 of 12 answered', () => {
  const make = (big) => { let s = 11; const u = () => (s = (s * 69069 + 1) % 4294967296) / 4294967296, d = { time: [], event: [], group: [], cluster: [] };
    for (let v = 0; v < 16; v++) { const m = v % 8 < 2 ? big : 6; for (let i = 0; i < m; i++) { d.time.push(Math.ceil(-Math.log(1 - u()) * 2000) / 100); d.event.push(+(u() < 0.8)); d.cluster.push('v' + v); d.group.push(v >= 8 ? 'b' : 'a'); } }
    return d; };
  const r = V.kaplanmeier(make(25), { order: ['a', 'b'] });
  assert.equal(r.ok, true); assert.equal(r.test, null); assert.equal(r.testReason, 'cluster_sizes_very_unequal'); assert.equal(r.resultClass, 'C7');
  assert.equal(r.effect.ci, null); assert.equal(r.effect.p, null); assert.equal(r.effect.reason, 'cluster_sizes_very_unequal'); assert.ok(Number.isFinite(r.effect.estimate) && Number.isFinite(r.effect.se));
  assert.equal(r.logrank.information, true);
  const ok = V.kaplanmeier(make(12), { order: ['a', 'b'] });
  assert.ok(Number.isFinite(ok.test.p)); assert.ok(ok.effect.ci); assert.equal(ok.testReason, undefined);
  // 3 groups: the family is refused with the same reason, every comparison without P
  const three = make(25); three.group = three.cluster.map(c => 'abc'[Number(c.slice(1)) % 3]);
  const t3 = V.kaplanmeier(three, { order: ['a', 'b', 'c'] });
  assert.equal(t3.test, null); assert.equal(t3.testReason, 'cluster_sizes_very_unequal'); t3.effect.each.forEach(e => { assert.equal(e.p, null); assert.equal(e.ci, null); });
});

test('fewer than 5 clusters: curves and medians kept, the test and the interval refused, the point estimate kept', () => {
  const r = V.kaplanmeier(cols(infected, { cluster: infected.map(q => q.experiment) }), { order: ORDER });
  assert.equal(r.ok, true); assert.equal(r.test, null); assert.equal(r.resultClass, 'C7'); assert.equal(r.effect.ci, null);
  assert.equal(r.effect.reason, 'fewer_than_5_clusters'); near('HR point', r.effect.estimate, 3.283463775, 1e-8);
  assert.equal(r.groups[0].median, 84); assert.equal(r.sensitivity.id, null);
  const vials = [...new Set(infected.map(q => q.vial))], v4 = infected.map(q => String(vials.indexOf(q.vial) % 4)); // 4 clusters
  assert.equal(V.kaplanmeier(cols(infected, { cluster: v4 }), { order: ORDER }).test, null);
});

test('refusals are codes; bad input fails safely', () => {
  const one = { time: [1, 2, 3], event: [1, 1, 0], group: ['a', 'a', 'a'] };
  assert.equal(V.kaplanmeier(one).reason, 'wrong_number_of_groups');
  assert.equal(V.stratlogrank(twoData).reason, 'no_strata');
  assert.equal(V.kaplanmeier({ ...twoData, event: twoData.event.map(e => e * 2) }).reason, 'event_not_0_or_1');
  assert.equal(V.kaplanmeier({ ...twoData, time: twoData.time.slice(1) }).reason, 'columns_differ_in_length');
  assert.equal(V.kaplanmeier({ ...twoData, time: twoData.time.map((t, i) => (i ? t : NaN)) }).reason, 'values_not_numbers');
  assert.equal(V.kaplanmeier({ ...twoData, time: twoData.time.map((t, i) => (i ? t : -1)) }).reason, 'values_not_numbers');
  assert.equal(V.kaplanmeier(twoData, { order: ['0', '2'] }).reason, 'order_not_the_groups');
  assert.equal(V.kaplanmeier({ ...twoData, event: twoData.event.map(() => 0) }).reason, 'no_events');
  assert.equal(V.kaplanmeier(null).reason, 'values_not_numbers');
  assert.equal(V.kaplanmeier({ ...twoData, group: twoData.group.map((g, i) => (i ? g : '')) }).reason, 'missing_label');
  // a group with no deaths: the Cox likelihood has no finite maximum; the code is passed on, no interval invented
  const r = V.kaplanmeier({ time: [1, 2, 3, 4, 5, 6], event: [1, 1, 1, 0, 0, 0], group: ['a', 'a', 'a', 'b', 'b', 'b'] });
  assert.equal(r.ok, true); assert.ok(r.effect.reason || r.effect.open.some(Boolean));
});

test('review fixes: no main P when the clustered fit fails; no extrapolated horizon; a group missing from a stratum; 3 groups with clusters', () => {
  // 10 clusters, group b has no deaths: the Cox fit fails, so the log-rank (independent individuals) is never the main test;
  // since the Cox ladder (QUESTIONS.md 19 November) the main test is the robust score statistic at 0 with a cluster permutation P
  // (R values: survival-ladder.test.mjs, survival-perm.test.mjs)
  const n = 40, time = Array.from({ length: n }, (_, i) => 1 + (i % 10)), group = time.map((_, i) => (i < 20 ? 'a' : 'b'));
  const event = group.map((g, i) => (g === 'a' && i % 3 ? 1 : 0)), cluster = time.map((_, i) => 'v' + (i % 10));
  const f = V.kaplanmeier({ time, event, group, cluster });
  assert.equal(f.test.method, 'cox_robust_score_permutation'); assert.notEqual(f.test.method, 'log_rank'); // its P: survival-perm.test.mjs
  assert.equal(f.logrank.information, true); assert.equal(f.resultClass, 'C7'); assert.equal(f.effect.ci, null);
  // a fixed horizon past the last follow-up is refused, not extrapolated
  const h = V.kaplanmeier(cols(infected), { order: ORDER, horizon: 500 });
  assert.equal(h.sensitivity.id, null); assert.equal(h.sensitivity.reason, 'horizon_beyond_follow_up');
  // a group absent from one stratum
  const st = infected.map(q => q.experiment), keep = infected.filter((q, i) => !(st[i] === '2' && q.genotype === 'w1118'));
  const m = V.stratlogrank(cols(keep, { strata: keep.map(q => q.experiment) }), { order: ORDER });
  assert.equal(m.sensitivity.reason, 'a_group_missing_in_a_stratum');
  // three groups with vial clusters: Bonferroni t intervals at 1 - 0.05/2, the main P the smallest P times 2
  const three = fly.filter(q => !(q.genotype === 'Rel[E20]' && q.treatment === 'sham'));
  const g3 = three.map(q => q.genotype + ' / ' + q.treatment), order3 = ['w1118 / sham', 'w1118 / P. rettgeri', 'Rel[E20] / P. rettgeri'];
  const r = V.kaplanmeier({ time: three.map(q => q.hours), event: three.map(q => q.dead), group: g3, cluster: three.map(q => q.vial) }, { order: order3 });
  // (method was cox_cluster_scaled_t_bonferroni_min before 19 November; now cluster.small, each interval on its own BM df)
  assert.equal(r.test.method, 'cox_cluster_cr2_t_bonferroni_min'); near('level', r.effect.level, 0.975, 1e-15);
  near('main P', r.test.p, Math.min(1, 2 * Math.min(...r.effect.each.map(e => e.p))), 1e-12);
  const e3 = SV.cox({ time: three.map(q => q.hours), event: three.map(q => q.dead), x: order3.slice(1).map(o => g3.map(v => +(v === o))), cluster: three.map(q => q.vial) }, { ties: 'efron' }).cluster.small;
  r.effect.each.forEach((e, i) => {
    near('SE ' + i, e.se, e3.se[i], 1e-12); near('df ' + i, e.df, e3.df[i], 1e-12); near('P ' + i, e.p, e3.p[i], 1e-12);
    const b = Math.log(e.estimate); near('lower at 0.975', e.ci[0], Math.exp(b - tq(0.975, e3.df[i]) * e3.se[i]), 1e-10); near('upper at 0.975', e.ci[1], Math.exp(b + tq(0.975, e3.df[i]) * e3.se[i]), 1e-10);
  });
  near('RMST level follows the effect', r.sensitivity.result.differences[0].level, 0.975, 1e-15);
});

// ---- coxinteraction (fly row 11): R coxph(Surv(hours, dead) ~ mut * infected + strata(experiment), ties = "efron", cluster = vial),
// output.txt "Example 3"; profile limits and LR tests from statsmodels 0.15.0 PHReg (strata, Efron; other coefficients maximised out)
const ixData = (extra = {}) => ({ time: fly.map(q => q.hours), event: fly.map(q => q.dead), treatment: fly.map(q => q.treatment), within: fly.map(q => q.genotype),
  strata: fly.map(q => q.experiment), ...extra });
const IXO = { treatmentLevels: ['sham', 'P. rettgeri'], withinLevels: ['w1118', 'Rel[E20]'] };

test('coxinteraction, fly example 3: coefficients and model SEs (R coxph), profile interval and LR test of the interaction (statsmodels)', () => {
  const r = V.coxinteraction(ixData(), IXO);
  assert.equal(r.ok, true); assert.deepEqual(r.counts.cells, [77, 79, 79, 79]); assert.deepEqual(r.counts.events, [8, 55, 3, 75]);
  [[-1.0074, 0.6771], [2.3986, 0.3805], [2.1623, 0.7026]].forEach(([b, se], a) => { near('coef ' + a, r.cox.coefficients[a], b, 0, 5e-5); near('model SE ' + a, r.cox.se[a], se, 0, 5e-5); });
  near('LR all (R 250.7)', r.cox.lr.statistic, 250.6905249, 1e-8);
  near('ratio of HRs (R 8.6911)', r.effect.estimate, 8.6911, 0, 5e-5); assert.equal(r.effect.method, 'cox_efron_profile');
  near('lower', r.effect.ci[0], 2.378862267, 2e-6); near('upper', r.effect.ci[1], 41.2202585, 2e-6);
  near('LR', r.test.value, 10.93896732, 1e-6); near('p', r.test.p, 0.0009416263794, 1e-5); assert.equal(r.test.shown, '0.00094');
  const [w, m] = r.follow.effects; // infection within each genotype
  near('infection in w1118 (R 11.0079)', w.estimate, 11.0079, 0, 5e-4); near('lower', w.ci[0], 5.536906654, 2e-6); near('upper', w.ci[1], 25.10295246, 2e-6);
  near('infection in Rel (statsmodels)', m.estimate, Math.exp(4.560917249), 1e-7); near('lower', m.ci[0], 35.01293716, 2e-6); near('upper', m.ci[1], 394.6407179, 2e-6);
  near('raw p in Rel (LR 188.54)', m.p, 6.612899398e-43, 1e-4); near('raw p in w1118 (LR 63.61)', w.p, 1.517447046e-15, 1e-4);
  near('Holm, smaller p', m.pHolm, 2 * m.p, 1e-12); near('Holm, larger p', w.pHolm, Math.max(2 * m.p, w.p), 1e-12);
  assert.equal(r.resultClass, 'C0_difference'); assert.equal(r.checks[0].id, 'proportional_hazards');
});

// Changed 19 November (QUESTIONS.md, "Cox few clusters: score-space CR2"): before, SE x sqrt(16/15), t on 15 df (limits
// 0.9498040999 to 79.5273518, P 0.05489414883); now the engine's cluster.small on both parametrisations.
test('coxinteraction with vial clusters: cluster.small from the engine (R robust SE 1.005655 kept as information)', () => {
  const r = V.coxinteraction(ixData({ cluster: fly.map(q => q.vial) }), IXO);
  near('robust SE (R 1.005655)', r.cox.cluster.se[2], 1.005655, 6e-7); near('scaled SE (information)', r.cox.cluster.scaled.se[2], 1.005655 * Math.sqrt(16 / 15), 6e-7);
  const t = fly.map(q => +(q.treatment === 'P. rettgeri')), w = fly.map(q => +(q.genotype === 'Rel[E20]')), base = { time: fly.map(q => q.hours), event: fly.map(q => q.dead), strata: fly.map(q => q.experiment), cluster: fly.map(q => q.vial) };
  const m1 = SV.cox({ ...base, x: { within: w, treatment: t, interaction: w.map((v, i) => v * t[i]) } }, { ties: 'efron' }).cluster.small;
  const m2 = SV.cox({ ...base, x: { within: w, treatmentIn1: t.map((v, i) => v * (1 - w[i])), treatmentIn2: t.map((v, i) => v * w[i]) } }, { ties: 'efron' }).cluster.small;
  assert.equal(r.effect.method, 'cox_efron_cluster_cr2_t'); assert.equal(r.test.method, 'cox_cluster_cr2_t');
  near('SE', r.effect.se, m1.se[2], 1e-12); near('df', r.effect.df, m1.df[2], 1e-12); near('test df', r.test.df, m1.df[2], 1e-12);
  near('lower', r.effect.ci[0], m1.lower[2], 1e-10); near('upper', r.effect.ci[1], m1.upper[2], 1e-10); near('p', r.test.p, m1.p[2], 1e-12);
  assert.deepEqual(r.test.warnings, ['few_effective_clusters']); assert.equal(r.cox.inference, 'cluster-small');
  assert.equal(r.resultClass, 'C0_inconclusive');
  r.follow.effects.forEach((q, j) => { near('simple lower ' + j, q.ci[0], m2.lower[j + 1], 1e-10); near('simple upper ' + j, q.ci[1], m2.upper[j + 1], 1e-10); near('simple p ' + j, q.p, m2.p[j + 1], 1e-12); });
  // under 3 effective df (2 vials per cell): the interaction gets no interval, P or test
  const v2 = fly.map(q => q.genotype + q.treatment + (Number(String(q.vial).replace(/\D/g, '')) % 2));
  const few = V.coxinteraction(ixData({ cluster: v2 }), IXO);
  assert.ok(few.effect.df < 3); near('point kept', few.effect.estimate, 8.6911, 0, 5e-5);
  assert.equal(few.test, null); assert.equal(few.effect.ci, null); assert.equal(few.effect.p, null); assert.equal(few.effect.reason, 'too_few_effective_clusters'); assert.equal(few.resultClass, 'C7');
  few.follow.effects.forEach(q => { assert.equal(q.p, null); assert.equal(q.resultClass, 'C7'); assert.equal(q.pHolm, undefined); });
  // one simple effect withheld (Rel[E20]: 2 vials per arm), the other (w1118: the 4 real vials per arm): its P gets 2p, not shown alone
  const vm = fly.map(q => (q.genotype === 'w1118' ? q.vial : q.genotype + q.treatment + (Number(String(q.vial).replace(/\D/g, '')) % 2)));
  const mx = V.coxinteraction(ixData({ cluster: vm }), IXO), [sw, sr] = mx.follow.effects;
  assert.equal(sr.p, null); assert.equal(sr.reason, 'too_few_effective_clusters'); assert.equal(sr.resultClass, 'C7');
  assert.ok(Number.isFinite(sw.p)); near('2p', sw.pHolm, Math.min(1, 2 * sw.p), 1e-15); assert.equal(sw.holmPartner, 'withheld'); assert.notEqual(sw.resultClass, undefined);
  // fewer than 5 clusters: estimates only
  const f = V.coxinteraction(ixData({ cluster: fly.map(q => q.experiment) }), IXO);
  assert.equal(f.test, null); assert.equal(f.effect.ci, null); assert.equal(f.resultClass, 'C7'); near('point', f.effect.estimate, 8.6911, 0, 5e-5);
  assert.equal(V.coxinteraction({ ...ixData(), within: fly.map(() => 'one') }, {}).reason, 'wrong_number_of_levels');
});

test('coxinteraction: reversing one factor gives the reciprocal (both: the same ratio); empty cell, bad levels and a cell with no deaths are codes', () => {
  const a = V.coxinteraction(ixData(), IXO), b = V.coxinteraction(ixData(), { ...IXO, withinLevels: ['Rel[E20]', 'w1118'] });
  near('reciprocal', b.effect.estimate, 1 / a.effect.estimate, 1e-9); near('reciprocal limits', b.effect.ci[0], 1 / a.effect.ci[1], 1e-6);
  const keep = fly.filter(q => !(q.genotype === 'Rel[E20]' && q.treatment === 'sham'));
  const sub = { time: keep.map(q => q.hours), event: keep.map(q => q.dead), treatment: keep.map(q => q.treatment), within: keep.map(q => q.genotype) };
  assert.equal(V.coxinteraction(sub, {}).reason, 'empty_cell'); // one background has one treatment only: 3 cells
  assert.equal(V.coxinteraction(ixData(), { treatmentLevels: 'sham' }).reason, 'wrong_number_of_levels');
  const t = [1, 2, 3, 4, 5, 6, 7, 8], d = { time: t, event: [1, 1, 1, 0, 0, 0, 1, 1], treatment: ['x', 'x', 'y', 'y', 'x', 'x', 'y', 'y'], within: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'] };
  const r = V.coxinteraction(d, {}); // cell (b, x) has no deaths: no finite maximum
  assert.equal(r.resultClass, 'C7'); assert.equal(r.effect.ci, null); assert.equal(r.test === null || r.effect.reason !== undefined || r.effect.open.some(Boolean), true);
});

// ---- 3+ groups with clusters: simultaneous intervals from the engine's clusterMaxT (QUESTIONS.md 19 November, "clustered Cox
// results: max-t"). Before, every 3+ group clustered result was Bonferroni on each comparison's own df at 1 - alpha/(k-1);
// now, when the smallest per-contrast or design df is 8 or more, max-t (single-step, Hothorn, Bretz and Westfall 2008) on that
// df, so the intervals are narrower and the adjusted P smaller; below 8 df Bonferroni stays (same numbers as before).
// R references: tally/engine/survival/test/maxt-r.json (R 4.3.3, survival 3.5.8, mvtnorm 1.2.4; maxt-r.R), 1e-4 on the
// critical value and adjusted P (integration error), the limits at 1e-4 x SE relative.
const MAXT_R = JSON.parse(readFileSync(here('../../survival/test/maxt-r.json'), 'utf8'));
const fromR = (c) => {
  const xs = Object.values(c.data.x), group = c.data.time.map((_, i) => { const j = xs.findIndex(x => x[i] === 1); return j < 0 ? 'L0' : 'L' + (j + 1); });
  return { time: c.data.time, event: c.data.event, group, cluster: c.data.cluster.map(String), order: ['L0', ...xs.map((_, j) => 'L' + (j + 1))] };
};
const checkFamily = (label, rows, R, mx) => {
  rows.forEach((e, a) => {
    assert.deepEqual(e.of, R.levels[a], label + ' levels');
    near(label + ' estimate ' + a, Math.log(e.estimate), R.estimate[a], 1e-7, 1e-9);
    near(label + ' df ' + a, e.df, R.df[a], 1e-7);
    if (mx) {
      const tol = Math.max(1e-4, 2 * e.criticalError);
      near(label + ' critical ' + a, e.critical, R.critical, 0, tol);
      near(label + ' p adjusted ' + a, e.pAdjusted, R.pAdjusted[a], 0, 1e-4);
      near(label + ' lower ' + a, e.ci[0], R.lower[a], tol * Math.max(...R.se));
      near(label + ' upper ' + a, e.ci[1], R.upper[a], tol * Math.max(...R.se));
    } else {
      const mm = rows.length, b = Math.log(e.estimate), c = DIST.tInv(1 - 0.05 / (2 * mm), R.df[a]);
      near(label + ' bonferroni p ' + a, e.pAdjusted, Math.min(1, mm * DIST.tTwoSided(R.t[a], R.df[a])), 1e-7);
      near(label + ' bonferroni lower ' + a, e.ci[0], Math.exp(b - c * R.se[a]), 1e-7); near(label + ' bonferroni upper ' + a, e.ci[1], Math.exp(b + c * R.se[a]), 1e-7);
    }
    // unadjusted interval at the stated level on the contrast's own df, kept beside the simultaneous one
    const b = Math.log(e.estimate), q = tq(0.95, R.df[a]);
    near(label + ' unadjusted lower ' + a, e.ciUnadjusted[0], Math.exp(b - q * R.se[a]), 1e-7); near(label + ' unadjusted upper ' + a, e.ciUnadjusted[1], Math.exp(b + q * R.se[a]), 1e-7);
  });
};

test('3 groups on 30 vials (8+ df): max-t simultaneous intervals and adjusted P, each against the reference and all pairs, against R', () => {
  const c = MAXT_R.k3big, d = fromR(c);
  const t0 = Date.now(), r = V.kaplanmeier(d, { order: d.order }), ms = Date.now() - t0;
  console.log(`# kaplanmeier, 3 groups, 30 vials (both families): ${ms} ms`);
  assert.equal(r.effect.adjusted, 'max_t'); assert.equal(r.effect.family, 'each_against_reference'); near('level', r.effect.level, 0.95, 0);
  near('joint df', r.effect.jointDf, c.control.joint, 1e-7);
  checkFamily('control', r.effect.each, c.control, true);
  r.effect.each.forEach(e => { assert.equal(e.adjusted, 'max_t'); assert.equal(e.level, 0.95); assert.equal(e.warnings, undefined); });
  assert.equal(r.test.method, 'cox_cluster_cr2_maxt_min'); near('main P', r.test.p, Math.min(...c.control.pAdjusted), 0, 1e-4);
  assert.equal(r.effect.pairs.adjusted, 'max_t'); assert.equal(r.effect.pairs.information, true); checkFamily('pairs', r.effect.pairs.each, c.pairs, true);
  r.effect.pairs.each.forEach(e => assert.ok(typeof e.resultClass === 'string'));
  // the RMST sensitivity keeps the Bonferroni level
  near('RMST level', r.sensitivity.result.differences[0].level, 0.975, 1e-15);
});

test('3 and 4 groups on 12 vials (under 8 df): Bonferroni on each own df, as before; unadjusted intervals and pairs beside them', () => {
  for (const key of ['k3', 'k4']) {
    const c = MAXT_R[key], d = fromR(c), r = V.kaplanmeier(d, { order: d.order });
    assert.equal(r.effect.adjusted, 'bonferroni'); near(key + ' level', r.effect.level, 1 - 0.05 / (d.order.length - 1), 1e-15);
    checkFamily(key + ' control', r.effect.each, c.control, false);
    checkFamily(key + ' pairs', r.effect.pairs.each, c.pairs, false);
    assert.equal(r.test.method, 'cox_cluster_cr2_t_bonferroni_min');
    near(key + ' main P', r.test.p, Math.min(1, (d.order.length - 1) * Math.min(...r.effect.each.map(e => e.p))), 1e-12);
    assert.ok(r.effect.warnings.includes('few_effective_clusters'));
    if (Math.min(...c.pairs.df, ...c.pairs.designDf) < 4) assert.ok(r.effect.pairs.warnings.includes('very_few_effective_clusters'));
  }
});

test('the family refused under 3 effective df: no simultaneous intervals, its reason carried, each comparison as before', () => {
  const r = V.kaplanmeier(fewDf);
  assert.equal(r.effect.simultaneousReason, 'too_few_effective_clusters'); assert.equal(r.effect.adjusted, 'bonferroni');
  assert.equal(r.effect.pairs.each, null); assert.equal(r.effect.pairs.reason, 'too_few_effective_clusters');
  r.effect.each.forEach(e => { assert.equal(e.simultaneousReason, 'too_few_effective_clusters'); assert.equal(e.ci, null); });
});

test('an integral that does not settle (stubbed) or no max-t functions: Bonferroni per comparison, with the reason', async () => {
  const { createSurvival } = await import('../survival.mjs'), c = MAXT_R.k3big, d = fromR(c);
  const real = await (await import('../../survival/maxt.mjs')).loadMaxT();
  const bad = { ...real, maxtQuantile: () => ({ value: NaN, error: NaN, converged: false }) };
  for (const [maxt, why] of [[bad, 'integration_failed'], [null, 'maxt_not_loaded']]) {
    const r = createSurvival({ sv: SV, dist: DIST, maxt }).kaplanmeier(d, { order: d.order });
    assert.equal(r.effect.simultaneousReason, why); assert.equal(r.effect.adjusted, 'bonferroni'); near(why + ' level', r.effect.level, 0.975, 1e-15);
    assert.equal(r.test.method, 'cox_cluster_cr2_t_bonferroni_min');
    r.effect.each.forEach((e, a) => { assert.equal(e.simultaneousReason, why); const b = Math.log(e.estimate), q = tq(0.975, c.control.df[a]);
      near(why + ' lower', e.ci[0], Math.exp(b - q * c.control.se[a]), 1e-7); near(why + ' unadjusted upper', e.ciUnadjusted[1], Math.exp(b + tq(0.95, c.control.df[a]) * c.control.se[a]), 1e-7); });
  }
});

test('vialfrailty, 3 groups on 30 vials: the cluster.small sensitivity uses max-t against the reference (R)', () => {
  const c = MAXT_R.k3big, d = fromR(c);
  return import('../survival2.mjs').then(async ({ load: load2 }) => {
    const W = await load2(), r = W.vialfrailty(d, { order: d.order });
    assert.equal(r.ok, true);
    const se = r.sensitivity.result.effects;
    se.forEach(e => assert.equal(e.adjusted, 'max_t'));
    checkFamily('frailty sensitivity', se, c.control, true);
  });
});

// ---- stratified clustered Cox, 3+ groups: max-t withheld (QUESTIONS.md 19 November, "stratified clustered max-t withheld").
// With strata the max-t step's null family-wise error was 0.05 to 0.08 at nominal 0.05, so the family is Bonferroni on each
// contrast's own df whatever the df (`adjustedReason`, caution 'stratified_maxt_withheld'); unstratified keeps max-t.
test('stratified, 3 groups on 30 vials (8+ df): Bonferroni, not max-t; the same data unstratified keeps max-t', async () => {
  const c = MAXT_R.k3big, d = fromR(c), strata = d.cluster.map(v => String(Number(v) % 2)); // each vial in one stratum
  const u = V.kaplanmeier(d, { order: d.order });
  assert.equal(u.effect.adjusted, 'max_t'); assert.equal(u.effect.adjustedReason, undefined); assert.equal(u.cautions, undefined);
  assert.equal(u.test.method, 'cox_cluster_cr2_maxt_min');
  const r = V.stratlogrank({ ...d, strata }, { order: d.order });
  // the stratified fit is at 8+ df, so without the rule the engine would choose max-t
  const fit = SV.cox({ time: d.time, event: d.event, x: [1, 2].map(j => d.group.map(g => (g === 'L' + j ? 1 : 0))), strata, cluster: d.cluster }, { ties: 'efron' });
  const raw = SV.clusterMaxT(fit, { family: 'control', control: 0, intervals: false });
  assert.equal(raw.method, 'max-t'); assert.ok(raw.smallestDf >= 8);
  assert.equal(r.effect.adjusted, 'bonferroni'); assert.equal(r.effect.adjustedReason, 'stratified_maxt_withheld'); near('level', r.effect.level, 0.975, 1e-15);
  assert.deepEqual(r.cautions, [{ id: 'stratified_maxt_withheld', on: 'effect' }]);
  assert.equal(r.test.method, 'cox_cluster_cr2_t_bonferroni_min'); assert.equal(r.test.adjustedReason, 'stratified_maxt_withheld');
  r.effect.each.forEach((e, a) => {
    assert.equal(e.adjusted, 'bonferroni'); assert.equal(e.adjustedReason, 'stratified_maxt_withheld'); assert.equal(e.simultaneousReason, undefined);
    near('df ' + a, e.df, raw.rows[a].df, 1e-12);
    near('critical ' + a, e.critical, DIST.tInv(1 - 0.05 / 4, e.df), 1e-12);
    near('p adjusted ' + a, e.pAdjusted, Math.min(1, 2 * e.p), 1e-12);
    const b = Math.log(e.estimate);
    near('lower ' + a, e.ci[0], Math.exp(b - e.critical * e.se), 1e-12); near('upper ' + a, e.ci[1], Math.exp(b + e.critical * e.se), 1e-12);
  });
  near('main P', r.test.p, Math.min(...r.effect.each.map(e => e.pAdjusted)), 1e-12);
  assert.equal(r.effect.pairs.adjusted, 'bonferroni'); assert.equal(r.effect.pairs.adjustedReason, 'stratified_maxt_withheld');
  r.effect.pairs.each.forEach(e => near('pairs critical', e.critical, DIST.tInv(1 - 0.05 / 6, e.df), 1e-12));
  // vialfrailty's cluster.small sensitivity: the same rule
  const { load: load2 } = await import('../survival2.mjs'), W = await load2();
  const se = W.vialfrailty({ ...d, strata }, { order: d.order }).sensitivity, su = W.vialfrailty(d, { order: d.order }).sensitivity;
  su.result.effects.forEach(e => assert.equal(e.adjusted, 'max_t'));
  // with strata the few-cluster rule itself is withheld in vialfrailty (results-27): estimate only, both cautions
  assert.deepEqual(se.cautions, [{ id: 'stratified_maxt_withheld', on: 'sensitivity' }, { id: 'stratified_cr2_withheld', on: 'sensitivity' }]);
  se.result.effects.forEach(e => { assert.equal(e.adjusted, 'bonferroni'); assert.equal(e.adjustedReason, 'stratified_maxt_withheld'); assert.equal(e.ci, null); assert.equal(e.p, undefined); assert.equal(e.critical, undefined); assert.equal(e.reason, 'stratified_cr2_withheld'); assert.ok(e.estimate > 0); });
});
