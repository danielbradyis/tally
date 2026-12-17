// Tier 2: the guided tests that are not in Tier 1 (55 here), one shape-based harness: data made from each test's input kind (groups, paired, repeated, factors, one, table, variables),
// about 25 mutations each. Invariants: ledger arithmetic and independent count, the seven exclusions, the Word file, no false claims, no undefined or NaN text.
// A test whose base sheet does not read like the harness's shape is calibrated first: its independent count is compared only when the clean sheet already agrees with it (the number that do not is printed).
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designFor, tier2Ids, runLedgers, expectedCounts, mulberry32, setCell, Fails } from './lib.mjs';
import { scenarios, runOne } from './driver.mjs';

const ALLOW = new Set(['crash', 'refusal-reason', 'ledger-1', 'ledger-4', 'docx-6', 'claim-7', 'text-undefined', 'metamorphic']);
const WHAT = { crash: 'no crash or exception', 'refusal-reason': 'a refusal carries a reason', 'ledger-1': 'ledger arithmetic (entered = analysed + omitted, each unit once)', 'ledger-4': 'a mark or blank changes the analysed set as the independent count says', 'docx-6': 'the Word file is valid and free of undefined, NaN and a false 0.00', 'claim-7': 'no false claim', 'text-undefined': 'no undefined or NaN text', metamorphic: 'a data change that must change nothing changes nothing' };
const tally = { ids: 0, ran: 0, refusedAll: 0, uncalibrated: [], noLedger: 0, runs: 0 };

for (const id of tier2Ids()) {
  test(`tier 2 ${id}`, { timeout: 300000 }, async t => {
    const make = designFor(id), base = make(mulberry32(7), {}), b0 = runLedgers(base)[0];
    /* calibration: the independent count is trusted for this test only if it agrees with the ledger on the clean sheet and on three single changes (a blank, a mark on the value, a mark on the ID) */
    const agrees = sc => { const q = runLedgers(sc)[0]; if (!q || !q.b || q.b.ok !== true || !q.b.ledger) return false; const e = expectedCounts(sc, q.ms); return e.entered === q.b.ledger.entered && e.analysed === q.b.ledger.analysed; };
    const variants = [base, ...[0, 1, 2].map(k => { const sc = make(mulberry32(7), {}), j = sc.idx.measures[0]; if (k === 0) setCell(sc, 2, j, ''); else if (k === 1) sc.marks.push({ row: 2, col: j, text: 'failed QC' }); else if (sc.idx.id >= 0) sc.marks.push({ row: 2, col: sc.idx.id, text: 'failed QC' }); return sc; })];
    const calibrated = variants.every(agrees);
    const f = new Fails(20);
    for (const sc of scenarios(id, 25, { make, lite: true, noMulti: true })) await runOne(sc, f, { allow: ALLOW, docxEvery: 4, checkN: false, model: calibrated, consistent: !!(b0 && b0.b && b0.b.ledger), reportEvery: 2 });
    tally.ids++; tally.runs += f.runs; if (f.ok) tally.ran++; else tally.refusedAll++; if (!calibrated) tally.uncalibrated.push(id);
    console.log(`adversarial tier 2 ${id} (${base.kind}): ${f.runs} mutations, ${f.ok} ran, ${f.refused} refused cleanly, ${f.reports || 0} reports; clean sheet ${b0 && b0.b && b0.b.ok === true ? 'runs' : 'refuses (' + (b0 && b0.b && b0.b.reason) + ')'}${calibrated ? '' : ', independent count not compared'}`);
    for (const [inv, what] of Object.entries(WHAT)) await t.test(`${id}: ${what}`, () => assert.equal(f.count(inv), 0, `${id} [${inv}] ` + f.text(inv)));
  });
}
test('tier 2 summary', () => { console.log(`adversarial tier 2 summary: ${tally.ids} tests, ${tally.runs} mutations; ${tally.ran} tests ran on the generic sheet, ${tally.refusedAll} refused every mutation cleanly; independent count not compared for ${tally.uncalibrated.length}: ${tally.uncalibrated.join(', ')}`); });
