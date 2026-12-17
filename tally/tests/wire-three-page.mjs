// The wire-three job's page driver (5 Dec 2026): opens one of tests/wire-three-data.mjs's sheets in the built Tally.html,
// labels it as the right panel would, sets the question flow's choice, opens the Result page, runs the test and reads
// what the page shows. Used by the wire-*.test.mjs files and for the job's pictures. MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
export let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const quote = v => (/[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
const csvOf = c => [c.cols.map(x => quote(x.name)).join(',')].concat(c.cols[0].cells.map((_, r) => c.cols.map(x => quote(x.cells[r])).join(','))).join('\n') + '\n';

/* -> { pick, after, result, details, errors, alert, figure }: the text of the list page, of the page after Run test, and of All the details */
export async function openResult(b, c, { shot = '', labels = null, scale = 1, reportShot = '', height = 900, hook = null } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1366, height }, deviceScaleFactor: scale }), p = await ctx.newPage(), errors = [];
  p.on('pageerror', e => errors.push(String(e))); p.on('dialog', d => d.accept());
  await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
  await p.setInputFiles('#fileIn', { name: c.id + '.csv', mimeType: 'text/csv', buffer: Buffer.from(csvOf(c)) });
  await p.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 20000 });
  await p.evaluate(() => document.querySelector('#rpanel [data-act="confirm"]')?.click());
  await p.evaluate(a => { const t = TallyApp.table(); t.meta.labels = a.labels || { cols: a.roles, sheet: a.sheet || { layout: 'long', differs: 'given', together: false } };
    a.units.forEach((u, j) => { if (u) t.meta.cols[j].unit = u; }); TallyApp.changed();
    const an = TallyProjects.project().plan.answers; an.groups = a.order; an.measure = '';
    an.flow = { rows: [['Test', a.id]], choice: Object.assign({ id: a.id, name: TrialChoice.TEST_NAMES[a.id], factors: 'one', k: a.order.length || 1 }, a.choice) };
    TallyProjects.save(); TallyApp.show('plan'); }, { id: c.id, roles: c.roles, sheet: c.sheet || null, labels, order: c.order, choice: c.choice, units: c.cols.map(x => (/\(([^)]*)\)\s*$/.exec(x.name) || ['', ''])[1]) });
  await p.evaluate(() => TallyApp.show('result'));
  await p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
  const pick = await p.evaluate(() => document.querySelector('#result').innerText);
  if (shot) await p.screenshot({ path: shot.replace(/\.png$/, '-list.png'), fullPage: true });
  let after = '', details = '', alert = '';
  /* wait for the list, then click by locator: an element handle goes stale when the page redraws the list (flaky under load; review 6 Dec 2026) */
  const row = await p.waitForSelector('#result .trow', { timeout: 10000 }).then(() => true).catch(() => false);
  if (row) {
    await p.locator('#result .trow').first().click();
    const btn = await p.waitForSelector('#result .btn.primary', { timeout: 10000 }).then(() => true).catch(() => false);
    if (btn) {
      await p.locator('#result .btn.primary').click();
      await p.waitForFunction(() => document.querySelector('#result .rcols') || (document.querySelector('#result [role=alert]') || {}).textContent || document.querySelector('#result .why, #result .warnline'), null, { timeout: 60000 }).catch(() => {});
      await p.evaluate(() => { const m = document.getElementById('msg'); if (m) m.hidden = true; });
      alert = await p.evaluate(() => (document.querySelector('#result [role=alert]') || {}).textContent || '');
      after = await p.evaluate(() => document.querySelector('#result').innerText);
      if (shot) await p.screenshot({ path: shot, fullPage: true });
      const more = await p.$("#result details.alld > summary");
      if (more) { await more.click(); details = await p.evaluate(() => document.querySelector('#result').innerText); }
    }
  }
  const figure = await p.evaluate(() => { const f = document.querySelector('#result .rfig'); return f ? { svgs: f.querySelectorAll('svg').length, caption: (f.querySelector('figcaption') || {}).textContent || '', error: (f.querySelector('.qerr') || {}).textContent || '' } : null; });
  const result = await p.evaluate(() => JSON.parse(JSON.stringify((TallyProjects.project() || {}).result || null)));
  /* the Report page after the run, for a picture (job share-figure-build) */
  let report = '';
  if (reportShot) { await p.evaluate(() => TallyApp.show('report')); await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.length > 200 && !/Working…/.test(r.innerText); }, null, { timeout: 30000 }).catch(() => {});
    report = await p.evaluate(() => (document.querySelector('#report') || {}).innerText || ''); await p.screenshot({ path: reportShot, fullPage: true }); }
  if (hook) await hook(p);
  await ctx.close();
  return { pick, after, details, result, errors, alert, figure, report };
}

/* the checks' shared helpers: a number as the page writes it, P as the engine shows it (two significant digits), and "the text holds s" */
export const num = (v, d) => { const t = v.toFixed(d); return (/^-0\.?0*$/.test(t) ? t.slice(1) : t).replace('-', '\u2212'); };
export const sig2 = p => String(Number(p.toPrecision(2)));
/* a P in a sentence after "P ": below 0.001 "< 0.001 (0.00032)", square inside brackets (job figure-words, 6 Dec 2026; Daniel 5 Dec 2026: "you can give the
   < 0.001 in the main and the actual number in brackets"); below 0.0001 in powers of ten. */
/* the Result page's main line (wording job, 7 Dec 2026): "< 0.001" alone, the exact value is in All the details */
export const sayPP = p => (p >= 0.001 ? '= ' + sig2(p) : '< 0.001');
const SUP_ = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
export const sayP = (p, inner) => (p >= 0.001 ? '= ' + sig2(p) : `< 0.001 ${inner ? '[' : '('}${p >= 1e-4 ? sig2(p) : (([m, e]) => `${m} × 10${String(Number(e)).replace(/./g, c => SUP_[c])}`)(p.toExponential(1).split('e'))}${inner ? ']' : ')'}`);
/* a count at the start of a sentence in words ("don't start sentences with numbers") */
const W1_ = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'], W10_ = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
export const nStart = n => { if (n > 99) return 'In total, ' + n; const w = n < 20 ? W1_[n] : W10_[Math.floor(n / 10)] + (n % 10 ? '-' + W1_[n % 10] : ''); return w.charAt(0).toUpperCase() + w.slice(1); };
export const ratio = v => (v !== 0 && Math.abs(v) < 0.1 ? String(Number(v.toPrecision(2))) : num(v, 2));
export const says = (assert, text, s, what) => assert.ok(text.replace(/\s+/g, ' ').includes(s.replace(/\s+/g, ' ')), what + ' should hold "' + s + '": ' + text.replace(/\s+/g, ' ').slice(0, 900));
/* Holm (1979) over the planned family, from the references' own P values */
export const holm = ps => { const o = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]), out = []; let run = 0; o.forEach(([p, i], r) => { run = Math.max(run, Math.min(1, (ps.length - r) * p)); out[i] = run; }); return out; };
