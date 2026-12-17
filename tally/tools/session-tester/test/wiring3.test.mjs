// Engine wiring 3 (19 November 2026): the line against each of its controls in turn (intersection-union rule), the
// control line passed to the engine by name, and the further routes to engine tests (three factors, in turn, speed,
// twowayvar, ancova2). Each engine result shown equals a direct index.mjs call on the same input.
// Run from tally/: node --test tools/session-tester/test/wiring3.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { load, ENGINE } from './load.mjs';

const here = resolve(import.meta.dirname, '..');
const T = load(), C = T.C;
const W = { subjects: 'flies', subject: 'fly', holder: 'vial', holders: 'vials', line_one: 'genotype' };
const fly = extra => Object.assign({ differs: 'yes', kind: 'time', amounts: 'one', cross: 'no', unsure: [], words: W, positive: true, blocks: [], tied: [],
  holders: { shared: true, H: 24, perSide: 12, per: 5 }, several: null, reps: null, covariates: [], covariatesNot: [], allReach: true }, extra);

const g = globalThis; g.Stats = T.S; g.TrialAnalyse = T.A; g.TrialStrata = T.T;
vm.runInThisContext(readFileSync(resolve(here, 'results.js'), 'utf8'));
const R = g.TrialResults;
function shownFor(ch, spec, f2) {
  const d = T.D.make(spec); g.TallyEngineA = ENGINE;
  try {
    const r = R.shown(d, spec.sides, ch, f2), q = R.input(d, spec.sides, ch, f2);
    if (r.source === 'engine' && !q.each) assert.equal(JSON.stringify(r.engine), JSON.stringify(ENGINE[q.id](q.input, q.options)), ch.id);
    if (r.source === 'engine' && q.each) q.each.forEach((o, i) => assert.equal(JSON.stringify(r.engine.each[i].result), JSON.stringify(ENGINE[q.id](o.input, o.options)), ch.id + ' ' + o.control));
    return { d, r, q };
  } finally { delete g.TallyEngineA; }
}
const two = ['control', 'treated'];

// a stub engine for the decision rule: one result per control in the order called
function stubbed(results) {
  const ch = C.choose(fly({ checks: 'daily', lines: { count: 3, q: 'yes', named: true, each: true, names: ['Sod1', 'w1118', 'Canton-S'] } }));
  const spec = { kind: 'time', sides: two, effects: [0, 6], holders: [12, 12], per: 6, factor2: ch.f2names, factor2col: 'strain', typical: 10, followUp: 20, checks: 'daily', icc: 0.1, seed: 24 };
  const d = T.D.make(spec); let i = 0; g.TallyEngineA = { icluster: () => results[i++] };
  try { return R.shown(d, two, ch, 'strain'); } finally { delete g.TallyEngineA; }
}
const fit = (p, est) => ({ ok: true, test: { p }, effect: { kind: 'ratio', estimate: est, ci: [est / 2, est * 2] } });
test('each control: the intersection-union rule (every P below 0.05 unadjusted, the same side of 1; P the largest), labelled unvalidated', () => {
  const yes = stubbed([fit(0.03, 0.5), fit(0.04, 0.6)]);
  assert.equal(yes.ok, true); assert.equal(yes.engine.called, true); assert.equal(yes.engine.p, 0.04); assert.equal(yes.engine.adjustment, 'none_intersection_union');
  const last = yes.lines[yes.lines.length - 1]; assert.match(last[0], /UNVALIDATED/); assert.match(last[1], /^differs from every control/);
  const mixed = stubbed([fit(0.01, 0.5), fit(0.02, 1.8)]);
  assert.equal(mixed.engine.called, false); assert.match(mixed.lines[mixed.lines.length - 1][1], /^was not shown to differ/);
  const one = stubbed([fit(0.01, 0.5), fit(0.2, 0.7)]);
  assert.equal(one.engine.called, false); assert.equal(one.engine.p, 0.2);
  const refused = stubbed([fit(0.01, 0.5), { ok: false, reason: 'empty_cell' }]);
  assert.equal(refused.ok, false); assert.match(refused.message, /no P for at least one control/);
  const noTest = stubbed([fit(0.01, 0.5), { ok: true, test: null, effect: {} }]);
  assert.equal(noTest.ok, false);
});

test('Daniel\'s fly study with 2 control lines: icluster against each control in turn, the controls by name', () => {
  const names = ['Sod1', 'w1118', 'Canton-S'];
  const ch = C.choose(fly({ checks: 'daily', lines: { count: 3, q: 'yes', named: true, each: true, names } }));
  assert.equal(ch.id, 'icluster'); assert.equal(ch.controls, 2); assert.equal(ch.f2levels, 3);
  assert.deepEqual([...ch.f2names], ['w1118', 'Canton-S', 'Sod1'], 'the controls first, the line last');
  assert.match(ch.name, /each of 2 controls in turn/); assert.match(ch.why, /intersection-union rule/);
  assert.ok(!ch.cautions.some(c => /is not run here/.test(c)), 'the not-run caution is gone for times');
  const spec = { kind: 'time', sides: two, effects: [0, 6], holders: [12, 12], per: 6, factor2: ch.f2names, factor2col: 'strain', typical: 10, followUp: 20, checks: 'daily', icc: 0.1, seed: 21 };
  const { r, q } = shownFor(ch, spec, 'strain');
  assert.equal(q.each.length, 2);
  q.each.forEach(o => { assert.deepEqual(o.options.withinLevels, [o.control, 'Sod1'], 'the control is the reference'); assert.ok(o.input.within.every(x => x === o.control || x === 'Sod1'), 'that control and the line only'); });
  assert.equal(r.source, 'engine', r.engineWhy); assert.equal(r.engine.adjustment, 'none_intersection_union');
  assert.equal(r.engine.ok, true, 'both controls fitted');
  assert.equal(r.engine.p, Math.max(...r.engine.each.map(e => e.result.test.p)));
});

test('coxinteraction with 2 controls (exact times, own vials): each control in turn; a single control passes the control line by name', () => {
  const ch = C.choose(fly({ lines: { count: 3, q: 'yes', named: true, each: true, names: ['dj-1', 'w1118', 'OreR'] }, holders: { shared: false } }));
  assert.equal(ch.id, 'coxinteraction'); assert.equal(ch.controls, 2);
  const { r, q } = shownFor(ch, { kind: 'time', sides: two, effects: [0, 6], sizes: [60, 60], factor2: ch.f2names, factor2col: 'strain', typical: 10, followUp: 20, seed: 22 }, 'strain');
  assert.equal(q.each.length, 2); assert.equal(r.source, 'engine', r.engineWhy);
  // one control, named so that sorting would put the line first: the control is still the reference
  const c1 = C.choose(fly({ lines: { count: 2, q: 'yes', named: true, each: false, names: ['Akt', 'w1118'] }, holders: { shared: false } }));
  assert.deepEqual([...c1.f2names], ['w1118', 'Akt']);
  const o = shownFor(c1, { kind: 'time', sides: two, effects: [0, 6], sizes: [60, 60], factor2: c1.f2names, factor2col: 'strain', typical: 10, followUp: 20, seed: 23 }, 'strain');
  assert.deepEqual(o.q.options.withinLevels, ['w1118', 'Akt']); assert.equal(o.r.source, 'engine', o.r.engineWhy);
  // no names in the answers: generic labels, the last one the line
  const c0 = C.choose(fly({ lines: { count: 2, q: 'yes', named: true, each: false }, holders: { shared: false } }));
  assert.deepEqual([...c0.f2names], ['strain 1', 'strain 2']);
});

test('the line question: three sides keep the refusal; too few vials for 3 lines is refused in words', () => {
  const k3 = C.choose(fly({ checks: 'daily', amounts: 'amounts', lines: { count: 3, q: 'yes', named: true, each: true } }));
  assert.equal(k3.id, null); assert.equal(k3.blockers.code, 'line_each_control_time');
  const few = C.choose(fly({ checks: 'daily', lines: { count: 3, q: 'yes', named: true, each: true }, holders: { shared: true, H: 10, perSide: 5, per: 5 } }));
  assert.equal(few.id, null); assert.match(few.unsupported, /at least 6/); assert.equal(few.blockers.code, 'few_holders_cluster');
});

test('two-way with sex: each sex its own spread -> twowayvar; a start value, nothing else allowed for -> ancova2; both by the engine', () => {
  const facts = { differs: 'yes', kind: 'number', amounts: 'one', cross: 'no', sexQ: 'yes', words: W, blocks: [], tied: [], unsure: [], covariates: [], covariatesNot: [], holders: null, reps: null, when: 'end', scale: 'raw' };
  const ch = C.choose(facts);
  assert.equal(ch.id, 'twoway'); assert.equal(ch.f2, 'sex');
  const spec = { kind: 'number', sides: two, effects: [0, 1.5], sizes: [24, 24], sexes: true, sexSd: { female: 1, male: 2.5 }, typical: 10, sd: 2, seed: 31 };
  const v = shownFor(Object.assign({}, ch, { sexSpread: true }), spec, 'sex');
  assert.equal(v.r.source, 'engine', v.r.engineWhy); assert.equal(v.r.engineId, 'twowayvar'); assert.equal(v.q.options.by, 'by');
  // the side estimate equals analyse.js's by-sex model (the saturated 2 x 2 generalised least squares)
  const old = T.A.run(v.d, two, Object.assign({}, ch, { sexSpread: true }), 'sex'), oldEst = (old.lines.find(l => /^difference, treated minus control, averaged over the sexes/.test(l[0])) || [])[1];
  const avg = v.r.engine.effect.contrasts[0], oldDf = (old.lines.find(l => l[0] === 'df (Satterthwaite)') || [])[1];
  assert.equal(v.r.engine.effect.report, 'main_effect');
  assert.ok(Math.abs(avg.estimate - oldEst) < 1e-9 && Math.abs(avg.df - oldDf) < 1e-6, `twowayvar ${avg.estimate} df ${avg.df} against analyse.js ${oldEst} df ${oldDf}`);
  const a = shownFor(Object.assign({}, ch, { start: true }), Object.assign({}, spec, { sexSd: undefined, start: true, seed: 32 }), 'sex');
  assert.equal(a.r.source, 'engine', a.r.engineWhy); assert.equal(a.r.engineId, 'ancova2');
  assert.ok(a.q.input.x.every(Number.isFinite), 'the start value goes in as the covariate');
  // the start value with each sex its own spread, or with a block, stays with analyse.js
  const s2 = shownFor(Object.assign({}, ch, { start: true, sexSpread: true }), Object.assign({}, spec, { start: true, seed: 33 }), 'sex');
  assert.notEqual(s2.r.source, 'engine'); assert.equal(R.input(s2.d, two, Object.assign({}, ch, { start: true, sexSpread: true }), 'sex').ok, false);
});
const num = v => typeof v === 'number' && Number.isFinite(v);

test('log two-way with one value per holder keeps analyse.js (the log of the geometric mean, not of the plain mean)', () => {
  const ch = { id: 'logtwoway', f2: 'sex', summary: 'mean', blocks: [], log: true };
  const spec = { kind: 'number', sides: two, effects: [0, 0.4], holders: [8, 8], per: 4, sexes: true, sexesApart: true, typical: 10, sd: 3, icc: 0.2, log: true, seed: 7 };
  const d = T.D.make(spec), q = R.input(d, two, ch, 'sex');
  assert.equal(q.ok, false); assert.match(q.why, /log values with one value per holder/);
});
