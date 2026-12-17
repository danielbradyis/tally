// ordinal-7: marginal effects of partial proportional-odds fits (slopes and factor contrasts, at given
// rows and averaged over the data) against an R delta method (test/r-po4.R, numDeriv Richardson on
// model.matrix rebuilt from new data) and VGAM margeff; the crossing refusal per effect.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createOrdinal } from '../ordinal.mjs';

const here = (p) => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const ord = createOrdinal({ la, dist });
const R2 = JSON.parse(readFileSync(here('./r-po2.json'))), R = JSON.parse(readFileSync(here('./r-po4.json')));
const near = (a, b, rel, abs, what) => assert.ok(Math.abs(a - b) <= abs + rel * Math.abs(b), `${what}: ${a} vs ${b}`);
const caseOf = (id) => R2.cases.find((c) => c.id === id);
const partialOf = (p, data) => { const c = caseOf(p.id); return ord.partial(ord.fit({ ...c.model, link: p.link }, data || c.data), { relax: [p.relax] }); };
const rowsOf = (c, idx) => idx.map((i) => Object.fromEntries(Object.keys(c.data).map((v) => [v, c.data[v][i - 1]])));
const key = (e) => e.variable + (e.type === 'contrast' ? ':' + e.to : '');
const same = (got, ref, what) => {
  got.estimate.forEach((v, k) => near(v, ref.estimate[k], 1e-6, 1e-9, what + ' estimate ' + k));
  got.se.forEach((v, k) => near(v, ref.se[k], 1e-5, 1e-10, what + ' se ' + k));
};

test('partial fits: marginal effects and SEs equal the R delta method (estimates 1e-6, SEs 1e-5), crossing effects refused alike', () => {
  let compared = 0, refused = 0;
  for (const p of R.margins) {
    const c = caseOf(p.id), pp = partialOf(p);
    assert.equal(pp.ok, true); near(pp.logLik, p.logLik, 0, 1e-7, 'logLik');
    for (const [mode, me, refs] of [['own', ord.margins(pp), p.own], ['given', ord.margins(pp, { at: rowsOf(c, p.atRows) }), p.given]]) {
      assert.equal(me.ok, true); assert.equal(me.effects.length, refs.length);
      for (const ref of refs) {
        const e = me.effects.find((x) => key(x) === key(ref)), what = `${p.id} ${p.link} ${p.relax} ${mode} ${key(ref)}`;
        if (ref.crossing) { assert.equal(e.ok, false, what); assert.equal(e.reason, 'crossing'); assert.deepEqual(e.rows, ref.crossing, what); assert.equal(e.average, undefined); refused++; continue; }
        assert.equal(e.ok, true, what);
        same(e.average, ref.average, what + ' average');
        if (mode === 'given') e.rows.forEach((r, i) => same(r, ref.rows[i], what + ' row ' + i)); else assert.equal(e.rows, undefined);
        // identities: effects add to 0 over the categories; z = estimate / SE
        near(e.average.estimate.reduce((t, v) => t + v, 0), 0, 0, 1e-12, what + ' sum');
        e.average.statistic.forEach((z, k) => near(z, e.average.estimate[k] / e.average.se[k], 1e-12, 0, what + ' z'));
        compared++;
      }
      assert.equal(me.refused, me.effects.filter((x) => !x.ok).length);
    }
    if (p.far) {
      const me = ord.margins(pp, { at: p.far.at });
      for (const ref of p.far.effects) {
        const e = me.effects.find((x) => key(x) === key(ref)), what = `far ${key(ref)}`;
        if (ref.crossing) { assert.equal(e.ok, false, what); assert.deepEqual(e.rows, ref.crossing, what); assert.equal(e.average, undefined); refused++; }
        else { assert.equal(e.ok, true, what); same(e.average, ref.average, what); compared++; }
      }
      assert.ok(me.refused > 0);
    }
  }
  assert.ok(compared >= 12, 'compared ' + compared); console.log(`# ${compared} effects compared, ${refused} refused in both`);
});

test('partial fits: slopes of linear columns equal VGAM margeff (estimates 1e-5: vglm stops short)', () => {
  for (const p of R.margins) {
    if (p.vglm.error) continue;
    const c = caseOf(p.id), pp = partialOf(p), v = p.vglm.column;
    const own = ord.margins(pp, { variables: [v] }).effects[0], given = ord.margins(pp, { variables: [v], at: rowsOf(c, p.atRows) }).effects[0];
    own.average.estimate.forEach((u, k) => near(u, p.vglm.average[k], 1e-5, 1e-8, `${p.id} ${p.relax} vglm average ${k}`));
    given.rows.forEach((r, i) => r.estimate.forEach((u, k) => near(u, p.vglm.rows[i][k], 1e-5, 1e-8, `${p.id} ${p.relax} vglm row ${i} ${k}`)));
  }
});

test('partial fits: x in other units rescales slopes exactly; contrasts unchanged', () => {
  const p = R.margins.find((q) => q.id === 'A' && q.relax === 'x'), c = caseOf('A');
  const a = ord.margins(partialOf(p)), b = ord.margins(partialOf(p, { ...c.data, x: c.data.x.map((v) => v * 1e3 + 1e4) }));
  a.effects.forEach((e, i) => {
    if (!e.ok) { assert.equal(b.effects[i].ok, false); return; }
    const s = e.type === 'slope' ? 1e3 : 1;
    e.average.estimate.forEach((u, k) => near(b.effects[i].average.estimate[k] * s, u, 1e-6, 1e-10, key(e) + ' estimate'));
    e.average.se.forEach((u, k) => near(b.effects[i].average.se[k] * s, u, 1e-5, 1e-10, key(e) + ' se'));
  });
  assert.throws(() => ord.margins(partialOf(p), { vcov: 'cluster' }), /cluster/);
});

test('partial fits: a contrast is refused when either level crosses, and lists each side', () => {
  // A with x and g both relaxed: crossing depends on x and the level, so a row can cross at the first
  // level only (from) or at the other level only (to); x found from the coefficients by a fine scan.
  // In A every level's crossing region lies inside level a's, so the to-only case uses c as first level.
  const c = caseOf('A');
  const setup = (order) => {
    const pp = ord.partial(ord.fit({ ...c.model, factors: { g: order } }, c.data), { relax: ['x', 'g'] });
    assert.equal(pp.ok, true);
    const col = (nm) => (pp.columns.find((q) => q.name === nm) || { coefficients: [0, 0, 0] }).coefficients, bx = col('x');
    const crosses = (x, g) => { const b = col('g' + g); return pp.thresholds.some((t, j) => j > 0 && t - x * bx[j] - b[j] <= pp.thresholds[j - 1] - x * bx[j - 1] - b[j - 1]); };
    const find = (want) => { for (let i = 1; i <= 100000; i++) for (const x of [i / 1000, -i / 1000]) if (want(x)) return x; return null; };
    return { pp, crosses, find };
  };
  const A = setup(['a', 'b', 'c']), xFrom = A.find((x) => A.crosses(x, 'a') && !A.crosses(x, 'b'));
  const C = setup(['c', 'a', 'b']), xTo = C.find((x) => !C.crosses(x, 'c') && C.crosses(x, 'a'));
  assert.ok(xFrom !== null && xTo !== null, 'rows found');
  const gb = ord.margins(A.pp, { variables: ['g'], at: [{ x: 0, g: 'a' }, { x: xFrom, g: 'c' }] }).effects.find((e) => key(e) === 'g:b');
  assert.equal(gb.ok, false); assert.equal(gb.reason, 'crossing'); assert.deepEqual(gb.rows, { from: [1], to: [] }); assert.equal(gb.average, undefined);
  const me = ord.margins(C.pp, { at: [{ x: 0, g: 'a' }, { x: xTo, g: 'b' }] }), ga = me.effects.find((e) => key(e) === 'g:a');
  assert.equal(ga.ok, false); assert.deepEqual(ga.rows, { from: [], to: [1] });
  assert.equal(me.refused, me.effects.filter((e) => !e.ok).length);
  const fine = ord.margins(A.pp, { at: [{ x: 0, g: 'b' }] });
  assert.equal(fine.refused, 0); assert.ok(fine.effects.every((e) => e.ok));
});
