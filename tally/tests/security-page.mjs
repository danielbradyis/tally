// Tally page security, in a real browser (tally/docs/2026-11-12 Tally page security check.md): opens the
// report's hostile files in the built Tally.html through the file box, checks what the user is told, the
// cleaning of chart markup, damaged stored values, the paste limit, and that the content security policy
// blocks nothing Tally itself does (every step of tests/page.mjs runs under it).
// Needs Playwright with Chromium (present in cloud sessions). From tally/:
//   node build.mjs && node tests/security-page.mjs
// Ends "PASSED n / n" or lists the failures; exits non-zero on any failure. MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), pageUrl = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tally-hostile-'));
const put = (name, data) => { const p = path.join(dir, name); fs.writeFileSync(p, data); return p; };

const files = {
  manyrows: put('manyrows.csv', 'id,value\n' + Array.from({ length: 300000 }, (_, i) => `${i},${i % 97}`).join('\n')),
  widecols: put('widecols.csv', Array.from({ length: 20000 }, (_, j) => 'c' + j).join(',') + '\n'),
  commas: put('commas.csv', ','.repeat(5e6)),
  xss: put('xss.csv', '"<img src=x onerror=alert(1)>","<svg onload=alert(2)>","</text><script>alert(3)</script>"\n1,2,3\n4,5,6\n7,8,9\n'),
  utf16: put('utf16.csv', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('name,dose\nCafé,1.5\nTé,2\n', 'utf16le')])),
  latin1: put('latin1.csv', Buffer.from('name,dose\nCafé,1.5\nTé,2\n', 'latin1')),
  quote: put('quote.csv', 'a,b\n1,"unterminated\n2,3\n'),
  nul: put('nul.csv', 'a,b\n1\u0000,2\n3,4\u0000\n'),
  quotes: put('quotes.csv', '"'.repeat(200000)),
  formulas: put('formulas.csv', 'name,value\n=HYPERLINK("http://x"),1\n+cmd|calc,2\n@SUM(A1),3\n\tlead,4\n-2,5\n'),
};

const results = [], check = (cond, what, extra = '') => results.push((cond ? 'PASS ' : 'FAIL ') + what + (cond ? '' : ' ' + extra));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [], dialogs = [];
page.on('pageerror', e => errors.push(String(e.message || e)));
page.on('dialog', d => { if (d.type() !== 'confirm') dialogs.push(d.message()); d.accept(); });
await page.addInitScript(() => {
  window.__csp = [];
  document.addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective}: ${e.blockedURI} ${e.sample || ''}`));
});
await page.goto(pageUrl); await page.waitForFunction(() => !!window.TallyApp);

async function open(name) {
  await page.evaluate(() => { const m = document.getElementById('msg'); m.hidden = true; m.textContent = ''; });
  await page.setInputFiles('#fileIn', files[name]);
  await page.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 60000 });
  return page.evaluate(() => { const t = window.TallyApp.table(); return { msg: document.getElementById('msg').textContent, kind: document.getElementById('msg').className, rows: t && t.rows, cols: t && t.cols.length }; });
}

let r = await open('manyrows');
check(r.rows === 300000 && r.cols === 2 && /^Opened manyrows\.csv: 300,000 rows, 2 columns\./.test(r.msg), 'finding 1: 300,000 rows open and the user is told', JSON.stringify(r));
r = await open('widecols');
check(r.kind === 'msg-error' && r.msg === 'Could not open widecols.csv: it has more than 16,384 columns, the most a Tally table can hold.' && r.rows === 300000, 'finding 3: 20,000 columns refused in plain words, table kept', JSON.stringify(r));
r = await open('commas');
check(r.kind === 'msg-error' && /more than 16,384 columns/.test(r.msg), 'finding 3: a 5 MB line of commas refused', JSON.stringify(r));
r = await open('xss');
const dom = await page.evaluate(() => document.querySelectorAll('#data img, #data script, #data svg [onload], [onerror]').length);
check(r.cols === 3 && dom === 0 && !dialogs.length, 'xss.csv: names shown as text, nothing runs', JSON.stringify({ r, dom, dialogs }));
r = await open('utf16');
let first = await page.evaluate(() => window.TallyApp.table().cols[0].cells[0]);
check(first === 'Café' && r.kind === 'msg-warn' && /saved as UTF-16 text/.test(r.msg), 'finding 6: UTF-16 read correctly, with a warning', JSON.stringify({ r, first }));
r = await open('latin1');
first = await page.evaluate(() => window.TallyApp.table().cols[0].cells[0]);
check(first === 'Café' && r.kind === 'msg-warn' && /not saved as UTF-8 text/.test(r.msg), 'finding 6: non-UTF-8 read as Windows text, with a warning', JSON.stringify({ r, first }));
for (const n of ['quote', 'nul', 'quotes']) { r = await open(n); check(/^Opened |has no table/.test(r.msg), `${n}.csv opens without error`, JSON.stringify(r)); }
r = await open('formulas');
const saved = await page.evaluate(() => window.TallyData.tableToText(window.TallyApp.table()));
check(/'=HYPERLINK/.test(saved) && /'\+cmd/.test(saved) && /'@SUM/.test(saved) && /'\tlead/.test(saved) && /\r\n-2,5/.test(saved), 'formulas neutralised on save, -2 kept');

/* finding 3, paste: a paste that would make the table too wide is refused */
r = await page.evaluate(() => { window.Grid.paste(Array.from({ length: 20000 }, () => 'x').join('\t')); return { msg: document.getElementById('msg').textContent, cols: window.TallyApp.table().cols.length }; });
check(r.cols === 2 && r.msg === 'Could not paste: it has more than 16,384 columns, the most a Tally table can hold.', 'finding 3: paste limit, in plain words', JSON.stringify(r));

/* finding 4: the second guard removes anything that could run, and keeps the suite logos */
r = await page.evaluate(() => {
  const n = window.UI.el('div', { svg: '<svg><script>window.__ran=1</script><circle onload="window.__ran=2" r="3"/><a href="javascript:alert(1)"><text>x</text></a><foreignObject><img src=x onerror="window.__ran=3"></foreignObject><use href="http://x/y.svg#a"/><rect fill="url(#c)"/></svg>' });
  const logo = window.UI.el('div', { svg: '<img src="data:image/png;base64,iVBORw0KGgo=" alt="">' });
  return { html: n.innerHTML, ran: window.__ran || 0, logo: logo.innerHTML };
});
check(r.ran === 0 && !/script|onload|onerror|javascript|foreignObject|<a|<use/i.test(r.html) && /<circle r="3"/.test(r.html) && /fill="url\(#c\)"/.test(r.html) && /<img src="data:image\/png/.test(r.logo), 'finding 4: chart markup cleaned at the page', JSON.stringify(r));

/* every page check runs under the policy (drag and key steps are left to tests/drive.mjs) */
const steps = (await import(pathToFileURL(path.join(here, 'page.mjs')).href)).default;
let ran = 0;
for (const s of steps) if (s.js) { try { await page.evaluate(s.js); ran++; } catch { /* functional results are checked by drive.mjs */ } if (s.wait) await page.waitForTimeout(s.wait); }
const csp = await page.evaluate(() => window.__csp);
check(ran > 30 && csp.length === 0, `finding 2: ${ran} page steps ran with no policy violation`, JSON.stringify(csp.slice(0, 5)));
/* code added at run time (as an injection would be) must not run: a new inline script and a string timer */
r = await page.evaluate(() => new Promise(done => {
  const sc = document.createElement('script'); sc.textContent = 'window.__inj = 1'; document.head.append(sc);
  try { setTimeout('window.__timer = 1', 0); } catch { /* blocked outright */ }
  setTimeout(() => done({ inj: window.__inj || 0, timer: window.__timer || 0, csp: window.__csp.length }), 200);
}));
check(r.inj === 0 && r.timer === 0 && r.csp >= 2, 'finding 2: an injected script and a string timer are blocked', JSON.stringify(r));

/* finding 5: damaged stored values are dropped, never trusted */
await page.evaluate(() => { localStorage.setItem('tally.prefs', '{"theme":{"x":1},"recent":[{"path":5,"name":"a"},"x",null,{"path":"C:/a.csv","name":"a.csv"}]}'); localStorage.setItem('tally.recovery', '{"name":"t","csv":5,"at":"soon"}'); });
const before = errors.length;
await page.reload(); await page.waitForFunction(() => !!window.TallyApp);
r = await page.evaluate(() => ({ start: !document.getElementById('start').hidden, banner: !!document.querySelector('#start .msg'), theme: document.documentElement.dataset.theme }));
check(errors.length === before && r.start && !r.banner && r.theme === 'light', 'finding 5: damaged recovery and settings are ignored', JSON.stringify({ r, errors: errors.slice(before) }));
await page.evaluate(() => localStorage.setItem('tally.recovery', JSON.stringify({ name: 'kept', path: null, csv: 'a,b\n1,2\n', at: Date.now() })));
await page.reload(); await page.waitForFunction(() => !!window.TallyApp);
check(await page.evaluate(() => !!document.querySelector('#start .msg') && document.querySelector('#start .msg').textContent.includes('kept')), 'finding 5: a sound recovery is still offered');

check(!errors.length, 'no uncaught page errors', JSON.stringify(errors.slice(0, 5)));
await browser.close();
fs.rmSync(dir, { recursive: true, force: true });
const fails = results.filter(x => x.startsWith('FAIL'));
console.log(results.join('\n'));
console.log(fails.length ? `FAILED ${fails.length}` : `PASSED ${results.length} / ${results.length}`);
process.exit(fails.length ? 1 : 0);
