// Builds tally/Tally-stats.html, ONE self-contained page for the new Tally stats screens (slice S1), from tally/source/stats/.
// Inline CSS and JS, no remote scripts, no eval; the Content-Security-Policy meta lists the hash of the one script and the one style block.
// Usage, in tally/: node build-stats.mjs [out.html]. MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), src = join(here, 'source', 'stats');
const read = p => readFileSync(join(src, p), 'utf8');
const fail = m => { console.error('build-stats.mjs: ' + m); process.exit(1); };
const out = process.argv[2] || join(here, 'Tally-stats.html');
const sha = s => "'sha256-" + createHash('sha256').update(s, 'utf8').digest('base64') + "'";
const safe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

/* the start drawings: fixed markup from the pictures; inline style attributes become presentation attributes so the CSP can forbid them */
const art = JSON.parse(read('start-art.json')).map(s => s.replace(/ style="([^"]*)"/g, (m, v) =>
  v.split(';').filter(Boolean).map(d => { const i = d.indexOf(':'), k = d.slice(0, i).trim(), x = d.slice(i + 1).trim(); return k === 'display' ? '' : ` ${k}="${x}"`; }).join('')));
const examples = { silkworm: read('examples/silkworm.csv'), 'silkworm-days': read('examples/silkworm-days.csv') };
const json = v => JSON.stringify(v).replace(/</g, '\\u003c').split(String.fromCharCode(0x2028)).join('\\u2028').split(String.fromCharCode(0x2029)).join('\\u2029');

const words = read('words.js');
/* the field chooser's tree (shared/field-chooser, the same file as Tally.html's) */
const fieldTree = JSON.parse(readFileSync(join(here, '..', 'shared', 'field-chooser', 'field-tree.json'), 'utf8'));
if (fieldTree.v !== 1 || fieldTree.domains.length !== 3 || fieldTree.domains.reduce((n, d) => n + d.panels.length, 0) !== 28) fail('shared/field-chooser/field-tree.json: 3 domains and 28 panels are expected');
/* field-host.js, then Tally's own field of research window (source/web/field.js, one copy for both pages) */
const FILES = ['field-host.js', '../../../shared/field-chooser/field-chooser.js', '../web/field.js', 'csv.js', 'selection.js', 'examples.js', 'sheet.js', 'app.js'];
const js = safe([words, `window.TS.art=${json(art)};\nwindow.TS_EXAMPLES=${json(examples)};\nwindow.OSCAIL_FIELD_TREE=${json(fieldTree)};`, ...FILES.map(read)].join('\n'));
if (/\beval\s*\(|new\s+Function\s*\(|document\.write|\.innerHTML\s*=(?!\s*TS\.art)/.test(js.replace(/pc\.innerHTML = TS\.art\[i\]/, ''))) fail('the scripts contain eval, Function, document.write or an unsafe innerHTML');
if (js.includes(String.fromCharCode(0x2014))) fail('em dash in the scripts');
/* the window's own style rules, taken from Tally's home.css (one copy); stats.css gives them this page's colours */
const fwin = read('../web/home.css').split('\n').filter(l => /^(dialog)?\.fwin\b/.test(l)).join('\n');
if (!fwin.includes('.fwin .fbtn.primary')) fail('the field window rules were not found in source/web/home.css');
const css = [read('fonts.css'), read('base.css'), read('stats.css'), fwin, readFileSync(join(here, '..', 'shared', 'field-chooser', 'field-chooser.css'), 'utf8')].join('\n');
const help = /'stats\.help':\s*'([^']+)'/.exec(words)[1];

const page0 = read('index.html');
const csp = (css, js) => ["default-src 'none'", `script-src ${sha('\n' + js + '\n')}`, `style-src ${sha('\n' + css + '\n')}`, 'font-src data:', 'img-src data:', "base-uri 'none'", "form-action 'none'", "connect-src 'none'"].join('; ');
const page = page0.replace('@@CSP@@', csp(css, js)).replace('@@CSS@@', () => css).replace('@@JS@@', () => js).replace('@@HELP@@', help);
writeFileSync(out, page);
console.log(`build-stats.mjs: wrote ${out} (${(page.length / 1024).toFixed(0)} KB)`);
