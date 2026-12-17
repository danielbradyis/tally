// Job binomial-chisq, stage 2b (30 Nov 2026), in the built page: a simulated datasheet of 163 pea plants, each with the kind of its
// seed (94 round yellow, 29 round green, 27 wrinkled yellow, 10 wrinkled green) and 3 with no answer, walked through the questions as a
// user answers them (field pack plants; the measure typed in, "Seed type", a category; nothing given; the aim in a set share, typed
// "9:3:3:1"; each plant alone) to the chi-square goodness-of-fit test; then the "You chose" page pairs each kind with its part (the
// typed share fills the rows in the order shown; the rows are edited to the right pairing), Run test, All the details and the report.
// The numbers are SciPy's (docs/jobs/binomial-chisq/fam-chisqgof-refs.json, set blank). The silkworm pack is refused for this route by
// design (its larvae share rearing boxes). With CHISQ_SHOTS=<folder> the pages are saved there at 1366 px.
// Run from tally/: node build.mjs && node --test tests/fam-chisqgof-page.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
// The field question is shown here (TALLY_FIELD_QUESTION, qflow.js): since 8 Dec 2026 Tally no longer asks it on screen.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
const { chromium } = createRequire(import.meta.url)('playwright');
const SHOTS = process.env.CHISQ_SHOTS || '';

/* the answers: an option id, or { opt, fill } with typed text; any other screen its first option */
const ANSWERS = {
  g_data: 'collected', o_measures: { fill: { 'input[data-typed="1"]': 'Seed type' } }, o_kind: 'category', o_differs: 'no',
  n_share: { opt: 'yes', fill: { 'input[data-typein=yes]': '9:3:3:1' } },
  o_together: 'alone', o_length_done: { num: 7 }, o_when: 'end', o_per_holder: { num: 1 }, o_about: { fill: { 'input[data-f=n]': '163' } },
};
const screen = p => p.evaluate(() => {
  const vis = e => !!(e && (e.offsetWidth || e.offsetHeight)), main = document.querySelector('#questions #main'), T = window.TrialPlayer;
  if (vis(document.querySelector('#questions #qf-pack'))) return { id: 'pack' };
  if (!main || !vis(main) || document.getElementById('questions').hidden) return { id: null };
  return { id: T.flow()[T.state().at], h: (main.querySelector('h1') || {}).textContent || '', opts: [...main.querySelectorAll('.ans')].map(e => e.dataset.opt).filter(Boolean), num: !!main.querySelector('#n-in') };
});
/* the kinds in an order that is not the share's: the typed 9:3:3:1 fills them as shown, and the rows are then put right */
const KINDS = [['wrinkled green', 10], ['round yellow', 94], ['round green', 29], ['wrinkled yellow', 27]];
const CSV = ['Plant,Seed type', ...KINDS.flatMap(([k, n]) => Array(n).fill(k)).concat(['', '', '']).map((v, i) => `P${i + 1},${v}`)].join('\n');

test('seed type against 9:3:3:1 (plants, each alone): the questions reach the chi-square goodness-of-fit test, the kinds are paired, the Result page runs it, the details and the report are written', { timeout: 300000 }, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 900 } }), errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  try {
    await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(csv => {
      const P = window.TallyProjects, x = P.addProject('Seed type against 9:3:3:1 (simulated data)', null);
      x.title = 'Seed type of pea plants (simulated data)';
      x.sheet = { csv, meta: { cols: [{ holds: 'Animal code' }, { holds: 'Measurement' }], marks: {}, labels: { sheet: { layout: 'long', readings: 'one', together: false }, cols: [{ role: 'id' }, { role: 'measure', sort: 'category' }] } } };
      P.save(); window.TallyShell.openProject(x.id, 'data');
    }, CSV);
    await p.evaluate(() => window.TallyApp.show('questions'));
    const seen = [];
    for (let i = 0; i < 80; i++) {
      const s = await screen(p);
      if (!s.id) break;
      seen.push(s);
      if (s.id === 'pack') { /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, 'plants', '#questions #qf-pack'); await p.click('#questions #qf-pack .btn.primary'); continue; }
      let a = ANSWERS[s.id];
      if (s.id === 'q_aim') a = s.opts.find(o => /^m_/.test(o)) || s.opts[0];   /* the aim about the measure typed in */
      if (s.num && !(a && a.fill)) { await p.fill('#questions #main #n-in', String((a && a.num) || 163)); const pill = await p.$('#questions #main .pill'); if (pill) await pill.click(); }
      else if (typeof a === 'string' || (a && a.opt)) await p.click(`#questions #main .ans[data-opt="${typeof a === 'string' ? a : a.opt}"]`);
      else if (!a && s.opts.length) await p.click(`#questions #main .ans[data-opt="${s.opts[0]}"]`);
      if (a && a.fill) for (const [sel, v] of Object.entries(a.fill)) await p.fill('#questions #main ' + sel, v);
      await p.click('#questions #main [data-act=next]');
      await p.waitForTimeout(40);
    }
    const ids = seen.map(s => s.id);
    if (process.env.CHISQ_DEBUG) console.log(JSON.stringify(seen));
    for (const q of ['o_kind', 'q_aim', 'n_share']) assert.ok(ids.includes(q), q + ' is asked: ' + ids.join(' '));
    const ch = await p.evaluate(() => { const a = window.TallyProjects.project().plan.answers; return a.flow && a.flow.choice; });
    if (process.env.CHISQ_DEBUG) console.log('CHOICE', JSON.stringify(ch));
    assert.equal(ch.id, 'chisqgof'); assert.deepEqual(ch.expectedParts, [9, 3, 3, 1]); assert.equal(ch.unsupported, '');
    assert.equal(await p.evaluate(() => window.TallyPlan.analysis(window.TallyProjects.project().plan.answers).canRun), true, 'the plan can run it');

    /* the plan sealed before the data (fix round, 30 Nov 2026): its parts 9:3:3:1 are fixed; which kind gets which part is matched after */
    await p.evaluate(() => { const x = window.TallyProjects.project(); x.plan.sealed = { record: { kind: 'tally-plan', answers: JSON.parse(JSON.stringify(x.plan.answers)), dataEntered: 0, sealedAt: '2026-11-29T10:00:00.000Z' }, sha256: 'cd'.repeat(32), at: '2026-11-29T10:00:00.000Z' }; window.TallyProjects.save(); });
    /* the "You chose" page: the kinds as found, filled in the order shown; then put right */
    await p.evaluate(() => window.TallyApp.show('result'));
    const before = await p.evaluate(() => document.querySelector('#result').innerText);
    assert.match(before, /9 : 3 : 3 : 1/); assert.match(before, /3 without an answer/);
    await p.click('#result .acard');
    const parts = () => p.$$eval('#result .pairing tbody tr', rs => rs.map(r => [r.cells[0].textContent, r.cells[1].textContent, r.querySelector('input').value]));
    assert.deepEqual(await parts(), [['wrinkled green', '10', '9'], ['round yellow', '94', '3'], ['round green', '29', '3'], ['wrinkled yellow', '27', '1']]);
    assert.match(await p.$eval('#result .pairing', e => e.innerText), /Filled in the order the kinds first appear in your datasheet: check that each kind has its own part\./);
    assert.equal(await p.$$eval('#result .pairing tbody input', es => es.every(e => e.readOnly)), true, 'the sealed parts are locked');
    await p.fill('#result .pairing label input', '1 : 1 : 1 : 1'); await p.press('#result .pairing label input', 'Enter'); await p.waitForTimeout(100);
    assert.match(await p.$eval('#result .pairing', e => e.innerText), /Your sealed plan has the parts 9 : 3 : 3 : 1: type them in the order of the kinds\./);
    await p.fill('#result .pairing label input', '1 : 9 : 3 : 3'); await p.press('#result .pairing label input', 'Enter'); await p.waitForTimeout(100);
    assert.deepEqual((await parts()).map(r => r[2]), ['1', '9', '3', '3']);
    assert.equal(await p.$$eval('#result .pairnote', es => es.length), 0, 'the line goes once the pairing is set by hand');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'chisqgof-pairing-1366.png'), fullPage: true });
    await p.click('#result .btn.primary');
    if (process.env.CHISQ_DEBUG) console.log('AFTER RUN', await p.evaluate(() => document.querySelector('#result').innerText.slice(0, 1500)), JSON.stringify(errors));
    await p.waitForFunction(() => !!document.querySelector('#result .rcols'), null, { timeout: 60000 });
    const res = await p.evaluate(() => document.querySelector('#result').innerText);
    /* the run record keeps the parts and the matching used */
    const rec = await p.evaluate(() => { const rs = window.TallyProjects.project().runs; return rs[rs.length - 1]; });
    assert.deepEqual(rec.parts, [1, 9, 3, 3]); assert.deepEqual(rec.expectedMatch, [{ name: 'wrinkled green', part: 1 }, { name: 'round yellow', part: 9 }, { name: 'round green', part: 3 }, { name: 'wrinkled yellow', part: 3 }]);
    assert.match(res, /The counts of seed type did not differ significantly from the expected 1 : 9 : 3 : 3 \(Cohen's w = 0\.06, 95% CI 0\.00 to 0\.13; P = 0\.92\)\./);   // plain words (6 Dec 2026)
    assert.match(res, /each plant counted once, so each count is one independent plant/);
    assert.match(res, /wrinkled green/); assert.doesNotMatch(res, /category_|made up/i);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'chisqgof-result-1366.png'), fullPage: true });
    const det = await p.$('#result .rdet summary, #result [data-act=details], #result details > summary');
    if (det) await det.click();
    const all = await p.evaluate(() => document.querySelector('#result').innerText);
    assert.match(all, /3 left out, not counted as a kind/); assert.match(all, /P value \(exact multinomial test\)/);
    if (SHOTS) { const d = await p.$('#result .rdet, #result details'); if (d) await d.screenshot({ path: path.join(SHOTS, 'chisqgof-details-1366.png') }); }

    /* the report: written, with its Figure 1 and the blank answers counted */
    await p.evaluate(() => window.TallyShell.openProject(window.TallyProjects.project().id, 'report'));
    await p.waitForFunction(() => { const r = document.querySelector('#report'); return r && r.innerText.includes('Figure 1.'); }, null, { timeout: 60000 });
    const rep = await p.evaluate(() => document.querySelector('#report').innerText);
    assert.ok(!/is not written/.test(rep), 'the report is written');
    assert.match(rep, /160 answers were analysed; 3 plants were left out because the answer was missing\./);
    assert.match(rep, /The counts of seed type did not differ significantly from the expected 1 : 9 : 3 : 3/);
    assert.match(rep, /expected shares of 1 : 9 : 3 : 3, set before the data\. The kinds were matched with the parts after the data were seen\./);
    assert.doesNotMatch(rep, /category_|plants plants/);
    assert.equal(await p.evaluate(() => document.querySelectorAll('#report svg').length > 0), true, 'Figure 1 is drawn');
    if (SHOTS) {
      const h = await p.evaluate(() => Math.max(900, ...[...document.querySelectorAll('#report, #report *')].map(e => e.scrollHeight)));
      await p.setViewportSize({ width: 1366, height: Math.min(h + 40, 12000) }); await p.waitForTimeout(300);
      await p.screenshot({ path: path.join(SHOTS, 'chisqgof-report-1366.png') });
    }
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
