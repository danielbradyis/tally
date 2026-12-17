// Turns the failures collected for one registered test into node:test subtests, one per invariant. MIT License, Copyright (c) 2026 Daniel Brady.
import assert from 'node:assert/strict';
export const INVARIANTS = [
  ['crash', 'no crash or exception'], ['refusal-reason', 'a refusal always carries a reason'], ['ledger-1', 'ledger arithmetic: entered = analysed + omitted, each unit once, consistent'],
  ['ledger-4', 'the exclusion set: a mark or blank changes the analysed set exactly as the independent count says'], ['reverse-3', 'reversing the outcome columns changes no outcome'],
  ['n-2', 'engine n = Methods n = Table 1 n = caption n = SI n = ARRIVE n'], ['figure-5', 'figure drawn groups and caption counts match the test'], ['docx-6', 'the Word file is valid, whole and free of undefined, NaN and a false 0.00'],
  ['claim-7', 'no false claim (all used, approved by, before the data)'], ['text-undefined', 'no undefined, NaN or [object Object] in any text'], ['metamorphic', 'a data change that must change nothing changes nothing'],
];
export async function asSubtests(t, id, f, extra = '') {
  console.log(`adversarial ${id}: ${f.runs} datasets, ${f.ok} ran, ${f.refused} refused cleanly, ${f.reports || 0} reports written, ${f.reportRefused || 0} report refusals${extra}`);
  for (const [inv, what] of INVARIANTS) await t.test(`${id}: ${what}`, () => assert.equal(f.count(inv), 0, `${id} [${inv}] ` + f.text(inv)));
}
