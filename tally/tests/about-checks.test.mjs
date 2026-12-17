// The About section names the outside tools and versions from the case files, and only for tests that have cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { aboutChecks, CHECKED } from '../tools/about-checks.mjs';
const src = f => fs.readFileSync(new URL('../source/web/' + f, import.meta.url), 'utf8');
const app = src('app.js');
const line = r => `${r.name}: ` + r.tools.map(t => `${t.tool} (${t.cases} ${t.cases === 1 ? 'case' : 'cases'})`).join(', ');
test('About names SciPy 1.18.1 with its own case count for Welch t', () => {
  const t = aboutChecks().find(r => r.id === 'welcht');
  const d = JSON.parse(fs.readFileSync(new URL('../engine/reference/cases/2.1.json', import.meta.url), 'utf8'));
  assert.equal(t.cases, d.cases.length);
  const sp = t.tools.find(x => x.tool === 'SciPy 1.18.1');
  assert.equal(sp.cases, d.cases.length);
  assert.match(line(t), /^Welch t: SciPy 1\.18\.1 \(\d+ cases\), statsmodels 0\.15\.0 \(\d+ cases\)$/);
});
test('Welch ANOVA is listed; its log version is not', () => {
  const rows = aboutChecks();
  assert.ok(rows.some(r => r.id === 'welchanova' && /SciPy 1\.18\.1/.test(line(r))));
  assert.ok(!JSON.stringify(rows).toLowerCase().includes('logwelchanova'));
  assert.ok(!CHECKED.some(([id]) => /log/.test(id)));
});
test('About draws the lines through tr()/trn() and text nodes, no eval', () => {
  assert.match(app, /trn\(t\.cases, '\{tool\} \(\{n\} case\)', '\{tool\} \(\{n\} cases\)'/);
  assert.match(app, /tr\('How Tally\\'s answers are checked'\)/);
  assert.ok(app.includes('The tests below were compared with an outside tool before release.'));
  assert.ok(app.includes("class: 'about-checks'"));
  assert.ok(!/\beval\s*\(/.test(app));
  assert.ok(!app.includes('checked against SciPy and R') && !app.includes('have not been checked this way'));
});
test('results and report text never name an outside tool (only About does)', () => {
  for (const f of ['wizard.js', 'report-writer.js', 'report-page.js']) {
    const s = src(f);
    assert.ok(!/SciPy/.test(s), f + ' names SciPy');
    assert.ok(!/\bR\.(?=[`'" \n])|and R\b|against R\b/.test(s), f + ' claims a check against R');
  }
});
test('the stats page (the page the desktop program ships) has an About with the MIT text, the Lexend notice and the notices file', () => {
  const stats = f => fs.readFileSync(new URL('../source/stats/' + f, import.meta.url), 'utf8');
  const ctx = {}; vm.createContext(ctx); vm.runInContext(stats('words.js'), ctx);
  const W = ctx.TS.W, sa = stats('app.js');
  assert.match(W['stats.about.mit'], /^MIT License\n\nCopyright \(c\) 2026 Daniel Brady\n\nPermission is hereby granted, free of charge,/);
  assert.ok(W['stats.about.mit'].endsWith('OR OTHER DEALINGS IN THE SOFTWARE.'));
  assert.ok(W['stats.about.lexend'].includes('Copyright 2019 The Lexend Project Authors (https://github.com/googlefonts/lexend)'));
  assert.ok(W['stats.about.lexend'].includes('SIL Open Font License, Version 1.1'));
  for (const k of ['stats.about', 'stats.about.p', 'stats.about.mit', 'stats.about.lexend', 'stats.about.others', 'stats.about.close']) assert.ok(sa.includes(`tr('${k}')`), k + ' is not drawn through tr()');
  assert.ok(!sa.includes('THIRD_PARTY_NOTICES.txt') && !W['stats.about.notices'] && !W['stats.about.h'], 'no link: the file is in the install folder, not in web/');
  assert.ok(W['stats.about.others'].includes('THIRD_PARTY_NOTICES.txt') && W['stats.about.others'].includes('install folder'));
  const conf = JSON.parse(fs.readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
  const res = Object.values(conf.bundle.resources).sort(); assert.ok(Object.keys(conf.bundle.resources).includes("../../LICENSE"));
  assert.deepEqual(res, ['LICENSE', 'THIRD_PARTY_LICENSES.md', 'THIRD_PARTY_NOTICES.txt']);
  const page = fs.readFileSync(new URL('../Tally-stats.html', import.meta.url), 'utf8');
  assert.ok(page.includes('Copyright 2019 The Lexend Project Authors') && page.includes('function showAbout()'), 'Tally-stats.html is not rebuilt');
});
