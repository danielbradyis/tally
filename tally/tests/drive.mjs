// Minimal Microsoft Edge DevTools driver (from gloss/tests/gdrive.mjs; a candidate for shared/ test tools).
// node drive.mjs <page> <width> <height> <out-prefix> <steps.mjs>
// steps.mjs exports an array of {js, wait, shot, key, mouse}. A js step returning a string starting "FAIL"
// counts as a failure; the run ends with "PASSED n / n" or the failures, and exits non-zero on any failure
// or uncaught page error. MIT License, Copyright (c) 2026 Daniel Brady.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [arg, w, h, out, stepsFile] = process.argv.slice(2);
const url = /^[a-z][a-z0-9+.-]*:/i.test(arg) && !/^[a-z]:[\\/]/i.test(arg) ? arg : pathToFileURL(path.resolve(arg)).href;
const steps = (await import(pathToFileURL(path.resolve(stepsFile)).href)).default;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-'));
const port = 9300 + Math.floor(Math.random() * 500);
/* Edge on Windows; elsewhere the browser named in TALLY_BROWSER (for example Chromium in a cloud session). */
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', browser = process.env.TALLY_BROWSER || EDGE;
const edge = spawn(browser, [...(browser === EDGE ? [] : ['--no-sandbox']), '--headless=new', '--disable-gpu', '--allow-file-access-from-files', '--user-data-dir=' + profile, '--remote-debugging-port=' + port, '--hide-scrollbars', '--window-size=' + w + ',' + h, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let targets; for (let i = 0; i < 50; i++) { try { targets = await (await fetch('http://127.0.0.1:' + port + '/json')).json(); break; } catch { await sleep(200); } }
const page = targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
let id = 0; const pending = new Map(), logs = [], errors = [];
ws.onmessage = e => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map(a => a.value ?? a.description).join(' '));
  if (m.method === 'Runtime.exceptionThrown') errors.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
};
const call = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await call('Runtime.enable'); await call('Page.enable');
await call('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: +w < 500 });
if (process.env.SCHEME) await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: process.env.SCHEME }] });
await call('Page.navigate', { url }); await sleep(800);
for (let i = 0; i < 60; i++) { const r = await call('Runtime.evaluate', { expression: '!!window.TallyApp', returnByValue: true }); if (r.result?.result?.value) break; await sleep(250); }
let checks = 0; const fails = [];
for (const s of steps) {
  if (s.js) {
    const r = await call('Runtime.evaluate', { expression: s.js, awaitPromise: true, returnByValue: true });
    const v = r.result?.result?.value;
    if (r.result?.exceptionDetails) { fails.push((s.name || 'step') + ': ' + (r.result.exceptionDetails.exception?.description || 'error')); checks++; }
    else if (typeof v === 'string' && (v.startsWith('FAIL') || v.startsWith('PASS'))) { checks++; if (v.startsWith('FAIL')) fails.push((s.name || 'step') + ': ' + v); else console.log((s.name || 'step') + ': ' + v); }
    else if (v !== undefined) console.log('eval:', typeof v === 'string' ? v : JSON.stringify(v));
  }
  if (s.key) { for (const type of ['keyDown', 'keyUp']) await call('Input.dispatchKeyEvent', { type, ...s.key }); }
  if (s.mouse) {
    const r = await call('Runtime.evaluate', { expression: `(()=>{const b=document.querySelector(${JSON.stringify(s.mouse.sel)}).getBoundingClientRect();return [b.left+b.width/2+${s.mouse.dx || 0},b.top+b.height/2+${s.mouse.dy || 0}];})()`, returnByValue: true });
    const [x, y] = r.result.result.value;
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    if (s.mouse.drag) {
      await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
      for (let k = 1; k <= 8; k++) await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + s.mouse.drag[0] * k / 8, y: y + s.mouse.drag[1] * k / 8, button: 'left', buttons: 1 });
      await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + s.mouse.drag[0], y: y + s.mouse.drag[1], button: 'left', clickCount: 1 });
    } else for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
  if (s.wait) await sleep(s.wait);
  if (s.shot) { const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out + '-' + s.shot + '.png', Buffer.from(r.result.data, 'base64')); console.log('shot:', out + '-' + s.shot + '.png'); }
}
if (logs.length) console.log('console:\n' + logs.join('\n'));
for (const e of errors) fails.push(e);
console.log(fails.length ? `FAILED ${fails.length}:\n` + fails.join('\n') : `PASSED ${checks} / ${checks}`);
ws.close(); edge.kill(); await sleep(300); try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* Edge may still hold the folder */ }
process.exit(fails.length ? 1 : 0);
