// The rule-like lessons from trial 1 (faults.md section B: L23, L24, L27, L34, L37, L52) as checks on a question set.
// Each check takes the question file ({ screens }) and the packs, and returns a list of { lesson, screen, problem }.
// Run from tally/: node tools/lessons-check.mjs (prints every hit on the session tester's questions, known or not).
// The test beside it (lessons-check.test.mjs) plants a bad example for every check and keeps CI green with a list of
// known failures, each naming its screen, until the fix tasks in faults.md section E clear them.
import { readFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const opts = s => (Array.isArray(s.options) ? s.options : []);
const words = s => [s.text, s.lead, s.more, s.why, ...opts(s).map(o => o.label)].filter(Boolean);
// Every place a screen's words can come from: the question file, then each pack's overrides.
function texts(Q, packs) {
  const out = [];
  for (const s of Q.screens) { if (s.text) out.push({ screen: s.id, part: 'text', t: s.text }); [s.lead, s.more, s.why, ...opts(s).map(o => o.label)].filter(Boolean).forEach(t => out.push({ screen: s.id, part: 'words', t })); }
  for (const [pid, p] of Object.entries(packs || {})) for (const [sid, o] of Object.entries(p.overrides || {})) {
    if (o.text) out.push({ screen: `${pid}:${sid}`, part: 'text', t: o.text });
    for (const k of ['lead', 'more', 'why']) if (o[k]) out.push({ screen: `${pid}:${sid}`, part: 'words', t: o[k] });
    Object.values(o.options || {}).forEach(t => typeof t === 'string' && out.push({ screen: `${pid}:${sid}`, part: 'words', t }));
  }
  return out;
}
// Could the screen show when earlier screen `a` has answer `id`? Only `a` conditions can be read without the engine.
const canShowWith = (s, a, id) => (s.when || []).every(c => c.a !== a || (c.is || []).includes(id));
// Two condition lists that can never hold together: the same earlier answer with no shared value.
const exclusive = (w1, w2) => (w1 || []).some(c => c.a && (w2 || []).some(d => d.a === c.a && !(c.is || []).some(v => (d.is || []).includes(v))));

// L23: never ask what an earlier answer, or the way in, already gives.
// (a) the same question twice where both can show; (b) a screen shown after the answer that gives it (SKIPS).
// SKIPS comes from faults.md section E task 2; task 2 adds the rest as engine rules.
export const SKIPS = [
  { screen: 's_amount', a: 'o_amounts', id: 'one', c: 'amount_open', why: '"One amount only" already says every one gets the same amount' },
  { screen: 's_low', a: 'o_earlier', id: 'no', why: 'no earlier numbers, so there is no low value to give' },
  { screen: 's_high', a: 'o_earlier', id: 'no', why: 'no earlier numbers, so there is no high value to give' },
  { screen: 's_low', a: 'o_earlier', id: 'have', why: 'the earlier numbers are given' },
  { screen: 's_low', a: 'o_earlier', id: 'dk', why: 'Problem row 29: only after a rough guess' },
  // task 2 (19 November 2026): skips read by the engine. `c` names the engine condition (engine.js C) that hides the screen.
  { screen: 'q_allow_age', a: 'o_elig', id: 'age', c: 'age_not_set', why: '"a set age" already says how old they are (fly row 1)' },
  { screen: 's_start', a: 's_runs', id: 'more', c: 'runs_once', why: 'repeats on separate occasions start on different days' },
  { screen: 's_live_new', a: 's_live_start', id: 'fresh', c: 'live_not_fresh', why: 'a fresh streak from the frozen stock is a new preparation each time' },
  { screen: 's_live_same', a: 'o_usual', id: 'u0', c: 'live_other_strain', why: 'the other side gets the carrier, not another strain' },
  { screen: 'g_data', a: 'way in', id: 'given', c: 'data_unknown', why: 'the way in already says whether results exist' },
  { screen: 'o_org', a: 'way in', id: 'field', c: 'org_unknown', why: 'the field is chosen before the questions' },
  { screen: 's_mday', a: 'o_measures', id: 'machine or time', c: 'measured_by_hand', why: 'a machine logs it, or it is a time until an event (fly row 15)' },
  { screen: 's_mtime', a: 'o_measures', id: 'machine or time', c: 'measured_by_hand', why: 'a machine logs it, or it is a time until an event (fly row 15)' },
  { screen: 's_mplace', a: 'o_measures', id: 'machine or time', c: 'measured_by_hand', why: 'a machine logs it, or it is a time until an event (fly row 15)' },
];
export function checkL23(Q, _packs, skips = SKIPS) {
  const out = [], norm = t => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const S = Q.screens;
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
    const a = S[i], b = S[j];
    if (!a.text || norm(a.text) !== norm(b.text) || (a.each || '') !== (b.each || '') || exclusive(a.when, b.when)) continue;
    out.push({ lesson: 'L23', screen: b.id, problem: `asks the same as ${a.id}: "${b.text}"` });
  }
  for (const k of skips) {
    const s = S.find(x => x.id === k.screen); if (!s) { if (S.some(x => x.id === k.a)) out.push({ lesson: 'L23', screen: k.screen, problem: 'screen in SKIPS is missing (renamed? update SKIPS)' }); continue; }
    if (!(k.c && (s.when || []).some(c => c.c === k.c)) && canShowWith(s, k.a, k.id)) out.push({ lesson: 'L23', screen: s.id, problem: `still shown when ${k.a} is "${k.id}" (${k.why})` });
  }
  return out;
}

// L24: an answer that fits only one route of giving or measuring carries its own condition.
export const ROUTE_WORDS = /\b(food|water|mixed in(to)?|all day and night|logged by a machine|machine|inject(ion|ed)?|saline)\b/i;
export function checkL24(Q) {
  const out = [];
  for (const s of Q.screens) for (const o of opts(s)) {
    if (!o.label || !ROUTE_WORDS.test(o.label) || (o.when && o.when.length)) continue;
    out.push({ lesson: 'L24', screen: s.id, problem: `answer "${o.id}" ("${o.label}") fits one route only but has no condition` });
  }
  return out;
}

// L27: no type-only answers: a screen that asks for typing also offers answers to tap.
const TYPED = new Set(['text', 'names']);
export function checkL27(Q) {
  return Q.screens.filter(s => TYPED.has(s.type) && !opts(s).length && typeof s.options !== 'string')
    .map(s => ({ lesson: 'L27', screen: s.id, problem: `type-only screen ("${s.text}"): give answers to tap as well` }));
}

// L34: do not ask what Tally works out (groups, unit, n, pairing, technical repeats, blocks, Reduce, holders, registry).
export const DERIVED = [
  [/\b(how many|which|what) groups?\b/i, 'groups'],
  [/\bwhat counts as one\b|\bexperimental unit\b/i, 'what counts as one'],
  [/\bsample size\b|\bhow many [^?]*\b(do|will) you need\b/i, 'the number needed'],
  [/\bpair(ed|ing)\b/i, 'pairing'],
  [/\btechnical (repeat|replicate)s?\b/i, 'technical repeats'],
  [/\bblocks?\b/i, 'blocks'],
  [/\bReduce\b/, 'Reduce'],
  [/\bhow many \{holders\}/i, 'the number of holders'],
  [/\bregistry\b/i, 'a registry'],
];
export function checkL34(Q, packs) {
  const out = [];
  for (const x of texts(Q, packs)) if (x.part === 'text') for (const [re, what] of DERIVED) if (re.test(x.t)) out.push({ lesson: 'L34', screen: x.screen, problem: `asks ${what}, which Tally works out: "${x.t}"` });
  return out;
}

// L37: neutral words: "change", not "gain"; "Correct", not "Right".
export const LOADED = [[/\bgain(s|ed|ing)?\b/i, '"gain" (say "change")'], [/\bRight\b/, '"Right" (say "Correct")']];
export function checkL37(Q, packs) {
  const out = [];
  for (const x of texts(Q, packs)) for (const [re, what] of LOADED) if (re.test(x.t)) out.push({ lesson: 'L37', screen: x.screen, problem: `uses ${what}: "${x.t}"` });
  return out;
}

// L52: bench words, one idea per question, under 15 words; never "the measurement".
// A word in braces is filled from the pack and counts as one word.
export const MAX_WORDS = 14;
export function checkL52(Q, packs) {
  const out = [];
  for (const x of texts(Q, packs)) {
    if (/\bthe measurement\b/i.test(x.t)) out.push({ lesson: 'L52', screen: x.screen, problem: `says "the measurement": "${x.t}"` });
    if (x.part !== 'text') continue;
    // The question sentence only: a short lead-in line before it is allowed (L47); a screen that tells, not asks, is not counted.
    const q = (x.t.match(/[^.?!]*\?/) || [''])[0].trim();
    const n = q.replace(/\{[^}]*\}/g, 'W').split(/\s+/).filter(Boolean).length;
    if (n > MAX_WORDS) out.push({ lesson: 'L52', screen: x.screen, problem: `question has ${n} words (at most ${MAX_WORDS}): "${q}"` });
    if ((x.t.match(/\?/g) || []).length > 1) out.push({ lesson: 'L52', screen: x.screen, problem: `more than one question: "${x.t}"` });
  }
  return out;
}

export const CHECKS = { L23: checkL23, L24: checkL24, L27: checkL27, L34: checkL34, L37: checkL37, L52: checkL52 };
export function checkAll(Q, packs) { return Object.values(CHECKS).flatMap(f => f(Q, packs)); }

// The question set Tally's trial runs: the session tester's (the trial player's copy is frozen, 19 November 2026).
export function loadTester() {
  const dir = new URL('./session-tester/', import.meta.url);
  const Q = JSON.parse(readFileSync(new URL('questions.json', dir), 'utf8')), packs = {};
  for (const f of readdirSync(new URL('packs/', dir))) if (f.endsWith('.json')) packs[f.slice(0, -5)] = JSON.parse(readFileSync(new URL('packs/' + f, dir), 'utf8'));
  return { Q, packs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { Q, packs } = loadTester(), hits = checkAll(Q, packs);
  hits.forEach(h => console.log(`${h.lesson} ${h.screen}: ${h.problem}`));
  console.log(`${hits.length} hits`);
}
