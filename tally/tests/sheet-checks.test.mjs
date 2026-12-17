// Datasheet checks (job stats-g1-s4, 9 Dec 2026; rows 1.14 to 1.17): the parts of source/web/sheet-checks.js that decide anything without the page:
// the reading of a cell ("<0.5" is below the limit 0.5, never 0, the limit or missing), the constant and rounding rules (equal to the engine's
// zerotest.mjs), the rules typed into boxes in the engine's form, and the plan's line. The screens: tests/sheet-checks-page.test.mjs.
// Run from tally/: node --test tests/sheet-checks.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ssIsZero, nearTies } from '../engine/results/zerotest.mjs';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
/* project.js gives the rules' shape check (valueRules) the sealed record goes through; it needs only UI and the words at load */
const ctx = vm.createContext({ UI: { el() {} }, TALLY_T: { tr: (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] !== undefined ? String(v[k]) : m)) } });
vm.runInContext(readFileSync(path.join(web, 'project.js'), 'utf8'), ctx);
vm.runInContext(readFileSync(path.join(web, 'data.js'), 'utf8'), ctx);
vm.runInContext(readFileSync(path.join(web, 'sheet-checks.js'), 'utf8'), ctx);
const C = ctx.TallySheetChecks, plain = v => JSON.parse(JSON.stringify(v));

test('a cell: numbers, values below a limit in every written form, text and blanks', () => {
  assert.deepEqual(plain(C.readCell('1.5')), { kind: 'number', value: 1.5 });
  for (const s of ['<0.5', '< 0.5', '<=0.5', '≤0.5', ' <0.5 ', '<.5', '<5e-1']) assert.deepEqual(plain(C.readCell(s)), { kind: 'below', limit: 0.5 }, s);
  for (const s of ['ND', '<', '<abc', '0.5<', '<0,5', '>0.5', '<0.5 mg']) assert.equal(C.readCell(s).kind, 'text', s);
  for (const s of ['', '  ', null, undefined]) assert.equal(C.readCell(s).kind, 'blank');
});

test('constant up to rounding, as zerotest.mjs ssIsZero; near ties as zerotest.mjs nearTies', () => {
  const ss = a => { const m = a.reduce((s, v) => s + v, 0) / a.length; return a.reduce((s, v) => s + (v - m) ** 2, 0); };
  const cases = [[0.1, 0.3 - 0.2], [0.1, 0.1, 0.1], [5, 5], [0, 0], [1, 2], [1e-9, 2e-9], [100, 100 + 1e-12], [0.1, 0.30000000000000004 - 0.2, 0.1], [1e6, 1e6 + 1e-6]];
  for (const a of cases) assert.equal(C.constant(a), ssIsZero(ss(a), a), JSON.stringify(a));
  assert.equal(C.constant([0.1, 0.3 - 0.2]), true, 'decimal constants are constant');
  for (const a of [[0.1, 0.3 - 0.2, 1], [1, 2, 3], [1, 1.0000000000001], [0, 1e-300]]) assert.equal(C.nearTies(a), nearTies(a), JSON.stringify(a));
});

test('the rules typed into the boxes, in the engine\'s form, and their refusals', async () => {
  const q = plain(C.rulesOf({ Zinc: { min: '0', max: ' 100 ', integer: false, allowed: '' }, Site: { min: '', max: '', integer: false, allowed: 'A, B, 3' }, Q1: { min: '', max: '', integer: true, allowed: '' }, Empty: { min: '', max: '', integer: false, allowed: '' } }));
  assert.deepEqual(q, { rules: [{ column: 'Zinc', min: 0, max: 100 }, { column: 'Site', allowed: ['A', 'B', 3] }, { column: 'Q1', integer: true }] });
  assert.match(C.rulesOf({ Zinc: { min: 'ten' } }).reason, /minimum for Zinc is not a number/);
  assert.match(C.rulesOf({ Zinc: { min: '5', max: '1' } }).reason, /above its maximum/);
  const E = await load(), s = await E.seal_value_rules({ rules: q.rules });
  assert.equal(s.ok, true); assert.match(s.sha256, /^[0-9a-f]{64}$/);
  const line = C.planLine({ plan: { valueRules: { rules: s.rules, sha256: s.sha256 } } });
  assert.equal(line, `Zinc: at least 0, at most 100; Site: one of A, B, 3; Q1: whole numbers (SHA-256 ${s.sha256.slice(0, 12)})`);
  assert.equal(C.planLine({ plan: {} }), '', 'no rules: no line, so an older plan seals as before');
});

test('fix 1: a sealed plan\'s line comes from the sealed record, never from a changed copy on the plan', () => {
  const sealedRules = { rules: [{ column: 'Zinc', max: 100 }], sha256: 'a'.repeat(64), version: 1 };
  const plan = { valueRules: { rules: [{ column: 'Zinc', max: 1000 }], version: 1 }, sealed: { record: { valueRules: sealedRules }, sha256: 'x' } };
  assert.equal(C.planLine({ plan }), `Zinc: at most 100 (SHA-256 ${'a'.repeat(12)})`);
  assert.equal(C.planLine({ plan: { valueRules: plan.valueRules, sealed: { record: {} } } }), '', 'sealed without rules: none, whatever the plan holds');
});

test('round 2: a sealed record whose rules fail the shape check is read as no rules, never thrown on', () => {
  for (const bad of [{ rules: [null] }, { rules: [{ column: 5 }] }, { rules: 'x' }, [1], 'x'])
    assert.equal(C.planLine({ plan: { valueRules: { rules: [{ column: 'Zinc', max: 1 }] }, sealed: { record: { valueRules: bad } } } }), '', JSON.stringify(bad));
});
