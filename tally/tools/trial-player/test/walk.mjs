// Walks the trial player through one study and checks every screen: no unfilled {slot}, no script error,
// the power numbers against SciPy's noncentral t (d = 2.38 at 4 a side, 1.10 at 14), and the export.
// Run from tally/: node tools/trial-player/test/walk.mjs [pack] [script.json]
// A screen the script does not name is answered like a plain user (the first answer). SHOT=id,id saves screenshots
// at 1366 x 689 into SHOTDIR (default ../out). EXPECT_END=1 checks the plan reached the end.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const here = import.meta.dirname;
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
const pw = await page.evaluate(() => [TrialPower.detectable(4, false, 0.05), TrialPower.detectable(4, false, 0.025), TrialPower.detectable(14, false, 0.05), TrialPower.detectable(115, false, 0.05), TrialPower.detectableDS(226, Math.sqrt(115 / 8), 0.05), TrialPower.detectable(140, false, 0.025)]);
// SciPy nct: 115 a side 0.371; the female-male difference of changes (2 x 2, df 226, scale sqrt(115/8)) 0.742; 140 a side at 2.5% 0.370
[[pw[0], 2.38], [pw[1], 2.79], [pw[2], 1.10], [pw[3], 0.371], [pw[4], 0.742], [pw[5], 0.370]].forEach(([g, w]) => { if (Math.abs(g - w) > 0.01) problems.push(`power: got ${g.toFixed(3)}, SciPy ${w}`); });
for (let step = 0; step < 200; step++) {
  const id = await page.evaluate(() => { const s = TrialPlayer.state(); return document.querySelector('#note').dataset.id; });
  const text = await page.innerText('#main');
  seen.push(id);
  if (/\{[A-Za-z_]+\}/.test(text)) problems.push(`${id}: unfilled slot: ${text.match(/\{[A-Za-z_]+\}/)[0]}`);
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
  if (await page.$('[data-f=n]')) { const f = { '[data-f=n]': 24 }; if (await page.$('[data-f=nf]')) Object.assign(f, { '[data-f=nf]': 12, '[data-f=nm]': 12 }); if (await page.$('[data-f=line]')) f['[data-f=line]'] = 'test line'; if (await page.$('[data-f=age]')) f['[data-f=age]'] = 10; return { fill: f }; }
  if (await page.$('#t-in')) return { fill: { '#t-in': 'I want to know if it changes the first measure' } };
  if (await page.$('#n-in')) return (await page.$('[data-unit]')) ? { fill: { '#n-in': 8 }, tap: '[data-unit]' } : { fill: { '#n-in': 8 } };
  if (await page.$('[data-name]')) return { fill: { "[data-name='0']": 'Ana' } };
  const opts = await page.$$('[data-opt]');
  const multi = /Tap all that apply/.test(await page.innerText('#main'));
  if (opts.length) { await opts[0].click(); if (multi && opts.length > 1) await (await page.$$('[data-opt]'))[1].click(); }
  return {};
}
const exp = await page.evaluate(() => TrialPlayer.exportText());
const obj = await page.evaluate(() => TrialPlayer.exportObject());
if (!obj || !Array.isArray(obj.screens) || !obj.screens.length || !String(obj.text).startsWith('# Tally trial')) problems.push('export object: missing or empty');
if (await page.isVisible('#send-now')) problems.push('Send now is shown without the artifact database');
if (seen[seen.length - 1] !== 'end') problems.push('did not reach the end');
if (plan.__visit) for (const v of [].concat(plan.__visit)) if (!seen.includes(v)) problems.push(`expected to visit ${v}`);
if (plan.__never) for (const v of [].concat(plan.__never)) if (seen.includes(v)) problems.push(`should not visit ${v}`);
if (!auto && !/Comment: /.test(exp)) problems.push('export: comments missing');
console.log(`${pack}: ${seen.length} screens: ${seen.join(' ')}`);
if (errors.length) problems.push(...errors.map(e => 'script error: ' + e));
console.log(problems.length ? problems.map(p => '  ' + p).join('\n') + `\n${problems.length} problem(s)` : 'no problems');
await page.context().browser().close();
process.exit(problems.length ? 1 : 0);
