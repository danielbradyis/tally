// Checks for the mechanical faults found by the fly walks (checks/2026-11-18 fly studies walked.md). Run from tally/:
//   node --test tools/session-tester/test/flyfaults.test.mjs
// 1. The article follows the pack word put after it: "an incubator", not "a incubator" (walk flies-faults-article).
// 2. Typed group names keep the case typed: "Canton-S", "GAL4>UAS-lipX", "Mutant line" (walk flies-faults-names-units).
// 3. A unit typed at o_unit_0 ("Use another unit", trial 6 fix 2) is the unit shown from then on: "µg TAG per µg protein" (same walk, s_e_mean).
// Each walk builds the page afresh into a temporary folder and must reach the end with no problems.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
const here = import.meta.dirname, root = resolve(here, '..');
const page = join(mkdtempSync(join(tmpdir(), 'tester-fly-')), 'trial.html');
execFileSync(process.execPath, [join(root, 'build.mjs'), page]);
const walk = name => spawnSync(process.execPath, [join(here, 'walk.mjs'), 'flies', join(here, name)], { env: { ...process.env, EXPECT_END: '1', TRIAL_PAGE: page }, encoding: 'utf8', timeout: 170000 });

for (const [what, file] of [['the article follows the word ("an incubator")', 'flies-faults-article.json'],
  ['typed names keep their case, and a typed unit is used', 'flies-faults-names-units.json']]) {
  test(what, { timeout: 180000 }, () => {
    const r = walk(file);
    assert.equal(r.status, 0, `${file}:\n${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /no problems/);
  });
}
