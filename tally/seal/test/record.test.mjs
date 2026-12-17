/* Tests for the seal record (seal task 5). Run from tally/seal:  node --test
   Token paths use a made-up authority (test/forge.mjs): the two real tokens in test/fixtures/ were made for the
   sample plan's own bytes, not for a record in this format, so they cannot honestly be attached to one. The real
   Sectigo token is used once, as "a token from another record". */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as S from '../seal.mjs';
import * as R from '../record.mjs';
import * as F from './forge.mjs';

const fx = name => new Uint8Array(readFileSync(fileURLToPath(new URL('./fixtures/' + name, import.meta.url))));
const INST = 'ABCDEFGHJKMNPQRSTVWXYZ01';
const T = new Date(Date.UTC(2026, 10, 18, 12, 0, 0));
const refused = code => e => { if (e instanceof S.SealError && e.code === code) return true; throw new Error('expected ' + code + ', got ' + (e.code || e.message)); };
const planInput = (o = {}) => ({
  program: { version: '0.4.0' }, questionSet: { id: 'tally-core', version: '2026-11-18' }, installation: INST, date: '2026-11-18', serial: 1,
  answers: { q_question: 'Does treatment A change wing length?', s_unit: 'fly', s_groups: ['control', 'treatment A'], r_pick: 'tally', r_codes: 'codes' },
  derived: { unit: 'one fly', n: 24, perGroup: 12, countsAsOne: 'Each fly is measured once.', mainMeasure: 'wing length', direction: 'two-sided', policy: '1', treeRow: 'T2' },
  ...o,
});
const clone = o => JSON.parse(JSON.stringify(o));
const fpBytes = f => Uint8Array.from(f.fingerprint.sha512.match(/../g).map(x => parseInt(x, 16)));
async function stampFor(file, auth, time = T) {
  return F.token({ hash: fpBytes(file), signerCert: auth.signer, signerKeys: auth.signerKeys, certs: [auth.signer.der, auth.inter.der], time });
}
let AUTH, OTHER;
const auth = async () => (AUTH ||= await F.authority());
const otherAuth = async () => (OTHER ||= await F.authority());
async function stampedPlan(input = planInput(), roots) {
  const a = await auth(), rec = R.planRecord(input), local = await R.sealFile(rec);
  return R.sealFile(rec, { reply: await stampFor(local, a), roots: roots === undefined ? [a.root.der] : roots });
}
const codes = v => v.messages.map(m => m.code);

/* ---- building ---- */
test('plan record: fixed fields, nothing else; ID beside it, not inside', async () => {
  const r = R.planRecord(planInput());
  assert.deepEqual(Object.keys(r).sort(), [...R.PLAN_FIELDS].sort());
  assert.deepEqual(r.program, { name: 'Tally', version: '0.4.0' });
  const f = await R.sealFile(r);
  assert.match(f.id, /^TLY-20261118-0001-(?:[0-9A-HJKMNP-TV-Z]{5}-){5}[0-9A-HJKMNP-TV-Z]{2}$/); assert.equal(f.version, 2);
  assert.equal(f.id, await S.recordIdFor(r, '2026-11-18', 1));
  assert.ok(!JSON.stringify(r).includes(f.id));
  assert.deepEqual(f.fingerprint, await S.fingerprint(r));
});

test('plan record: refuses personal fields, unknown or missing input, bad date, serial, installation', () => {
  assert.throws(() => R.planRecord(planInput({ answers: { q: { email: 'x@y.z' } } })), refused('personal-field'));
  assert.throws(() => R.planRecord(planInput({ derived: { Author: 'A' } })), refused('personal-field'));
  assert.throws(() => R.planRecord(planInput({ title: 'x' })), refused('bad-input'));
  const missing = planInput(); delete missing.derived;
  assert.throws(() => R.planRecord(missing), refused('bad-input'));
  assert.throws(() => R.planRecord(planInput({ date: '2026-02-30' })), refused('bad-date'));
  assert.throws(() => R.planRecord(planInput({ serial: 0 })), refused('bad-serial'));
  assert.throws(() => R.planRecord(planInput({ installation: 'abc' })), refused('bad-installation'));
  assert.throws(() => R.planRecord(planInput({ program: { version: '1', name: 'Other' } })), refused('bad-program'));
  assert.throws(() => R.planRecord(planInput({ answers: { a: NaN } })), refused('canonical-number'));
});

test('plan record: a getter that changes its value cannot make two different records', async () => {
  let n = 0; const answers = { get q() { return 'v' + (n++); } };
  const r = R.planRecord(planInput({ answers }));
  assert.equal(r.answers.q, 'v0');
  assert.deepEqual((await R.sealFile(r)).fingerprint, (await R.sealFile(r)).fingerprint);
});

/* ---- local seal ---- */
test('local seal: says "sealed on this computer; no outside timestamp", never more', async () => {
  const f = await R.sealFile(R.planRecord(planInput()));
  assert.equal(f.stamp, null);
  assert.deepEqual(f.statement.map(s => s.code), ['sealed-locally', 'no-outside-timestamp', 'does-not-prove-science']);
  const v = await R.verifyFile(R.fileText(f));
  assert.equal(v.ok, true); assert.equal(v.level, 'local');
  assert.equal(v.checks.token, 'none'); assert.equal(v.checks.root, 'none');
  assert.deepEqual(codes(v), ['no-personal-key', 'no-outside-timestamp', 'self-consistent-only']);   /* version 2: no signer (identity task 2) */
});

test('a changed answer is detected (record changed, ID differs)', async () => {
  const f = clone(await R.sealFile(R.planRecord(planInput())));
  f.record.answers.r_pick = 'me';
  const v = await R.verifyFile(f);
  assert.equal(v.ok, false); assert.equal(v.level, 'changed');
  assert.equal(v.checks.record, 'changed'); assert.equal(v.checks.id, 'differs');
  assert.ok(codes(v).includes('record-changed'));
});

test('a changed date is detected; with the fingerprint and ID recomputed, only a token catches it', async () => {
  const f = clone(await R.sealFile(R.planRecord(planInput())));
  f.record.date = '2026-11-17';
  let v = await R.verifyFile(f);
  assert.equal(v.checks.record, 'changed'); assert.equal(v.checks.id, 'differs'); assert.equal(v.ok, false);
  /* a forger recomputes everything: a local seal cannot tell (and says so), a stamped one can */
  const forged = await R.sealFile(f.record);
  v = await R.verifyFile(forged);
  assert.equal(v.ok, true); assert.equal(v.level, 'local'); assert.ok(codes(v).includes('self-consistent-only'));
  const s = clone(await stampedPlan());
  s.record.date = '2026-11-17';
  const re = await R.sealFile(s.record);
  s.fingerprint = re.fingerprint; s.id = re.id;
  v = await R.verifyFile(s, { roots: [(await auth()).root.der] });
  assert.equal(v.ok, false); assert.equal(v.checks.record, 'unchanged'); assert.equal(v.checks.token, 'other-record');
});

test('expectSha256: a fingerprint held elsewhere is compared', async () => {
  const f = await R.sealFile(R.planRecord(planInput()));
  assert.equal((await R.verifyFile(f, { expectSha256: f.fingerprint.sha256.toUpperCase() })).checks.expected, 'matches');
  const v = await R.verifyFile(f, { expectSha256: '0'.repeat(64) });
  assert.equal(v.checks.expected, 'differs'); assert.equal(v.ok, false);
});

/* ---- stamped ---- */
test('stamped with a made-up authority: verified only against a given root; signature only without; untrusted with another', async () => {
  const a = await auth(), f = await stampedPlan();
  assert.ok(f.stamp.root && f.stamp.token);
  assert.deepEqual(f.statement.map(s => s.code), ['timestamped', 'verified-against-root', 'not-checked', 'does-not-prove-science']);
  assert.deepEqual(f.statement[2].values.items, ['revocation', 'trusted-list', 'policy']);
  let v = await R.verifyFile(R.fileText(f), { roots: [a.root.der] });
  assert.equal(v.ok, true); assert.equal(v.level, 'verified'); assert.equal(v.time, T.toISOString()); assert.equal(v.checks.storedRoot, 'consistent');
  v = await R.verifyFile(f);
  assert.equal(v.ok, true); assert.equal(v.level, 'stamped'); assert.equal(v.checks.root, 'not-given');
  assert.ok(v.notChecked.includes('certificate-chain'));
  v = await R.verifyFile(f, { roots: [(await otherAuth()).root.der] });
  assert.equal(v.ok, false); assert.equal(v.checks.root, 'untrusted'); assert.equal(v.checks.token, 'matches');
});

test('stamped without a verified root: says so, and the file never claims a root', async () => {
  const f = await stampedPlan(planInput(), false);
  assert.equal(f.stamp.root, null);
  assert.deepEqual(f.statement.map(s => s.code), ['timestamped', 'root-not-verified', 'not-checked', 'does-not-prove-science']);
  const v = await R.verifyFile(f, { roots: [(await auth()).root.der] });
  assert.equal(v.ok, true); assert.equal(v.level, 'verified'); assert.equal(v.checks.storedRoot, 'none');
});

test('sealFile refuses a reply for another record, from an untrusted root, or dated before the record', async () => {
  const a = await auth(), rec = R.planRecord(planInput()), local = await R.sealFile(rec);
  const otherLocal = await R.sealFile(R.planRecord(planInput({ serial: 2 })));
  await assert.rejects(R.sealFile(rec, { reply: await stampFor(otherLocal, a), roots: [a.root.der] }), refused('imprint-mismatch'));
  await assert.rejects(R.sealFile(rec, { reply: await stampFor(local, a), roots: [(await otherAuth()).root.der] }), refused('chain-broken'));   /* same root name, other key */
  await assert.rejects(R.sealFile(rec, { reply: await stampFor(local, a, new Date(Date.UTC(2026, 10, 17, 23, 59))), roots: [a.root.der] }), refused('stamp-before-date'));
  await assert.rejects(R.sealFile(rec, { reply: await stampFor(local, a) }), refused('no-trust-anchors'));
});

test('a token from another record is detected (made-up authority, and the real Sectigo token)', async () => {
  const a = await auth(), f = clone(await stampedPlan()), other = await stampedPlan(planInput({ serial: 2 }));
  f.stamp.token = other.stamp.token;
  let v = await R.verifyFile(f, { roots: [a.root.der] });
  assert.equal(v.ok, false); assert.equal(v.checks.token, 'other-record'); assert.ok(codes(v).includes('token-other-record'));
  /* the real Sectigo token (for the sample plan's bytes), cut out of its reply */
  const real = S.certificatesIn(fx('sectigo.tsr')).length && await S.readResponse(fx('sectigo.tsr'), { hash: await S.digest('SHA-512', S.canonicalBytes(JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/sample-plan.json', import.meta.url)), 'utf8')))), roots: false });
  f.stamp.token = R.toBase64(real.token);
  v = await R.verifyFile(f);
  assert.equal(v.ok, false); assert.equal(v.checks.token, 'other-record');
});

test('a damaged token, a changed stored time, a false stored root are detected', async () => {
  const a = await auth(), f = await stampedPlan();
  const g = clone(f); const b = R.fromBase64(g.stamp.token); b[b.length - 10] ^= 1; g.stamp.token = R.toBase64(b);
  assert.equal((await R.verifyFile(g, { roots: [a.root.der] })).checks.token, 'invalid');
  const h = clone(f); h.stamp.time = '2026-11-18T11:00:00.000Z'; h.statement[0].values.time = h.stamp.time;
  assert.equal((await R.verifyFile(h, { roots: [a.root.der] })).checks.token, 'time-differs');
  const o = await otherAuth(), k = clone(f);
  k.stamp.root = R.toBase64(o.root.der); k.stamp.rootSha256 = S.toHex(await S.digest('SHA-256', o.root.der)); k.statement[1].values.root = k.stamp.rootSha256;
  const v = await R.verifyFile(k);
  assert.equal(v.checks.storedRoot, 'inconsistent'); assert.equal(v.ok, false);
});

/* ---- fields added or removed ---- */
test('fields added or removed, a repeated field, an inflated statement: each detected', async () => {
  const f = await stampedPlan(), roots = [(await auth()).root.der];
  const cases = [
    g => { g.extra = 1; }, g => { delete g.statement; }, g => { g.record.title = 'x'; }, g => { delete g.record.derived; },
    g => { g.stamp.policy = '1.2'; }, g => { delete g.stamp.rootSha256; }, g => { g.fingerprint.md5 = '00'; }, g => { g.version = 3; },
  ];
  for (const c of cases) { const g = clone(f); c(g); const v = await R.verifyFile(g, { roots }); assert.equal(v.ok, false); assert.equal(v.level, 'unreadable'); assert.equal(v.checks.shape, 'fail'); }
  /* inside answers a field may be anything, so an added one changes the record */
  const g = clone(f); g.record.answers.extra = 'x';
  let v = await R.verifyFile(g, { roots }); assert.equal(v.checks.record, 'changed'); assert.equal(v.ok, false);
  /* a statement claiming a timestamp the file does not have */
  const l = clone(await R.sealFile(R.planRecord(planInput())));
  l.statement = [{ code: 'timestamped', values: { time: T.toISOString() } }, { code: 'does-not-prove-science', values: {} }];
  v = await R.verifyFile(l); assert.equal(v.checks.statement, 'differs'); assert.equal(v.ok, false);
  /* a repeated field in the text: JSON.parse would silently keep the second */
  const text = R.fileText(await R.sealFile(R.planRecord(planInput())));
  v = await R.verifyFile(text.replace('"format": "tally-seal",', '"format": "tally-seal",\n  "id": "TLY-20261118-0001-00000000",'));
  assert.equal(v.level, 'unreadable'); assert.deepEqual(v.messages[0], { code: 'file-unreadable', values: { reason: 'repeated-field' } });
  assert.equal((await R.verifyFile('{"a":')).level, 'unreadable');
});

/* ---- data seal ---- */
async function dataSeal(planFile, o = {}) {
  const rec = await R.dataRecord({ values: [], program: { version: '0.4.0' }, installation: INST, date: '2026-11-19', serial: 2,
    data: await R.dataFingerprint({ rows: [[1, 'control', 2.31], [2, 'treatment A', 2.47]] }), plan: planFile, ...o });
  return R.sealFile(rec);
}
test('data seal: names the plan by ID, fingerprint and token; verifies against the right plan file', async () => {
  const a = await auth(), plan = await stampedPlan(), data = await dataSeal(plan);
  assert.deepEqual(Object.keys(data.record).sort(), [...R.DATA_FIELDS].sort());
  assert.deepEqual(data.record.plan, { id: plan.id, sha256: plan.fingerprint.sha256, sha512: plan.fingerprint.sha512, token: plan.stamp.token });
  assert.equal(data.statement.find(s => s.code === 'data-under-plan').values.plan, plan.id);
  const v = await R.verifyFile(R.fileText(data), { roots: [a.root.der], plan: R.fileText(plan) });
  assert.equal(v.ok, true); assert.equal(v.checks.plan, 'matches'); assert.equal(v.checks.planToken, 'verified'); assert.equal(v.planFile.level, 'verified');
  assert.equal((await R.verifyFile(data)).checks.plan, 'not-given');
});

test('data seal: a swapped plan, a changed plan file, a forged plan reference are detected', async () => {
  const a = await auth(), roots = [a.root.der], plan = await stampedPlan(), other = await stampedPlan(planInput({ serial: 5 }));
  const data = await dataSeal(plan);
  let v = await R.verifyFile(data, { roots, plan: other });
  assert.equal(v.ok, false); assert.equal(v.checks.plan, 'differs');
  const changed = clone(plan); changed.record.derived.n = 30;
  v = await R.verifyFile(data, { roots, plan: changed });
  assert.equal(v.ok, false); assert.equal(v.checks.plan, 'plan-file-fails');
  /* the data record rewritten to name the other plan, everything recomputed: the plan token it carries still names the first */
  const d = clone(data); d.record.plan.sha256 = other.fingerprint.sha256; d.record.plan.sha512 = other.fingerprint.sha512; d.record.plan.id = other.id;
  const re = await R.sealFile(d.record); d.fingerprint = re.fingerprint; d.id = re.id; d.statement = re.statement;
  v = await R.verifyFile(d, { roots, plan: other });
  assert.equal(v.ok, false); assert.equal(v.checks.planToken, 'other-record');
  /* a plan stamped after the data were sealed: reported, not a failure */
  const local = await R.sealFile(R.planRecord(planInput({ serial: 7 })));
  const dl = await dataSeal(local);
  const later = await R.sealFile(local.record, { reply: await stampFor(local, a), roots });
  v = await R.verifyFile(dl, { roots, plan: later });
  assert.equal(v.ok, true); assert.equal(v.checks.plan, 'matches'); assert.ok(codes(v).includes('plan-stamped-after-data-seal'));
});

test('data record: refuses a changed plan, a non-plan, data dated before the plan, a bad fingerprint', async () => {
  const plan = await stampedPlan(), changed = clone(plan); changed.record.answers.r_pick = 'me';
  await assert.rejects(dataSeal(changed), refused('bad-plan'));
  await assert.rejects(dataSeal(await dataSeal(plan)), refused('bad-plan'));
  await assert.rejects(dataSeal(plan, { date: '2026-11-17' }), refused('bad-date'));
  await assert.rejects(dataSeal(plan, { data: { sha256: 'x', sha512: 'y', bytes: 1 } }), refused('bad-data-fingerprint'));
  const bytes = new TextEncoder().encode('id,group,wing\n1,control,2.31\n');
  assert.equal((await R.dataFingerprint(bytes)).sha256, S.toHex(await S.digest('SHA-256', bytes)));
});

/* ---- small parts ---- */
test('base64: round trip, one form only', () => {
  for (let n = 0; n < 40; n++) { const b = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 255); assert.deepEqual(R.fromBase64(R.toBase64(b)), b); assert.equal(R.toBase64(b), Buffer.from(b).toString('base64')); }
  for (const s of ['QQ', 'QR==', 'QQ==\n', 'Q Q==', 'QQ=A']) assert.throws(() => R.fromBase64(s), refused('bad-base64'));
});

test('every message is a code with values, never an English sentence', async () => {
  const plan = await stampedPlan(), data = await dataSeal(plan), other = await stampedPlan(planInput({ serial: 9 }));
  const vs = [await R.verifyFile(data, { plan: other }), await R.verifyFile('{}'), await R.verifyFile(data, { roots: [(await otherAuth()).root.der] })];
  for (const v of vs) for (const m of v.messages) { assert.match(m.code, /^[a-z-]+$/); assert.equal(typeof m.values, 'object'); }
  for (const s of data.statement) assert.match(s.code, /^[a-z-]+$/);
});

/* ---- review of task 5: findings 1 to 3 ---- */
test('review 1: a statement value with no canonical form (1e999, a broken surrogate) gives "unreadable", not a throw', async () => {
  const text = R.fileText(await R.sealFile(R.planRecord(planInput())));
  for (const bad of ['{"code":"x","values":{"n":1e999}}', '{"code":"x","values":{"t":"\\ud800"}}']) {
    const v = await R.verifyFile(text.replace('"statement": [', '"statement": [' + bad + ','));
    assert.equal(v.ok, false); assert.equal(v.level, 'unreadable');
  }
  /* the same inside a plan file given to check a data seal */
  const plan = await R.sealFile(R.planRecord(planInput())), data = await dataSeal(plan);
  const v = await R.verifyFile(data, { plan: R.fileText(plan).replace('"statement": [', '"statement": [{"code":"x","values":{"n":1e999}},') });
  assert.equal(v.ok, false); assert.equal(v.checks.plan, 'plan-file-fails');
});
test('review 2 and 3: opts null, and an object whose getter throws, give a result, not a throw', async () => {
  const f = await R.sealFile(R.planRecord(planInput()));
  assert.equal((await R.verifyFile(f, null)).ok, true);
  const g = clone(f); Object.defineProperty(g, 'id', { get() { throw new Error('boom'); }, enumerable: true });
  const v = await R.verifyFile(g);
  assert.equal(v.level, 'unreadable'); assert.deepEqual(v.messages, [{ code: 'file-unreadable', values: { reason: 'bad-file' } }]);
});
