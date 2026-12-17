/* Test for arrive.js: fill, questions and the .docx export. Run: node tests/arrive.test.cjs (copied from docs/design/arrive-2026-11-02/test.cjs; only the require path changed)
   MIT License, Copyright (c) 2026 Daniel Brady. */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { execFileSync, spawnSync } = require('child_process');
require('../source/web/arrive.js');
const T = globalThis.TallyArrive;
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

/* ---- the trial's design(), copied from trial-2026-11-02/trial.js so the test uses the same numbers ---- */
function design(A) {
  const G = Math.max(2, A.groups.length), k = A.housing === 'single' ? 1 : (A.perCage || 1);
  let cages = Math.floor(A.count / k); cages -= cages % G;
  const perGroup = cages / G, used = cages * k, mixed = A.housing === 'mixed';
  return { G, k, cages, perGroup, used, mixed, unit: mixed ? 'mouse' : (k > 1 ? 'cage' : 'mouse'), tooFew: perGroup < 2 };
}

/* ---- round 2: exactly the fields the trial asks today ---- */
const A2 = {
  field: 'Biology', orgs: ['animals'], species: 'mouse', strain: 'C57BL/6J', count: 24, sex: 'female',
  factor: 'fed', groups: ['regular chow', 'high-protein chow'], noControl: false, groupsDone: true,
  measure: 'muscle mass', mkind: 'amount', unit: ['mg', 'milligrams'], when: 'end', whenDetail: '', direction: 'either',
  housing: 'same', perCage: 3, stable: 'yes', placed: { '0-0': 0, '0-1': 1, '1-0': 2, '1-1': 3 }, smallest: 10,
};
const seals = { plan: 'a3f9c2d17e8b4c0a9f1e2d3c4b5a69788776655443322110', planAt: '2 November 2026, 14:02' };
const S2 = { A: A2, design: design(A2), seals };
const f2 = T.fill(S2);
const tally = f => f.reduce((o, x) => (o[x.status]++, o), { filled: 0, partly: 0, missing: 0 });

/* ---- round 3: the review's added fields ---- */
const A3 = Object.assign({}, A2, { strain: 'C57BL/6J <line & "A">', age: { start: '10 weeks' }, duration: '8 weeks', blinding: 'no',
  primary: 'muscle mass', measures: ['muscle mass', 'body weight'], source: 'supplier', endpoints: ['weight loss over 20%', 'hunched posture with reduced movement'],
  exclusion: { rules: ['sample damaged', 'measurement fault'] }, room: 'one room', operator: 'one person, one day' });
const S3 = { A: A3, design: design(A3), seals, engine: '1.0.0' };
const f3 = T.fill(S3);

/* ---- structure ---- */
ok(T.items.length === 38, '38 sub-items');
ok(new Set(T.items.map(i => i.id)).size === 38, 'ids unique');
ok(T.items.filter(i => i.set === 'E10').length === 22 && T.items.filter(i => i.set === 'RS').length === 16, '22 Essential, 16 Recommended');
ok(new Set(T.items.map(i => i.item)).size === 21, '21 items');
for (const f of [...f2, ...f3]) ok(['filled', 'partly', 'missing'].includes(f.status) && typeof f.text === 'string' && typeof f.source === 'string', `shape ${f.id}`);

/* ---- tolerance: nothing, or nonsense, gives 'missing' without throwing ---- */
for (const s of [undefined, {}, { A: {} }, { A: { groups: 'x', measures: 5 } }, { foo: 1 }]) {
  const r = T.fill(s); ok(r.length === 38, 'tolerant length');
  ok(r.every(x => x.status === 'missing'), 'empty state: all missing ' + JSON.stringify(s));
  T.questions(s);
}

/* ---- questions: none for filled items, none for author-only items, end-of-study ones only at the end ---- */
const q3 = T.questions(S3);
const filledIds = new Set(f3.filter(f => f.status === 'filled').map(f => f.id));
ok(q3.every(q => !filledIds.has(q.item)), 'no question for a filled item');
ok(q3.every(q => !['11', '12a', '17a', '17b', '18'].includes(q.item)), 'no question for author items');
ok(!q3.some(q => q.id === 'excluded' || q.id === 'adverse'), 'end-of-study questions held back in planning');
ok(q3.every(q => typeof q.q === 'string' && /\?|\.$/.test(q.q) && (q.kind === 'text' || (q.kind === 'choice' && q.options.length >= 2))), 'question shape');
ok(T.questions({ A: A3, design: design(A3), seals, stage: 'end' }).some(q => q.id === 'excluded'), 'end-of-study questions asked at the end');
ok(T.questions(S2).some(q => q.id === 'age'), 'round 2 asks age');
ok(!q3.some(q => q.id === 'age'), 'round 3 does not ask age');
ok(T.questions(S2).find(q => q.id === 'age').q === 'How old will the mice be when the diets start?', 'age wording, future');
ok(T.questions(Object.assign({}, S2, { tense: 'past' })).find(q => q.id === 'age').q === 'How old were the mice when the diets started?', 'age wording, past');

/* answering every question fills every 'now' item */
const answers = {};
for (const q of T.questions(S3)) answers[q.id] = q.kind === 'choice' ? q.options[0].value : 'Answer to ' + q.id;
const f3a = T.fill(Object.assign({}, S3, { arrive: answers }));
const nowLeft = f3a.filter(f => f.when === 'now' && f.status !== 'filled');
ok(nowLeft.length === 0, 'all now-items filled after Finish ARRIVE: ' + nowLeft.map(f => f.id).join(' '));

/* end of study with results */
const SE = Object.assign({}, S3, { arrive: answers, stage: 'end', seals: Object.assign({ data: 'b'.repeat(64) }, seals),
  results: { n: [4, 4], desc: [{ mean: 120.4, sd: 9.1, n: 4 }, { mean: 131.0, sd: 8.7, n: 4 }], comps: [{ a: 1, b: 0, est: 1.088, lo: 0.98, hi: 1.21 }], excluded: [], events: [] } });
const fe = T.fill(SE);
ok(['3b', '3c', '10a', '10b', '16b'].every(id => fe.find(f => f.id === id).status === 'filled'), 'end items filled from results');
ok(fe.filter(f => f.status !== 'filled').map(f => f.id).join(' ') === '11 12a 17a 17b 18', 'only the author items stay open');

/* ---- .docx ---- */
const when = new Date(2026, 10, 2, 14, 2, 0);
const bytes = T.docx(fe, { title: 'ARRIVE 2.0 checklist', study: 'High-protein chow and muscle mass in C57BL/6J mice', recordId: 'TLY-20261102-T002-A3F9C2', date: '2 November 2026', when });
ok(bytes instanceof Uint8Array && bytes.length > 2000, 'docx bytes');

function unzip(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let e = b.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  ok(e === b.length - 22, 'EOCD at the end, no comment');
  const n = dv.getUint16(e + 10, true), cdSize = dv.getUint32(e + 12, true), cdOff = dv.getUint32(e + 16, true);
  ok(cdOff + cdSize === e, 'central directory runs up to the EOCD');
  const out = {}; let p = cdOff;
  for (let i = 0; i < n; i++) {
    ok(dv.getUint32(p, true) === 0x02014b50, 'central header signature');
    const method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true), cs = dv.getUint32(p + 20, true), us = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    const name = Buffer.from(b.subarray(p + 46, p + 46 + nl)).toString('utf8');
    ok(method === 0 && cs === us, 'stored, not compressed: ' + name);
    ok(dv.getUint32(lo, true) === 0x04034b50, 'local header signature: ' + name);
    const lnl = dv.getUint16(lo + 26, true), lxl = dv.getUint16(lo + 28, true);
    ok(Buffer.from(b.subarray(lo + 30, lo + 30 + lnl)).toString('utf8') === name, 'local name matches');
    ok(dv.getUint32(lo + 14, true) === crc, 'local CRC matches central');
    const data = b.subarray(lo + 30 + lnl + lxl, lo + 30 + lnl + lxl + cs);
    ok(T.crc32(data) === crc, 'CRC32 correct: ' + name);
    if (require('zlib').crc32) ok(require('zlib').crc32(data) === crc, 'CRC32 agrees with zlib: ' + name);
    out[name] = Buffer.from(data).toString('utf8');
    p += 46 + nl + xl + cl;
  }
  return out;
}
const parts = unzip(bytes);
ok(Object.keys(parts)[0] === '[Content_Types].xml', '[Content_Types].xml first');
for (const k of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/_rels/document.xml.rels', 'word/styles.xml', 'docProps/core.xml']) ok(k in parts, 'part present: ' + k);

/* a strict XML well-formedness check: tags nest, attributes quoted, only the five entities or numeric references */
function wellFormed(s, name) {
  let i = s.startsWith('<?xml') ? s.indexOf('?>') + 2 : 0; const stack = []; let root = 0;
  const NAME = /^[A-Za-z_][\w.\-]*(:[A-Za-z_][\w.\-]*)?/;
  while (i < s.length) {
    const lt = s.indexOf('<', i);
    const text = s.slice(i, lt < 0 ? s.length : lt);
    if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(text)) throw new Error(`${name}: bad entity near ${i}`);
    if (!stack.length && text.trim()) throw new Error(`${name}: text outside the root`);
    if (lt < 0) break;
    const gt = s.indexOf('>', lt); if (gt < 0) throw new Error(`${name}: unclosed tag`);
    let tag = s.slice(lt + 1, gt);
    if (tag[0] === '/') { const nm = tag.slice(1).trim(); if (stack.pop() !== nm) throw new Error(`${name}: mismatched </${nm}>`); }
    else {
      const self = tag.endsWith('/'); if (self) tag = tag.slice(0, -1);
      const m = tag.match(NAME); if (!m) throw new Error(`${name}: bad tag name <${tag.slice(0, 20)}`);
      const rest = tag.slice(m[0].length); const seen = new Set();
      if (!/^(\s+[A-Za-z_][\w.\-:]*\s*=\s*("[^"<]*"|'[^'<]*'))*\s*$/.test(rest)) throw new Error(`${name}: bad attributes in <${m[0]}>`);
      for (const a of rest.matchAll(/([A-Za-z_][\w.\-:]*)\s*=/g)) { if (seen.has(a[1])) throw new Error(`${name}: repeated attribute ${a[1]}`); seen.add(a[1]); }
      if (!stack.length) { if (root++) throw new Error(`${name}: two roots`); }
      if (!self) stack.push(m[0]);
    }
    i = gt + 1;
  }
  if (stack.length || root !== 1) throw new Error(`${name}: not closed (${stack.join(' ')})`);
  return true;
}
for (const [k, v] of Object.entries(parts)) ok(wellFormed(v, k), 'well-formed: ' + k);
/* a second, independent parser when Python is present */
const py = spawnSync('python3', ['-I', '-c', 'import sys,xml.dom.minidom as m; m.parseString(sys.stdin.buffer.read()); print("ok")'], { input: parts['word/document.xml'] });
if (py.status === 0 || py.error) ok(py.error || String(py.stdout).trim() === 'ok', 'document.xml parses in Python');
else ok(false, 'Python XML parser rejected document.xml: ' + py.stderr);

const doc = parts['word/document.xml'];
ok((doc.match(/<w:tr>|<w:tr /g) || []).length === 1 + 2 + 38, 'header row, two set rows and 38 item rows');
ok(doc.includes('C57BL/6J &lt;line &amp; &quot;A&quot;&gt;'), 'text from the user is escaped');
ok(doc.includes('CC0 1.0') && doc.includes('e3000410'), 'ARRIVE credit present');
ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(doc), 'no control characters');
ok(T.docx(T.fill({ A: { strain: 'bad\u0001\u0007char' , groups: ['a\u0000', 'b'] } }), {}).length > 0, 'control characters stripped');

/* ---- write the files, and convert with LibreOffice when it is installed ---- */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tally-arrive-'));
const file = path.join(dir, 'arrive-checklist.docx');
fs.writeFileSync(file, bytes);
fs.writeFileSync(path.join(dir, 'arrive-plan-stage.docx'), T.docx(T.fill(S2), { study: 'Plan stage (round 2 fields only)', when }));
const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['soffice']);
if (which.status === 0) {
  const r = spawnSync('soffice', ['--headless', '--norestore', `-env:UserInstallation=file://${dir}/lo-profile`, '--convert-to', 'pdf', '--outdir', dir, file], { timeout: 120000 });
  const pdf = path.join(dir, 'arrive-checklist.pdf');
  ok(r.status === 0 && fs.existsSync(pdf) && fs.statSync(pdf).size > 1000, 'LibreOffice converted the .docx to PDF');
  const txt = spawnSync('pdftotext', [pdf, '-']);
  if (txt.status === 0) { const t = String(txt.stdout); ok(t.includes('Essential 10') && t.includes('21b') && t.includes('Welch'), 'PDF holds the table text'); }
  /* round trip: LibreOffice reads our .docx and writes its own; the table must survive */
  const rt = spawnSync('soffice', ['--headless', '--norestore', `-env:UserInstallation=file://${dir}/lo-profile`, '--convert-to', 'odt', '--outdir', dir, file], { timeout: 120000 });
  ok(rt.status === 0 && fs.existsSync(path.join(dir, 'arrive-checklist.odt')), 'LibreOffice opens it as an editable document');
} else console.log('soffice not installed: PDF smoke test skipped');

console.log(`round 2 (trial today): ${JSON.stringify(tally(f2))}; questions ${T.questions(S2).length}`);
console.log(`round 3 (review fields): ${JSON.stringify(tally(f3))}; questions ${q3.length}`);
console.log(`after Finish ARRIVE: ${JSON.stringify(tally(f3a))}; end of study: ${JSON.stringify(tally(fe))}`);
console.log(`files in ${dir}`);
console.log(`${passed} checks passed`);
