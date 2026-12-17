// Job chooser-a, step 0 (1 Dec 2026; tally/docs/jobs/chooser-network/API-BRIEF.md): tests of the field code as it is on main,
// written before any new code, for the parts steps 1 to 3 will touch: the record under "tally.field", the field packs a
// field maps to, what a new sheet and an open sheet take from it, and the words a plan keeps (TallyField.used).
// They pin what must stay true after the build; the gaps the brief names are confirmed by commands, in REPORT.md and test-log.txt.
// Run from tally/: node --test tests/field-step0.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const web = path.join(tally, 'source', 'web'), DIR = path.join(tally, 'tools', 'session-tester', 'packs');
const disk = () => Object.fromEntries(fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort().map(f => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))]));
const plain = v => JSON.parse(JSON.stringify(v));
const TREE = JSON.parse(fs.readFileSync(path.join(tally, '..', 'shared', 'field-chooser', 'field-tree.json'), 'utf8'));   // the page carries it (step 1)

/* field.js as the page loads it, over a storage kept in a Map */
function fieldCtx(stored, packs) {
  const mem = new Map(Object.entries(stored || {}));
  const c = vm.createContext({ console, localStorage: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } });
  c.globalThis = c; c.UI = { el: () => ({}) };
  c.TRIAL_PACKS = packs || disk(); c.OSCAIL_FIELD_TREE = TREE;
  for (const f of ['i18n.js', 'field.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), c, { filename: f });
  return { F: c.TallyField, mem, c };
}
const at = (x, id) => { x.c.TallyProjects = { currentId: () => id, project: () => ({ id }) }; };
const run = (pack, extra) => JSON.stringify(Object.assign({ visits: [], pack, at: 1 }, extra || {}));

test('step 0: a stored v1 record is read; a damaged one, or one of another version, counts as nothing chosen', () => {
  const ok = fieldCtx({ 'tally.field': '{"v":1,"field":"life.cells","skipped":false}' });
  assert.deepEqual([ok.F.need(), ok.F.chosen().name, ok.F.label()], [false, 'Cells in culture', 'Cells in culture']);   // step 2: the field tree names the study (the old group was "Cells")
  const sk = fieldCtx({ 'tally.field': '{"v":1,"field":null,"skipped":true}' });
  assert.deepEqual([sk.F.need(), sk.F.chosen(), sk.F.label()], [false, null, '']);
  const odd = fieldCtx({ 'tally.field': '{"v":1,"field":"no.such","skipped":false}' });
  assert.deepEqual([odd.F.need(), odd.F.chosen()], [true, null], 'an id this build does not know is not kept');
  for (const bad of ['', '{', 'null', '[]', '"life.cells"', '{"field":"life.cells"}', '{"v":"1","field":"life.cells"}']) assert.equal(fieldCtx({ 'tally.field': bad }).F.need(), true, JSON.stringify(bad));
});

test('step 0: every field pack the old groups name is one this build has, and sports and silk materials are in no group', () => {
  const x = fieldCtx(), have = Object.keys(disk());
  const named = plain(x.F.GROUPS.flatMap(g => g.subs.flatMap(s => s[2])));
  assert.deepEqual(named.slice().sort(), ['cells', 'education', 'flies', 'mice', 'plants', 'psychology', 'silkworms']);
  for (const p of named) assert.ok(have.includes(p), p);
  const unnamed = have.filter(p => !named.includes(p)).sort();
  assert.deepEqual(unnamed, ['chemistry', 'medicine', 'physics', 'silk-materials', 'sports'], 'sports and silk materials are reached only by the question list today');
  assert.deepEqual([x.F.GROUPS.length, x.F.GROUPS.flatMap(g => g.subs).length, x.F.GROUPS.filter(g => !g.subs.length).length], [6, 16, 2], 'six fields, sixteen sub-fields, two fields with none: the old tree');
});

test('step 0: apply() starts a NEW sheet with the pack only when the field is exactly one pack; a run that exists is never replaced', () => {
  const one = fieldCtx(); one.F.choose('social.psychology');
  assert.equal(one.F.apply(''), false); assert.equal(one.F.apply(null), false); assert.equal(one.mem.has('tally.questions.v1.p.'), false);
  assert.equal(one.F.apply('n1'), true); assert.equal(one.mem.get('tally.questions.v1.p.n1'), run('psychology'));
  one.mem.set('tally.questions.v1.p.n2', run(null, { answers: { g_data: { id: 'collected' } } }));
  assert.equal(one.F.apply('n2'), false); assert.equal(JSON.parse(one.mem.get('tally.questions.v1.p.n2')).pack, null, 'not even a run with no pack');
  for (const id of ['life.animals', 'life.microbes', 'else']) { const x = fieldCtx(); x.F.choose(id); assert.equal(x.F.apply('n3'), false, id); assert.equal(x.mem.has('tally.questions.v1.p.n3'), false, id); }
  const none = fieldCtx(); assert.equal(none.F.apply('n4'), false, 'nothing chosen: nothing set'); none.F.skip(); assert.equal(none.F.apply('n4'), false, 'Skip: nothing set');
});

test('step 0: setSheet() asks the question flow when it is there (the run it holds), with the one pack or null', () => {
  const calls = [];
  const x = fieldCtx(); x.c.TallyQuestions = { setPack: (id, p) => { calls.push([id, p]); return true; } };
  x.F.choose('life.plants'); assert.equal(x.F.setSheet('p1'), true);
  x.F.choose('life.animals'); x.F.setSheet('p1');
  x.F.choose('physical.physics'); x.F.setSheet('p1');
  /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (API-BRIEF step 5): setSheet changes a sheet only when its pack is no longer among the ticks and never writes null */
  assert.deepEqual(calls, [['p1', 'plants']]); /* the other two ticks have no word list and the sheet has no pack: nothing is asked, never null */
  assert.equal(x.F.setSheet(''), false); assert.equal(calls.length, 1);
  assert.deepEqual(x.mem.has('tally.questions.v1.p.p1'), false, 'the flow keeps the run; field.js writes nothing itself');
});

test('step 0: label() names the sheet\'s pack, else the field; the neutral pack is no field; a pack this build lacks is not named', () => {
  const x = fieldCtx({ 'tally.questions.v1.p.a': run('neutral'), 'tally.questions.v1.p.b': run('ghost'), 'tally.questions.v1.p.c': run('mice') });
  assert.equal(x.F.label(), ''); x.F.choose('life.plants');
  at(x, 'a'); assert.equal(x.F.label(), 'Plants', 'neutral: the field chosen');
  at(x, 'b'); assert.equal(x.F.label(), 'Plants', 'unknown pack: the field chosen');
  /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (API-BRIEF step 4): the chip names the sheet's own pack first, then the other ticks */
  at(x, 'c'); assert.equal(x.F.label(), 'Mice · Plants');
  /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (chooser-b, for the manager's yes) on Daniel's words: "Species and Strain are not offered by default: most fields do not use them, they are mostly biology" (raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) */
  assert.equal(fieldCtx().F.living(), false, 'nothing chosen: not offered');
});

test('step 0: used() gives the pack, its version and a copy of its words from the sheet\'s run; null while no pack is set', () => {
  const x = fieldCtx({ 'tally.questions.v1.p.m': run('mice'), 'tally.questions.v1.p.n': run('neutral'), 'tally.questions.v1.p.g': run('neutral', { packAsked: 'ghost' }), 'tally.questions.v1.p.z': run(null), 'tally.questions.v1.p.bad': '{' });
  assert.equal(x.F.used(), null, 'no open sheet');
  assert.equal(x.F.used('z'), null); assert.equal(x.F.used('none'), null); assert.equal(x.F.used('bad'), null);
  const m = x.F.used('m');
  assert.deepEqual([m.format, m.pack, m.version, m.asked, m.words.subject, m.words.subjects, m.added.length], [1, 'mice', disk().mice.version, null, 'mouse', 'mice', disk().mice.added ? disk().mice.added.length : 0]);
  m.words.subject = 'changed'; assert.equal(x.F.used('m').words.subject, 'mouse', 'a copy: the caller cannot change the pack');
  assert.deepEqual([x.F.used('n').pack, x.F.used('n').asked], ['neutral', null]);
  assert.deepEqual([x.F.used('g').pack, x.F.used('g').asked], ['neutral', 'ghost'], 'the pack the sheet named is kept when the neutral words stood in');
  at(x, 'm'); assert.equal(x.F.used().pack, 'mice', 'no argument: the open sheet');
});
