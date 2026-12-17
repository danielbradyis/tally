// The trial 6 fixes Daniel approved on 11 November 2026 ("2026-11-08 Trial 6 fixes (numbered, for Daniel).md"),
// ported from tools/trial-player on 19 November 2026 (faults.md of trial 1, section E task 1): one check per fix
// number. Fixes 13 and 20 were dropped by Daniel; 22 (3Rs layouts) was not built in the trial player either.
// Run from tally/: node --test tools/session-tester/test/trial6-fixes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
const here = import.meta.dirname, dir = join(here, '..');
const Q = JSON.parse(readFileSync(join(dir, 'questions.json'), 'utf8'));
const ENGINE = readFileSync(join(dir, 'engine.js'), 'utf8');
const PACKS = Object.fromEntries(readdirSync(join(dir, 'packs')).filter(f => f.endsWith('.json')).map(f => [f.slice(0, -5), JSON.parse(readFileSync(join(dir, 'packs', f), 'utf8'))]));
const S = id => Q.screens.find(s => s.id === id);
const at = id => Q.screens.findIndex(s => s.id === id);
const labels = id => (S(id).options || []).map(o => o.label);
const has = (q, c) => (q.when || []).some(x => JSON.stringify(x) === JSON.stringify(c));
const cond = name => assert.ok(new RegExp(`\\b${name}: `).test(ENGINE), `engine fact ${name}`);
const slotOf = name => assert.ok(ENGINE.includes(`case '${name}':`), `engine slot ${name}`);

test('fix 1: lab animals are not asked how they are chosen; people get "How will people join the study?"', () => {
  const q = S('o_chosen'); assert.equal(q.text, 'How will {subjects} join the study?'); assert.ok(has(q, { f: 'consent' }));
  assert.deepEqual(labels('o_chosen'), ['They answer an invitation', 'Chosen at random from a list', 'Whole {holders}', 'Whole classes or clinics', 'Everyone available', 'Not decided yet']);
  cond('no_holder');
});
test('fix 2: no units screen; the unit is confirmed beside each measure', () => {
  assert.equal(S('o_units'), undefined);
  assert.equal(S('o_unit').each, 'measure'); assert.equal(S('o_unit').text, '{Each_measure} will be written in {each_unit_name}. Correct?');
  assert.deepEqual(labels('o_unit'), ['Correct', 'Use another unit']);
  assert.equal(S('o_unitask').each, 'measure'); assert.ok(Q.unit_names && Q.unit_names.g === 'grams');
  cond('each_unit_known'); cond('each_unit_unknown');
});
test('fix 3: "None of these: let me type my question"', () => {
  assert.equal(S('q_aim').extra[0].label, 'None of these: let me type my question');
});
test('fix 4: one result changes but not the other', () => {
  assert.equal(S('q_both').text, 'If {given} changed {one_not_other}, would that answer your question?');
  assert.deepEqual(labels('q_both'), ['Yes, one is enough', 'No, {both_all} must change', 'Not sure']);
  slotOf('one_not_other'); slotOf('both_all');
});
test('fix 5: how long the study runs is asked before how often', () => {
  assert.ok(at('o_length') < at('o_when') && at('o_length_done') < at('o_when'));
  assert.equal(S('o_length').text, 'How long will the study run, from the first day to the last reading?');
  assert.equal(S('o_when').text, 'How often will you measure {measure}?');
  assert.deepEqual(S('o_when').options.slice(0, 4).map(o => o.label), ['Every day', 'Every week', 'At the start and the end', 'Once, at the end']);
});
test('fix 6: one "What will they get?", then what it replaces; the "Is it alive?" screen goes', () => {
  assert.equal(S('o_form').text, 'What will the {subjects} get?');
  assert.equal(S('o_replaces').text, 'What does it replace in {usual_name}?'); assert.ok(at('o_replaces') > at('o_given'));
  assert.equal(S('o_usual_replace').text, '{Usual_name}, with {replaces}. Correct?'); assert.ok(has(S('o_usual'), { c: 'not_replaces' }));
  assert.equal(S('s_live'), undefined);
  for (const id of ['s_live_start', 's_live_same', 's_live_grow', 's_live_check', 's_live_new']) assert.ok(has(S(id), { c: 'form_live' }), id);
  assert.deepEqual(PACKS.mice.given_forms.map(g => g.label), ['A different diet that replaces an ingredient', 'Something added to the food', 'Something added to the water', 'A tablet or supplement', 'An injection', 'Live bacteria, yeast or cells']);
  for (const p of ['mice', 'flies', 'cells', 'silkworms']) assert.ok(PACKS[p].given_forms.some(g => g.live), `${p} has a live form`);
  cond('form_replaces'); cond('form_live');
});
test('fix 7: gentler "things you already know affect the result", with examples as answers', () => {
  const q = S('q_allow'); assert.equal(q.text, 'Should Tally allow for anything measured at the start, such as {allow_eg}?');
  assert.deepEqual(labels('q_allow'), ['Starting value (before the study)', 'Age', 'Sex', '{Origin}', 'Nothing I know of']); assert.ok(q.typein);
  slotOf('allow_eg');
});
test('fix 8: both sexes: just check it, or test it as its own question, with the cost under each', () => {
  const q = S('q_sex'); assert.deepEqual(labels('q_sex'), ['Just check it', 'Test it as its own question', 'Not sure']);
  assert.equal(q.options[0].note, 'No extra {subjects}.'); assert.equal(q.options[1].note, 'About four times as many {subjects}.');
});
test('fix 9: the question read back under a short heading', () => {
  assert.equal(S('q_summary').text, 'Your question, in short. Is this right?');
});
test('fix 10: one question for what differs between holders', () => {
  assert.equal(S('s_same'), undefined); assert.equal(S('s_diff'), undefined);
  assert.equal(S('s_differ').options, 'holder_diff_options'); assert.ok(has(S('s_differ'), { c: 'together' }));
  for (const [id, p] of Object.entries(PACKS)) if (p.words.holder && p.features.housing !== 'none' && id !== 'psychology') assert.ok(Array.isArray(p.holder_diff_options) && p.holder_diff_options[0].label === 'Nothing', id);
  assert.ok(ENGINE.includes("q.options === 'holder_diff_options' && ok(scr('s_place').when)"), 'the place is not asked twice');
});
test('fix 11: pooled and repeat readings only for a measure from a sample, with the measure named', () => {
  for (const id of ['s_pool_any', 's_repeat_any']) assert.ok(has(S(id), { c: 'has_sample' }), id);
  assert.equal(S('s_pool_any').text, "{Sample_measures}: is each reading from one {subject}'s {sample_of}?");
  assert.equal(S('s_repeat_any').text, '{repeat_head}Do you read each sample more than once, for example {repeat_eg}?');
  assert.ok(PACKS.mice.measures.find(m => m.id === 'glu').sample); assert.ok(PACKS.flies.measures.find(m => m.id === 'fat').sample);
  assert.ok(!PACKS.mice.measures.find(m => m.id !== 'glu' && /weight/i.test(m.label)).sample, 'body weight gets neither');
  cond('has_sample');
});
test('fix 12: "Who gets it?" only when breeding is involved', () => {
  const q = S('s_parent'); assert.equal(q.text, 'Who gets {given}?'); assert.ok(has(q, { a: 'o_source', is: ['breed'] }));
  assert.deepEqual(labels('s_parent').slice(0, 2), ['The {subjects} we measure', 'Their mothers']);
});
test('fix 14: "How big a change would matter to you?", in the unit or per cent, no example sizes', () => {
  const q = S('r_smallest'); assert.equal(q.text, 'How big a change in {measure} would matter to you?');
  assert.equal(q.unit_from, 'measure_pct'); assert.equal(q.nd, 'Not sure, show me what is usual'); assert.equal(q.nd_show, '{usual_change}');
  assert.ok(!q.options); slotOf('usual_change');
});
test('fix 15: compare before the end; welfare checks do not count', () => {
  const q = S('s_interim'); assert.equal(q.text, 'Will you compare {compare_what} before the end of the study?'); assert.equal(q.lead, '{welfare_line}');
  assert.equal(labels('s_interim')[1], 'Yes, at set points'); assert.equal(PACKS.mice.words.welfare_check, 'Weighing mice for their welfare');
});
test('fix 16: "Who will feed (give it) each day?"', () => {
  assert.equal(S('s_giver').text, '{giver_q}'); assert.deepEqual(labels('s_giver'), ['Me', 'Someone else', 'Several people', 'Not decided yet']);
  assert.equal(PACKS.mice.given_forms[0].give_q, 'Who will feed the {subjects} each day?'); slotOf('giver_q');
});
test('fix 17: carers may see only codes', () => {
  assert.ok(labels('r_carers').includes('They will see only codes')); assert.ok(labels('r_carers_done').includes('They saw only codes'));
});
test('fix 18: readings left out: "Could any of these happen?" with a list', () => {
  const q = S('r_other_excl'); assert.equal(q.type, 'multi'); assert.equal(q.text, 'Setting rules now protects your results. Could any of these happen?');
  assert.ok(labels('r_other_excl').includes('None of these')); cond('excl_any');
});
test('fix 19: Tally seals the plan; a public registry only as well', () => {
  assert.equal(S('r_register').text, 'Tally seals your plan with a date stamp before any results. Do you also want it in a public registry?');
  assert.deepEqual(labels('r_register'), ["No, Tally's seal is enough", 'Yes, a public registry as well']);
});
test('fix 21: the last section opens "Last part: how the study runs day to day."', () => {
  assert.equal(Q.sections.find(s => s.id === 's4').opening, 'Last part: how the study runs day to day.');
});
