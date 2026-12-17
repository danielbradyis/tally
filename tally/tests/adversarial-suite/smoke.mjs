// Tier 3: a shared smoke harness for the 148 specialist (list-only) tests: about 10 mutations each. Zero crashes, zero undefined or NaN in any text produced,
// zero silent uncounted exclusions (an excluded cell shows in ledger.omitted or the run refuses). A test that cannot be driven from the generic sheet must refuse cleanly with a reason.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { designFor, mulberry32, seedOf, runLedgers, runReport, labelsOf, applyExclusion, dataMutation, fuzz, clone, nRows, setCell, Fails, A, env, H, brief } from './lib.mjs';
import { badWords, flat } from './inv.mjs';

const strings = (x, out = [], depth = 0) => { if (depth > 12 || x === null || x === undefined) return out; if (typeof x === 'string') out.push(x); else if (Array.isArray(x)) for (const v of x.slice(0, 400)) strings(v, out, depth + 1); else if (typeof x === 'object') for (const k of Object.keys(x)) { if (['svg', 'png'].includes(k)) continue; strings(x[k], out, depth + 1); } return out; };
export function smokeScenarios(id) {
  const make = designFor(id), list = [], push = (sc, tag, seed) => { sc.mutation = tag; sc.seedNote = 'seed=' + seed; list.push(sc); };
  const rg = (tag, i = 0) => { const seed = seedOf('t3', id, tag, i); return [mulberry32(seed), seed]; };
  { const [r, s] = rg('base'); push(make(r, {}), 'base', s); }
  for (const [k, o] of [['n0', { n: 0, sizes: [0, 0, 0] }], ['n1', { n: 1, sizes: [1, 1, 1] }], ['n5', { n: 5, sizes: [5, 5, 5] }]]) { const [r, s] = rg(k); push(make(r, o), k, s); }
  for (const e of ['markMeasure', 'markRow', 'blankAndManualSame']) { const [r, s] = rg(e), b = make(r, {}), c = applyExclusion(b, e, r); if (c) push(c, e, s); }
  for (const m of ['tokens', 'euro']) { const [r, s] = rg(m), b = make(r, {}), c = dataMutation(b, m, r); if (c) push(c, m, s); }
  { const [r, s] = rg('fuzz'), b = make(r, {}); push(fuzz(b, r), 'fuzz', s); }
  return list;
}
export async function smoke(id, o = {}) {
  const fails = new Fails(20); fails.ways = { built: 0, refused: 0, ranEngine: 0 };
  const rctx = env();
  for (const sc of smokeScenarios(id)) {
    fails.runs++; const tag = brief(sc), add = (inv, m) => fails.add(inv, tag + ': ' + m);
    let runs; try { runs = runLedgers(sc); } catch (e) { add('crash', 'runLedgers threw ' + String(e && e.stack || e).split('\n').slice(0, 2).join(' | ')); continue; }
    for (const r of runs) {
      if (r.threw) { add('crash', 'H.build threw ' + r.threw.split('\n').slice(0, 2).join(' | ')); continue; }
      const b = r.b;
      if (!b || b.ok !== true) { fails.ways.refused++; fails.refused++; if (!b || typeof b.reason !== 'string' || !b.reason) add('refusal-reason', 'a refusal without a reason: ' + JSON.stringify(b).slice(0, 100)); else fails.reasons.set(b.reason, (fails.reasons.get(b.reason) || 0) + 1); continue; }
      fails.ways.built++; fails.ok++;
      const bad = badWords(strings(b).join('\n')); if (bad) add('text-undefined', 'hand-over output contains "' + bad + '"');
      const led = b.ledger;
      if (!led) { if (sc.marks.length && b.columns) add('silent-exclusion', 'an ok run that read the sheet has no ledger, so a manual mark is not counted anywhere'); }
      else if (led.error) add('crash', 'ledger threw: ' + led.error);
      else {
        if (led.entered !== led.analysed + led.omitted.total) add('ledger-1', `entered ${led.entered} !== analysed ${led.analysed} + omitted ${led.omitted.total}`);
        /* a cell marked out on a column the test reads must show as an omitted unit, or lower the analysed count by itself */
        if (sc.mutation === 'markMeasure' || sc.mutation === 'markRow' || sc.mutation === 'blankAndManualSame') { const rows = led.omittedUnits.flatMap(u => u.rows); if (!rows.includes(sc.markedRow) && led.analysed >= led.entered) add('silent-exclusion', `row ${sc.markedRow} was marked out (${sc.mutation}) but ledger.omitted does not show it (entered ${led.entered}, analysed ${led.analysed})`); }
      }
      if (o.engine !== false) {
        try { const x = await rctx.TallyEngineAdapter.run(A, b); fails.ways.ranEngine++; const w = badWords(strings(x && x.primary).join('\n')); if (w) add('text-undefined', 'engine result text contains "' + w + '"'); } catch (e) { add('crash', 'engine adapter threw ' + String(e && e.stack || e).split('\n').slice(0, 2).join(' | ')); }
      }
    }
    if (sc.mutation === 'base' && o.report !== false) {
      try { const rep = await runReport(sc); if (!rep.refused) { const t = rctx.TallyReport.copyText(rep.d, 'report') + '\n' + rctx.TallyReport.copyText(rep.d, 'si') + '\n' + flat(rep.ar.map(x => x.text)); const w = badWords(t); if (w) add('text-undefined', 'report text contains "' + w + '"'); fails.reports = (fails.reports || 0) + 1; } else fails.reportRefused = (fails.reportRefused || 0) + 1; } catch (e) { add('crash', 'report threw ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); }
    }
  }
  return fails;
}
