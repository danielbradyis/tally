// Chooser audits A F8 and B1 (19 November 2026): a time with sex, a second thing or the line asked about must never
// go to the log-rank on the sides with that factor dropped. Two sides and two levels: coxinteraction, run by the
// engine; otherwise the factor is taken into account (stratified) and a caution says its question is not tested.
// Run from tally/: node --test tools/session-tester/test/f8.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { load, ENGINE } from './load.mjs';
import { G, skip, facts } from './grid.mjs';

const here = resolve(import.meta.dirname, '..');
const T = load(), C = T.C;
const W = { subjects: 'flies', subject: 'fly', holder: 'vial', holders: 'vials', line_one: 'genotype' };
const base = extra => Object.assign({ differs: 'yes', kind: 'time', amounts: 'one', cross: 'no', unsure: [], words: W, positive: true, blocks: [], tied: [],
  holders: { shared: false }, several: null, reps: null, covariates: [], covariatesNot: [], sexApart: true }, extra);
const NOT_TESTED = /is not tested, for a time until an event/;

const g = globalThis; g.Stats = T.S; g.TrialAnalyse = T.A; g.TrialStrata = T.T;
vm.runInThisContext(readFileSync(resolve(here, 'results.js'), 'utf8'));
const R = g.TrialResults;
const two = ['control', 'treated'];

test('two sides, two levels: sex, the second thing and an unnamed line go to coxinteraction', () => {
  const cases = [[{ sexQ: 'yes' }, 'sex'], [{ second: 'yes', secondInfo: { name: 'diet', levels: 2, crossed: 'yes' } }, 'second'], [{ lines: { count: 2, q: 'yes' } }, 'strain']];
  for (const [x, f2] of cases) {
    const ch = C.choose(base(x));
    assert.equal(ch.id, 'coxinteraction', f2); assert.equal(ch.f2, f2); assert.equal(ch.factors, 'two'); assert.equal(ch.cluster, false);
    const sh = C.choose(base(Object.assign({ holders: { shared: true, H: 20, perSide: 10, per: 4 }, allReach: true }, x)));
    assert.equal(sh.id, 'coxinteraction', f2 + ' shared'); assert.equal(sh.cluster, true);
  }
});

test('the engine runs it on the factor asked about (sex and the second thing)', () => {
  for (const [col, lv] of [['sex', ['female', 'male']], ['second', ['level 1', 'level 2']]]) {
    const ch = C.choose(base(col === 'sex' ? { sexQ: 'yes' } : { second: 'yes', secondInfo: { name: 'diet', levels: 2, crossed: 'yes' } }));
    const spec = { kind: 'time', sides: two, sizes: [40, 40], effects: [0, 6], factor2: lv, factor2col: col, typical: 10, followUp: 20, seed: 31 };
    const d = T.D.make(spec); g.TallyEngineA = ENGINE;
    try {
      const q = R.input(d, two, ch, ch.f2 === 'sex' ? 'sex' : ch.f2);
      assert.equal(q.ok, true, q.why); assert.deepEqual([...new Set(q.input.within)].sort(), lv, col);
      const r = ENGINE[q.id](q.input, q.options);
      assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
    } finally { delete g.TallyEngineA; }
  }
});

test('three sides, more levels or checks once a day in shared vials: the factor taken into account, and said', () => {
  const k3 = C.choose(base({ sexQ: 'yes', amounts: 'amounts' }));
  assert.equal(k3.id, 'stratlogrank'); assert.ok(k3.blocks.some(b => b.col === 'sex')); assert.ok(k3.cautions.some(c => NOT_TESTED.test(c) && /3 sides/.test(c)));
  const lv3 = C.choose(base({ second: 'yes', secondInfo: { name: 'diet', levels: 3, crossed: 'yes' } }));
  assert.equal(lv3.id, 'stratlogrank'); assert.ok(lv3.blocks.some(b => b.col === 'second' && b.levels === 3)); assert.ok(lv3.cautions.some(c => NOT_TESTED.test(c)));
  assert.ok(!lv3.assumed.some(x => /How many levels of diet: not asked/.test(x)), 'the levels were given');
  // job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): every combination "not decided" now holds; answered, the note on the levels simulated is kept
  { const nd = C.choose(base({ second: 'yes', secondInfo: { name: 'diet', levels: 8, crossed: 'nd' } })); assert.equal(nd.id, null); assert.equal(nd.assumed.length, 0); assert.ok(nd.open.includes('q_second_mix')); }
  const lv8 = C.choose(base({ second: 'yes', secondInfo: { name: 'diet', levels: 8, crossed: 'yes' } }));
  assert.ok(lv8.assumed.some(x => /simulates data for 6/.test(x)), 'the notes on the second thing are kept');
  const dup = C.choose(base({ second: 'yes', secondInfo: { name: 'diet', levels: 3, crossed: 'yes' }, blocks: [{ col: 'second', label: 'batch' }] }));
  assert.equal(new Set(dup.blocks.map(b => b.col)).size, dup.blocks.length, 'no column twice');
});

test('refused or not allowed for: the caution never claims the factor is taken into account', () => {
  const shared = { allReach: true, holders: { shared: true, H: 20, perSide: 10, per: 4 } };
  const sd = C.choose(base(Object.assign({ sexQ: 'yes', checks: 'daily' }, shared)));
  assert.equal(sd.id, null); assert.ok(sd.cautions.some(c => NOT_TESTED.test(c) && /once a day/.test(c) && /No result is given/.test(c)));
  const cv = C.choose(base(Object.assign({ sexQ: 'yes', covariates: [{ col: 'w', label: 'weight' }] }, shared)));
  assert.ok(cv.cautions.some(c => NOT_TESTED.test(c) && /measured value/.test(c) && !/taken into account instead/.test(c)));
  assert.notEqual(C.choose(base({ sexQ: 'yes', covariate: true })).id, 'coxinteraction');
  const pool = { kind: 'pool', one: 'pool', many: 'pools', perSide: 20, label: 'one value per pool', pooled: true, mixedSex: true, m: 10, U: 40 };
  for (const amounts of ['one', 'amounts']) {
    const ps = C.choose(base({ sexQ: 'yes', amounts, rowUnit: pool }));
    assert.notEqual(ps.id, 'coxinteraction'); assert.ok(ps.cautions.some(c => NOT_TESTED.test(c) && !/taken into account instead/.test(c)), amounts);
  }
});

test('shared vials: 5 a side at the least (the engine gives no interval or P with fewer), and the engine then gives one', () => {
  for (const perSide of [2, 4]) {
    const ch = C.choose(base({ sexQ: 'yes', allReach: true, holders: { shared: true, H: 2 * perSide, perSide, per: 6 } }));
    assert.notEqual(ch.id, 'coxinteraction', String(perSide)); assert.ok(ch.cautions.some(c => NOT_TESTED.test(c) && /fewer than 5 vials/.test(c)));
  }
  const ch = C.choose(base({ second: 'yes', secondInfo: { name: 'diet', levels: 2, crossed: 'yes' }, allReach: true, holders: { shared: true, H: 10, perSide: 5, per: 8 } }));
  assert.equal(ch.id, 'coxinteraction'); assert.equal(ch.cluster, true);
  const spec = { kind: 'time', sides: two, effects: [0, 6], holders: [5, 5], per: 8, factor2: ['level 1', 'level 2'], factor2col: 'second', typical: 10, followUp: 20, icc: 0.1, seed: 41 };
  const d = T.D.make(spec); g.TallyEngineA = ENGINE;
  try {
    const q = R.input(d, two, ch, 'second'); assert.equal(q.ok, true, q.why); assert.equal(new Set(q.input.cluster).size, 10);
    const r = ENGINE[q.id](q.input, q.options); assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
    assert.ok(Array.isArray(r.effect.ci) && Number.isFinite(r.effect.p), 'an interval and a P at 5 vials a side');
  } finally { delete g.TallyEngineA; }
});

test('the grid: no time result with a factor asked about goes to the sides alone without saying so', () => {
  const keys = Object.keys(G); let n = 0;
  (function walk(i, a) {
    if (i < keys.length) { for (const v of G[keys[i]]) walk(i + 1, Object.assign({}, a, { [keys[i]]: v })); return; }
    if (skip(a) || a.kind !== 'time' || a.cross !== 'no' || !(a.sexQ === 'yes' || a.second === 'yes' || a.lineQ === 'yes')) return;
    const ch = C.choose(facts(a)); n++;
    assert.notEqual(ch.id, 'kaplanmeier', JSON.stringify(a));
    if (ch.id && !['coxinteraction', 'cox3', 'twoway', 'icluster'].includes(ch.id)) assert.ok(ch.cautions.some(c => / is not tested/.test(c)), JSON.stringify(a) + ' ' + ch.id);
    if (ch.id === 'stratlogrank') assert.ok(ch.blocks.length > 0, JSON.stringify(a));
  })(0, {});
  assert.ok(n > 600, String(n));
});
