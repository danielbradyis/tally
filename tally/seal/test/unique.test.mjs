/* Uniqueness of the stamped record ID across installations, records and days (Daniel, 18 November 2026: "Every
   user has their own seal - this means the stamped codes must be unique across all users"). No test depends on
   today's date: every date is fixed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as S from '../seal.mjs';
import * as R from '../record.mjs';

const INST = 'ABCDEFGHJKMNPQRSTVWXYZ01';
const planInput = (o = {}) => ({
  program: { version: '0.4.0' }, questionSet: { id: 'tally-core', version: '2026-11-18' }, installation: INST, date: '2026-11-18', serial: 1,
  answers: { q_question: 'Does treatment A change wing length?', s_unit: 'fly' },
  derived: { unit: 'one fly', n: 24 },
  ...o,
});
const idOf = async o => (await R.sealFile(R.planRecord(planInput(o)))).id;
const codeOf = id => S.parseRecordId(id).code;

test('the stamped code changes with the installation, the content, the day and the serial', async () => {
  const base = await idOf();
  assert.equal(S.parseRecordId(base).form, 2);
  /* same content, same day, same serial, two installations (two users): two codes */
  const other = await idOf({ installation: S.newInstallationCode() });
  assert.notEqual(codeOf(other), codeOf(base));
  assert.notEqual(other, base);
  /* one installation: another answer, another day, another serial each give another code, not only another date or serial */
  for (const o of [{ answers: { q_question: 'Does treatment A change wing length?', s_unit: 'flies' } }, { date: '2026-11-19' }, { serial: 2 }])
    assert.notEqual(codeOf(await idOf(o)), codeOf(base), JSON.stringify(o));
  /* the same record sealed twice gives the same ID (it is the same record) */
  assert.equal(await idOf(), base);
});

test('two thousand installations sealing the same plan on the same day with serial 1: no two codes alike', async () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i++) seen.add(codeOf(await idOf({ installation: S.newInstallationCode() })));
  assert.equal(seen.size, 2000);
});

test('a file does not verify under another record\'s ID, nor under an ID with its date or serial changed', async () => {
  const a = await R.sealFile(R.planRecord(planInput()));
  const b = await R.sealFile(R.planRecord(planInput({ installation: S.newInstallationCode() })));
  assert.equal((await R.verifyFile(a)).ok, true);
  for (const id of [b.id, S.recordId('2026-11-19', 1, codeOf(a.id)), S.recordId('2026-11-18', 2, codeOf(a.id)), S.recordId('2026-11-18', 1, S.recordCode(a.fingerprint.sha256, 8))]) {
    const v = await R.verifyFile({ ...a, id });
    assert.equal(v.checks.id, 'differs', id); assert.equal(v.ok, false);
  }
});

test('expectId: the ID read off the stamp must be the one this record makes', async () => {
  const a = await R.sealFile(R.planRecord(planInput()));
  const b = await R.sealFile(R.planRecord(planInput({ installation: S.newInstallationCode() })));
  let v = await R.verifyFile(a, { expectId: a.id.toLowerCase().replace(/-/g, ' ') });
  assert.equal(v.checks.expectedId, 'matches'); assert.equal(v.ok, true);
  for (const typed of [b.id, a.id.slice(0, -1) + (a.id.endsWith('0') ? '1' : '0'), '', 42]) {
    v = await R.verifyFile(a, { expectId: typed });
    assert.equal(v.checks.expectedId, 'differs', String(typed)); assert.equal(v.ok, false);
    assert.ok(v.messages.some(m => m.code === 'expected-id-differs'));
  }
  /* a file whose stored ID was replaced by b's still fails against a's printed ID, and b's printed ID does not rescue it */
  v = await R.verifyFile({ ...a, id: b.id }, { expectId: b.id });
  assert.equal(v.checks.id, 'differs'); assert.equal(v.checks.expectedId, 'differs'); assert.equal(v.ok, false);
});

test('version 1 files (8-character code) still verify; the two forms are never mixed', async () => {
  const a = await R.sealFile(R.planRecord(planInput()));
  const short = S.recordId('2026-11-18', 1, S.recordCode(a.fingerprint.sha256, 8));
  const v1 = { ...a, version: 1, id: short };
  let v = await R.verifyFile(v1, { expectId: short.toLowerCase() });
  assert.equal(v.ok, true); assert.equal(v.checks.id, 'matches'); assert.equal(v.checks.expectedId, 'matches');
  assert.equal((await R.verifyFile({ ...a, version: 1 })).checks.id, 'differs');        /* version 1 with a long ID */
  assert.equal((await R.verifyFile({ ...a, id: short })).checks.id, 'differs');         /* version 2 with a short ID */
  /* a data seal may name a version 1 plan by its short ID */
  const data = await R.dataRecord({ values: [], program: { version: '0.4.0' }, installation: INST, date: '2026-11-19', serial: 2, data: await R.dataFingerprint('x,y\n1,2\n'), plan: v1 });
  assert.equal(data.plan.id, short);
  const df = await R.sealFile(data);
  assert.equal((await R.verifyFile(df, { plan: v1 })).ok, true);
});

test('review fix 1: a version 2 file relabelled version 1 does not verify under the short ID after the last short-ID day', async () => {
  assert.equal(R.LAST_SHORT_ID_DAY, '2026-11-18');
  const later = await R.sealFile(R.planRecord(planInput({ date: '2026-11-19' })));
  const short = S.recordId('2026-11-19', 1, S.recordCode(later.fingerprint.sha256, 8));
  const v = await R.verifyFile({ ...later, version: 1, id: short });
  assert.equal(v.checks.id, 'differs'); assert.equal(v.ok, false);
  /* on or before that day a version 1 file still verifies, and says its ID is the short, old kind */
  const old = await R.sealFile(R.planRecord(planInput()));
  const ok = await R.verifyFile({ ...old, version: 1, id: S.recordId('2026-11-18', 1, S.recordCode(old.fingerprint.sha256, 8)) });
  assert.equal(ok.ok, true); assert.ok(ok.messages.some(m => m.code === 'short-id'));
  /* a data seal may not name a later plan by a short ID */
  const data = await R.dataRecord({ values: [], program: { version: '0.4.0' }, installation: INST, date: '2026-11-20', serial: 2, data: await R.dataFingerprint('x\n1\n'), plan: later });
  await assert.rejects(R.sealFile({ ...data, plan: { ...data.plan, id: short } }), e => e instanceof S.SealError && e.code === 'record-fields');
});

test('review fixes 3 and 4: non-ASCII look-alikes are refused; an odd expectId never throws', async () => {
  const id = S.recordId('2026-11-18', 1, S.recordCode('ab'.repeat(32)));
  assert.equal(S.normaliseRecordId(id.replace(/1/g, 'ı')), null);   /* dotless i */
  let withS = id;
  for (let n = 0; !/S/.test(withS.slice(18)); n++) withS = S.recordId('2026-11-18', 1, S.recordCode(createHash('sha256').update('s' + n).digest('hex')));
  assert.notEqual(S.normaliseRecordId(withS), null);
  assert.equal(S.normaliseRecordId(withS.slice(0, 18) + withS.slice(18).replace(/S/g, '\u017f')), null);   /* long s */
  const a = await R.sealFile(R.planRecord(planInput()));
  for (const odd of [Object.create(null), { toString() { throw new Error('x'); } }, null, ['x']]) {
    const v = await R.verifyFile(a, { expectId: odd });
    assert.equal(v.checks.expectedId, 'differs'); assert.equal(v.ok, false);
  }
});
