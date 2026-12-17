// Job send-back (2 Dec 2026): the suggestion record and the send-back file, no browser. Run from tally/: node --test tests/send-back.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const mem = {};
const S = require('../source/web/send-back.js');
S.use({ get: id => (id in mem ? JSON.parse(mem[id]) : null), put: (id, o) => { mem[id] = JSON.stringify(o); } });
const screens = [
  { id: 'g_data', type: 'choice', text: 'First: have you collected any results?', options: [{ id: 'plan', label: 'No, I am planning it' }, { id: 'seen', label: 'Yes' }] },
  { id: 'o_source', type: 'choice', text: 'Where do the {subjects} come from?', options: 'source_options' },
  { id: 'o_measures', type: 'multi', text: 'What will you measure on each {subject}?', options: 'chosen_measures' },
  { id: 'o_given', type: 'text', text: 'What is it called?' },
  { id: 'o_kind', type: 'choice', text: 'Which {thing}?', options: [{ id: 'a', label: 'The {thing} I named' }, { id: 't', label: 'Something else, type it', typein: true }] },
];
const flow = ['start', 'g_data', 'o_source', 'o_measures', 'o_given', 'o_kind'];
globalThis.TRIAL_PACKS = { plants: { source_options: [{ id: 'buy', label: 'We buy the {subjects}' }] } };

test('reached: history plus the question on view, in flow order, no unreached question', () => {
  const r = S.reached(flow, [1, 2], 3, { g_data: { id: 'plan' } }, screens, 'plants');
  assert.deepEqual(r.map(q => q.id), ['g_data', 'o_source', 'o_measures']);
  assert.deepEqual(r.map(q => q.n), [1, 2, 3]);
  assert.ok(!r.some(q => q.id === 'o_given' || q.id === 'o_kind'));
});
test('reached: an answered question counts when the way back was reset by another screen', () => {
  const r = S.reached(flow, [], 3, { g_data: { id: 'plan' }, o_source: { id: 'buy' } }, screens, 'plants');
  assert.deepEqual(r.map(q => q.id), ['g_data', 'o_source', 'o_measures']);
});
test('answers: fixed choices kept; typed, user-made lists and text answers are left out', () => {
  assert.equal(S.answerText(screens[0], { id: 'plan' }, 'plants'), 'No, I am planning it');
  assert.equal(S.answerText(screens[1], { id: 'buy' }, 'plants'), 'We buy the [your word for the subjects]');
  assert.equal(S.answerText(screens[2], { ids: ['ht'] }, 'plants'), null, 'a list built from the user\'s columns is never kept');
  assert.equal(S.answerText(screens[3], { text: 'Zebra-77' }, 'plants'), null);
  assert.equal(S.answerText(screens[4], { id: 't', text: 'Zebra-77' }, 'plants'), null, 'typed');
});
test('the file: fixed labels, version, tests, masked words, no sheet values or names', () => {
  const qs = S.reached(flow, [1, 2], 2, { g_data: { id: 'plan' }, o_source: { id: 'buy' } }, screens, 'plants');
  const t = S.fileText({ version: '0.9.1', date: '2026-12-02 10:30', tests: ['Welch t test'], questions: qs, suggestions: [{ ref: 'q:o_source', text: 'Ask about the tray.\nThen the pot.' }, { ref: 'screen:data', text: 'Paste a column.' }, { ref: 'q:o_given', text: 'dropped: not reached' }] });
  assert.match(t, /^Tally trial suggestions\. No data\.\nTally version: 0\.9\.1\nSaved: 2026-12-02 10:30\nTests run: Welch t test\n/);
  assert.match(t, /Question 2: Where do the \[your word for the subjects\] come from\?\nAnswer: We buy the \[your word for the subjects\]/);
  assert.match(t, /Suggestion on question 2: Ask about the tray\.\n  Then the pot\./);
  assert.match(t, /Suggestion on screen Datasheet: Paste a column\./);
  assert.ok(!t.includes('not reached'), 'a suggestion on a question not reached is not written');
  assert.ok(!/\{|\}/.test(t));
});
test('record: kept per project, cleaned on reading, edited and removed', () => {
  assert.equal(S.add('p9', 'q:o_source', 'one'), true); assert.equal(S.add('p9', 'screen:plan', 'two'), true);
  assert.equal(S.add('p9', 'bad ref', 'x'), false); assert.equal(S.add('p9', 'q:a', '   '), false);
  S.add('p9', 'q:o_source', 'one edited', 0); S.see('p9', 'data'); S.see('p9', 'nonsense'); S.see('p9', 'data');
  let o = S.load('p9'); assert.deepEqual(o.items.map(i => i.text), ['one edited', 'two']); assert.deepEqual(o.seen, ['data']);
  assert.equal(S.load('other').items.length, 0);
  mem.p9 = JSON.stringify({ items: [{ ref: 'q:x', text: 'ok‮' }, { ref: '<b>', text: 'no' }, 5], seen: ['plan', 'x', 3] });
  o = S.load('p9'); assert.deepEqual(o, { items: [{ ref: 'q:x', text: 'ok' }], seen: ['plan'] });
  S.remove('p9', 0); assert.equal(S.load('p9').items.length, 0);
});
test('email and file name', () => {
  assert.match(S.fileName(new Date(2026, 11, 2, 14, 32)), /^tally-suggestions-2026-12-02-1432\.txt$/);
  const m = S.mailto('f.txt', 'short'); assert.ok(m.startsWith('mailto:tallytrial@oscail.app?subject='));
  assert.ok(!S.mailto('f.txt', 'x'.repeat(3000)).includes('xxxx'), 'a long text is attached, not put in the link');
  assert.equal(S.ADDRESS, 'tallytrial@oscail.app');
});

/* fix round 3 Dec 2026 (trial walk faults 3 and 11): the file from the project page, whichever project is open, and the questions in the tense they were asked */
const past = [
  { id: 'g_data', type: 'choice', text: 'First: have you collected any results?', options: [{ id: 'plan', label: 'No, I am planning it' }, { id: 'seen', label: 'Yes' }] },
  { id: 'o_measures', type: 'text', text: 'From each {subject}, what will you measure?', text_done: 'From each {subject}, what did you measure?' },
  { id: 'o_together', type: 'choice', text: 'Kept apart?', options: [{ id: 'alone', label: 'Alone' }] },
  { id: 'o_later', type: 'text', text: 'Anything else?' },
];
const pflow = ['start', 'g_data', 'o_measures', 'o_together', 'o_later'];
globalThis.TRIAL_PACKS.plants.overrides = { o_together: { text: 'Will each {subject} be on its own?', text_done: 'Was each {subject} on its own?' } };
test('fault 11: a finished study lists its questions as asked, in the past tense (pack wording too)', () => {
  const r = S.reached(pflow, [1, 2], 3, { g_data: { id: 'seen' } }, past, 'plants');
  assert.equal(r[1].text, 'From each {subject}, what did you measure?');
  assert.equal(r[2].text, 'Was each {subject} on its own?');
  const t = S.fileText({ version: '1', date: 'd', tests: [], questions: r, suggestions: [] });
  assert.match(t, /Question 2: From each \[your word for the subject\], what did you measure\?/);
  const plan = S.reached(pflow, [1, 2], 3, { g_data: { id: 'plan' } }, past, 'plants');
  assert.equal(plan[1].text, 'From each {subject}, what will you measure?', 'a planned study keeps the future wording');
  assert.equal(plan[2].text, 'Will each {subject} be on its own?');
});
test('fault 3: the file is made from the project\'s own stored run, with every question reached and every suggestion written', () => {
  const run = { history: [1, 2], at: 3, answers: { g_data: { id: 'seen' } }, pack: 'plants' };
  const items = [{ ref: 'q:o_measures', text: 'Let me type two measurements at once.' }, { ref: 'q:o_later', text: 'Seen once, then went back.' }, { ref: 'screen:data', text: 'Paste a column.' }];
  const qs = S.questionsOf(run, pflow, past, items);
  assert.deepEqual(qs.map(q => q.id), ['g_data', 'o_measures', 'o_together', 'o_later'], 'a question that carries a suggestion was reached when it was written');
  const t = S.fileText({ version: '1', date: 'd', tests: ["Welch's t-test, two-sided"], questions: qs, suggestions: items });
  assert.match(t, /Question 1: First: have you collected any results\?\nAnswer: Yes/);
  assert.match(t, /Suggestion on question 2: Let me type two measurements at once\./);
  assert.match(t, /Suggestion on question 4: Seen once, then went back\./);
  assert.match(t, /Suggestion on screen Datasheet: Paste a column\./);
  assert.deepEqual(S.questionsOf(null, pflow, past, []), [], 'no run: no questions');
  assert.deepEqual(S.questionsOf({ answers: 'x', history: 'y' }, pflow, past, [{ ref: 'q:__proto__', text: 'x' }]), [], 'a broken record gives no questions');
});
