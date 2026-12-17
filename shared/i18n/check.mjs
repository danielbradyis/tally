// Checks a program's language files against the communal terms in shared/i18n/terms/.
//
// A communal term must read the same in every program (office/i18n/glossary.md). This reports three things:
//   drift   the program translates a communal term differently from the store
//   missing the program shows a communal term but has not translated it, while the store has a translation
//   unused  nothing to do: the program does not show that term
//
//   node shared/i18n/check.mjs gloss            report
//   node shared/i18n/check.mjs gloss --adopt    take the store's wording into the program's files
//
// It never changes the store. The store is changed by a log entry in office/i18n/log.md, and programs follow.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TERMS = path.join(ROOT, 'shared', 'i18n', 'terms');
const id = process.argv[2];
const adopt = process.argv.includes('--adopt');
if (!id) { console.error('usage: node shared/i18n/check.mjs <program id> [--adopt]'); process.exit(2); }

const dir = [path.join(ROOT, id, 'source', 'i18n'), path.join(ROOT, id, 'i18n')].find(d => fs.existsSync(d));
if (!dir) { console.log(`${id} has no language files yet: nothing to check.`); process.exit(0); }

const SKIP = new Set(['en.json', 'notes.json', 'not-shown.json']);
const en = JSON.parse(fs.readFileSync(path.join(dir, 'en.json'), 'utf8'));
const shows = new Set(Object.keys(en.strings || {}));          // the English strings this program actually shows
const terms = JSON.parse(fs.readFileSync(path.join(TERMS, 'en.json'), 'utf8')).terms;
const shared = Object.keys(terms).filter(k => shows.has(k));   // communal terms this program shows

let drift = 0, missing = 0, changed = 0;
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json') && !SKIP.has(f)).sort()) {
  const storePath = path.join(TERMS, f);
  if (!fs.existsSync(storePath)) continue;                     // a language the store does not have yet
  const store = JSON.parse(fs.readFileSync(storePath, 'utf8')).strings || {};
  const p = path.join(dir, f);
  const doc = JSON.parse(fs.readFileSync(p, 'utf8'));
  const mine = doc.strings || {};
  const lines = [];
  let touched = false;
  for (const k of shared) {
    if (!(k in store)) continue;
    if (!(k in mine) || !mine[k]) {
      missing++; lines.push(`    missing ${JSON.stringify(k)} -> ${JSON.stringify(store[k])}`);
      if (adopt) { mine[k] = store[k]; touched = true; }
    } else if (mine[k] !== store[k]) {
      drift++; lines.push(`    drift   ${JSON.stringify(k)}: this program ${JSON.stringify(mine[k])}, store ${JSON.stringify(store[k])}`);
      if (adopt) { mine[k] = store[k]; touched = true; }
    }
  }
  if (lines.length) console.log(`  ${f}\n` + lines.join('\n'));
  if (touched) {
    doc.strings = mine;
    fs.writeFileSync(p, JSON.stringify(doc, null, 1) + '\n');
    changed++;
  }
}

console.log(`\n${id}: shows ${shared.length} of ${Object.keys(terms).length} communal terms.`);
console.log(`drift ${drift}, missing ${missing}.`);
if (adopt) console.log(`${changed} language files updated. Rebuild the program and run its language test.`);
else if (drift + missing) console.log('Run again with --adopt to take the store\'s wording, or change the store by a log entry if the program is right.');
else console.log('Every communal term matches the store.');
process.exitCode = (!adopt && (drift + missing)) ? 1 : 0;
