// Job field-packs-g (28 Nov 2026; docs/jobs/hard-to-change/BEFORE-BUILD.md item 6): the field packs and the code
// that maps a field of research to them (source/web/field.js), without a page.
// Step 0 (test what exists first): the packs as they are, and what the field window maps to them.
// Then: the versioned pack format and its checker, the neutral pack, the fall back, added species, the words used.
// Run from tally/: node --test tests/field-packs.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { schema, FILE as SCHEMA_FILE } from './field-pack-schema.mjs';
import { checkAll } from '../tools/lessons-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const web = path.join(tally, 'source', 'web'), DIR = path.join(tally, 'tools', 'session-tester', 'packs');
const BEFORE = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'field-packs-before.json'), 'utf8')).packs;
const EXTRA_PINNED = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'field-packs-extra-pinned.json'), 'utf8')).packs;
const EXTRA_THREE = ['chemistry', 'medicine', 'physics'];
/* the nine packs the build packs from disk */
const disk = () => Object.fromEntries(fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort().map(f => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))]));
const plain = v => JSON.parse(JSON.stringify(v));
const FIELD_TREE = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'shared', 'field-chooser', 'field-tree.json'), 'utf8'));   // the field tree the page loads before field.js (window.OSCAIL_FIELD_TREE)
const NINE = ['cells', 'education', 'flies', 'mice', 'plants', 'psychology', 'silk-materials', 'silkworms', 'sports'];
/* the twelve packs on disk since 3 Dec 2026 (chemistry, physics, medicine brought in) */
const TWELVE = ['cells', 'chemistry', 'education', 'flies', 'medicine', 'mice', 'physics', 'plants', 'psychology', 'silk-materials', 'silkworms', 'sports'];
/* the keys the versioned format adds to a pack; everything else in a pack is as it was */
const ADDED_KEYS = ['format', 'version'];
const without = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

/* field.js as the page loads it, with the packs given (default: the packs on disk) */
function fieldCtx(stored, ...given) {
  const mem = new Map(Object.entries(stored || {}));
  const c = vm.createContext({ console, localStorage: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } });
  c.globalThis = c; c.UI = { el: () => ({}) };
  c.OSCAIL_FIELD_TREE = FIELD_TREE;
  c.TRIAL_PACKS = given.length ? given[0] : disk();   /* default: the nine packs on disk, as the build gives them */
  for (const f of ['i18n.js', 'field.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), c, { filename: f });
  return { F: c.TallyField, mem, c };
}

/* ---------- step 0: what exists ---------- */

test('step 0: the nine packs are on disk, each filed under its own id', () => {
  const d = disk();
  for (const id of NINE) { assert.ok(d[id], id); assert.equal(d[id].id, id); }
});

test('every word shown before is shown after: each of the nine packs holds exactly what it held on main (f3dd87229), word for word', () => {
  const d = disk();
  for (const id of NINE) assert.deepEqual(without(d[id], ADDED_KEYS), BEFORE[id], id);
  /* and nothing the format adds was in a pack before, so nothing is hidden by leaving those keys out */
  for (const id of NINE) for (const k of ADDED_KEYS) assert.equal(Object.prototype.hasOwnProperty.call(BEFORE[id], k), false, id + ' ' + k);
});

test('chemistry, medicine, and physics are pinned equally alongside the other nine packs', () => {
  const d = disk();
  for (const id of EXTRA_THREE) {
    assert.ok(d[id], id);
    assert.deepEqual(d[id], EXTRA_PINNED[id], id + ' matches pinned snapshot');
  }
});

test('step 0: what every one of the nine packs has, which the question engine reads without asking first', () => {
  const all = (get) => NINE.map(id => Object.keys(get(BEFORE[id]))).reduce((a, b) => a.filter(k => b.includes(k)));
  assert.deepEqual(all(p => p).sort(), ['default_per_holder', 'features', 'field', 'given_forms', 'id', 'large_n', 'measures', 'name', 'words']);
  assert.deepEqual(all(p => p.words).sort(), ['holder', 'holders', 'pick_bias', 'place', 'places', 'sample_eg', 'subject', 'subjects']);
  assert.deepEqual(all(p => p.features).sort(), ['age', 'consent', 'crossover', 'endpoint', 'housing', 'length', 'origin', 'reuse', 'sexes', 'social']);
});

test('step 0: 18 fields can be chosen; 5 map to packs and 13 to none; two packs (silk materials, sports) belong to no field', () => {
  const { F } = fieldCtx();
  const choices = F.GROUPS.flatMap(g => (g.subs.length ? g.subs.map(s => [g.id + '.' + s[0], s[2]]) : [[g.id, []]]));
  assert.equal(choices.length, 18);
  assert.deepEqual(plain(choices.filter(c => c[1].length)), [['life.animals', ['mice', 'flies', 'silkworms']], ['life.plants', ['plants']], ['life.cells', ['cells']], ['social.psychology', ['psychology']], ['social.education', ['education']]]);
  assert.equal(choices.filter(c => !c[1].length).length, 13);
  const mapped = new Set(choices.flatMap(c => c[1]));
  for (const id of mapped) assert.ok(NINE.includes(id), id + ' is a pack on disk');
  assert.deepEqual(NINE.filter(id => !mapped.has(id)), ['silk-materials', 'sports']);
});

test('step 0: with the real packs, a field of one pack starts a new sheet with it; the bar names the sheet\'s pack', () => {
  const x = fieldCtx(); x.F.choose('life.cells');
  assert.deepEqual(plain(x.F.packs()), ['cells']);
  assert.equal(x.F.apply('p1'), true);
  assert.deepEqual(JSON.parse(x.mem.get('tally.questions.v1.p.p1')), { visits: [], pack: 'cells', at: 1 });
  x.c.TallyProjects = { currentId: () => 'p1', project: () => ({}) };
  assert.equal(x.F.label(), 'Cells in culture'); assert.equal(x.F.living(), true);
});

/* ---------- the versioned format ---------- */

const F0 = fieldCtx().F, NEUTRAL = () => plain(F0.neutral());
const mice = () => plain(disk().mice);
const bad = (change, why) => { const p = mice(); change(p); const r = F0.checkPack(p); assert.equal(r.ok, false, why); assert.ok(r.errors.length > 0, why); return r; };

test('format: every pack, the twelve on disk and the neutral one, is a sound pack of format 1, version 1, with nothing the format does not know', () => {
  const d = Object.assign(disk(), { neutral: NEUTRAL() });
  assert.deepEqual(Object.keys(d), TWELVE.concat('neutral'));
  for (const [id, p] of Object.entries(d)) {
    assert.deepEqual(plain(F0.checkPack(p)), { ok: true, errors: [], warnings: [] }, id);
    assert.deepEqual([p.format, p.version, p.id], [1, 1, id]);
  }
  assert.equal(F0.PACK_FORMAT, 1);
});

test('format: the JSON Schema file says what the checker checks (written from the same table)', () => {
  assert.deepEqual(JSON.parse(fs.readFileSync(SCHEMA_FILE, 'utf8')), plain(schema(F0)));
  const S = JSON.parse(fs.readFileSync(SCHEMA_FILE, 'utf8'));
  assert.deepEqual(S.required, ['format', 'version', 'id', 'name', 'field', 'words', 'features', 'measures', 'given_forms', 'default_per_holder', 'large_n']);
  assert.deepEqual(S.properties.words.required, ['subject', 'subjects', 'holder', 'holders', 'place', 'places', 'sample_eg', 'pick_bias']);
  /* the required parts are the ones every pack had before (step 0), plus format and version */
  assert.deepEqual(S.properties.features.required.slice().sort(), ['age', 'consent', 'crossover', 'endpoint', 'housing', 'length', 'origin', 'reuse', 'sexes', 'social']);
});

test('format: a pack with any required part missing is refused, and the reason names the part', () => {
  const S = F0.PACK_SPEC;
  for (const k of Object.keys(S.need)) assert.ok(bad(p => { delete p[k]; }, k).errors.some(e => e.startsWith('pack.' + k + ':')), k);
  for (const k of S.words.need) assert.ok(bad(p => { delete p.words[k]; }, k).errors.includes('pack.words.' + k + ': is missing'), k);
  for (const k of S.features.need) assert.ok(bad(p => { delete p.features[k]; }, k).errors.includes('pack.features.' + k + ': is missing'), k);
  bad(p => { p.measures = []; }, 'no measures'); bad(p => { p.given_forms = []; }, 'no forms');
  bad(p => { delete p.measures[0].label; }, 'a measure with no label'); bad(p => { delete p.given_forms[0].usual; }, 'a form with no usual list');
});

test('format: version and format are whole numbers from 1; a format newer than this Tally is refused', () => {
  for (const v of [0, -1, 1.5, '1', null, true, [1]]) { bad(p => { p.version = v; }, 'version ' + v); bad(p => { p.format = v; }, 'format ' + v); }
  assert.match(bad(p => { p.format = 2; }, 'format 2').errors[0], /newer than this Tally reads/);
  const p = mice(); p.version = 7; assert.equal(F0.checkPack(p).ok, true);
});

test('format: only text, numbers, true and false get through: every value of the wrong kind is refused, wherever it is', () => {
  /* every leaf of the mice pack, replaced in turn by a value of another kind */
  const leaves = []; const walk = (v, at) => { if (v && typeof v === 'object') for (const k of Object.keys(v)) walk(v[k], at.concat(k)); else leaves.push(at); }; walk(mice(), []);
  assert.ok(leaves.length > 150);
  for (const at of leaves) for (const wrong of [{ toString: 1 }, ['x'], null]) {
    const p = mice(); let o = p; for (const k of at.slice(0, -1)) o = o[k]; o[at[at.length - 1]] = wrong;
    assert.equal(F0.checkPack(p).ok, false, at.join('.') + ' = ' + JSON.stringify(wrong));
  }
  bad(p => { p.words.subject = ''; }, 'empty text'); bad(p => { p.words.subject = '   '; }, 'blank text');
  bad(p => { p.words.subject = 'x'.repeat(601); }, 'text too long'); bad(p => { p.words.subject = 'mouse\u0000'; }, 'control character');
  bad(p => { p.features.housing = 'sometimes'; }, 'housing'); bad(p => { p.measures[0].kind = 'weight'; }, 'kind');
  bad(p => { p.default_per_holder = 0; }, 'count'); bad(p => { p.large_n = 2.5; }, 'count');
  bad(p => { p.id = 'Mice'; }, 'id'); bad(p => { p.id = '../mice'; }, 'id'); bad(p => { p.id = 'constructor'; }, 'id');
  bad(p => { p.measures.push(plain(p.measures[0])); }, 'two measures with one id');
  bad(p => { p.source_options = Array.from({ length: 61 }, (_, i) => ({ id: 'o' + i, label: 'x' })); }, 'a list too long');
});

test('format: no name that could reach an object\'s prototype is taken, at any depth; the checker never throws', () => {
  for (const at of ['', 'words', 'features', 'overrides', 'measures.0', 'given_forms.0', 'overrides.o_x']) for (const k of ['__proto__', 'constructor', 'prototype']) {
    const p = mice(); p.overrides.o_x = { text: 'x' }; let o = p; for (const s of at ? at.split('.') : []) o = o[s];
    Object.defineProperty(o, k, { value: at === 'overrides' ? { text: 'x' } : 'x', enumerable: true, configurable: true, writable: true });
    assert.equal(F0.checkPack(p).ok, false, at + '.' + k);
  }
  assert.equal(F0.checkPack(JSON.parse('{"__proto__":{"id":"mice"}}')).ok, false);
  for (const v of [null, undefined, 7, 'mice', [], [mice()], () => 1, true]) { const r = F0.checkPack(v); assert.equal(r.ok, false); assert.ok(r.errors.length); }
  const loop = mice(); loop.words.self = loop; assert.equal(F0.checkPack(loop).ok, false);
  const trap = mice(); Object.defineProperty(trap, 'name', { enumerable: true, get() { throw new Error('no'); } }); assert.equal(F0.checkPack(trap).ok, false);
  assert.equal(({}).polluted, undefined);
});

test('format: a part the format does not know is a warning, not a refusal, so a later pack still opens', () => {
  const p = mice(); p.colour = 'grey'; p.words.nickname = 'mouse'; p.features.winged = false; p.measures[0].shade = 'x';
  const r = F0.checkPack(p);
  assert.equal(r.ok, true);
  assert.deepEqual(plain(r.warnings).sort(), ['pack.colour: not known to format 1', 'pack.features.winged: not known to format 1', 'pack.measures[0].shade: not known to format 1', 'pack.words.nickname: not known to format 1']);
});

/* ---------- the neutral pack ---------- */

test('neutral: the pack lives in field.js alone (the packs folder holds the twelve); a caller cannot change it', () => {
  assert.deepEqual(fs.readdirSync(DIR).sort(), TWELVE.map(id => id + '.json'));
  const a = F0.neutral(); a.words.subject = 'changed'; assert.equal(F0.neutral().words.subject, 'subject', 'a caller cannot change it');
});

test('neutral: plain words for any field (Daniel, 28 Nov 2026: "subject", "container", "place"); nothing of one field is asked', () => {
  const n = NEUTRAL();
  assert.deepEqual([n.words.subject, n.words.subjects, n.words.holder, n.words.holders, n.words.place, n.words.places], ['subject', 'subjects', 'container', 'containers', 'place', 'places']);
  /* no question that belongs to animals, people or one lab: sex, age, origin, welfare end point, consent, reuse */
  assert.deepEqual(without(n.features, ['housing', 'length']), { sexes: false, social: false, origin: false, age: false, reuse: false, crossover: true, endpoint: false, consent: false });   // crossover on since plan-novice L4f (10 Dec 2026): the neutral pack must reach every design
  for (const k of ['source_options', 'related_options', 'records_options', 'social_why', 'social_more', 'records_more', 'age_units']) assert.equal(k in n, false, k);   // line_options left this list in plan-novice L4h (10 Dec 2026): plain kinds, with a Not sure, are offered
  /* none of the other packs' own nouns ("sample" apart: the plain word for a thing taken to be measured) */
  const own = new Set(NINE.flatMap(id => [BEFORE[id].words.subject, BEFORE[id].words.subjects, BEFORE[id].words.holder, BEFORE[id].words.holders]));
  const text = JSON.stringify(n).toLowerCase();
  for (const w of own) if (w !== 'sample' && w !== 'samples') assert.equal(new RegExp('\\b' + w + '\\b').test(text), false, w);
  assert.doesNotMatch(JSON.stringify(n), /—/);
});

test('neutral: its question wording passes the lessons check the nine packs pass (tools/lessons-check.mjs), with past forms where it says "will"', () => {
  const Q = JSON.parse(fs.readFileSync(path.join(tally, 'tools', 'session-tester', 'questions.json'), 'utf8')), n = NEUTRAL();
  const base = checkAll(Q, disk()), withNeutral = checkAll(Q, Object.assign(disk(), { neutral: n }));
  assert.deepEqual(withNeutral.filter(h => /neutral/.test(JSON.stringify(h))), []); assert.equal(withNeutral.length, base.length);
  for (const [id, o] of Object.entries(n.overrides)) {
    const q = Q.screens.find(x => x.id === id); assert.ok(q, id + ' is a screen of the questions');
    if (q.text_done !== undefined && /\bwill\b/i.test(o.text || '')) assert.ok(o.text_done && !/\bwill\b/i.test(o.text_done), id);
    for (const oid of Object.keys(o.options || {})) assert.ok(q.options.some(x => x.id === oid), id + ' ' + oid + ' is an answer of that screen');
  }
});

/* ---------- a missing or broken pack falls back to neutral ---------- */

test('fall back: pack(id) gives the pack when it is sound, the neutral pack for anything else, and never fails', () => {
  const x = fieldCtx();
  assert.equal(x.F.pack('mice').words.subject, 'mouse');
  for (const id of ['hamsters', '', null, undefined, 7, {}, '__proto__', 'constructor', 'toString']) assert.equal(x.F.pack(id).id, 'neutral', String(id));
  const d = disk(); delete d.mice.words.subject; d.flies = 'flies'; d.cells.format = 2; d.plants.id = 'trees';
  const y = fieldCtx(null, d);
  for (const id of ['mice', 'flies', 'cells', 'plants']) assert.deepEqual(plain(y.F.pack(id)), plain(y.F.neutral()), id + ': broken, so the neutral pack inside field.js');
  assert.equal(y.F.pack('silkworms').words.subject, 'larva');
  for (const none of [undefined, null, 'packs', 7, []]) assert.equal(fieldCtx(null, none).F.pack('mice').id, 'neutral');
});

test('fall back: guard() takes out every pack that is broken or filed under another id, and puts the neutral pack in', () => {
  const d = disk(); delete d.mice.words; d.flies = null; d.plants.id = 'trees'; d.old = { id: 'old', name: 'Old' };
  const x = fieldCtx(null, d), g = x.F.guard();
  assert.deepEqual(Object.keys(x.c.TRIAL_PACKS), ['cells', 'chemistry', 'education', 'medicine', 'physics', 'psychology', 'silk-materials', 'silkworms', 'sports', 'neutral']);
  assert.deepEqual(Object.keys(g.dropped).sort(), ['flies', 'mice', 'old', 'plants']);
  assert.equal(g.neutral, 'built in'); assert.deepEqual(plain(x.c.TRIAL_PACKS.neutral), plain(x.F.neutral()));
  assert.deepEqual(plain(g.dropped.plants), ['pack.id: is not the id the pack is filed under']);
  const all = fieldCtx(); const g2 = all.F.guard();
  assert.deepEqual([Object.keys(g2.dropped), g2.neutral, Object.keys(all.c.TRIAL_PACKS)], [[], 'built in', TWELVE.concat('neutral')], 'sound packs are all kept, the neutral one after them');
  const shipped = Object.assign(disk(), { neutral: Object.assign(NEUTRAL(), { version: 2 }) }), own = fieldCtx(null, shipped);
  assert.deepEqual([own.F.guard().neutral, own.c.TRIAL_PACKS.neutral.version, own.F.pack('hamsters').version], ['pack', 2, 2], 'a build that packs a neutral pack of its own uses that one');
  for (const none of [undefined, null, 'x', []]) { const z = fieldCtx(null, none); z.F.guard(); assert.deepEqual(Object.keys(z.c.TRIAL_PACKS), ['neutral']); }
  const brokenNeutral = Object.assign(disk(), { neutral: Object.assign(NEUTRAL(), { words: {} }) }); const w = fieldCtx(null, brokenNeutral); assert.equal(w.F.guard().neutral, 'built in'); assert.equal(w.c.TRIAL_PACKS.neutral.words.subject, 'subject');
});

test('fall back: the neutral pack is no field: the bar names the field chosen, and species and strain follow the field', () => {
  const x = fieldCtx({ 'tally.questions.v1.p.p1': '{"visits":[],"pack":"neutral","at":1}' });
  x.c.TallyProjects = { currentId: () => 'p1', project: () => ({}) };
  /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (chooser-b, for the manager's yes) on Daniel's words: "Species and Strain are not offered by default: most fields do not use them, they are mostly biology" (raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) */
  assert.deepEqual([x.F.label(), x.F.living()], ['', false]);
  /* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old six-field pin is replaced, not removed. */
  x.F.choose('physical.chemistry'); assert.deepEqual([x.F.label(), x.F.living()], ['Physical and Analytical Chemical Sciences', false]);
  /* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old six-field pin is replaced, not removed. */
  x.F.choose('life.microbes'); assert.deepEqual([x.F.label(), x.F.living()], ['Immunity, Infection and Immunotherapy', false]);   /* a panel is no living study: Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (chooser-b, for the manager's yes) on Daniel's words: "Species and Strain are not offered by default: most fields do not use them, they are mostly biology" (raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) */
});

/* ---------- several species in one study: the main one and added ones with their own words ---------- */

test('added: a pack, or the user, may add other species or subjects with their own words; the format checks them', () => {
  const plasmodium = { id: 'plasmodium', name: 'Plasmodium', words: { subject: 'parasite', subjects: 'parasites', line: 'Species or strain', line_examples: 'P. berghei ANKA' } };
  const p = mice(); p.added = [plasmodium];
  assert.deepEqual(plain(F0.checkPack(p)), { ok: true, errors: [], warnings: [] });
  assert.equal(F0.checkAdded([plasmodium]).ok, true); assert.equal(F0.checkAdded([]).ok, true);
  const no = (list, why) => assert.equal(F0.checkAdded(list).ok, false, why);
  no([{ id: 'a', name: 'A', words: { subject: 'a' } }], 'the plural is needed');
  no([{ id: 'a', name: 'A', words: { subject: 'a', subjects: 'as', place: 'room' } }], 'only the words of the subject itself');
  no([{ id: 'a', name: 'A', words: { subject: 'a', subjects: { x: 1 } } }], 'text only');
  no([plasmodium, plasmodium], 'one id twice'); no([{ id: 'a', words: { subject: 'a', subjects: 'as' } }], 'a name is needed');
  no(Array.from({ length: 13 }, (_, i) => ({ id: 's' + i, name: 'S', words: { subject: 'a', subjects: 'as' } })), 'more than 12');
  no('plasmodium', 'a list is needed'); no(null, 'a list is needed');
  bad(q => { q.added = [{ id: 'a', name: 'A', words: { subject: 'a' } }]; }, 'checked inside a pack too');
});

test('added: the main subject keeps the pack\'s words; an added one has its own, the study\'s place words, and never the main subject\'s nouns', () => {
  const user = [{ id: 'plasmodium', name: 'Plasmodium', words: { subject: 'parasite', subjects: 'parasites' } }];
  const x = fieldCtx();
  assert.deepEqual(plain(x.F.wordsFor('mice')), disk().mice.words);
  const w = x.F.wordsFor('mice', 'plasmodium', user);
  assert.deepEqual([w.subject, w.subjects, w.holder, w.holders, w.place, w.people], ['parasite', 'parasites', 'container', 'containers', 'room', 'the people who care for them']);
  for (const k of ['line', 'line_examples', 'origin', 'origins']) assert.equal(k in w, false, k + ': the mouse strain and litter words are not the parasite\'s');
  /* the line words (plan-novice L6g, 10 Dec 2026): the neutral pack gives its plain ones, so no question shows an unfilled {line_q}; never the mouse's */
  for (const k of ['line_one', 'line_each', 'line_all', 'line_q']) { assert.equal(w[k], x.F.neutral().words[k], k + ': the neutral word'); assert.notEqual(w[k], disk().mice.words[k], k + ': not the mouse word'); }
  assert.equal(x.F.wordsFor('mice', 'plasmodium', user).subject, 'parasite'); assert.equal(x.F.wordsFor('mice').subject, 'mouse', 'the pack is never changed');
  assert.deepEqual(plain(x.F.wordsFor('mice', 'unknown', user)), disk().mice.words);
  assert.deepEqual(plain(x.F.wordsFor('mice', 'plasmodium', [{ id: 'plasmodium' }])), disk().mice.words, 'a broken list adds nothing');
  assert.equal(x.F.wordsFor('hamsters', 'plasmodium', user).place, 'place', 'with no such pack: the neutral words');
});

/* ---------- the words a project used ---------- */

test('used: the pack id, its version and the words a sheet\'s questions use; null before any pack is set', () => {
  const x = fieldCtx({ 'tally.questions.v1.p.p1': '{"visits":[],"pack":"mice","at":3}', 'tally.questions.v1.p.p2': '{"visits":[],"pack":null,"at":1}', 'tally.questions.v1.p.p3': '{',
    'tally.questions.v1.p.p4': '{"visits":[],"pack":"hamsters","at":1}', 'tally.questions.v1.p.p5': '{"visits":[],"pack":"neutral","packAsked":"hamsters","at":1}', 'tally.questions.v1.p.p6': '{"pack":{"a":1}}' });
  const u = x.F.used('p1');
  assert.deepEqual(plain(u), { format: 1, pack: 'mice', version: 1, asked: null, words: disk().mice.words, added: [] });
  for (const id of ['p2', 'p3', 'p6', 'nothing', null]) assert.equal(x.F.used(id), null, String(id));
  for (const id of ['p4', 'p5']) assert.deepEqual(plain(x.F.used(id)), { format: 1, pack: 'neutral', version: 1, asked: 'hamsters', words: NEUTRAL().words, added: [] }, id);
  x.c.TallyProjects = { currentId: () => 'p1', project: () => ({}) }; assert.equal(x.F.used().pack, 'mice', 'the open project when no id is given');
  u.words.subject = 'changed'; assert.equal(x.F.used('p1').words.subject, 'mouse', 'a copy: the pack is never changed');
});
