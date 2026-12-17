// Tally page security checks (tally/docs/2026-11-12 Tally page security check.md, findings 1 to 6):
// long and wide tables, size limits, hostile names in every chart, file encodings, and the page's content
// security policy. The checks that need a browser (stored values, the cleaning of chart markup, opening the
// hostile files, no policy violations) are in tests/security-page.mjs.
// Run from tally/:  npm test   (builds nothing; the policy check reads the Tally.html last built)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const ctx = { TextDecoder, TALLY_EXAMPLES: {} };
vm.createContext(ctx);
for (const f of ['stats.js', 'charts.js', 'data.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { TallyData: D, Charts: C } = ctx, th = C.THEMES.light;

test('finding 1: a table of 500,000 rows opens (no call-stack overflow)', () => {
  const text = 'id,value\n' + Array.from({ length: 500000 }, (_, i) => `${i},${i % 97}`).join('\n');
  const t = D.tableFromText(text, 'big');
  assert.equal(t.rows, 500000); assert.equal(t.cols.length, 2);
  const v = Array.from({ length: 500000 }, (_, i) => i);
  assert.equal(C.minOf(v), 0); assert.equal(C.maxOf(v), 499999);
  assert.ok(Number.isNaN(C.maxOf([1, NaN, 2])), 'NaN is passed on as Math.max does');
  assert.ok(C.histogram(v, th, 420, 300, {}).svg.startsWith('<svg'));
  assert.ok(C.boxPlot([{ name: 'A', values: v }], th).svg.startsWith('<svg'));
  assert.ok(C.curves([{ pts: v.map(x => [x, x % 7]) }], th).svg.startsWith('<svg'));
});

test('finding 3: more columns or cells than the limits stop with a plain message', () => {
  const wide = Array.from({ length: D.LIMITS.cols + 1 }, () => 'a').join(',');
  assert.throws(() => D.parseDelimited(wide), e => e.plain === true && /more than 16,384 columns/.test(e.message));
  assert.doesNotThrow(() => D.tableFromText(Array.from({ length: D.LIMITS.cols }, () => 'a').join(',')));
  /* ragged rows: one wide row makes every row that wide, so the cell limit is checked after parsing too */
  const rows = [Array.from({ length: D.LIMITS.cols }, () => 'x'), ...Array.from({ length: 1300 }, () => ['1'])];
  assert.throws(() => D.tableFromRows(rows), e => e.plain === true && /more than 20,000,000 cells/.test(e.message));
});

test('finding 4: hostile names and colours cannot break out of any chart', () => {
  const bad = '"><script>alert(1)</script><img src=x onerror=alert(2)>\' onload=\'alert(3)';
  const g = [{ name: bad, values: [1, 2, 3, 4, 5, 6], color: bad, ids: [bad, 2, 3, 4, 5, 6] }, { name: bad, values: [2, 3, 4, 5, 6, 9] }];
  const charts = {
    dotPlot: C.dotPlot(g, th, 420, 300, { yTitle: bad, summary: 'mean-sd', unit: bad, label: bad }),
    barOnly: C.barOnly(g, th, 420, 300, { yTitle: bad, summary: 'mean-sd', label: bad }),
    propBars: C.propBars([{ name: bad, est: 0.4, lo: 0.2, hi: 0.6 }], th, 420, 300, { yTitle: bad, label: bad }),
    boxPlot: C.boxPlot(g, th, 420, 300, { yTitle: bad, label: bad }),
    violin: C.violin(g, th, 420, 300, { yTitle: bad, label: bad }),
    histogram: C.histogram([1, 2, 2, 3, 5], th, 420, 300, { xTitle: bad, yTitle: bad, color: bad, label: bad }),
    ecdf: C.ecdf(g, th, 420, 300, { xTitle: bad, yTitle: bad, label: bad }),
    qq: C.qq([1, 2, 3, 4, 8], th, 300, 260, { yTitle: bad, color: bad, label: bad }),
    scatter: C.scatter([{ x: 1, y: 2, tip: bad, color: bad }, { x: 2, y: 3 }], th, 420, 300, { xTitle: bad, yTitle: bad, label: bad }),
    curves: C.curves([{ pts: [[0, 0], [1, 1]], color: bad }], th, 420, 240, { xTitle: bad, yTitle: bad, label: bad, marks: [{ x: 0.5, label: bad, color: bad }], shade: [{ from: 0, to: 1, curve: 0, color: bad }] }),
    squares: C.squares(g, th, 520, 320, { yTitle: bad, label: bad }),
    survival: C.survival([{ name: bad, steps: [[0, 1], [2, 0.5]], censored: [1], end: 3, tip: bad }], th, 480, 320, { xTitle: bad, label: bad }),
  };
  for (const [name, ch] of Object.entries(charts)) {
    assert.ok(!/<script|<img/i.test(ch.svg), `${name}: an element from the name got through`);
    /* every real tag, with its double-quoted values removed, must hold only plain attribute names */
    for (const tag of ch.svg.match(/<[a-zA-Z][^>]*>/g)) {
      const bare = tag.replace(/="[^"]*"/g, '=""');
      assert.ok(!/\son[a-z]+\s*=|['<]/i.test(bare.slice(1)), `${name}: an attribute from the name got through: ${tag.slice(0, 120)}`);
    }
  }
  for (const k of ['light', 'dark']) {
    const t = C.THEMES[k];
    assert.ok(Object.isFrozen(t) && Object.isFrozen(t.series), 'themes cannot be changed');
    for (const v of [t.surface, t.ink, t.muted, t.grid, t.font, ...t.series]) assert.equal(C.esc(v), v, 'theme values need no escaping');
  }
});

test('finding 6: UTF-16 and non-UTF-8 files are read and flagged', () => {
  const text = 'name,dose\nCafé,1.5\n';
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
  const be = Buffer.from(le); be.swap16();
  for (const [what, bytes] of [['UTF-16LE with a mark', le], ['UTF-16BE with a mark', be], ['UTF-16LE without a mark', Buffer.from(text, 'utf16le')]]) {
    const d = D.decodeBytes(new Uint8Array(bytes));
    assert.equal(d.text, text, what); assert.equal(d.note, 'utf16', what);
  }
  const utf8 = D.decodeBytes(new Uint8Array(Buffer.from('﻿' + text, 'utf8')));
  assert.equal(utf8.text, text); assert.equal(utf8.note, null);
  const latin = D.decodeBytes(new Uint8Array(Buffer.from(text, 'latin1')));
  assert.equal(latin.text, text); assert.equal(latin.note, 'windows-1252');
});

test('finding 2: the built page has a content security policy that allows only its own scripts', () => {
  execFileSync(process.execPath, [path.join(here, '..', 'build.mjs')], { stdio: 'ignore' });
  const page = fs.readFileSync(path.join(here, '..', 'Tally.html'), 'utf8');
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(page);
  assert.ok(m && m.index < page.indexOf('<script'), 'the policy comes before every script');
  const csp = m[1], script = /script-src ([^;]+)/.exec(csp)[1];
  assert.ok(/default-src 'none'/.test(csp) && /object-src 'none'/.test(csp) && /base-uri 'none'/.test(csp));
  /* whole tokens (TA-S-7): 'wasm-unsafe-eval' is allowed, 'unsafe-eval' is not */
  const toks = script.trim().split(/\s+/).filter(t => t.toLowerCase() !== "'wasm-unsafe-eval'");
  assert.ok(!toks.some(t => /unsafe-inline|unsafe-eval|\*|https?:/i.test(t)), 'scripts: hashes only');
  const inline = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x => x[1]);
  assert.ok(inline.length >= 9);
  for (const c of inline) assert.ok(script.includes(`'sha256-${createHash('sha256').update(c, 'utf8').digest('base64')}'`), 'every inline script is hashed');
});

test('finding 1: no spread into Math.min or Math.max except the known short arrays', () => {
  /* each allowed spread is over a short, fixed-size array (parameters, groups, bins, a lesson's own dots) */
  const allowed = {
    'stats.js': ['Math.max(...d.map(', 'Math.max(...sc)', 'Math.min(...sc)'],
    'charts.js': ['Math.max(...dens)', 'Math.max(...counts,'],
    'wizard.js': ['Math.max(...sds)', 'Math.min(...sds)', 'Math.min(...data.groups.map('],
    'learn.js': ['Math.max(0.1, ...items', 'Math.min(...v)', 'Math.max(...v)', 'Math.max(4, ...counts', 'Math.min(...reps)', 'Math.max(...reps)', 'Math.max(...st.B.values)', 'Math.max(...st.A.values'],
    'data.js': [], 'grid.js': [], 'app.js': [], 'ui.js': [], 'test-chooser.js': [],
  };
  for (const [f, ok] of Object.entries(allowed)) {
    const found = fs.readFileSync(path.join(web, f), 'utf8').match(/Math\.(min|max)\([^)]*\.\.\.[^)]*\)?/g) || [];
    for (const m of found) assert.ok(ok.some(a => m.startsWith(a) || m.includes(a)), `${f}: ${m} spreads an array that may be long; use a loop (Charts.minOf, Charts.maxOf)`);
  }
});

test('project-file-2 item 9: the Save menu names a file only when Save writes to it without a dialog', () => {
  const app = fs.readFileSync(path.join(web, 'app.js'), 'utf8');
  const label = app.split('\n').find(l => l.includes("$('bSave').addEventListener"));
  assert.match(label, /saveBackTo\(\)\s*\?\s*`Save to \$\{base\(saveBackTo\(\)\)\}`\s*:\s*inTauri\s*\?\s*'Save…'\s*:\s*'Save'/, 'the label follows the same test as save(); a dialog follows "Save…"');
  assert.match(app, /let path = !asNew && saveBackTo\(\) \? saveBackTo\(\) : await invoke\('save_dialog'/);
});
