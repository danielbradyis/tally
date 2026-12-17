// Checks tally/docs/design/2026-11-06 Universal facts.md against the test coverage file.
// Run from the repository root or from tally/: node tally/tools/universal-facts-check.mjs
// 1. Every coverage row (1 to 93) is in the route table, with the same name, and names at least one fact.
// 2. Every fact named on a route exists; every fact is on a route or in the "reporting and words only" list, not both.
// 3. Every gap question of the coverage file (section 4) is held by an existing fact.
// 4. The common wording and the answers use no statistics word, no field noun and no example in brackets;
//    every slot they use is defined in section 3.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const doc = read('tally/docs/design/2026-11-06 Universal facts.md');
const cov = read('tally/docs/design/2026-11-05 Test coverage.md');
const problems = [];
const cells = line => line.split('|').slice(1, -1).map(c => c.trim());

// The facts: rows of the eight group tables (8 columns, id U<n>).
const facts = new Map();
for (const line of doc.split('\n')) {
  const c = line.startsWith('| U') ? cells(line) : null;
  if (!c || !/^U\d+[a-z]?$/.test(c[0])) continue;
  if (c.length !== 8) problems.push(`${c[0]}: ${c.length} columns, expected 8`);
  if (facts.has(c[0])) problems.push(`${c[0]} appears twice`);
  facts.set(c[0], { fact: c[1], stat: c[2], common: c[3], answers: c[4] });
}

// Macros and the reporting list.
const macros = {};
for (const m of doc.matchAll(/^- \*\*`(\w+)`\*\* = (.+)$/gm)) macros[m[1]] = m[2].split(',').map(s => s.trim());
const expand = list => list.flatMap(x => macros[x] || [x]);
const repLine = doc.match(/^Reporting and words only[^:]*:([\s\S]*?)\n\n/m);
const reporting = repLine ? repLine[1].match(/U\d+[a-z]?/g) || [] : (problems.push('no "Reporting and words only" list'), []);

// 1 and 2: routes.
const covNames = {};
for (const line of cov.split('\n')) { const m = line.match(/^\| (\d+) \| ([^|]+) \|/); if (m) covNames[m[1]] = m[2].trim(); }
const onRoute = new Set(), seenRows = new Set();
for (const line of doc.split('\n')) {
  const m = line.match(/^\| (\d+) \| /); if (!m) continue;
  const [row, name, by] = cells(line);
  seenRows.add(row);
  if (covNames[row] !== name) problems.push(`route ${row}: name differs from the coverage file`);
  const ids = expand(by.split(',').map(s => s.trim()).filter(Boolean));
  if (!ids.length) problems.push(`route ${row}: no fact decides it`);
  for (const id of ids) { if (!facts.has(id)) problems.push(`route ${row}: ${id} is not a fact`); onRoute.add(id); }
}
for (const row of Object.keys(covNames)) if (!seenRows.has(row)) problems.push(`coverage row ${row} has no route`);
for (const id of facts.keys()) {
  const r = reporting.includes(id);
  if (!onRoute.has(id) && !r) problems.push(`${id} is on no route and not listed as reporting`);
  if (onRoute.has(id) && r) problems.push(`${id} is on a route and also listed as reporting only`);
}
for (const id of reporting) if (!facts.has(id)) problems.push(`reporting list: ${id} is not a fact`);

// 3: gap questions.
const gaps = [...cov.matchAll(/^\| (G\d+[ab]?) \|/gm)].map(m => m[1]);
const held = {};
for (const m of doc.matchAll(/^\| (G\d+[ab]?) \| ([^|]+) \|$/gm)) held[m[1]] = m[2].match(/U\d+[a-z]?/g) || [];
for (const g of gaps) {
  if (!held[g] || !held[g].length) problems.push(`gap ${g} is held by no fact`);
  else for (const id of held[g]) if (!facts.has(id)) problems.push(`gap ${g}: ${id} is not a fact`);
}

// 4: wording.
const slotSec = doc.slice(doc.indexOf('## 3. Words for sentences'), doc.indexOf('## 4. Open'));
const slots = new Set([...slotSec.matchAll(/\{([a-z0-9-]+)\}/g)].map(m => m[1]));
const BANNED = /\b(group|groups|control|unit|units|compare|comparing|comparison|sample size|variable|factor|design|hypothesis|test|tests|statistic\w*|normal|significan\w*|outcome|kind|what counts as one|experimental unit|batch|batches|replicate\w*)\b/i;
const FIELD = /\b(mouse|mice|rat|rats|cage|cages|diet|diets|chow|fly|flies|larva\w*|plant|plants|patient\w*|student\w*|classroom|catalyst\w*|cholesterol|litter|litters|tank|vial|wells|pot|pots)\b/i;
for (const [id, f] of facts) {
  for (const [col, text] of [['common wording', f.common], ['answers', f.answers]]) {
    const bare = text.replace(/\{[a-z0-9-]+\}/g, 'X');
    const b = bare.match(BANNED); if (b) problems.push(`${id} ${col}: statistics word "${b[0]}"`);
    const n = bare.match(FIELD); if (n) problems.push(`${id} ${col}: field noun "${n[0]}"`);
    if (/\[/.test(text)) problems.push(`${id} ${col}: an example in brackets`);
    for (const m of text.matchAll(/\{([a-z0-9-]+)\}/g)) if (!slots.has(m[1])) problems.push(`${id} ${col}: slot {${m[1]}} is not defined`);
  }
  const n = f.fact.replace(/\{[a-z0-9-]+\}/g, 'X').match(FIELD); if (n) problems.push(`${id} fact: field noun "${n[0]}"`);
}

if (problems.length) { console.error(problems.map(p => '  ' + p).join('\n')); console.error(`${problems.length} problem(s)`); process.exit(1); }
console.log(`universal facts: ${facts.size} facts, ${seenRows.size} of ${Object.keys(covNames).length} coverage rows reached, ${gaps.length} gap questions held, ${slots.size} slots; no problems`);
