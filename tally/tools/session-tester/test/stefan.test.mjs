// Checks for the faults found in Stefan's trial (17 November 2026). Run from tally/:
//   node --test tools/session-tester/test/stefan.test.mjs
// 1. A CRLF copy of the sources (a Windows checkout with core.autocrlf=true, or git archive) still builds a page whose
//    every inline script matches its fingerprint once CRLF is made LF, as the browser does before checking it.
// 2. The numbers screen says first that it can be skipped.
// The browser checks (no file filter, the code kept, Start again, one scale block per run) are in session.mjs, 11b.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const here = import.meta.dirname, root = resolve(here, '..'), tally = resolve(root, '..', '..');

test('a CRLF checkout builds a page whose scripts all match their fingerprints', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'tester-crlf-')), dst = join(tmp, 'tools', 'session-tester');
  process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
  mkdirSync(join(dst, 'packs'), { recursive: true }); mkdirSync(join(tmp, 'source', 'web'), { recursive: true });
  const crlf = (from, to) => writeFileSync(to, readFileSync(from, 'utf8').replace(/\r?\n/g, '\r\n'));
  for (const f of readdirSync(root).filter(f => /\.(js|mjs|json|css)$/.test(f))) crlf(join(root, f), join(dst, f));
  for (const f of readdirSync(join(root, 'packs')).filter(f => f.endsWith('.json'))) crlf(join(root, 'packs', f), join(dst, 'packs', f));
  for (const f of ['stats.js', 'trial-band.html']) crlf(resolve(tally, 'source', 'web', f), join(tmp, 'source', 'web', f)); // every source file build.mjs reads from source/web
  // the engine the page packs (engine-pack.mjs makes its line ends LF itself): linked, not copied
  symlinkSync(resolve(tally, 'engine'), join(tmp, 'engine'), 'junction');
  assert.ok(readFileSync(join(dst, 'engine.js'), 'utf8').includes('\r\n'), 'the copy is not CRLF');
  const out = join(tmp, 'page.html');
  execFileSync(process.execPath, [join(dst, 'build.mjs'), out], { cwd: tmp });
  const page = readFileSync(out, 'utf8').replace(/\r\n?/g, '\n');
  const allowed = new Set(page.match(/script-src ([^;]+);/)[1].trim().split(/\s+/));
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  assert.ok(scripts.length >= 10, 'too few scripts found');
  assert.deepEqual(scripts.filter(h => !allowed.has(h)), [], 'a script would be blocked');
});

test('the numbers screen says it can be skipped, and only when it has boxes', async () => {
  await import('../numbers.js');
  const N = globalThis.TrialNumbers, esc = s => String(s);
  const on = N.screen({ kind: 'number', box: {}, unit: 'points', measure: 'a test score', given: 'it', on: true, canBack: true, problems: [] }, esc);
  assert.match(on, /You can skip this screen\. If you do not have these numbers, leave the boxes blank and click Next\./);
  assert.ok(on.indexOf('nb-skip') < on.indexOf('data-nb='), 'the skip line is not above the boxes');
  const off = N.screen({ kind: 'number', box: {}, on: false, canBack: true, problems: [] }, esc);
  assert.doesNotMatch(off, /skip this screen/);
});

test('every pack list the built-in questions name is one a session file may name', () => {
  const src = readFileSync(join(root, 'session.js'), 'utf8'), re = new RegExp(src.match(/const LIST_NAME = \/(.+)\/;/)[1]);
  const Q = JSON.parse(readFileSync(join(root, 'questions.json'), 'utf8'));
  const bad = [...new Set(Q.screens.filter(s => typeof s.options === 'string').map(s => s.options))].filter(n => !re.test(n));
  assert.deepEqual(bad, [], 'make-pack-session.mjs would make a file the page refuses');
});
