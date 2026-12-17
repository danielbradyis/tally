// Tally engine, results: two design checks before a test is run (catalogue rows 3.5 and 7.17, batch 20). Codes only.
// MIT, Copyright (c) 2026 Daniel Brady. From the design rules of Lazic (2010, BMC Neurosci 11:5, pseudoreplication and the
// experimental unit), Aarts et al. (2014, Nat Neurosci 17:491-496, nested data need a multilevel model), Bland and Altman
// (1994, BMJ 308:896, one value per unit by averaging when the plan allows it) and Montgomery (2017, Design and Analysis of
// Experiments, 9th ed., chapter 5: a factorial analysed as one factor loses the main effects and the interaction).
//
//   createDesignCheck().oneWayFactorial({ groups, columns }) -> one_way_factorial_check
// groups: one label per row, or the group names alone. Each label is split at - _ / : . , + | or space ("WT-drug"), keeping dates, clock times and numbers with their units whole ("1.0 mM", "10:30"). The labels hold two or more factors when they split into the same number of parts with at least two
// positions that vary and a full 2 x 2 of two positions is present (WT-ctrl, WT-drug, KO-ctrl, KO-drug):
//   warning 'multi_factor_as_one_way', factors [{ source: 'labels', position, levels }], crossing 'full' | 'partial'.
// Ambiguous: labels of two lengths where the shorter equal a part of the longer (WT, KO, WT-drug, KO-drug: a level "none"
// left unwritten), or a consistent split with two varying positions but no full 2 x 2 (nested or incomplete):
//   warning 'possible_multi_factor'. A split in which only one position varies (drug-A, drug-B) or nothing splits: no warning.
// columns: { name: one value per row } with per-row groups: a label column (or one of at most 10 distinct numbers) that
// varies within a group and forms a full 2 x 2 with the groups: warning 'second_factor_column' with its name and levels; a
// column constant within every group is only a relabelling ('aliased_with_group', no warning); a column with more distinct
// numbers is a covariate, left out ('covariate_column').
//
//   createDesignCheck().unitAveraging({ unit, group, within }, { plan }) -> unit_averaging_check
// unit: the participant, animal or plate of each row; group: the comparison of each row; within: { name: per row } other
// variables (time, condition); plan: 'independent' (rows used as independent values; default) or 'average' (one mean per unit
// first). Counts per unit (rows, groups seen), summary min, median and max.
//   no repeats (one row per unit): 'one_row_per_unit', ok.
//   plan independent with repeats: refusal 'repeated_rows_treated_as_independent' (pseudoreplication; a clustered model or one
//     value per unit is needed).
//   plan average: the group varies within a unit: refusal 'averaging_across_within_unit_factor' (averaging removes the
//     comparison; a paired or clustered model is needed); unequal rows per unit: warning 'averaging_unequal_counts' (the means
//     differ in precision; a clustered model weights them); a within variable that varies inside units: warning
//     'averaging_discards_within_unit_variable'; otherwise 'averaging_valid' (equal counts, group constant within unit).
// Refusals of input { ok: false, reason }: values_missing, lengths_differ, missing_values, bad_label, labels_tie_by_rounding,
// bad_plan, too_large (above 2e5 rows or 200 columns; refused before any work, timed under 3 s at the cap), too_much_work
// (labels: more than 4e6 parts in all, pairs of varying positions x levels above 1e7, or the labels-of-two-lengths search
// above 2e7; slowest allowed case about 2.5 s). Lists of units are cut at 1000 (listed: true/false).
// Known false warnings (pinned for Daniel, round 3, 9 Dec 2026; not fixed): AM/PM clock times (10:30 AM, 10 a.m.), ranges
// (10-20 mg, 10 to 20 mg), versions (v1.2, 2.3.0), dates as YYYY-Mon-DD, HLA alleles (HLA-A*02:01), wells written A-01,
// mouse strains (C57BL/6J, BALB/c), place names with a full stop (St. Louis), ratios (1:1) and durations with a bare m for
// minutes (10 m 30 s) split into two varying parts and warn.
import { refuse, plain, isList, fin } from './sbkit.mjs';
import { labels } from './sb20kit.mjs';

const PAIR_WORK = 1e7, SHORT_WORK = 2e7, TOKEN_WORK = 4e6;
const SPLIT = /[-_/:.,+|\s]+/;
// Kept whole before splitting (fix round 1 of batch 20): an ISO date (2024-01-05, with an optional time), a clock time (10:30),
// and a number standing on its own (not inside a word, so well A1 stays one label) with an optional unit, attached (24h,
// 10mg) or after one space from a list of common units (1.0 mM, 2 h). A level that varies only in such a token is one factor.
const UNIT = '(?:[munpfµμk]?(?:M|g|[lL]|mol|m|s|Gy|Pa|Hz|V)|h|hrs?|mins?|sec|d|days?|wks?|weeks?|mo|months?|yrs?|years?|%|°[CF]|C|K|rpm|U|IU|ppm|ppb|cells?)(?:\\/[A-Za-zµμ]+)?';
// Manager fix 2026-12-09 (round 2 science): any numeric date with "-", "/" or "." in any order (05/01/2024, 2024/01/05,
// 05-01-2024), dates with a month name (5-Jan-2024, Jan 5, 5 January 2024) and compound durations (1 h 30 min).
const MON = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?';
const NUMU = '\\d+(?:[.,]\\d+)?(?:[eE][-+]?\\d+)?(?:[A-Za-zµμ%°]+(?:\\/[A-Za-zµμ]+)?| ' + UNIT + ')?';
// Safety fix (round 3, 9 Dec 2026): a compound is only a duration in time units in descending order (2 d 4 h, 1 h 30 min,
// 5 min 30 s); the earlier chain of any number-unit pairs kept dose plus time ("10 mg 2 h") whole and hid true crossings.
const TN = '\\d+(?:[.,]\\d+)? ', TD = '(?:d|days?)', TH = '(?:h|hrs?|hours?)', TM = '(?:mins?|minutes?)', TS = '(?:s|secs?|seconds?)';
const DUR = '(?:' + TN + TD + '(?: ' + TN + TH + ')?(?: ' + TN + TM + ')?(?: ' + TN + TS + ')?' +
  '|' + TN + TH + '(?: ' + TN + TM + ')?(?: ' + TN + TS + ')?|' + TN + TM + '(?: ' + TN + TS + ')?)';
const PROT = new RegExp('(?<![A-Za-z0-9.,])(?:\\d{1,4}[-/.]\\d{1,2}[-/.]\\d{1,4}(?:[T ]\\d{1,2}:\\d{2}(?::\\d{2})?)?' +
  '|\\d{1,2}[- ]' + MON + '(?:[- ]\\d{2,4})?|' + MON + ' \\d{1,2}(?:,? \\d{4})?' +
  '|\\d{1,2}:\\d{2}(?::\\d{2}(?:\\.\\d+)?)?' +
  '|' + DUR + '(?![A-Za-z0-9])|' + NUMU + ')(?![A-Za-z0-9])', 'g');
function tokens(label) {
  const out = []; let last = 0;
  for (const m of label.matchAll(PROT)) { out.push(...label.slice(last, m.index).split(SPLIT)); out.push(m[0]); last = m.index + m[0].length; }
  out.push(...label.slice(last).split(SPLIT));
  return out.filter(Boolean);
}
// a full 2 x 2 among pairs [a, b] (distinct keys): two values of a that share two values of b. Work sum of degree^2,
// refused above 1e7 (null).
function has2x2(pairs) {
  const byA = new Map();
  for (const [a, b] of pairs) { if (!byA.has(a)) byA.set(a, []); byA.get(a).push(b); }
  let work = 0; for (const l of byA.values()) work += l.length * l.length;
  if (work > 1e7) return null;
  const seen = new Set();
  for (const l of byA.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
    const k = l[i] < l[j] ? l[i] + '\u0000' + l[j] : l[j] + '\u0000' + l[i];
    if (seen.has(k)) return true; seen.add(k);
  }
  return false;
}
export function createDesignCheck() {
  function oneWayFactorial(input) {
    const ID = 'one_way_factorial_check';
    try {
      const q = plain(input) ? input : { groups: input };
      if (!isList(q.groups)) return refuse(ID, 'values_missing', { field: 'groups' });
      if (q.groups.length > 2e5) return refuse(ID, 'too_large');
      const G = labels(q.groups); if (G.reason) return refuse(ID, G.reason, { field: 'groups' });
      const codes = [], factors = [];
      let crossing = null;
      // 1. the labels
      // safety fix (round 3): splitting is capped by the total number of parts (2e5 labels of 100 parts took 6 s)
      const parts = []; let nTok = 0;
      for (const l of G.levels) { const p = tokens(l); nTok += p.length; if (nTok > TOKEN_WORK) return refuse(ID, 'too_much_work'); parts.push(p); }
      const lens = [...new Set(parts.map(p => p.length))].sort((a, b) => a - b);
      if (G.levels.length >= 2) {
        if (lens.length === 1 && lens[0] >= 2) {
          const k = lens[0], vary = [];
          for (let a = 0; a < k; a++) { const lv = [...new Set(parts.map(p => p[a]))]; if (lv.length >= 2) vary.push({ position: a, levels: lv }); }
          if (vary.length >= 2) {
            // safety fix (round 3, 9 Dec 2026): each pair of varying positions reads every level; capped before the loop
            // (2e5 labels of 40 varying tokens took 32 s)
            if (vary.length * (vary.length - 1) / 2 * G.levels.length > PAIR_WORK) return refuse(ID, 'too_much_work');
            let full2x2 = false, allCombos = true;
            for (let i = 0; i < vary.length; i++) for (let j = i + 1; j < vary.length; j++) {
              const A = vary[i], B = vary[j], seen = [...new Set(parts.map(p => p[A.position] + '\u0000' + p[B.position]))];
              if (seen.length < A.levels.length * B.levels.length) allCombos = false;
              const h = has2x2(seen.map(k => k.split('\u0000')));
              if (h === null) return refuse(ID, 'too_large');
              if (h) full2x2 = true;
            }
            if (full2x2) { codes.push('multi_factor_as_one_way'); crossing = allCombos ? 'full' : 'partial'; }
            else codes.push('possible_multi_factor');
            for (const v of vary) factors.push({ source: 'labels', position: v.position, levels: v.levels });
          }
        } else if (lens.length === 2 && lens[1] === lens[0] + 1) {
          const short = parts.filter(p => p.length === lens[0]), long = parts.filter(p => p.length === lens[1]);
          // safety fix (round 3): each position of the longer labels reads every level and may search every shorter label
          // (2e5 labels of 40 date tokens took 45 s); capped before the loop
          if (lens[1] * (long.length + short.length * lens[0]) > SHORT_WORK) return refuse(ID, 'too_much_work');
          const tokens = new Set(long.flat());
          if (short.length && long.length >= 2 && short.every(p => p.every(t => tokens.has(t)))) {
            codes.push('possible_multi_factor');
            for (let a = 0; a < lens[1]; a++) { const lv = [...new Set(long.map(p => p[a]))]; if (lv.length >= 2 || short.some(p => p.includes(lv[0]))) factors.push({ source: 'labels', position: a, levels: lv }); }
          }
        }
      }
      // 2. other columns (one value per row)
      const columns = [];
      if (q.columns !== undefined) {
        if (!plain(q.columns)) return refuse(ID, 'values_missing', { field: 'columns' });
        const keys = Object.keys(q.columns);
        if (keys.length > 200) return refuse(ID, 'too_large');
        for (const name of keys) {
          if (name === '__proto__') return refuse(ID, 'bad_label', { field: 'columns' });
          const v = q.columns[name];
          if (!isList(v) || v.length !== G.codes.length) return refuse(ID, 'lengths_differ', { column: name });
          const C = labels(v); if (C.reason) return refuse(ID, C.reason, { column: name });
          const numeric = Array.from(v).every(fin);
          if (C.levels.length < 2) { columns.push({ name, status: 'constant' }); continue; }
          if (numeric && C.levels.length > 10) { columns.push({ name, status: 'covariate_column' }); continue; }
          const seen = new Set(); for (let i = 0; i < G.codes.length; i++) seen.add(G.codes[i] * C.levels.length + C.codes[i]);
          const perGroup = new Int32Array(G.levels.length); for (const s of seen) perGroup[Math.floor(s / C.levels.length)]++;
          if (perGroup.every(c => c === 1)) { columns.push({ name, status: 'aliased_with_group' }); continue; }
          const full2x2 = has2x2([...seen].map(k => [Math.floor(k / C.levels.length), k % C.levels.length]));
          if (full2x2 === null) return refuse(ID, 'too_large');
          if (full2x2) { columns.push({ name, status: 'second_factor_column' }); factors.push({ source: 'column', name, levels: C.levels });
            if (!codes.includes('second_factor_column')) codes.push('second_factor_column'); }
          else columns.push({ name, status: 'varies_within_group_not_crossed' });
        }
      }
      return { ok: true, analysis: ID, warning: codes.length ? codes[0] : null, codes, factors, crossing, groups: G.levels.length, columns };
    } catch (e) { return refuse(ID, 'check_failed'); }
  }

  function unitAveraging(input, options = {}) {
    const ID = 'unit_averaging_check';
    try {
      const q = plain(input) ? input : {}, o = plain(options) ? options : {};
      const plan = o.plan === undefined ? 'independent' : o.plan;
      if (plan !== 'independent' && plan !== 'average') return refuse(ID, 'bad_plan');
      if (!isList(q.unit)) return refuse(ID, 'values_missing', { field: 'unit' });
      const n = q.unit.length;
      if (!n) return refuse(ID, 'values_missing', { field: 'unit' });
      if (n > 2e5) return refuse(ID, 'too_large');
      const Un = labels(q.unit); if (Un.reason) return refuse(ID, Un.reason, { field: 'unit' });
      let Gr = null;
      if (q.group !== undefined) { Gr = labels(q.group, n); if (Gr.reason) return refuse(ID, Gr.reason, { field: 'group' }); }
      const W = [];
      if (q.within !== undefined) {
        if (!plain(q.within)) return refuse(ID, 'values_missing', { field: 'within' });
        const keys = Object.keys(q.within);
        if (keys.length > 200) return refuse(ID, 'too_large');
        for (const name of keys) { if (name === '__proto__') return refuse(ID, 'bad_label'); const L = labels(q.within[name], n); if (L.reason) return refuse(ID, L.reason, { column: name }); W.push({ name, ...L }); }
      }
      const nu = Un.levels.length, rows = Un.counts;
      const gsets = Array.from({ length: nu }, () => new Set());
      if (Gr) for (let i = 0; i < n; i++) gsets[Un.codes[i]].add(Gr.codes[i]);
      const srt = Array.from(rows).sort((a, b) => a - b);
      const summary = { units: nu, rows: n, min: srt[0], median: nu % 2 ? srt[(nu - 1) / 2] : (srt[nu / 2 - 1] + srt[nu / 2]) / 2, max: srt[nu - 1] };
      const perUnit = Un.levels.slice(0, 1000).map((u, j) => ({ unit: u, rows: rows[j], groups: Gr ? [...gsets[j]].map(g => Gr.levels[g]) : null }));
      const base = { ok: true, analysis: ID, plan, summary, perUnit, listed: nu <= 1000 };
      if (summary.max === 1) return { ...base, code: 'one_row_per_unit', warnings: [] };
      const withinGroup = Gr ? gsets.filter(s => s.size > 1).length : 0;
      if (plan === 'independent') return refuse(ID, 'repeated_rows_treated_as_independent', { summary, perUnit, listed: nu <= 1000, unitsWithRepeats: Array.from(rows).filter(r => r > 1).length });
      if (withinGroup) return refuse(ID, 'averaging_across_within_unit_factor', { summary, perUnit, listed: nu <= 1000, unitsWithSeveralGroups: withinGroup });
      const warnings = [];
      if (summary.min !== summary.max) warnings.push('averaging_unequal_counts');
      const varying = W.filter(w => { const f = new Int32Array(nu).fill(-1); for (let i = 0; i < n; i++) { const u = Un.codes[i]; if (f[u] < 0) f[u] = w.codes[i]; else if (f[u] !== w.codes[i]) return true; } return false; }).map(w => w.name);
      if (varying.length) warnings.push('averaging_discards_within_unit_variable');
      return { ...base, code: warnings.length ? warnings[0] : 'averaging_valid', warnings, discarded: varying };
    } catch (e) { return refuse(ID, 'check_failed'); }
  }
  return { oneWayFactorial, unitAveraging };
}
