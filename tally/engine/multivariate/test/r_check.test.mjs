// R cross-check for tally/engine/multivariate. References: r_check.json, made by make_r_check.R
// (R 4.6.2 summary.manova; MASS 7.3.66 lda; ICSNP 1.2.0 HotellingsT2). Relative tolerance per case (1e-8 or 1e-9).
// MANOVA type 1 (R's sequential); discriminant vectors compared in absolute value (the sign is arbitrary).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMultivariate } from '../multivariate.mjs';

const here = (p) => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('r_check.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mv = createMultivariate({ la, dist: await loadDist() });
const bad = (got, want, tol, what, out) => {
  if (Array.isArray(want)) { want.forEach((w, i) => bad(got?.[i], w, tol, `${what}[${i}]`, out)); return; }
  if (typeof want === 'string') { if (got !== want) out.push(`${what}: got ${got}, want ${want}`); return; }
  if (!(typeof got === 'number' && Math.abs(got - want) <= tol * Math.max(Math.abs(want), 1e-300) + 1e-300)) out.push(`${what}: got ${got}, want ${want}`);
};

for (const c of ref.cases) {
  test(`R ${c.id}`, () => {
    const out = [];
    if (c.fn === 'manova') {
      const r = mv.manova(c.args.model, c.args.data, { type: c.args.type });
      for (const [term, e] of Object.entries(c.expect)) {
        const row = r.row(term);
        for (const [k, want] of Object.entries(e)) for (const f of ['value', 'F', 'df1', 'df2', 'p']) bad(row[k]?.[f], want[f], c.tol, `${term} ${k}.${f}`, out);
      }
    } else if (c.fn === 'hotellingOne') {
      const r = mv.hotellingOne(c.args.X, c.args.mu);
      for (const k of ['F', 'df1', 'df2', 'p']) bad(r[k], c.expect[k], c.tol, k, out);
    } else if (c.fn === 'hotellingTwo') {
      const r = mv.hotellingTwo(c.args.X1, c.args.X2);
      for (const k of ['F', 'df1', 'df2', 'p']) bad(r[k], c.expect[k], c.tol, k, out);
    } else if (c.fn === 'lda') {
      const r = mv.lda(c.args.X, c.args.groups, { priors: c.args.priors }), pr = r.predict(c.args.new);
      c.expect.posterior.forEach((row, i) => row.forEach((w, j) => bad(pr.posterior[i][j], w, c.tol, `posterior[${i}][${j}]`, out)));
      bad(pr.classes, c.expect.classes, c.tol, 'classes', out);
    }
    assert.deepEqual(out, [], c.source);
  });
}

// Discriminant axes. MASS::lda weights the between-group scatter by the PRIORS; Tally by default by the group sizes (Fisher's canonical
// variates; decided 2026-11-19, QUESTIONS.md), with axes: 'priors' as MASS. The prior-weighted option must match MASS in every case;
// the default must match it when the priors are the group proportions and differ otherwise.
for (const c of ref.cases.filter((k) => k.fn === 'lda')) {
  test(`R ${c.id} discriminant axes (axes: 'priors', as MASS::lda)`, () => {
    const out = [], r = mv.lda(c.args.X, c.args.groups, { priors: c.args.priors, axes: 'priors' });
    c.expect.absScaling.forEach((row, i) => row.forEach((w, j) => bad(Math.abs(r.scaling[i][j]), w, c.tol, `|scaling[${i}][${j}]|`, out)));
    bad(r.proportion, [].concat(c.expect.proportion), c.tol, 'proportion of trace', out);
    assert.equal(r.axes, 'priors');
    assert.deepEqual(out, [], c.source);
  });
  test(`R ${c.id} discriminant axes (default, group sizes)`, () => {
    const out = [], r = mv.lda(c.args.X, c.args.groups, { priors: c.args.priors });
    assert.equal(r.axes, 'groups');
    c.expect.absScaling.forEach((row, i) => row.forEach((w, j) => bad(Math.abs(r.scaling[i][j]), w, c.tol, `|scaling[${i}][${j}]|`, out)));
    // With two groups there is one axis, and weighting cannot change its direction: the conventions agree.
    if (c.priorsProportional || r.levels.length === 2) assert.deepEqual(out, [], c.source);
    else assert.ok(out.length > 0, 'expected to differ from MASS with priors unlike the group proportions');
    const d = mv.lda(c.args.X, c.args.groups); // the axes do not depend on the priors
    r.scaling.forEach((row, i) => row.forEach((u, j) => assert.ok(Math.abs(u - d.scaling[i][j]) <= 1e-12 * Math.max(1, Math.abs(u)))));
    assert.throws(() => mv.lda(c.args.X, c.args.groups, { axes: 'x' }), /axes/);
  });
}
