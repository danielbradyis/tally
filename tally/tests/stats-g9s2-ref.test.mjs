// Job stats-g9-s2: the page path (named columns, the hand-over, the engine adapter) held against the independent reference (docs/jobs/g9-s2/reference.py: numpy, scipy, statsmodels, written from the
// formulas, run with python -I) on every reference dataset. The mediation bootstrap uses the page's own seed (1) and 5000 resamples, so its limits are held to the reference bootstrap within 0.3
// bootstrap SE (Monte Carlo allowance); every closed-form number to 1e-8 (logistic 1e-6).
// Run from tally/: node --test tests/stats-g9s2-ref.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js'); require('../source/web/families/interactions.js');
const E = require('../source/web/engine-adapter.js');
const A = await load();
const J = n => JSON.parse(readFileSync(new URL('../docs/jobs/g9-s2/' + n, import.meta.url), 'utf8')), D = J('datasets.json'), Rf = J('reference-answers.json');
const plain = v => JSON.parse(JSON.stringify(v));
const LONG = { layout: 'long', differs: 'given', together: false };
const go = async (id, cols, picks, options = {}) => { const b = H.build({ cols, labels: { cols: cols.map((c, i) => ({ role: i === 0 ? 'measure' : 'none' })), sheet: LONG }, chosen: Object.assign({ id, factors: 'one', k: 0 }, picks), options, engine: A }); assert.equal(b.ok, true, b.reason + JSON.stringify(b.detail)); const r = plain(await E.run(A, b)); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return { b, q: r.primary.result }; };
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page path ${a}, reference ${b}`);
const C = (name, v) => ({ name, cells: v.map(String) });
const ixLin = (e, r, tol, stat, what) => { near(e.estimate, r.estimate, tol, what + ' estimate'); near(e.se, r.se, tol, what + ' se'); near(e[stat], r.stat, tol, what + ' stat'); near(e.p, r.p, tol * 100, what + ' p'); near(e.ci[0], r.ci[0], tol, what + ' ci low'); near(e.ci[1], r.ci[1], tol, what + ' ci high'); };

test('interaction with groups, a continuous outcome and a covariate: the page path equals the reference', async () => {
  const d = D.interaction.group_cont, r = Rf.interaction_group_cont;
  const { q } = await go('interaction_interval', [C('y', d.y), C('x', d.x), C('grp', d.group), C('age', d.covariates.age)], { ixOutcome: 'y', ixOutcomeKind: 'continuous', ixX: 'x', ixXKind: 'numbers', ixMod: 'grp', ixModKind: 'groups', ixCovariates: ['age'] });
  for (const [g, x] of Object.entries(r.effects)) ixLin(q.effects.find(z => z.group === g), x, 1e-8, 't', 'effect ' + g);
  for (const [g, x] of Object.entries(r.differences)) ixLin(q.differences.find(z => z.group === g), x, 1e-8, 't', 'difference ' + g);
  near(q.interaction.F, r.joint.F, 1e-8, 'F'); near(q.interaction.p, r.joint.p, 1e-6, 'joint p');
});
test('interaction with a chosen reference group and a 90% interval equals the reference', async () => {
  const d = D.interaction.group_cont, r = Rf.interaction_group_cont_ref_b;
  const { q } = await go('interaction_interval', [C('y', d.y), C('x', d.x), C('grp', d.group), C('age', d.covariates.age)], { ixOutcome: 'y', ixOutcomeKind: 'continuous', ixX: 'x', ixXKind: 'numbers', ixMod: 'grp', ixModKind: 'groups', ixCovariates: ['age'], ixGroupRef: 'b' }, { alpha: 0.1 });
  assert.equal(q.reference, 'b');
  for (const [g, x] of Object.entries(r.effects)) ixLin(q.effects.find(z => z.group === g), x, 1e-8, 't', 'effect ' + g);
});
test('interaction with a two-group variable and the reference chosen equals the reference', async () => {
  const d = D.interaction.group_labels_x, r = Rf.interaction_group_labels_x;
  const { q } = await go('interaction_interval', [C('y', d.y), C('x', d.x), C('grp', d.group)], { ixOutcome: 'y', ixOutcomeKind: 'continuous', ixX: 'x', ixXKind: 'two', ixXRef: 'low', ixMod: 'grp', ixModKind: 'groups' });
  for (const [g, x] of Object.entries(r.effects)) ixLin(q.effects.find(z => z.group === g), x, 1e-8, 't', 'effect ' + g);
  near(q.interaction.F, r.joint.F, 1e-8, 'F');
});
test('interaction with a number, at the default and at typed values, equals the reference', async () => {
  const d = D.interaction.moderator_cont;
  for (const [k, at] of [['interaction_moderator_cont', null], ['interaction_moderator_cont_at', '20, 30, 40, 50']]) {
    const r = Rf[k], { q } = await go('interaction_interval', [C('y', d.y), C('x', d.x), C('w', d.moderator)], Object.assign({ ixOutcome: 'y', ixOutcomeKind: 'continuous', ixX: 'x', ixXKind: 'numbers', ixMod: 'w', ixModKind: 'number' }, at ? { ixAt: at } : {}));
    r.slopes.forEach((s, i) => { near(q.slopes[i].at, s.at, 1e-9, 'at ' + i); ixLin(q.slopes[i], s, 1e-8, 't', 'slope ' + i); });
    ixLin(q.interaction, r.interaction, 1e-8, 't', 'interaction');
    if (r.jn.lower !== undefined) { near(q.johnsonNeyman.lower, r.jn.lower, 1e-8, 'JN lower'); near(q.johnsonNeyman.upper, r.jn.upper, 1e-8, 'JN upper'); }
  }
});
test('interaction with two outcomes (logistic) equals the reference', async () => {
  const d = D.interaction.group_binary, r = Rf.interaction_group_binary;
  const { q } = await go('interaction_interval', [C('y', d.y.map(v => (v ? 'yes' : 'no'))), C('x', d.x), C('grp', d.group)], { ixOutcome: 'y', ixOutcomeKind: 'binary', ixEvent: 'yes', ixX: 'x', ixXKind: 'numbers', ixMod: 'grp', ixModKind: 'groups' });
  for (const [g, x] of Object.entries(r.effects)) { ixLin(q.effects.find(z => z.group === g), x, 1e-6, 'z', 'effect ' + g); near(q.effects.find(z => z.group === g).oddsRatio, x.or, 1e-6, 'OR ' + g); }
  near(q.interaction.chi2, r.joint.chi2, 1e-6, 'chi2');
  const m = D.interaction.moderator_binary, rm = Rf.interaction_moderator_binary, got = await go('interaction_interval', [C('y', m.y), C('x', m.x), C('w', m.moderator)], { ixOutcome: 'y', ixOutcomeKind: 'binary', ixEvent: '1', ixX: 'x', ixXKind: 'numbers', ixMod: 'w', ixModKind: 'number' });
  rm.slopes.forEach((s, i) => ixLin(got.q.slopes[i], s, 1e-6, 'z', 'slope ' + i)); ixLin(got.q.interaction, rm.interaction, 1e-6, 'z', 'interaction');
});

const cj = (d, o) => { const names = Object.keys(d.attributes); return [C('choice', d.outcome), C('resp', d.respondent)].concat(names.map(n => C(n, d.attributes[n]))); };
for (const [key, ds, picks] of [['amce_choice', 'choice', {}], ['amce_choice_baselines', 'choice', { cjBaselines: [['Price', 'High'], ['Origin', 'Import']], alpha: 0.1 }], ['amce_restricted', 'restricted', { cjRestricted: [['Brand', 'Origin']] }], ['amce_rating', 'rating', {}], ['amce_few', 'few', {}]]) test('conjoint AMCE ' + key + ': the page path equals the reference', async () => {
  const d = D.amce[ds], r = Rf[key], { q, b } = await go('conjoint_amce', cj(d), Object.assign({ cjOutcome: 'choice', cjRespondent: 'resp', cjAttributes: Object.keys(d.attributes) }, picks, { alpha: undefined }), picks.alpha ? { alpha: picks.alpha } : {});
  assert.equal(q.respondents, r.respondents); near(q.rSquared, r.rSquared, 1e-8, 'R2');
  r.amce.forEach((x, i) => { const g = q.amce[i], keyName = b.unit.design.attributes[b.unit.design.keys.indexOf(g.attribute)]; assert.equal(keyName + '=' + g.level, x.attribute + '=' + x.level); for (const f of ['estimate', 'se', 't']) near(g[f], x[f], 1e-8, keyName + g.level + f); near(g.p, x.p, 1e-6, 'p'); near(g.interval[0], x.interval[0], 1e-8, 'low'); });
  r.marginalMeans.forEach((x, i) => { near(q.marginalMeans[i].estimate, x.estimate, 1e-9, 'mm'); near(q.marginalMeans[i].se, x.se, 1e-8, 'mm se'); });
});

const M = D.mediation, cols = [C('x', M.x), C('c', M.c), C('w', M.w), C('m1', M.m1), C('m2', M.m2), C('m3', M.m3), C('y', M.y), C('ys', M.ys), C('mw', M.mw), C('yw', M.yw)];
const inBoot = (v, ci, se, what) => { assert.ok(Math.abs(v[0] - ci[0]) <= 0.3 * se && Math.abs(v[1] - ci[1]) <= 0.3 * se, `${what}: page ${v}, reference ${ci}`); };
const path = (e, r, what) => { near(e.estimate, r.estimate, 1e-8, what + ' estimate'); near(e.se, r.se, 1e-8, what + ' se'); near(e.p, r.p, 1e-6, what + ' p'); };
test('mediation: the page path equals the reference (paths exactly, the bootstrap within Monte Carlo)', async () => {
  const r = Rf.mediation_simple, { q } = await go('mediation', cols, { mdX: 'x', mdOutcome: 'ys', mdMediators: ['m1'], mdCovariates: ['c'] });
  path(q.a, r.a, 'a'); path(q.b, r.b, 'b'); path(q.direct, r.direct, "c'"); path(q.total, r.total, 'c'); near(q.indirect.estimate, r.indirect, 1e-8, 'indirect'); inBoot(q.indirect.interval, r.indirectCi, r.bootSe, 'indirect interval'); near(q.sobel.z, r.sobel.z, 1e-8, 'Sobel z');
  assert.equal(q.indirect.seed, 1); assert.equal(q.indirect.B, 5000);
});
test('mediation in parallel and in series equal the reference', async () => {
  const r = Rf.mediation_parallel, p = (await go('mediation_parallel', cols, { mdX: 'x', mdOutcome: 'y', mdMediators: ['m1', 'm3'], mdCovariates: ['c'] })).q;
  p.a.forEach((q, i) => path(q, r.a[i], 'a' + i)); p.b.forEach((q, i) => path(q, r.b[i], 'b' + i)); [p.indirect[0], p.indirect[1], p.totalIndirect, p.contrasts[0]].forEach((q, j) => { near(q.estimate, r.indirect[j], 1e-8, 'effect ' + j); inBoot(q.interval, r.ci[j], r.bootSe[j], 'interval ' + j); });
  const s = Rf.mediation_serial, q = (await go('mediation_serial', cols, { mdX: 'x', mdOutcome: 'y', mdFirst: 'm1', mdSecond: 'm2', mdCovariates: ['c'] })).q;
  for (const [k, v] of Object.entries(s.paths)) path(q.paths[k], v, k);
  [...q.indirect, q.totalIndirect, ...q.contrasts].forEach((e, j) => { near(e.estimate, s.est[j], 1e-8, 'effect ' + j); inBoot(e.interval, s.ci[j], s.bootSe[j], 'interval ' + j); });
});
test('moderated mediation at the first and the second stage equal the reference', async () => {
  const r = Rf.mediation_first_stage, f = (await go('moderated_mediation', cols, { mdX: 'x', mdOutcome: 'yw', mdMediators: ['mw'], mdModerator: 'w', mdCovariates: ['c'] })).q;
  for (const k of ['x', 'w', 'xw']) path(f.a[0][k], r.a[k], 'a ' + k); path(f.b[0], r.b, 'b');
  [f.index[0], ...f.conditional[0].effects].forEach((e, j) => { near(e.estimate, j === 0 ? r.index : r.conditional[j - 1], 1e-8, 'effect ' + j); inBoot(e.interval, r.ci[j], r.bootSe[j], 'interval ' + j); });
  const r2 = Rf.mediation_second_stage, s = (await go('moderated_mediation_second', cols, { mdX: 'x', mdOutcome: 'yw', mdMediators: ['mw'], mdModerator: 'w', mdCovariates: ['c'] })).q;
  path(s.a[0], r2.a[0], 'a'); path(s.b[0].mAtMeanW, r2.bAtMeanW[0], 'b'); path(s.b[0].mw, r2.mw[0], 'b3');
  [s.index[0], ...s.conditional[0].effects].forEach((e, j) => { near(e.estimate, r2.est[j], 1e-8, 'effect ' + j); inBoot(e.interval, r2.ci[j], r2.bootSe[j], 'interval ' + j); });
  const t = (await go('moderated_mediation_second', cols, { mdX: 'x', mdOutcome: 'yw', mdMediators: ['m1', 'm3'], mdModerator: 'w', mdAt: '-1, 0, 1' })).q, r3 = Rf.mediation_second_stage_two;
  let j = 0; for (let m = 0; m < 2; m++) for (const e of [t.index[m], ...t.conditional[m].effects]) { near(e.estimate, r3.est[j], 1e-8, 'two-mediator effect ' + j); inBoot(e.interval, r3.ci[j], r3.bootSe[j], 'interval ' + j); j++; }
});
