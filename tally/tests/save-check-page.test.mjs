// Saving, start to finish, in the built page (Tally.html), in Chromium (job stamp-save part B, 2 Dec 2026; ROAD rows 1 and 8):
// (1) a project with a plan, a stamped design, data and a result is kept and the page reloaded: everything comes back the
// same, the plan's fingerprint is the one its record gives, and the stamp still checks; (2) the original spreadsheet's name,
// size, date and fingerprint are kept with the project and survive a reload (Daniel: the original file is not kept, these
// facts are). The exported .tally file with the include-data tick on and off is checked in tests/include-data.test.mjs
// (the page's side) and shared/oscail-format/tests/tally_export.rs (the file's side).
// A scratch copy of Tally.html with a made-up time service (tests/stamp-fake.mjs), as stamp-trial-page.test.mjs.
// Run from tally/ after a build: node --test tests/save-check-page.test.mjs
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
import { seedSilkLive } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }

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

async function open() {
  const AUTH = await F.authority();
  const built = fs.readFileSync(path.join(here, '..', 'Tally.html'), 'utf8');
  const copy = K.swapAnchors(built, AUTH.root.der).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n?/, '');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tally-save-page-')), 'Tally.html');
  fs.writeFileSync(file, copy);
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  await p.exposeFunction('fakeWrite', () => {});
  await p.exposeFunction('fakeTsa', async args => K.netReply(args.url, await K.reply({ request: new Uint8Array(Buffer.from(args.derRequest, 'base64')), auth: AUTH, time: new Date() })));
  await p.addInitScript(BRIDGE);
  await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(pathToFileURL(file).href); await seedSilkLive(p);
  return { b, p, errors, url: pathToFileURL(file).href };
}
const kept = p => p.evaluate(() => { const q = TallyProjects.project('p-silk'); return JSON.parse(JSON.stringify({ sealed: q.plan.sealed, sheet: q.sheet, result: q.result })); });
const later = p => p.waitForTimeout(1200);   /* the datasheet is kept after a short pause (shell.js tableChanged) */

test('save and reload: plan, stamped design, data and result come back the same; the fingerprint and the stamp still check', { skip: !chromium && 'playwright not installed', timeout: 300000 }, async () => {
  const { b, p, errors } = await open();
  try {
    const click = await sealedPlan(p);
    await p.evaluate(async () => { const s = TallyProjects.project('p-silk').plan.sealed; s.record.dataEntered = 0; s.sha256 = (await TallySeal.fingerprint(s.record)).sha256; });
    await click('#rail .nv:has-text("Datasheet")'); await click('#rail .nv:has-text("Plan")'); await p.locator('#plan .sl').waitFor();
    await click('#plan .stl button:has-text("Stamp with a trusted time")'); await click('.ttdlg .btn.primary');
    await p.locator('#plan .sl .tt small').waitFor({ timeout: 60000 });
    await click('#rail .nv:has-text("Result")'); await click('#result .acard'); await click('#result .nextrow .btn');
    await p.locator('#result .rcols').waitFor({ timeout: 30000 });
    await p.evaluate(() => TallyProjects.save()); await later(p);
    const before = await kept(p);
    assert.ok(before.sealed && before.sealed.stamp && before.sealed.stamp.file, 'a stamped design');
    assert.ok(before.sheet && before.sheet.csv, 'data');
    assert.ok(before.result && before.result.ok, 'a result');
    await p.reload(); await p.waitForFunction(() => window.TallyProjects && TallyProjects.load().projects.length > 0);
    const after = await p.evaluate(() => { const q = TallyProjects.project('p-silk'); return JSON.parse(JSON.stringify({ sealed: q.plan.sealed, sheet: q.sheet, result: q.result })); });
    assert.deepEqual(after.sealed, before.sealed, 'the sealed plan and its stamp are as they were');
    assert.deepEqual(after.sheet, before.sheet, 'the datasheet is as it was');
    assert.deepEqual(after.result, before.result, 'the result is as it was');
    const fp = await p.evaluate(async sealed => (await TallySeal.fingerprint(sealed.record)).sha256, after.sealed);
    assert.equal(fp, after.sealed.sha256, 'the fingerprint is the one the record gives');
    const verdict = await p.evaluate(async sealed => { const c = await TallyTrustedTime.checkStored(JSON.parse(JSON.stringify(sealed))); return { ok: c.ok, service: c.service }; }, after.sealed);
    assert.deepEqual(verdict, { ok: true, service: 'Sectigo' });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('the original spreadsheet: its name, size, date and fingerprint are kept with the project, and survive a reload', { skip: !chromium && 'playwright not installed', timeout: 300000 }, async () => {
  const { b, p, errors } = await open();
  try {
    const click = async sel => p.locator(sel).first().click({ timeout: 10000 });
    await click('[data-project="p-silk"]'); await click('#home .projpage a.c-experiment');
    const csv = 'Diet,Silk\nLeaf,10\nLeaf,11\nMulberry,14\nMulberry,15\n';
    const when = Date.UTC(2026, 10, 3, 9, 30, 0);
    await p.evaluate(({ csv, when }) => { const dt = new DataTransfer(); dt.items.add(new File([csv], 'diets 3 Nov.csv', { type: 'text/csv', lastModified: when })); const i = document.getElementById('fileIn'); i.files = dt.files; i.dispatchEvent(new Event('change')); }, { csv, when });
    await p.waitForFunction(() => { const q = TallyProjects.project('p-silk'); return q && q.sheet && /Mulberry/.test(q.sheet.csv); }, null, { timeout: 15000 });
    await later(p);
    const want = { name: 'diets 3 Nov.csv', size: Buffer.byteLength(csv), modified: new Date(when).toISOString(), sha256: (await import('node:crypto')).createHash('sha256').update(csv).digest('hex') };
    assert.deepEqual((await kept(p)).sheet.source, want);
    await p.evaluate(() => TallyProjects.save()); await p.reload(); await p.waitForFunction(() => window.TallyProjects && TallyProjects.load().projects.length > 0);
    assert.deepEqual(await p.evaluate(() => TallyProjects.project('p-silk').sheet.source), want);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
