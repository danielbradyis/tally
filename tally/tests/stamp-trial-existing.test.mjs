// Step 0 of job stamp-trial: tests of the existing code the job touches, run before any new code.
//  - the sealed plan page (source/web/plan-seal.js, sealedPage), not yet stamped: its words, its save link and the file
//    it saves (the plan record's canonical text), built with a stand-in for UI.el that keeps what it is given;
//  - the seal record (seal/record.mjs) written and read back: a plan record holding the trial page's sealed record,
//    sealed with an outside time from a made-up authority (seal/test/forge.mjs), saved as text, read again and
//    checked; a changed record, a changed time and a time from another record fail.
// Run from tally/: node --test tests/stamp-trial-existing.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import * as S from '../seal/seal.mjs';
import * as R from '../seal/record.mjs';
import * as F from '../seal/test/forge.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const AT = '2026-11-22T12:00:00.000Z';
const trialRecord = dataEntered => ({ kind: 'tally-plan', version: 1, trial: true, project: 'Silk', title: 'Diets and silk productivity', plan: { Test: "Welch's ANOVA", 'Significance level': '0.05' }, answers: { groups: ['Leaf', 'Blend', 'Pellet'], n: '6', measure: 'Silk productivity' }, sealedAt: AT, dataEntered });

/* the page, with a stand-in for UI.el */
const nodes = n => n == null || typeof n !== 'object' ? [] : Array.isArray(n) ? n.flatMap(nodes) : [n, ...n.kids.flatMap(nodes)];
const words = n => n == null ? '' : Array.isArray(n) ? n.map(words).join(' ') : typeof n !== 'object' ? String(n) : [n.attrs.text || '', ...n.kids.map(words)].join(' ');
function planPage(dataEntered) {
  const c = vm.createContext({ console, UI: { el: (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids }) }, TallyIcons: { svg: () => '' } });
  c.globalThis = c;
  for (const f of ['source/web/i18n.js', 'source/web/plan-seal.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), c, { filename: f });
  c.TallySeal = { canonicalText: r => S.canonicalText(JSON.parse(JSON.stringify(r))) };
  let page = null, saved = null;
  const sealed = { record: trialRecord(dataEntered), sha256: 'ab'.repeat(32), at: AT };
  c.TallyPlanSeal.sealedPage({ replaceChildren: n => { page = n; } }, { A: { saveFile: (name, text, mime) => { saved = { name, text, mime }; } }, project: { name: 'Silk', title: 'Diets and silk productivity', plan: { sealed } } });
  const all = nodes(page), sl = all.find(n => n.attrs.class === 'sl');
  all.find(n => n.tag === 'button' && n.attrs.text).attrs.onclick();
  return { sl: words(sl).replace(/\s+/g, ' ').trim(), saved, sealed };
}

test('existing sealed plan page, before any data: its lines, its link and the file it saves', () => {
  const b = planPage(0);
  assert.match(b.sl, /^Pre-sealed experiment design \w{3}, 2[23] Nov 2026, \d\d:\d\d Fingerprint ABAB ABAB ABAB Local seal \(no external time-stamp\) Save the sealed plan$/);
  assert.equal(b.saved.name, 'Silk sealed plan.json');
  assert.equal(b.saved.mime, 'application/json');
  assert.equal(b.saved.text, S.canonicalText(b.sealed.record));
});

test('existing sealed plan page, plan written after data: its lines and its link', () => {
  const a = planPage(18);
  assert.match(a.sl, /^Plan written on 2[23] Nov 2026 Fingerprint ABAB ABAB ABAB Local seal \(no external time-stamp\) Save the plan$/);
  assert.equal(a.saved.name, 'Silk plan.json');
});

/* the seal record: write, save as text, read back, check */
const INST = 'ABCDEFGHJKMNPQRSTVWXYZ01';
const T = new Date(Date.UTC(2026, 10, 22, 12, 5, 0));
let AUTH;
const auth = async () => (AUTH ||= await F.authority());
const hexBytes = h => Uint8Array.from(h.match(/../g).map(x => parseInt(x, 16)));
async function wrapped(dataEntered = 0) {
  const tr = trialRecord(dataEntered), fp = await S.fingerprint(tr);
  return R.planRecord({ program: { version: '1.0.0-beta.1' }, questionSet: { id: 'tally-plan-trial', version: '1' }, installation: INST, date: AT.slice(0, 10), serial: 1, answers: {}, derived: { plan: tr, sha256: fp.sha256 } });
}
async function stamped(time = T) {
  const a = await auth(), rec = await wrapped(), local = await R.sealFile(rec);
  const reply = await F.token({ hash: hexBytes(local.fingerprint.sha512), signerCert: a.signer, signerKeys: a.signerKeys, certs: [a.signer.der, a.inter.der], time });
  return R.sealFile(rec, { reply, roots: [a.root.der] });
}

test('seal record: a plan record can hold the trial page\'s sealed record (no field is refused as personal)', async () => {
  const r = await wrapped();
  assert.equal(r.kind, 'tally-plan');
  assert.deepEqual(r.derived.plan, trialRecord(0));
  assert.equal(r.derived.sha256, (await S.fingerprint(trialRecord(0))).sha256);
});

test('seal record: written with an outside time, saved as text, read back: verified, time kept', async () => {
  const a = await auth(), f = await stamped(), text = R.fileText(f);
  assert.equal(f.version, R.UNSIGNED_VERSION);
  assert.equal(f.stamp.time, T.toISOString());
  const back = R.parseFileText(text);
  assert.deepEqual(back, JSON.parse(text));
  const v = await R.verifyFile(text, { roots: [a.root.der] });
  assert.equal(v.ok, true); assert.equal(v.level, 'verified'); assert.equal(v.time, f.stamp.time);
  /* without the root the time is only "stamped", never verified */
  assert.equal((await R.verifyFile(text, {})).level, 'stamped');
  /* another authority's root: not verified */
  const other = await F.authority();
  assert.notEqual((await R.verifyFile(text, { roots: [other.root.der] })).level, 'verified');
});

test('seal record: a changed record, a changed time or a time from another record fails', async () => {
  const a = await auth(), f = await stamped(), roots = [a.root.der];
  const changed = JSON.parse(R.fileText(f)); changed.record.derived.plan.plan.Test = 'Kruskal-Wallis test';
  assert.equal((await R.verifyFile(changed, { roots })).level, 'changed');
  const later = JSON.parse(R.fileText(f)); later.stamp.time = '2026-11-23T09:00:00.000Z';
  assert.equal((await R.verifyFile(later, { roots })).level, 'changed');
  const g = await stamped(new Date(Date.UTC(2026, 10, 22, 13, 0, 0)));
  const swapped = JSON.parse(R.fileText(f)); swapped.record.derived.plan.dataEntered = 3;
  swapped.stamp = g.stamp;
  assert.equal((await R.verifyFile(swapped, { roots })).level, 'changed');
  assert.equal((await R.verifyFile('{"format":"tally-seal"', { roots })).level, 'unreadable');
});

test('seal record: a time earlier than the seal\'s day is refused, never stored', async () => {
  const a = await auth(), rec = await wrapped(), local = await R.sealFile(rec);
  const reply = await F.token({ hash: hexBytes(local.fingerprint.sha512), signerCert: a.signer, signerKeys: a.signerKeys, certs: [a.signer.der, a.inter.der], time: new Date(Date.UTC(2026, 10, 21, 23, 0, 0)) });
  await assert.rejects(R.sealFile(rec, { reply, roots: [a.root.der] }), e => e.code === 'stamp-before-date');
});
