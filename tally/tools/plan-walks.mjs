// Job plan-novice, lane L6b: runs every novice walk (D1, one per design family) and every field walk (D2) in parallel processes.
// Run from tally/ after node build.mjs:  node tools/plan-walks.mjs [--jobs 4] [--only text] [--d1] [--d2]
// Each walk is one `node --test` process with WALK_ONLY set; the report lists pass or fail per walk with its failure lines
// (each already tagged with the owning lane). Exit code 1 when any walk fails. With --jobs 4 the 46 walks take about 12 minutes.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAMILIES, WALKS } from '../tests/plan-novice-walks.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const jobs = Math.max(1, Number(arg('--jobs', 4)) || 4), only = arg('--only', '');
const wantD1 = !process.argv.includes('--d2') || process.argv.includes('--d1'), wantD2 = !process.argv.includes('--d1') || process.argv.includes('--d2');
const queue = [];
if (wantD1) for (const f of FAMILIES) queue.push({ kind: 'D1', name: f.design, file: 'tests/plan-novice-walk-page.test.mjs', only: f.design });
if (wantD2) for (const w of WALKS) queue.push({ kind: 'D2', name: w.name, file: 'tests/plan-novice-field-page.test.mjs', only: w.name });
const todo = queue.filter(q => !only || q.name.includes(only));
const results = [];
function run(q) {
  return new Promise(res => {
    const t0 = Date.now();
    const c = spawn(process.execPath, ['--test', q.file], { cwd: root, env: { ...process.env, WALK_ONLY: q.only } });
    let out = ''; c.stdout.on('data', d => out += d); c.stderr.on('data', d => out += d);
    c.on('close', code => {
      const lines = out.split('\n').filter(l => /^\s+\[L\d\w*\]|^\s+\+\s+'\[L|page errors|ERR_/.test(l) && !/^\s+\+\s/.test(l)).map(l => l.trim());
      const r = { ...q, pass: code === 0, secs: Math.round((Date.now() - t0) / 1000), failures: [...new Set(lines)] };
      results.push(r); console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.kind} ${r.name} (${r.secs}s)`); res(r);
    });
  });
}
const pool = Array.from({ length: jobs }, async () => { while (todo.length) await run(todo.shift()); });
const t0 = Date.now(); await Promise.all(pool);
console.log(`\n${results.filter(r => r.pass).length}/${results.length} passed in ${Math.round((Date.now() - t0) / 60000 * 10) / 10} min\n`);
for (const r of results.filter(r => !r.pass)) { console.log(`FAIL ${r.kind} ${r.name}`); for (const l of r.failures) console.log('   ' + l); }
process.exit(results.every(r => r.pass) ? 0 : 1);
