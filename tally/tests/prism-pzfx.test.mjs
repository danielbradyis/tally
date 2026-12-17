// Reader for the data tables of GraphPad Prism .pzfx files: source/web/prism-pzfx.js (job prism-reader, step 5).
// Fixtures: five sample files with a stated licence (tests/fixtures/prism/pzfx/PROVENANCE.md, LICENSES.md).
// Expected counts and sums were worked out with another XML reader (Python's xml.etree, 28 Nov 2026), not with this one.
// Run from tally/:  node --test tests/prism-pzfx.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const dir = path.join(here, 'fixtures', 'prism', 'pzfx');
const ctx = { TextDecoder };
vm.createContext(ctx);
for (const f of ['stats.js', 'data.js', 'i18n.js', 'prism-export.js', 'prism-pzfx.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const P = ctx.TallyPrism;
const plain = v => JSON.parse(JSON.stringify(v));
const bytes = name => fs.readFileSync(path.join(dir, name));
const read = (input, opts) => plain(P.readPzfx(input, opts));
const FILES = ['Fig2.pzfx', 'exponential-decay.pzfx', 'geneY.pzfx', 'lungcancer.pzfx', 'sbp.pzfx'];
const sum = g => g.values.flat().reduce((s, v) => s + (typeof v === 'number' ? v : 0), 0);
const count = g => g.values.flat().filter(v => typeof v === 'number').length;
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} against ${b}`);
const doc = body => `<?xml version="1.0" encoding="UTF-8"?><GraphPadPrismFile PrismXMLVersion="5.00">${body}</GraphPadPrismFile>`;
const one = (cells, attrs = 'TableType="OneWay"') => doc(`<Table ID="Table0" ${attrs}><Title>T</Title><YColumn Subcolumns="1"><Title>A</Title><Subcolumn>${cells}</Subcolumn></YColumn></Table>`);
const refused = (input, code, opts) => { const r = P.readPzfx(input, opts); assert.equal(r.ok, false, code); assert.equal(r.code, code); assert.ok(typeof r.message === 'string' && r.message.length > 10 && !/[{}]/.test(r.message), code + ' has a plain sentence'); };

test('pzfx: the fixtures are the five licensed samples, unchanged, each with its provenance line and licence', () => {
  const prov = fs.readFileSync(path.join(dir, 'PROVENANCE.md'), 'utf8'), lic = fs.readFileSync(path.join(dir, 'LICENSES.md'), 'utf8');
  assert.deepEqual(fs.readdirSync(dir).filter(f => f.endsWith('.pzfx')).sort(), [...FILES].sort());
  for (const f of FILES) {
    const line = prov.split('\n').find(l => l.startsWith(f + ' |'));
    assert.ok(line, f + ' has a provenance line');
    assert.ok(line.includes(createHash('sha256').update(bytes(f)).digest('hex')), f + ' matches its recorded SHA-256');
    assert.match(line, /\| (MIT|Apache-2\.0)/, f + ' is MIT or Apache-2.0');
    assert.ok(lic.includes(f), f + ' has its licence text');
    assert.deepEqual(bytes(f), fs.readFileSync(path.join(here, '..', 'docs', 'jobs', 'prism-samples', 'files', f)));
  }
});

test('pzfx: sbp (one column, 12 values)', () => {
  const r = read(bytes('sbp.pzfx'));
  assert.equal(r.ok, true); assert.equal(r.tables.length, 1); assert.equal(r.binaryParts, 1);
  assert.deepEqual(r.warnings.map(w => w.code), ['analyses-not-read']);
  const t = r.tables[0];
  assert.deepEqual([t.id, t.title, t.kind, t.tableType, t.rowTitles, t.x, t.rows, t.values, t.blanks], ['Table0', 'SBP', 'column', 'OneWay', null, null, 12, 12, 0]);
  assert.deepEqual(t.groups.map(g => [g.title, g.replicates, g.subTitles]), [['SBP', 1, null]]);
  assert.deepEqual(t.groups[0].values.slice(0, 4), [[179.2], [173.1], [168.8], [132]]);
  assert.deepEqual(t.groups[0].values[11], [133.4]);
  close(sum(t.groups[0]), 1733.2);
});

test('pzfx: geneY (two columns of unequal length: the shorter one ends in blanks, counted)', () => {
  const t = read(bytes('geneY.pzfx')).tables[0];
  assert.deepEqual([t.title, t.kind, t.rows, t.values, t.blanks], ['GeneY_ExpressionLevel', 'column', 30, 55, 5]);
  assert.deepEqual(t.groups.map(g => [g.title, g.replicates, count(g)]), [['Control', 1, 25], ['Treatment', 1, 30]]);
  assert.equal(t.groups[0].values[0][0], 2.3494005251808);
  assert.equal(t.groups[0].values[24][0], 0.0668939677021148);
  assert.equal(t.groups[0].values[25][0], null);
  assert.equal(t.groups[1].values[29][0], 2.55669821746983);
  close(sum(t.groups[0]), 47.847033402); close(sum(t.groups[1]), 109.140837064);
});

test('pzfx: exponential-decay (X column, two Y columns of two replicates; no binary part)', () => {
  const r = read(bytes('exponential-decay.pzfx')), t = r.tables[0];
  assert.equal(r.binaryParts, 0); assert.deepEqual(r.warnings, []);
  assert.deepEqual([t.title, t.kind, t.xFormat, t.yFormat, t.rows, t.values, t.blanks], ['Exponential Decay', 'xy', 'numbers', 'replicates', 10, 50, 0]);
  assert.deepEqual([t.x.title, t.x.replicates], ['Time (min)', 1]);
  assert.deepEqual(t.x.values.map(v => v[0]).slice(0, 3), [0, 5, 10]); assert.equal(t.x.values[9][0], 120);
  close(sum(t.x), 395);
  assert.deepEqual(t.groups.map(g => [g.title, g.replicates, count(g)]), [['Control', 2, 20], ['Treated', 2, 20]]);
  assert.deepEqual(t.groups[0].values[1], [82.5, 85.1]);
  assert.equal(t.groups[1].values[9][1], 11.5);
  close(sum(t.groups[0]), 834.9); close(sum(t.groups[1]), 1165.7);
});

test('pzfx: lungcancer (survival: time, an event code per group, blanks kept apart from numbers; the second copy of X is not a column)', () => {
  const r = read(bytes('lungcancer.pzfx')), t = r.tables[0];
  assert.deepEqual(r.warnings.map(w => w.code), ['analyses-not-read']);
  assert.deepEqual([t.title, t.kind, t.rows], ['lungcancer', 'survival', 137]);
  assert.equal(count(t.x), 137); close(sum(t.x), 16663);
  assert.deepEqual(t.x.values.slice(0, 2), [[72], [411]]);
  assert.deepEqual(t.groups.map(g => [g.title, g.replicates, count(g), sum(g)]), [['standard', 1, 69, 64], ['test', 1, 68, 64]]);
  assert.equal(t.groups[1].values[0][0], null); assert.equal(t.groups[1].values[136][0], 1);
  assert.equal(t.groups[0].values[69][0], null, 'past the end of the shorter column');
  assert.equal(t.values, 137 + 69 + 68); assert.equal(t.blanks, 68 + 69);
});

test('pzfx: Fig2 (two nested tables; column titles inside markup, sub-column titles, an empty row-titles column)', () => {
  const r = read(bytes('Fig2.pzfx'));
  assert.equal(r.tables.length, 2);
  assert.deepEqual(r.tables.map(t => [t.id, t.title, t.kind, t.tableType, t.rows, t.rowTitles, t.values]), [['Table0', 'unstimulated', 'nested', 'TwoWay', 1, null, 6], ['Table1', 'activated', 'nested', 'TwoWay', 1, null, 6]]);
  assert.deepEqual(r.tables[0].groups, [
    { title: 'Donor 21', replicates: 2, subTitles: ['15 min', '1 day'], values: [[71.3, 49.93]] },
    { title: 'Donor 26', replicates: 2, subTitles: ['15 min', '1 day'], values: [[67.2, 42.29]] },
    { title: 'Donor 22', replicates: 2, subTitles: ['15 min', '1 day'], values: [[53.5, 37.38]] }]);
  assert.deepEqual(r.tables[1].groups.map(g => g.values[0]), [[90.7, 70.7], [91.8, 81.7], [92.5, 84.7]]);
});

test('pzfx: basic rules on every sample: each cell is a number, a blank or reported; text gives what bytes give; no personal data comes out', () => {
  for (const f of FILES) {
    const r = read(bytes(f));
    assert.equal(r.ok, true, f);
    for (const t of r.tables) {
      const cells = [...t.groups, ...(t.x ? [t.x] : [])].reduce((n, g) => n + g.replicates * t.rows, 0);
      assert.equal(t.values + t.blanks + t.unread.length + t.marked.length, cells, f);
      assert.deepEqual(t.unread, [], f); assert.deepEqual(t.marked, [], f);
      for (const k of ['title', 'kind', 'rowTitles', 'x', 'groups', 'rows', 'values', 'blanks', 'unread']) assert.ok(k in t, f + ': the keys of a prism-export.js table');
    }
    assert.deepEqual(read(bytes(f).toString('utf8')), r, f);
    const out = JSON.stringify(r);
    for (const secret of ['pinaraksoy', 'Login', 'DateTime', '2019-02-28', '2023-07-28', 'Experiment', 'bin.base64']) assert.ok(!out.includes(secret), f + ': ' + secret);
    assert.ok(out.length < 20000, f + ': the binary part is not carried along');
  }
  /* the export reader still refuses the same files */
  assert.equal(P.readData(bytes('sbp.pzfx')).code, 'prism-file');
});

test('pzfx: blanks, row titles, numbered and standard characters, CDATA, self-closed cells, a name prefix', () => {
  const r = read(doc(`<x:Table xmlns:x="u" ID="Table7" TableType="TwoWay" YFormat="replicates" Replicates="2"><Title>A &amp; B &lt;1&gt; &#181;g &#x3b2; &quot;q&quot; &apos;s&apos;</Title>
    <RowTitlesColumn Width="1"><Subcolumn><d>r <![CDATA[<1>]]></d><d>r2</d></Subcolumn></RowTitlesColumn>
    <YColumn Subcolumns="2"><Title>G<Font face="x">amma</Font></Title><Subcolumn><d>1.5</d><d/></Subcolumn><Subcolumn><d></d><d> -2e1 </d></Subcolumn></YColumn></x:Table>`));
  assert.equal(r.ok, true);
  const t = r.tables[0];
  assert.equal(t.title, 'A & B <1> µg β "q" \'s\'');
  assert.deepEqual(t.rowTitles, ['r <1>', 'r2']);
  assert.deepEqual(t.groups, [{ title: 'Gamma', replicates: 2, subTitles: null, values: [[1.5, null], [null, -20]] }]);
  assert.deepEqual([t.kind, t.values, t.blanks], ['grouped', 2, 2]);
});

test('pzfx: what the reader does not know is said, never assumed', () => {
  /* a cell that is not a number is reported with its place, not read as blank */
  let r = read(one('<d>1</d><d>12*</d><d>1,5</d>'));
  assert.deepEqual(r.tables[0].unread, [{ group: 0, row: 1, replicate: 0, text: '12*' }, { group: 0, row: 2, replicate: 0, text: '1,5' }]);
  assert.deepEqual(r.tables[0].groups[0].values, [[1], ['12*'], ['1,5']]);
  assert.deepEqual(r.warnings.map(w => [w.code, w.table, w.count]), [['cells-not-numbers', 'Table0', 2]]);
  /* a cell carrying a mark (Prism can mark a value as left out): kept out of the values and listed (review 4, 28 Nov 2026) */
  r = read(one('<d>1</d><d Excluded="1">99</d>'));
  assert.deepEqual(r.tables[0].marked, [{ group: 0, row: 1, replicate: 0, marks: ['Excluded'], text: '99' }]);
  assert.deepEqual(r.tables[0].groups[0].values, [[1], [null]]);
  assert.deepEqual(r.warnings.map(w => w.code), ['cells-marked']);
  /* a table type or sub-column layout not seen in the samples */
  r = read(one('<d>1</d>', 'TableType="Contingency"'));
  assert.equal(r.tables[0].kind, null); assert.deepEqual(r.warnings.map(w => w.code), ['table-kind-unknown']);
  r = read(doc('<Table ID="Table0" TableType="TwoWay" YFormat="SDN"><YColumn Subcolumns="3"><Title>A</Title><Subcolumn><d>1</d></Subcolumn><Subcolumn><d>2</d></Subcolumn><Subcolumn><d>3</d></Subcolumn></YColumn></Table>'));
  assert.deepEqual(r.warnings.map(w => [w.code, w.format]), [['subcolumns-not-replicates', 'SDN']]);
  assert.equal(r.tables[0].yFormat, 'SDN');
  /* unknown columns and parts are named, a wrong sub-column count is said, a differing second X is not dropped silently */
  r = read(doc('<Odd/><Table ID="Table0" TableType="XY"><Note>n</Note><XColumn><Title>x</Title><Subcolumn><d>1</d></Subcolumn></XColumn><XAdvancedColumn><Title>x</Title><Subcolumn><d>2</d></Subcolumn></XAdvancedColumn><ZColumn><Subcolumn><d>5</d></Subcolumn></ZColumn><YColumn Subcolumns="2"><Title>y</Title><Subcolumn><d>3</d></Subcolumn></YColumn></Table>'));
  assert.deepEqual(r.warnings.map(w => w.code).sort(), ['column-not-read', 'column-not-read', 'parts-not-read', 'parts-not-read', 'subcolumn-count']);
  assert.deepEqual(r.warnings.filter(w => w.code === 'column-not-read').map(w => w.column), ['XAdvancedColumn', 'ZColumn']);
  assert.equal(r.tables[0].values, 2);
});

test('pzfx: refusals carry a code and a sentence: empty, over-size, binary, .prism zip, not a pzfx, no table', () => {
  refused(new Uint8Array(0), 'empty');
  refused('  \n', 'empty');
  refused(bytes('sbp.pzfx'), 'too-large', { maxBytes: 1000 });
  refused(one('<d>1</d>'.repeat(11)), 'too-large', { maxCells: 10 });
  refused(Buffer.from('PK\u0003\u0004document.json'), 'prism-zip');
  refused('PK\u0003\u0004document.json', 'prism-zip');
  refused(Buffer.concat([Buffer.from(one('<d>1</d>')), Buffer.from([0])]), 'not-text');
  refused(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]), 'not-text');
  refused('\tMale\tMale\nHap1\t1\t2\n', 'not-pzfx');
  refused('<?xml version="1.0"?><html><body/></html>', 'not-pzfx');
  refused('<?xml version="1.0"?><root><GraphPadPrismFile><Table/></GraphPadPrismFile></root>', 'not-pzfx');
  refused(doc('<Created/>'), 'no-tables');
  refused('<?xml version="1.0" encoding="ISO-8859-1"?><GraphPadPrismFile/>', 'xml-encoding');
});

test('pzfx: hostile XML is refused: document types, entity definitions and uses, deep nesting, broken markup', () => {
  const T = '<Table ID="Table0" TableType="OneWay"><YColumn><Title>A</Title><Subcolumn><d>&x;</d></Subcolumn></YColumn></Table>';
  refused('<?xml version="1.0"?><!DOCTYPE GraphPadPrismFile [<!ENTITY x SYSTEM "file:///etc/passwd">]><GraphPadPrismFile>' + T + '</GraphPadPrismFile>', 'xml-doctype');
  refused('<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x "&y;&y;&y;&y;"><!ENTITY y "zzzzzzzzzz">]><GraphPadPrismFile>' + T + '</GraphPadPrismFile>', 'xml-doctype');
  refused('<?xml version="1.0"?><!DOCTYPE GraphPadPrismFile SYSTEM "http://example.invalid/x.dtd"><GraphPadPrismFile>' + T + '</GraphPadPrismFile>', 'xml-doctype');
  refused('<GraphPadPrismFile><!ENTITY x "1">' + T + '</GraphPadPrismFile>', 'xml-doctype');
  refused('<GraphPadPrismFile>' + T + '</GraphPadPrismFile>', 'xml-entity');
  for (const e of ['&#0;', '&#xD800;', '&#1114112;', '&amp', '&nbsp;', '&#x;', '& ']) refused(one(`<d>1${e}</d>`), 'xml-entity');
  refused(doc('<Table ID="&x;"/>'), 'xml-entity');
  refused(doc('<a>'.repeat(40) + '</a>'.repeat(40)), 'xml-too-deep');
  for (const bad of ['<GraphPadPrismFile><Table></GraphPadPrismFile>', '<GraphPadPrismFile>', '<GraphPadPrismFile></GraphPadPrismFile><GraphPadPrismFile></GraphPadPrismFile>', '<GraphPadPrismFile><Table ID="a" ID="b"/></GraphPadPrismFile>',
    '<GraphPadPrismFile><Table ID=a/></GraphPadPrismFile>', '<GraphPadPrismFile><!-- never closed</GraphPadPrismFile>', '<GraphPadPrismFile><Table ID="x</GraphPadPrismFile>', '<GraphPadPrismFile></Table></GraphPadPrismFile>',
    '<GraphPadPrismFile><1a/></GraphPadPrismFile>', '<GraphPadPrismFile/>trailing', '<GraphPadPrismFile><a <b/></GraphPadPrismFile>', '<?xml version="1.0"']) refused(bad, 'xml-malformed');
  /* an entity or markup inside a comment or the skipped binary part is not acted on */
  const ok = read(doc('<!-- &x; <!DOCTYPE --><Template>&amp;AAAA</Template>' + T.replace('&x;', '4')));
  assert.equal(ok.ok, true); assert.equal(ok.tables[0].values, 1);
});

test('pzfx: damaged copies of a real file never throw and never hang: every result is ok or a coded refusal', () => {
  const src = bytes('geneY.pzfx');
  let seed = 20261128;
  const rnd = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed % n; };
  const seen = new Set();
  for (let k = 0; k < 400; k++) {
    const b = Buffer.from(src);
    const kind = k % 4;
    let input = b;
    if (kind === 0) input = b.subarray(0, rnd(b.length));                                   /* cut short */
    else if (kind === 1) for (let j = 0; j < 1 + rnd(4); j++) b[rnd(b.length)] = rnd(256);   /* bytes changed */
    else if (kind === 2) { const at = rnd(b.length), len = rnd(200); input = Buffer.concat([b.subarray(0, at), b.subarray(at + len)]); }   /* a piece removed */
    else { const at = rnd(b.length), from = rnd(b.length); input = Buffer.concat([b.subarray(0, at), b.subarray(from, from + rnd(300)), b.subarray(at)]); }   /* a piece repeated */
    let r;
    assert.doesNotThrow(() => { r = P.readPzfx(input); }, 'case ' + k);
    if (r.ok) { assert.ok(Array.isArray(r.tables) && r.tables.length >= 1); seen.add('ok'); }
    else { assert.ok(typeof r.code === 'string' && typeof r.message === 'string', 'case ' + k); seen.add(r.code); }
  }
  assert.ok(seen.has('xml-malformed') && seen.has('ok'), [...seen].join(', '));
});

test('pzfx: the source runs no content: no eval, no Function, no DOMParser, no fetch, no import', () => {
  for (const f of ['prism-pzfx.js', 'prism-export.js']) {
    const code = fs.readFileSync(path.join(web, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const banned of [/\beval\s*\(/, /\bnew Function\b/, /\bFunction\s*\(/, /DOMParser/, /\bfetch\s*\(/, /XMLHttpRequest/, /\bimport\s*\(/, /innerHTML/, /\brequire\s*\(/]) assert.ok(!banned.test(code), f + ' ' + banned);
  }
});

test('pzfx: the table kinds agree with prism-map.json', () => {
  const map = JSON.parse(fs.readFileSync(path.join(web, 'prism-map.json'), 'utf8'));
  for (const m of map.tables) {
    const r = read(one('<d>1</d>', `TableType="${m.tableType}"` + (m.extTableType ? ` ExtTableType="${m.extTableType}"` : '')));
    assert.equal(r.tables[0].kind, m.kind, m.tableType);
  }
});

/* ---------- fix round, 28 Nov 2026 (two reviews) ---------- */

test('pzfx review 1: empty sub-columns and columns count towards the size limit, so a small file cannot ask for a huge table (bounded time)', () => {
  const timed = (input, opts) => { const t0 = Date.now(), r = P.readPzfx(input, opts); return [r, Date.now() - t0]; };
  const wide = n => doc(`<Table ID="Table0" TableType="TwoWay"><YColumn><Title>A</Title><Subcolumn>${'<d>1</d>'.repeat(n)}</Subcolumn>${'<Subcolumn/>'.repeat(n)}</YColumn></Table>`);
  const many = n => doc(`<Table ID="Table0" TableType="OneWay"><YColumn><Title>A</Title><Subcolumn>${'<d>1</d>'.repeat(n)}</Subcolumn></YColumn>${'<YColumn/>'.repeat(n)}</Table>`);
  /* the reviewers' inputs: 160 KB took 20.7 s, 144 KB took 4.5 s */
  for (const [name, input] of [['wide 8000', wide(8000)], ['wide 16000', wide(16000)], ['many 8000', many(8000)]]) {
    const [r, ms] = timed(input);
    assert.equal(r.ok, false, name); assert.equal(r.code, 'too-large', name);
    assert.ok(ms < 2000, `${name}: refused in ${ms} ms`);
  }
  /* it is rows x sub-columns that is counted, not only the cells written: 40 cells here, 1,640 places */
  for (const input of [wide(40), many(40)]) assert.equal(P.readPzfx(input, { maxCells: 1000 }).code, 'too-large');
  assert.equal(P.readPzfx(wide(40), { maxCells: 2000 }).ok, true);
  /* the other column kinds count too, empty or not, and so do places summed over several tables */
  const tall = `<YColumn><Title>A</Title><Subcolumn>${'<d>1</d>'.repeat(300)}</Subcolumn></YColumn>`;
  for (const kind of ['XColumn', 'RowTitlesColumn', 'SubColumnTitles', 'XAdvancedColumn', 'OddColumn']) {
    assert.equal(P.readPzfx(doc(`<Table ID="Table0" TableType="XY">${tall}<${kind}>${'<Subcolumn/>'.repeat(3)}</${kind}></Table>`), { maxCells: 1000 }).code, 'too-large', kind);
    assert.equal(P.readPzfx(doc(`<Table ID="Table0" TableType="XY">${tall}${`<${kind}/>`.repeat(3)}</Table>`), { maxCells: 1000 }).code, 'too-large', kind + ' empty');
  }
  const small = '<Table ID="T" TableType="OneWay"><YColumn><Title>A</Title><Subcolumn><d>1</d><d>2</d></Subcolumn><Subcolumn/><Subcolumn/></YColumn></Table>';
  assert.equal(P.readPzfx(doc(small.repeat(10)), { maxCells: 100 }).ok, true);
  assert.equal(P.readPzfx(doc(small.repeat(30)), { maxCells: 100 }).code, 'too-large');
  /* a column tag with nothing in it, repeated, is counted as well */
  assert.equal(P.readPzfx(doc(`<Table ID="T" TableType="OneWay">${'<YColumn/>'.repeat(200)}</Table>`), { maxCells: 100 }).code, 'too-large');
  /* a table inside the limit with many blank places is still read, quickly, and its blanks are counted */
  const [ok, ms] = timed(wide(1000));
  assert.equal(ok.ok, true); assert.equal(ok.tables[0].values, 1000); assert.equal(ok.tables[0].blanks, 1000 * 1000);
  assert.ok(ms < 2000, `1000 x 1001 places read in ${ms} ms`);
});

test('pzfx review 4: a marked cell (Prism can mark a value as left out) never enters the values: null there, listed in marked with its text, and said', () => {
  const r = read(doc('<Table ID="Table0" TableType="OneWay"><Title>T</Title><YColumn Subcolumns="2"><Title>A</Title><Subcolumn><d>1</d><d Excluded="1">99</d><d>3</d></Subcolumn><Subcolumn><d Excluded="1">n/a</d><d></d><d Excluded="1"></d></Subcolumn></YColumn></Table>'));
  const t = r.tables[0];
  assert.deepEqual(t.groups[0].values, [[1, null], [null, null], [3, null]]);
  assert.deepEqual(t.marked, [{ group: 0, row: 1, replicate: 0, marks: ['Excluded'], text: '99' }, { group: 0, row: 0, replicate: 1, marks: ['Excluded'], text: 'n/a' }, { group: 0, row: 2, replicate: 1, marks: ['Excluded'], text: '' }]);
  assert.deepEqual([t.values, t.blanks, t.unread.length], [2, 1, 0], 'a marked cell is neither a value nor a blank nor unread');
  assert.equal(t.values + t.blanks + t.unread.length + t.marked.length, 6);
  assert.deepEqual(r.warnings.map(w => [w.code, w.count, w.table]), [['cells-marked', 3, 'Table0']]);
  assert.match(r.warnings[0].message, /left out/);
  /* the sum a caller would compute holds no excluded value */
  assert.equal(sum(t.groups[0]), 4);
  /* in an X column too */
  const x = read(doc('<Table ID="Table0" TableType="XY"><XColumn><Title>x</Title><Subcolumn><d Excluded="1">5</d></Subcolumn></XColumn><YColumn><Title>y</Title><Subcolumn><d>3</d></Subcolumn></YColumn></Table>')).tables[0];
  assert.deepEqual(x.x.values, [[null]]);
  assert.deepEqual(x.marked, [{ x: true, row: 0, replicate: 0, marks: ['Excluded'], text: '5' }]);
});

test('pzfx review 6: the Apache-2.0 sample carries the whole licence text, not a link to it', () => {
  const lic = fs.readFileSync(path.join(dir, 'LICENSES.md'), 'utf8');
  const part = lic.slice(lic.indexOf('## Fig2.pzfx'));
  for (const piece of ['Apache License', 'Version 2.0, January 2004', 'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION', '1. Definitions.', '2. Grant of Copyright License.', '3. Grant of Patent License.', '4. Redistribution.',
    '5. Submission of Contributions.', '6. Trademarks.', '7. Disclaimer of Warranty.', '8. Limitation of Liability.', '9. Accepting Warranty or Additional Liability.', 'END OF TERMS AND CONDITIONS']) assert.ok(part.includes(piece), piece);
  assert.ok(part.length > 11000, 'about 11 thousand characters of licence');
});
