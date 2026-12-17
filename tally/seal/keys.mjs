/* Tally seal, identity build task 2 (NOTES.md, "Seal identity specification", S2 to S6 and S8): the signer's key list,
   its events, join requests and revocation notes, written and checked here; Rust only signs (tally/src-tauri).
   Ed25519 checks use @noble/ed25519 3.2.0 (vendor/, MIT), strict RFC 8032: { zip215: false } refuses non-canonical
   S, non-canonical point encodings and small-order keys. No network call, no file read, no clock read, no screen.
   Every failure is a code with words in words.json. README.md, "Personal keys". MIT licence, Copyright (c) 2026 Daniel Brady. */
import * as ed from './vendor/noble-ed25519-3.2.0.mjs';
import { SealError, canonicalBytes, digest, toHex } from './seal.mjs';
import { toBase64, fromBase64 } from './record.mjs';

const fail = (code, message) => { throw new SealError(code, message); };
const has = (o, k) => Object.hasOwn(o, k);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const keysAre = (o, keys) => { const k = Object.keys(o); return k.length === keys.length && keys.every(x => has(o, x)); };
const plain = v => JSON.parse(new TextDecoder().decode(canonicalBytes(v)));

export const ALG = 'Ed25519';
export const DOMAINS = Object.freeze({ seal: 'oscail-tally-seal-v1', keylist: 'oscail-tally-keylist-v1', join: 'oscail-tally-join-v1', revoke: 'oscail-tally-revoke-v1',
  entry: 'oscail-tally-audit-entry-v2' });   /* entry: a trail entry (S6 addition), signed and checked by tally/audit */
export const KEYLIST_FORMAT = 'tally-keys', KEYLIST_VERSION = 1, NOTE_FORMAT = 'tally-key-revocation', NOTE_VERSION = 1;
export const GRACE_DAYS = 90, MAX_EVENTS = 256, MAX_NAME = 200, MAX_LABEL = 100;
export const REASONS = ['lost', 'replaced', 'unspecified'];
export const ADD_FIELDS = ['alg', 'domain', 'type', 'key', 'keyId', 'date', 'label', 'expires', 'proof', 'prev', 'by', 'sig', 'stamp'];
export const REVOKE_FIELDS = ['alg', 'domain', 'type', 'key', 'keyId', 'date', 'reason', 'note', 'prev', 'by', 'sig', 'stamp'];
export const JOIN_FIELDS = ['alg', 'domain', 'key', 'keyId', 'label', 'date', 'owner', 'sig'];
export const NOTE_FIELDS = ['alg', 'domain', 'format', 'version', 'key', 'keyId', 'made', 'reason', 'sig'];
const HEADER_FIELDS = ['format', 'version', 'listId', 'owner'];
/* the codes this module gives (checks 1 to 3 per prefix, S8); words.test.mjs needs words for each */
export const KEY_CODES = ['keys-broken', 'event-stamp-bad', 'name-not-nfc',
  ...['event-', 'join-', 'note-'].flatMap(p => ['sig-alg-unknown', 'sig-domain-wrong', 'sig-key-bad'].map(c => p + c)),
  'event-name-not-nfc', 'join-name-not-nfc', 'note-sig-invalid'];

/* ---------- days (UTC, 'YYYY-MM-DD') ---------- */
const DAY_RE = /^\d{4}-\d\d-\d\d$/;
export const isDay = s => typeof s === 'string' && DAY_RE.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
/* the same month and day two years on; 29 February becomes 28 February (common rules) */
export function plusTwoYears(day) {
  if (!isDay(day)) fail('bad-date', 'A date is YYYY-MM-DD.');
  const y = String(Number(day.slice(0, 4)) + 2).padStart(4, '0'), md = day.slice(5);
  const out = y + '-' + md;
  return isDay(out) ? out : y + '-02-28';
}
export function addDays(day, n) {
  if (!isDay(day)) fail('bad-date', 'A date is YYYY-MM-DD.');
  return new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
}

/* ---------- names, keys, key IDs ---------- */
/* a name (owner, signer, label): text in NFC, at most `max` UTF-16 units (200 for owner and signer, 100 for a label, as Rust counts), empty only where allowed, and none of the
   characters in test/fixtures/hidden-name-chars.txt: controls (C0, DEL, C1), every Unicode format character (Cf: zero
   width, joiners, direction marks and overrides, soft hyphen, tags), line and paragraph separators (Zl, Zp) and
   filler characters that show as nothing (variation selectors, Hangul fillers, braille blank): a visually spoofed name
   (review of seal build 2, finding 3; security round 2, finding 4). The Rust key store (seal_key.rs, hidden_char)
   refuses the same list; both tests scan every code point against the fixture. */
const HIDDEN = /[\u{0}-\u{1f}\u{7f}-\u{9f}\u{ad}\u{34f}\u{600}-\u{605}\u{61c}\u{6dd}\u{70f}\u{890}-\u{891}\u{8e2}\u{115f}-\u{1160}\u{17b4}-\u{17b5}\u{180b}-\u{180f}\u{200b}-\u{200f}\u{2028}-\u{202e}\u{2060}-\u{206f}\u{2800}\u{3164}\u{fe00}-\u{fe0f}\u{feff}\u{ffa0}\u{fff9}-\u{fffb}\u{110bd}\u{110cd}\u{13430}-\u{1343f}\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]/u;
export const isName = (s, empty = false, max = MAX_NAME) => typeof s === 'string' && (empty || s.length > 0) && s.length <= max && !HIDDEN.test(s);
export const isNfc = s => typeof s === 'string' && s.normalize('NFC') === s;
export async function keyIdOf(keyBytes) {
  return 'ed25519:' + toHex(await digest('SHA-256', keyBytes)).slice(0, 32);
}
const KEY_ID_RE = /^ed25519:[0-9a-f]{32}$/;
/* the 32 bytes of a key in base64, a valid point in its one encoding, not of small order; null if not */
export function keyBytes(b64) {
  try {
    const k = fromBase64(b64);
    if (k.length !== 32) return null;
    const p = ed.Point.fromBytes(k, false);
    return p.isSmallOrder() ? null : k;
  } catch { return null; }
}
const sigBytes = b64 => { try { const s = fromBase64(b64); return s.length === 64 ? s : null; } catch { return null; } };

/* ---------- what is signed (S6): label bytes, one 0x00 byte, canonical payload bytes ---------- */
export function signedBytes(kind, payload) {
  if (!has(DOMAINS, kind)) fail('bad-kind', 'Unknown signing kind.');
  const label = new TextEncoder().encode(DOMAINS[kind]), body = canonicalBytes(payload), out = new Uint8Array(label.length + 1 + body.length);
  out.set(label); out.set(body, label.length + 1);
  return out;
}
export async function verifySig(kind, payload, sig, key) {
  try { return await ed.verifyAsync(sig, signedBytes(kind, payload), key, { zip215: false }); } catch { return false; }
}
const without = (o, ...names) => { const c = { ...o }; for (const n of names) delete c[n]; return c; };
export const eventCore = ev => without(ev, 'sig', 'stamp');
export const headerOf = list => ({ format: list.format, version: list.version, listId: list.listId, owner: list.owner });
const sha256hex = async v => toHex(await digest('SHA-256', canonicalBytes(v)));
/* the bytes an event's stamp dates: the event without its stamp (core plus sig); the token's imprint is their SHA-512 */
export const eventStampBytes = ev => canonicalBytes(without(ev, 'stamp'));
export async function eventStampHash(ev) { return toHex(await digest('SHA-512', eventStampBytes(ev))); }
/* the key list with every stamp set to null: what a seal signs (S6), as SHA-256 hex */
export const stripStamps = list => ({ ...list, events: list.events.map(e => ({ ...e, stamp: null })) });
export async function keysHash(list) { return sha256hex(stripStamps(list)); }

/* ---------- checks 1 to 3 for one signed object, and check 4 ---------- */
/* returns a code (prefixed) or null. names: the fields of this object that are names. */
async function firstChecks(kind, o, prefix, names) {
  if (o.alg !== ALG) return prefix + 'sig-alg-unknown';
  if (o.domain !== DOMAINS[kind]) return prefix + 'sig-domain-wrong';
  const k = keyBytes(o.key);
  if (!k || typeof o.keyId !== 'string' || o.keyId !== await keyIdOf(k)) return prefix + 'sig-key-bad';
  for (const n of names) if (!isNfc(o[n])) return prefix + 'name-not-nfc';
  return null;
}
/* a join request (S2): fields, checks 1 to 3 ('join-' codes), then its own signature; null when sound */
export async function checkJoin(req) {
  if (!isObj(req) || !keysAre(req, JOIN_FIELDS)) return 'keys-broken';
  const c = await firstChecks('join', req, 'join-', ['label', 'owner']);
  if (c) return c;
  if (!isName(req.label, true, MAX_LABEL) || !isName(req.owner) || !isDay(req.date)) return 'keys-broken';
  const s = typeof req.sig === 'string' && sigBytes(req.sig);
  return s && await verifySig('join', without(req, 'sig'), s, keyBytes(req.key)) ? null : 'keys-broken';
}
/* a revocation note (S4): fields, checks 1 to 3 ('note-' codes), then its signature by the key itself ('note-sig-invalid') */
export async function checkNote(note) {
  if (!isObj(note) || !keysAre(note, NOTE_FIELDS)) return 'note-sig-invalid';
  const c = await firstChecks('revoke', note, 'note-', []);
  if (c) return c;
  if (note.format !== NOTE_FORMAT || note.version !== NOTE_VERSION || note.reason !== 'unspecified' || !isDay(note.made)) return 'note-sig-invalid';
  const s = typeof note.sig === 'string' && sigBytes(note.sig);
  return s && await verifySig('revoke', without(note, 'sig'), s, keyBytes(note.key)) ? null : 'note-sig-invalid';
}

/* ---------- check 7 (and 8): the key list ---------- */
/* checkKeyList(list, { checkStamp }): checkStamp(tokenB64, sha512hex) -> { ok, time, timeMs, dated } checks one event
   stamp (record.mjs passes one that checks it as a seal stamp; dated: its signer chains to a root the caller gave, so
   its time may be relied on). An undated stamp is checked but its time is not used. Never throws on a bad list.
   Event dates never go backwards (a key-revoking-itself event's date is ignored, S4), and a dated stamp on a signed
   event must fall within the signing key's grace too (review of 19 November 2026, finding 2).
   Returns { ok: true, keys: Map(keyId -> { key, created, expires, label, added, revoked: null | { date, time, timeMs } }),
   unstamped (some event has no stamp) } or { ok: false, code }. */
export async function checkKeyList(list, opts = {}) {
  try { return await keyListInner(list, opts); }
  catch (e) { if (e instanceof SealError && e.code === 'no-webcrypto') throw e; return { ok: false, code: 'keys-broken' }; }
}
async function keyListInner(list, opts) {
  const broken = { ok: false, code: 'keys-broken' };
  if (!isObj(list) || !keysAre(list, [...HEADER_FIELDS, 'events'])) return broken;
  if (list.format !== KEYLIST_FORMAT || list.version !== KEYLIST_VERSION || typeof list.listId !== 'string' || !KEY_ID_RE.test(list.listId)) return broken;
  if (typeof list.owner !== 'string') return broken;
  if (!isNfc(list.owner)) return { ok: false, code: 'name-not-nfc' };
  if (!isName(list.owner) || !Array.isArray(list.events) || list.events.length === 0 || list.events.length > MAX_EVENTS) return broken;
  const keys = new Map();
  let prev = await sha256hex(headerOf(list)), unstamped = false, lastDate = '0000-00-00';
  for (let i = 0; i < list.events.length; i++) {
    const ev = list.events[i];
    if (!isObj(ev) || !['add', 'revoke'].includes(ev.type) || !keysAre(ev, ev.type === 'add' ? ADD_FIELDS : REVOKE_FIELDS)) return broken;
    const c = await firstChecks('keylist', ev, 'event-', ev.type === 'add' ? ['label'] : []);
    if (c) return { ok: false, code: c };
    if (!isDay(ev.date) || ev.prev !== prev || typeof ev.by !== 'string' || !KEY_ID_RE.test(ev.by)) return broken;
    const selfRevoke = ev.type === 'revoke' && ev.by === ev.keyId;
    if (!selfRevoke) { if (ev.date < lastDate) return broken; lastDate = ev.date; }
    const core = eventCore(ev), key = keyBytes(ev.key);
    let byEntry = null;
    prev = await sha256hex(core);
    /* the signing key: listed earlier, not revoked earlier in the chain, usable on the event's date (within its two
       years plus the 90-day grace: every event is an add or a revoke) */
    const usable = e => e && !e.revoked && ev.date >= e.created && ev.date <= addDays(e.expires, GRACE_DAYS);
    const sigOk = async signer => { const s = typeof ev.sig === 'string' && sigBytes(ev.sig); return !!s && await verifySig('keylist', core, s, signer); };
    if (ev.type === 'add') {
      if (!isName(ev.label, true, MAX_LABEL) || keys.has(ev.keyId) || ![...keys.values()].every(e => e.keyB64 !== ev.key)) return broken;
      let created;
      if (i === 0) {
        if (ev.proof !== null || ev.by !== ev.keyId || ev.keyId !== list.listId) return broken;
        created = ev.date;
        if (ev.expires !== plusTwoYears(created) || !await sigOk(key)) return broken;
      } else {
        const p = ev.proof;
        if (!isObj(p)) return broken;
        const jc = await checkJoin(p);
        if (jc) return { ok: false, code: jc };
        if (p.key !== ev.key || p.keyId !== ev.keyId || p.label !== ev.label || p.owner !== list.owner || p.date > ev.date) return broken;
        created = p.date;
        const by = keys.get(ev.by);
        if (ev.expires !== plusTwoYears(created) || !usable(by) || !await sigOk(by.key)) return broken;
        byEntry = by;
      }
      keys.set(ev.keyId, { key, keyB64: ev.key, created, expires: ev.expires, label: ev.label, added: ev.date, index: i, revoked: null });
    } else {
      const target = keys.get(ev.keyId);
      if (!target || target.keyB64 !== ev.key || target.revoked || !REASONS.includes(ev.reason)) return broken;
      if (ev.note !== null) {
        if (!isObj(ev.note)) return broken;
        const nc = await checkNote(ev.note);
        if (nc) return { ok: false, code: nc };
        if (ev.note.key !== ev.key || ev.note.keyId !== ev.keyId) return broken;
      }
      if (ev.by === ev.keyId) {
        /* a key revoking itself, only through its note: no signature of its own, so its date is ignored and it takes
           effect at its stamp time (S4); exempt from the usable-key test */
        if (ev.sig !== null || ev.note === null) return broken;
      } else {
        const by = keys.get(ev.by);
        if (!usable(by) || !await sigOk(by.key)) return broken;
        byEntry = by;
      }
      target.revoked = { date: ev.by === ev.keyId ? null : ev.date, time: null, timeMs: null, index: i };
    }
    /* check 8: the stamp, where present, dates core plus sig */
    if (ev.stamp === null) { unstamped = true; continue; }
    if (typeof ev.stamp !== 'string' || typeof opts.checkStamp !== 'function') return { ok: false, code: 'event-stamp-bad' };
    const st = await opts.checkStamp(ev.stamp, await eventStampHash(ev));
    if (!st || !st.ok || typeof st.time !== 'string' || st.time.slice(0, 10) < (selfRevoke ? '0000-00-00' : ev.date)) return { ok: false, code: 'event-stamp-bad' };
    if (st.dated !== true) { unstamped = true; continue; }   /* sound, but its signer was not checked: the time is not relied on */
    if (byEntry && st.time.slice(0, 10) > addDays(byEntry.expires, GRACE_DAYS)) return broken;
    if (ev.type === 'revoke') { const t = keys.get(ev.keyId).revoked; t.time = st.time; t.timeMs = st.timeMs; }
  }
  return { ok: true, keys, unstamped };
}

/* S2: a newer list continues an older one when it has the same header and the older list's events, compared by core
   and sig (stamps ignored), as its first events. Both lists are assumed to have passed checkKeyList. */
export function continues(older, newer) {
  try {
    const t = v => new TextDecoder().decode(canonicalBytes(v));
    if (t(headerOf(older)) !== t(headerOf(newer)) || newer.events.length < older.events.length) return false;
    return older.events.every((e, i) => t(without(e, 'stamp')) === t(without(newer.events[i], 'stamp')));
  } catch { return false; }
}

/* ---------- the writer side: payloads made here, signed by Rust through the page ---------- */
/* sign(kind, payloadBytes) -> 64 signature bytes: the page's call to Rust's seal_sign (S6), which prefixes the label.
   Each builder checks the signature it gets back before returning, so a wrong key or a damaged reply never reaches a file. */
async function signed(kind, payload, key, sign) {
  const s = await sign(kind, canonicalBytes(payload));
  if (!(s instanceof Uint8Array) || s.length !== 64 || !await verifySig(kind, payload, s, key)) fail('bad-signature', 'The signature returned does not verify with this key.');
  return toBase64(s);
}
/* a name as Rust's clean_name takes it: trimmed of Unicode White_Space (Rust's str::trim, not JS trim, which also strips
   U+FEFF and keeps U+0085), then NFC, then checked, so the length is counted after NFC as the verifier counts it */
const SPACE = /^[\t-\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]$/;   /* every member is in the BMP, so one UTF-16 unit is one character here */
/* linear, unlike a /\s+$/-style regex, which is quadratic on a long inner run of spaces */
const rustTrim = s => { let a = 0, b = s.length; while (a < b && SPACE.test(s[a])) a++; while (b > a && SPACE.test(s[b - 1])) b--; return s.slice(a, b); };
const nameIn = (s, empty) => {
  const max = empty ? MAX_LABEL : MAX_NAME; /* only a label may be empty */
  const n = typeof s === 'string' ? rustTrim(s).normalize('NFC') : s;
  if (!isName(n, empty, max)) fail('bad-name', 'A name is text of at most ' + max + ' characters.');
  return n;
};
async function keyIn(b64) { const k = keyBytes(b64); if (!k) fail('bad-key', 'Not an Ed25519 public key.'); return { key: k, keyId: await keyIdOf(k) }; }

/* a join request for this computer's key (S2): { key (base64), label, date, owner } */
export async function joinRequest(o, sign) {
  const { key, keyId } = await keyIn(o.key);
  if (!isDay(o.date)) fail('bad-date', 'A date is YYYY-MM-DD.');
  const body = { alg: ALG, domain: DOMAINS.join, key: o.key, keyId, label: nameIn(o.label, true), date: o.date, owner: nameIn(o.owner) };
  return { ...body, sig: await signed('join', body, key, sign) };
}
/* the revocation note for a new key, signed by that key (S4): { key, made } */
export async function revocationNote(o, sign) {
  const { key, keyId } = await keyIn(o.key);
  if (!isDay(o.made)) fail('bad-date', 'A date is YYYY-MM-DD.');
  const body = { alg: ALG, domain: DOMAINS.revoke, format: NOTE_FORMAT, version: NOTE_VERSION, key: o.key, keyId, made: o.made, reason: 'unspecified' };
  return { ...body, sig: await signed('revoke', body, key, sign) };
}
/* a new key list with its first add event (S2): { owner, key, label, date } */
export async function newKeyList(o, sign) {
  const { key, keyId } = await keyIn(o.key);
  if (!isDay(o.date)) fail('bad-date', 'A date is YYYY-MM-DD.');
  const list = { format: KEYLIST_FORMAT, version: KEYLIST_VERSION, listId: keyId, owner: nameIn(o.owner), events: [] };
  const core = { alg: ALG, domain: DOMAINS.keylist, type: 'add', key: o.key, keyId, date: o.date, label: nameIn(o.label, true),
    expires: plusTwoYears(o.date), proof: null, prev: await sha256hex(headerOf(list)), by: keyId };
  list.events.push({ ...core, sig: await signed('keylist', core, key, sign), stamp: null });
  return list;
}
async function lastPrev(list) { return sha256hex(eventCore(list.events[list.events.length - 1])); }
async function signerOf(list, byKey) {
  const s = await checkKeyList(list, { checkStamp: async () => ({ ok: true, time: '9999-12-31T00:00:00Z', timeMs: 0 }) });   /* stamps are the verifier's job */
  if (!s.ok) fail(s.code, 'The key list does not verify.');
  const { key, keyId } = await keyIn(byKey);
  const e = s.keys.get(keyId);
  if (!e || e.revoked) fail('key-not-listed', 'This computer\'s key is not a current key of this list.');
  return { key, keyId, state: s };
}
/* adds a joining key (S2, S3): { request (a join request), date, by (this computer's public key, base64) } */
export async function addKey(list0, o, sign) {
  const list = plain(list0), { key, keyId, state } = await signerOf(list, o.by);
  const req = plain(o.request), jc = await checkJoin(req);
  if (jc) fail(jc, 'The join request does not verify.');
  if (req.owner !== list.owner) fail('owner-differs', 'The join request names another person.');
  if (!isDay(o.date) || o.date < req.date) fail('bad-date', 'The date is before the request.');
  if (o.date > addDays(state.keys.get(keyId).expires, GRACE_DAYS)) fail('key-expired', 'This computer\'s key is past its grace.');
  const core = { alg: ALG, domain: DOMAINS.keylist, type: 'add', key: req.key, keyId: req.keyId, date: o.date, label: req.label,
    expires: plusTwoYears(req.date), proof: req, prev: await lastPrev(list), by: keyId };
  list.events.push({ ...core, sig: await signed('keylist', core, key, sign), stamp: null });
  return list;
}
/* revokes a listed key (S4): { keyId, reason, note (or null), date, by (public key; or null to revoke through the note
   alone, with no listed key left: then sign is not called and the event takes effect only at its stamp time) } */
export async function revokeKey(list0, o, sign) {
  const list = plain(list0), note = o.note === undefined ? null : plain(o.note);
  if (note !== null) { const nc = await checkNote(note); if (nc) fail(nc, 'The note does not verify.'); if (note.keyId !== o.keyId) fail('note-key-not-listed', 'This note is for a key that is not in your key list.'); }
  const s = await checkKeyList(list, { checkStamp: async () => ({ ok: true, time: '9999-12-31T00:00:00Z', timeMs: 0 }) });
  if (!s.ok) fail(s.code, 'The key list does not verify.');
  const target = s.keys.get(o.keyId);
  if (!target) fail('note-key-not-listed', 'This note is for a key that is not in your key list.');
  if (target.revoked) fail('already-revoked', 'This key is already withdrawn.');
  if (!REASONS.includes(o.reason) || !isDay(o.date)) fail('bad-input', 'reason is lost, replaced or unspecified; date is YYYY-MM-DD.');
  const base = { alg: ALG, domain: DOMAINS.keylist, type: 'revoke', key: target.keyB64, keyId: o.keyId, date: o.date, reason: o.reason, note, prev: await lastPrev(list) };
  if (o.by === null) {
    if (note === null) fail('bad-input', 'Revoking with no listed key needs the note.');
    list.events.push({ ...base, by: o.keyId, sig: null, stamp: null });
    return list;
  }
  const { key, keyId } = await signerOf(list, o.by);
  const core = { ...base, by: keyId };
  list.events.push({ ...core, sig: await signed('keylist', core, key, sign), stamp: null });
  return list;
}
/* the list with event i's stamp set (a token for eventStampHash(event), checked by the verifier) */
export function withStamp(list0, i, tokenB64) {
  const list = plain(list0);
  if (!Number.isInteger(i) || !list.events[i]) fail('bad-input', 'No such event.');
  list.events[i].stamp = tokenB64;
  return list;
}
