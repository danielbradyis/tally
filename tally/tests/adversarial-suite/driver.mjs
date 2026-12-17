// Drives one registered test through a list of seeded scenarios and collects the failures of each invariant.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { TIER1, generic, mulberry32, seedOf, rint, pick, clone, dataMutation, applyExclusion, EXCLUSIONS, fuzz, runLedgers, runReport, Fails, brief, toApart, nRows, setCell, F, H, labelsOf, isBlank } from './lib.mjs';
import { checkLedger, checkReport, checkReverse } from './inv.mjs';

const SIZES = [[0, 5], [1, 5], [2, 6], [3, 3], [5, 5], [40, 40], [3, 11, 7], [2, 2, 2], [4, 9, 1]];
const NS = [0, 1, 2, 3, 5, 40], BIGSIZES = [[6, 6, 6], [8, 5, 9], [5, 5, 5], [12, 12, 12], [20, 20, 20]], BIGN = [6, 8, 12, 5, 10];
const DATA = ['euro', 'euroSmall', 'spaces', 'awkwardIds', 'constant', 'allConstant', 'ties', 'outlier', 'zeroCells', 'zeroEvents', 'tokens', 'whitespaceBlank'];

/* the starting sheet for a mutation: a size set for designs made of groups, a count of units for the others */
function start(mk, sc0, rng, i, where) {
  const grouped = ['groups', 'table'].includes(sc0.kind) && sc0.model === 'rows' || sc0.id === 'kaplanmeier', big = where === 'fuzz';
  const o = grouped ? { sizes: (big ? BIGSIZES : SIZES)[i % (big ? BIGSIZES : SIZES).length] } : { n: (big ? BIGN : NS)[i % (big ? BIGN : NS).length] };
  if (sc0.model === 'holder' && sc0.keyCol === 2) { o.cages = [rint(rng, 1, 5), rint(rng, 2, 5)]; if (i % 3 === 0) o.cageSize = rint(rng, 1, 3); }
  if (sc0.model === 'holder' && sc0.keyCol === 0) o.ids = [1, 2, 3, 5, 10, 24][i % 6];
  if (sc0.id === 'fourpl') { delete o.n; o.reps = [1, 2, 3][i % 3]; }
  return mk(rng, o);
}
export function scenarios(name, N, o = {}) {
  const lite = !!o.lite;
  const mk = o.make || TIER1[name], list = [], push = (sc, tag, seed) => { sc.mutation = tag; sc.seedNote = 'seed=' + seed; list.push(sc); };
  const mkRng = (tag, i) => { const seed = seedOf(name, tag, i); return [mulberry32(seed), seed]; };
  const probe = mk(mulberry32(1), {});
  const multi = probe.model === 'rows' && probe.kind === 'groups' && !o.noMulti && !lite;
  let i = 0;
  /* sizes, one run each */
  for (const s of lite ? [0, 4, 6] : [0, 1, 2, 3, 4, 5, 6, 7, 8]) { const [rng, seed] = mkRng('size', s); push(start(mk, probe, rng, s), 'size#' + s, seed); }
  /* pure data changes */
  for (const m of lite ? ['euro', 'spaces', 'awkwardIds', 'tokens', 'constant', 'outlier', 'ties'] : DATA) { const [rng, seed] = mkRng(m, 0), b = mk(rng, {}), c = dataMutation(b, m, rng); if (c) { c.baseline = b; push(c, m, seed); } }
  /* the seven exclusions, each twice */
  for (const e of EXCLUSIONS) for (let k = 0; k < (lite ? 1 : 2); k++) { const [rng, seed] = mkRng(e, k), b = mk(rng, k ? { n: 5, sizes: [5, 4, 6] } : {}), c = applyExclusion(b, e, rng); if (c) { c.baseline = b; push(c, e + '#' + k, seed); } }
  /* a mark on one cell, each column in turn (invariant 4) */
  for (let j = 0; j < (lite ? Math.min(3, probe.cols.length) : probe.cols.length); j++) { const [rng, seed] = mkRng('cell' + j, 0), b = mk(rng, {}), r = rint(rng, 0, Math.max(0, nRows(b) - 1)); b.marks.push({ row: r, col: j, text: 'failed QC' }); b.baseline = mk(mulberry32(seed), {}); push(b, 'mark col ' + j + ' row ' + r, seed); }
  /* wide, groups side by side */
  if (!lite && probe.model === 'rows' && probe.kind === 'groups') for (let s = 0; s < 3; s++) { const [rng, seed] = mkRng('apart', s), b = mk(rng, { sizes: SIZES[s * 3 % SIZES.length] }); push(toApart(b), 'apart#' + s, seed); }
  /* cages: a missing animal, an empty cage */
  if (probe.model === 'holder' && probe.keyCol === 2) {
    for (const [what, s] of [['missingAnimal', 0], ['emptyCage', 1]]) { const [rng, seed] = mkRng(what, 0), b = mk(rng, { cages: [4, 5] }), cages = [...new Set(b.cols[2].cells)], cg = cages[s ? 1 : 0];
      b.cols[3].cells = b.cols[3].cells.map((v, r) => (b.cols[2].cells[r] === cg && (s || r === b.cols[2].cells.indexOf(cg)) ? '' : v)); push(b, what, seed); }
  }
  /* several outcomes with asymmetric missingness, and the reverse */
  if (multi) for (let s = 0; s < 6; s++) {
    const [rng, seed] = mkRng('multi', s), b = mk(rng, { outcomes: 2 + (s % 2), sizes: [6, 6, 6] }), n = nRows(b), ms = b.idx.measures;
    ms.forEach((j, q) => { for (let r = 0; r < n; r++) if ((r * (q + 2) + s) % (3 + q * 2) === 0 && rng() < 0.7) setCell(b, r, j, rng() < 0.5 ? '' : 'NA'); });
    if (s % 3 === 1) b.marks.push({ row: rint(rng, 0, n - 1), col: pick(rng, ms), text: 'failed QC' });
    if (s % 3 === 2) { b.marks.push({ row: rint(rng, 0, n - 1), col: b.idx.group, text: 'invalid assignment' }); }
    push(b, 'multi#' + s, seed); list[list.length - 1].reverse = true;
  }
  /* fuzz fills the rest */
  for (; list.length < N; i++) { const [rng, seed] = mkRng('fuzz', i), b = start(mk, probe, rng, i, 'fuzz'), c = fuzz(b, rng); c.baseline = undefined; push(c, c.mutation, seed); }
  return list.slice(0, Math.max(N, list.length));
}
const METAMORPHIC = new Set(['euro', 'spaces', 'awkwardIds']);

/* one scenario through every check; failures are added to `fails` as [invariant, message] */
export async function runOne(sc, fails, o = {}) {
  const tag = brief(sc), add = list => list.forEach(([inv, m]) => { if (!o.allow || o.allow.has(inv)) fails.add(inv, m); });
  fails.runs++;
  let runs; try { runs = runLedgers(sc); } catch (e) { fails.add('crash', tag + ': runLedgers threw ' + String(e && e.stack || e).split('\n').slice(0, 2).join(' | ')); return; }
  const L = checkLedger(sc, runs, F, tag, { consistent: o.consistent, model: o.model }); add(L.bad);
  if (L.ok) fails.ok++; else fails.refused++;
  for (const r of runs) if (r.b && r.b.ok !== true && r.b.reason) fails.reasons.set(r.b.reason, (fails.reasons.get(r.b.reason) || 0) + 1);
  /* a data change that must change nothing */
  if (METAMORPHIC.has(sc.mutation) && sc.baseline && L.ok) {
    const base = runLedgers(sc.baseline), key = r => (r.b && r.b.ok === true ? JSON.stringify([r.b.ledger.entered, r.b.ledger.analysed, r.b.ledger.omitted, JSON.parse(JSON.stringify(r.b.input, (k, v) => (['holders', 'holder', 'unit', 'subject'].includes(k) ? undefined : v)))]) : 'refused:' + (r.b && r.b.reason));
    base.forEach((r, q) => { if (key(r) !== key(runs[q])) fails.add('metamorphic', tag + ': "' + sc.mutation + '" changed the result: ' + key(r).slice(0, 140) + ' vs ' + key(runs[q]).slice(0, 140)); });
  }
  if (o.report === false || (o.reportEvery > 1 && fails.runs % o.reportEvery !== 0 && !sc.reverse)) return;
  let rep; try { rep = await runReport(sc); } catch (e) { fails.add('crash', tag + ': report threw ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); return; }
  if (rep.refused) { fails.reasons.set('report: ' + rep.reason.slice(0, 60), (fails.reasons.get('report: ' + rep.reason.slice(0, 60)) || 0) + 1); fails.reportRefused = (fails.reportRefused || 0) + 1; return; }
  fails.reports = (fails.reports || 0) + 1;
  try { add(await checkReport(sc, rep, runs, tag, { docx: fails.reports % (o.docxEvery || 5) === 1, checkN: o.checkN })); } catch (e) { fails.add('crash', tag + ': checkReport threw ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); }
  if (sc.reverse) { try { add(await checkReverse(sc, tag, true)); } catch (e) { fails.add('crash', tag + ': reverse check threw ' + String(e && e.stack || e).split('\n').slice(0, 3).join(' | ')); } }
}
export async function exercise(name, N, o = {}) {
  const fails = new Fails(20), list = scenarios(name, N, o);
  for (const sc of list) await runOne(sc, fails, o);
  return fails;
}
