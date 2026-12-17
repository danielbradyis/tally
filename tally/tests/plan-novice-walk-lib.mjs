// Job plan-novice, lane L6 (10 Dec 2026): the novice walk driver shared by the D1 and D2 tests.
// It plays the Plan's question flow answering only "Not sure", "Not decided yet" or Tally's recommendation. The only screens
// it answers otherwise are the FACTS the scenario names (what the study is, the groups, the unit, a number the person knows);
// any other screen with no such option fails with its id. Not a test file. MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { seedSilk } from './silk-seed.mjs';
import { pickField } from './field-pick.mjs';
import { autoAct } from './question-flow-walk.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
export const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
export let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
export const flat = s => String(s || '').replace(/\s+/g, ' ').trim();
/* the words of an answer that says "I do not know yet" */
export const NOT_SURE = /^(not sure|not decided yet|i need to look it up|it does not say|i do not know|i don't know|don't know|do not know|not sure, show me)\b/i;

/** Answer one screen. Returns a note of what was done, or null when the screen offers neither a recommendation, a not-sure answer nor a scenario fact. */
export async function answer(page, id, facts) {
  const act = facts[id];
  if (act) {
    for (const sel of Object.keys(act.fill || {}).concat([].concat(act.tap || []))) if (!(await page.$(sel))) return null;
    if (act.fill) for (const [sel, v] of Object.entries(act.fill)) { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'input'); }
    if (act.tap) for (const sel of [].concat(act.tap)) await page.click(sel);
    if (act.fill2) for (const [sel, v] of Object.entries(act.fill2)) { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'input'); }
    return 'fact';
  }
  if (await page.$('#main [data-act=rec]')) { await page.click('#main [data-act=rec]'); const r = await page.$('#main .ans.recd'); if (r) await r.click(); return 'recommended'; }
  const recd = await page.$('#main .ans.recd'); if (recd) { await recd.click(); return 'recommended'; }
  const opts = await page.$$eval('#main [data-opt]', es => es.map(e => ({ id: e.dataset.opt, text: (e.firstChild && e.firstChild.textContent || e.textContent || '').trim() })));
  /* a confirmation screen (q_summary, s_picture, r_number) offers only "Correct": that lone option is the answer */
  if (opts.length === 1 && opts[0].id === 'right') { if (!(await page.$('#main [data-opt="right"].on'))) await page.click('#main [data-opt="right"]'); return 'confirm'; }
  /* a screen that proposes Tally's own answer as "Correct" (for example the measuring order) takes it: that is Tally's recommendation */
  const corr = opts.find(o => /^correct\b/i.test(o.text));
  if (corr) { if (!(await page.$(`#main [data-opt="${corr.id}"].on`))) await page.click(`#main [data-opt="${corr.id}"]`); return 'confirm'; }
  const hit = opts.find(o => o.id === 'nd' || o.id === 'ns' || NOT_SURE.test(o.text));
  if (hit && await page.$(`#main [data-opt="${hit.id}"].on`)) return 'not-sure';
  if (hit) { await page.click(`#main [data-opt="${hit.id}"]`); return 'not-sure'; }
  if (await page.$('#main [data-nd]')) { await page.click('#main [data-nd]'); return 'not-sure'; }
  /* the "Before this part is done" list: the first unanswered screen on it is opened */
  /* only the hold list (ul.planlist[data-open]); the plan summary's sentences are also .planlist and also carry data-goto */
  if (await page.$('#main .planlist[data-open] [data-goto]')) { await page.click('#main .planlist[data-open] [data-goto] >> nth=0'); return 'goto'; }
  /* a screen that asks nothing (an introduction or a summary) is only read */
  if (!opts.length && !(await page.$('#main input, #main textarea, #main [data-unit], #main [data-f]')) && await page.$('#main [data-act=next]')) return 'read';
  return null;
}

/** Play the question flow to its end. A screen with no not-sure answer, or one whose not-sure answer leaves the part unfinished (the
 *  "Before this part is done" list sends the person back to it), is recorded in `missing` and then answered like a plain user so the
 *  walk goes on and lists every such screen. Returns { screens: [{ id, how }], missing: [ids], stuck: id|null }. */
export async function walkQuestions(page, facts) {
  const screens = [], missing = [], seen = {}; let stuck = null, ended = false;
  for (let step = 0; step < 260; step++) {
    const id = await page.evaluate(() => document.querySelector('#note').dataset.id);
    if (id === 'end') { ended = true; break; }
    seen[id] = (seen[id] || 0) + 1;
    /* the "Before this part is done" list names each screen the person's answers left unfinished: those are the blockers */
    for (const g of await page.$$eval('#main .planlist[data-open] [data-goto]', es => es.map(e => e.dataset.goto))) if (!missing.includes(g) && !facts[g]) missing.push(g);
    let how = await answer(page, id, facts);
    if (!how || (seen[id] > 2 && !facts[id])) {
      if (!how && !missing.includes(id)) missing.push(id);
      const a = await autoAct(page, id);
      if (a.fill) for (const [sel, v] of Object.entries(a.fill)) { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'input'); }
      if (a.tap) await page.click(a.tap);
      how = 'fallback';
    }
    screens.push({ id, how });
    if (how === 'goto') continue;
    await page.waitForSelector('#main [data-act=next]:not([disabled]), #main [data-act=skip]', { timeout: 500 }).catch(() => {});
    const next = await page.$('#main [data-act=next]:not([disabled])');
    if (next) await next.click(); else if (await page.$('#main [data-act=return]')) await page.click('#main [data-act=return]'); else if (await page.$('#main [data-act=skip]')) await page.click('#main [data-act=skip]'); else { stuck = id; break; }
  }
  /* what the hold list still names on the last screen */
  if (ended) for (const g of await page.$$eval('#main .planlist[data-open] [data-goto]', es => es.map(e => e.dataset.goto)).catch(() => [])) if (!missing.includes(g) && !facts[g]) missing.push(g);
  /* L6c: a "Not sure" the flow lets through but the test chooser still counts as open (tools/session-tester/choice.js openOf, the
     no-guessing rule) leaves the plan with no test and so no sample size: each such screen is one with no answer that settles it */
  const noTest = await page.evaluate(() => { const pr = window.TallyProjects && window.TallyProjects.project('p-silk'); const c = pr && pr.plan.answers.flow && pr.plan.answers.flow.choice; return c && !c.id && !c.describe ? String(c.unsupported || 'no test chosen') : ''; }).catch(() => '');
  return { screens, missing, stuck, ended, noTest };
}

/** Open a fresh project on the Plan with a chosen field (the silkworm project as the other page tests do), ready for walkQuestions. */
export async function openPlan(browser, pack = 'neutral') {
  const p = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e))); p.errors = errors;
  await seedSilk(p); await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; });
  await (await dashFirst(p)).goto(PAGE);
  const click = sel => p.locator(sel).first().click({ timeout: 10000 });
  await click('[data-project="p-silk"]'); await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")');
  await pickField(p, pack); await click('#qf-pack .btn.primary');
  return p;
}
