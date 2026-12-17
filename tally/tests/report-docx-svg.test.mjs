// report-docx.js: SVG sanitising and dimension guard. Run from tally/: node --test tests/report-docx-svg.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../source/web/report-docx.js');
const OPEN = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">', CLOSE = '</svg>';
const svgOf = inner => OPEN + inner + CLOSE;
const png = new Uint8Array([137, 80, 78, 71]);
const text = u8 => new TextDecoder().decode(u8);
// the stored entries are uncompressed, so the part text can be searched in the raw file
const build = fig => text(D.build([{ kind: 'figure', png, wMm: 50, hMm: 40, caption: [], ...fig }], { title: 't' }));

test('clean SVG kept', () => {
  const s = svgOf('<g><rect x="1" y="1" width="3" height="3" fill="url(#a)"/><text>Hi</text></g>');
  assert.equal(D.cleanSvg(s), s);
  assert.ok(build({ svg: s }).includes('figure1.svg'));
});
test('leading xml declaration stripped, exactly one declaration in output', () => {
  const count = o => (o.match(/<\?xml/g) || []).length, base = count(build({}));
  const out = build({ svg: '<?xml version="1.0"?>\n' + svgOf('<g/>') });
  assert.equal(count(out) - base, 1);
});
test('control characters stripped', () => {
  assert.equal(D.cleanSvg(svgOf('<text>a\u0001b\u0008c</text>')), svgOf('<text>abc</text>'));
});
test('dangerous constructs rejected, figure falls back to PNG only', () => {
  const bad = [
    '<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg"/>', '<!ENTITY x "y">', '<script>1</script>', '<foreignObject/>',
    '<rect onclick="x()"/>', '<rect onload = "x()"/>', '<image href="http://e.com/a.png"/>', '<image xlink:href="https://e.com/a.png"/>',
    '<image src="a.png"/>', '<a href="javascript:alert(1)"/>', '<image href="data:image/png;base64,AA"/>',
    '<style>@import "x.css";</style>', '<rect fill="url(http://e.com/x)"/>',
  ];
  for (const b of bad) {
    const s = b.startsWith('<svg') || b.startsWith('<!DOCTYPE') ? b : svgOf(b);
    assert.equal(D.cleanSvg(s), '', b);
  }
  const out = build({ svg: svgOf('<script>1</script>') });
  assert.ok(!out.includes('figure1.svg') && out.includes('figure1.png'));
});
test('non-string or empty svg never throws', () => {
  for (const v of [undefined, null, 5, {}, '', '   ']) assert.equal(D.cleanSvg(v), '');
});
test('NaN, Infinity, 0 dimensions drop the figure', () => {
  for (const bad of [NaN, Infinity, -Infinity, 0, -1]) {
    assert.ok(!build({ wMm: bad }).includes('figure1.png'), 'w ' + bad);
    assert.ok(!build({ hMm: bad }).includes('figure1.png'), 'h ' + bad);
  }
  assert.ok(build({}).includes('figure1.png'));
});
