// Job binomial-chisq, stage 2a (30 Nov 2026), in the built page: a simulated datasheet of 81 plants, 58 that survived to harvest, 22
// that did not and one with no answer, walked through the questions as a user answers them (field pack plants; nothing given; the aim
// "survival to harvest" in a set share, typed "3 to 1", yes first; each plant alone) to the exact binomial test; then the Result page
// (Run test), All the details and the report. The numbers are SciPy's (docs/jobs/binomial-chisq/fam-binomial-refs.json, set blank).
// The silkworm pack's route (tools/session-tester/test/silkworms-share.json) is refused by the chooser by design: its larvae always
// share rearing boxes, so they are not independent (observed.js route 'share'); BINOM_PACK=silkworms shows it. With
// BINOM_SHOTS=<folder> the Result page, All the details and the report are saved there at 1366 px.
// Run from tally/: node build.mjs && node --test tests/fam-binomial-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// The field question is shown here (TALLY_FIELD_QUESTION, qflow.js): since 8 Dec 2026 Tally no longer asks it on screen.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';
// changed 6 Dec 2026 (job figure-words): Daniel 5 Dec 2026, "don't start sentences with numbers"; Methods one coherent paragraph

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.BINOM_SHOTS || '', PACK = process.env.BINOM_PACK || 'plants';

/* the replayed answers (silkworms-share.json): an option id, or { opt, fill } with typed text; any other screen its first option */
const ANSWERS = {
  g_data: 'collected', o_measures: 'surv', o_differs: 'no', q_aim: 'm_surv',
  n_share: { opt: 'yes', fill: { 'input[data-typein=yes]': '3 to 1' } }, n_share_nod: 'right',
  o_together: 'alone', o_length_done: { num: 7 }, o_when: 'end', o_per_holder: { num: 1 }, o_about: { fill: { 'input[data-f=n]': '81' } },
};
const screen = p => p.evaluate(() => {
  const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), main = document.querySelector('#questions #main'), T = window.TrialPlayer;
  if (vis(document.querySelector('#questions #qf-pack'))) return { id: 'pack' };
  if (!main || !vis(main) || document.getElementById('questions').hidden) return { id: null };
  return { id: T.flow()[T.state().at], h: (main.querySelector('h1') || {}).textContent || '', opts: [...main.querySelectorAll('.ans')].map(e => e.dataset.opt).filter(Boolean), num: !!main.querySelector('#n-in') };
});
/* 58 yes, 22 no, then L81 with no answer */
const CSV = ['Plant,Survived', ...Array.from({ length: 81 }, (_, i) => `P${i + 1},${i < 58 ? 'yes' : i < 80 ? 'no' : ''}`)].join('\n');

test('survival against 3 to 1 (plants, each alone): the questions reach the exact binomial test, the Result page runs it, the details and the report are written', { timeout: 240000 }, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 900 } }), errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  try {
    await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(csv => {
      const P = window.TallyProjects, x = P.addProject('Survival against 3 to 1 (simulated data)', null);
      x.title = 'Plants that survived to harvest (simulated data)';
      
      x.sheet = { csv, meta: { cols: [{ holds: 'Animal code' }, { holds: 'Measurement' }], marks: {}, labels: { sheet: { layout: 'long', readings: 'one', together: false }, cols: [{ role: 'id' }, { role: 'measure', sort: 'yesno' }] } } };
      P.save(); window.TallyShell.openProject(x.id, 'data');
    }, CSV);
    await p.evaluate(() => window.TallyApp.show('questions'));
    const seen = [];
    for (let i = 0; i < 80; i++) {
      const s = await screen(p);
      if (!s.id) break;
      seen.push(s);
      if (s.id === 'pack') { /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, PACK, '#questions #qf-pack'); await p.click('#questions #qf-pack .btn.primary'); continue; }
      const a = ANSWERS[s.id];
      if (s.num && !(a && a.fill)) { await p.fill('#questions #main #n-in', String((a && a.num) || 81)); const pill = await p.$('#questions #main .pill'); if (pill) await pill.click(); }
      else if (typeof a === 'string' || (a && a.opt)) await p.click(`#questions #main .ans[data-opt="${typeof a === 'string' ? a : a.opt}"]`);
      else if (!a && s.opts.length) await p.click(`#questions #main .ans[data-opt="${s.opts[0]}"]`);
      if (a && a.fill) for (const [sel, v] of Object.entries(a.fill)) await p.fill('#questions #main ' + sel, v);
      await p.click('#questions #main [data-act=next]');
      await p.waitForTimeout(40);
    }
    const ids = seen.map(s => s.id);
    if (process.env.BINOM_DEBUG) console.log(JSON.stringify(seen));
    for (const q of ['q_aim', 'n_share', 'n_share_nod']) assert.ok(ids.includes(q), q + ' is asked: ' + ids.join(' '));
    const ch = await p.evaluate(() => { const a = window.TallyProjects.project().plan.answers; return a.flow && a.flow.choice; });
    if (process.env.BINOM_DEBUG) console.log('CHOICE', JSON.stringify(ch));
    assert.equal(ch.id, 'binomial'); assert.deepEqual(ch.expectedParts, [3, 1]); assert.equal(ch.unsupported, '');
    assert.equal(await p.evaluate(() => window.TallyPlan.analysis(window.TallyProjects.project().plan.answers).canRun), true, 'the plan can run it');

    /* the Result page: the chosen test's card, its conditions, Run test, SciPy's numbers */
    await p.evaluate(() => window.TallyApp.show('result'));
    const before = await p.evaluate(() => document.querySelector('#result').innerText);
    assert.match(before, /yes 3, no 1 \(75%\)/); assert.match(before, /1 without an answer/);
    await p.click('#result .acard');
    await p.click('#result .btn.primary');
    await p.waitForFunction(() => !!document.querySelector('#result .rcols'), null, { timeout: 60000 });
    const res = await p.evaluate(() => document.querySelector('#result').innerText);
    assert.match(res, /did not differ significantly from the expected 75% \(3 to 1\) \(58\/80 plants, 72\.5%, 95% CI 61\.4% to 81\.9%; P = 0\.69\)\./);
    assert.match(res, /each plant counted once, so each count is one independent plant/);
    assert.ok(!/made up/i.test(res), 'never "made up"');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'binomial-result-1366.png'), fullPage: true });
    const det = await p.$('#result .rdet summary, #result [data-act=details], #result details > summary');
    if (det) await det.click();
    const all = await p.evaluate(() => document.querySelector('#result').innerText);
    assert.match(all, /1 left out, not counted as zero/); assert.match(all, /minimum-likelihood method/); assert.match(all, /Wilson 95% CI of the share/);
    if (SHOTS) { const d = await p.$('#result .rdet, #result details'); if (d) await d.screenshot({ path: path.join(SHOTS, 'binomial-details-1366.png') }); }

    /* the report: written, with its Figure 1 and the blank answer counted */
    await p.evaluate(() => window.TallyShell.openProject(window.TallyProjects.project().id, 'report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.includes('Figure 1.'); }, null, { timeout: 60000 });
    const rep = await p.evaluate(() => document.querySelector('#report').innerText);
    assert.ok(!/is not written/.test(rep), 'the report is written');
    assert.match(rep, /Eighty-one plants \(P1 to P81\) were studied\./); assert.doesNotMatch(rep, /plants plants/);   /* the species is not said twice (found on the first screenshot) */
    assert.match(rep, /Eighty answers were analysed; 1 plant was left out because the answer was missing\./);
    assert.match(rep, /expected share of 75% \(3 to 1\)/); assert.doesNotMatch(rep, /set before the data/);   /* no plan sealed (fix round, 30 Nov 2026: was ", set before the data") */
    assert.equal(await p.evaluate(() => document.querySelectorAll('#report .svgbox svg, #report svg').length > 0), true, 'Figure 1 is drawn');
    if (SHOTS) {
      const h = await p.evaluate(() => Math.max(900, ...[...document.querySelectorAll('#report, #report *')].map(e => e.scrollHeight)));
      await p.setViewportSize({ width: 1366, height: Math.min(h + 40, 12000) }); await p.waitForTimeout(300);
      await p.screenshot({ path: path.join(SHOTS, 'binomial-report-1366.png') });
    }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
