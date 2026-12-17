// Sun-Abraham and imputation estimators against R fixest::sunab and didimputation (numbers only) on
// synthetic seeded panels (test/event-refs.R makes test/event-refs.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { did, dist, close } from './ref.mjs';
import { createEventStudy } from '../event.mjs';
const ev = createEventStudy({ did, dist });
const R = JSON.parse(readFileSync(new URL('./event-refs.json', import.meta.url), 'utf8'));
const REL = 1e-6;

for (const c of R.cases) {
  test('sunab ' + c.id + ': cells, event study and overall match fixest at 1e-6', () => {
    const s = ev.sunAbraham(c.data, { controlGroup: c.controlGroup });
    assert.equal(s.ok, true);
    const rc = c.sunab.cells;
    assert.equal(s.cells.length, rc.name.length);
    rc.name.forEach((nm, i) => {
      const [, e, g] = nm.match(/^t::(-?\d+):cohort::(\d+)$/).map(Number);
      const x = s.cells.find((q) => q.e === e && q.g === g);
      assert.ok(x, nm);
      assert.ok(close(x.estimate, rc.est[i], REL), nm + ' est ' + x.estimate + ' vs ' + rc.est[i]);
      assert.ok(close(x.se, rc.se[i], REL), nm + ' se ' + x.se + ' vs ' + rc.se[i]);
    });
    const rp = c.sunab.byPeriod;
    assert.equal(s.byPeriod.length, rp.name.length);
    rp.name.forEach((nm, i) => {
      const x = s.byPeriod.find((q) => q.e === Number(nm.replace('t::', '')));
      assert.ok(close(x.estimate, rp.est[i], REL) && close(x.se, rp.se[i], REL), nm);
    });
    assert.ok(close(s.overall.estimate, c.sunab.overall[0], REL) && close(s.overall.se, c.sunab.overall[1], REL));
    assert.ok(!s.byPeriod.some((b) => b.e === -1), 'reference period has no estimate');
  });

  test('imputation ' + c.id + ': overall and per relative period match didimputation at 1e-6', () => {
    const b = ev.imputation(c.data);
    assert.equal(b.ok, true);
    assert.ok(close(b.overall.estimate, c.imputation.overall[0], REL) && close(b.overall.se, c.imputation.overall[1], REL));
    const rp = c.imputation.byPeriod;
    assert.equal(b.byPeriod.length, rp.e.length);
    rp.e.forEach((e, i) => {
      const x = b.byPeriod.find((q) => q.e === e);
      assert.ok(close(x.estimate, rp.est[i], REL), 'e ' + e + ' est');
      assert.ok(close(x.se, rp.se[i], REL), 'e ' + e + ' se');
    });
    // Identity: the overall effect is the observation-weighted mean of the per-period effects.
    const n = b.byPeriod.reduce((s, x) => s + x.n, 0);
    assert.ok(close(b.byPeriod.reduce((s, x) => s + x.n * x.estimate, 0) / n, b.overall.estimate, 1e-12));
  });
}

test('deliberate errors are caught by the references', () => {
  const c = R.cases[0];
  const s = ev.sunAbraham(c.data);
  // Equal cohort weights instead of cohort sizes.
  const e0 = s.cells.filter((x) => x.e === 0);
  const eq = e0.reduce((t, x) => t + x.estimate, 0) / e0.length;
  const want = c.sunab.byPeriod.est[c.sunab.byPeriod.name.indexOf('t::0')];
  assert.ok(!close(eq, want, REL));
  // Plain mean of the per-period imputation effects instead of the observation-weighted mean.
  const b = ev.imputation(c.data);
  const plainMean = b.byPeriod.reduce((t, x) => t + x.estimate, 0) / b.byPeriod.length;
  assert.ok(!close(plainMean, c.imputation.overall[0], REL));
  // Never-treated-only controls when the case asked for last-treated.
  const L = R.cases.find((q) => q.controlGroup === 'lasttreated');
  const wrong = ev.sunAbraham(L.data, { controlGroup: 'nevertreated' });
  assert.ok(!close(wrong.overall.estimate, L.sunab.overall[0], REL));
});

test('no never-treated unit: last cohort is the control, with a note', () => {
  const c = R.cases.find((q) => q.id === 'nolast');
  for (const f of [ev.sunAbraham(c.data), ev.imputation(c.data)]) {
    assert.equal(f.ok, true);
    assert.ok(f.notes.some((s) => s.includes('control group')));
    assert.equal(Math.max(...f.periods), 6);
  }
});

test('units treated in the first period are left out with a note (case first)', () => {
  const c = R.cases.find((q) => q.id === 'first');
  const s = ev.sunAbraham(c.data);
  assert.ok(s.dropped.length > 0 && s.notes.some((t) => t.includes('first treated')));
});

test('control group reported; non-integer periods group one relative period', () => {
  assert.equal(ev.sunAbraham(R.cases.find((q) => q.id === 'nolast').data).controlGroup, 'lasttreated (automatic)');
  assert.equal(ev.sunAbraham(R.cases[0].data).controlGroup, 'nevertreated');
  const id = [], t = [], g = [], y = [];
  const ts = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6], gs = [0, 0, 0.3, 0.3, 0.4, 0.4, 0, 0.3, 0.4];
  gs.forEach((gu, u) => ts.forEach((tv, k) => { id.push(u); t.push(tv); g.push(gu); y.push(Math.sin(u * 7 + k * 3) + (gu && tv >= gu ? 1 : 0)); }));
  for (const f of [ev.sunAbraham({ id, t, g, y }), ev.imputation({ id, t, g, y })]) {
    const es = f.byPeriod.map((b) => b.e);
    assert.equal(new Set(es).size, es.length);
    assert.ok(es.includes(0.1));
  }
});

test('refusals', () => {
  assert.equal(ev.sunAbraham(R.cases[0].data, { anticipation: -1 }).reason, 'bad-option');
  assert.equal(ev.imputation(R.cases[0].data, { anticipation: '1' }).reason, 'bad-option');
  const d = R.cases[0].data;
  assert.equal(ev.sunAbraham(d, { controlGroup: 'notyettreated' }).reason, 'bad-option');
  assert.equal(ev.imputation(d, { alpha: 1.5 }).reason, 'bad-option');
  const one = { id: [1, 1, 2, 2], t: [1, 2, 1, 2], g: [2, 2, 0, 0], y: [1, 3, 1, 1.5] };
  assert.equal(ev.sunAbraham(one, { controlGroup: 'lasttreated' }).reason, 'no-comparison-units');
  assert.equal(ev.sunAbraham({ ...one, y: [1, 3, 1, NaN] }).reason, 'missing-outcome');
  assert.equal(ev.imputation({ id: [1, 2, 3], t: [1, 1, 2], g: [0, 0, 0], y: [1, 2, 3] }).reason, 'unbalanced-panel');
  assert.equal(ev.imputation({ id: [1, 1, 2, 2], t: [1, 2, 1, 2], g: [0, 0, 0, 0], y: [1, 2, 3, 4] }).reason, 'no-treated');
  assert.throws(() => createEventStudy({ dist }));
});

test('intervals use the normal quantile and the label says information only', () => {
  const s = ev.sunAbraham(R.cases[1].data, { alpha: 0.1 });
  const z = dist.normInv(0.95);
  assert.ok(close(s.overall.upper - s.overall.estimate, z * s.overall.se, 1e-12));
  assert.match(s.label, /not the result/);
});
