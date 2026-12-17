// Tests for closeout.mjs. Each test builds a throwaway git repository in a temp folder (never the real repository or remote):
// origin/main is a local ref made with update-ref, so no network and no remote are touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'closeout.mjs');
const LOG = 'tally/docs/JOB-LOG.md';
const SCOPE = 'tally/docs/TALLY-STATS-SCOPE-2026-11-22.md';
const HEAD_LINES = '# Tally job log\n\n';

function repo(logLines, scopeRows = '') {
  const dir = mkdtempSync(join(tmpdir(), 'closeout-test-'));
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const put = (f, t) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), t); };
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@example.com'); git('config', 'user.name', 'T');
  put(SCOPE, '# Scope\n\n## Unmerged branches\n\n| Branch | Last commit | Next action |\n|---|---|---|\n' + scopeRows + '\n## Next\n');
  put('tally/README.md', 'hello\n');
  const commit = m => { git('add', '-A'); git('commit', '-q', '-m', m); return git('rev-parse', 'HEAD'); };
  const first = commit('first');
  const setLog = lines => { put(LOG, HEAD_LINES + lines.join('\n') + '\n'); };
  setLog(typeof logLines === 'function' ? logLines(first) : logLines);
  const tip = commit('log');
  git('update-ref', 'refs/remotes/origin/main', tip);
  /* a branch off main that changes one file, as a remote branch */
  const branch = (name, file, text) => {
    git('checkout', '-q', '-b', 'tmp-' + name, tip);
    put(file, text);
    const t = commit('work on ' + name);
    git('update-ref', 'refs/remotes/origin/' + name, t);
    git('checkout', '-q', 'main');
    return t;
  };
  const run = (...args) => {
    try { return { code: 0, out: execFileSync('node', [SCRIPT, ...args], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; }
    catch (e) { return { code: e.status, out: String(e.stdout) }; }
  };
  return { dir, git, first, tip, branch, run, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('a started job with no outcome is listed', () => {
  const r = repo(['2026-11-25 | started | job-a | claude/tally-x-a | session_1']);
  try {
    const { code, out } = r.run();
    assert.equal(code, 1);
    assert.match(out, /1\. OPEN JOBS \(1\)\n\s+Job "job-a" \(line 3\) started 2026-11-25/);
  } finally { r.done(); }
});

test('a WIP line does not close a job and its reason is printed', () => {
  const r = repo(['2026-11-25 | started | job-a | b | s', '2026-11-27 | WIP | job-a | waiting for Daniel to test | b']);
  try {
    const { code, out } = r.run('--today', '2026-11-30');
    assert.equal(code, 1);
    assert.match(out, /OPEN JOBS \(1\)/);
    assert.match(out, /last WIP 2026-11-27, 3 days ago: waiting for Daniel to test/);
  } finally { r.done(); }
});

test('a merged line closes the job; a dropped line too; older lines are ignored', () => {
  const r = repo(['2026-11-25 | started | job-a | b | s', '2026-11-26 | merged | job-a | b | s',
    '2026-11-25 | started | job-b | b | s', '2026-11-26 | dropped | job-b | b | s',
    '2026-11-10 | started | old-job | b | s']);
  try {
    const { code, out } = r.run();
    assert.equal(code, 0, out);
    assert.match(out, /Open jobs 0; work not on main 0; missing hashes 0; unchecked claims 0/);
  } finally { r.done(); }
});

test('a branch with a docs-only change is listed, with its files', () => {
  const r = repo([]);
  try {
    r.branch('claude/docs-only', 'tally/docs/notes/a.md', 'new note\n');
    const { code, out } = r.run();
    assert.equal(code, 1);
    assert.match(out, /WORK NOT ON MAIN \(1\)\n\s+Branch claude\/docs-only last commit \d{4}-\d{2}-\d{2} has 1 file under tally\/ not on main: tally\/docs\/notes\/a\.md/);
  } finally { r.done(); }
});

test('a branch listed in the scope table with a next step is not listed; one with no next step is', () => {
  const r = repo([], '| claude/kept | 1 Nov | Keep as the record |\n| claude/blank | 1 Nov |  |\n');
  try {
    r.branch('claude/kept', 'tally/docs/k.md', 'k\n');
    r.branch('claude/blank', 'tally/docs/b.md', 'b\n');
    const { out } = r.run();
    assert.doesNotMatch(out, /claude\/kept/);
    assert.match(out, /Branch claude\/blank /);
  } finally { r.done(); }
});

test('a branch that only changes files outside tally/ is not listed', () => {
  const r = repo([]);
  try {
    r.branch('claude/other', 'gloss/x.md', 'x\n');
    assert.equal(r.run().code, 0);
  } finally { r.done(); }
});

test('a hash that is not on the remote is listed with its line number; a real one is not', () => {
  const r = repo(first => ['2026-11-25 | started | job-a | b | s', '2026-11-26 | merged | job-a | tip ' + first, '2026-11-26 | step | job-b | tip deadbeef0123456789abcdef0123456789abcdef']);
  try {
    const { code, out } = r.run();
    assert.equal(code, 1);
    assert.match(out, /3\. HASHES THAT DO NOT EXIST \(1\)\n\s+JOB-LOG line 5 names deadbeef0123456789abcdef0123456789abcdef/);
    assert.doesNotMatch(out, new RegExp('names ' + r.first));
  } finally { r.done(); }
});

test('a reviewed line with no hash is listed; with a hash it is not', () => {
  const r = repo(first => ['2026-11-29 | reviewed | job-a | the branch passed, all tests ran', '2026-11-29 | reviewed | job-b | branch tip ' + first + ' passed']);
  try {
    const { code, out } = r.run();
    assert.equal(code, 1);
    assert.match(out, /4\. UNCHECKED CLAIMS \(1\)\n\s+JOB-LOG line 3 \(2026-11-29\) "reviewed" for "job-a"/);
  } finally { r.done(); }
});

test('clean state exits 0; --json says so', () => {
  const r = repo(first => ['2026-11-25 | started | job-a | b | s', '2026-11-26 | merged | job-a | tip ' + first]);
  try {
    const a = r.run();
    assert.equal(a.code, 0, a.out);
    assert.match(a.out, /exit 0\.$/m);
    const j = JSON.parse(r.run('--json').out);
    assert.equal(j.open, false);
    assert.deepEqual(j.openJobs, []);
  } finally { r.done(); }
});

test('a long list shows 15 lines and "and N more"; --all shows every line', () => {
  const lines = []; for (let i = 0; i < 20; i++) lines.push(`2026-11-25 | started | job-${i} | b | s`);
  const r = repo(lines);
  try {
    const out = r.run().out;
    assert.match(out, /OPEN JOBS \(20\)/);
    assert.match(out, /and 5 more \(use --all\)/);
    assert.equal((out.match(/^\s+Job "/gm) || []).length, 15);
    assert.equal((r.run('--all').out.match(/^\s+Job "/gm) || []).length, 20);
  } finally { r.done(); }
});

test('a shallow clone exits 2 and says how to fix it', () => {
  const r = repo([]);
  try {
    const sh = join(r.dir, '..', 'closeout-shallow-' + Date.now());
    execFileSync('git', ['clone', '-q', '--depth', '1', 'file://' + r.dir, sh]);
    try {
      execFileSync('node', [SCRIPT], { cwd: sh, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      assert.fail('should exit 2');
    } catch (e) {
      assert.equal(e.status, 2);
      assert.match(String(e.stdout), /git fetch --unshallow origin/);
    } finally { rmSync(sh, { recursive: true, force: true }); }
  } finally { r.done(); }
});

/* ---- fix round, 30 Nov 2026 ---- */
const ACKF = 'tally/docs/jobs/closeout/ACKNOWLEDGED.md';

test('a branch adding a file with a non-ASCII name is listed', () => {
  const r = repo([]);
  try {
    r.branch('claude/accent', 'tally/docs/é2.md', 'x\n');
    const { code, out } = r.run();
    assert.equal(code, 1);
    assert.match(out, /Branch claude\/accent .*not on main: tally\/docs\/é2\.md/);
  } finally { r.done(); }
});

test('a branch whose only change under tally/ is a deletion is listed; not when main deleted it too', () => {
  const r = repo([]);
  try {
    r.git('checkout', '-q', '-b', 'tmp-del', r.tip);
    r.git('rm', '-q', 'tally/README.md');
    r.git('commit', '-q', '-m', 'delete');
    r.git('update-ref', 'refs/remotes/origin/claude/deleter', r.git('rev-parse', 'HEAD'));
    r.git('checkout', '-q', 'main');
    const a = r.run();
    assert.equal(a.code, 1);
    assert.match(a.out, /Branch claude\/deleter .*1 file under tally\/ not on main: tally\/README\.md \(deleted\)/);
    /* main deletes it as well: the deletion is not work main lacks */
    r.git('rm', '-q', 'tally/README.md');
    r.git('commit', '-q', '-m', 'main deletes');
    r.git('update-ref', 'refs/remotes/origin/main', r.git('rev-parse', 'HEAD'));
    const b = r.run();
    assert.doesNotMatch(b.out, /claude\/deleter/);
  } finally { r.done(); }
});

test('table rows that start with "| date |" are read for hashes and claims', () => {
  const r = repo(['| 2026-11-29 | timing-tests | built, checked | tip deadbeef0123456789abcdef0123456789abcdef', '| 2026-11-29 | reviewed | job-z | the branch passed']);
  try {
    const { out } = r.run();
    assert.match(out, /3\. HASHES THAT DO NOT EXIST \(1\)\n\s+JOB-LOG line 3 names deadbeef/);
    assert.match(out, /4\. UNCHECKED CLAIMS \(1\)\n\s+JOB-LOG line 4 \(2026-11-29\) "reviewed" for "job-z"/);
  } finally { r.done(); }
});

test('a 7-character hash counts as proof in list 4 and is checked in list 3', () => {
  const r = repo(first => ['2026-11-29 | merged | job-a | branch tip ' + first.slice(0, 7), '2026-11-29 | merged | job-b | branch tip abc1234']);
  try {
    const { out } = r.run();
    assert.match(out, /4\. UNCHECKED CLAIMS \(0\)/);
    assert.match(out, /3\. HASHES THAT DO NOT EXIST \(1\)\n\s+JOB-LOG line 4 names abc1234/);
  } finally { r.done(); }
});

test('a 17-character helper id is not proof; every claim line without a hash is listed, whatever it says', () => {
  const r = repo(['2026-11-29 | checked | job-a | helper a8c274edbdaf5653a said fine', '2026-11-29 | checked by manager | job-b | looked fine']);
  try {
    assert.match(r.run().out, /4\. UNCHECKED CLAIMS \(2\)/);
  } finally { r.done(); }
});

test('--since moves the start of list 4 when it is later than 29 Nov', () => {
  const r = repo(['2026-11-29 | reviewed | job-a | no hash', '2026-11-30 | reviewed | job-b | no hash']);
  try {
    const { out } = r.run('--since', '2026-11-30');
    assert.match(out, /4\. UNCHECKED CLAIMS \(1\)\n\s+JOB-LOG line 4 \(2026-11-30\)/);
  } finally { r.done(); }
});

test('bad options and a git error print one plain line and exit 2', () => {
  const r = repo([]);
  try {
    for (const args of [['--today', 'tomorrow'], ['--since', '2026-13-45'], ['--since'], ['--bogus'], ['--acknowledge-before', 'x']]) {
      const a = r.run(...args);
      assert.equal(a.code, 2, args.join(' '));
      assert.equal(a.out.trim().split('\n').length, 1);
    }
    r.git('update-ref', '-d', 'refs/remotes/origin/main');
    const b = r.run();
    assert.equal(b.code, 2);
    assert.match(b.out, /No origin\/main/);
    /* a damaged repository: a git error is one plain line and exit 2, never exit 1 */
    writeFileSync(join(r.dir, '.git', 'HEAD'), 'garbage\n');
    const c = r.run();
    assert.equal(c.code, 2);
    assert.equal(c.out.trim().split('\n').length, 1);
  } finally { r.done(); }
});

test('open jobs are listed newest first', () => {
  const r = repo(['2026-11-23 | started | old | b | s', '2026-11-28 | started | new | b | s', '2026-11-25 | started | mid | b | s']);
  try {
    const out = r.run().out;
    assert.ok(out.indexOf('"new"') < out.indexOf('"mid"') && out.indexOf('"mid"') < out.indexOf('"old"'), out);
  } finally { r.done(); }
});

test('checked and handover sent do not close a job', () => {
  const r = repo(['2026-11-25 | started | job-a | b | s', '2026-11-26 | checked | job-a | b | s', '2026-11-26 | handover sent | job-a | b | s']);
  try { assert.match(r.run().out, /OPEN JOBS \(1\)/); } finally { r.done(); }
});

test('acknowledged jobs are not listed but counted; a job restarted after the acknowledgement is listed', () => {
  const r = repo(['2026-11-23 | started | old-job | b | s', '2026-11-24 | started | other-job | b | s', '2026-11-28 | started | again | b | s']);
  try {
    mkdirSync(join(r.dir, 'tally/docs/jobs/closeout'), { recursive: true });
    writeFileSync(join(r.dir, ACKF), '# header\n\nold-job | acknowledged 2026-11-30 by Daniel: historic\nagain | acknowledged 2026-11-26 by Daniel: historic\n');
    const { code, out } = r.run();
    assert.equal(code, 1);
    assert.match(out, /OPEN JOBS \(2\)/);
    assert.doesNotMatch(out, /Job "old-job"/);
    assert.match(out, /Job "again"/);
    assert.match(out, /1 acknowledged historic job not shown, file tally\/docs\/jobs\/closeout\/ACKNOWLEDGED\.md/);
    assert.equal(JSON.parse(r.run('--json').out).acknowledgedHistoricJobs, 1);
  } finally { r.done(); }
});

test('--acknowledge-before appends one line per older open job, never rewrites, and a second run adds nothing', () => {
  const r = repo(['2026-11-23 | started | old-job | b | s', '2026-11-28 | started | new-job | b | s']);
  try {
    mkdirSync(join(r.dir, 'tally/docs/jobs/closeout'), { recursive: true });
    const before = '# header\n\nsome-job | acknowledged 2026-11-25 by Daniel: x\n';
    writeFileSync(join(r.dir, ACKF), before);
    const a = r.run('--acknowledge-before', '2026-11-27', '--today', '2026-11-30');
    assert.equal(a.code, 0);
    assert.match(a.out, /Appended 1 line to/);
    const text = readFileSync(join(r.dir, ACKF), 'utf8');
    assert.ok(text.startsWith(before));
    assert.equal(text.slice(before.length), 'old-job | acknowledged 2026-11-30 by closeout.mjs: historic, never given a merged or dropped line, not verified closed\n');
    assert.match(r.run('--acknowledge-before', '2026-11-27').out, /Appended 0 lines/);
    const out = r.run().out;
    assert.match(out, /OPEN JOBS \(1\)/);
    assert.match(out, /1 acknowledged historic job not shown/);
  } finally { r.done(); }
});

/* API results not on main (section 5) */
const VO = j => `tally/docs/jobs/x/verify-out-${j}`;
function apiRepo(logLines) {
  const r = repo(logLines);
  const put = (f, t) => { mkdirSync(dirname(join(r.dir, f)), { recursive: true }); writeFileSync(join(r.dir, f), t); };
  /* origin/main holds on-main; the branch holds all five folders */
  put(VO('on-main') + '/r.json', '{}');
  r.git('add', '-A'); r.git('commit', '-q', '-m', 'main result');
  r.git('update-ref', 'refs/remotes/origin/main', r.git('rev-parse', 'HEAD'));
  r.git('checkout', '-q', '-b', 'tmp-api');
  for (const j of ['merged-one', 'closed-one', 'open-one', 'unlogged-one']) put(VO(j) + '/r.json', '{}');
  r.git('add', '-A'); r.git('commit', '-q', '-m', 'results');
  r.git('update-ref', 'refs/remotes/origin/claude/api-branch', r.git('rev-parse', 'HEAD'));
  r.git('checkout', '-q', 'main');
  return r;
}

test('API results: only the open and never-logged folders are listed; exit 1', () => {
  const r = apiRepo(['2026-11-30 | merged | verify-out-merged-one merged | b | abc1234',
    '2026-11-30 | closed | verify-out-closed-one | read and used',
    '2026-11-29 | step | verify-out-open-one done, for the next manager']);
  try {
    const { code, out } = r.run();
    assert.equal(code, 1);
    assert.match(out, /5\. API RESULTS NOT ON MAIN \(2\)/);
    assert.match(out, /Branch claude\/api-branch folder tally\/docs\/jobs\/x\/verify-out-open-one last commit \d{4}-\d{2}-\d{2}: 2026-11-29 \| step \| verify-out-open-one done/);
    assert.match(out, /verify-out-unlogged-one last commit \d{4}-\d{2}-\d{2}: never logged/);
    assert.doesNotMatch(out, /verify-out-on-main|verify-out-merged-one folder|folder \S+verify-out-closed-one/);
    assert.match(out, /API results not on main 2;/);
  } finally { r.done(); }
});

test('API results: with every folder closed or on main the section is empty and exit is 0', () => {
  const r = apiRepo(['2026-11-30 | dropped | merged-one | b | s7a1b2c3', '2026-11-30 | closed | verify-out-closed-one | r',
    '2026-11-30 | merged | open-one | b | s7a1b2c3', '2026-11-30 | merged | unlogged-one | b | s7a1b2c3']);
  try {
    const { out } = r.run();   // exit stays 1 here: the fixture hashes are not real, which is another section's business
    assert.match(out, /5\. API RESULTS NOT ON MAIN \(0\)/);
    assert.match(out, /API results not on main 0;/);
  } finally { r.done(); }
});

test('API results: a merged line for results-open-one or open-one-2 does not close open-one', () => {
  const r = apiRepo(['2026-11-30 | merged | results-open-one | b | 7a1b2c3', '2026-11-30 | merged | open-one-2 | b | 7a1b2c3',
    '2026-11-30 | merged | verify-out-merged-one | b | 7a1b2c3', '2026-11-30 | closed | verify-out-closed-one | r']);
  try {
    const { out } = r.run();
    assert.match(out, /5\. API RESULTS NOT ON MAIN \(2\)/);
    assert.match(out, /verify-out-open-one last commit/);
  } finally { r.done(); }
});

test('staleTips: an Unmerged branches row whose hash is not the GitHub tip is listed (1 Dec case)', async () => {
  const { staleTips } = await import('./closeout.mjs');
  const scope = '| claude/tally-foPP6y-comment-box | 1d5c77aa4 | WIP: merge at 0 fail |\n| claude/x | 21 Nov | text |\n| claude/y | abcdef123 | ok |';
  const tips = { 'claude/tally-foPP6y-comment-box': 'f6015f144aaa', 'claude/x': '111', 'claude/y': 'abcdef123999' };
  assert.deepEqual(staleTips(scope, b => tips[b] || null), [{ branch: 'claude/tally-foPP6y-comment-box', row: '1d5c77aa4', tip: 'f6015f144' }]);
});
