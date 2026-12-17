// Job plan-novice D6 (10 Dec 2026): the coverage table in engine/results/README.md lists every design the Plan can describe with its
// sizing function, its reference and its walk. A design with no row, or any empty cell, fails. The Walk cell holds the name of the
// test that walks it: "novice walk: <design>" (tests/plan-novice-walk-page.test.mjs) or "field walk: <name>" (plan-novice-field-page.test.mjs).
// Header: | Design | Sizing function | Reference | Walk |    Lanes L3a and L3b add their rows. NOT in `npm test` until all rows exist.
// Run from tally/: node --test tests/plan-coverage-table.test.mjs     MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES, WALKS } from './plan-novice-walks.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const md = fs.readFileSync(path.join(here, '..', 'engine', 'results', 'README.md'), 'utf8').split('\n');

test('coverage table: every design has a sizing function, a reference and a walk', () => {
  const h = md.findIndex(l => /^\|\s*Design\s*\|\s*Sizing function\s*\|\s*Reference\s*\|\s*Walk\s*\|\s*$/.test(l));
  assert.ok(h >= 0, '[L3a/L3b] engine/results/README.md has no coverage table with the header | Design | Sizing function | Reference | Walk |');
  const rows = [];
  for (let i = h + 2; i < md.length && /^\|/.test(md[i]); i++) rows.push(md[i].split('|').slice(1, -1).map(c => c.trim()));
  const byDesign = new Map(rows.map(r => [r[0].replace(/`/g, ''), r]));
  const f = [];
  for (const fam of FAMILIES) {
    const r = byDesign.get(fam.design);
    if (!r) { f.push(`[${fam.lane}] no row for design "${fam.design}"`); continue; }
    ['Design', 'Sizing function', 'Reference', 'Walk'].forEach((n, i) => { if (!r[i]) f.push(`[${fam.lane}] ${fam.design}: empty "${n}" cell`); });
    const names = [`novice walk: ${fam.design}`].concat(WALKS.filter(w => w.design === fam.design).map(w => 'field walk: ' + w.name));
    if (r[3] && !names.some(n => r[3].includes(n))) f.push(`[L6] ${fam.design}: the Walk cell "${r[3]}" names none of ${JSON.stringify(names)}`);
  }
  assert.deepEqual(f, [], f.join('\n'));
});
