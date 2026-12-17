// Number needed to treat with its interval by inverting Newcombe's method 10 interval of the risk difference (Altman 1998)
// against R 4.3.3, DescTools 0.99.60 BinomDiffCI(method = "score") (refs-batch1.json, cases B1.nnt.1 to 3: an interval
// clear of 0, one that crosses 0, and a zero cell with harm), rules that always hold, and every refusal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../tables.mjs';

const T = await load();
const REF = new Map(JSON.parse(readFileSync(new URL('./refs-batch1.json', import.meta.url), 'utf8')).cases.map(c => [c.id, c]));
const yn = (yes, n) => Array.from({ length: n }, (_, i) => (i < yes ? 'yes' : 'no'));
const G = (ec, nc, et, nt) => [{ name: 'control', values: yn(ec, nc) }, { name: 'treated', values: yn(et, nt) }];
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol.abs + tol.rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const run = (id, o) => { const a = REF.get(id).args; return T.nnt(G(a.eventsControl, a.nControl, a.eventsTreated, a.nTreated), o); };
// no number in an NNT result may be negative or NaN
const noNegative = r => { for (const v of [r.effect.estimate, ...Object.values(r.effect.interval)]) if (typeof v === 'number') assert.ok(v > 0, 'NNT value ' + v); };

for (const id of ['B1.nnt.1', 'B1.nnt.2', 'B1.nnt.3']) test(id + ': risks, difference with Newcombe interval, NNT and its interval', () => {
  const c = REF.get(id), e = c.expect, r = run(id);
  assert.equal(r.ok, true); assert.equal(r.analysis, 'nnt'); assert.equal(r.event, 'unwanted'); assert.equal(r.effect.level, c.args.conf);
  near(r.groups[0].share, e.riskControl, c.tol, 'riskControl'); near(r.groups[1].share, e.riskTreated, c.tol, 'riskTreated');
  near(r.riskDifference.estimate, e.rd, c.tol, 'rd'); near(r.riskDifference.ci[0], e.rdLower, c.tol, 'rdLower'); near(r.riskDifference.ci[1], e.rdUpper, c.tol, 'rdUpper');
  near(r.riskDifference.ci[0], e.handRdLower, c.tol, 'handRdLower'); near(r.riskDifference.ci[1], e.handRdUpper, c.tol, 'handRdUpper');
  // R's nnt is signed (negative = harm); the engine gives the size and the direction
  near(r.effect.estimate, Math.abs(e.nnt), c.tol, 'nnt'); assert.equal(r.effect.direction, e.nnt > 0 ? 'benefit' : 'harm');
  const v = r.effect.interval;
  assert.equal(v.crossesZero, e.crossesZero);
  if (e.crossesZero) {
    assert.equal(e.nntLower, null); assert.equal(e.nntUpper, null);
    near(v.benefitFrom, e.nntBenefitFrom, c.tol, 'nntBenefitFrom'); near(v.harmFrom, e.nntHarmFrom, c.tol, 'nntHarmFrom');
    assert.deepEqual(Object.keys(v).sort(), ['benefitFrom', 'crossesZero', 'harmFrom']);   // no from/to pair that could be read as one closed interval
  } else {
    assert.equal(v.direction, r.effect.direction);
    near(v.from, Math.min(Math.abs(e.nntLower), Math.abs(e.nntUpper)), c.tol, 'from'); near(v.to, Math.max(Math.abs(e.nntLower), Math.abs(e.nntUpper)), c.tol, 'to');
    assert.ok(v.from <= r.effect.estimate && r.effect.estimate <= v.to);
  }
  noNegative(r);
  assert.deepEqual(r.counts.byGroup, [c.args.nControl, c.args.nTreated]);
});

test('rules that always hold', () => {
  const tol = { rel: 1e-12, abs: 1e-14 }, a = run('B1.nnt.1');
  // the event wanted: benefit and harm change places, the sizes stay
  const w = run('B1.nnt.1', { event: 'wanted' });
  assert.equal(w.effect.direction, 'harm'); near(w.effect.estimate, a.effect.estimate, tol, 'size');
  near(w.riskDifference.estimate, -a.riskDifference.estimate, tol, 'difference'); near(w.riskDifference.ci[0], -a.riskDifference.ci[1], tol, 'ci');
  near(w.effect.interval.from, a.effect.interval.from, tol, 'from'); near(w.effect.interval.to, a.effect.interval.to, tol, 'to'); assert.equal(w.effect.interval.direction, 'harm');
  // swapping the groups does the same
  const c = REF.get('B1.nnt.1').args, sw = T.nnt(G(c.eventsTreated, c.nTreated, c.eventsControl, c.nControl));
  assert.equal(sw.effect.direction, 'harm'); near(sw.effect.interval.to, a.effect.interval.to, tol, 'swapped to');
  // crossing 0 with the event wanted: the two rays change places
  const x = run('B1.nnt.2'), xw = run('B1.nnt.2', { event: 'wanted' });
  near(xw.effect.interval.benefitFrom, x.effect.interval.harmFrom, tol, 'rays'); near(xw.effect.interval.harmFrom, x.effect.interval.benefitFrom, tol, 'rays');
  // the same as fisher's risk difference (group 2 minus group 1) with the sign turned
  const f = T.fisher(G(c.eventsControl, c.nControl, c.eventsTreated, c.nTreated)).other.riskDifference;
  near(a.riskDifference.estimate, -f.estimate, tol, 'fisher rd'); near(a.riskDifference.ci[0], -f.ci[1], tol, 'fisher ci');
  // equal shares: no direction, NNT infinite, the interval through infinity with two positive rays
  const eq = T.nnt(G(5, 20, 10, 40));
  assert.equal(eq.ok, true); assert.equal(eq.effect.estimate, Infinity); assert.equal(eq.effect.direction, 'none'); assert.equal(eq.effect.interval.crossesZero, true);
  assert.ok(eq.effect.interval.benefitFrom > 1 && eq.effect.interval.harmFrom > 1);
  // every 2 x 2 table up to 7 per group: never negative, never NaN, estimate inside its interval, at least 1
  let tables = 0;
  for (let nc = 1; nc <= 7; nc++) for (let nt = 1; nt <= 7; nt++) for (let ec = 0; ec <= nc; ec++) for (let et = 0; et <= nt; et++) {
    const r = T.nnt(G(ec, nc, et, nt));
    if (ec + et === 0 || ec + et === nc + nt) { assert.equal(r.reason, 'one_outcome'); continue; }
    assert.equal(r.ok, true, `${ec}/${nc} ${et}/${nt}`); noNegative(r); tables++;
    const v = r.effect.interval, d = r.riskDifference;
    assert.ok(d.ci[0] <= d.estimate && d.estimate <= d.ci[1] && d.ci[0] >= -1 && d.ci[1] <= 1);
    assert.ok(r.effect.estimate >= 1 - 1e-12);
    if (v.crossesZero) assert.ok(v.benefitFrom >= 1 - 1e-12 && v.harmFrom >= 1 - 1e-12 && (r.effect.direction === 'none' || r.effect.estimate >= (r.effect.direction === 'benefit' ? v.benefitFrom : v.harmFrom)));
    else assert.ok(v.direction === r.effect.direction && v.from >= 1 - 1e-12 && v.from <= r.effect.estimate && r.effect.estimate <= v.to);
  }
  assert.ok(tables > 1000);
});

test('invalid input is refused with a reason, never a number', () => {
  for (const bad of [null, undefined, 'x', [], [{ name: 'a', values: ['yes', 'no'] }], [...G(1, 3, 2, 3), { name: 'c', values: ['yes'] }]]) assert.deepEqual(T.nnt(bad), { ok: false, analysis: 'nnt', reason: 'wrong_number_of_groups' });
  assert.equal(T.nnt([{ name: 'a', values: ['yes', 'no'] }, null]).reason, 'values_not_numbers');
  assert.equal(T.nnt([{ name: 'a', values: ['yes', 'maybe'] }, { name: 'b', values: ['yes', 'no'] }]).reason, 'values_not_yes_no');
  assert.equal(T.nnt([{ name: 'a', values: [2, 0] }, { name: 'b', values: [1, 0] }]).reason, 'values_not_yes_no');
  assert.equal(T.nnt([{ name: 'cages', values: [['yes', 'no'], ['no']] }, { name: 'b', values: ['yes', 'no'] }]).reason, 'values_not_yes_no');   // nested, not one value per unit
  const empty = T.nnt([{ name: 'a', values: [] }, { name: 'b', values: ['yes', 'no'] }]);
  assert.equal(empty.reason, 'empty_group'); assert.deepEqual(empty.counts.byGroup, [0, 2]);
  assert.equal(T.nnt([{ name: 'a', values: [] }, { name: 'b', values: [] }]).reason, 'empty_group');   // the empty table
  assert.equal(T.nnt([{ name: 'a', values: [null, ''] }, { name: 'b', values: ['yes', 'no'] }]).reason, 'empty_group');
  assert.equal(T.nnt(G(0, 5, 0, 6)).reason, 'one_outcome'); assert.equal(T.nnt(G(5, 5, 6, 6)).reason, 'one_outcome');
  assert.equal(T.nnt(G(1, 5, 2, 6), { event: 'bad' }).reason, 'bad_event');
  assert.equal(T.nnt(G(1, 5, 2, 6), { missing: { counts: [1], reason: 'unrelated' } }).reason, 'bad_missing_counts');
});
