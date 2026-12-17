// Walks the trial player through one study and checks every screen: no unfilled {slot}, no script error,
// the power numbers against SciPy's noncentral t (d = 2.38 at 4 a side, 1.10 at 14), and the export.
// Run from tally/: node tools/session-tester/test/walk.mjs [pack] [script.json]
// The session file checks: node tools/session-tester/test/session.mjs (see that file).
// A screen the script does not name is answered like a plain user (the first answer). SHOT=id,id saves screenshots
// at 1366 x 689 into SHOTDIR (default ../out). EXPECT_END=1 checks the plan reached the end.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { knownProblem } from './known.mjs';
const KPACKS = {}, KPACK = id => id ? (KPACKS[id] = KPACKS[id] || JSON.parse(readFileSync(resolve(here, '..', 'packs', id + '.json'), 'utf8'))) : null;
const here = import.meta.dirname;
if (process.argv[2] === '--session') { await import('./session.mjs'); process.exit(0); }
const pack = process.argv[2] || 'mice';
const planFile = process.argv[3] || resolve(here, `${pack}.json`);
let plan = null; try { plan = JSON.parse(readFileSync(planFile, 'utf8')); } catch (e) { plan = null; }
const auto = !plan; if (auto) plan = {};
const shotDir = process.env.SHOTDIR ? resolve(process.env.SHOTDIR) : resolve(here, '..', 'out'), shotTag = process.env.SHOTTAG || pack;
const page = await (await chromium.launch()).newPage({ viewport: { width: 1366, height: 689 } });
const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errors.push(m.text()); });
await page.goto('file://' + (process.env.TRIAL_PAGE || resolve(here, '..', 'out', 'trial.html')) + '?pack=' + pack);
await page.evaluate(() => localStorage.clear()); await page.reload();
const problems = [], seen = [];
const KDUMP = {}; // KNOWN_DUMP=1: what known.test.mjs checks after the walk
const TDUMP = {}; // TEXT_DUMP=1 (past-forms, 25 Nov 2026): each screen's heading and answer labels, printed after the walk
// The first screen: a participant code, then Start.
await page.fill('#p-code', 'T01'); await page.dispatchEvent('#p-code', 'input'); await page.click('[data-act=next]');
const pw = await page.evaluate(() => [TrialPower.detectable(4, false, 0.05), TrialPower.detectable(4, false, 0.025), TrialPower.detectable(14, false, 0.05), TrialPower.detectable(115, false, 0.05), TrialPower.detectableDS(226, Math.sqrt(115 / 8), 0.05), TrialPower.detectable(140, false, 0.025), TrialPower.detectableDS(1, 1 / Math.sqrt(1 / 2 + 1 / 3), 0.05), TrialPower.detectableDS(2, 1, 0.05), TrialPower.detectableDS(3, 1 / Math.sqrt(1 / 2 + 1 / 3), 0.05), TrialPower.detectableDS(26, 1 / Math.sqrt(0.25 * (2 / 5 + 2 / 10)), 0.05), TrialPower.detectableDS(6, 1 / Math.sqrt(6 * 0.5 / 9), 0.05), TrialPower.detectableDS(28, 1 / Math.sqrt(1 / 10 + 1 / 20), 0.05)]);
// Job L (science review): df 1, 2 and 3 (2 and 3, 2 and 2), two-way by sex 15 a side with 10 females and 20 males
// (cells 5 and 10; df 26), three strains 6 a side (cells of 2; df 6), and 10 against 20: SciPy quad over the chi-square
// with brentq (make_l_refs.py's method, by hand). SciPy nct: 115 a side 0.371; the female-male difference of changes (2 x 2, df 226, scale sqrt(115/8)) 0.742; 140 a side at 2.5% 0.370
[[pw[0], 2.38], [pw[1], 2.79], [pw[2], 1.10], [pw[3], 0.371], [pw[4], 0.742], [pw[5], 0.370], [pw[6], 14.9108], [pw[7], 5.6535], [pw[8], 3.8851], [pw[9], 1.1272], [pw[10], 1.9439], [pw[11], 1.1241]].forEach(([g, w]) => { if (Math.abs(g - w) > 0.01) problems.push(`power: got ${g.toFixed(3)}, SciPy ${w}`); });
for (let step = 0; step < 200; step++) {
  const id = await page.evaluate(() => { const s = TrialPlayer.state(); return document.querySelector('#note').dataset.id; });
  const text = await page.innerText('#main');
  seen.push(id);
  const kp = knownProblem(id, await page.evaluate(() => ({ answers: TrialPlayer.state().answers, opts: [...document.querySelectorAll('#main [data-opt]')].map(e => e.dataset.opt), fields: [...document.querySelectorAll('#main [data-f]')].map(e => e.dataset.f) })), KPACK(await page.evaluate(() => TrialPlayer.state().pack))); if (kp) problems.push(`${id}: ${kp}`); // L23, L24
  if (process.env.TEXT_DUMP) TDUMP[id] = await page.evaluate(() => ({ h1: (document.querySelector('#main h1') || {}).innerText || '', opts: [...document.querySelectorAll('#main [data-opt]')].map(e => [e.dataset.opt, (e.childNodes[0] || {}).textContent || '']), nd: [...document.querySelectorAll('#main [data-nd]')].map(e => e.innerText) }));
  if (process.env.KNOWN_DUMP && (id === 'o_vehicle' || id === 's_whenday')) KDUMP[id === 'o_vehicle' ? 'vehicle' : 'whenday'] = await page.$$eval('#main [data-opt]', l => l.map(e => e.dataset.opt));
  if (/\{[A-Za-z0-9_]+\}/.test(text)) problems.push(`${id}: unfilled slot: ${text.match(/\{[A-Za-z0-9_]+\}/)[0]}`);
  if (/undefined|NaN|\[object/.test(text)) problems.push(`${id}: "${text.match(/undefined|NaN|\[object/)[0]}" on screen`);
  if (id === 'end') break;
  let act = plan[id];
  if (!act) act = await autoAct(id);
  if (act && act.note) await page.fill('#note', act.note).then(() => page.dispatchEvent('#note', 'input'));
  if (act && act.rec) { await page.click('[data-act=rec]'); }
  if (act && act.fill) for (const [sel, v] of Object.entries(act.fill)) { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'input'); }
  if (act && act.tap) for (const sel of [].concat(act.tap)) await page.click(sel);
  if (act && act.fill2) for (const [sel, v] of Object.entries(act.fill2)) { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'input'); }
  if (act && act.expect) for (const w of [].concat(act.expect)) { const t = await page.innerText('#main'); if (!t.includes(w)) problems.push(`${id}: expected "${w}"`); }
  if (process.env.SHOT && process.env.SHOT.split(",").includes(id)) act = { ...(act || {}), shot: true };
  if (act && act.shot) await page.waitForTimeout(500), await page.screenshot({ path: resolve(shotDir, `${shotTag}-${id}.png`) });
  const next = await page.$('[data-act=next]:not([disabled])');
  if (next) await next.click();
  else if (await page.$('[data-act=skip]')) { problems.push(`${id}: no answer given, skipped`); await page.click('[data-act=skip]'); }
  else { problems.push(`${id}: stuck (no Next)`); break; }
}
async function autoAct(id) {
  // Answers like a plain user: the recommended option where there is one, else the first; typical numbers.
  if (await page.$('[data-act=rec]')) { await page.click('[data-act=rec]'); const r = await page.$('.ans.recd'); if (r) { await r.click(); return {}; } }
  if (await page.$('[data-f=n], [data-f=nf]')) { const N = 24, f = {}; if (await page.$('[data-f=n]')) f['[data-f=n]'] = N; if (await page.$('[data-f=nf]')) Object.assign(f, { '[data-f=nf]': Math.ceil(N / 2), '[data-f=nm]': Math.floor(N / 2) }); if (await page.$('[data-f=line]')) f['[data-f=line]'] = 'test line'; if (await page.$('[data-f=age]')) f['[data-f=age]'] = 10; return { fill: f }; }
  // o_given is the name of what is given (C32 science review: the aim sentence read "get I want to know ...")
  if (id === 'o_given' && await page.$('#t-in')) return { fill: { '#t-in': 'the new programme' } };
  // the place counts (job D): one on each side, as before the question existed
  if (await page.$('[data-f=with]')) return { fill: { '[data-f=with]': 1, '[data-f=without]': 1 } };
  if (await page.$('#t-in')) return { fill: { '#t-in': 'I want to know if it changes the first measure' } };
  if (await page.$('#n-in')) return (await page.$('[data-unit]')) ? { fill: { '#n-in': 8 }, tap: '[data-unit]' } : { fill: { '#n-in': 8 } };
  if (await page.$('[data-name]')) return { fill: { "[data-name='0']": 'Ana' } };
  const opts = await page.$$('[data-opt]');
  const multi = /Tap all that apply/.test(await page.innerText('#main'));
  if (opts.length) { await opts[0].click(); if (multi && opts.length > 1) await (await page.$$('[data-opt]'))[1].click(); }
  // a first answer with a box to type in (fly row 1, o_age_set): type something so Next opens
  if (opts.length && !multi && await page.$('[data-typein]') && !(await page.$('[data-act=next]:not([disabled])'))) { await page.fill('[data-typein]', '3'); await page.dispatchEvent('[data-typein]', 'input'); }
  return {};
}
// FILES=dir (11 November 2026): go on past the end to the usability scale and the numbers screen, and write the two
// files for the outside check into dir. NUMBERS='{"typical":..}' fills the boxes; blank boxes are left blank.
if (process.env.FILES && seen[seen.length - 1] === 'end') {
  await page.click('[data-act=next]');
  for (let i = 1; i <= 10; i++) await page.click(`[data-sus="${i}"][data-v="3"]`);
  await page.click('[data-act=next]');
  const at = await page.evaluate(() => document.querySelector('#note').dataset.id);
  if (at === 'numbers') {
    for (const [k, v] of Object.entries(JSON.parse(process.env.NUMBERS || '{}'))) if (await page.$(`[data-nb=${k}]`)) { if (await page.$eval(`[data-nb=${k}]`, e => e.tagName === 'SELECT')) await page.selectOption(`[data-nb=${k}]`, String(v)); else await page.fill(`[data-nb=${k}]`, String(v)); await page.dispatchEvent(`[data-nb=${k}]`, 'input'); } else if (k === 'sexsd') problems.push('numbers: the question on one sex varying more is missing');
    const t = await page.innerText('#main'); if (/undefined|NaN|\[object|\{[A-Za-z_]+\}/.test(t)) problems.push('numbers: bad text on screen');
    const f = await page.evaluate(() => TrialPlayer.outsideFiles());
    const { writeFileSync, mkdirSync } = await import('node:fs'); mkdirSync(process.env.FILES, { recursive: true });
    const tag = process.env.FILESTAG || pack;
    writeFileSync(resolve(process.env.FILES, f.names.one.replace('.txt', `-${tag}.txt`)), f.one); writeFileSync(resolve(process.env.FILES, f.names.two.replace('-prompt2.txt', `-${tag}-prompt2.txt`)), f.two);
    writeFileSync(resolve(process.env.FILES, `context-${tag}.json`), JSON.stringify(f.context, null, 1));
    // The Save file 2 button works the power out in slices: the saved file is the same as the one made in one go, and
    // the page is never held up for long (a 10 ms timer in the page records the longest gap).
    await page.evaluate(() => { window.__gap = 0; let t = performance.now(); window.__hb = setInterval(() => { const n = performance.now(); window.__gap = Math.max(window.__gap, n - t); t = n; }, 10); });
    const dl = page.waitForEvent('download', { timeout: 180000 }); await page.click('[data-act=file2]');
    const saved = readFileSync(await (await dl).path(), 'utf8'), gap = await page.evaluate(() => { clearInterval(window.__hb); return window.__gap; });
    if (saved !== f.two && !(f.context.power.ok && f.context.power.capped)) problems.push('file 2 saved by the button differs from the one made in one go');
    if (gap > 400) problems.push(`the page was held up for ${Math.round(gap)} ms while the power was worked out`);
    const w = f.context.power;
    if (!/POWER (AND PRECISION )?BY SIMULATION/.test(f.two) || /POWER (AND PRECISION )?BY SIMULATION/.test(f.one) || /Power is not computed/.test(f.two)) problems.push('power: the block is missing from file 2, or present in file 1');
    if (w.ok && w.nullRun && !(w.nullRun.power <= 0.05 + 3 * Math.max(w.nullRun.se, 0.007))) problems.push(`power: false-alarm rate ${w.nullRun.power}`);
    console.log(`${pack}: power: ${w.ok && w.main ? `${(100 * w.main.power).toFixed(1)}% (${w.sims} studies), null ${(100 * w.nullRun.power).toFixed(1)}%${w.fault ? ', fault: ' + w.fault : ''}` : w.ok ? `${w.kind} (${w.sims} studies)${w.nullRun ? ', null ' + (100 * w.nullRun.power).toFixed(1) + '%' : ''}` : w.why}; longest gap ${Math.round(gap)} ms`);
    console.log(`${pack}: files: ${f.context.choice.label} ${f.context.choice.id || '(none)'}; analysis ${f.context.analysis.ok ? 'ok' : f.context.analysis.message}`);
  } else problems.push(`expected the numbers screen after the scale, got ${at}`);
}
// DUMP=1 prints the facts the chooser gets and its choice (19 November 2026, Daniel's fly study gave no test)
if (process.env.DUMP) console.log(JSON.stringify(await page.evaluate(() => { const f = TrialPlayer.outsideFacts(), c = TrialChoice.choose(f); return { facts: f, choice: { id: c.id, label: c.label, name: c.name, unsupported: c.unsupported, blocks: c.blockers, factors: c.factors, k: c.k, summary: c.summary, family: c.family && c.family.items.length, cautions: c.cautions, assumed: c.assumed } }; }), null, 1));
const exp = await page.evaluate(() => TrialPlayer.exportText());
const obj = await page.evaluate(() => TrialPlayer.exportObject());
if (!obj || !Array.isArray(obj.screens) || !obj.screens.length || !String(obj.text).startsWith('# Tally trial')) problems.push('export object: missing or empty');
if (seen[seen.length - 1] !== 'end') problems.push('did not reach the end');
if (plan.__visit) for (const v of [].concat(plan.__visit)) if (!seen.includes(v)) problems.push(`expected to visit ${v}`);
if (plan.__never) for (const v of [].concat(plan.__never)) if (seen.includes(v)) problems.push(`should not visit ${v}`);
if (!auto && !/Comment: /.test(exp)) problems.push('export: comments missing');
console.log(`${pack}: ${seen.length} screens: ${seen.join(' ')}`);
if (process.env.KNOWN_DUMP) console.log('KNOWN_DUMP ' + JSON.stringify(Object.assign(KDUMP, await page.evaluate(() => ({ n: (TrialPlayer.state().answers.o_about || {}).n, age: ((TrialPlayer.outsideFacts() || {}).covariatesNot || []).join(' ') })))));
if (process.env.TEXT_DUMP) console.log('TEXT_DUMP ' + JSON.stringify(TDUMP));
if (process.env.TEXT_DUMP) console.log('ANSWERS_DUMP ' + JSON.stringify(await page.evaluate(() => TrialPlayer.state().answers)));
if (errors.length) problems.push(...errors.map(e => 'script error: ' + e));
console.log(problems.length ? problems.map(p => '  ' + p).join('\n') + `\n${problems.length} problem(s)` : 'no problems');
await page.context().browser().close();
process.exit(problems.length ? 1 : 0);
