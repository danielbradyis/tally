// Tier 1 (deep, seeded, about 200 datasets each): two and three independent groups, cages, onesample. Run: node --test tests/adversarial-suite/
// Invariants: ledger arithmetic and independent count, every surface states the engine's own n, reversing outcome columns changes nothing, Word file, no false claims.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import { exercise } from './driver.mjs';
import { asSubtests } from './run-helpers.mjs';

for (const id of ['welch', 'mannwhitney', 'kruskal', 'nested', 'onesample']) {
  test(`tier 1 ${id}`, { timeout: 300000 }, async t => { await asSubtests(t, id, await exercise(id, 200, {})); });
}
