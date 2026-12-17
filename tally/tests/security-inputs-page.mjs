// Tally, adversarial input checks in a real browser (19 November 2026); the engine-level ones are in
// tests/security-inputs.test.mjs. Attacks the built Tally.html through the file box, the Analyse wizard, the
// figure exports, the clipboard and the values kept in localStorage.
// Each line ends PASS (Tally withstood the attack), XFAIL (the attack SUCCEEDS today: an open finding, with
// file:line and a one-line fix) or FAIL (a check that used to pass now fails) or FIXED (an open finding no longer
// reproduces: move it to PASS). Exits non-zero only on FAIL or FIXED.
// Needs Playwright with Chromium. From tally/:  node build.mjs && node tests/security-inputs-page.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), pageUrl = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const results = [];
const pass = (cond, what, extra = '') => results.push((cond ? 'PASS  ' : 'FAIL  ') + what + (cond ? '' : ' ' + extra));
/* an open finding: withstood is false today */
const open = (withstood, what, fix) => results.push((withstood ? 'FIXED ' : 'XFAIL ') + what + (withstood ? '' : '\n        ' + fix));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
let errors = []; const alerts = [];
page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 160)));
page.on('dialog', d => { if (d.type() === 'alert') alerts.push(d.message()); d.accept(); });
await page.addInitScript(() => {
  window.__dl = []; const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (this.hasAttribute('download')) { window.__dl.push(this.download); return; } return click.call(this); };
  window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective}: ${e.blockedURI}`));
});
const load = async () => { await page.goto(pageUrl); await page.waitForFunction(() => !!window.TallyApp); };
await load();
const openAs = async (name, text) => {
  await page.evaluate(() => { const m = document.getElementById('msg'); m.hidden = true; m.textContent = ''; });
  await page.setInputFiles('#fileIn', { name, mimeType: 'text/csv', buffer: Buffer.from(text) });
  await page.waitForFunction(() => !document.getElementById('msg').hidden, null, { timeout: 60000 });
  return page.evaluate(() => document.getElementById('msg').textContent);
};
const compare = { question: 'compare', design: 'independent', layout: 'long', value: 1, group: 0, kind: 'continuous', growth: 'no', focus: 'means', ownRows: true, levels: null, chosen: null, filters: [] };

/* ---------- (4) the name offered when a table is saved ---------- */
const saved = {};
for (const n of ['CON.csv', 'NUL.tsv', 'LPT1.foo.csv', '../../etc/passwd.csv', '..\\..\\x.csv', 'a:b*c?.csv', 'a'.repeat(300) + '.csv', 'a\nb.csv', 'a\u0001b.csv', 'report\u202Efdp.csv', 'x. .csv']) {
  await openAs(n, 'a,b\n1,2\n');
  await page.evaluate(() => { window.__dl = []; });
  await page.keyboard.press('Control+s'); await page.waitForTimeout(60);
  saved[n] = (await page.evaluate(() => window.__dl))[0] || '';
}
pass(Object.values(saved).every(s => !/[\\/:*?"<>|]/.test(s)), 'file name: path separators and Windows-forbidden characters are replaced', JSON.stringify(saved).slice(0, 200));
pass(!/^(con|nul|lpt1)(\.|$)/i.test(saved['CON.csv']) && !/^(con|nul|lpt1)(\.|$)/i.test(saved['NUL.tsv']) && !/^(con|nul|lpt1)(\.|$)/i.test(saved['LPT1.foo.csv']),
  'file name: a table called CON, NUL or LPT1 is offered for saving under that reserved Windows name',
  'app.js:188 (and src-tauri/src/lib.rs:228 save_dialog): Fix: prefix "_" when the name before the first dot is CON, PRN, AUX, NUL, COM1-9 or LPT1-9.');
pass(Object.values(saved).every(s => !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s)) && Object.values(saved).every(s => s.length <= 200) && !/[. ]\.csv$/.test(saved['x. .csv']),
  'file name: control characters, a right-to-left override, a 300-character name and a trailing dot or space reach the suggested name',
  'app.js:188: the replace covers only <>:"/\\|?*. Fix: also replace control and bidirectional-override characters, trim trailing dots and spaces, and cut the name to about 120 characters.');

/* ---------- (3) hostile names through the Analyse wizard, (4) the exported figure ---------- */
const run = async groups => {
  let csv = '"grp<svg onload=alert(9)>","val</title><script>alert(8)</script>"\n';
  groups.forEach((g, gi) => { for (let i = 0; i < 6; i++) csv += '"' + g.replace(/"/g, '""') + '",' + (gi * 3 + i + (i % 2) * 0.5) + '\n'; });
  await openAs('hostile.csv', csv);
  return page.evaluate(async st => {
    const caught = []; window.TallyApp.saveFile = (n, d) => caught.push(d); window.TallyApp.savePng = (n, d) => caught.push(d); window.TallyApp.copy = () => {};
    const W = window.Wizard; Object.assign(W.state, st); let thrown = null; try { W.render(); } catch (e) { thrown = String(e.message); }
    document.getElementById('analyse').hidden = false; await new Promise(r => setTimeout(r, 250));
    const A = document.getElementById('analyse');
    for (const b of [...A.querySelectorAll('button')]) if (/SVG|PNG/.test(b.textContent)) b.click();
    await new Promise(r => setTimeout(r, 80));
    const svgs = caught.filter(c => typeof c === 'string' && c.startsWith('<svg'));
    return { thrown, exports: svgs.length, wellFormed: svgs.every(s => !new DOMParser().parseFromString(s, 'image/svg+xml').querySelector('parsererror')), remote: svgs.some(s => /(href|src)\s*=\s*"(?!#)|url\(\s*(?!#)/i.test(s.replace(/>[^<]*</g, '><'))),
      injected: A.querySelectorAll('img, script, iframe, a[href], [onload], [onerror], [style*="url"]').length, figures: A.querySelectorAll('svg').length, nan: [...A.querySelectorAll('svg')].some(s => /NaN|Infinity/.test(s.outerHTML)), text: A.innerText, polluted: Object.keys({}).length + Object.keys(Object.prototype).length };
  }, compare);
};
let r = await run(['<img src=x onerror=alert(1)>', '"></text><script>alert(1)</script>', 'x" style="background:url(http://evil.example/x)', 'javascript:alert(1)']);
pass(r.injected === 0 && !alerts.length && r.exports === 3 && r.wellFormed && !r.remote && r.figures > 0 && !r.thrown, 'HTML, SVG, CSS and javascript: text in column and group names stays text in the wizard and in the exported figure', JSON.stringify({ ...r, text: undefined }));
r = await run(['__proto__', 'constructor', 'toString', 'hasOwnProperty']);
pass(r.polluted === 0 && !r.thrown && r.figures > 0 && /__proto__/.test(r.text) && /constructor/.test(r.text) && r.wellFormed, 'groups named __proto__, constructor, toString are analysed as ordinary groups', JSON.stringify({ ...r, text: undefined }));
r = await run(['A\u0001B', 'ok']);
pass(r.exports === 3 && r.wellFormed, 'figure export: one control character in a group name makes "Save figure as SVG" write a file that is not well-formed XML, and both PNG exports fail',
  'charts.js:12 esc: Fix: drop the characters XML 1.0 forbids, as figures/core.js:38 already does.');

/* extreme values from a file */
const extreme = async vals => { let csv = 'grp,val\n'; for (const g of ['a', 'b']) vals.forEach((v, i) => { csv += g + ',' + (g === 'b' ? String(i + 1) : v) + '\n'; }); await openAs('x.csv', csv); return page.evaluate(async st => { const W = window.Wizard; Object.assign(W.state, st); let thrown = null; try { W.render(); } catch (e) { thrown = String(e.message); } await new Promise(r => setTimeout(r, 200)); const A = document.getElementById('analyse'); return { thrown, nan: [...A.querySelectorAll('svg')].some(s => /NaN|Infinity/.test(s.outerHTML)) || /\bNaN\b/.test(A.innerText) }; }, compare); };
const ex = { huge: await extreme(['1e308', '-1e308', '1e308', '5e307', '-5e307', '1']), ids: await extreme(['9007199254740993', '9007199254740992', '9007199254740994', '9007199254740995', '9007199254740996', '9007199254740997']), tiny: await extreme(['5e-324', '1e-320', '0', '2e-322', '4e-323', '1e-321']) };
pass(Object.values(ex).every(x => !x.thrown && !x.nan), `extreme but valid numbers in a file break the Analyse view: ${JSON.stringify(ex)}`,
  'charts.js scales, wizard.js render, stats.js:318: Fix: refuse non-finite ranges and results with a plain message; wrap the wizard\'s render so one failure cannot leave the view half-drawn.');

/* ---------- (1) the clipboard ---------- */
await openAs('f.csv', 'name,v\n=HYPERLINK("http://x"),1\n+cmd|calc,2\n"a\tb",3\n-3.2,4\n');
const clip = await page.evaluate(() => { document.getElementById('data').hidden = false; const w = document.querySelector('.gwrap'), dt = new DataTransfer(); w.focus(); w.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true })); w.dispatchEvent(new ClipboardEvent('copy', { clipboardData: dt, bubbles: true, cancelable: true })); return dt.getData('text/plain'); });
pass(!/(^|\t|\n)[=+@]/.test(clip) && clip.split('\r\n').includes('-3.2\t4') && clip.split('\r\n').every(l => l.split('\t').length === 2 || /"/.test(l)), `copying cells puts formulas on the clipboard as they are, and a tab inside a cell shifts the columns: ${JSON.stringify(clip)}`,
  'grid.js:59 copyText joins raw cells with tabs; pasted into Excel, =HYPERLINK(...) and +cmd|calc run as formulas. Fix: write each cell through D.safeCell and quote cells holding a tab, a quote or a line break (as tableToText does).');

/* ---------- (5) values kept in localStorage, changed between sessions ---------- */
const tamper = async (rec, prefs, restore = true) => {
  errors = [];
  await page.evaluate(([rec, prefs]) => { localStorage.clear(); if (rec !== null) localStorage.setItem('tally.recovery', rec); if (prefs !== null) localStorage.setItem('tally.prefs', prefs); }, [rec, prefs]);
  await page.reload(); await page.waitForFunction(() => !!window.TallyApp);
  return page.evaluate(async restore => {
    const b = document.querySelector('#start .msg'), out = { banner: b ? b.textContent : null, injected: document.querySelectorAll('#start script, #start iframe, [onerror], [onload]').length, theme: document.documentElement.dataset.theme, polluted: Object.keys({}).length + Object.keys(Object.prototype).length, hasPolluted: ({}).polluted };
    const btn = restore && b && [...b.querySelectorAll('button')].find(x => x.textContent === 'Restore it');
    if (btn) { btn.click(); await new Promise(r => setTimeout(r, 250)); const t = window.TallyApp.table(); out.restored = !!t; out.told = !document.getElementById('msg').hidden; out.title = document.getElementById('docname').title; }
    return out;
  }, restore);
};
const R = JSON.stringify;
r = await tamper(R({ name: '<img src=x onerror=alert(1)>', path: null, csv: '"<svg onload=alert(2)>",b\n1,2', at: 1 }), R({ theme: '<script>', recent: Array.from({ length: 50000 }, (_, i) => ({ path: 'C:/x' + i + '.csv', name: '<b onclick=alert(3)>x</b>' })) }));
pass(r.injected === 0 && !alerts.length && r.restored && r.theme === 'light' && !errors.length, 'stored values: markup in the recovered name, table and recent list is shown as text; a bad theme is ignored', R(r).slice(0, 200));
r = await tamper('{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"name":"t","path":null,"csv":"a\\n1","at":1}', '{"__proto__":{"theme":"dark","polluted":2},"recent":{"length":3}}');
pass(r.polluted === 0 && r.hasPolluted === undefined && r.theme === 'light' && !errors.length, 'stored values: __proto__ and constructor keys pollute nothing', R(r).slice(0, 200));
r = await tamper('['.repeat(200000) + ']'.repeat(200000), '{"a":'.repeat(100000) + '1' + '}'.repeat(100000));
pass(r.banner === null && !errors.length, 'stored values: 200,000 levels of nesting are dropped without error', R(r).slice(0, 200));
r = await tamper('[1,2]', '"x"'); pass(r.banner === null && !errors.length, 'stored values: wrong types are dropped', R(r).slice(0, 200));
r = await tamper(R({ name: 't', path: 'C:\\Windows\\System32\\drivers\\etc\\hosts.txt', csv: 'a,b\n1,2', at: 1 }), null);
pass(r.title === 'Not saved to a file yet', `stored values: a forged "path" in the recovery record becomes the table's file (shown as "${r.title}"; Save would write there without asking, stopped only by the desktop bridge's own list, src-tauri/src/lib.rs:277)`,
  'app.js:259: Fix: restore with path null (or only a path that is in prefs.recent), so a recovered table always asks where to save.');
r = await tamper(R({ name: 't', path: null, csv: ','.repeat(20000), at: Date.now() }), null);
pass(!errors.length && (r.restored || r.told), `stored values: a recovery record holding an over-limit table makes "Restore it" fail silently with an uncaught error: ${R(errors)}`,
  'app.js:259: the Restore button calls D.tableFromText with no try/catch. Fix: wrap it as openText does (cannotOpen) and offer Discard.');
r = await tamper(R({ name: 't', path: null, csv: 'a,b\n1,2', at: 1e300 }), null, false);
pass(!/Invalid Date/.test(r.banner || ''), `stored values: an impossible time is shown to the user: "${(r.banner || '').slice(0, 50)}"`,
  'app.js:31 readRecovery accepts any finite "at". Fix: require 0 < at <= Date.now() + 1 day, else drop the record.');

pass((await page.evaluate(() => window.__csp)).length === 0, 'no content-security-policy violation during any attack');
pass(!alerts.length, 'no injected script ran (no alert)', R(alerts));
await browser.close();
console.log(results.join('\n'));
const n = k => results.filter(x => x.startsWith(k)).length;
console.log(`\n${results.length} attacks: ${n('PASS')} withstood, ${n('XFAIL')} open findings, ${n('FAIL')} regressions, ${n('FIXED')} findings that no longer reproduce.`);
process.exit(n('FAIL') + n('FIXED') ? 1 : 0);
