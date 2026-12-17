// The new-look screens in the built page (Tally.html), in Chromium: the silkworm diets study from Home to the result.
// The result's numbers must equal tally/docs/mockups/shared-example-silkworm-2026-11-22/EXAMPLE.md (computed there by
// Tally's own engine): means and 95% CIs of silk productivity, Holm-adjusted P of each pair. The plan values typed here
// (SD 1.5, smallest difference 2) are test entries only; the study's own plan values are "not known".
// Run from tally/: npm run test:screens   (builds first)
// MIT License, Copyright (c) 2026 Daniel Brady.
// The field question is shown here (TALLY_FIELD_QUESTION, qflow.js): since 8 Dec 2026 Tally no longer asks it on screen.
import { dashFirst } from './start-dashboard.mjs';
import fs from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pickField } from './field-pick.mjs';
import { play } from './question-flow-walk.mjs';
import { seedSilkLive } from './silk-seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PAGE = pathToFileURL(path.join(here, '..', 'Tally.html')).href;
/* The silkworm study of EXAMPLE.md through the locked question flow: three diets (Leaf, the usual; Blend; Pellet, the
   "something else instead"), each larva reared alone with its own portion (the larva is the unit), 18 larvae, silk
   productivity read once at the end, nothing to allow for. With these answers the flow's own chooser picks Welch's
   ANOVA with every pair (Holm). The stage, the length, the age and the smallest difference are test entries only
   (EXAMPLE.md: "not known"). A screen not named here is answered like a plain user (question-flow-walk.mjs). */
const SILK = {
  o_line: { tap: '#main [data-opt=l2]' },                                                          // one stage only
  o_measures: { fill: { '[data-typed]': 'Silk productivity' } },                                   // the sheet's measurement column
  o_form: { tap: '#main [data-opt=diet]' }, o_given: { fill: { '#t-in': 'Blend' } },
  o_usual: { tap: '#main [data-opt=u1]', fill2: { '[data-typein]': 'Leaf' } },
  o_amounts: { tap: '#main [data-opt=others]', fill2: { '[data-typein=others]': 'Pellet' } },     // the third diet
  o_when: { tap: '#main [data-opt=end]' }, q_allow: { tap: '#main [data-opt=none]' },
  o_per_holder: { fill: { '#n-in': 1 } }, s_holders: { fill: { '#n-in': 18 } },
  o_reach: { tap: '#main [data-opt=each]' },                                                       // each larva is its own unit
  o_about: { fill: { '[data-f=n]': 18 } },
  r_smallest: { fill: { '#n-in': 2 } },
  q_zero_what: { tap: '#main [data-opt=share]' },                                                  // L9: the walk's answer before Recommend was added (L4, 38aeab446)
};
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* no browser here */ }

/* pictures for the job folder: SHOTS=<folder> npm run test:screens (1366 x 768, twice the pixels) */
const SHOTS = process.env.SHOTS || '';
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, name + '.png') });
const open = async b => { const c = await b.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: SHOTS ? 2 : 1 }); return c.newPage(); };

test('silkworm diets: home, plan, seal, analyse, result equal EXAMPLE.md', { skip: !chromium && 'playwright not installed', timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await open(b);
    const errors = [], csp = [];
    p.on('pageerror', e => errors.push(String(e)));
    p.on('console', m => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
    await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE); await seedSilkLive(p);
    const click = sel => p.locator(sel).first().click({ timeout: 10000 });
    await click('[data-project="p-silk"]'); /* Changed 1 Dec 2026 on Daniel's words (raw/2026-12-01-daniel-q224-project-page-first-yes-five-gaps-continue-session_01UZiJV8qbce7cwmNh6cBfjY.txt): a project clicked in the left panel opens its project page first, then the experiment */ await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")');
    assert.equal(await p.locator('#rail h2').evaluate(h => [...h.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim()), 'Silkworm diets');   /* the title text without the E1 marker beside it (project.js puts the marker in its own element inside the h2) */
    assert.equal(await p.locator('#rail h2').textContent(), 'Silkworm diets E1', 'the marker is beside the title');
    /* the plan's questions are the locked question flow (qflow.js): the field, then one question per screen */
    assert.equal(await p.locator('#qf-pack h1').textContent(), 'What do you work with?');
    assert.equal(await p.locator('#qf-pack .ans.on').count(), 0, 'no field is chosen in advance');
    /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary');
    assert.equal(await p.locator('#main h1').textContent(), "Let's start light.");
    const walk = await play(p, SILK);
    assert.equal(walk.screens[1].id, 'g_data');
    assert.equal(walk.screens[walk.screens.length - 1].id, 'end');
    /* after the last question: the plan P2 rows, from the flow's own sentences; a pencil opens its question */
    await p.locator('#plan .sec[data-row="question"] .ln').waitFor();
    assert.match(await p.locator('#plan .sec[data-row="question"] .ln').textContent(), /Does Blend change silk productivity in larvae/);
    /* the plan says what EXAMPLE.md says: 18 larvae, the larva is the unit, three diets by the names the user typed */
    const work = await p.locator('#plan .sec[data-row="work"] .ln').textContent();
    assert.match(work, /18 5th instar larvae/); assert.match(work, /Each larva gets its own portion/); assert.match(work, /silk productivity once, at the end/);
    /* three groups read as three (Daniel, 22 November 2026): every diet named, no "half", no "with and without" */
    assert.match(work, /The larvae will be in 3 groups: Leaf, Blend and Pellet\./); assert.doesNotMatch(work, /Half the|The others will get/);
    const grp = await p.locator('#plan .sec[data-row="groups"] .ln').textContent();
    assert.match(grp, /You will have 6 larvae in each group\./); assert.match(grp, /You plan to pick at random which larvae go in each group\./); assert.doesNotMatch(grp, /without/);
    const planned = await p.evaluate(() => { const a = TallyProjects.project('p-silk').plan.answers; return { groups: a.groups, choice: a.flow.choice.id, follow: a.flow.choice.follow, picked: TrialChoice.choose(TrialPlayer.outsideFacts()).id }; });
    assert.deepEqual(planned, { groups: ['Leaf', 'Blend', 'Pellet'], choice: 'welchanova', follow: 'pairs', picked: 'welchanova' }, "the plan holds the flow's own choice");
    if (SHOTS) await shot(p, 'silkworm-plan-summary');
    assert.equal(await p.locator('#plan .fin').count(), 0, 'the plan page asks nothing itself');
    await click('#plan .sec[data-row="question"] .pen');
    assert.ok(await p.locator('#main [data-act=return]').count(), 'the question the row came from, with the way back');
    await click('#main [data-act=return]');
    await p.locator('#plan .sec[data-row="groups"] .ln').waitFor();
    await click('#plan .sec[data-row="size"] .pen'); await p.locator('#plan .sz[data-key="sd"]').fill('1.5'); await p.locator('#plan .sz[data-key="loss"]').fill('0'); await p.locator('#plan .sz[data-key="loss"]').blur();   /* L8/L9: three diets size on the several-groups page (plan-routing.js), as in plan-approval-page */
    await p.locator('#plan [data-act="route-use"]:visible').waitFor({ timeout: 30000 });
    await click('#plan [data-act="route-use"]');
    assert.deepEqual(await p.locator('#plan .sec[data-row="analysis"] .ln span').allTextContents(), ["Welch's ANOVA, then Welch's t-test for each pair with Holm's correction, two-sided", 'Significance level 0.05, 3 pairwise comparisons', 'A value is left out only with a recorded reason']);
    await click('#plan .acts .btn');
    const sealed = Object.fromEntries((await p.locator('.sealdlg dt').allTextContents()).map((k, i) => [k, i]));
    const dd = await p.locator('.sealdlg dd').allTextContents();
    assert.equal(dd[sealed.Test], "Welch's ANOVA, then Welch's t-test for each pair with Holm's correction, two-sided");
    assert.equal(dd[sealed['Significance level']], '0.05'); assert.equal(dd[sealed.Comparisons], '3 pairs, Holm-adjusted'); assert.equal(dd[sealed.Unit], 'Larva');
    assert.match(dd[sealed['Groups and sizes']], /^Leaf \d+, Blend \d+, Pellet \d+$/);
    await click('.sealdlg .btn');
    /* the datasheet already holds the 18 values, so the plan gets no stamp, only the day it was written (Daniel, 28 Nov 2026) */
    await p.locator('#plan .sl').waitFor();
    assert.ok(await p.evaluate(() => TallyProjects.project('p-silk').plan.sealed.record.dataEntered) > 0, 'the datasheet held values when the plan was made');
    assert.equal(await p.locator('#plan .stamp').count(), 0, 'no stamp picture');
    assert.doesNotMatch(await p.locator('#plan').innerHTML(), /TRIAL VERSION/);
    assert.match((await p.locator('#plan .sl').innerText()).replace(/\s+/g, ' ').trim(), /^Plan written on \d{1,2} \w{3} \d{4} Fingerprint .* Save the plan$/);
    assert.equal(await p.locator('#rail .nv:has-text("Plan") em').first().textContent(), 'Plan written');
    await click('#rail .nv:has-text("Result")');
    assert.equal(await p.locator('#result .tests > .trow span').first().textContent(), "Welch's ANOVA");
    assert.equal(await p.locator('#result .tests > .trow em').first().textContent(), 'Matches your plan');
    await click('#result .acard');
    assert.equal(await p.locator('#result .chosen h2').textContent(), "You chose: Welch's ANOVA");
    await click('#result .nextrow .btn');
    await p.locator('#result .rcols').waitFor({ timeout: 30000 });
    const R = await p.evaluate(() => TallyProjects.project('p-silk').result);
    const pr = R.primary.result;
    assert.equal(R.primary.test, 'welchanova');
    /* run exactly as planned: the level, both sides, Holm over every pair, on six larvae per diet */
    assert.deepEqual(R.planned, { id: 'welchanova', test: "Welch's ANOVA, then Welch's t-test for each pair with Holm's correction, two-sided", alpha: 0.05, pairs: 3, control: '' });
    assert.equal(pr.test.alpha, 0.05); assert.equal(pr.test.sided, 'two');
    assert.deepEqual(pr.effect.family, { adjustment: 'holm', size: 3, of: 'all_pairs', control: null });
    assert.deepEqual(pr.groups.map(g => g.n), [6, 6, 6]);
    assert.deepEqual(R.data.order, ['Leaf', 'Blend', 'Pellet']);
    assert.deepEqual(pr.groups.map(g => g.mean.toFixed(3)), ['12.396', '15.407', '15.396']);
    assert.deepEqual(R.means.map(m => m.result.effect.ci.map(v => v.toFixed(3)).join(' to ')), ['10.972 to 13.820', '14.448 to 16.367', '13.927 to 16.866']);
    const holm = Object.fromEntries(pr.effect.pairs.map(x => [R.data.order[x.of[0]] + '-' + R.data.order[x.of[1]], x.pHolm.toFixed(4)]));
    assert.deepEqual(holm, { 'Blend-Leaf': '0.0047', 'Pellet-Leaf': '0.0073', 'Pellet-Blend': '0.9875' });
    assert.match(R.dataSha, /^[0-9a-f]{64}$/);
    assert.equal(R.planSha, await p.evaluate(() => TallyProjects.project('p-silk').plan.sealed.sha256));
    const text = await p.locator('#result .rtext p:not(.pmean)').first().textContent();
    assert.match(text, /P = 0\.0047/);
    assert.match(text, /Silk productivity was higher on Blend than on Leaf and higher on Pellet than on Leaf/);
    assert.ok(await p.locator('#result .rfig svg').count(), 'the figure is drawn');
    assert.match(await p.locator('#result .alld').textContent(), /Extra checks, not planned in advance/);
    assert.match(await p.locator('#result .alld').textContent(), /Welch's ANOVA, then Welch's t-test for each pair, Holm-adjusted, two-sided/);
    assert.match(await p.locator('#result figcaption').textContent(), /n = 6 larvae per diet/);
    if (SHOTS) await shot(p, 'silkworm-result');
    assert.deepEqual(errors, []);
    assert.deepEqual(csp, []);
  } finally { await b.close(); }
});

test('the additive model, once a test this trial version could not run, now runs: no "cannot run" line on the plan or the result page, and every test the chooser can name has a family to run it', { skip: !chromium && 'playwright not installed', timeout: 120000 }, async () => {
  const b = await chromium.launch();
  try {
    const p = await open(b), errors = [];
    p.on('pageerror', e => errors.push(String(e)));
    await p.addInitScript(() => { window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE); await seedSilkLive(p);
    const click = sel => p.locator(sel).first().click({ timeout: 10000 });
    await click('[data-project="p-silk"]'); /* Changed 1 Dec 2026 on Daniel's words (raw/2026-12-01-daniel-q224-project-page-first-yes-five-gaps-continue-session_01UZiJV8qbce7cwmNh6cBfjY.txt): a project clicked in the left panel opens its project page first, then the experiment */ await click('#home .projpage a.c-experiment'); await click('#rail .nv:has-text("Plan")'); /* Changed 1 Dec 2026 on Daniel's words: the right-panel field question must not list word lists as answers (raw/2026-11-30-daniel-different-ways-to-sort-opus-look-show-me-the-12-packs-issue-session_01UZiJV8yRecQrCntw4tzGwP.txt, WORDS.md row 12) */ await pickField(p, 'silkworms'); await click('#qf-pack .btn.primary');
    /* a plain user's answers: two stages, read every day, the start value and the egg batch allowed for; a third thing given */
    const walk = await play(p, { o_measures: { fill: { '[data-typed]': 'Silk productivity' } }, o_amounts: { tap: '#main [data-opt=others]', fill2: { '[data-typein=others]': 'pellets' } }, o_reach: { tap: '#main [data-opt=each]' },
      /* L9: q_zero_what gained a Recommend button (L4, 38aeab446) that the plain walk taps, which leads to log values; the walk's earlier answer, the first option, is given here */
      q_zero_what: { tap: '#main [data-opt=share]' } });
    assert.equal(walk.screens[walk.screens.length - 1].id, 'end');
    const picked = JSON.parse(walk.end).choice;
    assert.equal(picked.id, 'additive', "the flow's chooser picks the additive model for these answers");
    const name = picked.name.charAt(0).toUpperCase() + picked.name.slice(1);
    await p.locator('#plan .sec[data-row="analysis"] .ln').waitFor();
    /* changed 8 Dec 2026: the additive model now runs, and no test the chooser can name is without a family (checked below against the registry), so there is no planned test left to show the one-line refusal with; the refusal itself stays covered by dead-paths.test.mjs and no-dead-ends.test.mjs */
    const lines = await p.locator('#plan .sec[data-row="analysis"] .ln span').allTextContents();
    assert.equal(lines.length, 3, 'a test that runs: the test, the level, the rule for left-out values');
    assert.ok(lines[0].startsWith('General linear model with no interaction, allowing for the blocks'), lines[0]);
    assert.ok(!lines.some(l => /cannot run/.test(l)), 'no refusal line on the plan');
    assert.equal(await p.evaluate(() => TallyProjects.project('p-silk').plan.answers.groups[2]), 'pellets', 'the third side by the name the user typed');
    await click('#rail .nv:has-text("Result")');
    assert.equal(await p.locator('#result [data-stop]').count(), 0, 'no refusal on the result page');
    const built = [...fs.readFileSync(path.join(here, '..', 'tools', 'session-tester', 'choice.js'), 'utf8').match(/const BUILT = new Set\(\[([\s\S]*?)\]\)/)[1].matchAll(/'([a-z0-9]+)'/g)].map(m => m[1]);
    const reg = createRequire(import.meta.url)('../source/web/families/registry.js');
    assert.deepEqual(built.filter(id => !reg.of(id)), [], 'every test the chooser can name has a family to run it');
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
