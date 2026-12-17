// Builds the Tally trial player into one page: the question file, every vocabulary pack, Tally's statistics
// functions and the engine, inlined. Run from tally/: node tools/trial-player/build.mjs [out.html]
// Default output: tools/trial-player/out/trial.html (not tracked in Git). A new field needs only a new file in packs/.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createHash } from 'node:crypto';
const here = import.meta.dirname, tally = resolve(here, '..', '..');
const rd = p => readFileSync(p, 'utf8');
const json = s => JSON.stringify(JSON.parse(s)).replace(/</g, '\\u003c');
const questions = rd(resolve(here, 'questions.json'));
const packs = {};
for (const f of readdirSync(resolve(here, 'packs')).filter(f => f.endsWith('.json')).sort()) { const p = JSON.parse(rd(resolve(here, 'packs', f))); packs[p.id] = p; }
const order = ['mice'];
const sorted = Object.fromEntries([...order.filter(k => packs[k]), ...Object.keys(packs).filter(k => !order.includes(k))].map(k => [k, packs[k]]));
const artifact = process.argv.includes('--artifact');
const argOut = process.argv.slice(2).find(a => !a.startsWith('--'));
const page0 = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tally question trial</title>
__CSP__
<style>${rd(resolve(here, 'style.css'))}</style></head><body>
<div class="wrap">
  <aside class="side"><div class="brand"><i></i>Tally <span class="soft light">question trial</span></div><div id="secs"></div></aside>
  <main id="main"></main>
  <aside class="notes"><h2>Comment on this screen <small id="note-id"></small></h2>
    <textarea id="note" placeholder="What is wrong, missing or good here?"></textarea>
    <div class="row mt8"><button class="btn" id="open-exp">Your comments <span id="ncount"></span></button></div></aside>
</div>
<div class="exp" id="exp" hidden><div class="card"><b>Your answers and comments</b><p class="soft small">Copy or download, and send them back.</p><textarea id="exp-text" readonly></textarea>
<div class="row"><button class="btn primary" id="exp-copy">Copy</button><button class="btn" id="exp-dl">Download</button><span class="grow"></span><button class="btn ghost" id="exp-close">Close</button></div></div></div>
<script>window.TRIAL_QUESTIONS=${json(questions)};window.TRIAL_PACKS=${JSON.stringify(sorted).replace(/</g, '\\u003c')};</script>
<script>${rd(resolve(tally, 'source/web/stats.js'))}</script>
<script>${rd(resolve(here, 'engine.js'))}</script>
</body></html>`;
// Only the page's own scripts and styles run: each inline one is allowed by its SHA-256 fingerprint (no 'unsafe-inline').
const hashOf = re => [...page0.matchAll(re)].map(m => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`).join(' ');
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${hashOf(/<script>([\s\S]*?)<\/script>/g)}; style-src ${hashOf(/<style>([\s\S]*?)<\/style>/g)}; img-src data:; base-uri 'none'; form-action 'none'">`;
const pageH = page0.replace('__CSP__', CSP);
// --artifact: the page body only (the host adds the skeleton), no download button (artifacts block downloads).
const page = artifact ? page0.replace(/^<!doctype html><html lang="en-GB"><head>[\s\S]*?<title>/, '<title>').replace(/__CSP__\n/, '<meta name="claude:viewport-fit-sides" content="cover">\n').replace('</head><body>', '').replace('</body></html>', '').replace('<button class="btn" id="exp-dl">Download</button>', '') : pageH;
const out = argOut ? resolve(argOut) : resolve(here, 'out', artifact ? 'trial-artifact.html' : 'trial.html');
mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, page);
console.log('wrote', out, Math.round(page.length / 1024), 'KB,', Object.keys(sorted).length, 'packs');
