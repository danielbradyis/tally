// QC part 5: gauge R&R Average-and-Range method, MLS intervals for the ratios (%GRR, ndc).
// References: refs-qc5.json (make_refs_qc5.R, R 4.3.3 base, synthetic studies from fixed seeds, d2 and d3 by R's
// integrate). No book or package data. Hand formulas are marked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createQc, createGauge } from '../index.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('refs-qc5.json'), 'utf8')).cases;
const dist = await load();
const qc = createQc({ dist });
let compared = 0;
const near = (got, want, rel, label) => { compared++; assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`); };
const comp = (res, key) => res.components.find(c => c.source === key);

test('Average and Range method against make_refs_qc5.R (three synthetic studies; constants by R integrate)', () => {
  for (const [name, c] of Object.entries(R)) {
    const r = qc.gaugeRR({ parts: c.parts, operators: c.operators, values: c.values }, { method: 'averageRange', tolerance: c.tolerance });
    assert.equal(r.method, 'averageRange', name);
    for (const [k, w] of [['rBar', 'rbar'], ['xDiff', 'xdiff'], ['rP', 'rp']]) near(r[k], c[w], 1e-12, `${name} ${k}`);
    for (const k of ['K1', 'K2', 'K3']) near(r[k], c[k], 1e-10, `${name} ${k}`);
    near(comp(r, 'repeatability').sd, c.ev, 1e-10, `${name} EV`); near(comp(r, 'reproducibility').sd, c.av, 1e-10, `${name} AV`);
    near(comp(r, 'grr').sd, c.grr, 1e-10, `${name} GRR`); near(comp(r, 'part').sd, c.pv, 1e-10, `${name} PV`); near(comp(r, 'total').sd, c.tv, 1e-10, `${name} TV`);
    near(comp(r, 'repeatability').studyVarPercent, c.pctEV, 1e-10, `${name} %EV`); near(comp(r, 'reproducibility').studyVarPercent, c.pctAV, 1e-10, `${name} %AV`);
    near(comp(r, 'grr').studyVarPercent, c.pctGRR, 1e-10, `${name} %GRR`); near(comp(r, 'part').studyVarPercent, c.pctPV, 1e-10, `${name} %PV`);
    near(comp(r, 'grr').tolerancePercent, c.pctTolGRR, 1e-10, `${name} %Tol`);
    near(comp(r, 'grr').contribution, c.pctContribGRR, 1e-10, `${name} %Contribution`);
    near(r.ndcRaw, c.ndcRaw, 1e-10, `${name} ndcRaw`); assert.equal(r.ndc, Math.floor(c.ndcRaw), `${name} ndc`);
  }
});

test('Average and Range: closed forms, AV held at 0, refusals', () => {
  const r0 = R.ar_5_2_2, r = qc.gaugeRR({ parts: r0.parts, operators: r0.operators, values: r0.values }, { method: 'averageRange' });
  near(r.K1, Math.sqrt(Math.PI) / 2, 1e-15, 'K1(2) = 1/d2(2) = sqrt(pi)/2'); near(r.K2, Math.SQRT1_2, 1e-15, 'K2(2) = 1/sqrt(E R^2) = 1/sqrt 2'); // hand
  // two operators with identical means: Xdiff 0, so (Xdiff K2)^2 - EV^2/(p r) < 0 and AV = 0 (raw kept)
  const d = { parts: [], operators: [], values: [] };
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) for (let t = 0; t < 2; t++) { d.parts.push(i); d.operators.push(j); d.values.push(10 * i + (t === 0 ? 0.1 : -0.1) * (j === 0 ? 1 : -1)); }
  const z = qc.gaugeRR(d, { method: 'averageRange' });
  assert.equal(z.xDiff, 0); assert.equal(comp(z, 'reproducibility').sd, 0);
  near(z.avNegative, -((0.2 * Math.sqrt(Math.PI) / 2) ** 2) / 8, 1e-12, 'raw AV^2'); // hand: Rbar 0.2, EV = 0.2 K1, p r = 8
  assert.equal(qc.gaugeRR(d, { method: 'averageRange', design: 'nested' }).error, 'parameter_invalid');
  assert.equal(qc.gaugeRR({ parts: d.parts.slice(1), operators: d.operators.slice(1), values: d.values.slice(1) }, { method: 'averageRange' }).error, 'unbalanced');
  assert.equal(qc.gaugeRR(d, { method: 'xbar' }).error, 'parameter_invalid');
});

// ratio interval ends against an R implementation of the Ting et al. bounds on aov mean squares, inverted by uniroot
test('Ratio intervals: theta ends against make_refs_qc5.R (three synthetic studies)', () => {
  for (const [name, c] of Object.entries(R)) {
    const a = qc.gaugeRR({ parts: c.parts, operators: c.operators, values: c.values });
    a.anova.slice(0, 4).forEach((row, i) => near(row.ms, c.ratio.ms[i], 1e-10, `${name} ms ${i}`));
    const t = a.ratioIntervals.theta;
    near(t.lower, c.ratio.lower, 1e-6, `${name} lower`); near(t.upper, c.ratio.upper, 1e-6, `${name} upper`);
    assert.ok(t.lower > 0 && Number.isFinite(t.upper), `${name} ends inside (0, Infinity)`);
  }
});

test('MLS: the upper bound of theta equals minus the lower bound of -theta (G* term among the negative terms)', () => {
  const { mls } = createGauge({ dist });
  const T = (c, ms, df) => ({ c, ms, df });
  const terms = [T(0.1, 5.2, 9), T(-0.3, 0.7, 18), T(-0.05, 1.1, 2), T(-0.4, 0.3, 60)];
  const a = mls(terms, 0.95), b = mls(terms.map(t => T(-t.c, t.ms, t.df)), 0.95);
  near(a.upper, -b.lowerRaw, 1e-13, 'upper = -lower(-theta)'); near(a.lowerRaw, -b.upper, 1e-13, 'lower = -upper(-theta)');
});

// seeded synthetic balanced studies (mulberry32 stream; Box-Muller normals)
const study = (seed, p, o, r, sd) => {
  let s = seed >>> 0;
  const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967296; };
  const g = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
  const pe = Array.from({ length: p }, () => sd.part * g()), oe = Array.from({ length: o }, () => sd.operator * g()), d = { parts: [], operators: [], values: [] };
  for (let i = 0; i < p; i++) for (let j = 0; j < o; j++) { const ie = sd.interaction * g(); for (let t = 0; t < r; t++) { d.parts.push(i); d.operators.push(j); d.values.push(pe[i] + oe[j] + ie + sd.error * g()); } }
  return d;
};

test('Ratio intervals: estimates match the components, monotone transforms of the theta interval', () => {
  const r = qc.gaugeRR(study(77, 10, 3, 3, { part: 1, operator: 0.5, interaction: 0.3, error: 0.45 })), q = r.ratioIntervals, th = q.theta;
  near(th.estimate, comp(r, 'part').variance / comp(r, 'grr').variance, 1e-12, 'theta');
  near(q.grrContribution.estimate, comp(r, 'grr').contribution, 1e-12, '%Contribution'); near(q.grrStudyVarPercent.estimate, comp(r, 'grr').studyVarPercent, 1e-12, '%StudyVar');
  near(q.ndcRaw.estimate, r.ndcRaw, 1e-12, 'ndc');
  assert.ok(th.lower > 0 && th.lower < th.estimate && th.estimate < th.upper && Number.isFinite(th.upper));
  near(q.grrContribution.lower, 100 / (1 + th.upper), 1e-12, 'contribution lower'); near(q.grrContribution.upper, 100 / (1 + th.lower), 1e-12, 'contribution upper');
  near(q.grrStudyVarPercent.lower, 100 / Math.sqrt(1 + th.upper), 1e-12, 'studyVar lower'); near(q.ndcRaw.upper, 1.41 * Math.sqrt(th.upper), 1e-12, 'ndc upper');
  // with 2 parts and a large GRR the lower MLS bound of the part component is negative, so theta's lower end is 0
  const w = qc.gaugeRR(study(3, 2, 2, 2, { part: 0.1, operator: 1, interaction: 0.5, error: 1 })).ratioIntervals;
  assert.equal(w.theta.lower, 0); assert.equal(w.grrContribution.upper, 100); assert.equal(w.ndcRaw.lower, 0);
});

// No second tool or published interval for these ratios is available (open sources); the method is checked by coverage.
test('Ratio intervals: coverage of theta = part/GRR in 4 x 1000 seeded studies (nominal 0.95, each tail 0.025)', () => {
  const cfgs = [[10, 3, 3, { part: 1, operator: 0.5, interaction: Math.sqrt(0.1), error: Math.sqrt(0.2) }], [5, 2, 2, { part: 0.5, operator: 0.3, interaction: 0.2, error: 0.5 }],
    [10, 3, 2, { part: 2, operator: 0.2, interaction: 0, error: 0.3 }], [20, 4, 3, { part: 0.4, operator: 0.4, interaction: 0.3, error: 0.6 }]];
  const N = 1000;
  cfgs.forEach(([p, o, r, sd], c) => {
    const truth = sd.part ** 2 / (sd.operator ** 2 + sd.interaction ** 2 + sd.error ** 2);
    let low = 0, high = 0;
    for (let k = 0; k < N; k++) { const t = qc.gaugeRR(study(90000 + 1000 * c + k, p, o, r, sd)).ratioIntervals.theta; if (truth < t.lower) low++; if (truth > t.upper) high++; }
    console.log(`ratio coverage p ${p} o ${o} r ${r} theta ${truth.toFixed(3)}: below ${low / N}, above ${high / N}, cover ${1 - (low + high) / N}`);
    assert.ok(1 - (low + high) / N >= 0.93 && 1 - (low + high) / N <= 0.985, `coverage config ${c}`);
    assert.ok(low / N <= 0.04 && high / N <= 0.04 && high / N >= 0.01, `tail config ${c}`); // a stuck end would empty its tail
  });
});

test.after(() => console.log(`values compared against references: ${compared}`));
