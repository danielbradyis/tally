// Offline job (1 Dec 2026): "your data never leaves your computer" (AGENTS.md rule 5). What the Rust tests
// (seal_net_tests.rs, net_consent_tests.rs) cannot show, from the page side, with a stand-in desktop bridge
// (tests/stamp-fake.mjs); no test goes on the network.
//  - only trusted-time.js names a network command; no other page file does;
//  - on the real plan page, the real consent dialog opens first; until the person says yes no command is sent,
//    "Not now" sends nothing at all, and "Send the fingerprint" sends one request;
//  - the request holds only a hash: no plan text and no data value (plan and Word file).
// Run from tally/: node --test tests/offline-consent.test.mjs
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

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..'), web = path.join(tally, 'source', 'web');
const require = createRequire(import.meta.url);
require(path.join(web, 'i18n.js'));
const AUTH = await F.authority();
const LIB = await K.libWithRoot(AUTH.root.der);
const SECRET = 'ZEBRAFINCH-7731';

/* a page element that can hold listeners, and a dialog that opens, closes and fires "close" */
const el = (tag, attrs, ...kids) => {
  const n = { tag, attrs: attrs || {}, kids, ls: {}, open: false, removed: false,
    replaceChildren(...k) { this.kids = k; }, append(...k) { this.kids.push(...k); }, remove() { this.removed = true; },
    addEventListener(t, f) { this.ls[t] = f; }, showModal() { this.open = true; },
    close() { if (this.open) { this.open = false; this.ls.close && this.ls.close(); } } };
  return n;
};
const nodes = n => n == null || typeof n !== 'object' ? [] : Array.isArray(n) ? n.flatMap(nodes) : [n, ...n.kids.flatMap(nodes)];
function load(net) {
  const shown = [];
  Object.assign(globalThis, { UI: { el }, TallyIcons: { svg: () => '' }, TallyStamp: LIB, TallySeal: { canonicalText: S.canonicalText },
    document: { body: { append: d => { shown.push(d); } } } });
  globalThis.__TAURI_INTERNALS__ = net;
  for (const f of ['trusted-time.js', 'plan-seal.js']) vm.runInThisContext(fs.readFileSync(path.join(web, f), 'utf8'), { filename: f });
  return { T: globalThis.TallyTrustedTime, PS: globalThis.TallyPlanSeal, shown };
}
const bridge = () => K.bridge(async (cmd, args) => {
  const der = new Uint8Array(Buffer.from(args.derRequest, 'base64'));
  return K.netReply(args.url, await K.reply({ request: der, auth: AUTH, time: new Date() }));
});
const trial = () => ({ kind: 'tally-plan', version: 1, trial: true, project: 'Silk', title: 'Diets and silk productivity', plan: { Test: "Welch's ANOVA", Note: SECRET }, answers: { groups: ['Leaf', 'Blend'], n: '6', measure: SECRET, flow: { choice: { id: 'welch-anova', name: "Welch's ANOVA" } } }, sealedAt: new Date().toISOString(), dataEntered: 0 });
async function sealed() { const record = trial(); return { record, sha256: (await S.fingerprint(record)).sha256, at: record.sealedAt }; }
const button = (PS, project) => {
  let page = null;
  PS.sealedPage({ replaceChildren: n => { page = n; } }, { project, A: {}, save: () => {} });
  return nodes(page).find(n => n.tag === 'button' && n.attrs.text === 'Stamp with a trusted time');
};
const tick = () => new Promise(r => setTimeout(r, 20));
const dialogButton = (d, text) => nodes(d).find(n => n.tag === 'button' && n.attrs.text === text);

test('only trusted-time.js names a network command; the page has no other path to the network', () => {
  const hits = fs.readdirSync(web).filter(f => /\.(js|mjs|html)$/.test(f))
    .filter(f => /tsa_request|trust_list_fetch|seal_net/.test(fs.readFileSync(path.join(web, f), 'utf8')));
  assert.deepEqual(hits, ['trusted-time.js']);
});

test('plan page: the consent dialog opens first; nothing is sent until "Send the fingerprint"', async () => {
  const net = bridge(), { shown } = load(net), s = await sealed();
  const T = globalThis.TallyTrustedTime;
  const click = button(globalThis.TallyPlanSeal, { id: 'p1', name: 'Silk', title: 'Diets', plan: { sealed: s } }).attrs.onclick({ currentTarget: {} });
  await tick();
  assert.equal(shown.length, 1, 'one consent dialog');
  assert.equal(shown[0].open, true);
  assert.equal(net.calls.length, 0, 'nothing sent while the dialog is open');
  await tick();
  assert.equal(net.calls.length, 0);
  dialogButton(shown[0], 'Send the fingerprint').attrs.onclick();
  await click;
  assert.equal(net.calls.length, 1);
  assert.equal(net.calls[0].cmd, 'tsa_request');
  assert.ok(T);
});

test('plan page: "Not now" and closing the dialog send nothing at all', async () => {
  for (const how of ['Not now', 'escape']) {
    const net = bridge(), { shown } = load(net), s = await sealed();
    const click = button(globalThis.TallyPlanSeal, { id: 'p1', name: 'Silk', title: 'Diets', plan: { sealed: s } }).attrs.onclick({ currentTarget: {} });
    await tick();
    if (how === 'Not now') dialogButton(shown[0], 'Not now').attrs.onclick(); else shown[0].close();
    await click;
    assert.equal(net.calls.length, 0, how);
    assert.equal(s.stamp, undefined, how);
  }
});

test('the request holds only a hash: no plan text, no data value (plan and Word file)', async () => {
  const net = bridge(), s = await sealed();
  assert.equal((await load(net).T.stampPlan(s, async () => true)).ok, true);
  const net2 = bridge(), T = load(net2).T;   /* a fresh load has its own pace between calls */
  const word = new TextEncoder().encode('Report with ' + SECRET + ' inside');
  assert.equal((await T.stampBytes(word, async () => true)).ok, true);
  const calls = [...net.calls, ...net2.calls];
  assert.equal(calls.length, 2);
  for (const { cmd, args } of calls) {
    assert.equal(cmd, 'tsa_request');
    assert.deepEqual(Object.keys(args).sort(), ['consent', 'derRequest', 'url']);
    const der = Buffer.from(args.derRequest, 'base64');
    assert.ok(der.length <= 256, 'a request is a few bytes, never the data: ' + der.length);
    for (const t of [SECRET, 'Silk', 'Welch', 'Leaf', 'Report']) assert.ok(!der.includes(Buffer.from(t)), t);
  }
  assert.equal(S.toHex(K.readRequest(new Uint8Array(Buffer.from(calls[1].args.derRequest, 'base64'))).hash), S.toHex(await S.digest('SHA-512', word)));
});

test('the Word file path: a "no" sends nothing', async () => {
  const net = bridge(), { T } = load(net);
  assert.deepEqual(await T.stampBytes(new Uint8Array(5), async () => false), { ok: false, reason: 'declined' });
  assert.equal(net.calls.length, 0);
});
