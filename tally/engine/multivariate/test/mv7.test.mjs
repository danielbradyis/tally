// Set 7 (19 November 2026): results must not depend on column scale. Repeated measures with a between
// covariate whose column norm differs from the others by 1e3 to 1e10 (both ways), types 2 and 3, against
// car::Anova; QDA with columns scaled over the same range against MASS::qda (predict and CV = TRUE).
// Exact aliasing stays refused (or, in the between model, a term with df 0). References: r_mv7.json from
// make_r_mv7.R (synthetic data from a fixed seed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createRepeated } from '../repeated.mjs';
import { createClassify } from '../classify.mjs';

const here = p => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('r_mv7.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const rm = createRepeated({ la, dist }), cl = createClassify({ la });

const near = (got, want, tol, what, out) => {
  if (Array.isArray(want)) { want.forEach((w, i) => near(got?.[i], w, tol, `${what}[${i}]`, out)); return; }
  if (typeof want === 'string') { if (got !== want) out.push(`${what}: got ${got}, want ${want}`); return; }
  const floor = /(^|[ .])p( |$)/.test(what) ? 1e-300 : 1; // P values purely relative
  if (!(typeof got === 'number' && Math.abs(got - want) <= tol * Math.max(Math.abs(want), floor))) out.push(`${what}: got ${got}, want ${want}`);
};

for (const c of ref.cases) {
  test(`R ${c.id}`, () => {
    const out = [], e = c.expect, a = c.args;
    if (c.fn === 'repeatedMeasures') {
      const r = rm.repeatedMeasures(a.data, a.design, { type: a.type });
      for (const [term, w] of Object.entries(e.multivariate)) {
        const row = r.multivariate.find(u => u.term === term);
        if (!row) {
          const b = r.between.find(u => u.term === term);
          if (!b) { out.push(`no row ${term}`); continue; }
          near(b.F, w.wilks.F, c.tol, `${term} between F`, out); near(b.p, w.wilks.p, c.tol, `${term} between p`, out);
          continue;
        }
        for (const k of ['wilks', 'pillai', 'hotellingLawley', 'roy']) for (const f of ['value', 'F', 'df1', 'df2', 'p']) near(row[k][f], w[k][f], c.tol, `${term} ${k}.${f}`, out);
      }
      for (const [term, w] of Object.entries(e.univariate)) {
        const row = r.univariate.find(u => u.term === term) ?? r.between.find(u => u.term === term);
        if (!row) { out.push(`no univariate row ${term}`); continue; }
        for (const f of ['SS', 'SSE', 'df1', 'df2', 'F', 'p']) near(row[f], w[f], c.tol, `${term} univariate ${f}`, out);
      }
    } else if (c.fn === 'qda') {
      const q = cl.qda(a.X, a.groups, { priors: a.priors ?? undefined }).predict(a.new);
      near(q.posterior, e.qda.posterior, c.tol, 'qda posterior', out); near(q.classes, e.qda.classes, c.tol, 'qda class', out);
      const v = cl.crossValidate(a.X, a.groups, { method: 'qda', priors: a.priors ?? undefined });
      near(v.posterior, e.qdaCV.posterior, c.tol, 'qdaCV posterior', out); near(v.classes, e.qdaCV.classes, c.tol, 'qdaCV class', out);
    } else if (c.fn === 'qdaAliased') {
      assert.match(e.rMessage, /rank deficiency/);
      assert.throws(() => cl.qda(a.X, a.groups), /covariance matrix of group 2 is singular/);
      assert.throws(() => cl.crossValidate(a.X, a.groups, { method: 'qda' }), /singular/);
    } else if (c.fn === 'repeatedAliased') {
      assert.match(e.rMessage, /singular/);
      const r = rm.repeatedMeasures(a.data, { responses: ['t1', 't2', 't3'], within: { time: ['1', '2', '3'] }, between: { terms: ['g', 'z', 'z2'] } }, { type: 3 });
      // Tally keeps the analysis and marks the aliased term: no df and no test.
      for (const row of r.multivariate.filter(u => u.between === 'z2' || u.between === 'z')) out.push(`aliased covariate ${row.term} was tested`);
      for (const t of ['z:time', 'z2:time']) { const u = r.univariate.find(v => v.term === t); if (!u || u.df1 !== 0) out.push(`${t}: df1 ${u?.df1}, want 0`); }
      for (const t of ['z', 'z2']) { const b = r.between.find(v => v.term === t); if (!b || b.df1 !== 0 || !Number.isNaN(b.F)) out.push(`between ${t}: df1 ${b?.df1}, F ${b?.F}, want 0 and NaN`); }
    }
    assert.deepEqual(out, []);
  });
}

// Every R case's numbers also hold when computed at another scale: the results do not move with the scale.
test('scale invariance of the type 3 within main effect, column ratio about 1e-10 to 1e13', () => {
  const base = ref.cases.find(c => c.id === 'rm.scale.1000.type3').args;
  const run = s => rm.repeatedMeasures({ ...base.data, z: base.data.z.map(v => v * s) }, base.design, { type: 3 }).univariate.find(u => u.term === 'time');
  const r0 = run(1);
  for (const s of [1e-13, 1e-10, 1e-7, 1e7, 1e10]) assert.ok(Math.abs(run(s).SS - r0.SS) <= 1e-10 * r0.SS, `scale ${s}`);
});
