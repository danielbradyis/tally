// Tier 1: Welch ANOVA on three groups and technical replicates (72 IDs x 3 wells). The report is written for every third dataset (the engine takes 0.35 s a report).
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import { exercise } from './driver.mjs';
import { asSubtests } from './run-helpers.mjs';

for (const id of ['welchanova', 'replicates']) {
  test(`tier 1 ${id}`, { timeout: 300000 }, async t => { await asSubtests(t, id, await exercise(id, 200, { reportEvery: 3 })); });
}
