// Makes cases.json: key lists with the page's verdict (tally/seal/keys.mjs checkKeyList), which Rust's verify_chain must
// match (seal_key_tests.rs, verify_chain_agrees_with_the_page; fuzz-confirm 29 Nov 2026, F3). The lists: the inputs in
// this folder, 22 lists made here with keys.mjs's own writers and validly signed but wrong in content, and mutations of
// both from a fixed seed (every JS-accepted one and every tenth refused one). A stamp is checked as Rust checks it:
// null, or non-empty base64 (the token itself is the page's to check), so the verdicts compare like with like.
// Usage, from the repository root: node tally/seal/test/fixtures/keylist-parity/make.mjs. MIT licence, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as K from '../../../keys.mjs';
import * as S from '../../../seal.mjs';
import * as R from '../../../record.mjs';
import * as ed from '../../../vendor/noble-ed25519-3.2.0.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const checkStamp = async tok => { try { return tok.length && R.fromBase64(tok) ? { ok: true, time: '9999-12-31T00:00:00Z', timeMs: 0, dated: false } : { ok: false }; } catch { return { ok: false }; } };
const verdict = async text => { try { return (await K.checkKeyList(JSON.parse(text), { checkStamp })).ok === true; } catch { return false; } };
const cases = [];
const add = async (name, text) => cases.push({ name, text, js: await verdict(text) });

/* the inputs in this folder */
const inputs = fs.readdirSync(here).filter(f => f.endsWith('.json') && f !== 'cases.json').sort();
const seedLists = [];
for (const f of inputs) { const t = fs.readFileSync(join(here, f), 'utf8').trim(); await add(basename(f, '.json'), t); seedLists.push(JSON.parse(t)); }

/* 22 validly signed lists (the fuzz-confirm report's signed-cases.mjs, unchanged in content) */
const seed = n => Uint8Array.from({ length: 32 }, (_, i) => (n * 31 + i * 7 + 1) & 255);
const A = seed(1), B = seed(2), C = seed(3);
const pub = async s => R.toBase64(await ed.getPublicKeyAsync(s));
const signer = s => async (kind, bytes) => ed.signAsync(Uint8Array.from([...new TextEncoder().encode(K.DOMAINS[kind]), 0, ...bytes]), s);
const sha = async v => S.toHex(await S.digest('SHA-256', S.canonicalBytes(v)));
const clone = o => JSON.parse(JSON.stringify(o));
async function rechain(list, seeds) {
  let prev = await sha(K.headerOf(list));
  for (const ev of list.events) {
    ev.prev = prev;
    const core = K.eventCore(ev);
    if (ev.sig !== null || ev.type === 'add') ev.sig = R.toBase64(await ed.signAsync(K.signedBytes('keylist', core), seeds[ev.by]));
    prev = await sha(K.eventCore(ev));
  }
  return list;
}
const [pa, pb, pc] = await Promise.all([pub(A), pub(B), pub(C)]);
const idOf = async b64 => K.keyIdOf(R.fromBase64(b64));
const [ia, ib, ic] = await Promise.all([idOf(pa), idOf(pb), idOf(pc)]);
const seeds = { [ia]: A, [ib]: B, [ic]: C };
const owner = 'Aoife';
const la = await K.newKeyList({ owner, key: pa, label: 'lab PC', date: '2026-01-10' }, signer(A));
const jb = await K.joinRequest({ key: pb, label: 'laptop', date: '2026-02-01', owner }, signer(B));
const lab = await K.addKey(la, { request: jb, date: '2026-02-01', by: pa }, signer(A));
const signedLists = [];
const keep = async (name, l) => { signedLists.push(l); await add(name, JSON.stringify(l)); };
await keep('js-valid-a', la); await keep('js-valid-ab', lab);
const nb = await K.revocationNote({ key: pb, made: '2026-02-01' }, signer(B));
const nc = await K.revocationNote({ key: pc, made: '2026-02-01' }, signer(C));
await keep('js-valid-ab-revoke-b', await K.revokeKey(lab, { keyId: ib, reason: 'lost', note: nb, date: '2026-03-01', by: pa }, signer(A)));
await keep('js-valid-ab-selfrevoke-b', await K.revokeKey(lab, { keyId: ib, reason: 'unspecified', note: nb, date: '2026-03-01', by: null }, signer(A)));
const edit = async (name, f) => { const l = clone(lab); await f(l); await keep(name, await rechain(l, seeds)); };
const revokeB = (reason, note) => ({ alg: 'Ed25519', domain: K.DOMAINS.keylist, type: 'revoke', key: pb, keyId: ib, date: '2026-03-01', reason, note, prev: '', by: ia, sig: '', stamp: null });
await edit('signed-add-proof-null', l => { l.events[1].proof = null; });
await edit('signed-add-label-rlo', l => { l.events[1].label = '‮laptop'; });
await edit('signed-add-label-nfd', l => { l.events[1].label = 'café'; });
await edit('signed-add-expires-9999', l => { l.events[1].expires = '9999-12-31'; });
await edit('signed-first-expires-wrong', l => { l.events[0].expires = '2099-01-10'; });
await edit('signed-date-not-a-day', l => { l.events[1].date = 'yesterday'; });
await edit('signed-dates-backwards', l => { l.events[1].date = '2025-01-01'; });
await edit('signed-extra-event-field', l => { l.events[1].extra = 1; });
await edit('signed-alg-domain-wrong', l => { l.events[1].alg = 'RSA'; l.events[1].domain = 'x'; });
await edit('signed-owner-hidden', l => { l.owner = 'Aoife​'; l.events[1].proof.owner = 'Aoife​'; });
await edit('signed-proof-other-key', l => { l.events[1].proof = clone(jb); l.events[1].proof.key = pc; });
await edit('signed-label-201', l => { l.events[1].label = 'x'.repeat(201); });
await edit('signed-type-revoke-reason-stolen', l => { l.events.push(revokeB('stolen', null)); });
await edit('signed-revoke-note-other-key', l => { l.events.push(revokeB('lost', nc)); });
await edit('signed-revoke-note-junk', l => { l.events.push(revokeB('lost', 'x')); });
await edit('signed-signer-past-grace', l => { l.events[1].date = '2028-06-01'; });
const small = R.toBase64(Uint8Array.from([1, ...new Array(31).fill(0)]));
await edit('signed-add-small-order-key', async l => { const e = l.events[1]; e.key = small; e.keyId = await idOf(small); e.proof = null; });
await edit('signed-add-key-b64-noncanonical', l => { const e = l.events[1]; const s = e.key; const T = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; e.key = s.slice(0, 42) + T[T.indexOf(s[42]) | 1] + '='; });

/* mutations (the fuzz-confirm report's mutate-lists.mjs operations), fixed seed */
let s = 0x9e3779b9;
const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function objects(v, acc = []) { if (v && typeof v === 'object') { acc.push(v); for (const k of Object.keys(v)) objects(v[k], acc); } return acc; }
const other = () => pick([null, 0, 1, -1, 1.5, true, false, '', 'x', [], {}, 'ed25519:' + '0'.repeat(32), '2026-01-10', 'A'.repeat(86) + '==', 'MAA=']);
function nonCanonicalB64(str) {
  const m = /^(.*)([A-Za-z0-9+/])(=+)$/.exec(str); if (!m) return str + '=';
  const i = B64.indexOf(m[2]); const bits = m[3].length === 1 ? 2 : 4; const j = (i & ~((1 << bits) - 1)) | (1 + Math.floor(rnd() * ((1 << bits) - 1)));
  return m[1] + B64[j] + m[3];
}
const plainObjs = L => objects(L).filter(o => !Array.isArray(o));
const ops = {
  del(L) { const o = pick(objects(L)); const k = Object.keys(o); if (k.length) { if (Array.isArray(o)) o.splice(Math.floor(rnd() * o.length), 1); else delete o[pick(k)]; } },
  extra(L) { pick(plainObjs(L))[pick(['extra', 'Sig', 'note', 'proof', 'stamp', '__proto__x', 'by'])] = other(); },
  type(L) { const o = pick(plainObjs(L)); const k = Object.keys(o); if (k.length) o[pick(k)] = other(); },
  flip(L) { const ss = []; for (const o of objects(L)) for (const k of Object.keys(o)) if (typeof o[k] === 'string' && o[k].length) ss.push([o, k]); const [o, k] = pick(ss); const t = o[k]; const i = Math.floor(rnd() * t.length); o[k] = t.slice(0, i) + pick([...B64, '=', '-', '_', 'F', '0', ' ', 'é', '\u0000']) + t.slice(i + 1); },
  b64(L) { const ss = []; for (const o of objects(L)) for (const k of ['sig', 'key', 'stamp']) if (typeof o[k] === 'string') ss.push([o, k]); if (!ss.length) return; const [o, k] = pick(ss); o[k] = pick([nonCanonicalB64(o[k]), o[k].replace(/=+$/, ''), o[k].replace(/\+/g, '-').replace(/\//g, '_'), ' ' + o[k], o[k] + '\n']); },
  stamp(L) { const e = pick(L.events || [{}]); if (e && typeof e === 'object') e.stamp = pick(['MAA=', 'MAB=', '', 'x', null, 1, {}]); },
  date(L) { const ss = []; for (const o of objects(L)) for (const k of ['date', 'expires', 'made']) if (k in o) ss.push([o, k]); if (!ss.length) return; const [o, k] = pick(ss); o[k] = pick(['2025-01-01', '2030-12-31', '2026-02-30', '2026-1-10', '9999-12-31', '0000-01-01', '2026-01-10T00:00:00Z', '2028-01-10', '2028-04-09', '2028-04-10']); },
  name(L) { const ss = []; for (const o of objects(L)) for (const k of ['label', 'owner']) if (k in o) ss.push([o, k]); if (!ss.length) return; const [o, k] = pick(ss); o[k] = pick([String(o[k]).normalize('NFD') + '́', o[k] + '​', o[k] + '‮', 'é', 'é', 'x'.repeat(201), 'x'.repeat(101), ' ' + o[k], '']); },
  order(L) { const e = L.events; if (!Array.isArray(e) || !e.length) return; const r = rnd(); if (r < 0.33 && e.length > 1) { const i = Math.floor(rnd() * (e.length - 1)); [e[i], e[i + 1]] = [e[i + 1], e[i]]; } else if (r < 0.66) e.push(clone(pick(e))); else e.pop(); },
  listid(L) { L.listId = pick([String(L.listId).toUpperCase().replace('ED25519', 'ed25519'), 'rsa:' + String(L.listId).slice(8), String(L.listId) + '0', 'ed25519:' + '0'.repeat(32), L.events?.[1]?.keyId ?? L.listId]); },
  version(L) { L.version = pick(['1', 2, 0, true, 1.0000000000000002]); },
  semantic(L) { const e = pick(L.events || [{}]) || {}; const r = rnd(); if (r < 0.2) e.proof = null; else if (r < 0.4) e.note = null; else if (r < 0.6) e.reason = pick(['lost', 'replaced', 'unspecified', 'stolen']); else if (r < 0.8) e.by = e.keyId; else e.type = pick(['add', 'revoke', 'Add']); },
};
const names = Object.keys(ops), bases = [...seedLists, ...signedLists];
let refused = 0;
for (let n = 0; n < 2000; n++) {
  const L = clone(pick(bases));
  for (let j = 1 + Math.floor(rnd() * 2); j > 0; j--) { try { ops[pick(names)](L); } catch { /* an operation with nothing to work on */ } }
  let text = JSON.stringify(L);
  if (rnd() < 0.12) {
    const r = rnd(), i = Math.floor(rnd() * text.length);
    text = r < 0.5 ? text.slice(0, i) + pick(['"', ',', '}', '0', 'A', ' ', 'ÿ']) + text.slice(i + 1) : text.replace('"sig":', '"sig":"' + 'A'.repeat(86) + '==","sig":');
  }
  const js = await verdict(text);
  if (js || refused++ % 10 === 0) cases.push({ name: 'mut-' + String(n).padStart(4, '0'), text, js });
}
fs.writeFileSync(join(here, 'cases.json'), JSON.stringify(cases, null, 0).replace(/\},\{"name"/g, '},\n{"name"') + '\n');
console.log('cases', cases.length, 'accepted', cases.filter(c => c.js).length);
