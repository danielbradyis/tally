// Writes the translation sheet: every text a user reads in Tally's questions, one row each, with an empty translation column.
// The sheet is generated, never edited by hand (except the translation column).
//   node tally/tools/translation-doc.mjs          writes tally/docs/translations/TALLY-QUESTIONS.csv
//   node tally/tools/translation-doc.mjs --check  exit 1 if the file on disk differs from questions.json
// Reads questions.json by itself (question-list.mjs runs on import and exports nothing, so it is left untouched).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const JSON_FILE = resolve(ROOT, 'tally/docs/design/qa-2026-11-05/questions.json');
export const CSV_FILE = resolve(ROOT, 'tally/docs/translations/TALLY-QUESTIONS.csv');
export const HEADER = ['id', 'part', 'English', 'placeholders', 'note', 'translation'];

// Ids come from the question id and the position inside it, never from the row number.
export function rowsFrom(Q) {
  const rows = [];
  const add = (id, part, text, note) => { if (text) rows.push({ id, part, text: String(text), note }); };
  const answers = (qid, prefix, list, ctx, part = 'answer') => (list || []).forEach((a, i) => {
    add(`${qid}.${prefix}a${i + 1}`, part, a.label, ctx);
    (a.options || []).forEach((o, j) => add(`${qid}.${prefix}a${i + 1}.o${j + 1}`, 'option', o, `${ctx}; a choice under "${a.label}"`));
    add(`${qid}.${prefix}a${i + 1}.note`, 'note', a.note, `${ctx}; the line shown under "${a.label}"`);
  });
  const one = (q, parent) => {
    const ctx = parent ? `follow-up of ${parent}` : `question ${q.id}`;
    add(`${q.id}.text`, parent ? 'follow-up' : 'question', q.text, parent ? `${ctx}` : (q.section ? `section ${q.section}` : ''));
    answers(q.id, '', q.answers, `answer to ${q.id}`, parent ? 'follow-up' : 'answer');
    (q.variants || []).forEach((v, i) => answers(q.id, `v${i + 1}.`, v.answers, `answer to ${q.id}, other list chosen by an earlier answer`, 'variant'));
    for (const [org, o] of Object.entries(q.organisms || {})) {
      add(`${q.id}.org.${org}.text`, 'organism wording', o.text, `${q.id} reworded for ${org}`);
      answers(q.id, `org.${org}.`, o.answers, `answer to ${q.id} reworded for ${org}`, 'organism wording');
    }
    for (const f of q.followups || []) one(f, q.id);
  };
  for (const s of Q.stages || []) add(`stage.${s.id}.title`, 'stage title', s.title, 'heading of a stage');
  for (const s of Q.sections || []) add(`section.${s.id}.title`, 'section title', s.title, `heading of section ${s.id}`);
  for (const q of Q.questions || []) { one(q); add(`${q.id}.example`, 'example', q.example, `worked example for ${q.id}`); }
  return rows;
}

// Both {name} and [word] (Tally fills [mice], [the regular food] and so on in at run time) must stay exactly as written.
export const placeholdersOf = t => [...new Set(t.match(/\{[^{}]+\}|\[[^\[\]]+\]/g) || [])].join(' ');
// RFC 4180: quote when needed, double the quotes, CRLF between rows.
export const field = s => /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
export const csvFrom = rows => '﻿' + [HEADER, ...rows.map(r => [r.id, r.part, r.text, placeholdersOf(r.text), r.note || '', ''])].map(r => r.map(field).join(',')).join('\r\n') + '\r\n';
export const build = () => csvFrom(rowsFrom(JSON.parse(readFileSync(JSON_FILE, 'utf8'))));

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = build();
  const n = out.split('\r\n').length - 2;
  if (process.argv.includes('--check')) {
    if (!existsSync(CSV_FILE) || readFileSync(CSV_FILE, 'utf8') !== out) { console.log('- TALLY-QUESTIONS.csv does not match questions.json: run node tally/tools/translation-doc.mjs'); process.exitCode = 1; }
    else console.log(`translation sheet: ${n} rows; the file matches`);
  } else { writeFileSync(CSV_FILE, out); console.log(`translation sheet written: ${n} rows`); }
}
