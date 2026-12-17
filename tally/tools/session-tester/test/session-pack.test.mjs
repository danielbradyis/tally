// Session-file packs, the size cap and the saved run (audit U, 12 November 2026, findings 3, 8 and 9).
// Run from tally/: node --test tools/session-tester/test/session-pack.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
const root = resolve(import.meta.dirname, '..');
const read = f => readFileSync(resolve(root, f), 'utf8');
const base = JSON.parse(read('examples/three-screens.json'));
const STORE = 'tally.tester.session.v1';
const plain = v => JSON.parse(JSON.stringify(v)); // objects made inside the sandbox have its prototypes

// session.js as the page runs it, with a fake localStorage; returns TrialSession and the store.
function boot(store = {}) {
  const win = { TRIAL_QUESTIONS: JSON.parse(read('questions.json')), TRIAL_PACKS: { builtin: { id: 'builtin' } } };
  const ls = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  vm.runInNewContext(read('session.js'), { window: win, localStorage: ls });
  return { S: win.TrialSession, store, win };
}
const { S } = boot();
const pack = extra => ({ id: 'x', name: 'X', words: { holders: 'cages' }, features: { sexes: true, housing: 'choice' }, ...extra });
const file = (...packs) => JSON.stringify({ ...base, packs });

test('every built-in pack and both example files pass the full pack check', () => {
  for (const f of readdirSync(resolve(root, 'packs'))) {
    const r = S.check(file(JSON.parse(read('packs/' + f))));
    assert.ok(r.ok, f + ': ' + r.problems.join(' | '));
  }
  for (const f of ['full-session.json', 'three-screens.json']) { const r = S.check(read('examples/' + f)); assert.ok(r.ok, f + ': ' + r.problems.join(' | ')); }
});

const HOSTILE = {
  'measures is a number': { measures: 5 },
  'a measure with an unknown kind': { measures: [{ id: 'm', label: 'Weight', kind: 'evil' }] },
  'a measure label of 10000 characters': { measures: [{ id: 'm', label: 'a'.repeat(10000), kind: 'number' }] },
  'a measure with an extra field': { measures: [{ id: 'm', label: 'Weight', kind: 'number', onclick: 'x' }] },
  'a measure that is a string': { measures: ['weight'] },
  'given_forms is an object': { given_forms: { a: 1 } },
  'a form whose usual list is text': { given_forms: [{ id: 'g', label: 'Pill', usual: 'Nothing' }] },
  'a form with a non-boolean flag': { given_forms: [{ id: 'g', label: 'Pill', made: 'yes' }] },
  'an option label with a line break': { line_options: [{ id: 'a', label: 'One\nVerdict: pass' }] },
  'an options list of 51': { records_options: Array.from({ length: 51 }, (_, i) => ({ id: 'o' + i, label: 'L' })) },
  'an options list that is text': { source_options: 'abc' },
  'units that are numbers': { age_units: [1, 2] },
  'an empty unit list': { length_units: [] },
  'large_n as text': { large_n: '200' },
  'large_n negative': { large_n: -1 },
  'large_n far too big': { large_n: 1e12 },
  'default_per_holder zero': { default_per_holder: 0 },
  'default_per_origin fractional': { default_per_origin: 2.5 },
  'max_one_origin NaN-like object': { max_one_origin: {} },
  'overrides as a list': { overrides: [1, 2] },
  'an override that is text': { overrides: { s_place: 'hi' } },
  'an override with options as a list': { overrides: { s_place: { options: ['a'] } } },
  'an override text of 5000 characters': { overrides: { s_place: { text: 'a'.repeat(5000) } } },
  'an override option label with a line break': { overrides: { s_place: { options: { own: 'x\ny' } } } },
  'an override with an extra field': { overrides: { s_place: { text: 'x', html: '<b>' } } },
  'an override for a bad screen id': { overrides: { 'a b': { text: 'x' } } },
  'a feature that is a number': { features: { sexes: 1 } },
  'housing with an unknown value': { features: { housing: 'cave' } },
  'social_why as a list': { social_why: ['a'] },
  'a note of 3000 characters': { default_per_origin_note: 'a'.repeat(3000) },
  'an unknown pack field': { script: 'alert(1)' },
  'a word with a bad name': { words: { 'a b': 'x' } },
  'a word that is a list': { words: { holders: ['x'] } },
  'field as a number': { field: 3 },
};
for (const [what, extra] of Object.entries(HOSTILE)) {
  test('a hostile pack is refused with a plain message: ' + what, () => {
    const r = S.check(file(pack(extra)));
    assert.equal(r.ok, false);
    assert.match(r.problems[0], /^(In pack "x"|Pack 1 needs)/);
    assert.ok(r.problems[0].length < 400 && !/\n/.test(r.problems[0]), 'message is not one short line: ' + r.problems[0].slice(0, 80));
  });
}
test('a file of more than 30 packs is refused', () => {
  const r = S.check(file(...Array.from({ length: 31 }, (_, i) => pack({ id: 'p' + i }))));
  assert.equal(r.ok, false);
});

test('a refused file is never stored, and the stored file is left as it was', () => {
  const { S: S2, store } = boot();
  assert.ok(S2.open('good.json', file(pack({}))).ok);
  const kept = store[STORE];
  for (const extra of Object.values(HOSTILE)) {
    const r = S2.open('evil.json', file(pack(extra)));
    assert.equal(r.ok, false);
    assert.equal(store[STORE], kept);
  }
});

test('a hostile pack already stored (from an older tester) is refused at start and the built-in questions are used', () => {
  const store = { [STORE]: JSON.stringify({ name: 'old.json', text: file(pack({ measures: 5 })) }) };
  const { S: S2, win } = boot(store);
  assert.equal(S2.custom, false);
  assert.match(S2.storedProblem, /measures.*built-in questions are used instead/);
  assert.deepEqual(Object.keys(win.TRIAL_PACKS), ['builtin']);
});

test('a stored pack without measures or forms gets empty lists, so the engine never reads an absent field', () => {
  const store = { [STORE]: JSON.stringify({ name: 'small.json', text: file(pack({})) }) };
  const { S: S2, win } = boot(store);
  assert.equal(S2.custom, true);
  assert.deepEqual(plain(win.TRIAL_PACKS.x.measures), []);
  assert.deepEqual(plain(win.TRIAL_PACKS.x.given_forms), []);
});

test('the 2 MB cap counts bytes, as the file size check in engine.js does', () => {
  assert.equal(S.maxBytes, 2 * 1024 * 1024);
  assert.match(read('engine.js'), /file\.size > SES\.maxBytes/);
  // 1.1 million two-byte characters: under the cap in characters, over it in bytes.
  const wide = JSON.stringify({ ...base, about: 'é'.repeat(1100000) });
  assert.ok(wide.length < S.maxBytes);
  assert.match(S.check(wide).problems[0], /too large/);
  // The same length in one-byte characters is under the cap and only fails for other reasons (none here).
  assert.ok(S.check(JSON.stringify({ ...base, about: 'e'.repeat(1100000) })).ok);
  // Four-byte characters (emoji) count as four bytes.
  assert.match(S.check(JSON.stringify({ ...base, about: '😀'.repeat(530000) })).problems[0], /too large/);
});

test('the saved run is type-checked field by field', () => {
  const fresh = () => ({ pack: null, at: 0, answers: {}, notes: {}, history: [], rec: {}, stopped: false, general: '', participant: '', visits: [], visitN: {}, cur: null, sus: {} });
  assert.deepEqual(plain(S.cleanState(null, fresh())), fresh());
  assert.deepEqual(plain(S.cleanState({ answers: {} }, fresh())), fresh(), 'no visits list: start fresh');
  const bad = { pack: { x: 1 }, at: 'three', answers: 'x', notes: [1], history: [1, 'a', -2, 2.5, 3], rec: 5, stopped: 'yes', general: 7, participant: ['p'], visits: [{ a: 1 }, 'x', null], visitN: [], cur: { screen: 's', start: 'x' }, sus: null, returnTo: 'a', advice: 3, moreUnits: 'y', susAt: 'z' };
  const c = S.cleanState(bad, fresh());
  assert.deepEqual(plain(c), { ...fresh(), history: [1, 3], visits: [{ a: 1 }] });
  const good = { pack: 'builtin', at: 4, answers: { o_form: { id: 'a' } }, notes: { s1: 'hi' }, history: [0, 1], rec: { s1: true }, stopped: true, general: 'g', participant: 'P1', visits: [{ screen: 's1' }], visitN: { s1: 1 }, cur: { screen: 's1', start: 1, last: 2, active: 1, idle: 0, vals: [], rageOn: [], unclear: [], confusing: [] }, sus: { 1: 3 }, returnTo: null, advice: 'x', moreUnits: true, susAt: 5 };
  assert.deepEqual(plain(S.cleanState(good, fresh())), good);
  assert.match(read('engine.js'), /return SES\.cleanState\(o, fresh\(null\)\)/);
});

// Code review round 1 (12 November 2026): a screen can name a pack list, and a saved run can name a pack, by text.
test('a screen that names a pack field which is not a list is refused', () => {
  const scr = extra => { const f = JSON.parse(JSON.stringify(base)); Object.assign(f.screens.find(q => q.type === 'choice' || q.type === 'multi') || f.screens[0], extra); return JSON.stringify({ ...f, packs: [pack({})] }); };
  for (const name of ['words', 'name', 'toString', 'features', 'large_n', 'constructor_x']) assert.equal(S.check(scr({ type: 'choice', options: name })).ok, false, 'options: ' + name);
  for (const name of ['line_options', 'usual_for_form', 'chosen_measures', 'aim_options', 'measures', 'given_forms']) assert.ok(S.check(scr({ type: 'choice', options: name })).ok, 'options: ' + name + ' ' + S.check(scr({ type: 'choice', options: name })).problems.join(' '));
  assert.equal(S.check(scr({ type: 'number', units: 'words' })).ok, false);
  assert.equal(S.check(scr({ type: 'number', units: ['cm'] })).ok, false);
  assert.ok(S.check(scr({ type: 'number', units: 'length_units' })).ok);
  assert.equal(S.check(scr({ type: 'number', units_more: 'cm' })).ok, false);
  assert.equal(S.check(scr({ type: 'number', units_more: ['cm\nx'] })).ok, false);
  const field = f => scr({ type: 'form', fields: [{ id: 'a', kind: 'pills', label: 'A', ...f }] });
  assert.equal(S.check(field({ options: 'words' })).ok, false);
  assert.equal(S.check(field({ options: 'toString' })).ok, false);
  assert.equal(S.check(field({ kind: 'number', units: 'name' })).ok, false);
  assert.ok(S.check(field({ options: 'related_options' })).ok);
  // The engine reads such a name only as an own list of the pack.
  const eng = read('engine.js');
  assert.match(eng, /const plist = name => \(hasKey\(P\(\), name\) && Array\.isArray\(P\(\)\[name\]\)/);
  assert.doesNotMatch(eng, /P\(\)\[(q|x)\.(options|units)\]/);
});
test('a saved run naming an inherited or unknown pack, or with answers of the wrong shape, is cleaned', () => {
  const fresh = () => ({ pack: null, at: 0, answers: {}, notes: {}, history: [], rec: {}, stopped: false, general: '', participant: '', visits: [], visitN: {}, cur: null, sus: {} });
  for (const p of ['toString', 'valueOf', 'hasOwnProperty', 'mice']) assert.equal(S.cleanState({ visits: [], pack: p }, fresh()).pack, null, p);
  const c = plain(S.cleanState({ visits: [], answers: { a: { ids: 'abc' }, b: { ids: [1] }, c: { id: {} }, d: { text: [] }, e: { ids: ['x'], text: 't' }, f: 'yes', g: 3 }, notes: { a: 'ok', b: 5 } }, fresh()));
  assert.deepEqual(c.answers, { e: { ids: ['x'], text: 't' }, f: 'yes', g: 3 });
  assert.deepEqual(c.notes, { a: 'ok' });
  assert.match(read('engine.js'), /if \(st\.pack && !hasKey\(PACKS, st\.pack\)\) st\.pack = null;/);
  assert.match(read('engine.js'), /if \(want && hasKey\(PACKS, want\)\) st\.pack = want;/);
});
test('a pack form without a usual list falls back to the default list in the engine (review round 2)', () => {
  assert.ok(S.check(file(pack({ given_forms: [{ id: 'g', label: 'Pill' }] }))).ok);
  assert.match(read('engine.js'), /list = \(f && Array\.isArray\(f\.usual\) \? f\.usual : \[/);
});
