import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rowsFrom, csvFrom, build, field, placeholdersOf, JSON_FILE, CSV_FILE } from './translation-doc.mjs';

const Q = JSON.parse(readFileSync(JSON_FILE, 'utf8'));
// A small RFC 4180 reader, so the quoting is tested against an independent parse.
const parse = text => {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\r' && text[i + 1] === '\n') { row.push(f); rows.push(row); row = []; f = ''; i++; }
    else f += c;
  }
  return rows;
};

test('every question and follow-up has a row', () => {
  const ids = new Set(rowsFrom(Q).map(r => r.id));
  const all = Q.questions.flatMap(q => [q, ...(q.followups || [])]);
  assert.ok(all.length > 100);
  for (const q of all) assert.ok(ids.has(q.id + '.text'), q.id);
});
test('every answer, option, variant and organism text has a row', () => {
  const texts = new Set(rowsFrom(Q).map(r => r.text));
  const walk = q => {
    const lists = [q.answers, ...(q.variants || []).map(v => v.answers), ...Object.values(q.organisms || {}).map(o => o.answers)];
    for (const o of Object.values(q.organisms || {})) if (o.text) assert.ok(texts.has(o.text), q.id);
    for (const l of lists) for (const a of l || []) { assert.ok(texts.has(a.label), a.label); for (const o of a.options || []) assert.ok(texts.has(o), o); }
    (q.followups || []).forEach(walk);
  };
  Q.questions.forEach(walk);
});
test('ids are unique and the same on two runs', () => {
  const a = rowsFrom(Q).map(r => r.id), b = rowsFrom(JSON.parse(readFileSync(JSON_FILE, 'utf8'))).map(r => r.id);
  assert.equal(new Set(a).size, a.length);
  assert.deepEqual(a, b);
  assert.equal(build(), build());
});
test('quoting round-trips a comma, a quote and a newline', () => {
  const tricky = 'He said, "hello"\nnext line, with comma';
  const csv = csvFrom([{ id: 'X.text', part: 'question', text: tricky, note: 'a, "b"' }]);
  const rows = parse(csv.slice(1));
  assert.equal(rows.length, 2);
  assert.equal(rows[1][2], tricky);
  assert.equal(rows[1][4], 'a, "b"');
  assert.equal(rows[1][5], '');
  assert.equal(field('plain'), 'plain');
});
test('the file starts with a byte-order mark and matches the questions', () => {
  const buf = readFileSync(CSV_FILE);
  assert.deepEqual([...buf.subarray(0, 3)], [0xEF, 0xBB, 0xBF]);
  assert.equal(buf.toString('utf8'), build());
  const rows = parse(buf.toString('utf8').slice(1));
  assert.equal(rows.length - 1, rowsFrom(Q).length);
  assert.ok(rows.every(r => r.length === 6));
});
test('placeholders are listed', () => {
  assert.equal(placeholdersOf('Your [mice] and {name} and [mice]'), '[mice] {name}');
  const r = rowsFrom(Q).find(x => x.text.includes('['));
  assert.ok(placeholdersOf(r.text).length > 0);
});
test('stage titles, section titles and examples have rows', () => {
  const ids = new Map(rowsFrom(Q).map(r => [r.id, r]));
  for (const s of Q.stages) assert.equal(ids.get(`stage.${s.id}.title`)?.text, s.title);
  for (const s of Q.sections) assert.equal(ids.get(`section.${s.id}.title`)?.text, s.title);
  for (const q of Q.questions.filter(x => x.example)) assert.equal(ids.get(`${q.id}.example`)?.text, q.example);
  assert.equal(ids.get('O16.example')?.part, 'example');
});
test('English cells starting with = + - @ are known (a spreadsheet may read them as a formula)', () => {
  const risky = rowsFrom(Q).filter(r => /^[=+\-@]/.test(r.text)).map(r => r.id);
  assert.deepEqual(risky, ['O1.a3']);
});
