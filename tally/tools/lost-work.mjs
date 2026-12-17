// Lost-work check (Daniel, 30 Nov 2026, raw/2026-11-30-daniel-commit-lost-work-rule-why-plan.txt). Free: no AI.
// Run from the repository root after `git fetch origin '+refs/heads/*:refs/remotes/origin/*'`: node tally/tools/lost-work.mjs
// For every remote branch not merged into origin/main: for each file the branch changed (vs merge-base),
// is the branch's exact version of that file anywhere in main's history? If not, it is work main never had.
import { execFileSync as x } from 'node:child_process';
const g = (...a) => x('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
// every blob main ever had, by path
const mainBlobs = new Set();
for (const line of g('log', '--format=', '--raw', '--no-renames', '--no-abbrev', 'origin/main').split('\n')) {
  const m = line.match(/^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) \w+\t(.+)$/); if (m) mainBlobs.add(m[1]);
}
const branches = g('branch', '-r', '--no-merged', 'origin/main').split('\n').map(s => s.trim()).filter(b => b && !b.includes('->'));
const rows = [];
for (const b of branches) {
  let base; try { base = g('merge-base', 'origin/main', b); } catch { rows.push({ b: b.replace('origin/', ''), date: g('log', '-1', '--format=%cs', b), files: 0, lost: ['(no shared history with main)'] }); continue; }
  const files = g('diff', '--name-status', '--no-renames', base, b).split('\n').filter(Boolean).map(l => l.split('\t'));
  const lost = [];
  for (const [st, f] of files) {
    if (st === 'D') continue;
    let blob; try { blob = g('rev-parse', b + ':' + f); } catch { continue; }
    if (!mainBlobs.has(blob)) lost.push(f);
  }
  const date = g('log', '-1', '--format=%cs', b);
  rows.push({ b: b.replace('origin/', ''), date, files: files.length, lost });
}
rows.sort((a, z) => z.lost.length - a.lost.length);
for (const r of rows) {
  const tally = r.lost.filter(f => f.startsWith('tally/'));
  const code = r.lost.filter(f => /^tally\/(engine|source|tools|tests|src-tauri|seal|audit)\//.test(f));
  console.log([r.b, r.date, 'changed ' + r.files, 'not on main ' + r.lost.length, 'tally ' + tally.length, 'tally code ' + code.length].join(' | '));
  if (code.length) console.log('    code: ' + code.slice(0, 12).join(', ') + (code.length > 12 ? ' ...' : ''));
}
