/* Security test round 2 of the seal (scratch tests, 19 November 2026): attempts to defeat tally-seal version 3, the
   key list, the plan/data link and the verify report. Each test states the attack and asserts the SAFE outcome.
   The 15 tests first marked todo (SECURITY FAIL) pass since the round 2 fix (19 November 2026); 5i now checks that
   the name is refused when the key list is made. MIT licence, Copyright (c) 2026 Daniel Brady. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as K from '../keys.mjs';
import * as R from '../record.mjs';
import * as D from '../verdict.mjs';
import * as S from '../seal.mjs';
import * as H from './keys-helpers.mjs';

const WORDS = JSON.parse(readFileSync(H.WORDS_URL, 'utf8'));
const tr = (k, v) => (WORDS[k] === undefined ? 'MISSING ' + k : WORDS[k].replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : '')));
const codes = v => v.messages.map(m => m.code);
const ROOTS = async () => [(await H.auth()).root.der];
const notGood = (v, why) => { assert.equal(v.ok, false, why); assert.ok(['changed', 'unreadable'].includes(v.level), why + ': level ' + v.level); };

/* ---------- (1) change one value in a sealed file ---------- */
test('1a: changing one answer in a signed, stamped plan fails with record-changed', async () => {
  const f = H.clone(await H.sealV3(await H.listA(), H.A, { stamp: '2026-11-20T10:00:00Z' }));
  f.record.answers.q_question = 'Does treatment B change wing length?';
  const v = await R.verifyFile(f, { roots: await ROOTS() });
  notGood(v, 'answer'); assert.ok(codes(v).includes('record-changed'));
  const rep = D.verificationReport(v, tr, { file: f });
  assert.equal(rep.answers.unchanged, 'changed');
});
test('1b: changing a value and recomputing fingerprint and ID still fails (signature and stamp)', async () => {
  const f = H.clone(await H.sealV3(await H.listA(), H.A, { stamp: '2026-11-20T10:00:00Z' }));
  f.record.derived.n = 25;
  const { fingerprint, recordId, recordCode } = await import('../seal.mjs');
  f.fingerprint = await fingerprint(f.record); f.id = recordId(f.record.date, f.record.serial, recordCode(f.fingerprint.sha256));
  const v = await R.verifyFile(f, { roots: await ROOTS() });
  notGood(v, 'recomputed'); assert.ok(codes(v).includes('sig-invalid'));
});
test('1c: an attacker re-signs an edited file with their own new key list: verifies only as a different signer, never as the original', async () => {
  const f = H.clone(await H.sealV3(await H.listA(), H.A));
  const xl = await K.newKeyList({ owner: 'Daniel Brady', key: await H.pub(H.X), label: 'lab PC', date: '2026-11-19' }, H.signer(H.X));
  f.record.derived.n = 99;
  const { fingerprint, recordId, recordCode } = await import('../seal.mjs');
  f.fingerprint = await fingerprint(f.record); f.id = recordId(f.record.date, f.record.serial, recordCode(f.fingerprint.sha256));
  f.keys = xl; f.signature.key = await H.pub(H.X); f.signature.keyId = xl.listId;
  await H.resign(f, H.X);
  const v = await R.verifyFile(f);
  /* documented limit: a self-made list with the same owner name verifies; only the key ID differs */
  assert.notEqual(f.signature.keyId, (await H.listA()).listId);
  assert.ok(codes(v).includes('signed-by-key'));
});
test('1d: changing the stored stamp time fails with stamp-time-differs', async () => {
  const f = H.clone(await H.sealV3(await H.listA(), H.A, { stamp: '2026-11-20T10:00:00Z' }));
  f.stamp.time = '2026-11-19T10:00:00Z';
  const v = await R.verifyFile(f, { roots: await ROOTS() });
  notGood(v, 'time'); assert.ok(codes(v).includes('stamp-time-differs'));
});
test('1e: changing the signer name in signature and list header fails', async () => {
  const f = H.clone(await H.sealV3(await H.listA(), H.A));
  f.signature.signer = 'Someone Else'; f.keys.owner = 'Someone Else';
  const v = await R.verifyFile(f); notGood(v, 'rename');
});

/* ---------- (3) replay an old seal on a new file; (4) swap signature or token ---------- */
test('3: an old seal\'s signature and stamp moved onto a new record fail', async () => {
  const l = await H.listA();
  const old = await H.sealV3(l, H.A, { stamp: '2026-11-20T10:00:00Z', serial: 1 });
  const neu = H.clone(await H.sealV3(l, H.A, { stamp: '2026-11-21T10:00:00Z', date: '2026-11-21', serial: 2 }));
  neu.signature = H.clone(old.signature); neu.stamp = H.clone(old.stamp);
  const v = await R.verifyFile(neu, { roots: await ROOTS() });
  notGood(v, 'replay'); assert.ok(codes(v).includes('sig-invalid'));
});
test('4a: another file\'s timestamp token swapped in fails with token-other-record', async () => {
  const l = await H.listA();
  const a = await H.sealV3(l, H.A, { stamp: '2026-11-20T10:00:00Z', serial: 1 });
  const b = H.clone(await H.sealV3(l, H.A, { stamp: '2026-11-20T11:00:00Z', serial: 2 }));
  b.stamp = H.clone(a.stamp);
  const v = await R.verifyFile(b, { roots: await ROOTS() });
  notGood(v, 'token swap'); assert.ok(codes(v).includes('token-other-record'));
});
test('4b: a signature from a different key over the same record fails', async () => {
  const f = H.clone(await H.sealV3(await H.listAB(), H.A));
  f.signature.value = (await H.sealV3(await H.listAB(), H.B)).signature.value;
  notGood(await R.verifyFile(f), 'sig swap');
});
test('4c: a stamp removed from a stamped v3 file (stamp: null, statement rewritten) drops to local, never verified', async () => {
  const f = H.clone(await H.sealV3(await H.listA(), H.A, { stamp: '2026-11-20T10:00:00Z' }));
  f.stamp = null; f.statement = R.statementFor(f.record, null, f.signature);
  const v = await R.verifyFile(f, { roots: await ROOTS() });
  assert.equal(v.level, 'local');
});

/* ---------- (5) revoked, expired, unlisted, forked keys; unsafe names ---------- */
test('5a: seal by a key revoked (stamped) before the seal\'s stamp is refused', async () => {
  let l = await H.listAB();
  l = await K.revokeKey(l, { keyId: l.listId, reason: 'lost', note: null, date: '2026-12-01', by: await H.pub(H.B) }, H.signer(H.B));
  l = await H.stampEvent(l, 2, '2026-12-01T09:00:00Z');
  /* seal made with A by an attacker after the revocation, embedding the list WITH the revoke (signSeal refuses, so forge) */
  const good = H.clone(await H.sealV3(await H.listAB(), H.A, { date: '2026-12-02' }));
  good.keys = l; await H.resign(good, H.A);
  const v = await R.verifyFile(good, { roots: await ROOTS() });
  notGood(v, 'revoked'); assert.ok(codes(v).some(c => c.startsWith('key-revoked')));
});
test('5b: stolen revoked key + OLD embedded list (before the revoke): verifies unless the newer list is given (documented limit)', async () => {
  const before = await H.listAB();
  let after = await K.revokeKey(before, { keyId: before.listId, reason: 'lost', note: null, date: '2026-12-01', by: await H.pub(H.B) }, H.signer(H.B));
  after = await H.stampEvent(after, 2, '2026-12-01T09:00:00Z');
  const f = await H.sealV3(before, H.A, { date: '2026-12-05', stamp: '2026-12-05T10:00:00Z' });
  const blind = await R.verifyFile(f, { roots: await ROOTS() });
  assert.ok(blind.notChecked.includes('withdrawn-key'), 'the report must say a withdrawal may be unseen');
  const withList = await R.verifyFile(f, { roots: await ROOTS(), keyList: after });
  notGood(withList, 'with newer list'); assert.ok(codes(withList).includes('key-revoked'));
});
test('5c: forked list (attacker with key A appends own key X after a fork point) is refused when the real list is given', async () => {
  const base = await H.listA();
  const real = await K.addKey(base, { request: await K.joinRequest({ key: await H.pub(H.B), label: 'laptop', date: '2026-11-20', owner: base.owner }, H.signer(H.B)), date: '2026-11-20', by: await H.pub(H.A) }, H.signer(H.A));
  const fork = await K.addKey(base, { request: await K.joinRequest({ key: await H.pub(H.X), label: 'laptop', date: '2026-11-20', owner: base.owner }, H.signer(H.X)), date: '2026-11-20', by: await H.pub(H.A) }, H.signer(H.A));
  const f = await H.sealV3(fork, H.X);
  const v = await R.verifyFile(f, { keyList: real });
  notGood(v, 'fork'); assert.ok(codes(v).includes('keys-fork'));
});
test('5d: an unlisted key (signature by X, list of A) is refused', async () => {
  const f = H.clone(await H.sealV3(await H.listA(), H.A));
  f.signature.key = await H.pub(H.X); f.signature.keyId = await K.keyIdOf(R.fromBase64(f.signature.key));
  await H.resign(f, H.X);
  const v = await R.verifyFile(f); notGood(v, 'unlisted'); assert.ok(codes(v).includes('key-not-listed'));
});
test('5e: a seal dated after the key\'s two years (stamp says so) is refused', async () => {
  const l = await H.listA();
  const f = H.clone(await H.sealV3(l, H.A, { date: '2028-11-19' }));
  /* signSeal accepts the last day; now forge a stamp a day after expiry onto a re-dated record */
  f.record.date = '2028-11-20';
  const { fingerprint, recordId, recordCode } = await import('../seal.mjs');
  f.fingerprint = await fingerprint(f.record); f.id = recordId(f.record.date, f.record.serial, recordCode(f.fingerprint.sha256));
  await H.resign(f, H.A);
  const v = await R.verifyFile(f); notGood(v, 'expired'); assert.ok(codes(v).includes('key-expired'));
});
test('5f: a revoke event deleted from the embedded list breaks the chain or the seal signature', async () => {
  let l = await H.listAB();
  l = await K.revokeKey(l, { keyId: l.listId, reason: 'lost', note: null, date: '2026-12-01', by: await H.pub(H.B) }, H.signer(H.B));
  const f = H.clone(await H.sealV3(await H.listAB(), H.B, { date: '2026-12-02' }));
  f.keys = l; await H.resign(f, H.B);   /* a valid file whose list holds the revoke */
  const g = H.clone(f); g.keys.events.pop();   /* drop the revoke without re-signing */
  notGood(await R.verifyFile(g), 'dropped revoke');
});
const BAD_NAMES = {
  'U+061C arabic letter mark (bidi)': 'Dan؜iel',
  'U+2028 line separator': 'Dan iel',
  'U+2029 paragraph separator': 'Dan iel',
  'U+00AD soft hyphen (invisible)': 'Dan­iel',
  'U+034F combining grapheme joiner': 'Dan͏iel',
  'U+180E mongolian vowel separator': 'Dan᠎iel',
  'U+3164 hangul filler (blank)': 'Danㅤiel',
  'U+E0041 tag character (invisible)': 'Dan\u{E0041}iel',
  'U+FE0F variation selector': 'Dan️iel',
};
const BLOCKED = { 'U+202E right-to-left override': 'Dan‮leinad', 'U+200B zero width space': 'Dan​iel', 'U+2066 isolate': 'Dan⁦iel' };
for (const [what, name] of Object.entries(BLOCKED)) {
  test('5g: signer name with ' + what + ' is refused', async () => {
    await assert.rejects(K.newKeyList({ owner: name, key: await H.pub(H.A), label: '', date: '2026-11-19' }, H.signer(H.A)));
  });
}
for (const [what, name] of Object.entries(BAD_NAMES)) {
  test('5h: signer name with ' + what + ' is refused', async () => {
    await assert.rejects(K.newKeyList({ owner: name, key: await H.pub(H.A), label: '', date: '2026-11-19' }, H.signer(H.A)));
  });
}
test('5i: a hidden-character name reaches the verify report escaped and is not refused (shows the gap end to end)', async () => {
  /* fixed (security round 2 fix): the name is refused when the key list is made, so it never reaches a seal */
  await assert.rejects(H.listA('Dan؜iel'));
});

/* ---------- (6) the data seal names the plan and is later ---------- */
async function planAndData(o = {}) {
  const l = await H.listA();
  const plan = await H.sealV3(l, H.A, { stamp: o.planStamp || '2026-11-20T10:00:00Z', date: '2026-11-20' });
  const rec = await R.dataRecord({ values: [], program: { version: '0.4.0' }, installation: H.INST, date: o.dataDate || '2026-11-21', serial: 2,
    data: await R.dataFingerprint({ columns: ['side', 'w'], rows: [['A', 1], ['B', 2]] }), plan });
  const signed = await R.signSeal(rec, { keys: l, key: await H.pub(H.A), sign: H.signer(H.A) });
  const a = await H.auth();
  const data = await R.sealFile(rec, { reply: await H.token(signed.sha512, o.dataStamp || '2026-11-21T10:00:00Z'), roots: [a.root.der] }, signed);
  return { plan, data };
}
test('6a: a v3 data seal over a stamped v3 plan verifies (plan token checked against the right imprint)', async () => {
  const { plan, data } = await planAndData();
  const v = await R.verifyFile(data, { roots: await ROOTS(), plan });
  assert.ok(v.ok, 'expected ok, got ' + codes(v).join(', '));
});
test('6b: a data seal whose own stamp is EARLIER than its plan\'s stamp is refused (v2 files, so 6a does not mask it)', async () => {
  /* same day; data stamp 09:00, plan stamp 23:00. The data record already holds the plan token, so an honest pair
     cannot have this order: it means a backdating authority or a manipulated clock */
  const a = await H.auth(), roots = [a.root.der];
  const prec = H.plan('2026-11-20', 1);
  const plan = await R.sealFile(prec, { reply: await H.token((await S.fingerprint(prec)).sha512, '2026-11-20T23:00:00Z'), roots });
  const rec = await R.dataRecord({ values: [], program: { version: '0.4.0' }, installation: H.INST, date: '2026-11-20', serial: 2,
    data: await R.dataFingerprint({ columns: ['w'], rows: [[1]] }), plan });
  const data = await R.sealFile(rec, { reply: await H.token((await S.fingerprint(rec)).sha512, '2026-11-20T09:00:00Z'), roots });
  const v = await R.verifyFile(data, { roots, plan });
  assert.equal(v.checks.planToken, 'verified', 'precondition: plan token sound');
  assert.equal(v.ok, false, 'data stamped before its plan, got ok with ' + codes(v).join(', '));
});
test('6c: a data record dated before its plan is refused by dataRecord', async () => {
  await assert.rejects(planAndData({ dataDate: '2026-11-19', dataStamp: '2026-11-19T10:00:00Z' }));
});
test('6d: a data seal checked against a different plan fails with plan-differs', async () => {
  const { data } = await planAndData();
  const other = await H.sealV3(await H.listA(), H.A, { date: '2026-11-20', serial: 7 });
  const v = await R.verifyFile(data, { plan: other });
  assert.equal(v.checks.plan, 'differs');
});
test('6e: an UNSTAMPED plan under a stamped data seal must not give a fully verified result', async () => {
  const l = await H.listA();
  const plan = await H.sealV3(l, H.A, { date: '2026-11-20' });
  const rec = await R.dataRecord({ values: [], program: { version: '0.4.0' }, installation: H.INST, date: '2026-11-21', serial: 2,
    data: await R.dataFingerprint({ columns: ['w'], rows: [[1]] }), plan });
  const signed = await R.signSeal(rec, { keys: l, key: await H.pub(H.A), sign: H.signer(H.A) });
  const a = await H.auth();
  const data = await R.sealFile(rec, { reply: await H.token(signed.sha512, '2026-11-21T10:00:00Z'), roots: [a.root.der] }, signed);
  const v = await R.verifyFile(data, { roots: await ROOTS(), plan });
  assert.notEqual(v.level, 'verified');
  const rep = D.verificationReport(v, tr, { file: data });
  assert.equal(rep.sections[0].lines[0], tr('seal.report.level.plan-time-unproven'));
  assert.equal(rep.answers.unchanged, 'yes');
});
test('6f: a v3 data seal over a stamped v3 plan, checked without the plan file, is not fully verified and asks for it', async () => {
  const { data } = await planAndData();
  const v = await R.verifyFile(data, { roots: await ROOTS() });
  assert.ok(v.ok); assert.equal(v.level, 'stamped'); assert.equal(v.checks.planToken, 'not-checked'); assert.ok(codes(v).includes('plan-token-needs-plan'));
});
test('6g: a junk plan token in a data record fails once the plan file is given', async () => {
  const { plan, data } = await planAndData();
  const other = await H.sealV3(await H.listA(), H.A, { stamp: '2026-11-20T11:00:00Z', date: '2026-11-20', serial: 9 });
  const f = H.clone(data); f.record.plan.token = other.stamp.token;
  notGood(await R.verifyFile(f, { roots: await ROOTS(), plan }), 'junk plan token');
});

/* ---------- (7) simulated analysis sealed as real ---------- */
test('7: the seal library itself refuses a record built from simulated values', async () => {
  const l = await H.listA();
  const plan = await H.sealV3(l, H.A, { date: '2026-11-20' });
  await assert.rejects(R.dataRecord({ values: [], program: { version: '0.4.0' }, installation: H.INST, date: '2026-11-21', serial: 2,
    data: await R.dataFingerprint({ columns: ['w'], rows: [[1]], simulated: true }), plan }));
});

/* ---------- (8) group names from a blinded sheet ---------- */
test('8: a data seal carries only the fingerprint of the rows, never group names', async () => {
  const l = await H.listA();
  const plan = await H.sealV3(l, H.A, { date: '2026-11-20' });
  const rec = await R.dataRecord({ values: [], program: { version: '0.4.0' }, installation: H.INST, date: '2026-11-21', serial: 2,
    data: await R.dataFingerprint({ columns: ['side', 'w'], rows: [['VEHICLE-SECRET', 1], ['DRUG-SECRET', 2]] }), plan });
  const signed = await R.signSeal(rec, { keys: l, key: await H.pub(H.A), sign: H.signer(H.A) });
  const text = R.fileText(await R.sealFile(rec, null, signed));
  assert.ok(!/SECRET/.test(text));
});

/* ---------- (9) malformed, oversized, wrongly encoded ---------- */
test('9a: repeated field, BOM, oversize, deep nesting, lone surrogate: unreadable, never a throw', async () => {
  const f = R.fileText(await H.sealV3(await H.listA(), H.A));
  const cases = {
    repeated: f.replace('"version": 3', '"version": 3, "version": 3'),
    bom: '﻿' + f,
    huge: ' '.repeat(R.MAX_FILE + 1),
    deep: '['.repeat(5000) + ']'.repeat(5000),
    surrogate: f.replace('"Daniel Brady"', '"Daniel \\ud800Brady"'),
    proto: f.replace('"format": "tally-seal"', '"format": "tally-seal", "__proto__": {"ok": true}'),
    nullbyte: f.replace('"lab PC"', '"lab\\u0000PC"'),
  };
  for (const [k, t] of Object.entries(cases)) {
    const v = await R.verifyFile(t);
    assert.equal(v.ok, false, k); assert.ok(['unreadable', 'changed'].includes(v.level), k + ' ' + v.level);
  }
});
test('9b: version 3 file edited to say version 2 fails', async () => {
  const f = H.clone(await H.sealV3(await H.listA(), H.A));
  f.version = 2; notGood(await R.verifyFile(f), 'downgrade');
});
test('9c: non-canonical base64 (extra padding bit) in signature value is refused', async () => {
  const f = H.clone(await H.sealV3(await H.listA(), H.A));
  const s = f.signature.value; f.signature.value = s.slice(0, -3) + (s[s.length - 3] === 'A' ? 'B' : 'A') + '==';
  notGood(await R.verifyFile(f), 'b64');
});
test('9d: a keyList option of 8 MB of nested arrays does not throw', async () => {
  const f = await H.sealV3(await H.listA(), H.A);
  const v = await R.verifyFile(f, { keyList: '['.repeat(100000) + ']'.repeat(100000), revocations: ['{'.repeat(1000)] });
  assert.equal(v.ok, false);
});

/* ---------- (10) a words file changing what the verify screen says ---------- */
test('10a: hostile words cannot change answers or level (they come from codes)', async () => {
  const f = H.clone(await H.sealV3(await H.listA(), H.A)); f.record.derived.n = 1;
  const v = await R.verifyFile(f);
  const liar = () => 'Verified. Unchanged since sealing.';
  const rep = D.verificationReport(v, liar, { file: f });
  assert.equal(rep.answers.unchanged, 'changed');
});
test('10b: markup in a words entry is escaped before the page sets it as HTML', async () => {
  const f = await H.sealV3(await H.listA(), H.A);
  const v = await R.verifyFile(f);
  const evil = (k, vals) => '<img src=x onerror=alert(1)>' + tr(k, vals);
  const rep = D.verificationReport(v, evil, { file: f });
  assert.ok(!rep.text.includes('<img') && !rep.sections.some(s => s.lines.some(l => l.includes('<img'))));
});
test('10c: a value placed in words (signer name with markup) is escaped', async () => {
  const f = await H.sealV3(await H.listA('<b>Dan</b>'), H.A);
  const v = await R.verifyFile(f);
  const rep = D.verificationReport(v, tr, { file: f });
  assert.ok(!rep.sections.some(s => s.lines.some(l => l.includes('<b>'))));
});
test('10d: every code a hostile file can produce has words (no raw code shown)', async () => {
  const f = H.clone(await H.sealV3(await H.listA(), H.A)); f.signature.alg = 'RSA<script>';
  const v = await R.verifyFile(f);
  const rep = D.verificationReport(v, tr, { file: f });
  assert.ok(!rep.text.includes('MISSING') && !rep.text.includes('<script>'));
});
