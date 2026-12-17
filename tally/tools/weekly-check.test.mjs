import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLostWork, parseListed, parseMissing, isKnown, decide, report } from './weekly-check.mjs';

const lost = [
  'claude/a | 2026-11-21 | changed 5 | not on main 3 | tally 3 | tally code 2',
  '    code: tally/engine/x.js, tally/tools/y.mjs',
  'claude/b | 2026-11-19 | changed 9 | not on main 9 | tally 9 | tally code 0',
  'claude/c | 2026-11-18 | changed 1 | not on main 1 | tally 1 | tally code 1',
  '    code: tally/source/z.js',
].join('\n');
const scope = '## X\n\n## Unmerged branches\n\nText\n\n| Branch | Last commit | Next action |\n|---|---|---|\n| claude/a | 21 Nov | keep |\n| `claude/q` | 1 Nov | keep |\n\n## Next\n| claude/c | x | y |\n';
const logged = 'hashes named 10 found on GitHub 7 not found 3\nffa2f6074 | f | l\ned25519 | f | l\nabc1234 | f | l\n';

test('parseLostWork keeps only branches with tally code', () => assert.deepEqual(parseLostWork(lost), ['claude/a', 'claude/c']));
test('parseListed reads only the Unmerged branches table', () => assert.deepEqual(parseListed(scope), ['claude/a', 'claude/q']));
test('parseListed without the section', () => assert.deepEqual(parseListed('# none'), []));
test('parseMissing skips the summary line', () => assert.deepEqual(parseMissing(logged), ['ffa2f6074', 'ed25519', 'abc1234']));
test('isKnown matches by prefix', () => { assert.ok(isKnown('fa3287bb1')); assert.ok(!isKnown('abc1234')); });
test('decide: unlisted lost branch fails', () => {
  const r = decide({ lostBranches: ['claude/a', 'claude/c'], listed: ['claude/a'], archived: [], missing: [] });
  assert.deepEqual(r.newLost, ['claude/c']); assert.ok(r.fail);
});
test('decide: archived branch passes', () => assert.ok(!decide({ lostBranches: ['claude/c'], listed: [], archived: ['claude/c'], missing: [] }).fail));
test('decide: only known missing hashes pass', () => assert.ok(!decide({ lostBranches: [], listed: [], archived: [], missing: ['ffa2f6074', 'fa3287bb', 'ed25519'] }).fail));
test('decide: new missing hash fails', () => assert.deepEqual(decide({ lostBranches: [], listed: [], archived: [], missing: ['abc1234'] }).newMissing, ['abc1234']));
test('report names the result', () => {
  assert.match(report(decide({ lostBranches: [], listed: [], archived: [], missing: [] }), 'a', 'b'), /pass/);
  assert.match(report(decide({ lostBranches: ['x'], listed: [], archived: [], missing: [] }), 'a', 'b'), /FAIL/);
});
