// Job title-row-leftovers (28 Nov 2026), design key title-row-b: four leftovers of job title-row-build, without a page.
// Step 1 (the code the job touches, tested before any new code): the field after Skip, the Copy ticks, saved details.
// Step 2: (b) the field set later from the Labels bar and the sheet's field pack; (c) the Copy ticks kept with the sheet.
// The same in the built pages: tests/title-row-leftovers-page.test.mjs.
// Run from tally/: node --test tests/title-row-leftovers.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const FIELD_TREE = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'shared', 'field-chooser', 'field-tree.json'), 'utf8'));   // the field tree the page loads before field.js (window.OSCAIL_FIELD_TREE)
function load(files, extra) {
  const ctx = vm.createContext(Object.assign({ console }, extra || {}));
  ctx.globalThis = ctx;
  ctx.UI = { el: () => ({}) };
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
  return ctx;
}
const ctx = load(['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'labels.js', 'field.js']);
const { TallySheet: X, Grid: G } = ctx;
const plain = v => JSON.parse(JSON.stringify(v));
const DEFAULT = { holds: false, one: true, measured: true, unit: true, sort: true, dmeasured: false, species: true, strain: true, started: true, kept: true, by: false, notes: false };
const TRB = ['Mouse ID\tDiet\tWeight day 0 (g)\tWeight day 7 (g)\tWeight day 14 (g)',
  ...Array.from({ length: 8 }, (_, k) => { const i = k + 1; return [`M${String(i).padStart(2, '0')}`, i % 2 ? 'Low fat' : 'High fat', (21 + i * 0.2).toFixed(1), (22 + i * 0.3).toFixed(1), (23 + i * 0.4).toFixed(1)].join('\t'); })].join('\n');
const empty = (cols = 4, rows = 20) => ({ name: 'Sheet', rows, cols: Array.from({ length: cols }, (_, j) => ({ name: `Column ${j + 1}`, cells: new Array(rows).fill('') })) });
/* a pasted sheet, with the grid's and the label rows' side stood in */
function sheet(table) {
  let t = table || empty(); const calls = { record: [], changed: 0, render: 0 };
  G._bind({ table: () => t, setTable: o => { t = o; }, changed: () => {}, columnsChanged: () => {}, say: () => {} });
  G.reset();
  if (!table) G.paste(TRB);
  const L = ctx.TallyLabels;
  L.reset();
  L.mount({ table: () => t, record: l => calls.record.push(l), changed: () => calls.changed++, render: () => calls.render++, focus: () => {} }, { rows: { addEventListener() {} }, bar: null });
  return { L, calls, t: () => t };
}
/* the sheet as the project keeps it, and as it opens again (shell.js: metaOf, JSON; sheet.js applyMeta) */
const reopened = t => X.applyMeta({ name: t.name, rows: t.rows, cols: plain(t.cols) }, JSON.parse(JSON.stringify(X.metaOf(t))));

function fieldCtx(stored, packs) {
  const mem = new Map(Object.entries(stored || {}));
  const c = load(['i18n.js', 'field.js'], { localStorage: { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } });
  c.OSCAIL_FIELD_TREE = FIELD_TREE;
  c.TRIAL_PACKS = packs || Object.fromEntries(['cells', 'education', 'flies', 'mice', 'plants', 'psychology', 'silk-materials', 'silkworms', 'sports'].map(id => [id, { id, name: id[0].toUpperCase() + id.slice(1) }]));
  return { F: c.TallyField, mem, c };
}
const at = (x, id) => { x.c.TallyProjects = { currentId: () => id, project: () => ({ id }) }; };

/* ---------- step 1: what exists ---------- */

test('step 1: after Skip the field can still be chosen: the choice is kept and Skip is forgotten; the bar then names it', () => {
  const s = fieldCtx(); s.F.skip();
  assert.deepEqual([s.F.need(), s.F.chosen(), s.F.label()], [false, null, '']);
  s.F.choose('life.plants');
  /* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old six-field pin is replaced, not removed. */
  assert.deepEqual(JSON.parse(s.mem.get('tally.field')), { v: 2, fields: ['plants'], skipped: false });
  assert.deepEqual([s.F.need(), s.F.label(), plain(s.F.packs())], [false, 'Plants', ['plants']]);
});

test('step 1: the sheet\'s own field pack comes before the field chosen; a pack this build does not have, or a damaged record, is not shown', () => {
  const x = fieldCtx({ 'tally.questions.v1.p.p1': '{"visits":[],"pack":"mice","at":4,"answers":{"g_data":{"id":"collected"}}}', 'tally.questions.v1.p.p2': '{"visits":[],"pack":"<b>","at":1}', 'tally.questions.v1.p.p3': '{' });
  x.F.choose('life.plants');
  /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (API-BRIEF step 4): the chip names the sheet's own pack first, then the other ticks */
  at(x, 'p1'); assert.equal(x.F.label(), 'Mice · Plants');
  at(x, 'p2'); assert.equal(x.F.label(), 'Plants');
  at(x, 'p3'); assert.equal(x.F.label(), 'Plants');
  assert.equal(x.F.apply('p1'), false, 'apply never touches a run that exists');
  assert.equal(JSON.parse(x.mem.get('tally.questions.v1.p.p1')).pack, 'mice');
});

test('step 1: the Copy ticks start as the design has them, a tick is changed one row at a time, and a sheet with no ticks of its own starts with the defaults again', () => {
  const a = sheet(); a.L.start(0);
  assert.deepEqual(plain(a.L.state().ticks), DEFAULT);
  a.L.setTick('kept', false); a.L.setTick('notes', true);
  assert.deepEqual(plain(a.L.state().ticks), Object.assign({}, DEFAULT, { kept: false, notes: true }));
  const b = sheet(); b.L.start(0);
  assert.deepEqual(plain(b.L.state().ticks), DEFAULT, 'another sheet does not take the first one\'s ticks');
});

test('step 1: only the details the sheet knows are kept through save and open; anything else in the saved record is dropped', () => {
  const t = sheet().t(); X.setLabel(t, 0, 'kept', 'Room 2');
  const saved = JSON.parse(JSON.stringify(X.metaOf(t))); saved.junk = { a: 1 }; saved.cols[0].junk = '<img src=x>';
  const again = X.applyMeta({ name: 'S', rows: t.rows, cols: plain(t.cols) }, saved);
  assert.equal(X.labelValue(again, 0, 'kept'), 'Room 2');
  assert.equal('junk' in again.meta, false); assert.equal('junk' in again.meta.cols[0], false);
});

/* ---------- (b) the field chosen later is the open sheet's too (field.js setSheet) ---------- */

test('(b) a field that is exactly one question pack becomes the sheet\'s pack; the answers and the place in the questions are kept', () => {
  const run = { visits: [], pack: 'mice', at: 7, answers: { g_data: { id: 'collected' }, o_differs: { id: 'yes' } }, history: [1, 2] };
  const x = fieldCtx({ 'tally.questions.v1.p.p1': JSON.stringify(run) }); at(x, 'p1');
  x.F.choose('life.plants');
  /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (API-BRIEF step 4): the chip names the sheet's own pack first, then the other ticks */
  assert.equal(x.F.label(), 'Mice · Plants', 'until it is set, the sheet\'s own pack is shown first');
  assert.equal(x.F.setSheet('p1'), true);
  assert.deepEqual(JSON.parse(x.mem.get('tally.questions.v1.p.p1')), Object.assign({}, run, { pack: 'plants' }));
  assert.equal(x.F.label(), 'Plants');
  assert.equal(x.F.setSheet('p1'), false, 'nothing to change the second time');
  assert.equal(x.F.setSheet('p2'), true, 'a sheet with no run yet starts with the pack');
  assert.deepEqual(JSON.parse(x.mem.get('tally.questions.v1.p.p2')), { visits: [], pack: 'plants', at: 1 });
});

test('(b) a field that is several packs, or none, clears the sheet\'s pack, so the bar shows the field\'s name; the answers are kept; nothing is written for a sheet with no run', () => {
  /* Changed 1 Dec 2026 on Daniel's words: two levels, domain and panel, with the study under the panel (raw/2026-12-01-daniel-1-yes-users-add-own-with-ai-prompt-and-file-move-on-session_01UZiJVChbFxZjhVNA3FtfKu.txt, "1 yes"); the old six-field pin is replaced, not removed. */
  /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (chooser-b, for the manager's yes) on Daniel's words: "Species and Strain are not offered by default: most fields do not use them, they are mostly biology" (raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) */
  for (const [id, name, living] of [['life.animals', 'Integrative Biology', false], ['physical.chemistry', 'Physical and Analytical Chemical Sciences', false]]) {
    const run = { visits: [], pack: 'mice', at: 7, answers: { g_data: { id: 'collected' } } };
    const x = fieldCtx({ 'tally.questions.v1.p.p1': JSON.stringify(run) }); at(x, 'p1');
    x.F.choose(id);
    assert.equal(x.F.setSheet('p1'), true, id);
    /* Proposed 1 Dec 2026 (see tally/docs/design/raw/2026-12-01-daniel-primary-field-first-box-text-species-not-for-most-fields-design-stage-table-session_01UZiJVChbFxZjhVNA3FtfKu.txt) (API-BRIEF step 5): setSheet changes a sheet only when its pack is no longer among the ticks and never writes null */
    assert.deepEqual(JSON.parse(x.mem.get('tally.questions.v1.p.p1')), Object.assign({}, run, { pack: 'neutral' }), id);
    assert.deepEqual([x.F.label(), x.F.living()], [name, living], id);
    assert.equal(x.F.setSheet('p2'), false, id); assert.equal(x.mem.has('tally.questions.v1.p.p2'), false, id);
    assert.equal(x.F.setSheet(null), false, id);
  }
});

test('(b) a damaged run record is replaced only by a pack, never read as one; with no field chosen nothing is set', () => {
  const x = fieldCtx({ 'tally.questions.v1.p.p1': '{', 'tally.questions.v1.p.p2': '[1,2]', 'tally.questions.v1.p.p3': '{"visits":[],"pack":{"a":1},"at":2}' });
  assert.equal(x.F.setSheet('p3'), false, 'no field: no pack to set, none to clear');
  x.F.choose('life.cells');
  assert.equal(x.F.setSheet('p1'), false, 'a record that cannot be read is left alone');
  assert.equal(x.F.setSheet('p2'), true); assert.deepEqual(JSON.parse(x.mem.get('tally.questions.v1.p.p2')), { visits: [], pack: 'cells', at: 1 });
  assert.equal(x.F.setSheet('p3'), true); assert.deepEqual(JSON.parse(x.mem.get('tally.questions.v1.p.p3')), { visits: [], pack: 'cells', at: 2 });
});

/* ---------- (c) the Copy ticks are kept with the sheet ---------- */

test('(c) a changed tick is kept with the sheet\'s details and is there when the sheet opens again; another sheet keeps its own', () => {
  const a = sheet(); a.L.start(0);
  assert.equal(X.metaOf(a.t()).ticks, undefined, 'nothing is added to a sheet whose ticks were never changed');
  a.L.setTick('kept', false); a.L.setTick('by', true);   /* by, not notes: the Notes row is not drawn since the header audit (8 Dec 2026), so Copy leaves it */
  const want = Object.assign({}, DEFAULT, { kept: false, by: true });
  assert.deepEqual(plain(X.metaOf(a.t()).ticks), want);
  const again = sheet(reopened(a.t())); again.L.start(0);
  assert.deepEqual(plain(again.L.state().ticks), want);
  X.setLabel(again.t(), 0, 'kept', 'Room 2'); X.setLabel(again.t(), 0, 'by', 'AB'); X.setLabel(again.t(), 0, 'one', 'mouse');
  again.L.copyAll();
  assert.deepEqual([1, 2].map(j => ['kept', 'by', 'one'].map(k => X.label(again.t(), j, k).text)), [['', 'AB', 'mouse'], ['', 'AB', 'mouse']], 'the kept ticks are the ones Copy uses');
  const other = sheet(); other.L.start(0);
  assert.deepEqual(plain(other.L.state().ticks), DEFAULT);
});

test('(c) saved ticks are read safely: known fields with true or false only; a sheet saved before them, or with damaged ones, opens with the ticks of the design', () => {
  const base = () => { const t = sheet().t(); return { t, meta: JSON.parse(JSON.stringify(X.metaOf(t))) }; };
  const open = ticks => { const { t, meta } = base(); if (ticks !== undefined) meta.ticks = ticks; const o = X.applyMeta({ name: 'S', rows: t.rows, cols: plain(t.cols) }, meta); const s = sheet(o); s.L.start(0); return { meta: o.meta, ticks: plain(s.L.state().ticks) }; };
  assert.deepEqual(open(undefined).ticks, DEFAULT, 'an old sheet');
  assert.equal('ticks' in open(undefined).meta, false);
  for (const bad of [null, 7, 'kept', [true, false], {}, { kept: 'no' }, { kept: 0 }, { nonsense: false }, { __proto__: { kept: false } }]) {
    const o = open(bad); assert.deepEqual(o.ticks, DEFAULT, JSON.stringify(bad)); assert.equal('ticks' in o.meta, false, JSON.stringify(bad));
  }
  const mixed = open(JSON.parse('{"kept":false,"notes":true,"by":"<img src=x>","junk":true,"constructor":true,"__proto__":{"one":false}}'));
  assert.deepEqual(plain(mixed.meta.ticks), { kept: false, notes: true }, 'only the fields of the label rows, only true or false');
  assert.deepEqual(mixed.ticks, Object.assign({}, DEFAULT, { kept: false, notes: true }));
  assert.deepEqual(Object.keys(mixed.ticks), Object.keys(DEFAULT), 'no key that is not a field');
});

test('(c) a tick that is not a field of the label rows is never set nor kept', () => {
  const a = sheet(); a.L.start(0);
  a.L.setTick('nonsense', true); a.L.setTick('constructor', true);
  assert.deepEqual(plain(a.L.state().ticks), DEFAULT); assert.equal(X.metaOf(a.t()).ticks, undefined);
  a.L.setTick('by', true);
  assert.deepEqual(plain(a.t().meta.ticks), Object.assign({}, DEFAULT, { by: true }));
});
