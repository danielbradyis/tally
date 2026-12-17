// The straight line's 95% band (xy.js) against statsmodels, on the reference values the engine's plotdata is checked
// with (tally/engine/plotdata/test/refs.json, SciPy 1.18.1 and statsmodels 0.15.0); and the dose curve drawn.
// MIT License, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from './load.mjs';
import { STUDIES } from './fixtures/studies.mjs';

const { F, P } = load();
const R = JSON.parse(fs.readFileSync(new URL('../../../../engine/plotdata/test/refs.json', import.meta.url), 'utf8'));
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(b), 1) + 1e-12, `${what}: ${a} vs ${b}`);

test('line and pointwise band match statsmodels (every non-simultaneous case of refs.json)', () => {
  const cases = R.scatter.filter(c => !c.simul);
  assert.ok(cases.length >= 6);
  for (const c of cases) {
    const L = P.xy.lineBand(c.x, c.y, c.level, c.at);
    assert.equal(L.ok, true);
    near(L.slope, c.slope, 'slope'); near(L.intercept, c.intercept, 'intercept');
    L.band.forEach((b, i) => { near(b.fit, c.fit[i], 'fit'); near(b.ciLo, c.ci[i][0], 'ciLo'); near(b.ciHi, c.ci[i][1], 'ciHi'); });
  }
});
test('dose curve: every point at log10 of its amount, the curve through the fit, EC50 near 1', () => {
  const s = STUDIES.dose, r = P.xy.panel({ graph: 'curve' }, s.measures[0], s);
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.data.points.length, 27); assert.equal(r.left, 0);
  assert.ok(Math.abs(Math.log10(r.ec50)) < 0.05, 'EC50 ' + r.ec50);
  const f = P.model.start(s).figures[0], d = P.model.draw(f, s, F);
  assert.equal(d.ok, true, d.reason);
});
test('scatter and fitted line drawn from amounts; groups that are not amounts are refused', () => {
  const s = STUDIES.dose;
  for (const g of ['scatter', 'fit']) assert.equal(P.xy.panel({ graph: g }, s.measures[0], s).ok, true, g);
  assert.equal(P.xy.panel({ graph: 'scatter' }, STUDIES.two.measures[0], STUDIES.two).reason, 'not-amounts');
});
/* bug found 5 Dec 2026 in the real page: the dose curve was drawn as one straight line from its first point to its last */
test('the dose curve is drawn through every point of the fit, not as a straight line', () => {
  const s = STUDIES.dose, r = P.model.draw(P.model.start(s).figures[0], s, F);
  const m = /data-el="fit-line"[^>]*>\s*<path[^>]* d="([^"]+)"/.exec(r.svg);
  assert.ok(m, 'a path for the curve');
  assert.ok((m[1].match(/L/g) || []).length >= 50, 'the path has the fit\'s 60 points');
});
