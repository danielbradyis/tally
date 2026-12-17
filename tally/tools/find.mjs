#!/usr/bin/env node
// Find a topic in Tally's records before saying it is missing.
// Usage: node tally/tools/find.mjs <word> [more words] [--all]
// All words must appear on the line (case-insensitive). Quote a phrase.
// Env FIND_ROOT overrides the repository root (used by tests).
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.FIND_ROOT || join(here, '..', '..');
const CUT = 200;

// name, paths (files or folders, relative to root), file-name search, cap, newest first
const PLACES = [
  { name: 'scope page and history', paths: ['tally/docs/TALLY-STATS-SCOPE-2026-11-22.md', 'tally/docs/TALLY-STATS-SCOPE-HISTORY.md'], cap: 15 },
  { name: 'JOB-LOG', paths: ['tally/docs/JOB-LOG.md'], cap: 15 },
  { name: 'STATS-LIST', paths: ['tally/docs/STATS-LIST.md'], cap: 15 },
  { name: 'research', paths: ['tally/docs/research'], names: true, cap: 15, dated: true },
  { name: 'jobs', paths: ['tally/docs/jobs'], names: true, cap: 15, dated: true },
  { name: 'design/raw (Daniel\'s words)', paths: ['tally/docs/design/raw'], names: true, cap: 15, dated: true },
  { name: 'MISTAKES', paths: ['tally/docs/MISTAKES.md', 'tally/docs/MISTAKES-ARCHIVE-2026-11.md'], cap: 15, dated: true },
  { name: 'code', paths: ['tally/engine', 'tally/source/web', 'tally/tests', 'tally/tools/session-tester', 'tally/docs/design', 'tally/prototype'], names: true, cap: 8 },
];

const args = process.argv.slice(2);
const showAll = args.includes('--all');
const words = args.filter((a) => a !== '--all').map((w) => w.toLowerCase()).filter(Boolean);
if (!words.length) {
  console.error('Usage: node tally/tools/find.mjs <word> [more words] [--all]');
  process.exit(2);
}

function cut(s) {
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > CUT ? s.slice(0, CUT - 3) + '...' : s;
}

function walk(abs, out) {
  let st;
  try { st = statSync(abs); } catch { return; }
  if (st.isFile()) { out.push(abs); return; }
  if (!st.isDirectory()) return;
  for (const n of readdirSync(abs)) {
    if (n === 'node_modules' || n === '.git' || n === 'target' || n === 'dist') continue;
    walk(join(abs, n), out);
  }
}

function contentHits(paths) {
  let out = '';
  try {
    out = execFileSync('git', ['grep', '--no-index', '--exclude-standard', '-n', '-I', '-i', '-F', '-e', words[0], '--', ...paths],
      { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) {
    if (e.status === 1) return [];
    if (typeof e.stdout === 'string') out = e.stdout; else return [];
  }
  const hits = [];
  for (const l of out.split('\n')) {
    const m = /^(.*?):(\d+):(.*)$/.exec(l);
    if (!m) continue;
    const low = m[3].toLowerCase();
    if (words.every((w) => low.includes(w))) hits.push({ file: m[1], line: +m[2], text: m[3] });
  }
  return hits;
}

const searched = [];
let total = 0;
for (const p of PLACES) {
  searched.push(p.name);
  let rows = contentHits(p.paths).map((h) => `${h.file}:${h.line}: ${cut(h.text)}`);
  const fileKey = (r) => r.split(':')[0];
  if (p.names) {
    const files = [];
    for (const f of p.paths) walk(join(ROOT, f), files);
    for (const f of files) {
      const rel = relative(ROOT, f).split('\\').join('/');
      const base = rel.toLowerCase();
      if (words.every((w) => base.includes(w))) rows.push(`${rel}: (file name)`);
    }
  }
  // keep content order by line within file; sort files newest first when dated
  const idx = new Map(rows.map((r, i) => [r, i]));
  if (p.dated) rows.sort((a, b) => (fileKey(a) < fileKey(b) ? 1 : fileKey(a) > fileKey(b) ? -1 : idx.get(a) - idx.get(b)));
  rows = [...new Set(rows)];
  if (!rows.length) continue;
  total += rows.length;
  console.log(`== ${p.name}: ${rows.length} match${rows.length === 1 ? '' : 'es'}`);
  const shown = showAll ? rows : rows.slice(0, p.cap);
  for (const r of shown) console.log(r);
  if (shown.length < rows.length) console.log(`... ${rows.length - shown.length} more, add --all`);
}
if (!total) console.log(`none found in: ${searched.join('; ')}`);
else console.log(`Places searched: ${searched.join('; ')}`);
