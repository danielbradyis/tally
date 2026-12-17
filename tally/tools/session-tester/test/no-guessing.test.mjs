// No guessing (job no-guessing, 4 Dec 2026; Daniel: Tally must never guess a fact that can change the result).
// Step 0 pinned what choice.js did before: a risky fact "not decided" or "not sure" was filled in with a default and an
// "assumed" line nobody saw. Now each such fact is open: no test is chosen, nothing is filled in, and the answer says
// what is still to answer with the question it belongs to. The same facts, answered, still reach a test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';
const { C } = load();
const W = { measure: 'weight', subject: 'mouse', subjects: 'mice', holder: 'cage', holders: 'cages' };
const base = o => Object.assign({ differs: 'yes', kind: 'number', amounts: 'one', cross: 'one', when: 'end', sexQ: null, second: 'no', unsure: [], holders: { shared: false }, words: W, positive: true, blocks: [], tied: [], sexesBoth: false, reps: null, lines: { count: 0, q: null }, covariates: [], covariatesNot: [], several: null, secondInfo: { name: '', levels: 0, crossed: 'nd' }, unitAssumed: [], unitCautions: [], scale: 'no' }, o);
const two = rule => ({ rule, items: [{ label: 'a', kind: 'number', role: 'main' }, { label: 'b', kind: 'number', role: 'main' }] });
// [name, open facts, the screen to answer, the same facts answered, the test then]
const RISKY = [
  ['crossover (pairing)', { cross: 'nd' }, 'o_cross', { cross: 'one' }, 'welch'],
  ['other amounts or other things (number of sides)', { amounts: 'nd' }, 'o_amounts', { amounts: 'one' }, 'welch'],
  ['who decides the amount (number of sides)', { amountWho: 'nd' }, 's_amount_who', { amountWho: 'self' }, 'welch'],
  ['anything else differs on purpose (groups)', { second: 'nd' }, 'q_second', { second: 'no' }, 'welch'],
  ['every combination of the second thing (groups)', { second: 'yes', secondInfo: { name: 'diet', levels: 2, crossed: 'nd' } }, 'q_second_mix', { second: 'yes', secondInfo: { name: 'diet', levels: 2, crossed: 'yes' } }, 'twoway'],
  ['when it is measured (repeated readings)', { when: 'nd' }, 'o_when', { when: 'end' }, 'welch'],
  ['how often checked (censoring)', { kind: 'time', checks: 'nd' }, 'o_when_event', { kind: 'time', checks: 'daily' }, null],
  ['females and males (aim)', { sexQ: 'ns', sexesBoth: true }, 'q_sex', { sexQ: 'allow', sexesBoth: true }, 'additive'],
  ['strain or line (aim)', { lines: { count: 2, q: 'ns' } }, 'q_line', { lines: { count: 2, q: 'allow' } }, 'additive'],
  ['zero or below (kind of number)', { scale: 'ns' }, 'q_zero', { scale: 'raw' }, 'welch'],
  ['which reading over time (aim)', { when: 'daily', course: 'ns' }, 'q_course', { when: 'daily', course: 'last' }, 'ancova'],
  ['one or all main results (aim)', { several: two('ns') }, 'q_both', { several: two('one') }, 'welch'],
  ['every side in each start day (blocks)', { unsure: [{ label: 'the start day', how: 'done', screen: 's_start_done' }] }, 's_start_done', { unsure: [] }, 'welch'],
  ['a run not decided (blocks, planning)', { unsure: [{ label: 'the repeat of the experiment', how: 'plan', screen: 's_runs' }] }, 's_runs', { unsure: [] }, 'welch'],
  ['any screen the flow passes as open (unit, holder, censoring)', { open: [{ screen: 's_parent', what: 'Who gets it?' }] }, 's_parent', { open: [] }, 'welch'],
];
for (const [name, o, screen, answered, id] of RISKY) {
  test('not decided or not sure gives no test, and nothing filled in: ' + name, () => {
    const ch = C.choose(base(o));
    assert.equal(ch.id, null, 'no test');
    assert.equal(ch.assumed.length, 0, 'nothing assumed');
    assert.ok(ch.open.includes(screen), ch.open.join());
    assert.match(ch.unsupported, /^Not answered yet: .+\. Tally needs these answers to choose the test\.$/);
    assert.equal(ch.blockers.code, 'not_answered'); assert.ok(ch.blockers.answers.some(a => a.screen === screen && a.what && a.instead === 'an answer' && a.test === ''), 'names the question, never what an answer would give');
    assert.match(ch.blockers.todo, /^Answer the questions listed/);
    assert.equal(/will (give|use|run)|would (give|use|run)|taken as|assum/i.test(ch.unsupported), false, 'never says what an answer does');
  });
  test('the same fact answered reaches a test: ' + name, () => {
    const ch = C.choose(base(answered));
    assert.equal(ch.open, undefined);
    if (id) assert.equal(ch.id, id); else assert.ok(ch.id || ch.unsupported, 'answered: the usual route');
    assert.equal(ch.assumed.some(a => /not decided|not sure/.test(a)), false, 'no not-decided line');
  });
}
test('several open facts are all listed, each once', () => {
  const ch = C.choose(base({ cross: 'nd', when: 'nd', open: [{ screen: 'o_cross', what: 'x' }, { screen: 'o_together', what: 'Will they live alone or together?' }] }));
  assert.equal(JSON.stringify(ch.open), JSON.stringify(['o_cross', 'o_when', 'o_together']));
});
test('nothing given on purpose, not decided: still no test with its own reason (no guess there before either)', () => {
  const ch = C.choose(base({ differs: 'nd' })); assert.equal(ch.id, null); assert.match(ch.unsupported, /not decided yet/);
});
test('openOf is exported for the flow and the tests', () => { assert.equal(typeof C.openOf, 'function'); assert.equal(C.openOf(base({})).length, 0); });
