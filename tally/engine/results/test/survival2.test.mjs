// tally/engine/results/survival2.mjs against R 4.3.3: survival 3.5.8, cmprsk 2.2.12, interval 1.1.1.0 (numbers only),
// made by make_refs_survival2.R into refs-survival2.json. Data: the fly infection example (trial run 3; deaths at 3 hours or
// earlier removed, its sealed rule) and one simulated frailty set stored in the reference file.
// competing: "escaped" is used as a constructed competing event (cause 2); alive at the end and lost on transfer are censored.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, createSurvival2 } from '../survival2.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createSurvival as createEngine } from '../../survival/survival.mjs';

const here = p => new URL(p, import.meta.url);
const REF = JSON.parse(readFileSync(here('./refs-survival2.json')));
const V = await load();
// the survival engine itself, for the few-cluster rule `cluster.small` (R-checked at 1e-8 in tally/engine/survival/test)
const DIST = await loadDist(), SV = createEngine({ la: await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist: DIST });
const robustCox = (d, cols) => SV.cox({ time: d.time, event: d.event, x: cols, cluster: d.cluster, ...(d.strata ? { strata: d.strata } : {}) }, { ties: 'efron' });
const near = (label, got, want, rel, abs = 0) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);

// vialfrailty with few holders in a group (results-27): where the frailty Wald numbers and the few-cluster rule sit
const WALD = r => r.frailtyWald || { effects: r.effect.each || [r.effect], test: r.test };
const CR2 = r => r.sensitivity.id === 'cox_cluster_cr2' ? r.sensitivity.result : { effects: r.effect.each || [r.effect], test: r.test };

const HREF = JSON.parse(readFileSync(here('./refs-holderscore.json')));
const FLY = '../../../docs/design/chat-trials/2026-11-17 Drosophila trial runs/ex3-infection.csv';
const fly = readFileSync(here(FLY), 'utf8').trim().split('\n').slice(1).map(l => l.split(','))
  .map(c => ({ experiment: c[1], vial: c[2], genotype: c[3], treatment: c[4], hours: +c[5], dead: +c[6], note: c[7] }))
  .filter(r => !(r.hours <= 3 && r.dead === 1));
const infected = fly.filter(r => r.treatment === 'P. rettgeri');
const ORDER = ['w1118', 'Rel[E20]'];
const status = rows => rows.map(r => (r.dead ? 1 : r.note === 'escaped' ? 2 : 0));
const SCHED = [0, 3, 6, 12, 18, 24, 30, 36, 42, 48, 60, 72, 84, 96, 108, 120];
const checks = rows => ({ lastAlive: rows.map(r => (r.dead ? SCHED[SCHED.indexOf(r.hours) - 1] : r.hours)), foundDead: rows.map(r => (r.dead ? r.hours : null)), group: rows.map(r => r.genotype) });

// ---------------------------------------------------------------- competing
test('competing, fly (2 groups): cumulative incidence at the horizon, Gray, Fine-Gray, cause-specific Cox', () => {
  const e = REF.competing2, z = 1.959963984540054;
  const r = V.competing({ time: infected.map(q => q.hours), status: status(infected), group: infected.map(q => q.genotype) }, { cause: 1, order: ORDER });
  assert.equal(r.ok, true); assert.equal(r.analysis, 'competing'); assert.equal(r.horizon.time, e.tau); assert.equal(r.horizon.from, 'smallest_last_follow_up');
  r.groups.forEach((g, i) => {
    near(`F(120) ${g.name}`, g.atHorizon.estimate, e.est[i], 1e-9); near(`se ${g.name}`, g.atHorizon.se, Math.sqrt(e.var[i]), 1e-8);
    const F = e.est[i], m = z * Math.sqrt(e.var[i]) / (F * Math.log(F)); // log(-log F) limits from R's estimate and variance
    near('lower', g.atHorizon.ci[0], F ** Math.exp(-m), 1e-8); near('upper', g.atHorizon.ci[1], F ** Math.exp(m), 1e-8);
  });
  assert.deepEqual(r.counts.events, [55, 75]); assert.deepEqual(r.counts.competing, [2, 1]);
  near('Gray', r.test.value, e.gray, 1e-8); near('Gray P', r.test.p, e.grayP, 1e-6); assert.equal(r.test.df, 1); assert.equal(r.test.method, 'gray');
  near('Fine-Gray coefficient', r.effect.coefficient, e.fgCoef, 1e-7); near('Fine-Gray SE', r.effect.se, e.fgSe, 1e-7);
  near('sHR lower', r.effect.ci[0], Math.exp(e.fgCoef - z * e.fgSe), 1e-7); assert.equal(r.effect.measure, 'subdistribution_hazard_ratio');
  assert.equal(r.resultClass, 'C0_difference'); assert.equal(V.competing({ time: infected.map(q => q.hours), status: status(infected), group: infected.map(q => q.genotype) }, { cause: 1, order: ORDER, sesoi: 1.5 }).resultClass, 'C1');
  const cs = r.sensitivity.result.effects[0];
  assert.equal(r.sensitivity.id, 'cause_specific_cox'); assert.equal(r.sensitivity.compares, 'direction_only'); assert.equal(r.sensitivity.sameClass, true);
  near('cause-specific HR', cs.estimate, Math.exp(e.csCoef), 1e-7); near('profile lower', cs.ci[0], e.csProfile[0], 1e-6); near('profile upper', cs.ci[1], e.csProfile[1], 1e-6);
  assert.equal(r.checks[0].on, 'cause_specific_cox');
});

test('competing, fly (4 groups: genotype x treatment): Bonferroni level, three subdistribution ratios, Gray on 3 df', () => {
  const e = REF.competing4, order = ['w1118/sham', 'w1118/P. rettgeri', 'Rel[E20]/sham', 'Rel[E20]/P. rettgeri'];
  const r = V.competing({ time: fly.map(q => q.hours), status: status(fly), group: fly.map(q => q.genotype + '/' + q.treatment) }, { cause: 1, order });
  assert.equal(r.ok, true); assert.equal(r.effect.adjusted, 'bonferroni'); near('level', r.effect.level, 1 - 0.05 / 3, 1e-15);
  r.groups.forEach((g, i) => near(`F ${g.name}`, g.atHorizon.estimate, e.est[i], 1e-9));
  near('Gray', r.test.value, e.gray, 1e-8); assert.equal(r.test.df, 3);
  r.effect.each.forEach((q, i) => { near(`coef ${i}`, q.coefficient, e.fgCoef[i], 1e-6); near(`se ${i}`, q.se, e.fgSe[i], 1e-6);
    const zb = REF.zBonferroni3; near(`Bonferroni upper ${i}`, q.ci[1], Math.exp(e.fgCoef[i] + zb * e.fgSe[i]), 1e-6); });
  r.sensitivity.result.effects.forEach((q, i) => near(`cs coef ${i}`, Math.log(q.estimate), e.csCoef[i], 1e-6));
  assert.equal(r.resultClass, 'C0_difference');
});

test('competing: refusals and the horizon past follow-up', () => {
  const d = { time: infected.map(q => q.hours), status: status(infected), group: infected.map(q => q.genotype) };
  assert.equal(V.competing(d, {}).reason, 'cause_not_given');
  assert.equal(V.competing({ ...d, cluster: infected.map(q => q.vial) }, { cause: 1 }).reason, 'clusters_not_supported');
  assert.equal(V.competing(d, { cause: 0 }).reason, 'cause_is_the_censoring_code');
  assert.equal(V.competing(d, { cause: 3 }).reason, 'no_events');
  assert.equal(V.competing(d, { cause: 1, order: ['w1118', 'x'] }).reason, 'order_not_the_groups');
  assert.equal(V.competing({ ...d, status: d.status.map((s, i) => (i === 3 ? null : s)) }, { cause: 1 }).reason, 'missing_status');
  const far = V.competing(d, { cause: 1, horizon: 200 });
  assert.equal(far.ok, true); assert.equal(far.horizon.reason, 'horizon_beyond_follow_up'); assert.equal(far.groups[0].atHorizon, null);
  const s = V.competing({ ...d, status: d.status.map(String) }, { cause: '1', order: ORDER }); // text codes give the same numbers
  near('text codes', s.effect.coefficient, REF.competing2.fgCoef, 1e-7);
});

// ---------------------------------------------------------------- vialfrailty
// Sensitivity changed 19 November (QUESTIONS.md, "Cox few clusters: score-space CR2"): it was Cox with SE x sqrt(G/(G-1)), t on
// G - 1 (the R/SciPy references e.scaled*), anti-conservative with few vials; it is now the engine's cluster.small. The
// e.scaled* references are still checked, on the engine's cluster.scaled (information).
test('vialfrailty, fly (8 vials, strata experiment): boundary, theta 0, Cox ratio; cluster.small sensitivity', () => {
  const e = REF.frailtyFly;
  const r = V.vialfrailty({ time: infected.map(q => q.hours), event: infected.map(q => q.dead), group: infected.map(q => q.genotype), cluster: infected.map(q => q.vial), strata: infected.map(q => q.experiment) }, { order: ORDER });
  assert.equal(r.ok, true); assert.equal(r.frailty.boundary, true); assert.equal(r.frailty.theta, 0); assert.ok(e.theta < 1e-6); // R: 5e-9
  assert.equal(r.frailty.test.value, 0); assert.equal(r.frailty.test.p, 1); assert.deepEqual(r.frailty.warnings, ['few_clusters']);
  // 4 vials a group: the frailty Wald numbers are information (WALD), not the main result (results-27)
  const w = WALD(r).effects[0];
  near('coefficient', w.coefficient, e.coef, 1e-6); near('SE', w.se, e.se, 1e-4); // R stops at theta 5e-9 with an inner-loop warning
  // R's printed frailty HR and Wald limits (r-check/output.txt: "frailty HR 3.215432 CI 2.219462 4.658336")
  near('stored HR', w.estimate, 3.215432, 1e-6); near('stored lower', w.ci[0], 2.219462, 1e-5); near('stored upper', w.ci[1], 4.658336, 1e-5);
  assert.equal(WALD(r).test.method, 'frailty_wald'); assert.equal(r.checks[0].outcome, 'few'); assert.equal(r.checks[0].minPerGroup, 4); assert.equal(r.counts.clusters, 8);
  const d = { time: infected.map(q => q.hours), event: infected.map(q => q.dead), cluster: infected.map(q => q.vial), strata: infected.map(q => q.experiment) };
  const ec = robustCox(d, { rel: infected.map(q => +(q.genotype === 'Rel[E20]')) }).cluster, sc = ec.scaled, sm = ec.small;
  near('scaled SE (engine, information)', sc.se[0], e.scaledSe, 1e-7); near('scaled lower', sc.lower[0], e.scaledCi[0], 1e-7); near('scaled upper', sc.upper[0], e.scaledCi[1], 1e-7); near('scaled P', sc.p[0], e.scaledP, 1e-6);
  const s = CR2(r).effects[0];
  assert.equal(s.method, 'cox_efron_cluster_cr2_t');
  near('CR2 SE', s.se, sm.se[0], 1e-12); near('BM df', s.df, sm.df[0], 1e-12);
  // with strata the few-cluster rule is withheld: estimate only, no limits or P, a caution
  assert.equal(s.ci, null); assert.equal(s.p, undefined); assert.equal(s.reason, 'stratified_cr2_withheld'); near('CR2 ratio', s.estimate, 3.215432, 1e-6);
  assert.equal(r.sensitivity.id, 'cox_cluster_cr2'); assert.equal(r.sensitivity.sameClass, null); assert.deepEqual(r.sensitivity.cautions, [{ id: 'stratified_cr2_withheld', on: 'sensitivity' }]);
  // main: the holder-level score t test against R (make_refs_holderscore.R), 8 vials - 2 experiments - 1 = 5 df
  const hr = HREF.flyInfected;
  assert.equal(r.test.method, 'holder_score_t'); assert.equal(r.test.reason, 'frailty_wald_few_holders'); assert.equal(r.test.df, 5);
  near('holder t', r.test.value, hr.t, 1e-10); near('holder P', r.test.p, hr.p, 1e-9); near('holder ratio', r.effect.estimate, Math.exp(hr.coef), 1e-8);
  near('holder lower', r.effect.ci[0], Math.exp(hr.lower), 1e-8); near('holder upper', r.effect.ci[1], Math.exp(hr.upper), 1e-8);
  assert.equal(r.effect.estimand, 'marginal_holders_weighted_equally'); assert.equal(r.effect.baseline, 'stratified'); assert.deepEqual(r.effect.open, [false, false]);
  assert.deepEqual(r.cautions, [{ id: 'frailty_wald_few_holders', on: 'test' }, { id: 'stratified_cr2_withheld', on: 'sensitivity' }]);
  assert.deepEqual(s.warnings, ['few_effective_clusters']); assert.equal(r.resultClass, 'C0_difference');
});

test('vialfrailty, simulated (20 vials, theta > 0, Efron): theta, ratio, SE, integrated likelihood, mixture test', () => {
  const e = REF.frailtySim, d = e.data;
  const r = V.vialfrailty({ time: d.map(q => q.time), event: d.map(q => q.ev), group: d.map(q => String(q.grp)), cluster: d.map(q => q.vial) }, { order: ['0', '1'] });
  assert.equal(r.ok, true); assert.equal(r.frailty.boundary, false); assert.deepEqual(r.frailty.warnings, []);
  const w = WALD(r).effects[0]; // 10 vials a group: Wald as information
  near('theta', r.frailty.theta, e.theta, 1e-4); near('coefficient', w.coefficient, e.coef, 1e-5); near('SE (sparse = FALSE)', w.se, e.se, 1e-4);
  near('integrated log-likelihood', r.frailty.logLikIntegrated, e.il, 1e-8); near('Cox log-likelihood', r.frailty.logLikCox, e.coxLoglik, 1e-10);
  near('mixture statistic', r.frailty.test.value, e.stat, 1e-6); near('mixture P', r.frailty.test.p, e.p, 1e-4);
  const ec = robustCox({ time: d.map(q => q.time), event: d.map(q => q.ev), cluster: d.map(q => q.vial) }, { g: d.map(q => +(String(q.grp) === '1')) }).cluster;
  near('scaled lower (engine, information)', ec.scaled.lower[0], e.scaledCi[0], 1e-7); near('scaled upper', ec.scaled.upper[0], e.scaledCi[1], 1e-7);
  const s = CR2(r).effects[0]; near('CR2 lower', s.ci[0], ec.small.lower[0], 1e-10); near('CR2 upper', s.ci[1], ec.small.upper[0], 1e-10);
  assert.equal(r.checks[0].outcome, 'ok');
});

test('vialfrailty: fewer than 5 vials gives the point estimate only; refusals', () => {
  const vials = [...new Set(infected.map(q => q.vial))], keep = new Set(vials.slice(0, 4));
  const rows = infected.filter(q => keep.has(q.vial));
  const d = { time: rows.map(q => q.hours), event: rows.map(q => q.dead), group: rows.map(q => q.genotype), cluster: rows.map(q => q.vial) };
  assert.equal(new Set(d.group).size, 2); assert.equal(new Set(d.cluster).size, 4);
  {
    const r = V.vialfrailty(d, { order: ORDER });
    assert.equal(r.ok, true); assert.equal(r.test, null); assert.equal(r.effect.ci, null); assert.equal(r.effect.reason, 'fewer_than_5_clusters'); assert.ok(r.effect.estimate > 0);
    assert.equal(r.resultClass, 'C7'); assert.equal(r.frailty, null);
  }
  const { cluster, ...noCluster } = d;
  assert.equal(V.vialfrailty(noCluster, {}).reason, 'no_cluster');
  assert.equal(V.vialfrailty({ ...d, event: d.event.map(() => 2) }, {}).reason, 'event_not_0_or_1');
});

// ---------------------------------------------------------------- dailychecks
test('dailychecks, fly (checks 3 to 12 hours apart): Turnbull per group, Finkelstein test, grouped PH ratio, wmw sensitivity', () => {
  const e = REF.daily;
  const r = V.dailychecks(checks(infected), { order: ORDER, at: 48 });
  assert.equal(r.ok, true); assert.equal(r.input, 'checks');
  r.groups.forEach((g, j) => {
    const ref = e.npmle[j], got = g.curve.intervals;
    assert.equal(got.length, ref.p.filter(p => p > 1e-9).length, `support size ${g.name}`);
    for (const iv of got) { const k = ref.left.findIndex((l, a) => l === iv.left && (ref.right[a] === iv.right || (ref.right[a] === 'Inf' && iv.right === Infinity))); assert.ok(k >= 0, `interval ${iv.left}`); near(`mass ${g.name} ${iv.left}`, iv.mass, ref.p[k], 1e-7, 1e-9); }
  });
  near('S(48) w1118', r.groups[0].at.survival, 1 - e.npmle[0].p.filter((_, k) => e.npmle[0].right[k] !== 'Inf' && e.npmle[0].right[k] <= 48).reduce((s, v) => s + v, 0), 1e-7);
  near('logrank2 score statistic', r.test.value, e.logrank2, 1e-7); near('P', r.test.p, e.logrank2P, 1e-5); assert.equal(r.test.method, 'finkelstein_score');
  near('PH coefficient (cloglog glm)', r.effect.coefficient, e.phCoef, 1e-6); near('observed-information SE', r.effect.se, e.phSe, 1e-5);
  near('PH log-likelihood', r.ph.logLik, e.phLogLik, 1e-8); // equals the cloglog glm even though the engine's `grid` flag is false here (support gaps before 24 hours in one group)
  near('wmw statistic', r.sensitivity.result.value, e.wmw, 1e-7); assert.equal(r.sensitivity.sameClass, true); assert.equal(r.sensitivity.compares, 'significance_and_direction');
  assert.equal(r.resultClass, 'C0_difference');
  // the reference group follows `order`: reversed, the ratio inverts and the test is unchanged
  const rev = V.dailychecks(checks(infected), { order: [...ORDER].reverse() });
  assert.equal(Math.sign(rev.test.z), -Math.sign(r.test.z)); assert.equal(Math.sign(rev.sensitivity.result.z), -Math.sign(r.sensitivity.result.z)); assert.equal(rev.sensitivity.sameClass, true);
  near('reversed ratio', rev.effect.estimate, 1 / r.effect.estimate, 1e-6); near('reversed test', rev.test.value, r.test.value, 1e-9);
  // intervals given directly give the same result
  const c = checks(infected), iv = V.dailychecks({ left: c.lastAlive, right: c.foundDead.map(v => (v == null ? Infinity : v)), group: c.group }, { order: ORDER });
  assert.equal(iv.input, 'intervals'); near('intervals form', iv.effect.estimate, r.effect.estimate, 1e-12);
});

test('dailychecks: refusals', () => {
  const c = checks(infected);
  assert.equal(V.dailychecks({ ...c, foundDead: c.foundDead.map((v, i) => (i === 0 ? -1 : v)) }, {}).reason, 'found_dead_before_last_alive');
  assert.equal(V.dailychecks({ ...c, group: c.group.map(() => 'a') }, {}).reason, 'wrong_number_of_groups');
  assert.equal(V.dailychecks({ ...c, foundDead: c.foundDead.map(() => null) }, {}).reason, 'no_events');
  assert.equal(V.dailychecks({ ...c, lastAlive: c.lastAlive.slice(1) }, {}).reason, 'columns_differ_in_length');
});

// ---------------------------------------------------------------- vialfrailty above 200 clusters
// refs-vialfrailty-large.json from make_refs_vialfrailty_large.R (R 4.3.3, survival 3.5.8): 250 vials of 3, theta the
// maximum of R's integrated likelihood (fixed-theta fits, optimize tol 1e-10); se from sparse = FALSE (full
// information), seSparse from R's default sparse fit at that theta.
const LARGE = JSON.parse(readFileSync(here('./refs-vialfrailty-large.json')));
const largeData = () => { const d = LARGE.data; return { time: d.map(q => q.time), event: d.map(q => q.ev), group: d.map(q => String(q.grp)), cluster: d.map(q => q.vial) }; };

test('vialfrailty, 250 vials (sparse solver): theta, ratio, full-information SE and IL against R frailty', () => {
  const r = V.vialfrailty(largeData(), { order: ['0', '1'] });
  assert.equal(r.ok, true); assert.equal(r.counts.clusters, LARGE.clusters); assert.ok(LARGE.clusters > 200);
  assert.equal(r.frailty.boundary, false);
  near('theta', r.frailty.theta, LARGE.theta, 1e-5); near('coefficient', r.effect.coefficient, LARGE.coef, 1e-6);
  near('SE (sparse = FALSE)', r.effect.se, LARGE.se, 1e-5); assert.equal(r.effect.seBasis, 'full');
  near('integrated log-likelihood', r.frailty.logLikIntegrated, LARGE.il, 1e-10);
  near('mixture statistic', r.frailty.test.value, LARGE.stat, 1e-5);
  const z = 1.959963984540054;
  near('lower limit', r.effect.ci[0], Math.exp(LARGE.coef - z * LARGE.se), 1e-5); near('upper limit', r.effect.ci[1], Math.exp(LARGE.coef + z * LARGE.se), 1e-5);
});

test('vialfrailty: a failed full-information SE solve falls back to seSparse (was a throw on f.se[i])', async () => {
  const { loadLinalg } = await import('../../linalg/linalg.mjs'); const { loadDist } = await import('../../lm/boost-dist.mjs');
  const { createFrailty } = await import('../../survival/frailty.mjs'); const { createSurvival: createEngine } = await import('../../survival/survival.mjs');
  const { createCompetingRisks } = await import('../../survival/cif.mjs'); const { createInterval } = await import('../../survival/interval.mjs');
  const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist();
  const fr = createFrailty({ la, dist }), q = 1.959963984540054;
  // the engine's own fallback (frailty.mjs: seUsed = se ?? seSparse; z, p and limits from seSparse) with se forced null
  const stub = { ...fr, fit: (...a) => { const f = fr.fit(...a); if (!f.ok) return f; const s = f.seSparse;
    return { ...f, se: null, se2: null, seUsed: 'sparse', z: f.coefficients.map((b, i) => b / s[i]), p: f.coefficients.map((b, i) => 2 * dist.normSf(Math.abs(b / s[i]))),
      lower: f.coefficients.map((b, i) => Math.exp(b - q * s[i])), upper: f.coefficients.map((b, i) => Math.exp(b + q * s[i])) }; } };
  const W = createSurvival2({ sv: createEngine({ la, dist }), cr: createCompetingRisks({ la, dist }), fr: stub, ic: createInterval({ dist }), dist });
  const r = W.vialfrailty(largeData(), { order: ['0', '1'] });
  assert.equal(r.ok, true); assert.equal(r.effect.seBasis, 'sparse');
  near('SE = R default sparse se', r.effect.se, LARGE.seSparse, 1e-5);
  near('upper limit from seSparse', r.effect.ci[1], Math.exp(LARGE.coef + 1.959963984540054 * LARGE.seSparse), 1e-5);
  const zs = LARGE.coef / LARGE.seSparse;
  near('z from seSparse', r.effect.z, zs, 1e-5); near('test z', r.test.value, zs, 1e-5);
  near('p from seSparse', r.effect.p, 2 * dist.normSf(Math.abs(zs)), 1e-4);
});

test('vialfrailty: cluster.small sensitivity under 3 effective df (2 vials per group, 3 groups) gives no interval or P, sameClass null', () => {
  let s = 7; const u = () => (s = (s * 69069 + 1) % 4294967296) / 4294967296;
  const d = { time: [], event: [], group: [], cluster: [] };
  for (let v = 0; v < 6; v++) for (let k = 0; k < 12; k++) {
    const g = 'abc'[v >> 1]; d.time.push(Math.round(-Math.log(u()) * (g === 'a' ? 10 : g === 'b' ? 18 : 14) * 100) / 100 + 0.01);
    d.event.push(u() < 0.8 ? 1 : 0); d.group.push(g); d.cluster.push('v' + v);
  }
  const r = V.vialfrailty(d, { order: ['a', 'b', 'c'] });
  const sm = robustCox(d, { b: d.group.map(g => +(g === 'b')), c: d.group.map(g => +(g === 'c')) }).cluster.small;
  assert.equal(r.ok, true);
  CR2(r).effects.forEach((q, i) => {
    assert.ok(Math.min(q.df, q.designDf) < 3); near('df ' + i, q.df, sm.df[i], 1e-12);
    assert.equal(q.ci, null); assert.ok(q.p == null); assert.equal(q.reason, 'too_few_effective_clusters'); assert.equal(q.resultClass, 'C7');
  });
});

// ---------------------------------------------------------------- vialfrailty: the frailty Wald test withheld with few holders
// results-27 (QUESTIONS.md 19 November): seeded null simulation, the Wald test rejects 0.07 to 0.17 at 3 to 10 holders a
// group with a holder variance (R coxph the same); the few-cluster rule 0.053 to 0.081 at 3 to 30 a group; the
// holder-level score t test 0.04 to 0.055.
const made = (G, per = 5, sizeB = per) => { let s = 11 + G; const u = () => (s = (s * 69069 + 1) % 4294967296) / 4294967296, d = { time: [], event: [], group: [], cluster: [] };
  for (let a = 0; a < 2; a++) for (let v = 0; v < G; v++) { const w = 0.6 + 0.8 * u(); for (let k = 0; k < (a ? sizeB : per); k++) { d.time.push(Math.round(40 * Math.pow(-Math.log(u()) / w, 0.3)) + 1); d.event.push(u() < 0.9 ? 1 : 0); d.group.push(a ? 'b' : 'a'); d.cluster.push(`${a}-${v}`); } }
  return d; };
test('vialfrailty: under 30 holders a group the holder-level score t test is the main test; from 30 the frailty Wald test', () => {
  for (const G of [5, 29]) {
    const d = made(G), r = V.vialfrailty(d, { order: ['a', 'b'] }), h = V.holderScore({ time: d.time, event: d.event, x: d.group.map(g => +(g === 'b')), cluster: d.cluster, strata: null }, 0.95);
    assert.equal(r.test.method, 'holder_score_t'); assert.equal(r.test.reason, 'frailty_wald_few_holders'); assert.equal(r.test.df, 2 * G - 2); assert.equal(r.test.p, h.p);
    assert.equal(r.effect.method, 'holder_score_t'); assert.equal(r.effect.mainReason, 'frailty_wald_few_holders'); assert.equal(r.effect.minimum, 30);
    // the limits are where the test stops rejecting: the interval excludes 1 exactly when P < 0.05
    assert.equal(r.effect.ci[0] > 1 || r.effect.ci[1] < 1, r.test.p < 0.05); assert.equal(r.resultClass, r.effect.resultClass);
    assert.deepEqual(r.cautions, [{ id: 'frailty_wald_few_holders', on: 'test' }]);
    assert.equal(r.frailtyWald.information, true); assert.equal(r.frailtyWald.test.method, 'frailty_wald'); assert.equal(r.frailtyWald.effects[0].method, 'cox_efron_gamma_frailty_wald');
    assert.equal(r.sensitivity.id, 'cox_cluster_cr2');
  }
  const hi = V.vialfrailty(made(30), { order: ['a', 'b'] });
  assert.equal(hi.test.method, 'frailty_wald'); assert.equal(hi.effect.method, 'cox_efron_gamma_frailty_wald'); assert.equal(hi.cautions, undefined); assert.equal(hi.frailtyWald, undefined); assert.equal(hi.sensitivity.id, 'cox_cluster_cr2');
});

test('holderScore against R (lm on holder means of coxph martingale residuals; uniroot limits): plain, paired holders, fly sham with an open limit', () => {
  for (const k of ['plain', 'paired']) {
    const d = HREF[k].data, e = HREF[k].ref, h = V.holderScore({ time: d.time, event: d.event, x: d.x, cluster: d.cluster, strata: d.strata || null }, 0.95);
    assert.equal(h.ok, true); assert.equal(h.df, e.df); assert.equal(h.baseline, k === 'paired' ? 'unstratified' : 'stratified');
    near(k + ' t', h.t, e.t, 1e-10); near(k + ' P', h.p, e.p, 1e-9); near(k + ' estimate', h.coefficient, e.coef, 1e-8); near(k + ' lower', h.lower, e.lower, 1e-8); near(k + ' upper', h.upper, e.upper, 1e-8);
  }
  const sham = fly.filter(r => r.treatment === 'sham'), e = HREF.flySham;
  const r = V.vialfrailty({ time: sham.map(q => q.hours), event: sham.map(q => q.dead), group: sham.map(q => q.genotype), cluster: sham.map(q => q.vial), strata: sham.map(q => q.experiment) }, { order: ORDER });
  near('sham t', r.test.value, e.t, 1e-10); near('sham P', r.test.p, e.p, 1e-9); near('sham ratio', r.effect.estimate, Math.exp(e.coef), 1e-8); near('sham upper', r.effect.ci[1], Math.exp(e.upper), 1e-8);
  assert.equal(e.lower, null); assert.equal(r.effect.ci[0], 0); assert.deepEqual(r.effect.open, [true, false]); assert.equal(r.effect.openReason, 'no_limit_at_this_level'); assert.equal(r.resultClass, 'C0_inconclusive');
});

test('vialfrailty: holder test refused (holder sizes differ between the groups; a holder in two strata): no P, C7, estimate marked not validated', () => {
  const d = made(6, 10, 5), r = V.vialfrailty(d, { order: ['a', 'b'] });
  assert.equal(r.holderScoreReason, 'holder_sizes_differ_between_groups'); assert.equal(r.test, null); assert.equal(r.testReason, 'few_holders_no_validated_test'); assert.equal(r.resultClass, 'C7');
  assert.equal(r.effect.method, 'cox_efron_cluster_cr2_t'); assert.equal(r.effect.validated, false); assert.equal(r.effect.notValidatedReason, 'few_holders_no_validated_test'); assert.equal(r.effect.p, undefined); assert.ok(r.effect.ci);
  assert.deepEqual(r.cautions, [{ id: 'frailty_wald_few_holders', on: 'test' }, { id: 'few_holders_no_validated_test', on: 'effect' }]);
  assert.equal(r.sensitivity.id, 'frailty_wald'); assert.equal(r.sensitivity.information, true); assert.equal(r.frailtyWald.test.method, 'frailty_wald');
  const e = made(6), two = V.vialfrailty({ ...e, strata: e.time.map((_, i) => 's' + (i % 2)) }, { order: ['a', 'b'] });
  assert.equal(two.holderScoreReason, 'holder_in_two_strata'); assert.equal(two.test, null);
});

test('vialfrailty: the frailty fit fails with few holders (3 a group, very unequal vials): the holder test is still the main result', () => {
  let s = 1; const u = () => (s = (s * 69069 + 1) % 4294967296) / 4294967296, d = { time: [], event: [], group: [], cluster: [] };
  for (let a = 0; a < 2; a++) for (let v = 0; v < 3; v++) { const w = [0.25, 1, 3][v]; for (let k = 0; k < 20; k++) { d.time.push(Math.round(60 * Math.pow(-Math.log(u()) / w, 0.2)) + 1); d.event.push(1); d.group.push(a ? 'b' : 'a'); d.cluster.push(`${a}-${v}`); } }
  const r = V.vialfrailty(d, { order: ['a', 'b'] });
  assert.ok(r.frailty.reason); assert.equal(r.frailtyWald.test, null);
  assert.equal(r.test.method, 'holder_score_t'); assert.equal(r.test.df, 4); assert.ok(r.test.p > 0.05);
  assert.deepEqual(r.effect.open, [true, true]); assert.deepEqual(r.effect.ci, [0, Infinity]); assert.equal(r.resultClass, 'C0_inconclusive');
});

test('vialfrailty holder path: 3 groups (Bonferroni, each against the reference on its own rows); a group without deaths; tied times; a holder in two groups', () => {
  let s = 5; const u = () => (s = (s * 69069 + 1) % 4294967296) / 4294967296, d = { time: [], event: [], group: [], cluster: [] };
  for (let a = 0; a < 3; a++) for (let v = 0; v < 4; v++) for (let k = 0; k < 8; k++) { d.time.push(Math.round(30 * Math.pow(-Math.log(u()) / (a === 2 ? 2.5 : 1), 0.4)) + 1); d.event.push(1); d.group.push('abc'[a]); d.cluster.push(`${a}-${v}`); }
  const r = V.vialfrailty(d, { order: ['a', 'b', 'c'] }), pick = (nm) => { const keep = d.group.map((g, i) => (g === 'a' || g === nm ? i : -1)).filter(i => i >= 0);
    return V.holderScore({ time: keep.map(i => d.time[i]), event: keep.map(i => 1), x: keep.map(i => +(d.group[i] === nm)), cluster: keep.map(i => d.cluster[i]), strata: null }, 0.975); };
  const hb = pick('b'), hc = pick('c');
  assert.equal(r.test.method, 'holder_score_t_bonferroni_min'); near('main P', r.test.p, Math.min(1, 2 * Math.min(hb.p, hc.p)), 1e-12);
  assert.equal(r.effect.each.length, 2); assert.equal(r.effect.each[1].level, 0.975); near('c upper', r.effect.each[1].ci[1], Math.exp(hc.upper), 1e-12); assert.equal(r.effect.each[0].df, 6);
  // group b never dies: P and an open limit, no estimate
  const z = V.vialfrailty({ ...d, event: d.group.map(g => (g === 'b' ? 0 : 1)) }, { order: ['a', 'b', 'c'] }), eb = z.effect.each[0];
  assert.equal(eb.estimate, null); assert.equal(eb.open[0], true); assert.ok(eb.ci[1] < 1); assert.ok(eb.p < 0.05); assert.ok(z.test.p < 0.05);
  // deaths recorded at 4 times only: caution
  const t4 = V.vialfrailty({ ...d, time: d.time.map(t => 10 * Math.ceil(t / 10)).map(t => Math.min(t, 40)) }, { order: ['a', 'b', 'c'] });
  assert.ok(t4.cautions.some(c => c.id === 'heavily_tied_times' && c.on === 'effect'));
  // one holder label used in groups b and c: refused on the whole data, no P
  const two = V.vialfrailty({ ...d, cluster: d.cluster.map(c => (c === '2-0' ? '1-0' : c)) }, { order: ['a', 'b', 'c'] });
  assert.equal(two.holderScoreReason, 'holder_in_two_groups'); assert.equal(two.test, null);
  // one holder in a group: refused
  assert.equal(V.holderScore({ time: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], event: Array(10).fill(1), x: [0, 0, 0, 0, 0, 0, 0, 0, 1, 1], cluster: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5], strata: null }, 0.95).reason, 'too_few_holders');
});

test('holderScore: every death at one recorded time is refused; one time with over a third of the deaths is warned', () => {
  const x = [], cluster = []; for (let v = 0; v < 6; v++) for (let k = 0; k < 6; k++) { x.push(+(v > 2)); cluster.push(v); }
  assert.equal(V.holderScore({ time: x.map(() => 7), event: x.map(() => 1), x, cluster, strata: null }, 0.95).reason, 'no_estimate');
  const time = x.map((g, i) => (i % 6 < 3 ? 1 + ((i * 7 + g * 3) % 9) : 12)), h = V.holderScore({ time, event: x.map(() => 1), x, cluster, strata: null }, 0.95);
  assert.equal(h.ok, true); assert.ok(new Set(time).size >= 8); assert.deepEqual(h.warnings, ['heavily_tied_times']);
});
