// Lack of fit against pure error (doe.mjs lackOf, lm-8): F and p at responses scaled from 1e-300 to the top of
// the double range against R (lm8-refs.json, made by lm8-refs.R: anova of the polynomial lm against the factor lm
// with one level per distinct setting, base R) at 1e-10. Run: node --test test/lm8.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createDoe } from '../doe.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const doe = createDoe({ la, dist: await loadDist() });
const R = JSON.parse(readFileSync(here('lm8-refs.json'), 'utf8'));
const MODEL = { linear1: 'linear', quad2: 'quadratic', inter2: 'interaction' };
const num = v => (v === 'Infinity' ? Infinity : v);
const close = (got, want, what) => {
  if (want === Infinity || want === 0) return assert.equal(got, want, what);
  assert.ok(Math.abs(got - want) <= 1e-10 * Math.abs(want), what + ': ' + got + ' against R ' + want);
};
const SCALES = [1e-300, 1e-200, 1e-100, 1e-10, 1, 1e10, 1e100, 1e200, 1e300];

for (const [id, c] of Object.entries(R)) {
  if (id === 'R') continue;
  test(id + ': lack-of-fit F and p at every scale of y match R (1e-10)', () => {
    const top = Math.max(...c.y.map(Math.abs)), F = num(c.F), p = num(c.p);
    for (const s of [...SCALES, 1.7e308 / top]) {
      const r = doe.lackOfFit({ design: c.design, y: c.y.map(v => v * s), model: MODEL[c.model] }), at = id + ' scale ' + s;
      close(r.F, F, at + ' F'); close(r.p, p, at + ' p');
      assert.equal(r.df, c.df, at + ' df'); assert.equal(r.pureError.df, c.pe_df, at + ' pure error df');
      if (s >= 1e-100 && s <= 1e100) { close(r.ss, c.ss * s * s, at + ' ss'); close(r.pureError.ss, c.pe_ss * s * s, at + ' pure error ss'); }
      if (s === 1e300) assert.equal(r.ss, Infinity, at + ': the SS overflow in the units of y'); // documented in doe.mjs
      if (F === Infinity) assert.equal(r.reason, 'zero-pure-error', at); else assert.equal(r.reason, undefined, at);
    }
  });
}
