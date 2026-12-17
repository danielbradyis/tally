/* Tally seal: the waiting list for timestamps (Daniel, 28 November 2026: "the stamp must ship"; research
   tally/docs/research/2026-11-28-stamp-v1/REPORT.md, "Recommendation for version 1", point 3).
   A seal never waits for a stamp. A sealed file made offline goes on this list as its ID and the SHA-512 a stamp
   must carry (nothing else: no record, no name), and stays until Tally is online and the person has agreed. Then
   each one is sent in turn through requestStamp (services.mjs), at least 15 seconds apart for any one service. A
   reply that passes every check is handed to `attach` for its record; anything else keeps the item on the list.

   Storage: this file reads and writes no disk. The host gives `store`, { load(): text or null, save(text) }, and
   the list is saved after every change, so it survives a restart wherever the host keeps that text (a JSON file in
   the app's data folder is the intended place). Tally's desktop host has no command today that reads or writes a
   file in its own data folder for the page (its file commands open only files the person chose), so that command
   belongs to the job that joins the seal to the screens; memoryStore() below is the stand-in until then and for
   tests. The stored text is read back as untrusted: wrong shape refuses the load, and a stored reply is checked
   again before it is attached.

   Plain JavaScript, no dependency beyond this folder; no network call of its own (the caller gives `send`).
   MIT licence, Copyright (c) 2026 Daniel Brady. */
import { SealError, readResponse, toHex, fromHex } from './seal.mjs';
import { SERVICES, MIN_GAP_MS, anchorsOf, requestStamp, testNonce } from './services.mjs';
import { sealFile, parseFileText, stampImprint, toBase64, fromBase64 } from './record.mjs';

const fail = (code, message) => { throw new SealError(code, message); };

export const QUEUE_FORMAT = 'tally-stamp-queue';
export const QUEUE_VERSION = 1;
export const MAX_ITEMS = 1000;
export const MAX_QUEUE_TEXT = 8 * 1024 * 1024;   /* characters of the stored list */
const MAX_TOKEN_B64 = Math.ceil((1 << 20) / 3) * 4;
/* waiting: sent on the next run. held: a reply failed a check; shown, and sent again only when the person asks
   (retry). stamped: a good reply is stored here and has still to be attached to its record. */
export const STATES = ['waiting', 'held', 'stamped'];

const ID = /^[\x20-\x7e]{1,64}$/, SHA512 = /^[0-9a-f]{128}$/, CODE = /^[a-z0-9-]{1,64}$/, NONCE = /^(?:[0-9a-f]{2}){1,32}$/, B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const keysAre = (o, keys) => { const k = Object.keys(o); return k.length === keys.length && keys.every(x => Object.hasOwn(o, x)); };
const time = v => Number.isSafeInteger(v) && v >= 0;
const serviceId = v => typeof v === 'string' && SERVICES.some(s => s.id === v);

/* a store that forgets when the program closes (tests, and the page until the host keeps the file) */
export function memoryStore(text = null) { return { load: async () => text, save: async t => { text = t; } }; }

/* ---------- the stored list: read as untrusted ---------- */
function readItem(v) {
  if (!isObj(v) || !keysAre(v, ['id', 'sha512', 'added', 'tries', 'lastTry', 'state', 'error', 'stamp'])) return null;
  if (typeof v.id !== 'string' || !ID.test(v.id) || typeof v.sha512 !== 'string' || !SHA512.test(v.sha512)) return null;
  if (!time(v.added) || !time(v.tries) || !(v.lastTry === null || time(v.lastTry)) || !STATES.includes(v.state)) return null;
  let error = null, stamp = null;
  if (v.error !== null) {
    if (!isObj(v.error) || !keysAre(v.error, ['code', 'service']) || typeof v.error.code !== 'string' || !CODE.test(v.error.code) || !(v.error.service === null || serviceId(v.error.service))) return null;
    error = { code: v.error.code, service: v.error.service };
  }
  if (v.stamp !== null) {
    const s = v.stamp;
    if (!isObj(s) || !keysAre(s, ['service', 'reply', 'nonce']) || !serviceId(s.service) || typeof s.reply !== 'string' || s.reply.length > MAX_TOKEN_B64 || !B64.test(s.reply) || typeof s.nonce !== 'string' || !NONCE.test(s.nonce)) return null;
    stamp = { service: s.service, reply: s.reply, nonce: s.nonce };
  }
  if ((v.state === 'stamped') !== (stamp !== null)) return null;
  return { id: v.id, sha512: v.sha512, added: v.added, tries: v.tries, lastTry: v.lastTry, state: v.state, error, stamp };
}
export function parseQueueText(text) {
  const bad = () => fail('queue-unreadable', 'The stored waiting list cannot be read.');
  if (typeof text !== 'string' || text.length > MAX_QUEUE_TEXT) bad();
  let v;
  try { v = JSON.parse(text); } catch { bad(); }
  if (!isObj(v) || !keysAre(v, ['format', 'version', 'items', 'lastSent']) || v.format !== QUEUE_FORMAT || v.version !== QUEUE_VERSION) bad();
  if (!Array.isArray(v.items) || v.items.length > MAX_ITEMS || !isObj(v.lastSent)) bad();
  const items = v.items.map(readItem), lastSent = {};
  if (items.includes(null) || new Set(items.map(i => i.id)).size !== items.length) bad();
  for (const k of Object.keys(v.lastSent)) { if (!serviceId(k) || !time(v.lastSent[k])) bad(); lastSent[k] = v.lastSent[k]; }
  return { items, lastSent };
}

/* ---------- joining a reply to its sealed file ---------- */
/* What goes on the list for a sealed file that has no stamp yet: its ID and the SHA-512 its stamp must carry. */
export async function itemFor(file) {
  const f = typeof file === 'string' ? parseFileText(file) : file;
  if (!isObj(f) || f.stamp) fail('already-stamped', 'This sealed file already has a timestamp.');
  return { id: f.id, sha512: await stampImprint(f) };
}
/* The sealed file again, now with the stamp: got is what the list hands to `attach`. sealFile checks the reply
   against the file's own fingerprint once more, so a reply for another record is refused here too. The signature
   and key list of a version 3 file are kept as they are (the stamp dates them). */
const V3_BODY = ['format', 'version', 'id', 'record', 'fingerprint', 'signature', 'keys'];
export async function attachStamp(file, got) {
  const f = typeof file === 'string' ? parseFileText(file) : file;
  if (!isObj(f) || !isObj(got)) fail('bad-stamp', 'attachStamp needs a sealed file and the reply for it.');
  if (f.stamp) fail('already-stamped', 'This sealed file already has a timestamp.');
  if (got.id !== f.id) fail('stamp-other-record', 'This timestamp is for another sealed file.');
  const signed = f.version === 3 ? { body: Object.fromEntries(V3_BODY.map(k => [k, f[k]])) } : undefined;
  const out = await sealFile(f.record, { reply: got.reply, nonce: got.nonce, roots: got.roots }, signed);
  if (out.id !== f.id || out.version !== f.version) fail('stamp-other-record', 'The stamped file would not be the same sealed file.');
  return out;
}

/* ---------- the list ---------- */
/* opts: store ({ load, save }; default memoryStore()),
         send (async (service, der): as requestStamp; in the desktop app the Rust command tsa_request),
         agreed (() => true once the person has agreed on the screen that the fingerprint may be sent; required.
                 The desktop host asks again in its own dialog, once per service: net_consent.rs),
         online (() => false while there is no connection; default navigator.onLine where there is one),
         attach (async (got): join the reply to its record, for example attachStamp and writing the file.
                 got: { id, sha512, service, reply, nonce, roots, time }. If it throws, the item and its reply stay),
         log (optional (attempt): every network call, for the screen),
         services (optional: ids, as requestStamp), now, sleep, timer (optional: clock, wait and timeout, for tests),
         nonce with testNonce: true (tests only, as requestStamp).
   Returns { load, add, items, run, retry, remove }. Call load() once before anything else. */
export function createQueue(opts) {
  const o = opts || {};
  for (const k of ['send', 'agreed', 'attach']) if (typeof o[k] !== 'function') fail('bad-queue', 'createQueue needs ' + k + '.');
  testNonce(o);   /* refuses a nonce option that is not test bytes with the test flag */
  const store = o.store || memoryStore(), now = o.now || Date.now;
  const sleep = o.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  const online = o.online || (() => !(globalThis.navigator && globalThis.navigator.onLine === false));
  let items = [], lastSent = {}, loaded = false, running = false, saving = Promise.resolve();

  const need = () => { if (!loaded) fail('queue-not-loaded', 'Load the waiting list first.'); };
  const text = () => JSON.stringify({ format: QUEUE_FORMAT, version: QUEUE_VERSION, items, lastSent });
  /* saves run one after another, each with the list as it is when its turn comes */
  function save() {
    const run = saving.then(() => store.save(text()));
    saving = run.catch(() => {});
    return run.catch(() => fail('queue-not-saved', 'The waiting list could not be saved.'));
  }
  const view = i => ({ id: i.id, sha512: i.sha512, added: i.added, tries: i.tries, lastTry: i.lastTry, state: i.state, error: i.error ? { ...i.error } : null, service: i.stamp ? i.stamp.service : null });

  /* Reads the stored list. Text that is not a waiting list refuses (queue-unreadable) and nothing is overwritten;
     load({ fresh: true }) starts an empty list instead, which replaces the stored one at the next change. */
  async function load(how) {
    const fresh = !!(how && how.fresh);
    let stored = null;
    if (!fresh) { try { stored = await store.load(); } catch { fail('queue-unreadable', 'The stored waiting list cannot be read.'); } }
    const got = stored === null || stored === undefined ? { items: [], lastSent: {} } : parseQueueText(stored);
    items = got.items; lastSent = got.lastSent; loaded = true;
    return items.map(view);
  }

  /* Puts a sealed file on the list: { id, sha512 } (itemFor). The same file twice is one item. */
  async function add(entry) {
    need();
    if (!isObj(entry) || typeof entry.id !== 'string' || !ID.test(entry.id) || typeof entry.sha512 !== 'string' || !SHA512.test(entry.sha512)) fail('bad-queue-item', 'An item is a sealed file\'s ID and its SHA-512.');
    const have = items.find(i => i.id === entry.id);
    if (have) { if (have.sha512 !== entry.sha512) fail('queue-conflict', 'This ID is already waiting with another fingerprint.'); return view(have); }
    if (items.length >= MAX_ITEMS) fail('queue-full', 'The waiting list is full.');
    const item = { id: entry.id, sha512: entry.sha512, added: now(), tries: 0, lastTry: null, state: 'waiting', error: null, stamp: null };
    items.push(item);
    await save();
    return view(item);
  }

  /* at least MIN_GAP_MS between two sends to one service, across items, runs and restarts */
  async function pace(service) {
    const last = lastSent[service.id];
    if (last !== undefined) {
      const wait = Math.min(MIN_GAP_MS, last + MIN_GAP_MS - now());   /* a clock set back never waits longer than one gap */
      if (wait > 0) await sleep(wait);
    }
    lastSent[service.id] = now();
    await save();   /* before the send, so a crash during it still leaves the time on disk */
  }

  /* hands a stored reply to its record; true once attached (the item then leaves the list) */
  async function handOver(item, out) {
    let got;
    try {
      const service = SERVICES.find(s => s.id === item.stamp.service), roots = await anchorsOf(service);
      const reply = fromBase64(item.stamp.reply), nonce = fromHex(item.stamp.nonce);
      const res = await readResponse(reply, { hash: fromHex(item.sha512), alg: 'SHA-512', nonce, roots });   /* the stored copy, checked again */
      got = { id: item.id, sha512: item.sha512, service: service.id, reply, nonce, roots, time: res.time };
    } catch (e) {
      item.state = 'held'; item.stamp = null; item.error = { code: e instanceof SealError ? e.code : 'bad-reply', service: null };
      await save();
      return false;
    }
    if (!items.includes(item)) return false;   /* the person removed it while its reply was being checked */
    try { await o.attach(got); }
    catch { item.error = { code: 'attach-failed', service: got.service }; await save(); return false; }
    items = items.filter(i => i !== item);
    out.attached.push(item.id);
    await save();
    return true;
  }

  /* One pass over the list. Makes no network call unless online() and agreed() are both true.
     Returns { ran, reason, stamped (ids that got a reply), attached (ids joined to their record), attempts, left }.
     reason: null (everything waiting was dealt with), 'busy' (a run is under way), 'offline', 'no-consent',
     'unreachable' (no service could be reached: the items wait for the next run), 'bad-reply' (a reply failed a
     check: that item is held with its code and the run stops, so the person sees it), 'stopped' (a call was not
     allowed, for example the person said no in the host's dialog), 'not-saved' (the list could not be written). */
  async function run() {
    need();
    const out = { ran: false, reason: null, stamped: [], attached: [], attempts: [], left: items.length };
    if (running) { out.reason = 'busy'; return out; }
    running = true;
    try {
      for (const item of items.filter(i => i.state === 'stamped')) await handOver(item, out);   /* no network needed */
      const waiting = () => items.filter(i => i.state === 'waiting');
      if (!waiting().length) { out.ran = true; return out; }
      if (!online()) { out.reason = 'offline'; return out; }
      if (o.agreed() !== true) { out.reason = 'no-consent'; return out; }
      out.ran = true;
      for (const item of waiting()) {
        if (!items.includes(item) || item.state !== 'waiting') continue;   /* removed or changed while the run waited */
        const r = await requestStamp({ hash: fromHex(item.sha512), send: o.send, services: o.services, before: pace, now, timer: o.timer, nonce: o.nonce, testNonce: o.testNonce,
          log: a => { lastSent[a.service] = now(); out.attempts.push(a); if (o.log) o.log(a); } });   /* the gap runs from the end of a call */
        if (!items.includes(item)) continue;   /* removed while its request was under way: its reply is dropped */
        item.tries += 1; item.lastTry = now();
        if (!r.ok) {
          item.error = { code: r.code || 'seal-net-failed', service: r.service };
          if (r.reason === 'bad-reply') item.state = 'held';
          await save();
          out.reason = r.reason;
          return out;
        }
        item.state = 'stamped'; item.error = null;
        item.stamp = { service: r.service, reply: toBase64(r.reply), nonce: toHex(r.nonce) };
        out.stamped.push(item.id);
        await save();   /* the reply is on disk before anything else is tried with it */
        await handOver(item, out);
      }
      return out;
    } catch (e) {
      if (e instanceof SealError && e.code === 'queue-not-saved') { out.reason = 'not-saved'; return out; }
      throw e;
    } finally { running = false; out.left = items.length; }
  }

  /* The person asks for a held item to be sent again. */
  async function retry(id) {
    need();
    const item = items.find(i => i.id === id && i.state === 'held');
    if (!item) return false;
    item.state = 'waiting'; item.error = null;
    await save();
    return true;
  }
  /* The person gives up on an item (it stays sealed, without an outside timestamp). */
  async function remove(id) {
    need();
    const n = items.length;
    items = items.filter(i => i.id !== id);
    if (items.length === n) return false;
    await save();
    return true;
  }

  return { load, add, items: () => { need(); return items.map(view); }, run, retry, remove };
}
