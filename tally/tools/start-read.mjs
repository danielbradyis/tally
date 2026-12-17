// What a new Tally managing session reads at start-up (plain Node, no dependencies).
// Run from the repository root: node tally/tools/start-read.mjs
// Prints only what a session needs to pick up where the last one stopped (Daniel, 24 Nov 2026:
// tally/docs/design/raw/2026-11-24-daniel-prompts-stay-revise-not-replace-cap-yes-session_01UZiJV9T54QNVXvB9f4XXhL.txt):
// the top of the scope page, old records that disagree, FINISHED as titles only, every open item in full (Daniel, 26 Nov 2026: one
// size check over everything read at start, tally/docs/design/raw/2026-11-26-daniel-what-size-check-would-fixes-lose-jobs-session_01UZiJV9wg1cKAq1VFCe634P.txt), the unmerged
// branches that need an action, the newest HANDOVER line, the newest mistake checks, and the Daniel and Memory rules.
// Everything else is listed with its line range ("read when needed").
// Nothing is deleted from any file; only what is printed at start-up changes. Test: tally/tools/start-read.test.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { markOf } from './open-items.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const DOCS = join(here, '..', 'docs');
export const SCOPE = 'TALLY-STATS-SCOPE-2026-11-22.md';

// Needed headings (text the heading starts with) and the reason each is read at start-up.
export const NEEDED = [
  { start: 'Old records that disagree', why: 'old records that disagree, for Daniel' },
];
export const FINISHED_HEADING = 'FINISHED. Never rebuild';
export const UNMERGED_HEADING = 'Unmerged branches';
export const FOR_DANIEL_CHARS = 300; // "For Daniel" items: first words only (manager, 26 Nov: they wait for Daniel)
export const CHECK_CHARS = 320;     // first words of each mistake check
export const CHECKS_SHOWN = 6;     // newest mistake checks
export const RULES_AT_START = ['Daniel', 'Memory']; // TALLY-RULES.md sections printed in full
const cut = (t, n) => { if (t.length <= n) return t; const c = t.slice(0, n); return c.slice(0, Math.max(c.lastIndexOf(' '), n - 40)) + ' …'; };
const title = (t) => { const b = t.replace(/^- /, ''); const k = b.search(/:| \(/); return cut(k > 0 ? b.slice(0, k) : b, 90); };
const ACTION = /WIP|NEVER MERGE|successor/; // an unmerged branch row that still needs someone to act
export const OPEN_ITEMS_LINE = 'Open items for Daniel'; // inside section 5; the lines above it are reference
export const FIVE_HEADING = '5. Who runs the work';
export const DATED_HEADING = 'Dated log';
export const HANDOVER_PREFIX = '- HANDOVER';

function sections(lines) {
  const out = []; let cur = { heading: null, from: 1, lines: [] };
  lines.forEach((l, i) => {
    if (l.startsWith('## ')) { out.push(cur); cur = { heading: l.slice(3), from: i + 1, lines: [] }; }
    cur.lines.push({ n: i + 1, t: l });
  });
  out.push(cur);
  return out;
}
const range = (a, b) => `lines ${a}-${b}`;

export function build(scopeText, mistakesText, rulesText) {
  const lines = scopeText.split('\n'); const secs = sections(lines);
  const out = []; const later = []; const missing = []; let sawFive = false; let sawDated = false; let sawFinished = false; let sawUnmerged = false;
  const emit = (ls) => out.push(ls.map((x) => x.t).join('\n'));
  out.push('=== SCOPE PAGE: needed parts, in full ===');
  const pre = secs[0]; emit(pre.lines);
  for (const s of secs.slice(1)) {
    const need = NEEDED.find((n) => s.heading.startsWith(n.start));
    const last = s.from + s.lines.length - 1;
    if (need) { need.seen = true; emit(s.lines.filter((x) => !/^(Settled \(kept as a record|Checked on branch `claude\/tally-stats-scope`)/.test(x.t))); }
    else if (s.heading.startsWith(FINISHED_HEADING)) {
      sawFinished = true;
      out.push(`## ${s.heading.split(' (')[0]}: titles only; never rebuild, never call missing; proof of each on its line (${range(s.from, last)})`);
      // Lines with the same title anywhere in the list (dated lines give only their date, '26 Nov') print once, with their count and range (27 Nov 2026).
      const groups = [];
      for (const x of s.lines) if (x.t.startsWith('- ')) {
        const t = title(x.t), g = groups.find((y) => y.t === t);
        if (g) { g.n++; g.last = x.n; } else groups.push({ t, n: 1, first: x.n, last: x.n });
      }
      for (const g of groups) out.push(g.n === 1 ? `- ${g.t} [line ${g.first}]` : `- ${g.t}, ${g.n} lines [lines ${g.first}-${g.last}]`);
    } else if (s.heading.startsWith(UNMERGED_HEADING)) {
      sawUnmerged = true;
      const rows = s.lines.filter((x) => x.t.startsWith('| claude/'));
      const act = rows.filter((x) => ACTION.test(x.t));
      out.push(`## ${s.heading}: rows that need an action (${rows.length - act.length} other rows need none; ${range(s.from, last)})`);
      emit(act);
    }
    else if (s.heading.startsWith(FIVE_HEADING)) {
      sawFive = true;
      const k = s.lines.findIndex((x) => x.t.startsWith(OPEN_ITEMS_LINE));
      if (k < 0) { missing.push(OPEN_ITEMS_LINE); continue; }
      if (k > 0) later.push(`## ${s.heading} (rules part): ${range(s.from, s.lines[k - 1].n)}`);
      out.push(`## Open items for Daniel: in full, except "For Daniel" items (first words; open the line when he answers or a job touches it) (${range(s.lines[k].n + 1, last)}); retire one only with node tally/tools/retire-item.mjs`);
      for (const x of s.lines.slice(k + 1)) {
        if (!x.t.trim()) continue;
        out.push(/^- Q\d+:/.test(x.t) && markOf(x.t) === 'For Daniel' && x.t.length > FOR_DANIEL_CHARS ? `${cut(x.t, FOR_DANIEL_CHARS)} [line ${x.n}]` : x.t);
      }
    } else if (s.heading.startsWith(DATED_HEADING)) {
      sawDated = true;
      if (!s.lines.some((x) => x.t.startsWith(HANDOVER_PREFIX))) missing.push(HANDOVER_PREFIX);
      emit(s.lines);
    } else later.push(`## ${s.heading.split(' (')[0]}: ${range(s.from, last)}`);
  }
  for (const n of NEEDED) if (!n.seen) missing.push(n.start);
  if (!sawFive) missing.push(FIVE_HEADING);
  if (!sawDated) missing.push(DATED_HEADING);
  if (!sawFinished) missing.push(FINISHED_HEADING);
  if (!sawUnmerged) missing.push(UNMERGED_HEADING);
  out.push('\n=== SCOPE PAGE: read when needed (open the lines before any job that touches them) ===');
  out.push(later.join('\n'));
  // MISTAKES.md: the short lessons in full, then the check of each new dated entry (full entries of older ones are in the archive).
  const ml = mistakesText.split('\n'); const checks = []; const lessons = [];
  let inLessons = false;
  ml.forEach((l, i) => {
    if (l.startsWith('## ')) inLessons = l.startsWith('## Lessons');
    else if (inLessons && l.trim()) lessons.push(l);
    if (!/^\d{4}-\d{2}-\d{2} \|/.test(l)) return;
    const f = l.split('|'); const c = f.slice(3).join('|').trim();
    checks.push(`${f[0].trim()} | ${c.length <= CHECK_CHARS ? c : `${cut(c, CHECK_CHARS)} [line ${i + 1}]`}`);
  });
  out.push('\n=== MISTAKES.md: lessons (full entries: MISTAKES-ARCHIVE files, grep only) ===');
  out.push(lessons.join('\n'));
  if (checks.length) out.push(`New entries, newest ${Math.min(CHECKS_SHOWN, checks.length)} of ${checks.length}:\n` + checks.slice(-CHECKS_SHOWN).join('\n'));
  out.push('\n=== TALLY-RULES.md: start-up parts in full ===');
  const rl = rulesText.split('\n'); const rs = sections(rl); const rlater = [];
  emit(rs[0].lines);
  for (const s of rs.slice(1)) {
    const last = s.from + s.lines.length - 1;
    if (RULES_AT_START.includes(s.heading.split(' (')[0])) emit(s.lines);
    else if (s.heading.startsWith('Handover')) rlater.push(`## Handover: replaced by END-REPORT.md, not read; only three parts still apply: Outgoing step 1b (before the end report run node --test tally/tools/start-read.test.mjs; if it fails move answered open items or older Dated lines to TALLY-STATS-SCOPE-HISTORY.md, word for word) and its last two paragraphs (history move before the end report; reviewers and roles before any brief); the outgoing session renames itself "Tally, handed over [date] (do not use)" before the end report and the successor archives its predecessor after its handover check: ${range(s.from, last)}`);
    else rlater.push(`## ${s.heading.split(' (')[0]}: read in full before the first job or brief: ${range(s.from, last)}`);
  }
  out.push('\n=== TALLY-RULES.md: read when needed ===');
  out.push(rlater.join('\n'));
  return { text: out.join('\n') + '\n', missing };
}

export function run() {
  const r = (f) => readFileSync(join(DOCS, f), 'utf8');
  const b = build(r(SCOPE), r('MISTAKES.md'), r('TALLY-RULES.md'));
  return { text: lastEndReport() + b.text, missing: b.missing };
}

// The newest end report by the time it was saved to git (file names sort by session id, not by time).
export function lastEndReport() {
  try {
    const dir = join(DOCS, 'end-reports');
    const t = (f) => Number(execFileSync('git', ['log', '-1', '--format=%ct', '--', f], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || 0);
    const fs = readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => [t(f), f]).sort((a, b) => b[0] - a[0]);
    return fs.length ? `=== LAST END REPORT (newest by the time it was saved): tally/docs/end-reports/${fs[0][1]} ===\n` : '=== LAST END REPORT: none found ===\n';
  } catch { return '=== LAST END REPORT: could not be found by git; list tally/docs/end-reports/ and take the newest by `git log -1 --format=%cd -- <file>` ===\n'; }
}

// Lessons kept (Daniel, 26 Nov 2026): a MISTAKES.md entry dated less than 7 days before today may not leave MISTAKES.md
// (not to an archive, not deleted). Returns one problem per such entry removed between oldText and newText.
export const KEEP_DAYS = 7;
export function recentMistakesRemoved(oldText, newText, today = new Date().toISOString().slice(0, 10)) {
  const now = new Set(newText.split('\n')); const t = Date.parse(today + 'T00:00:00Z'); const p = [];
  for (const l of oldText.split('\n')) {
    const m = /^(\d{4}-\d{2}-\d{2}) \|/.exec(l); if (!m || now.has(l)) continue;
    const age = (t - Date.parse(m[1] + 'T00:00:00Z')) / 86400000;
    if (age < KEEP_DAYS) p.push(`a MISTAKES.md entry dated ${m[1]} (less than ${KEEP_DAYS} days ago) was moved or removed; keep it in MISTAKES.md until ${KEEP_DAYS} days have passed: ` + l.slice(0, 80));
  }
  return p;
}
// The same check on a commit being made: HEAD against the staged copy, run in the repository folder.
export function stagedMistakesProblems(cwd, env = process.env, today) {
  const show = (spec) => { try { return execFileSync('git', ['show', spec], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }); } catch { return null; } };
  const a = show('HEAD:tally/docs/MISTAKES.md'); const b = show(':tally/docs/MISTAKES.md');
  return a === null ? [] : recentMistakesRemoved(a, b ?? '', today); // removed from the index (git rm, mv): every entry counts as moved
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { text, missing } = run();
  process.stdout.write(text);
  if (missing.length) { console.error('start-read: missing headings: ' + missing.join('; ')); process.exit(1); }
}
