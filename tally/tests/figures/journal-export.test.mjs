// Journal export (Daniel's want "Honest figures: every data point shown, at journal size, ready to submit"):
// every file TallyFigures.export writes is read back and its size compared with the width chosen.
// SVG width and height (mm), PDF MediaBox (pt), PNG pixels and pHYs, TIFF tags and EPS BoundingBox.
// Poppler and Pillow read the files back (test tools only); a tool that is not installed skips its test.
// Run from tally/:  node --test tests/figures/journal-export.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import vm from 'node:vm';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync, spawnSync } from 'node:child_process';
import { web, MODULE, silk } from '../../docs/design/figure-editor-trial/load.mjs';

const ctx = { Blob, Response, CompressionStream, DecompressionStream, TextEncoder, setTimeout };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(web, 'stats.js'), 'utf8'), ctx, { filename: 'stats.js' });
for (const f of [...MODULE, 'export.js']) vm.runInContext(fs.readFileSync(path.join(web, 'figures', f), 'utf8'), ctx, { filename: f });
const F = ctx.TallyFigures;
const PRESETS = JSON.parse(fs.readFileSync(path.join(web, 'figures', 'presets.json'), 'utf8')).presets;
F.make.preset = PRESETS.find(p => p.id === 'safe-common');
const ttf = n => new Uint8Array(fs.readFileSync(path.join(web, 'figures', 'fonts', `Inter-${n}.ttf`)));
F.export.fonts = { regular: ttf('Regular'), bold: ttf('Bold'), italic: ttf('Italic'), boldItalic: ttf('BoldItalic') };

/* A stand-in for the browser's canvas: a PNG of the asked size whose pixels are a known pattern (so TIFF can be checked). */
export const pixel = (x, y) => [(x * 7 + y) & 255, (x + y * 5) & 255, (x * 3 + y * 3) & 255];
const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function fakePng(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { const o = y * (w * 3 + 1); for (let x = 0; x < w; x++) raw.set(pixel(x, y), o + 1 + x * 3); }
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
F.export.raster = (svg, w, h) => Promise.resolve(fakePng(w, h));

const D = silk(), FIG = { description: { graph: 'dots', name: 'Silk productivity by diet' }, data: D };
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tally-journal-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));
const has = cmd => spawnSync(cmd, ['-v'], { stdio: 'ignore' }).error === undefined;
const py = mod => spawnSync('python3', ['-c', `import ${mod}`], { stdio: 'ignore' }).status === 0;
const bytesOf = async blob => Buffer.from(await blob.arrayBuffer());
const MM = 72 / 25.4;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what || ''}: ${a} is not within ${tol} of ${b}`);

/* Every width the menus offer: the widths of the page's preset, and of every journal preset. */
const WIDTHS = [...new Set(PRESETS.flatMap(p => [p.widths.single, p.widths.oneHalf, p.widths.double]).filter(Number.isFinite))].sort((a, b) => a - b);
const MENU = [89, 120, 183, 84, 173];   // the figure page's old menu and the page preset's: all must export exactly
const tryWidth = async (w, o) => { try { return await F.export(FIG, { widthMm: w, ...o }); } catch (e) { assert.equal(e.plain, true, String(e.cause || e)); return null; } };

test('SVG: width and height in mm equal the chosen width and the figure height, for every journal width', async () => {
  let made = 0;
  for (const w of WIDTHS) {
    const b = await tryWidth(w, { format: 'svg' }); if (!b) { assert.ok(!MENU.includes(w), w + ' mm must export'); continue; }
    made++;
    const s = (await bytesOf(b)).toString('utf8'), m = /^<svg [^>]*?width="([\d.]+)mm" height="([\d.]+)mm"/.exec(s);
    assert.ok(m, 'width and height in mm');
    near(+m[1], w, 0.1, `SVG width at ${w}`); near(+m[2], b.mm.h, 0.1, `SVG height at ${w}`);
    near(b.mm.w, w, 0.1, 'blob mm');
  }
  assert.ok(made >= 5, 'at least five widths exported: ' + made);
});

test('PDF: MediaBox in points equals the chosen width and height in mm', async () => {
  for (const w of WIDTHS) {
    const b = await tryWidth(w, { format: 'pdf' }); if (!b) { assert.ok(!MENU.includes(w), w + ' mm must export'); continue; }
    const t = (await bytesOf(b)).toString('latin1'), m = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(t);
    assert.ok(m, 'MediaBox');
    near(+m[1] / MM, w, 0.1, `PDF width at ${w}`); near(+m[2] / MM, b.mm.h, 0.1, `PDF height at ${w}`);
  }
});

test('PNG: pixels are mm / 25.4 x dpi and pHYs carries the dpi, so the file is the chosen size in mm', async () => {
  for (const w of WIDTHS) for (const dpi of [300, 600]) {
    const b = await tryWidth(w, { format: 'png', dpi }); if (!b) { assert.ok(!MENU.includes(w), w + ' mm must export'); continue; }
    const p = await bytesOf(b), pw = p.readUInt32BE(16), ph = p.readUInt32BE(20);
    assert.deepEqual([p.subarray(37, 41).toString('latin1'), p.readUInt32BE(41), p.readUInt32BE(45)], ['pHYs', Math.round(dpi / 0.0254), Math.round(dpi / 0.0254)]);
    const ppm = p.readUInt32BE(41);
    near(pw / ppm * 1000, w, 0.1, `PNG width at ${w} mm, ${dpi} dpi`); near(ph / ppm * 1000, b.mm.h, 0.1, `PNG height at ${w}, ${dpi}`);
  }
});

test('the figure page route (drawing from F.make at the chosen width, no widthMm) exports at that width in SVG, PDF and PNG', async () => {
  for (const w of MENU) {
    const made = F.make({ ...FIG.description, size: { w } }, D); if (!made.ok) continue;
    const input = { svg: made.svg, wMm: made.w, hMm: made.h, title: 'x' };
    near(made.w, w, 0.01, 'F.make width');
    for (const format of ['svg', 'pdf', 'png']) {
      const b = await F.export(input, { format, dpi: 300 });
      near(b.mm.w, w, 0.1, format + ' blob mm at ' + w);
    }
    const pdf = (await bytesOf(await F.export(input, { format: 'pdf' }))).toString('latin1'), m = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf);
    near(+m[1] / MM, w, 0.1, 'PDF width, page route'); near(+m[2] / MM, made.h, 0.1, 'PDF height, page route');
  }
});

test('PDF: Poppler reads the page size as the chosen width (independent reader)', { skip: !has('pdfinfo') && 'Poppler is not installed' }, async () => {
  for (const w of [84, 89, 120, 173, 183]) {
    const b = await F.export(FIG, { format: 'pdf', widthMm: w }), f = path.join(TMP, `w${w}.pdf`); fs.writeFileSync(f, await bytesOf(b));
    const m = /Page size:\s+([\d.]+) x ([\d.]+) pts/.exec(execFileSync('pdfinfo', [f], { encoding: 'utf8' }));
    near(+m[1] / MM, w, 0.1, `Poppler width at ${w}`); near(+m[2] / MM, b.mm.h, 0.1, `Poppler height at ${w}`);
  }
});

/* ---------- step 2: one list of widths, from presets.json ---------- */
test('widthChoices gives exactly the preset widths, narrowest first, for every preset', () => {
  for (const p of PRESETS) {
    const got = JSON.parse(JSON.stringify(F.presets.widthChoices(p))), want = ['single', 'oneHalf', 'double'].filter(k => Number.isFinite(p.widths[k])).map(k => ({ key: k, mm: p.widths[k] }));
    assert.deepEqual(got, want, p.id);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(F.presets.widthChoices(null))), []);
});

test('the export code types no journal width of its own (widths come from the preset through F.presets.widthChoices)', () => {
  for (const f of ['figures/export.js']) {
    const lines = fs.readFileSync(path.join(web, f), 'utf8').split('\n').filter(l => /(?<![\d.])(89|120|183)(?![\d.])/.test(l) && !/legacy|1200|\bpt\b|maxlength|chunk\.set|\bh: 120\b/.test(l));
    assert.deepEqual(lines.map(l => l.trim().slice(0, 100)), [], f);
  }
});

/* ---------- step 3: TIFF ---------- */
/* The tags, read here by the test's own small reader (a second reader, Pillow, follows below). */
function tags(b) {
  assert.equal(b.subarray(0, 4).toString('latin1'), 'II*\0');
  const at = b.readUInt32LE(4), n = b.readUInt16LE(at), t = {};
  const size = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8 };
  for (let i = 0; i < n; i++) {
    const o = at + 2 + 12 * i, id = b.readUInt16LE(o), type = b.readUInt16LE(o + 2), count = b.readUInt32LE(o + 4), inline = size[type] * count <= 4, v = inline ? o + 8 : b.readUInt32LE(o + 8), vals = [];
    for (let k = 0; k < count; k++) vals.push(type === 3 ? b.readUInt16LE(v + 2 * k) : type === 4 ? b.readUInt32LE(v + 4 * k) : type === 5 ? b.readUInt32LE(v + 8 * k) / b.readUInt32LE(v + 8 * k + 4) : b[v + k]);
    t[id] = vals;
  }
  assert.equal(b.readUInt32LE(at + 2 + 12 * n), 0, 'one image only');
  return t;
}
test('TIFF: baseline RGB, uncompressed, resolution tags equal the dpi, pixels equal the PNG drawn at the chosen width', async () => {
  for (const [w, dpi] of [[89, 300], [183, 600], [84, 300], [173, 1200]]) {
    const b = await F.export(FIG, { format: 'tiff', widthMm: w, dpi }), buf = await bytesOf(b), t = tags(buf);
    assert.equal(b.type, 'image/tiff');
    const px = Math.round(w / 25.4 * dpi), py = Math.round(b.mm.h / 25.4 * dpi);
    assert.deepEqual([t[256][0], t[257][0]], [px, py], 'ImageWidth, ImageLength');
    assert.deepEqual([t[258], t[259][0], t[262][0], t[277][0], t[284][0]], [[8, 8, 8], 1, 2, 3, 1], 'bits, no compression, RGB, 3 samples, chunky');
    assert.deepEqual([t[282][0], t[283][0], t[296][0]], [dpi, dpi, 2], 'XResolution, YResolution, inch');
    near(t[256][0] / t[282][0] * 25.4, w, 0.1, `TIFF width in mm at ${w} mm, ${dpi} dpi`);
    assert.equal(t[273].length, py); assert.equal(t[279].reduce((a, c) => a + c, 0), px * py * 3);
    for (const [x, y] of [[0, 0], [px - 1, 0], [0, py - 1], [px - 1, py - 1], [Math.floor(px / 2), Math.floor(py / 3)]]) assert.deepEqual([...buf.subarray(t[273][y] + 3 * x, t[273][y] + 3 * x + 3)], pixel(x, y), `colour at ${x},${y}`);
  }
});
test('TIFF: default 600 dpi; under 300 dpi is refused (journals ask for 300 at least)', async () => {
  const b = await F.export(FIG, { format: 'tiff', widthMm: 89 });
  assert.equal(tags(await bytesOf(b))[282][0], 600);
  await assert.rejects(F.export(FIG, { format: 'tiff', widthMm: 89, dpi: 150 }));
});
test('TIFF: Pillow reads it (independent reader): mode, size, dpi, colours', { skip: !py('PIL') && 'Pillow is not installed' }, async () => {
  const b = await F.export(FIG, { format: 'tiff', widthMm: 120, dpi: 300 }), f = path.join(TMP, 'fig.tiff'); fs.writeFileSync(f, await bytesOf(b));
  const out = execFileSync('python3', ['-I', '-c', 'import sys,json;from PIL import Image;i=Image.open(sys.argv[1]);i.load();print(json.dumps([i.mode,i.size,[round(float(v),2) for v in i.info["dpi"]],i.info.get("compression"),i.getpixel((5,7)),i.getpixel((i.size[0]-1,i.size[1]-1))]))', f], { encoding: 'utf8' });
  const [mode, size, dpi, comp, a, z] = JSON.parse(out), px = Math.round(120 / 25.4 * 300), py = Math.round(b.mm.h / 25.4 * 300);
  assert.deepEqual([mode, size, dpi, comp], ['RGB', [px, py], [300, 300], 'raw']);
  assert.deepEqual([a, z], [pixel(5, 7), pixel(px - 1, py - 1)]);
});

/* ---------- step 4: EPS ---------- */
/* No PostScript viewer is installed where this runs (no Ghostscript), so the test reads the file with its own small interpreter:
   known operators only, balanced gsave and grestore, every operator with its operands, and the position of every painted point. */
const PS_ARGS = { moveto: 2, lineto: 2, curveto: 6, closepath: 0, fill: 0, stroke: 0, gsave: 0, grestore: 0, newpath: 0, clip: 0, setgray: 1, setrgbcolor: 3, setlinewidth: 1, setlinecap: 1, setlinejoin: 1, setmiterlimit: 1, setdash: 'a' };
function readEps(text) {
  const body = text.split('\n').filter(l => !l.startsWith('%')).join('\n');
  const stack = [], saved = [], colours = new Set(), points = [], ops = { fill: 0, stroke: 0 };
  let ctm = [1, 0, 0, 1, 0, 0], col = [0, 0, 0], arr = null, depth = 0;
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const pt = (x, y) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]];
  const hex = c => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  for (const tok of body.match(/\[[^\]]*\]|\S+/g) || []) {
    if (/^-?[\d.]+(e-?\d+)?$/.test(tok)) { stack.push(+tok); continue; }
    if (tok[0] === '[') { stack.push(tok.slice(1, -1).trim().split(/\s+/).filter(Boolean).map(Number)); continue; }
    if (tok === 'concat') { const m = stack.pop(); assert.equal(m.length, 6); ctm = mul(ctm, m); continue; }
    assert.ok(tok in PS_ARGS, 'unknown operator ' + tok);
    const n = PS_ARGS[tok] === 'a' ? 2 : PS_ARGS[tok], a = stack.splice(stack.length - n, n); assert.equal(a.length, n, tok + ' operands');
    if (tok === 'gsave') { saved.push([ctm, col]); depth++; } else if (tok === 'grestore') { assert.ok(saved.length, 'grestore without gsave'); [ctm, col] = saved.pop(); depth--; }
    else if (tok === 'moveto' || tok === 'lineto') points.push(pt(a[0], a[1]));
    else if (tok === 'curveto') { points.push(pt(a[0], a[1]), pt(a[2], a[3]), pt(a[4], a[5])); }
    else if (tok === 'setgray') col = [a[0], a[0], a[0]]; else if (tok === 'setrgbcolor') col = a;
    else if (tok === 'fill') { ops.fill++; colours.add(hex(col)); } else if (tok === 'stroke') { ops.stroke++; colours.add(hex(col)); }
  }
  assert.equal(stack.length, 0, 'operands left over'); assert.equal(depth, 0, 'gsave and grestore balance');
  return { colours, points, ops };
}
const epsOf = async (input, o) => { const b = await F.export(input, { format: 'eps', ...o }); return { b, text: (await bytesOf(b)).toString('latin1') }; };

test('EPS: header, BoundingBox in points equals the width and height, nothing painted outside it', async () => {
  for (const w of [84, 89, 120, 173, 183]) {
    const { b, text } = await epsOf(FIG, { widthMm: w });
    assert.ok(text.startsWith('%!PS-Adobe-3.0 EPSF-3.0\n') && text.endsWith('%%EOF\n'));
    assert.ok(/^[\x09\x0a\x20-\x7e]*$/.test(text), 'seven-bit text');
    const bb = /%%BoundingBox: (\d+) (\d+) (\d+) (\d+)/.exec(text), hi = /%%HiResBoundingBox: 0 0 ([\d.]+) ([\d.]+)/.exec(text);
    assert.deepEqual([+bb[1], +bb[2]], [0, 0]);
    near(+hi[1] / MM, w, 0.1, `EPS width at ${w}`); near(+hi[2] / MM, b.mm.h, 0.1, `EPS height at ${w}`);
    assert.equal(+bb[3], Math.ceil(+hi[1] - 1e-6)); assert.equal(+bb[4], Math.ceil(+hi[2] - 1e-6));
    near(+bb[3], w * MM, 1, 'BoundingBox width in points'); near(+bb[4], b.mm.h * MM, 1, 'BoundingBox height in points');
    const r = readEps(text);
    for (const [x, y] of r.points) assert.ok(x >= -0.5 && x <= +hi[1] + 0.5 && y >= -0.5 && y <= +hi[2] + 0.5, `a point at ${x}, ${y} is outside the box`);
    assert.ok(r.ops.fill > 20 && r.ops.stroke > 3, 'the drawing is there: ' + JSON.stringify(r.ops));
  }
});
test('EPS: text is outlines (no font operators) and every character of the figure is drawn; colours are the figure\'s', async () => {
  const { text } = await epsOf(FIG, { widthMm: 89 }), svg = (await bytesOf(await F.export(FIG, { format: 'svg', widthMm: 89 }))).toString('utf8');
  assert.ok(!/findfont|selectfont|\bshow\b|setfont/.test(text), 'no font operators');
  const texts = [...svg.matchAll(/<text[^>]*>[^<]+<\/text>/g)].length, r = readEps(text);
  assert.ok(texts > 5 && r.ops.fill >= texts, `${r.ops.fill} fills for ${texts} pieces of text`);
  const want = new Set([...svg.matchAll(/(?:fill|stroke)="(#[0-9a-f]{6})"/gi)].map(m => m[1].toLowerCase()));
  for (const c of r.colours) assert.ok(want.has(c), `colour ${c} is not in the figure`);
  for (const c of want) assert.ok(r.colours.has(c), `colour ${c} of the figure is missing from the EPS`);
});
test('EPS: every word Poppler finds in the PDF has glyph outlines in the EPS at the same place', { skip: !has('pdftotext') && 'Poppler is not installed' }, async () => {
  const f = path.join(TMP, 'pos.pdf'); fs.writeFileSync(f, await bytesOf(await F.export(FIG, { format: 'pdf', widthMm: 89 })));
  const words = [...execFileSync('pdftotext', ['-bbox', f, '-'], { encoding: 'utf8' }).matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</g)].map(m => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], w: m[5] }));
  const { text } = await epsOf(FIG, { widthMm: 89 }), H = +/%%HiResBoundingBox: 0 0 [\d.]+ ([\d.]+)/.exec(text)[1], pts = readEps(text).points.map(([x, y]) => [x, H - y]);
  assert.ok(words.length > 4);
  for (const w of words) assert.ok(pts.filter(([x, y]) => x >= w.x0 - 1 && x <= w.x1 + 1 && y >= w.y0 - 1.5 && y <= w.y1 + 1.5).length >= Math.min(4, w.w.length * 2), `outlines for "${w.w}" at ${w.x0}, ${w.y0}`);
});
test('EPS: a semi-transparent colour is mixed with white and the person is told; the colour is not lost', async () => {
  const svg = '<svg width="50mm" height="30mm" viewBox="0 0 141.732 85.039" font-family="\'Inter\', Arial, sans-serif"><rect x="10" y="10" width="50" height="40" fill="#0072b2" fill-opacity="0.5"/></svg>';
  const b = await F.export({ svg, wMm: 50, hMm: 30, title: 'T (x)' }, { format: 'eps' }), t = (await bytesOf(b)).toString('latin1');
  assert.deepEqual([...b.notes], [F.export.WORDS.epsFlat]);
  const r = readEps(t); const got = [...r.colours][0].slice(1).match(/../g).map(h => parseInt(h, 16)), want = [0, 0x72, 0xb2].map(v => (1 - 0.5 * (1 - v / 255)) * 255);
  assert.equal(r.colours.size, 1); got.forEach((v, i) => near(v, want[i], 1, 'channel ' + i));
  assert.ok(t.includes('%%Title: T x'));
});
test('EPS: accented letters (composite glyphs) and bold and italic text have outlines', async () => {
  const svg = '<svg width="60mm" height="20mm" viewBox="0 0 170.079 56.693" font-family="\'Inter\', Arial, sans-serif"><text x="5" y="20" font-size="10">Café µg</text><text x="5" y="40" font-size="10" font-weight="bold" font-style="italic">Ångström</text></svg>';
  const t = (await bytesOf(await F.export({ svg, wMm: 60, hMm: 20, title: 'x' }, { format: 'eps' }))).toString('latin1'), r = readEps(t);
  assert.equal(r.ops.fill, 2);
  const ys = r.points.map(([, y]) => y); assert.ok(r.points.length > 100 && Math.min(...ys) >= 0 && Math.max(...ys) <= 56.7, `${r.points.length} points, y from ${Math.min(...ys)} to ${Math.max(...ys)}`);
});

/* ---------- fix round 1: a group's opacity and a part's own opacity multiply (EPS has no transparency, so they are mixed with white) ---------- */
const epsGray = async svg => readEps((await bytesOf(await F.export({ svg, wMm: 50, hMm: 30, title: 'T' }, { format: 'eps' }))).toString('latin1'));
const grayOf = r => { const c = [...r.colours]; assert.equal(c.length, 1); return parseInt(c[0].slice(1, 3), 16) / 255; };
const wrap = inner => `<svg width="50mm" height="30mm" viewBox="0 0 141.732 85.039" font-family="'Inter', Arial, sans-serif">${inner}</svg>`;
test('EPS: a group at 0.45 holding a rect at fill-opacity 0.35 paints 0.45 x 0.35 (as SVG and PDF do), not 0.35 alone', async () => {
  const g = await epsGray(wrap('<g opacity="0.45"><rect x="10" y="10" width="50" height="40" fill="#000000" fill-opacity="0.35"/></g>'));
  near(grayOf(g), 1 - 0.45 * 0.35, 0.005, 'gray');
});
test('EPS: nested groups multiply, and a stroke and a text fill carry the group factor too', async () => {
  const n = await epsGray(wrap('<g opacity="0.5"><g opacity="0.5"><rect x="10" y="10" width="50" height="40" fill="#000000" fill-opacity="0.8"/></g></g>'));
  near(grayOf(n), 1 - 0.5 * 0.5 * 0.8, 0.005, 'nested fill');
  const s = await epsGray(wrap('<g opacity="0.5"><rect x="10" y="10" width="50" height="40" fill="none" stroke="#000000" stroke-opacity="0.6"/></g>'));
  near(grayOf(s), 1 - 0.5 * 0.6, 0.005, 'stroke');
  const t = await epsGray(wrap('<g opacity="0.5"><text x="10" y="40" font-size="20" fill="#000000" fill-opacity="0.6">Hi</text></g>'));
  near(grayOf(t), 1 - 0.5 * 0.6, 0.005, 'text');
});
test('EPS: the dots graph with the interval behind has the same gray as the band times the group opacity', async () => {
  const { tally: tdir, src, FILES, fixtureFigure } = await import('./load.mjs');
  const c = {}; vm.createContext(c);
  vm.runInContext(fs.readFileSync(path.join(tdir, 'source', 'web', 'stats.js'), 'utf8'), c, { filename: 'stats.js' });
  for (const f of [...FILES, 'graphs.js', 'graphs-more.js']) vm.runInContext(fs.readFileSync(path.join(src, f), 'utf8'), c, { filename: f });
  const G = c.TallyFigures;
  const fig = fixtureFigure(G); fig.style.interval = { shape: null, place: 'behind' };
  const r = G.graphs.dots(fig, { yTitle: 'Y', groups: [{ name: 'A', values: [12, 14, 15, 15.5, 17, 18, 21] }, { name: 'B', values: [20, 22, 23, 25, 26, 28, 40] }] });
  assert.ok(r.ok);
  const m = /<g data-el="interval" opacity="0\.45"><rect[^>]*fill="(#[0-9a-f]{6})"[^>]*fill-opacity="0\.35"/.exec(r.svg); assert.ok(m, 'the band is in the drawing');
  const only = r.svg.match(/<g data-el="interval"[^>]*>.*?<\/g>/)[0];
  const e = await epsGray(wrap(only));
  const want = 1 - 0.45 * 0.35 * (1 - parseInt(m[1].slice(1, 3), 16) / 255);
  assert.ok([...e.colours].some(h => Math.abs(parseInt(h.slice(1, 3), 16) / 255 - want) < 0.005), `want gray ${want}, got ${[...e.colours]}`);
});
test('TIFF: one row (h = 1) keeps strip offset and byte count inline in tags 273 and 279', async () => {
  const keep = F.export.raster;
  F.export.raster = (svg, w) => Promise.resolve(fakePng(w, 1));
  try {
    const buf = await bytesOf(await F.export({ svg: wrap(''), wMm: 50, hMm: 30, title: 'T' }, { format: 'tiff', dpi: 300 })), t = tags(buf);
    assert.deepEqual(t[257], [1]);
    assert.deepEqual(t[273], [8]);
    assert.deepEqual(t[279], [t[256][0] * 3]);
  } finally { F.export.raster = keep; }
});
