// Review round 1 of the trusted time (job stamp-review, 30 Nov 2026): each test here was written first, failed on the
// code as ported, and is kept. Page parts are loaded as in stamp-trial.test.mjs; no test goes on the network.
//  - SR1: a stamp kept with the plan that fails its check again is never what "Save the sealed plan" writes.
// Run from tally/: node --test tests/stamp-review.test.mjs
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
const nodes = n => n == null || typeof n !== 'object' ? [] : Array.isArray(n) ? n.flatMap(nodes) : [n, ...n.kids.flatMap(nodes)];
function load() {
  const net = K.bridge(async (cmd, args) => K.netReply(args.url, await K.reply({ request: new Uint8Array(Buffer.from(args.derRequest, 'base64')), auth: AUTH, time: new Date() })));
  Object.assign(globalThis, { UI: { el }, TallyIcons: { svg: () => '' }, TallyStamp: LIB, TallySeal: { canonicalText: S.canonicalText }, __TAURI_INTERNALS__: net });
  for (const f of ['trusted-time.js', 'plan-seal.js']) vm.runInThisContext(fs.readFileSync(path.join(tally, 'source', 'web', f), 'utf8'), { filename: f });
  return { T: globalThis.TallyTrustedTime, PS: globalThis.TallyPlanSeal };
}
const trial = () => ({ kind: 'tally-plan', version: 1, trial: true, project: 'Silk', title: 'Diets and silk productivity', plan: { Test: "Welch's ANOVA" }, answers: { groups: ['Leaf', 'Blend'], n: '6' }, sealedAt: new Date().toISOString(), dataEntered: 0 });
async function sealed() { const record = trial(); return { record, sha256: (await S.fingerprint(record)).sha256, at: record.sealedAt }; }
function page(PS, project) {
  const out = { page: null, saved: null };
  const ctx = { project, A: { saveFile: (name, text) => { out.saved = { name, text }; } }, save: () => {} };
  PS.sealedPage({ replaceChildren: n => { out.page = n; } }, ctx);
  out.button = t => nodes(out.page).find(n => n.tag === 'button' && n.attrs.text === t);
  out.line = () => nodes(out.page).find(n => n.attrs.class === 'tt');
  return out;
}
async function settled(done) { for (let i = 0; i < 300 && !done(); i++) await new Promise(r => setTimeout(r, 10)); }

test('SR1: a kept stamp that fails its check again is not what "Save the sealed plan" saves', async () => {
  const { T, PS } = load(), s = await sealed();
  const r = await T.stampPlan(s, async () => true);
  assert.equal(r.ok, true);
  /* the stored time edited on this computer, and a stored stamp that is no file at all */
  for (const stamp of [{ file: Object.assign(JSON.parse(JSON.stringify(r.file)), { stamp: { ...r.file.stamp, time: '2026-01-01T00:00:00.000Z' } }), service: 'sectigo' }, { file: { junk: 1 }, service: 'sectigo' }]) {
    const project = { id: 'p1', name: 'Silk', title: 'Diets', plan: { sealed: { ...s, stamp } } };
    const o = page(PS, project);
    await settled(() => o.line().kids.length);
    assert.match(nodes(o.line()).map(n => n.attrs && n.attrs.text || (typeof n === 'string' ? n : '')).join(' ') + JSON.stringify(o.line().kids), /Not time-stamped yet/);
    o.button('Save the sealed plan').attrs.onclick();
    assert.equal(o.saved.text, S.canonicalText(s.record), 'the plan itself, not a stamp that did not pass');
  }
});

/* SR0 (a gap, not a failure): until now no test showed that a real reply verifies against the certificates the page
   pins (chain.test.mjs takes its roots from the replies themselves). Recorded real replies, the pinned anchors. */
test('SR0: the real recorded replies of Sectigo, DigiCert and FreeTSA verify against the certificates Tally ships', async () => {
  const Services = await import('../seal/services.mjs');
  const fx = n => new Uint8Array(fs.readFileSync(path.join(tally, 'seal', 'test', 'fixtures', n)));
  const plan = JSON.parse(fs.readFileSync(path.join(tally, 'seal', 'test', 'fixtures', 'sample-plan.json'), 'utf8'));
  const nonce = { sectigo: '619e4f24e9559e53', digicert: '3798a8ed528389c8' };
  for (const [id, file] of [['sectigo', 'sectigo.tsr'], ['digicert', 'digicert.tsr'], ['freetsa', 'freetsa.tsr']]) {
    const roots = await Services.anchorsOf(Services.SERVICES.find(s => s.id === id));
    const r = await S.checkStamp(plan, fx(file), { nonce: nonce[id] ? S.fromHex(nonce[id]) : undefined, roots });
    assert.equal(r.trusted, true, id); assert.equal(r.anchorIndex, 0, id);
  }
  /* and not against another service's: Sectigo's reply is refused under DigiCert's certificates */
  await assert.rejects(S.checkStamp(plan, fx('sectigo.tsr'), { nonce: S.fromHex(nonce.sectigo), roots: await Services.anchorsOf(Services.SERVICES.find(s => s.id === 'digicert')) }), e => e instanceof S.SealError);
});
