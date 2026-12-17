#!/usr/bin/env node
// One-pager sheets: for each example in specs.mjs, runs Tally's engine and figure code on the stored real data and writes
// tally/source/web/one-pagers/<id>.json and <id>.svg, then index.json. Run in tally/: node tools/one-pagers/make.mjs [id ...]
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { SPECS } from './specs.mjs';
import { buildSheet, write, OUT } from './sheet.mjs';

const want = process.argv.slice(2), ids = want.length ? want : Object.keys(SPECS);
for (const id of ids) {
  if (!SPECS[id]) throw new Error('no example for ' + id);
  write(id, await buildSheet(id, SPECS[id]));
  console.log('made', id);
}
const all = fs.readdirSync(OUT).filter(f => f.endsWith('.json') && f !== 'index.json').map(f => f.replace(/\.json$/, '')).sort();
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(all.map(id => ({ id, test: JSON.parse(fs.readFileSync(path.join(OUT, id + '.json'), 'utf8')).test })), null, 1) + '\n');
console.log(all.length + ' sheets');
