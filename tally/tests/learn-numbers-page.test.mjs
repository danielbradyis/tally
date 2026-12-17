// Job learn-engine step 1 (1 Dec 2026): one test per Learn lesson pins the numbers the lesson shows on its fixed starting dots
// (and after its run button where it has one), as they were before the lessons moved to the main engine. The pinned file,
// tests/learn-numbers.json, holds every number; a difference is a wrong number until a documented cause says otherwise
// (docs/jobs/learn-engine/MAP.md, "Differences").
// Run from tally/: node build.mjs && node --test tests/learn-numbers-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { IDS, openPage, openLesson, shown, runIt, RUNS } from './learn-harness.mjs';

const GOLD = JSON.parse(readFileSync(new URL('./learn-numbers.json', import.meta.url), 'utf8'));
let page;
before(async () => { page = await openPage(); });
test.after(async () => { if (page) await page.b.close(); });

for (const id of IDS) {
  test(`Learn lesson ${id}: the numbers on its starting dots`, { timeout: 200000 }, async () => {
    await openLesson(page.p, id);
    assert.deepEqual(await shown(page.p), GOLD[id].start);
    if (RUNS[id]) { await runIt(page.p, id); assert.deepEqual(await shown(page.p), GOLD[id].after); }
    assert.deepEqual(page.errors, []);
  });
}
