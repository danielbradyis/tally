// Open items for Daniel: each open bullet carries a number Qn; a words file that says "Answers: Qn" must not name an item still open;
// a save that removes a Q line from the scope page must add the same text to the history page (retire-item.mjs; Daniel, 26 Nov 2026).
// Rule: tally/docs/TALLY-RULES.md ("Every open item has a number Qn"). Test: tally/tools/open-items.test.mjs.
// Plain Node, no dependencies. MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
export const DOCS = join(here, '..', 'docs');
export const SCOPE = 'TALLY-STATS-SCOPE-2026-11-22.md';
export const RAW = join(DOCS, 'design', 'raw');
export const OPEN_ITEMS_LINE = 'Open items for Daniel';
export const HISTORY = 'TALLY-STATS-SCOPE-HISTORY.md';
export const MARKS = ['Standing', 'For Daniel'];
export const JOB_LOG = join(DOCS, 'JOB-LOG.md');

// The "- Qn: " start of an item, with its date and session part when it opens with one ("25 Nov (session_...). ").
export const prefixOf = (line) => /^- Q\d+:\s*(?:\d{1,2} [A-Z][a-z]{2}\b\s*(?:\((?:[^()]|\([^()]*\))*\))?\s*[.:]?\s*)?/.exec(line)[0];
// "Standing" or "For Daniel" when the item's text starts with it, straight after "Qn: " or after its date and session part.
export function markOf(line) {
  const after = [line.replace(/^- Q\d+:\s*/, ''), line.slice(prefixOf(line).length)];
  for (const t of after) for (const m of MARKS) if (t.startsWith(m)) return m;
  return null;
}

// Returns { numbers: [n...], unnumbered: [first 80 chars of each open bullet with no Qn] }.
export function parseOpen(scopeText) {
  const lines = scopeText.split('\n');
  const start = lines.findIndex((l) => l.startsWith(OPEN_ITEMS_LINE));
  if (start < 0) throw new Error('scope page has no "' + OPEN_ITEMS_LINE + '" line');
  const numbers = []; const unnumbered = [];
  for (let i = start + 1; i < lines.length && !lines[i].startsWith('## '); i++) {
    if (!lines[i].startsWith('- ')) continue; // continuation lines (indented) belong to the bullet above
    const m = /^- Q(\d+):/.exec(lines[i]);
    if (m) numbers.push(Number(m[1])); else unnumbered.push(lines[i].slice(0, 80));
  }
  return { numbers, unnumbered };
}

// Returns [{ file, line, q }] for every "Answers: Q1, Q2" line in the words files.
// Any letter case counts ("answers: q3"); a line not written exactly "Answers: Qn" also gets a warning.
export const warnings = [];
export function answersLines(rawDir = RAW) {
  const out = [];
  for (const f of readdirSync(rawDir)) {
    if (!/\.(txt|md)$/.test(f)) continue;
    readFileSync(join(rawDir, f), 'utf8').split('\n').forEach((l, i) => {
      const m = /^answers:\s*(.*)$/i.exec(l.trim());
      if (!m) return;
      if (!/^Answers:/.test(l.trim()) || /q\d/.test(m[1])) warnings.push(`${f}:${i + 1}: write it as "Answers: Qn" (capital A and Q)`);
      for (const q of m[1].match(/Q\d+/gi) || []) out.push({ file: f, line: i + 1, q: Number(q.slice(1)) });
    });
  }
  return out;
}

export function problems(scopeText, rawDir = RAW, logText = null) {
  const { numbers, unnumbered } = parseOpen(scopeText); const p = [];
  if (logText !== null) for (const e of endedItems(scopeText, logText)) p.push(`${e.q} tracks only jobs that have ended (Tracks: ${e.jobs.join(', ')}; JOB-LOG.md merged or dropped): check it, then retire it with node tally/tools/retire-item.mjs ${e.q} "<reason>", or mark it Standing or For Daniel (--mark) if it still holds a standing word or waits only for Daniel`);
  for (const u of unnumbered) p.push('open bullet has no number Qn: ' + u);
  const seen = new Set();
  for (const n of numbers) { if (seen.has(n)) p.push('two open items share the number Q' + n); seen.add(n); }
  for (const a of answersLines(rawDir)) {
    if (seen.has(a.q)) p.push(`${a.file}:${a.line} says "Answers: Q${a.q}" but Q${a.q} is still in the open items list (move it to TALLY-STATS-SCOPE-HISTORY.md)`);
  }
  return p;
}

// Retire only when checked (Daniel, 26 Nov 2026: "items retire only when it's checked"): an open item tagged "Tracks: <job>, <job>"
// (job names as in JOB-LOG.md "| started | <job> |" lines), every one of which has a "| merged |" or "| dropped |" line after its
// last "| started |" line, must be retired with retire-item.mjs, or marked "Standing" or "For Daniel". Only the tag counts: an item
// that merely mentions jobs is never flagged (manager, 26 Nov: Q106 lists future work and names ended jobs only as references).
export function jobStates(logText) {
  const started = new Map(); const ended = new Map();
  logText.split('\n').forEach((l, i) => {
    const m = /^\S+ \| (started|merged|dropped) \| ([^|]+?) \|/.exec(l); if (!m) return;
    (m[1] === 'started' ? started : ended).set(m[2].trim(), i);
  });
  return { started, ended };
}
// The job names of the tag "Tracks: a-job, b-job" (up to the end of the line or a ".", ";" or ")" followed by a space or the end).
export function trackedJobs(line) {
  const m = /\bTracks: ([^.;)]+?)(?:[.;)](?:\s|$)|$)/.exec(line);
  return m ? m[1].split(',').map((n) => n.trim()).filter(Boolean) : [];
}
export function endedItems(scopeText, logText) {
  const st = jobStates(logText); const lines = scopeText.split('\n'); const out = [];
  const start = lines.findIndex((l) => l.startsWith(OPEN_ITEMS_LINE));
  for (let i = start + 1; start >= 0 && i < lines.length && !lines[i].startsWith('## '); i++) {
    const q = /^- (Q\d+):/.exec(lines[i]); if (!q || markOf(lines[i])) continue;
    const jobs = trackedJobs(lines[i]);
    if (jobs.length && jobs.every((n) => st.started.has(n) && (st.ended.get(n) ?? -1) > st.started.get(n))) out.push({ q: q[1], jobs });
  }
  return out;
}

// Nothing deleted: every item removed from the scope page (its "- Qn:" line with the indented lines under it) must appear, the
// same text, in lines added to the history page; the history page and every MISTAKES-ARCHIVE file only grow.
const counts = (ls) => ls.reduce((m, l) => m.set(l, (m.get(l) || 0) + 1), new Map());
function itemUnits(text) {
  const lines = text.split('\n'); const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!/^- Q\d+:/.test(lines[i])) continue;
    let j = i + 1; while (j < lines.length && /^\s+\S/.test(lines[j])) j++;
    out.push(lines.slice(i, j).join('\n'));
  }
  return out;
}
// whole lines only: "\n" + unit + "\n" inside "\n" + text + "\n"
const occurrences = (text, unit) => { const hay = '\n' + text + '\n'; const needle = '\n' + unit + '\n'; let n = 0; for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) n++; return n; };
export function removedNotKept(oldScope, newScope, oldHistory, newHistory) {
  const was = counts(itemUnits(oldScope)); const now = counts(itemUnits(newScope));
  const p = [];
  for (const [u, n] of was) {
    const gone = n - (now.get(u) || 0); if (gone <= 0) continue;
    const kept = occurrences(newHistory, u) - occurrences(oldHistory, u);
    if (kept < gone) p.push(`an open item was removed or changed on the scope page but its text (with its indented lines) was not added to ${HISTORY} in the same save (use node tally/tools/retire-item.mjs): ` + u.slice(0, 90));
  }
  return p;
}
// A file that may only grow: every non-blank line of the old copy must still be there as often in the new one.
export function appendOnlyProblems(oldText, newText, name) {
  const now = counts(newText.split('\n')); const p = [];
  for (const [l, n] of counts(oldText.split('\n'))) {
    if (!l.trim()) continue;
    if ((now.get(l) || 0) < n) p.push(`${name} only grows, but a line was removed or changed: ` + l.slice(0, 90));
  }
  return p;
}
// The same checks on a commit being made: HEAD against the staged copies (git show :path), run in the repository folder.
// A file in HEAD that the index no longer has (git rm, git rm --cached, git mv) counts as emptied.
export function stagedRemovalProblems(cwd, env = process.env) {
  const git = (...a) => execFileSync('git', a, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 });
  const show = (spec) => { try { return git('show', spec); } catch { return null; } };
  const pair = (path) => { const a = show('HEAD:' + path); return a === null ? null : [a, show(':' + path) ?? '']; };
  const p = [];
  const sc = pair('tally/docs/' + SCOPE); const hi = pair('tally/docs/' + HISTORY);
  if (sc) p.push(...removedNotKept(sc[0], sc[1], hi ? hi[0] : '', hi ? hi[1] : (show(':tally/docs/' + HISTORY) ?? '')));
  if (hi) p.push(...appendOnlyProblems(hi[0], hi[1], HISTORY));
  let archives = [];
  try { archives = git('ls-tree', '--name-only', 'HEAD', 'tally/docs/').split('\n').filter((f) => /^tally\/docs\/MISTAKES-ARCHIVE-[^/]*\.md$/.test(f)); } catch {}
  for (const f of archives) { const a = pair(f); if (a) p.push(...appendOnlyProblems(a[0], a[1], f)); }
  return p;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const p = problems(readFileSync(join(DOCS, SCOPE), 'utf8'), RAW, readFileSync(JOB_LOG, 'utf8'));
  if (warnings.length) console.error('warning: ' + warnings.join('\nwarning: '));
  if (p.length) { console.error(p.join('\n')); process.exit(1); }
  console.log('open items ok');
}
