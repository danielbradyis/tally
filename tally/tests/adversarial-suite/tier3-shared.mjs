// Runs one slice of the 148 list-only tests through the smoke harness and prints how many went each way. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tier3Ids } from './lib.mjs';
import { smoke } from './smoke.mjs';

const WHAT = { crash: 'no crash or exception', 'refusal-reason': 'a refusal carries a reason', 'ledger-1': 'ledger arithmetic', 'silent-exclusion': 'no silent uncounted exclusion', 'text-undefined': 'no undefined or NaN in any text produced' };
export function runSlice(slice, of) {
  const ids = tier3Ids().filter((_, i) => i % of === slice), tally = { ids: 0, drivable: 0, refusalPath: 0, mutations: 0 };
  for (const id of ids) {
    test(`tier 3 ${id}`, { timeout: 300000 }, async t => {
      const f = await smoke(id);
      tally.ids++; tally.mutations += f.runs; if (f.ways.built) tally.drivable++; else tally.refusalPath++;
      console.log(`adversarial tier 3 ${id}: ${f.runs} mutations, ${f.ways.built} built and ${f.ways.ranEngine} ran in the engine, ${f.ways.refused} refused cleanly (${[...f.reasons].map(x => x.join('x')).slice(0, 2).join(', ')})`);
      for (const [inv, what] of Object.entries(WHAT)) await t.test(`${id}: ${what}`, () => assert.equal(f.count(inv), 0, `${id} [${inv}] ` + f.text(inv)));
    });
  }
  test(`tier 3 slice ${slice + 1} of ${of} summary`, () => { console.log(`adversarial tier 3 slice ${slice + 1}/${of}: ${tally.ids} tests, ${tally.mutations} mutations; ${tally.drivable} driven from the generic sheet, ${tally.refusalPath} covered by the refusal path only`); });
}
