// results/mixed.mjs `holders` when the holder counts differ: Welch's t on holder means (`unequalVariance`) against
// R t.test (refs-holders-hetero.json from make_refs_holders_hetero.R, R 4.3.3), and the rule that the main result is
// the one of Welch and the model with the larger P, its interval the span of the two intervals. Numbers only. Invented, seeded data.
// Run: node --test test/holders-hetero.test.mjs (from tally/engine/results).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../mixed.mjs';

const R = JSON.parse(readFileSync(new URL('./refs-holders-hetero.json', import.meta.url), 'utf8'));
const RM = JSON.parse(readFileSync(new URL('./refs-mixed.json', import.meta.url), 'utf8'));
const M = await load();
const O = { response: 'y', group: 'g', holder: 'h' };
const near = (name, got, want, rel = 1e-6) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-9 + rel * Math.abs(want), `${name}: got ${got}, expected ${want}`);
// the main result is a copy of the block with the larger P, and the route names it
function mainIsLargerP(r) {
  const w = r.unequalVariance, m = r.equalVariance, pick = m.test.p > w.test.p ? m : w;
  const span = [Math.min(w.effect.ci[0], m.effect.ci[0]), Math.max(w.effect.ci[1], m.effect.ci[1])], nul = r.effect.kind === 'ratio' ? 1 : 0;
  assert.deepEqual(r.test, pick.test); assert.deepEqual(r.effect, { ...pick.effect, ci: span, ciMethod: 'span_of_model_and_welch_intervals' });
  assert.equal(span[0] > nul || span[1] < nul, r.test.p < 0.05);   // the span leaves out the null exactly when both P are below 0.05
  assert.equal(r.resultClass, span[0] > nul || span[1] < nul ? 'C0_difference' : 'C0_inconclusive');
  assert.equal(r.model.route, pick === w ? 'welch_on_holder_means' : 'model'); assert.equal(r.model.routeReason, 'holder_counts_differ_larger_p');
  assert.ok(r.test.p >= w.test.p && r.test.p >= m.test.p);
  return pick === w ? 'welch' : 'model';
}
const routes = [];

for (const id of ['H1', 'H2', 'H3']) test(`${id}: holder counts differ, Welch on holder means as R t.test (raw and log); main is the larger P`, () => {
  const { data, ref, refLog } = R[id];
  const r = M.holders(data, O), w = r.unequalVariance;
  assert.equal(r.ok, true, r.reason); routes.push(mainIsLargerP(r));
  assert.deepEqual(r.counts.holdersByGroup, ref.holders); assert.equal(w.test.method, 'welch'); assert.equal(w.effect.method, 'welch_t_on_holder_means');
  near('estimate', w.effect.estimate, ref.estimate); near('se', w.effect.se, ref.se); near('t', w.test.value, ref.t); near('df', w.test.df, ref.df); near('p', w.test.p, ref.p);
  near('lo', w.effect.ci[0], ref.ci[0]); near('hi', w.effect.ci[1], ref.ci[1]);
  r.holderMeans.forEach((h, j) => { near('mean ' + j, h.mean, ref.means[j]); near('sd ' + j, h.sd, ref.sds[j]); assert.equal(h.holders, ref.holders[j]); });
  assert.equal(w.resultClass, ref.ci[0] > 0 || ref.ci[1] < 0 ? 'C0_difference' : 'C0_inconclusive');
  const c = r.checks.find(x => x.id === 'holder_counts'); assert.equal(c.outcome, 'differ'); assert.equal(c.switchesTest, true);
  // the model result is kept, and is what the option `holderVariance: 'equal'` gives as the main result
  const eq = M.holders(data, { ...O, holderVariance: 'equal' });
  assert.equal(eq.model.route, 'model'); assert.equal(eq.model.routeReason, null); assert.equal(eq.equalVariance, undefined); assert.equal(eq.unequalVariance, undefined); assert.equal(eq.test.method, 'kenward-roger');
  assert.deepEqual(r.equalVariance, { effect: eq.effect, test: eq.test, resultClass: eq.resultClass });
  assert.equal(eq.checks.find(x => x.id === 'holder_counts').outcome, 'differ_model_kept_by_option');
  assert.deepEqual(r.emmeans, eq.emmeans); assert.deepEqual(r.varianceComponents, eq.varianceComponents);
  const lg = M.holders(data, { ...O, log: true }), lw = lg.unequalVariance;
  routes.push(mainIsLargerP(lg));
  assert.equal(lw.effect.kind, 'ratio'); assert.equal(lw.effect.method, 'welch_t_on_holder_means_of_natural_logs');
  near('log estimate', lw.effect.estimate, Math.exp(refLog.estimate)); near('seLog', lw.effect.seLog, refLog.se); near('log t', lw.test.value, refLog.t); near('log df', lw.test.df, refLog.df);
  near('log p', lw.test.p, refLog.p); near('log lo', lw.effect.ci[0], Math.exp(refLog.ci[0])); near('log hi', lw.effect.ci[1], Math.exp(refLog.ci[1]));
  lg.holderMeans.forEach((h, j) => { near('gm ' + j, h.mean, Math.exp(refLog.means[j])); near('sdLog ' + j, h.sdLog, refLog.sds[j]); });
  assert.equal(lg.sensitivity.id, 'raw_scale'); assert.deepEqual(lg.sensitivity.result.test, r.test);
});

test('both routes are met as the main result in the reference cases', () => {
  assert.ok(routes.includes('welch') && routes.includes('model'), routes.join(','));
});

test('the rule is entered only for two groups between holders, no covariates, counts that differ', () => {
  const D = M.holders(RM.D.data, O);   // 6 and 6 holders: the model, as before
  assert.equal(D.model.route, 'model'); assert.equal(D.model.routeReason, null); assert.equal(D.equalVariance, undefined); assert.equal(D.unequalVariance, undefined); assert.equal(D.holderMeans, undefined);
  assert.equal(D.test.method, 'kenward-roger'); assert.equal(D.checks.find(x => x.id === 'holder_counts').outcome, 'equal');
  near('D unchanged', D.test.value ** 2, RM.D.ref.F.F, 1e-5);
  const E = M.holders(RM.E.data, { ...O, control: 'veh' });   // three groups
  assert.equal(E.model.route, 'model'); assert.equal(E.unequalVariance, undefined); assert.equal(E.checks.some(x => x.id === 'holder_counts'), false);
  const d = R.H1.data, x = d.y.map((_, i) => (i * 7) % 5);   // a covariate: the model
  const cv = M.holders({ ...d, x }, { ...O, covariates: ['x'] });
  assert.equal(cv.ok, true, cv.reason); assert.equal(cv.model.route, 'model'); assert.equal(cv.unequalVariance, undefined); assert.equal(cv.test.method, 'kenward-roger');
  // group varies inside holders (each holder holds both groups): the model
  const wi = M.holders({ y: d.y, h: d.h, g: d.y.map((_, i) => (i % 2 ? 'drug' : 'ctrl')) }, O);
  assert.equal(wi.model.design, 'group_within_holders'); assert.equal(wi.model.route, 'model'); assert.equal(wi.unequalVariance, undefined);
  assert.equal(M.holders(d, { ...O, holderVariance: 'unequal' }).reason, 'bad_holder_variance');
});

test('holder means equal to rounding inside each group: no Welch result (no t of 1e15), the model result stays', () => {
  const d = { y: [0.1, 0.3, 0.2, 0.2, 0.7, 0.5, 0.6, 0.6, 0.4, 0.8], g: ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'B', 'B'], h: ['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd', 'e', 'e'] };
  for (const k of [1, 10, 1e-6, 1e6]) { const r = M.holders({ ...d, y: d.y.map(v => v * k) }, O);
    assert.equal(r.ok, true, r.reason); assert.equal(r.model.route, 'model'); assert.equal(r.unequalVariance, undefined); assert.equal(r.test.method, 'kenward-roger'); assert.ok(Math.abs(r.test.value) < 100);
    assert.equal(r.checks.find(x => x.id === 'holder_counts').outcome, 'differ_no_spread_between_holder_means'); }
});

test('order, control, the df option and sesoi with the rule', () => {
  const { data, ref } = R.H1, r = M.holders(data, O);
  const c = M.holders(data, { ...O, control: 'drug' });   // two groups: control does not reorder
  assert.deepEqual(c.effect, r.effect); assert.equal(c.resultClass, r.resultClass); assert.deepEqual(c.unequalVariance, r.unequalVariance); assert.deepEqual(c.holderMeans, r.holderMeans);
  const f = M.holders(data, { ...O, order: ['drug', 'ctrl'] }), fw = f.unequalVariance;
  mainIsLargerP(f); assert.deepEqual(f.groups.map(g => g.name), ['drug', 'ctrl']); assert.deepEqual(f.holderMeans.map(g => g.group), ['drug', 'ctrl']);
  near('flipped estimate', fw.effect.estimate, -ref.estimate); near('flipped lo', fw.effect.ci[0], -ref.ci[1]); near('flipped t', fw.test.value, -ref.t); near('flipped p', fw.test.p, ref.p);
  assert.equal(Math.sign(f.equalVariance.effect.estimate), Math.sign(fw.effect.estimate));
  const s = M.holders(data, { ...O, df: 'satterthwaite' });   // the df option is the model's: the Welch block is the same
  assert.deepEqual(s.unequalVariance, r.unequalVariance); assert.equal(s.equalVariance.test.method, 'satterthwaite'); mainIsLargerP(s);
  const lg = M.holders(data, { ...O, log: true, sesoi: 1.2 }), le = M.holders(data, { ...O, log: true, sesoi: 1.2, holderVariance: 'equal' });
  assert.equal(typeof lg.resultClass, 'string'); assert.equal(typeof lg.unequalVariance.resultClass, 'string'); assert.equal(typeof lg.sensitivity.sameClass, 'boolean');
  assert.equal(le.model.route, 'model'); assert.deepEqual(lg.equalVariance.effect, le.effect); assert.equal(le.sensitivity.result.test.method, 'kenward-roger');
});

test('real spread at any scale or offset enters the rule (the rounding guard does not block it)', () => {
  const y = [1.1, 1.3, 2.2, 2.0, 3.7, 3.5, 2.6, 2.8, 4.4, 4.8], g = ['A', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'B', 'B'], h = ['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd', 'e', 'e'];
  const t0 = M.holders({ y, g, h }, O).unequalVariance.test.value;
  for (const f of [v => v * 1e-6, v => v * 1e-12, v => v * 1e9, v => v + 1e6, v => v * 0.01 + 1e9]) { const r = M.holders({ y: y.map(f), g, h }, O);
    if (!r.ok) continue;   // the model itself can fail at a huge offset; when it fits, Welch must be there
    near('t', r.unequalVariance.test.value, t0, 1e-4); }   // 1e-4: rounding of the values themselves at an offset of 1e9
  assert.equal(M.holders({ y: y.map(v => v * 0.01 + 1e9), g, h }, O).ok, true);
});
