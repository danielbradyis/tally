// Tier 1: the Figure Designer. Every graph of the Graphs tab and the split by another column (forward, reverse back, one-row groups, more than 8 groups), about 200 sheets each;
// what is drawn, what the caption says and what the ledger and an independent count say must agree. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exerciseFigure, GRAPHS } from './figs.mjs';

const INV = [['crash', 'no crash'], ['refusal-reason', 'a refusal carries a reason'], ['figure-5', 'drawn series, caption n and tested groups agree with the sheet'], ['ledger-4', 'the ledger agrees with the independent count'], ['ledger-1', 'ledger arithmetic'], ['text-undefined', 'no undefined or NaN in the caption']];
for (const graph of GRAPHS) {
  test(`tier 1 figure ${graph}`, { timeout: 300000 }, async t => {
    const f = exerciseFigure(graph, 200);
    console.log(`adversarial figure ${graph}: ${f.runs} sheets, ${f.ok} drawn, ${f.refused} refused cleanly`);
    for (const [inv, what] of INV) await t.test(`figure ${graph}: ${what}`, () => assert.equal(f.count(inv), 0, `${graph} [${inv}] ` + f.text(inv)));
  });
}
