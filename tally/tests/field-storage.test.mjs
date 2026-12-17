// Job chooser-a, step 2 (1 Dec 2026; API-BRIEF.md): the stored field is { v: 2, fields: [ids in tick order], skipped }; a v1 record is read
// explicitly by a mapping table and never written back by a read; the first study is the first tick whose word list this build has;
// un-ticking it makes the next one first; the same word list under two panels counts once; the sealed plan names the first study's
// word list and version and holds no tick list. Without a page. Run from tally/: node --test tests/field-storage.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { canonicalText, fingerprint, newInstallationCode } from '../seal/seal.mjs';
import { planRecord } from '../seal/record.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..'), web = path.join(tally, 'source', 'web');
const DIR = path.join(tally, 'tools', 'session-tester', 'packs');
const disk = () => Object.fromEntries(fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort().map(f => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))]));
const TREE = JSON.parse(fs.readFileSync(path.join(tally, '..', 'shared', 'field-chooser', 'field-tree.json'), 'utf8'));
const plain = v => JSON.parse(JSON.stringify(v));
const run = (pack, extra) => JSON.stringify(Object.assign({ visits: [], pack, at: 1 }, extra || {}));

/* field.js as the page loads it: the packs, the tree and a storage kept in a Map that counts what is written */
function ctxOf(stored, o = {}) {
  const mem = new Map(Object.entries(stored || {})), writes = [];
  const c = vm.createContext({ console, localStorage: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { writes.push(k); mem.set(k, String(v)); } } });
  c.globalThis = c; c.UI = { el: () => ({}) };
  c.TRIAL_PACKS = o.packs || disk(); c.OSCAIL_FIELD_TREE = o.tree || TREE;
  for (const f of ['i18n.js', 'field.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), c, { filename: f });
  return { F: c.TallyField, mem, writes, c };
}
const stored = x => JSON.parse(x.mem.get('tally.field'));

test('step 2: ticks are written as v2, in the order ticked; an unknown id, a repeat and a non-list are dropped', () => {
  const x = ctxOf();
  assert.deepEqual(plain(x.F.setFields(['SH4', 'mice', 'LS5'])), ['SH4', 'mice', 'LS5']);
  assert.deepEqual(stored(x), { v: 2, fields: ['SH4', 'mice', 'LS5'], skipped: false });
  assert.deepEqual(plain(ctxOf(Object.fromEntries(x.mem)).F.fields()), ['SH4', 'mice', 'LS5'], 'the order survives a reload');
  assert.deepEqual(plain(x.F.setFields(['mice', 'nonsense', 'mice', 7, null, 'LS1', '__proto__', 'constructor'])), ['mice', 'LS1']);
  assert.deepEqual(plain(x.F.setFields('mice')), []); assert.deepEqual(stored(x), { v: 2, fields: [], skipped: false });
  assert.equal(x.F.need(), true, 'nothing ticked, not skipped: asked');
  x.F.skip(); assert.deepEqual([stored(x), x.F.need()], [{ v: 2, fields: [], skipped: true }, false]);
  const many = ctxOf(); many.F.setFields(Array.from({ length: 200 }, (_, i) => (i < 28 ? TREE.domains.flatMap(d => d.panels)[i].id : 'x' + i)));
  assert.equal(many.F.fields().length, 28, 'only names of the tree are kept');
});

test('step 2: a v2 record that is damaged or not a list counts as nothing; unknown ids in it are dropped on reading', () => {
  for (const bad of ['{"v":2}', '{"v":2,"fields":"mice"}', '{"v":2,"fields":{"0":"mice"}}', '{"v":3,"fields":["mice"]}', '{"v":0,"fields":["mice"]}', '{"fields":["mice"]}', '[{"v":2}]'])
    assert.deepEqual(plain(ctxOf({ 'tally.field': bad }).F.fields()), [], bad);
  const x = ctxOf({ 'tally.field': '{"v":2,"fields":["nope","mice","mice","SH4"],"skipped":true}' });
  assert.deepEqual([plain(x.F.fields()), x.F.need()], [['mice', 'SH4'], false]);
});

test('step 2: read() reads v1 explicitly: every old field has one row of the table, which names ids of the tree; a study when it was one word list, a panel (no study) when it held several or none', () => {
  const x = ctxOf(), L = plain(x.F.LEGACY), ids = new Set(TREE.domains.flatMap(d => [d.id, ...d.panels.flatMap(p => [p.id, ...p.studies.map(s => s.id)])]));
  const old18 = plain(x.F.GROUPS.flatMap(g => (g.subs.length ? g.subs.map(s => g.id + '.' + s[0]) : [g.id]))).sort();
  assert.deepEqual(Object.keys(L).sort(), old18, 'one row for each old choice');
  assert.equal(Object.keys(L).length, 18);
  for (const g of x.F.GROUPS) for (const [id, , gp] of (g.subs.length ? g.subs : [[null, null, []]])) {
    const old = id ? g.id + '.' + id : g.id;
    if (old === 'else') { assert.deepEqual(L[old], [], 'Something else is Skip, no tick'); continue; }
    assert.equal(L[old].length, 1, old + ' is a list of one'); assert.ok(ids.has(L[old][0]), old + ' -> ' + L[old][0]);
    const e = x.F.entry(L[old][0]);
    if (gp.length === 1) assert.deepEqual([e.kind, e.pack], ['study', gp[0]], old + ': one word list, so that study');
    else assert.equal(e.kind, 'panel', old + ': ' + gp.length + ' word lists, so a panel with no study ticked');
  }
  assert.deepEqual(L['life.animals'], ['LS2'], 'the animals group (mice, flies, silkworms) is a panel, never three invented ticks');
});

test('step 2: a v1 record is read through the table; skipped is kept; an unknown old field is nothing; the record on disk is left as it is', () => {
  const v1 = o => ctxOf({ 'tally.field': JSON.stringify(Object.assign({ v: 1, skipped: false }, o)) });
  let x = v1({ field: 'life.plants' });
  assert.deepEqual([plain(x.F.fields()), x.F.need(), x.F.first(), x.F.chosen().name, x.F.label()], [['plants'], false, 'plants', 'Plants', 'Plants']);
  x = v1({ field: 'life.animals' });
  assert.deepEqual([plain(x.F.fields()), x.F.first(), plain(x.F.packs()), x.F.chosen().name], [['LS2'], null, [], 'Integrative Biology']);
  x = v1({ field: 'else' }); assert.deepEqual([plain(x.F.fields()), x.F.need()], [[], false], 'Something else was an answer: not asked again');
  x = v1({ field: null, skipped: true }); assert.deepEqual([plain(x.F.fields()), x.F.need()], [[], false]);
  x = v1({ field: 'no.such' }); assert.deepEqual([plain(x.F.fields()), x.F.need()], [[], true]);
  x = v1({ field: ['life.plants'] }); assert.equal(x.F.need(), true, 'a list is not a v1 field');
  x = v1({ field: 'life.cells' }); const before = x.mem.get('tally.field');
  x.F.fields(); x.F.label(); x.F.packs(); x.F.first(); x.F.living(); x.F.need();
  assert.equal(x.mem.get('tally.field'), before, 'reading never writes the record'); assert.deepEqual(x.writes, []);
  x.F.setFields(['cells', 'LS1']); assert.deepEqual(stored(x), { v: 2, fields: ['cells', 'LS1'], skipped: false }, 'the next tick writes v2');
});

test('step 2: the migration never touches a sheet: no setSheet, no run written, nothing asked of the question flow', () => {
  const calls = [];
  const x = ctxOf({ 'tally.field': '{"v":1,"field":"life.plants","skipped":false}', 'tally.questions.v1.p.p1': run('mice', { answers: { g_data: { id: 'collected' } } }) });
  x.c.TallyQuestions = { setPack: (...a) => { calls.push(a); return true; } };
  x.c.TallyProjects = { currentId: () => 'p1', project: () => ({ id: 'p1' }) };
  x.F.need(); x.F.fields(); x.F.label(); x.F.living(); x.F.packs(); x.F.chosen(); x.F.used();
  assert.deepEqual(calls, []); assert.deepEqual(x.writes, [], 'no key written at all');
  /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (API-BRIEF step 4): the chip names the sheet's own pack first, then the other ticks */
  assert.equal(x.F.names()[0], 'Mice', 'the open sheet keeps the words it began with'); assert.equal(x.F.label(), 'Mice · Plants');
});

test('step 2: the first study is the first tick whose word list this build has; panels and studies without a list are passed over', () => {
  const x = ctxOf();
  x.F.setFields(['LS5', 'biochemistry', 'psychology', 'SH4', 'mice']);
  assert.deepEqual([x.F.first(), plain(x.F.packs())], ['psychology', ['psychology', 'mice']]);
  assert.equal(x.F.chosen().name, 'Neuroscience and Disorders of the Nervous System', 'the primary field is the first tick, the one the Labels bar names first');
  const no = ctxOf(null, { packs: Object.fromEntries(Object.entries(disk()).filter(([k]) => k !== 'psychology')) });
  no.F.setFields(['psychology', 'mice']); assert.equal(no.F.first(), 'mice', 'this build has no psychology list: the next one is first');
  x.F.setFields(['LS5', 'biochemistry']); assert.equal(x.F.first(), null);
  x.F.setFields([]); assert.equal(x.F.first(), null);
});

test('step 2: un-ticking the first study makes the next one first; the order of the rest is kept', () => {
  const x = ctxOf();
  x.F.setFields(['mice', 'psychology', 'education']); assert.equal(x.F.first(), 'mice');
  x.F.setFields(['psychology', 'education']); assert.deepEqual([x.F.first(), plain(x.F.packs())], ['psychology', ['psychology', 'education']]);
  x.F.setFields(['education']); assert.equal(x.F.first(), 'education');
  x.F.setFields([]); assert.equal(x.F.first(), null); assert.equal(x.F.chosen(), null);
});

test('step 2: the same word list under two panels counts once', () => {
  const tree = plain(TREE);
  const ls2 = tree.domains[0].panels.find(p => p.id === 'LS2'), sh4 = tree.domains[2].panels.find(p => p.id === 'SH4');
  ls2.studies.push({ id: 'mice-a', name: 'Mice (one)', erc: 'LS2_2', pack: 'mice' }); sh4.studies.push({ id: 'mice-b', name: 'Mice (two)', erc: 'SH4_2', pack: 'mice' });
  const x = ctxOf(null, { tree });
  x.F.setFields(['mice-a', 'psychology', 'mice-b', 'mice']);
  assert.deepEqual(plain(x.F.packs()), ['mice', 'psychology'], 'three ticks of one list: one list'); assert.equal(x.F.first(), 'mice');
  assert.equal(x.F.fields().length, 4, 'the ticks themselves are kept');
});

test('step 2: the first study starts a NEW sheet with its words; a sheet that has a run is never changed; no usable tick, nothing', () => {
  const x = ctxOf({ 'tally.questions.v1.p.old': run(null, { answers: { g_data: { id: 'collected' } } }) });
  x.F.setFields(['LS5', 'biochemistry', 'sports', 'mice']);
  assert.equal(x.F.apply('n1'), true); assert.equal(x.mem.get('tally.questions.v1.p.n1'), run('sports'));
  assert.equal(x.F.apply('old'), false); assert.equal(JSON.parse(x.mem.get('tally.questions.v1.p.old')).pack, null);
  x.F.setFields(['LS5', 'biochemistry']); assert.equal(x.F.apply('n2'), false); assert.equal(x.mem.has('tally.questions.v1.p.n2'), false);
  const calls = []; x.c.TallyQuestions = { setPack: (id, p) => { calls.push([id, p]); return true; } };
  x.F.setFields(['psychology', 'mice']); x.F.setSheet('p1'); x.F.setFields(['LS5']); x.F.setSheet('p1');
  /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (API-BRIEF step 5): setSheet changes a sheet only when its pack is no longer among the ticks and never writes null */
  assert.deepEqual(calls, [['p1', 'psychology']], 'the first study; with no study and no pack on the sheet, nothing: never null');
});

test('step 2: the sealed plan records the first study\'s word list and version and holds no tick list', async () => {
  const x = ctxOf({ 'tally.questions.v1.p.m': run('mice'), 'tally.questions.v1.p.z': run(null) });
  x.F.setFields(['SH4', 'mice', 'education']);
  const c = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } }); c.globalThis = c; c.TallyField = x.F;
  for (const f of ['i18n.js', 'plan-seal.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), c, { filename: f });
  const proj = id => ({ id, name: 'Silk', title: 'Diets', plan: { answers: { n: 6 } } });
  const rec = plain(c.TallyPlanSeal.recordOf(proj('m'), [['Test', 'Welch']], 3));
  assert.deepEqual(rec.pack, { id: 'mice', version: disk().mice.version });
  assert.deepEqual(Object.keys(rec).sort(), ['answers', 'dataEntered', 'kind', 'pack', 'plan', 'project', 'sealedAt', 'title', 'trial', 'version']);
  const text = JSON.stringify(rec);
  for (const tick of ['SH4', 'education', 'fields']) assert.equal(text.includes(tick), false, 'no tick list: ' + tick);
  assert.equal('pack' in c.TallyPlanSeal.recordOf(proj('z'), [], 0), false, 'a sheet with no pack names none');
  assert.equal('pack' in c.TallyPlanSeal.recordOf(proj('none'), [], 0), false);
  /* what stampPlan (trusted-time.js) does with a sealed record still works with the new line */
  const fp = await fingerprint(rec);
  const out = planRecord({ program: { version: '1.0.0' }, questionSet: { id: 'tally-plan-trial', version: '1' }, installation: newInstallationCode(), date: '2026-12-01', serial: 1, answers: {}, derived: { plan: canonicalText(rec), sha256: fp.sha256 } });
  assert.equal(out.kind, 'tally-plan');
});
