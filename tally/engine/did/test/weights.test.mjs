// Sampling weights (one per unit) in attGt, Sun-Abraham, imputation and the pre-trend test, and gapped-period
// panels with time-varying covariates (did-6), against R (numbers only; test/weights-refs.R makes
// test/weights-refs.json): did 2.5.1 att_gt(weightsname =) and aggte, fixest 0.14.2 feols(sunab, weights =) on
// period ranks, didimputation 0.5.1 (wname =) and its pretrends with fixest wald, and the BJS Theorem 3 SE
// written out in R (see weights-refs.R: didimputation's SE uses the weights squared in the first stage).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { did, dist, close } from './ref.mjs';
import { createEventStudy } from '../event.mjs';
const ev = createEventStudy({ did, dist });
const R = JSON.parse(readFileSync(new URL('./weights-refs.json', import.meta.url), 'utf8'));
const REL = 1e-6;
const arr = (v) => (v == null || v === '' ? [] : Array.isArray(v) ? v : [v]);
const chk = (got, want, msg, rel = REL) => assert.ok(close(got, want, rel), msg + ': ' + got + ' vs ' + want);
const noW = (d) => { const { w, ...rest } = d; return rest; };

for (const c of R.cases) {
  const opts = { anticipation: c.anticipation };
  for (const s of c.cs) {
    const xs = arr(s.xs).filter(Boolean);   // R writes character(0) as [""]
    const data = { id: c.data.id, t: c.data.t, g: c.data.g, y: c.data.y, w: c.data.w, ...(xs.length ? { x: { x0: c.x0 } } : {}) };
    test('attGt weights ' + c.id + ' ' + s.controlGroup + ' ' + s.estMethod + ' ' + s.basePeriod + (xs.length ? ' x0' : '') + ': cells and four aggregates match R did at 1e-6', () => {
      const f = did.attGt(data, { controlGroup: s.controlGroup, estMethod: s.estMethod, anticipation: s.anticipation, basePeriod: s.basePeriod });
      assert.equal(f.ok, true, f.message);
      const live = arr(s.cells.se).map((v) => v !== null);   // R lists a universal base cell as 0 with no SE
      assert.equal(f.cells.length, live.filter(Boolean).length);
      arr(s.cells.g).forEach((g, i) => {
        if (!live[i]) return;
        const x = f.cells.find((q) => q.g === g && q.t === arr(s.cells.t)[i]);
        chk(x.att, arr(s.cells.att)[i], 'cell ' + g + ',' + x.t); chk(x.se, arr(s.cells.se)[i], 'cell se');
      });
      for (const ty of ['simple', 'group', 'dynamic', 'calendar']) {
        const a = did.aggregate(f, ty, { bootstrap: false, smallSample: false });
        chk(a.overall.att, s[ty].overall[0], ty + ' overall'); chk(a.overall.se, s[ty].overall[1], ty + ' overall se');
        arr(s[ty].key).forEach((k, i) => { if (arr(s[ty].se)[i] === null) return; const it = a.items.find((q) => q.key === k); chk(it.att, arr(s[ty].att)[i], ty + ' ' + k); chk(it.se, arr(s[ty].se)[i], ty + ' ' + k + ' se'); });
      }
      // Deliberate error: the weights left out move the overall effect away from R.
      const u = did.aggregate(did.attGt(noW(data), { controlGroup: s.controlGroup, estMethod: s.estMethod, anticipation: s.anticipation, basePeriod: s.basePeriod }), 'simple', { bootstrap: false });
      assert.ok(!close(u.overall.att, s.simple.overall[0], 1e-3), 'unweighted should differ');
    });
  }

  test('sunab ' + c.id + (c.weighted ? ' weighted' : '') + ': cells, covariates, by period and overall match fixest at 1e-6', () => {
    const s = ev.sunAbraham(c.data, { ...opts, controlGroup: c.controlGroup });
    assert.equal(s.ok, true, s.message);
    const rc = c.sunab.cells;
    assert.equal(s.cells.length, arr(rc.g).length);
    arr(rc.g).forEach((g, i) => {
      const x = s.cells.find((q) => q.g === g && q.t === arr(rc.t)[i]);
      assert.ok(x, 'cell ' + g + ',' + arr(rc.t)[i]);
      chk(x.estimate, arr(rc.est)[i], 'cell'); chk(x.se, arr(rc.se)[i], 'cell se');
    });
    arr(c.sunab.x.est).forEach((b, j) => { chk(s.covariates[j].estimate, b, 'coef ' + j); chk(s.covariates[j].se, arr(c.sunab.x.se)[j], 'coef se ' + j); });
    const rp = c.sunab.byPeriod;
    assert.deepEqual(s.byPeriod.map((q) => q.e), arr(rp.e));
    arr(rp.e).forEach((e, i) => { const x = s.byPeriod[i]; chk(x.estimate, arr(rp.est)[i], 'e ' + e); chk(x.se, arr(rp.se)[i], 'e ' + e + ' se'); });
    if (c.sunab.fixestByPeriod) arr(c.sunab.fixestByPeriod.est).forEach((v, i) => { chk(s.byPeriod[i].estimate, v, 'fixest own by period'); chk(s.byPeriod[i].se, arr(c.sunab.fixestByPeriod.se)[i], 'fixest own by period se'); });
    else assert.ok(c.id.startsWith('gap'));
    chk(s.overall.estimate, c.sunab.overall[0], 'overall'); chk(s.overall.se, c.sunab.overall[1], 'overall se');
    if (c.weighted) {
      assert.ok(s.notes.some((n) => n.startsWith('Sampling weights')));
      const u = ev.sunAbraham(noW(c.data), { ...opts, controlGroup: c.controlGroup });
      assert.ok(!close(u.overall.estimate, c.sunab.overall[0], 1e-3), 'unweighted should differ');
    }
  });

  test('imputation ' + c.id + (c.weighted ? ' weighted' : '') + ': estimates match didimputation, SEs the BJS formula at 1e-6', () => {
    const b = ev.imputation(c.data, opts);
    assert.equal(b.ok, true, b.message);
    const ri = c.imputation, own = ri.own;
    // R side: the implied weights reproduce the estimate (sum v y), so the SE formula uses the right v.
    arr(own.vy).forEach((v, i) => chk(v, arr(own.est)[i], 'R identity sum(v y) = estimate', 1e-9));
    arr(ri.x).forEach((v, j) => chk(b.covariates[j].coefficient, v, 'first stage ' + j));
    chk(b.overall.estimate, ri.overall[0], 'overall vs didimputation'); chk(b.overall.se, arr(own.se)[0], 'overall se');
    assert.equal(b.byPeriod.length, arr(ri.byPeriod.e).length);
    arr(ri.byPeriod.e).forEach((e, i) => {
      const x = b.byPeriod.find((q) => q.e === e);
      chk(x.estimate, arr(ri.byPeriod.est)[i], 'e ' + e); chk(x.se, arr(own.se)[i + 1], 'e ' + e + ' se');
    });
    if (!c.weighted) chk(b.overall.se, ri.overall[1], 'unweighted: overall se equals didimputation');
    else {
      assert.ok(!close(arr(own.vyDidimputation)[0], arr(own.est)[0], 1e-3), 'didimputation weights do not reproduce its estimate');
      assert.ok(b.notes.some((n) => n.includes('didimputation')));
      const u = ev.imputation(noW(c.data), opts);
      assert.ok(!close(u.overall.estimate, ri.overall[0], 1e-3), 'unweighted should differ');
    }
  });

  test('pretrends ' + c.id + (c.weighted ? ' weighted' : '') + ': leads, covariates, F and p match didimputation and fixest wald at 1e-6', () => {
    const p = c.pretrends;
    const r = ev.pretrends(c.data, opts);
    assert.equal(r.ok, true, r.message);
    assert.deepEqual(r.leads.map((l) => l.e), [...arr(p.e)].sort((a, b) => a - b));
    arr(p.e).forEach((e, i) => {
      const l = r.leads.find((q) => q.e === e);
      chk(l.estimate, arr(p.est)[i], 'lead ' + e); chk(l.se, arr(p.se)[i], 'lead se ' + e);
      chk(l.estimate, arr(p.fixestEst)[i], 'lead (fixest) ' + e); chk(l.se, arr(p.fixestSe)[i], 'lead se (fixest) ' + e);
    });
    if (p.x) arr(p.x.est).forEach((v, j) => { chk(r.covariates[j].estimate, v, 'cov ' + j); chk(r.covariates[j].se, arr(p.x.se)[j], 'cov se ' + j); });
    chk(r.wald.stat, p.waldF, 'F'); assert.equal(r.wald.df1, p.df1); assert.equal(r.wald.df2, p.df2); chk(r.wald.p, p.p, 'p');
  });
}

const base = R.cases.find((c) => c.id === 'w.x');
test('weights: scaled by a constant or all equal to 1 change nothing', () => {
  const scaled = { ...base.data, w: base.data.w.map((v) => 7 * v) };
  const ones = { ...base.data, w: base.data.w.map(() => 1) };
  for (const [fn, key] of [[ev.sunAbraham, 'overall'], [ev.imputation, 'overall'], [ev.pretrends, 'wald']]) {
    const a = fn(base.data), b = fn(scaled), u = fn(ones), n = fn(noW(base.data));
    const v = (r) => (key === 'wald' ? r.wald.stat : r.overall.estimate), s = (r) => (key === 'wald' ? r.wald.p : r.overall.se);
    assert.ok(close(v(a), v(b), 1e-9) && close(s(a), s(b), 1e-9), 'scale');
    assert.ok(close(v(u), v(n), 1e-12) && close(s(u), s(n), 1e-12), 'ones');
  }
  const f = (d) => did.aggregate(did.attGt(d), 'simple', { bootstrap: false }).overall;
  assert.ok(close(f(base.data).att, f(scaled).att, 1e-12) && close(f(base.data).se, f(scaled).se, 1e-12));
  assert.ok(close(f(ones).att, f(noW(base.data)).att, 1e-12) && close(f(ones).se, f(noW(base.data)).se, 1e-12));
});

test('weights: refusals', () => {
  const d = base.data;
  const vary = { ...d, w: d.w.map((v, i) => (i === 1 ? v + 1 : v)) };
  const zero = { ...d, w: d.w.map((v, i) => (i === 5 ? 0 : v)) };
  const nan = { ...d, w: d.w.map((v, i) => (i === 5 ? NaN : v)) };
  const short = { ...d, w: d.w.slice(1) };
  for (const fn of [did.attGt, ev.sunAbraham, ev.imputation, ev.pretrends]) {
    assert.equal(fn(vary).reason, 'weights-vary');
    assert.equal(fn(zero).reason, 'bad-weights');
    assert.equal(fn(nan).reason, 'bad-weights');
    assert.equal(fn(short).reason, 'bad-weights');
  }
  assert.equal(did.goodmanBacon(d).reason, 'weights-unsupported');
  assert.equal(did.twfe(d).reason, 'weights-unsupported');
});
