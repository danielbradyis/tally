// Test for the row parsing of tally/tools/archive-branches.mjs (no git, no files).  node --test tally/tools/archive-branches.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockedBranches } from './archive-branches.mjs';

const page = [
  '## Other', '| claude/not-here | NEVER MERGE |', '',
  '## Unmerged branches', '', '| Branch | Last commit | Next action |', '|---|---|---|',
  '| claude/a | 18 Nov | Keep; "never merge them" |',
  '| `claude/b` | 24 Nov | NEVER MERGE: GPL source |',
  '| claude/c | 21 Nov | follows the GPL-3 source |',
  '| claude/d | 21 Nov | licence problem |',
  '| claude/ok | 21 Nov | MERGED into main; keep |',
  '| Other unmerged branches (105) | | never merge anything |',
  '', '## Next', '| claude/after | never merge |',
].join('\n');

test('rows that say never merge, GPL or licence are blocked; others and other sections are not', () => {
  const r = blockedBranches(page);
  assert.deepEqual(r.map(x => x.branch), ['claude/a', 'claude/b', 'claude/c', 'claude/d']);
  assert.equal(r[1].why, 'NEVER MERGE');
});
test('empty or odd input gives nothing', () => {
  assert.deepEqual(blockedBranches(''), []);
  assert.deepEqual(blockedBranches(null === 1 ? '' : '## Unmerged branches\n|---|\n'), []);
});
