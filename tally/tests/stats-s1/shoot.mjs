// Screenshots of the stats page beside each agreed picture (index key stats-screens), one PNG per screen in tally/docs/jobs/tally-s1/.
// Same layout as tools/design-check/shoot-vs-design.mjs (which only loads a URL); this drives the page into each screen first.
// Usage, in the repository root: node tally/tests/stats-s1/shoot.mjs [screen ...]   (needs Playwright; build first: node tally/build-stats.mjs)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findDesignPicture, readIndex } from '../../../tools/design-check/shoot-vs-design.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..');
const PAGE = path.join(ROOT, 'tally/Tally-stats.html'), OUT = path.join(ROOT, 'tally/docs/jobs/tally-s1');
const { chromium } = createRequire(import.meta.url)('playwright');
const csv = fs.readFileSync(path.join(ROOT, 'tally/source/stats/examples/silkworm.csv'), 'utf8');
const meta = { 'Batch': { what: 'repeat', holds: 'group' }, 'Tray': { what: 'group in batch', holds: 'group' }, 'Animal code': { what: 'larva', holds: 'code' }, 'Diet': { what: 'diet given', holds: 'group' }, 'Cocoon weight': { what: 'weight of the cocoon', unit: 'g', holds: 'measure' }, 'Silk shell weight': { what: 'weight of the silk shell', unit: 'g', holds: 'measure' } };
const hCsv = ['Animal code,Sex,Diet,Silk shell weight'].concat(csv.trim().split('\n').slice(1, 17).map((l, i) => { const f = l.split(','); return [f[2], i % 2 ? 'male' : 'female', f[3], f[5]].join(','); })).join('\n');
const hMeta = { 'Animal code': { what: 'larva', holds: 'code' }, 'Sex': { what: 'female, male', holds: 'sex' }, 'Diet': { what: 'diet given', holds: 'group' }, 'Silk shell weight': { what: 'weight of the silk shell', unit: 'g', holds: 'measure' } };
const blankCsv = csv.replace('B1,T2,W11,Blend,1.703,0.263', 'B1,T2,W11,Blend,,0.263');
const load = (p, text, m) => p.evaluate(([t, mm]) => window.TS.app.loadText(t, 'Silkworm diets', { route: 'Diets side by side', meta: mm }), [text, m]);
const cell = (p, r, c) => p.locator(`td[data-r="${r}"][data-c="${c}"]`);
const head = (p, c, line = 'name') => p.locator(`th.hc[data-c="${c}"][data-line="${line}"]`);

const scenes = {
  '00-start': async p => {},
  '01-empty': async p => { await p.locator('.float.live').first().click(); },
  '01b-mark-data': async p => { await load(p, csv, meta); await head(p, 5).click({ button: 'right' }); await p.getByText('Rename', { exact: true }).click(); },
  '02-sheet-annotated': async p => { await load(p, csv, meta); await p.getByText('Cell by cell').click(); for (const r of [1, 4, 7, 10]) await cell(p, r, 5).click(); },
  '02h-header-row': async p => { await load(p, hCsv, hMeta); },
  '02i-header-hidden': async p => { await load(p, hCsv, hMeta); await head(p, 1, 'what').click({ button: 'right' }); },
  '03-cell-menu': async p => { await load(p, csv, meta); await p.getByText('Block', { exact: true }).click(); await cell(p, 0, 2).click(); await cell(p, 5, 2).click({ modifiers: ['Shift'] }); await cell(p, 3, 2).click({ button: 'right' }); },
  '03b-blank-cell': async p => { await load(p, blankCsv, meta); await cell(p, 10, 4).click(); await cell(p, 10, 4).click({ button: 'right' }); },
  '03c-column-menu': async p => { await load(p, csv, meta); await head(p, 1).click({ button: 'right' }); }
};

const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(scenes);
const idx = readIndex();
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch();
try {
  for (const name of want) {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(pathToFileURL(PAGE).href);
    await scenes[name](p);
    await p.evaluate(() => document.fonts && document.fonts.ready);
    await p.waitForTimeout(150);
    const shot = (await p.screenshot()).toString('base64'); await p.close();
    let design; try { design = findDesignPicture(idx, 'stats-screens', name); } catch (e) { design = path.join(ROOT, 'tally/docs/design/tally-stats-screens-2026-11-19/screens-v2', name + '.png'); } /* the tool refuses a name that also sits in review/; the agreed picture is the one in screens-v2/ */
    const img = (src, label) => `<figure><figcaption>${label}</figcaption><img src="${src}"></figure>`;
    const html = '<style>body{margin:0;background:#888;display:flex;gap:10px;padding:10px;font:14px sans-serif}figure{margin:0;width:1440px}figcaption{color:#fff;margin-bottom:4px}img{width:1440px;display:block}</style>'
      + img('data:image/png;base64,' + shot, 'Build: ' + name) + img('data:image/png;base64,' + fs.readFileSync(design).toString('base64'), 'Design: ' + path.relative(ROOT, design));
    const out = path.join(OUT, name + '.png');
    for (const k of [1, 0.75, 0.55, 0.4, 0.3]) {
      const c = await b.newPage({ viewport: { width: Math.round(2890 * k), height: Math.round(960 * k) } });
      await c.setContent(html.replace('<style>', `<style>body{zoom:${k}}`)); await c.screenshot({ path: out, fullPage: true }); await c.close();
      if (fs.statSync(out).size <= 300 * 1024) break;
    }
    console.log(name, errs.length ? 'ERRORS ' + errs.join(' | ') : 'ok', fs.statSync(out).size >> 10, 'KB');
  }
} finally { await b.close(); }
