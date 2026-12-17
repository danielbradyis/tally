// Tally, adversarial input checks (19 November 2026): every way Tally opens or exports a file, attacked with
// hostile input. Engine-level attacks (no browser); the page-level ones are in tests/security-inputs-page.mjs.
// An attack that Tally withstands is a plain test. An attack that SUCCEEDS is marked todo: 'ATTACK SUCCEEDS ...'
// with the file:line and a one-line fix, so the suite stays green and the open findings stay listed; when a fix
// lands, remove the todo and the test must pass.
// Run from tally/:  node --test tests/security-inputs.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..'), web = path.join(tally, 'source', 'web');
const ctx = { TextDecoder, TALLY_EXAMPLES: {} };
vm.createContext(ctx);
for (const f of ['stats.js', 'charts.js', 'data.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { TallyData: D, Charts: C, Stats: S } = ctx, th = C.THEMES.light;
const col = cells => ({ name: 't', rows: cells.length, cols: [{ name: 'h', cells }] });
const lines = (cells, delim = ',') => D.tableToText(col(cells), delim).split('\r\n').slice(1, -1);
const J = v => JSON.parse(JSON.stringify(v));   /* values from the vm context, compared in this realm */
const OPEN = why => ({ todo: 'ATTACK SUCCEEDS: ' + why });

/* ---------- (1) CSV: formula injection on export ---------- */

test('formula injection: cells starting = + - @ tab CR (after spaces, line breaks, a byte-order mark) are neutralised', () => {
  for (const c of ['=1+1', '+1+1', '-1+1', '@SUM(A1)', '\t=1', '\r=1', ' =1', '\n=1', '﻿=1', ' =1', '=', '=cmd|\'/c calc\'!A1']) {
    const [out] = lines([c]);
    assert.ok(out.replace(/^"/, '').startsWith("'"), `${JSON.stringify(c)} written as ${JSON.stringify(out)}`);
  }
  assert.deepEqual(J(lines(['-1', '+1', '1e5', '-.5'])), ['-1', '+1', '1e5', '-.5'], 'numbers keep their sign');
  assert.equal(D.tableToText({ name: 't', rows: 0, cols: [{ name: '=cmd|x', cells: [] }] }), "'=cmd|x\r\n", 'column names too');
});

test('formula injection: a cell holding ";=FORMULA" cannot become a formula where Excel splits CSV on semicolons',
  () => {
    for (const c of ['x;=1+1', 'y;@SUM(1)', 'z;+cmd|calc']) {
      const [out] = lines([c]);
      assert.ok(/^".*"$/.test(out), `${JSON.stringify(c)} must be quoted, was ${JSON.stringify(out)}`);
    }
  });

test('formula injection: full-width and hidden lead characters (＝ ＋ － ＠, zero-width space, NUL) before a formula',
  () => {
    for (const c of ['＝1+1', '＋1+1', '－1+1', '＠SUM(A1)', '​=1+1', '\u0000=1+1']) assert.ok(lines([c])[0].replace(/^"/, '').startsWith("'"), JSON.stringify(c));
  });

/* ---------- (1) CSV: reading ---------- */

test('delimiters, quotes, byte-order mark, mixed line endings are read as RFC 4180 says', () => {
  assert.deepEqual(J(D.parseDelimited('﻿a,b\r\n1,2\n3,4\r5,6').rows), [['a', 'b'], ['1', '2'], ['3', '4'], ['5', '6']]);
  assert.deepEqual(J(D.parseDelimited('a;b\n1;"x;""y"""', ';').rows), [['a', 'b'], ['1', 'x;"y"']]);
  assert.deepEqual(J(D.parseDelimited('a\tb\n1\t"line\nbreak"', '\t').rows), [['a', 'b'], ['1', 'line\nbreak']]);
  assert.equal(D.tableFromText('a,b\n1,"unterminated\n2,3\n').rows, 1, 'an unterminated quote swallows the rest, without error');
  assert.equal(D.tableFromText('"'.repeat(200001)).cols.length, 1);
});

test('delimiters inside quotes are kept in the cell',
  () => {
    assert.deepEqual(J(D.parseDelimited('"a;b;c",d\n1,2').rows), [['a;b;c', 'd'], ['1', '2']]);
  });

/* since 29 Nov 2026 no delimiter is guessed or named by the file: a .csv with "sep=;" is read at commas, gives one
   column of semicolons and is refused (tests/paste-in.test.mjs) */
test('Excel\'s "sep=;" first line names no delimiter: such a .csv is refused, never read wrongly',
  () => {
    assert.throws(() => D.readFileText('sep=;\na;b\n1;2', 'csv'), e => e.plain === true);
  });

test('size: 1,000,000 rows, a 16,384-column table, a 20 MB cell and an over-limit file all end quickly and plainly', () => {   /* a 20 MB cell is refused since J2, 29 Nov 2026 (over 8,000,000 characters) */
  let t0 = Date.now();
  const t = D.tableFromText('a,b,c,d,e\n' + '1,2,3,4,5\n'.repeat(1e6));
  assert.equal(t.rows, 1e6); assert.ok(Date.now() - t0 < 15000, '1e6 rows in under 15 s');
  const wide = D.tableFromText((Array.from({ length: 16384 }, () => '1').join(',') + '\n').repeat(50));
  assert.equal(wide.cols.length, 16384);
  assert.throws(() => D.tableFromText('a\n' + 'x'.repeat(20e6)), e => e.plain === true && /8,000,000 characters/.test(e.message));
  assert.throws(() => D.tableFromText((Array(20).fill('1').join(',') + '\n').repeat(1e6 + 1)), e => e.plain === true && /20,000,000 cells/.test(e.message));
  t0 = Date.now(); D.safeCell(' '.repeat(1e6) + '=1'); D.parseNumber('1'.repeat(1e6)); D.parseNumber('1' + 'e1'.repeat(5e5));
  assert.ok(Date.now() - t0 < 2000, 'no slow regular expression on a hostile cell');
});

test('numbers: NaN, Infinity, hex, overflow, digit look-alikes and separators stay text; -0 and exponents are numbers', () => {
  for (const s of ['NaN', 'Infinity', '-Infinity', 'inf', '1e309', '-1e400', '0x10', '1_000', '1,5', '1 000', '1 000', '١٢٣', '１２３', '1e', '.', '--1', '1.2.3', 'true', 'null'])
    assert.equal(D.parseNumber(s), null, s);
  assert.ok(Object.is(D.parseNumber('-0'), -0)); assert.equal(D.parseNumber('+.5e-3'), 0.0005); assert.equal(D.parseNumber('00012'), 12);
  assert.equal(D.cellKind('1e309'), 'text', 'an overflowing number is text, so the user is told the column is mixed');
});

test('numbers: digits beyond what a number can hold are never silently changed',
  () => {
    assert.notEqual(D.parseNumber('9007199254740993'), 9007199254740992);
    assert.notEqual(D.parseNumber('1e-400'), 0);
  });

test('encodings: empty, one byte, bare marks, odd-length and lone-surrogate UTF-16, overlong UTF-8 never throw', () => {
  for (const b of [[], [0xff], [0xff, 0xfe], [0xfe, 0xff], [0xff, 0xfe, 0x41, 0, 0x42], [0xff, 0xfe, 0x00, 0xd8, 0x41, 0], [0xc0, 0xaf], [0xed, 0xa0, 0x80], Array.from({ length: 64 }, (_, i) => (i % 2 ? 0 : 65))]) {
    const d = D.decodeBytes(new Uint8Array(b));
    assert.equal(typeof d.text, 'string'); assert.ok([null, 'utf16', 'windows-1252'].includes(d.note));
  }
});

test('encodings: a UTF-8 byte-order mark is removed even when the file is not valid UTF-8; UTF-32 is not read as UTF-16',
  () => {
    assert.ok(!D.decodeBytes(new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0x2c, 0xff])).text.startsWith('ï»¿'));
    assert.ok(!D.decodeBytes(new Uint8Array([0xff, 0xfe, 0, 0, 0x61, 0, 0, 0, 0x2c, 0, 0, 0, 0x62, 0, 0, 0])).text.includes('\u0000'));
  });

/* ---------- (2) prototype pollution through names in a file ---------- */

test('column names and values called __proto__, constructor, toString change nothing outside the table', () => {
  const t = D.tableFromText('__proto__,constructor,toString,hasOwnProperty\n__proto__,constructor,toString,valueOf\n__proto__,x,y,z\n');
  assert.deepEqual(J(t.cols.map(c => c.name)), ['__proto__', 'constructor', 'toString', 'hasOwnProperty']);
  const info = D.columnInfo(t.cols[0]);
  assert.deepEqual(J(info.levels), ['__proto__']); assert.equal(info.counts.get('__proto__'), 2);
  assert.equal(D.rowsWhere(t, [{ col: 0, value: '__proto__' }]).length, 2);
  assert.equal(Object.keys({}).length, 0); assert.equal(({}).x, undefined);
  assert.equal(vm.runInContext('Object.keys({}).length + Object.keys(Object.prototype).length', ctx), 0);
});

/* ---------- (3) and (4) figures: hostile names in exported SVG ---------- */

const XML_BAD = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/;
const everyChart = name => {
  const g = [{ name, values: [1, 2, 3, 4, 5, 6], ids: [name, 2, 3, 4, 5, 6] }, { name: 'b', values: [2, 3, 4, 5, 6, 9] }];
  return {
    dotPlot: C.dotPlot(g, th, 420, 300, { yTitle: name, summary: 'mean-sd', unit: name, label: name }), barOnly: C.barOnly(g, th, 420, 300, { yTitle: name, summary: 'mean-sd' }),
    propBars: C.propBars([{ name, est: 0.4, lo: 0.2, hi: 0.6 }], th, 420, 300, { yTitle: name }), boxPlot: C.boxPlot(g, th, 420, 300, { yTitle: name }), violin: C.violin(g, th, 420, 300, { yTitle: name }),
    histogram: C.histogram([1, 2, 2, 3, 5], th, 420, 300, { xTitle: name, yTitle: name }), ecdf: C.ecdf(g, th, 420, 300, { xTitle: name }), scatter: C.scatter([{ x: 1, y: 2, tip: name }, { x: 2, y: 3 }], th, 420, 300, { xTitle: name, yTitle: name }),
    survival: C.survival([{ name, steps: [[0, 1], [2, 0.5]], censored: [1], end: 3, tip: name }], th, 480, 320, { xTitle: name }),
  };
};

test('figures: javascript:, data: and CSS text in a name stays inert text (no href, style, url() or new element)', () => {
  for (const name of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'x" style="background:url(http://evil.example/x)', 'x);} *{background:url(//evil.example)', '</style><style>*{display:none}', ']]><svg onload=alert(1)>', '&lt;script&gt;', '<!--', '<a href="javascript:alert(1)">x</a>'])
    for (const [chart, ch] of Object.entries(everyChart(name))) {
      for (const tag of ch.svg.match(/<[a-zA-Z][^>]*>/g)) {
        const bare = tag.replace(/="[^"]*"/g, '=""');
        assert.ok(!/\s(on[a-z]+|href|xlink:href|src)\s*=/i.test(bare) && !/['<]/.test(bare.slice(1)), `${chart}: ${tag.slice(0, 100)}`);
        assert.ok(!/^<(script|a|image|foreignObject|style|use|iframe)\b/i.test(tag), `${chart}: element ${tag.slice(0, 60)}`);
      }
    }
});

test('figures: a control character in a group or column name cannot make the exported SVG unreadable',
  () => {
    for (const name of ['A\u0001B', 'C￾d', 'tab\u000bbed', 'nul\u0000']) for (const [chart, ch] of Object.entries(everyChart(name))) assert.ok(!XML_BAD.test(ch.svg), `${chart} with ${JSON.stringify(name)}`);
  });

test('figures: extreme but finite values (1e308, 2^53, 5e-324) draw without NaN, Infinity or an exception',
  () => {
    const sets = { huge: [1e308, -1e308, 1e308, 5e307, -5e307, 1], ids: [9007199254740992, 9007199254740992, 9007199254740994, 9007199254740996, 9007199254740996, 9007199254740996], tiny: [5e-324, 1e-320, 0, 2e-322, 4e-323, 1e-321] };
    for (const [what, v] of Object.entries(sets)) for (const [chart, f] of Object.entries({ dotPlot: () => C.dotPlot([{ name: 'a', values: v }, { name: 'b', values: [1, 2, 3] }], th, 420, 300, {}), boxPlot: () => C.boxPlot([{ name: 'a', values: v }], th), histogram: () => C.histogram(v, th, 420, 300, {}), violin: () => C.violin([{ name: 'a', values: v }], th, 420, 300, {}) })) {
      let svg; assert.doesNotThrow(() => { svg = f().svg; }, `${chart}, ${what}`);
      assert.ok(!/NaN|Infinity/.test(svg), `${chart}, ${what}: NaN or Infinity in the figure`);
    }
  });

test('statistics refuse NaN and infinite input', () => {
  for (const r of [S.welch([1, NaN, 3], [1, 2, 3]), S.welch([Infinity, 1, 2], [1, 2, 3])]) assert.equal(r.ok, false);
});
test('statistics refuse overflow instead of reporting "t = 0, p = NaN"',
  () => {
    const r = S.welch([1e308, -1e308, 1e308, 1], [1, 2, 3]);
    assert.ok(r.ok === false || (Number.isFinite(r.df) && Number.isFinite(r.p)), `ok ${r.ok}, t ${r.t}, df ${r.df}, p ${r.p}`);
  });

/* ---------- (6) the content security policy of every page a builder makes ---------- */

const builtPage = (builder, ...args) => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tally-csp-')), 'page.html');
  execFileSync(process.execPath, [path.join(tally, builder), out, ...args], { cwd: tally, stdio: 'ignore' });
  return fs.readFileSync(out, 'utf8');
};
/* allow: script-src tokens permitted besides hashes. Tally.html names exactly one, 'wasm-unsafe-eval' (TA-S-7,
   commit 6c9b7d6: WebAssembly compilation only; 'unsafe-eval' stays forbidden). */
const strictCsp = (page, allow = []) => {
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(page);
  assert.ok(m, 'the page has no content security policy at all');
  assert.ok(m.index < page.indexOf('<script'), 'the policy comes before every script');
  const csp = m[1], script = (/script-src ([^;]+)/.exec(csp) || [])[1] || '';
  assert.ok(/default-src 'none'/.test(csp), "default-src 'none'");
  const tokens = script.trim().split(/\s+/).filter(Boolean);
  assert.ok(tokens.length && tokens.every(t => /^'sha(256|384|512)-[A-Za-z0-9+/=]+'$/.test(t) || allow.includes(t)), `script-src must be hashes only${allow.length ? ' (and ' + allow.join(' ') + ')' : ''}, is: ${tokens.filter(t => !/^'sha/.test(t)).join(' ') || script.slice(0, 60)}`);
  assert.ok(!/https?:\/\/(?!ipc\.localhost)/.test(csp), 'no remote source anywhere in the policy');
  assert.ok(!/<script[^>]+src=|<link[^>]+href="https?:|@import|url\(\s*["']?https?:/i.test(page), 'no remote script, stylesheet or font');
  assert.ok(!/\son[a-z]+="/i.test(page.replace(/<script>[\s\S]*?<\/script>/g, '')), 'no inline event handler in the markup');
};

test("CSP: Tally.html (the program) allows only its own hashed scripts, 'wasm-unsafe-eval' and nothing remote", () => {
  execFileSync(process.execPath, [path.join(tally, 'build.mjs')], { stdio: 'ignore' });
  strictCsp(fs.readFileSync(path.join(tally, 'Tally.html'), 'utf8'), ["'wasm-unsafe-eval'"]);
  const conf = JSON.parse(fs.readFileSync(path.join(tally, 'src-tauri', 'tauri.conf.json'), 'utf8')).app.security.csp;
  assert.ok(/script-src 'self'( 'wasm-unsafe-eval')?(;|$)/.test(conf) && /object-src 'none'/.test(conf) && !/(^|[\s'])unsafe-eval|https:/.test(conf.replace(/'wasm-unsafe-eval'/g, '')), 'the desktop policy');
});
// The tester packs the statistics engine's WebAssembly (2026-11-19), so like Tally.html it names 'wasm-unsafe-eval' and nothing else.
test("CSP: the session tester (tools/session-tester) allows only its own hashed scripts and 'wasm-unsafe-eval'", () => strictCsp(builtPage('tools/session-tester/build.mjs'), ["'wasm-unsafe-eval'"]));
test('CSP: the trial player (tools/trial-player) allows only its own hashed scripts',
  () => strictCsp(builtPage('tools/trial-player/build.mjs')));
test('CSP: the player (tools/player/build.mjs) has a policy',
  () => strictCsp(builtPage('tools/player/build.mjs')));
test('CSP: the opening player (tools/player/build-opening.mjs) has a policy',
  () => strictCsp(builtPage('tools/player/build-opening.mjs')));

/* Fuzz run, 29 Nov 2026 (tally/docs/jobs/engine-review-2026-11-29/verify-out-fuzz/REPORT.md, J1 to J3), and the
   review of its fix (round 1): one rule for rows and cells on every path, and what Tally holds it can save and reopen */
const rowsErr = e => e.plain === true && /1,048,576 rows/.test(e.message);
const cellErr = e => e.plain === true && /8,000,000 characters/.test(e.message);
test('J1: a file of empty lines followed by data is refused on its row count before memory grows (6 MB of line feeds peaked at 1.27 GB)', () => {
  assert.equal(D.LIMITS.rows, 1048576);
  const t0 = Date.now();
  assert.throws(() => D.parseDelimited('h\n' + '\n'.repeat(6e6) + '1\n'), rowsErr);
  assert.throws(() => D.tableFromText('h\n' + '\r'.repeat(D.LIMITS.rows) + '1'), rowsErr);
  assert.throws(() => D.tableFromText('h\n' + '1\n'.repeat(D.LIMITS.rows + 1)), rowsErr);
  assert.ok(Date.now() - t0 < 3000, `took ${Date.now() - t0} ms`);
});
test('J1: blank lines at the end never count; a file at the limit with them still opens', () => {
  const t0 = Date.now();
  assert.equal(D.parseDelimited('\n'.repeat(20e6)).rows.length, 0);
  assert.equal(D.tableFromText('h\n' + '1\n'.repeat(D.LIMITS.rows) + '\n'.repeat(5e6) + ',,,\r\n'.repeat(10)).rows, D.LIMITS.rows);
  assert.ok(Date.now() - t0 < 8000, `took ${Date.now() - t0} ms`);
  assert.deepEqual(J(D.parseDelimited('a\n\n,,\n1\n\n').rows), [['a'], [''], ['', '', ''], ['1']]);   /* blank lines between data stay */
});
test('rows: what Tally holds at the limit saves and reopens, with a header line or without one', () => {
  const headerless = D.tableFromText('1\n'.repeat(D.LIMITS.rows));
  assert.equal(headerless.rows, D.LIMITS.rows);
  assert.equal(D.tableFromText(D.tableToText(headerless)).rows, D.LIMITS.rows);
  assert.throws(() => D.tableFromText('1\n'.repeat(D.LIMITS.rows + 1)), rowsErr);   /* no header: every line is a row */
  const fromRows = D.tableFromRows([['h'], ...Array.from({ length: D.LIMITS.rows }, () => ['1'])]);
  assert.equal(D.tableFromText(D.tableToText(fromRows)).rows, D.LIMITS.rows);
  assert.throws(() => D.tableFromRows([['h'], ...Array.from({ length: D.LIMITS.rows + 1 }, () => ['1'])]), rowsErr);
  assert.throws(() => D.tableFromRows(Array.from({ length: D.LIMITS.rows + 1 }, () => ['1'])), rowsErr);
});
test('J2: a cell up to 8,000,000 characters opens and reopens (a 50,000-character sequence); a longer one is refused plainly', () => {
  assert.equal(D.LIMITS.cellChars, 8e6);
  const seq = 'ACGT'.repeat(12500);
  assert.equal(D.tableFromText('name,sequence\npUC,' + seq + '\n').cols[1].cells[0], seq);
  const big = 'a'.repeat(D.LIMITS.cellChars);
  const t = D.tableFromText('h\n' + big + '\n');
  assert.equal(t.cols[0].cells[0], big);
  assert.equal(D.tableFromText(D.tableToText(t)).cols[0].cells[0], big);
  assert.equal(D.tableFromText('h\n"' + big.slice(1) + '"""\n').cols[0].cells[0], big.slice(1) + '"');
  assert.throws(() => D.tableFromText('h\n' + big + 'a\n'), cellErr);
  assert.throws(() => D.tableFromText('h\n"' + big + 'a"\n'), cellErr);
  assert.throws(() => D.tableFromRows([['h'], [big + 'a']]), cellErr);
  const t0 = Date.now();
  assert.throws(() => D.tableFromText('x'.repeat(30 * 1048576)), cellErr);   /* 30 MiB on one line peaked at 1.14 GB */
  assert.throws(() => D.tableFromText('"' + '\0'.repeat(50e6)), cellErr);      /* an unterminated quote */
  assert.ok(Date.now() - t0 < 3000, `took ${Date.now() - t0} ms`);
});
test('J2: reading by runs keeps every quoting rule', () => {
  assert.deepEqual(J(D.parseDelimited('a,"b,c",d\r\n"x""y",5" tube,\n"",""""\n"ab"cd,e"f\n').rows),
    [['a', 'b,c', 'd'], ['x"y', '5" tube', ''], ['', '"'], ['abcd', 'e"f']]);
  assert.deepEqual(J(D.parseDelimited('a\tb\n1\t"2\n3"', '\t').rows), [['a', 'b'], ['1', '2\n3']]);
  assert.deepEqual(J(D.parseDelimited('a;b\r1;2\r', ';').rows), [['a', 'b'], ['1', '2']]);
});
test('J3: a one-column table headed "sep=|" (a byte-order mark before it too) is saved quoted and reads back as it was', () => {
  for (const name of ['sep=|', 'SEP=;', 'Sep=,', '﻿sep=|']) {
    const t = { name: 't', rows: 2, cols: [{ name, cells: ['a|b', 'c;d'] }] };
    const back = D.tableFromText(D.tableToText(t));
    assert.equal(back.cols.length, 1, name);
    assert.equal(back.cols[0].name, name.trim());   /* a header name is trimmed, the byte-order mark with it */
    assert.deepEqual(J(back.cols[0].cells), ['a|b', 'c;d']);
  }
  assert.match(D.tableToText({ name: 't', rows: 0, cols: [{ name: 'sep=|', cells: [] }] }), /^"sep=\|"\r\n$/);
});
test('J1: blank lines of alternating widths are refused before memory grows; a few thousand at the end still open (fuzz-fix round 2)', () => {
  const t0 = Date.now();
  assert.throws(() => D.parseDelimited('\n,\n'.repeat(2.5e6)), rowsErr);                  /* 15 MB took 978 MB in round 1 */
  assert.throws(() => D.parseDelimited('h\n' + '\n,\n'.repeat(2.5e6) + '1\n'), rowsErr);
  assert.ok(Date.now() - t0 < 5000, `took ${Date.now() - t0} ms`);
  assert.equal(D.tableFromText('h\n' + '1\n'.repeat(D.LIMITS.rows) + '\n,\n,,\n'.repeat(2000)).rows, D.LIMITS.rows);
  assert.deepEqual(J(D.parseDelimited('a\n\n,\n\n1').rows), [['a'], [''], ['', ''], [''], ['1']]);   /* widths kept between data */
});
