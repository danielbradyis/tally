// Tally engine, results (auc): area under the curve per subject over time (catalogue 7.2), then the groups compared
// on one value per experimental unit. MIT, Copyright (c) 2026 Daniel Brady.
//
//   const U = await load();
//   U.auc(data, { response, time, subject, group, holder, measure, control, sesoi })
//   data: columns of equal length (long format: one row per subject and time). options name the columns:
//   response (the value; a blank is a missing reading), time (numbers), subject, group, and holder when the subjects
//   share holders that are the experimental unit (larvae in a cage, cells in a dish).
//
// Per subject, after its readings are sorted by time and blanks dropped:
//   auc          sum of (t[i+1] - t[i]) (y[i] + y[i+1]) / 2, the linear trapezoid (as R: sum(diff(t) * (y[-n] + y[-1]) / 2)).
//   incremental  the same on y - y[first]: a plain signed trapezoid, area below the starting value subtracts.
//                This is not GraphPad Prism's positive-only "net area"/peak area, which can differ (`notes`).
// Rules (each counted in `counts`, named in `warnings`, never silent):
//   - one reading only (or none): no area; the subject is left out (`counts.leftOut`).
//   - a missing reading between two others is bridged by one trapezoid over the gap, no value is filled in;
//     `counts.fewerPointsThanFullest` says how many subjects had fewer readings than the fullest.
//   - the common span is the first-and-last time pair most subjects share (a tie goes to the longer span). A subject
//     whose first or last reading is elsewhere has an area over another length of time, which is not comparable: its
//     area stays in the table with its span (`compared` false), it has no incremental area, and it is LEFT OUT of
//     every group mean and test, listed in `counts.leftOut` (`counts.shorterSpan`, warning
//     'subjects_left_out_time_span_differs', and the rule in `notes`). A missing reading in the middle keeps the span.
//     If that leaves a group with fewer than 2 units: no test (fewer_than_2_units_with_the_common_time_span).
//   - the same time twice in one subject: refused (duplicate_times_in_subject), never averaged.
// The unit: n is subjects. With `holder`, n is holders: each holder is one value, the plain mean of its subjects' areas
// whatever their number (as mixed.mjs treats holders in its Welch route); the subjects are never the n. The unit comes
// from the design (the caller names it before the data are seen); nothing here offers a choice after.
// Comparison (results.mjs, on the unit values): two groups Welch's t (group 2 minus group 1, groups in order of first
// appearance), three or more Welch's ANOVA with Holm pairs; one group: none. options.measure 'auc' (default) or
// 'incremental' names the main result (`test`, `effect`, `resultClass`); both are in `comparison`.
// Refusals { ok: false, analysis: 'auc', reason }: bad_columns, columns_differ_in_length, bad_measure, values_not_numbers,
// time_not_numbers, missing_values (a blank subject, group or holder), subject_in_two_groups, subject_in_two_holders,
// holder_in_two_groups, duplicate_times_in_subject, no_subject_with_2_time_points.
import { load as loadBoost } from '../distributions/module/tally_dist.mjs';
import { load as loadResults } from './results.mjs';

const refuse = (reason, extra = {}) => ({ ok: false, analysis: 'auc', reason, ...extra });
const blank = v => v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const sum = a => a.reduce((s, v) => s + v, 0);
const mean = a => sum(a) / a.length;
const sdOf = a => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(sum(a.map(v => (v - m) * (v - m))) / (a.length - 1)); };

// Linear trapezoid over points sorted by time. t, y: numbers, equal length (2 or more).
export function trapezoid(t, y) {
  let s = 0;
  for (let i = 1; i < t.length; i++) s += (t[i] - t[i - 1]) * (y[i - 1] + y[i]) / 2;
  return s;
}

export function createAuc({ R }) {
  function auc(data, o = {}) {
    if (o === null || typeof o !== 'object') o = {};
    const need = [o.response, o.time, o.subject, o.group], hasHolder = o.holder !== undefined && o.holder !== null;
    if (hasHolder) need.push(o.holder);
    if (!data || typeof data !== 'object' || !need.every(k => typeof k === 'string' && Array.isArray(data[k])) || new Set(need).size !== need.length) return refuse('bad_columns');
    const N = data[o.response].length;
    if (!need.every(k => data[k].length === N)) return refuse('columns_differ_in_length');
    const measure = o.measure === undefined || o.measure === null ? 'auc' : o.measure;
    if (measure !== 'auc' && measure !== 'incremental') return refuse('bad_measure');
    const Y = data[o.response], T = data[o.time], S = data[o.subject], G = data[o.group], H = hasHolder ? data[o.holder] : null;
    if (Y.some(v => !blank(v) && !isNum(v))) return refuse('values_not_numbers');
    if (T.some(v => !isNum(v))) return refuse('time_not_numbers');
    if (S.some(blank) || G.some(blank) || (H && H.some(blank))) return refuse('missing_values');

    // subjects, groups and holders in order of first appearance; every row counts for membership, read or blank
    const subj = new Map(), groupNames = [], holderGroup = new Map();
    let tMin = Infinity, tMax = -Infinity, missingReadings = 0;
    for (let i = 0; i < N; i++) {
      const key = String(S[i]), g = String(G[i]), h = H ? String(H[i]) : null;
      if (!groupNames.includes(g)) groupNames.push(g);
      let s = subj.get(key);
      if (!s) { s = { subject: key, group: g, holder: h, pts: [] }; subj.set(key, s); }
      else if (s.group !== g) return refuse('subject_in_two_groups', { subject: key });
      else if (s.holder !== h) return refuse('subject_in_two_holders', { subject: key });
      if (H) { if (!holderGroup.has(h)) holderGroup.set(h, g); else if (holderGroup.get(h) !== g) return refuse('holder_in_two_groups', { holder: h }); }
      if (blank(Y[i])) { missingReadings++; continue; }
      s.pts.push([T[i], Y[i]]);
    }
    const dup = [];
    for (const s of subj.values()) {
      s.pts.sort((a, b) => a[0] - b[0]);
      if (s.pts.some((p, i) => i > 0 && p[0] === s.pts[i - 1][0])) dup.push(s.subject);
      if (s.pts.length >= 2) { tMin = Math.min(tMin, s.pts[0][0]); tMax = Math.max(tMax, s.pts[s.pts.length - 1][0]); }
    }
    if (dup.length) return refuse('duplicate_times_in_subject', { subjects: dup });
    const all = [...subj.values()], used = all.filter(s => s.pts.length >= 2);
    if (!used.length) return refuse('no_subject_with_2_time_points', { counts: { subjects: all.length, missingReadings } });
    let fullest = 0; for (const s of used) if (s.pts.length > fullest) fullest = s.pts.length;   // a loop: one entry per subject
    // The common span: the first-and-last time pair most subjects with an area share; a tie goes to the longer span,
    // then to the earlier start. Only subjects on it are compared: an area over a shorter time is not comparable.
    const spans = new Map();
    for (const s of used) { const k = s.pts[0][0] + '|' + s.pts[s.pts.length - 1][0]; if (!spans.has(k)) spans.set(k, { t0: s.pts[0][0], t1: s.pts[s.pts.length - 1][0], n: 0 }); spans.get(k).n++; }
    const common = [...spans.values()].sort((p, q) => q.n - p.n || (q.t1 - q.t0) - (p.t1 - p.t0) || p.t0 - q.t0)[0];
    let fewer = 0, shorter = 0, noBaseline = 0;
    const subjects = all.map(s => {
      const k = s.pts.length, base = { subject: s.subject, group: s.group, ...(H ? { holder: s.holder } : {}), points: k };
      if (k < 2) return { ...base, firstTime: k ? s.pts[0][0] : null, lastTime: k ? s.pts[0][0] : null, auc: null, incremental: null, compared: false, reason: 'fewer_than_2_time_points' };
      const t = s.pts.map(p => p[0]), y = s.pts.map(p => p[1]), late = t[0] > common.t0, on = t[0] === common.t0 && t[k - 1] === common.t1;
      if (k < fullest) fewer++;
      if (!on) shorter++;
      if (late) noBaseline++;
      // the area over the subject's own span is always shown; off the common span it is not compared, and has no incremental area
      return { ...base, firstTime: t[0], lastTime: t[k - 1], auc: trapezoid(t, y), incremental: on ? trapezoid(t, y.map(v => v - y[0])) : null, compared: on,
        ...(on ? {} : { reason: 'time_span_differs_from_common_span', incrementalReason: late ? 'first_reading_missing' : 'time_span_differs_from_common_span' }) };
    });
    const leftOut = subjects.filter(s => !s.compared).map(s => ({ subject: s.subject, group: s.group, points: s.points, reason: s.reason }));

    // one value per experimental unit
    const unitsOf = key => {
      if (!H) return subjects.filter(s => s.compared).map(s => ({ unit: s.subject, group: s.group, value: s[key] }));
      const out = [];
      for (const [h, g] of holderGroup) { const v = subjects.filter(s => s.holder === h && s.compared).map(s => s[key]); if (v.length) out.push({ unit: h, group: g, value: mean(v), subjects: v.length }); }
      return out;
    };
    const U = { auc: unitsOf('auc'), incremental: unitsOf('incremental') };
    const summary = (key, g) => { const v = U[key].filter(u => u.group === g).map(u => u.value); return { mean: v.length ? mean(v) : null, sd: sdOf(v), n: v.length }; };
    const groups = groupNames.map(g => ({ name: g, n: summary('auc', g).n, subjects: subjects.filter(s => s.group === g).length, auc: summary('auc', g), incremental: summary('incremental', g) }));
    const compare = key => {
      if (groupNames.length < 2) return { ok: false, analysis: 'auc', reason: 'one_group_nothing_to_compare' };
      // each value is one unit of this analysis (a holder, or a subject when no holder is named): said to the test, so the
      // result inside counts those units, says the unit was stated and carries no warning about an unnamed unit
      // (the label is the id in quotes: ids are told apart here by their exact text, 'm1' and 'm1 ' are two units, and the unit
      // reader of the test trims its labels; quoted, the two stay apart and an id of spaces is not read as missing)
      const lists = groupNames.map(g => { const mine = U[key].filter(u => u.group === g); return { name: g, values: mine.map(u => u.value), holders: mine.map(u => JSON.stringify(u.unit)) }; });
      // subjects off the common span left a group with fewer than 2 units: no test (never a test on areas over unlike times)
      if (shorter && lists.some(l => l.values.length < 2)) return { ok: false, analysis: 'auc', reason: 'fewer_than_2_units_with_the_common_time_span', counts: { byGroup: lists.map(l => l.values.length), total: sum(lists.map(l => l.values.length)) } };
      const r = groupNames.length === 2 ? R.welch(lists, { sesoi: o.sesoi }) : R.welchAnova(lists, { sesoi: o.sesoi, ...(Number.isInteger(o.control) ? { control: o.control } : {}) });
      // a refusal of the comparison keeps its reason and counts only (the test's own group table has no SD for one unit)
      return r.ok ? r : { ok: false, analysis: r.analysis, reason: r.reason, counts: { byGroup: lists.map(l => l.values.length), total: sum(lists.map(l => l.values.length)) } };
    };
    const comparison = { auc: compare('auc'), incremental: compare('incremental') }, main = comparison[measure];
    const warnings = [];
    if (leftOut.some(x => x.reason === 'fewer_than_2_time_points')) warnings.push('subjects_left_out_fewer_than_2_time_points');
    if (fewer) warnings.push('subjects_with_fewer_time_points_gap_bridged');
    if (shorter) warnings.push('subjects_left_out_time_span_differs');
    const holdersLeftOut = H ? [...holderGroup.keys()].filter(h => !U.auc.some(u => u.unit === h)) : [];
    if (holdersLeftOut.length) warnings.push('holders_left_out_no_subject_with_an_area');
    return { ok: true, analysis: 'auc', scale: 'raw', measure, unit: H ? 'holder' : 'subject',
      method: { auc: 'linear_trapezoid', incremental: 'signed_trapezoid_of_value_minus_first_value', perHolder: H ? 'plain_mean_of_subject_areas' : null,
        comparison: groupNames.length === 2 ? 'welch_t_on_unit_values' : groupNames.length > 2 ? 'welch_anova_on_unit_values' : null },
      notes: ['incremental_is_signed_area_not_positive_only_peak_area', ...(shorter ? ['compared_on_the_time_span_most_subjects_share_a_tie_goes_to_the_longer'] : [])],
      groups, subjects, ...(H ? { holders: U.auc.map(u => ({ holder: u.unit, group: u.group, subjects: u.subjects, auc: u.value, incremental: (U.incremental.find(x => x.unit === u.unit) || { value: null }).value })) } : {}),
      comparison, ...(main.ok ? { test: main.test, effect: main.effect, ...(main.resultClass ? { resultClass: main.resultClass } : {}) } : { test: null, effect: null, comparisonReason: main.reason }),
      counts: { byGroup: groups.map(g => g.n), total: sum(groups.map(g => g.n)), unit: H ? 'holder' : 'subject', subjects: all.length, subjectsWithArea: used.length, leftOut,
        subjectsCompared: subjects.filter(x => x.compared).length, fullestPoints: fullest, fewerPointsThanFullest: fewer, shorterSpan: shorter, noBaseline, missingReadings, timeSpan: [tMin, tMax], commonSpan: [common.t0, common.t1], ...(H ? { holders: holderGroup.size, holdersLeftOut } : {}) },
      warnings };
  }
  return { auc, trapezoid, ANALYSES: ['auc'] };
}

let pending = null;
// load({ linalgBytes, distBytes }): in a browser pass the bytes, as the other parts take them.
export function load(options = {}) {
  // The distribution bytes given are loaded here too, so that bytes that cannot be used fail this part as they fail the
  // others (results.mjs alone may already be loaded from another source by a part that ran first).
  if (!pending) pending = Promise.all([loadResults(options), loadBoost(options.distBytes)]).then(([R]) => createAuc({ R })).catch(e => { pending = null; throw e; });
  return pending;
}
