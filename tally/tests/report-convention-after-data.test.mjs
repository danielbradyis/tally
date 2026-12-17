// Plan-novice l6h (10 Dec 2026): once the data match the planned test, the full write-up keeps the plan's sample-size sentence (with
// its "is a convention" clause) once, in the page text and the Word copy, also for tests whose family writes its own Methods
// (correlation, Spearman); before, only the groups' planned-N line carried it (reports/l6d.md, L5).
// Run from tally/: node --test tests/report-convention-after-data.test.mjs   MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../engine/results/index.mjs';
import { reportContext, WEB } from './result-registry-render.mjs';

const A = await load();
const X = { mark: () => null, decimals: (t, j) => Math.max(0, ...t.cols[j].cells.map(v => (String(v).split('.')[1] || '').length)) };
const XS = ['10.44', '10.4', '10.68', '8.95', '9.36', '8.11', '10.79', '12.04', '9.9', '11.2', '10.1', '9.5'], YS = ['7.15', '8.29', '8.42', '7.81', '7.23', '6.28', '9.05', '8.99', '8.1', '8.0', '8.6', '7.7'];
const SIZING = { design: 'correlation', method: 'pearson', unit: 'subjects', total: 112, assumes: [], convention: { what: 'the correlation', value: 0.3, ref: 'Cohen 1988' } };
function corr() {
  const ctx = reportContext(WEB);
  ctx.TallyHandover = Object.assign({}, ctx.TallyHandover, { forSheet: () => ({ cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { differs: 'what', together: false } }) });
  ctx.TallyPlan = { subj: () => ({ one: 'plant', many: 'plants' }) };
  const cols = [{ name: 'Plant', cells: XS.map((_, i) => 'P' + (i + 1)) }, { name: 'Height (cm)', cells: XS }, { name: 'Mass (g)', cells: YS }];
  return { ctx, t: { rows: XS.length, cols, meta: { cols: cols.map(c => ({ unit: (/\(([^)]*)\)/.exec(c.name) || [])[1] || '' })) } } };
}
const project = (id, sizing) => ({ id: 'p-' + id, name: 'T', plan: { answers: { org: 'plant', sizing }, sealed: { at: '2026-12-10T10:00:00.000Z', sha256: 'ab', record: { answers: {} } } },
  result: { ok: true, at: '2026-12-10T11:00:00.000Z', planned: { id, test: id, control: '' }, primary: { test: id, result: { ok: true } } } });
const wordText = blocks => JSON.stringify(blocks);

for (const id of ['pearson', 'spearman']) {
  test(`${id}: with a result, the write-up and its Word copy state the sizing sentence once`, async () => {
    const { ctx, t } = corr(), p = project(id, SIZING), c = await ctx.TallyReport.compute(t, p, A, ctx.TallyEngineAdapter, X);
    assert.equal(c.reason, undefined, String(c.reason));
    const line = ctx.TallyReport.sizingLine(p), W = ctx.TallyReportWriter;
    assert.match(line, /is a convention, not field evidence/);
    const d = { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
    const txt = W.text(d.report);
    assert.equal(txt.split(line).length - 1, 1, txt);
    assert.equal(wordText(await ctx.TallyReport.wordBlocks(d, 'report', p)).split('is a convention, not field evidence').length - 1, 1, 'Word copy states the convention once');
    /* no sizing in the plan: no sentence */
    const none = await ctx.TallyReport.compute(t, project(id, undefined), A, ctx.TallyEngineAdapter, X);
    assert.doesNotMatch(W.text(W.report(none.plan, none.results, none.data)), /convention/);
  });
}
