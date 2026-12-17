/* The check lines (NOTES.md, "Seal verification, independent check and Zenodo witness specification", Part 1: V1 to
   V8): one test per requirement, as the specification states it, on real sealed files made here, with words from
   words.json. Made-up authorities only (forge.mjs); no private key is stored. MIT licence, Copyright (c) 2026 Daniel Brady. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as R from '../record.mjs';
import * as D from '../verdict.mjs';
import * as K from '../keys.mjs';
import * as S from '../seal.mjs';
import * as F from './forge.mjs';
import * as H from './keys-helpers.mjs';
import { QTST, GRANTED } from '../trustlist.mjs';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const WORDS = JSON.parse(readFileSync(here('../words.json'), 'utf8'));
const tr = (k, v) => (WORDS[k] === undefined ? 'MISSING ' + k : WORDS[k].replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : 'MISSING{' + n + '}')));
const word = (k, v = {}) => tr(k, v);
const rv = n => new Uint8Array(readFileSync(here('./fixtures/revocation/' + n)));
const RECORD = JSON.parse(readFileSync(here('./fixtures/revocation/record.json'), 'utf8'));
const ROOT = rv('root.der'), TSA = rv('tsa.der');
const T0 = '2020-01-01T00:00:00Z';
const svc = (cert, o = {}) => ({ country: 'ZZ', tsp: 'Made-up provider', name: o.name || 'Made-up QTST', type: QTST, status: GRANTED, start: T0, startMs: Date.parse(T0), certs: [cert], history: [], listIssued: '2026-11-01T00:00:00Z' });
const item = n => ({ kind: n.startsWith('ocsp') ? 'ocsp' : 'crl', der: rv(n + '.der') });
const sealWith = names => R.sealFile(RECORD, { reply: rv('token.tsr'), nonce: null, roots: [ROOT], revocation: names && names.map(item) });
const copy = o => JSON.parse(JSON.stringify(o));
const nums = r => r.lines.map(l => l.n);
const lineOf = (r, n) => r.lines.find(l => l.n === n);
const SERVICE = 'Revocation test timestamp signer (made up)', ROOTNAME = 'Revocation test root (made up)', DAY = '2026-11-18';
const ROOTS = async () => [(await H.auth()).root.der];

/* the fixtures every test below can draw on */
let FX;
async function fixtures() {
  if (FX) return FX;
  const good = await sealWith(['ocsp-tsa-good', 'crl-root-good']);
  const local = await R.sealFile(RECORD);
  const l = await H.listAB();
  const v3 = await H.sealV3(l, H.A, { stamp: '2026-11-20T12:00:00Z' });
  const v3local = await H.sealV3(l, H.A);
  const data = await R.sealFile(await R.dataRecord({ program: { version: RECORD.program.version }, installation: RECORD.installation, date: RECORD.date, serial: RECORD.serial + 1, data: await R.dataFingerprint({ rows: [[1]] }), plan: good, values: [] }));
  FX = { good, local, l, v3, v3local, data };
  return FX;
}
const full = { roots: [ROOT], services: [svc(ROOT)] };

test('V1: free, offline, no key: no network call is made, and the lines are the same with the network blocked', async () => {
  const fx = await fixtures();
  const cases = [[fx.good, full], [fx.local, {}], [fx.data, { ...full, plan: fx.good }], [fx.v3, { roots: await ROOTS() }], [fx.v3local, {}], ['junk', {}]];
  const open = [];
  for (const [f, o] of cases) open.push((await D.checkLines(f, o, tr)).text, JSON.stringify(await D.onlineRevocationPlan(f, o, tr)));
  const saved = { fetch: globalThis.fetch, XMLHttpRequest: globalThis.XMLHttpRequest, WebSocket: globalThis.WebSocket };
  const calls = [];
  const block = name => function () { calls.push(name); throw new Error('network blocked in this test'); };
  globalThis.fetch = block('fetch'); globalThis.XMLHttpRequest = block('XMLHttpRequest'); globalThis.WebSocket = block('WebSocket');
  try {
    const blocked = [];
    for (const [f, o] of cases) blocked.push((await D.checkLines(f, o, tr)).text, JSON.stringify(await D.onlineRevocationPlan(f, o, tr)));
    assert.deepEqual(blocked, open);
    assert.deepEqual(calls, []);   /* no request until the person presses "Check online", and then the caller makes it */
  } finally { Object.assign(globalThis, saved); }
  /* no key, account or key store: a version 3 file is checked from what it carries */
  assert.equal(lineOf(await D.checkLines(fx.v3, { roots: await ROOTS() }, tr), 4).status, 'passed');
});

test('V2: one line per check, only the lines that apply, each passed, failed or not checked', async () => {
  const fx = await fixtures();
  assert.deepEqual(nums(await D.checkLines(fx.good, full, tr)), [1, 2, 3, 7, 8, 9, 10]);   /* version 2: no signature lines */
  assert.deepEqual(nums(await D.checkLines(fx.local, {}, tr)), [1, 2, 3, 7, 8, 9, 10]);
  assert.deepEqual(nums(await D.checkLines(fx.v3, { roots: await ROOTS() }, tr)), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(nums(await D.checkLines(fx.data, { ...full, plan: fx.good }, tr)), [1, 2, 3, 7, 8, 9, 10, 11]);   /* the plan line only for a data seal */
  assert.deepEqual(nums(await D.checkLines('junk', {}, tr)), [1]);
  /* line 10 is left out when the signer is itself the listed certificate */
  const own = await D.checkLines(await sealWith(null), { roots: [TSA], services: [svc(TSA)] }, tr);
  assert.deepEqual(nums(own), [1, 2, 3, 7, 8, 9]);
  for (const r of [own, await D.checkLines(fx.v3local, {}, tr)]) for (const l of r.lines) assert.ok(['passed', 'failed', 'notChecked'].includes(l.status));
});

test('V3: the headline counts lines, for every mix of passed, failed and not checked, and never says more', async () => {
  const S3 = ['passed', 'failed', 'notChecked'];
  const all = [[]];
  for (let len = 1; len <= 5; len++) for (let i = 0; i < 3 ** len; i++) all.push(Array.from({ length: len }, (_, j) => S3[Math.floor(i / 3 ** j) % 3]));
  for (const s of all) {
    const h = D.headlineOf(s, 3).map(x => word(x.key, x.values)).join(' ');
    const n = s.length, k = s.filter(x => x === 'failed').length, p = s.filter(x => x === 'passed').length, q = n - k - p;
    const want = n === 0 ? 'This file could not be checked.' : k ? `${k} of ${n} checks failed.` : q ? `${p} of ${n} checks passed; ${q} could not be checked.` : `All ${n} checks passed. 3 things were not checked (see below).`;
    assert.equal(h, want, s.join(','));
    if (k || q || n === 0) assert.ok(!/All \d+ checks passed/.test(h), s.join(','));
  }
  assert.equal(D.headlineOf(['passed', 'odd'], 2).map(x => x.key)[0], 'seal.verify.headline.incomplete');   /* an unknown status never counts as passed */
  assert.equal(D.headlineOf(['passed'], 2, true)[0].key, 'seal.verify.headline.unreadable');
  /* a real file: every line passed */
  const fx = await fixtures();
  const r = await D.checkLines(fx.good, full, tr);
  assert.equal(r.headline.text, 'All 7 checks passed. 4 things were not checked (see below).');
  assert.equal(r.headline.detail, null);
  /* a statement claiming more than the fields support: line 3 fails with the statement words, the headline counts one */
  const st = copy(fx.local); st.statement = copy(fx.good.statement);   /* claims a timestamp it does not have */
  const rs = await D.checkLines(st, {}, tr);
  assert.equal(lineOf(rs, 3).text, "The seal's statement claims more than this record supports.");
  assert.equal(rs.headline.text, `1 of ${rs.lines.length} checks failed.`);
  assert.equal(rs.headline.detail, lineOf(rs, 3).text);   /* the first failed line repeated under the headline */
  /* unreadable */
  const j = await D.checkLines('{"format":"tally-seal"}', {}, tr);
  assert.equal(j.headline.text, 'This file could not be checked.');
  assert.equal(j.headline.detail, 'This is not a Tally sealed file, or it is damaged.');
});

test('V4: every check runs; a failure shows its own line and the lines that depend on it as not checked', async () => {
  const fx = await fixtures();
  const text = r => Object.fromEntries(r.lines.map(l => [l.n, l.text]));
  const dep = i => `Not checked, because check ${i} failed.`, depNot = i => `Not checked, because check ${i} was not checked.`;
  /* a changed record: 2 fails, everything on it says so */
  const changed = copy(fx.good); changed.record.serial += 1;
  const c = text(await D.checkLines(changed, full, tr));
  assert.equal(c[2], 'The record was changed after sealing.');
  assert.deepEqual([c[3], c[7], c[8], c[9], c[10]], [dep(2), dep(2), depNot(7), depNot(8), depNot(8)]);
  /* a broken signature (version 3): 4 fails, 5 and 6 depend on it; the timestamp lines still run */
  const sig = copy(fx.v3); sig.signature.value = R.toBase64(new Uint8Array(64));
  const s = text(await D.checkLines(sig, { roots: await ROOTS() }, tr));
  assert.equal(s[4], word('seal.sig-invalid'));
  assert.deepEqual([s[5], s[6]], [dep(4), depNot(5)]);
  assert.equal(s[2], 'The record matches its fingerprint ' + D.shortFingerprint(fx.v3.fingerprint.sha256) + '.');
  /* a damaged token: 7 fails, 8 depends on it, 9 and 10 on 8 */
  const tok = copy(fx.good); tok.stamp.token = tok.stamp.token.slice(0, -8) + 'AAAAAAAA';
  const t = text(await D.checkLines(tok, full, tr));
  assert.equal(t[7], 'The timestamp is for a different record, or it is damaged.');
  assert.deepEqual([t[8], t[9], t[10]], [dep(7), depNot(8), depNot(8)]);
  assert.equal(t[3], "The record ID and the seal's statement belong to this record.");   /* checks that do not depend on 7 still run */
  /* a wrong plan: 11 fails on its own, nothing else depends on it */
  const otherPlan = await R.sealFile({ ...RECORD, serial: RECORD.serial + 7 });
  const p = await D.checkLines(fx.data, { ...full, plan: otherPlan }, tr);
  assert.equal(lineOf(p, 11).text, 'The plan you gave is not the plan this data seal names.');
  assert.deepEqual(p.lines.filter(l => l.status === 'failed').map(l => l.n), [11]);
  /* a stamped version 3 seal with no known root: line 6 depends on 8 (the stamp's time is not relied on) */
  const noRoot = text(await D.checkLines(fx.v3, {}, tr));
  assert.equal(noRoot[6], depNot(8));
  assert.deepEqual(D.LINE_DEPENDS[12], [8]);
});

test('V5: the summary block: record ID, kind, date, short fingerprint, the stamp time in UTC with its service, and the key', async () => {
  const fx = await fixtures();
  const r = await D.checkLines(fx.good, full, tr);
  assert.deepEqual(r.summary.lines, [`Record ID: ${fx.good.id}`, 'Kind: ' + word('seal.kind.tally-plan'), `Date the record gives: ${RECORD.date}`,
    'Short fingerprint: ' + D.shortFingerprint(fx.good.fingerprint.sha256), `Timestamp: 2026-11-18T21:14:02.000Z (UTC), from ${SERVICE}`]);
  assert.match(D.shortFingerprint(fx.good.fingerprint.sha256), /^[0-9a-f]{4} [0-9a-f]{4} [0-9a-f]{4} [0-9a-f]{4}$/);
  const v3 = await D.checkLines(fx.v3, { roots: await ROOTS() }, tr);
  assert.equal(v3.summary.lines.at(-1), `Key ${fx.v3.signature.keyId}`);
  assert.equal((await D.checkLines(fx.local, {}, tr)).summary.lines.length, 4);   /* no timestamp, no time line */
});

test('V6: every line passes, fails and (where shown) is not checked with the table\'s exact words, in order', async () => {
  const fx = await fixtures();
  const roots3 = await ROOTS();
  const L = async (f, o, n) => lineOf(await D.checkLines(f, o, tr), n);
  const is = async (f, o, n, status, text) => { const l = await L(f, o, n); assert.ok(l, 'line ' + n); assert.equal(l.status, status, n + ': ' + l.text); assert.equal(l.text, text, 'line ' + n); };
  /* 1 */
  await is(fx.good, full, 1, 'passed', 'This is a Tally sealed file, version 2.');
  await is(fx.v3, {}, 1, 'passed', 'This is a Tally sealed file, version 3.');
  await is('{', {}, 1, 'failed', 'This is not a Tally sealed file, or it is damaged.');
  /* 2 */
  await is(fx.good, full, 2, 'passed', 'The record matches its fingerprint ' + D.shortFingerprint(fx.good.fingerprint.sha256) + '.');
  const ch = copy(fx.local); ch.record.serial += 1;
  await is(ch, {}, 2, 'failed', 'The record was changed after sealing.');
  /* 3 */
  await is(fx.good, full, 3, 'passed', "The record ID and the seal's statement belong to this record.");
  const id = copy(fx.local); id.id = id.id.replace('-0001-', '-0002-');
  await is(id, {}, 3, 'failed', 'The record ID does not belong to this record.');
  const typed = await L(fx.good, { ...full, expectId: fx.good.id.replace('-0001-', '-0002-') }, 3);
  assert.equal(typed.status, 'failed');   /* a record ID the person typed from elsewhere is never lost */
  /* 4 */
  await is(fx.v3, { roots: roots3 }, 4, 'passed', 'The signature matches the record.');
  const sig = copy(fx.v3local); sig.signature.value = R.toBase64(new Uint8Array(64));
  await is(sig, {}, 4, 'failed', word('seal.sig-invalid'));
  /* 5 */
  await is(fx.v3, { roots: roots3 }, 5, 'passed', "The key is on the signer's key list, and the list is intact.");
  const other = copy(fx.v3local); other.signature.signer = 'Someone Else'; await H.resign(other, H.A);
  await is(other, {}, 5, 'failed', word('seal.signer-not-owner'));
  /* 6 */
  await is(fx.v3, { roots: roots3 }, 6, 'passed', 'The key was in date and not withdrawn when the seal was made.');
  await is(fx.v3local, {}, 6, 'notChecked', word('seal.key-expiry-undated'));
  const note = await K.revocationNote({ key: await H.pub(H.A), made: '2026-11-19' }, H.signer(H.A));
  let withdrawn = await K.revokeKey(fx.l, { keyId: fx.l.listId, reason: 'lost', note, date: '2026-12-01', by: await H.pub(H.B) }, H.signer(H.B));
  withdrawn = await H.stampEvent(withdrawn, 2, '2026-12-01T09:00:00Z');
  const after = await H.sealV3(fx.l, H.A, { date: '2026-12-02', stamp: '2026-12-02T12:00:00Z' });
  const r6 = await D.checkLines(after, { roots: roots3, keyList: withdrawn }, tr);
  assert.equal(lineOf(r6, 5).status, 'passed');
  assert.equal(lineOf(r6, 6).status, 'failed'); assert.equal(lineOf(r6, 6).text, word('seal.key-revoked', { date: '2026-12-01' }));
  /* 7 */
  await is(fx.good, full, 7, 'passed', 'The timestamp is for this record.');
  const tok = copy(fx.good); tok.stamp.token = tok.stamp.token.slice(0, -8) + 'AAAAAAAA';
  await is(tok, full, 7, 'failed', 'The timestamp is for a different record, or it is damaged.');
  await is(fx.local, {}, 7, 'notChecked', 'This seal has no outside timestamp.');
  /* 8 */
  await is(fx.good, full, 8, 'passed', `The timestamp was signed by ${SERVICE}, with certificates that lead to ${ROOTNAME}.`);
  await is(fx.good, { roots: [rv('unrelated.der')] }, 8, 'failed', "The timestamp's certificates do not lead to a timestamp service this copy of Tally knows.");
  const noStoredRoot = copy(await sealWith(null)); noStoredRoot.stamp.root = null; noStoredRoot.stamp.rootSha256 = null; noStoredRoot.statement = R.statementFor(noStoredRoot.record, noStoredRoot.stamp);
  await is(noStoredRoot, {}, 8, 'notChecked', `No root was stored with the seal, and this copy of Tally has none for ${SERVICE}.`);
  /* 9 */
  await is(fx.good, full, 9, 'passed', `Made-up QTST was a qualified timestamp service on the EU trusted list on ${DAY}.`);
  await is(fx.good, { roots: [ROOT], services: [svc(rv('unrelated.der'))] }, 9, 'failed', `${SERVICE} was not a qualified timestamp service on ${DAY}.`);
  await is(fx.good, { roots: [ROOT] }, 9, 'notChecked', `Not compared with the EU trusted list: this copy of Tally has no list covering ${DAY}.`);
  /* 10 */
  await is(fx.good, full, 10, 'passed', "The timestamp's certificates were not revoked, by data stored with the seal.");
  const revoked = copy(fx.good); revoked.stamp.revocation[0].data = R.toBase64(rv('ocsp-tsa-revoked.der')); revoked.statement = R.statementFor(revoked.record, revoked.stamp);
  const l10 = await L(revoked, full, 10);
  assert.equal(l10.status, 'failed'); assert.match(l10.text, /^A certificate of the timestamp was revoked: Revocation test timestamp signer \(made up\), on \d{4}-\d{2}-\d{2}\.$/);
  await is(await sealWith(null), full, 10, 'notChecked', 'No revocation data were stored with the seal.');
  /* review B, finding 3: a revocation verifyFile found is shown even when the list makes line 10 not needed */
  const l10b = await L(revoked, { roots: [ROOT], services: [svc(TSA)] }, 10);
  assert.equal(l10b.status, 'failed');
  /* 11 */
  await is(fx.data, { ...full, plan: fx.good }, 11, 'passed', `This data seal names plan ${fx.good.id}, and the plan you gave matches it.`);
  await is(fx.data, { ...full, plan: await R.sealFile({ ...RECORD, serial: RECORD.serial + 7 }) }, 11, 'failed', 'The plan you gave is not the plan this data seal names.');
  await is(fx.data, full, 11, 'notChecked', 'The plan this data seal names was not given, so it was not compared.');
  /* the plan's timestamp leads to a root this copy does not know: line 11 fails with its own words (review A, advice 1) */
  await is(fx.data, { roots: await ROOTS() }, 11, 'failed', "The plan's timestamp does not lead to a timestamp service this copy of Tally knows.");
  /* the data stamped before the plan (a backdating service or a clock set back): line 11 fails with its own words */
  const a = await H.auth(), proot = [a.root.der];
  const pr = H.plan('2026-11-20', 3), pfp = await S.fingerprint(pr);
  const planFile = await R.sealFile(pr, { reply: await H.token(pfp.sha512, '2026-11-20T12:00:00Z'), roots: proot });
  const dr = await R.dataRecord({ program: { version: '0.4.0' }, installation: H.INST, date: '2026-11-20', serial: 4, data: await R.dataFingerprint({ rows: [[1]] }), plan: planFile, values: [] });
  const early = await R.sealFile(dr, { reply: await H.token((await S.fingerprint(dr)).sha512, '2026-11-20T08:00:00Z'), roots: proot });
  const order = await L(early, { roots: proot, plan: planFile }, 11);
  assert.equal(order.status, 'failed', order.text);
  assert.match(order.text, /^The data were timestamped/);
  /* the order, and the words keys */
  const r = await D.checkLines(fx.data, { ...full, plan: fx.good }, tr);
  assert.deepEqual(nums(r), [...nums(r)].sort((a, b) => a - b));
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) assert.ok(WORDS[`seal.check.${n}.passed`], n);
});

test('V7: the "Not checked" list, always shown, in order, and N3 and N4 leave it once their checks have run', async () => {
  const fx = await fixtures();
  const items = r => r.notChecked.items.map(i => [i.id, i.text, i.button]);
  const N5 = word('seal.verify.n5'), N4 = word('seal.verify.n4.none'), ON = 'Check online';
  assert.deepEqual(items(await D.checkLines(fx.good, full, tr)), [['N1', word('seal.verify.n1.noSigner'), null], ['N3', word('seal.verify.n3'), ON], ['N4', N4, null], ['N5', N5, null]]);
  assert.deepEqual(items(await D.checkLines(fx.local, {}, tr)), [['N1', word('seal.verify.n1.noSigner'), null], ['N3', 'This seal has no outside timestamp, so there is nothing to check for revocation.', null], ['N4', N4, null], ['N5', N5, null]]);
  const v3 = await D.checkLines(fx.v3, { roots: await ROOTS(), deposit: { doi: '10.5281/zenodo.123' } }, tr);
  assert.deepEqual(items(v3), [
    ['N1', `Who the signer is. Whoever made key ${fx.v3.signature.keyId} typed the name ${fx.v3.signature.signer}; Tally does not check names.`, null],
    ['N2', 'Whether the signer withdrew this key in a note you have not given.', null], ['N3', word('seal.verify.n3'), ON],
    ['N4', 'Whether the Zenodo deposit 10.5281/zenodo.123 still matches this file.', ON], ['N5', N5, null]]);
  assert.equal(v3.notChecked.heading, 'Not checked');
  assert.deepEqual(v3.notChecked.items.map(i => i.action), [null, null, 'revocation', 'zenodo', null]);
  /* after V8 has run: N3 gone, line 12 in its place; after V14: N4 gone */
  const ran = await D.checkLines(fx.good, { ...full, online: { nowMs: Date.parse('2026-11-25T00:00:00Z'), answers: [] }, depositChecked: true }, tr);
  assert.deepEqual(ran.notChecked.items.map(i => i.id), ['N1', 'N5']);
  assert.equal(ran.lines.at(-1).n, 12);
  /* a not-checked item never counts as passed: the headline counts lines only */
  assert.ok(/^All 7 checks passed\. 4 things were not checked/.test((await D.checkLines(fx.good, full, tr)).headline.text));
  assert.deepEqual((await D.checkLines('junk', {}, tr)).notChecked.items.map(i => i.id), ['N5']);
});

/* ---------- V8: made-up authorities with responder addresses, and OCSP answers made here ---------- */
const enc = new TextEncoder();
const pad = n => String(n).padStart(2, '0');
const gen = ms => { const d = new Date(ms); return F.tlv(0x18, enc.encode(d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z')); };
const aia = url => F.rawExt('1.3.6.1.5.5.7.1.1', false, F.seq(F.seq(F.oid('1.3.6.1.5.5.7.48.1'), F.tlv(0x86, enc.encode(url)))));
const sha1 = async b => new Uint8Array(await crypto.subtle.digest('SHA-1', b));
const { parseCert, readNode, kids, val } = S.internals;
const keyBits = spki => val(spki, kids(spki, readNode(spki, 0, spki.length, 0))[1]).subarray(1);
const REASON_CODE = { unspecified: 0, keyCompromise: 1, cACompromise: 2, affiliationChanged: 3, superseded: 4, cessationOfOperation: 5, certificateHold: 6, privilegeWithdrawn: 9, aACompromise: 10 };
async function certId(certDer, issuerDer) {
  const c = parseCert(certDer.slice()), i = parseCert(issuerDer.slice());
  return F.seq(F.seq(F.oid('1.3.14.3.2.26'), F.tlv(0x05)), F.tlv(0x04, await sha1(c.issuer)), F.tlv(0x04, await sha1(keyBits(i.spki))), c.serial);
}
/* an OCSP response signed by the issuer itself: o { state: good | revoked, revokedAt, reason, thisUpdate, nextUpdate, producedAt } (ms) */
async function ocsp(certDer, issuerDer, issuerKeys, o) {
  const st = o.state === 'good' ? F.tlv(0x80) : F.tlv(0xa1, gen(o.revokedAt), ...(o.reason === undefined ? [] : [F.tlv(0xa0, F.tlv(0x0a, Uint8Array.of(REASON_CODE[o.reason])))]));
  const single = F.seq(await certId(certDer, issuerDer), st, gen(o.thisUpdate), F.tlv(0xa0, gen(o.nextUpdate)));
  const tbs = F.seq(F.tlv(0xa1, parseCert(issuerDer.slice()).subject), gen(o.producedAt), F.seq(single));
  const basic = F.seq(tbs, F.seq(F.oid('1.2.840.10045.4.3.2')), F.tlv(0x03, Uint8Array.of(0), await F.sign(issuerKeys.privateKey, tbs)));
  return F.seq(F.tlv(0x0a, Uint8Array.of(0)), F.tlv(0xa0, F.seq(F.oid('1.3.6.1.5.5.7.48.1.1'), F.tlv(0x04, basic))));
}
const STAMP = Date.parse('2026-11-18T12:00:00Z'), NOW = Date.parse('2026-11-25T00:00:00Z'), HOUR = 3600e3, DAYMS = 24 * HOUR;
async function onlineAuthority(o = {}) {
  const a = await F.authority({
    signer: { subject: o.signerName || 'Online test signer (made up)', exts: [F.bc(false), F.ku(F.KU_SIGN), F.eku([F.TIMESTAMPING]), aia('http://ocsp.signer.example/')], ...(o.signer || {}) },
    inter: { exts: [F.bc(true, 0), F.ku(F.KU_CERT_SIGN | F.KU_CRL_SIGN), aia('http://ocsp.inter.example/')] },
  });
  const fp = await S.fingerprint(RECORD);
  const reply = await F.token({ hash: S.fromHex(fp.sha512), signerCert: a.signer, signerKeys: a.signerKeys, certs: [a.signer.der, a.inter.der], time: new Date(STAMP) });
  const file = await R.sealFile(RECORD, { reply, nonce: null, roots: [a.root.der] });
  const good = { state: 'good', thisUpdate: NOW - HOUR, nextUpdate: NOW + 7 * DAYMS, producedAt: NOW - HOUR };
  const answer = async (i, s = {}) => ({ index: i, der: i === 0 ? await ocsp(a.signer.der, a.inter.der, a.interKeys, { ...good, ...s }) : await ocsp(a.inter.der, a.root.der, a.rootKeys, { ...good, ...s }) });
  return { a, file, opts: { roots: [a.root.der] }, answer };
}

test('V8: the online check: the question first, only OCSP requests sent, and each answer gives its line', async () => {
  const A = await onlineAuthority();
  const plan = await D.onlineRevocationPlan(A.file, A.opts, tr);
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.hosts, ['ocsp.signer.example', 'ocsp.inter.example']);
  assert.equal(plan.prompt, "Tally will ask ocsp.signer.example, ocsp.inter.example whether the timestamp's certificates are revoked. It sends each certificate's serial number and its issuer's fingerprint, nothing about your record. Continue?");
  /* each request body is exactly one OCSP request: one CertID (SHA-1 of the issuer's name and key, the serial), no nonce, nothing about the record */
  assert.deepEqual(plan.requests.map(r => [r.index, r.kind, r.method, r.contentType, r.url]),
    [[0, 'ocsp', 'POST', 'application/ocsp-request', 'http://ocsp.signer.example/'], [1, 'ocsp', 'POST', 'application/ocsp-request', 'http://ocsp.inter.example/']]);
  assert.deepEqual(plan.requests[0].body, F.seq(F.seq(F.seq(F.seq(await certId(A.a.signer.der, A.a.inter.der))))));
  assert.deepEqual(plan.requests[1].body, F.seq(F.seq(F.seq(F.seq(await certId(A.a.inter.der, A.a.root.der))))));
  const recordHex = (await S.fingerprint(RECORD)).sha512;
  for (const r of plan.requests) assert.ok(!S.toHex(r.body).includes(recordHex.slice(0, 16)));
  /* no plan without a chain to a known root: nothing may be sent */
  assert.deepEqual(await D.onlineRevocationPlan(A.file, {}, tr), { ok: false, reason: 'chain-not-checked', hosts: [], prompt: null, requests: [] });

  const run = async answers => lineOf(await D.checkLines(A.file, { ...A.opts, online: { nowMs: NOW, answers } }, tr), 12);
  const both = async (s0 = {}, s1 = {}) => [await A.answer(0, s0), await A.answer(1, s1)];
  const NAME = 'Online test signer (made up)';
  const cases = [
    ['good', await both(), 'passed', 'Checked online on 2026-11-25: none of the timestamp\'s certificates is revoked.'],
    ['revoked before, superseded', await both({ state: 'revoked', revokedAt: STAMP - DAYMS, reason: 'superseded' }), 'failed',
      `Checked online on 2026-11-25: ${NAME} was revoked on 2026-11-17 (replaced by a newer certificate), so this timestamp cannot be relied on.`],
    ['revoked after, superseded', await both({ state: 'revoked', revokedAt: STAMP + DAYMS, reason: 'superseded' }), 'passed',
      `${NAME} was withdrawn on 2026-11-19 (replaced by a newer certificate), after this timestamp; the timestamp still stands.`],
    ['revoked after, key compromise', await both({ state: 'revoked', revokedAt: STAMP + DAYMS, reason: 'keyCompromise' }), 'failed',
      `Checked online on 2026-11-25: ${NAME} was revoked on 2026-11-19 (its key was compromised), so this timestamp cannot be relied on.`],
    ['revoked after, CA compromise', await both({ state: 'revoked', revokedAt: STAMP + DAYMS, reason: 'cACompromise' }), 'failed',
      `Checked online on 2026-11-25: ${NAME} was revoked on 2026-11-19 (its issuer&#39;s key was compromised), so this timestamp cannot be relied on.`],
    ['revoked after, no reason', await both({ state: 'revoked', revokedAt: STAMP + DAYMS }), 'failed',
      `Checked online on 2026-11-25: ${NAME} was revoked on 2026-11-19 (no reason given), so this timestamp cannot be relied on.`],
    ['on hold', await both({ state: 'revoked', revokedAt: STAMP + DAYMS, reason: 'certificateHold' }), 'notChecked', `${NAME} is on hold at its issuer: not checked. Try again later.`],
    ['stale: produced two days ago', await both({ producedAt: NOW - 2 * DAYMS }), 'notChecked', 'Could not get a current answer from ocsp.signer.example: not checked.'],
    ['stale: past its next update', await both({ thisUpdate: NOW - 9 * DAYMS, nextUpdate: NOW - DAYMS }), 'notChecked', 'Could not get a current answer from ocsp.signer.example: not checked.'],
    ['unreachable', [{ index: 0, error: 'unreachable' }, await A.answer(1)], 'notChecked', 'Could not get a current answer from ocsp.signer.example: not checked.'],
    ['an answer about another certificate', [{ index: 0, der: (await A.answer(1)).der }, await A.answer(1)], 'notChecked', 'Could not get a current answer from ocsp.signer.example: not checked.'],
    ['the intermediate revoked, the signer good', await both({}, { state: 'revoked', revokedAt: STAMP - DAYMS, reason: 'keyCompromise' }), 'failed',
      'Checked online on 2026-11-25: Test intermediate (made up) was revoked on 2026-11-17 (its key was compromised), so this timestamp cannot be relied on.'],
    ['one withdrawn after, the other key compromise: the failure wins', await both({ state: 'revoked', revokedAt: STAMP + DAYMS, reason: 'superseded' }, { state: 'revoked', revokedAt: STAMP + DAYMS, reason: 'keyCompromise' }), 'failed',
      'Checked online on 2026-11-25: Test intermediate (made up) was revoked on 2026-11-19 (its key was compromised), so this timestamp cannot be relied on.'],
  ];
  for (const [name, answers, status, text] of cases) { const l = await run(answers); assert.equal(l.status, status, name + ': ' + l.text); assert.equal(l.text, text, name); }
  /* review B, finding 1: a withdrawn-after answer passes only while current */
  const stale1 = await run(await both({ state: 'revoked', revokedAt: STAMP + DAYMS, reason: 'superseded', producedAt: NOW - 5 * DAYMS, thisUpdate: NOW - 5 * DAYMS, nextUpdate: NOW - DAYMS }));
  assert.equal(stale1.status, 'notChecked'); assert.equal(stale1.text, 'Could not get a current answer from ocsp.signer.example: not checked.');
  const future = await run(await both({ state: 'revoked', revokedAt: STAMP + DAYMS, reason: 'superseded', thisUpdate: NOW + DAYMS }));
  assert.equal(future.status, 'notChecked');
  /* an expired certificate, with no archive cutoff in the answer: not checked */
  const E = await onlineAuthority({ signer: { notAfter: new Date(Date.parse('2026-11-20T00:00:00Z')) } });
  const le = lineOf(await D.checkLines(E.file, { ...E.opts, online: { nowMs: NOW, answers: [await E.answer(0), await E.answer(1)] } }, tr), 12);
  assert.equal(le.status, 'notChecked'); assert.equal(le.text, `${NAME} has expired, so its issuer may no longer report on it: not checked.`);
  /* review B, finding 2: an answer made before the expiry, still current, never passes an expired certificate */
  const before = { thisUpdate: Date.parse('2026-11-19T00:00:00Z'), producedAt: NOW - HOUR, nextUpdate: NOW + DAYMS };
  for (const s0 of [before, { ...before, state: 'revoked', revokedAt: STAMP + HOUR, reason: 'superseded' }]) {
    const l = lineOf(await D.checkLines(E.file, { ...E.opts, online: { nowMs: NOW, answers: [await E.answer(0, s0), await E.answer(1)] } }, tr), 12);
    assert.equal(l.status, 'notChecked', l.text); assert.match(l.text, /has expired/);
  }
  /* line 12 depends on line 8, and the online time must be given */
  const noRoot = lineOf(await D.checkLines(A.file, { online: { nowMs: NOW, answers: await both() } }, tr), 12);
  assert.equal(noRoot.text, 'Not checked, because check 8 was not checked.');
  await assert.rejects(D.checkLines(A.file, { ...A.opts, online: { answers: [] } }, tr), e => e.code === 'bad-input');
  /* a good online line counts in the headline */
  assert.equal((await D.checkLines(A.file, { ...A.opts, online: { nowMs: NOW, answers: await both() } }, tr)).headline.text,
    '6 of 8 checks passed; 2 could not be checked.');   /* 9 (no list) and 10 (no stored data) not checked */
});

test('rule 6: every value from a file reaches the words escaped, never as markup', async () => {
  const A = await onlineAuthority({ signerName: '<img src=x onerror=alert(1)>' });
  const r = await D.checkLines(A.file, { ...A.opts, online: { nowMs: NOW, answers: [await A.answer(0, { state: 'revoked', revokedAt: STAMP + DAYMS, reason: 'keyCompromise' }), await A.answer(1)] } }, tr);
  assert.ok(!/<img/.test(r.text), r.text);
  assert.ok(r.text.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.equal(lineOf(r, 12).status, 'failed');
  const l = await H.listA('<b>Ann</b> & "Co"');
  const v3 = await D.checkLines(await H.sealV3(l, H.A), {}, tr);
  assert.ok(v3.notChecked.items[0].text.includes('&lt;b&gt;Ann&lt;/b&gt; &amp; &quot;Co&quot;'), v3.notChecked.items[0].text);
  assert.ok(!/<b>/.test(v3.text));
  /* a hostile translation value or object never throws, and nothing reads MISSING */
  for (const f of [A.file, '{', null, 42, { get format() { throw new Error('x'); } }]) assert.ok(!(await D.checkLines(f, A.opts, tr)).text.includes('MISSING'));
});
