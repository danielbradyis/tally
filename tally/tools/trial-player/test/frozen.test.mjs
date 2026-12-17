// tools/trial-player/questions.json is frozen (19 November 2026, faults.md section E task 7): the session tester's
// questions.json is the one live question set. This test fails if the frozen copy changes. Do not edit it; change
// tools/session-tester/questions.json instead.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const FROZEN = 'e44fc73a04e1ad750a5f57a5f1a69b3c89a05f3e018282c770338cd074518514';
test('the trial player question set is frozen', () => {
  const h = createHash('sha256').update(readFileSync(new URL('../questions.json', import.meta.url), 'utf8').replace(/\r\n/g, '\n')).digest('hex');
  assert.equal(h, FROZEN, 'tools/trial-player/questions.json changed: it is frozen; edit tools/session-tester/questions.json');
});
