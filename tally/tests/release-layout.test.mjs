// Tally ships as an installer only, with the trial guide beside it (AGENTS.md rule 5; job install-only, 2 Dec 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { layoutRelease } from '../tools/release-layout.mjs';
import { guideHtml } from '../tools/trial-guide-html.mjs';
const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = f => fs.readFileSync(path.join(here, f), 'utf8');
const guide = guideHtml(path.join(here, 'docs', 'TRIAL-GUIDE.md'));

test('the release step lists only the installer and the guide, and moves older versions aside', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rel-'));
  const out = path.join(tmp, 'Tally');
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, 'Tally 0.0.9 Setup.exe'), 'old');
  fs.writeFileSync(path.join(out, 'Tally 1.0.0-beta.1 Setup.exe'), 'beta');
  fs.writeFileSync(path.join(tmp, 'setup.exe'), 'new');
  const files = layoutRelease({ out, version: '1.0.0', setup: path.join(tmp, 'setup.exe'), guide });
  assert.deepEqual(files, ['Tally 1.0.0 Setup.exe', 'TRIAL-GUIDE.html']);
  assert.deepEqual(fs.readdirSync(out).sort(), ['Older versions', 'TRIAL-GUIDE.html', 'Tally 1.0.0 Setup.exe']);
  assert.ok(fs.existsSync(path.join(out, 'Older versions', 'Tally 0.0.9 Setup.exe')));
  assert.ok(fs.existsSync(path.join(out, 'Older versions', 'Tally 1.0.0-beta.1 Setup.exe')));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('a clean v1.0 release without a trial guide writes only the installer', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rel-v1-'));
  const out = path.join(tmp, 'Tally');
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, 'Tally 1.0.0-beta.1 Setup.exe'), 'beta');
  fs.writeFileSync(path.join(tmp, 'setup.exe'), 'new');
  const files = layoutRelease({ out, version: '1.0.0', setup: path.join(tmp, 'setup.exe'), guide: null });
  assert.deepEqual(files, ['Tally 1.0.0 Setup.exe']);
  assert.deepEqual(fs.readdirSync(out).sort(), ['Older versions', 'Tally 1.0.0 Setup.exe']);
  assert.ok(fs.existsSync(path.join(out, 'Older versions', 'Tally 1.0.0-beta.1 Setup.exe')));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('release.mjs and package-windows.mjs make no portable or no-install copy for Tally', () => {
  const r = rd('release.mjs');
  assert.doesNotMatch(r, /portable\.txt|\(no install\)\.exe|Portable \(USB|web version/i);
  assert.doesNotMatch(r, /oscail-tally\.exe/);
  const p = fs.readFileSync(path.join(here, '..', 'tools', 'package-windows.mjs'), 'utf8');
  assert.match(p, /hasPortable = id !== 'tally'/);
});

test('the guide page is one file: nothing loads from outside, pictures are inside', () => {
  assert.equal((guide.match(/<img /g) || []).length, 9);
  assert.equal((guide.match(/<img [^>]*src="data:image\/png;base64,/g) || []).length, 9);
  assert.doesNotMatch(guide, /<script|<link|<iframe|@import|url\(/i);
  assert.doesNotMatch(guide, /\b(?:src|href|action)="(?!data:image\/png;base64,)/i);
  assert.match(guide, /Content-Security-Policy/);
  assert.match(guide, /<title>Tally trial guide<\/title>/);
});

test('the guide escapes markup in the text', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gd-'));
  fs.writeFileSync(path.join(tmp, 'g.md'), '# T <b>\n\n- **x** <script>alert(1)</script> `a<b`\n');
  const h = guideHtml(path.join(tmp, 'g.md'));
  assert.ok(!h.includes('<script>') && h.includes('&lt;script&gt;') && h.includes('<code>a&lt;b</code>'));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('one command builds the installer on Daniel\'s PC: npm run release runs the same steps as CI\'s Windows leg', () => {
  const pkg = JSON.parse(rd('package.json'));
  assert.equal(pkg.scripts.release, 'node release.mjs');
  const r = rd('release.mjs');
  const order = ["npm ci --ignore-scripts", "node build.mjs", "npx tauri build'", "layoutRelease({"].map(s => r.indexOf(s));
  assert.ok(order.every(i => i > 0), 'release.mjs names every step');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'steps run in CI order');
  assert.doesNotMatch(r, /tauri build --debug|--no-bundle/);
  const c = fs.readFileSync(path.join(here, '..', '.cargo', 'config.toml'), 'utf8');
  assert.match(c, /^jobs = 2$/m, 'Rust keeps to 2 jobs so the build fits in 7.7 GB');
  const conf = JSON.parse(rd('src-tauri/tauri.conf.json'));
  assert.deepEqual(conf.bundle.targets, ['nsis']);
  assert.equal(conf.bundle.windows.nsis.installMode, 'currentUser');
  assert.equal(conf.bundle.windows.nsis.installerIcon, 'icons/icon.ico');
  assert.ok(conf.bundle.icon.includes('icons/icon.ico'));
  assert.equal(conf.bundle.resources['../../LICENSE'], 'LICENSE');
  assert.equal(conf.bundle.resources['../THIRD_PARTY_LICENSES.md'], 'THIRD_PARTY_LICENSES.md');
});

test('a clean release moves a trial guide left by an earlier trial build into Older versions (nothing is deleted)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tally-rel-stale-')), out = path.join(tmp, 'Tally');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'TRIAL-GUIDE.html'), 'old guide');
  fs.writeFileSync(path.join(tmp, 'setup.exe'), 'x');
  const files = layoutRelease({ out, version: '1.0.0', setup: path.join(tmp, 'setup.exe'), guide: null });
  assert.deepEqual(files, ['Tally 1.0.0 Setup.exe']);
  assert.deepEqual(fs.readdirSync(out).sort(), ['Older versions', 'Tally 1.0.0 Setup.exe']);
  assert.equal(fs.readFileSync(path.join(out, 'Older versions', 'TRIAL-GUIDE.html'), 'utf8'), 'old guide');
  fs.rmSync(tmp, { recursive: true, force: true });
});
