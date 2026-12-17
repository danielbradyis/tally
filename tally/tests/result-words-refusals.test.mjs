// Job result-words (2 Dec 2026): no screen shows a raw refusal code. A code with underscores or a hyphenated figure code
// becomes a plain sentence (engine-adapter.js reasonSentence, families/registry.js figureWords). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), WEB = path.join(here, '..', 'source', 'web'), ENGINE = path.join(here, '..', 'engine');
const require = createRequire(import.meta.url), Ad = require(path.join(WEB, 'engine-adapter.js')), Reg = require(path.join(WEB, 'families', 'registry.js'));
const tr = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => v[k]) : s);
const looksLikeCode = s => /\b[a-z0-9]+(_[a-z0-9]+)+\b/.test(s);
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? (e.name === 'test' || e.name === 'node_modules' ? [] : walk(path.join(d, e.name))) : e.name.endsWith('.mjs') || e.name.endsWith('.js') ? [path.join(d, e.name)] : []));

test('survival with several rows per unit: the refusal is a sentence', () => {
  const s = Ad.reasonSentence('units_with_more_than_one_row_not_run_yet', tr);
  assert.match(s, /^No test was run: some units appear on more than one row/);
  assert.ok(!looksLikeCode(s));
  assert.match(Ad.reasonSentence('units_sharing_a_holder_not_run_yet', tr), /^No test was run: some units share a cage/);
});

test('every refusal code the page code or the engine can give turns into words with no code in them', () => {
  const codes = new Set();
  for (const f of [...walk(WEB), ...walk(path.join(ENGINE, 'results'))])
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/(?:reason|refuse\()\s*:?\s*'([a-z0-9]+(?:_[a-z0-9]+)+)'/g)) codes.add(m[1]);
  for (const f of walk(path.join(WEB, 'families'))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/return '([a-z0-9]+(?:_[a-z0-9]+)+)'/g)) codes.add(m[1]);
  assert.ok(codes.size > 100, 'found ' + codes.size);
  for (const c of codes) {
    assert.ok(!looksLikeCode(Ad.reasonSentence(c, tr)), c);
    assert.ok(!looksLikeCode(Ad.stopWords({ ok: false, reason: c, rows: [0], detail: { value: 'x', names: ['a', 'b'], group: 'g', units: 1 } }, tr) || ''), 'stopWords ' + c);
    assert.ok(!looksLikeCode(Ad.noResultWords({}, { ok: true, primary: { result: { ok: false, reason: c } } }, { one: 'mouse', many: 'mice' }, tr, tr) || ''), 'noResultWords ' + c);
  }
  for (const c of ['axis-range', 'bad-page', 'no-data', 'something-new']) assert.ok(!/[a-z]+-[a-z]+$/.test(Reg.figureWords(c, tr)), c);
});

test('the page code never prints a code into a sentence', () => {
  for (const f of walk(WEB).filter(x => !x.includes(path.sep + 'figures' + path.sep))) {
    const s = fs.readFileSync(f, 'utf8');
    assert.ok(!/replace\(\/_\/g, ' '\)/.test(s.replace(/String\(\(b && b\.reason\)[^\n]*/g, '')) || /send-back\.js$/.test(f), f + ' turns a code into spaced words');
    /* send-back.js `mask` spaces out the name of a {placeholder} in the trial send-back file; it is not a refusal code reaching a screen (the send-back job) */
    assert.ok(!/engine gave no result: \{r\}/.test(s), f + ' prints the code after "The engine gave no result"');
    assert.ok(!/Could not draw the figure: \{r\}', \{ r: [a-z.]*reason/.test(s), f + ' prints a figure code');
  }
});

/* fix round 1 (2 Dec 2026): the Figures page, Learn and the "left out, because" lines */
test('a figure code reaches the Figures page as a phrase; Learn never spaces out an unknown code', () => {
  const fp = fs.readFileSync(path.join(WEB, 'figure-page', 'figure-page.js'), 'utf8');
  assert.ok(!/\{ why: r\.reason \}/.test(fp), 'figure-page.js prints a figure code');
  assert.match(Reg.figureReason('no-data', tr), /^there are no values to draw$/);
  assert.ok(!/[a-z]+-[a-z]+$/.test(Reg.figureReason('something-new', tr)));
  const lr = fs.readFileSync(path.join(WEB, 'learn.js'), 'utf8');
  assert.ok(!/replace\(\/_\/g/.test(lr), 'learn.js turns a code into spaced words');
});

test('a reason for a unit left out that is a code is not shown; a reason in the person\'s own words is', () => {
  assert.equal(Reg.reasonOf('Pipetting error', tr), 'Pipetting error');
  assert.equal(Reg.reasonOf('left_out', tr), 'not known');
  assert.equal(Reg.reasonOf('not_measured', tr), 'not known');
  assert.equal(Reg.reasonOf('', tr), 'not known');
  assert.equal(Reg.reasonOf(undefined, tr), 'not known');
  for (const f of walk(path.join(WEB, 'families')).concat([path.join(WEB, 'report-writer.js')]))
    assert.ok(!/why: q\.reason \|\| tr\('not known'\)/.test(fs.readFileSync(f, 'utf8')), f + ' shows a left-out reason unchecked');
});
