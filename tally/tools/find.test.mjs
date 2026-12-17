import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const tool = join(dirname(fileURLToPath(import.meta.url)), 'find.mjs');
const root = mkdtempSync(join(tmpdir(), 'find-'));
function put(rel, text) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
}
put('tally/docs/JOB-LOG.md', 'Papers module planned\nnothing here\nRank-Biserial done and papers too\n');
put('tally/docs/research/2026-11-01-papers-notes.md', 'unrelated line\n');
put('tally/docs/jobs/many/log.md', Array.from({ length: 20 }, (_, i) => `zebra line ${i}`).join('\n') + '\n');
put('tally/docs/design/raw/2026-11-10-a.txt', 'quokka old\n');
put('tally/docs/design/raw/2026-11-20-b.txt', 'quokka new\n');
const run = (...a) => execFileSync('node', [tool, ...a], { env: { ...process.env, FIND_ROOT: root }, encoding: 'utf8' });

test('finds a word, case-insensitive, with file:line', () => {
  const o = run('PAPERS');
  assert.match(o, /tally\/docs\/JOB-LOG\.md:1: Papers module planned/);
  assert.match(o, /papers-notes\.md: \(file name\)/);
});
test('all words must be on the line', () => {
  const o = run('papers', 'rank-biserial');
  assert.match(o, /JOB-LOG\.md:3:/);
  assert.doesNotMatch(o, /JOB-LOG\.md:1:/);
});
test('phrase', () => {
  assert.match(run('module planned'), /JOB-LOG\.md:1:/);
});
test('cap and --all', () => {
  const o = run('zebra');
  assert.match(o, /5 more, add --all/);
  assert.equal(o.split('\n').filter((l) => l.includes('zebra line')).length, 15);
  const a = run('zebra', '--all');
  assert.doesNotMatch(a, /add --all/);
  assert.equal(a.split('\n').filter((l) => l.includes('zebra line')).length, 20);
});
test('newest first for dated files', () => {
  const o = run('quokka');
  assert.ok(o.indexOf('2026-11-20-b') < o.indexOf('2026-11-10-a'));
});
test('places searched line and no match', () => {
  assert.match(run('papers'), /Places searched: .*JOB-LOG.*MISTAKES.*code/);
  assert.match(run('xyzzynotthere'), /^none found in: .*STATS-LIST.*code/);
});
