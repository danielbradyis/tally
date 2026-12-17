// The independent blind check (203 cases C001-C203, 33 datasets S01-S33; tally/docs/jobs/external-check-2026-12-04/) as a permanent
// regression test against the LIVE chooser (tools/session-tester/choice.js, TrialChoice.choose). Each encoded case runs through the chooser and
// its answer is compared with the snapshot BLIND-CHECK-SNAPSHOT.csv (the live answer on 5 Dec 2026, with task_a's answer, the November walk
// answer and the COMPARISON.md class beside it). A case whose facts cannot be taken from CASES.csv or the dataset README is listed in
// BLIND-CHECK-FIXTURE.json as not encoded, with the reason. Rewriting the snapshot is deliberate: node tools/blind-check-run.mjs --write
// Run from tally/: node --test tests/blind-check.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, live, readSnapshot, relation, taskA, comparisonClass } from '../tools/blind-check-run.mjs';

const fx = fixture(), snap = readSnapshot(), ta = taskA();
const encoded = fx.filter((e) => e.facts);

test('the fixture lists every case and dataset once', () => {
  const ids = fx.map((e) => e.id);
  assert.equal(new Set(ids).size, 236);
  for (let i = 1; i <= 203; i++) assert.ok(ids.includes('C' + String(i).padStart(3, '0')), 'C' + i);
  for (let i = 1; i <= 33; i++) assert.ok(ids.includes('S' + String(i).padStart(2, '0')), 'S' + i);
  for (const e of fx.filter((x) => !x.facts)) assert.ok(e.notEncoded && e.notEncoded.length > 20, `${e.id} has no reason`);
});

test('the snapshot holds exactly the encoded entries', () => {
  assert.deepEqual(snap.map((r) => r.id), encoded.map((e) => e.id));
});

test('no snapshot row is left as "differs (check by hand)"; a serious difference is marked as a known difference', () => {
  for (const r of snap) {
    assert.ok(!/check by hand/.test(r.relation), `${r.id}: ${r.relation}`);
    if (/^serious/.test(r.relation)) assert.ok(r.known_difference, `${r.id} is serious and not marked as a known difference`);
  }
});

for (const e of encoded) {
  test(`${e.id}: the live chooser still gives the snapshot answer`, () => {
    const s = snap.find((r) => r.id === e.id), lv = live(e);
    assert.equal(lv.chosen, s.chosen, `${e.id}: the chooser now says ${lv.chosen}, the snapshot says ${s.chosen} (task_a: ${ta[e.id].analysis.slice(0, 60)}; COMPARISON class: ${comparisonClass(e.id)})`);
    assert.equal(relation(e, lv, ta[e.id]), s.relation, `${e.id}: relation to task_a changed`);
  });
}
