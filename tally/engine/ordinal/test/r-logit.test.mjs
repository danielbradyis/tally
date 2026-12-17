// ordinal-8 predictions against R (r-logit.json, made by r-logit.R): ordinal::clm (logit, probit) and nnet::multinom
// fits with their own covariance; probabilities written in R from the link; the logit-scale SE by numDeriv's
// Jacobian of qlogis(probability) (Tally uses the chain rule se / (p (1 - p))); limits Wald on the logit scale
// mapped back. At given rows (including far rows where probability-scale Wald leaves 0..1), averaged over the data
// and at the means row, levels 0.95 and 0.999. Package check: predict.clm(se.fit = TRUE) probability SEs at rows.
// Run: npm test (from tally/engine/ordinal).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createOrdinal } from '../ordinal.mjs';

const here = (p) => new URL(p, import.meta.url);
const REF = JSON.parse(readFileSync(here('r-logit.json'), 'utf8'));
const DATA = JSON.parse(readFileSync(here('r-margins.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const ord = createOrdinal({ la, dist: await loadDist() });
const EDGE = { A: [{ x: 3, g: 'b' }, { x: -3, g: 'c' }, { x: 4, g: 'a' }], B: [{ x: 7.5, z: 2.5 }, { x: 0, z: -2.5 }, { x: 8, z: 3 }] };
const columns = (rows) => Object.fromEntries(Object.keys(rows[0]).map((k) => [k, rows.map((r) => r[k])]));
const rowsOf = (t) => (Array.isArray(t) ? t : Object.keys(t)[0] && t[Object.keys(t)[0]].map((_, i) => Object.fromEntries(Object.keys(t).map((k) => [k, t[k][i]]))));
const MODELS = [['clm_logit', 'logit'], ['clm_probit', 'probit'], ['multinom', null]];
const TOL = 1e-7;
let worst = 0;
const near = (got, want, label, bad) => {
  assert.equal(got.length, want.length, label + ' length');
  got.forEach((g, i) => { const d = Math.abs(g - want[i]); worst = Math.max(worst, d); if (!(d <= TOL)) bad.push(`${label}[${i}]: got ${g}, R ${want[i]}`); });
};

test('logit-scale prediction limits against R (clm, multinom; 1e-7), at rows, averaged and at the means', () => {
  for (const r of REF.cases) {
    const c = DATA.cases.find((k) => k.id === r.id), at = [...rowsOf(c.at), ...EDGE[r.id]];
    for (const [key, link] of MODELS) {
      const m = { response: 'y', terms: c.terms }, f = link ? ord.fit({ ...m, link }, columns(rowsOf(c.data))) : ord.multinomial(m, columns(rowsOf(c.data)));
      const bad = [], label = r.id + ' ' + key;
      assert.equal(f.ok, true, label); assert.ok(Math.abs(f.logLik - r[key].logLik) < 1e-7, label + ' logLik');
      for (const [lk, level] of [['L950', 0.95], ['L999', 0.999]]) {
        const ref = r[key][lk], pa = ord.predict(f, { at, level }), avg = ord.predict(f, { level }), mn = ord.predict(f, { at: 'means', level });
        assert.equal(pa.interval, 'logit');
        for (const k of ['estimate', 'se', 'lower', 'upper']) {
          near(pa.rows.flatMap((x) => x[k]), ref.at[k], `${label} ${lk} at ${k}`, bad);
          near(avg.average[k], ref.avg[k], `${label} ${lk} avg ${k}`, bad);
          near(mn.rows[0][k], ref.means[k], `${label} ${lk} means ${k}`, bad);
        }
        for (const [k, v] of Object.entries(r.means)) assert.ok(typeof v === 'string' ? mn.grid[k] === v : Math.abs(mn.grid[k] - v) < 1e-12, label + ' grid ' + k);
        if (link) { const p = r[key].predictClmAt; near(pa.rows.flatMap((x) => x.estimate), p.estimate, `${label} predict.clm estimate`, bad); near(pa.rows.flatMap((x) => x.se), p.se, `${label} predict.clm se`, bad); }
      }
      assert.deepEqual(bad, [], bad.slice(0, 5).join('\n'));
    }
  }
  console.log('worst difference against R:', worst.toExponential(2), REF.source);
});
