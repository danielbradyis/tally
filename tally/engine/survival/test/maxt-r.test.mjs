// sv.clusterMaxT against R 4.3.3, survival 3.5.8, mvtnorm 1.2.4 and multcomp 1.4.25 (test/maxt-r.R,
// output in test/maxt-r.json). Three clustered Cox fits with treatment per vial (3 groups on 12
// vials; 4 on 12; 4 on 15, Breslow; 3 on 30, smallest df above 8, the rule's max-t branch) and three
// stratified ones (coxph + strata(); vials nested in experiments: 3 groups on 2 x 12 vials; 4 on 3 x 8,
// Breslow; 3 on 3 x 15, the max-t branch), each family (each against the reference, all pairs):
// estimates, SE, per-contrast Bell-McCaffrey and design df at 1e-8 (R plain loops); joint df
// (the 'min' rule), simultaneous critical value, adjusted P and limits at fractional df against
// R's integral over the chi scale of mvtnorm's pmvnorm, at 1e-4 (integration error); and at
// floor(df) the engine's integrator against multcomp glht (single-step) and qmvt, at their own
// precision (qmvt 5e-4 in c, glht 2e-2 in c and 3e-3 in P).
// The rule ('hybrid'): Bonferroni on each contrast's own df below 8 df, checked from R's df.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';
import { loadMaxT } from '../maxt.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('maxt-r.json'), 'utf8'));
const dist = await loadDist();
const sv = createSurvival({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist });
const maxt = await loadMaxT();
const near = (label, got, want, tol, rel = false) => {
  const g = [got].flat(2), w = [want].flat(2);
  assert.equal(g.length, w.length, label);
  g.forEach((v, i) => assert.ok(Number.isFinite(v) && Math.abs(v - w[i]) <= tol * (rel ? Math.max(1, Math.abs(w[i])) : 1), `${label}[${i}]: got ${v}, R ${w[i]}`));
};

for (const key of ['k3', 'k4', 'k4b', 'k3big', 's3', 's4', 's3big']) {
  const c = R[key];
  const f = sv.cox({ time: c.data.time, event: c.data.event, cluster: c.data.cluster, ...(c.data.strata ? { strata: c.data.strata } : {}), x: c.data.x }, { ties: c.ties });
  for (const fam of ['control', 'pairs']) {
    test(`${key} ${fam}: contrasts, df, simultaneous limits and adjusted P against R`, () => {
      const r = c[fam], m = sv.clusterMaxT(f, { family: fam, maxt, dfRule: 'min' });
      near('coef', f.coefficients, c.coef, 1e-7, true);
      assert.equal(m.ok, true, m.reason);
      assert.deepEqual(m.rows.map((x) => x.levels), r.levels);
      near('estimate', m.rows.map((x) => x.estimate), r.estimate, 1e-7, true);
      near('se', m.rows.map((x) => x.se), r.se, 1e-7, true);
      near('df', m.rows.map((x) => x.df), r.df, 1e-7, true);
      near('design df', m.rows.map((x) => x.designDf), r.designDf, 1e-8, true);
      near('joint df', m.df, r.joint, 1e-7, true);
      near('corr', m.corr, r.corr, 1e-7);
      // 1e-4, or twice the engine's stated error when larger (k4 all pairs at 3.8 df: the lattice
      // converges slowly there; the rule uses Bonferroni below 8 df, so max-t never runs at that df)
      const tolC = Math.max(1e-4, 2 * m.rows[0].criticalError);
      assert.ok(m.rows[0].criticalError <= 1e-3);
      near('critical', m.rows.map((x) => x.critical), r.estimate.map(() => r.critical), tolC);
      near('p adjusted', m.rows.map((x) => x.pAdjusted), r.pAdjusted, 1e-4);
      near('lower', m.rows.map((x) => x.lower), r.lower, tolC * Math.max(...r.se), true);
      near('upper', m.rows.map((x) => x.upper), r.upper, tolC * Math.max(...r.se), true);
      m.rows.forEach((x) => assert.ok(x.pAdjustedError <= 1e-4 && x.criticalError <= 1e-3));
      console.log(`# ${key} ${fam}: critical ${m.rows[0].critical} R ${r.critical} (stated error ${m.rows[0].criticalError.toExponential(1)})`);
      // whole-number df: the integrator against multcomp and qmvt
      const W = r.whole, q = maxt.maxtQuantile(0.95, r.corr, W.df, 2);
      // at R's own precision: qmvt finds its root by uniroot (tolerance about 1.2e-4 in c), glht by
      // its default GenzBretz (abseps 1e-3 in the probability); the 1e-4 check is the one above
      near('critical (qmvt)', q.value, W.critical, 5e-4); near('critical (glht)', q.value, W.criticalGlht, 2e-2);
      near('p adjusted (glht)', r.t.map((t) => 1 - maxt.maxtCdf(Math.abs(t), r.corr, W.df, 2).value), W.pAdjusted, 3e-3);
      // the rule (hybrid): below 8 df Bonferroni on each contrast's own (R) df, else the max-t above
      const h = sv.clusterMaxT(f, { family: fam, maxt }), mm = r.df.length;
      assert.equal(h.method, r.joint < 8 ? 'bonferroni' : 'max-t');
      if (h.method === 'bonferroni') {
        near('bonferroni critical', h.rows.map((x) => x.critical), r.df.map((d) => dist.tInv(1 - 0.05 / (2 * mm), d)), 1e-7, true);
        near('bonferroni p', h.rows.map((x) => x.pAdjusted), r.t.map((t, a) => Math.min(1, mm * dist.tTwoSided(t, r.df[a]))), 1e-7, true);
      } else near('hybrid = min', h.rows.map((x) => x.critical), m.rows.map((x) => x.critical), 0);
    });
  }
}
