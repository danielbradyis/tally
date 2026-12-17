/* Identity task 2 (NOTES.md, "Seal identity specification", build plan item 2): key lists, join requests, notes,
   tally-seal version 3, and every row of the S8 table with its words. Keys are throwaway seeds (keys-helpers.mjs);
   stamps come from a made-up authority (forge.mjs). MIT licence, Copyright (c) 2026 Daniel Brady. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as ed from '../vendor/noble-ed25519-3.2.0.mjs';
import * as K from '../keys.mjs';
import * as R from '../record.mjs';
import * as D from '../verdict.mjs';
import { fromHex, toHex, canonicalText, digest } from '../seal.mjs';
import * as H from './keys-helpers.mjs';
import { QTST, GRANTED } from '../trustlist.mjs';

const WORDS = JSON.parse(readFileSync(H.WORDS_URL, 'utf8'));
const tr = (k, v) => (WORDS[k] === undefined ? 'MISSING ' + k : WORDS[k].replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : 'MISSING')));
const codes = v => v.messages.map(m => m.code);
const words = code => WORDS['seal.' + code].replace(/\{\w+\}/g, '');
const ROOTS = async () => [(await H.auth()).root.der];
/* a refused check: the code is given, its words reach the report, and question 1 is not answered yes */
async function refused(file, code, opts = {}) {
  const v = await R.verifyFile(file, opts);
  assert.ok(codes(v).includes(code), code + ' expected, got ' + codes(v).join(', '));
  assert.equal(v.ok, false, code);
  const rep = D.verificationReport(v, tr, { file });
  const first = WORDS['seal.' + code].split(/[.{]/)[0].slice(0, 40);
  assert.ok(rep.text.includes(first), code + ': words missing in\n' + rep.text);
  assert.ok(!rep.text.includes('MISSING'), rep.text);
  assert.notEqual(rep.answers.unchanged, 'yes');
  /* a refused signer (checks 6 to 14) never gives a positive headline (review of seal build 2, finding 1) */
  if (v.checks.signer === 'refused') {
    assert.equal(v.level, 'changed', code + ': level');
    assert.ok(v.failed.includes('signer'), code);
    assert.equal(rep.sections[0].lines[0], WORDS['seal.report.level.signer-refused'], code + ': headline');
    assert.equal(rep.answers.unchanged, 'signer-refused', code);
    for (const l of ['local', 'stamped', 'verified']) assert.ok(!rep.text.includes(WORDS['seal.report.level.' + l]), code + ': ' + l + ' headline shown');
  }
  return { v, rep };
}

/* ---------- RFC 8032 and strictness ---------- */
const VECTORS = [   /* RFC 8032 section 7.1, tests 1 to 3 */
  ['9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60', 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a', '',
    'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b'],
  ['4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb', '3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c', '72',
    '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00'],
  ['c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7', 'fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025', 'af82',
    '6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a'],
];
const L = 2n ** 252n + 27742317777372353535851937790883648493n;
const le = (n, len = 32) => Uint8Array.from({ length: len }, (_, i) => Number((n >> BigInt(8 * i)) & 255n));
const fromLe = b => b.reduceRight((n, x) => n * 256n + BigInt(x), 0n);
test('RFC 8032 vectors: the vendored library signs and verifies them, strictly', async () => {
  for (const [sk, pk, msg, sig] of VECTORS) {
    assert.equal(toHex(await ed.getPublicKeyAsync(fromHex(sk))), pk);
    assert.equal(toHex(await ed.signAsync(fromHex(msg), fromHex(sk))), sig);
    assert.equal(await ed.verifyAsync(fromHex(sig), fromHex(msg), fromHex(pk), { zip215: false }), true);
    /* non-canonical S (S + L): refused */
    const s = fromHex(sig), bad = new Uint8Array(s); bad.set(le(fromLe(s.subarray(32)) + L), 32);
    assert.equal(await ed.verifyAsync(bad, fromHex(msg), fromHex(pk), { zip215: false }), false);
  }
});
test('small-order and non-canonical keys are refused (check 3), and cannot verify anything', async () => {
  const identity = new Uint8Array(32); identity[0] = 1;                      /* y = 1: the neutral point */
  const minusOne = fromHex('ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f');   /* y = p - 1: order 2 */
  const nonCanon = fromHex('edffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f');   /* y = p: not reduced */
  for (const k of [identity, minusOne, nonCanon]) {
    assert.equal(K.keyBytes(R.toBase64(k)), null);
    assert.equal(await K.verifySig('seal', { a: 1 }, new Uint8Array(64), k), false);
  }
  assert.equal(K.keyBytes(R.toBase64(new Uint8Array(31))), null);
  assert.ok(K.keyBytes(await H.pub(H.A)));
});
test('record.mjs keeps an exact copy of keys.mjs codes (it loads keys.mjs lazily)', () => {
  assert.deepEqual(R.KEY_CODES, K.KEY_CODES);
});
test('key ID: ed25519: and the first 16 bytes of SHA-256 of the key, 32 lowercase hex characters', async () => {
  const id = await K.keyIdOf(fromHex(VECTORS[0][1]));
  assert.match(id, /^ed25519:[0-9a-f]{32}$/);
  assert.equal(id, 'ed25519:' + toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', fromHex(VECTORS[0][1]))).subarray(0, 16)));
});
test('dates: two years on, 29 February becomes 28 February; the grace is 90 days', () => {
  assert.equal(K.plusTwoYears('2026-11-19'), '2028-11-19');
  assert.equal(K.plusTwoYears('2028-02-29'), '2030-02-28');
  assert.equal(K.plusTwoYears('2027-02-28'), '2029-02-28');
  assert.equal(K.addDays('2028-11-19', 90), '2029-02-17');
});
test('the signer refuses a payload whose domain is not its kind, and the label is always there', async () => {
  const sign = H.signer(H.A);
  await assert.rejects(sign('seal', new TextEncoder().encode('{"domain":"oscail-tally-join-v1"}')));
  const bytes = K.signedBytes('seal', { domain: K.DOMAINS.seal });
  assert.equal(new TextDecoder().decode(bytes.subarray(0, 20)), 'oscail-tally-seal-v1');
  assert.equal(bytes[20], 0);
});

/* ---------- key lists ---------- */
const ok = async (list, opts = {}) => K.checkKeyList(list, { checkStamp: (t, h) => stampCheck(t, h), ...opts });
async function stampCheck(tok, h) {
  /* as record.mjs does it: the token must be for this hash (no roots: soundness only) */
  const { readResponse } = await import('../seal.mjs');
  try { const r = await readResponse(R.asReply(R.fromBase64(tok)), { hash: fromHex(h), alg: 'SHA-512', roots: false }); return { ok: true, time: r.time, timeMs: r.timeMs, dated: true }; }
  catch { return { ok: false }; }
}
test('a new list, a joined computer, a rotation and a withdrawal all verify', async () => {
  let l = await H.listAB();
  assert.equal((await ok(l)).ok, true);
  assert.equal(l.listId, await K.keyIdOf(R.fromBase64(await H.pub(H.A))));
  assert.equal(l.events[0].expires, '2028-11-19');
  /* rotation: key C joins, signed by B */
  const req = await K.joinRequest({ key: await H.pub(H.C), label: 'new lab PC', date: '2028-11-01', owner: l.owner }, H.signer(H.C));
  l = await K.addKey(l, { request: req, date: '2028-11-02', by: await H.pub(H.B) }, H.signer(H.B));
  /* B withdraws A, with A's note */
  const note = await K.revocationNote({ key: await H.pub(H.A), made: '2026-11-19' }, H.signer(H.A));
  assert.equal(await K.checkNote(note), null);
  l = await K.revokeKey(l, { keyId: l.listId, reason: 'lost', note, date: '2028-11-03', by: await H.pub(H.B) }, H.signer(H.B));
  l = await H.stampEvent(l, 3, '2028-11-03T10:00:00Z');
  const s = await ok(l);
  assert.equal(s.ok, true, s.code);
  assert.equal(s.keys.get(l.listId).revoked.time.slice(0, 19), '2028-11-03T10:00:00');
  assert.equal(s.unstamped, true);
});
test('join flow: wrong owner, unsigned request, no proof, key differs from proof are all refused', async () => {
  const l = await H.listA();
  const reqWrong = await K.joinRequest({ key: await H.pub(H.B), label: 'laptop', date: '2026-11-20', owner: 'Someone Else' }, H.signer(H.B));
  await assert.rejects(K.addKey(l, { request: reqWrong, date: '2026-11-20', by: await H.pub(H.A) }, H.signer(H.A)), e => e.code === 'owner-differs');
  const good = await H.listAB();
  /* wrong owner forced into the list: re-signed, still refused by the verifier */
  const a = H.clone(good); a.events[1].proof = reqWrong; a.events[1].proof.owner = 'Someone Else'; await H.rechain(a, [H.A, H.B]);
  assert.deepEqual(await ok(a), { ok: false, code: 'keys-broken' });
  /* a request not signed by its own key (signed by X) */
  const b = H.clone(good); b.events[1].proof.sig = await H.rawSign('join', (({ sig, ...r }) => r)(b.events[1].proof), H.X); await H.rechain(b, [H.A, H.B]);
  assert.deepEqual(await ok(b), { ok: false, code: 'keys-broken' });
  /* an add event without proof */
  const c = H.clone(good); c.events[1].proof = null; await H.rechain(c, [H.A, H.B]);
  assert.deepEqual(await ok(c), { ok: false, code: 'keys-broken' });
  /* an add event whose key differs from its proof's */
  const d = H.clone(good); d.events[1].key = await H.pub(H.X); d.events[1].keyId = await K.keyIdOf(R.fromBase64(d.events[1].key)); await H.rechain(d, [H.A, H.B]);
  assert.deepEqual(await ok(d), { ok: false, code: 'keys-broken' });
  /* the chain: a changed prev, a changed event without re-signing */
  const e = H.clone(good); e.events[1].label = 'other'; assert.equal((await ok(e)).code, 'keys-broken');
  const f = H.clone(good); f.events[1].prev = '0'.repeat(64); assert.equal((await ok(f)).code, 'keys-broken');
  /* an event dated before the one it follows (backdating into a grace window): refused (review finding 2) */
  const g = H.clone(good); g.events[1].date = '2026-11-18'; g.events[1].proof.date = '2026-11-18'; g.events[1].expires = K.plusTwoYears('2026-11-18');
  g.events[1].proof.sig = await H.rawSign('join', (({ sig, ...r }) => r)(g.events[1].proof), H.B); await H.rechain(g, [H.A, H.B]);
  const g2 = H.clone(g); g2.events[1].date = '2026-11-19'; await H.rechain(g2, [H.A, H.B]);
  assert.equal((await ok(g2)).ok, true);   /* the same list with dates in order holds: only the order is refused */
  assert.equal((await ok(g)).code, 'keys-broken');
});
test('grace edges: events up to 90 days after expiry, not 91; a key is not used before it was made', async () => {
  const l = await H.listA();   /* A expires 2028-11-19; the grace ends 2029-02-17 */
  for (const [date, good] of [['2028-11-19', true], ['2028-11-20', true], ['2029-02-17', true], ['2029-02-18', false]]) {
    const req = await K.joinRequest({ key: await H.pub(H.C), label: '', date: '2028-11-01', owner: l.owner }, H.signer(H.C));
    if (good) assert.equal((await ok(await K.addKey(l, { request: req, date, by: await H.pub(H.A) }, H.signer(H.A)))).ok, true, date);
    else {
      await assert.rejects(K.addKey(l, { request: req, date, by: await H.pub(H.A) }, H.signer(H.A)), e => e.code === 'key-expired');
      const forced = H.clone(await K.addKey(l, { request: req, date: '2029-02-17', by: await H.pub(H.A) }, H.signer(H.A)));
      forced.events[1].date = date; await H.rechain(forced, [H.A]);
      assert.equal((await ok(forced)).code, 'keys-broken', date);
    }
  }
  /* a key made on 29 February expires on 28 February two years on */
  const leap = await H.listA('Daniel Brady', '2028-02-29');
  assert.equal(leap.events[0].expires, '2030-02-28');
  assert.equal((await ok(leap)).ok, true);
});
test('seal edges: a key signs seals on the day of expires, not the day after', async () => {
  const l = await H.listA();
  assert.equal((await R.verifyFile(await H.sealV3(l, H.A, { date: '2028-11-19' }))).checks.signer, 'listed');
  await assert.rejects(H.sealV3(l, H.A, { date: '2028-11-20' }), e => e.code === 'key-expired');
});
test('continuation: dropping, reordering or altering an event is a fork; adding only stamps is not', async () => {
  const base = await H.listAB();
  const req = await K.joinRequest({ key: await H.pub(H.C), label: '', date: '2027-01-01', owner: base.owner }, H.signer(H.C));
  const newer = await K.addKey(base, { request: req, date: '2027-01-01', by: await H.pub(H.A) }, H.signer(H.A));
  assert.equal(K.continues(base, newer), true);
  assert.equal(K.continues(base, await H.stampEvent(base, 1, '2026-11-21T00:00:00Z')), true);
  const dropped = H.clone(newer); dropped.events.splice(1, 1); assert.equal(K.continues(base, dropped), false);
  const reordered = H.clone(base); reordered.events.reverse(); assert.equal(K.continues(base, reordered), false);
  const altered = H.clone(newer); altered.events[1].label = 'changed'; assert.equal(K.continues(base, altered), false);
});
test('names are NFC: a list owner or label in another form is refused', async () => {
  const nfd = 'Sióbhan';   /* o + combining acute: NFD */
  await assert.doesNotReject(H.listA(nfd));   /* the writer normalises */
  assert.equal((await H.listA(nfd)).owner, nfd.normalize('NFC'));
  const l = H.clone(await H.listA()); l.owner = nfd; await H.rechain(l, [H.A]);
  assert.equal((await ok(l)).code, 'name-not-nfc');
  const m = H.clone(await H.listA()); m.events[0].label = nfd; await H.rechain(m, [H.A]);
  assert.equal((await ok(m)).code, 'event-name-not-nfc');
});

test('a label is at most 100 UTF-16 units, an owner at most 200, in writer and verifier', async () => {
  const L100 = 'x'.repeat(100), L101 = 'x'.repeat(101);
  assert.equal(K.MAX_LABEL, 100);
  assert.equal(K.isName(L100, true, K.MAX_LABEL), true);
  assert.equal(K.isName(L101, true, K.MAX_LABEL), false);
  assert.equal(K.isName(L101), true);                      /* an owner may still be 101 */
  assert.equal(K.isName('x'.repeat(201)), false);
  /* writer: newKeyList and joinRequest */
  const pubA = await H.pub(H.A);
  const newList = label => K.newKeyList({ owner: 'D', key: pubA, label, date: '2026-11-19' }, H.signer(H.A));
  await assert.doesNotReject(newList(L100));
  await assert.rejects(newList(L101), e => e.code === 'bad-name');
  const join = label => K.joinRequest({ key: pubA, label, date: '2026-11-19', owner: 'D' }, H.signer(H.A));
  await assert.doesNotReject(join(L100));
  await assert.rejects(join(L101), e => e.code === 'bad-name');
  await assert.doesNotReject(K.newKeyList({ owner: 'x'.repeat(200), key: pubA, label: '', date: '2026-11-19' }, H.signer(H.A)));
  /* a 4-byte character counts as 2 units, as Rust counts */
  await assert.doesNotReject(newList('\u{1F600}'.repeat(50)));
  await assert.rejects(newList('\u{1F600}'.repeat(51)), e => e.code === 'bad-name');
  /* verifier: a list whose first add label is 100 passes, 101 is refused */
  const good = H.clone(await newList(L100)); await H.rechain(good, [H.A]);
  assert.equal((await ok(good)).ok, true);
  const bad = H.clone(await newList(L100)); bad.events[0].label = L101; await H.rechain(bad, [H.A]);
  assert.deepEqual(await ok(bad), { ok: false, code: 'keys-broken' });
});

/* ---------- the event-, join- and note- variants of checks 1 to 3 ---------- */
test('each event-, join- and note- variant has a failing fixture and its words', async () => {
  const good = await H.listAB();
  const cases = [
    ['event-sig-alg-unknown', l => { l.events[0].alg = 'ML-DSA-65'; }],
    ['event-sig-domain-wrong', l => { l.events[0].domain = K.DOMAINS.seal; }],
    ['event-sig-key-bad', l => { l.events[0].keyId = 'ed25519:' + '0'.repeat(32); }],
    ['event-name-not-nfc', l => { l.events[1].label = 'café'; l.events[1].proof.label = 'café'; }],
    ['join-sig-alg-unknown', l => { l.events[1].proof.alg = 'Ed448'; }],
    ['join-sig-domain-wrong', l => { l.events[1].proof.domain = K.DOMAINS.keylist; }],
    ['join-sig-key-bad', l => { l.events[1].proof.key = R.toBase64(new Uint8Array(32)); }],
    ['join-name-not-nfc', l => { l.events[1].proof.owner = 'Sióbhan'; }],
  ];
  for (const [code, edit] of cases) {
    const l = H.clone(good); edit(l); await H.rechain(l, [H.A, H.B]);
    assert.equal((await ok(l)).code, code, code);
    assert.ok(WORDS['seal.' + code], code);
    /* and in a seal: the list is refused, question 1 refused, the words shown */
    const f = await H.sealV3(good, H.A); f.keys = l; await H.resign(f, H.A);
    await refused(f, code);
  }
  const note = await K.revocationNote({ key: await H.pub(H.A), made: '2026-11-19' }, H.signer(H.A));
  for (const [code, edit] of [['note-sig-alg-unknown', n => { n.alg = 'ML-DSA-65'; }], ['note-sig-domain-wrong', n => { n.domain = K.DOMAINS.join; }],
    ['note-sig-key-bad', n => { n.keyId = 'ed25519:' + 'f'.repeat(32); }], ['note-sig-invalid', n => { n.made = '2026-11-20'; }]]) {
    const n = H.clone(note); edit(n);
    assert.equal(await K.checkNote(n), code);
    await refused(await H.sealV3(good, H.A), code, { revocations: [n] });
  }
});

/* ---------- version 3: the sealed file ---------- */
test('version 3: signed, stamped over the body, statement names the key; report says who typed the name', async () => {
  const l = await H.listAB(), f = await H.sealV3(l, H.B, { stamp: '2026-11-20T12:00:00Z' });
  assert.equal(f.version, 3);
  assert.deepEqual(Object.keys(f).sort(), ['fingerprint', 'format', 'id', 'keys', 'record', 'signature', 'stamp', 'statement', 'version'].sort());
  assert.deepEqual(f.statement.slice(0, 2).map(s => s.code), ['signed-by-key', 'identity-not-checked']);
  const v = await R.verifyFile(R.fileText(f), { roots: await ROOTS() });
  assert.equal(v.ok, true, codes(v).join());
  assert.equal(v.level, 'verified');
  assert.equal(v.checks.signature, 'verified'); assert.equal(v.checks.signer, 'listed');
  assert.ok(codes(v).includes('signed-by-key') && codes(v).includes('key-dates-own'));
  assert.ok(v.notChecked.includes('withdrawn-key'));
  const rep = D.verificationReport(v, tr, { file: f });
  assert.ok(rep.text.includes('The person who made this key typed the name Daniel Brady. Tally does not check who that person is.'));
  assert.ok(rep.text.includes('Whether the signer withdrew this key in a note you have not given.'));
  assert.equal(rep.answers.unchanged, 'yes');
  /* the stamp dates the signature: a stamp made for the record alone does not fit */
  const g = H.clone(f); g.stamp.token = await H.tokenB64(f.fingerprint.sha512, '2026-11-20T12:00:00Z');
  assert.equal((await R.verifyFile(g)).checks.token, 'other-record');
});
test('S8 rows 1 to 5: the signature itself; the level becomes changed', async () => {
  const l = await H.listAB(), good = await H.sealV3(l, H.A);
  const rows = [
    ['sig-alg-unknown', f => { f.signature.alg = 'ML-DSA-65'; }],
    ['sig-domain-wrong', f => { f.signature.domain = K.DOMAINS.keylist; }],
    ['sig-key-bad', f => { f.signature.key = R.toBase64(new Uint8Array(32)); }],
    ['name-not-nfc', f => { f.signature.signer = 'Sióbhan'; }],
    ['sig-invalid', f => { f.signature.value = R.toBase64(new Uint8Array(64)); }],
    /* row 5: a different key list (stamps nulled differs) fails the same signature test, and reads sig-invalid */
    ['sig-invalid', async f => { f.keys = await H.listAB({ addDate: '2026-11-21' }); }],
  ];
  for (const [code, edit] of rows) {
    const f = H.clone(good); await edit(f); f.statement = R.statementFor(f.record, f.stamp, f.signature);
    const { v } = await refused(f, code);
    assert.equal(v.level, 'changed', code); assert.equal(v.checks.signature, 'invalid');
  }
  /* adding a stamp to an event of the embedded list later is not a swap */
  const s = H.clone(good); s.keys = await H.stampEvent(s.keys, 1, '2026-11-21T00:00:00Z');
  assert.equal((await R.verifyFile(s)).checks.signature, 'verified');
});
test('S8 rows 6 to 14: the signer; level changed, headline and question 1 say the signer was refused', async () => {
  const l = await H.listAB();
  /* 6: signer differs from owner (re-signed, so the signature holds) */
  const f6 = await H.sealV3(l, H.A); f6.signature.signer = 'Someone Else'; await H.resign(f6, H.A);
  const r6 = await refused(f6, 'signer-not-owner');
  assert.equal(r6.v.level, 'changed'); assert.equal(r6.rep.answers.unchanged, 'signer-refused');
  /* 7: the list changed (and re-signed into the seal) */
  const f7 = await H.sealV3(l, H.A); f7.keys.events[1].label = 'x'; await H.resign(f7, H.A);
  await refused(f7, 'keys-broken');
  /* 8: an event stamp for something else */
  const f8 = await H.sealV3(l, H.A); f8.keys.events[1].stamp = await H.tokenB64('ab'.repeat(64), '2026-11-21T00:00:00Z'); await H.resign(f8, H.A);
  await refused(f8, 'event-stamp-bad');
  /* 9: signed by a key not in the list */
  const f9 = await H.sealV3(l, H.A); f9.signature.key = await H.pub(H.X); f9.signature.keyId = await K.keyIdOf(R.fromBase64(f9.signature.key)); await H.resign(f9, H.X);
  await refused(f9, 'key-not-listed');
  /* 10: a newer list that does not continue this one */
  const other = await H.listAB({ addDate: '2026-11-22' });
  await refused(await H.sealV3(l, H.A), 'keys-fork', { keyList: other });
  const req = await K.joinRequest({ key: await H.pub(H.C), label: '', date: '2027-01-01', owner: l.owner }, H.signer(H.C));
  const newer = await K.addKey(l, { request: req, date: '2027-01-01', by: await H.pub(H.A) }, H.signer(H.A));
  assert.equal((await R.verifyFile(await H.sealV3(l, H.A), { keyList: newer })).checks.signer, 'listed');
  /* 11: stamped after the key's two years (the record's date inside them) */
  const late = await H.sealV3(l, H.A, { date: '2028-11-19', stamp: '2028-11-21T00:00:00Z' });
  const r11 = await refused(late, 'key-expired', { roots: await ROOTS() });
  assert.equal(r11.v.level, 'changed'); assert.equal(r11.v.checks.root, 'verified');
  /* 12: no stamp: a warning only, question 1 may still be answered */
  const v12 = await R.verifyFile(await H.sealV3(l, H.A));
  assert.equal(v12.ok, true); assert.ok(codes(v12).includes('key-expiry-undated'));
  assert.ok(D.verificationReport(v12, tr, {}).text.includes(words('key-expiry-undated').slice(0, 40)));
  /* 13: withdrawn, with a stamp earlier than the seal's */
  const note = await K.revocationNote({ key: await H.pub(H.A), made: '2026-11-19' }, H.signer(H.A));
  let withdrawn = await K.revokeKey(l, { keyId: l.listId, reason: 'lost', note, date: '2026-12-01', by: await H.pub(H.B) }, H.signer(H.B));
  withdrawn = await H.stampEvent(withdrawn, 2, '2026-12-01T09:00:00Z');
  const sealedBefore = await H.sealV3(l, H.A, { stamp: '2026-11-20T12:00:00Z' });
  const sealedAfter = await H.sealV3(l, H.A, { date: '2026-12-02', stamp: '2026-12-02T12:00:00Z' });
  const roots = await ROOTS();
  const r13 = await refused(sealedAfter, 'key-revoked', { keyList: withdrawn, roots });
  assert.deepEqual(r13.v.messages.find(m => m.code === 'key-revoked').values, { date: '2026-12-01' });
  assert.equal((await R.verifyFile(sealedBefore, { keyList: withdrawn, roots })).checks.signer, 'listed');   /* a lost key never voids past seals */
  /* without roots no time is relied on: neither the seal's nor the withdrawal's (review finding 1) */
  await refused(sealedBefore, 'key-revoked-undated', { keyList: withdrawn });
  /* a stamp from an authority the verifier does not trust, dated before the withdrawal, does not rescue a seal made after it */
  const forger = await (await import('./forge.mjs')).authority();
  const rec = H.plan('2026-12-02'), signed = await R.signSeal(rec, { keys: l, key: await H.pub(H.A), sign: H.signer(H.A) });
  const fake = await (await import('./forge.mjs')).token({ hash: fromHex(signed.sha512), signerCert: forger.signer, signerKeys: forger.signerKeys, certs: [forger.signer.der, forger.inter.der], time: new Date('2026-12-02T08:00:00Z') });
  const forged = await R.sealFile(rec, { reply: fake, roots: false }, signed);
  await refused(forged, 'key-revoked-undated', { keyList: withdrawn });
  assert.equal((await R.verifyFile(forged, { keyList: withdrawn, roots })).ok, false);
  /* 14: withdrawn, but the seal or the withdrawal has no stamp */
  await refused(await H.sealV3(l, H.A), 'key-revoked-undated', { keyList: withdrawn });
  const unstampedRevoke = await K.revokeKey(l, { keyId: l.listId, reason: 'lost', note, date: '2026-12-01', by: await H.pub(H.B) }, H.signer(H.B));
  await refused(sealedBefore, 'key-revoked-undated', { keyList: unstampedRevoke });
  /* a loose note given by the person counts as an undated withdrawal */
  await refused(sealedBefore, 'key-revoked-undated', { revocations: [note] });
  /* a note for a key not in the list: said, and nothing refused */
  const strangerNote = await K.revocationNote({ key: await H.pub(H.X), made: '2026-11-19' }, H.signer(H.X));
  const vn = await R.verifyFile(sealedBefore, { revocations: [strangerNote] });
  assert.equal(vn.ok, true); assert.ok(codes(vn).includes('note-key-not-listed'));
});
test('a note-only withdrawal: no listed key left; its date is ignored, unstamped it is undated', async () => {
  const l = await H.listA();
  const note = await K.revocationNote({ key: await H.pub(H.A), made: '2026-11-19' }, H.signer(H.A));
  const self = await K.revokeKey(l, { keyId: l.listId, reason: 'lost', note, date: '2026-11-25', by: null });
  assert.equal(self.events[1].sig, null);
  assert.equal((await ok(self)).ok, true);
  const sealed = await H.sealV3(l, H.A, { stamp: '2026-11-20T12:00:00Z' });
  const roots = await ROOTS();
  await refused(sealed, 'key-revoked-undated', { keyList: self, roots });
  /* stamped after the seal: the seal stands; stamped before: refused */
  assert.equal((await R.verifyFile(sealed, { keyList: await H.stampEvent(self, 1, '2026-11-26T00:00:00Z'), roots })).checks.signer, 'listed');
  const later = await H.sealV3(l, H.A, { date: '2026-11-27', stamp: '2026-11-27T12:00:00Z' });
  await refused(later, 'key-revoked', { keyList: await H.stampEvent(self, 1, '2026-11-26T00:00:00Z'), roots });
  /* a self-revoke without the note is refused */
  const bad = H.clone(self); bad.events[1].note = null; assert.equal((await ok(bad)).code, 'keys-broken');
});
test('versions: a version 3 file edited to version 2 fails; version 1 and 2 still verify, naming no signer', async () => {
  const f = await H.sealV3(await H.listA(), H.A);
  const g = H.clone(f); g.version = 2;
  assert.equal((await R.verifyFile(g)).level, 'unreadable');
  /* stripping the signature from a stamped file: its stamp dates the signed body, so it no longer fits */
  const stamped = await H.sealV3(await H.listA(), H.A, { stamp: '2026-11-20T12:00:00Z' });
  const h = H.clone(stamped); delete h.signature; delete h.keys; h.version = 2; h.statement = R.statementFor(h.record, h.stamp);
  const vh = await R.verifyFile(h);
  assert.equal(vh.ok, false); assert.equal(vh.checks.token, 'other-record');
  /* stripped from an unstamped file it reads as what it then is: a local seal that names no signer */
  const u = H.clone(f); delete u.signature; delete u.keys; u.version = 2; u.statement = R.statementFor(u.record, u.stamp);
  const vu = await R.verifyFile(u);
  assert.equal(vu.level, 'local'); assert.ok(codes(vu).includes('no-personal-key')); assert.ok(!codes(vu).includes('signed-by-key'));
  const v2 = await R.sealFile(H.plan());
  assert.equal(v2.version, 2);
  const v = await R.verifyFile(v2);
  assert.equal(v.ok, true); assert.ok(codes(v).includes('no-personal-key')); assert.equal(v.checks.signature, 'not-applicable');
  /* a repeated field anywhere in the file is refused */
  const text = R.fileText(f).replace('"alg": "Ed25519",', '"alg": "Ed25519", "alg": "Ed25519",');
  assert.equal((await R.verifyFile(text)).level, 'unreadable');
});
test('the writer refuses a key not current in the list, and a reply that does not verify', async () => {
  const l = await H.listA();
  await assert.rejects(R.signSeal(H.plan(), { keys: l, key: await H.pub(H.X), sign: H.signer(H.X) }), e => e.code === 'key-not-listed');
  await assert.rejects(R.signSeal(H.plan(), { keys: l, key: await H.pub(H.A), sign: H.signer(H.X) }), e => e.code === 'bad-signature');
  await assert.rejects(K.newKeyList({ owner: 'D', key: await H.pub(H.A), label: '', date: '2026-11-19' }, H.signer(H.B)), e => e.code === 'bad-signature');
});
test('qualifiedFile and checkFile read a version 3 stamp over the body', async () => {
  const f = await H.sealV3(await H.listA(), H.A, { stamp: '2026-11-20T12:00:00Z' });
  const q = await D.qualifiedFile([], f);
  assert.equal(q.parts.file.status, 'pass'); assert.equal(q.parts.timestamp.status, 'pass');
  const { report } = await D.checkFile(f, { roots: await ROOTS() }, tr);
  assert.equal(report.answers.unchanged, 'yes');
});

/* ---------- review of seal build 2: findings 2 and 3 ---------- */
test('a backdated seal: the qualified answer never stands beside a refused signer (finding 2)', async () => {
  const a = await H.auth(), roots = await ROOTS(), l = await H.listAB();
  const services = [{ country: 'ZZ', tsp: 'Made-up provider', name: 'Made-up QTST', type: QTST, status: GRANTED, start: '2020-01-01T00:00:00Z',
    startMs: Date.parse('2020-01-01T00:00:00Z'), certs: [a.signer.der], history: [], listIssued: '2026-11-01T00:00:00Z' }];
  /* the record's date is inside the key's two years, the trusted stamp is after them */
  const late = await H.sealV3(l, H.A, { date: '2028-11-19', stamp: '2028-11-21T00:00:00Z' });
  const v = await R.verifyFile(late, { roots });
  assert.equal(v.checks.signer, 'refused'); assert.ok(codes(v).includes('key-expired'));
  /* qualifiedFile without roots dates the key by the record: on its own it passes, so the report must not take it */
  const bare = await D.qualifiedFile(services, late);
  assert.equal(bare.verdict, 'qualified');
  assert.equal(D.verificationReport(v, tr, { file: late, qualified: bare }).answers.qualified, 'incomplete');
  /* checkFile passes the roots to both: the qualified part sees the same refusal */
  const { qualified, report } = await D.checkFile(late, { services, roots }, tr);
  assert.equal(qualified.parts.file.status, 'fail'); assert.ok(qualified.parts.file.values.failed.includes('signer'));
  assert.equal(report.answers.qualified, 'not-qualified');
  assert.equal(report.answers.unchanged, 'signer-refused');
  /* a sound seal still reads qualified through checkFile */
  const good = await H.sealV3(l, H.A, { date: '2026-11-21', stamp: '2026-11-21T10:00:00Z' });
  assert.equal((await D.checkFile(good, { services, roots }, tr)).report.answers.qualified, 'qualified');
});

test('names refuse C1 controls, zero-width, joiner and direction characters (finding 3)', async () => {
  const bad = ['\u0080', '\u0085', '\u009f', '\u200b', '\u200c', '\u200d', '\u200e', '\u200f', '\u202a', '\u202d', '\u202e', '\u2060', '\u2066', '\u2069', '\ufeff'];
  for (const c of bad) {
    assert.equal(K.isName('Daniel' + c + ' Brady'), false, 'U+' + c.codePointAt(0).toString(16));
    await assert.rejects(H.listA('Daniel' + c + ' Brady'), 'list owner U+' + c.codePointAt(0).toString(16));
  }
  for (const okName of ['Daniel Brady', 'Aoife N\u00ed Bhriain', 'Zo\u00eb \u00a0O\u2019Neill', '\u674e\u534e']) assert.equal(K.isName(okName), true, okName);
  /* a seal whose signer name carries a right-to-left override: refused even when re-signed */
  const l = await H.listAB(), f = await H.sealV3(l, H.A);
  f.signature.signer = 'Daniel \u202eydarB'; await H.resign(f, H.A);
  const v = await R.verifyFile(f);
  assert.equal(v.ok, false); assert.equal(v.checks.signature, 'invalid');
  /* and a list whose owner carries a zero-width space, forced in and re-chained: refused */
  const g = H.clone(l); g.owner = 'Daniel\u200b Brady';
  assert.equal((await ok(await H.rechain(g, [H.A, H.A]))).ok, false);
});

/* ---------- the Rust fixtures (task 1) ---------- */
const RUST = fileURLToPath(new URL('./fixtures/rust-keys/', import.meta.url));
test('fixtures made by Rust (task 1) verify here: lists, chain, requests, notes, seal signatures, canonical text', async () => {
  const read = n => JSON.parse(readFileSync(RUST + n + '.json', 'utf8'));
  const lists = read('lists'), requests = read('requests'), notes = read('notes'), seals = read('seals'), canonical = read('canonical');
  let n = 0;
  for (const [k, l] of Object.entries(lists)) { assert.equal((await ok(l)).ok, true, 'list ' + k); n++; }
  const chain = ['first', 'afterJoin', 'afterRotation', 'final'];
  for (let i = 1; i < chain.length; i++) { assert.equal(K.continues(lists[chain[i - 1]], lists[chain[i]]), true, chain[i]); n++; }
  for (const [k, q] of Object.entries(requests)) { assert.equal(await K.checkJoin(q), null, 'request ' + k); n++; }
  for (const [k, q] of Object.entries(notes)) { assert.equal(await K.checkNote(q), null, 'note ' + k); n++; }
  assert.ok(seals.length > 0);
  for (const s of seals) {
    const payload = JSON.parse(s.payload);
    assert.equal(canonicalText(payload), s.payload, s.what + ': canonical text');   /* Rust and Node canonicalise alike */
    assert.equal(s.label, K.DOMAINS[s.kind], s.what);
    assert.equal(await K.verifySig(s.kind, payload, R.fromBase64(s.signature), K.keyBytes(s.key)), true, s.what);
    assert.equal(payload.keyId, await K.keyIdOf(R.fromBase64(s.key)), s.what + ': key ID');
    n += 4;
  }
  const heads = { 'key list header': K.headerOf(lists.final) };
  lists.final.events.forEach((e, i) => { heads['event ' + i + ' core'] = K.eventCore(e); });
  for (const c of canonical) {
    if (c.canonical !== undefined) {
      assert.equal(toHex(await digest('SHA-256', new TextEncoder().encode(c.canonical))), c.sha256, c.what);
      assert.equal(canonicalText(JSON.parse(c.canonical)), c.canonical, c.what + ': canonical text');
      if (heads[c.what]) assert.equal(canonicalText(heads[c.what]), c.canonical, c.what + ': made here');
      n += 2;
    } else {
      const m = /^keys hash of list (\w+) /.exec(c.what);
      assert.ok(m && lists[m[1]], c.what);
      assert.equal(await K.keysHash(lists[m[1]]), c.sha256, c.what); n++;
    }
  }
  assert.ok(n >= 45, 'checks: ' + n);
});

/* security round 2, finding 4: isName refuses exactly the characters in fixtures/hidden-name-chars.txt, the list the
   Rust key store (seal_key_tests.rs) checks against too; and that list holds every Cf, Zl and Zp character this
   engine knows */
test('names: isName refuses exactly the shared hidden-character list, which covers every Cf, Zl and Zp', async () => {
  const { readFileSync } = await import('node:fs');
  const ranges = readFileSync(new URL('./fixtures/hidden-name-chars.txt', import.meta.url), 'utf8').split('\n').map(l => l.trim())
    .filter(l => l && !l.startsWith('#')).map(l => { const [a, b = a] = l.split('-'); return [parseInt(a, 16), parseInt(b, 16)]; });
  const listed = cp => ranges.some(([a, b]) => cp >= a && cp <= b);
  const cat = /[\p{Cf}\p{Zl}\p{Zp}]/u;
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    const ch = String.fromCodePoint(cp);
    if (K.isName('a' + ch + 'b') === listed(cp)) assert.fail('U+' + cp.toString(16).toUpperCase() + (listed(cp) ? ' is listed but allowed' : ' is refused but not listed'));
    if (cat.test(ch) && !listed(cp)) assert.fail('U+' + cp.toString(16).toUpperCase() + ' is Cf, Zl or Zp but not listed');
  }
  for (const ok of ['Daniel Brady', 'Aoife Ní Bhriain', 'Zoë O’Neill', '李华', 'Dan Brady']) assert.ok(K.isName(ok), ok);
});

/* a key list Rust made from a decomposed name ("Cafe" + U+0301): Rust stored and signed it in NFC, so it verifies here
   and gives the same bytes this module makes from the same typed text */
test('Rust normalises names to NFC before signing: its list, note and join request from a decomposed name verify', async () => {
  const f = JSON.parse(readFileSync(RUST + 'nfc.json', 'utf8'));
  assert.notEqual(f.typed.owner, f.typed.owner.normalize('NFC'));   /* the fixture really was typed decomposed */
  assert.notEqual(f.typed.label, f.typed.label.normalize('NFC'));
  assert.equal(f.list.owner, f.typed.owner.normalize('NFC'));
  assert.equal(f.list.events[0].label, f.typed.label.normalize('NFC'));
  assert.equal(f.join.owner, f.typed.owner.normalize('NFC'));
  assert.equal((await ok(f.list)).ok, true);
  assert.equal(await K.checkNote(f.note), null);
  assert.equal(await K.checkJoin(f.join), null);
  /* the header this module's keyList writes from the same typed text (nameIn: NFC) is byte for byte Rust's */
  const header = { format: 'tally-keys', version: 1, listId: f.list.listId, owner: f.typed.owner.normalize('NFC') };
  assert.equal(canonicalText(K.headerOf(f.list)), canonicalText(header));
  assert.equal(f.list.events[0].prev, toHex(await digest('SHA-256', new TextEncoder().encode(canonicalText(header)))));
  /* and the verifier still refuses the decomposed form if it is forced into a list */
  const g = H.clone(f.list); g.owner = f.typed.owner;
  assert.equal((await ok(g)).code, 'name-not-nfc');
});

/* the writer takes a name as Rust's clean_name does (trim, NFC, then the length): so the JS writer never makes a list its
   own verifier refuses, and the same typed text gives Rust's bytes. The signer returns Rust's signature from nfc.json;
   each builder checks it over its own payload, so any byte that differs from Rust's fails with bad-signature. */
test('the writer trims, normalises to NFC and only then counts the length, as Rust does', async () => {
  const f = JSON.parse(readFileSync(RUST + 'nfc.json', 'utf8'));
  const rustSig = { keylist: f.list.events[0].sig, join: f.join.sig };
  const replay = async kind => R.fromBase64(rustSig[kind]);
  const composed = { owner: f.typed.owner.normalize('NFC'), label: f.typed.label.normalize('NFC') };
  const padded = { owner: ' 　' + f.typed.owner + '\u0085 ', label: '\t' + f.typed.label + ' ' };
  for (const typed of [f.typed, composed, padded]) {
    const list = await K.newKeyList({ owner: typed.owner, key: f.key, label: typed.label, date: '2026-01-10' }, replay);
    assert.equal(canonicalText(list), canonicalText(f.list));
    const join = await K.joinRequest({ key: f.key, label: typed.label, date: '2026-01-11', owner: typed.owner }, replay);
    assert.equal(canonicalText(join), canonicalText(f.join));
  }
  /* U+0958 becomes two units in NFC: 100 fit in 200, 101 do not, and the writer refuses them before signing */
  const pub = await H.pub(H.A);
  const l = await K.newKeyList({ owner: 'क़'.repeat(100), key: pub, label: 'x', date: '2026-11-19' }, H.signer(H.A));
  assert.equal(l.owner.length, 200);
  assert.equal((await ok(l)).ok, true);
  await assert.rejects(K.newKeyList({ owner: 'क़'.repeat(101), key: pub, label: 'x', date: '2026-11-19' }, H.signer(H.A)), e => e.code === 'bad-name');
  await assert.rejects(K.joinRequest({ key: pub, label: 'क़'.repeat(101), date: '2026-11-19', owner: 'x' }, H.signer(H.A)), e => e.code === 'bad-name');
  /* only space is not a name; trimmed to empty, a label may be empty as Rust allows */
  await assert.rejects(K.newKeyList({ owner: '  ', key: pub, label: 'x', date: '2026-11-19' }, H.signer(H.A)), e => e.code === 'bad-name');
  assert.equal((await K.newKeyList({ owner: 'x', key: pub, label: ' ', date: '2026-11-19' }, H.signer(H.A))).events[0].label, '');
  /* Rust's trim, not JS trim: U+FEFF is kept and refused, as Rust refuses it */
  await assert.rejects(K.newKeyList({ owner: '﻿x', key: pub, label: 'x', date: '2026-11-19' }, H.signer(H.A)), e => e.code === 'bad-name');
});

/* the trim is linear: a long inner run of spaces (review A, round 1) is refused at once, not after seconds */
test('a name with a long inner run of spaces is refused quickly', async () => {
  const pub = await H.pub(H.A), t = Date.now();
  await assert.rejects(K.newKeyList({ owner: 'x' + ' '.repeat(1e6) + 'x', key: pub, label: 'x', date: '2026-11-19' }, H.signer(H.A)), e => e.code === 'bad-name');
  assert.ok(Date.now() - t < 1000, 'took ' + (Date.now() - t) + ' ms');
  assert.equal((await K.newKeyList({ owner: ' 　a  b\u0085 ', key: pub, label: 'x', date: '2026-11-19' }, H.signer(H.A))).owner, 'a  b');
});
