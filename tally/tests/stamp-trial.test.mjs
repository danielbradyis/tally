// The trusted time (job stamp-trial, 30 Nov 2026): source/web/trusted-time.js and its place on the sealed plan page
// (plan-seal.js), with a made-up time service (tests/stamp-fake.mjs): the real seal code, only its trusted
// certificates swapped, and a stand-in desktop bridge. No test here goes on the network.
//  - consent is asked before any request; nothing but the fingerprint is sent (the request bytes are checked);
//  - the time is stored in the sealed file and read back from it; a changed file or a changed time fails the check;
//  - offline shows "Not time-stamped yet"; the browser shows that stamping needs the desktop app; the stamp time is
//    shown on the plan page only after it has been checked again;
//  - the Word file: its proof file checks, a changed Word file or another service's proof does not;
//  - the page carries the seal code unchanged, and the only command trusted-time.js sends is tsa_request.
// Run from tally/ after a build: node --test tests/stamp-trial.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as S from '../seal/seal.mjs';
import * as Services from '../seal/services.mjs';
import * as F from '../seal/test/forge.mjs';
import * as K from './stamp-fake.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const require = createRequire(import.meta.url);
require(path.join(tally, 'source', 'web', 'i18n.js'));
const AUTH = await F.authority(), OTHER = await F.authority();
const LIB = await K.libWithRoot(AUTH.root.der);
const URLS = Services.SERVICES.map(s => s.url);

/* the page parts, loaded afresh for each test (each load has its own pace and its own notes) */
const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids, replaceChildren(...k) { this.kids = k; }, append(...k) { this.kids.push(...k); } });
const nodes = n => n == null || typeof n !== 'object' ? [] : Array.isArray(n) ? n.flatMap(nodes) : [n, ...n.kids.flatMap(nodes)];
const words = n => (n == null ? '' : Array.isArray(n) ? n.map(words).join(' ') : typeof n !== 'object' ? String(n) : [n.attrs.text || '', ...n.kids.map(words)].join(' ')).replace(/\s+/g, ' ').trim();
function load({ desktop = null, lib = LIB } = {}) {
  Object.assign(globalThis, { UI: { el }, TallyIcons: { svg: () => '' }, TallyStamp: lib, TallySeal: { canonicalText: S.canonicalText } });
  if (desktop) globalThis.__TAURI_INTERNALS__ = desktop; else delete globalThis.__TAURI_INTERNALS__;
  for (const f of ['trusted-time.js', 'plan-seal.js']) vm.runInThisContext(fs.readFileSync(path.join(tally, 'source', 'web', f), 'utf8'), { filename: f });
  return { T: globalThis.TallyTrustedTime, PS: globalThis.TallyPlanSeal };
}
/* a time service: 'ok' (the made-up authority), 'offline' (every service), 'other' (a reply signed by another authority) */
function service(kind, log = []) {
  return K.bridge(async (cmd, args) => {
    log.push('send');
    if (cmd !== 'tsa_request') throw new Error('unexpected command ' + cmd);
    if (kind === 'offline') throw 'seal-net-connect';
    const der = new Uint8Array(Buffer.from(args.derRequest, 'base64'));
    return K.netReply(args.url, await K.reply({ request: der, auth: kind === 'other' ? OTHER : AUTH, time: new Date() }));
  });
}
const trial = () => ({ kind: 'tally-plan', version: 1, trial: true, project: 'Silk', title: 'Diets and silk productivity', plan: { Test: "Welch's ANOVA", 'Groups and sizes': 'Leaf 6, Blend 6, Pellet 6' }, answers: { groups: ['Leaf', 'Blend', 'Pellet'], n: '6', measure: 'Silk productivity', flow: { choice: { id: 'welch-anova', name: "Welch's ANOVA" } } }, sealedAt: new Date().toISOString(), dataEntered: 0 });
async function sealed() { const record = trial(); return { record, sha256: (await S.fingerprint(record)).sha256, at: record.sealedAt }; }
/* the sealed plan page and what it did */
function page(PS, project) {
  const out = { page: null, saved: null, saves: 0 };
  const ctx = { project, A: { saveFile: (name, text, mime) => { out.saved = { name, text, mime }; } }, save: () => { out.saves++; } };
  const host = { replaceChildren: n => { out.page = n; } };
  out.render = () => PS.sealedPage(host, ctx);
  out.button = t => nodes(out.page).find(n => n.tag === 'button' && n.attrs.text === t);
  out.text = () => words(out.page);
  out.render();
  return out;
}
async function settled(o, done) { for (let i = 0; i < 200 && !done(o); i++) await new Promise(r => setTimeout(r, 10)); }

test('consent is asked before any request; "Not now" sends nothing', async () => {
  const log = [], net = service('ok', log), { T } = load({ desktop: net });
  const r = await T.stampPlan(await sealed(), async () => { log.push('ask'); return false; });
  assert.deepEqual(r, { ok: false, reason: 'declined' });
  assert.deepEqual(log, ['ask']); assert.equal(net.calls.length, 0);
  const r2 = await T.stampPlan(await sealed(), async () => { log.push('ask'); return true; });
  assert.equal(r2.ok, true);
  assert.deepEqual(log, ['ask', 'ask', 'send']);
});

test('nothing but the fingerprint is sent: one tsa_request, its bytes are the request for the record\'s SHA-512 and a random number', async () => {
  const net = service('ok'), { T } = load({ desktop: net }), s = await sealed();
  const r = await T.stampPlan(s, async () => true);
  assert.equal(r.ok, true);
  assert.equal(net.calls.length, 1);
  const { cmd, args } = net.calls[0];
  assert.equal(cmd, 'tsa_request');
  assert.deepEqual(Object.keys(args).sort(), ['consent', 'derRequest', 'url']);
  assert.equal(args.consent, true); assert.equal(args.url, URLS[0]);
  const der = new Uint8Array(Buffer.from(args.derRequest, 'base64')), q = K.readRequest(der);
  /* the hash is the SHA-512 of the stamped record, which holds the sealed plan; nothing else rides along */
  assert.equal(S.toHex(q.hash), r.file.fingerprint.sha512);
  assert.equal(q.alg, '2.16.840.1.101.3.4.2.3');
  assert.deepEqual([q.parts, q.version, q.certReq, q.nonce.length], [4, 1, true, 8]);
  assert.deepEqual(der, S.buildRequest({ hash: q.hash, nonce: q.nonce }).der, 'exactly what buildRequest makes');
  assert.equal(der.length, 101);
  for (const t of ['Silk', 'Welch', 'Leaf', s.sha256]) assert.ok(!Buffer.from(der).includes(Buffer.from(t)), t);
});

test('the time is stored inside the sealed file and read back from it (saved, reopened, checked)', async () => {
  const { T, PS } = load({ desktop: service('ok') }), s = await sealed();
  const r = await T.stampPlan(s, async () => true);
  assert.equal(r.file.format, 'tally-seal'); assert.equal(r.file.version, 2);
  assert.equal(r.file.stamp.time, r.time);
  /* the plan as its canonical text: the bytes whose SHA-256 is the fingerprint on the page */
  assert.deepEqual(r.file.record.derived, { plan: S.canonicalText(s.record), sha256: s.sha256 });
  assert.equal(S.toHex(await S.digest('SHA-256', new TextEncoder().encode(r.file.record.derived.plan))), s.sha256);
  /* the page keeps it and saves it as the sealed plan */
  const project = { id: 'p1', name: 'Silk', title: 'Diets and silk productivity', plan: { sealed: s } };
  const o = page(PS, project);
  T.consent = async () => true;
  await o.button('Stamp with a trusted time').attrs.onclick({ currentTarget: {} });
  assert.equal(o.saves, 1);
  assert.ok(s.stamp && s.stamp.file && s.stamp.service === 'sectigo');
  o.button('Save the sealed plan').attrs.onclick();
  assert.equal(o.saved.name, 'Silk sealed plan.json');
  const text = o.saved.text;
  assert.equal(text, LIB.fileText(s.stamp.file));
  /* reopened from the saved text: the token, the time and the plan come back */
  const back = LIB.parseFileText(text);
  assert.equal(back.stamp.token, s.stamp.file.stamp.token);
  assert.deepEqual(JSON.parse(back.record.derived.plan), s.record);
  const c = await T.checkPlan(text);
  assert.equal(c.level, 'verified'); assert.equal(c.time, back.stamp.time); assert.equal(c.service, 'Sectigo');
  assert.match(c.text, /^The time is genuine and the sealed plan is unchanged: it existed on \w{3}, \d{1,2} \w{3} \d{4}, \d\d:\d\d, as Sectigo confirms\.$/);
  assert.deepEqual(await T.checkFiles([{ name: 'Silk sealed plan.json', bytes: new TextEncoder().encode(text) }]), c);
});

test('the stamp time appears on the plan page, once checked again; a changed stored time is never shown', async () => {
  const { T, PS } = load({ desktop: service('ok') }), s = await sealed();
  const r = await T.stampPlan(s, async () => true);
  s.stamp = { file: r.file, service: r.service };
  const o = page(PS, { id: 'p1', name: 'Silk', title: 'Diets', plan: { sealed: s } });
  const line = () => nodes(o.page).find(n => n.attrs.class === 'tt');
  await settled(o, () => line().kids.length);
  const sl = words(nodes(o.page).find(n => n.attrs.class === 'sl'));
  assert.match(sl, new RegExp('Fingerprint [0-9A-F ]+ Trusted time ' + T.when(r.time).replace(/[()]/g, '\\$&') + ', from Sectigo Local seal \\(not externally signed\\) Save the sealed plan$'));
  assert.ok(o.button('Check this stamp'));
  assert.ok(!o.button('Stamp with a trusted time'));
  /* the same page with the stored time edited on this computer */
  s.stamp = { file: JSON.parse(JSON.stringify(r.file)), service: 'sectigo' };
  s.stamp.file.stamp.time = '2026-01-01T00:00:00.000Z';
  const o2 = page(PS, { id: 'p1', name: 'Silk', title: 'Diets', plan: { sealed: s } });
  await settled(o2, () => nodes(o2.page).find(n => n.attrs.class === 'tt').kids.length);
  assert.match(o2.text(), /Not time-stamped yet The time kept with this plan did not pass the check\./);
  assert.doesNotMatch(o2.text(), /Trusted time/);
  assert.ok(o2.button('Stamp with a trusted time'), 'offered again');
  /* a stored stamp of another plan is not shown either */
  const t2 = await sealed(); t2.record.title = 'Another plan'; t2.sha256 = (await S.fingerprint(t2.record)).sha256;
  const r2 = await T.stampPlan(t2, async () => true);
  s.stamp = { file: r2.file, service: 'sectigo' };
  assert.deepEqual(await T.checkStored(s), { ok: false });
});

test('a changed file, a changed time, a recomputed fingerprint or another authority\'s time fails the check', async () => {
  const { T } = load({ desktop: service('ok') }), s = await sealed();
  const f = (await T.stampPlan(s, async () => true)).file;
  const edit = fn => { const g = JSON.parse(LIB.fileText(f)); fn(g); return JSON.stringify(g); };
  const level = async text => (await T.checkPlan(text)).level;
  const kw = t => t.replace("Welch's ANOVA", 'Kruskal-Wallis test');
  assert.equal(await level(edit(g => { g.record.derived.plan = kw(g.record.derived.plan); })), 'changed');
  assert.equal(await level(edit(g => { g.stamp.time = '2026-12-25T09:00:00.000Z'; })), 'changed');
  /* a forger who changes the plan and works every fingerprint out again: the time no longer belongs to it */
  const forged = JSON.parse(LIB.fileText(f));
  forged.record.derived.plan = kw(forged.record.derived.plan);
  forged.record.derived.sha256 = (await S.fingerprint(JSON.parse(forged.record.derived.plan))).sha256;
  forged.fingerprint = await S.fingerprint(forged.record);
  forged.id = await S.recordIdFor(forged.record, forged.record.date, forged.record.serial);
  assert.equal(await level(JSON.stringify(forged)), 'changed');
  /* the inner plan and the fingerprint it names must agree */
  assert.equal(await level(edit(g => { g.record.derived.sha256 = 'ab'.repeat(32); })), 'changed');
  const c = await T.checkPlan(edit(g => { g.stamp.time = '2026-12-25T09:00:00.000Z'; }));
  assert.equal(c.text, 'This sealed plan was changed after its time was given, or the time does not belong to it. Do not rely on it.');
  /* a time from an authority Tally does not trust is never shown as genuine */
  const { T: T2 } = load({ desktop: service('ok'), lib: await K.libWithRoot(OTHER.root.der) });
  const strange = await T2.checkPlan(LIB.fileText(f));
  assert.equal(strange.level, 'stamped');
  assert.equal(strange.text, 'The sealed plan is unchanged, but Tally cannot confirm who gave its time, so the time is not confirmed.');
  /* an unstamped trial plan, and a file that is no sealed plan at all */
  assert.equal(await level(S.canonicalText(s.record)), 'none');
  assert.equal(await level('{"not":"a plan"}'), 'unreadable');
  assert.equal(await level('<script>alert(1)</script>'), 'unreadable');
});

test('a sealed plan changed on this computer after sealing is not stamped, and nothing is sent', async () => {
  const net = service('ok'), { T } = load({ desktop: net }), s = await sealed();
  s.record.dataEntered = 18;   /* the fingerprint no longer matches */
  let asked = 0;
  const r = await T.stampPlan(s, async () => { asked++; return true; });
  assert.deepEqual(r, { ok: false, reason: 'changed' });
  assert.equal(asked, 0); assert.equal(net.calls.length, 0);
  assert.equal(T.notYet(r), 'The sealed plan was changed on this computer after it was sealed, so Tally does not stamp it.');
});

test('a reply signed by someone else is refused, not kept, and no other service is asked', async () => {
  const net = service('other'), { T } = load({ desktop: net });
  const r = await T.stampPlan(await sealed(), async () => true);
  assert.equal(r.ok, false); assert.equal(r.reason, 'bad-reply'); assert.equal(net.calls.length, 1);
  assert.equal(T.notYet(r), "The reply from Sectigo did not pass Tally's checks, so it was not kept. Try again later.");
});

test('offline: every service is tried, the sealed plan is kept, and the page says "Not time-stamped yet" and offers the action again', async () => {
  const net = service('offline'), { T, PS } = load({ desktop: net }), s = await sealed(), before = JSON.stringify(s);
  const o = page(PS, { id: 'p1', name: 'Silk', title: 'Diets', plan: { sealed: s } });
  T.consent = async () => true;
  await o.button('Stamp with a trusted time').attrs.onclick({ currentTarget: {} });
  assert.deepEqual(net.calls.map(c => c.args.url), URLS, 'Sectigo, then DigiCert, then FreeTSA');
  assert.equal(JSON.stringify(s), before, 'the sealed plan is unchanged'); assert.equal(o.saves, 0);
  assert.match(o.text(), /Local seal \(not externally signed\) Save the sealed plan Not time-stamped yet Tally could not reach a time service\. Try again when you are online\. Stamp with a trusted time/);
});

test('in a browser (no desktop app): nothing is asked or sent, and the page says stamping needs the desktop app', async () => {
  const { T, PS } = load(), s = await sealed();
  let asked = 0;
  T.consent = async () => { asked++; return true; };
  const o = page(PS, { id: 'p1', name: 'Silk', title: 'Diets', plan: { sealed: s } });
  await o.button('Stamp with a trusted time').attrs.onclick({ currentTarget: {} });
  assert.equal(asked, 0); assert.equal(s.stamp, undefined);
  assert.match(o.text(), /Local seal \(not externally signed\) Save the sealed plan Not time-stamped yet Stamping with a trusted time needs the desktop app\. Stamp with a trusted time/);
  assert.doesNotMatch(o.text(), /Trusted time /);
  assert.deepEqual(await T.stampBytes(new Uint8Array(3), async () => { asked++; return true; }), { ok: false, reason: 'desktop' });
  assert.equal(asked, 0);
});

test('the Word file: its proof file checks; a changed Word file, a damaged proof or another authority\'s proof does not', async () => {
  const net = service('ok'), { T } = load({ desktop: net });
  const doc = new TextEncoder().encode('PK the Word file bytes'), other = new TextEncoder().encode('PK another Word file');
  const r = await T.stampBytes(doc, async () => true);
  assert.equal(r.ok, true);
  const q = K.readRequest(new Uint8Array(Buffer.from(net.calls[0].args.derRequest, 'base64')));
  assert.equal(S.toHex(q.hash), S.toHex(await S.digest('SHA-512', doc)), 'only the Word file\'s fingerprint is sent');
  const ok = await T.checkFiles([{ name: 'Silk - Report.docx', bytes: doc }, { name: 'Silk - Report.tsr', bytes: r.reply }]);
  assert.equal(ok.level, 'verified'); assert.equal(ok.service, 'Sectigo');
  assert.match(ok.text, /^The time is genuine and the Word file is unchanged: it existed on .+, as Sectigo confirms\.$/);
  assert.equal((await T.checkReport(other, r.reply)).level, 'changed');
  const bad = r.reply.slice(); bad[bad.length - 5] ^= 1;
  assert.notEqual((await T.checkReport(doc, bad)).level, 'verified');
  assert.equal((await T.checkReport(doc, new Uint8Array([1, 2, 3]))).level, 'unreadable');
  const { T: T2 } = load({ desktop: net, lib: await K.libWithRoot(OTHER.root.der) });
  assert.equal((await T2.checkReport(doc, r.reply)).level, 'stamped');
  assert.equal((await T.checkFiles([{ name: 'a.docx', bytes: doc }])).level, 'choose');
});

test('the built page carries the seal and service code unchanged; trusted-time.js sends only tsa_request and nothing by any other path', async () => {
  const page = fs.readFileSync(path.join(tally, 'Tally.html'), 'utf8');
  const code = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(c => c.includes('root.TallyStamp ='));
  assert.ok(code, 'the page carries the trusted time');
  const c = vm.createContext({ console, crypto: globalThis.crypto, atob, TextEncoder, TextDecoder }); c.globalThis = c;
  vm.runInContext(code, c);
  assert.equal(JSON.stringify(c.TallyStamp.SERVICES), JSON.stringify(Services.SERVICES));
  /* the page is written with LF line ends (build.mjs), the sources may have CRLF */
  const same = (a, b, k) => assert.equal(a.toString(), b.toString().replace(/\r\n/g, '\n'), k);
  for (const k of ['requestStamp', 'anchorsOf']) same(c.TallyStamp[k], Services[k], k);
  const R = await import('../seal/record.mjs');
  for (const k of ['sealFile', 'verifyFile', 'planRecord']) same(c.TallyStamp[k], R[k], k);
  same(c.TallyStamp.readResponse, S.readResponse, 'readResponse');
  const src = fs.readFileSync(path.join(tally, 'source', 'web', 'trusted-time.js'), 'utf8');
  assert.deepEqual([...src.matchAll(/invoke\('([\w:|]+)'/g)].map(m => m[1]), ['tsa_request']);
  assert.doesNotMatch(src, /\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|import\(/);
  /* every word on screen goes through tr() */
  for (const m of src.matchAll(/text: '([^']*)'/g)) assert.fail('a text not through tr(): ' + m[1]);
});
