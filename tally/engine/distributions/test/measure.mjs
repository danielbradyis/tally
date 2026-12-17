// Measures size, load time and call time in Node and headless Chromium, and the CSP behaviour.
// Run: node test/measure.mjs   (writes results/measure.json only when MEASURE=1; otherwise prints and leaves the tree clean)
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';
import { bench } from './bench-core.mjs';
import { fileFor } from './serve-path.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const out = { date: new Date().toISOString(), node: process.version };

// 1. Size
out.size = {};
for (const f of ['tally_dist.wasm', 'tally_dist.mjs']) {
  const b = await readFile(path.join(root, 'module', f));
  out.size[f] = { raw: b.length, gzip: gzipSync(b, { level: 9 }).length };
}
out.size.total = { raw: out.size['tally_dist.wasm'].raw + out.size['tally_dist.mjs'].raw, gzip: out.size['tally_dist.wasm'].gzip + out.size['tally_dist.mjs'].gzip };

// 2. Node: cold load in 9 fresh processes (import + read + compile + instantiate), then call times.
const probe = `const t=performance.now();const {load}=await import(${JSON.stringify(path.join(root, 'module/tally_dist.mjs'))});const m=await load();m.norm_cdf(1);console.log(performance.now()-t)`;
const cold = Array.from({ length: 9 }, () => Number(execFileSync(process.execPath, ['--input-type=module', '-e', probe]).toString()));
const { load } = await import('../module/tally_dist.mjs');
out.nodeResult = { coldLoadMsMedian: +med(cold).toFixed(2), coldLoadMsMin: +Math.min(...cold).toFixed(2), bench: bench(await load(), () => performance.now()) };

// 3. Chromium, served from localhost under three content security policies.
const POLICIES = {
  strict: "default-src 'none'; script-src 'self'; connect-src 'self'",
  wasmUnsafeEval: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'",
};
const TYPES = { '.html': 'text/html', '.mjs': 'text/javascript', '.wasm': 'application/wasm' };
const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    const file = fileFor(root, decodeURIComponent(u.pathname));
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'content-security-policy': POLICIES[u.searchParams.get('csp')] || POLICIES.strict, 'cache-control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/test/page.html`;
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(execFileSync('npm', ['root', '-g']).toString().trim() + '/playwright')); }
const browser = await chromium.launch();
out.chromium = { version: browser.version(), csp: {} };
const visit = async (q) => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  const violations = [];
  page.on('console', (m) => { if (/Content Security Policy/.test(m.text())) violations.push(m.text().slice(0, 300)); });
  await page.goto(`${base}?${q}`);
  await page.waitForFunction(() => globalThis.__result, null, { timeout: 120000 });
  const r = await page.evaluate(() => globalThis.__result);
  await ctx.close();
  return { ...r, violations };
};
for (const name of Object.keys(POLICIES)) {
  const r = await visit(`csp=${name}`);
  out.chromium.csp[name] = { policy: POLICIES[name], loads: r.ok, error: r.error || null, violations: r.violations };
}
const okPolicy = out.chromium.csp.strict.loads ? 'strict' : 'wasmUnsafeEval';
const loads = [];
for (let i = 0; i < 9; i++) loads.push((await visit(`csp=${okPolicy}`)).loadMs);
const b = await visit(`csp=${okPolicy}&bench`);
out.chromium.result = { policyUsed: okPolicy, coldLoadMsMedian: med(loads), coldLoadMsMin: Math.min(...loads), bench: b.bench };
await browser.close(); server.close();
if (process.env.MEASURE === '1') await writeFile(path.join(root, 'results', 'measure.json'), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify({ size: out.size, node: { cold: out.nodeResult.coldLoadMsMedian }, chromium: { v: out.chromium.version, csp: out.chromium.csp, cold: out.chromium.result.coldLoadMsMedian } }, null, 1));
const t = (o) => Object.entries(o).map(([k, v]) => `${k} ${v.msPer10k}${v.allFinite ? '' : ' (non-finite!)'}`).join(' | ');
console.log('node ms/10k:', t(out.nodeResult.bench)); console.log('chromium ms/10k:', t(out.chromium.result.bench));
