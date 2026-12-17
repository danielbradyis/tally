// Plan sample size and seal (source/web/plan-seal.js, design plan P2):
//  - the planning groups have exactly the user's SD, so the front door's power gives the same detectable difference as
//    the power engine's own tDetectable with that SD, df = k(n - 1) and alpha divided by the pairs;
//  - the seal packed into the page (build.mjs, seal/seal.mjs without its "export" words) gives the same canonical text
//    and fingerprint as seal.mjs itself.
// Run from tally/ after a build: node --test tests/plan-seal.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { load } from '../engine/results/index.mjs';
import { loadPower } from '../engine/power/power.mjs';
import * as Seal from '../seal/seal.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const ctx = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } });
ctx.globalThis = ctx;
for (const f of ['source/web/i18n.js', 'source/web/plan-seal.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), ctx, { filename: f });
const PS = ctx.TallyPlanSeal;

test('planning groups: every group has n values with sample SD exactly the planned SD', () => {
  for (const n of [3, 6, 12]) for (const g of PS.planningGroups(['Leaf', 'Blend', 'Pellet'], n, 1.5)) {
    const m = g.values.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(g.values.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1));
    assert.equal(g.values.length, n); assert.ok(Math.abs(m) < 1e-12); assert.ok(Math.abs(sd - 1.5) < 1e-12);
  }
});

test('the curve from the front door equals tDetectable (3 groups, SD 1.5, alpha 0.05 / 3, power 90%)', async () => {
  const A = await load(), P = await loadPower();
  for (const n of [3, 6, 12]) {
    const r = await A.power(PS.planningGroups(['Leaf', 'Blend', 'Pellet'], n, 1.5), { alpha: 0.05, power: 0.9, difference: 2 });
    assert.equal(r.ok, true);
    assert.equal(r.planning.pairs, 3);
    const d = P.tDetectable({ n, sd: 1.5, sdDf: 3 * (n - 1), alpha: 0.05, comparisons: 3, power: 0.9 });
    assert.ok(Math.abs(r.detectable.detectable[0] - d.detectable[0]) < 1e-9, `n = ${n}: ${r.detectable.detectable[0]} vs ${d.detectable[0]}`);
  }
});

test('the seal in the page gives the same canonical text and fingerprint as seal/seal.mjs', async () => {
  const page = fs.readFileSync(path.join(tally, 'Tally.html'), 'utf8');
  const code = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(c => c.includes('root.TallySeal ='));
  assert.ok(code, 'the page carries the seal');
  const c2 = vm.createContext({ console }); c2.globalThis = c2;
  vm.runInContext(code, c2);
  const record = { kind: 'tally-plan', version: 1, trial: true, title: 'Diets and silk productivity', plan: { Test: "Welch's ANOVA", 'Significance level': '0.05' }, answers: { groups: ['Leaf', 'Blend', 'Pellet'], n: '6' }, sealedAt: '2026-11-22T10:00:00.000Z', dataEntered: 54 };
  /* the record is made inside the page's realm, as the page makes it (a plain object of another realm is refused) */
  const inPage = vm.runInContext(`JSON.parse(${JSON.stringify(JSON.stringify(record))})`, c2);
  assert.equal(c2.TallySeal.canonicalText(inPage), Seal.canonicalText(record));
  /* the digest step is seal.mjs's own code (WebCrypto SHA-256 of the canonical UTF-8 bytes); checked here with Node's hash */
  const b = await Seal.fingerprint(record);
  assert.equal(createHash('sha256').update(c2.TallySeal.canonicalText(inPage), 'utf8').digest('hex'), b.sha256);
  assert.equal(typeof c2.TallySeal.fingerprint, 'function');
});

/* The words on the sealed plan page (plan-seal.js, sealedPage). The page is built with a stand-in for UI.el that keeps
   what it is given, so the words are the ones the real function writes; the browser check is seal-wording-page.test.mjs. */
function sealedWords(dataEntered) {
  const text = n => n == null ? '' : Array.isArray(n) ? n.map(text).join(' ') : typeof n !== 'object' ? String(n) : [n.attrs.text || '', ...n.kids.map(text)].join(' ');
  const c = vm.createContext({ console, UI: { el: (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids }) }, TallyIcons: { svg: () => '' } });
  c.globalThis = c;
  for (const f of ['source/web/i18n.js', 'source/web/plan-seal.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), c, { filename: f });
  let page = null;
  const sealed = { record: { kind: 'tally-plan', version: 1, trial: true, title: 'Diets and silk productivity', plan: { Test: "Welch's ANOVA" }, sealedAt: '2026-11-22T12:00:00.000Z', dataEntered }, sha256: 'ab'.repeat(32), at: '2026-11-22T12:00:00.000Z' };
  c.TallyPlanSeal.sealedPage({ replaceChildren: n => { page = n; } }, { project: { name: 'Silk', title: 'Diets and silk productivity', plan: { sealed } } });
  return text(page).replace(/\s+/g, ' ').trim();
}

test('a plan made after data were entered says only "Plan written on [date]"; before any data is unchanged', () => {
  const after = sealedWords(54), before = sealedWords(0);
  console.log('after data :', after); console.log('before data:', before);
  /* 12:00 UTC on 22 Nov is the 22nd or the 23rd wherever the test runs */
  assert.match(after, /Welch's ANOVA Plan written on 2[23] Nov 2026 Fingerprint /);
  assert.doesNotMatch(after, /after data|preregist|Sealed,/i);
  assert.match(before, /Welch's ANOVA Pre-sealed experiment design \w{3}, 2[23] Nov 2026, \d\d:\d\d Fingerprint /);
  assert.doesNotMatch(before, /Plan written/);
});

test('a date that cannot be read is not printed as a date', () => {
  assert.equal(PS.writtenOn('not a date'), 'Plan written');
  assert.equal(PS.writtenOn('2026-11-22T12:00:00.000Z').replace(/2[23] Nov/, '22 Nov'), 'Plan written on 22 Nov 2026');
});

test('no page source says a plan was sealed "after data were entered" or preregistered', () => {
  const dir = path.join(tally, 'source', 'web');
  const hits = fs.readdirSync(dir).filter(f => f.endsWith('.js')).flatMap(f => fs.readFileSync(path.join(dir, f), 'utf8').split('\n')
    .map((line, n) => /after data were entered|sealed,? after data|pre-?regist/i.test(line) ? `${f}:${n + 1}` : null).filter(Boolean));
  assert.deepEqual(hits, []);
});
