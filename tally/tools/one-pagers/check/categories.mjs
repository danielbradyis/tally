#!/usr/bin/env node
// Passes the rows and the engine's numbers of the catslope and clusteredcat sheets (the CSV tools/one-pagers/specs.mjs builds, checked against the SHA-256 the sheet
// stores) to categories.py, the independent Python check. Run from tally/: node tools/one-pagers/check/categories.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SPECS } from '../specs.mjs';
import { readCsv, runSpec } from '../lib.mjs';
import { sha, OUT } from '../sheet.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), out = {};
/* each sheet's columns: unit, group, (time,) category */
const COLS = { catslope: ['u', 'g', 't', 'y'], clusteredcat: ['x', 'u', 'g', 'y'] };
for (const [id, keys] of Object.entries(COLS)) {
  if (!SPECS[id] || !fs.existsSync(path.join(OUT, id + '.json'))) continue;
  const csv = SPECS[id].spec.csv, stored = JSON.parse(fs.readFileSync(path.join(OUT, id + '.json'), 'utf8')).example.dataSha;
  if (sha(csv) !== stored) throw new Error(id + ': the rows are not the ones the sheet was made from');
  /* the engine's numbers for those rows, run again (the stored record keeps only the top levels of the result) */
  const r = await runSpec(SPECS[id].spec), e = r.primary;
  out[id] = { rows: readCsv(csv).map(q => Object.fromEntries(Object.values(q).map((v, j) => [keys[j], v]))),
    engine: { groups: e.groups.map(g => g.name), levels: e.levels, p: e.test.p, contrasts: e.effect.contrasts.map(c => ({ of: c.of, estimate: c.estimate, df: c.df, ci: c.ci, p: c.p, pHolm: c.pHolm })) } };
}
try { process.stdout.write(execFileSync('python3', [path.join(here, 'categories.py')], { input: JSON.stringify(out), stdio: ['pipe', 'pipe', 'ignore'] }).toString()); }
catch (err) { process.stdout.write(String(err.stdout || '')); process.exit(1); }
