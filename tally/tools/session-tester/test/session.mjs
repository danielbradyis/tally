// Session file checks for the Tally session tester. Run from tally/ after building:
//   node tools/session-tester/test/session.mjs      (or: node tools/session-tester/test/walk.mjs --session)
// Opens the three-section example session file and checks: a bad file is refused and the current one kept; nothing
// from the band appears in the question area, and a question screen is drawn exactly as the trial player draws it (apart from accessibility attributes);
// Next anyway, the tap, Unclear and Confusing, an idle gap, repeated clicks, a changed answer, a locked section and a
// section with no stop point; the usability scale score against a worked example; closing and reopening the page;
// Save results (the columns and the values) and Copy all (the same text); and a second session file (no mixing).
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdtempSync, existsSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = import.meta.dirname, root = resolve(here, '..'), tally = resolve(root, '..', '..');
const pageFile = process.env.TRIAL_PAGE || resolve(root, 'out', 'trial.html');
const example = resolve(root, 'examples', 'three-screens.json');
const tmp = mkdtempSync(join(tmpdir(), 'session-tester-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const problems = [], ok = (cond, what) => { if (!cond) problems.push(what); };
const COLS = ['participant', 'session_file', 'session_version', 'date_time', 'section', 'screen', 'visit', 'active_seconds', 'idle_seconds', 'back', 'next', 'next_anyway', 'answer', 'answer_changed', 'repeated_clicks', 'repeated_click_buttons', 'tap', 'unclear_words', 'confusing_words', 'comment'];
const COLS_TAB = COLS.join('\t');

// A small CSV reader (quoted fields, doubled quotes, CRLF), enough to check what Excel will see.
function parseCSV(t) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\r') { } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const asObjects = rows => rows.slice(1).map(r => Object.fromEntries(rows[0].map((h, i) => [h, r[i]])));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
const errors = [];
const watch = p => { p.on('pageerror', e => errors.push(String(e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); p.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) errors.push('network request: ' + r.url()); }); };
let page = await ctx.newPage(); watch(page);
await page.clock.install({ time: new Date('2026-11-10T10:00:00') }); await page.clock.pauseAt(new Date('2026-11-10T10:00:00'));
const url = 'file://' + pageFile;
await page.goto(url); await page.evaluate(() => localStorage.clear()); await page.reload();
const screenId = () => page.evaluate(() => document.querySelector('#note').dataset.id);
async function openSession(file) { const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-act=openfile]')]); await fc.setFiles(file); }

// 1. A bad file is refused with a plain message, and the built-in questions stay.
const bad = join(tmp, 'bad.json'); writeFileSync(bad, '{"sections":[{"id":"s1","title":"One"}],"screens":[{"id":"x","section":"nowhere","type":"choice","text":"Hi","options":[]}]}');
await openSession(bad); await page.waitForSelector('#file-msg .say');
ok(/cannot be used/.test(await page.innerText('#file-msg')) && /current session is kept/.test(await page.innerText('#file-msg')), 'bad file: no plain message');
ok((await page.innerText('#main')).includes('Built-in questions'), 'bad file: the built-in questions were not kept');

// 1b. A crafted attribute value is refused, and the page's script policy blocks any inline handler (defence in depth).
const evil = join(tmp, 'evil.json'); writeFileSync(evil, JSON.stringify({ sections: [{ id: 's1', title: 'One' }], screens: [{ id: 't1', section: 's1', type: 'text', text: 'x', max: '1" autofocus onfocus="window.PWNED=1' }] }));
await openSession(evil); await page.waitForFunction(() => /"max" must be/.test((document.querySelector('#file-msg') || {}).innerText || ''), null, { timeout: 5000 }).catch(() => {}); // wait for this file's own message: the earlier bad file's message is still on the page
ok(/"max" must be a whole number/.test(await page.innerText('#file-msg')), 'crafted max: not refused');
await page.evaluate(() => document.querySelector('#main').insertAdjacentHTML('afterbegin', '<img src="x" onerror="window.PWNED=1"><b onclick="window.PWNED=1" id="evilb">x</b>'));
await page.click('#evilb'); await page.waitForTimeout(100);
ok(!(await page.evaluate(() => window.PWNED)), 'script policy: an inline handler ran');
await page.evaluate(() => { document.querySelector('#evilb').remove(); document.querySelector('img[src="x"]').remove(); });
errors.length = 0; // the policy's own refusals are logged as console errors; they are the expected result here

// 2. The example opens (no results yet, so no offer to save) and the page reloads into it.
await Promise.all([page.waitForEvent('load'), openSession(example)]);
await page.waitForSelector('#p-code');
const start = await page.innerText('#main');
ok(start.includes('three-screens.json') && start.includes('Three-screen example'), 'example: file name or version not shown on the first screen');
ok(start.includes('Thank you for trying'), 'example: the notice is not shown');
ok(await page.isDisabled('[data-act=next]'), 'first screen: Start works without a participant code');
await page.fill('#p-code', 'P07'); await page.dispatchEvent('#p-code', 'input');
await page.click('[data-act=next]');
ok(await screenId() === 'open_s1', 'example: did not reach the first opening');
await page.click('[data-act=next]');
ok(await screenId() === 'e_kind', 'example: did not reach the first question');

// 3. The question area holds only the question: nothing from the band.
const extra = await page.evaluate(() => document.querySelectorAll('#main textarea, #main [data-tap], #main #next-anyway, #main #mark-unclear, #main #save-res').length);
ok(extra === 0, 'question area: band controls appear inside it');
ok((await page.innerText('#main')).includes('What kind of study are you planning?'), 'question area: the question is not shown');

// 4. On e_kind: repeated clicks, a changed answer, the tap, Unclear and Confusing, a comment, an idle gap.
for (let i = 0; i < 3; i++) await page.click('[data-opt=exp]');
await page.click('[data-opt=obs]');
await page.click('[data-tap=unsure]');
const mark = async (words, btn) => { await page.evaluate(w => { const h = document.querySelector('#main h1'), t = h.firstChild, i = t.textContent.indexOf(w), r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + w.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, words); await page.click(btn); };
await page.click('#mark-unclear'); ok(/Highlight the words/.test(await page.innerText('#band-msg')), 'Unclear with nothing highlighted: no hint');
await mark('planning', '#mark-unclear'); ok(/Noted as unclear/.test(await page.innerText('#band-msg')), 'Unclear: not noted');
await mark('kind of study', '#mark-confusing');
await page.fill('#note', 'Too short a list'); await page.dispatchEvent('#note', 'input');
await page.clock.fastForward(45000); // 45 s with no input: idle
await page.mouse.move(10, 10);
await page.clock.fastForward(5000); // 5 s with input around it: active
await page.click('[data-act=next]');
ok(await screenId() === 'dash_s1', 'did not reach the first dashboard');
ok(await page.isVisible('[data-act=stop]'), 'dashboard 1: the stop point is missing');
// 5. Next anyway on the dashboard and on an unanswered question.
await page.click('#next-anyway'); await page.click('[data-act=next]');
ok(await screenId() === 'e_aim', 'did not reach the second question');
ok(await page.isDisabled('[data-act=next]'), 'e_aim: Next works with no answer');
await page.click('#next-anyway');
ok(await screenId() === 'dash_s2', 'Next anyway did not move on');
await page.click('[data-act=next]'); await page.click('[data-act=next]');
ok(await screenId() === 'e_n', 'did not reach the third question');
// 6. Section s2 is locked once passed: Back stops at the start of section s3.
await page.click('[data-act=back]');
ok(await screenId() === 'open_s3' && !(await page.evaluate(() => TrialPlayer.canBack())), 'lock: section s2 can still be returned to');
await page.click('[data-act=next]');
await page.fill('#n-in', '24'); await page.dispatchEvent('#n-in', 'input'); await page.click('[data-act=next]');
ok(await screenId() === 'end', 'did not reach the end dashboard');
ok(!(await page.isVisible('[data-act=stop]')), 'section s3 has "stop": false but offers to stop');
await page.click('[data-act=next]');

// 7. The usability scale: worked example 4,2,4,1,5,2,4,2,4,1. Odd items (score - 1): 3+3+4+3+3 = 16; even items
// (5 - score): 3+4+3+3+4 = 17; (16 + 17) x 2.5 = 82.5 (Brooke 1996).
ok(await screenId() === 'sus', 'did not reach the usability scale');
ok((await page.$$('.sus')).length === 10, 'the scale does not have 10 statements');
const answers = [4, 2, 4, 1, 5, 2, 4, 2, 4, 1];
for (let i = 0; i < 10; i++) await page.click(`[data-sus="${i + 1}"][data-v="${answers[i]}"]`);
ok(await page.evaluate(() => TrialPlayer.susScore()) === 82.5, 'scale score is not 82.5');
await page.click('[data-act=next]');
ok(await screenId() === 'finish', 'did not reach the last screen');
ok(!(await page.isVisible('#next-anyway')), 'last screen: Next anyway is shown');

// 8. Close the page and reopen it from its file: the run, the code and the session file are kept.
const before = await page.evaluate(() => TrialPlayer.state().visits.length);
await page.close(); page = await ctx.newPage(); watch(page);
await page.clock.install({ time: new Date('2026-11-10T10:10:00') }); await page.clock.pauseAt(new Date('2026-11-10T10:10:00'));
await page.goto(url);
ok(await screenId() === 'finish', 'reopen: not back on the last screen');
const st = await page.evaluate(() => TrialPlayer.state());
ok(st.participant === 'P07' && st.visits.length === before, 'reopen: the run was not kept');
ok((await page.innerText('#main')).includes('three-screens.json'), 'reopen: the session file was not kept');

// 9. Save results: one CSV, every column, every row carrying the code, file, version and date and time.
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=save]')]);
const saved = readFileSync(await dl.path(), 'utf8');
ok(saved.charCodeAt(0) === 0xfeff, 'CSV: no byte order mark (Excel would misread accents)');
const rows = parseCSV(saved.replace(/^\ufeff/, ''));
ok(JSON.stringify(rows[0]) === JSON.stringify(COLS), 'CSV: columns differ: ' + rows[0].join(','));
const recs = asObjects(rows);
ok(recs.every(r => r.participant === 'P07' && r.session_file === 'three-screens.json' && r.session_version === 'Three-screen example, 10 November 2026' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(r.date_time)), 'CSV: a row lacks the code, file, version or date and time');
const src = recs.find(r => r.screen === 'e_kind');
ok(src && src.answer === 'I observe or measure, without changing anything' && src.answer_changed === 'yes', 'CSV e_kind: answer or change wrong: ' + JSON.stringify(src));
ok(src && src.repeated_clicks === '1' && /An experiment/.test(src.repeated_click_buttons), 'CSV e_kind: repeated clicks not recorded');
ok(src && src.tap === 'unsure' && src.unclear_words === 'planning' && src.confusing_words === 'kind of study' && src.comment === 'Too short a list', 'CSV e_kind: tap, words or comment wrong');
ok(src && Number(src.idle_seconds) >= 45 && Number(src.active_seconds) >= 5 && Number(src.active_seconds) < 45, `CSV e_kind: idle ${src && src.idle_seconds} s, active ${src && src.active_seconds} s`);
ok(src && src.next === '1' && src.back === '0' && src.section === 'Your study' && src.visit === '1', 'CSV e_kind: counts, section or visit wrong');
ok(recs.filter(r => r.screen !== 'e_kind' && r.repeated_clicks !== '0' && r.repeated_clicks !== '').length === 0, 'CSV: Next on successive screens counted as repeated clicks');
const aim = recs.find(r => r.screen === 'e_aim');
ok(aim && aim.next_anyway === '1' && aim.answer === '', 'CSV e_aim: Next anyway not recorded');
ok(recs.find(r => r.screen === 'dash_s1').next_anyway === '1', 'CSV dash_s1: Next anyway not recorded');
const o3 = recs.filter(r => r.screen === 'open_s3');
ok(o3.length === 2 && o3[1].visit === '2', 'CSV open_s3: the second visit is not numbered 2');
ok(recs.find(r => r.screen === 'e_n' && r.back === '1'), 'CSV e_n: Back not recorded');
ok(recs.find(r => r.screen === 'e_n' && r.answer === '24'), 'CSV e_n: answer not recorded');
for (let i = 1; i <= 10; i++) ok(recs.find(r => r.screen === 'sus_' + i && r.answer === String(answers[i - 1]) && r.section === 'Usability scale'), `CSV: scale row ${i} missing`);
ok(recs.find(r => r.screen === 'sus_score' && r.answer === '82.5'), 'CSV: scale score row missing or not 82.5');

// 10. Copy all gives the same rows as Save results, separated by tabs so that Excel fills the columns on a paste.
await page.evaluate(() => { window.__copied = null; navigator.clipboard.writeText = t => { window.__copied = t; return Promise.resolve(); }; });
await page.click('[data-act=copyall]');
const tabRows = String(await page.evaluate(() => window.__copied)).split('\r\n').filter(Boolean).map(l => l.split('\t').map(c => c.replace(/^"(.*)"$/, '$1')));
ok(JSON.stringify(tabRows) === JSON.stringify(rows.filter(r => r.length > 1)), 'Copy all: not the same rows as Save results');

// 11. A second session file opens at once with the same code and its own run; nothing is lost. Its own results hold
// only its run; Save results and Copy all hold every file's run (one file per trialist, 18 November 2026), and Copy all
// is tab-separated so that a paste into Excel fills the columns.
const second = join(tmp, 'second.json'); const sj = JSON.parse(readFileSync(example, 'utf8')); sj.settings.version = 'Second file'; writeFileSync(second, JSON.stringify(sj));
await Promise.all([page.waitForEvent('load'), openSession(second)]);
await page.waitForSelector('#p-code');
const st2 = await page.evaluate(() => TrialPlayer.state());
ok(st2.participant === 'P07' && Object.keys(st2.answers).length === 0 && st2.visits.length === 0, 'second file: code not kept, or earlier answers or visits carried over');
ok((await page.innerText('#main')).includes('Second file'), 'second file: not in use');
ok(!/without changing anything/.test(await page.evaluate(() => TrialPlayer.resultsCSV())), 'second file: its own results mix in the first run');
await page.evaluate(() => localStorage.setItem('tally.tester.v1.sdamaged', '{not json')); // one damaged run must not hide the rest
const both = asObjects(parseCSV(await page.evaluate(() => TrialPlayer.resultsCSV({ all: true }))));
ok(both.some(r => r.session_file === 'three-screens.json' && r.screen === 'finish'), 'Save results: the screen open when the file was switched is lost');
ok(both.some(r => r.session_file === 'three-screens.json' && r.answer === 'I observe or measure, without changing anything') && both.some(r => r.session_version === 'Second file'), 'Save results: does not hold both session files');
const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#save-res')]);
ok(/without changing anything/.test(readFileSync(await dl2.path(), 'utf8')), 'Save results: the first file is not in the saved file');
await page.evaluate(() => { window.__copied = null; navigator.clipboard.writeText = t => { window.__copied = t; return Promise.resolve(); }; });
await page.evaluate(() => TrialPlayer.copyAll());
const copied = await page.evaluate(() => window.__copied) || '';
ok(copied.split('\r\n')[0] === COLS_TAB && /three-screens\.json\t/.test(copied), 'Copy all: not tab-separated, or the first file is missing');
// Back to the first file: its run is still there.
await Promise.all([page.waitForEvent('load'), openSession(example)]);
ok(await screenId() === 'finish' && (await page.evaluate(() => TrialPlayer.state().visits.length)) >= before, 'first file reopened: its run was lost');

// 11b. Stefan's trial (17 November 2026). The file picker has no filter (a Mac greys out a file without ".json"). A
// code typed before the session file is opened is kept, with no offer to save. Start again (with a question first) is
// in the band mid-trial and on the last screen; each run keeps its own answers, comments and usability scale, and
// Save results gives one labelled scale block per run.
ok(!(await page.getAttribute('#file-in', 'accept')), 'file picker: still filtered by name');
const third = join(tmp, 'third.json'); sj.settings.version = 'Third file'; writeFileSync(third, JSON.stringify(sj));
await Promise.all([page.waitForEvent('load'), openSession(second)]); await page.waitForSelector('#p-code');
await page.fill('#p-code', 'S01'); await page.dispatchEvent('#p-code', 'input');
await Promise.all([page.waitForEvent('load'), openSession(third)]);
await page.waitForSelector('#p-code');
ok(await page.inputValue('#p-code') === 'S01' && (await page.innerText('#main')).includes('third.json'), 'code typed first: not kept, or the file did not open at once');
ok((await page.innerText('#main')).includes('kept in this browser'), 'first screen: does not say where the answers are kept');
ok(!(await page.isVisible('#restart')), 'first screen: Start again shown in the band');
page.on('dialog', d => d.accept());
async function walkTo(id) { for (let i = 0; i < 40 && await screenId() !== id; i++) await page.click((await page.isVisible('#next-anyway')) ? '#next-anyway' : '[data-act=next]'); return await screenId() === id; }
async function rateAndFinish(vals) { ok(await walkTo('sus'), 'run: did not reach the scale'); for (let i = 0; i < 10; i++) await page.click(`[data-sus="${i + 1}"][data-v="${vals[i]}"]`); await page.click('[data-act=next]'); return walkTo('finish'); }
await page.click('[data-act=next]'); await page.click('[data-act=next]');
await page.click('[data-opt=exp]'); await page.fill('#note', 'Run 1 comment'); await page.dispatchEvent('#note', 'input');
ok(await page.isVisible('#restart'), 'mid-trial: no Start again in the band');
ok(await rateAndFinish(answers), 'run 1: did not reach the last screen');
ok(await page.isVisible('#main [data-act=restart]') && (await page.innerText('#main')).includes('kept in this browser'), 'last screen: no Start again, or no word on where answers are kept');
const visitsBefore = await page.evaluate(() => TrialPlayer.state().visits.length);
await page.click('#main [data-act=restart]');
const r2 = await page.evaluate(() => TrialPlayer.state());
ok(r2.participant === 'S01' && r2.visits.length > visitsBefore && Object.keys(r2.answers).length === 0 && Object.keys(r2.sus).length === 0 && r2.run === 2, 'Start again: code, visits, answers, scale or run number wrong');
await page.click('[data-act=next]');
ok(await page.inputValue('#note') === '', 'Start again: run 1 comment shown in run 2');
ok((await page.innerText('#main')).includes('What kind of study are you planning?') && !(await page.$('[data-opt=exp].on')), 'Start again: run 1 answer kept');
const answers2 = [3, 3, 3, 3, 3, 3, 3, 3, 3, 3]; // (2+2+2+2+2) + (2+2+2+2+2) = 20, x 2.5 = 50
ok(await rateAndFinish(answers2), 'run 2: did not reach the last screen');
const recs2 = asObjects(parseCSV(await page.evaluate(() => TrialPlayer.resultsCSV())));
for (const [run, vals, score] of [[1, answers, '82.5'], [2, answers2, '50']]) {
  const block = recs2.filter(r => r.section === 'Usability scale, run ' + run);
  ok(block.length === 11 && vals.every((v, i) => block.find(r => r.screen === 'sus_' + (i + 1)).answer === String(v)) && block.find(r => r.screen === 'sus_score').answer === score, `CSV: usability scale block for run ${run} missing or wrong`);
}
ok(recs2.filter(r => r.screen === 'e_kind' && r.comment === 'Run 1 comment').length === 1, 'CSV: run 1 comment not kept once');
// Reopened, both runs' scales are still there.
await page.reload(); await page.waitForSelector('#main [data-act=save]');
ok((await page.evaluate(() => TrialPlayer.resultsCSV())).includes('Usability scale, run 1'), 'reopen: run 1 scale lost');

// 12. A question screen is drawn exactly as the trial player draws it (built-in questions, mice), if it is present,
// apart from the keyboard and screen-reader attributes the tester alone has (job P; keyboard.mjs checks them). Decided by
// two independent reviewers, 12 November 2026 (audit U, finding 5): compare with the live trial player after removing
// this exact list, never more; a pinned copy would only compare the tester with its own past.
const A11Y = / (?:role|aria-[a-z]+|tabindex)="[^"]*"| id="qh"/g;
const bare = h => h.replace(A11Y, '');
const firstDiff = (x, y) => { let j = 0; while (j < x.length && x[j] === y[j]) j++; return `tester "${x.slice(Math.max(0, j - 40), j + 60)}" / trial player "${y.slice(Math.max(0, j - 40), j + 60)}"`; };
// The list must not hide a real change: a changed word still differs after it is applied.
ok(bare('<h1 id="qh" tabindex="-1">Mice</h1><div role="radio" aria-checked="true">A</div>') === '<h1>Mice</h1><div>A</div>', 'a11y list: does not remove the attributes');
ok(bare('<h1 id="qh">Mice</h1>') !== bare('<h1>Rats</h1>'), 'a11y list: hides a changed word');
const orig = resolve(tally, 'tools', 'trial-player', 'build.mjs');
if (existsSync(orig)) {
  const origPage = join(tmp, 'original.html'); execFileSync('node', [orig, origPage], { cwd: tally });
  const a = await ctx.newPage(); await a.goto(url + '?pack=mice'); await a.evaluate(() => localStorage.clear()); await a.reload();
  await a.fill('#p-code', 'X'); await a.dispatchEvent('#p-code', 'input'); await a.click('[data-act=next]'); await a.click('[data-act=next]');
  const b = await ctx.newPage(); await b.goto('file://' + origPage + '?pack=mice'); await b.evaluate(() => localStorage.clear()); await b.reload(); await b.click('[data-act=next]');
  for (let i = 0; i < 3; i++) {
    const [ha, hb] = [await a.innerHTML('#main'), await b.innerHTML('#main')];
    ok(bare(ha) === bare(hb), `question area differs from the trial player on screen ${i + 1}: ${firstDiff(bare(ha), bare(hb))}`);
    await a.click('[data-opt]'); await b.click('[data-opt]'); await a.click('[data-act=next]'); await b.click('[data-act=next]');
  }
} else console.log('(trial player not found: the same-drawing check was skipped)');

// 13. Opus review, 18 November 2026. A run kept by an older page (no "file") is set aside, not reopened, and is still in
// Save results; a choice screen whose only answer is "Go on" moves on when it is clicked.
{
  // Planted from a first tab, read by a second: a reload would let the page save its own state over the planted run.
  const c = await browser.newContext(), q0 = await c.newPage();
  await q0.goto(url); await q0.evaluate(() => { localStorage.clear(); localStorage.setItem('tally.tester.v1.default', JSON.stringify({ visits: [{ screen: 'o_org', section: 'Your project', visit: 1, time: 1, answer: 'Round one answer' }], participant: '1', at: 5, answers: {}, notes: {} })); });
  const q = await c.newPage(); watch(q); await q.goto(url); await q.waitForSelector('#p-code');
  ok(await q.inputValue('#p-code') === '' && (await q.evaluate(() => TrialPlayer.state().visits.length)) === 0, 'old run: reopened instead of set aside');
  ok((await q.evaluate(() => TrialPlayer.resultsCSV({ all: true }))).includes('Round one answer'), 'old run: not in Save results');
  const pf = join(tmp, 'psychology.json'); execFileSync('node', [resolve(root, 'make-pack-session.mjs'), 'psychology', pf], { cwd: tally });
  const [fc] = await Promise.all([q.waitForEvent('filechooser'), q.click('[data-act=openfile]')]); await Promise.all([q.waitForEvent('load'), fc.setFiles(pf)]);
  await q.fill('#p-code', 'G1'); await q.dispatchEvent('#p-code', 'input');
  await q.evaluate(() => { const s = TrialPlayer.state(); s.answers.g_data = { id: 'seen' }; s.at = TrialPlayer.flow().indexOf('r_posthoc'); });
  await q.click('#next-anyway'); await q.click('[data-act=back]'); // draw r_posthoc through the engine
  const at = await q.evaluate(() => document.querySelector('#note').dataset.id);
  await q.click('#main [data-opt]');
  ok(at === 'r_posthoc' && await q.evaluate(() => document.querySelector('#note').dataset.id) !== 'r_posthoc', `"Go on": did not move on (from ${at})`);
  await c.close();
}

if (errors.length) problems.push(...errors.map(e => 'script error: ' + e));
console.log(problems.length ? problems.map(p => '  ' + p).join('\n') + `\n${problems.length} problem(s)` : 'session file checks: no problems');
await browser.close();
process.exit(problems.length ? 1 : 0);
