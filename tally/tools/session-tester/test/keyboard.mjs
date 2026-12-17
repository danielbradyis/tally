// Keyboard only (job P, 11 November 2026): walks a whole session with the keyboard alone, from the participant code
// through a study, the usability scale and the last screen. No mouse clicks and no fills: only Tab, Shift+Tab, the
// arrow keys, Space, Enter and typed characters. On every screen it checks (WCAG 2.2 AA):
//   2.1.1 every answer is reached with Tab and chosen with Space or Enter; arrows move within a single-choice group;
//   2.4.3 a new screen puts the focus on its heading or first box, and a redraw keeps it where it was;
//   2.4.7 the focused element shows a ring (an outline of 2 px or more, or a changed border);
//   2.4.11 the focused element is not hidden behind the lower band;
//   4.1.2 every tile has a role, a name and a state (aria-checked or aria-pressed).
// Run from tally/: node tools/session-tester/test/keyboard.mjs [pack]   (builds the page first)
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const here = import.meta.dirname, pack = process.argv[2] || 'mice';
execFileSync(process.execPath, [resolve(here, '..', 'build.mjs')], { cwd: resolve(here, '..', '..', '..'), stdio: 'ignore' });
const browser = await chromium.launch();
const problems = [], seen = [];
for (const vp of [{ width: 1366, height: 689 }, { width: 390, height: 844 }]) {
  const page = await browser.newPage({ viewport: vp });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('file://' + (process.env.TRIAL_PAGE || resolve(here, '..', 'out', 'trial.html')));
  await page.evaluate(() => localStorage.clear()); await page.reload();
  const tag = `${vp.width}px`;
  const bad = m => problems.push(`${tag} ${m}`);
  const focused = () => page.evaluate(() => {
    const e = document.activeElement; if (!e || e === document.body) return null;
    const cs = getComputedStyle(e), r = e.getBoundingClientRect(), band = document.getElementById('band').getBoundingClientRect();
    return {
      tag: e.tagName, id: e.id, role: e.getAttribute('role'), act: e.dataset.act || '', text: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 50),
      state: e.getAttribute('aria-checked') ?? e.getAttribute('aria-pressed'), inMain: !!e.closest('#main'), inBand: !!e.closest('#band'),
      ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2,
      hidden: !e.closest('#band') && r.bottom > band.top + 1 && r.top < window.innerHeight,
    };
  });
  // Tab (forwards) until the focus is on an element matching sel; checks each stop on the way.
  async function tabTo(sel, what) {
    for (let i = 0; i < 120; i++) {
      if (await page.evaluate(s => { const e = document.activeElement; return !!e && e.matches(s); }, sel)) return true;
      await page.keyboard.press('Tab');
      const f = await focused();
      if (f && (f.inMain || f.inBand)) {
        if (!f.ring) bad(`${what}: no visible focus ring on ${f.tag} "${f.text}"`);
        if (f.hidden) bad(`${what}: focused ${f.tag} "${f.text}" is behind the lower band`);
        if (f.role && !f.text) bad(`${what}: ${f.role} with no name`);
        if (/radio|checkbox/.test(f.role || '') && f.state == null) bad(`${what}: ${f.role} "${f.text}" has no state`);
      }
    }
    bad(`${what}: Tab never reached ${sel}`); return false;
  }
  const at = () => page.evaluate(() => document.querySelector('#note').dataset.id);
  const has = s => page.$(s).then(Boolean);
  async function type(sel, v, what) { if (await tabTo(sel, what)) { await page.keyboard.press('Control+A'); await page.keyboard.type(String(v)); } }
  // The first screen: the code box has the focus already.
  if (!(await page.evaluate(() => document.activeElement && document.activeElement.id === 'p-code'))) bad('start: the code box does not have the focus');
  await page.keyboard.type('T01');
  await tabTo('[data-act=next]', 'start'); await page.keyboard.press('Enter');
  // The study chooser: tiles are buttons.
  if (await has('[data-pack]')) { await tabTo(`[data-pack="${pack}"]`, 'chooser'); await page.keyboard.press('Enter'); }
  let arrows = false, multiDone = false;
  for (let step = 0; step < 220; step++) {
    const id = await at(); if (vp.width === 1366) seen.push(id);
    const f0 = await focused();
    if (!f0 || !f0.inMain) bad(`${id}: the new screen did not put the focus on its heading or first box (${f0 ? f0.tag + ' ' + f0.text : 'none'})`);
    if (id === 'finish') break;
    if (id === 'sus') {
      for (let i = 1; i <= 10; i++) {
        await tabTo(`[data-sus="${i}"][tabindex="0"]`, `sus ${i}`);
        await page.keyboard.press('Space'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
        const v = await page.evaluate(n => { const e = document.activeElement; return e && e.dataset.sus === String(n) && e.getAttribute('aria-checked') === 'true' ? e.dataset.v : null; }, i);
        if (v !== '3') bad(`sus ${i}: Space then two right arrows gave ${v}, not 3 with the focus kept`);
      }
    } else if (await has('[data-f=n]') || await has('[data-f=nf]')) {
      if (await has('[data-f=n]')) await type('[data-f=n]', 24, id);
      if (await has('[data-f=nf]')) { await type('[data-f=nf]', 12, id); await type('[data-f=nm]', 12, id); }
      if (await has('[data-f=line]')) await type('[data-f=line]', 'test line', id);
      if (await has('[data-f=age]')) await type('[data-f=age]', 10, id);
    } else if (await has('[data-f=with]')) { await type('[data-f=with]', 1, id); await type('[data-f=without]', 1, id); }
    else if (await has('#t-in')) await type('#t-in', id === 'o_given' ? 'the new programme' : 'I want to know if it changes the first measure', id);
    else if (await has('#n-in')) {
      await type('#n-in', 8, id);
      if (await has('[data-unit]')) { await tabTo('[data-unit][tabindex="0"]', id); await page.keyboard.press('Space'); }
    } else if (await has('[data-name]')) await type("[data-name='0']", 'Ana', id);
    else if (await has('[role=radio][data-opt]')) {
      await tabTo('[role=radio][data-opt][tabindex="0"]', id); await page.keyboard.press('Space');
      const n = await page.$$eval('[role=radio][data-opt]', e => e.length);
      if (!arrows && n > 1) {
        // Arrows move and choose; the focus stays on the chosen tile after the redraw; Home goes back to the first.
        await page.keyboard.press('ArrowDown');
        const ok = await page.evaluate(() => { const e = document.activeElement, rs = [...document.querySelectorAll('[role=radio][data-opt]')]; return rs.indexOf(e) === 1 && e.getAttribute('aria-checked') === 'true' && rs.filter(r => r.tabIndex === 0).length === 1; });
        if (!ok) bad(`${id}: ArrowDown did not move to and choose the second answer`);
        await page.keyboard.press('Home');
        if (!(await page.evaluate(() => document.activeElement === document.querySelector('[role=radio][data-opt]') && document.activeElement.getAttribute('aria-checked') === 'true'))) bad(`${id}: Home did not go back to the first answer`);
        arrows = true;
      }
    } else if (await has('[role=checkbox][data-opt]')) {
      await tabTo('[role=checkbox][data-opt]', id); await page.keyboard.press('Space');
      if (!multiDone && (await page.$$('[role=checkbox][data-opt]')).length > 1) {
        await page.keyboard.press('Tab'); await page.keyboard.press('Space');
        const c = await page.$$eval('[role=checkbox][aria-checked=true]', e => e.length);
        if (c !== 2) bad(`${id}: Tab then Space did not tick a second answer (${c} ticked)`);
        multiDone = true;
      }
      if (!(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('role') === 'checkbox'))) bad(`${id}: the focus left the answer after Space`);
    } else if (await has('[data-opt]')) {
      await tabTo('[data-opt]', id); await page.keyboard.press('Enter');
      if ((await page.$eval('[data-opt]', e => e.getAttribute('aria-pressed'))) !== 'true') bad(`${id}: Enter did not press the answer`);
    }
    if (await has('.part')) { const t = await page.$$eval('.part', e => e.every(x => x.tabIndex === 0 && x.getAttribute('role') === 'button')); if (!t) bad(`${id}: summary sentences are not buttons in the Tab order`); }
    const before = id;
    if (!(await has('[data-act=next]:not([disabled])'))) { bad(`${id}: Next is not enabled after the keyboard answer`); break; }
    await tabTo('[data-act=next]:not([disabled])', id); await page.keyboard.press('Enter');
    if ((await at()) === before) { bad(`${id}: Enter on Next did not move on`); break; }
  }
  if ((await at()) !== 'finish') bad(`did not reach the last screen (stopped at ${await at()})`);
  if (errors.length) bad('script errors: ' + errors.join('; '));
  await page.close();
}
await browser.close();
console.log(`${pack}: ${seen.length} screens by keyboard only, at 1366 and 390 px wide`);
if (problems.length) { console.log(problems.join('\n')); process.exit(1); }
console.log('no problems');
