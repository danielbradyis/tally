/* ARRIVE 2.0 honesty and tense: an unsealed plan with no results reads in the future tense and claims nothing sealed,
   stamped or decided in advance; unknown answers and placeholder approvals never count as completed.
   Run from tally/: node tests/arrive-honesty.test.cjs
   MIT License, Copyright (c) 2026 Daniel Brady. */
'use strict';
const assert = require('assert');
require('../source/web/arrive.js');
const T = globalThis.TallyArrive;
const W = require('../source/web/report-writer.js');
let passed = 0;
const ok = (c, m) => { assert.ok(c, m); passed++; };
const A = { species: 'mouse', strain: 'C57BL/6J', count: 24, factor: 'fed', groups: ['chow', 'high-protein'], noControl: false, measure: 'muscle mass', direction: 'up', exclusion: { rules: 'sample damaged' } };
const row = (rows, id) => rows.find(r => r.id === id);
const planState = extra => Object.assign({ A: Object.assign({}, A), design: { G: 2, k: 1, perGroup: 12 }, seals: {}, stage: 'plan', tense: 'future' }, extra);

/* arriveState: no results means a plan */
const bp = { title: 'T', species: 'mouse', unit: { one: 'mouse', many: 'mice' }, measures: [] };
let st = W.arriveState(bp, {}, {});
ok(st.stage === 'plan' && st.tense === 'future', 'no results: plan, future');
st = W.arriveState(bp, null, {});
ok(st.stage === 'plan' && st.tense === 'future', 'null results: plan, future');

/* plan only, nothing sealed */
let rows = T.fill(planState({ A: Object.assign({}, A, { arrive: { exclusion: 'notset', blindConduct: 'unknown', blindAssess: 'unknown', source: 'unknown', health: 'unknown', data: 'unknown', committee: 'Pending', licence: 'TBC' } }) }));
const all = rows.map(r => r.text).join(' | ');
ok(!/sealed in the plan|stamped|before the data|in advance|declared/i.test(all.replace(/No exclusion rules were decided in advance\./, '')), 'no sealed or advance claims: ' + all);
ok(!/Nothing was decided in advance/.test(all) && !/Exclusion rules set in advance/.test(all), 'no notset sentence');
ok(!/Approved by/.test(row(rows, '14').text), 'placeholder committee is not an approval');
ok(row(rows, '14').status !== 'filled', 'item 14 not filled by placeholders');
const r5 = row(rows, '5');
ok(r5.status === 'missing' || r5.status === 'partly', 'item 5 not filled by unknown answers or an unsealed note');
ok(row(rows, '20').status === 'missing', 'unknown data sharing does not count');
ok(/will be|to be/.test(all), 'future tense present');
ok(/Analysis: to be run/.test(r5.text), 'analysis note future');

/* a real committee without explicit approval stays partial; explicit approval in plan stage is planned */
rows = T.fill(planState({ A: Object.assign({}, A, { arrive: { committee: 'Animal Ethics Board', licence: 'AB-12' } }) }));
ok(/Committee recorded: Animal Ethics Board/.test(row(rows, '14').text) && row(rows, '14').status === 'partly', 'unconfirmed committee stays partial');
rows = T.fill(planState({ A: Object.assign({}, A, { arrive: { committee: 'Animal Ethics Board', licence: 'AB-12', approved: true } }) }));
ok(/To be approved by Animal Ethics Board/.test(row(rows, '14').text), 'planned committee');

/* end stage, sealed: reads as before */
const sealed = { plan: 'a3f9c2d17e8b4c0a9f1e2d3c4b5a69788776655443322110', planAt: '2 November 2026' };
rows = T.fill({ A: Object.assign({}, A, { arrive: { committee: 'Animal Ethics Board', licence: 'AB-12', approved: true, blindConduct: 'no', blindAssess: 'no' } }), design: { G: 2, k: 1, perGroup: 12 }, seals: sealed, stage: 'end', tense: 'past', results: { n: [12, 12] } });
ok(/set before the experiment and sealed in the plan/.test(row(rows, '3a').text), 'sealed exclusion claim kept');
ok(/Approved by Animal Ethics Board/.test(row(rows, '14').text), 'approved kept');
ok(/stamped before the data/.test(row(rows, '5').text), 'item 5 sealed kept');
ok(/did not know the groups/.test(row(rows, '5').text), 'past tense');

/* after-data plan never says stamped */
rows = T.fill({ A, design: { G: 2, k: 1, perGroup: 12 }, seals: Object.assign({ planAfterData: true }, sealed), stage: 'end', tense: 'past', results: { n: [12, 12] } });
ok(!/stamped|sealed in the plan|before the data/.test(rows.map(r => r.text).join(' ')), 'after-data plan: no stamped claims');
console.log(passed + ' checks passed');
