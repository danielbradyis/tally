// Run from tally/: node --test tools/open-items.test.mjs
// Fails if an open bullet has no number, two open items share a number, or a raw words file says "Answers: Qn" for an item still open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { problems, parseOpen, DOCS, SCOPE, RAW } from './open-items.mjs';

const scope = readFileSync(join(DOCS, SCOPE), 'utf8');

test('the real open items list is numbered, unique and not answered by any words file', () => {
  assert.deepEqual(problems(scope, RAW), []);
});

test('detects an unnumbered bullet, a shared number and an answered open item', () => {
  const page = 'Open items for Daniel (x):\n- Q1: a\n- Q1: b\n- c\n  - indented continuation\n\n## Next\n- no number here is fine\n';
  const dir = mkdtempSync(join(tmpdir(), 'oi-'));
  writeFileSync(join(dir, 'w.txt'), 'Daniel, 23 Nov, verbatim:\nAnswers: Q1\nyes\n');
  const p = problems(page, dir);
  assert.equal(p.length, 3);
  assert.ok(p.some((x) => x.includes('no number')));
  assert.ok(p.some((x) => x.includes('share the number Q1')));
  assert.ok(p.some((x) => x.includes('w.txt:2')));
  assert.deepEqual(parseOpen(page).numbers, [1, 1]);
});

test('a words file answering an item that is no longer open is fine', () => {
  const dir = mkdtempSync(join(tmpdir(), 'oi-'));
  writeFileSync(join(dir, 'w.txt'), 'x\nAnswers: Q7\n');
  assert.deepEqual(problems('Open items for Daniel:\n- Q1: a\n', dir), []);
});

test('"Answers:" in any letter case counts, and gives a warning', async () => {
  const { warnings } = await import('./open-items.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'oi-'));
  writeFileSync(join(dir, 'w.txt'), 'x\nanswers: q2\n');
  const before = warnings.length;
  const p = problems('Open items for Daniel:\n- Q2: a\n', dir);
  assert.ok(p.some((x) => x.includes('w.txt:2')));
  assert.ok(warnings.slice(before).some((w) => w.includes('w.txt:2')));
});

// Nothing deleted (Daniel, 26 Nov 2026): retire-item.mjs moves the exact line; the gate blocks a removal without it.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { removedNotKept, stagedRemovalProblems, markOf, HISTORY } from './open-items.mjs';
import { retire, mark } from './retire-item.mjs';

const PAGE = 'Open items for Daniel:\n- Q1: 22 Nov (session_a). first\n- Q2: second\n  indented under Q2\n- Q3: third\n\n## Next\n';
test('retire-item moves the exact lines to the end of the history with the reason and date', () => {
  const r = retire(PAGE, '# History\nold line\n', 'Q2', 'answered, words file x', '2026-11-26');
  assert.ok(!r.scope.includes('- Q2: second'));
  assert.ok(!r.scope.includes('indented under Q2'));
  assert.ok(r.history.endsWith('old line\n- Q2: second\n  indented under Q2\n  Retired 2026-11-26 (retire-item.mjs): answered, words file x\n'));
  assert.deepEqual(removedNotKept(PAGE, r.scope, '# History\nold line\n', r.history), []);
  assert.throws(() => retire(PAGE, '', 'Q9', 'x'), /not on the scope page/);
  assert.throws(() => retire(PAGE, '', 'Q2', ' '), /reason/);
});

test('a mark goes after the date and session part, and the old line is kept in the history', () => {
  const r = mark(PAGE, '', 'Q1', 'Standing', 'standing word', '2026-11-26');
  assert.ok(r.scope.includes('- Q1: 22 Nov (session_a). Standing. first'));
  assert.equal(markOf('- Q1: 22 Nov (session_a). Standing. first'), 'Standing');
  assert.equal(markOf('- Q2: For Daniel. second'), 'For Daniel');
  assert.equal(markOf('- Q2: second, Standing later'), null);
  assert.ok(r.history.includes('- Q1: 22 Nov (session_a). first\n  Marked 2026-11-26 "Standing"'));
  assert.deepEqual(removedNotKept(PAGE, r.scope, '', r.history), []);
  assert.throws(() => mark(PAGE, '', 'Q3', 'Maybe', 'x'), /mark is one of/);
  assert.throws(() => mark(r.scope, '', 'Q1', 'For Daniel', 'x'), /already marked/);
});

test('removing or changing a Q line without the same text added to the history is caught', () => {
  const gone = PAGE.replace('- Q3: third\n', '');
  assert.equal(removedNotKept(PAGE, gone, '', '').length, 1);
  assert.equal(removedNotKept(PAGE, gone, '- Q3: third\n', '- Q3: third\n').length, 1, 'text already in the history does not count: it must be added in the same save');
  assert.equal(removedNotKept(PAGE, gone, '', 'x\n- Q3: third\n').length, 0);
  assert.equal(removedNotKept(PAGE, PAGE.replace('third', 'thrid'), '', '').length, 1, 'an edited line counts as removed');
  assert.equal(removedNotKept(PAGE, gone, '', 'x\n- Q3: third, shortened\n').length, 1, 'a changed copy is not the same text');
});

test('the gate reads HEAD and the staged copies in a real repository', () => {
  const dir = mkdtempSync(join(tmpdir(), 'oi-git-'));
  // Inside a pre-commit hook git sets GIT_DIR and GIT_INDEX_FILE; without removing them these commands would act on the real
  // repository (they did once, 26 Nov: a stray commit and a changed shared config, repaired by hand).
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|INDEX_FILE|WORK_TREE|PREFIX|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CEILING_DIRECTORIES)$/.test(k)));
  const g = (...a) => execFileSync('git', a, { cwd: dir, env, encoding: 'utf8' });
  g('init', '-q');
  assert.ok(g('rev-parse', '--absolute-git-dir').trim().startsWith(dir) || g('rev-parse', '--absolute-git-dir').includes('oi-git-'), 'the test repository must be the temporary one');
  g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
  mkdirSync(join(dir, 'tally', 'docs'), { recursive: true });
  const sp = join(dir, 'tally', 'docs', SCOPE); const hp = join(dir, 'tally', 'docs', HISTORY);
  writeFileSync(sp, PAGE); writeFileSync(hp, '# History\n');
  g('add', '.'); g('commit', '-q', '-m', 'base');
  writeFileSync(sp, PAGE.replace('- Q3: third\n', '')); g('add', sp);
  assert.equal(stagedRemovalProblems(dir, env).length, 1, 'removal without history must be blocked');
  writeFileSync(hp, '# History\n- Q3: third\n  Retired 2026-11-26 (retire-item.mjs): done\n'); g('add', hp);
  assert.deepEqual(stagedRemovalProblems(dir, env), []);
});

// Retire only when checked (Daniel, 26 Nov 2026): an item whose named jobs have all ended must be retired or marked.
import { endedItems, trackedJobs, JOB_LOG } from './open-items.mjs';
const LOG = [
  '2026-11-26 | started | alpha-job | claude/tally-x-alpha-job | s',
  '2026-11-26 | merged | alpha-job | abc | s',
  '2026-11-26 | started | beta-2 | b | s',
  '2026-11-26 | dropped | beta-2 | nothing to merge',
  '2026-11-26 | started | gamma-job | g | s',
  '2026-11-26 | merged | gamma-job | g1 | s',
  '2026-11-26 | started | gamma-job | g again | s',
  '2026-11-26 | started | figures | f | s',
  '2026-11-26 | merged | figures | f1 | s',
].join('\n');
test('only an item tagged "Tracks:" whose jobs have all ended is flagged; open, restarted, unknown and marked ones are not', () => {
  const page = 'Open items for Daniel:\n- Q1: work to do. Tracks: alpha-job, beta-2.\n- Q2: Tracks: alpha-job, gamma-job\n- Q3: Tracks: no-such-job\n- Q4: (Tracks: figures) the figures\n- Q5: 26 Nov (session_a). Standing. Tracks: alpha-job\n- Q6: For Daniel. Tracks: beta-2\n- Q7: no job\n\n## Next\n- Q8: Tracks: alpha-job\n';
  assert.deepEqual(endedItems(page, LOG), [{ q: 'Q1', jobs: ['alpha-job', 'beta-2'] }, { q: 'Q4', jobs: ['figures'] }]);
  assert.deepEqual(trackedJobs('x. Tracks: a-1, b-2; more'), ['a-1', 'b-2']);
  assert.deepEqual(trackedJobs('mentions alpha-job only'), []);
  assert.ok(problems(page, mkdtempSync(join(tmpdir(), 'oi-')), LOG).some((p) => p.startsWith('Q1 tracks only jobs that have ended')));
});

test('an untagged item that mentions ended jobs is never flagged (Q106 case); the same item tagged is', () => {
  const item = '- Q9: NEXT STEP: later jobs found by the reviews of alpha-job and beta-2 (see tally/docs/jobs/alpha-job/REPORT.md); none done yet.';
  assert.deepEqual(endedItems('Open items for Daniel:\n' + item + '\n', LOG), []);
  assert.deepEqual(endedItems('Open items for Daniel:\n' + item + ' Tracks: alpha-job, beta-2\n', LOG), [{ q: 'Q9', jobs: ['alpha-job', 'beta-2'] }]);
});

// In the pre-commit gate this is a printed warning, not a block (manager, 26 Nov: it must not block other sessions' everyday saves);
// the gate sets OSCAIL_OPEN_ITEMS_GATE=1. Run by hand and at every handover (END-REPORT item 8) it fails.
test('the real open items: none names only jobs that have all ended, unless marked Standing or For Daniel', { skip: process.env.OSCAIL_OPEN_ITEMS_GATE === '1' && 'a warning only in the pre-commit gate' }, () => {
  assert.deepEqual(endedItems(scope, readFileSync(JOB_LOG, 'utf8')), []);
});

// Git tests never touch the real repository (manager, 26 Nov): run both temporary-repository tests with GIT_DIR and GIT_INDEX_FILE
// pointing at a folder that does not exist, as a hook would point them at the real one; they must still pass.
test('the temporary-repository tests pass with GIT_DIR and GIT_INDEX_FILE set, so they never use the real repository', async () => {
  const { spawnSync } = await import('node:child_process'); const { existsSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url'); const { dirname } = await import('node:path');
  const here = dirname(fileURLToPath(import.meta.url)); const bogus = join(tmpdir(), 'no-such-git-dir-' + process.pid);
  const env = { ...process.env, GIT_DIR: bogus, GIT_INDEX_FILE: join(bogus, 'index'), GIT_WORK_TREE: bogus };
  delete env.NODE_TEST_CONTEXT; // otherwise the child reports to this runner, not as text
  for (const [file, name] of [['open-items.test.mjs', 'the gate reads HEAD and the staged copies in a real repository'], ['start-read.test.mjs', 'moving or removing a MISTAKES.md entry less than 7 days old']]) {
    const r = spawnSync(process.execPath, ['--test', '--test-name-pattern=' + name, join(here, file)], { env, encoding: 'utf8' });
    assert.equal(r.status, 0, file + ' failed with GIT_DIR set:\n' + r.stdout.slice(-1500));
    assert.match(r.stdout, /# pass [1-9]/, file + ': the git test did not run');
  }
  assert.ok(!existsSync(bogus), 'git wrote to the folder named by GIT_DIR');
});

// Review a7d1711426726ac85 (26 Nov): three ways an item or a lesson could still be lost.
import { appendOnlyProblems } from './open-items.mjs';
test('history and MISTAKES-ARCHIVE files are append-only: a line whose count drops is caught', () => {
  assert.equal(appendOnlyProblems('a\nb\n\nb\n', 'a\nb\n\nb\nc\n', 'H.md').length, 0);
  assert.equal(appendOnlyProblems('a\nb\n', '', 'H.md').length, 2, 'emptying the file');
  assert.equal(appendOnlyProblems('a\nb\nb\n', 'a\nb\n', 'H.md').length, 1, 'one of two equal lines gone');
});

test('an indented line under an item counts as part of it', () => {
  const page = 'Open items for Daniel:\n- Q2: second\n  indented under Q2\n- Q3: third\n';
  assert.equal(removedNotKept(page, page.replace('  indented under Q2\n', ''), '', '').length, 1, 'indented line dropped');
  assert.equal(removedNotKept(page, page.replace('under Q2', 'under Q2, edited'), '', '').length, 1, 'indented line edited');
  assert.equal(removedNotKept(page, page.replace('- Q2: second\n  indented under Q2\n', ''), '', '- Q2: second\n').length, 1, 'item moved without its indented line');
  const r = retire(page, '', 'Q2', 'done', '2026-11-26');
  assert.deepEqual(removedNotKept(page, r.scope, '', r.history), []);
  const m = mark(page, '', 'Q2', 'For Daniel', 'waits', '2026-11-26');
  assert.deepEqual(removedNotKept(page, m.scope, '', m.history), [], 'a mark keeps the item with its indented lines in the history');
});

test('git rm, git rm --cached and git mv of the scope page, the history or MISTAKES.md are blocked', async () => {
  const { stagedMistakesProblems } = await import('./start-read.mjs');
  for (const how of ['rm', 'rm-cached', 'mv']) {
    const dir = mkdtempSync(join(tmpdir(), 'oi-git-'));
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|INDEX_FILE|WORK_TREE|PREFIX|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CEILING_DIRECTORIES)$/.test(k)));
    const g = (...a) => execFileSync('git', a, { cwd: dir, env, encoding: 'utf8' });
    g('init', '-q'); assert.ok(g('rev-parse', '--absolute-git-dir').includes('oi-git-'));
    g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
    mkdirSync(join(dir, 'tally', 'docs'), { recursive: true });
    writeFileSync(join(dir, 'tally', 'docs', SCOPE), PAGE); writeFileSync(join(dir, 'tally', 'docs', HISTORY), '# History\nold\n');
    writeFileSync(join(dir, 'tally', 'docs', 'MISTAKES.md'), '2026-11-25 | said | cause | check\n');
    writeFileSync(join(dir, 'tally', 'docs', 'MISTAKES-ARCHIVE-2026-11.md'), 'archived line\n');
    g('add', '.'); g('commit', '-q', '-m', 'base');
    for (const f of [SCOPE, HISTORY, 'MISTAKES-ARCHIVE-2026-11.md']) {
      const p = 'tally/docs/' + f;
      if (how === 'rm') g('rm', '-q', p); else if (how === 'rm-cached') g('rm', '-q', '--cached', p); else g('mv', p, p + '.old');
      assert.ok(stagedRemovalProblems(dir, env).length > 0, `${how} of ${f} passed`);
      g('reset', '-q', '--hard');
    }
    const m = 'tally/docs/MISTAKES.md';
    if (how === 'rm') g('rm', '-q', m); else if (how === 'rm-cached') g('rm', '-q', '--cached', m); else g('mv', m, m + '.old');
    assert.equal(stagedMistakesProblems(dir, env, '2026-11-26').length, 1, `${how} of MISTAKES.md passed`);
  }
});
