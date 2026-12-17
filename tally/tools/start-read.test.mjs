// Keeps the Tally start-up reading small and complete. Run from tally/: node --test tools/start-read.test.mjs
// Fails if a needed heading is missing from the scope page or from the output, or if the output is over LIMIT.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build, NEEDED, DOCS, SCOPE, OPEN_ITEMS_LINE, HANDOVER_PREFIX, FINISHED_HEADING, UNMERGED_HEADING } from './start-read.mjs';

// Measured on 23 Nov 2026: start-read.mjs printed 68,117 characters (the three files read whole were 94,654), with the whole Dated log.
// LIMIT = 68,117 plus 15 percent, rounded up. Reason: Daniel, 23 Nov, "Whatever you remove now, will it be able to just
// build up again over time? Because we should avoid that." (tally/docs/design/raw/2026-11-23-daniel-yes-circadian-research-trim-plugins-which-session_01UZiJVCKEMQAm63wDQ9i44N.txt)
// 24 Nov 2026: the reading had grown again (70,380 characters) because FINISHED, the open items and the mistake checks were
// printed in full. Daniel, 24 Nov: "Fix cap, 22,000 cap. Yeah" and "you don't need to read the finished work every time. Maybe the
// title of the job" (tally/docs/design/raw/2026-11-24-daniel-prompts-stay-revise-not-replace-cap-yes-session_01UZiJV9T54QNVXvB9f4XXhL.txt).
// Now: titles and first words only, with line numbers; measured 24 Nov after the change, see JOB-LOG (job start-cap).
// 26 Nov 2026 (job startup-trim, Daniel: "what size check failed, and what does that mean, do we need it?", and "I don't want to see
// that jobs are being lost over time": tally/docs/design/raw/2026-11-26-daniel-what-size-check-would-fixes-lose-jobs-session_01UZiJV9wg1cKAq1VFCe634P.txt):
// the limit now covers the whole output, with every open item in full. Rule of the brief: measured size plus 10 percent, never above
// 40,000. Measured after steps 2 and 5 with every item in full: 43,548, over the ceiling. Manager's fix (26 Nov, session
// _01UZiJV9wg1cKAq1VFCe634P): "For Daniel" items print as their first 300 characters with their line number, nothing retired.
// Measured then, main merged in: 39,376 characters; plus 10 percent is above the ceiling, so the limit is the ceiling, 40,000.
export const LIMIT = 40000;

const dir = process.env.START_READ_DOCS || DOCS; // the override exists only to test the failure on a padded copy
const r = (f) => readFileSync(join(dir, f), 'utf8');
const r_ = r;
const scope = r(SCOPE);
const { text: body, missing } = build(scope, r('MISTAKES.md'), r('TALLY-RULES.md'));
const { lastEndReport: lastReport } = await import('./start-read.mjs');
const text = lastReport() + body; // the whole output of node tally/tools/start-read.mjs

test('every needed heading is in the scope page and the output', () => {
  assert.deepEqual(missing, [], 'missing from the scope page: ' + missing.join('; '));
  const lines = scope.split('\n');
  for (const n of NEEDED) {
    assert.ok(lines.some((l) => l.startsWith('## ' + n.start)), 'scope page lacks heading: ' + n.start);
    assert.ok(text.includes('## ' + n.start), 'output lacks heading: ' + n.start);
  }
  for (const h of [FINISHED_HEADING, UNMERGED_HEADING]) assert.ok(text.includes('## ' + h), 'output lacks heading: ' + h);
  assert.ok(text.includes(OPEN_ITEMS_LINE), 'output lacks ' + OPEN_ITEMS_LINE);
  const k = lines.findIndex((l) => l.startsWith(OPEN_ITEMS_LINE));
  for (const l of lines.slice(k + 1)) {
    if (l.startsWith('## ')) break;
    const q = l.match(/^- (Q\d+):/); if (q) assert.ok(text.includes(`\n- ${q[1]}:`), 'output lacks open item ' + q[1]);
  }
  for (const l of lines) if (l.startsWith('| claude/') && /WIP|NEVER MERGE/.test(l)) assert.ok(text.includes(l), 'output lacks an unmerged branch that needs an action: ' + l.slice(0, 60));
  assert.ok(text.includes(HANDOVER_PREFIX), 'output lacks the HANDOVER line');
  const i = lines.findIndex((l) => l.startsWith('## Dated log'));
  const dated = lines.slice(i + 1).filter((l) => l.trim());
  for (const l of dated) {
    const j = lines.findIndex((x, k) => k > i && x.startsWith('## '));
    if (j > i && lines.indexOf(l) >= j) break;
    assert.ok(text.includes(l), 'output lacks a Dated log line: ' + l.slice(0, 80));
  }
});

test('every open item is printed in full, except "For Daniel" items, which show their first words and line number', async () => {
  const { markOf } = await import('./open-items.mjs');
  const lines = scope.split('\n'); const k = lines.findIndex((l) => l.startsWith(OPEN_ITEMS_LINE));
  for (let i = k + 1; i < lines.length && !lines[i].startsWith('## '); i++) {
    const l = lines[i]; if (!l.trim()) continue;
    if (/^- Q\d+:/.test(l) && markOf(l) === 'For Daniel' && l.length > 300) {
      assert.ok(text.includes(l.slice(0, 200)) && text.includes(`[line ${i + 1}]`), 'output lacks the first words and line of: ' + l.slice(0, 80));
    } else assert.ok(text.includes('\n' + l + '\n'), 'output lacks the full open item line: ' + l.slice(0, 80));
  }
});

test('start-up reading stays under the size limit', () => {
  assert.ok(text.length <= LIMIT,
    `start-up reading is ${text.length} characters, over the limit of ${LIMIT}. Retire checked open items with node tally/tools/retire-item.mjs, or move Dated lines ` +
    'to tally/docs/TALLY-STATS-SCOPE-HISTORY.md (or older MISTAKES.md entries to a dated archive beside MISTAKES.md), word for word, ' +
    'never delete; then run this test again.');
});

test('a renamed section 5 or Dated log heading is reported as missing, not silently moved to "read when needed"', () => {
  for (const [from, to] of [['## 5. Who runs the work', '## 5. Renamed'], ['## Dated log', '## Renamed log']]) {
    assert.ok(scope.includes(from), 'scope page lacks ' + from);
    const r = build(scope.replace(from, to), r_('MISTAKES.md'), r_('TALLY-RULES.md'));
    assert.ok(r.missing.length > 0, 'renaming "' + from + '" was not reported as missing');
  }
});

test('MISTAKES.md: every dated entry has 4 fields, and a "|" inside the check is kept', () => {
  for (const l of r_('MISTAKES.md').split('\n')) {
    if (/^\d{4}-\d{2}-\d{2} \|/.test(l)) assert.ok(l.split('|').length >= 4, 'entry with fewer than 4 fields: ' + l.slice(0, 80));
  }
  const out = build(scope, '2026-01-01 | said | cause | check a | still the check\n', '').text;
  assert.ok(out.includes('check a | still the check'), 'text after a "|" in the check field was cut');
});

test('the newest end report is named, by the time it was saved, and the file exists', async () => {
  const { lastEndReport } = await import('./start-read.mjs');
  const m = lastEndReport().match(/tally\/docs\/end-reports\/(\S+\.md)/);
  assert.ok(m, 'no end report named: ' + lastEndReport());
  assert.ok(readFileSync(join(DOCS, 'end-reports', m[1]), 'utf8').length > 0);
});

// Daniel, 24 Nov 2026: "it doesn't need to be massive ... just state the issues and how to overcome them"
// (tally/docs/design/raw/2026-11-24-daniel-mistakes-file-size-make-it-succinct-finish-the-job-session_01UZiJV9T54QNVXvB9f4XXhL.txt). Measured after the rewrite: see JOB-LOG (job mistakes-short).
export const MISTAKES_LIMIT = 7000;
test('MISTAKES.md stays short, keeps its lessons, and they are in the start-up reading', () => {
  const m = r_('MISTAKES.md');
  assert.ok(m.length <= MISTAKES_LIMIT, `MISTAKES.md is ${m.length} characters, over ${MISTAKES_LIMIT}: fold new entries into the lessons and move the full lines, word for word, to the MISTAKES-ARCHIVE file`);
  const lessons = m.split('## Lessons')[1].split('## ')[0].split('\n').filter((l) => /^\d+\. /.test(l));
  assert.ok(lessons.length >= 10, 'the lessons list has shrunk below 10 lines');
  for (const l of lessons) assert.ok(text.includes(l), 'start-up reading lacks lesson: ' + l.slice(0, 60));
});

// Lessons kept (Daniel, 26 Nov 2026): a MISTAKES.md entry less than 7 days old never leaves MISTAKES.md.
test('moving or removing a MISTAKES.md entry less than 7 days old is caught; older ones may move', async () => {
  const { recentMistakesRemoved, stagedMistakesProblems } = await import('./start-read.mjs');
  const old = '## New entries\n2026-11-20 | said | cause | check old\n2026-11-25 | said | cause | check new\n';
  assert.equal(recentMistakesRemoved(old, old, '2026-11-26').length, 0);
  assert.equal(recentMistakesRemoved(old, '## New entries\n2026-11-25 | said | cause | check new\n', '2026-11-26').length, 1, '20 Nov is 6 days before 26 Nov: it stays');
  assert.equal(recentMistakesRemoved(old, '## New entries\n2026-11-25 | said | cause | check new\n', '2026-11-27').length, 0, '7 days later it may move to the archive');
  assert.equal(recentMistakesRemoved(old, '## New entries\n2026-11-20 | said | cause | check old\n', '2026-11-26').length, 1);
  assert.equal(recentMistakesRemoved(old, '## New entries\n2026-11-25 | said | cause | check new, edited\n2026-11-20 | said | cause | check old\n', '2026-11-26').length, 1, 'an edited entry counts as moved');
  // the gate reads HEAD and the staged copy, in a temporary repository with the hook's GIT_DIR and GIT_INDEX_FILE removed
  const { mkdtempSync, mkdirSync, writeFileSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { execFileSync } = await import('node:child_process');
  const dir = mkdtempSync(join(tmpdir(), 'sr-git-'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|INDEX_FILE|WORK_TREE|PREFIX|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CEILING_DIRECTORIES)$/.test(k)));
  const g = (...a) => execFileSync('git', a, { cwd: dir, env, encoding: 'utf8' });
  g('init', '-q'); assert.ok(g('rev-parse', '--absolute-git-dir').includes('sr-git-'), 'the test repository must be the temporary one');
  g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
  mkdirSync(join(dir, 'tally', 'docs'), { recursive: true }); const f = join(dir, 'tally', 'docs', 'MISTAKES.md');
  writeFileSync(f, old); g('add', '.'); g('commit', '-q', '-m', 'base');
  writeFileSync(f, '## New entries\n2026-11-20 | said | cause | check old\n'); g('add', '.');
  assert.equal(stagedMistakesProblems(dir, env, '2026-11-26').length, 1);
  assert.equal(stagedMistakesProblems(dir, env, '2026-12-05').length, 0);
});

test('FINISHED: no title is printed twice; lines sharing a title are one line with their count (27 Nov 2026)', () => {
  const start = text.indexOf('## ' + FINISHED_HEADING), end = text.indexOf('\n## ', start + 1);
  const titles = text.slice(start, end).split('\n').filter((l) => l.startsWith('- ')).map((l) => l.replace(/(, \d+ lines)? \[lines? [\d-]+\]$/, ''));
  assert.deepEqual(titles.filter((t, i) => titles.indexOf(t) !== i), [], 'a FINISHED title is printed more than once');
});
