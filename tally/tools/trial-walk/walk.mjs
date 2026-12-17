// walk.mjs: one machine walk of the whole trial route in the built Tally page (Tally.html), in Chromium through Playwright:
// design an experiment, seal and stamp it, save and check the stamped file, then Tally Stats: paste, label, choose a test,
// result, figure, report, Word file, send-back file. The route is docs/TRIAL-GUIDE.md; the page is not changed (only the
// trial build's own line, window.TALLY_TRIAL = true, is set when the page was built without it, and a stand-in for the
// desktop shell answers its file and time-service commands). Reads Tally, never changes it.
//   from tally/: node build.mjs && node tools/trial-walk/walk.mjs
//   WALK_OFFLINE=1 sends nothing to a time service; WALK_OUT=<folder> keeps the pictures and saved files there.
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from '../../tests/field-pick.mjs';
import { autoAct, flat } from '../../tests/question-flow-walk.mjs';
import { readRequest, b64 } from '../../tests/stamp-fake.mjs';
import { execFileSync } from 'node:child_process';
import zlib from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const PAGE = pathToFileURL(process.env.TALLY_PAGE || path.join(here, '..', '..', 'Tally.html')).href;
const OUT = process.env.WALK_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'tally-trial-walk-'));
fs.mkdirSync(OUT, { recursive: true });
const NAME = process.env.WALK_NAME || '', TRACE = process.env.WALK_TRACE === '1', FROM = +process.env.WALK_FROM || 1;
const BAD = /\bundefined\b|\bNaN\b|\[object Object\]|\{[A-Za-z_]+\}/;   // words a stranger must never see

const results = [], S = {};   // S: what one step leaves for the next
let page = null, errors = [];
class Blocked extends Error {}
const ok = (cond, what) => { if (!cond) throw new Error(what); };
/* a fault in Tally that does not stop the route: pictured where it shows, the step fails at its end and the walk goes on */
let faults = [];
async function fault(what) {
  const shot = path.join(OUT, 'fault-' + String(results.length + 1).padStart(2, '0') + '-' + (faults.length + 1) + '.png');
  await page.waitForTimeout(500);   // a screen fading in is pictured once it is there
  await page.screenshot({ path: shot }).catch(() => {});
  faults.push(what + ' (picture: ' + shot + ')');
}
const like = (text, re, what) => ok(re.test(text), what + ': "' + String(text).slice(0, 300) + '"');
const clean = async (text, where) => { if (BAD.test(text)) await fault(where + ' shows "' + (String(text).match(BAD) || [''])[0] + '"'); };
const text = sel => page.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText : ''; }, sel).then(flat);
const click = sel => page.locator(sel).first().click({ timeout: 10000 });

let stopped = null;   // the step that could not go on: the steps after it in the same part are not reached
async function step(n, name, fn) {
  const row = { n, name, verdict: 'PASS', notes: [] };
  if (stopped) { row.verdict = 'FAIL'; row.notes.push('not reached: step ' + stopped + ' could not go on'); results.push(row); console.log('FAIL    ' + String(n).padStart(2) + ' ' + name + '\n           ' + row.notes[0]); return; }
  const note = s => row.notes.push(s);
  const t0 = Date.now(); errors.length = 0; faults = [];
  try { await fn(note); if (errors.length) throw new Error('script error on the page: ' + errors[0]); if (faults.length) throw new Error(faults.length + ' fault(s) in Tally, the route went on'); }
  catch (e) {
    row.verdict = e instanceof Blocked ? 'BLOCKED' : 'FAIL'; row.notes.push(...faults, String(e.message).split('\n')[0]);
    if (!(e instanceof Blocked) && !/fault\(s\) in Tally, the route went on$/.test(e.message)) stopped = n;
    row.shot = path.join(OUT, 'step-' + String(n).padStart(2, '0') + '.png');
    await page.screenshot({ path: row.shot }).catch(() => { row.shot = null; });
  }
  row.s = ((Date.now() - t0) / 1000).toFixed(1);
  results.push(row);
  console.log(row.verdict.padEnd(7) + ' ' + String(n).padStart(2) + ' ' + name + ' (' + row.s + ' s)' + row.notes.map(x => '\n           ' + x).join('') + (row.shot ? '\n           picture: ' + row.shot : ''));
  return row.verdict !== 'FAIL';
}

/* the answers a stranger gives for a simple study: plants, one stage, height at the end, fertiliser or the usual feed;
   every other question is answered like a plain user (tests/question-flow-walk.mjs) */
const DESIGN = { o_line: { tap: '#main [data-opt=l0]' }, o_measures: { tap: '#main [data-opt=ht]' }, o_given: { fill: { '#t-in': 'Fertiliser' } },
  q_allow: { tap: '#main [data-opt=none]' }, o_when: { tap: '#main [data-opt=end]' } };

/* one question of the flow answered as the script says, or like a plain user; gives the question's id */
async function answer(script, last) {
  const id = await page.evaluate(() => window.TrialPlayer.flow()[window.TrialPlayer.state().at]);
  ok(id !== last, 'the questions stopped at ' + id + ': "' + (await text('#main')).slice(0, 200) + '"');
  if (TRACE) console.log('   ' + id + ': ' + (await text('#main')).slice(0, 160));
  await clean(await text('#main'), 'question ' + id);
  const act = script[id] || await autoAct(page, id);
  for (const [sel, v] of Object.entries(act.fill || {})) { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'input'); }
  for (const sel of [].concat(act.tap || [])) await page.click(sel);
  await click('#main [data-act=next]:not([disabled])');
  return id;
}

async function design(note) {
  await page.goto(PAGE);
  like(await text('#home'), /Experimental design.*Tally Stats/, 'the home screen offers the two parts');
  ok(!/Analyse my data/.test(await text('body')), 'the old name "Analyse my data" is on the home screen');
  /* "Your name": Skip, as the guide allows; WALK_NAME=<name> types one instead (FAULTS.md, fault 2: a named plan is refused a stamp) */
  if (NAME) { await page.fill('.nmi', NAME); await page.keyboard.press('Enter'); } else await click('#home button.lnk:has-text("Skip")');
  await click('button.hcard[data-way=design]');
  await pickField(page, 'plants'); await click('#qf-pack .btn.primary');
  await click('#main [data-act=next]');   // Start
  const ids = [];
  for (let i = 0; i < 150 && ids[ids.length - 1] !== 'r_check'; i++) ids.push(await answer(DESIGN, ids[ids.length - 1]));
  ok(ids[0] === 'g_data' && ids.includes('q_summary') && ids.includes('r_check'), 'the questions did not run from the first to the last: ' + ids.slice(-3).join(' '));
  note(ids.length + ' question screens answered');
  await page.waitForTimeout(400);
  const shown = await page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && (e.offsetWidth || e.offsetHeight) && /This trial seals nothing/.test(e.textContent)).length);
  if (shown) await fault('after the last question the screen says "This trial seals nothing", yet the Plan page seals');
  await page.locator('#plan .sec[data-row="analysis"] .ln').waitFor();
  like(await text('#plan .sec[data-row="analysis"]'), /Welch's t-test, two-sided/, 'the plan names the test');
  /* the sample size row, then Review and seal */
  await click('#plan .sec[data-row="size"] .pen'); await page.locator('#plan .fin[data-key="sd"]').fill('1.5'); await click('#plan .nextrow .btn');
  await page.locator('#plan .szsvg svg').waitFor({ timeout: 30000 });
  await click('#plan .szp .btn');
  like(await text('#plan .sec[data-row="size"]'), /\d+ plants per group \(\d+% power to detect [\d.]+ cm\)/, 'the sample size row');
  await clean(await text('#plan'), 'the Plan page');
  await page.waitForTimeout(500);
  const g = (await text('#plan .sec[data-row="groups"]')).match(/You will have (\d+) plants with Fertiliser and (\d+) without/), z = (await text('#plan .sec[data-row="size"]')).match(/(\d+) plants per group/);
  if (g && z && g[1] !== z[1]) await fault('the Plan page contradicts itself: "' + g[0] + '" under Your groups, "' + z[0] + '" under Sample size (the size was taken with the button "Use ' + z[1] + ' plants per group")');
  await click('#plan .acts .btn:has-text("Review and seal")');
  like(await text('.sealdlg'), /Seal this plan\?.*Test Welch's t-test.*Seal and lock/, 'the review list');
  await click('.sealdlg .btn:has-text("Seal and lock")');
  await page.locator('#plan .sl').waitFor();
  const sl = await text('#plan .sl');
  like(sl, /^Pre-sealed experiment design .+ Fingerprint [0-9A-F ]+/, 'the sealed line');
  if (NAME) ok(sl.includes('Name ' + NAME), 'the name is on the sealed plan');
  note('sealed: ' + sl.slice(0, 90));
}

/* The desktop shell's stand-in, inside the page (as tests/stamp-trial-page.test.mjs): it answers the shell's commands, hands
   every file written to Node, and passes each time request to Node, which sends it to the real service named in it. */
const BRIDGE = () => {
  if (window.TALLY_TRIAL !== true) window.TALLY_TRIAL = true;
  window.__calls = [];
  const b64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
  window.__TAURI_INTERNALS__ = { transformCallback: () => 1, invoke: async (cmd, args, opts) => {
    window.__calls.push(cmd);
    if (cmd === 'ready') return { paths: [] };
    if (cmd === 'save_dialog') return '/home/me/Documents/' + args.name;
    if (cmd === 'write_file') { await window.walkWrite(decodeURIComponent(opts.headers['x-path']), b64(new Uint8Array(args))); return null; }
    if (cmd === 'tsa_request') { const r = await window.walkTsa(args); if (r.error) throw r.error; return r; }
    if (cmd === 'ask') return true;
    return null;
  } };
};
const written = new Map(), sent = [];
const OFFLINE = process.env.WALK_OFFLINE === '1';
/* one real time request, from Node: through curl where this computer reaches the internet by a proxy, else fetch */
const SERVICES = ['https://timestamp.sectigo.com/qualified', 'http://timestamp.digicert.com', 'https://freetsa.org/tsr'];
async function timeService(args) {
  sent.push(args);
  /* nothing is sent unless it is the 101-byte fingerprint query, to one of Tally's three named services, exactly */
  const url = SERVICES.find(u => u === args.url), der = Buffer.from(String(args.derRequest || ''), 'base64'), started = Date.now();
  if (OFFLINE || !url || der.length !== 101) return { error: 'seal-net-connect' };
  try {
    let body;
    if (process.env.HTTPS_PROXY || process.env.https_proxy) body = execFileSync('curl', ['-s', '-f', '-m', '20', '--proto', '=http,https', '--max-redirs', '0', '-H', 'Content-Type: application/timestamp-query', '--data-binary', '@-', '--', url], { input: der });
    else { const r = await fetch(url, { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/timestamp-query' }, body: der, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('status ' + r.status); body = Buffer.from(await r.arrayBuffer()); }
    return { url, finalUrl: url, status: 200, size: body.length, ms: Date.now() - started, started, body: b64(body) };
  } catch (e) { S.netError = (S.netError || []).concat(new URL(url).host + ': ' + (e.status ? 'curl exit ' + e.status : String(e.name || 'error'))); return { error: 'seal-net-connect' }; }
}
const tsaCalls = () => page.evaluate(() => window.__calls.filter(c => c === 'tsa_request').length);

/* a file the page saves: through the desktop stand-in (save dialog, then write) or as a browser download; kept in OUT */
async function savedBy(action, nameRe) {
  const before = new Set(written.keys());
  const dl = page.waitForEvent('download', { timeout: 30000 }).then(async d => ({ name: d.suggestedFilename(), bytes: fs.readFileSync(await d.path()) })).catch(() => null);
  await action();
  let got = null;
  for (let i = 0; i < 150 && !got; i++) {
    const k = [...written.keys()].find(k => !before.has(k) && nameRe.test(path.basename(k)));
    got = k ? { name: path.basename(k), bytes: written.get(k) } : await Promise.race([dl, new Promise(r => setTimeout(() => r(null), 200))]);
    if (got && !nameRe.test(got.name)) throw new Error('a file was saved, but named ' + got.name);
  }
  ok(got, 'no file matching ' + nameRe + ' was saved');
  fs.writeFileSync(path.join(OUT, got.name), got.bytes);
  return got;
}

async function stamp(note) {
  ok(await page.locator('#plan .sl').count(), 'no sealed plan to stamp');
  await click('#plan button:has-text("Stamp with a trusted time")');
  await page.locator('.ttdlg, #plan .stl small').first().waitFor();
  ok(await page.locator('.ttdlg').count(), 'Tally refused to stamp, nothing asked or sent: "' + await text('#plan .stl') + '"');
  const consent = await text('.ttdlg');
  like(consent, /Tally sends only the fingerprint of the sealed plan, a short code worked out from it, to Sectigo, a certified time service/, 'what would be sent, before anything is');
  like(consent, /If Sectigo cannot be reached, Tally asks DigiCert, then FreeTSA\./, 'the other services are named');
  ok(await tsaCalls() === 0 && sent.length === 0, 'something was sent before the yes');
  await click('.ttdlg .btn.primary:has-text("Send the fingerprint")');
  await page.locator('#plan .sl .tt small, #plan .stl small').first().waitFor({ timeout: 90000 });
  /* the request itself: only the fingerprint, in the standard form (a 101-byte RFC 3161 query with a nonce) */
  ok(sent.length >= 1, 'no time request was made');
  ok(Object.keys(sent[0]).sort().join() === 'consent,derRequest,url' && sent[0].url === SERVICES[0], 'the request: ' + JSON.stringify(Object.keys(sent[0])) + ' to ' + sent[0].url);
  const q = readRequest(new Uint8Array(Buffer.from(sent[0].derRequest, 'base64')));
  ok(Buffer.from(sent[0].derRequest, 'base64').length === 101 && q.parts === 4 && q.nonce.length === 8, 'the request is not the 101-byte query');
  S.stamped = await page.locator('#plan .sl .tt small').count() > 0;
  if (!S.stamped) {
    const words = await text('#plan .stl');
    ok(words === 'Not time-stamped yet Tally could not reach a time service. Try again when you are online. Stamp with a trusted time', 'the message when no service answers: "' + words + '"');
    ok(sent.map(x => x.url).join() === SERVICES.join(), 'every service was tried in turn: ' + sent.map(x => x.url).join());
    note('request formed (101 bytes, fingerprint only), all three services tried, plain message shown: "' + words + '"');
    throw new Blocked(OFFLINE ? 'no stamp made: WALK_OFFLINE=1' : 'no stamp made: no time service answered (' + (S.netError || []).join('; ') + ')');
  }
  const stored = await page.evaluate(() => { const s = window.TallyProjects.project().plan.sealed; return { sha512: s.stamp.file.fingerprint.sha512 }; });
  ok(b64(q.hash) === Buffer.from(stored.sha512, 'hex').toString('base64'), 'the request does not carry the sealed plan\'s fingerprint');
  const sl = await text('#plan .sl');
  like(sl, /Trusted time \w{3}, \d{1,2} \w{3} \d{4}, \d\d:\d\d, from (Sectigo|DigiCert|FreeTSA)/, 'the trusted time on the Plan page');
  like(await text('#plan .stl'), /Check this stamp Print certificate/, 'the actions after a stamp');
  note('real stamp from ' + new URL(sent[sent.length - 1].url).host + ': ' + sl.match(/Trusted time [^,]+, [^,]+, [\d:]+, from \w+/)[0]);
}

async function saveAndCheck(note) {
  ok(await page.locator('#plan .sl').count(), 'no sealed plan to save');
  await click('#plan .sl button:has-text("Save the sealed plan")');
  for (let i = 0; i < 75 && ![...written.keys()].some(k => k.endsWith('sealed plan.json')); i++) await page.waitForTimeout(200);
  const where = [...written.keys()].find(k => k.endsWith('sealed plan.json'));
  ok(where, 'no file ending "sealed plan.json" was saved: ' + [...written.keys()].join(', '));
  const saved = written.get(where), json = JSON.parse(saved.toString('utf8'));
  fs.writeFileSync(path.join(OUT, path.basename(where)), saved);
  /* with a stamp the file is the record, its fingerprint and the stamp (format tally-seal); without one it is the sealed record alone */
  const sealed = json.format === 'tally-seal';
  ok(sealed ? !!json.record : json.kind === 'tally-plan', 'the saved file is not a sealed plan: ' + Object.keys(json).join(' '));
  const fp = await page.evaluate(async r => [r ? (await window.TallySeal.fingerprint(r)).sha256 : null, window.TallyProjects.project().plan.sealed.sha256], sealed ? null : json);
  ok((sealed ? json.record.derived.sha256 : fp[0]) === fp[1], 'the saved file does not carry the fingerprint shown on the Plan page');
  like(JSON.stringify(json), /Welch/, 'the saved plan carries the analysis');
  note('saved ' + path.basename(where) + ' (' + saved.length + ' bytes)' + (json.stamp ? ', with its stamp' : ', no stamp in it'));
  /* Tally closed and opened again: the experiment is still there, sealed (and stamped) */
  await page.reload();
  await click('[data-project]:has-text("New experiment")'); await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")');
  await page.locator('#plan .sl').waitFor({ timeout: 30000 });
  like(await text('#plan .sl'), /^Pre-sealed experiment design/, 'the plan is still sealed after Tally is opened again');
  if (!S.stamped) { ok(!json.stamp, 'a stamp is in the file though none was given'); throw new Blocked('the saved file reopens as a sealed plan; its stamp could not be checked because step 2 made none'); }
  ok(json.stamp && json.stamp.token, 'the saved file does not carry the stamp');
  await page.locator('#plan .sl .tt small').waitFor({ timeout: 60000 });
  const check = async (name, buffer) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#plan button:has-text("Check this stamp")').click()]);
    await chooser.setFiles([{ name, mimeType: 'application/octet-stream', buffer }]);
    await page.locator('.ttdlg .tt-answer').waitFor({ timeout: 60000 });
    const answer = await text('.ttdlg .tt-answer'); await click('.ttdlg .btn'); return answer;
  };
  const good = await check(path.basename(where), saved);
  like(good, /^The time is genuine and the sealed plan is unchanged: it existed on .+, as (Sectigo|DigiCert|FreeTSA) confirms\.$/, 'the saved file checked');
  json.record.derived.plan = json.record.derived.plan.replace('Welch', 'Student');
  const bad = await check('changed.json', Buffer.from(JSON.stringify(json)));
  ok(bad === 'This sealed plan was changed after its time was given, or the time does not belong to it. Do not rely on it.', 'a changed copy must fail the check: "' + bad + '"');
  note('check of the saved file: "' + good + '"; a changed copy is refused');
}

/* six plants a side, as copied from a spreadsheet: one column for each group */
const HEIGHTS = { Control: [10.1, 11.2, 9.8, 10.9, 10.4, 11.0], Fertiliser: [12.5, 13.1, 12.2, 13.8, 12.9, 13.3] };
const WIDE = ['Control\tFertiliser', ...HEIGHTS.Control.map((v, i) => v + '\t' + HEIGHTS.Fertiliser[i])].join('\n');
/* the same plants, one row each: Plant, Group, Height (cm) */
const LONG = ['Plant\tGroup\tHeight (cm)', ...Object.entries(HEIGHTS).flatMap(([g, vs], k) => vs.map((v, i) => 'P' + (k * 6 + i + 1) + '\t' + g + '\t' + v))].join('\n');

async function paste(note, tsv = LONG) {
  await page.goto(PAGE);
  if (await page.locator('#home button.lnk:has-text("Skip")').count()) await click('#home button.lnk:has-text("Skip")');
  await click('button.hcard[data-way=stats]');
  /* the field question of Tally Stats is asked the first time only: Plants is picked */
  if (await page.locator('button.fbtn[data-act=choose]').count()) {
    like(await text('body'), /Which field of research do you work in\?/, 'the first question of Tally Stats');
    await page.locator('input.fq:visible').fill('Plants'); await click('dialog.fwin .fn[data-id="plants"] .frow'); await click('button.fbtn[data-act=choose]');
    S.fieldPicked = true;
  }
  await page.locator('#data .gc[data-r="0"][data-c="0"]').waitFor();
  await page.evaluate(t => navigator.clipboard.writeText(t), tsv);
  await click('#data .gc[data-r="0"][data-c="0"]'); await page.keyboard.press('Control+V');
  await page.locator('#rpanel [data-act="confirm"]').waitFor();
  const rows = tsv.split('\n').map(r => r.split('\t'));
  const t = await page.evaluate(n => { const t = window.TallyApp.table(); return t.cols.slice(0, n).map(c => [c.name, ...c.cells.filter(x => x !== '')]); }, rows[0].length);
  ok(JSON.stringify(t) === JSON.stringify(rows[0].map((_, j) => rows.map(r => r[j]))), 'the sheet does not hold what was pasted: ' + JSON.stringify(t).slice(0, 300));
  like(await text('#rpanel'), new RegExp('Which row holds the column names\\? ' + rows[0].join(' \\| ').replace(/[()]/g, '\\$&')), 'Tally asks which row holds the names');
  note(rows[0].length + ' columns, ' + (rows.length - 1) + ' rows pasted with Ctrl+V into A1');
}

/* the label questions about the pasted sheet: data in hand, height, fertiliser or not, measured once at the end */
const LABEL = { g_data: { tap: '#main [data-opt=seen]' }, o_measures: { tap: '#main [data-opt=ht]' }, o_differs: { tap: '#main [data-opt=yes]' },
  o_given: { fill: { '#t-in': 'Fertiliser' } }, o_when: { tap: '#main [data-opt=end]' } };
/* a card's answer: one of its own, or a click on a column's title in the sheet; every other card gets its first answer */
const COL = j => ({ sheet: '#data .gh[data-c="' + j + '"]' });
const CARDS_LONG = { C1: COL(2), C4: COL(0), C20: 'no', C11: 'no', C14: 'no' };
const CARDS_WIDE = { C1: 'all', C2: 'given', C20: 'no', C11: 'no', C14: 'no' };

async function label(note, CARDS = CARDS_LONG) {
  await click('#rpanel [data-act="confirm"]');
  await page.waitForTimeout(300);
  if (await page.locator('#rpanel #qf-pack:visible').count()) {
    if (S.fieldPicked && CARDS === CARDS_LONG) await fault('the field is asked twice: Plants was chosen at "Which field of research do you work in?", and Label the data asks "What do you work with?" again');
    await pickField(page, 'plants', '#rpanel #qf-pack'); await click('#rpanel #qf-pack .btn.primary');
  }
  const seen = []; let idle = 0;
  for (let i = 0; i < 120; i++) {
    await page.waitForTimeout(150);
    const st = await page.evaluate(() => { const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), c = [...document.querySelectorAll('#rpanel .rp-cq')].find(vis), m = document.querySelector('#rpanel #main');
      return { card: c ? c.dataset.card || '?' : null, opts: c ? [...c.querySelectorAll('[data-opt]')].map(e => e.dataset.opt) : [], acts: c ? [...c.querySelectorAll('[data-act]:not([disabled])')].map(e => e.dataset.act) : [], flow: !c && vis(m) }; });
    if (TRACE) console.log('   ' + JSON.stringify(st) + ' ' + (await text('#rpanel .rp-body')).slice(0, 200));
    if (st.card) {
      const words = await text('#rpanel .rp-cq');
      ok(seen[seen.length - 1] !== st.card + ' ' + words, 'the label questions stopped at ' + st.card + ': "' + words.slice(0, 200) + '"');
      seen.push(st.card + ' ' + words); await clean(words, 'label question ' + st.card);
      const want = CARDS[st.card] || st.opts[0];
      if (want) await click(want.sheet || '#rpanel .rp-cq [data-opt="' + want + '"]');
      const on = page.locator('#rpanel .rp-cq[data-card="' + st.card + '"] [data-act=Done]:visible, #rpanel .rp-cq[data-card="' + st.card + '"] [data-act=Next]:visible');
      if (await on.count()) await on.first().click();
    } else if (st.flow) seen.push(await answer(LABEL, null));
    else if (++idle > 6) break;   // nothing to answer for a second: the questions are over
    if (st.card || st.flow) idle = 0;
  }
  const L = await page.evaluate(() => { const l = window.TallyApp.table().meta.labels; return l ? { layout: l.sheet.layout, roles: l.cols.map(c => c.role).filter(r => r !== 'none').join(' ') } : null; });
  S.labels = L;
  if (CARDS === CARDS_LONG) {
    ok(L && L.layout === 'long' && L.roles === 'id given measure', 'the sheet is not labelled as plant, group, measurement: ' + JSON.stringify(L));
    like(seen[seen.length - 1], /12 plants, .*6 got .*Control and 6 got .*Fertiliser\. Is this correct\?/, 'Tally reads back 12 plants, 6 a side');
    S.housed = /each in its own pot, none sharing a tray or water/.test(seen[seen.length - 1]);   // read back by Tally and answered Yes
  }
  note(seen.length + ' label questions: ' + seen.map(x => x.split(' ')[0]).join(' '));
}

async function chooseTest(note) {
  await click('#rail .nv:has-text("Datasheet")'); await click('#rpanel .rp-swb[data-mode="test"]');
  await page.locator('#result .tests').waitFor();
  ok(!/Analyse my data/.test(await text('body')), 'the old name "Analyse my data" is on the page');
  /* no stamped design here: the reminder may show once; it must never block */
  if (await page.locator('#result button:has-text("Carry on without it")').count()) await click('#result button:has-text("Carry on without it")');
  like(await text('#result'), /Your data .*Group, Height \(cm\) Control, Fertiliser 6 and 6 Numbers None/, 'what Tally says you have');
  const first = page.locator('#result .tests > .trow').first();
  ok(await first.locator('.tn').textContent() === "Welch's t-test" && await first.locator('em').textContent() === "Tally's choice", 'Tally\'s choice is not Welch\'s t-test: ' + flat(await first.innerText()));
  await clean(await text('#result'), 'the list of tests');
  /* the full list: every test with its reason, each row laid out like the first (known fault: the rows are squashed) */
  await click('#result .tgl'); await page.locator('#result .trow.na').first().waitFor();
  const rows = await page.evaluate(() => [...document.querySelectorAll('#result .trow')].map(r => ({ name: r.querySelector('.tn').textContent, na: r.classList.contains('na'), why: (r.querySelector('.tl') || {}).textContent || '', w: Math.min(...[...r.querySelectorAll('.tg')].map(e => e.getBoundingClientRect().width)), h: r.getBoundingClientRect().height })));
  ok(rows.length === 33, 'the full list has ' + rows.length + ' tests, not 33');
  ok(rows.filter(r => r.na).every(r => r.why.trim()), 'a test that does not apply gives no reason');
  ok(rows.every(r => Number.isFinite(r.w)), 'a row of the list has no "Good for" column to measure');
  const thin = rows.filter(r => r.na && r.w < rows[0].w / 2);
  if (thin.length) { await page.locator('#result .trow.na').first().scrollIntoViewIfNeeded(); await fault('"Tests that do not apply": ' + thin.length + ' of ' + (rows.length - 1) + ' rows are squashed (the "Good for" column is ' + Math.round(thin[0].w) + ' px wide against ' + Math.round(rows[0].w) + ' px in the row above; a row is ' + Math.round(thin[0].h) + ' px tall)'); }
  /* a test that does not apply: the choice and its reason, nothing to run; then back */
  await page.locator('#result .trow', { hasText: "Welch's ANOVA" }).first().click();
  ok(await text('#result .chosen h2') === "You chose: Welch's ANOVA", 'the chosen test is named');
  ok(await text('#result [data-cannot]') === 'Needs 3 or more groups, you have 2.', 'the reason it cannot run: "' + await text('#result [data-cannot]') + '"');
  ok(await page.locator('#result .btn.primary').count() === 0, 'a test that does not apply offers Run test');
  await click('#result button:has-text("Choose another test")'); await page.locator('#result .tests').waitFor();
  /* another test that can run, run, and back again to Tally's choice */
  const other = rows.find(r => !r.na && r.name !== "Welch's t-test");
  if (other) {
    await page.locator('#result .trow', { hasText: other.name }).first().click();
    await click('#result .btn.primary:has-text("Run test")'); await page.locator('#result .rcols').waitFor({ timeout: 30000 });
    await clean(await text('#result'), 'the result of ' + other.name);
    await click('#result .lnk:has-text("Run again")'); await page.locator('#result .tests').waitFor();
    note('switched to ' + other.name + ', ran it, and came back');
  } else await fault('no other test can be switched to: all ' + rows.filter(r => r.na).length + ' other tests are under "Tests that do not apply" (Student\'s t-test and Mann-Whitney test: "' + (rows.find(r => r.name === 'Mann-Whitney test') || { why: '' }).why + '")');
  await page.locator('#result .tests > .trow').first().click();
  like(await text('#result .chosen'), /^You chose: Welch's t-test .*Run test Choose another test$/, 'Tally\'s choice picked');
  await click('#result .btn.primary:has-text("Run test")'); await page.locator('#result .rcols').waitFor({ timeout: 30000 });
  note('Tally\'s choice: Welch\'s t-test, run');
}

/* the reference answer, worked here from the pasted numbers with no Tally code: Welch's t, its degrees of freedom
   (Welch-Satterthwaite), the two-sided P (Student's t density integrated by Simpson's rule) */
function welchByHand(a, b) {
  const m = x => x.reduce((s, v) => s + v, 0) / x.length, v = x => x.reduce((s, y) => s + (y - m(x)) ** 2, 0) / (x.length - 1);
  const sa = v(a) / a.length, sb = v(b) / b.length, t = (m(b) - m(a)) / Math.sqrt(sa + sb), df = (sa + sb) ** 2 / (sa ** 2 / (a.length - 1) + sb ** 2 / (b.length - 1));
  const lg = z => { let s = 0; while (z < 30) { s -= Math.log(z); z++; } return s + (z - 0.5) * Math.log(z) - z + 0.5 * Math.log(2 * Math.PI) + 1 / (12 * z) - 1 / (360 * z ** 3); };
  const dens = x => Math.exp(lg((df + 1) / 2) - lg(df / 2)) / Math.sqrt(df * Math.PI) * (1 + x * x / df) ** (-(df + 1) / 2);
  const tail = x => { const N = 40000, hi = x + 400, h = (hi - x) / N; let sum = dens(x) + dens(hi); for (let i = 1; i < N; i++) sum += dens(x + i * h) * (i % 2 ? 4 : 2); return sum * h / 3; };
  let lo = 0, hi = 50; for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (tail(mid) > 0.025) lo = mid; else hi = mid; }   // the 97.5% point, by bisection
  const half = lo * Math.sqrt(sa + sb), diff = m(b) - m(a);
  return { ma: m(a), mb: m(b), sda: Math.sqrt(v(a)), sdb: Math.sqrt(v(b)), diff, t, df, p: 2 * tail(Math.abs(t)), ci: [diff - half, diff + half] };
}

async function result(note) {
  await page.locator('#result .rcols').waitFor();
  const R = welchByHand(HEIGHTS.Control, HEIGHTS.Fertiliser), words = await text('#result');
  if (TRACE) console.log('BY HAND ' + JSON.stringify(R) + '\nRESULT: ' + words);
  await clean(words, 'the Result page');
  like(words, /Height was higher on Fertiliser than on Control\. Mean height was 10\.6 cm on Control and 13\.0 cm on Fertiliser\. Fertiliser minus Control: 2\.4 cm \(95% CI [\d.]+ to [\d.]+\); P = [\d.]+\./, 'the answer in a sentence');
  const p = +words.match(/P = (\d*\.?\d+)/)[1], ci = words.match(/95% CI ([\d.]+) to ([\d.]+)\)/).slice(1).map(x => +x.replace(/\.$/, ''));
  ok(Math.abs(p - R.p) <= 0.5e-6 + 1e-9, 'P on the page is ' + p + ', by hand ' + R.p.toPrecision(4));
  ok(Math.abs(ci[0] - R.ci[0]) <= 0.05 + 1e-9 && Math.abs(ci[1] - R.ci[1]) <= 0.05 + 1e-9, 'the 95% CI on the page is ' + ci.join(' to ') + ', by hand ' + R.ci.map(x => x.toFixed(3)).join(' to '));
  like(words, /Control 6 10\.6 0\.6 Fertiliser 6 13\.0 0\.6/, 'the table: n, mean and SD of each group');
  ok(await page.locator('#result svg').count() > 0, 'no figure on the Result page');
  like(words, /n = 6 [a-z]+ per group/, 'the figure legend gives n');
  if (/\bsubjects?\b/.test(words)) await fault('the Result page says "subjects" ("' + words.match(/[^.]*\bsubjects?\b[^.]*\./)[0].trim() + '") although the field is Plants and the label questions said plants');
  /* All the details */
  await click('#result button:has-text("All the details"), #result a:has-text("All the details"), #result summary:has-text("All the details")');
  await page.waitForTimeout(500);
  const all = await text('#result');
  if (TRACE) console.log('DETAILS: ' + all.slice(words.length - 40));
  await clean(all, 'All the details');
  like(all, /Entered 12 \w+ Left out None Died None Analysed 12 values/, 'All the details: what was analysed');
  ok(all.includes('Statistic t(' + R.df.toFixed(2) + ') = ' + R.t.toFixed(2) + ' P value ' + p), 'All the details: the statistic is not t(' + R.df.toFixed(2) + ') = ' + R.t.toFixed(2));
  /* the two groups do not overlap, so the exact Mann-Whitney P is 2 / C(12, 6) = 2 / 924 = 0.0022 */
  like(all, /Mann-Whitney test 0\.0022/, 'the extra check, Mann-Whitney, against 2/924');
  note('page: difference 2.4 cm, 95% CI ' + ci.join(' to ') + ', P = ' + p + '; by hand: t = ' + R.t.toFixed(3) + ', df = ' + R.df.toFixed(2) + ', CI ' + R.ci.map(x => x.toFixed(2)).join(' to ') + ', P = ' + R.p.toPrecision(3));
}

async function figure(note) {
  await click('#result .rfig .figedit');
  await page.locator('#figures').waitFor({ state: 'visible', timeout: 10000 });
  await page.locator('#figures svg').first().waitFor({ timeout: 20000 });
  /* the figure is the largest drawing on the page (the others are icons) */
  const BIG = () => [...document.querySelectorAll('#figures svg')].sort((a, b) => b.getBoundingClientRect().width * b.getBoundingClientRect().height - a.getBoundingClientRect().width * a.getBoundingClientRect().height)[0];
  await page.evaluate('window.__fig = ' + BIG.toString());
  const svg = () => page.evaluate(() => window.__fig().innerHTML);
  const caption = async () => (await text('#figures')).match(/Figure 1\..*?Welch's t-test\./)?.[0] || '';
  const svg0 = await svg(), cap0 = await caption();
  like(await text('#figures'), /P = 0\.000024 Figure 1\. .*n = 6 (plants )?per group.*Welch's t-test/, 'the figure and its legend in the editor');
  await clean(await text('#figures'), 'the figure editor');
  /* Graph: another kind; Axes, Y axis: a new title and a wider range */
  await page.selectOption('#figures select[aria-label="Graph"]', { label: 'Box and dots' });
  await page.waitForFunction(old => window.__fig().innerHTML !== old, svg0, { timeout: 10000 }).catch(() => { throw new Error('the figure did not change when the graph was set to Box and dots'); });
  for (let i = 0; i < 15 && (await caption()) === cap0; i++) await page.waitForTimeout(200);   // up to 3 s for the legend to follow the graph
  if (/Bracket: mean and 95% CI/.test(await caption())) await fault('the legend under a Box and dots graph still describes the Dots graph: "' + await caption() + '"');
  await click('#figures button:has-text("Axes")');
  if (!(await page.locator('#figures input[aria-label="y title"]').count())) await click('#figures button:has-text("Y axis")');
  const state = () => page.evaluate(() => ({ tab: [...document.querySelectorAll('#figures button.on')].map(b => b.textContent).join(','), undo: !([...document.querySelectorAll('#figures button')].find(b => b.textContent.trim() === 'Undo') || {}).disabled }));
  const ticks = () => page.evaluate(() => [...window.__fig().querySelectorAll('text')].map(t => t.textContent.trim()).filter(x => /^\d+$/.test(x)).map(Number));
  const before = await state(), ticks0 = await ticks();
  ok(/Axes/.test(before.tab) && before.undo && Math.min(...ticks0) === 8, 'before the title is typed: the Axes tab is open, Undo is on, the axis starts at 8: ' + JSON.stringify(before) + ' ' + ticks0);
  await page.fill('#figures input[aria-label="y title"]', 'Plant height (cm)'); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  const after = await state();
  if (!/Axes/.test(after.tab) || !after.undo) {
    await fault('after a new y axis title is typed (Axes, Y axis), the editor ' + (/Axes/.test(after.tab) ? '' : 'jumps back to the Graph tab') + (!/Axes/.test(after.tab) && !after.undo ? ' and ' : '') + (after.undo ? '' : 'greys out Undo, so the change cannot be undone'));
    await click('#figures button:has-text("Axes")');
    if (!(await page.locator('#figures input[aria-label="Axis start"]').count())) await click('#figures button:has-text("Y axis")');
  }
  await page.fill('#figures input[aria-label="Axis start"]', '6'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => { const s = window.__fig(); return />Plant height \(cm\)</.test(s.innerHTML) && Math.min(...[...s.querySelectorAll('text')].map(t => t.textContent.trim()).filter(x => /^\d+$/.test(x)).map(Number)) === 6; }, null, { timeout: 10000 }).catch(() => { throw new Error('the y axis title or its new start (6) is not in the figure'); });
  /* Download, SVG: a real picture file with the new title */
  await click('#figures button.dl');
  const file = await savedBy(() => click('#figures button:has-text("SVG")'), /\.svg$/);
  like(file.bytes.toString('utf8'), /<svg[\s\S]*Plant height \(cm\)[\s\S]*<\/svg>/, 'the downloaded SVG holds the figure');
  /* the same figure is under Figures on the left */
  await click('#rail .nv:has-text("Result")'); await click('#rail .nv:has-text("Figures")');
  await page.locator('#figures svg').first().waitFor({ timeout: 20000 }); await page.waitForTimeout(300);
  await page.evaluate('window.__fig = ' + BIG.toString());
  like(await svg(), />Plant height \(cm\)</, 'the edited figure is kept under Figures');
  note('graph changed to Box and dots, y axis retitled and started at 6, ' + file.name + ' saved (' + file.bytes.length + ' bytes)');
}

async function report(note) {
  await click('#rail .nv:has-text("Report")');
  await page.waitForFunction(() => /Methods/.test(document.querySelector('#report').innerText), null, { timeout: 30000 });
  await page.waitForTimeout(400);
  const rep = await text('#report');
  await clean(rep, 'the report');
  like(rep, /Copy Export Report Supplementary information/, 'Copy, Export and the two parts');
  like(rep, /Methods 12 \w+, P1 to P12, 6 in each of 2 groups: Control and Fertiliser\..*All 12 values were used\./, 'Methods: 12 plants, 6 a side, all used');
  like(rep, /Results .*Control 6 10\.6 \(10\.0 to 11\.1\) Fertiliser 6 13\.0 \(12\.4 to 13\.6\) Welch's t-test.* 0\.000024/, 'Results: the table and the P value of the Result page');
  like(rep, /Plant height \(cm\).*Figure 1\./, 'the figure as edited is in the report');
  if (/Bracket: mean and 95% CI/.test(rep)) note('the Dots legend ("Bracket: mean and 95% CI") is under the box plot in the report too');
  if (/How the \w+ were housed: not known/.test(rep) && S.housed) await fault('the report says "' + rep.match(/How the \w+ were housed: not known\./)[0] + '" although Tally read back "12 plants, each in its own pot, none sharing a tray or water" and was answered Yes' + (/\b12 units\b/.test(rep) ? '; it says "12 units", not plants' : ''));
  await click('#report button:has-text("Supplementary information")'); await page.waitForTimeout(500);
  const si = await text('#report');
  if (TRACE) console.log('SI: ' + si.slice(0, 3500));
  await clean(si, 'the supplementary information');
  like(si, /Welch's t-test/, 'the supplementary information names the test');
  /* Hedges' g by hand: the difference over the pooled SD, times 1 - 3 / (4 df - 1), df = 10 */
  const R = welchByHand(HEIGHTS.Control, HEIGHTS.Fertiliser), g = R.diff / Math.sqrt((R.sda ** 2 + R.sdb ** 2) / 2) * (1 - 3 / 39);
  ok(si.includes("Hedges' g Plant height: " + g.toFixed(2)), "Hedges' g in the supplementary information is not " + g.toFixed(2) + ' (by hand)');
  await click('#report button:has-text("Report") >> nth=0');
  note('report: Plan, Methods, figure, Results; supplementary information ' + si.length + ' characters');
}

/* the parts of a .docx (a ZIP file), read here with Node's own zlib: its central directory, then each part unpacked */
function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])); ok(end >= 0, 'not a ZIP file: no end record');
  const parts = {}; let at = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0; n--) {
    ok(buf.readUInt32LE(at) === 0x02014b50, 'the ZIP directory is broken');
    const method = buf.readUInt16LE(at + 10), size = buf.readUInt32LE(at + 20), nameLen = buf.readUInt16LE(at + 28), local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen), start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28), raw = buf.subarray(start, start + size);
    parts[name] = method === 0 ? Buffer.from(raw) : zlib.inflateRawSync(raw);
    at += 46 + nameLen + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return parts;
}

async function word(note) {
  await click('#report .rp-acts .btn.primary');
  if (TRACE) console.log('EXPORT: ' + await text('#report .rp-pbar'));
  const file = await savedBy(() => click('#report .rp-pbar .btn:has-text("Word (.docx)")'), /\.docx$/);
  const parts = unzip(file.bytes), names = Object.keys(parts);
  for (const need of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml']) ok(names.includes(need), 'the Word file has no ' + need + ': ' + names.join(', '));
  const doc = parts['word/document.xml'].toString('utf8'), plain = doc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  ok(/^<\?xml[^>]*\?>\s*<w:document /.test(doc) && /<\/w:document>\s*$/.test(doc), 'word/document.xml is not a Word document');
  like(plain, /Methods/, 'the Word file holds the Methods'); like(plain, /Welch/, 'the Word file names the test'); like(plain, /0\.000024/, 'the Word file holds the P value');
  await clean(plain, 'the Word file');
  if (/Bracket: mean and 95% CI/.test(plain)) note('the Dots legend ("Bracket: mean and 95% CI") is under the box plot in the Word file too');
  ok(names.some(n => /^word\/media\//.test(n)) || /<w:drawing|<w:pict/.test(doc), 'the Word file holds no figure');
  if (TRACE) console.log('DOCX: ' + names.join(', ') + '\n' + plain.slice(0, 1500) + '\nPROOF: ' + await text('#report .rp-proof'));
  note(file.name + ': ' + file.bytes.length + ' bytes, a valid ZIP of ' + names.length + ' parts, word/document.xml ' + doc.length + ' characters');
}

async function sendBack(note) {
  /* Suggestion, under Attention: one about the screen on view, one about a question that was asked */
  await click('.railfoot .sugg');
  await page.locator('#band.sg-on').waitFor();
  const topics = await page.$$eval('.sg-topic option', o => o.map(x => [x.value, x.textContent]));
  const refs = topics.map(t => t[0]);
  ok(await page.inputValue('.sg-topic') === 'screen:report', 'the suggestion is not about the screen on view: ' + await page.inputValue('.sg-topic'));
  ok(['screen:data', 'screen:result', 'screen:figures', 'screen:report'].every(r => refs.includes(r)) && !refs.includes('screen:plan'), 'the screens offered are not the ones seen: ' + refs.filter(r => r.startsWith('screen:')).join(' '));
  ok(refs.includes('q:o_measures'), 'the questions asked are not offered');
  const tense = topics.find(t => t[0] === 'q:o_measures')[1];
  if (/will you measure/.test(tense)) await fault('the suggestion list words a question as for a plan ("' + tense + '"); it was asked as "From each plant, what did you measure?"');
  await page.fill('#sg-text', 'The Result page could say plants, not subjects.'); await click('.sg-add');
  await page.selectOption('.sg-topic', 'q:o_measures');
  await page.fill('#sg-text', 'Let me type two measurements at once.'); await click('.sg-add');
  ok(await page.locator('.sg-list li').count() === 2, 'the two suggestions are not listed under Written so far');
  await page.keyboard.press('Escape');
  /* the project page: the Suggestions section, the email, the file */
  await click('#rail .back, button.back');
  await click('[data-project]:has-text("Quick analysis")');
  const box = page.locator('.sendback'); await box.waitFor({ timeout: 10000 });
  const words = flat(await box.innerText());
  if (TRACE) { console.log('SENDBACK: ' + words); await page.screenshot({ path: path.join(OUT, 'trace-sendback.png') }); }
  like(words, /tallytrial@oscail\.app/, 'the address to send to');
  const href = await box.locator('a.btn').getAttribute('href');
  ok(href.startsWith('mailto:tallytrial@oscail.app'), 'Email Tally does not open a message to tallytrial@oscail.app: ' + href);
  const file = await savedBy(() => box.locator('button.btn').click(), /^tally-suggestions-\d{4}-\d\d-\d\d-\d{4}\.txt$/);
  const txt = file.bytes.toString('utf8');
  if (TRACE) console.log('FILE:\n' + txt);
  like(txt, /^Tally trial suggestions\. No data\./, 'the file says what it is');
  like(txt, /Tests run: Student's t-test, two-sided; Welch's t-test, two-sided/, 'the file names every test run, in order (Daniel 3 Dec, Q241: every test)');
  like(txt, /Suggestion on screen Report: The Result page could say plants, not subjects\./, 'the suggestion about a screen');
  if (!/Suggestion on question \d+: Let me type two measurements at once\./.test(txt)) await fault('the send-back file saved from the project page leaves out the suggestion written about a question ("Let me type two measurements at once."), and lists none of the questions asked; the file is ' + txt.split('\n').filter(Boolean).length + ' lines: ' + JSON.stringify(txt.slice(0, 400)));
  /* no data values, no names from the sheet, no result, nothing typed inside a question */
  const leaks = ['10.1', '13.8', '12.9', 'P7', 'Control', 'Fertiliser', '0.000024', '2.4 cm', 'Height (cm)'].filter(x => txt.includes(x));
  ok(!leaks.length, 'the send-back file holds what it must not: ' + leaks.join(', '));
  await clean(txt, 'the send-back file');
  note(file.name + ': ' + txt.split('\n').length + ' lines, no data values, names or results; Email Tally opens ' + href.slice(0, 35));
}

/* the same plants as most spreadsheets hold them, one column for each group: pasted, labelled, then Choose test */
async function wideSheet(note) {
  await paste(note, WIDE);
  await label(note, CARDS_WIDE);
  ok(S.labels && S.labels.layout === 'wide' && S.labels.roles === 'measure measure', 'the two columns are not labelled as measurements of two groups: ' + JSON.stringify(S.labels));
  await click('#rail .nv:has-text("Datasheet")'); await click('#rpanel .rp-swb[data-mode="test"]');
  await page.locator('#result .tests, #result .reason, #result [role=alert], #result h1').first().waitFor({ timeout: 10000 }); await page.waitForTimeout(800);
  ok(await page.locator('#result .tests').count(), 'With these answers (both columns are measurements; they differ by the treatment or group), Choose test offers no test for a sheet with one column per group; it says: "' + (await text('#result')).slice(0, 200) + '"');
}

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  page = await ctx.newPage();
  page.on('pageerror', e => errors.push(String(e)));
  await page.exposeFunction('walkWrite', (where, data) => { written.set(where, Buffer.from(data, 'base64')); });
  await page.exposeFunction('walkTsa', timeService);
  await page.addInitScript(BRIDGE);
  if (FROM <= 1) {
    await step(1, 'Experimental design: design an experiment and seal it', design);
    await step(2, 'Stamp the sealed plan with a trusted time', stamp);
    await step(3, 'Save the stamped plan; open Tally again; check the saved file', saveAndCheck);
  }
  stopped = null;   // Tally Stats is its own part
  await step(4, 'Tally Stats: paste data', paste);
  await step(5, 'Label the data', label);
  await step(6, 'Choose test: Tally\'s choice, the full list, another test and back', chooseTest);
  await step(7, 'Result page', result);
  await step(8, 'Edit figure', figure);
  await step(9, 'Report', report);
  await step(10, 'Word file: download and open as a .docx', word);
  await step(11, 'Suggestions and the send-back file', sendBack);
  stopped = null;
  await step(12, 'Extra: the same data with one column per group', wideSheet);
} finally { await browser.close(); }

const count = v => results.filter(r => r.verdict === v).length;
console.log('\n' + count('PASS') + ' passed, ' + count('FAIL') + ' failed, ' + count('BLOCKED') + ' blocked. Pictures and saved files: ' + OUT);
process.exitCode = count('FAIL') ? 1 : 0;
