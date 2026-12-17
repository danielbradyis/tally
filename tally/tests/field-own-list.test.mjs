// Job own-list (1 Dec 2026): the user's own word list from a file: a good file loads and is usable like a built list; a bad or hostile
// file is refused with one plain sentence; remove works; nothing from the file reaches the page unescaped (the window uses textContent only).
// Run from tally/: node --test tests/field-own-list.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..'), web = path.join(tally, 'source', 'web');
const DIR = path.join(tally, 'tools', 'session-tester', 'packs');
const disk = () => Object.fromEntries(fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort().map(f => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))]));
const TREE = () => JSON.parse(fs.readFileSync(path.join(tally, '..', 'shared', 'field-chooser', 'field-tree.json'), 'utf8'));
const plain = v => JSON.parse(JSON.stringify(v));
function ctxOf(stored) {
  const mem = new Map(Object.entries(stored || {}));
  const c = vm.createContext({ console, localStorage: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } });
  c.globalThis = c; c.UI = { el: () => ({}) }; c.TRIAL_PACKS = disk(); c.OSCAIL_FIELD_TREE = TREE();
  for (const f of ['i18n.js', 'field.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), c, { filename: f });
  return { F: c.TallyField, mem, c };
}
const good = (id = 'my-bees', name = 'Bees') => { const p = ctxOf().F.neutral(); p.id = id; p.name = name; return p; };
const text = o => JSON.stringify(o);

test('a good file loads, is kept, is in the packs and the tree, and is chosen like a built list', () => {
  const x = ctxOf(), r = x.F.ownAdd(text(good()));
  assert.deepEqual(plain(r), { ok: true, id: 'my-bees', name: 'Bees' });
  assert.equal(x.c.TRIAL_PACKS['my-bees'].id, 'my-bees');
  assert.equal(x.F.packOf('my-bees'), 'my-bees');
  assert.equal(x.F.entry('my-bees').kind, 'study');
  x.F.setFields(['my-bees']);
  assert.deepEqual([plain(x.F.packs()), x.F.first(), x.F.label()], [['my-bees'], 'my-bees', 'Bees']);
  assert.equal(x.F.pack('my-bees').name, 'Bees');
});

test('a kept list is there again after a reload, and is checked again on the way in', () => {
  const x = ctxOf(); x.F.ownAdd(text(good()));
  const y = ctxOf(Object.fromEntries(x.mem)); y.F.guard();
  assert.equal(y.F.packOf('my-bees'), 'my-bees');
  const bad = JSON.parse(x.mem.get('tally.field.own')); delete bad.packs['my-bees'].words;
  const z = ctxOf({ 'tally.field.own': JSON.stringify(bad) }); z.F.guard();
  assert.equal(z.F.packOf('my-bees'), null); assert.equal(z.F.entry('my-bees'), null);
});

test('bad and hostile files are refused with one sentence; nothing is kept', () => {
  const x = ctxOf(), before = Object.keys(x.c.TRIAL_PACKS).length;
  const cases = [['not json {', /JSON/], ['[1,2]', /not a word list/], ['{}', /not a word list/], [text(Object.assign(good(), { format: 2 })), /newer/],
    ['{"__proto__":{"id":"x"},"id":"x"}', /not a word list/], [text(Object.assign(good(), { id: 'constructor' })), /not a word list/],
    [text(Object.assign(good(), { id: 'neutral' })), /already has the id/], [text(Object.assign(good(), { id: 'mice' })), /already has the id/], [text(Object.assign(good(), { id: 'LS1' })), /not a word list|already has the id/],
    [text(Object.assign(good(), { id: 'own' })), /already has the id/], ['x'.repeat(x.F.OWN_MAX_BYTES + 1), /too big/]];
  for (const [t, re] of cases) { const r = x.F.ownAdd(t); assert.equal(r.ok, false, t.slice(0, 40)); assert.match(r.why, re, t.slice(0, 40)); assert.equal(typeof r.why, 'string'); }
  assert.equal(x.mem.has('tally.field.own'), false); assert.equal(Object.keys(x.c.TRIAL_PACKS).length, before);
  assert.equal(x.c.TRIAL_PACKS.mice.id, 'mice', 'a built list is never replaced');
});

test('markup and prototype names in a file never become a list; the refusal text is plain text', () => {
  const x = ctxOf(), p = good(); p.words.subject = '<img src=x onerror=alert(1)>\u0001';
  assert.equal(x.F.ownAdd(text(p)).ok, false);
  const h = good(); h.words.__proto__ = { x: 'y' }; const raw = text(h).replace('"words":{', '"words":{"__proto__":"x",'); assert.equal(x.F.ownAdd(raw).ok, false);
  assert.equal(({}).x, undefined);
  const q = good(); q.name = '<b>x</b>'; q.id = 'my-b'; const r = x.F.ownAdd(text(q));   // markup in a name is only text: the window sets it with textContent
  assert.equal(r.ok, true); assert.equal(x.F.pack('my-b').name, '<b>x</b>');
  const src = fs.readFileSync(path.join(web, 'field.js'), 'utf8').slice(fs.readFileSync(path.join(web, 'field.js'), 'utf8').indexOf('const msg = el('));
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(src.slice(0, 2500)), 'the window never sets markup from a file');
});

test('remove works: the list, its tick and its place in the tree go; a sheet that used it falls back to plain words', () => {
  const x = ctxOf(); x.F.ownAdd(text(good())); x.F.ownAdd(text(good('my-ants', 'Ants')));
  x.F.setFields(['my-bees', 'mice', 'my-ants']);
  assert.equal(x.F.ownRemove('my-bees'), true);
  assert.deepEqual(plain(x.F.own()), [{ id: 'my-ants', name: 'Ants' }]);
  assert.deepEqual(plain(x.F.fields()), ['mice', 'my-ants']);
  assert.equal(x.c.TRIAL_PACKS['my-bees'], undefined); assert.equal(x.F.entry('my-bees'), null);
  assert.equal(x.F.pack('my-bees').id, 'neutral');
  assert.equal(x.F.ownRemove('my-bees'), false); assert.equal(x.F.ownRemove('mice'), false);
  assert.equal(x.c.TRIAL_PACKS.mice.id, 'mice');
  x.F.ownRemove('my-ants'); assert.equal(x.c.OSCAIL_FIELD_TREE.domains.some(d => d.id === 'own'), false);
});

test('loading the same id again replaces the kept list; at most the allowed number are kept', () => {
  const x = ctxOf(); x.F.ownAdd(text(good())); x.F.ownAdd(text(good('my-bees', 'Bees 2')));
  assert.deepEqual(plain(x.F.own()), [{ id: 'my-bees', name: 'Bees 2' }]);
  for (let i = 0; i < x.F.MAX_OWN + 2; i++) x.F.ownAdd(text(good('own-x' + i, 'X' + i)));
  assert.equal(x.F.own().length, x.F.MAX_OWN);
});
