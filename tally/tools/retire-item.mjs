// Retire an open item without deleting it (Daniel, 26 Nov 2026: "What is your actual solution for nothing is deleted?",
// tally/docs/design/raw/2026-11-26-daniel-end-prompt-checks-retiring-what-is-nothing-deleted-solution-session_01UZiJV9wg1cKAq1VFCe634P.txt).
//   node tally/tools/retire-item.mjs Q<n> "<reason>"                 moves the item's exact line (and any indented lines under it)
//                                                                     from the scope page to the end of TALLY-STATS-SCOPE-HISTORY.md,
//                                                                     with one line naming the reason and the date
//   node tally/tools/retire-item.mjs Q<n> --mark Standing "<reason>"  (or --mark "For Daniel") keeps the item open with the mark after
//                                                                     its date and session part; the old line goes to the history first
// The pre-commit gate (tools/hooks/check-open-items.mjs) blocks a save that removes a Q line without its text in the history.
// Test: tally/tools/open-items.test.mjs. Plain Node, no dependencies. MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { DOCS, SCOPE, HISTORY, MARKS, markOf, prefixOf } from './open-items.mjs';

const today = () => new Date().toISOString().slice(0, 10);

// The item's lines: "- Qn: ..." plus the indented lines straight under it. Returns [start, end) or null.
function find(lines, q) {
  const i = lines.findIndex((l) => l.startsWith(`- ${q}:`));
  if (i < 0) return null;
  let j = i + 1; while (j < lines.length && /^\s+\S/.test(lines[j])) j++;
  return [i, j];
}
const append = (history, add) => history.replace(/\n*$/, '\n') + add.join('\n') + '\n';

export function retire(scopeText, historyText, q, reason, date = today()) {
  if (!/^Q\d+$/.test(q)) throw new Error('give the item as Q<n>, for example Q12');
  if (!reason || !reason.trim()) throw new Error('give the reason the item is retired');
  const lines = scopeText.split('\n'); const f = find(lines, q);
  if (!f) throw new Error(`${q} is not on the scope page`);
  const moved = lines.splice(f[0], f[1] - f[0]);
  return { scope: lines.join('\n'), history: append(historyText, [...moved, `  Retired ${date} (retire-item.mjs): ${reason.trim()}`]) };
}

export function mark(scopeText, historyText, q, which, reason, date = today()) {
  if (!MARKS.includes(which)) throw new Error('the mark is one of: ' + MARKS.join(', '));
  if (!reason || !reason.trim()) throw new Error('give the reason for the mark');
  const lines = scopeText.split('\n'); const f = find(lines, q);
  if (!f) throw new Error(`${q} is not on the scope page`);
  const old = lines[f[0]]; const unit = lines.slice(f[0], f[1]); // the item with its indented lines, as it was
  if (markOf(old)) throw new Error(`${q} is already marked "${markOf(old)}"`);
  const p = prefixOf(old);
  lines[f[0]] = old.slice(0, p.length) + which + '. ' + old.slice(p.length);
  return { scope: lines.join('\n'), history: append(historyText, [...unit, `  Marked ${date} "${which}" (retire-item.mjs), the item stays open with the mark: ${reason.trim()}`]) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  try {
    const s = readFileSync(join(DOCS, SCOPE), 'utf8'); const h = readFileSync(join(DOCS, HISTORY), 'utf8');
    const r = a[1] === '--mark' ? mark(s, h, a[0], a[2], a[3]) : retire(s, h, a[0], a[1]);
    writeFileSync(join(DOCS, HISTORY), r.history); writeFileSync(join(DOCS, SCOPE), r.scope);
    console.log(a[1] === '--mark' ? `${a[0]} marked "${a[2]}"; old line kept in ${HISTORY}` : `${a[0]} moved to the end of ${HISTORY}`);
  } catch (e) {
    console.error('retire-item: ' + e.message + '\nuse: node tally/tools/retire-item.mjs Q<n> "<reason>"  or  Q<n> --mark Standing|"For Daniel" "<reason>"');
    process.exit(1);
  }
}
