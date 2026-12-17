// The batch 2 ids at the front door (index.mjs): inhibition, logisticgrowth, hosmerlemeshow. The numbers are the
// engines' (tested against R in ../../nls/test/batch2.test.mjs and ../../glm/test/hosmer-lemeshow.test.mjs); here the
// wiring is checked against the same R cases, and every refusal. Run: node --test engine/results/test/fits.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, META, ALIASES } from '../index.mjs';

const REF = new Map(['../../nls/test/refs-batch2.json', '../../glm/test/refs-batch2.json'].flatMap(f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8')).cases).map(c => [c.id, c]));
const A = await load();
const close = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-9 + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
const enz = id => { const a = REF.get(id).args; return { substrate: a.S, inhibitor: a.I, rate: a.v }; };
const par = (m, name) => m.parameters.find(q => q.name === name);

test('the three ids are registered, with their other spellings', () => {
  for (const id of ['inhibition', 'logisticgrowth', 'hosmerlemeshow']) { assert.equal(META[id].part, 'fits'); assert.equal(META[id].input, 'data'); assert.equal(typeof A[id], 'function'); }
  assert.equal(ALIASES.enzyme_inhibition, 'inhibition'); assert.equal(ALIASES.logistic_growth, 'logisticgrowth'); assert.equal(ALIASES.hosmer_lemeshow, 'hosmerlemeshow');
  assert.deepEqual(A.unavailable, []);
});

for (const id of ['enzymeInhibition.1', 'enzymeInhibition.2']) test(`inhibition, ${id}: four models in R's AIC order with R's estimates, SEs, sigma, AIC and profile limits`, () => {
  const e = REF.get(id).expect, r = A.inhibition(enz(id));
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'inhibition'); assert.equal(r.n, 40); assert.equal(r.best, e.bestByAIC); assert.equal(r.caution, null);
  const order = ['competitive', 'uncompetitive', 'noncompetitive', 'mixed'].sort((a, b) => e[a].AIC - e[b].AIC);
  assert.deepEqual(r.models.map(m => m.model), order);
  for (const m of r.models) {
    const x = e[m.model];
    assert.equal(m.status, 'ok'); assert.equal(m.df, x.df); close(m.sigma, x.sigma, 1e-6, 'sigma'); close(m.rss, x.rss, 1e-6, 'rss'); close(m.aic, x.AIC, 1e-6, 'AIC'); close(m.bic, x.BIC, 1e-6, 'BIC');
    close(m.deltaAic, x.AIC - e[e.bestByAIC].AIC, 1e-6, 'delta AIC');
    assert.deepEqual(m.parameters.map(q => q.name), Object.keys(x.est));
    for (const q of m.parameters) {
      const tol = m.model === 'mixed' ? 1e-4 : 1e-5;
      close(q.estimate, x.est[q.name], tol, `${m.model} ${q.name}`); close(q.se, x.se[q.name], tol, `${m.model} ${q.name} se`);
      assert.ok(q.wald[0] < q.estimate && q.estimate < q.wald[1]);
      if (m.model !== 'mixed') { assert.deepEqual(q.profileState, ['value', 'value']); close(q.profile[0], x.profile95[q.name][0], 1e-3, 'profile lo'); close(q.profile[1], x.profile95[q.name][1], 1e-3, 'profile hi'); assert.equal(q.weak, false); }
      // a limit is a number only when its state says so
      q.profile.forEach((v, k) => assert.equal(v === null, q.profileState[k] !== 'value'));
    }
  }
  const mixed = r.models.find(m => m.model === 'mixed');
  assert.equal(par(mixed, 'alpha').weak, true);
  assert.ok(par(mixed, 'alpha').profileState.includes('open'), 'one side of alpha is open');
  assert.deepEqual(r.warnings, ['best_within_2_aic'], 'mixed is within 2 AIC of the best, and the best has no weak constant');
});

test('logisticgrowth, G3.logisticGrowth.2: A, k, m (R: K, r, tm), SEs, sigma, df, AIC and profile limits as R', () => {
  const c = REF.get('G3.logisticGrowth.2'), e = c.expect, r = A.logisticgrowth({ time: c.args.t, value: c.args.y });
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'logisticgrowth'); assert.equal(r.n, 13); assert.equal(r.df, e.df);
  close(r.sigma, e.sigma, 1e-6, 'sigma'); close(r.aic, e.AIC, 1e-6, 'AIC');
  assert.deepEqual(r.parameters.map(q => q.name), ['A', 'k', 'm']);
  const theirs = { A: 'K', k: 'r', m: 'tm' };
  for (const q of r.parameters) { const nm = theirs[q.name]; close(q.estimate, e.est[nm], 1e-6, nm); close(q.se, e.se[nm], 1e-6, nm + ' se'); close(q.profile[0], e.profile95[nm][0], 1e-4, 'profile lo'); close(q.profile[1], e.profile95[nm][1], 1e-4, 'profile hi'); }
  assert.equal(r.validated, 'reference');
  assert.deepEqual(A.logistic_growth({ time: Float64Array.from(c.args.t), value: c.args.y }).parameters, r.parameters, 'typed arrays are read the same');
});

for (const id of ['hosmerLemeshow.1', 'hosmerLemeshow.2']) test(`hosmerlemeshow, ${id}: chi-squared, df, p and table as ResourceSelection`, () => {
  const c = REF.get(id), e = c.expect.ResourceSelection, r = A.hosmerlemeshow({ outcome: c.args.y, predictors: { dose: c.args.x } }, { groups: c.args.g });
  assert.equal(r.ok, true, r.reason); assert.equal(r.analysis, 'hosmerlemeshow'); assert.equal(r.n, c.expect.n);
  close(r.test.value, e.chisq, 1e-6, 'chi-squared'); assert.equal(r.test.df, e.df); close(r.test.p, e.p, 1e-6, 'p'); assert.equal(r.groups, 10); assert.equal(r.requested, 10);
  assert.deepEqual(r.table.map(t => [t.observed0, t.observed1]), e.observed); assert.deepEqual(r.table.map(t => t.n), e.groupSizes);
  r.table.forEach((t, j) => { close(t.expected0, e.expected[j][0], 1e-6, 'expected 0'); close(t.expected1, e.expected[j][1], 1e-6, 'expected 1'); });
  assert.deepEqual(r.coefficients.map(b => b.name), ['(Intercept)', 'dose']); close(r.coefficients[1].estimate, c.expect.coef.x, 1e-6, 'slope');
  assert.deepEqual(r.warnings, ['assumes_each_value_is_a_separate_unit']);   // no unit named: the fit's own warning (job front-doors-units, 26 Nov 2026)
  assert.deepEqual(A.hosmerlemeshow({ outcome: c.args.y, predictors: { dose: c.args.x } }).test, r.test, '10 groups by default');
});

test('refusals: every invalid input comes back as { ok: false, reason }, never a number and never a throw', () => {
  const S = [1, 2, 4, 1, 2, 4, 1, 2, 4], I = [0, 0, 0, 2, 2, 2, 5, 5, 5], v = [3.3, 5, 6.6, 2.2, 3.6, 5.2, 1.5, 2.6, 4.1];
  const no = (r, reason, an) => { assert.equal(r.ok, false, reason); assert.equal(r.reason, reason); assert.equal(r.analysis, an); assert.equal(r.best, undefined); assert.equal(r.test, undefined); assert.equal(r.parameters, undefined); };
  const inh = (d, o) => A.inhibition(d, o);
  no(inh({ substrate: [0, ...S.slice(1)], inhibitor: I, rate: v }), 'non_positive_substrate', 'inhibition');
  no(inh({ substrate: S.map(x => -x), inhibitor: I, rate: v }), 'non_positive_substrate', 'inhibition');
  no(inh({ substrate: S, inhibitor: I.map(() => 0), rate: v }), 'no_inhibitor_levels', 'inhibition');
  no(inh({ substrate: S, inhibitor: I.map(x => -x), rate: v }), 'negative_inhibitor', 'inhibition');
  no(inh({ substrate: S.map(() => 3), inhibitor: I, rate: v }), 'no_substrate_levels', 'inhibition');
  no(inh({ substrate: [1, 2], inhibitor: [0, 1], rate: [1, 2] }), 'model_not_fitted', 'inhibition');   // every model: too_few_points
  assert.ok(inh({ substrate: [1, 2], inhibitor: [0, 1], rate: [1, 2] }).models.every(m => m.reason === 'too_few_points' && m.aic === null && m.parameters.length === 0));
  no(inh({ substrate: S, inhibitor: I }), 'columns_missing', 'inhibition');
  no(inh(null), 'columns_missing', 'inhibition'); no(inh([S, I, v]), 'columns_missing', 'inhibition');
  no(inh({ substrate: S, inhibitor: I, rate: v.slice(1) }), 'lengths_differ', 'inhibition');
  no(inh({ substrate: S, inhibitor: I, rate: v.map((x, i) => (i === 2 ? null : x)) }), 'missing_values', 'inhibition');
  no(inh({ substrate: S, inhibitor: I, rate: v.map((x, i) => (i === 2 ? NaN : x)) }), 'missing_values', 'inhibition');
  no(inh({ substrate: S.map(String), inhibitor: I, rate: v }), 'values_not_numbers', 'inhibition');
  no(inh({ substrate: S, inhibitor: I, rate: v.map((x, i) => (i === 2 ? Infinity : x)) }), 'values_not_numbers', 'inhibition');
  no(inh({ substrate: S, inhibitor: I, rate: v }, { level: 1 }), 'bad_level', 'inhibition');
  // an inhibitor that does nothing: no model has an answer, and none is called best
  const gS = [], gI = [];
  for (const s of [0.5, 1, 2, 4, 8]) for (const i of [0, 1, 3, 10]) { gS.push(s); gI.push(i); }
  const flat = inh({ substrate: gS, inhibitor: gI, rate: gS.map((s, i) => 10 * s / (2 + s) + 0.05 * Math.sin(7 * i)) });
  no(flat, 'no_model_fitted', 'inhibition'); assert.ok(flat.models.every(m => m.status !== 'ok' && m.aic === null));

  const t = [0, 2, 4, 6, 8, 10, 12], y = [0.05, 0.12, 0.3, 0.6, 0.85, 0.96, 1.0];
  const lg = (d, o) => A.logisticgrowth(d, o);
  no(lg({ time: [1, 2, 3], value: [0.1, 0.5, 0.9] }), 'no_residual_df', 'logisticgrowth');
  no(lg({ time: t }), 'columns_missing', 'logisticgrowth'); no(lg(undefined), 'columns_missing', 'logisticgrowth');
  no(lg({ time: t, value: y.slice(1) }), 'lengths_differ', 'logisticgrowth');
  no(lg({ time: t, value: y.map((x, i) => (i === 1 ? undefined : x)) }), 'missing_values', 'logisticgrowth');
  no(lg({ time: t, value: y.map(String) }), 'values_not_numbers', 'logisticgrowth');
  no(lg({ time: t, value: y }, { level: 'high' }), 'bad_level', 'logisticgrowth');
  assert.equal(lg({ time: t, value: y.map(() => 2) }).ok, false, 'a flat line');
  assert.equal(lg({ time: [], value: [] }).ok, false);
  assert.equal(lg({ time: t, value: y }).ok, true);

  const c = REF.get('hosmerLemeshow.1'), o = c.args.y, x = c.args.x;
  const hl = (d, op) => A.hosmerlemeshow(d, op);
  no(hl({ outcome: o.map(() => 1), predictors: { x } }), 'one_outcome_only', 'hosmerlemeshow');
  no(hl({ outcome: o.map(() => 0), predictors: { x } }), 'one_outcome_only', 'hosmerlemeshow');
  no(hl({ outcome: o.map((q, i) => (i === 0 ? 2 : q)), predictors: { x } }), 'outcome_not_0_1', 'hosmerlemeshow');
  no(hl({ outcome: o.map((q, i) => (i === 0 ? 0.5 : q)), predictors: { x } }), 'outcome_not_0_1', 'hosmerlemeshow');
  no(hl({ outcome: o.map(q => (q ? 'yes' : 'no')), predictors: { x } }), 'values_not_numbers', 'hosmerlemeshow');
  no(hl({ outcome: o, predictors: {} }), 'no_predictors', 'hosmerlemeshow');
  no(hl({ outcome: o }), 'columns_missing', 'hosmerlemeshow'); no(hl({ outcome: o, predictors: [x] }), 'columns_missing', 'hosmerlemeshow'); no(hl(7), 'columns_missing', 'hosmerlemeshow');
  no(hl({ outcome: o, predictors: { x: x.slice(1) } }), 'lengths_differ', 'hosmerlemeshow');
  no(hl({ outcome: o, predictors: { x: x.map((q, i) => (i === 3 ? null : q)) } }), 'missing_values', 'hosmerlemeshow');
  no(hl({ outcome: o.slice(0, 8), predictors: { x: x.slice(0, 8) } }), 'too_few_rows', 'hosmerlemeshow');
  no(hl({ outcome: o, predictors: { x: x.map(q => (q > 0 ? 1 : 0)) } }), 'fewer_than_3_groups', 'hosmerlemeshow');   // two risks only
  for (const groups of [2, 0, 3.5, 'ten']) no(hl({ outcome: o, predictors: { x } }, { groups }), 'bad_groups', 'hosmerlemeshow');
  // a predictor that separates the outcomes perfectly: the logistic fit's own refusal, no test
  const sep = hl({ outcome: x.map(q => (q > 0 ? 1 : 0)), predictors: { x } });
  assert.equal(sep.ok, false); assert.equal(sep.test, undefined); assert.notEqual(sep.reason, 'internal_error', sep.detail);
  // predictor names are the user's: any text is carried through as data, never used as a column key
  const odd = hl({ outcome: o, predictors: { '__proto__x': x, 'y': x.map(q => q * q) } });
  assert.equal(odd.ok, true, odd.reason); assert.deepEqual(odd.coefficients.map(b => b.name), ['(Intercept)', '__proto__x', 'y']);
});

// Review finding (24 Nov 2026): an exact step (R nls: "singular gradient") came back ok with k 35.34, SE 0.44 and
// validated 'reference', although every larger k fits as well. An exact fit has no residual to measure
// uncertainty from, so it is refused: no estimate, SE or interval.
test('an exact fit is refused (exact_fit), never given with an SE: logistic growth step, and inhibition', () => {
  const step = A.logisticgrowth({ time: [0, 2, 4, 6, 8, 10, 12, 14, 16], value: [0, 0, 0, 0, 0, 1, 1, 1, 1] });
  assert.equal(step.ok, false); assert.equal(step.reason, 'exact_fit'); assert.equal(step.parameters, undefined); assert.equal(step.validated, undefined);
  const t = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18], smooth = A.logisticgrowth({ time: t, value: t.map(x => 1.2 / (1 + Math.exp(-0.35 * (x - 9)))) });
  assert.equal(smooth.ok, false); assert.equal(smooth.reason, 'exact_fit');
  const S = [], I = [];
  for (const s of [0.5, 1, 2, 4, 8]) for (const i of [0, 1, 3, 10]) { S.push(s); I.push(i); }
  const r = A.inhibition({ substrate: S, inhibitor: I, rate: S.map((s, k) => 10 * s / (2 * (1 + I[k] / 3) + s)) });
  assert.equal(r.ok, false); assert.equal(r.reason, 'exact_fit'); assert.equal(r.best, undefined);
  for (const m of r.models) { assert.notEqual(m.status, 'ok', m.model); assert.equal(m.aic, null); assert.deepEqual(m.parameters, []); }
  assert.equal(r.models.find(m => m.model === 'competitive').reason, 'exact_fit');
});
test('inhibition: negative rates are refused (non_positive_vmax), never a negative Vmax called ok', () => {
  const a = REF.get('enzymeInhibition.1').args, r = A.inhibition({ substrate: a.S, inhibitor: a.I, rate: a.v.map(x => -x) });
  assert.equal(r.ok, false); assert.equal(r.reason, 'model_not_fitted'); assert.equal(r.failed.length, 4);
  for (const m of r.models) { assert.equal(m.status, 'failed', m.model); assert.equal(m.reason, 'non_positive_vmax'); assert.deepEqual(m.parameters, []); assert.equal(m.aic, null); }
  // a few rates below 0 (noise round a blank) with a positive Vmax are still fitted
  const ok = A.inhibition({ substrate: a.S, inhibitor: a.I, rate: a.v.map((x, i) => (i === 38 ? -0.01 : x)) });
  assert.equal(ok.ok, true, ok.reason);
});
test('inhibition: if any of the four models fails to fit, the analysis is refused and names it (round 2 review)', () => {
  const S = [], I = [];
  for (let d = 0; d < 2; d++) for (const s of [0.5, 1, 2, 4, 8]) for (const i of [0, 1, 3, 10]) { S.push(s); I.push(i); }
  for (const dec of [9, 10]) {
    const r = A.inhibition({ substrate: S, inhibitor: I, rate: S.map((s, k) => Number((10 * s / (2 * (1 + I[k] / 3) + s)).toFixed(dec))) });
    assert.equal(r.ok, false, dec + ' decimals'); assert.equal(r.reason, 'model_not_fitted'); assert.equal(r.best, undefined);
    assert.ok(r.failed.length >= 1 && r.failed.every(x => typeof x.model === 'string' && typeof x.reason === 'string'));
    assert.ok(r.models.every(m => m.aic === null && m.parameters.length === 0));
  }
});
