// How a walk answers the question flow, for the parity check (question-flow-parity.mjs) and the screens test.
// The way of answering is the tester's own (tools/session-tester/test/walk.mjs): a screen the script does not name is
// answered like a plain user (the recommended answer where there is one, else the first; typical numbers).
export const flat = s => String(s || '').replace(/\s+/g, ' ').trim();
export async function autoAct(page, id) {   // tools/session-tester/test/walk.mjs, autoAct
  if (await page.$('#main [data-act=rec]')) { await page.click('#main [data-act=rec]'); const r = await page.$('#main .ans.recd'); if (r) { await r.click(); return {}; } }
  if (await page.$('[data-f=n], [data-f=nf]')) { const N = 24, f = {}; if (await page.$('[data-f=n]')) f['[data-f=n]'] = N; if (await page.$('[data-f=nf]')) Object.assign(f, { '[data-f=nf]': Math.ceil(N / 2), '[data-f=nm]': Math.floor(N / 2) }); if (await page.$('[data-f=line]')) f['[data-f=line]'] = 'test line'; return { fill: f }; }
  if (id === 'o_given' && await page.$('#t-in')) return { fill: { '#t-in': 'the new programme' } };
  if (await page.$('[data-f=with]')) return { fill: { '[data-f=with]': 1, '[data-f=without]': 1 } };
  if (await page.$('#t-in')) return { fill: { '#t-in': 'I want to know if it changes the first measure' } };
  if (await page.$('#n-in')) return (await page.$('#main [data-unit]')) ? { fill: { '#n-in': 8 }, tap: '#main [data-unit]' } : { fill: { '#n-in': 8 } };
  if (await page.$('[data-name]')) return { fill: { "[data-name='0']": 'Ana' } };
  const opts = await page.$$('#main [data-opt]');
  const multi = /Tap all that apply/.test(await page.$eval('#main', e => e.textContent));
  if (opts.length) { await opts[0].click(); if (multi && opts.length > 1) await (await page.$$('#main [data-opt]'))[1].click(); }
  if (opts.length && !multi && await page.$('[data-typein]') && !(await page.$('#main [data-act=next]:not([disabled])'))) { await page.fill('[data-typein]', '3'); await page.dispatchEvent('[data-typein]', 'input'); }
  return {};
}
export async function play(page, plan) {
  const out = [];
  for (let step = 0; step < 220; step++) {
    const id = await page.evaluate(() => document.querySelector('#note').dataset.id);
    const rec = await page.evaluate(() => ({ text: document.querySelector('#main').textContent, opts: [...document.querySelectorAll('#main [data-opt]')].map(e => e.dataset.opt), boxes: [...document.querySelectorAll('#main input, #main [data-unit], #main [data-fpill], #main [data-funit], #main [data-flag], #main [data-nd], #main [data-act]')].map(e => e.id || [e.dataset.f, e.dataset.unit, e.dataset.fpill, e.dataset.v, e.dataset.funit, e.dataset.u, e.dataset.flag, e.dataset.nd, e.dataset.act, e.dataset.name, e.dataset.typein, e.dataset.typed].filter(x => x != null).join(':')) }));
    out.push({ id, text: flat(rec.text), opts: rec.opts.join(' '), boxes: rec.boxes.join(' ') });
    if (id === 'end') break;
    try {
    let act = plan[id];
    // a script written for an older screen (a box that is no longer there) is answered like a plain user instead, on both pages alike
    if (act) for (const sel of Object.keys(act.fill || {}).concat([].concat(act.tap || []))) if (!(await page.$(sel))) { act = null; break; }
    if (!act) act = await autoAct(page, id);
    if (act && act.rec) await page.click('#main [data-act=rec]');
    if (act && act.fill) for (const [sel, v] of Object.entries(act.fill)) { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'input'); }
    if (act && act.tap) for (const sel of [].concat(act.tap)) await page.click(sel);
    if (act && act.fill2) for (const [sel, v] of Object.entries(act.fill2)) { await page.fill(sel, String(v)); await page.dispatchEvent(sel, 'input'); }
    const next = await page.$('#main [data-act=next]:not([disabled])');
    if (next) await next.click(); else if (await page.$('#main [data-act=skip]')) await page.click('#main [data-act=skip]'); else { out.push({ id: id + ' STUCK' }); break; }
    // a script step the tester page cannot play either (a box that screen no longer has): the walk stops there on both pages
    } catch (e) { out.push({ id: id + ' STOPPED: ' + String(e).split('\n')[0] }); break; }
  }
  const end = await page.evaluate(() => { let choice = null; try { const c = TrialChoice.choose(TrialPlayer.outsideFacts()); choice = { id: c.id, label: c.label, name: c.name, unsupported: c.unsupported, k: c.k }; } catch (e) { choice = 'error: ' + e; } return { answers: TrialPlayer.state().answers, choice }; });
  return { screens: out, end: JSON.stringify(end) };
}
