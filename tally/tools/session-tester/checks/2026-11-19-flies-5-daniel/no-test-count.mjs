// How many combinations of the chooser's facts end with no test, and why (19 November 2026, task part 4).
// Every combination of the facts below is given to choice.js; a combination with no id (or a description only) is
// counted, grouped by the first sentence of its reason. CHOICE=<path> runs another copy (the one before this change).
// The grid weighs every combination equally, which no real set of users does: read the counts as where the gaps are.
// Run from tally/: node tools/session-tester/checks/2026-11-19-flies-5-daniel/no-test-count.mjs
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
const root = resolve(import.meta.dirname, '..', '..'), tally = resolve(root, '..', '..');
const ctx = { console }; vm.createContext(ctx);
for (const f of [resolve(tally, 'source/web/stats.js'), process.env.CHOICE || resolve(root, 'choice.js'), resolve(root, 'observed.js')]) vm.runInContext(readFileSync(f, 'utf8'), ctx, { filename: f });
const C = ctx.TrialChoice, W = { measure: 'the result', subject: 'fly', subjects: 'flies', holder: 'vial', holders: 'vials', line_one: 'genotype' };
const pool = { kind: 'pool', one: 'pool', many: 'pools', perSide: 20, label: 'one value per pool', pooled: true, mixedSex: false, m: 10, U: 40 };
const G = { kind: ['number', 'score', 'count', 'yesno', 'category', 'time'], amounts: ['one', 'amounts', 'others'], sexQ: ['yes', 'allow', undefined], second: ['no', 'yes'], lineQ: ['yes', 'allow', null],
  when: ['end', 'startend', 'daily'], course: ['last', 'speed', 'ns'], unit: ['subject', 'pool', 'shared'], cross: ['no', 'both'], several: [false, true] };
const keys = Object.keys(G); let total = 0, none = 0; const why = new Map(), byFact = new Map();
(function walk(i, a) {
  if (i < keys.length) { for (const v of G[keys[i]]) walk(i + 1, Object.assign({}, a, { [keys[i]]: v })); return; }
  if (a.when === 'end' && a.course !== 'last') return;   // the course is asked only with readings over time
  total++;
  const f = { differs: 'yes', kind: a.kind, amounts: a.amounts, sexQ: a.sexQ, second: a.second, when: a.when, course: a.when === 'end' ? undefined : a.course, cross: a.cross, unsure: [], words: W, positive: true, sexApart: true, blocks: [], tied: [],
    lines: a.lineQ ? { count: 2, q: a.lineQ } : null, secondInfo: { name: 'diet', levels: 2, crossed: 'yes' }, reps: null, covariates: [], covariatesNot: [], unitAssumed: [], unitCautions: [], unitNote: '',
    rowUnit: a.unit === 'pool' ? Object.assign({}, pool) : null, holders: a.unit === 'shared' ? { shared: true, H: 20, perSide: 10, per: 4 } : { shared: false },
    several: a.several ? { rule: 'one', items: [{ label: 'result 1', kind: a.kind, role: 'main' }, { label: 'result 2', kind: a.kind === 'number' ? 'yesno' : 'number', role: 'main' }] } : null };
  let ch; try { ch = C.choose(f); } catch (e) { ch = { id: null, unsupported: 'ERROR ' + e.message }; }
  if (ch.id && !ch.describe) return;
  none++;
  const r = String(ch.unsupported || ch.label || '').replace(/\*\*/g, '').split(/(?<=\.)\s/)[0].slice(0, 150);
  why.set(r, (why.get(r) || 0) + 1);
  (ch.blockers ? ch.blockers.answers : []).forEach(x => byFact.set(x.screen, (byFact.get(x.screen) || 0) + 1));
})(0, {});
console.log(`${none} of ${total} combinations end with no test (${(100 * none / total).toFixed(1)}%)`);
[...why].sort((x, y) => y[1] - x[1]).slice(0, +(process.env.TOP || 12)).forEach(([r, n]) => console.log(`${String(n).padStart(6)}  ${r}`));
if (byFact.size) console.log('answers named as blocking (screen: combinations):', [...byFact].sort((x, y) => y[1] - x[1]).map(([s, n]) => `${s} ${n}`).join(', '));
