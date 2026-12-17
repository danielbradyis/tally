// Job learn-engine (2 Dec 2026): the two long simulations of Learn (Lesson 7, 1,000 experiments; Lesson 9, 2,000 experiments)
// finish within a limit (2 s) on the main engine. Fails before the lean welch/student entry (about 9 s and 30 s).
// Run from tally/: node build.mjs && node --test tests/learn-speed-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, openLesson, runIt } from './learn-harness.mjs';

const LIMIT_MS = 2000;
let page;
before(async () => { page = await openPage(); });
test.after(async () => { if (page) await page.b.close(); });
for (const id of ['independence', 'variance']) {
  test(`Learn lesson ${id}: the simulation run finishes within ${LIMIT_MS} ms`, { timeout: 200000 }, async () => {
    await openLesson(page.p, id);
    const t0 = Date.now(); await runIt(page.p, id); const ms = Date.now() - t0 - 300; // runIt ends with a 300 ms wait
    console.log(`# ${id}: ${ms} ms`);
    assert.ok(ms <= LIMIT_MS, `${id} took ${ms} ms`);
    assert.deepEqual(page.errors, []);
  });
}
