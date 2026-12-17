// Job W (12 November 2026): browser walks that confirm findings 2, 6 and 7 of the choice logic review, and after the
// fixes check them. Run from tally/ after the build: node tools/session-tester/checks/choice-logic-2026-11-12/walk-w.mjs
// Each walk answers like a plain user (the first answer) except where it names an answer, then prints the facts and
// the choice the page makes, and checks what the fix requires. MIT License, Copyright (c) 2026 Daniel Brady.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = import.meta.dirname, PAGE = process.env.TRIAL_PAGE || resolve(here, '..', '..', 'out', 'trial.html');
const browser = await chromium.launch();
const problems = [];
async function walk(name, pack, plan, opts = {}) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 689 } });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('file://' + PAGE + '?pack=' + pack); await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.fill('#p-code', 'W01'); await page.dispatchEvent('#p-code', 'input'); await page.click('[data-act=next]');
  const at = () => page.evaluate(() => document.querySelector('#note').dataset.id);
  const seen = []; let wentBack = false, screenText = {}, backReached = true;
  for (let step = 0; step < 300; step++) {
    const id = await at(); seen.push(id);
    if (id === 'end') break;
    if (opts.watch && opts.watch.includes(id)) screenText[id] = await page.innerText('#main');
    // go back once, after the named screen, to the screen to change, and answer it again
    if (opts.backAfter && !wentBack && seen.includes(opts.backAfter.after) && id !== opts.backAfter.after) {
      wentBack = true;
      for (let i = 0; i < 100 && (await at()) !== opts.backAfter.to; i++) { if (!(await page.$('[data-act=back]:not([disabled])'))) { if (!opts.quietBack) problems.push(`${name}: Back not available at ${await at()}`); break; } await page.click('[data-act=back]'); }
      if ((await at()) !== opts.backAfter.to) { if (opts.quietBack) { backReached = false; break; } problems.push(`${name}: could not go back to ${opts.backAfter.to}, stopped at ${await at()}`); break; }
      await page.click(`[data-opt=${opts.backAfter.answer}]`); await page.click('[data-act=next]'); continue;
    }
    const act = plan[id];
    if (act) { for (const s of [].concat(act)) await page.click(`[data-opt=${s}]`); }
    else await autoAct(page, id);
    const next = await page.$('[data-act=next]:not([disabled])');
    if (next) await next.click(); else if (await page.$('[data-act=skip]')) await page.click('[data-act=skip]'); else { problems.push(`${name}: stuck at ${id}`); break; }
  }
  if (opts.atEnd) await page.evaluate(opts.atEnd);
  const out = await page.evaluate(() => { const f = TrialPlayer.outsideFacts(), ch = TrialChoice.choose(f); return { f: { sexQ: f.sexQ, second: f.second, holders: f.holders, sexApart: f.sexApart, tied: f.tied, blocks: f.blocks, assumedTies: f.assumedTies }, ch: { label: ch.label, id: ch.id, unsupported: ch.unsupported, cautions: ch.cautions, assumed: ch.assumed, factors: ch.factors, sexWithin: ch.sexWithin } }; });
  let files = null;
  if (opts.files) files = await page.evaluate(() => { try { const f = TrialPlayer.outsideFiles(); return { analysis: f.context.analysis, label: f.context.choice.label }; } catch (e) { return { error: String(e) }; } });
  if (errors.length) problems.push(`${name}: script errors: ${errors.join('; ')}`);
  await page.close();
  return { seen, ...out, files, screenText, backReached };
}
const short = r => `${r.ch.label} | ${r.ch.id || 'no test'}${r.ch.unsupported ? ' | ' + r.ch.unsupported.slice(0, 160) : ''}`;
const check = (name, ok, r) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${short(r)}`); if (!ok) problems.push(name); };

// Finding 2: education (both sexes in every class), "Yes, I would like to know" about sex, a number
const r2 = await walk('F2 education ask about sex', 'education', { g_data: 'plan', o_sex: 'both', o_differs: 'yes', q_sex: 'yes', q_second: 'no' }, { files: true });
console.log('F2 analysis:', JSON.stringify(r2.files && r2.files.analysis && { ok: r2.files.analysis.ok, message: r2.files.analysis.message }));
check('F2 the choice and the analysis agree (split-plot by holder values, and it runs)', r2.ch.id === 'splitsex' && !!(r2.files && r2.files.analysis && r2.files.analysis.ok), r2);

// Finding 6: mice, both sexes, ask about sex, then one sex. Section 1 is locked in the built-in session, so Back cannot
// reach o_sex (checked); a session file without the lock could. The stored answer is changed in place instead.
const r6b = await walk('F6 back is blocked', 'mice', { g_data: 'plan', o_sex: 'both', o_differs: 'yes', q_sex: 'yes', q_second: 'no' }, { backAfter: { after: 'q_sex', to: 'o_sex', answer: 'female' }, quietBack: true });
console.log('F6 Back from after q_sex reaches o_sex:', r6b.backReached);
const r6 = await walk('F6 stale q_sex', 'mice', { g_data: 'plan', o_sex: 'both', o_differs: 'yes', q_sex: 'yes', q_second: 'no' }, { atEnd: () => { TrialPlayer.state().answers.o_sex = { id: 'female' }; } });
check('F6 a one-sex study has no sex question in the facts', r6.f.sexQ == null && r6.ch.factors === 'one', r6);

// Finding 7: mice, finished study, rooms "not sure"
const r7 = await walk('F7 place not sure', 'mice', { g_data: 'collected', o_differs: 'yes', s_place_done: 'ns' }, { watch: ['s_place_done'] });
console.log('F7 facts tied:', JSON.stringify(r7.f.tied), 'assumed:', JSON.stringify(r7.ch.assumed.filter(a => /sure|decided/i.test(a))));
check('F7 "not sure" on the room is not silent', r7.ch.id === null || r7.ch.assumed.some(a => /not sure/i.test(a)) || r7.ch.cautions.some(c => /not sure/i.test(c)), r7);
const r7p = await walk('F7 place not decided (plan)', 'mice', { g_data: 'plan', o_differs: 'yes', s_place: 'nd' });
check('F7 "not decided" on the room is not silent', r7p.ch.id === null || r7p.ch.assumed.some(a => /not decided/i.test(a)), r7p);

// The lot rule (job W, from the decision record check): lots shared by some of them get no test; every one gets each lot keeps it
const rl = await walk('lot split', 'mice', { g_data: 'plan', o_differs: 'yes', s_prep: 'yes', s_lot: 'week', s_lot_all: 'split' });
check('lot: the new screen is asked', rl.seen.includes('s_lot_all'), rl);
check('lot: shared by some of them, no test', rl.ch.id === null && /lot/.test(rl.ch.unsupported), rl);
const ra = await walk('lot all', 'mice', { g_data: 'plan', o_differs: 'yes', s_prep: 'yes', s_lot: 'week', s_lot_all: 'all' });
check('lot: every one gets each lot, a test', !!ra.ch.id, ra);
const rc = await walk('lot per cage, together, own portions', 'mice', { g_data: 'plan', o_differs: 'yes', o_together: 'together', o_reach: 'each', s_prep: 'yes', s_lot: 'own', x_s_lot: 'cant' });
check('lot per cage with mice together, each its own portion: no test', rc.ch.id === null, rc);
await browser.close();
console.log(problems.length ? `${problems.length} problem(s): ${problems.join('; ')}` : 'no problems');
process.exit(problems.length ? 1 : 0);

async function autoAct(page, id) {
  if (await page.$('[data-act=rec]')) { await page.click('[data-act=rec]'); const r = await page.$('.ans.recd'); if (r) { await r.click(); return; } }
  if (await page.$('[data-f=n]')) { const f = { '[data-f=n]': 24 }; if (await page.$('[data-f=nf]')) Object.assign(f, { '[data-f=nf]': 12, '[data-f=nm]': 12 }); if (await page.$('[data-f=line]')) f['[data-f=line]'] = 'test line'; if (await page.$('[data-f=age]')) f['[data-f=age]'] = 10; for (const [s, v] of Object.entries(f)) { await page.fill(s, String(v)); await page.dispatchEvent(s, 'input'); } }
  const fill = async (s, v) => { await page.fill(s, String(v)); await page.dispatchEvent(s, 'input'); };
  if (await page.$('[data-f=with]')) { await fill('[data-f=with]', 1); await fill('[data-f=without]', 1); return; }
  if (id === 'o_given' && await page.$('#t-in')) return fill('#t-in', 'the new programme');
  if (await page.$('#t-in')) return fill('#t-in', 'I want to know if it changes the first measure');
  if (await page.$('#n-in')) { await fill('#n-in', 8); if (await page.$('[data-unit]')) await page.click('[data-unit]'); return; }
  if (await page.$('[data-name]')) return fill("[data-name='0']", 'Ana');
  if (await page.$('[data-f]')) return;
  const opts = await page.$$('[data-opt]');
  const multi = /Tap all that apply/.test(await page.innerText('#main'));
  if (opts.length) { await opts[0].click(); if (multi && opts.length > 1) await (await page.$$('[data-opt]'))[1].click(); }
}
