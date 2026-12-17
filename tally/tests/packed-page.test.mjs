// The trial installer packs the full page (Daniel, 29 Nov 2026): prepare-web.mjs builds Tally.html and copies it to
// web/index.html, the folder tauri.conf.json serves. The stats page (Tally-stats.html) stays built and tested, not packed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = f => readFileSync(path.join(here, f), 'utf8');

test('prepare-web.mjs leaves web/index.html as the full page, byte for byte', () => {
  execFileSync(process.execPath, ['prepare-web.mjs'], { cwd: here, stdio: 'pipe' });
  const packed = rd('web/index.html');
  assert.equal(packed, rd('Tally.html'));
  assert.match(packed, /<title>Tally<\/title>/);
  assert.ok(packed.includes('window.TALLY_LESSONS='), 'a string only the full page has');
  assert.ok(!packed.includes('window.TS_EXAMPLES'), 'nothing of the stats page');
});

test('Tauri serves ../web, and the build hook runs prepare-web, then writes the licence notices', () => {
  const c = JSON.parse(rd('src-tauri/tauri.conf.json'));
  assert.equal(c.build.frontendDist, '../web');
  assert.equal(c.build.beforeBuildCommand, 'npm run prepare-web && node ../tools/third-party-licences.mjs tally');   // licence-fix: the notices ship as bundle resources
  assert.equal(JSON.parse(rd('package.json')).scripts['prepare-web'], 'node prepare-web.mjs');
  assert.ok(existsSync(path.join(here, 'prepare-web.mjs')));
});

test('release.mjs builds the full page and packs it; the stats page is built and tested, not packed', () => {
  const r = rd('release.mjs');
  assert.match(r, /run\('node build\.mjs'/);
  assert.match(r, /run\('node build-stats\.mjs'/);
  assert.doesNotMatch(r, /'Tally\.html'/, 'no web-version copy: install only (2 Dec 2026, job install-only)');
  assert.doesNotMatch(r, /copyFileSync\(path\.join\(here, 'Tally-stats\.html'\)/);
});

test('the full page About names the licence files in plain text and carries the MIT text', () => {
  const p = rd('web/index.html');
  assert.ok(p.includes('THIRD_PARTY_LICENSES.md lists them; THIRD_PARTY_NOTICES.txt holds their licence texts in full'));
  assert.ok(p.includes('Copyright (c) 2026 Daniel Brady') && p.includes('Permission is hereby granted, free of charge'));
});
