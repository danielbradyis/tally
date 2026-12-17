// Tally asks exactly what the session tester asks (design key question-flow, locked): every walk script of the tester
// (tools/session-tester/test/<pack>*.json) and one plain walk per field pack is played with the same answers on the
// tester page and on Tally.html, and compared screen by screen: the screen's id, every word of the question screen,
// the answers offered and the boxes to fill; at the end, the answers kept and the test the chooser picks.
// Run from tally/: npm run test:questions   (builds both pages first; ONLY=mice,flies-4 limits the walks; JOBS=n)
// The way a walk answers is the tester's own (tools/session-tester/test/walk.mjs): a screen the script does not name
// is answered like a plain user.
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { console.log('playwright not installed: parity check skipped'); process.exit(0); }
const tally = resolve(import.meta.dirname, '..'), T = join(tally, 'tools', 'session-tester');
const tmp = mkdtempSync(join(tmpdir(), 'tally-parity-')); process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const trialPage = join(tmp, 'trial.html'), tallyPage = join(tally, 'Tally.html');
execFileSync(process.execPath, [join(T, 'build.mjs'), trialPage], { cwd: tally, stdio: 'ignore' });
if (!process.env.NO_BUILD) execFileSync(process.execPath, [join(tally, 'build.mjs')], { cwd: tally, stdio: 'ignore' });

const packs = readdirSync(join(T, 'packs')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort((a, b) => b.length - a.length);
const screens = new Set(JSON.parse(readFileSync(join(T, 'questions.json'), 'utf8')).screens.map(s => s.id));
let walks = packs.map(p => ({ name: p + ' (plain)', pack: p, plan: {} }));
for (const f of readdirSync(join(T, 'test')).filter(f => f.endsWith('.json')).sort()) {
  const pack = packs.find(p => f === p + '.json' || f.startsWith(p + '-')); if (!pack) continue;
  let plan; try { plan = JSON.parse(readFileSync(join(T, 'test', f), 'utf8')); } catch { continue; }
  if (!plan || typeof plan !== 'object' || Array.isArray(plan) || !Object.keys(plan).some(k => screens.has(k) || screens.has(k.replace(/_\d+$/, '')))) continue;
  walks.push({ name: f.slice(0, -5), pack, plan });
}
if (process.env.ONLY) { const only = process.env.ONLY.split(','); walks = walks.filter(w => only.includes(w.name) || only.includes(w.name.replace(' (plain)', ''))); }

import { play } from './question-flow-walk.mjs';
const browser = await chromium.launch();
async function one(w) {
  const errors = [], mk = async () => { const c = await browser.newContext({ viewport: { width: 1366, height: 768 } }); const p = await c.newPage(); p.setDefaultTimeout(4000); p.on('pageerror', e => errors.push(String(e))); return p; };
  const a = await mk(), b = await mk();
  try {
    await a.goto('file://' + trialPage + '?pack=' + w.pack); await a.fill('#p-code', 'T01'); await a.dispatchEvent('#p-code', 'input'); await a.click('#main [data-act=next]');
    await b.goto('file://' + tallyPage + '#q=open_s1&pack=' + w.pack);
    const [ra, rb] = await Promise.all([play(a, w.plan), play(b, w.plan)]);
    const diff = [];
    for (let i = 0; i < Math.max(ra.screens.length, rb.screens.length); i++) {
      const x = ra.screens[i] || {}, y = rb.screens[i] || {};
      for (const k of ['id', 'text', 'opts', 'boxes']) if (x[k] !== y[k]) { diff.push(`screen ${i + 1} ${k}: tester "${String(x[k]).slice(0, 160)}" | Tally "${String(y[k]).slice(0, 160)}"`); break; }
      if (diff.length) break;
    }
    if (ra.end !== rb.end) diff.push('answers or chosen test differ at the end');
    const last = (ra.screens[ra.screens.length - 1] || {}).id;
    if (errors.length) diff.push('page error: ' + errors[0]);
    return { name: w.name, n: ra.screens.length, last, diff };
  } catch (e) { return { name: w.name, n: 0, last: '', diff: ['walk failed at ' + (await Promise.all([a, b].map(p => p.evaluate(() => document.querySelector('#note').dataset.id).catch(() => '?')))).join(' / ') + ': ' + String(e).split('\n').slice(0, 3).join(' ')] }; }
  finally { await a.context().close(); await b.context().close(); }
}
const results = [], queue = walks.slice(), jobs = Math.max(1, Number(process.env.JOBS) || 4);
await Promise.all(Array.from({ length: jobs }, async () => { for (let w; (w = queue.shift());) { const r = await one(w); results.push(r); if (r.diff.length) console.log(`FAIL ${r.name}: ${r.diff.join('; ')}`); } }));
await browser.close();
const bad = results.filter(r => r.diff.length), ended = results.filter(r => r.last === 'end').length;
const stopped = results.filter(r => / STOPPED| STUCK/.test(r.last || ''));
for (const r of stopped) console.log(`note ${r.name}: the same on both pages, ${r.last}`);
console.log(`${results.length} walks, ${results.reduce((s, r) => s + r.n, 0)} screens compared, ${ended} reached the end, ${bad.length} differ`);
process.exit(bad.length ? 1 : 0);
