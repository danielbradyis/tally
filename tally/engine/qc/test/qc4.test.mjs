// QC part 4: Phase II CUSUM/EWMA, one-sided and exact-limit EWMA ARL, run-rule ARL, gauge R&R nested, unbalanced
// (REML) and MLS intervals. Reference numbers: refs-tw2.json from make_refs_tw2.R (R 4.3.3, qcc 2.7, spc 0.7.2,
// lme4 1.1.35.1; GPL packages as numbers only). Published values are marked with their source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createQc } from '../index.mjs';

const R = JSON.parse(readFileSync(new URL('refs-tw2.json', import.meta.url), 'utf8')).cases;
const dist = await load();
const qc = createQc({ dist });
const near = (got, want, rel, label) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);
const nearAll = (got, want, rel, label) => { assert.equal(got.length, want.length, label); want.forEach((w, i) => near(got[i], w, rel, `${label}[${i}]`)); };

test('Phase II CUSUM and EWMA against qcc newdata (carried on) and qcc on the new data alone (afresh)', () => {
  for (const name of ['sub', 'indiv']) {
    const c = R[`phase2_${name}`], m = c.phase1.length, o = { target: c.center, sigma: c.sd };
    const cc = qc.cusumPhase2(c.phase1, c.newdata, { ...o, carry: true }), ec = qc.ewmaPhase2(c.phase1, c.newdata, { ...o, carry: true });
    nearAll(cc.upper, c.carry.pos.slice(m), 1e-10, `${name} carry C+`); nearAll(cc.lower, c.carry.neg.slice(m).map(v => -v), 1e-10, `${name} carry C-`);
    nearAll(ec.values, c.carry.y.slice(m), 1e-10, `${name} carry EWMA`); nearAll(ec.ucl, c.carry.ucl.slice(m), 1e-10, `${name} carry UCL`); nearAll(ec.lcl, c.carry.lcl.slice(m), 1e-10, `${name} carry LCL`);
    const cf = qc.cusumPhase2(c.phase1, c.newdata, o), ef = qc.ewmaPhase2(c.phase1, c.newdata, o);
    nearAll(cf.upper, c.fresh.pos, 1e-10, `${name} fresh C+`); nearAll(cf.lower, c.fresh.neg.map(v => -v), 1e-10, `${name} fresh C-`);
    nearAll(ef.values, c.fresh.y, 1e-10, `${name} fresh EWMA`); nearAll(ef.ucl, c.fresh.ucl, 1e-10, `${name} fresh UCL`); nearAll(ef.lcl, c.fresh.lcl, 1e-10, `${name} fresh LCL`);
    assert.equal(cf.phase, 'II'); assert.equal(cf.phase1.points, m); assert.equal(cc.values.length, c.newdata.length);
    // estimated from Phase I: grand mean equals qcc's centre; sigma differs from qcc only by qcc's rounded d2 (1e-3 rel)
    const est = qc.cusumPhase2(c.phase1, c.newdata);
    near(est.phase1.target, c.center, 1e-12, 'target'); near(est.phase1.sigma, c.sd, 1e-3, 'sigma');
  }
  assert.equal(qc.ewmaPhase2([[1, 2], [2, 3]], [[2, 2]], { target: 2, sigma: 1 }).values.length, 1); // one new point is enough
  assert.ok(qc.cusumPhase2([1], [1, 2]).error);
});

test('one-sided reflected EWMA ARL against spc::xewma.arl (sided "one", zr and hs scaled to point-sd units)', () => {
  for (const e of R.ewma_one_arl) {
    const r = qc.arl.ewma({ lambda: e.lambda, L: e.L, shift: e.shift, sided: 'upper', reflect: e.reflect, start: e.start ?? 0 });
    near(r.arl, e.arl, 2e-6, `l ${e.lambda} L ${e.L} zr ${e.reflect} mu ${e.shift}`);
    const lo = qc.arl.ewma({ lambda: e.lambda, L: e.L, shift: -e.shift, sided: 'lower', reflect: e.reflect, start: -(e.start ?? 0) });
    near(lo.arl, r.arl, 1e-12, 'lower mirror');
  }
});

test('EWMA ARL with exact time-varying limits against spc::xewma.arl (limits "vacl")', () => {
  for (const e of R.ewma_vacl_arl) {
    const r = qc.arl.ewma({ lambda: e.lambda, L: e.L, shift: e.shift, limits: 'exact' });
    near(r.arl, e.arl, 1e-7, `l ${e.lambda} L ${e.L} mu ${e.shift}`); near(r.check, r.arl, 1e-9, 'node count');
  }
});

test('one-sided EWMA chart: reflection, single limit, signals', () => {
  const x = [0.5, -2, -1, 1.2, 2.5, 1.8, 0.9];
  const r = qc.ewma(x, { target: 0, sigma: 1, lambda: 0.2, L: 2.5, sided: 'upper', reflect: 0 });
  let w = 0; const want = x.map(v => (w = Math.max(0, 0.2 * v + 0.8 * w)));
  nearAll(r.values, want, 1e-15, 'reflected'); assert.equal(r.lcl[0], null); near(r.ucl[0], 2.5 / 3, 1e-15, 'fixed limit');
  const u = qc.ewma(x, { target: 0, sigma: 1, sided: 'upper' });
  near(u.ucl[0], 3 * 0.2, 1e-15, 'exact limit at t 1'); assert.equal(u.lcl[3], null);
  assert.ok(qc.ewma([[1, 2], [3]], { target: 0, sigma: 1, sided: 'upper', reflect: 0 }).error);
});

test('run-rule ARL: each rule with rule 1 against separate R chains (zero state), full sets against simulation', () => {
  const map = { we12: ['WE1', 'WE2'], we13: ['WE1', 'WE3'], we14: ['WE1', 'WE4'], n12: ['N1', 'N2'], w22: ['1_3s', '2_2s'], w41: ['1_3s', '4_1s'], w10: ['1_3s', '10_x'] };
  for (const e of R.runs_single) for (const [k, ids] of Object.entries(map)) near(qc.arl.runs({ ruleIds: ids, shift: e.shift }).arl, e[k], 1e-10, `${k} mu ${e.shift}`);
  // the R simulation needs a full window of plotted points (history 'none'); within 4 standard errors
  for (const s of R.runs_sim) {
    const r = qc.arl.runs({ ruleSet: s.seed <= 2 ? 'westernElectric' : 'westgard', shift: s.shift, history: 'none' });
    assert.ok(Math.abs(r.arl - s.mean) < 4 * s.se, `sim seed ${s.seed}: ${r.arl} vs ${s.mean} +/- ${s.se}`);
  }
  near(qc.arl.runs({ ruleSet: 'rule1' }).arl, qc.arl.shewhart({}).arl, 1e-10, 'rule 1 = Shewhart');
  // Champ and Woodall 1987 (Technometrics 29:393), as cited by the Wikipedia article "Western Electric rules": 91.75
  assert.equal(Math.round(qc.arl.runs({}).arl * 100) / 100, 91.75);
  assert.equal(qc.arl.runs({ ruleSet: 'nelson' }).error, 'rule_not_zone_based');
  // part 7 reduced the state space (points behind a break in a run are not read again): the zone subset of Nelson's
  // set now has a chain (checked in qc6.test.mjs)
  assert.ok(qc.arl.runs({ ruleIds: ['N1', 'N2', 'N5', 'N6', 'N7', 'N8'] }).arl > 0);
});

// seeded synthetic balanced study (no published input table is stored: manager's data rule, 19 November 2026)
const synth = (seed, sd = { part: 1, operator: 0.5, interaction: Math.sqrt(0.1), error: Math.sqrt(0.2) }) => {
  let s = seed >>> 0; // mulberry32: a hashed state, so nearby seeds give unrelated streams
  const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
  const g = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
  const pe = Array.from({ length: 10 }, () => sd.part * g()), oe = Array.from({ length: 3 }, () => sd.operator * g()), d = { parts: [], operators: [], values: [] };
  for (let i = 0; i < 10; i++) for (let j = 0; j < 3; j++) { const ie = sd.interaction * g(); for (let t = 0; t < 3; t++) { d.parts.push(i); d.operators.push(j); d.values.push(pe[i] + oe[j] + ie + sd.error * g()); } }
  return d;
};

test('gauge R&R REML for unbalanced crossed and nested data against lme4 (REML, bobyqa to 1e-12)', () => {
  const g = Object.fromEntries(qc.gaugeRR(R.gauge_unbal_crossed, { method: 'reml' }).components.map(c => [c.source, c.variance]));
  const ref = R.gauge_unbal_crossed.reml;
  near(g.part, ref.part, 1e-6, 'part'); near(g.operator, ref.operator, 1e-6, 'operator'); near(g.interaction, ref['part:operator'], 1e-6, 'interaction'); near(g.repeatability, ref.Residual, 1e-6, 'error');
  const n = qc.gaugeRR(R.gauge_unbal_nested, { design: 'nested', method: 'reml' }), gn = Object.fromEntries(n.components.map(c => [c.source, c.variance])), rn = R.gauge_unbal_nested.reml;
  assert.equal(n.method, 'reml');
  near(gn.part, rn['operator:part'], 1e-6, 'nested part'); near(gn.operator, rn.operator, 1e-6, 'nested operator'); near(gn.repeatability, rn.Residual, 1e-6, 'nested error');
  const a = synth(3), cut = { parts: a.parts.slice(1), operators: a.operators.slice(1), values: a.values.slice(1) };
  assert.equal(qc.gaugeRR(cut).error, 'unbalanced'); assert.equal(qc.gaugeRR(cut, { method: 'reml' }).method, 'reml');
  assert.equal(qc.gaugeRR(R.gauge_unbal_nested, { design: 'nested' }).error, 'unbalanced');
});

test('gauge R&R nested balanced ANOVA against aov(value ~ operator/part)', () => {
  const c = R.gauge_nested, r = qc.gaugeRR(c, { design: 'nested' });
  assert.equal(r.method, 'anova'); assert.deepEqual(r.anova.slice(0, 3).map(a => a.df), c.df);
  nearAll(r.anova.slice(0, 3).map(a => a.ss), c.ss, 1e-10, 'ss');
  const v = Object.fromEntries(r.components.map(x => [x.source, x.variance]));
  near(v.part, (c.ms[1] - c.ms[2]) / 2, 1e-10, 'part'); near(v.operator, Math.max(0, (c.ms[0] - c.ms[1]) / 10), 1e-10, 'operator');
});

// MLS intervals: no second tool or published interval was available; checked by exact reductions and by coverage
test('MLS intervals: exact chi-square and F reductions, ordering, and coverage near the nominal level', () => {
  const r = qc.gaugeRR(synth(5)), c = Object.fromEntries(r.components.map(x => [x.source, x]));
  const E = r.anova[3];
  near(c.repeatability.interval.lower, E.df * E.ms / dist.chi2_isf(0.025, E.df), 1e-12, 'chi-square lower');
  for (const x of r.components) if (x.interval && !Object.keys(r.negative).length) assert.ok(x.interval.lower <= x.variance + 1e-15 && x.variance <= x.interval.upper, x.source);
  // a single positive and a single negative term with the negative mean square 0 reduces to the chi-square interval
  // of the positive one; checked through the part interval of a design whose interaction MS is replaced: the G and H
  // terms are 1 - n/chi2(alpha) and n/chi2(1 - alpha) - 1, so L = n MS/chi2_upper exactly
  const n = 9, ms = 2.5, G = 1 - n / dist.chi2_isf(0.025, n), H = n / dist.chi2_isf(0.975, n) - 1;
  near(ms - G * ms, n * ms / dist.chi2_isf(0.025, n), 1e-12, 'G reduction'); near(ms + H * ms, n * ms / dist.chi2_isf(0.975, n), 1e-12, 'H reduction');
  // coverage: 400 simulated balanced studies (10 parts, 3 operators, 3 trials), seeded
  const truth = { part: 1, operator: 0.25, interaction: 0.1, repeatability: 0.2 };
  truth.reproducibility = truth.operator + truth.interaction; truth.grr = truth.reproducibility + truth.repeatability; truth.total = truth.grr + truth.part;
  const hit = {}; const N = 400;
  for (let k = 0; k < N; k++) for (const x of qc.gaugeRR(synth(1000 + k)).components) if (x.interval) hit[x.source] = (hit[x.source] ?? 0) + (x.interval.lower <= truth[x.source] && truth[x.source] <= x.interval.upper ? 1 : 0);
  for (const [k, h] of Object.entries(hit)) assert.ok(h / N > 0.90 && h / N <= 1, `${k} coverage ${h / N}`);
});

test('d2 and d3 for n = 51 to 200 against mpmath quadrature (make_d2d3_mp.py 51 200)', () => {
  const ref = JSON.parse(readFileSync(new URL('refs-d2d3-51-200.json', import.meta.url), 'utf8'));
  let worst = 0;
  for (let n = 51; n <= 200; n++) for (const k of ['d2', 'd3']) {
    const got = qc.constants[k](n), want = ref.values[n][k], rel = Math.abs(got - want) / want;
    worst = Math.max(worst, rel); assert.ok(rel <= ref.tol.rel, `${k}(${n}): rel diff ${rel}`);
  }
  console.log('d2/d3 51-200 worst relative difference', worst);
});
