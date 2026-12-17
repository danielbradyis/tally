// results/mixed.mjs (growth, holders) against R: refs-mixed.json from make_refs_mixed.R (R 4.3.3, lme4 1.1-35.1,
// pbkrtest 0.5.2 KRmodcomp, emmeans 1.10.0 with Kenward-Roger df, shapiro.test on resid(), and the dense-matrix
// REML profile of mixed/test/make-r-refs.R). Numbers only, no code taken. Invented, seeded data.
// Run: node --test test/mixed.test.mjs (from tally/engine/results).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../mixed.mjs';

const R = JSON.parse(readFileSync(new URL('./refs-mixed.json', import.meta.url), 'utf8'));
const M = await load();
let total = 0;
function checker(label) {
  const miss = []; let n = 0;
  const near = (name, got, want, rel = 1e-6, abs = 1e-9) => { n++; if (!(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want))) miss.push(`${label} ${name}: got ${got}, expected ${want}`); };
  return { near, done: () => { total += n; assert.deepEqual(miss, []); return n; } };
}
const rowsOf = d => d.y.map((_, i) => Object.fromEntries(Object.keys(d).map(k => [k, d[k][i]])));
const colsOf = rows => Object.fromEntries(Object.keys(rows[0]).map(k => [k, rows.map(r => r[k])]));

// Growth: emmeans and contrasts matched by (group, time) names; tolerances: estimates 1e-6, KR df 1e-5.
function checkGrowth(k, r, ref, { log = false, ctl }) {
  assert.equal(r.ok, true, r.reason);
  k.near('interaction F', r.test.value, ref.interaction.F, 1e-5); k.near('interaction ddf', r.test.df[1], ref.interaction.ddf, 1e-5);
  k.near('interaction p', r.test.p, ref.interaction.p, 1e-5); assert.equal(r.test.df[0], ref.interaction.ndf); assert.equal(r.test.method, 'kenward-roger');
  ref.emm.g.forEach((g, i) => {
    const e = r.emmeans.find(x => x.group === g && x.time === String(Number(ref.emm.t[i]))), tag = `emm ${g}@${ref.emm.t[i]}`;
    if (log) { k.near(tag + ' log', e.logEstimate, ref.emm.est[i]); k.near(tag + ' seLog', e.seLog, ref.emm.se[i]); k.near(tag + ' gm lo', e.ci[0], Math.exp(ref.emm.lo[i]), 1e-5); }
    else { k.near(tag, e.estimate, ref.emm.est[i]); k.near(tag + ' se', e.se, ref.emm.se[i]); k.near(tag + ' lo', e.ci[0], ref.emm.lo[i], 1e-5); k.near(tag + ' hi', e.ci[1], ref.emm.hi[i], 1e-5); }
    k.near(tag + ' df', e.df, ref.emm.df[i], 1e-5);
  });
  ref.con.contrast.forEach((c, i) => {
    const g = c.split(' - ')[0], tm = String(Number(ref.con.t[i])), q = r.effect.pairs.find(x => x.groups[0] === g && x.groups[1] === ctl && x.time === tm), tag = `${c}@${tm}`;
    const tf = v => (log ? Math.exp(v) : v);
    k.near(tag + ' est', q.estimate, tf(ref.con.est[i])); k.near(tag + ' se', log ? q.seLog : q.se, ref.con.se[i]); k.near(tag + ' df', q.df, ref.con.df[i], 1e-5);
    k.near(tag + ' lo', q.ci[0], tf(ref.con.lo[i]), 1e-5); k.near(tag + ' hi', q.ci[1], tf(ref.con.hi[i]), 1e-5);
    k.near(tag + ' p', q.p, ref.con.p[i], 1e-5); k.near(tag + ' pHolm', q.pHolm, ref.con.pHolm[i], 1e-5);
  });
  assert.equal(r.effect.family.size, ref.con.est.length);
  const vs = r.varianceComponents;
  k.near('var subject', vs[0].variance, ref.vc['(Intercept).NA'], 1e-5, 1e-8); k.near('sigma2', vs[vs.length - 1].variance, ref.sigma2, 1e-6);
  k.near('logLik', r.fit.logLik, ref.logLik, 1e-8);
  k.near('SW W', r.checks[0].value, ref.sw.W, 1e-6); k.near('SW p', r.checks[0].p, ref.sw.p, 1e-4);
  if (ref.profile) {
    k.near('prof subject lo', vs[0].lower, ref.profile.subject.lower, 1e-5, 1e-7); k.near('prof subject hi', vs[0].upper, ref.profile.subject.upper, 1e-5);
    k.near('prof resid lo', vs[1].lower, ref.profile.residual.lower, 1e-5); k.near('prof resid hi', vs[1].upper, ref.profile.residual.upper, 1e-5);
  }
}

test('growth: two groups, four times, a start value, five lost readings kept as blanks (Kenward-Roger, Holm, emmeans, profile)', () => {
  const { data, ref, refPlain, refLog } = R.A;
  const k = checker('A');
  const r = M.growth(data, { response: 'y', group: 'g', time: 't', subject: 's', covariates: ['start'], control: 'chow', slope: false });
  checkGrowth(k, r, ref, { ctl: 'chow' });
  assert.equal(r.counts.missingReadings, 5); assert.equal(r.counts.readings, 59); assert.equal(r.counts.incompleteSubjects, 5);
  assert.deepEqual(r.counts.subjectsByGroup, [8, 8]); assert.deepEqual(r.zeroVariance, []);
  assert.equal(r.effect.atLastTime.time, '3'); assert.equal(r.resultClass, r.effect.pairs[r.effect.atLastTime.pairs[0]].resultClass);
  assert.equal(r.sensitivity.id, null);
  checkGrowth(k, M.growth(data, { response: 'y', group: 'g', time: 't', subject: 's', slope: false }), refPlain, { ctl: 'chow' });
  const lg = M.growth(data, { response: 'y', group: 'g', time: 't', subject: 's', log: true, sesoi: 1.1, slope: false });
  checkGrowth(k, lg, refLog, { log: true, ctl: 'chow' });
  assert.equal(lg.scale, 'log'); assert.equal(lg.effect.kind, 'ratio'); assert.equal(lg.sensitivity.id, 'raw_scale'); assert.equal(typeof lg.sensitivity.sameClass, 'boolean');
  // Row order does not matter.
  const sh = rowsOf(data).reverse(), r2 = M.growth(colsOf(sh), { response: 'y', group: 'g', time: 't', subject: 's', covariates: ['start'], slope: false });
  k.near('shuffled F', r2.test.value, ref.interaction.F, 1e-5);
  k.done();
});

test('growth: three groups, control not first, random intercept and slope (unstructured)', () => {
  const { data, ref } = R.B, k = checker('B');
  const r = M.growth(data, { response: 'y', group: 'g', time: 't', subject: 's', slope: true, control: 'b' });
  checkGrowth(k, r, ref, { ctl: 'b' });
  const sl = r.varianceComponents.find(c => c.effect === 'slope');
  k.near('var slope', sl.variance, ref.vc['tn.NA'], 1e-5);
  k.near('corr', r.correlations[0].estimate, ref.vc['(Intercept).tn'] / Math.sqrt(ref.vc['(Intercept).NA'] * ref.vc['tn.NA']), 1e-4);
  assert.equal(r.effect.family.size, 8); assert.equal(r.resultClass, undefined); assert.equal(r.model.random, 'intercept_and_slope_per_subject');
  assert.ok(Number.isFinite(sl.upper) && sl.upper > sl.variance && sl.lower < sl.variance);
  k.done();
});

test('growth: subject variance at zero is kept, named and flagged; profile lower limit 0', () => {
  const { data, ref } = R.C, k = checker('C');
  assert.equal(ref.singular, true);
  const r = M.growth(data, { response: 'y', group: 'g', time: 't', subject: 's', slope: false });
  checkGrowth(k, r, ref, { ctl: 'x' });
  assert.deepEqual(r.zeroVariance, ['subject']); assert.equal(r.varianceComponents[0].lowerAtZero, true);
  const z = r.checks.find(c => c.id === 'variance_at_zero'); assert.equal(z.outcome, 'zero_variance_kept_in_model'); assert.equal(z.singular, true);
  k.done();
});

function checkHolders(k, r, ref, { log = false, flip = false } = {}) {
  assert.equal(r.ok, true, r.reason);
  const tf = v => (log ? Math.exp(v) : v);
  ref.emm.g.forEach((g, i) => { const e = r.emmeans.find(x => x.group === g);
    if (log) { k.near('emm log ' + g, e.logEstimate, ref.emm.est[i]); k.near('emm seLog ' + g, e.seLog, ref.emm.se[i]); }
    else { k.near('emm ' + g, e.estimate, ref.emm.est[i]); k.near('emm se ' + g, e.se, ref.emm.se[i]); k.near('emm lo ' + g, e.ci[0], ref.emm.lo[i], 1e-5); }
    k.near('emm df ' + g, e.df, ref.emm.df[i], 1e-5); });
  k.near('var holder', r.varianceComponents[0].variance, ref.varHolder, 1e-5, 1e-8); k.near('sigma2', r.varianceComponents[1].variance, ref.sigma2, 1e-6);
  k.near('icc', r.icc.estimate, ref.varHolder / (ref.varHolder + ref.sigma2), 1e-5);
  k.near('prof holder lo', r.varianceComponents[0].lower, ref.profile.holder.lower, 1e-5, 1e-7); k.near('prof holder hi', r.varianceComponents[0].upper, ref.profile.holder.upper, 1e-5);
  k.near('prof resid lo', r.varianceComponents[1].lower, ref.profile.residual.lower, 1e-5); k.near('prof resid hi', r.varianceComponents[1].upper, ref.profile.residual.upper, 1e-5);
  k.near('SW W', r.checks[0].value, ref.sw.W, 1e-6); k.near('SW p', r.checks[0].p, ref.sw.p, 1e-4);
  if (!r.effect.pairs) {
    const c1 = Object.fromEntries(Object.entries(ref.con).map(([key, v]) => [key, [].concat(v)])); ref = { ...ref, con: c1 }; // one contrast: unboxed in the JSON
    k.near('est', r.effect.estimate, tf(ref.con.est[0])); k.near('lo', r.effect.ci[0], tf(ref.con.lo[0]), 1e-5); k.near('hi', r.effect.ci[1], tf(ref.con.hi[0]), 1e-5);
    k.near('t df', r.test.df, ref.con.df[0], 1e-5); k.near('p', r.test.p, ref.con.p[0], 1e-5); k.near('F p', r.test.p, ref.F.p, 1e-5);
    return;
  }
  k.near('F', r.test.value, ref.F.F, 1e-5); k.near('F ddf', r.test.df[1], ref.F.ddf, 1e-5); k.near('F p', r.test.p, ref.F.p, 1e-5);
  ref.con.contrast.forEach((c, i) => {
    const [a, b] = c.split(' - '), names = r.groups.map(g => g.name);
    const q = r.effect.pairs.find(x => (names[x.of[0]] === a && names[x.of[1]] === b) || (flip && names[x.of[0]] === b && names[x.of[1]] === a));
    const s = names[q.of[0]] === a ? 1 : -1;
    k.near(c + ' est', q.estimate, s * ref.con.est[i]); k.near(c + ' se', q.se, ref.con.se[i]); k.near(c + ' df', q.df, ref.con.df[i], 1e-5);
    k.near(c + ' p', q.p, ref.con.p[i], 1e-5); k.near(c + ' pHolm', q.pHolm, ref.con.pHolm[i], 1e-5);
  });
}

test('holders: two groups, unequal flies per vial; difference and ratio (log) with Kenward-Roger', () => {
  const { data, ref, refLog } = R.D, k = checker('D');
  const r = M.holders(data, { response: 'y', group: 'g', holder: 'h' });
  checkHolders(k, r, ref);
  assert.equal(r.effect.kind, 'difference'); assert.deepEqual(r.effect.of, [1, 0]); assert.equal(r.groups[0].name, 'ctrl');
  assert.equal(r.model.design, 'group_between_holders'); assert.deepEqual(r.counts.holdersByGroup, [6, 6]);
  const lg = M.holders(data, { response: 'y', group: 'g', holder: 'h', log: true });
  checkHolders(k, lg, refLog, { log: true });
  assert.equal(lg.effect.kind, 'ratio'); assert.equal(lg.sensitivity.id, 'raw_scale');
  k.done();
});

test('holders: three groups, each against a control, and all pairs (Holm)', () => {
  const { data, ref, refAll } = R.E, k = checker('E');
  const r = M.holders(data, { response: 'y', group: 'g', holder: 'h', control: 'veh' });
  checkHolders(k, r, ref);
  assert.equal(r.effect.family.of, 'each_against_control'); assert.equal(r.effect.family.size, 2);
  const all = M.holders(data, { response: 'y', group: 'g', holder: 'h' });
  checkHolders(k, all, refAll, { flip: true });
  assert.equal(all.effect.family.size, 3);
  k.done();
});

test('second reference: statsmodels MixedLM REML (refs-mixed-sm.json), to its optimiser tolerance', () => {
  const S = JSON.parse(readFileSync(new URL('./refs-mixed-sm.json', import.meta.url), 'utf8')), k = checker('statsmodels');
  const runs = { A: M.growth(R.A.data, { response: 'y', group: 'g', time: 't', subject: 's', covariates: ['start'], slope: false }),
    D: M.holders(R.D.data, { response: 'y', group: 'g', holder: 'h' }), E: M.holders(R.E.data, { response: 'y', group: 'g', holder: 'h', control: 'veh' }) };
  for (const [id, r] of Object.entries(runs)) {
    const s = S[id], v = r.varianceComponents;
    k.near(id + ' intercept', r.fit.coefficients[0], s.fe[0], 1e-5); k.near(id + ' group', r.fit.coefficients[1], s.fe[1], 1e-5);
    k.near(id + ' var', v[0].variance, s.varGroup, 1e-4); k.near(id + ' sigma2', v[v.length - 1].variance, s.sigma2, 1e-4);
  }
  k.done();
});

test('refusals and edge cases', () => {
  const d = R.A.data, base = { response: 'y', group: 'g', time: 't', subject: 's' };
  assert.equal(M.growth(d, { ...base, subject: 'nope' }).reason, 'bad_columns');
  assert.equal(M.growth({ ...d, g: d.g.map((v, i) => (i === 1 ? 'fed' : v)) }, base).reason, 'group_varies_within_subject');
  assert.equal(M.growth({ ...d, y: d.y.map((v, i) => (i === 0 ? 'x' : v)) }, base).reason, 'values_not_numbers');
  assert.equal(M.growth({ ...d, y: d.y.map((v, i) => (i === 0 ? -1 : v)) }, { ...base, log: true }).reason, 'log_needs_positive_values');
  assert.equal(M.growth(d, { ...base, control: 'zzz' }).reason, 'bad_control');
  assert.equal(M.growth({ ...d, t: d.t.map(v => 'w' + v) }, { ...base, slope: true }).reason, 'slope_needs_numeric_times');
  assert.equal(M.growth({ ...d, s: d.s.map(v => (v === 'm2' ? 'm1' : v)) }, base).reason, 'two_readings_at_one_time');
  const few = rowsOf(d).filter(r => r.g === 'chow' || r.s === 'm9'), fr = M.growth(colsOf(few), base);
  assert.equal(fr.reason, 'fewer_than_2_subjects'); assert.equal(fr.resultClass, 'C7');
  const hole = rowsOf(d).filter(r => !(r.g === 'fed' && r.t === 3)); assert.equal(M.growth(colsOf(hole), base).reason, 'empty_cell');
  assert.equal(M.growth(d, { ...base, df: 'wrong' }).reason, 'bad_df_method');
  const sat = M.growth(d, { ...base, df: 'satterthwaite', slope: false }); assert.equal(sat.test.method, 'satterthwaite'); assert.equal(sat.dfFallback, null);
  const ks = checker('A satterthwaite'), S = R.A.refPlain.sat;
  S.t.forEach((t, i) => { const q = sat.effect.pairs.find(x => x.time === String(Number(t)));
    ks.near(t + ' est', q.estimate, S.est[i]); ks.near(t + ' se', q.se, S.se[i], 1e-6); ks.near(t + ' df', q.df, S.df[i], 1e-4); ks.near(t + ' p', q.p, S.p[i], 1e-4); });
  ks.done();
  // A repeated label is refused, not run over a wrong family (science review round 1, finding 1).
  assert.equal(M.growth(d, { ...base, order: ['chow', 'chow', 'fed'] }).reason, 'bad_levels');
  assert.equal(M.growth(d, { ...base, times: [0, 1, 1, 2, 3] }).reason, 'bad_levels');
  assert.equal(M.holders(R.D.data, { response: 'y', group: 'g', holder: 'h', order: ['ctrl', 'drug', 'drug'] }).reason, 'bad_levels');
  const h = R.D.data, hb = { response: 'y', group: 'g', holder: 'h' };
  assert.equal(M.holders(h, { ...hb, holder: 'x' }).reason, 'bad_columns');
  const oneHolder = rowsOf(h).filter(r => r.g === 'ctrl' || r.h === 'v7'), oh = M.holders(colsOf(oneHolder), hb);
  assert.equal(oh.reason, 'fewer_than_2_holders'); assert.equal(oh.resultClass, 'C7');
  const blankY = M.holders({ ...h, y: h.y.map((v, i) => (i === 0 ? null : v)) }, hb); assert.equal(blankY.ok, true); assert.equal(blankY.counts.missing, 1);
  assert.equal(M.holders({ ...h, g: h.g.map((v, i) => (i === 0 ? '' : v)) }, hb).reason, 'missing_values');
  console.log(`mixed results: ${total} values checked (R and statsmodels)`);
});

// mixed-caution-shown (25 Nov 2026; review of mixed-offset, second look row 9). The engine's profile marks the limits of a random
// intercept whose slope covariate was centred (`limitsCaution`, and `caution` far from zero): up to 12% off lme4. A limit that
// cannot be trusted is not shown: that component has no limits and the result says so.
const LIMIT_KEYS = ['lower', 'upper', 'sdLower', 'sdUpper'];

test('limits: without a random slope every variance component keeps its profile limits and no caution on limits is raised', () => {
  const r = M.growth(R.A.data, { response: 'y', group: 'g', time: 't', subject: 's', covariates: ['start'], control: 'chow', slope: false });
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(r.varianceComponents.map(c => [c.term, c.effect]), [['subject', 'intercept'], ['residual', null]]);
  for (const c of r.varianceComponents) {
    assert.equal(c.limits, 'profile_reml'); assert.equal(c.reason, undefined);
    assert.ok(c.lower < c.variance && c.variance < c.upper && c.sdLower < c.sd && c.sd < c.sdUpper, c.term);
  }
  assert.ok(!(r.cautions || []).some(c => c.id === 'limits_unsteady'));
  const h = M.holders(R.D.data, { response: 'y', group: 'g', holder: 'h' });
  assert.equal(h.ok, true, h.reason);
  for (const c of h.varianceComponents) { assert.equal(c.limits, 'profile_reml'); assert.ok(Number.isFinite(c.lower) && c.upper > c.variance, c.term); }
  assert.ok(!(h.cautions || []).some(c => c.id === 'limits_unsteady'));
});

test('limits: with a random slope the estimates stay, and the slope and the residual keep their profile limits', () => {
  const r = M.growth(R.B.data, { response: 'y', group: 'g', time: 't', subject: 's', slope: true, control: 'b' });
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(r.varianceComponents.map(c => [c.term, c.effect]), [['subject', 'intercept'], ['subject', 'slope'], ['residual', null]]);
  const [ic, sl, res] = r.varianceComponents;
  assert.ok(Number.isFinite(ic.variance) && ic.variance > 0 && Math.abs(ic.sd - Math.sqrt(ic.variance)) < 1e-9 * ic.sd);
  for (const c of [sl, res]) {
    assert.equal(c.limits, 'profile_reml'); assert.equal(c.reason, undefined);
    assert.ok(c.lower < c.variance && c.variance < c.upper && c.sdLower < c.sd && c.sd < c.sdUpper, String(c.effect));
  }
  assert.ok(!(r.cautions || []).some(c => c.id === 'limits_unsteady' && c.on !== 'subject'));
});

test('limits: the intercept of a subject with a centred slope gives no limits (reason limits_unsteady on the component); the cautions of the result are as before', () => {
  const r = M.growth(R.B.data, { response: 'y', group: 'g', time: 't', subject: 's', slope: true, control: 'b' });
  assert.equal(r.ok, true, r.reason);
  const ic = r.varianceComponents.find(c => c.term === 'subject' && c.effect === 'intercept');
  assert.equal(ic.limits, null); assert.equal(ic.reason, 'limits_unsteady');
  for (const key of LIMIT_KEYS) assert.ok(!(key in ic), key + ' must not be returned');
  assert.ok(Number.isFinite(ic.variance) && Number.isFinite(ic.sd));
  assert.equal(r.cautions, undefined);   // as on origin/main for this model (growth-slopes.test.mjs asserts the same of the slope model)
});

test('limits: a result with no centred intercept keeps exactly the cautions it had', () => {
  const r = M.growth(R.A.data, { response: 'y', group: 'g', time: 't', subject: 's', slope: false });
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(r.cautions, [{ id: 'subject_slopes_not_modelled', on: 'test' }, { id: 'subject_slopes_not_modelled', on: 'effect' }]);
  const h = M.holders(R.E.data, { response: 'y', group: 'g', holder: 'h' });
  assert.equal(h.ok, true, h.reason); assert.equal(h.cautions, undefined);
});
