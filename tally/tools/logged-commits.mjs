// Run from the repository root after fetching all branches: node tally/tools/logged-commits.mjs (Daniel, 30 Nov 2026). Hashes of exactly 17 characters are helper ids, not commits.
// Every commit hash named in the Tally records: does it exist on GitHub (any fetched branch)? Free, no AI.
import { execFileSync as x } from 'node:child_process';
const g = (...a) => x('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 });
const files = ['tally/docs/JOB-LOG.md', 'tally/docs/TALLY-STATS-SCOPE-2026-11-22.md', 'tally/docs/TALLY-STATS-SCOPE-HISTORY.md', 'tally/docs/log.md'];
const known = new Set(g('rev-list', '--all').split('\n').filter(Boolean));
const prefixes = [...known];
const seen = new Map();
for (const ref of ['origin/main', 'origin/claude/zealous-johnson-u6ggmc']) for (const f of files) {
  let t; try { t = g('show', ref + ':' + f); } catch { continue; }
  for (const line of t.split('\n')) for (const m of line.matchAll(/(?<![0-9a-zA-Z_\/.-])([0-9a-f]{7,40})(?![0-9a-zA-Z_])/g)) {
    const h = m[1]; if (!/[a-f]/.test(h) || !/[0-9]/.test(h)) continue;
    if (!seen.has(h)) seen.set(h, { f, line: line.slice(0, 160) });
  }
}
let ok = 0; const missing = [];
for (const [h, v] of seen) { if (h.length === 17) continue; if (prefixes.some(p => p.startsWith(h))) ok++; else missing.push([h, v]); }
console.log('hashes named', seen.size, 'found on GitHub', ok, 'not found', missing.length);
for (const [h, v] of missing) console.log(h, '|', v.f, '|', v.line);
