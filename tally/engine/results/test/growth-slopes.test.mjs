// growth (results/mixed.mjs): the slope per subject is fitted by default (QUESTIONS.md 19 November 2026, "growth: subject
// slopes by default"). Against R: refs-growth-slopes.json from make_refs_growth_slopes.R (R 4.3.3, lme4 1.1-35.1,
// pbkrtest 0.5.2 KRmodcomp, emmeans 1.10.0 with Kenward-Roger df). The simulation behind the rule: growth-slopes-sim.json.
// Run: node --test test/growth-slopes.test.mjs (from tally/engine/results).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const G = read('./refs-growth-slopes.json'), RM = read('./refs-mixed.json'), SIM = read('./growth-slopes-sim.json');
const A = await load();
const O = { response: 'y', group: 'g', time: 't', subject: 's' };
const CAUTION = [{ id: 'subject_slopes_not_modelled', on: 'test' }, { id: 'subject_slopes_not_modelled', on: 'effect' }];

function check(label, r, ref, { log = false, ctl }) {
  const miss = [], near = (name, got, want, rel = 1e-5, abs = 1e-8) => { if (!(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want))) miss.push(`${label} ${name}: got ${got}, expected ${want}`); };
  assert.equal(r.ok, true, r.reason);
  near('F', r.test.value, ref.interaction.F); near('ddf', r.test.df[1], ref.interaction.ddf); near('p', r.test.p, ref.interaction.p); assert.equal(r.test.df[0], ref.interaction.ndf); assert.equal(r.test.method, 'kenward-roger');
  ref.emm.g.forEach((g, i) => { const e = r.emmeans.find(x => x.group === g && x.time === String(Number(ref.emm.t[i]))), tag = `emm ${g}@${ref.emm.t[i]}`;
    near(tag, log ? e.logEstimate : e.estimate, ref.emm.est[i]); near(tag + ' se', log ? e.seLog : e.se, ref.emm.se[i]); near(tag + ' df', e.df, ref.emm.df[i]); });
  const tf = v => (log ? Math.exp(v) : v);
  ref.con.contrast.forEach((c, i) => { const tm = String(Number(ref.con.t[i])), q = r.effect.pairs.find(x => x.groups[0] === c.split(' - ')[0] && x.groups[1] === ctl && x.time === tm), tag = `${c}@${tm}`;
    near(tag, q.estimate, tf(ref.con.est[i])); near(tag + ' se', log ? q.seLog : q.se, ref.con.se[i]); near(tag + ' df', q.df, ref.con.df[i]); near(tag + ' lo', q.ci[0], tf(ref.con.lo[i])); near(tag + ' hi', q.ci[1], tf(ref.con.hi[i]));
    near(tag + ' p', q.p, ref.con.p[i]); near(tag + ' pHolm', q.pHolm, ref.con.pHolm[i]); });
  near('sigma2', r.varianceComponents[r.varianceComponents.length - 1].variance, ref.sigma2); near('logLik', r.fit.logLik, ref.logLik, 1e-7);
  assert.deepEqual(miss, []);
}
const CASES = [['A', RM.A.data, { ...O, covariates: ['start'] }, 'chow'], ['Aplain', RM.A.data, O, 'chow'], ['Alog', RM.A.data, { ...O, log: true }, 'chow'], ['C', RM.C.data, O, 'x'], ['D', G.D.data, O, 'ctl']];

test('growth with no slope option fits the slope per subject: R lmer (1 + time | subject) with Kenward-Roger, five cases', () => {
  for (const [k, data, o, ctl] of CASES) {
    const r = A.growth(data, o);
    check(k + ' default', r, G[k].slope, { log: !!o.log, ctl });
    assert.equal(r.model.random, 'intercept_and_slope_per_subject'); assert.equal(r.model.covariance, 'unstructured'); assert.equal(r.model.slope, 'default'); assert.equal(r.model.slopeLeftOut, null);
    assert.equal(r.cautions, undefined);
    assert.ok(r.varianceComponents.some(c => c.effect === 'slope'));
  }
  // lost readings, uneven times and unequal groups (D): the slope fit is not singular there, in R or here
  assert.equal(G.D.slope.singular, false); assert.equal(A.growth(G.D.data, O).fit.singular, false);
});

test('a singular slope fit is kept, not swapped for the intercept model (A: R calls it singular too)', () => {
  assert.equal(G.A.slope.singular, true);
  const r = A.growth(RM.A.data, { ...O, covariates: ['start'] });
  assert.equal(r.fit.singular, true); assert.equal(r.model.slope, 'default');
  assert.ok(Math.abs(r.test.p - G.A.slope.interaction.p) < 1e-6); assert.ok(Math.abs(r.test.p - G.A.intercept.interaction.p) > 0.02);
  assert.notEqual(r.checks.find(c => c.id === 'variance_at_zero').outcome, 'none');
});

test('the default and `slope: true` give the same numbers; `slope: true` still refuses where the slope cannot be had', () => {
  const d = A.growth(G.D.data, O), t = A.growth(G.D.data, { ...O, slope: true });
  assert.equal(t.model.slope, 'asked'); assert.equal(d.test.p, t.test.p); assert.deepEqual(d.effect.pairs.map(q => q.p), t.effect.pairs.map(q => q.p)); assert.deepEqual(d.emmeans, t.emmeans);
  const lab = { ...G.D.data, t: G.D.data.t.map(v => 'day' + v) };
  assert.equal(A.growth(lab, { ...O, slope: true }).reason, 'slope_needs_numeric_times');
  const two = keep(G.D.data, i => G.D.data.t[i] < 2);
  assert.equal(A.growth(two, { ...O, slope: true }).reason, 'slope_needs_3_times');
  for (const bad of ['yes', 1, 0, {}]) assert.equal(A.growth(G.D.data, { ...O, slope: bad }).reason, 'bad_slope_option');
  assert.equal(A.growth(G.D.data, { ...O, slope: null }).model.slope, 'default');
  // '1e3' and '0x10' are labels, not times
  assert.equal(A.growth({ ...G.D.data, t: G.D.data.t.map(v => v + 'e0') }, { ...O, slope: true }).reason, 'slope_needs_numeric_times');
});

function keep(data, f) { const idx = data.y.map((_, i) => i).filter(f); return Object.fromEntries(Object.keys(data).map(k => [k, idx.map(i => data[k][i])])); }

test('`slope: false` is the intercept model (R lmer (1 | subject)), named, with the caution', () => {
  for (const [k, data, o, ctl] of CASES) {
    const r = A.growth(data, { ...o, slope: false });
    check(k + ' intercept', r, G[k].intercept, { log: !!o.log, ctl });
    assert.equal(r.model.random, 'intercept_per_subject'); assert.equal(r.model.slope, 'left_out'); assert.deepEqual(r.model.slopeLeftOut, { reason: 'off_by_option' });
    assert.deepEqual(r.cautions, CAUTION); assert.ok(!r.varianceComponents.some(c => c.effect === 'slope'));
  }
});

test('where the slope cannot be fitted the intercept model is used and the object says why', () => {
  // two times: the intercept model is the whole model, so no caution
  const two = keep(G.D.data, i => G.D.data.t[i] < 2), r2 = A.growth(two, O);
  assert.equal(r2.ok, true); assert.deepEqual(r2.model.slopeLeftOut, { reason: 'fewer_than_3_times' }); assert.equal(r2.model.slope, 'left_out'); assert.equal(r2.cautions, undefined);
  assert.equal(r2.test.p, A.growth(two, { ...O, slope: false }).test.p);
  // time labels that are not numbers: no slope can be taken over them
  const lab = { ...G.D.data, t: G.D.data.t.map(v => 'day' + v) }, rl = A.growth(lab, { ...O, times: [0, 1, 2, 4, 8].map(v => 'day' + v) });
  assert.equal(rl.ok, true); assert.deepEqual(rl.model.slopeLeftOut, { reason: 'times_not_numbers' }); assert.deepEqual(rl.cautions, CAUTION);
  assert.ok(Math.abs(rl.test.p - G.D.intercept.interaction.p) < 1e-6);
  // every subject read at two of three times: the slope model is refused by the engine, the intercept model fitted
  const y = [], g = [], t = [], s = [];
  for (let j = 0; j < 2; j++) for (let i = 0; i < 6; i++) for (let v = 0; v < 3; v++) if (v !== i % 3) { y.push(10 + 0.5 * v + Math.sin(3 * j + 7 * i + 1.3 * v) + 0.4 * Math.cos(5 * i * (v + 1) + j)); g.push('g' + j); t.push(v); s.push('s' + j + '_' + i); }
  const rf = A.growth({ y, g, t, s }, O);
  assert.equal(rf.ok, true); assert.deepEqual(rf.model.slopeLeftOut, { reason: 'slope_model_not_fitted', engineReason: 'too-few-rows-per-level' }); assert.equal(rf.model.random, 'intercept_per_subject');
  assert.deepEqual(rf.cautions, CAUTION); assert.equal(rf.test.p, A.growth({ y, g, t, s }, { ...O, slope: false }).test.p);
  assert.equal(A.growth({ y, g, t, s }, { ...O, slope: true }).reason, 'model_not_fitted');
  // two subjects a group, three times: Kenward-Roger cannot test the slope model, and its Satterthwaite fallback is not used
  const q = { y: [], g: [], t: [], s: [] };
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) for (let v = 0; v < 3; v++) { q.y.push(10 + 0.5 * v + Math.sin(3 * j + 7 * i + 1.3 * v) + 0.4 * Math.cos(5 * i * (v + 1) + j)); q.g.push('g' + j); q.t.push(v); q.s.push('s' + j + '_' + i); }
  const rk = A.growth(q, O);
  assert.deepEqual(rk.model.slopeLeftOut, { reason: 'slope_test_not_kenward_roger', engineReason: 'df-not-finite-or-not-positive' }); assert.equal(rk.test.method, 'kenward-roger'); assert.equal(rk.dfFallback, null);
  assert.deepEqual(rk.cautions, CAUTION); assert.equal(rk.test.p, A.growth(q, { ...O, slope: false }).test.p);
  const ra = A.growth(q, { ...O, slope: true }); assert.equal(ra.model.slope, 'asked'); assert.equal(ra.test.method, 'satterthwaite'); assert.equal(ra.test.fallback.from, 'kenward-roger');
  // on logs the fixed sensitivity (raw scale) follows the same rule
  const lg = A.loggrowth(RM.A.data, O); assert.equal(lg.model.slope, 'default'); assert.equal(lg.sensitivity.id, 'raw_scale'); assert.equal(lg.sensitivity.result.slope, 'default'); assert.equal(lg.sensitivity.result.slopeLeftOut, null);
  assert.ok(Math.abs(lg.sensitivity.result.test.p - G.Aplain.slope.interaction.p) < 1e-6);
});

// Deliberate error: fixed invented data (no random generator) in which subjects change at their own rates (six a group,
// five times). The intercept model, the default before this change, calls the interaction; the default now does not.
test('deliberate error: subjects with their own slopes, intercept model rejects, the default does not', () => {
  // the rate of each subject: SD about 0.22 a time in both groups, the second group 0.35 higher on average by chance of who is in it
  const rate = [[0.3, -0.3, 0.0, 0.2, -0.2, 0.0], [0.55, 0.05, 0.35, 0.65, 0.15, 0.35]], y = [], g = [], t = [], s = [];
  for (let j = 0; j < 2; j++) for (let i = 0; i < 6; i++) for (let v = 0; v < 5; v++) { y.push(+(10 + 0.5 * v + Math.cos(3 * i + j) + rate[j][i] * v + 0.25 * Math.sin(11 * i + 5 * v + 3 * j)).toFixed(3)); g.push('g' + j); t.push(v); s.push('s' + j + '_' + i); }
  const d = A.growth({ y, g, t, s }, O), n = A.growth({ y, g, t, s }, { ...O, slope: false });
  assert.ok(n.test.p < 0.03, `intercept model P ${n.test.p}`); assert.ok(d.test.p > 0.2, `default P ${d.test.p}`);
  assert.equal(d.model.slope, 'default'); assert.equal(d.cautions, undefined); assert.deepEqual(n.cautions, CAUTION);
});

test('the simulation file behind the rule: the default holds the line, the intercept model and the other rules do not', () => {
  assert.equal(SIM.made, 'growth-slopes-sim.mjs'); assert.ok(SIM.sets >= 2000);
  const nul = SIM.cells.filter(c => !c.power);
  assert.ok(nul.length >= 100 && nul.every(c => c.sets >= 1950));
  // every null cell of the default, judged on its rerun where it had one (as cluster-audit.mjs: a cell at or above 0.055 is run again)
  for (const c of nul) { const v = c.rerun ? c.rerun.reject.slope : c.reject.slope; assert.ok(v < 0.055 || (c.rerun && c.rerun.lower.slope <= 0.055 && v < 0.06), `cell ${c.cell}: ${v}`); }
  assert.ok(Math.max(...nul.map(c => c.reject.int)) > 0.08);
  for (const r of ['slopeNS', 'pre05', 'pre20', 'cr2']) assert.ok(nul.filter(c => c.reject[r] >= 0.06).length >= 3, r);
});
