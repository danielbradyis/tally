// Lessons L23, L24, L27, L34, L37 and L52 (faults.md section B) as checks. Run from tally/: node --test tools/lessons-check.test.mjs
// Each check must fail on a planted bad example and pass on a good one. On the session tester's questions, a hit
// fails the test unless it is in KNOWN below (lesson and screen); the fix tasks in faults.md section E clear them,
// and a known failure that no longer happens is reported, to be removed from the list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, checkAll, loadTester } from './lessons-check.mjs';

const one = (screens, packs) => ({ Q: { screens }, packs: packs || {} });
const run = (k, { Q, packs }) => CHECKS[k](Q, packs);
const choice = (id, text, options, when) => ({ id, type: 'choice', text, options: options.map(([i, label, w]) => ({ id: i, label, ...(w ? { when: w } : {}) })), ...(when ? { when } : {}) });

// planted bad example, then the good one, per lesson
const PLANTED = {
  L23: [
    one([choice('o_amounts', 'Will some get it at different amounts?', [['one', 'One amount only'], ['amounts', 'Different amounts']]),
      choice('s_amount', 'Will every one get the same amount?', [['same', 'Yes'], ['differs', 'No']])]),
    one([choice('o_amounts', 'Will some get it at different amounts?', [['one', 'One amount only'], ['amounts', 'Different amounts']]),
      choice('s_amount', 'Will every one get the same amount?', [['same', 'Yes'], ['differs', 'No']], [{ a: 'o_amounts', is: ['amounts'] }])]),
  ],
  L23dup: [
    one([choice('a1', 'How old are they?', [['x', 'Young']]), choice('a2', 'How old  are they?', [['x', 'Young']])]),
    one([choice('a1', 'How old are they?', [['x', 'Young']], [{ a: 'g_data', is: ['plan'] }]), choice('a2', 'How old are they?', [['x', 'Young']], [{ a: 'g_data', is: ['seen'] }])]),
  ],
  L24: [
    one([choice('s_when', 'When will they get it?', [['all', 'All day and night'], ['am', 'Mornings']])]),
    one([choice('s_when', 'When will they get it?', [['all', 'All day and night', [{ c: 'given_in_food' }]], ['am', 'Mornings']])]),
  ],
  L27: [
    one([{ id: 'o_name', type: 'text', text: 'What is it called?' }]),
    one([{ id: 'o_name', type: 'text', text: 'What is it called?', options: [{ id: 'a', label: 'Drug A', typein: 'Another' }] }]),
  ],
  L34: [
    one([choice('n_unit', 'What counts as one in your study?', [['m', 'Each mouse']])]),
    one([choice('o_cage', 'Will the mice share a cage?', [['y', 'Yes']])]),
  ],
  L37: [
    one([choice('q_main', 'Which weight gain matters most?', [['y', 'Right']])]),
    one([choice('q_main', 'Which weight change matters most?', [['y', 'Correct']])]),
  ],
  L37pack: [
    one([choice('q_main', 'Which change matters most?', [['y', 'Correct']])], { mice: { overrides: { q_main: { options: { y: 'Right' } } } } }),
    one([choice('q_main', 'Which change matters most?', [['y', 'Correct']])], { mice: { overrides: { q_main: { options: { y: 'Correct' } } } } }),
  ],
  L52: [
    one([choice('q_long', 'How will you record the measurement on each and every single day of the whole study?', [['a', 'By hand']])]),
    one([choice('q_short', 'Last part: the days. How will you record it each day?', [['a', 'By hand']])]),
  ],
  L52two: [
    one([choice('q_two', 'How old are they? Are they all male?', [['a', 'Young']])]),
    one([choice('q_one', 'How old are they?', [['a', 'Young']])]),
  ],
};
for (const [name, [bad, good]] of Object.entries(PLANTED)) {
  const k = name.slice(0, 3);
  test(`${name}: fails on the planted bad example and passes the good one`, () => {
    assert.ok(run(k, bad).length > 0, `${k} found nothing in the bad example`);
    assert.deepEqual(run(k, good), [], `${k} flagged the good example`);
  });
}

// Known failures on the session tester's words, 19 November 2026 (lesson and screen; words not changed by this check).
// Clearing task in faults.md section E in brackets.
const KNOWN = [
  'L24 o_vehicle', 'L24 s_whenday_done', 'L24 s_lot_all', 'L24 s_lot_all_done', // task 2
  'L27 o_line_name', 'L27 o_given', 'L27 o_replaces', // tasks 3 and 5
  'L34 n_groups', 'L34 s_holders', 'L34 r_register', 'L34 r3_reduce', 'L34 education:s_holders', 'L34 psychology:s_holders', 'L34 silk-materials:s_holders', 'L34 sports:s_holders', 'L34 chemistry:s_holders', 'L34 physics:s_holders', // task 5; r_register and r3_reduce also clash with fixes 19 and 22
  'L37 n_share_nod', // task 5
  'L52 o_reach', 'L52 s_sample', 'L52 s_live_same', 'L52 r_conceal', 'L52 r_conceal_done', 'L52 r3_replace', 'L52 psychology:o_together', 'L52 physics:o_differs', // task 5
];
test("the session tester's questions break no lesson beyond the known failures", t => {
  const { Q, packs } = loadTester(), hits = checkAll(Q, packs), keys = new Set(hits.map(h => `${h.lesson} ${h.screen}`));
  const fresh = hits.filter(h => !KNOWN.includes(`${h.lesson} ${h.screen}`));
  const cleared = KNOWN.filter(k => !keys.has(k));
  if (cleared.length) t.diagnostic(`known failures now cleared (remove from KNOWN): ${cleared.join(', ')}`);
  assert.deepEqual(fresh.map(h => `${h.lesson} ${h.screen}: ${h.problem}`), []);
});
