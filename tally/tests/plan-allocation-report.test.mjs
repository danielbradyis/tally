// Job plan-novice L1b: checkpoint A review R1, R3 and R9 (report sentences about the allocation), and S1 in the report state.
// Run from tally/: node --test tests/plan-allocation-report.test.mjs   MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const Adapter = require('../source/web/engine-adapter.js');
require('../source/web/arrive.js');
const W = require('../source/web/report-writer.js');
const T = globalThis.TallyArrive;
const text = (state, ids) => T.fill(state).filter(f => !ids || ids.includes(f.id)).map(f => f.text).join('\n');
const all = state => T.fill(state).map(f => [f.title, f.sub, f.text].join(' ')).join('\n') + '\n' + T.questions(state).map(q => q.q + ' ' + (q.options || []).map(o => o.label).join(' ')).join('\n');
const seals = { plan: 'a3f9c2d17e8b4c0a9f1e2d3c4b5a69788776655443322110', planAt: '2 November 2026' };
const blind = (n, places, extra) => Object.assign({ method: 'blocked_within_place', groups: ['catalyst A', 'catalyst B'], k: 2, n, blocks: ['place'], balance: { allGroupsEveryPlace: true }, keyFingerprint: 'f'.repeat(64), fingerprint: 'e'.repeat(64),
  list: Array.from({ length: n }, (_, i) => ({ id: 'U' + i, place: places[i % places.length], code: 'AB' })) }, extra || {});

test('R1: a plain study (no sign of animals) has no numbering and no animal words anywhere', () => {
  const s = { A: { groups: ['old method', 'new method'], factor: 'given', measure: 'test score', placeWord: 'classroom', allocation: blind(8, ['room 1', 'room 2']), codes: { perUnit: true } }, seals, stage: 'end', tense: 'past' };
  assert.ok(T.fill(s).every(f => f.numbered === false), 'no numbering');
  assert.doesNotMatch(all(s), /animal|\bcage|shelf|mice|mouse|genotype|husbandry|welfare/i);
  /* nothing at all said: still not an animal study */
  assert.ok(T.fill({ A: { groups: ['x', 'y'] }, seals }).every(f => f.numbered === false));
  /* a positive sign brings numbering back */
  for (const sign of [{ species: 'mouse' }, { housing: 'single' }, { perCage: 3 }, { orgs: ['animals'] }, { animal: true }]) assert.ok(T.fill({ A: Object.assign({ groups: ['x', 'y'] }, sign), seals }).every(f => f.numbered === true), JSON.stringify(sign));
});

test('R1/R3: a fume hood study says "fume hood", never place, cage or shelf; the blinded plan has no groups', () => {
  const s = { A: { groups: ['catalyst A', 'catalyst B'], factor: 'given', measure: 'yield', placeWord: 'fume hood', allocation: blind(8, ['hood 1', 'hood 2']), codes: { perUnit: false, groupCodeForPreparations: true } }, seals, stage: 'end', tense: 'past' };
  const t = text(s, ['4a', '4b', '5']);
  assert.match(t, /spread so that every treatment was in every fume hood used/);
  assert.match(t, /group code hid which preparation was which/);
  assert.doesNotMatch(t, /\bplaces?\b|cage|shelf|animal/i);
  assert.doesNotMatch(t, /seed/i);
  /* not balanced: no balance claim, and the plural is a proper one */
  const nb = { A: Object.assign({}, s.A, { placeWord: 'shelf', allocation: blind(8, ['s1', 's2'], { balance: { allGroupsEveryPlace: false } }) }), seals, stage: 'end', tense: 'past' };
  assert.match(text(nb, ['4b']), /spread over 2 shelves, but not every treatment was in every shelf/);
  assert.doesNotMatch(text(nb, ['4b']), /shelfs/);
});

test('R2: factors that vary but are not the block are listed as not balanced', () => {
  const s = { A: { groups: ['a', 'b'], factor: 'given', measure: 'y', allocation: blind(8, ['Run 1', 'Run 2'], { blocks: ['run'], varies: ['batch', 'day'], placeWord: 'run' }) }, seals, stage: 'end', tense: 'past' };
  const t = text(s, ['4a', '4b']);
  assert.match(t, /Batch and day vary and are not balanced; the analysis should include them/);
  assert.match(t, /every a is in every run used|every given treatment is in every run used|in every run used/);
});

test('R9: wording', () => {
  assert.match(text({ A: { groups: ['a', 'b'], factor: 'given', sizing: { design: 'groups', method: 'Welch t', unit: 'subjects', perGroup: 4, total: 8, loss: 0.025, perGroupFinal: 5, totalFinal: 10 } }, seals }, ['2b']), /Allowing for 2\.5% expected to be lost/);
  /* crossover: random, said so */
  const cr = text({ A: { groups: ['a', 'b'], factor: 'given', allocation: blind(8, ['p1', 'p2'], { method: 'crossover' }) }, seals, stage: 'end', tense: 'past' }, ['4a']);
  assert.match(cr, /at random/);
  assert.doesNotMatch(cr, /using the crossover method/);
  /* a plan says what will happen; a preparation code is reachable with a code for each unit too */
  const plan = text({ A: { groups: ['a', 'b'], factor: 'given', blinding: { conduct: 'no', assess: 'no' }, allocation: blind(4, ['p1', 'p2']), codes: { perUnit: true, groupCodeForPreparations: true } }, seals, stage: 'plan' }, ['5']);
  assert.match(plan, /will carry its own code/);
  assert.match(plan, /A group code, as well as a code for each unit, will hide which preparation is which/);
  assert.doesNotMatch(plan, /carried/);
});

test('S1: the report state holds no group, no seed and no group code', async () => {
  const A = await load();
  const rows = ['a', 'a', 'a', 'b', 'b', 'b'], values = [1, 2, 3, 3, 4, 5];
  const results = { y: await Adapter.analyse(A, { groups: rows, values, order: ['a', 'b'] }) };
  const plan = { title: 't', species: 'mouse', unit: { one: 'mouse', many: 'mice' }, factor: { one: 'diet', many: 'diets', on: 'on', arrive: 'fed' }, measures: [{ key: 'y', name: 'y', unit: 'g' }],
    allocation: { method: 'blocked', groups: ['a', 'b'], seed: 987654, list: [{ id: 'u1', group: 'a', place: 'P1', code: 'AB' }, { id: 'u2', group: 'b', place: 'P1', code: 'CD' }, { id: 'u3', group: 'a', place: 'P2', code: 'EF' }], blocks: ['place'], groupCodes: { a: 'XY' } },
    measureOrder: { method: 'random', seed: 5, list: [{ id: 'u1', order: 1 }] }, codes: { perUnit: true, groupCodeForPreparations: true, groupCodes: { a: 'XY' } } };
  const data = { entered: 6, ids: 'u1 to u6', measuredNoun: 'weights', measured: ['y'], leftOut: [], software: { tally: '1', engine: '1' }, table: { columns: [{ name: 'g' }, { name: 'y' }], rows: [['a', 1]] } };
  const st = W.arriveState(plan, results, data);
  const json = JSON.stringify(st.A);
  assert.ok(!/"group"|"seed"|987654|XY|"code":"/.test(json), json.slice(0, 400));
  assert.equal(st.A.allocation.balance.allGroupsEveryPlace, false, 'the balance is worked out before the groups are dropped');
});

test('R2b: with l1i blocks (balanced first, then the varying ones) only the balanced block is said to form blocks; operator reads as a person', () => {
  const s = { A: { groups: ['a', 'b'], factor: 'given', measure: 'y', allocation: blind(8, ['Run 1', 'Run 2'], { blocks: ['run', 'batch', 'operator'], varies: ['batch', 'operator'], placeWord: 'run' }) }, seals, stage: 'end', tense: 'past' };
  const t = text(s, ['4a', '4b']);
  assert.match(t, /Run was used to form blocks, so the analysis should include it\./);
  assert.doesNotMatch(t, /[Bb]atch[^.]*used to form blocks/);
  assert.doesNotMatch(t, /[Oo]perator/);
  assert.match(t, /the person doing the work/);
});
