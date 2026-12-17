// Robust errors, type 3 tests and fixed-effect estimates on fits with absorbed fixed effects
// (absorb.mjs, lm-7) against (1) R (lm7-refs.json, made by lm7-refs.R: sandwich and clubSandwich
// on the dummy-variable lm, car::Anova type 3, fixest 0.14 feols vcov "hetero" and fixef) at 1e-8,
// and (2) the dummy path in JavaScript at 1e-10. Run: node --test test/lm7.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createAbsorb } from '../absorb.mjs';
import { createRobust } from '../robust.mjs';
import { createLm } from '../lm.mjs';
import { loadDist } from '../boost-dist.mjs';
import { panel } from './lm6-panel.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const ab = createAbsorb({ la, dist }), robust = createRobust({ la, dist }), lm = createLm({ la, dist });
const R = JSON.parse(readFileSync(here('lm7-refs.json'), 'utf8'));

const near = (got, want, what, rel = 1e-8) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want) + 1e-14, `${what}: got ${got}, expected ${want}`);
// The data of lm7-refs.R.
const d = panel(40, 6, 11);
d.g = d.grp.map(g => ['a', 'b', 'c'][+g.slice(1) % 3]);
d.h = d.x1.map((_, i) => ['p', 'q'][i % 2]);
d.cl = d.unit.map(u => 'R' + (+u.slice(1) % 6));
const within = (terms, fe, more = {}) => ab.fit({ response: 'y', terms, ...more }, d, { fixedEffects: fe, method: 'within' });
// The dummy fit seen as a plain lm fit (no carried fixed effects), for the full-covariance path.
const dummies = (terms, fe, more = {}) => ({ ...ab.fit({ response: 'y', terms, ...more }, d, { fixedEffects: fe, method: 'dummies' }), absorption: undefined });

test('R: HC0 to HC3 on absorbed fits equal sandwich on the dummy lm; HC1 equals fixest hetero', () => {
  assert.equal(within(['x1', 'x2', 'unit', 'time'], ['unit', 'time']).nUsed, R.n);
  for (const [key, terms, fe, more] of [['hc2way', ['x1', 'x2', 'unit', 'time'], ['unit', 'time'], {}], ['hc2wayW', ['x1', 'x2', 'unit', 'time'], ['unit', 'time'], { weights: 'w' }],
    ['hc3way', ['x1', 'x2', 'unit', 'time', 'grp'], ['unit', 'time', 'grp'], {}]]) {
    const f = within(terms, fe, more);
    near(f.coefficients[0], R[key].coef[0], key + ' x1');
    for (const type of ['HC0', 'HC1', 'HC2', 'HC3']) {
      const c = robust.coefficients(f, { type });
      assert.equal(c.defined, true, key + type);
      ['x1', 'x2'].forEach((name, a) => near(c.row(name).se, R[key][type][a], `${key} ${type} ${name}`));
    }
  }
  const h = robust.coefficients(within(['x1', 'x2', 'unit', 'time'], ['unit', 'time']), { type: 'HC1' });
  ['x1', 'x2'].forEach((name, a) => near(h.row(name).se, R.hetero[a], 'hetero ' + name));
  const hw = robust.coefficients(within(['x1', 'x2', 'unit', 'time'], ['unit', 'time'], { weights: 'w' }), { type: 'HC1' });
  ['x1', 'x2'].forEach((name, a) => near(hw.row(name).se, R.heteroW[a], 'hetero weighted ' + name));
});

test('R: CR2 on absorbed fits equals clubSandwich on the dummy lm (se, Satterthwaite df, HTZ)', () => {
  const f = within(['x1', 'g', 'x2', 'unit', 'time'], ['unit', 'time']);
  for (const cl of ['unit', 'time', 'cl']) {
    const r = R['cr2_' + cl], c = robust.coefficients(f, { type: 'CR2', cluster: cl });
    ['x1', 'x2'].forEach((name, a) => { near(c.row(name).se, r.se[a], `CR2 ${cl} se ${name}`); near(c.row(name).df, r.df[a], `CR2 ${cl} df ${name}`); });
    const rowsG = f.names.map((n, j) => j).filter(j => f.names[j].startsWith('g')).map(j => f.names.map((_, l) => +(l === j)));
    const w = robust.wald(f, rowsG, { type: 'CR2', cluster: cl });
    assert.equal(w.method, 'HTZ');
    near(w.F, r.gF, `HTZ ${cl} F`); near(w.df2, r.gdf2, `HTZ ${cl} df2`); near(w.p, r.gp, `HTZ ${cl} p`, 1e-7);
  }
});

test('R: type 3 on absorbed fits equals car::Anova type 3 (classical and HC3) on the dummy lm', () => {
  const f = within(['x1', 'g', 'h', 'g:h', 'unit', 'time'], ['unit', 'time']);
  const a = ab.anova(f, { type: 3 }), r = robust.anova(f, { type: 3, robust: 'HC3' });
  ['x1', 'g', 'h', 'g:h'].forEach((t, i) => {
    assert.equal(a.row(t).df, R.type3.df[i], t);
    near(a.row(t).F, R.type3.F[i], 'type 3 F ' + t); near(a.row(t).p, R.type3.p[i], 'type 3 p ' + t, 1e-7);
    near(r.row(t).F, R.type3HC3.F[i], 'type 3 HC3 F ' + t); near(r.row(t).p, R.type3HC3.p[i], 'type 3 HC3 p ' + t, 1e-7);
  });
  assert.equal(a.row('unit'), undefined, 'fixed effects are not tested');
});

test('R: fixed-effect estimates equal fixest::fixef (references as fixest)', () => {
  const check = (f, ref, what) => {
    const fx = f.fixef();
    assert.equal(fx.available, true, what);
    Object.entries(ref).forEach(([label, { levels, values }], q) => {
      const mine = fx.fixedEffects[q];
      assert.equal(mine.label, label, what);
      levels.forEach((lev, i) => near(mine.estimates[mine.levels.indexOf(lev)], values[i], `${what} ${label} ${lev}`, 1e-8));
    });
    return fx;
  };
  check(within(['x1', 'x2', 'unit', 'time'], ['unit', 'time']), R.fixef2, 'two-way');
  // Rows reordered as in lm7-refs.R, so the first-met reference level differs from the first sorted one.
  const n = d.y.length, perm = Array.from({ length: n }, (_, i) => (i * 37 + 3) % n);
  const ds = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, perm.map(i => v[i])]));
  const fsh = ab.fit({ response: 'y', terms: ['x1', 'x2', 'unit', 'time'] }, ds, { fixedEffects: ['unit', 'time'], method: 'within' });
  const ref = check(fsh, R.fixef2Shuffled, 'two-way, rows reordered').fixedEffects[1];
  assert.equal(ref.estimates[ref.levels.indexOf(ds.time[0])], 0, 'reference: the time level of the first row');
  assert.notEqual(ds.time[0], 't0');
  check(within(['x1', 'x2', 'time', 'unit'], ['time', 'unit'], { weights: 'w' }), R.fixef2W, 'two-way weighted, time first');
  check(within(['x1', 'x2', 'unit'], ['unit']), R.fixef1, 'one-way');
  const keep = d.unit.map((u, i) => { const un = +u.slice(1), tn = +d.time[i].slice(1); return (un < 20 && tn < 3) || (un >= 20 && tn >= 3); });
  const dd = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.filter((_, i) => keep[i])]));
  const fs = ab.fit({ response: 'y', terms: ['x1', 'x2', 'unit', 'time'] }, dd, { fixedEffects: ['unit', 'time'], method: 'within' });
  assert.equal(check(fs, R.fixefSplit, 'two components').fixedEffects[1].references, 2);
  assert.equal(within(['x1', 'unit', 'time', 'grp'], ['unit', 'time', 'grp']).fixef().reason, 'more-than-two-fixed-effects');
});

test('within equals dummies at 1e-10: HC0 to HC4, CR2 (se, df), type 2 and 3 (classical, HC3, CR2, CR1)', () => {
  const designs = [[['x1', 'x2', 'unit'], ['unit'], {}], [['unit', 'x1', 'time', 'x2'], ['unit', 'time'], {}], [['x1', 'g', 'h', 'g:h', 'unit', 'time'], ['unit', 'time'], {}],
    [['x1', 'x2', 'unit', 'time', 'grp'], ['unit', 'time', 'grp'], {}], [['x1', 'g', 'x1:g', 'unit', 'time'], ['unit', 'time'], { weights: 'w' }]];
  for (const [terms, fe, more] of designs) {
    const fw = within(terms, fe, more), fd = dummies(terms, fe, more), what = terms.join('+');
    const opts = [{ type: 'HC0' }, { type: 'HC1' }, { type: 'HC2' }, { type: 'HC3' }, { type: 'HC4' }, ...(more.weights ? [] : [{ type: 'CR2', cluster: 'unit' }, { type: 'CR2', cluster: 'time' }, { type: 'CR2', cluster: 'cl' }])];
    for (const o of opts) {
      const cw = robust.coefficients(fw, o), cd = robust.coefficients(fd, o);
      for (const r of cw.rows) { if (!Number.isFinite(r.estimate)) continue; near(r.se, cd.row(r.name).se, `${what} ${o.type} ${o.cluster ?? ''} se ${r.name}`, 1e-10); near(r.df, cd.row(r.name).df, `${what} ${o.type} df ${r.name}`, 1e-10); }
    }
    for (const type of [2, 3]) {
      const a = ab.anova(fw, { type }), b = lm.anova(fd, { type });
      for (const r of a.rows) { near(r.F, b.row(r.term).F, `${what} type ${type} F ${r.term}`, 1e-10); near(r.ss, b.row(r.term).ss, `${what} type ${type} SS ${r.term}`, 1e-10); }
      for (const o of [{ robust: 'HC3' }, ...(more.weights ? [] : [{ robust: 'CR2', cluster: 'cl' }])]) {
        const rw = robust.anova(fw, { type, ...o }), rd = robust.anova(fd, { type, ...o });
        for (const r of rw.rows) { near(r.F, rd.row(r.term).F, `${what} robust ${type} ${o.robust} F ${r.term}`, 1e-10); near(r.df2, rd.row(r.term).df2, `${what} robust ${type} df2 ${r.term}`, 1e-10); }
      }
    }
  }
});

// Faults found on the way (old code: a TypeError, and K counted in full).
test('robust.anova with CR1 on the dummy path of absorb: type 2 with an interaction and type 3 keep the fixed-effect convention', () => {
  const terms = ['x1', 'g', 'h', 'g:h', 'unit', 'time'], fe = ['unit', 'time'];
  const fw = within(terms, fe), fd = ab.fit({ response: 'y', terms }, d, { fixedEffects: fe, method: 'dummies' });
  for (const type of [2, 3]) {
    const a = robust.anova(fw, { type, robust: 'CR1', cluster: 'unit' }), b = robust.anova(fd, { type, robust: 'CR1', cluster: 'unit' });
    for (const r of a.rows) near(b.row(r.term).F, r.F, `CR1 type ${type} ${r.term}`, 1e-10);
  }
});

test('absorbed refusals and edge cases', () => {
  // CR2 with case weights: refused (not built for absorbed fits).
  assert.throws(() => robust.vcov(within(['x1', 'unit'], ['unit'], { weights: 'w' }), { type: 'CR2', cluster: 'unit' }), /CR2 with case weights/);
  // A singleton unit has leverage 1 in the dummy fit: HC2 and HC3 undefined, HC1 defined.
  const s = { ...d, unit: d.unit.map((u, i) => (i === 0 ? 'single' : u)) };
  const fs = ab.fit({ response: 'y', terms: ['x1', 'unit', 'time'] }, s, { fixedEffects: ['unit', 'time'], method: 'within' });
  assert.equal(robust.vcov(fs, { type: 'HC3' }).reason, 'leverage-one');
  assert.equal(robust.vcov(fs, { type: 'HC1' }).defined, true);
  // Both fixed effects above 1400 levels: no exact leverage; HC2 to HC4 and CR2 refused, HC0 and HC1 given.
  const n = 3200, big = { y: [], x: [], a: [], b: [] };
  for (let i = 0; i < n; i++) { big.a.push('a' + (i % 1600)); big.b.push('b' + ((i * 7 + Math.floor(i / 1600)) % 1500)); big.x.push(Math.sin(i)); big.y.push(Math.cos(i * 1.3) + 0.2 * Math.sin(i)); }
  const fb = ab.fit({ response: 'y', terms: ['x', 'a', 'b'] }, big, { fixedEffects: ['a', 'b'], method: 'within' });
  assert.equal(robust.vcov(fb, { type: 'HC3' }).reason, 'leverage-not-available');
  assert.equal(robust.vcov(fb, { type: 'CR2', cluster: 'a' }).reason, 'leverage-not-available');
  assert.equal(robust.vcov(fb, { type: 'HC1' }).defined, true);
  // A regressor jointly in the span of the fixed effects and an earlier one: refused under HC too.
  const z = { ...d, zu: d.unit.map(u => +u.slice(1) % 7) }; z.q = z.zu.map((v, i) => v - z.x1[i]);
  const fj = ab.fit({ response: 'y', terms: ['x1', 'q', 'unit'] }, z, { fixedEffects: ['unit'], method: 'within' });
  assert.equal(robust.vcov(fj, { type: 'HC3' }).reason, 'collinear-with-fixed-effects');
});
