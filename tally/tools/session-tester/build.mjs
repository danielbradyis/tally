// Builds the Tally session tester into one page: the built-in question file, every vocabulary pack, Tally's statistics
// functions, the session file loader and the engine, inlined. Run from tally/: node tools/session-tester/build.mjs [out.html]
// Default output: tools/session-tester/out/trial.html (not tracked in Git). The page makes no network requests: its
// content security policy allows nothing outside the page itself, so a session file can never load anything. The
// statistics engine (engine/results/index.mjs) is packed in by engine-pack.mjs with its WebAssembly inlined; compiling
// that WebAssembly needs 'wasm-unsafe-eval', which allows no JavaScript eval.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { enginePack } from './engine-pack.mjs';
const here = import.meta.dirname, tally = resolve(here, '..', '..');
// Line ends are made LF: a Windows checkout (core.autocrlf=true) or git archive gives the sources CRLF, and the browser
// turns CRLF into LF before it checks each inline script against its fingerprint below, so a CRLF script was blocked and
// the page stayed blank (early trial zip, 17 November 2026).
const rd = p => readFileSync(p, 'utf8').replace(/\r\n?/g, '\n');
const json = s => JSON.stringify(JSON.parse(s)).replace(/</g, '\\u003c');
const questions = rd(resolve(here, 'questions.json'));
const packs = {};
for (const f of readdirSync(resolve(here, 'packs')).filter(f => f.endsWith('.json')).sort()) { const p = JSON.parse(rd(resolve(here, 'packs', f))); packs[p.id] = p; }
// Alphabetical by name, so no field is put first.
const sorted = Object.fromEntries(Object.values(packs).sort((a, b) => a.name.localeCompare(b.name, 'en')).map(p => [p.id, p]));
const argOut = process.argv.slice(2).find(a => !a.startsWith('--'));
const page0 = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tally question trial</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src __HASHES__ 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<style>${rd(resolve(here, 'style.css'))}</style></head><body>
<div class="wrap">
  <aside class="side"><div class="brand"><i></i>Tally <span class="soft" style="font-weight:400">question trial</span></div><div id="secs"></div></aside>
  <main id="main"></main>
</div>
${rd(resolve(tally, 'source/web/trial-band.html')).trim()}
<div class="exp" id="exp" hidden><div class="card"><b>Your results</b><p class="soft small">Copy them and send them back.</p><textarea id="exp-text" readonly></textarea>
<div class="row"><button class="btn primary" id="exp-copy">Copy</button><span class="grow"></span><button class="btn ghost" id="exp-close">Close</button></div></div></div>
<script>window.TRIAL_QUESTIONS=${json(questions)};window.TRIAL_PACKS=${JSON.stringify(sorted).replace(/</g, '\\u003c')};</script>
<script>${rd(resolve(tally, 'source/web/stats.js'))}</script>
<script>${rd(resolve(here, 'session.js'))}</script>
<script>window.TrialBlockerWords = ${JSON.stringify(JSON.parse(rd(resolve(here, 'blockers-words.json')))).replace(/</g, '\\u003c')};</script>
<script>${rd(resolve(here, 'choice.js'))}</script>
<script>${rd(resolve(here, 'observed.js'))}</script>
<script>${rd(resolve(here, 'numbers.js'))}</script>
<script>${rd(resolve(here, 'dummy.js'))}</script>
<script>${rd(resolve(here, 'sexgender.js'))}</script>
<script>${rd(resolve(here, 'scope.js'))}</script>
<script>${rd(resolve(here, 'strata.js'))}</script>
<script>${rd(resolve(here, 'analyse.js'))}</script>
<script>${enginePack(resolve(tally, 'engine'))}</script>
<script>${rd(resolve(here, 'results.js'))}</script>
<script>${rd(resolve(here, 'conduct.js'))}</script>
<script>${rd(resolve(here, 'power.js'))}</script>
<script>${rd(resolve(here, 'prompts.js'))}</script>
<script>${rd(resolve(here, 'engine.js'))}</script>
</body></html>`;
// Only the page's own scripts may run: each is allowed by its SHA-256 fingerprint, so an inline event handler or
// script injected by a bad session file would be blocked even if escaping ever failed.
const hashes = [...page0.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
const page = page0.replace('__HASHES__', hashes.join(' '));
const out = argOut ? resolve(argOut) : resolve(here, 'out', 'trial.html');
mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, page);
console.log('wrote', out, Math.round(page.length / 1024), 'KB,', Object.keys(sorted).length, 'packs');
