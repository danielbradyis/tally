// Job K: writes test/fixtures/observed-cases.json (each route's dataset and Tally's results), for
// test/make_observed_refs.py (SciPy and statsmodels) and test/observed.test.mjs. Run from tally/:
//   node tools/session-tester/test/make-observed-fixtures.mjs && python3 -I tools/session-tester/test/make_observed_refs.py
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { load } from './load.mjs';
const { C, O } = load(), out = resolve(import.meta.dirname, 'fixtures');
const W = { subjects: 'mice', subject: 'mouse', holder: 'cage', holders: 'cages' };
const none = { grouped: false }, cages = (H, per) => ({ grouped: true, H, per, assumed: false });
export const OBS_CASES = [
  ['fixed-number', { route: 'fixed', kind: 'number', fixed: 10, holders: none }, { route: 'fixed', kind: 'number', n: 15, typical: 10.9, centre: 10.9, sd: 2 }],
  ['fixed-score', { route: 'fixed', kind: 'score', fixed: 4, holders: none }, { route: 'fixed', kind: 'score', n: 25, typical: 4.6, centre: 4.6, sd: 1.4, lowest: 1, highest: 7 }],
  ['fixed-count-large', { route: 'fixed', kind: 'count', fixed: 20, holders: none }, { route: 'fixed', kind: 'count', n: 60, typical: 22, centre: 22, sd: 6 }],
  ['fixed-holders', { route: 'fixed', kind: 'number', fixed: 50, holders: cages(6, 4) }, { route: 'fixed', kind: 'number', n: 24, holders: { H: 6, per: 4 }, icc: 0.2, typical: 53, centre: 53, sd: 5 }],
  ['share-yesno', { route: 'share', kind: 'yesno', share: { ok: true, parts: [3, 1] }, holders: none }, { route: 'share', kind: 'yesno', n: 60, probs: [0.75, 0.25], shift: -0.1 }],
  ['share-cat', { route: 'share', kind: 'category', share: { ok: true, parts: [9, 3, 3, 1] }, holders: none }, { route: 'share', kind: 'category', n: 160, probs: [9 / 16, 3 / 16, 3 / 16, 1 / 16], shift: -0.08, shiftCat: 0 }],
  ['relate-pearson-set', { route: 'relate', kind: 'number', kind2: 'number', set: 'a', labelA: 'dose', labelB: 'weight', holders: none }, { route: 'relate', kind: 'number', kind2: 'number', n: 30, typical: 20, sd: 3, r: 0.45 }],
  ['relate-pearson', { route: 'relate', kind: 'number', kind2: 'number', set: 'both', labelA: 'a', labelB: 'b', holders: none }, { route: 'relate', kind: 'number', kind2: 'number', n: 18, typical: 5, sd: 1, r: 0.3 }],
  ['relate-spearman', { route: 'relate', kind: 'number', kind2: 'score', set: 'both', labelA: 'a', labelB: 'b', holders: none }, { route: 'relate', kind: 'number', kind2: 'score', n: 40, typical: 20, sd: 3, r: 0.4 }],
  ['agree-ba', { route: 'agree', kind: 'number', kind2: 'number', holders: none }, { route: 'agree', kind: 'number', n: 25, typical: 30, sd: 4 }],
  ['agree-kappa', { route: 'agree', kind: 'yesno', kind2: 'yesno', rate: true, holders: none }, { route: 'agree', kind: 'yesno', n: 50, typical: 40, rate: true }],
  ['agree-kappa-cat', { route: 'agree', kind: 'category', kind2: 'category', holders: none }, { route: 'agree', kind: 'category', n: 60 }],
  ['agree-wkappa', { route: 'agree', kind: 'score', kind2: 'score', rate: true, holders: none }, { route: 'agree', kind: 'score', n: 45, typical: 3, sd: 1.2, lowest: 1, highest: 5, rate: true }],
  ['groups-mixed', { route: 'groups', kind: 'number', groups: { labels: ['girls', 'boys'], by: 'sex', mixed: true }, holders: cages(8, 6) }, { route: 'groups', kind: 'number', n: 48, holders: { H: 8, per: 6 }, icc: 0.25, typical: 30, sd: 4, mixed: { labels: ['girls', 'boys'], delta: 2 } }],
  ['groups-mixed-score', { route: 'groups', kind: 'score', groups: { labels: ['girls', 'boys'], by: 'sex', mixed: true }, holders: cages(10, 4) }, { route: 'groups', kind: 'score', n: 40, holders: { H: 10, per: 4 }, icc: 0.2, typical: 3, sd: 1, lowest: 1, highest: 5, mixed: { labels: ['girls', 'boys'], delta: 0.6 } }],
  ['describe-number', { route: 'describe', kind: 'number', holders: none }, { route: 'describe', kind: 'number', n: 21, typical: 7.5, sd: 1.1 }],
  ['describe-holders', { route: 'describe', kind: 'number', holders: cages(5, 4) }, { route: 'describe', kind: 'number', n: 20, holders: { H: 5, per: 4 }, icc: 0.2, typical: 7.5, sd: 1.1 }],
  ['describe-yesno', { route: 'describe', kind: 'yesno', holders: none }, { route: 'describe', kind: 'yesno', n: 70, typical: 35 }],
];
const cases = OBS_CASES.map(([name, obs, spec], i) => {
  const ch = C.choose({ differs: 'no', words: W, obs, kind: obs.kind }), d = O.make(Object.assign({ seed: 1000 + i }, spec)), a = O.run(d, ch);
  return { name, choice: { id: ch.id, route: ch.route, label: ch.label, fixed: ch.fixed, probs: ch.probs, set: ch.set, summary: ch.summary, mixed: !!ch.mixed, groupNames: ch.groupNames }, columns: d.columns, rows: d.rows, tally: a };
});
if (import.meta.url === `file://${process.argv[1]}`) { writeFileSync(resolve(out, 'observed-cases.json'), JSON.stringify({ made_by: 'test/make-observed-fixtures.mjs', date: '2026-11-12', cases }, null, 1)); console.log('wrote', cases.length, 'cases'); }
export { cases };
