// The chooser grid (19 November 2026, Daniel: "69% of answer.."): every combination of the facts below is given to
// choice.js and ends in one of three ways: a named test the tester can run, a worded blocking answer (a reason in
// plain words, what to do instead, the answers that cause it), or empty. Used by test/grid.test.mjs and, to print
// the counts and the commonest causes, by: node tools/session-tester/test/grid.mjs (from tally/).
export const W = { measure: 'the result', subject: 'fly', subjects: 'flies', holder: 'vial', holders: 'vials', line_one: 'genotype' };
const pool = { kind: 'pool', one: 'pool', many: 'pools', perSide: 20, label: 'one value per pool', pooled: true, mixedSex: false, m: 10, U: 40 };
export const G = { kind: ['number', 'score', 'count', 'yesno', 'category', 'time'], amounts: ['one', 'amounts', 'others'], sexQ: ['yes', 'allow', undefined], second: ['no', 'yes'], lineQ: ['yes', 'allow', null],
  when: ['end', 'startend', 'daily'], course: ['last', 'speed', 'ns'], unit: ['subject', 'pool', 'shared'], cross: ['no', 'both'], several: [false, true],
  // tester wiring 4a: asked only for a time given in turn (again), and then only with shared holders (recognisable)
  again: ['nd', 'yes', 'no'], recognisable: ['nd', 'yes', 'no'] };
// B3: before and after, and matched pairs (not in G, so the grid's totals stay; walked on their own by b3.test.mjs and below)
export const PAIRED_FIXED = ['before', 'matched'];
// combinations that cannot occur: the course is asked only with readings over time; whether the event can happen again
// only for a time given in turn; whether each one can be told apart only after a yes to that, with shared holders
export const skip = a => (a.when === 'end' && a.course !== 'last') || (a.again !== 'nd' && !(a.kind === 'time' && a.cross === 'both'))
  || (a.recognisable !== 'nd' && !(a.again === 'yes' && a.unit === 'shared'));
// job no-guessing (Daniel, 4 Dec 2026, "we don't guess"): the paths where a fact that is asked was answered "Not sure" or
// "Not decided yet"; choice.js holds each of them as not_answered (no test, nothing assumed), and no other path
export const openPath = a => (a.when !== 'end' && a.course === 'ns') || (a.kind === 'time' && a.cross === 'both' && (a.again === 'nd' || (a.again === 'yes' && a.unit === 'shared' && a.recognisable === 'nd')));
// words a scientist would not use on the face of the blocking answer
export const STATS_WORDS = /ANOVA|factor|interaction|covariat|regression|\brank|strat|Holm|p value|\bmodel|coverage|row \d|Mantel|Kruskal|Wilcoxon|Fisher|chi-square|log-rank/i;
export function facts(a) {
  return { differs: 'yes', kind: a.kind, amounts: a.amounts, sexQ: a.sexQ, second: a.second, when: a.when, course: a.when === 'end' ? undefined : a.course, cross: a.cross, unsure: [], words: W, positive: true, sexApart: true, blocks: [], tied: [],
    lines: a.lineQ ? { count: 2, q: a.lineQ } : null, secondInfo: { name: 'diet', levels: 2, crossed: 'yes' }, reps: null, covariates: [], covariatesNot: [], unitAssumed: [], unitCautions: [], unitNote: '', again: a.again, recognisable: a.recognisable,
    rowUnit: a.unit === 'pool' ? Object.assign({}, pool) : null, holders: a.unit === 'shared' ? { shared: true, H: 20, perSide: 10, per: 4 } : { shared: false },
    several: a.several ? { rule: 'one', items: [{ label: 'result 1', kind: a.kind, role: 'main' }, { label: 'result 2', kind: a.kind === 'number' ? 'yesno' : 'number', role: 'main' }] } : null };
}
export function outcome(ch) {
  if (ch.id && !ch.describe) return 'test';
  const b = ch.blockers;
  if (b && b.reason && b.todo && b.code && b.code !== 'not_built' && b.answers && b.answers.length && b.answers.every(a => a.screen && a.what && a.instead) && !STATS_WORDS.test(b.reason + ' ' + b.todo)) return 'blocked';
  return 'empty';
}
export function run(C) {
  const keys = Object.keys(G), out = { total: 0, test: 0, blocked: 0, empty: 0, codes: {}, emptyWhy: {}, tests: {} };
  (function walk(i, a) {
    if (i < keys.length) { for (const v of G[keys[i]]) walk(i + 1, Object.assign({}, a, { [keys[i]]: v })); return; }
    if (skip(a)) return;
    out.total++;
    let ch; try { ch = C.choose(facts(a)); } catch (e) { ch = { id: null, unsupported: 'ERROR ' + e.message }; }
    const o = outcome(ch); out[o]++;
    if (o === 'test') out.tests[ch.id] = (out.tests[ch.id] || 0) + 1;
    if (o === 'blocked') out.codes[ch.blockers.code] = (out.codes[ch.blockers.code] || 0) + 1;
    if (o === 'empty') { const r = String(ch.unsupported || ch.label || '').split(/(?<=\.)\s/)[0].slice(0, 120); out.emptyWhy[r] = (out.emptyWhy[r] || 0) + 1; }
  })(0, {});
  return out;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const { load } = await import("./load.mjs"); const C0 = load().C, r = run(C0);
  console.log(`${r.total} combinations: ${r.test} named test, ${r.blocked} worded blocking answer, ${r.empty} empty`);
  console.log('blocking answers by code:', JSON.stringify(r.codes)); console.log('tests:', JSON.stringify(r.tests));
  { const XO = ['xover', 'logxover', 'xoverrank', 'mainlandgart'], keys = Object.keys(G);
    for (const cv of PAIRED_FIXED) { let n = 0, xo = 0; const t = {};
      (function walk(i, a) { if (i < keys.length) { for (const v of (keys[i] === 'cross' ? [cv] : G[keys[i]])) walk(i + 1, Object.assign({}, a, { [keys[i]]: v })); return; }
        if (skip(a)) return; n++; const ch = C0.choose(facts(a)); if (outcome(ch) === 'test') { t[ch.id] = (t[ch.id] || 0) + 1; if (XO.includes(ch.id)) xo++; } })(0, {});
      console.log(`cross ${cv}: ${n} combinations, ${xo} on a crossover analysis; tests:`, JSON.stringify(t)); } }
  Object.entries(r.emptyWhy).sort((x, y) => y[1] - x[1]).slice(0, 15).forEach(([k, n]) => console.log(String(n).padStart(6), k));
}
