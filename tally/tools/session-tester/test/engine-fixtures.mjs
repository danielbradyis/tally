// The inputs the engine's own test uses (engine/results/test/index.test.mjs, its SMOKE table: one input per id), read
// from that file at run time so they are never copied. Its imports of node:test and assert and its tests are dropped (its relative imports are kept);
// import.meta.url is pointed back at the engine test, so its relative paths still resolve. Also gives leaves() and
// sameNum(), the comparison engine/results/test/browser-run.mjs uses (1e-6 relative; optimiser gradients and Newton decrements left out).
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const src = new URL('../../../engine/results/test/index.test.mjs', import.meta.url);
export async function smoke() {
  const lines = readFileSync(src, 'utf8').replace(/\r\n?/g, '\n').split('\n');
  const a = lines.findIndex(l => l.startsWith('const RB = ')), b = lines.findIndex(l => l.startsWith('const CHECK = '));
  if (a < 0 || b < 0) throw new Error('engine-fixtures: the SMOKE table moved in index.test.mjs');
  const blk = lines.find(l => l.startsWith('const block = '));
  if (!blk) throw new Error('engine-fixtures: block() moved in index.test.mjs');
  // the engine test's own module imports (e.g. THURSTONE634, 26 Nov) are kept, their paths made absolute
  const imps = lines.filter(l => /^import .* from '\.{1,2}\/[^']+';$/.test(l)).map(l => l.replace(/'(\.{1,2}\/[^']+)'/, (m, p) => `'${new URL(p, src).href}'`));
  const head = ["import { readFileSync } from 'node:fs';", ...imps, "const assert = { ok: (c, m) => { if (!c) throw new Error(m); } };", blk].join('\n');
  const body = lines.slice(a, b).join('\n').replace(/import\.meta\.url/g, JSON.stringify(src.href));
  const dir = mkdtempSync(join(tmpdir(), 'tally-fixtures-')), f = join(dir, 'smoke.mjs');
  writeFileSync(f, `${head}\n${body}\nexport { SMOKE };\n`);
  return (await import(pathToFileURL(f).href)).SMOKE;
}
export const sameNum = (a, b) => a === b || (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-6 * Math.max(1e-300, Math.abs(b)));
export const relDiff = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(1e-300, Math.abs(b)));
// optimiser convergence measures (gradients near 1e-9, Newton decrements near 1e-25) are noise, not results
export const leaves = (o, k = '', out = []) => {
  if (typeof o === 'number' || (typeof o === 'string' && /^(-?Infinity|NaN)$/.test(o))) out.push([k, o]);
  else if (o && typeof o === 'object') for (const [x, v] of Object.entries(o)) { if (/gradient|decrement/i.test(x)) continue; leaves(v, k ? k + '.' + x : x, out); }
  return out;
};
// JSON with non-finite numbers kept as strings, as browser-run.mjs does.
export const plain = o => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v)));
