// TA-S-7 (extends TA-S-3): the content security policies allow 'wasm-unsafe-eval' in script-src only, so the
// engine's WebAssembly can compile; 'unsafe-eval' stays forbidden everywhere. Policies are parsed into directives and
// whole tokens, because the substring unsafe-eval sits inside 'wasm-unsafe-eval'.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { uncovered } from './csp-check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const tally = path.join(here, '..');
const rd = p => fs.readFileSync(path.join(tally, p), 'utf8');

export function parseCsp(csp) {
  const out = new Map();
  for (const part of csp.split(';')) {
    const [name, ...tokens] = part.trim().split(/\s+/).filter(Boolean);
    if (!name) continue;
    assert.ok(!out.has(name.toLowerCase()), `directive ${name} appears once`);
    out.set(name.toLowerCase(), tokens);
  }
  return out;
}

// The TA-S-7 rule for one policy: no 'unsafe-eval' token anywhere; 'wasm-unsafe-eval' in script-src and nowhere else.
export function checkCsp(csp) {
  const d = parseCsp(csp);
  for (const [name, tokens] of d) {
    assert.ok(!tokens.some(t => t.toLowerCase() === "'unsafe-eval'"), `${name}: no 'unsafe-eval'`);
    if (name !== 'script-src') assert.ok(!tokens.some(t => t.toLowerCase() === "'wasm-unsafe-eval'"), `${name}: no 'wasm-unsafe-eval'`);
  }
  assert.ok((d.get('script-src') || []).includes("'wasm-unsafe-eval'"), "script-src carries 'wasm-unsafe-eval'");
  return d;
}

const hash = /^'sha256-[A-Za-z0-9+/]+=*'$/;

// Every directive other than script-src exactly as before TA-S-7; script-src as before plus the one token.
function same(d, expected, scriptRest) {
  const rest = d.get('script-src').filter(t => t !== "'wasm-unsafe-eval'");
  assert.equal(d.get('script-src').length - rest.length, 1, "'wasm-unsafe-eval' once");
  scriptRest(rest);
  const others = Object.fromEntries([...d].filter(([n]) => n !== 'script-src').map(([n, t]) => [n, t.join(' ')]));
  assert.deepEqual(others, expected, 'every other directive unchanged');
}

const tauriCsp = () => JSON.parse(rd('src-tauri/tauri.conf.json')).app.security.csp;
const metaCsp = page => {
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(page);
  assert.ok(m, 'the page has a policy');
  return m[1];
};

test('TA-S-7: the Tauri policy allows WebAssembly compilation and nothing else is widened', () => {
  same(checkCsp(tauriCsp()), {
    'default-src': "'self'", 'img-src': "'self' data: blob:", 'font-src': "'self' data:",
    'style-src': "'self' 'unsafe-inline'", 'connect-src': 'ipc: http://ipc.localhost', 'object-src': "'none'",
    'base-uri': "'none'", 'form-action': "'none'", 'frame-src': "'none'",
  }, rest => assert.deepEqual(rest, ["'self'"]));
});

test('TA-S-7: build.mjs source and the built Tally.html carry the same rule', () => {
  const src = /const csp = `([^`]+)`;/.exec(rd('build.mjs'));
  assert.ok(src, 'build.mjs defines its policy in one place');
  assert.match(src[1], /script-src \$\{hashes\.join\(' '\)\} 'wasm-unsafe-eval';/);
  execFileSync(process.execPath, [path.join(tally, 'build.mjs')], { stdio: 'ignore' });
  same(checkCsp(metaCsp(rd('Tally.html'))), {
    'default-src': "'none'", 'style-src': "'unsafe-inline'", 'img-src': 'data: blob:', 'font-src': 'data:',
    'connect-src': 'ipc: http://ipc.localhost', 'object-src': "'none'", 'base-uri': "'none'", 'form-action': "'none'",
  }, rest => { assert.ok(rest.length >= 9); for (const t of rest) assert.match(t, hash); });
});

test('TA-S-7: the trial build (prototype/build.mjs) carries the same rule', () => {
  /* the trial page is a tracked file: build, read, then put the committed copy back so a test run leaves no change */
  const outFile = path.join(tally, 'prototype', 'out', 'tally-trial.html');
  const before = fs.existsSync(outFile) ? fs.readFileSync(outFile) : null;
  let page;
  try {
    execFileSync(process.execPath, [path.join(tally, 'prototype', 'build.mjs')], { stdio: 'ignore' });
    page = fs.readFileSync(outFile, 'utf8');
  } finally { if (before) fs.writeFileSync(outFile, before); else fs.rmSync(outFile, { force: true }); }
  same(checkCsp(metaCsp(page)), {
    'default-src': "'none'", 'style-src': "'unsafe-inline'", 'img-src': 'data:', 'font-src': 'data:',
    'base-uri': "'none'", 'form-action': "'none'",
  }, rest => { assert.ok(rest.length >= 1); for (const t of rest) assert.match(t, hash); });
  assert.deepEqual(uncovered(page).missing, [], 'every inline script of the trial page is allowed');
});

test("TA-S-7: no policy text in the three sources carries 'unsafe-eval' as a token", () => {
  for (const f of ['src-tauri/tauri.conf.json', 'build.mjs', 'prototype/build.mjs']) {
    const text = rd(f);
    assert.ok(!/(^|[^-])'unsafe-eval'/i.test(text), `${f}: no 'unsafe-eval'`);
    assert.ok(text.includes("'wasm-unsafe-eval'"), `${f}: 'wasm-unsafe-eval' present`);
  }
});

test("TA-S-7 deliberate error: a policy with 'unsafe-eval' added, or 'wasm-unsafe-eval' outside script-src, fails", () => {
  const good = tauriCsp();
  assert.doesNotThrow(() => checkCsp(good));
  assert.throws(() => checkCsp(good.replace("script-src 'self'", "script-src 'self' 'unsafe-eval'")));
  assert.throws(() => checkCsp(good.replace("default-src 'self'", "default-src 'self' 'unsafe-eval'")));
  assert.throws(() => checkCsp(good.replace("default-src 'self'", "default-src 'self' 'wasm-unsafe-eval'")));
  assert.throws(() => checkCsp(good.replace(" 'wasm-unsafe-eval'", '')));
});
