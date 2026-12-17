// Builds the opening player ("Let's start light") into one page. Run from tally/: node tools/player/build-opening.mjs [out.html]
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
const jsonSafe = s => s.replace(/<\//g, '<\\/');

const root = resolve(import.meta.dirname, '..', '..');
const rd = p => readFileSync(resolve(root, p), 'utf8');
const artDir = resolve(root, 'docs/design/species-art-2026-11-02/svg');
// A hashed style-src blocks style="..." attributes, so the art's inline styles become SVG presentation attributes (same look).
const noStyleAttrs = svg => svg.replace(/\sstyle="([^"]*)"/g, (_, css) => css.split(';').filter(d => d.includes(':')).map(d => { const i = d.indexOf(':'); return ` ${d.slice(0, i).trim()}="${d.slice(i + 1).trim()}"`; }).join(''));
const ART = {}; for (const f of readdirSync(artDir)) if (f.endsWith('.svg')) ART[f.replace('.svg', '')] = noStyleAttrs(rd('docs/design/species-art-2026-11-02/svg/' + f));
const css = rd('../office/design/family-style/round-4/D/base.css') + '\n' + rd('../office/design/family-style/round-4/D/style.css').replace('@import url("base.css");', '');
const own = `
html,body{height:100%;margin:0}body{overflow:auto}
.screen{position:relative;min-height:100vh;display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:32px;padding:88px 48px 48px 72px;max-width:1240px;margin:0 auto;box-sizing:border-box}
#q{min-width:0;max-width:520px}#chart{min-width:0;padding-top:12px}
@media (max-width:900px){.screen{grid-template-columns:1fr;padding:72px 24px 48px;gap:20px}#q{max-width:none}}
.grip{position:fixed;left:14px;top:12px;z-index:4;display:flex;gap:4px;padding:8px;opacity:.55;cursor:pointer}.grip i{width:5px;height:5px;border-radius:50%;background:var(--o-faint)}.grip:hover{opacity:1}
.menu{position:fixed;left:14px;top:36px;z-index:4;display:none}.grip:hover+.menu,.menu:hover{display:block}.menu .sec{padding-right:18px}
h1{font-size:var(--fs-xl);letter-spacing:-.02em;line-height:1.15;margin:0 0 18px;text-wrap:balance}h2{font-size:var(--fs-l);margin:0 0 10px}
.open h1{font-size:40px;margin-bottom:14px}.open p{font-size:var(--fs-l);margin:0 0 6px;color:var(--o-ink)}.open p.small{color:var(--o-muted);font-size:var(--fs);margin-bottom:28px}
.small{font-size:var(--fs-s);color:var(--o-muted);max-width:48ch}
.help{font-size:var(--fs-s);color:var(--o-ink);background:color-mix(in srgb,var(--o-accent) 8%,var(--o-surface));padding:10px 14px;border-radius:var(--leaf);max-width:48ch;line-height:1.5;margin:10px 0}
.ask{display:block;font-weight:600;margin:14px 0 6px;color:var(--o-ink)}
.input{box-sizing:border-box;width:100%;max-width:420px;min-height:var(--t);padding:6px 12px;border-radius:var(--leaf-s);border:1px solid var(--o-muted);background:var(--o-deck);color:var(--o-ink);font:inherit}.input.big{font-size:var(--fs-l);min-height:46px}.input.num{max-width:110px}select.input{max-width:130px}select.input.wide{max-width:260px}.row{display:flex;gap:8px;align-items:center}
.hits{margin:4px 0 0;max-width:420px}.hit{padding:8px 12px;border-radius:var(--leaf-s);cursor:pointer;border:1px solid transparent}.hit:hover,.hit:first-child{background:var(--o-hover);border-color:var(--o-hair)}
.ans{display:block;padding:10px 16px;border-radius:var(--leaf);border:1px solid var(--o-hair);background:var(--o-deck);margin-bottom:8px;font-size:var(--fs-l);cursor:pointer;max-width:520px;line-height:1.35}.ans:hover{background:var(--o-hover)}.ans.on{border-color:var(--o-accent);box-shadow:0 0 0 1px var(--o-accent);background:color-mix(in srgb,var(--o-accent) 10%,var(--o-deck));color:var(--o-accent);font-weight:600}.ans.last{color:var(--o-muted)}.ans.last:first-of-type,.ans.last+.ans:not(.last){margin-top:0}.ans:not(.last)+.ans.last{margin-top:16px}.ans .val{float:right;color:var(--o-muted);font-weight:500;font-size:var(--fs-s)}
.btnrow{position:static;display:flex;gap:8px;margin-top:22px}.btn.quiet{color:var(--o-muted)}
.art-wrap{position:relative;width:200px;height:160px}.art{width:200px;height:160px;cursor:pointer}.art svg{width:100%;height:100%}
.plus{position:absolute;right:4px;bottom:4px;width:30px;height:30px;border-radius:50%;border:0;background:var(--o-accent);color:var(--o-accent-ink);font-size:20px;line-height:1;cursor:pointer;box-shadow:var(--o-shadow-s)}
.tag{position:absolute;left:214px;bottom:10px;font-size:var(--fs-s);color:var(--o-accent);white-space:nowrap}.tag::before{content:"";position:absolute;left:-12px;top:50%;width:8px;height:1.5px;background:var(--o-accent)}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:14px;max-width:420px}.chip{display:inline-flex;align-items:center;gap:6px;padding:4px 12px;border-radius:999px;background:var(--o-hover);font-size:var(--fs-s);cursor:pointer}.chip b{color:var(--o-muted);cursor:pointer;font-weight:600}.small-chips{margin-top:10px}
#bubble{position:absolute;z-index:5}.bubble{background:var(--o-deck);box-shadow:var(--o-shadow);border-radius:var(--leaf-l);padding:18px 20px 14px;width:min(380px,calc(100vw - 48px));box-sizing:border-box}.field{display:block;margin:8px 0}.field span{display:block;font-weight:600;margin-bottom:4px;font-size:var(--fs-s)}
.taps .ans{font-size:var(--fs)}
#q.in>*{animation:rise .45s ease-out both}#q.in .fade.f2{animation-delay:.5s}#q.in .fade.f3{animation-delay:1.1s}#q.in .fade.f1{animation-delay:.15s}
@keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){#q.in>*{animation:none}}
#notes{position:fixed;right:16px;bottom:16px;z-index:6;width:44px;height:30px;overflow:hidden;padding:0;transition:none}#notes.open{width:260px;height:auto;padding:8px 10px}#note-tab{display:block;padding:6px 10px;font-size:var(--fs-s);cursor:pointer;color:var(--o-muted)}#notes.open #note-tab{display:none}#note-head{display:none;cursor:grab;font-size:var(--fs-s);font-weight:600;padding:0 0 4px;user-select:none}#notes.open #note-head{display:flex;justify-content:space-between}#notes textarea{width:100%;box-sizing:border-box;min-height:60px;border:1px solid var(--o-hair);border-radius:var(--leaf-s);padding:6px;font:inherit;font-size:var(--fs-s);background:var(--o-surface);color:var(--o-ink);resize:vertical}#notes .pill{font-size:var(--fs-s);min-height:24px;margin-top:4px}#notes-out{margin-top:6px;min-height:90px}
.ts-sp{--ts-line:#26302d}[data-theme=night] .ts-sp{--ts-line:#d6dedb}
`;
const page0 = `<!doctype html><html lang="en-GB" data-theme="day" data-size="normal" data-program="tally"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
__CSP__<title>Tally: let's start light (trial 3)</title>
<style>${css}\n${own}</style></head><body><div class="screen">
<div class="grip"><i></i><i></i><i></i></div><div class="deck menu"><div class="brand"><i></i>Tally</div><div class="sec on">Opening · trial 3</div><div class="sec" id="night">Night</div></div>
<div id="q"></div><div id="chart"><div id="bubble" hidden></div></div>
<div class="deck" id="notes"><span id="note-tab">Note</span><div id="note-head"><span>Note <small id="note-id"></small></span><span id="note-close">×</span></div><textarea id="note" placeholder="What is wrong, missing or good here?"></textarea><span class="pill" id="copy-notes">Copy all notes</span><textarea id="notes-out" hidden></textarea></div>
</div>
<script>window.OPENING=${jsonSafe(rd('source/web/opening.json'))};window.ART=${jsonSafe(JSON.stringify(ART))};</script>
<script>${rd('tools/player/opening.js')}</script></body></html>`;
// Only the page's own scripts and styles run: each inline one is allowed by its SHA-256 fingerprint (no 'unsafe-inline').
const hashOf = re => [...page0.matchAll(re)].map(m => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`).join(' ');
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${hashOf(/<script>([\s\S]*?)<\/script>/g)}; style-src ${hashOf(/<style>([\s\S]*?)<\/style>/g)}; img-src data:; base-uri 'none'; form-action 'none'">`;
const page = page0.replace('__CSP__', CSP);
const out = process.argv[2] || resolve(root, 'tools/player/out/opening.html'); mkdirSync(resolve(out, '..'), { recursive: true }); writeFileSync(out, page); console.log('wrote', out, Math.round(page.length / 1024), 'KB');
