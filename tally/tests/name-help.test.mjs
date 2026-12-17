// Job name-help (2 Dec 2026): the name asked once at first start (Skip never blocks), the name on a newly sealed plan only, old sealed plans
// still verifying, and the Help entries (Trial guide only in a trial build; Trial data and Probability calculator only when their function exists).
// Run from tally/: node build.mjs && node --test tests/name-help.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as Seal from '../seal/seal.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');

async function open(keep) {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1366, height: 768 } }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  if (keep) await c.addInitScript(k => { if (k) localStorage.setItem('tally.dashboard', k); }, keep);
  await (await dashFirst(p)).goto(PAGE); await p.waitForSelector('#home .dashmain');
  return { b, p, errors };
}
const stored = p => p.evaluate(() => localStorage.getItem('tally.dashboard'));

/* removed 8 Dec 2026 (job stats-first-ui): the first-start name bar is gone from the Projects screen (Daniel, 8 Dec 2026: calm default); the name is set from Help */

/* removed 8 Dec 2026 (job stats-first-ui): the first-start name bar is gone from the Projects screen (Daniel, 8 Dec 2026: calm default); the name is set from Help */

test('the name is on a newly sealed plan; a plan sealed without a name, and an old sealed plan, still verify', async () => {
  const { b, p } = await open();
  try {
    const out = await p.evaluate(async () => {
      const PS = window.TallyPlanSeal, D = window.TallyDash, proj = { id: 'x', name: 'Diet', title: 'Diet', plan: { answers: {} } }, list = [['Groups', '3']];
      D.prefs().name = '';
      const none = PS.recordOf(proj, list, 0);
      D.prefs().name = 'Ada Lovelace';
      const named = PS.recordOf(proj, list, 0);
      const old = JSON.parse(JSON.stringify(none));
      return { none, named, noneFp: (await window.TallySeal.fingerprint(none)).sha256, namedFp: (await window.TallySeal.fingerprint(named)).sha256, oldFp: (await window.TallySeal.fingerprint(old)).sha256 };
    });
    assert.equal(out.named.person, 'Ada Lovelace'); assert.ok(!('person' in out.none), 'no name, no field: the record is the one it always was');
    assert.equal(out.namedFp, await Seal.fingerprint(out.named).then(f => f.sha256), 'page and seal.mjs agree');
    assert.equal(out.noneFp, (await Seal.fingerprint(out.none)).sha256);
    assert.equal(out.oldFp, out.noneFp);
    assert.notEqual(out.namedFp, out.noneFp, 'the name is part of what is sealed');
    // an old sealed record (no person field) checks against its stored fingerprint exactly as before
    const oldRec = { kind: 'tally-plan', version: 1, trial: true, project: 'P', title: 'T', plan: { a: 'b' }, answers: {}, sealedAt: '2026-11-30T10:00:00.000Z', dataEntered: 0 };
    const stored = (await Seal.fingerprint(oldRec)).sha256;
    const again = await p.evaluate(async r => (await window.TallySeal.fingerprint(r)).sha256, oldRec);
    assert.equal(again, stored);
  } finally { await b.close(); }
});

test('Help: Trial guide is there and opens; Trial data and Probability calculator show only when their function exists', async () => {
  const { b, p, errors } = await open();
  try {
    /* the other jobs' Trial data and calculator are in the page now: take them away to see the entries hidden */
    await p.evaluate(() => { delete window.TallyTrialData; delete window.TallyCalc; });
    /* a clean v1.0 build carries no trial guide (build.mjs: only with TALLY_TRIAL=1 or --trial), so Help has no entry for it */
    await p.click('#home .helpb');
    assert.ok(!(await p.locator('.popmenu button').allTextContents()).includes('Trial guide'), 'no Trial guide in a clean build');
    await p.keyboard.press('Escape');
    /* a trial build carries the guide's text (without picture lines or gap notes), as build.mjs embeds it */
    const guideText = fs.readFileSync(path.join(here, '..', 'docs', 'TRIAL-GUIDE.md'), 'utf8').split('\n').filter(l => !/^!\[/.test(l) && !/\[GAP/.test(l)).join('\n');
    await p.evaluate(t => { window.TALLY_TRIAL_GUIDE = t; }, guideText);
    await p.click('#home .helpb');
    const labels = await p.locator('.popmenu button').allTextContents();
    assert.ok(labels.includes('Trial guide')); assert.ok(!labels.includes('Trial data')); assert.ok(!labels.includes('Probability calculator'));
    await p.click('.popmenu button:text-is("Trial guide")');
    await p.waitForSelector('dialog.guide[open]');
    assert.ok(/Tally trial guide/.test(await p.locator('dialog.guide h2').first().textContent()));
    assert.ok(!/GAP|!\[/.test(await p.locator('dialog.guide').textContent()), 'no gap notes or picture marks');
    await p.screenshot({ path: path.join(here, '..', 'docs', 'jobs', 'name-help', 'trial-guide.png') });
    await p.click('dialog.guide button:text-is("Close")');
    await p.evaluate(() => { window.__t = []; window.TallyTrialData = { open: () => window.__t.push('data') }; window.TallyCalc = { open: () => window.__t.push('calc') }; });
    await p.click('#home .helpb');
    const l2 = await p.locator('.popmenu button').allTextContents();
    assert.ok(l2.includes('Trial data') && l2.includes('Probability calculator'));
    await p.click('.popmenu button:text-is("Trial data")'); await p.click('#home .helpb'); await p.click('.popmenu button:text-is("Probability calculator")');
    assert.deepEqual(await p.evaluate(() => window.__t), ['data', 'calc']);
    await p.click('#home .helpb'); await p.screenshot({ path: path.join(here, '..', 'docs', 'jobs', 'name-help', 'help-menu.png') });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
