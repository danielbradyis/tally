// Job mixed-route, step 2 (29 Nov 2026): the simulated silkworm sex by day example walked through the questions, as a
// user answers them, to the mixed between-within ANOVA, then the Result page (Run test) and the report. The answers:
// data collected, larval weight, nothing given, the groups typed as "Female, Male", one larva to a rearing box, 16
// larvae, every day, "The whole course over time". The numbers are R's (afex 1.5.1, emmeans 2.0.5; the job's
// verify-example.R, docs/jobs/engine-review-2026-11-29/verify-out-mixed-route/). With MIXED_SHOTS=<folder> the Result
// page and the report are saved there at 1366 px. Run from tally/: node build.mjs && node --test tests/mixed-route-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// The field question is shown here (TALLY_FIELD_QUESTION, qflow.js): since 8 Dec 2026 Tally no longer asks it on screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.MIXED_SHOTS || '';

/* each screen's answer: an option id, { opt, fill } with typed text, or { fill } alone; any other screen its first option */
const ANSWERS = {
  g_data: 'collected', o_measures: 'lw', o_differs: 'no', q_aim: 'groups',
  n_groups: { opt: 'other', fill: { 'input[data-typein=other]': 'Female, Male' } },
  o_length_done: { num: 7 }, o_when: 'daily', q_course: 'course', o_per_holder: { num: 1 },
  o_about: { fill: { 'input[data-f=n]': '16' } },
};
const screen = p => p.evaluate(() => {
  const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), main = document.querySelector('#questions #main'), T = window.TrialPlayer;
  if (vis(document.querySelector('#questions #qf-pack'))) return { id: 'pack' };
  if (!main || !vis(main) || document.getElementById('questions').hidden) return { id: null };
  return { id: T.flow()[T.state().at], h: (main.querySelector('h1') || {}).textContent || '', opts: [...main.querySelectorAll('.ans')].map(e => e.dataset.opt).filter(Boolean),
    labels: Object.fromEntries([...main.querySelectorAll('.ans')].map(e => [e.dataset.opt, (e.querySelector('.lab, b') || e).textContent.trim()])), num: !!main.querySelector('#n-in') };
});

test('sex x day: the questions reach the mixed between-within ANOVA, the Result page runs it and the report is written', { timeout: 240000 }, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 900 } }), errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  try {
    await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await p.goto(PAGE);
    await p.evaluate(() => window.TallyApp.addSexDays());
    await p.waitForFunction(() => window.TallyProjects.project() && window.TallyProjects.project().example === 'silkdays');
    await p.evaluate(() => window.TallyApp.show('questions'));
    const seen = [];
    for (let i = 0; i < 80; i++) {
      const s = await screen(p);
      if (!s.id) break;
      seen.push(s);
      if (s.id === 'pack') { /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, 'silkworms', '#questions #qf-pack'); await p.click('#questions #qf-pack .btn.primary'); continue; }
      const a = ANSWERS[s.id];
      if (s.num && !(a && a.fill)) { await p.fill('#questions #main #n-in', String((a && a.num) || 5)); const pill = await p.$('#questions #main .pill'); if (pill) await pill.click(); }
      else if (typeof a === 'string' || (a && a.opt)) await p.click(`#questions #main .ans[data-opt="${typeof a === 'string' ? a : a.opt}"]`);
      else if (!a && s.opts.length) await p.click(`#questions #main .ans[data-opt="${s.opts[0]}"]`);
      if (a && a.fill) for (const [sel, v] of Object.entries(a.fill)) await p.fill('#questions #main ' + sel, v);
      await p.click('#questions #main [data-act=next]');
      await p.waitForTimeout(40);
    }
    const ids = seen.map(s => s.id);
    for (const q of ['o_differs', 'q_aim', 'n_groups', 'o_when', 'q_course']) assert.ok(ids.includes(q), q + ' is asked: ' + ids.join(' '));
    const course = seen.find(s => s.id === 'q_course');
    assert.deepEqual(course.opts, ['last', 'speed', 'course', 'ns']);
    const ch = await p.evaluate(() => { const a = window.TallyProjects.project().plan.answers; return { choice: a.flow && a.flow.choice, groups: a.groups }; });
    assert.equal(ch.choice.id, 'mixedanova'); assert.equal(ch.choice.k, 2); assert.equal(ch.choice.factors, 'one'); assert.equal(ch.choice.unsupported, '');
    assert.deepEqual(ch.groups, ['Female', 'Male']);

    /* the Result page: the planned test, Run test, R's numbers */
    await p.evaluate(() => window.TallyApp.show('result'));
    await p.click('#result .trow');
    await p.click('#result .btn.primary');
    await p.waitForFunction(() => !!document.querySelector('#result .rcols'), null, { timeout: 60000 });
    const res = await p.evaluate(() => document.querySelector('#result').innerText);
    assert.match(res, /mixed between-within ANOVA/i);
    assert.match(res, /F\(2\.37, 33\.24\) = 13\.7/);   /* the sex x day interaction, Huynh-Feldt, as afex */
    assert.match(res, /F\(1, 14\) = 8\.8, P = 0\.010/);   /* sex */
    assert.match(res, /4578\.3 \(325\.1\)/);   /* day 7, females: mean (SD) */
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'mixed-result-1366.png'), fullPage: true });

    /* the report: written, with its Figure 1 and the readings counted as readings of 16 larvae */
    await p.evaluate(() => window.TallyShell.openProject(window.TallyProjects.project().id, 'report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.includes('Figure 1.'); }, null, { timeout: 60000 });
    const rep = await p.evaluate(() => document.querySelector('#report').innerText);
    assert.match(rep, /16 silkworm larvae/);
    assert.match(rep, /All 112 readings of the 16 larvae were used/);
    assert.ok(!/is not written/.test(rep), 'the report is written');
    assert.equal(await p.evaluate(() => document.querySelectorAll('#report .svgbox svg').length > 0), true, 'Figure 1 is drawn');
    if (SHOTS) {
      const h = await p.evaluate(() => Math.max(900, ...[...document.querySelectorAll('#report, #report *')].map(e => e.scrollHeight)));
      await p.setViewportSize({ width: 1366, height: Math.min(h + 40, 12000) }); await p.waitForTimeout(300);
      await p.screenshot({ path: path.join(SHOTS, 'mixed-report-1366.png') });
    }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
