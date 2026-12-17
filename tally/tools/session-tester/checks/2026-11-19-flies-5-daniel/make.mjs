// Remakes the made-up dataset of Daniel's fly study (test/flies-5-daniel.json) from the stored spec, runs the tester's
// analysis on it, and writes data.csv (one row per fly) and tester.json (the tester's numbers) for check.py.
// Run from tally/: node tools/session-tester/checks/2026-11-19-flies-5-daniel/make.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from '../../test/load.mjs';
const here = import.meta.dirname, { D, A } = load();
const c = JSON.parse(readFileSync(resolve(here, 'context.json'), 'utf8'));
const ds = D.makeSeveral(c.spec), r = A.runSeveral(ds, c.sides, c.choice.family, c.f2);
writeFileSync(resolve(here, 'data.csv'), [ds.columns.join(','), ...ds.rows.map(x => x.join(','))].join('\n') + '\n');
writeFileSync(resolve(here, 'tester.json'), JSON.stringify(r.lines, null, 1));
console.log(ds.rows.length, 'rows;', r.ok ? 'analysis ok' : r.message);
