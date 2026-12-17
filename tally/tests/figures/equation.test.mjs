// Tests of TallyFigures.equation (tally/source/web/figures/equation.js): the reader for typed formulas, the tree,
// the layout, LaTeX and plain text, and an equation through TallyFigures.export (PDF, PNG) and on a page.
// Poppler and Chromium read the files back; KaTeX, when it is installed, parses the LaTeX (a test tool only,
// never part of the page). A tool that is not installed skips its test.
// Copied on 23 November 2026 from docs/design/figure-editor-trial/equation.test.mjs so that npm test runs it; only the import path changed.
// Run from tally/:  npm test   (or: node --test tests/figures/equation.test.mjs)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from '../start-dashboard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import vm from 'node:vm';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
import { here, web, MODULE, silk } from '../../docs/design/figure-editor-trial/load.mjs';   // here = the try-out folder (its built page)

const ctx = { Blob, Response, CompressionStream, DecompressionStream, TextEncoder, setTimeout };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(web, 'stats.js'), 'utf8'), ctx, { filename: 'stats.js' });
for (const f of [...MODULE, 'export.js']) vm.runInContext(fs.readFileSync(path.join(web, 'figures', f), 'utf8'), ctx, { filename: f });
const F = ctx.TallyFigures;
F.make.preset = JSON.parse(fs.readFileSync(path.join(web, 'figures', 'presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
const ttf = n => new Uint8Array(fs.readFileSync(path.join(web, 'figures', 'fonts', `Inter-${n}.ttf`)));
F.export.fonts = { regular: ttf('Regular'), bold: ttf('Bold'), italic: ttf('Italic'), boldItalic: ttf('BoldItalic') };
const SRC = fs.readFileSync(path.join(web, 'figures', 'equation.js'), 'utf8');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'tally-equation-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));
const has = cmd => spawnSync(cmd, ['-v'], { stdio: 'ignore' }).error === undefined;
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8' });
const plainTree = v => JSON.parse(JSON.stringify(v));   // out of the vm context, for deepEqual
const tree = line => { const r = F.equation.read(line); assert.equal(r.ok, true, line + ': ' + r.message); return plainTree(r.expr); };
const num = v => ({ t: 'num', v }), col = name => ({ t: 'col', name }), op = (o, a, b) => ({ t: 'op', op: o, a, b }), neg = a => ({ t: 'neg', a }), pow = (a, b) => ({ t: 'pow', a, b });

const GOOD = [
  'ratio = (A - B) / sqrt(n)',
  'z = (x - mean(x)) / sd(x)',
  'sigma_x = sqrt(sum((x - mean(x))^2) / (n - 1))',
  'BMI (kg/m^2) = [Body mass] / Height^2',
  'y = 2e-3 * exp(-k * t) + log10(x_i)^2 - root(a + b, 3)',
  'q = a^b^c + (a^b)^c + a^-2 + a / b / c + a / (b * c) + -a^2',
  'a = -(b - c) - (-d) + 2x + abs(a / b)^2',
  'c (µg mL^-1) = A / (epsilon * l) * 1e6',
  'f = ln(x) + log(x) + log(x, 2) + log2(x) + exp(a / b) + exp(-x^2)',
  'm = max(a, b, c) - min(a, b) + round(x, 2) + median(x) + cbrt(x)',
  'v = pi * r^2 * h + alpha_0 + Delta * [Dose (mg)]',
  '(a + b) * (c - d) / 2',
  'w = x^(a + b) + x^(1 / 2) + 2(a + b) + 0.10 + .5',
];

/* ---------- the reader ---------- */
test('reader: precedence, associativity and unary minus give the expected trees', () => {
  assert.deepEqual(tree('a - b - c'), op('-', op('-', col('a'), col('b')), col('c')));
  assert.deepEqual(tree('a - (b - c)'), op('-', col('a'), op('-', col('b'), col('c'))));
  assert.deepEqual(tree('a / b / c'), op('/', op('/', col('a'), col('b')), col('c')));
  assert.deepEqual(tree('a / (b * c)'), op('/', col('a'), op('*', col('b'), col('c'))));
  assert.deepEqual(tree('a + b * c'), op('+', col('a'), op('*', col('b'), col('c'))));
  assert.deepEqual(tree('a^b^c'), pow(col('a'), pow(col('b'), col('c'))));
  assert.deepEqual(tree('-x^2'), neg(pow(col('x'), num('2'))));
  assert.deepEqual(tree('(-x)^2'), pow(neg(col('x')), num('2')));
  assert.deepEqual(tree('2^-3'), pow(num('2'), neg(num('3'))));
  assert.deepEqual(tree('-a * b'), op('*', neg(col('a')), col('b')));
  assert.deepEqual(tree('2x'), op('*', num('2'), col('x')));
  assert.deepEqual(tree('2(a + b)'), op('*', num('2'), op('+', col('a'), col('b'))));
  assert.deepEqual(tree('a × b ÷ c − d · e'), tree('a * b / c - d * e'), 'the signs × ÷ − · are read as * / - *');
});
test('reader: numbers keep their digits; names, functions and units', () => {
  assert.deepEqual(tree('0.10'), num('0.10'));
  assert.deepEqual(tree('.5'), num('0.5'));
  assert.deepEqual(tree('12345678901234567890'), num('12345678901234567890'));
  assert.deepEqual(tree('1e-3'), op('*', num('1'), pow(num('10'), neg(num('3')))));
  assert.deepEqual(tree('2.5E6'), op('*', num('2.5'), pow(num('10'), num('6'))));
  assert.deepEqual(tree('[Body mass (kg)] / x_1'), op('/', col('Body mass (kg)'), col('x_1')));
  assert.deepEqual(tree('sqrt(x)'), { t: 'root', a: col('x') });
  assert.deepEqual(tree('cbrt(x)'), { t: 'root', a: col('x'), n: num('3') });
  assert.deepEqual(tree('root(x, n)'), { t: 'root', a: col('x'), n: col('n') });
  assert.deepEqual(tree('log10(x)'), { t: 'fn', name: 'log', args: [col('x'), num('10')] });
  assert.deepEqual(tree('max(a, 2)'), { t: 'fn', name: 'max', args: [col('a'), num('2')] });
  assert.deepEqual(tree('log + sum'), op('+', col('log'), col('sum')), 'a function name without brackets is a column');
  const r = plainTree(F.equation.read('  Body mass index  (kg m^-2) = w / h^2 '));
  assert.deepEqual([r.name, r.units], ['Body mass index', 'kg m^-2']);
  assert.deepEqual([F.equation.read('a + b').name, F.equation.read('a + b').units], [null, '']);
});
test('reader: bad input gives one plain sentence and never throws', () => {
  const W = F.equation.WORDS, cases = [
    ['', W.empty], ['   ', W.empty], ['x = ', W.early], ['x = a +', W.early], ['x = (a', W.open], ['x = sqrt(a', W.open], ['x = [Body mass', W.open],
    ['x = a)', 'We did not expect ")" at position 6.'], ['x = a b', 'We did not expect "b" at position 7.'], ['x = a $ b', 'We cannot read "$" at position 7.'],
    ['x = foo(2)', 'We do not know the function "foo".'], ['x = sqrt()', W.args.replace('{0}', 'sqrt')], ['x = ln(a, b)', W.args.replace('{0}', 'ln')], ['x = root(a)', W.args.replace('{0}', 'root')],
    ['x = y = z', W.equals], ['= a', W.noName], ['(kg) = a', W.noName], ['x (k$) = a', 'Units cannot contain "$".'], ['x = a * * b', 'We did not expect "*" at position 9.'],
    ['x = 1..2', 'We cannot read "." at position 6.'], ['x = a,b', 'We did not expect "," at position 6.'], ['x = "a"', 'We cannot read """ at position 5.'],
    ['x = ' + 'a+'.repeat(260) + 'a', W.long], ['x = ' + '('.repeat(60) + 'a' + ')'.repeat(60), W.deep], ['x = ' + '-'.repeat(60) + 'a', W.deep], ['x = ' + 'a^'.repeat(60) + 'a', W.deep],
    ['x = ' + 'a+'.repeat(220) + 'a', W.big], ['x = 漢', 'The figure font has no character "漢".'], ['x = [q\u0301]', 'A name cannot contain "U+0301".'], ['x = [a\u202eb]', 'A name cannot contain "U+202E".'],
    ['x = [' + 'n'.repeat(61) + ']', W.longName], ['x = constructor(1)', 'We do not know the function "constructor".'], ['x = toString(1)', 'We do not know the function "toString".'], ['x = __proto__ + 1', 'We cannot read "_" at position 5.'],
  ];
  for (const [line, want] of cases) {
    const r = F.equation(line);
    assert.equal(r.ok, false, line.slice(0, 40));
    assert.equal(r.message, want, line.slice(0, 40));
    assert.deepEqual([r.svg, r.w, r.h, r.latex, r.text], ['', 0, 0, '', '']);
    assert.ok(!/\bTally\b/.test(r.message) && !/\?$/.test(r.message) && !r.message.includes('—'));
  }
});
test('tree input: checked like typed text (types, depth, size, names); anything else is refused with a sentence', () => {
  const W = F.equation.WORDS;
  const many = x => ({ t: 'fn', name: 'max', args: Array(8).fill(x) }), wide = many(many(many(col('a'))));
  const loop = { t: 'neg' }; loop.a = loop;
  const bad = [
    [null, W.tree], [42, W.tree], [[], W.tree], [{}, W.tree], [{ expr: null }, W.tree], [{ expr: { t: 'evil' } }, W.tree], [{ expr: { t: 'op', op: '%', a: 1, b: 2 } }, W.tree],
    [{ expr: { t: 'num', v: 'alert(1)' } }, W.tree], [{ expr: NaN }, W.tree], [{ expr: { t: 'col', name: 7 } }, W.tree], [{ expr: { t: 'col', name: '' } }, W.noName],
    [{ expr: { t: 'col', name: 'a]b' } }, 'A name cannot contain "]".'], [{ expr: { t: 'col', name: 'a\u0000b' } }, 'A name cannot contain "U+0000".'],
    [{ expr: { t: 'fn', name: 'system', args: [1] } }, 'We do not know the function "system".'], [{ expr: { t: 'fn', name: 'hasOwnProperty', args: [1] } }, 'We do not know the function "hasOwnProperty".'],
    [{ expr: { t: 'fn', name: 'ln', args: [] } }, W.args.replace('{0}', 'ln')], [{ expr: wide }, W.big], [{ expr: loop }, W.big],
    [{ name: 'a=b', expr: 1 }, 'A name cannot contain "=".'], [{ name: 'x', units: 'k<g', expr: 1 }, 'Units cannot contain "<".'], [{ units: 'kg', expr: 1 }, W.noName],
  ];
  for (const [d, want] of bad) { const r = F.equation(d); assert.equal(r.ok, false); assert.equal(r.message, want); }
  const r = F.equation({ name: 'r', units: 'mm', expr: { t: 'op', op: '/', a: { t: 'num', v: -2 }, b: { t: 'num', v: '1e-3' } } });
  assert.equal(r.ok, true);
  assert.equal(r.text, 'r (mm) = -2 / (1 * 10^-3)', 'numbers given as values are put into the same form as typed ones');
});
test('no eval path: the source has no eval, Function, import or timers, and reads nothing from the page', () => {
  const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
  for (const word of [/\beval\s*\(/, /\bFunction\s*\(/, /\bnew\s+Function\b/, /\bimport\s*\(/, /\bsetTimeout\b/, /\bsetInterval\b/, /\bdocument\b/, /\bwindow\b/, /\binnerHTML\b/, /\bfetch\b/, /\brequire\s*\(/])
    assert.ok(!word.test(code), String(word));
  // a formula is never worked out: a division by zero or a huge power is only drawn
  for (const line of ['x = 1 / 0', 'x = 9^9^9^9', 'x = sqrt(-1)']) assert.equal(F.equation(line).ok, true, line);
});

/* ---------- plain text ---------- */
test('plain text: the line can be typed again and gives the same tree', () => {
  for (const line of GOOD) {
    const a = F.equation(line); assert.equal(a.ok, true, line + ': ' + a.message);
    const b = F.equation(a.text); assert.equal(b.ok, true, a.text + ': ' + b.message);
    assert.deepEqual(plainTree(b.tree), plainTree(a.tree), a.text);
    assert.equal(b.text, a.text);
    assert.equal(b.latex, a.latex);
    assert.ok(!/[\n\r\t]/.test(a.text));
  }
  const same = [['x = a-(b-c)', 'x = a - (b - c)'], ['x = a/(b*c)', 'x = a / (b * c)'], ['x = a/b*c', 'x = a / b * c'], ['x = a*(b/c)', 'x = a * (b / c)'], ['x = a^b^c', 'x = a^b^c'], ['x = (a^b)^c', 'x = (a^b)^c'],
    ['x = -x^2', 'x = -x^2'], ['x = (-x)^2', 'x = (-x)^2'], ['x = 2^-3', 'x = 2^-3'], ['x = a^(b+1)', 'x = a^(b + 1)'], ['x = -(a*b)', 'x = -(a * b)'], ['x = a - -b', 'x = a - (-b)'],
    ['x = 1e-3', 'x = 1 * 10^-3'], ['x = cbrt(a)', 'x = root(a, 3)'], ['x = log10(a)', 'x = log(a, 10)'], ['x = [ln] * [2nd] + [sqrt]', 'x = [ln] * [2nd] + [sqrt]'], ['x = [a]', 'x = a'], ['x = 2x', 'x = 2 * x']];
  for (const [typed, want] of same) assert.equal(F.equation(typed).text, want);
});

/* ---------- LaTeX ---------- */
const TEX_OK = new Set(['frac', 'sqrt', 'left', 'right', 'times', 'text', 'mathrm', 'operatorname', 'overline', 'sum', 'ln', 'log', 'exp', 'sin', 'cos', 'tan', 'min', 'max', 'cdot', 'circ', 'mu', 'Omega', 'pm', 'char',
  'textbackslash', 'textasciicircum', 'textasciitilde', 'textless', 'textgreater', 'textbar', ',', ' ', '{', '}', '$', '&', '#', '%', '_',
  'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega', 'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Phi', 'Psi']);
function texChecked(s) {
  for (const m of s.matchAll(/\\([A-Za-z]+|[^A-Za-z])/g)) assert.ok(TEX_OK.has(m[1]), 'command \\' + m[1] + ' in ' + s);
  let depth = 0, dollars = 0;
  for (let i = 0; i < s.length; i++) { if (s[i] === '\\') { i++; continue; } if (s[i] === '{') depth++; else if (s[i] === '}') { depth--; assert.ok(depth >= 0, s); } else if (s[i] === '$') dollars++; }
  assert.equal(depth, 0, 'braces balance in ' + s); assert.equal(dollars % 2, 0, s);
  assert.ok(!/[\n\r]/.test(s) && !/\^\^/.test(s) && !/[#%&~]/.test(s.replace(/\\./g, '')), 'no bare special character in ' + s);
}
test('LaTeX: the expected commands, from a fixed list only', () => {
  const tex = l => F.equation(l).latex;
  assert.equal(tex('ratio = (A - B) / sqrt(n)'), '\\text{ratio} = \\frac{A - B}{\\sqrt{n}}');
  assert.equal(tex('z = (x - mean(x)) / sd(x)'), 'z = \\frac{x - \\overline{x}}{\\operatorname{sd}\\left(x\\right)}');
  assert.equal(tex('sigma_x = sqrt(sum((x - mean(x))^2) / (n - 1))'), '\\sigma_{x} = \\sqrt{\\frac{\\sum {\\left(x - \\overline{x}\\right)}^{2}}{n - 1}}');
  assert.equal(tex('BMI (kg/m^2) = [Body mass] / Height^2'), '\\text{BMI}\\ (\\mathrm{kg/m^{2}}) = \\frac{\\text{Body mass}}{{\\text{Height}}^{2}}');
  assert.equal(tex('q = a^b^c + (a^b)^c'), 'q = {a}^{{b}^{c}} + {\\left({a}^{b}\\right)}^{c}', 'nested scripts are braced (no double superscript)');
  assert.equal(tex('y = root(x, 3) + log(x, 2) + ln(x) + exp(-k * t) + exp(a / b)'), 'y = \\sqrt[3]{x} + \\log_{2}\\left(x\\right) + \\ln\\left(x\\right) + \\mathrm{e}^{-k t} + \\exp\\left(\\frac{a}{b}\\right)');
  assert.equal(tex('c (µg mL^-1) = 2x * abs(y)'), 'c\\ (\\mathrm{\\mu g\\ mL^{-1}}) = 2 x \\times \\left|y\\right|');
  assert.equal(tex('x^(a / b)'), '{x}^{a/b}', 'a division inside a script is written on one line');
  for (const line of GOOD) texChecked(tex(line));
});
test('LaTeX: a name cannot open a command; every special character is escaped once', () => {
  const name = '\\input{/etc/passwd} $x$ 50% a_b #1 ~ ^ & <>|"';
  const r = F.equation({ name: 'y', expr: { t: 'col', name } });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.latex, "y = \\text{\\textbackslash{}input\\{/etc/passwd\\} \\$x\\$ 50\\% a\\_b \\#1 \\textasciitilde{} \\textasciicircum{} \\& \\textless{}\\textgreater{}\\textbar{}''}");
  texChecked(r.latex);
  assert.ok(!/\\input|\\write|\\def|\\catcode|\\include/.test(r.latex.replace(/\\textbackslash\{\}/g, '')));
  texChecked(F.equation({ name: 'μ_0', units: '% °C Ω·m', expr: { t: 'col', name: 'β-actin (µg)' } }).latex);
});
test('LaTeX: KaTeX parses every output (strict)', t => {
  let katex = null;
  for (const from of [import.meta.url, path.join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'x.js')]) { try { katex = createRequire(from)('katex'); break; } catch { /* next */ } }
  if (!katex) return t.skip('KaTeX is not installed (a test tool only); the command list and brace checks above still ran');
  for (const line of GOOD) { const s = F.equation(line).latex; assert.doesNotThrow(() => katex.renderToString(s, { throwOnError: true, strict: 'error', displayMode: true }), s); }
});

/* ---------- layout ---------- */
const PT = 72 / 25.4;
test('layout: the size is the drawing plus a margin; mm and viewBox agree; everything is inside', () => {
  for (const line of GOOD) for (const size of [6, 8, 12]) {
    const r = F.equation(line, { size });
    assert.equal(r.ok, true, line);
    const m = /^<svg [^>]*width="([\d.]+)mm" height="([\d.]+)mm" viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(r.svg);
    assert.ok(m, 'root');
    assert.deepEqual([+m[1], +m[2]], [r.w, r.h]);
    assert.ok(Math.abs(+m[3] - r.w * PT) < 0.02 && Math.abs(+m[4] - r.h * PT) < 0.02);
    for (const b of r.boxes) assert.ok(b.x >= -0.01 && b.y >= -0.01 && b.x + b.w <= r.w * PT + 0.02 && b.y + b.h <= r.h * PT + 0.02, `${line}: ${b.kind} ${b.str || ''} is inside`);
    const left = Math.min(...r.boxes.map(b => b.x)), right = Math.max(...r.boxes.map(b => b.x + b.w)), top = Math.min(...r.boxes.map(b => b.y)), bottom = Math.max(...r.boxes.map(b => b.y + b.h));
    assert.ok(left < size * 0.6 && r.w * PT - right < size * 0.6 && top < size * 0.6 && r.h * PT - bottom < size * 0.6, 'the margin is small: ' + line);
  }
  const a = F.equation('y = a + b', { size: 8 }), b = F.equation('y = a + b', { size: 16 });
  assert.ok(Math.abs(b.w / a.w - 2) < 0.02 && Math.abs(b.h / a.h - 2) < 0.02, 'twice the text size, twice the figure');
});
test('layout: no text is under 6 pt, whatever the style and however deep the scripts', () => {
  for (const size of [1, 4, 6, 7, 8, 10]) for (const line of [...GOOD, 'x = a^b^c^d^e_1', 'x = root(a, n^2)^k_j', 'u (m^2 s^-1) = a_1^2']) {
    const r = F.equation(line, { size });
    const sizes = [...r.svg.matchAll(/font-size="([\d.]+)"/g)].map(m => +m[1]);
    assert.ok(sizes.length > 0 && Math.min(...sizes) >= 6, `${line} at ${size} pt: ${Math.min(...sizes)}`);
    assert.equal(Math.min(...r.boxes.filter(b => b.kind === 'text').map(b => b.size)) >= 6, true);
  }
  assert.equal(F.equation('x = a', { size: 500 }).size, 72);
  assert.equal(F.equation('x = a').size, 8, 'the preset text size when the style gives none');
  assert.equal(F.equation.MIN_PT, F.export.MIN_PT);
});
test('layout: one baseline for the main line; a fraction sits on the maths axis; scripts are raised and lowered', () => {
  const r = F.equation('y = a + b - 2', { size: 10 }), texts = r.boxes.filter(b => b.kind === 'text');
  assert.deepEqual(plainTree(texts.map(b => b.str)), ['y', '=', 'a', '+', 'b', '−', '2']);
  for (const b of texts) assert.equal(b.baseline, r.baseline);
  for (let i = 1; i < texts.length; i++) assert.ok(texts[i].x >= texts[i - 1].x + texts[i - 1].w - 0.01, 'left to right');
  const f = F.equation('y = (a + b) / c', { size: 10 }), bar = f.boxes.find(b => b.kind === 'rule'), by = k => f.boxes.find(b => b.str === k);
  assert.ok(by('a').y + by('a').h < bar.y && by('b').y + by('b').h < bar.y && by('c').y > bar.y + bar.h, 'numerator above the bar, denominator below');
  assert.ok(Math.abs(bar.y + bar.h / 2 - (f.baseline - 3.33)) < 0.01, 'the bar is at the height of the middle of the minus sign');
  assert.ok(bar.x <= by('a').x && bar.x + bar.w >= by('b').x + by('b').w, 'the bar spans the longer part');
  assert.ok(Math.abs((by('c').x + by('c').w / 2) - (bar.x + bar.w / 2)) < 0.01, 'the shorter part is centred');
  assert.equal(by('y').baseline, f.baseline); assert.equal(by('=').baseline, f.baseline);
  const s = F.equation('y = x_i^2', { size: 10 }), g = k => s.boxes.find(b => b.str === k);
  assert.ok(g('2').baseline < s.baseline - 3 && g('i').baseline > s.baseline + 1 && g('2').size === 7 && g('i').size === 7);
  assert.ok(g('2').x >= g('x').x + g('x').w && g('i').x >= g('x').x + g('x').w && g('2').y + g('2').h <= g('i').y, 'the superscript is above the subscript, both after the letter');
  const it = k => s.boxes.find(b => b.str === k).italic;
  assert.deepEqual([it('y'), it('x'), it('i'), it('2')], [true, true, true, false], 'variables italic, numbers upright');
  const w = F.equation('rate = sin(theta) * Omega + [Body mass]', { size: 10 });
  assert.deepEqual(plainTree(w.boxes.filter(b => b.kind === 'text').map(b => [b.str, b.italic]).filter(p => /[a-zθΩ]/i.test(p[0]))), [['rate', false], ['sin', false], ['θ', true], ['Ω', false], ['Body mass', false]], 'words, functions and capital Greek upright');
});
test('layout: nothing overlaps (text with text, text with rules), in every example and size', () => {
  const hit = (a, b) => a.x < b.x + b.w - 0.02 && b.x < a.x + a.w - 0.02 && a.y < b.y + b.h - 0.02 && b.y < a.y + a.h - 0.02;
  for (const line of [...GOOD, 'x = f^2 + j_k + V^a_b', 'x = mean(f)^2 / mean(mean(b))', 'x = sqrt(sqrt(a / b) / sum(c / d))', 'x = abs(abs(a) / b)^(c / d)', 'x = (a / b)^2 * (c / (d / e))^-1', 'x (kg m^-2) = sum(a_i^2)^2']) for (const size of [6, 8, 14]) {
    const r = F.equation(line, { size }), solid = r.boxes.filter(b => b.kind !== 'line');
    assert.equal(r.ok, true, line);
    for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++)
      assert.ok(!hit(solid[i], solid[j]), `${line} at ${size} pt: ${solid[i].kind} "${solid[i].str || ''}" meets ${solid[j].kind} "${solid[j].str || ''}"`);
  }
});
test('drawing: only elements the export reads; colour from the style; all text escaped', () => {
  for (const line of GOOD) {
    const s = F.equation(line).svg, tags = new Set([...s.matchAll(/<([a-zA-Z]+)[\s>]/g)].map(m => m[1]));
    for (const tag of tags) assert.ok(['svg', 'title', 'desc', 'rect', 'g', 'text', 'path'].includes(tag), tag);
    assert.ok(!/<tspan|transform=|\sstyle=|href=|\son[a-z]+=/.test(s));
    for (const m of s.matchAll(/ d="([^"]*)"/g)) assert.match(m[1], /^[MLQ0-9 .-]+$/);
  }
  assert.match(F.equation('y = sqrt(a)', { colour: '#AA0000' }).svg, /<g data-el="equation" fill="#aa0000">.*stroke="#aa0000"/);
  assert.match(F.equation('y = a', { colour: 'red;"><script>' }).svg, /<g data-el="equation" fill="#000000">/);
  const r = F.equation({ name: 'a&b', expr: { t: 'col', name: '<script>alert("1")</script>' } });
  assert.equal(r.ok, true);
  assert.ok(!r.svg.includes('<script') && r.svg.includes('&lt;script&gt;alert(&quot;1&quot;)&lt;/script&gt;') && r.svg.includes('<title>a&amp;b</title>'));
});

/* ---------- export and the page ---------- */
const bytesOf = async blob => Buffer.from(await blob.arrayBuffer());
test('PDF: the equation is real text in embedded Inter, regular and italic', { skip: !has('pdftotext') && 'needs Poppler' }, async () => {
  const b = await F.export({ equation: 'sigma_x = sqrt(sum((x - mean(x))^2) / (n - 1))' }, { format: 'pdf' }), f = path.join(TMP, 'eq.pdf');
  const made = F.equation('sigma_x = sqrt(sum((x - mean(x))^2) / (n - 1))');
  assert.equal(b.type, 'application/pdf'); assert.deepEqual({ ...b.mm }, { w: made.w, h: made.h });
  fs.writeFileSync(f, await bytesOf(b));
  const fonts = run('pdffonts', [f]).split('\n').slice(2).filter(Boolean);
  assert.equal(fonts.length, 2, fonts.join('|'));
  for (const l of fonts) assert.match(l, /Inter-(Regular|Italic)\s+CID TrueType\s+Identity-H\s+yes/);
  const words = run('pdftotext', [f, '-']);
  for (const w of ['σ', 'Σ', 'x', 'n', '1', '2', '=', '−']) assert.ok(words.includes(w), w + ' in ' + JSON.stringify(words));
  const info = run('pdfinfo', [f]);
  const size = /Page size:\s+([\d.]+) x ([\d.]+) pts/.exec(info);
  assert.ok(size && Math.abs(+size[1] - made.w * PT) < 0.02 && Math.abs(+size[2] - made.h * PT) < 0.02, 'the PDF page is the figure: ' + (size && size[0]));
  const u = await F.export({ equation: 'ratio = (A - B) / sqrt(n)' }, { format: 'pdf' }), g = path.join(TMP, 'ratio.pdf'); fs.writeFileSync(g, await bytesOf(u));
  assert.match(run('pdftotext', [g, '-']).replace(/\s+/g, ' '), /ratio = A ?− ?B n/);
});
test('export: SVG as drawn; a formula that cannot be read is refused with a plain sentence; greyscale', async () => {
  const s = (await bytesOf(await F.export({ equation: 'y = a / b', style: { colour: '#0072b2', size: 12 } }, { format: 'svg', widthMm: 89 }))).toString('utf8');
  assert.equal(s.replace('<svg font-kerning="none" style="font-kerning:none;font-variant-ligatures:none" ', '<svg '), F.equation('y = a / b', { colour: '#0072b2', size: 12 }).svg, 'a journal width does not stretch an equation');
  const g = (await bytesOf(await F.export({ equation: 'y = sqrt(a)', style: { colour: '#0072b2' } }, { format: 'svg', colour: 'grey' }))).toString('utf8');
  assert.ok((g.match(/#[0-9a-f]{6}/g) || []).every(c => c.slice(1, 3) === c.slice(3, 5) && c.slice(3, 5) === c.slice(5, 7)));
  await assert.rejects(F.export({ equation: 'y = (' }, { format: 'pdf' }), e => e.plain === true && e.message === F.export.WORDS.nothing);
});
test('page: an equation beside graphs, at the page text size; a bad one never stops the page', { skip: !has('pdftotext') && 'needs Poppler' }, async () => {
  const D = silk(), items = [
    { description: { graph: 'dots' }, data: D, cell: { col: 0, row: 0, cols: 8, rows: 8 } },
    { equation: 'productivity (%) = [Silk shell] / Cocoon * 100', cell: { col: 9, row: 0, cols: 9, rows: 3 } },
    { equation: { name: 'z', expr: { t: 'op', op: '/', a: { t: 'op', op: '-', a: { t: 'col', name: 'x' }, b: { t: 'fn', name: 'mean', args: [{ t: 'col', name: 'x' }] } }, b: { t: 'fn', name: 'sd', args: [{ t: 'col', name: 'x' }] } } }, cell: { col: 9, row: 4, cols: 9, rows: 3 } },
  ];
  const r = F.panel({ style: { text: 7 } }, items);
  assert.equal(r.ok, true);
  assert.deepEqual(plainTree(r.items.map(i => [i.ok, i.fits, i.letter])), [[true, true, 'a'], [true, true, 'b'], [true, true, 'c']]);
  assert.ok(Math.abs(r.items[1].w - F.equation(items[1].equation, { size: 7 }).w) < 1e-9, 'the page text size');
  const f = path.join(TMP, 'page.pdf'); fs.writeFileSync(f, await bytesOf(await F.export({ layout: { style: { text: 7 } }, items }, { format: 'pdf' })));
  const words = run('pdftotext', [f, '-']);
  assert.ok(words.includes('Silk shell') && words.includes('Cocoon') && words.includes('Leaf') && words.includes('sd'), words);
  const bad = F.panel({}, [{ equation: 'y = (', cell: { col: 0, row: 0, cols: 6, rows: 3 } }, { equation: 12, cell: { col: 0, row: 4, cols: 6, rows: 3 } }]);
  assert.equal(bad.ok, true); assert.deepEqual(plainTree(bad.items.map(i => i.ok)), [false, false]);
  assert.equal(F.panel.quick({}, [items[0], items[1]].map(i => ({ ...i, cell: undefined })), '1x2').ok, true, 'quick layouts take an equation');
});

function browser() { try { return createRequire(import.meta.url)('playwright').chromium; } catch { return null; } }
const PAGE = path.join(here, 'figure-editor.html');
test('Chromium: PNG at 300 dpi has the right pixels and ink; drawn text is as wide as measured; the page policy is unchanged', { skip: (!browser() || !fs.existsSync(PAGE)) && 'needs playwright and the built page' }, async () => {
  const b = await browser().launch();
  try {
    const p = await b.newPage(), problems = [];
    p.on('pageerror', e => problems.push(String(e))); p.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
    await (await dashFirst(p)).goto('file://' + PAGE); await p.waitForSelector('#fig > svg');
    const line = 'sigma_x = sqrt(sum((x - mean(x))^2) / (n - 1))';
    const r = await p.evaluate(async l => { const bl = await window.TallyFigures.export({ equation: l }, { format: 'png', dpi: 300 }), u = new Uint8Array(await bl.arrayBuffer()); return { b64: btoa(String.fromCharCode.apply(null, u)), mm: bl.mm }; }, line);
    const png = Buffer.from(r.b64, 'base64');
    assert.equal(png.subarray(0, 8).toString('latin1'), '\x89PNG\r\n\x1a\n');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [Math.round(r.mm.w / 25.4 * 300), Math.round(r.mm.h / 25.4 * 300)]);
    assert.deepEqual([png.subarray(37, 41).toString('latin1'), png.readUInt32BE(41)], ['pHYs', Math.round(300 / 0.0254)]);
    const dark = await p.evaluate(async b64 => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) n++; return n / (c.width * c.height); }, r.b64);
    assert.ok(dark > 0.02 && dark < 0.5, 'ink: ' + dark);
    // every piece of text, as Chromium sets it in Inter, against the width the layout used
    const fontsHere = spawnSync('fc-list', [':family=Inter'], { encoding: 'utf8' });
    if (fontsHere.status === 0 && /Inter-Italic|Inter.*Italic/.test(fontsHere.stdout)) {
      for (const l of [line, 'y = alpha * beta_0 + Gamma / phi^2 - f(2)'.replace('f(2)', 'ln(V)'), 'BMI (kg/m^2) = [Body mass] / Height^2']) {
        const got = await p.evaluate(l2 => { const q = window.TallyFigures.equation(l2, { size: 20 }); const d = document.createElement('div'); d.innerHTML = ''; const node = new DOMParser().parseFromString(q.svg.replace('<svg ', '<svg font-kerning="none" '), 'image/svg+xml').documentElement; document.body.appendChild(document.importNode(node, true)); const el = document.body.lastElementChild; const out = [...el.querySelectorAll('text')].map(t => t.getComputedTextLength()); el.remove(); return { out, want: q.boxes.filter(x => x.kind === 'text').map(x => [x.str, x.w]) }; }, l);
        assert.equal(got.out.length, got.want.length);
        got.want.forEach(([str, w], i) => assert.ok(Math.abs(got.out[i] - w) <= Math.max(0.05, w * 0.01), `"${str}" in ${l}: drawn ${got.out[i]}, measured ${w}`));
      }
    }
    const csp = await p.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    assert.match(csp, /^default-src 'none'; script-src 'sha256-[A-Za-z0-9+/=]+'; style-src 'sha256-[A-Za-z0-9+/=]+'; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'$/);
    assert.deepEqual(problems, [], 'no page errors and nothing refused by the content security policy');
  } finally { await b.close(); }
});
