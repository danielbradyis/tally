// J6 point 6 (external blind check, 4 Dec 2026): a treatment wholly tied to its place, run, time, batch or measurer
// (one of each per condition) must be refused with the plain words of C064 ("every treatment has its own place"),
// never given a flagged test; a partial tie (some levels hold every treatment) keeps its test with the tie as a block.
// The flagged answers in TALLY-ANSWERS.csv came from walk7.py (the 8 Nov research walk), not from the live chooser.
// This test gives the live chooser (tools/session-tester/choice.js, choose) the facts its question engine
// (engine.js outsideBlocks) records for each case, and checks every one is refused with the C064 words.
// Cases: tally/docs/jobs/external-check-2026-12-04/CASES.csv. Run from tally/: node --test tests/j6-6.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { dashFirst } from './start-dashboard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../tools/session-tester/test/load.mjs';

const { C } = load();
const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages', place: 'place' };
const base = { differs: 'yes', kind: 'number', cross: 'one', amounts: 'one', when: 'end', words: W, holders: { shared: false, alone: true }, blocks: [], tied: [] };
const tie = (label, col, extra) => Object.assign({ label, col }, extra || {});
const PLACE = tie('the place', 'place', { kept: true });
const GROUPS = { holders: { shared: true, perSide: 4, per: 3, H: 8 } };   /* whole groups (cages, classes) allocated */
/* case: [what the engine records, extra facts]; the engine question that records it in brackets */
const CASES = {
  C064: [PLACE],                                                    /* incubator per treatment (s_place_done no) */
  C065: [PLACE],                                                    /* drug always on the top shelf (s_place_done no) */
  C070: [tie('the person measuring', 'measured by')],               /* one measurer per treatment (s_meas_split no) */
  C072: [tie('the start day', 'start day')],                        /* one flask per treatment (s_start_done no) */
  C073: [PLACE, GROUPS],                                            /* diet A top rack, B bottom; cages allocated */
  C090: [PLACE],                                                    /* silkworm boxes, one shelf per diet */
  C094: [PLACE],                                                    /* one oven per gel */
  C097: [PLACE],                                                    /* one room per condition */
  C099: [tie('the start day', 'start day')],                        /* drug group recruited first (s_start_done no) */
  C115: [tie('the delivery', 'delivery')],                          /* one delivery per diet (s_delivery_done no) */
  C121: [tie('the measuring day', 'measuring day')],                /* one measuring day per group (s_mday_done no) */
  C130: [tie('the repeat of the experiment', 'repeat')],            /* drug in run 1, control in run 2 (s_runs_done split) */
  C131: [PLACE],                                                    /* drug always in room A */
  C132: [tie('the time of day of measuring', '')],                  /* drug mornings, control afternoons (s_mtime_done no) */
  C133: [PLACE],                                                    /* one bench per treatment */
  C176: [PLACE, GROUPS],                                            /* classes, one building per method */
};
const facts = ([t, extra]) => Object.assign({}, base, extra || {}, { tied: [t] });
const words = (ch, label) => String(ch.unsupported).split(label).join('X').split(' The trialist')[0];

test('6: every wholly tied case is refused, no test and no p value, with the words C064 gets', () => {
  const ref = C.choose(facts(CASES.C064));
  assert.equal(ref.id, null); assert.equal(ref.describe, true);
  for (const [id, c] of Object.entries(CASES)) {
    const ch = C.choose(facts(c));
    assert.equal(ch.id, null, `${id}: no test (${ch.label})`);
    assert.equal(ch.describe, true, id);
    assert.match(ch.label, /tied to one side/, id);
    assert.equal(words(ch, c[0].label), words(ref, 'the place'), id);
    assert.equal(/flag/i.test(JSON.stringify(ch.cautions)), false, id);
  }
});

test('6: a partial tie (one place holds both treatments) keeps a test, with the place as a block', () => {
  const ch = C.choose(Object.assign({}, base, { tied: [tie('the place', 'place', { levels: [1, 2], shared: 1 })] }));
  assert.ok(ch.id, ch.label); assert.ok(!ch.describe);
  assert.equal(JSON.stringify((ch.blocks || []).map(b => b.col)), '["place"]');
});

test('6: C096, one lot for each coating (levels 1 and 1) is the side itself: refused, never a nested lot', () => {
  const ch = C.choose(Object.assign({}, base, { tied: [tie('the lot of what is given', '', { nested: true, levels: [1, 1] })] }));
  assert.equal(ch.id, null); assert.equal(ch.describe, true);
  const own = C.choose(Object.assign({}, base, { tied: [tie('the lot of what is given', '', { nested: true })] }));
  assert.equal(own.id, 'welch', 'a lot for each one, alone: the test stands, as before');
});

/* ---- the hand-over (handover.js): the Result page's own record of rooms, places, people and start days ---- */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), web = path.join(import.meta.dirname, '..', 'source', 'web');
const H = require(path.join(web, 'handover.js')), Adapter = require(path.join(web, 'engine-adapter.js'));
/* 40 larvae in 8 cages, two diets, a Room column (room 1 Leaf, room 2 Pellet when `tied`) */
function larvae(tied) {
  const cols = [['Larva'], ['Diet'], ['Cage'], ['Mass (mg)'], ['Room']].map(([name]) => ({ name, cells: [] }));
  ['Leaf', 'Pellet'].forEach((d, k) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) { const v = [`${d[0]}${c + 1}-${i + 1}`, d, `${d[0]}${c + 1}`, String(100 + 10 * k + c + i * 0.5), tied ? String(k + 1) : String((c % 2) + 1)]; v.forEach((x, j) => cols[j].cells.push(x)); } });
  return cols;
}
const LAB = conduct => ({ sheet: { layout: 'long', together: true, conduct }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'holder' }, { role: 'measure' }, { role: 'above' }] });
const run = (cols, conduct) => H.build({ cols, labels: LAB(conduct), chosen: { id: 'welch', label: 'row 1', k: 2, factors: 'one', summary: 'mean', cluster: true }, options: {} });

test('6 (hand-over): every room one diet, each group kept together in its own place, each person one group: refused with a plain sentence; partial ties keep the test with a warning', () => {
  const tied = H.tie({ cols: larvae(true), labels: LAB({ rooms: 'several', start: 'one', measurers: 'one' }) });
  assert.deepEqual(tied, { reason: 'rooms_tied_to_groups', column: 'Room' });
  assert.equal(H.tie({ cols: larvae(false), labels: LAB({ rooms: 'several', start: 'one', measurers: 'one' }) }), null, 'both diets in each room: no tie');
  const cases = [[{ rooms: 'several' }, true, 'rooms_tied_to_groups'], [{ rooms: 'one', placed: 'order', together: true }, false, 'groups_tied_to_place'],
    [{ measurers: 'several', whoPerGroup: true }, false, 'measurer_tied_to_groups'], [{ measurers: 'several', whoPerColumn: true }, false, 'measurer_tied_to_comparison'], [{ start: 'several', startPerColumn: true }, false, 'start_day_tied_to_comparison']];
  for (const [c, t, code] of cases) {
    const b = run(larvae(t), c);
    assert.deepEqual([b.ok, b.reason], [false, code], JSON.stringify(c));
    const words = Adapter.reasonSentence(code, x => x), fix = Adapter.tieFix[code];
    assert.match(words, /^No test was run: .+ cannot be told from .+\.$/, code);
    assert.equal(/\bP\b|p value|confound/i.test(words), false, code);
    assert.match(fix, /^Next time, /, code);
  }
  /* each diet in two rooms of its own (rooms 1, 2 Leaf; 3, 4 Pellet): the rooms are replicated, so the test with the warning, not a refusal (science review D, J6) */
  const two = larvae(false); two[4].cells = two[4].cells.map((_, r) => String(1 + Math.floor(r / 10)));
  assert.equal(H.tie({ cols: two, labels: LAB({ rooms: 'several' }) }), null);
  const twoRun = run(two, { rooms: 'several' });
  assert.equal(twoRun.ok, true); assert.ok(twoRun.warnings.includes('rooms_confounded_with_groups'));
  const partial = run(larvae(false), { rooms: 'several' });
  assert.equal(partial.ok, true); assert.deepEqual(JSON.parse(JSON.stringify(partial.warnings)), ['rooms_not_allowed_for']);
  const some = run(larvae(false), { measurers: 'several', whoPerGroup: 'some' });
  assert.equal(some.ok, true); assert.ok(some.warnings.includes('measurer_holds_one_group'));
});

/* ---- the Result page (Daniel's rule, 4 Dec 2026, design/raw/2026-12-04-daniel-confounded-refusal-never-dead-end-descriptive-output-*):
   1. one plain sentence why no test or P value can answer the question; 2. each group described (n, mean, SD, median,
   IQR, min, max) and every value drawn with no marks; 3. labelled Preliminary, with one sentence on the set-up next time ---- */
import { pathToFileURL } from 'node:url';
const PAGE = pathToFileURL(path.join(import.meta.dirname, '..', 'Tally.html')).href;
const SHOTS = process.env.J6_SHOTS || null;
test('6 (Result page): every room one diet: the reason, each group described, every value drawn with no marks, Preliminary, next time; no P value, no interval, no red, no dead end', async () => {
  const { chromium } = require('playwright');
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(() => { const pr = window.TallyProjects.addProject('Silkworm rooms', null); window.TallyShell.openProject(pr.id, 'data'); });
    await p.waitForSelector('#rpanel', { state: 'attached' });
    const text = [larvae(true).map(c => c.name).join('\t'), ...larvae(true)[0].cells.map((_, r) => larvae(true).map(c => c.cells[r]).join('\t'))].join('\n');
    await p.evaluate(t => (window.Grid.paste(t), document.querySelector('#rpanel [data-act="confirm"]')?.click()), text);
    await p.evaluate(lab => { const t = window.TallyApp.table(); t.meta.labels = window.TallySheet.cleanLabels(lab, t.cols.length); window.TallyShell.go('result'); }, LAB({ rooms: 'several', start: 'one', measurers: 'one' }));
    await p.waitForSelector('#result h1');
    const r = await p.evaluate(() => {
      const h = document.getElementById('result'), q = s => h.querySelector(s), red = e => { const x = /rgba?\((\d+), (\d+), (\d+)/.exec(getComputedStyle(e).color); return !!x && +x[1] > 150 && +x[2] < 90 && +x[3] < 90; };
      return { h1: q('h1').textContent, why: q('.why') && q('.why').textContent, prelim: q('.prelim') && q('.prelim').textContent, fix: q('.fix') && q('.fix').textContent,
        caption: q('table.desc caption') && q('table.desc caption').textContent, head: [...h.querySelectorAll('table.desc th')].map(e => e.textContent), rows: [...h.querySelectorAll('table.desc tbody tr')].map(tr => [...tr.children].map(td => td.textContent)),
        dots: h.querySelectorAll('.rfig svg circle[data-tip]').length, lines: h.querySelectorAll('.rfig svg line[data-tip], .rfig svg g[stroke] line').length, text: h.innerText,
        red: [...h.querySelectorAll('*')].some(red), btn: [...h.querySelectorAll('button')].some(e => /datasheet/i.test(e.textContent)), tests: h.querySelectorAll('.trow').length };
    });
    assert.equal(r.h1, 'Your data, described');
    assert.equal(r.why, 'No test was run: every room held one treatment group only, so a difference between the groups cannot be told from a difference between the rooms.');
    assert.equal(r.prelim, 'Preliminary');
    assert.deepEqual(r.head, ['Group', 'n', 'Mean', 'SD', 'Median', 'IQR', 'Min', 'Max']);
    assert.deepEqual(r.rows.map(x => [x[0], x[1]]), [['Leaf', '4'], ['Pellet', '4']], 'larvae share cages: the cage is the unit, n = cages');
    assert.equal(r.rows[0][6], '101.0', 'the lowest cage mean'); assert.equal(r.rows[1][7], '114.0', 'the highest cage mean');
    assert.equal(r.caption, 'Mass (mg), the mean of each cage');
    assert.equal(r.dots, 40, 'every value drawn');
    assert.equal(r.lines, 0, 'no summary line, no interval, no brackets');
    assert.equal(/\bP\s*[=<]|p value|confidence|95%/i.test(r.text), false, 'no P value, no interval');
    assert.equal(r.fix, 'Next time, put some of every group in each room.');
    assert.equal(r.red, false); assert.equal(r.btn, true); assert.equal(r.tests, 0, 'no test offered');
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'j6-6-described.png'), fullPage: true });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('6 (Result page, the chooser\'s refusal, C064): a plan whose incubator went with one group only gets the same described page, naming the incubator', async () => {
  const { chromium } = require('playwright');
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await p.addInitScript(() => { window.TALLY_GUIDE_DEFAULT = true; window.TALLY_FIELD_QUESTION = true; window.TALLY_LABELS_MORE = true; }); await (await dashFirst(p)).goto(PAGE);
    await p.evaluate(() => { const pr = window.TallyProjects.addProject('Cells', null); window.TallyShell.openProject(pr.id, 'data'); });
    await p.waitForSelector('#rpanel', { state: 'attached' });
    const text = ['Well\tTreatment\tSignal', ...Array.from({ length: 12 }, (_, i) => `W${i + 1}\t${i < 6 ? 'Drug' : 'Control'}\t${(10 + i * 0.7).toFixed(1)}`)].join('\n');
    await p.evaluate(t => (window.Grid.paste(t), document.querySelector('#rpanel [data-act="confirm"]')?.click()), text);
    await p.evaluate(() => {
      const t = window.TallyApp.table(); t.meta.labels = window.TallySheet.cleanLabels({ sheet: { layout: 'long', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }] }, t.cols.length);
      const pr = window.TallyProjects.project(); pr.plan.answers.flow = { rows: [['x', 'y', ['z']]], choice: { id: null, describe: true, k: 2, tied: [{ label: 'the incubator', col: 'incubator' }] } }; window.TallyProjects.save();
      window.TallyShell.go('result');
    });
    await p.waitForSelector('#result h1');
    const later = p.locator('#result button', { hasText: 'Carry on without it' }); if (await later.count()) { await later.click(); await p.waitForSelector('#result .why'); }
    const r = await p.evaluate(() => { const h = document.getElementById('result'), q = s => h.querySelector(s); return { h1: q('h1').textContent, why: q('.why') && q('.why').textContent, prelim: !!q('.prelim'), rows: h.querySelectorAll('table.desc tbody tr').length, fix: q('.fix') && q('.fix').textContent, tests: h.querySelectorAll('.trow').length }; });
    assert.deepEqual(r, { h1: 'Your data, described', why: 'No test was run: the incubator went with one group only, so a difference between the groups cannot be told from a difference in the incubator.', prelim: true, rows: 2, fix: 'Next time, put some of every group with each incubator.', tests: 0 });
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});
