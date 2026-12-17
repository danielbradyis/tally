// The names Tally keeps things under in the browser never change (AGENTS.md rule 8; hard-to-change BEFORE-BUILD
// item 8: "a test that fails if any changes"). This test reads every script Tally is built from and fails when a
// storage name is renamed, removed or added without being written here. A NEW name may be added to the list in the
// commit that adds it; a name already here is never edited or taken away: work kept under it on people's computers
// would be lost. Tally uses localStorage only: no IndexedDB, and no sessionStorage but Reset local data's one-time note (shell.js).
// Run from tally/: node --test tests/storage-names.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tally = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/* every name, by the file that holds it. A name ending in a dot is the fixed start of a computed name:
     tally.questions.v1.p.<project id>   the question flow's run for one project (qflow.js, field.js, panel.js)
     tally.panel.v1.p.<project id>       the right panel's place for one project (panel.js)
     tally.quick.v1.labels.<project id>  the labels the test bar's pane last wrote, so it never replaces the guided panel's (quick.js; 8 Dec 2026)
   and, from the two names build.mjs gives the packed question engine (tools/session-tester/session.js, engine.js):
     tally.questions.v1.<session key>, tally.questions.v1.earlier.<time>
   The tester page (tools/session-tester, not part of Tally.html) has its own: tally.tester.v1.<session key>,
   tally.tester.v1.earlier.<time>, tally.tester.session.v1. */
const NAMES = {
  'source/web/project.js': ['tally.projects', 'tally.projects.v1-backup', 'tally.textsize', 'tally.uiscale'],
  'source/web/app.js': ['tally.prefs', 'tally.recovery'],
  'source/web/sheet.js': ['tally.labelrows', 'tally.titlerow'],
  'source/web/dashboard.js': ['tally.dashboard'],   /* 1 Dec 2026, job dashboard-build: each person's dashboard choices (view, pins, sizes, marks, name) */
  'source/web/dashboard-tasks.js': ['tally.today'],   /* 5 Dec 2026, job today-box: the Today box's ticks and its two choices (Today or Next days, Show done) */
  'source/web/field.js': ['tally.field', 'tally.field.own', 'tally.questions.v1.p.'],
  'source/web/qflow.js': ['tally.questions.v1.p.', 'tally.tband.pos'],   /* 9 Dec 2026, the trial suggestion box's place, kept when moved */
  'source/web/panel.js': ['tally.panel.v1.p.', 'tally.panels', 'tally.questions.v1.p.'],
  'source/web/patches.js': ['tally.addins', 'tally.addins.log'],
  'source/web/quick.js': ['tally.quick.v1.labels.'],
  'source/web/figure-page/looks.js': ['tally.figures.looks', 'tally.figures.mine'],   /* 4 Dec 2026, my default figure style (Part A step 5) */
  'source/web/send-back.js': ['tally.feedback.v1.'],
  'source/web/shell.js': ['tally.dashboard', 'tally.panel.v1.p.', 'tally.projects', 'tally.questions.v1.p.', 'tally.quick.v1.labels.', 'tally.reset.again', 'tally.sidebar.collapsed', 'tally.today'],   /* 10 Dec 2026, job ux-clean-launch: Reset local data removes these; tally.reset.again is its one-time note in sessionStorage */
  'source/stats/field-host.js': ['tally.field'],
  'tools/session-tester/session.js': ['tally.tester.session.v1', 'tally.tester.v1'],
  'build.mjs': ['tally.questions.session.v1', 'tally.questions.v1', 'tally.tester.session.v1', 'tally.tester.v1'],
};
/* every file that touches the browser's storage at all */
const USERS = ['source/stats/field-host.js', 'source/web/app.js', 'source/web/dashboard-tasks.js', 'source/web/dashboard.js', 'source/web/field.js', 'source/web/figure-page/figure-page.js', 'source/web/figure-page/page-model.js', 'source/web/figure-page/tabs.js', 'source/web/panel.js', 'source/web/patches.js', 'source/web/project.js', 'source/web/qflow.js', 'source/web/quick.js', 'source/web/report-page.js', 'source/web/send-back.js', 'source/web/sheet.js', 'source/web/shell.js', 'tools/session-tester/engine.js', 'tools/session-tester/session.js'];
/* 'tally.<word>' texts that are file names, not storage names */
const NOT_STORAGE = new Set(['tally.css', 'tally.svg']);
/* built pages (never in git; made from the scripts read here) */
const BUILT = new Set(['source/web/figure-page/figure-page.html']);

function scripts() {
  const out = [];
  const walk = rel => {
    for (const e of fs.readdirSync(path.join(tally, rel), { withFileTypes: true })) {
      const r = rel + '/' + e.name;
      if (e.isDirectory()) { if (!['test', 'node_modules'].includes(e.name)) walk(r); } else if (/\.(js|mjs|cjs|html)$/.test(e.name) && !BUILT.has(r)) out.push(r);
    }
  };
  walk('source');
  for (const f of fs.readdirSync(path.join(tally, 'tools', 'session-tester'))) if (/\.js$/.test(f)) out.push('tools/session-tester/' + f);
  out.push('build.mjs', 'build-stats.mjs');
  return out.sort();
}
const FILES = scripts(), text = Object.fromEntries(FILES.map(f => [f, fs.readFileSync(path.join(tally, f), 'utf8')]));
const uniq = a => [...new Set(a)].sort();

test('storage names: every "tally." name in every script is exactly the list written here, file by file', () => {
  const found = {};
  for (const f of FILES) {
    const names = uniq([...text[f].matchAll(/(['"`])(tally\.[A-Za-z0-9_.-]+)\1/g)].map(m => m[2]).filter(n => !NOT_STORAGE.has(n)));
    if (names.length) found[f] = names;
  }
  assert.deepEqual(found, NAMES);
});

test('storage names: a name given straight to the storage is one of the list', () => {
  const all = new Set(Object.values(NAMES).flat());
  for (const f of FILES) for (const m of text[f].matchAll(/\b(?:getItem|setItem|removeItem)\(\s*(['"`])([^'"`]*)\1/g)) assert.ok(all.has(m[2]), `${f}: "${m[2]}" is not in the list of storage names`);
});

test('storage names: only the files written here touch the browser’s storage, and none uses IndexedDB or sessionStorage', () => {
  assert.deepEqual(FILES.filter(f => /localStorage|sessionStorage|indexedDB/i.test(text[f])), USERS);
  /* the one exception (job ux-clean-launch, 10 Dec 2026): Reset local data's one-time note for the page it loads again,
     in this tab only; losing it loses nothing (the names were removed already), so no data are kept there */
  const own = f => f === 'source/web/shell.js' ? text[f].replace(/root\.sessionStorage\.(getItem|setItem|removeItem)\(RESET_MARK(, '1')?\)/g, '') : text[f];
  assert.equal((text['source/web/shell.js'].match(/sessionStorage/g) || []).length, 3, 'shell.js: the session store only for the Reset note');
  for (const f of FILES) assert.ok(!/sessionStorage|indexedDB/i.test(own(f)), f);
});

test('storage names: the packed page gets the question engine’s two names from build.mjs, each replaced exactly once', () => {
  const b = text['build.mjs'], s = text['tools/session-tester/session.js'];
  for (const [from, to] of [["const STORE = 'tally.tester.session.v1';", "const STORE = 'tally.questions.session.v1';"], ["const STATE = 'tally.tester.v1';", "const STATE = 'tally.questions.v1';"]]) {
    assert.equal(s.split(from).length, 2, from);
    assert.ok(b.includes(`["${from}", "${to}"]`), to);
  }
  assert.match(s, /stateKey: STATE \+ '\.' \+ key, statePrefix: STATE \+ '\.'/);
  assert.match(text['tools/session-tester/engine.js'], /SES\.statePrefix \+ 'earlier\.' \+ Date\.now\(\)/);
});

test('storage names: the names with a project’s id are built from the fixed start and the id, nothing between', () => {
  assert.match(text['source/web/qflow.js'], /const KEY = 'tally\.questions\.v1\.p\.';/);
  assert.match(text['source/web/qflow.js'], /localStorage\.getItem\(KEY \+ id\)/);
  assert.match(text['source/web/panel.js'], /const KEY = 'tally\.panel\.v1\.p\.';/);
  assert.match(text['source/web/panel.js'], /localStorage\.getItem\(KEY \+ pid\)/);
  assert.match(text['source/web/panel.js'], /PANELS = 'tally\.panels'/);
  assert.match(text['source/web/field.js'], /const KEY = 'tally\.field';/);
  assert.match(text['source/web/project.js'], /const KEY = 'tally\.projects';/);
  assert.match(text['source/web/figure-page/looks.js'], /const KEY = 'tally\.figures\.looks'/);
});
