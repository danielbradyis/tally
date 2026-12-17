// Browser run of index.mjs: serves tally/ statically under the desktop app's content security policy
// (src-tauri/tauri.conf.json), opens Chromium (the Playwright already installed; nothing is installed here),
// calls load({ linalgBytes }) in the page and runs every mapped id on the same input as test/index.test.mjs.
// Each browser result is checked against the same reference value (CHECK in index.test.mjs) and against the Node
// result for the same call. Not part of `npm test` (needs a browser): run from tally/engine/results: npm run test:browser
// Two policies: "app" is tauri.conf.json verbatim (connect-src ipc: only, so no fetch: the linalg and distributions
// bytes reach the page as a script module and index.mjs load({ linalgBytes, distBytes }) passes them to every part);
// "app+fetch" adds connect-src 'self' and the page calls load({ linalgBytes }) with fetched bytes, as README describes.
// Browser against Node: 1e-6 relative. Chromium's V8 is not Node's, so its Math.exp/log/pow may differ in the last bit,
// and the iterative fits (4PL, frailty, mixed models) carry that to about 1e-8.
// MIT License, Copyright (c) 2026 Daniel Brady.
import http from 'node:http';
import { readFileSync, existsSync, statSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { load, META } from '../index.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));   // tally/
const TEST = new URL('./index.test.mjs', import.meta.url);

// 1. SMOKE (inputs) and CHECK (reference values) from index.test.mjs itself, so the two never drift apart.
const src = readFileSync(TEST, 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); if (i < 0 || j < 0) throw new Error('index.test.mjs layout changed: ' + a); return src.slice(i + a.length, j); };
const blockLine = src.match(/^const block = .*$/m); if (!blockLine) throw new Error('index.test.mjs: block() not found');
const body = cut('const A = await load();', "\ntest('load()");
const dir = mkdtempSync(join(tmpdir(), 'tally-browser-'));
const fx = join(dir, 'fixtures.mjs');
writeFileSync(fx, `import { readFileSync } from 'node:fs';\nconst assert = { ok(v, m) { if (!v) throw new Error(m); } };\n${blockLine[0]}\n`
  + body.replaceAll('import.meta.url', JSON.stringify(TEST.href)) + '\nexport { SMOKE, CHECK };\n');
const { SMOKE, CHECK } = await import(pathToFileURL(fx).href);
rmSync(dir, { recursive: true, force: true });

// 2. The same calls in Node, for the browser-to-Node comparison.
const A = await load();
const ids = Object.keys(META).filter(id => id !== 'several');
const nodeRes = Object.fromEntries(ids.map(id => [id, A[id](...SMOKE[id])]));

// 3. Static server. Every response carries the policy; .wasm is served as application/wasm.
const APP_CSP = JSON.parse(readFileSync(join(ROOT, 'src-tauri/tauri.conf.json'), 'utf8')).app.security.csp;
const POLICIES = { app: APP_CSP, 'app+fetch': APP_CSP.replace('connect-src ', "connect-src 'self' ") };
const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.html': 'text/html' };
const wasmFile = f => readFileSync(join(ROOT, 'engine', f)).toString('base64');
const PAGE = '<!doctype html><meta charset="utf-8"><title>results browser run</title><script type="module" src="/__run/page.mjs"></script>';
const PAGE_JS = `
const csp = [];
document.addEventListener('securitypolicyviolation', e => csp.push(e.violatedDirective + ' ' + e.blockedURI));
const mode = new URLSearchParams(location.search).get('bytes');
window.__run = (async () => {
  const out = { csp, errors: {}, results: {} };
  try {
    const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const get = async u => new Uint8Array(await (await fetch(u)).arrayBuffer());
    const opts = mode === 'module'
      ? { linalgBytes: b64((await import('/__run/wasm.mjs')).linalg), distBytes: b64((await import('/__run/wasm.mjs')).dist) }
      : { linalgBytes: await get('/engine/linalg/pkg/tally_linalg.wasm') };
    const { load } = await import('/engine/results/index.mjs');
    const { SMOKE } = await import('/__run/inputs.mjs');
    const A = await load(opts);   // index.mjs passes { linalgBytes, distBytes } to every part loader
    out.unavailable = [...A.unavailable];
    for (const id of Object.keys(SMOKE)) {
      if (typeof A[id] !== 'function') { out.errors[id] = 'not loaded'; continue; }
      try { out.results[id] = JSON.parse(JSON.stringify(A[id](...SMOKE[id]), (k, v) => typeof v === 'number' && !Number.isFinite(v) ? String(v) : v)); }
      catch (e) { out.errors[id] = String(e && e.stack || e); }
    }
  } catch (e) { out.fatal = String(e && e.stack || e); }
  return out;
})();`;
const routes = {
  '/__run/page.html': ['text/html', PAGE], '/__run/page.mjs': ['text/javascript', PAGE_JS],
  '/__run/inputs.mjs': ['text/javascript', 'export const SMOKE = ' + JSON.stringify(Object.fromEntries(ids.map(id => [id, SMOKE[id]]))) + ';'],
  '/__run/wasm.mjs': ['text/javascript', `export const linalg = ${JSON.stringify(wasmFile('linalg/pkg/tally_linalg.wasm'))}, dist = ${JSON.stringify(wasmFile('distributions/module/tally_dist.wasm'))};`],
};
let csp = APP_CSP;
const server = http.createServer((req, res) => {
  const send = (code, type, data) => { res.writeHead(code, { 'Content-Type': type, 'Content-Security-Policy': csp }); res.end(data); };
  let path; try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return send(400, 'text/plain', 'bad path'); }
  if (routes[path]) return send(200, ...routes[path]);
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT) || file.includes(sep + 'node_modules' + sep) || !existsSync(file) || !statSync(file).isFile()) return send(404, 'text/plain', 'not found');
  send(200, TYPES[extname(file)] || 'application/octet-stream', readFileSync(file));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// 4. Chromium. Compare each browser result with CHECK and with Node.
const chromium = createRequire(import.meta.url)('playwright').chromium;
const browser = await chromium.launch();
// rel * max(1, |b|): absolute below 1. Browser against Node uses sameNum: relative, floored at 1e-300 (P values too).
const sameNum = (a, b) => a === b || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-6 * Math.max(1e-300, Math.abs(b)));
const near = (a, b, rel) => (a === b) || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= rel * Math.max(1, Math.abs(b)));
// Every number in the Node result (non-finite ones as strings), by path, except optimiser gradients and Newton decrements (residual noise
// near 1e-9 at convergence, not a result); the browser value at the same path must match.
const leaves = (o, k = '', out = []) => { if (typeof o === 'number' || (typeof o === 'string' && /^(-?Infinity|NaN)$/.test(o))) out.push([k, o]); else if (o && typeof o === 'object') for (const [x, v] of Object.entries(o)) leaves(v, k ? k + '.' + x : x, out); return out; };
let failed = 0;
try {
  for (const [name, policy, bytes] of [['app', POLICIES.app, 'module'], ['app+fetch', POLICIES['app+fetch'], 'fetch']]) {
    csp = policy;
    const page = await browser.newPage();
    const logs = [];
    page.on('pageerror', e => logs.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') logs.push('console: ' + m.text()); });
    await page.goto(`${base}/__run/page.html?bytes=${bytes}`);
    const out = await page.evaluate(() => Promise.race([window.__run, new Promise((_, no) => setTimeout(() => no(new Error('page did not finish in 120 s')), 120000))]));
    await page.close();
    const bad = [];
    if (out.fatal) bad.push('load failed: ' + out.fatal.split('\n').slice(0, 4).join(' | '));
    if (out.unavailable && out.unavailable.length) bad.push('unavailable: ' + out.unavailable.join(', '));
    for (const [id, e] of Object.entries(out.errors)) bad.push(`${id}: ${e.split('\n')[0]}`);
    let checked = 0, same = 0, fields = 0;
    if (name === 'app') for (const v of new Set(out.csp)) bad.push('CSP violation under the app policy: ' + v);
    for (const [id, r] of Object.entries(out.results)) {
      if (!r || r.ok !== true) { bad.push(`${id}: not ok (${r && r.reason})`); continue; }
      if (CHECK[id]) {
        const [get, want, rel] = CHECK[id], got = get(r);
        if (!near(got, want, rel)) bad.push(`${id}: ${got} vs reference ${want}`); else checked++;
      }
      const n = JSON.parse(JSON.stringify(nodeRes[id], (k, v) => typeof v === 'number' && !Number.isFinite(v) ? String(v) : v));
      const pairs = leaves(n).filter(([k]) => !/gradient|decrement/i.test(k)).map(([k, m]) => [k, k.split('.').reduce((o, x) => (o == null ? undefined : o[x]), r), m]);
      fields += pairs.length;
      if (!pairs.length) bad.push(`${id}: no number to compare with Node`);
      const diff = pairs.filter(([, b, m]) => !sameNum(b, m) && !(typeof m === 'string' && b === m)).slice(0, 3);
      if (r.analysis !== n.analysis || r.scale !== n.scale || diff.length) bad.push(`${id}: browser differs from Node (${JSON.stringify(diff)})`); else same++;
    }
    console.log(`[${name}] ${Object.keys(out.results).length}/${ids.length} ids ran, ${checked}/${Object.keys(CHECK).length} reference checks passed, ${same} equal to Node (${fields} numbers compared)`);
    if (out.csp.length) console.log(`[${name}] CSP violations: ${[...new Set(out.csp)].join('; ')}`);
    for (const l of [...new Set(logs)]) console.log(`[${name}] ${l.slice(0, 300)}`);
    for (const b of bad) console.log(`[${name}] FAIL ${b.slice(0, 300)}`);
    failed += bad.length;
  }
} finally { await browser.close(); server.close(); }
console.log(failed ? `${failed} failures` : 'all ids pass in Chromium under both policies');
process.exit(failed ? 1 : 0);
