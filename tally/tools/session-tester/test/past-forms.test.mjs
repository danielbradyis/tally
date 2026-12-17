// Past forms (job past-forms, 25 Nov 2026; Daniel: "yes, put the wording into the question engine"): a user who already
// has results is asked each question in the past tense; a user still planning sees the questions as before.
// Run from tally/: node --test tools/session-tester/test/past-forms.test.mjs
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
const here = import.meta.dirname, root = resolve(here, '..');
const Q = JSON.parse(readFileSync(join(root, 'questions.json'), 'utf8'));
const scr = id => Q.screens.find(q => q.id === id);
// List A of tally/docs/jobs/right-panel-questions/PAST-FORMS.md (32) and the five of list B that get a past form or change.
export const LIST_A = 'o_mated h_age h_form o_line_more o_chosen o_measures o_dead_rule o_monitor o_light o_unit o_unitask o_differs o_form o_amounts o_age_set n_fixed o_length_event o_when o_when_event q_allow_age q_allow_other q_second q_second_n q_second_mix o_controls o_together o_alone_why o_reach s_parent_n s_batch s_live_check s_live_new'.split(' ');
export const LIST_B5 = ['q_days', 'r3_refine', 'r_aware', 'r_order', 'r_analyst'];
const IDS = [...LIST_A, ...LIST_B5];

// One walk of the finished-study fixture (test/mice-done.json), with each screen's heading and answers.
// mice-done.json as it is on main stops at r_posthoc: tapping its one answer, "Go on", moves on by itself, so the
// fixture's tap plus Next leaves the walk on the summary with Next shut (found in step 0, reported, not fixed here).
// This copy taps "Go on" and then the summary's own answer.
let WALK = null;
function walk(file, patch) {
  const dir = mkdtempSync(join(tmpdir(), 'tester-past-')), page = join(dir, 'trial.html');
  execFileSync(process.execPath, [join(root, 'build.mjs'), page]);
  const plan = Object.assign(JSON.parse(readFileSync(join(here, file), 'utf8')), patch || {});
  const pf = join(dir, 'plan.json'); writeFileSync(pf, JSON.stringify(plan));
  const r = spawnSync(process.execPath, [join(here, 'walk.mjs'), 'mice', pf], { env: { ...process.env, TRIAL_PAGE: page, TEXT_DUMP: '1' }, encoding: 'utf8', timeout: 190000 });
  const line = (r.stdout.split('\n').find(l => l.startsWith('TEXT_DUMP ')) || 'TEXT_DUMP {}').slice(10);
  const ans = (r.stdout.split('\n').find(l => l.startsWith('ANSWERS_DUMP ')) || 'ANSWERS_DUMP {}').slice(13);
  return { r, answers: JSON.parse(ans), dump: JSON.parse(line), seen: ((r.stdout.match(/screens: (.*)/) || [])[1] || '').split(' ') };
}
before(() => { WALK = walk('mice-done.json', { r_posthoc: { tap: ['[data-opt=ok]', '[data-opt=right]'] } }); });
const shown = () => Object.keys(WALK.dump).filter(k => IDS.includes(k.replace(/_\d$/, '')));

test('step 0: the finished-study walk reaches the end and shows these of the 37 questions', { timeout: 200000 }, t => {
  assert.equal(WALK.r.status, 0, WALK.r.stdout + WALK.r.stderr);
  assert.match(WALK.r.stdout, /no problems/);
  // Recorded on main (bc6ab3741) on 25 Nov 2026: 11 of the 37, all in the planned tense then (r_analyst among them;
  // step 3 stops asking it of a finished study, and a test below pins that, so it is left out of this list).
  assert.deepEqual(shown().filter(k => k !== 'r_analyst'), ['o_measures', 'o_unit_0', 'o_differs', 'o_form', 'o_amounts', 'o_age_set', 'o_when', 'q_second', 'o_together', 'r3_refine']);
  for (const k of shown()) t.diagnostic(`${k}: ${/\bwill\b/i.test(WALK.dump[k].h1) ? 'planned' : 'past'}: ${WALK.dump[k].h1}`);
});

// ---------- step 1: the display mechanism (engine.js tense(), inside ov()) ----------
// One built page, opened at the mice pack; g_data is set by hand and each screen's wording read with TrialPlayer.shown.
import { createRequire } from 'node:module';
import vm from 'node:vm';
let PAGE = null, BROWSER = null;
async function page(pack = 'mice') {
  if (!BROWSER) { const { chromium } = createRequire(import.meta.url)('playwright'); BROWSER = await chromium.launch(); }
  const dir = mkdtempSync(join(tmpdir(), 'tester-past-page-')), file = join(dir, 'trial.html');
  execFileSync(process.execPath, [join(root, 'build.mjs'), file]);
  const p = await BROWSER.newPage(); const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.goto('file://' + file + '?pack=' + pack); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.fill('#p-code', 'T01'); await p.dispatchEvent('#p-code', 'input'); await p.click('[data-act=next]');
  p.errors = errors; return p;
}
// The wording of screen id with g_data answered as data (undefined: not answered) and other answers set.
export async function shownAs(p, id, data, answers = {}) {
  return p.evaluate(([id, data, answers]) => { const a = TrialPlayer.state().answers; for (const k of Object.keys(a)) delete a[k]; Object.assign(a, answers); if (data) a.g_data = { id: data }; return TrialPlayer.shown(id); }, [id, data, answers]);
}
test('step 1: a screen with past fields shows them for a finished study, the planned text otherwise; the answer ids are the same', { timeout: 120000 }, async t => {
  PAGE = PAGE || await page();
  const plan = await shownAs(PAGE, 'o_together', 'plan'), none = await shownAs(PAGE, 'o_together', undefined);
  const col = await shownAs(PAGE, 'o_together', 'collected'), seen = await shownAs(PAGE, 'o_together', 'seen');
  assert.equal(plan.text, 'Will the mice live alone or together?');
  assert.deepEqual(none, plan);
  assert.equal(col.text, 'Did the mice live alone or together?'); assert.deepEqual(seen, col);
  assert.deepEqual(plan.options.map(o => o.label), ['Alone', 'Together', 'Not decided yet']);
  assert.deepEqual(col.options.map(o => o.label), ['Alone', 'Together', 'Not sure']);
  assert.deepEqual(col.options.map(o => o.id), plan.options.map(o => o.id)); // stored ids identical: alone, together, nd
  // a screen with no past fields is the same object in both tenses (ov() keeps its identity: engine.js o_vehicle checks)
  assert.deepEqual(await shownAs(PAGE, 'o_sex', 'seen'), await shownAs(PAGE, 'o_sex', 'plan'));
  // the screen drawn on the page uses the same wording, and a tap stores the planned id
  await PAGE.evaluate(() => { const a = TrialPlayer.state().answers; for (const k of Object.keys(a)) delete a[k]; a.g_data = { id: 'seen' }; TrialPlayer.goto('o_together'); });
  assert.equal(await PAGE.innerText('#main h1'), 'Did the mice live alone or together?');
  await PAGE.click('[data-opt=nd]');
  assert.equal(await PAGE.evaluate(() => TrialPlayer.state().answers.o_together.id), 'nd');
  assert.deepEqual(PAGE.errors, []);
});
test('step 1: the session-file check takes the past fields and refuses bad ones', () => {
  const win = { TRIAL_QUESTIONS: Q, TRIAL_PACKS: { builtin: { id: 'builtin' } } }, store = {};
  vm.runInNewContext(readFileSync(join(root, 'session.js'), 'utf8'), { window: win, localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } } });
  const S = win.TrialSession, base = JSON.parse(readFileSync(join(root, 'examples', 'three-screens.json'), 'utf8'));
  const withScreen = f => { const b = JSON.parse(JSON.stringify(base)); f(b.screens.find(s => s.type === 'choice' && Array.isArray(s.options))); return JSON.stringify(b); };
  assert.ok(S.check(withScreen(s => { s.text_done = 'Did it?'; s.options[0].label_done = 'Done'; })).ok);
  assert.ok(!S.check(withScreen(s => { s.text_done = 7; })).ok);
  assert.ok(!S.check(withScreen(s => { s.options[0].label_done = {}; })).ok);
  const pk = o => JSON.stringify({ ...base, packs: [{ id: 'x', name: 'X', words: { holders: 'cages' }, features: { sexes: true, housing: 'choice' }, overrides: o }] });
  assert.ok(S.check(pk({ o_together: { text: 'Will they?', text_done: 'Did they?', options: { nd: 'Open' }, options_done: { nd: 'Not sure' } } })).ok, S.check(pk({ o_together: { text: 'Will they?', text_done: 'Did they?' } })).problems.join(' | '));
  assert.ok(!S.check(pk({ o_together: { text_done: 5 } })).ok);
  assert.ok(!S.check(pk({ o_together: { options_done: { nd: 'two\nlines' } } })).ok);
});
test.after(async () => { if (BROWSER) await BROWSER.close(); });

// ---------- step 2: list A wording ----------
// The table of tally/docs/jobs/right-panel-questions/PAST-FORMS.md (list A, approved on 25 Nov 2026), read as written.
const PF = readFileSync(resolve(root, '..', '..', 'docs', 'jobs', 'right-panel-questions', 'PAST-FORMS.md'), 'utf8');
const table = part => part.split('\n').filter(l => /^\| [a-z]/.test(l) && !l.startsWith('| Id')).map(l => l.split('|').slice(1, -1).map(x => x.trim()));
const ROWS_A = table(PF.split('## A.')[1].split('## B.')[0]);
// The planned wording as it was on main before this job, where git has it (falls back to the table's planned column).
let MAIN = null; try { MAIN = JSON.parse(execFileSync('git', ['show', 'origin/main:tally/tools/session-tester/questions.json'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] })); } catch { MAIN = null; }
const PLAN_KEYS = ['text', 'nd', 'why', 'typein', 'when', 'lead', 'more'];
// an answer offered only to a finished study (r_order's "Not sure") is not part of the planned wording
const doneOnly = o => (o.when || []).some(c => c.a === 'g_data' && !c.is.includes('plan'));
const planned = q => JSON.stringify([PLAN_KEYS.map(k => q[k]), Array.isArray(q.options) ? q.options.filter(o => !doneOnly(o)).map(o => [o.id, o.label, o.typein, o.when]) : q.options]);
const REPLACED = 'Not decided yet', NOT_SURE = 'Not sure';
// The answers whose own words said "will": tense only (listed in the job report).
const WILL_ANSWERS = { n_fixed: { yes: 'I hold it against this value' }, q_allow_age: { same: 'All were the same age', no: 'No, ages were not written down' }, q_allow_other: { none: 'It was not recorded' } };

test('step 2: all 32 of list A carry the finished-study text of PAST-FORMS.md word for word, and the planned text is unchanged', t => {
  assert.equal(ROWS_A.length, 32); assert.deepEqual(ROWS_A.map(r => r[0]), LIST_A);
  if (!MAIN) t.diagnostic('origin/main not available: the planned text is checked against the table only');
  for (const [id, plan0, past0] of ROWS_A) {
    const q = scr(id);
    // Deliberate later edit (l4l, lesson L52: questions within 14 words): ", counting none as one" was dropped from q_second_n in both tenses; PAST-FORMS.md still has the old words
    const cut = id === 'q_second_n' ? s => s.replace(', counting none as one', '') : s => s;
    const plan = cut(plan0), past = cut(past0);
    assert.equal(q.text, plan, id + ': planned text');
    assert.equal(q.text_done, past, id + ': finished-study text');
    if (MAIN) assert.equal(planned(q), planned(MAIN.screens.find(x => x.id === id)), id + ': planned wording changed from main');
    if (q.type === 'number') assert.equal(q.nd_done, q.nd === REPLACED ? 'Not recorded' : undefined, id + ': number screens follow o_length_done ("Not recorded")');
    for (const o of Array.isArray(q.options) ? q.options : []) {
      // o_reach's "Not sure" answer was reworded by l4l ("Not sure: count each {holder} as one"), so it carries its own past form, not the shared "Not sure"
      const want = id === 'o_reach' && o.id === 'nd' ? 'Not sure: each {holder} counted as one' : o.label === REPLACED ? NOT_SURE : (WILL_ANSWERS[id] || {})[o.id];
      assert.equal(o.label_done, want, `${id} ${o.id}: answer`);
    }
  }
  assert.equal(scr('q_second').options.find(o => o.id === 'yes').typein_done, 'What else differed?');
});

test('step 2: on the page, a finished mouse study sees every list A question without "will" or "Not decided yet"; a planned one sees it as before', { timeout: 120000 }, async () => {
  PAGE = PAGE || await page();
  const W = /\bwill\b/i;
  for (const id of LIST_A) {
    const flowId = Q.screens.find(q => q.id === id).each ? id + '_0' : id;
    const done = await shownAs(PAGE, flowId, 'seen'), plan = await shownAs(PAGE, flowId, 'plan');
    assert.ok(!W.test(done.text), `${id}: "${done.text}"`);
    for (const o of done.options) { assert.ok(!W.test(o.label) && !W.test(o.typein || ''), `${id} ${o.id}: "${o.label}"`); assert.notEqual(o.label, REPLACED, id); }
    if (done.nd) assert.equal(done.nd, 'Not recorded', id);
    assert.deepEqual(done.options.map(o => o.id), plan.options.map(o => o.id), id + ': answer ids');
    assert.ok(W.test(plan.text), `${id} planned: "${plan.text}"`);
  }
  assert.deepEqual(PAGE.errors, []);
});

test('step 2: every pack wording of a question with a past form has its own past form wherever it says "will"', { timeout: 120000 }, async () => {
  const W = /\bwill\b/i;
  for (const f of readdirSync(join(root, 'packs')).filter(f => f.endsWith('.json'))) {
    const p = JSON.parse(readFileSync(join(root, 'packs', f), 'utf8'));
    for (const [id, o] of Object.entries(p.overrides || {})) {
      const q = scr(id); if (!q || q.text_done === undefined) continue;
      if (o.text && W.test(o.text)) assert.ok(o.text_done && !W.test(o.text_done), `${f} ${id}: text_done`);
      for (const [oid, l] of Object.entries(o.options || {})) if (W.test(l)) assert.ok(o.options_done && o.options_done[oid] && !W.test(o.options_done[oid]), `${f} ${id} ${oid}: options_done`);
    }
  }
  const ps = await page('psychology');
  const done = await shownAs(ps, 'o_differs', 'collected'), plan = await shownAs(ps, 'o_differs', 'plan');
  assert.equal(done.text, 'Did you give some of the people something, to see what it does?'.replace('people', (await ps.evaluate(() => TrialPlayer.fill('{subjects}')))));
  assert.equal(done.options.find(o => o.id === 'no').label, 'No, I measured them as they are');
  assert.equal(done.options.find(o => o.id === 'nd').label, 'Not sure');
  assert.equal(plan.text, (await ps.evaluate(() => TrialPlayer.fill('Will you give some of the {subjects} something, to see what it does?'))));
  assert.equal(plan.options.find(o => o.id === 'no').label, 'No, I will measure them as they are');
  // a pack wording with no "will" is shown in both tenses (education's o_reach)
  const ed = await page('education');
  assert.equal((await shownAs(ed, 'o_reach', 'seen')).text, (await shownAs(ed, 'o_reach', 'plan')).text);
  await ps.close(); await ed.close();
});
test('step 2: the finished-study walk (mice-done) shows each list A question it reaches in the past form', () => {
  const got = shown().filter(k => LIST_A.includes(k.replace(/_\d$/, '')));
  assert.ok(got.length >= 9, got.join(' '));
  for (const k of got) assert.ok(!/\bwill\b/i.test(WALK.dump[k].h1) && !WALK.dump[k].opts.some(o => /\bwill\b|Not decided yet/i.test(o[1])), `${k}: ${WALK.dump[k].h1} / ${WALK.dump[k].opts.map(o => o[1]).join(' / ')}`);
  assert.equal(WALK.dump.o_differs.h1, 'Did some of the mice get something the others did not?');
});

// ---------- step 3: list B and r_order ----------
const ROWS_B = Object.fromEntries(table(PF.split('## B.')[1]).map(r => [r[0], r]));
const hasPlanOnly = id => (scr(id).when || []).some(c => c.a === 'g_data' && JSON.stringify(c.is) === '["plan"]');
test('step 3: q_days, r3_refine and r_aware take their past form from the table; r_aware keeps its condition', () => {
  for (const id of ['q_days', 'r_aware']) { assert.equal(scr(id).text, ROWS_B[id][1], id); assert.equal(scr(id).text_done, ROWS_B[id][2], id); }
  assert.equal(scr('q_days').options.find(o => o.id === 'nd').label_done, 'Not sure');
  assert.equal(scr('r_aware').options.find(o => o.id === 'yes').label_done, 'Yes, they knew');
  // r3_refine's screen text begins with the 3Rs heading; the table quotes the question after it, and only that part changes
  // (l4l, 10 Dec 2026, dropped the word "version B," from the heading)
  const pre = 'The 3Rs check, 3 of 3. ';
  assert.equal(scr('r3_refine').text, pre + ROWS_B.r3_refine[1]); assert.equal(scr('r3_refine').text_done, pre + ROWS_B.r3_refine[2]);
  if (MAIN) for (const id of ['q_days', 'r_aware', 'r3_refine', 'r_order']) assert.equal(planned(scr(id)), planned(MAIN.screens.find(x => x.id === id)), id + ': planned wording changed from main');
  if (MAIN) assert.deepEqual(scr('r_aware').when, MAIN.screens.find(x => x.id === 'r_aware').when);
});
test('step 3: r_analyst, s_interim, s_dead_early and r_ordered are asked only while planning; s_prep_who and r_posthoc have no past form', () => {
  for (const id of ['r_analyst', 's_interim', 's_dead_early', 'r_ordered', 's_prep_who']) assert.ok(hasPlanOnly(id), id);
  for (const id of ['r_analyst', 's_interim', 's_dead_early', 'r_ordered', 's_prep_who', 'r_posthoc']) {
    const q = scr(id); assert.equal(q.text_done, undefined, id); assert.ok(!(q.options || []).some?.(o => o.label_done !== undefined), id);
  }
  assert.ok(scr('s_prep_done')); assert.equal(scr('r_posthoc').text, 'You have seen your results already, so the plan will say so.');
  // main's own conditions plus the plan-only one; once this job is on main it already carries that clause, so leave it out of main's list first
  const isPlanOnly = c => c.a === 'g_data' && c.is.length === 1 && c.is[0] === 'plan';
  if (MAIN) assert.deepEqual(scr('r_analyst').when, [...MAIN.screens.find(x => x.id === 'r_analyst').when.filter(c => !isPlanOnly(c)), { a: 'g_data', is: ['plan'] }]);
  // on the finished-study walk none of them is shown
  for (const id of ['r_analyst', 's_interim', 's_dead_early', 'r_ordered', 's_prep_who']) assert.ok(!WALK.seen.includes(id), id);
});
test('step 3: a planned mouse study is still asked r_analyst, in the planned words', { timeout: 200000 }, () => {
  const w = walk('mice.json');
  assert.equal(w.r.status, 0, w.r.stdout + w.r.stderr);
  assert.ok(w.seen.includes('r_analyst'), w.seen.join(' '));
  assert.equal(w.dump.r_analyst.h1, 'Will the person analysing the results know which mice had the new diet?'.replace('the new diet', w.dump.r_analyst.h1.match(/had (.*)\?$/)[1]));
});
test('step 3: r_order, for a finished study where each subject has both in turn, asks which came first and how that was decided', { timeout: 120000 }, async () => {
  const ps = await page('psychology'), both = { o_cross: { id: 'both' }, o_differs: { id: 'yes' } };
  const done = await shownAs(ps, 'r_order', 'seen', both), plan = await shownAs(ps, 'r_order', 'plan', both);
  const subject = await ps.evaluate(() => TrialPlayer.fill('{subject}'));
  assert.equal(done.text, `Which treatment did each ${subject} have first, and how was that decided?`);
  assert.deepEqual(done.options.map(o => [o.id, o.label]), [['tally', 'At random, by drawing or by a computer'], ['me', 'We chose the order'], ['ns', 'Not sure']]);
  assert.equal(done.why, null); // the planned reason ("Half start with ...") is about a draw still to come
  assert.deepEqual(plan.options.map(o => [o.id, o.label]), [['tally', 'Correct'], ['me', 'We would rather choose ourselves']]);
  assert.match(plan.text, /^Tally will draw at random which /); assert.ok(plan.why);
  assert.deepEqual(await shownAs(ps, 'r_order', 'collected', both), done);
  assert.deepEqual(scr('r_order').when, [{ a: 'o_cross', is: ['both'] }]);
  assert.deepEqual(ps.errors, []); await ps.close();
});

// ---------- step 4: the plan's sentences (engine.js studyParts and questionParts) ----------
// The answers of the finished-study walk, read back with g_data seen and with g_data plan: the same facts, the tense only.
const sentences = (p, ans, g) => p.evaluate(([ans, g]) => { const a = TrialPlayer.state().answers; for (const k of Object.keys(a)) delete a[k]; Object.assign(a, JSON.parse(JSON.stringify(ans))); a.g_data = { id: g }; const P = TrialPlayer.parts(); return P.study.concat(P.question).map(x => x[0]); }, [ans, g]);
async function both(p, ans, pairs) {
  const done = await sentences(p, ans, 'seen'), plan = await sentences(p, ans, 'plan');
  for (const [planned, past] of pairs) { assert.ok(plan.includes(planned), `planned "${planned}" in ${JSON.stringify(plan)}`); assert.ok(done.includes(past), `past "${past}" in ${JSON.stringify(done)}`); }
  assert.ok(!done.some(s => /\bwill\b/i.test(s)), JSON.stringify(done));
  assert.equal(done.length, plan.length);
}
test('step 4: a finished study\'s plan says what was done, never "will", each sentence with the same facts', { timeout: 200000 }, async () => {
  const base = WALK.answers; assert.equal(base.g_data.id, 'seen');
  const mice = PAGE || (PAGE = await page()), flies = await page('flies'), psy = await page('psychology');
  const common = [['They will live together, 4 to a cage.', 'They lived together, 4 to a cage.'], ['You will measure body weight at the start and the end.', 'You measured body weight at the start and the end.']];
  await both(mice, base, [['You will buy 20 C57BL/6J and BALB/c mice from a supplier.', 'You bought 20 C57BL/6J and BALB/c mice from a supplier.'], ...common,
    ['Half the mice will get drug A (a tablet or supplement).', 'Half the mice got drug A (a tablet or supplement).'],
    ['The others will get the same tablet or supplement without the active part.', 'The others got the same tablet or supplement without the active part.']]);
  await both(mice, { ...base, o_source: { id: 'have' } }, [['You will use 20 C57BL/6J and BALB/c mice from your own stocks.', 'You used 20 C57BL/6J and BALB/c mice from your own stocks.']]);
  await both(mice, { ...base, o_source: { id: 'breed' } }, [['You will breed 20 C57BL/6J and BALB/c mice.', 'You bred 20 C57BL/6J and BALB/c mice.']]);
  await both(mice, { ...base, o_about: { ...base.o_about, age: '8', age_unit: 'weeks' } }, [['They will be 8 weeks old at the start.', 'They were 8 weeks old at the start.']]);
  await both(mice, { ...base, o_about: { ...base.o_about, age: '8' } }, [['They will be aged 8 at the start.', 'They were aged 8 at the start.']]);
  await both(mice, { ...base, o_together: { id: 'alone' } }, [['Each will live alone.', 'Each lived alone.']]);
  await both(mice, { ...base, o_amounts: { id: 'others', text: 'drug B' }, o_vehicle: { id: 'food' } }, [
    ['The mice will be in 3 groups: the same tablet or supplement without the active part, drug A and drug B.', 'The mice were in 3 groups: the same tablet or supplement without the active part, drug A and drug B.'],
    ['Drug A will be given mixed into the food.', 'Drug A was given mixed into the food.']]);
  await both(mice, { ...base, o_elig: { ids: [] }, q_allow: { ids: ['age'] }, q_allow_age: { id: 'same' } }, [['All will be the same age.', 'All were the same age.']]);
  const fl = { o_sex: { id: 'female' }, o_line: { ids: ['l3'] }, o_line_name: 'Pink1', o_line_more: { ids: ['rescue'] } };
  await both(flies, { ...fl, o_mated: { id: 'some' } }, [['Some of the females will be mated and some virgin.', 'Some of the females were mated and some virgin.'], ['You will also use a rescue of Pink1.', 'You also used a rescue of Pink1.']]);
  await both(flies, { ...fl, o_mated: { id: 'mated' } }, [['The females will be mated.', 'The females were mated.']]);
  await both(flies, { ...fl, o_mated: { id: 'virgin' } }, [['The females will be virgin.', 'The females were virgin.']]);
  const ps = { o_differs: { id: 'yes' }, o_cross: { id: 'both' }, o_given: 'caffeine' };
  await both(psy, { ...ps, o_together: { id: 'together' } }, [['They will take part together in testing sessions.', 'They took part together in testing sessions.'], ['Each participant will have caffeine at one time and go without it at another.', 'Each participant had caffeine at one time and went without it at another.']]);
  await both(psy, { ...ps, o_together: { id: 'alone' } }, [['Each will take part one at a time.', 'Each took part one at a time.']]);
  // every pack that names how its subjects "live" also names it in the past
  for (const f of readdirSync(join(root, 'packs')).filter(f => f.endsWith('.json'))) { const w = JSON.parse(readFileSync(join(root, 'packs', f), 'utf8')).words || {}; if (typeof w.live === 'string') assert.ok(w.live_done, f); }
  for (const p of [flies, psy]) { assert.deepEqual(p.errors, []); await p.close(); }
  assert.deepEqual(mice.errors, []);
});
