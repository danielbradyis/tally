// Walks every path through source/web/questions.json and reports what is broken: options that lead nowhere,
// questions nobody reaches, tests no path can reach, tests or effects without their sentences. Run from tally/: node tools/questions-walk.mjs
import { readFileSync, existsSync } from 'node:fs';
import { checkBank } from './questions-bank.mjs';
const Q = JSON.parse(readFileSync(new URL('../source/web/questions.json', import.meta.url), 'utf8'));
const OP = JSON.parse(readFileSync(new URL('../source/web/opening.json', import.meta.url), 'utf8'));
Q.opening = [{ id: 'title', text: OP.title + ' ' + OP.intro }, ...OP.steps.map(s => ({ id: s.id, text: [s.text, s.why, s.help, s.note, s.help_unknown, ...(s.options || []).map(o => o.label + ' ' + (o.ask || ''))].filter(Boolean).join(' ') })), ...OP.details.fields.map(f => ({ id: 'details.' + f.id, text: f.label }))];
const problems = [], reached = new Set();
// The guard against the old package reflex (Daniel, 4 November): no design or statistics word may appear in the opening, and no
// question anywhere may ask the user to name a group, a unit or a test. The walk fails on any hit, so a question like this never reaches Daniel.
const BANNED_OPENING = /\b(group|groups|control|unit|compare|comparing|comparison|sample size|variable|factor|design|hypothesis|test|statistic|normal|significan|outcome)\b/i;
const BANNED_ANYWHERE = /\b(what counts as one|experimental unit|which test|statistical test|independent variable|dependent variable|null hypothesis)\b/i;
(Q.opening || []).forEach(o => { const t = [o.text, o.help, o.example].filter(Boolean).join(' '); const m = t.match(BANNED_OPENING); if (m) problems.push(`opening "${o.id}" uses a design word: "${m[0]}"`); });
Object.entries(Q.questions).forEach(([id, q]) => { const t = [q.text, q.help, q.example, ...(q.options || []).map(o => o.label)].filter(Boolean).join(' '); const m = t.match(BANNED_ANYWHERE); if (m) problems.push(`question "${id}" asks the user to know statistics: "${m[0]}"`); });
const walk = (id, facts, depth) => {
  if (depth > 40) { problems.push(`loop at ${id}`); return; }
  const q = Q.questions[id]; if (!q) { problems.push(`no question "${id}"`); return; }
  reached.add(id);
  if (!q.section || !Q.sections.includes(q.section)) problems.push(`${id}: section "${q.section}" is not in the sections list`);
  if (!q.text) problems.push(`${id}: no text`);
  if (q.type === 'single') { if (!q.options || !q.options.length) problems.push(`${id}: no options`); (q.options || []).forEach(o => { if (!o.next) problems.push(`${id}/${o.id}: leads nowhere`); else walk(o.next, { ...facts, [q.fact]: o.id }, depth + 1); }); }
  else if (q.next) walk(q.next, facts, depth + 1);
  else if (q.type !== 'report') problems.push(`${id}: leads nowhere`);
  if (id === 'check') paths.push(facts);
};
const paths = [];
walk(Q.start, {}, 0);
Object.keys(Q.questions).forEach(id => { if (!reached.has(id)) problems.push(`question "${id}" is never reached`); });
// every test must fit at least one path, and carry its sentences
const fitsPath = (t, f) => Object.entries(t.fits).every(([k, v]) => f[k] === v);
Object.entries(Q.tests).forEach(([id, t]) => {
  if (!paths.some(f => fitsPath(t, f))) problems.push(`test "${id}" (${t.name}) fits no path of answers`);
  if (!t.why) problems.push(`test "${id}": no "why" sentence`);
  if (!Q.effects[t.effect]) problems.push(`test "${id}": effect "${t.effect}" is not described`);
  t.needs.forEach(c => { if (!Q.checks[c]) problems.push(`test "${id}": check "${c}" is not described`); });
});
// every path of answers must reach at least one test
const dead = paths.filter(f => !Object.values(Q.tests).some(t => fitsPath(t, f)));
if (dead.length) { const keys = ['goal', 'groups', 'paired', 'repeated', 'measure', 'relation']; const seen = new Set(); dead.forEach(f => { const k = keys.map(x => f[x] ? `${x}=${f[x]}` : '').filter(Boolean).join(' '); if (!seen.has(k)) { seen.add(k); problems.push(`no test for: ${k}`); } }); }
Object.entries(Q.effects).forEach(([id, e]) => { if (id !== 'none' && (!e.scale || !e.meaning)) problems.push(`effect "${id}": missing scale or meaning`); });
// The question bank (SPEC section 12): its rows get the same banned words as questions.json, plus the bank's own row rules (tools/questions-bank.mjs).
const BANK = new URL('../docs/jobs/adaptive-questions-2026-12-03/QUESTION-BANK.md', import.meta.url);
if (existsSync(BANK)) problems.push(...checkBank(readFileSync(BANK, 'utf8'), BANNED_ANYWHERE));
console.log(`${paths.length} paths of answers, ${reached.size} questions reached, ${Object.keys(Q.tests).length} tests`);
if (problems.length) { console.log('PROBLEMS:'); problems.forEach(p => console.log(' -', p)); process.exit(1); } else console.log('every path is whole');
