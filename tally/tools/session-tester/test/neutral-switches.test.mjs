// Job plan-novice L4f (10 Dec 2026): the neutral field pack (the pack for a field with no pack of its own) reaches every design.
// One case per switch: a shared portion (reach), crossover, an event for the time measure, a second amount.
// Run from tally/: node --test tools/session-tester/test/neutral-switches.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const tally = path.resolve(import.meta.dirname, '..', '..', '..'), web = path.join(tally, 'source', 'web');
const c = vm.createContext({ console, localStorage: { getItem: () => null, setItem: () => {} } });
c.globalThis = c; c.UI = { el: () => ({}) }; c.TRIAL_PACKS = {};
c.OSCAIL_FIELD_TREE = JSON.parse(fs.readFileSync(path.join(tally, '..', 'shared', 'field-chooser', 'field-tree.json'), 'utf8'));
for (const f of ['i18n.js', 'field.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), c, { filename: f });
const N = JSON.parse(JSON.stringify(c.TallyField.neutral()));

test('neutral reach: a form that reaches a whole container, so "shared" is asked and holder designs are reachable', () => {
  assert.ok(N.given_forms.some(f => f.reach === true));
  assert.notEqual(N.given_forms.find(f => f.id === 'added').reach, true, 'the common form stays unshared: reach asked of every plan would leave a Not sure with no test');
  assert.ok(N.words.holder && N.features.housing !== 'none');
});
test('neutral crossover: on in the plain pack and in the two kinds that take its switches (things, else), so o_cross is asked', () => {
  assert.equal(N.features.crossover, true);
  const Q = JSON.parse(fs.readFileSync(path.join(tally, 'tools', 'session-tester', 'questions.json'), 'utf8'));
  for (const k of ['things', 'else']) { assert.equal(Q.kinds[k].from, 'neutral'); assert.equal(Q.kinds[k].features.crossover, true, k); }
});
test('neutral event: the time measure names what happens, so the proportional-hazards question is asked', () => {
  const t = N.measures.find(m => m.kind === 'time');
  assert.ok(t && t.event);
});
test('neutral amounts: two measures of kind number, so a correlation, a regression and a partial correlation are not forced to ranks', () => {
  assert.ok(N.measures.filter(m => m.kind === 'number').length >= 2);
});
test('neutral wording stays plain: no field noun in the new words', () => {
  const t = JSON.stringify([N.line_options, N.words, N.measures]).toLowerCase();
  for (const w of ['mouse', 'mice', 'fly', 'flies', 'cell', 'plant', 'patient', 'pupil', 'strain', 'cage', 'dies']) assert.equal(new RegExp('\\b' + w + '\\b').test(t), false, w);
});

// Job plan-novice L4h (10 Dec 2026): a novice who does not know always has a way forward.
import { load } from './load.mjs';
const { C } = load();
const QS = JSON.parse(fs.readFileSync(path.join(tally, 'tools', 'session-tester', 'questions.json'), 'utf8')).screens;
const scr = id => QS.find(q => q.id === id);
const unsureOk = QS.filter(q => q.unsure_ok).map(q => q.id);
const WD = { measure: 'weight', subject: 'subject', subjects: 'subjects', holder: 'container', holders: 'containers' };
const fx = o => Object.assign({ differs: 'yes', kind: 'number', amounts: 'one', cross: 'one', when: 'end', sexQ: null, second: 'no', unsure: [], holders: { shared: false }, words: WD, positive: true, blocks: [], tied: [], sexesBoth: false, reps: null, lines: { count: 1, q: null }, unsureOk }, o);
const states = ch => 'id ' + ch.id + ' ' + (ch.unsupported || '') + ' ' + (ch.open || []).join();

test('neutral lines: the plain pack offers lines, so o_line and q_line are asked', () => {
  assert.ok(Array.isArray(N.line_options) && N.line_options.length >= 2);
});
test('o_cross: the not-decided option reads Not sure and is accepted; the chooser takes different ones on each side and says so', () => {
  const o = scr('o_cross').options.find(x => x.id === 'nd');
  assert.equal(o.label, 'Not sure'); assert.equal(scr('o_cross').unsure_ok, true);
  const ch = C.choose(fx({ cross: 'nd' }));
  assert.ok(ch.id, states(ch));
  assert.ok(ch.assumed.some(a => /each one could have both.*taken as no/.test(a)), ch.assumed.join('|'));
});
test('o_line: a Not sure that is not a line, and q_line accepts Not sure; the part finishes and a test is chosen', () => {
  const l = scr('o_line'); assert.ok((l.extra || []).some(x => x.id === 'nd' && x.label === 'Not sure'));
  assert.equal(scr('q_line').unsure_ok, true);
  const ch = C.choose(fx({ lines: { count: 3, q: 'ns' } }));
  assert.ok(ch.id, states(ch));
  assert.ok(ch.assumed.some(a => /not sure/.test(a)), ch.assumed.join('|'));
  const none = C.choose(fx({ lines: { count: 0, q: null } }));
  assert.ok(none.id, states(none));
});
test('o_event: Not sure is offered, the plan stays whole and a test is chosen for a time', () => {
  const e = scr('o_event'); assert.ok(e.options.some(x => x.id === 'ns' && x.label === 'Not sure'));
  assert.notEqual(e.required, true);
  const ch = C.choose(fx({ kind: 'time', checks: 'daily' }));
  assert.ok(ch.id || ch.unsupported, states(ch));
});
test('exposure: asked only for a count, with Not sure, accepted', () => {
  const q = scr('q_exposure'); assert.ok(q, 'q_exposure exists');
  assert.equal(q.required, true); assert.equal(q.unsure_ok, true);
  assert.deepEqual(q.options.map(x => x.id), ['same', 'varies', 'ns']);
  assert.deepEqual(q.when, [{ c: 'main_count' }]);
  const txt = JSON.stringify([q.text, q.options]).toLowerCase();
  for (const w of ['exposure', 'offset', 'poisson', 'rate ratio', 'variance', 'distribution']) assert.equal(txt.includes(w), false, w);
});
test('exposure: Not sure takes equal exposure and says so; unequal exposure reaches the negative binomial route', () => {
  const ns = C.choose(fx({ kind: 'count', exposure: 'ns' }));
  assert.ok(ns.id, states(ns));
  assert.ok(ns.assumed.some(a => /same time or area.*not sure.*taken as yes/.test(a)), ns.assumed.join('|'));
  const v = C.choose(fx({ kind: 'count', exposure: 'varies' }));
  assert.equal(v.id, 'nbreg', states(v));
});

test('wording of Not sure assumptions echoes the screen (o_cross, q_exposure, q_second, crossed)', () => {
  const cr = C.choose(fx({ cross: 'nd' }));
  assert.ok(cr.assumed.some(a => /each one could have both.*: not sure; taken as no/.test(a)), cr.assumed.join('|'));
  const ns = C.choose(fx({ kind: 'count', exposure: 'ns' }));
  assert.ok(ns.assumed.some(a => /same time or area: not sure; taken as yes/.test(a)));
  assert.ok(ns.assumed.some(a => /Record the time or amount of material behind each count; if they differ, answer 'No, it differs from one to the next' and the counts are compared as rates\./.test(a)), ns.assumed.join('|'));
  const same = C.choose(fx({ kind: 'count', exposure: 'same' }));
  assert.equal(same.assumed.some(a => /same time or area/.test(a)), false, 'same: nothing printed');
  const un = C.choose(fx({ kind: 'count' }));
  assert.ok(un.assumed.some(a => /same time or area: not asked; taken as yes/.test(a)));
  const sn = C.choose(fx({ second: 'nd' }));
  assert.ok(sn.assumed.some(a => /not decided; taken as nothing else.*changes the test and the sample size/.test(a)), sn.assumed.join('|'));
});
