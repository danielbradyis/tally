// Job edit-link (2 Dec 2026): every Result figure has an "Edit figure" link to the Figures page, the stale
// "not in this trial version" note is gone, and the two-group figure carries its x-axis title.
// Run from tally/: node --test tests/edit-link.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { snapshot } from './result-registry-render.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), fam = path.join(here, '..', 'source', 'web', 'families');

test('no family but paired.js (job diff-panel) still says editing is not in this trial', () => {
  for (const f of fs.readdirSync(fam).filter(f => f.endsWith('.js') && f !== 'paired.js'))
    assert.ok(!/not in this trial version/.test(fs.readFileSync(path.join(fam, f), 'utf8')), f);
});

test('the two-group Result page: an Edit figure button under the figure, no trial note, the x title in the figure', async () => {
  const s = JSON.stringify(await snapshot());
  assert.ok(!s.includes('not in this trial version'));
  assert.ok(s.includes('"text":"Edit figure"') && s.includes('"class":"lnk figedit"'));
  assert.ok(s.includes('\\"titles\\":{\\"x\\":\\"Diet\\"}'));
});
