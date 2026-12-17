// Seeds the communal term store in shared/i18n/terms/ from Gloss's 37 language files.
//
// Gloss is the only program with translations today, so its reviewed wording is the starting point for every other
// program. Nothing is taken out of Gloss: this copies, so Gloss keeps building exactly as it does now
// (office/i18n/glossary.md, "Later: ... these tables move to shared/i18n/terms/<code>.json").
//
//   node shared/i18n/seed-from-gloss.mjs          say what would be written
//   node shared/i18n/seed-from-gloss.mjs --write  write the files
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FROM = path.join(ROOT, 'gloss', 'source', 'i18n');
const OUT = path.join(ROOT, 'shared', 'i18n', 'terms');
const write = process.argv.includes('--write');

// Only words any Oscail program could show. Anything that names a program, or belongs to one program's subject
// (a PDF, a plasmid, a spreadsheet), stays in that program's own files. Keys are the exact English strings.
const TERMS = {
  'Actions': ['Open', 'Save', 'Save copy', 'Cancel', 'Close', 'Delete', 'Remove', 'Copy', 'Undo', 'Redo', 'Reply',
    'Stop', 'Select', 'Done', 'Discard', 'Go back', 'Save anyway', 'Save changes?', 'Close without saving',
    'Save & close', 'Remove from list', 'Delete reply', 'Replace it with mine'],
  'Interface': ['Settings', 'Shortcuts and tips', 'More', 'Recent', 'All', 'Text', 'Yes', 'No', 'or', 'Languages',
    'More languages…', 'On this computer', 'Group name', 'Group options'],
  'Messages': ['Information', 'Warning', 'Error', 'No matches', 'Searching…', 'Press Enter to search', 'Saving…',
    'Saved ', 'Save failed: ', 'Export failed: ', 'Opening ', 'Could not open ', 'Could not remove ',
    'Could not add ', 'Downloading ', 'All changes saved', 'Unsaved changes inside', 'No messages yet.',
    'unknown error', 'storage error', 'limit reached', 'done', 'opened', 'failed', 'refused: offline'],
  'Key names': ['Key name: Ctrl', 'Key name: Shift', 'Key name: Alt', 'Key name: Esc', 'Key name: Enter',
    'Key name: Delete', 'Key name: Tab', 'Key name: Left', 'Key name: Right', 'Key name: Up', 'Key name: Down',
    'Key name: Click', 'Key name: Double-click', 'Key name: Triple-click', 'Key name: Drag',
    'Key name: Mouse wheel'],
  'Shapes': ['Rectangle', 'Rounded rectangle', 'Ellipse', 'Line', 'Triangle', 'Diamond', 'Pentagon', 'Hexagon',
    'Star', 'Arrow', 'Double arrow', 'Right arrow', 'Left arrow', 'Up arrow', 'Down arrow', 'Speech bubble',
    'Thought bubble', 'Explosion bubble', 'Cloud', 'Callout', 'Heart', 'Tick', 'Cross'],
  'Lines': ['Solid line', 'Dotted line', 'Wavy line'],
  'Languages': ['English', 'German', 'Spanish', 'French', 'Italian', 'Portuguese', 'Dutch', 'Polish', 'Czech',
    'Slovak', 'Slovenian', 'Croatian', 'Serbian (Cyrillic)', 'Bulgarian', 'Romanian', 'Hungarian', 'Swedish',
    'Danish', 'Norwegian', 'Finnish', 'Icelandic', 'Estonian', 'Latvian', 'Lithuanian', 'Greek', 'Russian',
    'Ukrainian', 'Turkish', 'Irish', 'Welsh', 'Catalan', 'Basque', 'Galician', 'Latin', 'Chinese (simplified)',
    'Chinese (traditional)', 'Japanese', 'Korean', 'Arabic', 'Hebrew', 'Hindi', 'Bengali', 'Tamil', 'Vietnamese',
    'Thai', 'Indonesian', 'Malay'],
};

const en = JSON.parse(fs.readFileSync(path.join(FROM, 'en.json'), 'utf8'));
const notes = fs.existsSync(path.join(FROM, 'notes.json'))
  ? JSON.parse(fs.readFileSync(path.join(FROM, 'notes.json'), 'utf8')) : {};

const keys = [], missing = [], group = {};
for (const [g, list] of Object.entries(TERMS))
  for (const k of list) {
    if (!(k in en.strings)) { missing.push(`${g}: ${JSON.stringify(k)}`); continue; }
    keys.push(k); group[k] = g;
  }
if (missing.length) {
  console.error('These terms are not strings Gloss shows, so they cannot be seeded from it:\n  ' + missing.join('\n  '));
  console.error('\nFix the list, or add them by hand once a program uses them.');
  process.exit(1);
}

// English source: the term, its group, and the meaning note translators see
const enOut = {
  _meta: {
    what: 'Communal Oscail Office terms. Every program shows these, so they read the same everywhere.',
    rules: 'office/i18n/glossary.md. A term changes only by a log entry in office/i18n/log.md.',
    // No program is named in a shipped file: a published repository carries this folder and must name only its
    // own program. Where the words came from is recorded in office/i18n/log.md, which is never shipped.
    seeded: '2026-10-25, copied from the first Oscail program to be translated. See office/i18n/log.md.',
    count: keys.length,
  },
  terms: Object.fromEntries(keys.map(k => [k, {
    group: group[k],
    meaning: (notes[k] && (notes[k].meaning || notes[k].note)) || en.strings[k].meaning || '',
    kind: en.strings[k].kind || '',
  }])),
};

const files = { 'en.json': JSON.stringify(enOut, null, 1) + '\n' };
const SKIP = new Set(['en.json', 'notes.json', 'not-shown.json']);
const report = [];

for (const f of fs.readdirSync(FROM).filter(f => f.endsWith('.json') && !SKIP.has(f)).sort()) {
  const doc = JSON.parse(fs.readFileSync(path.join(FROM, f), 'utf8'));
  const strings = {};
  for (const k of keys) if (doc.strings && doc.strings[k]) strings[k] = doc.strings[k];
  files[f] = JSON.stringify({
    _meta: {
      ...doc._meta,
      count: Object.keys(strings).length,
      source: 'Seeded 2026-10-25 from the first Oscail program to be translated; status carried over from it.',
    },
    strings,
  }, null, 1) + '\n';
  report.push(`${f.padEnd(13)} ${String(Object.keys(strings).length).padStart(3)} of ${keys.length}  ${doc._meta?.status || 'unknown'}`);
}

console.log(`${keys.length} communal terms, ${report.length} languages\n`);
console.log(report.join('\n'));
if (write) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(OUT, n), t);
  console.log(`\nWritten to ${OUT}`);
} else {
  console.log('\nNothing written. Run again with --write.');
}
