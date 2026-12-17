// Job chooser-b, steps 4 and 5 (1 Dec 2026; API-BRIEF.md): the rules of field.js that the Labels bar's chip and the question rules rest on, and the
// question data of D2 (screen n_kind, its kinds) in tools/session-tester. Without a page. Run from tally/: node --test tests/field-rules.test.mjs
//   chip      the sheet's own pack name first, then the project's other ticks, each once, two names then "+2"; the neutral pack is no field
//   apply     the first study goes to a NEW sheet only
//   setSheet  changes an open sheet only when its pack is no longer among the ticks; never writes null; drops the ticks the sheet's own question kept
//   living    species and strain are not offered by default: a living study, or the answer Animals, Cells or tissue, Plants
//   data      n_kind after g_data, asked only with no word list, Something else last; the kinds are valid and say Animals asks the end-point questions
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..'), web = path.join(tally, 'source', 'web'), tester = path.join(tally, 'tools', 'session-tester');
const DIR = path.join(tester, 'packs');
const disk = () => Object.fromEntries(fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort().map(f => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))]));
const TREE = JSON.parse(fs.readFileSync(path.join(tally, '..', 'shared', 'field-chooser', 'field-tree.json'), 'utf8'));
const QUESTIONS = JSON.parse(fs.readFileSync(path.join(tester, 'questions.json'), 'utf8'));
const plain = v => JSON.parse(JSON.stringify(v));
const run = (pack, extra) => JSON.stringify(Object.assign({ visits: [], pack, at: 1 }, extra || {}));

/* field.js as the page loads it: the packs, the tree, the questions' kinds, one open project "p1" and a storage kept in a Map that counts what is written */
function ctxOf(stored, o = {}) {
  const mem = new Map(Object.entries(stored || {})), writes = [];
  const c = vm.createContext({ console, localStorage: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { writes.push(k); mem.set(k, String(v)); } } });
  c.globalThis = c; c.UI = { el: () => ({}) };
  c.TRIAL_PACKS = o.packs || disk(); c.OSCAIL_FIELD_TREE = TREE; c.TRIAL_QUESTIONS = { kinds: QUESTIONS.kinds };
  c.TallyProjects = { currentId: () => 'p1', project: () => ({ id: 'p1' }) };
  for (const f of ['i18n.js', 'field.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), c, { filename: f });
  if (!o.packs) c.TallyField.guard();   // as qflow.js does: the neutral pack stands among the packs
  return { F: c.TallyField, mem, writes, c };
}
const KEY = 'tally.questions.v1.p.', recorded = (x, id) => JSON.parse(x.mem.get(KEY + id));
const name = id => TREE.domains.flatMap(d => [d, ...d.panels.flatMap(p => [p, ...p.studies])]).find(n => n.id === id).name;

test('step 4: the chip names the sheet\'s own pack first, then the other ticks, each once; two names, then "+2"', () => {
  const P = disk();
  const x = ctxOf({ [KEY + 'p1']: run('mice') });
  x.F.setFields(['education', 'LS5', 'mice', 'SH4']);
  const n = plain(x.F.names());
  assert.equal(n[0], P.mice.name, 'the project\'s own pack first, though the user\'s first tick is another');
  assert.deepEqual(n, [P.mice.name, name('education'), name('LS5'), name('SH4')], 'the other ticks in the order ticked; Mice, ticked as a study, is not named twice');
  assert.equal(x.F.label(), P.mice.name + ' · ' + name('education') + ' +2', 'two names then +2');
  x.F.setFields(['mice', 'education']); assert.equal(x.F.label(), P.mice.name + ' · ' + name('education'), 'two names: no +');
  x.F.setFields(['mice']); assert.equal(x.F.label(), P.mice.name, 'one name');
});

test('step 4: the project\'s own ticks (made on its own field question) replace the user\'s in the chip; the neutral pack is no field; nothing ticked, nothing named', () => {
  const x = ctxOf({ [KEY + 'p1']: run('plants', { fields: ['LS1', 'plants', 'nonsense'] }) });
  x.F.setFields(['education']);
  assert.deepEqual(plain(x.F.names()), [disk().plants.name, name('LS1')], 'its own ticks, an unknown id dropped, Plants once');
  const y = ctxOf({ [KEY + 'p1']: run('neutral') }); y.F.setFields(['LS1', 'LS2']);
  assert.deepEqual(plain(y.F.names()), [name('LS1'), name('LS2')], 'plain words are named nowhere');
  const z = ctxOf({}); assert.equal(z.F.label(), ''); assert.deepEqual(plain(z.F.names()), []);
});

test('step 5: apply() gives the first study to a NEW sheet only: a sheet that has a run, even with no pack, is never changed', () => {
  const x = ctxOf({ [KEY + 'old']: run(null, { answers: { g_data: { id: 'plan' } } }), [KEY + 'mine']: run('plants') });
  x.F.setFields(['education', 'mice']);
  const before = x.mem.get(KEY + 'old');
  assert.equal(x.F.apply('old'), false); assert.equal(x.F.apply('mine'), false); assert.equal(x.mem.get(KEY + 'old'), before, 'the run is as it was');
  assert.equal(JSON.parse(x.mem.get(KEY + 'mine')).pack, 'plants');
  assert.equal(x.F.apply('new'), true); assert.equal(recorded(x, 'new').pack, 'education', 'the first study');
  x.F.setFields(['LS5']); assert.equal(x.F.apply('new2'), false); assert.equal(x.mem.has(KEY + 'new2'), false, 'no study ticked: nothing written, the field question asks');
});

test('step 5: setSheet changes an open sheet only when its pack is no longer among the ticks; never writes null', () => {
  const x = ctxOf({ [KEY + 'p1']: run('mice', { answers: { g_data: { id: 'plan' } } }) });
  const w = () => x.writes.filter(k => k === KEY + 'p1').length;
  x.F.setFields(['psychology', 'mice']);
  assert.equal(x.F.setSheet('p1'), false); assert.equal(w(), 0, 'the pack is still ticked (second): nothing written');
  x.F.setFields(['mice', 'psychology']); assert.equal(x.F.setSheet('p1'), false, 'still ticked (first)');
  x.F.setFields(['psychology', 'flies']); assert.equal(x.F.setSheet('p1'), true); assert.equal(recorded(x, 'p1').pack, 'psychology', 'no longer ticked: the first study');
  assert.deepEqual(recorded(x, 'p1').answers, { g_data: { id: 'plan' } }, 'only the wording changes: the answers stay');
  x.F.setFields(['LS5', 'biochemistry']); assert.equal(x.F.setSheet('p1'), true); assert.equal(recorded(x, 'p1').pack, 'neutral', 'no tick has a word list: the plain words, never null');
  assert.equal(x.F.setSheet('p1'), false, 'the plain words stay'); assert.deepEqual(recorded(x, 'p1').answers, { g_data: { id: 'plan' } });
  x.F.setFields(['mice']); assert.equal(x.F.setSheet('p1'), true); assert.equal(recorded(x, 'p1').pack, 'mice', 'plain words are no field: the first study takes the sheet');
  for (const k of x.writes) if (k === KEY + 'p1') assert.notEqual(recorded(x, 'p1').pack, null);
});

test('step 5: setSheet never writes null for a sheet with no pack and no study ticked; it starts a run only for a study; the sheet\'s own ticks are dropped', () => {
  const x = ctxOf({ [KEY + 'none']: run(null) });
  x.F.setFields(['LS5']); assert.equal(x.F.setSheet('none'), false); assert.equal(recorded(x, 'none').pack, null, 'left to its own field question');
  assert.equal(x.F.setSheet('absent'), false); assert.equal(x.mem.has(KEY + 'absent'), false, 'no run is made out of nothing');
  x.F.setFields(['psychology']); assert.equal(x.F.setSheet('none'), true); assert.equal(recorded(x, 'none').pack, 'psychology');
  const y = ctxOf({ [KEY + 'p1']: run('mice', { fields: ['LS4', 'mice'] }) }); y.F.setFields(['mice', 'plants']);
  assert.deepEqual(plain(y.F.names()), [disk().mice.name, name('LS4')], 'before: its own ticks');
  y.F.setSheet('p1'); assert.equal('fields' in recorded(y, 'p1'), false, 'the user chose in the Labels bar: the ticks now are the user\'s');
  assert.deepEqual(plain(y.F.names()), [disk().mice.name, disk().plants.name]);
  assert.equal(y.F.setSheet(''), false); assert.equal(y.F.setSheet(null), false);
});

test('step 5: setSheet leaves a run record that cannot be read exactly as it is, with or without ticks, and asks the question flow nothing', () => {
  const x = ctxOf({ [KEY + 'bad']: '{', [KEY + 'bad2']: '{"visits":[' }), calls = [];
  x.c.TallyQuestions = { setPack: (...a) => { calls.push(a); return true; }, setFields: (...a) => { calls.push(a); return true; } };
  for (const ticks of [['mice'], ['LS5'], []]) { x.F.setFields(ticks); assert.equal(x.F.setSheet('bad'), false); assert.equal(x.F.setSheet('bad2'), false); }
  assert.equal(x.mem.get(KEY + 'bad'), '{'); assert.equal(x.mem.get(KEY + 'bad2'), '{"visits":['); assert.deepEqual(calls, []); assert.equal(x.writes.filter(k => k.startsWith(KEY)).length, 0);
});

test('step 5: with a Questions object, setSheet asks it (the run it holds) for the pack and for the ticks; null is never given as a pack', () => {
  const x = ctxOf({ [KEY + 'p1']: run('mice') }), calls = [];
  x.c.TallyQuestions = { setPack: (id, p) => { calls.push(['pack', id, p]); return true; }, setFields: (id, f) => { calls.push(['fields', id, f]); return true; } };
  x.F.setFields(['psychology']); assert.equal(x.F.setSheet('p1'), true);
  x.F.setFields(['LS5']); x.F.setSheet('p1');
  x.F.setFields(['mice']); x.F.setSheet('p1');
  assert.deepEqual(calls.filter(c => c[0] === 'pack'), [['pack', 'p1', 'psychology'], ['pack', 'p1', 'neutral']], 'the first study; then the plain words (the stub keeps the run as mice, which is still ticked at the end: no third call)');
  assert.ok(calls.every(c => c[0] !== 'pack' || c[2] !== null)); assert.ok(calls.filter(c => c[0] === 'fields').every(c => c[2] === null), 'the sheet\'s own ticks are dropped');
});

test('step 5: species and strain are not offered by default; a living study, or the answer Animals, Cells or tissue, Plants, offers them', () => {
  const living = (pack, ticks, answer) => { const x = ctxOf(pack === undefined ? {} : { [KEY + 'p1']: run(pack, answer ? { answers: { n_kind: { id: answer } } } : {}) }); if (ticks) x.F.setFields(ticks); return x.F.living(); };
  assert.equal(living(undefined, null), false, 'nothing chosen: not offered');
  assert.equal(living(undefined, ['LS5']), false, 'a panel is no living study'); assert.equal(living(undefined, ['LS']), false, 'nor a domain');
  assert.equal(living(undefined, ['mice']), true); assert.equal(living(undefined, ['silk-materials']), false);
  assert.equal(living(undefined, ['education', 'mice']), false, 'the first study decides');
  for (const p of ['mice', 'flies', 'silkworms', 'plants', 'cells']) assert.equal(living(p, ['education']), true, p);
  for (const p of ['education', 'psychology', 'sports', 'silk-materials']) assert.equal(living(p, ['mice']), false, p);
  for (const [a, want] of Object.entries({ animals: true, cells: true, plants: true, people: false, things: false, else: false })) assert.equal(living('neutral', ['LS5'], a), want, 'n_kind ' + a);
  assert.equal(living('neutral', ['LS5']), false, 'plain words and no answer yet'); assert.equal(living('neutral', ['mice'], 'nonsense'), false, 'an answer that is not a kind');
  assert.equal(living('neutral', ['mice'], 'constructor'), false, 'no name from Object is a kind');
});

test('data: n_kind is one choice screen straight after g_data, asked only when no ticked field has a word list; Something else last; no ERC code, no red words', () => {
  const ids = QUESTIONS.screens.map(s => s.id), i = ids.indexOf('n_kind');
  assert.equal(ids.filter(x => x === 'n_kind').length, 1); assert.equal(i, ids.indexOf('g_data') + 1, 'after g_data');
  const q = QUESTIONS.screens[i];
  assert.equal(q.type, 'choice', 'one answer only: the main subject (Daniel, 1 Dec)'); assert.equal(q.section, 'g_data' && QUESTIONS.screens[i - 1].section);
  assert.deepEqual(plain(q.when), [{ c: 'no_word_list' }]);
  assert.equal(q.text, 'What are you studying?'); assert.equal(q.text_done, 'What did you study?');
  const labels = q.options.map(o => o.label);
  assert.deepEqual(labels, ['Animals', 'Cells or tissue', 'People', 'Plants', 'Things or materials', 'Something else'], 'alphabetical, Something else last');
  assert.deepEqual(q.options.map(o => o.id), Object.keys(QUESTIONS.kinds), 'every answer has its kind, in the same order');
  assert.equal(JSON.stringify(q).match(/\b(LS|PE|SH)\d+\b/), null); assert.equal(q.after, undefined, 'merged: the "after" note of D2-QUESTIONS.json is gone');
});

test('data: the kinds copy the nearest word list\'s switches; only Animals asks the end-point questions, only People the consent ones; species for animals, cells and plants only', () => {
  const P = disk(), K = QUESTIONS.kinds, F = Object.keys(P.mice.features);
  for (const [id, k] of Object.entries(K)) {
    for (const f of ['sexes', 'housing', 'social', 'origin', 'age', 'reuse', 'crossover', 'endpoint', 'consent', 'length']) assert.ok(f in k.features, id + ' says ' + f);
    assert.ok(['always', 'choice', 'none'].includes(k.features.housing), id);
    for (const [f, v] of Object.entries(k.features)) if (f !== 'housing') assert.equal(typeof v, 'boolean', id + '.' + f);
    assert.equal(typeof k.species, 'boolean', id);
  }
  assert.deepEqual(Object.keys(K).filter(k => K[k].features.endpoint), ['animals'], 'Daniel, 1 Dec: Animals answered, ask the end-point and welfare questions');
  assert.deepEqual(Object.keys(K).filter(k => K[k].features.consent), ['people']);
  assert.deepEqual(Object.keys(K).filter(k => K[k].species), ['animals', 'cells', 'plants'], 'species and strain rows');
  assert.ok(F.includes('endpoint'));
  for (const k of ['things', 'else']) assert.deepEqual(K[k].features, Object.assign({}, K[k].features, { sexes: false, social: false, origin: false, age: false, endpoint: false, consent: false }), 'plain: the neutral pack\'s switches');
  const neutral = ctxOf().F.neutral().features;
  for (const k of ['things', 'else']) for (const f of Object.keys(neutral)) assert.equal(K[k].features[f], neutral[f], k + '.' + f + ' is the neutral pack\'s');
});

/* the session file's own check accepts the built-in file and refuses a damaged kinds block (a file someone else may have written) */
function checker() {
  const w = { TRIAL_QUESTIONS: {}, TRIAL_PACKS: {} };
  vm.runInNewContext(fs.readFileSync(path.join(tester, 'session.js'), 'utf8'), { window: w, localStorage: { getItem: () => null } });
  return text => w.TrialSession.check(text);
}
test('data: the session check accepts the built-in questions with their kinds, and refuses a damaged kinds block', () => {
  const check = checker(), text = fs.readFileSync(path.join(tester, 'questions.json'), 'utf8');
  assert.equal(check(text).ok, true, JSON.stringify(check(text).problems));
  const bad = fn => { const q = plain(QUESTIONS); fn(q.kinds); return check(JSON.stringify(q)); };
  for (const [what, fn] of Object.entries({
    'features that are not switches': k => { k.animals.features.sexes = 'yes'; },
    'a bad housing': k => { k.animals.features.housing = 'sometimes'; },
    'no features': k => { delete k.cells.features; },
    'species that is not true or false': k => { k.people.species = 'no'; },
    'a name from Object': k => { k.constructor = { features: {} }; },
    'a kind that is a list': k => { k.things = []; },
  })) { const r = bad(fn); assert.equal(r.ok, false, what); assert.match(r.problems.join(' '), /kind|features|species|not allowed/i, what); }
  const text2 = JSON.stringify(QUESTIONS).replace('"kinds":{', '"kinds":{"__proto__":{"features":{}},'); assert.ok(text2.includes('"__proto__"'));
  assert.equal(check(text2).ok, false, '__proto__ is no kind');
});
