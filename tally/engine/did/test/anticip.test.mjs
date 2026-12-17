// Anticipation (effects may start a periods before g) in attGt, Sun-Abraham, imputation and the pre-trend
// test, against R did, fixest::sunab(ref.p = -1 - a) and didimputation with g shifted to g - a (numbers only;
// test/anticip-refs.R makes test/anticip-refs.json). Tolerance 1e-6 relative.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { did, dist, close } from './ref.mjs';
import { createEventStudy } from '../event.mjs';
const ev = createEventStudy({ did, dist });
const R = JSON.parse(readFileSync(new URL('./anticip-refs.json', import.meta.url), 'utf8'));
const REL = 1e-6;
const arr = (x) => (Array.isArray(x) ? x : [x]);

for (const c of R.cases) {
  const a = c.anticipation;
  for (const r of arr(c.did)) test(`attGt ${c.id} ${r.controlGroup}: cells and aggregates match R did at 1e-6`, () => {
    const f = did.attGt(c.data, { controlGroup: r.controlGroup, anticipation: a });
    assert.equal(f.ok, true, f.message);
    const g = arr(r.cells.g), t = arr(r.cells.t), att = arr(r.cells.att), se = arr(r.cells.se);
    assert.equal(f.cells.length, g.length);
    g.forEach((gv, i) => {
      const x = f.cells.find((q) => q.g === gv && q.t === t[i]);
      assert.ok(x, `g${gv} t${t[i]}`);
      assert.ok(close(x.att, att[i], REL, 1e-9) && close(x.se, se[i], REL, 1e-9), `g${gv} t${t[i]}: ${x.att} ${x.se} vs ${att[i]} ${se[i]}`);
    });
    for (const type of ['simple', 'group', 'dynamic', 'calendar']) {
      const A = did.aggregate(f, type, { bootstrap: false, smallSample: false }), X = r[type];
      assert.ok(close(A.overall.att, X.overall[0], REL, 1e-9) && close(A.overall.se, X.overall[1], REL, 1e-9), type + ' overall');
      if (type === 'simple') continue;
      const keys = arr(X.key);
      assert.equal(A.items.length, keys.length, type + ' items');
      keys.forEach((k, i) => {
        const it = A.items.find((q) => q.key === k);
        assert.ok(it && close(it.att, arr(X.att)[i], REL, 1e-9) && close(it.se, arr(X.se)[i], REL, 1e-9), type + ' ' + k);
      });
    }
  });

  test(`sunab ${c.id}: anticipation ${a}, reference e = ${-1 - a}, matches fixest at 1e-6`, () => {
    const s = ev.sunAbraham(c.data, { controlGroup: c.controlGroup, anticipation: a });
    assert.equal(s.ok, true, s.message);
    const rc = c.sunab.cells;
    assert.equal(s.cells.length, rc.name.length);
    rc.name.forEach((nm, i) => {
      let [, e, g] = nm.match(/^t::(-?\d+):cohort::(\d+)$/).map(Number);
      if (c.shifted) { e -= a; g += a; }   // R was given g - a with ref.p = -1
      const x = s.cells.find((q) => q.e === e && q.g === g);
      assert.ok(x, nm);
      assert.ok(close(x.estimate, rc.est[i], REL) && close(x.se, rc.se[i], REL), nm);
    });
    const rp = c.sunab.byPeriod;
    assert.equal(s.byPeriod.length, rp.name.length);
    rp.name.forEach((nm, i) => {
      const x = s.byPeriod.find((q) => q.e === Number(nm.replace('t::', '')) - (c.shifted ? a : 0));
      assert.ok(x && close(x.estimate, rp.est[i], REL) && close(x.se, rp.se[i], REL), nm);
    });
    assert.ok(close(s.overall.estimate, c.sunab.overall[0], REL) && close(s.overall.se, c.sunab.overall[1], REL), 'overall');
    assert.ok(!s.byPeriod.some((b) => b.e === -1 - a), 'reference period has no estimate');
    assert.ok(s.byPeriod.some((b) => b.e === -1), 'anticipation period is estimated');
  });

  test(`imputation ${c.id}: overall (t >= g) and every e >= ${-a} match didimputation (g - ${a}) at 1e-6`, () => {
    const b = ev.imputation(c.data, { anticipation: a });
    assert.equal(b.ok, true, b.message);
    assert.ok(close(b.overall.estimate, c.imputation.overall[0], REL), 'overall ' + b.overall.estimate + ' vs ' + c.imputation.overall[0]);
    assert.ok(close(b.overall.se, c.imputation.overall[1], REL), 'overall se ' + b.overall.se + ' vs ' + c.imputation.overall[1]);
    const rp = c.imputation.byPeriod;
    assert.deepEqual(b.byPeriod.map((x) => x.e), arr(rp.e));
    arr(rp.e).forEach((e, i) => {
      const x = b.byPeriod[i];
      assert.ok(close(x.estimate, arr(rp.est)[i], REL) && close(x.se, arr(rp.se)[i], REL), 'e ' + e);
    });
    assert.equal(b.byPeriod[0].e, -a);
  });

  test(`pretrends ${c.id}: leads below ${-a}, SEs and F match didimputation and fixest at 1e-6`, () => {
    const p = ev.pretrends(c.data, { anticipation: a });
    assert.equal(p.ok, true, p.message);
    const r = c.pretrends, e = arr(r.e);
    assert.deepEqual(p.leads.map((x) => x.e), e);
    assert.ok(e.every((v) => v < -a));
    e.forEach((_, i) => assert.ok(close(p.leads[i].estimate, arr(r.est)[i], REL) && close(p.leads[i].se, arr(r.se)[i], REL), 'lead ' + e[i]));
    assert.ok(close(p.wald.stat, r.waldF, REL) && p.wald.df1 === r.df1 && p.wald.df2 === r.df2 && close(p.wald.p, r.p, REL), 'F');
  });
}

test('deliberate errors: ignoring the anticipation misses every reference', () => {
  const c = R.cases[0], a = c.anticipation;
  const s = ev.sunAbraham(c.data, { controlGroup: c.controlGroup });
  assert.ok(!close(s.overall.estimate, c.sunab.overall[0], REL));
  const b = ev.imputation(c.data);
  assert.ok(!close(b.overall.estimate, c.imputation.overall[0], REL));
  // Averaging the anticipation periods into the overall effect (t >= g - a) is not the reference either.
  const b2 = ev.imputation(c.data, { anticipation: a });
  const all = b2.byPeriod.reduce((t, x) => t + x.n * x.estimate, 0) / b2.byPeriod.reduce((t, x) => t + x.n, 0);
  assert.ok(!close(all, c.imputation.overall[0], REL));
  const p = ev.pretrends(c.data);
  assert.notDeepEqual(p.leads.map((x) => x.e), arr(c.pretrends.e));
});

test('a cohort first treated after the last period but within the anticipation stays a cohort, never a control', () => {
  const c = R.cases.find((q) => q.id === 'a2.latecohort');
  const f = did.attGt(c.data, { anticipation: 2, controlGroup: 'nevertreated' });
  assert.ok(f.groups.includes(10));
  assert.ok(!did.attGt(c.data, { controlGroup: 'nevertreated' }).groups.includes(10), 'without anticipation it is never treated within the data');
});

test('anticipation refusals when too few pre-periods remain', () => {
  const d = { id: [], t: [], g: [], y: [] };
  [0, 0, 3, 3, 4, 4].forEach((gu, u) => [1, 2, 3, 4, 5].forEach((t) => { d.id.push(u); d.t.push(t); d.g.push(gu); d.y.push(Math.sin(u * 5 + t) + (gu && t >= gu ? 1 : 0)); }));
  // a = 3: every cohort has g - a at or before the first period.
  for (const f of [ev.sunAbraham, ev.imputation, ev.pretrends]) assert.equal(f(d, { anticipation: 3 }).reason, 'too-few-periods');
  // a = 2: cohort 3 is left out (g - a = 1), cohort 4 kept with one pre-period: estimates exist, no lead to test.
  const s = ev.sunAbraham(d, { anticipation: 2 });
  assert.equal(s.ok, true);
  assert.deepEqual([...new Set(s.cells.map((x) => x.g))], [4]);
  assert.equal(s.dropped.length, 2);
  assert.equal(ev.pretrends(d, { anticipation: 2 }).reason, 'too-few-periods');
  assert.equal(did.attGt(d, { anticipation: 3 }).ok, false);
  // Leads at or above -a are anticipation periods, not testable leads.
  const c = R.cases[0];
  assert.equal(ev.pretrends(c.data, { anticipation: 1, leads: [-1] }).ok, false);
  assert.match(ev.imputation(c.data, { anticipation: 1 }).notes.join(' '), /Relative period -1 is in the anticipation window/);
  assert.match(ev.pretrends(c.data, { anticipation: 2, leads: [-1] }).message, /anticipation window/);
  // An anticipation smaller than the period spacing acts as 0 and adds no window note.
  const half = ev.sunAbraham(c.data, { controlGroup: c.controlGroup, anticipation: 0.5 }), zero = ev.sunAbraham(c.data, { controlGroup: c.controlGroup });
  assert.ok(close(half.overall.estimate, zero.overall.estimate, 1e-12));
  assert.ok(!/anticipation window/.test(half.notes.join(' ')));
  assert.equal(did.attGt(d, { anticipation: 3 }).reason, 'too-few-periods');
});
