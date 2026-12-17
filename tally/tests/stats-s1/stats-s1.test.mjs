// Tests for the stats page, slice S1: CSV reading, selection logic, the built page (CSP, no remote code) and, when Playwright is present, escaping in the real page.
// Run, in tally/: node --test tests/stats-s1/stats-s1.test.mjs   (build first: node build-stats.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = path.join(HERE, '../../source/stats'), PAGE = path.join(HERE, '../../Tally-stats.html');
const ctx = {}; vm.createContext(ctx);
for (const f of ['words', 'csv', 'selection']) vm.runInContext(fs.readFileSync(path.join(SRC, f + '.js'), 'utf8'), ctx);
const { csv, sel: S, tr } = ctx.TS;
const j = x => JSON.parse(JSON.stringify(x)); /* objects made inside the vm have another prototype */

test('csv: quotes, embedded commas and newlines, CRLF, BOM', () => {
  const r = csv.parse('﻿a,b\r\n"x,1","he said ""hi"""\r\n"two\nlines",3\r\n');
  assert.equal(r.ok, true); assert.deepEqual(j(r.header), ['a', 'b']);
  assert.deepEqual(j(r.rows), [['x,1', 'he said "hi"'], ['two\nlines', '3']]);
});
test('csv: tab and semicolon files; ragged rows padded', () => {
  assert.deepEqual(j(csv.parse('a\tb\n1\t2\n').rows), [['1', '2']]);
  assert.deepEqual(j(csv.parse('a;b\n1;2\n').rows), [['1', '2']]);
  assert.deepEqual(j(csv.parse('a,b,c\n1\n').rows), [['1', '', '']]);
});
test('csv: bad input fails with a words key, never throws', () => {
  assert.equal(csv.parse('').error, 'stats.err.empty');
  assert.equal(csv.parse('\n\n').error, 'stats.err.empty');
  assert.equal(csv.parse('a,b\n"open,1\n').error, 'stats.err.quote');
  assert.equal(csv.parse('x'.repeat(csv.limits.MAX_CHARS + 1)).error, 'stats.err.large');
  assert.equal(csv.parse(null).ok, false); assert.equal(csv.parse(undefined).ok, false);
  assert.equal(csv.parse(Array(300).fill('c').join(',') + '\n1\n').error, 'stats.err.large');
  for (const k of ['stats.err.empty', 'stats.err.large', 'stats.err.quote', 'stats.err.read']) assert.notEqual(tr(k), k);
});
test('csv: a cell up to 8,000,000 characters opens (a 50,000-character sequence); fields are read by runs (fuzz J2, 29 Nov 2026)', () => {
  assert.equal(csv.limits.MAX_CELL_CHARS, 8e6);
  const seq = 'ACGT'.repeat(12500);
  assert.equal(csv.parse('name,sequence\npUC,' + seq + '\n').rows[0][1], seq);
  const big = 'a'.repeat(csv.limits.MAX_CELL_CHARS - 10);   /* the file limit, MAX_CHARS, holds the header too */
  assert.equal(csv.parse('h\n' + big + '\n').rows[0][0], big);
  assert.equal(csv.parse('h\n"' + big.slice(4) + '"""\n').rows[0][0], big.slice(4) + '"');
  assert.equal(csv.parse('"' + 'x'.repeat(csv.limits.MAX_CHARS - 1)).error, 'stats.err.quote');
  assert.deepEqual(j(csv.parse('a,b,c\n"x""y",5" tube,\n"",""""\n"ab"cd,e"f\n').rows), [['x"y', '5" tube', ''], ['', '"', ''], ['abcd', 'e"f', '']]);
  assert.deepEqual(j(csv.parse('a;b\r1;"2\r3"\r').rows), [['1', '2\r3']]);
});
test('csv: blank lines at the end never count toward the row limit; blank lines before data do (fuzz-fix round 1)', () => {
  const full = 'h\n' + '1\n'.repeat(csv.limits.MAX_ROWS);
  assert.equal(csv.parse(full + '\n'.repeat(100000) + ',\n'.repeat(10)).rows.length, csv.limits.MAX_ROWS);
  assert.equal(csv.parse(full + '\n1\n').error, 'stats.err.large');
  assert.equal(csv.parse('h\n' + '\n'.repeat(csv.limits.MAX_ROWS) + '1\n').error, 'stats.err.large');
});
test('csv: blank lines of alternating widths are refused before memory grows; a few at the end still open (fuzz-fix round 2)', () => {
  assert.equal(csv.parse('h\n' + '\n,\n'.repeat(1.3e6)).error, 'stats.err.large');   /* 7.8 MB took 516 MB in round 1 */
  assert.equal(csv.parse('h\n' + '1\n'.repeat(csv.limits.MAX_ROWS) + '\n,\n,,\n'.repeat(2000)).rows.length, csv.limits.MAX_ROWS);
});
test('csv: numeric column detection and blanks', () => {
  const r = csv.parse('a,b\n1,x\n,2.5\n-3e2,y\n');
  assert.equal(csv.numericColumn(r.rows, 0), true); assert.equal(csv.numericColumn(r.rows, 1), false); assert.equal(csv.isBlank(' '), true);
});
test('selection: block, toggle, column, row, count', () => {
  const b = S.block(S.single(1, 1), 3, 2); assert.equal(b.cells.size, 6); assert.equal(S.count(b), 3);
  const t = S.toggle(S.toggle(S.none(), 1, 1), 4, 1); assert.equal(S.count(t), 2); assert.equal(S.toggle(S.single(2, 2), 2, 2).kind, 'none');
  const c = S.column(2, 18); assert.equal(c.cells.size, 18); assert.equal(c.hdr.has(2), true); assert.equal(S.menuKind(c), 'col');
  assert.equal(S.menuKind(S.row(3, 6)), 'row'); assert.equal(S.menuKind(S.none()), 'none'); assert.equal(S.menuKind(S.single(0, 0)), 'one');
  assert.equal(S.menuKind(S.block(S.single(0, 0), 5, 0)), 'many'); assert.equal(S.menuKind(S.block(S.single(0, 0), 0, 3)), 'oneRow');
});
test('selection: one border round the block, top edge included; touching cells merge', () => {
  const b = S.block(S.single(1, 1), 3, 1), e = (r, c) => S.edges(b, r, c, 10, 5);
  assert.deepEqual(j(e(1, 1)), { t: true, b: false, l: true, r: true }); assert.deepEqual(j(e(2, 1)), { t: false, b: false, l: true, r: true }); assert.deepEqual(j(e(3, 1)), { t: false, b: true, l: true, r: true });
  assert.equal(e(0, 1), null);
  const two = S.toggle(S.toggle(S.none(), 1, 1), 4, 1); assert.deepEqual(j(S.edges(two, 4, 1, 10, 5)), { t: true, b: true, l: true, r: true });
  const col = S.column(0, 4); assert.equal(S.edges(col, 0, 0, 4, 2).t, false); assert.equal(S.edges(col, 3, 0, 4, 2).b, true);
});
test('selection: keys move, extend and stay inside the sheet', () => {
  let s = S.single(0, 0); s = S.move(s, -1, -1, 5, 5); assert.deepEqual(j(s.active), { r: 0, c: 0 });
  s = S.move(s, 1, 0, 5, 5); s = S.move(s, 0, 1, 5, 5); assert.deepEqual(j(s.active), { r: 1, c: 1 });
  const x = S.move(s, 1, 1, 5, 5, true); assert.equal(x.cells.size, 4); assert.deepEqual(j(x.anchor), { r: 1, c: 1 });
  assert.deepEqual(j(S.move(S.single(4, 4), 1, 1, 5, 5).active), { r: 4, c: 4 }); assert.equal(S.all(0, 0).kind, 'none');
});
test('words: every tr() key used in the scripts exists, no em dashes', () => {
  for (const f of ['sheet.js', 'app.js']) {
    const code = fs.readFileSync(path.join(SRC, f), 'utf8');
    for (const m of code.matchAll(/tr\('(stats\.[\w.]*\w)'/g)) assert.ok(ctx.TS.W[m[1]] !== undefined, f + ': missing word ' + m[1]);
  }
  for (const f of fs.readdirSync(SRC).filter(f => /\.(js|css|html)$/.test(f) && f !== 'fonts.css')) assert.ok(!fs.readFileSync(path.join(SRC, f), 'utf8').includes('—'), f + ' has an em dash');
});
test('built page: strict CSP with matching hashes, no remote code, no eval', () => {
  const h = fs.readFileSync(PAGE, 'utf8');
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(h)[1];
  assert.match(csp, /default-src 'none'/); assert.match(csp, /connect-src 'none'/); assert.doesNotMatch(csp, /unsafe-/);
  const js = /<script>([\s\S]*?)<\/script>/.exec(h)[1], css = /<style>([\s\S]*?)<\/style>/.exec(h)[1];
  const sha = s => "'sha256-" + crypto.createHash('sha256').update(s).digest('base64') + "'";
  assert.ok(csp.includes('script-src ' + sha(js))); assert.ok(csp.includes('style-src ' + sha(css)));
  assert.equal((h.match(/<script/g) || []).length, 1); assert.doesNotMatch(h, /<script[^>]+src=|<link[^>]+href=|https?:\/\/[^"' )]*\.(js|css)/);
  assert.doesNotMatch(js, /\beval\s*\(|new Function\(|document\.write/); assert.doesNotMatch(h.replace(/<style>[\s\S]*?<\/style>/, ''), / style="/);
});

let pw = null; try { pw = createRequire(import.meta.url)('playwright'); } catch { /* optional */ }
test('real page: file text is never parsed as HTML; a bad file gives a plain message', { skip: !pw }, async () => {
  const b = await pw.chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  try {
    await p.goto(pathToFileURL(PAGE).href);
    await p.evaluate(() => window.TS.app.loadText('<img src=x onerror=alert(1)>,"<b>bold</b>"\n<script>1</script>,&amp;\n', 'x', null));
    assert.equal(await p.locator('table.hs img, table.hs b, table.hs script').count(), 0);
    assert.match(await p.locator('td[data-r="0"][data-c="1"]').innerText(), /&amp;|^&/);
    await p.evaluate(() => window.TS.app.loadText('a,b\n"open\n', 'x', null));
    assert.match(await p.locator('p.err').innerText(), /quotation mark/);
    await p.goto(pathToFileURL(PAGE).href + '#silkworm'); await p.reload();
    assert.equal(await p.locator('td[data-c="2"]').count(), 18);
    await p.locator('td[data-r="0"][data-c="5"]').click(); await p.keyboard.press('Shift+ArrowDown'); await p.keyboard.press('Shift+ArrowDown');
    assert.match(await p.locator('.cnt').innerText(), /^3 worms selected$/);
    await p.keyboard.press('Escape'); assert.equal(await p.locator('.cnt').innerText(), '');
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});
