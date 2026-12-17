// BJS pre-trend test (event.mjs pretrends) against R didimputation (pretrends: leads and SEs) and fixest::wald
// on the same regression (joint F), numbers only, on synthetic seeded panels (test/pretrend-refs.R).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { did, dist, close } from './ref.mjs';
import { createEventStudy } from '../event.mjs';
const ev = createEventStudy({ did, dist });
const R = JSON.parse(readFileSync(new URL('./pretrend-refs.json', import.meta.url), 'utf8'));
const REL = 1e-6;
const arr = (x) => (Array.isArray(x) ? x : [x]);

for (const c of R.cases) for (const run of arr(c.runs)) {
  const leads = run.leads === 'all' ? 'all' : arr(run.leads);
  test('pre-trend ' + c.id + ' leads ' + leads + ': leads, SEs and Wald F match didimputation and fixest at 1e-6', () => {
    const p = ev.pretrends(c.data, { leads });
    assert.equal(p.ok, true, p.message);
    const r = run.r, e = arr(r.e), est = arr(r.est), se = arr(r.se);
    assert.deepEqual(p.leads.map((x) => x.e), e);
    e.forEach((_, i) => {
      assert.ok(close(p.leads[i].estimate, est[i], REL), c.id + ' est ' + p.leads[i].estimate + ' vs ' + est[i]);
      assert.ok(close(p.leads[i].se, se[i], REL), c.id + ' se ' + p.leads[i].se + ' vs ' + se[i]);
      assert.ok(close(est[i], arr(r.fixestEst)[i], 1e-9), 'didimputation and fixest agree');
    });
    assert.ok(close(p.wald.stat, r.waldF, REL), 'F ' + p.wald.stat + ' vs ' + r.waldF);
    assert.equal(p.wald.df1, r.df1); assert.equal(p.wald.df2, r.df2);
    assert.ok(close(p.wald.p, r.p, REL), 'p ' + p.wald.p + ' vs ' + r.p);
  });
}

test('pre-trend: a planted pre-trend is detected, a clean panel is not flagged', () => {
  const bad = ev.pretrends(R.cases.find((c) => c.id === 'pretrend').data);
  const ok = ev.pretrends(R.cases.find((c) => c.id === 'nt1').data);
  assert.ok(bad.wald.p < 0.001, 'planted trend p ' + bad.wald.p);
  assert.ok(ok.wald.p > 0.1);
  assert.match(bad.label, /Information only/);
});

test('pre-trend: a deliberate error (testing one lead where all were asked) is caught by the reference', () => {
  const c = R.cases[0], r = c.runs[0].r;
  // a subset of leads is not the all-leads answer
  const sub = ev.pretrends(c.data, { leads: [-2] });
  assert.ok(!close(sub.leads[0].estimate, r.est[r.e.indexOf(-2)], 1e-3));
});

test('pre-trend refusals', () => {
  const c = R.cases[0].data;
  for (const leads of [[1], [], 'some', [-40]]) assert.equal(ev.pretrends(c, { leads }).ok, false, String(leads));
  assert.equal(ev.pretrends(c, { alpha: 2 }).reason, 'bad-option');
  assert.equal(ev.pretrends(c, { anticipation: NaN }).reason, 'bad-option');
  assert.equal(ev.pretrends(c, { controlGroup: 'lasttreated' }).reason, 'bad-option');
  assert.equal(ev.pretrends(c, { leads: [-6, -5, -4, -3, -2, -1] }).reason, 'collinear', 'every lead listed');
});

test('pre-trend: the joint F does not depend on which lead is the reference; a subset notes its pooled leads', () => {
  const c = R.cases[0].data, all = ev.pretrends(c);
  const alt = ev.pretrends(c, { leads: [-5, -4, -3, -2, -1] });   // -6 as reference instead of -1
  assert.ok(close(alt.wald.stat, all.wald.stat, 1e-10));
  assert.ok(alt.notes.some((n) => n.includes('pooled')));
});

test('pre-trend: one cohort and non-integer periods', () => {
  const d = R.cases[0].data, keep = d.g.map((g) => g === 0 || g === 5);
  const one = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.filter((_, i) => keep[i])]));
  const a = ev.pretrends(one), b = ev.pretrends({ ...one, t: one.t.map((t) => t / 2), g: one.g.map((g) => g / 2) });
  assert.equal(a.ok, true); assert.deepEqual(a.leads.map((x) => x.e), [-4, -3, -2]);
  assert.deepEqual(b.leads.map((x) => x.e), [-2, -1.5, -1]);
  a.leads.forEach((x, i) => assert.ok(close(b.leads[i].estimate, x.estimate, 1e-10) && close(b.leads[i].se, x.se, 1e-10)));
  assert.ok(close(b.wald.stat, a.wald.stat, 1e-10));
});
