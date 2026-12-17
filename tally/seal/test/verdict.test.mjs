/* Task 9: qualifiedFile (one verdict for a sealed file) and verificationReport. The made-up authority of the
   revocation fixtures (root, intermediate, signer; tools/make-revocation-fixtures.mjs) stands in for a qualified
   service: the services list is built here as readTrustLists returns it. Times come from the token, never the clock. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as R from '../record.mjs';
import * as D from '../verdict.mjs';
import { QTST, GRANTED } from '../trustlist.mjs';

const dir = fileURLToPath(new URL('./fixtures/revocation/', import.meta.url));
const rv = n => new Uint8Array(readFileSync(join(dir, n)));
const item = n => ({ kind: n.startsWith('ocsp') ? 'ocsp' : 'crl', der: rv(n + '.der') });
const RECORD = JSON.parse(readFileSync(join(dir, 'record.json'), 'utf8'));
const ROOT = rv('root.der'), INTER = rv('inter.der'), TSA = rv('tsa.der');
const WITHDRAWN = 'http://uri.etsi.org/TrstSvc/TrustedList/Svcstatus/withdrawn';
const T0 = '2020-01-01T00:00:00Z', AFTER = '2030-01-01T00:00:00Z';   /* fixed dates: the token is of 18 November 2026 */
const svc = (cert, o = {}) => ({ country: 'ZZ', tsp: o.tsp || 'Made-up provider', name: o.name || 'Made-up QTST', type: o.type || QTST, status: o.status || GRANTED,
  start: o.start || T0, startMs: Date.parse(o.start || T0), certs: [cert], history: o.history || [], listIssued: '2026-11-01T00:00:00Z' });
const sealWith = (names, roots = [ROOT]) => R.sealFile(RECORD, { reply: rv('token.tsr'), nonce: null, roots, revocation: names && names.map(item) });
const swapRevocation = (f, names) => { const g = JSON.parse(JSON.stringify(f)); g.stamp.revocation = names.map(n => ({ kind: item(n).kind, data: R.toBase64(rv(n + '.der')) })); g.statement = R.statementFor(g.record, g.stamp); return g; };
const statuses = q => Object.fromEntries(D.PARTS.map(k => [k, q.parts[k].status]));

test('qualified: chain to a listed, granted service and every certificate below it covered by stored data saying good', async () => {
  const f = await sealWith(['ocsp-tsa-good', 'crl-root-good']);
  const q = await D.qualifiedFile([svc(ROOT)], R.fileText(f));
  assert.equal(q.verdict, 'qualified');
  assert.deepEqual(statuses(q), { file: 'pass', plan: 'not-applicable', timestamp: 'pass', qualified: 'pass', revocation: 'pass' });
  assert.equal(q.service.name, 'Made-up QTST'); assert.equal(q.time, '2026-11-18T21:14:02.000Z');
  assert.equal(q.parts.revocation.values.certificates, 2);
  assert.equal((await D.qualifiedFile([svc(ROOT)], f)).verdict, 'qualified');   /* object in, same answer */
});

test('the signer is the listed certificate itself: revocation not applicable (the list status is the check), still qualified', async () => {
  const f = await sealWith(null);
  const q = await D.qualifiedFile([svc(TSA)], f);
  assert.equal(q.verdict, 'qualified');
  assert.equal(q.parts.revocation.status, 'not-applicable'); assert.equal(q.parts.revocation.reason, 'signer-is-listed-service');
});

test('not checked is never passed: no stored data, part covered, no trusted list, no timestamp all give incomplete', async () => {
  const none = await D.qualifiedFile([svc(ROOT)], await sealWith(null));
  assert.equal(none.verdict, 'incomplete'); assert.equal(none.parts.revocation.status, 'not-checked'); assert.equal(none.parts.revocation.reason, 'no-data');
  const part = await D.qualifiedFile([svc(ROOT)], await sealWith(['ocsp-tsa-good']));
  assert.equal(part.verdict, 'incomplete'); assert.equal(part.parts.revocation.status, 'not-covered');
  assert.deepEqual(part.parts.revocation.values.certificates, ['Revocation test intermediate (made up)']);
  for (const services of [[], undefined, 'x']) {
    const q = await D.qualifiedFile(services, await sealWith(['ocsp-tsa-good', 'crl-root-good']));
    assert.equal(q.verdict, 'incomplete'); assert.equal(q.parts.qualified.status, 'not-checked'); assert.equal(q.parts.qualified.reason, 'no-trusted-list');
  }
  const local = await D.qualifiedFile([svc(ROOT)], await R.sealFile(RECORD));
  assert.equal(local.verdict, 'incomplete'); assert.deepEqual(statuses(local), { file: 'pass', plan: 'not-applicable', timestamp: 'not-checked', qualified: 'not-checked', revocation: 'not-checked' });
});

test('not qualified: service not listed, withdrawn at the time, listed only later, or of another type', async () => {
  const f = await sealWith(['ocsp-tsa-good', 'crl-root-good']);
  const other = await D.qualifiedFile([svc(rv('unrelated.der'))], f);
  assert.equal(other.verdict, 'not-qualified'); assert.equal(other.parts.qualified.reason, 'not-on-list'); assert.equal(other.parts.revocation.status, 'not-checked');
  const withdrawn = await D.qualifiedFile([svc(ROOT, { status: WITHDRAWN, start: '2026-01-01T00:00:00Z', history: [{ type: QTST, status: GRANTED, start: T0, startMs: Date.parse(T0), certs: [] }] })], f);
  assert.equal(withdrawn.verdict, 'not-qualified'); assert.equal(withdrawn.parts.qualified.reason, 'not-granted-at-time');
  const later = await D.qualifiedFile([svc(ROOT, { start: AFTER })], f);
  assert.equal(later.verdict, 'not-qualified'); assert.equal(later.parts.qualified.reason, 'not-yet-listed');
  const wrongType = await D.qualifiedFile([svc(ROOT, { type: 'http://uri.etsi.org/TrstSvc/Svctype/CA/QC' })], f);
  assert.equal(wrongType.verdict, 'not-qualified'); assert.notEqual(wrongType.parts.qualified.status, 'pass');
});

test('revoked, unrelated, stale or broken stored data swapped into the file: never qualified', async () => {
  const f = await sealWith(['ocsp-tsa-good', 'crl-root-good']);
  for (const [names, reason] of [[['ocsp-tsa-revoked', 'crl-root-good'], 'certificate-revoked'], [['ocsp-tsa-good', 'crl-root-revoked'], 'certificate-revoked'],
    [['ocsp-other-good', 'crl-root-good'], 'revocation-data-invalid'], [['ocsp-tsa-wrong-key', 'crl-root-good'], 'revocation-data-invalid'], [['crl-inter-old', 'crl-root-good'], 'revocation-data-invalid']]) {
    const q = await D.qualifiedFile([svc(ROOT)], swapRevocation(f, names));
    assert.equal(q.verdict, 'not-qualified', names.join(' + ')); assert.equal(q.parts.revocation.status, 'fail'); assert.equal(q.parts.revocation.reason, reason, names.join(' + '));
  }
  const g = JSON.parse(JSON.stringify(f)); g.stamp.revocation[0].data = 'AAAA';
  assert.equal((await D.qualifiedFile([svc(ROOT)], g)).verdict, 'not-qualified');
});

test('a changed record, token or statement, or junk, fails the file part and is never qualified; nothing throws', async () => {
  const f = await sealWith(['ocsp-tsa-good', 'crl-root-good']);
  const changed = JSON.parse(JSON.stringify(f)); changed.record.serial = changed.record.serial + 1;
  const statement = JSON.parse(JSON.stringify(f)); statement.statement.pop();
  const token = JSON.parse(JSON.stringify(f)); token.stamp.token = token.stamp.token.slice(0, -8) + 'AAAAAAAA';
  const hostile = { get format() { throw new Error('x'); } };
  for (const bad of [changed, statement, token, '{', '', null, 42, hostile, '{"format":"tally-seal"}']) {
    const q = await D.qualifiedFile([svc(ROOT)], bad);
    assert.equal(q.verdict, 'not-qualified'); assert.equal(q.parts.file.status, 'fail');
    for (const k of ['plan', 'timestamp', 'qualified', 'revocation']) assert.notEqual(q.parts[k].status, 'pass');
  }
});

/* a words table for the tests only; the page brings its own through tr() */
const words = (key, v) => key + (Object.keys(v).length ? ' ' + JSON.stringify(v) : '');
test('report: the five questions in order, with ID, date, fingerprint and time; not checked never under passed (task 11)', async () => {
  const f = await sealWith(['ocsp-tsa-good', 'crl-root-good']);
  const v = await R.verifyFile(f);   /* no roots: root not given */
  const rep = D.verificationReport(v, words, { file: f, qualified: await D.qualifiedFile([svc(ROOT)], f) });
  assert.deepEqual(rep.sections.map(s => s.id), ['summary', 'unchanged', 'time', 'qualified', 'not-checked', 'limit']);
  const sec = id => rep.sections.find(s => s.id === id).lines.join('\n');
  assert.match(sec('summary'), /seal\.report\.level\.stamped/);
  assert.ok(sec('summary').includes(f.id)); assert.ok(sec('summary').includes(f.fingerprint.sha256)); assert.ok(sec('summary').includes(RECORD.date));
  assert.ok(sec('time').includes('2026-11-18T21:14:02.000Z'));
  assert.deepEqual(rep.answers, { unchanged: 'unconfirmed', time: 'stamped', qualified: 'qualified' });
  assert.ok(sec('unchanged').includes('seal.report.passed {"check":"seal.check.record","result":"seal.result.unchanged"}'));
  assert.ok(sec('not-checked').includes('seal.report.not-checked {"check":"seal.check.root","result":"seal.result.not-given"}'));
  assert.ok(sec('not-checked').includes('"check":"seal.check.revocation","result":"seal.result.not-checked"'));
  assert.ok(!/seal\.report\.passed[^\n]*(not-given|not-checked|revocation)/.test(rep.text));
  assert.ok(rep.text.endsWith('- seal.report.limit\n'));
  const all = rep.sections.flatMap(s => s.lines).concat(rep.sections.map(s => s.heading));
  assert.deepEqual([...new Set(all.map(l => l.split(' ')[0]).filter(k => k.startsWith('seal.report.')))].filter(k => !D.REPORT_KEYS.includes(k)), []);
  /* the same file with roots: confirmed time, and "yes" to question 1 */
  const ok = D.verificationReport(await R.verifyFile(f, { roots: [ROOT] }), words, { file: f, qualified: await D.qualifiedFile([svc(ROOT)], f) });
  assert.deepEqual(ok.answers, { unchanged: 'yes', time: 'verified', qualified: 'qualified' });
});

test('report: every value from the file reaches tr escaped; a hostile result or file never throws and is never reported as passed', async () => {
  const f = await sealWith(null);
  const evil = '<img src=x onerror=alert(1)>"\'&';
  const v = await R.verifyFile(f);
  v.messages.push({ code: '<b>', values: { x: evil, list: [evil], deep: { y: evil } } });
  v.checks[evil] = 'pass';
  const seen = [];
  const rep = D.verificationReport(v, (key, values) => { seen.push(key, JSON.stringify(values)); return key + ' ' + Object.values(values).map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); }, { file: f });
  for (const s of seen) { assert.ok(!/[<>]/.test(s.replace(/\\"/g, '')), s); }
  assert.ok(!rep.text.includes('<img')); assert.ok(rep.text.includes('&lt;img'));
  for (const bad of [null, undefined, 42, 'x', { level: 'verified', checks: { token: 'not-checked' } }, { level: '<x>', checks: null, messages: 'x' }]) {
    const r = D.verificationReport(bad, words, { file: '{bad' });
    assert.equal(typeof r.text, 'string');
    assert.ok(!r.text.split('\n').some(l => l.includes('seal.report.passed') && /not-checked|not-given|unknown/.test(l)));
    assert.notEqual(r.answers.unchanged, 'yes');
  }
  assert.match(D.verificationReport({ level: '<x>' }, words).text, /level\.unreadable/);
  /* a result that claims more than its checks: read as the worse level */
  const forged = D.verificationReport({ ok: true, level: 'verified', checks: { shape: 'pass', record: 'unchanged', token: 'matches', root: 'not-given' }, time: 'x' }, words);
  assert.match(forged.text, /level\.changed/); assert.notEqual(forged.answers.unchanged, 'yes');
  const hidden = D.verificationReport({ ok: true, level: 'local', checks: { shape: 'pass', record: 'unchanged', token: 'none', mystery: 'revoked' } }, words);
  assert.match(hidden.text, /seal\.report\.failed \{"check":"seal\.check\.unknown"/); assert.equal(hidden.answers.unchanged, 'fails');
  assert.throws(() => D.verificationReport(v, null), e => e.code === 'bad-input');
});

/* review task 9, finding 1: a data seal is qualified only with its plan given, stamped and itself qualified */
import * as S from '../seal.mjs';
import * as F from './forge.mjs';
async function dataSeal(planFile) {
  const a = await F.authority();
  const rec = await R.dataRecord({ values: [], program: { version: RECORD.program.version }, installation: RECORD.installation, date: RECORD.date, serial: RECORD.serial + 1,
    data: await R.dataFingerprint({ rows: [[1, 2]] }), plan: planFile });
  const fp = await S.fingerprint(rec);
  const reply = await F.token({ hash: S.fromHex(fp.sha512), signerCert: a.signer, signerKeys: a.signerKeys, certs: [a.signer.der], time: new Date(Date.UTC(2026, 10, 19, 9)) });
  return { file: await R.sealFile(rec, { reply, nonce: null, roots: [a.signer.der] }), signer: a.signer.der };
}
test('data seal: qualified only when its plan is given, stamped and qualified; otherwise incomplete or not qualified', async () => {
  const plan = await sealWith(['ocsp-tsa-good', 'crl-root-good']);
  const { file, signer } = await dataSeal(plan);
  const both = [svc(ROOT), svc(signer)];
  const ok = await D.qualifiedFile(both, file, { plan });
  assert.equal(ok.verdict, 'qualified'); assert.equal(ok.parts.plan.status, 'pass'); assert.equal(ok.parts.revocation.status, 'not-applicable');
  const noPlan = await D.qualifiedFile(both, file);
  assert.equal(noPlan.verdict, 'incomplete'); assert.equal(noPlan.parts.plan.reason, 'plan-not-given');
  const planUnlisted = await D.qualifiedFile([svc(signer)], file, { plan });
  assert.equal(planUnlisted.verdict, 'not-qualified'); assert.equal(planUnlisted.parts.plan.reason, 'plan-not-qualified');
  const local = await R.sealFile(RECORD);
  const d2 = await dataSeal(local);
  const unstamped = await D.qualifiedFile([svc(ROOT), svc(d2.signer)], d2.file, { plan: local });
  assert.equal(unstamped.verdict, 'incomplete'); assert.equal(unstamped.parts.plan.reason, 'plan-not-timestamped-at-data-seal');
  const otherPlan = await D.qualifiedFile(both, file, { plan: await sealWith(['ocsp-tsa-good']) });
  assert.notEqual(otherPlan.verdict, 'qualified');
});
test('report recomputes the verdict from the parts: a caller cannot make it say qualified while a part failed', async () => {
  const f = await sealWith(['ocsp-tsa-good', 'crl-root-good']);
  const q = await D.qualifiedFile([svc(ROOT)], f);
  q.parts.revocation = { status: 'fail', reason: 'certificate-revoked', values: {} };
  const rep = D.verificationReport(await R.verifyFile(f), words, { file: f, qualified: q });
  assert.ok(rep.text.includes('verdict.not-qualified')); assert.ok(!rep.text.includes('verdict.qualified'));
  assert.equal(D.verdictOf({}), 'incomplete');
});

test('options of null or another type read as none (review task 9 round 2, polish 1)', async () => {
  const f = await sealWith(['ocsp-tsa-good', 'crl-root-good']);
  const want = statuses(await D.qualifiedFile([svc(ROOT)], f));
  for (const o of [null, 7, 'x']) assert.deepEqual(statuses(await D.qualifiedFile([svc(ROOT)], f, o)), want);
});

/* task 11: the report never combines two files; checkFile runs both checks on the same text, with the typed ID */
test('report: a qualified result of another file is not combined; checkFile compares the typed record number', async () => {
  const f = await sealWith(['ocsp-tsa-good', 'crl-root-good']), local = await R.sealFile({ ...RECORD, serial: RECORD.serial + 1 });
  const mixed = D.verificationReport(await R.verifyFile(local), words, { file: local, qualified: await D.qualifiedFile([svc(ROOT)], f) });
  assert.equal(mixed.answers.qualified, 'incomplete'); assert.match(mixed.text, /qualified\.mismatch/); assert.ok(!mixed.text.includes('verdict.qualified'));
  const right = await D.checkFile(R.fileText(f), { services: [svc(ROOT)], roots: [ROOT], expectId: f.id.toLowerCase().replace(/-/g, ' ') }, words);
  assert.equal(right.result.checks.expectedId, 'matches'); assert.deepEqual(right.report.answers, { unchanged: 'yes', time: 'verified', qualified: 'qualified' });
  const wrong = await D.checkFile(f, { services: [svc(ROOT)], roots: [ROOT], expectId: f.id.replace(/-0001-/, '-0002-') }, words);
  assert.equal(wrong.report.answers.unchanged, 'fails'); assert.match(wrong.report.text, /seal\.expected-id-differs/);
  assert.equal(wrong.report.answers.qualified, 'qualified');   /* the stamp itself is still qualified: question 1 carries the failure */
  const junk = await D.checkFile('{bad', null, words);
  assert.deepEqual(junk.report.answers, { unchanged: 'unreadable', time: 'unknown', qualified: 'not-qualified' });
});

/* review task 11, finding 1: a data seal with a bad plan file is not reported as two different files */
test('report: a data seal checked with a failing plan file reads not qualified, never "not the same file"', async () => {
  const plan = await sealWith(['ocsp-tsa-good', 'crl-root-good']);
  const { file, signer } = await dataSeal(plan);
  const { report } = await D.checkFile(file, { services: [svc(ROOT), svc(signer)], roots: [signer], plan: 'junk' }, words);
  assert.ok(!report.text.includes('qualified.mismatch')); assert.equal(report.answers.qualified, 'not-qualified'); assert.notEqual(report.answers.unchanged, 'yes');
  const hostile = { get checks() { throw new Error('x'); }, level: 'verified', ok: true };
  assert.equal(D.verificationReport(hostile, words).answers.unchanged, 'unreadable');
});
