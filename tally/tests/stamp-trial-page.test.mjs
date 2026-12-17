// The trusted time in the built page (Tally.html), in Chromium, start to finish (job stamp-trial, 30 Nov 2026): design
// a plan (the silkworm diets study), seal it, stamp it with a made-up time service through a stand-in desktop bridge
// (offline first, then online), save the sealed plan, check the saved file again (and a changed copy); then the
// report's Word file, its proof file beside it, and the check of both; and the same plan page in a plain browser.
// The page is a scratch copy of Tally.html with only the services' stored certificates swapped for a made-up root
// (tests/stamp-fake.mjs) and, because that changes the scripts' hashes, without its content security policy line.
// No call leaves the computer. Run from tally/ after a build: node --test tests/stamp-trial-page.test.mjs
// Pictures: SHOTS=<folder> (plan-stamped.png, consent.png, check.png, report-proof.png, plan-browser.png; 1366 x 768).
// MIT License, Copyright (c) 2026 Daniel Brady.
// The field question is shown here (TALLY_FIELD_QUESTION, qflow.js): since 8 Dec 2026 Tally no longer asks it on screen.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';
import { play, flat } from './question-flow-walk.mjs';
import * as F from '../seal/test/forge.mjs';
import * as K from './stamp-fake.mjs';
import { seedSilk } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const SHOTS = process.env.SHOTS || '';
/* the answers of seal-wording-2-page.test.mjs (three diets, the larva is the unit, 18 larvae) */
const SILK = {
  o_line: { tap: '#main [data-opt=l2]' }, o_measures: { fill: { '[data-typed]': 'Silk productivity' } },
  o_form: { tap: '#main [data-opt=diet]' }, o_given: { fill: { '#t-in': 'Blend' } },
  o_usual: { tap: '#main [data-opt=u1]', fill2: { '[data-typein]': 'Leaf' } },
  o_amounts: { tap: '#main [data-opt=others]', fill2: { '[data-typein=others]': 'Pellet' } },
  o_when: { tap: '#main [data-opt=end]' }, q_allow: { tap: '#main [data-opt=none]' },
  o_per_holder: { fill: { '#n-in': 1 } }, s_holders: { fill: { '#n-in': 18 } },
  o_reach: { tap: '#main [data-opt=each]' }, o_about: { fill: { '[data-f=n]': 18 } }, r_smallest: { fill: { '#n-in': 2 } },
};
/* the stand-in desktop bridge, inside the page: answers the shell's own commands, keeps every file written and passes
   each time request to the made-up service in Node */
const BRIDGE = () => {
  window.__calls = [];
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
  window.__TAURI_INTERNALS__ = {
    transformCallback: () => 1,
    invoke: async (cmd, args, opts) => {
      window.__calls.push(cmd);
      if (cmd === 'ready') return { paths: [] };
      if (cmd === 'save_dialog') return '/home/me/Documents/' + args.name;
      if (cmd === 'write_file') { await window.fakeWrite(decodeURIComponent(opts.headers['x-path']), b64(new Uint8Array(args))); return null; }
      if (cmd === 'tsa_request') return window.fakeTsa(args);
      if (cmd === 'ask') return true;
      return null;
    },
  };
};

async function sealedPlan(p) {
  const click = sel => p.locator(sel).first().click({ timeout: 10000 });
  await click('[data-project="p-silk"]'); /* Changed 1 Dec 2026 on Daniel's words (raw/2026-12-01-daniel-q224-project-page-first-yes-five-gaps-continue-session_01UZiJV8qbce7cwmNh6cBfjY.txt): a project clicked in the left panel opens its project page first, then the experiment */ await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")'); /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary');
  await play(p, SILK);
  await p.locator('#plan .sec[data-row="groups"] .ln').waitFor();
  await click('#plan .sec[data-row="size"] .pen'); await p.locator('#plan .sz[data-key="sd"]').fill('1.5'); await p.locator('#plan .sz[data-key="loss"]').fill('0'); await p.locator('#plan .sz[data-key="loss"]').blur();   /* L8: three diets size on the several-groups page (plan-routing.js) */
  await p.locator('#plan [data-act="route-use"]:visible').waitFor({ timeout: 30000 });
  await click('#plan .szp .btn'); await click('#plan .acts .btn'); await click('.sealdlg .btn');
  await p.locator('#plan .sl').waitFor();
  return click;
}
async function chooseFiles(p, files, where = '#plan') {
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.locator(where + ' button:has-text("Check this stamp")').click()]);
  await chooser.setFiles(files.map(([name, buffer]) => ({ name, mimeType: 'application/octet-stream', buffer })));
  await p.locator('.ttdlg .tt-answer').waitFor();
  const answer = flat(await p.locator('.ttdlg .tt-answer').innerText());
  if (SHOTS && files.length === 1 && await p.locator('.ttdlg .tt-answer').getAttribute('data-level') === 'verified') await p.screenshot({ path: path.join(SHOTS, 'check.png') });
  await p.locator('.ttdlg .btn').click();
  return answer;
}

test('trusted time, desktop app (stand-in bridge, made-up service): plan sealed, stamped, saved, checked; Word file and its proof', { skip: !chromium && 'playwright not installed', timeout: 300000 }, async () => {
  const AUTH = await F.authority();
  const built = fs.readFileSync(path.join(here, '..', 'Tally.html'), 'utf8');
  const copy = K.swapAnchors(built, AUTH.root.der).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n?/, '');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tally-stamp-page-')), 'Tally.html');
  fs.writeFileSync(file, copy);
  const b = await chromium.launch();
  try {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p = await ctx.newPage();
    const errors = [], written = new Map(), sent = [];
    let offline = true;
    p.on('pageerror', e => errors.push(String(e)));
    await p.exposeFunction('fakeWrite', (where, data) => { written.set(where, Buffer.from(data, 'base64')); });
    await p.exposeFunction('fakeTsa', async args => {
      sent.push(args);
      if (offline) throw 'seal-net-connect';
      const der = new Uint8Array(Buffer.from(args.derRequest, 'base64'));
      return K.netReply(args.url, await K.reply({ request: der, auth: AUTH, time: new Date() }));
    });
    await p.addInitScript(BRIDGE);
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(pathToFileURL(file).href);
    const click = await sealedPlan(p);
    const calls = () => p.evaluate(() => window.__calls.filter(c => c === 'tsa_request').length);
    /* the datasheet of this example already holds values; the record is set to none, as seal-wording-page.test.mjs
       does, and its fingerprint worked out again, so the page is the released design's "sealed before any data" (with its
       stamp picture) */
    const replan = async () => { await click('#rail .nv:has-text("Datasheet")'); await click('#rail .nv:has-text("Plan")'); await p.locator('#plan .sl').waitFor(); };
    await p.evaluate(async () => { const s = TallyProjects.project('p-silk').plan.sealed; s.record.dataEntered = 0; s.sha256 = (await TallySeal.fingerprint(s.record)).sha256; });
    await replan();

    /* offline: consent first, then every service tried; "Not time-stamped yet"; the action offered again */
    await click('#plan .stl button:has-text("Stamp with a trusted time")');
    await p.locator('.ttdlg').waitFor();
    const consent = flat(await p.locator('.ttdlg').innerText());
    console.log('consent                :', consent);
    assert.match(consent, /Tally sends only the fingerprint of the sealed plan, a short code worked out from it, to Sectigo, a certified time service/);
    assert.match(consent, /If Sectigo cannot be reached, Tally asks DigiCert, then FreeTSA\./);
    assert.doesNotMatch(consent, /RFC|token|\bTSA\b/);   /* FreeTSA is that service's own name */
    assert.equal(await calls(), 0, 'nothing sent before the yes');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'consent.png') });
    await click('.ttdlg .btn.primary');
    await p.locator('#plan .stl small').waitFor({ timeout: 30000 });
    const notYet = flat(await p.locator('#plan .stl').innerText());
    console.log('offline                :', notYet);
    assert.equal(notYet, 'Not time-stamped yet Tally could not reach a time service. Try again when you are online. Stamp with a trusted time');
    assert.deepEqual(sent.map(s => s.url), ['https://timestamp.sectigo.com/qualified', 'http://timestamp.digicert.com', 'https://freetsa.org/tsr']);

    /* online: the time is kept with the plan and shown once checked */
    offline = false; sent.length = 0;
    await click('#plan .stl button:has-text("Stamp with a trusted time")');
    await click('.ttdlg .btn.primary');
    await p.locator('#plan .sl .tt small').waitFor({ timeout: 60000 });
    const sl = flat(await p.locator('#plan .sl').innerText());
    console.log('plan page, stamped     :', sl);
    assert.match(sl, /^Pre-sealed experiment design .+ Fingerprint [0-9A-F ]+ Trusted time \w{3}, \d{1,2} \w{3} \d{4}, \d\d:\d\d, from Sectigo Trial version: not signed Save the sealed plan$/);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'plan-stamped.png') });
    assert.equal(sent.length, 1);
    assert.deepEqual(Object.keys(sent[0]).sort(), ['consent', 'derRequest', 'url']);
    const q = K.readRequest(new Uint8Array(Buffer.from(sent[0].derRequest, 'base64')));
    assert.deepEqual([Buffer.from(sent[0].derRequest, 'base64').length, q.parts, q.nonce.length], [101, 4, 8]);
    const stored = await p.evaluate(() => TallyProjects.project('p-silk').plan.sealed);
    assert.equal(K.b64(q.hash), Buffer.from(stored.stamp.file.fingerprint.sha512, 'hex').toString('base64'));
    assert.equal(flat(await p.locator('#plan .stl').innerText()), 'Check this stamp Print certificate');   /* the printable certificate beside it (Daniel, 1 Dec: yes to gap 4) */

    /* the sealed plan changed on this computer after the stamp: its kept time is not shown, the action is offered again */
    await p.evaluate(() => { TallyProjects.project('p-silk').plan.sealed.record.dataEntered = 18; });
    await replan();
    await p.locator('#plan .stl button:has-text("Stamp with a trusted time")').waitFor({ timeout: 60000 });
    assert.match(flat(await p.locator('#plan .sl').innerText()), /Not time-stamped yet The time kept with this plan did not pass the check\. Trial version: not signed/);
    assert.doesNotMatch(flat(await p.locator('#plan').innerText()), /Trusted time/);
    await p.evaluate(() => { TallyProjects.project('p-silk').plan.sealed.record.dataEntered = 0; });
    await replan();
    await p.locator('#plan .sl .tt small').waitFor({ timeout: 60000 });
    assert.match(flat(await p.locator('#plan .sl').innerText()), /Trusted time .+, from Sectigo/);

    /* saved, then reopened and checked; a changed copy fails */
    await click('#plan .sl button:has-text("Save the sealed plan")');
    await p.waitForFunction(() => window.__calls.includes('write_file'));
    const savedPath = [...written.keys()].find(k => k.endsWith('sealed plan.json'));
    assert.ok(savedPath, 'the sealed plan was saved');
    const saved = written.get(savedPath), json = JSON.parse(saved.toString('utf8'));
    assert.equal(json.format, 'tally-seal'); assert.ok(json.stamp.token);
    /* the reload starts from what this page stored, carried in as Tally wrote it: under heavy load Chromium now and then
       kept this page's storage to the page alone, so the reload read the project as first seeded and the stamped time
       could never appear (job flaky-stamp-page, 3 Dec 2026: a second page heard none of its writes) */
    const kept = await p.evaluate(() => localStorage.getItem('tally.projects'));
    assert.match(kept, /"sealed":\{/); assert.match(kept, /"stamp":\{/);
    await p.addInitScript(v => { localStorage.setItem('tally.projects', v); }, kept);
    await p.reload();
    await p.locator('[data-project="p-silk"]').first().click(); await p.locator('#home .projpage a.c-experiment').first().click(); await p.locator('#rail .nv:has-text("Plan")').click();
    await click('#rail .nv:has-text("Plan")');
    await p.locator('#plan .sl .tt small').waitFor({ timeout: 60000 });
    const good = await chooseFiles(p, [['Silkworm diets sealed plan.json', saved]]);
    console.log('check, saved file      :', good);
    assert.match(good, /^The time is genuine and the sealed plan is unchanged: it existed on .+, as Sectigo confirms\.$/);
    json.record.derived.plan = json.record.derived.plan.replace('"Test":"', '"Test":"Kruskal-Wallis test, not ');
    const bad = await chooseFiles(p, [['changed.json', Buffer.from(JSON.stringify(json))]]);
    console.log('check, changed file    :', bad);
    assert.equal(bad, 'This sealed plan was changed after its time was given, or the time does not belong to it. Do not rely on it.');

    /* the report: Word file saved, stamped, its proof file saved beside it, one plain line; both checked */
    await click('#rail button:has-text("Report")');
    await p.locator('#report .rp-report .svgbox svg').waitFor({ timeout: 60000 });
    await click('#report .rp-acts .btn.primary');
    await click('#report .rp-pbar .btn:has-text("Word (.docx)")');
    await p.locator('#report .rp-proof button').waitFor({ timeout: 60000 });
    assert.equal(flat(await p.locator('#report .rp-proof').innerText()), 'Stamp the Word file with a trusted time');
    sent.length = 0;
    await click('#report .rp-proof button');
    await p.locator('.ttdlg').waitFor();
    assert.match(flat(await p.locator('.ttdlg').innerText()), /Tally sends only the fingerprint of the Word file/);
    await click('.ttdlg .btn.primary');
    await p.locator('#report .rp-proof:has-text("Keep both files together")').waitFor({ timeout: 60000 });
    const line = flat(await p.locator('#report .rp-proof').innerText());
    console.log('report line            :', line);
    assert.match(line, /^Silkworm diets - Report\.tsr proves that this Word file existed, unchanged, on \w{3}, \d{1,2} \w{3} \d{4}, \d\d:\d\d \(Sectigo\)\. Keep both files together\. Check this stamp$/);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'report-proof.png') });
    const docx = written.get('/home/me/Documents/Silkworm diets - Report.docx'), tsr = written.get('/home/me/Documents/Silkworm diets - Report.tsr');
    assert.ok(docx && tsr, 'the Word file and its proof file were saved side by side');
    const wq = K.readRequest(new Uint8Array(Buffer.from(sent[0].derRequest, 'base64')));
    assert.equal(K.b64(wq.hash), (await import('node:crypto')).createHash('sha512').update(docx).digest('base64'), 'only the Word file\'s fingerprint was sent');
    const both = await chooseFiles(p, [['Silkworm diets - Report.docx', docx], ['Silkworm diets - Report.tsr', tsr]], '#report');
    console.log('check, Word and proof  :', both);
    assert.match(both, /^The time is genuine and the Word file is unchanged: it existed on .+, as Sectigo confirms\.$/);
    const other = Buffer.concat([docx, Buffer.from([0])]);
    assert.equal(await chooseFiles(p, [['x.docx', other], ['x.tsr', tsr]], '#report'), 'This Word file is not the one the proof file was made for: it was changed, or the two files do not belong together.');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('trusted time in a plain browser: nothing asked or sent; the page says stamping needs the desktop app', { skip: !chromium && 'playwright not installed', timeout: 240000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(pathToFileURL(path.join(here, '..', 'Tally.html')).href);
    const click = await sealedPlan(p);
    await click('#plan .stl button:has-text("Stamp with a trusted time")');
    await p.locator('#plan .stl small').waitFor();
    assert.equal(await p.locator('.ttdlg').count(), 0, 'no consent question: nothing can be sent');
    const words = flat(await p.locator('#plan .stl').innerText());
    console.log('browser                :', words);
    assert.equal(words, 'Not time-stamped yet Stamping with a trusted time needs the desktop app. Stamp with a trusted time');
    assert.doesNotMatch(flat(await p.locator('#plan').innerText()), /Trusted time/);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'plan-browser.png') });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
