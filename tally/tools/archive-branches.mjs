// Archive copy of unmerged branches (Daniel, 30 Nov 2026, raw/2026-11-30-daniel-what-stops-wrong-deletes-*.txt).
// Copies every file whose exact version main never had, from every remote branch not merged into main, to
// docs/archive/branches/<branch>/<path>.archived. It only ADDS files: it refuses to run if the archive folder
// already holds a file it would write, and `--verify` fails unless the change against origin/main is added files
// under docs/archive/branches/ and nothing else (no file modified, renamed or deleted anywhere).
// Run from the repository root after: git fetch origin '+refs/heads/*:refs/remotes/origin/*'
//   node tally/tools/archive-branches.mjs [--skip=branch,branch]   then   node tally/tools/archive-branches.mjs --verify
import { execFileSync as x } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const ROOT = 'docs/archive/branches';
const SCOPE = 'tally/docs/TALLY-STATS-SCOPE-2026-11-22.md';
const BLOCK = /never merge|gpl|licen[cs]e/i;
// Rows of the "## Unmerged branches" table (text of the scope page) whose line says never merge, GPL or licence:
// [{ branch, why }]. Pure: no git, no files. A row whose first cell is not a branch name (no spaces) is ignored.
export function blockedBranches(text) {
  const out = [];
  let inside = false;
  for (const line of String(text).split('\n')) {
    if (/^## /.test(line)) { inside = /^## Unmerged branches\b/.test(line); continue; }
    if (!inside || !line.startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map(c => c.trim());
    const branch = (cells[0] || '').replace(/`/g, '');
    if (!/^[\w./-]+$/.test(branch) || /^-+$/.test(branch) || branch === 'Branch') continue;
    const m = BLOCK.exec(line);
    if (m) out.push({ branch, why: m[0] });
  }
  return out;
}
export function main() {
  const g = (...a) => x('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
  if (process.argv.includes('--verify')) {
    const bad = g('diff', '--name-status', '--no-renames', 'origin/main...HEAD').split('\n').filter(Boolean)
      .filter(l => { const [st, f] = l.split('\t'); return !(st === 'A' && f.startsWith(ROOT + '/') && f.endsWith('.archived')) && f !== 'tally/tools/archive-branches.mjs'; });
    const dirty = g('status', '--porcelain').split('\n').filter(Boolean).filter(l => !l.startsWith('?? ' + ROOT));
    if (bad.length || dirty.length) { console.error('REFUSED: changes outside the archive or not additions:\n' + [...bad, ...dirty].join('\n')); process.exit(1); }
    console.log('verify ok: only added files under ' + ROOT); process.exit(0);
  }
  const maxKB = Number(((process.argv.find(a => a.startsWith('--max-kb=')) || '').slice(9)) || 1024);
  const skip = new Set(((process.argv.find(a => a.startsWith('--skip=')) || '').slice(7)).split(',').filter(Boolean));
  let blocked = [];
  try { blocked = blockedBranches(readFileSync(SCOPE, 'utf8')); } catch (e) { console.error('REFUSED: cannot read ' + SCOPE + ' (run from the repository root): ' + e.message); process.exit(1); }
  for (const b of blocked) { skip.add(b.branch); console.log('skipped ' + b.branch + ' (scope page row says "' + b.why + '")'); }
  const mainBlobs = new Set();
  for (const line of g('log', '--format=', '--raw', '--no-renames', '--no-abbrev', 'origin/main').split('\n')) {
    const m = line.match(/^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) \w+\t(.+)$/); if (m) mainBlobs.add(m[1]);
  }
  const branches = g('branch', '-r', '--no-merged', 'origin/main').split('\n').map(s => s.trim()).filter(b => b && !b.includes('->')).filter(b => !skip.has(b.replace('origin/', '')));
  const plan = [];
  for (const b of branches) {
    let base; try { base = g('merge-base', 'origin/main', b); } catch { base = null; }
    const list = base ? g('diff', '--name-status', '--no-renames', base, b) : g('ls-tree', '-r', '--name-only', b).split('\n').map(f => 'A\t' + f).join('\n');
    for (const l of list.split('\n').filter(Boolean)) {
      const [st, f] = l.split('\t'); if (st === 'D') continue;
      let blob; try { blob = g('rev-parse', b + ':' + f); } catch { continue; }
      if (mainBlobs.has(blob)) continue;
      plan.push({ b: b.replace('origin/', ''), f, blob, to: join(ROOT, b.replace('origin/', ''), f + '.archived') });
    }
  }
  const clash = plan.filter(p => existsSync(p.to));
  if (clash.length) { console.error('REFUSED: would overwrite ' + clash.length + ' files, first: ' + clash[0].to); process.exit(1); }
  let bytes = 0; const big = [];
  for (const p of plan) {
    const size = Number(g('cat-file', '-s', p.blob)); if (size > maxKB * 1024) { big.push({ ...p, size }); p.big = true; continue; }
    const buf = x('git', ['cat-file', 'blob', p.blob], { maxBuffer: 1 << 28 });
    bytes += buf.length; mkdirSync(dirname(p.to), { recursive: true }); writeFileSync(p.to, buf, { flag: 'wx' });
  }
  const idx = ['# Archive of unmerged branches', '', 'Made by `tally/tools/archive-branches.mjs` on ' + new Date().toISOString().slice(0, 10) + ' from GitHub branches not merged into main. Each file is a copy of a version main never had, with `.archived` added so no tool runs or builds it. Nothing here is used by any program.', '', '| branch | file | blob |', '|---|---|---|', ...plan.filter(p => !p.big).map(p => `| ${p.b} | ${p.f} | ${p.blob.slice(0, 10)} |`), '', '## Not copied: larger than ' + maxKB + ' KB (built pages and pictures); still on their branch, by blob id', '', '| branch | file | blob | KB |', '|---|---|---|---|', ...big.map(p => `| ${p.b} | ${p.f} | ${p.blob} | ${Math.round(p.size / 1024)} |`)].join('\n') + '\n';
  writeFileSync(join(ROOT, 'INDEX.md.archived'), idx, { flag: 'wx' });
  console.log('archived', plan.length - big.length, 'files; listed only (too large):', big.length, '; from', 'files from', new Set(plan.map(p => p.b)).size, 'branches,', Math.round(bytes / 1024), 'KB');
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
