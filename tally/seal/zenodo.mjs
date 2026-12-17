/* Tally seal: the Zenodo witness (NOTES.md, "Seal verification, independent check and Zenodo witness
   specification", Part 3: V11 to V16, lines Z1 to Z5). The person deposits by hand in their own browser and their own
   Zenodo account; Tally only shows the steps, records an unsigned deposit note, plans the online check, and reads back
   the public answers the caller fetched after the person agreed. This module makes no network call, reads no clock
   (the caller passes nowMs) and holds no token. Every answer from Zenodo or DataCite is untrusted: size-capped,
   type-checked, and only dates set by their servers are used (choice C3). README.md, "Zenodo witness".
   MIT licence, Copyright (c) 2026 Daniel Brady. */
import { SealError, toHex, digest } from './seal.mjs';

/* ---------- Daniel's three open questions: each answer is a one-line change here ---------- */
/* 1. Where the Zenodo headline goes: 'under-headline' (the spec: directly under the V3 headline, before the summary)
      or 'after-lines' (after the check lines). Never folded into the V3 headline either way. */
export const ZENODO_HEADLINE_PLACEMENT = 'under-headline';
/* 2. May the installation code (inside every sealed record) be public? true (the spec): open or restricted access is
      offered, and step 1 says the code links deposits. false: only restricted access is offered (files hidden). */
export const ZENODO_INSTALLATION_CODE_PUBLIC = true;
/* 3. The licence step 6 names for open files: 'cc-by-4.0' (the spec) or 'cc0-1.0'. Words: seal.zenodo.licence.<id>. */
export const ZENODO_DEFAULT_LICENCE = 'cc-by-4.0';

export const ZENODO_HOST = 'zenodo.org', DATACITE_HOST = 'api.datacite.org';
export const ZENODO_UPLOAD_URL = 'https://zenodo.org/uploads/new';
export const NOTE_FORMAT = 'tally-zenodo-deposit', NOTE_VERSION = 1;
export const NOTE_FIELDS = ['format', 'version', 'seal', 'sealSha256', 'doi', 'recordId', 'recorded'];
export const MAX_NOTE = 4096;                       /* characters of a deposit note */
export const MAX_JSON = 2 * 1024 * 1024;            /* characters of one Zenodo or DataCite answer */
export const MAX_DEPOSITED_FILE = 16 * 1024 * 1024; /* bytes of the deposited sealed file (V14) */
export const RECENT_MS = 30 * 24 * 3600 * 1000;
const EARLIEST_MS = Date.UTC(2013, 0, 1);           /* Zenodo opened in 2013: an earlier server date is not read */
const LICENCES = ['cc-by-4.0', 'cc0-1.0'];
export const Z_IDS = ['Z1', 'Z2', 'Z3', 'Z4', 'Z5'];

/* every key this module can show; verdict.mjs adds them to LINE_KEYS so words.test.mjs checks them (V2 included) */
export const ZENODO_KEYS = [
  'seal.zenodo.offer.button', 'seal.zenodo.offer.text', 'seal.zenodo.copy',
  'seal.zenodo.step.1', 'seal.zenodo.step.1.dataTick', 'seal.zenodo.step.1.dataWarning',
  'seal.zenodo.contents.v3', 'seal.zenodo.contents.v1', 'seal.zenodo.contents.installation',
  'seal.zenodo.step.2', 'seal.zenodo.step.2.signIn', 'seal.zenodo.step.3', 'seal.zenodo.step.4', 'seal.zenodo.title', 'seal.zenodo.description',
  'seal.zenodo.step.5', 'seal.zenodo.step.5.open', 'seal.zenodo.step.5.restricted', 'seal.zenodo.step.5.restrictedOnly',
  'seal.zenodo.step.6', ...LICENCES.map(l => 'seal.zenodo.licence.' + l), 'seal.zenodo.step.7', 'seal.zenodo.doi.refused',
  'seal.zenodo.notice.name', 'seal.zenodo.notice.30days', 'seal.zenodo.notice.withdrawal',
  'seal.zenodo.note.notThisFile', 'seal.zenodo.online.prompt',
  'seal.zenodo.z1.passed', 'seal.zenodo.z1.failed.missing', 'seal.zenodo.z1.failed.deleted', 'seal.zenodo.z1.failed.otherDoi', 'seal.zenodo.z1.notChecked', 'seal.zenodo.z1.notChecked.unreadable',
  'seal.zenodo.z2.passed', 'seal.zenodo.z2.failed', 'seal.zenodo.z2.failed.noFile', 'seal.zenodo.z2.notChecked.restricted', 'seal.zenodo.z2.notChecked.noAnswer', 'seal.zenodo.z2.notChecked.tooLarge', 'seal.zenodo.z2.notChecked.redirect',
  'seal.zenodo.z3.passed', 'seal.zenodo.z3.failed',
  'seal.zenodo.z4.passed', 'seal.zenodo.z4.failed', 'seal.zenodo.z4.notChecked',
  'seal.zenodo.z5.passed', 'seal.zenodo.z5.failed', 'seal.zenodo.z5.failed.missing', 'seal.zenodo.z5.notChecked', 'seal.zenodo.z5.notChecked.unreadable',
  'seal.zenodo.extra.pubDate', 'seal.zenodo.extra.recent',
  'seal.zenodo.headline.passed', 'seal.zenodo.headline.failed', 'seal.zenodo.headline.incomplete', 'seal.zenodo.lines.heading',
];

/* ---------- escaping (verdict.mjs's rules, kept here so the two modules do not import each other) ---------- */
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ESC[c]);
const safeValues = values => {
  const o = {};
  if (values && typeof values === 'object') for (const k of Object.keys(values).slice(0, 32)) {
    const v = values[k];
    o[escapeHtml(k)] = typeof v === 'string' ? escapeHtml(v) : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
  }
  return o;
};
/* words, then the line: values escaped before tr(), and < > in the words themselves escaped after (a words file is not trusted) */
const escapeLine = s => s.replace(/&(?!(?:amp|lt|gt|quot|#39);)/g, '&amp;').replace(/[<>]/g, c => ESC[c]);
const words = tr => (key, values) => escapeLine(String(tr(key, safeValues(values))).trim());
const own = (o, k) => o !== null && typeof o === 'object' && !Array.isArray(o) && Object.prototype.hasOwnProperty.call(o, k);
const isObj = o => o !== null && typeof o === 'object' && !Array.isArray(o);
const needTr = (tr, fn) => { if (typeof tr !== 'function') throw new SealError('bad-input', fn + ' needs the page\'s tr function.'); };

/* ---------- V12 step 7: the DOI box ---------- */
const DOI_RE = /^10\.5281\/zenodo\.([1-9][0-9]{0,11})$/;
/* The DOI as pasted: '10.5281/zenodo.<digits>' or 'https://doi.org/10.5281/zenodo.<digits>' (leading and trailing
   white space trimmed; nothing else is changed). Returns { doi, recordId } or null. */
export function parseDoi(text) {
  if (typeof text !== 'string' || text.length > 200) return null;
  let s = text.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '');
  if (s.startsWith('https://doi.org/')) s = s.slice('https://doi.org/'.length);
  const m = DOI_RE.exec(s);
  return m ? { doi: s, recordId: m[1] } : null;
}

/* ---------- V13: the deposit note ---------- */
const HEX64 = /^[0-9a-f]{64}$/;
const ID_RE = /^TLY-[0-9A-Z-]{10,60}$/;
const RECORDED_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const isoSecond = ms => new Date(ms).toISOString().slice(0, 19) + 'Z';
const noteText = n => JSON.stringify({ format: NOTE_FORMAT, version: NOTE_VERSION, seal: n.seal, sealSha256: n.sealSha256, doi: n.doi, recordId: n.recordId, recorded: n.recorded }, null, 2) + '\n';
/* a note as readDepositNote returns it: canonical DOI, its number, a record ID and a SHA-256 */
const validNote = n => isObj(n) && typeof n.doi === 'string' && !!parseDoi(n.doi) && parseDoi(n.doi).doi === n.doi && parseDoi(n.doi).recordId === n.recordId
  && typeof n.seal === 'string' && ID_RE.test(n.seal) && typeof n.sealSha256 === 'string' && HEX64.test(n.sealSha256);
const bytesOf = file => (file instanceof Uint8Array ? file : typeof file === 'string' ? new TextEncoder().encode(file) : null);

/* The SHA-256 of the sealed file's bytes (a Uint8Array, or the file's text as UTF-8), as lower-case hex. */
export async function sealSha256Of(file) {
  const b = bytesOf(file);
  if (!b) throw new SealError('bad-input', 'sealSha256Of needs the sealed file\'s bytes or text.');
  return toHex(await digest('SHA-256', b));
}

/* depositNote({ seal, sealedFile, doi, nowMs }): the note's text (V13), unsigned, never inside the sealed file.
   seal: the record ID; sealedFile: the sealed file's bytes or text; doi: as pasted (parseDoi); nowMs: the time. */
export async function depositNote(o) {
  if (!isObj(o)) throw new SealError('bad-input', 'depositNote needs { seal, sealedFile, doi, nowMs }.');
  const d = parseDoi(o.doi);
  if (!d) throw new SealError('bad-doi', 'The DOI must be 10.5281/zenodo.<digits>.');
  if (typeof o.seal !== 'string' || !ID_RE.test(o.seal)) throw new SealError('bad-input', 'seal must be the record ID.');
  if (!Number.isFinite(o.nowMs) || o.nowMs < EARLIEST_MS) throw new SealError('bad-input', 'nowMs must be the time of recording.');
  return noteText({ seal: o.seal, sealSha256: await sealSha256Of(o.sealedFile), doi: d.doi, recordId: d.recordId, recorded: isoSecond(o.nowMs) });
}

/* readDepositNote(text, sealedFile, sealId): { ok: true, note } or { ok: false }. A note is accepted only when it is
   exactly what depositNote writes (so a repeated, unknown, missing or re-typed field is refused), its DOI is a Zenodo
   DOI whose number is recordId, and seal and sealSha256 are this sealed file's. Never throws on a bad note. */
export async function readDepositNote(text, sealedFile, sealId) {
  const no = { ok: false };
  if (typeof text !== 'string' || text.length > MAX_NOTE) return no;
  let n;
  try { n = JSON.parse(text); } catch { return no; }
  if (!isObj(n) || Object.keys(n).length !== NOTE_FIELDS.length || !NOTE_FIELDS.every(k => own(n, k))) return no;
  if (n.format !== NOTE_FORMAT || n.version !== NOTE_VERSION || typeof n.seal !== 'string' || !ID_RE.test(n.seal)) return no;
  if (typeof n.sealSha256 !== 'string' || !HEX64.test(n.sealSha256) || typeof n.recorded !== 'string' || !RECORDED_RE.test(n.recorded)) return no;
  const rec = Date.parse(n.recorded);
  if (!Number.isFinite(rec) || isoSecond(rec) !== n.recorded) return no;
  const d = typeof n.doi === 'string' ? parseDoi(n.doi) : null;
  if (!d || d.doi !== n.doi || n.recordId !== d.recordId) return no;
  if (noteText(n) !== text && noteText(n) !== text + '\n') return no;   /* byte for byte as written (a final newline may be lost) */
  if (typeof sealId !== 'string' || n.seal !== sealId) return no;
  const b = bytesOf(sealedFile);
  if (!b || toHex(await digest('SHA-256', b)) !== n.sealSha256) return no;
  return { ok: true, note: { seal: n.seal, sealSha256: n.sealSha256, doi: n.doi, recordId: n.recordId, recorded: n.recorded } };
}

/* ---------- V11, V12 and V15: the offer and the steps Tally shows ---------- */
/* depositSteps({ id, date, sealSha256, sha256, version }, tr): every word of the deposit dialog, escaped. id: record
   ID; date: the seal's date; sealSha256: of the sealed file; sha256: the record fingerprint; version: 1, 2 or 3.
   Returns { offer: { button, text }, uploadUrl, title, description, steps: [{ n, text, extra: [..], copy? }],
   dataTick: { label, warning, checked: false }, notices: [..], doiRefused, licence, accessChoices }. */
export function depositSteps(info, tr) {
  needTr(tr, 'depositSteps');
  const i = isObj(info) ? info : {};
  const t = words(tr);
  const str = v => (typeof v === 'string' ? v : '');
  const title = t('seal.zenodo.title', { id: str(i.id) });
  const description = t('seal.zenodo.description', { date: str(i.date), sealSha256: str(i.sealSha256), sha256: str(i.sha256) });
  const copy = t('seal.zenodo.copy');
  const licence = LICENCES.includes(ZENODO_DEFAULT_LICENCE) ? ZENODO_DEFAULT_LICENCE : 'cc-by-4.0';
  const contents = [t(i.version === 3 ? 'seal.zenodo.contents.v3' : 'seal.zenodo.contents.v1'), t('seal.zenodo.contents.installation')];
  const access = ZENODO_INSTALLATION_CODE_PUBLIC ? [t('seal.zenodo.step.5.open'), t('seal.zenodo.step.5.restricted')] : [t('seal.zenodo.step.5.restrictedOnly')];
  return {
    offer: { button: t('seal.zenodo.offer.button'), text: t('seal.zenodo.offer.text') },
    uploadUrl: ZENODO_UPLOAD_URL, title, description, licence, accessChoices: ZENODO_INSTALLATION_CODE_PUBLIC ? ['open', 'restricted'] : ['restricted'],
    dataTick: { label: t('seal.zenodo.step.1.dataTick'), warning: t('seal.zenodo.step.1.dataWarning'), checked: false },
    steps: [
      { n: 1, text: t('seal.zenodo.step.1'), extra: contents },
      { n: 2, text: t('seal.zenodo.step.2'), extra: [t('seal.zenodo.step.2.signIn')], link: ZENODO_UPLOAD_URL },
      { n: 3, text: t('seal.zenodo.step.3'), extra: [] },
      { n: 4, text: t('seal.zenodo.step.4'), extra: [], copy: [{ button: copy, value: title }, { button: copy, value: description }] },
      { n: 5, text: t('seal.zenodo.step.5'), extra: access },
      { n: 6, text: t('seal.zenodo.step.6', { licence: String(tr('seal.zenodo.licence.' + licence, {})) }), extra: [] },
      { n: 7, text: t('seal.zenodo.step.7'), extra: [] },
    ],
    notices: [t('seal.zenodo.notice.name'), t('seal.zenodo.notice.30days'), t('seal.zenodo.notice.withdrawal')],
    doiRefused: t('seal.zenodo.doi.refused'),
  };
}

/* ---------- V14: the plan of the online check (the caller fetches; nothing but the record number and DOI is sent) ---------- */
const GET = (name, host, url, maxBytes) => ({ name, host, url, method: 'GET', body: null, credentials: 'omit', maxBytes });
export const sealedFileName = id => id + '.tally-seal.json';
/* zenodoPlan(note, tr): the question to ask and the first two GETs. note: readDepositNote's note. */
export function zenodoPlan(note, tr) {
  needTr(tr, 'zenodoPlan');
  if (!validNote(note)) throw new SealError('bad-input', 'zenodoPlan needs a note from readDepositNote.');
  return {
    hosts: [ZENODO_HOST, DATACITE_HOST],
    prompt: words(tr)('seal.zenodo.online.prompt', { recordId: note.recordId, doi: note.doi }),
    requests: [GET('record', ZENODO_HOST, 'https://zenodo.org/api/records/' + note.recordId, MAX_JSON),
      GET('datacite', DATACITE_HOST, 'https://api.datacite.org/dois/' + note.doi, MAX_JSON)],
  };
}
/* zenodoFilePlan(note, recordAnswer): after the record answer, the GETs for the file list and the deposited sealed
   file: [] when the files are not open, the file is missing, or it is over 16 MB (it is then never downloaded).
   The download address is built here from the record number and the file name, never taken from the answer. */
export function zenodoFilePlan(note, recordAnswer) {
  if (!validNote(note)) return [];
  const r = readAnswer(recordAnswer, ZENODO_HOST, parseRecord);
  if (r.kind !== 'ok' || !r.value.open || String(r.value.id) !== note.recordId) return [];
  const name = sealedFileName(note.seal), f = r.value.files.find(x => x.key === name);
  if (!f || f.size > MAX_DEPOSITED_FILE) return [];
  const base = 'https://zenodo.org/api/records/' + note.recordId + '/files';
  return [GET('files', ZENODO_HOST, base, MAX_JSON), GET('file', ZENODO_HOST, base + '/' + encodeURIComponent(name) + '/content', MAX_DEPOSITED_FILE)];
}

/* ---------- reading the answers (untrusted) ---------- */
/* An answer the caller fetched: { status, url (the final address, after any redirect), text } for JSON, or
   { status, url, bytes } for the file; { error: true } when nothing came back. */
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;
/* a server date: ISO 8601 with a zone, a real calendar date, from 2013 on; ms or NaN */
export function serverDate(s) {
  if (typeof s !== 'string' || s.length > 40) return NaN;
  const m = DATE_RE.exec(s);
  if (!m) return NaN;
  const [y, mo, d, h, mi, se] = m.slice(1, 7).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || se > 59) return NaN;
  const ms = Date.parse(s);
  const base = Date.UTC(y, mo - 1, d);
  if (!Number.isFinite(ms) || new Date(base).getUTCDate() !== d || ms < EARLIEST_MS) return NaN;
  return ms;
}
const showDate = ms => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const hostOf = url => { try { const u = new URL(url); return u.protocol === 'https:' && !u.username && !u.password && !u.port ? u.hostname.toLowerCase() : null; } catch { return null; } };
function parseJson(text) {
  if (typeof text !== 'string' || text.length > MAX_JSON) return undefined;
  try { return JSON.parse(text); } catch { return undefined; }
}
/* the Zenodo record (GET /api/records/{id}): only the fields used, each type-checked */
function parseRecord(text) {
  const j = parseJson(text);
  if (!isObj(j)) return null;
  const id = typeof j.id === 'number' && Number.isSafeInteger(j.id) && j.id > 0 ? String(j.id) : typeof j.id === 'string' && /^[1-9][0-9]{0,11}$/.test(j.id) ? j.id : null;
  const created = serverDate(j.created), updated = serverDate(j.updated);
  const md = own(j, 'metadata') && isObj(j.metadata) ? j.metadata : null;
  if (!id || typeof j.doi !== 'string' || j.doi.length > 200 || !Number.isFinite(created) || !Number.isFinite(updated) || !md) return null;
  const description = own(md, 'description') ? md.description : '';
  if (typeof description !== 'string' || description.length > MAX_JSON) return null;
  const pd = own(md, 'publication_date') && typeof md.publication_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(md.publication_date) ? md.publication_date : null;
  const open = own(md, 'access_right') && md.access_right === 'open';
  const files = [];
  if (own(j, 'files')) {
    if (!Array.isArray(j.files) || j.files.length > 1000) return null;
    for (const f of j.files) {
      if (!isObj(f) || typeof f.key !== 'string' || f.key.length > 1000 || typeof f.size !== 'number' || !Number.isSafeInteger(f.size) || f.size < 0) return null;
      files.push({ key: f.key, size: f.size });
    }
  }
  return { id, doi: j.doi, created, updated, description, pd, open, files };
}
/* the file list (GET /api/records/{id}/files): entries with key, created and updated */
function parseFiles(text) {
  const j = parseJson(text);
  if (!isObj(j) || !Array.isArray(j.entries) || j.entries.length > 1000) return null;
  const out = [];
  for (const e of j.entries) {
    if (!isObj(e) || typeof e.key !== 'string' || e.key.length > 1000) return null;
    const c = serverDate(e.created), u = serverDate(e.updated);
    if (!Number.isFinite(c) || !Number.isFinite(u)) return null;
    out.push({ key: e.key, created: c, updated: u });
  }
  return out;
}
/* DataCite (GET /dois/{doi}): data.attributes.doi, url and registered */
function parseDataCite(text) {
  const j = parseJson(text);
  const a = isObj(j) && isObj(j.data) && isObj(j.data.attributes) ? j.data.attributes : null;
  if (!a || typeof a.doi !== 'string' || a.doi.length > 200 || typeof a.url !== 'string' || a.url.length > 2000) return null;
  return { doi: a.doi, url: a.url, registered: serverDate(a.registered) };
}
/* { kind: 'none' | 'other-host' | 'status', status } or { kind: 'ok', value } or { kind: 'unreadable' } */
function readAnswer(a, host, parse) {
  if (!isObj(a) || a.error || !Number.isInteger(a.status)) return { kind: 'none' };
  if (hostOf(a.url) !== host) return { kind: 'other-host' };
  if (a.status !== 200) return { kind: 'status', status: a.status };
  const value = parse(a.text);
  return value ? { kind: 'ok', value } : { kind: 'unreadable' };
}
const sameDoi = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const sameBytes = (a, b) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

/* ---------- V14: lines Z1 to Z5 from the answers ---------- */
const P = 'passed', F = 'failed', N = 'notChecked';
const L = (status, key, values = {}) => ({ status, key, values });

/* zenodoLines(input, tr): one deposit's lines and its own headline. input: { note (readDepositNote's), sealedFile
   (bytes or text), stamped (the seal has an outside timestamp), line7 ('passed' | 'failed' | 'notChecked'), stampMs
   (the timestamp's time), nowMs, answers: { record, files, file, datacite } }. Returns { doi, headline: { text,
   detail }, lines: [{ id, status, statusText, text }], extras: [text], text } (a promise). Never changes the V3
   headline. Throws when the note is not this sealed file's (sealSha256 is recomputed from sealedFile). */
export async function zenodoLines(input, tr) {
  needTr(tr, 'zenodoLines');
  const t = words(tr);
  const o = isObj(input) ? input : {};
  const note = o.note;
  if (!validNote(note)) throw new SealError('bad-input', 'zenodoLines needs a note from readDepositNote.');
  if (!Number.isFinite(o.nowMs)) throw new SealError('bad-input', 'zenodoLines needs nowMs, the time of the check.');
  const ans = isObj(o.answers) ? o.answers : {};
  const sealed = bytesOf(o.sealedFile);
  if (!sealed || toHex(await digest('SHA-256', sealed)) !== note.sealSha256) throw new SealError('bad-input', 'zenodoLines: the note is not this sealed file\'s (readDepositNote).');
  const { doi, recordId } = note, name = sealedFileName(note.seal), extras = [];
  const tooNew = ms => ms > o.nowMs + 24 * 3600 * 1000;   /* a server date in the future is not read */

  /* Z1 */
  let z1, rec = null;
  const r = readAnswer(ans.record, ZENODO_HOST, parseRecord);
  if (r.kind === 'none' || r.kind === 'other-host' || (r.kind === 'status' && r.status !== 404 && r.status !== 410)) z1 = L(N, 'seal.zenodo.z1.notChecked');
  else if (r.kind === 'status') z1 = L(F, r.status === 404 ? 'seal.zenodo.z1.failed.missing' : 'seal.zenodo.z1.failed.deleted', { doi });
  else if (r.kind === 'unreadable' || tooNew(r.value.created) || tooNew(r.value.updated)) z1 = L(N, 'seal.zenodo.z1.notChecked.unreadable');
  else if (!sameDoi(r.value.doi, doi) || r.value.id !== recordId) z1 = L(F, 'seal.zenodo.z1.failed.otherDoi', { recordId });
  else { rec = r.value; z1 = L(P, 'seal.zenodo.z1.passed', { doi, created: showDate(rec.created) }); }
  const metaMs = rec ? Math.max(rec.created, rec.updated) : NaN;

  /* Z2 (open files only) */
  let z2, fileMs = NaN;
  if (!rec) z2 = null;
  else if (!rec.open) z2 = L(N, 'seal.zenodo.z2.notChecked.restricted');
  else {
    const entry = rec.files.find(x => x.key === name);
    const fl = readAnswer(ans.files, ZENODO_HOST, parseFiles);
    const fe = fl.kind === 'ok' ? fl.value.find(x => x.key === name) : null;
    const fa = ans.file;
    if (!entry) z2 = L(F, 'seal.zenodo.z2.failed.noFile', { name });
    else if (entry.size > MAX_DEPOSITED_FILE) z2 = L(N, 'seal.zenodo.z2.notChecked.tooLarge');
    else if (isObj(fa) && !fa.error && Number.isInteger(fa.status) && hostOf(fa.url) !== ZENODO_HOST) z2 = L(N, 'seal.zenodo.z2.notChecked.redirect');
    else if (!fe || tooNew(fe.created) || tooNew(fe.updated) || !sealed || !isObj(fa) || fa.error || fa.status !== 200 || !(fa.bytes instanceof Uint8Array)) z2 = L(N, 'seal.zenodo.z2.notChecked.noAnswer');
    else if (fa.bytes.length > MAX_DEPOSITED_FILE) z2 = L(N, 'seal.zenodo.z2.notChecked.tooLarge');
    else if (!sameBytes(fa.bytes, sealed)) z2 = L(F, 'seal.zenodo.z2.failed');
    else { fileMs = Math.max(fe.created, fe.updated, rec.created); z2 = L(P, 'seal.zenodo.z2.passed', { fileDate: showDate(fileMs) }); }
  }

  /* Z3: the description gives this sealed file's SHA-256 (as a whole 64-character word, any case) */
  let z3 = null;
  if (rec) {
    const desc = rec.description.toLowerCase(), hex = c => c !== undefined && /[0-9a-f]/.test(c);
    let found = false;
    for (let at = desc.indexOf(note.sealSha256); at >= 0 && !found; at = desc.indexOf(note.sealSha256, at + 1)) found = !hex(desc[at - 1]) && !hex(desc[at + 64]);
    z3 = found ? L(P, 'seal.zenodo.z3.passed', { metaDate: showDate(metaMs) }) : L(F, 'seal.zenodo.z3.failed');
  }

  /* Z4: Zenodo's date after the timestamp; the date of the line that passed (Z2, else Z3), never earlier than created */
  let z4 = null;
  if (rec) {
    const files = rec.open;
    if (!o.stamped) z4 = L(N, 'seal.zenodo.z4.notChecked');
    else if (o.line7 !== P) z4 = L(N, o.line7 === F ? 'seal.verify.dependsFailed' : 'seal.verify.dependsNotChecked', { i: 7 });
    else if (z2.status !== P && z3.status !== P) {
      const failedOne = files ? (z2.status === F ? 'Z2' : null) : 'Z3';
      const named = failedOne || (z3.status === F ? 'Z3' : 'Z2');
      const anyFailed = (named === 'Z2' ? z2 : z3).status === F;
      z4 = L(N, anyFailed ? 'seal.verify.dependsFailed' : 'seal.verify.dependsNotChecked', { i: named });
    } else if (!Number.isFinite(o.stampMs)) z4 = L(N, 'seal.verify.dependsNotChecked', { i: 7 });
    else {
      const witness = Math.max(rec.created, z2.status === P ? fileMs : metaMs);
      z4 = witness > o.stampMs ? L(P, 'seal.zenodo.z4.passed', { witnessDate: showDate(witness) }) : L(F, 'seal.zenodo.z4.failed');
    }
  }

  /* Z5: DataCite, independent of Z1 */
  let z5;
  const dc = readAnswer(ans.datacite, DATACITE_HOST, parseDataCite);
  if (dc.kind === 'none' || dc.kind === 'other-host' || (dc.kind === 'status' && dc.status !== 404)) z5 = L(N, 'seal.zenodo.z5.notChecked');
  else if (dc.kind === 'status') z5 = L(F, 'seal.zenodo.z5.failed.missing', { doi });
  else if (dc.kind === 'unreadable') z5 = L(N, 'seal.zenodo.z5.notChecked.unreadable');
  else if (!sameDoi(dc.value.doi, doi) || !ZENODO_RECORD_URLS(recordId).includes(dc.value.url)) z5 = L(F, 'seal.zenodo.z5.failed', { doi });
  else if (!Number.isFinite(dc.value.registered) || tooNew(dc.value.registered)) z5 = L(N, 'seal.zenodo.z5.notChecked.unreadable');
  else z5 = L(P, 'seal.zenodo.z5.passed', { registered: showDate(dc.value.registered) });

  /* V4: Z2 and Z3 depend on Z1 */
  const dep1 = z1.status === F ? L(N, 'seal.verify.dependsFailed', { i: 'Z1' }) : L(N, 'seal.verify.dependsNotChecked', { i: 'Z1' });
  const raw = [z1, z2 || dep1, z3 || dep1, z4 || dep1, z5];
  const lines = raw.map((l, k) => ({ id: Z_IDS[k], status: l.status, statusText: t('seal.verify.status.' + l.status), text: t(l.key, l.values) }));

  if (rec) {
    if (rec.pd && rec.pd !== new Date(rec.created).toISOString().slice(0, 10)) extras.push(t('seal.zenodo.extra.pubDate', { pd: rec.pd }));
    if (o.nowMs - rec.created < RECENT_MS) extras.push(t('seal.zenodo.extra.recent'));
  }
  const headline = zenodoHeadline(doi, lines, t);
  const text = [headline.text, ...(headline.detail ? [headline.detail] : []), ...lines.map(l => l.id + '. ' + l.statusText + ': ' + l.text), ...extras].join('\n') + '\n';
  return { doi: escapeHtml(doi), headline, lines, extras, text };
}
/* the record's address as DataCite holds it: Zenodo's form since October 2023, and the older /record/ form, which
   DataCite still holds for records made before then (the real record 7347925 has it; NOTES.md asks only for the first) */
const ZENODO_RECORD_URLS = id => ['https://zenodo.org/records/' + id, 'https://zenodo.org/record/' + id];

/* the Zenodo headline for one deposit: counts only, the first failed line beneath it; never a word of approval */
function zenodoHeadline(doi, lines, t) {
  const n = lines.length, k = lines.filter(l => l.status === F).length, p = lines.filter(l => l.status === P).length, q = n - k - p;
  const first = lines.find(l => l.status === F);
  if (k > 0) return { text: t('seal.zenodo.headline.failed', { doi, k, n }), detail: first.text };
  if (q > 0) return { text: t('seal.zenodo.headline.incomplete', { doi, p, n, q }), detail: null };
  return { text: t('seal.zenodo.headline.passed', { doi, n }), detail: null };
}
