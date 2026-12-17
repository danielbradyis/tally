// Every inline script in the built page must be allowed by the policy the page actually gets, hashed the way the
// browser hashes it. The browser's HTML parser turns CRLF and lone CR into LF before a script's text exists, so a
// build that hashed raw CRLF text (a Windows checkout) blocked all eight file scripts and left a blank window
// (Daniel's PC, 2026-11-19). This test builds once from a CRLF copy of the sources, as Windows has them.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { uncovered, sha, scriptSrc } from './csp-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tally = path.join(here, '..'), suite = path.join(tally, '..');

/* Copy what build.mjs reads into a temporary suite, as a Windows (CRLF) or Linux (LF) checkout has it. Building
   in a copy also keeps these tests off tally/Tally.html, which other test files rebuild at the same time. */
function copySuite(eol) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tally-crlf-'));
  const text = /\.(js|mjs|html|css|json|csv|svg|md|txt)$/i;
  const copy = rel => {
    const from = path.join(suite, rel), to = path.join(root, rel);
    if (fs.statSync(from).isDirectory()) {
      /* the engine's tests and build output are not read by the build */
      for (const f of fs.readdirSync(from)) if (!['test', 'target', 'node_modules'].includes(f)) copy(path.join(rel, f));
      return;
    }
    fs.mkdirSync(path.dirname(to), { recursive: true });
    if (text.test(from)) fs.writeFileSync(to, fs.readFileSync(from, 'utf8').replace(/\r?\n/g, eol));
    else fs.copyFileSync(from, to);
  };
  for (const rel of ['tally/build.mjs', 'tally/source/web', 'tally/THIRD_PARTY_LICENSES.md', 'shared/theme.css', 'shared/field-chooser', 'shared/layout-grid', 'shared/allocation',
    'shared/branding/logos', 'shared/icons/icons.json', 'gloss/source/branding.json', 'tally/engine', 'tally/tools/session-tester/engine-pack.mjs', 'tally/tools/about-checks.mjs', 'tally/source/stats/fonts.css', 'tally/tools/session-tester/choice.js', 'tally/seal/seal.mjs', 'tally/seal/revocation.mjs', 'tally/seal/record.mjs', 'tally/seal/services.mjs', 'tally/seal/certificate.mjs',
    /* the locked question flow, packed from the tester (source/web/qflow.js) */
    'tally/tools/session-tester/questions.json', 'tally/tools/session-tester/packs', 'tally/tools/session-tester/blockers-words.json',
    ...['session', 'engine', 'observed', 'numbers', 'dummy', 'sexgender', 'scope', 'strata', 'analyse', 'results', 'conduct', 'power', 'prompts'].map(n => `tally/tools/session-tester/${n}.js`)]) copy(rel);
  return root;
}

const builtIn = root => { execFileSync(process.execPath, [path.join(root, 'tally', 'build.mjs')], { stdio: 'ignore' }); return path.join(root, 'tally', 'Tally.html'); };
const lf = copySuite('\n'), lfPage = builtIn(lf);
process.on('exit', () => fs.rmSync(lf, { recursive: true, force: true }));

test('CSP: a Linux or Mac (LF) checkout builds a page whose policy allows every inline script', () => {
  const r = uncovered(fs.readFileSync(lfPage, 'utf8'));
  assert.ok(r.count >= 9, 'the page has its scripts');
  assert.deepEqual(r.missing, []);
});

test('CSP: a Windows (CRLF) checkout builds a page whose policy allows every inline script', () => {
  const root = copySuite('\r\n');
  try {
    const page = fs.readFileSync(builtIn(root), 'utf8');
    assert.ok(!page.includes('\r'), 'the page is written with LF');
    const r = uncovered(page);
    assert.ok(r.count >= 9);
    assert.deepEqual(r.missing, [], 'every script hash matches what the browser hashes');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('CSP deliberate error: hashing raw CRLF text, as the old build did, is caught', () => {
  const page = '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="script-src ' +
    sha('\r\nrun();\r\n') + "\"><script>\r\nrun();\r\n</script>";
  assert.equal(uncovered(page).missing.length, 1);
});

/* changed 29 Nov 2026 (Daniel, trial): the page Tauri serves is the full Tally.html, built by build.mjs inside prepare-web.mjs (28 Nov it was Tally-stats.html) */
test('CSP: the page Tauri serves (web/index.html) is Tally.html, and Tauri may add its own script hashes', () => {
  fs.copyFileSync(path.join(tally, 'prepare-web.mjs'), path.join(lf, 'tally', 'prepare-web.mjs'));
  execFileSync(process.execPath, [path.join(lf, 'tally', 'prepare-web.mjs')], { cwd: path.join(lf, 'tally'), stdio: 'ignore' });
  const built = fs.readFileSync(path.join(lf, 'tally', 'Tally.html')), served = fs.readFileSync(path.join(lf, 'tally', 'web', 'index.html'));
  assert.ok(built.equals(served), 'web/index.html is a byte copy of Tally.html');
  assert.deepEqual(uncovered(served.toString('utf8')).missing, []);
  /* Only the page's meta policy is proven here (and in Chromium below); the header Tauri sends is checked by its
     configuration alone, and by Daniel's hand test in the desktop window. Tauri's header policy has script-src 'self' only; Tauri appends the page's inline-script hashes to it unless
     asset CSP modification is switched off for script-src. Switching it off would block every inline script. */
  const sec = JSON.parse(fs.readFileSync(path.join(tally, 'src-tauri', 'tauri.conf.json'), 'utf8')).app.security;
  const off = sec.dangerousDisableAssetCspModification;
  assert.ok(off !== true && !(Array.isArray(off) && off.includes('script-src')), 'Tauri must hash the inline scripts');
  assert.ok(!/'unsafe-inline'|'unsafe-eval'/.test(scriptSrc(sec.csp).join(' ')), 'Tauri script-src stays strict');
});

/* The same check in a real browser engine, when Playwright's Chromium is present (the cloud machine has it). */
test('CSP: Chromium runs the built page with no policy violations', async t => {
  let chromium;
  try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { t.skip('Playwright not installed'); return; }
  const b = await chromium.launch();
  try {
    const p = await b.newPage(), errs = [];
    p.on('console', m => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) errs.push(m.text()); });
    await (await dashFirst(p)).goto(pathToFileURL(lfPage).href);
    await p.waitForTimeout(800);
    assert.deepEqual(errs, []);
  } finally { await b.close(); }
});
