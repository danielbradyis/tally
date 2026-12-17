// Job allow-for, icluster (6 Dec 2026; tally/QUESTIONS.md, decided A by two science checks): deaths seen only at checks, flies sharing vials.
// "Found dead" empty with the reason "Still alive at the end" or "Lost" is right-censored; "Last seen alive" never empty (0 for one dead at the
// first check); found dead not later than last seen alive is refused; an empty cell with no reason is refused. The numbers are the engine's
// on the R reference case (engine/results/test/refs-icluster.json daily_20vials; refs-icluster-cr2-r.json, R clubSandwich).
// Run from tally/: node build.mjs && node --test tests/wire-icluster.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { icCase, IC, RR } from './wire-icluster-data.mjs';
import { chromium, openResult, num, says, ratio } from './wire-three-page.mjs';
import { load } from '../engine/results/index.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js']) require(web(f));
const H = require(web('handover.js')), Ad = require(web('engine-adapter.js')), Reg = require(web('families/registry.js'));
require(web('families/survivalextra.js'));
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${what}: got ${got}, expected ${want}`);
const build = c => H.build({ cols: c.cols, labels: globalThis.TallySheet.cleanLabels({ cols: c.roles, sheet: c.sheet }, c.cols.length), chosen: Object.assign({ id: 'icluster', k: 2 }, c.choice), options: { order: c.order } });

test('icluster: the sheet to the engine gives the R reference (ratio of hazard ratios, CR2 SE and Bell-McCaffrey df) with censored flies read from the reason', async () => {
  const c = icCase(), b = build(c);
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  assert.deepEqual(b.input.foundDead.map(v => v === null), IC.data.foundDead.map(v => v === null));
  assert.deepEqual(b.options, { treatmentLevels: ['std', 'yeast'], withinLevels: ['wt', 'mut'] });
  const r = await Ad.run(A, b); assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  const e = r.primary.result.effect, w = RR.whitened.interaction;
  near(Math.log(e.estimate), w.coef, 1e-8, 'log ratio of hazard ratios'); near(e.se, w.se, 1e-8, 'SE'); near(e.df, w.df, 1e-8, 'df');
  assert.ok(e.ci.every(Number.isFinite), 'its interval');
  assert.ok(Reg.of('icluster') && Reg.of('icluster').plans({ id: 'icluster', k: 2, factors: 'two', cluster: true, controls: 1 }, ['std', 'yeast']));
});
test('icluster: the reviewers\' rules: last seen alive never empty, found dead later than last seen alive, an empty found dead needs a reason', () => {
  const c = icCase(), sa = c.roles.findIndex(x => x.role === 'seenalive'), fd = c.roles.findIndex(x => x.role === 'founddead');
  const at = c.cols[fd].cells.findIndex(v => v !== '');
  const one = f => { const x = icCase(); f(x); return build(x); };
  let b = one(x => { x.cols[sa].cells[at] = ''; });
  assert.equal(b.reason, 'last_seen_alive_blank'); assert.match(Ad.stopWords(b, tr), /^Row \d+: the day last seen alive is empty/);
  b = one(x => { x.cols[fd].cells[at] = x.cols[sa].cells[at]; });
  assert.equal(b.reason, 'found_dead_not_after_seen_alive'); assert.match(Ad.stopWords(b, tr), /is not later than the day last seen alive/);
  b = one(x => { x.cols[fd].cells[at] = ''; });
  assert.equal(b.reason, 'found_dead_blank'); assert.match(Ad.stopWords(b, tr), /Still alive at the end/);
  b = one(x => { x.cols[sa].cells[at] = '0'; });
  assert.equal(b.ok, true, 'dead at the first check: last seen alive 0');
  for (const k of ['last_seen_alive_blank', 'found_dead_blank', 'found_dead_not_after_seen_alive']) assert.doesNotMatch(Ad.stopWords({ ok: false, reason: k, rows: [0], detail: {} }, tr), /_/);
});
test('page: icluster runs from the sheet; the ratio of hazard ratios with its interval, a figure, no error', { skip: !chromium && 'no browser' }, async () => {
  const b = await chromium.launch();
  try {
    const r = await openResult(b, icCase());
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    assert.doesNotMatch(r.after, /cannot run|not run yet/);
    const e = r.result.primary.result.effect;
    says(assert, r.after, `ratio of hazard ratios ${ratio(e.estimate)}, 95% CI ${ratio(e.ci[0])} to ${ratio(e.ci[1])};`, 'effect');   // plain words (6 Dec 2026)
    assert.ok(r.figure && r.figure.svgs >= 1 && !r.figure.error, 'a figure');
  } finally { await b.close(); }
});
