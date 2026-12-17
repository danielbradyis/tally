// Regression tests for the six report blockers (Astra audit, 16 Dec 2026): B1 the figure never changes the analysis and a
// nested Figure S1 is never drawn with a wrong caption; B2 every row of Table S1 and honest plan timing; B3 blanks stay
// blank, invalid P is never printed, numbers in Word, a significant single contrast keeps t and df; B4 ethics and checks
// are never marked complete on placeholders; B5 export routing; B6 A4 overflow guard. Run from tally/: node --test tests/beta-blockers.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const Adapter = require('../source/web/engine-adapter.js');
require('../source/web/arrive.js');
const W = require('../source/web/report-writer.js'), Docx = require('../source/web/report-docx.js'), PW = require('../source/web/p-words.js');
globalThis.TallyReportWriter = W;
const X = require('../source/web/arrive-export.js');
const src = f => fs.readFileSync(path.join(here, '..', 'source', 'web', f), 'utf8');
const A = await load();
const g = ['A', 'A', 'A', 'A', 'A', 'B', 'B', 'B', 'B', 'B'], v = [1, 2, 3, 2, 4, 9, 8, 10, 9, 11];
const results = { y: await Adapter.analyse(A, { groups: g, values: v, order: ['A', 'B'] }) };
const plan = { title: 'T', species: 'mouse', latin: 'Mus musculus', unit: { one: 'mouse', many: 'mice' }, housing: 'alone', kept: 'housed', factor: { one: 'diet', many: 'diets', on: 'on', arrive: 'fed' }, noControl: true,
  measures: [{ key: 'y', name: 'Weight', unit: 'g', unitWord: 'gram' }] };
const mkData = (rows, extra = {}) => Object.assign({ entered: 10, ids: '', measuredNoun: 'weights', measured: ['Weight'], leftOut: [], software: { tally: '1.0', engine: '1.0' },
  table: { columns: [{ name: 'Mouse' }, { name: 'Diet' }, { name: 'Weight', unit: 'g', decimals: 2 }], rows } }, extra);
const base = g.map((x, i) => ['M' + (i + 1), x, v[i]]);
const seal = n => ({ at: '2026-12-01T10:00:00Z', fingerprint: 'ABAB', dataEntered: n });

test('B1: the report code builds no time-course override from the figure, and a nested Figure S1 is not drawn', () => {
  const s = src('report-page.js');
  assert.match(s, /let timeCourseReport = null;/);
  assert.doesNotMatch(s, /timeCourseReport = buildTimeCourseReport/);
  assert.match(s, /if \(c\.plan && c\.plan\.nested\) return null;/);
});

test('B2: Table S1 keeps every row (216 wells), and no row cap is left in the page code', () => {
  const rows = Array.from({ length: 216 }, (_, i) => ['W' + (i + 1), 'A', i]);
  const si = W.si(plan, results, mkData(rows, { entered: 216 }));
  assert.equal(si.table.rows.length, 216);
  assert.doesNotMatch(src('report-page.js'), /slice\(0, MOST\)/);
});

test('B2: the plan is called "before the data" only when 0 is recorded; unknown timing says so', () => {
  const withSeal = n => { const p = Object.assign({}, plan); const d = mkData(base); const c = { sealed: seal(n) }; return W.text(W.report(Object.assign({}, p, c), results, d)); };
  const zero = withSeal(0), unk = withSeal(null), pos = withSeal(18);
  assert.match(zero, /before the data/);
  assert.doesNotMatch(unk, /before the data|in advance/);
  assert.match(unk, /Timing relative to data entry is unknown/);
  assert.match(pos, /Plan written on/);
  assert.doesNotMatch(pos, /before the data/);
});

test('B3: null and whitespace cells stay blank in Table S1, never 0.00', () => {
  const si = W.si(plan, results, mkData([['M1', 'A', null], ['M2', 'A', '  '], ['M3', 'B', 0], ['M4', 'B', '5']]));
  assert.deepEqual(si.table.rows.map(r => r[2]), ['', '', '0.00', '5.00']);
});

test('B3: a P that is NaN or outside 0 to 1 is never printed; real ones are', () => {
  assert.equal(PW.pEq({ p: NaN }), '');
  assert.equal(PW.pEq({ p: 1.5 }), '');
  assert.equal(PW.pEq({ p: -0.1 }), '');
  assert.match(PW.pEq({ p: 0.03 }), /P.=.0\.030/);
});

test('B3: Word keeps numbers, including 0, and writes strike-through', () => {
  const xml = Buffer.from(Docx.build([{ kind: 'table', columns: ['n', 'v'], rows: [[0, 12.5], [3, { text: 'gone', strike: true }]], width: 100 }])).toString('latin1');
  assert.ok(xml.includes('>0<'), 'zero written');
  assert.ok(xml.includes('>12.5<'), 'number written');
  assert.ok(xml.includes('<w:strike/>'));
});

test('B3: a significant single contrast still gives t and df', async () => {
  const r = { y: await Adapter.analyse(A, { groups: ['a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'b', 'b', 'b', 'b', 'b'], values: [5, 6, 5.5, 6.2, 5.1, 5.9, 6.1, 5.4, 5.8, 8, 9, 8.5, 9.2, 8.1, 8.9, 9.1, 8.4, 8.8], order: ['a', 'b'], paired: false }) };
  const txt = W.text(W.report(Object.assign({}, plan), r, mkData(base)));
  assert.match(txt, /t\(\d+(\.\d+)?\) = /, 'the contrast carries t and df');
});

test('B4: "Pending" or "TBC" is never an approval', async () => {
  const p = { id: 'a', name: 'S', plan: { answers: { groups: ['a', 'b'], arrive: { committee: 'Pending', licence: 'TBC' } }, sealed: null } };
  const r14 = (await X.rowsFor(p)).rows.find(r => r.id === '14');
  assert.equal(r14.status, 'partly');
  assert.match(X.said(r14), /Committee recorded: Pending\. Reference recorded: TBC\. Approval status needs confirmation\./);
  assert.doesNotMatch(X.said(r14), /Approved by/);
  const neutral = { id: 'b', name: 'S', plan: { answers: { groups: ['a', 'b'], arrive: { committee: 'University Ethics Board', licence: 'P123' } }, sealed: null } };
  assert.equal((await X.rowsFor(neutral)).rows.find(r => r.id === '14').status, 'partly');
  const ok = { id: 'c', name: 'S', plan: { answers: { groups: ['a', 'b'], arrive: { committee: 'University Ethics Board', licence: 'P123', approved: true } }, sealed: null } };
  assert.equal((await X.rowsFor(ok)).rows.find(r => r.id === '14').status, 'filled');
});

test('B4: 7a and 7b are never marked complete from empty checks', () => {
  const s = src('report-writer.js');
  assert.match(s, /parts\.every\(said\)/);
  assert.match(s, /r\.status = 'missing'/);
});

test('B5: export routing is pinned before any wait and screen-only text is not copied', () => {
  const s = src('report-page.js');
  assert.match(s, /async function word\(ctx, again\) \{\s*const tab = state\.tab;/);
  assert.match(s, /async function copy\(ctx\) \{\s*const tab = state\.tab;/);
  assert.match(s, /keepShown\(/);
  assert.doesNotMatch(s, /proofLine|TallyTrustedTime/);
  assert.match(s, /state\.tab === 'arrive' \? null : el\('button'/);
});

test('B6: an overflowing A4 page switches off Print and PDF but not Word, and the cell CSS wraps', () => {
  const s = src('report-page.js'), css = src('report.css');
  assert.match(s, /function pageOverflows\(page\)/);
  assert.match(s, /Some content does not fit on A4\. Export to Word to keep the full table\./);
  assert.match(s, /dataset\.overflow = '1'/);
  assert.match(css, /white-space: pre-wrap; overflow-wrap: anywhere/);
});
