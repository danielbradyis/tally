// Past forms, the code review's should-fix and NOT CHECKED list (job past-forms, 26 Nov 2026;
// tally/docs/jobs/past-forms/REVIEW-code.md rows 3 and 5 and its last line). The past wording is tense only, as in
// tally/docs/jobs/right-panel-questions/PAST-FORMS.md.
// Run from tally/: node --test tools/session-tester/test/past-forms-fixes.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const here = import.meta.dirname, root = resolve(here, '..');
const Q = JSON.parse(readFileSync(join(root, 'questions.json'), 'utf8'));
const scr = id => Q.screens.find(q => q.id === id);

let BROWSER = null, FILE = null;
async function page(pack = 'mice') {
  if (!BROWSER) { const { chromium } = createRequire(import.meta.url)('playwright'); BROWSER = await chromium.launch(); }
  if (!FILE) { FILE = join(mkdtempSync(join(tmpdir(), 'tester-pff-')), 'trial.html'); execFileSync(process.execPath, [join(root, 'build.mjs'), FILE]); }
  const p = await BROWSER.newPage(); const errors = []; p.on('pageerror', e => errors.push(String(e)));
  await p.goto('file://' + FILE + '?pack=' + pack); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.fill('#p-code', 'T01'); await p.dispatchEvent('#p-code', 'input'); await p.click('[data-act=next]');
  p.errors = errors; return p;
}
after(async () => { if (BROWSER) await BROWSER.close(); });
// The answers of a planned walk (test/mice.json), as the tester keeps them.
let PLAN_ANS = null;
before(() => {
  const dir = mkdtempSync(join(tmpdir(), 'tester-pff-walk-')), pageFile = join(dir, 'trial.html');
  execFileSync(process.execPath, [join(root, 'build.mjs'), pageFile]);
  const r = spawnSync(process.execPath, [join(here, 'walk.mjs'), 'mice', join(here, 'mice.json')], { env: { ...process.env, TRIAL_PAGE: pageFile, TEXT_DUMP: '1' }, encoding: 'utf8', timeout: 190000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  PLAN_ANS = JSON.parse((r.stdout.split('\n').find(l => l.startsWith('ANSWERS_DUMP ')) || 'ANSWERS_DUMP {}').slice(13));
});
// Sets the answers (g_data as given; undefined leaves it unanswered) and returns the plan's sentences.
const setAns = (p, ans, g) => p.evaluate(([ans, g]) => { const a = TrialPlayer.state().answers; for (const k of Object.keys(a)) delete a[k]; Object.assign(a, JSON.parse(JSON.stringify(ans))); if (g) a.g_data = { id: g }; else delete a.g_data; }, [ans, g]);
const planOf = async (p, ans, g) => { await setAns(p, ans, g); return p.evaluate(() => TrialPlayer.parts().plan.map(x => x[0])); };
// Sentences that may say "will" in a finished study: they are about what Tally or the result does next, not about
// what was done (the result is still to be drawn when the plan is read back).
const FUTURE_OK = [/^The result will apply to /, /Tally will say how many/];
const pastClean = s => !/\bwill\b/i.test(s) || FUTURE_OK.some(r => r.test(s));

// ---------- S2 (a): the "Why?" text ----------
test('S2a: "Why?" shows the finished-study reason (why_done) once results exist, the planned one otherwise', { timeout: 120000 }, async () => {
  const p = await page();
  const why = async g => {
    await p.evaluate(g => {
      const q = window.TRIAL_QUESTIONS.screens.find(s => s.id === 'o_together'); q.why = 'Planned reason.'; q.why_done = 'Finished reason.';
      const a = TrialPlayer.state().answers; for (const k of Object.keys(a)) delete a[k]; a.g_data = { id: g }; TrialPlayer.goto('o_together');
    }, g);
    await p.click('[data-act=why]'); return p.innerText('#extra');
  };
  assert.equal(await why('plan'), 'Planned reason.');
  assert.equal(await why('seen'), 'Finished reason.');
  assert.equal(await why('collected'), 'Finished reason.');
  // an empty why_done (r_order's) hides the button for a finished study
  await p.evaluate(() => { const q = window.TRIAL_QUESTIONS.screens.find(s => s.id === 'o_together'); q.why_done = ''; const a = TrialPlayer.state().answers; a.g_data = { id: 'seen' }; TrialPlayer.goto('o_together'); });
  assert.equal(await p.locator('[data-act=why]').count(), 0);
  assert.deepEqual(p.errors, []); await p.close();
});

// ---------- S2 (b): every plan sentence in the past for a finished study ----------
test('S2b: the plan sentences that said "will" have a past form: o_who, measuring, preparing, groups, codes', { timeout: 200000 }, async () => {
  const p = await page();
  const pairs = async (ans, list) => {
    const plan = await planOf(p, ans, 'plan');
    // read back as finished, with the screens these answers come from asked in both tenses (as a session file may
    // ask them): their g_data condition is taken off on the page, so the finished form is reached
    await p.evaluate(ids => { for (const q of window.TRIAL_QUESTIONS.screens) if (ids.includes(q.id)) q.when = (q.when || []).filter(c => c.a !== 'g_data'); }, BOTH);
    const done = await planOf(p, ans, 'seen');
    for (const [pl, pa] of list) { assert.ok(plan.includes(pl), `planned "${pl}" in ${JSON.stringify(plan)}`); assert.ok(done.includes(pa), `past "${pa}" in ${JSON.stringify(done)}`); }
    assert.ok(done.every(pastClean), JSON.stringify(done.filter(s => !pastClean(s))));
  };
  const BOTH = ['o_who', 's_mday', 's_mtime', 's_mplace', 's_morder', 's_prep_who', 's_lot', 'r_codes'];
  const A = PLAN_ANS; assert.equal(A.g_data.id, 'plan');
  await pairs({ ...A, o_who: { ids: ['me', 'team'] } }, [['You and others on the study will do the measuring.', 'You and others on the study did the measuring.']]);
  await pairs({ ...A, o_who: { id: 'all' }, s_mday: { id: 'several' }, s_mtime: { id: 'several' }, s_mplace: { id: 'more' }, s_morder: { id: 'own' }, s_prep_who: { id: 'both' }, s_lot: { id: 'week' } }, [
    ['Several people will measure every mouse.', 'Several people measured every mouse.'],
    ['The mice will be measured over several days.', 'The mice were measured over several days.'],
    ['They will be measured at different times of day.', 'They were measured at different times of day.'],
    ['They will be measured in more than one place.', 'They were measured in more than one place.'],
    ['You will set the order of measuring yourselves.', 'You set the order of measuring yourselves.'],
    ['More than one person will prepare high-fat diet.', 'More than one person prepared high-fat diet.'],
    ['High-fat diet will be made in a new lot every week.', 'High-fat diet was made in a new lot every week.'],
    ['You will have 6 cages with high-fat diet and 6 without.', 'You had 6 cages with high-fat diet and 6 without.']]);
  await pairs({ ...A, o_who: { id: 'part' } }, [['Several people will each measure some of the mice.', 'Several people each measured some of the mice.']]);
  await pairs({ ...A, r_codes: { id: 'partly' } }, [['The person measuring will know which treatment group some of them are in.', 'The person measuring knew which treatment group some of them were in.']]);
  await pairs({ ...A, r_codes: { id: 'yes' } }, [['The person measuring will know who had what.', 'The person measuring knew who had what.']]);
  await pairs({ ...A, r_codes: { id: 'ns' } }, [['Whether the person measuring will know is not decided yet.', 'Whether the person measuring knew is not known.']]);
  assert.deepEqual(p.errors, []); await p.close();
});
// A line choosing its words with pt (the finished test) already has both forms (past-forms.test.mjs step 4 checks them).
test('S2b: no plan sentence in engine.js says a literal "will" outside will() or a pt choice, but the future ones', () => {
  const src = readFileSync(join(root, 'engine.js'), 'utf8').split('\n');
  const from = src.findIndex(l => /^  function unitLine\(/.test(l)), to = src.findIndex(l => /^  function picture\(/.test(l));
  assert.ok(from > 0 && to > from);
  const bad = [];
  src.slice(from, to).forEach((l, i) => {
    if (/\(pt \? \{/.test(l)) return;
    // drop the will('...', '...') calls, then look for a literal "will" inside a quoted text
    const rest = l.replace(/will\((?:[^()]|\([^()]*\))*\)/g, '');
    for (const m of rest.matchAll(/(['`])((?:\\.|(?!\1).)*)\1/g)) if (/\bwill\b/.test(m[2]) && !/Tally will say|the results will say how many/.test(m[2])) bad.push(`${from + i + 1}: ${m[2].slice(0, 80)}`);
  });
  assert.deepEqual(bad, []);
});

// ---------- S3: the review's NOT CHECKED list ----------
test('S3: hostile past fields given to session.js are refused with a message, never thrown, and pollute nothing', () => {
  const win = { TRIAL_QUESTIONS: Q, TRIAL_PACKS: { builtin: { id: 'builtin' } } }, store = {};
  vm.runInNewContext(readFileSync(join(root, 'session.js'), 'utf8'), { window: win, localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } } });
  const S = win.TrialSession, base = JSON.parse(readFileSync(join(root, 'examples', 'three-screens.json'), 'utf8'));
  const screen = f => { const b = JSON.parse(JSON.stringify(base)); f(b.screens.find(s => s.type === 'choice' && Array.isArray(s.options))); return JSON.stringify(b); };
  const pack = o => JSON.stringify({ ...base, packs: [{ id: 'x', name: 'X', words: { holders: 'cages' }, features: { sexes: true, housing: 'choice' }, overrides: { o_together: o } }] });
  const odd = [7, -0, NaN, null, true, [], ['Did it?'], {}, { toString: 'x' }, 'x'.repeat(4001)];
  const bad = [];
  for (const v of odd) {
    bad.push(screen(s => { s.text_done = v; }));
    for (const k of ['nd_done', 'why_done', 'typein_done']) bad.push(screen(s => { s[k] = typeof v === 'string' ? 'x'.repeat(1001) : v; }));
    if (typeof v !== 'string') bad.push(screen(s => { s.options[0].label_done = v; }), screen(s => { s.options[0].typein_done = v; }));
    bad.push(pack({ text: 'Will they?', text_done: v }));
    // an empty options_done ({}) is a fine block with nothing in it
    if (!(v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)) bad.push(pack({ options_done: typeof v === 'string' ? { nd: v } : v }));
  }
  bad.push(pack({ options_done: { nd: 'two\nlines' } }), pack({ options_done: { 'not an id!': 'x' } }), pack({ options_done: Object.fromEntries(Array.from({ length: 51 }, (_, i) => ['o' + i, 'x'])) }), pack({ text_dne: 'Did they?' }));
  // names Object.prototype carries, written as JSON text so they are real keys
  const raw = screen(() => {}), protoKeys = ['__proto__', 'constructor', 'prototype'];
  for (const k of protoKeys) {
    bad.push(raw.replace('"options":[', `"text_done":{"${k}":{"polluted":1}},"options":[`));
    bad.push(pack({ text: 'Will they?' }).replace('"text":"Will they?"', `"text":"Will they?","options_done":{"${k}":"x"}`));
  }
  bad.push('{"screens":', '\u0000', '', 'null', '[]', '"text_done"');
  for (const t of bad) {
    let r; assert.doesNotThrow(() => { r = S.check(t); }, t.slice(0, 120));
    assert.equal(r.ok, false, t.slice(0, 120) + ' ... ' + t.slice(-300)); assert.ok(Array.isArray(r.problems) && r.problems.length > 0 && r.problems.every(p => typeof p === 'string'));
  }
  for (const v of [undefined, 42, {}, []]) assert.doesNotThrow(() => S.check(v));
  assert.equal(({}).polluted, undefined); assert.equal(Object.prototype.polluted, undefined);
  // the stored state: a g_data answer of any odd shape never makes a study finished, and never throws
  const fresh = { answers: {}, visits: [] };
  for (const g of [{ id: ['seen'] }, { id: { toString: 'seen' } }, 'seen', { id: 'SEEN' }, null, 7]) {
    let out; assert.doesNotThrow(() => { out = S.cleanState({ answers: { g_data: g }, visits: [] }, fresh); });
    const id = ((out.answers || {}).g_data || {}).id; assert.ok(id === undefined || typeof id === 'string', JSON.stringify(g));
    assert.ok(!['collected', 'seen'].includes(id), JSON.stringify(g));
  }
});
test('S3/S5: g_data unanswered (or of an odd shape) counts as planning: the planned words, and the plan-only screens are asked', { timeout: 120000 }, async () => {
  const p = await page();
  const shown = async (id, g) => { await setAns(p, PLAN_ANS, g); return p.evaluate(id => ({ q: TrialPlayer.shown(id), on: TrialPlayer.shownIds().includes(id) }), id); };
  for (const id of ['o_together', 'o_measures', 'r_aware']) assert.deepEqual((await shown(id)).q, (await shown(id, 'plan')).q, id);
  assert.equal((await shown('r_analyst', 'plan')).on, true);
  // S5 (manager's decision, 26 Nov 2026; first pinned the other way in S3): as on main, nobody skips blinding when
  // the way in marks g_data known without an answer; the finished-study twins stay unasked
  for (const id of ['r_analyst', 's_interim', 'r_codes']) assert.equal((await shown(id)).on, true, id);
  assert.equal((await shown('r_codes_done')).on, false);
  for (const odd of [{}, { id: 'SEEN' }, { id: ['seen'] }]) {
    await setAns(p, { ...PLAN_ANS, g_data: odd }); await p.evaluate(g => { TrialPlayer.state().answers.g_data = g; }, odd);
    assert.deepEqual(await p.evaluate(() => ['r_analyst', 'r_codes', 'r_codes_done'].map(id => TrialPlayer.shownIds().includes(id))), [true, true, false], JSON.stringify(odd));
  }
  assert.ok((await planOf(p, PLAN_ANS)).every(s => !/\b(did|were|was|had|bought)\b/.test(s) || /had \w/.test(s)));
  assert.deepEqual(p.errors, []); await p.close();
});
test('S3: every reader of r_order and r_analyst gives the same meaning in both tenses', { timeout: 120000 }, async () => {
  const ps = await page('psychology'), both = { o_cross: { id: 'both' }, o_differs: { id: 'yes' }, o_given: 'caffeine' };
  const facts = async (order, g) => { await setAns(ps, { ...both, r_order: { id: order } }, g); return ps.evaluate(() => TrialPlayer.outsideFacts().order); };
  for (const o of ['tally', 'me']) for (const g of ['plan', 'collected', 'seen']) assert.equal(await facts(o, g), o, `${o} ${g}`);
  // conduct.js: tally = drawn at random, me = chosen, whatever the tense; ns (offered to a finished study) = not known
  const C = (r) => ps.evaluate(r => window.TrialConduct.facts(r), r);
  for (const plan of [true, false]) {
    assert.equal((await C({ plan, cross: true, order: 'tally' })).alloc, 'random');
    assert.equal((await C({ plan, cross: true, order: 'me' })).alloc, 'chosen');
    assert.equal((await C({ plan, cross: true, order: 'ns' })).alloc, null);
    assert.equal((await C({ plan, analyst: 'codes' })).knew.analyst, 'no');
    assert.equal((await C({ plan, analyst: 'yes' })).knew.analyst, 'yes');
    assert.equal((await C({ plan })).knew.analyst, null);
  }
  // the screen: the stored ids are the same in both tenses (tally, me), and "Not sure" only for a finished study
  const ids = async g => { await setAns(ps, both, g); return ps.evaluate(() => TrialPlayer.shown('r_order').options.map(o => o.id)); };
  assert.deepEqual(await ids('plan'), ['tally', 'me']); assert.deepEqual(await ids('seen'), ['tally', 'me', 'ns']);
  // r_analyst: asked only while planning; its stored ids keep their meaning (codes = did not know)
  const an = async g => { await setAns(ps, both, g); return ps.evaluate(() => TrialPlayer.shownIds().includes('r_analyst')); };
  assert.equal(await an('plan'), true); assert.equal(await an('seen'), false); assert.equal(await an('collected'), false);
  assert.deepEqual(ps.errors, []); await ps.close();
});
test('S3: changing g_data mid-session switches every shown form, both ways, and keeps the answers', { timeout: 200000 }, async () => {
  const p = await page();
  const withPast = Q.screens.filter(q => q.text_done !== undefined || (Array.isArray(q.options) && q.options.some(o => o.label_done !== undefined))).map(q => q.id);
  assert.ok(withPast.length >= 30, withPast.length);
  const snap = () => p.evaluate(ids => Object.fromEntries(ids.map(id => [id, TrialPlayer.shown(id)]).filter(([, v]) => v)), withPast);
  const setG = g => p.evaluate(g => { TrialPlayer.state().answers.g_data = { id: g }; }, g);
  await setAns(p, PLAN_ANS, 'plan'); const plan1 = await snap(), keep = await p.evaluate(() => JSON.stringify(TrialPlayer.state().answers));
  await setG('seen'); const seen = await snap();
  await setG('collected'); assert.deepEqual(await snap(), seen);
  await setG('plan'); assert.deepEqual(await snap(), plan1);
  for (const id of Object.keys(plan1)) { const q = scr(id); if (q.text_done !== undefined && q.text_done !== q.text) assert.notEqual(seen[id].text, plan1[id].text, id); }
  assert.ok(Object.values(seen).every(v => !/\bwill\b/i.test(v.text)), JSON.stringify(Object.entries(seen).filter(([, v]) => /\bwill\b/i.test(v.text)).map(([k]) => k)));
  // the answers are kept as they were (only g_data changes)
  const after1 = JSON.parse(await p.evaluate(() => JSON.stringify(TrialPlayer.state().answers))); assert.deepEqual(after1, JSON.parse(keep));
  // the plan read back after switching to finished: the planned-only answers left over are not read back, and no "will"
  await setG('seen'); const done = await p.evaluate(() => TrialPlayer.parts().plan.map(x => x[0]));
  assert.ok(done.every(pastClean), JSON.stringify(done.filter(s => !pastClean(s))));
  for (const gone of [/^The person measuring /, /^Tally picks at random /, /^You choose which /]) assert.ok(!done.some(s => gone.test(s)), String(gone));
  // the page itself: a screen drawn after the switch is in the new tense; switching back draws the planned one
  await p.evaluate(() => TrialPlayer.goto('o_together')); assert.equal(await p.innerText('#main h1'), 'Did the mice live alone or together?');
  await setG('plan'); await p.evaluate(() => TrialPlayer.goto('o_together')); assert.equal(await p.innerText('#main h1'), 'Will the mice live alone or together?');
  // r_order's "Not sure" (finished only) kept after switching back to planning: drawn with nothing chosen, no error
  const ps = await page('psychology');
  await setAns(ps, { o_cross: { id: 'both' }, o_differs: { id: 'yes' }, r_order: { id: 'ns' } }, 'seen');
  await ps.evaluate(() => { TrialPlayer.state().answers.g_data = { id: 'plan' }; TrialPlayer.goto('r_order'); });
  assert.equal(await ps.locator('#main .ans.on').count(), 0);
  assert.deepEqual(p.errors, []); assert.deepEqual(ps.errors, []); await p.close(); await ps.close();
});

// ---------- S5: r_order "Not sure" in the test choice (choice.js) ----------
test('S5: a finished study whose order is "Not sure": the order is not known, never "not answered" nor "drawn at random by Tally"', async () => {
  const { load } = await import('./load.mjs'); const { C } = load();
  const W = { subjects: 'mice', subject: 'mouse', measure: 'liver weight', holder: 'cage', holders: 'cages' };
  for (const b of [{ differs: 'yes', amounts: 'one', kind: 'number', words: W }, { differs: 'yes', amounts: 'one', kind: 'time', again: 'yes', words: W }]) {
    const x = C.choose({ ...b, cross: 'both', order: 'ns' }), all = x.assumed.concat(x.cautions).join(' ');
    assert.ok(['xover', 'crossovertime'].includes(x.id), x.id);
    assert.doesNotMatch(all, /not answered|drawn at random by Tally/, x.id);
    assert.match(x.cautions.join(' '), /Which mice had it first is not known, so the result cannot rest on a random order/, x.id);
    // unanswered (a plan) and the two answers keep their words
    assert.match(C.choose({ ...b, cross: 'both' }).assumed.join(' '), /not answered; taken as drawn at random by Tally/, x.id);
    assert.match(C.choose({ ...b, cross: 'both', order: 'me' }).cautions.join(' '), /chosen by the trialist/, x.id);
    assert.doesNotMatch(C.choose({ ...b, cross: 'both', order: 'tally' }).assumed.concat(C.choose({ ...b, cross: 'both', order: 'tally' }).cautions).join(' '), /have it first|had it first/, x.id);
  }
});

// ---------- review round 1 (26 Nov 2026): r_order "Not sure" left over after going back to planning ----------
test('R1: r_order "ns" kept after g_data goes back to plan is read by neither outsideFacts nor conductFacts', { timeout: 120000 }, async () => {
  const ps = await page('psychology'), both = { o_cross: { id: 'both' }, o_differs: { id: 'yes' }, r_order: { id: 'ns' } };
  // conductFacts passes its raw facts to TrialConduct.facts; the spy keeps the order it was given
  const read = g => ps.evaluate(g => {
    TrialPlayer.state().answers.g_data = { id: g };
    const CD = window.TrialConduct, f = CD.facts; let seen = 'not called';
    CD.facts = r => { seen = r.order; return f(r); };
    try { TrialPlayer.conductFacts(); } finally { CD.facts = f; }
    return { outside: TrialPlayer.outsideFacts().order, conduct: seen };
  }, g);
  await setAns(ps, both, 'seen');
  assert.deepEqual(await read('seen'), { outside: 'ns', conduct: 'ns' });
  const plan = await read('plan');
  assert.equal(plan.outside, undefined); assert.ok(plan.conduct === undefined || plan.conduct === null, String(plan.conduct));
  assert.deepEqual(await read('collected'), { outside: 'ns', conduct: 'ns' });
  // the two answers offered in both tenses are still read in both
  for (const o of ['tally', 'me']) { await setAns(ps, { ...both, r_order: { id: o } }, 'plan'); assert.deepEqual(await read('plan'), { outside: o, conduct: o }); }
  assert.deepEqual(ps.errors, []); await ps.close();
});
