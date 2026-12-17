// Chromium smoke test of the built tester page with the statistics engine packed in (19 November 2026). Builds the page,
// opens it in the pre-installed Chromium through Playwright under the page's own content security policy, waits for
// the engine, and runs every engine id on the inputs of the engine's own test (test/engine-fixtures.mjs). Every number
// must equal Node's index.mjs within 1e-6 relative (the rule of engine/results/test/browser-run.mjs: V8 builds differ in
// the last bit of Math functions). Also: no page error or CSP violation, and one tester dataset shown from the engine.
// Run from tally/: npm run test:tester-browser  (needs Playwright with Chromium; not part of npm run test:tester)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { load as loadEngine } from '../../../engine/results/index.mjs';
import { smoke, leaves, sameNum, relDiff, plain } from './engine-fixtures.mjs';
import { CASES } from './load.mjs';

const here = resolve(import.meta.dirname, '..'), tally = resolve(here, '..', '..');
const out = join(mkdtempSync(join(tmpdir(), 'tally-tester-')), 'trial.html');
execFileSync(process.execPath, [resolve(here, 'build.mjs'), out], { cwd: tally, stdio: 'inherit' });
const SMOKE = await smoke(), N = await loadEngine();
const want = Object.fromEntries(Object.entries(SMOKE).map(([id, [i, o]]) => [id, plain(N[id](structuredClone(i), o === undefined ? undefined : structuredClone(o)))]));
const stored = JSON.parse(readFileSync(resolve(here, 'test/fixtures/analyse-cases.json'), 'utf8')).cases;
const c0 = CASES.findIndex(c => c.name === 'welch');

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
let failed = 0;
try {
  const page = await browser.newPage(), logs = [];
  page.on('pageerror', e => logs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) logs.push('console: ' + m.text()); });
  await page.goto(pathToFileURL(out).href);
  const got = await page.evaluate(async ({ SMOKE, ds, sides, facts, f2 }) => {
    const t0 = performance.now(), A = await window.TallyEngine.ready, ms = Math.round(performance.now() - t0);
    const plain = o => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v)));
    const res = {}, errors = {};
    for (const [id, [i, o]] of Object.entries(SMOKE)) { try { res[id] = plain(A[id](i, o)); } catch (e) { errors[id] = String(e && e.stack || e); } }
    const ch = window.TrialChoice.choose(facts), r = window.TrialResults.shown(ds, sides, ch, f2);
    return { ms, unavailable: [...A.unavailable], res, errors, shown: { source: r.source, why: r.engineWhy || null, lines: r.lines.length, p: r.engine && r.engine.test && r.engine.test.p } };
  }, { SMOKE, ds: stored[c0].dataset, sides: CASES[c0].spec.sides, facts: CASES[c0].facts, f2: CASES[c0].f2 });
  await page.close();
  const bad = [...logs];
  if (got.unavailable.length) bad.push('unavailable: ' + got.unavailable.join(', '));
  for (const [id, e] of Object.entries(got.errors)) bad.push(`${id}: ${e.split('\n')[0]}`);
  let worst = 0, worstAt = '';
  for (const [id, w] of Object.entries(want)) {
    const g = new Map(leaves(got.res[id] || {}));
    for (const [k, v] of leaves(w)) {
      const x = g.get(k);
      if (typeof v === 'number' && typeof x === 'number') { const d = relDiff(x, v); if (d > worst) { worst = d; worstAt = `${id}.${k}`; } }
      if (!sameNum(x, v) && x !== v) bad.push(`${id}.${k}: page ${x}, Node ${v}`);
    }
  }
  if (got.shown.source !== 'engine') bad.push('tester welch dataset not shown from the engine: ' + got.shown.why);
  console.log(`engine ready ${got.ms} ms after page load; ${Object.keys(want).length} ids run in Chromium; largest relative difference from Node ${worst}${worstAt ? ' at ' + worstAt : ''}`);
  console.log(`tester welch dataset: shown from the ${got.shown.source}, ${got.shown.lines} lines, p ${got.shown.p}`);
  if (bad.length) { failed = bad.length; console.log('FAIL\n' + bad.slice(0, 40).join('\n')); } else console.log('PASS');
} finally { await browser.close(); }
process.exit(failed ? 1 : 0);
