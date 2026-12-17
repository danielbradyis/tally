// Job win-fix (29 Nov 2026), page security review: the stats page's copy (source/stats/sheet.js copySel) writes each
// cell as the exports do, and the formula rule skips bidi marks (source/web/data.js FORMULA).
// Run from tally/: node --test tests/win-fix-copy.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'source');
const load = (dir, f) => { const ctx = vm.createContext({ console }); ctx.globalThis = ctx; vm.runInContext(fs.readFileSync(path.join(src, dir, f), 'utf8'), ctx, { filename: f }); return ctx; };
const C = load('stats', 'csv.js').TS.csv, D = load('web', 'data.js').TallyData;

test('stats copy: formulas get an apostrophe, numbers stay, tabs, line breaks and quotes are quoted', () => {
  assert.equal(C.clipCell('=1+1'), "'=1+1");
  assert.equal(C.clipCell('@x'), "'@x");
  assert.equal(C.clipCell('-2+3'), "'-2+3");
  assert.equal(C.clipCell('-2'), '-2');
  assert.equal(C.clipCell('a\tb'), '"a\tb"');
  assert.equal(C.clipCell('a\nb'), '"a\nb"');
  assert.equal(C.clipCell('a"b'), '"a""b"');
  assert.equal(C.clipCell('plain'), 'plain');
  assert.equal(C.clipCell('‎=1'), "'‎=1");
});

test('stats copySel writes every cell through clipCell', () => {
  const sheet = fs.readFileSync(path.join(src, 'stats', 'sheet.js'), 'utf8');
  const body = sheet.slice(sheet.indexOf('function copySel'), sheet.indexOf('function openMenu'));
  assert.match(body, /clipCell\(rows\[r\]\[c\]\)/);
});

test('export: a bidi mark or isolate before = + - @ does not hide the formula', () => {
  for (const ch of ['‎', '‏', '‪', '‮', '⁦', '⁩', '؜'])
    for (const f of ['=1', '+1', '-1+1', '@x']) assert.equal(D.safeCell(ch + f), "'" + ch + f, JSON.stringify(ch + f));
  assert.equal(D.safeCell('‎plain'), '‎plain');
});

// ui.js safeSvg, with a stand-in DOM (the attribute rule is what is tested; the browser does the parsing).
function cleaned(attrs, tag = 'img') {
  const e = { localName: tag, attributes: Object.entries(attrs).map(([name, value]) => ({ name, value })), remove() {},
    removeAttribute(n) { this.attributes = this.attributes.filter(a => a.name !== n); } };
  const ctx = vm.createContext({ document: { createElement: () => ({ set innerHTML(_) {}, content: { querySelectorAll: () => [e] } }) } });
  ctx.globalThis = ctx;
  vm.runInContext(fs.readFileSync(path.join(src, 'web', 'ui.js'), 'utf8'), ctx, { filename: 'ui.js' });
  ctx.UI.safeSvg('');
  return Object.fromEntries(e.attributes.map(a => [a.name, a.value]));
}

test('safeSvg drops srcset and any url( that is not a #fragment', () => {
  assert.deepEqual(cleaned({ srcset: 'http://evil.example/a.png 1x' }), {});
  assert.deepEqual(cleaned({ style: 'background:url(http://evil.example/a)' }, 'rect'), {});
  assert.deepEqual(cleaned({ fill: "url('https://evil.example/#g')" }, 'rect'), {});
  assert.deepEqual(cleaned({ style: 'fill: URL ( "//evil.example/x" )' }, 'rect'), {});
  assert.deepEqual(cleaned({ style: 'background:image-set("http://evil.example/a" 1x)' }, 'rect'), {});
  assert.deepEqual(cleaned({ style: 'background:u\\72l(http://evil.example/a)' }, 'rect'), {});
  assert.deepEqual(cleaned({ fill: 'url(#g1)', 'clip-path': "url('#c')", style: 'fill:#123456' }, 'rect'), { fill: 'url(#g1)', 'clip-path': "url('#c')", style: 'fill:#123456' });
  assert.deepEqual(cleaned({ fill: 'url(#g1) url(http://evil.example/)' }, 'rect'), {});
});

test('safeSvg keeps an embedded picture whose own markup holds url(%23...)', () => {
  const src = 'data:image/svg+xml;utf8,<svg fill="url(%23g)"/>';
  assert.deepEqual(cleaned({ src }), { src });
});

// Fix round 1 (29 Nov 2026).
test('stats copy then paste keeps every label: +ve, -ctrl, =x, @y, -1.5', () => {
  const table = [['Group', 'Value'], ['+ve', '-1.5'], ['-ctrl', '=x'], ['@y', "'quoted"], ['a\tb', 'c"d']];
  const text = table.map(r => r.map(C.clipCell).join('\t')).join('\n');
  const r = C.parsePasted(text);
  assert.ok(r.ok);
  assert.deepEqual([[...r.header], ...r.rows.map(x => [...x])], table);
  assert.equal(C.unclip("'=1"), '=1'); assert.equal(C.unclip("'-2"), "'-2"); assert.equal(C.unclip("'abc"), "'abc");
});

test('the stats paste goes through parsePasted', () => {
  const app = fs.readFileSync(path.join(src, 'stats', 'app.js'), 'utf8');
  assert.match(app, /getData\('text'\);[^\n]*loadText\(t, '', null, true\)/);
  assert.match(app, /pasted \? TS\.csv\.parsePasted\(text\) : TS\.csv\.parse\(text\)/);
});

test('the formula rule is one rule: csv.js and data.js have the same character class', () => {
  const rule = f => /const FORMULA = (\/.*\/);/.exec(fs.readFileSync(path.join(src, f), 'utf8'))[1];
  assert.equal(rule('stats/csv.js'), rule('web/data.js'));
  for (const ch of ['\u034f', '\u2061', '\u2064', '\u3164', '\uffa0', '\ufe00', '\ufe0f']) {
    assert.equal(D.safeCell(ch + '=1'), "'" + ch + '=1', JSON.stringify(ch));
    assert.equal(C.clipCell(ch + '=1'), "'" + ch + '=1', JSON.stringify(ch));
  }
});

test('safeSvg refuses a backslash in any attribute but src', () => {
  assert.deepEqual(cleaned({ fill: '\\75rl(http://evil.example/)' }, 'rect'), {});
  assert.deepEqual(cleaned({ 'clip-path': 'u\\72l(x)' }, 'rect'), {});
});
