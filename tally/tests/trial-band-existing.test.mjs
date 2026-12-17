// What exists before the trial comment band is switched on (job trial-comment-move, 1 Dec 2026): in the page for version 1
// (window.TALLY_TRIAL not set: the normal page) the question engine's band controls are hidden stand-ins, never shown and out
// of the keyboard's reach. (Before the band was switched on this ran on the plain page and passed.)
// Run from tally/ after a build: node --test tests/trial-band-existing.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }
const IDS = ['note', 'note-id', 'band-msg', 'mark-unclear', 'mark-confusing', 'save-res', 'restart', 'next-anyway'];
test('version 1: the band controls exist as hidden stand-ins and no band is built', { skip: !chromium && 'no browser here' }, async () => {
  const b = await chromium.launch(), p = await b.newPage();
  await p.goto(pathToFileURL(path.join(here, '..', 'Tally.html')).href);
  const r = await p.evaluate(ids => ids.map(id => { const e = document.getElementById(id); return [id, !!e, !!e && e.getBoundingClientRect().width === 0, !!e && !!e.closest('[aria-hidden=true]')]; }), IDS);
  const band = await p.evaluate(() => !!document.querySelector('.tband'));
  await b.close();
  assert.equal(band, false, 'version 1 never shows the band');
  for (const [id, there, flat, hid] of r) { assert.ok(there, id + ' exists'); assert.ok(flat, id + ' takes no room'); assert.ok(hid, id + ' is hidden from readers'); }
});
