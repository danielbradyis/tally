/* Tally seal, task 5 (NOTES.md "next task 3"): the seal record. The plan record, the data record (whose manifest
   names the sealed plan), the sealed file a person keeps, and verifyFile(), which recomputes everything and says
   exactly what holds. Plain JavaScript, no dependency, no network call, no file read, no screen.
   Every text a person would read is returned as { code, values }; the app translates the code (tr()).
   What is and is not checked: README.md, "The seal record". MIT licence, Copyright (c) 2026 Daniel Brady. */
import {
  SealError, canonicalText, canonicalBytes, fingerprint, digest, toHex, readResponse,
  recordId, parseRecordId, recordCode, normaliseRecordId, isInstallationCode, NOT_CHECKED, CODE_LENGTH, SHORT_CODE_LENGTH,
} from './seal.mjs';
import { checkRevocation, KINDS as REVOCATION_KINDS, MAX_ITEMS as MAX_REVOCATION_ITEMS } from './revocation.mjs';

const fail = (code, message) => { throw new SealError(code, message); };
const has = (o, k) => Object.hasOwn(o, k);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };

export const FILE_FORMAT = 'tally-seal';
export const FILE_VERSION = 3;   /* 3: signed with the person's key (keys.mjs); 2: 26-character record code and a check character in the ID; 1 (8 characters) is still read */
export const FILE_VERSIONS = [1, 2, 3];
export const UNSIGNED_VERSION = 2;   /* what sealFile writes when no signature is given (callers not yet moved to personal keys) */
/* The last UTC day a version 1 (short, 40-bit) ID was made. A short ID on a record dated later is refused, so a
   version 2 file cannot be relabelled version 1 to be checked against only 40 bits (review of 18 November 2026). */
export const LAST_SHORT_ID_DAY = '2026-11-18';
export const RECORD_FORMAT = 1;   /* a plan record; a data record before 19 November 2026 (no value statuses), still read */
export const DATA_FORMAT = 2;     /* a data record: adds `values`, each value's status at the seal, inside the signed bytes */
export const RECORD_FORMATS = { 'tally-plan': [RECORD_FORMAT], 'tally-data': [RECORD_FORMAT, DATA_FORMAT] };
/* The last UTC day a format 1 data record (no value statuses) was made. One dated later is refused, and none is
   written any more, so new data cannot be sealed in the old form to leave its statuses out (security review of
   19 November 2026, finding 1). */
export const LAST_FORMAT1_DATA_DAY = '2026-11-19';
export const MAX_FILE = 8 * 1024 * 1024;     /* characters of a sealed file's text */
export const MAX_RECORD = 2 * 1024 * 1024;   /* bytes of a record's canonical form */
const MAX_DEPTH = 64;

/* ---------- base64 (standard alphabet, padded, one form only) ---------- */
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0), left = bytes.length - i;
    s += B64[n >> 18 & 63] + B64[n >> 12 & 63] + (left > 1 ? B64[n >> 6 & 63] : '=') + (left > 2 ? B64[n & 63] : '=');
  }
  return s;
}
/* Refuses anything but the one form toBase64 writes (no spaces, padding required, unused bits zero), so one byte
   string has one text and comparing texts is comparing bytes. */
export function fromBase64(s) {
  if (typeof s !== 'string' || s.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) fail('bad-base64', 'Not base64 in its one form.');
  const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0, out = new Uint8Array(s.length / 4 * 3 - pad);
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const v = [0, 1, 2, 3].map(j => s[i + j] === '=' ? 0 : B64.indexOf(s[i + j])), n = (v[0] << 18) | (v[1] << 12) | (v[2] << 6) | v[3];
    for (const b of [n >> 16 & 255, n >> 8 & 255, n & 255]) if (o < out.length) out[o++] = b;
  }
  if (toBase64(out) !== s) fail('bad-base64', 'Not base64 in its one form.');
  return out;
}


/* ---------- strict JSON text: refuses repeated keys (JSON.parse keeps the last one silently) ---------- */
export function parseFileText(text) {
  if (typeof text !== 'string') fail('bad-file', 'A sealed file is JSON text.');
  if (text.length > MAX_FILE) fail('file-too-large', 'The file is too large to be a sealed record.');
  let i = 0;
  const ws = () => { while (i < text.length && ' \t\n\r'.includes(text[i])) i++; };
  const bad = () => fail('bad-file', 'The file is not valid JSON (at character ' + i + ').');
  function value(depth) {
    if (depth > MAX_DEPTH) fail('bad-file', 'The file is nested too deeply.');
    ws();
    const c = text[i];
    if (c === '{') {
      i++; const o = {}; ws();
      if (text[i] === '}') { i++; return o; }
      for (;;) {
        ws(); if (text[i] !== '"') bad();
        const k = str(); ws(); if (text[i] !== ':') bad(); i++;
        if (has(o, k)) fail('repeated-field', 'The file names the field "' + k + '" twice.');
        Object.defineProperty(o, k, { value: value(depth + 1), enumerable: true, writable: true, configurable: true });
        ws(); if (text[i] === ',') { i++; continue; } if (text[i] === '}') { i++; return o; } bad();
      }
    }
    if (c === '[') {
      i++; const a = []; ws();
      if (text[i] === ']') { i++; return a; }
      for (;;) { a.push(value(depth + 1)); ws(); if (text[i] === ',') { i++; continue; } if (text[i] === ']') { i++; return a; } bad(); }
    }
    if (c === '"') return str();
    const m = /^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(text.slice(i, i + 400));
    if (!m) bad();
    i += m[0].length; return JSON.parse(m[0]);
  }
  function str() {
    const m = /^"(?:[^"\\\u0000-\u001f]|\\["\\/bfnrt]|\\u[0-9a-fA-F]{4})*"/.exec(text.slice(i));
    if (!m) bad();
    i += m[0].length; return JSON.parse(m[0]);
  }
  const v = value(0); ws();
  if (i !== text.length) bad();
  return v;
}

/* our own plain copy of caller data: no getters, no prototypes, no later change by the caller can reach it */
const plain = v => JSON.parse(canonicalText(v));

/* ---------- field checks ---------- */
const SHORT = /^[\x20-\x7e]{1,64}$/;   /* a version or an id: printable ASCII, 1 to 64 characters */
const DAY_RE = /^\d{4}-\d\d-\d\d$/;
const isDay = s => typeof s === 'string' && DAY_RE.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const isSerial = n => Number.isInteger(n) && n >= 1 && n <= 999999;
const HEX = n => new RegExp('^[0-9a-f]{' + n + '}$');
const isFp = f => isObj(f) && keysAre(f, ['sha256', 'sha512', 'bytes']) && HEX(64).test(f.sha256) && HEX(128).test(f.sha512) && Number.isInteger(f.bytes) && f.bytes >= 0;
function keysAre(o, keys) { const k = Object.keys(o); return k.length === keys.length && keys.every(x => has(o, x)); }
/* Field names that would hold who someone is. A guard, not a proof: an answer's text could still name a person,
   so the question set must not ask for names (README). */
const PERSONAL = /^(name|names|full_?name|first_?name|last_?name|surname|e-?mail|orcid|person|people|author|authors|user|user_?name|phone|telephone|address|ip|ip_?address|hostname|machine|computer)$/i;
function noPersonal(v, path) {
  if (Array.isArray(v)) v.forEach((x, i) => noPersonal(x, path + '[' + i + ']'));
  else if (isObj(v)) for (const k of Object.keys(v)) { if (PERSONAL.test(k)) fail('personal-field', 'A record may not hold "' + path + '.' + k + '": nothing personal goes in a seal.'); noPersonal(v[k], path + '.' + k); }
}
function common(o) {
  if (!isObj(o)) fail('bad-input', 'Pass a plain object.');
  if (!isObj(o.program) || !keysAre(o.program, ['version']) || typeof o.program.version !== 'string' || !SHORT.test(o.program.version)) fail('bad-program', 'program must be { version } (1 to 64 printable characters).');
  if (!isInstallationCode(o.installation)) fail('bad-installation', 'installation must be an installation code (newInstallationCode).');
  if (!isDay(o.date)) fail('bad-date', 'date must be a real UTC day, YYYY-MM-DD.');
  if (!isSerial(o.serial)) fail('bad-serial', 'serial must be a whole number from 1 to 999999.');
  return { program: { name: 'Tally', version: o.program.version }, installation: o.installation, date: o.date, serial: o.serial };
}
const sizeOk = r => { if (canonicalBytes(r).length > MAX_RECORD) fail('record-too-large', 'The record is too large.'); return r; };

/* ---------- the plan record ---------- */
/* input: { program: { version }, questionSet: { id, version }, installation, date ('YYYY-MM-DD', UTC), serial,
   answers: { questionId: value }, derived: { name: value } }. answers are the plan's answers as the question set
   stores them; derived is what Tally worked out from them (TA-LK-1: unit, n, roles, comparisons, direction, policy
   version, decision-tree row; TA-ST-1: "what counts as one and why"). Values: text, numbers, true, false, null,
   lists and plain objects. The record ID is made from the record, so it is not inside it (README, "Record ID"). */
export const PLAN_FIELDS = ['kind', 'format', 'program', 'questionSet', 'installation', 'date', 'serial', 'answers', 'derived'];
export function planRecord(input) {
  const o = plain(input), c = common(o);
  if (!keysAre(o, ['program', 'questionSet', 'installation', 'date', 'serial', 'answers', 'derived'])) fail('bad-input', 'A plan record takes exactly: program, questionSet, installation, date, serial, answers, derived.');
  if (!isObj(o.questionSet) || !keysAre(o.questionSet, ['id', 'version']) || !SHORT.test(String(o.questionSet.id)) || typeof o.questionSet.id !== 'string' || typeof o.questionSet.version !== 'string' || !SHORT.test(o.questionSet.version))
    fail('bad-question-set', 'questionSet must be { id, version } (each 1 to 64 printable characters).');
  if (!isObj(o.answers) || !isObj(o.derived)) fail('bad-input', 'answers and derived must be plain objects.');
  noPersonal(o.answers, 'answers'); noPersonal(o.derived, 'derived');
  return sizeOk({ kind: 'tally-plan', format: RECORD_FORMAT, program: c.program, questionSet: o.questionSet, installation: c.installation, date: c.date, serial: c.serial, answers: o.answers, derived: o.derived });
}

/* ---------- the data record (the data seal's manifest) ---------- */
/* The fingerprint of the data: data as a plain object (its canonical bytes are hashed) or as bytes (a file). An object
   with a `simulated` field other than false gives a fingerprint marked simulated, which dataRecord refuses. */
export async function dataFingerprint(data) {
  if (data instanceof Uint8Array) {
    const [a, b] = await Promise.all([digest('SHA-256', data), digest('SHA-512', data)]);
    return { sha256: toHex(a), sha512: toHex(b), bytes: data.length };
  }
  const d = plain(data);
  /* data from a simulation are marked, so dataRecord refuses them itself rather than relying on the page (security
     round 2, finding 6; TA-SM-1). The field is never hashed, whatever its value (false included). */
  if (isObj(d) && Object.prototype.hasOwnProperty.call(d, 'simulated')) {
    const { simulated, ...rest } = d;
    if (simulated !== false) return { ...(await fingerprint(rest)), simulated: true };
    return fingerprint(rest);
  }
  return fingerprint(d);
}
/* input: { program: { version }, installation, date, serial, data: dataFingerprint(...), plan: the sealed plan file }.
   The plan file is checked first (verifyFile, without roots); a changed or damaged plan cannot be sealed under.
   The record holds the plan's ID, fingerprint and timestamp token (null if it had none yet), so the data seal's own
   stamp proves which sealed plan the data belong to (report, "Decided by Daniel"). */
export const DATA_FIELDS_1 = ['kind', 'format', 'program', 'installation', 'date', 'serial', 'data', 'plan'];
export const DATA_FIELDS = [...DATA_FIELDS_1, 'values'];

/* ---------- value statuses (TA-DS-3, TA-DS-5, TA-D-4, TA-SH-10; 19 November 2026) ----------
   values: one entry per value that had a status at the seal: { value, status, reason, entry }.
   value: where the value is in the sealed data, as the datasheet names it (1 to 64 printable ASCII characters).
   status: questioned (checked at entry and kept: reason is the person's answer), excluded (reason required),
   corrected (a locked value changed through the correction box: reason required; the old value is in the trail
   entry), missing (no value: died, lost, missed, no value possible, or a declared missing code, as the reason).
   entry: the trail entry that recorded it, as the SHA-256 of its canonical bytes (audit.mjs entryHash), or null.
   A value with no status is not listed; an empty list says no value had one. A question with no answer blocks the
   seal (question-open), as simulated data do (simulated-data). */
export const VALUE_STATUSES = ['questioned', 'excluded', 'corrected', 'missing'];
export const BLOCKING_CODES = ['simulated-data', 'question-open'];
export const MAX_VALUES = 100000;
export const MAX_REASON = 500;
/* text a reader cannot see or that reorders what they see: the list keys.mjs refuses in names (controls, every
   format character, line and paragraph separators, fillers; test/fixtures/hidden-name-chars.txt), plus private use.
   Written out as code points, not property escapes, so every engine reads the same list whatever its Unicode
   version (security review of 19 November 2026, finding 2). Lone surrogates are refused by the canonical form. */
const HIDDEN_TEXT = /[\u{0}-\u{1f}\u{7f}-\u{9f}\u{ad}\u{34f}\u{600}-\u{605}\u{61c}\u{6dd}\u{70f}\u{890}-\u{891}\u{8e2}\u{115f}-\u{1160}\u{17b4}-\u{17b5}\u{180b}-\u{180f}\u{200b}-\u{200f}\u{2028}-\u{202e}\u{2060}-\u{206f}\u{2800}\u{3164}\u{e000}-\u{f8ff}\u{fe00}-\u{fe0f}\u{feff}\u{ffa0}\u{fff9}-\u{fffb}\u{110bd}\u{110cd}\u{13430}-\u{1343f}\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}\u{f0000}-\u{10ffff}]/u;
/* and at least one letter or digit, so a reason of spaces, marks or unassigned code points alone is refused */
const VISIBLE = /[\p{L}\p{N}]/u;
const isReason = s => typeof s === 'string' && s.length >= 1 && s.length <= MAX_REASON && s === s.trim() && !HIDDEN_TEXT.test(s) && VISIBLE.test(s);
/* statuses whose event is a trail entry the action waits for (TA-SH-10): the entry is required */
const NEEDS_ENTRY = ['questioned', 'excluded', 'corrected'];
const order = (a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : VALUE_STATUSES.indexOf(a.status) - VALUE_STATUSES.indexOf(b.status));
/* the one form of a values list; input: true for a caller's list (trimmed, sorted, open questions refused with
   their own code), false for a stored record (must already be in that form) */
function checkValues(list, input) {
  if (!Array.isArray(list)) fail(input ? 'bad-values' : 'record-fields', 'values must be a list.');
  if (list.length > MAX_VALUES) fail(input ? 'bad-values' : 'record-fields', 'values lists at most ' + MAX_VALUES + ' entries.');
  const bad = m => fail(input ? 'bad-values' : 'record-fields', m);
  const out = list.map((v, i) => {
    if (!isObj(v)) bad('values[' + i + '] is not an object.');
    const ks = Object.keys(v);
    if (!(input ? ks.every(k => ['value', 'status', 'reason', 'entry'].includes(k)) && has(v, 'value') && has(v, 'status') : keysAre(v, ['value', 'status', 'reason', 'entry'])))
      bad('values[' + i + '] takes exactly: value, status, reason, entry.');
    if (typeof v.value !== 'string' || !SHORT.test(v.value)) bad('values[' + i + '].value must be 1 to 64 printable characters.');
    if (!VALUE_STATUSES.includes(v.status)) fail(input ? 'bad-status' : 'record-fields', 'values[' + i + '].status must be one of: ' + VALUE_STATUSES.join(', ') + '.');
    const reason = input && typeof v.reason === 'string' ? v.reason.trim() : v.reason;
    if (v.status === 'questioned' && (reason === undefined || reason === null || (typeof reason === 'string' && !VISIBLE.test(reason))))
      fail(input ? 'question-open' : 'record-fields', 'Value ' + v.value + ' was questioned and has no answer; it cannot be sealed until it is answered.');
    if (!isReason(reason)) fail(input ? 'status-needs-reason' : 'record-fields', 'values[' + i + '].reason must be 1 to ' + MAX_REASON + ' visible characters.');
    const entry = input && !has(v, 'entry') ? null : v.entry;
    if (!(entry === null || (typeof entry === 'string' && HEX(64).test(entry)))) bad('values[' + i + '].entry must be a trail entry\'s SHA-256 (64 hex characters) or null.');
    if (entry === null && NEEDS_ENTRY.includes(v.status)) fail(input ? 'status-needs-entry' : 'record-fields', 'Value ' + v.value + ' is ' + v.status + ' and names no trail entry.');
    return { value: v.value, status: v.status, reason, entry };
  });
  if (input) out.sort(order);
  for (let i = 1; i < out.length; i++) {
    const c = order(out[i - 1], out[i]);
    if (c === 0) fail(input ? 'bad-values' : 'record-fields', 'Value ' + out[i].value + ' is listed twice as ' + out[i].status + '.');
    if (c > 0) fail('record-fields', 'values are not in their one order.');
  }
  /* a value with no value cannot also have been questioned or corrected */
  const missing = new Set(out.filter(v => v.status === 'missing').map(v => v.value));
  for (const v of out) if (missing.has(v.value) && (v.status === 'questioned' || v.status === 'corrected'))
    fail(input ? 'bad-values' : 'record-fields', 'Value ' + v.value + ' is missing and also ' + v.status + '.');
  return out;
}
export const valueCounts = list => Object.fromEntries(VALUE_STATUSES.map(s => [s, list.filter(v => v.status === s).length]));

/* input: as above, plus values: required, so a list left out never reads as "no value had a status"; [] says so */
export async function dataRecord(input) {
  if (!isObj(input) || !keysAre(input, ['program', 'installation', 'date', 'serial', 'data', 'plan', 'values']))
    fail('bad-input', 'A data record takes exactly: program, installation, date, serial, data, plan, values.');
  const c = common(plain({ program: input.program, installation: input.installation, date: input.date, serial: input.serial }));
  const data = plain(input.data);
  if (isObj(data) && Object.prototype.hasOwnProperty.call(data, 'simulated')) fail('simulated-data', 'Simulated values are never sealed as data.');
  const values = checkValues(plain(input.values), true);
  if (!isFp(data)) fail('bad-data-fingerprint', 'data must be { sha256, sha512, bytes } from dataFingerprint().');
  const pf = plain(input.plan), v = await verifyFile(pf, { roots: false });
  if (!v.ok || pf.record.kind !== 'tally-plan') fail('bad-plan', 'The plan file does not verify as an unchanged sealed plan.');
  if (c.date < pf.record.date) fail('bad-date', 'The data cannot be sealed before the plan.');
  return sizeOk({ kind: 'tally-data', format: DATA_FORMAT, program: c.program, installation: c.installation, date: c.date, serial: c.serial,
    data, plan: { id: pf.id, sha256: pf.fingerprint.sha256, sha512: pf.fingerprint.sha512, token: pf.stamp ? pf.stamp.token : null }, values });
}

/* ---------- the sealed file ---------- */
/* A stored token is the TimeStampToken alone; readResponse reads a whole reply, so wrap it in a granted status
   (the status is outside the signed part and is not relied on: seal README). */
export function asReply(token) {
  const len = n => n < 0x80 ? [n] : n < 0x100 ? [0x81, n] : n < 0x10000 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, n >> 8 & 255, n & 255];
  const status = Uint8Array.of(0x30, 3, 2, 1, 0), body = status.length + token.length, out = new Uint8Array(1 + len(body).length + body);
  out.set([0x30, ...len(body)]); out.set(status, 1 + len(body).length); out.set(token, 1 + len(body).length + status.length);
  return out;
}
const CHAIN_NOT = NOT_CHECKED.filter(c => !['certificate-chain', 'timestamping-purpose', 'validity-at-time'].includes(c));
/* The plain statement of what was and was not checked when the file was made, as codes. It follows from the file's
   own fields, so verifyFile recomputes it and refuses a file whose statement claims more. */
export function statementFor(record, stamp, signature) {
  const out = [];
  if (signature) out.push({ code: 'signed-by-key', values: { keyId: signature.keyId, signer: signature.signer } }, { code: 'identity-not-checked', values: {} });
  if (!stamp) out.push({ code: 'sealed-locally', values: {} }, { code: 'no-outside-timestamp', values: {} });
  else {
    out.push({ code: 'timestamped', values: { time: stamp.time } });
    if (stamp.root) out.push({ code: 'verified-against-root', values: { root: stamp.rootSha256 } });
    if (stamp.revocation) out.push({ code: 'revocation-data-stored', values: { items: stamp.revocation.length } });   /* task 7: stored, checked by verifyFile */
    if (stamp.root) out.push({ code: 'not-checked', values: { items: CHAIN_NOT } });
    else out.push({ code: 'root-not-verified', values: {} }, { code: 'not-checked', values: { items: NOT_CHECKED } });
  }
  if (record.kind === 'tally-data') out.push({ code: 'data-under-plan', values: { plan: record.plan.id, planTimestamped: record.plan.token !== null } });
  out.push({ code: 'does-not-prove-science', values: {} });
  return out;
}
/* Makes the sealed file. stamp (optional): { reply (the service's whole reply, DER), nonce (the one sent), roots (DER
   list, or false to store the token without a verified root), revocation (optional, task 7: [{ kind: 'ocsp' | 'crl',
   der }] fetched by the caller just after stamping, for the certificates of the token's chain; needs roots) }.
   The reply is checked (readResponse) against the record's SHA-512 before anything is stored; a reply that fails is
   refused, never kept. Revocation data are checked the same way (revocation.mjs): data that are unreadable, wrongly
   signed, about another certificate or not current are refused, and so is a revoked certificate; data that cover only
   part of the chain are kept, and verifyFile names what they do not cover. */
export async function sealFile(record, stamp, signed) {
  const r = writable(checkRecordShape(plain(record)));
  const fp = await fingerprint(r), id = recordId(r.date, r.serial, recordCode(fp.sha256));
  let body = null, imprint = fp.sha512;
  if (signed !== undefined && signed !== null) {   /* version 3: the body from signSeal, re-checked here */
    body = isObj(signed) && isObj(signed.body) ? plain(signed.body) : fail('bad-signed', 'signed is what signSeal returned.');
    if (!keysAre(body, V3_BODY) || body.format !== FILE_FORMAT || body.version !== 3 || body.id !== id || canonicalText(body.record) !== canonicalText(r) || canonicalText(body.fingerprint) !== canonicalText(fp))
      fail('bad-signed', 'The signed body is not for this record.');
    const code = await signatureCode(body, fp);
    if (code) fail(code, 'The signature in the signed body does not verify.');
    imprint = await bodyImprint(body);
  }
  let st = null;
  if (stamp) {
    if (!isObj(stamp) || !(stamp.reply instanceof Uint8Array)) fail('bad-stamp', 'stamp must be { reply, nonce, roots }.');
    if (stamp.roots === undefined) fail('no-trust-anchors', 'Pass roots, or roots: false to keep the token without a verified root.');
    const res = await readResponse(stamp.reply, { hash: hexBytes(imprint), alg: 'SHA-512', nonce: stamp.nonce, roots: stamp.roots });
    if (res.time.slice(0, 10) < r.date) fail('stamp-before-date', 'The timestamp is earlier than the record\'s date.');
    const root = res.trusted ? res.chain[res.chain.length - 1] : null;
    st = { alg: 'SHA-512', token: toBase64(res.token), time: res.time, root: root ? toBase64(root) : null };
    st.rootSha256 = root ? toHex(await digest('SHA-256', root)) : null;
    if (stamp.revocation !== undefined && stamp.revocation !== null && !(Array.isArray(stamp.revocation) && stamp.revocation.length === 0)) {
      if (!Array.isArray(stamp.revocation) || stamp.revocation.length > MAX_REVOCATION_ITEMS) fail('bad-stamp', 'stamp.revocation must be a list of at most ' + MAX_REVOCATION_ITEMS + ' items.');
      if (!res.trusted) fail('revocation-needs-roots', 'Revocation data can be checked only against a chain to a trusted root: pass roots.');
      const items = stamp.revocation.map(it => isObj(it) || (it && typeof it === 'object') ? { kind: it.kind, der: it.der } : it);
      await checkRevocation(res.chain, items, res.timeMs);
      st.revocation = items.map(it => ({ kind: it.kind, data: toBase64(it.der) }));
    }
  }
  if (body) return { ...body, stamp: st, statement: statementFor(r, st, body.signature) };
  return { format: FILE_FORMAT, version: UNSIGNED_VERSION, id, record: r, fingerprint: fp, stamp: st, statement: statementFor(r, st) };
}

/* ---------- version 3: the person's signature (NOTES.md S6, S7) ---------- */
/* keys.mjs (and the Ed25519 library it imports) is loaded on first use, so record.mjs keeps only its two static
   imports (the trial build inlines record.mjs with exactly those). Where it cannot be loaded, a version 3 file is
   unreadable, never a throw. */
let KEYS = null;
async function keysModule() {
  try { return (KEYS ||= await import('./keys.mjs')); }
  catch { KEYS = null; return fail('keys-unavailable', 'Personal-key checks cannot be loaded here.'); }
}
const V3_BODY = ['format', 'version', 'id', 'record', 'fingerprint', 'signature', 'keys'];
const V3_FIELDS = [...V3_BODY, 'stamp', 'statement'];
const SIG_FIELDS = ['alg', 'domain', 'key', 'keyId', 'signer', 'value'];
/* the SHA-512 an outside timestamp of a version 3 file dates: the body (signature and key list included) */
const bodyImprint = async f => toHex(await digest('SHA-512', canonicalBytes(Object.fromEntries(V3_BODY.map(k => [k, f[k]])))));
/* the hash a file's timestamp token must carry, hex: version 3 the body, versions 1 and 2 the record */
export async function stampImprint(file) {
  const f = typeof file === 'string' ? parseFileText(file) : plain(file);
  return f.version === 3 ? bodyImprint(f) : (await fingerprint(f.record)).sha512;
}
const sealPayload = async (f, fp, K) => ({ format: FILE_FORMAT, version: 3, alg: f.signature.alg, domain: f.signature.domain, key: f.signature.key,
  keyId: f.signature.keyId, signer: f.signature.signer, id: f.id, fingerprint: fp, keys: await K.keysHash(f.keys) });
/* S8 checks 1 to 5 on the seal's own signature: a code, or null. Check 5 (the key list swapped) is part of check 4: the
   seal signs the list's hash and the file does not store it, so a swapped list and a changed signature fail the same
   test; both read sig-invalid. */
async function signatureCode(f, fp) {
  const K = await keysModule(), s = f.signature;
  if (s.alg !== K.ALG) return 'sig-alg-unknown';
  if (s.domain !== K.DOMAINS.seal) return 'sig-domain-wrong';
  const key = K.keyBytes(s.key);
  if (!key || typeof s.keyId !== 'string' || s.keyId !== await K.keyIdOf(key)) return 'sig-key-bad';
  if (!K.isNfc(s.signer)) return 'name-not-nfc';
  if (!K.isName(s.signer)) return 'sig-key-bad';
  let value; try { value = fromBase64(s.value); } catch { return 'sig-invalid'; }
  let payload; try { payload = await sealPayload(f, fp, K); } catch { return 'sig-invalid'; }
  return value.length === 64 && await K.verifySig('seal', payload, value, key) ? null : 'sig-invalid';
}
/* signSeal(record, { keys, key, sign }): the version 3 body for this record, signed by this computer's key.
   keys: the person's key list (keys.mjs); key: this computer's public key, base64; sign(kind, payloadBytes): the page's
   call to Rust (S6). Returns { body, sha512 }: sha512 (hex) is what the outside timestamp must date; pass the reply
   and { body } to sealFile. Refuses a list that does not verify, a key not current in it, or a record dated outside
   the key's two years. */
export async function signSeal(record, o) {
  if (!isObj(o) || typeof o.sign !== 'function') fail('bad-input', 'signSeal needs { keys, key, sign }.');
  const K = await keysModule();
  const r = writable(checkRecordShape(plain(record))), fp = await fingerprint(r), id = recordId(r.date, r.serial, recordCode(fp.sha256));
  const list = plain(o.keys), state = await K.checkKeyList(list, { checkStamp: (tok, h) => eventStamp(tok, h, false) });
  if (!state.ok) fail(state.code, 'The key list does not verify.');
  const key = K.keyBytes(o.key);
  if (!key) fail('sig-key-bad', 'Not an Ed25519 public key.');
  const keyId = await K.keyIdOf(key), entry = state.keys.get(keyId);
  if (!entry || entry.revoked) fail('key-not-listed', 'This computer\'s key is not a current key of this list.');
  if (r.date < entry.created || r.date > entry.expires) fail('key-expired', 'The record\'s date is outside the key\'s two years.');
  const f = { format: FILE_FORMAT, version: 3, id, record: r, fingerprint: fp, signature: { alg: K.ALG, domain: K.DOMAINS.seal, key: o.key, keyId, signer: list.owner, value: '' }, keys: list };
  const payload = await sealPayload(f, fp, K), value = await o.sign('seal', canonicalBytes(payload));
  if (!(value instanceof Uint8Array) || value.length !== 64 || !await K.verifySig('seal', payload, value, key)) fail('bad-signature', 'The signature returned does not verify with this key.');
  f.signature.value = toBase64(value);
  return { body: f, sha512: await bodyImprint(f) };
}
/* one event stamp (check 8), checked as a seal stamp: sound, for this hash, and (roots given) chained to one of them */
async function eventStamp(tokenB64, sha512, roots) {
  let t; try { t = await tokenAgainst(tokenB64, sha512, roots); } catch (e) { if (e instanceof SealError && e.code !== 'no-webcrypto') return { ok: false }; throw e; }
  return { ok: t.token === 'matches' && t.root !== 'untrusted', time: t.time, timeMs: t.timeMs, dated: t.root === 'verified' };
}
/* the stamp check checkKeyList takes, for callers outside this file (tally/audit people files); roots as in verifyFile */
export const keyListStampCheck = roots => (tok, h) => eventStamp(tok, h, roots);
/* S8 checks 6 to 14, and the notes given: { code (the first refusal) or null, values, warning, state } */
export const SIGNATURE_CODES = ['sig-alg-unknown', 'sig-domain-wrong', 'sig-key-bad', 'name-not-nfc', 'sig-invalid'];
/* keys.mjs's own codes, copied (it is loaded lazily); keys.test.mjs checks the copy equals KEY_CODES there */
export const KEY_CODES = ['keys-broken', 'event-stamp-bad', 'name-not-nfc', 'event-sig-alg-unknown', 'event-sig-domain-wrong', 'event-sig-key-bad',
  'join-sig-alg-unknown', 'join-sig-domain-wrong', 'join-sig-key-bad', 'note-sig-alg-unknown', 'note-sig-domain-wrong', 'note-sig-key-bad',
  'event-name-not-nfc', 'join-name-not-nfc', 'note-sig-invalid'];
export const IDENTITY_CODES = ['key-expiry-undated', 'signer-not-owner', 'key-not-listed', 'keys-fork', 'key-expired', 'key-revoked', 'key-revoked-undated', 'note-key-not-listed', ...KEY_CODES];
async function identityOf(f, opts, seal) {
  const K = await keysModule();
  const checkStamp = (tok, h) => eventStamp(tok, h, opts.roots);
  const out = (code, values = {}) => ({ code, values, warnings: [] });
  if (!K.isNfc(f.keys.owner)) return out('name-not-nfc');
  if (f.signature.signer !== f.keys.owner) return out('signer-not-owner');
  const own = await K.checkKeyList(f.keys, { checkStamp });
  if (!own.ok) return out(own.code);
  if (!own.keys.has(f.signature.keyId)) return out('key-not-listed');
  let state = own;
  if (opts.keyList !== undefined) {
    let newer; try { newer = typeof opts.keyList === 'string' ? parseFileText(opts.keyList) : plain(opts.keyList); if (canonicalText(newer).length > MAX_FILE) return out('keys-broken'); } catch { return out('keys-broken'); }
    const ns = await K.checkKeyList(newer, { checkStamp });
    if (!ns.ok) return out(ns.code);
    if (!K.continues(f.keys, newer)) return out('keys-fork');
    state = ns;
  }
  const entry = state.keys.get(f.signature.keyId), warnings = [];
  if (seal.time !== null) { if (seal.time.slice(0, 10) > entry.expires || seal.time.slice(0, 10) < entry.created) return out('key-expired'); }
  else if (f.record.date > entry.expires || f.record.date < entry.created) return out('key-expired');
  else warnings.push({ code: 'key-expiry-undated', values: {} });
  let revoked = entry.revoked ? { ...entry.revoked } : null;
  for (const n of opts.revocations === undefined ? [] : Array.isArray(opts.revocations) ? opts.revocations.slice(0, 64) : [null]) {
    let note; try { note = typeof n === 'string' ? parseFileText(n) : plain(n); if (canonicalText(note).length > 64 * 1024) return out('note-sig-invalid'); } catch { return out('note-sig-invalid'); }
    const nc = await K.checkNote(note);
    if (nc) return out(nc);
    const listed = state.keys.get(note.keyId);
    if (!listed || listed.keyB64 !== note.key) { warnings.push({ code: 'note-key-not-listed', values: {} }); continue; }
    if (note.keyId === f.signature.keyId && !revoked) revoked = { date: null, time: null, timeMs: null };   /* a loose note: undated (check 14) */
  }
  if (revoked) {
    if (revoked.timeMs !== null && seal.timeMs !== null) { if (revoked.timeMs <= seal.timeMs) return out('key-revoked', { date: revoked.time.slice(0, 10) }); }
    else return out('key-revoked-undated');
  }
  return { code: null, values: {}, warnings, state };
}
/* The text to save: keys sorted, two-space indent, a newline at the end. Any JSON layout is accepted back. */
export const fileText = file => JSON.stringify(JSON.parse(canonicalText(file)), null, 2) + '\n';
/* the ID's code is this fingerprint's code, at the ID's own length (form 1: 8 characters, form 2: 26) */
const codeOf = (pid, sha256) => !!pid && (pid.form === 2 || pid.date <= LAST_SHORT_ID_DAY) && pid.code === recordCode(sha256, pid.form === 1 ? SHORT_CODE_LENGTH : CODE_LENGTH);
const hexBytes = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));

/* ---------- shape ---------- */
/* a format 1 data record is read, never written */
const writable = r => { if (r.kind === 'tally-data' && r.format === RECORD_FORMAT) fail('unsupported-format', 'Data records are written in format ' + DATA_FORMAT + ' only.'); return r; };
function checkRecordShape(r) {
  if (!isObj(r)) fail('bad-record', 'The record is not an object.');
  if (r.kind === 'tally-plan') {
    if (!keysAre(r, PLAN_FIELDS)) fail('record-fields', 'The plan record has fields added or missing.');
    planRecord({ program: { version: isObj(r.program) ? r.program.version : null }, questionSet: r.questionSet, installation: r.installation, date: r.date, serial: r.serial, answers: r.answers, derived: r.derived });
    if (!isObj(r.program) || !keysAre(r.program, ['name', 'version']) || r.program.name !== 'Tally') fail('record-fields', 'The program field is not Tally\'s.');
  } else if (r.kind === 'tally-data') {
    if (!keysAre(r, r.format === RECORD_FORMAT ? DATA_FIELDS_1 : DATA_FIELDS)) fail('record-fields', 'The data record has fields added or missing.');
    if (r.format !== RECORD_FORMAT) checkValues(r.values, false);
    else if (!(r.date <= LAST_FORMAT1_DATA_DAY)) fail('record-fields', 'A data record dated after ' + LAST_FORMAT1_DATA_DAY + ' must list its value statuses (format 2).');
    common({ program: isObj(r.program) ? { version: r.program.version } : null, installation: r.installation, date: r.date, serial: r.serial });
    if (!isObj(r.program) || !keysAre(r.program, ['name', 'version']) || r.program.name !== 'Tally') fail('record-fields', 'The program field is not Tally\'s.');
    if (!isFp(r.data)) fail('record-fields', 'The data fingerprint is malformed.');
    const p = r.plan;
    if (!isObj(p) || !keysAre(p, ['id', 'sha256', 'sha512', 'token']) || !parseRecordId(p.id) || !HEX(64).test(p.sha256) || !HEX(128).test(p.sha512) || !(p.token === null || typeof p.token === 'string'))
      fail('record-fields', 'The data record\'s plan reference is malformed.');
    if (p.token !== null) fromBase64(p.token);
    if (!codeOf(parseRecordId(p.id), p.sha256)) fail('record-fields', 'The plan reference\'s ID does not belong to its fingerprint.');
  } else fail('unknown-record', 'Not a Tally plan or data record.');
  if (!RECORD_FORMATS[r.kind].includes(r.format)) fail('unsupported-format', 'This record format is not known to this version.');
  return r;
}
function checkFileShape(f) {
  if (!isObj(f)) fail('bad-file', 'The file is not a JSON object.');
  if (f.format !== FILE_FORMAT) fail('not-a-seal', 'Not a Tally sealed file.');
  if (!FILE_VERSIONS.includes(f.version)) fail('unsupported-format', 'This sealed-file version is not known to this version.');
  if (!keysAre(f, f.version === 3 ? V3_FIELDS : ['format', 'version', 'id', 'record', 'fingerprint', 'stamp', 'statement'])) fail('file-fields', 'The file has fields added or missing.');
  if (f.version === 3 && (!isObj(f.signature) || !keysAre(f.signature, SIG_FIELDS) || !SIG_FIELDS.every(k => typeof f.signature[k] === 'string') || !isObj(f.keys)))
    fail('file-fields', 'The signature or key list is malformed.');
  if (typeof f.id !== 'string' || !isFp(f.fingerprint) || !Array.isArray(f.statement)) fail('file-fields', 'A field of the file has the wrong type.');
  for (const s of f.statement) if (!isObj(s) || !keysAre(s, ['code', 'values']) || typeof s.code !== 'string' || !isObj(s.values)) fail('file-fields', 'The statement is malformed.');
  if (f.stamp !== null) {
    const s = f.stamp;
    if (!isObj(s) || !(keysAre(s, ['alg', 'token', 'time', 'root', 'rootSha256']) || keysAre(s, ['alg', 'token', 'time', 'root', 'rootSha256', 'revocation'])) || s.alg !== 'SHA-512' || typeof s.token !== 'string' || typeof s.time !== 'string'
      || !(s.root === null || typeof s.root === 'string') || !(s.root === null ? s.rootSha256 === null : typeof s.rootSha256 === 'string' && HEX(64).test(s.rootSha256)))
      fail('file-fields', 'The stamp is malformed.');
    fromBase64(s.token); if (s.root !== null) fromBase64(s.root);
    if (has(s, 'revocation')) {   /* task 7: optional; only beside a root, as sealFile makes it */
      const v = s.revocation;
      if (s.root === null || !Array.isArray(v) || !v.length || v.length > MAX_REVOCATION_ITEMS
        || !v.every(x => isObj(x) && keysAre(x, ['kind', 'data']) && REVOCATION_KINDS.includes(x.kind) && typeof x.data === 'string')) fail('file-fields', 'The revocation data are malformed.');
      for (const x of v) fromBase64(x.data);
    }
  }
  checkRecordShape(f.record);
  canonicalText(f);   /* every value in the file has a canonical form (review task 5, finding 1) */
}

/* ---------- verifyFile ---------- */
const CHAIN_CODES = new Set(['no-trust-anchors', 'bad-trust-anchor', 'untrusted', 'chain-broken', 'not-a-ca', 'path-too-long', 'not-valid-at-time', 'not-for-timestamping', 'unsupported-critical-extension']);
/* One token against one fingerprint: { token: 'matches'|'other-record'|'invalid', root: 'verified'|'not-given'|
   'untrusted', time, anchorIndex, chainRoot (DER), code }. Checked first without roots (is it for this fingerprint,
   is its signature sound), then with roots (who signed it). Never uses a root taken from the file as trusted. */
async function tokenAgainst(tokenB64, sha512, roots) {
  const reply = asReply(fromBase64(tokenB64)), hash = hexBytes(sha512);
  let r;
  try { r = await readResponse(reply, { hash, alg: 'SHA-512', roots: false }); }
  catch (e) { if (!(e instanceof SealError)) throw e; return { token: e.code === 'imprint-mismatch' ? 'other-record' : 'invalid', root: 'not-checked', code: e.code }; }
  const out = { token: 'matches', root: 'not-given', time: r.time, timeMs: r.timeMs, anchorIndex: null, chainRoot: null, chain: null, code: null };
  if (roots && roots !== false) {
    try { const t = await readResponse(reply, { hash, alg: 'SHA-512', roots }); out.root = 'verified'; out.anchorIndex = t.anchorIndex; out.chain = t.chain; out.chainRoot = t.chain[t.chain.length - 1]; }
    catch (e) { if (!(e instanceof SealError)) throw e; out.root = 'untrusted'; out.code = e.code; if (!CHAIN_CODES.has(e.code)) { out.token = 'invalid'; } }
  }
  return out;
}

/* verifyFile(file, opts): file is the sealed file, as JSON text or as the parsed object. opts: roots (DER list of
   trusted roots, from Tally's service list; omit to check the signature only), plan (the sealed plan file, text or
   object, to check a data seal against), expectSha256 (a fingerprint the person holds from elsewhere: a printout,
   a deposit), expectId (the record ID as the person typed or pasted it from the stamp: any case, spaces or dashes,
   O for 0, I or L for 1), keyList (a newer key list of the signer, version 3: check 10), revocations (revocation notes
   given by the person, version 3). Never throws on a bad file: returns what holds. checks.signature: 'verified' |
   'invalid' (S8 checks 1 to 5: level 'changed') | 'not-applicable' (versions 1 and 2); checks.signer: 'listed' |
   'refused' (checks 6 to 14: level 'changed', ok is false, question 1 is refused) | 'not-checked' | 'not-applicable'.
   Result: { ok, level, checks: { shape, record, id, token, root, storedRoot, statement, plan, planToken, expected, expectedId },
   messages: [{ code, values }], time, anchorIndex, notChecked, planFile }.
   level: 'unreadable' | 'changed' (something does not hold) | 'local' (no outside timestamp: the fingerprint is the
   file's own, so a careful forger could recompute it) | 'stamped' (a sound token for this record, signer not checked
   against a trusted root) | 'verified' (and its signer chains to one of the given roots). */
export async function verifyFile(file, opts) {
  opts = opts || {};
  try { return await verifyInner(file, opts); }
  catch (e) {   /* review task 5, finding 1: whatever a hostile file reaches after the shape check is 'unreadable', never a throw */
    if (!(e instanceof SealError) || e.code === 'no-webcrypto') throw e;
    return unreadable(e.code);
  }
}
const unreadable = reason => ({ ok: false, level: 'unreadable', checks: { shape: 'fail' }, messages: [{ code: 'file-unreadable', values: { reason } }], failed: ['shape'], time: null, anchorIndex: null, notChecked: [], planFile: null });
async function verifyInner(file, opts) {
  const checks = { shape: 'not-checked', record: 'not-checked', id: 'not-checked', token: 'not-checked', root: 'not-checked', storedRoot: 'not-checked',
    revocation: 'not-checked', statement: 'not-checked', plan: 'not-applicable', planToken: 'not-applicable', planOrder: 'not-applicable', expected: 'not-given', expectedId: 'not-given',
    signature: 'not-checked', signer: 'not-checked' };
  const messages = [], say = (code, values = {}) => messages.push({ code, values });
  const done = (level, extra = {}) => {
    const failed = Object.entries(checks).filter(([, v]) => FAILS.has(v)).map(([k]) => k);
    /* S8 checks 6 to 14: a refused signer makes the level 'changed', so no headline says "unchanged" (review of
       seal build 2, finding 1); the report's headline then says it is the signer that did not pass */
    if (checks.signer === 'refused') failed.push('signer');
    const lvl = failed.length === 0 && level !== 'unreadable' ? level : level === 'unreadable' ? level : 'changed';
    const ok = failed.length === 0 && level !== 'unreadable';
    return { ok, level: lvl, checks, messages, failed, time: null, anchorIndex: null, notChecked: [], planFile: null, ...extra };
  };
  let f;
  try { f = typeof file === 'string' ? parseFileText(file) : plain(file); checkFileShape(f); checks.shape = 'pass'; }
  catch (e) { checks.shape = 'fail'; say('file-unreadable', { reason: e instanceof SealError ? e.code : 'bad-file' }); return done('unreadable'); }   /* any error, e.g. a throwing getter (review finding 3) */
  const r = f.record;

  /* the record against its stored fingerprint */
  const fp = await fingerprint(r);
  checks.record = fp.sha256 === f.fingerprint.sha256 && fp.sha512 === f.fingerprint.sha512 && fp.bytes === f.fingerprint.bytes ? 'unchanged' : 'changed';
  if (checks.record === 'changed') say('record-changed', { stored: f.fingerprint.sha256, now: fp.sha256 });
  /* a data record's value statuses, as sealed (format 2), said only of a record that matches its fingerprint */
  else if (r.kind === 'tally-data') {
    if (r.format === RECORD_FORMAT) say('value-status-not-recorded');
    else if (r.values.length === 0) say('no-value-status');
    else say('values-with-status', valueCounts(r.values));
  }
  /* the ID: its code from the recomputed fingerprint, its date and serial from the record */
  const pid = parseRecordId(f.id);   /* a version 1 file has a form 1 ID, a version 2 file a form 2 ID; never mixed */
  checks.id = pid && pid.form === Math.min(f.version, 2) && codeOf(pid, fp.sha256) && pid.date === r.date && pid.serial === r.serial ? 'matches' : 'differs';
  if (checks.id === 'matches' && f.version === 1) say('short-id', { id: f.id });   /* an old 40-bit ID: shown, not hidden */
  if (checks.id === 'differs') say('id-differs', { id: f.id, expected: recordId(r.date, r.serial, recordCode(fp.sha256)) });
  /* an ID the person holds from elsewhere (the printed stamp, a QR code, a paper), as typed: it must be the ID this
     record makes, not merely the file's stored ID. A version 1 file's short ID is compared exactly. */
  if (opts.expectId !== undefined) {
    const own = recordId(r.date, r.serial, recordCode(fp.sha256, f.version === 1 ? SHORT_CODE_LENGTH : CODE_LENGTH));
    const typed = f.version === 1 ? (typeof opts.expectId === 'string' ? opts.expectId.trim().toUpperCase() : null) : normaliseRecordId(opts.expectId);
    checks.expectedId = typed !== null && typed === own ? 'matches' : 'differs';
    if (checks.expectedId === 'differs') say('expected-id-differs', { expected: typeof opts.expectId === 'string' ? opts.expectId.slice(0, 200) : '', now: own });
  }
  if (opts.expectSha256 !== undefined) {
    checks.expected = typeof opts.expectSha256 === 'string' && opts.expectSha256.toLowerCase() === fp.sha256 ? 'matches' : 'differs';
    if (checks.expected === 'differs') say('expected-differs', { expected: String(opts.expectSha256), now: fp.sha256 });
  }

  /* version 3: the person's signature (S8 checks 1 to 5); versions 1 and 2 name no signer */
  if (f.version !== 3) { checks.signature = 'not-applicable'; checks.signer = 'not-applicable'; say('no-personal-key'); }
  else {
    const code = await signatureCode(f, fp);
    checks.signature = code ? 'invalid' : 'verified';
    if (code) say(code, code === 'sig-alg-unknown' ? { alg: String(f.signature.alg).slice(0, 64) } : {});
  }
  /* the token, against the recomputed fingerprint (not the stored one); for version 3, against the recomputed body */
  const imprint = f.version === 3 ? await bodyImprint({ ...f, fingerprint: fp }) : fp.sha512;
  let level = 'local', time = null, timeMs = null, anchorIndex = null, notChecked = [];
  if (f.stamp === null) {
    checks.token = 'none'; checks.root = 'none'; checks.storedRoot = 'none'; checks.revocation = 'none';
    say('no-outside-timestamp'); say('self-consistent-only');
  } else {
    const t = await tokenAgainst(f.stamp.token, imprint, opts.roots);
    checks.token = t.token; checks.root = t.root;
    if (t.token === 'other-record') say('token-other-record');
    else if (t.token === 'invalid') say('token-invalid', { reason: t.code });
    else {
      time = t.time; timeMs = t.timeMs;
      if (f.stamp.time !== t.time) { checks.token = 'time-differs'; say('stamp-time-differs', { stored: f.stamp.time, token: t.time }); }
      if (t.time.slice(0, 10) < r.date) { checks.token = 'before-date'; say('stamp-before-date', { date: r.date, time: t.time }); }
      else if (t.time.slice(0, 10) > r.date) say('stamped-later', { date: r.date, time: t.time });
      if (t.root === 'verified') { level = 'verified'; anchorIndex = t.anchorIndex; notChecked = CHAIN_NOT; say('verified-against-root', { root: toHex(await digest('SHA-256', t.chainRoot)), index: t.anchorIndex }); }
      else { level = 'stamped'; notChecked = NOT_CHECKED; say(t.root === 'untrusted' ? 'root-untrusted' : 'root-not-given', t.code ? { reason: t.code } : {}); }
      /* the root the file says it was verified against: is it really the end of this token's chain? (a check of the
         file's claim, not trust: a verifying person passes their own roots) */
      if (f.stamp.root === null) checks.storedRoot = 'none';
      else {
        const rootDer = fromBase64(f.stamp.root), rootHash = toHex(await digest('SHA-256', rootDer));
        const s = rootHash === f.stamp.rootSha256 ? await tokenAgainst(f.stamp.token, imprint, [rootDer]) : { root: 'untrusted' };
        checks.storedRoot = s.root === 'verified' ? 'consistent' : 'inconsistent';
        if (checks.storedRoot === 'inconsistent') say('stored-root-inconsistent');
        else if (t.root === 'verified' && !same(t.chainRoot, rootDer)) say('root-differs-from-stored', { stored: rootHash });
      }
      /* revocation (task 7): only by data stored with the seal, only on a chain to the caller's own root */
      const rev = await revocationOf(f.stamp, t);
      checks.revocation = rev.check; say(rev.code, rev.values);
      if (rev.check === 'not-revoked') notChecked = notChecked.filter(c => c !== 'revocation');
    }
  }
  /* version 3: who signed (S8 checks 6 to 14), only once the signature itself holds */
  if (f.version === 3) {
    notChecked = [...notChecked, ...KEY_NOT_CHECKED];
    if (checks.signature === 'verified') {
      /* the seal's time counts for checks 11, 13 and 14 only when its signer chains to a root the caller gave: a
         token that is merely sound could be made by anyone (review of 19 November 2026, finding 1) */
      const seal = checks.token === 'matches' && checks.root === 'verified' ? { time, timeMs } : { time: null, timeMs: null };
      const idn = await identityOf(f, opts, seal);
      checks.signer = idn.code ? 'refused' : 'listed';
      if (idn.code) say(idn.code, idn.values);
      else {
        say('signed-by-key', { keyId: f.signature.keyId, signer: f.signature.signer });
        if (idn.state.unstamped) say('key-dates-own');
      }
      for (const w of idn.warnings) say(w.code, w.values);
    }
  }
  /* the statement: exactly what the file's own fields support, no more */
  let expectStatement = null;
  try { expectStatement = canonicalText(statementFor(r, f.stamp, f.version === 3 ? f.signature : undefined)); } catch { /* malformed: differs */ }
  checks.statement = expectStatement !== null && canonicalText(f.statement) === expectStatement ? 'matches' : 'differs';
  if (checks.statement === 'differs') say('statement-differs');

  /* a data seal: the plan it names */
  let planFile = null;
  if (r.kind === 'tally-data') {
    const p = r.plan;
    /* the plan file first, when given: a version 3 plan's token dates the plan's body, not its record, so the token
       the data record holds is checked against stampImprint of the plan that matches it (security round 2, finding 2) */
    let planImprint = null;
    if (opts.plan === undefined) { checks.plan = 'not-given'; say('plan-not-given', { plan: p.id }); }
    else {
      planFile = await verifyFile(opts.plan, { roots: opts.roots });
      let pf = null; try { pf = typeof opts.plan === 'string' ? parseFileText(opts.plan) : plain(opts.plan); } catch { /* reported by planFile */ }
      if (!planFile.ok || !pf || pf.record.kind !== 'tally-plan') { checks.plan = 'plan-file-fails'; say('plan-file-fails'); }
      else {
        const pfp = await fingerprint(pf.record);
        const tokenSame = p.token === null || (pf.stamp !== null && pf.stamp.token === p.token);
        checks.plan = p.sha256 === pfp.sha256 && p.sha512 === pfp.sha512 && p.id === pf.id && tokenSame ? 'matches' : 'differs';
        if (checks.plan === 'differs') say('plan-differs', { named: p.id, given: pf.id });
        else if (p.token === null && pf.stamp !== null) say('plan-stamped-after-data-seal');
        if (r.date < pf.record.date) { checks.plan = 'differs'; say('data-before-plan', { plan: pf.record.date, data: r.date }); }
        if (checks.plan === 'matches') planImprint = await stampImprint(pf);
      }
    }
    let planTime = null, planMs = null;
    if (p.token === null) { checks.planToken = 'none'; say('plan-not-timestamped-at-data-seal'); }
    else {
      const pt = await tokenAgainst(p.token, planImprint || p.sha512, opts.roots);
      if (pt.token === 'other-record' && planImprint === null && checks.plan !== 'plan-file-fails' && checks.plan !== 'differs') {
        /* not a version 1 or 2 plan's record: it may be a version 3 plan's body, which only the plan file shows */
        checks.planToken = 'not-checked'; say('plan-token-needs-plan', { plan: p.id });
      } else {
        checks.planToken = pt.token === 'matches' ? (pt.root === 'untrusted' ? 'untrusted' : pt.root === 'verified' ? 'verified' : 'matches') : pt.token;
        if (pt.token !== 'matches') say('plan-token-' + (pt.token === 'other-record' ? 'other-record' : 'invalid'), pt.code ? { reason: pt.code } : {});
        else { planTime = pt.time; planMs = pt.timeMs; }
      }
    }
    /* the data record holds the plan's token, so an honest data stamp is never earlier than the plan stamp; an earlier
       one means a backdating service or a clock set back, and the plan-before-data promise fails (finding 1) */
    checks.planOrder = planMs === null || timeMs === null ? 'not-checked' : timeMs < planMs ? 'later-than-data' : 'pass';
    if (checks.planOrder === 'later-than-data') say('data-stamped-before-plan', { plan: planTime, data: time });
    /* a plan with no checked timestamp may have been written after the data were seen: never the top level, and the
       report's headline says why (finding 3) */
    if (level === 'verified' && (checks.planToken === 'none' || checks.planToken === 'not-checked')) level = 'stamped';
  }
  return done(level, { time, anchorIndex, notChecked, planFile });
}
/* what a version 3 check cannot see: a withdrawal in a note the verifier was not given (S8) */
export const KEY_NOT_CHECKED = ['withdrawn-key'];
const FAILS = new Set(['fail', 'changed', 'differs', 'other-record', 'invalid', 'time-differs', 'before-date', 'untrusted', 'inconsistent', 'plan-file-fails', 'revoked', 'later-than-data']);
/* checks.revocation: 'not-revoked' (message 'not-revoked-by-stored-data': every certificate of the chain below the
   caller's root is covered by stored data saying good, current at the token's time), 'not-covered' (the message names
   the certificates not covered), 'not-checked' (no data stored; or the chain is not verified against a caller's root;
   or the signer is itself the root), 'revoked' and 'invalid' (both failures). README, "Revocation". */
async function revocationOf(stamp, t) {
  if (!stamp.revocation) return { check: 'not-checked', code: 'revocation-not-checked', values: { reason: 'no-data' } };
  if (t.root !== 'verified') return { check: 'not-checked', code: 'revocation-not-checked', values: { reason: 'chain-not-verified' } };
  try {
    const r = await checkRevocation(t.chain, stamp.revocation.map(x => ({ kind: x.kind, der: fromBase64(x.data) })), t.timeMs);
    if (r.status === 'not-revoked') return { check: 'not-revoked', code: 'not-revoked-by-stored-data', values: { certificates: r.certificates.length - 1 } };
    if (r.status === 'only-trusted-root') return { check: 'not-checked', code: 'revocation-not-checked', values: { reason: 'only-trusted-root' } };
    return { check: 'not-covered', code: 'revocation-not-covered', values: { certificates: r.notCovered } };
  } catch (e) {
    if (!(e instanceof SealError)) throw e;
    if (e.code === 'certificate-revoked') return { check: 'revoked', code: 'certificate-revoked', values: e.details };
    return { check: 'invalid', code: 'revocation-data-invalid', values: { reason: e.code } };
  }
}
