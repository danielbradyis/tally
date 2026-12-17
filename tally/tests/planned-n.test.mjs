// Planned n against the units counted (job planned-n, 2 Dec 2026, user-want gap 1). Unit tests of source/web/planned-n.js
// (match, fewer, more, nested: cages, not larvae), and one page test on the real Tally page.
// Run from tally/: node build.mjs && node --test tests/planned-n.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { seedSilk } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const ctx = vm.createContext({}); ctx.window = ctx;
vm.runInContext(fs.readFileSync(path.join(here, '..', 'source/web/planned-n.js'), 'utf8'), ctx);
const PN = ctx.TallyPlannedN;
const tr = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m));
const subj = () => ({ one: 'larva', many: 'larvae' });
const vals = n => Array.from({ length: n }, (_, i) => i + 1);
const plan = n => ({ plan: { answers: {}, sealed: { record: { answers: { n } } } } });
const words = (n, groups, holder) => PN.line(plan(n), null, { groups, holder: holder || '' }, tr, subj);

test('the same number in every group: said as planned', () => {
  assert.equal(PN.check('6', [{ name: 'A', values: vals(6) }, { name: 'B', values: vals(6) }]).kind, 'same');
  assert.equal(words('6', [{ name: 'A', values: vals(6) }, { name: 'B', values: vals(6) }]), 'As planned: 6 larvae per group.');
});
test('fewer than planned in a group: both numbers stated, plainly', () => {
  const c = PN.check('6', [{ name: 'A', values: vals(6) }, { name: 'B', values: vals(5) }]);
  assert.deepEqual([c.kind, c.ok], ['fewer', false]);
  assert.equal(words('6', [{ name: 'A', values: vals(6) }, { name: 'B', values: vals(5) }]), 'Planned 6 larvae per group; counted in the analysis: A 6, B 5.');
});
test('more than planned', () => {
  assert.equal(PN.check('6', [{ name: 'A', values: vals(7) }, { name: 'B', values: vals(6) }]).kind, 'more');
});
test('nested: 3 groups of 4 cages (12 larvae each) with 4 planned cages match; the word is cages, never the larvae', () => {
  const cages = ['A', 'B', 'C'].map(name => ({ name, values: vals(4) }));   // the result holds one mean per cage
  assert.equal(PN.check(4, cages).kind, 'same');
  assert.equal(words(4, cages, 'Cage'), 'As planned: 4 cages per group.');
  assert.equal(PN.check(12, cages).kind, 'fewer', 'a plan of 12 larvae is not met by 4 cages');
  assert.match(words(12, cages, 'Cage'), /^Planned 12 cages per group; counted in the analysis: A 4, B 4, C 4\.$/);
});
test('nothing to compare: no sealed plan, no planned n, no groups', () => {
  assert.equal(words(undefined, [{ name: 'A', values: vals(3) }]), '');
  assert.equal(words('abc', [{ name: 'A', values: vals(3) }]), '');
  assert.equal(PN.line({ plan: { answers: { n: '6' }, sealed: null } }, null, { groups: [{ name: 'A', values: vals(6) }] }, tr, subj), '', 'an unsealed plan is not the sealed plan');
  assert.equal(words('6', []), '');
});

const { chromium } = createRequire(import.meta.url)('playwright');
test('page: the Result page of the silkworm example says as planned, then the numbers when fewer; no red', async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await seedSilk(p); await (await dashFirst(p)).goto(pathToFileURL(path.join(here, '..', 'Tally.html')).href);
    await p.evaluate(() => window.TallyShell.openProject('p-silk', 'data'));
    const seal = n => p.evaluate(n => { window.TallyProjects.project().plan.sealed = { record: { answers: { n } }, sha256: 'x', at: 'now' }; }, n);
    await seal('6');
    await p.evaluate(() => window.TallyApp.show('result'));
    await p.click('#result .trow');
    await p.click('#result .btn.primary');
    await p.waitForSelector('#result .rcols', { timeout: 30000 });
    const same = await p.textContent('#result [data-planned-n]');
    assert.match(same, /^As planned: 6 \S+ per group\.$/);
    await p.screenshot({ path: path.join(here, '..', 'docs/jobs/planned-n/result-1366x768.png') });
    await seal('8');
    await p.evaluate(() => window.TallyApp.show('data')); await p.evaluate(() => window.TallyApp.show('result'));
    const fewer = await p.textContent('#result [data-planned-n]');
    assert.match(fewer, /^Planned 8 \S+ per group; counted in the analysis: .*6/);
    const colour = await p.$eval('#result [data-planned-n]', e => getComputedStyle(e).color);
    assert.doesNotMatch(colour, /^rgb\((2[0-9]{2}), ?([0-9]|[0-9]{2}), ?([0-9]|[0-9]{2})\)$/, 'not red');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
