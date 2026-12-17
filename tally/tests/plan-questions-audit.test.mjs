// Audit and regression tests for Tally Plan question-session pruning, click-to-advance,
// 4 live-trial bug fixes, all 12 pinned packs, and 5 runtime domain overlays (14 Dec 2026).
// Run from tally/: node --test tests/plan-questions-audit.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';

const TALLY = path.resolve(import.meta.dirname, '..');
const ST = path.join(TALLY, 'tools', 'session-tester');
const Q = JSON.parse(fs.readFileSync(path.join(ST, 'questions.json'), 'utf8'));
const PACKS = Object.fromEntries(
  fs.readdirSync(path.join(ST, 'packs')).filter(f => f.endsWith('.json')).sort()
    .map(f => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(ST, 'packs', f), 'utf8'))])
);
const { load: loadEngine } = await import(pathToFileURL(path.join(TALLY, 'engine/results/index.mjs')).href);
const ENGINE_A = await loadEngine();

const PLAN_SKIP = new Set([
  'open_s1', 'open_s2', 'open_s3', 'open_s4',
  'dash_s1', 'dash_s2', 'dash_s3',
  'o_unit', 'o_unitask',
  'o_limit', 'o_limit_big',
  'o_split',
  'o_summary', 'q_summary',
  'r_number',
  's_prep', 's_differ', 's_whenday', 's_settle',
  'r_look', 'r_best', 'r_look2', 'r_look2_no', 'r_register', 'r_ordered',
  'r3_reduce', 'r3_refine',
  'h_concept', 'h_age', 'h_form', 'h_seen',
]);

function loadNeutralPack() {
  const c = vm.createContext({ console, localStorage: { getItem: () => null, setItem: () => {} } });
  c.globalThis = c; c.UI = { el: () => ({}) }; c.TRIAL_PACKS = {};
  c.OSCAIL_FIELD_TREE = JSON.parse(fs.readFileSync(path.join(TALLY, '..', 'shared', 'field-chooser', 'field-tree.json'), 'utf8'));
  for (const f of ['i18n.js', 'field.js']) vm.runInContext(fs.readFileSync(path.join(TALLY, 'source/web', f), 'utf8'), c, { filename: f });
  return JSON.parse(JSON.stringify(c.TallyField.neutral()));
}
const NEUTRAL = loadNeutralPack();

function makeRunner(packId, { planMode = true, answers = {} } = {}) {
  const mem = new Map();
  let domReady = null;
  const fakeEl = () => ({
    innerHTML: '', value: '', textContent: '', hidden: false, disabled: false, dataset: {}, style: {},
    parentNode: { classList: { add() {}, remove() {}, toggle() {} } },
    classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
    setAttribute() {}, getAttribute: () => '',
    querySelector: () => null, querySelectorAll: () => [],
    addEventListener() {}, focus() {}, select() {}, after() {}, appendChild() {}, replaceChildren() {},
    getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  });
  const els = new Map();
  const getEl = sel => { if (!els.has(sel)) els.set(sel, fakeEl()); return els.get(sel); };
  const doc = {
    title: '', hidden: false, activeElement: null, body: fakeEl(),
    querySelector: sel => getEl(sel),
    querySelectorAll: () => [],
    getElementById: id => getEl('#' + id),
    createElement: () => fakeEl(),
    addEventListener(ev, fn) { if (ev === 'DOMContentLoaded') domReady = fn; },
  };
  let saved = JSON.stringify({ visits: [], pack: packId, at: 1, answers: JSON.parse(JSON.stringify(answers)), history: [], notes: {}, rec: {}, sus: {}, known: [] });
  const packsAll = Object.assign({ neutral: JSON.parse(JSON.stringify(NEUTRAL)) }, JSON.parse(JSON.stringify(PACKS)));
  const ctx = {
    console, setTimeout, clearTimeout, URLSearchParams, Map, Set, Date, Math, Number, String, Array, Object, JSON, RegExp, Error, Promise,
    document: doc,
    location: { search: '', hash: '' },
    localStorage: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) },
    addEventListener() {}, scrollTo() {},
    TallyEngineA: ENGINE_A,
    TrialBlockerWords: JSON.parse(fs.readFileSync(path.join(ST, 'blockers-words.json'), 'utf8')),
    TRIAL_QUESTIONS: JSON.parse(JSON.stringify(Q)),
    TRIAL_PACKS: packsAll,
    TRIAL_HOST: {
      load: () => saved,
      save: st => { saved = JSON.stringify(st); },
      autoAdvance: () => planMode,
      inlineUnits: () => planMode,
      foldPower: () => planMode,
      compactAbout: () => planMode,
      pruneRedundant: () => planMode,
      unsureFirst: () => false,
      richGiven: () => planMode,
      skip: id => {
        if (id === 'r3_one') return true;
        if (!planMode) return false;
        if (PLAN_SKIP.has(id)) return true;
        if (id === 'o_line') {
          const s = ctx.TrialPlayer && ctx.TrialPlayer.state && ctx.TrialPlayer.state();
          if (s && s.pack === 'neutral' && !(s.answers && s.answers.n_domain && s.answers.n_domain.id)) return true;
        }
        return false;
      },
    },
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of [
    path.join(TALLY, 'source/web/stats.js'),
    ...['session.js', 'choice.js', 'observed.js', 'numbers.js', 'dummy.js', 'sexgender.js', 'scope.js', 'strata.js', 'analyse.js', 'conduct.js', 'power.js', 'prompts.js', 'engine.js'].map(x => path.join(ST, x))
  ]) {
    vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
  }
  if (domReady) domReady();
  return ctx;
}

function walkStudy(study) {
  const ctx = makeRunner(study.pack, { planMode: true });
  const TP = ctx.TrialPlayer, st = TP.state(), flow = TP.flow();
  const seen = [];
  // Account for n_kind + pack pick (plants auto-loads with 1 click on n_kind; others take 2 clicks: n_kind + pack pick)
  let totalClicks = study.autoPack ? 1 : 2;
  const kindScreens = study.autoPack ? 1 : 2;
  const endIdx = flow.indexOf('end');
  const scrById = new Map(Q.screens.map(s => [s.id, s]));
  let guard = 0;

  while (st.at < endIdx && guard++ < 150) {
    const fid = flow[st.at];
    const shownIds = TP.shownIds();
    if (!shownIds.includes(fid)) { st.at++; continue; }
    const base = fid.replace(/_\d+$/, '');
    const scr = scrById.get(base) || { id: fid, type: fid.startsWith('dash_') ? 'dash' : 'other' };
    seen.push(fid);

    const ans = study.answers[fid];
    if (ans !== undefined) {
      st.answers[fid] = JSON.parse(JSON.stringify(ans));
      if (fid === 's_prep_who' && ans.id) {
        st.answers.s_prep = { id: ans.id === 'ready' ? 'no' : ans.id === 'nd' ? 'nd' : 'yes' };
      }
    }

    // Count realistic user clicks with autoAdvance enabled:
    // - plain single-choice option (no typein): 1 click (click-to-advance)
    // - single-choice option with typein: 2 clicks (tap option + type + Next)
    // - picture / summary / nod / number_can_do: 1 click (Continue/Correct auto-advances)
    // - multi with sole none/any: 1 click; otherwise N selections + 1 Next
    // - text: 1 click (Next after typing); number: 1 (if 1 unit or no units) or 2 (pick unit + Next)
    // - form (o_about): count non-empty pills clicked + 1 Next
    // - names (o_people): 1 click on "Just me" (auto-advances)
    let clicks = 1;
    if (scr.type === 'choice') {
      const sh = TP.shown(fid);
      const picked = sh && ans && sh.options.find(o => o.id === ans.id);
      clicks = picked && picked.typein ? 2 : 1;
    } else if (scr.type === 'multi') {
      const ids = (ans && ans.ids) || [];
      if (fid !== 'o_measures' && ids.length === 1 && ['none', 'any'].includes(ids[0]) && !(ans && ans.text)) clicks = 1;
      else clicks = ids.length + 1;
    } else if (scr.type === 'number') {
      clicks = (ans && ans.unit && fid === 'o_length') ? 2 : (ans && ans.unit && fid === 'r_smallest') ? 2 : 1;
    } else if (scr.type === 'form') {
      clicks = 1 + (ans && ans.related ? 1 : 0) + (ans && ans.related_known ? 1 : 0);
    } else if (scr.type === 'picture' || scr.type === 'summary' || scr.type === 'nod' || scr.type === 'number_can_do') {
      clicks = 1;
    } else if (scr.type === 'names') {
      clicks = ans && (ans.none || ans.later) ? 1 : 2;
    }
    totalClicks += clicks;

    let nxt = st.at + 1;
    const afterShown = new Set(TP.shownIds());
    while (nxt < endIdx && !afterShown.has(flow[nxt])) nxt++;
    st.history.push(st.at);
    st.at = nxt;
  }

  const facts = TP.outsideFacts();
  const choice = ctx.TrialChoice.choose(facts);
  return {
    screens: seen.length + kindScreens,
    clicks: totalClicks,
    seen,
    choice,
    facts,
    design: TP.design(),
    inferredLoss: TP.inferredLoss(),
  };
}

const STUDIES = [
  {
    name: 'Study 1: Mice feeding (3 groups, 18F+18M, 12 cages, BW g, baseline)',
    pack: 'mice', autoPack: false,
    baselineScreens: 84, baselineClicks: 160, expectedTest: 'additive',
    answers: {
      g_data: { id: 'plan' }, o_live: { id: 'measure' }, o_sex: { id: 'both' }, o_line: { ids: ['l0'] },
      o_source: { id: 'buy' }, o_measures: { ids: ['bw'] }, o_differs: { id: 'yes' }, o_form: { id: 'mixed' },
      o_given: 'Supplement X', o_usual: { id: 'veh' }, o_amounts: { id: 'amounts', text: 'Low_Dose, High_Dose' },
      o_elig: { ids: ['age', 'healthy'] }, o_age_set: { id: 'a35' },
      o_length: { v: '8', unit: 'weeks' }, o_when: { id: 'startend' },
      q_allow: { ids: ['none'] }, q_second: { id: 'no' }, q_sex: { id: 'allow' }, q_trend: { id: 'each' }, q_dir: { id: 'either' },
      o_together: { id: 'together' }, o_per_holder: { v: '3' }, o_reach: { id: 'shared' }, s_groupmeas: { id: 'each' },
      s_place: { id: 'one' }, s_runs: { id: 'one' }, s_delivery: { id: 'one' }, s_start: { id: 'same' },
      o_who: { id: 'me' }, s_interim: { id: 'no' }, o_earlier: { id: 'no' },
      o_about: { n: '36', nf: '18', nm: '18', related: 'several', related_known: 'unknown' },
      r_smallest: { v: '2', unit: 'g' }, s_drop: { id: 'none' }, s_picture: { id: 'right' },
      s_prep_who: { id: 'me' }, s_lot: { id: 'once' }, s_giver: { id: 'me' },
      s_mday: { id: 'same' }, s_mtime: { id: 'same' }, s_mplace: { id: 'one' }, s_morder: { id: 'tally' },
      r_pick: { id: 'tally' }, r_conceal: { id: 'no' }, r_codes: { id: 'codes' }, r_carers: { id: 'codes' },
      r_analyst: { id: 'no' }, r_leave: { id: 'weight', text: '20%' }, r_removed: { id: 'kill' },
      r_removed_data: { id: 'keep' }, s_checks: { id: 'daily' }, r_other_excl: { ids: ['none'] },
      o_people: { names: [], none: true, later: false },
    },
  },
  {
    name: 'Study 2: Silkworm 5th instar daily growth (F vs M, daily 8d, boxes)',
    pack: 'silkworms', autoPack: false,
    baselineScreens: 46, baselineClicks: 83, expectedTest: 'pairedt',
    answers: {
      g_data: { id: 'plan' }, o_sex: { id: 'both' }, o_line: { ids: ['l2'] }, o_source: { id: 'have' },
      o_measures: { ids: ['lw'] }, o_differs: { id: 'no' }, o_elig: { ids: ['any'] },
      q_aim: { id: 'groups' }, n_groups: { id: 'sex' },
      o_length: { v: '8', unit: 'days' }, o_when: { id: 'daily' }, q_course: { id: 'speed' },
      o_together: { id: 'together' }, o_per_holder: { v: '20' }, s_groupmeas: { id: 'each' },
      s_place: { id: 'one' }, s_runs: { id: 'one' }, o_who: { id: 'me' },
      s_interim: { id: 'no' }, o_earlier: { id: 'no' },
      o_about: { n: '120', nf: '60', nm: '60', related: 'several', related_known: 'known' },
      r_smallest: { v: '0.5', unit: 'g' }, s_drop: { id: 'none' }, s_picture: { id: 'right' },
      r_codes: { id: 'yes' }, r_analyst: { id: 'no' }, r_other_excl: { ids: ['none'] },
      o_people: { names: [], none: true, later: false },
    },
  },
  {
    name: 'Study 3: Cell culture treatment (wells/plates, 3 runs, viability %)',
    pack: 'cells', autoPack: false,
    baselineScreens: 65, baselineClicks: 118, expectedTest: 'additive',
    answers: {
      g_data: { id: 'plan' }, o_donor_sex: { id: 'f' }, o_line: { ids: ['l0'] }, o_source: { id: 'have' },
      o_measures: { ids: ['viab'] }, o_differs: { id: 'yes' }, o_form: { id: 'drug' },
      o_given: 'Drug A', o_vehicle: { id: 'water' }, o_usual: { id: 'veh' }, o_amounts: { id: 'one' },
      o_elig: { ids: ['healthy'] }, o_length: { v: '48', unit: 'hours' }, o_when: { id: 'end' },
      q_allow: { ids: ['none'] }, q_second: { id: 'no' }, q_dir: { id: 'either' }, q_purpose: { id: 'difference' },
      o_per_holder: { v: '6' }, o_reach: { id: 'shared' }, s_groupmeas: { id: 'each' }, s_place: { id: 'one' },
      s_runs: { id: 'more', text: '3' }, o_who: { id: 'me' }, s_interim: { id: 'no' }, o_earlier: { id: 'no' },
      o_about: { n: '36' }, r_smallest: { v: '15', unit: '%' }, s_drop: { id: 'none' }, s_picture: { id: 'right' },
      s_prep_who: { id: 'me' }, s_lot: { id: 'once' }, s_giver: { id: 'me' },
      s_mday: { id: 'same' }, s_mtime: { id: 'same' }, s_mplace: { id: 'one' }, s_morder: { id: 'tally' },
      r_pick: { id: 'tally' }, r_conceal: { id: 'no' }, r_codes: { id: 'codes' }, r_analyst: { id: 'no' },
      r_other_excl: { ids: ['none'] }, o_people: { names: [], none: true, later: false },
    },
  },
  {
    name: 'Study 4: Psychology questionnaire (online, 80 participants, score, 2 groups)',
    pack: 'psychology', autoPack: false,
    baselineScreens: 70, baselineClicks: 129, expectedTest: 'additive',
    answers: {
      g_data: { id: 'plan' }, o_sex: { id: 'both' }, o_source: { id: 'online' }, o_chosen: { id: 'invite' },
      o_measures: { ids: ['total'] }, o_differs: { id: 'yes' }, o_form: { id: 'cond' },
      o_given: 'Mindfulness task', o_usual: { id: 'u0' }, o_amounts: { id: 'one' }, o_cross: { id: 'one' },
      o_elig: { ids: ['any'] }, o_when: { id: 'end' },
      q_allow: { ids: ['none'] }, q_second: { id: 'no' }, q_sex: { id: 'allow' }, q_dir: { id: 'either' }, q_purpose: { id: 'difference' },
      o_together: { id: 'alone' }, s_place: { id: 'one' }, s_runs: { id: 'one' }, s_start: { id: 'several', text: '14' },
      o_who: { id: 'self_online' }, s_interim: { id: 'no' }, o_earlier: { id: 'no' },
      o_about: { n: '80', nf: '40', nm: '40' }, r_smallest: { v: '5', unit: 'points' },
      s_drop: { id: 'some', text: '8' }, s_picture: { id: 'right' },
      s_prep_who: { id: 'ready' }, s_batch: { id: 'one' }, s_giver: { id: 'me' },
      r_pick: { id: 'tally' }, r_conceal: { id: 'no' }, r_aware: { id: 'no' }, r_analyst: { id: 'no' },
      r_other_excl: { ids: ['none'] }, o_ethics: { id: 'yes' }, o_people: { names: [], none: true, later: false },
    },
  },
  {
    name: 'Study 5: Plant growth-chamber (48 pots, 4 blocks, height cm, fertiliser)',
    pack: 'plants', autoPack: true,
    baselineScreens: 64, baselineClicks: 119, expectedTest: 'additive',
    answers: {
      g_data: { id: 'plan' }, o_line: { ids: ['l0'] }, o_source: { id: 'have' },
      o_measures: { ids: ['ht'] }, o_differs: { id: 'yes' }, o_form: { id: 'feed' },
      o_given: 'Nitrogen fertiliser', o_usual: { id: 'u0' }, o_amounts: { id: 'one' },
      o_elig: { ids: ['any'] }, o_length: { v: '6', unit: 'weeks' }, o_when: { id: 'end' },
      q_allow: { ids: ['none'] }, q_second: { id: 'no' }, q_dir: { id: 'either' }, q_purpose: { id: 'difference' },
      o_together: { id: 'alone' }, s_place: { id: 'more' }, s_runs: { id: 'one' }, s_start: { id: 'same' },
      o_who: { id: 'me' }, s_interim: { id: 'no' }, o_earlier: { id: 'no' },
      o_about: { n: '48' }, r_smallest: { v: '4', unit: 'cm' }, s_drop: { id: 'none' }, s_picture: { id: 'right' },
      s_prep_who: { id: 'me' }, s_lot: { id: 'once' }, s_giver: { id: 'me' },
      s_mday: { id: 'same' }, s_mtime: { id: 'same' }, s_mplace: { id: 'one' }, s_morder: { id: 'tally' },
      r_pick: { id: 'tally' }, r_conceal: { id: 'no' }, r_codes: { id: 'codes' }, r_analyst: { id: 'no' },
      r_other_excl: { ids: ['none'] }, o_people: { names: [], none: true, later: false },
    },
  },
];

for (const s of STUDIES) {
  test(`5-study trace: ${s.name} cuts clicks by >= 50% and preserves statistical routing`, () => {
    const r = walkStudy(s);
    const clickCutPct = Math.round(100 * (1 - r.clicks / s.baselineClicks));
    const screenCutPct = Math.round(100 * (1 - r.screens / s.baselineScreens));
    assert.ok(clickCutPct >= 50, `expected >= 50% click reduction, got ${clickCutPct}% (${s.baselineClicks} -> ${r.clicks})`);
    assert.ok(screenCutPct >= 25, `expected >= 25% screen reduction, got ${screenCutPct}% (${s.baselineScreens} -> ${r.screens})`);
    assert.equal(r.choice.id, s.expectedTest, `routed test: ${JSON.stringify(r.choice)}`);
    assert.deepEqual(JSON.parse(JSON.stringify(r.facts.open)), [], `no open required facts: ${JSON.stringify(r.facts.open)}`);
  });
}

test('Study 1 Mice: s_holders inferred from o_per_holder=3 + n=36 -> H=12; q_aim, q_zero, q_course, q_purpose, o_split skipped', () => {
  const r = walkStudy(STUDIES[0]);
  assert.equal(r.design.H, 12);
  assert.equal(r.design.Hassumed, false);
  for (const cut of ['q_aim', 'q_zero', 'q_zero_what', 'q_course', 'q_purpose', 'o_split', 's_holders', 's_amount', 's_prep', 'o_unit_0', 'o_limit', 'o_summary', 'q_summary', 'r_number']) {
    assert.equal(r.seen.includes(cut), false, `${cut} should be skipped`);
  }
  assert.equal(r.facts.course, 'last');
  assert.equal(r.facts.scale, 'raw');
});

test('Study 4 Psychology online: s_mday/s_mtime/s_mplace/s_morder/r_codes skipped and s_loss inferred as 10% from 8/80', () => {
  const r = walkStudy(STUDIES[3]);
  for (const cut of ['s_mday', 's_mtime', 's_mplace', 's_morder', 'r_codes', 'h_concept', 'h_age', 'h_form', 's_loss']) {
    assert.equal(r.seen.includes(cut), false, `${cut} should be skipped`);
  }
  assert.deepEqual(JSON.parse(JSON.stringify(r.inferredLoss)), { v: '10' });
});

test('Bug 1 (o_usual): comparator option works across all 12 packs with low-vs-high note and preserves option IDs', () => {
  for (const packId of Object.keys(PACKS)) {
    const ctx = makeRunner(packId, { planMode: true, answers: { g_data: { id: 'plan' }, o_differs: { id: 'yes' }, o_form: { id: PACKS[packId].given_forms[0].id }, o_given: 'Treatment X' } });
    const sh = ctx.TrialPlayer.shown('o_usual');
    if (!(PACKS[packId].overrides && PACKS[packId].overrides.o_usual && PACKS[packId].overrides.o_usual.text)) {
      assert.equal(sh.text, `What do the comparison ${ctx.TrialPlayer.fill('{subjects}')} get?`, packId);
    }
    const comp = sh.options.find(o => o.typein);
    assert.ok(comp, `${packId}: comparator typein option present`);
    assert.match(comp.label, /different level, dose, or comparator/i);
    assert.match(comp.id, /^u\d+$/);
    // Picking comparator sets noneSide = false
    ctx.TrialPlayer.state().answers.o_usual = { id: comp.id, text: 'Low sugar' };
    assert.equal(ctx.TrialPlayer.outsideFacts().noneSide, false, `${packId}: noneSide false for comparator`);
  }
});

test('Bug 3 (unit autocomplete): 1-char trigger returns friendly labels matching Datasheet units', () => {
  const ctx = makeRunner('mice', { planMode: true });
  const sg = ctx.TrialPlayer.suggestions('unit', 'g');
  assert.ok(sg.length >= 1 && sg[0].val === 'g' && sg[0].label === 'grams (g)', JSON.stringify(sg));
  const sm = ctx.TrialPlayer.suggestions('unit', 'm');
  assert.ok(sm.some(x => x.val === 'mg') && sm.some(x => x.val === 'mL'), JSON.stringify(sm));
  const sp = ctx.TrialPlayer.suggestions('unit', '%');
  assert.ok(sp[0].val === '%' && /percent/i.test(sp[0].label), JSON.stringify(sp));
  const sd = ctx.TrialPlayer.suggestions('unit', 'd');
  assert.ok(sd.some(x => x.val === 'days'), JSON.stringify(sd));
  const sw = ctx.TrialPlayer.suggestions('unit', 'w');
  assert.ok(sw.some(x => x.val === 'weeks'), JSON.stringify(sw));
  const sf = ctx.TrialPlayer.suggestions('unit', '');
  assert.ok(sf.length >= 4, 'focus shows pack and common units');
});

test('Bug 4 (runtime domains & species leaks): all 5 overlays work cleanly and human packs show year bands (not fly days)', () => {
  for (const [dom, expectWord] of [
    ['business', 'customers'],
    ['social', 'participants'],
    ['engineering', 'parts'],
    ['ecology', 'organisms'],
    ['microbes', 'cultures'],
  ]) {
    const ctx = makeRunner('neutral', { planMode: true, answers: { g_data: { id: 'plan' }, n_domain: { id: dom } } });
    assert.equal(ctx.TrialPlayer.fill('{subjects}'), expectWord, dom);
    assert.equal(ctx.TrialPlayer.about().pack.words.subjects, expectWord, dom);
  }
  // No fly days in human or mouse packs
  for (const [packId, expectedFirst] of [
    ['mice', '4 to 6 weeks'],
    ['education', '5 to 11 years'],
    ['medicine', '18 to 40 years'],
    ['sports', '18 to 40 years'],
    ['psychology', '18 to 40 years'],
  ]) {
    const ctx = makeRunner(packId, { planMode: true, answers: { g_data: { id: 'plan' }, o_elig: { ids: ['age'] } } });
    const sh = ctx.TrialPlayer.shown('o_age_set');
    assert.equal(sh.options[0].label, expectedFirst, `${packId} age band`);
    assert.equal(sh.options.some(o => /days/.test(o.label)), false, `${packId} has no fly days leak`);
  }
  // No "fed from" leak in s_lot2
  const chem = makeRunner('chemistry', { planMode: true, answers: { g_data: { id: 'plan' }, o_differs: { id: 'yes' }, o_given: 'Catalyst A' } });
  assert.equal(/fed from/i.test(chem.TrialPlayer.shown('s_lot2').text), false);
  // Silkworms has native sexes: true
  const silk = makeRunner('silkworms', { planMode: true, answers: { g_data: { id: 'plan' } } });
  assert.ok(silk.TrialPlayer.shownIds().includes('o_sex'), 'silkworms asks o_sex');
  // Bare neutral skips generic "The first kind" o_line
  const bare = makeRunner('neutral', { planMode: true, answers: { g_data: { id: 'plan' }, n_kind: { id: 'else' } } });
  assert.equal(bare.TrialPlayer.shownIds().includes('o_line'), false, 'bare neutral skips o_line');
});

test('Scale inference safety: q_zero is STILL asked for ambiguous/skewed/typed measures (never guesses from raw unit strings)', () => {
  // cells:expr (gene expression fold change) -> q_zero MUST be asked
  const cells = makeRunner('cells', { planMode: true, answers: { g_data: { id: 'plan' }, o_measures: { ids: ['expr'] }, o_differs: { id: 'yes' }, o_given: 'Drug A' } });
  assert.ok(cells.TrialPlayer.shownIds().includes('q_zero'), 'cells:expr asks q_zero');
  // mice:glu (blood glucose) -> q_zero MUST be asked
  const glu = makeRunner('mice', { planMode: true, answers: { g_data: { id: 'plan' }, o_measures: { ids: ['glu'] }, o_differs: { id: 'yes' }, o_given: 'Drug A' } });
  assert.ok(glu.TrialPlayer.shownIds().includes('q_zero'), 'mice:glu asks q_zero');
  // Typed measure with unit "g" -> q_zero MUST STILL be asked (never inferred from unit string)
  const typed = makeRunner('mice', { planMode: true, answers: { g_data: { id: 'plan' }, o_measures: { ids: [], text: 'Cytokine level' }, o_unitask_0: { id: 'unit', text: 'g' }, o_kind: { id: 'number' }, o_differs: { id: 'yes' }, o_given: 'Drug A' } });
  assert.ok(typed.TrialPlayer.shownIds().includes('q_zero'), 'typed measure asks q_zero');
});

test('s_prep folded into s_prep_who routes ready -> s_batch and me -> s_lot cleanly', () => {
  const c1 = makeRunner('mice', { planMode: true, answers: { g_data: { id: 'plan' }, o_differs: { id: 'yes' }, o_form: { id: 'mixed' }, o_given: 'Diet X', s_prep_who: { id: 'ready' }, s_prep: { id: 'no' } } });
  assert.ok(c1.TrialPlayer.shownIds().includes('s_batch'));
  assert.equal(c1.TrialPlayer.shownIds().includes('s_lot'), false);
  const c2 = makeRunner('mice', { planMode: true, answers: { g_data: { id: 'plan' }, o_differs: { id: 'yes' }, o_form: { id: 'mixed' }, o_given: 'Diet X', s_prep_who: { id: 'me' }, s_prep: { id: 'yes' } } });
  assert.ok(c2.TrialPlayer.shownIds().includes('s_lot'));
  assert.equal(c2.TrialPlayer.shownIds().includes('s_batch'), false);
});

test('dash_s1..3 safety: skipped when all required answers are settled, but SHOWN (holdScreen) when required screen is open', () => {
  const open = makeRunner('mice', { planMode: true, answers: { g_data: { id: 'plan' }, o_measures: { ids: ['bw'] }, o_differs: { id: 'yes' }, o_given: 'Diet X', o_amounts: { id: 'nd' } } });
  assert.ok(open.TrialPlayer.shownIds().includes('dash_s1'), 'dash_s1 shows when required o_amounts is open');
  const closed = makeRunner('mice', { planMode: true, answers: { g_data: { id: 'plan' }, o_measures: { ids: ['bw'] }, o_differs: { id: 'yes' }, o_given: 'Diet X', o_amounts: { id: 'one' } } });
  assert.equal(closed.TrialPlayer.shownIds().includes('dash_s1'), false, 'dash_s1 skipped when all s1 required answers are settled');
});

test('Unsure-at-end display: "Don\'t know" / "Not sure" renders cleanly at the end of every list while preserving recommendations', () => {
  const ctx = makeRunner('mice', { planMode: true, answers: { g_data: { id: 'plan' }, o_differs: { id: 'yes' }, o_form: { id: 'mixed' }, o_given: 'Supplement X' } });
  const flow = ctx.TrialPlayer.flow();
  ctx.TrialPlayer.state().rec.o_usual = true;
  ctx.TrialPlayer.state().at = flow.indexOf('o_usual');
  ctx.TrialPlayer.redraw();
  const mainHtml = ctx.document.getElementById('main').innerHTML;
  const optIds = [...mainHtml.matchAll(/data-opt="([^"]+)"/g)].map(m => m[1]);
  assert.ok(optIds.length >= 2, 'rendered options exist');
  const sh = ctx.TrialPlayer.shown('o_usual');
  const lastMeta = sh.options.find(o => o.id === optIds[optIds.length - 1]);
  assert.match(lastMeta.label, /don.?t know|not sure/i, `last rendered option should be unsure, got: ${lastMeta.label}`);
  // Logical recommendation (#0) stays on the real first comparator (veh)
  assert.match(mainHtml, /data-opt="veh"[^>]*><span class="ans-main">[^<]*<span class="tag">Recommended<\/span>/, 'recommendation preserves real first comparator');
  // Text screen (o_given) places Not sure button below #t-in
  ctx.TrialPlayer.state().at = flow.indexOf('o_given');
  ctx.TrialPlayer.redraw();
  const gHtml = ctx.document.getElementById('main').innerHTML;
  assert.ok(gHtml.indexOf('id="t-in"') < gHtml.indexOf('data-nd="1"'), 'o_given puts text box before Not sure');
});

test('Rich upstream o_given contrast adapts wording to o_form as compact single-row select and tailors o_usual + noneSide', () => {
  const ctx = makeRunner('mice', { planMode: true, answers: { g_data: { id: 'plan' }, o_differs: { id: 'yes' }, o_form: { id: 'mixed' }, o_given: 'Sugar' } });
  const flow = ctx.TrialPlayer.flow();
  ctx.TrialPlayer.state().at = flow.indexOf('o_given');
  ctx.TrialPlayer.redraw();
  const gHtml = ctx.document.getElementById('main').innerHTML;
  assert.match(gHtml, /feeding or changing in the diet/i, 'diet-adapted o_given heading');
  assert.match(gHtml, /data-contrast-sel="1"/, 'compact single-row contrast select rendered on o_given');
  assert.match(gHtml, /<option value="level"/, 'level option present in contrast select');

  // Selecting level contrast (more vs less) adapts o_usual and sets noneSide = false
  ctx.TrialPlayer.state().answers.o_contrast = { id: 'level' };
  const shLevel = ctx.TrialPlayer.shown('o_usual');
  assert.match(shLevel.text, /what level of sugar/i);
  assert.equal(shLevel.options[0].id, 'u_level');
  ctx.TrialPlayer.state().answers.o_usual = { id: 'u_level', text: 'Low sugar' };
  assert.equal(ctx.TrialPlayer.outsideFacts().noneSide, false, 'level contrast sets noneSide false');

  // Selecting remove contrast offers "usual complete version, with {given} included" and sets noneSide = false
  ctx.TrialPlayer.state().answers.o_contrast = { id: 'remove' };
  const shRem = ctx.TrialPlayer.shown('o_usual');
  assert.match(shRem.text, /comparison mice keep/i);
  assert.equal(shRem.options[0].id, 'u_keep');
  ctx.TrialPlayer.state().answers.o_usual = { id: 'u_keep' };
  assert.equal(ctx.TrialPlayer.outsideFacts().noneSide, false, 'remove contrast sets noneSide false');
});

test('Standardized s_picture diagram renders 12 cages in a balanced 4x3 grid across 3 treatment arms', () => {
  const s1 = STUDIES[0];
  const ctx = makeRunner(s1.pack, { planMode: true, answers: s1.answers });
  const flow = ctx.TrialPlayer.flow();
  ctx.TrialPlayer.state().at = flow.indexOf('s_picture');
  ctx.TrialPlayer.redraw();
  const html = ctx.document.getElementById('main').innerHTML;
  assert.match(html, /class="pic pic-grid" style="--cols:4"/, '12 cages / 3 groups -> 4-column grid');
  assert.equal((html.match(/class="box card /g) || []).length, 12, '12 uniform cage cards');
  assert.equal((html.match(/class="box card ba0"/g) || []).length, 4, '4 cages in arm 0');
  assert.equal((html.match(/class="box card ba1"/g) || []).length, 4, '4 cages in arm 1');
  assert.equal((html.match(/class="box card ba2"/g) || []).length, 4, '4 cages in arm 2');
  assert.match(html, /class="k a0"/); assert.match(html, /class="k a1"/); assert.match(html, /class="k a2"/);
  assert.match(html, /Low_Dose/); assert.match(html, /High_Dose/);
  assert.match(html, /With 4 cages in each of your 3 groups \(12 cages, 36 mice in all\)/, '3-group power reflects 4 cages per group and total mice');
  assert.match(html, /<figure class="study-fig">/, 's_picture renders a framed figure card');
});

test('Part 4 live-trial fixes: inline units inside o_measures, dynamic o_given contrast, q_allow/q_sex/o_earlier/s_picture/r_leave/r_other_excl/r_excl_link and universal (i)', () => {
  // 1. Inline unit renders right inside the selected o_measures row (not a bottom panel)
  const ctx = makeRunner('mice', {
    planMode: true,
    answers: {
      g_data: { id: 'plan' }, o_sex: { id: 'both' }, o_measures: { ids: ['bw'] },
      o_differs: { id: 'yes' }, o_form: { id: 'mixed' }, o_when: { id: 'startend' }, o_elig: { ids: ['age'] },
    },
  });
  const flow = ctx.TrialPlayer.flow();
  ctx.TrialPlayer.state().at = flow.indexOf('o_measures');
  ctx.TrialPlayer.redraw();
  const measHtml = ctx.document.getElementById('main').innerHTML;
  assert.match(measHtml, /class="ans has-inline-unit[^"]*" data-opt="bw"/, 'selected Body weight has inline unit inside its row');
  assert.match(measHtml, /data-munit-i="0"/, 'inline unit input rendered inside row');
  assert.equal(/id="o-meas-units"/.test(measHtml), false, 'old bottom unit bar removed');

  // 2. o_given hides contrast until user types a substance, then builds diet-specific question naming it
  ctx.TrialPlayer.state().at = flow.indexOf('o_given');
  ctx.TrialPlayer.redraw();
  const gEmpty = ctx.document.getElementById('main').innerHTML;
  assert.match(gEmpty, /id="o-contrast-wrap" hidden/, 'contrast hidden before user types o_given');
  ctx.TrialPlayer.state().answers.o_given = 'Sugar';
  ctx.TrialPlayer.redraw();
  const gSugar = ctx.document.getElementById('main').innerHTML;
  assert.match(gSugar, /How will Sugar differ across groups\?/i, 'diet-context contrast question built from Sugar');

  // 3. o_amounts offers "One quantity of Sugar" with optional inline input
  const shAmt = ctx.TrialPlayer.shown('o_amounts');
  assert.match(shAmt.options.find(o => o.id === 'one').label, /One quantity of Sugar/i);
  assert.ok(shAmt.options.find(o => o.id === 'one').typein, 'one quantity has optional typein');

  // 4. q_allow acknowledges starting body weight already captured and hides duplicate start option (without third-person "Tally")
  const shAllow = ctx.TrialPlayer.shown('q_allow');
  assert.match(shAllow.text, /Starting body weight is already included/i);
  assert.equal(/\bTally\b/.test(shAllow.text), false, 'q_allow avoids third-person Tally');

  // 4b. o_line uses full grammatical question and offers Wild-type + Mutant boxes for GM line
  ctx.TrialPlayer.state().answers.o_line = { ids: ['l2', 'l3'], wt: 'CD-1', mutant: 'Apoe-/-' };
  ctx.TrialPlayer.state().at = flow.indexOf('o_line');
  ctx.TrialPlayer.redraw();
  const lineHtml = ctx.document.getElementById('main').innerHTML;
  assert.match(lineHtml, /Which strain or line of mice will you use\?/i, 'full grammatical o_line question');
  assert.match(lineHtml, /data-gm="wt"/, 'wild-type background input rendered');
  assert.match(lineHtml, /data-gm="mutant"/, 'mutant line name input rendered');

  // 5. q_sex uses plain wording and "No extra mice needed" / "Needs about four times as many mice"
  ctx.TrialPlayer.state().at = flow.indexOf('q_sex');
  ctx.TrialPlayer.redraw();
  const sexHtml = ctx.document.getElementById('main').innerHTML;
  assert.match(sexHtml, /No extra mice needed/i);
  assert.match(sexHtml, /four times as many mice/i);

  // 6. o_earlier -> s_e_mean (paper badge) -> s_e_pm ("reported error") -> o_about (planned study badge, no dead related_known)
  ctx.TrialPlayer.state().answers.o_earlier = { id: 'paper' };
  ctx.TrialPlayer.state().at = flow.indexOf('s_e_mean');
  ctx.TrialPlayer.redraw();
  const emHtml = ctx.document.getElementById('main').innerHTML;
  assert.match(emHtml, /From earlier published paper/);
  assert.match(emHtml, /In that published paper, what was the average body weight\?/i);
  ctx.TrialPlayer.state().at = flow.indexOf('s_e_pm');
  ctx.TrialPlayer.redraw();
  assert.match(ctx.document.getElementById('main').innerHTML, /reported error/i);
  ctx.TrialPlayer.state().answers.o_about = { n: '36', nf: '18', nm: '18', related: 'several' };
  ctx.TrialPlayer.state().at = flow.indexOf('o_about');
  ctx.TrialPlayer.redraw();
  const abHtml = ctx.document.getElementById('main').innerHTML;
  assert.match(abHtml, /Now for your planned study/);
  assert.equal(/data-fpill="related_known"/.test(abHtml), false, 'dead jumping related_known sub-question removed on o_about');

  // 7. s_picture with published paper SD 0.6, mean 16.7, n=6, 5% smallest change, 36 mice (12 cages of 3):
  //    shows Sugar vs control vocabulary, % + g together, low-power risk, clear cage x mouse math, and 3Rs tip
  Object.assign(ctx.TrialPlayer.state().answers, {
    o_usual: { id: 'veh' }, o_amounts: { id: 'one' }, o_together: { id: 'together' }, o_per_holder: { v: '3' },
    o_reach: { id: 'shared' }, s_groupmeas: { id: 'each' }, s_e_mean: { v: '16.7', unit: 'g' },
    s_e_pm: { v: '0.6', unit: 'g' }, s_e_pmkind: { id: 'sd' }, s_e_n: { v: '6' },
    o_about: { n: '36', nf: '18', nm: '18' }, r_smallest: { v: '5', unit: '%' },
  });
  ctx.TrialPlayer.state().at = flow.indexOf('s_picture');
  ctx.TrialPlayer.redraw();
  const picHtml = ctx.document.getElementById('main').innerHTML;
  assert.match(picHtml, /With 6 cages on Sugar and 6 on the same food, without Sugar \(12 cages, 36 mice in all\)/i);
  assert.match(picHtml, /0\.835 g \(5% of 16\.7 g\)/i, 'shows both unit and percent of baseline');
  assert.match(picHtml, /chance of missing a real difference/i, 'explicit low-power implication');
  assert.match(picHtml, /cages x 3 mice =/i, 'shows unmistakable cage x mice arithmetic');
  assert.match(picHtml, /within local welfare guidelines on group size and sex/i, 'power tip respects local welfare rules without prescribing 2 per cage');

  // 8. Positive conversational Handling & Blinding + universal (i) button + consistent r_carers blinded option
  for (const [qid, expectRe] of [
    ['s_morder', /Before you start measuring body weight, would you like a random measuring order generated for you\?/i],
    ['r_pick', /Would you like cages randomly assigned to receive Sugar\?/i],
    ['r_conceal', /When setting up the mice, will the person assigning them know in advance/i],
    ['r_codes', /When measuring body weight, will the people taking measurements know/i],
    ['r_carers', /Will the people caring for the mice know/i],
    ['r_analyst', /Should group names stay coded \(e\.g\. Group A and Group B\) for the whole experiment, including during data analysis in Tally\?/i],
  ]) {
    ctx.TrialPlayer.state().at = flow.indexOf(qid);
    ctx.TrialPlayer.redraw();
    const h = ctx.document.getElementById('main').innerHTML;
    assert.match(h, expectRe, `${qid} wording`);
    assert.match(h, /class="ibtn"/, `${qid} has (i) info button`);
  }
  const shCarers = ctx.TrialPlayer.shown('r_carers');
  assert.match(shCarers.options[0].label, /blinded \(codes only\)/i, 'r_carers offers consistent blinded option first');
  // r_codes puts blinded ("codes") before "yes"
  const shCodes = ctx.TrialPlayer.shown('r_codes');
  assert.ok(shCodes.options.findIndex(o => o.id === 'codes') < shCodes.options.findIndex(o => o.id === 'yes'), 'r_codes puts blinded first');
  // s_mtime replaces cryptic "Until you decide, Tally plans as if every side..."
  ctx.TrialPlayer.state().at = flow.indexOf('s_mtime');
  ctx.TrialPlayer.redraw();
  assert.doesNotMatch(ctx.document.getElementById('main').innerHTML, /plans as if every side/i);

  // 9. r_leave is multi-select with clickable % and g unit pills
  ctx.TrialPlayer.state().answers.r_leave = { id: 'weight', ids: ['weight', 'check'], texts: { weight: '20' }, weightUnit: '%' };
  ctx.TrialPlayer.state().at = flow.indexOf('r_leave');
  ctx.TrialPlayer.redraw();
  const lvHtml = ctx.document.getElementById('main').innerHTML;
  assert.match(lvHtml, /Tap all that apply/, 'r_leave is multi-select');
  assert.match(lvHtml, /data-leave-unit="%"/, 'r_leave has clickable % unit pill');
  assert.match(lvHtml, /data-leave-unit="g"/, 'r_leave has clickable g unit pill');

  // 10. r_other_excl omits "spoiled" on live mouse BW study + removes bad Recommend; r_excl_link names picked exclusion
  const shEx = ctx.TrialPlayer.shown('r_other_excl');
  assert.equal(shEx.options.some(o => o.id === 'spoiled'), false, 'live mouse BW study omits spoiled sample');
  ctx.TrialPlayer.state().answers.r_other_excl = { ids: ['ill'] };
  const shLink = ctx.TrialPlayer.shown('r_excl_link');
  assert.match(shLink.text, /mouse falling ill.*more often with Sugar/i, 'r_excl_link names picked exclusion');
});

test('ARRIVE 2.0 gating: animal studies show ARRIVE 2.0; cells, plants, chemistry, psychology, business do not', () => {
  const c = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } });
  c.globalThis = c;
  for (const f of ['source/web/i18n.js', 'source/web/plan.js']) {
    vm.runInContext(fs.readFileSync(path.join(TALLY, f), 'utf8'), c, { filename: f });
  }
  const P = c.TallyPlan;
  assert.equal(P.studyScope({ flow: { pack: 'mice' } }), 'animal');
  assert.equal(P.studyScope({ flow: { pack: 'flies' } }), 'animal');
  assert.equal(P.studyScope({ flow: { pack: 'silkworms' } }), 'animal');
  assert.equal(P.studyScope({ flow: { pack: 'neutral', answers: { n_domain: { id: 'ecology' } } } }), 'animal');
  assert.equal(P.studyScope({ flow: { pack: 'cells' } }), 'other', 'HeLa cell viability study is NOT animal');
  assert.equal(P.studyScope({ flow: { pack: 'plants' } }), 'other');
  assert.equal(P.studyScope({ flow: { pack: 'chemistry' } }), 'other');
  assert.equal(P.studyScope({ flow: { pack: 'physics' } }), 'other');
  assert.equal(P.studyScope({ flow: { pack: 'neutral', answers: { n_domain: { id: 'business' } } } }), 'other');
  assert.equal(P.studyScope({ flow: { pack: 'psychology' } }), 'human');
  assert.equal(P.studyScope({ flow: { pack: 'medicine' } }), 'human');
  assert.equal(P.studyScope({ flow: { pack: 'neutral', answers: { n_domain: { id: 'social' } } } }), 'human');
  // Help menu exposes ARRIVE 2.0 guidelines option
  const hc = vm.createContext({ console, UI: { el: () => null }, TALLY_T: c.TALLY_T, TallyPlan: P });
  hc.window = hc; hc.globalThis = hc;
  vm.runInContext(fs.readFileSync(path.join(TALLY, 'source/web/help-extra.js'), 'utf8'), hc, { filename: 'help-extra.js' });
  assert.ok(hc.TallyHelpExtra.items().some(x => /ARRIVE 2\.0/.test(x[0])), 'Help menu lists ARRIVE 2.0 guidelines');
});

test('Field Patch builder & patches.js import: Format 1 species Field Patch passes checkPack with 0 errors/warnings and imports via TallyPatches.add()', () => {
  const mem = new Map();
  const c = vm.createContext({
    console, setTimeout, clearTimeout, URLSearchParams, Map, Set, Date, Math, Number, String, Array, Object, JSON, RegExp, Error,
    localStorage: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) },
    UI: { el: () => null },
    TRIAL_PACKS: JSON.parse(JSON.stringify(PACKS)),
    OSCAIL_FIELD_TREE: JSON.parse(fs.readFileSync(path.join(TALLY, '..', 'shared', 'field-chooser', 'field-tree.json'), 'utf8')),
  });
  c.window = c; c.globalThis = c;
  for (const f of ['source/web/i18n.js', 'source/web/field.js', 'source/web/patches.js']) {
    vm.runInContext(fs.readFileSync(path.join(TALLY, f), 'utf8'), c, { filename: f });
  }
  const fp = {
    format: 1, version: 1, id: 'daphnia-magna', name: 'Daphnia magna',
    field: 'Daphnia magna | Both sexual and asexual reproduction | Stages: Neonate, Juvenile, Adult',
    words: { subject: 'daphnid', subjects: 'daphnids', holder: 'beaker', holders: 'beakers', place: 'chamber', places: 'chambers', sample_eg: 'a biological sample', pick_bias: 'the most promising-looking daphnids', origin: 'clone', origins: 'clones', line_one: 'life stage', line_q: 'Which life stage of daphnids?' },
    features: { sexes: true, housing: 'choice', social: false, origin: true, age: true, reuse: false, crossover: false, endpoint: false, consent: false, length: true },
    measures: [{ id: 'brood', label: 'Brood size', kind: 'count' }, { id: 'len', label: 'Body length', kind: 'number', unit: 'mm' }],
    given_forms: [{ id: 't0', label: 'Added to culture medium', reach: true, usual: ['Untreated medium', 'Something else (type it)', "Don't know yet"] }],
    default_per_holder: 4, large_n: 200,
    line_options: [{ id: 'st0', label: 'Neonate' }, { id: 'st1', label: 'Juvenile' }, { id: 'st2', label: 'Adult' }],
  };
  const chk = c.TallyField.checkPack(fp);
  assert.equal(chk.ok, true, JSON.stringify(chk.errors));
  assert.deepEqual(JSON.parse(JSON.stringify(chk.warnings)), [], 'zero schema warnings');
  // Re-importing a Format 1 Field Patch through TallyPatches.add() must succeed (fixes format===undefined bug)
  const imp = c.TallyPatches.add(JSON.stringify(fp));
  assert.equal(imp.ok, true, JSON.stringify(imp));
  assert.equal(imp.kind, 'field');
  assert.ok(c.TallyPatches.list().some(x => x.id === 'daphnia-magna' && x.kindLabel === 'Field Patch'));
});

test('Unified Patches ribbon, custom icons, split-pane Guide Card, and packScreen search', () => {
  const qfSrc = fs.readFileSync(path.join(TALLY, 'source/web/qflow.js'), 'utf8');
  const prSrc = fs.readFileSync(path.join(TALLY, 'source/web/project.js'), 'utf8');
  assert.equal(/el\('aside',\s*'qf-side'\)/.test(qfSrc), false, 'old right-side #qf-side patches box removed from qflow.js');
  assert.match(qfSrc, /el\('aside',\s*'qf-guide'\)/, 'fixed right-hand Guide Card (#qf-guide) present');
  assert.match(qfSrc, /function guideDiagram\(/, 'dynamic SVG diagrams generator present');
  assert.match(qfSrc, /qf-pack-search/, 'type-in search box on species/field packScreen');
  assert.match(qfSrc, /patches-hub/, 'unified Patches hub dialog');
  assert.match(prSrc, /ribGroup\(tr\('Patches'\)/, 'unified Patches ribbon group in project.js');
  assert.match(prSrc, /designFlow:/, 'custom Design questions icon replaces question-mark circle');
  assert.match(prSrc, /datasheet:/, 'custom Datasheet grid icon added');
  const projBlock = prSrc.slice(prSrc.indexOf("const projectGrp = ribGroup(tr('Project')"), prSrc.indexOf('const openTallyPatches'));
  assert.equal(/Tally Patch/.test(projBlock), false, 'Tally Patch removed from Project ribbon bubble');
});

test('Advisor handoff: pendingQuestions() catches unsure/check/not-sure-how-many items, holdScreen stays no-guessing clean, and .docx builds valid PK zip', () => {
  const ctx = makeRunner('mice', {
    planMode: true,
    answers: {
      g_data: { id: 'plan' }, o_live: { id: 'measure' }, o_sex: { id: 'both' }, o_measures: { ids: ['bw'] },
      o_differs: { id: 'yes' }, o_form: { id: 'mixed' }, o_given: 'Sugar', o_usual: { id: 'veh' },
      o_amounts: { id: 'nd' }, o_earlier: { id: 'paper' }, s_e_mean: { nd: true },
      o_about: { nd: true }, r_pick: { id: 'tally' }, r_conceal: { id: 'ns' },
      r_leave: { id: 'weight', ids: ['weight', 'check'], text: '20%', weightUnit: '%' },
    },
  });
  const flow = ctx.TrialPlayer.flow();
  // Advance past r_leave so all answered screens are within reached range
  ctx.TrialPlayer.state().at = flow.indexOf('end');
  const pend = ctx.TrialPlayer.pendingQuestions({ includeCurrent: false });
  const ids = pend.map(x => x.id);
  for (const id of ['o_amounts', 's_e_mean', 'o_about', 'r_conceal', 'r_leave']) {
    assert.ok(ids.includes(id), `pendingQuestions should include ${id}, got: ${ids.join(', ')}`);
  }
  const amtItem = pend.find(x => x.id === 'o_amounts');
  assert.equal(amtItem.required, true, 'o_amounts nd is marked required');
  assert.ok(amtItem.optionsHint.length >= 2, 'advisor item carries concrete options hint');
  const leaveItem = pend.find(x => x.id === 'r_leave');
  assert.match(leaveItem.status, /20%/, 'r_leave status preserves partial note alongside check');

  // Verify holdScreen on dash_s1 keeps no-guessing invariants (zero forbidden words, keeps Before this part is done, shows advisor button)
  ctx.TrialPlayer.state().at = flow.indexOf('dash_s1');
  ctx.TrialPlayer.redraw();
  const holdHtml = ctx.document.getElementById('main').innerHTML;
  assert.match(holdHtml, /Before this part is done/);
  assert.match(holdHtml, /data-open/);
  assert.match(holdHtml, /data-act="advisor"/);
  const plainHold = holdHtml.replace(/<[^>]+>/g, ' ');
  assert.equal(/taken as|assum|will (give|use)|would (give|use)|wrong|error|mistake/i.test(plainHold), false, 'holdScreen obeys no-guessing wording rules');

  // Verify TallyReportDocx builds a valid .docx (PK\x03\x04) from advisor blocks
  const dc = vm.createContext({ console, TextEncoder, Uint8Array, Array, Object, String, Number, Math, Date, JSON, RegExp });
  dc.globalThis = dc;
  vm.runInContext(fs.readFileSync(path.join(TALLY, 'source/web/report-docx.js'), 'utf8'), dc, { filename: 'report-docx.js' });
  const bytes = dc.TallyReportDocx.build([
    { kind: 'title', text: 'Questions to Check With Your Advisor' },
    { kind: 'table', title: '', columns: ['#', 'Question & context', 'Advisor answer / notes'], rows: pend.map((it, i) => [String(i + 1), [{ text: it.question, bold: true }], '']) },
  ], { title: 'Questions for Your Advisor' });
  assert.ok(bytes instanceof dc.Uint8Array && bytes.length > 500, 'valid .docx buffer generated');
  assert.equal(bytes[0], 0x50); assert.equal(bytes[1], 0x4b); assert.equal(bytes[2], 0x03); assert.equal(bytes[3], 0x04);
});

test('Dynamic self-describing conditions (temperature/hypoxia/light), cells environmental forms, and inline measure "Of what?" qualifiers', () => {
  // 1. Chemistry "A different temperature" skips o_given, sets temperature + level, and adapts o_usual / o_amounts
  const chem = makeRunner('chemistry', { planMode: true, answers: { g_data: { id: 'plan' }, o_measures: { ids: ['conc'], quals: { conc: 'glucose' } }, o_differs: { id: 'yes' } } });
  const cFlow = chem.TrialPlayer.flow();
  chem.TrialPlayer.state().at = cFlow.indexOf('o_measures');
  chem.TrialPlayer.redraw();
  const cmHtml = chem.document.getElementById('main').innerHTML;
  assert.match(cmHtml, /data-mqual-id="conc"/, 'Concentration shows inline "Of what?" qualifier box');
  assert.equal(chem.TrialPlayer.about().main.label, 'Concentration of glucose', 'qualifier flows into downstream measure label');

  // Selecting chemistry:temp auto-fills o_given = temperature + o_contrast = level and skips o_given
  chem.TrialPlayer.state().at = cFlow.indexOf('o_form');
  chem.TrialPlayer.redraw();
  chem.TrialPlayer.state().answers.o_form = { id: 'temp' };
  chem.TrialPlayer.state().answers.o_given = 'temperature';
  chem.TrialPlayer.state().answers.o_contrast = { id: 'level' };
  assert.ok(!chem.TrialPlayer.shownIds().includes('o_given'), 'o_given is skipped when o_form is self-describing temperature');
  const shUsual = chem.TrialPlayer.shown('o_usual');
  assert.match(shUsual.text, /baseline or control temperature/i, 'o_usual adapts to baseline temperature');
  const shAmts = chem.TrialPlayer.shown('o_amounts');
  assert.match(shAmts.text, /How many temperature levels/i, 'o_amounts adapts to temperature levels');

  // 2. Cells runtime environmental forms include temp, hypoxia, light, media_env + gene expression inline qualifier
  const cells = makeRunner('cells', { planMode: true, answers: { g_data: { id: 'plan' }, o_measures: { ids: ['expr'], quals: { expr: 'IL6' } }, o_differs: { id: 'yes' } } });
  assert.equal(cells.TrialPlayer.about().main.label, 'IL6 gene expression (qPCR)');
  const cFormSh = cells.TrialPlayer.shown('o_form');
  const fIds = cFormSh.options.map(o => o.id);
  for (const id of ['drug', 'knock', 'gas', 'live', 'temp', 'hypoxia', 'light', 'media_env']) {
    assert.ok(fIds.includes(id), `cells o_form should include ${id}, got: ${fIds.join(', ')}`);
  }

  // 3. Primary vs Secondary Field Patch switching never hijacks Primary silently
  const qfSrc = fs.readFileSync(path.join(TALLY, 'source/web/qflow.js'), 'utf8');
  assert.match(qfSrc, /tr\('\+ Secondary'\)/, 'Patches hub offers explicit + Secondary button');
  assert.match(qfSrc, /tr\('Switch primary'\)/, 'Patches hub offers explicit Switch primary button');
});

test('Part 8: generic rules, °C unit pills, animal tissue dissection, 80%+90% power Explorer, non-prescriptive social housing, Best practice callouts, and clean Advisor handoff', () => {
  // 1. Temperature baseline type-in renders clickable °C / K / °F unit pills with °C selected by default
  const chem = makeRunner('chemistry', {
    planMode: true,
    answers: {
      g_data: { id: 'plan' },
      o_measures: { ids: ['conc'], quals: { conc: 'glucose' } },
      o_differs: { id: 'yes' },
      o_form: { id: 'temp' },
      o_given: 'temperature',
      o_contrast: { id: 'level' },
      o_usual: { id: 'u1', text: '20 °C' },
    },
  });
  const cFlow = chem.TrialPlayer.flow();
  chem.TrialPlayer.state().at = cFlow.indexOf('o_usual');
  chem.TrialPlayer.redraw();
  const uHtml = chem.document.getElementById('main').innerHTML;
  assert.match(uHtml, /data-cond-unit="°C"/, 'o_usual temperature type-in offers clickable °C unit pill');
  assert.match(uHtml, /data-cond-unit="K"/, 'o_usual temperature type-in offers K unit pill');

  // 2. Animal packs expose runtime Dissected organ or tissue measurement with inline "Which tissue(s)?" qualifier
  const mice = makeRunner('mice', {
    planMode: true,
    answers: {
      g_data: { id: 'plan' },
      o_live: { id: 'measure' },
      o_measures: { ids: ['bw', 'organ_tissue'], quals: { organ_tissue: 'liver, brain' } },
      o_differs: { id: 'yes' },
      o_form: { id: 'mixed' },
      o_given: 'protein',
      o_usual: { id: 'veh' },
      o_amounts: { id: 'one' },
      o_sex: { id: 'both' },
      o_together: { id: 'together' },
      o_per_holder: { v: '3' },
      o_reach: { id: 'shared' },
      o_earlier: { id: 'paper' },
      s_e_mean: { v: '15.6' },
      s_e_pm: { v: '0.6' },
      s_e_pmkind: { id: 'sd' },
      s_e_n: { v: '6' },
      o_about: { n: '36', nf: '18', nm: '18' },
      o_limit: { id: 'all' },
      r_smallest: { v: '20', unit: '%' },
      s_drop: { id: 'none' },
    },
  });
  const mFlow = mice.TrialPlayer.flow();
  mice.TrialPlayer.state().at = mFlow.indexOf('o_measures');
  mice.TrialPlayer.redraw();
  const omHtml = mice.document.getElementById('main').innerHTML;
  assert.match(omHtml, /data-opt="organ_tissue"/, 'animal o_measures includes Dissected organ or tissue option');
  assert.match(omHtml, /data-mqual-id="organ_tissue"/, 'organ_tissue shows inline Which tissue(s)? qualifier');
  const mLabels = mice.TrialPlayer.measures().map(x => x.label);
  assert.ok(mLabels.some(l => /liver, brain.*dissected tissue/i.test(l)), 'dissected tissue qualifier flows into measures()');

  // 3. s_picture shows BOTH 80% and 90% power with clear math + powerExplorer() works live
  mice.TrialPlayer.state().at = mFlow.indexOf('s_picture');
  mice.TrialPlayer.redraw();
  const picHtml = mice.document.getElementById('main').innerHTML;
  assert.match(picHtml, /80% power \(standard minimum, finding a real effect 8 in 10 times\)/i);
  assert.match(picHtml, /90% power \(stronger safety margin, 9 in 10 times\)/i);
  assert.equal(/Housing 2 per cage/i.test(picHtml), false, 'never prescribes specific 2-per-cage housing');
  const pe = mice.TrialPlayer.powerExplorer();
  assert.ok(pe && typeof pe.evalAt === 'function' && typeof pe.apply === 'function', 'powerExplorer API exposed');
  const ev4 = pe.evalAt(4, 20);
  assert.ok(ev4.power > 0.8 && ev4.k80 >= 2 && ev4.k90 >= ev4.k80, 'powerExplorer computes exact 80% and 90% requirements');

  // 4. r_analyst covers the whole experiment including data analysis
  const ranSh = mice.TrialPlayer.shown('r_analyst');
  assert.match(ranSh.text, /whole experiment, including during data analysis/i);

  // 5. qflow.js + plan.js source checks: non-prescriptive social housing, Best practice callouts, clean Advisor handoff (no Options list, no .md button)
  const qfSrc = fs.readFileSync(path.join(TALLY, 'source/web/qflow.js'), 'utf8');
  const plSrc = fs.readFileSync(path.join(TALLY, 'source/web/plan.js'), 'utf8');
  assert.equal(/Use more .* with 2 .* rather than solo housing/i.test(qfSrc), false, 'removed prescriptive 2-per-cage social housing text');
  assert.match(qfSrc, /same-sex groups under local institutional rules/i, 'social housing note mentions same-sex local welfare rules accurately');
  assert.match(qfSrc, /Best practice: Remain fully blinded to which group is which throughout the entire experiment/i);
  assert.match(qfSrc, /Best practice: Always include formal randomisation/i);
  assert.match(qfSrc, /enter data regularly \(such as daily body weight\) to monitor animal welfare/i);
  assert.equal(/tr\('Checklist \(\.md\)'\)/.test(qfSrc), false, 'removed impractical Checklist (.md) button from Advisor dialog');
  assert.equal(/tr\('Download checklist \(\.md\)'\)/.test(plSrc), false, 'removed impractical Download checklist (.md) button from Plan card');
  assert.equal(/tr\('Options: '\)/.test(qfSrc), false, 'Advisor handout no longer prints limiting preset options');
});

test('Part 9: standalone app wording (zero "in this browser") and two-way .tally-review.json Advisor Review workspace', () => {
  const qfSrc = fs.readFileSync(path.join(TALLY, 'source/web/qflow.js'), 'utf8');
  const enSrc = fs.readFileSync(path.join(TALLY, 'tools/session-tester/engine.js'), 'utf8');
  const plSrc = fs.readFileSync(path.join(TALLY, 'source/web/plan.js'), 'utf8');
  const prSrc = fs.readFileSync(path.join(TALLY, 'source/web/project.js'), 'utf8');

  // 1. Zero "in this browser" / "in the browser" in user-facing UI text
  assert.equal(/in this browser/i.test(qfSrc), false, 'qflow.js uses standalone Tally app wording, never "in this browser"');
  const enUiOnly = enSrc.replace(/\/\/[^\n]*/g, '');
  assert.equal(/in this browser/i.test(enUiOnly), false, 'engine.js UI strings use standalone Tally app wording, never "in this browser"');

  // 2. Two-way .tally-review.json format + strict security sanitizer + 2-tab review UI + File menu entry
  assert.match(qfSrc, /const REVIEW_FMT = 'tally-advisor-review'/, 'defines tally-advisor-review format');
  assert.match(qfSrc, /function checkAdvisorReview\(/, 'validates imported review files strictly');
  assert.match(qfSrc, /function importAdvisorReview\(/, 'merges advisor answers and notes back into Tally');
  assert.match(qfSrc, /function allStudyQuestions\(/, 'builds all 4 parts list for Tab 2');
  assert.match(qfSrc, /All study questions/, '2-tab Advisor Review includes All study questions tab');
  assert.match(plSrc, /data-act': 'advisor-review-save'/, 'Plan Advisor card exports .tally-review.json');
  assert.match(plSrc, /data-act': 'advisor-review-import'/, 'Plan Advisor card imports advisor reply');
  assert.match(prSrc, /Open advisor review \(\.tally-review\.json\)/, 'File menu allows advisors to open .tally-review.json directly');
});

test('Part 10 (Astra 6.3 audit fixes): power explorer k/dropouts/ratio/hasSd, cells reach, temperature/plants/chemistry wording, and blinding guard', () => {
  // 1. A10/A11/A12: Power Explorer divides by actual arms (3 arms: 12 cages -> 4/grp), preserves uneven sex ratio, tracks dropouts, disables apply when !hasSd
  const mice3 = makeRunner('mice', {
    planMode: true,
    answers: {
      g_data: { id: 'plan' }, o_sex: { id: 'both' }, o_measures: { ids: ['bw'] },
      o_differs: { id: 'yes' }, o_form: { id: 'mixed' }, o_given: 'Protein',
      o_usual: { id: 'veh' }, o_amounts: { id: 'amounts', text: 'Low, High' },
      o_together: { id: 'together' }, o_per_holder: { v: '3' }, o_reach: { id: 'shared' },
      o_earlier: { id: 'paper' }, s_e_mean: { v: '22' }, s_e_pm: { v: '1.5' }, s_e_pmkind: { id: 'sd' }, s_e_n: { v: '12' },
      o_about: { n: '36', nf: '24', nm: '12' }, r_smallest: { v: '2', unit: 'g' }, s_drop: { id: 'some', text: '6' },
    },
  });
  const pe3 = mice3.TrialPlayer.powerExplorer();
  assert.equal(pe3.arms, 3, '3-arm study reports arms=3');
  assert.equal(pe3.kNow, 4, '12 cages / 3 arms = 4 cages per group (not 6)');
  assert.equal(pe3.canApply, false, 'A14: Apply disabled for 3+ arm pairwise-only estimate');
  assert.equal(pe3.dropN, 6, 'tracks 6 expected dropouts');
  assert.equal(pe3.expectedFinish, 30, '36 enrolled - 6 dropouts = 30 expected to finish');
  pe3.apply(6, 2);
  assert.equal(mice3.TrialPlayer.state().answers.o_about.n, '36', 'A14: 3-arm apply() is a safe no-op');

  // 1b. A13/A12: 2-arm study with 8 dropouts + uneven sex ratio saves 88 enrolled for target 40 finishers/arm and preserves 2:1 ratio
  const psychDrop = makeRunner('psychology', {
    planMode: true,
    answers: {
      g_data: { id: 'plan' }, o_sex: { id: 'both' }, o_measures: { ids: ['total'] },
      o_differs: { id: 'yes' }, o_form: { id: 'cond' }, o_given: 'Task', o_usual: { id: 'u0' }, o_amounts: { id: 'one' },
      o_together: { id: 'alone' }, o_earlier: { id: 'paper' }, s_e_mean: { v: '50' }, s_e_pm: { v: '8' }, s_e_pmkind: { id: 'sd' }, s_e_n: { v: '30' },
      o_about: { n: '80', nf: '60', nm: '20' }, r_smallest: { v: '5', unit: 'points' }, s_drop: { id: 'some', text: '8' },
    },
  });
  const pe2 = psychDrop.TrialPlayer.powerExplorer();
  assert.equal(pe2.canApply, true);
  assert.equal(pe2.kNow, 36, '80 enrolled - 8 dropouts = 72 finishers -> 36/arm');
  pe2.apply(40, 5);
  const abDrop = psychDrop.TrialPlayer.state().answers.o_about;
  assert.equal(abDrop.n, '88', 'A13: target 40 finishers/arm + 8 dropouts saves 88 enrolled');
  assert.equal(abDrop.nf, '66', 'A12: preserves 3:1 female/male ratio (66F / 22M)');
  assert.equal(abDrop.nm, '22');
  assert.equal(psychDrop.TrialPlayer.powerExplorer().kNow, 40, 'A13: reopens at exact target 40 finishers/arm');

  // 1c. A15: 1 loss in 500 keeps 0.2% instead of rounding up to 1%
  const tinyDrop = makeRunner('mice', { planMode: true, answers: { g_data: { id: 'plan' }, o_about: { n: '500' }, s_drop: { id: 'some', text: '1' } } });
  assert.equal(tinyDrop.TrialPlayer.inferredLoss().v, '0.2', 'A15: 1/500 preserves 0.2% instead of 1%');

  // 2. A11: When no earlier SD is entered, apply() is a safe no-op
  const miceNoSd = makeRunner('mice', {
    planMode: true,
    answers: {
      g_data: { id: 'plan' }, o_measures: { ids: ['bw'] }, o_differs: { id: 'yes' },
      o_form: { id: 'mixed' }, o_given: 'Protein', o_usual: { id: 'veh' }, o_amounts: { id: 'one' },
      o_together: { id: 'together' }, o_per_holder: { v: '3' }, o_reach: { id: 'shared' },
      o_earlier: { id: 'no' }, o_about: { n: '24' },
    },
  });
  const peNoSd = miceNoSd.TrialPlayer.powerExplorer();
  assert.equal(peNoSd.hasSd, false);
  peNoSd.apply(10, 0.8);
  assert.equal(miceNoSd.TrialPlayer.state().answers.o_about.n, '24', 'apply() does not overwrite study size without earlier SD');

  // 3. A1: Cells drug form enables o_reach at runtime without modifying pinned cells.json
  const cellsDrug = makeRunner('cells', {
    planMode: true,
    answers: { g_data: { id: 'plan' }, o_measures: { ids: ['viab'] }, o_differs: { id: 'yes' }, o_form: { id: 'drug' }, o_given: 'Drug A' },
  });
  assert.ok(cellsDrug.TrialPlayer.shownIds().includes('o_reach'), 'cells drug form asks o_reach (well vs plate)');

  // 4. A4/A5/A9/A23: Chemistry temperature skips s_prep_who/s_lot/s_batch, rewords o_cross/s_interim/s_giver/r_pick, and says samples (not batches) when alone
  const chemTemp = makeRunner('chemistry', {
    planMode: true,
    answers: {
      g_data: { id: 'plan' }, o_measures: { ids: ['conc'] }, o_differs: { id: 'yes' },
      o_form: { id: 'temp' }, o_given: 'temperature', o_contrast: { id: 'level' },
      o_together: { id: 'alone' },
    },
  });
  const chemShown = chemTemp.TrialPlayer.shownIds();
  assert.equal(chemShown.includes('s_prep_who'), false, 'skips "Who will prepare temperature?"');
  assert.equal(chemShown.includes('s_lot'), false, 'skips "How is temperature made?"');
  assert.match(chemTemp.TrialPlayer.shown('o_cross').text, /more than one temperature/i);
  assert.match(chemTemp.TrialPlayer.shown('s_interim').text, /compare the temperature groups/i);
  assert.match(chemTemp.TrialPlayer.shown('s_giver').text, /set or control the temperature/i);
  assert.match(chemTemp.TrialPlayer.shown('r_pick').text, /assigned to each temperature level/i);
  assert.match(chemTemp.TrialPlayer.shown('s_place').text, /samples/i, 'chemistry alone says samples, not batches');

  // 5. A22/A24: Plants fertiliser never says "changing in the diet" and Replace option never mentions saline/wheat flour
  const plantsFert = makeRunner('plants', {
    planMode: true,
    answers: { g_data: { id: 'plan' }, o_measures: { ids: ['ht'] }, o_differs: { id: 'yes' }, o_form: { id: 'feed' }, o_given: 'NPK', o_contrast: { id: 'replace' } },
  });
  assert.match(plantsFert.TrialPlayer.shown('o_given').text, /fertiliser or nutrient/i);
  assert.equal(/diet/i.test(plantsFert.TrialPlayer.shown('o_given').text), false);
  const plantUsual = plantsFert.TrialPlayer.shown('o_usual').options.map(o => o.label).join(' ');
  assert.equal(/saline|wheat flour/i.test(plantUsual), false, 'plants Replace option has no saline/wheat flour leak');

  // 6. A7/A20/A28/A29: n_groups (no treatment), s_e_n (that group), s_loss > 50% unclipped, single-person blinding warning
  const silk = makeRunner('silkworms', { planMode: true, answers: { g_data: { id: 'plan' }, o_differs: { id: 'no' } } });
  assert.equal(silk.TrialPlayer.shown('n_groups').text, 'Which groups do you want to compare?');
  assert.match(mice3.TrialPlayer.shown('s_e_n').text, /in that group/i);
  const bigDrop = makeRunner('mice', { planMode: true, answers: { g_data: { id: 'plan' }, o_about: { n: '100' }, s_drop: { id: 'some', text: '60' } } });
  assert.equal(bigDrop.TrialPlayer.inferredLoss().v, '60', '60/100 loss is 60%, not silently clipped to 50%');
});

test('Part 11 (trial polish): food-aware inline o_reach under o_together, q_purpose clarity, honest Guide toggles, and editable fewest-subjects Power Explorer', () => {
  const ctx = makeRunner('mice', {
    planMode: true,
    answers: {
      g_data: { id: 'plan' },
      o_measures: { ids: ['bw'] },
      o_differs: { id: 'yes' },
      o_form: { id: 'food' },
      o_given: 'sugar',
      o_amounts: { id: 'one' },
      o_when: { id: 'startend' },
      o_together: { id: 'together' },
      o_per_holder: { v: '3' },
      o_about: { n: '36', nf: '18', nm: '18' },
      o_sex: { id: 'both' },
      o_earlier: { id: 'paper' },
      s_e_mean: { v: '20', unit: 'g' },
      s_e_pm: { v: '1.2', unit: 'g' },
      s_e_pmkind: { id: 'sd' },
      s_e_n: { v: '12' },
      r_smallest: { v: '10', unit: '%' },
    },
  });
  // 1. q_purpose option 3 uses clear plain English
  const qp = ctx.TrialPlayer.shown('q_purpose');
  assert.match(qp.options.find(o => o.id === 'noninferiority').label, /at least as good as the comparison/i);

  // 2. o_together uses Daniel's phrasing and renders food-aware inline o_reach right underneath
  const shTog = ctx.TrialPlayer.shown('o_together');
  assert.equal(shTog.text, 'Will some mice live together, or will all mice be housed alone?');
  const flow = ctx.TrialPlayer.flow();
  ctx.TrialPlayer.state().at = flow.indexOf('o_together');
  ctx.TrialPlayer.redraw();
  const togHtml = ctx.document.getElementById('main').innerHTML;
  assert.match(togHtml, /Since sugar is in the food/i, 'inline o_reach knows sugar was added to food');
  assert.match(togHtml, /data-inline-reach="shared"/, 'inline reach options rendered under o_together');

  // Once answered inline, standalone o_reach is skipped
  ctx.TrialPlayer.state().answers.o_reach = { id: 'shared' };
  assert.equal(ctx.TrialPlayer.shownIds().includes('o_reach'), false, 'standalone o_reach skipped once answered inline');

  // 3. Power Explorer supports editable per-cage, dropout %, fewest-mice optimizer (minPer=2 for social mice), and apply()
  const pe = ctx.TrialPlayer.powerExplorer();
  assert.ok(pe && pe.hasSd && pe.unitsShared && pe.minPer === 2, 'social mice minPer is 2');
  const ev2 = pe.evalAt(6, 10, { per: 2, dropPct: 10 });
  const ev4 = pe.evalAt(6, 10, { per: 4, dropPct: 10 });
  assert.ok(ev4.power > ev2.power, 'more mice per cage raises power slightly for same cages');
  assert.ok(ev2.opt && ev2.opt.best80 && ev2.opt.best80.per >= 2, 'fewest-mice optimizer respects social housing >= 2/cage');
  pe.apply(8, 12, { per: 2, dropPct: 10 });
  assert.equal(ctx.TrialPlayer.state().answers.o_per_holder.v, '2', 'apply() updates mice per cage');
  assert.equal(Number(ctx.TrialPlayer.state().answers.o_about.n) >= 32, true, 'apply() updates total enrolled mice with dropout buffer');

  // 4. qflow.js honest Guide Card toggles & zero third-person "Tell Tally"
  const qfSrc = fs.readFileSync(path.join(TALLY, 'source', 'web', 'qflow.js'), 'utf8');
  assert.equal(/Tell Tally/.test(qfSrc), false, 'removed third-person "Tell Tally" from qflow.js');
  assert.match(qfSrc, /data\.diagram \? tr\('Show why this matters & diagram'\) : tr\('Show why this matters'\)/, 'only says "& diagram" when a diagram exists');
});
