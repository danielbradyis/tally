// Job calculator (2 Dec 2026), unit part: key arithmetic, key presses after an error, one display rule, the key search.
// Needs no built page. The page part is tests/calculator-page.test.mjs.
// Run: node --test tests/calculator.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

test('arithmetic keys', () => {
  const C = require('../source/web/calculator.js');
  assert.equal(C.calc('2+3×4', true).value, 14);
  assert.equal(C.calc('5!', true).value, 120);
  assert.equal(C.calc('5C2', true).value, 10);
  assert.equal(C.calc('5P2', true).value, 20);
  assert.equal(C.calc('7mod3', true).value, 1);
  assert.ok(Math.abs(C.calc('sin(30)', true).value - 0.5) < 1e-12);
  assert.ok(Math.abs(C.calc('sin(π/2)', false).value - 1) < 1e-12);
  assert.equal(C.calc('2^3^2', true).value, 512);
  assert.equal(C.calc('1/0', true).ok, false);
  assert.equal(C.calc('2+', true).ok, false);
  assert.equal(C.calc('alert(1)', true).ok, false);
});

test('keys after an error: the error text never joins the next expression', () => {
  const C = require('../source/web/calculator.js');
  const st = { expr: '', result: '', ok: false, deg: true };
  for (const t of ['1', '/']) C.press(st, t);
  C.equals(st);
  assert.equal(st.ok, false);
  C.press(st, '+');
  assert.equal(st.expr, '+');                       // not "Check the expression+"
  C.press(st, '2'); C.press(st, '+'); C.press(st, '3'); C.equals(st);
  assert.equal(st.result, '5');
  C.press(st, '×');                                  // a good result is carried forward
  assert.equal(st.expr, '5×');
  C.equals(st); assert.equal(st.ok, false);          // "5×" is not complete
  C.back(st);                                        // backspace clears an error and edits the expression
  assert.equal(st.result, ''); assert.equal(st.expr, '5');
  C.press(st, '−'); C.press(st, '2'); C.equals(st); assert.equal(st.result, '3');
});

test('one display rule: 10 significant figures for arithmetic and probabilities', () => {
  const C = require('../source/web/calculator.js');
  assert.equal(C.sig(0.1 + 0.2), '0.3');
  assert.equal(C.sig(1 / 3), '0.3333333333');
  assert.equal(C.sig(0.9750021048517795), '0.9750021049');
});

test('the key search: root finds three, squared and cubed find the powers, nonsense gives no match', () => {
  const C = require('../source/web/calculator.js');
  const keys = [['√', 'sqrt(', 'square root|'], ['∛', 'cbrt(', 'cube root|'], ['ʸ√x', '^(1/', 'y-th root|nth root'], ['x²', '^2', 'squared|square'], ['x³', '^3', 'cubed|cube'], ['sin', 'sin(', 'sine|']];
  assert.deepEqual(C.search('root', keys).map(h => h.name), ['square root', 'cube root', 'y-th root']);
  assert.equal(C.search('squared', keys)[0].key[0], 'x²');
  assert.equal(C.search('cubed', keys)[0].key[0], 'x³');
  assert.deepEqual(C.search('zzz', keys), []);
});
