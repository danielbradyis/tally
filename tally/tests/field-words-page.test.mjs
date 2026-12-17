// Job field-words, fault 10 of docs/jobs/trial-walk/FAULTS.md (fix round 3 Dec 2026), in the real page (Tally.html) in
// Chromium: 24 plants in all were answered, and the number per group was then taken on the sample size page with
// "Use 6 plants per group". The Plan page must say one number: never "12 plants with Fertiliser and 12 without" under
// Your groups beside "6 plants per group" under Sample size. The study is the trial walk's own (fixture
// tests/fixtures/field-words-plants-plan.json: its question run and plan answers just before the sample size).
// Run from tally/: node build.mjs && node --test tests/field-words-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test as nodeTest } from 'node:test';
const test = (name, fn) => nodeTest(name, { timeout: 120000 }, fn);   // each test ends in 2 minutes at most, so a missing element can never hang a run
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const FIX = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'field-words-plants-plan.json'), 'utf8'));

async function planned(patch) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await (await dashFirst(p)).goto(PAGE);
  await p.evaluate(({ run, answers }) => {
    const pr = window.TallyProjects.addProject('New experiment', null);
    localStorage.setItem('tally.questions.v1.p.' + pr.id, JSON.stringify(run));
    pr.plan.answers = answers; window.TallyProjects.save();
    window.TallyShell.openProject(pr.id, 'plan');
  }, patch ? patch(JSON.parse(JSON.stringify(FIX))) : FIX);
  await p.locator('#plan .sec[data-row="size"] .pen').waitFor();
  return { b, p, errors };
}
const text = (p, sel) => p.evaluate(s => document.querySelector(s).innerText.replace(/\s+/g, ' ').trim(), sel);
/* the walk's own steps on the sample size page: the spread 1.5 cm, then "Use {n} plants per group" at the number it starts on (6) */
async function useSix(p) {
  await p.click('#plan .sec[data-row="size"] .pen');
  await p.locator('#plan .fin[data-key="sd"]').fill('1.5');
  await p.click('#plan .nextrow .btn');
  await p.locator('#plan .szsvg svg').waitFor({ timeout: 30000 });
  assert.match(await text(p, '#plan .szp .btn'), /^Use 6 plants per group$/);
  await p.click('#plan .szp .btn');
  await p.locator('#plan .sec[data-row="groups"]').waitFor();
}

test('fault 10: after "Use 6 plants per group", Your groups and Sample size say the same number (6 a side, 12 in all)', async () => {
  const { b, p, errors } = await planned();
  try {
    assert.match(await text(p, '#plan .sec[data-row="groups"]'), /You will have 12 plants with Fertiliser and 12 without/, 'before: the 24 answered');
    await useSix(p);
    const groups = await text(p, '#plan .sec[data-row="groups"]'), size = await text(p, '#plan .sec[data-row="size"]'), all = await text(p, '#plan');
    assert.match(size, /6 plants per group/);
    assert.match(groups, /You will have 6 plants with Fertiliser and 6 without/);
    assert.doesNotMatch(all, /\b24 plants\b/);
    if (process.env.FW_SHOTS) await p.locator('#plan .sec[data-row="groups"]').scrollIntoViewIfNeeded(), await p.screenshot({ path: path.join(process.env.FW_SHOTS, 'after-10-plan.png') });   /* the job's picture, only when asked */
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('tally.questions.v1.p.' + window.TallyProjects.currentId())).answers.o_about.n), '12', 'the answer "How many in all" is now 12');
    assert.equal(await p.evaluate(() => window.TallyProjects.project().plan.answers.n), '6');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('fault 10 (guard): a design that is not the plain one keeps its answers; only the sample size changes', async () => {
  /* the plants split by a typed number ("12 get Fertiliser"): the answers are left as given */
  const { b, p, errors } = await planned(f => { f.run.answers.o_split = { id: 'other', text: '12' }; return f; });
  try {
    await useSix(p);
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('tally.questions.v1.p.' + window.TallyProjects.currentId())).answers.o_about.n), '24');
    assert.match(await text(p, '#plan .sec[data-row="size"]'), /6 plants per group/);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
