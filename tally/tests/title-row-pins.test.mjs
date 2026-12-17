// Part A step 0 (4 Dec 2026): the title row bar as it is, before any new code. Copy to all leaves the cells the
// person typed (over-rule false), Copy to selected over-writes (over-rule true), both beside the ticks.
// Behaviour of copyLabels itself is in tests/title-row.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), src = fs.readFileSync(path.join(here, '..', 'source', 'web', 'labels.js'), 'utf8');
test('Copy to all does not over-rule, Copy to selected does', () => {
  assert.match(src, /const copyAll = \(\) => \{[^}]*copy\(X\(\)\.usedCols\(t\)\.filter\(c => c !== st\.open\), false\);/);
  assert.match(src, /const copySelected = \(\) => copy\(\[\.\.\.st\.picked\], true\);/);
  assert.match(src, /X\(\)\.copyLabels\(t, st\.open, keys, to, over\)/);
});
test('the bar buttons: Copy to all, Copy to selected (off with nothing picked), Done; no Hide labels', () => {
  /* no Hide labels button (changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "the user opens the label and header menu by double clicking on it? how do they close it? double click again? i don't think it needs a button") */
  for (const act of ['all', 'selected', 'done', 'field']) assert.ok(src.includes(`'data-act': '${act}'`), act);
  assert.ok(!src.includes("'data-act': 'hide'"), 'no hide button');
  assert.match(src, /disabled: st\.picked\.size === 0/);
});
