/* Tally seal, task 9: one verdict for a sealed file, and the verification report a person reads.
   qualifiedFile(services, file, opts): is this sealed file stamped by a qualified service on the EU trusted list,
   with its chain not revoked by the data stored with the seal? Each part is reported on its own, with a code saying
   why it did not pass. verificationReport(result, tr): verifyFile's result (and optionally qualifiedFile's) as the
   lines of a report, every value from the file escaped for HTML. No clock read, no network call, no screen.
   README.md, "One verdict and the report". MIT licence, Copyright (c) 2026 Daniel Brady. */
import { SealError, fromHex, readResponse, internals, NOT_CHECKED as SEAL_NOT_CHECKED } from './seal.mjs';
import { verifyFile, parseFileText, asReply, fromBase64, stampImprint, KEY_NOT_CHECKED, SIGNATURE_CODES, IDENTITY_CODES } from './record.mjs';
import { qualifiedStamp } from './qualified.mjs';
import { checkRevocation, parseOcsp, parseCrl } from './revocation.mjs';
import { ZENODO_KEYS, ZENODO_HEADLINE_PLACEMENT, readDepositNote, zenodoLines } from './zenodo.mjs';

/* Part statuses. Only 'pass' counts as passed. 'not-checked', 'not-covered' and 'not-applicable' never do. */
export const PASS = 'pass', FAIL = 'fail', NOT_CHECKED = 'not-checked', NOT_COVERED = 'not-covered', NOT_APPLICABLE = 'not-applicable';
export const PARTS = ['file', 'plan', 'timestamp', 'qualified', 'revocation'];

const part = (status, reason = null, values = {}) => ({ status, reason, values });

/* services: the `services` from readTrustLists (trustlist.mjs). file: the sealed file, text or object. opts.plan: the
   sealed plan file, for a data seal; opts.roots, opts.keyList, opts.revocations (all passed to verifyFile).
   Returns { verdict, parts: { file, plan, timestamp, qualified, revocation }, service, time, file (verifyFile's result) }.
   Each part is { status, reason (a code, or null when it passed), values }.
   verdict: 'qualified' only when file, timestamp and qualified pass and revocation passes (every certificate below
   the listed service's certificate covered by stored data saying good at the stamp's time) or is not-applicable
   (the token's signer is itself the certificate the list names: its status on the list at that time is the check);
   'not-qualified' when any part failed; 'incomplete' when nothing failed but a part was not checked or not covered.
   Never throws on a bad file or bad stored data (a missing WebCrypto still throws, as verifyFile does). */
export async function qualifiedFile(services, file, opts = {}) {
  if (opts === null || typeof opts !== 'object') opts = {};   /* review task 9 round 2, polish 1 */
  const parts = { file: part(NOT_CHECKED, 'not-reached'), plan: part(NOT_CHECKED, 'not-reached'), timestamp: part(NOT_CHECKED, 'not-reached'), qualified: part(NOT_CHECKED, 'not-reached'), revocation: part(NOT_CHECKED, 'not-reached') };
  const out = extra => ({ verdict: verdictOf(parts), parts, service: null, time: null, file: null, ...extra });

  /* one copy of the file, read once: verifyFile and the checks below see exactly the same bytes */
  let text, f;
  try { text = typeof file === 'string' ? file : JSON.stringify(file); f = parseFileText(text); }
  catch (e) { if (e instanceof SealError && e.code === 'no-webcrypto') throw e; parts.file = part(FAIL, 'file-unreadable'); return out(); }
  const vo = {};
  for (const k of ['roots', 'plan', 'keyList', 'revocations']) if (opts[k] !== undefined) vo[k] = opts[k];   /* roots: the key's dates by a trusted time (finding 2) */
  const v = await verifyFile(text, vo);
  if (!v.ok) { parts.file = part(FAIL, v.level === 'unreadable' ? 'file-unreadable' : 'file-fails', { failed: [...v.failed] }); return out({ file: v }); }
  parts.file = part(PASS);
  parts.plan = await planPart(services, f, v, opts);

  if (v.checks.token === 'none') { parts.timestamp = part(NOT_CHECKED, 'no-outside-timestamp'); parts.qualified = part(NOT_CHECKED, 'no-outside-timestamp'); parts.revocation = part(NOT_CHECKED, 'no-outside-timestamp'); return out({ file: v }); }
  if (v.checks.token !== 'matches') { parts.timestamp = part(FAIL, 'token-' + v.checks.token); return out({ file: v }); }
  parts.timestamp = part(PASS, null, { time: v.time });

  if (!Array.isArray(services) || services.length === 0) {
    parts.qualified = part(NOT_CHECKED, 'no-trusted-list'); parts.revocation = part(NOT_CHECKED, 'no-qualified-chain');
    return out({ file: v, time: v.time });
  }
  let q;
  try {
    q = await qualifiedStamp(services, asReply(fromBase64(f.stamp.token)), { hash: fromHex(await stampImprint(f)), alg: 'SHA-512' });
  } catch (e) {
    if (!(e instanceof SealError) || e.code === 'no-webcrypto') throw e;
    parts.qualified = part(FAIL, 'stamp-unreadable', { code: e.code }); parts.revocation = part(NOT_CHECKED, 'no-qualified-chain');
    return out({ file: v, time: v.time });
  }
  if (!q.qualified || !q.stamp || !Array.isArray(q.stamp.chain)) {
    parts.qualified = part(FAIL, q.code === 'qualified' ? 'not-on-list' : q.code, { service: q.service, chainCode: q.chainCode });
    parts.revocation = part(NOT_CHECKED, 'no-qualified-chain');
    return out({ file: v, time: v.time });
  }
  if (q.time !== v.time) { parts.qualified = part(FAIL, 'time-differs'); parts.revocation = part(NOT_CHECKED, 'no-qualified-chain'); return out({ file: v, time: v.time }); }
  parts.qualified = part(PASS, null, { service: q.service, listIssued: q.listIssued });

  /* revocation: the stored data, against the chain that ends in the listed service's certificate */
  const chain = q.stamp.chain;
  if (chain.length === 1) parts.revocation = part(NOT_APPLICABLE, 'signer-is-listed-service');
  else if (!f.stamp.revocation) parts.revocation = part(NOT_CHECKED, 'no-data', { certificates: chain.length - 1 });
  else {
    try {
      const r = await checkRevocation(chain, f.stamp.revocation.map(x => ({ kind: x.kind, der: fromBase64(x.data) })), q.stamp.timeMs);
      if (r.status === 'not-revoked') parts.revocation = part(PASS, null, { certificates: chain.length - 1 });
      else if (r.status === 'only-trusted-root') parts.revocation = part(NOT_APPLICABLE, 'signer-is-listed-service');
      else parts.revocation = part(NOT_COVERED, 'not-covered', { certificates: [...r.notCovered] });
    } catch (e) {
      if (!(e instanceof SealError) || e.code === 'no-webcrypto') throw e;
      parts.revocation = e.code === 'certificate-revoked' ? part(FAIL, 'certificate-revoked', e.details || {}) : part(FAIL, 'revocation-data-invalid', { code: e.code });
    }
  }
  return out({ file: v, time: v.time, service: q.service });
}

/* A data seal is only as good as its plan (review task 9, finding 1): the plan part passes only when the plan file
   was given, matches the plan the data seal names, was stamped when the data were sealed, and is itself qualified. */
async function planPart(services, f, v, opts) {
  if (f.record.kind !== 'tally-data') return part(NOT_APPLICABLE, 'not-a-data-seal');
  if (v.checks.plan !== 'matches') return part(NOT_CHECKED, 'plan-not-given');
  if (f.record.plan.token === null) return part(NOT_CHECKED, 'plan-not-timestamped-at-data-seal');
  const pq = await qualifiedFile(services, opts.plan);
  if (pq.verdict === 'qualified') return part(PASS, null, { plan: f.record.plan.id, service: pq.service });
  return part(pq.verdict === 'not-qualified' ? FAIL : NOT_CHECKED, pq.verdict === 'not-qualified' ? 'plan-not-qualified' : 'plan-incomplete', { plan: f.record.plan.id });
}

export function verdictOf(parts) {
  if (!parts || typeof parts !== 'object' || !PARTS.every(k => parts[k] && typeof parts[k] === 'object')) return 'incomplete';
  const s = PARTS.map(k => parts[k].status);
  if (s.includes(FAIL)) return 'not-qualified';
  const ok = parts.file.status === PASS && (parts.plan.status === PASS || (parts.plan.status === NOT_APPLICABLE && parts.plan.reason === 'not-a-data-seal'))
    && parts.timestamp.status === PASS && parts.qualified.status === PASS
    && (parts.revocation.status === PASS || (parts.revocation.status === NOT_APPLICABLE && parts.revocation.reason === 'signer-is-listed-service'));
  return ok ? 'qualified' : 'incomplete';
}

/* ---------- the verification report (task 11: every code in words, five plain questions in order) ---------- */
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ESC[c]);
/* every value the report passes to tr(), escaped; nested lists and objects flattened to escaped text */
function safe(v, depth = 0) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return escapeHtml(v);
  if (typeof v === 'number' || typeof v === 'boolean') return escapeHtml(String(v));
  if (depth > 3) return '';
  if (Array.isArray(v)) return v.slice(0, 64).map(x => safe(x, depth + 1)).filter(x => typeof x === 'string').join(', ');
  return '';   /* a nested object never reaches a line (review task 11, polish 5) */
}
const safeValues = values => { const o = {}; if (values && typeof values === 'object') for (const k of Object.keys(values).slice(0, 32)) o[escapeHtml(k)] = safe(values[k]); return o; };
/* the line tr() returns, words included (a words file is not trusted either: security round 2, finding 5): every
   < and > escaped, and every & that does not already begin an entity escapeHtml makes, so values escaped before
   tr() are not escaped twice. An apostrophe in words is left as it is: lines are text, never an attribute. */
const escapeLine = s => s.replace(/&(?!(?:amp|lt|gt|quot|#39);)/g, '&amp;').replace(/[<>]/g, c => ESC[c]);
const own = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);

/* The keys the report uses: every one needs a translation in the words file of the page that shows the report. */
export const REPORT_KEYS = [
  'seal.report.title', 'seal.report.id', 'seal.report.kind', 'seal.report.date', 'seal.report.fingerprint',
  'seal.report.level.unreadable', 'seal.report.level.changed', 'seal.report.level.signer-refused', 'seal.report.level.local', 'seal.report.level.stamped', 'seal.report.level.verified', 'seal.report.level.plan-time-unproven',
  'seal.report.q.unchanged', 'seal.report.q.time', 'seal.report.q.qualified', 'seal.report.q.not-checked', 'seal.report.q.limit',
  'seal.report.unchanged.yes', 'seal.report.unchanged.signer-refused', 'seal.report.unchanged.local', 'seal.report.unchanged.unconfirmed', 'seal.report.unchanged.changed', 'seal.report.unchanged.fails', 'seal.report.unchanged.unreadable',
  'seal.report.time.authority', 'seal.report.time.verified', 'seal.report.time.stamped', 'seal.report.time.untrusted', 'seal.report.time.local',
  'seal.report.time.fails', 'seal.report.time.unknown',
  'seal.report.qualified.verdict.qualified', 'seal.report.qualified.verdict.not-qualified', 'seal.report.qualified.verdict.incomplete',
  'seal.report.qualified.not-asked', 'seal.report.qualified.mismatch', 'seal.report.qualified.list', 'seal.report.service', 'seal.report.part',
  'seal.report.not-checked.none', 'seal.report.not-checked.unreadable',
  'seal.report.passed', 'seal.report.failed', 'seal.report.not-checked', 'seal.report.item', 'seal.report.limit',
];
/* kinds of record, and the reasons verifyFile gives for not checking revocation (record.mjs, revocationOf) */
export const KINDS = ['tally-plan', 'tally-data'];
export const WHY_CODES = ['no-data', 'chain-not-verified', 'only-trusted-root'];
/* the checks verifyFile makes, and the question of the report each belongs to */
const CHECK_SECTION = { signature: 'unchanged', signer: 'unchanged', shape: 'unchanged', record: 'unchanged', id: 'unchanged', statement: 'unchanged', expected: 'unchanged', expectedId: 'unchanged', plan: 'unchanged',
  token: 'time', root: 'time', storedRoot: 'time', revocation: 'time', planToken: 'time', planOrder: 'time' };
const RESULTS = new Set(['not-applicable', 'pass', 'fail', 'not-checked', 'not-given', 'none', 'unchanged', 'changed', 'matches', 'differs', 'other-record', 'invalid', 'time-differs',
  'before-date', 'verified', 'untrusted', 'consistent', 'inconsistent', 'plan-file-fails', 'not-revoked', 'not-covered', 'revoked', 'listed', 'refused', 'later-than-data']);
/* check results that count as passed; FAILED is the same set record.mjs fails on. Anything else is "not checked". */
const PASSED = new Set(['pass', 'unchanged', 'matches', 'verified', 'consistent', 'not-revoked', 'listed']);
/* S8 checks 6 to 14: shown as failed and refuse question 1, but keep the level */
const REFUSED = 'refused';
const FAILED = new Set(['fail', 'changed', 'differs', 'other-record', 'invalid', 'time-differs', 'before-date', 'untrusted', 'inconsistent', 'plan-file-fails', 'revoked', 'later-than-data']);
/* each message verifyFile gives, by question; a message not listed here reads "an unrecognised note" under question 1 */
const MESSAGE_SECTION = {
  'file-unreadable': 'unchanged', 'record-changed': 'unchanged', 'id-differs': 'unchanged', 'short-id': 'unchanged', 'expected-differs': 'unchanged',
  'expected-id-differs': 'unchanged', 'statement-differs': 'unchanged', 'plan-file-fails': 'unchanged', 'plan-differs': 'unchanged',
  'plan-stamped-after-data-seal': 'unchanged', 'data-before-plan': 'unchanged',
  'token-other-record': 'time', 'token-invalid': 'time', 'stamp-time-differs': 'time', 'stamp-before-date': 'time', 'stamped-later': 'time',
  'verified-against-root': 'time', 'root-untrusted': 'time', 'stored-root-inconsistent': 'time', 'root-differs-from-stored': 'time',
  'not-revoked-by-stored-data': 'time', 'certificate-revoked': 'time', 'revocation-data-invalid': 'time', 'plan-token-other-record': 'time', 'plan-token-invalid': 'time', 'data-stamped-before-plan': 'time',
  'no-outside-timestamp': 'not-checked', 'self-consistent-only': 'not-checked', 'root-not-given': 'not-checked', 'revocation-not-checked': 'not-checked',
  'revocation-not-covered': 'not-checked', 'plan-not-given': 'not-checked', 'plan-not-timestamped-at-data-seal': 'not-checked', 'plan-token-needs-plan': 'not-checked',
  'no-personal-key': 'unchanged', 'signed-by-key': 'unchanged', 'key-dates-own': 'unchanged',
  'values-with-status': 'unchanged', 'no-value-status': 'unchanged', 'value-status-not-recorded': 'unchanged',
  ...Object.fromEntries([...SIGNATURE_CODES, ...IDENTITY_CODES].map(c => [c, 'unchanged'])),
};
export const MESSAGE_CODES = Object.keys(MESSAGE_SECTION);
const REASONS = new Set(['not-reached', 'file-unreadable', 'file-fails', 'not-a-data-seal', 'plan-not-given', 'plan-not-timestamped-at-data-seal', 'plan-not-qualified',
  'plan-incomplete', 'no-outside-timestamp', 'token-other-record', 'token-invalid', 'token-time-differs', 'token-before-date', 'no-trusted-list', 'no-qualified-chain',
  'stamp-unreadable', 'not-on-list', 'not-granted-at-time', 'not-yet-listed', 'time-differs', 'signer-is-listed-service', 'no-data', 'not-covered',
  'certificate-revoked', 'revocation-data-invalid']);
export const REASON_CODES = [...REASONS];
const STATUSES = new Set([PASS, FAIL, NOT_CHECKED, NOT_COVERED, NOT_APPLICABLE]);
const ITEMS = new Set([...SEAL_NOT_CHECKED, ...KEY_NOT_CHECKED]);

/* result: what verifyFile returned. tr(key, values): the page's translation function; values reach it escaped, and
   every part, status, reason, check, result, kind and item is first turned into words through tr itself, so no code
   reaches a line. opts.file: the sealed file (text or object) for the record ID, kind, date and fingerprint, read
   here only when the result says it could be read. opts.qualified: what qualifiedFile returned for the same file.
   Returns { title, answers, sections: [{ id, heading, lines }], text }. The sections answer, in order: is this record
   unchanged ('unchanged'); when was it sealed and who confirms the time ('time'); is that service a qualified one
   ('qualified'); what was not checked and why ('not-checked'); what the check does not prove ('limit'); after a first
   'summary'. answers: { unchanged: yes|local|unconfirmed|changed|fails|unreadable, time: verified|stamped|untrusted|local|fails|unknown,
   qualified: qualified|not-qualified|incomplete|not-asked } for the screen's marks; each is worked out here from the
   checks, never taken from the caller's level or verdict. Text is HTML-safe: values and inserted words are escaped. */
export function verificationReport(result, tr, opts = {}) {
  if (typeof tr !== 'function') throw new SealError('bad-input', 'verificationReport needs the page\'s tr function.');
  try { return reportInner(result, tr, opts); }
  catch (e) { if (e instanceof SealError) throw e; return reportInner(null, tr, {}); }   /* a hostile object (a throwing getter) reads as unreadable (review task 11, polish 4) */
}
function reportInner(result, tr, opts) {
  if (typeof tr !== 'function') throw new SealError('bad-input', 'verificationReport needs the page\'s tr function.');
  if (opts === null || typeof opts !== 'object') opts = {};
  const t = (key, values) => escapeLine(String(tr(key, safeValues(values))).trim());   /* values escaped before, words after (finding 5) */
  const w = key => String(tr(key, {}));   /* a word inserted into a line: escaped with the line by t() */
  const r = result && typeof result === 'object' ? result : {};
  const checks = r.checks && typeof r.checks === 'object' ? r.checks : {};
  const names = Object.keys(checks).slice(0, 32);
  const resultOf = k => (typeof checks[k] === 'string' && RESULTS.has(checks[k]) ? checks[k] : 'unknown');
  const anyFailed = names.some(k => FAILED.has(resultOf(k)));
  /* the level as the checks support it: a result whose level is better than its checks reads as the worse one */
  let level = ['unreadable', 'changed', 'local', 'stamped', 'verified'].includes(r.level) ? r.level : 'unreadable';
  if (level !== 'unreadable' && (checks.shape !== 'pass' || checks.record !== 'unchanged')) level = checks.shape === 'pass' ? 'changed' : 'unreadable';
  const refused = checks.signer === REFUSED;
  if (level !== 'unreadable' && (anyFailed || r.ok !== true || refused)) level = 'changed';   /* a refused signer is never a positive headline (review of seal build 2, finding 1) */
  if (level === 'verified' && !(checks.token === 'matches' && checks.root === 'verified')) level = 'changed';
  if (level === 'stamped' && checks.token !== 'matches') level = 'changed';
  if (level === 'local' && checks.token !== 'none') level = 'changed';

  let f = null;
  if (level !== 'unreadable' && opts.file !== undefined) { try { f = parseFileText(typeof opts.file === 'string' ? opts.file : JSON.stringify(opts.file)); } catch { f = null; } }
  const signerOnly = level === 'changed' && refused && !anyFailed && checks.record === 'unchanged';
  /* a data seal capped below verified because its plan's time is not shown to come first (record.mjs, finding 3) */
  const planUnproven = level === 'stamped' && (checks.planToken === 'none' || checks.planToken === 'not-checked');
  const summary = [t('seal.report.level.' + (signerOnly ? 'signer-refused' : planUnproven ? 'plan-time-unproven' : level))];
  if (f && f.record && typeof f.record === 'object') {
    summary.push(t('seal.report.id', { id: f.id }), t('seal.report.kind', { kind: w('seal.kind.' + (KINDS.includes(f.record.kind) ? f.record.kind : 'unknown')) }), t('seal.report.date', { date: f.record.date }));
    if (f.fingerprint) summary.push(t('seal.report.fingerprint', { sha256: f.fingerprint.sha256 }));
  }

  const lines = { unchanged: [], time: [], qualified: [], 'not-checked': [] };
  const passedLines = { unchanged: [], time: [] };
  const answers = {};
  const checkLine = (key, k) => t(key, { check: w('seal.check.' + (own(CHECK_SECTION, k) ? k : 'unknown')), result: w('seal.result.' + resultOf(k)) });

  /* question 1: is this record unchanged? */
  if (level === 'unreadable') answers.unchanged = 'unreadable';
  else if (checks.record !== 'unchanged') answers.unchanged = 'changed';
  else if (level === 'changed' && !anyFailed && !refused) answers.unchanged = 'fails';
  else if (names.some(k => CHECK_SECTION[k] === 'unchanged' && FAILED.has(resultOf(k))) || names.some(k => !own(CHECK_SECTION, k) && FAILED.has(resultOf(k)))) answers.unchanged = 'fails';
  else if (refused) answers.unchanged = 'signer-refused';
  /* "yes" only when something outside the file vouches for it: a timestamp confirmed against a known certificate,
     or a record number or fingerprint the person holds from elsewhere. Otherwise a changed and resealed file would
     read the same, and the answer says so. */
  else answers.unchanged = level === 'verified' || (planUnproven && checks.token === 'matches' && checks.root === 'verified') || checks.expectedId === 'matches' || checks.expected === 'matches' ? 'yes' : level === 'local' ? 'local' : 'unconfirmed';
  lines.unchanged.push(t('seal.report.unchanged.' + answers.unchanged));
  /* question 2: when was it sealed, and who confirms the time? */
  const tk = checks.token, rt = checks.root;
  const timeFailed = names.some(k => CHECK_SECTION[k] === 'time' && FAILED.has(resultOf(k)));
  answers.time = level === 'unreadable' ? 'unknown' : timeFailed ? 'fails' : tk === 'none' ? 'local' : tk !== 'matches' || typeof r.time !== 'string' ? 'unknown'
    : rt === 'verified' ? 'verified' : rt === 'untrusted' ? 'untrusted' : 'stamped';
  if (level !== 'unreadable' && tk !== 'none') lines.time.push(t('seal.report.time.authority'));
  lines.time.push(t('seal.report.time.' + answers.time, { time: typeof r.time === 'string' ? r.time : '' }));

  /* each check under its question: failed first, passed after; anything else is "not checked" (question 4) */
  if (level !== 'unreadable') for (const k of names) {
    const s = resultOf(k), sec = own(CHECK_SECTION, k) ? CHECK_SECTION[k] : 'unchanged';
    if (s === 'not-applicable') continue;
    if (FAILED.has(s) || s === REFUSED) lines[sec].push(checkLine('seal.report.failed', k));
    else if (PASSED.has(s)) passedLines[sec].push(checkLine('seal.report.passed', k));
    else if (tk === 'none' && ['root', 'storedRoot', 'revocation'].includes(k) && s === 'none') continue;   /* said once, by the timestamp line */
    else if (k === 'storedRoot' && s === 'none') continue;   /* no certificate stored in the file: the caller's own roots are what count */
    else if (k === 'revocation' && opts.qualified && opts.qualified.parts && opts.qualified.parts.revocation && opts.qualified.parts.revocation.status === NOT_APPLICABLE
      && opts.qualified.parts.revocation.reason === 'signer-is-listed-service') continue;   /* the list is the check (review task 11, polish 6) */
    else lines['not-checked'].push(checkLine('seal.report.not-checked', k));
  }
  /* the messages, each in words under its question; values that are codes are turned into words or left out */
  const messages = level === 'unreadable' && Array.isArray(r.messages) ? r.messages.filter(m => m && m.code === 'file-unreadable').slice(0, 1) : Array.isArray(r.messages) ? r.messages.slice(0, 64) : [];
  for (const m of messages) {
    const code = m && typeof m.code === 'string' && own(MESSAGE_SECTION, m.code) ? m.code : 'unknown';
    const values = m && m.values && typeof m.values === 'object' ? { ...m.values } : {};
    const why = values.reason;
    delete values.reason;   /* a code (an error name): never shown */
    if (code === 'revocation-not-checked') values.reason = w('seal.why.' + (WHY_CODES.includes(why) ? why : 'unknown'));
    (code === 'unknown' ? lines.unchanged : lines[MESSAGE_SECTION[code]]).push(t('seal.' + code, values));
  }
  lines.unchanged.push(...passedLines.unchanged); lines.time.push(...passedLines.time);

  /* question 3: is the service that confirms the time a recognised (qualified) one? */
  const q = opts.qualified;
  if (q && typeof q === 'object' && q.parts && typeof q.parts === 'object') {
    let verdict = verdictOf(q.parts);   /* recomputed from the parts, never taken from the caller (review advice) */
    /* the two results must be of the same file: the checks that do not depend on roots or typed IDs must agree */
    const qc = q.file && typeof q.file === 'object' && q.file.checks && typeof q.file.checks === 'object' ? q.file.checks : null;
    /* signature and signer too: qualifiedFile without the caller's roots dates the key by the record's own date, so a
       backdated seal could pass there and be refused here (review of seal build 2, finding 2) */
    const same = level === 'unreadable' ? q.parts.file && q.parts.file.status === FAIL
      : qc !== null && ['shape', 'record', 'id', 'token', 'statement', 'signature', 'signer'].every(k => qc[k] === checks[k]) && (q.parts.file.status !== PASS || (q.time ?? null) === (r.time ?? null));   /* review task 11, finding 1: qualifiedFile gives no time once the file part failed */
    if (!same) { verdict = 'incomplete'; lines.qualified.push(t('seal.report.qualified.mismatch')); }
    if (verdict === 'qualified' && answers.time === 'fails') verdict = 'not-qualified';
    answers.qualified = verdict;
    lines.qualified.push(t('seal.report.qualified.verdict.' + verdict));
    if (verdict === 'qualified' && q.service && typeof q.service === 'object') lines.qualified.push(t('seal.report.service', { service: q.service.name, provider: q.service.tsp, country: q.service.country }));
    const qp = q.parts.qualified;
    if (same && qp && qp.status === PASS && qp.values && typeof qp.values.listIssued === 'string') lines.qualified.push(t('seal.report.qualified.list', { issued: qp.values.listIssued }));
    if (same) for (const k of PARTS) {
      const p = q.parts[k];
      if (!p || typeof p !== 'object') continue;
      if (verdict === 'not-qualified' && p.status === NOT_CHECKED && p.reason === 'not-reached') continue;   /* stopped by a failure shown above */
      const status = STATUSES.has(p.status) ? p.status : 'unknown';
      const line = t('seal.report.part', { part: w('seal.part.' + k), status: w('seal.status.' + status), reason: p.reason == null ? '' : w('seal.reason.' + (REASONS.has(p.reason) ? p.reason : 'unknown')) });
      (status === NOT_CHECKED || status === NOT_COVERED || status === 'unknown' ? lines['not-checked'] : lines.qualified).push(line);
    }
  } else { answers.qualified = 'not-asked'; lines.qualified.push(t('seal.report.qualified.not-asked')); }

  /* question 4: what was not checked, and why */
  if (level === 'unreadable') lines['not-checked'].unshift(t('seal.report.not-checked.unreadable'));
  else for (const item of Array.isArray(r.notChecked) ? r.notChecked.slice(0, 32) : [])
    if (!(item === 'trusted-list' && answers.qualified !== 'not-asked' && q.parts.qualified && (q.parts.qualified.status === PASS || q.parts.qualified.status === FAIL)
      || item === 'revocation' && (answers.qualified === 'qualified' || PASSED.has(resultOf('revocation')) || FAILED.has(resultOf('revocation'))))) lines['not-checked'].push(t('seal.report.item', { item: w('seal.item.' + (ITEMS.has(item) ? item : 'unknown')) }));
  if (lines['not-checked'].length === 0) lines['not-checked'].push(t('seal.report.not-checked.none'));

  const sections = [
    { id: 'summary', heading: t('seal.report.title'), lines: summary },
    { id: 'unchanged', heading: t('seal.report.q.unchanged'), lines: lines.unchanged },
    { id: 'time', heading: t('seal.report.q.time'), lines: lines.time },
    { id: 'qualified', heading: t('seal.report.q.qualified'), lines: lines.qualified },
    { id: 'not-checked', heading: t('seal.report.q.not-checked'), lines: [...new Set(lines['not-checked'])] },
    { id: 'limit', heading: t('seal.report.q.limit'), lines: [t('seal.report.limit')] },
  ];
  const text = sections.map(s => s.heading + '\n' + s.lines.map(l => '- ' + l).join('\n')).join('\n\n') + '\n';
  return { title: sections[0].heading, answers, sections, text };
}

/* checkFile(file, opts, tr): the one call a verification screen makes. It reads the file once and runs verifyFile
   (with opts.roots, opts.plan, opts.expectId, opts.expectSha256) and qualifiedFile (with opts.services and opts.plan)
   on the same text, so the report never mixes two files. Returns { result, qualified, report }. */
export async function checkFile(file, opts, tr) {
  if (opts === null || typeof opts !== 'object') opts = {};
  let text;
  try { text = typeof file === 'string' ? file : JSON.stringify(file); } catch { text = ''; }
  if (typeof text !== 'string') text = '';
  const vo = {};
  for (const k of ['roots', 'plan', 'expectId', 'expectSha256', 'keyList', 'revocations']) if (opts[k] !== undefined) vo[k] = opts[k];
  const result = await verifyFile(text, vo);
  const qo = {};
  for (const k of ['roots', 'plan', 'keyList', 'revocations']) if (opts[k] !== undefined) qo[k] = opts[k];
  const qualified = await qualifiedFile(opts.services, text, qo);
  return { result, qualified, report: verificationReport(result, tr, { file: text, qualified }) };
}

/* ---------- the check lines (NOTES.md, "Seal verification, independent check and Zenodo witness specification",
   Part 1: V1 to V8). checkLines(file, opts, tr) reads the file once, runs verifyFile and qualifiedFile on the same
   text, and gives one line per check (V6), each passed, failed or not checked, in order and numbered; a headline that
   only counts lines (V3); the summary block (V5); and the "Not checked" list N1 to N5 (V7). No clock read and no
   network call: the optional online revocation check (V8) is planned by onlineRevocationPlan, fetched by the caller
   after the person agrees, and read back through opts.online. README.md, "Check lines". ---------- */
const { readNode, kids, val, oidText, parseCert, commonName } = internals;
export const LINE_PASSED = 'passed', LINE_FAILED = 'failed', LINE_NOT_CHECKED = 'notChecked';
const LINE_STATUSES = [LINE_PASSED, LINE_FAILED, LINE_NOT_CHECKED];
/* V4: the checks each line depends on (line 6 also on 8 for a stamped seal, added where the lines are built) */
export const LINE_DEPENDS = Object.freeze({ 1: [], 2: [1], 3: [2], 4: [2], 5: [4], 6: [5], 7: [2], 8: [7], 9: [8], 10: [8], 11: [2], 12: [8] });
/* S8 checks 11, 13 and 14 refuse line 6; every other refusal of the signer belongs to line 5 (checks 5 to 10) */
const LINE6_CODES = ['key-expired', 'key-revoked', 'key-revoked-undated'];
const SIGNER_WARNINGS = ['key-expiry-undated', 'note-key-not-listed'];
/* the line each check of verifyFile belongs to (for the safety net in checkLines) */
const FAILED_LINE = { shape: 1, record: 2, id: 3, statement: 3, expected: 3, expectedId: 3, signature: 4, signer: 5, token: 7, root: 8, storedRoot: 8, revocation: 10, plan: 11, planToken: 11, planOrder: 11 };
/* V8: revoked after the stamp for one of these reasons leaves the stamp standing; any other reason, or none, fails */
const BENIGN = ['superseded', 'cessationOfOperation', 'affiliationChanged'];
const ONLINE_MAX_AGE_MS = 24 * 3600 * 1000;
const day = s => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '');
const dayMs = ms => (Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : '');
export const shortFingerprint = hex => (typeof hex === 'string' ? hex.slice(0, 16).toLowerCase().replace(/(.{4})(?=.)/g, '$1 ') : '');

/* the keys the lines can use: each needs words; words.test.mjs checks them and scans them for words of approval (V2) */
export const LINE_KEYS = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(n => 'seal.check.' + n + '.passed'),
  ...[1, 2, 3, 7, 8, 9, 10, 11].map(n => 'seal.check.' + n + '.failed'), 'seal.check.3.failed.statement',
  ...[7, 8, 9, 10, 11].map(n => 'seal.check.' + n + '.notChecked'),
  'seal.check.8.notChecked.stored', 'seal.check.9.notChecked.other', 'seal.check.11.notChecked.other', 'seal.check.11.failed.planRoot',
  'seal.check.12.passed', 'seal.check.12.passed.withdrawn', 'seal.check.12.failed', 'seal.check.12.notChecked.hold', 'seal.check.12.notChecked.expired',
  'seal.check.12.notChecked.noAnswer', 'seal.check.12.notChecked.noPlace',
  'seal.verify.dependsFailed', 'seal.verify.dependsNotChecked', 'seal.verify.lineFailed',
  'seal.verify.headline.passed', 'seal.verify.headline.notCounted', 'seal.verify.headline.failed', 'seal.verify.headline.incomplete', 'seal.verify.headline.unreadable',
  'seal.verify.status.passed', 'seal.verify.status.failed', 'seal.verify.status.notChecked',
  'seal.verify.summary.heading', 'seal.verify.summary.id', 'seal.verify.summary.kind', 'seal.verify.summary.date', 'seal.verify.summary.fingerprint', 'seal.verify.summary.time', 'seal.verify.summary.key',
  'seal.verify.lines.heading', 'seal.verify.notChecked.heading', 'seal.verify.n1.signer', 'seal.verify.n1.noSigner', 'seal.verify.n2', 'seal.verify.n3', 'seal.verify.n3.noStamp',
  'seal.verify.n4.deposit', 'seal.verify.n4.none', 'seal.verify.n5', 'seal.verify.checkOnline', 'seal.verify.unnamed', 'seal.verify.online.prompt',
  ...ZENODO_KEYS,
  ...['none', 'unknown', 'unspecified', 'keyCompromise', 'cACompromise', 'affiliationChanged', 'superseded', 'cessationOfOperation', 'certificateHold', 'removeFromCRL', 'privilegeWithdrawn', 'aACompromise'].map(r => 'seal.verify.reason.' + r),
];
/* the other words a line can show: the S8 and README words for the code that failed (V6) */
export const LINE_MESSAGE_KEYS = ['seal.stamp-time-differs', 'seal.stamp-before-date', 'seal.stored-root-inconsistent', 'seal.revocation-data-invalid', 'seal.revocation-not-covered',
  'seal.plan-file-fails', 'seal.data-before-plan', 'seal.data-stamped-before-plan', 'seal.plan-token-other-record', 'seal.plan-token-invalid', 'seal.plan-not-timestamped-at-data-seal',
  'seal.expected-differs', 'seal.expected-id-differs', 'seal.key-expiry-undated', 'seal.unknown', 'seal.reason.plan-not-qualified', 'seal.reason.plan-incomplete',
  ...SIGNATURE_CODES.map(c => 'seal.' + c), ...IDENTITY_CODES.filter(c => !SIGNER_WARNINGS.includes(c)).map(c => 'seal.' + c)];

/* V3: the headline, from the line statuses alone. statuses: list of 'passed' | 'failed' | 'notChecked' (anything else
   counts as not checked); m: how many "Not checked" items show; unreadable: line 1 failed. Returns [{ key, values }]
   (one or two sentences, shown on one line). Never a word of approval: "All {n} checks passed." only when every line passed. */
export function headlineOf(statuses, m, unreadable = false) {
  const s = Array.isArray(statuses) ? statuses.slice(0, 64) : [];
  const n = s.length, k = s.filter(x => x === LINE_FAILED).length, p = s.filter(x => x === LINE_PASSED).length, q = n - k - p;
  if (unreadable || n === 0) return [{ key: 'seal.verify.headline.unreadable', values: {} }];
  if (k > 0) return [{ key: 'seal.verify.headline.failed', values: { k, n } }];
  if (q > 0) return [{ key: 'seal.verify.headline.incomplete', values: { p, n, q } }];
  const out = [{ key: 'seal.verify.headline.passed', values: { n } }];
  if (Number.isInteger(m) && m > 0) out.push({ key: 'seal.verify.headline.notCounted', values: { m } });
  return out;
}

const firstMessage = (v, codes) => (Array.isArray(v.messages) ? v.messages.find(m => m && codes.includes(m.code)) : undefined);
const msgValues = m => (m && m.values && typeof m.values === 'object' ? m.values : {});
const L = (status, key, values = {}) => ({ status, key, values });

/* the lines' own results (V6), before V4's dependencies. c: { f, v, q, stamp, online } */
function ownLines(c) {
  const { f, v, q, stamp } = c, ch = v.checks || {}, out = new Map();
  const v3 = f.version === 3, stamped = f.stamp !== null;
  out.set(1, L(LINE_PASSED, 'seal.check.1.passed', { v: f.version }));
  out.set(2, ch.record === 'unchanged' ? L(LINE_PASSED, 'seal.check.2.passed', { short: shortFingerprint(f.fingerprint.sha256) }) : L(LINE_FAILED, 'seal.check.2.failed'));
  /* 3: the ID and statement; a record ID or fingerprint the person gave is compared here too, so it can never be lost */
  if (ch.id !== 'matches') out.set(3, L(LINE_FAILED, 'seal.check.3.failed'));
  else if (ch.statement !== 'matches') out.set(3, L(LINE_FAILED, 'seal.check.3.failed.statement'));
  else if (ch.expectedId === 'differs') out.set(3, L(LINE_FAILED, 'seal.expected-id-differs', msgValues(firstMessage(v, ['expected-id-differs']))));
  else if (ch.expected === 'differs') out.set(3, L(LINE_FAILED, 'seal.expected-differs'));
  else out.set(3, L(LINE_PASSED, 'seal.check.3.passed'));
  if (v3) {
    if (ch.signature === 'verified') out.set(4, L(LINE_PASSED, 'seal.check.4.passed'));
    else { const m = firstMessage(v, SIGNATURE_CODES); out.set(4, L(LINE_FAILED, m ? 'seal.' + m.code : 'seal.unknown', msgValues(m))); }
    const refusal = firstMessage(v, IDENTITY_CODES.filter(x => !SIGNER_WARNINGS.includes(x)));
    if (ch.signer === 'listed') {
      out.set(5, L(LINE_PASSED, 'seal.check.5.passed'));
      out.set(6, firstMessage(v, ['key-expiry-undated']) ? L(LINE_NOT_CHECKED, 'seal.key-expiry-undated') : L(LINE_PASSED, 'seal.check.6.passed'));
    } else if (ch.signer === 'refused' && refusal && LINE6_CODES.includes(refusal.code)) {
      out.set(5, L(LINE_PASSED, 'seal.check.5.passed'));
      out.set(6, L(LINE_FAILED, 'seal.' + refusal.code, msgValues(refusal)));
    } else {
      out.set(5, L(LINE_FAILED, refusal ? 'seal.' + refusal.code : 'seal.unknown', msgValues(refusal)));
      out.set(6, L(LINE_NOT_CHECKED, 'seal.unknown'));   /* always shown as depending on 5, which failed */
    }
  }
  /* 7 and 8: the timestamp and its service */
  if (ch.token === 'matches') out.set(7, L(LINE_PASSED, 'seal.check.7.passed'));
  else if (ch.token === 'none') out.set(7, L(LINE_NOT_CHECKED, 'seal.check.7.notChecked'));
  else if (ch.token === 'time-differs') out.set(7, L(LINE_FAILED, 'seal.stamp-time-differs', msgValues(firstMessage(v, ['stamp-time-differs']))));
  else if (ch.token === 'before-date') out.set(7, L(LINE_FAILED, 'seal.stamp-before-date', msgValues(firstMessage(v, ['stamp-before-date']))));
  else out.set(7, L(LINE_FAILED, 'seal.check.7.failed'));
  if (ch.storedRoot === 'inconsistent') out.set(8, L(LINE_FAILED, 'seal.stored-root-inconsistent'));
  else if (ch.root === 'verified' && stamp.chain) out.set(8, L(LINE_PASSED, 'seal.check.8.passed', { service: stamp.service, root: stamp.root }));
  else if (ch.root === 'untrusted') out.set(8, L(LINE_FAILED, 'seal.check.8.failed'));
  else out.set(8, L(LINE_NOT_CHECKED, stamped && f.stamp.root !== null ? 'seal.check.8.notChecked.stored' : 'seal.check.8.notChecked', { service: stamp.service }));
  /* 9: the EU trusted list, as qualifiedFile reads it */
  const qp = q && q.parts && q.parts.qualified, date = day(v.time);
  if (qp && qp.status === PASS) out.set(9, L(LINE_PASSED, 'seal.check.9.passed', { service: q.service && q.service.name, date }));
  else if (qp && qp.status === FAIL) out.set(9, L(LINE_FAILED, 'seal.check.9.failed', { service: qp.values && qp.values.service && qp.values.service.name || stamp.service, date }));
  else if (qp && qp.reason === 'no-trusted-list') out.set(9, L(LINE_NOT_CHECKED, 'seal.check.9.notChecked', { date }));
  else out.set(9, L(LINE_NOT_CHECKED, 'seal.check.9.notChecked.other'));
  /* 10: revocation by data stored with the seal, on the chain to this copy's own root (verifyFile); left out when the
     signer is itself the root or the listed certificate (V2) */
  const rv = ch.revocation, why = msgValues(firstMessage(v, ['revocation-not-checked'])).reason;
  const qrev = q && q.parts && q.parts.revocation;
  const leaveOut10 = rv !== 'revoked' && rv !== 'invalid' && ((rv === 'not-checked' && why === 'only-trusted-root') || (qrev && qrev.status === NOT_APPLICABLE && qrev.reason === 'signer-is-listed-service'));
  if (!leaveOut10) {
    if (rv === 'not-revoked') out.set(10, L(LINE_PASSED, 'seal.check.10.passed'));
    else if (rv === 'revoked') { const m = msgValues(firstMessage(v, ['certificate-revoked'])); out.set(10, L(LINE_FAILED, 'seal.check.10.failed', { name: m.name, date: day(m.time) })); }
    else if (rv === 'invalid') out.set(10, L(LINE_FAILED, 'seal.revocation-data-invalid'));
    else if (rv === 'not-covered') out.set(10, L(LINE_NOT_CHECKED, 'seal.revocation-not-covered'));
    else if (rv === 'not-checked' && why === 'no-data') out.set(10, L(LINE_NOT_CHECKED, 'seal.check.10.notChecked'));
    else if (stamped && !f.stamp.revocation) out.set(10, L(LINE_NOT_CHECKED, 'seal.check.10.notChecked'));
    else out.set(10, L(LINE_NOT_CHECKED, 'seal.unknown'));   /* only reached under a dependency (line 8 not passed) */
  }
  /* 11: a data seal's plan */
  if (f.record.kind === 'tally-data') {
    const pp = q && q.parts && q.parts.plan;
    if (ch.planToken === 'other-record' || ch.planToken === 'invalid') out.set(11, L(LINE_FAILED, 'seal.plan-token-' + ch.planToken));
    else if (ch.planToken === 'untrusted') out.set(11, L(LINE_FAILED, 'seal.check.11.failed.planRoot'));
    else if (ch.planOrder === 'later-than-data') out.set(11, L(LINE_FAILED, 'seal.data-stamped-before-plan', msgValues(firstMessage(v, ['data-stamped-before-plan']))));
    else if (ch.plan === 'not-given') out.set(11, L(LINE_NOT_CHECKED, 'seal.check.11.notChecked'));
    else if (ch.plan === 'plan-file-fails') out.set(11, L(LINE_FAILED, 'seal.plan-file-fails'));
    else if (ch.plan !== 'matches') { const m = firstMessage(v, ['data-before-plan']); out.set(11, m ? L(LINE_FAILED, 'seal.data-before-plan', msgValues(m)) : L(LINE_FAILED, 'seal.check.11.failed')); }
    else if (pp && pp.status === PASS) out.set(11, L(LINE_PASSED, 'seal.check.11.passed', { planId: f.record.plan.id }));
    else if (pp && pp.reason === 'plan-not-timestamped-at-data-seal') out.set(11, L(LINE_NOT_CHECKED, 'seal.plan-not-timestamped-at-data-seal'));
    else if (pp && (pp.reason === 'plan-not-qualified' || pp.reason === 'plan-incomplete')) out.set(11, L(LINE_NOT_CHECKED, 'seal.reason.' + pp.reason));
    else out.set(11, L(LINE_NOT_CHECKED, 'seal.check.11.notChecked.other'));
  }
  if (c.online) out.set(12, c.online);
  return out;
}

/* V4: a line that depends on a failed line, or on one not checked, says so instead of its own result. An own failure
   is never hidden by a dependency that was only not checked, so no failure is turned into "not checked". */
function applyDepends(own, stamped) {
  const done = new Map();
  for (const n of [1, 2, 3, 4, 5, 7, 8, 6, 9, 10, 11, 12].filter(k => own.has(k))) {   /* 8 before 6: line 6 depends on it */
    const deps = [...LINE_DEPENDS[n], ...(n === 6 && stamped ? [8] : [])].filter(d => done.has(d));
    const failed = deps.find(d => done.get(d).status === LINE_FAILED);
    const unrun = deps.find(d => done.get(d).status !== LINE_PASSED);
    const o = own.get(n);
    if (failed !== undefined) done.set(n, L(LINE_NOT_CHECKED, 'seal.verify.dependsFailed', { i: failed }));
    else if (unrun !== undefined && o.status !== LINE_FAILED) done.set(n, L(LINE_NOT_CHECKED, 'seal.verify.dependsNotChecked', { i: unrun }));
    else done.set(n, o);
  }
  return new Map([...done].sort((x, y) => x[0] - y[0]));
}

/* the token's service and chain: the chain only when it leads to one of the caller's roots */
async function stampInfo(f, roots, w) {
  const info = { service: w('seal.verify.unnamed'), root: w('seal.verify.unnamed'), chain: null, timeMs: null };
  if (!f.stamp) return info;
  const cn = der => { try { return commonName(parseCert(der.slice()).subject) || w('seal.verify.unnamed'); } catch { return w('seal.verify.unnamed'); } };
  let reply, hash;
  try { reply = asReply(fromBase64(f.stamp.token)); hash = fromHex(await stampImprint(f)); } catch (e) { if (e instanceof SealError && e.code === 'no-webcrypto') throw e; return info; }
  try { const r = await readResponse(reply, { hash, alg: 'SHA-512', roots: false }); info.service = cn(r.signer.certificate); }
  catch (e) { if (!(e instanceof SealError) || e.code === 'no-webcrypto') throw e; }
  if (Array.isArray(roots) && roots.length) {
    try { const r = await readResponse(reply, { hash, alg: 'SHA-512', roots }); info.chain = r.chain; info.timeMs = r.timeMs; info.service = cn(r.chain[0]); info.root = cn(r.chain[r.chain.length - 1]); }
    catch (e) { if (!(e instanceof SealError) || e.code === 'no-webcrypto') throw e; }
  }
  return info;
}

/* ---------- V8: the online revocation check, planned here, fetched by the caller ---------- */
const OID_AIA = '1.3.6.1.5.5.7.1.1', OID_OCSP = '1.3.6.1.5.5.7.48.1', OID_CRLDP = '2.5.29.31', OID_SHA1 = '1.3.14.3.2.26';
const enc = (tag, ...parts) => {
  const n = parts.reduce((a, p) => a + p.length, 0), len = n < 0x80 ? [n] : n < 0x100 ? [0x81, n] : n < 0x10000 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255];
  const out = new Uint8Array(1 + len.length + n); out[0] = tag; out.set(len, 1); let i = 1 + len.length; for (const p of parts) { out.set(p, i); i += p.length; } return out;
};
const SHA1_ALG = Uint8Array.of(0x30, 0x09, 0x06, 0x05, 0x2b, 0x0e, 0x03, 0x02, 0x1a, 0x05, 0x00);
/* the first http or https address of a kind in a certificate: OCSP from Authority Information Access, else a CRL
   distribution point; null when it names none (or names one in a form not read here) */
function addressOf(c) {
  const httpUrl = bytes => {
    const s = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    if (s.length > 2048 || !/^https?:\/\/[^\s]+$/i.test(s)) return null;
    try { const u = new URL(s); return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname && !u.username && !u.password ? u : null; } catch { return null; }
  };
  try {
    const a = c.ext[OID_AIA];
    if (a) {
      const b = a.value;
      for (const ad of kids(b, readNode(b, 0, b.length, 0))) {
        const [m, loc] = kids(b, ad);
        if (m && m.tag === 0x06 && oidText(val(b, m)) === OID_OCSP && loc && loc.tag === 0x86) { const u = httpUrl(val(b, loc)); if (u) return { kind: 'ocsp', url: u }; }
      }
    }
    const d = c.ext[OID_CRLDP];
    if (d) {
      const b = d.value;
      for (const dp of kids(b, readNode(b, 0, b.length, 0))) {
        const [dpn] = kids(b, dp);
        if (!dpn || dpn.tag !== 0xa0) continue;
        const [full] = kids(b, dpn);
        if (!full || full.tag !== 0xa0) continue;
        for (const g of kids(b, full)) if (g.tag === 0x86) { const u = httpUrl(val(b, g)); if (u) return { kind: 'crl', url: u }; }
      }
    }
  } catch (e) { if (!(e instanceof SealError)) throw e; }
  return null;
}
const sha1 = async b => new Uint8Array(await globalThis.crypto.subtle.digest('SHA-1', b));
/* an OCSP request (RFC 6960) for certificate c issued by issuer: one CertID with SHA-1, no nonce, no extension */
async function ocspRequest(c, issuer) {
  const spki = issuer.spki, top = readNode(spki, 0, spki.length, 0), bits = val(spki, kids(spki, top)[1]).subarray(1);
  const certId = enc(0x30, SHA1_ALG, enc(0x04, await sha1(c.issuer)), enc(0x04, await sha1(bits)), c.serial);
  return enc(0x30, enc(0x30, enc(0x30, enc(0x30, certId))));
}
async function chainPlan(chain) {
  const certs = chain.map(d => parseCert(d.slice()));
  const out = [];
  for (let i = 0; i + 1 < certs.length; i++) {
    const a = addressOf(certs[i]), name = commonName(certs[i].subject) || '';   /* from the certificate: escaped where it is shown (safeName in the plan) */
    if (!a) { out.push({ index: i, name, kind: null, url: null, host: null, method: null, contentType: null, body: null }); continue; }
    out.push(a.kind === 'ocsp'
      ? { index: i, name, kind: 'ocsp', url: a.url.href, host: a.url.hostname.toLowerCase(), method: 'POST', contentType: 'application/ocsp-request', body: await ocspRequest(certs[i], certs[i + 1]) }
      : { index: i, name, kind: 'crl', url: a.url.href, host: a.url.hostname.toLowerCase(), method: 'GET', contentType: null, body: null });
  }
  return { certs, requests: out };
}

/* onlineRevocationPlan(file, opts, tr): what the "Check online" button would send, before anything is sent. opts.roots
   as for checkLines. Returns { ok, reason, hosts, prompt (the question to ask, V8), requests: [{ index, name, kind:
   'ocsp' | 'crl' | null, url, host, method, contentType, body (the OCSP request bytes, or null) }] }. ok is false (and
   nothing may be sent) when the timestamp's chain does not lead to one of the roots ('chain-not-checked'), or no
   certificate below the root names a place to ask ('nothing-to-ask'). Sends nothing itself. */
export async function onlineRevocationPlan(file, opts, tr) {
  if (typeof tr !== 'function') throw new SealError('bad-input', 'onlineRevocationPlan needs the page\'s tr function.');
  if (opts === null || typeof opts !== 'object') opts = {};
  const none = reason => ({ ok: false, reason, hosts: [], prompt: null, requests: [] });
  let f;
  try { f = parseFileText(typeof file === 'string' ? file : JSON.stringify(file)); } catch (e) { if (e instanceof SealError && e.code === 'no-webcrypto') throw e; return none('file-unreadable'); }
  const w = key => String(tr(key, {}));
  const s = await stampInfo(f, opts.roots, w);
  if (!s.chain) return none('chain-not-checked');
  const { requests: raw } = await chainPlan(s.chain);
  const requests = raw.map(r => ({ ...r, name: escapeHtml(r.name), url: r.url === null ? null : escapeHtml(r.url), host: r.host === null ? null : escapeHtml(r.host), rawUrl: r.url }));   /* rawUrl: what the caller fetches; the rest is safe to show */
  const hosts = [...new Set(raw.filter(r => r.host).map(r => r.host))];
  if (!hosts.length) return { ...none('nothing-to-ask'), requests };
  return { ok: true, reason: null, hosts: hosts.map(escapeHtml), prompt: String(tr('seal.verify.online.prompt', safeValues({ hosts: hosts.join(', ') }))).trim(), requests };
}

/* V8: line 12 from the answers the caller fetched. answers: [{ index, der }] (der: the OCSP response or CRL bytes) or
   [{ index, error }] for no answer; nowMs: the time of the check (ms). */
async function onlineLine(chain, stampMs, answers, nowMs) {
  const { certs, requests } = await chainPlan(chain);
  const per = [];
  for (const rq of requests) {
    const c = certs[rq.index], name = rq.name;
    if (!rq.kind) { per.push(L(LINE_NOT_CHECKED, 'seal.check.12.notChecked.noPlace', { name })); continue; }
    const a = Array.isArray(answers) ? answers.find(x => x && x.index === rq.index) : undefined;
    const noAnswer = L(LINE_NOT_CHECKED, 'seal.check.12.notChecked.noAnswer', { host: rq.host });
    const expired = L(LINE_NOT_CHECKED, 'seal.check.12.notChecked.expired', { name });   /* an expired certificate passes only when the answer's ExpiredCertsOnCRL or archiveCutoff covers it (revocation.mjs, retained) */
    /* current at the time of the check: issued no later than now, not past its next update, an OCSP answer produced
       within 24 hours (review B, finding 1: asked of a revoked answer too before it may pass) */
    const stale = () => {
      try {
        const p = rq.kind === 'ocsp' ? parseOcsp(a.der.slice()) : parseCrl(a.der.slice());
        return rq.kind === 'ocsp'
          ? (nowMs - p.producedAt > ONLINE_MAX_AGE_MS || p.producedAt > nowMs || p.responses.some(x => x.thisUpdate > nowMs || x.nextUpdate === null || x.nextUpdate < nowMs))
          : (p.thisUpdate > nowMs || p.nextUpdate === null || p.nextUpdate < nowMs);
      } catch (e) { if (e instanceof SealError) return true; throw e; }
    };
    if (!a || !(a.der instanceof Uint8Array) || a.error) { per.push(noAnswer); continue; }
    try {
      const r = await checkRevocation([chain[rq.index], chain[rq.index + 1]], [{ kind: rq.kind, der: a.der }], nowMs);
      if (r.status !== 'not-revoked') { per.push(noAnswer); continue; }
      if (c.notAfter < nowMs && !(r.certificates[0] && r.certificates[0].retained === true)) { per.push(expired); continue; }
      per.push(stale() ? noAnswer : L(LINE_PASSED, 'seal.check.12.passed', { date: dayMs(nowMs) }));
    } catch (e) {
      if (!(e instanceof SealError) || e.code === 'no-webcrypto') throw e;
      if (e.code === 'certificate-revoked') {
        const d = e.details || {}, at = typeof d.time === 'string' ? Date.parse(d.time) : NaN, reason = REVOCATION_REASONS.includes(d.reason) ? d.reason : d.reason == null ? 'none' : 'unknown';
        const values = { name, rdate: day(d.time), reason: 'seal.verify.reason.' + reason };
        if (reason === 'certificateHold') per.push(L(LINE_NOT_CHECKED, 'seal.check.12.notChecked.hold', { name }));
        else if (BENIGN.includes(reason) && Number.isFinite(at) && Number.isFinite(stampMs) && at > stampMs) per.push(c.notAfter < nowMs && d.retained !== true ? expired : stale() ? noAnswer : L(LINE_PASSED, 'seal.check.12.passed.withdrawn', values));
        else per.push(L(LINE_FAILED, 'seal.check.12.failed', { date: dayMs(nowMs), ...values }));
      } else if (c.notAfter < nowMs) per.push(expired);
      else per.push(noAnswer);
    }
  }
  if (!per.length) return L(LINE_NOT_CHECKED, 'seal.check.12.notChecked.noPlace', { name: '' });
  return per.find(x => x.status === LINE_FAILED) || per.find(x => x.status === LINE_NOT_CHECKED) || per.find(x => x.key === 'seal.check.12.passed.withdrawn') || per[0];
}
const REVOCATION_REASONS = ['unspecified', 'keyCompromise', 'cACompromise', 'affiliationChanged', 'superseded', 'cessationOfOperation', 'certificateHold', 'removeFromCRL', 'privilegeWithdrawn', 'aACompromise'];

/* checkLines(file, opts, tr): the check lines a verification screen shows. opts: roots (DER list: the roots this copy
   of Tally ships, and any the person chose; a root stored in the file is not trusted by being there), services (from
   readTrustLists), plan, keyList, revocations, expectId, expectSha256 (as checkFile); online: { nowMs, answers } once
   the person pressed "Check online" and agreed (V8); deposit: { doi } when a Zenodo deposit is recorded on this
   computer; depositChecked: true once V14 has run (N4 then leaves the list); zenodo: [{ note (the deposit note's
   text, V13), online: { nowMs, answers } once the person pressed "Check online" for it and agreed (V14) }], read
   against the file's own bytes (pass the file as text): one N4 line per note until it is checked online, then its
   own Zenodo headline (zenodo.mjs), never folded into the V3 headline, which Zenodo answers never change. tr(key, values): the page's translation
   function; every value reaches it escaped, and every inserted word is first turned into words through tr itself.
   Returns { headline: { text, detail }, summary: { heading, lines }, lines: [{ n, status, statusText, text }],
   notChecked: { heading, items: [{ id, text, button, action, note? }] }, zenodo: [{ doi, headline, lines, extras,
   text }], text }. Never throws on a bad file. */
export async function checkLines(file, opts, tr) {
  if (typeof tr !== 'function') throw new SealError('bad-input', 'checkLines needs the page\'s tr function.');
  if (opts === null || typeof opts !== 'object') opts = {};
  const t = (key, values) => String(tr(key, safeValues(values))).trim();
  const w = key => String(tr(key, {}));
  let text;
  try { text = typeof file === 'string' ? file : JSON.stringify(file); } catch { text = ''; }
  if (typeof text !== 'string') text = '';
  const vo = {};
  for (const k of ['roots', 'plan', 'expectId', 'expectSha256', 'keyList', 'revocations']) if (opts[k] !== undefined) vo[k] = opts[k];
  const v = await verifyFile(text, vo);
  let f = null;
  if (v.checks && v.checks.shape === 'pass') { try { f = parseFileText(text); } catch (e) { if (e instanceof SealError && e.code === 'no-webcrypto') throw e; f = null; } }
  const render = (n, l) => {
    const values = { ...l.values };
    if (typeof values.reason === 'string' && values.reason.startsWith('seal.verify.reason.')) values.reason = w(values.reason);
    else delete values.reason;   /* a code (an error name) is never shown */
    const status = LINE_STATUSES.includes(l.status) ? l.status : LINE_NOT_CHECKED;
    return { n, status, statusText: t('seal.verify.status.' + status), text: t(l.key, values) };
  };
  const n5 = { id: 'N5', text: t('seal.verify.n5'), button: null, action: null };
  if (!f) {
    const line = render(1, L(LINE_FAILED, 'seal.check.1.failed'));
    return finish(t, [line], headlineOf([LINE_FAILED], 1, true), { heading: t('seal.verify.summary.heading'), lines: [] }, [n5]);
  }
  const qo = {};
  for (const k of ['roots', 'plan', 'keyList', 'revocations']) if (opts[k] !== undefined) qo[k] = opts[k];
  const q = await qualifiedFile(opts.services, text, qo);
  const stamp = await stampInfo(f, opts.roots, w);
  let online = null;
  const ranOnline = opts.online !== undefined && opts.online !== null;
  if (ranOnline) {
    if (typeof opts.online !== 'object' || !Number.isFinite(opts.online.nowMs)) throw new SealError('bad-input', 'opts.online needs nowMs, the time of the online check.');
    online = stamp.chain && stamp.chain.length > 1 ? await onlineLine(stamp.chain, stamp.timeMs, opts.online.answers, opts.online.nowMs)
      : L(LINE_NOT_CHECKED, 'seal.check.12.notChecked.noPlace', { name: '' });
  }
  const done = applyDepends(ownLines({ f, v, q, stamp, online }), f.stamp !== null);
  /* a safety net: verifyFile found something that does not hold that no line shows, so the line of that check fails
     (added if it was left out), and the headline cannot read as all passed (review B, finding 3) */
  if (v.ok !== true && ![...done.values()].some(l => l.status === LINE_FAILED)) {
    const k = (Array.isArray(v.failed) ? v.failed : []).find(x => own(FAILED_LINE, x));
    done.set(k ? FAILED_LINE[k] : 1, L(LINE_FAILED, 'seal.verify.lineFailed'));
  }
  const lines = [...done].sort((x, y) => x[0] - y[0]).map(([n, l]) => render(n, l));

  /* V5: the summary block */
  const sum = [t('seal.verify.summary.id', { id: f.id }), t('seal.verify.summary.kind', { kind: w('seal.kind.' + (KINDS.includes(f.record.kind) ? f.record.kind : 'unknown')) }),
    t('seal.verify.summary.date', { date: f.record.date }), t('seal.verify.summary.fingerprint', { short: shortFingerprint(f.fingerprint.sha256) })];
  if (v.checks.token === 'matches' && typeof v.time === 'string') sum.push(t('seal.verify.summary.time', { time: v.time, service: stamp.service }));
  if (f.version === 3 && f.signature && typeof f.signature === 'object') sum.push(t('seal.verify.summary.key', { keyId: f.signature.keyId }));

  /* V7: the "Not checked" list, always shown, in order */
  const items = [];
  if (f.version === 3) items.push({ id: 'N1', text: t('seal.verify.n1.signer', { keyId: f.signature.keyId, signer: f.signature.signer }), button: null, action: null },
    { id: 'N2', text: t('seal.verify.n2'), button: null, action: null });
  else items.push({ id: 'N1', text: t('seal.verify.n1.noSigner'), button: null, action: null });
  if (!ranOnline) items.push(f.stamp !== null ? { id: 'N3', text: t('seal.verify.n3'), button: t('seal.verify.checkOnline'), action: 'revocation' }
    : { id: 'N3', text: t('seal.verify.n3.noStamp'), button: null, action: null });
  if (opts.depositChecked !== true) {
    const doi = opts.deposit && typeof opts.deposit === 'object' && typeof opts.deposit.doi === 'string' ? opts.deposit.doi : null;
    const notes = Array.isArray(opts.zenodo) ? opts.zenodo.slice(0, 16) : [];
    if (doi && !notes.length) items.push({ id: 'N4', text: t('seal.verify.n4.deposit', { doi }), button: t('seal.verify.checkOnline'), action: 'zenodo' });
    else if (!notes.length) items.push({ id: 'N4', text: t('seal.verify.n4.none'), button: null, action: null });
  }
  /* V13 and V14: each deposit note is read against this file's bytes; a note that is not this file's gets no button */
  const zenodo = [];
  const notes = opts.depositChecked !== true && Array.isArray(opts.zenodo) ? opts.zenodo.slice(0, 16) : [];
  for (let i = 0; i < notes.length; i++) {
    const z = notes[i] !== null && typeof notes[i] === 'object' ? notes[i] : {};
    const r = typeof file === 'string' || file instanceof Uint8Array ? await readDepositNote(z.note, file, f.id) : { ok: false };
    if (!r.ok) { items.push({ id: 'N4', text: t('seal.zenodo.note.notThisFile'), button: null, action: null, note: i }); continue; }
    if (z.online === null || typeof z.online !== 'object' || !Number.isFinite(z.online.nowMs)) { items.push({ id: 'N4', text: t('seal.verify.n4.deposit', { doi: r.note.doi }), button: t('seal.verify.checkOnline'), action: 'zenodo', note: i }); continue; }
    const line7 = lines.find(l => l.n === 7);
    zenodo.push(await zenodoLines({ note: r.note, sealedFile: file, stamped: f.stamp !== null, line7: line7 ? line7.status : LINE_NOT_CHECKED, stampMs: stamp.timeMs, nowMs: z.online.nowMs, answers: z.online.answers }, tr));
  }
  items.push(n5);
  /* the "not counted" figure counts N4 once, however many notes lie beside the file (a planted note must not move it) */
  const counted = items.filter(i => i.id !== 'N4').length + (items.some(i => i.id === 'N4') ? 1 : 0);
  return finish(t, lines, headlineOf(lines.map(l => l.status), counted), { heading: t('seal.verify.summary.heading'), lines: sum }, items, zenodo);
}
function finish(t, lines, head, summary, items, zenodo = []) {
  const headText = head.map(h => t(h.key, h.values)).join(' ');
  const firstFailed = lines.find(l => l.status === LINE_FAILED);
  const detail = firstFailed ? firstFailed.text : null;   /* V3: the first failed line, repeated under the headline (line 1's words for an unreadable file) */
  const notChecked = { heading: t('seal.verify.notChecked.heading'), items };
  const linesHeading = t('seal.verify.lines.heading');
  /* the Zenodo headlines: always shown, each on its own (ZENODO_HEADLINE_PLACEMENT, zenodo.mjs) */
  const zHeads = zenodo.flatMap(z => [z.headline.text, ...(z.headline.detail ? [z.headline.detail] : [])]);
  const under = ZENODO_HEADLINE_PLACEMENT !== 'after-lines';
  const zLines = zenodo.flatMap(z => ['', ...(under ? [] : [z.headline.text, ...(z.headline.detail ? [z.headline.detail] : [])]), ...z.lines.map(l => l.id + '. ' + l.statusText + ': ' + l.text), ...z.extras]);
  const out = [headText, ...(detail ? [detail] : []), ...(under ? zHeads : []), '', summary.heading, ...summary.lines.map(l => '- ' + l), '', linesHeading,
    ...lines.map(l => l.n + '. ' + (l.text.startsWith(l.statusText) ? l.text : l.statusText + ': ' + l.text)), '', notChecked.heading, ...items.map(i => '- ' + i.text + (i.button ? ' [' + i.button + ']' : '')), ...zLines];
  return { headline: { text: headText, detail }, summary, lines, notChecked, zenodo, zenodoPlacement: under ? 'under-headline' : 'after-lines', text: out.join('\n') + '\n' };
}
