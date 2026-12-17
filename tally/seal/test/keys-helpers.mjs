/* Test-only helpers for personal keys (identity task 2): fixed throwaway Ed25519 seeds, a signer that does what Rust's
   seal_sign does (label, 0x00, payload; refuses a payload whose domain is not the kind's), stamps from a made-up
   authority (forge.mjs), and builders for key lists and version 3 sealed files. No real key is stored here.
   MIT licence, Copyright (c) 2026 Daniel Brady. */
import * as ed from '../vendor/noble-ed25519-3.2.0.mjs';
import * as K from '../keys.mjs';
import * as R from '../record.mjs';
import * as F from './forge.mjs';
import { fromHex } from '../seal.mjs';

export const seed = n => Uint8Array.from({ length: 32 }, (_, i) => (n * 31 + i * 7 + 1) & 255);
export const pub = async s => R.toBase64(await ed.getPublicKeyAsync(s));
/* sign(kind, payloadBytes) as Rust's seal_sign: the label from the kind, and the payload's domain must equal it */
export const signer = s => async (kind, bytes) => {
  const payload = JSON.parse(new TextDecoder().decode(bytes));
  if (payload.domain !== K.DOMAINS[kind]) throw new Error('domain differs from kind');
  return ed.signAsync(K.signedBytes(kind, payload), s);
};
/* a raw signature over any payload under any kind, for forged fixtures */
export const rawSign = async (kind, payload, s) => R.toBase64(await ed.signAsync(K.signedBytes(kind, payload), s));

export const INST = 'ABCDEFGHJKMNPQRSTVWXYZ01';
export const plan = (date = '2026-11-20', serial = 1) => R.planRecord({
  program: { version: '0.4.0' }, questionSet: { id: 'tally-core', version: '2026-11-18' }, installation: INST, date, serial,
  answers: { q_question: 'Does treatment A change wing length?' }, derived: { unit: 'one fly', n: 24 },
});

let AUTH;
export const auth = async () => (AUTH ||= await F.authority());
export async function token(sha512hex, time) {
  const a = await auth();
  return F.token({ hash: fromHex(sha512hex), signerCert: a.signer, signerKeys: a.signerKeys, certs: [a.signer.der, a.inter.der], time: new Date(time) });
}
/* the stored form of a token: the TimeStampToken alone (the reply's second element) */
export const tokenB64 = async (sha512hex, time) => {
  const reply = await token(sha512hex, time);
  /* reply = SEQUENCE { status SEQUENCE {INTEGER 0} (5 bytes), token }: skip the outer header and the status */
  const hdr = reply[1] & 0x80 ? 2 + (reply[1] & 0x7f) : 2;
  return R.toBase64(reply.subarray(hdr + 5));
};
export async function stampEvent(list, i, time) {
  return K.withStamp(list, i, await tokenB64(await K.eventStampHash(list.events[i]), time));
}

/* people: A (first computer), B (second), C (a rotation key), X (a stranger) */
export const A = seed(1), B = seed(2), C = seed(3), X = seed(9);
export async function listA(owner = 'Daniel Brady', date = '2026-11-19') {
  return K.newKeyList({ owner, key: await pub(A), label: 'lab PC', date }, signer(A));
}
export async function listAB(o = {}) {
  const l = await listA(o.owner);
  const req = await K.joinRequest({ key: await pub(B), label: 'laptop', date: o.joinDate || '2026-11-20', owner: l.owner }, signer(B));
  return K.addKey(l, { request: req, date: o.addDate || '2026-11-20', by: await pub(A) }, signer(A));
}
/* a version 3 file for a plan record, signed with key s under list; stamp: an ISO time, or null */
export async function sealV3(list, s, o = {}) {
  const rec = plan(o.date, o.serial);
  const signed = await R.signSeal(rec, { keys: list, key: await pub(s), sign: signer(s) });
  if (!o.stamp) return R.sealFile(rec, null, signed);
  const a = await auth();
  return R.sealFile(rec, { reply: await token(signed.sha512, o.stamp), roots: [a.root.der] }, signed);
}
/* the seal's signature payload, as record.mjs signs it, for re-signing edited files */
export async function sealPayload(f) {
  return { format: 'tally-seal', version: 3, alg: f.signature.alg, domain: f.signature.domain, key: f.signature.key, keyId: f.signature.keyId,
    signer: f.signature.signer, id: f.id, fingerprint: f.fingerprint, keys: await K.keysHash(f.keys) };
}
/* re-sign an edited version 3 file with seed s (no stamp: the statement is recomputed) */
export async function resign(f, s) {
  f.signature.value = await rawSign('seal', await sealPayload(f), s);
  f.statement = R.statementFor(f.record, f.stamp, f.signature);
  return f;
}
/* re-sign event i of a list (core changed) and re-chain every later event's prev; seeds by keyId */
export async function rechain(list, seeds) {
  const ids = new Map();
  for (const s of seeds) ids.set(await K.keyIdOf(R.fromBase64(await pub(s))), s);
  let prev = await sha(K.headerOf(list));
  for (const ev of list.events) {
    ev.prev = prev;
    if (ev.sig !== null) ev.sig = await rawSign('keylist', K.eventCore(ev), ids.get(ev.by));
    prev = await sha(K.eventCore(ev));
  }
  return list;
}
const sha = async v => { const { canonicalBytes, digest, toHex } = await import('../seal.mjs'); return toHex(await digest('SHA-256', canonicalBytes(v))); };
export const clone = o => JSON.parse(JSON.stringify(o));
const WORDS_URL = new URL('../words.json', import.meta.url);
export { WORDS_URL };
