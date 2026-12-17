// Tally desktop security, network part (2026-11-19, security tester): static checks that the page and
// the desktop host make no network calls, load nothing remote, and that the Tauri policy stays minimal.
// Run from tally/:  node --test tests/desktop/network.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tally = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const web = path.join(tally, 'source', 'web');
const host = path.join(tally, 'src-tauri');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const code = walk(web).filter(f => /\.(js|mjs|html|css)$/.test(f));

test('page code calls no network API', () => {
  const bad = /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|new\s+Worker\s*\(/;
  const hits = code.flatMap(f => fs.readFileSync(f, 'utf8').split('\n')
    .map((l, i) => bad.test(l) ? `${path.relative(tally, f)}:${i + 1}` : null).filter(Boolean));
  assert.deepEqual(hits, [], 'network calls found');
});

test('page loads no remote script, style, font or image', () => {
  const bad = /(src|href)\s*=\s*["']\s*(https?:)?\/\/|@import\s+(url\()?["']?(https?:)?\/\/|url\(\s*["']?(https?:)?\/\//i;
  const hits = code.flatMap(f => fs.readFileSync(f, 'utf8').split('\n')
    .map((l, i) => bad.test(l) ? `${path.relative(tally, f)}:${i + 1}` : null).filter(Boolean));
  assert.deepEqual(hits, []);
});

test('desktop host has no HTTP client and no listening socket', () => {
  const toml = fs.readFileSync(path.join(host, 'Cargo.toml'), 'utf8');
  for (const c of ['reqwest', 'hyper', 'isahc', 'attohttpc', 'tauri-plugin-http', 'tauri-plugin-localhost', 'tauri-plugin-websocket', 'tauri-plugin-updater'])
    assert.ok(!toml.includes(c), `Cargo.toml depends on ${c}`);
  /* the one exception (2026-11-19, claude/tally-seal-network): ureq, used only by src/seal_net.rs, the seal's
     consent-gated calls to the fixed timestamp service and trusted lists (pipeline/tally-v1/QUESTIONS.md) */
  const shipped = walk(path.join(host, 'src')).filter(f => !/_tests\.rs$/.test(f));   /* *_tests.rs: test-only modules */
  const users = shipped.filter(f => /\bureq\b/.test(fs.readFileSync(f, 'utf8'))).map(f => path.basename(f));
  assert.deepEqual(users, toml.includes('ureq') ? ['seal_net.rs'] : [], 'only seal_net.rs may use the HTTP client');
  const rs = shipped.map(f => fs.readFileSync(f, 'utf8')).join('\n');
  assert.ok(!/TcpListener|UdpSocket|TcpStream|bind\(/.test(rs), 'socket code in host');
});

test('content security policy allows no outside host', () => {
  const conf = JSON.parse(fs.readFileSync(path.join(host, 'tauri.conf.json'), 'utf8'));
  assert.equal(conf.app.withGlobalTauri, false);
  const csp = Object.fromEntries(conf.app.security.csp.split(';').map(s => s.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
  for (const [k, v] of Object.entries(csp)) for (const s of v)
    assert.ok(!/^(https?:|wss?:|\*|[a-z0-9-]+\.[a-z])/i.test(s) || s === 'http://ipc.localhost', `${k} allows ${s}`);
  assert.deepEqual(csp['connect-src'].sort(), ['http://ipc.localhost', 'ipc:']);
  // 'wasm-unsafe-eval' lets the page compile WebAssembly (TA-S-7); 'unsafe-eval' stays forbidden.
  assert.deepEqual(csp['script-src'], ["'self'", "'wasm-unsafe-eval'"]);
  assert.deepEqual(csp['object-src'], ["'none'"]);
});

test('capability grants only Tally commands and event listening, to the main window, local page only', () => {
  const dir = path.join(host, 'capabilities');
  const caps = fs.readdirSync(dir).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  assert.equal(caps.length, 1);
  const [c] = caps;
  assert.deepEqual(c.windows, ['main']);
  assert.equal(c.remote, undefined, 'no remote origin may call commands');
  const allowed = new Set(['core:event:allow-listen', 'core:event:allow-unlisten', 'allow-ready', 'allow-open-dialog',
    'allow-save-dialog', 'allow-read-file', 'allow-write-file', 'allow-ask', 'allow-set-title', 'allow-close-app',
    // sealing keys (seal_key.rs), entry sessions and the audit trail in the chosen project folder
    'allow-seal-key-status', 'allow-seal-key-create', 'allow-seal-join-request', 'allow-seal-sign', 'allow-seal-key-rotate',
    'allow-seal-key-import-list', 'allow-entry-session-start', 'allow-entry-session-end', 'allow-entry-session-touch',
    'allow-project-folder-choose', 'allow-trail-read', 'allow-trail-append',
    // the seal's network calls (seal_net.rs): fixed addresses, consent flag, caps; no other outside access
    'allow-tsa-request', 'allow-trust-list-fetch',
    // the person's answers to the seal network dialog (net_consent.rs): list and revoke only, never grant
    'allow-seal-net-consents', 'allow-seal-net-revoke',
    // the project file (project_file.rs): .tally files chosen in the system dialog only
    'allow-project-open', 'allow-project-save-as', 'allow-project-save', 'allow-project-close',
    // export a copy of the project, data in or out by the user's tick (Daniel, 28 Nov, SPEC answer 4)
    'allow-project-export']);
  for (const p of c.permissions) assert.ok(allowed.has(typeof p === 'string' ? p : p.identifier), `extra permission ${JSON.stringify(p)}`);
  assert.ok(!c.permissions.some(p => /default|opener|fs:|shell|http|dialog:/.test(String(p.identifier || p))));
});
