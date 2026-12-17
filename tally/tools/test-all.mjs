// Runs EVERY segment of `npm test` in tally/, even after one fails (Daniel, 1 Dec 2026: "no point in logging mistakes ...
// come forward with a solution"). Cause: package.json's "test" is 17 segments joined with &&, so the first failing
// segment hides every later one; on 1 Dec the manager reported "10 failures" for chooser-a while 10 more, in later
// segments, had never run. Use this for every "full npm test" claim and the merge gate (TALLY-RULES, Jobs 8).
//   node tally/tools/test-all.mjs [--dir <tally folder>] [--list]
// Prints one line per segment (tests, pass, fail), then every failing test name; exit 1 if any test fails or any
// segment fails to run. MIT License, Copyright (c) 2026 Daniel Brady.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export function segmentsOf(script) {
  return String(script || '').split(/\s+&&\s+/).map((s) => s.trim()).filter(Boolean);
}

export function parseTap(out) {
  const n = (k) => { const m = new RegExp('^# ' + k + ' (\\d+)', 'm').exec(out); return m ? Number(m[1]) : null; };
  const failed = [...out.matchAll(/^\s*not ok \d+ - (.*)$/gm)].map((m) => m[1].trim());
  return { tests: n('tests'), pass: n('pass'), fail: n('fail'), failed };
}

function main(argv) {
  let dir = process.cwd();
  const i = argv.indexOf('--dir');
  if (i >= 0) dir = path.resolve(argv[i + 1]);
  if (fs.existsSync(path.join(dir, 'tally', 'package.json')) && !fs.existsSync(path.join(dir, 'package.json'))) dir = path.join(dir, 'tally');
  const script = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).scripts.test;
  const segs = segmentsOf(script);
  if (argv.includes('--list')) { segs.forEach((s, k) => console.log(`${k + 1}. ${s.slice(0, 150)}`)); return 0; }
  let bad = 0, tests = 0, pass = 0, fail = 0; const all = [];
  segs.forEach((seg, k) => {
    const r = spawnSync('sh', ['-c', seg], { cwd: dir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    const t = parseTap((r.stdout || '') + '\n' + (r.stderr || ''));
    const ran = t.tests !== null;
    if (r.status !== 0 && t.fail === 0) bad++;   // a check or build with no test summary is fine when it exits 0
    tests += t.tests || 0; pass += t.pass || 0; fail += t.fail || 0;
    console.log(`segment ${k + 1}/${segs.length}: ${ran ? `${t.tests} tests, ${t.pass} pass, ${t.fail} fail` : 'no test summary (a check or build)'}${r.status === 0 ? '' : ` (exit ${r.status})`}`);
    t.failed.forEach((n) => all.push(`segment ${k + 1}: ${n}`));
  });
  all.forEach((l) => console.log('FAILED ' + l));
  console.log(`TOTAL ${tests} tests, ${pass} pass, ${fail} fail; segments that exited non-zero without a failed test: ${bad}`);
  return fail || bad ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main(process.argv.slice(2)));
