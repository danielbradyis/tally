// Review round 2 of the trusted time (job stamp-review, 30 Nov 2026), written without round 1's reasoning. Page parts
// are loaded as in stamp-trial.test.mjs; no test goes on the network.
//  - SR2-1: "Save the sealed plan" pressed before the kept stamp's check has finished never saves a stamp that fails it.
//  - SR2-2: a sealed plan file whose line endings were changed (LF to CRLF, as a Windows copy or e-mail may do) still
//    checks as genuine; the fingerprint is of the plan's text, not of the file's layout.
//  - SR2-3 (settled in round 3 by a Fable): record.mjs's personal-field guard did not see inside the plan's canonical
//    text, so a plan whose answers held a field such as "email" was stamped. stampPlan now puts the plan's own field
//    names through the same guard before anything is asked or sent: every name at any depth, never a value, and the
//    one name let through is answers.flow.choice.name (the chosen test's name).
// Run from tally/: node --test tests/stamp-review2.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as S from '../seal/seal.mjs';
import * as R from '../seal/record.mjs';
import * as F from '../seal/test/forge.mjs';
import * as K from './stamp-fake.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
createRequire(import.meta.url)(path.join(tally, 'source', 'web', 'i18n.js'));
const AUTH = await F.authority();
const LIB = await K.libWithRoot(AUTH.root.der);

const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids, replaceChildren(...k) { this.kids = k; }, append(...k) { this.kids.push(...k); } });
const nodes = n => n == null || typeof n !== 'object' ? [] : Array.isArray(n) ? n.flatMap(nodes) : [n, ...n.kids.flatMap(nodes)];
function load(calls = []) {
  const net = K.bridge(async (cmd, args) => { calls.push(cmd); return K.netReply(args.url, await K.reply({ request: new Uint8Array(Buffer.from(args.derRequest, 'base64')), auth: AUTH, time: new Date() })); });
  Object.assign(globalThis, { UI: { el }, TallyIcons: { svg: () => '' }, TallyStamp: LIB, TallySeal: { canonicalText: S.canonicalText }, __TAURI_INTERNALS__: net });
  for (const f of ['trusted-time.js', 'plan-seal.js']) vm.runInThisContext(fs.readFileSync(path.join(tally, 'source', 'web', f), 'utf8'), { filename: f });
  return { T: globalThis.TallyTrustedTime, PS: globalThis.TallyPlanSeal };
}
const trial = answers => ({ kind: 'tally-plan', version: 1, trial: true, project: 'Silk', title: 'Diets and silk productivity', plan: { Test: "Welch's ANOVA" }, answers: answers || { groups: ['Leaf', 'Blend'], n: '6' }, sealedAt: new Date().toISOString(), dataEntered: 0 });
async function sealed(answers) { const record = trial(answers); return { record, sha256: (await S.fingerprint(record)).sha256, at: record.sealedAt }; }
async function settled(done) { for (let i = 0; i < 300 && !done(); i++) await new Promise(r => setTimeout(r, 10)); }

test('SR2-1: "Save the sealed plan" pressed before the kept stamp has been checked again never saves a stamp that fails the check', async () => {
  const { T, PS } = load(), s = await sealed();
  const r = await T.stampPlan(s, async () => true);
  assert.equal(r.ok, true);
  const bad = Object.assign(JSON.parse(JSON.stringify(r.file)), { stamp: { ...r.file.stamp, time: '2026-01-01T00:00:00.000Z' } });
  const project = { id: 'p1', name: 'Silk', title: 'Diets', plan: { sealed: { ...s, stamp: { file: bad, service: 'sectigo' } } } };
  const out = { page: null, saved: null };
  PS.sealedPage({ replaceChildren: n => { out.page = n; } }, { project, A: { saveFile: (name, text) => { out.saved = { name, text }; } }, save: () => {} });
  /* pressed at once, before the check started by the page has had a turn */
  await nodes(out.page).find(n => n.tag === 'button' && n.attrs.text === 'Save the sealed plan').attrs.onclick();
  await settled(() => out.saved);
  assert.ok(out.saved, 'something is saved');
  assert.equal(out.saved.text, S.canonicalText(s.record), 'the plan itself, not the stamp that does not pass');
});

test('SR2-2: a stamped sealed plan file whose line endings were changed to CRLF still checks as genuine', async () => {
  const { T } = load(), s = await sealed();
  const r = await T.stampPlan(s, async () => true);
  const text = LIB.fileText(r.file);
  assert.equal((await T.checkPlan(text)).level, 'verified');
  const crlf = text.replace(/\r?\n/g, '\r\n');
  const c = await T.checkPlan(crlf);
  assert.equal(c.level, 'verified', c.text);
  /* a byte order mark at the start, as Notepad may add */
  const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(crlf)]);
  assert.equal((await T.checkFiles([{ name: 'Silk sealed plan.json', bytes: bom }])).level, 'verified');
});

test('SR2-3: a plan whose answers hold a personal field is not stamped, and nothing is asked or sent', async () => {
  /* the guard itself refuses these answers when they are a record's own fields */
  const input = a => ({ program: { version: 'trial' }, questionSet: { id: 'tally-plan-trial', version: '1' }, installation: S.newInstallationCode(), date: '2026-11-30', serial: 1, answers: a, derived: {} });
  assert.throws(() => R.planRecord(input({ email: 'someone@example.org' })), e => e.code === 'personal-field');
  /* inside the stamped record the plan is one text string: stampPlan checks the plan's field names itself */
  const calls = [], { T } = load(calls);
  let asked = 0;
  const r = await T.stampPlan(await sealed({ groups: ['Leaf', 'Blend'], email: 'someone@example.org' }), async () => { asked++; return true; });
  assert.equal(r.ok, false, 'a plan holding "email" is stamped and its file carries the address');
  assert.equal(r.reason, 'personal-field');
  assert.equal(asked, 0, 'the person is not asked to agree to a stamp that will not be made');
  assert.deepEqual(calls, []);
  assert.ok(T.notYet(r) && T.notYet(r) !== T.notYet({ reason: 'other' }), 'the page says why, not "try again later"');
});

/* the plan as the question flow hands it over (qflow.js planFields; app.js addSexDays): the chosen test as { id, name } */
const flow = extra => ({ org: 'silkworm', subject: 'larva', measure: 'Weight', unit: 'mg', groups: ['Female', 'Male'],
  flow: Object.assign({ pack: 'trial', version: '1', rows: { work: [['Silkworm larvae', 'o_org']], question: [], groups: [] },
    choice: { id: 'mixedanova', name: 'Mixed between-within ANOVA', k: 2, factors: 'one', controlNamed: false }, answers: { o_org: { id: 'silkworm', text: '' } } }, extra) });

test('SR2-3: the chosen test\'s name (answers.flow.choice.name) is still stamped, and the file holds the plan unchanged', async () => {
  const calls = [], { T } = load(calls), s = await sealed(flow());
  const r = await T.stampPlan(s, async () => true);
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.file.record.derived.plan, S.canonicalText(s.record));
  assert.equal(JSON.parse(r.file.record.derived.plan).answers.flow.choice.name, 'Mixed between-within ANOVA');
  assert.equal((await T.checkPlan(LIB.fileText(r.file))).level, 'verified');
});

test('SR2-3: a personal field name anywhere else in the plan is refused, at any depth; a value never is', async () => {
  const refused = async (record, why) => {
    const calls = [], { T } = load(calls);
    const r = await T.stampPlan({ record, sha256: (await S.fingerprint(record)).sha256, at: record.sealedAt }, async () => true);
    assert.deepEqual([r.ok, r.reason, calls.length], [false, 'personal-field', 0], why);
  };
  await refused(trial(flow({ answers: { o_who: { id: 'x', Author: 'A. Person' } } })), 'deep inside the flow\'s answers, any letter case');
  await refused(trial(Object.assign(flow(), { groups: [{ label: 'Leaf', orcid: '0000-0000-0000-0000' }] })), 'inside a list');
  await refused(trial({ name: 'A. Person' }), 'a "name" that is not the chosen test\'s');
  await refused(trial(flow({ choice: { id: 'welch', name: 'Welch', user: 'ap' } })), 'beside the chosen test\'s name');
  await refused(trial(flow({ choice: { id: 'welch', name: { surname: 'Person' } } })), 'under the chosen test\'s name');
  await refused(Object.assign(trial(), { plan: { Test: 'Welch', Address: '1 Street' } }), 'in the plan\'s summary rows');
  await refused(Object.assign(trial(), { hostname: 'lab-pc' }), 'at the top of the plan');
  /* values are not read (record.mjs: "A guard, not a proof"), so a word of the list as a value passes */
  const { T } = load(), ok = await T.stampPlan(await sealed(Object.assign(flow(), { measure: 'name', groups: ['email', 'author'] })), async () => true);
  assert.equal(ok.ok, true, ok.reason);
});
