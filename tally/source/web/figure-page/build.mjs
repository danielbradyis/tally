// Builds the figure page on its own, for the trial and the design check: figure-page.html, one file that opens by
// double-click. Everything is inlined (stats.js, the figures module, this page's files, the icons it uses, the fonts),
// and the Content-Security-Policy allows only those exact scripts and styles (by SHA-256): no remote code, no eval,
// no network. The left list is a stand-in for the frame (claude/screens-builder builds the real one); it is not part
// of the module. Start-up state for the design check comes from the address: #tab=axes&menu&view=a4 and so on.
// Run: node tally/source/web/figure-page/build.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { FIGURES, EXPORT, OWN, icons as iconsOf, exportFonts as fontsOf } from './parts.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.join(here, '..');
const tally = path.join(web, '..', '..');
const repo = path.join(tally, '..');
const read = p => fs.readFileSync(p, 'utf8');
const noClose = s => s.replace(/<\/(script|style)/gi, '<\\/$1');

const icons = iconsOf(repo);
const lexend = [300, 400, 600].map(w => `@font-face{font-family:Lexend;font-weight:${w};src:url(data:font/woff2;base64,${fs.readFileSync(path.join(tally, 'docs/design/ai-trial-2026-11-16/fonts', `lexend-${w}.woff2`)).toString('base64')}) format("woff2")}`);
const liberation = [['Regular', 400, 'normal'], ['Bold', 700, 'normal'], ['Italic', 400, 'italic']].map(([f, w, s]) => `@font-face{font-family:"Inter";font-weight:${w};font-style:${s};src:url(data:font/ttf;base64,${fs.readFileSync(path.join(web, 'figures/fonts', `Inter-${f}.ttf`)).toString('base64')}) format("truetype")}`);
const standalone = `html{font-size:min(calc(100vw/85.4),calc(100vh/48))}html,body{margin:0;height:100%}body{overflow:hidden;background:#fff;font:300 .9375rem/1.4 Lexend,sans-serif;color:#2b3440}
.app{height:100vh;display:grid;grid-template-columns:13.6rem minmax(0,1fr)}#main{min-width:0;height:100vh}
.nav{position:relative;border-right:1px solid #dde3ea;padding:1.1rem .8rem .8rem .9rem;display:flex;flex-direction:column}
.nav h2{margin:0;font-size:1.2rem;font-weight:600;color:#1d2b3a;line-height:1.2}
.nav .bub{position:absolute;right:-.8rem;top:1.5rem;width:1.55rem;height:1.55rem;border-radius:50%;background:#fff;border:1px solid #dde3ea;box-shadow:0 1px 4px rgba(29,43,58,.14);display:flex;align-items:center;justify-content:center;color:#5b6775;z-index:3}.nav .bub svg{width:.95rem;height:.95rem}
.nav .back{display:flex;align-items:center;height:1.6rem;margin:.1rem 0 .5rem -.35rem;font-size:.875rem;color:#5b6775}
.nav svg{flex:none;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;width:1.1rem;height:1.1rem}
.nav ul{list-style:none;margin:0;padding:0}
.nav li{display:flex;align-items:center;gap:.55rem;height:2.55rem;padding:0 .5rem;border-radius:.6rem;font-size:.9375rem;color:#1d2b3a;font-weight:400;border:1px solid transparent}
.nav li svg{width:1.4rem;height:1.4rem}
.nav li em{margin-left:auto;font-style:normal;font-size:.8125rem;color:#5b6775;font-weight:300}
.nav li.on{background:#eaf0f6;border-color:#d4dfeb}
.nav .att{display:flex;align-items:center;gap:.5rem;margin-top:auto;height:2.3rem;padding:0 .7rem;border:1px solid #dde3ea;border-radius:.6rem;font-weight:400;color:#1d2b3a}
.nav .att .c{margin-left:auto}
.nav .help{margin-top:.8rem;align-self:flex-start;font-weight:400;font-size:.875rem;border:1px solid #dde3ea;border-radius:1rem;padding:.15rem .8rem;color:#1d2b3a}`;
const css = noClose([...lexend, ...liberation, standalone, read(path.join(here, 'figure-page.css'))].join('\n'));

// the stand-in list (words in English: it is not part of the module and is replaced by the frame)
const I = (k, c) => `<svg viewBox="0 0 24 24" aria-hidden="true"${c ? ` class="${c}"` : ''}>${icons[k] || ''}</svg>`;
const nav = `<nav class="nav"><h2>Silkworm diets</h2><span class="back">${I('chevron-left')}All projects</span><span class="bub">${I('chevron-left')}</span><ul>`
  + [['document', 'Plan', 'Sealed'], ['data-table', 'Datasheet', 'Complete'], ['test', 'Result', 'Ready'], ['chart-bar', 'Figures', 'Ready', 'on'], ['document', 'Report', 'Draft']].map(([k, w, s, on]) => `<li${on ? ' class="on"' : ''}>${I(k)}${w}<em>${s}</em></li>`).join('')
  + `</ul><span class="att">${I('warning')}Attention${I('chevron-down', 'c')}</span><span class="help">Help</span></nav>`;

const exportFonts = fontsOf(web);
const boot = `window.TALLY_ICONS = ${JSON.stringify(icons)};\nwindow.TALLY_FIGURE_FONTS = ${JSON.stringify(exportFonts)};`;
const start = `(function () {
  var q = {}, dec = function (s) { try { return decodeURIComponent(s); } catch (e) { return ''; } };
  String(location.hash || '').replace(/^#/, '').split('&').forEach(function (p) { if (!p) return; var i = p.indexOf('='), k = dec(i < 0 ? p : p.slice(0, i)); if (k) q[k] = i < 0 ? true : dec(p.slice(i + 1)); });
  var start = { panel: typeof q.panel === 'string' ? q.panel : undefined, view: typeof q.view === 'string' ? q.view : undefined, tab: typeof q.tab === 'string' ? q.tab : undefined, axis: typeof q.axis === 'string' ? q.axis : undefined, zoom: q.zoom ? Number(q.zoom) : undefined, menu: q.menu === true, reset: q.reset === true, demo: typeof q.demo === 'string' ? q.demo : undefined };
  window.TallyFigures.make.preset = window.TALLY_PRESET;
  window.TALLY_FIGURE_PRESETS = window.TALLY_PRESETS;
  window.figurePage = window.TallyFigurePage.mount(document.getElementById('main'), { study: window.TALLY_SILKWORM, start: start });
})();`;
const presets = 'window.TALLY_PRESETS = ' + JSON.stringify(JSON.parse(read(path.join(web, 'figures', 'presets.json'))).presets).replace(/</g, '\\u003c') + ';';
const preset = 'window.TALLY_PRESET = ' + JSON.stringify(JSON.parse(read(path.join(web, 'figures', 'presets.json'))).presets.find(p => p.id === 'safe-common')).replace(/</g, '\\u003c') + ';';
const js = [read(path.join(web, 'stats.js')), read(path.join(web, 'i18n.js')), read(path.join(web, 'species.js')), ...FIGURES.concat(EXPORT).map(f => read(path.join(web, 'figures', f))), preset, presets, boot, ...OWN.map(f => read(path.join(here, f))), start].map(noClose).join('\n;\n');
const hash = s => `'sha256-${crypto.createHash('sha256').update(s, 'utf8').digest('base64')}'`;
const csp = `default-src 'none'; script-src ${hash(js)}; style-src ${hash(css)}; img-src data: blob:; font-src data:; base-uri 'none'; form-action 'none'`;
const html = `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tally: figures</title>
<script type="text/plain" id="font-licence">This page carries the Inter 4.0 fonts, unmodified, for its figures.
${noClose(read(path.join(web, 'figures/fonts/OFL.txt')))}</script>
<style>${css}</style>
</head>
<body>
<div class="app">${nav}<div id="main"></div></div>
<script>${js}</script>
</body>
</html>
`;
const out = path.join(here, 'figure-page.html');
/* Several test files build this page at the same time and read it at once: write a private file, then rename it over
   the page, so a reader sees the old whole page or the new one, never half of one. */
const tmp = out + '.' + process.pid + '.tmp';
fs.writeFileSync(tmp, html);
fs.renameSync(tmp, out);
console.log('wrote', path.relative(repo, out), Math.round(html.length / 1024) + ' KB');
