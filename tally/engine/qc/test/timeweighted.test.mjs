// CUSUM, EWMA, ARL (row 22.3) and gauge R&R (row 22.7). Reference numbers: refs-tw.json, made by make_refs_tw.R
// (R 4.3.3 with qcc 2.7 for the charts, spc 0.7.2 for ARL, aov and lme4 for gauge R&R; GPL packages as numbers only).
// The individuals series is synthetic (fixed seed in make_refs_tw.R, 20 points at mean 10 then 10 shifted by one sd);
// no book data or printed book values are stored (data rule, 19 November 2026). Hand formulas are marked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { createQc } from '../index.mjs';

const refs = JSON.parse(readFileSync(new URL('refs-tw.json', import.meta.url), 'utf8')).cases;
const qc = createQc({ dist: await load() });
let compared = 0;
const near = (got, want, rel, label) => {
  compared++;
  assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${label}: got ${got}, expected ${want}`);
};
const nearAll = (got, want, rel, label) => { assert.equal(got.length, want.length, label + ' length'); want.forEach((w, i) => near(got[i], w, rel, `${label}[${i}]`)); };
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

test('CUSUM against qcc::cusum (individuals and subgroups of 4, headstart 0 and 2.5)', () => {
  for (const name of ['indiv', 'sub']) for (const hs of [0, 2.5]) {
    const r = refs[`cusum_${name}_hs${hs}`];
    const c = qc.cusum(r.data, { target: r.center, sigma: r.sd, headstart: hs });
    nearAll(c.upper, r.pos, 1e-10, `${name} hs${hs} upper`);
    nearAll(c.lower, r.neg.map(v => -v), 1e-10, `${name} hs${hs} lower`); // qcc prints the lower sum as negative
  }
});

test('CUSUM: first signal, N+ and new-mean estimate (mu0 10, sigma 1, k 0.5, h 5) against the R values from qcc sums', () => {
  const r = refs.cusum_indiv_hs0, s = refs.cusum_indiv_signal, c = qc.cusum(r.data, { target: 10, sigma: 1 });
  assert.equal(c.firstSignal, s.index); assert.equal(c.signalsUpper[0].index, s.index); assert.equal(c.signalsUpper[0].n, s.n); near(c.signalsUpper[0].meanEstimate, s.mean, 1e-10, 'mean estimate');
  assert.equal(c.K, 0.5); assert.equal(c.H, 5); assert.equal(c.signalsLower.length > 0, r.neg.some(v => v < -5));
});

test('EWMA against qcc::ewma (exact time-varying limits; lambda 0.2 L 3 and lambda 0.1 L 2.7)', () => {
  for (const name of ['indiv', 'sub']) for (const l of [0.2, 0.1]) {
    const r = refs[`ewma_${name}_${l}`];
    const e = qc.ewma(r.data, { target: r.center, sigma: r.sd, lambda: r.lambda, L: r.L });
    nearAll(e.values, r.y, 1e-10, `${name} ${l} values`); nearAll(e.lcl, r.lcl, 1e-10, `${name} ${l} lcl`); nearAll(e.ucl, r.ucl, 1e-10, `${name} ${l} ucl`);
  }
});

test('EWMA hand formulas (lambda 0.1, L 2.7): z1 = 0.1 x1 + 0.9 x 10, limits 10 -/+ 0.27 at i = 1, asymptotic UCL 10 + 2.7 sqrt(0.1/1.9)', () => {
  const x = refs.cusum_indiv_hs0.data, e = qc.ewma(x, { target: 10, sigma: 1, lambda: 0.1, L: 2.7 });
  near(e.values[0], 0.1 * x[0] + 9, 1e-12, 'z1'); near(e.lcl[0], 9.73, 1e-12, 'lcl1'); near(e.ucl[0], 10.27, 1e-12, 'ucl1');
  near(e.asymptotic.ucl, 10 + 2.7 * Math.sqrt(0.1 / 1.9), 1e-12, 'asymptotic ucl');
});

test('EWMA with unequal subgroup sizes: exact variance sum, reduces to the closed form when sizes are equal', () => {
  const d = [[1, 2], [2, 3, 4], [3], [2, 2, 2, 2]];
  const e = qc.ewma(d, { target: 2, sigma: 1, lambda: 0.3, L: 3 });
  const n = [2, 3, 1, 4], l = 0.3;
  const v = i => n.slice(0, i + 1).reduce((s, nj, j) => s + l * l * (1 - l) ** (2 * (i - j)) / nj, 0);
  n.forEach((_, i) => near(e.ucl[i], 2 + 3 * Math.sqrt(v(i)), 1e-12, 'unequal ucl ' + i)); // hand formula
  assert.equal(e.asymptotic, null);
});

test('ARL, Shewhart: L 3 gives 1/(2 Phi(-3)) = 370.4; shift 1 sigma gives 43.9', () => {
  near(qc.arl.shewhart().arl, 1 / (2 * 0.0013498980316301), 1e-12, 'L 3'); // Phi(-3)
  near(qc.arl.shewhart({ shift: 1 }).arl, 1 / (0.022750131948179 + 3.16712418331e-5), 1e-11, 'shift 1'); // Phi(-2) + Phi(-4)
  near(qc.arl.shewhart({ shift: 0, sided: 'upper' }).arl, 1 / 0.0013498980316301, 1e-12, 'one-sided');
});

test('ARL, CUSUM against spc::xcusum.arl (k 0.25 to 1, h 3 to 5, shifts 0 to 2, headstart 0 and h/2, one- and two-sided)', () => {
  let worst = 0;
  for (const c of refs.cusum_arl) {
    const a = qc.arl.cusum({ k: c.k, h: c.h, shift: c.shift, headstart: c.headstart });
    const b = qc.arl.cusum({ k: c.k, h: c.h, shift: c.shift, headstart: c.headstart, sided: 'two' });
    near(a.arl, c.one, 1e-5, `one ${JSON.stringify(c)}`); near(b.arl, c.two, 1e-5, `two ${JSON.stringify(c)}`);
    worst = Math.max(worst, Math.abs(a.arl / c.one - 1), Math.abs(b.arl / c.two - 1));
  }
  console.log(`CUSUM ARL worst relative difference ${worst.toExponential(2)}`);
});

test('ARL, CUSUM defaults (k 0.5, two-sided): h 4 and h 5 in control, h 5 at a 1 sigma shift, against spc::xcusum.arl', () => {
  const ref = (h, shift) => refs.cusum_arl.find(c => c.k === 0.5 && c.h === h && c.shift === shift && c.headstart === 0).two;
  near(qc.arl.cusum({ h: 4, sided: 'two' }).arl, ref(4, 0), 1e-5, 'h4'); near(qc.arl.cusum({ h: 5, sided: 'two' }).arl, ref(5, 0), 1e-5, 'h5');
  near(qc.arl.cusum({ h: 5, shift: 1, sided: 'two' }).arl, ref(5, 1), 1e-5, 'h5 shift 1');
});

test('ARL, EWMA against spc::xewma.arl (fixed limits, two-sided)', () => {
  let worst = 0;
  for (const c of refs.ewma_arl) {
    const a = qc.arl.ewma({ lambda: c.lambda, L: c.L, shift: c.shift });
    near(a.arl, c.arl, 1e-5, JSON.stringify(c)); worst = Math.max(worst, Math.abs(a.arl / c.arl - 1));
  }
  console.log(`EWMA ARL worst relative difference ${worst.toExponential(2)}`);
});

test('ARL, EWMA with a start off the target against spc::xewma.arl (hs)', () => {
  for (const c of refs.ewma_arl_start) near(qc.arl.ewma({ lambda: c.lambda, L: c.L, shift: c.shift, start: c.start }).arl, c.arl, 1e-5, JSON.stringify(c));
});

test('CUSUM edge cases: headstart in the mean estimate, unequal sizes, headstart >= h refused', () => {
  const a = qc.cusum([1.5, 1.5, 1.5, 1.5], { target: 0, sigma: 1, headstart: 2.5 }); // C+ = 3.5, 4.5, 5.5: signal at index 2
  assert.equal(a.signalsUpper[0].index, 2); assert.equal(a.signalsUpper[0].n, 3); near(a.signalsUpper[0].meanEstimate, 1.5, 1e-12, 'hs estimate');
  const b = qc.cusum([0, 0, 0, 3, 3], { target: 0, sigma: 1, headstart: 2 }); // C+ 1.5, 1, 0.5, 3, 5.5: run never returns to 0
  assert.equal(b.signalsUpper[0].index, 4); near(b.signalsUpper[0].meanEstimate, 0.5 + (5.5 - 2) / 5, 1e-12, 'hs kept');
  const c = qc.cusum([-3, 3, 3, 3], { target: 0, sigma: 1, headstart: 2 }); // C+ 0 at index 0, so the later run starts from 0
  near(c.signalsUpper[0].meanEstimate, 3, 1e-12, 'run after reset');
  const u = qc.cusum([[5, 6], [7, 8, 9], [9], [9, 10, 9, 10]], { target: 5, sigma: 1 }); // z = 1.5 sqrt2, 3 sqrt3, 4, 9
  near(u.z[1], 3 * Math.sqrt(3), 1e-12, 'z unequal'); assert.equal(u.signalsUpper[0].meanEstimate, null); assert.equal(u.upperData, null);
  assert.equal(qc.cusum([1, 2, 3], { sigma: 1, headstart: 5 }).error, 'parameter_invalid');
});

test('ARL, EWMA: designs lambda 0.1 L 2.814 and lambda 0.25 L 3 (in-control ARL near 500) against spc::xewma.arl', () => {
  for (const c of refs.ewma_arl_design) near(qc.arl.ewma({ lambda: c.lambda, L: c.L }).arl, c.arl, 1e-5, `lambda ${c.lambda}`);
});

const gaugeCase = g => ({ parts: g.parts, operators: g.operators, values: g.values });
const comp = (res, key) => res.components.find(c => c.source === key);

test('Gauge R&R: full ANOVA against aov, interaction kept, components against lme4 REML', () => {
  const g = refs.gauge_int, r = qc.gaugeRR(gaugeCase(g));
  assert.equal(r.pooled, false);
  r.anova.slice(0, 4).forEach((row, i) => { near(row.ss, g.full.ss[i], 1e-10, 'ss ' + i); near(row.ms, g.full.ms[i], 1e-10, 'ms ' + i); assert.equal(row.df, g.full.df[i]); });
  near(r.anova[2].F, g.full.aovF[2], 1e-10, 'F int'); near(r.anova[2].p, g.full.aovP[2], 1e-8, 'p int');
  near(r.anova[0].p, g.full.randomP[0], 1e-8, 'p part'); near(r.anova[1].p, g.full.randomP[1], 1e-8, 'p operator');
  const ms = g.full.ms; // expected mean squares on R's aov mean squares (exact), then lme4 REML (optimiser precision)
  near(comp(r, 'repeatability').variance, ms[3], 1e-10, 'repeat'); near(comp(r, 'interaction').variance, (ms[2] - ms[3]) / 3, 1e-10, 'int');
  near(comp(r, 'operator').variance, (ms[1] - ms[2]) / 30, 1e-10, 'op'); near(comp(r, 'part').variance, (ms[0] - ms[2]) / 9, 1e-10, 'part');
  near(comp(r, 'repeatability').variance, g.reml_full.Residual, 1e-3, 'repeat reml'); near(comp(r, 'interaction').variance, g.reml_full['part:operator'], 1e-3, 'int reml');
  near(comp(r, 'operator').variance, g.reml_full.operator, 1e-3, 'op reml'); near(comp(r, 'part').variance, g.reml_full.part, 1e-3, 'part reml');
});

test('Gauge R&R: interaction p > 0.05 is still kept (TA-G14-21); the pooled analysis, as information, against additive aov and lme4 REML', () => {
  const g = refs.gauge_noint, full = qc.gaugeRR(gaugeCase(g), { tolerance: 20 }), r = { ...full.poolInformation, reduced: full.poolInformation.anova };
  assert.equal(full.pooled, false); assert.equal(r.wouldPool, true); assert.equal(r.label, 'as_minitab_aiag_would_pool');
  near(comp(full, 'interaction').variance, Math.max(0, (g.full.ms[2] - g.full.ms[3]) / 3), 1e-10, 'interaction kept');
  r.reduced.slice(0, 3).forEach((row, i) => { near(row.ss, g.reduced.ss[i], 1e-10, 'ss ' + i); near(row.ms, g.reduced.ms[i], 1e-10, 'ms ' + i); assert.equal(row.df, g.reduced.df[i]); });
  for (const i of [0, 1]) { near(r.reduced[i].F, g.reduced.F[i], 1e-10, 'F ' + i); near(r.reduced[i].p, g.reduced.P[i], 1e-8, 'p ' + i); }
  const ms = g.reduced.ms, vr = ms[2], vo = (ms[1] - ms[2]) / 30, vp = (ms[0] - ms[2]) / 9;
  near(comp(r, 'repeatability').variance, vr, 1e-10, 'repeat'); near(comp(r, 'operator').variance, vo, 1e-10, 'op'); near(comp(r, 'part').variance, vp, 1e-10, 'part');
  near(comp(r, 'repeatability').variance, g.reml_reduced.Residual, 1e-3, 'repeat reml'); near(comp(r, 'operator').variance, g.reml_reduced.operator, 1e-3, 'op reml');
  near(comp(r, 'part').variance, g.reml_reduced.part, 1e-3, 'part reml');
  // derived quantities by their AIAG definitions from the R mean squares
  const grr = vr + vo, tot = grr + vp;
  near(comp(r, 'grr').contribution, 100 * grr / tot, 1e-10, '%contribution'); near(comp(r, 'grr').studyVarPercent, 100 * Math.sqrt(grr / tot), 1e-10, '%study');
  near(comp(r, 'grr').tolerancePercent, 100 * 6 * Math.sqrt(grr) / 20, 1e-10, '%tolerance');
  const f = g.full.ms, fi = Math.max(0, (f[2] - f[3]) / 3), fo = Math.max(0, (f[1] - f[2]) / 30), fp = (f[0] - f[2]) / 9, fg = f[3] + fo + fi; // full model from R mean squares
  near(comp(full, 'part').variance, fp, 1e-10, 'full part'); near(comp(full, 'grr').variance, fg, 1e-10, 'full grr'); near(full.ndcRaw, 1.41 * Math.sqrt(fp / fg), 1e-10, 'ndc raw'); assert.equal(full.ndc, Math.floor(full.ndcRaw));
  assert.equal(qc.gaugeRR(gaugeCase(g), { pool: 'never' }).error, 'parameter_invalid'); // pooling option removed
});

test('Gauge R&R: negative operator component set to 0 and its raw value kept', () => {
  const g = refs.gauge_neg, r = qc.gaugeRR(gaugeCase(g)), ms = g.full.ms;
  near(r.negative.operator, (ms[1] - ms[2]) / (10 * 3), 1e-10, 'raw operator');
  assert.equal(comp(r, 'operator').variance, 0);
  near(comp(r, 'interaction').variance, (ms[2] - ms[3]) / 3, 1e-10, 'interaction');
});

test('Gauge R&R edge cases: no measurement error (sd_GRR 0); pooled information when the interaction is significant', () => {
  const parts = [], operators = [], values = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) { parts.push(i); operators.push(j); values.push(10 + i); }
  const z = qc.gaugeRR({ parts, operators, values });
  assert.equal(z.ndc, null); assert.equal(comp(z, 'grr').studyVarPercent, 0); near(comp(z, 'part').variance, 5 / 3, 1e-12, 'part var'); // var of 10..13
  const g = refs.gauge_int, a = qc.gaugeRR(gaugeCase(g)).poolInformation;
  near(a.anova[0].F, g.reduced.F[0], 1e-10, 'F pooled info'); near(a.anova[1].p, g.reduced.P[1], 1e-8, 'p pooled info');
});

test('bad input gives an error code', () => {
  assert.equal(qc.cusum([1]).error, 'input_invalid');
  assert.equal(qc.cusum([1, 2, 3], { sigma: -1 }).error, 'sigma_invalid');
  assert.equal(qc.ewma([1, 2, 3], { sigma: 1, lambda: 0 }).error, 'parameter_invalid');
  assert.equal(qc.arl.cusum({ headstart: 6 }).error, 'parameter_invalid');
  assert.equal(qc.arl.ewma({ states: 200 }).error, 'parameter_invalid');
  const g = gaugeCase(refs.gauge_int);
  assert.equal(qc.gaugeRR({ ...g, values: g.values.slice(1), parts: g.parts.slice(1), operators: g.operators.slice(1) }).error, 'unbalanced'); // REML only with method 'reml' (TA-G14-21)
  assert.equal(qc.gaugeRR({ parts: [1, 1], operators: [1, 2], values: [1, 2] }).error, 'too_few_levels');
});

test('values compared', () => { console.log(`compared ${compared} values`); assert.ok(compared > 400); });
