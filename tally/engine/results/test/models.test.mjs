// models.mjs against R 4.3.3 (car, emmeans, multcomp, drc: fly r-check/output.txt, numbers copied below),
// the exact Dunnett value of r-check/SETTLED.md section 2, the stored nls reference G3.fit4pl.fly.1, and
// statsmodels 0.15.0 / SciPy 1.18.1 (refs-models.json, made by make_refs_models.py). Invented fly data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../results.mjs';

const D = new URL('../../../docs/design/chat-trials/2026-11-17%20Drosophila%20trial%20runs/', import.meta.url);
const csv = f => { const [h, ...r] = readFileSync(new URL(f, D), 'utf8').trim().split('\n').map(l => l.split(','));
  return Object.fromEntries(h.map((k, j) => [k, r.map(x => (x[j] !== '' && !isNaN(+x[j]) ? +x[j] : x[j]))])); };
const tag = f => { const d = csv(f); d.ratio = d.TAG_ug.map((v, i) => v / d.protein_ug[i]); return d; };
const SM = JSON.parse(readFileSync(new URL('./refs-models.json', import.meta.url)));
const FLY = JSON.parse(readFileSync(new URL('../../../docs/research/2026-11-16%20R%20reference%20values/refs-rules.json', import.meta.url))).cases.find(c => c.id === 'G3.fit4pl.fly.1');
const R = await load();
const near = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= rel * Math.max(1e-300, Math.abs(want)), `${what}: ${got} vs ${want}`);
const ex2 = { response: 'ratio', factor: 'genotype', by: 'sex', block: 'batch', log: true, eachLevel: true };
const row = (r, t) => r.test.rows.find(x => x.term === t);

test('two factors, fly 2A: Type III table and each-sex ratios with Holm (R car, emmeans)', () => {
  const r = R.twoWay(tag('ex2a-tag-mutant.csv'), { ...ex2, control: 'w1118-iso' });
  assert.ok(r.ok, r.reason);
  near(row(r, 'genotype').F, 48.1813, 1e-5, 'genotype F'); near(row(r, 'sex').F, 39.9876, 1e-5, 'sex F');
  near(row(r, 'batch').F, 0.1261, 1e-3, 'batch F'); near(r.interaction.p, 0.15583, 1e-4, 'interaction p');
  assert.equal(r.interaction.present, false); assert.equal(r.effect.report, 'simple_effects'); assert.equal(r.effect.reason, 'asked_each_level');
  near(r.test.sigma, 0.1857738, 1e-6, 'sigma');
  const [F, M] = r.effect.contrasts;                     // R prints control minus mutant; here mutant to control
  near(Math.log(F.estimate), 0.5518048, 1e-6, 'F log ratio'); near(Math.log(F.ci[0]), 0.3612166, 1e-6, 'F lo'); near(Math.log(F.ci[1]), 0.7423930, 1e-6, 'F hi');
  near(Math.log(M.estimate), 0.3600150, 1e-6, 'M log ratio'); near(M.se, 0.09288692, 1e-6, 'se'); near(M.p, 0.0006, 0.03, 'M p');
  assert.equal(M.pHolm, M.p); near(F.pHolm, 2 * F.p, 1e-12, 'Holm F');   // Holm across the two sexes
  assert.equal(r.sensitivity.id, 'raw_scale'); assert.equal(r.sensitivity.sameClass, true);
  // Without "a result for each sex" and no interaction: the main effect averaged over sex (R -0.4559099).
  const m = R.twoWay(tag('ex2a-tag-mutant.csv'), { ...ex2, eachLevel: false, control: 'w1118-iso' });
  assert.equal(m.effect.report, 'main_effect'); near(Math.log(m.effect.contrasts[0].estimate), 0.4559099, 1e-6, 'main'); near(m.effect.contrasts[0].se, 0.06568097, 1e-6, 'main se');
});

test('two factors with both parental controls, fly 2B: intersection-union per sex, Holm across sexes (R)', () => {
  const r = R.twoWay(tag('ex2b-tag-rnai.csv'), { ...ex2, line: 'Cg>lipX-RNAi', controls: ['Cg>+', '+>lipX-RNAi'], rule: 'each' });
  assert.ok(r.ok, r.reason);
  near(row(r, 'genotype').F, 9.5960, 1e-4, 'genotype F'); near(r.interaction.F, 1.0773, 1e-4, 'interaction F'); near(r.interaction.p, 0.3537618, 1e-6, 'interaction p');
  const want = { 'F Cg>+': [0.3224444, 0.13577066, 0.5091181, 0.0014], 'F +>lipX-RNAi': [0.2393359, 0.05266218, 0.4260096, 0.0138],
    'M Cg>+': [0.2429711, 0.05629735, 0.4296448, 0.0125], 'M +>lipX-RNAi': [0.0506485, -0.13602520, 0.2373223, 0.5832] };
  for (const c of r.effect.contrasts) {
    const w = want[c.at.sex + ' ' + c.of[1]]; assert.ok(w, JSON.stringify(c.of));
    near(Math.log(c.estimate), w[0], 1e-6, 'est'); near(Math.log(c.ci[0]), w[1], 1e-6, 'lo'); near(Math.log(c.ci[1]), w[2], 1e-6, 'hi'); near(c.p, w[3], 0.04, 'p');
    assert.ok(c.simultaneousCi[0] < c.ci[0] && c.simultaneousCi[1] > c.ci[1], 'Dunnett interval is wider');
  }
  const [F, M] = r.effect.lines;                          // R: IUT p 0.01377456 0.5832086, Holm 0.02754913 0.5832086
  near(F.p, 0.01377456, 1e-6, 'IUT F'); near(M.p, 0.5832086, 1e-6, 'IUT M'); near(F.pHolm, 0.02754913, 1e-6, 'Holm F'); near(M.pHolm, 0.5832086, 1e-6, 'Holm M');
  assert.equal(F.called, true); assert.equal(M.called, false); assert.equal(F.shown, '0.014'); assert.equal(F.pHolmShown, '0.028');
  // Rule 'any': every contrast in one Holm family of 4.
  const a = R.twoWay(tag('ex2b-tag-rnai.csv'), { ...ex2, line: 'Cg>lipX-RNAi', controls: ['Cg>+', '+>lipX-RNAi'], rule: 'any' });
  assert.equal(a.effect.family.size, 4); assert.equal(a.effect.lines, undefined);
});

test('two factors, unequal cells: Type III primary, Type II as the sensitivity analysis (statsmodels)', () => {
  const d = tag('ex2b-tag-rnai.csv'), keep = d.sample.map(s => !SM.unbalanced.drop.includes(s));
  const u = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.filter((_, i) => keep[i])]));
  const r = R.twoWay(u, { ...ex2, line: 'Cg>lipX-RNAi', controls: ['Cg>+', '+>lipX-RNAi'], rule: 'each' });
  assert.ok(r.ok, r.reason); assert.equal(r.checks[1].outcome, 'unequal_cells'); assert.equal(r.sensitivity.id, 'type_2');
  const t = { genotype: 'genotype', sex: 'sex', batch: 'batch', interaction: 'genotype:sex' };
  for (const [k, term] of Object.entries(t)) {
    near(row(r, term).F, SM.unbalanced.type3[k].F, 1e-8, 'III ' + k); near(row(r, term).p, SM.unbalanced.type3[k].p, 1e-7, 'III p ' + k);
    const s = r.sensitivity.result.rows.find(x => x.term === term); near(s.F, SM.unbalanced.type2[k].F, 1e-8, 'II ' + k);
  }
});

test('each of the controls, one factor, Welch per control (SciPy ttest_ind)', () => {
  const d = tag('ex2b-tag-rnai.csv'), names = ['Cg>+', '+>lipX-RNAi', 'Cg>lipX-RNAi'];
  const groups = names.map(nm => ({ name: nm, values: d.ratio.filter((_, i) => d.genotype[i] === nm && d.sex[i] === 'F') }));
  const r = R.eachControl(groups, { line: 2, controls: [0, 1], rule: 'each', log: true });
  assert.ok(r.ok, r.reason);
  r.effect.contrasts.forEach((c, i) => { const w = SM.welchFemales[i];
    near(c.t, w.t, 1e-9, 't'); near(c.df, w.df, 1e-9, 'df'); near(c.p, w.p, 1e-8, 'p'); near(c.estimate, w.ratio, 1e-12, 'ratio'); near(c.ci[0], w.lo, 1e-9, 'lo'); near(c.ci[1], w.hi, 1e-9, 'hi'); });
  near(r.effect.line.p, Math.max(...SM.welchFemales.map(w => w.p)), 1e-8, 'largest p');
  assert.equal(r.effect.line.called, r.effect.line.p < 0.05 && r.effect.line.sameDirection);
  assert.equal(R.eachControl(groups, { line: 2, controls: [0, 2], rule: 'each' }).reason, 'bad_line_or_controls');
  assert.equal(R.eachControl(groups, { line: 2, controls: [0, 1] }).reason, 'bad_rule');
  // Opposite directions are never called, whatever the P values.
  const g2 = [{ name: 'a', values: [1, 1.1, 0.9, 1.05] }, { name: 'b', values: [3, 3.1, 2.9, 3.05] }, { name: 'l', values: [2, 2.1, 1.9, 2.05] }];
  const o = R.eachControl(g2, { line: 2, controls: [0, 1], rule: 'each' }); assert.equal(o.effect.line.sameDirection, false); assert.equal(o.effect.line.called, false);
});

test('dose-response, fly 1: LL4 ED50 with profile interval, Dunnett with the day block, lack of fit, LL3 (R, SETTLED)', () => {
  const d = csv('ex1-climbing.csv'), y = d.trial1.map((v, i) => (v + d.trial2[i] + d.trial3[i]) / (3 * d.flies_tested[i]));
  y.forEach((v, i) => near(v, FLY.inputs.index[i], 1e-12, 'index ' + i));
  const r = R.doseResponse({ dose: d.dose_uM, y, block: d.day });
  assert.ok(r.ok, r.reason); const e = FLY.expect;
  near(r.effect.estimate, e['ED50.est'], 1e-6, 'ED50'); near(r.effect.estimate, 213.7309204, 1e-4, 'ED50 vs drc');
  near(r.effect.ci[0].value, e['profile.ED50.lo'], 1e-5, 'profile lo'); near(r.effect.ci[1].value, e['profile.ED50.hi'], 1e-5, 'profile hi');
  near(r.effect.wald.log[0], 173.2065605, 1e-6, 'Wald log lo (SETTLED 1, nls)'); near(r.effect.wald.log[1], 263.7365245, 1e-6, 'Wald log hi');
  near(r.curve.sigma, 0.1062359, 1e-6, 'residual SD');
  const lof = r.checks.find(c => c.id === 'lack_of_fit'); near(lof.value, 2.5761, 1e-4, 'lack of fit F'); near(lof.p, 0.0880, 1e-3, 'lack of fit p'); assert.deepEqual(lof.df, [2, 42]);
  const t2 = r.comparisons.model.rows; near(t2[0].F, 67.1532, 1e-5, 'dose F'); near(t2[1].F, 4.9138, 1e-4, 'day F');
  near(r.comparisons.critical, 2.616533, 1e-6, 'Dunnett critical (exact, SETTLED 2)');
  const want = [[-0.03704, 0.9094], [-0.13935, 0.0291], [-0.28472], [-0.62778], [-0.63565]];
  r.comparisons.contrasts.forEach((c, i) => { near(c.estimate, want[i][0], 2e-4, 'diff ' + i); near(c.se, 0.04908, 2e-4, 'se');
    if (want[i][1]) assert.ok(Math.abs(c.pDunnett - want[i][1]) < 1e-3, 'p ' + i + ' (multcomp abseps 0.001)'); else assert.ok(c.pDunnett < 0.001); });
  near(r.comparisons.contrasts[1].simultaneousCi[1], -0.01094268869671608, 1e-9, 'sim upper (2.616533 x se)');
  assert.equal(r.comparisons.contrasts[1].pDunnettShown, '0.029');
  const s = r.sensitivity.result; near(s.ed.estimate, 257.2690954, 1e-4, 'LL3 ED50 vs drc'); near(s.sigma, 0.1101271, 1e-5, 'LL3 sigma');
  near(s.checks[0].value, 3.2737, 1e-4, 'LL3 lack of fit');
  assert.equal(r.checks.find(c => c.id === 'ed_within_doses').outcome, 'inside');
  assert.equal(R.doseResponse({ dose: [0, 1, 2], y: [1, 2, 3] }).reason, 'fewer_than_5_doses');
});

test('refusals: hostile or incomplete input gives a reason, never a throw', () => {
  const d = tag('ex2a-tag-mutant.csv');
  assert.equal(R.twoWay(null, ex2).reason, 'bad_columns');
  assert.equal(R.twoWay({ ...d, sex: d.sex.slice(1) }, ex2).reason, 'columns_differ_in_length');
  assert.equal(R.twoWay({ ...d, ratio: d.ratio.map((v, i) => (i ? v : -1)) }, ex2).reason, 'log_needs_positive_values');
  const one = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.filter((_, i) => !(d.genotype[i] === 'lipX[1]' && d.sex[i] === 'M'))]));
  assert.equal(R.twoWay(one, ex2).reason, 'empty_cell');
  assert.equal(R.twoWay(d, { ...ex2, control: 'nope' }).reason, 'bad_control');
  assert.equal(R.twoWay({ ...d, sex: d.sex.map((v, i) => (i ? v : '')) }, ex2).reason, 'missing_values');
  assert.equal(R.doseResponse({ dose: [0, 1, 2, 3, -4], y: [1, 2, 3, 4, 5] }).reason, 'negative_dose');
});

test('two factors, unequal cells, fly 4 (sleep): Type II sensitivity and each-sex differences (R car, emmeans)', () => {
  const d = csv('ex4-sleep-per-fly.csv'), live = d.dead_by_rule.map(v => v === 0);
  const u = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.filter((_, i) => live[i])]));
  const r = R.twoWay(u, { response: 'total_sleep_min', factor: 'genotype', by: 'sex', block: 'monitor', eachLevel: true, control: 'slpX' });
  assert.ok(r.ok, r.reason); assert.equal(r.test.residualDf, 118); near(r.test.sigma, 116.243, 1e-5, 'sigma');
  assert.equal(r.sensitivity.id, 'type_2');
  const s = t => r.sensitivity.result.rows.find(x => x.term === t);
  near(s('genotype').F, 82.8474, 1e-5, 'II genotype'); near(s('sex').F, 73.7246, 1e-5, 'II sex'); near(s('monitor').F, 2.9929, 1e-4, 'II monitor'); near(s('genotype:sex').F, 0.0107, 2e-2, 'II interaction');
  const want = { F: [191.5334, 29.30010, 133.5112, 249.5556], M: [187.2336, 29.54927, 128.7180, 245.7492] };  // w1118 minus slpX
  for (const c of r.effect.contrasts) { const w = want[c.at.sex]; near(c.estimate, w[0], 1e-6, 'diff'); near(c.se, w[1], 1e-6, 'se'); near(c.ci[0], w[2], 1e-6, 'lo'); near(c.ci[1], w[3], 1e-6, 'hi'); }
});

test('dose-response refusals after review: block problems, no replicates, null options', () => {
  const dose = [0, 0, 10, 10, 20, 20, 40, 40, 80, 80], y = [1, 0.95, 0.9, 0.92, 0.7, 0.75, 0.4, 0.45, 0.2, 0.22];
  const one = R.doseResponse({ dose, y, block: dose.map(() => 'a') });
  assert.ok(one.ok && one.comparisons.reason === 'model_not_fitted', JSON.stringify(one.comparisons));
  const al = R.doseResponse({ dose, y, block: dose.map(String) });
  assert.ok(al.ok && al.comparisons.reason === 'block_aliased_with_dose', JSON.stringify(al.comparisons));
  assert.equal(R.doseResponse({ dose, y, block: dose.map((d, i) => (i ? 'a' : null)) }).reason, 'missing_values');
  const nr = R.doseResponse({ dose: [0, 10, 20, 40, 80], y: [1, 0.9, 0.7, 0.4, 0.2] }, null);
  assert.ok(nr.ok, nr.reason); assert.equal(nr.checks.find(c => c.id === 'lack_of_fit').outcome, 'not_computable'); assert.ok(nr.comparisons.reason);
  assert.equal(R.doseResponse({ dose, y, successes: dose.map(() => 5), trials: dose.map(() => 4) }).reason, 'bad_counts');
  assert.ok(R.twoWay(null, null).reason && R.eachControl(null, null).reason);
});

test('dose-response, fly 1: quasi-binomial counts model, t with 41 df (R glm, SETTLED 3)', () => {
  const d = csv('ex1-climbing.csv'), y = d.trial1.map((v, i) => (v + d.trial2[i] + d.trial3[i]) / (3 * d.flies_tested[i]));
  const r = R.doseResponse({ dose: d.dose_uM, y, block: d.day, successes: d.trial1.map((v, i) => v + d.trial2[i] + d.trial3[i]), trials: d.flies_tested.map(f => 3 * f) });
  const q = r.countsModel; assert.equal(q.reference, 't'); assert.equal(q.dfResidual, 41); near(q.dispersion, 1.695818, 2e-6, 'dispersion (R prints 7 figures)');
  const want = [[-0.2247313, 0.3004082, 0.4586777], [-0.7571834, 0.2861801, 0.01150344], [-1.3759768, 0.2783613, 1.346542e-05], [-2.9810368, 0.3090731, 4.192020e-12], [-3.0088318, 0.3103894, 3.626830e-12]];
  q.contrasts.forEach((c, i) => { near(c.estimate, want[i][0], 1e-6, 'b'); near(c.se, want[i][1], 1e-6, 'se'); near(c.p, want[i][2], 1e-5, 'p'); });
  assert.equal(q.contrasts[0].shown, '0.46'); assert.equal(q.contrasts[1].shown, '0.012');
});

test('dose-response: a non-identifiable curve (no upper plateau) is shown flagged, with no ED and no interval', () => {
  const dose = [0, 0, 0, 0.3, 0.3, 0.3, 1, 1, 1, 3, 3, 3, 10, 10, 10, 30, 30, 30, 100, 100, 100];
  const y = [10.4, 9.7, 10.1, 11.14, 11.84, 11.94, 12.9, 13.5, 12.8, 15.3, 14.8, 15.5, 19.69, 19.19, 19.49, 26.83, 26.23, 26.33, 40.3, 39.6, 40.1];
  const r = R.doseResponse({ dose, y });
  assert.equal(r.ok, true);
  assert.equal(r.curve.status, 'boundary'); assert.equal(r.curve.reportable, false); assert.equal(r.curve.reason, 'curve_not_identifiable');
  assert.equal(r.curve.identifiability.kind, 'runaway'); assert.equal(r.curve.validated, 'selfOnly');
  assert.ok(r.curve.information.estimates.e > 1000 * 100); assert.equal(r.curve.estimates, undefined);
  assert.equal(r.curve.ed.estimate, null); assert.equal(r.curve.ed.ci, undefined);
  assert.deepEqual(r.effect, { kind: 'ed', estimate: null, reason: 'curve_not_identifiable' });
  assert.equal(r.checks.find(c => c.id === 'ed_within_doses').outcome, 'not_computable');
  assert.ok(r.comparisons.contrasts.length === 6); // Dunnett against dose 0 does not depend on the curve
});
