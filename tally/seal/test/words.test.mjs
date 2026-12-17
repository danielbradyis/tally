/* Task 10: words.json holds plain English for every report key, message code, part, status, reason code, check name,
   check result and not-checked item that verdict.mjs (with verifyFile, which it reports) can produce; no word is unused.
   The expected set is read from the source files, so a new code added there without words fails here. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as R from '../record.mjs';
import * as D from '../verdict.mjs';
import { NOT_CHECKED } from '../seal.mjs';
import * as S from '../seal.mjs';
import { QTST, GRANTED } from '../trustlist.mjs';

const src = n => readFileSync(fileURLToPath(new URL('../' + n, import.meta.url)), 'utf8');
const WORDS = JSON.parse(src('words.json'));
const all = (re, text) => [...text.matchAll(re)].map(m => m[1]);
const uniq = a => [...new Set(a)];

const verdictSrc = src('verdict.mjs'), recordSrc = src('record.mjs'), qualifiedSrc = src('qualified.mjs');
const revocationOf = recordSrc.slice(recordSrc.indexOf('async function revocationOf('), recordSrc.indexOf('\n}\n', recordSrc.indexOf('async function revocationOf(')));
const verifyBody = recordSrc.slice(recordSrc.indexOf('export async function verifyFile('));

/* codes built at run time from a prefix: each listed here, and each checked against the source that builds it */
const TOKEN_FAILS = ['other-record', 'invalid', 'time-differs', 'before-date'];   /* checks.token other than matches/none */
const DYNAMIC_MESSAGES = ['plan-token-other-record', 'plan-token-invalid', 'root-untrusted', 'root-not-given', ...R.SIGNATURE_CODES, ...R.IDENTITY_CODES];
const QUALIFIED_CODES = ['not-on-list', 'not-granted-at-time', 'not-yet-listed'];
/* literals chosen by a ternary inside the matched statements: "x ? 'a' : 'b'" gives a and b */
const branches = (re, text) => all(re, text).flatMap(st => all(/[?:] '([a-z-]+)'/g, st));

function expected() {
  const messages = uniq([...all(/say\('([a-z-]+)'/g, verifyBody).filter(c => !c.endsWith('-')), ...DYNAMIC_MESSAGES,
    ...all(/code: '([a-z-]+)'/g, revocationOf), 'file-unreadable', 'unknown']);
  const reasons = uniq([...all(/part\((?:PASS|FAIL|NOT_CHECKED|NOT_COVERED|NOT_APPLICABLE),\s*'([a-z-]+)'/g, verdictSrc),
    ...branches(/part\(([^;]*)/g, verdictSrc), ...TOKEN_FAILS.map(c => 'token-' + c), ...QUALIFIED_CODES].filter(c => !c.endsWith('-')));
  const checksLine = verifyBody.slice(verifyBody.indexOf('const checks = {'), verifyBody.indexOf('};', verifyBody.indexOf('const checks = {')));
  const checkNames = all(/(\w+): '/g, checksLine);
  const results = uniq([...all(/checks\.\w+ = '([a-z-]+)'/g, verifyBody), ...branches(/checks\.\w+ = ([^;]*)/g, verifyBody), ...all(/'([a-z-]+)'/g, checksLine),
    ...all(/'([a-z-]+)'/g, revocationOf.split('\n').filter(l => l.includes('check:')).join('\n')).filter(c => !c.includes('revoc') && c !== 'not-revoked-by-stored-data' && c !== 'certificate-revoked' && c !== 'no-data' && c !== 'chain-not-verified' && c !== 'only-trusted-root'),
    ...TOKEN_FAILS, 'matches', 'verified', 'untrusted', 'not-given', 'pass', 'fail', 'not-revoked', 'not-covered', 'revoked', 'invalid'])
    .filter(c => c !== 'not-applicable');   /* the report skips not-applicable checks */
  return uniq([...D.REPORT_KEYS, ...D.LINE_KEYS, ...D.LINE_MESSAGE_KEYS, ...['tally-plan', 'tally-data', 'unknown'].map(k => 'seal.kind.' + k), ...messages.map(c => 'seal.' + c), ...D.KINDS.map(k => 'seal.kind.' + k), ...D.WHY_CODES.map(c => 'seal.why.' + c),
    ...['kind', 'why', 'check', 'result', 'status', 'reason', 'item'].map(g => 'seal.' + g + '.unknown'), ...D.PARTS.map(p => 'seal.part.' + p),
    ...[D.PASS, D.FAIL, D.NOT_CHECKED, D.NOT_COVERED, D.NOT_APPLICABLE].map(s => 'seal.status.' + s), ...reasons.map(r => 'seal.reason.' + r),
    ...checkNames.map(c => 'seal.check.' + c), ...results.map(r => 'seal.result.' + r), ...[...NOT_CHECKED, ...R.KEY_NOT_CHECKED].map(i => 'seal.item.' + i), ...R.BLOCKING_CODES.map(c => 'seal.refused.' + c)]);
}

test('the run-time codes listed here are the ones the source builds', () => {
  assert.match(verdictSrc, /'token-' \+ v\.checks\.token/);
  assert.match(recordSrc, /say\('plan-token-' \+ \(pt\.token === 'other-record' \? 'other-record' : 'invalid'\)/);
  assert.match(recordSrc, /say\(t\.root === 'untrusted' \? 'root-untrusted' : 'root-not-given'/);
  for (const c of QUALIFIED_CODES) assert.ok(qualifiedSrc.includes(`'${c}'`), c);
  for (const c of TOKEN_FAILS) assert.ok(recordSrc.includes(`'${c}'`), c);
});

test('every key and code has words, and no word is unused', () => {
  const want = expected(), have = Object.keys(WORDS);
  assert.deepEqual(want.filter(k => !have.includes(k)), [], 'missing words');
  assert.deepEqual(have.filter(k => !want.includes(k)), [], 'unused words');
});

test('the words are plain: British English, no dashes as punctuation, no jargon left unexplained', () => {
  const text = Object.values(WORDS).join('\n').replace(/\{\w+\}/g, '');   /* placeholders are value names, not words */
  /* the check lines (V6 to V8) use the specification's own words, which say "revoked" and "revocation" */
  const plain = Object.entries(WORDS).filter(([k]) => !/^seal\.(check\.\d|verify\.)/.test(k)).map(([, v]) => v).join('\n').replace(/\{\w+\}/g, '');
  assert.ok(!/[–—]/.test(text), 'no en or em dashes');
  for (const w of [/\bOCSP\b/, /\bCRL\b/, /\bTSA\b/, /\btoken\b/i, /\brevo[ck]/i, /\bQTST\b/, /\bhash\b/i, /\banchor\b/i, /\bX\.509\b/, /\bcolor\b/i, /\borganiz/i])
    assert.ok(!w.test(w.source.includes('revo') ? plain : text), String(w));
  /* "timestamp authority" is explained once, at its first use in the report */
  const explained = Object.entries(WORDS).filter(([, v]) => /timestamp authority is an independent service/.test(v));
  assert.deepEqual(explained.map(([k]) => k), ['seal.report.time.authority']);
  /* and nothing in the summary, which comes before it, uses the term */
  for (const k of ['seal.report.title', 'seal.report.id', 'seal.report.kind', 'seal.report.date', 'seal.report.fingerprint', 'seal.report.q.unchanged', 'seal.report.q.time',
    ...Object.keys(WORDS).filter(k => /^seal\.report\.(level|unchanged)\.|^seal\.kind\./.test(k))]) assert.ok(!/timestamp authority/.test(WORDS[k]), k);
  for (const [k, v] of Object.entries(WORDS)) { assert.equal(typeof v, 'string', k); assert.ok(v.trim().length > 0, k); }
});

/* every placeholder a template uses is a value the module passes with that key */
const tr = calls => (key, values) => { calls.push([key, values]); const w = WORDS[key]; return w === undefined ? `MISSING ${key}` : w.replace(/\{(\w+)\}/g, (m, n) => values && n in values ? values[n] : `MISSING{${n}}`); };
test('a real report in these words: every key found, every placeholder filled', async () => {
  const dir = fileURLToPath(new URL('./fixtures/revocation/', import.meta.url));
  const rv = n => new Uint8Array(readFileSync(dir + n));
  const RECORD = JSON.parse(readFileSync(dir + 'record.json', 'utf8'));
  const f = await R.sealFile(RECORD, { reply: rv('token.tsr'), nonce: null, roots: [rv('root.der')], revocation: [{ kind: 'ocsp', der: rv('ocsp-tsa-good.der') }] });
  const local = await R.sealFile(RECORD);
  for (const [file, opts] of [[f, { roots: [rv('root.der')] }], [f, {}], [local, {}], ['junk', {}]]) {
    const calls = [], v = await R.verifyFile(file, opts), q = await D.qualifiedFile([], file);
    const rep = D.verificationReport(v, tr(calls), { file, qualified: q });
    assert.ok(!rep.text.includes('MISSING'), rep.text);
  }
});

/* task 11: the lists verdict.mjs keeps are the codes the sources produce */
test('the report knows every message, reason and why code the sources produce, and no others', () => {
  const messages = uniq([...all(/say\('([a-z-]+)'/g, verifyBody).filter(c => !c.endsWith('-')), ...DYNAMIC_MESSAGES, ...all(/code: '([a-z-]+)'/g, revocationOf), 'file-unreadable']);
  assert.deepEqual([...D.MESSAGE_CODES].sort(), messages.sort());
  const reasons = uniq([...all(/part\((?:PASS|FAIL|NOT_CHECKED|NOT_COVERED|NOT_APPLICABLE),\s*'([a-z-]+)'/g, verdictSrc),
    ...branches(/part\(([^;]*)/g, verdictSrc), ...TOKEN_FAILS.map(c => 'token-' + c), ...QUALIFIED_CODES].filter(c => !c.endsWith('-')));
  assert.deepEqual([...D.REASON_CODES].sort(), reasons.sort());
  assert.deepEqual([...D.WHY_CODES].sort(), uniq(all(/reason: '([a-z-]+)'/g, revocationOf)).sort());
});

/* task 11: a report in these words never shows a code: no key, no hyphenated or camel-case code word, no {placeholder} */
const CODE = /\bseal\.[a-z]|\b[a-z]+(?:-[a-z]+)+\b|\b[a-z]+[A-Z][a-zA-Z]*\b|\{\w+\}|undefined|null|\[object/;
async function scenarios() {
  const dir = fileURLToPath(new URL('./fixtures/revocation/', import.meta.url));
  const rv = n => new Uint8Array(readFileSync(dir + n));
  const RECORD = JSON.parse(readFileSync(dir + 'record.json', 'utf8'));
  const ROOT = rv('root.der');
  const svc = { country: 'ZZ', tsp: 'Made up provider', name: 'Made up QTST', type: QTST, status: GRANTED, start: '2020-01-01T00:00:00Z', startMs: Date.parse('2020-01-01T00:00:00Z'), certs: [ROOT], history: [], listIssued: '2026-11-01T00:00:00Z' };
  const good = await R.sealFile(RECORD, { reply: rv('token.tsr'), nonce: null, roots: [ROOT], revocation: [{ kind: 'ocsp', der: rv('ocsp-tsa-good.der') }, { kind: 'crl', der: rv('crl-root-good.der') }] });
  const local = await R.sealFile(RECORD);
  const changed = JSON.parse(JSON.stringify(good)); changed.record.serial += 1;
  const revoked = JSON.parse(JSON.stringify(good)); revoked.stamp.revocation[0].data = R.toBase64(rv('ocsp-tsa-revoked.der')); revoked.statement = R.statementFor(revoked.record, revoked.stamp);
  const short = S.recordId(RECORD.date, RECORD.serial, S.recordCode(local.fingerprint.sha256, 8));
  const data = await R.sealFile(await R.dataRecord({ values: [], program: { version: RECORD.program.version }, installation: RECORD.installation, date: RECORD.date, serial: RECORD.serial + 1, data: await R.dataFingerprint({ rows: [[1]] }), plan: good }));
  return [
    ['good, qualified, typed ID right', good, { services: [svc], roots: [ROOT], expectId: good.id.toLowerCase() }],
    ['good, no roots, no list', good, {}],
    ['typed ID wrong', good, { services: [svc], roots: [ROOT], expectId: good.id.replace(/-0001-/, '-0002-') }],
    ['changed record', changed, { services: [svc], roots: [ROOT] }],
    ['withdrawn certificate', revoked, { services: [svc], roots: [ROOT] }],
    ['sealed locally', local, { services: [svc] }],
    ['short ID', { ...local, version: 1, id: short }, { expectId: short }],
    ['data seal, plan not given', data, { services: [svc], roots: [ROOT] }],
    ['data seal, plan given', data, { services: [svc], roots: [ROOT], plan: good }],
    ['junk', '{"not":"a seal"}', { services: [svc] }],
  ];
}
test('reports in these words for good, bad, unchecked and plan-less records: plain words only, the five questions in order', async () => {
  for (const [name, file, opts] of await scenarios()) {
    const calls = [], { report } = await D.checkFile(file, opts, tr(calls));
    assert.deepEqual(report.sections.map(s => s.id), ['summary', 'unchanged', 'time', 'qualified', 'not-checked', 'limit'], name);
    for (const line of report.sections.flatMap(s => [s.heading, ...s.lines]))
      assert.ok(!CODE.test(line.replace(/TLY-[0-9A-Z-]+/g, '').replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, '')), name + ': ' + line);
    for (const [, values] of calls) for (const v of Object.values(values)) assert.notEqual(v, undefined);
  }
});

/* V2: no word of approval in any line or headline the check lines write (whole words, any case); "EU trusted list" is a name */
test('V2: the check lines and headlines never say verified, valid, trusted, authentic or genuine', () => {
  const keys = uniq([...Object.keys(WORDS).filter(k => /^seal\.(verify|check)\./.test(k)), ...D.LINE_KEYS, ...D.LINE_MESSAGE_KEYS]);
  assert.ok(keys.length > 80);
  for (const k of keys) {
    const v = WORDS[k].replace(/EU trusted list/g, '');
    assert.ok(!/\b(verified|valid|trusted|authentic|genuine)\b/i.test(v), k + ': ' + WORDS[k]);
  }
  assert.ok(/\btrusted\b/.test(WORDS['seal.check.9.passed']));   /* the proper name is kept, and the scan sees past it */
});
