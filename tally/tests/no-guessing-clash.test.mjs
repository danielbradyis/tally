// No guessing (job no-guessing, 4 Dec 2026): an answer the sheet contradicts is kept and flagged (TallyHandover.clash);
// the question flow raises it at the end of the part that asked it. Daniel's two examples: the same ID in two groups
// when the answer was "different ones on each side"; a holder column with several in a holder when the answer was
// "each lived alone". Nested data (larvae inside cages) are checked too (TALLY-RULES, Checking work 4). Data invented.
// Run from tally/: node --test tests/no-guessing-clash.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const tally = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({ console }); ctx.globalThis = ctx;
vm.runInContext(fs.readFileSync(path.join(tally, 'source/web/handover.js'), 'utf8'), ctx, { filename: 'handover.js' });
const H = ctx.TallyHandover;
const col = (name, ...cells) => ({ name, cells });
const L = (roles, sheet = {}) => ({ sheet: Object.assign({ layout: 'long' }, sheet), cols: roles.map(role => ({ role })) });
const clash = (cols, labels, facts) => JSON.parse(JSON.stringify(H.clash({ cols, labels, facts })));

const sameIdTwoGroups = [col('Mouse', 'M1', 'M2', 'M3', 'M1'), col('Diet', 'A', 'A', 'B', 'B'), col('Weight', '20', '21', '22', '23')];
const eachOnce = [col('Mouse', 'M1', 'M2', 'M3', 'M4'), col('Diet', 'A', 'A', 'B', 'B'), col('Weight', '20', '21', '22', '23')];
const larvae = [col('Larva', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6'), col('Cage', 'C1', 'C1', 'C1', 'C2', 'C2', 'C2'), col('Diet', 'A', 'A', 'A', 'B', 'B', 'B'), col('Length', '5', '6', '5', '7', '8', '7')];

test('the same ID in two groups after "each has one or the other": flagged on o_cross, with the IDs', () => {
  for (const cross of ['one', 'matched']) assert.deepEqual(clash(sameIdTwoGroups, L(['id', 'given', 'measure']), { cross }), [{ code: 'id_in_two_groups', screen: 'o_cross', examples: ['M1'] }]);
});
test('each ID once: no flag; "each has both" with every ID in one group only: flagged', () => {
  assert.deepEqual(clash(eachOnce, L(['id', 'given', 'measure']), { cross: 'one' }), []);
  assert.deepEqual(clash(eachOnce, L(['id', 'given', 'measure']), { cross: 'both' }), [{ code: 'id_one_group', screen: 'o_cross', examples: [] }]);
  assert.deepEqual(clash(sameIdTwoGroups, L(['id', 'given', 'measure']), { cross: 'both' }), [], 'an ID under both: as answered');
  const orders = [col('Person', 'P1', 'P1', 'P2', 'P2'), col('Order', 'AB', 'AB', 'BA', 'BA'), col('Score', '1', '2', '3', '4')];
  assert.deepEqual(clash(orders, L(['id', 'given', 'measure']), { cross: 'both' }), [], 'a column of orders (AB, BA) with two rows to each person: not flagged');
});
test('larvae inside cages after "each lived alone": flagged on o_together, with the cages', () => {
  assert.deepEqual(clash(larvae, L(['id', 'holder', 'given', 'measure']), { together: 'alone' }), [{ code: 'holder_shared', screen: 'o_together', examples: ['C1', 'C2'] }]);
  assert.deepEqual(clash(larvae, L(['id', 'holder', 'given', 'measure']), { together: 'together' }), [], 'kept together: as answered');
});
test('one larva to a cage, measured once: no flag; the panel saying they shared a holder: flagged', () => {
  const alone = [col('Larva', 'L1', 'L2'), col('Cage', 'C1', 'C2'), col('Length', '5', '6')];
  assert.deepEqual(clash(alone, L(['id', 'holder', 'measure']), { together: 'alone' }), []);
  assert.deepEqual(clash(alone, L(['id', 'holder', 'measure'], { together: true }), { together: 'alone' }), [{ code: 'holder_shared', screen: 'o_together', examples: [] }]);
});
test('no ID column and each read several times: rows are not taken as different ones in a holder', () => {
  const rep = [col('Cage', 'C1', 'C1', 'C1'), col('Length', '5', '6', '5')];
  assert.deepEqual(clash(rep, L(['holder', 'measure'], { readings: 'several' }), { together: 'alone' }), []);
  assert.deepEqual(clash(rep, L(['holder', 'measure']), { together: 'alone' }).map(x => x.code), ['holder_shared']);
});
test('rows left out, blanks and a group only allowed for are not read; bad input gives nothing', () => {
  const lab = L(['id', 'given', 'measure'], { left: [{ row: 3, why: 'died' }] });
  assert.deepEqual(clash(sameIdTwoGroups, lab, { cross: 'one' }), [], 'M1 in B is a row left out');
  const blankId = [col('Mouse', 'M1', '', 'M3', ''), col('Diet', 'A', 'A', 'B', 'B'), col('W', '1', '2', '3', '4')];
  assert.deepEqual(clash(blankId, L(['id', 'given', 'measure']), { cross: 'one' }), []);
  assert.deepEqual(clash(sameIdTwoGroups, { sheet: { layout: 'long' }, cols: [{ role: 'id' }, { role: 'given', compare: 'allow' }, { role: 'measure' }] }, { cross: 'one' }), []);
  for (const bad of [null, {}, { cols: 'x' }, { cols: [{ name: 'a' }] }]) assert.deepEqual(JSON.parse(JSON.stringify(H.clash(bad))), []);
});
test('cell text is returned as data, never markup (escaped by the screen)', () => {
  const evil = [col('Mouse', '<img src=x>', 'M2', '<img src=x>'), col('Diet', 'A', 'A', 'B'), col('W', '1', '2', '3')];
  assert.deepEqual(clash(evil, L(['id', 'given', 'measure']), { cross: 'one' })[0].examples, ['<img src=x>']);
});
