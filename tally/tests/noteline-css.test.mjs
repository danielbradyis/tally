// The hand-over's note lines are spaced like its warning lines, on the Result page and on the Report (polish-2,
// 28 Nov 2026); notes are not warnings, so they keep the ordinary text colour.
// Run from tally/: node --test tests/noteline-css.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'source', 'web');
const rule = (css, sel) => { const m = css.match(new RegExp('^' + sel.replace(/[.#]/g, '\\$&') + '\\s*\\{([^}]*)\\}', 'm')); return m ? m[1] : null; };
const margin = body => (body.match(/margin:\s*([^;]+);/) || [])[1];

for (const [file, page] of [['result.css', '#result'], ['report.css', '#report']]) {
  test(file + ': a note line has the warning line\'s margin; neither is red', () => {
    const css = fs.readFileSync(path.join(web, file), 'utf8'), w = rule(css, page + ' .warnline'), n = rule(css, page + ' .noteline');
    assert.ok(w && n, 'both rules are there');
    assert.equal(margin(n), margin(w));
    assert.doesNotMatch(n, /nl-red/);
    assert.doesNotMatch(w, /nl-red/, 'no red line in the results or the report (Daniel, 30 Nov 2026)');
  });
}
test('report.css: the gap after the last warning or note line, never between them', () => {
  const css = fs.readFileSync(path.join(web, 'report.css'), 'utf8');
  assert.match(css, /#report \.noteline \+ :not\(\.warnline\):not\(\.noteline\)/);
  assert.match(css, /#report \.warnline \+ :not\(\.warnline\):not\(\.noteline\)/);
});
test('result.js: no line about which columns are analysed (the user\'s choice; Daniel, 30 Nov 2026)', () => {
  const js = fs.readFileSync(path.join(web, 'result.js'), 'utf8');
  assert.doesNotMatch(js, /is analysed here\. Not analysed/);
});
