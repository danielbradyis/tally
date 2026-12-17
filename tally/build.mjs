// Builds tally/Tally.html, the single page Tally is (in a browser and inside the desktop app), from
//   source/web/app.html     layout, with @@ placeholders
//   source/web/tally.css    Tally's look; its fonts are copied from shared/theme.css
//   source/web/*.js         the engine (stats.js), charts, data, interface, lessons, grid, wizard, shell
//   engine/                 the statistics engine (engine/results/index.mjs and all it reaches, WebAssembly inlined),
//                           packed by tools/session-tester/engine-pack.mjs into one script: window.TallyEngine
//   source/web/names.js         the one source of every label (titles, units, group names): window.TallyNames
//   source/web/handover.js      labelled columns plus the chosen test to the engine's input: window.TallyHandover
//   source/web/engine-adapter.js  sheet columns to the engine by test id: window.TallyEngineAdapter
//   source/web/arrive.js        the ARRIVE 2.0 checklist, filled from the plan and result: window.TallyArrive
//   source/web/report-writer.js the report, SI and ARRIVE text from plan and results: window.TallyReportWriter
//   source/web/report-page.js   the Report and Supplementary information pages (round 20 S-1, S-9): window.TallyReport
//   source/web/excel-xlsx.js    Tally's reader for Excel .xlsx workbooks, used by app.js when a file is opened: window.TallyExcel
//   source/web/lessons.json every explanation (checked here: links, assumptions, no em dashes)
//   source/web/examples/    the example datasets
//   shared/branding/        the suite's logos and names
//   THIRD_PARTY_LICENSES.md shown in About (licence audit, 2026-11-12)
// Usage, in tally/: npm run build. Never edit Tally.html; edit the sources and rebuild.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { readFileSync, writeFileSync, existsSync, renameSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { enginePack } from './tools/session-tester/engine-pack.mjs';
import { FIGURES as FIG_FILES, EXPORT as FIG_EXPORT, OWN as FIG_PAGE, icons as figureIcons, exportFonts } from './source/web/figure-page/parts.mjs';

const here = dirname(fileURLToPath(import.meta.url)), src = join(here, 'source', 'web'), suite = join(here, '..');
import { aboutChecks } from './tools/about-checks.mjs';
const read = p => readFileSync(p, 'utf8');
const fail = m => { console.error('build.mjs: ' + m); process.exit(1); };

/* fonts: the suite's, from shared/theme.css (the only place they live) */
const theme = read(join(suite, 'shared', 'theme.css'));
const fonts = ['--font-ui', '--font-mono'].map(k => { const m = new RegExp(k + ':[^;]+;').exec(theme); if (!m) fail(`${k} not found in shared/theme.css`); return m[0]; }).join(' ');
let css = read(join(src, 'tally.css'));
if (!css.includes('/* @@fonts */')) fail('tally.css: @@fonts placeholder missing');
css = css.replace('/* @@fonts */', fonts);
/* the new-look screens (sheet M1, plan P2, analyse A2, home H2; released 22 Nov 2026): Lexend (OFL-1.1, the same
   embedded files as the stats page, source/stats/fonts.css) and one stylesheet per screen set */
const LOOK = ['look.css', 'home.css', 'dashboard.css', 'sheet.css', 'panel.css', 'plan.css', 'plan-allocation.css', 'qflow.css', 'trial-band.css', 'quick.css', 'result.css', 'report.css', 'one-pager.css', 'calculator.css'].filter(f => existsSync(join(src, f)));
/* Inter (SIL OFL 1.1, unmodified): the figures' typeface, so a figure on the page is set in the font its widths were measured in (figure style A, 30 Nov 2026) */
css += '\n' + [['Regular', 400, 'normal'], ['Bold', 700, 'normal'], ['Italic', 400, 'italic']].map(([f, w, st]) => `@font-face{font-family:"Inter";font-weight:${w};font-style:${st};src:url(data:font/ttf;base64,${readFileSync(join(here, 'source', 'web', 'figures', 'fonts', `Inter-${f}.ttf`)).toString('base64')}) format("truetype")}`).join('\n');
css += '\n' + read(join(here, 'source', 'stats', 'fonts.css')) + '\n' + LOOK.map(f => read(join(src, f))).join('\n');
css += '\n' + read(join(suite, 'shared', 'field-chooser', 'field-chooser.css'));   // the field chooser (shared/field-chooser)
css += '\n' + read(join(suite, 'shared', 'layout-grid', 'layout-grid.css'));   // the experimental layout grid (shared/layout-grid)
css += '\n' + read(join(src, 'figure-page', 'figure-page.css'));   // the Figures page, all under .tfp

/* logos and names (names live with Gloss for now: docs/DECISIONS.md, 2026-10-17, host code) */
const LOGOS = join(suite, 'shared', 'branding', 'logos'), branding = JSON.parse(read(join(suite, 'gloss', 'source', 'branding.json')));
const ORDER = ['gloss', 'tally'], logos = {};
for (const id of ORDER) {
  const m = branding.modules[id] || (id === 'tally' ? { name: 'Tally', role: 'Tables, statistics and graphs' } : {}), png = join(LOGOS, id + '-128.png');
  const art = existsSync(png) ? `<img src="data:image/png;base64,${readFileSync(png).toString('base64')}" alt="" width="64" height="64">` : read(join(LOGOS, id + '.svg')).trim();
  logos[id] = { name: m.name || id, role: m.role || '', accent: m.accent || '', svg: art };
}
const tallySvg = read(join(LOGOS, 'tally.svg')).trim();

/* lessons.json: every link and assumption must exist, and no em dashes */
const lessonsText = read(join(src, 'lessons.json'));
if (lessonsText.includes(String.fromCharCode(0x2014))) fail('lessons.json contains an em dash; use a colon, comma or brackets');
const L = JSON.parse(lessonsText), lessonIds = new Set(L.lessons.map(l => l.id));
const learnJs = read(join(src, 'learn.js'));
for (const l of L.lessons) {
  if (!learnJs.includes(`LESSONS.${l.id} =`)) fail(`lesson "${l.id}" has no figure in learn.js`);
  for (const k of ['title', 'short', 'formal', 'plain', 'try', 'takeaway']) if (!l[k] || !l[k].length) fail(`lesson "${l.id}" has no ${k}`);
}
for (const [id, t] of Object.entries(L.tests)) {
  if (!lessonIds.has(t.lesson)) fail(`test "${id}" links to a missing lesson "${t.lesson}"`);
  for (const a of t.assumptions) if (!L.assumptions[a]) fail(`test "${id}" lists a missing assumption "${a}"`);
}
for (const [id, a] of Object.entries(L.assumptions)) if (!lessonIds.has(a.lesson)) fail(`assumption "${id}" links to a missing lesson "${a.lesson}"`);

/* card pictures of Home (home H2: the agreed thumbnails "Dots, mean and interval" and "Scatter"), cleaned again on use */
const art = Object.fromEntries(['thumb-dots', 'thumb-scatter'].map(n => [n, read(join(src, 'art', n + '.svg')).replace(/ class="fig"/, '').replace(/ width="[\d.]+" height="[\d.]+"/, '').replace(/<title>.*?<\/title>/, '').trim()]));
/* the one-page sheet of each test (tools/one-pagers/make.mjs; job info-symbol): only the parts the sheet shows (one-pager.js), the figure as its SVG text */
const OP = join(src, 'one-pagers'), onePagers = {};
for (const { id } of JSON.parse(read(join(OP, 'index.json')))) {
  const j = JSON.parse(read(join(OP, id + '.json')));
  if (j.id !== id || !j.figure || !existsSync(join(OP, j.figure.file))) fail(`one-pagers/${id}.json: id or figure missing`);
  onePagers[id] = { test: j.test, for: j.for, needs: j.needs.map(n => ({ title: n.title, plain: n.plain })), notFor: j.notFor,
    example: { title: j.example.title, question: j.example.question, source: j.example.source, licence: j.example.licence },
    result: { head: j.result.head, rows: j.result.rows, words: j.result.words !== j.report.results ? j.result.words : '' },   /* the result sentence is shown once: under How to report when it is the same */ methods: j.report.methods, results: j.report.results,
    legend: j.figure.legend, svg: read(join(OP, j.figure.file)).trim() };
}
const examples = { silkworm: read(join(src, 'examples', 'silkworm.csv')), silkdiets: read(join(src, 'examples', 'silkworm-diets.csv')), silkdays: read(join(src, 'examples', 'silkworm-sex-days.csv')) };
/* one small real example per field (job field-examples, 1 Dec 2026): the manifest and each example's CSV */
const fieldExamples = JSON.parse(read(join(src, 'examples', 'field-examples.json')));
for (const f of fieldExamples) examples[f.id] = read(join(src, 'examples', f.file));

/* scripts, in load order; the engine is marked so tests can check the copy inside the page */
const SHELL = ['field.js', 'patches.js', 'send-back.js', 'dashboard.js', 'dashboard-tasks.js', 'help-extra.js', 'home.js', 'sheet.js', 'labels.js', 'plan.js', 'trusted-time.js', 'plan-sizing.js', 'plan-routing.js', 'plan-seal.js', 'plan-allocation.js', 'one-pager.js', 'test-list.js', 'figure-layouts.js', 'planned-n.js', 'p-words.js', 'several.js', 'descriptives.js', 'sheet-checks.js', 'result.js', 'report-docx.js', 'report-page.js', 'arrive-export.js', 'trial-data.js'].filter(f => existsSync(join(src, f)));
/* the figure code (source/web/figures/, the agreed 19 Nov style), in the order its files need; F.make takes one preset */
/* the figure code: the Figures page's list plus graphs-relate.js and compact-grid.js for the report (scatter, SI) */
const FIGS = FIG_FILES.flatMap(f => f === 'panel.js' ? ['graphs-relate.js', 'graphs-checks.js', 'compact-grid.js', f] : [f]).concat(FIG_EXPORT).map(f => 'figures/' + f);
/* the Figures page (source/web/figure-page/, round 20 designs G-1 to G-6): its own scripts after the figure code */
const FIGPAGE = FIG_PAGE.map(f => 'figure-page/' + f);
const figPreset = JSON.parse(read(join(src, 'figures', 'presets.json'))).presets.find(p => p.id === 'safe-common');
if (!figPreset) fail('figures/presets.json: preset safe-common not found');
/* Tally's test chooser: source/web/test-chooser.js is the one source; tools/session-tester/choice.js is the tester's copy, kept in step with it by tools/session-tester/test/choice.test.mjs */
const OUTSIDE = { 'choice.js': join(here, 'tools', 'session-tester', 'choice.js'), 'field-chooser.js': join(suite, 'shared', 'field-chooser', 'field-chooser.js'), 'layout-grid.js': join(suite, 'shared', 'layout-grid', 'layout-grid.js'), 'allocation.js': join(suite, 'shared', 'allocation', 'allocation.js') };
/* the locked question flow (design key question-flow): the session tester's own question file, field packs, session
   loader and engine, packed from tools/session-tester/ unchanged, so Tally asks exactly what the tester asks.
   source/web/qflow.js is the adapter that gives the engine its place in Tally's frame. The only change made here is
   the two storage names, so Tally and the tester page never share a run and a trial session file can never replace
   the locked questions inside Tally. */
const TESTER = join(here, 'tools', 'session-tester');
const testerPacks = Object.fromEntries(readdirSync(join(TESTER, 'packs')).filter(f => f.endsWith('.json')).map(f => JSON.parse(read(join(TESTER, 'packs', f)))).sort((a, b) => a.name.localeCompare(b.name, 'en')).map(p => [p.id, p]));
const testerSession = () => {
  let code = read(join(TESTER, 'session.js'));
  for (const [from, to] of [["const STORE = 'tally.tester.session.v1';", "const STORE = 'tally.questions.session.v1';"], ["const STATE = 'tally.tester.v1';", "const STATE = 'tally.questions.v1';"]]) {
    if (code.split(from).length !== 2) fail(`tools/session-tester/session.js: expected exactly one "${from}"`);
    code = code.replace(from, to);
  }
  return code;
};
/* the tester's other parts, in the tester page's own order (tools/session-tester/build.mjs); choice.js is above */
const TESTER_PARTS = ['observed', 'numbers', 'dummy', 'sexgender', 'scope', 'strata', 'analyse', 'results', 'conduct', 'power', 'prompts'].map(n => 'tester-' + n + '.js');
Object.assign(OUTSIDE, { 'tester-engine.js': join(TESTER, 'engine.js') }, Object.fromEntries(TESTER_PARTS.map(f => [f, join(TESTER, f.slice(7))])));
/* the seal (seal/seal.mjs) and, for the trusted time, seal/revocation.mjs, record.mjs and services.mjs: modules,
   unchanged. Each runs inside its own function; its static imports become reads of the modules packed before it and
   its "export" words are dropped, so the page keeps only hashed classic scripts. window.TallySeal gives what the plan
   needs; window.TallyStamp the trusted time (job stamp-trial, 30 Nov 2026), used by source/web/trusted-time.js. */
const SEAL_PARTS = ['seal', 'revocation', 'record', 'services', 'certificate'];
const sealJs = () => {
  const parts = SEAL_PARTS.map((name, i) => {
    let code = read(join(here, 'seal', name + '.mjs'));
    code = code.replace(/^import\s*\{([^}]*)\}\s*from\s*'\.\/([\w-]+)\.mjs';/gm, (m, names, from) => {
      if (!SEAL_PARTS.slice(0, i).includes(from)) fail(`seal/${name}.mjs: imports ./${from}.mjs, which is not packed before it`);
      return `const {${names.replace(/\s+as\s+/g, ': ')}} = M.${from};`;
    });
    if (/^\s*import\b|export\s+(default|\{)/m.test(code)) fail(`seal/${name}.mjs: an import or a default export cannot be packed`);
    const names = [...code.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);
    return `M.${name} = (function () {\n${code.replace(/^export\s+/gm, '')}\nreturn { ${names.join(', ')} };\n})();`;
  });
  const S = 'M.seal', R = 'M.record', V = 'M.services', C = 'M.certificate';
  const stamp = { SealError: S, canonicalText: S, fingerprint: S, digest: S, toHex: S, readResponse: S, newInstallationCode: S,
    planRecord: R, sealFile: R, verifyFile: R, fileText: R, parseFileText: R, toBase64: R, fromBase64: R,
    SERVICES: V, MIN_GAP_MS: V, anchorsOf: V, requestStamp: V, certificateContent: C, printCertificate: C };
  return `(function (root) {\n'use strict';\nconst M = {};\n${parts.join('\n')}\nroot.TallySeal = { canonicalText: M.seal.canonicalText, fingerprint: M.seal.fingerprint, SealError: M.seal.SealError };\n` +
    `root.TallyStamp = Object.freeze({ ${Object.entries(stamp).map(([k, m]) => `${k}: ${m}.${k}`).join(', ')} });\n})(globalThis);`;
};
const FILES = ['stats.js', 'families/registry.js', ...readdirSync(join(src, 'families')).filter(f => f.endsWith('.js') && f !== 'registry.js').sort().map(f => 'families/' + f), 'handover.js', 'names.js', 'engine-adapter.js', 'arrive.js', 'species.js', 'report-writer.js', 'charts.js', 'data.js', 'ui.js', 'i18n.js', 'excel-xlsx.js', 'icons.js', 'learn.js', 'grid.js', 'test-chooser.js', 'wizard.js', 'app.js', 'project.js', 'choice.js', 'seal.js', 'field-chooser.js', 'layout-grid.js', 'allocation.js', ...FIGS, ...FIGPAGE, ...SHELL, 'shell.js', 'panel.js', 'quick.js', 'identify.js', 'checklist.js', 'calculator.js', 'qflow.js', 'tester-session.js', ...TESTER_PARTS, 'tester-engine.js'];
const safe = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const json = v => JSON.stringify(v).replace(/</g, '\\u003c');
/* the field chooser's tree (shared/field-chooser, one copy for both pages; make-field-tree.mjs makes it from the research files) */
const fieldTree = JSON.parse(read(join(suite, 'shared', 'field-chooser', 'field-tree.json')));
if (fieldTree.v !== 1 || fieldTree.domains.length !== 3 || fieldTree.domains.reduce((n, d) => n + d.panels.length, 0) !== 28) fail('shared/field-chooser/field-tree.json: 3 domains and 28 panels are expected');
/* the trial guide (Help, Trial guide) only in a trial build: TALLY_TRIAL=1 or --trial, as for the comment band below */
const TRIAL_BUILD = process.env.TALLY_TRIAL === '1' || process.argv.includes('--trial');
const data = `window.TALLY_LESSONS=${json(L)};\nwindow.TALLY_EXAMPLES=${json(examples)};\nwindow.TALLY_FIELD_EXAMPLES=${json(fieldExamples)};\nwindow.TALLY_ART=${json(art)};\nwindow.TALLY_ONE_PAGERS=${json(onePagers)};\nwindow.TALLY_FIGURE_PRESET=${json(figPreset)};\nwindow.TALLY_FIGURE_PRESETS=${json(JSON.parse(read(join(src, 'figures', 'presets.json'))).presets)};\nwindow.TALLY_ICONS=${json(figureIcons(suite))};\nwindow.TALLY_FIGURE_FONTS=${json(exportFonts(src))};\nwindow.OSCAIL_LOGOS_MAP=${json(logos)};\nwindow.OSCAIL_SUITE=${json({ name: 'Oscail Institute', tagline: branding.tagline })};\nwindow.TALLY_CHECKS=${json(aboutChecks())};\nwindow.TALLY_THIRD_PARTY=${json(read(join(here, 'THIRD_PARTY_LICENSES.md')))};\nwindow.TALLY_TRIAL_GUIDE=${json((TRIAL_BUILD && existsSync(join(here, 'docs', 'TRIAL-GUIDE.md')) ? read(join(here, 'docs', 'TRIAL-GUIDE.md')) : '').split('\n').filter(l => !/^!\[/.test(l) && !/\[GAP/.test(l)).join('\n'))};\nwindow.OSCAIL_FIELD_TREE=${json(fieldTree)};`;
/* the statistics engine, packed from tally/engine at build time (never copied): window.TallyEngine.ready gives the
   object of every analysis by test id. Its WebAssembly is compiled from inlined bytes, hence 'wasm-unsafe-eval' below. */
const engine = `/* @@begin engine */\n${safe(enginePack(join(here, 'engine')))}\n/* @@end engine */`;
const trial = `window.TRIAL_QUESTIONS=${json(JSON.parse(read(join(TESTER, 'questions.json'))))};\nwindow.TRIAL_PACKS=${json(testerPacks)};\nwindow.TrialBlockerWords=${json(JSON.parse(read(join(TESTER, 'blockers-words.json'))))};\n/* the trial's comment band: the session tester's own markup (source/web/trial-band.html), shown by qflow.js only when the page is built with TALLY_TRIAL=1 or --trial (release.mjs does), so the normal page and version 1 never show it (job trial-comment-move, 1 Dec 2026) */${process.env.TALLY_TRIAL === '1' || process.argv.includes('--trial') ? '\nwindow.TALLY_TRIAL=true;' : ''}\nwindow.TALLY_VERSION=${json(existsSync(join(here, 'package.json')) ? JSON.parse(read(join(here, 'package.json'))).version : '')};\nwindow.TRIAL_BAND_HTML=${json(read(join(src, 'trial-band.html')).trim())};`;
const scripts = [`<script>\n${data}\n</script>`, `<script>\n${trial}\n</script>`, `<script>\n${engine}\n</script>`, ...FILES.map(f => {
  const code = f === 'seal.js' ? sealJs() : f === 'tester-session.js' ? testerSession() : read(OUTSIDE[f] || join(src, f));
  return `<script>\n${f === 'stats.js' ? '/* @@begin stats.js */\n' + safe(code) + '\n/* @@end stats.js */' : safe(code)}\n</script>`;
})].join('\n');

let page = read(join(src, 'app.html'));
const put = (mark, text) => { if (!page.includes(mark)) fail(`app.html: ${mark} not found`); page = page.replace(mark, () => text); };
put('<!-- @@favicon -->', `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(tallySvg)}">`);
put('/* @@css */', css);
put('<!-- @@logo -->', tallySvg);
put('<!-- @@scripts -->', scripts);

/* Content security policy for the browser page (the desktop app has its own in tauri.conf.json; there both
   apply): only these exact inline scripts may run (by SHA-256), nothing loads from the network, no eval.
   connect-src is the desktop bridge's channel; a browser has no such address. */
/* Hash exactly what the browser hashes. Its HTML parser turns CRLF and lone CR into LF before a script's text
   exists, so a Windows checkout (Git's autocrlf gives CRLF sources) hashed raw would block every script and leave
   a blank page. The page is written with LF too, so the file on disk and the hashes agree. */
page = page.replace(/\r\n?/g, '\n');
if (page.includes('\0')) fail('the page contains a NUL character, which the HTML parser would change');
const inline = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if ((page.match(/<script\b/gi) || []).length !== inline.length) fail('every script must be a plain inline <script> so it can be hashed');
const hashes = inline.map(c => `'sha256-${createHash('sha256').update(c, 'utf8').digest('base64')}'`);
const csp = `default-src 'none'; script-src ${hashes.join(' ')} 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src ipc: http://ipc.localhost; object-src 'none'; base-uri 'none'; form-action 'none'`;
put('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">`);

/* write then rename, so a reader (a test running alongside) never sees a half-written page */
const tmp = join(here, `Tally.html.${process.pid}.tmp`);
writeFileSync(tmp, page); renameSync(tmp, join(here, 'Tally.html'));
console.log(`Built Tally.html (${Math.round(page.length / 1024)} KB): ${FILES.length} scripts, ${L.lessons.length} lessons, ${Object.keys(L.tests).length} tests explained.`);
