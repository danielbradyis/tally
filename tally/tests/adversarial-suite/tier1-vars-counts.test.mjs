// Tier 1: correlation, regression, counts, survival and the four-parameter curve. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import { exercise } from './driver.mjs';
import { asSubtests } from './run-helpers.mjs';

for (const id of ['pearson', 'spearman', 'regression', 'fisher', 'chisq', 'mcnemar', 'kaplanmeier', 'fourpl']) {
  test(`tier 1 ${id}`, { timeout: 300000 }, async t => { await asSubtests(t, id, await exercise(id, 200, id === 'fourpl' ? { reportEvery: 2 } : {})); });
}
