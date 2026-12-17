// Weekly check (Daniel, 30 Nov 2026): runs lost-work.mjs and logged-commits.mjs, compares with what is listed or archived, fails only on something new.
// Run from the repository root after fetching all branches: node tally/tools/weekly-check.mjs (writes a report to stdout; exit 1 = fail).
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

export const KNOWN_MISSING = ['ffa2f6074', 'fa3287bb', 'ed25519'];

// Branches whose "tally code" line is non-empty: the row is followed by an indented "    code: ..." line.
export function parseLostWork(text) {
  const out = []; let cur = null;
  for (const line of String(text).split('\n')) {
    if (/^\s+code: /.test(line)) { if (cur) out.push(cur); cur = null; continue; }
    const p = line.split(' | ');
    cur = p.length >= 6 && /tally code (\d+)$/.test(p[5]) ? p[0].trim() : null;
  }
  return out;
}

// Rows of the "## Unmerged branches" table in the scope page: first column, without backticks.
export function parseListed(scopeText) {
  const lines = String(scopeText).split('\n');
  const i = lines.findIndex(l => /^## Unmerged branches\s*$/.test(l));
  if (i < 0) return [];
  const out = [];
  for (const l of lines.slice(i + 1)) {
    if (/^## /.test(l)) break;
    const m = l.match(/^\|\s*`?([^|`\s]+)`?\s*\|/);
    if (m && m[1] !== 'Branch' && !/^-+$/.test(m[1])) out.push(m[1]);
  }
  return out;
}

// Lines after the "hashes named ..." summary: "<hash> | <file> | <line>".
export function parseMissing(text) {
  const out = [];
  for (const l of String(text).split('\n')) {
    if (/^hashes named /.test(l)) continue;
    const m = l.match(/^([0-9a-f]{7,40}) \| /); if (m) out.push(m[1]);
  }
  return out;
}

export function isKnown(hash, known = KNOWN_MISSING) {
  return known.some(k => hash.startsWith(k) || k.startsWith(hash));
}

export function decide({ lostBranches, listed, archived, missing, known = KNOWN_MISSING }) {
  const newLost = lostBranches.filter(b => !listed.includes(b) && !archived.includes(b));
  const newMissing = missing.filter(h => !isKnown(h, known));
  return { newLost, newMissing, fail: newLost.length > 0 || newMissing.length > 0 };
}

export function report(r, lostText, loggedText) {
  const L = [];
  L.push('# Weekly check: ' + (r.fail ? 'FAIL' : 'pass'), '');
  if (r.newLost.length) L.push('Branches with Tally code not on main, not listed in the scope page and not archived:', ...r.newLost.map(b => '- ' + b), '');
  if (r.newMissing.length) L.push('Commit hashes named in the logs but not found on GitHub (other than the known three):', ...r.newMissing.map(h => '- ' + h), '');
  if (!r.fail) L.push('Nothing new.', '');
  L.push('## lost-work.mjs', '```', String(lostText).trim(), '```', '', '## logged-commits.mjs', '```', String(loggedText).trim(), '```');
  return L.join('\n');
}

function main() {
  const run = s => execFileSync('node', [s], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const lostText = run('tally/tools/lost-work.mjs');
  const loggedText = run('tally/tools/logged-commits.mjs');
  const scope = readFileSync('tally/docs/TALLY-STATS-SCOPE-2026-11-22.md', 'utf8');
  const lostBranches = parseLostWork(lostText);
  const listed = parseListed(scope);
  const archived = lostBranches.filter(b => existsSync('docs/archive/branches/' + b));
  const r = decide({ lostBranches, listed, archived, missing: parseMissing(loggedText) });
  console.log(report(r, lostText, loggedText));
  process.exit(r.fail ? 1 : 0);
}
import { fileURLToPath } from 'node:url';
if (process.argv[1] === fileURLToPath(import.meta.url)) main();
