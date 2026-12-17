// Job effect-gaps (5 Dec 2026; docs/jobs/effect-gaps-2026-12-05/BRIEF.md and NOTES.md). Q190 (Daniel 28 Nov): "every result shows
// its effect size, always". The engine's new standardised effect sizes against the independent reference effect-gaps-refs.json
// (SciPy noncentral t, statsmodels OLS; made by effect-gaps-refs.py) to 1e-6, where the pages show two decimals.
// Run from tally/: node --test tests/effect-gaps.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { load } from '../engine/results/index.mjs';

const REF = JSON.parse(fs.readFileSync(new URL('./effect-gaps-refs.json', import.meta.url))).cases;
const A = await load();
const near = (got, want, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-6 * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const same = (s, r, what) => { near(s.estimate, r.g, what + ' g'); near(s.ci[0], r.lower, what + ' lower'); near(s.ci[1], r.upper, what + ' upper'); };
const groups = gs => gs.map((values, i) => ({ name: 'c' + (i + 1), values }));

test('(a) rmanova and logrmanova pairs: Hedges g_z of each pair, CI by the noncentral t, against SciPy', () => {
  for (const [id, key, o] of [['rmanova', 'rmanova', {}], ['rmanova', 'rmanovaControl', { control: 0 }], ['logrmanova', 'logrmanova', {}]]) {
    const r = A[id](groups(REF[key].groups), o);
    assert.equal(r.ok, true, key);
    assert.equal(r.effect.pairs.length, REF[key].pairs.length, key);
    REF[key].pairs.forEach(q => { const p = r.effect.pairs.find(x => x.of[0] === q.of[0] && x.of[1] === q.of[1]);
      assert.equal(p.standardised.kind, 'hedges_gz'); assert.equal(p.standardised.sd, 'differences'); assert.equal(p.standardised.adjusted, false);
      same(p.standardised, q, `${key} ${q.of}`); });
  }
});

test('(b) mixed ANOVA: Hedges g at each occasion on that occasion\'s pooled SD, against SciPy', () => {
  const sets = JSON.parse(fs.readFileSync(new URL('../engine/results/test/mixedanova-refs.json', import.meta.url))).sets;
  for (const key of ['mixed3', 'mixedMissing']) {
    const s = sets[REF[key].set], r = A.mixedanova(s.data, { occasions: s.occasions });
    assert.equal(r.ok, true, key);
    const lv = r.levels.group, order = [...new Set(s.data.group)];
    REF[key].contrasts.forEach(q => { const names = q.of.map(i => order[i]), c = r.effect.contrasts.find(x => x.occasion === q.occasion && x.names[0] === names[0] && x.names[1] === names[1]);
      assert.ok(c, `${key} ${q.occasion} ${names} in ${lv}`); assert.equal(c.standardised.sd, 'pooled_within_occasion');
      same(c.standardised, q, `${key} ${q.occasion} ${names}`); });
  }
});

test('(c) ANCOVA and additive model: Hedges g of the adjusted difference on the unadjusted pooled SD, against statsmodels', () => {
  for (const [id, key] of [['ancova', 'ancova3'], ['additive', 'additive'], ['ancova', 'ancovaLog']]) {
    const r = A[id](REF[key].data, REF[key].options);
    assert.equal(r.ok, true, key);
    const list = r.effect.contrasts || [r.effect];
    REF[key].contrasts.forEach(q => { const c = list.find(x => x.of[0] === q.of[0] && x.of[1] === q.of[1]);
      near(REF[key].options.log ? Math.log(c.estimate) : c.estimate, q.diff, `${key} ${q.of} difference`);
      assert.equal(c.standardised.sd, 'pooled_within_groups_unadjusted'); near(c.standardised.sdValue, q.sd, `${key} SD`);
      same(c.standardised, q, `${key} ${q.of}`); });
  }
});

/* the pages: the adjusted families' report (Copy of the report and the supplementary information, as the Report page and
   Word build them) gives each adjusted difference's Hedges' g with its 95% CI from the reference, its SD and its unadjusted CI */
test('(c) on the report: ANCOVA and the additive model give each Hedges\' g (95% CI) of the reference, the SD and the unadjusted CI said once', async () => {
  const { getWorld, csvText } = await import('../tools/one-pagers/lib.mjs');
  const { CASES } = await import('./wire-three-data.mjs');
  const Wd = await getWorld(); globalThis.TallyEngineA = Wd.A;
  const m = v => (v < 0 ? '−' : '') + Math.abs(v).toFixed(2), NB = ' ';
  for (const [id, key] of [['ancova', 'ancova3'], ['additive', 'additive']]) {
    const c = CASES[id](), n = c.cols[0].cells.length, { Adapter, W: Wr, Report, X, D } = Wd;
    const t = D.tableFromText(csvText(c.cols.map(x => x.name), Array.from({ length: n }, (_, i) => c.cols.map(x => x.cells[i]))), 'Example');
    X.applyMeta(t, { cols: c.cols.map(() => ({})), marks: {} });
    t.meta.labels = { cols: c.roles, sheet: c.sheet || { layout: 'long', differs: 'given', together: false } };
    const answers = { org: 'mouse', groups: c.order, measure: c.cols.find((_, j) => c.roles[j].role === 'measure').name.replace(/\s*\(.*$/, ''), flow: { rows: {}, choice: Object.assign({ id: c.id, k: c.order.length, factors: 'one' }, c.choice) } };
    const p = { id: 'p-1', name: 'Example', title: 'Example', plan: { answers, sealed: null },
      result: { ok: true, at: '2026-12-05T10:00:00.000Z', planned: { id: c.id, test: c.id, alpha: 0.05, pairs: 1, control: c.order[0] }, primary: { test: c.id, result: { ok: true } } }, runs: [] };
    const cc = await Report.compute(t, p, Wd.A, Adapter, X);
    const d = { inputs: cc, report: Wr.report(cc.plan, cc.results, cc.data), si: Wr.si(cc.plan, cc.results, cc.data) };
    const rep = Report.copyText(d, 'report').replace(/ /g, ' '), si = Report.copyText(d, 'si').replace(/ /g, ' ');
    for (const q of REF[key].contrasts) {
      const g = `Hedges’ g = ${m(q.g)}, 95% CI ${m(q.lower)} to ${m(q.upper)}`;
      assert.ok(rep.includes(g), `${id} report: ${g}\n${rep}`); assert.ok(si.includes(g), `${id} effect sizes: ${g}`);
    }
    assert.ok(rep.includes('pooled within-group SD of') && rep.includes('which is not adjusted for the covariates; its 95% CI is approximate'), id);
    assert.ok(si.includes('Hedges’ g\nThe adjusted difference over the SD of') || si.includes('Hedges’ g: The adjusted difference over the SD of') || /Hedges’ g\s*\n?.*delta method/.test(si), id + ' method row\n' + si);
  }
});
