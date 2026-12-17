// Size, load time and content security policy. Run: node measure/measure.mjs  (writes results/measure.json)
// The browser part serves this folder on localhost only, for the length of the run.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { loadLinalg } from '../linalg.mjs';

const here = p => new URL(p, import.meta.url);
const wasm = readFileSync(here('../pkg/tally_linalg.wasm')), loader = readFileSync(here('../linalg.mjs'));
const median = a => [...a].sort((x, y) => x - y)[a.length >> 1];
const size = b => ({ raw: b.length, gzip: gzipSync(b, { level: 9 }).length });
const out = { size: { wasm: size(wasm), loader: size(loader) }, node: process.version };
out.size.total = { raw: wasm.length + loader.length, gzip: out.size.wasm.gzip + out.size.loader.gzip };

const loads = [];
for (let i = 0; i < 21; i++) {
  const t = performance.now();
  const la = await loadLinalg(wasm);
  la.qr([[1, 2], [3, 4]]);
  loads.push(performance.now() - t);
}
out.node_load_ms = { first: loads[0], median_of_21: median(loads) };
const la = await loadLinalg(wasm);
const x = Array.from({ length: 200 }, (_, i) => Array.from({ length: 10 }, (_, j) => Math.sin(i * (j + 1)) + (j === 0)));
const y = x.map((r, i) => r[1] + Math.cos(i));
const time = fn => { const t = performance.now(); for (let i = 0; i < 200; i++) fn(); return (performance.now() - t) / 200; };
const s = x.slice(0, 10).map((r, i) => r.map((_, j) => (i === j ? 20 : 1 / (1 + i + j))));
out.node_ms_per_call = { lstsq_200x10: time(() => la.lstsq(x, y)), svd_200x10: time(() => la.svd(x)), cholesky_10: time(() => la.cholesky(s)), eigSym_10: time(() => la.eigSym(s)) };

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { out.browser = 'not run: playwright not found'; }
if (chromium) {
  const page = `import { loadLinalg } from './linalg.mjs';
const t = performance.now();
try { const la = await loadLinalg(new URL('./pkg/tally_linalg.wasm', import.meta.url)); const r = la.lstsq([[1,1],[1,2],[1,3]], [1,2,2]);
  window.result = { ok: true, load_ms: performance.now() - t, slope: r.coefficients[1] }; }
catch (e) { window.result = { ok: false, error: String(e) }; }`;
  const files = { '/linalg.mjs': [loader, 'text/javascript'], '/pkg/tally_linalg.wasm': [wasm, 'application/wasm'], '/page.js': [page, 'text/javascript'],
    '/': ['<!doctype html><meta charset="utf-8"><script type="module" src="/page.js"></script>', 'text/html'] };
  let csp = '';
  const server = createServer((req, res) => {
    const f = files[req.url.split('?')[0]];
    if (!f) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Security-Policy': csp, 'Cache-Control': 'no-store', 'Content-Type': f[1] }); res.end(f[0]);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  out.browser = { chromium: browser.version(), policies: {} };
  const policies = { "script-src 'self'": 1, "script-src 'self' 'wasm-unsafe-eval'": 7 };
  for (const [policy, runs] of Object.entries(policies)) {
    csp = `default-src 'none'; ${policy}; connect-src 'self'`;
    const results = [];
    for (let i = 0; i < runs; i++) {
      const ctx = await browser.newContext(), pg = await ctx.newPage();
      await pg.goto(`http://127.0.0.1:${server.address().port}/`);
      await pg.waitForFunction(() => window.result, null, { timeout: 60000 });
      results.push(await pg.evaluate(() => window.result));
      await ctx.close();
    }
    const ok = results.every(r => r.ok);
    out.browser.policies[policy] = ok ? { ok, slope: results[0].slope, load_ms_median: median(results.map(r => r.load_ms)) } : { ok, error: results[0].error };
  }
  await browser.close(); server.close();
}
mkdirSync(here('../results/'), { recursive: true });
writeFileSync(here('../results/measure.json'), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out, null, 1));
