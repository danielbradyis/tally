// Job stamp-name (fix round 3 Dec 2026), fault 2 of docs/jobs/trial-walk/FAULTS.md: a name typed at "Your name" is
// sealed into the plan as its top-level "person" (source/web/plan-seal.js recordOf), and the stamp's personal-field
// guard (source/web/trusted-time.js personal()) then refused every such plan. Daniel's words (docs/jobs/stamp-name/
// WORDS.md): the name is on the person's plan, the trial uses the trusted time, and only a fingerprint leaves the
// computer (AGENTS.md rule 5). The fix lets that one field through, as the chosen test's name is; every other
// personal field name stays refused. Page parts are loaded as in stamp-review2.test.mjs; no test goes on the network.
// Run from tally/: node --test tests/stamp-name.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as S from '../seal/seal.mjs';
import * as F from '../seal/test/forge.mjs';
import * as K from './stamp-fake.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
createRequire(import.meta.url)(path.join(tally, 'source', 'web', 'i18n.js'));
const AUTH = await F.authority();
const LIB = await K.libWithRoot(AUTH.root.der);

const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids, replaceChildren(...k) { this.kids = k; }, append(...k) { this.kids.push(...k); } });
/* calls: every desktop command asked for; sent: the request bytes of each, to show only the fingerprint goes out */
function load(calls = [], sent = [], who = '') {
  const net = K.bridge(async (cmd, args) => { calls.push(cmd); const request = new Uint8Array(Buffer.from(args.derRequest, 'base64')); sent.push(request); return K.netReply(args.url, await K.reply({ request, auth: AUTH, time: new Date() })); });
  Object.assign(globalThis, { UI: { el }, TallyIcons: { svg: () => '' }, TallyStamp: LIB, TallySeal: { canonicalText: S.canonicalText, fingerprint: S.fingerprint }, __TAURI_INTERNALS__: net, TallyDash: { name: () => who } });
  for (const f of ['trusted-time.js', 'plan-seal.js']) vm.runInThisContext(fs.readFileSync(path.join(tally, 'source', 'web', f), 'utf8'), { filename: f });
  return { T: globalThis.TallyTrustedTime, PS: globalThis.TallyPlanSeal };
}
const trial = extra => Object.assign({ kind: 'tally-plan', version: 1, trial: true, project: 'Plants', title: 'Fertiliser and height', plan: { Test: "Welch's t-test" }, answers: { groups: ['Control', 'Fertiliser'], n: '6' }, sealedAt: new Date().toISOString(), dataEntered: 0 }, extra || {});
async function sealed(record) { return { record, sha256: (await S.fingerprint(record)).sha256, at: record.sealedAt }; }

/* ---------- step 0: what exists today ---------- */
test('step 0: a plan sealed without a name is stamped, and the stamp checks as genuine', async () => {
  const calls = [], { T } = load(calls), r = await T.stampPlan(await sealed(trial()), async () => true);
  assert.equal(r.ok, true, r.reason);
  assert.equal(calls.length, 1);
  assert.equal((await T.checkPlan(LIB.fileText(r.file))).level, 'verified');
});
test('step 0: the plan sealed by the page holds the name set at "Your name" as "person", one line, at most 80 characters', async () => {
  const { PS } = load([], [], '  Trial\r\nWalker  ');
  assert.equal(typeof PS.recordOf, 'function', 'plan-seal.js exposes recordOf');
  const r = PS.recordOf({ id: 'p1', name: 'Plants', title: 'T', plan: { answers: { groups: ['A', 'B'] } } }, [['Test', 'Welch']], 0);
  assert.equal(r.person, 'Trial Walker');
  const none = load([], [], '').PS.recordOf({ id: 'p1', name: 'Plants', title: 'T', plan: { answers: {} } }, [], 0);
  assert.equal('person' in none, false, 'no name: no field, the record it always had');
});
test('step 0: other personal field names at the top of the plan are still refused, and nothing is asked or sent', async () => {
  for (const extra of [{ hostname: 'lab-pc' }, { email: 'a@example.org' }, { name: 'Trial Walker' }, { author: 'Trial Walker' }, { Person: 'Trial Walker' }]) {
    const calls = [], { T } = load(calls);
    let asked = 0;
    const r = await T.stampPlan(await sealed(trial(extra)), async () => { asked++; return true; });
    assert.deepEqual([r.ok, r.reason, asked, calls.length], [false, 'personal-field', 0, 0], JSON.stringify(extra));
  }
});

/* ---------- fault 2 ---------- */
test('fault 2: a plan sealed with a name typed at "Your name" is stamped after the yes; only the fingerprint is sent', async () => {
  const calls = [], sent = [], { T } = load(calls, sent);
  const record = trial({ person: 'Trial Walker' }), s = await sealed(record);
  let asked = 0;
  const r = await T.stampPlan(s, async () => { asked++; return true; });
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual([asked, calls.length], [1, 1], 'asked once, one request');
  /* the request carries neither the name nor the plan's text */
  const bytes = Buffer.from(sent[0]);
  assert.equal(bytes.includes(Buffer.from('Trial Walker')), false, 'the name never leaves the computer');
  assert.ok(sent[0].length < 200, 'a fingerprint and a nonce, not the plan');
  /* the stamped file keeps the plan exactly as sealed, name included, and checks as genuine */
  const text = LIB.fileText(r.file);
  assert.equal((await T.checkPlan(text)).level, 'verified');
  assert.equal(JSON.parse(LIB.parseFileText(text).record.derived.plan).person, 'Trial Walker');
});
test('fault 2: declined, nothing is sent', async () => {
  const calls = [], { T } = load(calls), r = await T.stampPlan(await sealed(trial({ person: 'Trial Walker' })), async () => false);
  assert.deepEqual([r.ok, r.reason, calls.length], [false, 'declined', 0]);
});
test('fault 2: only the top-level "person" text is let through; anywhere else, or not text, it is refused', async () => {
  const refused = async (record, why) => {
    const calls = [], { T } = load(calls), r = await T.stampPlan(await sealed(record), async () => true);
    assert.deepEqual([r.ok, r.reason, calls.length], [false, 'personal-field', 0], why);
  };
  await refused(trial({ person: { name: 'Trial Walker' } }), 'person holding an object');
  await refused(trial({ person: ['Trial Walker'] }), 'person holding a list');
  await refused(trial({ person: 'Trial Walker', email: 'a@example.org' }), 'a second personal field beside it');
  await refused(trial({ answers: { person: 'Trial Walker' } }), 'person inside the answers');
  await refused(trial({ plan: { Test: 'Welch', person: 'Trial Walker' } }), 'person in the plan rows');
});
