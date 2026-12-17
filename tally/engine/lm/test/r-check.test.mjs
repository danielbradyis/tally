// R cross-check of Tukey and Dunnett through emm.mjs. References: r-check.json, made by make-r-check.R
// (R 4.6.2; emmeans 2.0.4, multcomp 1.4.32, mvtnorm 1.4.2). Precision as stated in
// docs/design/chat-trials/2026-11-17 Drosophila trial runs/r-check/SETTLED.md, section 2: emmeans and multcomp use a randomised routine
// (third decimal unreliable), so
//   estimates, SE, df, t, unadjusted p: emmeans, 1e-9 relative
//   Tukey adjusted p and simultaneous limits: emmeans (ptukey, qtukey; deterministic), 1e-7
//   Dunnett adjusted p: mvtnorm pmvt at abseps 1e-9, 1e-6 absolute; critical value 1e-5 absolute (SETTLED.md: accurate to 1e-5)
//   the values emmeans (Dunnett) and multcomp (Tukey and Dunnett) print themselves: 3e-3 absolute (their own precision)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../lm.mjs';
import { createEmm } from '../emm.mjs';
import { loadDist, loadMvt } from '../boost-dist.mjs';

const here = (p) => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('r-check.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist(), mvt = await loadMvt();
const lm = createLm({ la, dist }), emm = createEmm({ la, dist, mvt });

const rel = (got, want, tol) => Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(Math.abs(want), 1e-9);
const abs = (got, want, tol) => Number.isFinite(got) && Math.abs(got - want) <= tol;

for (const c of ref.cases) {
  test(`R ${c.id}`, () => {
    const fit = lm.fit({ response: 'y', terms: c.model.terms }, c.data);
    const means = emm.emmeans(fit, c.model.factor ?? 'g');
    const res = c.kind === 'tukey'
      ? emm.contrast(means, 'pairwise', { adjust: 'tukey' })
      : emm.contrast(means, 'trt.vs.ctrl', { adjust: 'dunnett', ref: c.ref, alternative: c.alternative });
    assert.ok(res.adjustAvailable);
    const e = c.expect, bad = [];
    const byName = new Map(res.rows.map((r) => [r.contrast, r]));
    assert.equal(res.rows.length, e.contrast.length, 'number of contrasts');
    e.contrast.forEach((name, i) => {
      const r = byName.get(name);
      if (!r) { bad.push(`${name}: no such contrast (have ${[...byName.keys()].join(', ')})`); return; }
      const chk = (what, ok, got, want) => { if (!ok) bad.push(`${name} ${what}: got ${got}, want ${want}`); };
      chk('estimate', rel(r.estimate, e.estimate[i], 1e-9), r.estimate, e.estimate[i]);
      chk('se', rel(r.se, e.se[i], 1e-9), r.se, e.se[i]);
      chk('df', rel(r.df, e.df[i], 1e-12), r.df, e.df[i]);
      chk('t', rel(r.t, e.t[i], 1e-9), r.t, e.t[i]);
      if (c.kind === 'tukey') {
        chk('p', rel(r.p, e.p[i], 1e-9), r.p, e.p[i]);
        chk('pAdjusted', rel(r.pAdjusted, e.pAdjusted[i], 1e-7) || abs(r.pAdjusted, e.pAdjusted[i], 1e-9), r.pAdjusted, e.pAdjusted[i]);
        chk('lowerAdjusted', abs(r.lowerAdjusted, e.lowerAdjusted[i], 1e-7 * Math.max(1, Math.abs(e.lowerAdjusted[i]))), r.lowerAdjusted, e.lowerAdjusted[i]);
        chk('upperAdjusted', abs(r.upperAdjusted, e.upperAdjusted[i], 1e-7 * Math.max(1, Math.abs(e.upperAdjusted[i]))), r.upperAdjusted, e.upperAdjusted[i]);
        if (e.multcompP) chk('p against multcomp (3e-3)', abs(r.pAdjusted, e.multcompP[i], 3e-3), r.pAdjusted, e.multcompP[i]);
      } else {
        chk('pAdjusted', abs(r.pAdjusted, e.pAdjusted[i], 1e-6), r.pAdjusted, e.pAdjusted[i]);
        chk('critical', abs(r.critical, e.critical, 1e-5), r.critical, e.critical);
        chk('p against emmeans (3e-3)', abs(r.pAdjusted, e.emmeansP[i], 3e-3), r.pAdjusted, e.emmeansP[i]);
        chk('p against multcomp (3e-3)', abs(r.pAdjusted, e.multcompP[i], 3e-3), r.pAdjusted, e.multcompP[i]);
      }
    });
    assert.deepEqual(bad, [], c.source);
  });
}
