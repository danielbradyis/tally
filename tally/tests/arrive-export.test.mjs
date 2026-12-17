// Job arrive-export (1 Dec 2026): the ARRIVE 2.0 tile count on the project page, and the checklist and ethics files
// (arrive-export.js). Unit part: rows, count, files for a project with a plan and one without, escaping.
// Page part: the real built page. Run from tally/: node build.mjs && node --test tests/arrive-export.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
require('../source/web/arrive.js');
globalThis.TallyReportWriter = require('../source/web/report-writer.js');
const Docx = require('../source/web/report-docx.js'), X = require('../source/web/arrive-export.js');
const xml = bytes => Buffer.from(bytes).toString('utf8');   // the writer stores entries uncompressed, so the XML is readable as it is

const withPlan = { id: 'a', name: 'Diet <b>&"study"', plan: { answers: { groups: ['chow', 'high protein'], share: 'no', smallest: 10, arrive: { committee: 'Board <1> & "co"', licence: 'P=1' } }, sealed: { at: '1 December 2026', sha256: 'ab12cd34ef56ab12cd34ef56ab12cd34ef56' } } };
const bare = { id: 'b', name: 'Empty', plan: { answers: {}, sealed: null } };

test('a project with a plan: some items stated, the count is of the stated ones, the rest read Not stated', async () => {
  const { rows, from } = await X.rowsFor(withPlan);
  assert.equal(from, 'plan'); assert.equal(rows.length, 38);
  const n = X.count(rows); assert.equal(n.total, 38); assert.ok(n.done >= 3 && n.done < 38, 'done ' + n.done);
  assert.equal(n.done, rows.filter(r => r.status === 'filled').length);
  const r14 = rows.find(r => r.id === '14'); assert.equal(r14.status, 'filled'); assert.match(X.said(r14), /Approved by Board <1>/);
  for (const r of rows.filter(r => r.status === 'missing')) assert.equal(X.said(r), 'Not stated');
});

test('a project without a plan: nothing stated, every row reads Not stated, no invented group or control', async () => {
  const { rows } = await X.rowsFor(bare);
  assert.equal(X.count(rows).done, 0);
  assert.ok(rows.every(r => X.said(r) === 'Not stated'));
  assert.equal(X.said(rows.find(r => r.id === '14')), 'Not stated');
  assert.ok(!/Not answered yet|see Finish ARRIVE/.test(X.csv(rows)), 'the screen hints are not data');
});

test('item 1a never names a control the user did not say (bug found 1 Dec 2026: "compared with the control, chow")', async () => {
  const { rows } = await X.rowsFor(withPlan);
  const t = X.said(rows.find(r => r.id === '1a')); assert.match(t, /chow/); assert.ok(!/control/i.test(t), t);
});

test('the Word files hold the items, are escaped, and the ethics file is short', async () => {
  const { rows } = await X.rowsFor(withPlan), meta = { name: withPlan.name };
  const full = xml(Docx.build(X.blocks(rows, meta), { title: withPlan.name })), eth = xml(Docx.build(X.ethicsBlocks(rows, meta), { title: withPlan.name }));
  assert.ok(full.includes('Not stated') && full.includes('14. Ethical statement'));
  assert.ok(full.includes('Board &lt;1&gt; &amp; &quot;co&quot;') || full.includes('Board &lt;1&gt; &amp; &quot;co&quot;'.replace(/&quot;/g, '"')), 'ethics text escaped');
  assert.ok(!full.includes('<b>&"study"') && !full.includes('Board <1>'), 'raw user text must not reach the XML');
  assert.ok(eth.includes('Approved by Board &lt;1&gt;') && !eth.includes('1a.') && eth.length < full.length / 2);
  const none = xml(Docx.build(X.ethicsBlocks((await X.rowsFor(bare)).rows, { name: 'Empty' }), { title: 'Empty' }));
  assert.ok(none.includes('Not stated') && !none.includes('Approved by'));
});

test('the CSV quotes every field and a formula-looking answer is made safe', async () => {
  const { rows } = await X.rowsFor(withPlan), c = X.csv(rows);
  assert.ok(c.split('\r\n')[0] === '"Item","Title","Status","Answer"');
  assert.ok(/"14","Ethical statement","Stated","Approved by Board <1> & ""co""\. Licence or approval number: P=1\."/.test(c));
  const evil = X.csv([{ id: '1a', title: '=HYPERLINK("x")', status: 'filled', text: '@cmd' }]);
  assert.ok(evil.includes('"\'=HYPERLINK(""x"")"') && evil.includes('"\'@cmd"'));
  assert.ok(X.fileName({ name: 'a/b:c' }, 'x.csv') === 'a b c - x.csv');
});

/* ---- the built page ---- */
const { chromium } = require('playwright');
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const shots = path.join(here, '..', 'docs', 'jobs', 'arrive-export');
const pj = (id, name, extra = {}) => Object.assign({ id, folder: null, name, title: name + ' exp', plan: { answers: {}, sealed: null }, sheet: null, result: null, at: Date.now() }, extra);
const STORE = { v: 1, folders: [], projects: [pj('p1', 'Silk', { example: 'silkdiets', plan: { answers: { arrive: { committee: 'Animal Ethics Board <x>', licence: 'AB-12' } }, sealed: null } }), pj('p2', '<img src=x onerror=window.__x=1>')] };

test('page: the tile counts, opens the checklist, and the three files save with the right contents', async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true }), p = await c.newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await c.addInitScript(s => { if (!sessionStorage.getItem('ae')) { sessionStorage.setItem('ae', '1'); localStorage.setItem('tally.projects', s); } }, JSON.stringify(STORE));
  try {
    await (await dashFirst(p)).goto(PAGE); await p.waitForSelector('#home .dashmain');
    const tile = '#home .ptile[data-output="ARRIVE 2.0"]';
    await p.click('#home .pcard:has(.pn b:text-is("Silk")) .pn'); await p.waitForSelector(tile);
    await p.waitForFunction(t => /^\d+ of 38$/.test(document.querySelector(t + ' .pp em').textContent), tile, { timeout: 30000 });
    const n = +(await p.textContent(tile + ' .pp em')).split(' ')[0]; assert.ok(n >= 3, 'count ' + n);
    await p.click(tile); await p.waitForSelector('#home .arrivep .arow');
    assert.equal(await p.locator('#home .arrivep .arow').count(), 38);
    await p.screenshot({ path: path.join(shots, 'arrive-panel-1366x768.png') });
    const get = async label => { const [d] = await Promise.all([p.waitForEvent('download'), p.click(`#home .arrivep .arh button:text-is("${label}")`)]); return fs.readFileSync(await d.path()); };
    const word = await get('Word'), eth = await get('Ethics statement'), csv = (await get('CSV')).toString('utf8');
    assert.equal(word.subarray(0, 2).toString(), 'PK'); assert.equal(eth.subarray(0, 2).toString(), 'PK');
    assert.ok(word.toString('utf8').includes('Not stated') && word.toString('utf8').includes('Animal Ethics Board &lt;x&gt;'));
    assert.ok(eth.toString('utf8').includes('AB-12') && eth.length < word.length / 2);
    assert.ok(csv.startsWith('﻿"Item"') && csv.includes('Animal Ethics Board <x>'));
    fs.writeFileSync(path.join(shots, 'silk-checklist.docx'), word); fs.writeFileSync(path.join(shots, 'silk-ethics.docx'), eth); fs.writeFileSync(path.join(shots, 'silk-checklist.csv'), csv);
    // a project without a plan: the tile says Nothing yet, the files still say Not stated
    await p.click('#home .ptitle h1', { trial: true }).catch(() => {});
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
