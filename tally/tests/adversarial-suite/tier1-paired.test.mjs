// Tier 1: paired, repeated and two-factor designs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import { exercise } from './driver.mjs';
import { asSubtests } from './run-helpers.mjs';

for (const id of ['pairedt', 'wilcoxon', 'rmanova', 'friedman', 'mixedanova', 'twoway']) {
  test(`tier 1 ${id}`, { timeout: 300000 }, async t => { await asSubtests(t, id, await exercise(id, 200, {})); });
}
