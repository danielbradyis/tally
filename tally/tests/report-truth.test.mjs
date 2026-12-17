// plan-novice L5 (M7, 10 Dec 2026): report sentences say only what Tally did. Run: node tests/report-truth.test.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
require('../source/web/arrive.js');
const T = globalThis.TallyArrive;
const text = (state, ids) => T.fill(state).filter(f => !ids || ids.includes(f.id)).map(f => f.text).join('\n');
const seals = { plan: 'a3f9c2d17e8b4c0a9f1e2d3c4b5a69788776655443322110', planAt: '2 November 2026' };
const ids = ['2b', '4a', '4b', '5'];
const list = (n, groups, places) => Array.from({ length: n }, (_, i) => ({ id: 'u' + i, group: groups[i % groups.length], place: places ? places[Math.floor(i / groups.length) % places.length] : undefined }));

// (a) animal study with a Tally list: Tally allocated, the shelf is the user's word, numbering stays
const a = { species: 'mouse', factor: 'fed', groups: ['chow', 'high-protein'], placeWord: 'shelf', measure: 'muscle mass',
  allocation: { method: 'random', groups: ['chow', 'high-protein'], list: list(8, ['chow', 'high-protein'], ['top', 'bottom']), blocks: ['cage'], seed: 7, fingerprint: 'abcdef0123456789', constrained: false },
  codes: { perUnit: true, groupCodeForPreparations: false }, blinding: { conduct: 'no', assess: 'no' },
  sizing: { design: 'groups', method: 'Welch t', unit: 'subjects', perGroup: 4, total: 8, loss: 0.1, perGroupFinal: 5, totalFinal: 10, assumes: [{ id: 'effect size d', value: 0.5 }], convention: { what: 'the effect size', value: 0.5, ref: 'Lenth 2001' } } };
const ta = text({ A: a, seals }, ids);
assert.match(ta, /allocated to mice at random by Tally/);
assert.match(ta, /in every shelf used/);
assert.match(ta, /cage .*blocks.*analysis should include it/i);
assert.match(ta, /each mouse carried its own code/);
assert.match(ta, /a convention, not field evidence/);
assert.match(ta, /effect size d 0\.5/);
assert.match(ta, /Allowing for 10% expected to be lost.*10 mice in all/);
assert.match(ta, /Welch t/);
assert.ok(T.fill({ A: a, seals }).every(f => f.numbered === true), 'animal numbering');

// not balanced: no balance claim
const a2 = JSON.parse(JSON.stringify(a));
a2.allocation.list = [{ id: 1, group: 'chow', place: 'top' }, { id: 2, group: 'high-protein', place: 'bottom' }];
assert.doesNotMatch(text({ A: a2, seals }, ['4b']), /in every shelf used/);
assert.match(text({ A: a2, seals }, ['4b']), /not every .* in every shelf/);

// (b) classroom study, user allocated by hand: Tally never claims to have allocated
const b = { animal: false, orgs: ['people'], groups: ['old method', 'new method'], factor: 'given', measure: 'test score', blinding: { conduct: 'yes', assess: 'yes' } };
const sb = { A: b, seals, arrive: { howAlloc: 'hand' } };
const tb = text(sb, ids);
assert.match(tb, /by hand, not drawn at random and not by Tally/);
assert.doesNotMatch(tb, /allocated .* by Tally|random number generator|done by Tally, so no person/);
assert.doesNotMatch(tb, /cage|shelf|genotype|animal|mice/i);
assert.ok(T.fill(sb).every(f => f.numbered === false), 'no numbering outside animal studies');
assert.ok(T.questions({ A: b, seals }).some(q => q.id === 'howAlloc'), 'asks how groups were formed when nothing is recorded');
assert.doesNotMatch(text({ A: b, seals }, ['4a']), /by Tally/, 'nothing recorded: no Tally claim');

// (c) chemistry, place word "fume hood", a convention used
const c = { animal: false, orgs: ['chemicals'], groups: ['catalyst A', 'catalyst B'], factor: 'given', placeWord: 'fume hood', measure: 'yield',
  allocation: { method: 'random', list: list(8, ['catalyst A', 'catalyst B'], ['hood 1', 'hood 2']), blocks: [], seed: 3 },
  codes: { perUnit: false, groupCodeForPreparations: true }, blinding: { conduct: 'no', assess: 'no' },
  sizing: { design: 'groups', method: 'Welch t', unit: 'subjects', perGroup: 64, total: 128, loss: 0, totalFinal: 128, assumes: [], convention: { what: 'the effect size', value: 0.5, ref: 'Lenth 2001' } } };
const tc = text({ A: c, seals }, ids);
assert.match(tc, /in every fume hood used/);
assert.match(tc, /a convention, not field evidence/);
assert.match(tc, /group code hid which preparation was which; the individual units were not coded/);
assert.doesNotMatch(tc, /each .* carried its own code/);
assert.doesNotMatch(tc, /cage|shelf|genotype|animal|mice/i);
assert.doesNotMatch(tc, /Allowing for/, 'no loss allowance when loss is zero');
assert.ok(T.fill({ A: c, seals }).every(f => f.numbered === false));

// an empty allocation list is not a Tally allocation
const e = Object.assign({}, b, { allocation: { method: 'random', list: [] } });
assert.doesNotMatch(text({ A: e, seals }, ['4a', '5']), /allocated .*by Tally|done by Tally, so no person|Random\./);
// the .docx builds with awkward user text
const dx = T.docx({ A: Object.assign({}, c, { placeWord: 'hood <b>&' }), seals });
assert.ok(dx.length > 100);
console.log('report-truth: all passed');
