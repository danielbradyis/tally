// Plan-novice L4e (10 Dec 2026): a screen the flow accepts "Not sure" on (unsure_ok in questions.json) counts as answered in the
// chooser too, with the same predicate (TrialChoice.isOpenAnswer, used by engine.js openRequired); the chooser then takes the
// default that Not sure stands for and says so. A screen that is not unsure_ok stays open (no-guessing.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from './load.mjs';
const { C } = load();
const W = { measure: 'weight', subject: 'mouse', subjects: 'mice', holder: 'cage', holders: 'cages' };
const base = o => Object.assign({ differs: 'yes', kind: 'number', amounts: 'one', cross: 'one', when: 'end', sexQ: null, second: 'no', unsure: [], holders: { shared: false }, words: W, positive: true, blocks: [], tied: [], sexesBoth: false, reps: null, lines: { count: 1, q: null } }, o);
const Q = JSON.parse(readFileSync(new URL('../questions.json', import.meta.url), 'utf8')).screens;
const unsureOk = Q.filter(q => q.unsure_ok).map(q => q.id);

test('the shared predicate: Not sure is open unless the question says it is accepted', () => {
  assert.equal(typeof C.isOpenAnswer, 'function');
  assert.equal(C.isOpenAnswer(undefined, true), true);
  assert.equal(C.isOpenAnswer({ id: 'ns' }, false), true);
  assert.equal(C.isOpenAnswer({ id: 'nd' }, true), false);
  assert.equal(C.isOpenAnswer({ nd: true }, true), false);
  assert.equal(C.isOpenAnswer({ id: 'dk' }, true), false);
  assert.equal(C.isOpenAnswer({ id: 'yes' }, false), false);
});
const CASES = [
  ['q_second', { second: 'nd' }, /anything else differs|taken as nothing else/i],
  ['o_when', { when: 'nd' }, /not decided; taken as once/],
  ['o_when_event', { kind: 'time', checks: 'nd' }, /How often they are checked: not decided; taken as every 2 or 3 days/],
  ['o_length_event', { kind: 'time', endLen: 'nd' }, /How long checking goes on: not decided; no stop time is assumed/],
  ['q_zero', { scale: 'ns' }, /no log scale/],
  ['q_course', { when: 'daily', course: 'ns' }, /last reading/],
  ['s_place', { unsure: [{ label: 'the place', how: 'plan', screen: 's_place' }] }, /every side will be in each level/],
  ['s_runs', { unsure: [{ label: 'the repeat of the experiment', how: 'plan', screen: 's_runs' }] }, /every side will be in each level/],
  ['s_start', { unsure: [{ label: 'the start day', how: 'plan', screen: 's_start' }] }, /every side will be in each level/],
  ['o_who', { unsure: [{ label: 'the person measuring', how: 'plan', screen: 'o_who' }] }, /every side will be in each level/],
  ['s_mday', { unsure: [{ label: 'the measuring day', how: 'plan', screen: 's_mday' }] }, /every side will be in each level/],
  ['s_mtime', { unsure: [{ label: 'the time of day', how: 'plan', screen: 's_mtime' }] }, /every side will be in each level/],
  ['s_mplace', { unsure: [{ label: 'the measuring place', how: 'plan', screen: 's_mplace' }] }, /every side will be in each level/],
];
for (const [screen, o, say] of CASES) {
  test('Not sure on ' + screen + ' reaches a test with the default stated', () => {
    assert.ok(unsureOk.includes(screen), screen + ' is unsure_ok in questions.json');
    const ch = C.choose(base(Object.assign({ unsureOk }, o)));
    assert.ok(ch.id, 'a test is chosen: ' + ch.unsupported);
    assert.ok(ch.assumed.some(a => say.test(a)), 'the default is stated: ' + ch.assumed.join(' | '));
    assert.equal(C.choose(base(o)).id, null, 'without the list of accepted screens the old rule holds (no-guessing.test.mjs)');
  });
}
test('a screen that is not unsure_ok stays open', () => {
  const ch = C.choose(base({ unsureOk, amounts: 'nd' }));   // o_cross became unsure_ok in plan-novice L4h (10 Dec 2026); o_amounts is not
  assert.equal(unsureOk.includes('o_amounts'), false);
  assert.equal(ch.id, null); assert.equal(JSON.stringify(ch.open), '["o_amounts"]');
});
test('shared holders and a time not every subject reaches: Not sure on o_length_event stays open', () => {
  const sh = { shared: true, alone: false, perSide: 4, per: 4 };
  const ch = C.choose(base({ unsureOk, kind: 'time', endLen: 'nd', holders: sh }));
  assert.equal(ch.id, null);
  assert.equal(JSON.stringify(ch.open), '["o_length_event"]');
  assert.match(ch.unsupported, /the end is needed because subjects sharing a holder/);
  const named = C.choose(base({ unsureOk, kind: 'time', endLen: 'typed', holders: sh }));
  assert.ok(named.id, 'a named length reaches the share test: ' + named.unsupported);
  assert.ok(/planned end/.test(JSON.stringify(named)), 'the end is stated');
  const all = C.choose(base({ unsureOk, kind: 'time', endLen: 'nd', holders: sh, allReach: true }));
  assert.notEqual(JSON.stringify(all.open || []), '["o_length_event"]', 'an event every subject reaches needs no end');
  const un = C.choose(base({ unsureOk, kind: 'time', endLen: 'nd' }));
  assert.ok(un.id, 'unshared subjects: censoring needs no named end');
});
