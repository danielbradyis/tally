/* Value statuses in the data seal (19 November 2026): each value questioned, excluded, corrected or missing at the
   seal is listed in the data record (format 2) with its reason and the trail entry that recorded it, inside the
   signed bytes; an open question and simulated data refuse the seal with their own codes; format 1 data records
   (made before this) still verify. Run from tally/seal:  node --test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as S from '../seal.mjs';
import * as R from '../record.mjs';
import * as D from '../verdict.mjs';
import * as F from './forge.mjs';
import * as H from './keys-helpers.mjs';

const fxText = name => readFileSync(fileURLToPath(new URL('./fixtures/' + name, import.meta.url)), 'utf8');
const WORDS = JSON.parse(readFileSync(fileURLToPath(new URL('../words.json', import.meta.url)), 'utf8'));
const INST = 'ABCDEFGHJKMNPQRSTVWXYZ01';
const T = new Date(Date.UTC(2026, 10, 19, 12, 0, 0));
const clone = o => JSON.parse(JSON.stringify(o));
const refused = code => e => { if (e instanceof S.SealError && e.code === code) return true; throw new Error('expected ' + code + ', got ' + (e.code || e.message)); };
const codes = v => v.messages.map(m => m.code);
const E1 = 'a'.repeat(64), E2 = 'b'.repeat(64), E3 = 'c'.repeat(64);
const VALUES = [
  { value: 'M04,3', status: 'questioned', reason: 'Checked twice; the fly is small.', entry: E1 },
  { value: 'M07,2', status: 'excluded', reason: 'Wing damaged in handling', entry: E2 },
  { value: 'M01,1', status: 'corrected', reason: 'Typed 23.1 for 2.31', entry: E3 },
  { value: 'M09,4', status: 'missing', reason: 'Died', entry: null },
];

let AUTH;
const auth = async () => (AUTH ||= await F.authority());
const fpBytes = hex => Uint8Array.from(hex.match(/../g).map(x => parseInt(x, 16)));
const stamp = async (sha512hex, a) => F.token({ hash: fpBytes(sha512hex), signerCert: a.signer, signerKeys: a.signerKeys, certs: [a.signer.der, a.inter.der], time: T });
async function plan() {
  const rec = R.planRecord({ program: { version: '0.4.0' }, questionSet: { id: 'tally-core', version: '2026-11-18' }, installation: INST, date: '2026-11-18', serial: 1,
    answers: { q_question: 'Does treatment A change wing length?' }, derived: { unit: 'one fly', n: 24 } });
  const a = await auth(), local = await R.sealFile(rec);
  return R.sealFile(rec, { reply: await stamp(local.fingerprint.sha512, a), roots: [a.root.der] });
}
const input = async (p, o = {}) => ({ program: { version: '0.4.0' }, installation: INST, date: '2026-11-19', serial: 2,
  data: await R.dataFingerprint({ rows: [[1, 'control', 2.31], [2, 'treatment A', 2.47]] }), plan: p, values: [], ...o });
async function stampedData(rec) {
  const a = await auth(), local = await R.sealFile(rec);
  return R.sealFile(rec, { reply: await stamp(local.fingerprint.sha512, a), roots: [a.root.der] });
}

test('each status seals and verifies; the list is sorted, in the record, and counted in the report', async () => {
  const a = await auth(), p = await plan();
  const rec = await R.dataRecord(await input(p, { values: VALUES }));
  assert.equal(rec.format, R.DATA_FORMAT);
  assert.deepEqual(Object.keys(rec).sort(), [...R.DATA_FIELDS].sort());
  assert.deepEqual(rec.values.map(v => v.value), ['M01,1', 'M04,3', 'M07,2', 'M09,4']);
  assert.deepEqual(rec.values.find(v => v.status === 'excluded'), VALUES[1]);
  for (const s of R.VALUE_STATUSES) {
    const one = VALUES.filter(v => v.status === s), f = await stampedData(await R.dataRecord(await input(p, { values: one })));
    const v = await R.verifyFile(R.fileText(f), { roots: [a.root.der], plan: R.fileText(p) });
    assert.equal(v.ok, true, s); assert.equal(v.level, 'verified', s);
    assert.deepEqual(v.messages.find(m => m.code === 'values-with-status').values, { ...{ questioned: 0, excluded: 0, corrected: 0, missing: 0 }, [s]: 1 }, s);
  }
  const f = await stampedData(rec), v = await R.verifyFile(f, { roots: [a.root.der], plan: p });
  assert.equal(v.ok, true);
  assert.deepEqual(v.messages.find(m => m.code === 'values-with-status').values, { questioned: 1, excluded: 1, corrected: 1, missing: 1 });
  /* no statuses: an empty list, said as such */
  const none = await R.sealFile(await R.dataRecord(await input(p)));
  assert.deepEqual(none.record.values, []);
  assert.ok(codes(await R.verifyFile(none)).includes('no-value-status'));
  /* the same list in another order gives the same record */
  const back = await R.dataRecord(await input(p, { values: [...VALUES].reverse() }));
  assert.equal(S.canonicalText(back), S.canonicalText(rec));
  /* the list is required: left out, the seal is refused rather than read as "none" */
  const { values: _, ...noList } = await input(p);
  await assert.rejects(R.dataRecord(noList), refused('bad-input'));
  /* entry is optional on input for a missing value (null when no trail entry recorded it); a reason is trimmed */
  const r2 = await R.dataRecord(await input(p, { values: [{ value: 'M02,1', status: 'missing', reason: '  Lost  ' }] }));
  assert.deepEqual(r2.values, [{ value: 'M02,1', status: 'missing', reason: 'Lost', entry: null }]);
});

test('changing a status, a reason, an entry id or a value place breaks the seal (stamped, local and signed files)', async () => {
  const a = await auth(), p = await plan(), rec = await R.dataRecord(await input(p, { values: VALUES }));
  const edits = [
    ['status', r => { r.values[1].status = 'excluded'; }],                  /* the questioned value (sorted second) */
    ['reason', r => { r.values[0].reason = 'Typed 2.13 for 2.31'; }],
    ['entry', r => { r.values[0].entry = 'd'.repeat(64); }],
    ['entry added', r => { r.values[3].entry = 'e'.repeat(64); }],
    ['value place', r => { r.values[3].value = 'M09,5'; }],
    ['one removed', r => { r.values.splice(2, 1); }],
    ['all removed, format 1', r => { delete r.values; r.format = 1; }],
  ];
  const stamped = await stampedData(rec), local = await R.sealFile(rec);
  const signer = await H.listA(), signed = await R.signSeal(rec, { keys: signer, key: await H.pub(H.A), sign: H.signer(H.A) });
  const v3 = await R.sealFile(rec, null, signed);
  assert.equal((await R.verifyFile(v3)).checks.signature, 'verified');
  for (const [name, edit] of edits) {
    for (const [kind, f] of [['stamped', stamped], ['local', local], ['signed', v3]]) {
      const g = clone(f); edit(g.record);
      const v = await R.verifyFile(g, { roots: [a.root.der] });
      assert.equal(v.ok, false, kind + ': ' + name);
      assert.equal(v.checks.record, 'changed', kind + ': ' + name);
      if (kind === 'stamped') assert.equal(v.checks.token, 'other-record', name);
      if (kind === 'signed') assert.equal(v.checks.signature, 'invalid', name);
    }
  }
});

test('a recomputed fingerprint does not hide an edited status from a stamp or a signature', async () => {
  const a = await auth(), p = await plan(), rec = await R.dataRecord(await input(p, { values: VALUES }));
  const g = clone(await stampedData(rec));
  g.record.values = g.record.values.filter(v => v.status !== 'excluded');
  g.fingerprint = await S.fingerprint(g.record);
  g.id = S.recordId(g.record.date, g.record.serial, S.recordCode(g.fingerprint.sha256));
  const v = await R.verifyFile(g, { roots: [a.root.der] });
  assert.equal(v.ok, false); assert.equal(v.checks.token, 'other-record');
});

test('blocking statuses refuse the seal with their own code and words', async () => {
  const p = await plan();
  for (const reason of [undefined, null, '', '   ', '\u200b', '.']) {
    const q = { value: 'M04,3', status: 'questioned', entry: E1 };
    if (reason !== undefined) q.reason = reason;
    await assert.rejects(R.dataRecord(await input(p, { values: [q] })), refused('question-open'));
  }
  await assert.rejects(R.dataRecord(await input(p, { data: { ...(await R.dataFingerprint({ simulated: true, rows: [] })) } })), refused('simulated-data'));
  assert.deepEqual(R.BLOCKING_CODES, ['simulated-data', 'question-open']);
  for (const c of R.BLOCKING_CODES) assert.ok(WORDS['seal.refused.' + c], c);
});

test('bad value entries are refused, each with a code', async () => {
  const p = await plan(), ok = { value: 'M01,1', status: 'excluded', reason: 'Wing damaged', entry: E1 };
  const cases = [
    ['bad-values', 'not a list'], ['bad-values', [1]], ['bad-values', [{ ...ok, extra: 1 }]], ['bad-values', [{ status: 'excluded', reason: 'x' }]],
    ['bad-values', [{ ...ok, value: '' }]], ['bad-values', [{ ...ok, value: 'x'.repeat(65) }]], ['bad-values', [{ ...ok, value: 'M01\n1' }]], ['bad-values', [{ ...ok, value: 7 }]],
    ['bad-status', [{ ...ok, status: 'died' }]], ['bad-status', [{ ...ok, status: 'restored' }]], ['bad-status', [{ ...ok, status: 'Excluded' }]],
    ['status-needs-reason', [{ ...ok, reason: null }]], ['status-needs-reason', [{ ...ok, reason: '' }]], ['status-needs-reason', [{ ...ok, reason: 'x'.repeat(R.MAX_REASON + 1) }]],
    ['canonical-type', [{ ...ok, status: 'missing', reason: undefined }]], ['status-needs-reason', [{ value: 'M01,1', status: 'missing' }]], ['status-needs-reason', [{ ...ok, reason: 5 }]],
    /* text a reader would not see: a line break, a right-to-left override, a zero-width space; a lone surrogate (refused by the canonical form) */
    ['status-needs-reason', [{ ...ok, reason: 'Wing\ndamaged' }]], ['status-needs-reason', [{ ...ok, reason: 'Wing ‮degamad' }]],
    ['status-needs-reason', [{ ...ok, reason: 'Wing​damaged' }]], ['canonical-text', [{ ...ok, reason: 'Wing \ud800' }]],
    ['bad-values', [{ ...ok, entry: 'A'.repeat(64) }]], ['bad-values', [{ ...ok, entry: 'a'.repeat(63) }]], ['bad-values', [{ ...ok, entry: '' }]],
    ['bad-values', [ok, { ...ok, reason: 'Again' }]],
    /* text that shows as nothing: Hangul filler, braille blank, marks alone, an unassigned code point */
    ['status-needs-reason', [{ ...ok, reason: '\u3164' }]], ['status-needs-reason', [{ ...ok, reason: 'a\u2800b' }]],
    ['status-needs-reason', [{ ...ok, reason: '\u0301'.repeat(40) }]], ['status-needs-reason', [{ ...ok, reason: '\u{2ffff}' }]], ['status-needs-reason', [{ ...ok, reason: 'x\ue000' }]],
    /* the event of a questioned, excluded or corrected value is a trail entry: it must be named */
    ['status-needs-entry', [{ ...ok, entry: null }]], ['status-needs-entry', [{ ...ok, status: 'corrected', entry: undefined }].map(({ entry, ...v }) => v)],
    ['status-needs-entry', [{ ...ok, status: 'questioned', reason: 'Checked', entry: null }]],
    /* a missing value cannot also be questioned or corrected */
    ['bad-values', [{ ...ok, status: 'missing', reason: 'Died' }, { ...ok, status: 'corrected', reason: 'Typed wrong', entry: E1 }]],
    ['bad-values', [{ ...ok, status: 'missing', reason: 'Died' }, { ...ok, status: 'questioned', reason: 'Checked', entry: E1 }]],
  ];
  for (const [code, values] of cases) await assert.rejects(R.dataRecord(await input(p, { values })), refused(code), JSON.stringify(values));
  await assert.rejects(R.dataRecord(await input(p, { values: Array.from({ length: R.MAX_VALUES + 1 }, (_, i) => ({ ...ok, value: 'v' + i })) })), refused('bad-values'));
  /* one value can carry more than one status (corrected, then excluded) */
  const two = await R.dataRecord(await input(p, { values: [ok, { ...ok, status: 'corrected', reason: 'Typed wrong' }, { ...ok, value: 'M02,1', status: 'missing', reason: 'Died', entry: null }] }));
  assert.deepEqual(two.values.map(v => v.status), ['excluded', 'corrected', 'missing']);
  /* a missing value may be excluded too (no value, and left out of the analysis) */
  await R.dataRecord(await input(p, { values: [ok, { ...ok, status: 'missing', reason: 'Died' }] }));
});

test('a stored list out of its one form is refused by the checker (hand-made file)', async () => {
  const p = await plan(), rec = await R.dataRecord(await input(p, { values: VALUES }));
  const forms = [
    r => { r.values.reverse(); },                                                     /* out of order */
    r => { r.values[0].reason = ' ' + r.values[0].reason; },                          /* untrimmed */
    r => { delete r.values[3].entry; },                                               /* entry left out */
    r => { r.values.push(clone(r.values[3])); },                                      /* repeated */
    r => { r.values[1].reason = null; },                                              /* an open question */
    r => { r.values[0].extra = 1; },
    r => { r.values = {}; },
    r => { delete r.values; },                                                        /* format 2 without its list */
    r => { r.format = 1; },                                                           /* format 1 with a list */
    r => { r.format = 3; },
    r => { r.values[1].entry = null; },                                               /* a questioned value with no entry */
  ];
  for (const edit of forms) {
    const r = clone(rec); edit(r);
    await assert.rejects(R.sealFile(r), e => e instanceof S.SealError, String(edit));
    const g = clone(await R.sealFile(rec)); g.record = r; g.fingerprint = await S.fingerprint(r);
    g.id = S.recordId(r.date, r.serial, S.recordCode(g.fingerprint.sha256));
    assert.equal((await R.verifyFile(g)).level, 'unreadable', String(edit));
  }
  /* a plan record stays format 1 */
  const pr = clone(p.record); pr.format = 2;
  await assert.rejects(R.sealFile(pr), refused('unsupported-format'));
});

test('a format 1 data record made before this change still verifies, and says statuses were not recorded', async () => {
  const data = R.parseFileText(fxText('format1-data.json')), planText = fxText('format1-plan.json');
  assert.equal(data.record.format, 1); assert.ok(!('values' in data.record));
  const v = await R.verifyFile(fxText('format1-data.json'), { plan: planText, expectId: data.id });
  assert.equal(v.ok, true); assert.equal(v.level, 'local'); assert.equal(v.checks.plan, 'matches'); assert.equal(v.checks.expectedId, 'matches');
  assert.ok(codes(v).includes('value-status-not-recorded'));
  assert.ok(!codes(v).includes('values-with-status'));
  /* none is written any more, and one dated after the last day of format 1 is refused (no downgrade) */
  await assert.rejects(R.sealFile(data.record), refused('unsupported-format'));
  const signer = await H.listA();
  await assert.rejects(R.signSeal(data.record, { keys: signer, key: await H.pub(H.A), sign: H.signer(H.A) }), refused('unsupported-format'));
  const later = clone(data); later.record.date = '2026-11-20'; later.fingerprint = await S.fingerprint(later.record);
  later.id = S.recordId(later.record.date, later.record.serial, S.recordCode(later.fingerprint.sha256));
  assert.equal((await R.verifyFile(later)).level, 'unreadable');
  assert.equal(R.LAST_FORMAT1_DATA_DAY, '2026-11-19');
});

test('statuses are told only of a record that matches its fingerprint', async () => {
  const p = await plan(), f = clone(await R.sealFile(await R.dataRecord(await input(p, { values: VALUES }))));
  f.record.values[0].reason = 'Typed 2.13 for 2.31';
  const v = await R.verifyFile(f);
  assert.equal(v.checks.record, 'changed');
  assert.ok(!codes(v).some(c => ['values-with-status', 'no-value-status', 'value-status-not-recorded'].includes(c)));
});

const tr = (key, values) => { const w = WORDS[key]; return w === undefined ? `MISSING ${key}` : w.replace(/\{(\w+)\}/g, (m, n) => values && n in values ? values[n] : `MISSING{${n}}`); };
test('the report says, in words, how many values had each status', async () => {
  const p = await plan(), f = await R.sealFile(await R.dataRecord(await input(p, { values: VALUES })));
  const rep = D.verificationReport(await R.verifyFile(f, { plan: p }), tr, { file: f });
  assert.ok(!rep.text.includes('MISSING'), rep.text);
  assert.match(rep.text, /questioned at entry and kept with an answer, 1; excluded with a reason, 1; corrected with a reason, 1; with no value, 1\./);
  const old = R.parseFileText(fxText('format1-data.json'));
  const rep1 = D.verificationReport(await R.verifyFile(old), tr, { file: old });
  assert.match(rep1.text, /older form, which does not record which values/);
});
